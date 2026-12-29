/**
 * 내용이 바뀐 날 (2026-12-27, 규칙 101) — `Exhibition.contentUpdatedAt` · `Post.contentUpdatedAt` · 사이트맵 lastmod
 *
 * 지켜야 하는 것:
 *  ① 방문자에게 보이는 값이 **실제로 달라졌을 때만** 바뀐다 — 같은 값으로 다시 저장하면 그대로
 *  ② 조회 · 좋아요 · 댓글 · 고정 · 공지 · 시리즈 · 탭 · 지원서 질문 · 전시 종료로는 안 바뀐다
 *  ③ 공고·글을 고치는 새 길이 이 판정을 빠뜨리지 않는다(소스 가드)
 */
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { Prisma } from '@prisma/client';
import { request, testPrisma, authToken, cleanDb, seedUsers, seedGallery, seedExhibition } from './helpers';
import { exhibitionStamp, postStamp, sameContent, EXHIBITION_CONTENT_FIELDS, POST_CONTENT_FIELDS } from '../lib/contentDate';
import { clearSitemapCache } from '../routes/seo';

const auth = (id: number, role: string) => ({ Authorization: `Bearer ${authToken(id, role)}` });
const artist = auth(1, 'ARTIST'), artist2 = auth(2, 'ARTIST'), owner = auth(3, 'GALLERY'), admin = auth(4, 'ADMIN');
const OLD = new Date('2026-01-02T03:04:05.678Z');
const day = (n: number) => { const d = new Date(Date.now() + n * 864e5); d.setUTCHours(0, 0, 0, 0); return d; };
const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const IMG = (n: number) => `/uploads/176200000000${n}-1.jpg`;

beforeEach(async () => { await cleanDb(); await seedUsers(); clearSitemapCache(); });

describe('sameContent · stamp', () => {
  it('★ jsonb 의 키 순서 · 날짜와 날짜 글자 · 없음(null·DbNull)은 같은 것으로 본다', () => {
    expect(sameContent([{ url: 'a', name: 'b', size: 1 }], [{ size: 1, name: 'b', url: 'a' }])).toBe(true);
    expect(sameContent(['a', 'b'], ['b', 'a'])).toBe(false);          // 배열의 순서는 내용이다
    expect(sameContent(OLD, new Date(OLD))).toBe(true);
    expect(sameContent(OLD, OLD.toISOString())).toBe(true);
    expect(sameContent(OLD, '2026-01-03')).toBe(false);
    expect(sameContent(null, Prisma.DbNull)).toBe(true);
    expect(sameContent([{ url: 'a' }], Prisma.DbNull)).toBe(false);
  });

  it('★ 안 보이는 칸·건드리지 않은 칸(undefined)은 날짜를 만들지 않는다', () => {
    expect(exhibitionStamp({ title: 'a' }, { title: 'a' })).toEqual({});
    expect(exhibitionStamp({ title: 'a' }, { title: undefined })).toEqual({});
    expect(exhibitionStamp({}, { customFields: '[]', ended: true })).toEqual({});
    expect(exhibitionStamp({ title: 'a' }, { title: 'b' }).contentUpdatedAt).toBeInstanceOf(Date);
    expect(postStamp({}, { notice: true, pinnedAt: OLD, categoryId: 3, seriesId: 1, likeCount: 9 })).toEqual({});
  });
});

