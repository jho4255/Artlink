/**
 * 검색 노출(2026-12-10, 규칙 97) — 화면·서버가 따로 들고 있는 값이 어긋나지 않게 소스로 대조한다.
 *
 *  ① 로봇 판정 식: 화면 `lib/guestActivity.ts BOT_RE`(비회원 둘러보기·소개 팝업) = 서버 `lib/bot.ts BOT_UA_RE`(조회수·방문자·둘러보기)
 *     — 한쪽만 고치면 구글이 화면에선 로봇인데 서버 통계엔 사람으로(또는 반대로) 남는다.
 *  ② index.html 기본 제목 = 서버 홈 제목(`seoMeta.ts PAGE_META['/']`) · 한글 '아트링크' 포함 · 기본 블록엔 canonical 이 없다
 *     (넣으면 서버가 주입하지 않는 모든 화면이 홈을 대표 주소로 가리킨다).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf8');
const client = read('../lib/guestActivity.ts');
const server = read('../../../backend/src/lib/bot.ts');
const seoMeta = read('../../../backend/src/lib/seoMeta.ts');
const html = read('../../index.html');

describe('검색 로봇 판정 — 화면·서버 같은 식', () => {
  it('① BOT_RE(화면) = BOT_UA_RE(서버)', () => {
    const c = client.match(/const BOT_RE = (\/.+\/[a-z]*);/)?.[1];
    const s = server.match(/export const BOT_UA_RE = (\/.+\/[a-z]*);/)?.[1];
    expect(c).toBeTruthy();
    expect(s).toBe(c);
    // 헤드리스 크롬은 로봇이 아니다(E2E 가 '세어지는지' 잰다) · 'naver' 는 네이버 앱 인앱 브라우저(사람)를 잡는다
    expect(s).not.toMatch(/headless|naver/i);
  });
});

describe('기본 제목 — index.html', () => {
  const block = html.slice(html.indexOf('<!--SEO_META_START-->'), html.indexOf('<!--SEO_META_END-->'));
  it('② 서버 홈 제목과 같고 한글 이름이 있다 · 기본 블록에 canonical 없음', () => {
    const title = block.match(/<title>([^<]+)<\/title>/)?.[1];
    expect(title).toContain('아트링크');
    const home = seoMeta.match(/'\/': \{\s*title: '([^']+)'/)?.[1];
    expect(home).toBe(title);
    expect(block).not.toContain('rel="canonical"');
  });
});
