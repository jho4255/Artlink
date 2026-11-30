/** 작품 있는 작가 전원 × 기본 디자인 — 결과물 지표. 사진은 크기만 같은 자리표시(SVG)로 바꿔 원본을 받지 않는다. */
import pw from '/home/jho4255/ArtLink/e2e/node_modules/playwright/index.js';
import { execSync } from 'node:child_process'; import { writeFileSync } from 'node:fs';
const env = execSync("grep '^#DATABASE_URL_PROD_REPLICA' /home/jho4255/ArtLink/backend/.env").toString().replace(/^#[A-Z_]+="([^"?]+)[\s\S]*/, '$1');
const ids = execSync(`psql "${env}" -At -c "select u.id from \\"User\\" u join \\"Portfolio\\" p on p.\\"userId\\"=u.id where u.role='ARTIST' and u.\\"deletedAt\\" is null and exists(select 1 from \\"PortfolioImage\\" i where i.\\"portfolioId\\"=p.id)"`).toString().trim().split('\n').map(Number);
const DIR = process.argv[2] || 'default';
const b = await pw.chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1500, height: 1500 } }); const page = await ctx.newPage();
await page.addInitScript(() => { navigator.sendBeacon = () => true; });
await page.goto('http://localhost:5173/terms', { waitUntil: 'domcontentloaded' });
await page.evaluate(async () => { const m = await import('/src/lib/portfolioFormats.ts'); const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = m.PORTFOLIO_FONT_HREF; document.head.appendChild(l); await new Promise(r => { l.onload = r; setTimeout(r, 4000); }); document.body.innerHTML = '<div id="host" style="position:absolute;left:0;top:0"></div>'; });
const all = [];
for (const uid of ids) {
  const r = await page.evaluate(async ({ uid, DIR }) => {
    const m = await import('/src/lib/portfolioFormats.ts'); const dir = await import('/src/lib/portfolioDirection.ts'); const mk = await import('/src/lib/portfolioMaker.ts'); const aa = await import('/src/lib/artworkAnalysis.ts');
    const pf = await (await fetch('/api/portfolio/' + uid)).json(); const u = pf.user;
    const svg = (w, h) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#9aa"/></svg>`);
    const mkImgs = (cap) => pf.images.map(i => { const W = i.width || 1500, H = i.height || 1500; const k = Math.min(1, cap / Math.max(W, H)); return { ...i, url: svg(Math.round(W * k), Math.round(H * k)) }; });
    const base = m.normalizePdfDesign(null); const design = DIR === 'default' ? base : mk.applyDirection(base, dir.directionByKey(DIR));
    const run = async (cap) => {
      const images = mkImgs(cap); const aspects = Object.fromEntries(images.map(i => [i.url, (i.width || 1) / (i.height || 1)]));
      const data = { user: { name: u.name, nickname: u.nickname, email: 'a@example.com', phone: '010-0000-0000', instagramUrl: u.instagramUrl, avatar: u.avatar }, homepageUrl: 'https://artlink.cc/@x', statement: pf.statement, biography: pf.biography, career: pf.career, seriesInfo: pf.seriesInfo, images, aspects: aa.aspectMap(images) };
      const pages = m.buildPortfolioPages(data, m.themeById('archive'), { design });
      const dims = m.PAGE_DIMS[design.page]; const host = document.getElementById('host'); host.style.width = dims.w + 'px';
      const out = [];
      for (const p of pages) {
        host.innerHTML = `<div style="width:${dims.w}px;height:${dims.h}px;overflow:hidden;position:relative">${p.html}</div>`;
        await Promise.all([...host.querySelectorAll('img')].map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; })));
        const R = host.getBoundingClientRect(); const imgs = [...host.querySelectorAll('img')].map(im => im.getBoundingClientRect());
        const tw = document.createTreeWalker(host, NodeFilter.SHOW_TEXT); const t = []; let n;
        while ((n = tw.nextNode())) { if (!n.data.trim()) continue; const g = document.createRange(); g.selectNodeContents(n); const q = [...g.getClientRects()]; if (!q.length) continue; t.push({ s: n.data.trim(), top: Math.min(...q.map(x => x.top)) - R.top, bot: Math.max(...q.map(x => x.bottom)) - R.top, left: Math.min(...q.map(x=>x.left))-R.left, fs: parseFloat(getComputedStyle(n.parentElement).fontSize) }); }
        const H = dims.h; const body = t.filter(x => x.top > 110 && x.bot < H - 60);
        const bottom = Math.max(0, ...body.map(x => x.bot), ...imgs.map(i => i.bottom - R.top));
        const o = { kind: p.kind, label: p.label, comp: p.composition, fill: +((bottom - 132) / (H - 132 - 92)).toFixed(2), area: +(imgs.reduce((s, i) => s + i.width * i.height, 0) / (dims.w * dims.h)).toFixed(3), n: imgs.length, fs: t.map(x => [x.fs, x.s.length]) };
        if (p.composition === 'hero' && imgs.length === 1) { const ib = imgs[0].bottom - R.top; const c = body.filter(x => x.top > ib - 2).sort((a, b) => a.top - b.top)[0]; if (c) o.gap = Math.round(c.top - ib); o.asp = +(imgs[0].width / imgs[0].height).toFixed(2); }
        if (p.kind === 'prose') o.chars = body.reduce((s, x) => s + x.s.length, 0);
        out.push(o);
      }
      return out;
    };
    return { uid, works: pf.images.length, hasAvatar: !!u.avatar, st: (pf.statement || '').length, captioned: pf.images.filter(i => i.title || i.medium).length, described: pf.images.filter(i => (i.description || '').trim()).length, full: await run(2000), prev: await run(800) };
  }, { uid, DIR });
  all.push(r);
}
writeFileSync(`out/census-${DIR}.json`, JSON.stringify(all)); await b.close(); console.log(all.length, 'artists');
