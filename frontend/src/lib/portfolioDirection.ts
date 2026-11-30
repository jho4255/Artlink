/**
 * 디자인 방향(Design Direction) — **템플릿 위에 얹는 아트디렉션 층**.
 *
 * ## 왜 만들었나
 * 예전 제작 화면은 표지 20종 · 작품 7종 · 글꼴 6 · 배경 8 · 글자 7 · 강조 7 · 판형 3 …
 * **한 화면에 15개 넘는 저수준 선택지**를 늘어놓았다. 작가는 디자이너가 아니므로
 * "어느 조합이 좋은가"를 스스로 풀어야 했고, 대부분은 기본값 그대로 뽑았다.
 *
 * 방향은 그 조합을 **의도를 가진 한 덩어리**로 묶은 것이다. 하나를 고르면
 * 색·글꼴·표지·**속지의 배치**가 서로 어울리는 값으로 함께 정해진다.
 * 세부 조절은 그대로 남아 있다(§고급) — 없애는 게 아니라 **먼저 좋은 답을 준다**.
 *
 * ## 속지도 방향마다 다르다 (2026-11-30)
 * 예전엔 여섯 방향의 속지가 모두 같았다(표지·색·글꼴만 달랐다). 지금은 `design.direction` 이 배치의 레시피를 고른다(`portfolioRecipes.ts`).
 * 표지도 다섯은 그 방향의 것을 새로 짰다(`portfolioFormats.ts DESIGN_COVERS`) — '에디토리얼'·'다크 룩북' 의 예전 표지는 세로 용지에서 그림이 지면의 10분의 1쯤이었다.
 *
 * ⚠️ 방향이 정하지 않는 것 — **용지**(맨 위에서 따로) · **작품 설명 싣기**([작품] 탭) · 이름·연락처. 카드를 누를 때마다 바뀌면 안 되는 것들이다.
 *
 * ⚠️ 색 조합은 전부 **WCAG 대비 실측으로 걸렀다**(글자·강조 모두 배경 대비 ≥4.5:1).
 *    예: 아이보리+골드는 4.22 라 탈락했고 플럼(7.3)으로 바꿨다. 어두운 배경에서
 *    통과하는 유채색 강조는 **오렌지 하나뿐**이다(레드 2.9 · 골드 2.3 …).
 *    새 방향을 추가하면 반드시 `portfolioColors.contrast()` 로 재 볼 것.
 *
 * ⚠️ 추천은 **실제 포트폴리오 속성**(작품 수·방향·캡션·설명·시리즈)에서 나온다.
 *    근거 없는 추천은 추천이 아니라 무작위다. `why` 는 그 근거를 한 줄로 말한다.
 */
import type { PdfDesign } from '@/lib/portfolioFormats';
import type { PortfolioCharacter } from '@/lib/artworkAnalysis';

export type DirectionKey = 'gallery' | 'minimal' | 'editorial' | 'artwork' | 'dark' | 'collection';

export interface DesignDirection {
  key: DirectionKey;
  /** 화면에 뜨는 이름 */
  name: string;
  /** 성격 한 줄 — 무엇을 위한 방향인가 */
  note: string;
  /** 이 방향이 정하는 값들(나머지는 기본값 유지) */
  design: Partial<PdfDesign>;
}

export const DESIGN_DIRECTIONS: DesignDirection[] = [
  {
    key: 'gallery',
    name: '갤러리 도록',
    note: '한 점씩, 여백 넉넉히. 전시 도록의 문법',
    design: {
      bg: 'ivory', ink: 'charcoal', accent: 'plum', font: 'noto',
      page: 'a4-portrait', coverLayout: 'matted', worksLayout: 'hero',
      worksCaption: 'below', proseAlign: 'left', worksProseAlign: 'left',
    },
  },
  {
    key: 'minimal',
    name: '미니멀',
    note: '한 점씩 작게 두고 비운다. 작품 외에는 최소한만',
    design: {
      bg: 'white', ink: 'black', accent: 'mono', font: 'gowun',
      page: 'a4-portrait', coverLayout: 'quiet', worksLayout: 'hero',
      worksCaption: 'below', proseAlign: 'left', worksProseAlign: 'left',
    },
  },
  {
    key: 'editorial',
    name: '에디토리얼',
    note: '큰 이름, 그림 옆의 글. 글과 작품이 함께 읽힌다',
    design: {
      bg: 'white', ink: 'charcoal', accent: 'red', font: 'myeongjo',
      page: 'a4-portrait', coverLayout: 'headline', worksLayout: 'feature',
      worksCaption: 'left', proseAlign: 'left', worksProseAlign: 'left',
    },
  },
  {
    key: 'artwork',
    name: '작품 우선',
    note: '작품을 지면 끝까지 — 자르지 않고 폭에 꽉',
    design: {
      bg: 'white', ink: 'black', accent: 'mono', font: 'gothic',
      page: 'a4-landscape', coverLayout: 'bleed', worksLayout: 'full',
      worksCaption: 'left', proseAlign: 'left', worksProseAlign: 'left',
    },
  },
  {
    key: 'dark',
    name: '다크 룩북',
    note: '어두운 지면 위에서 색이 살아난다. 화면으로 보여줄 때',
    design: {
      bg: 'ink', ink: 'white', accent: 'orange', font: 'plex',
      page: 'a4-landscape', coverLayout: 'lookbook', worksLayout: 'hero',
      worksCaption: 'below', proseAlign: 'left', worksProseAlign: 'left',
    },
  },
  {
    key: 'collection',
    name: '모아보기',
    note: '네 점·여섯 점씩 정연하게. 작품이 많을 때 한눈에',
    design: {
      bg: 'white', ink: 'charcoal', accent: 'mono', font: 'plex',
      page: 'a4-portrait', coverLayout: 'collage', worksLayout: 'grid',
      worksCaption: 'left', proseAlign: 'left', worksProseAlign: 'left',
    },
  },
];

