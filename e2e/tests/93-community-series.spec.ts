import { test, expect, request as pwRequest, type Page } from '@playwright/test';
import { openAs, tokenFor, authHeader } from '../lib/helpers';

/**
 * 커뮤니티 시리즈 (2026-12-07, 규칙 94) — 글쓴이가 자기 글을 묶는다. 눌러서 무슨 일이 나는가.
 *  A 글쓰기에서: [시리즈] → 새 시리즈 만들기 → 올리면 글 위 '이름 1 / 1' → 둘째 글을 같은 시리즈로('이 글이 2편') → 앞뒤 편 · 목록 카드의 '이름 · 2편'
 *  B 나중에 넣고 빼기: 시리즈 없이 올린 글 → 글 화면 [시리즈]로 넣기 → 시리즈 페이지 [시리즈 관리]에서 순서 바꾸기·빼기 → [내 글 넣기]
 *  C 남·비회원: [시리즈] 단추·[시리즈 관리] 없음 · 글쓰기에서 익명을 켜면 시리즈가 비워진다
 *  D 시리즈 지우기 — 글은 남는다
 * 기본 화면은 휴대폰 크기(375px).
 */
const API = 'http://localhost:4000/api';
const ART = () => authHeader(tokenFor('artist'));
const editorBody = (page: Page) => page.locator('[data-post-editor] .ProseMirror');
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

async function api() { return pwRequest.newContext(); }
async function postViaApi(title: string, extra: Record<string, unknown> = {}): Promise<number> {
  const c = await api();
  const r = await c.post(`${API}/community`, { headers: ART(), data: { title, doc: doc(`${title} 본문입니다.`), ...extra } });
  expect(r.status()).toBe(201);
  const id = (await r.json()).id as number;
  await c.dispose();
  return id;
}
async function seriesViaApi(title: string): Promise<number> {
  const c = await api();
  const r = await c.post(`${API}/community/series`, { headers: ART(), data: { title } });
  expect(r.status()).toBe(201);
  const id = (await r.json()).id as number;
  await c.dispose();
  return id;
}
async function dropDrafts() {
  const c = await api();
  const list = await (await c.get(`${API}/community/drafts`, { headers: ART() })).json();
  for (const d of list as { id: number }[]) await c.delete(`${API}/community/drafts/${d.id}`, { headers: ART() });
  await c.dispose();
}
async function writeAndPublish(page: Page, title: string, body: string, pickSeries: (dlg: ReturnType<Page['locator']>) => Promise<void>) {
  await page.goto('/community/write');
  await editorBody(page).waitFor({ timeout: 20000 });
  await page.locator('#post-title').fill(title);
  await editorBody(page).click();
  await page.keyboard.type(body);
  await page.locator('[data-series-picker]').click();
  const dlg = page.locator('[data-series-dialog]');
  await expect(dlg).toBeVisible();
  await pickSeries(dlg);
  await dlg.getByRole('button', { name: '확인' }).click();
  await expect(dlg).toHaveCount(0);
  await page.getByRole('button', { name: '등록', exact: true }).click();
  await page.waitForURL(/\/community\/\d+$/, { timeout: 20000 });
  return Number(page.url().match(/\/community\/(\d+)$/)![1]);
}

