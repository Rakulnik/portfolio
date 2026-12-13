"""Выгрузка записей в Excel для администратора."""
from __future__ import annotations

from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

from .db import Booking

STATUS = {"active": "Активна", "cancelled": "Отменена"}


def bookings_to_xlsx(bookings: list[Booking]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Записи"
    ws.append(["№", "Дата", "Время", "Услуга", "Мастер", "Клиент", "Телефон", "Цена, ₽", "Статус"])
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="2F3B52")
    for b in bookings:
        ws.append([b.id, b.start.strftime("%d.%m.%Y"), b.start.strftime("%H:%M"), b.service, b.master,
                   b.client_name, b.phone, b.price, STATUS.get(b.status, b.status)])
    for col, width in zip("ABCDEFGHI", (6, 12, 8, 22, 12, 24, 20, 10, 12)):
        ws.column_dimensions[col].width = width
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()
