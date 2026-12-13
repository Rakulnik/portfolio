"""Хранилище на SQLite. Для небольшого салона этого достаточно; при росте меняется на PostgreSQL."""
from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from .slots import Interval, is_free

FMT = "%Y-%m-%dT%H:%M"

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, name TEXT, username TEXT, phone TEXT, created_at TEXT
);
CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
    price INTEGER NOT NULL, duration INTEGER NOT NULL, active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS masters (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL, client_name TEXT, phone TEXT,
    service_id INTEGER NOT NULL, master_id INTEGER NOT NULL,
    start TEXT NOT NULL, duration INTEGER NOT NULL, price INTEGER NOT NULL,
    status TEXT DEFAULT 'active', reminded INTEGER DEFAULT 0, created_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_bookings_master_start ON bookings(master_id, start);
"""

DEMO_SERVICES = [
    ("Мужская стрижка", 1500, 60),
    ("Стрижка машинкой", 900, 30),
    ("Оформление бороды", 800, 30),
    ("Стрижка + борода", 2100, 90),
    ("Детская стрижка", 1000, 45),
    ("Камуфляж седины", 1200, 30),
]
DEMO_MASTERS = ["Артём", "Денис", "Игорь"]


@dataclass
class Service:
    id: int
    name: str
    price: int
    duration: int


@dataclass
class Master:
    id: int
    name: str


@dataclass
class Booking:
    id: int
    user_id: int
    client_name: str
    phone: str
    service: str
    master: str
    start: datetime
    duration: int
    price: int
    status: str

    @property
    def end(self) -> datetime:
        return self.start + timedelta(minutes=self.duration)


class SlotTaken(Exception):
    """Время успели занять, пока клиент подтверждал запись."""


class Database:
    def __init__(self, path: str) -> None:
        self.conn = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self.conn.row_factory = sqlite3.Row
        self.conn.executescript(SCHEMA)

    def seed_demo(self) -> None:
        if self.conn.execute("SELECT COUNT(*) FROM services").fetchone()[0]:
            return
        self.conn.executemany("INSERT INTO services(name, price, duration) VALUES (?,?,?)", DEMO_SERVICES)
        self.conn.executemany("INSERT INTO masters(name) VALUES (?)", [(m,) for m in DEMO_MASTERS])

    # --- пользователи ---
    def upsert_user(self, user_id: int, name: str, username: str | None) -> None:
        self.conn.execute(
            "INSERT INTO users(id, name, username, created_at) VALUES (?,?,?,?) "
            "ON CONFLICT(id) DO UPDATE SET name=excluded.name, username=excluded.username",
            (user_id, name, username, datetime.now().strftime(FMT)),
        )

    def set_phone(self, user_id: int, phone: str) -> None:
        self.conn.execute("UPDATE users SET phone=? WHERE id=?", (phone, user_id))

    def get_phone(self, user_id: int) -> str | None:
        row = self.conn.execute("SELECT phone FROM users WHERE id=?", (user_id,)).fetchone()
        return row["phone"] if row else None

    def all_user_ids(self) -> list[int]:
        return [r[0] for r in self.conn.execute("SELECT id FROM users")]

    # --- справочники ---
    def services(self) -> list[Service]:
        rows = self.conn.execute("SELECT id, name, price, duration FROM services WHERE active=1 ORDER BY id")
        return [Service(**dict(r)) for r in rows]

    def service(self, service_id: int) -> Service | None:
        r = self.conn.execute("SELECT id, name, price, duration FROM services WHERE id=?", (service_id,)).fetchone()
        return Service(**dict(r)) if r else None

    def masters(self) -> list[Master]:
        return [Master(**dict(r)) for r in self.conn.execute("SELECT id, name FROM masters WHERE active=1 ORDER BY id")]

    def master(self, master_id: int) -> Master | None:
        r = self.conn.execute("SELECT id, name FROM masters WHERE id=?", (master_id,)).fetchone()
        return Master(**dict(r)) if r else None

    # --- записи ---
    def busy(self, master_id: int, day: date) -> list[Interval]:
        rows = self.conn.execute(
            "SELECT start, duration FROM bookings WHERE master_id=? AND status='active' AND start LIKE ?",
            (master_id, f"{day:%Y-%m-%d}%"),
        )
        result = []
        for r in rows:
            s = datetime.strptime(r["start"], FMT)
            result.append((s, s + timedelta(minutes=r["duration"])))
        return result

    def create_booking(self, *, user_id: int, client_name: str, phone: str, service: Service,
                       master_id: int, start: datetime, remind: bool = True) -> int:
        """Проверка и вставка в одной транзакции — двойной записи на одно время не будет.
        remind=False — если до визита меньше 2 часов, напоминание не нужно."""
        cur = self.conn.cursor()
        cur.execute("BEGIN IMMEDIATE")
        try:
            if not is_free(start, service.duration, self.busy(master_id, start.date())):
                raise SlotTaken
            cur.execute(
                "INSERT INTO bookings(user_id, client_name, phone, service_id, master_id, start, duration,"
                " price, reminded, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
                (user_id, client_name, phone, service.id, master_id, start.strftime(FMT),
                 service.duration, service.price, 0 if remind else 1, datetime.now().strftime(FMT)),
            )
            booking_id = cur.lastrowid
            cur.execute("COMMIT")
            return booking_id
        except BaseException:
            cur.execute("ROLLBACK")
            raise

    _SELECT = (
        "SELECT b.id, b.user_id, b.client_name, b.phone, s.name AS service, m.name AS master, "
        "b.start, b.duration, b.price, b.status FROM bookings b "
        "JOIN services s ON s.id=b.service_id JOIN masters m ON m.id=b.master_id "
    )

    def _rows(self, where: str, params: tuple) -> list[Booking]:
        rows = self.conn.execute(self._SELECT + where, params)
        out = []
        for r in rows:
            d = dict(r)
            d["start"] = datetime.strptime(d["start"], FMT)
            out.append(Booking(**d))
        return out

    def booking(self, booking_id: int) -> Booking | None:
        rows = self._rows("WHERE b.id=?", (booking_id,))
        return rows[0] if rows else None

    def user_upcoming(self, user_id: int, now: datetime) -> list[Booking]:
        return self._rows("WHERE b.user_id=? AND b.status='active' AND b.start>=? ORDER BY b.start",
                          (user_id, now.strftime(FMT)))

    def between(self, start: datetime, end: datetime, only_active: bool = True) -> list[Booking]:
        status = "AND b.status='active' " if only_active else ""
        return self._rows(f"WHERE b.start>=? AND b.start<? {status}ORDER BY b.start, m.name",
                          (start.strftime(FMT), end.strftime(FMT)))

    def cancel(self, booking_id: int, user_id: int | None = None) -> bool:
        sql, params = "UPDATE bookings SET status='cancelled' WHERE id=? AND status='active'", [booking_id]
        if user_id is not None:
            sql += " AND user_id=?"
            params.append(user_id)
        return self.conn.execute(sql, params).rowcount > 0

    def due_reminders(self, now: datetime, ahead: timedelta) -> list[Booking]:
        return self._rows("WHERE b.status='active' AND b.reminded=0 AND b.start>? AND b.start<=?",
                          (now.strftime(FMT), (now + ahead).strftime(FMT)))

    def mark_reminded(self, booking_id: int) -> None:
        self.conn.execute("UPDATE bookings SET reminded=1 WHERE id=?", (booking_id,))
