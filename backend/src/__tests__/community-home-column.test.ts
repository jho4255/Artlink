/**
 * 홈 칼럼 칸(2026-12-10, 규칙 96) — `GET /api/community/column?limit=3`
 *
 * 지켜야 하는 것:
 *  ① 어느 탭이 칼럼인가는 '회원만 읽기'(규칙 95)와 같은 판정 — 적어 둔 탭 → 이름 '칼럼' · 숨긴 탭이면 없음
 *  ② 고정한 글 먼저(최근 고정이 앞, 2026-12-10 사용자 결정) → 나머지는 최신 글 순 · 공지는 뺀다(고정해도) · 다른 탭 글은 섞지 않는다 · limit 1~6
 *  ③ 목록 카드와 같은 칸만 — 문서 JSON·본문 뒷부분이 실리지 않는다(스위치를 켜도) · 익명 신원은 가린다
 *  ④ 탭이 없으면 200 과 빈 목록(404 가 아니다 — 홈이 매번 에러를 찍지 않게) · `/column` 이 `/:id` 에 먹히지 않는다
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { request, testPrisma, authToken, cleanDb, seedUsers } from './helpers';

const a1 = authToken(1, 'ARTIST');
const admin = authToken(4, 'ADMIN');
const auth = (tok: string) => ({ Authorization: `Bearer ${tok}` });
const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const fig = (src: string) => ({ type: 'figure', attrs: { src } });
const IMG1 = '/uploads/1762000000000-111.jpg';
const IMG2 = '/uploads/1762000000001-222.jpg';

async function tab(name: string, extra: Record<string, unknown> = {}) {
  const r = await request.post('/api/community/categories').set(auth(admin))
    .send({ name, writePolicy: 'all', layout: 'card', allowAnonymous: true, ...extra });
  expect(r.status).toBe(201);
  return r.body as { id: number; slug: string; name: string };
}
async function write(categoryId: number, title: string, opts: { tok?: string; content?: unknown[]; anonymous?: boolean; notice?: boolean } = {}) {
  const r = await request.post('/api/community').set(auth(opts.tok ?? a1)).send({
    title, categoryId, doc: { type: 'doc', content: opts.content ?? [p(`${title} 본문`)] },
    ...(opts.anonymous ? { anonymous: true } : {}), ...(opts.notice ? { notice: true } : {}),
  });
  expect(r.status).toBe(201);
  return r.body.id as number;
}
/** 쓴 시각을 못박는다 — 같은 밀리초에 쓰여 순서가 흔들리지 않게 */
const at = (id: number, iso: string) => testPrisma.post.update({ where: { id }, data: { createdAt: new Date(iso) } });
const column = (q = '') => request.get(`/api/community/column${q}`);

