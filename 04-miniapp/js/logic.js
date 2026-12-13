/**
 * Чистая бизнес-логика: цены, корзина, промокоды, доставка, валидация.
 * Никакого DOM — поэтому всё это можно тестировать в Node:  node tests/logic.test.js
 */
(function (root) {
  'use strict';

  function findById(list, id) {
    if (!list) return null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function findProduct(catalog, productId) {
    return findById(catalog.products, productId);
  }

  /**
   * Приводит выбранные опции к допустимому виду для конкретного товара:
   * размер/молоко по умолчанию, сиропы — без дублей и в каноническом порядке.
   */
  function normalizeOptions(product, options, catalog) {
    options = options || {};
    var out = { size: null, milk: null, syrups: [] };

    if (product.sizes) {
      out.size = findById(catalog.sizes, options.size) ? options.size : catalog.sizes[0].id;
    }
    if (product.milk) {
      out.milk = findById(catalog.milks, options.milk) ? options.milk : catalog.milks[0].id;
    }
    if (product.syrups && Array.isArray(options.syrups)) {
      out.syrups = catalog.syrups
        .filter(function (s) { return options.syrups.indexOf(s.id) !== -1; })
        .map(function (s) { return s.id; });
    }
    return out;
  }

  /** Цена одной единицы товара с учётом объёма, молока и сиропов. */
  function unitPrice(product, options, catalog) {
    var o = normalizeOptions(product, options, catalog);
    var price = product.price;
    if (o.size) price += findById(catalog.sizes, o.size).price;
    if (o.milk) price += findById(catalog.milks, o.milk).price;
    o.syrups.forEach(function (id) { price += findById(catalog.syrups, id).price; });
    return price;
  }

  /** Уникальный ключ позиции корзины: один товар с разными опциями — разные позиции. */
  function lineKey(productId, options) {
    options = options || {};
    var syrups = (options.syrups || []).slice().sort().join('+');
    return [productId, options.size || '-', options.milk || '-', syrups || '-'].join('|');
  }

  /** Человекочитаемое описание опций: ["M · 350 мл", "овсяное молоко", "сироп: ваниль"]. */
  function describeOptions(product, options, catalog) {
    var o = normalizeOptions(product, options, catalog);
    var parts = [];
    if (o.size) {
      var size = findById(catalog.sizes, o.size);
      parts.push(size.id + ' · ' + size.volume);
    }
    if (o.milk && o.milk !== catalog.milks[0].id) {
      parts.push(findById(catalog.milks, o.milk).name.toLowerCase() + ' молоко');
    }
    if (o.syrups.length) {
      parts.push('сироп: ' + o.syrups.map(function (id) {
        return findById(catalog.syrups, id).name.toLowerCase();
      }).join(', '));
    }
    return parts;
  }

  function cartCount(cart) {
    return (cart || []).reduce(function (sum, line) { return sum + line.qty; }, 0);
  }

  function lineTotal(line, catalog) {
    var product = findProduct(catalog, line.productId);
    if (!product) return 0;
    return unitPrice(product, line.options, catalog) * line.qty;
  }

  function cartSubtotal(cart, catalog) {
    return (cart || []).reduce(function (sum, line) { return sum + lineTotal(line, catalog); }, 0);
  }

  function normalizePromoCode(code) {
    return String(code == null ? '' : code).replace(/\s+/g, '').toUpperCase();
  }

  /**
   * Применяет промокод к сумме товаров. Скидка округляется вниз до рубля.
   * @returns {{code: string, valid: boolean, percent: number, discount: number}}
   */
  function applyPromo(code, subtotal, promos) {
    var c = normalizePromoCode(code);
    var percent = c && promos && Object.prototype.hasOwnProperty.call(promos, c) ? promos[c] : 0;
    if (!percent) return { code: c, valid: false, percent: 0, discount: 0 };
    return { code: c, valid: true, percent: percent, discount: Math.floor(subtotal * percent / 100) };
  }

  /**
   * Стоимость доставки. Порог бесплатной доставки считается от суммы товаров ПОСЛЕ скидки.
   */
  function deliveryFee(method, goodsTotal, rules) {
    if (method !== 'delivery' || goodsTotal <= 0) return 0;
    return goodsTotal >= rules.freeFrom ? 0 : rules.fee;
  }

  /** Все итоговые суммы заказа одним объектом. */
  function calcTotals(cart, catalog, opts) {
    opts = opts || {};
    var subtotal = cartSubtotal(cart, catalog);
    var promo = applyPromo(opts.promoCode, subtotal, catalog.promos);
    var goods = subtotal - promo.discount;
    var method = opts.method || 'pickup';
    var delivery = deliveryFee(method, goods, catalog.delivery);
    var freeDeliveryLeft = method === 'delivery' && delivery > 0 ? catalog.delivery.freeFrom - goods : 0;
    return {
      count: cartCount(cart),
      subtotal: subtotal,
      promo: promo,
      discount: promo.discount,
      goods: goods,
      delivery: delivery,
      freeDeliveryLeft: freeDeliveryLeft,
      total: goods + delivery
    };
  }

  /** 1240 → "1 240 ₽" (неразрывные пробелы). */
  function formatPrice(n) {
    var s = String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return s + ' ₽';
  }

  /** 1 товар, 2 товара, 5 товаров. */
  function pluralize(n, one, few, many) {
    var n10 = n % 10, n100 = n % 100;
    if (n10 === 1 && n100 !== 11) return one;
    if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
    return many;
  }

  /** Оставляет только цифры российского номера: "8 (999) 12" → "799912". Максимум 11 цифр. */
  function normalizePhoneDigits(raw) {
    var d = String(raw == null ? '' : raw).replace(/\D/g, '');
    if (!d) return '';
    if (d[0] === '8') d = '7' + d.slice(1);
    else if (d[0] !== '7') d = '7' + d;
    return d.slice(0, 11);
  }

  /** Маска "+7 (999) 123-45-67", применяется по мере ввода. */
  function formatPhone(raw) {
    var d = normalizePhoneDigits(raw);
    if (!d) return '';
    var rest = d.slice(1);
    var out = '+7';
    if (rest.length > 0) out += ' (' + rest.slice(0, 3);
    if (rest.length >= 3) out += ')';
    if (rest.length > 3) out += ' ' + rest.slice(3, 6);
    if (rest.length > 6) out += '-' + rest.slice(6, 8);
    if (rest.length > 8) out += '-' + rest.slice(8, 10);
    return out;
  }

  function isValidPhone(raw) {
    return normalizePhoneDigits(raw).length === 11;
  }

  /** "HH:MM" в пределах [from, to] включительно. */
  function isTimeInRange(time, from, to) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(time || ''))) return false;
    return time >= from && time <= to;
  }

  /**
   * Валидация формы оформления.
   * @returns {Object<string,string>} поле → текст ошибки (пустой объект = всё ок)
   */
  function validateCheckout(form, catalog) {
    var e = {};
    form = form || {};

    if (form.method !== 'pickup' && form.method !== 'delivery') {
      e.method = 'Выберите способ получения';
    }
    if (form.method === 'pickup') {
      if (!findById(catalog.pickupPoints, form.point)) e.point = 'Выберите кофейню';
      if (form.timeMode === 'scheduled') {
        if (!form.time) e.time = 'Укажите время';
        else if (!isTimeInRange(form.time, catalog.orderHours.from, catalog.orderHours.to)) {
          e.time = 'Готовим заказы с ' + catalog.orderHours.from + ' до ' + catalog.orderHours.to;
        }
      }
    }
    if (form.method === 'delivery' && String(form.address || '').trim().length < 6) {
      e.address = 'Укажите улицу, дом и квартиру';
    }
    if (String(form.name || '').trim().length < 2) {
      e.name = 'Как к вам обращаться?';
    }
    if (!isValidPhone(form.phone)) {
      e.phone = 'Введите номер полностью: +7 (999) 123-45-67';
    }
    if (String(form.comment || '').length > 300) {
      e.comment = 'Не больше 300 символов';
    }
    if (form.pay !== 'cash' && form.pay !== 'card') {
      e.pay = 'Выберите способ оплаты';
    }
    return e;
  }

  /**
   * Собирает объект заказа — именно его получит бот через Telegram.WebApp.sendData().
   * Держим компактным: лимит sendData — 4096 байт.
   */
  function buildOrder(cart, catalog, form, meta) {
    meta = meta || {};
    var totals = calcTotals(cart, catalog, { promoCode: meta.promoCode, method: form.method });
    var items = cart.map(function (line) {
      var p = findProduct(catalog, line.productId);
      var o = normalizeOptions(p, line.options, catalog);
      var item = { id: p.id, name: p.name, qty: line.qty };
      if (o.size) item.size = o.size;
      if (o.milk) item.milk = o.milk;
      if (o.syrups.length) item.syrups = o.syrups;
      item.price = unitPrice(p, o, catalog);
      item.sum = item.price * line.qty;
      return item;
    });

    var fulfillment;
    if (form.method === 'pickup') {
      var point = findById(catalog.pickupPoints, form.point);
      fulfillment = {
        type: 'pickup',
        point: point.id,
        address: point.address,
        time: form.timeMode === 'scheduled' ? form.time : 'asap'
      };
    } else {
      fulfillment = { type: 'delivery', address: String(form.address).trim() };
    }

    var order = {
      v: 1,
      id: meta.id || '',
      created: meta.created || '',
      items: items,
      fulfillment: fulfillment,
      customer: { name: String(form.name).trim(), phone: formatPhone(form.phone) },
      payment: form.pay === 'card' ? 'card_demo' : 'on_receipt',
      promo: totals.promo.valid ? totals.promo.code : null,
      totals: {
        subtotal: totals.subtotal,
        discount: totals.discount,
        delivery: totals.delivery,
        total: totals.total
      }
    };
    var comment = String(form.comment || '').trim();
    if (comment) order.comment = comment;
    return order;
  }

  /** Размер строки в байтах UTF-8 (для проверки лимита sendData). */
  function byteLength(str) {
    var bytes = 0;
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) bytes += 1;
      else if (c < 0x800) bytes += 2;
      else if (c >= 0xd800 && c <= 0xdbff) { bytes += 4; i++; }
      else bytes += 3;
    }
    return bytes;
  }

  var api = {
    findById: findById,
    findProduct: findProduct,
    normalizeOptions: normalizeOptions,
    unitPrice: unitPrice,
    lineKey: lineKey,
    describeOptions: describeOptions,
    cartCount: cartCount,
    lineTotal: lineTotal,
    cartSubtotal: cartSubtotal,
    normalizePromoCode: normalizePromoCode,
    applyPromo: applyPromo,
    deliveryFee: deliveryFee,
    calcTotals: calcTotals,
    formatPrice: formatPrice,
    pluralize: pluralize,
    normalizePhoneDigits: normalizePhoneDigits,
    formatPhone: formatPhone,
    isValidPhone: isValidPhone,
    isTimeInRange: isTimeInRange,
    validateCheckout: validateCheckout,
    buildOrder: buildOrder,
    byteLength: byteLength
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.Logic = api;
  }
})(typeof window !== 'undefined' ? window : this);
