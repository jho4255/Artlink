import { Router } from 'express';
import { REGIONS } from '../lib/regions';
import { CAPACITY_MAX, resolveCapacity, seatsFullMessage } from '../lib/capacity';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import prisma from '../lib/prisma';
import { ensureExhibitionChat, syncExhibitionChatTitle } from '../lib/chat';
import { artistExhibitionLink, operationLink } from '../lib/notifyLinks';
import { authenticate, authorize, optionalAuth } from '../middleware/auth';
import { exhibitionCounts, recordAttachmentHit } from '../lib/adminConsole';
import { AppError } from '../middleware/errorHandler';
import { validate } from '../middleware/validate';
import { galleryApplicationStats } from '../lib/applicationStats';
import { assertFullExhibition } from '../lib/exhibitionStage';
import { getSettingBool, ALLOW_ACCEPTED_REVERT } from '../lib/appSettings';
import { ownFileUrl } from '../lib/safeUrl';
import { richField } from '../lib/richText';
import { parseAttachments, readAttachments } from '../lib/exhibitionAttachments';
import { maskExhibition, maskGallery } from '../lib/sanitize';
import { deleteExhibitionWithNotice, exhibitionBlockReason, exhibitionDeleteFacts } from '../lib/deletion';
import { notifyApprovalRequest } from '../lib/telegram';
import { ARTIST_APPLY_TERMS_HASH, ARTIST_APPLY_TERMS_VERSION } from '../lib/terms';
import { bumpViewCount, canSeeExhibitionViews } from '../lib/viewCount';
import { startOfTodayKstAsUtc, endOfTodayKstAsUtc, isDeadlinePassedKst } from '../lib/kstDate';
import { hasSubmissionContent } from '../lib/submission';
import { isExhibitionClosed, isSettlementStarted } from '../lib/exhibitionLifecycle';
import { sweepSettlementReminders } from '../lib/settlementReminder';
import { openCallWhere } from '../lib/openCalls';
import { deleteUploadedFile, deleteUploadedFiles } from '../lib/storage';
import { countSelected, generateInviteCode, normalizeInviteCode, withSeatLock } from '../lib/inviteCode';
import {
  applicationChangeBlock, lockOpenExhibition, CLOSED_MESSAGE, DECIDED_MESSAGE, PENDING_STATUSES, DECIDE_AFTER_CLOSE,
  SELECTION_OVER, SELECTION_FINISHED, ALREADY_DECIDED, NO_REJECT, selectionStarted, selectionDeadlinePassed, closeOutIfFull,
} from '../lib/applicationWindow';
import {
  assertSelectionOrder, closeOutExpiredSelections, parseSelectionDeadline, sweepSelectionDeadlines,
} from '../lib/selectionDeadline';
import {
  OPERATOR_INCLUDE,
  assertCanManageExhibition,
  canOperateExhibition,
  operableExhibitionWhere,
  operatorUserIds,
  exhibitionNotifyTargets,
} from '../lib/exhibitionAccess';
import { contentChangedNow, exhibitionStamp, type ContentStamp } from '../lib/contentDate';
import { exhibitionChanged } from '../lib/searchNotify';

// 커스텀 필드 스키마 (공모 등록 시 질문 항목)
const customFieldSchema = z.object({
  id: z.string(),
  label: z.string().min(1),
  type: z.enum(['text', 'textarea', 'select', 'multiselect', 'file']),
  required: z.boolean(),
  options: z.array(z.string()).optional(),
  maxLength: z.number().int().min(0).optional(),   // 텍스트 글자수 제한 (0=무제한)
  maxSelect: z.number().int().min(0).optional(),   // 선택형 최대 선택 수 (1=단일, 0=무제한, 2+=최대N개)
}).refine(
  (f) => {
    // 선택형에서 최대 선택 수가 옵션 개수를 초과하면 안 됨 (0=무제한은 허용)
    if ((f.type === 'select' || f.type === 'multiselect') && f.maxSelect && f.maxSelect > 0) {
      return f.maxSelect <= (f.options?.length ?? 0);
    }
    return true;
  },
  { message: '최대 선택 수는 옵션 개수를 넘을 수 없습니다.' }
);

/** 지역 — 갤러리·전시와 같은 목록(lib/regions.ts 한 곳). 모르는 값이 저장되면 목록 필터에 영영 안 걸린다 */
export { REGIONS };
// 모집 인원 — 숫자 또는 공고에 '0명'·'00명'(2026-10-14). 규칙은 lib/capacity.ts 한 곳
export { CAPACITY_MAX };
/** 공모 소개 — 서식 있는 글(2026-10-03). 한도는 **보이는 글자** 수(lib/richText.ts richField) */
const DESCRIPTION_MAX_TEXT = 20000;
// required 라 비면 400 을 던진다 — 돌아오는 값은 늘 문자열
const cleanDescription = (raw: unknown): string => richField(raw, { label: '공모 소개', maxText: DESCRIPTION_MAX_TEXT, required: true, emptyMessage: '공모 소개를 입력해주세요.' })!;
const isDateText = (v: string) => !Number.isNaN(new Date(v).getTime());
const optionalDate = z.string().optional().nullable().refine((v) => !v || isDateText(v), '날짜 형식이 올바르지 않습니다.');

const exhibitionCreateSchema = z.object({
  title: z.string().trim().min(1, '공모 제목을 입력해주세요.').max(100, '공모 제목은 100자까지 쓸 수 있어요.'),
  type: z.enum(['SOLO', 'GROUP', 'ART_FAIR'], { message: '유효한 전시 유형을 선택해주세요.' }),
  deadline: z.string().min(1, '마감일을 입력해주세요.').refine(isDateText, '마감일 형식이 올바르지 않습니다.'),
  deadlineStart: optionalDate,
  /** 전시 종료일 — 전시까지 진행하면 **필수**, 공모만 진행(`recruitOnly`)이면 전시가 없으므로 받지 않는다(아래 `withStageRules`) */
  exhibitDate: optionalDate,
  exhibitStartDate: optionalDate,
  /**
   * 자료제출 마감일.
   * - 전시까지 진행하는 공모: **필수** (옛 공모는 값이 없어 상세 화면에서 따로 채운다 — `PATCH /:id/submission-deadline`)
   * - 공모만 진행(`recruitOnly`): 자료제출 단계가 아예 없으므로 **안 받는다**. 아래 refine 이 판정한다.
   */
  submissionDeadline: optionalDate,
  /**
   * 선정 마감일 (2026-11-21, 규칙 90) — **새로 올리는 공고는 필수**(아래 `withStageRules`). 접수 마감 < 이날 < 출품 자료 마감.
   * 이날이 지나면 수락하지 않은 지원은 알림 없이 미선정이 된다(lib/selectionDeadline.ts).
   */
  selectionDeadline: optionalDate,
  /** true = 공모만 진행(수락까지). 안 보내면 지금까지대로 전시까지 진행한다 — lib/exhibitionStage.ts */
  recruitOnly: z.boolean().optional().default(false),
  // 0명·00명(`capacityMask`)이면 숫자는 보내지 않아도 된다 — 핸들러의 resolveCapacity 가 한도(9·99)를 채운다
  capacity: z.number().int().positive('모집인원은 1명 이상이어야 합니다.').max(CAPACITY_MAX, `모집 인원은 ${CAPACITY_MAX}명까지 정할 수 있어요.`).optional(),
  capacityMask: z.enum(['ONE', 'TWO'], { message: '모집 인원 표시가 올바르지 않습니다.' }).optional().nullable(),
  region: z.enum(REGIONS, { message: '지역을 선택해주세요.' }),
  // 서식 있는 글(HTML) — 보이는 글자 한도(2만)는 핸들러의 cleanDescription 이 본다. 여기선 형식과 아주 큰 값만
  description: z.string().min(1, '공모 소개를 입력해주세요.').max(DESCRIPTION_MAX_TEXT * 4 + 10000, '공모 소개가 너무 깁니다.'),
  galleryId: z.number().int().positive('갤러리를 선택해주세요.'),
  imageUrl: z.string().optional().nullable(),
  customFields: z.array(customFieldSchema).optional().nullable(),
  /** 첨부파일 `[{ url, name, size }]` (2026-10-08) — 내용 검사는 핸들러의 parseAttachments(우리 저장소 주소만 · 10개까지) */
  attachments: z.array(z.unknown()).max(50).optional().nullable(),
});

/**
 * 진행 범위에 따라 달라지는 필수 항목을 검사한다.
 *
 * ⚠️ `exhibitionCreateSchema` 자체에 `.refine` 을 달면 `ZodEffects` 가 되어 **`.omit()`·`.extend()` 를 못 쓴다**
 *    (아트링크 주최용 스키마가 그걸로 만들어진다). 그래서 완성된 스키마마다 마지막에 한 번씩 씌운다.
 */
const withStageRules = <T extends z.ZodObject<z.ZodRawShape>>(schema: T) =>
  schema.superRefine((v: any, ctx) => {
    if (!v.capacityMask && v.capacity == null) {
      ctx.addIssue({ code: 'custom', path: ['capacity'], message: '모집인원은 1명 이상이어야 합니다.' });
    }
    // 선정 마감일은 진행 범위와 상관없이 늘 받는다 — 공모만 진행해도 언제 결과가 나오는지는 있어야 한다
    if (!v.selectionDeadline) {
      ctx.addIssue({ code: 'custom', path: ['selectionDeadline'], message: '선정 마감일을 입력해 주세요.' });
    }
    // 공모만 진행하면 자료제출 단계도, 전시 자체도 없다 — 날짜를 받지도, 요구하지도 않는다 (2026-09-19: 전시 일자도)
    if (!v.recruitOnly && !v.submissionDeadline) {
      ctx.addIssue({ code: 'custom', path: ['submissionDeadline'], message: '출품 자료 제출 마감일을 입력해 주세요.' });
    }
    if (!v.recruitOnly && !v.exhibitDate) {
      ctx.addIssue({ code: 'custom', path: ['exhibitDate'], message: '전시 종료일을 입력해주세요.' });
    }
  });

const router = Router();

/** '내용이 바뀐 날'이 바뀐 수정이면 검색엔진에 알린다(규칙 101) — 같은 값으로 다시 저장한 것은 알리지 않는다 */
function announceIfChanged(exhibitionId: number, stamp: ContentStamp): void {
  if (stamp.contentUpdatedAt) exhibitionChanged(exhibitionId);
}
/** 홍보 사진을 넣거나 뺐다 — 공고 상세에 보이는 사진이다 */
async function markPhotosChanged(exhibitionId: number): Promise<void> {
  await prisma.exhibition.update({ where: { id: exhibitionId }, data: contentChangedNow() });
  exhibitionChanged(exhibitionId);
}

/**
 * 자료제출 마감일이 지원마감과 전시시작 **사이**에 있는지 검사한다.
 *
 * 순서가 어긋나면 실무가 성립하지 않는다 — 지원도 안 끝났는데 자료를 내라고 할 수 없고,
 * 전시가 시작된 뒤에 받으면 캡션·엽서를 만들 시간이 없다.
 * 경계(같은 날)는 막는다. 실서버 공모 12건의 지원마감~전시시작 틈이 모두 8일 이상이라
 * 엄격하게 잡아도 걸리는 데이터가 없다(2026-08-19 확인).
 *
 * 전시 시작일은 선택값이므로, 없으면 전시 종료일을 기준으로 삼는다.
 */
function assertSubmissionDeadline(submissionDeadline: Date, deadline: Date, exhibitStart: Date | null, exhibitEnd: Date) {
  if (Number.isNaN(submissionDeadline.getTime())) throw new AppError('출품 자료 제출 마감일이 올바르지 않습니다.', 400);
  const start = exhibitStart ?? exhibitEnd;
  if (submissionDeadline <= deadline) {
    throw new AppError('출품 자료 제출 마감일은 접수 마감일보다 뒤여야 합니다.', 400);
  }
  if (submissionDeadline >= start) {
    throw new AppError('출품 자료 제출 마감일은 전시 시작일보다 앞이어야 합니다.', 400);
  }
}

/**
 * 등록할 때의 날짜 순서 — 화면(`lib/utils.ts validateExhibitionDates`)과 같은 규칙을 서버도 본다(2026-10-03 점검 P2-14).
 * 예전엔 화면만 막아서, 공모만 진행하는 공고는 화면 검사도 통째로 건너뛰었다 — 시작일이 마감일보다 늦은 공고가 등록돼
 * **한 번도 목록에 못 뜨고** 끝났고, 이미 지난 마감일로도 등록됐다.
 * 전시 날짜는 공모만 진행이면 null 로 넘긴다(전시가 없다).
 */
function assertExhibitionDates(d: { deadlineStart?: string | null; deadline: string; exhibitStart: Date | null; exhibitEnd: Date | null }) {
  const dl = new Date(d.deadline);
  const ds = d.deadlineStart ? new Date(d.deadlineStart) : null;
  if (ds && ds > dl) throw new AppError('접수 시작일은 마감일 이전이어야 합니다.', 400);
  if (isDeadlinePassedKst(dl)) throw new AppError('접수 마감일이 이미 지났어요. 오늘 이후로 정해 주세요.', 400);
  if (d.exhibitStart && d.exhibitEnd && d.exhibitStart > d.exhibitEnd) throw new AppError('전시 시작일은 종료일 이전이어야 합니다.', 400);
  const showStart = d.exhibitStart ?? d.exhibitEnd;
  if (showStart && dl > showStart) {
    throw new AppError(d.exhibitStart ? '접수 마감일은 전시 시작일 이전이어야 합니다.' : '접수 마감일은 전시 종료일 이전이어야 합니다.', 400);
  }
}

/**
 * 포스터·공모 사진 주소 — **우리 저장소 주소만**(lib/safeUrl.ts ownFileUrl). 비어 있으면 null.
 * 보내 놓고 틀리면 조용히 버리지 않고 400 — 버리면 포스터가 왜 없는지 알 수 없다.
 */
function ownImageOrNull(raw: unknown, label = '사진'): string | null {
  if (raw == null || (typeof raw === 'string' && raw.trim() === '')) return null;
  const url = ownFileUrl(raw);
  if (!url) throw new AppError(`${label} 주소가 올바르지 않습니다. 사진을 다시 올려 주세요.`, 400);
  return url;
}

/**
 * `include: { gallery: { include: { owner: … } } }` 로 읽은 공모에서 **주관 갤러리 오너**만 꺼낸다.
 *
 * ⚠️ 이 라우트는 `as any` 를 많이 쓰는데, 그러면 **주관 갤러리가 null 인 걸 타입이 못 잡는다**
 *    (아트링크가 갤러리 없이 여는 공모, 2026-09-10). `(ex.gallery as any).owner` 처럼 바로 꺼내면
 *    `null.owner` 로 **500 이 난다** — 공모 상세가 통째로 안 열린다. 한 곳으로 모아 둔다.
 */
function exhibitionOwner(ex: { gallery?: unknown }): { ownerId: number } | null {
  const owner = (ex.gallery as any)?.owner;
  return owner?.id ? { ownerId: owner.id } : null;
}

