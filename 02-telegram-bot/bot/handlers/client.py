"""Сценарий клиента: запись, мои записи, цены, контакты."""
from __future__ import annotations

from datetime import date, datetime, timedelta
from html import escape

from aiogram import Bot, F, Router
from aiogram.filters import Command, CommandStart
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import CallbackQuery, Message

from .. import keyboards as kb
from ..config import Config
from ..db import Database, Service, SlotTaken
from ..slots import WEEKDAYS, day_label, free_slots, upcoming_days
from ..texts import booking_card, normalize_phone, notify_admins

router = Router(name="client")


class BookingFlow(StatesGroup):
    service = State()
    master = State()
    day = State()
    time = State()
    phone = State()
    confirm = State()


# ---------- вспомогательное ----------

def candidate_slots(db: Database, now: datetime, day: date, service: Service,
                    master_id: int) -> list[tuple[datetime, int]]:
    """Свободное время на день. Для «любого мастера» — объединение по всем мастерам."""
    master_ids = [master_id] if master_id else [m.id for m in db.masters()]
    found: dict[datetime, int] = {}
    for mid in master_ids:
        for t in free_slots(day, service.duration, db.busy(mid, day), now):
            found.setdefault(t, mid)
    return sorted(found.items())


async def summary(state: FSMContext, db: Database) -> str:
    data = await state.get_data()
    lines = []
    if svc := db.service(data.get("service_id", 0)):
        lines.append(f"💈 <b>{escape(svc.name)}</b> — {svc.price} ₽, {svc.duration} мин")
    if "master_id" in data:
        m = db.master(data["master_id"]) if data["master_id"] else None
        lines.append(f"👤 Мастер: {escape(m.name) if m else 'любой свободный'}")
    if "start" in data:
        start = datetime.fromisoformat(data["start"])
        lines.append(f"🗓 {WEEKDAYS[start.weekday()]}, {start:%d.%m} в {start:%H:%M}")
    elif "day" in data:
        d = date.fromisoformat(data["day"])
        lines.append(f"🗓 {WEEKDAYS[d.weekday()]}, {d:%d.%m}")
    return "\n".join(lines)


async def show_services(msg: Message, state: FSMContext, db: Database, edit: bool = True) -> None:
    await state.set_state(BookingFlow.service)
    text = "Выберите услугу:"
    markup = kb.services_kb(db.services())
    if edit:
        await msg.edit_text(text, reply_markup=markup)
    else:
        await msg.answer(text, reply_markup=markup)


async def show_masters(msg: Message, state: FSMContext, db: Database) -> None:
    await state.set_state(BookingFlow.master)
    await msg.edit_text(f"{await summary(state, db)}\n\nК какому мастеру записать?",
                        reply_markup=kb.masters_kb(db.masters()))


async def show_days(msg: Message, state: FSMContext, db: Database, config: Config) -> None:
    data = await state.get_data()
    svc = db.service(data["service_id"])
    now = config.now()
    days = upcoming_days(now.date())
    available = {d for d in days if candidate_slots(db, now, d, svc, data["master_id"])}
    await state.set_state(BookingFlow.day)
    await msg.edit_text(f"{await summary(state, db)}\n\nВыберите день:",
                        reply_markup=kb.days_kb(days, now.date(), available))


async def show_times(msg: Message, state: FSMContext, db: Database, config: Config) -> bool:
    data = await state.get_data()
    svc = db.service(data["service_id"])
    now = config.now()
    day = date.fromisoformat(data["day"])
    slots = candidate_slots(db, now, day, svc, data["master_id"])
    if not slots:
        return False
    await state.set_state(BookingFlow.time)
    await msg.edit_text(f"{await summary(state, db)}\n\nСвободное время на <b>{day_label(day, now.date())}</b>:",
                        reply_markup=kb.times_kb(slots))
    return True


async def show_confirm(target: Message, state: FSMContext, db: Database, edit: bool) -> None:
    data = await state.get_data()
    await state.set_state(BookingFlow.confirm)
    text = f"Проверьте запись:\n\n{await summary(state, db)}\n📞 {escape(data['phone'])}"
    if edit:
        await target.edit_text(text, reply_markup=kb.confirm_kb())
    else:
        await target.answer(text, reply_markup=kb.confirm_kb())


# ---------- меню ----------

