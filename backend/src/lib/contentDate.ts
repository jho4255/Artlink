/**
 * 내용이 바뀐 날 (2026-12-27, 규칙 101) — `Exhibition.contentUpdatedAt` · `Post.contentUpdatedAt`.
 *
 * ## 왜 `updatedAt` 이 아닌가
 * Prisma 의 `@updatedAt` 은 행이 한 칸이라도 바뀌면 바뀐다 — 상세를 열 때마다 조회수가 올라가므로 누가 보기만 해도 '오늘 수정'이 됐다.
 * 검색엔진은 틀린 수정일을 계속 받으면 그 사이트의 수정일을 통째로 무시한다. 그래서 **방문자에게 보이는 값이 실제로 달라졌을 때만** 적는 칸을 따로 둔다.
 *
 * ## 지킬 것
 * - 공모·글을 고치는 라우트는 저장할 값과 저장 전 값을 `exhibitionStamp`/`postStamp` 에 넣고, 나온 것을 `data` 에 펼친다.
 *   같은 값으로 다시 저장했으면 빈 객체라 날짜가 안 바뀐다. 날짜가 바뀐 때에만 네이버에 알린다(`lib/searchNotify.ts`).
 * - ⚠️ 새 칸을 만들면 방문자에게 보이는지 보고 아래 목록에 넣을 것. 조회·좋아요·댓글 수 · 고정 · 시리즈 · 탭 · 지원서 질문 · 정산은 보이는 '내용'이 아니다.
 * - `contentDate.test.ts` 가 소스를 훑어 도장 없이 보이는 칸을 고치는 곳을 막는다.
 */
import { Prisma } from '@prisma/client';

/** 공고 상세에 비회원이 보는 값. ⚠️ `customFields`(지원서 질문)는 로그인한 작가의 지원서 화면에만 있다 */
export const EXHIBITION_CONTENT_FIELDS = [
  'title', 'type', 'description', 'region', 'capacity', 'capacityMask', 'imageUrl', 'attachments', 'galleryId', 'recruitOnly',
  'deadlineStart', 'deadline', 'selectionDeadline', 'submissionDeadline', 'exhibitStartDate', 'exhibitDate', 'recruitmentClosed',
] as const;

/** 글 화면에 비회원이 보는 값. `excerpt`·`docVersion` 은 여기서 나온 값이라 따로 보지 않는다 */
export const POST_CONTENT_FIELDS = ['title', 'body', 'doc', 'images', 'videos', 'cover', 'poll', 'anonymous'] as const;

type ExhibitionField = (typeof EXHIBITION_CONTENT_FIELDS)[number];
type PostField = (typeof POST_CONTENT_FIELDS)[number];
/** 저장할 값에 든 '보이는 칸'은 저장 전 값에도 있어야 한다 — 빠뜨리면(select 에 안 넣으면) 컴파일이 막는다 */
type Before<D, F extends string> = { [K in Extract<keyof D, F>]-?: unknown };
export type ContentStamp = { contentUpdatedAt?: Date };

/** 견주기 쉬운 모양으로 — jsonb 는 키 순서가 바뀌어 돌아오므로 키를 줄 세운다. 없음(undefined·null·DbNull)은 하나로 친다 */
function canonical(v: unknown): unknown {
  if (v === undefined || v === null || v === Prisma.DbNull || v === Prisma.JsonNull) return null;
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(canonical);
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => [k, canonical(o[k])]));
  }
  return v;
}

export function sameContent(a: unknown, b: unknown): boolean {
  // 날짜 — 수정 요청(ApprovalRequest)은 날짜를 글자로 들고 있다
  if (a instanceof Date && typeof b === 'string') return a.getTime() === new Date(b).getTime();
  if (b instanceof Date && typeof a === 'string') return sameContent(b, a);
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

function stamp(fields: readonly string[], before: object, data: object): ContentStamp {
  const was = before as Record<string, unknown>;
  const next = data as Record<string, unknown>;
  // Prisma 는 undefined 를 '건드리지 않음'으로 본다
  const changed = fields.some((f) => next[f] !== undefined && !sameContent(was[f], next[f]));
  return changed ? { contentUpdatedAt: new Date() } : {};
}

/** 공모 — `data: { ...data, ...exhibitionStamp(저장 전 행, data) }` */
export function exhibitionStamp<D extends object>(before: Before<D, ExhibitionField>, data: D): ContentStamp {
  return stamp(EXHIBITION_CONTENT_FIELDS, before, data);
}

/** 커뮤니티 글 */
export function postStamp<D extends object>(before: Before<D, PostField>, data: D): ContentStamp {
  return stamp(POST_CONTENT_FIELDS, before, data);
}

/** 다른 표에 있는 것(공고 사진 · 홍보 사진 · 운영 갤러리)이 바뀌었거나, 심사를 지나 처음 보이게 됐을 때 */
export function contentChangedNow(changed = true): ContentStamp {
  return changed ? { contentUpdatedAt: new Date() } : {};
}
