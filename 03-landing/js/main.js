/* =========================================================
   ЛоджияЛаб — логика лендинга
   1. Чистые функции расчёта (тестируются в Node)
   2. Интерфейс: меню, калькулятор, FAQ, форма, модалка
   ========================================================= */
(function (root) {
  'use strict';

  /* ---------------------------------------------------------
     1. ЦЕНЫ И РАСЧЁТ — без обращения к DOM
     --------------------------------------------------------- */

  var PRICES = {
    glazing: {
      cold:      { label: 'Холодное остекление (алюминий)', short: 'холодное (алюминий)', perMeter: 6500,  days: 3 },
      warm:      { label: 'Тёплое остекление (ПВХ)',        short: 'тёплое (ПВХ)',        perMeter: 11900, days: 7 },
      panoramic: { label: 'Панорамное остекление',          short: 'панорамное',          perMeter: 18500, days: 10 }
    },
    finish: {
      none:     null,
      panels:   { label: 'Отделка пластиковыми панелями', short: 'пластиковые панели', perSqm: 1450, days: 2 },
      lining:   { label: 'Отделка вагонкой',              short: 'вагонка',            perSqm: 2150, days: 3 },
      laminate: { label: 'Отделка ламинатом',             short: 'ламинат',            perSqm: 2600, days: 3 }
    },
    // м² отделки/утепления на 1 погонный метр остекления (стены + потолок + пол)
    surfacePerMeter: { balcony: 2.4, loggia: 3.0 },
    insulationPerSqm: 1900,
    insulationDays: 1,
    extensionPerMeter: 5600,
    extensionDays: 2,
    balconyParapet: 4500,      // усиление парапета — только для балкона
    dismantling: 3500,         // демонтаж старой рамы и вывоз мусора
    highFloorFrom: 10,         // с какого этажа действует надбавка
    highFloorRate: 0.12,       // +12% к остеклению и выносу
    highFloorMin: 5000,
    lengthMin: 1,
    lengthMax: 7
  };

  var TYPE_LABELS = { balcony: 'Балкон', loggia: 'Лоджия' };

  function roundTo100(n) {
    return Math.round(n / 100) * 100;
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  /** Приводит произвольный ввод к корректным значениям. */
  function normalizeInput(input) {
    input = input || {};
    var length = parseFloat(String(input.length).replace(',', '.'));
    if (!isFinite(length)) length = 3;
    length = Math.round(clamp(length, PRICES.lengthMin, PRICES.lengthMax) * 10) / 10;

    var floor = parseInt(input.floor, 10);
    if (!isFinite(floor) || floor < 1) floor = 1;

    return {
      type: input.type === 'balcony' ? 'balcony' : 'loggia',
      length: length,
      glazing: PRICES.glazing[input.glazing] ? input.glazing : 'warm',
      finish: Object.prototype.hasOwnProperty.call(PRICES.finish, input.finish) ? input.finish : 'none',
      insulation: Boolean(input.insulation),
      extension: Boolean(input.extension),
      floor: floor
    };
  }

  /**
   * Считает предварительную стоимость.
   * @returns {{input: object, items: {key:string,label:string,amount:number}[], total:number, days:number}}
   */
  function calculatePrice(rawInput) {
    var p = normalizeInput(rawInput);
    var items = [];
    var glazing = PRICES.glazing[p.glazing];
    var area = p.length * PRICES.surfacePerMeter[p.type];
    var days = glazing.days;

    function add(key, label, amount) {
      items.push({ key: key, label: label, amount: roundTo100(amount) });
    }

    var glazingCost = p.length * glazing.perMeter;
    add('glazing', glazing.label + ', ' + formatMeters(p.length), glazingCost);

    if (p.type === 'balcony') {
      add('parapet', 'Усиление парапета', PRICES.balconyParapet);
    }

    var extensionCost = 0;
    if (p.extension) {
      extensionCost = p.length * PRICES.extensionPerMeter;
      add('extension', 'Вынос остекления', extensionCost);
      days += PRICES.extensionDays;
    }

    if (p.insulation) {
      add('insulation', 'Утепление, ' + formatArea(area), area * PRICES.insulationPerSqm);
      days += PRICES.insulationDays;
    }

    var finish = PRICES.finish[p.finish];
    if (finish) {
      add('finish', finish.label + ', ' + formatArea(area), area * finish.perSqm);
      days += finish.days;
    }

    if (p.floor >= PRICES.highFloorFrom) {
      var surcharge = Math.max(PRICES.highFloorMin, (glazingCost + extensionCost) * PRICES.highFloorRate);
      add('floor', 'Работы на высоте (' + p.floor + ' этаж)', surcharge);
    }

    add('dismantling', 'Демонтаж и вывоз мусора', PRICES.dismantling);

    var total = items.reduce(function (sum, it) { return sum + it.amount; }, 0);
    return { input: p, items: items, total: total, days: days };
  }

  /** Короткое текстовое описание расчёта — для заявки и Telegram. */
  function buildSummary(result) {
    var p = result.input;
    var finish = PRICES.finish[p.finish];
    var parts = [
      TYPE_LABELS[p.type] + ' ' + formatMeters(p.length),
      'остекление ' + PRICES.glazing[p.glazing].short,
      'отделка: ' + (finish ? finish.short : 'нет')
    ];
    if (p.insulation) parts.push('утепление');
    if (p.extension) parts.push('вынос');
    parts.push(p.floor + ' этаж');
    return parts.join(', ') + ' — ≈ ' + formatRub(result.total);
  }

  function formatNumber(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  function formatRub(n) {
    return formatNumber(n) + ' ₽';
  }

  function formatMeters(m) {
    return String(m).replace('.', ',') + ' м';
  }

  function formatArea(a) {
    return String(Math.round(a * 10) / 10).replace('.', ',') + ' м²';
  }

  function daysWord(n) {
    var mod10 = n % 10;
    var mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return 'день';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'дня';
    return 'дней';
  }

  /** Маска телефона: возвращает строку вида +7 (900) 123-45-67 */
  function formatPhone(value) {
    var d = String(value || '').replace(/\D/g, '');
    if (!d) return '';
    if (d[0] === '8') d = '7' + d.slice(1);
    if (d[0] !== '7') d = '7' + d;
    var rest = d.slice(1, 11);
    var out = '+7 (' + rest.slice(0, 3);
    if (rest.length > 3) out += ') ' + rest.slice(3, 6);
    if (rest.length > 6) out += '-' + rest.slice(6, 8);
    if (rest.length > 8) out += '-' + rest.slice(8, 10);
    return out;
  }

  function isPhoneComplete(value) {
    return String(value || '').replace(/\D/g, '').length === 11;
  }

  var api = {
    PRICES: PRICES,
    normalizeInput: normalizeInput,
    calculatePrice: calculatePrice,
    buildSummary: buildSummary,
    formatRub: formatRub,
    formatPhone: formatPhone,
    isPhoneComplete: isPhoneComplete,
    daysWord: daysWord
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  if (typeof document === 'undefined') return;

  /* ---------------------------------------------------------
     2. ИНТЕРФЕЙС
     --------------------------------------------------------- */

  var config = root.LANDING_CONFIG || {};
  var reducedMotion = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var LEADS_KEY = 'demo_leads';

  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /* ---------- шапка и мобильное меню ---------- */
  function initHeader() {
    var header = $('.header');
    var burger = $('.burger');
    var nav = $('#site-nav');
    if (!header || !burger || !nav) return;

    function onScroll() {
      header.classList.toggle('is-scrolled', root.scrollY > 8);
    }
    onScroll();
    root.addEventListener('scroll', onScroll, { passive: true });

    function setMenu(open) {
      burger.setAttribute('aria-expanded', String(open));
      burger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
      nav.classList.toggle('is-open', open);
      document.body.classList.toggle('is-locked', open);
    }

    burger.addEventListener('click', function () {
      setMenu(burger.getAttribute('aria-expanded') !== 'true');
    });

    nav.addEventListener('click', function (e) {
      if (e.target.closest('a')) setMenu(false);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('is-open')) {
        setMenu(false);
        burger.focus();
      }
    });

    root.addEventListener('resize', function () {
      if (root.innerWidth > 1080 && nav.classList.contains('is-open')) setMenu(false);
    });

    // подсветка активного пункта меню
    if ('IntersectionObserver' in root) {
      var links = $$('.nav__link');
      var byId = {};
      links.forEach(function (a) { byId[a.getAttribute('href').slice(1)] = a; });
      var spy = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          var link = byId[entry.target.id];
          if (!link) return;
          if (entry.isIntersecting) {
            links.forEach(function (l) { l.classList.remove('is-active'); });
            link.classList.add('is-active');
          }
        });
      }, { rootMargin: '-45% 0px -50% 0px' });
      Object.keys(byId).forEach(function (id) {
        var section = document.getElementById(id);
        if (section) spy.observe(section);
      });
    }
  }

  /* ---------- появление блоков при прокрутке ---------- */
  function initReveal() {
    var items = $$('.reveal');
    if (reducedMotion || !('IntersectionObserver' in root)) {
      items.forEach(function (el) { el.classList.add('is-visible'); });
      return;
    }
    // небольшая задержка для соседних карточек в сетке
    $$('.services__grid, .works__grid, .timeline').forEach(function (list) {
      $$('.reveal', list).forEach(function (el, i) {
        el.style.setProperty('--reveal-delay', (i % 3) * 0.08 + 's');
      });
    });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    items.forEach(function (el) { io.observe(el); });
  }

  /* ---------- калькулятор ---------- */
  var lastCalc = null;

  function animateNumber(el, from, to) {
    if (reducedMotion || from === to) {
      el.textContent = formatRub(to);
      return;
    }
    var start = null;
    var duration = 550;
    if (el._raf) cancelAnimationFrame(el._raf);
    el.classList.add('is-bumped');
    function step(ts) {
      if (start === null) start = ts;
      var t = Math.min(1, (ts - start) / duration);
      var eased = 1 - Math.pow(1 - t, 3);
      el.textContent = formatRub(roundTo100(from + (to - from) * eased));
      if (t < 1) {
        el._raf = requestAnimationFrame(step);
      } else {
        el.textContent = formatRub(to);
        el.classList.remove('is-bumped');
      }
    }
    el._raf = requestAnimationFrame(step);
  }

  function initCalculator() {
    var form = $('#calc-form');
    if (!form) return;
    var range = $('#calc-length');
    var number = $('#calc-length-num');
    var finish = $('#calc-finish');
    var floor = $('#calc-floor');
    var insulation = $('#calc-insulation');
    var extension = $('#calc-extension');
    var totalEl = $('#calc-total');
    var daysEl = $('#calc-days');
    var list = $('#calc-breakdown');
    var cta = $('#calc-cta');
    var shownTotal = 0;

    function checkedValue(name) {
      var el = form.querySelector('input[name="' + name + '"]:checked');
      return el ? el.value : '';
    }

    function readInput() {
      return {
        type: checkedValue('type'),
        length: range.value,
        glazing: checkedValue('glazing'),
        finish: finish.value,
        insulation: insulation.checked,
        extension: extension.checked,
        floor: floor.value
      };
    }

    function paintRange() {
      var min = parseFloat(range.min);
      var max = parseFloat(range.max);
      var pct = ((parseFloat(range.value) - min) / (max - min)) * 100;
      range.style.setProperty('--fill', pct + '%');
      range.setAttribute('aria-valuetext', String(range.value).replace('.', ',') + ' м');
    }

    function render() {
      var result = calculatePrice(readInput());
      lastCalc = result;
      paintRange();

      animateNumber(totalEl, shownTotal, result.total);
      shownTotal = result.total;
      daysEl.textContent = 'Срок под ключ: от ' + result.days + ' ' + daysWord(result.days);

      var html = result.items.map(function (it) {
        return '<li><span>' + escapeHtml(it.label) + '</span><span>' + formatRub(it.amount) + '</span></li>';
      }).join('');
      list.innerHTML = html;
    }

    range.addEventListener('input', function () {
      number.value = range.value;
      render();
    });

    number.addEventListener('input', function () {
      var v = parseFloat(String(number.value).replace(',', '.'));
      if (isFinite(v) && v >= PRICES.lengthMin && v <= PRICES.lengthMax) {
        range.value = v;
        render();
      }
    });

    number.addEventListener('change', function () {
      var p = normalizeInput({ length: number.value });
      number.value = p.length;
      range.value = p.length;
      render();
    });

    form.addEventListener('change', function (e) {
      if (e.target !== number) render();
    });
    form.addEventListener('submit', function (e) { e.preventDefault(); });

    cta.addEventListener('click', function () {
      if (!lastCalc) render();
      attachCalcToLead(lastCalc);
      var order = $('#order');
      order.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
      var name = $('#lead-name');
      setTimeout(function () {
        try { name.focus({ preventScroll: true }); } catch (err) { name.focus(); }
      }, reducedMotion ? 0 : 600);
    });

    render();
  }

  function attachCalcToLead(result) {
    var calcField = $('#lead-calc');
    var totalField = $('#lead-total');
    var chip = $('#lead-calc-chip');
    var text = $('#lead-calc-text');
    if (!calcField || !result) return;
    var summary = buildSummary(result);
    calcField.value = summary;
    totalField.value = String(result.total);
    text.textContent = summary;
    chip.hidden = false;
  }

  function detachCalcFromLead() {
    $('#lead-calc').value = '';
    $('#lead-total').value = '';
    $('#lead-calc-chip').hidden = true;
  }

  /* ---------- FAQ ---------- */
  function initAccordion() {
    $$('.accordion__trigger').forEach(function (btn) {
      var panel = document.getElementById(btn.getAttribute('aria-controls'));
      var item = btn.closest('.accordion__item');
      if (!panel) return;

      btn.addEventListener('click', function () {
        var open = btn.getAttribute('aria-expanded') !== 'true';
        btn.setAttribute('aria-expanded', String(open));
        item.classList.toggle('is-open', open);
        if (open) {
          panel.hidden = false;
          // даём браузеру применить display, затем запускаем анимацию высоты
          requestAnimationFrame(function () {
            requestAnimationFrame(function () { panel.classList.add('is-open'); });
          });
        } else {
          panel.classList.remove('is-open');
          var done = function () { if (btn.getAttribute('aria-expanded') === 'false') panel.hidden = true; };
          if (reducedMotion) done(); else setTimeout(done, 360);
        }
      });
    });
  }

  /* ---------- маска телефона ---------- */
  function initPhoneMask(input) {
    var prev = '';
    input.addEventListener('focus', function () {
      if (!input.value) input.value = '+7 (';
      prev = input.value;
    });
    input.addEventListener('blur', function () {
      if (input.value.replace(/\D/g, '').length <= 1) input.value = '';
    });
    input.addEventListener('input', function (e) {
      var value = input.value;
      var digitsNow = value.replace(/\D/g, '');
      var digitsPrev = prev.replace(/\D/g, '');
      // стирание скобки/дефиса не должно «залипать» — удаляем последнюю цифру
      if (e.inputType === 'deleteContentBackward' && digitsNow === digitsPrev) {
        digitsNow = digitsNow.slice(0, -1);
      }
      // вставка полного номера (+7…, 8…) поверх «+7 (»
      if (digitsNow.length > 11 && digitsPrev.length <= 1) {
        digitsNow = '7' + digitsNow.slice(-10);
      }
      // ввод «9001234567» без кода страны
      if (digitsNow.length === 10 && digitsPrev.length <= 1 && digitsNow[0] === '9') {
        digitsNow = '7' + digitsNow;
      }
      input.value = digitsNow.length > 1 ? formatPhone(digitsNow) : (digitsNow ? '+7 (' : '');
      prev = input.value;
    });
  }

  /* ---------- localStorage ---------- */
  function saveLead(lead) {
    try {
      var raw = root.localStorage.getItem(LEADS_KEY);
      var leads = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(leads)) leads = [];
      leads.push(lead);
      root.localStorage.setItem(LEADS_KEY, JSON.stringify(leads));
      return true;
    } catch (err) {
      return false; // приватный режим или переполнение — не критично
    }
  }

  function makeId() {
    return 'lead_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* ---------- отправка в Telegram ---------- */
  function buildTelegramText(lead, time) {
    var lines = [
      '<b>Новая заявка с сайта ЛоджияЛаб</b>',
      '',
      '<b>Имя:</b> ' + escapeHtml(lead.name),
      '<b>Телефон:</b> ' + escapeHtml(lead.phone),
      '<b>Удобное время:</b> ' + escapeHtml(time)
    ];
    if (lead.userComment) lines.push('<b>Комментарий:</b> ' + escapeHtml(lead.userComment));
    if (lead.calc) {
      lines.push('');
      lines.push('<b>Расчёт из калькулятора:</b>');
      lines.push(escapeHtml(lead.calc));
    }
    lines.push('');
    lines.push('<i>' + new Date(lead.createdAt).toLocaleString('ru-RU') + '</i>');
    return lines.join('\n');
  }

  function fetchWithTimeout(url, options, ms) {
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (controller) options.signal = controller.signal;
    var timer = setTimeout(function () { if (controller) controller.abort(); }, ms);
    return fetch(url, options).then(function (res) {
      clearTimeout(timer);
      return res;
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  /** Возвращает Promise<'sent' | 'demo'>, при ошибке — reject. */
  function deliverLead(lead, time) {
    var text = buildTelegramText(lead, time);
    var endpoint = (config.LEAD_ENDPOINT || '').trim();
    var token = (config.TELEGRAM_BOT_TOKEN || '').trim();
    var chatId = String(config.TELEGRAM_CHAT_ID || '').trim();

    if (endpoint) {
      return fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text, lead: lead })
      }, 10000).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return 'sent';
      });
    }

    if (token && chatId) {
      return fetchWithTimeout('https://api.telegram.org/bot' + token + '/sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: text,
          parse_mode: 'HTML',
          disable_web_page_preview: true
        })
      }, 10000).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok || data.ok === false) throw new Error(data.description || 'HTTP ' + res.status);
          return 'sent';
        });
      });
    }

    return Promise.resolve('demo');
  }

  /* ---------- модальное окно ---------- */
  var modalState = { lastFocus: null };

  function openModal(opts) {
    var modal = $('#success-modal');
    var dialog = $('.modal__dialog', modal);
    $('#modal-title').textContent = opts.title;
    $('#modal-text').textContent = opts.text;
    var note = $('#modal-note');
    note.textContent = opts.note || '';
    note.hidden = !opts.note;
    $('#modal-icon').classList.toggle('is-warning', Boolean(opts.warning));

    modalState.lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('is-locked');
    dialog.focus();
  }

  function closeModal() {
    var modal = $('#success-modal');
    if (modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('is-locked');
    if (modalState.lastFocus && modalState.lastFocus.focus) modalState.lastFocus.focus();
  }

  function initModal() {
    var modal = $('#success-modal');
    if (!modal) return;
    $$('[data-close-modal]', modal).forEach(function (el) {
      el.addEventListener('click', closeModal);
    });
    modal.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeModal();
        return;
      }
      if (e.key !== 'Tab') return;
      var focusables = $$('button, [href], input, select, textarea', modal).filter(function (el) {
        return !el.disabled && el.offsetParent !== null;
      });
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === $('.modal__dialog', modal))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });
  }

  /* ---------- форма заявки ---------- */
  function initLeadForm() {
    var form = $('#lead-form');
    if (!form) return;
    var nameInput = $('#lead-name');
    var phoneInput = $('#lead-phone');
    var timeInput = $('#lead-time');
    var commentInput = $('#lead-comment');
    var consentInput = $('#lead-consent');
    var honeypot = $('#lead-website');
    var submitBtn = $('#lead-submit');
    var status = $('#lead-status');

    initPhoneMask(phoneInput);
    $('#lead-calc-clear').addEventListener('click', detachCalcFromLead);

    function setError(input, message) {
      var field = input.closest('.field');
      var error = document.getElementById(input.id + '-error');
      field.classList.toggle('is-invalid', Boolean(message));
      input.setAttribute('aria-invalid', message ? 'true' : 'false');
      if (error) error.textContent = message || '';
    }

    var validators = {
      'lead-name': function () {
        var v = nameInput.value.trim();
        if (!v) return 'Напишите, как к вам обращаться';
        if (v.length < 2) return 'Имя слишком короткое';
        if (!/^[A-Za-zА-Яа-яЁё\s\-']+$/.test(v)) return 'Используйте только буквы';
        return '';
      },
      'lead-phone': function () {
        if (!phoneInput.value || phoneInput.value.replace(/\D/g, '').length <= 1) return 'Укажите номер телефона';
        if (!isPhoneComplete(phoneInput.value)) return 'Номер неполный — нужно 10 цифр после +7';
        return '';
      },
      'lead-consent': function () {
        return consentInput.checked ? '' : 'Без согласия мы не сможем обработать заявку';
      }
    };

    function validateField(input) {
      var message = validators[input.id]();
      setError(input, message);
      return !message;
    }

    [nameInput, phoneInput].forEach(function (input) {
      input.addEventListener('blur', function () {
        if (input.value) validateField(input);
      });
      input.addEventListener('input', function () {
        if (input.closest('.field').classList.contains('is-invalid')) validateField(input);
      });
    });
    consentInput.addEventListener('change', function () { validateField(consentInput); });

    function setLoading(on) {
      submitBtn.classList.toggle('is-loading', on);
      submitBtn.disabled = on;
      submitBtn.querySelector('.btn__label').textContent = on ? 'Отправляем…' : 'Отправить заявку';
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      status.textContent = '';
      status.classList.remove('is-error');

      var inputs = [nameInput, phoneInput, consentInput];
      var firstInvalid = null;
      inputs.forEach(function (input) {
        if (!validateField(input) && !firstInvalid) firstInvalid = input;
      });
      if (firstInvalid) {
        firstInvalid.focus();
        return;
      }

      // бот заполнил скрытое поле — делаем вид, что всё прошло успешно
      if (honeypot.value) {
        form.reset();
        openModal({ title: 'Заявка принята!', text: 'Перезвоним в течение 15 минут в рабочее время.' });
        return;
      }

      var time = timeInput.value;
      var userComment = commentInput.value.trim();
      var totalValue = parseInt($('#lead-total').value, 10);
      var lead = {
        id: makeId(),
        name: nameInput.value.trim(),
        phone: phoneInput.value,
        source: 'landing',
        comment: ['Удобное время: ' + time, userComment].filter(Boolean).join('. '),
        calc: $('#lead-calc').value || '',
        total: isFinite(totalValue) ? totalValue : null,
        createdAt: new Date().toISOString(),
        status: 'new'
      };

      var saved = saveLead(lead);
      setLoading(true);

      deliverLead(Object.assign({ userComment: userComment }, lead), time)
        .then(function (mode) {
          var note = '';
          if (mode === 'demo') {
            note = saved
              ? 'Демо-режим: Telegram не настроен, заявка сохранена в браузере (localStorage → demo_leads).'
              : 'Демо-режим: Telegram не настроен, а localStorage недоступен — заявка никуда не ушла.';
          }
          openModal({
            title: 'Спасибо, ' + lead.name + '!',
            text: 'Заявка принята. Перезвоним на ' + lead.phone + ' в течение 15 минут в рабочее время.',
            note: note
          });
          form.reset();
          detachCalcFromLead();
          [nameInput, phoneInput, consentInput].forEach(function (i) { setError(i, ''); });
        })
        .catch(function () {
          if (saved) {
            openModal({
              title: 'Заявка сохранена',
              text: 'Не удалось мгновенно уведомить менеджера — похоже, проблемы с соединением. Если мы не перезвоним в течение 15 минут, позвоните нам: +7 (900) 000-00-00.',
              warning: true
            });
            form.reset();
            detachCalcFromLead();
          } else {
            status.textContent = 'Не удалось отправить заявку. Проверьте интернет и попробуйте ещё раз или позвоните: +7 (900) 000-00-00.';
            status.classList.add('is-error');
          }
        })
        .then(function () { setLoading(false); });
    });
  }

  /* ---------- старт ---------- */
  function init() {
    var year = $('#year');
    if (year) year.textContent = String(new Date().getFullYear());
    initHeader();
    initReveal();
    initCalculator();
    initAccordion();
    initModal();
    initLeadForm();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : this);
