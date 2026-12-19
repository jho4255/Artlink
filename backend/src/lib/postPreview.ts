/**
 * 칼럼 '회원만 읽기' (2026-12-07, 규칙 95) — 비회원은 그 탭 글의 **앞부분만** 받는다.
 *
 * - 사용자 결정: [칼럼] 탭에만 · 관리자 마이페이지 [개발자 도구] 의 스위치로 켜고 끈다(`PUT /api/admin/dev-settings {columnMembersOnly}`).
 *   켤 때 이름이 '칼럼'인 탭을 찾아 그 **id 를 적어 둔다**(AppSetting `membersOnlyTabId`) — 탭 이름을 바꿔도 계속 적용된다.
 * - 회원(역할 무관 — 일반·작가·갤러리·관리자)은 전부 읽는다. 판정은 로그인 여부 하나.
 * - ⚠️⚠️ **숨기는 건 서버다** — 화면에서 흐리게만 하면 응답에 글이 다 들어 있어 주소만 알면 읽힌다.
 *   상세 응답의 `doc`·`body`·`images`·`comments`·`poll` 을 모두 앞부분 기준으로 바꿔 보낸다(routes/community.ts `GET /:id`).
 * - 목록 카드·공유 미리보기(seoMeta)·검색 결과의 제목·요약(첫 문장들)은 그대로 — 바깥에서 들어올 길을 막지 않는다.
 *
 * 앞부분 = **내용이 있는 맨 바깥 덩어리 3개**(빈 문단·소제목·구분선은 세지 않는다 — 소제목은 그 사이에 있으면 함께 간다).
 * 짧은 글은 덩어리의 **40%까지만**(최소 1) — 덩어리 3개짜리 글에서 3개를 다 보여 주면 벽이 의미가 없다.
 * 앞부분이 글 전체면(덩어리 1개짜리 글) 자르지 않는다 — 벽도 없다.
 */
import prisma from './prisma';
import { getSetting, MEMBERS_ONLY_TAB } from './appSettings';
import { legacyToPostDoc, type PostDoc, type PostNode } from './postDoc';

export const PREVIEW_RULE = { maxBlocks: 3, maxShare: 0.4 } as const;
/** 켤 때 찾는 탭 이름 */
export const MEMBERS_ONLY_TAB_NAME = '칼럼';

const inlineText = (n: PostNode): string =>
  (n.content ?? []).map((x) => (x.type === 'text' ? x.text ?? '' : '')).join('');

/** 내용이 있는 덩어리인가 — 빈 문단·소제목·구분선은 세지 않는다 */
export function isContentBlock(n: PostNode): boolean {
  switch (n.type) {
    case 'paragraph': return inlineText(n).trim().length > 0;
    case 'heading':
    case 'horizontalRule': return false;
    case 'figure': return typeof n.attrs?.src === 'string' && n.attrs.src.length > 0;
    case 'gallery': return Array.isArray(n.attrs?.items) && (n.attrs.items as unknown[]).length > 0;
    default: return true;   // 목록·인용·팁 상자·동영상·유튜브·투표
  }
}

/**
 * 앞부분. `blocks` = 보낸 맨 바깥 노드 수 = 전체 문서에서 **이어 읽을 자리**(가입하고 돌아오면 화면이 거기로 내려간다).
 * 자르지 않으면 `cut: false` 와 원래 문서.
 */
export function previewDoc(doc: PostDoc): { doc: PostDoc; cut: boolean; blocks: number } {
  const content = doc.content ?? [];
  const total = content.filter(isContentBlock).length;
  const keep = Math.min(PREVIEW_RULE.maxBlocks, Math.max(1, Math.floor(total * PREVIEW_RULE.maxShare)));
  if (total <= keep) return { doc, cut: false, blocks: content.length };
  let seen = 0;
  let end = 0;
  for (let i = 0; i < content.length; i++) {
    if (!isContentBlock(content[i]!)) continue;
    seen += 1;
    if (seen === keep) { end = i + 1; break; }
  }
  return { doc: { type: 'doc', content: content.slice(0, end) }, cut: true, blocks: end };
}

/** 지금 '회원만 읽기' 탭 id — 꺼져 있으면 null */
export async function membersOnlyTabId(): Promise<number | null> {
  const v = await getSetting(MEMBERS_ONLY_TAB);
  const n = v == null ? NaN : Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * 비회원이 이 글을 열 때 받는 문서(2026-12-19) — 상세 응답(`GET /community/:id`)과 검색용 HTML(`seoBody.ts`)이 **같이** 쓴다.
 * ⚠️⚠️ 자르는 규칙을 두 곳에 두지 말 것 — 한쪽이 전문을 내보내면 '페이지 소스 보기'로 회원만 읽는 글이 다 읽힌다.
 * 스위치를 못 읽으면(DB 오류) 던진다 — 모르는 채로 전문을 주지 않는다.
 */
export async function guestDoc(post: { categoryId: number | null; doc: unknown; body: string; images: string[] }): Promise<{ doc: PostDoc; cut: boolean; blocks: number }> {
  const tab = await membersOnlyTabId();
  const doc = (post.doc as PostDoc | null) ?? legacyToPostDoc(post.body, post.images);
  return tab != null && post.categoryId === tab ? previewDoc(doc) : { doc, cut: false, blocks: doc.content.length };
}

/** 켤 때 고를 탭 — 이름이 '칼럼'인 탭(보이는 탭 먼저) */
export function findColumnTab() {
  return prisma.postCategory.findFirst({
    where: { name: MEMBERS_ONLY_TAB_NAME },
    orderBy: [{ active: 'desc' }, { id: 'asc' }],
    select: { id: true, name: true },
  });
}

/**
 * 홈 칼럼 칸이 보여 줄 탭(2026-12-10, 규칙 96) — '회원만 읽기' 스위치가 적어 둔 탭이 먼저(이름을 바꿔도 따라간다),
 * 없으면(꺼짐 · 적어 둔 탭이 지워짐) 이름이 '칼럼'인 탭. 숨긴 탭이면 null.
 * ⚠️ 규칙 95 와 **같은 판정**이어야 한다 — 홈이 가리키는 칼럼과 '회원만 읽기'가 걸리는 칼럼이 달라지면 안 된다. 화면은 탭 이름으로 찾지 않는다.
 */
export async function activeColumnTab(): Promise<{ id: number; name: string; slug: string } | null> {
  const select = { id: true, name: true, slug: true, active: true } as const;
  const id = await membersOnlyTabId();
  const stored = id ? await prisma.postCategory.findUnique({ where: { id }, select }) : null;
  const tab = stored ?? await prisma.postCategory.findFirst({
    where: { name: MEMBERS_ONLY_TAB_NAME },
    orderBy: [{ active: 'desc' }, { id: 'asc' }],
    select,
  });
  return tab && tab.active ? { id: tab.id, name: tab.name, slug: tab.slug } : null;
}

/** 개발자 도구 카드가 보여 줄 것 — 켜져 있는가 · 대상 탭(켜져 있으면 적어 둔 탭, 아니면 켜면 걸릴 탭 — 없으면 null) */
export async function membersOnlyState(): Promise<{ on: boolean; tab: { id: number; name: string } | null }> {
  const id = await membersOnlyTabId();
  const stored = id ? await prisma.postCategory.findUnique({ where: { id }, select: { id: true, name: true } }) : null;
  if (stored) return { on: true, tab: stored };
  return { on: false, tab: await findColumnTab() };   // 적어 둔 탭이 지워졌으면 꺼진 것으로 본다
}
