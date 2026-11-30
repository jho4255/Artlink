/**
 * 작품 쪽의 **배치 레시피** — '알아서 배치' 가 작품을 쪽에 어떻게 나누는가 (2026-11-30).
 *
 * ## 왜 따로 뺐나
 * 디자인 여섯은 표지·색·글꼴만 달랐고 **2쪽부터는 모두 같은 배치**였다(카드를 누르면 늘 같은 '알아서 배치' 가 켜졌다). '모아보기' 를 골라도 모이지 않았다.
 * 지금은 디자인마다 제 배치를 갖는다 — 여기가 그 규칙이다. 그리는 일(기하·글자)은 `portfolioFormats.ts` 가 하고, 여기는 **무엇을 어느 쪽에 놓는가**만 정한다.
 *
 *   gallery    한 점씩, 여백 넉넉히
 *   minimal    한 점씩, 작게 두고 비운다
 *   editorial  그림 옆에 글(두 점씩), 가로 작품이 이어지면 둘씩
 *   artwork    한 점씩, 지면 끝까지(자르지 않고). 파노라마가 이어지면 둘씩
 *   dark       크게. 가로 작품이 이어지면 둘씩
 *   collection 네 점·여섯 점씩. 설명이 있는 작품은 그림 옆에 글
 *   base       (디자인을 고르지 않은 옛 책) 한 점·둘씩·글과 함께·여러 점을 섞는다
 *
 * ## 공통 약속
 * - **작가가 놓은 순서를 바꾸지 않는다**(앞에서부터 차례로 담는다).
 * - 무작위가 없다 — 같은 입력이면 같은 책이다.
 * - 설명을 싣기로 했고 설명이 있는 작품은 **설명을 실을 수 있는 구성**에만 놓는다(한 점 · 두 점 줄). 여러 점 격자에 넣으면 설명이 말없이 빠진다.
 * - 세로 용지에 가로 작품이 혼자 놓이면 위아래가 빈다 → 가로 작품이 **이어지면 한 쪽에 둘씩**. 가로 용지에서는 반대로 세로 작품을 둘씩.
 */
import type { DirectionKey } from '@/lib/portfolioDirection';

/** 손으로 고를 수 있는 배치 일곱 */
export type WorksLayout = 'hero' | 'label' | 'full' | 'feature' | 'duo' | 'grid' | 'index';
/**
 * 쪽의 구성 — 손으로 고르는 일곱 + 알아서 배치만 쓰는 셋.
 *   pair 가로 작품 둘을 위아래로 · rows 두 점을 [그림 | 글] 줄로 · bleed 지면 끝까지
 */
export type Composition = WorksLayout | 'pair' | 'rows' | 'bleed';
/** 구성별 한 쪽의 정원 */
export const WORKS_PER_PAGE: Record<Composition, number> = { hero: 1, label: 1, full: 1, feature: 3, duo: 2, grid: 4, index: 6, pair: 2, rows: 2, bleed: 2 };

export type RecipeKey = 'base' | DirectionKey;
const KEYS: readonly RecipeKey[] = ['base', 'gallery', 'minimal', 'editorial', 'artwork', 'dark', 'collection'];
export const recipeKey = (direction: string | null | undefined): RecipeKey =>
  (KEYS.includes(direction as RecipeKey) ? (direction as RecipeKey) : 'base');

