"""Записывает короткие зацикленные превью (animated WebP) для карточек портфолио."""
import io, sys, time
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8765"
OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
W, H = 960, 660
FPS = 9
ONLY = set(sys.argv[2:])


class Rec:
    def __init__(self, page, compose=None):
        self.page, self.compose, self.frames = page, compose or (lambda im: im.resize((W, H), Image.LANCZOS)), []

    def snap(self):
        im = Image.open(io.BytesIO(self.page.screenshot(type="png"))).convert("RGB")
        self.frames.append(self.compose(im))

    def hold(self, sec):
        end = time.time() + sec
        while time.time() < end:
            t = time.time(); self.snap()
            time.sleep(max(0, 1 / FPS - (time.time() - t)))

    def wheel(self, total, steps=12):
        for _ in range(steps):
            self.page.mouse.wheel(0, total / steps); self.snap()

    def save(self, name, poster_idx=-1):
        f = self.frames
        f[0].save(OUT / f"{name}.webp", save_all=True, append_images=f[1:], duration=int(1000 / FPS), loop=0, quality=62, method=5)
        f[poster_idx].save(OUT / f"{name}-poster.webp", quality=82, method=6)
        kb = (OUT / f"{name}.webp").stat().st_size // 1024
        print(f"{name}: {len(f)} кадров, {kb} КБ")


def phone_compose(bg_top, bg_bottom):
    """Кладёт мобильный скрин в рамку телефона на градиентный фон 960x660."""
    bg = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(bg)
    for y in range(H):
        k = y / H
        d.line([(0, y), (W, y)], fill=tuple(int(a + (b - a) * k) for a, b in zip(bg_top, bg_bottom)))
    ph_h = 600;
    def compose(im):
        ph_w = int(im.width * ph_h / im.height)
        scr = im.resize((ph_w, ph_h), Image.LANCZOS)
        out = bg.copy()
        x, y = (W - ph_w) // 2, (H - ph_h) // 2
        sh = Image.new("L", (W, H), 0); ImageDraw.Draw(sh).rounded_rectangle((x - 6, y + 14, x + ph_w + 6, y + ph_h + 24), 44, fill=150)
        out.paste((10, 10, 14), (0, 0), sh.filter(ImageFilter.GaussianBlur(22)))
        ImageDraw.Draw(out).rounded_rectangle((x - 9, y - 9, x + ph_w + 9, y + ph_h + 9), 44, fill=(20, 20, 24))
        m = Image.new("L", scr.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, ph_w - 1, ph_h - 1), 36, fill=255)
        out.paste(scr, (x, y), m)
        return out
    return compose


def safe(fn, what):
    try: fn()
    except Exception as e: print("  ! не получилось:", what, "-", str(e).splitlines()[0])


def landing(b):
    p = b.new_page(viewport={"width": 1280, "height": 880})
    p.goto(f"{BASE}/03-landing/"); p.evaluate("localStorage.clear()"); p.reload(); p.wait_for_timeout(800)
    r = Rec(p)
    r.hold(1.2)
    top = p.evaluate("document.getElementById('calculator').getBoundingClientRect().top + scrollY - 60")
    p.mouse.move(640, 400)
    r.wheel(top, 14); r.hold(0.6)
    for v in [3.4, 3.8, 4.2, 4.6, 5.0, 5.5]:
        p.evaluate(f"(()=>{{const s=document.getElementById('calc-length'); s.value={v}; s.dispatchEvent(new Event('input',{{bubbles:true}})); s.dispatchEvent(new Event('change',{{bubbles:true}}));}})()")
        r.hold(0.25)
    safe(lambda: p.click("label:has(#calc-insulation)", timeout=2000), "утепление")
    r.hold(1.0)
    safe(lambda: p.click("label:has(#calc-extension)", timeout=2000), "вынос")
    r.hold(1.4)
    safe(lambda: p.click("#calc-cta", timeout=2000), "кнопка расчёта")
    r.hold(2.0)
    r.save("landing", poster_idx=len(r.frames) - 30)
    p.close()


def crm(b):
    p = b.new_page(viewport={"width": 1280, "height": 880})
    p.goto(f"{BASE}/05-crm/#dashboard"); p.wait_for_timeout(1200)
    r = Rec(p)
    r.hold(1.6)
    safe(lambda: p.click("a[data-view=leads]", timeout=2000), "заявки"); r.hold(1.6)
    safe(lambda: p.click("a[data-view=funnel]", timeout=2000), "воронка"); r.hold(2.2)
    safe(lambda: p.click("a[data-view=dashboard]", timeout=2000), "дашборд"); r.hold(0.8)
    r.save("crm", poster_idx=5)
    p.close()


