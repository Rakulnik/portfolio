"""Entry point: python main.py"""
from __future__ import annotations

import asyncio
import logging
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import anthropic
from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.types import BotCommand

from assistant import handlers
from assistant.brain import Assistant
from assistant.config import load_config
from assistant.db import Database
from assistant.tools import ToolBox

CLINIC_TZ = ZoneInfo("Europe/Prague")


def clinic_now() -> datetime:
    """Local clinic time without tzinfo — the way slots are stored."""
    return datetime.now(CLINIC_TZ).replace(tzinfo=None, second=0, microsecond=0)


async def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    base = Path(__file__).parent
    config = load_config(base)
    db = Database(config.db_path)
    assistant = Assistant(
        client=anthropic.AsyncAnthropic(),   # reads ANTHROPIC_API_KEY from the environment / .env
        toolbox=ToolBox(db, now=clinic_now),
        business=config.business_name,
        knowledge=config.knowledge_path.read_text(encoding="utf-8"),
        now=clinic_now,
    )

    bot = Bot(config.bot_token, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    await bot.set_my_commands([
        BotCommand(command="start", description="Start over"),
        BotCommand(command="reset", description="New conversation"),
    ])
    dp = Dispatcher()
    dp.include_router(handlers.setup(assistant, db, config.admin_ids, clinic_now))
    try:
        await dp.start_polling(bot)
    finally:
        await bot.session.close()


if __name__ == "__main__":
    asyncio.run(main())
