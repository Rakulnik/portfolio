"""
Парсер каталога интернет-магазина с выгрузкой в Excel / CSV / JSON.

Демо-цель: https://books.toscrape.com — открытая песочница для обучения парсингу.
Что умеет:
  * обходит все страницы каталога (пагинация) или одну категорию;
  * заходит в карточку каждого товара и собирает подробные поля;
  * работает в несколько потоков, повторяет запрос при сбоях (retry + backoff);
  * сохраняет результат в оформленный Excel (фильтры, закреплённая шапка,
    ссылки, формат цен, лист со сводкой по категориям), а также в CSV и JSON.

Запуск:
    python parser.py                       # весь каталог
    python parser.py --pages 3             # первые 3 страницы
    python parser.py --category travel     # одна категория
    python parser.py --workers 8 --out result
"""
from __future__ import annotations

import argparse
import csv
import json
import logging
import re
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import asdict, dataclass, fields
from pathlib import Path
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

BASE_URL = "https://books.toscrape.com/"
RATINGS = {"One": 1, "Two": 2, "Three": 3, "Four": 4, "Five": 5}

log = logging.getLogger("parser")


@dataclass
class Product:
    title: str
    category: str
    price: float
    rating: int
    in_stock: int
    upc: str
    description: str
    image_url: str
    url: str


# ---------- HTTP ----------

def make_session() -> requests.Session:
    session = requests.Session()
    session.headers["User-Agent"] = "Mozilla/5.0 (portfolio-demo-parser)"
    return session


def fetch(session: requests.Session, url: str, retries: int = 4) -> str:
    """GET с повторами: 1с, 2с, 4с... между попытками."""
    for attempt in range(1, retries + 1):
        try:
            resp = session.get(url, timeout=20)
            resp.raise_for_status()
            resp.encoding = "utf-8"
            return resp.text
        except requests.RequestException as exc:
            if attempt == retries:
                raise
            delay = 2 ** (attempt - 1)
            log.warning("Ошибка %s (%s), повтор через %sс", url, exc, delay)
            time.sleep(delay)
    raise RuntimeError("unreachable")


# ---------- Разбор HTML ----------

def parse_listing(html: str, page_url: str) -> tuple[list[str], str | None]:
    """Ссылки на карточки товаров и ссылка на следующую страницу."""
    soup = BeautifulSoup(html, "html.parser")
    links = [urljoin(page_url, a["href"]) for a in soup.select("article.product_pod h3 a")]
    nxt = soup.select_one("li.next a")
    return links, (urljoin(page_url, nxt["href"]) if nxt else None)


def parse_price(text: str) -> float:
    # "1 299,50 ₽" -> 1299.5 ; "£51.77" -> 51.77
    cleaned = re.sub(r"[\s ]", "", text).replace(",", ".")
    match = re.search(r"\d+(?:\.\d+)?", cleaned)
    return float(match.group()) if match else 0.0


def parse_product(html: str, url: str) -> Product:
    soup = BeautifulSoup(html, "html.parser")
    main = soup.select_one("div.product_main")
    table = {row.th.get_text(strip=True): row.td.get_text(strip=True)
             for row in soup.select("table.table-striped tr")}

    rating_cls = main.select_one("p.star-rating")["class"]
    rating = next((RATINGS[c] for c in rating_cls if c in RATINGS), 0)

    stock = re.search(r"\d+", table.get("Availability", ""))
    desc = soup.select_one("#product_description + p")
    crumbs = soup.select("ul.breadcrumb li a")
    img = soup.select_one("div.item.active img")

    return Product(
        title=main.h1.get_text(strip=True),
        category=crumbs[-1].get_text(strip=True) if crumbs else "",
        price=parse_price(table.get("Price (incl. tax)", "")),
        rating=rating,
        in_stock=int(stock.group()) if stock else 0,
        upc=table.get("UPC", ""),
        description=desc.get_text(strip=True) if desc else "",
        image_url=urljoin(url, img["src"]) if img else "",
        url=url,
    )


def find_category_url(session: requests.Session, name: str) -> str:
    soup = BeautifulSoup(fetch(session, BASE_URL), "html.parser")
    for a in soup.select("div.side_categories ul li ul li a"):
        if a.get_text(strip=True).lower() == name.lower():
            return urljoin(BASE_URL, a["href"])
    raise SystemExit(f"Категория '{name}' не найдена")


# ---------- Сбор ----------

def collect_links(session, start_url: str, max_pages: int | None) -> list[str]:
    links, url, page = [], start_url, 0
    while url and (max_pages is None or page < max_pages):
        page += 1
        page_links, url = parse_listing(fetch(session, url), url)
        links.extend(page_links)
        log.info("Страница %s: найдено %s товаров", page, len(page_links))
    return links


