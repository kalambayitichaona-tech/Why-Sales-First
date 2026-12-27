// Builds PDF and PowerPoint reports in the browser from what the dashboard shows.
const LIBS = {
  pdf: 'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js',
  pptx: 'https://cdn.jsdelivr.net/npm/pptxgenjs@4.0.1/dist/pptxgen.bundle.js'
};
const FILE_NAME = 'why-sales-first-report';

function loadScript(src) {
  return new Promise((done, fail) => {
    if (document.querySelector(`script[src="${src}"]`)) return done();
    const s = document.createElement('script');
    s.src = src; s.onload = done;
    s.onerror = () => { s.remove(); fail(new Error('load failed')); };
    document.head.append(s);
  });
}

function collect() {
  // Why? and Fix it are written into the answer card, so read them and then put it back.
  const answer = $('answer'), kept = [...answer.childNodes], wasHidden = answer.hidden;
  const scroll = scrollY;
  const notes = [why, fix].map(run => {
    run();
    return {
      title: answer.querySelector('h2').textContent,
      lines: [...answer.querySelectorAll('li')].map(li => li.textContent),
      note: answer.querySelector('p').textContent
    };
  });
  answer.replaceChildren(...kept);
  answer.hidden = wasHidden;
  scrollTo(0, scroll);

  const charts = result.charts.map(c => c.type === 'pair' ? c : ({
    title: c.title, type: c.type,
    data: c.data.map(([label, value]) => ({ label, value, text: money(value) }))
  }));
  return { kpis: result.kpis, charts, notes: notes.filter(n => n.title !== 'Not enough data'), table: result.table,
    filters: result.filters || 'All data',
    date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) };
}

// The built-in PDF font only has Western European letters.
function plain(s) {
  return String(s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/→/g, 'to').replace(/ı/g, 'i').replace(/[^\x20-\x7e\u00a0-\u00ff]/g, ch =>
    ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '?'));
}

