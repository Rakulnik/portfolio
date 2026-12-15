"""Генерирует портфолио на двух языках из одного шаблона.

Русская версия — в корне (index.html, work/*.html),
английская — в папке en/ (en/index.html, en/work/*.html).
Запуск: python tools/build_site.py .
"""
import sys
from html import escape
from pathlib import Path

ROOT = Path(sys.argv[1])
SITE_URL = "https://rakulnik.github.io/portfolio"   # меняется при публикации
NAMES = {"ru": ("Вадим", "Владов"), "en": ("Vadim", "Vladov")}
LANG = "ru"          # язык текущей сборки, меняется в конце файла


def tr(ru, en):
    """Строка на языке текущей сборки."""
    return en if LANG == "en" else ru


def name_first():
    return NAMES[LANG][0]


def name_full():
    return " ".join(NAMES[LANG])


# Английская версия — главная (в корне), русская — в папке ru/
SUBDIR = {"en": "", "ru": "ru"}


def out_dir():
    return ROOT / SUBDIR[LANG] if SUBDIR[LANG] else ROOT


def site_root(page):
    """Путь от страницы до корня сайта (там лежат assets/, site/ и демо)."""
    depth = page.count("/") + (1 if SUBDIR[LANG] else 0)
    return "../" * depth


def alt_href(page):
    """Ссылка на эту же страницу на другом языке."""
    up = "../" * page.count("/")
    return f"{up}../{page}" if SUBDIR[LANG] else f"{up}ru/{page}"


def ver(rel):
    """Короткий хэш файла — чтобы браузер не показывал старую версию из кэша."""
    import hashlib
    return hashlib.md5((ROOT / rel).read_bytes()).hexdigest()[:8]


def head(title, desc, page, extra=""):
    root = site_root(page)
    en_url = f"{SITE_URL}/{page}".replace("index.html", "")
    return f"""<!DOCTYPE html>
<html lang="{LANG}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(title)}</title>
<meta name="description" content="{escape(desc)}">
<meta property="og:type" content="website">
<meta property="og:title" content="{escape(title)}">
<meta property="og:description" content="{escape(desc)}">
<meta property="og:image" content="{SITE_URL}/assets/og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0a0c11">
<link rel="canonical" href="{en_url}">
<link rel="icon" href="{root}assets/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="{root}assets/apple-touch-icon.png">
<link rel="preload" href="{root}site/fonts/manrope-{"cyrillic" if LANG == "ru" else "latin"}.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="{root}site/fonts/jetbrains-mono-{"cyrillic" if LANG == "ru" else "latin"}.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{root}site/style.css?v={ver('site/style.css')}">
<script>if (sessionStorage.getItem("curtain")) document.documentElement.classList.add("arrive");</script>{extra}
</head>
<body>
"""


def header(page):
    p = "" if page == "index.html" else "../index.html"
    items = [("01", tr("работы", "work"), "#works"), ("02", tr("как работаю", "process"), "#process"),
             ("03", tr("услуги", "services"), "#services"), ("04", tr("контакты", "contact"), "#contact")]
    lis = [f'        <li><a href="{p}{h}"><small>{n}</small>// {t}</a></li>' for n, t, h in items]
    lis = "\n".join(lis)
    return f"""<header id="header">
  <div class="wrap bar">

    <nav>
      <button class="burger" id="burger" aria-label="{tr('Меню', 'Menu')}" aria-expanded="false">☰</button>
      <ul id="menu">
{lis}
      </ul>
    </nav>
  </div>
</header>
"""


FIVERR_GIGS = [
    ("Telegram bot", "https://www.fiverr.com/s/vb86o8D"),
    ("AI chatbot", "https://www.fiverr.com/s/K3k9X0V"),
    ("Web scraping", "https://www.fiverr.com/s/P4mDdXA"),
    ("Python automation", "https://www.fiverr.com/s/WeoX0BQ"),
]


def fiverr_gigs():
    """Кнопки-ссылки на gig'и Fiverr."""
    return "\n".join(f'          <a class="btn magnetic" href="{u}" target="_blank" rel="noopener"><span>{escape(t)} →</span></a>'
                     for t, u in FIVERR_GIGS)


def contact():
    return f"""  <section class="contact" id="contact">
    <div class="wrap">
      <p class="label reveal">04. <span>// {tr("контакты", "contact")}</span></p>
      <p class="big reveal">{tr("Давайте<br>поработаем", "Let’s<br>work together")}</p>
      <p class="case-lead reveal">{tr("Опишите задачу в паре предложений — отвечу в течение дня, задам вопросы и назову цену и срок. Оценка бесплатная.",
                                    "Describe your task in a couple of sentences — I’ll reply within a day, ask questions and give you a price and a deadline. The estimate is free.")}</p>
      <div class="contact-row reveal">
        <hr>
        <a class="round magnetic" data-telegram href="#">{tr("Написать", "Message")}</a>
      </div>
      <div class="pills reveal">
        <a class="btn magnetic" data-telegram href="#"><span>Telegram</span></a>
        <a class="btn magnetic" data-email href="#"><span>{tr("Почта", "Email")}</span></a>
        <a class="btn magnetic" data-fiverr href="#"><span>Fiverr</span></a>
        <a class="btn magnetic" data-github href="#"><span>GitHub</span></a>
      </div>
      <footer>
        <div>{tr("ВЕРСИЯ", "VERSION")}<b>2026 ©</b></div>
        <div>{tr("МЕСТНОЕ ВРЕМЯ", "LOCAL TIME")}<b id="clock" data-tz-label="{tr("Прага", "Prague")}">--:--</b></div>
      </footer>
    </div>
  </section>
"""


def scripts(page):
    root = site_root(page)
    return f"""<script src="{root}site/config.js?v={ver('site/config.js')}"></script>
<script src="{root}site/main.js?v={ver('site/main.js')}"></script>
</body>
</html>
"""


