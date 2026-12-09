// Cetak ilustrasi GitHub di mockups.html menjadi img/gh_*.png (satu file per elemen .shot).
// node mockups.js "$PWD/mockups.html" "$PWD/img"
const { chromium } = require('playwright');
(async () => {
  const [src, out] = process.argv.slice(2);
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: 2, viewport: { width: 940, height: 900 } });
  await p.goto('file://' + src);
  for (const el of await p.$$('.shot')) {
    const id = await el.getAttribute('id');
    await el.screenshot({ path: `${out}/${id}.png` });
    console.log(id);
  }
  await b.close();
})();