def scrape(start_url: str, max_pages: int | None, workers: int) -> list[Product]:
    session = make_session()
    links = collect_links(session, start_url, max_pages)
    products, failed = [], 0
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(fetch, session, link): link for link in links}
        for i, fut in enumerate(as_completed(futures), 1):
            link = futures[fut]
            try:
                products.append(parse_product(fut.result(), link))
            except Exception as exc:  # одна битая карточка не валит весь сбор
                failed += 1
                log.error("Не удалось обработать %s: %s", link, exc)
            if i % 50 == 0 or i == len(links):
                log.info("Карточки: %s/%s", i, len(links))
    if failed:
        log.warning("Пропущено карточек: %s", failed)
    products.sort(key=lambda p: (p.category, p.title))
    return products


# ---------- Выгрузка ----------

HEADERS = {
    "title": "Название", "category": "Категория", "price": "Цена, £",
    "rating": "Рейтинг", "in_stock": "В наличии, шт", "upc": "Артикул (UPC)",
    "description": "Описание", "image_url": "Фото", "url": "Ссылка",
}
WIDTHS = {"title": 45, "category": 18, "price": 10, "rating": 9, "in_stock": 13,
          "upc": 20, "description": 60, "image_url": 14, "url": 14}


def save_excel(products: list[Product], path: Path) -> None:
    wb = Workbook()
    ws = wb.active
    ws.title = "Товары"
    keys = [f.name for f in fields(Product)]
    head_fill = PatternFill("solid", fgColor="1F4E78")

    ws.append([HEADERS[k] for k in keys])
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = head_fill
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    for p in products:
        row = asdict(p)
        row["description"] = row["description"][:300]
        ws.append([row[k] for k in keys])
        r = ws.max_row
        for key, label in (("url", "открыть"), ("image_url", "фото")):
            c = ws.cell(r, keys.index(key) + 1)
            c.hyperlink, c.value, c.style = row[key], label, "Hyperlink"
        ws.cell(r, keys.index("price") + 1).number_format = "#,##0.00"
        ws.cell(r, keys.index("rating") + 1).value = "★" * p.rating

    for i, k in enumerate(keys, 1):
        ws.column_dimensions[get_column_letter(i)].width = WIDTHS[k]
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions

    # Сводка по категориям
    summary = wb.create_sheet("Сводка")
    summary.append(["Категория", "Товаров", "Средняя цена, £", "Всего на складе, шт"])
    for cell in summary[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = head_fill
    groups: dict[str, list[Product]] = defaultdict(list)
    for p in products:
        groups[p.category].append(p)
    for cat, items in sorted(groups.items(), key=lambda kv: -len(kv[1])):
        summary.append([cat, len(items),
                        round(sum(i.price for i in items) / len(items), 2),
                        sum(i.in_stock for i in items)])
    for col, w in zip("ABCD", (24, 10, 16, 20)):
        summary.column_dimensions[col].width = w
    summary.freeze_panes = "A2"
    wb.save(path)


def save_csv(products: list[Product], path: Path) -> None:
    with path.open("w", newline="", encoding="utf-8-sig") as f:  # utf-8-sig — Excel откроет без кракозябр
        writer = csv.DictWriter(f, fieldnames=[f.name for f in fields(Product)], delimiter=";")
        writer.writeheader()
        writer.writerows(asdict(p) for p in products)


def save_json(products: list[Product], path: Path) -> None:
    path.write_text(json.dumps([asdict(p) for p in products], ensure_ascii=False, indent=2),
                    encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser(description="Парсер каталога с выгрузкой в Excel/CSV/JSON")
    ap.add_argument("--pages", type=int, help="сколько страниц каталога обойти (по умолчанию все)")
    ap.add_argument("--category", help="только одна категория, например: travel")
    ap.add_argument("--workers", type=int, default=6, help="число потоков")
    ap.add_argument("--out", default="output/books", help="путь к файлам без расширения")
    args = ap.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
                        datefmt="%H:%M:%S")
    start = time.time()
    session = make_session()
    start_url = find_category_url(session, args.category) if args.category else BASE_URL

    products = scrape(start_url, args.pages, args.workers)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    save_excel(products, out.with_suffix(".xlsx"))
    save_csv(products, out.with_suffix(".csv"))
    save_json(products, out.with_suffix(".json"))
    log.info("Готово: %s товаров за %.1f с → %s.xlsx / .csv / .json",
             len(products), time.time() - start, out)


if __name__ == "__main__":
    main()
