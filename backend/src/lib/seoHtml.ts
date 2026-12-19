/**
 * 검색용 HTML 의 글자 도우미 — meta(`seoMeta.ts`)와 본문(`seoBody.ts`)이 같이 쓴다(2026-12-19 seoMeta 에서 옮겼다).
 * ⚠️ 사용자가 쓴 값이 HTML 이 되는 길은 늘 `escapeAttr` 를 거친다 — 여기를 건너뛰고 문자열을 이어 붙이지 말 것(저장형 XSS).
 */

/** 공개 URL 기준값. Render 환경변수 PUBLIC_BASE_URL로 덮어쓸 수 있다. */
export function baseUrl(): string {
  return (process.env.PUBLIC_BASE_URL || 'https://artlink.cc').replace(/\/+$/, '');
}

/**
 * HTML 이스케이프 — 따옴표로 감싼 속성값과 태그 사이 글자, 두 문맥에서 쓴다.
 * 아래 5글자 치환이면 두 문맥 모두 새 태그·속성을 만들 수 없다. 제어문자/개행은 먼저 제거한다.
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

/** 이미지 URL 화이트리스트 — https 절대경로 또는 /uploads/ 상대경로만 허용 */
export function safeImageUrl(raw: unknown): string | null {
  if (!raw) return null;
  const v = String(raw).trim();
  if (/^https:\/\/[^\s"'<>]+$/.test(v)) return v;
  if (/^\/uploads\/[\w./-]+$/.test(v)) return `${baseUrl()}${v}`;
  return null;
}

/** KST 달력 날짜 표기 (날짜 경계는 KST 기준 — CLAUDE.md Critical Constraints 14) */
export function fmtKst(d?: Date | null): string {
  if (!d) return '';
  const k = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return `${k.getUTCFullYear()}.${String(k.getUTCMonth() + 1).padStart(2, '0')}.${String(k.getUTCDate()).padStart(2, '0')}`;
}

export const joinParts = (parts: (string | undefined | null)[]): string => parts.filter(Boolean).join(' · ');

export const exhibitionTypeLabel = (type: string): string => (type === 'ART_FAIR' ? '아트페어' : type === 'GROUP' ? '단체전' : '개인전');

/** 공개 노출 이름 — 닉네임 우선 (CLAUDE.md 공개 노출 정책) */
export const displayName = (u?: { name?: string | null; nickname?: string | null } | null): string =>
  (u?.nickname?.trim() || u?.name || '작가').trim();
