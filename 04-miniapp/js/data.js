/**
 * Данные меню вымышленной кофейни «Зерно и Пар».
 * В реальном проекте эти данные приходят с бэкенда / из CMS — здесь статичны для демо.
 *
 * art — параметры SVG-иллюстрации товара (фотографий нет, картинки рисуются кодом).
 */
(function (root) {
  'use strict';

  var MENU = {
    shop: {
      name: 'Зерно и Пар',
      tagline: 'Кофейня · самовывоз и доставка'
    },

    categories: [
      { id: 'coffee', name: 'Кофе' },
      { id: 'notcoffee', name: 'Не кофе' },
      { id: 'desserts', name: 'Десерты' },
      { id: 'breakfast', name: 'Завтраки' },
      { id: 'seasonal', name: 'Сезонное' }
    ],

    /** Объём напитка: наценка к базовой цене (базовая цена = размер S). */
    sizes: [
      { id: 'S', volume: '250 мл', price: 0 },
      { id: 'M', volume: '350 мл', price: 50 },
      { id: 'L', volume: '450 мл', price: 90 }
    ],

    milks: [
      { id: 'regular', name: 'Обычное', price: 0 },
      { id: 'oat', name: 'Овсяное', price: 60 },
      { id: 'almond', name: 'Миндальное', price: 70 }
    ],

    syrups: [
      { id: 'vanilla', name: 'Ваниль', price: 40 },
      { id: 'caramel', name: 'Солёная карамель', price: 40 },
      { id: 'hazelnut', name: 'Лесной орех', price: 40 },
      { id: 'coconut', name: 'Кокос', price: 40 }
    ],

    pickupPoints: [
      { id: 'sadovaya', name: 'На Садовой', address: 'ул. Садовая, 14', hours: 'ежедневно 08:00–22:00' },
      { id: 'embankment', name: 'У набережной', address: 'Набережная ул., 3, вход со двора', hours: 'ежедневно 08:00–22:00' }
    ],

    delivery: { fee: 150, freeFrom: 1500, eta: '45–60 минут' },

    /** Последний заказ «к времени» принимаем на 21:30 — кофейня закрывается в 22:00. */
    orderHours: { from: '08:00', to: '21:30' },

    /** Промокоды: код → скидка в процентах. Латинский вариант — на случай другой раскладки. */
    promos: { 'ДЕМО10': 10, 'DEMO10': 10 },

    products: [
      // ───── Кофе ─────
      {
        id: 'espresso', cat: 'coffee', name: 'Эспрессо', price: 140,
        desc: 'Двойная порция, плотная крема',
        about: 'Бленд бразильской и эфиопской арабики средней обжарки. Ноты молочного шоколада и печёного яблока.',
        meta: '40 мл · 5 ккал', sizes: false, milk: false, syrups: true,
        art: { kind: 'cup', small: true, cup: '#fffaf4', liquid: '#5a3420', foam: '#b9814f', tint: '#e9c9a8' }
      },
      {
        id: 'americano', cat: 'coffee', name: 'Американо', price: 180,
        desc: 'Эспрессо и горячая вода',
        about: 'Классика для тех, кто любит чистый вкус кофе. По желанию добавим молоко или сироп.',
        meta: '15 ккал', sizes: true, milk: true, syrups: true,
        art: { kind: 'cup', cup: '#ffffff', band: '#2f2a26', liquid: '#4a2a18', foam: '#7b4a2b', tint: '#e4d2c0' }
      },
      {
        id: 'cappuccino', cat: 'coffee', name: 'Капучино', price: 220, badge: 'Хит',
        desc: 'Эспрессо, молоко и бархатная пена',
        about: 'Двойной эспрессо и молоко, взбитое в плотную микропену. Рисуем латте-арт на каждой чашке.',
        meta: '120 ккал', sizes: true, milk: true, syrups: true,
        art: { kind: 'cup', cup: '#ffffff', band: '#c9733a', liquid: '#a8663c', foam: '#f4e6d4', latte: true, tint: '#f3d1b0' }
      },
      {
        id: 'latte', cat: 'coffee', name: 'Латте', price: 240,
        desc: 'Больше молока, мягкий вкус',
        about: 'Нежный молочный напиток с одной порцией эспрессо. Хорошо сочетается с ванильным сиропом.',
        meta: '170 ккал', sizes: true, milk: true, syrups: true,
        art: { kind: 'cup', cup: '#f6efe6', band: '#e0b48a', liquid: '#c28a5c', foam: '#f7ecdf', latte: true, tint: '#f1dcc4' }
      },
      {
        id: 'flatwhite', cat: 'coffee', name: 'Флэт уайт', price: 260,
        desc: 'Двойной ристретто и тонкая пена',
        about: 'Насыщенный кофейный вкус и шелковистая текстура. Для тех, кому капучино слишком молочный.',
        meta: '110 ккал', sizes: true, milk: true, syrups: true,
        art: { kind: 'cup', cup: '#2f2a26', band: '#c9733a', liquid: '#8f5532', foam: '#efdcc6', latte: true, tint: '#dcc3ab' }
      },
      {
        id: 'raf', cat: 'coffee', name: 'Раф ванильный', price: 290,
        desc: 'Сливки, ванильный сахар, эспрессо',
        about: 'Эспрессо, взбитый вместе со сливками и ванильным сахаром. Сладкий и очень нежный.',
        meta: '290 ккал', sizes: true, milk: false, syrups: true,
        art: { kind: 'cup', cup: '#ffffff', band: '#f0c96b', liquid: '#e8cfa9', foam: '#fbf3e6', tint: '#f6e3b6', dots: '#c9a15a' }
      },
      {
        id: 'bumble', cat: 'coffee', name: 'Бамбл-кофе', price: 310, badge: 'Новинка',
        desc: 'Апельсиновый сок, карамель, эспрессо',
        about: 'Слоистый холодный напиток: карамельный сироп, свежевыжатый апельсиновый сок и эспрессо со льдом.',
        meta: '300 мл · 160 ккал', sizes: false, milk: false, syrups: false,
        art: { kind: 'glass', liquid: '#5b3420', liquid2: '#f39a2b', split: 62, level: 34, straw: '#2f2a26', garnish: '#f7a93b', garnish2: '#ffd37a', tint: '#ffd9a8' }
      },
      {
        id: 'coldbrew', cat: 'coffee', name: 'Колд брю', price: 270,
        desc: 'Кофе холодной экстракции 16 часов',
        about: 'Мягкий, без горечи и с природной сладостью. Подаём со льдом, можно с молоком.',
        meta: '5 ккал', sizes: true, milk: true, syrups: true,
        art: { kind: 'glass', liquid: '#3d2416', level: 38, straw: '#c9733a', tint: '#d9c7b5' }
      },

      // ───── Не кофе ─────
      {
        id: 'cocoa', cat: 'notcoffee', name: 'Какао с маршмеллоу', price: 230,
        desc: 'Бельгийский шоколад и зефирки',
        about: 'Горячий шоколадный напиток на молоке с маршмеллоу сверху. Любимец детей и взрослых.',
        meta: '260 ккал', sizes: true, milk: true, syrups: true,
        art: { kind: 'cup', cup: '#d8443a', band: '#ffffff', liquid: '#6b3a24', marsh: true, tint: '#f6c3bd' }
      },
      {
        id: 'matcha', cat: 'notcoffee', name: 'Матча-латте', price: 290,
        desc: 'Японский чай матча на молоке',
        about: 'Церемониальная матча, взбитая венчиком, и молоко. Отлично раскрывается с кокосовым сиропом.',
        meta: '150 ккал', sizes: true, milk: true, syrups: true,
        art: { kind: 'cup', cup: '#ffffff', band: '#7aa44a', liquid: '#86b04f', foam: '#d8e8b9', latte: true, tint: '#d7e8bf' }
      },
      {
        id: 'seabuckthorn', cat: 'notcoffee', name: 'Чай облепиховый', price: 250,
        desc: 'Облепиха, мёд, апельсин и мята',
        about: 'Согревающий чай из перетёртой облепихи с мёдом, долькой апельсина и свежей мятой.',
        meta: '120 ккал', sizes: true, milk: false, syrups: false,
        art: { kind: 'cup', cup: '#ffffff', band: '#f29a2e', liquid: '#f2a032', tag: '#f29a2e', tint: '#ffe0b0' }
      },
      {
        id: 'lemonade', cat: 'notcoffee', name: 'Лимонад «Малина — базилик»', price: 260,
        desc: 'Малиновое пюре, базилик, содовая',
        about: 'Освежающий домашний лимонад: малина, зелёный базилик, лайм и газированная вода со льдом.',
        meta: '400 мл · 110 ккал', sizes: false, milk: false, syrups: false,
        art: { kind: 'glass', liquid: '#e2557a', level: 36, straw: '#ffffff', leaf: '#5f9a3c', berries: '#c2244f', tint: '#fbc6d3' }
      },

      // ───── Десерты ─────
      {
        id: 'cheesecake', cat: 'desserts', name: 'Чизкейк «Нью-Йорк»', price: 320, badge: 'Хит',
        desc: 'Сливочный, с ягодным соусом',
        about: 'Классический запечённый чизкейк на песочной основе с соусом из лесных ягод.',
        meta: '130 г · 410 ккал',
        art: { kind: 'cake', variant: 'cheesecake', sponge: '#fbe7c2', crust: '#c48a4a', frost: '#f6dcae', sauce: '#b8203f', tint: '#f9d7c8' }
      },
      {
        id: 'carrotcake', cat: 'desserts', name: 'Морковный торт', price: 340,
        desc: 'Пряный бисквит, сливочный крем',
        about: 'Влажный бисквит с морковью, грецким орехом и корицей. Крем на сливочном сыре.',
        meta: '140 г · 450 ккал',
        art: { kind: 'cake', variant: 'carrot', sponge: '#d98a3f', cream: '#fbf3e4', frost: '#fbf3e4', top: '#8a5a32', tint: '#fbd9b4' }
      },
      {
        id: 'croissant', cat: 'desserts', name: 'Круассан миндальный', price: 240,
        desc: 'Миндальный крем и лепестки',
        about: 'Слоёный круассан на сливочном масле с франжипаном и миндальными лепестками.',
        meta: '110 г · 420 ккал',
        art: { kind: 'croissant', light: '#efb565', mid: '#dd9645', dark: '#c27a33', tint: '#fbe1b5' }
      },
      {
        id: 'cookie', cat: 'desserts', name: 'Печенье с шоколадом', price: 120,
        desc: 'Хрустящее снаружи, мягкое внутри',
        about: 'Большое американское печенье с кусочками тёмного шоколада и щепоткой морской соли.',
        meta: '80 г · 340 ккал',
        art: { kind: 'cookie', dough: '#d9a35f', edge: '#c18646', chips: '#4a2a18', tint: '#f1dcc0' }
      },

      // ───── Завтраки ─────
      {
        id: 'syrniki', cat: 'breakfast', name: 'Сырники со сметаной', price: 390, badge: 'Хит',
        desc: 'Три сырника, сметана и ягоды',
        about: 'Сырники из фермерского творога, обжаренные до золотистой корочки. Подаём со сметаной и ягодами.',
        meta: '220 г · 480 ккал',
        art: { kind: 'syrniki', top: '#e9a24e', side: '#c98234', cream: '#fffdf8', berries: '#d0274a', tint: '#fde0bd' }
      },
      {
        id: 'oatmeal', cat: 'breakfast', name: 'Овсянка с ягодами', price: 290,
        desc: 'На молоке, с мёдом и черникой',
        about: 'Овсяная каша на молоке с мёдом, черникой, малиной и бананом. Можно на растительном молоке — скажите в комментарии.',
        meta: '300 г · 360 ккал',
        art: { kind: 'bowl', bowl: '#5b7fa6', content: '#f2e3c6', toppings: ['#3f3a7a', '#d0274a', '#3f3a7a', '#f5d77a', '#d0274a'], tint: '#d3dff0' }
      },
      {
        id: 'avotoast', cat: 'breakfast', name: 'Тост с авокадо и яйцом', price: 420,
        desc: 'Цельнозерновой хлеб, яйцо пашот',
        about: 'Цельнозерновой тост, крем из авокадо с лаймом, яйцо пашот, кунжут и микрозелень.',
        meta: '210 г · 390 ккал',
        art: { kind: 'toast', crust: '#b8773a', crumb: '#e6b97a', avocado: '#9cc45b', tint: '#dcebc4' }
      },
      {
        id: 'granola', cat: 'breakfast', name: 'Гранола с йогуртом', price: 330, badge: 'Веган',
        desc: 'Кокосовый йогурт, манго, орехи',
        about: 'Домашняя запечённая гранола с орехами, кокосовый йогурт, манго и семена чиа.',
        meta: '250 г · 410 ккал',
        art: { kind: 'bowl', bowl: '#e7d6c2', content: '#fbf6ee', granola: '#c48a4a', toppings: ['#f5a623', '#f5a623', '#3f3a7a', '#f5a623'], tint: '#fbe6c4' }
      },

      // ───── Сезонное ─────
      {
        id: 'pumpkinlatte', cat: 'seasonal', name: 'Тыквенный латте', price: 320, badge: 'Сезон',
        desc: 'Тыквенное пюре, пряности, корица',
        about: 'Латте с домашним пюре из запечённой тыквы, корицей, мускатным орехом и гвоздикой.',
        meta: '230 ккал', sizes: true, milk: true, syrups: true,
        art: { kind: 'cup', cup: '#ffffff', band: '#e67a22', liquid: '#d9893f', foam: '#f8e2c4', dots: '#9a5a26', tint: '#fdd2a6' }
      },
      {
        id: 'mulled', cat: 'seasonal', name: 'Глинтвейн безалкогольный', price: 290, badge: 'Сезон',
        desc: 'Вишнёвый сок, апельсин, пряности',
        about: 'Горячий вишнёво-виноградный сок с апельсином, корицей, бадьяном и гвоздикой. Без алкоголя.',
        meta: '160 ккал', sizes: true, milk: false, syrups: false,
        art: { kind: 'cup', cup: '#f6efe6', band: '#8e1f2e', liquid: '#8e1f2e', garnish: '#f39a2b', garnish2: '#ffd37a', tint: '#f2c0c3' }
      },
      {
        id: 'gingerbread', cat: 'seasonal', name: 'Имбирный пряник', price: 150, badge: 'Сезон',
        desc: 'С глазурью, ручная роспись',
        about: 'Пряник с имбирём, корицей и мёдом. Каждый расписываем глазурью вручную.',
        meta: '60 г · 230 ккал',
        art: { kind: 'gingerbread', dough: '#c47a3a', icing: '#ffffff', buttons: '#d8443a', tint: '#f6d3b4' }
      }
    ]
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MENU;
  } else {
    root.MENU = MENU;
  }
})(typeof window !== 'undefined' ? window : this);
