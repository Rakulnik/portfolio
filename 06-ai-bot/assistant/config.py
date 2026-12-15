"""Settings come from environment variables or a .env file next to main.py."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


def load_dotenv(path: Path) -> None:
    """Minimal .env loader without extra dependencies."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


@dataclass(frozen=True)
class Config:
    bot_token: str
    admin_ids: frozenset[int]
    db_path: str
    business_name: str
    knowledge_path: Path


def load_config(base: Path) -> Config:
    load_dotenv(base / ".env")
    token = os.environ.get("BOT_TOKEN", "")
    if not token:
        raise SystemExit("BOT_TOKEN is not set: copy .env.example to .env and fill it in")
    if not (os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN")):
        print("Note: ANTHROPIC_API_KEY is not set; the SDK will try an `ant auth login` profile.")
    admins = frozenset(int(x) for x in os.environ.get("ADMIN_IDS", "").replace(" ", "").split(",") if x)
    return Config(
        bot_token=token,
        admin_ids=admins,
        db_path=os.environ.get("DB_PATH", str(base / "clinic.sqlite3")),
        business_name=os.environ.get("BUSINESS_NAME", "MintSmile Dental Clinic, Prague"),
        knowledge_path=Path(os.environ.get("KNOWLEDGE_FILE", base / "knowledge.md")),
    )
