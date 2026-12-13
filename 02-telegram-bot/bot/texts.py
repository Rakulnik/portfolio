"""Форматирование сообщений и общие утилиты."""
from __future__ import annotations

import logging
import re
from html import escape

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError

from .db import Booking
from .slots import WEEKDAYS

log = logging.getLogger(__name__)


def normalize_phone(text: str) -> str | None:
    """'8 900 123-45-67', '+79001234567', '9001234567' -> '+7 (900) 123-45-67'."""
    digits = re.sub(r"\D", "", text or "")
    if len(digits) == 11 and digits[0] in "78":
        digits = digits[1:]
    if len(digits) != 10 or digits[0] != "9":
        return None
    return f"+7 ({digits[:3]}) {digits[3:6]}-{digits[6:8]}-{digits[8:]}"


def when(b: Booking) -> str:
    return f"{WEEKDAYS[b.start.weekday()]}, {b.start:%d.%m} в {b.start:%H:%M}"


def booking_card(b: Booking, with_client: bool = False) -> str:
    lines = [
        f"🗓 <b>{when(b)}</b>",
        f"💈 {escape(b.service)} — {b.price} ₽",
        f"👤 Мастер: {escape(b.master)}",
    ]
    if with_client:
        lines.append(f"📞 {escape(b.client_name or '')}, {escape(b.phone or '')}")
    return "\n".join(lines)


async def notify_admins(bot: Bot, admin_ids, text: str) -> None:
    for admin_id in admin_ids:
        try:
            await bot.send_message(admin_id, text)
        except TelegramAPIError as exc:
            log.warning("Не удалось уведомить админа %s: %s", admin_id, exc)