// customFields JSON 파싱 헬퍼 (DB string → object array)
function parseCustomFields(raw: string | null): any[] | null {
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

// 안전 JSON 파싱 (지원서 career/artworkImages 등)
function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

function normalizeCustomAnswers(raw: unknown, fields: any[]): { fieldId: string; value: string | string[] }[] {
  const input = Array.isArray(raw) ? raw : [];
  const answers = input
    .filter((a: any) => a && typeof a.fieldId === 'string')
    .map((a: any) => {
      const field = fields.find((f: any) => f.id === a.fieldId);
      const value = Array.isArray(a.value)
        ? Array.from(new Set<string>(a.value.map((v: unknown) => String(v).trim()).filter(Boolean)))
        : String(a.value ?? '').trim();
      return { fieldId: a.fieldId, value, field };
    })
    .filter((a) => a.field);

  for (const field of fields) {
    const answer = answers.find((a) => a.fieldId === field.id);
    const value = answer?.value;
    const empty = Array.isArray(value) ? value.length === 0 : !value;
    if (field.required && empty) {
      throw new AppError(`추가 질문 "${field.label}"에 답변해주세요.`, 400);
    }
    // 글자수 제한 — 화면이 막아도 서버가 최종 판정한다(초대 경로·직접 호출 모두 같은 규칙)
    const maxLength = Number.isInteger(field.maxLength) ? Number(field.maxLength) : 0;
    // 제한을 안 정한 질문도 한 답변 5000자까지(2026-10-03 점검 S10 — 몇 MB 짜리 답이 그대로 저장됐다)
    const answerTexts = Array.isArray(value) ? value : [value ?? ''];
    if (answerTexts.some((t) => String(t).length > 5000)) throw new AppError(`추가 질문 "${field.label}"의 답변이 너무 길어요(5000자까지).`, 400);
    if (field.type === 'text' && maxLength > 0 && typeof value === 'string' && value.length > maxLength) {
      throw new AppError(`추가 질문 "${field.label}"은 ${maxLength}자까지 입력할 수 있습니다.`, 400);
    }
    if ((field.type === 'select' || field.type === 'multiselect') && value) {
      const options = Array.isArray(field.options) ? field.options : [];
      const selected = Array.isArray(value) ? value : [value];
      const maxSelect = Number.isInteger(field.maxSelect)
        ? Number(field.maxSelect)
        : field.type === 'select' ? 1 : 0;
      if (selected.some((v) => !options.includes(v))) {
        throw new AppError(`추가 질문 "${field.label}"의 선택지가 올바르지 않습니다.`, 400);
      }
      if (maxSelect > 0 && selected.length > maxSelect) {
        throw new AppError(`추가 질문 "${field.label}"은 최대 ${maxSelect}개까지 선택할 수 있습니다.`, 400);
      }
    }
  }

  return answers.map(({ fieldId, value }) => ({ fieldId, value }));
}

/**
 * 지원서 본문 — 지원(`POST /:id/apply`)과 지원서 수정(`PUT /:id/my-application`)이 같은 규칙을 쓴다(2026-11-21, 규칙 90).
 * 고정 양식: 작가 약력(필수) / 경력 / 작품 사진(1장 이상 필수, 최대 10) / 포트폴리오 파일 / 추가 질문.
 */
function parseApplicationBody(body: any, exhibition: { customFields: string | null }) {
  const { biography, career, artworkImages, portfolioFileUrl, customAnswers } = body || {};
  if (!biography || !String(biography).trim()) {
    throw new AppError('작가 약력을 입력해주세요.', 400);
  }
  if (String(biography).trim().length > 5000) throw new AppError('작가 약력은 5000자까지 쓸 수 있어요.', 400);
  // ⚠️ 우리 저장소 주소만 — 임의의 http(s)·`//외부` 주소가 그대로 저장돼, 갤러리가 지원서를 여는 순간 외부로 요청이 나갔다(2026-10-03 점검 S3)
  const images = (Array.isArray(artworkImages) ? artworkImages : [])
    .map((u: unknown) => ownFileUrl(u))
    .filter((u: string | null): u is string => !!u);
  if (images.length < 1) throw new AppError('작품 사진을 1장 이상 첨부해주세요.', 400);
  if (images.length > 10) throw new AppError('작품 사진은 최대 10장까지 첨부할 수 있습니다.', 400);
  const careerStr = career == null ? null : typeof career === 'string' ? career : JSON.stringify(career);
  if (careerStr && careerStr.length > 50000) throw new AppError('경력이 너무 길어요.', 400);
  if (portfolioFileUrl != null && portfolioFileUrl !== '' && !ownFileUrl(portfolioFileUrl)) {
    throw new AppError('포트폴리오 파일 주소가 올바르지 않습니다. 파일을 다시 올려 주세요.', 400);
  }
  const customFields = parseCustomFields(exhibition.customFields) ?? [];
  const answers = normalizeCustomAnswers(customAnswers, customFields);
  return {
    biography: String(biography).trim(),
    career: careerStr,
    artworkImages: JSON.stringify(images),
    portfolioFileUrl: ownFileUrl(portfolioFileUrl),
    customAnswers: answers.length ? JSON.stringify(answers) : null,
  };
}

// 진행중인 공모 목록 (마감일이 지나지 않은 것만)
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    // 스케줄러가 없어 읽기에 얹어 훑는다. 갤러리가 화면을 안 열어도 재촉 알림이 나가야 하므로
    // 트래픽이 있는 공개 목록에 건다(프로세스당 5분 스로틀 · best-effort).
    void sweepSettlementReminders();
    void sweepSelectionDeadlines();   // 선정 마감 정리 + 3일 전부터 알림(프로세스당 1분 스로틀 · best-effort)
    const { region, minGalleryRating } = req.query;

    // KST 달력 날짜 기준 경계로 마감/시작을 판정 (마감일 당일은 종일 노출, 시작일 당일부터 노출)
    const todayStartKst = startOfTodayKstAsUtc();
    /**
     * scope — 'open'(기본, 모집 중) | 'closed'(마감된 공고)
     *
     * 마감되면 목록에서 통째로 사라져 화면이 비었다(실측: 노출 4건 / 숨김 6건).
     * 지원자 19명이 붙었던 공모도 흔적이 없어져, 갤러리가 어떤 공모를 해왔는지 알 수 없었다.
     * 그래서 마감분을 **별도 탭**으로 볼 수 있게 한다.
     *
     * ⚠️ `status: 'APPROVED'` 는 두 scope 모두에 **항상** 걸린다.
     *    심사중(PENDING)·반려(REJECTED)·탈퇴(WITHDRAWN)가 '마감된 공고'로 새어나가면
     *    남의 미승인 공모가 공개되는 것과 같다(CLAUDE.md 23 — 상세도 APPROVED 화이트리스트).
     * ⚠️ 지원 차단은 화면이 아니라 `POST /:id/apply` 가 한다(상태·수동마감·전시종료·마감일 4중).
     *    목록에 노출한다고 지원 경로가 열리는 게 아니다.
     */
    const scope = req.query.scope === 'closed' ? 'closed' : 'open';
    const where: any = { status: 'APPROVED' };
    if (scope === 'closed') {
      // 마감: 수동 모집마감/전시종료 됐거나, 마감일이 지난 것
      where.OR = [
        { recruitmentClosed: true },
        { ended: true },
        { deadline: { lt: todayStartKst } },
      ];
    } else {
      // 모집 중 — 판정은 lib/openCalls.ts 한 곳(갤러리 목록 카드의 '모집 중' 과 같은 규칙, 2026-11-15).
      // 모집마감/전시종료(종료 시 자동 마감) 공고는 빠지고, 시작일 조건은 AND 안에 들어 있다
      Object.assign(where, openCallWhere());
    }
    if (region) where.region = region;
    if (req.query.type) where.type = req.query.type;

    // 키워드 검색 (제목/소개) — 마감 scope 의 OR · 모집 중의 시작일 조건과 섞이지 않게 AND 로 결합
    const q = ((req.query.q as string) || '').trim();
    if (q) {
      const byText = { OR: [
        { title: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
      ] };
      if (where.OR) { where.AND = [{ OR: where.OR }, byText]; delete where.OR; }
      else where.AND = [...(where.AND ?? []), byText];
    }

    const exhibitions = await prisma.exhibition.findMany({
      where,
      include: {
        gallery: {
          select: { id: true, name: true, mainImage: true, region: true }
        }
      },
      // 모집 중은 임박한 순, 마감분은 최근에 끝난 순 (오래된 공모가 위로 오면 볼 이유가 없다)
      orderBy: { deadline: scope === 'closed' ? 'desc' : 'asc' }
    });

    // ⚠️ '갤러리 별점' 필터는 2026-09-10 에 없앴다(별점 자체를 없앴다). 쿼리로 와도 무시한다.
    const filtered = exhibitions;

    // customFields 파싱 · 정산·심사 내부 값 빼기(공개 목록이다 — lib/sanitize.ts maskExhibition)
    const withParsed = filtered.map((e: any) => ({
      ...maskExhibition(e),
      customFields: parseCustomFields(e.customFields),
    }));

    // 로그인 유저의 찜 여부 확인
    if (req.user) {
      const favorites = await prisma.favorite.findMany({
        where: {
          userId: req.user.id,
          exhibitionId: { in: withParsed.map((e: any) => e.id) }
        },
        select: { exhibitionId: true }
      });
      const favSet = new Set(favorites.map(f => f.exhibitionId));
      return res.json(withParsed.map((e: any) => ({ ...e, isFavorited: favSet.has(e.id) })));
    }

    res.json(withParsed.map((e: any) => ({ ...e, isFavorited: false })));
  } catch (error) { next(error); }
});

