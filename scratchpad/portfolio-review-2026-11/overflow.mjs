/** 본문이 머리말·쪽번호 자리를 침범하거나 지면 밖으로 나간 쪽 — 작가 전원 × 용지 3 × 설정 */
import pw from '/home/jho4255/ArtLink/e2e/node_modules/playwright/index.js'; import { readFileSync } from 'node:fs';
const ids = JSON.parse(readFileSync('out/census-default.json')).map(a => a.uid);
const b = await pw.chromium.launch(); const page = await (await b.newContext({ viewport: { width: 1500, height: 1500 } })).newPage(); await page.addInitScript(() => { navigator.sendBeacon = () => true; }); await page.goto('http://localhost:5173/terms', { waitUntil: 'domcontentloaded' });
await page.evaluate(async () => { const m = await import('/src/lib/portfolioFormats.ts'); const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = m.PORTFOLIO_FONT_HREF; document.head.appendChild(l); await new Promise(r => { l.onload = r; setTimeout(r, 4000); }); document.body.innerHTML = '<div id="host" style="position:absolute;left:0;top:0"></div>'; });
for (const [name, d] of [['알아서·가로', { auto: true, page: 'a4-landscape' }], ['알아서·와이드', { auto: true, page: 'wide' }], ['크게+작게·가로', { auto: false, worksLayout: 'feature', page: 'a4-landscape' }], ['작품+설명·가로', { auto: false, worksLayout: 'label', desc: 'full', page: 'a4-landscape' }], ['꽉 채우기·세로', { auto: false, worksLayout: 'full' }]]) {
  const bad = []; let total = 0;
  for (const uid of ids) {
    const r = await page.evaluate(async ({ uid, d }) => {
      const m = await import('/src/lib/portfolioFormats.ts'); const aa = await import('/src/lib/artworkAnalysis.ts'); const pf = await (await fetch('/api/portfolio/' + uid)).json(); const u = pf.user;
      const svg = (w, h) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#9aa"/></svg>`);
      const images = pf.images.map(i => ({ ...i, url: svg(i.width || 1500, i.height || 1500) })); const data = { user: { name: u.name, avatar: null, email: 'a@b.c' }, homepageUrl: 'x', statement: pf.statement, biography: pf.biography, career: pf.career, seriesInfo: pf.seriesInfo, images, aspects: aa.aspectMap(images) };
      const design = m.normalizePdfDesign(d); const pages = m.buildPortfolioPages(data, m.themeById('archive'), { design }); const dims = m.PAGE_DIMS[design.page]; const host = document.getElementById('host'); host.style.width = dims.w + 'px'; const out = [];
      for (let i = 1; i < pages.length; i++) { const p = pages[i]; if (p.kind !== 'works') continue; host.innerHTML = `<div style="width:${dims.w}px;height:${dims.h}px;overflow:hidden;position:relative">${p.html}</div>`; await Promise.all([...host.querySelectorAll('img')].map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; })));
        const R = host.getBoundingClientRect(); const head = p.composition === 'full' ? 0 : dims.h * 0.075; let top = 9999, bot = 0; host.querySelectorAll('img').forEach(im => { const q = im.getBoundingClientRect(); top = Math.min(top, q.top - R.top); bot = Math.max(bot, q.bottom - R.top); });
        const tw = document.createTreeWalker(host, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) { if (!n.data.trim()) continue; const pos = n.parentElement.closest('div[style*="position:absolute"]'); if (pos && host.contains(pos)) continue; const g = document.createRange(); g.selectNodeContents(n); for (const q of g.getClientRects()) bot = Math.max(bot, q.bottom - R.top); }
        if (top < head || bot > dims.h - dims.h * 0.045) out.push([i + 1, p.composition, Math.round(top), Math.round(bot)]); }
      return { out, n: pages.filter(p => p.kind === 'works').length };
    }, { uid, d }); total += r.n; if (r.out.length) bad.push([uid, r.out]);
  }
  console.log(name, '작품 쪽', total, '침범', bad.reduce((s, x) => s + x[1].length, 0), '권', bad.length, JSON.stringify(bad).slice(0, 260));
}
await b.close();