export interface RecipeEnv<T> {
  /** 세로 용지인가 */
  portrait: boolean;
  /** 책 전체의 작품 수 — 밀도는 시리즈가 아니라 **책**으로 정한다(27점을 5시리즈로 나눈 작가가 27쪽이 전부 같은 구성이 되지 않게) */
  total: number;
  /** 시리즈 여는 쪽이 이미 대표작을 실었다 */
  opened: boolean;
  aspect: (a: T) => number;
  /** 설명을 실어야 하는 작품인가(설명 싣기를 켰고 설명이 있다) */
  described: (a: T) => boolean;
  /** 옆에 적을 것이 있는가(설명 또는 작품 정보) */
  hasText: (a: T) => boolean;
  /** 두 점을 [그림 | 글] 줄로 놓을 자리가 되는가 */
  rowsFit: (a: T, b: T) => boolean;
  /** 가로 작품 둘을 위아래로 놓을 자리가 되는가 */
  pairFit: (a: T, b: T) => boolean;
  /** 파노라마 둘을 위아래로, 둘 다 지면 폭 끝까지 놓을 자리가 되는가 */
  bleedFit: (a: T, b: T) => boolean;
  /** 이 용지에서 작품이 가장 크게 실리는 격자 */
  group: 'duo' | 'grid' | 'index';
}
export interface RecipePage<T> { composition: Composition; items: T[] }

/** 가로 작품 / 세로·정사각 작품 — 사이(1.1~1.2)는 어느 쪽도 아니다(둘씩 묶지 않는다) */
const LANDSCAPE = 1.2, UPRIGHT = 1.1;

/**
 * n 점을 정원 `per` 로 나눈다 — **고아(거의 빈 마지막 장)를 만들지 않는다.**
 * 남는 수가 정원의 60% 미만일 때만 고르게 다시 나눈다(꽉 찬 페이지의 밀도를 지키려고).
 */
export function balancedSplit(n: number, per: number): number[] {
  if (n <= 0) return [];
  if (per <= 1) return Array(n).fill(1);
  const pages = Math.ceil(n / per);
  if (pages === 1) return [n];
  const rest = n % per;
  if (rest === 0 || rest >= per * 0.6) {
    return Array.from({ length: pages }, (_, i) => (i < pages - 1 ? per : rest || per));
  }
  const base = Math.floor(n / pages);
  const extra = n % pages;
  return Array.from({ length: pages }, (_, i) => base + (i < extra ? 1 : 0));
}

/** 여러 점 묶음의 구성 — 점 수에 맞춰 */
function groupOf<T>(items: T[], env: RecipeEnv<T>): RecipePage<T> {
  const n = items.length;
  if (n === 1) return { composition: 'hero', items };
  if (n === 2) return { composition: env.portrait && items.every((a) => env.aspect(a) >= LANDSCAPE) && env.pairFit(items[0]!, items[1]!) ? 'pair' : 'duo', items };
  if (n === 3) return { composition: 'feature', items };
  return { composition: n <= 4 ? 'grid' : 'index', items };
}

