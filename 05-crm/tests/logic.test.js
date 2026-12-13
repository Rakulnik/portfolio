// Тесты бизнес-логики. Запуск: node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/logic.js');

const DAY = L.DAY;
const NOW = new Date(2026, 11, 13, 15, 0, 0).getTime(); // 13.12.2026 15:00 (локальное время)
const ago = (days) => new Date(NOW - days * DAY).toISOString();

function lead(over) {
  return Object.assign({
    id: 'L-' + Math.random().toString(36).slice(2, 8),
    name: 'Иван П.', phone: '+7 (912) 000-11-22', source: 'landing', comment: '', calc: '',
    total: 50000, createdAt: ago(1), status: 'new', manager: '', history: []
  }, over);
}

test('computeKpis: заявки за 7 дней, дельта, конверсия, суммы', () => {
  const leads = [
    lead({ createdAt: ago(0.5), status: 'new' }),
    lead({ createdAt: ago(2), status: 'contract', total: 100000 }),
    lead({ createdAt: ago(6.9), status: 'done', total: 200000 }),
    lead({ createdAt: ago(8), status: 'lost' }),
    lead({ createdAt: ago(40), status: 'done', total: 60000 })
  ];
  const k = L.computeKpis(leads, NOW);
  assert.equal(k.last7, 3);
  assert.equal(k.prev7, 1);
  assert.equal(k.delta, 2);
  assert.equal(k.deltaPct, 200);
  assert.equal(k.won, 3);
  assert.equal(k.conversion, 60);            // 3 из 5
  assert.equal(k.contractsSum30, 300000);    // заявка 40-дневной давности не входит
  assert.equal(k.contracts30, 2);
  assert.equal(k.avgCheck, 120000);          // (100 + 200 + 60) / 3
});

test('computeKpis: пустой список и деление на ноль', () => {
  const k = L.computeKpis([], NOW);
  assert.equal(k.conversion, 0);
  assert.equal(k.avgCheck, 0);
  assert.equal(k.deltaPct, null);
  const k2 = L.computeKpis([lead({ createdAt: ago(1) })], NOW);
  assert.equal(k2.deltaPct, null);           // нет базы для сравнения
  assert.equal(k2.delta, 1);
});

test('dailyCounts: 30 корзин, сегодня последняя, счёт по локальному дню', () => {
  const leads = [
    lead({ createdAt: new Date(2026, 11, 13, 9, 0).toISOString() }),
    lead({ createdAt: new Date(2026, 11, 13, 0, 5).toISOString() }),
    lead({ createdAt: new Date(2026, 11, 12, 23, 55).toISOString() }),
    lead({ createdAt: new Date(2026, 10, 14, 12, 0).toISOString() }), // ровно 29 дней назад — первая корзина
    lead({ createdAt: new Date(2026, 10, 13, 12, 0).toISOString() })  // 30 дней назад — вне окна
  ];
  const d = L.dailyCounts(leads, 30, NOW);
  assert.equal(d.length, 30);
  assert.equal(d[29].date, '2026-12-13');
  assert.equal(d[29].count, 2);
  assert.equal(d[28].count, 1);
  assert.equal(d[0].date, '2026-11-14');
  assert.equal(d[0].count, 1);
  assert.equal(d.reduce((a, x) => a + x.count, 0), 4);
});

test('filterLeads: статус, источник, период, поиск по имени и телефону', () => {
  const leads = [
    lead({ id: 'a', name: 'Анна С.', phone: '+7 (921) 000-12-34', source: 'avito', status: 'new', createdAt: ago(0.2) }),
    lead({ id: 'b', name: 'Борис К.', phone: '+7 (999) 000-55-66', source: 'landing', status: 'done', createdAt: ago(10) }),
    lead({ id: 'c', name: 'Вера Н.', phone: '+7 (921) 000-77-88', source: 'avito', status: 'lost', createdAt: ago(50), comment: 'дорого' })
  ];
  const ids = (f) => L.filterLeads(leads, f, NOW).map((l) => l.id).join(',');
  assert.equal(ids({}), 'a,b,c');
  assert.equal(ids({ status: 'all', source: 'all', period: 'all' }), 'a,b,c');
  assert.equal(ids({ status: 'done' }), 'b');
  assert.equal(ids({ source: 'avito' }), 'a,c');
  assert.equal(ids({ period: '7' }), 'a');
  assert.equal(ids({ period: '30' }), 'a,b');
  assert.equal(ids({ period: 'today' }), 'a');
  assert.equal(ids({ query: 'вера' }), 'c');
  assert.equal(ids({ query: 'ДОРОГО' }), 'c');             // поиск по комментарию
  assert.equal(ids({ query: '921' }), 'a,c');              // по цифрам телефона
  assert.equal(ids({ query: '8 (999) 000' }), 'b');        // формат с 8 тоже находит
  assert.equal(ids({ query: '000-55-66' }), 'b');
  assert.equal(ids({ query: '92' }), '');                  // меньше 3 цифр — не ищем по телефону
  assert.equal(ids({ source: 'avito', query: '921', period: '7' }), 'a');
});

