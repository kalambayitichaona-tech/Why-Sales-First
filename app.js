const $ = id => document.getElementById(id);
let rows = [], result = null, showAll = false;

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

const TABS = ['overview', 'products', 'places', 'customers'];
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

// Adds up amounts for each value in a column, biggest first.
function sumBy(list, col, value) {
  const map = new Map();
  for (const x of list) {
    const k = String(x.r[col]).trim() || '(blank)';
    map.set(k, (map.get(k) || 0) + value(x));
  }
  return [...map].sort((a, b) => b[1] - a[1]);
}

// Builds only the figures and charts that the file has columns for.
function dashboard(list, total, product) {
  const heads = Object.keys(rows[0]);
  const col = words => findColumn(heads, words);
  const orderCol = col(['order id', 'order_id', 'invoice', 'receipt', 'order number']);
  const profitCol = col(['profit', 'kâr']);
  const qtyCol = col(['quantity', 'qty', 'adet', 'miktar']);
  const num = c => x => { const n = toNumber(x.r[c]); return Number.isFinite(n) ? n : 0; };
  const add = c => list.reduce((s, x) => s + num(c)(x), 0);
  const sales = x => x.amount;

  const kpis = [['Total sales', money(total)], ['Sales rows', money(list.length)]];
  if (orderCol) {
    const orders = new Set(list.map(x => String(x.r[orderCol]).trim()).filter(Boolean)).size;
    if (orders) kpis.push(['Orders', money(orders)], ['Average order', money(total / orders)]);
  }
  if (profitCol) {
    const profit = add(profitCol);
    kpis.push(['Total profit', money(profit)]);
    if (total > 0) kpis.push(['Profit margin', (profit / total * 100).toFixed(1) + '%']);
  }
  if (qtyCol) kpis.push(['Units sold', money(add(qtyCol))]);
  $('kpis').replaceChildren(...kpis.map(([label, value]) => {
    const box = document.createElement('div'), a = document.createElement('div'), b = document.createElement('div');
    box.className = 'card'; a.className = 'muted'; b.className = 'big';
    a.textContent = label; b.textContent = value;
    box.append(a, b);
    return box;
  }));

  const panes = { years: [], moreProducts: [], places: [], customers: [] };
  const chart = (pane, title, data, share) => {
    if (!data.length) return;
    const box = document.createElement('div');
    bars(box, data, share);
    panes[pane].push(card(title, box));
  };
  const years = new Map();
  for (const x of list) years.set(x.date.key.slice(0, 4), (years.get(x.date.key.slice(0, 4)) || 0) + x.amount);
  if (years.size > 1) chart('years', 'Sales by year', [...years].sort());

  const byProduct = sumBy(list, product, sales);
  if (byProduct.length > 5) chart('moreProducts', 'Lowest selling products', byProduct.slice(-5).reverse());
  if (profitCol) {
    chart('moreProducts', 'Products losing money', sumBy(list, product, num(profitCol)).filter(d => d[1] < 0).reverse().slice(0, 5));
  }
  const used = new Set([product]);
  for (const [pane, title, words, share] of [
    ['moreProducts', 'Sales by category', ['category', 'kategori'], true],
    ['moreProducts', 'Sales by sub-category', ['sub-category', 'subcategory', 'sub category']],
    ['customers', 'Sales by segment', ['segment'], true],
    ['places', 'Sales by region', ['region', 'bölge'], true],
    ['places', 'Top states', ['state/province', 'state', 'province']],
    ['places', 'Top cities', ['city', 'şehir']],
    ['customers', 'Top customers', ['customer name', 'customer', 'müşteri']]
  ]) {
    const c = col(words);
    if (!c || used.has(c)) continue;
    used.add(c);
    const data = sumBy(list, c, sales);
    chart(pane, title, data.slice(0, share ? 8 : 10), share && total > 0 && data.every(d => d[1] >= 0) ? total : 0);
  }
  for (const [id, cards] of Object.entries(panes)) $(id).replaceChildren(...cards);
  // A tab with nothing to show is hidden.
  $('tab-places').hidden = !panes.places.length;
  $('tab-customers').hidden = !panes.customers.length;
  showTab('overview');
}

