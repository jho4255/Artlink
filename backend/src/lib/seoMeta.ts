/**
 * SEO 메타 주입 (프로그래매틱 SEO) — 2026-08
 *
 * ## 왜 필요한가
 * 프론트는 SPA라 서버가 내려주는 HTML이 모든 URL에서 동일하다. 그래서
 *  - 검색엔진: 공모/갤러리 수백 개가 전부 같은 title/description으로 보여 중복 페이지 취급
 *  - 카톡/페북 공유봇: **JS를 실행하지 않으므로** 어떤 링크를 공유해도 미리보기가 동일
 * 이 모듈은 상세 페이지 요청에 한해 `index.html`의 meta 블록만 서버에서 갈아끼운다.
 * (SSR 도입 아님 — React 렌더링 경로는 전혀 바뀌지 않는다.)
 * 2026-12-19 부터 같은 요청에서 본문도 `#root` 안에 넣는다(`seoBody.ts`, 규칙 99) — 로봇이 처음 받는 HTML 이 빈 껍데기라 색인에서 빠졌다.
 *
 * ## 안전 설계 (실패는 전부 "원본 index.html"로 수렴)
 *  1) 인젝션: 값이 HTML이 되는 길목은 `buildMetaTags()` 하나뿐이고 전부 `escapeAttr()`를 통과한다.
 *     호출부에서 문자열을 직접 이어붙일 방법이 없으므로 이스케이프를 빠뜨릴 수 없다.
 *  2) DB 장애: 경로 allowlist(정수 id만) + 1.5초 타임아웃 + try/catch → 실패 시 next()
 *  3) 비공개 노출: APPROVED / deletedAt:null 조건을 쿼리에 못 박고, 노출 필드는 화이트리스트
 *  4) 부하: TTL 60초 인메모리 캐시(상한 500 — 열거 공격 시 메모리 무한증가 방지)
 *
 * ## 사용처
 *  `backend/src/index.ts` 프로덕션 블록에서 `/exhibitions/:id` 등 4개 라우트에 연결.
 *  기존 SPA 와일드카드(`/{*path}`)는 수정하지 않으며, 여기서 next()하면 그쪽이 원본을 내려준다.
 *
 * ## 마커
 *  `frontend/index.html`의 `<!--SEO_META_START-->` ~ `<!--SEO_META_END-->` 사이를 통째로 교체한다.
 *  마커가 없으면(구버전 빌드 등) 주입하지 않는다. → 프론트 테스트가 마커 존재를 검사한다.
 */
import fs from 'fs';
import { regionLabel } from './regions';
import type { Request, Response, NextFunction } from 'express';
import type { Prisma } from '@prisma/client';
import prisma from './prisma';
import logger from './logger';
import { normalizeHandle, validateHandle } from './handle';
import { richTextPlain } from './richText';
import { postCover } from './postCover';
import { guestDoc } from './postPreview';
import { SERIES_POST_ORDER, SERIES_VISIBLE } from './postSeries';
import {
  clearListBodies, exhibitionBody, galleryBody, galleryPath, injectBody, listBody, portfolioBody, postBody, showBody, storyBody, workBody,
} from './seoBody';
import { baseUrl, clampText, displayName, escapeAttr, exhibitionTypeLabel, fmtKst, joinParts, safeImageUrl } from './seoHtml';

// 예전부터 여기서 가져가던 곳(사이트맵 라우트·테스트)이 그대로 쓰게
export { baseUrl, clampText, escapeAttr, safeImageUrl };

export const SEO_MARKER_START = '<!--SEO_META_START-->';
export const SEO_MARKER_END = '<!--SEO_META_END-->';

const TITLE_MAX = 120;
const DESC_MAX = 200;
const CACHE_TTL_MS = 60_000;
const CACHE_MAX = 500;
const DB_TIMEOUT_MS = 1500;

export type SeoKind = 'exhibition' | 'gallery' | 'show' | 'portfolio' | 'post' | 'story' | 'page';

/**
 * 공개로 보이는 공모 — 승인됐고, 갤러리가 있으면 그 갤러리도 승인된 것.
 * ⚠️ 갤러리 없이 연 아트링크 주최 공모(`galleryId` null, 2026-09-10~)를 빼지 말 것 — 예전 `gallery: { status: 'APPROVED' }` 는
 *    관계가 없는 행을 걸러서 실서버 공모 48개 중 31개가 검색용 제목도(`<title>ArtLink</title>`) 사이트맵도 없었다(2026-12-10 발견).
 *    사이트맵(`routes/seo.ts`)과 여기가 같은 조건을 쓴다.
 */