function makePdf(report) {
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
  const LEFT = 15, WIDTH = 180;
  let y = 0;
  const room = need => { if (y + need > 282) { doc.addPage(); y = 18; } };
  const text = (s, x, size, bold, color = [32, 20, 54], options) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size); doc.setTextColor(...color);
    doc.text(s, x, y, options);
  };
  const heading = s => { room(20); y += 6; text(plain(s), LEFT, 13, true, [76, 29, 149]); y += 7; };

  doc.setFillColor(76, 29, 149); doc.rect(0, 0, 210, 32, 'F');
  y = 15; text('Why Sales First', LEFT, 20, true, [255, 255, 255]);
  y = 24; text(plain(`Sales report, ${report.date}`), LEFT, 11, false, [233, 224, 255]);
  y = 40; text(plain(`Filters: ${report.filters}`), LEFT, 10, false, [90, 80, 110]);
  y = 49;
  report.kpis.forEach(([label, value, change], i) => {
    const x = LEFT + (i % 3) * 60;
    if (i && i % 3 === 0) y += 22;
    text(plain(label), x, 9, false, [90, 80, 110]);
    y += 7; text(plain(value), x, 14, true);
    // The PDF font has no arrow symbols.
    if (change) { y += 5; text(plain(change.replace('▲', 'Up').replace('▼', 'Down')), x, 8, false, [90, 80, 110]); y -= 5; }
    y -= 7;
  });
  y += 20;

  for (const note of report.notes) {
    heading(note.title);
    for (const line of note.lines) {
      doc.setFontSize(10);
      const parts = doc.splitTextToSize(plain(line), WIDTH - 6);
      room(parts.length * 5 + 2);
      text('-', LEFT, 10); text(parts, LEFT + 4, 10);
      y += parts.length * 5 + 1;
    }
    if (note.note) {
      doc.setFontSize(9);
      const parts = doc.splitTextToSize(plain(note.note), WIDTH);
      room(parts.length * 4 + 2);
      text(parts, LEFT, 9, false, [90, 80, 110]);
      y += parts.length * 4;
    }
  }

  for (const chart of report.charts) {
    heading(chart.title);
    if (chart.type === 'pair') {
      const max = Math.max(...chart.series.flatMap(s => s.values).map(v => Math.abs(v ?? 0)), 1);
      const colors = [[79, 109, 245], [13, 148, 136]];
      chart.series.forEach((s, n) => { doc.setFillColor(...colors[n]); doc.rect(LEFT + n * 45, y - 3, 3, 3, 'F'); text(plain(s.name), LEFT + n * 45 + 5, 8); });
      y += 7;
      chart.labels.forEach((label, i) => {
        room(11);
        text(plain(label).slice(0, 26), LEFT, 9);
        chart.series.forEach((s, n) => {
          const v = s.values[i];
          if (v !== null) { doc.setFillColor(...colors[n]); doc.rect(LEFT + 52, y - 3, Math.max(0.5, Math.abs(v) / max * 90), 3.4, 'F'); }
          text(v === null ? '-' : money(v), LEFT + WIDTH, 9, false, undefined, { align: 'right' });
          y += 4.5;
        });
        y += 2;
      });
      continue;
    }
    const max = Math.max(...chart.data.map(d => Math.abs(d.value)), 1);
    if (chart.type === 'line') {
      room(55);
      const low = Math.min(...chart.data.map(d => d.value), 0), high = Math.max(...chart.data.map(d => d.value), 0);
      const n = chart.data.length, px = i => n === 1 ? 105 : LEFT + i * WIDTH / (n - 1);
      const py = v => y + 44 - (v - low) / (high - low || 1) * 40;
      text(plain(`Highest: ${money(high)}`), LEFT, 8, false, [90, 80, 110]);
      doc.setDrawColor(180, 170, 200); doc.setLineWidth(0.2); doc.line(LEFT, py(0), LEFT + WIDTH, py(0));
      doc.setDrawColor(109, 40, 217); doc.setLineWidth(0.7);
      chart.data.forEach((d, i) => {
        if (i) doc.line(px(i - 1), py(chart.data[i - 1].value), px(i), py(d.value));
        doc.setFillColor(109, 40, 217); doc.circle(px(i), py(d.value), 0.7, 'F');
      });
      y += 50;
      text(plain(chart.data[0].label), LEFT, 8);
      if (n > 1) text(plain(chart.data[n - 1].label), LEFT + WIDTH, 8, false, undefined, { align: 'right' });
      y += 3;
      continue;
    }
    for (const d of chart.data) {
      room(7);
      let label = plain(d.label);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      if (doc.getTextWidth(label) > 70) {
        while (doc.getTextWidth(label + '...') > 70) label = label.slice(0, -1);
        label += '...';
      }
      text(label, LEFT, 9);
      doc.setFillColor(109, 40, 217);
      doc.rect(LEFT + 74, y - 3, Math.max(0.5, Math.abs(d.value) / max * 68), 3.6, 'F');
      text(plain(d.text), LEFT + WIDTH, 9, true, undefined, { align: 'right' });
      y += 6;
    }
  }
  const table = report.table, limit = 30;
  if (table && table.rows.length) {
    // Keep a short table on one page with its headings.
    room(20 + 6 * (Math.min(table.rows.length, limit) + 2));
    heading(`Summary by ${table.label}` + (table.count > limit ? ` (first ${limit} of ${table.count} rows)` : ''));
    const step = 122 / table.keys.length;
    [[table.label, ...table.keys], ...table.rows.slice(0, limit), table.total].forEach((row, r) => {
      room(7);
      const bold = r === 0 || row === table.total;
      let name = plain(row[0]);
      doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(8);
      if (doc.getTextWidth(name) > 52) {
        while (doc.getTextWidth(name + '...') > 52) name = name.slice(0, -1);
        name += '...';
      }
      text(name, LEFT, 8, bold);
      row.slice(1).forEach((v, i) => text(plain(v), LEFT + 58 + step * (i + 1), 8, bold, undefined, { align: 'right' }));
      y += 6;
    });
  }
  doc.save(FILE_NAME + '.pdf');
}

