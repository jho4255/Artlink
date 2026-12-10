import { test, expect, request as pwRequest } from '@playwright/test';
import { openAs, tokenFor } from '../lib/helpers';

/**
 * Admin 운영 콘텐츠 → 공개 화면 노출. (생성은 API: 폼이 ImageUpload라 UI 구동 까다로움 → 노출은 UI 검증)
 */
const API = 'http://localhost:4000/api';

test('히어로 슬라이드 생성 → 홈 노출', async ({ browser }) => {
  const api = await pwRequest.newContext();
  const adminTok = tokenFor('admin');
  const TITLE = 'E2E 히어로 ' + Date.now();
  await api.post(`${API}/hero-slides`, { headers: { Authorization: `Bearer ${adminTok}` }, data: { title: TITLE, description: '설명', imageUrl: '/uploads/hero.png', linkUrl: '/galleries', order: 99 } });
  await api.dispose();

  const { page, ctx } = await openAs(browser, 'artist');
  await page.goto('/');
  await expect(page.getByText(TITLE, { exact: false })).toBeVisible({ timeout: 10000 });
  await ctx.close();
});

// 혜택 생성 → 혜택 페이지 노출 테스트는 지웠다 — 혜택 기능을 2026-11-21 에 없앴다(/benefits 는 홈으로, 31 이 본다)

// 관리자 [히어로 관리] 순서(2026-12-10) — 새 슬라이드는 맨 끝 · ↑↓ 로 바꾸면 서버(목록 전체 PUT)와 홈 배너가 그 순서
test('관리자 [히어로 관리] — ↑↓ 로 순서를 바꾸면 홈 배너도 그 순서', async ({ browser }) => {
  const api = await pwRequest.newContext();
  const H = { Authorization: `Bearer ${tokenFor('admin')}` };
  const stamp = Date.now();
  const A = `순서 확인 가 ${stamp}`;
  const B = `순서 확인 나 ${stamp}`;
  const ids: number[] = [];
  for (const title of [A, B]) {
    const r = await api.post(`${API}/hero-slides`, { headers: H, data: { title, imageUrl: '/uploads/hero.png' } });
    expect(r.status(), await r.text()).toBe(201);
    ids.push((await r.json()).id);
  }
  const titles = async () => ((await (await api.get(`${API}/hero-slides`)).json()) as { title: string }[]).map((s) => s.title);
  expect((await titles()).slice(-2), '새 슬라이드가 맨 끝에 붙지 않았다').toEqual([A, B]);

  const { page, ctx } = await openAs(browser, 'admin');
  await page.goto('/mypage?tab=hero-manage');
  const rows = page.locator('[data-hero-row]');
  await expect(rows.last()).toContainText(B, { timeout: 15000 });
  await expect(page.getByRole('button', { name: `${B} 뒤로` })).toBeDisabled();
  await expect(page.getByRole('spinbutton')).toHaveCount(0); // 숫자 '순서' 칸은 없다
  await page.getByRole('button', { name: `${B} 앞으로` }).click();
  await expect(rows.last()).toContainText(A);
  await expect.poll(async () => (await titles()).slice(-2)).toEqual([B, A]);
  await page.reload();
  await expect(rows.last()).toContainText(A, { timeout: 15000 });
  // 홈 배너도 그 순서
  await page.goto('/');
  const order = page.locator('[data-testid="home-hero"] [data-index] img');
  await expect(order.last()).toHaveAttribute('alt', A, { timeout: 15000 });
  const alts = await order.evaluateAll((els) => els.map((e) => e.getAttribute('alt')));
  expect(alts.indexOf(B)).toBeLessThan(alts.indexOf(A));
  await ctx.close();
  for (const id of ids) await api.delete(`${API}/hero-slides/${id}`, { headers: H });
  await api.dispose();
});
