// Тесты чистой логики. Запуск: node tests/logic.test.js  (Node 18+, без зависимостей)
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const MENU = require('../js/data.js');
const L = require('../js/logic.js');

const P = (id) => L.findProduct(MENU, id);
const line = (productId, options, qty) => {
  const opts = L.normalizeOptions(P(productId), options, MENU);
  return { key: L.lineKey(productId, opts), productId, options: opts, qty };
};

test('меню: ~20 товаров, у всех есть категория и иллюстрация', () => {
  assert.ok(MENU.products.length >= 20);
  const cats = new Set(MENU.categories.map((c) => c.id));
  const ids = new Set();
  for (const p of MENU.products) {
    assert.ok(cats.has(p.cat), p.id);
    assert.ok(p.art && p.art.kind, p.id);
    assert.ok(!ids.has(p.id), 'дубль id ' + p.id);
    ids.add(p.id);
  }
});

test('цена с опциями: объём, молоко, сиропы', () => {
  const cap = P('cappuccino'); // 220
  assert.equal(L.unitPrice(cap, {}, MENU), 220);
  assert.equal(L.unitPrice(cap, { size: 'M' }, MENU), 270);
  assert.equal(L.unitPrice(cap, { size: 'L', milk: 'oat' }, MENU), 220 + 90 + 60);
  assert.equal(L.unitPrice(cap, { size: 'L', milk: 'almond', syrups: ['vanilla', 'caramel'] }, MENU), 220 + 90 + 70 + 80);
  // дубли сиропов и несуществующие опции игнорируются
  assert.equal(L.unitPrice(cap, { size: 'XXL', milk: 'goat', syrups: ['vanilla', 'vanilla', 'tar'] }, MENU), 220 + 40);
  // у десертов опций нет — цена не меняется
  assert.equal(L.unitPrice(P('cheesecake'), { size: 'L', milk: 'oat', syrups: ['vanilla'] }, MENU), 320);
  // раф без молока: молоко игнорируется, объём работает
  assert.equal(L.unitPrice(P('raf'), { size: 'M', milk: 'oat' }, MENU), 290 + 50);
});

test('ключ позиции не зависит от порядка сиропов', () => {
  assert.equal(
    L.lineKey('latte', { size: 'M', milk: 'oat', syrups: ['vanilla', 'caramel'] }),
    L.lineKey('latte', { size: 'M', milk: 'oat', syrups: ['caramel', 'vanilla'] })
  );
  assert.notEqual(L.lineKey('latte', { size: 'M' }), L.lineKey('latte', { size: 'L' }));
});

test('описание опций', () => {
  assert.deepEqual(
    L.describeOptions(P('latte'), { size: 'M', milk: 'oat', syrups: ['coconut', 'vanilla'] }, MENU),
    ['M · 350 мл', 'овсяное молоко', 'сироп: ваниль, кокос']
  );
});

test('промокод ДЕМО10: 10%, регистр и пробелы не важны', () => {
  assert.deepEqual(L.applyPromo('ДЕМО10', 640, MENU.promos), { code: 'ДЕМО10', valid: true, percent: 10, discount: 64 });
  assert.equal(L.applyPromo('  демо10 ', 640, MENU.promos).discount, 64);
  assert.equal(L.applyPromo('demo10', 999, MENU.promos).discount, 99); // округление вниз
  assert.equal(L.applyPromo('СКИДКА50', 640, MENU.promos).valid, false);
  assert.equal(L.applyPromo('', 640, MENU.promos).discount, 0);
  assert.equal(L.applyPromo('constructor', 640, MENU.promos).valid, false); // не ломается на свойствах Object
});

test('доставка: 150 ₽, бесплатно от 1500 ₽ после скидки', () => {
  const r = MENU.delivery;
  assert.equal(L.deliveryFee('pickup', 500, r), 0);
  assert.equal(L.deliveryFee('delivery', 1499, r), 150);
  assert.equal(L.deliveryFee('delivery', 1500, r), 0);
  assert.equal(L.deliveryFee('delivery', 0, r), 0);

  // 4 сырника = 1560 ₽ → бесплатно; с промокодом 1560 - 156 = 1404 → уже платно
  const cart = [line('syrniki', {}, 4)];
  const noPromo = L.calcTotals(cart, MENU, { method: 'delivery' });
  assert.equal(noPromo.subtotal, 1560);
  assert.equal(noPromo.delivery, 0);
  assert.equal(noPromo.total, 1560);

  const withPromo = L.calcTotals(cart, MENU, { method: 'delivery', promoCode: 'ДЕМО10' });
  assert.equal(withPromo.discount, 156);
  assert.equal(withPromo.delivery, 150);
  assert.equal(withPromo.freeDeliveryLeft, 96);
  assert.equal(withPromo.total, 1404 + 150);
});

