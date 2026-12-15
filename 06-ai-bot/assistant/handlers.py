"""Telegram side: pass text to the assistant, notify the owner about bookings and hand-offs."""
from __future__ import annotations

import logging
from html import escape

import anthropic
from aiogram import Bot, F, Router
from aiogram.enums import ChatAction
from aiogram.filters import Command, CommandStart
from aiogram.types import Message

from .brain import Assistant
from .db import Database

log = logging.getLogger(__name__)

GREETING = ("Hi! I'm the MintSmile clinic assistant 🦷\n"
            "Ask me about prices, opening hours or book a visit — in English, Czech or Russian.")


def owner_text(event: dict, message: Message) -> str:
    user = message.from_user
    who = escape(user.full_name) + (f" (@{escape(user.username)})" if user and user.username else "")
    if event["type"] == "booking":
        a = event["appointment"]
        return (f"🗓 <b>New booking</b>\n{escape(a.slot)} — {escape(a.service)}\n"
                f"{escape(a.name)}, {escape(a.phone)}\nTelegram: {who}")
    mark = "🚨 <b>URGENT</b>" if event["urgent"] else "💬 <b>Needs a person</b>"
    return f"{mark}\n{escape(event['reason'])}\nClient: {who}, chat id <code>{event['chat_id']}</code>"


def setup(assistant: Assistant, db: Database, admin_ids: frozenset[int], now) -> Router:
    router = Router()

    @router.message(CommandStart())
    async def start(message: Message) -> None:
        assistant.reset(message.chat.id)
        await message.answer(GREETING)

    @router.message(Command("reset"))
    async def reset(message: Message) -> None:
        assistant.reset(message.chat.id)
        await message.answer("Starting a new conversation.")

    @router.message(Command("bookings"), F.from_user.id.in_(admin_ids))
    async def bookings(message: Message) -> None:
        rows = db.upcoming(now())
        if not rows:
            await message.answer("No upcoming bookings.")
            return
        lines = [f"{escape(a.slot)} — {escape(a.service)}, {escape(a.name)}, {escape(a.phone)}" for a in rows[:30]]
        await message.answer("<b>Upcoming bookings</b>\n" + "\n".join(lines))

    @router.message(F.text)
    async def chat(message: Message, bot: Bot) -> None:
        await bot.send_chat_action(message.chat.id, ChatAction.TYPING)
        try:
            reply = await assistant.reply(message.chat.id, message.text)
        except anthropic.RateLimitError:
            await message.answer("We're getting a lot of messages right now — please try again in a minute.")
            return
        except (anthropic.APIConnectionError, anthropic.APIStatusError) as e:
            log.exception("Claude API error: %s", e)
            await message.answer("Sorry, I can't answer right now. Please call us at +420 222 000 148.")
            return
        await message.answer(escape(reply.text))
        for event in reply.events:
            for admin in admin_ids:
                await bot.send_message(admin, owner_text(event, message))

    @router.message()
    async def other(message: Message) -> None:
        await message.answer("I can read text messages only — please type your question.")

    return router
