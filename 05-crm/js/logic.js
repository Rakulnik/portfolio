/*
 * logic.js — чистая бизнес-логика CRM «Заявки».
 * Никакой работы с DOM и localStorage: только функции над данными.
 * Работает в браузере (глобальный объект CRMLogic) и в Node (module.exports) —
 * это позволяет покрыть расчёты тестами без браузера.
 */
(function (root) {
  'use strict';

  var DAY = 24 * 60 * 60 * 1000;

  var STATUSES = [
    { key: 'new',         label: 'Новая' },
    { key: 'in_progress', label: 'В работе' },
    { key: 'measure',     label: 'Замер' },
    { key: 'contract',    label: 'Договор' },
    { key: 'done',        label: 'Выполнена' },
    { key: 'lost',        label: 'Отказ' }
  ];

  var SOURCES = [
    { key: 'landing',  label: 'Сайт' },
    { key: 'telegram', label: 'Telegram' },
    { key: 'avito',    label: 'Авито' },
    { key: 'phone',    label: 'Звонок' },
    { key: 'referral', label: 'Рекомендация' }
  ];

  var MANAGERS = ['Анна Ковалёва', 'Дмитрий Соколов', 'Ольга Миронова'];

  var PERIODS = [
    { key: 'all', label: 'За всё время' },
    { key: 'today', label: 'Сегодня' },
    { key: '7', label: '7 дней' },
    { key: '30', label: '30 дней' },
    { key: '90', label: '90 дней' }
  ];

  var STATUS_ORDER = {};
  STATUSES.forEach(function (s, i) { STATUS_ORDER[s.key] = i; });

  function labelOf(list, key) {
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i].label;
    return key || '—';
  }
  function statusLabel(key) { return labelOf(STATUSES, key); }
  function sourceLabel(key) { return labelOf(SOURCES, key); }
  function isStatus(key) { return Object.prototype.hasOwnProperty.call(STATUS_ORDER, key); }
  function isSource(key) { return SOURCES.some(function (s) { return s.key === key; }); }

  /* ---------- Даты ---------- */

  function toTime(v) {
    if (v instanceof Date) return v.getTime();
    if (typeof v === 'number') return v;
    var t = Date.parse(v);
    return isNaN(t) ? 0 : t;
  }

  function startOfDay(v) {
    var d = new Date(toTime(v));
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /** Локальный ключ дня YYYY-MM-DD (не UTC — день считается по часам пользователя). */
  function dayKey(v) {
    var d = new Date(toTime(v));
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function formatDate(v) {
    var d = new Date(toTime(v));
    return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear();
  }

  function formatDateTime(v) {
    var d = new Date(toTime(v));
    return formatDate(d) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  var MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  function formatDayShort(v) {
    var d = new Date(toTime(v));
    return d.getDate() + ' ' + MONTHS_SHORT[d.getMonth()];
  }

  /** Русские формы множественного числа: plural(5, ['заявка','заявки','заявок']). */
  function plural(n, forms) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5) return forms[1];
    if (b === 1) return forms[0];
    return forms[2];
  }

  function relativeTime(v, now) {
    var diff = toTime(now) - toTime(v);
    if (diff < 60 * 1000) return 'только что';
    var min = Math.floor(diff / 60000);
    if (min < 60) return min + ' ' + plural(min, ['минуту', 'минуты', 'минут']) + ' назад';
    var h = Math.floor(min / 60);
    if (h < 24) return h + ' ' + plural(h, ['час', 'часа', 'часов']) + ' назад';
    var d = Math.floor(h / 24);
    if (d < 31) return d + ' ' + plural(d, ['день', 'дня', 'дней']) + ' назад';
    return formatDate(v);
  }

  /* ---------- Деньги ---------- */

  /** 125000 -> "125 000 ₽" (неразрывные пробелы, одинаково в браузере и Node). */
  function formatMoney(n) {
    var v = Math.round(Number(n) || 0);
    var s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return (v < 0 ? '−' : '') + s + ' ₽';
  }

  /** Короткая форма для осей и KPI: 1 250 000 -> "1,25 млн ₽", 85 000 -> "85 тыс ₽". */
  function formatMoneyShort(n) {
    var v = Number(n) || 0;
    if (Math.abs(v) >= 1e6) return (Math.round(v / 1e4) / 100).toString().replace('.', ',') + ' млн ₽';
    if (Math.abs(v) >= 1e3) return Math.round(v / 1e3) + ' тыс ₽';
    return formatMoney(v);
  }

  /* ---------- Телефон ---------- */

  function digitsOnly(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }

  /** Нормализует к 11 цифрам, начиная с 7 (8xxx -> 7xxx, 10 цифр -> 7 + цифры). */
  function normalizePhoneDigits(s) {
    var d = digitsOnly(s);
    if (d.length === 11 && d[0] === '8') d = '7' + d.slice(1);
    if (d.length === 10) d = '7' + d;
    return d;
  }

  function isValidPhone(s) {
    return /^7\d{10}$/.test(normalizePhoneDigits(s));
  }

  /** Маска ввода: по мере набора превращает цифры в "+7 (9xx) xxx-xx-xx". */
  function formatPhoneInput(raw) {
    var d = digitsOnly(raw);
    if (!d) return '';
    // Вставка полного номера в поле, где маска уже поставила «+7»: 7 + 8916… / 7 + 7916…
    if (d.length > 11 && d[0] === '7' && (d[1] === '8' || d[1] === '7')) d = d.slice(1);
    if (d[0] === '8' || d[0] === '7') d = d.slice(1);
    d = d.slice(0, 10);
    var out = '+7';
    if (d.length > 0) out += ' (' + d.slice(0, 3);
    if (d.length >= 3) out += ')';
    if (d.length > 3) out += ' ' + d.slice(3, 6);
    if (d.length > 6) out += '-' + d.slice(6, 8);
    if (d.length > 8) out += '-' + d.slice(8, 10);
    return out;
  }

  function formatPhone(s) {
    var d = normalizePhoneDigits(s);
    if (!/^7\d{10}$/.test(d)) return String(s || '');
    return formatPhoneInput(d);
  }

  /* ---------- Фильтрация и сортировка ---------- */

  function matchesQuery(lead, query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return true;
    var hay = [lead.name, lead.comment, lead.calc, lead.manager].join(' ').toLowerCase();
    if (hay.indexOf(q) !== -1) return true;
    var qd = digitsOnly(q);
    // Поиск по телефону: от 3 цифр, без учёта формата (+7, 8, скобки, дефисы)
    if (qd.length >= 3 && /^[\d\s()+\-]+$/.test(q)) {
      var pd = digitsOnly(lead.phone);
      if (pd.indexOf(qd) !== -1) return true;
      if (qd[0] === '8' && pd.indexOf('7' + qd.slice(1)) !== -1) return true;
    }
    return false;
  }

  function inPeriod(lead, period, now) {
    if (!period || period === 'all') return true;
    var t = toTime(lead.createdAt), n = toTime(now);
    if (period === 'today') return t >= startOfDay(n).getTime() && t <= n + 60000;
    var days = parseInt(period, 10);
    if (!days) return true;
    return t > n - days * DAY && t <= n + 60000;
  }

  /**
   * filters: { status, source, period, query } — пустое значение или 'all' = без фильтра.
   */
  function filterLeads(leads, filters, now) {
    var f = filters || {};
    var n = now == null ? Date.now() : now;
    return (leads || []).filter(function (l) {
      if (f.status && f.status !== 'all' && l.status !== f.status) return false;
      if (f.source && f.source !== 'all' && l.source !== f.source) return false;
      if (!inPeriod(l, f.period, n)) return false;
      return matchesQuery(l, f.query);
    });
  }

  var SORTERS = {
    name: function (l) { return String(l.name || '').toLowerCase(); },
    phone: function (l) { return digitsOnly(l.phone); },
    source: function (l) { return sourceLabel(l.source).toLowerCase(); },
    status: function (l) { return STATUS_ORDER[l.status] == null ? 99 : STATUS_ORDER[l.status]; },
    total: function (l) { return Number(l.total) || 0; },
    manager: function (l) { return String(l.manager || '').toLowerCase(); },
    createdAt: function (l) { return toTime(l.createdAt); }
  };

  /** Стабильная сортировка, возвращает новый массив. */
  function sortLeads(leads, key, dir) {
    var get = SORTERS[key] || SORTERS.createdAt;
    var mul = dir === 'asc' ? 1 : -1;
    return (leads || [])
      .map(function (l, i) { return { l: l, i: i, v: get(l) }; })
      .sort(function (a, b) {
        var c;
        if (typeof a.v === 'string') c = a.v.localeCompare(b.v, 'ru');
        else c = a.v < b.v ? -1 : a.v > b.v ? 1 : 0;
        return c !== 0 ? c * mul : a.i - b.i;
      })
      .map(function (x) { return x.l; });
  }

  /* ---------- Аналитика ---------- */

  function isWon(l) { return l.status === 'contract' || l.status === 'done'; }

  /**
   * KPI дашборда.
   * - last7 / prev7: заявки за последние 7 дней и за 7 дней до них; delta и deltaPct.
   * - conversion: доля заявок, дошедших до договора (статусы «Договор» и «Выполнена»),
   *   от общего числа заявок, в процентах с одним знаком после запятой.
   * - contractsSum30: сумма договоров (contract + done) по заявкам за последние 30 дней.
   * - avgCheck: средний чек по всем договорам.
   */
  function computeKpis(leads, now) {
    var n = now == null ? Date.now() : toTime(now);
    var list = leads || [];
    var last7 = 0, prev7 = 0, won = 0, wonSumAll = 0, sum30 = 0, won30 = 0;
    list.forEach(function (l) {
      var t = toTime(l.createdAt);
      var age = n - t;
      if (age >= 0 && age < 7 * DAY) last7++;
      else if (age >= 7 * DAY && age < 14 * DAY) prev7++;
      if (isWon(l)) {
        won++;
        wonSumAll += Number(l.total) || 0;
        if (age >= 0 && age < 30 * DAY) { sum30 += Number(l.total) || 0; won30++; }
      }
    });
    return {
      total: list.length,
      last7: last7,
      prev7: prev7,
      delta: last7 - prev7,
      deltaPct: prev7 ? Math.round((last7 - prev7) / prev7 * 100) : null,
      won: won,
      conversion: list.length ? Math.round(won / list.length * 1000) / 10 : 0,
      contractsSum30: sum30,
      contracts30: won30,
      avgCheck: won ? Math.round(wonSumAll / won) : 0
    };
  }

  /** Количество заявок по дням за последние `days` дней, включая сегодня. */
  function dailyCounts(leads, days, now) {
    var n = now == null ? Date.now() : toTime(now);
    var today = startOfDay(n);
    var buckets = [], index = {};
    for (var i = days - 1; i >= 0; i--) {
      var d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      var k = dayKey(d);
      index[k] = buckets.length;
      buckets.push({ date: k, time: d.getTime(), label: formatDayShort(d), count: 0, sum: 0 });
    }
    (leads || []).forEach(function (l) {
      var k = dayKey(l.createdAt);
      if (index[k] != null) {
        buckets[index[k]].count++;
        buckets[index[k]].sum += Number(l.total) || 0;
      }
    });
    return buckets;
  }

  function countBySource(leads) {
    var map = {};
    SOURCES.forEach(function (s) { map[s.key] = { key: s.key, label: s.label, count: 0, won: 0 }; });
    (leads || []).forEach(function (l) {
      if (!map[l.source]) map[l.source] = { key: l.source, label: sourceLabel(l.source), count: 0, won: 0 };
      map[l.source].count++;
      if (isWon(l)) map[l.source].won++;
    });
    return Object.keys(map).map(function (k) { return map[k]; });
  }

  /** Группировка для канбана: { status: { count, sum, items } } */
  function groupByStatus(leads) {
    var out = {};
    STATUSES.forEach(function (s) { out[s.key] = { count: 0, sum: 0, items: [] }; });
    (leads || []).forEach(function (l) {
      var g = out[l.status];
      if (!g) return;
      g.count++;
      g.sum += Number(l.total) || 0;
      g.items.push(l);
    });
    return out;
  }

  /** Новые заявки старше 24 часов — по ним никто не отработал. Самые старые сверху. */
  function needsAttention(leads, now) {
    var n = now == null ? Date.now() : toTime(now);
    return (leads || [])
      .filter(function (l) { return l.status === 'new' && n - toTime(l.createdAt) > DAY; })
      .sort(function (a, b) { return toTime(a.createdAt) - toTime(b.createdAt); });
  }

  /* ---------- CSV ---------- */

  var CSV_COLUMNS = [
    { title: 'ID', get: function (l) { return l.id; } },
    { title: 'Дата', get: function (l) { return formatDateTime(l.createdAt); } },
    { title: 'Имя', get: function (l) { return l.name; } },
    { title: 'Телефон', get: function (l) { return l.phone; } },
    { title: 'Источник', get: function (l) { return sourceLabel(l.source); } },
    { title: 'Статус', get: function (l) { return statusLabel(l.status); } },
    { title: 'Сумма, ₽', get: function (l) { return Math.round(Number(l.total) || 0); } },
    { title: 'Менеджер', get: function (l) { return l.manager || ''; } },
    { title: 'Расчёт', get: function (l) { return l.calc || ''; } },
    { title: 'Комментарий', get: function (l) { return l.comment || ''; } }
  ];

  /**
   * Экранирование ячейки CSV.
   * - Защита от CSV-инъекций: значения, начинающиеся с = + - @, Excel воспринимает как формулу.
   *   Телефон "+7 (9xx) ..." оставляем читаемым, добавив в начало табуляцию (Excel её не показывает),
   *   прочее экранируем апострофом.
   * - Поля с ; " и переводами строк заключаются в кавычки, кавычки удваиваются.
   */
  function csvCell(value) {
    if (value == null) return '';
    if (typeof value === 'number') return String(value);
    var s = String(value);
    if (/^[=+\-@\t\r]/.test(s)) {
      s = /^\+?\d[\d\s()\-]*$/.test(s) ? '\t' + s : "'" + s;
    }
    if (/[;"\r\n\t]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  /** CSV для Excel: UTF-8 с BOM, разделитель ";", строки через CRLF. */
  function buildCsv(leads) {
    var rows = [CSV_COLUMNS.map(function (c) { return csvCell(c.title); }).join(';')];
    (leads || []).forEach(function (l) {
      rows.push(CSV_COLUMNS.map(function (c) { return csvCell(c.get(l)); }).join(';'));
    });
    return '﻿' + rows.join('\r\n') + '\r\n';
  }

  /* ---------- Импорт заявок с лендинга ---------- */

  /** Приводит запись с лендинга к модели CRM. Возвращает null, если запись непригодна. */
  function normalizeIncoming(item, now) {
    if (!item || typeof item !== 'object') return null;
    var name = String(item.name || '').trim();
    var phone = String(item.phone || '').trim();
    if (!name && !phone) return null;
    var created = toTime(item.createdAt) || toTime(now == null ? Date.now() : now);
    var createdIso = new Date(created).toISOString();
    return {
      id: String(item.id != null && item.id !== '' ? item.id : 'web-' + created + '-' + digitsOnly(phone).slice(-4)),
      name: name || 'Без имени',
      phone: isValidPhone(phone) ? formatPhone(phone) : phone,
      source: isSource(item.source) ? item.source : 'landing',
      comment: String(item.comment || ''),
      calc: String(item.calc || ''),
      total: Math.max(0, Math.round(Number(item.total) || 0)),
      createdAt: createdIso,
      status: isStatus(item.status) ? item.status : 'new',
      manager: String(item.manager || ''),
      history: Array.isArray(item.history) && item.history.length
        ? item.history.slice()
        : [{ at: createdIso, text: 'Заявка получена с сайта' }]
    };
  }

  /**
   * Добавляет заявки с лендинга без дублей.
   * Дубль = совпадает id с существующей заявкой, id уже импортировался раньше (knownIds —
   * чтобы удалённая в CRM заявка не «воскресала»), или совпадают телефон и время создания.
   * Возвращает { leads: новый массив, added: [добавленные], knownIds: обновлённый список }.
   */
  function mergeImported(existing, incoming, knownIds, now) {
    var leads = (existing || []).slice();
    var known = {};
    (knownIds || []).forEach(function (id) { known[String(id)] = true; });
    var byId = {}, bySig = {};
    function sig(l) { return normalizePhoneDigits(l.phone) + '|' + toTime(l.createdAt); }
    leads.forEach(function (l) { byId[String(l.id)] = true; bySig[sig(l)] = true; });

    var added = [];
    (Array.isArray(incoming) ? incoming : []).forEach(function (raw) {
      var l = normalizeIncoming(raw, now);
      if (!l) return;
      if (byId[l.id] || known[l.id] || bySig[sig(l)]) { known[l.id] = true; return; }
      byId[l.id] = true; bySig[sig(l)] = true; known[l.id] = true;
      leads.push(l);
      added.push(l);
    });
    return { leads: leads, added: added, knownIds: Object.keys(known) };
  }

  /* ---------- Валидация ---------- */

  function validateLead(data) {
    var errors = {};
    var name = String(data.name || '').trim();
    if (name.length < 2) errors.name = 'Укажите имя (минимум 2 символа)';
    else if (name.length > 60) errors.name = 'Слишком длинное имя';
    if (!String(data.phone || '').trim()) errors.phone = 'Укажите телефон';
    else if (!isValidPhone(data.phone)) errors.phone = 'Телефон в формате +7 (9xx) xxx-xx-xx';
    if (!isSource(data.source)) errors.source = 'Выберите источник';
    if (data.status != null && !isStatus(data.status)) errors.status = 'Неизвестный статус';
    var t = data.total;
    if (t !== '' && t != null) {
      var num = Number(String(t).replace(/\s/g, '').replace(',', '.'));
      if (isNaN(num) || num < 0) errors.total = 'Сумма должна быть положительным числом';
      else if (num > 10000000) errors.total = 'Проверьте сумму — больше 10 млн ₽';
    }
    return errors;
  }

  function parseAmount(v) {
    var num = Number(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.'));
    return isNaN(num) || num < 0 ? 0 : Math.round(num);
  }

  /* ---------- Демо-данные ---------- */

  /** Детерминированный ГПСЧ, чтобы демо-набор был одинаковым при каждом сбросе. */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  var FIRST_NAMES = ['Алексей', 'Мария', 'Сергей', 'Екатерина', 'Андрей', 'Наталья', 'Игорь', 'Ольга',
    'Павел', 'Татьяна', 'Михаил', 'Елена', 'Виктор', 'Ирина', 'Николай', 'Светлана', 'Денис',
    'Юлия', 'Роман', 'Анастасия', 'Артём', 'Людмила', 'Константин', 'Галина', 'Евгений', 'Вера'];
  var LAST_INITIALS = 'АБВГДЕЖЗИКЛМНОПРСТУФХЧШЯ'.split('');

  var GLAZING = [
    { text: 'холодное остекление, алюминий', base: 9000 },
    { text: 'тёплое остекление, ПВХ', base: 16000 },
    { text: 'панорамное остекление', base: 24000 }
  ];
  var EXTRAS = ['вынос по подоконнику', 'обшивка вагонкой', 'утепление пола', 'шкаф на балкон',
    'москитные сетки', 'крыша над балконом', 'отделка панелями ПВХ', 'электрика и свет'];
  var COMMENTS = ['Перезвонить после 18:00', 'Хочет замер в выходные', 'Сравнивает с конкурентами',
    'Нужна рассрочка', 'Дом П-44, 9 этаж', 'Интересует только тёплое остекление', 'Старая рама деревянная, нужен демонтаж',
    'Просит скидку при заказе под ключ', '', '', 'Писал в мессенджер, удобнее переписка', 'Сталинка, балкон с кованым ограждением'];

  function pick(rand, arr) { return arr[Math.floor(rand() * arr.length)]; }

  /**
   * Генерирует ~count демо-заявок за последние `spanDays` дней.
   * Статусы зависят от «возраста» заявки: свежие чаще новые/в работе, старые — договор/выполнена/отказ.
   */
  function generateSeed(now, count, spanDays, seed) {
    var n = now == null ? Date.now() : toTime(now);
    count = count || 40;
    spanDays = spanDays || 45;
    var rand = mulberry32(seed || 203);
    var leads = [];
    var sourceWeights = [['landing', 0.32], ['avito', 0.24], ['telegram', 0.16], ['phone', 0.16], ['referral', 0.12]];

    function weightedSource() {
      var r = rand(), acc = 0;
      for (var i = 0; i < sourceWeights.length; i++) { acc += sourceWeights[i][1]; if (r < acc) return sourceWeights[i][0]; }
      return 'landing';
    }

    for (var i = 0; i < count; i++) {
      // Заявки распределены по всему периоду с лёгким ростом к сегодняшнему дню
      var ageDays = 3.5 + (spanDays - 3.5) * Math.pow(rand(), 1.15);
      if (i < 2) ageDays = 0.05 + rand() * 0.5;           // пара совсем свежих
      else if (i < 5) ageDays = 1.2 + rand() * 2.2;       // «Новые» старше суток — для блока «Требуют внимания»
      var created = new Date(n - ageDays * DAY);
      // Время — в рабочие часы 9–21 (кроме первых пяти: их «возраст» задан точно)
      var hh = 9 + Math.floor(rand() * 12), mm = Math.floor(rand() * 60);
      if (i >= 5) created.setHours(hh, mm, 0, 0);
      if (created.getTime() > n) created = new Date(n - (5 + rand() * 50) * 60000);
      var age = (n - created.getTime()) / DAY;

      var status;
      if (i < 5) status = 'new';
      else {
        var r = rand();
        if (age < 2) status = r < 0.6 ? 'new' : 'in_progress';
        else if (age < 7) status = r < 0.15 ? 'new' : r < 0.55 ? 'in_progress' : r < 0.85 ? 'measure' : 'lost';
        else if (age < 20) status = r < 0.25 ? 'in_progress' : r < 0.45 ? 'measure' : r < 0.75 ? 'contract' : 'lost';
        else status = r < 0.1 ? 'measure' : r < 0.28 ? 'contract' : r < 0.58 ? 'done' : 'lost';
      }

      var glazing = pick(rand, GLAZING);
      var length = Math.round((2.4 + rand() * 4.2) * 10) / 10;
      var extras = [];
      var extraCount = Math.floor(rand() * 4);
      for (var e = 0; e < extraCount; e++) {
        var ex = pick(rand, EXTRAS);
        if (extras.indexOf(ex) === -1) extras.push(ex);
      }
      var kind = length > 4.5 ? 'Лоджия' : 'Балкон';
      var total = glazing.base * length + extras.length * (8000 + rand() * 22000);
      total = Math.min(250000, Math.max(15000, Math.round(total / 500) * 500));
      var calc = kind + ' ' + String(length).replace('.', ',') + ' м — ' + glazing.text +
        (extras.length ? ', ' + extras.join(', ') : '');

      var source = weightedSource();
      var phone = '+7 (9' + pad2(Math.floor(rand() * 100)) + ') 000-' + pad2(Math.floor(rand() * 100)) + '-' + pad2(Math.floor(rand() * 100));
      var manager = status === 'new' ? '' : pick(rand, MANAGERS);
      var createdIso = created.toISOString();

      var history = [{ at: createdIso, text: 'Заявка создана · источник: ' + sourceLabel(source) }];
      var path = ['in_progress', 'measure', 'contract', 'done'];
      var target = status === 'lost' ? path[Math.floor(rand() * 2)] : status;
      var stepAt = created.getTime();
      var span = n - stepAt;
      if (status !== 'new') {
        history.push({ at: new Date(stepAt + span * 0.08).toISOString(), text: 'Назначен менеджер: ' + manager });
        for (var p = 0; p < path.length; p++) {
          stepAt = stepAt + span * (0.12 + rand() * 0.12);
          history.push({ at: new Date(Math.min(stepAt, n - 60000)).toISOString(), text: 'Статус: ' + statusLabel(path[p]) });
          if (path[p] === target) break;
        }
        if (status === 'lost') {
          history.push({ at: new Date(Math.min(stepAt + span * 0.1, n - 60000)).toISOString(),
            text: 'Статус: Отказ · ' + pick(rand, ['дорого', 'выбрал другую компанию', 'отложил до весны', 'не выходит на связь']) });
        }
      }

      leads.push({
        id: 'L-' + String(1001 + i),
        name: pick(rand, FIRST_NAMES) + ' ' + pick(rand, LAST_INITIALS) + '.',
        phone: phone,
        source: source,
        comment: pick(rand, COMMENTS),
        calc: calc,
        total: total,
        createdAt: createdIso,
        status: status,
        manager: manager,
        history: history
      });
    }
    return leads.sort(function (a, b) { return toTime(b.createdAt) - toTime(a.createdAt); });
  }

  var api = {
    DAY: DAY,
    STATUSES: STATUSES,
    SOURCES: SOURCES,
    MANAGERS: MANAGERS,
    PERIODS: PERIODS,
    statusLabel: statusLabel,
    sourceLabel: sourceLabel,
    isStatus: isStatus,
    isSource: isSource,
    toTime: toTime,
    startOfDay: startOfDay,
    dayKey: dayKey,
    formatDate: formatDate,
    formatDateTime: formatDateTime,
    formatDayShort: formatDayShort,
    plural: plural,
    relativeTime: relativeTime,
    formatMoney: formatMoney,
    formatMoneyShort: formatMoneyShort,
    digitsOnly: digitsOnly,
    normalizePhoneDigits: normalizePhoneDigits,
    isValidPhone: isValidPhone,
    formatPhoneInput: formatPhoneInput,
    formatPhone: formatPhone,
    matchesQuery: matchesQuery,
    filterLeads: filterLeads,
    sortLeads: sortLeads,
    computeKpis: computeKpis,
    dailyCounts: dailyCounts,
    countBySource: countBySource,
    groupByStatus: groupByStatus,
    needsAttention: needsAttention,
    csvCell: csvCell,
    buildCsv: buildCsv,
    normalizeIncoming: normalizeIncoming,
    mergeImported: mergeImported,
    validateLead: validateLead,
    parseAmount: parseAmount,
    generateSeed: generateSeed
  };

  root.CRMLogic = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
