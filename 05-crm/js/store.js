/*
 * store.js — хранение данных в localStorage.
 * В реальном проекте этот слой заменяется на запросы к API (fetch) —
 * остальной код приложения при этом не меняется.
 */
(function (root) {
  'use strict';

  var L = root.CRMLogic;
  var KEY_LEADS = 'crm_leads';
  var KEY_IMPORTED = 'crm_imported_ids';
  var KEY_LANDING = 'demo_leads';
  var KEY_THEME = 'crm_theme';

  // Если localStorage недоступен (приватный режим, запрет cookies) — работаем в памяти
  var memory = {};
  var storage = (function () {
    try {
      var k = '__crm_test__';
      root.localStorage.setItem(k, '1');
      root.localStorage.removeItem(k);
      return root.localStorage;
    } catch (e) {
      return {
        getItem: function (k) { return Object.prototype.hasOwnProperty.call(memory, k) ? memory[k] : null; },
        setItem: function (k, v) { memory[k] = String(v); },
        removeItem: function (k) { delete memory[k]; }
      };
    }
  })();

  function readJson(key, fallback) {
    try {
      var raw = storage.getItem(key);
      if (!raw) return fallback;
      var v = JSON.parse(raw);
      return v == null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      storage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  var leads = [];

  function isValidLead(l) {
    return l && typeof l === 'object' && l.id != null && typeof l.name === 'string' && L.isStatus(l.status);
  }

  /** Загружает заявки; при первом запуске (или повреждённых данных) создаёт демо-набор. */
  function load() {
    var data = readJson(KEY_LEADS, null);
    if (Array.isArray(data)) {
      leads = data.filter(isValidLead).map(function (l) {
        if (!Array.isArray(l.history)) l.history = [];
        return l;
      });
      return { leads: leads, seeded: false };
    }
    leads = L.generateSeed(Date.now(), 40, 45);
    save();
    return { leads: leads, seeded: true };
  }

  function save() { return writeJson(KEY_LEADS, leads); }

  /** Подтягивает новые заявки с лендинга (ключ demo_leads). Возвращает добавленные. */
  function importFromLanding() {
    var incoming = readJson(KEY_LANDING, []);
    if (!Array.isArray(incoming) || !incoming.length) return [];
    var res = L.mergeImported(leads, incoming, readJson(KEY_IMPORTED, []), Date.now());
    writeJson(KEY_IMPORTED, res.knownIds);
    if (res.added.length) {
      leads = res.leads;
      save();
    }
    return res.added;
  }

  function reset() {
    storage.removeItem(KEY_LEADS);
    storage.removeItem(KEY_IMPORTED);
    leads = L.generateSeed(Date.now(), 40, 45);
    save();
    return leads;
  }

  function all() { return leads; }

  function get(id) {
    for (var i = 0; i < leads.length; i++) if (String(leads[i].id) === String(id)) return leads[i];
    return null;
  }

  function nextId() {
    var max = 1000;
    leads.forEach(function (l) {
      var m = /^L-(\d+)$/.exec(String(l.id));
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return 'L-' + (max + 1);
  }

  function add(data) {
    var now = new Date().toISOString();
    var lead = {
      id: nextId(),
      name: data.name,
      phone: data.phone,
      source: data.source,
      comment: data.comment || '',
      calc: data.calc || '',
      total: data.total || 0,
      createdAt: now,
      status: data.status || 'new',
      manager: data.manager || '',
      history: [{ at: now, text: 'Заявка создана вручную · источник: ' + L.sourceLabel(data.source) }]
    };
    leads.unshift(lead);
    save();
    return lead;
  }

  function pushHistory(lead, text, kind) {
    lead.history = lead.history || [];
    var entry = { at: new Date().toISOString(), text: text };
    if (kind) entry.kind = kind; // 'comment' — комментарий менеджера, иначе системное событие
    lead.history.push(entry);
  }

  function update(id, patch, historyText) {
    var lead = get(id);
    if (!lead) return null;
    Object.keys(patch).forEach(function (k) { lead[k] = patch[k]; });
    if (historyText) pushHistory(lead, historyText);
    save();
    return lead;
  }

  /** Смена статуса с записью в историю. Возвращает true, если статус изменился. */
  function setStatus(id, status) {
    var lead = get(id);
    if (!lead || lead.status === status || !L.isStatus(status)) return false;
    var from = L.statusLabel(lead.status);
    lead.status = status;
    pushHistory(lead, 'Статус: ' + from + ' → ' + L.statusLabel(status));
    save();
    return true;
  }

  function addComment(id, text) {
    var lead = get(id);
    if (!lead) return null;
    pushHistory(lead, text, 'comment');
    save();
    return lead;
  }

  function remove(id) {
    var before = leads.length;
    leads = leads.filter(function (l) { return String(l.id) !== String(id); });
    save();
    return leads.length !== before;
  }

  function getTheme() {
    try { return storage.getItem(KEY_THEME); } catch (e) { return null; }
  }
  function setTheme(theme) {
    try { storage.setItem(KEY_THEME, theme); } catch (e) { /* ignore */ }
  }

  root.CRMStore = {
    KEY_LEADS: KEY_LEADS,
    KEY_LANDING: KEY_LANDING,
    load: load,
    save: save,
    reset: reset,
    importFromLanding: importFromLanding,
    all: all,
    get: get,
    add: add,
    update: update,
    setStatus: setStatus,
    addComment: addComment,
    remove: remove,
    getTheme: getTheme,
    setTheme: setTheme
  };
})(window);
