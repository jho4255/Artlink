/**
 * 링크 모음 페이지 — 공개 조회 (/api/link-page, 2026-12-27, 규칙 102)
 *
 * GET / — 누구나. 보이기로 둔 링크만, 순서대로. 고치는 건 /api/admin/link-page(ADMIN).
 */
import { Router } from 'express';
import { publicLinks, readLinkItems } from '../lib/linkPage';

const router = Router();

router.get('/', async (_req, res, next) => {
  try {
    res.json({ items: publicLinks(await readLinkItems()) });
  } catch (e) { next(e); }
});

export default router;
