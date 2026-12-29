/**
 * 커뮤니티 글 문서(2026-11-13) — 화면 쪽 규칙. ⚠️ 노드·마크·값 목록은 서버 backend/src/lib/postDoc.ts 와 같아야 한다(여기서 소스를 읽어 대조).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as fe from '@/lib/postDoc';
import { balancedRows, galleryRows, imageRatio, imageSources, dragMediaWidth, MEDIA_SLIDER, mediaBox, mediaSizeName, percentWidth, pickMediaWidth, sizesFor, sliderPercent, variantUrl } from '@/lib/postLayout';

const SERVER = readFileSync(join(__dirname, '../../../backend/src/lib/postDoc.ts'), 'utf8');
/** 서버 소스에서 `export const NAME = [ ... ] as const` 의 값 목록 */
function serverList(name: string): string[] {
  const m = SERVER.match(new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\] as const`));
  if (!m) throw new Error(`서버에 ${name} 이 없다`);
  return [...m[1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]!);
}
function serverLimit(key: string): number {
  const m = SERVER.match(new RegExp(`${key}:\\s*([\\d_]+)`));
  if (!m) throw new Error(`서버 한도 ${key} 가 없다`);
  return Number(m[1]!.replace(/_/g, ''));
}

describe('서버와 같은 목록', () => {
  it.each([
    'POST_BLOCK_NODES', 'POST_LIST_CHILD_NODES', 'POST_QUOTE_CHILD_NODES', 'POST_INLINE_NODES', 'POST_MARKS',
    'FIGURE_SIZES', 'GALLERY_LAYOUTS', 'QUOTE_VARIANTS', 'CALLOUT_TONES',
  ] as const)('%s', (name) => {
    expect([...fe[name]]).toEqual(serverList(name));
  });

  it.each(['textChars', 'images', 'galleryItems', 'titleChars', 'captionChars', 'altChars', 'videos', 'pollOptionsMin', 'pollOptionsMax', 'pollQuestionChars', 'pollOptionChars', 'pollMaxDays'] as const)('한도 %s', (key) => {
    expect(fe.POST_DOC_LIMITS[key]).toBe(serverLimit(key));
  });

  it('직접 정한 사진 크기의 범위(MEDIA_WIDTH)', () => {
    const line = SERVER.match(/export const MEDIA_WIDTH = \{([^}]+)\}/)![1]!;
    expect(Object.fromEntries([...line.matchAll(/(\w+): (\d+)/g)].map((m) => [m[1], Number(m[2])]))).toEqual({ ...fe.MEDIA_WIDTH });
  });
});

describe('문서 다루기', () => {
  const t = (text: string) => ({ type: 'text', text });

  it('옛 글 → 문서는 서버와 같은 모양', () => {
    expect(fe.legacyToPostDoc('a\nb\n\nc', ['/uploads/1.jpg'])).toEqual({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [t('a'), { type: 'hardBreak' }, t('b')] },
        { type: 'paragraph', content: [t('c')] },
        { type: 'figure', attrs: { src: '/uploads/1.jpg', width: null, height: null, alt: '', caption: '', size: 'text', large: false } },
      ],
    });
    expect(fe.legacyToPostDoc('', [])).toEqual(fe.emptyPostDoc());
  });

  it('저장할 문서 — 올리는 중인 사진(src 없음)과 화면 전용 uploadId 를 뺀다', () => {
    const doc = {
      type: 'doc' as const,
      content: [
        { type: 'figure', attrs: { src: null, uploadId: 'u1' } },
        { type: 'figure', attrs: { src: '/uploads/a.jpg', uploadId: 'u2', caption: 'x' } },
        { type: 'gallery', attrs: { layout: 'row', items: [{ src: null, uploadId: 'u3' }, { src: '/uploads/b.jpg', uploadId: 'u4' }] } },
        { type: 'gallery', attrs: { items: [{ src: null, uploadId: 'u5' }] } },
      ],
    };
    const out = fe.savableDoc(doc);
    expect(out.content).toEqual([
      { type: 'figure', attrs: { src: '/uploads/a.jpg', caption: 'x' } },
      { type: 'gallery', attrs: { layout: 'row', items: [{ src: '/uploads/b.jpg' }] } },
    ]);
    expect(fe.pendingImageCount(doc)).toBe(3);
    expect(fe.savableDoc({ type: 'doc', content: [{ type: 'figure', attrs: { src: null } }] })).toEqual(fe.emptyPostDoc());
  });

  it('글·사진·빈 문서', () => {
    const doc = { type: 'doc' as const, content: [{ type: 'heading', attrs: { level: 2 }, content: [t('제목')] }, { type: 'figure', attrs: { src: '/a.jpg', caption: '설명' } }, { type: 'paragraph', content: [t('본문')] }, { type: 'youtube', attrs: { videoId: 'x' } }] };
    expect(fe.postDocText(doc)).toBe('제목\n\n본문');
    expect(fe.postDocImages(doc).map((i) => i.src)).toEqual(['/a.jpg']);
    expect(fe.postDocMediaCount(doc)).toBe(2);
    expect(fe.isEmptyPostDoc(fe.emptyPostDoc())).toBe(true);
    expect(fe.isEmptyPostDoc({ content: [{ type: 'figure', attrs: { src: '/a.jpg' } }] })).toBe(false);
  });

  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10', 'dQw4w9WgXcQ'],
    ['youtu.be/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://m.youtube.com/embed/dQw4w9WgXcQ?x=1', 'dQw4w9WgXcQ'],
    ['dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://vimeo.com/123', null],
    ['https://youtube.com/watch?v=short', null],
    ['javascript:alert(1)', null],
  ])('유튜브 %s → %s', (url, id) => {
    expect(fe.parseYoutubeId(url)).toBe(id);
  });

  it.each([
    ['artlink.cc/exhibitions/3', 'https://artlink.cc/exhibitions/3'],
    ['/exhibitions/3', '/exhibitions/3'],
    ['a@b.cc', 'mailto:a@b.cc'],
    ['javascript:alert(1)', null],
    ['//evil.example', null],
    ['  ', null],
  ])('링크 입력 %s → %s', (raw, want) => {
    expect(fe.normalizeLinkInput(raw)).toBe(want);
  });
});

describe('사진 배치', () => {
  it('줄 나누기 — 고르게, 앞줄이 하나 더', () => {
    expect(balancedRows(7, 3)).toEqual([3, 2, 2]);
    expect(balancedRows(4, 3)).toEqual([2, 2]);
    expect(balancedRows(5, 4)).toEqual([3, 2]);
    expect(balancedRows(0, 3)).toEqual([]);
    expect(galleryRows([1, 2, 3, 4], 'row')).toEqual([[1, 2, 3, 4]]);
    expect(galleryRows([1, 2, 3, 4], 'grid')).toEqual([[1, 2], [3, 4]]);
    expect(galleryRows([1, 2, 3], 'slide')).toEqual([[1, 2, 3]]);
  });

  it('비율 — 모르면 4:3, 너무 길쭉한 건 묶는다', () => {
    expect(imageRatio({ width: 2000, height: 1000 })).toBe(2);
    expect(imageRatio({})).toBeCloseTo(4 / 3);
    expect(imageRatio({ width: 10000, height: 100 })).toBe(4);
  });

  it('글쓰기로 올린 사진은 srcset(t800·t1280·원본, 실제 폭 이하), 옛 사진은 t800 → 원본', () => {
    const big = imageSources({ src: '/uploads/1762000000000-1.jpg', width: 2000, height: 1500, large: true })!;
    expect(big.srcSet).toBe('/uploads/t800/1762000000000-1.jpg 800w, /uploads/t1280/1762000000000-1.jpg 1280w, /uploads/1762000000000-1.jpg 2000w');
    expect(big.fallback).toBe('/uploads/1762000000000-1.jpg');
    const small = imageSources({ src: '/uploads/1762000000000-2.jpg', width: 600, height: 400, large: true })!;
    expect(small.srcSet).toBe('/uploads/t800/1762000000000-2.jpg 600w');
    const legacy = imageSources({ src: 'https://img.artlink.cc/artlink/1762000000000-3.jpg', width: null, height: null })!;
    expect(legacy.srcSet).toBeUndefined();
    expect(legacy.src).toBe('https://img.artlink.cc/artlink/t800/1762000000000-3.jpg');
    expect(variantUrl('/uploads/a.jpg?x=1', 't1280')).toBe('/uploads/t1280/a.jpg?x=1');
  });

  it('sizes — 본문 680 · 넓게 1040 · 화면 폭', () => {
    expect(sizesFor('text')).toBe('(min-width: 740px) 680px, 100vw');
    expect(sizesFor('wide', 2)).toBe('(min-width: 1100px) 520px, 50vw');
    expect(sizesFor('full')).toBe('100vw');
  });
});

describe('사진 크기 직접 정하기 (2026-12-29)', () => {
  it('★ 고른 폭 → 저장할 값: 범위 안으로 · 본문 폭과 넓게 근처는 그 크기에 붙는다 · 모음은 320 부터', () => {
    expect(pickMediaWidth('figure', 408.4)).toEqual({ size: 'text', displayWidth: 408 });
    expect(pickMediaWidth('figure', 20)).toEqual({ size: 'text', displayWidth: 160 });
    expect(pickMediaWidth('gallery', 20)).toEqual({ size: 'text', displayWidth: 320 });
    for (const px of [672, 680, 688]) expect(pickMediaWidth('figure', px)).toEqual({ size: 'text', displayWidth: null });
    expect(pickMediaWidth('figure', 690)).toEqual({ size: 'text', displayWidth: 690 });
    for (const px of [1032, 1040, 5000]) expect(pickMediaWidth('figure', px)).toEqual({ size: 'wide', displayWidth: null });
    // 창이 좁아도 끝까지 끌면 '넓게' · 본문 폭도 안 나오는 창에서는 본문 폭
    expect(pickMediaWidth('figure', 2000, 900)).toEqual({ size: 'wide', displayWidth: null });
    expect(pickMediaWidth('figure', 850, 900)).toEqual({ size: 'text', displayWidth: 850 });
    expect(pickMediaWidth('figure', 2000, 600)).toEqual({ size: 'text', displayWidth: null });
  });

  it('★ 손잡이는 손이 움직인 만큼만(1:1) · 1% 씩 · 살짝 떨린 건 무시한다 — 2배로 되돌리면 "너무 민감하다"', () => {
    for (const dx of [-300, -136, -40, 60, 200]) expect(Math.abs(dragMediaWidth(680, dx) - (680 + dx))).toBeLessThanOrEqual(3.5);
    for (const dx of [-2, 0, 2]) expect(dragMediaWidth(413, dx)).toBe(413);
    const seen = new Set(Array.from({ length: 69 }, (_, i) => dragMediaWidth(408, i)));
    expect(seen.size).toBeLessThanOrEqual(11);   // 68px 끄는 동안 열 번쯤만 바뀐다
  });

  it('★ 휴대폰 막대 — 칸이 30 을 넘지 않고, 모든 칸이 저장 → 다시 열어도 같은 칸이다 · 끝은 넓게 · 100 은 본문 폭', () => {
    for (const kind of ['figure', 'gallery'] as const) {
      const min = MEDIA_SLIDER.min(kind);
      expect((MEDIA_SLIDER.max - min) / MEDIA_SLIDER.step).toBeLessThanOrEqual(30);
      for (let v = min; v <= MEDIA_SLIDER.max; v += MEDIA_SLIDER.step) expect(sliderPercent(pickMediaWidth(kind, percentWidth(v)))).toBe(v);
    }
    expect(pickMediaWidth('figure', percentWidth(MEDIA_SLIDER.max))).toEqual({ size: 'wide', displayWidth: null });
    expect(pickMediaWidth('figure', percentWidth(100))).toEqual({ size: 'text', displayWidth: null });
  });

  it('칸의 클래스·이름·받을 사진 크기', () => {
    expect(mediaBox({ size: 'text', displayWidth: 408 })).toEqual({ className: 'size-text has-width', width: '408px' });
    expect(mediaBox({ size: 'wide' })).toEqual({ className: 'size-wide', width: null });
    expect(mediaBox({})).toEqual({ className: 'size-text', width: null });
    expect([{ displayWidth: 408 }, { size: 'wide' as const }, { size: 'full' as const }, {}].map(mediaSizeName)).toEqual(['60%', '넓게', '화면 폭', '본문 폭']);
    expect(sizesFor('text', 1, 408)).toBe('(min-width: 468px) 408px, 100vw');
    expect(sizesFor('text', 2, 800)).toBe('(min-width: 860px) 400px, 50vw');
  });

  it('안 정한 크기는 저장할 문서에 싣지 않는다', () => {
    const doc = (displayWidth: number | null) => ({ type: 'doc' as const, content: [
      { type: 'figure', attrs: { src: '/uploads/a.jpg', size: 'text', displayWidth } },
      { type: 'gallery', attrs: { items: [{ src: '/uploads/b.jpg' }], size: 'text', displayWidth } },
    ] });
    expect(fe.savableDoc(doc(null)).content.map((n) => 'displayWidth' in n.attrs!)).toEqual([false, false]);
    expect(fe.savableDoc(doc(400)).content.map((n) => n.attrs!.displayWidth)).toEqual([400, 400]);
  });
});
