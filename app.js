const $ = id => document.getElementById(id);
let rows = [], result = null, data = null;
let tableSort = { key: 'Sales', down: true }, tableAll = false;

const money = n => n.toLocaleString(undefined, { maximumFractionDigits: 2 });
const monthName = k => new Date(k + '-01T12:00:00').toLocaleString('en', { month: 'short', year: 'numeric' });

// Reads 1,234.50 / 1.234,50 / €12 / (5.00). Returns NaN if not a number.
function toNumber(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').trim();
  const negative = /^\(.*\)$/.test(s) || s.includes('-');
  s = s.replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return NaN;
  const comma = s.lastIndexOf(','), dot = s.lastIndexOf('.');
  if (comma > -1 && dot > -1) {
    s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (comma > -1) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if ((s.match(/\./g) || []).length > 1) {
    s = s.replace(/\./g, '');
  }
  return (negative ? -1 : 1) * Number(s);
}

// Returns {key: 'YYYY-MM', day} or null.
function toDate(v, order) {
  let y, m, d, x;
  if (v instanceof Date) {
    // SheetJS dates can be a few seconds off midnight, so round to the nearest day.
    const r = new Date(v.getTime() + 12 * 3600 * 1000);
    y = r.getFullYear(); m = r.getMonth() + 1; d = r.getDate();
  } else {
    const s = String(v ?? '').trim();
    if ((x = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) [y, m, d] = [+x[1], +x[2], +x[3]];
    else if ((x = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/))) {
      [d, m, y] = order === 'mdy' ? [+x[2], +x[1], +x[3]] : [+x[1], +x[2], +x[3]];
      if (y < 100) y += 2000;
    } else return null;
  }
  const check = new Date(y, m - 1, d);
  if (check.getMonth() !== m - 1 || check.getDate() !== d) return null;
  return { key: `${y}-${String(m).padStart(2, '0')}`, day: d };
}

// First heading containing one of the words; ID and code columns only if nothing else fits.
function guess(heads, words) {
  const isCode = h => /(\bid\b|_id\b|code|number)/i.test(h);
  for (const list of [heads.filter(h => !isCode(h)), heads]) {
    for (const w of words) {
      const hit = list.find(h => h.toLowerCase().includes(w));
      if (hit) return hit;
    }
  }
  return '';
}

function summarise() {
  const heads = Object.keys(rows[0]);
  const title = document.createElement('h2');
  title.textContent = `${heads.length} headings, ${money(rows.length)} rows`;
  const items = heads.map(h => {
    const values = rows.map(r => r[h]).filter(v => String(v).trim() !== '');
    const isDate = values.length && values.every(v => v instanceof Date || toDate(v, $('order').value));
    const isNumber = values.length && values.every(v => typeof v === 'number' || /^-?[€$£]?\s?-?[\d.,]+%?$/.test(String(v).trim()));
    let text;
    if (!values.length) text = 'Empty';
    else if (isDate) {
      const days = values.map(v => { const d = toDate(v, $('order').value); return `${d.key}-${String(d.day).padStart(2, '0')}`; }).sort();
      text = `Dates from ${days[0]} to ${days[days.length - 1]}`;
    } else if (isNumber) {
      let low = Infinity, high = -Infinity;
      for (const v of values) { const n = toNumber(v); low = Math.min(low, n); high = Math.max(high, n); }
      text = `Numbers from ${money(low)} to ${money(high)}`;
    } else text = `Text, ${money(new Set(values.map(String)).size)} different values, e.g. ${String(values[0]).slice(0, 40)}`;
    const blank = rows.length - values.length;
    const box = document.createElement('div'), b = document.createElement('b'), d = document.createElement('div');
    box.className = 'col'; d.className = 'muted';
    b.textContent = h; d.textContent = text + (blank && values.length ? `. ${money(blank)} blank` : '');
    box.append(b, d);
    return box;
  });
  $('summary').replaceChildren(title, ...items);
}

const TABS = ['overview', 'products', 'places', 'customers', 'table'];
function showTab(name) {
  for (const t of TABS) {
    $(t).hidden = t !== name;
    $('tab-' + t).setAttribute('aria-selected', String(t === name));
  }
}

function showColumns(open) {
  $('map').hidden = !open;
  $('colBtn').setAttribute('aria-expanded', String(open));
}

// An exact heading wins, so "Region" is preferred over "Country/Region".
function findColumn(heads, words) {
  for (const w of words) {
    const hit = heads.find(h => h.trim().toLowerCase() === w);
    if (hit) return hit;
  }
  return guess(heads, words);
}

function card(title, ...children) {
  const box = document.createElement('div'), h = document.createElement('h2');
  box.className = 'card'; h.textContent = title;
  box.append(h, ...children);
  return box;
}

// Extra columns the dashboard can use. A missing one is left out.
const COLUMNS = {
  order: ['order id', 'order_id', 'invoice', 'receipt', 'order number'],
  profit: ['profit', 'kâr'],
  qty: ['quantity', 'qty', 'adet', 'miktar'],
  category: ['category', 'kategori'],
  sub: ['sub-category', 'subcategory', 'sub category'],
  segment: ['segment'],
  region: ['region', 'bölge'],
  state: ['state/province', 'state', 'province'],
  city: ['city', 'şehir'],
  customer: ['customer name', 'customer', 'müşteri']
};
const FILTERS = [['fCategory', 'category'], ['fRegion', 'region'], ['fSegment', 'segment']];

const valueOf = (x, col) => String(x.r[col]).trim() || '(blank)';
const number = (x, col) => { const n = toNumber(x.r[col]); return Number.isFinite(n) ? n : 0; };

function element(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...children);
  return e;
}

