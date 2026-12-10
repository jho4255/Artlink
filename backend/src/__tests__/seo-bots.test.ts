/**
 * 검색 노출 — 구글이 상세를 그릴 수 있게 `/api` 를 열고(규칙 97), 그 대신 로봇은 통계에서 뺀다 (2026-12-10)
 *
 * 지켜야 하는 것:
 *  ① robots.txt 가 `/api` 를 막지 않는다 — 막으면 구글이 상세를 '찾을 수 없습니다'로 그려 검색에서 뺀다(넉 달 동안 그랬다)
 *  ② API 응답에는 `X-Robots-Tag: noindex` — JSON 이 검색 결과에 뜨지 않게(화면 그리기에는 쓴다)
 *  ③ 검색 로봇(UA)은 조회수(갤러리·공모·전시·커뮤니티 글)·일간 방문자·비회원 둘러보기에 안 들어간다
 *  ④ 사람 브라우저(헤드리스 크롬 포함 — E2E 가 그걸로 잰다)는 그대로 센다
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { request, testPrisma, cleanDb, seedUsers, seedGallery, seedShow, seedExhibition } from './helpers';
import { isBotUserAgent, BOT_UA_RE } from '../lib/bot';

const GOOGLEBOT = 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.204 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

describe('검색 로봇 판정', () => {
  it('구글(스마트폰·URL 검사·GoogleOther)·빙·네이버 Yeti·다음·라이트하우스는 로봇', () => {
    for (const ua of [
      GOOGLEBOT,
      'Mozilla/5.0 (compatible; Google-InspectionTool/1.0)',
      'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; GoogleOther)',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.1938.76 Safari/537.36',
      'Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)',
      'Mozilla/5.0 (compatible; Daumoa/4.0)',
      'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse',
    ]) expect(isBotUserAgent(ua), ua).toBe(true);
  });

  it('사람 브라우저 — 크롬·사파리·네이버 앱·카카오톡 인앱·헤드리스 크롬(E2E)은 로봇이 아니다', () => {
    for (const ua of [
      CHROME,
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      // ⚠️ 'naver' 를 식에 넣으면 네이버 앱 인앱 브라우저(실사용자)가 걸린다
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 NAVER(inapp; search; 2000; 12.6.4)',
      'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 KAKAOTALK 10.9.0',
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.6778.33 Safari/537.36',
      '',
    ]) expect(isBotUserAgent(ua), ua).toBe(false);
    expect(isBotUserAgent(undefined)).toBe(false);
    expect(BOT_UA_RE.flags).toBe('i');
  });
});

describe('robots.txt · API 응답 표시', () => {
  it('① robots.txt 는 `/api` 를 막지 않는다 — 개인 화면만 막는다', async () => {
    const res = await request.get('/robots.txt');
    expect(res.status).toBe(200);
    expect(res.text).not.toMatch(/^Disallow: \/api/m);
    for (const p of ['/mypage', '/messages', '/login', '/auth', '/operations']) expect(res.text).toContain(`Disallow: ${p}\n`);
  });

  it('② API 응답(성공·없는 주소 404 모두)에 X-Robots-Tag: noindex', async () => {
    const ok = await request.get('/api/community/categories');
    expect(ok.status).toBe(200);
    expect(ok.headers['x-robots-tag']).toBe('noindex');
    const missing = await request.get('/api/no-such-thing');
    expect(missing.status).toBe(404);
    expect(missing.headers['x-robots-tag']).toBe('noindex');
    // robots.txt·sitemap 은 API 가 아니다 — 표시를 달지 않는다
    expect((await request.get('/robots.txt')).headers['x-robots-tag']).toBeUndefined();
  });
});

describe('③④ 로봇은 통계에서 뺀다', () => {
  beforeEach(async () => { await cleanDb(); await seedUsers(); });

  it('갤러리·공모·전시 상세 — 구글 봇은 조회수에 안 들어가고, 사람(헤드리스 포함)은 센다', async () => {
    const g = await seedGallery(3);
    const ex = await seedExhibition(g.id);
    const s = await seedShow(g.id);
    for (const path of [`/api/galleries/${g.id}`, `/api/exhibitions/${ex.id}`, `/api/shows/${s.id}`]) {
      const r = await request.get(path).set('User-Agent', GOOGLEBOT);
      expect(r.status, path).toBe(200);   // 내용은 그대로 준다 — 그래야 구글이 화면을 그린다
    }
    expect((await testPrisma.gallery.findUnique({ where: { id: g.id } }))!.viewCount).toBe(0);
    expect((await testPrisma.exhibition.findUnique({ where: { id: ex.id } }))!.viewCount).toBe(0);
    expect((await testPrisma.show.findUnique({ where: { id: s.id } }))!.viewCount).toBe(0);

    await request.get(`/api/exhibitions/${ex.id}`).set('User-Agent', CHROME);
    await request.get(`/api/exhibitions/${ex.id}`).set('User-Agent', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36');
    expect((await testPrisma.exhibition.findUnique({ where: { id: ex.id } }))!.viewCount).toBe(2);
  });

  it('갤러리 없이 연 아트링크 주최 공모도 같다(주인 없음)', async () => {
    const ex = await seedExhibition((await seedGallery(3)).id);
    await testPrisma.exhibition.update({ where: { id: ex.id }, data: { hostType: 'ADMIN', galleryId: null } });
    expect((await request.get(`/api/exhibitions/${ex.id}`).set('User-Agent', GOOGLEBOT)).status).toBe(200);
    expect((await testPrisma.exhibition.findUnique({ where: { id: ex.id } }))!.viewCount).toBe(0);
  });

  it('커뮤니티 글 조회수 — 구글 봇은 counted:false, 사람은 센다', async () => {
    const tab = await testPrisma.postCategory.create({ data: { name: '칼럼', slug: 'tab-col' } });
    const post = await testPrisma.post.create({ data: { authorId: 1, categoryId: tab.id, title: '칼럼 제목', body: '본문' } });
    const bot = await request.post(`/api/community/${post.id}/view`).set('User-Agent', GOOGLEBOT);
    expect(bot.status).toBe(200);
    expect(bot.body).toEqual({ viewCount: 0, counted: false });
    const human = await request.post(`/api/community/${post.id}/view`).set('User-Agent', CHROME);
    expect(human.body).toEqual({ viewCount: 1, counted: true });
  });

  it('일간 방문자 — 구글 봇은 204 만 받고 아무것도 안 남는다', async () => {
    const r = await request.post('/api/visits').set('User-Agent', GOOGLEBOT).send({ visitorId: 'bot-visitor-0000000001' });
    expect(r.status).toBe(204);
    expect(await testPrisma.dailyVisit.count()).toBe(0);
    expect((await request.post('/api/visits').set('User-Agent', CHROME).send({ visitorId: 'human-visitor-000000001' })).status).toBe(204);
    expect(await testPrisma.dailyVisit.count()).toBe(1);
  });

  it('비회원 둘러보기 — 구글 봇은 204 만 받고 아무것도 안 남는다', async () => {
    const body = JSON.stringify({ visitId: 'visit-botbotbotbotbotbot', views: [{ seq: 0, path: '/exhibitions', ms: 4000 }] });
    const r = await request.post('/api/guest-activity').set('User-Agent', GOOGLEBOT).set('Content-Type', 'text/plain;charset=UTF-8').send(body);
    expect(r.status).toBe(204);
    expect(await testPrisma.guestVisit.count()).toBe(0);
    const human = await request.post('/api/guest-activity').set('User-Agent', CHROME).set('Content-Type', 'text/plain;charset=UTF-8')
      .send(JSON.stringify({ visitId: 'visit-humanhumanhuman1', views: [{ seq: 0, path: '/exhibitions', ms: 4000 }] }));
    expect(human.status).toBe(204);
    expect(await testPrisma.guestVisit.count()).toBe(1);
  });
});
