"""
Минимальный бот на aiogram 3 для Mini App «Зерно и Пар».

Что делает:
  • /start — присылает reply-клавиатуру с кнопкой, которая открывает Mini App (WebAppInfo);
  • ставит Menu Button «Меню» рядом с полем ввода (тоже открывает Mini App);
  • принимает заказ из Telegram.WebApp.sendData() — он приходит как message.web_app_data.

Важно: sendData() работает ТОЛЬКО если Mini App открыт кнопкой reply-клавиатуры (KeyboardButton).
При запуске из Menu Button / inline-кнопки данные нужно отправлять на свой бэкенд
(с проверкой initData) и отвечать через answerWebAppQuery — см. README.

Запуск:
    pip install "aiogram>=3.4"
    set BOT_TOKEN=123456:ABC...           (Linux/macOS: export BOT_TOKEN=...)
    set WEBAPP_URL=https://<логин>.github.io/zerno-i-par/
    set ADMIN_CHAT_ID=123456789           (необязательно: куда дублировать заказы)
    python bot_example.py
"""

import asyncio
import json
import logging
import os

from aiogram import Bot, Dispatcher, F
from aiogram.filters import CommandStart
from aiogram.types import (
    KeyboardButton,
    MenuButtonWebApp,
    Message,
    ReplyKeyboardMarkup,
    WebAppInfo,
)

BOT_TOKEN = os.getenv("BOT_TOKEN", "")
WEBAPP_URL = os.getenv("WEBAPP_URL", "https://example.github.io/zerno-i-par/")
ADMIN_CHAT_ID = os.getenv("ADMIN_CHAT_ID")  # чат кофейни / бариста

MILK = {"regular": "обычное", "oat": "овсяное", "almond": "миндальное"}
SYRUPS = {"vanilla": "ваниль", "caramel": "солёная карамель", "hazelnut": "лесной орех", "coconut": "кокос"}

dp = Dispatcher()


def menu_keyboard() -> ReplyKeyboardMarkup:
    """Reply-клавиатура: именно такой запуск позволяет Mini App вызвать sendData()."""
    return ReplyKeyboardMarkup(
        keyboard=[[KeyboardButton(text="Открыть меню", web_app=WebAppInfo(url=WEBAPP_URL))]],
        resize_keyboard=True,
        input_field_placeholder="Нажмите «Открыть меню»",
    )


def rub(value: int) -> str:
    return f"{value:,}".replace(",", " ") + " ₽"


def format_order(order: dict) -> str:
    """Текст подтверждения заказа (обычный текст, без parse_mode — безопасно для любых данных)."""
    lines = [f"Заказ {order.get('id', '')} принят!", ""]
    for item in order.get("items", []):
        opts = []
        if item.get("size"):
            opts.append(item["size"])
        if item.get("milk") and item["milk"] != "regular":
            opts.append(f"{MILK.get(item['milk'], item['milk'])} молоко")
        if item.get("syrups"):
            opts.append("сироп: " + ", ".join(SYRUPS.get(s, s) for s in item["syrups"]))
        suffix = f" ({', '.join(opts)})" if opts else ""
        name = item.get("name") or item.get("id")
        lines.append(f"• {name}{suffix} × {item.get('qty')} — {rub(item.get('sum', 0))}")

    f = order.get("fulfillment", {})
    lines.append("")
    if f.get("type") == "pickup":
        when = "как можно скорее" if f.get("time") == "asap" else f"к {f.get('time')}"
        lines.append(f"Самовывоз: {f.get('address')}, {when}")
    else:
        lines.append(f"Доставка: {f.get('address')}")

    totals = order.get("totals", {})
    if totals.get("discount"):
        lines.append(f"Скидка по промокоду {order.get('promo')}: −{rub(totals['discount'])}")
    if f.get("type") == "delivery":
        lines.append("Доставка: " + (rub(totals["delivery"]) if totals.get("delivery") else "бесплатно"))
    lines.append(f"Итого: {rub(totals.get('total', 0))}")
    pay = "картой онлайн (демо)" if order.get("payment") == "card_demo" else "при получении"
    lines.append(f"Оплата: {pay}")
    if order.get("comment"):
        lines.append(f"Комментарий: {order['comment']}")
    return "\n".join(lines)


@dp.message(CommandStart())
async def on_start(message: Message) -> None:
    await message.answer(
        "Привет! Это демо-бот вымышленной кофейни «Зерно и Пар».\n"
        "Нажмите «Открыть меню», соберите заказ и отправьте его — он придёт сюда.",
        reply_markup=menu_keyboard(),
    )


@dp.message(F.web_app_data)
async def on_web_app_data(message: Message, bot: Bot) -> None:
    """Заказ из Mini App: message.web_app_data.data — строка JSON (до 4096 байт)."""
    try:
        order = json.loads(message.web_app_data.data)
        text = format_order(order)
    except (json.JSONDecodeError, TypeError, KeyError, ValueError):
        logging.exception("Некорректные данные из Mini App")
        await message.answer("Не получилось прочитать заказ. Попробуйте ещё раз.")
        return

    # В реальном проекте здесь: пересчитать цены на сервере (клиенту доверять нельзя),
    # сохранить заказ в БД, создать платёж и т.д.
    await message.answer(text, reply_markup=menu_keyboard())

    if ADMIN_CHAT_ID:
        customer = order.get("customer", {})
        await bot.send_message(
            ADMIN_CHAT_ID,
            f"Новый заказ от {customer.get('name')} ({customer.get('phone')})\n\n{text}",
        )


async def main() -> None:
    if not BOT_TOKEN:
        raise SystemExit("Укажите токен бота в переменной окружения BOT_TOKEN")
    logging.basicConfig(level=logging.INFO)
    bot = Bot(BOT_TOKEN)
    # Кнопка «Меню» слева от поля ввода. Удобно, но sendData() из неё не работает.
    await bot.set_chat_menu_button(menu_button=MenuButtonWebApp(text="Меню", web_app=WebAppInfo(url=WEBAPP_URL)))
    await dp.start_polling(bot)


if __name__ == "__main__":
    asyncio.run(main())
