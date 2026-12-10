/**
 * 커뮤니티 글 대표 사진(2026-12-10, `Post.cover` · lib/postCover.ts) — 사진이 2장 이상인 글을 올릴 때 글쓴이가 고른다(글쓰기 화면의 '대표 사진' 창).
 *
 * 지켜야 하는 것:
 *  ① 이 글의 사진 가운데 하나만 받는다 — 바깥 주소·글에 없는 사진은 null(= 첫 사진) · 사진이 1장이면 고를 게 없다(null)
 *  ② 목록 · 홈 칼럼 칸 · 이 탭의 다른 글 · 시리즈 표지 · [내 글 넣기] 후보 · 공유 미리보기가 같은 사진을 쓴다
 *  ③ 고칠 때 — 보내면 그 사진 · 안 보낸 옛 화면이면 고른 사진이 남아 있을 때만 그대로 · 그 사진을 빼면 첫 사진으로
 *  ④ 고치기 작업본이 지금 대표 사진을 싣는다(창이 그 사진을 먼저 골라 둔다)
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { request, testPrisma, authToken, cleanDb, seedUsers } from './helpers';
import { getSeoFields, clearSeoCache } from '../lib/seoMeta';
import { pickCover, postCover } from '../lib/postCover';

const a1 = authToken(1, 'ARTIST');
const admin = authToken(4, 'ADMIN');
const auth = (tok: string) => ({ Authorization: `Bearer ${tok}` });
const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const fig = (src: string) => ({ type: 'figure', attrs: { src } });
const gallery = (...srcs: string[]) => ({ type: 'gallery', attrs: { items: srcs.map((src) => ({ src })) } });
const doc = (...content: unknown[]) => ({ type: 'doc', content });
const IMG1 = '/uploads/1762000000000-111.jpg';
const IMG2 = '/uploads/1762000000001-222.jpg';
const IMG3 = '/uploads/1762000000002-333.jpg';
const THREE = doc(p('첫 문단'), fig(IMG1), p('둘째 문단'), gallery(IMG2, IMG3));

async function write(body: Record<string, unknown>) {
  const r = await request.post('/api/community').set(auth(a1)).send({ title: '작업실 일지', doc: THREE, ...body });
  expect(r.status).toBe(201);
  return r.body.id as number;
}
const stored = async (id: number) => (await testPrisma.post.findUnique({ where: { id }, select: { cover: true } }))!.cover;
const listCover = async (id: number) => {
  const r = await request.get('/api/community');
  const row = r.body.posts.find((x: { id: number }) => x.id === id);
  return { cover: row.cover, thumbnail: row.thumbnail };
};

describe('판정 함수', () => {
  it('보여 줄 사진 — 고른 사진이 글에 있으면 그것, 아니면 첫 사진 · 저장은 이 글의 사진일 때만(2장 이상)', () => {
    expect(postCover({ images: [IMG1, IMG2], cover: IMG2 })).toBe(IMG2);
    expect(postCover({ images: [IMG1, IMG2], cover: IMG3 })).toBe(IMG1);
    expect(postCover({ images: [IMG1], cover: null })).toBe(IMG1);
    expect(postCover({ images: [], cover: IMG1 })).toBeNull();
    expect(pickCover(IMG2, [IMG1, IMG2])).toBe(IMG2);
    expect(pickCover(IMG3, [IMG1, IMG2])).toBeNull();
    expect(pickCover(IMG1, [IMG1])).toBeNull();
    expect(pickCover(42, [IMG1, IMG2])).toBeNull();
  });
});

describe('대표 사진 — 올리기 · 고치기', () => {
  beforeEach(async () => { await cleanDb(); await seedUsers(); });

  it('★ 올릴 때 고른 사진이 목록 표지 — 사진 모음 속 사진도 고를 수 있다', async () => {
    const id = await write({ cover: IMG3 });
    expect(await stored(id)).toBe(IMG3);
    expect(await listCover(id)).toEqual({ cover: IMG3, thumbnail: IMG3 });
  });

  it('★ 글에 없는 사진·바깥 주소·사진 1장인 글은 저장하지 않는다(첫 사진)', async () => {
    const notMine = await write({ cover: '/uploads/1762000000009-999.jpg' });
    expect(await stored(notMine)).toBeNull();
    expect((await listCover(notMine)).cover).toBe(IMG1);
    const outside = await write({ cover: 'https://evil.example.com/a.jpg' });
    expect(await stored(outside)).toBeNull();
    const single = await write({ doc: doc(p('한 장'), fig(IMG2)), cover: IMG2 });
    expect(await stored(single)).toBeNull();
    expect((await listCover(single)).cover).toBe(IMG2);
    // 안 보내도(옛 화면) 첫 사진
    const none = await write({});
    expect(await stored(none)).toBeNull();
    expect((await listCover(none)).cover).toBe(IMG1);
  });

  it('★ 고칠 때 — 보내면 바꾼다 · 안 보낸 옛 화면이면 남아 있을 때만 그대로 · 그 사진을 빼면 첫 사진으로', async () => {
    const id = await write({ cover: IMG2 });
    const patch = (body: Record<string, unknown>) => request.patch(`/api/community/${id}`).set(auth(a1)).send({ title: '작업실 일지', ...body });

    expect((await patch({ doc: THREE, cover: IMG3 })).status).toBe(200);
    expect(await stored(id)).toBe(IMG3);
    // 대표 사진 칸이 없는 옛 화면 — 고른 사진이 그대로 있으면 그대로
    expect((await patch({ doc: THREE })).status).toBe(200);
    expect(await stored(id)).toBe(IMG3);
    // 그 사진을 뺐다 — 첫 사진으로(빠진 사진이 표지로 남지 않는다)
    expect((await patch({ doc: doc(p('첫 문단'), fig(IMG1), fig(IMG2)) })).status).toBe(200);
    expect(await stored(id)).toBeNull();
    expect((await listCover(id)).cover).toBe(IMG1);
    // null 을 보내면 첫 사진을 따라간다
    await patch({ doc: THREE, cover: IMG2 });
    expect(await stored(id)).toBe(IMG2);
    await patch({ doc: THREE, cover: null });
    expect(await stored(id)).toBeNull();
    // 제목만 고친 옛 글 형식이 아니라면 — 남의 글은 못 고친다(대표 사진도)
    const other = await request.patch(`/api/community/${id}`).set(auth(authToken(2, 'ARTIST'))).send({ title: 'x', doc: THREE, cover: IMG3 });
    expect(other.status).toBe(403);
    expect(await stored(id)).toBeNull();
  });

  it('★ 고치기 작업본이 지금 대표 사진을 싣는다 — 고른 적 없거나 글에서 빠졌으면 null', async () => {
    const id = await write({ cover: IMG3 });
    const d = await request.post('/api/community/drafts').set(auth(a1)).send({ postId: id });
    expect(d.status).toBe(201);
    expect(d.body.cover).toBe(IMG3);
    // 다시 열어도(이미 있는 작업본) 같은 값
    expect((await request.post('/api/community/drafts').set(auth(a1)).send({ postId: id })).body.cover).toBe(IMG3);
    // 새 글 작업본에는 없다
    expect((await request.post('/api/community/drafts').set(auth(a1)).send({ title: '새 글' })).body.cover).toBeNull();
    // 고른 사진이 글에 없게 된 경우(옛 데이터) — null
    await testPrisma.post.update({ where: { id }, data: { cover: '/uploads/1762000000009-999.jpg' } });
    await testPrisma.postDraft.deleteMany({ where: { postId: id } });
    expect((await request.post('/api/community/drafts').set(auth(a1)).send({ postId: id })).body.cover).toBeNull();
  });
});

describe('대표 사진을 쓰는 곳', () => {
  beforeEach(async () => { await cleanDb(); await seedUsers(); });

  it('★ 홈 칼럼 칸 · 이 탭의 다른 글 · 시리즈 표지 · [내 글 넣기] 후보 · 공유 미리보기', async () => {
    const col = await request.post('/api/community/categories').set(auth(admin)).send({ name: '칼럼', writePolicy: 'all', layout: 'card' });
    expect(col.status).toBe(201);
    const series = await request.post('/api/community/series').set(auth(a1)).send({ title: '물의 기억' });
    expect(series.status).toBe(201);
    const id = await write({ categoryId: col.body.id, cover: IMG2, seriesId: series.body.id });
    const next = await write({ categoryId: col.body.id, title: '다음 편', doc: doc(p('글만')) });

    // 홈 칼럼 칸
    const home = await request.get('/api/community/column');
    expect(home.body.posts.find((x: { id: number }) => x.id === id).cover).toBe(IMG2);
    // 이 탭의 다른 글
    const detail = await request.get(`/api/community/${next}`);
    expect(detail.body.related.find((x: { id: number }) => x.id === id).cover).toBe(IMG2);
    // 시리즈 표지(앞 편부터 처음 나오는 대표 사진)
    const s = await request.get(`/api/community/series/${series.body.id}`);
    expect(s.body.cover).toBe(IMG2);
    // [내 글 넣기] 후보(다른 시리즈에서 보면 이 글이 후보)
    const other = await request.post('/api/community/series').set(auth(a1)).send({ title: '다른 시리즈' });
    const cand = await request.get(`/api/community/series/${other.body.id}/candidates`).set(auth(a1));
    expect(cand.body.find((x: { id: number }) => x.id === id).thumbnail).toBe(IMG2);
    // 공유 미리보기
    clearSeoCache();
    expect((await getSeoFields('post', id))!.image).toBe(IMG2);
  });
});
