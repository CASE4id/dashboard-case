// Screenshots for the guidebook, with numbered callouts.
// Usage: node shots.js OUTDIR BROKENFILE
const { chromium, devices } = require('playwright');
const OUT = process.argv[2], BROKEN = process.argv[3], OKFILE = process.argv[4];
const BASE = 'http://127.0.0.1:8101/';

async function mark(p, items) {
  // items: [[selector, number, {pad}]]
  await p.evaluate((items) => {
    document.querySelectorAll('.gb-mark').forEach((e) => e.remove());
    for (const [sel, n, o] of items) {
      const el = document.querySelector(sel);
      if (!el) { console.log('missing', sel); continue; }
      const r = el.getBoundingClientRect(), pad = (o && o.pad) ?? 4;
      const box = document.createElement('div');
      box.className = 'gb-mark';
      Object.assign(box.style, { position: 'absolute', left: r.left + scrollX - pad + 'px', top: r.top + scrollY - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px',
        border: '3px solid #e0245e', borderRadius: '10px', zIndex: 99999, pointerEvents: 'none', boxSizing: 'border-box' });
      const b = document.createElement('div');
      b.className = 'gb-mark'; b.textContent = n;
      const left = (o && o.side === 'right') ? r.right + scrollX + pad - 4 : r.left + scrollX - pad - 14;
      Object.assign(b.style, { position: 'absolute', left: left + 'px', top: r.top + scrollY - pad - 14 + 'px', width: '28px', height: '28px', borderRadius: '50%', background: '#e0245e', color: '#fff',
        font: '800 15px/28px system-ui, sans-serif', textAlign: 'center', zIndex: 100000, boxShadow: '0 2px 6px rgba(0,0,0,.3)', pointerEvents: 'none' });
      document.body.appendChild(box); document.body.appendChild(b);
    }
  }, items);
}