function svg(tag, attributes, text) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

// Sales, profit, orders and units for a set of rows.
function totalsOf(list) {
  const { order, profit, qty } = data.cols;
  const t = { Sales: 0, Rows: list.length };
  const orders = new Set();
  if (profit) t.Profit = 0;
  if (qty) t.Units = 0;
  for (const x of list) {
    t.Sales += x.amount;
    if (profit) t.Profit += number(x, profit);
    if (qty) t.Units += number(x, qty);
    if (order) { const id = String(x.r[order]).trim(); if (id) orders.add(id); }
  }
  if (profit) t.Margin = t.Sales > 0 ? t.Profit / t.Sales * 100 : null;
  if (orders.size) { t.Orders = orders.size; t['Average order'] = t.Sales / orders.size; }
  return t;
}

function groupBy(list, keyOf) {
  const map = new Map();
  for (const x of list) {
    const k = keyOf(x);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(x);
  }
  return map;
}

// Adds up a value for each name, biggest first.
function sumBy(list, col, value) {
  return [...groupBy(list, x => col === data.product ? x.name : valueOf(x, col))]
    .map(([k, group]) => [k, group.reduce((s, x) => s + value(x), 0)])
    .sort((a, b) => b[1] - a[1]);
}

function setupFilters() {
  const options = values => [new Option('All', ''), ...values.map(([v, label]) => new Option(label ?? v, v))];
  const years = [...new Set(data.list.map(x => x.date.key.slice(0, 4)))].sort();
  $('fYear').replaceChildren(...options(years.map(y => [y])));
  $('fMonth').replaceChildren();
  setupMonths();
  for (const [id, key] of FILTERS) {
    const col = data.cols[key];
    $(id).parentElement.hidden = !col;
    $(id).replaceChildren(...options(col ? [...new Set(data.list.map(x => valueOf(x, col)))].sort().map(v => [v]) : []));
  }
}

