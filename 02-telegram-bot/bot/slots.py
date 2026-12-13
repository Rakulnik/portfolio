"""Расчёт свободного времени. Чистые функции — легко тестировать."""
from __future__ import annotations

from datetime import date, datetime, time, timedelta

OPEN = time(10, 0)       # начало рабочего дня
CLOSE = time(21, 0)      # конец рабочего дня
STEP = 30                # шаг сетки, минут
LEAD_MINUTES = 30        # не раньше чем через полчаса от «сейчас»
DAYS_AHEAD = 7

WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]

Interval = tuple[datetime, datetime]


def overlaps(a_start: datetime, a_end: datetime, b_start: datetime, b_end: datetime) -> bool:
    return a_start < b_end and b_start < a_end


def is_free(start: datetime, duration: int, busy: list[Interval]) -> bool:
    end = start + timedelta(minutes=duration)
    return not any(overlaps(start, end, b0, b1) for b0, b1 in busy)


def free_slots(day: date, duration: int, busy: list[Interval], now: datetime) -> list[datetime]:
    """Все времена начала, в которые услуга длиной duration помещается без пересечений."""
    t = datetime.combine(day, OPEN)
    close = datetime.combine(day, CLOSE)
    earliest = now + timedelta(minutes=LEAD_MINUTES)
    result = []
    while t + timedelta(minutes=duration) <= close:
        if t >= earliest and is_free(t, duration, busy):
            result.append(t)
        t += timedelta(minutes=STEP)
    return result


def upcoming_days(today: date, n: int = DAYS_AHEAD) -> list[date]:
    return [today + timedelta(days=i) for i in range(n)]


def day_label(d: date, today: date) -> str:
    if d == today:
        return f"Сегодня, {d:%d.%m}"
    if d == today + timedelta(days=1):
        return f"Завтра, {d:%d.%m}"
    return f"{WEEKDAYS[d.weekday()]}, {d:%d.%m}"
