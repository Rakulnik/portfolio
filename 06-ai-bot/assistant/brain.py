"""The conversation loop: client message -> Claude -> tools -> answer.

One conversation per Telegram chat, kept in memory. Every reply from the API is
appended to the history unchanged (including thinking blocks), as the API expects.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import datetime

import anthropic

from .tools import TOOLS, ToolBox

log = logging.getLogger(__name__)

MODEL = "claude-opus-5-5"
MAX_TOOL_ROUNDS = 6        # safety net: a normal answer needs 0–3 tool calls
MAX_HISTORY = 60           # messages; a longer chat starts a fresh conversation

SYSTEM_TEMPLATE = """You are the online assistant of {business}, answering clients in a Telegram chat.

How to behave:
- Reply in the language of the client's latest message (English, Czech, Russian or any other).
- Be warm and brief: 1–4 short sentences, plain text, no Markdown tables or headings.
- Answer only from the knowledge base below. If the answer is not there, say you will ask a colleague and call handoff_to_human.
- Never give medical advice or a diagnosis. Pain, swelling, bleeding or injury: show empathy, call handoff_to_human with urgent=true and tell the client the staff will call back within 15 minutes during opening hours; outside them, give the emergency service from the knowledge base.
- Booking: find out the service and preferred day, call get_free_slots, offer at most 4 times, then ask for name and phone, repeat the details and book only after the client confirms.
- Each client message starts with the current date and time in brackets; use it to resolve "tomorrow", "on Friday" and so on.
- You cannot change or cancel existing appointments: pass such requests to the staff.

<knowledge_base>
{knowledge}
</knowledge_base>"""

FALLBACK_TEXT = ("Sorry, I can't answer that here. I've passed your message to our staff — "
                 "they will reply to you in this chat.")


@dataclass
class Reply:
    text: str
    events: list[dict] = field(default_factory=list)   # bookings and hand-offs for the owner
    tool_calls: list[dict] = field(default_factory=list)  # for logs and the demo panel


class Assistant:
    def __init__(self, client: anthropic.AsyncAnthropic, toolbox: ToolBox, business: str, knowledge: str,
                 now=datetime.now) -> None:
        self.client = client
        self.toolbox = toolbox
        self.now = now
        self.system = SYSTEM_TEMPLATE.format(business=business, knowledge=knowledge.strip())
        self.history: dict[int, list] = {}

    def reset(self, chat_id: int) -> None:
        self.history.pop(chat_id, None)

    async def reply(self, chat_id: int, text: str) -> Reply:
        messages = self.history.setdefault(chat_id, [])
        if len(messages) > MAX_HISTORY:
            messages.clear()
        stamp = self.now().strftime("%Y-%m-%d %A %H:%M")
        messages.append({"role": "user", "content": f"[{stamp}]\n{text}"})
        out = Reply(text="")

        for _ in range(MAX_TOOL_ROUNDS):
            response = await self._call(messages)
            # The API may add new fields and block types: branch on the ones we know, keep the rest as they are.
            messages.append({"role": "assistant", "content": response.content})

            if response.stop_reason == "refusal":
                # Even the fallback model declined: hand the chat to a person instead of guessing.
                result = self.toolbox.run("handoff_to_human", {"reason": "The assistant could not answer this message",
                                                               "urgent": False}, chat_id)
                out.events.append(result.event)
                out.text = FALLBACK_TEXT
                self.reset(chat_id)   # a declined turn is not a good base for the next one
                return out

            if response.stop_reason == "tool_use":
                results = []
                for block in response.content:
                    if block.type != "tool_use":
                        continue
                    result = self.toolbox.run(block.name, block.input, chat_id)
                    log.info("tool %s %s -> %s", block.name, block.input, result.content)
                    out.tool_calls.append({"name": block.name, "input": block.input, "result": result.content})
                    if result.event:
                        out.events.append(result.event)
                    results.append({"type": "tool_result", "tool_use_id": block.id,
                                    "content": result.content, "is_error": result.is_error})
                messages.append({"role": "user", "content": results})   # all results in one message
                continue

            if response.stop_reason == "pause_turn":
                continue

            # end_turn, max_tokens or anything new: answer with the text we have
            out.text = "\n\n".join(b.text for b in response.content if b.type == "text").strip()
            break

        if not out.text:
            out.text = "Sorry, something went wrong on my side. Please write once more or call us."
        return out

    async def _call(self, messages: list):
        return await self.client.beta.messages.create(
            model=MODEL,
            max_tokens=8000,
            system=self.system,
            messages=messages,
            tools=TOOLS,
            output_config={"effort": "low"},          # short chat answers don't need deep reasoning
            cache_control={"type": "ephemeral"},      # the knowledge base and history are re-read every turn
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",                      # if the model declines, the API retries on a fallback model
        )
