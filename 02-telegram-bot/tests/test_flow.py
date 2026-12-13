"""Сквозной тест диалога без настоящего Telegram: запросы бота перехватываются фейковой сессией."""
from __future__ import annotations

from datetime import datetime, timedelta
from itertools import count

import pytest
from aiogram import Bot
from aiogram.client.session.base import BaseSession
from aiogram.methods import AnswerCallbackQuery, EditMessageText, SendDocument, SendMessage, TelegramMethod
from aiogram.types import CallbackQuery, Chat, Contact, Message, Update, User

from bot import keyboards as kb
from bot.config import Config
from bot.db import Database
from bot.handlers import client
from main import build_dispatcher

USER = User(id=111, is_bot=False, first_name="Иван", last_name="Петров", username="ivan")
ADMIN = User(id=999, is_bot=False, first_name="Админ")
ids = count(1)


class FakeSession(BaseSession):
    def __init__(self):
        super().__init__()
        self.requests: list[TelegramMethod] = []

    async def make_request(self, bot, method, timeout=None):
        self.requests.append(method)
        if isinstance(method, (SendMessage, EditMessageText, SendDocument)):
            chat_id = getattr(method, "chat_id", None) or USER.id
            return Message(message_id=next(ids), date=datetime.now(),
                           chat=Chat(id=chat_id, type="private"), text=getattr(method, "text", None))
        return True

    async def stream_content(self, *args, **kwargs):
        raise NotImplementedError

    async def close(self):
        pass

    def texts(self) -> list[str]:
        return [r.text for r in self.requests if isinstance(r, (SendMessage, EditMessageText))]

    def last_markup(self):
        for r in reversed(self.requests):
            if isinstance(r, (SendMessage, EditMessageText)) and r.reply_markup is not None:
                return r.reply_markup
        return None


def config() -> Config:
    return Config(bot_token="123456:TEST", admin_ids=frozenset({ADMIN.id}), db_path=":memory:",
                  tz_offset=3, business_name="Барбершоп «Лезвие»", address="ул. Примерная, 10",
                  phone="+7 (900) 000-00-00")


@pytest.fixture
def env():
    cfg = config()
    db = Database(":memory:")
    db.seed_demo()
    session = FakeSession()
    bot = Bot(cfg.bot_token, session=session)
    client.router._parent_router = None   # роутер модульный: в каждом тесте подключаем к новому диспетчеру
    dp = build_dispatcher(db, cfg)
    return bot, dp, db, session, cfg


def msg(text=None, user=USER, contact=None) -> Update:
    return Update(update_id=next(ids), message=Message(
        message_id=next(ids), date=datetime.now(), chat=Chat(id=user.id, type="private"),
        from_user=user, text=text, contact=contact))


def press(data: str, user=USER) -> Update:
    return Update(update_id=next(ids), callback_query=CallbackQuery(
        id=str(next(ids)), from_user=user, chat_instance="x", data=data,
        message=Message(message_id=next(ids), date=datetime.now(),
                        chat=Chat(id=user.id, type="private"), from_user=user, text="…")))


def first_button(markup, prefix: str) -> str:
    for row in markup.inline_keyboard:
        for b in row:
            if b.callback_data and b.callback_data.startswith(prefix):
                return b.callback_data
    raise AssertionError(f"нет кнопки {prefix}")


