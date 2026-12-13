"""
Мониторинг цен: ежедневный сбор каталога, сравнение с прошлым запуском и отчёт.

Что делает за один запуск:
  * собирает каталог тем же парсером, что и parser.py;
  * сохраняет снимок в output/snapshots/ГГГГ-ММ-ДД_ЧЧММСС.json;
  * сравнивает с предыдущим снимком (товары сопоставляются по ссылке):
    новые и пропавшие товары, изменения цен, изменения наличия;
  * пишет оформленный Excel-отчёт output/changes.xlsx;
  * отправляет сводку в Telegram (если заданы TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID),
    иначе печатает её в консоль;
  * по желанию выгружает изменения в Google Таблицу (--gsheet).

Запуск:
    python monitor.py --pages 2                 # обычный ежедневный запуск
    python monitor.py --category travel         # следить за одной категорией
    python monitor.py --pages 2 --demo          # демо: смоделировать изменения цен
    python monitor.py --gsheet <ID таблицы>     # плюс выгрузка в Google Sheets
"""
from __future__ import annotations

import argparse
import html
import json
import logging
import os
import random
import re
import sys
import time
from dataclasses import asdict, dataclass, field, fields, replace
from datetime import datetime
from pathlib import Path

import requests
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from parser import BASE_URL, Product, find_category_url, make_session, scrape

SCRIPT_DIR = Path(__file__).resolve().parent
SNAPSHOT_TIME_FORMAT = "%Y-%m-%d_%H%M%S"
TELEGRAM_API = "https://api.telegram.org/bot{token}/{method}"
TELEGRAM_LIMIT = 4096   # максимальная длина текста сообщения в Telegram
CURRENCY = "£"
PRICE_EPSILON = 0.005   # разница меньше полкопейки — это шум округления, а не изменение

log = logging.getLogger("monitor")


# ---------- Настройки из .env ----------

def load_dotenv(path: Path) -> dict[str, str]:
    """Простой загрузчик .env: строки KEY=VALUE, комментарии через #.

    Уже заданные переменные окружения не перезаписываются — так значения
    из планировщика задач или CI всегда главнее файла.
    """
    if not path.is_file():
        return {}
    loaded: dict[str, str] = {}
    for raw in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith("export "):
            line = line[len("export "):]
        key, value = line.split("=", 1)
        key, value = key.strip(), value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        elif " #" in value:  # комментарий в конце строки без кавычек
            value = value.split(" #", 1)[0].rstrip()
        loaded[key] = value
        os.environ.setdefault(key, value)
    return loaded


# ---------- Снимки ----------

def save_snapshot(products: list[Product], snap_dir: Path, scope: dict,
                  now: datetime | None = None) -> Path:
    now = now or datetime.now()
    snap_dir.mkdir(parents=True, exist_ok=True)
    path = snap_dir / f"{now.strftime(SNAPSHOT_TIME_FORMAT)}.json"
    data = {
        "created_at": now.isoformat(timespec="seconds"),
        "scope": scope,
        "count": len(products),
        "products": [asdict(p) for p in products],
    }
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


def load_snapshot(path: Path) -> tuple[dict, list[Product]]:
    """Возвращает (метаданные, товары). Лишние поля в JSON игнорируются."""
    data = json.loads(path.read_text(encoding="utf-8"))
    names = {f.name for f in fields(Product)}
    products = [Product(**{k: v for k, v in item.items() if k in names})
                for item in data.get("products", [])]
    meta = {k: v for k, v in data.items() if k != "products"}
    return meta, products


def latest_snapshot(snap_dir: Path, scope: dict) -> Path | None:
    """Самый свежий снимок с теми же параметрами сбора (категория, страницы).

    Снимки с другими параметрами пропускаются: сравнение «категория travel»
    со «всем каталогом» дало бы сотни ложных «новых» и «пропавших» товаров.
    """
    if not snap_dir.is_dir():
        return None
    for path in sorted(snap_dir.glob("*.json"), reverse=True):
        try:
            meta = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            log.warning("Пропускаю повреждённый снимок %s", path.name)
            continue
        if meta.get("scope") == scope:
            return path
    return None


# ---------- Сравнение ----------

@dataclass
class PriceChange:
    product: Product      # товар в текущем снимке
    old_price: float

    @property
    def new_price(self) -> float:
        return self.product.price

    @property
    def delta(self) -> float:
        return round(self.new_price - self.old_price, 2)

    @property
    def pct(self) -> float | None:
        """Изменение в процентах (например, -12.5), None если старая цена была 0."""
        if not self.old_price:
            return None
        return round(self.delta / self.old_price * 100, 1)