export const publicExhibitionWhere: Prisma.ExhibitionWhereInput = {
  status: 'APPROVED',
  OR: [{ galleryId: null }, { gallery: { status: 'APPROVED' } }],
};

/**
 * 목록 화면의 검색용 제목·설명(2026-12-10, 규칙 97) — 화면은 제목을 바꾸지 않으므로 서버가 처음 HTML 에 적는다.
 * 대표 주소(canonical)는 경로만(`/exhibitions?scope=closed` → `/exhibitions`). 여기 없는 화면은 index.html 의 기본값.
 * ⚠️ 한글 이름 '아트링크'를 빼지 말 것 — 사람들은 한글로 찾는다(예전 제목은 'ArtLink' 뿐이었다).
 */
const PAGE_META: Record<string, { title: string; description: string }> = {
  '/': {
    title: 'ArtLink 아트링크 | 작가 공모 · 갤러리 · 전시',
    description: '아트링크(ArtLink)는 갤러리와 작가를 잇는 플랫폼입니다. 작가 공모 모집공고, 갤러리와 전시 정보, 작가 포트폴리오와 미술 칼럼을 한곳에서 볼 수 있습니다.',
  },
  '/exhibitions': {
    title: '작가 공모 · 모집공고 | ArtLink 아트링크',
    description: '갤러리·미술관·아트페어의 작가 공모와 모집공고를 한곳에서 확인하세요.',
  },
  '/galleries': {
    title: '갤러리 찾기 | ArtLink 아트링크',
    description: '갤러리의 위치와 전시, 작가 모집 소식을 찾아보세요.',
  },
  '/shows': {
    title: '전시 | ArtLink 아트링크',
    description: '갤러리에서 열리는 전시의 일정과 정보를 확인하세요.',
  },
  '/artists': {
    title: '작가 | ArtLink 아트링크',
    description: '아트링크 작가들의 작품과 포트폴리오를 둘러보세요.',
  },
  '/community': {
    title: '커뮤니티 · 칼럼 | ArtLink 아트링크',
    description: '작가와 갤러리가 함께 쓰는 미술 칼럼과 전시 후기, 커뮤니티 이야기.',
  },
  // 약관 둘(2026-12-14) — 사이트맵에 싣는데 대표 주소(canonical)가 없어 `/privacy` 와 `/privacy/` 가 '사본'으로 잡혔다.
  '/terms': {
    title: '이용약관 | ArtLink 아트링크',
    description: '아트링크(ArtLink) 서비스 이용약관.',
  },
  '/privacy': {
    title: '개인정보처리방침 | ArtLink 아트링크',
    description: '아트링크(ArtLink) 개인정보처리방침.',
  },
  // 링크 모음(2026-12-27, 규칙 102) — 인스타그램 프로필 링크. 본문(첫 HTML)은 seoBody LISTS 가 관리자가 고친 목록으로 만든다
  '/links': {
    title: 'ArtLink 아트링크 | 링크 모음',
    description: '아트링크 홈페이지 · 진행 중인 작가 공모 · 인스타그램 · 스레드 · X · 네이버 블로그.',
  },
};

/** 검색용 제목을 따로 적는 목록 화면 — 사이트맵의 정적 주소도 이 목록에서 온다 */
export const PAGE_PATHS = Object.keys(PAGE_META);

/** 목록 화면 경로 → 메타. 끝의 `/` 는 떼고 본다. 모르는 경로면 null(= 기본 meta) */
export function pageFields(rawPath: string): SeoFields | null {
  const path = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath;
  const meta = Object.prototype.hasOwnProperty.call(PAGE_META, path) ? PAGE_META[path] : undefined;
  return meta ? { title: meta.title, description: meta.description, image: null, path } : null;
}

export interface SeoFields {
  title: string;
  description: string;
  image: string | null;
  /** 사이트 내 절대 경로 (서버가 직접 구성 — 사용자 입력이 섞이지 않는다) */
  path: string;
  /** 처음 HTML 의 `#root` 안에 넣을 본문(2026-12-19, 규칙 99) — ⚠️ `seoBody.ts` 가 만든(이스케이프를 거친) HTML 만. 없으면 빈 채로 나간다 */
  body?: string | null;
}

