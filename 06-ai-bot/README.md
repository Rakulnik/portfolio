# AI assistant for a clinic in Telegram (Claude API)

Portfolio demo. A Telegram bot that answers clients like a friendly receptionist: in their
language, only from the clinic's own information, books appointments into a real schedule
and passes urgent or unusual cases to the staff. The "MintSmile" clinic is fictional.

**Live demo (scripted, no API key needed):** https://rakulnik.github.io/portfolio/06-ai-bot/demo/

![Chat, the AI's steps and the staff notifications](../assets/aibot.webp)

## What it does

- **Answers in any language** — English, Czech, Russian or whatever the client writes in; the knowledge base itself is one file in English.
- **Only facts from the knowledge base.** Prices, hours, address, insurance and rules live in [`knowledge.md`](knowledge.md). If the answer isn't there, the bot says so and asks a colleague instead of making things up.
- **Books appointments** through tools: it checks real free slots in SQLite, offers a few, collects name and phone, repeats the details and books only after the client confirms. A UNIQUE constraint makes double booking impossible.
- **Hands off to a person.** Pain, swelling, complaints, questions about a diagnosis → the staff get an instant Telegram notification (urgent cases marked 🚨).
- **Staff notifications** for every booking, and `/bookings` for the staff to see the upcoming list.

## How it works

```
client message ─▶ Assistant.reply()
                   │  Claude (claude-opus-5-5) with the system prompt + knowledge base
                   │  tools: get_free_slots · book_appointment · handoff_to_human
                   ▼
              tool calls run as plain Python over SQLite ─▶ results go back to Claude
                   ▼
              answer to the client · notifications to the staff
```

- `assistant/brain.py` — the conversation loop on the Claude Messages API: one history per chat, tool calls executed and returned in one message, a limit on tool rounds, prompt caching for the knowledge base, server-side refusal fallback, and a hand-off if the model still declines.
- `assistant/tools.py` — tool definitions with strict JSON schemas, so the model can only call them with valid arguments.
- `assistant/db.py` — schedule from opening hours, free slots, booking with conflict protection, hand-off log.
- `assistant/handlers.py` — aiogram 3 handlers, staff notifications, friendly messages when the API is unavailable.
- `tests/` — 8 tests with a fake Claude client: the booking dialog end to end, urgent hand-off, refusal, the tool-round limit, schedule rules and double booking. No network needed.

## Run it

```bash
pip install -r requirements.txt
cp .env.example .env        # fill in BOT_TOKEN, ANTHROPIC_API_KEY and ADMIN_IDS
python main.py
pytest                      # tests
```

To adapt it for another business, replace `knowledge.md`, the opening hours in `assistant/db.py`
and the business name in `.env`.

**Running cost:** a few cents per conversation with `claude-opus-5-5` at low effort; the knowledge base
is cached between messages. A cheaper model can be set in `assistant/brain.py` (`MODEL`).
