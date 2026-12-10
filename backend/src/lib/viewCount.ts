import prisma from './prisma';
import { isBotUserAgent } from './bot';

type Viewer = { id: number; role: string } | undefined;

/**
 * 상세 페이지 조회수 증가 (Admin 통계용).
 * - 관리자(ADMIN)와 해당 콘텐츠 소유자(owner)의 조회는 카운트하지 않아 통계 왜곡을 방지한다.
 * - 검색 로봇도 세지 않는다(2026-12-10, 규칙 97) — robots.txt 가 `/api` 를 열어 둬서 구글이 화면을 그리며 이 상세를 부른다.
 * - best-effort: 증가 실패가 상세 조회 응답을 막지 않도록 예외를 삼킨다.
 */
export async function bumpViewCount(
  model: 'gallery' | 'exhibition' | 'show',
  id: number,
  // 주인이 없을 수 있다 — 아트링크가 갤러리를 안 끼고 여는 공모(2026-09-10). 그럼 '본인 조회 제외'가 없을 뿐이다.
  ownerId: number | null | undefined,
  viewer: Viewer,
  // 요청의 User-Agent — 부르는 곳은 `req.get('user-agent')` 를 그대로 넘긴다
  userAgent?: string,
): Promise<void> {
  if (viewer && (viewer.role === 'ADMIN' || viewer.id === ownerId)) return;
  if (isBotUserAgent(userAgent)) return;
  try {
    await (prisma[model] as any).update({
      where: { id },
      data: { viewCount: { increment: 1 } },
    });
  } catch {
    // 조회수는 부가 통계이므로 실패해도 무시한다.
  }
}

/**
 * 공모 조회수를 볼 수 있는 사람 — **그 공모를 올린 갤러리 주인**과 관리자뿐(2026-10-05 사용자 요청).
 * 다른 갤러리·작가·비회원에게는 응답에서 뺀다(`maskExhibition` 이 `viewCount` 를 지운다).
 * ⚠️ 아트링크 주최 공모(`hostType='ADMIN'`)는 운영을 위임받은 갤러리라도 보지 못한다 — 올린 곳이 아트링크다.
 *    `canOperateExhibition`(운영 권한)과 다른 기준이라 그걸로 판정하지 말 것.
 */
export function canSeeExhibitionViews(
  ex: { hostType?: string | null; gallery?: { ownerId?: number | null } | null },
  viewer: Viewer | null,
): boolean {
  if (!viewer) return false;
  if (viewer.role === 'ADMIN') return true;
  return ex.hostType !== 'ADMIN' && ex.gallery?.ownerId != null && ex.gallery.ownerId === viewer.id;
}