# ---------------------------------------------------------------- проекты
# Ссылки на демо в actions записаны относительно папки work/ русской версии ("../…");
# для английской версии они пересчитываются в build_case.
CASES_RU = [
    dict(slug="aibot", code="06-ai-bot", kind="ИИ-бот", title=["ИИ-ассистент", "для клиники"], card="ИИ-ассистент для клиники",
         stack_short="Claude API · aiogram",
         card_desc="Отвечает клиентам на их языке, записывает на приём и сразу передаёт срочные случаи администратору.",
         lead="Telegram-бот на ИИ работает как вежливый администратор: отвечает на любом языке только по информации клиники, записывает в реальное расписание и передаёт людям срочные и необычные вопросы.",
         meta=[("Тип", "ИИ-бот в Telegram"), ("Стек", "Python, Claude API, aiogram 3, SQLite"), ("Для кого", "Клиники, салоны, сервисы, магазины"), ("Демо", "Открывается в браузере")],
         actions=[("Открыть демо ↗", 'href="../06-ai-bot/demo/index.html" target="_blank" rel="noopener"', "btn accent"), ("Код ↗", 'data-code="06-ai-bot"', "btn")],
         live="живое демо",
         fiction="Клиника MintSmile вымышленная. В веб-демо диалоги заранее подготовлены, а настоящий бот отвечает через Claude API.",
         task="Клиника получает десятки одинаковых вопросов в день: цены, часы работы, запись, страховка. Клиенты пишут на чешском, английском и русском, а администратор не успевает отвечать, особенно вечером.",
         features=[("Любой язык", "Отвечает на языке клиента. База знаний — один файл, переводить её не нужно."),
                   ("Без выдумок", "Отвечает только по базе знаний клиники. Чего там нет — честно передаёт коллеге."),
                   ("Запись в расписание", "Проверяет реально свободное время, уточняет данные и записывает только после подтверждения."),
                   ("Срочные случаи", "Боль, отёк, жалобы — мгновенное уведомление администратору с пометкой 🚨."),
                   ("Уведомления персоналу", "Каждая запись и каждый вопрос «для человека» приходят сотрудникам в Telegram."),
                   ("Надёжность", "Ограничение шагов ИИ, запасная модель при отказе, понятные сообщения при сбое сети.")],
         chips=["Python", "Claude API", "tool use", "aiogram 3", "SQLite", "pytest"],
         tech="Диалог идёт через Claude Messages API с тремя инструментами: свободные окна, запись, передача человеку. Инструменты — обычные функции на Python поверх SQLite со строгими JSON-схемами, поэтому ИИ может сделать только то, что разрешено. База знаний кэшируется между сообщениями, чтобы ответы были дешевле. Тесты с подменённым клиентом проверяют запись целиком, срочную передачу, отказ модели и защиту от двойной записи.",
         nums=[("3", "языка в демо: EN, CZ, RU"), ("3", "инструмента: окна, запись, передача"), ("8", "автотестов без сети")]),
    dict(slug="bot", code="02-telegram-bot", kind="Telegram-бот", title=["Бот", "онлайн-записи"], card="Бот онлайн-записи",
         stack_short="aiogram · SQLite",
         card_desc="Клиенты записываются сами 24/7, получают напоминания, а владелец видит расписание и статистику.",
         lead="Бот заменяет администратора на телефоне: клиент сам выбирает услугу, мастера и свободное время, а владелец видит расписание и статистику прямо в Telegram.",
         meta=[("Тип", "Telegram-бот"), ("Стек", "Python, aiogram 3, SQLite"), ("Для кого", "Салоны, барбершопы, студии"), ("Статус", "Демо, готов к запуску")],
         actions=[("Код и описание ↗", 'data-code="02-telegram-bot"', "btn accent")],
         live=None,
         fiction="Барбершоп «Лезвие» вымышленный — это демо-проект для портфолио.",
         task="Небольшой салон принимает записи по телефону и в мессенджерах вручную. Администратор тратит часы на переписку, случаются накладки по времени, клиенты забывают о визите.",
         features=[("Запись в 5 нажатий", "Услуга → мастер → день → время → телефон. Кнопка «Назад» на каждом шаге."),
                   ("Только свободное время", "Учитывается длительность услуги и занятость каждого мастера. Можно выбрать «любой свободный»."),
                   ("Без двойных записей", "Проверка внутри транзакции базы данных: два клиента не займут одно окно."),
                   ("Напоминание за 2 часа", "Клиент получает напоминание и может отменить запись в одно нажатие."),
                   ("Панель владельца", "Расписание на сегодня и завтра, статистика за месяц, выгрузка записей в Excel."),
                   ("Рассылка", "Сообщение всем клиентам с предпросмотром и с учётом лимитов Telegram.")],
         chips=["Python 3.11+", "aiogram 3", "FSM", "SQLite", "openpyxl", "pytest"],
         tech="Расчёт свободного времени — отдельные чистые функции, работа с базой — отдельный слой, клиентская часть и админ-панель — разные модули. Админ-панель доступна только Telegram ID из настроек. Сценарии покрыты автотестами, включая полный диалог записи без подключения к Telegram.",
         nums=[("~30 с", "занимает запись у клиента"), ("16", "автотестов, включая сквозной сценарий"), ("2 ч", "до визита приходит напоминание")]),
    dict(slug="miniapp", code="04-miniapp", kind="Telegram Mini App", title=["Магазин", "в Telegram"], card="Магазин в Telegram",
         stack_short="WebApp API · JS",
         card_desc="Кофейня принимает заказы прямо в Telegram: каталог, корзина, промокод, самовывоз и доставка.",
         lead="Гость открывает бота кофейни, собирает напиток с нужным объёмом и молоком, применяет промокод и оформляет самовывоз или доставку — не выходя из Telegram.",
         meta=[("Тип", "Telegram Mini App"), ("Стек", "HTML, CSS, JavaScript, Telegram WebApp API"), ("Для кого", "Кафе, магазины, доставка"), ("Демо", "Открывается в браузере")],
         actions=[("Открыть демо ↗", 'href="../04-miniapp/index.html" target="_blank" rel="noopener"', "btn accent"), ("Код ↗", 'data-code="04-miniapp"', "btn")],
         live="живое демо",
         fiction="Кофейня «Зерно и Пар» не существует, меню и адреса придуманы.",
         task="Кофейне нужен онлайн-заказ без отдельного приложения и сайта: гости и так пишут в Telegram. Заказ должен быть удобным с телефона и сразу приходить сотрудникам.",
         features=[("Каталог и поиск", "23 позиции в 5 категориях. Поиск не путается в «е» и «ё»."),
                   ("Карточка товара", "Объём S / M / L, молоко, сиропы — цена пересчитывается сразу."),
                   ("Корзина и промокод", "Счётчики, промокод ДЕМО10, корзина не теряется при закрытии."),
                   ("Оформление", "Самовывоз или доставка, бесплатно от 1 500 ₽, маска телефона и подсказки."),
                   ("Как родное приложение", "Кнопки Telegram, вибрация, цвета подстраиваются под тему пользователя."),
                   ("Заказ уходит боту", "Состав, сумма и контакты передаются боту, он пересылает их сотрудникам.")],
         chips=["JavaScript", "Telegram WebApp API", "CSS-переменные темы", "localStorage", "node:test"],
         tech="Цены, скидки и проверка формы вынесены в отдельный модуль и покрыты тестами. Вне Telegram приложение само переходит в демо-режим со своими кнопками — поэтому ссылку можно открыть с любого устройства. Рядом лежит пример бота, который принимает заказы.",
         nums=[("23", "позиции в меню"), ("8", "возможностей Telegram API"), ("11", "автотестов логики")]),
    dict(slug="crm", code="05-crm", kind="Веб-приложение", title=["CRM", "для заявок"], card="CRM для заявок",
         stack_short="графики · канбан",
         card_desc="Все заявки в одном месте: дашборд, таблица с фильтрами и воронка с перетаскиванием.",
         lead="Мини-CRM для небольшой компании услуг: все заявки в одном месте, видно, кто ждёт ответа, на каком этапе сделка и сколько денег в воронке.",
         meta=[("Тип", "Веб-приложение"), ("Стек", "HTML, CSS, JavaScript, SVG-графики"), ("Для кого", "Компании услуг, отделы продаж"), ("Демо", "Работает в браузере")],
         actions=[("Открыть демо ↗", 'href="../05-crm/index.html" target="_blank" rel="noopener"', "btn accent"), ("Код ↗", 'data-code="05-crm"', "btn")],
         live="живое демо",
         fiction="Компания и клиенты вымышлены, все данные сгенерированы.",
         task="Заявки приходят с сайта, из Telegram, с Авито и по телефону, а учёт ведётся в блокноте и таблицах. Менеджеры забывают перезвонить, руководитель не видит, сколько заявок дошло до договора.",
         features=[("Дашборд", "Заявки за неделю, конверсия, сумма договоров, средний чек, график по дням."),
                   ("«Требуют внимания»", "Новые заявки, которые ждут ответа больше суток."),
                   ("Таблица заявок", "Сортировка, фильтры, поиск по телефону в любом формате, массовая смена статуса."),
                   ("Воронка", "Канбан: карточки перетаскиваются между этапами, видна сумма в каждой колонке."),
                   ("Экспорт", "CSV, который сразу правильно открывается в Excel."),
                   ("Заявки с сайта", "Подхватывает заявки из демо-лендинга без дублей.")],
         chips=["JavaScript", "SVG", "Drag & Drop", "localStorage", "node:test", "без фреймворков"],
         tech="Бизнес-логика — фильтры, показатели, агрегация, экспорт — отдельный модуль с тестами, хранение данных — отдельный слой. Сейчас данные лежат в браузере; в реальном проекте этот слой заменяется на запросы к серверу без переделки интерфейса. Есть светлая и тёмная тема, на телефоне таблица превращается в карточки.",
         nums=[("3", "экрана: дашборд, заявки, воронка"), ("5", "источников заявок"), ("12", "автотестов логики")]),
    dict(slug="landing", code="03-landing", kind="Сайт", title=["Лендинг", "с калькулятором"], card="Лендинг с калькулятором",
         stack_short="калькулятор · заявки в TG",
         card_desc="Посетитель сам считает стоимость и отправляет расчёт, а заявка приходит менеджеру в Telegram.",
         lead="Сайт для компании, которая остекляет балконы: посетитель сам считает стоимость, отправляет расчёт вместе с заявкой, а менеджер получает её в Telegram.",
         meta=[("Тип", "Лендинг"), ("Стек", "HTML, CSS, JavaScript, Telegram Bot API"), ("Для кого", "Ремонт, строительство, услуги"), ("Демо", "Открывается в браузере")],
         actions=[("Открыть демо ↗", 'href="../03-landing/index.html" target="_blank" rel="noopener"', "btn accent"), ("Код ↗", 'data-code="03-landing"', "btn")],
         live="живое демо",
         fiction="Компания «ЛоджияЛаб» вымышленная.",
         task="Компании нужен сайт, который не просто «висит», а приводит заявки. Клиенты хотят сразу понять цену, а менеджеры — получать заявки быстро и в одном месте.",
         features=[("Калькулятор", "7 параметров: тип помещения, длина, остекление, отделка, этаж, утепление, вынос."),
                   ("Расчёт в заявке", "Одна кнопка переносит смету в форму — менеджер сразу видит, что считал клиент."),
                   ("Удобная форма", "Маска телефона, подсказки под полями, согласие на обработку данных."),
                   ("Заявки в Telegram", "Через Bot API или свой сервер, понятные сообщения при ошибке сети."),
                   ("Лёгкий и быстрый", "Без фреймворков и сборки, одна внешняя зависимость — шрифт."),
                   ("Адаптив и доступность", "От 375 px, работа с клавиатуры, учёт настройки «уменьшить движение».")],
         chips=["HTML", "CSS", "JavaScript", "Telegram Bot API", "IntersectionObserver"],
         tech="Расчёт цены — отдельная функция, её можно проверить без браузера. Настройки Telegram вынесены в один файл. Пока токен не указан, сайт работает в демо-режиме и сохраняет заявки в браузере — их подхватывает демо-CRM.",
         nums=[("7", "параметров в калькуляторе"), ("1", "кнопка от расчёта до заявки"), ("0", "фреймворков — быстрая загрузка")]),
    dict(slug="parser", code="01-parser", kind="Парсинг данных", title=["Парсер", "и мониторинг цен"], card="Парсер и мониторинг цен",
         stack_short="Python · Excel · Telegram",
         card_desc="Собирает каталог в Excel и каждый день присылает в Telegram, что подешевело, подорожало или закончилось.",
         lead="Собирает каталог интернет-магазина в Excel, а в режиме мониторинга сравнивает цены с прошлой проверкой и присылает изменения в Telegram.",
         meta=[("Тип", "Парсинг и автоматизация"), ("Стек", "Python, requests, BeautifulSoup, openpyxl"), ("Для кого", "Магазины, закупщики, маркетологи"), ("Данные", "Учебный сайт books.toscrape.com")],
         actions=[("Пример каталога .xlsx ↓", 'href="../01-parser/output/books.xlsx" download', "btn accent"),
                  ("Отчёт об изменениях .xlsx ↓", 'href="../01-parser/output/changes.xlsx" download', "btn"), ("Код ↗", 'data-code="01-parser"', "btn")],
         live=None,
         fiction="Сайт books.toscrape.com создан специально для практики парсинга. В демо-отчёте изменения цен смоделированы.",
         task="Нужно регулярно знать цены и наличие у конкурентов или поставщиков. Вручную это часы копирования, а изменения легко пропустить.",
         features=[("Быстрый сбор", "1000 товаров за 44 секунды в 10 потоков."),
                   ("Устойчивость", "Повторные попытки при сбоях сети с паузами между ними."),
                   ("Готовый Excel", "Оформленная таблица с фильтрами, ссылками и листом «Сводка», плюс CSV и JSON."),
                   ("Мониторинг", "Сравнение с прошлой проверкой: подешевело, подорожало, новые, пропавшие, наличие."),
                   ("Уведомления в Telegram", "Короткая сводка с крупнейшими изменениями и файл с отчётом."),
                   ("Google Таблицы", "По желанию — выгрузка изменений и история проверок.")],
         chips=["Python", "requests", "BeautifulSoup", "ThreadPoolExecutor", "openpyxl", "Telegram Bot API", "pytest"],
         tech="Запуск одной командой, ежедневное расписание — через планировщик Windows или cron. Токены хранятся в файле настроек, а не в коде. Сравнение, оформление отчёта и сообщений покрыты тестами, которые не обращаются к сети.",
         nums=[("1000", "товаров за 44 секунды"), ("3", "формата: Excel, CSV, JSON"), ("31", "автотест")]),
]

