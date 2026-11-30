/** lib/portfolioMetrics.ts 의 줄 수 ↔ 크롬이 실제로 나눈 줄 수 — 작가 전원의 글 × 글꼴 6종 × 크기·폭. node metrics-check.mjs [dsf=2] */
import pw from '/home/jho4255/ArtLink/e2e/node_modules/playwright/index.js'; import { readFileSync } from 'node:fs';
const ids = JSON.parse(readFileSync(new URL('./out/census-default.json', import.meta.url))).map(a => a.uid);
const DSF = +(process.argv[2] || 2);
const b = await pw.chromium.launch(); const page = await (await b.newContext({ viewport: { width: 1500, height: 1200 }, deviceScaleFactor: DSF })).newPage(); await page.addInitScript(() => { navigator.sendBeacon = () => true; });
await page.goto('http://localhost:5173/terms', { waitUntil: 'domcontentloaded' });
const r = await page.evaluate(async (ids) => {
  const mt = await import('/src/lib/portfolioMetrics.ts'); const f = await import('/src/lib/portfolioFonts.ts'); const m = await import('/src/lib/portfolioFormats.ts');
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = f.PORTFOLIO_FONT_HREF; document.head.appendChild(l); await new Promise(r => { l.onload = r; setTimeout(r, 6000); });
  const texts = [];
  for (const id of ids) { const pf = await (await fetch('/api/portfolio/' + id)).json(); for (const t of [pf.statement, pf.biography, ...(pf.seriesInfo || []).map(s => s.note), ...pf.images.map(i => i.description), ...pf.images.map(i => i.title)]) if ((t || '').trim()) texts.push(m.proseText(t).trim()); }
  const cases = [];
  for (const fp of f.FONT_PRESETS) for (const [px, w, bold, stack] of [[17.5, 588, false, fp.body], [15.5, 352, false, fp.body], [15.5, 550, false, fp.body], [16, 506, false, fp.body], [17, 433, false, fp.body], [19, 420, !fp.serif, fp.title], [34, 208, !fp.serif, fp.title]]) cases.push({ key: fp.key, px, w, bold, stack });
  const all = texts.join(''); for (const fp of f.FONT_PRESETS) for (const s of [fp.body, fp.title]) for (const wt of [400, 600, 700]) await document.fonts.load(`${wt} 20px ${s}`, all.slice(0, 4000));
  await document.fonts.ready;
  const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;word-break:keep-all;overflow-wrap:anywhere;white-space:pre-line'; document.body.innerHTML = ''; document.body.appendChild(host);
  const out = [];
  for (const c of cases) { let same = 0, over = 0, under = 0, n = 0, worst = null, linesReal = 0, linesEst = 0; const st = { face: mt.faceOfStack(c.stack), px: c.px, bold: c.bold };
    host.style.width = c.w + 'px'; host.style.font = `${c.bold ? 600 : 400} ${c.px}px/30px ${c.stack}`;
    for (const t of texts) { const t2 = t.replace(/[ \t]+/g, ' '); host.textContent = t2; const real = Math.round(host.getBoundingClientRect().height / 30); const est = mt.countLines(t2, st, c.w); n++; linesReal += real; linesEst += est; if (est === real) same++; else if (est > real) over++; else { under++; if (!worst || real - est > worst[0]) worst = [real - est, real, t2.slice(0, 30)]; } }
    out.push(`${c.key} ${c.px}px/${c.w}${c.bold ? ' bold' : ''}: 같음 ${same}/${n} · 넉넉 ${over} · 모자람 ${under} · 줄 합계 실제 ${linesReal} 추정 ${linesEst} (${((linesEst / linesReal - 1) * 100).toFixed(1)}%) ${worst ? '최악 ' + JSON.stringify(worst) : ''}`); }
  return out;
}, ids);
console.log(r.join('\n')); await b.close();
