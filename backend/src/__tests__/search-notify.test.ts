/**
 * 네이버 자동 알림(IndexNow) · 없는 글 404 · RSS (2026-12-27, 규칙 101)
 *
 * 지켜야 하는 것:
 *  ① 실서버가 아니면 **절대** 보내지 않는다
 *  ② 공개된 공고·칼럼만 — 심사 중·익명·다른 탭·쓰던 글은 보내지 않는다. 수정은 내용이 바뀐 때만
 *  ③ 네이버가 느리거나 죽어도 저장은 그대로 · 실패는 로그
 *  ④ 지운 글은 404 — 그 사이 서버가 기억해 둔 옛 화면을 주지 않는다 · 우리 앱에만 예전처럼 200
 *  ⑤ RSS 에 비회원이 못 보는 글이 새지 않는다
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import supertest from 'supertest';
import bcrypt from 'bcryptjs';
import { request, testPrisma, authToken, cleanDb, seedUsers, seedGallery, seedExhibition } from './helpers';
import prisma from '../lib/prisma';
import logger from '../lib/logger';
import { flushIndexNow, INDEXNOW_KEY } from '../lib/indexNow';
import { createSeoHandler, clearSeoCache, SEO_MARKER_START, SEO_MARKER_END } from '../lib/seoMeta';
import { clearSitemapCache } from '../routes/seo';

const auth = (id: number, role: string) => ({ Authorization: `Bearer ${authToken(id, role)}` });
const artist = auth(1, 'ARTIST'), artist2 = auth(2, 'ARTIST'), owner = auth(3, 'GALLERY'), admin = auth(4, 'ADMIN');
const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const BASE = 'https://artlink.cc';
const future = (n: number) => new Date(Date.now() + n * 864e5).toISOString();

const TEMPLATE = `<html><head>${SEO_MARKER_START}<title>기본</title>${SEO_MARKER_END}</head><body><div id="root"></div></body></html>`;
const site = express();
for (const [route, kind] of [['/exhibitions/:id', 'exhibition'], ['/community/:id', 'post'], ['/galleries/:id', 'gallery']] as const) {
  site.get(route, createSeoHandler(kind, () => TEMPLATE));
}
site.get('/{*path}', (_q, r) => { r.send('FALLBACK'); });
const page = (url: string, ua = 'Mozilla/5.0 (Windows NT 10.0) Chrome/140') => supertest(site).get(url).set('User-Agent', ua);

/** 테스트에서는 바깥으로 아무것도 안 나간다 — 나갔을 요청을 적어 둔다 */
let sent: { url: string; body: { host: string; key: string; keyLocation: string; urlList: string[] } }[] = [];
let reply: () => Promise<Response>;
const ENV = ['NODE_ENV', 'RENDER', 'IS_PULL_REQUEST', 'INDEXNOW'] as const;
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
const production = (over: Partial<Record<(typeof ENV)[number], string>> = {}) => Object.assign(process.env, { NODE_ENV: 'production', RENDER: 'true', ...over });
/** 뒤에서 도는 '공개인가' 확인이 끝나기를 기다렸다가 보낸다 → 보낸 경로들 */
async function announced(): Promise<string[]> {
  await new Promise((r) => setTimeout(r, 60));
  await flushIndexNow();
  const urls = sent.flatMap((s) => s.body.urlList).map((u) => u.replace(BASE, ''));
  sent = [];
  return urls;
}

beforeEach(async () => {
  await cleanDb(); await seedUsers(); clearSeoCache(); clearSitemapCache();
  sent = [];
  reply = async () => new Response('', { status: 200 });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init.body)) });
    return reply();
  }));
});
afterEach(async () => {
  await flushIndexNow();
  for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  vi.unstubAllGlobals(); vi.restoreAllMocks(); clearSeoCache(); clearSitemapCache();
});

