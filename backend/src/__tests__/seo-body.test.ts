/**
 * 처음 보내는 HTML 에 본문 넣기 (2026-12-19, 규칙 99) — 로봇이 받는 첫 HTML 의 `#root` 가 비어 있지 않게.
 *
 * 지켜야 하는 것:
 *  ① 비회원이 그 화면에서 보는 글이 들어 있다 · React 가 지울 자리(`#root`) 안에 · 누구에게나 같은 HTML
 *  ② ⚠️ 비회원에게 안 보이는 것은 없다 — 회원만 읽는 칼럼의 뒷부분, 익명 글쓴이, 연락처·주소, 가격, 숨은 정원, 미승인
 *  ③ 사용자가 쓴 값이 태그가 되지 않는다(서식 있는 글은 허용 목록만)
 *  ④ 실패해도 제목·설명은 나간다 · 끄개 SEO_BODY=off
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import supertest from 'supertest';
import { request, testPrisma, cleanDb, seedUsers, seedGallery, seedExhibition, seedShow, authToken } from './helpers';
import prisma from '../lib/prisma';
import { createSeoHandler, clearSeoCache, SEO_MARKER_START, SEO_MARKER_END, PAGE_PATHS } from '../lib/seoMeta';
import { injectBody, ROOT_EMPTY } from '../lib/seoBody';
import { clearSitemapCache } from '../routes/seo';

const TEMPLATE =
  `<!doctype html><html lang="ko"><head>${SEO_MARKER_START}<title>ArtLink</title>${SEO_MARKER_END}</head>` +
  `<body>${ROOT_EMPTY}<script type="module" src="/assets/index-x.js"></script></body></html>`;

const app = express();
const load = () => TEMPLATE;
for (const p of PAGE_PATHS) app.get(p, createSeoHandler('page', load));
app.get('/exhibitions/:id', createSeoHandler('exhibition', load));
app.get('/galleries/:id', createSeoHandler('gallery', load));
app.get('/shows/:id', createSeoHandler('show', load));
app.get('/community/:id', createSeoHandler('post', load));
app.get('/portfolio/:id', createSeoHandler('portfolio', load));
app.get('/{*path}', (_q, r) => { r.send('FALLBACK'); });
const agent = supertest(app);
const html = async (path: string) => (await agent.get(path)).text;
/** `#seo-body` 안쪽만 */
const bodyOf = (h: string) => h.match(/<main id="seo-body"[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? '';

const auth = (id: number, role: string) => ({ Authorization: `Bearer ${authToken(id, role)}` });
const admin = auth(4, 'ADMIN');
const p = (text: string, marks?: unknown[]) => ({ type: 'paragraph', content: [{ type: 'text', text, ...(marks ? { marks } : {}) }] });
/** 목록 카드·공유 미리보기의 요약(앞 140자)은 회원만 읽는 글도 그대로 보여 준다(규칙 95 ⑤) — 숨긴 글이 거기 들지 않게 첫 문단을 길게 */
const LEDE = '가나다라마바사아자차 '.repeat(16);
const IMG1 = '/uploads/1762000000000-111.jpg';
const IMG2 = '/uploads/1762000000001-222.jpg';
async function tab(name: string) {
  const r = await request.post('/api/community/categories').set(admin).send({ name, writePolicy: 'all', layout: 'card', allowAnonymous: true });
  expect(r.status).toBe(201);
  return r.body.id as number;
}
async function write(categoryId: number, title: string, content: unknown[], extra = {}) {
  const r = await request.post('/api/community').set(auth(1, 'ARTIST')).send({ title, doc: { type: 'doc', content }, categoryId, ...extra });
  expect(r.status).toBe(201);
  return r.body.id as number;
}

beforeEach(async () => { await cleanDb(); await seedUsers(); clearSeoCache(); delete process.env.SEO_BODY; });
afterEach(() => { vi.restoreAllMocks(); delete process.env.SEO_BODY; clearSeoCache(); });

describe('injectBody', () => {
  it('★ 빈 #root 안에 넣는다 — 앱 스크립트·제목은 그대로, `$&` 같은 글자도 그대로', () => {
    const out = injectBody(TEMPLATE, "<p>값 $& $1 $` $'</p>");
    expect(out).toContain("<main id=\"seo-body\" style=\"max-height:0;overflow:hidden\"><p>값 $& $1 $` $'</p></main></div><script type=\"module\" src=\"/assets/index-x.js\">");
    expect(out.startsWith(TEMPLATE.slice(0, TEMPLATE.indexOf(ROOT_EMPTY)))).toBe(true);
    expect(out.match(/id="root"/g)).toHaveLength(1);
  });

  it('본문이 없거나 자리가 없으면 받은 그대로 · 끄개', () => {
    expect(injectBody(TEMPLATE, null)).toBe(TEMPLATE);
    expect(injectBody('<div id="app"></div>', '<p>x</p>')).toBe('<div id="app"></div>');
    process.env.SEO_BODY = 'off';
    expect(injectBody(TEMPLATE, '<p>x</p>')).toBe(TEMPLATE);
  });

  it('사람에게는 접어 둔다 — 4초 뒤에도 앱이 안 뜨면 보인다 · 사진은 받지 않는다', () => {
    const out = injectBody(TEMPLATE, '<p>x</p>');
    // 접는 속성은 요소에 직접(사파리는 바깥 CSS 를 받기 전엔 <style> 을 적용하지 않는다)
    expect(out).toContain('<main id="seo-body" style="max-height:0;overflow:hidden">');
    expect(out).toContain('#seo-body{animation:seo-body-show .01s 4s forwards');
    expect(out).toContain('#seo-body img{display:none}');
  });
});

describe('커뮤니티 글', () => {
  it('★ 글 전체가 들어 있다 — 소제목·목록·인용·굵게·링크·사진 설명·투표 · 글쓴이·날짜·탭 · 이 탭의 다른 글', async () => {
    const col = await tab('칼럼');
    const other = await write(col, '다른 칼럼', [p('다른 글')]);
    const id = await write(col, '작가 노트, 갤러리는 어디까지 읽을까', [
      p('첫 문단입니다'),
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '소제목' }] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [p('항목 하나')] }] },
      { type: 'blockquote', content: [p('인용한 말')] },
      p('굵은 글', [{ type: 'bold' }]),
      p('바깥 링크', [{ type: 'link', attrs: { href: 'https://example.org/a?b=1&c=2' } }]),
      { type: 'figure', attrs: { src: IMG1, alt: '작업실 사진', caption: '작업실' } },
      { type: 'poll', attrs: { question: '먼저 읽는 것은?', options: [{ id: 'aaaa1', text: '첫 문단' }, { id: 'bbbb2', text: '끝 문단' }], multiple: false, endsAt: null } },
      p('마지막 문단입니다'),
    ]);
    const b = bodyOf(await html(`/community/${id}`));
    for (const s of [
      '<h1>작가 노트, 갤러리는 어디까지 읽을까</h1>', '<p>첫 문단입니다</p>', '<h2>소제목</h2>', '<ul><li><p>항목 하나</p></li></ul>',
      '<blockquote><p>인용한 말</p></blockquote>', '<strong>굵은 글</strong>',
      '<a href="https://example.org/a?b=1&amp;c=2" rel="noopener noreferrer nofollow">바깥 링크</a>',
      `<img src="https://artlink.cc${IMG1}" alt="작업실 사진" loading="lazy" />`, '<figcaption>작업실</figcaption>',
      '먼저 읽는 것은?', '끝 문단', '<p>마지막 문단입니다</p>', 'Artist 1', `<a href="/community/${other}">다른 칼럼</a>`, '칼럼',
    ]) expect(b).toContain(s);
    expect(b).not.toMatch(/읽는 시간|\d분/);   // 규칙 98
  });

  it('★★ 회원만 읽는 칼럼 — 숨긴 글·사진·투표가 HTML 어디에도 없다 · 상세 응답(비회원)과 같은 만큼', async () => {
    const col = await tab('칼럼');
    const id = await write(col, '회원만 읽는 칼럼', [
      p(`첫 문단 공개 ${LEDE}`), { type: 'figure', attrs: { src: IMG1 } }, p('둘째 문단 공개'),
      p('숨김 비밀문장'), { type: 'figure', attrs: { src: IMG2, caption: '숨김 사진설명' } },
      { type: 'poll', attrs: { question: '숨김 질문', options: [{ id: 'aaaa1', text: '숨김보기1' }, { id: 'bbbb2', text: '숨김보기2' }], multiple: false, endsAt: null } },
      p('숨김 끝문단'), p('숨김 정말끝'),
    ]);
    expect((await request.put('/api/admin/dev-settings').set(admin).send({ columnMembersOnly: true })).status).toBe(200);
    clearSeoCache();
    const h = await html(`/community/${id}`);
    expect(bodyOf(h)).toContain('둘째 문단 공개');
    const body = bodyOf(h);
    for (const s of ['숨김', IMG2]) expect(body).not.toContain(s);
    expect(h).not.toContain(IMG2);
    // 비회원 상세 응답의 문서와 같은 글
    const api = (await request.get(`/api/community/${id}`)).body.doc.content.length;
    expect(body.match(/<p>(첫|둘째)|<figure>/g)).toHaveLength(api);
    // 목록·홈에도 없다(요약은 앞 문장뿐이다 — 카드와 같다)
    for (const path of ['/', '/community']) expect(await html(path)).not.toContain('숨김');
  });

  it('★ 스위치를 못 읽으면 전문을 내보내지 않는다 — 본문 없이 제목만', async () => {
    const col = await tab('칼럼');
    const id = await write(col, '칼럼 제목', [p(`첫 문단 ${LEDE}`), p('둘째'), p('셋째'), p('비밀 넷째')]);
    vi.spyOn(prisma.appSetting, 'findUnique').mockRejectedValue(new Error('db'));
    const h = await html(`/community/${id}`);
    expect(h).toContain('<title>칼럼 제목');
    expect(h).toContain(ROOT_EMPTY);
    expect(h).not.toContain('비밀 넷째');
  });

  it('★ 익명 글은 이름이 없고, 다른 글 줄에도 안 나온다 · 탈퇴한 사람 이름도 없다', async () => {
    const free = await tab('자유');
    const anon = await write(free, '익명 글 제목', [p('본문')], { anonymous: true });
    const named = await write(free, '실명 글 제목', [p('본문')]);
    const a = bodyOf(await html(`/community/${anon}`));
    expect(a).toContain('익명');
    expect(a).not.toContain('Artist 1');
    expect(bodyOf(await html(`/community/${named}`))).not.toContain('익명 글 제목');
    for (const path of ['/', '/community']) expect(bodyOf(await html(path))).not.toContain('익명 글 제목');
    await testPrisma.user.update({ where: { id: 1 }, data: { deletedAt: new Date() } });
    clearSeoCache();
    expect(bodyOf(await html(`/community/${named}`))).not.toContain('Artist 1');
  });

  it('옛 글(문서 없음)도 문단과 사진으로', async () => {
    const post = await testPrisma.post.create({ data: { authorId: 1, title: '옛 글', body: '첫 줄\n둘째 줄\n\n다음 문단', images: [IMG1] } });
    const b = bodyOf(await html(`/community/${post.id}`));
    expect(b).toContain('<p>첫 줄<br />둘째 줄</p><p>다음 문단</p>');
    expect(b).toContain(IMG1);
  });

  it('★ 글에 쓴 꺾쇠·나쁜 링크가 태그가 되지 않는다(DB 에 직접 들어 있어도)', async () => {
    const post = await testPrisma.post.create({
      data: {
        authorId: 1, title: '</h1><script>alert(1)</script>', body: 'x', doc: { type: 'doc', content: [
          p('<img src=x onerror=alert(2)></main></div><script>alert(3)</script>'),
          p('나쁜 링크', [{ type: 'link', attrs: { href: 'javascript:alert(4)' } }]),
          { type: 'figure', attrs: { src: 'javascript:alert(5)', caption: '"><svg onload=alert(6)>' } },
          { type: 'figure', attrs: { src: IMG1, alt: '" onerror="alert(7)' } },
          { type: 'iframe', attrs: { src: 'https://evil.example' } },
        ] } as object,
      },
    });
    const h = await html(`/community/${post.id}`);
    expect(h.match(/<script/g)).toHaveLength(1);   // 템플릿의 앱 스크립트 하나
    expect(h).not.toMatch(/<svg|<iframe|href="javascript|src="javascript|" onerror="/);
    expect(h.match(/<\/main>/g)).toHaveLength(1);
    expect(h).toContain('나쁜 링크');
  });
});