@dataclass
class StockChange:
    product: Product
    old_stock: int

    @property
    def new_stock(self) -> int:
        return self.product.in_stock

    @property
    def kind(self) -> str:
        if self.old_stock > 0 and self.new_stock == 0:
            return "Закончился"
        if self.old_stock == 0 and self.new_stock > 0:
            return "Снова в наличии"
        return "Изменился остаток"


@dataclass
class Diff:
    new: list[Product] = field(default_factory=list)
    removed: list[Product] = field(default_factory=list)
    price_changes: list[PriceChange] = field(default_factory=list)
    stock_changes: list[StockChange] = field(default_factory=list)
    total_before: int = 0
    total_after: int = 0

    @property
    def price_drops(self) -> list[PriceChange]:
        return [c for c in self.price_changes if c.delta < 0]

    @property
    def price_rises(self) -> list[PriceChange]:
        return [c for c in self.price_changes if c.delta > 0]

    @property
    def has_changes(self) -> bool:
        return bool(self.new or self.removed or self.price_changes or self.stock_changes)


def compute_diff(old: list[Product], new: list[Product]) -> Diff:
    """Сравнивает два снимка каталога. Ключ товара — его URL."""
    before = {p.url: p for p in old}
    after = {p.url: p for p in new}
    diff = Diff(total_before=len(before), total_after=len(after))

    for url, cur in after.items():
        prev = before.get(url)
        if prev is None:
            diff.new.append(cur)
            continue
        if abs(cur.price - prev.price) >= PRICE_EPSILON:
            diff.price_changes.append(PriceChange(cur, prev.price))
        if cur.in_stock != prev.in_stock:
            diff.stock_changes.append(StockChange(cur, prev.in_stock))
    diff.removed = [p for url, p in before.items() if url not in after]

    by_title = lambda p: (p.category, p.title)  # noqa: E731
    diff.new.sort(key=by_title)
    diff.removed.sort(key=by_title)
    diff.price_changes.sort(key=lambda c: (c.delta, c.product.title))
    diff.stock_changes.sort(key=lambda c: (c.kind, c.product.title))
    return diff


def top_price_changes(diff: Diff, n: int = 10) -> list[PriceChange]:
    """Самые заметные изменения цен — по модулю процента изменения."""
    return sorted(diff.price_changes,
                  key=lambda c: (-abs(c.pct or 0), -abs(c.delta), c.product.title))[:n]


# ---------- Демо-режим ----------

DEMO_NEW_URL = BASE_URL + "catalogue/demo-new-arrival_9999/index.html"


def simulate_next_run(products: list[Product], seed: int = 42) -> list[Product]:
    """Правдоподобный «следующий день» для демонстрации отчёта.

    На books.toscrape.com цены никогда не меняются, поэтому для показа
    берётся копия снимка и в ней детерминированно (с фиксированным seed):
    3 цены снижаются, 2 растут, 1 товар заканчивается, у 1 меняется остаток,
    1 товар пропадает из каталога и 1 добавляется. Исходный список не меняется.
    """
    rng = random.Random(seed)
    items = [replace(p) for p in sorted(products, key=lambda p: p.url)]
    picked = rng.sample(range(len(items)), k=min(len(items), 8))
    drops, rises = picked[0:3], picked[3:5]
    sold_out, recount, removed = picked[5:6], picked[6:7], picked[7:8]

    for i in drops:
        items[i].price = round(items[i].price * (1 - rng.uniform(0.05, 0.30)), 2)
    for i in rises:
        items[i].price = round(items[i].price * (1 + rng.uniform(0.03, 0.15)), 2)
    for i in sold_out:  # товар закончился (а если его и так не было — снова появился)
        items[i].in_stock = 0 if items[i].in_stock else 7
    for i in recount:   # часть остатка распродали
        old = items[i].in_stock
        items[i].in_stock = old - rng.randint(1, old - 1) if old > 1 else old + 5

    result = [p for i, p in enumerate(items) if i not in removed]
    sample = items[picked[0]] if items else None
    result.append(Product(
        title="Новинка (демо-товар): The Art of Price Monitoring",
        category=sample.category if sample else "Books",
        price=round(rng.uniform(15, 45), 2),
        rating=4,
        in_stock=12,
        upc="demo0000000001",
        description="Вымышленный товар, добавленный демо-режимом.",
        image_url="",
        url=DEMO_NEW_URL,
    ))
    result.sort(key=lambda p: (p.category, p.title))
    return result


