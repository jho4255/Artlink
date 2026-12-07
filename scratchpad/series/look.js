/**
 * 커뮤니티 시리즈(규칙 94) 눈으로 보기 — 목록 카드의 시리즈 이름 · 글 화면(시리즈 줄 · 목차 창 · 본문 끝 상자 · 앞뒤 편) ·
 * 시리즈 페이지 · 글쓴이의 [시리즈] 창 · 시리즈 관리 · 내 글 넣기 · 글쓰기 화면의 시리즈 칸.
 *   node scratchpad/series/look.js [chromium|webkit] [desktop|mobile]
 * 결과: scratchpad/series/out/<engine>-<form>-<name>.png
 * ⚠️ 데모 DB 전용 — seed-community-demo.ts 가 만든 가상 계정(@community-demo.example.com)만 쓴다. 바꾼 것은 끝에 되돌린다.
 */
const { BASE, API, session, launch, api, devices, path, fs } = require('../community-editor/lib');
const engine = process.argv[2] || 'chromium';
const form = process.argv[3] || 'desktop';
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });

async function findPost(title) {
  for (let page = 1; page <= 5; page++) {
    const j = await (await fetch(`${API}/community?sort=recent&page=${page}`)).json();
    const hit = (j.posts || []).find((p) => p.title === title);
    if (hit) return hit;
    if (!j.hasMore) break;
  }
  throw new Error(`글 없음: ${title}`);
}
async function login(email) {
  const r = await fetch(`${API}/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
  const j = await r.json();
  return session({ ...j.user });
}

(async () => {
  const browser = await launch(engine);
  const errors = [];
  const checks = [];
  const ok = (cond, msg) => { checks.push(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) errors.push(`실패: ${msg}`); };
  const mk = async (storageState) => {
    const opts = form === 'mobile' ? { ...devices['iPhone 13'], storageState } : { viewport: { width: 1280, height: 900 }, storageState };
    if (engine === 'chromium' && form === 'mobile') delete opts.defaultBrowserType;
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_ABORTED/.test(m.text())) errors.push(`console: ${m.text().slice(0, 200)}`); });
    return { ctx, page };
  };
  const shot = (page, name, full = false) => page.screenshot({ path: path.join(OUT, `${engine}-${form}-${name}.png`), fullPage: full });
  const go = async (page, url) => {
    await page.goto(BASE + url, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(600);
    const sx = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (sx > 0) errors.push(`${url}: 가로로 ${sx}px 밀림`);
  };

  const water = await findPost('물 번짐을 붙잡는 세 번의 겹칠');
  const walk5 = await findPost('다섯 번째 산책 — 비 오는 날의 조각');
  const photo = await findPost('작품 사진, 휴대폰 하나로 제대로 찍는 법');

  // ── 비회원 ──
  {
    const { ctx, page } = await mk(undefined);
    await go(page, '/community?tab=worklog');
    ok(await page.locator('[data-series-tag]').count() > 0, '목록 카드에 시리즈 이름');
    await shot(page, '01-list');
    await go(page, `/community/${water.id}`);
    const line = page.locator('[data-series-line]');
    ok(/물의 기억/.test(await line.innerText()) && /2 \/ 3/.test(await line.innerText()), '글 위 시리즈 줄 "물의 기억 2 / 3"');
    await shot(page, '02-post-top');
    await line.click();
    await page.waitForTimeout(400);
    ok(await page.locator('[data-series-toc] [aria-current="page"]').count() === 1, '목차 창 — 지금 편 표시');
    await shot(page, '03-toc');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    ok(await page.locator('[data-series-toc]').count() === 0, '목차 창 Esc 로 닫힘');
    const box = page.locator('[data-series-box]');
    await box.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 120));
    await page.waitForTimeout(400);
    await shot(page, '04-post-box');
    ok(await box.locator('[data-series-next]').count() === 1 && await box.locator('[data-series-prev]').count() === 1, '본문 끝 상자 — 이전·다음 편');
    ok(await page.locator('[data-series-button]').count() === 0, '비회원에게 [시리즈] 단추 없음');
    await box.locator('[data-series-next]').click();
    await page.waitForURL(/\/community\/\d+$/);
    await page.waitForTimeout(800);
    ok(/3 \/ 3/.test(await page.locator('[data-series-line]').innerText()), '다음 편으로 이동 → 3 / 3');

    // 긴 시리즈 — 목차가 접힌다
    await go(page, `/community/${walk5.id}`);
    const box2 = page.locator('[data-series-box]');
    await box2.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const rows = await box2.locator('ol > li').count();
    ok(rows === 5, `긴 시리즈 목차 접힘(9편 중 ${rows}줄)`);
    await shot(page, '05-long-box');
    await box2.getByRole('button', { name: /목차 전체/ }).click();
    ok(await box2.locator('ol > li').count() === 9, '[목차 전체] → 9줄');

    // 시리즈 페이지
    await go(page, `/community/series/${water.series.id}`);
    await shot(page, '06-series-page', true);
    ok(await page.locator('[data-series-manage-open]').count() === 0, '비회원에게 [시리즈 관리] 없음');
    await page.getByRole('radio', { name: '최신부터' }).click();
    await page.waitForTimeout(200);
    const firstNo = await page.locator('section[aria-label="목차"] ol > li').first().locator('span').first().innerText();
    ok(firstNo.trim() === '03', `최신부터 → 첫 줄 번호 03 (${firstNo.trim()})`);
    const r404 = await fetch(`${API}/community/series/3`);
    ok(r404.status === 404, '빈 시리즈는 남에게 404');
    await ctx.close();
  }

  // ── 한지우(글쓴이) ──
  const han = await login('han@community-demo.example.com');
  await api('PATCH', `/community/${photo.id}/series`, han.token, { seriesId: null });   // 앞 실행이 중간에 멈췄으면
  {
    const { ctx, page } = await mk(han.storage);
    // 글 화면 [시리즈] → '사진 찍기 연습'에 넣기 → 시리즈 줄 1 / 1
    await go(page, `/community/${photo.id}`);
    ok(await page.locator('[data-series-line]').count() === 0, '시리즈 밖 글엔 시리즈 줄 없음');
    await page.locator('[data-series-button]').click();
    await page.waitForTimeout(500);
    await shot(page, '07-post-series-dialog');
    await page.locator('[data-series-dialog]').getByText('사진 찍기 연습').click();
    await page.locator('[data-series-dialog]').getByRole('button', { name: '저장' }).click();
    await page.waitForTimeout(1200);
    ok(/사진 찍기 연습/.test(await page.locator('[data-series-line]').innerText().catch(() => '')), '[시리즈] 저장 → 글 위 시리즈 줄 생김');
    await shot(page, '08-post-after-add');

    // 시리즈 페이지 → 관리 → 내 글 넣기
    await go(page, `/community/series/${water.series.id}`);
    await page.locator('[data-series-manage-open]').click();
    await page.waitForTimeout(500);
    await shot(page, '09-manage');
    await page.locator('[data-series-add]').click();
    await page.waitForTimeout(800);
    await shot(page, '10-add-posts');
    const cands = await page.locator('[data-series-add-dialog] li').count();
    ok(cands > 0, `내 글 넣기 후보 ${cands}개`);
    await page.locator('[data-series-add-dialog]').getByRole('button', { name: '취소' }).click();
    await page.locator('[data-series-manage]').getByRole('button', { name: '취소' }).click();

    // 쓰던 글(시리즈 골라 둔) — 글쓰기 화면의 시리즈 칸
    const drafts = await api('GET', '/community/drafts', han.token);
    const d = drafts.body.find((x) => x.title.startsWith('종이를 바꿔'));
    await go(page, `/community/write?draft=${d.id}`);
    await page.waitForTimeout(800);
    const picker = page.locator('[data-series-picker]');
    ok(/물의 기억/.test(await picker.innerText()), `글쓰기 시리즈 칸 "${(await picker.innerText()).trim()}"`);
    await shot(page, '11-editor');
    await picker.click();
    await page.waitForTimeout(500);
    await shot(page, '12-editor-dialog');
    await page.locator('[data-series-dialog]').getByRole('button', { name: '취소' }).click();
    await ctx.close();
  }

  // 되돌리기 — 넣어 본 글을 다시 뺀다
  const undo = await api('PATCH', `/community/${photo.id}/series`, han.token, { seriesId: null });
  ok(undo.status === 200 && undo.body.series === null, '되돌림(작품 사진 글 → 시리즈 밖)');

  await browser.close();
  console.log(checks.join('\n'));
  if (errors.length) { console.log('\n문제:'); errors.forEach((e) => console.log('  ' + e)); process.exitCode = 1; }
  else console.log(`\n${engine} ${form} — 문제 없음`);
})().catch((e) => { console.error(e); process.exit(1); });