@router.message(CommandStart())
async def cmd_start(message: Message, state: FSMContext, db: Database, config: Config) -> None:
    await state.clear()
    user = message.from_user
    db.upsert_user(user.id, user.full_name, user.username)
    await message.answer(
        f"Здравствуйте, {escape(user.first_name)}! 👋\n\n"
        f"Это бот <b>{escape(config.business_name)}</b>.\n"
        "Здесь можно за полминуты записаться к мастеру, посмотреть цены "
        "и отменить запись. Накануне визита я пришлю напоминание.",
        reply_markup=kb.main_menu(),
    )


@router.message(F.text == kb.BTN_PRICES)
@router.message(Command("prices"))
async def prices(message: Message, db: Database) -> None:
    lines = [f"• {escape(s.name)} — <b>{s.price} ₽</b> ({s.duration} мин)" for s in db.services()]
    await message.answer("💈 <b>Услуги и цены</b>\n\n" + "\n".join(lines))


@router.message(F.text == kb.BTN_CONTACTS)
async def contacts(message: Message, config: Config) -> None:
    await message.answer(
        f"📍 <b>{escape(config.business_name)}</b>\n{escape(config.address)}\n"
        f"📞 {escape(config.phone)}\n🕙 Ежедневно с 10:00 до 21:00"
    )


@router.message(F.text == kb.BTN_BOOK)
@router.message(Command("book"))
async def book(message: Message, state: FSMContext, db: Database) -> None:
    await state.clear()
    user = message.from_user
    db.upsert_user(user.id, user.full_name, user.username)
    await show_services(message, state, db, edit=False)


# ---------- шаги записи ----------

@router.callback_query(BookingFlow.service, kb.ServiceCB.filter())
async def pick_service(cb: CallbackQuery, callback_data: kb.ServiceCB, state: FSMContext, db: Database) -> None:
    await state.update_data(service_id=callback_data.id)
    await show_masters(cb.message, state, db)
    await cb.answer()


@router.callback_query(BookingFlow.master, kb.MasterCB.filter())
async def pick_master(cb: CallbackQuery, callback_data: kb.MasterCB, state: FSMContext,
                      db: Database, config: Config) -> None:
    await state.update_data(master_id=callback_data.id)
    await show_days(cb.message, state, db, config)
    await cb.answer()


@router.callback_query(BookingFlow.day, kb.DayCB.filter())
async def pick_day(cb: CallbackQuery, callback_data: kb.DayCB, state: FSMContext,
                   db: Database, config: Config) -> None:
    await state.update_data(day=callback_data.value)
    if not await show_times(cb.message, state, db, config):
        await cb.answer("На этот день свободного времени уже нет", show_alert=True)
        await show_days(cb.message, state, db, config)
        return
    await cb.answer()


@router.callback_query(BookingFlow.time, kb.TimeCB.filter())
async def pick_time(cb: CallbackQuery, callback_data: kb.TimeCB, state: FSMContext,
                    db: Database) -> None:
    data = await state.get_data()
    hh, mm = int(callback_data.value[:2]), int(callback_data.value[2:])
    start = datetime.combine(date.fromisoformat(data["day"]), datetime.min.time()).replace(hour=hh, minute=mm)
    await state.update_data(start=start.isoformat(), chosen_master_id=callback_data.master_id)
    await cb.answer()

    phone = db.get_phone(cb.from_user.id)
    if phone:
        await state.update_data(phone=phone)
        await show_confirm(cb.message, state, db, edit=True)
        return
    await state.set_state(BookingFlow.phone)
    await cb.message.edit_text(f"{await summary(state, db)}\n\nОстался номер телефона — "
                               "мастер позвонит, если что-то изменится.")
    await cb.message.answer("Нажмите кнопку ниже или напишите номер вручную 👇", reply_markup=kb.phone_request())


@router.message(BookingFlow.phone, F.contact | F.text)
async def got_phone(message: Message, state: FSMContext, db: Database) -> None:
    raw = message.contact.phone_number if message.contact else message.text
    phone = normalize_phone(raw)
    if not phone:
        await message.answer("Не похоже на номер телефона 🤔 Пример: +7 900 123-45-67")
        return
    db.set_phone(message.from_user.id, phone)
    await state.update_data(phone=phone)
    await message.answer("Номер сохранён ✅", reply_markup=kb.main_menu())
    await show_confirm(message, state, db, edit=False)


