import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma';
import { authenticate, authorize, optionalAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validate } from '../middleware/validate';
import { maskGallery } from '../lib/sanitize';
import { notifyApprovalRequest } from '../lib/telegram';
import { bumpViewCount } from '../lib/viewCount';
import { safeFileUrl } from '../lib/safeUrl';
import { richField } from '../lib/richText';
import { startOfTodayKstAsUtc, endOfTodayKstAsUtc } from '../lib/kstDate';
import { deleteUploadedFile, deleteUploadedFiles } from '../lib/storage';

/** 전시 소개 — 보이는 글자 한도(lib/richText.ts richField). 공모 소개와 같은 값 */
const SHOW_DESCRIPTION_MAX_TEXT = 20000;
const cleanShowDescription = (raw: unknown): string => richField(raw, { label: '전시 소개', maxText: SHOW_DESCRIPTION_MAX_TEXT, required: true, emptyMessage: '전시 소개를 입력해주세요.' })!;

// 작가 엔트리: {name, userId?} 형태 or 하위호환 문자열
const artistEntrySchema = z.object({
  name: z.string().min(1),
  userId: z.number().int().positive().optional().nullable(),
});

const showCreateSchema = z.object({
  title: z.string().min(1, '전시 제목을 입력해주세요.'),
  // 서식 있는 글(2026-10-03, 갤러리 소개와 같은 편집기) — 보이는 글자 한도는 핸들러의 richField 가 본다
  description: z.string().min(1, '전시 소개를 입력해주세요.').max(SHOW_DESCRIPTION_MAX_TEXT * 4 + 10000, '전시 소개가 너무 깁니다.'),
  startDate: z.string().min(1, '시작일을 입력해주세요.'),
  endDate: z.string().min(1, '종료일을 입력해주세요.'),
  openingHours: z.string().min(1, '관람 시간을 입력해주세요.'),
  admissionFee: z.string().min(1, '입장료를 입력해주세요.'),
  location: z.string().min(1, '위치를 입력해주세요.'),
  region: z.string().min(1, '지역을 선택해주세요.'),
  artists: z.array(z.union([z.string(), artistEntrySchema])).optional().nullable(),
  posterImage: z.string().min(1, '포스터 이미지를 등록해주세요.'),
  galleryId: z.number().int().positive('갤러리를 선택해주세요.'),
  additionalImages: z.array(z.string()).max(10).optional().nullable(),
});

/**
 * 하위호환: 기존 ["name"] 형식을 [{name: "name"}]으로 변환
 * DB에 JSON string으로 저장된 artists 필드를 파싱
 */
function normalizeArtists(artistsJson: string | null): { name: string; userId: number | null }[] | null {
  if (!artistsJson) return null;
  try {
    const parsed = JSON.parse(artistsJson);
    if (!Array.isArray(parsed)) return null;
    return parsed.map((a: any) => {
      if (typeof a === 'string') return { name: a, userId: null };
      return { name: a.name, userId: a.userId || null };
    });
  } catch { return null; }
}

/**
 * 입력 배열(string | object 혼합)을 일관된 ArtistEntry[]로 정규화
 */
function normalizeArtistsInput(artists: any): { name: string; userId: number | null }[] | null {
  // 배열이 아닌 값(예: "홍길동" 문자열)이 오면 .map 호출 전 null 반환 (TypeError → 500 방지)
  if (!Array.isArray(artists) || artists.length === 0) return null;
  return artists.map((a: any) => {
    if (typeof a === 'string') return { name: a, userId: null };
    return { name: a.name, userId: a.userId || null };
  });
}

const router = Router();

