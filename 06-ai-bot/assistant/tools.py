"""Tools the AI may call. Each one is a plain Python function over the database,
so the model can only do what these functions allow: look up free time, book a
slot, or pass the conversation to a person."""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import date, datetime

from .db import Database, InvalidSlot, SlotTaken

TOOLS = [
    {
        "name": "get_free_slots",
        "description": "List free appointment times for one day. Call it before offering times to the client; "
                       "never invent times. Returns an empty list when the clinic is closed or fully booked.",
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {"date": {"type": "string", "description": "Day in YYYY-MM-DD format"}},
            "required": ["date"],
            "additionalProperties": False,
        },
    },
    {
        "name": "book_appointment",
        "description": "Book a slot after the client has chosen a time and given their name and phone number, "
                       "and has confirmed the details. Use a slot exactly as returned by get_free_slots.",
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {
                "slot": {"type": "string", "description": "YYYY-MM-DD HH:MM, taken from get_free_slots"},
                "service": {"type": "string", "description": "Service name from the price list"},
                "name": {"type": "string"},
                "phone": {"type": "string"},
            },
            "required": ["slot", "service", "name", "phone"],
            "additionalProperties": False,
        },
    },
    {
        "name": "handoff_to_human",
        "description": "Pass the conversation to the clinic staff. Use it for pain, swelling, bleeding or other "
                       "urgent symptoms (urgent=true), complaints, questions about a specific diagnosis or "
                       "treatment plan, and anything the knowledge base does not answer.",
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {
                "reason": {"type": "string", "description": "One sentence for the staff, in English"},
                "urgent": {"type": "boolean"},
            },
            "required": ["reason", "urgent"],
            "additionalProperties": False,
        },
    },
]


@dataclass
class ToolResult:
    content: str
    is_error: bool = False
    event: dict | None = None   # what the owner should be told about (booking, hand-off)


@dataclass
class ToolBox:
    db: Database
    now: callable = field(default=datetime.now)

    def run(self, name: str, args: dict, chat_id: int) -> ToolResult:
        try:
            if name == "get_free_slots":
                day = date.fromisoformat(args["date"])
                slots = self.db.free_slots(day, self.now())
                return ToolResult(json.dumps({"date": args["date"], "free": [s[-5:] for s in slots]}))
            if name == "book_appointment":
                a = self.db.book(args["slot"], args["service"], args["name"], args["phone"], chat_id, self.now())
                return ToolResult(json.dumps({"booked": True, "id": a.id, "slot": a.slot}),
                                  event={"type": "booking", "appointment": a})
            if name == "handoff_to_human":
                hid = self.db.add_handoff(chat_id, args["reason"], args["urgent"])
                return ToolResult(json.dumps({"handed_off": True, "ticket": hid}),
                                  event={"type": "handoff", "reason": args["reason"],
                                         "urgent": args["urgent"], "chat_id": chat_id})
            return ToolResult(f"Unknown tool {name}", is_error=True)
        except SlotTaken as e:
            return ToolResult(f"Slot {e} was just taken by another client. Offer other free times.", is_error=True)
        except (InvalidSlot, ValueError, KeyError) as e:
            return ToolResult(f"Invalid input: {e}", is_error=True)