// Offers only months that have sales in the chosen year.
function setupMonths() {
  const year = $('fYear').value, chosen = $('fMonth').value;
  const months = [...new Set(data.list.filter(x => !year || x.date.key.startsWith(year)).map(x => x.date.key.slice(5)))].sort();
  $('fMonth').replaceChildren(new Option('All', ''), ...months.map(m =>
    new Option(new Date(2000, m - 1, 1).toLocaleString('en', { month: 'long' }), m)));
  $('fMonth').value = months.includes(chosen) ? chosen : '';
}

function filterText() {
  return ['fYear', 'fMonth', ...FILTERS.map(f => f[0])]
    .filter(id => $(id).value).map(id => $(id).selectedOptions[0].text).join(', ');
}

// Rows for the chosen filters, and the same rows a year earlier.
function filtered() {
  const scope = data.list.filter(x => FILTERS.every(([id, key]) => !$(id).value || valueOf(x, data.cols[key]) === $(id).value));
  const year = $('fYear').value, month = $('fMonth').value;
  const inTime = (x, y) => (!y || x.date.key.startsWith(y)) && (!month || x.date.key.endsWith('-' + month));
  const view = scope.filter(x => inTime(x, year));
  let previous = [];
  if (year) {
    // Compare only the months that this year has reached.
    const reached = data.last.key.startsWith(year) ? data.last.key.slice(5) : '12';
    previous = scope.filter(x => inTime(x, String(year - 1)) && x.date.key.slice(5) <= reached);
  }
  return { scope, view, previous, year };
}

// Monthly totals used by Compare, Why? and Fix it.
function buildMonths(list) {
  const months = {};
  const groups = ['category', 'region'].map(label => ({ label, col: data.cols[label] || (label === 'region' && (data.cols.city || data.cols.state)) }))
    .filter(g => g.col && g.col !== data.product);
  const empty = () => ({ total: 0, products: new Map(), groups: {} });
  const put = (map, k, v) => map.set(k, (map.get(k) || 0) + v);
  for (const x of list) {
    const m = months[x.date.key] ??= empty();
    m.total += x.amount;
    put(m.products, x.name, x.amount);
    for (const g of groups) put(m.groups[g.label] ??= new Map(), valueOf(x, g.col), x.amount);
  }
  // Every month from first to last, so a month with no sales shows as zero.
  const keys = Object.keys(months).sort(), all = [];
  for (let k = keys[0]; k && k <= keys[keys.length - 1];) {
    all.push(k);
    months[k] ??= empty();
    let [y, m] = k.split('-').map(Number);
    m === 12 ? (y++, m = 1) : m++;
    k = `${y}-${String(m).padStart(2, '0')}`;
  }
  // Leave out the latest month if the data stops before it is nearly over.
  const [ly, lm] = data.last.key.split('-').map(Number);
  const partial = data.last.day < new Date(ly, lm, 0).getDate() - 2;
  const full = partial && all.length > 2 && all[all.length - 1] === data.last.key ? all.slice(0, -1) : all;
  return { months, all, full, partial, groups, last: data.last.key };
}

function setupCompare() {
  const { all, full } = result;
  const year = $('fYear').value, month = $('fMonth').value;
  const matches = k => (!year || k.startsWith(year)) && (!month || k.endsWith('-' + month));
  const b = full.filter(matches).pop() || all.filter(matches).pop() || full[full.length - 1] || data.last.key;
  const yearBefore = `${b.slice(0, 4) - 1}${b.slice(4)}`;
  const a = month && all.includes(yearBefore) ? yearBefore : all[all.indexOf(b) - 1] || b;
  const years = [...new Set(data.list.map(x => x.date.key.slice(0, 4)))].sort();
  const names = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleString('en', { month: 'short' }));
  for (const [id, key] of [['mA', a], ['mB', b]]) {
    $(id + 'm').replaceChildren(...names.map((n, i) => new Option(n, String(i + 1).padStart(2, '0'))));
    $(id + 'y').replaceChildren(...years.map(y => new Option(y, y)));
    [$(id + 'y').value, $(id + 'm').value] = key.split('-');
  }
}

