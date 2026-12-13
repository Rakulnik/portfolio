"""Фоновая задача: напоминание клиенту за 2 часа до визита."""
from __future__ import annotations

import asyncio
import logging
from datetime import timedelta
from html import escape

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError

from .config import Config
from .db import Database
from .texts import booking_card

log = logging.getLogger(__name__)
REMIND_BEFORE = timedelta(hours=2)


async def send_due_reminders(bot: Bot, db: Database, config: Config) -> int:
    sent = 0
    for b in db.due_reminders(config.now(), REMIND_BEFORE):
        try:
            await bot.send_message(
                b.user_id,
                f"⏰ <b>Напоминаем о записи</b>\n\n{booking_card(b)}\n\n📍 {escape(config.address)}\n"
                "Если планы изменились — отмените запись в «🗒 Мои записи».",
            )
            sent += 1
        except TelegramAPIError as exc:
            log.warning("Напоминание %s не доставлено: %s", b.id, exc)
        db.mark_reminded(b.id)
    return sent


async def reminder_loop(bot: Bot, db: Database, config: Config, interval: int = 60) -> None:
    while True:
        try:
            await send_due_reminders(bot, db, config)
        except Exception:  # фоновая задача не должна падать навсегда
            log.exception("Ошибка в цикле напоминаний")
        await asyncio.sleep(interval)
