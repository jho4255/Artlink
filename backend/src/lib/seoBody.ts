/**
 * 처음 보내는 HTML 에 본문 넣기 (2026-12-19, 규칙 99)
 *
 * ## 왜
 * 화면은 빈 `<div id="root"></div>` 로 먼저 오고 내용은 자바스크립트가 채운다. 구글은 처음 받은 HTML 을 먼저 읽고 화면을 그리는 건
 * 뒤로 미루고, 네이버 같은 곳은 그리지 않기도 한다 — 제목·설명만 있고 본문이 0자면 '크롤링됨 - 색인 안 됨'으로 남기 쉽다.
 * 그래서 `#root` 안에 **비회원이 그 화면에서 보는 글**을 평범한 HTML 로 먼저 넣어 보낸다. React 가 뜨면 통째로 지우고 진짜 화면을 그린다
 * (`createRoot` 는 첫 그리기에서 안의 내용을 비운다 — SSR·hydrate 가 아니다).
 *
 * ## 지킬 것
 * - ⚠️⚠️ **비회원에게 안 보이는 것을 넣지 말 것.** 회원만 읽는 칼럼은 상세 응답과 같은 함수(`postPreview.ts guestDoc`)로 자른 앞부분만,
 *   연락처·주소·이메일·가격·댓글은 싣지 않는다. 승인·탈퇴 조건은 부르는 쪽(`seoMeta.ts`)의 조회가 이미 건다.
 * - ⚠️ **로봇에게만 주지 말 것** — 모두에게 같은 HTML 이다. 로봇에게만 다른 내용을 주면 구글이 속임수(클로킹)로 본다.
 * - ⚠️ 사용자가 쓴 값은 `esc`(= escapeAttr)를 거치거나 허용 목록(`sanitizeRichText`)을 거친 HTML 만. 그 밖의 문자열 이어 붙이기 금지.
 * - 사람에게는 안 보인다 — 높이 0 으로 접어 두고, **4초가 지나도 앱이 안 뜨면**(느린 망·스크립트 실패) 글만이라도 보인다
 *   (사파리는 스크립트를 기다리는 동안 화면을 안 그려서 실패했을 때만 — 그 전과 같은 흰 화면이다).
 *   사진은 사람 화면에선 받지 않는다(`display:none` + lazy — 앱이 곧 같은 사진을 그린다).
 * - 실패하면 본문 없이 나간다(제목·설명은 그대로). 끄개 `SEO_BODY=off`.
 */
import type { Prisma } from '@prisma/client';
import prisma from './prisma';
import logger from './logger';
import { regionLabel } from './regions';
import { capacityText } from './capacity';
import { isRichHtml, richTextPlain, sanitizeRichText } from './richText';
import { openCallWhere } from './openCalls';
import { startOfTodayKstAsUtc } from './kstDate';
import { sortByInitialThenName } from './hangulIndex';
import { activeColumnTab } from './postPreview';
import { postExcerpt, safeLinkHref, type GalleryItem, type PostDoc, type PostNode } from './postDoc';
import { baseUrl, clampText, displayName, escapeAttr as esc, exhibitionTypeLabel, fmtKst, joinParts, safeImageUrl } from './seoHtml';
import { publicLinks, readLinkItems } from './linkPage';

/** 앱이 들어갈 자리 — `frontend/index.html` 에 이 모양 그대로 있어야 한다(`seoMarkers.test.ts` 가 본다) */
export const ROOT_EMPTY = '<div id="root"></div>';

/** ⚠️ 접는 속성은 요소에 직접 — 사파리는 바깥 CSS 를 받기 전엔 `<style>` 도 적용하지 않아 그 사이 본문이 펼쳐져 있었다(실측 396px). 애니메이션이 이 값을 이긴다 */
const FOLD = 'max-height:0;overflow:hidden';
const STYLE =
  '#seo-body{animation:seo-body-show .01s 4s forwards;max-width:720px;margin:0 auto;padding:0 20px;' +
  "font-family:'Pretendard Variable',Pretendard,sans-serif;font-size:16px;line-height:1.8;color:#222;word-break:keep-all;overflow-wrap:anywhere}" +
  '#seo-body h1{font-size:26px;font-weight:700;line-height:1.4;margin:24px 0 8px}#seo-body h2,#seo-body h3{font-size:18px;font-weight:700;margin:24px 0 8px}' +
  '#seo-body p{margin:0 0 14px}#seo-body img{display:none}@keyframes seo-body-show{to{max-height:200000px}}';

