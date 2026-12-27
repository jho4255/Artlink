/**
 * 링크 모음 페이지(`/links`, 2026-12-27, 규칙 102)
 *  - GET /api/link-page          누구나 — 보이기로 둔 것만, 순서대로, `visible` 칸 없이
 *  - GET/PUT /api/admin/link-page  ADMIN — 숨긴 줄까지 · 통째로 저장
 *  - 주소는 https 또는 사이트 안 경로만(공개 페이지의 <a href> 와 첫 HTML 에 그대로 들어간다)
 *  - 첫 HTML 본문(규칙 99)에 같은 링크 · 저장하면 바로 바뀐다
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { request, testPrisma, authToken, cleanDb, seedUsers } from './helpers';
import { DEFAULT_LINKS, LINK_PAGE_KEY, isAllowedLinkUrl } from '../lib/linkPage';
import { clearListBodies, listBody } from '../lib/seoBody';

const adminTok = authToken(4, 'ADMIN');
const artistTok = authToken(1, 'ARTIST');
const put = (items: unknown) => request.put('/api/admin/link-page').set('Authorization', `Bearer ${adminTok}`).send({ items });

describe('링크 모음 페이지', () => {
  beforeEach(async () => {
    await cleanDb();
    await seedUsers();
    await testPrisma.appSetting.deleteMany({ where: { key: LINK_PAGE_KEY } });
    clearListBodies();
  });

  it('저장한 적이 없으면 처음 목록(사이트 둘 + SNS 넷)이 순서대로 — 방문자 응답에 visible 칸은 없다', async () => {
    const r = await request.get('/api/link-page');
    expect(r.status).toBe(200);
    expect(r.body.items.map((l: { url: string }) => l.url)).toEqual(DEFAULT_LINKS.map((l) => l.url));
    expect(r.body.items[0]).toEqual({ label: '아트링크 홈페이지', url: '/', highlight: true });
    expect(r.body.items.some((l: Record<string, unknown>) => 'visible' in l)).toBe(false);
  });

  it('관리자만 고친다 — 비로그인 401 · 작가 403', async () => {
    expect((await request.get('/api/admin/link-page')).status).toBe(401);
    expect((await request.get('/api/admin/link-page').set('Authorization', `Bearer ${artistTok}`)).status).toBe(403);
    expect((await request.put('/api/admin/link-page').set('Authorization', `Bearer ${artistTok}`).send({ items: [] })).status).toBe(403);
  });

  it('저장하면 순서 그대로 · 숨긴 줄은 방문자에게 안 보이고 관리자에겐 보인다', async () => {
    const items = [
      { label: '네이버 블로그', url: 'https://blog.naver.com/artlink_cc', highlight: false, visible: true },
      { label: '끝난 이벤트', url: '/community/1', highlight: true, visible: false },
      { label: '  공모 보기  ', url: ' /exhibitions ', highlight: true, visible: true },
    ];
    const r = await put(items);
    expect(r.status).toBe(200);
    expect(r.body.items[2]).toEqual({ label: '공모 보기', url: '/exhibitions', highlight: true, visible: true });   // 앞뒤 공백은 뗀다

    const pub = await request.get('/api/link-page');
    expect(pub.body.items.map((l: { label: string }) => l.label)).toEqual(['네이버 블로그', '공모 보기']);
    const adm = await request.get('/api/admin/link-page').set('Authorization', `Bearer ${adminTok}`);
    expect(adm.body.items).toHaveLength(3);
    expect(adm.body.items[1].visible).toBe(false);
  });

  it('빈 목록도 저장된다(전부 지움) — 기본 목록으로 되돌아가지 않는다', async () => {
    expect((await put([])).status).toBe(200);
    expect((await request.get('/api/link-page')).body.items).toEqual([]);
  });

  it.each([
    ['javascript:alert(1)'], ['data:text/html,<b>x</b>'], ['http://x.com/artlink_cc'], ['//evil.com/path'], ['/\\evil.com'],
    ['instagram.com/artlink.cc'], ['https://'], ['https://user:pw@evil.com'], ['https://exa mple.com'], [''],
  ])('주소 %j 는 받지 않는다(400 · 몇 번째 줄인지)', async (url) => {
    const r = await put([{ label: '정상', url: '/', highlight: false, visible: true }, { label: '나쁜 주소', url, highlight: false, visible: true }]);
    expect(r.status).toBe(400);
    expect(r.body.error).toContain('2번째 링크');
    expect((await request.get('/api/link-page')).body.items).toHaveLength(DEFAULT_LINKS.length);   // 저장 안 됨
  });

  it('버튼 글자 비움 · 41자 · 31개는 400', async () => {
    expect((await put([{ label: '  ', url: '/', highlight: false, visible: true }])).status).toBe(400);
    expect((await put([{ label: '가'.repeat(41), url: '/', highlight: false, visible: true }])).status).toBe(400);
    const many = Array.from({ length: 31 }, (_, i) => ({ label: `링크 ${i}`, url: '/', highlight: false, visible: true }));
    expect((await put(many)).status).toBe(400);
    expect((await put(many.slice(0, 30))).status).toBe(200);
  });

  it('저장된 값이 깨져 있으면 기본 목록(페이지가 비지 않게)', async () => {
    await testPrisma.appSetting.create({ data: { key: LINK_PAGE_KEY, value: '{not json' } });
    expect((await request.get('/api/link-page')).body.items).toHaveLength(DEFAULT_LINKS.length);
    await testPrisma.appSetting.update({ where: { key: LINK_PAGE_KEY }, data: { value: JSON.stringify([{ label: 'x', url: 'javascript:1' }]) } });
    expect((await request.get('/api/link-page')).body.items).toHaveLength(DEFAULT_LINKS.length);
  });

  it('첫 HTML 본문(규칙 99)에 보이는 링크만 · 글자는 이스케이프 · 저장하면 바로 바뀐다', async () => {
    const first = await listBody('/links', '링크', '설명');
    expect(first).toContain('href="https://www.instagram.com/artlink.cc"');

    await put([
      { label: '<script>alert(1)</script>', url: '/exhibitions', highlight: true, visible: true },
      { label: '숨김', url: 'https://hidden.example.com', highlight: false, visible: false },
    ]);
    const html = await listBody('/links', '링크', '설명');
    expect(html).toContain('href="/exhibitions"');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('hidden.example.com');
  });

  it('주소 규칙 단위 확인', () => {
    for (const ok of ['/', '/exhibitions?scope=open', 'https://artlink.cc/', 'https://www.threads.com/@artlink.cc']) expect(isAllowedLinkUrl(ok)).toBe(true);
    for (const bad of ['//x.com', 'ftp://x.com', 'mailto:a@b.c', 'HTTPS://', 'tel:010']) expect(isAllowedLinkUrl(bad)).toBe(false);
  });
});