test.describe('A 글쓰기에서 시리즈', () => {
  test('★ 새 시리즈를 만들어 올리고 → 둘째 글을 같은 시리즈로 → 앞뒤 편 · 목록 카드', async ({ browser }) => {
    test.setTimeout(150_000);
    await dropDrafts();
    const name = `연작 노트 ${Date.now() % 100000}`;
    const { page, ctx } = await openAs(browser, 'artist');

    // 1) 첫 글 — 창에서 새 시리즈를 만들면 바로 골라진다
    const first = await writeAndPublish(page, `${name} 첫 편`, '연작을 시작한다.', async (dlg) => {
      await dlg.getByPlaceholder('새 시리즈 이름').fill(name);
      await dlg.getByRole('button', { name: '만들기' }).click();
      await expect(dlg.getByRole('radio', { name: new RegExp(name) })).toBeChecked();
      await expect(dlg.getByText('0편 · 이 글이 1편')).toBeVisible();
    });
    await expect(page.locator('[data-series-line]')).toContainText(name);
    await expect(page.locator('[data-series-line]')).toContainText('1 / 1');

    // 2) 둘째 글 — 같은 시리즈를 고르면 '이 글이 2편'
    const second = await writeAndPublish(page, `${name} 둘째 편`, '이어서 쓴다.', async (dlg) => {
      await dlg.getByRole('radio', { name: new RegExp(name) }).check();
      await expect(dlg.getByText('1편 · 이 글이 2편')).toBeVisible();
    });
    await expect(page.locator('[data-series-line]')).toContainText('2 / 2');
    const box = page.locator('[data-series-box]');
    await expect(box.locator('[aria-current="page"]')).toContainText(`${name} 둘째 편`);
    await expect(box.locator('[data-series-next]')).toHaveCount(0);
    await box.locator('[data-series-prev]').click();
    await page.waitForURL(new RegExp(`/community/${first}$`));
    await expect(page.locator('[data-series-line]')).toContainText('1 / 2');
    await expect(page.locator('[data-series-box] [data-series-next]')).toContainText(`${name} 둘째 편`);

    // 3) 목차 창 → 시리즈 보기
    await page.locator('[data-series-line]').click();
    await page.locator('[data-series-toc]').getByRole('link', { name: '시리즈 보기' }).click();
    await page.waitForURL(/\/community\/series\/\d+$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await expect(page.getByText('시리즈 · 2편')).toBeVisible();

    // 4) 목록 카드 — '이름 · 2편'
    await page.goto('/community');
    const card = page.locator(`a[href="/community/${second}"]`).first();
    await expect(card.locator('[data-series-tag]')).toContainText(`${name} · 2편`);
    await ctx.close();
  });
});

test.describe('B 나중에 넣고 빼기', () => {
  test('★ 글 화면 [시리즈]로 넣기 → 관리에서 순서 바꾸기·빼기 → [내 글 넣기]', async ({ browser }) => {
    test.setTimeout(150_000);
    const tag = Date.now() % 100000;
    const sid = await seriesViaApi(`묶음 ${tag}`);
    const p1 = await postViaApi(`묶음 글 하나 ${tag}`, { seriesId: sid });
    const p2 = await postViaApi(`묶음 글 둘 ${tag}`, { seriesId: sid });
    const loose = await postViaApi(`따로 쓴 글 ${tag}`);
    const late = await postViaApi(`나중에 넣을 글 ${tag}`);
    const { page, ctx } = await openAs(browser, 'artist');

    // 1) 시리즈 없이 올린 글 — 글 화면 [시리즈] → 고르고 저장 → 3편
    await page.goto(`/community/${loose}`);
    await expect(page.locator('[data-series-line]')).toHaveCount(0);
    await page.locator('[data-series-button]').click();
    const dlg = page.locator('[data-series-dialog]');
    await dlg.getByRole('radio', { name: new RegExp(`묶음 ${tag}`) }).check();
    await expect(dlg.getByText('2편 · 이 글이 3편')).toBeVisible();
    await dlg.getByRole('button', { name: '저장' }).click();
    await expect(page.locator('[data-series-line]')).toContainText('3 / 3');

    // 2) 시리즈 페이지 → [시리즈 관리] → 3편을 맨 위로 · 1편 빼기 → 저장
    await page.goto(`/community/series/${sid}`);
    await page.locator('[data-series-manage-open]').click();
    const m = page.locator('[data-series-manage]');
    await m.getByRole('button', { name: `따로 쓴 글 ${tag} 위로` }).click();
    await m.getByRole('button', { name: `따로 쓴 글 ${tag} 위로` }).click();
    await m.locator('li', { hasText: `묶음 글 하나 ${tag}` }).getByRole('button', { name: '빼기' }).click();
    await expect(m.getByText('1편을 뺄게요')).toBeVisible();
    await m.getByRole('button', { name: '저장', exact: true }).click();
    await expect(m).toHaveCount(0);
    const toc = page.locator('section[aria-label="목차"] ol > li');
    await expect(toc).toHaveCount(2);
    await expect(toc.nth(0)).toContainText(`따로 쓴 글 ${tag}`);
    await expect(toc.nth(1)).toContainText(`묶음 글 둘 ${tag}`);
    // 뺀 글은 시리즈 줄이 사라진다
    await page.goto(`/community/${p1}`);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('[data-series-line]')).toHaveCount(0);

    // 3) [내 글 넣기] — 고른 것을 맨 끝에
    await page.goto(`/community/series/${sid}`);
    await page.locator('[data-series-manage-open]').click();
    await page.locator('[data-series-add]').click();
    const add = page.locator('[data-series-add-dialog]');
    await add.getByPlaceholder('내 글 찾기').fill(`나중에 넣을 글 ${tag}`);
    await add.getByRole('checkbox').first().check();
    await expect(add.getByText('1개 선택')).toBeVisible();
    await add.getByRole('button', { name: '넣기' }).click();
    await expect(add).toHaveCount(0);
    await page.locator('[data-series-manage]').getByRole('button', { name: '취소' }).click();
    await expect(toc).toHaveCount(3);
    await expect(toc.nth(2)).toContainText(`나중에 넣을 글 ${tag}`);
    await page.goto(`/community/${late}`);
    await expect(page.locator('[data-series-line]')).toContainText('3 / 3');
    expect(p2).toBeGreaterThan(0);
    await ctx.close();
  });
});

