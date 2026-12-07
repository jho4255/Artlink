/**
 * 커뮤니티 시리즈 (2026-12-07, 규칙 94) — 글쓴이가 자기 글을 묶는다.
 *
 * 지켜야 하는 것:
 *  ① 내 시리즈에 내 **실명** 글만 — 남의 시리즈 403, 남의 글 403, 익명 글 400(시리즈엔 이름이 붙는다)
 *  ② 편 번호는 저장하지 않고 읽을 때 센다 — 중간 편을 빼거나 지워도 번호가 비지 않는다
 *  ③ 새로 넣는 글은 맨 끝 · 다른 시리즈에 있던 글은 옮겨진다(한 글은 한 시리즈에만) · 탭과 무관
 *  ④ 순서 바꾸기는 전체 목록을 받는다 — 지금 목록과 다르면 409(말없이 일부만 바꾸지 않는다)
 *  ⑤ 시리즈를 지워도 글은 남는다 · 글이 다 빠진 시리즈는 주인·관리자 말고 404
 *  ⑥ 글을 고쳐 익명으로 바꾸면 시리즈에서 빠진다(옛 화면이 시리즈 칸을 안 보내도)
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { request, testPrisma, authToken, cleanDb, seedUsers } from './helpers';

const a1 = authToken(1, 'ARTIST');
const a2 = authToken(2, 'ARTIST');
const admin = authToken(4, 'ADMIN');
const auth = (tok: string) => ({ Authorization: `Bearer ${tok}` });
const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const doc = (text: string) => ({ type: 'doc', content: [p(text)] });

async function post(tok: string, title: string, extra: Record<string, unknown> = {}) {
  const r = await request.post('/api/community').set(auth(tok)).send({ title, doc: doc(`${title} 본문`), ...extra });
  expect(r.status).toBe(201);
  return r.body.id as number;
}
async function series(tok: string, title: string, description?: string) {
  const r = await request.post('/api/community/series').set(auth(tok)).send({ title, description });
  expect(r.status).toBe(201);
  return r.body.id as number;
}
const titles = async (sid: number, tok?: string) => {
  const r = tok ? await request.get(`/api/community/series/${sid}`).set(auth(tok)) : await request.get(`/api/community/series/${sid}`);
  return (r.body.posts as { title: string }[]).map((x) => x.title);
};

describe('시리즈 만들기 · 고르기', () => {
  beforeEach(async () => { await cleanDb(); await seedUsers(); });

  it('★ 만든 시리즈는 내 목록에만 — 같은 이름은 409, 이름 없으면 400', async () => {
    const sid = await series(a1, '물의 기억', '두 달의 기록');
    expect((await request.post('/api/community/series').set(auth(a1)).send({ title: '물의 기억' })).status).toBe(409);
    expect((await request.post('/api/community/series').set(auth(a1)).send({ title: '  ' })).status).toBe(400);
    // 다른 사람은 같은 이름을 써도 된다
    expect((await request.post('/api/community/series').set(auth(a2)).send({ title: '물의 기억' })).status).toBe(201);
    const mine = await request.get('/api/community/series/mine').set(auth(a1));
    expect(mine.body).toEqual([expect.objectContaining({ id: sid, title: '물의 기억', description: '두 달의 기록', count: 0 })]);
    expect((await request.get('/api/community/series/mine')).status).toBe(401);
  });

  it('★ 글을 올리며 시리즈에 — 맨 끝 편으로 · 상세에 몇 편·앞뒤 편 · 목록 줄에 시리즈명·N편', async () => {
    const sid = await series(a1, '물의 기억');
    const one = await post(a1, '1편 글', { seriesId: sid });
    const two = await post(a1, '2편 글', { seriesId: sid });
    const free = await post(a1, '시리즈 밖 글');
    const d = await request.get(`/api/community/${two}`);
    expect(d.body.series).toMatchObject({ id: sid, title: '물의 기억', index: 2, count: 2, prev: { id: one, title: '1편 글' }, next: null });
    expect(d.body.series.posts.map((x: { id: number }) => x.id)).toEqual([one, two]);
    expect((await request.get(`/api/community/${free}`)).body.series).toBeNull();
    const list = await request.get('/api/community');
    const row = (id: number) => list.body.posts.find((x: { id: number }) => x.id === id);
    expect(row(one).series).toEqual({ id: sid, title: '물의 기억', index: 1, count: 2 });
    expect(row(free).series).toBeNull();
  });

  it('★ 남의 시리즈 403 · 익명 글 400 — 글은 만들어지지 않는다', async () => {
    const sid = await series(a1, '내 시리즈');
    const before = await testPrisma.post.count();
    expect((await request.post('/api/community').set(auth(a2)).send({ title: '끼어들기', doc: doc('x'), seriesId: sid })).status).toBe(403);
    expect((await request.post('/api/community').set(auth(a1)).send({ title: '익명', doc: doc('x'), seriesId: sid, anonymous: true })).status).toBe(400);
    expect(await testPrisma.post.count()).toBe(before);
  });

  it('★ 탭과 무관 — 다른 탭의 글이 한 시리즈에 · 탭을 옮겨도 시리즈는 그대로', async () => {
    const tab = await request.post('/api/community/categories').set(auth(admin)).send({ name: '칼럼', writePolicy: 'all', layout: 'card', allowAnonymous: false });
    const sid = await series(a1, '섞인 시리즈');
    const a = await post(a1, '칼럼 글', { seriesId: sid, categoryId: tab.body.id });
    const b = await post(a1, '자유 글', { seriesId: sid });
    expect(await titles(sid)).toEqual(['칼럼 글', '자유 글']);
    const free = await testPrisma.post.findUnique({ where: { id: b }, select: { categoryId: true } });
    expect((await request.patch(`/api/community/${a}/category`).set(auth(a1)).send({ categoryId: free!.categoryId })).status).toBe(200);
    expect((await request.get(`/api/community/${a}`)).body.series).toMatchObject({ id: sid, index: 1 });
  });
});

describe('나중에 넣고 빼기', () => {
  beforeEach(async () => { await cleanDb(); await seedUsers(); });

  it('★ 글 화면 [시리즈] — 넣기 · 다른 시리즈로 옮기기(맨 끝) · 빼기', async () => {
    const s1 = await series(a1, '첫째');
    const s2 = await series(a1, '둘째');
    const x = await post(a1, '나중에 묶을 글');
    const y = await post(a1, '둘째에 먼저 있던 글', { seriesId: s2 });
    let r = await request.patch(`/api/community/${x}/series`).set(auth(a1)).send({ seriesId: s1 });
    expect(r.status).toBe(200);
    expect(r.body.series).toEqual({ id: s1, title: '첫째', index: 1, count: 1 });
    r = await request.patch(`/api/community/${x}/series`).set(auth(a1)).send({ seriesId: s2 });
    expect(r.body.series).toMatchObject({ id: s2, index: 2, count: 2 });
    expect(await titles(s2)).toEqual(['둘째에 먼저 있던 글', '나중에 묶을 글']);
    expect((await request.get('/api/community/series/mine').set(auth(a1))).body.find((s: { id: number }) => s.id === s1).count).toBe(0);
    r = await request.patch(`/api/community/${x}/series`).set(auth(a1)).send({ seriesId: null });
    expect(r.body.series).toBeNull();
    expect((await request.get(`/api/community/${y}`)).body.series).toMatchObject({ index: 1, count: 1 });
  });

  it('★ 글 화면 [시리즈] — 남의 글 403 · 남의 시리즈 403 · 익명 글 400 · 잘못된 값 400', async () => {
    const mineS = await series(a1, '내 것');
    const otherS = await series(a2, '남의 것');
    const mine = await post(a1, '내 글');
    const anon = await post(a1, '익명 글', { anonymous: true });
    expect((await request.patch(`/api/community/${mine}/series`).set(auth(a2)).send({ seriesId: otherS })).status).toBe(403);
    expect((await request.patch(`/api/community/${mine}/series`).set(auth(a1)).send({ seriesId: otherS })).status).toBe(403);
    expect((await request.patch(`/api/community/${anon}/series`).set(auth(a1)).send({ seriesId: mineS })).status).toBe(400);
    expect((await request.patch(`/api/community/${mine}/series`).set(auth(a1)).send({ seriesId: 'x' })).status).toBe(400);
    expect((await request.patch(`/api/community/999999/series`).set(auth(a1)).send({ seriesId: mineS })).status).toBe(404);
  });

  it('★ [내 글 넣기] — 여러 개를 쓴 순서대로 맨 끝에 · 다른 시리즈에서 옮겨 온다 · 후보는 이 시리즈 밖 내 실명 글', async () => {
    const s1 = await series(a1, '모음');
    const s2 = await series(a1, '다른 모음');
    const first = await post(a1, '이미 있던 1편', { seriesId: s1 });
    const old = await post(a1, '오래된 글');
    const moved = await post(a1, '다른 모음 글', { seriesId: s2 });
    const newer = await post(a1, '새 글');
    await post(a1, '익명 글', { anonymous: true });
    await post(a2, '남의 글');
    const cand = await request.get(`/api/community/series/${s1}/candidates`).set(auth(a1));
    expect(cand.status).toBe(200);
    expect(cand.body.map((c: { title: string }) => c.title)).toEqual(['새 글', '다른 모음 글', '오래된 글']);
    expect(cand.body.find((c: { id: number }) => c.id === moved).series).toMatchObject({ id: s2, title: '다른 모음', index: 1 });
    expect((await request.get(`/api/community/series/${s1}/candidates?q=오래`).set(auth(a1))).body.map((c: { id: number }) => c.id)).toEqual([old]);
    // 보낸 순서와 상관없이 쓴 순서대로 붙는다
    const r = await request.post(`/api/community/series/${s1}/posts`).set(auth(a1)).send({ postIds: [newer, moved, old] });
    expect(r.body).toEqual({ added: 3, count: 4 });
    expect(await titles(s1)).toEqual(['이미 있던 1편', '오래된 글', '다른 모음 글', '새 글']);
    expect(await titles(s2, a1)).toEqual([]);
    // 이미 든 글을 다시 넣어도 그대로
    expect((await request.post(`/api/community/series/${s1}/posts`).set(auth(a1)).send({ postIds: [first] })).body).toEqual({ added: 0, count: 4 });
  });

  it('★ [내 글 넣기] — 남의 글·익명 글이 하나라도 섞이면 아무것도 안 넣는다 · 남의 시리즈 403', async () => {
    const sid = await series(a1, '모음');
    const mine = await post(a1, '내 글');
    const anon = await post(a1, '익명', { anonymous: true });
    const other = await post(a2, '남의 글');
    expect((await request.post(`/api/community/series/${sid}/posts`).set(auth(a1)).send({ postIds: [mine, other] })).status).toBe(403);
    expect((await request.post(`/api/community/series/${sid}/posts`).set(auth(a1)).send({ postIds: [mine, anon] })).status).toBe(400);
    expect((await request.post(`/api/community/series/${sid}/posts`).set(auth(a2)).send({ postIds: [other] })).status).toBe(403);
    expect((await request.get(`/api/community/series/${sid}/candidates`).set(auth(a2))).status).toBe(403);
    expect(await titles(sid, a1)).toEqual([]);
  });

  it('★ 빼기·지우기 뒤에도 번호가 비지 않는다 — 읽을 때 센다', async () => {
    const sid = await series(a1, '번호');
    const ids = [];
    for (const t of ['가', '나', '다', '라']) ids.push(await post(a1, t, { seriesId: sid }));
    expect((await request.delete(`/api/community/series/${sid}/posts/${ids[1]}`).set(auth(a1))).body).toEqual({ ok: true, removed: true });
    expect((await request.delete(`/api/community/${ids[2]}`).set(auth(a1))).status).toBe(200);
    const d = await request.get(`/api/community/${ids[3]}`);
    expect(d.body.series).toMatchObject({ index: 2, count: 2, prev: { id: ids[0] } });
    // 뺀 글은 남아 있다
    expect((await request.get(`/api/community/${ids[1]}`)).body.series).toBeNull();
    // 남이 빼기 403
    expect((await request.delete(`/api/community/series/${sid}/posts/${ids[0]}`).set(auth(a2))).status).toBe(403);
  });
});

describe('시리즈 관리 · 페이지', () => {
  beforeEach(async () => { await cleanDb(); await seedUsers(); });

  it('★ 순서 바꾸기 — 전체 목록이면 그대로 · 하나라도 다르면 409(아무것도 안 바뀐다)', async () => {
    const sid = await series(a1, '순서');
    const [a, b, c] = [await post(a1, 'A', { seriesId: sid }), await post(a1, 'B', { seriesId: sid }), await post(a1, 'C', { seriesId: sid })];
    expect((await request.put(`/api/community/series/${sid}/order`).set(auth(a1)).send({ postIds: [c, a, b] })).status).toBe(200);
    expect(await titles(sid)).toEqual(['C', 'A', 'B']);
    expect((await request.put(`/api/community/series/${sid}/order`).set(auth(a1)).send({ postIds: [a, b] })).status).toBe(409);
    expect((await request.put(`/api/community/series/${sid}/order`).set(auth(a1)).send({ postIds: [a, b, b] })).status).toBe(409);
    expect((await request.put(`/api/community/series/${sid}/order`).set(auth(a2)).send({ postIds: [a, b, c] })).status).toBe(403);
    expect(await titles(sid)).toEqual(['C', 'A', 'B']);
    // 맨 끝에 붙이는 건 바꾼 순서 뒤로
    await post(a1, 'D', { seriesId: sid });
    expect(await titles(sid)).toEqual(['C', 'A', 'B', 'D']);
  });

  it('★ 시리즈 페이지 — 누구나 · 표지는 앞 편부터 처음 나오는 사진 · 주인 표시 · 글이 없으면 남에겐 404', async () => {
    const sid = await series(a1, '페이지', '소개 글');
    await post(a1, '글만 있는 1편', { seriesId: sid });
    const img = '/uploads/1762000000000-111.jpg';
    await request.post('/api/community').set(auth(a1)).send({
      title: '사진 있는 2편', seriesId: sid,
      doc: { type: 'doc', content: [p('본문'), { type: 'figure', attrs: { src: img } }] },
    });
    const pub = await request.get(`/api/community/series/${sid}`);
    expect(pub.status).toBe(200);
    expect(pub.body).toMatchObject({ title: '페이지', description: '소개 글', count: 2, cover: img, mine: false, author: { id: 1, anonymous: false } });
    expect(pub.body.posts.map((x: { series: { index: number } }) => x.series.index)).toEqual([1, 2]);
    expect((await request.get(`/api/community/series/${sid}`).set(auth(a1))).body.mine).toBe(true);
    const empty = await series(a1, '빈 시리즈');
    expect((await request.get(`/api/community/series/${empty}`)).status).toBe(404);
    expect((await request.get(`/api/community/series/${empty}`).set(auth(a2))).status).toBe(404);
    expect((await request.get(`/api/community/series/${empty}`).set(auth(a1))).status).toBe(200);
    expect((await request.get(`/api/community/series/${empty}`).set(auth(admin))).status).toBe(200);
    expect((await request.get('/api/community/series/abc')).status).toBe(404);
  });

  it('★ 이름·소개 고치기 — 주인만 · 같은 이름 409', async () => {
    const sid = await series(a1, '처음 이름');
    await series(a1, '있는 이름');
    expect((await request.patch(`/api/community/series/${sid}`).set(auth(a1)).send({ title: '바꾼 이름', description: '새 소개' })).body)
      .toMatchObject({ title: '바꾼 이름', description: '새 소개' });
    expect((await request.patch(`/api/community/series/${sid}`).set(auth(a1)).send({ title: '있는 이름' })).status).toBe(409);
    expect((await request.patch(`/api/community/series/${sid}`).set(auth(a2)).send({ title: '남이' })).status).toBe(403);
    expect((await request.patch(`/api/community/series/${sid}`).set(auth(a1)).send({ description: null })).body.description).toBeNull();
  });

  it('★ 시리즈 지우기 — 글은 남고 시리즈에서만 빠진다 · 관리자도 · 남은 403', async () => {
    const sid = await series(a1, '지울 것');
    const a = await post(a1, '남을 글', { seriesId: sid });
    expect((await request.delete(`/api/community/series/${sid}`).set(auth(a2))).status).toBe(403);
    const r = await request.delete(`/api/community/series/${sid}`).set(auth(a1));
    expect(r.body).toEqual({ ok: true, released: 1 });
    const d = await request.get(`/api/community/${a}`);
    expect(d.status).toBe(200);
    expect(d.body.series).toBeNull();
    const sid2 = await series(a1, '관리자가 지울 것');
    expect((await request.delete(`/api/community/series/${sid2}`).set(auth(admin))).status).toBe(200);
    expect(await testPrisma.postSeries.count()).toBe(0);
  });
});

describe('고치기 · 작업본', () => {
  beforeEach(async () => { await cleanDb(); await seedUsers(); });

  it('★ 고치기 — 시리즈를 바꾸면 그 시리즈 맨 끝 · null 이면 빠짐 · 안 보내면 그대로', async () => {
    const s1 = await series(a1, '하나');
    const s2 = await series(a1, '둘');
    await post(a1, '둘의 1편', { seriesId: s2 });
    const id = await post(a1, '고칠 글', { seriesId: s1 });
    const edit = (body: Record<string, unknown>) => request.patch(`/api/community/${id}`).set(auth(a1)).send({ title: '고칠 글', doc: doc('고친 본문'), ...body });
    expect((await edit({})).status).toBe(200);
    expect((await request.get(`/api/community/${id}`)).body.series).toMatchObject({ id: s1 });
    expect((await edit({ seriesId: s2 })).status).toBe(200);
    expect((await request.get(`/api/community/${id}`)).body.series).toMatchObject({ id: s2, index: 2 });
    expect((await edit({ seriesId: null })).status).toBe(200);
    expect((await request.get(`/api/community/${id}`)).body.series).toBeNull();
  });

  it('★ 고쳐서 익명으로 — 시리즈를 같이 보내면 400 · 시리즈 칸이 없는 옛 화면이면 시리즈에서 뺀다', async () => {
    const sid = await series(a1, '이름 붙은 시리즈');
    const id = await post(a1, '익명으로 바꿀 글', { seriesId: sid });
    const edit = (body: Record<string, unknown>) => request.patch(`/api/community/${id}`).set(auth(a1)).send({ title: '익명으로 바꿀 글', doc: doc('본문'), ...body });
    expect((await edit({ anonymous: true, seriesId: sid })).status).toBe(400);
    expect((await request.get(`/api/community/${id}`)).body.series).toMatchObject({ id: sid });
    expect((await edit({ anonymous: true })).status).toBe(200);
    const row = await testPrisma.post.findUnique({ where: { id }, select: { anonymous: true, seriesId: true, seriesOrder: true } });
    expect(row).toEqual({ anonymous: true, seriesId: null, seriesOrder: null });
  });

  it('★ 작업본 — 시리즈를 들고 있다(내 것만) · 고치기 작업본은 글의 시리즈로 시작 · 칸을 안 보낸 저장은 그대로', async () => {
    const sid = await series(a1, '작업본 시리즈');
    const other = await series(a2, '남의 시리즈');
    const d = await request.post('/api/community/drafts').set(auth(a1)).send({ title: '쓰는 중', seriesId: sid });
    expect(d.status).toBe(201);
    expect(d.body.seriesId).toBe(sid);
    let save = await request.put(`/api/community/drafts/${d.body.id}`).set(auth(a1)).send({ baseRev: 0, title: '쓰는 중', seriesId: other });
    expect(save.status).toBe(200);
    expect((await request.get(`/api/community/drafts/${d.body.id}`).set(auth(a1))).body.seriesId).toBeNull();
    save = await request.put(`/api/community/drafts/${d.body.id}`).set(auth(a1)).send({ baseRev: 1, title: '쓰는 중', seriesId: sid });
    save = await request.put(`/api/community/drafts/${d.body.id}`).set(auth(a1)).send({ baseRev: 2, title: '옛 화면 저장' });
    expect((await request.get(`/api/community/drafts/${d.body.id}`).set(auth(a1))).body.seriesId).toBe(sid);
    const id = await post(a1, '올린 글', { seriesId: sid });
    const ed = await request.post('/api/community/drafts').set(auth(a1)).send({ postId: id });
    expect(ed.body.seriesId).toBe(sid);
    // 시리즈를 지우면 작업본의 시리즈도 비운다
    await request.delete(`/api/community/series/${sid}`).set(auth(a1));
    expect((await request.get(`/api/community/drafts/${d.body.id}`).set(auth(a1))).body.seriesId).toBeNull();
  });

  it('★ 다시 연 고치기 작업본은 글의 지금 시리즈 — 글 화면 [시리즈]로 바꾼 뒤 옛 값으로 되돌려 올리지 않게', async () => {
    const s1 = await series(a1, '처음 시리즈');
    const s2 = await series(a1, '옮긴 시리즈');
    const id = await post(a1, '고치는 글', { seriesId: s1 });
    const first = await request.post('/api/community/drafts').set(auth(a1)).send({ postId: id });
    expect(first.body.seriesId).toBe(s1);
    // 작업본이 열린 채로 글 화면에서 다른 시리즈로 옮긴다
    expect((await request.patch(`/api/community/${id}/series`).set(auth(a1)).send({ seriesId: s2 })).status).toBe(200);
    const again = await request.post('/api/community/drafts').set(auth(a1)).send({ postId: id });
    expect(again.body.id).toBe(first.body.id);
    expect(again.body.seriesId).toBe(s2);
    // 시리즈 칸을 안 보내고 고쳐 올리면(편집기는 바꿨을 때만 보낸다) 그대로
    expect((await request.patch(`/api/community/${id}`).set(auth(a1)).send({ title: '고친 제목', doc: doc('고친 본문') })).status).toBe(200);
    expect((await testPrisma.post.findUnique({ where: { id }, select: { seriesId: true } }))?.seriesId).toBe(s2);
  });

  it('★ 필진 탭의 시리즈 글 — 이웃 알림에 시리즈 이름과 몇 편', async () => {
    const tab = await request.post('/api/community/categories').set(auth(admin)).send({ name: '칼럼', writePolicy: 'writers', layout: 'card', allowAnonymous: false });
    await request.put('/api/community/writers/1').set(auth(admin));
    await testPrisma.follow.create({ data: { followerId: 2, followingId: 1 } });
    const sid = await series(a1, '물의 기억');
    await post(a1, '첫 편', { seriesId: sid, categoryId: tab.body.id });
    await post(a1, '둘째 편', { seriesId: sid, categoryId: tab.body.id });
    const notes = await testPrisma.notification.findMany({ where: { userId: 2, type: 'POST_NEW' }, orderBy: { id: 'asc' } });
    expect(notes.map((n) => n.message)).toEqual([
      expect.stringContaining('‘물의 기억’ 1편을 올렸어요: 첫 편'),
      expect.stringContaining('‘물의 기억’ 2편을 올렸어요: 둘째 편'),
    ]);
  });
});