function drawKpis(now, before, year) {
  const list = [['Total sales', 'Sales'], ['Total profit', 'Profit'], ['Profit margin', 'Margin'], ['Orders', 'Orders'],
    ['Average order', 'Average order'], ['Units sold', 'Units'], ['Sales rows', 'Rows']];
  result.kpis = [];
  $('kpis').replaceChildren(...list.filter(([, k]) => now[k] !== undefined && now[k] !== null).map(([label, k]) => {
    const value = k === 'Margin' ? now[k].toFixed(1) + '%' : money(now[k]);
    let change = '', up = true;
    const was = before && before[k];
    if (was !== undefined && was !== null && (k === 'Margin' || was > 0)) {
      const diff = k === 'Margin' ? now[k] - was : (now[k] - was) / was * 100;
      up = diff >= 0;
      change = `${up ? '▲' : '▼'} ${Math.abs(diff).toFixed(1)}${k === 'Margin' ? ' points' : '%'} vs ${year - 1}`;
    }
    result.kpis.push([label, value, change]);
    const box = element('div', { className: 'card' }, element('div', { className: 'muted', textContent: label }),
      element('div', { className: 'big', textContent: value }));
    if (change) box.append(element('div', { className: up ? 'up' : 'down', textContent: change }));
    return box;
  }));
}

function lineChart(points) {
  const W = 320, H = 170, left = 8, right = 312, top = 22, bottom = 140;
  const high = Math.max(...points.map(p => p[1]), 0), low = Math.min(...points.map(p => p[1]), 0);
  const x = i => points.length === 1 ? W / 2 : left + i * (right - left) / (points.length - 1);
  const y = v => bottom - (v - low) / (high - low || 1) * (bottom - top);
  const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img',
    'aria-label': 'Line chart. ' + points.map(p => `${p[0]} ${money(p[1])}`).join(', ') });
  const readout = element('div', { className: 'muted', textContent: 'Tap a point to see its value.' });
  chart.append(svg('text', { x: left, y: 12, class: 'axis' }, `Highest: ${money(high)}`),
    svg('line', { x1: left, x2: right, y1: y(0), y2: y(0), class: 'base' }),
    svg('polyline', { class: 'trend', points: points.map((p, i) => `${x(i)},${y(p[1])}`).join(' ') }));
  points.forEach((p, i) => {
    const dot = svg('circle', { cx: x(i), cy: y(p[1]), r: points.length > 24 ? 2 : 3.5, class: 'dot' });
    const hit = svg('circle', { cx: x(i), cy: y(p[1]), r: 9, fill: 'transparent' });
    hit.addEventListener('click', () => { readout.textContent = `${p[0]}: ${money(p[1])}`; });
    chart.append(dot, hit);
  });
  const marks = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];
  for (const i of marks) {
    const anchor = points.length === 1 ? 'middle' : i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle';
    chart.append(svg('text', { x: x(i), y: H - 10, class: 'axis', 'text-anchor': anchor }, points[i][0]));
  }
  return [chart, readout];
}

const SHADES = ['#c4a5ff', '#f0abfc', '#93c5fd', '#fcd34d', '#86efac', '#fca5a5', '#67e8f9', '#e9e0ff'];

function donutChart(points, total) {
  const chart = svg('svg', { viewBox: '0 0 120 120', class: 'donut', 'aria-hidden': 'true' });
  const legend = element('div');
  let start = 0;
  points.forEach(([label, value], i) => {
    const share = value / total * 100, color = SHADES[i % SHADES.length];
    chart.append(svg('circle', { cx: 60, cy: 60, r: 45, fill: 'none', stroke: color, 'stroke-width': 22,
      pathLength: 100, 'stroke-dasharray': `${share} ${100 - share}`, 'stroke-dashoffset': -start, transform: 'rotate(-90 60 60)' }));
    start += share;
    const swatch = element('i');
    swatch.style.background = color;
    legend.append(element('div', { className: 'key' }, swatch, element('span', { textContent: label }),
      element('b', { textContent: `${money(value)} (${share.toFixed(0)}%)` })));
  });
  return [chart, legend];
}

