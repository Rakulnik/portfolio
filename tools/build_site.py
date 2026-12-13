"""Генерирует index.html и work/*.html портфолио из одного шаблона."""
import sys
from html import escape
from pathlib import Path

ROOT = Path(sys.argv[1])
SITE_URL = "https://rakulnik.github.io/portfolio"   # меняется при публикации
NAME_FIRST, NAME_LAST = "Артём", "Волков"
NAME = f"{NAME_FIRST} {NAME_LAST}"


def head(title, desc, root, extra=""):
    return f"""<!DOCTYPE html>
<html lang="ru">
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
<link rel="icon" href="{root}assets/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="{root}assets/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="{root}site/style.css">
<script>if (sessionStorage.getItem("curtain")) document.documentElement.classList.add("arrive");</script>{extra}
</head>
<body>
"""


def header(root, home):
    p = "" if home else f"{root}index.html"
    items = [("01", "работы", "#works"), ("02", "как работаю", "#process"), ("03", "услуги", "#services"), ("04", "контакты", "#contact")]
    lis = "\n".join(f'        <li><a href="{p}{h}"><small>{n}</small>// {t}</a></li>' for n, t, h in items)
    return f"""<header id="header">
  <div class="wrap bar">
    <a class="logo" href="{p or '#top'}" aria-label="На главную">{NAME_FIRST}<b>.</b>{NAME_LAST}<span class="caret"></span></a>
    <nav>
      <button class="burger" id="burger" aria-label="Меню" aria-expanded="false">☰</button>
      <ul id="menu">
{lis}
      </ul>
    </nav>
  </div>
</header>
"""


def contact(root):
    return f"""  <section class="contact" id="contact">
    <div class="wrap">
      <p class="label reveal">04. <span>// контакты</span></p>
      <p class="big reveal"><span class="av"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="40" r="18" fill="#5b6478"/><path d="M18 100c3-28 17-42 32-42s29 14 32 42z" fill="#5b6478"/></svg></span>Давайте<br>поработаем</p>
      <p class="case-lead reveal">Опишите задачу в паре предложений — отвечу в течение дня, задам вопросы и назову цену и срок. Оценка бесплатная.</p>
      <div class="contact-row reveal">
        <hr>
        <a class="round magnetic" data-telegram href="#">Написать</a>
      </div>
      <div class="pills reveal">
        <a class="btn magnetic" data-telegram href="#"><span>Telegram</span></a>
        <a class="btn magnetic" data-email href="#"><span>Почта</span></a>
        <a class="btn magnetic" data-github href="#"><span>GitHub</span></a>
      </div>
      <footer>
        <div>ВЕРСИЯ<b>2026 ©</b></div>
        <div>МЕСТНОЕ ВРЕМЯ<b id="clock">--:-- МСК</b></div>
        <div>ДЕМО-ПРОЕКТЫ<b>компании в работах вымышлены</b></div>
      </footer>
    </div>
  </section>
"""


def scripts(root):
    return f"""<script src="{root}site/config.js"></script>
<script src="{root}site/main.js"></script>
</body>
</html>
"""


