/**
 * SEO 메타 주입 (프로그래매틱 SEO) — 2026-08
 *
 * ## 왜 필요한가
 * 프론트는 SPA라 서버가 내려주는 HTML이 모든 URL에서 동일하다. 그래서
 *  - 검색엔진: 공모/갤러리 수백 개가 전부 같은 title/description으로 보여 중복 페이지 취급
 *  - 카톡/페북 공유봇: **JS를 실행하지 않으므로** 어떤 링크를 공유해도 미리보기가 동일
 * 이 모듈은 상세 페이지 요청에 한해 `index.html`의 meta 블록만 서버에서 갈아끼운다.
 * (SSR 도입 아님 — React 렌더링 경로는 전혀 바뀌지 않는다.)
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
}

/** 공개 URL 기준값. Render 환경변수 PUBLIC_BASE_URL로 덮어쓸 수 있다. */
export function baseUrl(): string {
  return (process.env.PUBLIC_BASE_URL || 'https://artlink.cc').replace(/\/+$/, '');
}

/**
 * HTML 속성값 이스케이프.
 * 값이 들어가는 문맥은 `content="..."`(따옴표로 감싼 속성값) 하나뿐이므로
 * 아래 5글자 치환이면 이 문맥에서 이론적으로 완전하다. 제어문자/개행은 먼저 제거한다.
 */
export function escapeAttr(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 공백 정규화 + 길이 제한 (이스케이프 전에 자른다 — 엔티티가 반토막 나지 않도록) */
export function clampText(raw: unknown, max: number): string {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`;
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

/** og:image URL 화이트리스트 — https 절대경로 또는 /uploads/ 상대경로만 허용 */
export function safeImageUrl(raw: unknown): string | null {
  if (!raw) return null;
  const v = String(raw).trim();
  if (/^https:\/\/[^\s"'<>]+$/.test(v)) return v;
  if (/^\/uploads\/[\w./-]+$/.test(v)) return `${baseUrl()}${v}`;
  return null;
}

// 지역 이름은 lib/regions.ts 한 곳 — 여기 따로 적어 둔 표에 인천·대구·울산이 빠져 공유 미리보기에 'INCHEON' 이 그대로 찍혔다

/** KST 달력 날짜 표기 (날짜 경계는 KST 기준 — CLAUDE.md Critical Constraints 14) */
function fmtKst(d?: Date | null): string {
  if (!d) return '';
  const k = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return `${k.getUTCFullYear()}.${String(k.getUTCMonth() + 1).padStart(2, '0')}.${String(k.getUTCDate()).padStart(2, '0')}`;
}

const joinParts = (parts: (string | undefined | null)[]) => parts.filter(Boolean).join(' · ');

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

/** 공개 노출 이름 — 닉네임 우선 (CLAUDE.md 공개 노출 정책) */
const displayName = (u?: { name?: string | null; nickname?: string | null } | null) =>
  (u?.nickname?.trim() || u?.name || '작가').trim();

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
    },
  });
  if (!g) return null;
  // 별점은 2026-09-10 에 없앴다 — 검색결과·카톡 미리보기에도 안 싣는다(있는 척하면 안 된다).
  // 리뷰 **개수**는 별점과 무관하므로 남긴다.
  const reviews = g.reviewCount > 0 ? `리뷰 ${g.reviewCount}개` : undefined;
  return {
    title: `${g.name} | 갤러리 - ArtLink`,
    description: joinParts([regionLabel(g.region), reviews, g.description]),
    image: g.mainImage || g.images[0]?.url || null,
    path: g.handle ? `/@${g.handle}` : `/galleries/${g.id}`,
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
        gallery: { select: { name: true } },
        images: { select: { url: true }, orderBy: { order: 'asc' }, take: 1 },
      },
    });
    if (!ex) return null;
    const typeLabel = ex.type === 'ART_FAIR' ? '아트페어' : ex.type === 'GROUP' ? '단체전' : '개인전';
    return {
      // 아트링크 주최 공모는 주관 갤러리가 없을 수 있다(2026-09-10). 그땐 주최 이름을 빼고 '작가 모집'만 —
      // 갤러리 없이 올린 공고 대부분이 바깥 기관(미술관·문화재단)의 공모라 '아트링크 작가 모집'이면 아트링크가 뽑는 것처럼 읽힌다(2026-12-10)
      title: `${ex.title} | ${ex.gallery?.name ? `${ex.gallery.name} 작가 모집` : '작가 모집'} - ArtLink`,
      // 공모 소개는 서식 있는 글(HTML)일 수 있다 — 태그를 벗겨 글자만(2026-10-03)
      description: joinParts([regionLabel(ex.region), typeLabel, `마감 ${fmtKst(ex.deadline)}`, richTextPlain(ex.description)]),
      image: ex.imageUrl || ex.images[0]?.url || null,
      path: `/exhibitions/${id}`,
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
        category: { select: { name: true } },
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
        gallery: { select: { name: true } },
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
    };
  }

  // portfolio — userId 또는 @handle. `?work=` 가 있으면 그 작품이 미리보기의 주인공(카톡·인스타 공유용).
  if (kind !== 'portfolio') return null;
  const userWhere = typeof id === 'number' ? { id } : { handle: id.slice(1) };
  const p = await prisma.portfolio.findFirst({
    where: { user: { ...userWhere, deletedAt: null } },
    select: {
      biography: true,
      user: { select: { id: true, name: true, nickname: true, handle: true } },
      images: {
        select: { id: true, url: true, title: true, medium: true, sizeText: true, year: true },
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
    };
  }
  return {
    title: `${artist} 작가 포트폴리오 - ArtLink`,
    description: p.biography?.trim() || `${artist} 작가의 작품과 이력을 ArtLink에서 확인하세요.`,
    image: p.images[0]?.url || null,
    path: base,
  };
}

// ── 인메모리 캐시 (TTL 60초, 상한 500) ────────────────────────────────
// 없는 id(null)도 캐시한다 — /exhibitions/1..9999 식 열거로 DB를 때리지 못하게.
const cache = new Map<string, { value: SeoFields | null; exp: number }>();

/** 테스트 전용 — 케이스 간 캐시 격리 */
export function clearSeoCache(): void {
  cache.clear();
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

  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { value, exp: now + CACHE_TTL_MS });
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

/**
 * 상세 페이지 핸들러. 조건 미달이면 next()로 흘려보내 기존 SPA 와일드카드가 처리한다.
 * → 최악의 경우가 "현재 동작(기본 meta)"이 되도록 설계.
 */
export function createSeoHandler(kind: SeoKind, loadTemplate: () => string | null) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (process.env.SEO_META === 'off') return next();
      if ((req as unknown as Record<symbol, unknown>)[SEO_RATE_LIMITED]) return next();

      // 목록 화면 — DB 를 보지 않는다(정해 둔 제목·설명)
      if (kind === 'page') {
        const fields = pageFields(req.path);
        const template = fields ? loadTemplate() : null;
        const html = fields && template ? injectMeta(template, buildMetaTags(fields)) : null;
        if (!html) return next();
        res.set('Cache-Control', 'no-store');
        res.type('html').send(html);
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
      if (!fields) return next();

      const html = injectMeta(template, buildMetaTags(fields));
      if (!html) return next();

      res.set('Cache-Control', 'no-store');
      res.type('html').send(html);
    } catch (err) {
      logger.warn('SEO', `메타 주입 생략(${kind}): ${(err as Error).message}`);
      next();
    }
  };
}
