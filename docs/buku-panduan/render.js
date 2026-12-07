// Cetak buku-panduan.html ke PDF (A4). Dua kali cetak: yang pertama untuk mencari halaman
// setiap judul (perlu pdftotext/poppler), lalu nomor halaman diisi di Daftar Isi.
// Tautan Daftar Isi ke judul tetap berfungsi di PDF.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const os = require('os'), path = require('path'), fs = require('fs');

const norm = t => t.replace(/\s+/g, '').toLowerCase();

(async () => {
  const [src, out] = process.argv.slice(2);
  const b = await chromium.launch(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {});
  const p = await b.newPage();
  await p.goto('file://' + src, { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  console.log('font ok:', await p.evaluate(() => document.fonts.check('12px "Plus Jakarta Sans"')));
  // Jaga judul tetap bersama isi pertamanya (tidak tertinggal sendirian di bawah halaman).
  await p.evaluate(() => {
    document.querySelectorAll('h2, h3').forEach(h => {
      if (h.closest('.keep')) return;
      const grp = [h]; let n = h.nextElementSibling;
      while (n && /^H[23]$/.test(n.tagName)) { grp.push(n); n = n.nextElementSibling; }
      if (n) grp.push(n);
      const w = document.createElement('div'); w.className = 'keep';
      h.parentNode.insertBefore(w, h); grp.forEach(e => w.appendChild(e));
    });
  });
  const opts = { format: 'A4', printBackground: true, displayHeaderFooter: true,
    headerTemplate: '<div></div>',
    footerTemplate: '<div style="width:100%;font-size:8px;color:#8a98ad;padding:0 16mm;display:flex;justify-content:space-between;font-family:sans-serif"><span>Buku Panduan Dashboard PraKTIk · Direktorat TKKA, Kementerian PPN/Bappenas</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
    margin: { top: '16mm', bottom: '18mm', left: '16mm', right: '16mm' } };

  // Cetak pertama → cari halaman setiap judul yang dirujuk Daftar Isi.
  const tmp = path.join(os.tmpdir(), 'buku-panduan-pass1.pdf');
  await p.pdf({ ...opts, path: tmp });
  let pages = null;
  try {
    const txt = execFileSync('pdftotext', ['-layout', tmp, '-'], { encoding: 'utf8', maxBuffer: 64e6 });
    pages = txt.split('\f').map(norm);
  } catch (e) { console.log('pdftotext tidak ada: nomor halaman Daftar Isi dikosongkan.'); }
  if (pages) {
    const targets = await p.evaluate(() => [...document.querySelectorAll('.toc .pg')].map(s => {
      const h = document.getElementById(s.dataset.for);
      return { id: s.dataset.for, text: [...h.childNodes].filter(n => !(n.classList && n.classList.contains('num'))).map(n => n.textContent).join('') };
    }));
    const tocPage = pages.findIndex(t => t.includes(norm('Daftar Isi')));
    const found = {}; let from = tocPage + 1;
    for (const t of targets) {
      const key = norm(t.text).slice(0, 28);
      const i = pages.findIndex((pg, k) => k >= from && pg.includes(key));
      if (i < 0) { console.log('tidak ditemukan:', t.text); continue; }
      found[t.id] = i + 1; from = i;
    }
    await p.evaluate(f => document.querySelectorAll('.toc .pg').forEach(s => { s.textContent = f[s.dataset.for] || ''; }), found);
  }
  await p.pdf({ ...opts, path: out });
  fs.rmSync(tmp, { force: true });
  await b.close();
})();