/** 템플릿의 빈 `#root` 안에 본문을 넣는다. 자리가 없거나 본문이 없으면 받은 그대로 */
export function injectBody(html: string, body: string | null | undefined): string {
  if (!body || process.env.SEO_BODY === 'off') return html;
  // ⚠️ String.replace 를 쓰지 말 것 — 본문 속 `$&`·`$1` 이 치환 문법으로 먹힌다
  const at = html.indexOf(ROOT_EMPTY);
  if (at === -1) return html;
  const open = '<div id="root">';
  return `${html.slice(0, at)}${open}<style>${STYLE}</style><main id="seo-body" style="${FOLD}">${body}</main></div>${html.slice(at + ROOT_EMPTY.length)}`;
}

// ── 조각 ─────────────────────────────────────────────────────────────

const flat = (v: unknown): string => String(v ?? '').replace(/\s+/g, ' ').trim();
const el = (name: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'figcaption', v: unknown): string => (flat(v) ? `<${name}>${esc(flat(v))}</${name}>` : '');
const link = (path: string, label: unknown): string => `<a href="${esc(path)}">${esc(flat(label))}</a>`;
const img = (src: unknown, alt: unknown): string => {
  const u = safeImageUrl(src);
  return u ? `<img src="${esc(u)}" alt="${esc(flat(alt))}" loading="lazy" />` : '';
};
/** 평범한 글 — 줄마다 문단 */
const paras = (v: string | null | undefined): string => (v ?? '').split(/\r?\n/).map((l) => el('p', l)).join('');
/** 서식 있는 글(공모·전시·갤러리 소개) — 저장 전에 거른 값이지만 옛 값이 있을 수 있어 한 번 더 거른다 */
const rich = (v: string | null | undefined): string => (isRichHtml(v) ? sanitizeRichText(v) ?? '' : paras(v));
const list = (items: string[]): string => (items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>` : '');
const section = (title: string, inner: string): string => (inner ? `<section>${el('h2', title)}${inner}</section>` : '');
const period = (a?: Date | null, b?: Date | null): string => [fmtKst(a), fmtKst(b)].filter(Boolean).join(' ~ ');

export const artistPath = (u: { id: number; handle: string | null }): string => (u.handle ? `/@${u.handle}` : `/portfolio/${u.id}`);
export const galleryPath = (g: { id: number; handle: string | null }): string => (g.handle ? `/@${g.handle}` : `/galleries/${g.id}`);

// ── 커뮤니티 글 ───────────────────────────────────────────────────────

const MARK_TAG: Record<string, string> = { bold: 'strong', italic: 'em', underline: 'u', strike: 's', highlight: 'mark' };

function inlineHtml(nodes: PostNode[] | undefined): string {
  return (nodes ?? []).map((n) => {
    if (n.type === 'hardBreak') return '<br />';
    if (n.type !== 'text' || !n.text) return '';
    let out = esc(n.text);
    let href: string | null = null;
    for (const m of n.marks ?? []) {
      if (m.type === 'link') href = safeLinkHref(m.attrs?.href);
      else if (MARK_TAG[m.type]) out = `<${MARK_TAG[m.type]}>${out}</${MARK_TAG[m.type]}>`;
    }
    if (!href) return out;
    const ours = href.startsWith('/') || href === baseUrl() || href.startsWith(`${baseUrl()}/`);
    return `<a href="${esc(href)}"${ours ? '' : ' rel="noopener noreferrer nofollow"'}>${out}</a>`;
  }).join('');
}

/** 글 문서 → HTML. 읽는 화면(`PostBody.tsx`)과 같은 노드를 그린다 — 모르는 노드는 건너뛴다 */
export function postDocHtml(nodes: PostNode[] | undefined): string {
  return (nodes ?? []).map((n): string => {
    const a = n.attrs ?? {};
    switch (n.type) {
      case 'paragraph': { const t = inlineHtml(n.content); return t ? `<p>${t}</p>` : ''; }
      case 'heading': { const t = inlineHtml(n.content); const h = a.level === 3 ? 'h3' : 'h2'; return t ? `<${h}>${t}</${h}>` : ''; }
      case 'bulletList': return `<ul>${postDocHtml(n.content)}</ul>`;
      case 'orderedList': return `<ol>${postDocHtml(n.content)}</ol>`;
      case 'listItem': return `<li>${postDocHtml(n.content)}</li>`;
      case 'blockquote': return `<blockquote>${postDocHtml(n.content)}</blockquote>`;
      case 'callout': return `<aside>${postDocHtml(n.content)}</aside>`;
      case 'horizontalRule': return '<hr />';
      case 'figure': { const i = img(a.src, a.alt || a.caption); return i ? `<figure>${i}${el('figcaption', a.caption)}</figure>` : ''; }
      case 'gallery': {
        const items = (Array.isArray(a.items) ? (a.items as GalleryItem[]) : []).map((it) => img(it?.src, it?.alt || a.caption)).join('');
        return items ? `<figure>${items}${el('figcaption', a.caption)}</figure>` : '';
      }
      case 'youtube':
      case 'video': return el('p', a.caption);
      case 'poll': {
        const options = Array.isArray(a.options) ? (a.options as { text?: string }[]) : [];
        return el('p', a.question) + list(options.map((o) => esc(flat(o?.text))).filter(Boolean));
      }
      default: return '';
    }
  }).join('');
}

export function postBody(p: {
  title: string;
  /** 화면에 보이는 이름 — 익명 글이면 '익명', 탈퇴한 사람이면 null */
  author: string | null; category: string | null; createdAt: Date;
  /** ⚠️ 비회원이 보는 문서 — 회원만 읽는 칼럼이면 이미 잘린 앞부분 */
  doc: PostDoc;
  series: { title: string; posts: { id: number; title: string }[] } | null;
  related: { id: number; title: string }[];
}): string {
  const titles = (rows: { id: number; title: string }[]) => list(rows.map((r) => link(`/community/${r.id}`, r.title)));
  return `<p>${link('/community', '커뮤니티')}${p.category ? ` / ${esc(flat(p.category))}` : ''}</p>` +
    `<article>${el('h1', p.title)}${el('p', joinParts([p.author, fmtKst(p.createdAt)]))}${postDocHtml(p.doc.content)}</article>` +
    (p.series ? section(`시리즈 · ${p.series.title}`, titles(p.series.posts)) : '') +
    section('이 탭의 다른 글', titles(p.related));
}

// ── 공모 · 갤러리 · 전시 ──────────────────────────────────────────────

type GalleryRef = { id: number; name: string; handle: string | null };

export function exhibitionBody(e: {
  title: string; type: string; region: string; capacity: number; capacityMask: string | null; recruitOnly: boolean;
  deadlineStart: Date | null; deadline: Date; selectionDeadline: Date | null; exhibitStartDate: Date | null; exhibitDate: Date | null;
  description: string; imageUrl: string | null;
}, galleries: GalleryRef[]): string {
  return `<p>${link('/exhibitions', '모집공고')}</p><article>${el('h1', e.title)}` +
    (galleries.length ? `<p>갤러리: ${galleries.map((g) => link(galleryPath(g), g.name)).join(', ')}</p>` : '') +
    list([
      `접수 ${esc(period(e.deadlineStart, e.deadline))}`,
      ...(e.selectionDeadline ? [`선정 마감 ${fmtKst(e.selectionDeadline)}`] : []),
      ...(!e.recruitOnly && e.exhibitDate ? [`전시 ${period(e.exhibitStartDate, e.exhibitDate)}`] : []),
      `유형 ${exhibitionTypeLabel(e.type)}`,
      `모집 인원 ${capacityText(e.capacity, e.capacityMask)}`,
      `지역 ${esc(regionLabel(e.region))}`,
    ]) +
    section('공모 소개', rich(e.description)) + img(e.imageUrl, e.title) + '</article>';
}

export function galleryBody(g: {
  name: string; region: string; description: string; detailDesc: string | null; openHours: string | null; image: string | null;
  exhibitions: { id: number; title: string; deadline: Date }[];
  shows: { id: number; title: string; startDate: Date; endDate: Date }[];
  archives: { title: string; venue: string | null; period: string | null }[];
}): string {
  return `<p>${link('/galleries', '갤러리')}</p><article>${el('h1', g.name)}${el('p', joinParts([regionLabel(g.region), g.openHours]))}` +
    `${paras(g.description)}${section('소개', rich(g.detailDesc))}${img(g.image, g.name)}` +
    section('공모', list(g.exhibitions.map((e) => `${link(`/exhibitions/${e.id}`, e.title)} · 접수 마감 ${fmtKst(e.deadline)}`))) +
    section('전시', list(g.shows.map((s) => `${link(`/shows/${s.id}`, s.title)} · ${period(s.startDate, s.endDate)}`))) +
    section('지난 전시·아트페어', list(g.archives.map((a) => esc(flat(joinParts([a.title, a.period, a.venue])))))) + '</article>';
}

/** 참여 작가 이름 — `["이름"]` 과 `[{name}]` 두 모양(routes/show.ts normalizeArtists) */
function artistNames(json: string | null): string[] {
  if (!json) return [];
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.map((a) => flat(typeof a === 'string' ? a : (a as { name?: string } | null)?.name)).filter(Boolean) : [];
  } catch { return []; }
}

export function showBody(s: {
  title: string; description: string; startDate: Date; endDate: Date; openingHours: string; admissionFee: string; location: string;
  region: string; artists: string | null; posterImage: string; gallery: GalleryRef;
}): string {
  const names = artistNames(s.artists);
  return `<p>${link('/shows', '전시')}</p><article>${el('h1', s.title)}<p>갤러리: ${link(galleryPath(s.gallery), s.gallery.name)}</p>` +
    list([
      `기간 ${period(s.startDate, s.endDate)}`,
      ...(flat(s.openingHours) ? [`관람 시간 ${esc(flat(s.openingHours))}`] : []),
      ...(flat(s.admissionFee) ? [`입장료 ${esc(flat(s.admissionFee))}`] : []),
      ...(flat(s.location) ? [`장소 ${esc(flat(s.location))}`] : []),
      `지역 ${esc(regionLabel(s.region))}`,
      ...(names.length ? [`참여 작가 ${esc(names.join(', '))}`] : []),
    ]) +
    section('전시 소개', rich(s.description)) + img(s.posterImage, s.title) + '</article>';
}

// ── 작가 홈페이지 ─────────────────────────────────────────────────────

export interface BodyWork { url: string; title: string | null; year: string | null; medium: string | null; sizeText: string | null; description: string | null; series: string | null }

/** 순서·이름은 화면(`HomepageView.tsx CAREER_LABELS`)과 같다 */
const CAREER: [string, string][] = [['education', '학력'], ['solo', '개인전'], ['group', '단체전'], ['artFair', '아트페어'], ['award', '수상 및 선정']];

function careerHtml(json: string | null): string {
  if (!json) return '';
  let v: unknown;
  try { v = JSON.parse(json); } catch { return ''; }
  if (!v || typeof v !== 'object') return '';
  return CAREER.map(([key, label]) => {
    const rows = (v as Record<string, unknown>)[key];
    if (!Array.isArray(rows)) return '';
    const items = rows.map((r: { year?: unknown; content?: unknown } | null) => esc(flat(`${r?.year ?? ''} ${r?.content ?? ''}`))).filter(Boolean);
    return items.length ? `<h3>${label}</h3>${list(items)}` : '';
  }).join('');
}

function seriesNotes(json: string | null): string {
  if (!json) return '';
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v)
      ? v.map((s: { name?: string; note?: string } | null) => (flat(s?.name) && flat(s?.note) ? el('h3', s?.name) + paras(String(s?.note)) : '')).join('')
      : '';
  } catch { return ''; }
}

const workCaption = (w: BodyWork): string => [[flat(w.title), flat(w.year)].filter(Boolean).join(', '), flat(w.medium), flat(w.sizeText)].filter(Boolean).join(' / ');
const workHtml = (w: BodyWork, artist: string): string => {
  const cap = workCaption(w);
  return `<figure>${img(w.url, joinParts([artist, cap || '작품']))}${el('figcaption', cap)}${paras(w.description)}</figure>`;
};

export function portfolioBody(p: {
  artist: string; tagline: string | null; statement: string | null; biography: string | null; career: string | null; seriesInfo: string | null; works: BodyWork[];
}): string {
  return `<p>${link('/artists', '작가')}</p><article>${el('h1', p.artist)}${el('p', p.tagline)}` +
    section('작품', p.works.map((w) => workHtml(w, p.artist)).join('') + seriesNotes(p.seriesInfo)) +
    section('작가노트', paras(p.statement)) +
    section('약력', paras(p.biography) + careerHtml(p.career)) + '</article>';
}

/** 작품 한 점을 공유한 주소(`?work=`) — 그 작품과 작가 홈페이지로 가는 길 */
export function workBody(w: BodyWork, artist: string, home: string): string {
  return `<article>${el('h1', flat(w.title) || artist)}${workHtml(w, artist)}<p>${link(home, `${artist} 작가 홈페이지`)}</p></article>`;
}

export function storyBody(who: string, caption: string, image: string | null): string {
  return `<article>${el('h1', `${who}님의 소식`)}${paras(caption)}${img(image, `${who}님의 소식`)}</article>`;
}

// ── 홈 · 목록 화면 ────────────────────────────────────────────────────

/** 모집 중인 공고 **전부**(2026-12-27) — 홈·모집공고가 같다. 공고는 새 글이 먼저 들르게 할 화면이라 몇 개로 자르지 않는다 */
const openCalls = async (): Promise<string> => {
  const rows = await prisma.exhibition.findMany({
    where: openCallWhere(),
    orderBy: [{ deadline: 'asc' }, { id: 'asc' }],
    select: { id: true, title: true, type: true, region: true, deadline: true, gallery: { select: { name: true, status: true } } },
  });
  return list(rows.map((e) => `${link(`/exhibitions/${e.id}`, e.title)} · ${esc(joinParts([
    e.gallery?.status === 'APPROVED' ? e.gallery.name : null, exhibitionTypeLabel(e.type), regionLabel(e.region), `접수 마감 ${fmtKst(e.deadline)}`,
  ]))}`));
};

const currentShows = async (take: number): Promise<string> => {
  const rows = await prisma.show.findMany({
    where: { status: 'APPROVED', gallery: { status: 'APPROVED' }, endDate: { gte: startOfTodayKstAsUtc() } },
    orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
    take,
    select: { id: true, title: true, region: true, startDate: true, endDate: true, gallery: { select: { name: true } } },
  });
  return list(rows.map((s) => `${link(`/shows/${s.id}`, s.title)} · ${esc(joinParts([s.gallery.name, regionLabel(s.region), period(s.startDate, s.endDate)]))}`));
};

/** 글 목록 — 사이트맵과 같은 범위(익명 글·숨긴 탭은 뺀다). 요약은 목록 카드와 같은 앞 문장뿐이라 회원만 읽는 칼럼의 숨긴 글이 새지 않는다 */
const posts = async (where: Prisma.PostWhereInput, take: number): Promise<string> => {
  const rows = await prisma.post.findMany({
    where: { anonymous: false, category: { active: true }, ...where },
    orderBy: [{ pinnedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }, { id: 'desc' }],
    take,
    select: {
      id: true, title: true, excerpt: true, body: true, category: { select: { name: true } },
      author: { select: { name: true, nickname: true, deletedAt: true } },
    },
  });
  return list(rows.map((p) => `${link(`/community/${p.id}`, p.title)}${el('p', joinParts([p.category?.name, p.author.deletedAt ? null : displayName(p.author)]))}${el('p', p.excerpt || postExcerpt(p.body))}`));
};

const LISTS: Record<string, () => Promise<string>> = {
  '/': async () => {
    const tab = await activeColumnTab();
    const [calls, columns, recent, shows] = await Promise.all([
      openCalls(), tab ? posts({ categoryId: tab.id, notice: false }, 3) : '', posts(tab ? { categoryId: { not: tab.id } } : {}, 5), currentShows(5),
    ]);
    const nav = list([
      link('/exhibitions', '작가 공모 · 모집공고'), link('/galleries', '갤러리'), link('/shows', '전시'), link('/artists', '작가'), link('/community', '커뮤니티 · 칼럼'),
    ]);
    return nav + section('모집 중인 공모', calls) + section('칼럼', columns) + section('커뮤니티', recent) + section('전시', shows);
  },
  '/exhibitions': () => openCalls(),
  // 링크 모음(규칙 102) — 관리자가 고친 목록. 주소는 저장할 때 https·사이트 안 경로만 받았다(linkPage.isAllowedLinkUrl)
  '/links': async () => list(publicLinks(await readLinkItems()).map((l) => link(l.url, l.label))),
  '/shows': () => currentShows(100),
  '/community': () => posts({}, 20),
  '/galleries': async () => {
    const rows = await prisma.gallery.findMany({
      where: { status: 'APPROVED' }, orderBy: [{ viewCount: 'desc' }, { id: 'desc' }], take: 100,
      select: { id: true, handle: true, name: true, region: true, description: true },
    });
    return list(rows.map((g) => `${link(galleryPath(g), g.name)} · ${esc(joinParts([regionLabel(g.region), clampText(richTextPlain(g.description), 160)]))}`));
  },
  '/artists': async () => {
    const rows = await prisma.portfolio.findMany({
      where: { user: { deletedAt: null, role: 'ARTIST' }, images: { some: {} } }, take: 500,
      select: { user: { select: { id: true, handle: true, name: true, nickname: true } } },
    });
    return list(sortByInitialThenName(rows.map((r) => ({ id: r.user.id, handle: r.user.handle, name: displayName(r.user) }))).map((a) => link(artistPath(a), a.name)));
  },
};

/**
 * 홈·목록 본문은 60초마다 새로 만든다. ⚠️ 가장 많이 열리는 화면이라 **DB 를 기다리게 하지 않는다** — 지난 것이 있으면 그걸 바로 주고
 * 뒤에서 새로 만든다(한 번에 하나). 기다리는 건 아직 만든 적이 없을 때 만들기를 시작한 그 요청뿐이고 그것도 `FIRST_WAIT_MS` 까지.
 */
const LIST_TTL_MS = 60_000;
const LIST_RETRY_MS = 10_000;
const FIRST_WAIT_MS = 1_500;
const lists = new Map<string, { html: string | null; exp: number; pending: Promise<void> | null }>();

/** 테스트 전용 */
export function clearListBodies(): void { lists.clear(); }

/** 그 목록 화면의 기억만 버린다 — 관리자가 고친 내용이 다음 요청에 바로 나가게(링크 모음 페이지, 규칙 102) */
export function forgetListBody(path: string): void { lists.delete(path); }

export async function listBody(path: string, title: string, description: string): Promise<string | null> {
  const build = Object.prototype.hasOwnProperty.call(LISTS, path) ? LISTS[path] : undefined;
  if (!build || process.env.SEO_BODY === 'off') return null;
  const slot = lists.get(path) ?? { html: null, exp: 0, pending: null };
  lists.set(path, slot);
  const start = slot.exp <= Date.now() && !slot.pending;
  if (start) {
    slot.pending = build()
      .then((inner) => { slot.html = el('h1', title) + el('p', description) + inner; slot.exp = Date.now() + LIST_TTL_MS; })
      .catch((err) => { slot.exp = Date.now() + LIST_RETRY_MS; logger.warn('SEO', `목록 본문 생략(${path}): ${(err as Error).message}`); })
      .finally(() => { slot.pending = null; });
  }
  // 만들기 시작한 요청만 기다린다 — DB 가 멈춰 있을 때 홈을 여는 사람마다 1.5초씩 늦어지지 않게
  if (start && slot.html === null && slot.pending) {
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([slot.pending, new Promise<void>((r) => { timer = setTimeout(r, FIRST_WAIT_MS); })]);
    clearTimeout(timer);
  }
  return slot.html;
}