# ---------- Таблица изменений (общая для Excel и Google Sheets) ----------

CHANGE_COLUMNS = ["Изменение", "Название", "Категория", f"Было, {CURRENCY}", f"Стало, {CURRENCY}",
                  f"Разница, {CURRENCY}", "Разница, %", "Остаток был, шт", "Остаток стал, шт",
                  "Ссылка"]
CHANGE_WIDTHS = [20, 45, 18, 11, 11, 13, 12, 15, 15, 12]

# Цвет строки по типу изменения
ROW_FILLS = {
    "drop": "C6EFCE",     # зелёный — цена снизилась
    "rise": "FFC7CE",     # красный — цена выросла
    "new": "DDEBF7",      # синий — новый товар
    "removed": "E7E6E6",  # серый — пропал из каталога
    "stock": "FFF2CC",    # жёлтый — изменилось наличие
}
LEGEND = [("drop", "Зелёный — цена снизилась"), ("rise", "Красный — цена выросла"),
          ("new", "Синий — новый товар"), ("removed", "Серый — пропал из каталога"),
          ("stock", "Жёлтый — изменилось наличие")]


def change_rows(diff: Diff) -> list[tuple[str, list]]:
    """Строки отчёта: (тип для раскраски, значения колонок CHANGE_COLUMNS)."""
    rows: list[tuple[str, list]] = []
    for c in diff.price_drops + diff.price_rises:
        p = c.product
        kind = "drop" if c.delta < 0 else "rise"
        label = "Цена снизилась" if kind == "drop" else "Цена выросла"
        rows.append((kind, [label, p.title, p.category, c.old_price, c.new_price,
                            c.delta, c.pct, p.in_stock, p.in_stock, p.url]))
    for p in diff.new:
        rows.append(("new", ["Новый товар", p.title, p.category, None, p.price,
                             None, None, None, p.in_stock, p.url]))
    for p in diff.removed:
        rows.append(("removed", ["Пропал из каталога", p.title, p.category, p.price, None,
                                 None, None, p.in_stock, None, p.url]))
    for s in diff.stock_changes:
        p = s.product
        rows.append(("stock", [s.kind, p.title, p.category, p.price, p.price,
                               None, None, s.old_stock, s.new_stock, p.url]))
    return rows


def summary_rows(diff: Diff, meta: dict) -> list[list]:
    stock = diff.stock_changes
    return [
        ["Проверка", meta.get("checked_at", "")],
        ["Сравнение с", meta.get("previous_at", "")],
        ["Режим", "демо (изменения смоделированы)" if meta.get("demo") else "обычный"],
        ["Товаров сейчас", diff.total_after],
        ["Товаров было", diff.total_before],
        ["Цена снизилась", len(diff.price_drops)],
        ["Цена выросла", len(diff.price_rises)],
        ["Новые товары", len(diff.new)],
        ["Пропали из каталога", len(diff.removed)],
        ["Закончились", sum(s.kind == "Закончился" for s in stock)],
        ["Снова в наличии", sum(s.kind == "Снова в наличии" for s in stock)],
        ["Изменился остаток", sum(s.kind == "Изменился остаток" for s in stock)],
    ]


# ---------- Excel ----------

HEAD_FILL = PatternFill("solid", fgColor="1F4E78")
HEAD_FONT = Font(bold=True, color="FFFFFF")


def _style_header(row) -> None:
    for cell in row:
        cell.font = HEAD_FONT
        cell.fill = HEAD_FILL
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)


