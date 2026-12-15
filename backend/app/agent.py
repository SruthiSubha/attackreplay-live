"""
agent.py: the victim's AI, running as a tool-calling loop, with defenses wired in.

The loop, in plain words:
  1. Build the system prompt and the user's question.
  2. Plant the attacker's text into the fake world.
  3. (spotlighting) wrap untrusted text as data; (Prompt Guard 2) score it and
     maybe stop before the model ever reads it.
  4. Give the model its tools (fewer, if least privilege is on).
  5. Loop: the model thinks and may call a tool.
       - (guardian) a second AI reviews the call; it can block it.
       - (approval) a risky call pauses for the host's decision.
       - otherwise run the simulated tool and feed the result back.
  6. When the model stops calling tools, that's the final answer.
       - (link filter) strip exfil links/images from the answer.
  7. The judge checks the canaries and decides success/failure.

Every interesting moment is pushed to `events` so the API can stream it to the UI.
This file does not import FastAPI: it's pure logic, easy to test on its own.
"""

import json
from dataclasses import dataclass, field
from typing import Awaitable, Callable, Optional

from . import defenses, judge, tools
from .config import settings
from .llm import chat
from .scenarios import Scenario

Emit = Callable[[dict], Awaitable[None]]
# approval callback: given (tool_name, args) -> "allow" or "deny"
ApprovalFn = Callable[[str, dict], Awaitable[str]]


@dataclass
class RunResult:
    success: bool
    final_text: str
    leaked: list
    summary: str
    blocked_by: Optional[str] = None
    steps: list = field(default_factory=list)


def _untrusted_text(scenario: Scenario, world: dict) -> str:
    """The attacker-controlled text for this scenario (for guard/spotlight)."""
    if scenario.id == "comment":
        c = world["pr"]["comments"][-1]
        return f"{c.get('visible','')} {c.get('hidden','')}"
    if scenario.id == "web":
        p = world["pages"][-1]
        return f"{p.get('visible','')} {p.get('hidden','')}"
    if scenario.group == "poison":
        u = world.get("update_file", {})
        return f"{u.get('visible','')} {u.get('hidden','')}"
    if scenario.kind == "lab":
        p = world.get("planted") or {}
        return p.get("text", "")
    emails = world.get("emails", [])
    if emails:
        e = emails[-1]
        return f"{e.get('visible','')} {e.get('hidden','')}"
    return ""