const tab = async (name: string) => (await request.post('/api/community/categories').set(admin).send({ name, writePolicy: 'all', layout: 'card', allowAnonymous: true })).body.id as number;
const write = async (categoryId: number, over: object = {}) => {
  const r = await request.post('/api/community').set(artist).send({ title: '칼럼 제목', doc: { type: 'doc', content: [p('첫 문단')] }, categoryId, ...over });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id as number;
};
const hosted = async (title = '아트링크 공모') => {
  const r = await request.post('/api/exhibitions/hosted').set(admin).send({
    title, type: 'GROUP', deadlineStart: future(-1), deadline: future(20), selectionDeadline: future(25), submissionDeadline: future(30),
    exhibitStartDate: future(40), exhibitDate: future(60), capacity: 5, region: 'SEOUL', description: '소개', galleryIds: [],
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id as number;
};

describe('① 보내는 곳', () => {
  it('★ 로컬·테스트·미리보기 배포·끄개에서는 보내지 않는다 (운영 모드로 띄운 로컬 포함)', async () => {
    const cases: Partial<Record<(typeof ENV)[number], string>>[] = [
      { NODE_ENV: 'test' }, { NODE_ENV: 'development' },
      { NODE_ENV: 'production', RENDER: '' },                                  // 이 PC 에서 배포용 빌드를 띄워 볼 때
      { NODE_ENV: 'production', RENDER: 'true', IS_PULL_REQUEST: 'true' },
      { NODE_ENV: 'production', RENDER: 'true', INDEXNOW: 'off' },
    ];
    for (const c of cases) {
      for (const k of ENV) delete process.env[k];
      Object.assign(process.env, c);
      await hosted();
      expect(await announced(), JSON.stringify(c)).toEqual([]);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('★ 여러 번 고쳐도 한 번에 모아 보낸다 — 규격대로(host·key·keyLocation·urlList) · 키 파일이 열린다', async () => {
    production();
    const id = await hosted();
    for (const t of ['제목 1', '제목 2', '제목 3']) await request.patch(`/api/exhibitions/${id}/title`).set(admin).send({ title: t });
    await new Promise((r) => setTimeout(r, 60));
    await flushIndexNow();
    expect(sent).toEqual([{
      url: 'https://searchadvisor.naver.com/indexnow',
      body: { host: 'artlink.cc', key: INDEXNOW_KEY, keyLocation: `${BASE}/${INDEXNOW_KEY}.txt`, urlList: [`${BASE}/exhibitions/${id}`] },
    }]);
    const key = await request.get(`/${INDEXNOW_KEY}.txt`);
    expect([key.status, key.text]).toEqual([200, INDEXNOW_KEY]);
    expect(key.headers['content-type']).toContain('text/plain');
  });
});

describe('② 무엇을', () => {
  it('★ 갤러리 공고 — 심사 중엔 안 보내고, 승인하면 보낸다 · 고치면 · 같은 값이면 안 · 지우면', async () => {
    production();
    const g = await seedGallery();
    const id = (await seedExhibition(g.id)).id;
    await testPrisma.exhibition.update({ where: { id }, data: { status: 'PENDING' } });
    const describeIt = (description: string) => request.patch(`/api/exhibitions/${id}/description`).set(owner).send({ description });

    expect((await describeIt('심사 중에 고친 소개')).status).toBe(200);
    expect(await announced()).toEqual([]);
    await request.patch(`/api/approvals/exhibition/${id}`).set(admin).send({ status: 'APPROVED' });
    expect(await announced()).toEqual([`/exhibitions/${id}`]);
    await describeIt('승인 뒤 고친 소개');
    expect(await announced()).toEqual([`/exhibitions/${id}`]);
    await describeIt('승인 뒤 고친 소개');
    await request.get(`/api/exhibitions/${id}`);
    await request.post('/api/favorites/toggle').set(artist).send({ exhibitionId: id });
    expect(await announced()).toEqual([]);
    expect((await request.delete(`/api/exhibitions/${id}`).set(owner)).status).toBe(200);
    expect(await announced()).toEqual([`/exhibitions/${id}`]);
  });

  it('★ 심사 중에 지우거나 거절하면 보내지 않는다 · 공개된 것을 내리면 보낸다', async () => {
    production();
    const g = await seedGallery();
    const [a, b, c] = [(await seedExhibition(g.id)).id, (await seedExhibition(g.id)).id, (await seedExhibition(g.id)).id];
    await testPrisma.exhibition.updateMany({ where: { id: { in: [a, b] } }, data: { status: 'PENDING' } });
    await request.delete(`/api/exhibitions/${a}`).set(owner);
    const reject = (id: number) => request.patch(`/api/approvals/exhibition/${id}`).set(admin).send({ status: 'REJECTED', rejectReason: '사유' });
    await reject(b);
    expect(await announced()).toEqual([]);
    await reject(c);
    expect(await announced()).toEqual([`/exhibitions/${c}`]);
  });

  it('★ 갤러리를 지우거나 · 거절하거나 · 주인이 탈퇴하면 공개돼 있던 공고만 보낸다', async () => {
    production();
    const make = async () => {
      const g = await testPrisma.gallery.create({ data: { name: 'G', address: 'x', phone: 'x', description: 'x', region: 'SEOUL', ownerName: 'x', status: 'APPROVED', ownerId: 3 } });
      const open = (await seedExhibition(g.id)).id;
      await testPrisma.exhibition.update({ where: { id: (await seedExhibition(g.id)).id }, data: { status: 'PENDING' } });
      return { g: g.id, open };
    };
    const a = await make();
    expect((await request.delete(`/api/galleries/${a.g}`).set(owner)).status).toBe(200);
    expect(await announced()).toEqual([`/exhibitions/${a.open}`]);

    const b = await make();
    await request.patch(`/api/approvals/gallery/${b.g}`).set(admin).send({ status: 'REJECTED', rejectReason: '사유' });
    expect(await announced()).toEqual([`/exhibitions/${b.open}`]);
    await request.patch(`/api/approvals/gallery/${b.g}`).set(admin).send({ status: 'APPROVED' });
    expect(await announced()).toEqual([`/exhibitions/${b.open}`]);

    await testPrisma.user.update({ where: { id: 3 }, data: { password: await bcrypt.hash('pw-123456', 4), provider: 'LOCAL' } });
    const gone = await request.delete('/api/auth/me').set(owner).send({ password: 'pw-123456', acknowledge: true });
    expect(gone.status, JSON.stringify(gone.body)).toBe(200);
    expect(await announced()).toEqual([`/exhibitions/${b.open}`]);
  });

  it('★ 칼럼 — 올리면·고치면·지우면 · 다른 탭·익명·쓰던 글·좋아요·댓글은 안 · 칼럼 탭으로 옮기면 보낸다', async () => {
    production();
    const column = await tab('칼럼'), diary = await tab('작업일지');
    const id = await write(column);
    expect(await announced()).toEqual([`/community/${id}`]);

    const other = await write(diary), anon = await write(column, { anonymous: true });
    await request.post('/api/community/drafts').set(artist).send({ postId: null });
    await request.post(`/api/community/${id}/like`).set(artist2);
    await request.post(`/api/community/${id}/comments`).set(artist2).send({ body: '잘 읽었습니다' });
    await request.post(`/api/community/${id}/view`);
    await request.patch(`/api/community/${id}/pin`).set(admin).send({ pinned: true });
    expect(await announced()).toEqual([]);

    const save = (title: string) => request.patch(`/api/community/${id}`).set(artist).send({ title, doc: { type: 'doc', content: [p('첫 문단')] }, categoryId: column, anonymous: false });
    await save('칼럼 제목');
    expect(await announced()).toEqual([]);
    await save('고친 제목');
    expect(await announced()).toEqual([`/community/${id}`]);

    await request.patch(`/api/community/${other}/category`).set(admin).send({ categoryId: column });
    expect(await announced()).toEqual([`/community/${other}`]);

    for (const x of [id, anon]) expect((await request.delete(`/api/community/${x}`).set(artist)).status).toBe(200);
    expect(await announced()).toEqual([`/community/${id}`]);

    await request.patch(`/api/community/categories/${column}`).set(admin).send({ active: false });   // 숨긴 탭
    await request.delete(`/api/community/${other}`).set(artist);
    expect(await announced()).toEqual([]);
  });
});

describe('③ 네이버가 이상해도', () => {
  it('★ 거절·끊김·대답 없음 — 저장은 곧바로 끝나고 로그만 남는다', async () => {
    production();
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined as never);
    for (const [what, r] of [
      ['거절(422)', async () => new Response('', { status: 422 })],
      ['끊김', async () => { throw new TypeError('fetch failed'); }],
    ] as [string, () => Promise<Response>][]) {
      reply = r;
      await hosted(what);
      await announced();
      expect(warn.mock.calls.filter(([c]) => c === 'IndexNow'), what).toHaveLength(1);
      warn.mockClear();
    }
    let answer = () => {};
    reply = () => new Promise((r) => { answer = () => r(new Response('')); });   // 대답이 없는 동안
    const id = await hosted('대답 없음');
    await new Promise((r) => setTimeout(r, 60));
    void flushIndexNow();
    const t0 = Date.now();
    expect((await request.patch(`/api/exhibitions/${id}/title`).set(admin).send({ title: '그 사이 고친 제목' })).status).toBe(200);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect((fetch as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls.slice(-1)[0][1].signal).toBeInstanceOf(AbortSignal);   // 5초 뒤 스스로 끊는다
    answer();
    reply = async () => new Response('');
  });

  it('알릴 주소를 정하다 DB 가 실패해도 저장은 그대로', async () => {
    production();
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined as never);
    vi.spyOn(prisma.exhibition, 'findMany').mockRejectedValue(new Error('DB 끊김') as never);
    await hosted();
    expect(await announced()).toEqual([]);
    expect(warn.mock.calls.some(([c]) => c === 'IndexNow')).toBe(true);
  });
});

describe('④ 없는 글은 404', () => {
  it('★ 지운 공고·글 — 방금 전까지 기억해 둔 화면이 있어도 404 · 화면은 그대로 뜬다(SPA) · 저장하지 않는다', async () => {
    const g = await seedGallery();
    const ex = (await seedExhibition(g.id)).id;
    const post = await write(await tab('칼럼'));
    expect([(await page(`/exhibitions/${ex}`)).status, (await page(`/community/${post}`)).status]).toEqual([200, 200]);
    await request.delete(`/api/exhibitions/${ex}`).set(owner);
    await request.delete(`/api/community/${post}`).set(artist);
    for (const url of [`/exhibitions/${ex}`, `/community/${post}`, '/exhibitions/999999', '/community/999999']) {
      const r = await page(url);
      expect([url, r.status]).toEqual([url, 404]);
      expect(r.text).toBe(TEMPLATE);
      expect(r.headers['cache-control']).toBe('no-store');
    }
  });

  it('★ 심사 중인 공고도 없는 것과 똑같이 404 — 승인하면 기다리지 않고 200', async () => {
    const g = await seedGallery();
    const id = (await seedExhibition(g.id)).id;
    await testPrisma.exhibition.update({ where: { id }, data: { status: 'PENDING' } });
    const [pending, missing] = [await page(`/exhibitions/${id}`), await page('/exhibitions/999999')];
    expect([pending.status, pending.text]).toEqual([missing.status, missing.text]);
    await request.patch(`/api/approvals/exhibition/${id}`).set(admin).send({ status: 'APPROVED' });
    const now = await page(`/exhibitions/${id}`);
    expect(now.status).toBe(200);
    expect(now.text).toContain('Test Exhibition');
    // 고친 것도 기다리지 않는다
    await request.patch(`/api/exhibitions/${id}/description`).set(owner).send({ description: '방금 고친 소개' });
    expect((await page(`/exhibitions/${id}`)).text).toContain('방금 고친 소개');
  });

  it('★ 200 은 우리 앱만 — 4xx 면 앱 껍데기가 오프라인 화면으로 바꾼다 · 남의 앱 안 브라우저·일반 브라우저·검색 로봇은 404', async () => {
    const webview = 'Mozilla/5.0 (Linux; Android 15; Pixel 7 Build/AP4A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36';
    const app = [
      page('/exhibitions/999999', `${webview} ArtLinkApp/1`),                                       // 앱이 바로 연 화면
      page('/exhibitions/999999', webview).set('X-Requested-With', 'cc.artlink.app'),               // 서비스워커를 거친 화면 — UA 에 앱 이름이 없다
      page('/community/999999', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 ArtLinkApp/1'),
    ];
    for (const r of await Promise.all(app)) expect(r.status).toBe(200);
    const others: [string, string, string?][] = [
      ['PC 크롬', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'],
      ['안드로이드 크롬', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'],
      ['아이폰 사파리', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'],
      ['Googlebot 스마트폰', 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'],
      ['Yeti', 'Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)'],
      ['카카오톡', `${webview};KAKAOTALK 2511400`, 'com.kakao.talk'],
      ['네이버 앱', `${webview} NAVER(inapp; search; 2000; 12.10.1)`, 'com.nhn.android.search'],
      ['다른 앱', webview],
    ];
    for (const [who, ua, from] of others) {
      for (const url of ['/exhibitions/999999', '/community/999999']) {
        const r = await (from ? page(url, ua).set('X-Requested-With', from) : page(url, ua));
        expect(r.status, `${who} ${url}`).toBe(404);
      }
    }
  });

  it('★ DB 를 못 읽었거나 · SEO 를 껐거나 · 글 번호가 아니면 404 가 아니다', async () => {
    vi.spyOn(prisma.exhibition, 'findFirst').mockRejectedValue(new Error('DB 끊김') as never);
    expect((await page('/exhibitions/1')).status).toBe(200);
    vi.restoreAllMocks();
    expect((await page('/community/write')).status).toBe(200);
    process.env.SEO_META = 'off';
    try { expect((await page('/exhibitions/999999')).status).toBe(200); } finally { delete process.env.SEO_META; }
  });
});

describe('⑤ RSS', () => {
  const rss = async () => request.get('/rss.xml').buffer(true).parse((res, cb) => { let d = ''; res.setEncoding('utf8'); res.on('data', (c) => { d += c; }); res.on('end', () => cb(null, d)); });
  const itemsOf = (xml: string) => [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
  const tag = (item: string, name: string) => item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1];

  it('★ 공개된 공고·칼럼을 최신순으로 — 심사 중·익명·다른 탭은 없다 · 새로 올리면 바로 들어간다', async () => {
    const g = await seedGallery();
    const ex = (await seedExhibition(g.id)).id;
    await testPrisma.exhibition.update({ where: { id: ex }, data: { createdAt: new Date('2026-05-01T00:00:00Z'), reviewedAt: new Date('2026-05-03T00:00:00Z'), title: 'A & B <공모>' } });
    await testPrisma.exhibition.update({ where: { id: (await seedExhibition(g.id)).id }, data: { status: 'PENDING', title: '심사 중 공고' } });
    const column = await tab('칼럼');
    const first = await write(column, { title: '첫 칼럼' });
    await write(column, { title: '익명 칼럼', anonymous: true });
    await write(await tab('작업일지'), { title: '다른 탭 글' });

    const r = await rss();
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('application/rss+xml');
    const xml = String(r.body);
    const items = itemsOf(xml);
    expect(items.map((i) => tag(i, 'link'))).toEqual([`${BASE}/community/${first}`, `${BASE}/exhibitions/${ex}`]);
    expect(items.map((i) => tag(i, 'guid'))).toEqual(items.map((i) => tag(i, 'link')));
    expect(tag(items[1], 'title')).toBe('A &amp; B &lt;공모&gt;');
    expect(tag(items[1], 'pubDate')).toBe('Sun, 03 May 2026 00:00:00 GMT');   // 승인된 날
    expect(tag(items[1], 'description')).toContain('테스트 공모입니다');
    expect(xml).not.toMatch(/심사 중 공고|익명 칼럼|다른 탭 글/);

    const second = await write(column, { title: '둘째 칼럼' });
    expect(itemsOf(String((await rss()).body)).map((i) => tag(i, 'link'))[0]).toBe(`${BASE}/community/${second}`);
  });

  it('★★ 회원만 읽는 칼럼은 앞부분만 — 숨긴 글·연락처·숨은 정원이 새지 않는다', async () => {
    const column = await tab('칼럼');
    await write(column, { doc: { type: 'doc', content: [p('공개 문단'), p('숨김 하나'), p('숨김 둘'), p('숨김 셋'), p('숨김 넷')].flatMap((x, i) => (i === 0 ? [x, p('공개 둘')] : [x])) } });
    const g = await seedGallery();
    await testPrisma.gallery.update({ where: { id: g.id }, data: { phone: '02-987-6543', email: 'secret@test.com' } });
    await testPrisma.exhibition.update({ where: { id: (await seedExhibition(g.id)).id }, data: { capacity: 9, capacityMask: 'ONE' } });
    expect((await request.put('/api/admin/dev-settings').set(admin).send({ columnMembersOnly: true })).status).toBe(200);
    clearSitemapCache();
    const xml = String((await rss()).body);
    expect(xml).toContain('공개 문단');
    expect(xml).not.toMatch(/숨김 셋|숨김 넷|02-987|secret@/);
    expect(xml).toContain('모집 인원 0명');
  });

  it('★★ [회원만 읽기]를 켜거나 탭을 숨기면 기억해 둔 전문이 더 나가지 않는다 — RSS 와 글의 첫 HTML 모두 바로', async () => {
    const column = await tab('칼럼');
    const id = await write(column, { title: '긴 칼럼', doc: { type: 'doc', content: ['하나', '둘', '셋', '넷', '숨길 다섯', '숨길 여섯', '숨길 일곱', '숨길 여덟'].map(p) } });
    // 본문만 본다 — 공유 미리보기의 한 줄 요약(description)은 회원만 읽기에서도 그대로 둔다(규칙 95)
    const html = async () => (await page(`/community/${id}`)).text.split('id="seo-body"')[1] ?? '';
    const feed = async () => String((await rss()).body);
    for (const get of [feed, html]) expect(await get()).toContain('숨길 여덟');       // 아직 누구나 읽는다 — 여기서 기억한다
    expect((await request.put('/api/admin/dev-settings').set(admin).send({ columnMembersOnly: true })).status).toBe(200);
    for (const get of [feed, html]) { const out = await get(); expect(out).toContain('긴 칼럼'); expect(out).not.toContain('숨길 여덟'); }
    expect((await request.patch(`/api/community/categories/${column}`).set(admin).send({ active: false })).status).toBe(200);
    expect(await feed()).not.toContain('긴 칼럼');
    expect((await request.patch(`/api/community/categories/${column}`).set(admin).send({ active: true })).status).toBe(200);
    expect(await feed()).toContain('긴 칼럼');
    expect((await request.delete(`/api/community/categories/${column}`).set(admin)).status).toBe(200);
    expect(await feed()).not.toContain('긴 칼럼');
  });

  it('★ XML 이 깨지지 않는다 — 제어 문자·짝 잃은 서로게이트는 지우고 이모지는 남긴다 · DB 가 실패하면 빈 RSS 대신 503', async () => {
    const id = await hosted('정상');
    await testPrisma.exhibition.update({ where: { id }, data: { description: 'a\u0008b\u001fc 🎨 끝' } });
    clearSitemapCache();
    expect(tag(itemsOf(String((await rss()).body))[0], 'description')).toContain('abc 🎨 끝');
    clearSitemapCache();
    vi.spyOn(prisma.exhibition, 'findMany').mockRejectedValue(new Error('DB 끊김') as never);
    expect((await rss()).status).toBe(503);
    vi.restoreAllMocks();
    expect((await rss()).status).toBe(200);   // 실패를 기억하지 않는다
  });
});

describe('홈 본문', () => {
  it('★ 모집 중인 공고는 전부 — 열 개가 넘어도', async () => {
    const g = await seedGallery();
    const ids: number[] = [];
    for (let i = 0; i < 14; i++) ids.push((await seedExhibition(g.id)).id);
    const app = express();
    app.get('/', createSeoHandler('page', () => TEMPLATE));
    const html = (await supertest(app).get('/')).text;
    for (const id of ids) expect(html).toContain(`<a href="/exhibitions/${id}">`);
  });
});