def save_changes_excel(diff: Diff, meta: dict, path: Path) -> None:
    wb = Workbook()
    ws = wb.active
    ws.title = "Изменения"
    ws.append(CHANGE_COLUMNS)
    _style_header(ws[1])

    rows = change_rows(diff)
    money_cols = {CHANGE_COLUMNS.index(c) + 1 for c in CHANGE_COLUMNS[3:5]}
    delta_col = CHANGE_COLUMNS.index(f"Разница, {CURRENCY}") + 1
    pct_col = CHANGE_COLUMNS.index("Разница, %") + 1
    link_col = CHANGE_COLUMNS.index("Ссылка") + 1

    for kind, values in rows:
        ws.append(values)
        r = ws.max_row
        fill = PatternFill("solid", fgColor=ROW_FILLS[kind])
        for col in range(1, len(CHANGE_COLUMNS) + 1):
            ws.cell(r, col).fill = fill
        for col in money_cols:
            ws.cell(r, col).number_format = "#,##0.00"
        ws.cell(r, delta_col).number_format = "+#,##0.00;-#,##0.00;0.00"
        ws.cell(r, pct_col).number_format = '+0.0"%";-0.0"%";0.0"%"'
        link = ws.cell(r, link_col)
        if link.value:
            link.hyperlink, link.value, link.style = link.value, "открыть", "Hyperlink"
            link.fill = fill  # стиль Hyperlink сбрасывает заливку — возвращаем её

    if not rows:
        ws.append(["Изменений нет"])

    for i, width in enumerate(CHANGE_WIDTHS, 1):
        ws.column_dimensions[get_column_letter(i)].width = width
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions

    # Сводка: счётчики и легенда цветов
    summary = wb.create_sheet("Сводка")
    summary.append(["Показатель", "Значение"])
    _style_header(summary[1])
    for row in summary_rows(diff, meta):
        summary.append(row)
    summary.append([])
    summary.append(["Цвета на листе «Изменения»"])
    summary.cell(summary.max_row, 1).font = Font(bold=True)
    for kind, label in LEGEND:
        summary.append([label])
        summary.cell(summary.max_row, 1).fill = PatternFill("solid", fgColor=ROW_FILLS[kind])
    summary.column_dimensions["A"].width = 30
    summary.column_dimensions["B"].width = 34
    summary.freeze_panes = "A2"

    path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(path)


# ---------- Сообщение ----------

def _short(text: str, limit: int = 70) -> str:
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def _money(value: float) -> str:
    return f"{CURRENCY}{value:,.2f}"


def format_price_line(c: PriceChange) -> str:
    arrow = "▼" if c.delta < 0 else "▲"
    pct = f", {c.pct:+.1f}%" if c.pct is not None else ""
    title = html.escape(_short(c.product.title))
    url = html.escape(c.product.url, quote=True)
    return (f'{arrow} <a href="{url}">{title}</a>: '
            f"{_money(c.old_price)} → {_money(c.new_price)} ({c.delta:+.2f}{pct})")


def format_message(diff: Diff, meta: dict, top: int = 10, limit: int = TELEGRAM_LIMIT) -> str:
    """HTML-сообщение для Telegram: счётчики + топ изменений цен.

    Если текст не помещается в limit символов, строки топа отбрасываются
    целиком (чтобы не разрезать HTML-теги) и добавляется пометка «…и ещё N».
    """
    stock = diff.stock_changes
    head = [f"<b>Мониторинг цен — {html.escape(meta.get('checked_at', ''))}</b>"]
    if meta.get("demo"):
        head.append("<i>Демо-режим: изменения смоделированы, это не реальные цены.</i>")
    head.append(f"Товаров: {diff.total_after} (было {diff.total_before})")
    head.append("")

    if not diff.has_changes:
        head.append("Изменений с прошлой проверки нет.")
        return "\n".join(head)[:limit]

    counters = [
        ("Цена снизилась", len(diff.price_drops)),
        ("Цена выросла", len(diff.price_rises)),
        ("Новые товары", len(diff.new)),
        ("Пропали из каталога", len(diff.removed)),
        ("Закончились", sum(s.kind == "Закончился" for s in stock)),
        ("Снова в наличии", sum(s.kind == "Снова в наличии" for s in stock)),
        ("Изменился остаток", sum(s.kind == "Изменился остаток" for s in stock)),
    ]
    head += [f"{name}: <b>{count}</b>" for name, count in counters if count]

    lines = [format_price_line(c) for c in top_price_changes(diff, top)]
    footer = ["", "<i>Подробности — в файле changes.xlsx</i>"]

    def build(shown: int) -> str:
        body = list(head)
        if lines:
            body += ["", "<b>Крупнейшие изменения цен:</b>"]
            body += lines[:shown]
            if shown < len(lines):
                body.append(f"…и ещё {len(lines) - shown}")
        return "\n".join(body + footer)

    shown = len(lines)
    text = build(shown)
    while len(text) > limit and shown > 0:
        shown -= 1
        text = build(shown)
    return text[:limit]  # страховка: шапка сама по себе в лимит помещается всегда