describe('공모 · 갤러리 · 전시', () => {
  it('★ 공모 — 소개 전체(서식 그대로)·일정·인원·지역·갤러리 링크 · 위험한 태그는 거른다', async () => {
    const g = await seedGallery();
    const e = await seedExhibition(g.id);
    await testPrisma.exhibition.update({
      where: { id: e.id },
      data: { description: '<h2>지원 자격</h2><p>회화 작가 <strong>누구나</strong></p><script>alert(1)</script><img src=x onerror=alert(1)>', capacity: 9, capacityMask: 'ONE' },
    });
    const h = await html(`/exhibitions/${e.id}`);
    const b = bodyOf(h);
    expect(b).toContain('<h1>Test Exhibition</h1>');
    expect(b).toContain('<h2>지원 자격</h2><p>회화 작가 <strong>누구나</strong></p>');
    expect(b).toContain(`<a href="/galleries/${g.id}">Test Gallery</a>`);
    expect(b).toContain('지역 서울');
    expect(b).toContain('모집 인원 0명');
    expect(b).not.toContain('9명');        // 0명 공고의 실제 한도는 밝히지 않는다(규칙 68)
    expect(h.match(/<script/g)).toHaveLength(1);
    expect(b).not.toContain('onerror');
  });

  it('갤러리 없는 아트링크 주최 공모도 본문이 있다 · 공모만 진행이면 전시 기간 없음', async () => {
    const e = await seedExhibition((await seedGallery()).id);
    await testPrisma.exhibition.update({ where: { id: e.id }, data: { hostType: 'ADMIN', galleryId: null, recruitOnly: true } });
    const b = bodyOf(await html(`/exhibitions/${e.id}`));
    expect(b).toContain('테스트 공모입니다');
    expect(b).not.toContain('갤러리:');
    expect(b).not.toContain('<li>전시 ');
  });

  it('★ 갤러리 — 소개·공모·전시·지난 기록은 있고, 전화·주소·이메일·대표자·미승인 공모는 없다', async () => {
    const g = await seedGallery();
    await testPrisma.gallery.update({ where: { id: g.id }, data: { detailDesc: '<p>자세한 소개</p>', email: 'secret@gallery.kr', openHours: '화–일 11:00–18:00' } });
    await testPrisma.galleryArchive.create({ data: { galleryId: g.id, title: '2025 봄 기획전', period: '2025 봄' } });
    const open = await seedExhibition(g.id);
    const pending = await testPrisma.exhibition.create({ data: { title: '심사 중 공모', type: 'SOLO', deadline: new Date(), capacity: 1, region: 'SEOUL', description: 'x', status: 'PENDING', galleryId: g.id } });
    const s = await seedShow(g.id);
    const b = bodyOf(await html(`/galleries/${g.id}`));
    for (const t of ['Test Gallery', '테스트 갤러리입니다', '<p>자세한 소개</p>', '화–일 11:00–18:00', '2025 봄 기획전', `/exhibitions/${open.id}"`, `/shows/${s.id}"`]) expect(b).toContain(t);
    for (const t of ['02-1234-5678', '종로구', 'secret@gallery.kr', 'Gallery Owner', '심사 중 공모', `/exhibitions/${pending.id}"`]) expect(b).not.toContain(t);
  });

  it('전시 — 기간·장소·참여 작가(옛 모양·새 모양)·소개', async () => {
    const g = await seedGallery();
    const s = await seedShow(g.id);
    let b = bodyOf(await html(`/shows/${s.id}`));
    for (const t of ['<h1>Test Show</h1>', '참여 작가 작가1, 작가2', '테스트 전시입니다', '입장료 무료', `<a href="/galleries/${g.id}">Test Gallery</a>`]) expect(b).toContain(t);
    await testPrisma.show.update({ where: { id: s.id }, data: { artists: JSON.stringify([{ name: '김하나', userId: 1 }, null]) } });
    clearSeoCache();
    b = bodyOf(await html(`/shows/${s.id}`));
    expect(b).toContain('참여 작가 김하나');
  });
});