/** 본문은 덤이다 — 만들다 실패해도 제목·설명은 나가야 한다 */
async function tryBody(kind: SeoKind, make: () => string | Promise<string>): Promise<string | null> {
  if (process.env.SEO_BODY === 'off') return null;
  try { return await make(); } catch (err) {
    logger.warn('SEO', `본문 생략(${kind}): ${(err as Error).message}`);
    return null;
  }
}

/** 경로 파라미터 검증 — 모든 PK가 Int이므로 정수만 허용 (경로 조작·ReDoS 여지 없음) */
/** 숫자 id 또는 작가 핸들(`@kiiryang`). 핸들은 포트폴리오에만 있다(2026-09-16). */
export type SeoId = number | `@${string}`;

export function parseSeoId(raw: unknown): SeoId | null {
  const s = String(raw ?? '');
  if (s.startsWith('@')) {
    const h = normalizeHandle(s);
    return validateHandle(h) ? null : (`@${h}` as SeoId);
  }
  if (!/^\d{1,9}$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}

/** `?work=<작품 id>` — 작품 하나를 공유할 때. 숫자가 아니면 무시(페이지 기본 메타). */
export function parseSeoWork(raw: unknown): number | null {
  const s = String(raw ?? '');
  if (!/^\d{1,9}$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}

/** 메타 태그 블록 생성 — 값이 HTML이 되는 유일한 지점 */
export function buildMetaTags(fields: SeoFields): string {
  const title = escapeAttr(clampText(fields.title, TITLE_MAX)) || 'ArtLink';
  const description = escapeAttr(clampText(fields.description, DESC_MAX));
  const url = escapeAttr(`${baseUrl()}${fields.path}`);
  const rawImage = safeImageUrl(fields.image);
  const image = escapeAttr(rawImage || `${baseUrl()}/og-image.png`);

  const lines = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${image}" />`,
    // 대표 주소(2026-12-10, 규칙 97) — og:url 과 같은 값. `/galleries/12` 와 `/@핸들`, 목록의 `?tab=` 같은 주소가 한 페이지로 모인다.
    // ⚠️ index.html 의 기본 블록에는 넣지 말 것 — 주입하지 않는 모든 화면이 홈을 대표 주소로 가리키게 된다.
    `<link rel="canonical" href="${url}" />`,
  ];
  // 기본 OG 이미지일 때만 크기를 명시한다(실제 크기를 아는 경우이므로).
  if (!rawImage) {
    lines.push(`<meta property="og:image:width" content="1200" />`);
    lines.push(`<meta property="og:image:height" content="630" />`);
  }
  lines.push(`<meta name="twitter:card" content="summary_large_image" />`);
  return lines.join('\n    ');
}

/** 마커 사이를 교체. 마커가 없으면 null(= 주입 포기, 원본 사용) */
export function injectMeta(template: string, tags: string): string | null {
  const start = template.indexOf(SEO_MARKER_START);
  const end = template.indexOf(SEO_MARKER_END);
  if (start === -1 || end === -1 || end < start) return null;
  return (
    template.slice(0, start + SEO_MARKER_START.length) +
    `\n    ${tags}\n    ` +
    template.slice(end)
  );
}

/**
 * DB 조회 — 가시성 조건(승인/탈퇴)을 여기서 못 박는다.
 * 노출 필드는 화이트리스트: 제목·지역·기간·한줄소개·대표이미지. 연락처/주소상세/이메일은 제외.
 */
/** 갤러리 — 숫자 id 또는 `@handle`. 정식 주소는 핸들이 있으면 `/@handle` (2026-09-16) */
async function galleryFields(id: SeoId): Promise<SeoFields | null> {
  const g = await prisma.gallery.findFirst({
    where: typeof id === 'number' ? { id, status: 'APPROVED' } : { handle: id.slice(1), status: 'APPROVED' },
    select: {
      id: true,
      handle: true,
      name: true,
      description: true,
      region: true,
      reviewCount: true,
      mainImage: true,
      images: { select: { url: true }, orderBy: { order: 'asc' }, take: 1 },
      detailDesc: true,
      openHours: true,
      shows: { where: { status: 'APPROVED' }, orderBy: { startDate: 'desc' }, take: 30, select: { id: true, title: true, startDate: true, endDate: true } },
      archives: { orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 50, select: { title: true, venue: true, period: true } },
    },
  });
  if (!g) return null;
  // 별점은 2026-09-10 에 없앴다 — 검색결과·카톡 미리보기에도 안 싣는다(있는 척하면 안 된다).
  // 리뷰 **개수**는 별점과 무관하므로 남긴다.
  const reviews = g.reviewCount > 0 ? `리뷰 ${g.reviewCount}개` : undefined;
  const image = g.mainImage || g.images[0]?.url || null;
  const body = await tryBody('gallery', async () => galleryBody({
    ...g,
    image,
    // 이 갤러리 화면과 같은 범위 — 주관 공모 + 운영을 맡은 아트링크 주최 공모(위임은 아트링크 주최일 때만, 규칙 22)
    exhibitions: await prisma.exhibition.findMany({
      where: { status: 'APPROVED', OR: [{ galleryId: g.id }, { hostType: 'ADMIN', managers: { some: { galleryId: g.id } } }] },
      orderBy: { deadline: 'desc' }, take: 30, select: { id: true, title: true, deadline: true },
    }),
  }));
  return {
    title: `${g.name} | 갤러리 - ArtLink`,
    description: joinParts([regionLabel(g.region), reviews, g.description]),
    image,
    path: galleryPath(g),
    body,
  };
}

async function fetchSeoFields(kind: SeoKind, id: SeoId, work: number | null = null): Promise<SeoFields | null> {
  // 핸들은 포트폴리오에만 있다 — 다른 종류에 `@…` 가 오면 없는 것으로
  if (kind !== 'portfolio' && typeof id !== 'number') return null;
  if (kind === 'exhibition' && typeof id === 'number') {
    const ex = await prisma.exhibition.findFirst({
      where: { id, ...publicExhibitionWhere },
      select: {
        title: true,
        description: true,
        imageUrl: true,
        region: true,
        deadline: true,
        type: true,
        gallery: { select: { id: true, name: true, handle: true } },
        images: { select: { url: true }, orderBy: { order: 'asc' }, take: 1 },
        hostType: true, capacity: true, capacityMask: true, recruitOnly: true,
        deadlineStart: true, selectionDeadline: true, exhibitStartDate: true, exhibitDate: true,
        managers: { select: { gallery: { select: { id: true, name: true, handle: true, status: true } } } },
      },
    });
    if (!ex) return null;
    const typeLabel = exhibitionTypeLabel(ex.type);
    const image = ex.imageUrl || ex.images[0]?.url || null;
    const galleries = new Map((ex.gallery ? [ex.gallery] : []).map((g) => [g.id, g]));
    if (ex.hostType === 'ADMIN') for (const { gallery: g } of ex.managers) if (g.status === 'APPROVED') galleries.set(g.id, g);
    return {
      // 아트링크 주최 공모는 주관 갤러리가 없을 수 있다(2026-09-10). 그땐 주최 이름을 빼고 '작가 모집'만 —
      // 갤러리 없이 올린 공고 대부분이 바깥 기관(미술관·문화재단)의 공모라 '아트링크 작가 모집'이면 아트링크가 뽑는 것처럼 읽힌다(2026-12-10)
      title: `${ex.title} | ${ex.gallery?.name ? `${ex.gallery.name} 작가 모집` : '작가 모집'} - ArtLink`,
      // 공모 소개는 서식 있는 글(HTML)일 수 있다 — 태그를 벗겨 글자만(2026-10-03)
      description: joinParts([regionLabel(ex.region), typeLabel, `마감 ${fmtKst(ex.deadline)}`, richTextPlain(ex.description)]),
      image,
      path: `/exhibitions/${id}`,
      body: await tryBody(kind, () => exhibitionBody({ ...ex, imageUrl: image }, [...galleries.values()])),
    };
  }

  if (kind === 'gallery') return galleryFields(id);

  // 커뮤니티 글(2026-11-13) — 카톡·인스타로 공유되는 칼럼·후기. 공개 글이라 그대로 싣되, 익명 글은 이름을 싣지 않는다.
  // 본문은 서버가 뽑아 둔 글(`body`)이라 문서 글도 태그가 없다. 그림은 대표 사진.
  if (kind === 'post' && typeof id === 'number') {
    const post = await prisma.post.findUnique({
      where: { id },
      select: {
        title: true, body: true, excerpt: true, images: true, cover: true, anonymous: true,
        doc: true, categoryId: true, createdAt: true,
        category: { select: { name: true, active: true } },
        series: { select: { title: true, posts: { where: SERIES_VISIBLE, orderBy: [...SERIES_POST_ORDER], select: { id: true, title: true } } } },
        author: { select: { name: true, nickname: true, deletedAt: true } },
      },
    });
    if (!post) return null;
    const who = post.anonymous || post.author.deletedAt ? undefined : (post.author.nickname || post.author.name);
    return {
      title: `${post.title} | ArtLink 커뮤니티`,
      // 문서 글은 리드(소제목·목록을 건너뛴 첫 문단들)가 미리보기에도 낫다 — 없으면 본문 앞부분
      description: joinParts([who, post.category?.name, (post.excerpt || post.body).replace(/\s+/g, ' ')]),
      image: postCover(post),   // 대표 사진(글쓴이가 고른 것, 없으면 첫 사진 — lib/postCover.ts)
      path: `/community/${id}`,
      body: await tryBody(kind, async () => {
        const [seen, related] = await Promise.all([
          guestDoc(post),   // ⚠️ 회원만 읽는 칼럼은 앞부분만 — post.doc 을 바로 쓰지 말 것
          post.category?.active
            ? prisma.post.findMany({ where: { id: { not: id }, categoryId: post.categoryId, anonymous: false }, orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, title: true } })
            : [],
        ]);
        return postBody({
          title: post.title, author: post.anonymous ? '익명' : who ?? null, category: post.category?.name ?? null, createdAt: post.createdAt,
          doc: seen.doc, series: post.anonymous ? null : post.series, related,
        });
      }),
    };
  }

  // ArtStory 소식(2026-11-14) — `/feed?story=<id>` 공유 링크. **전체공개·안 내린 소식·탈퇴 안 한 사람**만 싣는다
  // (이웃공개 소식은 누가 받을지 모르는 미리보기에 내용을 싣지 않는다). 사진은 첫 장, 글만 소식은 기본 사진.
  if (kind === 'story' && typeof id === 'number') {
    const st = await prisma.story.findFirst({
      where: { id, visibility: 'PUBLIC', hiddenAt: null, author: { deletedAt: null } },
      select: { caption: true, images: true, author: { select: { name: true, nickname: true } } },
    });
    if (!st) return null;
    const who = displayName(st.author);
    return {
      title: `${who}님의 소식 | ArtStory - ArtLink`,
      description: st.caption.replace(/\s+/g, ' ').trim() || `${who}님이 ArtStory에 올린 소식`,
      image: st.images[0] || null,
      path: `/feed?story=${id}`,
      body: await tryBody(kind, () => storyBody(who, st.caption, st.images[0] ?? null)),
    };
  }

  if (kind === 'show' && typeof id === 'number') {
    const s = await prisma.show.findFirst({
      where: { id, status: 'APPROVED', gallery: { status: 'APPROVED' } },
      select: {
        title: true,
        description: true,
        region: true,
        location: true,
        startDate: true,
        endDate: true,
        posterImage: true,
        openingHours: true, admissionFee: true, artists: true,
        gallery: { select: { id: true, name: true, handle: true } },
      },
    });
    if (!s) return null;
    return {
      title: `${s.title} | ${s.gallery.name} 전시 - ArtLink`,
      description: joinParts([
        regionLabel(s.region),
        `${fmtKst(s.startDate)}~${fmtKst(s.endDate)}`,
        s.location,
        richTextPlain(s.description),   // 서식 있는 글 — 태그를 벗겨서
      ]),
      image: s.posterImage || null,
      path: `/shows/${id}`,
      body: await tryBody(kind, () => showBody(s)),
    };
  }

  // portfolio — userId 또는 @handle. `?work=` 가 있으면 그 작품이 미리보기의 주인공(카톡·인스타 공유용).
  if (kind !== 'portfolio') return null;
  const userWhere = typeof id === 'number' ? { id } : { handle: id.slice(1) };
  const p = await prisma.portfolio.findFirst({
    // 화면(`GET /portfolio/:id`)과 같은 조건 — 작가가 아니게 된 사람(역할 변경)의 홈페이지는 없는 페이지다(2026-12-19)
    where: { user: { ...userWhere, deletedAt: null, role: 'ARTIST' } },
    select: {
      biography: true, tagline: true, statement: true, career: true, seriesInfo: true,
      user: { select: { id: true, name: true, nickname: true, handle: true } },
      images: {
        select: { id: true, url: true, title: true, medium: true, sizeText: true, year: true, description: true, series: true },
        orderBy: { order: 'asc' },
      },
    },
  });
  // `/@handle` 은 작가일 수도 갤러리일 수도 있다 — 작가가 없으면 갤러리로 넘긴다(routes/handle.ts 와 같은 순서)
  if (!p) return typeof id === 'number' ? null : galleryFields(id);
  const artist = displayName(p.user);
  // 정식 주소는 핸들이 있으면 `/@handle` — 공유 링크가 숫자보다 사람에게 남는다
  const base = p.user.handle ? `/@${p.user.handle}` : `/portfolio/${p.user.id}`;
  const w = work ? p.images.find((i) => i.id === work) : undefined;
  if (w) {
    const caption = joinParts([w.medium, w.sizeText, w.year]);
    return {
      title: `${w.title?.trim() || '작품'} — ${artist} | ArtLink`,
      description: caption || `${artist} 작가의 작품`,
      image: w.url,
      path: `${base}?work=${w.id}`,
      body: await tryBody(kind, () => workBody(w, artist, base)),
    };
  }
  return {
    title: `${artist} 작가 포트폴리오 - ArtLink`,
    description: p.biography?.trim() || `${artist} 작가의 작품과 이력을 ArtLink에서 확인하세요.`,
    image: p.images[0]?.url || null,
    path: base,
    body: await tryBody(kind, () => portfolioBody({ ...p, artist, works: p.images })),
  };
}

