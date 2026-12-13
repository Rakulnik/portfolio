from __future__ import annotations

from datetime import date, datetime

from aiogram.filters.callback_data import CallbackData
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, KeyboardButton, ReplyKeyboardMarkup
from aiogram.utils.keyboard import InlineKeyboardBuilder

from .db import Booking, Master, Service
from .slots import day_label

BTN_BOOK = "📅 Записаться"
BTN_MY = "🗒 Мои записи"
BTN_PRICES = "💈 Услуги и цены"
BTN_CONTACTS = "📍 Контакты"


class ServiceCB(CallbackData, prefix="svc"):
    id: int


class MasterCB(CallbackData, prefix="mst"):
    id: int  # 0 — любой свободный мастер


class DayCB(CallbackData, prefix="day"):
    value: str  # 2026-12-15


class TimeCB(CallbackData, prefix="tm"):
    value: str  # 1030 (двоеточие нельзя — это разделитель callback_data)
    master_id: int


class NavCB(CallbackData, prefix="nav"):
    to: str  # services | masters | days | times | cancel | confirm


class CancelCB(CallbackData, prefix="cnl"):
    id: int


class AdminCB(CallbackData, prefix="adm"):
    action: str


def main_menu() -> ReplyKeyboardMarkup:
    return ReplyKeyboardMarkup(
        keyboard=[[KeyboardButton(text=BTN_BOOK), KeyboardButton(text=BTN_MY)],
                  [KeyboardButton(text=BTN_PRICES), KeyboardButton(text=BTN_CONTACTS)]],
        resize_keyboard=True,
    )


def phone_request() -> ReplyKeyboardMarkup:
    return ReplyKeyboardMarkup(
        keyboard=[[KeyboardButton(text="📱 Отправить мой номер", request_contact=True)]],
        resize_keyboard=True, one_time_keyboard=True,
        input_field_placeholder="или напишите номер: +7 900 000-00-00",
    )


def services_kb(services: list[Service]) -> InlineKeyboardMarkup:
    kb = InlineKeyboardBuilder()
    for s in services:
        kb.button(text=f"{s.name} · {s.price} ₽ · {s.duration} мин", callback_data=ServiceCB(id=s.id))
    kb.button(text="✖ Отмена", callback_data=NavCB(to="cancel"))
    kb.adjust(1)
    return kb.as_markup()


def masters_kb(masters: list[Master]) -> InlineKeyboardMarkup:
    kb = InlineKeyboardBuilder()
    kb.row(InlineKeyboardButton(text="🎲 Любой свободный мастер", callback_data=MasterCB(id=0).pack()))
    kb.row(*[InlineKeyboardButton(text=m.name, callback_data=MasterCB(id=m.id).pack()) for m in masters],
           width=3)
    kb.row(InlineKeyboardButton(text="◀ Назад", callback_data=NavCB(to="services").pack()))
    return kb.as_markup()


def days_kb(days: list[date], today: date, available: set[date]) -> InlineKeyboardMarkup:
    kb = InlineKeyboardBuilder()
    for d in days:
        if d in available:
            kb.button(text=day_label(d, today), callback_data=DayCB(value=d.isoformat()))
        else:
            kb.button(text=f"{day_label(d, today)} — нет мест", callback_data=NavCB(to="full"))
    kb.button(text="◀ Назад", callback_data=NavCB(to="masters"))
    kb.adjust(2)
    return kb.as_markup()


def times_kb(slots: list[tuple[datetime, int]]) -> InlineKeyboardMarkup:
    kb = InlineKeyboardBuilder()
    for start, master_id in slots:
        kb.button(text=f"{start:%H:%M}", callback_data=TimeCB(value=f"{start:%H%M}", master_id=master_id))
    kb.button(text="◀ Другой день", callback_data=NavCB(to="days"))
    kb.adjust(*([4] * ((len(slots) + 3) // 4)), 1)
    return kb.as_markup()


def confirm_kb() -> InlineKeyboardMarkup:
    kb = InlineKeyboardBuilder()
    kb.button(text="✅ Подтвердить", callback_data=NavCB(to="confirm"))
    kb.button(text="✖ Отмена", callback_data=NavCB(to="cancel"))
    kb.adjust(2)
    return kb.as_markup()


def my_bookings_kb(bookings: list[Booking]) -> InlineKeyboardMarkup:
    kb = InlineKeyboardBuilder()
    for b in bookings:
        kb.button(text=f"✖ Отменить {b.start:%d.%m %H:%M}", callback_data=CancelCB(id=b.id))
    kb.adjust(1)
    return kb.as_markup()


def admin_kb() -> InlineKeyboardMarkup:
    kb = InlineKeyboardBuilder()
    kb.button(text="📋 Сегодня", callback_data=AdminCB(action="today"))
    kb.button(text="📋 Завтра", callback_data=AdminCB(action="tomorrow"))
    kb.button(text="📊 Статистика за месяц", callback_data=AdminCB(action="stats"))
    kb.button(text="📥 Выгрузка в Excel", callback_data=AdminCB(action="export"))
    kb.button(text="📣 Рассылка", callback_data=AdminCB(action="broadcast"))
    kb.adjust(2, 1, 1, 1)
    return kb.as_markup()


def broadcast_confirm_kb() -> InlineKeyboardMarkup:
    kb = InlineKeyboardBuilder()
    kb.button(text="📣 Отправить всем", callback_data=AdminCB(action="broadcast_send"))
    kb.button(text="✖ Отмена", callback_data=AdminCB(action="broadcast_cancel"))
    kb.adjust(2)
    return kb.as_markup()
