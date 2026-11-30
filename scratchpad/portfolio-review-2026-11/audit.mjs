/**
 * 전수 점검 — 작품 있는 작가 전원 × (디자인 7 · 손으로 고른 배치 7) × 용지 3. 화면에 그려서 잰다(jsdom 은 레이아웃을 못 잰다).
 *   node audit.mjs [auto|manual|all] [papers=a4-portrait,a4-landscape,wide] [uids=…]      (ENGINE=webkit 이면 사파리 엔진)
 * 데이터: 5173 → 4000(복제본)의 **공개** 홈페이지 API(로그인 없음). 사진은 비율만 같은 자리표시(SVG).
 * 잰다: 지면 밖으로 나간 글·그림 · 쪽번호 자리 침범 · 글과 그림/글과 글 겹침 · 그림 비율 · 가로로 넘친 글 · 설명이 빠진 작품 · 거의 빈 쪽.
 */
import pw from '/home/jho4255/ArtLink/e2e/node_modules/playwright/index.js';
import { execSync } from 'node:child_process'; import { writeFileSync } from 'node:fs';
const MODE = process.argv[2] || 'auto'; const PAPERS = (process.argv[3] || 'a4-portrait,a4-landscape,wide').split(',');
const env = execSync("grep '^#DATABASE_URL_PROD_REPLICA' /home/jho4255/ArtLink/backend/.env").toString().replace(/^#[A-Z_]+="([^"?]+)[\s\S]*/, '$1');
const ids = process.argv[4] ? process.argv[4].split(',').map(Number) : execSync(`psql "${env}" -At -c "select u.id from \\"User\\" u join \\"Portfolio\\" p on p.\\"userId\\"=u.id where u.role='ARTIST' and u.\\"deletedAt\\" is null and exists(select 1 from \\"PortfolioImage\\" i where i.\\"portfolioId\\"=p.id) order by u.id"`).toString().trim().split('\n').map(Number);
const DIRS = ['base', 'gallery', 'minimal', 'editorial', 'artwork', 'dark', 'collection']; const LAY = ['hero', 'label', 'full', 'feature', 'duo', 'grid', 'index'];
const variants = []; for (const p of PAPERS) { if (MODE !== 'manual') for (const d of DIRS) variants.push({ p, d }); if (MODE !== 'auto') for (const l of LAY) variants.push({ p, l }); }
const jobs = ids.slice(); const N = 6; const rows = [];
// ENGINE=webkit 이면 사파리 엔진으로(파일은 보는 브라우저가 그린다 — 크롬에서 맞아도 사파리에서 어긋날 수 있다, 2026-11-30 연락처)
const WK = process.env.ENGINE === 'webkit';
const browser = WK ? await pw.webkit.launch({ executablePath: process.env.HOME + '/.cache/wk-deps/run.sh' }) : await pw.chromium.launch({ args: ['--font-render-hinting=none'] });
async function worker() {
  const ctx = await browser.newContext({ viewport: { width: 1700, height: 1500 } }); const page = await ctx.newPage();
  await page.addInitScript(() => { navigator.sendBeacon = () => true; });
  await page.goto('http://localhost:5173/terms', { waitUntil: 'domcontentloaded' });
  await page.evaluate(async () => { const m = await import('/src/lib/portfolioFormats.ts'); const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = m.PORTFOLIO_FONT_HREF; document.head.appendChild(l); await new Promise(r => { l.onload = r; l.onerror = r; setTimeout(r, 6000); }); document.documentElement.style.overflow = 'visible'; document.body.innerHTML = '<div id="host" style="position:relative"></div>';
    const fams = ["'Pretendard Variable'", "'Nanum Myeongjo'", "'Noto Serif KR'", "'Gowun Batang'", "'IBM Plex Sans KR'", "'Nanum Gothic'"]; await Promise.all(fams.flatMap(f => ['400', '700'].map(w => document.fonts.load(`${w} 20px ${f}`, '가나다라 ABC 123').catch(() => 0)))); });
  for (;;) {
    const uid = jobs.shift(); if (uid === undefined) break;
    const out = await page.evaluate(async ({ uid, variants }) => {
      const m = await import('/src/lib/portfolioFormats.ts'); const dir = await import('/src/lib/portfolioDirection.ts'); const mk = await import('/src/lib/portfolioMaker.ts');
      const pf = await (await fetch('/api/portfolio/' + uid)).json(); if (!pf.user) return []; const u = pf.user;
      const svg = (w, h) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#9aa"/></svg>`) ;
      const images = pf.images.map((i, k) => ({ ...i, width: i.width || 1500, height: i.height || 1500, url: svg(i.width || 1500, i.height || 1500) + '#' + k }));
      const data = { user: { name: u.name, nickname: u.nickname, email: 'artist.long.name@example.com', phone: '010-0000-0000', instagramUrl: u.instagramUrl, avatar: u.avatar ? svg(600, 800) : null }, homepageUrl: 'https://artlink.cc/@' + (u.handle || uid), statement: pf.statement, biography: pf.biography, career: pf.career, seriesInfo: pf.seriesInfo, images };
      const host = document.getElementById('host'); const res = [];
      const norm = (s) => s.replace(/\s+/g, '');
      const described = images.filter(i => (i.description || '').trim());
      for (const v of variants) {
        const base = m.normalizePdfDesign(null);
        let design = v.l ? m.normalizePdfDesign({ worksLayout: v.l, auto: false, page: v.p }) : v.d === 'base' ? m.normalizePdfDesign({ page: v.p, auto: true }) : m.normalizePdfDesign({ ...mk.applyDirection(base, dir.directionByKey(v.d)), page: v.p });
        const t0 = performance.now(); const pages = m.buildPortfolioPages(data, m.themeById('archive'), { design }); const ms = performance.now() - t0;
        const dims = m.PAGE_DIMS[design.page]; const W = dims.w, H = dims.h; const x = Math.round(82 * W / 1000), pb = Math.round(92 * H / 1414);
        const issues = []; let nearEmpty = 0; let text = ''; const comps = {};
        for (let i = 0; i < pages.length; i++) { const p = pages[i];
          if (p.composition) comps[p.composition] = (comps[p.composition] || 0) + 1;
          host.innerHTML = `<div id="pg" style="width:${W}px;height:${H}px;position:relative;text-align:left">${p.html}</div>`;
          await m.waitPageFonts(host);   // 쓰이는 글자의 글꼴까지 받은 뒤에 잰다(내려받기와 같은 함수)
          await Promise.all([...host.querySelectorAll('img')].map(im => (im.complete && im.naturalWidth) ? 0 : new Promise(r => { im.onload = im.onerror = r; setTimeout(r, 3000); })));
          const R = host.firstChild.getBoundingClientRect(); const root = host.firstChild.firstElementChild;
          if (p.kind !== 'cover') text += root.textContent;
          if (p.kind === 'cover') { /* 표지는 지면 밖 글만 */ }
          const bare = !root.querySelector('[style*="border-bottom"]');
          const imgs = [...root.querySelectorAll('img')].map(im => { const q = im.getBoundingClientRect(); return { l: q.left - R.left, t: q.top - R.top, r: q.right - R.left, b: q.bottom - R.top, w: q.width, h: q.height, nr: (() => { const m = /width="(\d+)" height="(\d+)"/.exec(decodeURIComponent(im.src)); return m ? +m[1] / +m[2] : im.naturalWidth / im.naturalHeight; })() }; }).filter(q => q.w > 1);
          const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const ts = []; let n;
          while ((n = tw.nextNode())) { if (!n.data.trim() || n.parentElement.closest('[style*="text-overflow:ellipsis"]')) continue; const g = document.createRange(); g.selectNodeContents(n); const st = getComputedStyle(n.parentElement); const fs = parseFloat(st.fontSize); for (const q of g.getClientRects()) { if (q.width < 1) continue; const mid = (q.top + q.bottom) / 2 - R.top; ts.push({ s: n.data.trim().slice(0, 24), l: q.left - R.left, r: q.right - R.left, t: mid - fs * 0.5, b: mid + fs * 0.5, fs, p: n.parentElement }); } }
          const add = (k, d) => issues.push({ k, pg: i + 1, lab: p.label, c: p.composition || p.kind, d });
          const folio = ts.find(q => q.s === String(i + 1) && q.t > H * 0.9 && Math.abs(q.fs - 12.5) < 0.1);
          for (const q of ts) {
            if (q === folio) continue;
            if (q.t < -1 || q.b > H + 1 || q.l < -1 || q.r > W + 1) add('text-out', `${q.s} ${Math.round(q.l)},${Math.round(q.t)}-${Math.round(q.r)},${Math.round(q.b)}`);
            else if (p.kind !== 'cover' && !(p.composition === 'bleed' || p.composition === 'full') && q.b > H - pb + 6) add('text-low', `${q.s} b=${Math.round(q.b)} lim=${H - pb}`);
            else if (p.kind !== 'cover' && q.r > W - x + 3 && p.composition !== 'full') add('text-right', `${q.s} r=${Math.round(q.r)}`);
            if (p.kind !== 'cover') for (const im of imgs) { const ox = Math.min(q.r, im.r) - Math.max(q.l, im.l), oy = Math.min(q.b, im.b) - Math.max(q.t, im.t); if (ox > 2 && oy > 2) add('text-on-img', `${q.s} ${Math.round(ox)}x${Math.round(oy)}`); }
            if (folio && q !== folio) { const ox = Math.min(q.r, folio.r) - Math.max(q.l, folio.l), oy = Math.min(q.b, folio.b + 4) - Math.max(q.t, folio.t - 4); if (ox > -6 && oy > 0) add('text-on-folio', q.s); }
          }
          for (let a = 0; a < ts.length; a++) for (let b = a + 1; b < ts.length; b++) { const A = ts[a], B = ts[b]; if (A.p === B.p || A.p.contains(B.p) || B.p.contains(A.p)) continue; const ox = Math.min(A.r, B.r) - Math.max(A.l, B.l), oy = Math.min(A.b, B.b) - Math.max(A.t, B.t); if (ox > 2 && oy > 3) { add('text-overlap', `${A.s} / ${B.s}`); break; } }
          for (const im of imgs) {
            if (im.l < -1.5 || im.t < -1.5 || im.r > W + 1.5 || im.b > H + 1.5) add('img-out', `${Math.round(im.l)},${Math.round(im.t)}-${Math.round(im.r)},${Math.round(im.b)}`);
            const r = im.w / im.h; if (Math.abs(r / im.nr - 1) > 0.02) add('img-ratio', `${r.toFixed(3)} vs ${im.nr.toFixed(3)} ${Math.round(im.w)}x${Math.round(im.h)}`);
            if (p.kind !== 'cover' && !bare && im.t < Math.round(52 * H / 1414) + 20) add('img-on-head', `t=${Math.round(im.t)}`);
            if (folio) { const ox = Math.min(im.r, folio.r) - Math.max(im.l, folio.l), oy = Math.min(im.b, folio.b) - Math.max(im.t, folio.t); if (ox > 0 && oy > -2) add('img-on-folio', ''); }
          }
          for (let a = 0; a < imgs.length; a++) for (let b = a + 1; b < imgs.length; b++) { const A = imgs[a], B = imgs[b]; const ox = Math.min(A.r, B.r) - Math.max(A.l, B.l), oy = Math.min(A.b, B.b) - Math.max(A.t, B.t); if (ox > 1 && oy > 1) add('img-overlap', ''); }
          if (p.kind === 'works' && imgs.length) { const area = imgs.reduce((s, q) => s + q.w * q.h, 0) / (W * H); if (area < 0.12) add('small', area.toFixed(2)); }
          const bot = Math.max(0, ...ts.filter(q => q !== folio && q.t > H * 0.08).map(q => q.b), ...imgs.map(q => q.b)); if (p.kind !== 'cover' && bot < H * 0.3) { nearEmpty++; add('near-empty', `${Math.round(bot / H * 100)}%`); }
        }
        const T = norm(text); const missing = v.l && !['hero', 'label'].includes(v.l) ? 0 : described.filter(i => { const d = norm(i.description); return !T.includes(d.slice(0, 14)) || !T.includes(d.slice(-14)); }).length;
        res.push({ uid, ...v, n: pages.length, works: images.length, ms: Math.round(ms), comps, issues, nearEmpty, missing, described: described.length });
      }
      return res;
    }, { uid, variants });
    rows.push(...out);
  }
  await ctx.close();
}
await Promise.all(Array.from({ length: N }, worker)); await browser.close();
const sum = {}; for (const r of rows) { const key = `${r.p}/${r.d || r.l}`; const s = sum[key] ??= { books: 0, pages: 0, ms: 0, missing: 0, described: 0 }; s.books++; s.pages += r.n; s.ms = Math.max(s.ms, r.ms); s.missing += r.missing; s.described += r.described; for (const i of r.issues) s[i.k] = (s[i.k] || 0) + 1; }
console.table(sum);
const bad = rows.flatMap(r => r.issues.filter(i => !['near-empty', 'small'].includes(i.k)).map(i => ({ uid: r.uid, v: `${r.p}/${r.d || r.l}`, ...i })));
const byK = {}; for (const b of bad) (byK[b.k] ??= []).push(b); for (const [k, l] of Object.entries(byK)) { console.log(`\n## ${k} ${l.length}`); for (const b of l.slice(0, 12)) console.log('  ', b.uid, b.v, 'p' + b.pg, b.c, b.d); }
for (const k of ['near-empty', 'small']) { const l = rows.flatMap(r => r.issues.filter(i => i.k === k).map(i => ({ uid: r.uid, v: `${r.p}/${r.d || r.l}`, ...i }))); console.log(`\n## ${k} ${l.length}`); for (const b of l.slice(0, 14)) console.log('  ', b.uid, b.v, 'p' + b.pg, b.c, b.lab, b.d); }
console.log('missing books', rows.filter(r => r.missing).slice(0, 20).map(r => `${r.uid}:${r.p}/${r.d || r.l}:${r.missing}/${r.described}`).join(' '));
writeFileSync(new URL(WK ? './out/audit-new-webkit.json' : './out/audit-new.json', import.meta.url), JSON.stringify(rows));