// Draws every chart for the rows that pass the filters.
function drawCharts(list) {
  const { cols, product } = data;
  const sales = x => x.amount;
  const panes = { trend: [], years: [], topProducts: [], moreProducts: [], places: [], customers: [] };
  result.charts = [];
  const chart = (pane, title, points, type = 'bar') => {
    if (!points.length) return;
    const total = points.reduce((s, p) => s + p[1], 0);
    // A donut only works for a few parts that are all positive.
    if (type === 'donut' && !(points.length <= SHADES.length && total > 0 && points.every(p => p[1] >= 0))) type = 'bar';
    let body;
    if (type === 'line') body = lineChart(points);
    else if (type === 'donut') body = donutChart(points, total);
    else { const box = element('div'); bars(box, points); body = [box]; }
    panes[pane].push(card(title, ...body));
    result.charts.push({ title, type, data: points });
  };

  const byMonth = new Map();
  for (const x of list) byMonth.set(x.date.key, (byMonth.get(x.date.key) || 0) + x.amount);
  const year = $('fYear').value, month = $('fMonth').value;
  // Show empty months as zero, up to where the data ends.
  const keys = result.all.filter(k => (!year || k.startsWith(year)) && (!month || k.endsWith('-' + month)));
  if (list.length) chart('trend', 'Monthly sales trend', keys.map(k => [monthName(k), byMonth.get(k) || 0]), 'line');
  const years = [...groupBy(list, x => x.date.key.slice(0, 4))].map(([k, g]) => [k, g.reduce((s, x) => s + x.amount, 0)]).sort();
  if (years.length > 1) chart('years', 'Sales by year', years);

  const byProduct = sumBy(list, product, sales);
  chart('topProducts', 'Top products', byProduct.slice(0, 5));
  if (byProduct.length > 5) chart('moreProducts', 'Lowest selling products', byProduct.slice(-5).reverse());
  if (cols.profit) chart('moreProducts', 'Products losing money',
    sumBy(list, product, x => number(x, cols.profit)).filter(d => d[1] < 0).reverse().slice(0, 5));

  for (const [pane, title, key, type, limit] of [
    ['moreProducts', 'Sales by category', 'category', 'donut', 8],
    ['moreProducts', 'Sales by sub-category', 'sub', 'bar', 10],
    ['customers', 'Sales by segment', 'segment', 'donut', 8],
    ['places', 'Sales by region', 'region', 'bar', 10],
    ['places', 'Top states', 'state', 'bar', 10],
    ['places', 'Top cities', 'city', 'bar', 10],
    ['customers', 'Top customers', 'customer', 'bar', 10]
  ]) {
    if (cols[key] && cols[key] !== product) chart(pane, title, sumBy(list, cols[key], sales).slice(0, limit), type);
  }
  for (const [id, cards] of Object.entries(panes)) $(id).replaceChildren(...cards);
  // A tab with nothing to show is hidden.
  $('tab-places').hidden = !(cols.state || cols.city || cols.region);
  $('tab-customers').hidden = !(cols.customer || cols.segment);
}

const DIMENSIONS = [['category', 'Category'], ['sub', 'Sub-category'], ['region', 'Region'], ['segment', 'Segment'],
  ['state', 'State'], ['product', 'Product'], ['customer', 'Customer']];

function setupTable() {
  const options = DIMENSIONS.filter(([k]) => k === 'product' || data.cols[k]).map(([k, label]) => new Option(label, k));
  $('tableBy').replaceChildren(...options);
  tableSort = { key: 'Sales', down: true };
  tableAll = false;
}

