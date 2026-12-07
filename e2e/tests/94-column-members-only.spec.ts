import { test, expect, request as pwRequest, type Browser } from '@playwright/test';
import { openAs, tokenFor, authHeader } from '../lib/helpers';

/**
 * 칼럼 '회원만 읽기' (2026-12-07, 규칙 95) — 비회원은 [칼럼] 탭 글의 앞부분만 보고, 이어서 읽으려면 가입·로그인. 관리자 [개발자 도구] 스위치로 켜고 끈다.
 *  A 관리자가 스위치를 켜면 → 비회원은 앞부분 + 벽(숨긴 글은 페이지 어디에도 없다 · 댓글 칸 없음 · 수는 보임) → [로그인] → 이 글의 끊긴 자리로 · 전문 · 댓글
 *  B 벽이 없는 글 — 다른 탭 · 덩어리 하나짜리 칼럼 · 스위치를 끄면 칼럼도 전부
 * 기본 화면은 휴대폰 크기(375px). 만든 탭·글은 끝에 지우고 스위치는 끈다.
 */
const API = 'http://localhost:4000/api';
const ADMIN = () => authHeader(tokenFor('admin'));
const ART = () => authHeader(tokenFor('artist'));
const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const LONG = [
  p('첫 문단 — 누구나 읽는다.'), p('둘째 문단 — 누구나 읽는다.'), p('셋째 문단 — 누구나 읽는다.'),
  { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '회원만 읽는 소제목' }] },
  p('넷째 문단 — 회원만 읽는다.'), p('다섯째 문단 — 회원만 읽는다.'), p('여섯째 문단 — 회원만 읽는다.'), p('일곱째 문단 — 회원만 읽는다.'), p('여덟째 문단 — 끝.'),
];

const made: { tab: number | null; posts: number[] } = { tab: null, posts: [] };
let columnTab = 0;
let freeTab = 0;

async function setSwitch(on: boolean) {
  const c = await pwRequest.newContext();
  const r = await c.put(`${API}/admin/dev-settings`, { headers: ADMIN(), data: { columnMembersOnly: on } });
  expect(r.status()).toBe(200);
  await c.dispose();
}
async function write(title: string, content: unknown[], categoryId: number): Promise<number> {
  const c = await pwRequest.newContext();
  const r = await c.post(`${API}/community`, { headers: ART(), data: { title, doc: { type: 'doc', content }, categoryId } });
  expect(r.status()).toBe(201);
  const id = (await r.json()).id as number;
  made.posts.push(id);
  await c.dispose();
  return id;
}
async function guest(browser: Browser) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { ctx, page, errors };
}
const blocks = (page: import('@playwright/test').Page) => page.locator('[data-post-body] .post-body > *');

test.beforeAll(async () => {
  const c = await pwRequest.newContext();
  const tabs = (await (await c.get(`${API}/community/categories`, { headers: ADMIN() })).json()) as { id: number; name: string; isDefault?: boolean }[];
  const existing = tabs.find((t) => t.name === '칼럼');
  if (existing) columnTab = existing.id;
  else {
    const r = await c.post(`${API}/community/categories`, { headers: ADMIN(), data: { name: '칼럼', writePolicy: 'all', layout: 'card', allowAnonymous: false } });
    expect(r.status()).toBe(201);
    columnTab = (await r.json()).id;
    made.tab = columnTab;
  }
  freeTab = (tabs.find((t) => t.isDefault) ?? tabs.find((t) => t.name !== '칼럼'))!.id;
  await c.dispose();
});

test.afterAll(async () => {
  await setSwitch(false);
  const c = await pwRequest.newContext();
  for (const id of made.posts) await c.delete(`${API}/community/${id}`, { headers: ADMIN() });
  if (made.tab) await c.delete(`${API}/community/categories/${made.tab}`, { headers: ADMIN() });
  await c.dispose();
});

