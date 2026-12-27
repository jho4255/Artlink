/**
 * 링크 모음 페이지(`/links`, 2026-12-27, 규칙 102) — 인스타그램 프로필 등에 걸어 두는 링크트리 대신 우리 페이지.
 *
 * 저장은 `AppSetting`(key `linkPage`) 한 행의 JSON — 표를 새로 만들지 않는다(링크 몇 개뿐이고 관리자 한 화면이 통째로 고친다).
 * 행이 없거나 읽을 수 없으면 기본 목록(`DEFAULT_LINKS`)을 쓴다 — 페이지가 빈 화면이 되지 않게.
 *
 * ⚠️ 주소 규칙은 `isAllowedLinkUrl` 하나 — 화면(`frontend/src/lib/linkPage.ts`)이 같은 규칙의 거울이다(테스트가 대조).
 *    https 주소 또는 우리 사이트 안 경로(`/…`)만. `javascript:`·`data:`·`http:`·`//다른곳`(프로토콜 생략 = 다른 호스트)은 받지 않는다 —
 *    이 주소가 공개 페이지의 `<a href>` 와 첫 HTML(규칙 99)에 그대로 들어간다.
 */
import { z } from 'zod';
import { getSetting, setSetting } from './appSettings';

export const LINK_PAGE_KEY = 'linkPage';
export const LINK_MAX = 30;
export const LINK_LABEL_MAX = 40;
export const LINK_URL_MAX = 500;

export interface LinkItem {
  label: string;
  url: string;
  /** 검정 버튼(강조) */
  highlight: boolean;
  /** 끄면 지우지 않고 숨긴다 */
  visible: boolean;
}

/** 처음 설정(2026-12-27 사용자 지정) — 사이트 안 링크를 먼저, SNS 를 뒤에 */
export const DEFAULT_LINKS: LinkItem[] = [
  { label: '아트링크 홈페이지', url: '/', highlight: true, visible: true },
  { label: '진행 중인 작가 공모 보기', url: '/exhibitions', highlight: true, visible: true },
  { label: 'Instagram', url: 'https://www.instagram.com/artlink.cc', highlight: false, visible: true },
  { label: 'Threads', url: 'https://www.threads.com/@artlink.cc', highlight: false, visible: true },
  { label: 'X (트위터)', url: 'https://x.com/artlink_cc', highlight: false, visible: true },
  { label: '네이버 블로그', url: 'https://blog.naver.com/artlink_cc', highlight: false, visible: true },
];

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

const itemSchema = z.object({
  label: z.string().trim().min(1, '버튼 글자를 적어 주세요.').max(LINK_LABEL_MAX, `버튼 글자는 ${LINK_LABEL_MAX}자까지예요.`),
  url: z.string().trim().refine(isAllowedLinkUrl, '주소는 https:// 로 시작하거나 아트링크 안의 주소(/로 시작)여야 해요.'),
  highlight: z.boolean().default(false),
  visible: z.boolean().default(true),
});

export const linkItemsSchema = z.object({
  items: z.array(itemSchema).max(LINK_MAX, `링크는 ${LINK_MAX}개까지예요.`),
});

/** 저장된 목록 — 없거나 깨졌으면 기본 목록 */
export async function readLinkItems(): Promise<LinkItem[]> {
  const raw = await getSetting(LINK_PAGE_KEY);
  if (raw === null) return DEFAULT_LINKS.map((l) => ({ ...l }));
  try {
    const parsed = linkItemsSchema.safeParse({ items: JSON.parse(raw) });
    if (parsed.success) return parsed.data.items;
  } catch { /* 아래 기본값 */ }
  return DEFAULT_LINKS.map((l) => ({ ...l }));
}

export async function saveLinkItems(items: LinkItem[]): Promise<void> {
  await setSetting(LINK_PAGE_KEY, JSON.stringify(items));
}

/** 방문자에게 보일 것 — 숨긴 줄을 빼고 `visible` 칸은 내려주지 않는다 */
export function publicLinks(items: LinkItem[]): Array<Omit<LinkItem, 'visible'>> {
  return items.filter((l) => l.visible).map(({ label, url, highlight }) => ({ label, url, highlight }));
}
