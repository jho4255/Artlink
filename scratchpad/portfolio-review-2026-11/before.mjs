/** 지금 엔진으로 만든 책(지어낸 작가) — 쪽마다 JPG. node before.mjs <이름> '<design json>' */
import pw from '/home/jho4255/ArtLink/e2e/node_modules/playwright/index.js'; import { readFileSync, mkdirSync } from 'node:fs'; import { book } from './mock-data.mjs';
const OUT = new URL('./assets/now/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
const b = await pw.chromium.launch();
for (const [name, d, opt] of JSON.parse(process.argv[2])) {
  const page = await (await b.newContext({ viewport: { width: 1500, height: 1500 }, deviceScaleFactor: 0.9 })).newPage();
  await page.addInitScript(() => { navigator.sendBeacon = () => true; });
  await page.route('**/__mock/**', r => { const u = new URL(r.request().url()).pathname.split('/').pop(); const thumb = r.request().url().includes('/t800/'); r.fulfill({ body: readFileSync(new URL('./assets/art/' + (thumb ? 't800-' : '') + u, import.meta.url).pathname), contentType: 'image/jpeg' }); });
  await page.goto('http://localhost:5183/terms', { waitUntil: 'domcontentloaded' });
  const n = await page.evaluate(async ({ book, d, opt }) => {
    const m = await import('/src/lib/portfolioFormats.ts'); const dir = await import('/src/lib/portfolioDirection.ts'); const mk = await import('/src/lib/portfolioMaker.ts'); const aa = await import('/src/lib/artworkAnalysis.ts');
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = m.PORTFOLIO_FONT_HREF; document.head.appendChild(l); await new Promise(r => { l.onload = r; setTimeout(r, 5000); });
    const data = { ...book, aspects: aa.aspectMap(book.images) }; const base = m.normalizePdfDesign(null); let design = d.dir ? mk.applyDirection(base, dir.directionByKey(d.dir)) : base; design = m.normalizePdfDesign({ ...design, ...d, dir: undefined });
    const pages = m.buildPortfolioPages(data, m.themeById('archive'), { design, preview: !!(opt && opt.preview) }); const dims = m.PAGE_DIMS[design.page];
    document.documentElement.style.overflow = 'visible'; document.body.innerHTML = pages.map((p, i) => `<${opt && opt.preview ? 'button type="button" style="display:block;padding:0;border:0;background:none;font:inherit"' : 'div'} id="p${i}"><div style="width:${dims.w}px;height:${dims.h}px;overflow:hidden;background:#fff">${p.html}</div></${opt && opt.preview ? 'button' : 'div'}>`).join('');
    document.querySelectorAll('img').forEach(i => i.loading = 'eager'); await document.fonts.ready; await Promise.all([...document.images].map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; }))); await new Promise(r => setTimeout(r, 600)); return { n: pages.length, l: pages.map(p => p.label + '/' + (p.composition || p.kind)).join(' | ') };
  }, { book, d, opt });
  for (let i = 0; i < n.n; i++) await page.locator(`#p${i} > div`).screenshot({ path: `${OUT}${name}-${String(i + 1).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 86 });
  console.log(name, n.n, n.l); await page.close();
}
await b.close();
