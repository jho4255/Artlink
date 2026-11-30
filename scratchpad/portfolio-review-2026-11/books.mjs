/**
 * 한 권을 통째로 펼쳐 본다 — node books.mjs <uid> <design json|방향키|default|saved> [출력이름] [쪽폭 px=300] [열=6]
 * 데이터: 5173 → 4000(복제본)의 **공개** 홈페이지 API(로그인 없음) 또는 UID 가 'demo:<id>' 면 5183(데모).
 * 결과는 real/ (실제 작가 사진 — git 제외, 공유 금지).
 */
import pw from '/home/jho4255/ArtLink/e2e/node_modules/playwright/index.js';
import { mkdirSync } from 'node:fs';
const OUT = new URL('./real/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
const jobs = process.argv[2] === '-f' ? (await import(process.argv[3])).default : [{ uid: process.argv[2], d: process.argv[3] || 'default', name: process.argv[4], w: +(process.argv[5] || 300), cols: +(process.argv[6] || 6), pages: process.argv[7] }];
const browser = await pw.chromium.launch({ args: ['--font-render-hinting=none'] });
for (const j of jobs) {
  const demo = String(j.uid).startsWith('demo:'); const uid = String(j.uid).replace('demo:', '');
  const BASE = demo ? 'http://localhost:5183' : 'http://localhost:5173';
  const ctx = await browser.newContext({ viewport: { width: 1900, height: 1000 } }); const page = await ctx.newPage();
  await page.addInitScript(() => { navigator.sendBeacon = () => true; });
  await page.goto(BASE + '/terms', { waitUntil: 'domcontentloaded' });
  const info = await page.evaluate(async ({ uid, d, w, cols, only, full }) => {
    const m = await import('/src/lib/portfolioFormats.ts'); const dir = await import('/src/lib/portfolioDirection.ts'); const mk = await import('/src/lib/portfolioMaker.ts'); const aa = await import('/src/lib/artworkAnalysis.ts');
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = m.PORTFOLIO_FONT_HREF; document.head.appendChild(l); await new Promise(r => { l.onload = r; l.onerror = r; setTimeout(r, 5000); });
    const pf = await (await fetch('/api/portfolio/' + uid)).json();
    const u = pf.user; const data = { user: { name: u.name, nickname: u.nickname, email: 'artist@example.com', phone: '010-0000-0000', instagramUrl: u.instagramUrl, avatar: u.avatar }, homepageUrl: 'https://artlink.cc/@' + (u.handle || uid), tagline: pf.tagline, statement: pf.statement, biography: pf.biography, career: pf.career, seriesInfo: pf.seriesInfo, images: pf.images, heroImageId: (typeof pf.designConfig === 'object' && pf.designConfig ? pf.designConfig.heroImageId : null) ?? null };
    await aa.measureAspects(data.images.filter(i => !aa.dimsAspect(i)).map(i => i.url)); data.aspects = aa.aspectMap(data.images);
    let design; const base = m.normalizePdfDesign(null);
    if (d === 'default') design = base; else if (d === 'saved') design = m.normalizePdfDesign(pf.designConfig);
    else if (typeof d === 'string' && dir.directionByKey(d)) design = mk.applyDirection(base, dir.directionByKey(d));
    else if (typeof d === 'string' && d.startsWith('dir:')) { const [k, rest] = [d.slice(4).split('{')[0], '{' + d.slice(4).split('{').slice(1).join('{')]; design = m.normalizePdfDesign({ ...mk.applyDirection(base, dir.directionByKey(k)), ...JSON.parse(rest) }); }
    else design = m.normalizePdfDesign(typeof d === 'string' ? JSON.parse(d) : d);
    const pages = m.buildPortfolioPages(data, m.themeById('archive'), { design, preview: w < 500 && !full });
    const dims = m.PAGE_DIMS[design.page]; const s = w / dims.w;
    const recs = dir.recommendDirections(aa.analyzePortfolio({ images: data.images, seriesInfo: data.seriesInfo, statement: data.statement, biography: data.biography, careerCount: 5, aspects: data.aspects })).map(r => r.direction.key);
    const pick = only ? only.split(',').map(n => pages[+n - 1]).filter(Boolean) : pages;
    document.documentElement.style.overflow = 'visible'; document.body.innerHTML = `<div id="sheet" style="display:grid;grid-template-columns:repeat(${cols},${w}px);gap:12px;padding:12px;background:#777;width:max-content">` + pick.map((p, i) => `<div style="width:${w}px;height:${dims.h * s}px;overflow:hidden;background:#fff"><div style="width:${dims.w}px;height:${dims.h}px;transform:scale(${s});transform-origin:0 0">${p.html}</div></div>`).join('') + '</div>';
    await document.fonts.ready;
    await Promise.all([...document.querySelectorAll('#sheet img')].map(im => new Promise(r => { const full = im.getAttribute('data-full'); const done = () => r(); if (im.complete && im.naturalWidth) return done(); im.onload = done; im.onerror = () => { if (full) { im.onload = done; im.onerror = done; im.src = full; } else done(); }; setTimeout(done, 25000); })));
    await new Promise(r => setTimeout(r, 500)); await document.fonts.ready;
    return { n: pages.length, labels: pages.map(p => p.kind + ':' + p.label + (p.composition ? '/' + p.composition : '')).join(' | '), works: data.images.length, recs, dir: design.direction };
  }, { uid, d: j.d, w: j.w || 300, cols: j.cols || 6, only: j.pages, full: j.full !== false });
  const name = (j.name || `${uid}-${typeof j.d === 'string' ? j.d.slice(0, 20).replace(/[^\w]/g, '_') : 'x'}`);
  await page.locator('#sheet').screenshot({ path: `${OUT}${name}.jpg`, type: 'jpeg', quality: 82 });
  console.log(name, `${info.works}점 ${info.n}쪽`, '추천', info.recs.join(','), '\n   ', info.labels.slice(0, 600)); await ctx.close();
}
await browser.close();