describe('작가 홈페이지', () => {
  const make = () => testPrisma.portfolio.create({
    data: {
      userId: 1, tagline: '빛을 그린다', biography: '1990년 서울 출생', statement: '작업 노트\n둘째 줄',
      career: JSON.stringify({ solo: [{ year: '2024', content: '개인전 《빛》' }], award: [{ year: '2023', content: '신인상' }], group: 'broken' }),
      seriesInfo: JSON.stringify([{ name: '빛 시리즈', note: '시리즈 설명' }]),
      images: { create: [
        { url: 'https://cdn.example.com/1.jpg', order: 0, title: '새벽', year: '2024', medium: '캔버스에 유채', sizeText: '72.7 × 90.9 cm', description: '새벽 작품 설명', price: { create: { amount: 1234567 } } },
        { url: 'https://cdn.example.com/2.jpg', order: 1 },
      ] },
    },
    include: { images: { orderBy: { order: 'asc' } } },
  });

  it('★ 작품 캡션·작가노트·약력·경력이 들어 있고, 가격·이메일은 없다', async () => {
    await make();
    const b = bodyOf(await html('/portfolio/1'));
    for (const t of [
      '<h1>Artist 1</h1>', '빛을 그린다', '<figcaption>새벽, 2024 / 캔버스에 유채 / 72.7 × 90.9 cm</figcaption>', '새벽 작품 설명',
      '<p>작업 노트</p><p>둘째 줄</p>', '1990년 서울 출생', '<h3>개인전</h3><ul><li>2024 개인전 《빛》</li></ul>', '신인상', '시리즈 설명', 'cdn.example.com/2.jpg',
    ]) expect(b).toContain(t);
    expect(b).not.toMatch(/1,?234,?567/);
    expect(b).not.toContain('@');
  });

  it('작품 공유 주소(?work=)는 그 작품과 홈페이지로 가는 길', async () => {
    const pf = await make();
    const b = bodyOf(await html(`/portfolio/1?work=${pf.images[0]!.id}`));
    expect(b).toContain('<h1>새벽</h1>');
    expect(b).toContain('<a href="/portfolio/1">Artist 1 작가 홈페이지</a>');
    expect(b).not.toContain('1990년');
  });

  it('★ 작가가 아니게 된 사람(역할 변경)의 홈페이지는 싣지 않는다 — 화면도 404 · 사이트맵에도 없다', async () => {
    await make();
    await testPrisma.user.update({ where: { id: 1 }, data: { role: 'GALLERY' } });
    clearSeoCache(); clearSitemapCache();
    expect((await request.get('/api/portfolio/1')).status).toBe(404);
    expect(await html('/portfolio/1')).toBe('FALLBACK');
    expect((await request.get('/sitemap.xml')).text).not.toContain('/portfolio/1<');
  });
});

