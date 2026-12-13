from datetime import date, datetime, timedelta

import pytest

from bot.db import Database, SlotTaken
from bot.export import bookings_to_xlsx
from bot.handlers.client import candidate_slots
from bot.slots import free_slots, is_free
from bot.texts import normalize_phone

DAY = date(2026, 12, 15)
NOW = datetime(2026, 12, 14, 12, 0)


def at(h, m=0):
    return datetime.combine(DAY, datetime.min.time()).replace(hour=h, minute=m)


@pytest.fixture
def db():
    d = Database(":memory:")
    d.seed_demo()
    return d


def test_free_slots_full_day():
    slots = free_slots(DAY, 60, [], NOW)
    assert slots[0] == at(10) and slots[-1] == at(20)   # последняя часовая услуга начинается в 20:00
    assert len(slots) == 21


def test_free_slots_skip_busy():
    busy = [(at(12), at(13, 30))]
    slots = free_slots(DAY, 60, busy, NOW)
    assert at(11) in slots                 # 11:00–12:00 впритык — можно
    assert at(11, 30) not in slots         # пересекается с 12:00
    assert at(13) not in slots
    assert at(13, 30) in slots


def test_no_slots_in_past():
    now = at(15, 10)
    slots = free_slots(DAY, 30, [], now)
    assert slots[0] == at(16)              # 15:40 ближе получаса не берём → первое кратное 30 мин — 16:00


def test_is_free_edges():
    assert is_free(at(13), 30, [(at(12), at(13))])
    assert not is_free(at(12, 30), 30, [(at(12), at(13))])


@pytest.mark.parametrize("raw, expected", [
    ("+7 900 123-45-67", "+7 (900) 123-45-67"),
    ("89001234567", "+7 (900) 123-45-67"),
    ("9001234567", "+7 (900) 123-45-67"),
    ("12345", None),
    ("+7 495 123-45-67", None),   # городской номер не принимаем: нужен мобильный для связи
])
def test_normalize_phone(raw, expected):
    assert normalize_phone(raw) == expected


def test_booking_and_double_booking(db):
    svc = db.services()[0]                    # 60 минут
    db.create_booking(user_id=1, client_name="Иван", phone="+7", service=svc, master_id=1, start=at(12))
    with pytest.raises(SlotTaken):
        db.create_booking(user_id=2, client_name="Пётр", phone="+7", service=svc, master_id=1, start=at(12, 30))
    # у другого мастера это время свободно
    db.create_booking(user_id=2, client_name="Пётр", phone="+7", service=svc, master_id=2, start=at(12, 30))
    assert len(db.between(at(0), at(23))) == 2


def test_cancel_frees_slot(db):
    svc = db.services()[0]
    bid = db.create_booking(user_id=1, client_name="Иван", phone="+7", service=svc, master_id=1, start=at(12))
    assert not db.cancel(bid, user_id=999)    # чужую запись отменить нельзя
    assert db.cancel(bid, user_id=1)
    db.create_booking(user_id=2, client_name="Пётр", phone="+7", service=svc, master_id=1, start=at(12))


def test_any_master_slots(db):
    svc = db.services()[0]
    for master in db.masters():
        db.create_booking(user_id=1, client_name="X", phone="+7", service=svc, master_id=master.id, start=at(12))
    times = [t for t, _ in candidate_slots(db, NOW, DAY, svc, 0)]
    assert at(12) not in times                # все трое заняты
    assert at(13) in times


def test_reminders(db):
    svc = db.services()[0]
    b1 = db.create_booking(user_id=1, client_name="A", phone="+7", service=svc, master_id=1, start=at(12))
    db.create_booking(user_id=2, client_name="B", phone="+7", service=svc, master_id=2, start=at(12), remind=False)
    db.create_booking(user_id=3, client_name="C", phone="+7", service=svc, master_id=3, start=at(18))
    due = db.due_reminders(at(10, 30), timedelta(hours=2))
    assert [b.id for b in due] == [b1]
    db.mark_reminded(b1)
    assert db.due_reminders(at(10, 30), timedelta(hours=2)) == []


def test_export(db):
    svc = db.services()[0]
    db.create_booking(user_id=1, client_name="Иван", phone="+7", service=svc, master_id=1, start=at(12))
    data = bookings_to_xlsx(db.between(at(0), at(23)))
    assert data[:2] == b"PK"                  # xlsx — это zip-архив
