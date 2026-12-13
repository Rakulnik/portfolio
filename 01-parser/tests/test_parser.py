"""Тесты разбора HTML — работают без интернета."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from parser import Product, parse_listing, parse_price, parse_product, save_csv, save_excel  # noqa: E402

LISTING = """
<section>
  <article class="product_pod"><h3><a href="a-book_1/index.html">A</a></h3></article>
  <article class="product_pod"><h3><a href="b-book_2/index.html">B</a></h3></article>
  <ul class="pager"><li class="next"><a href="page-2.html">next</a></li></ul>
</section>
"""

PRODUCT = """
<ul class="breadcrumb">
  <li><a href="/">Home</a></li><li><a href="/books">Books</a></li>
  <li><a href="/travel">Travel</a></li><li class="active">Test Book</li>
</ul>
<div class="item active"><img src="../../media/cover.jpg"></div>
<div class="product_main"><h1>Test Book</h1><p class="star-rating Four"></p></div>
<div id="product_description"><h2>Product Description</h2></div>
<p>Very good book.</p>
<table class="table table-striped">
  <tr><th>UPC</th><td>abc123</td></tr>
  <tr><th>Price (incl. tax)</th><td>£51.77</td></tr>
  <tr><th>Availability</th><td>In stock (22 available)</td></tr>
</table>
"""

URL = "https://books.toscrape.com/catalogue/test-book_1/index.html"


def test_parse_listing():
    links, nxt = parse_listing(LISTING, "https://books.toscrape.com/catalogue/page-1.html")
    assert links == [
        "https://books.toscrape.com/catalogue/a-book_1/index.html",
        "https://books.toscrape.com/catalogue/b-book_2/index.html",
    ]
    assert nxt == "https://books.toscrape.com/catalogue/page-2.html"


def test_last_page_has_no_next():
    _, nxt = parse_listing("<article class='product_pod'></article>", "https://x/")
    assert nxt is None


def test_parse_price():
    assert parse_price("£51.77") == 51.77
    assert parse_price("1 299,50 ₽") == 1299.5
    assert parse_price("1 500 ₽") == 1500.0
    assert parse_price("") == 0.0


def test_parse_product():
    p = parse_product(PRODUCT, URL)
    assert p.title == "Test Book"
    assert p.category == "Travel"
    assert p.price == 51.77
    assert p.rating == 4
    assert p.in_stock == 22
    assert p.upc == "abc123"
    assert p.description == "Very good book."
    assert p.image_url == "https://books.toscrape.com/media/cover.jpg"


def test_exports(tmp_path):
    items = [parse_product(PRODUCT, URL)]
    save_excel(items, tmp_path / "out.xlsx")
    save_csv(items, tmp_path / "out.csv")
    assert (tmp_path / "out.xlsx").stat().st_size > 0
    text = (tmp_path / "out.csv").read_text(encoding="utf-8-sig")
    assert "Test Book" in text and ";" in text
    assert isinstance(items[0], Product)