test.describe('C 남·비회원 · 익명', () => {
  test('★ 남·비회원에겐 [시리즈]·[시리즈 관리]가 없다 · 익명을 켜면 시리즈가 비워진다', async ({ browser }) => {
    test.setTimeout(120_000);
    const tag = Date.now() % 100000;
    const sid = await seriesViaApi(`남이 보는 묶음 ${tag}`);
    const p = await postViaApi(`남이 보는 글 ${tag}`, { seriesId: sid });

    const other = await openAs(browser, 'artist2');
    await other.page.goto(`/community/${p}`);
    await expect(other.page.locator('[data-series-line]')).toContainText('1 / 1');
    await expect(other.page.locator('[data-series-button]')).toHaveCount(0);
    await other.page.goto(`/community/series/${sid}`);
    await expect(other.page.getByRole('heading', { level: 1 })).toHaveText(`남이 보는 묶음 ${tag}`);
    await expect(other.page.locator('[data-series-manage-open]')).toHaveCount(0);
    await other.ctx.close();

    const guest = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const gp = await guest.newPage();
    await gp.goto(`/community/${p}`);
    await expect(gp.locator('[data-series-line]')).toContainText('1 / 1');
    await expect(gp.locator('[data-series-button]')).toHaveCount(0);
    await guest.close();

    // 익명 — 자유게시판(익명 허용)에서 시리즈를 골라 둔 뒤 익명을 켜면 비워진다
    await dropDrafts();
    const { page, ctx } = await openAs(browser, 'artist');
    await page.goto('/community/write');
    await editorBody(page).waitFor({ timeout: 20000 });
    await page.locator('[data-series-picker]').click();
    const dlg = page.locator('[data-series-dialog]');
    await dlg.getByRole('radio', { name: new RegExp(`남이 보는 묶음 ${tag}`) }).check();
    await dlg.getByRole('button', { name: '확인' }).click();
    await expect(page.locator('[data-series-picker]')).toContainText(`남이 보는 묶음 ${tag}`);
    await page.getByRole('checkbox', { name: '익명으로 쓰기' }).check();
    await expect(page.locator('[data-series-picker]')).not.toContainText(`남이 보는 묶음 ${tag}`);
    await page.locator('[data-series-picker]').click();
    await expect(page.locator('[data-series-dialog]')).toHaveCount(0);   // 익명이면 창이 안 열린다
    await ctx.close();
    await dropDrafts();
  });
});

test.describe('D 시리즈 지우기', () => {
  test('★ 지우면 글은 남고 시리즈에서만 빠진다', async ({ browser }) => {
    test.setTimeout(90_000);
    const tag = Date.now() % 100000;
    const sid = await seriesViaApi(`지울 묶음 ${tag}`);
    const p = await postViaApi(`남을 글 ${tag}`, { seriesId: sid });
    const { page, ctx } = await openAs(browser, 'artist');
    await page.goto(`/community/series/${sid}`);
    await page.locator('[data-series-manage-open]').click();
    await page.locator('[data-series-manage]').getByRole('button', { name: '시리즈 지우기' }).click();
    await page.getByRole('button', { name: '지우기', exact: true }).click();
    await page.waitForURL(/\/community$/);
    await page.goto(`/community/${p}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`남을 글 ${tag}`);
    await expect(page.locator('[data-series-line]')).toHaveCount(0);
    const c = await api();
    expect((await c.get(`${API}/community/series/${sid}`)).status()).toBe(404);
    await c.dispose();
    await ctx.close();
  });
});
