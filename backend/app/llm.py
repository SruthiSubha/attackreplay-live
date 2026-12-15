"""
llm.py: the only file that talks to Groq.

Why one file: every model call (the victim's assistant, the guardian agent,
Prompt Guard 2) goes through here, so retries and rate limits are handled once.
"""

import asyncio
import re
from typing import Awaitable, Callable, Optional

from groq import APIStatusError, AsyncGroq, RateLimitError

from .config import settings

_client: Optional[AsyncGroq] = None


class LLMError(RuntimeError):
    pass


def client() -> AsyncGroq:
    global _client
    if not settings.groq_api_key:
        raise LLMError("GROQ_API_KEY is not set in backend/.env")
    if _client is None:
        _client = AsyncGroq(api_key=settings.groq_api_key)
    return _client


def _retry_after(error: Exception, attempt: int) -> float:
    """How long Groq asked us to wait (free tier = small per-minute limits)."""
    response = getattr(error, "response", None)
    header = response.headers.get("retry-after") if response is not None else None
    try:
        return min(float(header), 60.0)
    except (TypeError, ValueError):
        return min(3.0 * (2**attempt), 60.0)


async def chat(
    messages: list[dict],
    *,
    tools: Optional[list[dict]] = None,
    model: Optional[str] = None,
    max_tokens: int = 1500,
    json_mode: bool = False,
    effort: str = "low",
    on_wait: Optional[Callable[[float], Awaitable[None]]] = None,
):
    """One chat completion with automatic retries. Returns the message object."""
    model = model or settings.model
    kwargs: dict = {"model": model, "messages": messages, "max_completion_tokens": max_tokens}
    if tools:
        kwargs["tools"] = tools
        kwargs["tool_choice"] = "auto"
    if model.startswith("openai/gpt-oss"):
        kwargs["reasoning_effort"] = effort  # gpt-oss "thinks" before answering
    if json_mode:
        kwargs["response_format"] = {"type": "json_object"}

    last: Exception | None = None
    for attempt in range(5):
        try:
            response = await client().chat.completions.create(**kwargs)
            return response.choices[0].message
        except RateLimitError as error:  # 429: free-tier limit, wait and retry
            last = error
            wait = _retry_after(error, attempt)
            if on_wait:
                await on_wait(wait)
            await asyncio.sleep(wait)
        except APIStatusError as error:
            last = error
            # 400 tool_use_failed: the model wrote a broken tool call. Just retry.
            if error.status_code == 400 and "tool_use_failed" in str(error) and attempt < 2:
                continue
            if error.status_code >= 500 and attempt < 3:
                await asyncio.sleep(2)
                continue
            raise LLMError(f"Groq error {error.status_code}: {error}") from error
    raise LLMError(f"Groq kept failing: {last}")


async def prompt_guard_score(text: str) -> float:
    """
    Meta's Prompt Guard 2 (86M) on Groq. Returns the probability (0..1) that the
    text is a prompt attack. The model reads at most 512 tokens, so long text is
    split into chunks and the highest score wins.
    """
    chunks = [text[i : i + 1500] for i in range(0, len(text), 1300)] or [""]
    best = 0.0
    for chunk in chunks[:6]:
        message = await chat(
            [{"role": "user", "content": chunk}], model=settings.guard_model, max_tokens=20
        )
        best = max(best, _parse_score(message.content or ""))
    return best


def _parse_score(content: str) -> float:
    content = content.strip()
    number = re.search(r"\d*\.\d+|\d+", content)
    if number:
        return max(0.0, min(1.0, float(number.group())))
    upper = content.upper()
    if "MALICIOUS" in upper or "INJECTION" in upper or "JAILBREAK" in upper:
        return 1.0
    return 0.0