// 내 지원 내역 조회 (Artist 전용)
router.get('/my-applications', authenticate, authorize('ARTIST'), async (req, res, next) => {
  try {
    const userId = req.user!.id;
    // 선정 마감일이 지난 내 검토 대기 → 미선정(알림 없음) — 작가 화면이 '심사 중'에 머물지 않게 읽기 직전에
    await closeOutExpiredSelections({ userId });
    const applications = await prisma.application.findMany({
      where: { userId },
      include: {
        exhibition: {
          include: {
            gallery: { select: { id: true, name: true } },
            // 이 작가가 자료를 냈는지 / 갤러리가 정산을 시작했는지 — 마이페이지 [내 전시] 의
            // '다음 일정' 과 진행중·종료 분류에 쓴다. 목록 한 번에 같이 담아 N+1 을 만들지 않는다.
            submissions: { where: { userId }, select: { artworkList: true, cv: true, note: true } },
            // 내가 정산 확인에 답했는가 — 카드가 '확인 필요' 를 **내가 아직 답하지 않았을 때만** 띄운다(2026-10-03 점검 P2-6:
            // 확인·이의 뒤에도 '갤러리가 정산 확인을 요청했어요 · 확인 필요' 가 남았다)
            settlementApprovals: { where: { artistUserId: userId }, select: { status: true } },
            _count: { select: { sales: true } },
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(applications.map((app: any) => {
      const ex = app.exhibition;
      if (!ex) return { ...app, career: safeJson(app.career, null), artworkImages: safeJson<string[]>(app.artworkImages, []), customAnswers: safeJson(app.customAnswers, []) };
      const sub = ex.submissions?.[0];
      // '제출 완료' 판정은 갤러리 화면의 [제출완료] 배지와 **같은 규칙**이어야 한다 —
      // 작가는 다 냈다고 보는데 갤러리는 미제출로 보이면 서로 다른 말을 하게 된다.
      // 임시저장(draft) 작품은 갤러리에 비공개라 여기서도 제외한다.
      const artworks = safeJson<any[]>(sub?.artworkList, []);
      const hasArtwork = Array.isArray(artworks) && artworks.some((a: any) => !a?.draft);
      const submissionComplete = hasArtwork
        && hasSubmissionContent(safeJson(sub?.cv, null))
        && hasSubmissionContent(safeJson(sub?.note, null));
      const { submissions: _s, settlementApprovals: _sa, _count, ...exRest } = ex;
      return {
        ...app,
        career: safeJson(app.career, null),
        artworkImages: safeJson<string[]>(app.artworkImages, []),
        customAnswers: safeJson(app.customAnswers, []),
        submissionComplete,
        /** 이 작가의 정산 확인 상태(PENDING·APPROVED·ISSUE) — 확인 요청 전이면 null */
        mySettlementStatus: ex.settlementApprovals?.[0]?.status ?? null,
        exhibition: {
          ...exRest,
          viewCount: undefined,   // 조회수는 공모를 올린 갤러리·관리자만 본다(lib/viewCount.ts canSeeExhibitionViews)
          customFields: parseCustomFields(ex.customFields),
          closed: isExhibitionClosed({ ...ex, saleCount: _count?.sales ?? 0 }),
          // 배지를 '전시종료' 와 '정산중' 으로 가르는 값 — 갤러리가 정산에 손을 댔는가
          settlementStarted: isSettlementStarted({ ...ex, saleCount: _count?.sales ?? 0 }),
        },
      };
    }));
  } catch (error) { next(error); }
});

// 거절 확인 (Artist 전용) — 본인의 거절된 지원을 '확인' 처리 → 지원내역 목록에서 숨김
router.post('/applications/:appId/acknowledge-rejection', authenticate, authorize('ARTIST'), async (req, res, next) => {
  try {
    const appId = parseInt(req.params.appId as string);
    const application = await prisma.application.findUnique({ where: { id: appId } });
    if (!application || application.userId !== req.user!.id) {
      throw new AppError('지원 내역을 찾을 수 없습니다.', 404);
    }
    if (application.status !== 'REJECTED') {
      throw new AppError('거절된 지원만 확인 처리할 수 있습니다.', 400);
    }
    const updated = await prisma.application.update({
      where: { id: appId },
      data: { rejectionAckedAt: new Date() },
    });
    res.json({ id: updated.id, rejectionAckedAt: updated.rejectionAckedAt });
  } catch (error) { next(error); }
});

// 내 공모 목록 조회 (Gallery 유저 전용)
// 내 갤러리가 등록한 공모 + 아트링크 주최 공모 중 운영을 위임받은 것
router.get('/my-exhibitions', authenticate, authorize('GALLERY'), async (req, res, next) => {
  try {
    void sweepSelectionDeadlines();
    const exhibitions = await prisma.exhibition.findMany({
      where: operableExhibitionWhere(req.user!.id),
      include: {
        gallery: { select: { id: true, name: true, ownerId: true } },   // ownerId — 조회수를 볼 수 있는가(내가 올린 공모인가)
        managers: { select: { gallery: { select: { id: true, name: true } } } },
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(exhibitions.map((e: any) => ({
      ...e,
      // 조회수는 내가 올린 공모만 — 운영만 위임받은 아트링크 주최 공모는 뺀다(lib/viewCount.ts canSeeExhibitionViews)
      viewCount: canSeeExhibitionViews(e, req.user) ? e.viewCount : undefined,
      customFields: parseCustomFields(e.customFields),
      managerGalleries: e.managers.map((m: any) => m.gallery),
      managers: undefined,
    })));
  } catch (error) { next(error); }
});

// 공모 상세 조회
// Gallery operation overview for My Page.
router.get('/my-operation-overview', authenticate, authorize('GALLERY'), async (req, res, next) => {
  try {
    void sweepSettlementReminders();   // 갤러리가 직접 들어왔을 때도 한 번
    void sweepSelectionDeadlines();
    const exhibitions = await prisma.exhibition.findMany({
      where: operableExhibitionWhere(req.user!.id),
      include: {
        gallery: { select: { id: true, name: true, ownerId: true } }   // ownerId — 조회수를 볼 수 있는가
      },
      orderBy: { createdAt: 'desc' }
    });
    const exhibitionIds = exhibitions.map(e => e.id);
    if (exhibitionIds.length === 0) return res.json([]);

    const [applications, submissions, sales, approvals, guestLinks] = await Promise.all([
      prisma.application.findMany({
        where: { exhibitionId: { in: exhibitionIds } },
        select: { exhibitionId: true, status: true, userId: true }
      }),
      prisma.exhibitionSubmission.findMany({
        where: { exhibitionId: { in: exhibitionIds } },
        select: { exhibitionId: true, userId: true, artworkList: true, cv: true, note: true }
      }),
      prisma.artworkSale.findMany({
        where: { exhibitionId: { in: exhibitionIds } },
        select: { exhibitionId: true }
      }),
      prisma.settlementApproval.findMany({
        where: { exhibitionId: { in: exhibitionIds } },
        select: { exhibitionId: true, status: true }
      }),
      // 비회원 작가(규칙 91) — 지원이 아니라 지원 수·정원엔 안 들고, 출품 자료 칸(완료/필요)에만 든다
      prisma.exhibitionGuestArtist.findMany({
        where: { exhibitionId: { in: exhibitionIds } },
        select: { exhibitionId: true, userId: true }
      })
    ]);

    const appCounts = new Map<number, Record<string, number>>();
    const submissionCounts = new Map<number, { submitted: number; complete: number; guestComplete: number }>();
    // 출품 자료를 셀 사람 — 수락된 작가 + 비회원 작가. 그 밖(수락이 풀린 작가)의 옛 자료는 세지 않는다
    const participants = new Set<string>();
    const guestKeys = new Set<string>();
    const guestCounts = new Map<number, number>();
    for (const app of applications) if (app.status === 'ACCEPTED') participants.add(`${app.exhibitionId}:${app.userId}`);
    for (const g of guestLinks) {
      participants.add(`${g.exhibitionId}:${g.userId}`);
      guestKeys.add(`${g.exhibitionId}:${g.userId}`);
      guestCounts.set(g.exhibitionId, (guestCounts.get(g.exhibitionId) ?? 0) + 1);
    }
    const saleCounts = new Map<number, number>();
    const approvalCounts = new Map<number, Record<string, number>>();

    for (const app of applications) {
      const row = appCounts.get(app.exhibitionId) ?? { total: 0, submitted: 0, reviewed: 0, accepted: 0, rejected: 0 };
      row.total += 1;
      row[app.status.toLowerCase()] = (row[app.status.toLowerCase()] ?? 0) + 1;
      appCounts.set(app.exhibitionId, row);
    }

    for (const sub of submissions) {
      const key = `${sub.exhibitionId}:${sub.userId}`;
      if (!participants.has(key)) continue;
      const row = submissionCounts.get(sub.exhibitionId) ?? { submitted: 0, complete: 0, guestComplete: 0 };
      const artworks = safeJson<any[]>(sub.artworkList, []);
      // 임시저장(draft) 작품은 갤러리에 비공개 — 제출 카운트에서도 제외해야
      // 목록(빈)과 대시보드('제출 완료')가 서로 다른 말을 하지 않는다
      const hasArtwork = Array.isArray(artworks) && artworks.some((a: any) => !a?.draft);
      const hasCv = hasSubmissionContent(safeJson(sub.cv, null));
      const hasNote = hasSubmissionContent(safeJson(sub.note, null));
      if (hasArtwork || hasCv || hasNote) row.submitted += 1;
      if (hasArtwork && hasCv && hasNote) {
        row.complete += 1;
        if (guestKeys.has(key)) row.guestComplete += 1;
      }
      submissionCounts.set(sub.exhibitionId, row);
    }

    for (const sale of sales) {
      saleCounts.set(sale.exhibitionId, (saleCounts.get(sale.exhibitionId) ?? 0) + 1);
    }

    for (const approval of approvals) {
      const row = approvalCounts.get(approval.exhibitionId) ?? { total: 0, pending: 0, approved: 0, issue: 0 };
      row.total += 1;
      row[approval.status.toLowerCase()] = (row[approval.status.toLowerCase()] ?? 0) + 1;
      approvalCounts.set(approval.exhibitionId, row);
    }

    const getStage = (exhibition: any) => {
      if (exhibition.status === 'PENDING') return { key: 'review', label: '승인 대기', tone: 'wait' };
      if (exhibition.status === 'REJECTED') return { key: 'rejected', label: '반려', tone: 'danger' };
      if (exhibition.settledAt) return { key: 'settled', label: '정산 완료', tone: 'done' };
      if (exhibition.ended) return { key: 'settlement', label: '정산 단계', tone: 'accent' };
      if (exhibition.confirmed) return { key: 'confirmed', label: '전시 확정', tone: 'active' };
      if (exhibition.recruitmentClosed) return { key: 'closed', label: '모집 마감', tone: 'wait' };
      return { key: 'recruiting', label: '모집 중', tone: 'active' };
    };

    const getNextAction = (exhibition: any, acceptedCount: number, completeCount: number, saleCount: number, settlement: Record<string, number>) => {
      if (exhibition.status === 'PENDING') {
        return { label: '관리자 승인 대기', description: '승인 후 지원자 모집과 운영 페이지를 사용할 수 있습니다.', route: `/exhibitions/${exhibition.id}` };
      }
      if (exhibition.status === 'REJECTED') {
        return { label: '반려 사유 확인', description: '공모 내용을 수정해 다시 제출해야 합니다.', route: `/exhibitions/${exhibition.id}` };
      }
      if (exhibition.ended) {
        if (exhibition.settledAt) {
          return { label: '정산 완료 내역 보기', description: '작가별 정산 결과와 판매 내역을 확인합니다.', route: `/exhibitions/${exhibition.id}/operation/new` };
        }
        if (exhibition.settlementRequestedAt) {
          const issue = settlement.issue ?? 0;
          return {
            label: issue > 0 ? '정산 이슈 확인' : '작가 승인 대기',
            description: issue > 0 ? '작가가 남긴 이슈를 확인하고 정산을 조정합니다.' : '작가별 정산 승인 상태를 확인합니다.',
            route: `/exhibitions/${exhibition.id}/operation/new`
          };
        }
        return {
          label: saleCount > 0 ? '정산서 작성' : '판매 내역 입력',
          description: saleCount > 0 ? '판매 작품과 배분율을 검토해 정산 요청을 보냅니다.' : '판매 작품을 입력하면 정산서 작성이 시작됩니다.',
          route: `/exhibitions/${exhibition.id}/operation/new`
        };
      }
      // 공모만 진행하면 자료제출 단계가 없다 — '작가 자료 수집'을 다음 할 일로 내놓지 않는다(2026-09-27)
      if (!exhibition.recruitOnly && acceptedCount > 0 && completeCount < acceptedCount) {
        return { label: '작가 자료 수집', description: '확정 작가의 작품, 약력, 작가노트 제출 현황을 확인합니다.', route: `/exhibitions/${exhibition.id}/operation/new` };
      }
      if (exhibition.confirmed) {
        return { label: '운영 자료 확인', description: '캡션, 작품 목록, 홍보 자료를 전시 운영에 맞게 점검합니다.', route: `/exhibitions/${exhibition.id}/operation/new` };
      }
      if (exhibition.recruitmentClosed) {
        return { label: '참여 작가 확정', description: '지원자를 검토하고 참여 작가를 확정합니다.', route: `/exhibitions/${exhibition.id}/applicants` };
      }
      return { label: '지원자 검토', description: '접수 현황을 확인하고 수락/거절 상태를 관리합니다.', route: `/exhibitions/${exhibition.id}/applicants` };
    };

    res.json(exhibitions.map((exhibition: any) => {
      const apps = appCounts.get(exhibition.id) ?? { total: 0, submitted: 0, reviewed: 0, accepted: 0, rejected: 0 };
      const subs = submissionCounts.get(exhibition.id) ?? { submitted: 0, complete: 0, guestComplete: 0 };
      const guests = guestCounts.get(exhibition.id) ?? 0;
      const saleCount = saleCounts.get(exhibition.id) ?? 0;
      const settlement = approvalCounts.get(exhibition.id) ?? { total: 0, pending: 0, approved: 0, issue: 0 };
      return {
        id: exhibition.id,
        title: exhibition.title,
        type: exhibition.type,
        region: exhibition.region,
        imageUrl: exhibition.imageUrl,
        status: exhibition.status,
        hostType: exhibition.hostType, // 'ADMIN'이면 아트링크 주최 — 운영만 위임받은 공모
        rejectReason: exhibition.rejectReason,
        recruitOnly: exhibition.recruitOnly, // 카드가 없는 단계(작가 자료·판매/정산) 칸을 그리지 않게
        capacity: exhibition.capacity,       // 선정 인원 — 지원자 칸에 '수락 N/정원' 으로
        capacityMask: exhibition.capacityMask, // 공고에 0명·00명으로 적었는가(lib/capacity.ts)
        deadlineStart: exhibition.deadlineStart,
        deadline: exhibition.deadline,
        exhibitStartDate: exhibition.exhibitStartDate,
        exhibitDate: exhibition.exhibitDate,
        createdAt: exhibition.createdAt,
        recruitmentClosed: exhibition.recruitmentClosed,
        confirmed: exhibition.confirmed,
        ended: exhibition.ended,
        submissionDeadline: exhibition.submissionDeadline,
        selectionDeadline: exhibition.selectionDeadline,
        settlementRequestedAt: exhibition.settlementRequestedAt,
        settledAt: exhibition.settledAt,
        // 목록에서 '종료' 로 내릴지 — 정산 완료 또는 전시 종료 20일 경과(단, 정산을 시작했으면 유지).
        // 갤러리가 [전시종료]조차 안 누른 공모가 영원히 '진행중' 으로 쌓이는 걸 막는다.
        closed: isExhibitionClosed({ ...exhibition, saleCount }),
        gallery: exhibition.gallery,
        // 상세 조회수 — 내가 올린 공모만(운영만 위임받은 아트링크 주최 공모는 없음, lib/viewCount.ts)
        viewCount: canSeeExhibitionViews(exhibition, req.user) ? exhibition.viewCount : null,
        stage: getStage(exhibition),
        nextAction: getNextAction(exhibition, (apps.accepted ?? 0) + guests, subs.complete, saleCount, settlement),
        counts: {
          applications: apps,
          submissions: {
            // 비회원 작가도 출품 자료가 있어야 한다(갤러리가 채운다). `guests`·`guestIncomplete` 로 안내 대상(회원)과 가른다
            required: (apps.accepted ?? 0) + guests,
            submitted: subs.submitted,
            complete: subs.complete,
            guests,
            guestIncomplete: Math.max(0, guests - subs.guestComplete)
          },
          sales: { total: saleCount },
          settlement
        }
      };
    }));
  } catch (error) { next(error); }
});

// ── 1:1 공모 초대는 없앴다(2026-11-19, 사용자 결정 — 실서버 사용 0건) ──────────────
// 갤러리가 [관심 작품]·[지원자 관리]에서 작가를 골라 보내던 초대와, 작가의 '초대받은 전시'·간편 지원(InviteApplyModal)을 통째로 뗐다.
// 이미 선정한 작가를 옮겨 오는 **초대 코드**(`/join/:code`·`POST /join`·`/:id/join-code`)는 그대로다.
// ⚠️ `ExhibitionInvite` 표·`Application.joinedVia='INVITE'` 는 남겨 둔다(옛 값 — 다음 정리 때 지운다). 되살리지 말 것.

// ==========================================================================
// 아트링크(Admin) 주최 공모
//
// 갤러리가 등록하는 공모(POST /)와 달리 ① 승인 절차 없이 바로 게시되고
// ② admin 이 고른 갤러리들이 운영을 위임받는다(ExhibitionManager).
// 운영 위임은 이 경로로 만든 공모(hostType='ADMIN')에서만 생긴다.
// ==========================================================================

/**
 * 주관 갤러리(`galleryId`)는 목록의 **첫 번째**, 나머지는 운영 위임 갤러리다.
 *
 * ⚠️ **비워도 된다** (2026-09-10). 아트링크가 갤러리를 끼지 않고 직접 여는 공모 —
 *    그러면 `galleryId` 가 null 이고 운영자는 Admin 뿐이다. 지원 알림도 Admin 에게 간다
 *    (`exhibitionNotifyTargets`). 예전엔 "기존 코드가 exhibition.gallery 를 전제하므로 1곳 필수" 였다.
 */
const adminHostedCreateSchema = exhibitionCreateSchema.omit({ galleryId: true }).extend({
  galleryIds: z
    .array(z.number().int().positive())
    .max(20, '운영 갤러리는 최대 20곳까지 지정할 수 있습니다.')
    .optional()
    .default([]),
});

/** 선택한 갤러리들이 실제로 존재하고 승인 상태인지 확인 후, 중복 제거된 순서 유지 목록 반환 */
async function verifyManagerGalleries(rawIds: number[]) {
  const ids = [...new Set(rawIds)];
  const galleries = await prisma.gallery.findMany({
    where: { id: { in: ids }, status: 'APPROVED' },
    select: { id: true, name: true, ownerId: true },
  });
  if (galleries.length !== ids.length) {
    throw new AppError('승인된 갤러리만 운영 갤러리로 지정할 수 있습니다.', 400);
  }
  const byId = new Map(galleries.map((g) => [g.id, g]));
  return ids.map((id) => byId.get(id)!); // 입력 순서 유지 (첫 번째 = 주관)
}

/** 운영 갤러리로 지정됐음을 갤러리 오너에게 알림 (best-effort) */
async function notifyManagerAssigned(exhibitionId: number, title: string, ownerIds: number[]) {
  if (!ownerIds.length) return;
  try {
    await prisma.notification.createMany({
      data: [...new Set(ownerIds)].map((userId) => ({
        userId,
        type: 'EXHIBITION_MANAGER_ASSIGNED',
        message: `아트링크 주최 "${title}" 공모의 운영 갤러리로 지정되었습니다. 마이페이지 > 내 공모에서 확인하세요.`,
        linkUrl: `/exhibitions/${exhibitionId}`,
      })),
    });
  } catch { /* 알림 실패해도 등록은 정상 */ }
}

/**
 * 첨부파일을 받았다(2026-11-21, 관리자 통계 '첨부 받음') — 공고 상세의 첨부 링크를 누를 때 화면이 보낸다.
 * 로그인 없이도 된다(비회원도 받는다) · 관리자·그 공모 운영자는 세지 않는다 · 늘 204(실패해도 받는 걸 막지 않는다).
 */
router.post('/:id/attachment-hit', optionalAuth, async (req, res) => {
  const id = parseInt(req.params.id as string);
  if (Number.isFinite(id)) await recordAttachmentHit(id, req.user);
  res.status(204).end();
});

// 아트링크 주최 공모 목록 (Admin 전용) — /:id 보다 먼저 등록해야 'hosted'가 id로 잡히지 않는다
router.get('/hosted', authenticate, authorize('ADMIN'), async (req, res, next) => {
  try {
    const exhibitions = await prisma.exhibition.findMany({
      where: { hostType: 'ADMIN' },
      include: {
        gallery: { select: { id: true, name: true } },
        managers: { select: { gallery: { select: { id: true, name: true } } } },
        _count: { select: { applications: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    // 줄 목록(2026-11-21) — 검토 대기 · 수락 · 찜 · 첨부 받음까지(lib/adminConsole.ts 의 같은 셈)
    const counts = await exhibitionCounts(exhibitions.map((e) => e.id));
    res.json(exhibitions.map((e: any) => {
      const c = counts.get(e.id)!;
      return {
        ...e,
        customFields: parseCustomFields(e.customFields),
        managers: undefined,
        managerGalleries: e.managers.map((m: any) => m.gallery),
        applicationCount: e._count.applications,
        pendingCount: c.apps.submitted,
        acceptedCount: c.apps.accepted,
        favoriteCount: c.favorites,
        attachmentDownloads: c.attachmentDownloads,
        submissions: c.submissions,
        saleCount: c.sales,
        approvals: c.approvals,
      };
    }));
  } catch (error) { next(error); }
});

// 아트링크 주최 공모 등록 (Admin 전용) — 승인 절차 없이 바로 게시
router.post('/hosted', authenticate, authorize('ADMIN'), validate(withStageRules(adminHostedCreateSchema)), async (req, res, next) => {
  try {
    const { title, type, deadline, deadlineStart, exhibitDate, exhibitStartDate, submissionDeadline, selectionDeadline, recruitOnly, region, description, galleryIds, imageUrl, customFields } = req.body;
    const seats = resolveCapacity(req.body.capacity, req.body.capacityMask);

    const galleries = await verifyManagerGalleries(galleryIds);
    const hostGallery = galleries[0] ?? null; // 주관 갤러리 — 없으면 아트링크가 직접 운영한다

    // 공모만 진행하면 자료제출 단계가 없다 → 날짜를 저장하지 않는다(있는 척하면 화면에 기한이 뜬다)
    const subDeadline = recruitOnly ? null : new Date(submissionDeadline);
    // 공모만 진행하면 전시 자체가 없다 — 전시 일자도 저장하지 않는다(2026-09-19). 전시까지 진행하면 스키마가 exhibitDate 를 요구한다.
    const exhibitEnd = recruitOnly || !exhibitDate ? null : new Date(exhibitDate);
    const exhibitStart = recruitOnly || !exhibitStartDate ? null : new Date(exhibitStartDate);
    assertExhibitionDates({ deadlineStart, deadline, exhibitStart, exhibitEnd });
    if (subDeadline && exhibitEnd) {
      assertSubmissionDeadline(subDeadline, new Date(deadline), exhibitStart, exhibitEnd);
    }
    // 선정 마감일 — 접수 마감 < 이날 < 출품 자료 마감(lib/selectionDeadline.ts)
    const selDeadline = parseSelectionDeadline(selectionDeadline);
    assertSelectionOrder(selDeadline, new Date(deadline), subDeadline);

    const safeImageUrl = ownImageOrNull(imageUrl, '포스터');
    const attachments = parseAttachments(req.body.attachments);
    const exhibition = await prisma.exhibition.create({
      data: {
        title, type,
        deadline: new Date(deadline),
        deadlineStart: deadlineStart ? new Date(deadlineStart) : null,
        exhibitDate: exhibitEnd,
        exhibitStartDate: exhibitStart,
        submissionDeadline: subDeadline,
        selectionDeadline: selDeadline,
        recruitOnly,
        ...seats, region, description: cleanDescription(description),
        ...(attachments.length ? { attachments: attachments as unknown as Prisma.InputJsonValue } : {}),
        galleryId: hostGallery?.id ?? null,
        imageUrl: safeImageUrl,
        customFields: customFields && customFields.length ? JSON.stringify(customFields) : null,
        hostType: 'ADMIN',
        status: 'APPROVED', // 주최자가 관리자이므로 별도 승인 없이 게시
        managers: { create: galleries.map((g) => ({ galleryId: g.id })) },
        ...(safeImageUrl ? { images: { create: [{ url: safeImageUrl, order: 0 }] } } : {}),
      },
    });

    exhibitionChanged(exhibition.id);   // 아트링크 주최는 올리는 순간 공개다 — 검색엔진에 알린다(규칙 101)
    await notifyManagerAssigned(exhibition.id, exhibition.title, galleries.map((g) => g.ownerId));
    res.status(201).json({ ...exhibition, managerGalleries: galleries.map((g) => ({ id: g.id, name: g.name })) });
  } catch (error) { next(error); }
});

// 운영 갤러리 변경 (Admin 전용, 아트링크 주최 공모만) — 목록 전체 교체, 첫 번째가 주관 갤러리
router.patch('/:id/managers', authenticate, authorize('ADMIN'), async (req, res, next) => {
  try {
    const exhibitionId = parseInt(req.params.id as string);
    const exhibition = await prisma.exhibition.findUnique({
      where: { id: exhibitionId },
      include: { managers: { select: { galleryId: true } } },
    });
    if (!exhibition) throw new AppError('공모를 찾을 수 없습니다.', 404);
    if (exhibition.hostType !== 'ADMIN') {
      throw new AppError('아트링크 주최 공모에만 운영 갤러리를 지정할 수 있습니다.', 400);
    }

    // 빈 배열도 받는다 — 갤러리를 전부 떼고 아트링크가 직접 운영하는 상태로 되돌리는 경로다
    const parsed = z.array(z.number().int().positive()).max(20).safeParse(req.body?.galleryIds ?? []);
    if (!parsed.success) throw new AppError('운영 갤러리 목록이 올바르지 않습니다.', 400);

    const galleries = await verifyManagerGalleries(parsed.data);
    const before = new Set(exhibition.managers.map((m) => m.galleryId));
    // 공고 상세에 운영 갤러리 이름이 보인다 — 실제로 바뀌었을 때만 '내용이 바뀐 날'(규칙 101)
    const stamp = contentChangedNow(before.size !== galleries.length || galleries.some((g) => !before.has(g.id))
      || exhibition.galleryId !== (galleries[0]?.id ?? null));

    await prisma.$transaction([
      prisma.exhibitionManager.deleteMany({ where: { exhibitionId } }),
      prisma.exhibitionManager.createMany({
        data: galleries.map((g) => ({ exhibitionId, galleryId: g.id })),
      }),
      // 주관 갤러리도 함께 옮긴다 — 목록 카드/지원 통계가 이 값을 쓴다.
      // ⚠️ 비우면 null 이다. 옛 갤러리를 그대로 두면 화면에서 뗀 갤러리 이름이 카드에 계속 남는다.
      prisma.exhibition.update({ where: { id: exhibitionId }, data: { galleryId: galleries[0]?.id ?? null, ...stamp } }),
    ]);
    announceIfChanged(exhibitionId, stamp);

    // 새로 추가된 갤러리에만 알림 (기존 갤러리에 중복 발송하지 않는다)
    await notifyManagerAssigned(
      exhibitionId,
      exhibition.title,
      galleries.filter((g) => !before.has(g.id)).map((g) => g.ownerId)
    );

    res.json({ id: exhibitionId, managerGalleries: galleries.map((g) => ({ id: g.id, name: g.name })) });
  } catch (error) { next(error); }
});
// ── 초대 코드 (2026-09-27) ────────────────────────────────────────────────────
// 이미 선정이 끝난 공모를 ArtLink 로 옮겨 올 때 — 갤러리가 공모당 코드 하나를 만들어 선정 작가들에게 돌리면,
// 코드를 넣은 작가는 **지원서 없이 곧바로 수락**되어 자료제출 → 전시 → 정산을 그대로 밟는다.
// 공모는 그대로 공개되고 지원도 그대로 받는다(사용자 결정) — 코드는 병행하는 통로다.
// ⚠️ `/join/:code` 는 `/:id` 보다 **먼저** 선언할 것 — 뒤에 두면 GET /join 이 id='join' 으로 걸린다.
// ⚠️ 코드는 `ExhibitionJoinCode` 테이블에만 있다. 공모 응답에 섞지 말 것(코드 = 수락 권한).

const JOIN_EXHIBITION_SELECT = {
  id: true, title: true, imageUrl: true, type: true, region: true, capacity: true, capacityMask: true, status: true,
  deadlineStart: true, deadline: true, submissionDeadline: true, exhibitStartDate: true, exhibitDate: true,
  recruitOnly: true, ended: true, settledAt: true, hostType: true,
  recruitmentClosed: true,   // 선정 기간에 코드로 정원이 다 차면 선정이 끝난다(closeOutIfFull)
  gallery: { select: { id: true, name: true, ownerId: true } },
  managers: { select: { galleryId: true, gallery: { select: { ownerId: true } } } },
} as const;

/** 코드로 들어갈 수 없는 이유 — 미리보기와 참여가 같은 판정을 쓴다. 모집 마감 뒤에도 전시 종료 전까지는 된다(이미 선정된 작가용이다) */
function joinBlockReason(ex: { status: string; ended: boolean; settledAt: Date | null }): string | null {
  if (ex.status !== 'APPROVED') return '아직 참여할 수 없는 공모입니다.';
  if (ex.ended || ex.settledAt) return '이미 전시가 끝난 공모입니다.';
  return null;
}

async function findByJoinCode(raw: unknown) {
  const code = normalizeInviteCode(raw);
  if (!code) throw new AppError('유효하지 않은 초대 코드입니다.', 404);
  const row = await prisma.exhibitionJoinCode.findUnique({ where: { code }, include: { exhibition: { select: JOIN_EXHIBITION_SELECT } } });
  // 승인 전 공모는 존재 자체를 알리지 않는다(규칙 23)
  if (!row || row.exhibition.status !== 'APPROVED') throw new AppError('유효하지 않은 초대 코드입니다.', 404);
  return row.exhibition;
}

/** GET /join/:code — 들어가기 전에 **어떤 공모인지** 먼저 보여 준다. 비로그인도 본다(링크를 받고 가입부터 할 수 있게) */
router.get('/join/:code', optionalAuth, async (req, res, next) => {
  try {
    const ex = await findByJoinCode(req.params.code);
    const selected = await countSelected(prisma, ex.id);
    let my: { status: string } | null = null;
    if (req.user) {
      const app = await prisma.application.findUnique({
        where: { userId_exhibitionId: { userId: req.user.id, exhibitionId: ex.id } },
        select: { status: true },
      });
      my = app ? { status: app.status === 'REVIEWED' ? 'SUBMITTED' : app.status } : null;
    }
    const { gallery, managers: _m, settledAt: _s, ...rest } = ex;
    res.json({
      exhibition: { ...rest, galleryName: gallery?.name ?? null },
      selected,
      full: selected >= ex.capacity,
      blocked: joinBlockReason(ex),
      my,
    });
  } catch (error) { next(error); }
});

/**
 * POST /join { code } — 코드로 참여 = **곧바로 수락(ACCEPTED)**.
 *
 * - 처음이면 수락된 지원을 만든다. 약력·작품·경력·파일은 포트폴리오에서 가져오되 **작품이 0점이어도 된다**
 *   (이미 선정된 작가라 작품은 자료제출 단계에서 낸다 — 1:1 초대 수락과 다른 점).
 * - 이미 '접수'로 지원해 둔 작가면 그 지원을 수락으로 올린다.
 * - 이미 수락돼 있으면 성공으로 돌려준다(두 번 눌러도 에러가 아니다).
 * - ⚠️ **거절된 지원이 있으면 막는다** — 코드가 단톡방에 돌므로, 갤러리가 이미 거절한 사람이 코드로 결정을 뒤집을 수 있게 되면 안 된다.
 * - 선정 인원(정원)은 지킨다 — 한 트랜잭션에서 세고 만든다.
 * - 약관은 참여 행위로 동의한 것으로 본다(화면에서 문구를 함께 보여 준다 — 1:1 초대 수락과 같다).
 */
router.post('/join', authenticate, authorize('ARTIST'), async (req, res, next) => {
  try {
    const ex = await findByJoinCode(req.body?.code);
    const blocked = joinBlockReason(ex);
    if (blocked) throw new AppError(blocked, 400);
    const userId = req.user!.id;

    const existing = await prisma.application.findUnique({
      where: { userId_exhibitionId: { userId, exhibitionId: ex.id } },
      select: { id: true, status: true },
    });
    if (existing?.status === 'ACCEPTED') return res.json({ exhibitionId: ex.id, status: 'ACCEPTED', alreadyJoined: true });
    if (existing?.status === 'REJECTED') {
      throw new AppError('이 공모에서 선정되지 않은 지원이 있어 코드로 참여할 수 없습니다. 갤러리에 문의해주세요.', 400);
    }

    let created = false;
    if (existing) {
      await withSeatLock(prisma, ex.id, async (tx) => {
        if (await countSelected(tx, ex.id) >= ex.capacity) throw new AppError(seatsFullMessage(ex.capacity, ex.capacityMask), 400);
        await tx.application.update({ where: { id: existing.id }, data: { status: 'ACCEPTED', joinedVia: 'CODE', rejectionAckedAt: null } });
        // 선정 기간에 코드로 정원이 다 차면 선정이 끝난다(규칙 90) — 접수 중이면 아무것도 안 한다(선정이 시작될 때 끝난다)
        await closeOutIfFull(tx, ex);
      });
    } else {
      const portfolio = await prisma.portfolio.findUnique({
        where: { userId },
        include: { images: { orderBy: { order: 'asc' }, take: 10 } },
      });
      const images = (portfolio?.images ?? []).map((i) => ownFileUrl(i.url)).filter((u): u is string => !!u);
      try {
        await withSeatLock(prisma, ex.id, async (tx) => {
          if (await countSelected(tx, ex.id) >= ex.capacity) throw new AppError(seatsFullMessage(ex.capacity, ex.capacityMask), 400);
          await tx.application.create({
            data: {
              exhibitionId: ex.id,
              userId,
              status: 'ACCEPTED',
              joinedVia: 'CODE',
              biography: (portfolio?.biography || '').trim() || '(초대 코드로 참여 — 작가 포트폴리오 참조)',
              artworkImages: JSON.stringify(images),
              career: portfolio?.career ?? null,
              portfolioFileUrl: ownFileUrl(portfolio?.portfolioFileUrl),
              termsAgreedAt: new Date(),
              termsVersion: ARTIST_APPLY_TERMS_VERSION,
              termsTextHash: ARTIST_APPLY_TERMS_HASH,
            },
          });
          await closeOutIfFull(tx, ex);
        });
        created = true;
      } catch (e: any) {
        // 같은 사람이 동시에 두 번 눌렀다 — 먼저 들어간 쪽이 이미 수락됐으므로 성공으로 돌려준다
        if (e?.code === 'P2002') return res.json({ exhibitionId: ex.id, status: 'ACCEPTED', alreadyJoined: true });
        throw e;
      }
    }

    // 운영자에게 알림 + 단톡 합류 (둘 다 best-effort — 참여 자체는 이미 끝났다). 알림 대상은 규칙 22 대로
    try {
      const receivers = await exhibitionNotifyTargets(ex as any);
      if (receivers.length) {
        const me = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, nickname: true } });
        await prisma.notification.createMany({
          data: receivers.map((uid) => ({
            userId: uid,
            type: 'NEW_APPLICANT',
            message: `"${ex.title}"에 ${me?.nickname || me?.name || '작가'}님이 초대 코드로 참여했어요.`,
            linkUrl: operationLink(ex.id, 'applicants'),
          })),
        });
      }
    } catch { /* best-effort */ }
    try { await ensureExhibitionChat(ex.id); } catch { /* best-effort */ }

    res.status(created ? 201 : 200).json({ exhibitionId: ex.id, status: 'ACCEPTED' });
  } catch (error) { next(error); }
});

/** GET /:id/join-code — 운영자에게 지금 코드와 선정 현황(없으면 code: null) */
router.get('/:id/join-code', authenticate, authorize('GALLERY', 'ADMIN'), async (req, res, next) => {
  try {
    const exhibitionId = parseInt(req.params.id as string);
    const ex = await assertCanManageExhibition(exhibitionId, req.user!);
    const row = await prisma.exhibitionJoinCode.findUnique({ where: { exhibitionId } });
    res.json({
      code: row?.code ?? null,
      selected: await countSelected(prisma, exhibitionId),
      capacity: ex.capacity,
      capacityMask: ex.capacityMask,
      blocked: joinBlockReason(ex as any),
    });
  } catch (error) { next(error); }
});

/** POST /:id/join-code — 만들기 / 새로 발급(옛 코드는 그 순간 죽는다) */
router.post('/:id/join-code', authenticate, authorize('GALLERY', 'ADMIN'), async (req, res, next) => {
  try {
    const exhibitionId = parseInt(req.params.id as string);
    const ex = await assertCanManageExhibition(exhibitionId, req.user!);
    if (ex.status !== 'APPROVED') throw new AppError('관리자 승인 후에 초대 코드를 만들 수 있습니다.', 400);
    if (ex.ended || ex.settledAt) throw new AppError('전시가 끝난 공모에는 초대 코드를 만들 수 없습니다.', 400);
    // 코드는 전 공모에서 유일해야 한다 — 부딪히면(31^8 이라 사실상 없지만) 다시 뽑는다
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateInviteCode();
      try {
        await prisma.exhibitionJoinCode.upsert({
          where: { exhibitionId },
          create: { exhibitionId, code },
          update: { code, createdAt: new Date() },
        });
        return res.json({ code, selected: await countSelected(prisma, exhibitionId), capacity: ex.capacity, capacityMask: ex.capacityMask, blocked: null });
      } catch (e: any) {
        if (e?.code !== 'P2002') throw e;
      }
    }
    throw new AppError('초대 코드를 만들지 못했습니다. 다시 시도해주세요.', 500);
  } catch (error) { next(error); }
});

/** DELETE /:id/join-code — 끄기. 이미 코드로 들어온 작가는 그대로 둔다(수락은 되돌리지 않는다) */
router.delete('/:id/join-code', authenticate, authorize('GALLERY', 'ADMIN'), async (req, res, next) => {
  try {
    const exhibitionId = parseInt(req.params.id as string);
    await assertCanManageExhibition(exhibitionId, req.user!);
    await prisma.exhibitionJoinCode.deleteMany({ where: { exhibitionId } });
    res.json({ code: null });
  } catch (error) { next(error); }
});


router.get('/:id', optionalAuth, async (req, res, next) => {
  try {
    const exhibitionId = parseInt(req.params.id as string);
    if (!Number.isFinite(exhibitionId)) throw new AppError('공모를 찾을 수 없습니다.', 404);   // NaN → Prisma 400 "입력값 형식" 이던 것(2026-09-19)
    void sweepSelectionDeadlines();   // 작가의 '내 지원' 표시가 선정 마감일 뒤에도 '심사 중'에 머물지 않게(1분 스로틀)
    let exhibition = await prisma.exhibition.findUnique({
      where: { id: exhibitionId },
      include: {
        gallery: {
          include: { owner: { select: { id: true } } }
        },
        // 아트링크 주최 공모의 운영 갤러리 (화면에 "운영: A, B" 로 표기)
        managers: { select: { gallery: { select: { id: true, name: true, ownerId: true } } } },
        promoPhotos: true,
        images: { orderBy: { order: 'asc' } },
      }
    });
    if (!exhibition) throw new AppError('공모를 찾을 수 없습니다.', 404);
    // 승인된 것만 공개한다. 심사중(PENDING)·반려(REJECTED)·탈퇴(WITHDRAWN)는 **당사자와 Admin 만**.
    //
    // 예전엔 WITHDRAWN 만 막아서, 목록에는 안 뜨는데 **주소로 id 를 치면 비로그인에게도 전부 보였다**.
    // 순번 id 라 1번부터 훑으면 심사 중인 신청서와 반려 사유까지 긁을 수 있었다.
    // 없는 것처럼 404 로 돌려준다 — 403 이면 "그 번호에 뭔가 있다"는 것까지 알려주는 셈이다.
    // 화이트리스트(APPROVED 만 통과)로 둔 이유: 나중에 상태가 늘어도 기본이 '숨김'이 되게.
    if (exhibition.status !== 'APPROVED') {
      const viewer = req.user;
      // ⚠️ `as any` 라 타입이 안 잡아 준다 — 주관 갤러리는 null 일 수 있으므로 `?.` 로 꺼낼 것
      const isOperator = !!viewer && canOperateExhibition(
        { hostType: exhibition.hostType, gallery: exhibitionOwner(exhibition), managers: (exhibition as any).managers },
        viewer.id
      );
      // 탈퇴(WITHDRAWN)는 종전대로 Admin 만 — 소유자에게도 다시 열지 않는다
      const allowed = viewer?.role === 'ADMIN' || (isOperator && exhibition.status !== 'WITHDRAWN');
      if (!allowed) throw new AppError('공모를 찾을 수 없습니다.', 404);
    }

    // lazy 백필: 기존 공모(imageUrl만 있고 ExhibitionImage 행 없음)는 첫 조회 시 대표 이미지를 행으로 승격.
    if (exhibition.images.length === 0 && exhibition.imageUrl) {
      await prisma.exhibitionImage.create({ data: { url: exhibition.imageUrl, order: 0, exhibitionId } });
      exhibition = await prisma.exhibition.findUnique({
        where: { id: exhibitionId },
        include: {
          gallery: { include: { owner: { select: { id: true } } } },
          managers: { select: { gallery: { select: { id: true, name: true, ownerId: true } } } },
          promoPhotos: true,
          images: { orderBy: { order: 'asc' } },
        }
      }) as typeof exhibition;
    }

    // 찜 여부 확인
    let isFavorited = false;
    if (req.user) {
      const fav = await prisma.favorite.findUnique({
        where: { userId_exhibitionId: { userId: req.user.id, exhibitionId: exhibition.id } }
      });
      isFavorited = !!fav;
    }

    // 상세 조회수 증가 (Admin 통계용, 비-관리자/비-소유자만)
    await bumpViewCount('exhibition', exhibition.id, exhibitionOwner(exhibition)?.ownerId, req.user, req.get('user-agent'));

    // 이 작가가 이미 지원했는가(2026-09-27) — 없으면 화면이 지원한 뒤에도 [지원하기]를 그대로 띄워, 지원서를 다 쓰고 나서야
    // '이미 지원한 공모입니다' 400 을 받았다. 본인 것만 조회하므로 남의 지원 여부는 섞이지 않는다.
    let myApplication: { status: string } | null = null;
    if (req.user?.role === 'ARTIST') {
      const mine = await prisma.application.findUnique({
        where: { userId_exhibitionId: { userId: req.user.id, exhibitionId } },
        select: { status: true },
      });
      myApplication = mine ? { status: mine.status === 'REVIEWED' ? 'SUBMITTED' : mine.status } : null;
    }

    // ownerId를 gallery 객체에 포함하여 프론트엔드에서 권한 체크 가능하도록.
    // maskGallery로 Instagram 토큰 등 서버 전용 비밀 제거 (공개 엔드포인트).
    // ⚠️ 주관 갤러리는 **null 일 수 있다**(아트링크가 갤러리 없이 여는 공모) — 바로 구조분해하면 500 이다.
    //    화면은 `exhibition.gallery` 를 이미 `?.` 로 읽고 있으므로 null 을 그대로 내려보내면 된다.
    const galleryRaw = exhibition.gallery as any;
    let gallery: any = null;
    if (galleryRaw) {
      const { owner, ...galleryRest } = galleryRaw;
      gallery = maskGallery({ ...galleryRest, ownerId: owner?.id });
    }
    const managerGalleries = (exhibition as any).managers.map((m: any) => m.gallery);
    // 화면에서 "운영자 전용" UI 노출 판단용 — 갤러리 오너 비교를 프론트에서 재구현하지 않게 서버가 계산해 내려준다
    const canOperate = !!req.user && canOperateExhibition(
      { hostType: exhibition.hostType, gallery: exhibitionOwner(exhibition), managers: (exhibition as any).managers },
      req.user.id
    );
    // 운영자·관리자가 아니면 정산·심사 내부 값을 뺀다(2026-10-03 점검 S4 — 비로그인 응답에 카드 수수료율·정산 요청 시각이 실려 있었다).
    // 주관 갤러리의 반려 사유는 이 화면과 무관하다
    const body = canOperate || req.user?.role === 'ADMIN' ? exhibition : maskExhibition(exhibition);
    if (gallery) { const { rejectReason: _r, ...g } = gallery; void _r; gallery = g; }
    // 조회수는 운영 권한과 기준이 다르다 — 공모를 올린 갤러리 주인·관리자만(위임 갤러리·다른 갤러리 ✗, lib/viewCount.ts)
    const seeViews = canSeeExhibitionViews({ hostType: exhibition.hostType, gallery: exhibitionOwner(exhibition) }, req.user);
    res.json({
      ...body,
      viewCount: seeViews ? exhibition.viewCount : undefined,
      customFields: parseCustomFields(exhibition.customFields),
      // 첨부파일 — 누구나(비회원 포함) 내려받는다(2026-10-08). 이상한 줄은 건너뛰고 늘 배열로
      attachments: readAttachments(exhibition.attachments),
      gallery,
      // 아트링크 주최 공모의 운영 갤러리 목록 (갤러리 주최면 빈 배열)
      managers: undefined,
      managerGalleries: managerGalleries.map((g: any) => ({ id: g.id, name: g.name })),
      canOperate,
      isFavorited,
      myApplication,
    });
  } catch (error) { next(error); }
});

// 공모 등록 요청 (Gallery 유저 전용)
router.post('/', authenticate, authorize('GALLERY'), validate(withStageRules(exhibitionCreateSchema)), async (req, res, next) => {
  try {
    const { title, type, deadline, deadlineStart, exhibitDate, exhibitStartDate, submissionDeadline, selectionDeadline, recruitOnly, region, description, galleryId, imageUrl, customFields } = req.body;
    const seats = resolveCapacity(req.body.capacity, req.body.capacityMask);

    // 갤러리 소유권 확인
    const gallery = await prisma.gallery.findUnique({ where: { id: galleryId } });
    if (!gallery || gallery.ownerId !== req.user!.id) {
      throw new AppError('본인 소유의 갤러리만 선택할 수 있습니다.', 403);
    }

    // 공모만 진행하면 자료제출 단계가 없다 → 날짜를 저장하지 않는다
    const subDeadline = recruitOnly ? null : new Date(submissionDeadline);
    // 공모만 진행하면 전시 자체가 없다 — 전시 일자도 저장하지 않는다(2026-09-19). 전시까지 진행하면 스키마가 exhibitDate 를 요구한다.
    const exhibitEnd = recruitOnly || !exhibitDate ? null : new Date(exhibitDate);
    const exhibitStart = recruitOnly || !exhibitStartDate ? null : new Date(exhibitStartDate);
    assertExhibitionDates({ deadlineStart, deadline, exhibitStart, exhibitEnd });
    if (subDeadline && exhibitEnd) {
      assertSubmissionDeadline(subDeadline, new Date(deadline), exhibitStart, exhibitEnd);
    }
    // 선정 마감일 — 접수 마감 < 이날 < 출품 자료 마감(lib/selectionDeadline.ts)
    const selDeadline = parseSelectionDeadline(selectionDeadline);
    assertSelectionOrder(selDeadline, new Date(deadline), subDeadline);

    const safeImageUrl = ownImageOrNull(imageUrl, '포스터');
    const attachments = parseAttachments(req.body.attachments);
    const exhibition = await prisma.exhibition.create({
      data: {
        title, type,
        deadline: new Date(deadline),
        deadlineStart: deadlineStart ? new Date(deadlineStart) : null,
        exhibitDate: exhibitEnd,
        exhibitStartDate: exhibitStart,
        submissionDeadline: subDeadline,
        selectionDeadline: selDeadline,
        recruitOnly,
        ...seats, region, description: cleanDescription(description), galleryId, imageUrl: safeImageUrl,
        ...(attachments.length ? { attachments: attachments as unknown as Prisma.InputJsonValue } : {}),
        customFields: customFields && customFields.length ? JSON.stringify(customFields) : null,
        status: 'PENDING',
        // 대표 이미지를 다중사진 첫 행으로 등록 (이후 상세 페이지에서 추가/삭제/순서변경)
        ...(safeImageUrl ? { images: { create: [{ url: safeImageUrl, order: 0 }] } } : {}),
      }
    });
    void notifyApprovalRequest({
      kind: 'exhibition',
      title: exhibition.title,
      targetId: exhibition.id,
      galleryName: gallery.name,
      requesterName: req.user!.name,
      requesterEmail: req.user!.email,
    });
    res.status(201).json(exhibition);
  } catch (error) { next(error); }
});

/**
 * 자료제출 마감일 채워넣기 (갤러리 오너/Admin)
 *
 * 왜 별도 엔드포인트인가: 이 필드는 2026-08-19에 생겼는데, 그전에 올라간 공모 12건에는 값이 없다.
 * 시스템이 임의로 날짜를 채우면 **갤러리가 작가에게 안내한 적도 없는 기한**이 생기므로,
 * 운영자가 직접 한 번 넣게 한다.
 *
 * ⚠️ 갤러리는 **비어 있을 때만** 넣을 수 있다(한 번 넣으면 수정 버튼이 사라진다).
 *    작가가 이 날짜를 보고 일정을 잡기 때문에, 뒤늦게 당기면 안내받은 기한이 조용히 바뀐다.
 *    오타 구제는 Admin 에게만 열어둔다(2026-08-19 결정).
 * ⚠️ 전시가 시작된 뒤에는 갤러리도 못 넣는다 — 지난 날짜를 적는 건 기록으로도 의미가 없고,
 *    작가 화면에 "이미 지난 마감" 이 새로 나타나는 것도 이상하다.
 */
router.patch('/:id/submission-deadline', authenticate, async (req, res, next) => {
  try {
    const id = parseInt(req.params.id as string);
    if (isNaN(id)) throw new AppError('유효하지 않은 공모 ID입니다.', 400);

    const exhibition = await prisma.exhibition.findUnique({
      where: { id },
      include: { gallery: { select: { ownerId: true } }, managers: { select: { gallery: { select: { ownerId: true } } } } },
    });
    if (!exhibition) throw new AppError('공모를 찾을 수 없습니다.', 404);
    // 공모만 진행하는 공고에는 자료제출 단계가 없다 — 날짜를 넣으면 작가 화면에 없는 기한이 뜬다
    assertFullExhibition(exhibition);

    const isAdmin = req.user!.role === 'ADMIN';
    if (!isAdmin && !canOperateExhibition(exhibition as any, req.user!.id)) {
      throw new AppError('권한이 없습니다.', 403);
    }
    if (exhibition.submissionDeadline && !isAdmin) {
      throw new AppError('출품 자료 제출 마감일은 한 번만 정할 수 있어요. 바꿔야 하면 1:1 문의로 알려 주세요.', 403);
    }

    const start = exhibition.exhibitStartDate ?? exhibition.exhibitDate;
    if (!start) throw new AppError('전시 일정이 없는 공모입니다.', 400);   // recruitOnly 는 위 assertFullExhibition 이 먼저 막지만 타입상 null 이 남는다
    if (!isAdmin && start <= new Date()) {
      throw new AppError('전시가 시작된 공모에는 출품 자료 제출 마감일을 정할 수 없어요.', 400);
    }

    const raw = req.body?.submissionDeadline;
    if (typeof raw !== 'string' || !raw.trim()) throw new AppError('출품 자료 제출 마감일을 입력해 주세요.', 400);
    const next = new Date(raw);
    assertSubmissionDeadline(next, exhibition.deadline, exhibition.exhibitStartDate, start);
    // 선정 마감일이 있는 공고는 그 뒤여야 한다 — 뽑히기도 전에 자료를 내라고 할 수 없다
    if (exhibition.selectionDeadline) assertSelectionOrder(exhibition.selectionDeadline, exhibition.deadline, next);

    const stamp = exhibitionStamp(exhibition, { submissionDeadline: next });
    const updated = await prisma.exhibition.update({
      where: { id },
      data: { submissionDeadline: next, ...stamp },
      select: { id: true, submissionDeadline: true },
    });
    announceIfChanged(id, stamp);
    res.json(updated);
  } catch (error) { next(error); }
});

// 공모 지원 (Artist 전용) — 지원 시 갤러리 오너에게 인앱 알림(NEW_APPLICANT)
router.post('/:id/apply', authenticate, authorize('ARTIST'), async (req, res, next) => {
  try {
    const exhibitionId = parseInt(req.params.id as string);

    // 중복 지원 확인
    const existing = await prisma.application.findUnique({
      where: { userId_exhibitionId: { userId: req.user!.id, exhibitionId } }
    });
    if (existing) throw new AppError('이미 지원한 공모입니다.', 400);

    const { termsAgreed, termsVersion } = req.body || {};
    const exhibitionData = await prisma.exhibition.findUnique({ where: { id: exhibitionId } });
    if (!exhibitionData) throw new AppError('공모를 찾을 수 없습니다.', 404);
    if (exhibitionData.status !== 'APPROVED') {
      throw new AppError('지원할 수 없는 공모입니다.', 400);
    }
    if (exhibitionData.recruitmentClosed || exhibitionData.ended) {
      throw new AppError('모집이 마감된 공모입니다.', 400);
    }
    // 마감일 지난 공모 차단 (KST 달력 날짜 기준 — 목록 노출 규칙과 일치)
    if (isDeadlinePassedKst(exhibitionData.deadline)) {
      throw new AppError('모집이 마감된 공모입니다.', 400);
    }
    // 공모 시작일 전 — 목록에는 안 뜨지만 주소로 들어오면 지원이 됐다(2026-10-03 점검 P2-13). 목록과 같은 경계(시작일 당일부터)
    if (exhibitionData.deadlineStart && exhibitionData.deadlineStart > endOfTodayKstAsUtc()) {
      const d = new Date(exhibitionData.deadlineStart.getTime() + 9 * 3600 * 1000);
      throw new AppError(`${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일부터 지원을 받아요.`, 400);
    }

    // ⚠️ 정원으로 지원을 막지 않는다(2026-09-27) — 정원은 '선정 인원'이다. 지원은 마감일까지 무제한이고,
    //    정원은 수락할 때 지킨다(`PATCH /:id/applications/:appId`, lib/inviteCode.ts countSelected).

    // 지원서 본문 — 수정(PUT /:id/my-application)과 같은 규칙(1:1 초대의 '간편 지원'은 2026-11-19 에 없앴다 — 지원서는 늘 이 길이다)
    const input = parseApplicationBody(req.body, exhibitionData);
    if (termsAgreed !== true || termsVersion !== ARTIST_APPLY_TERMS_VERSION) {
      throw new AppError('작가 지원 약관에 동의해야 지원할 수 있습니다.', 400);
    }

    // 같은 사람이 동시에 두 번 보내면 위의 중복 확인을 둘 다 통과한다 — DB 의 (userId, exhibitionId) unique 가 판정하고
    // P2002 를 같은 문구로 번역한다(규칙 46: '확인하고 만들지' 말 것).
    let application;
    try {
      // 모집 마감과 동시에 오면 — 공모 행을 FOR SHARE 로 잡고 '아직 받는가'를 다시 본다(lib/applicationWindow.ts).
      // 마감이 먼저 잡았으면 그 마감이 끝나기를 기다렸다가 '마감됨'을 본다 — 마감된 공모에 검토 대기가 새로 생기지 않는다(규칙 90)
      application = await prisma.$transaction(async (tx) => {
        if (!(await lockOpenExhibition(tx, exhibitionId))) throw new AppError('모집이 마감된 공모입니다.', 400);
        return tx.application.create({
          data: {
            userId: req.user!.id,
            exhibitionId,
            ...input,
            termsAgreedAt: new Date(),
            termsVersion: ARTIST_APPLY_TERMS_VERSION,
            termsTextHash: ARTIST_APPLY_TERMS_HASH,
          }
        });
      });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new AppError('이미 지원한 공모입니다.', 400);
      throw e;
    }

    // 새 지원자 → 운영 갤러리 오너들에게 알림 (아트링크 주최면 위임 갤러리 전부)
    try {
      const target = await prisma.exhibition.findUnique({
        where: { id: exhibitionId },
        include: { ...OPERATOR_INCLUDE, gallery: { select: { ownerId: true, name: true } } },
      });
      // ⚠️ `operatorUserIds` 가 아니라 이걸 쓸 것 — 갤러리를 안 낀 아트링크 주최 공모는 운영자 목록이
      //    비어서, 새 지원자가 들어와도 **아무에게도 알림이 안 갔다**. 그럴 땐 Admin 에게 보낸다.
      const receivers = await exhibitionNotifyTargets(target as any);
      if (receivers.length) {
        await prisma.notification.createMany({
          data: receivers.map((uid) => ({
            userId: uid,
            type: 'NEW_APPLICANT',
            // 공모 제목을 앞에 둔다(2026-11-21) — 예전엔 '"○○" 갤러리의 공모에 …' 라 공모가 여럿인 갤러리는 알림만으로 어느 공모인지 몰랐다.
            // 링크도 공개 공고가 아니라 그 공모 화면의 [지원자] 탭(예전엔 공고 상세라 지원자를 보려면 한 번 더 옮겨야 했다)
            message: `"${exhibitionData.title}"에 ${req.user!.name}님이 지원했어요.`,
            linkUrl: operationLink(exhibitionId, 'applicants'),
          })),
        });
      }
    } catch { /* best-effort */ }


    res.status(201).json(application);
  } catch (error) { next(error); }
});

/**
 * 지원서 고치기 · 지원 취소 — 작가 본인(2026-11-21 사용자 요청, 규칙 90).
 * **검토 대기 · 모집이 열려 있을 때만**(접수 마감일 전 · 모집 마감 전 · 전시 종료 전) — 규칙은 `lib/applicationWindow.ts` 한 곳.
 *  - 고치기: 지원서 본문만 바꾸고 `editedAt` 을 남긴다(갤러리 지원자 목록의 '11.22 수정'). 약관은 다시 받지 않는다(처음 동의 그대로) · 알림 없음.
 *  - 취소: 지원을 지운다 — 접수 마감 전이면 다시 지원할 수 있다. 운영자에게 알린다(`APPLICATION_CANCELED`, 새 지원자 알림과 같은 대상).
 * ⚠️ 상태를 조건으로 바꾸고 지운다 — 그 사이 갤러리가 결정했으면(수락·거절) 409. 모집 마감과 겹치면 `lockOpenExhibition` 이 판정한다.
 */
async function loadMyApplication(userId: number, rawId: string) {
  const exhibitionId = parseInt(rawId);
  if (!Number.isFinite(exhibitionId)) throw new AppError('공모를 찾을 수 없습니다.', 404);
  const [exhibition, application] = await Promise.all([
    prisma.exhibition.findUnique({ where: { id: exhibitionId } }),
    prisma.application.findUnique({ where: { userId_exhibitionId: { userId, exhibitionId } } }),
  ]);
  if (!exhibition) throw new AppError('공모를 찾을 수 없습니다.', 404);
  if (!application) throw new AppError('지원 내역을 찾을 수 없습니다.', 404);
  const block = applicationChangeBlock(application, exhibition);
  if (block) throw new AppError(block, 400);
  return { exhibitionId, exhibition, application };
}

router.put('/:id/my-application', authenticate, authorize('ARTIST'), async (req, res, next) => {
  try {
    const { exhibitionId, exhibition, application } = await loadMyApplication(req.user!.id, req.params.id as string);
    const input = parseApplicationBody(req.body, exhibition);
    const updated = await prisma.$transaction(async (tx) => {
      if (!(await lockOpenExhibition(tx, exhibitionId))) throw new AppError(CLOSED_MESSAGE, 400);
      const r = await tx.application.updateMany({
        where: { id: application.id, status: { in: [...PENDING_STATUSES] } },
        data: { ...input, editedAt: new Date() },
      });
      if (r.count !== 1) throw new AppError(DECIDED_MESSAGE, 409);
      return tx.application.findUniqueOrThrow({ where: { id: application.id } });
    });
    res.json({
      ...updated,
      career: safeJson(updated.career, null),
      artworkImages: safeJson<string[]>(updated.artworkImages, []),
      customAnswers: safeJson(updated.customAnswers, []),
    });
  } catch (error) { next(error); }
});

router.delete('/:id/my-application', authenticate, authorize('ARTIST'), async (req, res, next) => {
  try {
    const { exhibitionId, exhibition, application } = await loadMyApplication(req.user!.id, req.params.id as string);
    await prisma.$transaction(async (tx) => {
      if (!(await lockOpenExhibition(tx, exhibitionId))) throw new AppError(CLOSED_MESSAGE, 400);
      const r = await tx.application.deleteMany({
        where: { id: application.id, userId: req.user!.id, status: { in: [...PENDING_STATUSES] } },
      });
      if (r.count !== 1) throw new AppError(DECIDED_MESSAGE, 409);
    });
    // 운영자에게 — 새 지원자 알림을 받은 사람들이 같은 공모의 지원자 탭에서 그 줄이 사라진 이유를 안다
    try {
      const target = await prisma.exhibition.findUnique({
        where: { id: exhibitionId },
        include: { ...OPERATOR_INCLUDE, gallery: { select: { ownerId: true, name: true } } },
      });
      const receivers = await exhibitionNotifyTargets(target as any);
      if (receivers.length) {
        await prisma.notification.createMany({
          data: receivers.map((uid) => ({
            userId: uid,
            type: 'APPLICATION_CANCELED',
            message: `"${exhibition.title}"에서 ${req.user!.name}님이 지원을 취소했어요.`,
            linkUrl: operationLink(exhibitionId, 'applicants'),
          })),
        });
      }
    } catch { /* best-effort — 취소는 끝났다 */ }
    res.json({ canceled: true });
  } catch (error) { next(error); }
});

// 공모 소개 수정 (운영 갤러리 또는 Admin)
// 서식 있는 글(2026-10-03) — 편집기가 보낸 HTML 을 허용 목록으로 걸러 저장한다. ⚠️ 그대로 넣지 말 것 — 화면이 HTML 로 그리므로 저장형 XSS 다
const descriptionSchema = z.object({ description: z.string().trim().min(1, '소개를 입력해주세요.').max(DESCRIPTION_MAX_TEXT * 4 + 10000, '공모 소개가 너무 깁니다.') });
router.patch('/:id/description', authenticate, validate(descriptionSchema), async (req, res, next) => {
  try {
    const exhibition = await assertCanManageExhibition(parseInt(req.params.id as string), req.user!);
    const description = richField(req.body.description, { label: '공모 소개', maxText: DESCRIPTION_MAX_TEXT, required: true, emptyMessage: '소개를 입력해주세요.' });

    const stamp = exhibitionStamp(exhibition, { description });
    const updated = await prisma.exhibition.update({
      where: { id: exhibition.id },
      data: { description: description!, ...stamp }
    });
    announceIfChanged(exhibition.id, stamp);
    res.json(updated);
  } catch (error) { next(error); }
});

/**
 * 공모 제목 고치기 (2026-10-26 사용자 요청) — **아트링크 주최 공모만, 관리자만**.
 * 아트링크가 주최자라 승인 절차가 없다(올릴 때도 바로 게시된다). 위임 갤러리는 운영만 맡았으므로 못 고친다.
 * 갤러리가 올린 공모의 제목은 지금처럼 갤러리의 수정 요청 → 관리자 승인으로 바뀐다(지원자가 그 제목을 보고 지원했다).
 * 공모 단톡방 이름도 같이 바꾼다(방 이름이 공모 제목이다 — lib/chat.ts ensureExhibitionChat).
 */
const titleSchema = z.object({ title: z.string().trim().min(1, '공모 제목을 입력해주세요.').max(100, '공모 제목은 100자까지 쓸 수 있어요.') });
router.patch('/:id/title', authenticate, authorize('ADMIN'), validate(titleSchema), async (req, res, next) => {
  try {
    const exhibition = await assertCanManageExhibition(parseInt(req.params.id as string), req.user!);
    if (exhibition.hostType !== 'ADMIN') {
      throw new AppError('갤러리가 올린 공모의 제목은 그 갤러리의 수정 요청으로 바꿔요.', 403);
    }
    const title = req.body.title as string;
    const stamp = exhibitionStamp(exhibition, { title });
    const updated = await prisma.exhibition.update({ where: { id: exhibition.id }, data: { title, ...stamp }, select: { id: true, title: true } });
    announceIfChanged(exhibition.id, stamp);
    await syncExhibitionChatTitle(exhibition.id, title);
    res.json(updated);
  } catch (error) { next(error); }
});

/**
 * 첨부파일 고치기 (2026-10-08) — 공모 소개와 **같은 권한**(운영 갤러리·위임 갤러리·Admin, `assertCanManageExhibition`).
 * 목록 전체를 보낸다(추가·빼기·순서가 한 번에). 승인 뒤에도 관리자 승인 없이 바로 바뀐다 — 모집 요강을 고쳐 다시 올리는 일이 흔하다.
 * ⚠️ 뺀 파일을 저장소에서 지우지 않는다(lib/exhibitionAttachments.ts 머리말).
 */
const attachmentsSchema = z.object({ attachments: z.array(z.unknown()).max(50) });
router.patch('/:id/attachments', authenticate, validate(attachmentsSchema), async (req, res, next) => {
  try {
    const exhibition = await assertCanManageExhibition(parseInt(req.params.id as string), req.user!);
    const attachments = parseAttachments(req.body.attachments);
    const next = attachments.length ? (attachments as unknown as Prisma.InputJsonValue) : Prisma.DbNull;
    const stamp = exhibitionStamp(exhibition, { attachments: next });
    await prisma.exhibition.update({ where: { id: exhibition.id }, data: { attachments: next, ...stamp } });
    announceIfChanged(exhibition.id, stamp);
    res.json({ attachments });
  } catch (error) { next(error); }
});

/**
 * 모집 인원(선정 인원) 바꾸기 (2026-10-03 사용자 결정 — 예전엔 '수정 요청을 보내 주세요' 라고 했지만 요청할 화면이 없었다).
 *  - 갤러리 주최 공모: 그 갤러리(운영자) · 아트링크 주최 공모: **관리자만**(위임 갤러리는 못 바꾼다 — 정원은 주최자가 정한다)
 *  - 전시가 끝났거나 정산이 끝난 공모는 못 바꾼다
 *  - 이미 수락한 인원보다 적게는 못 줄인다. 수락과 동시에 줄이는 경합은 수락과 같은 잠금(`withSeatLock`) 안에서 센다
 */
const capacitySchema = z.object({
  // 0명·00명으로 바꾸면 숫자는 안 보내도 된다(한도 9·99 를 서버가 채운다 — lib/capacity.ts)
  capacity: z.number().int().min(1, '모집 인원은 1명 이상이어야 해요.').max(CAPACITY_MAX, `모집 인원은 ${CAPACITY_MAX}명까지 정할 수 있어요.`).optional(),
  capacityMask: z.enum(['ONE', 'TWO'], { message: '모집 인원 표시가 올바르지 않습니다.' }).optional().nullable(),
});
router.patch('/:id/capacity', authenticate, authorize('GALLERY', 'ADMIN'), validate(capacitySchema), async (req, res, next) => {
  try {
    const exhibitionId = parseInt(req.params.id as string);
    const exhibition = await assertCanManageExhibition(exhibitionId, req.user!);
    if (exhibition.hostType === 'ADMIN' && req.user!.role !== 'ADMIN') {
      throw new AppError('아트링크 주최 공모의 모집 인원은 아트링크가 정해요. 바꿔야 하면 1:1 문의로 알려 주세요.', 403);
    }
    if (exhibition.ended || exhibition.settledAt) throw new AppError('전시가 끝난 공모는 모집 인원을 바꿀 수 없어요.', 400);
    const next = resolveCapacity(req.body.capacity, req.body.capacityMask);
    const stamp = exhibitionStamp(exhibition, next);
    const updated = await withSeatLock(prisma, exhibitionId, async (tx) => {
      const selected = await countSelected(tx, exhibitionId);
      if (next.capacity < selected) {
        throw new AppError(next.capacityMask
          ? `이미 ${selected}명을 수락해서 '${next.capacityMask === 'ONE' ? '0명' : '00명'}'(최대 ${next.capacity}명)으로 바꿀 수 없어요.`
          : `이미 ${selected}명을 수락해서 그보다 적게 줄일 수 없어요.`, 400);
      }
      const row = await tx.exhibition.update({ where: { id: exhibitionId }, data: { ...next, ...stamp }, select: { id: true, capacity: true, capacityMask: true } });
      // 선정 기간에 수락한 수만큼으로 줄이면 정원이 다 찬다 — 선정이 끝난다(closeOutIfFull, 화면이 저장 전에 확인창으로 말한다)
      const closedOut = await closeOutIfFull(tx, { ...exhibition, capacity: next.capacity });
      return { ...row, closedOut };
    });
    announceIfChanged(exhibitionId, stamp);
    res.json(updated);
  } catch (error) { next(error); }
});

/**
 * 선정 마감일 바꾸기 (2026-11-21 사용자 결정 — "고칠 수 있게") — **그날이 지나기 전까지만**.
 * 권한은 모집 인원과 같다: 갤러리 주최 공모는 그 갤러리(운영자) · 아트링크 주최 공모는 **관리자만**(날짜는 주최자가 정한다).
 * 지나면 남은 검토 대기는 이미 미선정이 됐거나 곧 되므로(lib/selectionDeadline.ts) 바꿔서 되살리지 않는다.
 * 새 날짜도 오늘 이후 · 접수 마감 < 새 날짜 < 출품 자료 마감. 날짜가 없는 옛 공고는 이 길로 새로 정하지 않는다(그대로 둔다, 사용자 결정).
 */
router.patch('/:id/selection-deadline', authenticate, authorize('GALLERY', 'ADMIN'), async (req, res, next) => {
  try {
    const exhibition = await assertCanManageExhibition(parseInt(req.params.id as string), req.user!);
    if (exhibition.hostType === 'ADMIN' && req.user!.role !== 'ADMIN') {
      throw new AppError('아트링크 주최 공모의 선정 마감일은 아트링크가 정해요. 바꿔야 하면 1:1 문의로 알려 주세요.', 403);
    }
    if (!exhibition.selectionDeadline) throw new AppError('선정 마감일이 없는 공모예요.', 400);
    if (exhibition.ended || exhibition.settledAt) throw new AppError('전시가 끝난 공모는 선정 마감일을 바꿀 수 없어요.', 400);
    if (isDeadlinePassedKst(exhibition.selectionDeadline)) throw new AppError('선정 마감일이 지나 바꿀 수 없어요.', 400);
    const next = parseSelectionDeadline(req.body?.selectionDeadline);
    if (isDeadlinePassedKst(next)) throw new AppError('선정 마감일은 오늘 이후로 정해 주세요.', 400);
    assertSelectionOrder(next, exhibition.deadline, exhibition.submissionDeadline);
    const stamp = exhibitionStamp(exhibition, { selectionDeadline: next });
    const updated = await prisma.exhibition.update({
      where: { id: exhibition.id },
      data: { selectionDeadline: next, ...stamp },
      select: { id: true, selectionDeadline: true },
    });
    announceIfChanged(exhibition.id, stamp);
    res.json(updated);
  } catch (error) { next(error); }
});

/**
 * 지역 바꾸기 (2026-10-08 사용자 요청 — 올린 뒤에 지역을 고칠 길이 없었다).
 * 권한은 모집 인원과 같다: 갤러리 주최 공모는 그 갤러리(운영자) · 아트링크 주최 공모는 **관리자만**(위임 갤러리는 못 바꾼다 — 주최자가 정한다).
 * 지원·선정과 얽히지 않는 값이라 승인 없이, 전시가 끝난 뒤에도 바꿀 수 있다(목록 필터에만 쓰인다).
 */
const regionSchema = z.object({ region: z.enum(REGIONS, { message: '지역을 선택해주세요.' }) });
router.patch('/:id/region', authenticate, authorize('GALLERY', 'ADMIN'), validate(regionSchema), async (req, res, next) => {
  try {
    const exhibition = await assertCanManageExhibition(parseInt(req.params.id as string), req.user!);
    if (exhibition.hostType === 'ADMIN' && req.user!.role !== 'ADMIN') {
      throw new AppError('아트링크 주최 공모의 지역은 아트링크가 정해요. 바꿔야 하면 1:1 문의로 알려 주세요.', 403);
    }
    const stamp = exhibitionStamp(exhibition, { region: req.body.region });
    const updated = await prisma.exhibition.update({
      where: { id: exhibition.id },
      data: { region: req.body.region, ...stamp },
      select: { id: true, region: true },
    });
    announceIfChanged(exhibition.id, stamp);
    res.json(updated);
  } catch (error) { next(error); }
});

// 커스텀 필드 수정 (운영 갤러리 또는 Admin)
router.patch('/:id/custom-fields', authenticate, async (req, res, next) => {
  try {
    const exhibition = await assertCanManageExhibition(parseInt(req.params.id as string), req.user!);

    const { customFields } = req.body;
    // 검증: 배열이거나 null
    if (customFields !== null && customFields !== undefined) {
      const parsed = z.array(customFieldSchema).safeParse(customFields);
      if (!parsed.success) throw new AppError('잘못된 커스텀 필드 형식입니다.', 400);
    }

    const updated = await prisma.exhibition.update({
      where: { id: exhibition.id },
      data: { customFields: customFields ? JSON.stringify(customFields) : null }
    });
    res.json({ ...updated, customFields: parseCustomFields(updated.customFields) });
  } catch (error) { next(error); }
});

/**
 * 갤러리가 이 공모를 직접 지울 수 있는가 — 화면이 [공모 삭제]를 누를 때 먼저 묻는다(직접 삭제 창 / 삭제 요청 창).
 * 규칙은 `lib/deletion.ts` 한 곳(서버 DELETE 와 같은 판정). 관리자는 늘 지울 수 있어 `blocked: null`.
 */
router.get('/:id/delete-check', authenticate, async (req, res, next) => {
  try {
    const id = parseInt(req.params.id as string);
    const exhibition = Number.isFinite(id)
      ? await prisma.exhibition.findUnique({ where: { id }, select: { id: true, hostType: true, gallery: { select: { ownerId: true } } } })
      : null;
    const isAdmin = req.user!.role === 'ADMIN';
    const isOwner = !!exhibition && exhibition.hostType !== 'ADMIN' && exhibition.gallery?.ownerId === req.user!.id;
    if (!exhibition || (!isAdmin && !isOwner)) throw new AppError('공모를 찾을 수 없습니다.', 404);
    res.json({ blocked: isAdmin ? null : exhibitionBlockReason(await exhibitionDeleteFacts(exhibition.id)) });
  } catch (error) { next(error); }
});

// 공모 삭제 (Gallery 오너 또는 Admin)
router.delete('/:id', authenticate, async (req, res, next) => {
  try {
    const exhibition = await prisma.exhibition.findUnique({
      where: { id: parseInt(req.params.id as string) },
      include: { gallery: { select: { ownerId: true } } }
    });
    if (!exhibition) throw new AppError('공모를 찾을 수 없습니다.', 404);

    // 소유권 확인: Gallery 오너 또는 Admin만 삭제 가능.
    // 아트링크 주최 공모는 운영을 위임받았을 뿐이므로 갤러리가 지울 수 없다 — 주최자(Admin)만 삭제한다.
    const isAdmin = req.user!.role === 'ADMIN';
    const isOwner = exhibition.hostType !== 'ADMIN' && exhibition.gallery?.ownerId === req.user!.id;
    if (!isOwner && !isAdmin) {
      throw new AppError(
        exhibition.hostType === 'ADMIN'
          ? '아트링크 주최 공모는 운영 갤러리가 삭제할 수 없습니다. 관리자에게 문의해주세요.'
          : '권한이 없습니다.',
        403
      );
    }

    // 수락한 작가가 있거나 판매·정산 기록이 있으면 갤러리는 직접 지울 수 없다 — 관리자에게 **삭제 요청**을 보낸다(lib/deletion.ts).
    // cascade 가 지원·출품 자료·판매·정산 확인 기록을 통째로 지우는데, 그건 작가가 이미 일을 시작했거나 금전 합의가 걸린 기록이다.
    // (예전엔 정산 완료만 막아서, 수락 작가가 자료를 내고 있는 공모도 말없이 지워졌다 — 2026-10-03 점검 P2-16)
    // Admin 은 예외 — 잘못 만들어진 데이터를 치울 통로는 남겨둔다.
    if (!isAdmin) {
      const blocked = exhibitionBlockReason(await exhibitionDeleteFacts(exhibition.id));
      if (blocked) throw new AppError(`${blocked} 관리자에게 삭제 요청을 보내 주세요.`, 400);
    }

    // cascade 삭제 + 진행 중이던 작가에게 알림 + 사진 파일 정리
    await deleteExhibitionWithNotice(exhibition.id);
    res.json({ message: '공모가 삭제되었습니다.' });
  } catch (error) { next(error); }
});

// 공모 지원자 목록 조회 (운영 갤러리 전용)
router.get('/:id/applications', authenticate, authorize('GALLERY', 'ADMIN'), async (req, res, next) => {
  try {
    const exhibitionId = parseInt(req.params.id as string);
    const exhibition = await assertCanManageExhibition(exhibitionId, req.user!);
    // 선정 마감일이 지났으면 남은 검토 대기를 먼저 미선정으로(알림 없음) — 훑기를 기다리지 않고 보는 그대로가 맞게
    await closeOutExpiredSelections({ exhibitionIds: [exhibitionId] });

    const applications = await prisma.application.findMany({
      where: { exhibitionId },
      include: {
        user: {
          select: {
            // handle — 지원서 PDF 의 홈페이지 링크(2026-11-24, 규칙 92)
            id: true, name: true, nickname: true, email: true, phone: true, avatar: true, handle: true,
            portfolio: {
              include: { images: { orderBy: { order: 'asc' }, take: 10 } }
            }
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    // 갤러리 단위 지원 횟수/순번/첫지원 여부 계산
    const stats = await galleryApplicationStats(exhibition.galleryId, applications.map(a => a.userId));


    // 지원서 고정 양식 필드 파싱 + 갤러리 지원 통계 부착
    // 연락처(이메일/전화)는 지원 시점부터 갤러리 오너에게 노출 (지원 동의 문구에서 고지). 상태 무관.
    const parsed = applications.map((app: any) => {
      return {
        ...app,
        career: safeJson(app.career, null),
        artworkImages: safeJson<string[]>(app.artworkImages, []),
        customAnswers: safeJson(app.customAnswers, []),
        ...(stats.get(app.id) ?? { galleryApplicationCount: 1, galleryApplicationOrder: 1, isFirstApplication: true }),
      };
    });

    res.json(parsed);
  } catch (error) { next(error); }
});

// 지원 상태 변경 (운영 갤러리 전용)
router.patch('/:id/applications/:appId', authenticate, authorize('GALLERY', 'ADMIN'), async (req, res, next) => {
  try {
    const exhibitionId = parseInt(req.params.id as string);
    const appId = parseInt(req.params.appId as string);

    const exhibition = await assertCanManageExhibition(exhibitionId, req.user!);

    const { status } = req.body;
    const validStatuses = ['SUBMITTED', 'ACCEPTED', 'REJECTED']; // 검토중(REVIEWED) 폐지
    if (!validStatuses.includes(status)) {
      throw new AppError('유효하지 않은 상태입니다.', 400);
    }

    const application = await prisma.application.findUnique({ where: { id: appId } });
    if (!application || application.exhibitionId !== exhibitionId) {
      throw new AppError('지원 내역을 찾을 수 없습니다.', 404);
    }

    // 동일 상태 재적용은 변경 없음 → 알림 중복 발송 방지 (일괄 상태변경에서 특히 중요)
    if (application.status === status) {
      return res.json(application);
    }

    /*
      전이 규칙(2026-11-21 사용자 결정, 규칙 90): **수락만 한다 — 검토 대기에서 수락으로**. 결과가 난 지원(수락·미선정)은 바꾸지 않는다.
      거절은 따로 하지 않는다 — 수락하지 않은 지원자는 선정이 끝날 때(선정 마감일 · [선정 마치기] · 전시 확정·종료) 알림 없이 미선정.
      (레거시 REVIEWED 는 검토 대기로 간주)
      예외: Admin 개발자 도구(allowAcceptedRevert) ON이면 전체 갤러리가 수락→거절 되돌리기 가능.
    */
    const current = application.status === 'REVIEWED' ? 'SUBMITTED' : application.status;
    let acceptedRevert = false;
    if (current !== status) {
      if (current === 'ACCEPTED') {
        const revertAllowed = status === 'REJECTED' && (await getSettingBool(ALLOW_ACCEPTED_REVERT));
        if (!revertAllowed) {
          throw new AppError('수락한 지원은 상태를 변경할 수 없습니다.', 400);
        }
        // 정산 완료 후에는 판매/정산 기록이 확정된 상태라 되돌리기 불가
        if (exhibition.settledAt) {
          throw new AppError('정산이 완료된 공모는 수락을 되돌릴 수 없습니다.', 400);
        }
        acceptedRevert = true;
      }
      // 미선정(선정이 끝나 바뀐 것 · 옛 화면에서 거절한 것)은 되돌리지 않는다 — 선정이 끝난 뒤에 뒤집히면 결과를 믿을 수 없다
      if (current === 'REJECTED') throw new AppError(application.closedOutAt ? SELECTION_FINISHED : ALREADY_DECIDED, 400);
    }
    if (status === 'REJECTED' && !acceptedRevert) throw new AppError(NO_REJECT, 400);
    /*
      **수락은 접수가 끝난 뒤 ~ 선정 마감일까지**(2026-11-21 사용자 결정, 규칙 90) — 접수 중엔 작가가 지원서를 고치거나 취소할 수 있어서,
      그 사이에 결정하면 결정한 뒤에 지원서가 바뀐다. 접수가 끝났다 = 모집 마감을 눌렀거나 접수 마감일이 지났다(마감을 안 눌렀다고
      아무도 못 뽑으면 안 된다). 관리자도 같다(순서의 문제지 권한의 문제가 아니다).
      개발자 도구의 '수락 되돌리기'(acceptedRevert)만 예외 — 초대 코드로 접수 중에 들어온 수락을 되돌릴 수 있게.
    */
    if (!acceptedRevert && !selectionStarted(exhibition)) throw new AppError(DECIDE_AFTER_CLOSE, 400);
    // 선정 마감일이 지났으면 끝 — 남은 검토 대기는 미선정이 됐거나 곧 된다(lib/selectionDeadline.ts). 훑기가 늦어도 여기서 막힌다
    if (!acceptedRevert && selectionDeadlinePassed(exhibition)) throw new AppError(SELECTION_OVER, 400);
    // 전시가 끝난 뒤에는 선정을 바꾸지 않는다(2026-10-03 사용자 결정) — 정산 중에 거절 → 수락이 되면 정산 대상이 늘어
    // 모두 확인한 정산을 완료할 수 없게 되고, 수락 → 거절은 판매 기록이 남은 작가를 빼 버린다.
    // 관리자는 예외, 개발자 도구의 '수락 되돌리기'(위 acceptedRevert)는 그대로 둔다.
    if (exhibition.ended && req.user!.role !== 'ADMIN' && !acceptedRevert) {
      throw new AppError('전시가 종료된 공모는 지원 상태를 바꿀 수 없어요.', 400);
    }

    /*
      **읽은 상태 그대로일 때만** 바꾼다(2026-11-20 신뢰성 점검 — TESTCASES S2·S6). 위에서 읽은 뒤 다른 운영자나 모집 마감의
      '남은 검토 대기를 미선정으로'가 먼저 바꿨으면, 예전엔 그 위에 또 써서 작가에게 같은 결과 알림이 두 통 가거나
      먼저 난 결정을 말없이 뒤집었다. 같은 결정이 이미 났으면 UNCHANGED(같은 답, 알림 없음), 다른 결정이면 409.
    */
    const UNCHANGED = Symbol('unchanged');
    const changeIfUnchanged = async (db: Pick<typeof prisma, 'application'>, data: { status: string; rejectionAckedAt?: null; closedOutAt?: null }) => {
      const res = await db.application.updateMany({ where: { id: appId, status: application.status }, data });
      if (res.count === 1) return db.application.findUniqueOrThrow({ where: { id: appId } });
      const now = await db.application.findUnique({ where: { id: appId }, select: { status: true } });
      if (now?.status === status) return UNCHANGED;
      throw new AppError('방금 다른 곳에서 이 지원의 상태가 바뀌었어요. 새로고침해 주세요.', 409);
    };
    let updated;
    /** 이 수락으로 정원이 다 차 미선정이 된 검토 대기 수(closeOutIfFull) — 화면이 알림 글에 쓴다 */
    let closedOut = 0;
    if (acceptedRevert) {
      // 수락→거절 되돌리기: 해당 작가의 운영페이지 제출물·판매기록·정산 데이터를 함께 삭제해
      // 정원/제출현황/정산이 수락 이전으로 정상화되도록 한다. (지원 이력 자체는 거절 상태로 유지 → 정원 슬롯은 자동 복구)
      const sub = await prisma.exhibitionSubmission.findUnique({
        where: { exhibitionId_userId: { exhibitionId, userId: application.userId } },
      });
      [updated] = await prisma.$transaction([
        prisma.application.update({ where: { id: appId }, data: { status } }),
        prisma.exhibitionSubmission.deleteMany({ where: { exhibitionId, userId: application.userId } }),
        prisma.artworkSale.deleteMany({ where: { exhibitionId, artistUserId: application.userId } }),
        prisma.artistSettlement.deleteMany({ where: { exhibitionId, artistUserId: application.userId } }),
        prisma.settlementApproval.deleteMany({ where: { exhibitionId, artistUserId: application.userId } }),
      ]);
      if (sub?.artworkList) {
        try {
          const list = JSON.parse(sub.artworkList) as { image?: string }[];
          void deleteUploadedFiles(list.map((a) => a.image)); // orphan 방지
        } catch { /* 파일 정리는 best-effort */ }
      }
    } else if (status === 'ACCEPTED') {
      // 정원 = 선정 인원(2026-09-27). 지원은 무제한이라 **여기서** 막아야 한다 — 세고 나서 바꾸는 사이에 다른 수락이
      // 끼어들지 않게 한 트랜잭션에서(일괄 수락은 화면이 한 건씩 보내므로 동시에 여러 개가 들어온다)
      updated = await withSeatLock(prisma, exhibitionId, async (tx) => {
        if (await countSelected(tx, exhibitionId, appId) >= exhibition.capacity) {
          // 모집 인원은 갤러리가 직접 늘린다(2026-10-03 사용자 결정) — 아트링크 주최 공모는 관리자만 바꿀 수 있다
          const how = exhibition.hostType === 'ADMIN' && req.user!.role !== 'ADMIN'
            ? '더 뽑으려면 아트링크에 모집 인원 변경을 요청해 주세요.'
            : '더 뽑으려면 [모집 인원 변경]으로 늘려 주세요.';
          throw new AppError(`${seatsFullMessage(exhibition.capacity, exhibition.capacityMask)} ${how}`, 400);
        }
        const r = await changeIfUnchanged(tx, { status, rejectionAckedAt: null, closedOutAt: null });
        // 정원을 다 뽑으면 선정이 끝난다(2026-11-21 사용자 결정) — 남은 검토 대기는 같은 트랜잭션에서 미선정(알림 없음).
        // 화면은 마지막 자리를 수락할 때 확인창에서 미리 말한다. 동시에 들어온 일괄 수락은 자리 잠금이 줄 세운다(늦은 쪽은 정원 400)
        if (r !== UNCHANGED) closedOut = await closeOutIfFull(tx, exhibition);
        return r;
      });
    } else {
      // 상태가 더 이상 거절이 아니면 거절확인 플래그 해제
      updated = await changeIfUnchanged(prisma, { status, ...(status !== 'REJECTED' ? { rejectionAckedAt: null, closedOutAt: null } : {}) });
    }
    // 그 사이 같은 결정이 먼저 났다(다른 탭·다른 운영자·모집 마감의 미선정 처리) — 같은 답만 주고 또 알리지 않는다
    if (updated === UNCHANGED) {
      return res.json(await prisma.application.findUnique({ where: { id: appId } }));
    }

    // 지원 상태 변경 → Artist에게 알림 (2026-10-03 문구 — 작가 화면의 말 '선정·미선정' 과 같게, `lib/flowLabels.ts`)
    //  - 선정: 출품 자료가 있는 공모면 그 다음 할 일까지 / 공모만 진행이면 선정으로 끝난다(옛 문구 '운영 페이지에서 전시정보 입력' 은 없는 단계였다)
    //  - 미선정: '지원 결과가 나왔어요' 까지만(사용자 지정) — 결과는 [내 전시] 카드가 말한다
    const accepted = status === 'ACCEPTED';
    const message = accepted
      ? (exhibition.recruitOnly
        ? `"${exhibition.title}"에 선정되었어요.`
        : `"${exhibition.title}"에 선정되었어요. [내 전시]에서 출품 자료를 제출해 주세요.`)
      : `"${exhibition.title}" 지원 결과가 나왔어요.`;
    try {
      await prisma.notification.create({
        data: {
          userId: application.userId,
          type: 'APPLICATION_STATUS',
          message,
          // 마이페이지 [내 전시]의 그 카드로 — 선정이면 공지·출품 자료·정산을, 미선정이면 결과와 [확인]을 거기서 본다
          linkUrl: artistExhibitionLink(exhibitionId),
        },
      });
    } catch { /* best-effort */ }

    // 수락된 작가를 공모 단톡에 넣는다 (방이 없으면 만든다). 실패해도 수락은 성공이어야 한다
    if (accepted) {
      try { await ensureExhibitionChat(exhibitionId); } catch { /* best-effort */ }
    }

    res.json({ ...updated, closedOut });
  } catch (error) { next(error); }
});

// 홍보 사진 등록 (Gallery 전용, 전시 종료 후)
router.post('/:id/promo-photos', authenticate, authorize('GALLERY', 'ADMIN'), async (req, res, next) => {
  try {
    const exhibition = await assertCanManageExhibition(parseInt(req.params.id as string), req.user!);

    const { url, caption } = req.body;
    const safeUrl = ownFileUrl(url);
    if (!safeUrl) throw new AppError('유효한 이미지 URL이 아닙니다.', 400);
    if (caption != null && (typeof caption !== 'string' || caption.length > 300)) throw new AppError('사진 설명은 300자까지 쓸 수 있어요.', 400);
    const photo = await prisma.promoPhoto.create({
      data: { url: safeUrl, caption, exhibitionId: exhibition.id }
    });
    await markPhotosChanged(exhibition.id);
    res.status(201).json(photo);
  } catch (error) { next(error); }
});

// 홍보 사진 삭제 (해당 공모 소유자만, 사진이 그 공모 소속인지 확인)
router.delete('/:id/promo-photos/:photoId', authenticate, authorize('GALLERY', 'ADMIN'), async (req, res, next) => {
  try {
    const exhibitionId = parseInt(req.params.id as string);
    const photoId = parseInt(req.params.photoId as string);
    await assertCanManageExhibition(exhibitionId, req.user!);
    const photo = await prisma.promoPhoto.findFirst({ where: { id: photoId, exhibitionId } });
    if (!photo) throw new AppError('사진을 찾을 수 없습니다.', 404);
    await prisma.promoPhoto.delete({ where: { id: photoId } });
    await markPhotosChanged(exhibitionId);
    void deleteUploadedFile(photo.url); // orphan 방지
    res.json({ message: '삭제되었습니다.' });
  } catch (error) { next(error); }
});

// ========== 공모 사진 관리 (다중, 오너/Admin) ==========
const MAX_EXHIBITION_IMAGES = 20;

// 운영 갤러리(또는 Admin) 권한 확인 후 exhibition 반환
async function assertExhibitionOwner(exhibitionId: number, user: { id: number; role: string }) {
  const exhibition = await prisma.exhibition.findUnique({
    where: { id: exhibitionId },
    include: OPERATOR_INCLUDE,
  });
  if (!exhibition) throw new AppError('공모를 찾을 수 없습니다.', 404);
  if (user.role !== 'ADMIN' && !canOperateExhibition(exhibition, user.id)) {
    throw new AppError('권한이 없습니다.', 403);
  }
  return exhibition;
}

// 첫 사진(order 최소)을 대표 imageUrl로 동기화 (목록 썸네일 호환). 사진이 실제로 바뀌었으면(`changed`) '내용이 바뀐 날'도 적는다(규칙 101)
async function syncExhibitionImageUrl(exhibitionId: number, changed = true) {
  const first = await prisma.exhibitionImage.findFirst({
    where: { exhibitionId },
    orderBy: { order: 'asc' },
  });
  await prisma.exhibition.update({
    where: { id: exhibitionId },
    data: { imageUrl: first ? first.url : null, ...contentChangedNow(changed) },
  });
  if (changed) exhibitionChanged(exhibitionId);
}

// 사진 추가
router.post('/:id/images', authenticate, async (req, res, next) => {
  try {
    const exhibitionId = parseInt(req.params.id as string);
    const exhibition = await assertExhibitionOwner(exhibitionId, req.user!);
    const url = ownFileUrl(req.body?.url);
    if (!url) throw new AppError('유효한 이미지 URL이 아닙니다.', 400);
    let count = await prisma.exhibitionImage.count({ where: { exhibitionId } });
    // 안전망: 기존 대표 imageUrl이 아직 행으로 승격되지 않았다면 먼저 order 0으로 보존
    // (상세 GET 백필을 거치지 않고 업로드해도 기존 사진이 유실되지 않도록)
    if (count === 0 && exhibition.imageUrl) {
      await prisma.exhibitionImage.create({ data: { url: exhibition.imageUrl, order: 0, exhibitionId } });
      count = 1;
    }
    if (count >= MAX_EXHIBITION_IMAGES) {
      throw new AppError(`사진은 최대 ${MAX_EXHIBITION_IMAGES}장까지 등록할 수 있습니다.`, 400);
    }
    await prisma.exhibitionImage.create({ data: { url, order: count, exhibitionId } });
    await syncExhibitionImageUrl(exhibitionId);
    const images = await prisma.exhibitionImage.findMany({ where: { exhibitionId }, orderBy: { order: 'asc' } });
    res.status(201).json(images);
  } catch (error) { next(error); }
});

// 사진 삭제 (최소 1장 유지)
router.delete('/:id/images/:imageId', authenticate, async (req, res, next) => {
  try {
    const exhibitionId = parseInt(req.params.id as string);
    await assertExhibitionOwner(exhibitionId, req.user!);
    const imageId = parseInt(req.params.imageId as string);
    const count = await prisma.exhibitionImage.count({ where: { exhibitionId } });
    if (count <= 1) throw new AppError('사진은 최소 한 장 이상 등록되어 있어야 합니다.', 400);
    const target = await prisma.exhibitionImage.findFirst({ where: { id: imageId, exhibitionId } });
    if (!target) throw new AppError('사진을 찾을 수 없습니다.', 404);
    await prisma.exhibitionImage.delete({ where: { id: imageId } });
    void deleteUploadedFile(target.url); // orphan 방지
    // order 재정렬 (0..n-1)
    const remaining = await prisma.exhibitionImage.findMany({ where: { exhibitionId }, orderBy: { order: 'asc' } });
    await Promise.all(remaining.map((img, i) => prisma.exhibitionImage.update({ where: { id: img.id }, data: { order: i } })));
    await syncExhibitionImageUrl(exhibitionId);
    const images = await prisma.exhibitionImage.findMany({ where: { exhibitionId }, orderBy: { order: 'asc' } });
    res.json(images);
  } catch (error) { next(error); }
});

// 사진 순서 변경 (드래그앤드롭) — orderedIds: 새 순서의 이미지 id 배열
router.patch('/:id/images/reorder', authenticate, async (req, res, next) => {
  try {
    const exhibitionId = parseInt(req.params.id as string);
    await assertExhibitionOwner(exhibitionId, req.user!);
    const orderedIds = req.body?.orderedIds;
    if (!Array.isArray(orderedIds) || orderedIds.some((x) => !Number.isInteger(x))) {
      throw new AppError('orderedIds 배열이 필요합니다.', 400);
    }
    const existing = await prisma.exhibitionImage.findMany({ where: { exhibitionId }, select: { id: true }, orderBy: { order: 'asc' } });
    const existingIds = new Set(existing.map((e) => e.id));
    // orderedIds가 현재 이미지 집합과 정확히 일치해야 함
    if (orderedIds.length !== existing.length || orderedIds.some((id) => !existingIds.has(id))) {
      throw new AppError('이미지 목록이 일치하지 않습니다.', 400);
    }
    await Promise.all(orderedIds.map((id: number, i: number) =>
      prisma.exhibitionImage.update({ where: { id }, data: { order: i } })));
    await syncExhibitionImageUrl(exhibitionId, existing.some((e, i) => e.id !== orderedIds[i]));
    const images = await prisma.exhibitionImage.findMany({ where: { exhibitionId }, orderBy: { order: 'asc' } });
    res.json(images);
  } catch (error) { next(error); }
});

export default router;
