/**
 * 링크 모음 페이지(`/links`, 2026-12-27, 규칙 102) — 화면 쪽 규칙.
 * 주소 검사는 서버 `backend/src/lib/linkPage.ts` 의 거울이라 함수 본문·상수를 소스로 대조한다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { LINK_LABEL_MAX, LINK_MAX, LINK_URL_MAX, internalPath, isAllowedLinkUrl, linkIcon, linkProblem } from '@/lib/linkPage';

const root = join(__dirname, '..', '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf-8');
const fnBody = (src: string) => {
  const at = src.indexOf('export function isAllowedLinkUrl');
  const end = src.indexOf('\n}\n', at);
  return src.slice(at, end).replace(/\s+/g, ' ');
};

describe('서버와 같은 규칙', () => {
  const server = read('backend/src/lib/linkPage.ts');
  it('주소 검사 함수가 같다', () => {
    expect(fnBody(read('frontend/src/lib/linkPage.ts'))).toBe(fnBody(server));
  });
  it('상한이 같다', () => {
    expect(server).toContain(`export const LINK_MAX = ${LINK_MAX};`);
    expect(server).toContain(`export const LINK_LABEL_MAX = ${LINK_LABEL_MAX};`);
    expect(server).toContain(`export const LINK_URL_MAX = ${LINK_URL_MAX};`);
  });
});

describe('주소', () => {
  it('https 와 사이트 안 경로만', () => {
    for (const ok of ['/', '/exhibitions', 'https://x.com/artlink_cc', 'https://blog.naver.com/artlink_cc']) expect(isAllowedLinkUrl(ok)).toBe(true);
    for (const bad of ['javascript:alert(1)', 'http://x.com', '//evil.com', '/\\evil.com', 'instagram.com/a', 'https://', '']) expect(isAllowedLinkUrl(bad)).toBe(false);
  });

  it('우리 사이트 주소는 앱 안으로, 바깥은 null', () => {
    expect(internalPath('/exhibitions')).toBe('/exhibitions');
    expect(internalPath('https://artlink.cc/')).toBe('/');
    expect(internalPath('https://www.artlink.cc/community/9?x=1')).toBe('/community/9?x=1');
    expect(internalPath('https://x.com/artlink_cc')).toBeNull();
    expect(internalPath('//artlink.cc/')).toBeNull();
  });

  it('주소를 보고 아이콘을 고른다', () => {
    expect(linkIcon('/')).toBe('home');
    expect(linkIcon('https://artlink.cc/exhibitions')).toBe('calls');
    expect(linkIcon('/community')).toBe('site');
    expect(linkIcon('https://www.instagram.com/artlink.cc')).toBe('instagram');
    expect(linkIcon('https://www.threads.com/@artlink.cc')).toBe('threads');
    expect(linkIcon('https://x.com/artlink_cc')).toBe('x');
    expect(linkIcon('https://blog.naver.com/artlink_cc')).toBe('naver-blog');
    expect(linkIcon('https://example.com')).toBe('web');
  });

  it('칸의 문제를 짚는다', () => {
    expect(linkProblem({ label: '', url: '/' })?.field).toBe('label');
    expect(linkProblem({ label: '가'.repeat(LINK_LABEL_MAX + 1), url: '/' })?.field).toBe('label');
    expect(linkProblem({ label: '정상', url: 'instagram.com/a' })?.field).toBe('url');
    expect(linkProblem({ label: '정상', url: 'https://x.com/a' })).toBeNull();
  });
});

describe('붙이는 곳', () => {
  it('/links 는 Layout 밖 화면이다(상단 메뉴·하단 탭바·팝업 없이)', () => {
    const app = read('frontend/src/App.tsx');
    const layoutEnd = app.indexOf('</Route>', app.indexOf('<Route element={<Layout />}>'));
    expect(app.indexOf('path="/links"')).toBeGreaterThan(layoutEnd);
  });
  it('관리자 메뉴 탭과 MyPage 분기가 짝이다', () => {
    expect(read('frontend/src/lib/myPageMenu.ts')).toContain("id: 'link-page'");
    expect(read('frontend/src/pages/MyPage.tsx')).toContain("currentTab === 'link-page' && user.role === 'ADMIN' && <LinkPageSection />");
  });
});
