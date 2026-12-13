"""Настройки берутся из переменных окружения или файла .env рядом с main.py."""
from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path


def load_dotenv(path: Path) -> None:
    """Минимальный загрузчик .env без внешних зависимостей."""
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
    tz_offset: int          # часовой пояс салона, часы от UTC (Москва = 3)
    business_name: str
    address: str
    phone: str

    @property
    def tz(self) -> timezone:
        return timezone(timedelta(hours=self.tz_offset))

    def now(self) -> datetime:
        """Текущее время салона без tzinfo — так оно хранится в базе."""
        return datetime.now(self.tz).replace(tzinfo=None, second=0, microsecond=0)


def load_config(base_dir: Path) -> Config:
    load_dotenv(base_dir / ".env")
    token = os.getenv("BOT_TOKEN", "")
    if not token:
        raise SystemExit("Не задан BOT_TOKEN. Скопируйте .env.example в .env и впишите токен от @BotFather.")
    admins = {int(x) for x in os.getenv("ADMIN_IDS", "").replace(" ", "").split(",") if x}
    return Config(
        bot_token=token,
        admin_ids=frozenset(admins),
        db_path=os.getenv("DB_PATH", str(base_dir / "data.sqlite3")),
        tz_offset=int(os.getenv("TZ_OFFSET", "3")),
        business_name=os.getenv("BUSINESS_NAME", "Барбершоп «Лезвие»"),
        address=os.getenv("ADDRESS", "г. Москва, ул. Примерная, 10"),
        phone=os.getenv("PHONE", "+7 (900) 000-00-00"),
    )
