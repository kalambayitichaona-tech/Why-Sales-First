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

  const charts = [...document.querySelectorAll('#out [role="tabpanel"] .card')]
    .filter(c => c.querySelector('.bar'))
    .map(c => ({
      title: c.querySelector('h2').textContent,
      data: [...c.querySelectorAll('.bar')].map(r => ({
        label: r.children[0].textContent, text: r.children[2].textContent,
        value: toNumber(r.children[2].textContent.replace(/\s*\(.*%\)$/, ''))
      }))
    }));
  // The screen may show only the last 12 months; a report has all of them.
  const monthly = charts.find(c => c.title === 'Monthly sales');
  if (monthly) monthly.data = result.all.map(k => ({ label: monthName(k), value: result.months[k].total, text: money(result.months[k].total) }));

  const kpis = [...$('kpis').children].map(c => [c.children[0].textContent, c.children[1].textContent]);
  return { kpis, charts, notes, date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) };
}

// The built-in PDF font only has Western European letters.
function plain(s) {
  return String(s).replace(/→/g, 'to').replace(/ı/g, 'i').replace(/[^\x20-\x7e\u00a0-\u00ff]/g, ch =>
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
  y = 44;
  report.kpis.forEach(([label, value], i) => {
    const x = LEFT + (i % 3) * 60;
    if (i && i % 3 === 0) y += 18;
    text(plain(label), x, 9, false, [90, 80, 110]);
    y += 7; text(plain(value), x, 14, true); y -= 7;
  });
  y += 16;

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
    const max = Math.max(...chart.data.map(d => Math.abs(d.value)), 1);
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

  const figures = slide('Key figures');
  report.kpis.forEach(([label, value], i) => {
    figures.addText([
      { text: label, options: { fontSize: 13, color: LIGHT, breakLine: true } },
      { text: value, options: { fontSize: 22, bold: true, color: 'FFFFFF' } }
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
    const byTime = chart.title === 'Monthly sales' || chart.title === 'Sales by year';
    const data = byTime ? chart.data : [...chart.data].reverse(); // horizontal bars draw bottom up
    slide(chart.title).addChart(pptx.ChartType.bar, [{
      name: chart.title,
      labels: data.map(d => d.label.length > 40 ? d.label.slice(0, 37) + '...' : d.label),
      values: data.map(d => d.value)
    }], {
      x: 0.3, y: 1, w: 9.4, h: 4.4, barDir: byTime ? 'col' : 'bar', chartColors: [BAR],
      // Bars must start at zero, or small differences look large.
      ...(data.every(d => d.value >= 0) ? { valAxisMinVal: 0 } : data.every(d => d.value <= 0) ? { valAxisMaxVal: 0 } : {}),
      catAxisLabelColor: 'FFFFFF', catAxisLabelFontSize: byTime && data.length > 12 ? 8 : 11,
      valAxisLabelColor: LIGHT, valAxisLabelFontSize: 10, valAxisLabelFormatCode: '#,##0',
      catAxisLabelPos: 'low', valGridLine: { color: '6B46B8', size: 0.5 }, showLegend: false
    });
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
