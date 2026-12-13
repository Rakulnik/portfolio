"""Точка входа: python main.py"""
from __future__ import annotations

import asyncio
import logging
from pathlib import Path

from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.types import BotCommand

from bot.config import load_config
from bot.db import Database
from bot.handlers import admin, client
from bot.reminders import reminder_loop


def build_dispatcher(db: Database, config) -> Dispatcher:
    dp = Dispatcher(db=db, config=config)       # db и config попадают в аргументы хендлеров
    dp.include_router(admin.setup(config.admin_ids))  # админский роутер первым
    dp.include_router(client.router)
    return dp


async def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    config = load_config(Path(__file__).parent)
    db = Database(config.db_path)
    db.seed_demo()

    bot = Bot(config.bot_token, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    await bot.set_my_commands([
        BotCommand(command="start", description="Главное меню"),
        BotCommand(command="book", description="Записаться"),
        BotCommand(command="my", description="Мои записи"),
        BotCommand(command="prices", description="Услуги и цены"),
    ])
    dp = build_dispatcher(db, config)
    reminders = asyncio.create_task(reminder_loop(bot, db, config))
    try:
        await dp.start_polling(bot)
    finally:
        reminders.cancel()
        await bot.session.close()


if __name__ == "__main__":
    asyncio.run(main())
