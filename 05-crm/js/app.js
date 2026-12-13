/*
 * app.js — интерфейс CRM: роутинг по вкладкам, отрисовка видов, события.
 * Данные — через CRMStore, расчёты — через CRMLogic, графики — CRMCharts.
 */
(function () {
  'use strict';

  var L = window.CRMLogic;
  var S = window.CRMStore;
  var C = window.CRMCharts;

  var PAGE_SIZE = 20;
  var VIEW_TITLES = { dashboard: 'Дашборд', leads: 'Заявки', funnel: 'Воронка' };

  var state = {
    view: 'dashboard',
    filters: { status: 'all', source: 'all', period: 'all', query: '' },
    sort: { key: 'createdAt', dir: 'desc' },
    limit: PAGE_SIZE,
    selected: {},
    drawerId: null,
    drawerReturnFocus: null,
    modalReturnFocus: null
  };

  /* ---------- Утилиты ---------- */

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function icon(name, cls) {
    return '<svg class="icon ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }

  function badge(status) {
    return '<span class="badge badge-' + esc(status) + '"><span class="badge-dot" aria-hidden="true"></span>' + esc(L.statusLabel(status)) + '</span>';
  }

  function sourceChip(source) {
    return '<span class="chip chip-' + esc(source) + '">' + esc(L.sourceLabel(source)) + '</span>';
  }

  function initials(name) {
    var p = String(name || '').trim().split(/\s+/);
    return ((p[0] || '')[0] || '') + ((p[1] || '')[0] || '');
  }

  function avatar(name) {
    if (!name) return '<span class="avatar avatar-empty" title="Не назначен" aria-label="Не назначен">—</span>';
    return '<span class="avatar" title="' + esc(name) + '" aria-hidden="true">' + esc(initials(name)) + '</span>';
  }

  function optionsHtml(list, selected, allLabel) {
    var html = allLabel ? '<option value="all">' + esc(allLabel) + '</option>' : '';
    return html + list.map(function (o) {
      return '<option value="' + esc(o.key) + '"' + (o.key === selected ? ' selected' : '') + '>' + esc(o.label) + '</option>';
    }).join('');
  }

  function managerOptions(selected) {
    return '<option value="">Не назначен</option>' + L.MANAGERS.map(function (m) {
      return '<option value="' + esc(m) + '"' + (m === selected ? ' selected' : '') + '>' + esc(m) + '</option>';
    }).join('');
  }

  function debounce(fn, ms) {
    var t;
    return function () {
      var args = arguments, ctx = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(ctx, args); }, ms);
    };
  }

  function groupDigits(v) {
    return L.digitsOnly(v).replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  /* ---------- Тосты ---------- */

  function toast(message, type) {
    var box = $('toasts');
    var el = document.createElement('div');
    el.className = 'toast toast-' + (type || 'info');
    el.setAttribute('role', 'status');
    el.innerHTML = icon(type === 'warn' ? 'alert' : 'check') + '<span>' + esc(message) + '</span>';
    box.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('is-in'); });
    setTimeout(function () {
      el.classList.remove('is-in');
      setTimeout(function () { el.remove(); }, 250);
    }, 3600);
  }

  /* ---------- Фокус в диалогах ---------- */

  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function trapFocus(container, e) {
    var items = Array.prototype.filter.call(container.querySelectorAll(FOCUSABLE), function (el) {
      return el.offsetParent !== null;
    });
    if (!items.length) return;
    var first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === container)) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  }

  function setBackgroundInert(on) {
    var app = document.querySelector('.app');
    if (on) app.setAttribute('inert', ''); else app.removeAttribute('inert');
  }

  /* ---------- Роутинг ---------- */

  function viewFromHash() {
    var h = (location.hash || '').replace('#', '');
    return VIEW_TITLES[h] ? h : 'dashboard';
  }

  function setView(view) {
    state.view = view;
    Object.keys(VIEW_TITLES).forEach(function (v) {
      $('view-' + v).hidden = v !== view;
    });
    Array.prototype.forEach.call(document.querySelectorAll('.nav-link'), function (a) {
      var active = a.getAttribute('data-view') === view;
      a.classList.toggle('is-active', active);
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    $('pageTitle').textContent = VIEW_TITLES[view];
    document.title = VIEW_TITLES[view] + ' — Заявки · ЛоджияЛаб (демо)';
    render();
  }

  /* ---------- Общая отрисовка ---------- */

  function render() {
    var leads = S.all();
    var newCount = leads.filter(function (l) { return l.status === 'new'; }).length;
    var nb = $('navNewCount');
    nb.hidden = !newCount;
    nb.textContent = newCount;
    nb.setAttribute('aria-label', newCount + ' ' + L.plural(newCount, ['новая', 'новые', 'новых']));

    if (state.view === 'dashboard') renderDashboard();
    else if (state.view === 'leads') renderLeads();
    else renderFunnel();
    if (state.drawerId) renderDrawer();
  }

  /* ---------- Дашборд ---------- */

  function renderDashboard() {
    var leads = S.all();
    var now = Date.now();
    var k = L.computeKpis(leads, now);

    var deltaCls = k.delta > 0 ? 'up' : k.delta < 0 ? 'down' : 'flat';
    // Стрелка показывает направление, число — модуль изменения (в % или штуках, если базы нет)
    var deltaText = k.deltaPct != null ? Math.abs(k.deltaPct) + '%' : String(Math.abs(k.delta));

    var cards = [
      {
        label: 'Заявок за 7 дней',
        value: String(k.last7),
        extra: '<span class="delta delta-' + deltaCls + '" title="Изменение к предыдущим 7 дням">' +
          (deltaCls === 'up' ? '↑ ' : deltaCls === 'down' ? '↓ ' : '') + deltaText + '</span>',
        sub: 'за предыдущие 7 дней: ' + k.prev7
      },
      {
        label: 'Конверсия в договор',
        value: String(k.conversion).replace('.', ',') + '%',
        sub: k.won + ' из ' + k.total + ' ' + L.plural(k.total, ['заявки', 'заявок', 'заявок'])
      },
      {
        label: 'Договоры за 30 дней',
        value: L.formatMoneyShort(k.contractsSum30),
        sub: k.contracts30 + ' ' + L.plural(k.contracts30, ['договор', 'договора', 'договоров'])
      },
      {
        label: 'Средний чек',
        value: L.formatMoney(k.avgCheck),
        sub: 'по заключённым договорам'
      }
    ];
    $('kpiGrid').innerHTML = cards.map(function (c) {
      return '<article class="card kpi"><p class="kpi-label">' + esc(c.label) + '</p>' +
        '<p class="kpi-value">' + esc(c.value) + (c.extra || '') + '</p>' +
        '<p class="kpi-sub">' + esc(c.sub) + '</p></article>';
    }).join('');

    var daily = L.dailyCounts(leads, 30, now);
    var sum = daily.reduce(function (a, d) { return a + d.count; }, 0);
    $('dailyTotal').textContent = sum + ' ' + L.plural(sum, ['заявка', 'заявки', 'заявок']);
    C.areaChart($('chartDaily'), daily, { ariaLabel: 'Количество заявок по дням за последние 30 дней' });

    var bySource = L.countBySource(leads).sort(function (a, b) { return b.count - a.count; });
    var total = leads.length || 1;
    C.barList($('chartSources'), bySource.map(function (s) {
      return {
        label: s.label,
        value: s.count,
        hint: Math.round(s.count / total * 100) + '% заявок · договоров: ' + s.won
      };
    }), { ariaLabel: 'Количество заявок по источникам' });

    var att = L.needsAttention(leads, now);
    $('attentionCount').textContent = att.length;
    $('attentionCount').className = 'pill ' + (att.length ? 'pill-warn' : 'pill-ok');
    if (!att.length) {
      $('attentionList').innerHTML = '<li class="empty empty-sm">' + icon('check', 'empty-icon') +
        '<p class="empty-title">Всё под контролем</p><p class="empty-text">Нет новых заявок, ожидающих ответа больше суток.</p></li>';
    } else {
      $('attentionList').innerHTML = att.slice(0, 6).map(function (l) {
        return '<li class="att-item">' +
          '<button type="button" class="att-main" data-open="' + esc(l.id) + '">' +
            '<span class="att-name">' + esc(l.name) + '</span>' +
            '<span class="att-meta">' + esc(l.phone) + ' · ' + esc(L.sourceLabel(l.source)) + '</span>' +
          '</button>' +
          '<span class="att-age">' + icon('alert') + esc(L.relativeTime(l.createdAt, now)) + '</span>' +
          '<button type="button" class="btn btn-secondary btn-xs" data-take="' + esc(l.id) + '">В работу</button>' +
        '</li>';
      }).join('') + (att.length > 6
        ? '<li class="att-more"><a href="#leads" data-attention-all>Ещё ' + (att.length - 6) + ' — открыть все новые</a></li>' : '');
    }
  }

  /* ---------- Таблица заявок ---------- */

  function currentFiltered() {
    var list = L.filterLeads(S.all(), state.filters, Date.now());
    return L.sortLeads(list, state.sort.key, state.sort.dir);
  }

  function filtersActive() {
    var f = state.filters;
    return f.status !== 'all' || f.source !== 'all' || f.period !== 'all' || !!f.query.trim();
  }

  function selectedIds() { return Object.keys(state.selected); }

  function renderLeads() {
    var now = Date.now();
    var rows = currentFiltered();
    // Выделение держим только в пределах текущей выборки
    var visibleIds = {};
    rows.forEach(function (l) { visibleIds[l.id] = true; });
    Object.keys(state.selected).forEach(function (id) { if (!visibleIds[id]) delete state.selected[id]; });

    var shown = rows.slice(0, state.limit);
    $('leadsBody').innerHTML = shown.map(function (l) {
      var checked = !!state.selected[l.id];
      return '<tr class="row' + (checked ? ' is-selected' : '') + '" data-id="' + esc(l.id) + '">' +
        '<td class="col-check" data-label="">' +
          '<input type="checkbox" class="checkbox row-check" ' + (checked ? 'checked ' : '') +
          'aria-label="Выбрать заявку ' + esc(l.name) + '" data-check="' + esc(l.id) + '"></td>' +
        '<td class="col-client" data-label="Клиент">' +
          '<button type="button" class="link-btn" data-open="' + esc(l.id) + '">' + esc(l.name) + '</button>' +
          '<span class="cell-sub">' + esc(l.phone) + '</span></td>' +
        '<td data-label="Источник">' + sourceChip(l.source) + '</td>' +
        '<td data-label="Статус">' + badge(l.status) + '</td>' +
        '<td class="num" data-label="Сумма">' + (l.total ? esc(L.formatMoney(l.total)) : '<span class="muted">—</span>') + '</td>' +
        '<td data-label="Менеджер"><span class="mgr">' + avatar(l.manager) + '<span class="mgr-name">' + esc(l.manager || 'Не назначен') + '</span></span></td>' +
        '<td data-label="Создана"><span class="nowrap">' + esc(L.formatDate(l.createdAt)) + '</span>' +
          '<span class="cell-sub">' + esc(L.relativeTime(l.createdAt, now)) + '</span></td>' +
      '</tr>';
    }).join('');

    var total = S.all().length;
    $('leadsEmpty').hidden = rows.length > 0;
    $('leadsTable').hidden = rows.length === 0;
    if (!total) {
      $('leadsEmpty').querySelector('.empty-title').textContent = 'Заявок пока нет';
      $('leadsEmpty').querySelector('.empty-text').textContent = 'Создайте первую заявку кнопкой «Новая заявка» или сбросьте демо-данные.';
    } else {
      $('leadsEmpty').querySelector('.empty-title').textContent = 'Ничего не найдено';
      $('leadsEmpty').querySelector('.empty-text').textContent = 'Попробуйте изменить фильтры или строку поиска.';
    }
    $('emptyReset').hidden = !filtersActive();

    $('leadsSummary').textContent = rows.length === total
      ? 'Всего: ' + total
      : 'Найдено: ' + rows.length + ' из ' + total;
    $('clearFilters').hidden = !filtersActive();

    var more = rows.length - shown.length;
    $('showMore').hidden = more <= 0;
    $('showMore').textContent = 'Показать ещё ' + Math.min(more, PAGE_SIZE) + ' из ' + more;

    // Сортировка: стрелки и aria-sort
    Array.prototype.forEach.call(document.querySelectorAll('#leadsTable th'), function (th) {
      var btn = th.querySelector('[data-sort]');
      if (!btn) return;
      var key = btn.getAttribute('data-sort');
      var active = key === state.sort.key;
      th.setAttribute('aria-sort', active ? (state.sort.dir === 'asc' ? 'ascending' : 'descending') : 'none');
      btn.classList.toggle('is-active', active);
      btn.classList.toggle('is-asc', active && state.sort.dir === 'asc');
      var use = btn.querySelector('use');
      if (use) use.setAttribute('href', '#i-' + (active ? (state.sort.dir === 'asc' ? 'sort-asc' : 'sort-desc') : 'sort'));
    });

    renderBulk(shown);
  }

  function renderBulk(shown) {
    var ids = selectedIds();
    $('bulkBar').hidden = !ids.length;
    $('bulkCount').textContent = 'Выбрано: ' + ids.length;
    var shownSelected = (shown || []).filter(function (l) { return state.selected[l.id]; }).length;
    var all = $('selectAll');
    all.checked = shown && shown.length > 0 && shownSelected === shown.length;
    all.indeterminate = shownSelected > 0 && shownSelected < (shown ? shown.length : 0);
  }

  function exportCsv() {
    var rows = currentFiltered();
    if (!rows.length) { toast('Нет заявок для экспорта', 'warn'); return; }
    var csv = L.buildCsv(rows);
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'zayavki-' + L.dayKey(Date.now()) + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('Выгружено в CSV: ' + rows.length + ' ' + L.plural(rows.length, ['заявка', 'заявки', 'заявок']), 'success');
  }

  /* ---------- Воронка (канбан) ---------- */

  function renderFunnel() {
    var list = L.filterLeads(S.all(), { query: state.filters.query }, Date.now());
    list = L.sortLeads(list, 'createdAt', 'desc');
    var groups = L.groupByStatus(list);
    var now = Date.now();
    $('kanban').innerHTML = L.STATUSES.map(function (s) {
      var g = groups[s.key];
      var cards = g.items.map(function (l) {
        return '<article class="kcard" draggable="true" data-id="' + esc(l.id) + '" aria-label="' + esc(l.name + ', ' + L.statusLabel(l.status)) + '">' +
          '<div class="kcard-top">' +
            '<button type="button" class="kcard-name" data-open="' + esc(l.id) + '">' + esc(l.name) + '</button>' +
            '<span class="kcard-sum">' + (l.total ? esc(L.formatMoneyShort(l.total)) : '—') + '</span>' +
          '</div>' +
          (l.calc ? '<p class="kcard-calc">' + esc(l.calc) + '</p>' : '') +
          '<div class="kcard-foot">' + sourceChip(l.source) +
            '<span class="kcard-age">' + esc(L.relativeTime(l.createdAt, now)) + '</span>' + avatar(l.manager) +
          '</div>' +
          '<label class="kcard-move"><span class="sr-only">Перенести заявку ' + esc(l.name) + ' в статус</span>' +
            '<select class="select select-xs" data-move="' + esc(l.id) + '">' + optionsHtml(L.STATUSES, l.status) + '</select></label>' +
        '</article>';
      }).join('');
      return '<section class="kcol kcol-' + s.key + '" data-status="' + s.key + '" aria-label="' + esc(s.label) + '">' +
        '<header class="kcol-head">' +
          '<span class="kcol-title"><span class="dot dot-' + s.key + '" aria-hidden="true"></span>' + esc(s.label) + '</span>' +
          '<span class="kcol-count">' + g.count + '</span>' +
          '<span class="kcol-sum">' + esc(L.formatMoneyShort(g.sum)) + '</span>' +
        '</header>' +
        '<div class="kcol-body" data-drop="' + s.key + '">' +
          (cards || '<p class="kcol-empty">Перетащите сюда карточку</p>') +
        '</div>' +
      '</section>';
    }).join('');
  }

  function changeStatus(id, status, silent) {
    var lead = S.get(id);
    if (!lead) return;
    if (S.setStatus(id, status)) {
      if (!silent) toast(lead.name + ': ' + L.statusLabel(status), 'success');
      render();
    }
  }

  /* ---------- Карточка заявки (drawer) ---------- */

  function openDrawer(id) {
    if (!S.get(id)) return;
    if (!state.drawerId) state.drawerReturnFocus = document.activeElement;
    state.drawerId = id;
    $('drawerBody').innerHTML = ''; // новая карточка открывается «с чистого листа»
    renderDrawer();
    var d = $('drawer'), o = $('drawerOverlay');
    d.hidden = false; o.hidden = false;
    setBackgroundInert(true);
    requestAnimationFrame(function () {
      d.classList.add('is-open'); o.classList.add('is-open');
      d.focus();
    });
  }

  function closeDrawer() {
    if (!state.drawerId) return;
    var closingId = state.drawerId;
    state.drawerId = null;
    var d = $('drawer'), o = $('drawerOverlay');
    d.classList.remove('is-open'); o.classList.remove('is-open');
    setBackgroundInert(false);
    setTimeout(function () { if (!state.drawerId) { d.hidden = true; o.hidden = true; } }, 220);
    var back = state.drawerReturnFocus;
    // Если строка/карточка была перерисована, ищем её новый элемент по id заявки
    if (!back || !document.body.contains(back)) {
      back = document.querySelector('[data-open="' + cssEscape(closingId) + '"]');
    }
    if (back && document.body.contains(back)) back.focus();
  }

  function cssEscape(v) {
    return window.CSS && CSS.escape ? CSS.escape(v) : String(v).replace(/["\\]/g, '\\$&');
  }

  function renderDrawer() {
    var l = S.get(state.drawerId);
    if (!l) { closeDrawer(); return; }
    // Запоминаем фокус и раскрытую форму, чтобы перерисовка не сбивала пользователя
    var active = document.activeElement;
    var focusId = active && $('drawerBody').contains(active) ? active.id : null;
    var editOpen = $('dEditWrap') ? $('dEditWrap').open : false;
    $('drawerKicker').textContent = l.id + ' · создана ' + L.formatDateTime(l.createdAt);
    $('drawerTitle').textContent = l.name;
    var now = Date.now();
    var history = (l.history || []).slice().reverse();
    var phoneDigits = L.normalizePhoneDigits(l.phone);

    $('drawerBody').innerHTML =
      '<div class="d-summary">' +
        badge(l.status) + sourceChip(l.source) +
        '<span class="d-total">' + (l.total ? esc(L.formatMoney(l.total)) : 'Сумма не указана') + '</span>' +
      '</div>' +
      '<a class="d-phone" href="tel:+' + esc(phoneDigits) + '">' + icon('phone') + esc(l.phone) + '</a>' +

      '<div class="d-row">' +
        '<div class="field"><label for="dStatus">Статус</label><select id="dStatus" class="select">' + optionsHtml(L.STATUSES, l.status) + '</select></div>' +
        '<div class="field"><label for="dManager">Менеджер</label><select id="dManager" class="select">' + managerOptions(l.manager) + '</select></div>' +
      '</div>' +

      '<details class="d-section" id="dEditWrap">' +
        '<summary>Редактировать данные</summary>' +
        '<form id="dForm" novalidate class="d-form">' +
          '<div class="field"><label for="dName">Имя</label><input id="dName" class="input" maxlength="60" value="' + esc(l.name) + '" aria-describedby="dNameError"><p class="field-error" id="dNameError"></p></div>' +
          '<div class="field"><label for="dPhone">Телефон</label><input id="dPhone" class="input" type="tel" inputmode="tel" value="' + esc(l.phone) + '" aria-describedby="dPhoneError"><p class="field-error" id="dPhoneError"></p></div>' +
          '<div class="d-row">' +
            '<div class="field"><label for="dSource">Источник</label><select id="dSource" class="select">' + optionsHtml(L.SOURCES, l.source) + '</select></div>' +
            '<div class="field"><label for="dTotal">Сумма, ₽</label><input id="dTotal" class="input" inputmode="numeric" value="' + esc(l.total ? groupDigits(l.total) : '') + '" aria-describedby="dTotalError"><p class="field-error" id="dTotalError"></p></div>' +
          '</div>' +
          '<div class="field"><label for="dCalc">Расчёт</label><input id="dCalc" class="input" value="' + esc(l.calc) + '"></div>' +
          '<div class="field"><label for="dComment">Комментарий клиента</label><textarea id="dComment" class="input textarea" rows="2">' + esc(l.comment) + '</textarea></div>' +
          '<div class="d-form-actions"><button type="submit" class="btn btn-primary btn-sm">Сохранить изменения</button></div>' +
        '</form>' +
      '</details>' +

      (l.calc ? '<div class="d-block"><h3 class="d-h">Расчёт</h3><p>' + esc(l.calc) + '</p></div>' : '') +
      (l.comment ? '<div class="d-block"><h3 class="d-h">Комментарий клиента</h3><p>' + esc(l.comment) + '</p></div>' : '') +

      '<div class="d-block">' +
        '<h3 class="d-h">История</h3>' +
        '<form class="note-form" id="dNoteForm">' +
          '<label class="sr-only" for="dNote">Комментарий менеджера</label>' +
          '<textarea id="dNote" class="input textarea" rows="2" placeholder="Добавить комментарий… (Ctrl+Enter — отправить)"></textarea>' +
          '<button type="submit" class="btn btn-secondary btn-sm">Добавить</button>' +
        '</form>' +
        (history.length
          ? '<ol class="timeline">' + history.map(function (h) {
              return '<li class="tl-item' + (h.kind === 'comment' ? ' tl-comment' : '') + '">' +
                '<span class="tl-dot" aria-hidden="true"></span>' +
                '<div><p class="tl-text">' + esc(h.text) + '</p>' +
                '<time class="tl-time" datetime="' + esc(h.at) + '" title="' + esc(L.formatDateTime(h.at)) + '">' +
                  esc(L.relativeTime(h.at, now)) + '</time></div></li>';
            }).join('') + '</ol>'
          : '<p class="muted">Событий пока нет.</p>') +
      '</div>' +

      '<div class="d-danger"><button type="button" class="btn btn-danger-ghost btn-sm" id="dDelete">' + icon('trash') + 'Удалить заявку</button></div>';

    attachPhoneMask($('dPhone'));
    attachAmountMask($('dTotal'));
    if (editOpen) $('dEditWrap').open = true;
    if (focusId && $(focusId)) $(focusId).focus();
    else if (active && $('drawerBody').contains(active) === false && document.activeElement === document.body) $('drawer').focus();
  }

  function bindDrawerEvents() {
    var body = $('drawerBody');

    body.addEventListener('change', function (e) {
      var id = state.drawerId;
      if (!id) return;
      if (e.target.id === 'dStatus') changeStatus(id, e.target.value);
      if (e.target.id === 'dManager') {
        var m = e.target.value;
        S.update(id, { manager: m }, m ? 'Назначен менеджер: ' + m : 'Менеджер снят');
        toast(m ? 'Назначен менеджер: ' + m : 'Менеджер снят', 'success');
        render();
      }
    });

    body.addEventListener('submit', function (e) {
      e.preventDefault();
      var id = state.drawerId;
      var lead = S.get(id);
      if (!lead) return;

      if (e.target.id === 'dNoteForm') {
        var text = $('dNote').value.trim();
        if (!text) { $('dNote').focus(); return; }
        S.addComment(id, text);
        toast('Комментарий добавлен', 'success');
        renderDrawer();
        $('dNote').focus();
        return;
      }

      if (e.target.id === 'dForm') {
        var data = {
          name: $('dName').value.trim(),
          phone: $('dPhone').value.trim(),
          source: $('dSource').value,
          total: $('dTotal').value,
          calc: $('dCalc').value.trim(),
          comment: $('dComment').value.trim()
        };
        var errors = L.validateLead(data);
        if (showErrors(errors, { name: 'dName', phone: 'dPhone', total: 'dTotal' })) return;
        data.total = L.parseAmount(data.total);
        data.phone = L.formatPhone(data.phone);
        var labels = { name: 'имя', phone: 'телефон', source: 'источник', total: 'сумма', calc: 'расчёт', comment: 'комментарий' };
        var changed = Object.keys(labels).filter(function (k) { return String(lead[k] == null ? '' : lead[k]) !== String(data[k]); });
        if (!changed.length) { toast('Изменений нет', 'info'); return; }
        var patch = {};
        changed.forEach(function (k) { patch[k] = data[k]; });
        S.update(id, patch, 'Изменено: ' + changed.map(function (k) { return labels[k]; }).join(', '));
        toast('Изменения сохранены', 'success');
        render();
      }
    });

    body.addEventListener('keydown', function (e) {
      if (e.target.id === 'dNote' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        $('dNoteForm').requestSubmit ? $('dNoteForm').requestSubmit() : $('dNoteForm').dispatchEvent(new Event('submit', { cancelable: true }));
      }
    });

    body.addEventListener('click', function (e) {
      if (e.target.closest('#dDelete')) {
        var lead = S.get(state.drawerId);
        if (!lead) return;
        confirmDialog({
          title: 'Удалить заявку?',
          text: 'Заявка «' + lead.name + '» и вся её история будут удалены без возможности восстановления.',
          ok: 'Удалить'
        }).then(function (yes) {
          if (!yes) return;
          var name = lead.name;
          S.remove(lead.id);
          delete state.selected[lead.id];
          closeDrawer();
          render();
          $('main').focus(); // элемент, с которого открывали карточку, удалён вместе с заявкой
          toast('Заявка «' + name + '» удалена', 'success');
        });
      }
    });

    $('drawerClose').addEventListener('click', closeDrawer);
    $('drawerOverlay').addEventListener('click', closeDrawer);
  }

  /* ---------- Поля ввода: маски и ошибки ---------- */

  function attachPhoneMask(input) {
    if (!input || input.dataset.masked) return;
    input.dataset.masked = '1';
    input.dataset.prev = L.digitsOnly(input.value);
    input.addEventListener('input', function (e) {
      var d = L.digitsOnly(input.value);
      // Удаление «служебного» символа маски (скобки, дефиса) удаляет и предыдущую цифру
      if (e.inputType === 'deleteContentBackward' && d === input.dataset.prev) d = d.slice(0, -1);
      var v = L.formatPhoneInput(d);
      input.value = v;
      input.dataset.prev = L.digitsOnly(v);
    });
    input.addEventListener('focus', function () {
      if (!input.value) { input.value = '+7 ('; input.dataset.prev = '7'; }
    });
    input.addEventListener('blur', function () {
      if (L.digitsOnly(input.value).length <= 1) { input.value = ''; input.dataset.prev = ''; }
    });
  }

  function attachAmountMask(input) {
    if (!input || input.dataset.masked) return;
    input.dataset.masked = '1';
    input.addEventListener('input', function () {
      input.value = groupDigits(input.value.slice(0, 14));
    });
  }

  /** Показывает ошибки у полей, возвращает true, если они есть (и ставит фокус на первое). */
  function showErrors(errors, fieldMap) {
    var first = null;
    Object.keys(fieldMap).forEach(function (key) {
      var input = $(fieldMap[key]);
      var err = $(fieldMap[key] + 'Error');
      var msg = errors[key] || '';
      if (err) err.textContent = msg;
      if (input) {
        input.classList.toggle('is-invalid', !!msg);
        if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
        if (msg && !first) first = input;
      }
    });
    if (first) first.focus();
    return !!first;
  }

  /* ---------- Модальное окно «Новая заявка» ---------- */

  function openModal() {
    var form = $('leadForm');
    form.reset();
    $('leadSource').innerHTML = optionsHtml(L.SOURCES, 'phone');
    $('leadStatus').innerHTML = optionsHtml(L.STATUSES, 'new');
    $('leadManager').innerHTML = managerOptions('');
    $('leadPhone').dataset.prev = '';
    showErrors({}, { name: 'leadName', phone: 'leadPhone', source: 'leadSource', total: 'leadTotal' });
    state.modalReturnFocus = document.activeElement;
    var m = $('leadModal');
    m.hidden = false;
    setBackgroundInert(true);
    requestAnimationFrame(function () { m.classList.add('is-open'); $('leadName').focus(); });
  }

  function closeModal() {
    var m = $('leadModal');
    if (m.hidden) return;
    m.classList.remove('is-open');
    setTimeout(function () { m.hidden = true; }, 180);
    if (!state.drawerId) setBackgroundInert(false);
    var back = state.modalReturnFocus;
    if (back && document.body.contains(back)) back.focus();
  }

  function submitModal(e) {
    e.preventDefault();
    var data = {
      name: $('leadName').value.trim(),
      phone: $('leadPhone').value.trim(),
      source: $('leadSource').value,
      status: $('leadStatus').value,
      manager: $('leadManager').value,
      total: $('leadTotal').value,
      calc: $('leadCalc').value.trim(),
      comment: $('leadComment').value.trim()
    };
    var errors = L.validateLead(data);
    if (showErrors(errors, { name: 'leadName', phone: 'leadPhone', source: 'leadSource', total: 'leadTotal' })) return;
    data.total = L.parseAmount(data.total);
    data.phone = L.formatPhone(data.phone);
    var lead = S.add(data);
    closeModal();
    toast('Заявка ' + lead.id + ' создана', 'success');
    render();
  }

  /* ---------- Подтверждение ---------- */

  var confirmResolve = null;
  var confirmReturnFocus = null;

  function confirmDialog(opts) {
    $('confirmTitle').textContent = opts.title;
    $('confirmText').textContent = opts.text;
    $('confirmOk').textContent = opts.ok || 'Подтвердить';
    confirmReturnFocus = document.activeElement;
    var m = $('confirmModal');
    m.hidden = false;
    setBackgroundInert(true);
    requestAnimationFrame(function () { m.classList.add('is-open'); $('confirmCancel').focus(); });
    return new Promise(function (resolve) { confirmResolve = resolve; });
  }

  function closeConfirm(result) {
    var m = $('confirmModal');
    if (m.hidden) return;
    m.classList.remove('is-open');
    setTimeout(function () { m.hidden = true; }, 180);
    if (!state.drawerId && $('leadModal').hidden) setBackgroundInert(false);
    if (confirmReturnFocus && document.body.contains(confirmReturnFocus)) confirmReturnFocus.focus();
    var r = confirmResolve;
    confirmResolve = null;
    if (r) r(result);
  }

  /* ---------- Тема ---------- */

  function applyThemeLabel() {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    Array.prototype.forEach.call(document.querySelectorAll('.theme-label'), function (el) {
      el.textContent = dark ? 'Светлая тема' : 'Тёмная тема';
    });
    ['themeToggle', 'themeToggleMobile'].forEach(function (id) {
      $(id).setAttribute('aria-label', dark ? 'Включить светлую тему' : 'Включить тёмную тему');
    });
  }

  function toggleTheme() {
    var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    S.setTheme(next);
    applyThemeLabel();
  }

  /* ---------- Импорт с лендинга ---------- */

  function importLanding() {
    var added = S.importFromLanding();
    if (added.length) {
      toast('Новые заявки с сайта: ' + added.length, 'success');
      render();
    }
    return added.length;
  }

  /* ---------- События ---------- */

  function bindEvents() {
    window.addEventListener('hashchange', function () { setView(viewFromHash()); });

    // Глобальный поиск: фильтрует таблицу и канбан
    var onSearch = debounce(function () {
      state.filters.query = $('globalSearch').value;
      state.limit = PAGE_SIZE;
      if (state.view === 'dashboard' && state.filters.query.trim()) location.hash = '#leads';
      else render();
    }, 150);
    $('globalSearch').addEventListener('input', onSearch);

    $('newLeadBtn').addEventListener('click', openModal);
    $('leadModalClose').addEventListener('click', closeModal);
    $('leadCancel').addEventListener('click', closeModal);
    $('leadForm').addEventListener('submit', submitModal);
    $('leadModal').addEventListener('mousedown', function (e) { if (e.target === $('leadModal')) closeModal(); });
    attachPhoneMask($('leadPhone'));
    attachAmountMask($('leadTotal'));

    $('confirmOk').addEventListener('click', function () { closeConfirm(true); });
    $('confirmCancel').addEventListener('click', function () { closeConfirm(false); });
    $('confirmModal').addEventListener('mousedown', function (e) { if (e.target === $('confirmModal')) closeConfirm(false); });

    $('themeToggle').addEventListener('click', toggleTheme);
    $('themeToggleMobile').addEventListener('click', toggleTheme);

    $('resetDemo').addEventListener('click', askReset);
    $('resetDemoMobile').addEventListener('click', askReset);
    function askReset() {
      confirmDialog({
        title: 'Сбросить демо-данные?',
        text: 'Все изменения будут потеряны: база заполнится исходным набором демо-заявок.',
        ok: 'Сбросить'
      }).then(function (yes) {
        if (!yes) return;
        S.reset();
        state.selected = {};
        closeDrawer();
        render();
        toast('Демо-данные восстановлены', 'success');
        importLanding();
      });
    }

    // Фильтры
    $('filterStatus').innerHTML = optionsHtml(L.STATUSES, null, 'Все статусы');
    $('filterSource').innerHTML = optionsHtml(L.SOURCES, null, 'Все источники');
    $('filterPeriod').innerHTML = optionsHtml(L.PERIODS, 'all');
    $('bulkStatus').innerHTML = '<option value="">Сменить статус…</option>' + optionsHtml(L.STATUSES);

    [['filterStatus', 'status'], ['filterSource', 'source'], ['filterPeriod', 'period']].forEach(function (p) {
      $(p[0]).addEventListener('change', function (e) {
        state.filters[p[1]] = e.target.value;
        state.limit = PAGE_SIZE;
        renderLeads();
      });
    });

    function resetFilters() {
      state.filters = { status: 'all', source: 'all', period: 'all', query: '' };
      $('filterStatus').value = 'all';
      $('filterSource').value = 'all';
      $('filterPeriod').value = 'all';
      $('globalSearch').value = '';
      state.limit = PAGE_SIZE;
      render();
    }
    $('clearFilters').addEventListener('click', resetFilters);
    $('emptyReset').addEventListener('click', resetFilters);

    $('showMore').addEventListener('click', function () {
      state.limit += PAGE_SIZE;
      renderLeads();
    });

    $('exportCsv').addEventListener('click', exportCsv);

    // Сортировка
    document.querySelector('#leadsTable thead').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-sort]');
      if (!btn) return;
      var key = btn.getAttribute('data-sort');
      if (state.sort.key === key) state.sort.dir = state.sort.dir === 'asc' ? 'desc' : 'asc';
      else state.sort = { key: key, dir: key === 'createdAt' || key === 'total' ? 'desc' : 'asc' };
      renderLeads();
    });

    // Таблица: открытие карточки, выбор строк
    $('leadsBody').addEventListener('click', function (e) {
      if (e.target.closest('.col-check')) {
        var cb = e.target.closest('.col-check').querySelector('.row-check');
        if (e.target !== cb) cb.click();
        return;
      }
      var tr = e.target.closest('tr[data-id]');
      if (tr) openDrawer(tr.getAttribute('data-id'));
    });
    $('leadsBody').addEventListener('change', function (e) {
      var id = e.target.getAttribute('data-check');
      if (!id) return;
      if (e.target.checked) state.selected[id] = true; else delete state.selected[id];
      e.target.closest('tr').classList.toggle('is-selected', e.target.checked);
      renderBulk(currentFiltered().slice(0, state.limit));
    });
    $('selectAll').addEventListener('change', function (e) {
      var shown = currentFiltered().slice(0, state.limit);
      shown.forEach(function (l) {
        if (e.target.checked) state.selected[l.id] = true; else delete state.selected[l.id];
      });
      renderLeads();
    });
    $('bulkClear').addEventListener('click', function () { state.selected = {}; renderLeads(); });
    $('bulkApply').addEventListener('click', function () {
      var status = $('bulkStatus').value;
      if (!status) { toast('Выберите статус для выбранных заявок', 'warn'); $('bulkStatus').focus(); return; }
      var n = 0;
      selectedIds().forEach(function (id) { if (S.setStatus(id, status)) n++; });
      state.selected = {};
      $('bulkStatus').value = '';
      toast('Статус «' + L.statusLabel(status) + '»: обновлено ' + n + ' ' + L.plural(n, ['заявка', 'заявки', 'заявок']), 'success');
      render();
    });

    // Дашборд
    $('attentionList').addEventListener('click', function (e) {
      var take = e.target.closest('[data-take]');
      if (take) { changeStatus(take.getAttribute('data-take'), 'in_progress'); return; }
      var open = e.target.closest('[data-open]');
      if (open) { openDrawer(open.getAttribute('data-open')); return; }
      if (e.target.closest('[data-attention-all]')) {
        state.filters.status = 'new';
        $('filterStatus').value = 'new';
      }
    });

    // Канбан: открытие, смена статуса через меню, drag-and-drop
    var kanban = $('kanban');
    kanban.addEventListener('click', function (e) {
      if (e.target.closest('select')) return;
      var card = e.target.closest('.kcard');
      if (card) openDrawer(card.getAttribute('data-id'));
    });
    kanban.addEventListener('change', function (e) {
      var id = e.target.getAttribute('data-move');
      if (id) changeStatus(id, e.target.value);
    });

    var dragId = null;
    kanban.addEventListener('dragstart', function (e) {
      var card = e.target.closest && e.target.closest('.kcard');
      if (!card) return;
      dragId = card.getAttribute('data-id');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragId);
      setTimeout(function () { card.classList.add('is-dragging'); }, 0);
      kanban.classList.add('is-dragging');
    });
    kanban.addEventListener('dragend', function () {
      dragId = null;
      kanban.classList.remove('is-dragging');
      Array.prototype.forEach.call(kanban.querySelectorAll('.is-dragging, .is-over'), function (el) {
        el.classList.remove('is-dragging', 'is-over');
      });
    });
    kanban.addEventListener('dragover', function (e) {
      var col = e.target.closest('.kcol');
      if (!col || !dragId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      Array.prototype.forEach.call(kanban.querySelectorAll('.kcol.is-over'), function (c) { if (c !== col) c.classList.remove('is-over'); });
      col.classList.add('is-over');
    });
    kanban.addEventListener('dragleave', function (e) {
      var col = e.target.closest('.kcol');
      if (col && !col.contains(e.relatedTarget)) col.classList.remove('is-over');
    });
    kanban.addEventListener('drop', function (e) {
      var col = e.target.closest('.kcol');
      if (!col) return;
      e.preventDefault();
      var id = e.dataTransfer.getData('text/plain') || dragId;
      col.classList.remove('is-over');
      if (id) changeStatus(id, col.getAttribute('data-status'));
    });

    // Клавиатура: Esc закрывает окна, «/» — фокус на поиск, Tab не выходит из диалога
    document.addEventListener('keydown', function (e) {
      var confirmOpen = !$('confirmModal').hidden;
      var modalOpen = !$('leadModal').hidden;
      if (e.key === 'Escape') {
        if (confirmOpen) { e.preventDefault(); closeConfirm(false); }
        else if (modalOpen) { e.preventDefault(); closeModal(); }
        else if (state.drawerId) { e.preventDefault(); closeDrawer(); }
        return;
      }
      if (e.key === 'Tab') {
        if (confirmOpen) trapFocus($('confirmModal'), e);
        else if (modalOpen) trapFocus($('leadModal'), e);
        else if (state.drawerId) trapFocus($('drawer'), e);
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        var t = e.target;
        var typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
        if (typing || confirmOpen || modalOpen || state.drawerId) return;
        e.preventDefault();
        $('globalSearch').focus();
        $('globalSearch').select();
      }
    });

    // Перерисовка графиков при изменении ширины
    window.addEventListener('resize', debounce(function () {
      if (state.view === 'dashboard') renderDashboard();
    }, 150));

    // Заявка оставлена на лендинге в соседней вкладке — подхватываем сразу
    window.addEventListener('storage', function (e) {
      if (e.key === S.KEY_LANDING) importLanding();
    });

    // Относительное время («5 минут назад») обновляем раз в минуту
    setInterval(function () {
      var idle = !document.activeElement || document.activeElement === document.body;
      if ($('leadModal').hidden && $('confirmModal').hidden && !state.drawerId && !document.hidden && idle) render();
    }, 60000);

    bindDrawerEvents();
  }

  /* ---------- Старт ---------- */

  function init() {
    S.load();
    bindEvents();
    applyThemeLabel();
    setView(viewFromHash());
    importLanding();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
