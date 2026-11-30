/**
 * 아트디렉션 층 — 작품 분석 · 디자인 방향 · 페이지 전략.
 *
 * 렌더 결과(그림)는 브라우저 하니스가 재고(`scratchpad/pf/`, `qa.mjs`), 여기서는
 * **순수 함수의 계약**을 잠근다: 무엇이 몇 장 나오는가 · 어떤 배치를 고르는가 ·
 * 추천이 결정적인가 · 방향의 색이 읽히는가.
 */
import { describe, it, expect } from 'vitest';
import {
  parseAspect, parseAreaCm2, orientationOf, artworkFacts, analyzePortfolio,
} from '../lib/artworkAnalysis';
import { DESIGN_DIRECTIONS, recommendDirections, directionByKey } from '../lib/portfolioDirection';
import { contrast, BACKGROUNDS, TEXTS, ACCENTS } from '../lib/portfolioColors';
import {
  balancedSplit, planWorkPages, buildPortfolioPages, normalizePdfDesign, themeById, WORKS_PER_PAGE,
  type PortfolioBookData, type PortfolioPage,
} from '../lib/portfolioFormats';
import { planRecipe, recipeKey, type RecipeEnv, type RecipeKey } from '../lib/portfolioRecipes';
import type { PortfolioImage } from '../types';

const img = (p: Partial<PortfolioImage>): PortfolioImage =>
  ({ id: p.id ?? Math.random(), url: p.url ?? `https://x/${p.id ?? 0}.jpg`, order: 0, ...p }) as PortfolioImage;
const works = (n: number, p: Partial<PortfolioImage> = {}) =>
  Array.from({ length: n }, (_, i) => img({ id: i + 1, series: 'S', ...p }));

describe('작품 분석 — 비율', () => {
  it('실치수에서 비율·면적을 읽는다 — 문자열은 세로×가로(관례, 2026-09-16)', () => {
    expect(parseAspect('90.9×72.7 cm')).toBeCloseTo(0.8, 2);      // 세로 90.9 · 가로 72.7 → 세로 그림
    expect(parseAspect('57.0 x 116.8 cm')).toBeCloseTo(2.05, 2);  // 세로 57 · 가로 116.8 → 파노라마
    expect(parseAreaCm2('100×80 cm')).toBe(8000);
  });

  it('못 읽거나 말이 안 되는 값은 null (오타를 배치 근거로 삼지 않는다)', () => {
    expect(parseAspect('대략 100호')).toBeNull();
    expect(parseAspect('1000×1 cm')).toBeNull(); // 비율 1000 — 파노라마도 이렇지 않다
    expect(parseAspect(null)).toBeNull();
  });

  it('방향 판정 — 정사각은 ±8% 폭', () => {
    expect(orientationOf(0.8)).toBe('portrait');
    expect(orientationOf(1.0)).toBe('square');
    expect(orientationOf(1.05)).toBe('square');
    expect(orientationOf(1.5)).toBe('landscape');
  });

  it('⚠️ 배치 비율은 **사진 실측이 실치수보다 우선**한다 (지면에 놓이는 건 사진이라 안 그러면 회색 여백이 생긴다)', () => {
    const a = img({ url: 'u', sizeText: '100×100 cm' });
    expect(artworkFacts(a).aspect).toBe(1);                       // 실측 없으면 실치수
    expect(artworkFacts(a, { u: 1.5 }).aspect).toBe(1.5);         // 실측이 있으면 실측
    expect(artworkFacts(a, { u: 1.5 }).aspectFrom).toBe('image');
    expect(artworkFacts(a).areaCm2).toBe(10000);                  // 면적(위계)은 실치수 그대로
  });

  it('비율을 하나도 모르면 전부 정사각으로 본다 (옛 동작 = 안전한 폴백)', () => {
    const c = analyzePortfolio({ images: works(4) });
    expect(c.mix.square).toBe(1);
    expect(c.aspectKnown).toBe(0);
  });

  it('포트폴리오 성격을 집계한다', () => {
    const c = analyzePortfolio({
      images: [
        img({ id: 1, sizeText: '100×50 cm', title: '가', description: '설명입니다'.repeat(6) }),   // 세로 100 → portrait
        img({ id: 2, sizeText: '50×100 cm' }),                                                    // 세로 50 → landscape
        img({ id: 3, sizeText: '80×80 cm', title: '나' }),
      ],
      statement: '작가노트', biography: '', careerCount: 0,
    });
    expect(c.works).toBe(3);
    expect(c.mix.portrait).toBeCloseTo(1 / 3, 2);
    expect(c.mix.landscape).toBeCloseTo(1 / 3, 2);
    expect(c.captioned).toBeCloseTo(1, 2);   // 셋 다 제목 또는 크기가 있다
    expect(c.described).toBeCloseTo(1 / 3, 2);
    expect(c.hasStatement).toBe(true);
    expect(c.hasBiography).toBe(false);
    expect(c.aspectSpread).toBeGreaterThan(0);
  });
});

