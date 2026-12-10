/**
 * 홈 칼럼 칸(2026-12-10, 규칙 96) 눈으로 보기 + 수치 — PC [ArtStory 반 | 칼럼 반] 한 줄 · 휴대폰 홈 탭 [칼럼].
 *   node scratchpad/home-column-mock/look.js [chromium|webkit]
 * 결과: scratchpad/home-column-mock/out/<engine>-<name>.png
 * ⚠️ 로컬 데모 DB 전용(칼럼 글은 `backend/scripts/seed-column-demo.ts`). 로그인은 시드 작가(개발자 로그인 — 사이드바가 줄 폭을 224px 줄인다).
 *    글이 적을 때·사진 없는 대표 글·공백 없는 긴 제목·소식 0개는 응답을 가로채 넣어 본다(DB 는 건드리지 않는다).
 *    소식 줄도 가로채 넣는다(8개 — 데모 DB 에는 최근 30일 공개 소식이 없을 때가 많다: 그러면 [소식 올리기] 칸 하나뿐이라 카드 세 장을 잴 수 없다).
 */
const { BASE, API, session, launch, devices, path, fs } = require('../community-editor/lib');
const engine = process.argv[2] || 'chromium';
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const SPLIT_AT = 896; // @4xl = 56rem

async function devSession(email) {
  const r = await fetch(`${API}/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
  const j = await r.json();
  if (!j.user) throw new Error('개발자 로그인 실패 — ENABLE_DEV_LOGIN=true 로 띄웠나');
  return session({ ...j.user });
}

(async () => {
  const real = await (await fetch(`${API}/community/column?limit=3`)).json();
  if (!real.tab || real.posts.length < 3) throw new Error('칼럼 글 3편이 없다 — seed-column-demo.ts 를 먼저');
  const artist = await devSession('artist1@artlink.com');
  const img = real.posts.find((p) => p.cover)?.cover ?? null;
  const BG = ['slate', 'earth', 'forest', 'plum', 'ink', 'ochre'];
  const FAKE_STORIES = {
    nextCursor: null,
    stories: Array.from({ length: 8 }, (_, i) => ({
      id: 900000 + i, caption: `확인용 소식 ${i + 1}`, images: i % 2 === 0 && img ? [img] : [], overlays: [], bg: i % 2 === 0 && img ? null : BG[i % 6],
      visibility: 'PUBLIC', createdAt: new Date(Date.now() - i * 3600e3).toISOString(),
      author: { id: 800000 + i, name: `확인 작가 ${i + 1}`, avatar: null, role: 'ARTIST', homepage: null }, mine: false, likeCount: 0, commentCount: 0, liked: false,
    })),
  };
  const browser = await launch(engine);
  const errors = [];
  const checks = [];
  const ok = (cond, msg) => { checks.push(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) errors.push(`실패: ${msg}`); };
  const mk = async (opts, { column, stories = FAKE_STORIES } = {}) => {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_ABORTED|kakao|Failed to load resource/i.test(m.text())) errors.push(`console: ${m.text().slice(0, 200)}`); });
    if (column) await page.route((u) => u.pathname === '/api/community/column', (r) => r.fulfill({ json: column }));
    if (stories) await page.route((u) => u.pathname === '/api/stories/public' && u.searchParams.get('rail') === '1', (r) => r.fulfill({ json: stories }));
    return { ctx, page };
  };
  const shot = (page, name, locator) => (locator ?? page).screenshot({ path: path.join(OUT, `${engine}-${name}.png`) });

  const measurePc = (page) => page.evaluate(() => {
    const r = (q) => { const e = document.querySelector(q); return e ? e.getBoundingClientRect().toJSON() : null; };
    const row = r('[data-testid="home-story-column"]');
    const story = r('[data-testid="home-artstory"]');
    const col = r('[data-testid="home-column"]');
    const next = [...document.querySelectorAll('[data-testid="home-artstory"] button[aria-label="다음 소식 보기"]')].map((b) => b.getBoundingClientRect().toJSON()).find((b) => b.width > 0) ?? null;
    const rail = document.querySelector('[data-testid="home-artstory"] .story-rail');
    const cards = rail ? [...rail.children].slice(0, 3).map((c) => { const b = c.getBoundingClientRect(); const rr = rail.getBoundingClientRect(); return b.left >= rr.left - 1 && b.right <= rr.right + 1; }) : [];
    const cardW = rail?.children[0]?.getBoundingClientRect().width ?? 0;
    const lead = document.querySelector('[data-testid="home-column"] [data-column-lead]');
    const leadOver = lead ? [...lead.querySelectorAll('*')].some((e) => e.getBoundingClientRect().right > lead.getBoundingClientRect().right + 1) : false;
    return { row, story, col, next, cards, cardW, leadOver, over: document.documentElement.scrollWidth - window.innerWidth };
  });

  // ── PC: 폭 × 비회원/로그인 ──
  for (const w of [1440, 1280, 1024, 900, 768]) {
    for (const who of ['guest', 'artist']) {
      const { ctx, page } = await mk({ viewport: { width: w, height: 1000 }, storageState: who === 'artist' ? artist.storage : undefined });
      await page.goto(BASE + '/');
      await page.locator('[data-testid="home-column"] [data-column-lead]').waitFor({ timeout: 20000 });
      await page.locator('[data-testid="home-artstory"] [data-story-card]').first().waitFor({ timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(400);
      const m = await measurePc(page);
      const split = m.row.width >= SPLIT_AT;
      const tag = `PC ${w} ${who} — 줄 ${Math.round(m.row.width)}px`;
      if (split) {
        ok(Math.abs(m.story.top - m.col.top) <= 2 && m.col.left >= m.story.right - 0.5, `${tag}: 좌우 한 줄`);
        ok(Math.abs(m.story.width - m.col.width) <= 2, `${tag}: 반반 (${Math.round(m.story.width)} / ${Math.round(m.col.width)})`);
        ok(m.cards.length >= 3 && m.cards.every(Boolean), `${tag}: 반쪽 소식 줄에 카드 세 장이 다 (${Math.round(m.cardW)}px)`);
        if (m.next) ok(m.next.right <= m.col.left + 0.5, `${tag}: 오른쪽 화살표가 칼럼 칸을 덮지 않는다 (${Math.round(m.next.right)} ≤ ${Math.round(m.col.left)})`);
        // 화살표 한 번에 보이던 세 장을 넘긴다 — 넷째 카드가 맨 앞(반올림으로 두 장만 넘어가지 않는다)
        const nextBtn = page.locator('[data-testid="home-artstory"] button[aria-label="다음 소식 보기"]');
        if (await nextBtn.isVisible()) {
          await page.locator('[data-testid="home-artstory"]').hover();
          await nextBtn.click();
          await page.waitForTimeout(900);
          const first = await page.evaluate(() => {
            const rail = document.querySelector('[data-testid="home-artstory"] .story-rail');
            const rr = rail.getBoundingClientRect();
            return [...rail.children].findIndex((c) => c.getBoundingClientRect().left >= rr.left - 1);
          });
          ok(first === 3, `${tag}: 화살표 한 번에 세 장 (맨 앞 칸 ${first})`);
          await page.evaluate(() => document.querySelector('[data-testid="home-artstory"] .story-rail').scrollTo({ left: 0, behavior: 'instant' }));
        }
      } else {
        ok(m.col.top >= m.story.bottom - 0.5, `${tag}: 위아래로 쌓인다`);
        ok(Math.abs(m.story.width - m.col.width) <= 1, `${tag}: 둘 다 한 줄 전체`);
      }
      ok(m.over <= 0, `${tag}: 가로로 안 밀린다 (${m.over})`);
      ok(!m.leadOver, `${tag}: 대표 글이 칸을 안 넘는다`);
      await page.locator('[data-testid="home-story-column"]').scrollIntoViewIfNeeded();
      await shot(page, `pc-${w}-${who}`, page.locator('[data-testid="home-story-column"]'));
      await ctx.close();
    }
  }

  // ── PC: 가로채 넣어 보는 경우(1280 비회원) ──
  const [a, b, c] = real.posts;
  const LONG = '공백없이이어쓴아주긴칼럼제목이한줄을넘어서어디까지가는지보려는제목입니다공백없이이어쓴아주긴칼럼제목이한줄';
  const variants = {
    one: { tab: real.tab, posts: [a] },
    two: { tab: real.tab, posts: [a, b] },
    'no-cover': { tab: real.tab, posts: [{ ...c }, a, b] },
    'long-title': { tab: real.tab, posts: [{ ...a, title: LONG, excerpt: LONG + LONG }, { ...b, title: LONG }, c] },
    empty: { tab: null, posts: [] },
  };
  for (const [name, column] of Object.entries(variants)) {
    for (const form of ['pc', 'phone']) {
      const opts = form === 'pc' ? { viewport: { width: 1280, height: 1000 } } : { ...(engine === 'webkit' ? devices['iPhone 13'] : devices['Pixel 7']) };
      if (engine === 'chromium') delete opts.defaultBrowserType;
      const { ctx, page } = await mk(opts, { column });
      await page.goto(BASE + '/');
      if (form === 'pc') {
        await page.locator('[data-testid="home-artstory"]').waitFor({ timeout: 20000 });
        await page.waitForTimeout(600);
        const m = await measurePc(page);
        if (name === 'empty') {
          ok(!m.col && Math.abs(m.row.width - m.story.width) <= 1, `PC 가로채기 ${name}: 칼럼 칸 없음 · 소식 줄이 한 줄 전체`);
        } else {
          ok(!!m.col && Math.abs(m.story.top - m.col.top) <= 2, `PC 가로채기 ${name}: 좌우 한 줄`);
          ok(m.over <= 0 && !m.leadOver, `PC 가로채기 ${name}: 넘침 없음`);
          const rows = await page.locator('[data-testid="home-column"] li').count();
          ok(rows === column.posts.length - 1, `PC 가로채기 ${name}: 아래 줄 ${rows}개`);
          const img = await page.locator('[data-testid="home-column"] [data-column-lead] img').count();
          ok(img === (column.posts[0].cover ? 1 : 0), `PC 가로채기 ${name}: 대표 글 사진 ${img}장(사진 없는 글은 글만)`);
        }
        await shot(page, `pc-1280-${name}`, page.locator('[data-testid="home-story-column"]'));
      } else {
        const tabs = page.getByRole('tablist', { name: '홈' }).getByRole('tab');
        await tabs.first().waitFor({ timeout: 20000 });
        await page.waitForTimeout(600);
        const labels = await tabs.allTextContents();
        if (name === 'empty') {
          ok(labels.join(',') === 'ArtWorks,ArtStory,인기글', `휴대폰 가로채기 ${name}: 탭 셋 (${labels.join(',')})`);
        } else {
          ok(labels.join(',') === 'ArtWorks,ArtStory,인기글,칼럼', `휴대폰 가로채기 ${name}: 탭 넷 (${labels.join(',')})`);
          await page.getByRole('tab', { name: '칼럼' }).click();
          const pnl = page.getByTestId('home-panel-column');
          await pnl.locator('[data-column-lead]').waitFor();
          const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          ok(over <= 0, `휴대폰 가로채기 ${name}: 가로로 안 밀린다 (${over})`);
          await shot(page, `phone-${name}`);
        }
      }
      await ctx.close();
    }
  }

  // ── PC: 소식 0개(1280 비회원) — 반쪽 줄에 [소식 올리기] 칸만 ──
  {
    const { ctx, page } = await mk({ viewport: { width: 1280, height: 1000 } }, { stories: { stories: [], nextCursor: null } });
    await page.goto(BASE + '/');
    await page.locator('[data-testid="home-column"] [data-column-lead]').waitFor({ timeout: 20000 });
    await page.waitForTimeout(500);
    const m = await measurePc(page);
    ok(m.over <= 0 && m.story && Math.abs(m.story.top - m.col.top) <= 2, 'PC 소식 0개: 반쪽 줄 유지·넘침 없음');
    await shot(page, 'pc-1280-no-stories', page.locator('[data-testid="home-story-column"]'));
    await ctx.close();
  }

  // ── 휴대폰: 폭 390 · 360 · 412 — 탭 넷 한 줄 · [칼럼] 칸 · 하단 탭바에 안 가린다 ──
  for (const w of [390, 360, 412]) {
    const base = engine === 'webkit' ? devices['iPhone 13'] : devices['Pixel 7'];
    const opts = { ...base, viewport: { width: w, height: 800 } };
    if (engine === 'chromium') delete opts.defaultBrowserType;
    const { ctx, page } = await mk(opts);
    await page.goto(BASE + '/');
    const tabs = page.getByRole('tablist', { name: '홈' }).getByRole('tab');
    await page.getByRole('tab', { name: '칼럼' }).waitFor({ timeout: 20000 });
    const tops = await tabs.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    const inList = await page.evaluate(() => {
      const l = document.querySelector('[role="tablist"][aria-label="홈"]').getBoundingClientRect();
      return [...document.querySelectorAll('[role="tablist"][aria-label="홈"] [role="tab"]')].every((t) => { const b = t.getBoundingClientRect(); return b.left >= l.left - 1 && b.right <= l.right + 1; });
    });
    ok(tops.length === 4 && new Set(tops).size === 1 && inList, `휴대폰 ${w}: 탭 넷이 한 줄에 다 보인다`);
    await page.getByRole('tab', { name: '칼럼' }).click();
    const pnl = page.getByTestId('home-panel-column');
    await pnl.locator('[data-column-lead]').waitFor();
    await page.waitForTimeout(300);
    await shot(page, `phone-${w}-column`);
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await page.waitForTimeout(300);
    const last = await page.evaluate(() => {
      const li = [...document.querySelectorAll('[data-testid="home-panel-column"] li')].pop();
      const bar = document.querySelector('nav[aria-label="하단 내비게이션"]');
      return { li: li?.getBoundingClientRect().bottom ?? 0, bar: bar?.getBoundingClientRect().top ?? 1e9, over: document.documentElement.scrollWidth - window.innerWidth };
    });
    ok(last.li <= last.bar + 0.5, `휴대폰 ${w}: 마지막 글이 하단 탭바에 안 가린다 (${Math.round(last.li)} ≤ ${Math.round(last.bar)})`);
    ok(last.over <= 0, `휴대폰 ${w}: 가로로 안 밀린다`);
    await ctx.close();
  }

  await browser.close();
  console.log(checks.join('\n'));
  console.log(errors.length ? `\n${errors.length}건:\n${errors.join('\n')}` : '\n문제 없음');
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