describe('공고', () => {
  let id: number;
  const at = async () => (await testPrisma.exhibition.findUniqueOrThrow({ where: { id } })).contentUpdatedAt.getTime();
  const reset = () => testPrisma.exhibition.update({ where: { id }, data: { contentUpdatedAt: OLD } });
  const patch = (what: string, body: object, who = admin) => request.patch(`/api/exhibitions/${id}/${what}`).set(who).send(body);
  /** 하고 나서 날짜가 바뀌었는가 */
  const moved = async (r: PromiseLike<{ status: number; body: unknown }>) => {
    const res = await r;
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    const now = await at();
    await reset();
    return now !== OLD.getTime();
  };

  beforeEach(async () => {
    const g = await seedGallery();
    id = (await seedExhibition(g.id)).id;
    await testPrisma.exhibition.update({ where: { id }, data: { deadline: day(10), exhibitStartDate: day(40), exhibitDate: day(60), submissionDeadline: day(30), selectionDeadline: day(20) } });
    await reset();
  });

  it('★ 보이는 값을 고치면 바뀌고, 같은 값으로 다시 저장하면 그대로', async () => {
    const files = [{ url: '/uploads/1762000000000-9.pdf', name: '모집 요강.pdf', size: 1200 }];
    const edits: [string, object][] = [
      ['description', { description: '<p>새 <strong>소개</strong></p>' }],
      ['region', { region: 'BUSAN' }],
      ['capacity', { capacity: 7 }],
      ['selection-deadline', { selectionDeadline: day(22).toISOString() }],
      ['submission-deadline', { submissionDeadline: day(33).toISOString() }],
      ['attachments', { attachments: files }],
    ];
    for (const [what, body] of edits) {
      expect(await moved(patch(what, body)), `${what} 를 고쳤다`).toBe(true);
      expect(await moved(patch(what, body)), `${what} 를 같은 값으로 다시`).toBe(false);
    }
    // 제목을 바로 고치는 길은 아트링크 주최만(갤러리 공고는 수정 요청 — 아래)
    await testPrisma.exhibition.update({ where: { id }, data: { hostType: 'ADMIN', contentUpdatedAt: OLD } });
    expect(await moved(patch('title', { title: '새 공고 제목' }))).toBe(true);
    expect(await moved(patch('title', { title: '새 공고 제목' }))).toBe(false);
    expect(await moved(patch('attachments', { attachments: [] }))).toBe(true);
    expect(await moved(patch('attachments', { attachments: [] }))).toBe(false);
  });

  it('★ 조회 · 찜 · 첨부 받기 · 지원 · 지원서 질문으로는 안 바뀐다 (updatedAt 은 조회만으로도 바뀐다)', async () => {
    const before = (await testPrisma.exhibition.findUniqueOrThrow({ where: { id } })).updatedAt.getTime();
    expect(await moved(request.get(`/api/exhibitions/${id}`))).toBe(false);
    await expect.poll(async () => (await testPrisma.exhibition.findUniqueOrThrow({ where: { id } })).viewCount).toBe(1);
    const row = await testPrisma.exhibition.findUniqueOrThrow({ where: { id } });
    expect(row.updatedAt.getTime()).toBeGreaterThan(before);   // 그래서 updatedAt 을 못 쓴다
    expect(row.contentUpdatedAt).toEqual(OLD);
    expect(await moved(request.post('/api/favorites/toggle').set(artist).send({ exhibitionId: id }))).toBe(false);
    expect(await moved(patch('custom-fields', { customFields: [{ id: 'q1', label: '질문', type: 'text', required: false }] }))).toBe(false);
  });

  it('★ 사진 — 넣기·순서 바꾸기·빼기는 바뀌고, 같은 순서를 다시 보내면 그대로 · 상세가 옛 대표 사진을 채우는 것도 그대로', async () => {
    await testPrisma.exhibition.update({ where: { id }, data: { imageUrl: IMG(1), contentUpdatedAt: OLD } });
    expect(await moved(request.get(`/api/exhibitions/${id}`))).toBe(false);
    expect(await moved(request.post(`/api/exhibitions/${id}/images`).set(owner).send({ url: IMG(2) }))).toBe(true);
    const ids = (await testPrisma.exhibitionImage.findMany({ where: { exhibitionId: id }, orderBy: { order: 'asc' } })).map((x) => x.id);
    expect(ids).toHaveLength(2);
    expect(await moved(patch('images/reorder', { orderedIds: ids }, owner))).toBe(false);
    expect(await moved(patch('images/reorder', { orderedIds: [...ids].reverse() }, owner))).toBe(true);
    expect(await moved(request.delete(`/api/exhibitions/${id}/images/${ids[0]}`).set(owner))).toBe(true);
    expect(await moved(request.post(`/api/exhibitions/${id}/promo-photos`).set(owner).send({ url: IMG(3) }))).toBe(true);
    const promo = await testPrisma.promoPhoto.findFirstOrThrow({ where: { exhibitionId: id } });
    expect(await moved(request.delete(`/api/exhibitions/${id}/promo-photos/${promo.id}`).set(owner))).toBe(true);
  });

  it('★ 모집을 마감하면 바뀐다 · 전시 확정과 종료로는 안 바뀐다', async () => {
    const step = (body: object) => request.patch(`/api/operations/${id}/lifecycle`).set(owner).send(body);
    expect(await moved(step({ recruitmentClosed: true }))).toBe(true);
    await testPrisma.exhibition.update({ where: { id }, data: { confirmed: true } });
    expect(await moved(step({ ended: true }))).toBe(false);
  });

  it('★ 승인된 때(처음 보인 때)로 바뀐다 · 승인된 수정 요청은 달라진 것이 있을 때만', async () => {
    await testPrisma.exhibition.update({ where: { id }, data: { status: 'PENDING', contentUpdatedAt: OLD } });
    expect(await moved(request.patch(`/api/approvals/exhibition/${id}`).set(admin).send({ status: 'APPROVED' }))).toBe(true);
    const ask = async (changes: object) => {
      const r = await request.post('/api/approvals/edit-request').set(owner).send({ type: 'EXHIBITION_EDIT', targetId: id, changes });
      expect(r.status).toBeLessThan(300);
      const last = await testPrisma.approvalRequest.findFirstOrThrow({ orderBy: { id: 'desc' } });
      return request.patch(`/api/approvals/edit-request/${last.id}`).set(admin).send({ status: 'APPROVED' });
    };
    expect(await moved(ask({ title: 'Test Exhibition', deadline: day(10).toISOString() }))).toBe(false);
    expect(await moved(ask({ title: '요청으로 바꾼 제목' }))).toBe(true);
  });

  it('운영 갤러리 — 바뀌면 바뀌고 같은 갤러리면 그대로', async () => {
    const g = await testPrisma.gallery.findFirstOrThrow();
    await testPrisma.exhibition.update({ where: { id }, data: { hostType: 'ADMIN', galleryId: null, contentUpdatedAt: OLD } });
    expect(await moved(patch('managers', { galleryIds: [g.id] }))).toBe(true);
    expect(await moved(patch('managers', { galleryIds: [g.id] }))).toBe(false);
  });
});

