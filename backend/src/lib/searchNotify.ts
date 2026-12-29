/**
 * 공고·칼럼이 공개·수정·삭제됐을 때 검색엔진 쪽에서 할 일 (2026-12-27, 규칙 101)
 *
 *  ① 서버가 들고 있던 그 화면의 첫 HTML·사이트맵·RSS 를 버린다 — 안 버리면 알림을 받고 바로 온 로봇이 1분 전 것을 읽는다
 *     (방금 승인한 공고가 404, 방금 지운 글이 200).
 *  ② **누구나 볼 수 있는** 공고·칼럼이면 네이버에 알린다(`lib/indexNow.ts`, 실서버에서만).
 *
 * - 심사 중·반려·탈퇴한 공고, 칼럼이 아닌 글, 익명 글, 숨긴 탭의 글, 쓰던 글(PostDraft)은 알리지 않는다.
 * - 수정은 **내용이 바뀐 날이 바뀐 때만** 부른다(`lib/contentDate.ts`) — 조회·좋아요·댓글로는 부르지 않는다.
 * - ⚠️ 부르는 쪽은 기다리지 않는다. 여기서 무슨 일이 나도 저장은 이미 끝난 일이다 — 던지지 않고 로그만 남긴다.
 */
import type { Prisma } from '@prisma/client';
import prisma from './prisma';
import logger from './logger';
import { indexNowEnabled, queueIndexNow } from './indexNow';
import { activeColumnTab } from './postPreview';
import { clearSeoCache, forgetSeo, publicExhibitionWhere } from './seoMeta';
import { clearFeeds } from './seoFeedCache';

/** 검색엔진에 알리고 RSS 에 싣는 '칼럼' — 칼럼 탭(숨기지 않은)의 실명 글. 칼럼 탭이 없으면 null */
export async function publicColumnWhere(): Promise<Prisma.PostWhereInput | null> {
  const tab = await activeColumnTab();
  return tab ? { categoryId: tab.id, anonymous: false } : null;
}

/** 지금 누구나 볼 수 있는 공고의 id — 내리거나 지우기 **전에** 불러 `exhibitionsRemoved` 에 넘긴다. 심사 중이던 주소를 바깥에 알리지 않으려는 것 */
export async function publicExhibitionIds(where: Prisma.ExhibitionWhereInput): Promise<number[]> {
  const rows = await prisma.exhibition.findMany({ where: { AND: [publicExhibitionWhere, where] }, select: { id: true } });
  return rows.map((r) => r.id);
}

/** 보내는 곳(실서버)에서만 묻는다 — 로컬·테스트에서는 DB 도 보지 않는다 */
function quietly(work: () => Promise<void>): void {
  if (!indexNowEnabled()) return;
  work().catch((err) => logger.warn('IndexNow', `알릴 주소를 정하지 못했어요: ${(err as Error).message}`));
}

/** 공고를 공개했거나 보이는 내용을 고쳤다 */
export function exhibitionChanged(id: number): void {
  forgetSeo('exhibition', id);
  clearFeeds();
  quietly(async () => queueIndexNow((await publicExhibitionIds({ id })).map((x) => `/exhibitions/${x}`)));
}

/** 공고가 내려갔다(삭제 · 갤러리 삭제 · 탈퇴 · 승인 취소). ⚠️ `ids` 는 내리기 전에 받은 `publicExhibitionIds` */
export function exhibitionsRemoved(ids: number[]): void {
  for (const id of ids) forgetSeo('exhibition', id);
  clearFeeds();
  queueIndexNow(ids.map((id) => `/exhibitions/${id}`));
}

/** 글을 올렸거나 · 보이는 내용을 고쳤거나 · 칼럼 탭으로 옮겼다 */
export function postChanged(id: number): void {
  forgetSeo('post', id);
  clearFeeds();
  quietly(async () => {
    const where = await publicColumnWhere();
    if (where && await prisma.post.findFirst({ where: { id, ...where }, select: { id: true } })) queueIndexNow([`/community/${id}`]);
  });
}

/** 글을 지웠다 — 지우기 전의 탭·익명 여부를 넘긴다 */
export function postRemoved(id: number, was: { categoryId: number | null; anonymous: boolean }): void {
  forgetSeo('post', id);
  clearFeeds();
  quietly(async () => {
    const tab = await activeColumnTab();
    if (tab && was.categoryId === tab.id && !was.anonymous) queueIndexNow([`/community/${id}`]);
  });
}

/**
 * 글 여럿의 공개 범위가 한꺼번에 바뀌었다 — [칼럼 회원만 읽기] 스위치, 탭 고치기(숨기기·이름)·지우기.
 * ⚠️ 부르지 않으면 회원만 읽게 바꾼 뒤에도 기억해 둔 RSS 가 전문을 10분까지, 첫 HTML 이 1분까지 내보낸다. 네이버에는 알리지 않는다(글은 그대로다).
 */
export function columnRulesChanged(): void {
  clearSeoCache();
  clearFeeds();
}
