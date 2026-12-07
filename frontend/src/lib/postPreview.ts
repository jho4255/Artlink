/**
 * 칼럼 '회원만 읽기' (2026-12-07, 규칙 95) — 화면 쪽 도우미. **자르는 건 서버**(backend `lib/postPreview.ts`):
 * 비회원이 [칼럼] 탭 글을 열면 상세 응답이 앞부분만 싣고 `preview: { from }` 을 준다. 화면은 끝을 흐리게 하고 벽(MembersWall)을 그린다.
 * `from` = 전체 문서에서 이어 읽을 자리(맨 바깥 노드 번호) — 가입·로그인하고 돌아오면 그 자리로 내려간다(`?from=`).
 */
export interface PostPreview { from: number }

export const CONTINUE_PARAM = 'from';

/** 가입·로그인하고 돌아올 주소 — 이어 읽을 자리를 단다 */
export function continueHref(postId: number | string, from: number): string {
  return `/community/${postId}?${CONTINUE_PARAM}=${from}`;
}

/** 주소의 이어 읽을 자리 — 없거나 이상하면 null */
export function readContinue(params: URLSearchParams): number | null {
  const raw = params.get(CONTINUE_PARAM);
  if (raw == null) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** 이어 읽을 자리의 요소 — 본문(`.post-body`)의 n 번째 자식. 글이 그만큼 길지 않으면 null */
export function continueTarget(root: ParentNode | null, from: number): Element | null {
  const body = root?.querySelector('.post-body');
  return body?.children.item(from) ?? null;
}
