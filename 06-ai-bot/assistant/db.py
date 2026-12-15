"""SQLite storage: appointments and hand-offs to a human.

The schedule is generated from opening hours; a slot is free when no appointment
holds it. A UNIQUE constraint on the slot makes double booking impossible even if
two clients confirm the same time at once.
"""
from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from datetime import date, datetime, timedelta

SLOT_FMT = "%Y-%m-%d %H:%M"

# weekday() -> (first hour, last start hour); Sunday closed
OPENING_HOURS = {0: (8, 17), 1: (8, 17), 2: (8, 17), 3: (8, 17), 4: (8, 15), 5: (9, 12)}
BOOKING_HORIZON_DAYS = 21


class SlotTaken(Exception):
    pass


class InvalidSlot(Exception):
    pass


@dataclass(frozen=True)
class Appointment:
    id: int
    slot: str
    service: str
    name: str
    phone: str
    chat_id: int


class Database:
    def __init__(self, path: str = ":memory:") -> None:
        self.conn = sqlite3.connect(path)
        self.conn.row_factory = sqlite3.Row
        self.conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS appointments (
                id INTEGER PRIMARY KEY,
                slot TEXT NOT NULL UNIQUE,
                service TEXT NOT NULL,
                name TEXT NOT NULL,
                phone TEXT NOT NULL,
                chat_id INTEGER NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS handoffs (
                id INTEGER PRIMARY KEY,
                chat_id INTEGER NOT NULL,
                reason TEXT NOT NULL,
                urgent INTEGER NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            """
        )

    # ---------------------------------------------------------------- slots
    @staticmethod
    def day_slots(day: date) -> list[str]:
        hours = OPENING_HOURS.get(day.weekday())
        if not hours:
            return []
        first, last = hours
        return [f"{day.isoformat()} {h:02d}:00" for h in range(first, last + 1)]

    def free_slots(self, day: date, now: datetime) -> list[str]:
        if day < now.date() or day > now.date() + timedelta(days=BOOKING_HORIZON_DAYS):
            return []
        taken = {r["slot"] for r in self.conn.execute(
            "SELECT slot FROM appointments WHERE slot LIKE ?", (f"{day.isoformat()}%",))}
        earliest = now + timedelta(hours=1)  # no bookings for the next hour
        return [s for s in self.day_slots(day)
                if s not in taken and datetime.strptime(s, SLOT_FMT) >= earliest]

    # ---------------------------------------------------------------- booking
    def book(self, slot: str, service: str, name: str, phone: str, chat_id: int, now: datetime) -> Appointment:
        try:
            when = datetime.strptime(slot, SLOT_FMT)
        except ValueError as e:
            raise InvalidSlot(f"Slot must look like 2026-12-17 10:00, got {slot!r}") from e
        if slot not in self.free_slots(when.date(), now):
            if slot in self.day_slots(when.date()) and self._is_taken(slot):
                raise SlotTaken(slot)
            raise InvalidSlot(f"{slot} is outside opening hours or not bookable")
        try:
            with self.conn:
                cur = self.conn.execute(
                    "INSERT INTO appointments (slot, service, name, phone, chat_id) VALUES (?, ?, ?, ?, ?)",
                    (slot, service, name, phone, chat_id))
        except sqlite3.IntegrityError as e:  # somebody took it a moment ago
            raise SlotTaken(slot) from e
        return Appointment(cur.lastrowid, slot, service, name, phone, chat_id)

    def _is_taken(self, slot: str) -> bool:
        return self.conn.execute("SELECT 1 FROM appointments WHERE slot = ?", (slot,)).fetchone() is not None

    def upcoming(self, now: datetime) -> list[Appointment]:
        rows = self.conn.execute(
            "SELECT id, slot, service, name, phone, chat_id FROM appointments WHERE slot >= ? ORDER BY slot",
            (now.strftime(SLOT_FMT),))
        return [Appointment(**dict(r)) for r in rows]

    # ---------------------------------------------------------------- hand-off
    def add_handoff(self, chat_id: int, reason: str, urgent: bool) -> int:
        with self.conn:
            cur = self.conn.execute(
                "INSERT INTO handoffs (chat_id, reason, urgent) VALUES (?, ?, ?)", (chat_id, reason, int(urgent)))
        return cur.lastrowid