describe('디자인 방향', () => {
  it('⚠️ 모든 방향의 글자색·강조색이 배경 대비 4.5:1 을 넘는다 (추천이 곧 약속이다)', () => {
    const hex = (list: typeof BACKGROUNDS, k: string) => list.find((s) => s.key === k)?.hex;
    for (const d of DESIGN_DIRECTIONS) {
      const bg = hex(BACKGROUNDS, d.design.bg!)!;
      const ink = hex(TEXTS, d.design.ink!)!;
      expect(bg, d.key).toBeTruthy();
      expect(contrast(ink, bg), `${d.key} 글자색`).toBeGreaterThanOrEqual(4.5);
      if (d.design.accent !== 'mono') {
        const ac = hex(ACCENTS, d.design.accent!)!;
        expect(contrast(ac, bg), `${d.key} 강조색`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('방향마다 실제로 다른 값을 준다 (이름만 다른 같은 디자인 금지) — 표지는 여섯 다 다르다', () => {
    const sig = DESIGN_DIRECTIONS.map((d) => JSON.stringify([d.design.bg, d.design.font, d.design.page, d.design.coverLayout, d.design.worksLayout]));
    expect(new Set(sig).size).toBe(DESIGN_DIRECTIONS.length);
    expect(new Set(DESIGN_DIRECTIONS.map((d) => d.design.coverLayout)).size).toBe(6);
  });

  it('⚠️ 방향이 정하지 않는 것 — 작품 설명 싣기 · 이름 · 연락처(카드를 누를 때마다 바뀌면 안 된다)', () => {
    for (const d of DESIGN_DIRECTIONS) for (const k of ['desc', 'nameSource', 'contact', 'cvShow', 'showPrice', 'captionStyle'] as const) {
      expect(k in d.design, `${d.key} ${k}`).toBe(false);
    }
  });

  it('추천은 3개이고 **같은 입력이면 같은 순서** (§31 결정적)', () => {
    const c = analyzePortfolio({ images: works(20, { title: '가', sizeText: '50×70 cm' }) });
    const a = recommendDirections(c).map((r) => r.direction.key);
    const b = recommendDirections(c).map((r) => r.direction.key);
    expect(a).toHaveLength(3);
    expect(a).toEqual(b);
  });

  it('추천이 포트폴리오 속성을 실제로 반영한다 — 작품이 많으면 모아보기, 적으면 안 나온다', () => {
    const many = recommendDirections(analyzePortfolio({ images: works(30) })).map((r) => r.direction.key);
    const few = recommendDirections(analyzePortfolio({ images: works(4) })).map((r) => r.direction.key);
    expect(many).toContain('collection');
    expect(few).not.toContain('collection');
  });

  it('가로 작품이 많으면 가로 지면 방향을 추천한다', () => {
    const c = analyzePortfolio({ images: works(12, { sizeText: '60×120 cm' }) });   // 세로 60 · 가로 120
    const keys = recommendDirections(c).map((r) => r.direction.key);
    expect(keys).toContain('artwork');
    expect(directionByKey('artwork')!.design.page).toBe('a4-landscape');
  });

  it('★ 작품 정보가 없는 책은 갤러리 도록에서 시작한다 — 미니멀은 작품을 작게 두므로 캡션 없는 책의 첫 모습으로 맞지 않다(2026-11-30)', () => {
    for (const n of [1, 2, 4, 7, 10, 14]) for (const size of ['72.7×60.6 cm', '60×60 cm']) {
      // 크기만 적힌 작품은 캡션이 있는 것으로 세므로 비율은 사진 크기로 준다
      const [h, w] = size.split('×').map((x) => parseFloat(x));
      const list = works(n, { width: Math.round(w! * 20), height: Math.round(h! * 20) });
      const first = recommendDirections(analyzePortfolio({ images: list }))[0]!.direction.key;
      expect(first, `${n}점 ${size}`).toBe('gallery');
    }
    // 작품이 많으면 모아보기, 가로 작품이 많으면 작품 우선, 글이 많으면 에디토리얼
    expect(recommendDirections(analyzePortfolio({ images: works(24, { width: 1000, height: 1000 }) }))[0]!.direction.key).toBe('collection');
    const wideWorks = works(6, { width: 1600, height: 900 });
    expect(recommendDirections(analyzePortfolio({ images: wideWorks, aspects: Object.fromEntries(wideWorks.map((w) => [w.url, 16 / 9])) }))[0]!.direction.key).toBe('artwork');
    const told = works(12, { title: '가', width: 1200, height: 1500, description: '긴 설명입니다. '.repeat(12) });
    expect(recommendDirections(analyzePortfolio({ images: told, statement: '노트', aspects: Object.fromEntries(told.map((w, i) => [w.url, i % 2 ? 0.7 : 1.5])) }))[0]!.direction.key).toBe('editorial');
  });

  it('추천에는 이유가 붙는다 (§25 왜 이 방향인지 말한다)', () => {
    const recs = recommendDirections(analyzePortfolio({ images: works(30) }));
    for (const r of recs) expect(r.why.length).toBeGreaterThan(5);
  });
});

describe('페이지 전략 — 균형 분할', () => {
  it('⚠️ 고아 페이지를 만들지 않는다 (7점을 6점씩 → 6+1 이 아니라 4+3)', () => {
    expect(balancedSplit(7, 6)).toEqual([4, 3]);
    expect(balancedSplit(13, 6)).toEqual([5, 4, 4]);
    expect(balancedSplit(8, 6)).toEqual([4, 4]);
  });

  it('남는 게 넉넉하면 꽉 찬 페이지를 지킨다 (11점@6 → 6+5)', () => {
    expect(balancedSplit(11, 6)).toEqual([6, 5]);
    expect(balancedSplit(12, 6)).toEqual([6, 6]);
  });

  it('나눌 게 없으면 그대로', () => {
    expect(balancedSplit(0, 4)).toEqual([]);
    expect(balancedSplit(3, 4)).toEqual([3]);
    expect(balancedSplit(5, 1)).toEqual([1, 1, 1, 1, 1]);
  });

  it('합계는 언제나 보존된다 (작품이 사라지지 않는다)', () => {
    for (let n = 1; n <= 40; n++) {
      for (const per of [1, 2, 3, 4, 6]) {
        const s = balancedSplit(n, per);
        expect(s.reduce((a, b) => a + b, 0), `${n}@${per}`).toBe(n);
        expect(Math.max(...s), `${n}@${per}`).toBeLessThanOrEqual(per);
      }
    }
  });
});

describe('페이지 전략 — 자동 편집', () => {
  const auto = normalizePdfDesign({ auto: true });
  const manual = (worksLayout: string) => normalizePdfDesign({ worksLayout, auto: false });

  it('수동이면 고른 배치 하나로만 만든다 (§32 사용자 의도 존중)', () => {
    const plans = planWorkPages(works(9), manual('grid'));
    expect(new Set(plans.map((p) => p.composition))).toEqual(new Set(['grid']));
  });

  it('수동이어도 **분할은 균형 있게** 한다 (남은 1점이 혼자 한 장을 먹지 않게)', () => {
    const plans = planWorkPages(works(7), manual('index'));
    expect(plans.map((p) => p.items.length)).toEqual([4, 3]);
  });

  it('자동이면 같은 구성이 계속 반복되지 않는다', () => {
    const plans = planWorkPages(works(30), auto, 30);
    const kinds = plans.map((p) => p.composition);
    // 같은 구성이 3장 넘게 연달아 오지 않는다
    let run = 1, max = 1;
    for (let i = 1; i < kinds.length; i++) { run = kinds[i] === kinds[i - 1] ? run + 1 : 1; max = Math.max(max, run); }
    expect(max).toBeLessThanOrEqual(3);
    expect(new Set(kinds).size).toBeGreaterThan(1);
  });

  it('작품이 적으면 자동도 한 점씩 크게 (넉넉하게)', () => {
    const plans = planWorkPages(works(5), auto, 5);
    expect(plans.every((p) => p.composition === 'hero')).toBe(true);
  });

  it('⚠️ 밀도는 **전체 작품 수**로 정한다 — 시리즈만 보면 27점이 전부 같은 구성이 된다', () => {
    const asSeries = planWorkPages(works(6), auto, 6).map((p) => p.composition);
    const asPartOfBig = planWorkPages(works(6), auto, 30).map((p) => p.composition);
    expect(asSeries.every((c) => c === 'hero')).toBe(true);
    expect(asPartOfBig.every((c) => c === 'hero')).toBe(false);
  });

  it('작품 수가 보존된다 (어떤 조합에서도 한 점도 잃지 않는다)', () => {
    for (const n of [1, 2, 3, 5, 7, 9, 13, 27, 30]) {
      for (const d of [auto, manual('hero'), manual('duo'), manual('grid'), manual('index'), manual('feature')]) {
        const plans = planWorkPages(works(n), d, n);
        expect(plans.reduce((s, p) => s + p.items.length, 0), `${n} / ${d.worksLayout}/${d.auto}`).toBe(n);
        for (const p of plans) expect(p.items.length).toBeLessThanOrEqual(WORKS_PER_PAGE[p.composition]);
      }
    }
  });
});

describe('작품 비율이 배치에 반영된다', () => {
  const mk = (aspects: Record<string, number>, n: number): PortfolioBookData => ({
    user: { name: '작가' },
    images: Array.from({ length: n }, (_, i) => img({ id: i + 1, url: `u${i}`, series: 'S' })),
    aspects,
    seriesInfo: [],
  });
  /** 그 쪽에 놓인 작품들의 크기 */
  const boxes = (html: string) => [...html.matchAll(/flex:0 0 auto;width:(\d+)px;height:(\d+)px;display:flex;align-items:center;justify-content:center"><img/g)]
    .map((m) => ({ w: Number(m[1]), h: Number(m[2]) }));
  /** 격자 줄의 칸 높이 */
  const cells = (html: string) => [...html.matchAll(/min-width:0"><div style="height:(\d+)px;display:flex;align-items:flex-end/g)].map((m) => Number(m[1]));

  it('세로 그림과 가로 그림은 **다른 폭**을 받는다 (같은 칸에 우겨넣지 않는다)', () => {
    const d = mk({ u0: 0.7, u1: 1.6 }, 2);
    const html = buildPortfolioPages(d, themeById('archive'), { design: { worksLayout: 'duo', auto: false } })
      .find((p) => p.label === 'S')!.html;
    const b = boxes(html);
    expect(b).toHaveLength(2);
    expect(b[1]!.w).toBeGreaterThan(b[0]!.w * 1.5);            // 가로 그림이 훨씬 넓다
    for (const [i, r] of [0.7, 1.6].entries()) expect(b[i]!.w / b[i]!.h).toBeCloseTo(r, 1);   // 비율 그대로
  });

  it('한 행의 작품은 **같은 높이**다 (아래 선이 맞는다)', () => {
    const d = mk({ u0: 0.7, u1: 1.6, u2: 1.0, u3: 0.9 }, 4);
    const html = buildPortfolioPages(d, themeById('archive'), { design: { worksLayout: 'grid', auto: false } })
      .find((p) => p.label === 'S')!.html;
    const hs = boxes(html).map((x) => x.h);
    expect(hs.length).toBe(4);
    expect(new Set(hs).size).toBeLessThanOrEqual(2); // 2행이므로 행마다 하나씩
    expect(Math.max(...hs) - Math.min(...hs)).toBeLessThanOrEqual(2);
  });

  it('⚠️ 칸 높이의 기준은 **책 전체** — 같은 조건이면 쪽마다 같고, 유난히 긴 제목 하나는 그 쪽만 줄인다', () => {
    // 세로로 긴 작품(0.5)이라 칸 높이가 **높이 예산**에서 정해진다 — 캡션 예약의 영향이 보이는 조건.
    const perPage = (imgs: PortfolioImage[]) =>
      buildPortfolioPages(
        { user: { name: '작가' }, images: imgs, seriesInfo: [],
          aspects: Object.fromEntries(imgs.map((w) => [w.url, 0.5])) },
        themeById('archive'), { design: { worksLayout: 'grid', auto: false, worksCaption: 'below', worksIndex: false } },
      ).filter((pg) => pg.label === 'S').map((pg) => Math.max(...cells(pg.html)));
    const LONG = '이름 없는 정원에서 보낸 아주 긴 여름날의 오후와 그 뒤의 이야기';
    const plain = Array.from({ length: 12 }, (_, i) => img({ id: i + 1, url: `u${i}`, series: 'S', title: '짧은 제목', medium: '캔버스에 유채' }));
    const one = plain.map((w, i) => (i === 0 ? { ...w, title: LONG } : w));
    const all = plain.map((w) => ({ ...w, title: LONG }));
    const a = perPage(plain), b = perPage(one), c = perPage(all);
    expect(a.length).toBeGreaterThan(1);
    expect(new Set(a).size, '같은 조건이면 쪽마다 칸 높이가 같다').toBe(1);
    expect(b[0]!, '긴 제목이 있는 쪽은 줄어든다(넘치지 않게)').toBeLessThan(a[0]!);
    expect(b.slice(1), '다른 쪽은 그대로').toEqual(a.slice(1));
    expect(new Set(c).size, '모두 길면 모든 쪽이 함께').toBe(1);
    expect(c[0]!).toBeLessThan(a[0]!);
  });

  it('비율을 몰라도 페이지가 나온다 (측정 전에도 문서는 만들어진다)', () => {
    const d = mk({}, 4);
    const pages = buildPortfolioPages(d, themeById('archive'), { design: { worksLayout: 'grid', auto: false } });
    expect(pages.some((p) => p.label === 'S')).toBe(true);
  });
});

describe('페이지 성격 표시 (kind/works) — 전체 구성 보기·안내의 근거', () => {
  const d: PortfolioBookData = {
    // 연락처는 **적을 것이 있을 때만** 실린다(2026-10-03) — 그래서 이메일을 준다
    user: { name: '작가', email: 'artist@example.com' }, statement: '노트', biography: '약력',
    career: { artFair: [], solo: [{ year: '2025', content: '개인전' }], group: [] },
    seriesInfo: [{ name: 'S', note: '시리즈 소개' }],
    images: works(9, { title: '작품' }),
  };

  it('표지·글·작품·CV·연락처가 모두 표시된다', () => {
    const pages = buildPortfolioPages(d, themeById('archive'));
    expect(pages[0]!.kind).toBe('cover');
    expect(pages[pages.length - 1]!.contact).toBe(true);      // 연락처는 약력 쪽 아래(연락처만 있는 빈 장을 만들지 않는다)
    expect(pages.some((p) => p.kind === 'works')).toBe(true);
    expect(pages.some((p) => p.kind === 'cv')).toBe(true);
    expect(pages.filter((p) => p.kind === 'works').every((p) => (p.works ?? 0) > 0)).toBe(true);
  });

  it('실린 작품 수의 합이 실제 작품 수와 같다 (빠뜨리거나 겹치지 않는다)', () => {
    for (const design of [{ auto: true }, { worksLayout: 'grid', auto: false }, { worksLayout: 'index', auto: false }]) {
      const pages = buildPortfolioPages(d, themeById('archive'), { design });
      expect(pages.reduce((s, p) => s + (p.works ?? 0), 0), JSON.stringify(design)).toBe(9);
    }
  });
});

/**
 * 디자인마다 제 배치(2026-11-30) — 예전엔 여섯 디자인이 표지·색·글꼴만 달랐고 2쪽부터 모두 같았다('모아보기' 를 골라도 모이지 않았다).
 * 무엇을 어느 쪽에 놓는가는 `portfolioRecipes.ts` 한 곳이 정하고, 그리는 쪽은 그 결과를 그릴 뿐이다.
 */
describe('디자인의 배치 레시피', () => {
  /** 작품 하나 = [비율, 설명이 있는가] */
  type W = { r: number; d?: boolean; t?: boolean };
  const env = (o: Partial<RecipeEnv<W>> & { total?: number } = {}): RecipeEnv<W> => ({
    portrait: true, total: 12, opened: false,
    aspect: (a) => a.r, described: (a) => !!a.d, hasText: (a) => a.t !== false,
    rowsFit: () => true, pairFit: () => true, bleedFit: () => false, group: 'grid', ...o,
  });
  const L: W = { r: 1.5 }, U: W = { r: 0.8 }, S: W = { r: 1.15 };
  const kinds = (key: RecipeKey, items: W[], e = env()) => planRecipe(key, items, e).map((p) => `${p.composition}${p.items.length}`);
  const KEYS: RecipeKey[] = ['base', 'gallery', 'minimal', 'editorial', 'artwork', 'dark', 'collection'];

  it('모르는 디자인·고르지 않은 옛 책은 base', () => {
    expect(recipeKey(null)).toBe('base');
    expect(recipeKey('nope')).toBe('base');
    for (const d of DESIGN_DIRECTIONS) expect(recipeKey(d.key)).toBe(d.key);
  });

  it('★ 어느 레시피든 순서를 바꾸지 않고 한 점도 잃지 않는다 · 정원을 넘지 않는다', () => {
    const mix: W[] = Array.from({ length: 23 }, (_, i) => [L, U, S, { r: 1.5, d: true }, { r: 0.7, d: true }][i % 5]!).map((w) => ({ ...w }));
    for (const key of KEYS) for (const portrait of [true, false]) for (const n of [0, 1, 2, 3, 4, 5, 9, 14, 23]) for (const total of [n, 40]) {
      const list = mix.slice(0, n);
      const plan = planRecipe(key, list, env({ portrait, total }));
      expect(plan.flatMap((p) => p.items), `${key} ${n}`).toEqual(list);
      for (const p of plan) expect(p.items.length, `${key} ${p.composition}`).toBeLessThanOrEqual(WORKS_PER_PAGE[p.composition]);
    }
  });

  it('★ 설명이 있는 작품은 설명을 실을 수 있는 구성에만 — 여러 점 격자·크게+작게에 넣지 않는다', () => {
    const mix: W[] = Array.from({ length: 20 }, (_, i) => ({ r: [1.5, 0.8, 1.15][i % 3]!, d: i % 4 !== 1 }));
    for (const key of KEYS) for (const portrait of [true, false]) for (const total of [8, 14, 24, 40]) {
      for (const p of planRecipe(key, mix, env({ portrait, total }))) {
        if (p.items.some((w) => w.d)) expect(['hero', 'rows', 'pair', 'bleed'], `${key}/${portrait}/${total} ${p.composition}`).toContain(p.composition);
      }
    }
  });

  it('갤러리 도록·미니멀은 한 점씩 · 작품 우선은 지면 끝까지 한 점씩', () => {
    expect(kinds('gallery', [L, L, U, S])).toEqual(['hero1', 'hero1', 'hero1', 'hero1']);
    expect(kinds('minimal', [L, L, U])).toEqual(['hero1', 'hero1', 'hero1']);
    expect(kinds('artwork', [L, U, S])).toEqual(['bleed1', 'bleed1', 'bleed1']);
    // 파노라마가 이어지고 자리가 되면 한 쪽에 둘(둘 다 지면 끝까지) — 세로 용지에서만
    expect(kinds('artwork', [L, L, L, U], env({ bleedFit: () => true }))).toEqual(['bleed2', 'bleed1', 'bleed1']);
    expect(kinds('artwork', [L, L], env({ bleedFit: () => true, portrait: false }))).toEqual(['bleed1', 'bleed1']);
  });

  it('모아보기는 정말 모은다 — 세로 용지 12점 = 네 점씩, 18점부터 여섯 점씩. 설명이 있으면 그림 옆에 글', () => {
    expect(kinds('collection', Array.from({ length: 12 }, () => U))).toEqual(['grid4', 'grid4', 'grid4']);
    expect(kinds('collection', Array.from({ length: 18 }, () => U), env({ total: 18 }))).toEqual(['index6', 'index6', 'index6']);
    expect(kinds('collection', [{ r: 0.8, d: true }, { r: 0.8, d: true }, U, U, U, U])).toEqual(['rows2', 'grid4']);
    // 설명을 띄엄띄엄 쓴 책도 한 점씩만 남지 않는다 — 사이에 낀 한 점은 설명 있는 작품과 한 쪽에
    const D: W = { r: 0.8, d: true };
    expect(kinds('collection', [D, U, D, U, D, U])).toEqual(['rows2', 'rows2', 'rows2']);
    expect(kinds('collection', [U, D, U, D])).toEqual(['rows2', 'rows2']);
    // 적을 글이 없는 한 점은 옆 칸이 통째로 비므로 묶지 않는다
    expect(kinds('collection', [D, { r: 0.8, t: false }, D])).toEqual(['hero1', 'hero1', 'hero1']);
    // 설명 없는 작품이 둘 넘게 이어지면 모은다
    expect(kinds('collection', [D, U, U, U, U, D])).toEqual(['hero1', 'grid4', 'hero1']);
  });

  it('에디토리얼 — 첫 점은 크게, 그다음 그림 옆에 글(둘씩). 적을 글이 하나도 없는 책에는 [그림 | 글] 을 쓰지 않는다', () => {
    expect(kinds('editorial', [U, U, U, U, U])).toEqual(['hero1', 'rows2', 'rows2']);
    expect(kinds('editorial', [U, U, U], env({ opened: true }))).toEqual(['rows2', 'hero1']);
    const bare = Array.from({ length: 5 }, () => ({ r: 0.8, t: false }));
    expect(kinds('editorial', bare)).toEqual(['hero1', 'hero1', 'hero1', 'hero1', 'hero1']);
  });

  it('★ 세로 용지에 가로 작품이 이어지면 한 쪽에 둘씩 — 혼자 놓으면 위아래가 빈다', () => {
    for (const key of ['base', 'editorial', 'dark'] as const) {
      const k = kinds(key, [U, L, L, U], env({ total: 8 }));
      expect(k, key).toContain('pair2');
    }
    // 설명이 있어도 함께 실린다(자리가 되면)
    expect(kinds('dark', [{ r: 1.5, d: true }, { r: 1.5, d: true }])).toEqual(['pair2']);
    // 자리가 안 되면 한 점씩
    expect(kinds('dark', [L, L], env({ pairFit: () => false }))).toEqual(['hero1', 'hero1']);
    // 가로 용지에서는 반대로 세로 작품을 둘씩
    expect(kinds('dark', [U, U, L], env({ portrait: false }))).toEqual(['duo2', 'hero1']);
  });

  it('1.1~1.2 사이(거의 정사각)는 어느 쪽으로도 묶지 않는다', () => {
    expect(kinds('dark', [S, S])).toEqual(['hero1', 'hero1']);
    expect(kinds('dark', [S, S], env({ portrait: false }))).toEqual(['hero1', 'hero1']);
  });

  it('★★ 실제 책 — 여섯 디자인의 속지가 서로 다르다(예전엔 2쪽부터 똑같았다)', () => {
    const shapes = [[1200, 1600], [1600, 1100], [1600, 1000], [1400, 1400]] as const;
    const d: PortfolioBookData = {
      user: { name: '김작가', email: 'a@b.com' }, seriesInfo: [],
      images: Array.from({ length: 12 }, (_, i) => img({ id: i + 1, title: `작품 ${i + 1}`, medium: '캔버스에 유채', sizeText: '100 × 80 cm', year: '2025', width: shapes[i % 4]![0], height: shapes[i % 4]![1] })),
    };
    const of = (key: string): PortfolioPage[] => buildPortfolioPages(d, themeById('archive'), { design: { ...directionByKey(key)!.design, direction: key, auto: true, page: 'a4-portrait', desc: 'full' } });
    const shape = (key: string) => of(key).filter((p) => p.kind === 'works').map((p) => `${p.composition}${p.works}`).join(' ');
    expect(shape('gallery')).toBe(Array(12).fill('hero1').join(' '));
    expect(shape('artwork')).toBe(Array(12).fill('bleed1').join(' '));
    expect(shape('collection')).not.toContain('hero');
    expect(shape('editorial')).toContain('rows2');
    expect(shape('dark')).toContain('pair2');
    expect(new Set(['editorial', 'artwork', 'dark', 'collection', 'gallery'].map(shape)).size).toBe(5);
    // 갤러리와 미니멀은 둘 다 한 점씩이지만 크기가 다르다
    const first = (key: string) => Number(/flex:0 0 auto;width:(\d+)px/.exec(of(key).find((p) => p.kind === 'works')!.html)![1]);
    expect(first('minimal')).toBeLessThan(first('gallery'));
    // 작품 우선 — 가로 작품은 지면 폭 끝까지(1000px). 글이 아래에 안 들어가는 세로 작품만 여백 있는 한 점 쪽으로
    const widths = of('artwork').filter((p) => p.kind === 'works').map((p) => Number(/flex:0 0 auto;width:(\d+)px/.exec(p.html)![1]));
    expect(widths.filter((w) => w === 1000).length).toBeGreaterThanOrEqual(6);
  });
});

describe('크게+작게 — 칸 크기를 쪽 안에서 정한다', () => {
  // ⚠️ 예전엔 세로로 쌓은 칸에 `flex:0 0 <폭>px` 을 주어 그 값이 **높이**가 됐다 — 가로 작품이 큰 자리에 오면 머리말이 사라지고
  //    캡션이 쪽번호와 겹쳤다(직접 고르면 75권 중 22권).
  const build = (aspects: number[], page: string) => buildPortfolioPages({
    user: { name: '작가' }, seriesInfo: [],
    images: aspects.map((r, i) => img({ id: i + 1, series: 'S', title: `작품 ${i + 1}`, medium: '캔버스에 유채', sizeText: '100 × 80 cm', year: '2025', width: Math.round(1500 * Math.sqrt(r)), height: Math.round(1500 / Math.sqrt(r)) })),
  }, themeById('archive'), { design: { worksLayout: 'feature', auto: false, page } }).filter((p) => p.kind === 'works');

  it('★ 어떤 모양의 작품이 와도 그림 + 캡션의 높이가 쪽 안이다', () => {
    const pages = { 'a4-portrait': [1000, 1414], 'a4-landscape': [1414, 1000], wide: [1600, 900] } as const;
    for (const page of Object.keys(pages) as (keyof typeof pages)[]) {
      const [W, H] = pages[page];
      for (const r of [[1.8, 1, 1], [0.5, 1.8, 0.6], [1, 1, 1], [2.6, 0.4, 2.2], [0.7, 0.7, 1.5]]) {
        for (const p of build(r, page)) {
          const b = [...p.html.matchAll(/flex:0 0 auto;width:(\d+)px;height:(\d+)px;display:flex;align-items:center/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
          expect(b.length, `${page} ${r}`).toBe(p.works);
          for (const [w, h] of b) { expect(w, `${page} ${r} 폭`).toBeLessThanOrEqual(W); expect(h, `${page} ${r} 높이`).toBeLessThan(H * 0.86); }
          if (page === 'a4-portrait' && b.length === 3) expect(b[0]![1] + Math.max(b[1]![1], b[2]![1]), `${r}`).toBeLessThan(H * 0.86);
          // 세로로 쌓은 칸에 px 높이를 flex 로 주지 않는다
          expect(p.html).not.toMatch(/flex-direction:column[^"]*"[^>]*><div style="flex:0 0 \d{3,}px/);
        }
      }
    }
  });
});
