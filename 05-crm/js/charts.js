/*
 * charts.js — графики на чистом SVG без библиотек.
 * Цвета берутся из CSS-переменных, поэтому графики сами подстраиваются под светлую/тёмную тему.
 */
(function (root) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /** «Красивый» верх оси и шаг делений для целых значений. */
  function niceScale(max, ticks) {
    ticks = ticks || 4;
    if (max <= 0) return { max: ticks, step: 1 };
    var rawStep = max / ticks;
    var mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    var steps = [1, 2, 2.5, 5, 10];
    var step = mag;
    for (var i = 0; i < steps.length; i++) {
      if (steps[i] * mag >= rawStep) { step = steps[i] * mag; break; }
    }
    step = Math.max(1, Math.round(step));
    return { max: Math.ceil(max / step) * step, step: step };
  }

  /** Ширина области построения без внутренних отступов контейнера. */
  function contentWidth(el) {
    var cs = window.getComputedStyle(el);
    return el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  }

  function makeTooltip(el) {
    var tip = el.querySelector('.chart-tip');
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'chart-tip';
      tip.setAttribute('role', 'presentation');
      el.appendChild(tip);
    }
    return tip;
  }

  function placeTip(el, tip, x, y) {
    var w = el.clientWidth;
    tip.classList.add('is-visible');
    var tw = tip.offsetWidth;
    var left = Math.min(Math.max(x - tw / 2, 4), w - tw - 4);
    tip.style.left = left + 'px';
    tip.style.top = Math.max(y - tip.offsetHeight - 12, 0) + 'px';
  }

  /**
   * Площадной график по дням.
   * data: [{ label, count }], opts: { ariaLabel }
   */
  function areaChart(el, data, opts) {
    opts = opts || {};
    var W = Math.max(contentWidth(el), 280);
    var H = opts.height || 240;
    var pad = { t: 16, r: 12, b: 28, l: 34 };
    var iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
    var maxVal = Math.max.apply(null, data.map(function (d) { return d.count; }).concat([0]));
    var sc = niceScale(maxVal, 4);
    var n = data.length;
    var x = function (i) { return pad.l + (n <= 1 ? iw / 2 : i * iw / (n - 1)); };
    var y = function (v) { return pad.t + ih - (v / sc.max) * ih; };

    var parts = [];
    parts.push('<defs><linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" style="stop-color:var(--chart-1);stop-opacity:0.26"/>' +
      '<stop offset="100%" style="stop-color:var(--chart-1);stop-opacity:0"/></linearGradient></defs>');

    // Сетка и подписи оси Y
    for (var v = 0; v <= sc.max; v += sc.step) {
      var yy = y(v).toFixed(1);
      parts.push('<line class="chart-grid" x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + yy + '" y2="' + yy + '"/>');
      parts.push('<text class="chart-axis" x="' + (pad.l - 8) + '" y="' + yy + '" dy="0.32em" text-anchor="end">' + v + '</text>');
    }

    // Подписи оси X — примерно 6 штук, без наложений
    var every = Math.max(1, Math.ceil(n / (W < 480 ? 4 : 7)));
    data.forEach(function (d, i) {
      if ((n - 1 - i) % every === 0) {
        parts.push('<text class="chart-axis" x="' + x(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(d.label) + '</text>');
      }
    });

    var line = data.map(function (d, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(d.count).toFixed(1); }).join(' ');
    var area = line + ' L' + x(n - 1).toFixed(1) + ' ' + y(0) + ' L' + x(0).toFixed(1) + ' ' + y(0) + ' Z';
    parts.push('<path d="' + area + '" fill="url(#areaGrad)"/>');
    parts.push('<path class="chart-line" d="' + line + '"/>');

    // Слой наведения: вертикальная линия и точка
    parts.push('<line class="chart-cross" x1="0" x2="0" y1="' + pad.t + '" y2="' + (pad.t + ih) + '" visibility="hidden"/>');
    parts.push('<circle class="chart-dot" r="4.5" cx="0" cy="0" visibility="hidden"/>');
    parts.push('<rect class="chart-hit" x="' + pad.l + '" y="' + pad.t + '" width="' + iw + '" height="' + ih + '" fill="transparent"/>');

    el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="' +
      esc(opts.ariaLabel || 'График') + '">' + parts.join('') + '</svg>' +
      '<table class="sr-only"><caption>' + esc(opts.ariaLabel || '') + '</caption><tbody>' +
      data.map(function (d) { return '<tr><th scope="row">' + esc(d.label) + '</th><td>' + d.count + '</td></tr>'; }).join('') +
      '</tbody></table>';

    var svg = el.querySelector('svg');
    var cross = svg.querySelector('.chart-cross');
    var dot = svg.querySelector('.chart-dot');
    var hit = svg.querySelector('.chart-hit');
    var tip = makeTooltip(el);
    var fmt = opts.formatTip || function (d) {
      return '<b>' + esc(d.label) + '</b><span>' + d.count + ' ' + root.CRMLogic.plural(d.count, ['заявка', 'заявки', 'заявок']) + '</span>';
    };

    function show(evt) {
      var rect = svg.getBoundingClientRect();
      var scale = W / rect.width;
      var px = (evt.clientX - rect.left) * scale;
      var i = Math.round((px - pad.l) / (iw / Math.max(n - 1, 1)));
      i = Math.max(0, Math.min(n - 1, i));
      var cx = x(i), cy = y(data[i].count);
      cross.setAttribute('x1', cx); cross.setAttribute('x2', cx);
      cross.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', cx); dot.setAttribute('cy', cy);
      dot.setAttribute('visibility', 'visible');
      tip.innerHTML = fmt(data[i]);
      placeTip(el, tip, svg.offsetLeft + cx / scale, svg.offsetTop + cy / scale);
    }
    function hide() {
      cross.setAttribute('visibility', 'hidden');
      dot.setAttribute('visibility', 'hidden');
      tip.classList.remove('is-visible');
    }
    hit.addEventListener('pointermove', show);
    hit.addEventListener('pointerdown', show);
    hit.addEventListener('pointerleave', hide);
  }

  /**
   * Горизонтальные столбцы (одна серия): подпись слева, значение справа.
   * items: [{ label, value, hint }]
   */
  function barList(el, items, opts) {
    opts = opts || {};
    var W = Math.max(contentWidth(el), 240);
    var rowH = 40, barH = 12;
    var labelW = Math.min(120, W * 0.34), valueW = 44;
    var H = items.length * rowH;
    var max = Math.max.apply(null, items.map(function (d) { return d.value; }).concat([1]));
    var bw = W - labelW - valueW;
    var parts = [];
    items.forEach(function (d, i) {
      var cy = i * rowH + rowH / 2;
      var w = d.value > 0 ? Math.max(4, (d.value / max) * bw) : 0;
      parts.push('<g class="bar-row" data-i="' + i + '">');
      parts.push('<rect x="0" y="' + (i * rowH) + '" width="' + W + '" height="' + rowH + '" fill="transparent"/>');
      parts.push('<text class="chart-label" x="0" y="' + cy + '" dy="0.32em">' + esc(d.label) + '</text>');
      parts.push('<rect class="chart-track" x="' + labelW + '" y="' + (cy - barH / 2) + '" width="' + bw + '" height="' + barH + '" rx="4"/>');
      if (w) parts.push('<rect class="chart-bar" x="' + labelW + '" y="' + (cy - barH / 2) + '" width="' + w.toFixed(1) + '" height="' + barH + '" rx="4"/>');
      parts.push('<text class="chart-value" x="' + W + '" y="' + cy + '" dy="0.32em" text-anchor="end">' + d.value + '</text>');
      parts.push('</g>');
    });
    el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="' +
      esc(opts.ariaLabel || 'Диаграмма') + '">' + parts.join('') + '</svg>';

    var svg = el.querySelector('svg');
    var tip = makeTooltip(el);
    Array.prototype.forEach.call(svg.querySelectorAll('.bar-row'), function (g) {
      var i = +g.getAttribute('data-i');
      g.addEventListener('pointerenter', function () {
        var rect = svg.getBoundingClientRect();
        var scale = rect.width / W;
        tip.innerHTML = '<b>' + esc(items[i].label) + '</b><span>' + esc(items[i].hint || items[i].value) + '</span>';
        placeTip(el, tip, svg.offsetLeft + (labelW + bw / 2) * scale, svg.offsetTop + (i * rowH + 6) * scale);
        g.classList.add('is-hover');
      });
      g.addEventListener('pointerleave', function () {
        tip.classList.remove('is-visible');
        g.classList.remove('is-hover');
      });
    });
  }

  root.CRMCharts = { areaChart: areaChart, barList: barList, niceScale: niceScale };
})(window);
