"""Тесты мониторинга цен — работают без интернета (Telegram и Google замоканы)."""
import json
import sys
import types
from dataclasses import replace
from datetime import datetime
from pathlib import Path

import pytest
from openpyxl import load_workbook

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import monitor  # noqa: E402
from monitor import (  # noqa: E402
    Diff, PriceChange, TelegramError, compute_diff, format_message, html_to_text,
    latest_snapshot, load_dotenv, load_snapshot, notify, save_changes_excel, save_snapshot,
    send_telegram_message, simulate_next_run, top_price_changes,
)
from parser import Product  # noqa: E402

TOKEN = "123456:TEST-TOKEN"
META = {"checked_at": "13.12.2026 09:00", "previous_at": "12.12.2026 09:00", "demo": False}


def make(n: int, price: float = 10.0, stock: int = 5, title: str | None = None) -> Product:
    return Product(title=title or f"Book {n}", category="Travel", price=price, rating=3,
                   in_stock=stock, upc=f"upc{n}", description="", image_url="",
                   url=f"https://books.toscrape.com/catalogue/book_{n}/index.html")


@pytest.fixture
def catalog() -> list[Product]:
    return [make(i, price=10.0 + i, stock=10 + i) for i in range(1, 21)]


# ---------- Сравнение ----------

def test_diff_detects_all_change_types():
    old = [make(1, 20.0), make(2, 30.0), make(3, 40.0, stock=5), make(4, 50.0, stock=3), make(5)]
    new = [make(1, 15.0), make(2, 33.0), make(3, 40.0, stock=0), make(4, 50.0, stock=8), make(6)]
    diff = compute_diff(old, new)

    assert [p.url for p in diff.new] == [make(6).url]
    assert [p.url for p in diff.removed] == [make(5).url]

    drop, = diff.price_drops
    assert (drop.old_price, drop.new_price, drop.delta, drop.pct) == (20.0, 15.0, -5.0, -25.0)
    rise, = diff.price_rises
    assert (rise.delta, rise.pct) == (3.0, 10.0)

    kinds = {s.product.url: (s.kind, s.old_stock, s.new_stock) for s in diff.stock_changes}
    assert kinds[make(3).url] == ("Закончился", 5, 0)
    assert kinds[make(4).url] == ("Изменился остаток", 3, 8)
    assert (diff.total_before, diff.total_after) == (5, 5)
    assert diff.has_changes


def test_diff_back_in_stock_and_no_changes():
    diff = compute_diff([make(1, stock=0)], [make(1, stock=4)])
    assert diff.stock_changes[0].kind == "Снова в наличии"

    same = compute_diff([make(1), make(2)], [make(2), make(1)])  # порядок не важен
    assert not same.has_changes


def test_diff_ignores_float_noise_and_keys_by_url():
    old = [make(1, 51.77)]
    new = [replace(make(1, 51.770000001), title="Переименованная книга")]
    assert not compute_diff(old, new).has_changes


def test_pct_is_none_for_zero_old_price():
    assert PriceChange(make(1, 5.0), 0.0).pct is None


def test_top_price_changes_sorted_by_percent():
    old = [make(1, 100.0), make(2, 10.0), make(3, 50.0)]
    new = [make(1, 95.0), make(2, 15.0), make(3, 40.0)]   # -5%, +50%, -20%
    top = top_price_changes(compute_diff(old, new), n=2)
    assert [c.pct for c in top] == [50.0, -20.0]


# ---------- Сообщение ----------

def test_message_contains_counts_and_escapes_html():
    old = [make(1, 20.0, title="Tom & Jerry <script>"), make(2)]
    new = [make(1, 15.0, title="Tom & Jerry <script>"), make(3)]
    text = format_message(compute_diff(old, new), META)

    assert "Цена снизилась: <b>1</b>" in text
    assert "Новые товары: <b>1</b>" in text
    assert "Пропали из каталога: <b>1</b>" in text
    assert "Tom &amp; Jerry &lt;script&gt;" in text
    assert "<script>" not in text
    assert "£20.00 → £15.00 (-5.00, -25.0%)" in text
    assert "Демо-режим" not in text


def test_message_top_limit_and_demo_note(catalog):
    changed = [replace(p, price=p.price * 2) for p in catalog]
    text = format_message(compute_diff(catalog, changed), {**META, "demo": True}, top=10)
    assert text.count("▲") == 10
    assert "Демо-режим" in text


def test_message_truncated_to_limit_without_breaking_tags(catalog):
    old = [replace(p, title="Очень длинное название " * 10) for p in catalog]
    new = [replace(p, price=p.price + 1) for p in old]
    text = format_message(compute_diff(old, new), META, top=20, limit=1500)

    assert len(text) <= 1500
    assert "…и ещё" in text
    assert text.count("<a ") == text.count("</a>")
    assert text.endswith("<i>Подробности — в файле changes.xlsx</i>")


def test_message_fits_telegram_limit_for_huge_diff():
    old = [make(i, 10.0, title="x" * 300) for i in range(500)]
    new = [replace(p, price=20.0) for p in old]
    assert len(format_message(compute_diff(old, new), META, top=500)) <= 4096