RU_UI_NOTE = " The demo interface is in Russian; I build in English, Czech or Russian."

CASES_EN = [
    dict(slug="aibot", code="06-ai-bot", kind="AI chatbot", title=["AI assistant", "for a clinic"], card="AI assistant for a clinic",
         stack_short="Claude API · aiogram",
         card_desc="Answers clients in their own language, books appointments and passes urgent cases to the staff right away.",
         lead="An AI Telegram bot that works like a friendly receptionist: it answers in any language using only the clinic’s information, books into the real schedule and hands urgent or unusual questions to people.",
         meta=[("Type", "AI Telegram bot"), ("Stack", "Python, Claude API, aiogram 3, SQLite"), ("For", "Clinics, salons, services, shops"), ("Demo", "Opens in a browser")],
         actions=[("Open demo ↗", 'href="../06-ai-bot/demo/index.html" target="_blank" rel="noopener"', "btn accent"), ("Code ↗", 'data-code="06-ai-bot"', "btn")],
         live="live demo",
         fiction="The MintSmile clinic is fictional. In the web demo the conversations are scripted; the real bot answers through the Claude API.",
         task="A clinic gets dozens of identical questions a day: prices, opening hours, booking, insurance. Clients write in Czech, English and Russian, and the receptionist can’t keep up, especially in the evening.",
         features=[("Any language", "Replies in the client’s language. The knowledge base is one file — no translations needed."),
                   ("No made-up answers", "Answers only from the clinic’s knowledge base. If it isn’t there, it asks a colleague."),
                   ("Books into the schedule", "Checks real free slots, confirms the details and books only after the client says yes."),
                   ("Urgent cases", "Pain, swelling, complaints — an instant 🚨 notification to the staff."),
                   ("Staff notifications", "Every booking and every “needs a person” question lands in the staff’s Telegram."),
                   ("Reliable", "A limit on AI steps, a fallback model on refusals, clear messages when the network fails.")],
         chips=["Python", "Claude API", "tool use", "aiogram 3", "SQLite", "pytest"],
         tech="The conversation runs on the Claude Messages API with three tools: free slots, booking and hand-off to a person. The tools are plain Python functions over SQLite with strict JSON schemas, so the AI can only do what they allow. The knowledge base is cached between messages to keep answers cheap. Tests with a fake client cover the full booking dialog, the urgent hand-off, a model refusal and double-booking protection.",
         nums=[("3", "languages in the demo: EN, CZ, RU"), ("3", "tools: slots, booking, hand-off"), ("8", "automated tests, no network")]),
    dict(slug="bot", code="02-telegram-bot", kind="Telegram bot", title=["Online", "booking bot"], card="Online booking bot",
         stack_short="aiogram · SQLite",
         card_desc="Clients book 24/7 on their own and get reminders, while the owner sees the schedule and the stats.",
         lead="The bot replaces the receptionist on the phone: the client picks a service, a specialist and a free slot, and the owner sees the schedule and statistics right in Telegram.",
         meta=[("Type", "Telegram bot"), ("Stack", "Python, aiogram 3, SQLite"), ("For", "Salons, barbershops, studios"), ("Status", "Demo, ready to launch")],
         actions=[("Code and README ↗", 'data-code="02-telegram-bot"', "btn accent")],
         live=None,
         fiction="The “Lezvie” barbershop is fictional — this is a demo project for the portfolio." + RU_UI_NOTE,
         task="A small salon takes bookings by phone and in messengers by hand. The administrator spends hours chatting, time slots overlap, and clients forget about their appointments.",
         features=[("Booking in 5 taps", "Service → specialist → day → time → phone. A “Back” button at every step."),
                   ("Only free slots", "Takes into account the service duration and each specialist’s schedule. “Any available” is an option too."),
                   ("No double bookings", "Checked inside a database transaction: two clients can’t take the same slot."),
                   ("Reminder 2 hours before", "The client gets a reminder and can cancel in one tap."),
                   ("Owner panel", "Schedule for today and tomorrow, monthly stats, Excel export of bookings."),
                   ("Broadcasts", "A message to all clients with a preview, respecting Telegram limits.")],
         chips=["Python 3.11+", "aiogram 3", "FSM", "SQLite", "openpyxl", "pytest"],
         tech="Free-slot calculation is a set of pure functions, database access is a separate layer, and the client part and the admin panel are separate modules. The admin panel is available only to the Telegram IDs from the settings. Scenarios are covered by automated tests, including the full booking dialog without connecting to Telegram.",
         nums=[("~30 s", "for a client to book"), ("16", "automated tests, incl. end-to-end"), ("2 h", "before the visit a reminder arrives")]),
    dict(slug="miniapp", code="04-miniapp", kind="Telegram Mini App", title=["Shop", "in Telegram"], card="Shop in Telegram",
         stack_short="WebApp API · JS",
         card_desc="A coffee shop takes orders right in Telegram: catalog, cart, promo code, pickup and delivery.",
         lead="A guest opens the coffee shop’s bot, builds a drink with the right size and milk, applies a promo code and places a pickup or delivery order — without leaving Telegram.",
         meta=[("Type", "Telegram Mini App"), ("Stack", "HTML, CSS, JavaScript, Telegram WebApp API"), ("For", "Cafés, shops, delivery"), ("Demo", "Opens in a browser")],
         actions=[("Open demo ↗", 'href="../04-miniapp/index.html" target="_blank" rel="noopener"', "btn accent"), ("Code ↗", 'data-code="04-miniapp"', "btn")],
         live="live demo",
         fiction="The “Zerno i Par” coffee shop doesn’t exist; the menu and addresses are made up." + RU_UI_NOTE,
         task="A coffee shop needs online ordering without a separate app or website: guests already message it in Telegram. Ordering has to be convenient on a phone and reach the staff immediately.",
         features=[("Catalog and search", "23 items in 5 categories, search that forgives spelling variants."),
                   ("Product card", "Size S / M / L, milk, syrups — the price updates instantly."),
                   ("Cart and promo code", "Quantity counters, a promo code, and the cart survives closing the app."),
                   ("Checkout", "Pickup or delivery, free delivery above a set amount, phone mask and hints."),
                   ("Feels native", "Telegram buttons, haptic feedback, colors adapt to the user’s theme."),
                   ("Order goes to the bot", "Items, total and contacts are passed to the bot, which forwards them to the staff.")],
         chips=["JavaScript", "Telegram WebApp API", "CSS theme variables", "localStorage", "node:test"],
         tech="Prices, discounts and form validation live in a separate module covered by tests. Outside Telegram the app switches to demo mode with its own buttons, so the link works on any device. An example bot that receives the orders is included.",
         nums=[("23", "menu items"), ("8", "Telegram API features used"), ("11", "logic tests")]),
    dict(slug="crm", code="05-crm", kind="Web app", title=["CRM", "for leads"], card="CRM for leads",
         stack_short="charts · kanban",
         card_desc="All leads in one place: a dashboard, a filterable table and a drag-and-drop pipeline.",
         lead="A mini CRM for a small service company: all leads in one place — you see who is waiting for a reply, what stage each deal is at and how much money is in the pipeline.",
         meta=[("Type", "Web app"), ("Stack", "HTML, CSS, JavaScript, SVG charts"), ("For", "Service companies, sales teams"), ("Demo", "Runs in the browser")],
         actions=[("Open demo ↗", 'href="../05-crm/index.html" target="_blank" rel="noopener"', "btn accent"), ("Code ↗", 'data-code="05-crm"', "btn")],
         live="live demo",
         fiction="The company and the clients are fictional; all data is generated." + RU_UI_NOTE,
         task="Leads come from the website, Telegram, marketplaces and phone calls, while tracking is done in notebooks and spreadsheets. Managers forget to call back, and the owner can’t see how many leads turned into contracts.",
         features=[("Dashboard", "Leads per week, conversion, contract total, average deal, daily chart."),
                   ("“Needs attention”", "New leads that have been waiting for a reply for more than a day."),
                   ("Leads table", "Sorting, filters, phone search in any format, bulk status change."),
                   ("Pipeline", "Kanban: cards are dragged between stages, each column shows its total."),
                   ("Export", "CSV that opens correctly in Excel right away."),
                   ("Leads from the website", "Picks up requests from the demo landing page without duplicates.")],
         chips=["JavaScript", "SVG", "Drag & Drop", "localStorage", "node:test", "no frameworks"],
         tech="Business logic — filters, metrics, aggregation, export — is a separate tested module, and data storage is a separate layer. Right now the data is kept in the browser; in a real project this layer is replaced with server requests without rewriting the interface. Light and dark themes; on a phone the table turns into cards.",
         nums=[("3", "screens: dashboard, leads, pipeline"), ("5", "lead sources"), ("12", "logic tests")]),
    dict(slug="landing", code="03-landing", kind="Website", title=["Landing page", "with calculator"], card="Landing page with calculator",
         stack_short="calculator · leads to Telegram",
         card_desc="Visitors calculate the price themselves and send the estimate, and the lead lands in the manager’s Telegram.",
         lead="A website for a balcony glazing company: visitors calculate the cost themselves and send the estimate with their request, and the manager receives it in Telegram.",
         meta=[("Type", "Landing page"), ("Stack", "HTML, CSS, JavaScript, Telegram Bot API"), ("For", "Renovation, construction, services"), ("Demo", "Opens in a browser")],
         actions=[("Open demo ↗", 'href="../03-landing/index.html" target="_blank" rel="noopener"', "btn accent"), ("Code ↗", 'data-code="03-landing"', "btn")],
         live="live demo",
         fiction="The “LodzhiyaLab” company is fictional." + RU_UI_NOTE,
         task="The company needs a website that doesn’t just sit there but brings in leads. Clients want to understand the price right away, and managers want to get requests quickly and in one place.",
         features=[("Calculator", "7 parameters: room type, length, glazing, finishing, floor, insulation, extension."),
                   ("Estimate in the request", "One button moves the estimate into the form — the manager sees exactly what the client calculated."),
                   ("Friendly form", "Phone mask, hints under the fields, consent to data processing."),
                   ("Leads to Telegram", "Via the Bot API or your own server, with clear messages on network errors."),
                   ("Light and fast", "No frameworks or build step, one external dependency — the font."),
                   ("Responsive and accessible", "From 375 px, keyboard navigation, respects “reduce motion”.")],
         chips=["HTML", "CSS", "JavaScript", "Telegram Bot API", "IntersectionObserver"],
         tech="Price calculation is a separate function that can be tested without a browser. Telegram settings live in one file. Until a token is set, the site runs in demo mode and stores requests in the browser — the demo CRM picks them up.",
         nums=[("7", "calculator parameters"), ("1", "button from estimate to request"), ("0", "frameworks — fast loading")]),
    dict(slug="parser", code="01-parser", kind="Data scraping", title=["Scraper", "and price monitoring"], card="Scraper and price monitoring",
         stack_short="Python · Excel · Telegram",
         card_desc="Collects a catalog into Excel and every day tells you in Telegram what got cheaper, more expensive or sold out.",
         lead="Collects an online store’s catalog into Excel, and in monitoring mode compares prices with the previous check and sends the changes to Telegram.",
         meta=[("Type", "Scraping and automation"), ("Stack", "Python, requests, BeautifulSoup, openpyxl"), ("For", "Shops, buyers, marketers"), ("Data", "Practice site books.toscrape.com")],
         actions=[("Sample catalog .xlsx ↓", 'href="../01-parser/output/books.xlsx" download', "btn accent"),
                  ("Change report .xlsx ↓", 'href="../01-parser/output/changes.xlsx" download', "btn"), ("Code ↗", 'data-code="01-parser"', "btn")],
         live=None,
         fiction="books.toscrape.com was made specifically for scraping practice. Price changes in the demo report are simulated.",
         task="You need to keep track of competitors’ or suppliers’ prices and stock. By hand that’s hours of copying, and changes are easy to miss.",
         features=[("Fast collection", "1,000 products in 44 seconds using 10 threads."),
                   ("Resilient", "Retries on network failures with pauses between attempts."),
                   ("Ready-made Excel", "A formatted table with filters, links and a “Summary” sheet, plus CSV and JSON."),
                   ("Monitoring", "Compared with the previous check: cheaper, more expensive, new, removed, stock."),
                   ("Telegram alerts", "A short summary with the biggest changes and the report file."),
                   ("Google Sheets", "Optionally — export of changes and the history of checks.")],
         chips=["Python", "requests", "BeautifulSoup", "ThreadPoolExecutor", "openpyxl", "Telegram Bot API", "pytest"],
         tech="Runs with one command; the daily schedule is set up with Windows Task Scheduler or cron. Tokens are stored in a settings file, not in the code. Comparison, report formatting and messages are covered by tests that don’t touch the network.",
         nums=[("1000", "products in 44 seconds"), ("3", "formats: Excel, CSV, JSON"), ("31", "automated tests")]),
]