describe('홈 칼럼 칸 — GET /api/community/column', () => {
  beforeEach(async () => { await cleanDb(); await seedUsers(); });

  it('★ 칼럼 탭이 없으면 200 과 빈 목록(404 가 아니다) · `/column` 이 글 번호로 먹히지 않는다', async () => {
    await tab('자유게시판');
    const r = await column();
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ tab: null, posts: [] });
  });

  it('★ 최신 3편 · 다른 탭 글은 안 섞인다 · limit 은 1~6 으로 묶인다', async () => {
    const col = await tab('칼럼');
    const free = await tab('자유게시판');
    const ids: number[] = [];
    for (let i = 1; i <= 7; i++) {
      const id = await write(col.id, `칼럼 ${i}`);
      await at(id, `2026-12-0${i}T03:00:00Z`);
      ids.push(id);
    }
    const other = await write(free.id, '자유 글 — 가장 새 글');
    await at(other, '2026-12-09T03:00:00Z');

    const r = await column();
    expect(r.status).toBe(200);
    expect(r.body.tab).toEqual({ id: col.id, name: '칼럼', slug: col.slug });
    expect(r.body.posts.map((x: { title: string }) => x.title)).toEqual(['칼럼 7', '칼럼 6', '칼럼 5']);
    // 목록 카드와 같은 모양 — 요약·대표 사진·읽는 시간·글쓴이
    expect(r.body.posts[0]).toMatchObject({ id: ids[6], excerpt: '칼럼 7 본문', cover: null, readingMinutes: expect.any(Number), category: { id: col.id } });

    expect((await column('?limit=100')).body.posts).toHaveLength(6);
    expect((await column('?limit=-5')).body.posts).toHaveLength(1);
    expect((await column('?limit=abc')).body.posts).toHaveLength(3);
  });

  it('★ 고정한 칼럼이 먼저(최근 고정이 앞) → 나머지는 최신 순 · 공지는 고정해도 빠진다 · 고정을 풀면 제자리', async () => {
    const col = await tab('칼럼');
    const old = await write(col.id, '오래된 칼럼');
    await at(old, '2026-12-01T03:00:00Z');
    const mid = await write(col.id, '중간 칼럼');
    await at(mid, '2026-12-03T03:00:00Z');
    const fresh = await write(col.id, '새 칼럼');
    await at(fresh, '2026-12-05T03:00:00Z');
    const notice = await write(col.id, '필진 모집 공지', { tok: admin, notice: true });
    await at(notice, '2026-12-08T03:00:00Z');
    const titles = async () => (await column()).body.posts.map((x: { title: string }) => x.title);
    expect(await titles()).toEqual(['새 칼럼', '중간 칼럼', '오래된 칼럼']);

    // 관리자가 오래된 칼럼을 고정하면 맨 앞(홈에서 크게)
    expect((await request.patch(`/api/community/${old}/pin`).set(auth(admin)).send({ pinned: true })).status).toBe(200);
    expect(await titles()).toEqual(['오래된 칼럼', '새 칼럼', '중간 칼럼']);
    expect((await column()).body.posts[0].pinned).toBe(true);

    // 둘을 고정하면 나중에 고정한 것이 앞 — 고정 시각을 못박는다(같은 밀리초에 흔들리지 않게)
    await testPrisma.post.update({ where: { id: old }, data: { pinnedAt: new Date('2026-12-09T01:00:00Z') } });
    await testPrisma.post.update({ where: { id: mid }, data: { pinnedAt: new Date('2026-12-09T02:00:00Z') } });
    // 공지는 고정해도 안 나온다
    await testPrisma.post.update({ where: { id: notice }, data: { pinnedAt: new Date('2026-12-09T03:00:00Z') } });
    expect(await titles()).toEqual(['중간 칼럼', '오래된 칼럼', '새 칼럼']);
    // 칸이 고정 글로 다 차면 고정 안 한 글은 그다음
    expect((await column('?limit=2')).body.posts.map((x: { title: string }) => x.title)).toEqual(['중간 칼럼', '오래된 칼럼']);

    // 풀면 쓴 시각 자리로
    expect((await request.patch(`/api/community/${old}/pin`).set(auth(admin)).send({ pinned: false })).status).toBe(200);
    expect((await request.patch(`/api/community/${mid}/pin`).set(auth(admin)).send({ pinned: false })).status).toBe(200);
    expect(await titles()).toEqual(['새 칼럼', '중간 칼럼', '오래된 칼럼']);
  });

  it('★ 숨긴 탭이면 빈 응답', async () => {
    const col = await tab('칼럼');
    await write(col.id, '칼럼 하나');
    expect((await column()).body.posts).toHaveLength(1);
    expect((await request.patch(`/api/community/categories/${col.id}`).set(auth(admin)).send({ active: false })).status).toBe(200);
    expect((await column()).body).toEqual({ tab: null, posts: [] });
  });

  it('★ \'회원만 읽기\'를 켠 뒤 탭 이름을 바꿔도 그 탭을 따라간다(같은 판정)', async () => {
    const col = await tab('칼럼');
    await write(col.id, '칼럼 하나');
    expect((await request.put('/api/admin/dev-settings').set(auth(admin)).send({ columnMembersOnly: true })).status).toBe(200);
    expect((await request.patch(`/api/community/categories/${col.id}`).set(auth(admin)).send({ name: '아트 칼럼' })).status).toBe(200);
    // 이름이 '칼럼'인 다른 탭이 새로 생겨도 적어 둔 탭이 이긴다
    const decoy = await tab('칼럼');
    await write(decoy.id, '이름만 칼럼인 탭의 글');

    const r = await column();
    expect(r.body.tab).toEqual({ id: col.id, name: '아트 칼럼', slug: col.slug });
    expect(r.body.posts.map((x: { title: string }) => x.title)).toEqual(['칼럼 하나']);
  });

  it('★ 응답 어디에도 문서 JSON·본문 뒷부분이 없다(회원만 읽기를 켠 상태에서도) · 익명 신원은 가린다', async () => {
    const col = await tab('칼럼');
    await request.put('/api/admin/dev-settings').set(auth(admin)).send({ columnMembersOnly: true });
    const long = 'ㄱ'.repeat(90);
    await write(col.id, '긴 칼럼', {
      content: [p(`${long} 첫 문단`), p(`${long} 둘째 문단`), fig(IMG1), p('셋째 문단 — 숨김 비밀문장'), fig(IMG2), p('넷째 문단 — 숨김')],
    });
    await write(col.id, '익명으로 쓴 칼럼', { anonymous: true });

    const r = await column();
    const all = JSON.stringify(r.body);
    expect(all).not.toContain('"doc"');
    expect(all).not.toContain('"body"');
    expect(all).not.toContain('숨김 비밀문장');
    expect(all).not.toContain('넷째 문단');
    const anon = r.body.posts.find((x: { title: string }) => x.title === '익명으로 쓴 칼럼');
    expect(anon.author).toMatchObject({ id: null, nickname: null, avatar: null });
    // 사진 수·대표 사진(첫 사진)은 목록 카드처럼 그대로
    const lead = r.body.posts.find((x: { title: string }) => x.title === '긴 칼럼');
    expect(lead).toMatchObject({ imageCount: 2, cover: IMG1, thumbnail: IMG1 });
  });
});
