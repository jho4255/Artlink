/**
 * 링크 모음 페이지(`/links`, 2026-12-27, 규칙 102) — 화면 쪽 규칙.
 *
 * ⚠️ `isAllowedLinkUrl` 은 서버 `backend/src/lib/linkPage.ts` 의 거울이다 — 바꾸면 둘 다(테스트가 같은 입력으로 대조한다).
 *    편집 화면이 저장 전에 그 칸에서 바로 알려 주는 데만 쓰고, 최종 판정은 서버가 한다.
 */

export const LINK_MAX = 30;
export const LINK_LABEL_MAX = 40;
export const LINK_URL_MAX = 500;

export interface LinkItem {
  label: string;
  url: string;
  highlight: boolean;
  visible: boolean;
}
export type PublicLink = Omit<LinkItem, 'visible'>;

export const LINK_URL_HINT = '주소는 https:// 로 시작하거나 아트링크 안의 주소(/로 시작)여야 해요.';

/** https 주소 또는 사이트 안 경로(`/…`, `//`·`/\` 는 다른 호스트라 아님) */
export function isAllowedLinkUrl(raw: string): boolean {
  const u = raw.trim();
  if (!u || u.length > LINK_URL_MAX) return false;
  if (/\s/.test(u)) return false;
  if (u.startsWith('/')) return !u.startsWith('//') && !u.startsWith('/\\');
  try {
    const parsed = new URL(u);
    return parsed.protocol === 'https:' && !!parsed.hostname && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

/** 칸의 문제 — 없으면 null. 저장 전 그 칸에 빨갛게 보여 준다 */
export function linkProblem(item: Pick<LinkItem, 'label' | 'url'>): { field: 'label' | 'url'; message: string } | null {
  const label = item.label.trim();
  if (!label) return { field: 'label', message: '버튼 글자를 적어 주세요.' };
  if (label.length > LINK_LABEL_MAX) return { field: 'label', message: `버튼 글자는 ${LINK_LABEL_MAX}자까지예요.` };
  if (!isAllowedLinkUrl(item.url)) return { field: 'url', message: LINK_URL_HINT };
  return null;
}

const OWN_HOSTS = new Set(['artlink.cc', 'www.artlink.cc']);

/**
 * 우리 사이트 안이면 앱 안에서 옮길 경로(`/exhibitions`), 바깥이면 null.
 * `https://artlink.cc/…` 로 적어도 안쪽으로 본다 — 새 창으로 열면 인스타 안 브라우저에서 앱을 처음부터 다시 띄운다.
 */
export function internalPath(raw: string): string | null {
  const u = raw.trim();
  if (u.startsWith('/') && !u.startsWith('//') && !u.startsWith('/\\')) return u;
  try {
    const parsed = new URL(u);
    if (parsed.protocol === 'https:' && OWN_HOSTS.has(parsed.hostname)) return `${parsed.pathname}${parsed.search}${parsed.hash}` || '/';
  } catch { /* 바깥 */ }
  return null;
}

export type LinkIcon = 'instagram' | 'threads' | 'x' | 'naver-blog' | 'youtube' | 'kakao' | 'home' | 'calls' | 'site' | 'web';

/** 주소를 보고 아이콘을 고른다 — 관리자가 따로 고르지 않는다 */
export function linkIcon(raw: string): LinkIcon {
  const inner = internalPath(raw);
  if (inner !== null) {
    const path = inner.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
    if (path === '/') return 'home';
    if (path === '/exhibitions' || path.startsWith('/exhibitions/')) return 'calls';
    return 'site';
  }
  let host = '';
  try { host = new URL(raw.trim()).hostname.replace(/^www\./, ''); } catch { return 'web'; }
  if (host === 'instagram.com') return 'instagram';
  if (host === 'threads.net' || host === 'threads.com') return 'threads';
  if (host === 'x.com' || host === 'twitter.com') return 'x';
  if (host === 'blog.naver.com' || host === 'm.blog.naver.com') return 'naver-blog';
  if (host === 'youtube.com' || host === 'youtu.be' || host === 'm.youtube.com') return 'youtube';
  if (host === 'pf.kakao.com' || host === 'open.kakao.com') return 'kakao';
  return 'web';
}
