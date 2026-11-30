/**
 * 같은 쪽을 두 엔진(크롬 · 사파리)으로 그려 **글의 줄 수와 자리**를 맞댄다 — 내려받는 PDF 는 보는 브라우저가 그린다.
 *   node engines.mjs [papers=a4-portrait,a4-landscape,wide] [uids=…]      데이터는 audit.mjs 와 같다(공개 홈페이지 API · 자리표시 그림)
 * 줄 수가 다르면 계산해 둔 높이가 틀린 것이다(2026-11-30: 사파리에서 연락처가 두 줄로 꺾였다).
 */
import pw from '/home/jho4255/ArtLink/e2e/node_modules/playwright/index.js';
import { execSync } from 'node:child_process';
const PAPERS = (process.argv[2] || 'a4-portrait,a4-landscape,wide').split(',');
const env = execSync("grep '^#DATABASE_URL_PROD_REPLICA' /home/jho4255/ArtLink/backend/.env").toString().replace(/^#[A-Z_]+="([^"?]+)[\s\S]*/, '$1');
const ids = process.argv[3] ? process.argv[3].split(',').map(Number) : execSync(`psql "${env}" -At -c "select u.id from \\"User\\" u join \\"Portfolio\\" p on p.\\"userId\\"=u.id where u.role='ARTIST' and u.\\"deletedAt\\" is null and exists(select 1 from \\"PortfolioImage\\" i where i.\\"portfolioId\\"=p.id) order by 1"`).toString().trim().split('\n').map(Number);
const VARS = []; for (const p of PAPERS) { for (const d of ['base', 'gallery', 'minimal', 'editorial', 'artwork', 'dark', 'collection']) VARS.push({ p, d }); for (const l of ['label', 'feature', 'grid', 'index', 'duo']) VARS.push({ p, l }); }
async function run(kind) {
  const browser = kind === 'webkit' ? await pw.webkit.launch({ executablePath: process.env.HOME + '/.cache/wk-deps/run.sh' }) : await pw.chromium.launch({ args: ['--font-render-hinting=none'] });
  const jobs = ids.slice(); const out = new Map();
  const worker = async () => {
    const page = await (await browser.newContext({ viewport: { width: 1700, height: 1500 }, deviceScaleFactor: +(process.env.DSF || 2) })).newPage();
    await page.addInitScript(() => { navigator.sendBeacon = () => true; });
    await page.goto('http://localhost:5173/terms', { waitUntil: 'domcontentloaded' });
    await page.evaluate(async () => { const m = await import('/src/lib/portfolioFormats.ts'); const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = m.PORTFOLIO_FONT_HREF; document.head.appendChild(l); await new Promise(r => { l.onload = r; l.onerror = r; setTimeout(r, 6000); });
      const fams = ["'Pretendard Variable'", "'Nanum Myeongjo'", "'Noto Serif KR'", "'Gowun Batang'", "'IBM Plex Sans KR'", "'Nanum Gothic'"]; await Promise.all(fams.flatMap(f => ['400', '700'].map(w => document.fonts.load(`${w} 20px ${f}`, '가나다라 ABC 123')))); await document.fonts.ready; });
    for (;;) {
      const uid = jobs.shift(); if (uid === undefined) break;
      const res = await page.evaluate(async ({ uid, VARS }) => {
        const m = await import('/src/lib/portfolioFormats.ts'); const dir = await import('/src/lib/portfolioDirection.ts'); const mk = await import('/src/lib/portfolioMaker.ts');
        const pf = await (await fetch('/api/portfolio/' + uid)).json(); if (!pf.user) return []; const u = pf.user;
        const svg = (w, h) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#9aa"/></svg>`);
        const images = pf.images.map((i, k) => ({ ...i, width: i.width || 1500, height: i.height || 1500, url: svg(i.width || 1500, i.height || 1500) + '#' + k }));
        const data = { user: { name: u.name, nickname: u.nickname, email: 'artist.long-name@example.com', phone: '010-0000-0000', instagramUrl: u.instagramUrl, avatar: u.avatar ? svg(600, 800) : null }, homepageUrl: 'https://artlink.cc/@' + (u.handle || uid), statement: pf.statement, biography: pf.biography, career: pf.career, seriesInfo: pf.seriesInfo, images };
        const host = document.body; host.innerHTML = ''; const all = [];
        // 쓰이는 글자의 글꼴까지 받은 뒤에 잰다(한글 웹 글꼴은 글자 묶음마다 따로 받는다)
        for (let round = 1; round < 2; round++) { all.length = 0;
          for (const v of VARS) {
            const base = m.normalizePdfDesign(null);
            const design = v.l ? m.normalizePdfDesign({ worksLayout: v.l, auto: false, page: v.p, font: ['gothic', 'myeongjo', 'noto', 'gowun', 'plex', 'nanum'][uid % 6] }) : v.d === 'base' ? m.normalizePdfDesign({ page: v.p, auto: true }) : m.normalizePdfDesign({ ...mk.applyDirection(base, dir.directionByKey(v.d)), page: v.p });
            const pages = m.buildPortfolioPages(data, m.themeById('archive'), { design }); const D = m.PAGE_DIMS[design.page];
            host.innerHTML = pages.map(p => `<div class="pg" style="width:${D.w}px;height:${D.h}px;position:relative;text-align:left;overflow:hidden">${p.html}</div>`).join('');
            await m.waitPageFonts(host); if (round === 0) continue;
            await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
            document.querySelectorAll('.pg').forEach((pg, i) => {
              const R = pg.getBoundingClientRect(); const tw = document.createTreeWalker(pg, NodeFilter.SHOW_TEXT); let n; const L = [];
              while ((n = tw.nextNode())) { if (!n.data.trim()) continue; const g = document.createRange(); g.selectNodeContents(n); const rs = [...g.getClientRects()].filter(q => q.width > 0); const tops = new Set(rs.map(q => Math.round(q.top))); const f = rs[0]; if (!f) continue; let lines = 0, last = -99; for (const t of [...tops].sort((a, b) => a - b)) { if (t - last > 6) lines++; last = t; } L.push([lines, Math.round(f.left - R.left), Math.round(f.top - R.top), n.data.trim().slice(0, 24)]); }
              const ims = [...pg.querySelectorAll('img,svg')].map(q => { const r = q.getBoundingClientRect(); return [Math.round(r.left - R.left), Math.round(r.top - R.top), Math.round(r.width), Math.round(r.height)]; });
              all.push({ k: `${uid} ${v.p}/${v.d || v.l} p${i + 1} ${pages[i].composition || pages[i].kind}`, L, ims });
            });
          } }
        return all;
      }, { uid, VARS });
      for (const r of res) out.set(r.k, r);
    }
  };
  await Promise.all(Array.from({ length: 5 }, worker)); await browser.close(); return out;
}
const [A, B] = [await run('chromium'), await run('webkit')];
let pages = 0, texts = 0; const wraps = [], moves = [], imgs = [];
for (const [k, a] of A) { const b = B.get(k); pages++; if (!b) { wraps.push([k, '쪽 없음']); continue; }
  if (a.L.length !== b.L.length) { wraps.push([k, `글 조각 ${a.L.length} vs ${b.L.length}`]); continue; }
  a.L.forEach((x, i) => { texts++; const y = b.L[i]; if (x[0] !== y[0]) wraps.push([k, `${x[0]}줄 vs ${y[0]}줄 「${x[3]}」`]); else if (Math.abs(x[1] - y[1]) > 6 || Math.abs(x[2] - y[2]) > 6) moves.push([k, `${x[1]},${x[2]} vs ${y[1]},${y[2]} 「${x[3]}」`]); });
  a.ims.forEach((x, i) => { const y = b.ims[i]; if (!y || x.some((v, j) => Math.abs(v - y[j]) > 3)) imgs.push([k, `${x} vs ${y}`]); }); }
console.log(`쪽 ${pages} · 글 ${texts} · 줄 수가 다른 글 ${wraps.length} · 6px 넘게 다른 자리 ${moves.length} · 3px 넘게 다른 그림 ${imgs.length}`);
for (const [n, l] of [['줄 수', wraps], ['자리', moves], ['그림', imgs]]) { console.log(`\n## ${n} ${l.length}`); for (const [k, d] of l.slice(0, 25)) console.log('  ', k, d); }