// APPROVED 전시 목록 (region/status 필터)
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const { region } = req.query;
    // KST 달력 날짜 경계 (endDate가 UTC 자정=KST 09:00 저장이라 raw new Date() 비교 시
    // 마감일 당일 오전 9시에 진행중→종료로 오프바이원. startOf/endOfTodayKstAsUtc로 하루 단위 판정)
    const todayStart = startOfTodayKstAsUtc();
    const todayEnd = endOfTodayKstAsUtc();

    const where: any = { status: 'APPROVED' };
    if (region) where.region = region;

    // 키워드 검색: 참여작가(artists)는 JSON 문자열로 저장돼 DB `contains`로 검색하면
    // 'name','{','null' 같은 JSON 아티팩트가 모든 전시에 매칭된다. 따라서 DB에서는
    // q를 걸지 않고, 아래에서 제목/장소/파싱된 작가명 기준 app-level 필터링한다.
    const q = ((req.query.q as string) || '').trim();

    // status 필터: ongoing(진행중), upcoming(예정), ended(종료) — KST 달력 하루 기준
    if (req.query.showStatus === 'ongoing') {
      where.startDate = { lte: todayEnd };
      where.endDate = { gte: todayStart };
    } else if (req.query.showStatus === 'upcoming') {
      where.startDate = { gt: todayEnd };
    } else if (req.query.showStatus === 'ended') {
      where.endDate = { lt: todayStart };
    }

    let shows = await prisma.show.findMany({
      where,
      include: {
        gallery: { select: { id: true, name: true, mainImage: true, region: true } },
        images: { orderBy: { order: 'asc' }, take: 3 },
      },
      orderBy: { startDate: 'asc' },
    });

    // 키워드 검색 app-level 필터: 제목/장소/참여작가(파싱된 이름) 부분 일치
    if (q) {
      const needle = q.toLowerCase();
      shows = shows.filter((s) => {
        if (s.title.toLowerCase().includes(needle)) return true;
        if (s.location.toLowerCase().includes(needle)) return true;
        const artists = normalizeArtists(s.artists);
        return !!artists?.some((a) => a.name.toLowerCase().includes(needle));
      });
    }

    // 찜 여부
    if (req.user) {
      const favorites = await prisma.favorite.findMany({
        where: { userId: req.user.id, showId: { in: shows.map(s => s.id) } },
        select: { showId: true },
      });
      const favSet = new Set(favorites.map(f => f.showId));
      return res.json(shows.map(s => ({
        ...s,
        artists: normalizeArtists(s.artists),
        isFavorited: favSet.has(s.id),
      })));
    }

    res.json(shows.map(s => ({
      ...s,
      artists: normalizeArtists(s.artists),
      isFavorited: false,
    })));
  } catch (error) { next(error); }
});