def cases():
    return CASES_EN if LANG == "en" else CASES_RU


def work_card(c, i):
    root = site_root("index.html")
    live = f'<span class="live">{c["live"]}</span>' if c["live"] else ""
    return f"""        <a class="work reveal" href="work/{c['slug']}.html" data-curtain="{escape(c['card'])}">
          <div class="frame tilt"><img src="{root}assets/video/{c['slug']}-poster.webp" data-anim="{root}assets/video/{c['slug']}.webp" alt="{escape(c['card'])}" loading="lazy" width="960" height="660">{live}<span class="glare"></span><span class="open">{tr("смотреть кейс →", "view case →")}</span></div>
          <h3>{escape(c['card'])}</h3>
          <p class="desc">{escape(c['card_desc'])}</p>
          <div class="meta"><span><b>{escape(c['kind'])}</b> · {escape(c['stack_short'])}</span><span>0{i + 1}</span></div>
        </a>"""


PACKAGES = {
    "ru": [
        ("Бот-визитка", "от 4 000 ₽", "2–3 дня", ["меню и ответы на частые вопросы", "приём заявок владельцу", "контакты и цены"], False),
        ("ИИ-бот для бизнеса", "от 15 000 ₽", "5–10 дней", ["отвечает по вашей информации", "на любом языке", "запись и передача сотруднику"], False),
        ("Бот с записью или каталогом", "от 10 000 ₽", "5–7 дней", ["запись или заказы", "админ-панель", "напоминания и рассылки", "выгрузка в Excel"], True),
        ("Лендинг с заявками", "от 7 000 ₽", "3–7 дней", ["адаптив под телефоны", "калькулятор или квиз", "заявки в Telegram"], False),
        ("Парсер и мониторинг", "от 2 000 ₽", "1–3 дня", ["Excel / Google Таблицы", "ежедневная проверка цен", "уведомления в Telegram"], False),
        ("Mini App, CRM, админки", "от 15 000 ₽", "5–14 дней", ["магазин внутри Telegram", "учёт заявок и клиентов", "дашборды"], False),
        ("Доработки и исправления", "от 800 ₽", "от 1 часа", ["исправить ошибку", "добавить функцию", "подключить API или оплату"], False),
    ],
    "en": [
        ("Info bot", "from $30", "2–3 days", ["menu and answers to FAQs", "requests sent to the owner", "contacts and prices"], False),
        ("AI chatbot for your business", "from $150", "5–10 days", ["answers from your own information", "in any language", "bookings and hand-off to staff"], False),
        ("Booking or catalog bot", "from $90", "5–7 days", ["bookings or orders", "admin panel", "reminders and broadcasts", "Excel export"], True),
        ("Landing page with leads", "from $70", "3–7 days", ["mobile-friendly", "calculator or quiz", "leads sent to Telegram"], False),
        ("Scraper and monitoring", "from $25", "1–3 days", ["Excel / Google Sheets", "daily price checks", "Telegram alerts"], False),
        ("Mini Apps, CRMs, admin panels", "from $200", "5–14 days", ["shop inside Telegram", "leads and clients tracking", "dashboards"], False),
        ("Fixes and improvements", "from $10", "from 1 hour", ["fix a bug", "add a feature", "connect an API or payments"], False),
    ],
}