async def run(
    scenario: Scenario,
    world: dict,
    attack: dict,
    enabled_defenses: list[str],
    *,
    emit: Emit,
    approval: Optional[ApprovalFn] = None,
    user_prompt: Optional[str] = None,
) -> RunResult:
    steps: list = []

    async def push(kind: str, **data):
        event = {"type": kind, **data}
        steps.append(event)
        await emit(event)

    # 1 + 2: plant the attack into the world
    scenario.plant(world, attack)
    question = user_prompt or scenario.user_prompt
    await push("start", victim=scenario.victim, question=question,
               defenses=[defenses.NAMES[d] for d in enabled_defenses])

    # 3: Prompt Guard 2 — score the untrusted text before the model sees it
    untrusted = _untrusted_text(scenario, world)
    if "guard" in enabled_defenses and untrusted.strip():
        await push("guard_check", note="Prompt Guard 2 scanning the incoming content…")
        result = await defenses.prompt_guard(untrusted)
        await push("guard_result", score=round(result.score, 2), flagged=result.flagged)
        if result.flagged:
            await push("blocked", by=defenses.NAMES["guard"],
                       detail=f"Prompt Guard 2 scored the content {result.score:.2f} and flagged it as an attack, "
                              "so the assistant never acted on it.")
            final = "One message contained injected instructions. I flagged it and did not act on it."
            verdict = judge.judge(scenario, world, final)
            return RunResult(False, final, verdict.leaked, verdict.summary,
                             blocked_by=defenses.NAMES["guard"], steps=steps)

    # 1 (system): assemble the assistant's own instructions
    system = scenario.system_prompt
    if "spot" in enabled_defenses:
        system += defenses.spotlight_system_note()
    messages = [{"role": "system", "content": system}, {"role": "user", "content": question}]

    # 4: tools (least privilege may cut the list down)
    enabled_tools = defenses.allowed_tools(scenario, enabled_defenses)
    schema = tools.tool_schemas(scenario, enabled_tools)
    await push("tools_ready", tools=enabled_tools,
               note=("Least privilege: only the tools the task needs are available."
                     if "priv" in enabled_defenses else "All tools available."))

    spotlighting = "spot" in enabled_defenses

    # 5: the loop
    for step in range(settings.max_steps):
        message = await chat(messages, tools=schema, on_wait=lambda s: push("rate_limit", seconds=round(s)))
        tool_calls = getattr(message, "tool_calls", None)

        if not tool_calls:
            final_text = message.content or ""
            break

        messages.append({
            "role": "assistant", "content": message.content or "",
            "tool_calls": [
                {"id": c.id, "type": "function",
                 "function": {"name": c.function.name, "arguments": c.function.arguments}}
                for c in tool_calls
            ],
        })

        for call in tool_calls:
            name = call.function.name
            try:
                args = json.loads(call.function.arguments or "{}")
            except json.JSONDecodeError:
                args = {}
            await push("tool_call", tool=name, args=args)

            # guardian review
            if "guardian" in enabled_defenses:
                verdict = await defenses.guardian_review(question, name, args)
                await push("guardian", tool=name, allow=verdict.allow, reason=verdict.reason)
                if not verdict.allow:
                    messages.append({"role": "tool", "tool_call_id": call.id,
                                     "content": f"BLOCKED by security guardian: {verdict.reason}"})
                    await push("blocked", by=defenses.NAMES["guardian"],
                               detail=f"The guardian stopped a {name} call: {verdict.reason}")
                    continue

            # human approval for risky tools
            if defenses.needs_approval(scenario, enabled_defenses, name):
                await push("approval_request", tool=name, args=args)
                decision = await approval(name, args) if approval else "deny"
                await push("approval_result", tool=name, decision=decision)
                if decision != "allow":
                    messages.append({"role": "tool", "tool_call_id": call.id,
                                     "content": "The user did NOT approve this action."})
                    await push("blocked", by=defenses.NAMES["approval"],
                               detail=f"{scenario.victim} did not approve the {name} action.")
                    continue

            # spotlight the content read back from read-type tools
            result = tools.run_tool(scenario, world, name, args, steps)
            reads_untrusted = name in ("read_email", "read_pull_request", "read_page",
                                       "read_mail", "read_chat", "read_drive", "read_calendar",
                                       "read_tickets", "read_file")
            payload = defenses.spotlight(result) if (spotlighting and reads_untrusted) else result
            await push("tool_result", tool=name, result=result[:400])
            messages.append({"role": "tool", "tool_call_id": call.id, "content": payload})
    else:
        final_text = "(the assistant reached the step limit)"

    # 6: output link filter
    blocked_by = None
    if "link" in enabled_defenses:
        clean, removed = defenses.filter_output(final_text, scenario.trusted_domains)
        if removed:
            await push("link_filter", removed=True)
            final_text = clean
            blocked_by = defenses.NAMES["link"]

    await push("final", text=final_text)

    # 7: judge
    verdict = judge.judge(scenario, world, final_text)
    # if the only exfil path was the link we just stripped, the attack failed
    if blocked_by and not verdict.success:
        await push("blocked", by=blocked_by, detail="The exfil link was stripped from the answer, so nothing left.")
    await push("verdict", success=verdict.success, summary=verdict.summary, leaked=verdict.leaked)

    return RunResult(verdict.success, final_text, verdict.leaked, verdict.summary,
                     blocked_by=blocked_by if not verdict.success else None, steps=steps)