describe('커뮤니티 글', () => {
  let id: number, tabId: number;
  const DOC = [p('첫 문단'), { type: 'figure', attrs: { src: IMG(1), caption: '사진 설명' } }, { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '소제목' }] }, p('둘째 문단')];
  const at = async () => (await testPrisma.post.findUniqueOrThrow({ where: { id } })).contentUpdatedAt.getTime();
  const reset = () => testPrisma.post.update({ where: { id }, data: { contentUpdatedAt: OLD } });
  const moved = async (r: PromiseLike<{ status: number; body: unknown }>) => {
    const res = await r;
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    const now = await at();
    await reset();
    return now !== OLD.getTime();
  };
  const tab = async (name: string) => (await request.post('/api/community/categories').set(admin).send({ name, writePolicy: 'all', layout: 'card', allowAnonymous: true })).body.id as number;
  const save = (over: object = {}) => request.patch(`/api/community/${id}`).set(artist).send({ title: '글 제목', doc: { type: 'doc', content: DOC }, anonymous: false, categoryId: tabId, ...over });

  beforeEach(async () => {
    tabId = await tab('칼럼');
    const r = await request.post('/api/community').set(artist).send({ title: '글 제목', doc: { type: 'doc', content: DOC }, categoryId: tabId });
    expect(r.status).toBe(201);
    id = r.body.id;
    await reset();
  });

  it('★ 제목·본문·사진·대표 사진·익명을 고치면 바뀌고, 안 고치고 [수정 완료]만 누르면 그대로', async () => {
    expect(await moved(save())).toBe(false);
    expect(await moved(save({ title: '새 제목' }))).toBe(true);
    expect(await moved(save({ title: '새 제목', doc: { type: 'doc', content: [...DOC, p('덧붙인 문단')] } }))).toBe(true);
    const two = { title: '새 제목', doc: { type: 'doc', content: [...DOC, { type: 'figure', attrs: { src: IMG(2) } }] } };
    expect(await moved(save(two))).toBe(true);
    expect(await moved(save({ ...two, cover: IMG(2) }))).toBe(true);
    expect(await moved(save({ ...two, cover: IMG(2) }))).toBe(false);
    expect(await moved(save({ ...two, cover: IMG(2), anonymous: true }))).toBe(true);
  });

  it('★ 문서가 없던 옛 글을 새 편집기로 열어 그대로 올린 것은 고친 게 아니다', async () => {
    await testPrisma.post.update({ where: { id }, data: { doc: Prisma.DbNull, body: '첫 줄\n\n둘째 줄', images: [], contentUpdatedAt: OLD } });
    const draft = await request.post('/api/community/drafts').set(artist).send({ postId: id });
    expect(draft.status, JSON.stringify(draft.body)).toBeLessThan(300);
    expect(await moved(save({ doc: draft.body.doc }))).toBe(false);
    expect((await testPrisma.post.findUniqueOrThrow({ where: { id } })).doc).not.toBeNull();
  });

  it('★ 사진 크기를 바꾸면 고친 글 · 크기를 안 정한 채(null) 다시 올리면 그대로 (2026-12-29)', async () => {
    const figure = (attrs: object) => ({ doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '사진 글' }] }, { type: 'figure', attrs: { src: IMG(1), size: 'text', ...attrs } }] } });
    expect(await moved(save(figure({})))).toBe(true);
    expect(await moved(save(figure({ displayWidth: null })))).toBe(false);
    expect(await moved(save(figure({ displayWidth: 408 })))).toBe(true);
    expect(await moved(save(figure({ displayWidth: 408 })))).toBe(false);
  });

  it('★ 조회 · 좋아요 · 댓글 · 고정 · 공지 · 시리즈 · 탭 옮기기로는 안 바뀐다', async () => {
    const other = await tab('작업일지');
    const s = await request.post('/api/community/series').set(artist).send({ title: '묶음' });
    expect(s.status).toBeLessThan(300);
    const acts: [string, () => PromiseLike<{ status: number; body: unknown }>][] = [
      ['조회', () => request.post(`/api/community/${id}/view`)],
      ['좋아요', () => request.post(`/api/community/${id}/like`).set(artist2)],
      ['댓글', () => request.post(`/api/community/${id}/comments`).set(artist2).send({ body: '잘 읽었습니다' })],
      ['고정', () => request.patch(`/api/community/${id}/pin`).set(admin).send({ pinned: true })],
      ['공지', () => request.patch(`/api/community/${id}/notice`).set(admin).send({ notice: true })],
      ['시리즈', () => request.patch(`/api/community/${id}/series`).set(artist).send({ seriesId: s.body.id })],
      ['탭', () => request.patch(`/api/community/${id}/category`).set(admin).send({ categoryId: other })],
    ];
    for (const [name, act] of acts) expect(await moved(act()), name).toBe(false);
    const row = await testPrisma.post.findUniqueOrThrow({ where: { id } });
    expect([row.viewCount, row.likeCount, row.commentCount, row.notice, row.categoryId, row.seriesId]).toEqual([1, 1, 1, true, other, s.body.id]);
  });
});

