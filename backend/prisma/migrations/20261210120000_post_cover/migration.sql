-- 커뮤니티 글 대표 사진(2026-12-10) — 사진이 2장 이상인 글을 올릴 때 글쓴이가 고른다. null 이면 첫 사진(그 전 글은 모두 null — 지금 모습 그대로)
ALTER TABLE "Post" ADD COLUMN "cover" TEXT;