// ── 인메모리 캐시 (TTL 60초, 상한 500) ────────────────────────────────
// 없는 id(null)도 캐시한다 — /exhibitions/1..9999 식 열거로 DB를 때리지 못하게.
const cache = new Map<string, { value: SeoFields | null; exp: number }>();

/** 전부 버린다 — 여러 글의 공개 범위가 한꺼번에 바뀔 때(`lib/searchNotify.ts columnRulesChanged`) · 테스트의 케이스 간 격리 */
export function clearSeoCache(): void {
  cache.clear();
  cacheChars = 0;
  clearListBodies();
}

/** 그 화면이 바뀌었거나 사라졌다 — 60초를 기다리지 않고 다음 요청이 새로 읽게(`lib/searchNotify.ts`) */
export function forgetSeo(kind: 'exhibition' | 'post', id: number): void {
  const key = `${kind}:${id}:`;
  cacheChars -= sizeOf(cache.get(key)?.value ?? null);
  cache.delete(key);
}

/** 본문까지 들고 있게 되면서(2026-12-19) 개수만으로는 메모리를 못 막는다 — 글자 수 합도 본다(약 16MB) */
const CACHE_MAX_CHARS = 8_000_000;
let cacheChars = 0;
const sizeOf = (f: SeoFields | null): number => f?.body?.length ?? 0;
function remember(key: string, entry: { value: SeoFields | null; exp: number }): void {
  const drop = (k: string) => { cacheChars -= sizeOf(cache.get(k)?.value ?? null); cache.delete(k); };
  if (cache.has(key)) drop(key);
  while (cache.size > 0 && (cache.size >= CACHE_MAX || cacheChars + sizeOf(entry.value) > CACHE_MAX_CHARS)) drop(cache.keys().next().value as string);
  cache.set(key, entry);
  cacheChars += sizeOf(entry.value);
}

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('seo-meta-timeout')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function getSeoFields(kind: SeoKind, id: SeoId, work: number | null = null): Promise<SeoFields | null> {
  const key = `${kind}:${id}:${work ?? ''}`;
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.exp > now) return hit.value;

  const value = await withTimeout(fetchSeoFields(kind, id, work), DB_TIMEOUT_MS);

  remember(key, { value, exp: now + CACHE_TTL_MS });
  return value;
}