# ---------------------------------------------------------------- проекты
CASES = [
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


def work_card(c, i):
    live = f'<span class="live">{c["live"]}</span>' if c["live"] else ""
    return f"""        <a class="work reveal" href="work/{c['slug']}.html" data-curtain="{escape(c['card'])}">
          <div class="frame tilt"><img src="assets/video/{c['slug']}-poster.webp" data-anim="assets/video/{c['slug']}.webp" alt="{escape(c['card'])}" loading="lazy" width="960" height="660">{live}<span class="glare"></span><span class="open">смотреть кейс →</span></div>
          <h3>{escape(c['card'])}</h3>
          <p class="desc">{escape(c['card_desc'])}</p>
          <div class="meta"><span><b>{escape(c['kind'])}</b> · {escape(c['stack_short'])}</span><span>0{i + 1}</span></div>
        </a>"""


PACKAGES = [
    ("Бот-визитка", "от 4 000 ₽", "2–3 дня", ["меню и ответы на частые вопросы", "приём заявок владельцу", "контакты и цены"], False),
    ("Бот с записью или каталогом", "от 10 000 ₽", "5–7 дней", ["запись или заказы", "админ-панель", "напоминания и рассылки", "выгрузка в Excel"], True),
    ("Лендинг с заявками", "от 7 000 ₽", "3–7 дней", ["адаптив под телефоны", "калькулятор или квиз", "заявки в Telegram"], False),
    ("Парсер и мониторинг", "от 2 000 ₽", "1–3 дня", ["Excel / Google Таблицы", "ежедневная проверка цен", "уведомления в Telegram"], False),
    ("Mini App, CRM, админки", "от 15 000 ₽", "5–14 дней", ["магазин внутри Telegram", "учёт заявок и клиентов", "дашборды"], False),
    ("Доработки и исправления", "от 800 ₽", "от 1 часа", ["исправить ошибку", "добавить функцию", "подключить API или оплату"], False),
]

STEPS = [
    ("01", "Обсуждаем задачу", "Вы описываете, что нужно, я задаю уточняющие вопросы и предлагаю решение.", "в тот же день"),
    ("02", "Фиксируем цену", "Согласуем список функций, срок и стоимость. Цена дальше не меняется.", "бесплатно"),
    ("03", "Разработка", "Показываю промежуточный результат каждые 1–2 дня — можно поправить курс.", "по графику"),
    ("04", "Сдача и запуск", "Помогаю запустить, передаю код и инструкцию. Мелкие правки после сдачи — бесплатно.", "14 дней правок"),
]

FAQ = [
    ("Сколько стоит и от чего зависит цена?", "От количества функций и интеграций. Цены выше — ориентир для типовых задач. Точную стоимость назову после короткого обсуждения, и она зафиксирована до конца работы."),
    ("Как проходит оплата?", "Удобнее всего через безопасную сделку на бирже (Kwork, FL.ru): деньги замораживаются и переходят исполнителю только после того, как вы приняли работу. Напрямую — частями, например 50% до начала и 50% после сдачи."),
    ("Что нужно от меня?", "Описание задачи своими словами и, если есть, примеры того, что нравится. Для бота понадобится аккаунт в Telegram — токен бота создадим вместе за пару минут."),
    ("Кто будет размещать бота или сайт?", "Помогу с этим. Сайт можно разместить бесплатно (GitHub Pages и аналоги), свой домен стоит несколько сотен рублей в год. Боту нужен сервер — обычно 200–500 ₽ в месяц, подберу недорогой вариант и всё настрою."),
    ("Что если после сдачи что-то сломается?", "14 дней после сдачи исправляю ошибки бесплатно. Дальше — поддержка и доработки по договорённости."),
    ("Можно доработать уже готовый проект?", "Да: исправить ошибку, добавить функцию, подключить оплату или CRM. Сначала посмотрю код и честно скажу, сколько это займёт."),
]


def build_index():
    cards = "\n".join(work_card(c, i) for i, c in enumerate(CASES))
    steps = "\n".join(f"""        <div class="step reveal"><span class="n">{n}</span><h3>{t}</h3><p>{d}</p><span class="when">→ {w}</span></div>""" for n, t, d, w in STEPS)
    pk = []
    for i, (t, price, term, items, pop) in enumerate(PACKAGES):
        tag = ' <span class="tag-pop">часто заказывают</span>' if pop else ""
        lis = "".join(f"<li>{x}</li>" for x in items)
        pk.append(f"""        <div class="srv reveal"><span class="num">/0{i + 1}</span><div><h4>{t}{tag}</h4><ul>{lis}</ul></div><div class="price">{price}<small>{term}</small></div></div>""")
    faq = "\n".join(f"""        <details class="reveal"><summary>{q}<i aria-hidden="true"></i></summary><div class="faq-a"><p>{a}</p></div></details>""" for q, a in FAQ)
    desc = "Telegram-боты, Mini Apps, сайты, CRM и парсеры для малого бизнеса. Портфолио с живыми демо, фиксированная цена, 14 дней бесплатных правок."
    html = head(f"{NAME} — Python-разработчик: боты, сайты, парсеры", desc, "") + """
<div class="preloader" aria-hidden="true"><div class="hello" id="hello">Привет</div></div>
""" + header("", True) + f"""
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
      <p class="hi" id="typed" data-text="> привет, я"></p>
      <h1 class="name"><span class="ln"><span>{NAME_FIRST}</span></span><span class="ln"><span>{NAME_LAST}</span></span></h1>
      <p class="role"><b>Python-разработчик</b> &nbsp;·&nbsp; Telegram-боты &nbsp;·&nbsp; сайты &nbsp;·&nbsp; автоматизация</p>
      <div class="hero-cta">
        <a class="btn accent magnetic" href="#works"><span>Смотреть работы</span> ↓</a>
        <a class="btn magnetic" data-telegram href="#contact"><span>Написать в Telegram</span></a>
      </div>
    </div>
    <span class="scroll-hint" aria-hidden="true"></span>
  </section>

  <div class="marquee" aria-hidden="true">
    <div class="track" id="track"><span>Telegram-боты</span><span><em>✦</em> Парсеры</span><span>Сайты</span><span><em>✦</em> Mini Apps</span><span>CRM</span><span><em>✦</em> Автоматизация</span></div>
  </div>

  <section id="about">
    <div class="wrap about">
      <div class="photo tilt reveal">
        <!-- заглушка вместо фото: замените на <img src="assets/me.jpg" alt="..."> -->
        <svg viewBox="0 0 400 500" aria-hidden="true">
          <defs>
            <radialGradient id="g1" cx="70%" cy="20%" r="70%"><stop offset="0" stop-color="#ff8a3d" stop-opacity=".55"/><stop offset="1" stop-color="#ff8a3d" stop-opacity="0"/></radialGradient>
            <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4256"/><stop offset="1" stop-color="#1a1e29"/></linearGradient>
          </defs>
          <rect width="400" height="500" fill="url(#g1)"/>
          <circle cx="200" cy="200" r="78" fill="url(#g2)"/>
          <path d="M60 500c10-120 70-190 140-190s130 70 140 190z" fill="url(#g2)"/>
        </svg>
        <span class="glare"></span>
        <span class="tag">здесь будет ваше фото</span>
      </div>
      <div class="reveal">
        <p class="label">00. <span>// обо мне</span></p>
        <div class="code">
          <div class="code-bar"><i></i><i></i><i></i><span>about_me.py</span></div>
<pre><span class="l"><span class="k">class</span> <span class="f">Developer</span>:</span><span class="l">    name  = <span class="s">"{NAME}"</span></span><span class="l">    city  = <span class="s">"Москва"</span>  <span class="c"># работаю удалённо</span></span><span class="l">    stack = [<span class="s">"Python"</span>, <span class="s">"aiogram"</span>, <span class="s">"JavaScript"</span>, <span class="s">"SQL"</span>]</span><span class="l"></span><span class="l">    <span class="k">def</span> <span class="f">how_i_work</span>(self):</span><span class="l">        <span class="k">return</span> [</span><span class="l">            <span class="s">"сначала вопросы — потом код"</span>,</span><span class="l">            <span class="s">"показываю прогресс каждые 1–2 дня"</span>,</span><span class="l">            <span class="s">"сдаю с инструкцией и тестами"</span>,</span><span class="l">        ]</span></pre>
        </div>
      </div>
    </div>
  </section>

  <section id="works">
    <div class="wrap">
      <p class="label reveal">01. <span>// работы</span></p>
      <h2 class="reveal">Избранные проекты</h2>
      <div class="works">
{cards}
      </div>
    </div>
  </section>

  <section id="process">
    <div class="wrap">
      <p class="label reveal">02. <span>// как работаю</span></p>
      <h2 class="reveal">От задачи до запуска</h2>
      <div class="steps">
{steps}
      </div>
      <div class="promise reveal">
        <span><b>✓</b> цена фиксируется до начала</span>
        <span><b>✓</b> оплата через безопасную сделку или частями</span>
        <span><b>✓</b> код и инструкция остаются у вас</span>
        <span><b>✓</b> 14 дней бесплатных правок</span>
      </div>
    </div>
  </section>

  <section id="services">
    <div class="wrap">
      <p class="label reveal">03. <span>// услуги</span></p>
      <h2 class="reveal">Чем могу помочь</h2>
      <div class="services">
{chr(10).join(pk)}
      </div>
      <p class="note reveal">// цены — ориентир для типовых задач; точную назову после обсуждения</p>
    </div>
  </section>

  <section id="faq" style="padding-top:0">
    <div class="wrap">
      <p class="label reveal">?? <span>// частые вопросы</span></p>
      <h2 class="reveal">Вопросы и ответы</h2>
      <div class="faq">
{faq}
      </div>
    </div>
  </section>

{contact("")}</main>

""" + scripts("")
    (ROOT / "index.html").write_text(html, encoding="utf-8")


def build_case(i, c):
    nxt = CASES[(i + 1) % len(CASES)]
    acts = "\n".join(f'        <a class="{cls} magnetic" {attrs}><span>{t}</span></a>' for t, attrs, cls in c["actions"])
    acts += '\n        <a class="btn magnetic" data-telegram href="#"><span>Хочу такой же</span></a>'
    meta = "".join(f"<div>{k}<b>{escape(v)}</b></div>" for k, v in c["meta"])
    feats = "".join(f"<div><b>{escape(t)}</b><span>{escape(d)}</span></div>" for t, d in c["features"])
    chips = "".join(f"<span>{escape(x)}</span>" for x in c["chips"])
    nums = "".join(f"<div><b>{escape(a)}</b><span>{escape(b)}</span></div>" for a, b in c["nums"])
    title_html = "".join(f'<span class="ln"><span>{escape(t)}</span></span>' for t in c["title"])
    full = " ".join(c["title"])
    html = head(f"{full} — кейс | {NAME}", c["lead"], "../") + header("../", False) + f"""
<main id="top">
  <section class="case-hero">
    <div class="wrap">
      <a class="back" href="../index.html#works" data-curtain="Все работы">← все работы</a>
      <p class="label">Кейс 0{i + 1} / 0{len(CASES)} &nbsp;<span>// {escape(c['kind'].lower())}</span></p>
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
      <div class="frame"><img src="../assets/video/{c['slug']}-poster.webp" data-anim="../assets/video/{c['slug']}.webp" alt="{escape(c['card'])} — запись работы" width="960" height="660"></div>
      <figcaption class="fiction">* {escape(c['fiction'])}</figcaption>
    </figure>

    <div class="case-body" style="margin-top:40px">
      <div class="case-row reveal"><h2><small>01 /</small>Задача</h2><div><p>{escape(c['task'])}</p></div></div>
      <div class="case-row reveal"><h2><small>02 /</small>Решение</h2><div class="feat">{feats}</div></div>
      <div class="case-row reveal"><h2><small>03 /</small>Как устроено</h2><div><p>{escape(c['tech'])}</p><div class="chips">{chips}</div></div></div>
      <div class="case-row reveal"><h2><small>04 /</small>В цифрах</h2><div class="nums">{nums}</div></div>
      <div class="case-row reveal"><h2><small>05 /</small>Скриншот</h2><figure class="shot"><img src="../assets/{c['slug']}.webp" alt="{escape(c['card'])} — общий вид" loading="lazy"></figure></div>
    </div>
  </div>

  <a class="next-case" href="{nxt['slug']}.html" data-curtain="{escape(nxt['card'])}">
    <small>следующий проект</small>
    <strong>{escape(nxt['card'])}</strong>
    <span class="arrow" aria-hidden="true">→</span>
  </a>

{contact("../")}</main>

""" + scripts("../")
    (ROOT / "work" / f"{c['slug']}.html").write_text(html, encoding="utf-8")


(ROOT / "work").mkdir(exist_ok=True)
build_index()
for i, c in enumerate(CASES):
    build_case(i, c)
print("ok:", "index.html +", len(CASES), "кейсов")