async function open(p, hash, h = 900) {
  await p.setViewportSize({ width: 1300, height: h });
  await p.goto('about:blank');
  await p.goto(BASE + hash);
  await p.waitForSelector('#view:not([hidden])', { timeout: 60000 });
  await p.waitForTimeout(1500);
}
async function shotEl(p, sel, file, extra = 0) {
  const r = await p.evaluate((s) => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return { x: b.left + scrollX, y: b.top + scrollY, w: b.width, h: b.height }; }, sel);
  await p.screenshot({ path: `${OUT}/${file}`, fullPage: true, clip: { x: Math.max(0, r.x - 10), y: Math.max(0, r.y - 10 - extra), width: Math.min(1300, r.w + 20), height: r.h + 20 + extra } });
}

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 }, deviceScaleFactor: 2 });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));

  // 1. Overview with header controls
  await open(p, '#tab=summary&lang=id');
  await mark(p, [['#sectorNav', 1], ['.lang-toggle', 2, { side: 'right' }], ['#unitSelect', 3], ['#yearSelect', 4], ['#tabs', 5]]);
  await p.screenshot({ path: `${OUT}/d_header.png`, clip: { x: 0, y: 0, width: 1300, height: 300 } });
  await mark(p, []);
  await p.screenshot({ path: `${OUT}/d_summary.png`, clip: { x: 0, y: 0, width: 1300, height: 900 } });

  // 2. KPI card anatomy
  await open(p, '#tab=summary&unit=uid_aceh&year=2025&lang=id', 1100);
  await mark(p, [['.kpi .value', 1, { side: 'right' }], ['.kpi .compare', 2, { side: 'right' }], ['.kpi .note', 3, { side: 'right' }]]);
  await shotEl(p, '.grid.kpis', 'd_kpi.png', 60);
  await mark(p, []);
  await shotEl(p, '.banner.warn', 'd_localnote.png');

  // 3. Analisis: antar wilayah (dulu tab Perbandingan)
  await open(p, '#tab=analysis&amode=region&scope=units&indicator=electrification_ratio&unit=uid_aceh&lang=id', 1400);
  await mark(p, [['.seg', 1], ['#indSelect', 2], ['#ind2Select', 3], ['#scopeSelect', 4], ['#sortSelect', 5], ['#dirSelect', 6], ['[data-png=cRank]', 7, { side: 'right' }], ['#cRank', 8, { pad: -2 }]]);
  await p.screenshot({ path: `${OUT}/d_region.png`, clip: { x: 0, y: 260, width: 1300, height: 900 } });
  const DESA = 'p:2018-2025-jumlah-desa-berlistrik-ready.xlsx|';
  const desaTidak = await p.evaluate(() => [...document.querySelectorAll('#indSelect option')].map((o) => o.value).find((v) => /^p:.*desa.*\|Desa.*tidak berlistrik$/.test(v)) || '');
  await open(p, `#tab=analysis&amode=region&scope=provinces&year=2025&rsort=code&indicator=${encodeURIComponent(DESA + 'Jumlah desa')}&ind2=${encodeURIComponent(desaTidak)}&lang=id`, 2300);
  await mark(p, [['#ind2Select', 1], ['#sortSelect', 2], ['.chart-box', 3, { pad: -2 }]]);
  await p.screenshot({ path: `${OUT}/d_region2.png`, clip: { x: 0, y: 260, width: 1300, height: 1150 } });

  // 4. Analisis: dua indikator
  await open(p, '#tab=analysis&amode=xy&unit=uid_aceh&abase=2016&lang=id', 1500);
  await mark(p, [['.seg', 1], ['#axSelect', 2], ['#aySelect', 3], ['#baseSelect', 4], ['.toolbar.checks', 5], ['.stat', 6]]);
  await p.screenshot({ path: `${OUT}/d_scatter.png`, clip: { x: 0, y: 260, width: 1300, height: 1060 } });

  // 5. Analisis: antar tahun (beberapa indikator, sumbu kanan)
  await open(p, '#tab=analysis&amode=years&indicator=electrification_ratio&unit=uiw_nusa_tenggara_timur&lang=id', 1900);
  await mark(p, [['#indSelect', 1], ['#y1Select', 2], ['#y2Select', 3], ['#cTrend', 4, { pad: -2 }], ['#cChange', 5, { pad: -2 }]]);
  await p.screenshot({ path: `${OUT}/d_years.png`, clip: { x: 0, y: 260, width: 1300, height: 1250 } });
  await mark(p, []);
  await p.evaluate(() => { const d = document.querySelector('details.quality'); if (d) d.open = true; });
  if (await p.$('details.quality')) await shotEl(p, 'details.quality', 'd_quality.png');
  await open(p, `#tab=analysis&amode=years&scope=provinces&indicator=${encodeURIComponent('p:spklu-roadmap-2030-ready.xlsx|Target Jumlah SPKLU')}&aextra=${encodeURIComponent('p:realisasi-spklu-2026-ready.xlsx|Realisasi SPKLU~electrification_ratio')}&aright=electrification_ratio&lang=id`, 1300);
  await mark(p, [['.multi-ind .chips', 1], ['#addInd', 2], ['#rightSel', 3, { side: 'right' }], ['#cTrend', 4, { pad: -2 }], ['[data-png=cTrend]', 5, { side: 'right' }]]);
  await p.screenshot({ path: `${OUT}/d_multi.png`, clip: { x: 0, y: 260, width: 1300, height: 760 } });

  // 5b. Data per provinsi dengan indikator PLN (dua indikator, cakupan provinsi)
  await open(p, `#tab=analysis&amode=xy&scope=provinces&year=2025&ax=electrification_ratio&ay=${encodeURIComponent(desaTidak.replace(/^p:/, 'ps:'))}&lang=id`, 1400);
  await mark(p, [['#axSelect', 1], ['#aySelect', 2], ['#scopeSelect', 3], ['.foot-list', 4]]);
  await p.screenshot({ path: `${OUT}/d_provxy.png`, clip: { x: 0, y: 260, width: 1300, height: 1100 } });

  // 6. Data & Unduh
  await open(p, '#tab=data&table=t19&year=2025&lang=id', 1100);
  await mark(p, [['#tableSelect', 1], ['#csvBtn', 2], ['#csvBtn + a', 3]]);
  await p.screenshot({ path: `${OUT}/d_data.png`, clip: { x: 0, y: 260, width: 1300, height: 640 } });
  await mark(p, [['#provXlsx', 1]]);
  const xb = await p.$('#provXlsx');
  if (xb) await shotEl(p, 'section.card.mt:has(#provXlsx)', 'd_xlsx.png', 30);

  // 7. Footer
  await open(p, '#tab=summary&lang=id', 900);
  await mark(p, [['#sourceText', 1], ['#yearsText', 2], ['.staff-links', 3, { side: 'right' }]]);
  await shotEl(p, 'footer', 'd_footer.png', 10);

  // 8. Gas & udara
  await open(p, '#sector=gas&tab=summary&lang=id', 900);
  await p.screenshot({ path: `${OUT}/g_summary.png`, clip: { x: 0, y: 0, width: 1300, height: 900 } });
  await open(p, '#sector=udara&tab=summary&lang=id', 900);
  await p.screenshot({ path: `${OUT}/u_summary.png`, clip: { x: 0, y: 0, width: 1300, height: 900 } });
  await open(p, '#sector=udara&tab=airports&lang=id', 2400);
  await p.fill('#aptSearch', 'Bali');
  await p.waitForTimeout(400);
  await mark(p, [['#measureSelect', 1], ['#aptSearch', 2]]);
  await shotEl(p, '#aptSearch', 'u_search.png', 50);
  await p.evaluate(() => scrollTo(0, 0));
  await open(p, '#sector=gas&tab=trend&series=g04.total&lang=id', 1300);
  await mark(p, [['#seriesSelect', 1], ['.stat', 2]]);
  await p.screenshot({ path: `${OUT}/g_trend.png`, clip: { x: 0, y: 260, width: 1300, height: 900 } });

  // 9. English
  await open(p, '#tab=summary&lang=en', 900);
  await p.screenshot({ path: `${OUT}/d_english.png`, clip: { x: 0, y: 0, width: 1300, height: 560 } });

  // 10. Cek Data
  await p.setViewportSize({ width: 1300, height: 900 });
  await p.goto(BASE + 'cek-data.html'); await p.waitForTimeout(600);
  await mark(p, [['#drop', 1], ['.back-btn', 2]]);
  await p.screenshot({ path: `${OUT}/c_empty.png`, clip: { x: 0, y: 0, width: 1300, height: 640 } });
  await mark(p, []);
  if (OKFILE && BROKEN) {
  await p.setInputFiles('#file', OKFILE); await p.waitForSelector('.verdict');
  await p.waitForTimeout(300);
  await shotEl(p, '#result', 'c_ok.png');
  await p.goto(BASE + 'cek-data.html'); await p.waitForTimeout(400);
  await p.setInputFiles('#file', BROKEN); await p.waitForSelector('.verdict');
  await p.waitForTimeout(300);
  const h = await p.evaluate(() => document.querySelector('#result').getBoundingClientRect().height);
  await p.setViewportSize({ width: 1300, height: Math.ceil(h) + 900 });
  await shotEl(p, '#result', 'c_err.png');
  }

  // 11. Phone
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const m = await ctx.newPage();
  await m.goto(BASE + '#tab=summary&lang=id'); await m.waitForSelector('#view:not([hidden])'); await m.waitForTimeout(1500);
  await m.screenshot({ path: `${OUT}/d_phone.png` });

  console.log('errors', errs);
  await b.close();
})();
