/**
 * 포트폴리오 만들기 화면 밟아 보기(2026-11-30 리뷰) — 데모 DB 전용(5183/4001), 가상 계정만.
 *   node scratchpad/portfolio-review-2026-11/walk.cjs <계정> <pc|pcl|iphone|pixel|se|ipad> [단계…]
 */
const fs = require('fs'), path = require('path');
const { chromium, devices } = require(path.resolve(__dirname, '../../e2e/node_modules/playwright'));
const BASE = process.env.BASE || 'http://localhost:5183', API = process.env.API || 'http://localhost:4001/api';
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const ACC = { yoon: 'intro-sample@artlink.test', partial: 'nudge.partial@demo.artlink.local', empty: 'nudge.empty@demo.artlink.local', big: 'pf-review-big@artlink.test', two: 'pf-review-two@artlink.test' };
const SCR = { pc: { viewport: { width: 1280, height: 800 } }, pcl: { viewport: { width: 1440, height: 900 } }, fhd: { viewport: { width: 1920, height: 1080 } }, pixel: devices['Pixel 7'], iphone: devices['iPhone 13'], se: { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, ipad: devices['iPad Mini'] };
(async () => {
  const [a = 'yoon', s = 'pc', ...steps] = process.argv.slice(2);
  const r = await fetch(`${API}/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ACC[a] }) });
  const acc = await r.json(); if (!acc.token) { console.error(acc); process.exit(1); }
  const b = await chromium.launch(); const { defaultBrowserType, ...o } = SCR[s];
  const ctx = await b.newContext({ ...o, acceptDownloads: true, storageState: { cookies: [], origins: [{ origin: BASE, localStorage: [{ name: 'artlink-auth', value: JSON.stringify({ state: { token: acc.token, user: acc.user, isAuthenticated: true }, version: 0 }) }, { name: 'artlink-homepage-nudge-snooze', value: JSON.stringify({ [String(acc.user.id)]: 8.64e15 }) }] }] } });
  const p = await ctx.newPage();
  await p.route('**/api/visits', (q) => q.fulfill({ status: 200, body: '{}' }));
  if (!process.env.SAVE) await p.route('**/api/portfolio/design', (q) => q.fulfill({ status: 200, contentType: 'application/json', body: '{"designConfig":{}}' }));
  const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await p.goto(`${BASE}/mypage?tab=portfolio`); await p.waitForSelector('[data-testid="portfolio-maker"], [data-testid="portfolio-maker-empty"]', { timeout: 30000 });
  await p.waitForLoadState('networkidle').catch(() => {}); await p.waitForTimeout(1200);
  let n = 0; const shot = async (full) => { await p.screenshot({ path: path.join(OUT, `${a}-${s}-${String(n++).padStart(2, '0')}.png`), fullPage: !!full }); };
  if (steps[0] !== 'quiet') await shot();
  for (const st of steps) {
    const i = st.indexOf('='), k = i < 0 ? st : st.slice(0, i), v = i < 0 ? '' : st.slice(i + 1);
    if (k === 'quiet') continue;
    if (k === 'btn') await p.getByRole('button', { name: new RegExp(v) }).first().click();
    else if (k === 'radio') await p.getByRole('radio', { name: new RegExp(v) }).first().click();
    else if (k === 'tab') await p.getByRole('tab', { name: new RegExp('^' + v) }).first().click();
    else if (k === 'text') await p.getByText(new RegExp(v)).first().click();
    else if (k === 'wheel') await p.evaluate((y) => scrollTo(0, Number(y)), v);
    else if (k === 'panel') await p.evaluate((y) => { const el = [...document.querySelectorAll('[data-customize-panel] *, aside *')].find((e) => e.scrollHeight > e.clientHeight + 20 && getComputedStyle(e).overflowY !== 'visible' && e.clientHeight > 150); if (el) el.scrollTop = Number(y); }, v);
    else if (k === 'wait') await p.waitForTimeout(+v);
    else if (k === 'esc') await p.keyboard.press('Escape');
    else if (k === 'full') { await shot(true); continue; }
    else if (k === 'nos') { continue; }
    await p.waitForTimeout(700); await shot();
  }
  if (errs.length) console.log('ERR', errs); console.log('ok', n); await b.close();
})();
