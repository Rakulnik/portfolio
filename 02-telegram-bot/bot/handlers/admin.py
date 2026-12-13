"""Панель администратора: расписание, статистика, Excel, рассылка."""
from __future__ import annotations

import asyncio
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from html import escape

from aiogram import Bot, F, Router
from aiogram.exceptions import TelegramAPIError, TelegramRetryAfter
from aiogram.filters import Command
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import BufferedInputFile, CallbackQuery, Message

from .. import keyboards as kb
from ..config import Config
from ..db import Database
from ..export import bookings_to_xlsx
from ..slots import day_label


class AdminFlow(StatesGroup):
    broadcast_text = State()
    broadcast_confirm = State()


def setup(admin_ids: frozenset[int]) -> Router:
    """Роутер срабатывает только для пользователей из ADMIN_IDS."""
    router = Router(name="admin")
    router.message.filter(F.from_user.id.in_(admin_ids))
    router.callback_query.filter(F.from_user.id.in_(admin_ids))

    @router.message(Command("admin"))
    async def panel(message: Message, state: FSMContext) -> None:
        await state.clear()
        await message.answer("🛠 <b>Панель администратора</b>", reply_markup=kb.admin_kb())

    @router.callback_query(kb.AdminCB.filter(F.action.in_({"today", "tomorrow"})))
    async def schedule(cb: CallbackQuery, callback_data: kb.AdminCB, db: Database, config: Config) -> None:
        now = config.now()
        day = now.date() + timedelta(days=1 if callback_data.action == "tomorrow" else 0)
        start = datetime.combine(day, datetime.min.time())
        items = db.between(start, start + timedelta(days=1))
        by_master = defaultdict(list)
        for b in items:
            by_master[b.master].append(b)
        parts = [f"📋 <b>{day_label(day, now.date())}</b> — записей: {len(items)}"]
        for master, rows in by_master.items():
            lines = [f"  {b.start:%H:%M}–{b.end:%H:%M}  {escape(b.service)}\n"
                     f"        {escape(b.client_name or '')}, {escape(b.phone or '')}" for b in rows]
            parts.append(f"\n👤 <b>{escape(master)}</b>\n" + "\n".join(lines))
        if not items:
            parts.append("\nЗаписей нет.")
        await cb.message.edit_text("\n".join(parts), reply_markup=kb.admin_kb())
        await cb.answer()

    @router.callback_query(kb.AdminCB.filter(F.action == "stats"))
    async def stats(cb: CallbackQuery, db: Database, config: Config) -> None:
        now = config.now()
        month_start = now.replace(day=1, hour=0, minute=0)
        next_month = (month_start + timedelta(days=32)).replace(day=1)
        items = db.between(month_start, next_month, only_active=False)
        active = [b for b in items if b.status == "active"]
        done = [b for b in active if b.start < now]
        planned = [b for b in active if b.start >= now]
        cancelled = len(items) - len(active)
        top = Counter(b.service for b in active).most_common(3)
        load = Counter(b.master for b in active)
        text = (
            f"📊 <b>Статистика за {now:%m.%Y}</b>\n\n"
            f"Записей всего: <b>{len(items)}</b>\n"
            f"✅ Прошли: {len(done)} на {sum(b.price for b in done):,} ₽\n"
            f"🗓 Впереди: {len(planned)} на {sum(b.price for b in planned):,} ₽\n"
            f"❌ Отмены: {cancelled}"
            + (f" ({cancelled * 100 // len(items)}%)" if items else "")
            + "\n\n<b>Топ услуг:</b>\n"
            + ("\n".join(f"  {escape(n)} — {c}" for n, c in top) or "  —")
            + "\n\n<b>Загрузка мастеров:</b>\n"
            + ("\n".join(f"  {escape(n)} — {c}" for n, c in load.most_common()) or "  —")
        ).replace(",", " ")
        await cb.message.edit_text(text, reply_markup=kb.admin_kb())
        await cb.answer()

    @router.callback_query(kb.AdminCB.filter(F.action == "export"))
    async def export(cb: CallbackQuery, db: Database, config: Config) -> None:
        now = config.now()
        items = db.between(now - timedelta(days=30), now + timedelta(days=30), only_active=False)
        if not items:
            await cb.answer("За последние и ближайшие 30 дней записей нет", show_alert=True)
            return
        file = BufferedInputFile(bookings_to_xlsx(items), filename=f"zapisi_{now:%Y-%m-%d}.xlsx")
        await cb.message.answer_document(file, caption=f"📥 Записи ±30 дней: {len(items)} шт.")
        await cb.answer()

    # --- рассылка ---
    @router.callback_query(kb.AdminCB.filter(F.action == "broadcast"))
    async def broadcast_start(cb: CallbackQuery, state: FSMContext, db: Database) -> None:
        await state.set_state(AdminFlow.broadcast_text)
        await cb.message.answer(f"📣 Напишите текст рассылки. Получателей: {len(db.all_user_ids())}.\n"
                                "Отмена — /admin")
        await cb.answer()

    @router.message(AdminFlow.broadcast_text, F.text)
    async def broadcast_preview(message: Message, state: FSMContext) -> None:
        await state.update_data(text=message.html_text)
        await state.set_state(AdminFlow.broadcast_confirm)
        await message.answer(f"Так увидят клиенты:\n\n{message.html_text}", reply_markup=kb.broadcast_confirm_kb())

    @router.callback_query(AdminFlow.broadcast_confirm, kb.AdminCB.filter(F.action == "broadcast_cancel"))
    async def broadcast_cancel(cb: CallbackQuery, state: FSMContext) -> None:
        await state.clear()
        await cb.message.edit_text("Рассылка отменена.")
        await cb.answer()

    @router.callback_query(AdminFlow.broadcast_confirm, kb.AdminCB.filter(F.action == "broadcast_send"))
    async def broadcast_send(cb: CallbackQuery, state: FSMContext, db: Database, bot: Bot) -> None:
        text = (await state.get_data())["text"]
        await state.clear()
        await cb.message.edit_text("⏳ Рассылка запущена…")
        await cb.answer()
        ok = failed = 0
        for user_id in db.all_user_ids():
            try:
                await bot.send_message(user_id, text)
                ok += 1
            except TelegramRetryAfter as e:      # Telegram просит подождать — ждём и пробуем ещё раз
                await asyncio.sleep(e.retry_after)
                try:
                    await bot.send_message(user_id, text)
                    ok += 1
                except TelegramAPIError:
                    failed += 1
            except TelegramAPIError:              # пользователь заблокировал бота и т.п.
                failed += 1
            await asyncio.sleep(0.05)             # ~20 сообщений в секунду — в пределах лимитов
        await cb.message.answer(f"✅ Рассылка завершена. Доставлено: {ok}, не доставлено: {failed}.")

    return router