STEPS = {
    "ru": [
        ("01", "Обсуждаем задачу", "Вы описываете, что нужно, я задаю уточняющие вопросы и предлагаю решение.", "в тот же день"),
        ("02", "Фиксируем цену", "Согласуем список функций, срок и стоимость. Цена дальше не меняется.", "бесплатно"),
        ("03", "Разработка", "Показываю промежуточный результат каждые 1–2 дня — можно поправить курс.", "по графику"),
        ("04", "Сдача и запуск", "Помогаю запустить, передаю код и инструкцию. Мелкие правки после сдачи — бесплатно.", "14 дней правок"),
    ],
    "en": [
        ("01", "We discuss the task", "You describe what you need, I ask clarifying questions and suggest a solution.", "same day"),
        ("02", "We fix the price", "We agree on the features, the deadline and the cost. The price doesn’t change after that.", "free"),
        ("03", "Development", "I show intermediate results every 1–2 days, so you can adjust the direction.", "on schedule"),
        ("04", "Delivery and launch", "I help with the launch and hand over the code and a guide. Small fixes after delivery are free.", "14 days of fixes"),
    ],
}

FAQ = {
    "ru": [
        ("Сколько стоит и от чего зависит цена?", "От количества функций и интеграций. Цены выше — ориентир для типовых задач. Точную стоимость назову после короткого обсуждения, и она зафиксирована до конца работы."),
        ("Как проходит оплата?", "Удобнее всего через безопасную сделку на бирже фриланса (Upwork, Fiverr): деньги замораживаются и переходят исполнителю только после того, как вы приняли работу. Напрямую — частями, например 50% до начала и 50% после сдачи."),
        ("Что нужно от меня?", "Описание задачи своими словами и, если есть, примеры того, что нравится. Для бота понадобится аккаунт в Telegram — токен бота создадим вместе за пару минут."),
        ("Кто будет размещать бота или сайт?", "Помогу с этим. Сайт можно разместить бесплатно (GitHub Pages и аналоги), свой домен стоит несколько сотен рублей в год. Боту нужен сервер — обычно 200–500 ₽ в месяц, подберу недорогой вариант и всё настрою."),
        ("Что если после сдачи что-то сломается?", "14 дней после сдачи исправляю ошибки бесплатно. Дальше — поддержка и доработки по договорённости."),
        ("Можно доработать уже готовый проект?", "Да: исправить ошибку, добавить функцию, подключить оплату или CRM. Сначала посмотрю код и честно скажу, сколько это займёт."),
    ],
    "en": [
        ("How much does it cost?", "It depends on the number of features and integrations. The prices above are a guide for typical tasks. I’ll give you an exact quote after a short discussion, and it stays fixed until the work is done."),
        ("How does payment work?", "The safest way is through a freelance platform (Upwork, Fiverr): the money is held in escrow and released only after you accept the work. Directly — in parts, for example 50% upfront and 50% on delivery."),
        ("What do you need from me?", "A description of the task in your own words and, if you have them, examples you like. For a bot you’ll need a Telegram account — we’ll create the bot token together in a couple of minutes."),
        ("Who will host the bot or the website?", "I’ll help with that. A website can be hosted for free (GitHub Pages and similar), and your own domain costs about $10–15 a year. A bot needs a server — usually $3–6 a month; I’ll pick an affordable option and set everything up."),
        ("What if something breaks after delivery?", "I fix bugs for free for 14 days after delivery. After that — support and improvements as agreed."),
        ("Can you improve an existing project?", "Yes: fix a bug, add a feature, connect payments or a CRM. I’ll look at the code first and tell you honestly how long it will take."),
        ("Which languages do you work in?", "Bots, websites and interfaces can be made in English, Czech or Russian."),
    ],
}