async function makePptx(report) {
  const pptx = new window.PptxGenJS();
  pptx.layout = 'LAYOUT_16x9'; // 10 x 5.625 inches
  const BG = '2A0F57', LIGHT = 'E9DDFF', BAR = 'C4A5FF';
  const slide = title => {
    const s = pptx.addSlide();
    s.background = { color: BG };
    if (title) s.addText(title, { x: 0.4, y: 0.25, w: 9.2, h: 0.6, fontSize: 24, bold: true, color: 'FFFFFF' });
    return s;
  };

  const cover = slide();
  cover.addText('Why Sales First', { x: 0.6, y: 1.7, w: 8.8, h: 1, fontSize: 44, bold: true, color: 'FFFFFF' });
  cover.addText(`Sales report, ${report.date}`, { x: 0.6, y: 2.8, w: 8.8, h: 0.5, fontSize: 18, color: LIGHT });
  cover.addText(`Filters: ${report.filters}`, { x: 0.6, y: 3.4, w: 8.8, h: 0.5, fontSize: 14, color: LIGHT });

  const figures = slide('Key figures');
  report.kpis.forEach(([label, value, change], i) => {
    figures.addText([
      { text: label, options: { fontSize: 13, color: LIGHT, breakLine: true } },
      { text: value, options: { fontSize: 22, bold: true, color: 'FFFFFF', breakLine: !!change } },
      ...(change ? [{ text: change, options: { fontSize: 10, color: LIGHT } }] : [])
    ], { x: 0.4 + (i % 3) * 3.1, y: 1.1 + Math.floor(i / 3) * 1.4, w: 2.9, h: 1.2, fill: { color: '3D1A78' }, align: 'center' });
  });

  for (const note of report.notes) {
    const s = slide(note.title);
    if (note.lines.length) s.addText(note.lines.map(t => ({ text: t, options: { bullet: true, breakLine: true } })),
      { x: 0.4, y: 1.1, w: 9.2, h: 3.4, fontSize: 16, color: 'FFFFFF', valign: 'top', fit: 'shrink' });
    s.addText(note.note, { x: 0.4, y: 4.7, w: 9.2, h: 0.6, fontSize: 11, color: LIGHT });
  }

  // Native charts, so they can be edited in PowerPoint.
  for (const chart of report.charts) {
    if (chart.type === 'pair') {
      const line = chart.kind === 'line';
      slide(chart.title).addChart(line ? pptx.ChartType.line : pptx.ChartType.bar,
        chart.series.map(s => ({ name: s.name, labels: chart.labels, values: s.values.map(v => v ?? 0) })), {
          x: 0.3, y: 1, w: 9.4, h: 4.4, barDir: 'col', chartColors: ['8EA2FF', '2DD4BF'], showLegend: true, legendPos: 'b',
          legendColor: 'FFFFFF', catAxisLabelColor: 'FFFFFF', valAxisLabelColor: LIGHT, valAxisLabelFormatCode: '#,##0',
          valGridLine: { color: '6B46B8', size: 0.5 },
          ...(chart.series.every(s => s.values.every(v => (v ?? 0) >= 0)) ? { valAxisMinVal: 0 } : {})
        });
      continue;
    }
    const labels = d => d.label.length > 40 ? d.label.slice(0, 37) + '...' : d.label;
    if (chart.type === 'donut') {
      slide(chart.title).addChart(pptx.ChartType.doughnut, [{ name: chart.title, labels: chart.data.map(labels), values: chart.data.map(d => d.value) }], {
        x: 1, y: 1, w: 8, h: 4.4, holeSize: 55, chartColors: [BAR, 'F0ABFC', '93C5FD', 'FCD34D', '86EFAC', 'FCA5A5', '67E8F9', 'E9E0FF'],
        showLegend: true, legendPos: 'r', legendColor: 'FFFFFF', legendFontSize: 14, showPercent: true, showValue: false,
        dataLabelColor: BG, dataLabelFontSize: 12
      });
      continue;
    }
    const line = chart.type === 'line', byTime = line || chart.title === 'Sales by year';
    const data = byTime ? chart.data : [...chart.data].reverse(); // horizontal bars draw bottom up
    slide(chart.title).addChart(line ? pptx.ChartType.line : pptx.ChartType.bar, [{
      name: chart.title, labels: data.map(labels), values: data.map(d => d.value)
    }], {
      x: 0.3, y: 1, w: 9.4, h: 4.4, barDir: byTime ? 'col' : 'bar', chartColors: [BAR],
      // Start at zero, or small differences look large.
      ...(data.every(d => d.value >= 0) ? { valAxisMinVal: 0 } : data.every(d => d.value <= 0) ? { valAxisMaxVal: 0 } : {}),
      catAxisLabelColor: 'FFFFFF', catAxisLabelFontSize: byTime && data.length > 12 ? 8 : 11,
      valAxisLabelColor: LIGHT, valAxisLabelFontSize: 10, valAxisLabelFormatCode: '#,##0',
      catAxisLabelPos: 'low', valGridLine: { color: '6B46B8', size: 0.5 }, showLegend: false
    });
  }
  const table = report.table, limit = 12;
  if (table && table.rows.length) {
    const s = slide(`Summary by ${table.label}` + (table.count > limit ? ` (first ${limit} of ${table.count})` : ''));
    const rows = [[table.label, ...table.keys], ...table.rows.slice(0, limit), table.total].map((row, r, all) =>
      row.map((v, i) => ({ text: i === 0 && v.length > 40 ? v.slice(0, 37) + '...' : v,
        options: { bold: r === 0 || r === all.length - 1, align: i ? 'right' : 'left' } })));
    s.addTable(rows, { x: 0.3, y: 0.95, w: 9.4, colW: [3.4, ...table.keys.map(() => 6 / table.keys.length)],
      fontSize: 10, color: 'FFFFFF', fill: { color: '3D1A78' }, border: { type: 'solid', color: '6B46B8', pt: 0.5 }, rowH: 0.3 });
  }
  await pptx.writeFile({ fileName: FILE_NAME + '.pptx' });
}

for (const [id, kind, build] of [['pdfBtn', 'pdf', makePdf], ['pptxBtn', 'pptx', makePptx]]) {
  $(id).addEventListener('click', async () => {
    const button = $(id), label = button.textContent, status = $('reportMsg');
    button.disabled = true; button.textContent = 'Making…'; status.textContent = '';
    try {
      await loadScript(LIBS[kind]);
      await build(collect());
      status.textContent = 'Report ready. Look in your Downloads.';
    } catch (e) {
      console.error(e);
      status.textContent = 'Could not make the report. Connect to the internet and try again.';
    }
    button.disabled = false; button.textContent = label;
  });
}
