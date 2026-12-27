/**
 * robots.txt / sitemap.xml / rss.xml / IndexNow 키 — 검색엔진 색인 진입로 (2026-08)
 *
 * 이전에는 두 경로가 SPA 와일드카드에 걸려 `index.html`을 200으로 반환했다.
 * (sitemap 자리에 HTML이 오면 Search Console 제출 시 파싱 에러)
 *
 * `NODE_ENV` 조건 밖에서 등록한다 — dist/가 필요 없는 순수 데이터 응답이라
 * 기존 supertest 스위트로 그대로 검증된다.
 *
 * 노출 대상: 승인(APPROVED)된 갤러리/공모/전시 + 탈퇴하지 않은 작가의 포트폴리오(이미지 1장 이상) + 커뮤니티 실명 글.
 * 실패 시에도 정적 URL만 담은 **유효한** sitemap을 반환한다(503로 죽이지 않음).
 *
 * ⚠️⚠️ robots.txt 에 `/api` 를 다시 넣지 말 것 (2026-12-10, 규칙 97) — 화면은 먼저 뜬 뒤 `/api` 로 내용을 받는다.
 *    구글은 robots.txt 를 지키며 화면을 그리므로, 막아 두면 상세가 전부 '공모를 찾을 수 없습니다'·'글을 찾을 수 없습니다'로 그려져
 *    없는 페이지(soft 404)로 빠진다. 2026-08 부터 넉 달 동안 그랬다(공모명·칼럼 제목으로 검색해도 안 나온다는 신고로 발견).
 *    API 응답 자체가 검색 결과에 뜨지 않게 하는 건 `index.ts` 의 `X-Robots-Tag: noindex` 가 맡는다.
 */
import { Router } from 'express';
import prisma from '../lib/prisma';
import logger from '../lib/logger';
import { baseUrl, publicExhibitionWhere, PAGE_PATHS } from '../lib/seoMeta';
import { clearFeeds, readFeed, rememberFeed } from '../lib/seoFeedCache';
import { INDEXNOW_KEY } from '../lib/indexNow';
import { publicColumnWhere } from '../lib/searchNotify';
import { guestDoc } from '../lib/postPreview';
import { postDocText } from '../lib/postDoc';
import { richTextPlain } from '../lib/richText';
import { capacityText } from '../lib/capacity';
import { regionLabel } from '../lib/regions';
import { displayName, exhibitionTypeLabel, fmtKst } from '../lib/seoHtml';

const router = Router();

/** 로그인/개인 영역은 색인 제외. ⚠️ `/api` 는 넣지 않는다(위 머리말 — 구글이 화면을 못 그린다) */
const DISALLOW = ['/mypage', '/messages', '/login', '/auth', '/operations'];

/** 공개 정적 페이지 — 목록 화면(제목·설명은 `seoMeta.ts PAGE_META`) + 약관.
 *  `/explore` 는 다른 주소로 넘기기만 해서 뺐다(사이트맵에 넘기는 주소를 싣지 않는다). */
const STATIC_PATHS = PAGE_PATHS;   // 약관 둘도 PAGE_META 에 있다(2026-12-14 — 대표 주소를 붙이려고 옮겼다)

const SITEMAP_TTL_MS = 10 * 60 * 1000;
const SITEMAP_FALLBACK_TTL_MS = 60 * 1000;
const MAX_URLS = 5000;

/** 테스트 전용 — 케이스 간 캐시 격리 */
export function clearSitemapCache(): void {
  clearFeeds();
}

/** XML 에 넣을 수 없는 글자(제어 문자 · 짝 잃은 서로게이트)는 지운다 — 하나라도 있으면 문서 전체를 못 읽는다. 붙여 넣은 글에 섞여 온다 */
const XML_INVALID = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