def test_message_no_changes():
    text = format_message(compute_diff([make(1)], [make(1)]), META)
    assert "Изменений с прошлой проверки нет" in text


def test_html_to_text():
    assert html_to_text('<b>A &amp; B</b> <a href="x">link</a>') == "A & B link"


# ---------- .env ----------

def test_load_dotenv(tmp_path, monkeypatch):
    env = tmp_path / ".env"
    env.write_text(
        "# комментарий\n"
        "\n"
        "TELEGRAM_BOT_TOKEN=abc:123\n"
        'TELEGRAM_CHAT_ID="-100500"\n'
        "export QUOTED='with # hash'\n"
        "INLINE=value # комментарий\n"
        "ALREADY=from_file\n"
        "broken line\n",
        encoding="utf-8",
    )
    for key in ("TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "QUOTED", "INLINE"):
        monkeypatch.setenv(key, "")  # так monkeypatch уберёт переменные после теста
        monkeypatch.delenv(key)
    monkeypatch.setenv("ALREADY", "from_env")

    loaded = load_dotenv(env)

    assert loaded["TELEGRAM_CHAT_ID"] == "-100500"
    assert monitor.os.environ["TELEGRAM_BOT_TOKEN"] == "abc:123"
    assert monitor.os.environ["QUOTED"] == "with # hash"
    assert monitor.os.environ["INLINE"] == "value"
    assert monitor.os.environ["ALREADY"] == "from_env"  # окружение главнее файла
    assert "broken line" not in loaded


def test_load_dotenv_missing_file(tmp_path):
    assert load_dotenv(tmp_path / "nope.env") == {}


# ---------- Telegram ----------

class FakeResponse:
    def __init__(self, payload):
        self.payload = payload

    def json(self):
        return self.payload


def test_send_message_payload(monkeypatch):
    calls = []

    def fake_post(url, **kwargs):
        calls.append((url, kwargs))
        return FakeResponse({"ok": True, "result": {"message_id": 1}})

    monkeypatch.setattr(monitor.requests, "post", fake_post)
    send_telegram_message(TOKEN, "42", "x" * 5000)

    url, kwargs = calls[0]
    assert url == f"https://api.telegram.org/bot{TOKEN}/sendMessage"
    assert kwargs["json"]["chat_id"] == "42"
    assert kwargs["json"]["parse_mode"] == "HTML"
    assert len(kwargs["json"]["text"]) == 4096


def test_telegram_api_error_is_raised(monkeypatch):
    monkeypatch.setattr(monitor.requests, "post",
                        lambda url, **kw: FakeResponse({"ok": False, "description": "Unauthorized"}))
    with pytest.raises(TelegramError, match="Unauthorized"):
        send_telegram_message(TOKEN, "42", "hi")


def test_telegram_network_error_hides_token(monkeypatch):
    def boom(url, **kwargs):
        raise monitor.requests.ConnectionError(f"failed to reach {url}")

    monkeypatch.setattr(monitor.requests, "post", boom)
    with pytest.raises(TelegramError) as err:
        send_telegram_message(TOKEN, "42", "hi")
    assert TOKEN not in str(err.value)


def test_notify_sends_message_and_document(monkeypatch, tmp_path):
    report = tmp_path / "changes.xlsx"
    report.write_bytes(b"xlsx")
    methods = []

    def fake_post(url, **kwargs):
        methods.append(url.rsplit("/", 1)[-1])
        if "files" in kwargs:
            assert kwargs["files"]["document"][0] == "changes.xlsx"
            assert kwargs["data"]["chat_id"] == "42"
        return FakeResponse({"ok": True})

    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", TOKEN)
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "42")
    monkeypatch.setattr(monitor.requests, "post", fake_post)

    assert notify("<b>hi</b>", report) is True
    assert methods == ["sendMessage", "sendDocument"]


def test_notify_without_settings_prints(monkeypatch, capsys):
    monkeypatch.delenv("TELEGRAM_BOT_TOKEN", raising=False)
    monkeypatch.delenv("TELEGRAM_CHAT_ID", raising=False)
    monkeypatch.setattr(monitor.requests, "post", lambda *a, **k: pytest.fail("сеть не нужна"))

    assert notify("<b>Отчёт</b> &amp; цены") is False
    out = capsys.readouterr().out
    assert "Отчёт & цены" in out
    assert "Уведомления в Telegram выключены" in out


# ---------- Демо-режим ----------

def test_demo_is_deterministic_and_does_not_mutate(catalog):
    original = [replace(p) for p in catalog]
    first = simulate_next_run(catalog, seed=7)
    second = simulate_next_run(list(reversed(catalog)), seed=7)  # порядок входа не важен

    assert first == second
    assert catalog == original
    assert simulate_next_run(catalog, seed=8) != first