export const directionByKey = (k?: string | null): DesignDirection | undefined =>
  DESIGN_DIRECTIONS.find((d) => d.key === k);

export interface Recommendation {
  direction: DesignDirection;
  /** 왜 이 방향인가 — 실제 포트폴리오 속성에서 나온 한 줄 */
  why: string;
  /** 정렬용 점수(재현 가능) */
  score: number;
}

/**
 * 포트폴리오 성격 → 추천 방향 3개.
 *
 * 점수는 **결정적**이다 — 같은 포트폴리오면 항상 같은 순서가 나온다(§31).
 * 무작위 다양성을 넣지 않는다.
 */
export function recommendDirections(c: PortfolioCharacter): Recommendation[] {
  const many = c.works >= 16;
  const few = c.works <= 8;
  const landscapeHeavy = c.mix.landscape >= 0.55;
  const portraitHeavy = c.mix.portrait >= 0.5;
  const textRich = c.described >= 0.4 && c.descAvg >= 40;
  const varied = c.aspectSpread >= 0.28;

  const rows: { key: DirectionKey; score: number; why: string }[] = [
    {
      key: 'gallery',
      // 캡션이 채워져 있을수록 도록이 도록다워진다(적을 게 있어야 캡션 자리가 산다).
      // 작품 정보가 없는 책도 여기서 시작한다(+8) — 여백 안에 한 점씩이 사진의 상태(액자·벽이 함께 찍힌 사진)를 가장 덜 탄다
      score: 50 + (c.captioned >= 0.5 ? 22 : c.captioned < 0.4 && !many ? 8 : 0) + (portraitHeavy ? 10 : 0) + (few ? 8 : 0) - (many ? 10 : 0),
      why: c.captioned >= 0.5
        ? `작품 정보를 ${Math.round(c.captioned * 100)}% 채우셨어요. 캡션이 살아나는 구성입니다`
        : '한 점씩 크게 보여주는 가장 무난한 구성입니다',
    },
    {
      key: 'minimal',
      // ⚠️ 작품 정보가 없다고 올리지 말 것(예전 +18). 미니멀의 속지는 이제 **작품을 작게** 두므로(`portfolioRecipes.ts`), 캡션도 없는 책에서는
      //    빈 쪽에 작은 그림만 뜬다 — 처음 디자인이 추천 첫째라 실서버 작가 75명 중 47명이 그 모습으로 시작할 뻔했다(2026-11-30 실물 확인).
      score: 44 + (c.captioned >= 0.5 ? 6 : 0) + (few ? 8 : 0) + (!c.hasStatement ? 4 : 0),
      why: '군더더기 없이 작품과 여백만으로 정리합니다',
    },
    {
      key: 'editorial',
      score: 44 + (textRich ? 24 : 0) + (varied ? 12 : 0) + (c.hasStatement ? 8 : 0),
      why: textRich
        ? '작품 설명을 잘 써두셨어요. 글과 작품을 나란히 읽히게 합니다'
        : varied ? '작품 비율이 제각각이라 크기를 달리한 구성이 어울립니다'
          : '한 점을 크게, 나머지를 작게 — 리듬이 생기는 구성입니다',
    },
    {
      key: 'artwork',
      score: 42 + (landscapeHeavy ? 22 : 0) + (c.captioned < 0.3 ? 12 : 0) + (many ? 6 : 0),
      why: landscapeHeavy
        ? `가로 작품이 ${Math.round(c.mix.landscape * 100)}% 예요. 가로 지면에 꽉 채웁니다`
        : '설명 없이 작품만으로 승부하는 구성입니다',
    },
    {
      key: 'dark',
      score: 36 + (landscapeHeavy ? 10 : 0) + (c.works >= 10 ? 6 : 0),
      why: '화면으로 보여줄 때 색이 가장 진하게 보입니다',
    },
    {
      key: 'collection',
      score: 38 + (many ? 26 : 0) + (c.captioned < 0.4 ? 8 : 0) + (c.seriesCount >= 2 ? 6 : 0) - (few ? 14 : 0),
      why: many
        ? `작품이 ${c.works}점이에요. 한 장에 여러 점씩 모아 쪽수를 줄입니다`
        : '여러 점을 한눈에 훑게 하는 구성입니다',
    },
  ];

  return rows
    // 동점이면 DESIGN_DIRECTIONS 순서 — 같은 입력이면 같은 결과여야 한다
    .map((r, i) => ({ ...r, i }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, 3)
    .map(({ key, score, why }) => ({ direction: directionByKey(key)!, why, score }));
}
