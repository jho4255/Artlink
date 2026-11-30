/** '작품 설명 싣기'를 켰을 때 실제로 몇 점의 설명이 실리는가(작가 전원) · 작품 목록의 번호 순서 · 표지=2쪽 같은 그림 */
import pw from '/home/jho4255/ArtLink/e2e/node_modules/playwright/index.js';
import { readFileSync } from 'node:fs';
const A = JSON.parse(readFileSync('out/census-default.json')); const ids = A.map(a => a.uid);
const b = await pw.chromium.launch(); const page = await (await b.newContext()).newPage(); await page.goto('http://localhost:5173/terms', { waitUntil: 'domcontentloaded' });
const r = await page.evaluate(async (ids) => {
  const m = await import('/src/lib/portfolioFormats.ts'); const aa = await import('/src/lib/artworkAnalysis.ts'); const out = [];
  for (const uid of ids) {
    const pf = await (await fetch('/api/portfolio/' + uid)).json(); const u = pf.user; const images = pf.images; const data = { user: { name: u.name, avatar: u.avatar, email: 'a@b.c' }, homepageUrl: 'x', statement: pf.statement, biography: pf.biography, career: pf.career, seriesInfo: pf.seriesInfo, images, aspects: aa.aspectMap(images) };
    const rec = { uid, n: images.length, desc: images.filter(i => (i.description || '').trim()).length };
    for (const [k, extra] of [['auto', { auto: true }], ['hero', { auto: false, worksLayout: 'hero' }], ['label', { auto: false, worksLayout: 'label' }]]) {
      const pages = m.buildPortfolioPages(data, m.themeById('archive'), { design: m.normalizePdfDesign({ ...extra, desc: 'full' }) }); const html = pages.map(p => p.html).join('');
      const div = document.createElement('div'); div.innerHTML = html; const txt = div.textContent.replace(/\s+/g, '');
      rec[k] = images.filter(i => { const t = (i.description || '').trim().replace(/\s+/g, ''); return t && txt.includes(t.slice(0, 12)); }).length; rec[k + 'P'] = pages.length;
    }
    const pages = m.buildPortfolioPages(data, m.themeById('archive'), { design: m.normalizePdfDesign(null) });
    const idx = pages.filter(p => p.kind === 'index').map(p => p.html).join(''); const ps = [...idx.matchAll(/p\.\s*(\d+)/g)].map(x => +x[1]); rec.idx = ps.length; rec.idxSorted = ps.every((v, i) => i === 0 || v >= ps[i - 1]);
    rec.sameCover = pages[1] && pages[1].kind === 'works' ? (pages[0].html.includes(images[0].url) && pages[1].html.includes(images[0].url)) : false;
    rec.bytes = 0; out.push(rec);
  } return out; }, ids);
const d = r.filter(x => x.desc > 0); console.log('설명 쓴 작가', d.length); for (const x of d) console.log(x.uid, `작품 ${x.n} 설명 ${x.desc} → 알아서 배치 ${x.auto} (${x.autoP}쪽) · 1점 크게 ${x.hero} (${x.heroP}쪽) · 작품+설명 ${x.label} (${x.labelP}쪽)`);
console.log('합', d.reduce((s, x) => s + x.desc, 0), '→', d.reduce((s, x) => s + x.auto, 0));
console.log('목록 있는 권', r.filter(x => x.idx).length, '번호가 쪽 순서와 다른 권', r.filter(x => x.idx && !x.idxSorted).length); console.log('표지와 2쪽이 같은 그림', r.filter(x => x.sameCover).length, '/', r.length);
await b.close();