function drawTable() {
  const by = $('tableBy').value, label = $('tableBy').selectedOptions[0].text;
  const list = result.view;
  const groups = [...groupBy(list, x => by === 'product' ? x.name : valueOf(x, data.cols[by]))]
    .map(([name, g]) => ({ name, ...totalsOf(g) }));
  const keys = ['Sales', 'Profit', 'Margin', 'Orders', 'Units'].filter(k => groups.some(g => g[k] !== undefined));
  const { key, down } = tableSort;
  groups.sort((a, b) => (key === 'name' ? a.name.localeCompare(b.name) : (a[key] ?? -Infinity) - (b[key] ?? -Infinity)) * (down ? -1 : 1));
  const cell = (g, k) => g[k] === undefined || g[k] === null ? '-' : k === 'Margin' ? g[k].toFixed(1) + '%' : money(g[k]);
  const head = element('tr', {}, ...['name', ...keys].map(k => {
    const button = element('button', { textContent: (k === 'name' ? label : k) + (k === key ? (down ? ' ▼' : ' ▲') : '') });
    button.addEventListener('click', () => {
      tableSort = { key: k, down: k === tableSort.key ? !tableSort.down : k !== 'name' };
      drawTable();
    });
    return element('th', { ariaSort: k === key ? (down ? 'descending' : 'ascending') : 'none' }, button);
  }));
  const shown = tableAll ? groups : groups.slice(0, 25);
  const body = shown.map(g => element('tr', {}, element('td', { textContent: g.name }),
    ...keys.map(k => element('td', { textContent: cell(g, k) }))));
  const total = totalsOf(list);
  const foot = element('tr', {}, element('td', { textContent: 'Total' }), ...keys.map(k => element('td', { textContent: cell(total, k) })));
  $('summaryTable').replaceChildren(element('thead', {}, head), element('tbody', {}, ...body), element('tfoot', {}, foot));
  $('allRows').hidden = groups.length <= 25;
  $('allRows').textContent = tableAll ? 'Show top 25 rows' : `Show all ${money(groups.length)} rows`;
  result.table = { label, keys, count: groups.length, rows: groups.map(g => [g.name, ...keys.map(k => cell(g, k))]),
    total: ['Total', ...keys.map(k => cell(total, k))] };
}

// Redraws the dashboard after a file is read or a filter changes.
function render() {
  const { scope, view, previous, year } = filtered();
  result = { ...buildMonths(scope), view };
  drawKpis(totalsOf(view), previous.length && view.length ? totalsOf(previous) : null, year);
  drawCharts(view);
  drawTable();
  setupCompare();
  result.filters = filterText();
  $('filterNote').textContent = result.filters ? `: ${result.filters}` : '';
  $('empty').hidden = !!view.length;
  $('answer').hidden = true;
}

function load(data, type) {
  try {
    const book = XLSX.read(data, { type, raw: true, cellDates: true });
    rows = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { defval: '', raw: true });
  } catch (e) {
    rows = [];
  }
  $('out').hidden = true;
  $('map').hidden = true;
  $('colBtn').hidden = !rows.length;
  $('colBtn').setAttribute('aria-expanded', 'false');
  $('sumBtn').hidden = !rows.length;
  $('summary').hidden = true;
  $('sumBtn').setAttribute('aria-expanded', 'false');
  if (!rows.length) { $('msg').textContent = 'Could not read any rows from that file.'; return; }
  $('msg').textContent = `${rows.length} rows loaded.`;
  const heads = Object.keys(rows[0]);
  const picks = {
    cDate: guess(heads, ['order date', 'order_date', 'date', 'tarih']),
    cProduct: guess(heads, ['product name', 'item name', 'item_name', 'product', 'item', 'description', 'ürün', 'urun']),
    cAmount: guess(heads, ['total', 'amount', 'revenue', 'tutar', 'sales', 'price'])
  };
  for (const [id, pick] of Object.entries(picks)) {
    $(id).replaceChildren(new Option('Choose a column', ''), ...heads.map(h => new Option(h, h)));
    $(id).value = pick;
  }
  if (picks.cDate && picks.cProduct && picks.cAmount) analyse();
  if ($('out').hidden) showColumns(true);
}