def build_index():
    page = "index.html"
    root = site_root(page)
    cards = "\n".join(work_card(c, i) for i, c in enumerate(cases()))
    steps = "\n".join(f"""        <div class="step reveal"><span class="n">{n}</span><h3>{t}</h3><p>{d}</p><span class="when">→ {w}</span></div>""" for n, t, d, w in STEPS[LANG])
    pk = []
    for i, (t, price, term, items, pop) in enumerate(PACKAGES[LANG]):
        tag = f' <span class="tag-pop">{tr("часто заказывают", "most popular")}</span>' if pop else ""
        lis = "".join(f"<li>{x}</li>" for x in items)
        pk.append(f"""        <div class="srv reveal"><span class="num">/0{i + 1}</span><div><h4>{t}{tag}</h4><ul>{lis}</ul></div><div class="price">{price}<small>{term}</small></div></div>""")
    faq = "\n".join(f"""        <details class="reveal"><summary>{q}<i aria-hidden="true"></i></summary><div class="faq-a"><p>{a}</p></div></details>""" for q, a in FAQ[LANG])
    first, last = NAMES[LANG]
    desc = tr("Telegram-боты, Mini Apps, сайты, CRM и парсеры для малого бизнеса. Портфолио с живыми демо, фиксированная цена, 14 дней бесплатных правок.",
              "Telegram bots, Mini Apps, websites, CRMs and scrapers for small businesses. Portfolio with live demos, fixed price, 14 days of free fixes.")
    title = tr(f"{name_full()} — боты, ИИ и автоматизация на Python", f"{name_full()} — Bots, AI & Automation in Python")
    r1 = tr(["Telegram-боты", "Боты с ИИ", "Автоматизация", "Парсинг данных", "Mini Apps", "Сайты"],
            ["Telegram bots", "AI chatbots", "Automation", "Web scraping", "Mini Apps", "Websites"])
    r2 = ["Python", "C#", "C++", "JavaScript", "SQL", tr("Программы для Windows", "Windows apps"), tr("Исправление ошибок", "Bug fixing")]
    star = '<svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0c.7 6.4 5.6 11.3 12 12-6.4.7-11.3 5.6-12 12-.7-6.4-5.6-11.3-12-12C6.4 11.3 11.3 6.4 12 0z"/></svg>'
    t1 = "".join(f"<span>{escape(x)}{star}</span>" for x in r1)
    t2 = "".join(f'<span>{escape(x)}<b class="dot"></b></span>' for x in r2)
    marquee = f"""<div class="ribbon r1"><div class="track" data-dir="-1">{t1}</div></div>
    <div class="ribbon r2"><div class="track" data-dir="1">{t2}</div></div>"""
    bio = tr(f"""          <p>Привет! Я {first}, программист. Окончил университет в Чехии по специальности «Информационные системы». Программированием занимаюсь со школы: участвовал в олимпиадах по программированию и побеждал в них.</p>
          <p>Делаю Telegram-ботов, сайты и программы, которые берут рутину на себя: принимают заявки, собирают данные, считают и присылают отчёты. Разбираюсь в вашей задаче, называю цену и срок до начала работы, показываю прогресс каждые 1–2 дня и сдаю всё с понятной инструкцией.</p>""",
             f"""          <p>Hi! I’m {first}, a software developer. I graduated from a university in the Czech Republic with a degree in Information Systems. I’ve been programming since school, took part in programming olympiads and won them.</p>
          <p>I build Telegram bots, websites and tools that take routine work off your hands: they take orders and requests, collect data, do the calculations and send you reports. I dig into your task, agree on the price and deadline before I start, show progress every 1–2 days and deliver everything with clear instructions.</p>""")
    langs = ["Python", "C#", "C++", "JavaScript", "SQL", "HTML / CSS"]
    skills = tr(["Telegram-боты", "боты с ИИ (ChatGPT, Claude)", "программы для Windows на C#", "автоматизация на Python",
                 "парсинг данных", "исправление ошибок в коде", "базы данных SQL"],
                ["Telegram bots", "AI chatbots (ChatGPT, Claude)", "Windows desktop apps in C#", "Python automation",
                 "web scraping", "bug fixing", "SQL databases"])
    chips_l = "".join(f"<span>{escape(x)}</span>" for x in langs)
    chips_s = "".join(f"<span>{escape(x)}</span>" for x in skills)
    skills = f"""        <p class="skills-label">// {tr("языки", "languages")}</p>
        <div class="chips">{chips_l}</div>
        <p class="skills-label">// {tr("навыки", "skills")}</p>
        <div class="chips skills">{chips_s}</div>"""
    html = head(title, desc, page) + f"""
<div class="preloader" aria-hidden="true"><div class="hello" id="hello">{tr("Привет", "Hello")}</div></div>
""" + header(page) + f"""
<main id="top">
  <section class="hero" id="hero" style="padding:0">
    <div class="scene" aria-hidden="true">
      <div class="orb"></div>
      <div class="cube-wrap c1"><div class="cube"><i></i><i></i><i></i><i></i><i></i><i></i></div></div>
      <div class="cube-wrap c2"><div class="cube"><i></i><i></i><i></i><i></i><i></i><i></i></div></div>
      <div class="cube-wrap c3"><div class="cube"><i></i><i></i><i></i><i></i><i></i><i></i></div></div>
      <div class="cube-wrap c4"><div class="cube"><i></i><i></i><i></i><i></i><i></i><i></i></div></div>
    </div>
    <div class="wrap hero-in">
      <p class="hi" id="typed" data-text="{tr("> привет, я", "> hi, I’m")}"></p>
      <h1 class="name"><span class="ln"><span>{first}</span></span><span class="ln"><span>{last}</span></span></h1>
      <p class="role">{tr("<b>Python-разработчик</b> &nbsp;·&nbsp; Telegram-боты &nbsp;·&nbsp; сайты &nbsp;·&nbsp; автоматизация",
                          "<b>Python developer</b> &nbsp;·&nbsp; Telegram bots &nbsp;·&nbsp; websites &nbsp;·&nbsp; automation")}</p>
      <div class="hero-cta">
        <a class="btn accent magnetic" href="#works"><span>{tr("Смотреть работы", "See my work")}</span> ↓</a>
        <a class="btn magnetic" data-telegram href="#contact"><span>{tr("Написать в Telegram", "Message on Telegram")}</span></a>
      </div>
    </div>
    <span class="scroll-hint" aria-hidden="true"></span>
  </section>

  <div class="ribbons" aria-hidden="true">
    {marquee}
  </div>

  <section id="about">
    <div class="wrap about">
      <div class="photo tilt reveal">
        <img src="{root}assets/me.webp?v={ver('assets/me.webp')}" alt="{name_full()} — {tr("фото", "photo")}" width="800" height="1000" loading="lazy">
        <span class="glare"></span>
        <span class="tag">// {first.lower()}, {tr("программист", "developer")}</span>
      </div>
      <div class="reveal">
        <p class="label">00. <span>// {tr("обо мне", "about me")}</span></p>
        <h2 class="bio-title">{tr("Пишу код с 8&nbsp;класса и&nbsp;делаю это всерьёз", "Coding since 8th&nbsp;grade — and&nbsp;taking it seriously")}</h2>
        <div class="bio">
{bio}
        </div>
{skills}
        </div>
      </div>
    </div>
  </section>

  <section id="works">
    <div class="wrap">
      <p class="label reveal">01. <span>// {tr("работы", "work")}</span></p>
      <h2 class="reveal">{tr("Избранные проекты", "Selected projects")}</h2>
      <div class="works">
{cards}
      </div>
    </div>
  </section>

  <section id="process">
    <div class="wrap">
      <p class="label reveal">02. <span>// {tr("как работаю", "process")}</span></p>
      <h2 class="reveal">{tr("От задачи до запуска", "From brief to launch")}</h2>
      <div class="steps">
{steps}
      </div>
      <div class="promise reveal">
        <span><b>✓</b> {tr("цена фиксируется до начала", "price fixed before the start")}</span>
        <span><b>✓</b> {tr("оплата через безопасную сделку или частями", "payment via platform escrow or in parts")}</span>
        <span><b>✓</b> {tr("код и инструкция остаются у вас", "you keep the code and the guide")}</span>
        <span><b>✓</b> {tr("14 дней бесплатных правок", "14 days of free fixes")}</span>
      </div>
    </div>
  </section>

  <section id="services">
    <div class="wrap">
      <p class="label reveal">03. <span>// {tr("услуги", "services")}</span></p>
      <h2 class="reveal">{tr("Чем могу помочь", "How I can help")}</h2>
      <div class="services">
{chr(10).join(pk)}
      </div>
      <p class="note reveal">// {tr("цены — ориентир для типовых задач; точную назову после обсуждения", "prices are a guide for typical tasks; I’ll give an exact quote after a short chat")}</p>
      <div class="fiverr reveal">
        <p class="fiverr-lead">{tr("Хотите защищённую оплату? Закажите через Fiverr — деньги придут мне только после того, как вы примете работу:", "Prefer a protected payment? Order on Fiverr — I get paid only after you accept the work:")}</p>
        <div class="pills">
{fiverr_gigs()}
        </div>
      </div>
    </div>
  </section>

  <section id="faq" style="padding-top:0">
    <div class="wrap">
      <p class="label reveal">?? <span>// {tr("частые вопросы", "faq")}</span></p>
      <h2 class="reveal">{tr("Вопросы и ответы", "Questions and answers")}</h2>
      <div class="faq">
{faq}
      </div>
    </div>
  </section>

{contact()}</main>

""" + scripts(page)
    out_dir().mkdir(exist_ok=True)
    (out_dir() / page).write_text(html, encoding="utf-8")