// 내 전시 목록 (Gallery 유저 전용)
router.get('/my-shows', authenticate, authorize('GALLERY'), async (req, res, next) => {
  try {
    const galleries = await prisma.gallery.findMany({
      where: { ownerId: req.user!.id },
      select: { id: true },
    });
    const galleryIds = galleries.map(g => g.id);
    const shows = await prisma.show.findMany({
      where: { galleryId: { in: galleryIds } },
      include: { gallery: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(shows.map(s => ({
      ...s,
      artists: normalizeArtists(s.artists),
    })));
  } catch (error) { next(error); }
});

// 전시 상세 조회
router.get('/:id', optionalAuth, async (req, res, next) => {
  try {
    const showId = parseInt(req.params.id as string);
    if (!Number.isFinite(showId)) throw new AppError('전시를 찾을 수 없습니다.', 404);   // NaN → 400 이던 것(2026-09-19)
    const show = await prisma.show.findUnique({
      where: { id: showId },
      include: {
        gallery: { include: { owner: { select: { id: true } } } },
        images: { orderBy: { order: 'asc' } },
      },
    });
    if (!show) throw new AppError('전시를 찾을 수 없습니다.', 404);
    // 승인된 것만 공개한다. 심사중(PENDING)·반려(REJECTED)·탈퇴(WITHDRAWN)는 **당사자와 Admin 만**.
    //
    // 예전엔 WITHDRAWN 만 막아서, 목록에는 안 뜨는데 **주소로 id 를 치면 비로그인에게도 전부 보였다**.
    // 순번 id 라 1번부터 훑으면 심사 중인 신청서와 반려 사유까지 긁을 수 있었다.
    // 없는 것처럼 404 로 돌려준다 — 403 이면 "그 번호에 뭔가 있다"는 것까지 알려주는 셈이다.
    // 화이트리스트(APPROVED 만 통과)로 둔 이유: 나중에 상태가 늘어도 기본이 '숨김'이 되게.
    if (show.status !== 'APPROVED') {
      const viewer = req.user;
      // 탈퇴(WITHDRAWN)는 종전대로 Admin 만 — 소유자에게도 다시 열지 않는다
      const allowed = viewer?.role === 'ADMIN'
        || (show.gallery.ownerId === viewer?.id && show.status !== 'WITHDRAWN');
      if (!allowed) throw new AppError('전시를 찾을 수 없습니다.', 404);
    }

    let isFavorited = false;
    if (req.user) {
      const fav = await prisma.favorite.findUnique({
        where: { userId_showId: { userId: req.user.id, showId: show.id } },
      });
      isFavorited = !!fav;
    }

    // 상세 조회수 증가 (Admin 통계용, 비-관리자/비-소유자만)
    await bumpViewCount('show', show.id, (show.gallery as any).owner?.id, req.user, req.get('user-agent'));

    // maskGallery로 Instagram 토큰 등 서버 전용 비밀 제거 (공개 엔드포인트)
    const { owner, ...galleryRest } = show.gallery as any;
    res.json({
      ...show,
      artists: normalizeArtists(show.artists),
      gallery: maskGallery({ ...galleryRest, ownerId: owner?.id }),
      isFavorited,
    });
  } catch (error) { next(error); }
});

// 전시 등록 요청 (Gallery 유저 전용)
router.post('/', authenticate, authorize('GALLERY'), validate(showCreateSchema), async (req, res, next) => {
  try {
    const { title, description, startDate, endDate, openingHours, admissionFee, location, region, artists, posterImage, galleryId, additionalImages } = req.body;
    // 포스터·추가 사진 주소 검증 — `/:id/images` 만 safeFileUrl 을 쓰고 등록 경로는 안 거쳤다(2026-09-19)
    if (!safeFileUrl(posterImage)) throw new AppError('포스터 이미지 주소가 올바르지 않습니다.', 400);
    if (Array.isArray(additionalImages) && additionalImages.some((u: unknown) => !safeFileUrl(u))) throw new AppError('추가 이미지 주소가 올바르지 않습니다.', 400);

    // 갤러리 소유권 확인
    const gallery = await prisma.gallery.findUnique({ where: { id: galleryId } });
    if (!gallery || gallery.ownerId !== req.user!.id) {
      throw new AppError('본인 소유의 갤러리만 선택할 수 있습니다.', 403);
    }

    // 날짜 검증
    if (new Date(startDate) > new Date(endDate)) {
      throw new AppError('시작일은 종료일 이전이어야 합니다.', 400);
    }

    const normalizedArtists = normalizeArtistsInput(artists);
    // 소개는 서식 있는 글 — 허용 목록으로 걸러 저장(⚠️ 화면이 HTML 로 그리므로 그대로 넣으면 저장형 XSS)
    const cleanDescription = cleanShowDescription(description);

    // Show + 추가 이미지를 트랜잭션으로 묶어서 생성
    const show = await prisma.$transaction(async (tx) => {
      const created = await tx.show.create({
        data: {
          title, description: cleanDescription,
          startDate: new Date(startDate),
          endDate: new Date(endDate),
          openingHours, admissionFee, location, region,
          artists: normalizedArtists ? JSON.stringify(normalizedArtists) : null,
          posterImage, galleryId,
          status: 'PENDING',
        },
      });

      // 추가 이미지 일괄 생성
      if (additionalImages && additionalImages.length > 0) {
        await tx.showImage.createMany({
          data: additionalImages.map((url: string, i: number) => ({
            url, order: i, showId: created.id,
          })),
        });
      }

      return created;
    });

    void notifyApprovalRequest({
      kind: 'show',
      title: show.title,
      targetId: show.id,
      galleryName: gallery.name,
      requesterName: req.user!.name,
      requesterEmail: req.user!.email,
    });
    res.status(201).json(show);
  } catch (error) { next(error); }
});

// 전시 소개/이미지 수정 (소유자 전용)
router.patch('/:id', authenticate, async (req, res, next) => {
  try {
    const show = await prisma.show.findUnique({
      where: { id: parseInt(req.params.id as string) },
      include: { gallery: { select: { ownerId: true } } },
    });
    if (!show) throw new AppError('전시를 찾을 수 없습니다.', 404);
    if (show.gallery.ownerId !== req.user!.id) throw new AppError('권한이 없습니다.', 403);

    const { description, artists, posterImage } = req.body;
    const data: any = {};
    if (description !== undefined) data.description = cleanShowDescription(description);
    if (posterImage !== undefined && posterImage) {
      if (!safeFileUrl(posterImage)) throw new AppError('포스터 이미지 주소가 올바르지 않습니다.', 400);
      data.posterImage = posterImage;
    }
    if (artists !== undefined) {
      const normalized = normalizeArtistsInput(artists);
      data.artists = normalized ? JSON.stringify(normalized) : null;
    }

    const updated = await prisma.show.update({ where: { id: show.id }, data });
    res.json({ ...updated, artists: normalizeArtists(updated.artists) });
  } catch (error) { next(error); }
});

// 전시 삭제 (소유자 or Admin)
router.delete('/:id', authenticate, async (req, res, next) => {
  try {
    const show = await prisma.show.findUnique({
      where: { id: parseInt(req.params.id as string) },
      include: { gallery: { select: { ownerId: true } } },
    });
    if (!show) throw new AppError('전시를 찾을 수 없습니다.', 404);

    const isOwner = show.gallery.ownerId === req.user!.id;
    const isAdmin = req.user!.role === 'ADMIN';
    if (!isOwner && !isAdmin) throw new AppError('권한이 없습니다.', 403);

    // 삭제 전 포스터/추가이미지 URL 수집 → cascade 삭제 후 실제 파일 정리(best-effort)
    const showImgs = await prisma.showImage.findMany({ where: { showId: show.id }, select: { url: true } });
    await prisma.show.delete({ where: { id: show.id } });
    void deleteUploadedFiles([...showImgs.map((i) => i.url), show.posterImage]);
    res.json({ message: '전시가 삭제되었습니다.' });
  } catch (error) { next(error); }
});

// 추가 이미지 등록
router.post('/:id/images', authenticate, authorize('GALLERY'), async (req, res, next) => {
  try {
    const show = await prisma.show.findUnique({
      where: { id: parseInt(req.params.id as string) },
      include: { gallery: true },
    });
    if (!show) throw new AppError('전시를 찾을 수 없습니다.', 404);
    if (show.gallery.ownerId !== req.user!.id) throw new AppError('권한이 없습니다.', 403);

    const { url, order } = req.body;
    // 저장형 XSS 방지: 동일 출처 경로 또는 http(s) URL만 허용
    const safeUrl = safeFileUrl(url);
    if (!safeUrl) throw new AppError('유효한 이미지 URL이 필요합니다.', 400);
    const image = await prisma.showImage.create({
      data: { url: safeUrl, order: order || 0, showId: show.id },
    });
    res.status(201).json(image);
  } catch (error) { next(error); }
});

// 이미지 삭제
router.delete('/:id/images/:imageId', authenticate, authorize('GALLERY'), async (req, res, next) => {
  try {
    const show = await prisma.show.findUnique({
      where: { id: parseInt(req.params.id as string) },
      include: { gallery: true },
    });
    if (!show) throw new AppError('전시를 찾을 수 없습니다.', 404);
    if (show.gallery.ownerId !== req.user!.id) throw new AppError('권한이 없습니다.', 403);

    // 대상 이미지가 이 전시(show)에 속하는지 검증 (다른 전시 이미지 삭제 IDOR 차단)
    const imageId = parseInt(req.params.imageId as string);
    const image = await prisma.showImage.findUnique({ where: { id: imageId }, select: { showId: true, url: true } });
    if (!image || image.showId !== show.id) throw new AppError('이미지를 찾을 수 없습니다.', 404);

    await prisma.showImage.delete({ where: { id: imageId } });
    void deleteUploadedFile(image.url); // orphan 방지
    res.json({ message: '이미지가 삭제되었습니다.' });
  } catch (error) { next(error); }
});

export default router;
