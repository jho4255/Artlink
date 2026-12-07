/**
 * 커뮤니티 시리즈 (2026-12-07, 규칙 94) — **글쓴이가 자기 글을 묶는 것**.
 *
 * - 탭과 무관하다 — 칼럼 글과 자유게시판 글을 한 시리즈로 묶어도 된다(사용자: "그루핑한다 생각하면 될 거 같은데").
 *   그래서 글의 탭을 옮겨도 시리즈는 그대로다.
 * - **익명 글은 넣지 않는다** — 시리즈에는 글쓴이 이름이 붙으므로, 익명 글이 끼면 누가 썼는지 드러난다.
 * - **편 번호는 저장하지 않는다** — `Post.seriesOrder` 는 정렬 키일 뿐이고, '몇 편'은 읽을 때 이 순서로 센다.
 *   그래서 중간 편을 지우거나 빼도 번호가 비지 않고, 다시 매기는 일이 없다.
 * - 새로 넣는 글은 늘 **맨 끝**(`appendToSeries`) — 시리즈마다 잠가서 차례로 붙인다(같은 순서 값이 둘 생기지 않게).
 *   순서는 시리즈 관리에서 전체 순서를 통째로 보낸다(할 일 보드 reorder 와 같은 방식 — index 로 주고받지 않는다).
 * - 시리즈를 지워도 글은 남는다(FK SetNull). 글이 다 빠진 시리즈는 남지만 주인·관리자 말고는 404.
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import { AppError } from '../middleware/errorHandler';
import { withKeyLock, LOCK_NS } from './keyLock';

export const SERIES_LIMITS = {
  /** 시리즈 이름 */
  titleChars: 40,
  /** 시리즈 소개 */
  descriptionChars: 300,
  /** 한 사람이 만들 수 있는 시리즈 수 — 0(무제한)으로 두지 말 것(봇·실수) */
  perAuthor: 100,
  /** [내 글 넣기] 한 번에 */
  addAtOnce: 50,
} as const;

type Db = PrismaClient | Prisma.TransactionClient;

/** 시리즈 안 순서 — 같은 순서 값이면 먼저 쓴 글(id)이 앞 */
export const SERIES_POST_ORDER = [{ seriesOrder: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }] as const satisfies Prisma.PostOrderByWithRelationInput[];

/** 시리즈에 보이는 글 — 익명 글은 넣지 않지만, 옛 행·직접 고친 DB 에서도 섞이지 않게 한 번 더 거른다 */
export const SERIES_VISIBLE: Prisma.PostWhereInput = { anonymous: false };

/** 내 시리즈인가 — 없으면 404, 남의 것이면 403 */
export async function ownSeries(db: Db, seriesId: unknown, userId: number) {
  const id = typeof seriesId === 'number' ? seriesId : parseInt(String(seriesId));
  if (!Number.isFinite(id)) throw new AppError('시리즈를 찾을 수 없어요.', 404);
  const s = await db.postSeries.findUnique({ where: { id }, select: { id: true, authorId: true, title: true } });
  if (!s) throw new AppError('시리즈를 찾을 수 없어요.', 404);
  if (s.authorId !== userId) throw new AppError('내 시리즈에만 넣고 뺄 수 있어요.', 403);
  return s;
}

/**
 * 글들을 시리즈 **맨 끝**에 붙인다(주어진 순서대로). 이미 그 시리즈에 있는 글은 건너뛴다.
 * 다른 시리즈에 있던 글은 옮겨진다(한 글은 한 시리즈에만).
 * ⚠️ 글쓴이·익명 여부는 부르는 쪽이 먼저 본다 — 여기서는 `authorId` 를 조건에 걸어 남의 글이 끼지 않게만 한다.
 */
export async function appendToSeries(seriesId: number, authorId: number, postIds: number[]): Promise<number> {
  if (postIds.length === 0) return 0;
  return withKeyLock(LOCK_NS.postSeriesOrder, seriesId, async (tx) => {
    const max = await tx.post.aggregate({ where: { seriesId }, _max: { seriesOrder: true } });
    let next = (max._max.seriesOrder ?? 0) + 1;
    let added = 0;
    for (const id of postIds) {
      const r = await tx.post.updateMany({
        where: { id, authorId, anonymous: false, OR: [{ seriesId: null }, { seriesId: { not: seriesId } }] },
        data: { seriesId, seriesOrder: next },
      });
      if (r.count > 0) { next++; added++; }
    }
    if (added > 0) await tx.postSeries.update({ where: { id: seriesId }, data: { updatedAt: new Date() } });
    return added;
  });
}

