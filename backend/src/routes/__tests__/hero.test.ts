import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { request, testPrisma, authToken, cleanDb, seedUsers } from '../../__tests__/helpers';

describe('Hero Slide Routes', () => {
  let slideId: number;

  beforeAll(async () => {
    await cleanDb();
    await seedUsers();
  });
  afterAll(async () => {
    await cleanDb();
  });

  it('POST /api/hero-slides — Admin이 슬라이드 생성', async () => {
    const token = authToken(4, 'ADMIN');
    const res = await request.post('/api/hero-slides').set('Authorization', `Bearer ${token}`).send({
      title: 'Hero 1', imageUrl: '/img/hero.jpg', linkUrl: '/galleries', order: 0,
    });
    expect(res.status).toBe(201);
    slideId = res.body.id;
  });

  it('GET /api/hero-slides — 슬라이드 목록', async () => {
    const res = await request.get('/api/hero-slides');
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThanOrEqual(1);
  });

  it('PATCH /api/hero-slides/:id — Admin이 수정', async () => {
    const token = authToken(4, 'ADMIN');
    const res = await request.patch(`/api/hero-slides/${slideId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Updated Hero' });
    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Updated Hero');
  });

  // 모바일 전용 이미지(2026-09-16): 선택 항목. 빈 문자열은 '지움'.
  it('PATCH — 모바일 이미지를 붙이고 뗄 수 있다', async () => {
    const token = authToken(4, 'ADMIN');
    const set = await request.patch(`/api/hero-slides/${slideId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ mobileImageUrl: '/img/hero-mobile.jpg' });
    expect(set.status).toBe(200);
    expect(set.body.mobileImageUrl).toBe('/img/hero-mobile.jpg');

    const list = await request.get('/api/hero-slides');
    expect(list.body.find((s: any) => s.id === slideId).mobileImageUrl).toBe('/img/hero-mobile.jpg');

    const clear = await request.patch(`/api/hero-slides/${slideId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ mobileImageUrl: '' });
    expect(clear.status).toBe(200);
    expect(clear.body.mobileImageUrl).toBeNull();
  });

  it('POST — 모바일 이미지 없이 만들면 null', async () => {
    const token = authToken(4, 'ADMIN');
    const res = await request.post('/api/hero-slides').set('Authorization', `Bearer ${token}`).send({
      title: 'Hero 2', imageUrl: '/img/hero2.jpg', order: 1,
    });
    expect(res.status).toBe(201);
    expect(res.body.mobileImageUrl).toBeNull();
    const row = await testPrisma.heroSlide.findUnique({ where: { id: res.body.id } });
    expect(row?.mobileImageUrl).toBeNull();
  });

  // 사진 위 글자 색(2026-10-05): null = 자동, 'black'·'white' = 관리자가 고정. 'auto' 는 null 로 저장
  it('글자 색 — 고정했다가 자동으로 되돌릴 수 있다', async () => {
    const token = authToken(4, 'ADMIN');
    const created = await request.post('/api/hero-slides').set('Authorization', `Bearer ${token}`).send({
      title: 'Hero tone', imageUrl: '/img/tone.jpg', textTone: 'black',
    });
    expect(created.status).toBe(201);
    expect(created.body.textTone).toBe('black');

    const white = await request.patch(`/api/hero-slides/${created.body.id}`).set('Authorization', `Bearer ${token}`).send({ textTone: 'white' });
    expect(white.body.textTone).toBe('white');
    // 다른 칸만 고치면 글자 색은 그대로
    const other = await request.patch(`/api/hero-slides/${created.body.id}`).set('Authorization', `Bearer ${token}`).send({ title: 'Hero tone 2' });
    expect(other.body.textTone).toBe('white');

    const auto = await request.patch(`/api/hero-slides/${created.body.id}`).set('Authorization', `Bearer ${token}`).send({ textTone: 'auto' });
    expect(auto.body.textTone).toBeNull();

    const list = await request.get('/api/hero-slides');
    expect(list.body.find((s: any) => s.id === created.body.id)).toHaveProperty('textTone', null);
  });

  it('글자 색 — 정해진 값이 아니면 400, 안 보내면 자동(null)', async () => {
    const token = authToken(4, 'ADMIN');
    const bad = await request.post('/api/hero-slides').set('Authorization', `Bearer ${token}`).send({
      title: 'Hero bad', imageUrl: '/img/bad.jpg', textTone: 'red',
    });
    expect(bad.status).toBe(400);
    const plain = await request.post('/api/hero-slides').set('Authorization', `Bearer ${token}`).send({ title: 'Hero plain', imageUrl: '/img/plain.jpg' });
    expect(plain.body.textTone).toBeNull();
  });

  it('DELETE /api/hero-slides/:id — Admin이 삭제', async () => {
    const token = authToken(4, 'ADMIN');
    const res = await request.delete(`/api/hero-slides/${slideId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
  });
});

// 배너 순서(2026-12-10 — 관리자 [히어로 관리]의 ↑↓). 순서 칸 대신 전체 목록을 통째로 보낸다(시리즈 순서와 같은 방식)
describe('히어로 배너 순서', () => {
  const admin = { Authorization: `Bearer ${authToken(4, 'ADMIN')}` };
  const make = (title: string, extra: Record<string, unknown> = {}) =>
    request.post('/api/hero-slides').set(admin).send({ title, imageUrl: `/img/${title}.jpg`, ...extra });
  const titles = async () => (await request.get('/api/hero-slides')).body.map((s: { title: string }) => s.title);
  const reorder = (ids: unknown, headers: Record<string, string> = admin) => request.put('/api/hero-slides/order').set(headers).send({ ids });

  beforeEach(async () => { await cleanDb(); await seedUsers(); });
  afterAll(async () => { await cleanDb(); });

  it('★ 순서를 안 보내면 맨 끝에 붙는다', async () => {
    const a = await make('A');
    const b = await make('B');
    const c = await make('C');
    expect([a.body.order, b.body.order, c.body.order]).toEqual([0, 1, 2]);
    expect(await titles()).toEqual(['A', 'B', 'C']);
  });

  it('★ PUT /order — 받은 순서대로 0,1,2… 로 다시 매기고, 홈(공개 목록)도 그 순서', async () => {
    const a = (await make('A')).body.id;
    const b = (await make('B')).body.id;
    const c = (await make('C')).body.id;
    const r = await reorder([c, a, b]);
    expect(r.status).toBe(200);
    expect(r.body.map((s: { title: string; order: number }) => [s.title, s.order])).toEqual([['C', 0], ['A', 1], ['B', 2]]);
    expect(await titles()).toEqual(['C', 'A', 'B']);
    // 고쳐도 순서는 그대로
    await request.patch(`/api/hero-slides/${a}`).set(admin).send({ title: 'A2' });
    expect(await titles()).toEqual(['C', 'A2', 'B']);
    // 새로 만들면 맨 끝
    await make('D');
    expect(await titles()).toEqual(['C', 'A2', 'B', 'D']);
  });

  it('★ 지금 목록과 다르면 409 — 빠졌거나 · 없는 번호거나 · 겹쳤거나. 순서는 그대로', async () => {
    const a = (await make('A')).body.id;
    const b = (await make('B')).body.id;
    for (const ids of [[b], [b, a, 99999], [b, b], [b, a, a]]) {
      const r = await reorder(ids);
      expect(r.status, JSON.stringify(ids)).toBe(409);
    }
    expect(await titles()).toEqual(['A', 'B']);
    expect((await reorder('a,b')).status).toBe(400);
  });

  it('관리자만 — 작가 403 · 로그인 안 하면 401', async () => {
    const a = (await make('A')).body.id;
    expect((await reorder([a], { Authorization: `Bearer ${authToken(1, 'ARTIST')}` })).status).toBe(403);
    expect((await request.put('/api/hero-slides/order').send({ ids: [a] })).status).toBe(401);
  });

  it('★ 순서 값이 같으면 새로 만든 것이 앞 — 배너를 고쳐도 둘의 순서가 안 뒤바뀐다', async () => {
    const old = (await make('옛 배너', { order: 0 })).body.id;
    const fresh = (await make('새 배너', { order: 0 })).body.id;
    await testPrisma.heroSlide.update({ where: { id: old }, data: { createdAt: new Date('2026-12-04T00:00:00Z') } });
    await testPrisma.heroSlide.update({ where: { id: fresh }, data: { createdAt: new Date('2026-12-10T00:00:00Z') } });
    expect(await titles()).toEqual(['새 배너', '옛 배너']);
    await request.patch(`/api/hero-slides/${old}`).set(admin).send({ description: '고침' });
    await request.patch(`/api/hero-slides/${fresh}`).set(admin).send({ description: '고침' });
    expect(await titles()).toEqual(['새 배너', '옛 배너']);
  });
});

