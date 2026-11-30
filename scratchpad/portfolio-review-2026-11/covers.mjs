/** 표지 15종 — 실제 작가 한 명의 작품으로 (가로 작품·세로 작품 각각) */
import pw from '/home/jho4255/ArtLink/e2e/node_modules/playwright/index.js';
const b = await pw.chromium.launch(); 
for (const [uid, pageKey] of [[574,'a4-portrait'],[491,'a4-portrait']]) {
 const page = await (await b.newContext({ viewport: { width: 1900, height: 1000 } })).newPage(); await page.goto('http://localhost:5173/terms', { waitUntil: 'domcontentloaded' });
 await page.evaluate(async ({ uid, pageKey }) => {
  const m = await import('/src/lib/portfolioFormats.ts'); const aa = await import('/src/lib/artworkAnalysis.ts'); const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = m.PORTFOLIO_FONT_HREF; document.head.appendChild(l); await new Promise(r => { l.onload = r; setTimeout(r, 4000); });
  const pf = await (await fetch('/api/portfolio/' + uid)).json(); const u = pf.user; const data = { user: { name: u.name }, homepageUrl: 'x', images: pf.images, aspects: aa.aspectMap(pf.images), seriesInfo: [], career: null };
  const w = 220, dims = m.PAGE_DIMS[pageKey], s = w / dims.w;
  document.body.innerHTML = `<div id="sheet" style="display:grid;grid-template-columns:repeat(8,${w}px);gap:10px;padding:10px;background:#777;width:max-content">` + m.COVER_LAYOUTS.map(c => `<div><div style="width:${w}px;height:${dims.h * s}px;overflow:hidden;background:#fff"><div style="width:${dims.w}px;height:${dims.h}px;transform:scale(${s});transform-origin:0 0">${m.buildPortfolioPages(data, m.themeById('archive'), { design: m.normalizePdfDesign({ coverLayout: c.key, page: pageKey }) })[0].html}</div></div><div style="color:#fff;font:12px sans-serif">${c.key}</div></div>`).join('') + '</div>';
  await document.fonts.ready; await Promise.all([...document.querySelectorAll('img')].map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; setTimeout(r, 20000); }))); await new Promise(r => setTimeout(r, 500));
 }, { uid, pageKey });
 await page.locator('#sheet').screenshot({ path: `real/covers-${uid}.jpg`, type: 'jpeg', quality: 82 }); await page.close();
}
await b.close();