test('итог корзины: несколько позиций', () => {
  const cart = [
    line('cappuccino', { size: 'M', milk: 'oat' }, 2), // (220+50+60)*2 = 660
    line('croissant', {}, 1), // 240
    line('espresso', { syrups: ['caramel'] }, 1) // 180
  ];
  const t = L.calcTotals(cart, MENU, { method: 'pickup' });
  assert.equal(t.count, 4);
  assert.equal(t.subtotal, 1080);
  assert.equal(t.delivery, 0);
  assert.equal(t.total, 1080);
});

test('маска телефона и валидация', () => {
  assert.equal(L.formatPhone('89991234567'), '+7 (999) 123-45-67');
  assert.equal(L.formatPhone('9991'), '+7 (999) 1');
  assert.equal(L.formatPhone('+7 (999'), '+7 (999)');
  assert.equal(L.formatPhone(''), '');
  assert.ok(L.isValidPhone('+7 (999) 123-45-67'));
  assert.ok(!L.isValidPhone('+7 (999) 123-45'));
});

test('валидация формы оформления', () => {
  const ok = { method: 'pickup', point: 'sadovaya', timeMode: 'asap', name: 'Анна', phone: '+7 (999) 123-45-67', pay: 'cash' };
  assert.deepEqual(L.validateCheckout(ok, MENU), {});

  const e1 = L.validateCheckout({ method: 'delivery', address: 'дом', name: 'А', phone: '+7 (9', pay: '' }, MENU);
  assert.deepEqual(Object.keys(e1).sort(), ['address', 'name', 'pay', 'phone']);

  assert.ok(L.validateCheckout({ ...ok, timeMode: 'scheduled', time: '23:10' }, MENU).time);
  assert.ok(L.validateCheckout({ ...ok, timeMode: 'scheduled', time: '' }, MENU).time);
  assert.deepEqual(L.validateCheckout({ ...ok, timeMode: 'scheduled', time: '12:30' }, MENU), {});
});

test('заказ для sendData укладывается в 4096 байт', () => {
  const cart = MENU.products.map((p) => line(p.id, { size: 'L', milk: 'almond', syrups: ['vanilla', 'caramel'] }, 2));
  const form = { method: 'delivery', address: 'ул. Ленина, 1, кв. 5', name: 'Анна', phone: '89991234567', comment: 'Позвоните за 10 минут', pay: 'card' };
  const order = L.buildOrder(cart, MENU, form, { id: 'ZP-12345', created: '2026-12-13T10:00:00.000Z', promoCode: 'ДЕМО10' });
  assert.equal(order.payment, 'card_demo');
  assert.equal(order.promo, 'ДЕМО10');
  assert.equal(order.customer.phone, '+7 (999) 123-45-67');
  assert.equal(order.totals.total, order.totals.subtotal - order.totals.discount + order.totals.delivery);
  const json = JSON.stringify(order);
  assert.equal(L.byteLength(json), Buffer.byteLength(json, 'utf8'));
  // даже «весь каталог по 2 штуки» с опциями — в пределах лимита (иначе app.js урезает названия)
  assert.ok(L.byteLength(json) < 4096 || L.byteLength(JSON.stringify({ ...order, items: order.items.map(({ name, ...rest }) => rest) })) < 4096);
});

test('форматирование цены и склонения', () => {
  assert.equal(L.formatPrice(640), '640 ₽');
  assert.equal(L.formatPrice(1540), '1 540 ₽');
  assert.equal(L.pluralize(1, 'товар', 'товара', 'товаров'), 'товар');
  assert.equal(L.pluralize(3, 'товар', 'товара', 'товаров'), 'товара');
  assert.equal(L.pluralize(11, 'товар', 'товара', 'товаров'), 'товаров');
  assert.equal(L.pluralize(22, 'товар', 'товара', 'товаров'), 'товара');
});