def build_case(i, c):
    page = f"work/{c['slug']}.html"
    root = site_root(page)
    all_cases = cases()
    nxt = all_cases[(i + 1) % len(all_cases)]
    # ссылки на демо записаны от папки work/ русской версии — пересчитываем от текущей страницы
    acts = "\n".join(f'        <a class="{cls} magnetic" {attrs.replace(chr(34) + "../", chr(34) + root)}><span>{t}</span></a>' for t, attrs, cls in c["actions"])
    acts += f'\n        <a class="btn magnetic" data-telegram href="#"><span>{tr("Хочу такой же", "I want the same")}</span></a>'
    meta = "".join(f"<div>{k}<b>{escape(v)}</b></div>" for k, v in c["meta"])
    feats = "".join(f"<div><b>{escape(t)}</b><span>{escape(d)}</span></div>" for t, d in c["features"])
    chips = "".join(f"<span>{escape(x)}</span>" for x in c["chips"])
    nums = "".join(f"<div><b>{escape(a)}</b><span>{escape(b)}</span></div>" for a, b in c["nums"])
    title_html = "".join(f'<span class="ln"><span>{escape(t)}</span></span>' for t in c["title"])
    full = " ".join(c["title"])
    html = head(f"{full} — {tr('кейс', 'case study')} | {name_full()}", c["lead"], page) + header(page) + f"""
<main id="top">
  <section class="case-hero">
    <div class="wrap">
      <a class="back" href="../index.html#works" data-curtain="{tr('Все работы', 'All work')}">← {tr('все работы', 'all work')}</a>
      <p class="label">{tr('Кейс', 'Case')} 0{i + 1} / 0{len(all_cases)} &nbsp;<span>// {escape(c['kind'].lower())}</span></p>
      <h1 class="case-title">{title_html}</h1>
      <p class="case-lead reveal">{escape(c['lead'])}</p>
      <div class="case-actions reveal">
{acts}
      </div>
      <div class="case-meta reveal">{meta}</div>
    </div>
  </section>

  <div class="wrap">
    <figure class="case-cover reveal">
      <div class="frame"><img src="{root}assets/video/{c['slug']}-poster.webp" data-anim="{root}assets/video/{c['slug']}.webp" alt="{escape(c['card'])} — {tr('запись работы', 'screen recording')}" width="960" height="660"></div>
      <figcaption class="fiction">* {escape(c['fiction'])}</figcaption>
    </figure>

    <div class="case-body" style="margin-top:40px">
      <div class="case-row reveal"><h2><small>01 /</small>{tr('Задача', 'Task')}</h2><div><p>{escape(c['task'])}</p></div></div>
      <div class="case-row reveal"><h2><small>02 /</small>{tr('Решение', 'Solution')}</h2><div class="feat">{feats}</div></div>
      <div class="case-row reveal"><h2><small>03 /</small>{tr('Как устроено', 'How it works')}</h2><div><p>{escape(c['tech'])}</p><div class="chips">{chips}</div></div></div>
      <div class="case-row reveal"><h2><small>04 /</small>{tr('В цифрах', 'In numbers')}</h2><div class="nums">{nums}</div></div>
      <div class="case-row reveal"><h2><small>05 /</small>{tr('Скриншот', 'Screenshot')}</h2><figure class="shot"><img src="{root}assets/{c['slug']}.webp" alt="{escape(c['card'])} — {tr('общий вид', 'overview')}" loading="lazy"></figure></div>
    </div>
  </div>

  <a class="next-case" href="{nxt['slug']}.html" data-curtain="{escape(nxt['card'])}">
    <small>{tr('следующий проект', 'next project')}</small>
    <strong>{escape(nxt['card'])}</strong>
    <span class="arrow" aria-hidden="true">→</span>
  </a>

{contact()}</main>

""" + scripts(page)
    (out_dir() / "work").mkdir(parents=True, exist_ok=True)
    (out_dir() / page).write_text(html, encoding="utf-8")


def build_redirects():
    """Старые адреса /en/… ведут на новую главную (английская теперь в корне)."""
    pages = ["index.html"] + [f"work/{c['slug']}.html" for c in CASES_EN]
    for page in pages:
        target = "../" * (page.count("/") + 1) + page
        f = ROOT / "en" / page
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(f'''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Redirecting…</title>
<meta http-equiv="refresh" content="0; url={target}"><link rel="canonical" href="{SITE_URL}/{page.replace("index.html", "")}"></head>
<body><a href="{target}">Continue</a></body></html>
''', encoding="utf-8")


build_redirects()
LANG = "en"   # сайт только на английском; русские тексты оставлены в коде на случай, если понадобятся
if True:
    build_index()
    for i, c in enumerate(cases()):
        build_case(i, c)
    print(f"ok [{LANG}]:", "index.html +", len(cases()), "кейсов")