@router.callback_query(BookingFlow.confirm, kb.NavCB.filter(F.to == "confirm"))
async def confirm(cb: CallbackQuery, state: FSMContext, db: Database, config: Config, bot: Bot) -> None:
    data = await state.get_data()
    svc = db.service(data["service_id"])
    start = datetime.fromisoformat(data["start"])
    now = config.now()
    if start <= now:
        await cb.answer("Это время уже прошло, выберите другое", show_alert=True)
        await show_days(cb.message, state, db, config)
        return
    try:
        booking_id = db.create_booking(
            user_id=cb.from_user.id, client_name=cb.from_user.full_name, phone=data["phone"],
            service=svc, master_id=data["chosen_master_id"], start=start,
            remind=start - now > timedelta(hours=2),
        )
    except SlotTaken:
        await cb.answer("Ой, это время только что заняли. Выберите другое 🙏", show_alert=True)
        if not await show_times(cb.message, state, db, config):
            await show_days(cb.message, state, db, config)
        return

    await state.clear()
    booking = db.booking(booking_id)
    await cb.message.edit_text(
        f"✅ <b>Вы записаны!</b>\n\n{booking_card(booking)}\n\n"
        f"📍 {escape(config.address)}\nНапомню о визите за 2 часа. "
        "Отменить запись можно в разделе «Мои записи»."
    )
    await cb.answer("Готово!")
    await notify_admins(bot, config.admin_ids, f"🆕 <b>Новая запись</b>\n\n{booking_card(booking, with_client=True)}")


# ---------- навигация ----------

@router.callback_query(kb.NavCB.filter(F.to == "cancel"))
async def nav_cancel(cb: CallbackQuery, state: FSMContext) -> None:
    await state.clear()
    await cb.message.edit_text("Запись не оформлена. Чтобы начать заново, нажмите «📅 Записаться».")
    await cb.answer()


@router.callback_query(kb.NavCB.filter(F.to == "full"))
async def nav_full(cb: CallbackQuery) -> None:
    await cb.answer("На этот день всё занято — выберите другой", show_alert=True)


@router.callback_query(kb.NavCB.filter(F.to.in_({"services", "masters", "days"})))
async def nav_back(cb: CallbackQuery, callback_data: kb.NavCB, state: FSMContext,
                   db: Database, config: Config) -> None:
    if await state.get_state() is None:
        await cb.answer("Кнопка устарела — нажмите «📅 Записаться»", show_alert=True)
        return
    if callback_data.to == "services":
        await show_services(cb.message, state, db)
    elif callback_data.to == "masters":
        await show_masters(cb.message, state, db)
    else:
        await show_days(cb.message, state, db, config)
    await cb.answer()


# ---------- мои записи ----------

async def render_my(user_id: int, db: Database, config: Config) -> tuple[str, object]:
    items = db.user_upcoming(user_id, config.now())
    if not items:
        return "У вас нет предстоящих записей. Нажмите «📅 Записаться» 🙂", None
    text = "🗒 <b>Ваши записи</b>\n\n" + "\n\n".join(booking_card(b) for b in items)
    return text, kb.my_bookings_kb(items)


@router.message(F.text == kb.BTN_MY)
@router.message(Command("my"))
async def my_bookings(message: Message, db: Database, config: Config) -> None:
    text, markup = await render_my(message.from_user.id, db, config)
    await message.answer(text, reply_markup=markup)


@router.callback_query(kb.CancelCB.filter())
async def cancel_booking(cb: CallbackQuery, callback_data: kb.CancelCB, db: Database,
                         config: Config, bot: Bot) -> None:
    booking = db.booking(callback_data.id)
    if not booking or not db.cancel(callback_data.id, user_id=cb.from_user.id):
        await cb.answer("Запись уже отменена", show_alert=True)
    else:
        await cb.answer("Запись отменена")
        await notify_admins(bot, config.admin_ids,
                            f"❌ <b>Клиент отменил запись</b>\n\n{booking_card(booking, with_client=True)}")
    text, markup = await render_my(cb.from_user.id, db, config)
    await cb.message.edit_text(text, reply_markup=markup)


@router.callback_query()
async def stale_button(cb: CallbackQuery) -> None:
    await cb.answer("Кнопка устарела — нажмите «📅 Записаться»", show_alert=True)