test('sortLeads: стабильная сортировка, не мутирует исходный массив', () => {
  const leads = [
    lead({ id: '1', name: 'Борис', total: 100, status: 'done', createdAt: ago(3) }),
    lead({ id: '2', name: 'Анна', total: 300, status: 'new', createdAt: ago(1) }),
    lead({ id: '3', name: 'Вера', total: 100, status: 'measure', createdAt: ago(2) })
  ];
  const before = leads.map((l) => l.id).join();
  const ids = (k, d) => L.sortLeads(leads, k, d).map((l) => l.id).join('');
  assert.equal(ids('name', 'asc'), '213');
  assert.equal(ids('total', 'desc'), '213');
  assert.equal(ids('total', 'asc'), '132');              // при равенстве — исходный порядок
  assert.equal(ids('status', 'asc'), '231');             // по порядку воронки, не по алфавиту
  assert.equal(ids('createdAt', 'desc'), '231');
  assert.equal(leads.map((l) => l.id).join(), before);
});

test('buildCsv: BOM, разделитель ;, CRLF, экранирование, защита от формул', () => {
  const csv = L.buildCsv([
    lead({ id: 'L-1', name: 'Иван "Ваня" П.', phone: '+7 (912) 000-11-22', total: 125000.4, calc: 'Балкон 3 м; ПВХ', comment: 'строка1\nстрока2', createdAt: new Date(2026, 11, 1, 9, 5).toISOString(), status: 'contract', source: 'avito' }),
    lead({ id: 'L-2', name: '=HYPERLINK("http://x")', comment: '@cmd', phone: '+7 (900) 000-00-01' })
  ]);
  assert.equal(csv.charCodeAt(0), 0xFEFF);
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines[0], 'ID;Дата;Имя;Телефон;Источник;Статус;Сумма, ₽;Менеджер;Расчёт;Комментарий');
  assert.ok(lines[1].startsWith('L-1;01.12.2026 09:05;"Иван ""Ваня"" П.";"\t+7 (912) 000-11-22";Авито;Договор;125000;;"Балкон 3 м; ПВХ";"строка1\nстрока2"'));
  assert.ok(csv.includes(`"'=HYPERLINK(""http://x"")"`));  // формула нейтрализована
  assert.ok(csv.includes(";'@cmd"));
  assert.ok(csv.endsWith('\r\n'));
  // Количество колонок в каждой «простой» строке одинаковое
  assert.equal(L.buildCsv([]).slice(1), lines[0] + '\r\n');
});

test('mergeImported: без дублей, с учётом уже импортированных и удалённых', () => {
  const existing = [lead({ id: 'L-1001', phone: '+7 (912) 000-11-22', createdAt: '2026-12-10T10:00:00.000Z' })];
  const incoming = [
    { id: 'web-1', name: 'Олег', phone: '89160001234', source: 'landing', comment: 'с сайта', calc: 'Балкон 3 м', total: 45000, createdAt: '2026-12-13T08:00:00.000Z', status: 'new' },
    { id: 'web-1', name: 'Олег (повтор)', phone: '89160001234', createdAt: '2026-12-13T08:00:00.000Z' }, // дубль внутри пачки
    { id: 'L-1001', name: 'Коллизия id', phone: '+7 900 000 00 00', createdAt: '2026-12-12T08:00:00.000Z' }, // id уже есть
    { id: 'web-2', name: 'Тот же клиент', phone: '+7 (912) 000-11-22', createdAt: '2026-12-10T10:00:00.000Z' }, // тот же телефон+время
    { id: 'web-3', name: 'Удалённая ранее', phone: '+79160009999', createdAt: '2026-12-11T08:00:00.000Z' },
    { id: 'web-4', name: '', phone: '' },  // мусор
    null,
    'строка'
  ];
  const r = L.mergeImported(existing, incoming, ['web-3'], NOW);
  assert.equal(r.added.length, 1);
  const a = r.added[0];
  assert.equal(a.id, 'web-1');
  assert.equal(a.phone, '+7 (916) 000-12-34');           // телефон нормализован
  assert.equal(a.status, 'new');
  assert.equal(a.source, 'landing');
  assert.equal(a.total, 45000);
  assert.equal(a.history.length, 1);
  assert.equal(r.leads.length, 2);
  assert.equal(existing.length, 1);                      // исходный массив не изменён
  assert.ok(r.knownIds.includes('web-1') && r.knownIds.includes('web-3'));

  // Повторный импорт той же пачки ничего не добавляет
  const r2 = L.mergeImported(r.leads, incoming, r.knownIds, NOW);
  assert.equal(r2.added.length, 0);
  // Даже если заявку удалили в CRM — по knownIds она не «воскреснет»
  const afterDelete = r.leads.filter((l) => l.id !== 'web-1');
  assert.equal(L.mergeImported(afterDelete, incoming, r.knownIds, NOW).added.length, 0);
  // Не массив — без ошибок
  assert.equal(L.mergeImported(existing, { foo: 1 }, [], NOW).added.length, 0);
});