export function planRecipe<T>(key: RecipeKey, items: T[], env: RecipeEnv<T>): RecipePage<T>[] {
  const out: RecipePage<T>[] = [];
  const n = items.length;
  const at = (i: number): T | undefined => items[i];
  const isL = (i: number) => { const a = at(i); return !!a && env.aspect(a) >= LANDSCAPE; };
  const isU = (i: number) => { const a = at(i); return !!a && env.aspect(a) <= UPRIGHT; };
  const D = (i: number) => { const a = at(i); return !!a && env.described(a); };
  const T = (i: number) => { const a = at(i); return !!a && env.hasText(a); };
  const push = (composition: Composition, from: number, count: number) => out.push({ composition, items: items.slice(from, from + count) });
  /** 세로 용지의 '가로 둘' */
  const pairAt = (i: number) => env.portrait && isL(i) && isL(i + 1) && env.pairFit(items[i]!, items[i + 1]!);
  /** 가로 용지의 '세로 둘' — 설명이 있으면 한 점씩(옆에 글이 온다) */
  const duoAt = (i: number) => !env.portrait && isU(i) && isU(i + 1) && !D(i) && !D(i + 1);
  const rowsAt = (i: number) => env.portrait && i + 1 < n && env.rowsFit(items[i]!, items[i + 1]!);
  /** i 부터 이어지는 설명 없는 작품 수 */
  const bare = (i: number) => { let k = i; while (k < n && !D(k)) k += 1; return k - i; };

  switch (key) {
    case 'gallery':
    case 'minimal':
      items.forEach((_, i) => push('hero', i, 1));
      return out;

    case 'artwork':
      for (let i = 0; i < n;) {
        // 파노라마가 이어지면 한 쪽에 둘(둘 다 지면 끝까지) — 하나만 놓으면 세로 용지의 위아래가 빈다
        const two = env.portrait && isL(i) && isL(i + 1) && env.bleedFit(items[i]!, items[i + 1]!);
        push('bleed', i, two ? 2 : 1); i += two ? 2 : 1;
      }
      return out;

    case 'dark':
      for (let i = 0; i < n;) {
        if (pairAt(i)) { push('pair', i, 2); i += 2; }
        else if (duoAt(i)) { push('duo', i, 2); i += 2; }
        else { push('hero', i, 1); i += 1; }
      }
      return out;

    case 'editorial': {
      let i = 0;
      // 여는 쪽이 없는 묶음의 첫 작품은 크게 — 얼굴이 있어야 다음 쪽들이 '이어지는 것'으로 읽힌다
      if (!env.opened && n >= 3) { push('hero', 0, 1); i = 1; }
      while (i < n) {
        if (pairAt(i)) { push('pair', i, 2); i += 2; }
        // 옆에 적을 것이 있어야 [그림 | 글] 이다 — 작품 정보가 하나도 없는 책에서는 글 칸이 통째로 빈다
        else if (rowsAt(i) && (T(i) || T(i + 1)) && !(isL(i + 1) && pairAt(i + 1) && !D(i))) { push('rows', i, 2); i += 2; }
        else if (duoAt(i)) { push('duo', i, 2); i += 2; }
        else { push('hero', i, 1); i += 1; }
      }
      return out;
    }

    case 'collection': {
      const per = env.portrait ? (env.total >= 18 ? 6 : 4) : (env.group === 'duo' ? 4 : 6);
      for (let i = 0; i < n;) {
        const run = bare(i);
        // 설명 있는 작품은 그림 옆에 글(둘씩). 사이에 낀 설명 없는 한 점도 함께 — 설명을 띄엄띄엄 쓴 책이 한 점씩만 남지 않게
        if (run === 0 || (run === 1 && i + 1 < n)) {
          const mate = run === 0 ? D(i + 1) || (bare(i + 1) === 1 && T(i + 1)) : T(i);
          if (rowsAt(i) && mate) { push('rows', i, 2); i += 2; }
          else { push('hero', i, 1); i += 1; }
          continue;
        }
        for (const size of balancedSplit(run, per)) { out.push(groupOf(items.slice(i, i + size), env)); i += size; }
      }
      return out;
    }

    default: {
      let i = 0;
      if (!env.opened && n >= 3 && env.total > 8) { push('hero', 0, 1); i = 1; }
      const cadence: ('one' | 'many')[] = env.total <= 8 ? ['one'] : env.total <= 16 ? ['one', 'one', 'many'] : env.total <= 30 ? ['one', 'many'] : ['many', 'one', 'many'];
      const per = WORKS_PER_PAGE[env.group];
      for (let k = 0; i < n; k += 1) {
        const want = cadence[k % cadence.length]!;
        const run = bare(i);
        // 꼬리 — 설명 없는 서너 점이 마지막에 남으면 한 쪽에 모은다(한 점짜리 쪽이 줄줄이 이어지지 않게)
        const tail = env.total > 8 && run === n - i && run >= 3 && run <= per;
        if ((want === 'many' || tail) && run >= Math.min(3, per)) {
          const take = Math.min(run, per);
          out.push(groupOf(items.slice(i, i + take), env));
          i += take;
          continue;
        }
        if (pairAt(i)) { push('pair', i, 2); i += 2; }
        else if ((D(i) || D(i + 1)) && rowsAt(i) && !pairAt(i + 1) && !(D(i) && bare(i + 1) >= 4)) { push('rows', i, 2); i += 2; }
        else if (duoAt(i)) { push('duo', i, 2); i += 2; }
        else { push('hero', i, 1); i += 1; }
      }
      return out;
    }
  }
}