def html_to_text(message: str) -> str:
    """Версия сообщения для консоли: без HTML-тегов."""
    return html.unescape(re.sub(r"<[^>]+>", "", message))


# ---------- Telegram ----------

class TelegramError(RuntimeError):
    pass


def _telegram_call(token: str, method: str, **kwargs) -> dict:
    url = TELEGRAM_API.format(token=token, method=method)
    try:
        resp = requests.post(url, timeout=30, **kwargs)
        payload = resp.json()
    except (requests.RequestException, ValueError) as exc:
        # В тексте ошибки requests бывает полный URL — прячем токен
        raise TelegramError(str(exc).replace(token, "***")) from None
    if not payload.get("ok"):
        raise TelegramError(f"{method}: {payload.get('description', 'неизвестная ошибка')}")
    return payload


def send_telegram_message(token: str, chat_id: str, text: str) -> dict:
    return _telegram_call(token, "sendMessage", json={
        "chat_id": chat_id,
        "text": text[:TELEGRAM_LIMIT],
        "parse_mode": "HTML",
        "disable_web_page_preview": True,
    })


def send_telegram_document(token: str, chat_id: str, path: Path, caption: str = "") -> dict:
    with path.open("rb") as fh:
        return _telegram_call(
            token, "sendDocument",
            data={"chat_id": chat_id, "caption": caption[:1024]},
            files={"document": (path.name, fh,
                                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        )


def notify(text: str, attachment: Path | None = None) -> bool:
    """Отправляет отчёт в Telegram или печатает его, если уведомления не настроены.

    Возвращает True, если сообщение ушло в Telegram.
    """
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    chat_id = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
    if not (token and chat_id):
        print("\n" + html_to_text(text) + "\n")
        print("Уведомления в Telegram выключены: задайте TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID "
              "(в окружении или в файле .env рядом со скриптом).")
        return False
    send_telegram_message(token, chat_id, text)
    if attachment and attachment.is_file():
        send_telegram_document(token, chat_id, attachment, caption="Отчёт об изменениях цен")
    log.info("Отчёт отправлен в Telegram")
    return True


# ---------- Google Sheets (необязательно) ----------

def export_to_gsheet(diff: Diff, meta: dict, spreadsheet_id: str,
                     credentials_path: str | None = None) -> None:
    """Выгружает изменения на лист «Изменения» и дописывает строку на лист «История».

    Нужны пакет gspread и JSON-ключ сервисного аккаунта Google (путь в
    GOOGLE_SERVICE_ACCOUNT_JSON). Таблицу нужно открыть на редактирование
    для e-mail сервисного аккаунта.
    """
    try:
        import gspread  # необязательная зависимость, нужна только для этой функции
    except ImportError:
        raise RuntimeError("Для выгрузки в Google Sheets установите пакет: pip install gspread") from None

    credentials_path = credentials_path or os.environ.get("GOOGLE_SERVICE_ACCOUNT_JSON", "")
    if not credentials_path or not Path(credentials_path).is_file():
        raise RuntimeError("Не найден JSON-ключ сервисного аккаунта: укажите путь к нему "
                           "в переменной GOOGLE_SERVICE_ACCOUNT_JSON")

    client = gspread.service_account(filename=credentials_path)
    book = client.open_by_key(spreadsheet_id)

    def sheet(title: str, cols: int):
        try:
            return book.worksheet(title)
        except gspread.exceptions.WorksheetNotFound:
            return book.add_worksheet(title=title, rows=1000, cols=cols)

    changes = sheet("Изменения", len(CHANGE_COLUMNS))
    values = [CHANGE_COLUMNS] + [["" if v is None else v for v in row]
                                 for _, row in change_rows(diff)]
    changes.clear()
    changes.update(values=values, range_name="A1")

    history = sheet("История", 12)
    summary = summary_rows(diff, meta)
    if not history.get_all_values():
        history.append_row([name for name, _ in summary])
    history.append_row([value for _, value in summary])
    log.info("Изменения выгружены в Google Sheets (%s строк)", len(values) - 1)


# ---------- Запуск ----------

def _utf8_output() -> None:
    """При выводе в файл/пайп на Windows кириллица и «£» не должны ронять скрипт."""
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure") and not stream.isatty():
            stream.reconfigure(encoding="utf-8", errors="replace")


def _fmt_time(iso: str) -> str:
    try:
        return datetime.fromisoformat(iso).strftime("%d.%m.%Y %H:%M")
    except (TypeError, ValueError):
        return iso or ""


def collect(args) -> list[Product]:
    session = make_session()
    start_url = find_category_url(session, args.category) if args.category else BASE_URL
    return scrape(start_url, args.pages, args.workers)


def main() -> int:
    ap = argparse.ArgumentParser(description="Мониторинг цен: сравнение с прошлым запуском и отчёт")
    ap.add_argument("--pages", type=int, help="сколько страниц каталога обойти (по умолчанию все)")
    ap.add_argument("--category", help="следить только за одной категорией, например: travel")
    ap.add_argument("--workers", type=int, default=6, help="число потоков")
    ap.add_argument("--out-dir", default=str(SCRIPT_DIR / "output"),
                    help="папка для снимков и отчёта (по умолчанию output рядом со скриптом)")
    ap.add_argument("--demo", action="store_true",
                    help="демо-режим: смоделировать изменения цен относительно последнего снимка")
    ap.add_argument("--seed", type=int, default=42, help="seed для демо-режима")
    ap.add_argument("--gsheet", metavar="SPREADSHEET_ID", help="выгрузить изменения в Google Таблицу")
    ap.add_argument("--no-attach", action="store_true", help="не прикладывать Excel к сообщению в Telegram")
    args = ap.parse_args()

    _utf8_output()
    load_dotenv(SCRIPT_DIR / ".env")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
                        datefmt="%H:%M:%S")
    start = time.time()
    out_dir = Path(args.out_dir)
    snap_dir = out_dir / "snapshots"
    scope = {"category": args.category.lower() if args.category else None, "pages": args.pages}
    prev_path = latest_snapshot(snap_dir, scope)

    if args.demo:
        # Демо: «вчера» — последний настоящий снимок, «сегодня» — его изменённая копия.
        # Смоделированный снимок в историю не сохраняется, чтобы не портить реальные сравнения.
        if prev_path:
            prev_meta, old = load_snapshot(prev_path)
            log.info("Демо-режим: беру за основу снимок %s (без запросов к сайту)", prev_path.name)
        else:
            log.info("Демо-режим: снимков ещё нет, сначала собираю каталог")
            old = collect(args)
            prev_path = save_snapshot(old, snap_dir, scope)
            prev_meta, _ = load_snapshot(prev_path)
        current = simulate_next_run(old, seed=args.seed)
        checked_at = datetime.now()
    else:
        current = collect(args)
        checked_at = datetime.now()
        cur_path = save_snapshot(current, snap_dir, scope, checked_at)
        log.info("Снимок сохранён: %s (%s товаров)", cur_path, len(current))
        if prev_path is None:
            text = (f"<b>Мониторинг цен — {checked_at:%d.%m.%Y %H:%M}</b>\n"
                    f"Первый снимок сохранён: {len(current)} товаров.\n"
                    "Изменения появятся после следующего запуска.")
            return _notify_safely(text, None)
        prev_meta, old = load_snapshot(prev_path)

    meta = {
        "checked_at": checked_at.strftime("%d.%m.%Y %H:%M"),
        "previous_at": _fmt_time(prev_meta.get("created_at", "")),
        "demo": args.demo,
    }
    diff = compute_diff(old, current)
    log.info("Сравнение с %s: цена ↓ %s, цена ↑ %s, новых %s, пропало %s, наличие %s",
             prev_path.name, len(diff.price_drops), len(diff.price_rises),
             len(diff.new), len(diff.removed), len(diff.stock_changes))

    report = out_dir / "changes.xlsx"
    save_changes_excel(diff, meta, report)
    log.info("Отчёт: %s", report)

    if args.gsheet:
        try:
            export_to_gsheet(diff, meta, args.gsheet)
        except Exception as exc:  # выгрузка в таблицу не должна мешать уведомлению
            log.error("Google Sheets: %s", exc)

    attachment = None if args.no_attach or not diff.has_changes else report
    code = _notify_safely(format_message(diff, meta), attachment)
    log.info("Готово за %.1f с", time.time() - start)
    return code


def _notify_safely(text: str, attachment: Path | None) -> int:
    try:
        notify(text, attachment)
        return 0
    except TelegramError as exc:
        log.error("Не удалось отправить в Telegram: %s", exc)
        print(html_to_text(text))
        return 1


if __name__ == "__main__":
    sys.exit(main())
