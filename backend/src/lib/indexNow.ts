/**
 * 네이버 자동 알림 — IndexNow (2026-12-27, 규칙 101)
 *
 * 공고·칼럼이 공개·수정·삭제되면 그 주소를 네이버에 알려 다시 들르게 한다. 규격 https://www.indexnow.org/documentation ·
 * 네이버 창구 https://searchadvisor.naver.com/indexnow. 한 창구에 보내면 IndexNow 에 참여한 다른 검색엔진(빙 등)에도 전해진다. 구글은 참여하지 않는다.
 *
 * - 무엇을 언제 보낼지는 `lib/searchNotify.ts` 가 정한다. 여기는 '보내기'만 한다.
 * - ⚠️ **실서버에서만 보낸다**(`indexNowEnabled`) — 로컬에서 `NODE_ENV=production` 으로 띄워 확인하는 일이 잦아서 Render 가 넣는 `RENDER` 도 본다.
 * - ⚠️ 저장을 기다리게 하지 않는다 — 부르는 쪽은 주소를 넣기만 하고, 10초 동안 모아 한 번에 보낸다. 느리거나 실패해도 로그만 남는다.
 *   다시 보내지는 않는다 — 네이버는 사이트맵·RSS 로도 들른다.
 * - 끄개 `INDEXNOW=off`(Render 환경 변수 — 코드 배포 없이).
 */
import logger from './logger';
import { baseUrl } from './seoHtml';

/** 이 사이트의 주인이 보냈다는 표시. **비밀이 아니다** — 누구나 읽을 수 있는 `/<키>.txt`(routes/seo.ts)와 같은지 검색엔진이 대조한다 */
export const INDEXNOW_KEY = '9ba78af791e98b08e93ab7d18fc06ee9';
const ENDPOINT = 'https://searchadvisor.naver.com/indexnow';

export const INDEXNOW_BATCH_MS = 10_000;
const TIMEOUT_MS = 5_000;
/** 규격 한도(한 번에 10,000) 안쪽 — 갤러리 하나를 지울 때도 수십 개다 */
const MAX_URLS = 1_000;

export function indexNowEnabled(): boolean {
  return process.env.NODE_ENV === 'production'
    && process.env.RENDER === 'true'
    && process.env.IS_PULL_REQUEST !== 'true'
    && process.env.INDEXNOW !== 'off';
}

const queue = new Set<string>();
let timer: NodeJS.Timeout | null = null;

/** 알릴 주소(사이트 안 경로)를 넣는다. 곧바로 돌아온다 */
export function queueIndexNow(paths: string[]): void {
  if (!paths.length || !indexNowEnabled()) return;
  for (const p of paths) if (queue.size < MAX_URLS) queue.add(`${baseUrl()}${p}`);
  if (timer) return;
  timer = setTimeout(() => { void flushIndexNow(); }, INDEXNOW_BATCH_MS);
  timer.unref();
}

/** 모아 둔 주소를 지금 보낸다 — 서버가 내려갈 때(index.ts)도 부른다. ⚠️ 던지지 않는다 */
export async function flushIndexNow(): Promise<void> {
  if (timer) { clearTimeout(timer); timer = null; }
  const urlList = [...queue];
  queue.clear();
  if (!urlList.length) return;
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: new URL(baseUrl()).host,
        key: INDEXNOW_KEY,
        keyLocation: `${baseUrl()}/${INDEXNOW_KEY}.txt`,
        urlList,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // 200 = 받음 · 202 = 받았고 키 확인 중
    if (res.ok) logger.info('IndexNow', `네이버에 ${urlList.length}개 알림 (${res.status}): ${urlList.slice(0, 5).join(' ')}`);
    else logger.warn('IndexNow', `네이버 알림 실패 (${res.status}) ${urlList.length}개: ${urlList.slice(0, 5).join(' ')}`);
  } catch (err) {
    logger.warn('IndexNow', `네이버 알림 실패 (${(err as Error).message}) ${urlList.length}개: ${urlList.slice(0, 5).join(' ')}`);
  }
}
