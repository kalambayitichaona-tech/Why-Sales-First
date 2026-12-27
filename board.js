// Comparative dashboard: this year against budget and against last year.
const BLUE = '#8ea2ff', TEAL = '#2dd4bf';
const short = n => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const whole = n => n.toLocaleString(undefined, { maximumFractionDigits: 0 });

// Two series side by side, as lines or bars. Tap a column to read its values.
function pairChart(labels, series, kind) {
  const W = 320, H = 170, left = 42, right = 314, top = 10, bottom = 142;
  const all = series.flatMap(s => s.values).filter(v => v !== null);
  const high = Math.max(...all, 0) || 1, low = Math.min(...all, 0);
  const y = v => bottom - (v - low) / (high - low) * (bottom - top);
  const step = (right - left) / labels.length, mid = i => left + step * (i + 0.5);
  const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', 'aria-label':
    labels.map((l, i) => `${l}: ` + series.map(s => `${s.name} ${s.values[i] === null ? 'none' : money(s.values[i])}`).join(', ')).join('. ') });
  for (const v of [low, (low + high) / 2, high]) {
    chart.append(svg('line', { x1: left, x2: right, y1: y(v), y2: y(v), class: 'base', opacity: 0.4 }),
      svg('text', { x: left - 4, y: y(v) + 3, class: 'axis', 'text-anchor': 'end' }, short(v)));
  }
  const colors = [BLUE, TEAL];
  series.forEach((s, n) => {
    if (kind === 'line') {
      const points = s.values.map((v, i) => v === null ? null : [mid(i), y(v)]).filter(Boolean);
      chart.append(svg('polyline', { points: points.map(p => p.join(',')).join(' '), fill: 'none',
        stroke: colors[n], 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
      for (const [cx, cy] of points) chart.append(svg('circle', { cx, cy, r: 2.5, fill: colors[n] }));
    } else {
      const width = Math.min(14, step * 0.32);
      s.values.forEach((v, i) => {
        if (v === null) return;
        chart.append(svg('rect', { x: mid(i) + (n - 1) * width, y: Math.min(y(v), y(0)), width,
          height: Math.abs(y(v) - y(0)), rx: 2, fill: colors[n] }));
      });
    }
  });
  const readout = element('div', { className: 'muted', textContent: 'Tap a column to see values.' });
  const room = Math.max(3, Math.floor(step / 5));
  labels.forEach((label, i) => {
    if (labels.length <= 8 || i % 2 === 0) {
      chart.append(svg('text', { x: mid(i), y: H - 10, class: 'axis', 'text-anchor': 'middle' },
        label.length > room ? label.slice(0, room - 1) + '…' : label));
    }
    const hit = svg('rect', { x: left + step * i, y: top, width: step, height: H - top, fill: 'transparent' });
    hit.addEventListener('click', () => {
      readout.textContent = `${label}: ` + series.map(s => `${s.name} ${s.values[i] === null ? '-' : money(s.values[i])}`).join(', ');
    });
    chart.append(hit);
  });
  const legend = element('div', { className: 'legend' }, ...series.map((s, n) => {
    const swatch = element('i');
    swatch.style.background = colors[n];
    return element('span', {}, swatch, s.name);
  }));
  return [chart, legend, readout];
}

function drawBoard(scope) {
  const budgetCol = data.cols.budget;
  const growth = Number($('growth').value) || 0;
  const years = [...new Set(data.list.map(x => x.date.key.slice(0, 4)))].sort();
  const year = $('fYear').value || data.last.key.slice(0, 4);
  const month = $('fMonth').value;
  const lastYear = String(year - 1);
  const rowsOf = y => scope.filter(x => x.date.key.startsWith(y) && (!month || x.date.key.endsWith('-' + month)));
  // Last year is cut off where this year's data stops, so the two are comparable.
  const reached = y => y === data.last.key.slice(0, 4) ? data.last.key.slice(5) : '12';
  const pastOf = y => rowsOf(String(y - 1)).filter(x => x.date.key.slice(5) <= reached(y));
  const sum = list => list.reduce((s, x) => s + x.amount, 0);
  // With no budget column, budget is last year plus the target growth.
  const budgetOf = (actualRows, pastRows) => budgetCol ? actualRows.reduce((s, x) => s + number(x, budgetCol), 0)
    : pastRows.length ? sum(pastRows) * (1 + growth / 100) : null;

  const now = rowsOf(year), past = pastOf(year);
  const actual = sum(now), before = past.length ? sum(past) : null, budget = budgetOf(now, past);
  const percent = (a, b) => b > 0 ? (a - b) / b * 100 : null;
  const signed = n => n === null ? '-' : `${n > 0 ? '+' : ''}${n.toFixed(2)}%`;
  const budgetName = budgetCol ? 'Budget' : `Budget (${lastYear} ${growth < 0 ? '-' : '+'} ${Math.abs(growth)}%)`;
  const figures = [
    [`${year} sales`, whole(actual), 'k1'],
    [budgetName, budget === null ? '-' : whole(budget), 'k2'],
    ['Budget variance', signed(percent(actual, budget)), 'k3'],
    [`${lastYear} sales`, before === null ? '-' : whole(before), 'k4'],
    ['Sales growth', signed(percent(actual, before)), 'k5']
  ];
  $('boardKpis').replaceChildren(...figures.map(([label, value, color]) => element('div', { className: 'tile ' + color },
    element('b', { textContent: value }), element('span', { textContent: label }))));

  $('years').replaceChildren(...years.map(y => {
    const button = element('button', { textContent: y, className: y === year ? '' : 'alt', ariaPressed: String(y === year) });
    button.addEventListener('click', () => { $('fYear').value = y; setupMonths(); render(); });
    return button;
  }));
  $('budgetInput').hidden = !!budgetCol;

  const charts = [];
  const pair = (box, title, labels, series, kind) => {
    $(box).replaceChildren();
    if (!labels.length) return;
    $(box).append(card(title, ...pairChart(labels, series, kind)));
    charts.push({ title, type: 'pair', kind, labels, series });
  };

  const monthKeys = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))
    .filter(m => m <= reached(year) && (!month || m === month));
  const inMonth = (list, m) => list.filter(x => x.date.key.endsWith('-' + m));
  pair('actualBudget', 'Actual vs budget sales', monthKeys.map(m => new Date(2000, m - 1, 1).toLocaleString('en', { month: 'short' })), [
    { name: 'Actual', values: monthKeys.map(m => sum(inMonth(now, m))) },
    { name: 'Budget', values: monthKeys.map(m => budgetOf(inMonth(now, m), inMonth(past, m))) }
  ], month ? 'bar' : 'line');

  const compared = years.filter(y => rowsOf(y).length && pastOf(y).length).slice(-5);
  pair('yearPair', 'Current year vs past year sales', compared, [
    { name: 'Current year', values: compared.map(y => sum(rowsOf(y))) },
    { name: 'Past year', values: compared.map(y => sum(pastOf(y))) }
  ], 'bar');

  const col = data.cols.sub || data.cols.category;
  const keyOf = x => col ? valueOf(x, col) : x.name;
  const nowBy = groupBy(now, keyOf), pastBy = groupBy(past, keyOf);
  const top = [...nowBy].sort((a, b) => sum(b[1]) - sum(a[1])).slice(0, 6).map(g => g[0]);
  pair('productPair', `Budget vs actual sales by ${col === data.cols.sub && col ? 'sub-category' : col ? 'category' : 'product'}`, top, [
    { name: 'Actual', values: top.map(k => sum(nowBy.get(k))) },
    { name: 'Budget', values: top.map(k => budgetOf(nowBy.get(k), pastBy.get(k) || [])) }
  ], 'bar');

  // Ring: how much of the budget is reached, split by category.
  $('budgetRing').replaceChildren();
  if (budget > 0) {
    const reachedPercent = actual / budget * 100;
    const groupCol = data.cols.category || data.cols.region;
    const parts = groupCol ? sumBy(now, groupCol, x => x.amount).filter(p => p[1] > 0).slice(0, 8) : [['Actual', actual]];
    const ring = svg('svg', { viewBox: '0 0 120 120', class: 'donut', role: 'img',
      'aria-label': `${reachedPercent.toFixed(0)}% of budget reached` });
    ring.append(svg('circle', { cx: 60, cy: 60, r: 45, fill: 'none', stroke: '#2a0f57', 'stroke-width': 18 }));
    let start = 0;
    const scale = Math.min(100, reachedPercent) / (parts.reduce((s, p) => s + p[1], 0) || 1);
    const legend = element('div', { className: 'legend' });
    parts.forEach(([label, value], i) => {
      const share = value * scale;
      ring.append(svg('circle', { cx: 60, cy: 60, r: 45, fill: 'none', stroke: SHADES[i], 'stroke-width': 18,
        pathLength: 100, 'stroke-dasharray': `${share} ${100 - share}`, 'stroke-dashoffset': -start, transform: 'rotate(-90 60 60)' }));
      start += share;
      const swatch = element('i');
      swatch.style.background = SHADES[i];
      legend.append(element('span', {}, swatch, label));
    });
    ring.append(svg('text', { x: 60, y: 67, 'text-anchor': 'middle', class: 'center' }, `${reachedPercent.toFixed(0)}%`));
    $('budgetRing').append(card('Budget reached', ring, legend));
  }

  result.kpis = [...figures.map(f => [f[0], f[1], '']), ...result.kpis.map(k => [k[0], k[1], ''])
    .filter(k => k[0] !== 'Total sales')];
  result.charts.unshift(...charts);
}