/**
 * index.html 템플릿 로더 — 기동 후 최초 1회만 읽어 메모리에 보관.
 * 읽기 실패 시 null을 캐싱해 주입 기능만 비활성화한다(사이트는 정상 동작).
 */
export function createTemplateLoader(filePath: string): () => string | null {
  let cached: string | null | undefined;
  return () => {
    if (cached !== undefined) return cached;
    try {
      cached = fs.readFileSync(filePath, 'utf-8');
    } catch (err) {
      logger.warn('SEO', `index.html 템플릿 로드 실패 — 메타 주입 비활성화: ${(err as Error).message}`);
      cached = null;
    }
    return cached;
  };
}

/** rate limit 초과 표시 — 차단이 아니라 '주입만 생략'하기 위한 플래그 */
export const SEO_RATE_LIMITED = Symbol.for('artlink.seoRateLimited');

/** 없으면 404 로 답하는 화면(2026-12-27, 규칙 101) — 지운 공고·칼럼이 200 이면 검색엔진이 없는 글을 계속 결과에 둔다 */
const GONE_KINDS: readonly SeoKind[] = ['exhibition', 'post'];

/**
 * **우리 앱**인가. 안드로이드 앱 껍데기는 우리 서버가 4xx 를 주면 화면을 '아트링크에 연결하지 못했어요'로 바꾼다(ArtLinkShellPlugin
 * `onReceivedHttpError`, 규칙 79) — 갤러리가 심사 중인 자기 공고를 알림으로 열어도 막힌다. 이미 깔린 앱은 고칠 수 없어 앱에는 예전처럼 200 을 준다.
 * 화면 내용은 같고 상태 숫자만 다르다.
 *  - UA 의 `ArtLinkApp/` — 앱이 직접 여는 화면(안드로이드·iOS)
 *  - `X-Requested-With: cc.artlink.app` — 안드로이드 WebView 가 붙이는 앱 이름. 서비스워커를 거친 화면 이동에는 UA 의 앱 이름이 빠지고 이것만 남는다(2026-12-27 에뮬레이터 실측)
 * ⚠️ UA 의 `; wv)`(안드로이드 WebView)로 넓히지 말 것 — 카카오톡·네이버 앱처럼 **남의 앱** 안에서 연 화면까지 전부 200 이 된다.
 */
