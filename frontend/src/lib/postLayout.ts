import { thumbUrl } from '@/components/shared/Thumb';
import { MEDIA_WIDTH, type FigureSize, type GalleryLayout, type MediaSizeAttrs, type PostImageAttrs } from '@/lib/postDoc';

/**
 * 커뮤니티 글 사진 배치 (2026-11-13) — 편집기와 읽는 화면이 **같은 함수**를 쓴다(쓰는 모양 = 보이는 모양).
 *
 * - 모아 놓기: **정렬 줄** — 한 줄의 사진 높이가 같고 폭은 비율만큼(사진을 자르지 않는다 — CLAUDE.md 18 의 취지).
 *   CSS 만으로 된다: 칸마다 `flex-grow = 비율` + `aspect-ratio = 비율`. 여기는 줄 나누기만 정한다.
 * - 사진 주소: 글쓰기로 올린 사진(`large`)은 t800·t1280·원본을 srcset 으로, 옛 사진은 t800 → 원본.
 */

/** n 장을 줄마다 많아야 max 장씩, 줄 길이가 고르게(앞줄이 하나 더) — 7장·3장씩이면 [3,2,2] */
export function balancedRows(n: number, max: number): number[] {
  if (n <= 0) return [];
  const rows = Math.ceil(n / Math.max(1, max));
  const base = Math.floor(n / rows);
  const extra = n % rows;
  return Array.from({ length: rows }, (_, i) => base + (i < extra ? 1 : 0));
}

/** 모아 놓기의 줄 — 'row'(한 줄에 4장까지) · 'grid'(3장까지, 4장이면 2×2) · 'slide'(줄 없음) */
export function galleryRows<T>(items: T[], layout: GalleryLayout): T[][] {
  if (layout === 'slide') return [items];
  const sizes = balancedRows(items.length, layout === 'grid' ? 3 : 4);
  const out: T[][] = [];
  let i = 0;
  for (const s of sizes) { out.push(items.slice(i, i + s)); i += s; }
  return out;
}

/** 사진 비율(가로/세로) — 모르면 4:3 */
export function imageRatio(a: { width?: number | null; height?: number | null }): number {
  const w = a.width ?? 0, h = a.height ?? 0;
  if (w > 0 && h > 0) return Math.min(4, Math.max(0.25, w / h));
  return 4 / 3;
}

