-- 커뮤니티 시리즈(2026-12-07, 규칙 94) — 글쓴이가 자기 글을 묶는다. 탭과 무관 · 지워도 글은 남는다(SetNull)
-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "seriesId" INTEGER,
ADD COLUMN     "seriesOrder" INTEGER;

-- AlterTable
ALTER TABLE "PostDraft" ADD COLUMN     "seriesId" INTEGER;

-- CreateTable
CREATE TABLE "PostSeries" (
    "id" SERIAL NOT NULL,
    "authorId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PostSeries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PostSeries_authorId_title_key" ON "PostSeries"("authorId", "title");

-- CreateIndex
CREATE INDEX "Post_seriesId_seriesOrder_idx" ON "Post"("seriesId", "seriesOrder");

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "PostSeries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostSeries" ADD CONSTRAINT "PostSeries_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostDraft" ADD CONSTRAINT "PostDraft_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "PostSeries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

