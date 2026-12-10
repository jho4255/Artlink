// 구글 봇이 보는 화면 재현(2026-12-10, 규칙 97) — 그 사이트의 robots.txt 를 읽어 **막힌 주소는 끊고** 그린다(구글이 그렇게 그린다).
//   cd e2e && SHOTS=<폴더> node ../scratchpad/seo/googlebot-view.mjs https://artlink.cc "/exhibitions/62,/community/6"
//   로컬: ROBOTS=http://localhost:4000/robots.txt node ../scratchpad/seo/googlebot-view.mjs http://localhost:5173 "/exhibitions/15"
//   EXTRA_DISALLOW=/api 를 주면 robots.txt 에 없어도 /api 를 끊는다(고치기 전 상태 재현).
// 실서버 안전: 통계 요청(방문·비회원 둘러보기·글 조회수)은 늘 끊고, sendBeacon 은 페이지 안에서 바꿔 끼운다(admin.md 64 — route 로 못 막는다).
//   UA 에 'Bot' 을 넣어 서버의 로봇 거르기(lib/bot.ts)가 상세 조회수도 세지 않게 한다.
//   ⚠️ 서버가 그 거르기를 갖기 전(=robots.txt 가 /api 를 막던 때)엔 /api 가 끊겨 조회수 요청이 아예 안 간다.
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require(path.resolve(process.cwd(), 'node_modules/@playwright/test'));
const BASE = process.argv[2] || 'https://artlink.cc';
const PAGES = (process.argv[3] || '/exhibitions/62,/exhibitions/57,/community/6,/').split(',');
const OUT = process.env.SHOTS || '';
const UA = `${devices['Pixel 7'].userAgent} (compatible; ArtLinkSeoCheckBot/1.0)`;

const robotsTxt = await (await fetch(process.env.ROBOTS || `${BASE}/robots.txt`, { headers: { 'User-Agent': UA } })).text();
const disallow = [];
let star = false;
for (const line of robotsTxt.split('\n')) {
  const [k, ...rest] = line.split(':');
  const v = rest.join(':').trim();
  if (/^user-agent$/i.test(k.trim())) star = v === '*';
  else if (star && /^disallow$/i.test(k.trim()) && v) disallow.push(v);
}
if (process.env.EXTRA_DISALLOW) disallow.push(...process.env.EXTRA_DISALLOW.split(','));
console.log(`robots.txt 가 막는 주소: ${disallow.join(' ') || '(없음)'}`);

const STATS = /^\/api\/(visits|guest-activity)$|^\/api\/community\/\d+\/view$/;
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 7'], userAgent: UA, baseURL: BASE, serviceWorkers: 'block' });   // 구글은 서비스워커를 쓰지 않는다
await ctx.addInitScript(() => { navigator.sendBeacon = () => true; });
const origin = new URL(BASE).origin;
const count = { robots: 0, stats: 0, api: 0 };
await ctx.route('**/*', (r) => {
  const u = new URL(r.request().url());
  if (u.origin !== origin) return r.continue();
  if (STATS.test(u.pathname)) { count.stats++; return r.abort(); }
  if (disallow.some((d) => u.pathname.startsWith(d))) { count.robots++; return r.abort(); }
  if (u.pathname.startsWith('/api/')) count.api++;
  return r.continue();
});
for (const p of PAGES) {
  const page = await ctx.newPage();
  await page.goto(p, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(6000);
  const info = await page.evaluate(() => ({
    title: document.title,
    canonical: document.querySelector('link[rel=canonical]')?.getAttribute('href') ?? null,
    h1: [...document.querySelectorAll('h1')].map((h) => h.innerText.trim()).filter(Boolean),
    text: document.body.innerText.replace(/\s+/g, ' ').trim(),
  }));
  const notFound = /찾을 수 없습니다/.test(info.text);
  console.log(`== ${p}\n 제목: ${info.title}\n 대표 주소: ${info.canonical}\n h1: ${JSON.stringify(info.h1)}\n '찾을 수 없습니다': ${notFound ? '있음 ✗' : '없음 ✓'} · 본문 ${info.text.length}자\n 본문 앞: ${info.text.slice(0, 220)}`);
  if (OUT) await page.screenshot({ path: `${OUT}/${p.replace(/\W+/g, '_') || 'home'}.png` });
  await page.close();
}
console.log(`robots 로 끊음 ${count.robots} · 통계 요청 끊음 ${count.stats} · 통과한 API ${count.api}`);
await browser.close();
