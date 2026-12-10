/**
 * 검색 로봇 판정 (2026-12-10, 규칙 97) — 조회수·일간 방문자·비회원 둘러보기에서 로봇을 뺀다.
 *
 * 왜 이제 필요한가: 그전엔 robots.txt 가 `/api` 를 막아 구글이 API 를 부를 일이 없었다(그래서 구글은 상세를
 * '찾을 수 없습니다'로 보고 검색에서 뺐다). 막기를 풀었으니 구글이 화면을 그리며 부르는 API 가 통계에 섞인다.
 *
 * ⚠️ 화면의 `frontend/src/lib/guestActivity.ts` `BOT_RE`(비회원 둘러보기·소개 팝업이 로봇을 빼는 식)와 **같은 식**이어야 한다 —
 *    프론트 테스트(`seoBotFilter.test.ts`)가 두 소스를 대조한다. 바꾸면 둘 다.
 * ⚠️ HeadlessChrome 은 넣지 말 것 — E2E·점검 하니스가 그 이름으로 오고, '실제로 세어지는지' 재는 스펙이 있다(e2e 59·68).
 */
export const BOT_UA_RE = /bot|crawl|spider|slurp|lighthouse|yeti|daumoa|inspectiontool|googleother/i;

export function isBotUserAgent(ua: unknown): boolean {
  return typeof ua === 'string' && BOT_UA_RE.test(ua);
}