def test_demo_produces_expected_changes(catalog):
    diff = compute_diff(catalog, simulate_next_run(catalog))
    assert len(diff.price_drops) == 3
    assert len(diff.price_rises) == 2
    assert len(diff.new) == 1 and diff.new[0].url == monitor.DEMO_NEW_URL
    assert len(diff.removed) == 1
    assert {s.kind for s in diff.stock_changes} == {"Закончился", "Изменился остаток"}
    assert all(-30.0 <= c.pct <= -5.0 for c in diff.price_drops)
    assert all(3.0 <= c.pct <= 15.0 for c in diff.price_rises)


def test_demo_with_tiny_catalog():
    # на крошечном каталоге часть изменений просто не применяется, но ничего не падает
    assert len(simulate_next_run([make(1)])) == 2
    assert len(simulate_next_run([])) == 1


# ---------- Снимки и отчёты ----------

def test_snapshot_roundtrip_and_scope(tmp_path, catalog):
    scope = {"category": None, "pages": 2}
    p1 = save_snapshot(catalog, tmp_path, scope, datetime(2026, 12, 12, 9, 0, 0))
    p2 = save_snapshot(catalog[:5], tmp_path, scope, datetime(2026, 12, 13, 9, 0, 0))
    save_snapshot(catalog, tmp_path, {"category": "travel", "pages": None},
                  datetime(2026, 12, 14, 9, 0, 0))
    (tmp_path / "2026-12-15_090000.json").write_text("{битый", encoding="utf-8")

    assert p1.name == "2026-12-12_090000.json"
    assert latest_snapshot(tmp_path, scope) == p2
    assert latest_snapshot(tmp_path, {"category": "poetry", "pages": None}) is None
    assert latest_snapshot(tmp_path / "missing", scope) is None

    meta, products = load_snapshot(p1)
    assert products == catalog
    assert meta["count"] == len(catalog) and meta["scope"] == scope
    assert "products" in json.loads(p1.read_text(encoding="utf-8"))


def test_changes_excel(tmp_path, catalog):
    diff = compute_diff(catalog, simulate_next_run(catalog))
    path = tmp_path / "changes.xlsx"
    save_changes_excel(diff, {**META, "demo": True}, path)

    wb = load_workbook(path)
    assert wb.sheetnames == ["Изменения", "Сводка"]
    ws = wb["Изменения"]
    colors = {}
    for row in ws.iter_rows(min_row=2):
        colors.setdefault(row[0].value, row[0].fill.fgColor.rgb[-6:])
    assert colors["Цена снизилась"] == "C6EFCE"
    assert colors["Цена выросла"] == "FFC7CE"
    assert colors["Новый товар"] == "DDEBF7"
    assert colors["Пропал из каталога"] == "E7E6E6"
    assert ws.max_row == 1 + 3 + 2 + 1 + 1 + 2

    summary = {r[0].value: r[1].value for r in wb["Сводка"].iter_rows(min_row=2) if r[0].value}
    assert summary["Цена снизилась"] == 3
    assert summary["Режим"].startswith("демо")


def test_changes_excel_empty(tmp_path):
    path = tmp_path / "changes.xlsx"
    save_changes_excel(Diff(), META, path)
    assert load_workbook(path)["Изменения"]["A2"].value == "Изменений нет"


# ---------- Google Sheets ----------

def test_gsheet_without_gspread(monkeypatch):
    monkeypatch.setitem(sys.modules, "gspread", None)  # import gspread -> ImportError
    with pytest.raises(RuntimeError, match="pip install gspread"):
        monitor.export_to_gsheet(Diff(), META, "sheet-id")


def test_gsheet_export_with_fake_gspread(monkeypatch, tmp_path, catalog):
    key = tmp_path / "sa.json"
    key.write_text("{}", encoding="utf-8")

    class NotFound(Exception):
        pass

    class Sheet:
        def __init__(self):
            self.rows = []

        def clear(self):
            self.rows = []

        def update(self, values, range_name):
            self.rows = values

        def get_all_values(self):
            return self.rows

        def append_row(self, row):
            self.rows.append(row)

    sheets = {}

    class Book:
        def worksheet(self, title):
            if title not in sheets:
                raise NotFound(title)
            return sheets[title]

        def add_worksheet(self, title, rows, cols):
            sheets[title] = Sheet()
            return sheets[title]

    fake = types.SimpleNamespace(
        service_account=lambda filename: types.SimpleNamespace(open_by_key=lambda key_id: Book()),
        exceptions=types.SimpleNamespace(WorksheetNotFound=NotFound),
    )
    monkeypatch.setitem(sys.modules, "gspread", fake)
    monkeypatch.setenv("GOOGLE_SERVICE_ACCOUNT_JSON", str(key))

    diff = compute_diff(catalog, simulate_next_run(catalog))
    monitor.export_to_gsheet(diff, META, "sheet-id")
    monitor.export_to_gsheet(diff, META, "sheet-id")

    assert sheets["Изменения"].rows[0] == monitor.CHANGE_COLUMNS
    assert len(sheets["Изменения"].rows) == 1 + 9
    assert None not in sheets["Изменения"].rows[-1]
    assert len(sheets["История"].rows) == 3  # шапка + два запуска