async def test_full_booking_flow(env):
    bot, dp, db, s, cfg = env
    await dp.feed_update(bot, msg("/start"))
    assert "Здравствуйте, Иван" in s.texts()[-1]

    await dp.feed_update(bot, msg(kb.BTN_BOOK))
    await dp.feed_update(bot, press(kb.ServiceCB(id=1).pack()))
    assert "К какому мастеру" in s.texts()[-1]
    await dp.feed_update(bot, press(kb.MasterCB(id=0).pack()))
    assert "Выберите день" in s.texts()[-1]

    tomorrow = (cfg.now() + timedelta(days=1)).date().isoformat()
    await dp.feed_update(bot, press(kb.DayCB(value=tomorrow).pack()))
    assert "Свободное время" in s.texts()[-1]
    time_btn = first_button(s.last_markup(), "tm:")
    assert time_btn.startswith("tm:1000")
    await dp.feed_update(bot, press(time_btn))
    assert "номер телефона" in " ".join(s.texts()[-2:])

    await dp.feed_update(bot, msg("12"))
    assert "Не похоже" in s.texts()[-1]
    await dp.feed_update(bot, msg(contact=Contact(phone_number="79001234567", first_name="Иван", user_id=USER.id)))
    assert "Проверьте запись" in s.texts()[-1]

    await dp.feed_update(bot, press(kb.NavCB(to="confirm").pack()))
    texts = s.texts()
    assert any("Вы записаны" in t for t in texts)
    admin_msgs = [r for r in s.requests if isinstance(r, SendMessage) and r.chat_id == ADMIN.id]
    assert admin_msgs and "Новая запись" in admin_msgs[-1].text and "+7 (900) 123-45-67" in admin_msgs[-1].text

    upcoming = db.user_upcoming(USER.id, cfg.now())
    assert len(upcoming) == 1 and upcoming[0].start.strftime("%H:%M") == "10:00"

    # второй клиент не может занять то же время у того же мастера: в списке 10:00 у мастера 1 нет
    other = User(id=222, is_bot=False, first_name="Пётр")
    await dp.feed_update(bot, msg(kb.BTN_BOOK, user=other))
    await dp.feed_update(bot, press(kb.ServiceCB(id=1).pack(), user=other))
    await dp.feed_update(bot, press(kb.MasterCB(id=1).pack(), user=other))
    await dp.feed_update(bot, press(kb.DayCB(value=tomorrow).pack(), user=other))
    assert first_button(s.last_markup(), "tm:").startswith("tm:1100")

    # отмена своей записи
    await dp.feed_update(bot, msg(kb.BTN_MY))
    cancel_btn = first_button(s.last_markup(), "cnl:")
    await dp.feed_update(bot, press(cancel_btn))
    assert db.user_upcoming(USER.id, cfg.now()) == []
    assert any(isinstance(r, AnswerCallbackQuery) and r.text == "Запись отменена" for r in s.requests)


async def test_admin_panel_and_access(env):
    bot, dp, db, s, cfg = env
    svc = db.services()[0]
    start = datetime.combine(cfg.now().date() + timedelta(days=1), datetime.min.time()).replace(hour=15)
    db.create_booking(user_id=USER.id, client_name="Иван", phone="+7 (900) 123-45-67",
                      service=svc, master_id=1, start=start)

    # обычному пользователю /admin ничего не открывает
    before = len(s.requests)
    await dp.feed_update(bot, msg("/admin"))
    assert not any("Панель администратора" in (getattr(r, "text", "") or "") for r in s.requests[before:])

    await dp.feed_update(bot, msg("/admin", user=ADMIN))
    assert "Панель администратора" in s.texts()[-1]
    await dp.feed_update(bot, press(kb.AdminCB(action="tomorrow").pack(), user=ADMIN))
    assert "15:00" in s.texts()[-1] and "Иван" in s.texts()[-1]
    await dp.feed_update(bot, press(kb.AdminCB(action="stats").pack(), user=ADMIN))
    assert "Статистика" in s.texts()[-1]
    await dp.feed_update(bot, press(kb.AdminCB(action="export").pack(), user=ADMIN))
    assert any(isinstance(r, SendDocument) for r in s.requests)

    # рассылка
    db.upsert_user(USER.id, "Иван", None)
    await dp.feed_update(bot, press(kb.AdminCB(action="broadcast").pack(), user=ADMIN))
    await dp.feed_update(bot, msg("Скидка 20% в понедельник!", user=ADMIN))
    await dp.feed_update(bot, press(kb.AdminCB(action="broadcast_send").pack(), user=ADMIN))
    delivered = [r for r in s.requests if isinstance(r, SendMessage) and r.chat_id == USER.id
                 and "Скидка" in r.text]
    assert delivered
    assert "Доставлено: 1" in s.texts()[-1]
