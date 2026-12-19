// 첫 HTML 에 넣은 본문(규칙 99)이 사람 화면을 건드리지 않는지 — 배포용 빌드를 띄운 주소로 잰다.
//   cd e2e && node ../scratchpad/seo/first-html.mjs http://localhost:4010 "/,/community/5,/exhibitions/1" [chromium|webkit]
//   ① 앱이 뜨기 전 모든 프레임에서 본문 높이 0(번쩍임 없음)·본문 때문에 사진을 받지 않는다 ② 앱이 뜨면 본문이 사라진다 ③ 스크립트가 막히면 4초 뒤 글이 보인다
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pw = require(path.resolve(process.cwd(), 'node_modules/@playwright/test'));
const [BASE, PAGES, ENGINE = 'chromium'] = process.argv.slice(2);
// 사파리 엔진은 scratchpad/hero/setup-webkit.sh 가 만든 래퍼로 띄운다(sudo 없이)
const opts = ENGINE === 'webkit' ? { executablePath: path.join(process.env.HOME, '.cache/wk-deps/run.sh') } : {};
const browser = await pw[ENGINE].launch(opts);
let bad = 0;
const check = (ok, msg) => { if (!ok) bad++; console.log(`${ok ? '  ok ' : 'FAIL '} ${msg}`); };
const sampler = () => {
  const w = window; w.__s = { frames: 0, maxH: 0, seen: false, scroll: 0 };
  const tick = () => {
    const b = document.getElementById('seo-body');
    if (b) { w.__s.seen = true; w.__s.frames++; w.__s.maxH = Math.max(w.__s.maxH, b.getBoundingClientRect().height); w.__s.scroll = Math.max(w.__s.scroll, document.documentElement.scrollHeight - innerHeight); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
for (const [name, vp] of [['PC', { width: 1280, height: 800 }], ['휴대폰', { width: 390, height: 844 }]]) {
  for (const p of PAGES.split(',')) {
    const ctx = await browser.newContext({ viewport: vp, baseURL: BASE, serviceWorkers: 'block' });
    await ctx.addInitScript(sampler);
    await ctx.addInitScript(() => { navigator.sendBeacon = () => true; });
    const page = await ctx.newPage();
    const errors = []; let images = 0; let started = false;
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (r.resourceType() === 'image' && !started && !/favicon|icon|logo/.test(r.url())) images++; });
    // 앱 본체를 1.5초 늦춘다 — 느린 망에서 첫 화면이 어떻게 보이는지
    await page.route(/\/assets\/index-[^/]+\.js$/, async (r) => { await new Promise((d) => setTimeout(d, 1500)); started = true; await r.continue(); });
    await page.goto(p, { waitUntil: 'commit' });
    await page.waitForSelector('#seo-body', { state: 'attached' });
    await page.waitForFunction(() => !document.getElementById('seo-body'), null, { timeout: 20000 });
    const s = await page.evaluate(() => window.__s);
    await page.waitForFunction(() => document.getElementById('root').innerText.length > 50, null, { timeout: 20000 }).catch(() => {});   // '불러오는 중'을 지나서
    const text = await page.evaluate(() => document.getElementById('root').innerText.length);
    check(s.seen && s.frames > 0 && s.maxH === 0 && s.scroll <= 0, `${ENGINE} ${name} ${p} 앱 전 ${s.frames}프레임 최대 높이 ${s.maxH} · 스크롤 ${s.scroll}`);
    check(images === 0, `${ENGINE} ${name} ${p} 앱 전에 받은 본문 사진 ${images}`);
    check(text > 50 && errors.length === 0, `${ENGINE} ${name} ${p} 앱이 뜨면 본문이 사라진다(화면 글자 ${text}) · 오류 ${errors.length} ${errors[0] ?? ''}`);
    await ctx.close();
  }
}
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: BASE, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.route(/\/assets\/.*\.js$/, (r) => r.abort());
  const p = PAGES.split(',')[1] ?? '/';
  await page.goto(p, { waitUntil: 'domcontentloaded' });
  const h = () => page.evaluate(() => document.getElementById('seo-body').getBoundingClientRect().height);
  // 애니메이션 시각으로 잰다(페이지가 늦게 열려 이미 4초가 지났을 수 있다). 아직 안 걸렸으면 0 — 사파리는 바깥 CSS 를 받기 전이라 이때도 접혀 있어야 한다
  const at = await page.evaluate(() => { const b = document.getElementById('seo-body'); return { t: b.getAnimations()[0]?.currentTime ?? 0, h: b.getBoundingClientRect().height }; });
  check((at.t < 4000) === (at.h === 0), `${ENGINE} 스크립트 막힘 — 4초 전엔 안 보인다(잰 때 ${Math.round(at.t)}ms · 높이 ${Math.round(at.h)})`);
  await page.waitForFunction(() => document.getElementById('seo-body').getBoundingClientRect().height > 100, null, { timeout: 8000 });
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check(wide <= 0, `${ENGINE} 스크립트 막힘 — 4초 뒤 글이 보인다(높이 ${Math.round(await h())}) · 가로 밀림 ${wide}`);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${ENGINE}.png` });
  await ctx.close();
}
await browser.close();
console.log(bad ? `실패 ${bad}` : '모두 통과');
process.exit(bad ? 1 : 0);