/** 시리즈에서 빼기 — 그 시리즈에 있을 때만(다른 시리즈로 옮겨진 뒤의 늦은 요청이 그걸 지우지 않게) */
export async function removeFromSeries(db: Db, postId: number, seriesId: number): Promise<number> {
  const r = await db.post.updateMany({ where: { id: postId, seriesId }, data: { seriesId: null, seriesOrder: null } });
  return r.count;
}

/**
 * 순서 바꾸기 — 지금 시리즈에 있는 글 **전부**의 새 순서를 받는다.
 * 받은 목록이 지금 목록과 다르면(다른 곳에서 넣거나 뺐다) 409 — 화면이 새로 불러온다. 말없이 일부만 바꾸지 않는다.
 */
export async function reorderSeries(seriesId: number, postIds: number[]): Promise<void> {
  await withKeyLock(LOCK_NS.postSeriesOrder, seriesId, async (tx) => {
    const cur = await tx.post.findMany({ where: { seriesId }, select: { id: true } });
    const have = new Set(cur.map((p) => p.id));
    const same = postIds.length === have.size && new Set(postIds).size === postIds.length && postIds.every((id) => have.has(id));
    if (!same) throw new AppError('다른 곳에서 시리즈가 바뀌었어요. 새로 불러온 뒤 다시 해 주세요.', 409);
    for (let i = 0; i < postIds.length; i++) {
      await tx.post.update({ where: { id: postIds[i] }, data: { seriesOrder: i + 1 } });
    }
    await tx.postSeries.update({ where: { id: seriesId }, data: { updatedAt: new Date() } });
  });
}

export type SeriesLabel = { id: number; title: string; index: number; count: number };

/**
 * 목록 한 줄의 '시리즈명 · N편' — 그 줄들이 든 시리즈의 글을 **한 번에** 받아 순서를 센다(줄마다 세지 않는다).
 * 익명 글에는 붙이지 않는다.
 */
export async function seriesLabels(db: Db, rows: { id: number; seriesId?: number | null; anonymous: boolean }[]): Promise<Map<number, SeriesLabel>> {
  const out = new Map<number, SeriesLabel>();
  const ids = [...new Set(rows.filter((r) => r.seriesId != null && !r.anonymous).map((r) => r.seriesId as number))];
  if (ids.length === 0) return out;
  const [series, posts] = await Promise.all([
    db.postSeries.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } }),
    db.post.findMany({ where: { seriesId: { in: ids }, ...SERIES_VISIBLE }, orderBy: [...SERIES_POST_ORDER], select: { id: true, seriesId: true } }),
  ]);
  const title = new Map(series.map((s) => [s.id, s.title]));
  const bySeries = new Map<number, number[]>();
  for (const p of posts) {
    const list = bySeries.get(p.seriesId!) ?? [];
    list.push(p.id);
    bySeries.set(p.seriesId!, list);
  }
  for (const [sid, list] of bySeries) {
    list.forEach((pid, i) => out.set(pid, { id: sid, title: title.get(sid) ?? '', index: i + 1, count: list.length }));
  }
  return out;
}

/** 한 사람의 시리즈 수 상한 안에서 만든다 — 같은 이름은 DB unique 가 막는다(409 는 부르는 쪽이 P2002 로 번역) */
export async function createSeries(authorId: number, title: string, description: string | null) {
  return withKeyLock(LOCK_NS.postSeriesCreate, authorId, async (tx) => {
    const n = await tx.postSeries.count({ where: { authorId } });
    if (n >= SERIES_LIMITS.perAuthor) throw new AppError(`시리즈는 ${SERIES_LIMITS.perAuthor}개까지 만들 수 있어요.`, 400);
    return tx.postSeries.create({ data: { authorId, title, description } });
  });
}
