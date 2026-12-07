/**
 * 커뮤니티 시리즈 (2026-12-07, 규칙 94) — 글쓴이가 자기 글을 묶는다. 화면 쪽 타입·도우미.
 *
 * - 탭과 무관 · 익명 글은 넣지 않는다 · 편 번호는 서버가 읽을 때 센다(`index`) — 화면은 받은 번호를 그대로 쓴다.
 * - 한도는 서버 `backend/src/lib/postSeries.ts SERIES_LIMITS` 와 **같은 값**이어야 한다(`communitySeries.test.ts` 가 대조한다).
 */
export const SERIES_LIMITS = {
  titleChars: 40,
  descriptionChars: 300,
  addAtOnce: 50,
} as const;

/** 목록 한 줄의 '시리즈명 · N편' */
export interface SeriesLabel { id: number; title: string; index: number; count: number }

/** 글 화면 — 목차(제목만)·앞뒤 편 */
export interface SeriesEpisode { id: number; title: string; createdAt: string }
export interface PostSeriesInfo extends SeriesLabel {
  posts: SeriesEpisode[];
  prev: SeriesEpisode | null;
  next: SeriesEpisode | null;
}

/** 내 시리즈(고르는 목록) */
export interface MySeries { id: number; title: string; description: string | null; count: number; updatedAt: string }

export const seriesKeys = {
  mine: ['community-series', 'mine'] as const,
  one: (id: number | string) => ['community-series', String(id)] as const,
  candidates: (id: number, q: string) => ['community-series', String(id), 'candidates', q] as const,
};

export const seriesLabelText = (s: Pick<SeriesLabel, 'title' | 'index'>) => `${s.title} · ${s.index}편`;

/** 두 자리 번호 — 목차의 01·02 (100편부터는 그대로) */
export const episodeNo = (n: number) => String(n).padStart(2, '0');

/** 순서 바꾸기 — i 번째를 한 칸 위(-1)·아래(+1)로. 끝에서 더 못 가면 그대로 */
export function moveItem<T>(list: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (i < 0 || i >= list.length || j < 0 || j >= list.length) return list;
  const next = list.slice();
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/**
 * 글 화면 시리즈 상자의 목차 — 길면 지금 편 앞뒤만 보이고 나머지는 [목차 전체]로 편다.
 * 반환: 보일 번호(0부터)들. `around` 는 지금 편 앞뒤로 몇 편씩.
 */
export function visibleEpisodes(count: number, current: number, limit = 7, around = 2): number[] {
  if (count <= limit) return Array.from({ length: count }, (_, i) => i);
  let start = Math.max(0, current - around);
  const end = Math.min(count - 1, start + around * 2);
  start = Math.max(0, end - around * 2);
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

/** '12.04' — 목차·시리즈 페이지의 날짜(한국 날짜 — 규칙 14). 올해가 아니면 '2025.12.04' */
export function seriesDate(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const parts = (x: Date) => {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(x);
    const get = (t: string) => p.find((v) => v.type === t)?.value ?? '';
    return { y: get('year'), m: get('month'), d: get('day') };
  };
  const a = parts(d);
  return a.y === parts(now).y ? `${a.m}.${a.d}` : `${a.y}.${a.m}.${a.d}`;
}