test('A ★ 관리자가 켜면 → 비회원은 앞부분과 벽 → [로그인] → 이 글의 끊긴 자리로', async ({ browser }) => {
  test.setTimeout(120_000);
  const id = await write('칼럼 — 회원만 읽기 확인', LONG, columnTab);
  const c = await pwRequest.newContext();
  expect((await c.post(`${API}/community/${id}/comments`, { headers: authHeader(tokenFor('artist2')), data: { body: '회원에게만 보이는 댓글' } })).status()).toBe(201);
  await c.dispose();
  await setSwitch(false);

  // 관리자 [개발자 도구] — 스위치를 눌러 켠다
  const admin = await openAs(browser, 'admin');
  await admin.page.goto('/mypage?tab=dev-tools');
  const card = admin.page.locator('[data-dev-column]');
  const sw = card.getByRole('switch', { name: '칼럼 회원만 읽기' });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect(card).toContainText('현재 비활성화됨 (기본값)');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await expect(card).toContainText('현재 활성화됨 — [칼럼] 탭에 적용 중');
  await admin.ctx.close();

  // 비회원 — 앞부분(덩어리 3: 문단 셋)·흐림·벽 · 숨긴 글과 댓글은 페이지에 없다 · 댓글 수는 보인다
  const g = await guest(browser);
  await g.page.goto(`/community/${id}`);
  const wall = g.page.locator('[data-members-wall]');
  await expect(wall).toBeVisible();
  await expect(wall.getByRole('heading', { name: '가입하고 이어서 읽기' })).toBeVisible();
  await expect(wall.getByRole('button', { name: '카카오로 시작하기' })).toBeVisible();
  await expect(wall.getByRole('link', { name: '이메일로 가입' })).toBeVisible();
  await expect(blocks(g.page)).toHaveCount(3);
  await expect(g.page.locator('[data-preview-fade]')).toBeVisible();
  await expect(g.page.locator('#comments')).toHaveCount(0);
  await expect(g.page.getByText('댓글 1')).toBeVisible();
  const html = await g.page.content();
  expect(html).not.toContain('회원만 읽는 소제목');
  expect(html).not.toContain('회원에게만 보이는 댓글');

  // [로그인] → 돌아올 곳(이어 읽을 자리) → 로그인 → 이 글로, 끊긴 자리(넷째 덩어리 = 소제목)가 화면 위쪽 · 주소에서 ?from 을 뗀다
  await wall.getByRole('link', { name: '로그인' }).click();
  await expect(g.page).toHaveURL(/\/login$/);
  expect(await g.page.evaluate(() => sessionStorage.getItem('post_login_redirect'))).toBe(`/community/${id}?from=3`);
  await g.page.getByRole('button', { name: /^Artist 2/ }).first().click();
  await expect(g.page).toHaveURL(new RegExp(`/community/${id}$`), { timeout: 15000 });
  await expect(g.page.locator('[data-members-wall]')).toHaveCount(0);
  await expect(blocks(g.page)).toHaveCount(LONG.length);
  await expect(g.page.getByText('회원에게만 보이는 댓글')).toBeVisible();
  await expect.poll(() => blocks(g.page).nth(3).evaluate((el) => Math.round(el.getBoundingClientRect().top)), { timeout: 5000 })
    .toBeLessThan(260);
  const top = await blocks(g.page).nth(3).evaluate((el) => el.getBoundingClientRect().top);
  expect(top).toBeGreaterThan(40);   // 상단바 아래
  expect(g.errors).toEqual([]);
  await g.ctx.close();
});

test('B ★ 벽이 없는 글 — 다른 탭 · 덩어리 하나짜리 칼럼 · 스위치를 끄면 전부', async ({ browser }) => {
  test.setTimeout(90_000);
  await setSwitch(true);
  const longCol = await write('칼럼 — 끄면 전부', LONG, columnTab);
  const short = await write('칼럼 — 한 문단', [p('한 문단짜리 칼럼입니다.')], columnTab);
  const free = await write('자유 — 긴 글', LONG, freeTab);

  const g = await guest(browser);
  await g.page.goto(`/community/${free}`);
  await expect(blocks(g.page)).toHaveCount(LONG.length);
  await expect(g.page.locator('[data-members-wall]')).toHaveCount(0);
  await expect(g.page.locator('#comments')).toBeVisible();

  await g.page.goto(`/community/${short}`);
  await expect(blocks(g.page)).toHaveCount(1);
  await expect(g.page.locator('[data-members-wall]')).toHaveCount(0);

  await g.page.goto(`/community/${longCol}`);
  await expect(g.page.locator('[data-members-wall]')).toBeVisible();

  // 관리자 화면에서 끈다 → 비회원도 전부
  const admin = await openAs(browser, 'admin');
  await admin.page.goto('/mypage?tab=dev-tools');
  const sw = admin.page.locator('[data-dev-column]').getByRole('switch', { name: '칼럼 회원만 읽기' });
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await admin.ctx.close();

  await g.page.reload();
  await expect(blocks(g.page)).toHaveCount(LONG.length);
  await expect(g.page.locator('[data-members-wall]')).toHaveCount(0);
  expect(g.errors).toEqual([]);
  await g.ctx.close();
});