function drawMonths() {
  const { all, months } = result;
  const shown = showAll ? all : all.slice(-12);
  bars($('months'), shown.map(k => [monthName(k), months[k].total]));
  $('allMonths').hidden = all.length <= 12;
  $('allMonths').textContent = showAll ? 'Show last 12 months' : `Show all ${all.length} months`;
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
  const months = {}, heads = Object.keys(rows[0]);
  const groups = [['category', ['category', 'kategori']], ['region', ['region', 'bölge', 'city', 'state']]]
    .map(([label, words]) => ({ label, col: findColumn(heads, words) }))
    .filter(g => g.col && g.col !== cp);
  let total = 0, count = 0, last = null;
  const list = [];
  for (const r of rows) {
    const date = toDate(r[cd], $('order').value), amount = toNumber(r[ca]);
    if (!date || !Number.isFinite(amount)) continue;
    const name = String(r[cp]).trim() || '(no name)';
    total += amount; count++;
    list.push({ r, date, amount });
    months[date.key] ??= { total: 0, products: new Map(), groups: {} };
    for (const g of groups) {
      const map = months[date.key].groups[g.label] ??= new Map(), v = String(r[g.col]).trim() || '(blank)';
      map.set(v, (map.get(v) || 0) + amount);
    }
    months[date.key].total += amount;
    months[date.key].products.set(name, (months[date.key].products.get(name) || 0) + amount);
    if (!last || date.key > last.key || (date.key === last.key && date.day > last.day)) last = date;
  }
  $('out').hidden = !count;
  if (!count) { $('msg').textContent = 'No usable rows. Check the columns and date style.'; return; }
  const skipped = rows.length - count;
  $('msg').textContent = `${count} rows used.` + (skipped ? ` ${skipped} skipped (bad date or amount).` : '');

  // Every month from first to last, so a month with no sales shows as zero.
  const keys = Object.keys(months).sort(), all = [];
  for (let k = keys[0]; k <= keys[keys.length - 1];) {
    all.push(k);
    months[k] ??= { total: 0, products: new Map(), groups: {} };
    let [y, m] = k.split('-').map(Number);
    m === 12 ? (y++, m = 1) : m++;
    k = `${y}-${String(m).padStart(2, '0')}`;
  }
  // Leave out the latest month if the data stops before it is nearly over.
  const [ly, lm] = last.key.split('-').map(Number);
  const partial = last.day < new Date(ly, lm, 0).getDate() - 2;
  const full = partial && all.length > 2 ? all.slice(0, -1) : all;

  const totals = new Map();
  for (const k of all) for (const [n, v] of months[k].products) totals.set(n, (totals.get(n) || 0) + v);

  result = { months, all, full, partial, totals, groups, last: last.key };
  dashboard(list, total, cp);
  showAll = false;
  drawMonths();
  const years = [...new Set(all.map(k => k.slice(0, 4)))];
  const names = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleString('en', { month: 'short' }));
  for (const [id, key] of [['mA', full[full.length - 2] || full[0]], ['mB', full[full.length - 1]]]) {
    $(id + 'm').replaceChildren(...names.map((n, i) => new Option(n, String(i + 1).padStart(2, '0'))));
    $(id + 'y').replaceChildren(...years.map(y => new Option(y, y)));
    [$(id + 'y').value, $(id + 'm').value] = key.split('-');
  }
  bars($('top'), [...totals].sort((a, b) => b[1] - a[1]).slice(0, 5));
  $('answer').hidden = true;
}

function bars(box, data, share) {
  const max = Math.max(...data.map(d => Math.abs(d[1])), 1);
  box.replaceChildren(...data.map(([label, value]) => {
    const row = document.createElement('div'); row.className = 'bar';
    const a = document.createElement('span'), t = document.createElement('span'),
          i = document.createElement('i'), b = document.createElement('b');
    a.textContent = label; b.textContent = money(value) + (share ? ` (${(value / share * 100).toFixed(0)}%)` : '');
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
$('allMonths').addEventListener('click', () => { showAll = !showAll; drawMonths(); });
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
