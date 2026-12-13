/**
 * «Зерно и Пар» — Telegram Mini App (демо).
 * UI-слой: экраны, корзина, оформление, интеграция с Telegram.WebApp.
 * Вся вычислительная логика — в js/logic.js (тестируется в Node).
 */
(function () {
  'use strict';

  var M = window.MENU;
  var L = window.Logic;

  /* ───────────────────────── Telegram ───────────────────────── */

  var tg = (window.Telegram && window.Telegram.WebApp) || null;
  // В обычном браузере SDK тоже загружается, но initData пустой, а platform === 'unknown'.
  // Проверяем и platform: при запуске с reply-клавиатуры (KeyboardButton) initData тоже бывает пустым,
  // а это как раз режим, в котором работает sendData().
  var IS_TG = !!tg && (!!tg.initData || (!!tg.platform && tg.platform !== 'unknown'));

  function tgSupports(version) {
    return IS_TG && typeof tg.isVersionAtLeast === 'function' && tg.isVersionAtLeast(version);
  }

  var haptic = {
    impact: function (style) { if (tgSupports('6.1')) tg.HapticFeedback.impactOccurred(style || 'light'); },
    notify: function (type) { if (tgSupports('6.1')) tg.HapticFeedback.notificationOccurred(type); },
    select: function () { if (tgSupports('6.1')) tg.HapticFeedback.selectionChanged(); }
  };

  /* ───────────────────────── Хранилище ───────────────────────── */

  var KEYS = {
    cart: 'zp.cart.v1',
    promo: 'zp.promo.v1',
    profile: 'zp.profile.v1',
    theme: 'zp.theme',
    banner: 'zp.banner.closed'
  };

  var store = {
    get: function (key, fallback) {
      try {
        var raw = window.localStorage.getItem(key);
        return raw == null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* приватный режим и т.п. */ }
    }
  };

  /* ───────────────────────── Состояние ───────────────────────── */

  var SCREEN_ORDER = ['catalog', 'cart', 'checkout', 'success'];

  var state = {
    screen: 'catalog',
    history: [],
    scroll: {},
    category: 'all',
    query: '',
    cart: loadCart(),
    promo: store.get(KEYS.promo, '') || '',
    sheet: null, // { productId, options, qty }
    triedSubmit: false,
    submitting: false
  };

  function loadCart() {
    var raw = store.get(KEYS.cart, []);
    var cart = [];
    if (!Array.isArray(raw)) return cart;
    raw.forEach(function (line) {
      var p = line && L.findProduct(M, line.productId);
      var qty = Math.min(99, Math.max(0, parseInt(line && line.qty, 10) || 0));
      if (!p || !qty) return;
      var options = L.normalizeOptions(p, line.options, M);
      var key = L.lineKey(p.id, options);
      var existing = findLine(cart, key);
      if (existing) existing.qty = Math.min(99, existing.qty + qty);
      else cart.push({ key: key, productId: p.id, options: options, qty: qty });
    });
    return cart;
  }

  function findLine(cart, key) {
    for (var i = 0; i < cart.length; i++) if (cart[i].key === key) return cart[i];
    return null;
  }

  /* ───────────────────────── Утилиты ───────────────────────── */

  var $ = function (id) { return document.getElementById(id); };
  var price = L.formatPrice;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function itemsWord(n) {
    return n + ' ' + L.pluralize(n, 'товар', 'товара', 'товаров');
  }

  function product(id) { return L.findProduct(M, id); }

  /** Перерисовывает контейнер и возвращает фокус на «ту же» кнопку (для клавиатуры и скринридеров). */
  function preserveFocus(container, render, fallbackSelector) {
    var active = document.activeElement;
    var selector = null;
    if (active && container.contains(active) && active.dataset && active.dataset.action) {
      selector = '[data-action="' + active.dataset.action + '"]';
      if (active.dataset.key) selector += '[data-key="' + CSS.escape(active.dataset.key) + '"]';
      if (active.dataset.id) selector += '[data-id="' + CSS.escape(active.dataset.id) + '"]';
    }
    render();
    if (selector) {
      var target = container.querySelector(selector) || (fallbackSelector && container.querySelector(fallbackSelector));
      if (target) target.focus({ preventScroll: true });
    }
  }

  var toastTimer = null;
  function toast(text) {
    var el = $('toast');
    el.textContent = text;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-visible'); }, 2000);
  }

  function bump(el) {
    el.classList.remove('bump');
    void el.offsetWidth; // перезапуск анимации
    el.classList.add('bump');
  }

  /* ───────────────────────── Иллюстрации ─────────────────────────
     Фотографий у демо-кофейни нет, поэтому каждая позиция рисуется SVG по параметрам из data.js. */

  var uidCounter = 0;
  function uid() { return 'zp' + (++uidCounter); }

  var ART = {
    shadow: function (cy, rx) {
      return '<ellipse cx="60" cy="' + cy + '" rx="' + rx + '" ry="' + (rx / 5).toFixed(1) + '" fill="rgba(60,30,10,.12)"/>';
    },

    plate: function () {
      return ART.shadow(101, 44) +
        '<ellipse cx="60" cy="97" rx="42" ry="10" fill="#fbf8f4"/>' +
        '<ellipse cx="60" cy="96" rx="31" ry="6.5" fill="rgba(80,50,20,.06)"/>';
    },

    steam: function (y) {
      y = y || 0;
      return '<g class="illo-steam" transform="translate(0 ' + y + ')" fill="none" stroke-width="3" stroke-linecap="round">' +
        '<path d="M50 38c-4-5 4-8 0-14"/><path d="M60 35c-4-6 4-9 0-16"/><path d="M70 38c-4-5 4-8 0-14"/></g>';
    },

    cup: function (a) {
      var id = uid();
      var body = 'M30 50h60c0 25-10 44-30 44S30 75 30 50z';
      var out = '';
      if (a.small) out += '<g transform="translate(60 74) scale(.8) translate(-60 -74)">';
      out += ART.shadow(101, 40);
      out += '<ellipse cx="60" cy="96" rx="38" ry="8.5" fill="' + (a.saucer || '#fbf8f4') + '"/>';
      out += '<ellipse cx="60" cy="95" rx="22" ry="4.2" fill="rgba(80,50,20,.07)"/>';
      out += '<path d="M87 58c13-3 19 6 15 14s-12 10-19 9" fill="none" stroke="' + a.cup + '" stroke-width="7" stroke-linecap="round"/>';
      out += '<clipPath id="' + id + '"><path d="' + body + '"/></clipPath>';
      out += '<path d="' + body + '" fill="' + a.cup + '"/>';
      out += '<g clip-path="url(#' + id + ')">';
      if (a.band) out += '<rect x="26" y="64" width="68" height="11" fill="' + a.band + '"/>';
      out += '<path d="M78 50c0 20-5 36-16 44 17-1 28-18 28-44z" fill="rgba(40,20,0,.07)"/>';
      out += '</g>';
      out += '<ellipse cx="60" cy="50" rx="30" ry="7.5" fill="' + (a.rim || '#efe7de') + '"/>';
      out += '<ellipse cx="60" cy="51" rx="25.5" ry="5.6" fill="' + a.liquid + '"/>';
      if (a.foam) out += '<ellipse cx="60" cy="51.3" rx="20" ry="4.1" fill="' + a.foam + '"/>';
      if (a.latte) {
        out += '<path d="M60 56C52 51 50 48 50 45.5A5.2 5.2 0 0 1 60 44A5.2 5.2 0 0 1 70 45.5C70 48 68 51 60 56Z" fill="' + a.liquid +
          '" transform="translate(60 51) scale(.62 .42) translate(-60 -50)"/>';
      }
      if (a.dots) {
        out += '<g fill="' + a.dots + '"><circle cx="54" cy="50" r=".9"/><circle cx="61" cy="52.5" r=".9"/><circle cx="66" cy="49.5" r=".9"/><circle cx="57" cy="53" r=".7"/><circle cx="63" cy="50" r=".7"/></g>';
      }
      if (a.marsh) {
        out += '<rect x="47" y="46" width="8" height="6" rx="2" fill="#fff" transform="rotate(-12 51 49)"/>' +
          '<rect x="58" y="47.5" width="8" height="6" rx="2" fill="#ffd6e2" transform="rotate(10 62 50)"/>' +
          '<rect x="66" y="45" width="7" height="5.5" rx="2" fill="#fff" transform="rotate(-6 69 48)"/>';
      }
      if (a.tag) {
        out += '<path d="M60 51C66 40 82 38 88 48L89 63" fill="none" stroke="#cdbfae" stroke-width="1.2"/>' +
          '<rect x="83" y="62" width="12" height="15" rx="2.5" fill="' + a.tag + '"/>' +
          '<circle cx="89" cy="66" r="1.4" fill="#fff"/>';
        out += '<circle cx="53" cy="50" r="2.3" fill="#ffcf5c"/><circle cx="57" cy="52.5" r="2.1" fill="#ffb238"/>' +
          '<path d="M64 48c3-3 7-2 8 0-3 2-6 2-8 0z" fill="#5f9a3c"/>';
      }
      if (a.garnish) {
        out += '<g transform="translate(83 48)"><circle r="10" fill="' + a.garnish + '"/><circle r="7.6" fill="' + a.garnish2 + '"/>' +
          '<path d="M0-7.6V7.6M-7.6 0H7.6M-5.4-5.4l10.8 10.8M5.4-5.4-5.4 5.4" stroke="' + a.garnish + '" stroke-width=".9" opacity=".7"/></g>' +
          '<rect x="44" y="34" width="4" height="22" rx="2" fill="#8a5432" transform="rotate(-24 46 45)"/>' +
          '<path d="M56 50l2-3 2 3 3 .5-2 2 .5 3-3.5-1.5-3.5 1.5.5-3-2-2z" fill="#6b3a24"/>';
      }
      out += ART.steam(a.small ? 4 : 0);
      if (a.small) out += '</g>';
      return out;
    },

    glass: function (a) {
      var id = uid();
      var outer = 'M36 22h48l-6 74a8 8 0 0 1-8 7H50a8 8 0 0 1-8-7z';
      var out = ART.shadow(104, 26);
      // соломинка рисуется до стакана — нижняя часть «тонет» в напитке
      out += '<path d="M73 6L64 92" stroke="' + a.straw + '" stroke-width="5" stroke-linecap="round"/>';
      out += '<clipPath id="' + id + '"><path d="' + outer + '"/></clipPath>';
      out += '<path d="' + outer + '" fill="rgba(255,255,255,.45)"/>';
      out += '<g clip-path="url(#' + id + ')">';
      out += '<rect x="30" y="' + (a.level || 36) + '" width="60" height="80" fill="' + a.liquid + '"/>';
      if (a.liquid2) {
        out += '<path d="M30 ' + a.split + 'c10 4 20-4 30 0s20 4 30 0V110H30z" fill="' + a.liquid2 + '"/>';
      }
      out += '<rect x="43" y="' + ((a.level || 36) + 3) + '" width="14" height="13" rx="3" fill="rgba(255,255,255,.5)" transform="rotate(-12 50 45)"/>';
      out += '<rect x="60" y="' + ((a.level || 36) + 9) + '" width="13" height="12" rx="3" fill="rgba(255,255,255,.42)" transform="rotate(14 66 52)"/>';
      out += '<rect x="50" y="' + ((a.level || 36) + 20) + '" width="12" height="11" rx="3" fill="rgba(255,255,255,.35)" transform="rotate(-6 56 62)"/>';
      out += '<rect x="40" y="24" width="4.5" height="72" rx="2.2" fill="rgba(255,255,255,.4)"/>';
      out += '</g>';
      out += '<path d="' + outer + '" fill="none" stroke="rgba(60,30,10,.16)" stroke-width="1.5"/>';
      out += '<ellipse cx="60" cy="22" rx="24" ry="3" fill="rgba(255,255,255,.7)" stroke="rgba(60,30,10,.14)" stroke-width="1.2"/>';
      if (a.garnish) {
        out += '<g transform="translate(36 26) rotate(-20)"><path d="M-12 0a12 12 0 0 1 24 0z" fill="' + a.garnish + '"/><path d="M-9 0a9 9 0 0 1 18 0z" fill="' + a.garnish2 + '"/>' +
          '<path d="M0 0V-9M0 0-6.4-6.4M0 0 6.4-6.4" stroke="' + a.garnish + '" stroke-width="1"/></g>';
      }
      if (a.leaf) {
        out += '<path d="M44 20c-2-9 6-14 12-12-1 7-6 12-12 12z" fill="' + a.leaf + '"/><path d="M47 18c2-3 5-6 8-8" stroke="rgba(255,255,255,.5)" stroke-width="1" fill="none"/>' +
          '<path d="M54 21c4-7 12-6 15-2-4 4-10 5-15 2z" fill="' + a.leaf + '" opacity=".85"/>';
      }
      if (a.berries) {
        out += '<circle cx="82" cy="20" r="6" fill="' + a.berries + '"/><circle cx="80" cy="18" r="1.4" fill="rgba(255,255,255,.55)"/>' +
          '<circle cx="78" cy="22" r=".9" fill="rgba(0,0,0,.2)"/><circle cx="84.5" cy="22.5" r=".9" fill="rgba(0,0,0,.2)"/>';
      }
      return out;
    },

    cake: function (a) {
      var out = ART.plate();
      var isCheese = a.variant === 'cheesecake';
      out += '<path d="M28 88V54a6 6 0 0 1 6-6h52a6 6 0 0 1 6 6v34z" fill="' + a.sponge + '"/>';
      if (isCheese) {
        out += '<rect x="28" y="80" width="64" height="9" fill="' + a.crust + '"/>';
        out += '<rect x="28" y="79" width="64" height="2" fill="rgba(80,40,10,.15)"/>';
      } else {
        out += '<rect x="28" y="62" width="64" height="5" fill="' + a.cream + '"/><rect x="28" y="75" width="64" height="5" fill="' + a.cream + '"/>';
        out += '<g fill="rgba(90,40,0,.18)"><circle cx="38" cy="70" r="1.2"/><circle cx="56" cy="71" r="1"/><circle cx="74" cy="70" r="1.3"/><circle cx="46" cy="84" r="1"/><circle cx="66" cy="84" r="1.2"/></g>';
      }
      out += '<rect x="80" y="48" width="12" height="41" fill="rgba(40,20,0,.07)"/>';
      if (isCheese) {
        out += '<path d="M28 56v-2a6 6 0 0 1 6-6h52a6 6 0 0 1 6 6v3c-3 0-3 7-6 7s-3-4-6-4-3 9-6 9-3-8-6-8-3 4-6 4-3-6-6-6-3 10-6 10-3-9-6-9-3 4-6 4-3-5-6-5-3 2-5 1z" fill="' + a.sauce + '"/>';
        out += '<circle cx="48" cy="45" r="5" fill="' + a.sauce + '"/><circle cx="46.5" cy="43.5" r="1.3" fill="rgba(255,255,255,.5)"/>';
        out += '<circle cx="62" cy="44" r="4.5" fill="#3f3a7a"/><circle cx="61" cy="42.5" r="1.1" fill="rgba(255,255,255,.45)"/>';
        out += '<path d="M66 41c4-6 10-5 12-2-4 3-8 4-12 2z" fill="#5f9a3c"/>';
      } else {
        out += '<path d="M28 56v-2a6 6 0 0 1 6-6h52a6 6 0 0 1 6 6v2c-4 0-4 6-8 6s-4-5-8-5-4 7-8 7-4-6-8-6-4 5-8 5-4-6-8-6-4 4-8 4z" fill="' + a.frost + '"/>';
        out += '<path d="M40 44c0-4 6-5 8-2 3-3 8-1 7 3-1 3-5 3-7 1-2 2-8 2-8-2z" fill="' + a.top + '"/>';
        out += '<path d="M62 44c0-4 6-5 8-2 3-3 8-1 7 3-1 3-5 3-7 1-2 2-8 2-8-2z" fill="' + a.top + '"/>';
        out += '<rect x="54" y="38" width="5" height="9" rx="2.5" fill="#f08a2c" transform="rotate(20 56 42)"/><path d="M57 37l2-4 2 3" stroke="#5f9a3c" stroke-width="1.6" fill="none" stroke-linecap="round"/>';
      }
      return out;
    },

    croissant: function (a) {
      var out = ART.plate();
      out += '<g transform="translate(0 6)">';
      out += '<ellipse cx="30" cy="76" rx="11" ry="8" transform="rotate(-38 30 76)" fill="' + a.dark + '"/>';
      out += '<ellipse cx="90" cy="76" rx="11" ry="8" transform="rotate(38 90 76)" fill="' + a.dark + '"/>';
      out += '<ellipse cx="42" cy="65" rx="15" ry="12.5" transform="rotate(-28 42 65)" fill="' + a.mid + '"/>';
      out += '<ellipse cx="78" cy="65" rx="15" ry="12.5" transform="rotate(28 78 65)" fill="' + a.mid + '"/>';
      out += '<ellipse cx="60" cy="61" rx="19" ry="16.5" fill="' + a.light + '"/>';
      out += '<g fill="none" stroke="' + a.dark + '" stroke-width="2" stroke-linecap="round" opacity=".45">' +
        '<path d="M50 47c4 8 4 18 0 27"/><path d="M70 47c-4 8-4 18 0 27"/><path d="M34 57c3 5 4 11 2 17"/><path d="M86 57c-3 5-4 11-2 17"/></g>';
      out += '<g fill="#f7ecdc">' +
        '<ellipse cx="55" cy="52" rx="3.4" ry="1.6" transform="rotate(-25 55 52)"/><ellipse cx="64" cy="55" rx="3.4" ry="1.6" transform="rotate(20 64 55)"/>' +
        '<ellipse cx="59" cy="60" rx="3.2" ry="1.5" transform="rotate(-5 59 60)"/><ellipse cx="46" cy="60" rx="3" ry="1.4" transform="rotate(30 46 60)"/>' +
        '<ellipse cx="73" cy="61" rx="3" ry="1.4" transform="rotate(-30 73 61)"/><ellipse cx="66" cy="66" rx="2.8" ry="1.3" transform="rotate(10 66 66)"/></g>';
      out += '<g fill="#fff" opacity=".8"><circle cx="52" cy="57" r=".9"/><circle cx="62" cy="50" r=".9"/><circle cx="68" cy="58" r=".8"/><circle cx="57" cy="65" r=".8"/></g>';
      out += '</g>';
      return out;
    },

    cookie: function (a) {
      var out = ART.shadow(96, 34);
      out += '<path d="M60 30c9 0 12 2 18 5s10 9 11 16 2 12-2 19-9 12-16 14-14 3-21 1-12-5-17-11-6-12-5-19 3-12 9-17 14-8 23-8z" fill="' + a.edge + '"/>';
      out += '<circle cx="60" cy="62" r="26" fill="' + a.dough + '"/>';
      out += '<g fill="' + a.chips + '">' +
        '<path d="M48 48l5-1 1 4-4 2z"/><path d="M66 46l5 1-1 5-5-1z"/><path d="M72 62l5 2-2 4-4-2z"/><path d="M52 66l5 0 0 5-5 0z"/>' +
        '<path d="M61 75l4-1 2 4-4 2z"/><path d="M42 61l3-2 3 3-3 3z"/><path d="M60 57l3 1-1 3-3-1z"/></g>';
      out += '<g fill="#fff" opacity=".9"><circle cx="56" cy="52" r="1"/><circle cx="68" cy="70" r="1"/><circle cx="46" cy="70" r=".8"/></g>';
      out += '<path d="M42 46c4-6 10-9 16-10" stroke="rgba(255,255,255,.35)" stroke-width="3" fill="none" stroke-linecap="round"/>';
      return out;
    },

    gingerbread: function (a) {
      var out = ART.shadow(102, 30);
      out += '<g stroke="' + a.dough + '" stroke-width="15" stroke-linecap="round" fill="none">' +
        '<path d="M38 58h44"/><path d="M53 76 45 95"/><path d="M67 76l8 19"/></g>';
      out += '<rect x="46" y="44" width="28" height="40" rx="12" fill="' + a.dough + '"/>';
      out += '<circle cx="60" cy="33" r="14" fill="' + a.dough + '"/>';
      out += '<g fill="none" stroke="' + a.icing + '" stroke-width="2" stroke-linecap="round">' +
        '<path d="M34 54l2 4 2-4 2 4"/><path d="M80 54l2 4 2-4 2 4"/><path d="M41 92l3 3 3-3 3 3"/><path d="M70 92l3 3 3-3 3 3"/>' +
        '<path d="M54 37c3 3 9 3 12 0"/></g>';
      out += '<g fill="' + a.icing + '"><circle cx="55" cy="30" r="2"/><circle cx="65" cy="30" r="2"/></g>';
      out += '<g fill="' + a.buttons + '"><circle cx="60" cy="54" r="3"/><circle cx="60" cy="64" r="3"/><circle cx="60" cy="74" r="3"/></g>';
      return out;
    },

    bowl: function (a) {
      var out = ART.shadow(101, 38);
      var tops = a.toppings || [];
      out += '<path d="M22 60h76c0 23-17 39-38 39S22 83 22 60z" fill="' + a.bowl + '"/>';
      out += '<path d="M80 62c-2 16-10 28-22 34 22 0 38-14 40-34z" fill="rgba(0,0,0,.08)"/>';
      out += '<path d="M28 74c10 4 54 4 64 0" stroke="rgba(255,255,255,.35)" stroke-width="2.4" fill="none"/>';
      out += '<ellipse cx="60" cy="60" rx="38" ry="9" fill="' + a.bowl + '"/>';
      out += '<ellipse cx="60" cy="59.5" rx="34" ry="7" fill="' + a.content + '"/>';
      if (a.granola) {
        out += '<g fill="' + a.granola + '"><rect x="36" y="55" width="7" height="5" rx="2"/><rect x="44" y="58" width="6" height="4" rx="2"/><rect x="74" y="56" width="7" height="5" rx="2"/><rect x="80" y="59" width="5" height="4" rx="2"/><rect x="40" y="61" width="5" height="3" rx="1.5"/></g>';
      }
      var pos = [[50, 57], [58, 60], [66, 56], [72, 61], [56, 54], [44, 61]];
      tops.forEach(function (c, i) {
        var p = pos[i % pos.length];
        if (c === '#f5d77a' || c === '#f5a623') {
          out += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4" fill="' + c + '"/><circle cx="' + p[0] + '" cy="' + p[1] + '" r="1.6" fill="rgba(255,255,255,.55)"/>';
        } else {
          out += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.4" fill="' + c + '"/><circle cx="' + (p[0] - 1) + '" cy="' + (p[1] - 1.2) + '" r=".9" fill="rgba(255,255,255,.55)"/>';
        }
      });
      out += '<path d="M62 50c3-5 9-5 11-2-3 3-8 4-11 2z" fill="#5f9a3c"/>';
      return out;
    },

    toast: function (a) {
      var out = ART.plate();
      out += '<path d="M33 92V56c-9-2-11-17 1-21 9-3 17 2 26 0 9 2 17-3 26 0 12 4 10 19 1 21v36z" fill="' + a.crust + '"/>';
      out += '<path d="M38 88V54c-6-1-7-12 1-14 7-2 14 2 21 0 7 2 14-2 21 0 8 2 7 13 1 14v34z" fill="' + a.crumb + '"/>';
      out += '<path d="M38 60c6-6 14-4 18-8s12-6 18-2 9 8 8 12c-1 7-6 9-12 9s-10 4-18 3-15-6-14-14z" fill="' + a.avocado + '"/>';
      out += '<g stroke="rgba(60,100,20,.35)" stroke-width="1.4" fill="none"><path d="M46 58c2 4 2 8 0 12"/><path d="M56 56c2 4 2 9 0 13"/><path d="M75 56c2 4 2 9 0 13"/></g>';
      out += '<path d="M54 62c0-7 7-11 13-10s9 6 7 11-8 8-13 7-7-3-7-8z" fill="#fffdf6"/>';
      out += '<circle cx="64" cy="62" r="5.5" fill="#f6a623"/><circle cx="62.5" cy="60.5" r="1.6" fill="rgba(255,255,255,.6)"/>';
      out += '<g fill="#2f2a26" opacity=".55"><circle cx="46" cy="64" r=".8"/><circle cx="50" cy="58" r=".8"/><circle cx="76" cy="66" r=".8"/><circle cx="80" cy="58" r=".8"/><circle cx="58" cy="72" r=".8"/></g>';
      out += '<g fill="#5f9a3c"><path d="M74 52c2-4 6-4 7-2-2 2-5 3-7 2z"/><path d="M42 68c-1-4 2-6 4-5-1 2-2 4-4 5z"/></g>';
      return out;
    },

    syrniki: function (a) {
      var out = ART.plate();
      [86, 74, 62].forEach(function (y, i) {
        var dx = i === 1 ? 3 : (i === 2 ? -2 : 0);
        out += '<ellipse cx="' + (60 + dx) + '" cy="' + (y + 5) + '" rx="27" ry="9" fill="' + a.side + '"/>';
        out += '<rect x="' + (33 + dx) + '" y="' + y + '" width="54" height="5" fill="' + a.side + '"/>';
        out += '<ellipse cx="' + (60 + dx) + '" cy="' + y + '" rx="27" ry="9" fill="' + a.top + '"/>';
        out += '<ellipse cx="' + (54 + dx) + '" cy="' + (y - 2) + '" rx="10" ry="3" fill="rgba(255,255,255,.25)"/>';
      });
      out += '<path d="M46 60c-2-6 4-10 9-9 2-5 11-5 13 0 6-1 9 6 5 9-4 3-23 4-27 0z" fill="' + a.cream + '"/>';
      out += '<path d="M54 53c2-2 6-2 8 0" stroke="rgba(0,0,0,.06)" stroke-width="2" fill="none"/>';
      out += '<circle cx="66" cy="50" r="4.6" fill="' + a.berries + '"/><circle cx="64.6" cy="48.6" r="1.2" fill="rgba(255,255,255,.55)"/>';
      out += '<circle cx="74" cy="56" r="3.8" fill="' + a.berries + '"/><circle cx="52" cy="50" r="3.6" fill="#3f3a7a"/>';
      out += '<path d="M58 47c2-5 8-6 10-3-3 3-7 4-10 3z" fill="#5f9a3c"/>';
      return out;
    }
  };

  function illustration(p, cls) {
    var a = p.art;
    var draw = ART[a.kind] || ART.cup;
    return '<svg class="illo ' + (cls || '') + '" viewBox="0 0 120 120" aria-hidden="true" focusable="false">' +
      '<circle cx="60" cy="62" r="46" fill="' + a.tint + '" class="illo-halo"/>' + draw(a) + '</svg>';
  }

  /* ───────────────────────── Корзина ───────────────────────── */

  function saveCart() {
    store.set(KEYS.cart, state.cart.map(function (l) { return { productId: l.productId, options: l.options, qty: l.qty }; }));
  }

  function productQty(productId) {
    return state.cart.reduce(function (s, l) { return s + (l.productId === productId ? l.qty : 0); }, 0);
  }

  function lastLineOf(productId) {
    for (var i = state.cart.length - 1; i >= 0; i--) if (state.cart[i].productId === productId) return state.cart[i];
    return null;
  }

  function addToCart(productId, options, qty) {
    var p = product(productId);
    if (!p) return;
    var opts = L.normalizeOptions(p, options, M);
    var key = L.lineKey(p.id, opts);
    var line = findLine(state.cart, key);
    if (line) line.qty = Math.min(99, line.qty + (qty || 1));
    else state.cart.push({ key: key, productId: p.id, options: opts, qty: Math.min(99, qty || 1) });
    haptic.impact('light');
    commitCart();
  }

  function changeLineQty(key, delta) {
    var line = findLine(state.cart, key);
    if (!line) return;
    line.qty = Math.min(99, line.qty + delta);
    if (line.qty <= 0) state.cart = state.cart.filter(function (l) { return l.key !== key; });
    haptic.select();
    commitCart();
  }

  function removeLine(key) {
    state.cart = state.cart.filter(function (l) { return l.key !== key; });
    haptic.impact('medium');
    commitCart();
  }

  function commitCart() {
    saveCart();
    if (!state.cart.length && state.promo) setPromo('');
    updateCardActions();
    renderHeaderCart();
    if (state.screen === 'cart') renderCart();
    if (state.screen === 'checkout') {
      if (!state.cart.length) { goBack(); return; }
      renderCheckoutSummary();
    }
    updateChrome();
  }

  function totals(method) {
    return L.calcTotals(state.cart, M, { promoCode: state.promo, method: method || 'pickup' });
  }

  function setPromo(code) {
    state.promo = code;
    store.set(KEYS.promo, code);
  }

  /* ───────────────────────── Каталог ───────────────────────── */

  function renderChips() {
    var cats = [{ id: 'all', name: 'Все' }].concat(M.categories);
    $('chips').innerHTML = cats.map(function (c) {
      var active = !state.query && state.category === c.id;
      return '<button type="button" class="chip' + (active ? ' is-active' : '') + '" data-action="chip" data-cat="' + c.id +
        '" aria-pressed="' + active + '">' + esc(c.name) + '</button>';
    }).join('');
  }

  function cardHTML(p, index) {
    return '<article class="card" style="--i:' + Math.min(index, 10) + '">' +
      '<button type="button" class="card__open" data-action="open-product" data-id="' + p.id + '" aria-label="' + esc(p.name) + ', подробнее">' +
        '<span class="card__illo" style="--tint:' + p.art.tint + '">' + illustration(p) +
          (p.badge ? '<span class="tag tag--' + (p.badge === 'Сезон' ? 'season' : 'hit') + '">' + esc(p.badge) + '</span>' : '') +
        '</span>' +
        '<span class="card__body"><span class="card__name">' + esc(p.name) + '</span><span class="card__desc">' + esc(p.desc) + '</span></span>' +
      '</button>' +
      '<div class="card__foot">' +
        '<span class="card__price">' + (p.sizes ? '<small>от</small> ' : '') + price(p.price) + '</span>' +
        '<div class="card__action" data-card-action="' + p.id + '"></div>' +
      '</div>' +
    '</article>';
  }

  function normalizeSearch(s) {
    return String(s || '').toLowerCase().replace(/ё/g, 'е').trim();
  }

  function renderCatalog() {
    var list = $('catalogList');
    var q = normalizeSearch(state.query);
    var html = '';

    if (q) {
      var found = M.products.filter(function (p) {
        return normalizeSearch(p.name + ' ' + p.desc).indexOf(q) !== -1;
      });
      if (found.length) {
        html = '<p class="results-note">Найдено: ' + found.length + '</p><div class="grid">' + found.map(cardHTML).join('') + '</div>';
      } else {
        html = '<div class="empty empty--inline"><p class="empty__title">Ничего не нашлось</p>' +
          '<p class="empty__text">Попробуйте «латте», «чизкейк» или «сырники»</p>' +
          '<button type="button" class="btn btn--tonal" data-action="search-clear">Сбросить поиск</button></div>';
      }
    } else {
      var cats = state.category === 'all' ? M.categories : M.categories.filter(function (c) { return c.id === state.category; });
      html = cats.map(function (c) {
        var items = M.products.filter(function (p) { return p.cat === c.id; });
        return '<section class="cat-section" aria-labelledby="cat-' + c.id + '">' +
          '<h2 class="cat-section__title" id="cat-' + c.id + '">' + esc(c.name) + '</h2>' +
          '<div class="grid">' + items.map(cardHTML).join('') + '</div></section>';
      }).join('');
    }
    list.innerHTML = html;
    updateCardActions(true);
  }

  /** После смены категории/поиска показываем начало списка, если пользователь уже прокрутил ниже. */
  function scrollCatalogToList() {
    var screen = $('screenCatalog');
    var top = $('catalogList').offsetTop - document.querySelector('.catalog-sticky').offsetHeight - 8;
    if (screen.scrollTop > top) screen.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }

  function renderCardAction(el, productId) {
    var p = product(productId);
    var qty = productQty(productId);
    var mode = qty > 0 ? 'stepper' : 'add';

    if (el.dataset.mode === mode && mode === 'stepper') {
      var q = el.querySelector('.stepper__qty');
      if (q.textContent !== String(qty)) { q.textContent = qty; bump(q); }
      return;
    }
    if (el.dataset.mode === mode) return;
    el.dataset.mode = mode;

    preserveFocus(el, function () {
      if (mode === 'add') {
        el.innerHTML = '<button type="button" class="add-btn" data-action="add" data-id="' + p.id + '" aria-label="Добавить «' + esc(p.name) + '» в корзину">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>';
      } else {
        el.innerHTML = '<div class="stepper stepper--card" role="group" aria-label="Количество «' + esc(p.name) + '»">' +
          '<button type="button" class="stepper__btn" data-action="dec-product" data-id="' + p.id + '" aria-label="Убрать одну порцию">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>' +
          '<span class="stepper__qty" aria-live="polite">' + qty + '</span>' +
          '<button type="button" class="stepper__btn" data-action="inc-product" data-id="' + p.id + '" aria-label="Добавить ещё одну порцию">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>' +
        '</div>';
      }
    }, '[data-action="inc-product"], [data-action="add"]'); // «+» ↔ степпер: фокус остаётся на «плюсе»
  }

  function updateCardActions(force) {
    var nodes = document.querySelectorAll('[data-card-action]');
    for (var i = 0; i < nodes.length; i++) {
      if (force) delete nodes[i].dataset.mode;
      renderCardAction(nodes[i], nodes[i].getAttribute('data-card-action'));
    }
  }

  function renderHeaderCart() {
    var count = L.cartCount(state.cart);
    var badge = $('headerCartCount');
    var prev = badge.textContent;
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.hidden = count === 0;
    $('headerCartBtn').setAttribute('aria-label', count ? 'Корзина, ' + itemsWord(count) : 'Корзина, пусто');
    if (count && prev !== badge.textContent) bump(badge);
  }

  /* ───────────────────────── Карточка товара (sheet) ───────────────────────── */

  var lastFocus = null;
  var sheetTimer = null;

  function openSheet(productId) {
    var p = product(productId);
    if (!p) return;
    clearTimeout(sheetTimer);
    state.sheet = { productId: p.id, options: L.normalizeOptions(p, {}, M), qty: 1 };
    lastFocus = document.activeElement;

    $('sheetIllo').innerHTML = illustration(p, 'illo--large');
    $('sheetIllo').style.setProperty('--tint', p.art.tint);
    $('sheetTitle').textContent = p.name;
    $('sheetMeta').textContent = p.meta || '';
    $('sheetDesc').textContent = p.about || p.desc;
    $('sheetOptions').innerHTML = optionsHTML(p);
    $('sheetBody').scrollTop = 0;
    updateSheetPrice();

    var sheet = $('sheet');
    var backdrop = $('sheetBackdrop');
    sheet.hidden = false;
    backdrop.hidden = false;
    $('screens').inert = true;
    $('bottomBar').inert = true;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        sheet.classList.add('is-open');
        backdrop.classList.add('is-open');
      });
    });
    setTimeout(function () { $('sheetClose').focus({ preventScroll: true }); }, 60);
    haptic.select();
    updateChrome();
  }

  function closeSheet() {
    if (!state.sheet) return;
    state.sheet = null;
    var sheet = $('sheet');
    var backdrop = $('sheetBackdrop');
    sheet.classList.remove('is-open');
    backdrop.classList.remove('is-open');
    $('screens').inert = false;
    $('bottomBar').inert = false;
    sheetTimer = setTimeout(function () { sheet.hidden = true; backdrop.hidden = true; }, 320);
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    updateChrome();
  }

  function optionsHTML(p) {
    var html = '';
    if (p.sizes) {
      html += '<fieldset class="opt-group"><legend class="opt-group__title">Объём</legend><div class="segmented segmented--3">' +
        M.sizes.map(function (s, i) {
          return '<label class="segmented__item"><input type="radio" name="size" value="' + s.id + '"' + (i === 0 ? ' checked' : '') + '>' +
            '<span><b>' + s.id + '</b><small>' + s.volume + (s.price ? ' · +' + s.price + ' ₽' : '') + '</small></span></label>';
        }).join('') + '</div></fieldset>';
    }
    if (p.milk) {
      html += '<fieldset class="opt-group"><legend class="opt-group__title">Молоко</legend><div class="radio-list">' +
        M.milks.map(function (m, i) {
          return '<label class="radio-row radio-row--compact"><input type="radio" name="milk" value="' + m.id + '"' + (i === 0 ? ' checked' : '') + '>' +
            '<span class="radio-row__box"><span class="radio-row__dot" aria-hidden="true"></span><span class="radio-row__text">' + m.name + '</span>' +
            '<span class="radio-row__price">' + (m.price ? '+' + price(m.price) : 'бесплатно') + '</span></span></label>';
        }).join('') + '</div></fieldset>';
    }
    if (p.syrups) {
      html += '<fieldset class="opt-group"><legend class="opt-group__title">Сироп <span class="opt-group__hint">— можно несколько, +' + M.syrups[0].price + ' ₽ за каждый</span></legend>' +
        '<div class="check-chips">' +
        M.syrups.map(function (s) {
          return '<label class="check-chip"><input type="checkbox" name="syrup" value="' + s.id + '">' +
            '<span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' + s.name + '</span></label>';
        }).join('') + '</div></fieldset>';
    }
    if (!html) {
      html = '<p class="opt-empty">Подаём как есть — без дополнительных опций.</p>';
    }
    return html;
  }

  function readSheetOptions() {
    var root = $('sheetOptions');
    var size = root.querySelector('input[name="size"]:checked');
    var milk = root.querySelector('input[name="milk"]:checked');
    var syrups = Array.prototype.map.call(root.querySelectorAll('input[name="syrup"]:checked'), function (i) { return i.value; });
    return { size: size && size.value, milk: milk && milk.value, syrups: syrups };
  }

  function updateSheetPrice() {
    var s = state.sheet;
    if (!s) return;
    var p = product(s.productId);
    var unit = L.unitPrice(p, s.options, M);
    var priceEl = $('sheetPrice');
    var text = price(unit * s.qty);
    if (priceEl.textContent !== text) {
      priceEl.textContent = text;
      bump(priceEl);
    }
    $('sheetQty').textContent = s.qty;
    $('sheetDec').disabled = s.qty <= 1;
    $('sheetInc').disabled = s.qty >= 99;
    $('sheetAddBtn').setAttribute('aria-label', 'Добавить в корзину за ' + text);
  }

  /* ───────────────────────── Экран корзины ───────────────────────── */

  function renderCart() {
    var empty = !state.cart.length;
    $('cartEmpty').hidden = !empty;
    $('cartContent').hidden = empty;
    $('cartClear').hidden = empty;
    if (empty) return;

    var list = $('cartList');
    preserveFocus(list, function () {
      list.innerHTML = state.cart.map(function (line) {
        var p = product(line.productId);
        var unit = L.unitPrice(p, line.options, M);
        var opts = L.describeOptions(p, line.options, M);
        var k = esc(line.key);
        return '<li class="cart-item" data-line="' + k + '">' +
          '<div class="cart-item__illo" style="--tint:' + p.art.tint + '">' + illustration(p) + '</div>' +
          '<div class="cart-item__info">' +
            '<p class="cart-item__name">' + esc(p.name) + '</p>' +
            (opts.length ? '<p class="cart-item__opts">' + esc(opts.join(' · ')) + '</p>' : '') +
            '<p class="cart-item__price">' + price(unit * line.qty) + (line.qty > 1 ? ' <small>' + line.qty + ' × ' + price(unit) + '</small>' : '') + '</p>' +
          '</div>' +
          '<div class="cart-item__side">' +
            '<button type="button" class="icon-btn icon-btn--sm cart-item__remove" data-action="cart-remove" data-key="' + k + '" aria-label="Удалить «' + esc(p.name) + '»">' +
              '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
            '<div class="stepper stepper--sm" role="group" aria-label="Количество «' + esc(p.name) + '»">' +
              '<button type="button" class="stepper__btn" data-action="cart-dec" data-key="' + k + '" aria-label="Уменьшить">' +
                '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>' +
              '<span class="stepper__qty">' + line.qty + '</span>' +
              '<button type="button" class="stepper__btn" data-action="cart-inc" data-key="' + k + '" aria-label="Увеличить"' + (line.qty >= 99 ? ' disabled' : '') + '>' +
                '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>' +
            '</div>' +
          '</div>' +
        '</li>';
      }).join('');
    });

    var t = totals();
    $('cartCountText').textContent = itemsWord(t.count);
    $('cartSubtotal').textContent = price(t.subtotal);
    $('cartDiscountRow').hidden = !t.discount;
    $('cartDiscount').textContent = '−' + price(t.discount);
    $('cartTotal').textContent = price(t.goods);
    renderPromo(t);
  }

  function renderPromo(t) {
    var input = $('promoInput');
    var btn = $('promoApply');
    var msg = $('promoMsg');
    if (t.promo.valid) {
      input.value = t.promo.code;
      input.readOnly = true;
      btn.textContent = 'Убрать';
      btn.dataset.action = 'promo-remove';
      msg.className = 'promo__msg is-ok';
      msg.textContent = 'Промокод применён: скидка ' + t.promo.percent + '% (−' + price(t.discount) + ')';
    } else {
      input.readOnly = false;
      btn.textContent = 'Применить';
      btn.dataset.action = 'promo-apply';
      if (msg.classList.contains('is-ok')) { msg.textContent = ''; msg.className = 'promo__msg'; }
    }
  }

  function applyPromoFromInput() {
    var input = $('promoInput');
    var msg = $('promoMsg');
    var code = input.value;
    if (!L.normalizePromoCode(code)) {
      msg.className = 'promo__msg is-error';
      msg.textContent = 'Введите промокод';
      input.focus();
      return;
    }
    var res = L.applyPromo(code, L.cartSubtotal(state.cart, M), M.promos);
    if (res.valid) {
      setPromo(res.code);
      haptic.notify('success');
      renderCart();
      updateChrome();
    } else {
      setPromo('');
      haptic.notify('error');
      msg.className = 'promo__msg is-error';
      msg.textContent = 'Такого промокода нет. Для демо попробуйте ДЕМО10';
      input.classList.remove('shake');
      void input.offsetWidth;
      input.classList.add('shake');
    }
  }

  /* ───────────────────────── Оформление ───────────────────────── */

  var form = null;
  var phoneDigits = '';

  function initCheckout() {
    form = $('checkoutForm');
    $('pickupPoints').innerHTML = M.pickupPoints.map(function (pt, i) {
      return '<label class="point"><input type="radio" name="point" value="' + pt.id + '"' + (i === 0 ? ' checked' : '') + '>' +
        '<span class="point__box"><span class="radio-row__dot" aria-hidden="true"></span>' +
        '<span class="point__text"><b>' + esc(pt.name) + '</b><span>' + esc(pt.address) + '</span><small>' + esc(pt.hours) + '</small></span></span></label>';
    }).join('');

    var profile = store.get(KEYS.profile, {}) || {};
    var tgUser = IS_TG && tg.initDataUnsafe && tg.initDataUnsafe.user;
    $('nameInput').value = profile.name || (tgUser ? tgUser.first_name : '') || '';
    if (profile.phone) {
      $('phoneInput').value = L.formatPhone(profile.phone);
      phoneDigits = L.normalizePhoneDigits(profile.phone);
    }
    if (profile.address) $('addressInput').value = profile.address;
    if (profile.point && form.querySelector('input[name="point"][value="' + profile.point + '"]')) {
      form.querySelector('input[name="point"][value="' + profile.point + '"]').checked = true;
    }
    if (profile.method === 'delivery') $('methodDelivery').checked = true;

    form.addEventListener('change', onFormChange);
    form.addEventListener('input', onFormInput);
    form.addEventListener('submit', function (e) { e.preventDefault(); submitOrder(); });
    $('phoneInput').addEventListener('input', onPhoneInput);
  }

  function readForm() {
    var el = form.elements;
    return {
      method: el.method.value,
      point: el.point ? el.point.value : '',
      timeMode: el.timeMode.value,
      time: $('timeInput').value,
      address: $('addressInput').value,
      name: $('nameInput').value,
      phone: $('phoneInput').value,
      comment: $('commentInput').value,
      pay: el.pay.value
    };
  }

  function syncFormBlocks() {
    var f = readForm();
    var isPickup = f.method === 'pickup';
    $('pickupBlock').hidden = !isPickup;
    $('deliveryBlock').hidden = isPickup;
    $('timeField').hidden = f.timeMode !== 'scheduled';
    $('asapHint').hidden = f.timeMode === 'scheduled';
    var count = $('commentInput').value.length;
    $('commentCount').textContent = count + '/300';
  }

  function renderCheckout() {
    syncFormBlocks();
    renderCheckoutSummary();
    if (state.triedSubmit) showErrors(L.validateCheckout(readForm(), M));
  }

  function renderCheckoutSummary() {
    var method = form.elements.method.value;
    var t = totals(method);
    $('coCountText').textContent = itemsWord(t.count);
    $('coSubtotal').textContent = price(t.subtotal);
    $('coDiscountRow').hidden = !t.discount;
    $('coDiscount').textContent = '−' + price(t.discount);
    $('coDeliveryRow').hidden = method !== 'delivery';
    $('coDelivery').textContent = t.delivery ? price(t.delivery) : 'бесплатно';
    $('coTotal').textContent = price(t.total);

    var hint = $('deliveryHintText');
    var progress = Math.min(100, Math.round(t.goods / M.delivery.freeFrom * 100));
    $('deliveryProgress').style.width = progress + '%';
    $('deliveryHint').classList.toggle('is-free', !t.freeDeliveryLeft);
    hint.textContent = t.freeDeliveryLeft
      ? 'Доставка ' + price(M.delivery.fee) + '. Добавьте ещё ' + price(t.freeDeliveryLeft) + ' — и доставим бесплатно'
      : 'Доставка бесплатная · привезём за ' + M.delivery.eta;
  }

  function onFormChange(e) {
    var name = e.target.name;
    if (name === 'method' || name === 'timeMode' || name === 'point' || name === 'pay') haptic.select();
    syncFormBlocks();
    if (name === 'method') {
      renderCheckoutSummary();
      updateChrome();
    }
    if (state.triedSubmit) showErrors(L.validateCheckout(readForm(), M));
  }

  function onFormInput(e) {
    if (e.target.id === 'commentInput') syncFormBlocks();
    if (state.triedSubmit && e.target.id !== 'phoneInput') showErrors(L.validateCheckout(readForm(), M));
  }

  function onPhoneInput(e) {
    var input = e.target;
    var digits = L.normalizePhoneDigits(input.value);
    // Удалили символ маски (скобку/дефис) — цифры не изменились; удаляем последнюю цифру,
    // иначе маска вернёт символ обратно и курсор «застрянет».
    if (e.inputType && e.inputType.indexOf('delete') === 0 && digits === phoneDigits && digits.length) {
      digits = digits.slice(0, -1);
    }
    if (digits === '7' && e.inputType && e.inputType.indexOf('delete') === 0) digits = '';
    phoneDigits = digits;
    input.value = L.formatPhone(digits);
    try { input.setSelectionRange(input.value.length, input.value.length); } catch (err) { /* type=tel в старых WebView */ }
    if (state.triedSubmit) showErrors(L.validateCheckout(readForm(), M));
  }

  var FIELD_INPUT = {
    name: 'nameInput', phone: 'phoneInput', address: 'addressInput', time: 'timeInput', comment: 'commentInput',
    point: 'pickupPoints', pay: 'payCash', method: 'methodPickup'
  };

  function showErrors(errors) {
    Object.keys(FIELD_INPUT).forEach(function (field) {
      var err = $('err-' + field);
      var msg = errors[field] || '';
      var wasHidden = err.hidden;
      err.textContent = msg;
      err.hidden = !msg;
      if (msg && wasHidden) { err.classList.remove('shake'); void err.offsetWidth; err.classList.add('shake'); }
      var input = $(FIELD_INPUT[field]);
      if (input && /INPUT|TEXTAREA/.test(input.tagName) && input.type !== 'radio') {
        if (msg) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
      }
    });
  }

  function focusFirstError(errors) {
    var order = ['method', 'point', 'time', 'address', 'name', 'phone', 'comment', 'pay'];
    for (var i = 0; i < order.length; i++) {
      if (!errors[order[i]]) continue;
      var el = $(FIELD_INPUT[order[i]]);
      if (el && el.id === 'pickupPoints') el = el.querySelector('input');
      if (el) {
        el.focus({ preventScroll: true });
        (el.closest('.field, fieldset') || el).scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }
  }

  function makeOrderId() {
    var n = String(Date.now() % 100000);
    while (n.length < 5) n = '0' + n;
    return 'ЗП-' + n;
  }

  function submitOrder() {
    if (state.submitting || !state.cart.length) return;
    var data = readForm();
    var errors = L.validateCheckout(data, M);
    state.triedSubmit = true;
    showErrors(errors);
    if (Object.keys(errors).length) {
      haptic.notify('error');
      focusFirstError(errors);
      toast('Проверьте поля формы');
      return;
    }

    store.set(KEYS.profile, {
      name: data.name.trim(),
      phone: L.normalizePhoneDigits(data.phone),
      address: data.address.trim(),
      point: data.point,
      method: data.method
    });

    var order = L.buildOrder(state.cart, M, data, {
      id: makeOrderId(),
      created: new Date().toISOString(),
      promoCode: state.promo
    });

    state.submitting = true;
    updateChrome();

    if (IS_TG) {
      var payload = JSON.stringify(order);
      // Лимит sendData — 4096 байт. Для очень большого заказа убираем названия (бот знает их по id).
      if (L.byteLength(payload) > 4096) {
        payload = JSON.stringify(Object.assign({}, order, {
          items: order.items.map(function (it) { var c = Object.assign({}, it); delete c.name; return c; })
        }));
      }
      if (L.byteLength(payload) > 4096) {
        state.submitting = false;
        updateChrome();
        haptic.notify('error');
        tg.showAlert('Заказ слишком большой для отправки. Уменьшите количество позиций.');
        return;
      }
      haptic.notify('success');
      try {
        // Работает только если Mini App открыт кнопкой reply-клавиатуры: клиент отправит
        // данные боту (message.web_app_data) и закроет приложение.
        tg.sendData(payload);
      } catch (err) {
        console.warn('sendData недоступен:', err);
      }
      // Если приложение открыто через Menu Button / inline-кнопку, sendData игнорируется —
      // тогда показываем экран успеха (в бою заказ отправлялся бы на бэкенд).
      setTimeout(function () { finishOrder(order); }, 400);
    } else {
      // В браузере имитируем запрос к серверу
      setTimeout(function () {
        haptic.notify('success');
        finishOrder(order);
      }, 700);
    }
  }

  function finishOrder(order) {
    state.submitting = false;
    state.triedSubmit = false;
    state.cart = [];
    setPromo('');
    saveCart();
    $('commentInput').value = '';
    $('promoInput').value = '';
    $('promoMsg').textContent = '';
    renderSuccess(order);
    updateCardActions();
    renderHeaderCart();
    state.history = [];
    showScreen('success', 'forward');
  }

  function renderSuccess(order) {
    $('successOrderNo').textContent = order.id;
    var f = order.fulfillment;
    var text;
    if (f.type === 'pickup') {
      text = 'Заберите заказ по адресу ' + f.address + (f.time === 'asap' ? ' — приготовим за 10–15 минут.' : ' к ' + f.time + '.');
    } else {
      text = 'Курьер привезёт заказ по адресу ' + f.address + ' за ' + M.delivery.eta + '.';
    }
    $('successText').textContent = text;

    $('successItems').innerHTML = order.items.map(function (it) {
      var p = product(it.id);
      var opts = L.describeOptions(p, it, M);
      return '<li><span class="summary-list__name">' + esc(p.name) + ' <b>×' + it.qty + '</b>' +
        (opts.length ? '<small>' + esc(opts.join(' · ')) + '</small>' : '') + '</span><span>' + price(it.sum) + '</span></li>';
    }).join('');

    var t = order.totals;
    var rows = [['Товары', price(t.subtotal)]];
    if (t.discount) rows.push(['Скидка (' + order.promo + ')', '−' + price(t.discount)]);
    if (f.type === 'delivery') rows.push(['Доставка', t.delivery ? price(t.delivery) : 'бесплатно']);
    rows.push(['Оплата', order.payment === 'card_demo' ? 'картой онлайн (демо)' : 'при получении']);
    $('successTotals').innerHTML = rows.map(function (r) {
      return '<div class="totals__row"><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>';
    }).join('') + '<div class="totals__row totals__row--total"><dt>Итого</dt><dd>' + price(t.total) + '</dd></div>';

    $('successJson').textContent = JSON.stringify(order, null, 2);
    $('successJsonWrap').open = !IS_TG;
    $('successNote').textContent = IS_TG
      ? 'Данные переданы боту через Telegram.WebApp.sendData(). «Зерно и Пар» — вымышленная кофейня.'
      : 'Это демо: заказ никуда не отправлен. Внутри Telegram этот JSON получит бот. «Зерно и Пар» — вымышленная кофейня.';
  }

  /* ───────────────────────── Навигация ───────────────────────── */

  function showScreen(name, dir) {
    var screens = document.querySelectorAll('.screen');
    var current = document.querySelector('.screen[data-screen="' + state.screen + '"]');
    if (current && !current.hidden) state.scroll[state.screen] = current.scrollTop;

    state.screen = name;
    var target = null;
    for (var i = 0; i < screens.length; i++) {
      var s = screens[i];
      var active = s.getAttribute('data-screen') === name;
      s.hidden = !active;
      s.classList.remove('anim-forward', 'anim-back');
      if (active) target = s;
    }

    if (name === 'cart') renderCart();
    if (name === 'checkout') renderCheckout();

    target.classList.add(dir === 'back' ? 'anim-back' : 'anim-forward');
    target.scrollTop = name === 'catalog' ? (state.scroll.catalog || 0) : 0;

    var title = target.querySelector('.screen-title');
    if (title) title.focus({ preventScroll: true });
    updateChrome();
  }

  function navigate(name) {
    if (name === state.screen) return;
    var dir = SCREEN_ORDER.indexOf(name) > SCREEN_ORDER.indexOf(state.screen) ? 'forward' : 'back';
    state.history.push(state.screen);
    haptic.impact('soft');
    showScreen(name, dir);
  }

  function goBack() {
    if (state.sheet) { closeSheet(); return; }
    if (state.screen === 'catalog') return;
    if (state.screen === 'success') { goHome(); return; }
    var prev = state.history.pop() || 'catalog';
    showScreen(prev, 'back');
  }

  function goHome() {
    state.history = [];
    showScreen('catalog', 'back');
  }

  /* ───────────────────────── MainButton / BackButton ───────────────────────── */

  var currentMain = null;

  /** Единый интерфейс: в Telegram — нативная MainButton, в браузере — своя кнопка внизу. */
  function setMainButton(cfg) {
    currentMain = cfg;
    if (IS_TG) {
      var mb = tg.MainButton;
      if (!cfg) { mb.hideProgress(); mb.hide(); return; }
      mb.setText(cfg.meta ? cfg.label + ' · ' + cfg.meta : cfg.label);
      if (cfg.progress) mb.showProgress(false); else mb.hideProgress();
      if (cfg.disabled) mb.disable(); else mb.enable();
      mb.show();
      return;
    }
    var bar = $('bottomBar');
    var btn = $('bottomBtn');
    if (!cfg) { bar.classList.remove('is-visible'); bar.setAttribute('aria-hidden', 'true'); btn.tabIndex = -1; return; }
    bar.hidden = false;
    bar.removeAttribute('aria-hidden');
    btn.tabIndex = 0;
    requestAnimationFrame(function () { bar.classList.add('is-visible'); });
    $('bottomBtnLabel').textContent = cfg.label;
    var meta = $('bottomBtnMeta');
    if (meta.textContent !== (cfg.meta || '')) { meta.textContent = cfg.meta || ''; if (cfg.meta) bump(meta); }
    btn.disabled = !!cfg.disabled;
    btn.classList.toggle('is-loading', !!cfg.progress);
    btn.setAttribute('aria-busy', cfg.progress ? 'true' : 'false');
  }

  function updateChrome() {
    var count = L.cartCount(state.cart);
    var cfg = null;

    if (!state.sheet) {
      if (state.screen === 'catalog' && count) {
        cfg = { label: 'Корзина', meta: price(totals().goods), action: 'cart' };
      } else if (state.screen === 'cart' && count) {
        cfg = { label: 'Оформить заказ', meta: price(totals().goods), action: 'checkout' };
      } else if (state.screen === 'checkout' && count) {
        cfg = { label: state.submitting ? 'Отправляем…' : 'Отправить заказ', meta: price(totals(form.elements.method.value).total), action: 'submit', progress: state.submitting, disabled: state.submitting };
      }
    }
    setMainButton(cfg);

    var showBack = !!state.sheet || (state.screen !== 'catalog' && state.screen !== 'success');
    if (tgSupports('6.1')) {
      if (showBack) tg.BackButton.show(); else tg.BackButton.hide();
    }
  }

  function onMainButton() {
    if (!currentMain || currentMain.disabled) return;
    if (currentMain.action === 'cart') navigate('cart');
    else if (currentMain.action === 'checkout') navigate('checkout');
    else if (currentMain.action === 'submit') submitOrder();
  }

  /* ───────────────────────── Тема ───────────────────────── */

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#141210' : '#f4f0eb');
    $('themeToggle').setAttribute('aria-label', theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
  }

  function applyTelegramTheme() {
    applyTheme(tg.colorScheme === 'dark' ? 'dark' : 'light');
    if (tgSupports('6.1')) {
      tg.setHeaderColor('secondary_bg_color');
      tg.setBackgroundColor('secondary_bg_color');
    }
  }

  /* ───────────────────────── События ───────────────────────── */

  function onClick(e) {
    var t = e.target.closest('[data-action]');
    if (!t || t.disabled) return;
    var id = t.dataset.id;
    var key = t.dataset.key;

    switch (t.dataset.action) {
      case 'chip':
        state.category = t.dataset.cat;
        state.query = '';
        $('searchInput').value = '';
        $('searchClear').hidden = true;
        haptic.select();
        renderChips();
        renderCatalog();
        scrollCatalogToList();
        t.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
        break;
      case 'open-product': openSheet(id); break;
      case 'add': addToCart(id, {}, 1); break;
      case 'inc-product': { var li = lastLineOf(id); if (li) changeLineQty(li.key, 1); break; }
      case 'dec-product': { var ld = lastLineOf(id); if (ld) changeLineQty(ld.key, -1); break; }
      case 'go-cart': navigate('cart'); break;
      case 'go-back': goBack(); break;
      case 'go-menu': goHome(); break;
      case 'go-home': goHome(); break;
      case 'main': onMainButton(); break;
      case 'sheet-close': closeSheet(); break;
      case 'sheet-inc': if (state.sheet) { state.sheet.qty = Math.min(99, state.sheet.qty + 1); haptic.select(); updateSheetPrice(); } break;
      case 'sheet-dec': if (state.sheet) { state.sheet.qty = Math.max(1, state.sheet.qty - 1); haptic.select(); updateSheetPrice(); } break;
      case 'sheet-add': {
        var s = state.sheet;
        if (!s) break;
        var p = product(s.productId);
        addToCart(s.productId, s.options, s.qty);
        haptic.impact('medium');
        closeSheet();
        toast('«' + p.name + '» в корзине' + (s.qty > 1 ? ' — ' + s.qty + ' шт.' : ''));
        break;
      }
      case 'cart-inc': changeLineQty(key, 1); break;
      case 'cart-dec': changeLineQty(key, -1); break;
      case 'cart-remove': {
        var row = t.closest('.cart-item');
        if (row) {
          row.classList.add('is-removing');
          setTimeout(function () { removeLine(key); }, 220);
        } else removeLine(key);
        break;
      }
      case 'cart-clear':
        state.cart = [];
        haptic.impact('heavy');
        commitCart();
        toast('Корзина очищена');
        break;
      case 'promo-apply': applyPromoFromInput(); break;
      case 'promo-remove':
        setPromo('');
        $('promoInput').value = '';
        $('promoMsg').className = 'promo__msg';
        $('promoMsg').textContent = 'Промокод удалён';
        renderCart();
        updateChrome();
        break;
      case 'search-clear':
        state.query = '';
        $('searchInput').value = '';
        $('searchClear').hidden = true;
        renderChips();
        renderCatalog();
        $('searchInput').focus();
        break;
      case 'theme-toggle': {
        var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        store.set(KEYS.theme, next);
        break;
      }
      case 'banner-close':
        $('demoBanner').hidden = true;
        store.set(KEYS.banner, true);
        break;
    }
  }

  function onKeydown(e) {
    if (e.key === 'Escape') {
      if (state.sheet || (state.screen !== 'catalog' && state.screen !== 'success')) {
        e.preventDefault();
        goBack();
      }
      return;
    }
    // Простая ловушка фокуса внутри открытой карточки товара
    if (e.key === 'Tab' && state.sheet) {
      var focusables = $('sheet').querySelectorAll('button:not([disabled]), input:not([disabled])');
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  /* ───────────────────────── Старт ───────────────────────── */

  function init() {
    document.body.classList.add(IS_TG ? 'is-tg' : 'is-browser');

    if (IS_TG) {
      tg.ready();
      tg.expand();
      applyTelegramTheme();
      tg.onEvent('themeChanged', applyTelegramTheme);
      if (tgSupports('7.7') && typeof tg.disableVerticalSwipes === 'function') tg.disableVerticalSwipes();
      tg.MainButton.onClick(onMainButton);
      if (tgSupports('6.1')) tg.BackButton.onClick(goBack);
    } else {
      var saved = store.get(KEYS.theme, null);
      var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      applyTheme(saved || (prefersDark ? 'dark' : 'light'));
      $('demoBanner').hidden = !!store.get(KEYS.banner, false);
    }

    $('shopTagline').textContent = M.shop.tagline;

    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeydown);

    $('searchInput').addEventListener('input', function (e) {
      state.query = e.target.value;
      $('searchClear').hidden = !state.query;
      renderChips();
      renderCatalog();
      scrollCatalogToList();
    });
    $('promoInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); if ($('promoApply').dataset.action === 'promo-apply') applyPromoFromInput(); }
    });
    $('sheetOptions').addEventListener('change', function () {
      if (!state.sheet) return;
      state.sheet.options = L.normalizeOptions(product(state.sheet.productId), readSheetOptions(), M);
      haptic.select();
      updateSheetPrice();
    });

    // Синхронизация корзины между вкладками браузера
    window.addEventListener('storage', function (e) {
      if (e.key === KEYS.cart) { state.cart = loadCart(); commitCart(); }
    });

    initCheckout();
    renderChips();
    renderCatalog();
    renderHeaderCart();
    // промокод мог «протухнуть» (например, корзина очищена в другой вкладке)
    if (!state.cart.length && state.promo) setPromo('');
    updateChrome();
    document.body.classList.add('is-ready');
  }

  init();
})();
