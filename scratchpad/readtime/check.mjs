// 읽는 시간(N분)이 화면에서 사라졌는지(규칙 98) — 홈(PC·휴대폰 칼럼 탭) · 커뮤니티 목록 · 글 화면 · 시리즈.
// 실행: cd e2e && node ../scratchpad/readtime/check.mjs <BASE> [/community/글번호] [/community/series/번호]
// 실서버 안전: UA 에 Bot(서버가 조회수를 안 셈) · 방문·둘러보기·글 조회 요청은 끊고 sendBeacon 은 바꿔 끼운다(admin.md 64).
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require(path.resolve(process.cwd(), 'node_modules/@playwright/test'));
const BASE = process.argv[2] || 'http://localhost:5173';
const POST = process.argv[3] || '/community/33';
const SERIES = process.argv[4] || '/community/series/6';
const UA_SUFFIX = ' (compatible; ArtLinkSeoCheckBot/1.0)';   // 실서버에서도 조회수를 안 세게
const RT = /(?<![0-9])[0-9]{1,3}분(?! ?전)(?!\S*초)/g;          // '8분' — '8분 전'·'3분 20초'는 아님
const browser = await chromium.launch();
const out = [];
for (const [label, dev, paths] of [
  ['PC', { viewport: { width: 1440, height: 900 } }, ['/', '/community', POST, SERIES]],
  ['휴대폰', devices['Pixel 7'], ['/', '/community', POST]],
]) {
  const ctx = await browser.newContext({ ...dev, userAgent: (dev.userAgent || (await (await browser.newContext()).newPage()).evaluate(() => navigator.userAgent)) + UA_SUFFIX, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { navigator.sendBeacon = () => true; } catch {} });
  await ctx.route(/\/api\/(visits|guest-activity|community\/\d+\/view)/, (r) => r.abort());
  for (const p of paths) {
    const page = await ctx.newPage();
    await page.goto(BASE + p, { waitUntil: 'networkidle' }).catch(() => {});
    if (p === '/' && label === '휴대폰') {
      const tab = page.getByRole('tab', { name: '칼럼' }).or(page.getByRole('button', { name: '칼럼', exact: true })).first();
      if (await tab.count()) { await tab.click(); await page.waitForTimeout(800); }
    }
    await page.waitForTimeout(500);
    const text = await page.evaluate(() => document.body.innerText);
    const hits = [...text.matchAll(RT)].map((m) => text.slice(Math.max(0, m.index - 14), m.index + 6).replace(/\s+/g, ' '));
    const sample = p.startsWith('/community/') && !p.includes('series') ? (text.match(/[^\n]*조회[^\n]*/) || [''])[0].slice(0, 60) : '';
    out.push(`${label} ${p}: ${hits.length ? '❌ ' + JSON.stringify(hits.slice(0, 4)) : '✓ N분 없음'}${sample ? ` | 글 머리: "${sample}"` : ''}`);
    await page.close();
  }
  await ctx.close();
}
await browser.close();
console.log(out.join('\n'));