function xmlEscape(v: string): string {
  return v
    .replace(XML_INVALID, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

interface SitemapEntry {
  loc: string;
  lastmod?: Date | null;
}

/** ⚠️ 날짜만(`slice(0, 10)`) 적지 말 것 — UTC 날짜라 한국 시간 새벽~아침 9시 전에 고친 것이 전날로 나갔다 */
function renderSitemap(entries: SitemapEntry[]): string {
  const urls = entries
    .slice(0, MAX_URLS)
    .map(({ loc, lastmod }) => {
      const mod = lastmod ? `\n    <lastmod>${lastmod.toISOString()}</lastmod>` : '';
      return `  <url>\n    <loc>${xmlEscape(loc)}</loc>${mod}\n  </url>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

router.get('/robots.txt', (_req, res) => {
  const body = [
    'User-agent: *',
    'Allow: /',
    ...DISALLOW.map((p) => `Disallow: ${p}`),
    '',
    `Sitemap: ${baseUrl()}/sitemap.xml`,
    '',
  ].join('\n');
  res.set('Cache-Control', 'public, max-age=3600');
  res.type('text/plain').send(body);
});

router.get('/sitemap.xml', async (_req, res) => {
  const cached = readFeed('sitemap');
  if (cached) {
    res.set('Cache-Control', 'public, max-age=600');
    res.type('application/xml').send(cached);
    return;
  }

  const base = baseUrl();
  const entries: SitemapEntry[] = STATIC_PATHS.map((p) => ({ loc: `${base}${p}` }));
  let degraded = false;

  try {
    const approved = { status: 'APPROVED' as const };
    // ⚠️ `lastmod` 에 `updatedAt` 을 쓰지 말 것 — 상세를 열 때마다 조회수를 올리고 Prisma 의 `@updatedAt` 이 그때마다 바뀐다(실서버: 갤러리 13곳
    //    전부 '12월 수정'). 틀린 수정일을 계속 주면 검색엔진이 이 사이트의 lastmod 를 통째로 무시한다. 공모·글은 내용이 바뀐 날(`contentUpdatedAt`,
    //    2026-12-27 규칙 101)을 싣고, 그 칸이 없는 갤러리·전시는 싣지 않는다. 포트폴리오는 조회로 바뀌지 않아 `updatedAt` 그대로다(테스트가 본다).
    //    순서는 최근 것부터(id) — 상한 5,000 에 걸려도 새 것이 남게.
    const [galleries, exhibitions, shows, portfolios, posts] = await Promise.all([
      prisma.gallery.findMany({
        where: approved,
        select: { id: true, handle: true },
        orderBy: { id: 'desc' },
        take: MAX_URLS,
      }),
      // 갤러리 없이 연 아트링크 주최 공모도 싣는다(2026-12-10 — 그 전엔 `gallery: approved` 가 빼서 실서버 공모 48개 중 31개가 빠졌다)
      prisma.exhibition.findMany({
        where: publicExhibitionWhere,
        select: { id: true, contentUpdatedAt: true },
        orderBy: { id: 'desc' },
        take: MAX_URLS,
      }),
      prisma.show.findMany({
        where: { ...approved, gallery: approved },
        select: { id: true },
        orderBy: { id: 'desc' },
        take: MAX_URLS,
      }),
      prisma.portfolio.findMany({
        // 작가가 아니게 된 사람(역할 변경)의 홈페이지는 화면이 404 다 — 없는 페이지를 싣지 않는다(2026-12-19)
        where: { user: { deletedAt: null, role: 'ARTIST' }, images: { some: {} } },
        select: { userId: true, updatedAt: true, user: { select: { handle: true } } },
        orderBy: { updatedAt: 'desc' },
        take: MAX_URLS,
      }),
      // 커뮤니티 글 — 익명 글만 뺀다(2026-12-10). 그 전엔 '필진 탭' 글만이었는데 실서버 탭은 전부 '누구나 쓰기'라 0개였다.
      // 숨긴 탭의 글은 싣지 않는다.
      prisma.post.findMany({
        where: { anonymous: false, category: { active: true } },
        select: { id: true, contentUpdatedAt: true },
        orderBy: { id: 'desc' },
        take: MAX_URLS,
      }),
    ]);

    // 주소는 그 페이지의 대표 주소(canonical — seoMeta 가 적는 것)와 같게: 핸들이 있으면 `/@핸들`
    for (const g of galleries) entries.push({ loc: `${base}${g.handle ? `/@${g.handle}` : `/galleries/${g.id}`}` });
    for (const e of exhibitions) entries.push({ loc: `${base}/exhibitions/${e.id}`, lastmod: e.contentUpdatedAt });
    for (const s of shows) entries.push({ loc: `${base}/shows/${s.id}` });
    for (const p of portfolios) entries.push({ loc: `${base}${p.user.handle ? `/@${p.user.handle}` : `/portfolio/${p.userId}`}`, lastmod: p.updatedAt });
    for (const p of posts) entries.push({ loc: `${base}/community/${p.id}`, lastmod: p.contentUpdatedAt });
  } catch (err) {
    degraded = true;
    logger.warn('SEO', `sitemap DB 조회 실패 — 정적 경로만 반환: ${(err as Error).message}`);
  }

  const xml = renderSitemap(entries);
  rememberFeed('sitemap', xml, degraded ? SITEMAP_FALLBACK_TTL_MS : SITEMAP_TTL_MS);
  res.set('Cache-Control', 'public, max-age=600');
  res.type('application/xml').send(xml);
});

// ── IndexNow 키 (규칙 101) — 네이버가 '이 사이트 주인이 보낸 알림인가'를 대조한다 ──
router.get(`/${INDEXNOW_KEY}.txt`, (_req, res) => {
  res.set('Cache-Control', 'public, max-age=3600');
  res.type('text/plain').send(INDEXNOW_KEY);
});

/**
 * /rss.xml — 최신 공고·칼럼 (2026-12-27, 규칙 101 — 네이버 서치어드바이저 제출용)
 *
 * - 공고 = 공개된 것(마감분 포함) · 칼럼 = 칼럼 탭의 실명 글. 다른 탭의 글은 싣지 않는다(사이트맵에는 있다).
 * - 네이버는 본문 전체를 실으라고 한다. ⚠️⚠️ 그래도 **비회원이 보는 만큼만** — '회원만 읽기'가 켜진 칼럼은 `guestDoc` 이 자른 앞부분(규칙 95·99).
 * - 만들지 못하면 503 이고 기억하지 않는다 — 빈 RSS 를 주면 '글이 없는 사이트'로 읽힌다.
 */
const RSS_ITEMS = 50;
/** 네이버 한도는 파일 하나에 10MB — 한글 2만 자 × 50개 = 3MB */
const RSS_TEXT_MAX = 20_000;

router.get('/rss.xml', async (_req, res) => {
  try {
    let xml = readFeed('rss');
    if (!xml) {
      xml = await buildRss();
      rememberFeed('rss', xml, SITEMAP_TTL_MS);
    }
    res.set('Cache-Control', 'public, max-age=600');
    res.type('application/rss+xml').send(xml);
  } catch (err) {
    logger.warn('SEO', `rss 만들기 실패: ${(err as Error).message}`);
    res.status(503).set('Cache-Control', 'no-store').type('text/plain').send('');
  }
});

interface RssItem { path: string; category: string; title: string; text: string; author: string | null; at: Date }

const dates = (a: Date | null, b: Date | null): string => [fmtKst(a), fmtKst(b)].filter(Boolean).join(' ~ ');

async function buildRss(): Promise<string> {
  const columnWhere = await publicColumnWhere();
  const [calls, columns] = await Promise.all([
    prisma.exhibition.findMany({
      where: publicExhibitionWhere,
      orderBy: { id: 'desc' },
      take: RSS_ITEMS,
      select: {
        id: true, title: true, description: true, type: true, region: true, capacity: true, capacityMask: true, recruitOnly: true,
        deadlineStart: true, deadline: true, exhibitStartDate: true, exhibitDate: true, createdAt: true, reviewedAt: true,
        gallery: { select: { name: true } },
      },
    }),
    columnWhere
      ? prisma.post.findMany({
        where: columnWhere,
        orderBy: { createdAt: 'desc' },
        take: RSS_ITEMS,
        select: {
          id: true, title: true, body: true, doc: true, images: true, categoryId: true, createdAt: true,
          author: { select: { name: true, nickname: true, deletedAt: true } },
        },
      })
      : [],
  ]);

  const items: RssItem[] = [
    ...calls.map((e): RssItem => ({
      path: `/exhibitions/${e.id}`,
      category: '모집공고',
      title: e.title,
      author: e.gallery?.name ?? null,
      at: e.reviewedAt ?? e.createdAt,   // 갤러리 공고는 승인된 때부터 보인다. 아트링크 주최는 올리자마자(reviewedAt 없음)
      text: [
        `접수 ${dates(e.deadlineStart, e.deadline)}`,
        !e.recruitOnly && e.exhibitDate ? `전시 ${dates(e.exhibitStartDate, e.exhibitDate)}` : '',
        `유형 ${exhibitionTypeLabel(e.type)} · 모집 인원 ${capacityText(e.capacity, e.capacityMask)} · 지역 ${regionLabel(e.region)}`,
        richTextPlain(e.description),
      ].filter(Boolean).join('\n'),
    })),
    ...await Promise.all(columns.map(async (p): Promise<RssItem> => ({
      path: `/community/${p.id}`,
      category: '칼럼',
      title: p.title,
      author: p.author.deletedAt ? null : displayName(p.author),
      at: p.createdAt,
      text: postDocText((await guestDoc(p)).doc),   // ⚠️ p.body 를 바로 싣지 말 것 — 회원만 읽는 글이 통째로 나간다
    }))),
  ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, RSS_ITEMS);

  const base = baseUrl();
  const body = items.map((i) => [
    '    <item>',
    `      <title>${xmlEscape(i.title)}</title>`,
    `      <link>${xmlEscape(base + i.path)}</link>`,
    `      <description>${xmlEscape(i.text.slice(0, RSS_TEXT_MAX))}</description>`,
    `      <category>${i.category}</category>`,
    ...(i.author ? [`      <dc:creator>${xmlEscape(i.author)}</dc:creator>`] : []),
    `      <pubDate>${i.at.toUTCString()}</pubDate>`,
    `      <guid isPermaLink="true">${xmlEscape(base + i.path)}</guid>`,
    '    </item>',
  ].join('\n')).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>ArtLink 아트링크</title>
    <link>${base}/</link>
    <description>작가 공모 모집공고와 미술 칼럼</description>
    <language>ko</language>
    <atom:link href="${base}/rss.xml" rel="self" type="application/rss+xml" />
${body}
  </channel>
</rss>
`;
}

export default router;