test('телефон: маска, нормализация, валидация', () => {
  assert.equal(L.formatPhoneInput(''), '');
  assert.equal(L.formatPhoneInput('9'), '+7 (9');
  assert.equal(L.formatPhoneInput('912'), '+7 (912)');
  assert.equal(L.formatPhoneInput('9120001'), '+7 (912) 000-1');
  assert.equal(L.formatPhoneInput('89120001122'), '+7 (912) 000-11-22');
  assert.equal(L.formatPhoneInput('+7 9120001122999'), '+7 (912) 000-11-22');
  assert.equal(L.formatPhoneInput('789120001122'), '+7 (912) 000-11-22'); // вставка 8… поверх «+7»
  assert.ok(L.isValidPhone('+7 (912) 000-11-22'));
  assert.ok(L.isValidPhone('8 912 000 11 22'));
  assert.ok(!L.isValidPhone('+7 (912) 000-11'));
  assert.equal(L.formatPhone('89120001122'), '+7 (912) 000-11-22');
});

test('validateLead', () => {
  assert.deepEqual(L.validateLead({ name: 'Иван', phone: '+7 (912) 000-11-22', source: 'avito', total: '85 000' }), {});
  const e = L.validateLead({ name: 'И', phone: '123', source: 'x', total: '-5', status: 'zzz' });
  assert.deepEqual(Object.keys(e).sort(), ['name', 'phone', 'source', 'status', 'total']);
  assert.equal(L.parseAmount('85 000'), 85000);
  assert.equal(L.parseAmount(''), 0);
});

test('needsAttention, groupByStatus, countBySource', () => {
  const leads = [
    lead({ id: 'old', status: 'new', createdAt: ago(3) }),
    lead({ id: 'mid', status: 'new', createdAt: ago(1.5) }),
    lead({ id: 'fresh', status: 'new', createdAt: ago(0.5) }),
    lead({ id: 'work', status: 'in_progress', createdAt: ago(5), source: 'avito', total: 10000 })
  ];
  assert.deepEqual(L.needsAttention(leads, NOW).map((l) => l.id), ['old', 'mid']);
  const g = L.groupByStatus(leads);
  assert.equal(g.new.count, 3);
  assert.equal(g.in_progress.sum, 10000);
  assert.equal(g.done.count, 0);
  const s = L.countBySource(leads);
  assert.equal(s.find((x) => x.key === 'avito').count, 1);
  assert.equal(s.find((x) => x.key === 'landing').count, 3);
});

test('generateSeed: ~40 корректных заявок за 45 дней, детерминированно', () => {
  const a = L.generateSeed(NOW, 40, 45);
  const b = L.generateSeed(NOW, 40, 45);
  assert.equal(a.length, 40);
  assert.deepEqual(a, b);
  const ids = new Set(a.map((l) => l.id));
  assert.equal(ids.size, 40);
  a.forEach((l) => {
    const age = NOW - Date.parse(l.createdAt);
    assert.ok(age >= 0 && age <= 46 * DAY, 'дата в пределах 45 дней: ' + l.createdAt);
    assert.ok(L.isStatus(l.status) && L.isSource(l.source));
    assert.ok(l.total >= 15000 && l.total <= 250000, 'сумма ' + l.total);
    assert.match(l.phone, /^\+7 \(9\d\d\) 000-\d\d-\d\d$/);
    assert.ok(l.history.length >= 1);
    if (l.status !== 'new') assert.ok(l.manager);
  });
  const statuses = new Set(a.map((l) => l.status));
  assert.ok(statuses.size >= 5, 'разнообразие статусов: ' + [...statuses]);
  assert.ok(L.needsAttention(a, NOW).length >= 2, 'есть заявки для блока «Требуют внимания»');
});

test('форматирование: деньги, плюрализация, относительное время', () => {
  assert.equal(L.formatMoney(1250000), '1 250 000 ₽');
  assert.equal(L.formatMoneyShort(1250000), '1,25 млн ₽');
  assert.equal(L.formatMoneyShort(85400), '85 тыс ₽');
  assert.equal(L.plural(1, ['заявка', 'заявки', 'заявок']), 'заявка');
  assert.equal(L.plural(3, ['заявка', 'заявки', 'заявок']), 'заявки');
  assert.equal(L.plural(11, ['заявка', 'заявки', 'заявок']), 'заявок');
  assert.equal(L.plural(21, ['заявка', 'заявки', 'заявок']), 'заявка');
  assert.equal(L.relativeTime(NOW - 5 * 60000, NOW), '5 минут назад');
  assert.equal(L.relativeTime(NOW - 26 * 3600000, NOW), '1 день назад');
});
