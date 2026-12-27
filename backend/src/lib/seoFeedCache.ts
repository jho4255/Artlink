/** `/sitemap.xml` · `/rss.xml` 의 기억(10분). 공고·칼럼이 바뀌면 `lib/searchNotify.ts` 가 비운다 — 네이버를 불러 놓고 옛 목록을 주지 않게 */
const cache = new Map<'sitemap' | 'rss', { xml: string; exp: number }>();

export function readFeed(kind: 'sitemap' | 'rss'): string | null {
  const hit = cache.get(kind);
  return hit && hit.exp > Date.now() ? hit.xml : null;
}
export function rememberFeed(kind: 'sitemap' | 'rss', xml: string, ttlMs: number): void {
  cache.set(kind, { xml, exp: Date.now() + ttlMs });
}
export function clearFeeds(): void { cache.clear(); }