/** 폴더 하나를 끼운 주소(`/uploads/a.jpg` → `/uploads/t1280/a.jpg`) — backend lib/thumb.ts thumbKey 와 같은 규칙 */
export function variantUrl(src: string, dir: string): string {
  return src.replace(/\/([^/?#]+)(\?[^#]*)?(#.*)?$/, `/${dir}/$1$2$3`);
}

export interface ImgSource { src: string; srcSet?: string; fallback: string }

/**
 * 읽는 화면의 사진 주소. `large`(글쓰기로 올린 사진 — t1280 이 있다)면 srcset, 아니면 t800 → 실패하면 원본.
 * ⚠️ 썸네일이 없으면(옛 사진·생성 실패) 화면이 `fallback`(원본)으로 바꾼다 — srcset 후보가 404 여도 글이 깨지지 않게.
 */
export function imageSources(a: PostImageAttrs): ImgSource | null {
  if (!a.src) return null;
  if (a.large && a.width) {
    const w = a.width;
    const cand = new Map<number, string>();
    cand.set(Math.min(800, w), variantUrl(a.src, 't800'));
    if (w > 800) cand.set(Math.min(1280, w), variantUrl(a.src, 't1280'));
    if (w > 1280) cand.set(w, a.src);
    const srcSet = [...cand.entries()].sort((x, y) => x[0] - y[0]).map(([cw, u]) => `${u} ${cw}w`).join(', ');
    return { src: variantUrl(a.src, w > 800 ? 't1280' : 't800'), srcSet, fallback: a.src };
  }
  return { src: thumbUrl(a.src, 'grid'), fallback: a.src };
}

/** 배치별 sizes — 직접 정한 폭 · 본문 680 · 넓게 1040 · 화면 폭(글 칸 끝까지) */
export function sizesFor(size: FigureSize | undefined, columns = 1, displayWidth?: number | null): string {
  const per = (px: number) => Math.ceil(px / columns);
  if (displayWidth) return `(min-width: ${displayWidth + 60}px) ${per(displayWidth)}px, ${Math.ceil(100 / columns)}vw`;
  if (size === 'full') return columns > 1 ? `${Math.ceil(100 / columns)}vw` : '100vw';
  if (size === 'wide') return `(min-width: 1100px) ${per(1040)}px, ${Math.ceil(100 / columns)}vw`;
  return `(min-width: 740px) ${per(680)}px, ${Math.ceil(100 / columns)}vw`;
}

/** 동영상 틀 비율 — 모르면 16:9 */
export function videoRatio(width: number | null | undefined, height: number | null | undefined): number {
  return width && height && width > 0 && height > 0 ? width / height : 16 / 9;
}

export function videoFrameStyle(ratio: number): import('react').CSSProperties {
  return { aspectRatio: String(ratio), width: `min(100%, calc(75vh * ${ratio.toFixed(4)}))` };
}

/** 사진 모음 칸 — 폭·높이만 본다 */
export interface LayoutItem { width?: number | null; height?: number | null }

/** 넘겨 보기 틀 비율 — 가장 세로로 긴 사진(폭/높이 최소)에 맞추고 [0.8, 1.91] 로 묶는다(세로 사진 한 장이 틀을 화면보다 키우지 않게) */
export function slideFrameRatio(items: LayoutItem[]): number {
  const ratios = items.map((it) => imageRatio(it)).filter((r) => Number.isFinite(r) && r > 0);
  const tallest = ratios.length ? Math.min(...ratios) : 4 / 3;
  return Math.min(1.91, Math.max(0.8, tallest));
}

/* ── 사진·모음의 크기 (2026-12-29) ─────────────────────────────────────────────
   세 가지(본문 폭·넓게·화면 폭)와 직접 정한 폭. 직접 정한 폭은 **PC 에서의 px** 이고 좁은 화면에서는 화면 폭을 넘지 않는다
   (`min(100%, 폭)`) — 비율로 두면 PC 에서 60% 로 줄인 세로 사진이 휴대폰에서 210px 로 작아진다. */

export type MediaKind = 'figure' | 'gallery';
export const mediaMin = (kind: MediaKind): number => (kind === 'gallery' ? MEDIA_WIDTH.galleryMin : MEDIA_WIDTH.figureMin);

/** 글 칸(`.post-block`)에 줄 클래스와 폭 — 편집기와 읽는 화면이 같이 쓴다(index.css `.has-width`). 설명 글은 사진보다 넓어도 된다(본문 폭까지) */
export function mediaBox(a: MediaSizeAttrs): { className: string; width: string | null } {
  return a.displayWidth
    ? { className: 'size-text has-width', width: `${a.displayWidth}px` }
    : { className: `size-${a.size ?? 'text'}`, width: null };
}

const SNAP = 8;
/**
 * 끌거나 막대로 고른 폭(px) → 저장할 값. 본문 폭·넓게 근처면 그 크기에 붙인다(1~2px 어긋난 사진이 섞이지 않게).
 * `room` = 지금 글 칸이 내줄 수 있는 폭 — 창이 좁아 1040 까지 못 끌어도 끝까지 끌면 '넓게'다(본문 폭도 안 나오는 창에서는 본문 폭).
 */
export function pickMediaWidth(kind: MediaKind, px: number, room: number = MEDIA_WIDTH.max): { size: FigureSize; displayWidth: number | null } {
  const max = Math.max(MEDIA_WIDTH.text, Math.min(MEDIA_WIDTH.max, room));
  const w = Math.round(Math.min(max, Math.max(mediaMin(kind), px)));
  if (max > MEDIA_WIDTH.text + SNAP && w >= max - SNAP) return { size: 'wide', displayWidth: null };
  if (Math.abs(w - MEDIA_WIDTH.text) <= SNAP) return { size: 'text', displayWidth: null };
  return { size: 'text', displayWidth: w };
}

/** 본문 폭의 몇 % ↔ px */
export const mediaPercent = (px: number): number => Math.round((px / MEDIA_WIDTH.text) * 100);
export const percentWidth = (percent: number): number => (percent / 100) * MEDIA_WIDTH.text;

/**
 * 손잡이를 `dx` px 끌었을 때의 폭 — **손이 움직인 만큼만**(1:1) · 1% 씩 바뀐다.
 * ⚠️ 사진이 가운데 놓여 가장자리가 손을 따라오게 하려면 2배여야 하지만, 그러면 세로 사진은 1px 에 높이가 2.7px 씩 바뀌어 "너무 민감하다"(2026-12-29 사용자). 2배로 되돌리지 말 것.
 */
export function dragMediaWidth(startWidth: number, dx: number): number {
  return Math.abs(dx) < 3 ? startWidth : percentWidth(mediaPercent(startWidth + dx));
}

/** 휴대폰 크기 막대 — 5% 씩(칸이 촘촘하면 손가락을 조금만 움직여도 크게 바뀐다). 끝(155%)은 '넓게' */
export const MEDIA_SLIDER = { step: 5, max: 155, min: (kind: MediaKind): number => Math.ceil(mediaPercent(mediaMin(kind)) / 5) * 5 } as const;
export const sliderPercent = (a: MediaSizeAttrs): number =>
  (a.displayWidth ? mediaPercent(a.displayWidth) : a.size === 'wide' || a.size === 'full' ? MEDIA_SLIDER.max : 100);

/** 막대·손잡이가 가리킬 지금 폭(px) — 화면 폭은 끝 */
export function mediaWidthOf(a: MediaSizeAttrs): number {
  return a.displayWidth ?? (a.size === 'wide' || a.size === 'full' ? MEDIA_WIDTH.max : MEDIA_WIDTH.text);
}

/** 크기 이름 — 정해 둔 셋은 이름, 직접 정한 폭은 본문 폭의 몇 % */
export function mediaSizeName(a: MediaSizeAttrs): string {
  if (a.displayWidth) return `${mediaPercent(a.displayWidth)}%`;
  return a.size === 'wide' ? '넓게' : a.size === 'full' ? '화면 폭' : '본문 폭';
}