function analyse() {
  const [cd, cp, ca] = [$('cDate').value, $('cProduct').value, $('cAmount').value];
  if (!cd || !cp || !ca) { $('msg').textContent = 'Please choose all three columns.'; return; }
  const heads = Object.keys(rows[0]);
  const list = [];
  let last = null;
  for (const r of rows) {
    const date = toDate(r[cd], $('order').value), amount = toNumber(r[ca]);
    if (!date || !Number.isFinite(amount)) continue;
    list.push({ r, date, amount, name: String(r[cp]).trim() || '(no name)' });
    if (!last || date.key > last.key || (date.key === last.key && date.day > last.day)) last = date;
  }
  $('out').hidden = !list.length;
  if (!list.length) { $('msg').textContent = 'No usable rows. Check the columns and date style.'; return; }
  const skipped = rows.length - list.length;
  $('msg').textContent = `${list.length} rows used.` + (skipped ? ` ${skipped} skipped (bad date or amount).` : '');

  const cols = {};
  for (const [key, words] of Object.entries(COLUMNS)) {
    const col = findColumn(heads, words);
    if (col && col !== cd && col !== ca) cols[key] = col;
  }
  data = { list, cols, product: cp, last };
  setupFilters();
  setupTable();
  render();
  showTab('overview');
}

function bars(box, data) {
  const max = Math.max(...data.map(d => Math.abs(d[1])), 1);
  box.replaceChildren(...data.map(([label, value]) => {
    const row = document.createElement('div'); row.className = 'bar';
    const a = document.createElement('span'), t = document.createElement('span'),
          i = document.createElement('i'), b = document.createElement('b');
    a.textContent = label; b.textContent = money(value);
    i.style.width = Math.abs(value) / max * 100 + '%';
    t.append(i); row.append(a, t, b);
    return row;
  }));
}

function changesBetween(before, now) {
  return [...new Set([...before.keys(), ...now.keys()])].map(n => {
    const was = before.get(n) || 0, is = now.get(n) || 0;
    return { n, was, is, diff: is - was };
  }).sort((x, y) => x.diff - y.diff);
}

const picked = id => `${$(id + 'y').value}-${$(id + 'm').value}`;

function compare() {
  const { months } = result, a = picked('mA'), b = picked('mB');
  if (a === b || !months[a] || !months[b]) return null;
  const before = months[a], now = months[b];
  return { a, b, was: before.total, is: now.total, diff: now.total - before.total,
    changes: changesBetween(before.products, now.products) };
}

function show(title, lines, note) {
  const h = document.createElement('h2'), ul = document.createElement('ul'), p = document.createElement('p');
  h.textContent = title; p.textContent = note; p.className = 'muted';
  ul.append(...lines.map(t => Object.assign(document.createElement('li'), { textContent: t })));
  $('answer').replaceChildren(h, ul, p);
  $('answer').hidden = false;
  $('answer').scrollIntoView({ block: 'start' });
}

const detail = c => `${c.n}: ${money(c.was)} → ${money(c.is)}`;
const NEED = 'Choose two different months that are in your data.';