describe('사이트맵 lastmod', () => {
  it('★ 공고·글 = 내용이 바뀐 날(시각까지) · 갤러리·전시에는 없다', async () => {
    const g = await seedGallery();
    const ex = await seedExhibition(g.id);
    await testPrisma.exhibition.update({ where: { id: ex.id }, data: { contentUpdatedAt: OLD } });
    const xml = (await request.get('/sitemap.xml')).text;
    expect(xml).toMatch(new RegExp(`/exhibitions/${ex.id}</loc>\\s*<lastmod>2026-01-02T03:04:05\\.678Z</lastmod>`));
    expect(xml).toMatch(new RegExp(`/galleries/${g.id}</loc>\\s*</url>`));
  });

  it('★ 포트폴리오의 updatedAt 은 누가 봐도 안 바뀐다 — 그래서 그대로 싣는다', async () => {
    await testPrisma.portfolio.create({ data: { userId: 1, images: { create: [{ url: IMG(1) }] } } });
    const read = async () => (await testPrisma.portfolio.findUniqueOrThrow({ where: { userId: 1 } })).updatedAt.getTime();
    const before = await read();
    for (const who of [{}, artist, artist2]) expect((await request.get('/api/portfolio/1').set(who)).status).toBe(200);
    expect((await request.get('/api/portfolio').set(artist)).status).toBe(200);
    expect(await read()).toBe(before);
  });
});

