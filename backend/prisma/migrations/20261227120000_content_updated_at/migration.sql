-- 방문자에게 보이는 내용이 바뀐 때 (규칙 101) — 사이트맵 lastmod · 네이버 자동 알림의 기준.
-- 칸을 더하기만 한다: 옛 코드는 이 칸을 모른 채 그대로 돌고(새 행은 기본값), 되돌릴 때 코드만 되돌리면 된다.
-- 이미 있는 글은 올린 날(createdAt)로 채운다. raw UPDATE 라 "updatedAt" 은 바뀌지 않는다(@updatedAt 은 Prisma 가 적는 값이다).
ALTER TABLE "Exhibition" ADD COLUMN "contentUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Post" ADD COLUMN "contentUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "Exhibition" SET "contentUpdatedAt" = "createdAt";
UPDATE "Post" SET "contentUpdatedAt" = "createdAt";