const isOurApp = (req: Request): boolean => /ArtLinkApp\//.test(req.get('user-agent') ?? '') || req.get('x-requested-with') === 'cc.artlink.app';

/**
 * 상세 페이지 핸들러. 조건 미달이면 next()로 흘려보내 기존 SPA 와일드카드가 처리한다.
 * → 최악의 경우가 "현재 동작(기본 meta)"이 되도록 설계.
 */
export function createSeoHandler(kind: SeoKind, loadTemplate: () => string | null) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (process.env.SEO_META === 'off') return next();
      if ((req as unknown as Record<symbol, unknown>)[SEO_RATE_LIMITED]) return next();

      // 목록 화면 — 제목·설명은 정해 둔 글, 본문은 60초마다 뒤에서 새로 만드는 목록(`listBody` — DB 를 기다리지 않는다)
      if (kind === 'page') {
        const fields = pageFields(req.path);
        const template = fields ? loadTemplate() : null;
        const html = fields && template ? injectMeta(template, buildMetaTags(fields)) : null;
        if (!html) return next();
        res.set('Cache-Control', 'no-store');
        res.type('html').send(injectBody(html, await listBody(fields!.path, fields!.title, fields!.description)));
        return;
      }

      // `/@:handle` 라우트는 handle 파라미터로, ArtStory 는 `/feed?story=<id>` 쿼리로 온다
      const raw = kind === 'story'
        ? req.query.story
        : req.params.id ?? req.params.userId ?? (req.params.handle !== undefined ? `@${req.params.handle}` : undefined);
      const id = parseSeoId(raw);
      if (id === null) return next();

      const template = loadTemplate();
      if (!template) return next();

      const work = kind === 'portfolio' ? parseSeoWork(req.query.work) : null;
      const fields = await getSeoFields(kind, id, work);
      if (!fields) {
        if (!GONE_KINDS.includes(kind) || isOurApp(req)) return next();
        // 없는 글·지운 글·심사 중인 공고를 가리지 않는다(규칙 23) — 상태만 404 고 화면은 그대로 떠서 '찾을 수 없습니다'(주인이면 자기 공고)를 그린다.
        // DB 를 못 읽은 것은 여기로 오지 않는다(던져서 아래 catch → 200) — 잠깐의 장애로 멀쩡한 글이 검색에서 빠지지 않게.
        res.status(404).set('Cache-Control', 'no-store');
        res.type('html').send(template);
        return;
      }

      const html = injectMeta(template, buildMetaTags(fields));
      if (!html) return next();

      res.set('Cache-Control', 'no-store');
      res.type('html').send(injectBody(html, fields.body));
    } catch (err) {
      logger.warn('SEO', `메타 주입 생략(${kind}): ${(err as Error).message}`);
      next();
    }
  };
}
