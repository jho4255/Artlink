import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma';
import { authenticate, authorize } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { deleteUploadedFile } from '../lib/storage';

// linkUrl 정규화: 절대 http(s) URL 또는 동일 출처 경로('/...')만 허용.
// 'www.example.com'처럼 스킴 없는 값은 https:// 를 붙여 보정, javascript:/data: 등은 거부.
function normalizeLinkUrl(u: string | null | undefined): string | null | undefined {
  if (u === undefined) return undefined; // 미전송 → 필드 자체 생략
  if (u === null) return null;
  const t = u.trim();
  if (!t) return null;
  if (t.startsWith('/')) return t; // 동일 출처 경로
  try {
    const p = new URL(t);
    if (p.protocol === 'http:' || p.protocol === 'https:') return t;
    throw new AppError('유효한 링크 URL이 필요합니다.', 400);
  } catch (e) {
    if (e instanceof AppError) throw e;
  }
  try {
    return new URL('https://' + t).toString();
  } catch {
    throw new AppError('유효한 링크 URL이 필요합니다.', 400);
  }
}

// 화이트리스트 스키마 (id/createdAt 등 임의 키 mass-assignment 차단)
const heroSchema = z.object({
  title: z.string().min(1, '제목을 입력해주세요.'),
  imageUrl: z.string().min(1, '이미지를 등록해주세요.'),
  // 모바일 전용 이미지(선택). 빈 문자열은 '지움'으로 받아 null 로 저장한다.
  mobileImageUrl: z.string().nullish(),
  description: z.string().nullish(),
  linkUrl: z.string().nullish(),
  order: z.number().int().optional(),
  // 사진 위 글자 색 — 'auto'(또는 빈 값)는 자동이라 null 로 저장한다
  textTone: z.enum(['auto', 'black', 'white']).nullish(),
});
const toneOf = (t: 'auto' | 'black' | 'white' | null | undefined) => (t === 'black' || t === 'white' ? t : null);

/**
 * 배너 순서(2026-12-10 — 관리자 [히어로 관리]의 ↑↓). `order` 가 같으면 **새로 만든 것이 앞**으로 못박는다.
 * ⚠️ 예전엔 `order` 하나로만 정렬해 같은 값끼리는 DB 가 읽은 순서였다 — 배너 하나를 고치기만 해도(행이 뒤로 옮겨 간다) 순서가 뒤바뀔 수 있었다.
 * 실서버 두 장(둘 다 order 0)이 보이던 순서가 '새로 만든 것 먼저'라 그대로 둔다. 한 번이라도 ↑↓ 하면 0,1,2… 로 다시 매겨져 같은 값이 없어진다.
 */
const SLIDE_ORDER = [{ order: 'asc' as const }, { createdAt: 'desc' as const }, { id: 'desc' as const }];
// 순서 바꾸기 — 지금 목록 **전체**를 받는다(시리즈 순서와 같은 방식, 규칙 94)
const orderSchema = z.object({ ids: z.array(z.number().int().positive()).max(200) });

const router = Router();

// 히어로 슬라이드 목록 조회 (공개) — 홈 배너와 관리자 목록이 같은 순서
router.get('/', async (_req, res, next) => {
  try {
    const slides = await prisma.heroSlide.findMany({ orderBy: SLIDE_ORDER });
    res.json(slides);
  } catch (error) { next(error); }
});

// 순서 바꾸기 (Admin 전용) — 지금 배너 목록과 같은 묶음이어야 한다. 다르면(그 사이 다른 관리자가 넣거나 지웠다) 409 — 말없이 일부만 바꾸지 않는다.
// 받은 순서대로 0,1,2… 로 다시 매긴다. ⚠️ `/:id` 라우트와 메서드가 달라 겹치지 않지만 위에 둔다
router.put('/order', authenticate, authorize('ADMIN'), async (req, res, next) => {
  try {
    const parsed = orderSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError('순서가 올바르지 않습니다.', 400);
    const ids = parsed.data.ids;
    const slides = await prisma.$transaction(async (tx) => {
      const cur = await tx.heroSlide.findMany({ select: { id: true } });
      const have = new Set(cur.map((x) => x.id));
      if (ids.length !== have.size || new Set(ids).size !== ids.length || !ids.every((id) => have.has(id))) {
        throw new AppError('배너 목록이 바뀌었어요. 새로고침한 뒤 다시 바꿔 주세요.', 409);
      }
      for (const [i, id] of ids.entries()) await tx.heroSlide.update({ where: { id }, data: { order: i } });
      return tx.heroSlide.findMany({ orderBy: SLIDE_ORDER });
    });
    res.json(slides);
  } catch (error) { next(error); }
});

// 히어로 슬라이드 생성 (Admin 전용)
router.post('/', authenticate, authorize('ADMIN'), async (req, res, next) => {
  try {
    const parsed = heroSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError(parsed.error.issues[0].message, 400);
    const { title, imageUrl, mobileImageUrl, description, linkUrl, order, textTone } = parsed.data;
    // 순서를 안 보내면 맨 끝(2026-12-10 — 관리자 화면은 순서 칸 대신 ↑↓ 로 옮긴다)
    const last = order === undefined ? await prisma.heroSlide.aggregate({ _max: { order: true } }) : null;
    const slide = await prisma.heroSlide.create({
      data: {
        title,
        imageUrl,
        mobileImageUrl: mobileImageUrl || null,
        description: description ?? null,
        linkUrl: normalizeLinkUrl(linkUrl) ?? null,
        order: order ?? (last?._max.order != null ? last._max.order + 1 : 0),
        textTone: toneOf(textTone),
      }
    });
    res.status(201).json(slide);
  } catch (error) { next(error); }
});

// 히어로 슬라이드 수정 (Admin 전용)
router.patch('/:id', authenticate, authorize('ADMIN'), async (req, res, next) => {
  try {
    const parsed = heroSchema.partial().safeParse(req.body);
    if (!parsed.success) throw new AppError(parsed.error.issues[0].message, 400);
    const { title, imageUrl, mobileImageUrl, description, linkUrl, order, textTone } = parsed.data;
    // 전달된 필드만 반영 (whitelist)
    const data: any = {};
    if (title !== undefined) data.title = title;
    if (imageUrl !== undefined) data.imageUrl = imageUrl;
    if (mobileImageUrl !== undefined) data.mobileImageUrl = mobileImageUrl || null;
    if (description !== undefined) data.description = description;
    if (linkUrl !== undefined) data.linkUrl = normalizeLinkUrl(linkUrl);
    if (order !== undefined) data.order = order;
    if (textTone !== undefined) data.textTone = toneOf(textTone);
    const slide = await prisma.heroSlide.update({
      where: { id: parseInt(req.params.id as string) },
      data
    });
    res.json(slide);
  } catch (error) { next(error); }
});

// 히어로 슬라이드 삭제 (Admin 전용)
router.delete('/:id', authenticate, authorize('ADMIN'), async (req, res, next) => {
  try {
    const id = parseInt(req.params.id as string);
    const slide = await prisma.heroSlide.findUnique({ where: { id }, select: { imageUrl: true, mobileImageUrl: true } });
    await prisma.heroSlide.delete({ where: { id } });
    if (slide) {
      void deleteUploadedFile(slide.imageUrl); // orphan 방지
      if (slide.mobileImageUrl) void deleteUploadedFile(slide.mobileImageUrl);
    }
    res.json({ message: '삭제되었습니다.' });
  } catch (error) { next(error); }
});

export default router;
