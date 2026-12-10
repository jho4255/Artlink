/**
 * 커뮤니티 글의 대표 사진(2026-12-10, 사용자: "사진이 여러 개일 경우 대표사진을 설정 — 글 다 쓰고 올리기 할 때 사진 여러 개인 경우만 선택") —
 * 목록 카드 · 홈 칼럼 칸 · 이 탭의 다른 글 · 시리즈 표지 · [내 글 넣기] 후보 · 공유 미리보기(seoMeta)가 쓰는 그림.
 *
 * - 고르는 곳은 글쓰기 화면의 [등록]/[수정 완료] 뒤 '대표 사진' 창 **하나**(사진이 2장 이상일 때만). 편집기 안 [표지로] 단추는 두지 않는다
 *   (규칙 80 2차 ① — 쓰는 동안 챙길 것을 늘리지 않는다. 그때 '늘 첫 사진'으로 정했던 것을 이 창으로 바꿨다).
 * - 저장은 `Post.cover` — **이 글의 사진 가운데 하나일 때만** 받는다(바깥 주소·글에 없는 사진은 null). null 이면 첫 사진.
 * - ⚠️ 읽을 때도 `images` 에 아직 있는지 본다 — 대표 사진 칸이 없는 옛 화면으로 고쳐 그 사진을 빼도, 빠진 사진이 표지로 남지 않게.
 * - 동영상은 대표가 되지 않는다(`images` 는 사진만 — 문서 속 순서).
 */

/** 보여 줄 대표 사진 — 고른 사진이 아직 글에 있으면 그것, 아니면 첫 사진(사진이 없으면 null) */
export function postCover(p: { images: string[]; cover?: string | null }): string | null {
  return p.cover && p.images.includes(p.cover) ? p.cover : p.images[0] ?? null;
}

/** 저장할 대표 사진 — 이 글의 사진 가운데 하나만. 사진이 2장 미만이면 고를 게 없으니 null(= 첫 사진을 따라간다) */
export function pickCover(raw: unknown, images: string[]): string | null {
  return images.length >= 2 && typeof raw === 'string' && images.includes(raw) ? raw : null;
}