def miniapp(b):
    ctx = b.new_context(viewport={"width": 390, "height": 760}, device_scale_factor=2, is_mobile=True, has_touch=True)
    p = ctx.new_page()
    p.goto(f"{BASE}/04-miniapp/"); p.evaluate("localStorage.clear()"); p.reload(); p.wait_for_timeout(900)
    safe(lambda: p.click("#demoBannerClose", timeout=800), "баннер")
    r = Rec(p, phone_compose((246, 234, 220), (224, 205, 186)))
    r.hold(1.2)
    adds = p.locator("[data-action=add]")
    for i in (0, 2):
        safe(lambda: adds.nth(i).click(timeout=2000), f"добавить {i}")
        r.hold(0.6)
        safe(lambda: p.click("[data-action=sheet-add]", timeout=900), "в корзину из карточки"); r.hold(0.6)
    safe(lambda: p.click("#headerCartBtn", timeout=2000), "корзина"); r.hold(1.2)
    safe(lambda: p.fill("#promoInput", ""), "промо")
    for ch in "ДЕМО10":
        p.type("#promoInput", ch); r.snap()
    safe(lambda: p.click("#promoApply", timeout=2000), "применить"); r.hold(2.2)
    r.save("miniapp", poster_idx=8)
    ctx.close()


def bot(b):
    p = b.new_page(viewport={"width": 1280, "height": 880})
    p.goto(f"{BASE}/assets/mockups/bot.html"); p.wait_for_timeout(400)
    p.add_style_tag(content="body{height:880px!important} .chat>*{transition:opacity .35s, transform .35s} .chat>.hid{display:none} .chat>.pre{opacity:0;transform:translateY(12px)}")
    p.evaluate("document.querySelectorAll('.chat>*').forEach(e=>e.classList.add('hid'))")
    r = Rec(p)
    r.hold(0.5)
    n_left, n_right = p.evaluate("[...document.querySelectorAll('.chat')].map(c=>c.children.length)")
    order = [(0, i) for i in range(n_left)] + [(1, i) for i in range(n_right)]
    for phone, i in order:
        p.evaluate(f"(()=>{{const e=document.querySelectorAll('.chat')[{phone}].children[{i}]; e.classList.remove('hid'); e.classList.add('pre'); e.offsetHeight; e.classList.remove('pre');}})()")
        r.hold(0.55)
    r.hold(1.8)
    r.save("bot", poster_idx=-1)
    p.close()


def parser(b):
    p = b.new_page(viewport={"width": 1280, "height": 880})
    p.goto(f"{BASE}/assets/mockups/parser.html"); p.wait_for_timeout(400)
    p.add_style_tag(content="html{height:880px;background:linear-gradient(135deg,#0f3d2e 0%,#14532d 45%,#0b2a20 100%)} body{background:transparent!important;margin-top:40px!important} .hid{visibility:hidden}")
    p.evaluate("""(()=>{const pre=document.querySelector('pre');
      pre.innerHTML=pre.innerHTML.split('\\n').map(l=>'<div class="ln hid">'+(l||' ')+'</div>').join('');
      document.querySelectorAll('.stat>div, .xl, .xl tr:not(:first-child)').forEach(e=>e.classList.add('hid'));})()""")
    r = Rec(p)
    r.hold(0.4)
    for i in range(p.evaluate("document.querySelectorAll('.ln').length")):
        p.evaluate(f"document.querySelectorAll('.ln')[{i}].classList.remove('hid')"); r.hold(0.3)
    for i in range(3):
        p.evaluate(f"document.querySelectorAll('.stat>div')[{i}].classList.remove('hid')"); r.hold(0.25)
    p.evaluate("document.querySelector('.xl').classList.remove('hid')")
    for i in range(p.evaluate("document.querySelectorAll('.xl tr:not(:first-child)').length")):
        p.evaluate(f"document.querySelectorAll('.xl tr:not(:first-child)')[{i}].classList.remove('hid')"); r.snap(); r.snap()
    r.hold(2.0)
    r.save("parser", poster_idx=-1)
    p.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", headless=True)
    for name, fn in [("landing", landing), ("crm", crm), ("miniapp", miniapp), ("bot", bot), ("parser", parser)]:
        if not ONLY or name in ONLY:
            print("→", name); fn(browser)
    browser.close()