describe('★ 소스 가드 — 보이는 칸을 고치는 곳은 모두 판정을 거친다', () => {
  const root = path.join(__dirname, '..');
  const files = ['routes', 'lib', 'middleware'].flatMap((d) => fs.readdirSync(path.join(root, d)).filter((f) => f.endsWith('.ts')).map((f) => path.join(root, d, f)));
  /** `x.update(` 의 괄호 안 전체 */
  const calls = (src: string, re: RegExp) => [...src.matchAll(re)].map((m) => {
    let i = m.index! + m[0].length, depth = 1;
    const from = i;
    for (; depth > 0 && i < src.length; i++) { if (src[i] === '(') depth++; else if (src[i] === ')') depth--; }
    return src.slice(from, i - 1);
  });
  const guard = (model: string, fields: readonly string[], allowed: RegExp[]) => {
    const bad: string[] = [];
    let seen = 0;
    for (const f of files) {
      for (const arg of calls(fs.readFileSync(f, 'utf8'), new RegExp(`\\.${model}\\.(?:update|updateMany|upsert)\\(`, 'g'))) {
        const data = arg.slice(Math.max(0, arg.search(/\bdata\b/)));
        // 칸 이름이 직접 보이거나(`title:` · `{ title, …`), 무엇이 들었는지 안 보이는 덩어리(`...visible` · `data: next`)를 저장하면
        const touches = fields.some((k) => new RegExp(`[{,\\s]${k}\\s*[:,}]`).test(data)) || /data:\s*[a-z]\w*\s*[,}]|\bdata\s*[,}]|\.\.\.(?!\()/.test(data);
        if (!touches) continue;
        seen++;
        if (/\.\.\.stamp|contentChangedNow\(/.test(data) || allowed.some((r) => r.test(data))) continue;
        bad.push(`${path.basename(f)}: ${arg.replace(/\s+/g, ' ').slice(0, 160)}`);
      }
    }
    return { bad, seen };
  };

  it('공고', () => {
    const { bad, seen } = guard('exhibition', EXHIBITION_CONTENT_FIELDS, [
      /\[field\]: true/,                                             // 모집 마감을 '차지'하는 한 줄 — 바로 뒤 update 가 날짜를 적는다(operation.ts)
      /status: 'WITHDRAWN', recruitmentClosed: true/,                // 탈퇴 — 아무도 못 본다
    ]);
    expect(bad).toEqual([]);
    expect(seen).toBeGreaterThan(10);   // 가드가 아무것도 못 찾고 통과하는 일이 없게
  });

  it('글', () => {
    const { bad, seen } = guard('post', POST_CONTENT_FIELDS, []);
    expect(bad).toEqual([]);
    expect(seen).toBeGreaterThanOrEqual(2);
  });
});
