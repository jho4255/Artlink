/**
 * 앱 전역 설정 (AppSetting key-value) 헬퍼
 *
 * Admin 개발자 도구 토글 등 런타임 플래그를 DB에 영속화한다.
 * - allowAcceptedRevert: ON이면 전체 갤러리가 '수락'한 지원을 '거절'로 되돌릴 수 있음 (임시 개발자 도구)
 * - membersOnlyTabId: 칼럼 '회원만 읽기' — 비회원은 그 탭 글의 앞부분만(lib/postPreview.ts)
 */
import prisma from './prisma';

export const ALLOW_ACCEPTED_REVERT = 'allowAcceptedRevert';
/** 칼럼 '회원만 읽기'(2026-12-07, 규칙 95) — 켜면 그 탭의 id(문자열), 끄면 행이 없다. 켤 때 이름이 '칼럼'인 탭을 찾아 적어 둔다(탭 이름을 바꿔도 계속 적용) */
export const MEMBERS_ONLY_TAB = 'membersOnlyTabId';

export async function getSettingBool(key: string): Promise<boolean> {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  return row?.value === 'true';
}

export async function setSettingBool(key: string, value: boolean): Promise<void> {
  await prisma.appSetting.upsert({
    where: { key },
    update: { value: String(value) },
    create: { key, value: String(value) },
  });
}

export async function getSetting(key: string): Promise<string | null> {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  return row?.value ?? null;
}

/** 값을 적는다 — null 이면 행을 지운다(없는 행을 지워도 던지지 않는다) */
export async function setSetting(key: string, value: string | null): Promise<void> {
  if (value === null) {
    await prisma.appSetting.deleteMany({ where: { key } });
    return;
  }
  await prisma.appSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
}