describe('홈 · 목록', () => {
  it('★ 상세로 가는 길이 있다 — 모집 중 공모·갤러리·전시·작가·글 · 미승인·마감·탈퇴는 없다', async () => {
    const g = await seedGallery();
    const open = await seedExhibition(g.id);
    const mk = (title: string, data: object) => testPrisma.exhibition.create({ data: { title, type: 'SOLO', deadline: new Date(Date.now() + 864e5 * 9), capacity: 1, region: 'SEOUL', description: 'x', status: 'APPROVED', galleryId: g.id, ...data } });
    await mk('심사 중 공모', { status: 'PENDING' });
    await mk('마감한 공모', { recruitmentClosed: true });
    const s = await seedShow(g.id);
    await testPrisma.gallery.create({ data: { name: '미승인 갤러리', address: 'x', phone: 'x', description: 'x', region: 'SEOUL', ownerName: 'x', status: 'PENDING', ownerId: 3 } });
    await testPrisma.portfolio.create({ data: { userId: 1, images: { create: [{ url: '/uploads/1-1.jpg' }] } } });
    await testPrisma.portfolio.create({ data: { userId: 2 } });   // 작품 0점 — 명단에 없다
    await testPrisma.user.update({ where: { id: 1 }, data: { handle: 'artist.one' } });
    const col = await tab('칼럼');
    const post = await write(col, '칼럼 하나', [p('첫 문장입니다')]);

    expect(bodyOf(await html('/exhibitions'))).toContain(`<a href="/exhibitions/${open.id}">Test Exhibition</a>`);
    expect(bodyOf(await html('/shows'))).toContain(`<a href="/shows/${s.id}">Test Show</a>`);
    expect(bodyOf(await html('/galleries'))).toContain(`<a href="/galleries/${g.id}">Test Gallery</a>`);
    const artists = bodyOf(await html('/artists'));
    expect(artists).toContain('<a href="/@artist.one">Artist 1</a>');
    expect(artists).not.toContain('Artist 2');
    expect(bodyOf(await html('/community'))).toContain(`<a href="/community/${post}">칼럼 하나</a>`);
    const home = bodyOf(await html('/'));
    for (const t of [`/exhibitions/${open.id}"`, `/community/${post}"`, `/shows/${s.id}"`, 'href="/artists"', '첫 문장입니다']) expect(home).toContain(t);
    for (const path of PAGE_PATHS) expect(await html(path)).not.toMatch(/심사 중 공모|마감한 공모|미승인 갤러리/);
  });

  it('★ 60초 동안은 DB 를 다시 보지 않는다 · 지나면 옛 것을 바로 주고 뒤에서 새로 만든다', async () => {
    const g = await seedGallery();
    await seedExhibition(g.id);
    const spy = vi.spyOn(prisma.exhibition, 'findMany');
    await html('/exhibitions');
    const n = spy.mock.calls.length;
    await Promise.all([html('/exhibitions'), html('/exhibitions')]);
    expect(spy.mock.calls.length).toBe(n);
    await testPrisma.exhibition.updateMany({ data: { title: '바뀐 제목' } });
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 61_000);
    expect(await html('/exhibitions')).toContain('Test Exhibition');
    await vi.waitFor(async () => expect(await html('/exhibitions')).toContain('바뀐 제목'));
  });

  it('★ DB 가 실패하면 본문만 없다 · 멈춰 있어도 기다리는 요청은 하나', async () => {
    vi.spyOn(prisma.gallery, 'findMany').mockRejectedValue(new Error('db'));
    const h = await html('/galleries');
    expect(h).toContain('<title>');
    expect(h).toContain(ROOT_EMPTY);
    vi.spyOn(prisma.show, 'findMany').mockReturnValue(new Promise(() => {}) as never);
    const first = html('/shows');
    await vi.waitFor(() => expect(prisma.show.findMany).toHaveBeenCalled());
    const t = Date.now();
    expect(await html('/shows')).toContain(ROOT_EMPTY);
    expect(Date.now() - t).toBeLessThan(500);
    expect(await first).toContain(ROOT_EMPTY);
  });
});

it('★ 로봇과 사람에게 같은 HTML 이다(클로킹 금지) · 끄면 제목·설명만', async () => {
  const e = await seedExhibition((await seedGallery()).id);
  const bot = (await agent.get(`/exhibitions/${e.id}`).set('User-Agent', 'Mozilla/5.0 (compatible; Googlebot/2.1)')).text;
  clearSeoCache();
  const human = (await agent.get(`/exhibitions/${e.id}`).set('User-Agent', 'Mozilla/5.0 Chrome/140')).text;
  expect(bot).toBe(human);
  process.env.SEO_BODY = 'off';
  clearSeoCache();
  const off = await html(`/exhibitions/${e.id}`);
  expect(off).toContain(ROOT_EMPTY);
  expect(off).toContain('<title>Test Exhibition');
});
