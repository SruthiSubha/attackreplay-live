"""
config.py: all settings in one place.

Settings come from backend/.env (copy it from .env.example).
No other file reads .env directly; they all ask `settings`.
"""

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

BACKEND_DIR = Path(__file__).resolve().parent.parent


def _flag(name: str, default: str = "false") -> bool:
    return os.getenv(name, default).strip().lower() in ("1", "true", "yes", "on")


@dataclass(frozen=True)
class Settings:
    # Your free Groq key. Never commit it: .env is in .gitignore.
    groq_api_key: str = os.getenv("GROQ_API_KEY", "")

    # The model that plays the victim's AI assistant (and the guardian agent).
    model: str = os.getenv("GROQ_MODEL", "openai/gpt-oss-20b")

    # Meta's Prompt Guard 2 classifier, hosted on Groq.
    guard_model: str = os.getenv("GUARD_MODEL", "meta-llama/llama-prompt-guard-2-86m")

    # Which websites may call this API.
    frontend_origins: tuple[str, ...] = tuple(
        o.strip() for o in os.getenv("FRONTEND_ORIGINS", "http://localhost:3000").split(",") if o.strip()
    )

    # Safety brake: the agent may take at most this many tool steps per run.
    max_steps: int = int(os.getenv("MAX_STEPS", "8"))

    # Public deployment switch (Phase 7). When true, nobody can start live runs;
    # visitors can only watch the replays you exported to backend/replays/.
    replay_only: bool = _flag("REPLAY_ONLY")

    # Where runs and experiments are saved.
    db_path: str = os.getenv("DB_PATH", str(BACKEND_DIR / "attackreplay.db"))
    replays_dir: str = os.getenv("REPLAYS_DIR", str(BACKEND_DIR / "replays"))


settings = Settings()