function why() {
  const c = compare();
  if (!c) return show('Not enough data', [NEED], '');
  const down = c.diff < 0;
  const movers = c.diff === 0 ? [] :
    (down ? c.changes.filter(x => x.diff < 0) : c.changes.filter(x => x.diff > 0).reverse()).slice(0, 3);
  const pct = c.was > 0 ? ` (${Math.abs(c.diff / c.was * 100).toFixed(1)}%)` : '';
  const title = c.diff === 0 ? 'Sales did not change' : `Sales ${down ? 'fell' : 'rose'} ${money(Math.abs(c.diff))}${pct}`;
  const extra = c.diff === 0 ? [] : result.groups.map(g => {
    const list = changesBetween(result.months[c.a].groups[g.label] || new Map(), result.months[c.b].groups[g.label] || new Map());
    const top = down ? list[0] : list[list.length - 1];
    return top && (down ? top.diff < 0 : top.diff > 0) ? `${down ? 'Drop' : 'Gain'} by ${g.label}: ${detail(top)}` : null;
  }).filter(Boolean);
  const unfinished = result.partial && [c.a, c.b].includes(result.last);
  show(title, [`${monthName(c.a)}: ${money(c.was)}. ${monthName(c.b)}: ${money(c.is)}.`,
    ...movers.map(x => `${down ? 'Drop' : 'Gain'} in ${detail(x)}`), ...extra],
    'This shows what changed. It cannot see outside causes such as competitors or holidays.' +
    (unfinished ? ' One of these months looks unfinished, so compare with care.' : ''));
}

function fix() {
  const c = compare();
  if (!c) return show('Not enough data', [NEED], '');
  const tips = [];
  for (const x of c.changes.filter(x => x.diff < 0).slice(0, 3)) {
    tips.push(x.is <= 0
      ? `${x.n} had no sales in ${monthName(c.b)}. Check stock and whether it is still on display.`
      : `${x.n} fell by ${money(-x.diff)}. Check stock and price, then test a small offer for 2 weeks.`);
  }
  const best = c.changes[c.changes.length - 1];
  if (best && best.diff > 0) tips.push(`${best.n} is growing. Keep it in stock and show it first.`);
  if (!tips.length) tips.push('No product changed much. Keep tracking next month.');
  show('Recommended actions', tips, 'These are simple ideas from your numbers, not guarantees. Check them before acting.');
}

$('file').addEventListener('change', async e => {
  const f = e.target.files[0];
  if (!f) return;
  if (/\.csv$/i.test(f.name)) load(await f.text(), 'string');
  else load(await f.arrayBuffer(), 'array');
});
$('sample').addEventListener('click', async () => {
  $('file').value = '';
  try {
    const res = await fetch('sample-sales.csv');
    if (!res.ok) throw new Error();
    load(await res.text(), 'string');
  } catch (e) {
    $('msg').textContent = 'The sample only works when the page is hosted online. Choose a file instead.';
  }
});
$('go').addEventListener('click', () => {
  analyse();
  if (!$('out').hidden) { showColumns(false); $('out').scrollIntoView(); }
});
for (const t of TABS) $('tab-' + t).addEventListener('click', () => {
  showTab(t);
  if ($('tabs').getBoundingClientRect().top <= 0) $('out').scrollIntoView();
});
$('colBtn').addEventListener('click', () => showColumns($('map').hidden));
$('fYear').addEventListener('change', () => { setupMonths(); render(); });
for (const id of ['fMonth', ...FILTERS.map(f => f[0])]) $(id).addEventListener('change', render);
$('clear').addEventListener('click', () => {
  for (const id of ['fYear', 'fMonth', ...FILTERS.map(f => f[0])]) $(id).value = '';
  setupMonths();
  render();
});
$('tableBy').addEventListener('change', () => { tableAll = false; drawTable(); });
$('allRows').addEventListener('click', () => { tableAll = !tableAll; drawTable(); });
for (const id of ['mAm', 'mAy', 'mBm', 'mBy']) $(id).addEventListener('change', () => { $('answer').hidden = true; });
$('sumBtn').addEventListener('click', () => {
  const open = $('summary').hidden;
  if (open) summarise();
  $('summary').hidden = !open;
  $('sumBtn').setAttribute('aria-expanded', String(open));
});
$('why').addEventListener('click', why);
$('cmp').addEventListener('click', why);
$('fix').addEventListener('click', fix);
