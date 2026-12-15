"""Tests run without Telegram and without calling the API: a fake client plays Claude's side."""
from __future__ import annotations

import json
from datetime import date, datetime
from types import SimpleNamespace as NS

import pytest

from assistant.brain import FALLBACK_TEXT, Assistant
from assistant.db import Database
from assistant.tools import TOOLS, ToolBox

NOW = datetime(2026, 12, 15, 10, 30)   # Tuesday


def now():
    return NOW


def text(t):
    return NS(type="text", text=t)


def tool(id_, tool_name, **inp):
    return NS(type="tool_use", id=id_, name=tool_name, input=inp)


class FakeClient:
    """Returns prepared responses in order and records every request."""

    def __init__(self, responses):
        self.responses = list(responses)
        self.requests = []
        self.beta = NS(messages=NS(create=self._create))

    async def _create(self, **kwargs):
        self.requests.append({**kwargs, "messages": list(kwargs["messages"])})
        return self.responses.pop(0)


def make(responses):
    db = Database()
    client = FakeClient(responses)
    bot = Assistant(client, ToolBox(db, now=now), "Test clinic", "Prices: cleaning 1900 CZK", now=now)
    return bot, client, db


# ---------------------------------------------------------------- schedule
def test_free_slots_respect_hours_and_now():
    db = Database()
    today = db.free_slots(NOW.date(), NOW)
    assert today[0] == "2026-12-15 12:00"          # 11:00 is less than an hour away
    assert today[-1] == "2026-12-15 17:00"
    assert db.free_slots(date(2026, 12, 20), NOW) == []          # Sunday
    assert db.free_slots(date(2026, 12, 19), NOW)[-1].endswith("12:00")  # Saturday till 13:00
    assert db.free_slots(date(2026, 12, 14), NOW) == []          # past day


def test_double_booking_is_rejected():
    db = Database()
    box = ToolBox(db, now=now)
    args = {"slot": "2026-12-16 09:00", "service": "Cleaning", "name": "Anna", "phone": "+420 600 000 000"}
    assert box.run("book_appointment", args, 1).event["type"] == "booking"
    again = box.run("book_appointment", args, 2)
    assert again.is_error and "taken" in again.content
    assert "09:00" not in box.run("get_free_slots", {"date": "2026-12-16"}, 1).content


def test_bad_inputs_become_tool_errors():
    box = ToolBox(Database(), now=now)
    assert box.run("get_free_slots", {"date": "next friday"}, 1).is_error
    assert box.run("book_appointment", {"slot": "2026-12-20 10:00", "service": "x", "name": "a", "phone": "1"}, 1).is_error
    assert box.run("drop_database", {}, 1).is_error


def test_tool_schemas_are_strict():
    for t in TOOLS:
        assert t["strict"] is True
        assert t["input_schema"]["additionalProperties"] is False
        assert set(t["input_schema"]["required"]) == set(t["input_schema"]["properties"])


# ---------------------------------------------------------------- conversation loop
async def test_booking_conversation_runs_tools_and_keeps_history():
    bot, client, db = make([
        NS(stop_reason="tool_use", content=[tool("t1", "get_free_slots", date="2026-12-16")]),
        NS(stop_reason="end_turn", content=[text("Tomorrow I have 08:00, 09:00, 10:00. Which suits you?")]),
        NS(stop_reason="tool_use", content=[text("Booking it."), tool("t2", "book_appointment", slot="2026-12-16 09:00",
                                                                         service="Cleaning", name="Anna", phone="+420600000000")]),
        NS(stop_reason="end_turn", content=[text("Done! See you tomorrow at 9:00.")]),
    ])
    r1 = await bot.reply(7, "Cleaning tomorrow?")
    assert "08:00" in r1.text and r1.events == []
    r2 = await bot.reply(7, "9:00, Anna, +420600000000, yes")
    assert r2.text == "Done! See you tomorrow at 9:00."
    assert r2.events[0]["appointment"].slot == "2026-12-16 09:00"
    assert db.upcoming(NOW)[0].name == "Anna"

    last = client.requests[-1]
    assert last["model"] == "claude-opus-5-5"
    assert last["fallbacks"] == "default"
    msgs = last["messages"]
    assert [m["role"] for m in msgs] == ["user", "assistant", "user", "assistant", "user", "assistant", "user"]
    assert msgs[0]["content"].startswith("[2026-12-15 Tuesday 10:30]")    # date stamp for "tomorrow"
    tool_result = msgs[-1]["content"][0]
    assert tool_result["tool_use_id"] == "t2" and json.loads(tool_result["content"])["booked"] is True


async def test_urgent_case_is_handed_off():
    bot, _, db = make([
        NS(stop_reason="tool_use", content=[tool("t1", "handoff_to_human", reason="Severe toothache", urgent=True)]),
        NS(stop_reason="end_turn", content=[text("I'm sorry it hurts. A colleague will call you within 15 minutes.")]),
    ])
    r = await bot.reply(9, "Мне очень больно, щека опухла")
    assert r.events == [{"type": "handoff", "reason": "Severe toothache", "urgent": True, "chat_id": 9}]
    assert db.conn.execute("SELECT urgent FROM handoffs").fetchone()[0] == 1


async def test_refusal_hands_off_and_resets():
    bot, _, db = make([NS(stop_reason="refusal", content=[])])
    r = await bot.reply(5, "something odd")
    assert r.text == FALLBACK_TEXT and r.events[0]["type"] == "handoff"
    assert 5 not in bot.history


async def test_tool_loop_has_a_limit():
    looping = [NS(stop_reason="tool_use", content=[tool(f"t{i}", "get_free_slots", date="2026-12-16")]) for i in range(10)]
    bot, client, _ = make(looping)
    r = await bot.reply(1, "hi")
    assert len(client.requests) == 6 and r.text   # stops and still answers something
