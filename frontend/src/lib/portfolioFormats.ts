/**
 * 작가 포트폴리오 포맷 — 실제 작가들이 쓰는 포트폴리오 4종을 그대로 만들어 주는 엔진.
 *
 * ## 왜 새로 만들었나
 * 기존 `portfolioPdf.ts`(이 커밋에서 삭제)는 A4 세로 **이력서**였다. 약력·경력 다음에 작품을 340px 정사각형으로
 * **크롭해서** 6장씩 붙였다. 실제 작가 포트폴리오(레퍼런스 5종)와 비교하면 세 가지가 결정적으로 달랐다.
 *   1) 작품마다 [제목/재료/크기/연도] 캡션이 있다 — 5종 전부. 없으면 "정보 없는 이미지 더미"로 읽힌다.
 *   2) 작품을 **자르지 않는다**. 중립 배경 위에 원본 비율 그대로 놓는다(회화를 정사각으로 자르는 건 금기).
 *   3) 시리즈 단위로 묶고, 시리즈마다 설명 페이지를 둔다. 표지와 연락처 페이지로 시작·끝을 맺는다.
 *
 * ## 엔진 구조 (operationPdf의 htmlToPdfBlob과 다른 점)
 * `htmlToPdfBlob`은 **긴 세로 한 장**을 렌더해 잘라내는 방식이라 페이지마다 다른 레이아웃을 못 준다.
 * 여기서는 반대로 **페이지 하나 = HTML 하나**를 정확한 판형 크기(px)로 렌더해 1:1로 넣는다.
 * 덕분에 표지·시리즈 표지·작품 페이지가 각각 다른 구성을 가질 수 있고, 미리보기 화면도
 * 같은 HTML을 그대로 축소해 보여주면 되므로 **미리보기와 PDF가 절대 어긋나지 않는다**.
 *
 * ## 이미지
 * `imageSrc()`(= proxied)로 blob: URL을 쓴다. 렌더 전에 반드시 prefetch를 돌려야 네트워크가 0이 된다.
 * 안 하면 페이지 수만큼 프록시 요청이 붙어 "안 끝나는" 상태가 된다(operationPdf 주석 참고).
 */
import { thumbUrl } from '@/components/shared/Thumb';
import { esc, proxied, safeName, triggerDownload } from '@/lib/operationPdf';
import { prefetchImages, recoverFailed } from '@/lib/imageFetch';
import { resolvePalette, bestTextKey, contrast, isBgKey, isTextKey, isAccentKey, mixHex } from '@/lib/portfolioColors';
import {
  artworkTitle, displayYear, hasCaption, hasTitle,
  groupBySeries, normalizeCareer, priceLabel, statusLabel,
} from '@/lib/artwork';
import { artworkFacts } from '@/lib/artworkAnalysis';
import { countLines, faceOfStack, flowText, proseHeight, textWidth, type FlowChunk, type FlowStyle, type TextStyle } from './portfolioMetrics';
import { WORKS_PER_PAGE, balancedSplit, planRecipe, recipeKey, type Composition, type RecipeKey, type WorksLayout } from './portfolioRecipes';
import QRCode from 'qrcode';
import type { CareerEntry, CareerKey, PortfolioImage, PublicPortfolio, SeriesInfo } from '@/types';

export type PortfolioThemeId = 'gallery' | 'studio' | 'story' | 'archive';

export interface PortfolioTheme {
  id: PortfolioThemeId;
  name: string;
  /** 선택 화면에 뜨는 한 줄 스타일 설명 */
  summary: string;
  /** 판형 라벨 (예: 와이드 16:9) */
  sizeLabel: string;
  /** 페이지 픽셀 크기 + PDF mm 크기 */
  page: { w: number; h: number; mmW: number; mmH: number };
  worksPerPage: number;
  bg: string;
  ink: string;
  sub: string;
  accent: string;
  line: string;
  /** 표지·큰 제목용 글꼴 스택 */
  display: string;
  /** 본문 글꼴 스택 (applyDesign 이 넣는다). 없으면 SANS */
  bodyFont?: string;
  /** 제목이 명조 계열인가 — 제목 글자 스타일(굵기·자간) 결정용. applyDesign 이 넣는다 */
  titleSerif?: boolean;
  /** 본문(산문) 정렬 — justify|left|right. applyDesign 이 넣는다. 없으면 left */
  proseAlign?: 'justify' | 'left' | 'right';
}

// 글꼴 프리셋은 웹 작가 홈페이지와 같이 쓰므로 `lib/portfolioFonts.ts` 로 뺐다(2026-09-16). 이름은 그대로 다시 내보낸다.
import { SANS, SERIF, FONT_PRESETS, FONT_BY_KEY, PORTFOLIO_FONT_HREF, type FontKey, type FontPreset } from './portfolioFonts';
export { FONT_PRESETS, PORTFOLIO_FONT_HREF };
export type { FontKey, FontPreset };
// 배치의 이름·정원·나누기는 `portfolioRecipes.ts`(순수 규칙)에 있다. 이름은 그대로 다시 내보낸다.
export { WORKS_PER_PAGE, balancedSplit };
export type { Composition, WorksLayout };

export const PORTFOLIO_THEMES: PortfolioTheme[] = [
  {
    id: 'gallery',
    name: '포맷 A',
    summary: '아이보리 배경에 명조체. 작품 1~2점을 크게',
    sizeLabel: '와이드 16:9',
    page: { w: 1600, h: 900, mmW: 297, mmH: 167 },
    worksPerPage: 2,
    bg: '#EDEBE6', ink: '#2E2A24', sub: '#7A7268', accent: '#8A7350', line: '#D6D2C8',
    display: SERIF,
  },
  {
    id: 'studio',
    name: '포맷 B',
    summary: '차콜·오렌지. 큰 시리즈 제목과 3점 그리드',
    sizeLabel: 'A4 가로',
    page: { w: 1414, h: 1000, mmW: 297, mmH: 210 },
    worksPerPage: 3,
    bg: '#FFFFFF', ink: '#1B1B1F', sub: '#8A8A93', accent: '#FF6A00', line: '#E4E4E8',
    display: SANS,
  },
  {
    id: 'story',
    name: '포맷 C',
    summary: '왼쪽에 작품, 오른쪽에 이야기. 매 장 하단에 연락처',
    sizeLabel: 'A4 가로',
    page: { w: 1414, h: 1000, mmW: 297, mmH: 210 },
    worksPerPage: 1,
    bg: '#FFFFFF', ink: '#1A1A1A', sub: '#8A8A8A', accent: '#c4302b', line: '#E8E8E8',
    display: SANS,
  },
  {
    id: 'archive',
    name: '포맷 D',
    summary: '흰 여백과 얇은 테두리. 명조체 문서형',
    sizeLabel: 'A4 세로',
    page: { w: 1000, h: 1414, mmW: 210, mmH: 297 },
    worksPerPage: 2,
    bg: '#FCFBF9', ink: '#232020', sub: '#8B8580', accent: '#5C5550', line: '#E2DED8',
    display: SERIF,
  },
];

export const themeById = (id?: string | null): PortfolioTheme =>
  PORTFOLIO_THEMES.find((t) => t.id === id) ?? PORTFOLIO_THEMES[0];

// ── 가이드형 디자인: 색(배경·글자·강조) · 표지 · 글꼴 · 판형 · 밀도 · 설명 ──────
// ⚠️ 색은 **높이에 영향이 없어** overflow 위험 0. applyDesign 은 파생 테마만 만들고 레이아웃 코드는 안 건드린다.
/** `a5-portrait` 는 갤러리 도록(부스 툴킷, 2026-09-16)용 — 작가 화면의 판형 선택지에는 안 보인다 */
export type PageKey = 'a4-portrait' | 'a4-landscape' | 'wide' | 'a5-portrait';
export type Density = 1 | 2 | 4;
/**
 * 작품 설명을 싣는가 — **싣거나 안 싣거나 둘뿐이다**.
 *
 * ⚠️⚠️ **'요약(short)' 을 되살리지 말 것** (2026-09-13 삭제, 사용자 지적).
 * 포트폴리오는 작가가 자기 작업을 설명하는 문서다. 거기서 작가가 쓴 글을 2줄에 맞춰 잘라내고
 * `…` 를 붙이는 건 **말이 안 된다** — 문장 한가운데서 끊긴 설명은 없느니만 못하다.
 * 지면이 모자라면 자르는 게 아니라 **뒤 「〇〇 이야기」 장으로 잇는다**(넘침 없이 전문 노출).
 *
 * **기본은 '싣는다'** (2026-11-30 사용자 결정 — "작품 설명은 쓴 작가에게 처음부터 켠다"). 예전 기본은 '싣지 않음' 이라
 * 설명을 쓴 작가 17명의 149점이 말없이 빠졌고, 켜도 알아서 배치에서는 47점만 실렸다(시리즈 여는 쪽·크게+작게·격자가 떨어뜨렸다).
 * 지금 알아서 배치는 설명이 있는 작품을 **설명을 실을 수 있는 구성**에만 놓는다(한 점 · 두 점 줄 · 시리즈 여는 쪽 — `portfolioRecipes.ts`).
 * 손으로 고른 배치에서는 한 장에 한 점인 것(1점 크게 · 작품+설명)만 싣는다 — 격자에서 4점의 설명을 각각 뒤로 이으면 책이 글 쪽으로 뒤덮인다.
 * ⚠️ 디자인 카드는 이 값을 건드리지 않는다(용지와 같다) — 카드를 누를 때마다 설명이 켜졌다 꺼졌다 하면 안 된다.
 */
export type DescDepth = 'none' | 'full';
/** 작품 캡션(글) 배치 — left: 작품의 왼쪽 끝에 맞춤(기본) / below: 가운데 / minimal: 여러 점 쪽에서 제목만 */
export type WorksCaption = 'below' | 'left' | 'minimal';
/** 본문(산문) 정렬 — 작가노트·약력·시리즈 소개 등 읽는 글 전체 */
export type ProseAlign = 'justify' | 'left' | 'right';
/** 캡션 표기 관례 — kr(작품명, 연도 / 재료 / 크기) | intl(작품명 / 재료 / 크기 / 연도) */
export type CaptionStyle = 'kr' | 'intl';
/**
 * 문서(표지·머리말·CV·마지막 장·파일 이름)에 찍는 이름 (2026-10-03).
 *   real     실명 — **기본**. 갤러리·공모에 내는 문서라서다(실서버 작가 47명 중 18명이 닉네임과 실명이 다르다).
 *   nickname 닉네임 — 활동명으로 쓰는 작가가 고른다. 닉네임이 없으면 실명으로 떨어진다.
 * 예전엔 고를 수 없었고 늘 닉네임 우선이었다(홈페이지의 `displayName` 과 같은 규칙) — 표지에 무엇이 찍히는지 저장한 뒤에야 알았다.
 */
export type NameSource = 'real' | 'nickname';
/** 마지막 장에 실을 연락처 — 항목마다 켜고 끈다. 기본은 전부 켬(2026-10-03 사용자 결정) */
export interface ContactShow { email: boolean; phone: boolean; instagram: boolean; web: boolean }
/**
 * [약력] 탭 — 작가노트·약력 쪽에 **무엇을 싣는가**(2026-10-03 사용자 결정). 기본은 전부 켬 = 예전과 같다.
 * 작가노트 · 약력(자유 글) · 경력 다섯 항목을 따로 끈다(예: 수상만 빼고 내기). 글이 없는 항목은 켜 둬도 실리지 않는다.
 */
export interface CvShow { statement: boolean; bio: boolean; education: boolean; solo: boolean; group: boolean; artFair: boolean; award: boolean }
/** 약력·경력 쪽의 자리 — 작품 뒤(기본, 마지막 장 앞) | 작품 앞(작가노트 다음) */
export type CvPosition = 'after' | 'before';
/** 경력의 단 수 — 자동(세로 용지 한 단 · 가로 용지 두 단, 예전 동작) | 한 단 | 두 단 */
export type CvColumns = 'auto' | 'one' | 'two';
// ── 표지 = 디자인된 레이아웃(구성) + 자유 재스타일(색·글꼴·글요소 표시) ──
// ⚠️ "자유 축 조합"(이미지 배치/글 위치/정렬을 독립 축으로)은 **폐기**했다 — 대부분 조합이 구성이 죽어
//    "존나 병신같은" 표지가 나왔다(사용자 실측 지적). 표지는 손으로 구성한 레이아웃이 책임진다.
export type CoverLayout =
  // 타이포(이미지 없음)
  | 'serifCenter' | 'stacked' | 'nameplate'
  // 단일 이미지
  | 'bandTop' | 'bandBottom' | 'matted' | 'fullTint' | 'squareHero' | 'side'
  // 여러 작품
  | 'grid2x2' | 'mosaic'
  // 색
  | 'accentField' | 'colorBand' | 'split'
  // 미니멀
  | 'ruleFrame'
  // 디자인의 표지 — 그 디자인 카드와 한 벌이다(고르는 15종과 따로 센다, `DESIGN_COVERS`)
  | 'quiet' | 'headline' | 'bleed' | 'lookbook' | 'collage';
export interface PdfDesign {
  /** 색 — 배경/글자/강조를 따로(키). sub·line 은 자동 도출(lib/portfolioColors) */
  bg: string;
  ink: string;
  accent: string;
  /** 글꼴 프리셋(제목+본문) */
  font: FontKey;
  /** 판형(종이 크기) — 표지와 **독립**, 항상 명시값 */
  page: PageKey;
  /** 작품 페이지 레이아웃(도록 스타일). 한 페이지 작품 수도 이걸로 정해진다. */
  worksLayout: WorksLayout;
  /** 작품 설명 깊이 */
  desc: DescDepth;
  /** 작품 캡션(글) 배치 */
  worksCaption: WorksCaption;
  // ── 표지(디자인 레이아웃) ──
  /** 레이아웃 = 표지의 구성(위치·크기·관계). 고르는 15종 또는 디자인의 표지 다섯. */
  coverLayout: CoverLayout;
  // 글 요소 표시/숨김 — 세팅 메뉴에서 뺐다. 기본 전부 표시, **미리보기 표지에서 인라인으로** 끈다.
  coverEyebrow: boolean;   // "ARTWORK PORTFOLIO" 머리말
  /** 인라인 편집: 영문 머리말 문구 override(없으면 기본 'ARTWORK PORTFOLIO') */
  coverEyebrowText: string | null;
  /** 인라인 편집: 표지 그림이 자기 영역을 채우는 비율(0.6~1.0) */
  coverImageScale: number;
  /** 인라인 편집: 표지 이름/글자 크기 배율(0.8~1.25) */
  coverTextScale: number;
  coverYear: boolean;      // 연도
  /** 이름 색: 강조색 사용 (인라인 편집) */
  coverNameAccent: boolean;
  /** 인라인 편집: 표지 슬롯에 넣을 작품 id를 **순서대로**. 비어 있으면 포트폴리오 순서(자동).
   *  단일 표지는 [0]이 대표작, 여러작품 표지는 앞에서부터 각 칸. 슬롯을 지우면 이 배열에서 빠진다. */
  coverImageIds: number[];
  /**
   * 작가노트·약력의 글 정렬 — [약력] 탭.
   * ⚠️ 2026-10-03 부터 **쪽마다 따로**다(사용자 결정: 한 탭의 옵션은 그 쪽만 바꾼다). 예전엔 이 하나가 작가노트·시리즈 소개·
   *    작품 이야기·약력을 한꺼번에 바꿨다. 시리즈 소개·작품 설명은 `worksProseAlign`([작품] 탭).
   */
  proseAlign: ProseAlign;
  /** 시리즈 소개·작품 설명(이어지는 이야기 쪽 포함)의 글 정렬 — [작품] 탭. 옛 저장값에는 없다 → `proseAlign` 을 물려받는다 */
  worksProseAlign: ProseAlign;
  /** [약력] 탭 — 싣는 항목 */
  cvShow: CvShow;
  /** [약력] 탭 — 약력·경력 쪽의 자리 */
  cvPosition: CvPosition;
  /** [약력] 탭 — 경력의 단 수 */
  cvColumns: CvColumns;
  /** [약력] 탭 — 경력 항목 이름 옆의 영문 머리말(EDUCATION · SOLO EXHIBITIONS …) */
  cvEnglish: boolean;
  /**
   * 캡션 표기 관례 (2026-09-16).
   *   kr   국내: **작품명, 제작연도 / 재료 / 크기** — 연도가 재료·크기 앞. 공개 홈페이지(`museumCaption`)와 같다.
   *   intl 해외: 작품명 / 재료 / 크기 / 연도 — 연도가 뒤.
   * 한 문서 안에서는 하나만 쓴다(조사: 심사자가 꼽는 결함 "캡션 형식이 장마다 다름").
   */
  captionStyle: CaptionStyle;
  /** 작가노트 쪽에 프로필 사진을 싣는가 (사진이 있을 때만 의미 있다). 골든 5권 중 3권이 넣는다 — [약력] 탭 */
  artistPhoto: boolean;
  /**
   * 마지막 장(연락처)에 프로필 사진을 싣는가 — [이름·연락처] 탭.
   * 2026-10-03 까지는 `artistPhoto` 하나가 작가노트·마지막 장 둘 다 정했다. 쪽마다 따로 고르게 나눴다 — 옛 저장값은 `artistPhoto` 를 물려받는다.
   */
  contactPhoto: boolean;
  /** 마지막에 작품 목록(썸네일·쪽번호)을 붙이는가 — 도록의 List of Works. 작품이 6점 이상일 때만 만든다 */
  worksIndex: boolean;
  /**
   * 작품 가격을 캡션에 싣는가(2026-10-15, 기본 꺼짐 · 사용자 결정 '홈페이지와 PDF 를 따로 켠다') — [작품] 탭.
   * 가격을 적은 작품만, 판매완료·비매는 빼고(`priceLabel`). 캡션 **마지막 줄**에 국내식 '1,200,000원' / 해외식 'KRW 1,200,000'.
   * 홈페이지 노출(`Portfolio.showPrice`)과는 따로다 — 갤러리에 낼 PDF 에만 싣고 공개 홈페이지에는 안 보이게 할 수 있다.
   */
  showPrice: boolean;
  /** 문서에 찍는 이름 — 실명(기본) | 닉네임 */
  nameSource: NameSource;
  /** 마지막 장에 실을 연락처(항목별). 전부 끄고 프로필 사진도 없으면 마지막 장을 만들지 않는다 */
  contact: ContactShow;
  // ── 아트디렉션 ────────────────────────────────────────────────────
  /**
   * 알아서 배치 여부.
   *
   * `true` 면 **작품 배치를 쪽마다 시스템이 정한다** — `worksLayout` 은 무시된다.
   * 고른 디자인(`direction`)의 레시피가 작품 수·비율·설명에 맞춰 나눈다(`portfolioRecipes.ts`).
   * 표지·색·글꼴·용지는 그대로 사용자 값(디자인이 정한 값)을 쓴다.
   *
   * ⚠️ **저장된 옛 설정을 함부로 auto 로 켜지 말 것.** 이미 `worksLayout`/`coverLayout` 을
   *    고른 사람은 그게 의도다 — `normalizePdfDesign` 이 "저장값이 있으면 false" 로 눕힌다.
   *    새로 만드는 사람에게만 기본 true 다.
   */
  auto: boolean;
  /**
   * 고른 디자인의 키(`lib/portfolioDirection`) — **속지의 배치**(`portfolioRecipes.ts`)를 이게 정한다(2026-11-30).
   * 예전엔 화면 표시용이라 여섯 디자인의 속지가 모두 같았다. 색·표지를 직접 바꿔도 이 값은 남는다(속지는 그 디자인이다).
   */
  direction: string | null;
}

export const PAGE_DIMS: Record<PageKey, PortfolioTheme['page']> = {
  'a4-portrait':  { w: 1000, h: 1414, mmW: 210, mmH: 297 },
  'a4-landscape': { w: 1414, h: 1000, mmW: 297, mmH: 210 },
  'wide':         { w: 1600, h: 900,  mmW: 297, mmH: 167 },
  // A5 도록 — 픽셀을 A4 의 72% 로 잡아 글자(px 고정)가 인쇄에서 A4 와 같은 물리 크기(≈8pt)가 되게 한다.
  // A4 와 같은 1000px 로 두면 인쇄 시 글자가 5.9pt 로 줄어 못 읽는다. 여백·격자는 판형 비례라 그대로 따라온다.
  'a5-portrait':  { w: 720,  h: 1018, mmW: 148, mmH: 210 },
};

/** 저장값(문자열/객체/null/오염) → 항상 유효한 PdfDesign. 알 수 없으면 기본값. 옛 `palette`(white/ivory/dark)도 마이그레이션. */
export function normalizePdfDesign(raw: unknown): PdfDesign {
  let v: any = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { v = null; } }
  const o = v && typeof v === 'object' ? v : {};
  // 옛 palette → 배경/글자 마이그레이션 (bg 가 없을 때만)
  const legacy: Record<string, { bg: string; ink: string }> = {
    white: { bg: 'white', ink: 'black' }, ivory: { bg: 'ivory', ink: 'brown' }, dark: { bg: 'ink', ink: 'white' },
  };
  const mig = !isBgKey(o.bg) && typeof o.palette === 'string' ? legacy[o.palette] : undefined;
  const bg = isBgKey(o.bg) ? o.bg : (mig?.bg ?? 'white');
  const inList = <T,>(list: readonly T[], v: unknown): v is T => list.includes(v as T);
  // 표지 레이아웃 — 명시값이 없으면 bandTop(기본). 옛 이미지없음 토글 → serifCenter(타이포). 옛 6키는 새 키로 매핑.
  const layouts = [
    'serifCenter', 'stacked', 'nameplate',
    'bandTop', 'bandBottom', 'matted', 'fullTint', 'squareHero', 'side',
    'grid2x2', 'mosaic', 'accentField', 'colorBand', 'split', 'ruleFrame',
    'quiet', 'headline', 'bleed', 'lookbook', 'collage',
  ] as const;
  // 없어진 표지 키 → **같은 그룹에서 가장 가까운 현행 표지**.
  // ⚠️ 기본값(bandTop)으로 떨어뜨리지 말 것 — 고른 사람 입장에서 '사진 없는 타이포 표지'가
  //    갑자기 '사진 표지'로 바뀌는 건 사고로 보인다. 표지를 없앨 땐 여기 한 줄을 반드시 추가할 것.
  const RETIRED: Record<string, CoverLayout> = {
    // 옛 6프리셋 (2026-08 이전)
    editorial: 'bandTop', gallery: 'matted', minimal: 'serifCenter', frame: 'ruleFrame', band: 'colorBand',
    overlap: 'fullTint',                             // 이름 겹침 (2026-08-30 삭제)
    // 2026-09-04 삭제분
    editorialLeft: 'stacked', baseline: 'stacked',   // 큰 이름 타이포 → 가운데(여백)
    poster: 'fullTint',                              // 큰 이름+사진 → 사진 크게
    triptych: 'grid2x2', filmstrip: 'grid2x2',       // 3점 가로 · 이름+작품 띠 → 4점 격자
    corner: 'ruleFrame',                             // 구석·여백 → 얇은 테두리
  };
  const noImage = o.coverImage === false || o.coverImagePlace === 'none';
  const coverLayout: CoverLayout = inList(layouts, o.coverLayout) ? o.coverLayout
    : (typeof o.coverLayout === 'string' && RETIRED[o.coverLayout]) ? RETIRED[o.coverLayout]
    : (noImage ? 'serifCenter' : 'bandTop');
  const ALIGNS = ['justify', 'left', 'right'] as const;
  // ⚠️ 기본값은 **양쪽맞춤**이다(2026-09-13). 공개 홈페이지의 작가노트·약력이 이미 양쪽맞춤이라
  //    같은 글이 PDF 에서만 들쭉날쭉하면 두 화면이 다른 문서처럼 보인다. 고른 적 있으면 그 값을 지킨다.
  const proseAlign: ProseAlign = inList(ALIGNS, o.proseAlign) ? o.proseAlign : 'justify';
  const artistPhoto = o.artistPhoto !== false;
  return {
    bg,
    ink: isTextKey(o.ink) ? o.ink : (mig?.ink ?? bestTextKey(bg)),
    // ⚠️ 기본 강조색은 **무채**(글자색과 같게)다 (2026-09-16 사용자 결정). 색은 작품이 갖고 지면은 물러난다 —
    //    골든(실제 작가 포트폴리오 5권)은 지면에 색을 거의 안 쓰고, 조사도 '흰 배경·검은 글자·장식 없이'가 관례였다.
    //    예전 기본 빨강은 머리말·막대·CV 제목이 전 장에서 빨갛게 나와 템플릿 냄새의 주범이었다. 고른 사람의 색은 그대로다.
    accent: isAccentKey(o.accent) ? o.accent : 'mono',
    font: (typeof o.font === 'string' && o.font in FONT_BY_KEY) ? o.font : (o.font === 'sans' ? 'gothic' : 'myeongjo'),
    page: (['a4-portrait', 'a4-landscape', 'wide', 'a5-portrait'] as const).includes(o.page) ? o.page : 'a4-portrait',
    // 작품 레이아웃 — 명시값 없으면 hero(대형 단독). 옛 density(1/2/4) → hero/duo/grid 마이그레이션.
    worksLayout: inList(['hero', 'label', 'full', 'feature', 'duo', 'grid', 'index'] as const, o.worksLayout) ? o.worksLayout
      : (o.density === 1 ? 'hero' : o.density === 4 ? 'grid' : o.density === 2 ? 'duo' : 'hero'),
    // 기본은 싣는다(2026-11-30). 끈 사람('none')만 끈 채로 — 옛 '짧게(short)' 는 전체다(잘린 글을 그대로 두느니 전문을 싣는 게 낫다)
    desc: o.desc === 'none' ? 'none' : 'full',
    worksCaption: (['below', 'left', 'minimal'] as const).includes(o.worksCaption) ? o.worksCaption : 'left',
    coverLayout,
    coverEyebrow: o.coverEyebrow !== false,
    coverEyebrowText: typeof o.coverEyebrowText === 'string' ? o.coverEyebrowText : null,
    coverImageScale: typeof o.coverImageScale === 'number' ? Math.min(1, Math.max(0.6, o.coverImageScale)) : 1,
    coverTextScale: typeof o.coverTextScale === 'number' ? Math.min(1.25, Math.max(0.8, o.coverTextScale)) : 1,
    coverYear: o.coverYear !== false,
    coverNameAccent: typeof o.coverNameAccent === 'boolean' ? o.coverNameAccent : false,
    coverImageIds: Array.isArray(o.coverImageIds)
      ? o.coverImageIds.filter((n: unknown): n is number => typeof n === 'number')
      : (typeof o.coverImageId === 'number' ? [o.coverImageId] : []), // 옛 단일값 마이그레이션
    proseAlign,
    // 쪽마다 따로 고르게 나누기 전(2026-10-03)의 저장값은 하나였다 — 그 값을 그대로 물려받아 모양이 바뀌지 않게
    worksProseAlign: inList(ALIGNS, o.worksProseAlign) ? o.worksProseAlign : proseAlign,
    cvShow: normalizeCvShow(o.cvShow),
    cvPosition: o.cvPosition === 'before' ? 'before' : 'after',
    cvColumns: o.cvColumns === 'one' || o.cvColumns === 'two' ? o.cvColumns : 'auto',
    cvEnglish: o.cvEnglish !== false,
    captionStyle: o.captionStyle === 'intl' ? 'intl' : 'kr',
    artistPhoto,
    contactPhoto: typeof o.contactPhoto === 'boolean' ? o.contactPhoto : artistPhoto,
    worksIndex: o.worksIndex !== false,
    showPrice: o.showPrice === true,
    // 옛 저장값에는 이 두 키가 없다 → 실명 · 전부 켬
    nameSource: o.nameSource === 'nickname' ? 'nickname' : 'real',
    contact: normalizeContact(o.contact),
    // ⚠️ 하위호환: **이미 저장된 설정이 있으면 auto 를 켜지 않는다.** 그 사람은 배치를 직접 골랐고,
    //    갑자기 다른 배치로 바뀌면 "내가 만든 게 사라졌다"가 된다. 아무것도 저장 안 된 새 사용자만 auto.
    auto: typeof o.auto === 'boolean' ? o.auto : !hasSavedChoice(o),
    direction: typeof o.direction === 'string' ? o.direction : null,
  };
}

function normalizeCvShow(raw: unknown): CvShow {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    statement: c.statement !== false, bio: c.bio !== false,
    education: c.education !== false, solo: c.solo !== false, group: c.group !== false, artFair: c.artFair !== false, award: c.award !== false,
  };
}

function normalizeContact(raw: unknown): ContactShow {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { email: c.email !== false, phone: c.phone !== false, instagram: c.instagram !== false, web: c.web !== false };
}

/** 사용자가 실제로 뭔가 고른 적이 있는 저장값인가 — auto 기본값 판정용 */
function hasSavedChoice(o: Record<string, unknown>): boolean {
  return ['worksLayout', 'coverLayout', 'density', 'palette', 'bg', 'font', 'page', 'desc']
    .some((k) => o[k] !== undefined && o[k] !== null);
}

/** 디자인을 입힌 **파생 테마** — 색(배경/글자/강조)·판형·밀도·글꼴을 갈아끼운다. 여백(PAD)·표지는 스타일 것 유지. */
export function applyDesign(theme: PortfolioTheme, design?: PdfDesign | null): PortfolioTheme {
  const d = design ?? normalizePdfDesign(null);
  const colors = resolvePalette(d.bg, d.ink, d.accent);
  const page = PAGE_DIMS[d.page] ?? PAGE_DIMS['a4-portrait'];
  const fp = FONT_BY_KEY[d.font] ?? FONT_BY_KEY['myeongjo'];
  return { ...theme, ...colors, page, worksPerPage: WORKS_PER_PAGE[d.worksLayout], display: fp.title, bodyFont: fp.body, titleSerif: fp.serif, proseAlign: d.proseAlign };
}

// ── 입력 데이터 ──
export interface PortfolioBookData {
  user: {
    name: string; nickname?: string | null; email?: string | null; phone?: string | null; instagramUrl?: string | null;
    /** 프로필 사진 — 작가노트 또는 연락처에 **한 번** 실린다(`photoPlacement`). 없으면 그 자리를 안 만든다 */
    avatar?: string | null;
    /** 프로필 사진이 있지만 우리 저장소의 것이 아니라(카카오 등) 실을 수 없다 — 화면 안내용, 엔진은 보지 않는다(`portfolioMaker.ts printableAvatar`) */
    avatarExternal?: boolean;
  };
  /**
   * 작가 홈페이지 주소(절대 URL, 예 `https://artlink.cc/@kiiryang`). 마지막 장의 QR·주소 줄이 쓴다.
   * 빌더는 순수 함수라 origin 을 모르므로 **부르는 쪽이 만들어 넘긴다**(없으면 QR 도 없다).
   */
  homepageUrl?: string | null;
  tagline?: string | null;
  statement?: string | null;
  biography?: string | null;
  career?: PublicPortfolio['career'];
  seriesInfo?: SeriesInfo[] | null;
  images: PortfolioImage[];
  /**
   * 홈페이지 첫 화면의 대표작(`designConfig.heroImageId`, 웹 전용 키라 `PdfDesign` 에는 없다) — 표지 사진을 자동으로 고를 때 먼저 본다.
   * 부르는 쪽이 넘긴다(없으면 첫 작품).
   */
  heroImageId?: number | null;
  /** 표지에 찍히는 연도 (미지정 시 올해) */
  year?: string;
  /**
   * 사진 비율 실측값 (url → 가로/세로). `lib/artworkAnalysis` 의 `measureAspects` 가 채운다.
   *
   * ⚠️ **없어도 문서는 그대로 나온다** — 전부 정사각으로 보고 배치할 뿐이다(옛 동작).
   *    빌더가 순수 동기 함수여야 미리보기와 PDF 가 어긋나지 않으므로(이 파일 머리말),
   *    측정은 밖에서 하고 결과만 여기로 넘긴다.
   */
  aspects?: Record<string, number> | null;
}

export interface PortfolioPage {
  /** 미리보기 썸네일 아래 라벨 */
  label: string;
  html: string;
  /**
   * 이 장이 어떤 성격인가 — 화면의 **전체 구성 보기**(§24)와 "왜 이렇게 배치했는지"(§25) 안내에 쓴다.
   * 페이지 HTML 을 다시 파싱해 알아내는 건 못 미덥다(빌더가 아는 사실을 그대로 넘긴다).
   */
  kind?: 'cover' | 'prose' | 'works' | 'index' | 'cv' | 'contact';
  /** 이 쪽 **아래에 연락처가 실렸다**(약력 쪽 — 연락처만 있는 빈 장을 만들지 않는다, 2026-11-30) */
  contact?: true;
  /** 작가노트 쪽이다(kind 는 다른 글 쪽과 같은 'prose') — 꾸미기의 [약력] 탭이 미리보기를 이 쪽으로 데려간다 */
  part?: 'statement';
  /** 이 장에 실린 작품 수 (kind==='works' 또는 시리즈 여는 장) */
  works?: number;
  /** 쓰인 배치 이름 (kind==='works') */
  composition?: Composition;
  /** 이 장에 실린 작품 id — 마지막 '작품 목록'이 쪽번호를 찾는 데 쓴다 */
  workIds?: number[];
}

const CV_ORDER: { key: CareerKey; label: string; en: string }[] = [
  { key: 'education', label: '학력', en: 'EDUCATION' },
  { key: 'solo', label: '개인전', en: 'SOLO EXHIBITIONS' },
  { key: 'group', label: '단체전', en: 'GROUP EXHIBITIONS' },
  { key: 'artFair', label: '아트페어', en: 'ART FAIRS' },
  { key: 'award', label: '수상 및 선정', en: 'AWARDS' },
];

// instagram.com/handle → @handle
function igLabel(url?: string | null): string {
  if (!url) return '';
  const m = url.match(/instagram\.com\/([^/?#]+)/i);
  return m ? `@${m[1]}` : url;
}

/**
 * 문서에 찍는 이름 — **실명이 기본**, 닉네임을 고르면 닉네임(없으면 실명).
 * 표지·러닝 머리말·CV·마지막 장·파일 이름이 전부 이 함수 하나를 본다 — 한 곳만 `displayName` 으로 남으면 표지와 마지막 장의 이름이 달라진다.
 * (갤러리 도록은 `user` 에 닉네임을 넘기지 않으므로 어느 쪽이든 넘긴 이름이 그대로 나온다)
 */
export function portfolioName(user: { name?: string | null; nickname?: string | null } | null | undefined, source: NameSource = 'real'): string {
  const real = String(user?.name ?? '').trim();
  const nick = String(user?.nickname ?? '').trim();
  return source === 'nickname' ? (nick || real) : (real || nick);
}
/** 이번 문서의 이름 규칙 — `buildPortfolioPages` 가 시작할 때 정하고 그 동기 실행 동안만 유효(imgMode·captionStyle 과 같은 방식) */
let nameSource: NameSource = 'real';
const bookName = (data: PortfolioBookData) => portfolioName(data.user, nameSource);

export type ContactKey = keyof ContactShow;
export interface ContactRow {
  key: ContactKey; label: string; value: string;
  /** 눌렀을 때 갈 곳 — PDF 에서 눌리는 링크가 된다(이메일·인스타그램·홈페이지). 전화번호는 글자로만 */
  href?: string;
}
/** 인스타 주소 — 전체 주소면 그대로, 아이디만 적었으면 주소로 */
function igHref(url?: string | null): string {
  const t = String(url ?? '').trim();
  if (/^https?:\/\//i.test(t)) return t;
  const handle = t.replace(/^@/, '').replace(/^(www\.)?instagram\.com\//i, '').split(/[/?#]/)[0]!;
  return /^[\w.]+$/.test(handle) ? `https://instagram.com/${handle}` : '';
}
/**
 * 실을 수 있는 연락처 — **값이 있는 것만**, 지면에 놓이는 순서대로.
 * 화면(꾸미기의 [이름·연락처]·저장 창의 '이렇게 실립니다')과 지면이 같은 목록을 본다 — 따로 만들면 화면이 말한 것과 다른 것이 찍힌다.
 */
export function contactRows(data: Pick<PortfolioBookData, 'user' | 'homepageUrl'>): ContactRow[] {
  const email = String(data.user.email ?? '').trim();
  const home = String(data.homepageUrl ?? '').trim();
  const rows: ContactRow[] = [
    { key: 'email', label: '이메일', value: email, href: email ? `mailto:${email}` : undefined },
    { key: 'phone', label: '전화', value: String(data.user.phone ?? '').trim() },
    { key: 'instagram', label: '인스타그램', value: igLabel(data.user.instagramUrl).trim(), href: igHref(data.user.instagramUrl) || undefined },
    { key: 'web', label: '홈페이지', value: home.replace(/^https?:\/\//, ''), href: /^https?:\/\//i.test(home) ? home : undefined },
  ];
  return rows.filter((r) => r.value);
}
/** 실제로 찍히는 줄 — 값이 있고 켜 둔 것 */
const printedContact = (data: PortfolioBookData, design: PdfDesign) => contactRows(data).filter((r) => design.contact[r.key]);
/**
 * 연락처를 싣는가(약력 쪽 아래 또는 따로 한 장). 적을 것이 하나도 없으면 싣지 않는다 —
 * 전부 끈 작가에게 이름만 뜬 장을 붙이면 그게 '거의 빈 장'이다(규칙 54 의 실측 지표가 잡던 것).
 */
export function hasContactPage(data: PortfolioBookData, design: PdfDesign): boolean {
  return printedContact(data, design).length > 0;
}

/**
 * 프로필 사진을 어디에 싣는가 — **책에 한 번만** (2026-11-30). 예전엔 작가노트와 마지막 장에 같은 사진이 두 번 나왔다(15권).
 * 작가노트에 실리면 연락처 쪽에는 싣지 않는다. 화면([약력]·[이름·연락처] 탭)도 같은 판정을 보고 "작가노트 쪽에 실려 있어요" 라고 말한다.
 */
export function photoPlacement(
  data: Pick<PortfolioBookData, 'user' | 'statement'>, design: Pick<PdfDesign, 'artistPhoto' | 'contactPhoto' | 'cvShow'>,
): { statement: boolean; contact: boolean } {
  const has = !!String(data.user.avatar ?? '').trim();
  const statement = has && design.artistPhoto && design.cvShow.statement && !!String(data.statement ?? '').trim();
  return { statement, contact: has && design.contactPhoto && !statement };
}

// ── 글 ──
// 페이지가 고정 크기라 글이 길면 **넘치는 만큼 그대로 잘려 나간다**(표시도 없이).
// 빌더가 DOM 없는 순수 함수라 실측이 불가능하다 → 글꼴의 실제 폭 표로 줄바꿈을 흉내 낸다(`portfolioMetrics.ts`).
// 예전엔 '한 글자 = 0.95em' 으로 어림해 쪽을 42~64% 만 채우고 문장 중간에서 넘겼다(2026-11-30 실측).

const tx = (v?: string | null) => String(v ?? '').trim();
/** 목록으로 보이는 줄 — "2024 개인전 …" 처럼 연도로 시작한다 */
const YEAR_LINE = /^\s*(?:19|20)\d{2}\s*[.\-–~/년]?/;

/**
 * 작가가 입력창에서 친 **단일 줄바꿈**을 산문에서는 공백으로 잇는다 (2026-09-13).
 *
 * ## 왜
 * 많은 작가가 글을 쓸 때 문장마다 엔터를 친다. 그대로 `<br/>` 로 내보내면 지면에서
 * "형상화한다." "언어이며," 같은 **한 단어짜리 행**이 생겨 글이 부서져 보인다.
 * 실데이터(실서버): 박기량 작가노트 246자에 단일 개행 5 · 빈 줄 0, 오무 약력 1246자에 단일 개행 21 · 빈 줄 0.
 *
 * ## 왜 "빈 줄만 문단"으로 단순화하면 안 되나
 * 위 두 사람은 빈 줄이 **하나도 없다**. 그 규칙만 넣으면 1246자가 통째로 한 문단이 된다.
 * 반대로 줄바꿈을 다 살리면 지금처럼 부서진다. 그래서 **글의 모양을 보고 가른다** —
 * 연도로 시작하는 줄이 많거나 줄이 짧으면 **목록**(학력·전시 이력을 줄 나눠 적은 것)이라
 * 그대로 두고, 아니면 **산문**이라 이어 붙인다.
 *
 * ⚠️ **높이 계산과 렌더가 같은 문자열을 봐야 한다**(§19). 그래서 이 함수는 그리기 직전이 아니라
 *    **문단으로 쪼개기 전에** 통과시킨다 — 한쪽만 고치면 계산이 틀려 글이 조용히 잘린다.
 * ⚠️ 저장된 원문은 건드리지 않는다. 화면(공개 홈페이지)은 작가가 친 그대로 보여준다 —
 *    여기서 합치는 건 **인쇄 지면**에서 한 단어짜리 행을 막기 위해서다.
 */
export function proseText(text: string | null | undefined): string {
  const raw = String(text ?? '');
  const body = raw.split('\n').map((l) => l.trim()).filter(Boolean);
  if (body.length < 2) return raw;
  const yearish = body.filter((l) => YEAR_LINE.test(l)).length;
  const shortish = body.filter((l) => [...l].length <= 24).length;
  // 목록으로 보이면 줄을 그대로 지킨다
  if (yearish >= body.length * 0.4 || shortish >= body.length * 0.6) return raw;
  return raw
    .split(/\n{2,}/)
    .map((p) => p.split('\n').map((l) => l.trim()).filter(Boolean).join(' '))
    .filter(Boolean)
    .join('\n\n');
}
/** 글 → 문단들 */
const toParas = (text: string | null | undefined): string[] => proseText(text).split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);

// ── 이미지 ──
/**
 * 작품 이미지 태그.
 *
 * ⚠️ **작품은 절대 자르거나 늘리지 않는다.** 회화에서 비율은 작품 그 자체다.
 * 그래서 여기서 `object-fit`을 강제로 `contain`으로 고정한다 — 호출부가 `cover`/`fill`을 적어도 무시된다.
 * (표지를 예쁘게 만들려다 `cover`로 깔아 그림이 잘린 적이 있다. 실수로도 못 하게 막는다.
 *  회귀 방지 테스트: `portfolioFormats.test.ts` — 모든 페이지 HTML에 cover/fill이 없어야 통과)
 * ⚠️⚠️ 크기는 `max-*`(또는 `min-width`)로만 주고 **`width`·`height` 를 함께 못 박지 말 것** — html2canvas 1.4.1 은 `object-fit` 을 모른다.
 *    두 변을 다 못 박으면 PDF 에서 그림이 **실제로 늘어난다**(화면에서는 contain 이라 멀쩡해 보인다).
 */
/**
 * 이미지 주소 결정 방식. `buildPortfolioPages`가 시작할 때 정하고 그 **동기 실행 동안만** 유효하다.
 *  - 'display'(크게 보기): 원본 주소를 그대로 쓴다. 화면에 그리는 것뿐이라 프록시가 필요 없다.
 *    예전엔 미리보기도 프록시를 태웠는데, 페이지 수만큼 백엔드 왕복이 생기고
 *    프록시가 설정 안 된 환경에서는 **사진이 통째로 깨졌다**(로컬에서 실서버 데이터 볼 때).
 *  - 'preview'(미리보기): 800px 썸네일.
 *  - 'pdf': prefetch가 만들어 둔 blob(동일 출처 → canvas taint 없음), 없으면 프록시로 폴백.
 */
let imgMode: 'display' | 'pdf' | 'preview' = 'display';
/**
 * 미리보기용 주소 — 작품 격자와 같은 800px 썸네일(t800). 제작 화면이 탭을 열 때마다 원본을 전부 받고 있었다
 * (실측 2026-10-02: 실제 작가 8점 5.7MB · 30점 23.5MB). 썸네일이 없는 파일은 화면이 `data-full`(원본)로 되돌린다
 * — `<img onerror>` 를 문자열에 심지 않는다(CSP·dangerouslySetInnerHTML). 받는 쪽은 `portfolio-maker/ScaledPage.tsx`.
 * data:/blob: 주소(목업의 자리표시)는 그대로 둔다 — 경로를 끼워 넣으면 깨진다.
 */
const previewSrc = (url: string) => (/^(data|blob):/i.test(url) ? url : thumbUrl(url, 'grid'));
/** 썸네일의 긴 변(px) — 백엔드 `THUMB_GRID.size` */
const THUMB_LONG = 800;
/** 이번 문서의 사진 원본 크기(url → 폭·높이) — `buildPortfolioPages` 가 시작할 때 채우고 그 동기 실행 동안만 유효 */
let naturals = new Map<string, { w: number; h: number }>();
// 표지 이미지 채움 비율(0.6~1.0) — 표지 렌더 동안만 설정, 끝나면 1로 복원. 표지 전용 도우미만 참조.
let coverImgScale = 1;

const img = (url: string, style: string) => {
  // 미리보기 — 썸네일 + 원본 주소(폴백용). 배치는 같은 함수가 정하므로 PDF 와 **사진 주소만** 다르다(테스트가 고정한다)
  if (imgMode === 'preview') {
    const thumb = previewSrc(url);
    if (thumb === url) return `<img src="${esc(url)}" loading="lazy" decoding="async" style="${style};object-fit:contain"/>`;
    // ⚠️⚠️ 썸네일의 크기는 원본이 아니다 — `max-width` 로만 크기를 주므로 800px 보다 큰 자리에서는 썸네일이 제 크기에서 멈춘다.
    //    그래서 화면의 작품이 PDF 보다 작았다(한 점 쪽의 작품 넓이 중앙값 화면 36% ↔ PDF 49%, 238쪽 중 89쪽이 80% 미만 — 2026-11-30 실측).
    //    `srcset`·`sizes` 로 '원본 폭만 한 그림'이라고 알려 주면 브라우저가 썸네일을 원본과 같은 크기로 놓는다.
    const n = naturals.get(url);
    const w = n ? n.w : 2000;
    const tw = n ? Math.max(1, Math.round(n.w * Math.min(1, THUMB_LONG / Math.max(n.w, n.h)))) : THUMB_LONG;
    const set = /[\s,]/.test(thumb) ? '' : ` srcset="${esc(thumb)} ${tw}w" sizes="${w}px"`;
    // loading="lazy" — 화면에 가까워진 쪽의 사진만 받는다(작품 150점짜리 문서도 처음엔 몇 장만 받는다)
    return `<img src="${esc(thumb)}" data-full="${esc(url)}"${set} loading="lazy" decoding="async" style="${style};object-fit:contain"/>`;
  }
  const pdf = imgMode === 'pdf';
  // ⚠️ 미리보기에는 crossorigin을 붙이면 안 된다.
  // 같은 사진을 화면 어딘가(작품 그리드 등)에서 **crossorigin 없는 <img>** 로 먼저 그리면
  // 브라우저 캐시에 'CORS 정보 없는' 항목이 남는다. 그 뒤 crossorigin="anonymous" 로 같은 주소를
  // 요청하면 그 캐시 항목을 재사용하며 **차단**된다(서버 헤더는 정상인데도). 그러면 미리보기에서
  // 사진이 통째로 안 뜬다 — 실제로 그랬다. CLAUDE.md 제약 16의 <img> 버전.
  // 화면에 그리는 데는 CORS가 필요 없으므로 PDF 경로에서만 붙인다.
  return `<img src="${esc(pdf ? proxied(url) : url)}"${pdf ? ' crossorigin="anonymous"' : ''} style="${style};object-fit:contain"/>`;
};

/**
 * 프로필 사진 — **자르지 않는다**(2026-11-30). 예전엔 3:4 로 잘라 채워서, 로고를 올린 작가는 글자가 잘렸다.
 * 썸네일을 쓰지 않는다(프로필 사진은 작아서 얻을 것이 없고, 옛 파일에는 t800 이 없다).
 */
const portrait = (url: string, maxW: number, maxH: number) => {
  const pdf = imgMode === 'pdf';
  return `<img src="${esc(pdf ? proxied(url) : url)}"${pdf ? ' crossorigin="anonymous"' : ''} style="display:block;max-width:${maxW}px;max-height:${maxH}px;object-fit:contain"/>`;
};

// ── 페이지 껍데기 ──
// 모든 페이지는 정확히 판형 크기의 박스다. 여기서 배경·기본 글꼴·러닝 요소(머리말/꼬리말)를 씌운다.
interface Chrome {
  /** 좌상단 러닝 라벨 (시리즈명 등) */
  running?: string;
  /** 러닝 요소를 아예 끄는 페이지(표지 등) */
  bare?: boolean;
  /** 쪽번호를 끄는 페이지(표지) */
  folio?: false;
  /** 쪽번호를 이만큼 오른쪽에서부터 가운데로(왼쪽이 작품으로 꽉 찬 쪽) */
  folioLeft?: number;
}

/**
 * 쪽번호 자리표 — `page()` 가 심어 두고 `buildPortfolioPages` 가 **마지막에** 실제 번호로 바꾼다.
 *
 * ⚠️ 왜 자리표인가: `page()` 는 자기가 몇 번째 장인지 모른다(장은 여러 빌더가 제각각 만든다).
 *    번호를 인자로 넘기려면 모든 빌더의 시그니처를 바꿔야 하고, 한 군데만 빠뜨리면 **그 장만
 *    번호가 없다**. 자리표는 빠뜨릴 수가 없다.
 * ⚠️ 20~30쪽 문서에서 심사자가 "12쪽 작품"이라고 부를 수 없으면 그건 문서가 아니라 이미지 묶음이다.
 *    표지는 1쪽으로 세되 **찍지 않는다**(인쇄 관례).
 */
const FOLIO = '<!--FOLIO-->';
/** 약력 마지막 쪽의 연락처 자리 — `buildPortfolioPages` 가 채우거나 지운다(`cvPages`) */
const TAIL = '<!--TAIL-->';

/**
 * 본문 영역(패딩). 페이지 안 내용의 세로 크기는 반드시 이 값에서 계산해야 한다 —
 * 상수를 각자 손으로 적었더니 머리말과 작품이 겹치고, 본문이 하단 줄을 뚫고 나갔다. 한 곳에서만 정의한다.
 */
// ⚠️ **여백은 비율이어야 한다 — 상수로 두면 판형을 바꿀 때 작품이 조용히 작아진다.**
// 예전엔 픽셀 상수 하나였는데, `applyDesign` 이 판형(page)만 갈아끼우므로 그 값이
// 크기가 다른 지면에 그대로 쓰였다. 상하 224px 은 A4 세로(1414)에서 15.8% 지만
// 와이드(900)에서는 **24.9%** — 같은 설정인데 지면의 4분의 1이 여백이 된다.
// 레퍼런스(실제 작가 포트폴리오 5종·작품 319점) 실측 최소여백은 **짧은 변의 6%**(중앙값),
// 하위 25% 는 재단선까지 나간다. 우리가 넓었고 그만큼 작품이 작았다.
const PAD_BASE = { top: 132, bottom: 92, x: 82, refW: 1000, refH: 1414 };
/** 러닝 머리말이 앉는 자리. 이것도 지면에 비례해야 여백과 함께 움직인다. */
const runTop = (theme: PortfolioTheme, base: number) => Math.round(base * (theme.page.h / PAD_BASE.refH));
/** 러닝 머리말 덩어리의 실제 높이(12.5px 글자 + 아래 여백 + 룰). 글꼴 크기가 고정이라 안 줄어든다. */
const RUN_H = 31;

/** 판형에 맞춘 본문 여백. 머리말과 겹치지 않도록 위쪽에 바닥을 둔다. */
const PAD = (theme: PortfolioTheme): { top: number; bottom: number; x: number } => {
  const { w, h } = theme.page;
  // 머리말은 고정 높이라 지면이 짧아져도 안 줄어든다 — 비율만 믿으면 겹친다.
  const floor = runTop(theme, 52) + RUN_H + 14;
  return {
    top: Math.max(floor, Math.round(PAD_BASE.top * (h / PAD_BASE.refH))),
    bottom: Math.round(PAD_BASE.bottom * (h / PAD_BASE.refH)),
    x: Math.round(PAD_BASE.x * (w / PAD_BASE.refW)),
  };
};
/** 본문에 실제로 쓸 수 있는 세로·가로 크기 */
const availH = (theme: PortfolioTheme) => { const p = PAD(theme); return theme.page.h - p.top - p.bottom; };
const availW = (theme: PortfolioTheme) => theme.page.w - PAD(theme).x * 2;
const isLandscapePaper = (theme: PortfolioTheme) => theme.page.w >= theme.page.h;

// ── 글자 ──
// 크기는 인쇄 크기로 정한다(1px = 0.21mm, A4). 실제 작가 포트폴리오 5권의 본문은 8.5~11.5pt 인데 우리는 글자의 58% 가 8pt 아래였다(2026-11-30 실측).
//   작가노트·시리즈 소개 17.5px(10.4pt) · 약력 16px(9.5pt) · 작품 설명 15.5px(9.2pt) · 캡션 19 / 14.5px(11.3 / 8.6pt) · 여러 점 쪽 17 / 13.5px · 머리말·쪽번호 12.5px(7.4pt)
const WRAP = 'word-break:keep-all;overflow-wrap:anywhere';
const serifTitle = (theme: PortfolioTheme) => theme.titleSerif ?? (theme.display === SERIF);
const titleWeight = (theme: PortfolioTheme, sans = 600) => (serifTitle(theme) ? 400 : sans);
const bodyText = (theme: PortfolioTheme, px: number): TextStyle => ({ face: faceOfStack(theme.bodyFont ?? SANS), px });
const dispText = (theme: PortfolioTheme, px: number, sans = 600): TextStyle => ({ face: faceOfStack(theme.display), px, bold: !serifTitle(theme) && sans >= 600 });
/** 회색 작은 글자(영문 머리말·쪽 요약) */
const smallCss = (theme: PortfolioTheme) => `font-size:12.5px;line-height:18px;letter-spacing:0.14em;color:${theme.sub}`;

/** 눌리는 글자 — PDF 에서 링크가 된다. ⚠️ `href` 를 달지 않는다: 미리보기는 버튼 안이라 링크가 들어가면 안 되고, 누르면 메일 창이 열린다.
 *  내보내는 쪽(`portfolioExport` 는 자리를 재서, `portfolioPrint` 는 속성을 바꿔서)이 진짜 링크로 만든다. */
const linkTo = (href: string | undefined, inner: string, style = '') =>
  (href ? `<a data-href="${esc(href)}" style="color:inherit;text-decoration:none;${style}">${inner}</a>` : inner);

function page(theme: PortfolioTheme, data: PortfolioBookData, inner: string, chrome: Chrome = {}): string {
  const { w, h } = theme.page;
  const shell = (content: string) =>
    `<div style="position:relative;width:${w}px;height:${h}px;background:${theme.bg};font-family:${theme.bodyFont ?? SANS};color:${theme.ink};overflow:hidden;box-sizing:border-box">${content}</div>`;

  const p = PAD(theme);
  const folio = chrome.folio === false ? ''
    : `<div style="position:absolute;left:${chrome.folioLeft ?? 0}px;right:0;bottom:${Math.max(18, Math.round(p.bottom * 0.42))}px;text-align:center;font-size:12.5px;line-height:15px;letter-spacing:0.14em;color:${theme.sub}">${FOLIO}</div>`;

  if (chrome.bare) return shell(inner + folio);

  // 얇은 상단 룰. ⚠️ 머리말 자리도 **여백과 같은 비율로** 내린다. 여백만 비례시키고 이걸 고정하면
  //    짧은 판형(와이드 900)에서 머리말이 본문 시작선을 넘어 작품과 겹친다.
  const deco = `
      <div style="position:absolute;top:${runTop(theme, 52)}px;left:${p.x}px;right:${p.x}px;display:flex;justify-content:space-between;gap:24px;
                  border-bottom:1px solid ${theme.line};padding-bottom:14px;font-size:12.5px;line-height:16px;letter-spacing:0.14em;color:${theme.sub}">
        <span style="min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc((chrome.running || 'PORTFOLIO').toUpperCase())}</span>
        <span style="letter-spacing:0.08em;white-space:nowrap">${esc(bookName(data))}</span>
      </div>`;
  return shell(`${deco}<div style="position:relative;width:${w}px;height:${h}px;box-sizing:border-box;padding:${p.top}px ${p.x}px ${p.bottom}px;display:flex;flex-direction:column">${inner}</div>${folio}`);
}

// ── 표지 = 디자인된 레이아웃(고르는 15종 + 디자인의 표지 5) ──
// ⚠️ 대표작은 어디서도 자르지 않는다(object-fit:contain via img()). 크롭 금지 — 회귀 테스트가 잡는다.
// 각 레이아웃은 손으로 구성한 '진짜 디자인'이다(위계·균형·여백). 색·글꼴은 theme 토큰이라 자유 재스타일.
// ⚠️ 실서버 40명 조사 결과: 한줄소개 0명·작가노트 대부분 없음·작품 중앙 8점. 그래서 표지는
//    **이름 + (선택)대표작/여러작품 + 연도**만으로 아름다워야 한다(태그라인 의존 금지, 있으면 보너스).
// 안전: 표지는 고정 page(overflow:hidden) 안 absolute라 페이지를 못 넘긴다. 이름은 fitTitle 로 자동 축소.

interface CoverArgs {
  name: string; year: string; hero?: string; images: string[]; eyebrow: string;
  showEyebrow: boolean; showYear: boolean; nameAccent: boolean; textScale: number;
  /** `images` 와 나란한 가로/세로 비율(모르면 1) — 여러 작품 표지가 칸을 그림 모양에 맞추는 데 쓴다 */
  aspects: number[];
  /** `images` 와 나란히, 사진의 비율을 실제로 아는가 */
  known: boolean[];
  /** 이 표지의 글꼴·굵기로 잰 이름의 폭을 묻는 데 쓴다 */
  theme: PortfolioTheme;
  /** 실린 작품의 제작연도 범위("2021–2026"). 없으면 '' */
  yearRange: string;
}

const EYEBROW = 'ARTWORK PORTFOLIO';
// 이름 글자 크기를 칸에 맞춘다 — basePx 에서 시작해 maxLines 안에 들어올 때까지 줄인다(minPx 하한).
// ⚠️ 글자 수로 어림하지 말 것 — 영문 이름(글자 폭이 한글의 절반)이 쓸데없이 작아졌다. 글꼴의 실제 폭으로 잰다(`portfolioMetrics`).
function fitTitle(theme: PortfolioTheme, name: string, basePx: number, slotW: number, maxLines: number, minPx = 32, lsEm = 0): number {
  let px = basePx;
  while (px > minPx && countLines(name, { ...dispText(theme, px, 800), ls: px * lsEm }, slotW) > maxLines) px -= 2;
  return px;
}
// 슬라이더(글자 크기 배율) 적용 후 fit — base·min 을 textScale 로 늘리거나 줄인다. 여전히 폭·줄수로 바운드(안전).
function ft(v: CoverArgs, base: number, slotW: number, maxLines: number, minPx = 32, lsEm = 0.1): number {
  return fitTitle(v.theme, v.name, Math.round(base * v.textScale), slotW, maxLines, Math.max(18, Math.round(minPx * v.textScale)), lsEm);
}
// 표지 전용 이미지 — coverImgScale(그림 크기 슬라이더) 반영. body 는 이 헬퍼를 안 쓴다.
const cImg = (url: string, maxWpct: number, maxHpct: number, extra = '') =>
  img(url, `max-width:${Math.round(maxWpct * coverImgScale)}%;max-height:${Math.round(maxHpct * coverImgScale)}%;display:block${extra}`);
// 이미지 + **주변 음영(패널)이 함께** 축소되게 — 그림 크기 슬라이더가 이미지만 줄이면 패널이 남아 어색했다.
// 패널을 영역의 coverImgScale% 로 만들고 그 안을 이미지가 100% 채운다(비율 유지). 패널·그림이 같이 줄어든다.
const fillImg = (url: string) => img(url, 'max-width:100%;max-height:100%;display:block');
const panelBox = (bg: string | undefined, inner: string) =>
  `<div style="width:${Math.round(100 * coverImgScale)}%;height:${Math.round(100 * coverImgScale)}%;display:flex;align-items:center;justify-content:center;${bg ? `background:${bg};` : ''}box-sizing:border-box;overflow:hidden">${inner}</div>`;
const titleCss = (theme: PortfolioTheme, px: number, color: string, ls: string) =>
  `font-family:${theme.display};font-size:${px}px;line-height:1.06;font-weight:${titleWeight(theme, 800)};letter-spacing:${ls};color:${color};${WRAP}`;
const heroBox = (hero: string, x: string, panel?: string) =>
  `<div style="position:absolute;${x};display:flex;align-items:center;justify-content:center;box-sizing:border-box">
     ${panelBox(panel, fillImg(hero))}</div>`;
// 여러 작품 그리드 셀 — contain(크롭 금지). url 이 비면 **빈 칸**(패널만 그려 자리를 표시한다).
// ⚠️ **그림이 있는 칸 뒤에는 패널을 깔지 않는다** — 아래 `softPanel` 주석 참고.
const gridCell = (theme: PortfolioTheme, url: string) =>
  `<div style="display:flex;align-items:center;justify-content:center;overflow:hidden">${panelBox(url ? undefined : softPanel(theme), url ? fillImg(url) : '')}</div>`;

type CoverRender = (theme: PortfolioTheme, data: PortfolioBookData, v: CoverArgs) => string;

/**
 * 소프트 패널색 — 글자색을 배경에 5% 섞은 옅은 면.
 *
 * ⚠️⚠️ **작품 그림 뒤에 깔지 말 것** (2026-09-13 전수 제거).
 * 그림은 자르지 않으므로(§18 `object-fit:contain`) 슬롯 비율과 그림 비율이 다른 만큼 **판이 드러난다**.
 * 실측(실서버 작가 5명 렌더): 표지 4점 격자는 판의 **30%** 만 그림이 덮었고(70% 가 회색),
 * 사진 오른쪽 38% · 반색반사진 62% · **전면 배치 작품 페이지는 65%** 였다 —
 * 27쪽 내내 좌우로 회색 띠가 붙었다. 매트처럼 보이지도 않는다(사방이 균등해야 매트인데
 * 한 축만 뜬다). 보는 사람은 **파일이 깨졌다**고 읽는다.
 * 이미 격자(`gridWorksPage`)는 칸을 비율대로 잡아 판이 안 보이는데(실측 덮음 100%),
 * 그 개정이 **표지와 전면 배치에는 안 갔던 것**이다(§45 정렬 격자와 같은 문제).
 *
 * 지금 이 색을 쓰는 곳은 둘뿐이다:
 *   ① `coverFullTint` 의 **전면 틴트 배경**(그림 뒤가 아니라 지면 전체가 그 색인 디자인)
 *   ② 표지 편집에서 **비운 칸**(`gridCell(url='')`) — 그림이 없으니 판이 곧 '여기 자리가 있다'는 표시다
 * 새로 쓸 일이 생기면 **그림 뒤인지** 먼저 볼 것. 그림 뒤면 답은 '깔지 않는다'다.
 */
// ⚠️ **CSS `color-mix()` 로 쓰지 말 것.** 크롬은 이걸 `color(srgb …)` 로 계산해 내리는데
//    html2canvas 1.4.1 이 `color()` 를 파싱하다 던져 **PDF 저장이 통째로 실패**한다
//    (표지 21종 중 13종 · 작품 레이아웃 6종 중 4종이 이 함수를 쓴다 = 조합의 87%).
//    PPTX 는 더 나쁘다 — `hexOf()` 가 `rgba?()` 만 받아 null 이 되고 배경 도형이 조용히 빠진다.
//    화면(크롬)에서는 둘 다 멀쩡해 보여서 눈으로는 절대 안 잡힌다. hex 로 미리 섞어 둘 것.
const softPanel = (theme: PortfolioTheme) => mixHex(theme.ink, theme.bg, 0.95);
const nc = (theme: PortfolioTheme, v: CoverArgs) => (v.nameAccent ? theme.accent : theme.ink);
const metaLine = (v: CoverArgs) => [v.showEyebrow ? esc(v.eyebrow) : '', v.showYear ? esc(v.year) : ''].filter(Boolean).join(' · ');
const shell = (theme: PortfolioTheme, data: PortfolioBookData, inner: string) =>
  page(theme, data, `<div style="position:absolute;inset:0;background:${theme.bg}"></div>${inner}`, { bare: true, folio: false });

// ── 타이포(이미지 없음) ──
const coverSerifCenter: CoverRender = (t, d, v) => { const { w } = t.page; const px = ft(v, 92, w - 260, 2);
  return shell(t, d, `<div style="position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);text-align:center;padding:0 130px;box-sizing:border-box">
    ${v.showEyebrow ? `<div style="font-size:13.5px;letter-spacing:0.32em;color:${t.sub}">${esc(v.eyebrow)}</div>` : ''}
    <div style="margin-top:40px;${titleCss(t, px, nc(t, v), '0.1em')};text-align:center">${esc(v.name)}</div>
    <div style="margin:38px auto 0;width:64px;height:2px;background:${t.accent}"></div>
    ${v.showYear ? `<div style="margin-top:34px;font-size:15px;letter-spacing:0.28em;color:${t.sub}">${esc(v.year)}</div>` : ''}
</div>`); };

const coverStacked: CoverRender = (t, d, v) => { const P = 96, px = ft(v, 118, t.page.w - 2 * P, 2);
  return shell(t, d, `
    ${v.showEyebrow ? `<div style="position:absolute;left:${P}px;right:${P}px;top:120px;font-size:13.5px;letter-spacing:0.32em;color:${t.sub}">${esc(v.eyebrow)}</div>` : ''}
    <div style="position:absolute;left:${P}px;right:${P}px;top:46%;transform:translateY(-50%);text-align:center"><div style="${titleCss(t, px, nc(t, v), '0.14em')};text-align:center">${esc(v.name)}</div>
</div>
    <div style="position:absolute;left:${P}px;right:${P}px;bottom:120px;display:flex;justify-content:space-between;font-size:14px;letter-spacing:0.24em;color:${t.sub}"><span>SELECTED WORKS${v.yearRange ? ` ${esc(v.yearRange)}` : ''}</span>${v.showYear ? `<span>${esc(v.year)}</span>` : '<span></span>'}</div>`); };


const coverNameplate: CoverRender = (t, d, v) => { const px = ft(v, 72, t.page.w - 400, 2);
  return shell(t, d, `<div style="position:absolute;left:170px;right:170px;top:50%;transform:translateY(-50%);border:1px solid ${t.line};padding:64px 34px;text-align:center;box-sizing:border-box">
    ${v.showEyebrow ? `<div style="font-size:13.5px;letter-spacing:0.3em;color:${t.sub};margin-bottom:26px">${esc(v.eyebrow)}</div>` : ''}
    <div style="${titleCss(t, px, nc(t, v), '0.08em')};text-align:center">${esc(v.name)}</div>
    <div style="margin:26px auto 0;width:50px;height:2px;background:${t.accent}"></div>
    ${v.showYear ? `<div style="margin-top:24px;font-size:14px;letter-spacing:0.28em;color:${t.sub}">${esc(v.year)}</div>` : ''}</div>`); };

// ── 단일 이미지 ──
// ⚠️ **사진 높이를 고정하고 글을 그 아래 붙이지 말 것 — 아래가 통째로 빈다.**
// 예전엔 사진이 `height: h*0.5`, 글 블록이 `top: 100+imgH+56` 이라 A4 세로에서 하단 **28.7%**(414px)가
// 빈 채로 남았다(위는 7.1%). 한 줄 소개가 있으면 그 자리를 메우게 돼 있었는데 —
// **실서버 작가 81명 중 한 줄 소개를 채운 사람은 0명**이다. 즉 예외가 아니라 **전원**이 그 표지를 받았다.
// 지금은 위아래를 다 잡은 flex 기둥이다: 글은 바닥에 앉고 사진이 남는 높이를 **전부** 가져간다.
// 소개가 있든 없든 구성이 안 무너진다. 21종을 전수 측정해 비대칭인 건 이것 하나였다
// (`serifCenter`·`nameplate`·`accentField` 는 위아래가 같이 비는 **가운데 정렬**이라 의도된 구성 — 건드리지 말 것).
// ⚠️ **그림도 이름도 왼쪽 선 하나에** (2026-11-30). 예전엔 그림은 가운데, 이름은 왼쪽이라 축이 둘이었다 — 세로 작품 표지에서 그림과 이름의 왼쪽 끝이 어긋나 보였다.
const coverBandTop: CoverRender = (t, d, v) => { const { h } = t.page; const P = PAD(t).x, slotW = availW(t), px = ft(v, 88, slotW, 2, 32, 0);
  const top = Math.round(h * 0.068), bot = Math.round(h * 0.064);   // 고정 px 금지 — 판형에 비례
  return shell(t, d, `
    <div style="position:absolute;left:${P}px;right:${P}px;top:${top}px;bottom:${bot}px;display:flex;flex-direction:column">
      <div style="flex:1;min-height:0;display:flex;align-items:center;justify-content:flex-start">
        ${v.hero ? `<div style="width:${Math.round(100 * coverImgScale)}%;height:${Math.round(100 * coverImgScale)}%;display:flex;align-items:center;justify-content:flex-start">${fillImg(v.hero)}</div>` : ''}
      </div>
      <div style="flex:0 0 auto;margin-top:${Math.round(h * 0.04)}px">
        <div style="width:56px;height:3px;background:${t.accent};margin-bottom:24px"></div>
        ${metaLine(v) ? `<div style="font-size:13.5px;letter-spacing:0.26em;color:${t.sub};margin-bottom:12px">${metaLine(v)}</div>` : ''}
        <div style="${titleCss(t, px, nc(t, v), '0')};line-height:1.15">${esc(v.name)}</div>
      </div>
    </div>`); };

const coverBandBottom: CoverRender = (t, d, v) => { const { w, h } = t.page; const P = 90, px = ft(v, 78, w - 2 * P, 2);
  return shell(t, d, `
    <div style="position:absolute;left:${P}px;right:${P}px;top:120px;text-align:center">
      ${v.showEyebrow ? `<div style="font-size:13.5px;letter-spacing:0.32em;color:${t.sub};margin-bottom:24px">${esc(v.eyebrow)}</div>` : ''}
      <div style="${titleCss(t, px, nc(t, v), '0.06em')};text-align:center">${esc(v.name)}</div>
      <div style="margin:26px auto 0;width:56px;height:2px;background:${t.accent}"></div></div>
    ${v.hero ? heroBox(v.hero, `left:${P}px;right:${P}px;top:${Math.round(h * 0.42)}px;bottom:110px`) : ''}
    ${v.showYear ? `<div style="position:absolute;left:0;right:0;bottom:60px;text-align:center;font-size:14px;letter-spacing:0.28em;color:${t.sub}">${esc(v.year)}</div>` : ''}`); };

// ⚠️ 액자 표지의 사진은 크게 — 예전엔 좌우 160px·위 420px 을 비워 사진이 지면의 30% 였다(실측 G 와 같은 병: 자신감 없음).
//    골든은 표지 사진을 지면 끝까지 밀어붙인다. 자르지는 않되(사용자 결정) 여백을 최소로 줄인다.
const coverMatted: CoverRender = (t, d, v) => { const { w, h } = t.page; const P = Math.round(w * 0.1); const px = ft(v, 70, w - 200, 2);
  return shell(t, d, `
    <div style="position:absolute;left:0;right:0;top:${Math.round(h * 0.075)}px;text-align:center;padding:0 100px;box-sizing:border-box">
      ${v.showEyebrow ? `<div style="font-size:13.5px;letter-spacing:0.32em;color:${t.sub};margin-bottom:20px">${esc(v.eyebrow)}</div>` : ''}
      <div style="${titleCss(t, px, nc(t, v), '0.08em')};text-align:center">${esc(v.name)}</div></div>
    ${v.hero ? heroBox(v.hero, `left:${P}px;right:${P}px;top:${Math.round(h * 0.235)}px;bottom:${Math.round(h * 0.11)}px;border:1px solid ${t.line};padding:${Math.round(w * 0.032)}px`) : ''}
    ${v.showYear ? `<div style="position:absolute;left:0;right:0;bottom:${Math.round(h * 0.055)}px;text-align:center;font-size:14px;letter-spacing:0.28em;color:${t.sub}">${esc(v.year)}</div>` : ''}`); };

const coverFullTint: CoverRender = (t, d, v) => { const px = ft(v, 72, t.page.w - 220, 2);
  return page(t, d, `<div style="position:absolute;inset:0;background:${softPanel(t)}"></div>
    ${v.hero ? `<div style="position:absolute;left:0;right:0;top:60px;bottom:260px;display:flex;align-items:center;justify-content:center">${cImg(v.hero, 82, 100)}</div>` : ''}
    <div style="position:absolute;left:0;right:0;bottom:110px;text-align:center;padding:0 110px;box-sizing:border-box">
      <div style="${titleCss(t, px, nc(t, v), '0.06em')};text-align:center">${esc(v.name)}</div>
      ${metaLine(v) ? `<div style="margin-top:18px;font-size:14px;letter-spacing:0.26em;color:${t.sub}">${metaLine(v)}</div>` : ''}</div>`, { bare: true, folio: false }); };

const coverSquareHero: CoverRender = (t, d, v) => { const { w, h } = t.page; const P = 96, px = ft(v, 60, w - 200, 2);
  const areaH = h - 96 - 320; const sq = Math.round(Math.max(200, Math.min(w - 2 * P, areaH)) * coverImgScale);
  return shell(t, d, `
    ${v.hero ? `<div style="position:absolute;left:0;right:0;top:96px;bottom:320px;display:flex;align-items:center;justify-content:center"><div style="width:${sq}px;height:${sq}px;display:flex;align-items:center;justify-content:center">${fillImg(v.hero)}</div></div>` : ''}
    <div style="position:absolute;left:0;right:0;bottom:60px;height:236px;text-align:center;padding:0 100px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center">
      <div style="${titleCss(t, px, nc(t, v), '0.08em')};text-align:center">${esc(v.name)}</div>
      <div style="margin:20px auto 0;width:54px;height:2px;background:${t.accent}"></div>
      ${metaLine(v) ? `<div style="margin-top:16px;font-size:14px;letter-spacing:0.26em;color:${t.sub}">${metaLine(v)}</div>` : ''}
</div>`); };

const coverSide: CoverRender = (t, d, v) => { const { w, h } = t.page; const iw = Math.round(w * 0.52); const slotW = Math.round(w * 0.4) - 6; const px = ft(v, 74, slotW, 3);
  return shell(t, d, `
    ${v.hero ? heroBox(v.hero, `right:0;top:0;height:${h}px;width:${iw}px;padding:60px`) : ''}
    <div style="position:absolute;left:90px;width:${Math.round(w * 0.4)}px;top:50%;transform:translateY(-50%)">
      ${v.showEyebrow ? `<div style="font-size:13.5px;letter-spacing:0.26em;color:${t.accent};font-weight:700;margin-bottom:20px">${esc(v.eyebrow)}</div>` : ''}
      <div style="${titleCss(t, px, nc(t, v), '0.02em')};line-height:1.04">${esc(v.name)}</div>
      <div style="margin-top:26px;width:56px;height:3px;background:${t.accent}"></div>
      ${v.showYear ? `<div style="margin-top:22px;font-size:14px;letter-spacing:0.28em;color:${t.sub}">${esc(v.year)}</div>` : ''}
</div>`); };


// ⚠️ 여러 작품 표지의 칸은 **그림 모양에 맞춰** 잡는다 (2026-09-16). 예전엔 칸을 `1fr` 로 균등 분할해서
//    가로 그림 넷이면 칸의 위아래가, 세로 그림이면 좌우가 비어 격자가 성겨 보였다(실측 G: 사진이 작고 위쪽 몰림).
//    칸 높이를 네 그림의 중앙 비율로 정하고 격자 덩어리를 영역 안에서 가운데 두면 칸과 그림이 맞는다(자르지 않고).
const coverGrid2x2: CoverRender = (t, d, v) => { const { w, h } = t.page; const P = 96, gap = 16, px = ft(v, 56, w - 2 * P, 2); const g = v.images.slice(0, 4);
  const areaTop = Math.round(h * 0.068), areaBottom = Math.round(h * 0.21);
  const areaW = w - 2 * P, areaH = h - areaTop - areaBottom;
  const asp = v.aspects.slice(0, 4).filter((a) => a > 0).sort((a, b) => a - b);
  const median = asp.length ? asp[Math.floor(asp.length / 2)]! : 1;
  const cellW = (areaW - gap) / 2;
  const cellH = Math.min(cellW / median, (areaH - gap) / 2);
  return shell(t, d, `
    <div style="position:absolute;left:${P}px;right:${P}px;top:${areaTop}px;height:${areaH}px;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:${Math.round(cellH)}px ${Math.round(cellH)}px;gap:${gap}px;align-content:center">${g.map((u) => gridCell(t, u)).join('')}</div>
    <div style="position:absolute;left:${P}px;right:${P}px;bottom:${Math.round(h * 0.045)}px;height:${Math.round(h * 0.15)}px;display:flex;flex-direction:column;justify-content:center">
      <div style="width:56px;height:4px;background:${t.accent};margin-bottom:18px"></div>
      <div style="${titleCss(t, px, nc(t, v), '0.02em')}">${esc(v.name)}</div>
      ${metaLine(v) ? `<div style="margin-top:14px;font-size:13.5px;letter-spacing:0.26em;color:${t.sub}">${metaLine(v)}</div>` : ''}
</div>`); };

// 1점 크게 + 2점 — 큰 칸의 높이가 작은 두 칸을 합친 높이와 **정확히 같아야** 한 덩어리로 읽힌다.
// 칸 폭은 각 그림의 비율에서 나온다(큰 칸 = H×a₁, 작은 열 = (H−gap)/2 × max(a₂,a₃)). 그림이 칸을 채우므로 정렬이 맞는다(실측 I 수정).
const coverMosaic: CoverRender = (t, d, v) => { const { w, h } = t.page; const P = 96, gap = 16, px = ft(v, 60, w - 2 * P, 2); const g = v.images.slice(0, 3);
  const areaTop = Math.round(h * 0.068), areaBottom = Math.round(h * 0.21);
  const areaW = w - 2 * P, areaH = h - areaTop - areaBottom;
  const a1 = v.aspects[0] ?? 1, aS = Math.max(v.aspects[1] ?? 1, v.aspects[2] ?? 1);
  // W(H) = H·a1 + gap + (H−gap)/2·aS ≤ areaW
  const H = Math.min(areaH, (areaW - gap + (gap * aS) / 2) / (a1 + aS / 2));
  const bigW = Math.round(H * a1), smallH = Math.round((H - gap) / 2), colW = Math.round(smallH * aS);
  return shell(t, d, `
    <div style="position:absolute;left:${P}px;right:${P}px;top:${areaTop}px;height:${areaH}px;display:flex;align-items:center;justify-content:center">
      <div style="display:grid;grid-template-columns:${bigW}px ${colW}px;grid-template-rows:${smallH}px ${smallH}px;gap:${gap}px">
        <div style="grid-row:1 / span 2;overflow:hidden;display:flex;align-items:center;justify-content:center">${panelBox(g[0] ? undefined : softPanel(t), g[0] ? fillImg(g[0]) : '')}</div>
        ${gridCell(t, g[1] ?? '')}${gridCell(t, g[2] ?? '')}
      </div>
    </div>
    <div style="position:absolute;left:${P}px;right:${P}px;bottom:${Math.round(h * 0.045)}px;height:${Math.round(h * 0.15)}px;display:flex;flex-direction:column;justify-content:center">
      <div style="${titleCss(t, px, nc(t, v), '0.02em')}">${esc(v.name)}</div>
      ${metaLine(v) ? `<div style="margin-top:14px;font-size:13.5px;letter-spacing:0.26em;color:${t.sub}">${metaLine(v)}</div>` : ''}
</div>`); };


const coverAccentField: CoverRender = (t, d, v) => { const px = ft(v, 92, t.page.w - 260, 2);
  return page(t, d, `<div style="position:absolute;inset:0;background:${t.accent}"></div>
    <div style="position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);text-align:center;color:${t.bg};padding:0 120px;box-sizing:border-box">
      ${v.showEyebrow ? `<div style="font-size:13.5px;letter-spacing:0.32em;opacity:.9">${esc(v.eyebrow)}</div>` : ''}
      <div style="margin-top:36px;${titleCss(t, px, t.bg, '0.1em')};text-align:center">${esc(v.name)}</div>
      <div style="margin:34px auto 0;width:60px;height:2px;background:${t.bg};opacity:.8"></div>
      ${v.showYear ? `<div style="margin-top:30px;font-size:14px;letter-spacing:0.28em;opacity:.9">${esc(v.year)}</div>` : ''}
</div>`, { bare: true, folio: false }); };

const coverColorBand: CoverRender = (t, d, v) => { const { w, h } = t.page; const P = 90, bandH = Math.round(h * 0.32), px = ft(v, 80, w - 2 * P, 2);
  return shell(t, d, `
    <div style="position:absolute;left:0;top:0;width:${w}px;height:${bandH}px;background:${t.accent};color:${t.bg};display:flex;flex-direction:column;justify-content:center;padding:0 ${P}px;box-sizing:border-box">
      ${metaLine(v) ? `<div style="font-size:13.5px;letter-spacing:0.28em;opacity:.9;margin-bottom:16px">${metaLine(v)}</div>` : ''}
      <div style="${titleCss(t, px, t.bg, '0.02em')}">${esc(v.name)}</div></div>
    ${v.hero ? heroBox(v.hero, `left:${P}px;right:${P}px;top:${bandH + 56}px;bottom:90px`) : ''}`); };

const coverSplit: CoverRender = (t, d, v) => { const { w, h } = t.page; const lw = Math.round(w * 0.46); const px = ft(v, 74, lw - 120, 3);
  return shell(t, d, `
    <div style="position:absolute;left:0;top:0;height:${h}px;width:${lw}px;background:${t.accent};color:${t.bg};display:flex;flex-direction:column;justify-content:center;padding:0 60px;box-sizing:border-box">
      ${v.showEyebrow ? `<div style="font-size:13.5px;letter-spacing:0.28em;opacity:.9;margin-bottom:20px">${esc(v.eyebrow)}</div>` : ''}
      <div style="${titleCss(t, px, t.bg, '0.02em')};line-height:1.05">${esc(v.name)}</div>
      <div style="margin-top:28px;width:56px;height:3px;background:${t.bg};opacity:.85"></div>
      ${v.showYear ? `<div style="margin-top:22px;font-size:14px;letter-spacing:0.28em;opacity:.9">${esc(v.year)}</div>` : ''}</div>
    ${v.hero ? heroBox(v.hero, `right:0;top:0;height:${h}px;left:${lw}px;padding:56px`) : ''}`); };

// ── 미니멀 ──

const coverRuleFrame: CoverRender = (t, d, v) => { const { h } = t.page; const px = ft(v, 64, t.page.w - 320, 2);
  return shell(t, d, `
    <div style="position:absolute;inset:52px;border:1px solid ${t.line}"></div>
    <div style="position:absolute;inset:60px;border:1px solid ${t.line}"></div>
    <div style="position:absolute;left:0;right:0;top:150px;text-align:center;padding:0 150px;box-sizing:border-box">
      ${v.showEyebrow ? `<div style="font-size:13.5px;letter-spacing:0.3em;color:${t.sub};margin-bottom:20px">${esc(v.eyebrow)}</div>` : ''}
      <div style="${titleCss(t, px, nc(t, v), '0.08em')};text-align:center">${esc(v.name)}</div></div>
    ${v.hero ? heroBox(v.hero, `left:150px;right:150px;top:${Math.round(h * 0.32)}px;bottom:210px`) : ''}
    ${v.showYear ? `<div style="position:absolute;left:0;right:0;bottom:110px;text-align:center;font-size:14px;letter-spacing:0.28em;color:${t.sub}">${esc(v.year)}</div>` : ''}`); };

// ── 디자인의 표지 (2026-11-30) ──
// 디자인 카드와 한 벌인 표지다. 고르는 15종과 따로 둔다 — 카드를 누르면 함께 오고, [표지] 탭에는 지금 디자인의 것만 맨 앞에 보인다.
// 왜 새로 짰나: '에디토리얼'(사진 오른쪽)과 '다크 룩북'(반색·반사진)은 세로 용지에서 그림이 지면의 10분의 1쯤이었고, '작품 우선' 은 작품이 여백에 갇혀 있었다.
// ⚠️ 여기서도 **자르지 않는다** — 지면 끝까지 가는 표지는 폭(또는 높이)을 꽉 채우되 비율은 그대로다.

/** 칸 안에 비율대로 — 그림의 실제 크기(px) */
function coverFit(v: CoverArgs, i: number, maxW: number, maxH: number): { w: number; h: number } {
  const a = v.aspects[i] ?? 1;
  const W = maxW * coverImgScale, H = maxH * coverImgScale;
  const w = Math.min(W, H * a);
  return { w: Math.round(w), h: Math.round(w / a) };
}
/** 정확히 그 크기로 놓인 그림 — 비율을 아는 사진은 칸을 꽉 채운다(미리보기 썸네일도 같은 크기) */
const coverWork = (v: CoverArgs, i: number, f: { w: number; h: number }) =>
  `<div style="width:${f.w}px;height:${f.h}px;display:flex;align-items:center;justify-content:center">${
    img(v.images[i] ?? '', v.known[i] ? 'display:block;max-width:100%;min-width:100%' : 'display:block;max-width:100%;max-height:100%')}</div>`;
const tiny = (t: PortfolioTheme, extra = '') => `font-size:14px;letter-spacing:0.22em;color:${t.sub};${extra}`;

/** 미니멀 — 이름은 작게 위에, 작품은 왼쪽 아래에. 나머지는 비운다 */
const coverQuiet: CoverRender = (t, d, v) => { const { w, h } = t.page; const P = PAD(t).x, land = w >= h;
  const px = ft(v, 44, (w - 2 * P) * 0.72, 2, 28, 0);
  const f = coverFit(v, 0, land ? w * 0.44 : w * 0.56, h * (land ? 0.6 : 0.495));
  const bot = Math.round(h * 0.085), top = Math.round(h * 0.068);
  return shell(t, d, `
    <div style="position:absolute;left:${P}px;right:${Math.round(w * 0.28)}px;top:${top}px;${titleCss(t, px, nc(t, v), '0')};line-height:1.2">${esc(v.name)}</div>
    ${v.showYear ? `<div style="position:absolute;right:${P}px;top:${top + 12}px;${tiny(t)}">${esc(v.year)}</div>` : ''}
    ${v.hero ? `<div style="position:absolute;left:${P}px;bottom:${bot}px">${coverWork(v, 0, f)}</div>` : ''}
    ${v.showEyebrow ? `<div style="position:absolute;right:${P}px;bottom:${bot}px;${tiny(t)}">${esc(v.eyebrow)}</div>` : ''}`); };

/** 에디토리얼 — 큰 이름, 오른쪽 아래의 작품 */
const coverHeadline: CoverRender = (t, d, v) => { const { w, h } = t.page; const P = PAD(t).x, land = w >= h;
  const top = Math.round(h * 0.062), bot = Math.round(h * 0.068);
  const f = land ? coverFit(v, 0, w * 0.5, h - top - bot) : coverFit(v, 0, w - 2 * P - 116, h * 0.636);
  const nameW = land ? Math.max(260, w - 2 * P - f.w - 56) : w - 2 * P;
  const px = ft(v, land ? 112 : 148, nameW, 2, 40, 0);
  return shell(t, d, `
    <div style="position:absolute;left:${P}px;width:${Math.round(nameW)}px;top:${top}px">
      <div style="${titleCss(t, px, nc(t, v), '-0.02em')};line-height:1.05">${esc(v.name)}</div>
      ${v.showEyebrow ? `<div style="margin-top:${land ? 30 : 46}px;font-size:14px;letter-spacing:0.24em;color:${t.accent};font-weight:600">${esc(v.eyebrow)}</div>` : ''}
    </div>
    ${v.showYear ? `<div style="position:absolute;left:${P}px;bottom:${bot}px;font-size:15px;line-height:1.7;color:${t.sub}">${v.yearRange.includes('–') ? `${esc(v.yearRange.split('–')[0]!)}<br/>–${esc(v.yearRange.split('–')[1]!)}` : esc(v.yearRange || v.year)}</div>` : ''}
    ${v.hero ? `<div style="position:absolute;right:${P}px;bottom:${bot}px">${coverWork(v, 0, f)}</div>` : ''}`); };

/** 작품 우선 — 작품이 지면 끝까지(자르지 않고 폭에 꽉). 이름은 그 아래 */
const coverBleed: CoverRender = (t, d, v) => { const { w, h } = t.page; const P = PAD(t).x, land = w >= h;
  const a = v.aspects[0] ?? 1;
  const meta = [v.showEyebrow ? esc(v.eyebrow) : '', v.showYear ? esc(v.year) : ''].filter(Boolean).join(' ');
  if (land && a < 1.15) {   // 가로 용지의 세로 작품 — 오른쪽에 높이를 꽉 채워
    const f = coverFit(v, 0, w * 0.62, h);
    const nameW = w - f.w - P - 56, px = ft(v, 60, nameW, 3, 30, 0);
    return shell(t, d, `
      ${v.hero ? `<div style="position:absolute;right:0;bottom:0">${coverWork(v, 0, f)}</div>` : ''}
      <div style="position:absolute;left:${P}px;width:${Math.round(nameW)}px;bottom:${Math.round(h * 0.08)}px">
        <div style="${titleCss(t, px, nc(t, v), '-0.01em')};line-height:1.2">${esc(v.name)}</div>
        ${meta ? `<div style="margin-top:22px;${tiny(t)}">${meta}</div>` : ''}
      </div>`);
  }
  const strip = land ? 118 : 160;                                   // 이름이 앉는 아래 띠
  // 폭을 못 채우는 세로 작품은 오른쪽 위 귀에 붙이고 왼쪽 끝을 이름의 왼쪽 끝까지만 — 몇 px 모자란 흰 띠가 남으면 잘못 놓인 것으로 보인다
  const narrow = (h - strip) * a < w - 2;
  const f = coverFit(v, 0, narrow ? w - P : w, h - strip);
  const full = h - strip - f.h;                                     // 그림이 띠까지 못 닿고 남는 높이
  const top = full > h * 0.12 && !narrow ? Math.round(full * 0.45) : 0;
  const side = narrow || f.w < w - 2 ? 'flex-end' : 'center';
  const px = ft(v, land ? 46 : 52, w - 2 * P - 260, 2, 28, 0);
  return shell(t, d, `
    ${v.hero ? `<div style="position:absolute;left:0;right:0;top:${top}px;display:flex;justify-content:${side}">${coverWork(v, 0, f)}</div>` : ''}
    <div style="position:absolute;left:${P}px;right:${P}px;bottom:${land ? 34 : 52}px;display:flex;justify-content:space-between;align-items:baseline;gap:32px">
      <div style="${titleCss(t, px, nc(t, v), '-0.01em')};line-height:1.15">${esc(v.name)}</div>
      ${meta ? `<div style="${tiny(t, 'white-space:nowrap')}">${meta}</div>` : ''}
    </div>`); };

/** 다크 룩북 — 강조색 막대와 큰 이름, 작품은 지면 폭을 가득 */
const coverLookbook: CoverRender = (t, d, v) => { const { w, h } = t.page; const P = PAD(t).x, land = w >= h;
  const a = v.aspects[0] ?? 1;
  const bar = `<div style="width:56px;height:5px;background:${t.accent}"></div>`;
  const foot = `<div style="position:absolute;left:${P}px;right:${P}px;bottom:${Math.round(h * 0.068)}px;display:flex;justify-content:space-between;gap:24px;${tiny(t)}"><span>${v.showEyebrow ? esc(v.eyebrow) : ''}</span><span>${v.showYear ? esc(v.year) : ''}</span></div>`;
  if (land || a < 1.15) {   // 세로·정사각 작품(과 가로 용지) — 오른쪽 끝까지, 아래로 붙여
    const f = land ? coverFit(v, 0, w * 0.56, h) : coverFit(v, 0, w * 0.84, h * 0.7);
    const nameW = land ? w - f.w - P - 56 : w - 2 * P;
    const px = ft(v, land ? 80 : 92, nameW, land ? 3 : 2, 36, 0);
    return shell(t, d, `
      ${v.hero ? `<div style="position:absolute;right:0;bottom:${land ? Math.round((h - f.h) / 2) : 0}px">${coverWork(v, 0, f)}</div>` : ''}
      <div style="position:absolute;left:${P}px;width:${Math.round(nameW)}px;top:${Math.round(h * (land ? 0.16 : 0.085))}px">${bar}
        <div style="margin-top:26px;${titleCss(t, px, nc(t, v), '0')};line-height:1.1">${esc(v.name)}</div></div>
      ${land
    ? `<div style="position:absolute;left:${P}px;width:${Math.round(nameW)}px;bottom:${Math.round(h * 0.1)}px;${tiny(t)};line-height:1.9">${[v.showEyebrow ? esc(v.eyebrow) : '', v.showYear ? esc(v.year) : ''].filter(Boolean).join('<br/>')}</div>`
    : (w - f.w > 150 ? `<div style="position:absolute;left:${P}px;width:${Math.round(w - f.w - P - 12)}px;bottom:${Math.round(h * 0.068)}px;${tiny(t, 'letter-spacing:0.12em')};line-height:1.8;${WRAP}">${v.showYear ? esc(v.year) : ''}</div>` : '')}`);
  }
  const f = coverFit(v, 0, w, h * 0.62);
  const y = Math.round((h - f.h) / 2 - h * 0.028);
  const px = ft(v, 92, w - 2 * P, 2, 40, 0);
  return shell(t, d, `
    <div style="position:absolute;left:0;top:0;width:${w}px;height:${y}px;display:flex;flex-direction:column;justify-content:flex-end;padding:0 ${P}px 56px;box-sizing:border-box">${bar}
      <div style="margin-top:26px;${titleCss(t, px, nc(t, v), '0')};line-height:1.1">${esc(v.name)}</div></div>
    ${v.hero ? `<div style="position:absolute;left:0;right:0;top:${y}px;display:flex;justify-content:center">${coverWork(v, 0, f)}</div>` : ''}${foot}`); };

/** 모아보기 — 네 점을 두 줄로, 줄마다 폭을 꽉 채워(비율대로) */
const coverCollage: CoverRender = (t, d, v) => { const { w, h } = t.page; const P = PAD(t).x, land = w >= h, g = 22;
  const meta = [v.showEyebrow ? esc(v.eyebrow) : '', v.showYear ? esc(v.year) : ''].filter(Boolean).join(' ');
  const rows = [[0, 1], [2, 3]];
  const asp = (i: number) => v.aspects[i] ?? 1;
  const sums = rows.map((r) => r.reduce((s, i) => s + asp(i), 0));
  const top = Math.round(h * 0.078);
  const maxH = land ? h - top * 2 : h - top - Math.round(h * 0.2);
  // 두 줄의 폭을 같게 — 폭 W 일 때 줄 높이 = (W − 사이) / 비율합. 높이가 넘치면 W 를 줄인다
  const wFor = (H: number) => (H - g + sums.reduce((s, x) => s + g / x, 0)) / sums.reduce((s, x) => s + 1 / x, 0);
  const W = Math.min(land ? (w - 2 * P) * 0.66 : w - 2 * P, wFor(maxH)) * coverImgScale;
  const grid = rows.map((r, k) => { const rh = (W - g) / sums[k]!; return `<div style="display:flex;gap:${g}px">${r.map((i) => {
    const cw = Math.round(rh * asp(i));
    return v.images[i] ? coverWork(v, i, { w: cw, h: Math.round(rh) }) : `<div style="width:${cw}px;height:${Math.round(rh)}px;background:${softPanel(t)}"></div>`; }).join('')}</div>`; }).join('');
  const nameW = land ? w - 2 * P - W - 48 : w - 2 * P - 260;
  const px = ft(v, land ? 56 : 76, nameW, land ? 3 : 2, 30, 0);
  return shell(t, d, `
    <div style="position:absolute;left:${P}px;top:${top}px;display:flex;flex-direction:column;gap:${g}px">${grid}</div>
    ${land
    ? `<div style="position:absolute;right:${P}px;width:${Math.round(nameW)}px;bottom:${top}px;text-align:left"><div style="${titleCss(t, px, nc(t, v), '0')};line-height:1.15">${esc(v.name)}</div>${meta ? `<div style="margin-top:18px;${tiny(t)};line-height:1.7">${meta}</div>` : ''}</div>`
    : `<div style="position:absolute;left:${P}px;right:${P}px;bottom:${Math.round(h * 0.065)}px;display:flex;justify-content:space-between;align-items:baseline;gap:28px"><div style="${titleCss(t, px, nc(t, v), '0')};line-height:1.15">${esc(v.name)}</div>${meta ? `<div style="${tiny(t, 'white-space:nowrap')}">${meta}</div>` : ''}</div>`}`); };

// 라벨·그룹명은 **눈에 보이는 걸 그대로** 쓴다(디자이너 용어 금지 — 작가가 뭘 얻을지 바로 알게).
export type CoverGroup = '대표작 1점' | '여러 작품' | '색 배경' | '심플' | '사진 없이';
export const COVER_LAYOUTS: { key: CoverLayout; label: string; group: CoverGroup; minImages: number; render: CoverRender }[] = [
  { key: 'serifCenter', label: '가운데 정렬', group: '사진 없이', minImages: 0, render: coverSerifCenter },
  { key: 'stacked', label: '가운데(여백)', group: '사진 없이', minImages: 0, render: coverStacked },
  { key: 'nameplate', label: '명패(테두리)', group: '사진 없이', minImages: 0, render: coverNameplate },
  { key: 'bandTop', label: '사진 위·이름 아래', group: '대표작 1점', minImages: 1, render: coverBandTop },
  { key: 'bandBottom', label: '이름 위·사진 아래', group: '대표작 1점', minImages: 1, render: coverBandBottom },
  { key: 'matted', label: '가운데 액자', group: '대표작 1점', minImages: 1, render: coverMatted },
  { key: 'fullTint', label: '사진 크게', group: '대표작 1점', minImages: 1, render: coverFullTint },
  { key: 'squareHero', label: '정사각 사진', group: '대표작 1점', minImages: 1, render: coverSquareHero },
  { key: 'side', label: '사진 오른쪽', group: '대표작 1점', minImages: 1, render: coverSide },
  { key: 'grid2x2', label: '4점 격자', group: '여러 작품', minImages: 4, render: coverGrid2x2 },
  { key: 'mosaic', label: '1점 크게+2점', group: '여러 작품', minImages: 3, render: coverMosaic },
  { key: 'accentField', label: '색 꽉 채움', group: '색 배경', minImages: 0, render: coverAccentField },
  { key: 'colorBand', label: '색 띠+사진', group: '색 배경', minImages: 1, render: coverColorBand },
  { key: 'split', label: '반색·반사진', group: '색 배경', minImages: 1, render: coverSplit },
  { key: 'ruleFrame', label: '얇은 테두리', group: '심플', minImages: 1, render: coverRuleFrame },
];
/** 디자인의 표지 — 그 디자인(`lib/portfolioDirection`)과 한 벌. 고르는 15종(`COVER_LAYOUTS`)에는 넣지 않는다 */
export const DESIGN_COVERS: { key: CoverLayout; direction: Exclude<RecipeKey, 'base'>; minImages: number; render: CoverRender }[] = [
  { key: 'quiet', direction: 'minimal', minImages: 1, render: coverQuiet },
  { key: 'headline', direction: 'editorial', minImages: 1, render: coverHeadline },
  { key: 'bleed', direction: 'artwork', minImages: 1, render: coverBleed },
  { key: 'lookbook', direction: 'dark', minImages: 1, render: coverLookbook },
  { key: 'collage', direction: 'collection', minImages: 4, render: coverCollage },
];
const COVER_META: Record<string, { minImages: number; render: CoverRender }> = Object.fromEntries([...COVER_LAYOUTS, ...DESIGN_COVERS].map((c) => [c.key, { minImages: c.minImages, render: c.render }]));
/** 그 표지가 쓰는 작품 칸 수 — [표지] 탭의 '표지에 쓸 작품' */
export const coverSlots = (key: CoverLayout): number => COVER_META[key]?.minImages ?? 0;

/**
 * 표지 사진을 자동으로 고를 때의 차례 (2026-11-30).
 *  - 먼저 **홈페이지 대표작**, 정하지 않았으면 첫 작품.
 *  - 다만 표지를 넘기자마자 같은 그림이 또 나오면(작가노트가 없어 2쪽이 곧바로 작품인 책 — 75권 중 52권이 그랬다) 다른 작품을 싣는다.
 * ⚠️ 작가가 [표지] 탭에서 직접 고른 사진(`coverImageIds`)에는 손대지 않는다.
 */
export function coverOrder(images: PortfolioImage[], heroImageId: number | null | undefined, next: readonly number[]): PortfolioImage[] {
  const list = images.filter((i) => i.url);
  const prefer = list.find((i) => i.id === heroImageId) ?? list[0];
  if (!prefer) return list;
  const pick = next.includes(prefer.id) ? (list.find((i) => !next.includes(i.id)) ?? prefer) : prefer;
  return [pick, ...list.filter((i) => i !== pick)];
}


/**
 * 표지 사진을 고르지 않았을 때(자동) 칸에 들어갈 작품들 — 칸 순서대로.
 * 한 점 표지는 대표작 먼저(`coverOrder`), 여러 점 표지는 포트폴리오 순서(바로 다음 쪽에 실린 작품은 건너뛴다).
 * [표지] 탭의 '표지에 쓸 작품' 도 이걸 본다 — 화면이 고른 것과 지면에 실린 것이 다르면 안 된다.
 */
export function autoCoverWorks(data: Pick<PortfolioBookData, 'images' | 'heroImageId'>, slots: number, next: readonly number[]): PortfolioImage[] {
  const list = data.images.filter((i) => i.url);
  if (slots <= 1) return coverOrder(data.images, data.heroImageId, next);
  const fresh = list.filter((i) => !next.includes(i.id));
  return fresh.length >= slots ? fresh : list;
}

/** @param next 표지 바로 다음 쪽에 실린 작품 id — 같은 그림이 연달아 나오지 않게 */
function coverHtml(theme: PortfolioTheme, data: PortfolioBookData, design: PdfDesign, next: readonly number[]): string {
  // 표지 슬롯에 넣을 작품 id를 순서대로. `0`(또는 없는 id)은 **빈 칸**.
  // 사용자가 편집(명시 목록 있음)하면 그 레이아웃 그대로 — 빈 칸은 폴백하지 않고 빈 자리로 둔다(전부 비어도).
  const byId = new Map(data.images.map((i) => [i.id, i] as const));
  const explicit = design.coverImageIds.length > 0;

  let key: CoverLayout = design.coverLayout;
  if (!COVER_META[key]) key = 'bandTop';
  const need = COVER_META[key].minImages;

  let images: string[];
  if (explicit) {
    images = Array.from({ length: need }, (_, i) => {
      const id = design.coverImageIds[i] ?? 0;
      return (id ? byId.get(id)?.url : '') || '';
    });
  } else {
    images = autoCoverWorks(data, need, next).map((i) => i.url);
    // 이미지가 부족하면 빈 표지가 되지 않게 폴백
    if (images.length < need) {
      key = images.length >= 1 ? 'bandTop' : 'serifCenter';
      images = autoCoverWorks(data, 1, next).map((i) => i.url);
    }
  }
  // 표지 칸을 그림 모양에 맞추기 위한 비율(url → aspect). 비율을 모르면 정사각으로 본다(옛 동작).
  const facts = new Map(data.images.map((i) => [i.url, artworkFacts(i, data.aspects ?? null)] as const));
  const aspectOf = (u: string) => Math.min(4, Math.max(0.25, facts.get(u)?.aspect ?? 1));
  // 제작연도 범위 — "SELECTED WORKS 2021–2026" 처럼 실제 도록·포트폴리오가 쓰는 표기. 연도가 하나뿐이면 그 해만.
  const years = data.images.map((i) => displayYear(i.year)).map((y) => /^(19|20)\d{2}$/.test(y) ? Number(y) : NaN).filter((n) => !isNaN(n));
  const yearRange = years.length ? (Math.min(...years) === Math.max(...years) ? String(years[0]) : `${Math.min(...years)}–${Math.max(...years)}`) : '';
  const v: CoverArgs = {
    name: bookName(data),
    year: data.year || String(new Date().getFullYear()),
    eyebrow: (design.coverEyebrowText ?? '').trim() || EYEBROW,
    hero: images[0] || '',
    images,
    aspects: images.map(aspectOf),
    known: images.map((u) => { const f = facts.get(u); return f?.aspectFrom === 'image' && f.aspect >= 0.25 && f.aspect <= 4; }),
    yearRange,
    showEyebrow: design.coverEyebrow, showYear: design.coverYear,
    nameAccent: design.coverNameAccent, textScale: design.coverTextScale,
    theme,
  };
  // 그림 크기 슬라이더 — 표지 렌더 동안만 모듈 변수 설정, 끝나면 복원(body 는 1로).
  coverImgScale = design.coverImageScale;
  const out = COVER_META[key].render(theme, data, v);
  coverImgScale = 1;
  return out;
}


// ── 글 쪽 — [이름 칸 | 글 칸] 한 격자 (2026-11-30) ──────────────────────────
// 작가노트 · 시리즈 소개 · 작품 이야기 · 약력 · 작품 목록 · 연락처가 전부 이 격자에 앉는다. 예전엔 쪽마다 시작 자리가 달랐고
// (연락처는 지면 왼쪽에서 5cm 들어가 있었다) 글 칸이 지면의 3분의 2만 썼다. 이름 칸은 왼쪽 208px, 글은 그 오른쪽 —
// 쪽을 넘겨도 글이 늘 같은 자리에서 시작한다. 강조색 막대는 쓰지 않는다(위계는 크기와 위치가 만든다).
interface Cols { label: number; gap: number; text: number }
const gridCols = (theme: PortfolioTheme): Cols => {
  const W = availW(theme);
  const label = Math.round(Math.min(208, W * 0.25)), gap = Math.round(Math.min(isLandscapePaper(theme) ? 56 : 40, W * 0.05));
  return { label, gap, text: W - label - gap };
};
const twoCol = (g: Cols, label: string, body: string, extra = '') =>
  `<div style="display:flex;gap:${g.gap}px;${extra}"><div style="flex:0 0 ${g.label}px;width:${g.label}px;min-width:0">${label}</div><div style="flex:1;min-width:0">${body}</div></div>`;

const headCss = (theme: PortfolioTheme, px: number) =>
  `font-family:${theme.display};font-size:${px}px;line-height:${Math.round(px * 1.26)}px;font-weight:${titleWeight(theme, 700)};letter-spacing:${serifTitle(theme) ? '0.01em' : '-0.01em'};color:${theme.ink};${WRAP}`;
/** 이름 칸의 제목 크기 — 세 줄을 넘지 않게 줄인다 */
const labelPx = (theme: PortfolioTheme, text: string, w: number, base = 34) => fitTitle(theme, text, base, w, 3, 22, serifTitle(theme) ? 0.01 : 0);
/** 이름 칸 — 큰 제목 + 작은 영문 */
function labelBlock(theme: PortfolioTheme, g: Cols, title: string, en: string, opt: { cont?: boolean; base?: number } = {}): { html: string; h: number } {
  const px = opt.cont ? Math.min(22, labelPx(theme, title, g.label, 22)) : labelPx(theme, title, g.label, opt.base ?? 34);
  const n = countLines(title, { ...dispText(theme, px, 700), ls: serifTitle(theme) ? px * 0.01 : 0 }, g.label);
  const small = [en, opt.cont ? '계속' : ''].filter(Boolean).join(' · ');
  const sn = small ? countLines(small, { ...bodyText(theme, 12.5), ls: 12.5 * 0.14 }, g.label) : 0;
  return {
    html: `<div style="${headCss(theme, px)}${opt.cont ? `;color:${theme.sub}` : ''}">${esc(title)}</div>${small ? `<div style="margin-top:8px;${smallCss(theme)};${WRAP}">${esc(small)}</div>` : ''}`,
    h: n * Math.round(px * 1.26) + (sn ? 8 + sn * 18 : 0),
  };
}

/** 읽는 글의 크기 — [글자, 행, 문단 사이] */
type ProseSize = readonly [number, number, number];
const PROSE_SIZES: readonly ProseSize[] = [[17.5, 32, 20], [16.5, 30, 19], [15.5, 28, 18]];
const PROSE_SIZES_L: readonly ProseSize[] = [[17, 31, 19], [16, 29, 18], [15.5, 28, 17]];
const flowStyle = (theme: PortfolioTheme, s: ProseSize, width: number): FlowStyle => ({ ...bodyText(theme, s[0]), lineH: s[1], gap: s[2], width });

/** 문단 조각들 → 지면. 문장 중간에서 다음 단으로 넘어간 줄은 양쪽 맞춤이면 끝까지 맞춘다(이어지는 글로 읽히게) */
const chunksHtml = (theme: PortfolioTheme, chunks: FlowChunk[], st: { px: number; lineH: number; gap: number }, align: string, color = theme.ink) =>
  chunks.map((c, i) =>
    `<p style="margin:0 0 ${i < chunks.length - 1 ? st.gap : 0}px;font-size:${st.px}px;line-height:${st.lineH}px;color:${color};${WRAP};text-align:${align}${c.cut && align === 'justify' ? ';text-align-last:justify' : ''}">${esc(c.text).replace(/\n/g, '<br/>')}</p>`).join('');

/**
 * 쪽수를 유지하면서 **고르게 편다** — 마지막 쪽에 몇 줄만 남지 않게.
 * 나누는 함수가 앞 쪽을 꽉 채우고 남은 것을 넘기므로, 마지막 쪽이 거의 빈 채로 남을 때만 부른다(§45b 「이어지는 장에 두세 줄만 남기지 말 것」).
 * 같은 쪽수를 유지하는 **가장 작은 용량**을 이분탐색으로 찾는다 — 그 용량이 곧 가장 고른 나누기다.
 */
function evenPages<T>(make: (capScale: number) => T[]): T[] {
  const full = make(1);
  if (full.length <= 1) return full;
  let lo = 0.45, hi = 1, best = full;
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2;
    const out = make(mid);
    if (out.length <= full.length) { best = out; hi = mid; } else lo = mid;
  }
  return best;
}

interface ProseSpec {
  title: string; en: string; label: string; text: string;
  /** 앞 쪽에서 이어지는 글인가(작품 이야기) */
  continuation?: boolean;
  /** 이름 칸 아래에 둘 사진 */
  photo?: string;
  running?: string;
}

/**
 * 글 쪽들. **쪽 끝까지 채운 뒤 문장 끝에서** 넘긴다(`flowText`). 마지막 쪽에 몇 줄만 남으면
 * ① 글자를 한 단계 줄여 보고 ② 그래도 남으면 앞 쪽의 글을 나눠 고르게 편다.
 * 가로 용지는 두 단 — 한 단이면 줄이 지나치게 길어지고, 예전엔 왼쪽 절반만 썼다.
 */
function prosePages(theme: PortfolioTheme, data: PortfolioBookData, spec: ProseSpec): PortfolioPage[] {
  const g = gridCols(theme), land = isLandscapePaper(theme), avail = availH(theme);
  const paras = toParas(spec.text);
  const align = theme.proseAlign ?? 'left';
  const colGap = 52, per = land && g.text >= 640 ? 2 : 1;
  const colW = per === 2 ? (g.text - colGap) / 2 : g.text;
  const sizes = land ? PROSE_SIZES_L : PROSE_SIZES;
  const cap = avail - 2;
  const pagesOf = (cols: number) => Math.ceil(cols / per);

  let size = sizes[0]!;
  let st = flowStyle(theme, size, colW);
  let cols = flowText(paras, st, () => cap);
  let single = per === 1;
  if (pagesOf(cols.length) === 1) {
    // 짧은 글은 크게, 한 단으로 — 지면 위에 작은 글 몇 줄만 걸리면 힘이 없고, 서너 줄을 두 단으로 나누면 읽다가 건너뛴다
    const bigW = Math.min(g.text, 720), lines = paras.reduce((n, p) => n + countLines(p, flowStyle(theme, sizes[0]!, bigW), bigW), 0);
    if (!spec.continuation && lines <= 8) {
      const bst = flowStyle(theme, [21, 38, 24], bigW);
      const bcols = flowText(paras, bst, () => cap);
      if (bcols.length === 1) { st = bst; cols = bcols; single = true; }
    }
  } else {
    const total = (c: { used: number }[]) => c.slice(-((c.length - 1) % per + 1)).reduce((n, x) => n + x.used, 0);
    for (const s of sizes) {
      const t = flowStyle(theme, s, colW);
      const c = flowText(paras, t, () => cap);
      size = s; st = t; cols = c;
      if (pagesOf(c.length) === 1 || total(c) >= cap * per * 0.28) break;
    }
    if (pagesOf(cols.length) > 1 && total(cols) < cap * per * 0.28) {
      size = sizes[0]!; st = flowStyle(theme, size, colW);
      cols = evenPages((k) => flowText(paras, st, () => cap * k));
    }
  }
  // 두 단이면 마지막 쪽의 두 단을 고르게
  if (!single) {
    const n = pagesOf(cols.length), full = (n - 1) * 2;
    let lo = 0.1, hi = 1;
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2;
      const c = flowText(paras, st, (col) => (col < full ? cap : cap * mid));
      if (c.length <= n * 2) { cols = c; hi = mid; } else lo = mid;
    }
  }

  const out: PortfolioPage[] = [];
  for (let i = 0; i < cols.length; i += per) {
    const part = cols.slice(i, i + per);
    const pi = i / per;
    const cont = pi > 0 || !!spec.continuation;
    const lab = labelBlock(theme, g, spec.title, spec.en, { cont });
    const photo = pi === 0 && spec.photo ? `<div style="margin-top:36px">${portrait(spec.photo, g.label, Math.round(Math.min(280, avail * 0.36)))}</div>` : '';
    const body = single
      ? `<div style="max-width:${Math.round(st.width)}px">${chunksHtml(theme, part[0]!.chunks, st, align)}</div>`
      : `<div style="display:flex;gap:${colGap}px;align-items:flex-start">${[0, 1].map((k) => `<div style="flex:0 0 ${Math.floor(colW)}px;min-width:0">${part[k] ? chunksHtml(theme, part[k]!.chunks, st, align) : ''}</div>`).join('')}</div>`;
    out.push({
      label: pi === 0 ? spec.label : `${spec.label} (${pi + 1})`,
      html: page(theme, data, twoCol(g, lab.html + photo, body), { running: spec.running }),
    });
  }
  return out;
}

/** 작가노트 — 프로필 사진(있으면)은 이름 칸 아래에 한 번 */
function statementPages(theme: PortfolioTheme, data: PortfolioBookData, statement: string, design: PdfDesign): PortfolioPage[] {
  return prosePages(theme, data, {
    title: '작가노트', en: 'ARTIST STATEMENT', label: '작가노트', text: statement,
    photo: photoPlacement(data, design).statement ? tx(data.user.avatar) : '',
  });
}

// ── 캡션 ──
/**
 * 캡션 상세도.
 *   full     제목 + [재료 / 크기] 줄마다 (도록 관례)
 *   compact  제목 + "재료 · 크기" **한 줄** (가로 용지의 촘촘한 격자 — 두 줄을 쓰면 그 높이를 행 수만큼 문다)
 *   minimal  제목만
 */
export type CaptionDetail = 'full' | 'compact' | 'minimal';

/** 문서 전체의 캡션 표기 관례 — `buildPortfolioPages` 가 시작할 때 정하고 그 동기 실행 동안만 유효(imgMode 와 같은 방식) */
let captionStyle: CaptionStyle = 'kr';
/** 이번 문서가 작품 가격을 싣는가 — captionStyle 과 같은 방식(`buildPortfolioPages` 가 시작할 때 정한다) */
let showPriceInCaption = false;

/**
 * 캡션 조각 — 렌더와 높이 계산이 **같은 규칙**을 보게 하는 단일 출처.
 *
 *   head   첫 줄. 국내식이면 **"작품명, 연도"**(둘 다 있을 때), 해외식이면 작품명. 제목이 없으면 연도(국내식)만.
 *   meta   보조 줄들. 국내식 [재료, 크기] / 해외식 [재료, 크기, 연도]. compact 는 그걸 한 줄로(" · ").
 *   status 판매 상태(Sold/비매). 제목도 연도도 없고 상태만 있으면 상태가 첫 줄 자리를 대신한다.
 *
 * ⚠️ **제목이 없으면 제목 줄 자체를 그리지 않는다.** `artworkTitle()` 은 빈 제목에 '무제' 를 돌려주므로 그대로 쓰면
 *    캡션이 '무제' 로 도배된다(작품 정보를 하나도 안 적은 작가가 75명 중 47명이다). 편집 화면은 반대다 — 거기선 빠진 걸 보여줘야 한다.
 * ⚠️ 국내 관례(creative-canvas·월간미술)는 연도가 재료·크기 **앞**이다. 공개 홈페이지 `museumCaption` 과 같은 순서라
 *    두 화면이 같은 캡션을 낸다. 해외 공모용은 `design.captionStyle='intl'`.
 */
function captionParts(a: PortfolioImage, detail: CaptionDetail = 'full') {
  const title = tx(a.title), year = displayYear(a.year), medium = tx(a.medium), size = tx(a.sizeText);
  const kr = captionStyle === 'kr';
  const head = kr ? (title && year ? `${title}, ${year}` : title || year) : title;
  const status = statusLabel(a) ?? '';
  // 가격(2026-10-15) — 작가가 [작품] 탭에서 켰을 때만, 판매완료·비매는 빼고. 늘 **마지막 줄**이다(관례: 작품 정보 다음에 가격)
  const price = showPriceInCaption ? priceLabel(a, captionStyle) : null;
  const fullMeta = (kr ? [medium, size] : [medium, size, year]).filter(Boolean);
  const meta = detail === 'minimal'
    ? (price ? [price] : [])                                                   // '제목만' 이어도 가격을 켰으면 가격은 싣는다
    : detail === 'compact'
      ? ([...fullMeta, price].filter(Boolean).length ? [[...fullMeta, price].filter(Boolean).join(' · ')] : [])
      : [...fullMeta, ...(price ? [price] : [])];
  return { head, status, meta, empty: !head && !status && meta.length === 0 };
}

interface CapSize { title: number; titleL: number; meta: number; metaL: number; gap: number }
/** 한 점 쪽 · 여러 점 쪽 · 작품 목록 */
const CAP_ONE: CapSize = { title: 19, titleL: 27, meta: 14.5, metaL: 23, gap: 5 };
const CAP_MANY: CapSize = { title: 17, titleL: 24, meta: 13.5, metaL: 21, gap: 4 };

/** 캡션의 높이 — 줄바꿈까지 센다 */
function captionH(theme: PortfolioTheme, a: PortfolioImage, w: number, size: CapSize, detail: CaptionDetail = 'full'): number {
  const p = captionParts(a, detail);
  if (p.empty) return 0;
  const width = Math.max(60, w);
  const headText = [p.head, p.status ? `● ${p.status}` : ''].filter(Boolean).join('   ');
  const t = headText ? countLines(headText, dispText(theme, size.title), width) : 0;
  const m = p.meta.reduce((n, l) => n + countLines(l, bodyText(theme, size.meta), width), 0);
  return t * size.titleL + (m ? size.gap : 0) + m * size.metaL;
}

/** 캡션 — 위 여백은 부르는 쪽이 준다 */
function captionHtml(theme: PortfolioTheme, a: PortfolioImage, align: 'center' | 'left', size: CapSize, detail: CaptionDetail = 'full'): string {
  const p = captionParts(a, detail);
  if (p.empty) return '';
  // 판매 상태는 제목과 같은 줄 끝에 — 판매중은 적지 않는다(`statusLabel`)
  const badge = p.status ? `<span style="font-family:${theme.bodyFont ?? SANS};font-size:13px;font-weight:700;color:${theme.accent};white-space:nowrap">● ${esc(p.status)}</span>` : '';
  const title = p.head || badge
    ? `<div style="font-family:${theme.display};font-size:${size.title}px;line-height:${size.titleL}px;font-weight:${titleWeight(theme)};color:${theme.ink};${WRAP}">${esc(p.head)}${badge ? `${p.head ? '<span style="display:inline-block;width:10px"></span>' : ''}${badge}` : ''}</div>`
    : '';
  // 글자 사이를 벌리지 않는다 — 넓은 자간의 작은 회색 글은 '템플릿'으로 읽힌다(2026-09-16 미적 비평).
  const meta = p.meta.length
    ? `<div style="${title ? `margin-top:${size.gap}px;` : ''}font-size:${size.meta}px;line-height:${size.metaL}px;color:${theme.sub};${WRAP}">${p.meta.map((l) => `<div>${esc(l)}</div>`).join('')}</div>`
    : '';
  return `<div style="text-align:${align}">${title}${meta}</div>`;
}

// ── 작품 설명 ──
/** 이 작품에서 실을 설명 — 싣기를 껐거나 안 썼으면 빈 글 */
const descOf = (a: PortfolioImage, design: PdfDesign) => (design.desc === 'none' ? '' : String(a.description ?? '').trim());
const DESC: ProseSize = [15.5, 28, 14];
const DESC_SIDE: ProseSize = [16, 29, 14];

/**
 * 설명을 **자르지 않고 나눈다** — 들어가는 만큼만 그리고 남는 글은 `rest` 로 넘긴다(부르는 쪽이 뒤 이야기 쪽으로 잇는다).
 * ⚠️ 정렬은 본문 정렬(proseAlign)이 아니라 **왼쪽**이다 — 캡션의 일부지 읽는 글이 아니고, 좁은 칸에서 양쪽 맞춤은 낱말 사이가 벌어진다.
 */
function descBlock(theme: PortfolioTheme, text: string, w: number, maxH: number, size: ProseSize = DESC): { html: string; h: number; rest: string } {
  if (!text) return { html: '', h: 0, rest: '' };
  const st = flowStyle(theme, size, w);
  const paras = toParas(text);
  const whole = proseHeight(paras, st);
  if (whole <= maxH + 0.5) {
    return { html: chunksHtml(theme, paras.map((p) => ({ text: p, head: true, tail: true, cut: false })), st, 'left'), h: whole, rest: '' };
  }
  if (maxH < size[1] * 2) return { html: '', h: 0, rest: text };
  const cols = flowText(paras, st, (c) => (c === 0 ? maxH : 1e9));
  return {
    html: chunksHtml(theme, cols[0]!.chunks, st, 'left'), h: cols[0]!.used,
    rest: cols.slice(1).flatMap((c) => c.chunks.map((x) => x.text)).join('\n\n'),
  };
}

/** 이야기 쪽 — 한 쪽에 다 못 실은 설명의 나머지 */
function storyPages(theme: PortfolioTheme, data: PortfolioBookData, a: PortfolioImage, rest: string, running?: string): PortfolioPage[] {
  if (!rest) return [];
  const name = artworkTitle(a);
  return prosePages(theme, data, { title: name, en: 'NOTE', label: `${name} 이야기`, text: rest, continuation: true, running })
    .map((p) => ({ ...p, kind: 'prose' as const }));
}

// ── 작품 놓기 ──
/**
 * 쪽들이 공유하는 기하. 격자의 칸 높이는 **책 전체**의 중앙 비율에서 한 번 뽑는다 — 쪽마다 따로 정하면
 * 같은 설정인데 쪽마다 작품 크기가 달라져 책이 흔들린다(§27).
 */
export interface GridGeometry {
  /** 작품 → 가로/세로 (사진 실측 → 실치수 → 1.0) */
  aspectOf: (a: PortfolioImage) => number;
  /** 그 비율이 **사진에서** 나온 것인가 — 아니면 칸 안에 contain 으로만 놓는다 */
  known: (a: PortfolioImage) => boolean;
  /** 전체 작품의 중앙 비율 — 칸 높이의 기준 */
  median: number;
  /** 책의 모든 작품 — 격자의 캡션 자리를 책 전체에서 잡는다 */
  all: PortfolioImage[];
}

export function gridGeometry(data: PortfolioBookData): GridGeometry {
  const aspects = data.aspects ?? null;
  const cache = new Map<number, { v: number; known: boolean }>();
  const look = (a: PortfolioImage) => {
    const hit = cache.get(a.id);
    if (hit) return hit;
    const f = artworkFacts(a, aspects);
    const r = { v: Math.min(4, Math.max(0.25, f.aspect)), known: f.aspectFrom === 'image' && f.aspect >= 0.25 && f.aspect <= 4 };
    cache.set(a.id, r);
    return r;
  };
  const sorted = data.images.map((a) => look(a).v).sort((x, y) => x - y);
  return {
    aspectOf: (a) => look(a).v, known: (a) => look(a).known,
    median: sorted.length ? sorted[Math.floor(sorted.length / 2)]! : 1,
    all: data.images,
  };
}

interface Box { w: number; h: number }
/** 작은 사진을 키우는 한도 — 원본의 1.4배(그 이상은 지면에서 뭉갠다) */
const UPSCALE = 1.4;
/** 작품이 놓일 실제 크기 — 칸 안에 비율대로 */
function fitWork(a: PortfolioImage, maxW: number, maxH: number, geom: GridGeometry): Box {
  const r = geom.aspectOf(a);
  let w = Math.min(maxW, maxH * r);
  const n = naturals.get(a.url);
  if (n) w = Math.min(w, Math.max(n.w * UPSCALE, 140));
  return { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(w / r)) };
}
/**
 * 그 크기에 놓인 작품. 비율을 아는 사진은 칸을 꽉 채운다(작은 원본도 같은 크기로). 모르면 칸 안에 contain.
 * ⚠️ `<img>` 에 폭·높이를 둘 다 주지 않는다(html2canvas 가 늘린다) — 칸이 비율대로라 폭만 채우면 높이가 맞는다.
 */
const workHtml = (a: PortfolioImage, b: Box, geom: GridGeometry) =>
  `<div style="flex:0 0 auto;width:${b.w}px;height:${b.h}px;display:flex;align-items:center;justify-content:center">${
    img(a.url, geom.known(a) ? 'display:block;max-width:100%;min-width:100%' : 'display:block;max-width:100%;max-height:100%')}</div>`;

/**
 * 작품 아래의 글 한 줄 — [작품 정보 | 설명]. 설명이 없으면 작품 정보만.
 * 설명이 있으면 늘 왼쪽 정렬, 없으면 [작품] 탭에서 고른 정렬.
 */
function captionRow(theme: PortfolioTheme, a: PortfolioImage, w: number, design: PdfDesign, maxH: number, size: CapSize = CAP_ONE): { html: string; h: number; rest: string } {
  const desc = descOf(a, design);
  const any = !captionParts(a).empty;
  if (!desc) {
    const align = design.worksCaption === 'below' ? 'center' : 'left';
    return { html: captionHtml(theme, a, align, size), h: captionH(theme, a, w, size), rest: '' };
  }
  if (!any) {
    const dw = Math.min(w, 640);
    const d = descBlock(theme, desc, dw, maxH);
    return { html: d.html ? `<div style="max-width:${Math.round(dw)}px">${d.html}</div>` : '', h: d.h, rest: d.rest };
  }
  if (w < 430) {   // 좁은 자리 — 위아래로
    const ch = captionH(theme, a, w, size);
    const d = descBlock(theme, desc, w, maxH - ch - 16);
    return { html: `${captionHtml(theme, a, 'left', size)}${d.html ? `<div style="margin-top:16px">${d.html}</div>` : ''}`, h: ch + (d.h ? 16 + d.h : 0), rest: d.rest };
  }
  const left = Math.round(Math.min(250, w * 0.3)), gap = 36;
  const ch = captionH(theme, a, left, size);
  const d = descBlock(theme, desc, w - left - gap, maxH - 1);
  return {
    html: `<div style="display:flex;gap:${gap}px;align-items:flex-start"><div style="flex:0 0 ${left}px;min-width:0">${captionHtml(theme, a, 'left', size)}</div><div style="flex:1;min-width:0">${d.html}</div></div>`,
    h: Math.max(ch, d.h), rest: d.rest,
  };
}

/** 옆 칸의 글 — 작품 정보, 가는 선, 설명 */
function sideText(theme: PortfolioTheme, a: PortfolioImage, w: number, design: PdfDesign, maxH: number, size: CapSize = CAP_ONE, dsize: ProseSize = DESC_SIDE): { html: string; h: number; rest: string } {
  const desc = descOf(a, design);
  const ch = captionH(theme, a, w, size);
  const cap = captionHtml(theme, a, 'left', size);
  if (!desc) return { html: cap, h: ch, rest: '' };
  const pre = ch ? 22 + 1 + 20 : 0;
  const d = descBlock(theme, desc, w, maxH - ch - pre, dsize);
  return {
    html: `${cap}${d.html ? (ch ? `<div style="margin-top:22px;padding-top:20px;border-top:1px solid ${theme.line}">${d.html}</div>` : d.html) : ''}`,
    h: ch + (d.h ? pre + d.h : 0), rest: d.rest,
  };
}

/** 한 점을 놓는 방법 하나의 결과 — 크기가 정해진 그림과 글 */
interface Placed { area: number; rest: string; html: string }
/** 작품과 글 한 덩어리를 지면 가운데(조금 위)에 */
const centerBlock = (H: number, inner: string) =>
  `<div style="height:${H}px;display:flex;flex-direction:column;align-items:center"><div style="flex:46 0 0px"></div>${inner}<div style="flex:54 0 0px"></div></div>`;

/** 가장 큰 h 를 이분탐색 — `ok(h)` 는 h 가 작을수록 참이 되기 쉽다 */
function largest(lo: number, hi: number, ok: (h: number) => boolean): number | null {
  if (ok(hi)) return hi;
  if (!ok(lo)) return null;
  let a = lo, b = hi;
  for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (ok(m)) a = m; else b = m; }
  return a;
}

/**
 * 한 점 — 글을 아래에. 그림과 캡션이 한 덩어리(사이 24px)로 앉는다.
 * 예전엔 캡션을 지면 바닥에 고정하고 작품은 그 위 빈 칸 가운데에 두어, 작품 정보가 있는 한 점 쪽 99쪽 중 82쪽에서 캡션이 13mm 넘게 떨어져 있었다.
 */
function placeBelow(theme: PortfolioTheme, a: PortfolioImage, design: PdfDesign, geom: GridGeometry, maxW: number, maxH: number): Placed {
  const W = availW(theme), H = availH(theme), gap = 24, pad = 4;
  const desc = descOf(a, design);
  // 글줄의 폭 — 그림 폭. 좁은 그림이면 조금 더 넓게(왼쪽 끝은 그림과 같다). 글이 길면(wide) 지면 폭을 다 쓰고 그림도 지면 왼쪽 끝에 맞춘다
  const rowW = (w: number, wide: boolean) => (wide ? W : desc ? Math.min(Math.max(w, 600), (W + w) / 2) : Math.max(w, Math.min(260, W)));
  const at = (h: number, wide: boolean) => {
    const b = fitWork(a, maxW, Math.min(maxH, h), geom);
    const r = captionRow(theme, a, rowW(b.w, wide), design, H - pad - gap - b.h);
    return { b, r, over: b.h + (r.h ? gap + r.h : 0) > H - pad };
  };
  const ok = (wide: boolean) => (h: number) => { const x = at(h, wide); return !x.r.rest && !x.over; };
  // 글이 다 실리는 가장 큰 그림을 찾는다. 안 되면 글줄을 넓히고, 그래도 넘치면 나머지를 이야기 쪽으로 잇는다(그림은 지면의 절반쯤)
  let wide = false;
  const land = isLandscapePaper(theme);
  let h = largest(H * (land ? 0.52 : 0.46), H, ok(false));
  if (h === null && desc) { h = largest(H * (land ? 0.52 : 0.36), H, ok(true)); wide = h !== null; }
  if (h === null) { wide = !!desc; h = largest(H * 0.2, H * 0.52, (v) => !at(v, wide).over) ?? H * 0.4; }
  const { b, r } = at(h, wide);
  const center = !desc && design.worksCaption === 'below';
  const text = r.html ? `<div style="margin-top:${gap}px;width:${Math.round(center ? Math.max(b.w, 300) : rowW(b.w, wide))}px">${r.html}</div>` : '';
  return {
    area: b.w * b.h, rest: r.rest,
    html: centerBlock(H, `<div style="flex:0 0 auto;width:${wide ? W : b.w}px;display:flex;flex-direction:column;align-items:${center ? 'center' : 'flex-start'}">${workHtml(a, b, geom)}${text}</div>`),
  };
}

/** 한 점 — 글을 옆에(그림 바닥선에 맞춰) */
function placeSide(theme: PortfolioTheme, a: PortfolioImage, design: PdfDesign, geom: GridGeometry, maxW: number, maxH: number, minCol: number): Placed | null {
  const W = availW(theme), H = availH(theme), gap = isLandscapePaper(theme) ? 56 : 44;
  let best: Placed | null = null;
  for (const col of [minCol, Math.round(W * 0.36), Math.round(W * 0.46)]) {
    if (col < minCol) continue;
    const b = fitWork(a, Math.min(maxW, W - gap - col), Math.min(maxH, H), geom);
    const tw = Math.min(W - gap - b.w, Math.max(col, 420));
    const t = sideText(theme, a, tw, design, H);
    if (!t.html) return null;
    const p: Placed = {
      area: b.w * b.h, rest: t.rest,
      html: `<div style="height:${H}px;display:flex;gap:${gap}px;align-items:center;justify-content:center">${workHtml(a, b, geom)}<div style="flex:0 0 ${Math.round(tw)}px;min-width:0;min-height:${Math.min(b.h, H)}px;display:flex;flex-direction:column;justify-content:flex-end">${t.html}</div></div>`,
    };
    if (!best || (best.rest && !p.rest)) best = p;
    if (!best.rest) break;
  }
  return best;
}

/** 더 나은 쪽 — 글이 다 실리는 것이 먼저, 그다음 그림이 큰 것. 다만 글을 다 싣느라 그림이 우표만 해지면(지면의 14% 아래) 그쪽을 고르지 않는다 */
const better = (theme: PortfolioTheme, x: Placed, y: Placed | null): Placed => {
  if (!y) return x;
  const least = theme.page.w * theme.page.h * 0.14;
  const bad = (p: Placed) => !!p.rest || (p.area < least && p.area < Math.max(x.area, y.area) * 0.75);
  if (bad(x) !== bad(y)) return bad(x) ? y : x;
  return y.area > x.area * 1.04 ? y : x;
};

/** 한 점 쪽 */
function heroWorksPage(
  theme: PortfolioTheme, data: PortfolioBookData, a: PortfolioImage, label: string, running: string | undefined,
  design: PdfDesign, geom: GridGeometry, limit?: { w: number; h: number },
): PortfolioPage[] {
  const W = availW(theme), H = availH(theme), land = isLandscapePaper(theme);
  const maxW = limit?.w ?? W, maxH = limit?.h ?? H;
  const r = geom.aspectOf(a);
  const text = !captionParts(a).empty || !!descOf(a, design);
  const below = placeBelow(theme, a, design, geom, maxW, maxH);
  let p = below;
  if (text) {
    // 가로 용지의 세로·정사각 작품은 글을 옆에 — 아래에 두면 그림이 높이에서 먼저 걸려 좌우가 텅 빈다
    const side = land ? placeSide(theme, a, design, geom, maxW, maxH, 300) : (H * r + 44 + 250 <= W ? placeSide(theme, a, design, geom, maxW, maxH, 250) : null);
    if (side) p = land && r < 1.15 && (!side.rest || !!below.rest) ? side : better(theme, below, side);
  }
  return [{ label, html: page(theme, data, p.html, { running }) }, ...storyPages(theme, data, a, p.rest, running)];
}

/**
 * 작품+설명(뮤지엄 라벨) — 손으로 고르는 배치. 라벨 표식(짧은 잉크 룰)과 큰 제목, 그 아래 정보 한 줄씩.
 * 라벨을 옆에 둘지 아래에 둘지는 판형이 아니라 **그림이 더 크게 실리는 쪽**으로 가른다.
 */
function labelWorksPage(theme: PortfolioTheme, data: PortfolioBookData, a: PortfolioImage, label: string, running: string | undefined, design: PdfDesign, geom: GridGeometry): PortfolioPage[] {
  const W = availW(theme), H = availH(theme), land = isLandscapePaper(theme);
  const year = displayYear(a.year), st = statusLabel(a), desc = descOf(a, design);
  const price = showPriceInCaption ? priceLabel(a, captionStyle) : null;
  const lines = [...(captionStyle === 'kr' ? [year, tx(a.medium), tx(a.sizeText)] : [tx(a.medium), tx(a.sizeText), year]), price].filter((v): v is string => !!v);
  // ⚠️ 제목이 없으면 그 줄을 안 그린다('무제' 금지)
  const title = hasTitle(a) ? artworkTitle(a) : '';
  const T = { px: 24, l: 32 }, M = { px: 14.5, l: 25 };
  const rule = `<div style="width:44px;height:2px;background:${theme.ink};margin-bottom:20px"></div>`;
  const infoH = (w: number) => 22 + (title ? countLines(title, dispText(theme, T.px), w) * T.l : 0)
    + (lines.length ? 12 + lines.reduce((n, l) => n + countLines(l, bodyText(theme, M.px), w), 0) * M.l : 0) + (st ? 10 + 20 : 0);
  const info = `${rule}${title ? `<div style="font-family:${theme.display};font-size:${T.px}px;line-height:${T.l}px;font-weight:${titleWeight(theme)};color:${theme.ink};${WRAP}">${esc(title)}</div>` : ''}`
    + (lines.length ? `<div style="margin-top:12px;font-size:${M.px}px;line-height:${M.l}px;color:${theme.sub};${WRAP}">${lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>` : '')
    + (st ? `<div style="margin-top:10px;font-size:13px;line-height:20px;font-weight:600;color:${theme.accent}">● ${esc(st)}</div>` : '');
  const gap = land ? 56 : 44;

  const side = (col: number): Placed => {
    const b = fitWork(a, W - gap - col, H, geom);
    const tw = Math.min(W - gap - b.w, Math.max(col, 420));
    const ih = infoH(tw);
    const d = descBlock(theme, desc, tw, H - ih - 45, DESC_SIDE);
    return {
      area: b.w * b.h, rest: d.rest,
      html: `<div style="height:${H}px;display:flex;gap:${gap}px;align-items:center;justify-content:center">${workHtml(a, b, geom)}<div style="flex:0 0 ${Math.round(tw)}px;min-width:0;min-height:${Math.min(b.h, H)}px;display:flex;flex-direction:column;justify-content:flex-end">${info}${d.html ? `<div style="margin-top:24px;padding-top:20px;border-top:1px solid ${theme.line}">${d.html}</div>` : ''}</div></div>`,
    };
  };
  const below = (): Placed => {
    const left = Math.round(Math.min(280, W * 0.3)), dg = 44, top = 32;
    const at = (h: number) => {
      const b = fitWork(a, W, h, geom);
      const room = H - 4 - b.h - top;
      const d = descBlock(theme, desc, W - left - dg, room - 22);
      const textH = Math.max(infoH(desc ? left : W), d.h ? d.h + 22 : 0);
      return { b, d, over: textH > room };
    };
    const h = largest(H * 0.42, H, (v) => { const x = at(v); return !x.d.rest && !x.over; }) ?? largest(H * 0.2, H * 0.55, (v) => !at(v).over) ?? H * 0.4;
    const { b, d } = at(h);
    const text = desc
      ? `<div style="display:flex;gap:${dg}px;align-items:flex-start"><div style="flex:0 0 ${left}px;min-width:0">${info}</div><div style="flex:1;min-width:0;padding-top:22px">${d.html}</div></div>`
      : info;
    return {
      area: b.w * b.h, rest: d.rest,
      html: centerBlock(H, `<div style="flex:0 0 auto">${workHtml(a, b, geom)}</div><div style="flex:0 0 auto;width:100%;margin-top:${top}px">${text}</div>`),
    };
  };
  const r = geom.aspectOf(a);
  const cols = land ? [300, Math.round(W * 0.38), Math.round(W * 0.46)] : H * r + gap + 260 <= W ? [260, Math.round(W * 0.46)] : [];
  let best = below();
  for (const c of cols) { const s = side(c); best = land && r < 1.3 && !s.rest ? s : better(theme, best, s); if (!best.rest) break; }
  return [{ label, html: page(theme, data, best.html, { running }) }, ...storyPages(theme, data, a, best.rest, running)];
}

/** 꽉 채우기 — 손으로 고르는 배치. 여백 안에 최대로, 작은 정보 한 줄은 왼쪽 아래 */
function fullWorksPage(theme: PortfolioTheme, data: PortfolioBookData, a: PortfolioImage, label: string): PortfolioPage[] {
  const cp = captionParts(a, 'minimal');
  // 가격을 켰으면 같은 줄 끝에(cp.meta 는 '제목만' 일 때 가격 한 줄뿐이다)
  const meta = [captionStyle === 'kr' ? cp.head : [cp.head, displayYear(a.year)].filter(Boolean).join(' · '), ...cp.meta].filter(Boolean).join(' · ');
  return [{ label, html: page(theme, data, `
    <div style="position:absolute;left:64px;right:64px;top:64px;bottom:${meta ? 110 : 84}px;display:flex;align-items:center;justify-content:center">
      ${img(a.url, 'max-width:100%;max-height:100%;display:block')}
    </div>
    ${meta ? `<div style="position:absolute;left:64px;right:64px;bottom:62px;font-size:14px;line-height:20px;color:${theme.sub};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(meta)}</div>` : ''}`, { bare: true }) }];
}

/** 쪽번호가 앉는 자리 — 지면 끝까지 가는 쪽에서도 비워 둔다 */
const FOOT = 64;
/** 지면 끝까지 간 작품 아래의 한 줄 — 왼쪽 제목, 오른쪽 재료·크기. 설명이 있으면 [작품 정보 | 설명] */
function bleedStrip(theme: PortfolioTheme, a: PortfolioImage, design: PdfDesign, maxH: number): { html: string; h: number; rest: string } {
  const inW = theme.page.w - PAD(theme).x * 2;
  const cp = captionParts(a);
  if (descOf(a, design)) return captionRow(theme, a, inW, { ...design, worksCaption: 'left' }, maxH);
  if (cp.empty) return { html: '', h: 0, rest: '' };
  const right = cp.meta.join(' · ');
  const rw = right ? Math.min(inW * 0.55, textWidth(right, bodyText(theme, 14.5)) / 0.97 + 4) : 0;
  const head = [cp.head, cp.status ? `● ${cp.status}` : ''].filter(Boolean).join('   ');
  const lines = Math.max(1, head ? countLines(head, dispText(theme, 19), inW - rw - 32) : 0, right ? countLines(right, bodyText(theme, 14.5), rw + 6) : 0);
  return {
    html: `<div style="display:flex;justify-content:space-between;align-items:baseline;gap:32px"><div style="min-width:0;font-family:${theme.display};font-size:19px;line-height:27px;font-weight:${titleWeight(theme)};color:${theme.ink};${WRAP}">${esc(cp.head)}${cp.status ? `<span style="display:inline-block;width:10px"></span><span style="font-size:13px;font-weight:700;color:${theme.accent};white-space:nowrap">● ${esc(cp.status)}</span>` : ''}</div>${right ? `<div style="flex:0 0 auto;max-width:${Math.round(rw + 6)}px;text-align:right;font-size:14.5px;line-height:23px;color:${theme.sub};${WRAP}">${esc(right)}</div>` : ''}</div>`,
    h: lines * 27, rest: '',
  };
}
/** 작은 사진을 지면 폭까지 키우면 뭉갠다 */
const tooSmallToBleed = (theme: PortfolioTheme, a: PortfolioImage) => { const n = naturals.get(a.url); return !!n && n.w * UPSCALE < theme.page.w; };

/**
 * 지면 끝까지 — 작품이 지면 폭을 꽉 채운다(**자르지 않고**). 정보는 그림 아래 한 줄, 설명이 있으면 그 줄에 함께.
 * 폭을 못 채우는 작품(세로로 아주 긴 것)과 글이 아래에 안 들어가는 작품은 여백 있는 한 점 쪽으로 돌아간다 —
 * 한쪽 변만 지면에 닿은 그림은 잘못 놓인 것으로 보인다.
 */
function bleedWorksPage(theme: PortfolioTheme, data: PortfolioBookData, a: PortfolioImage, label: string, running: string | undefined, design: PdfDesign, geom: GridGeometry): PortfolioPage[] {
  const { w: PW, h: PH } = theme.page;
  const x = PAD(theme).x, land = isLandscapePaper(theme), r = geom.aspectOf(a);
  if (!tooSmallToBleed(theme, a)) {
    const h = Math.round(PW / r);
    const t = bleedStrip(theme, a, design, PH);
    const gap = t.h ? (land ? 22 : 28) : 0;
    if (h + gap + t.h + FOOT <= PH) {
      // 크면 위에 붙이고, 낮은 그림은 지면 위쪽 40% 자리에
      const free = PH - h - gap - t.h - FOOT;
      const top = free < PH * 0.16 ? 0 : Math.round(free * 0.42);
      return [{ label, html: page(theme, data, `
        <div style="position:absolute;left:0;top:${top}px;width:${PW}px">
          ${workHtml(a, { w: PW, h }, geom)}
          ${t.html ? `<div style="margin:${gap}px ${x}px 0">${t.html}</div>` : ''}
        </div>`, { bare: true }) }];
    }
    if (land && PH * r + 56 + 250 + x <= PW) {                          // 가로 용지의 세로 작품 — 왼쪽에 높이를 꽉 채워
      const w = Math.round(PH * r);
      const tw = PW - w - 56 - x;
      const s = sideText(theme, a, Math.min(tw, 460), design, PH - 190);
      return [{ label, html: page(theme, data, `
        <div style="position:absolute;left:0;top:0">${workHtml(a, { w, h: PH }, geom)}</div>
        ${s.html ? `<div style="position:absolute;left:${w + 56}px;width:${Math.round(Math.min(tw, 460))}px;bottom:96px">${s.html}</div>` : ''}`, { bare: true, folioLeft: w }) },
      ...storyPages(theme, data, a, s.rest, running)];
    }
  }
  return heroWorksPage(theme, data, a, label, running, design, geom);
}

/** 파노라마 둘을 위아래로, 둘 다 지면 폭 끝까지 — 세로 용지에 하나만 놓으면 위아래가 빈다. 못 놓으면 null */
function bleedPairLayout(theme: PortfolioTheme, a: PortfolioImage, b: PortfolioImage, design: PdfDesign, geom: GridGeometry): { rows: { h: number; text: { html: string; h: number } }[]; gap: number; free: number } | null {
  const { w: PW, h: PH } = theme.page;
  if (isLandscapePaper(theme) || [a, b].some((w) => tooSmallToBleed(theme, w))) return null;
  const gap = 24;
  const rows = [a, b].map((w) => ({ h: Math.round(PW / geom.aspectOf(w)), text: bleedStrip(theme, w, design, 1e9) }));
  const free = PH - FOOT - rows.reduce((s, r) => s + r.h + (r.text.h ? gap + r.text.h : 0), 0);
  return free >= 48 ? { rows, gap, free } : null;
}
function bleedPairPage(theme: PortfolioTheme, data: PortfolioBookData, items: PortfolioImage[], label: string, running: string | undefined, design: PdfDesign, geom: GridGeometry): PortfolioPage[] {
  const l = bleedPairLayout(theme, items[0]!, items[1]!, design, geom);
  if (!l) return items.flatMap((a) => bleedWorksPage(theme, data, a, label, running, design, geom).map((p, i) => (i === 0 ? { ...p, works: 1, workIds: [a.id] } : p)));
  // 남는 높이가 넉넉하면 위·사이·아래를 고르게, 빠듯하면 첫 작품을 지면 위 끝에 붙인다
  const even = l.free >= 165;
  const top = even ? Math.round(l.free / 3) : 0, between = even ? Math.round(l.free / 3) : Math.round(l.free * 0.62);
  const x = PAD(theme).x;
  return [{ label, html: page(theme, data, `<div style="position:absolute;left:0;top:${top}px;width:${theme.page.w}px">${items.map((a, i) => {
    const r = l.rows[i]!;
    return `<div${i ? ` style="margin-top:${between}px"` : ''}>${workHtml(a, { w: theme.page.w, h: r.h }, geom)}${r.text.html ? `<div style="margin:${l.gap}px ${x}px 0">${r.text.html}</div>` : ''}</div>`;
  }).join('')}</div>`, { bare: true }) }];
}

/** 가로 작품 둘을 위아래로 — 왼쪽 끝과 폭을 맞춘다. 못 놓으면 null */
function pairLayout(theme: PortfolioTheme, a: PortfolioImage, b: PortfolioImage, design: PdfDesign, geom: GridGeometry): { W: number; rows: { box: Box; text: { html: string; h: number } }[] } | null {
  const full = availW(theme), H = availH(theme) - 12, gap = 44, cg = 18;
  const list = [a, b];
  const inv = list.reduce((s, x) => s + 1 / geom.aspectOf(x), 0);
  let W = Math.min(full * 0.921, ...list.map((x) => { const n = naturals.get(x.url); return n ? Math.max(n.w * UPSCALE, 140) : full; }));
  for (let i = 0; i < 4; i++) {
    const texts = list.map((x) => captionRow(theme, x, W, design, 1e9));
    const caps = texts.reduce((s, t) => s + (t.h ? cg + t.h : 0), 0);
    const fit = (H - gap - caps) / inv;
    if (fit >= W - 0.5) return { W, rows: list.map((x, k) => ({ box: { w: Math.round(W), h: Math.round(W / geom.aspectOf(x)) }, text: texts[k]! })) };
    W = Math.floor(fit);
    if (W < full * 0.64) return null;
  }
  return null;
}
function pairWorksPage(theme: PortfolioTheme, data: PortfolioBookData, items: PortfolioImage[], label: string, running: string | undefined, design: PdfDesign, geom: GridGeometry): PortfolioPage[] {
  const H = availH(theme);
  const l = pairLayout(theme, items[0]!, items[1]!, design, geom);
  if (!l) return gridWorksPage(theme, data, items, label, running, 'duo', design, geom);
  const used = l.rows.reduce((s, r) => s + r.box.h + (r.text.h ? 18 + r.text.h : 0), 0);
  // 남는 높이의 절반쯤만 사이에 — 전부 벌리면 두 작품이 따로 논다
  const between = Math.round(Math.min(H * 0.09, Math.max(44, (H - used) * 0.45)));
  return [{ label, html: page(theme, data, centerBlock(H, `<div style="flex:0 0 auto;width:${Math.round(l.W)}px;display:flex;flex-direction:column;gap:${between}px">${
    items.map((a, i) => `<div>${workHtml(a, l.rows[i]!.box, geom)}${l.rows[i]!.text.html ? `<div style="margin-top:18px">${l.rows[i]!.text.html}</div>` : ''}</div>`).join('')}</div>`), { running }) }];
}

/** 두 점을 [그림 | 글] 줄로 — 설명을 다 싣느라 쪽이 두 배로 늘지 않게 */
function rowsLayout(theme: PortfolioTheme, items: PortfolioImage[], design: PdfDesign, geom: GridGeometry): { col: number; gap: number; rows: { box: Box; text: { html: string; h: number } }[]; used: number } | null {
  const W = availW(theme), H = availH(theme);
  const col = Math.round(Math.min(440, W * 0.527)), gap = Math.round(Math.min(44, W * 0.053));
  const tw = W - col - gap;
  if (tw < 260) return null;
  const rows = items.map((a) => {
    const text = sideText(theme, a, tw, design, 1e9, CAP_ONE, DESC);
    return { box: fitWork(a, col, Math.min(530, (H - 36) / items.length), geom), text };
  });
  const used = rows.reduce((s, r) => s + Math.max(r.box.h, r.text.h), 0);
  if (used > H - 36 * (items.length - 1)) return null;
  return { col, gap, rows, used };
}
function rowsWorksPage(theme: PortfolioTheme, data: PortfolioBookData, items: PortfolioImage[], label: string, running: string | undefined, design: PdfDesign, geom: GridGeometry): PortfolioPage[] {
  const H = availH(theme);
  const l = rowsLayout(theme, items, design, geom);
  if (!l) return items.flatMap((a) => heroWorksPage(theme, data, a, label, running, design, geom).map((p, i) => (i === 0 ? { ...p, works: 1, workIds: [a.id] } : p)));
  return [{ label, html: page(theme, data, `<div style="height:${H}px;display:flex;flex-direction:column;justify-content:space-evenly">${items.map((a, i) => {
    const r = l.rows[i]!;
    return `<div style="display:flex;gap:${l.gap}px;align-items:flex-end"><div style="flex:0 0 ${l.col}px;display:flex;justify-content:flex-start">${workHtml(a, r.box, geom)}</div><div style="flex:1;min-width:0">${r.text.html}</div></div>`;
  }).join('')}</div>`, { running }) }];
}

// ── 여러 점 (2·4·6) ──
// ## 칸이 아니라 **줄**에 맞춘다
// 같은 크기 칸에 작품을 우겨넣으면 세로 그림은 좌우가, 가로 그림은 위아래가 남는다. 한 줄의 작품이 **같은 높이**를 갖고 폭은 비율만큼 가져간다.
// ⚠️ 열의 폭은 **쪽 단위로 한 번**(그 열에 오는 작품들의 최대 비율) — 줄마다 다시 나누면 이음매와 좌우 끝이 줄마다 어긋나 '삐뚤빼뚤'하다(2026-08-31 지적).
//    똑같이 나누면 제일 넓은 작품 하나가 나머지를 다 끌어내린다(§45b).
// ⚠️ 칸 높이의 기준(H)은 **책 전체**에서 한 번 푼다. 쪽에서는 줄어들기만 한다.
const take = (items: PortfolioImage[], sizes: number[]): PortfolioImage[][] => {
  const out: PortfolioImage[][] = [];
  let i = 0;
  for (const s of sizes) { out.push(items.slice(i, i + s)); i += s; }
  return out;
};
interface GridSolve { cols: number; rows: number; H: number; capH: number; detail: CaptionDetail; coverage: number }
const gridGaps = (theme: PortfolioTheme) => ({ col: isLandscapePaper(theme) ? 48 : 36, row: Math.max(24, Math.round(48 * (theme.page.h / 1414))) });
const CAP_GAP = 16;

/** 격자 기하 풀이 — **그리는 쪽과 고르는 쪽이 같은 계산을 본다**(따로 어림하면 판단과 결과가 어긋난다) */
function solveGrid(per: number, theme: PortfolioTheme, design: PdfDesign, geom: GridGeometry): GridSolve {
  const H = availH(theme), W = availW(theme), g = gridGaps(theme);
  const detail: CaptionDetail = design.worksCaption === 'minimal' ? 'minimal' : isLandscapePaper(theme) && per >= 4 ? 'compact' : 'full';
  // 캡션 자리는 책 전체에서 — 다만 유난히 긴 제목 하나가 책 전체의 격자를 줄이지 않게 열에 아홉이 들어가는 값으로(그 쪽만 조금 줄어든다)
  const reserve = (cellW: number) => {
    const hs = geom.all.map((a) => captionH(theme, a, Math.max(90, cellW * Math.min(1.6, geom.aspectOf(a) / geom.median)), CAP_MANY, detail)).sort((x, y) => x - y);
    const h = hs.length ? hs[Math.floor((hs.length - 1) * 0.9)]! : 0;
    return h ? CAP_GAP + h + 4 : 0;
  };
  let best: (GridSolve & { score: number }) | null = null;
  for (let cols = 1; cols <= per; cols++) {
    const rows = Math.ceil(per / cols);
    const cell = (W - (cols - 1) * g.col) / cols;
    let capH = reserve(cell), h = 0;
    for (let pass = 0; pass < 2; pass++) {
      h = Math.min((H - (rows - 1) * g.row) / rows - capH, cell / geom.median);
      const next = reserve(h * geom.median);
      if (next <= capH) break;
      capH = next;
    }
    const cellW = h * geom.median;
    if (h < 90 || cellW < 140) continue;                                // 칸이 이만큼 작으면 캡션도 작품도 안 읽힌다
    const usedH = rows * (h + capH) + (rows - 1) * g.row;
    // 면적만 보면 지면 위쪽에 붙고 아래 절반이 통째로 비는 배열이 이긴다 — 채운 높이를 함께 본다
    const score = per * h * cellW * (0.5 + 0.5 * Math.min(1, usedH / H));
    if (!best || score > best.score * 1.02) best = { cols, rows, H: h, capH, detail, score, coverage: (per * h * cellW) / (theme.page.w * theme.page.h) };
  }
  return best ?? { cols: 1, rows: per, H: 90, capH: 0, detail, coverage: 0 };
}

function gridWorksPage(
  theme: PortfolioTheme, data: PortfolioBookData, items: PortfolioImage[],
  label: string, running: string | undefined, composition: 'duo' | 'grid' | 'index', design: PdfDesign, geom: GridGeometry,
): PortfolioPage[] {
  const H = availH(theme), W = availW(theme), g = gridGaps(theme);
  const { cols, H: base, detail } = solveGrid(WORKS_PER_PAGE[composition], theme, design, geom);
  const align: 'center' | 'left' = design.worksCaption === 'below' ? 'center' : 'left';
  // 줄 자체를 고르게 나눈다 — 3열 격자에 4점이면 [3,1] 이 아니라 [2,2]
  const arrange = (n: number) => {
    const lines = take(items, balancedSplit(items.length, n));
    const colA: number[] = [];
    for (const r of lines) r.forEach((a, i) => { colA[i] = Math.max(colA[i] ?? 0, geom.aspectOf(a)); });
    const sum = colA.reduce((s, v) => s + v, 0) || 1;
    const capsAt = (h: number) => lines.map((r) => Math.max(0, ...r.map((a, i) => captionH(theme, a, (colA[i] ?? 1) * h, CAP_MANY, detail)))).map((c) => (c ? CAP_GAP + c : 0));
    let h = Math.min(base, (W - (colA.length - 1) * g.col) / sum);
    for (let i = 0; i < 6; i++) {
      const need = capsAt(h).reduce((s, c) => s + c, 0) + (lines.length - 1) * g.row + lines.length * h;
      if (need <= H) break;
      h = Math.max(60, h - Math.max(2, (need - H) / lines.length));
    }
    return { lines, colA, sum, h };
  };
  let best = arrange(cols);
  // 이 쪽의 작품들이 책의 중앙 비율과 많이 다르면(가로 긴 작품만 모인 쪽 등) 열 수를 바꿔 본다 — 확실히 커질 때만(쪽마다 흔들리지 않게)
  for (const n of [cols - 1, cols + 1]) {
    if (n < 1 || n > items.length) continue;
    const alt = arrange(n);
    if (alt.h > best.h * 1.12) best = alt;
  }
  const { lines, colA, sum, h } = best;
  const total = sum * h + (colA.length - 1) * g.col;
  const rowsHtml = lines.map((r) => `
    <div style="display:flex;gap:${g.col}px;align-items:flex-start;justify-content:${r.length < colA.length ? 'center' : 'flex-start'};width:${Math.ceil(total)}px">${r.map((a, i) => {
    const track = Math.floor((colA[i] ?? 1) * h);
    const b = fitWork(a, track, h, geom);
    const cap = captionHtml(theme, a, align, CAP_MANY, detail);
    // 그림은 줄의 바닥선에(캡션이 한 선에 온다), 캡션은 그림의 왼쪽 끝에
    return `<div style="flex:0 0 ${track}px;max-width:${track}px;min-width:0"><div style="height:${Math.round(h)}px;display:flex;align-items:flex-end;justify-content:${align === 'center' ? 'center' : 'flex-start'}">${workHtml(a, b, geom)}</div>${cap ? `<div style="margin-top:${CAP_GAP}px">${cap}</div>` : ''}</div>`;
  }).join('')}</div>`).join('');
  return [{ label, html: page(theme, data, `<div style="height:${H}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${g.row}px">${rowsHtml}</div>`, { running }) }];
}

/**
 * 크게+작게 — 한 점을 크게, 나머지(한두 점)를 작게. 남은 세 점의 자리이기도 하다.
 * 배치는 판형을 따른다: 세로 용지는 위/아래, 가로 용지는 좌/우. 작은 두 점은 같은 높이로 맞춰 아래 선이 맞는다.
 * ⚠️⚠️ 칸 크기를 `flex: 0 0 <px>` 로 주지 말 것 — 세로로 쌓은 칸에서는 그 값이 **높이**가 된다. 그래서 가로 작품이 큰 자리에 오면
 *    머리말이 사라지고 캡션이 쪽번호와 겹쳤다(2026-11-30 실측: 직접 고르면 75권 중 22권).
 */
function featureWorksPage(
  theme: PortfolioTheme, data: PortfolioBookData, items: PortfolioImage[],
  label: string, running: string | undefined, design: PdfDesign, geom: GridGeometry,
): PortfolioPage[] {
  const [main, ...rest] = items;
  if (!main) return [];
  if (rest.length === 0) return heroWorksPage(theme, data, main, label, running, design, geom);
  const H = availH(theme), W = availW(theme), land = isLandscapePaper(theme);
  const gap = land ? 52 : 44, cg = 16;
  const detail: CaptionDetail = design.worksCaption === 'minimal' ? 'minimal' : 'full';
  const align: 'center' | 'left' = design.worksCaption === 'below' ? 'center' : 'left';
  const capOf = (a: PortfolioImage, w: number, size: CapSize) => { const h = captionH(theme, a, w, size, detail); return h ? cg + h : 0; };
  const cell = (a: PortfolioImage, b: Box, size: CapSize) => {
    const cap = captionHtml(theme, a, align, size, detail);
    return `<div style="flex:0 0 auto;width:${b.w}px">${workHtml(a, b, geom)}${cap ? `<div style="margin-top:${cg}px">${cap}</div>` : ''}</div>`;
  };
  const rs = rest.map((a) => geom.aspectOf(a));

  if (land) {
    const mainW = Math.round(W * 0.58), subW = W - mainW - gap;
    let mb = fitWork(main, mainW, H - capOf(main, mainW, CAP_ONE), geom);
    for (let i = 0; i < 3; i++) mb = fitWork(main, mainW, H - capOf(main, mb.w, CAP_ONE), geom);
    // 작은 작품들은 폭을 맞춘다 — 높이 합이 지면에 들어가는 가장 큰 폭
    const need = (w: number) => rs.reduce((s, r) => s + w / r, 0) + rest.reduce((s, a) => s + capOf(a, w, CAP_MANY), 0) + gap * (rest.length - 1);
    const sw = largest(90, subW, (w) => need(w) <= H) ?? 90;
    const subs = rest.map((a) => fitWork(a, sw, sw / geom.aspectOf(a), geom));
    return [{ label, html: page(theme, data, `<div style="height:${H}px;display:flex;gap:${gap}px;align-items:center;justify-content:center">${cell(main, mb, CAP_ONE)}<div style="flex:0 0 auto;display:flex;flex-direction:column;gap:${gap}px">${rest.map((a, i) => cell(a, subs[i]!, CAP_MANY)).join('')}</div></div>`, { running }) }];
  }
  const sumR = rs.reduce((s, r) => s + r, 0);
  const subMax = (W - gap * (rest.length - 1)) / sumR;                  // 작은 줄이 폭을 꽉 채우는 높이
  const subH = (sh: number) => sh + Math.max(0, ...rest.map((a, k) => capOf(a, rs[k]! * sh, CAP_MANY)));
  const mainH = (mh: number) => mh + capOf(main, Math.min(W, mh * geom.aspectOf(main)), CAP_ONE);
  // 작은 줄은 지면의 36% 까지, 큰 것이 남는 높이를. 큰 것이 폭에서 먼저 걸리면(가로 작품) 남는 높이를 작은 줄이 되가져간다
  const capS = largest(70, Math.min(subMax, H * 0.46), (v) => subH(v) <= H * 0.36) ?? 70;
  const mh = largest(80, W / geom.aspectOf(main), (v) => mainH(v) + gap + subH(capS) <= H) ?? 80;
  const sh = largest(capS, Math.min(subMax, H * 0.5), (v) => mainH(mh) + gap + subH(v) <= H) ?? capS;
  const mb = fitWork(main, W, mh, geom);
  const subs = rest.map((a, k) => fitWork(a, rs[k]! * sh, sh, geom));
  return [{ label, html: page(theme, data, centerBlock(H, `${cell(main, mb, CAP_ONE)}<div style="flex:0 0 auto;margin-top:${gap}px;display:flex;gap:${gap}px;align-items:flex-start;justify-content:center">${rest.map((a, i) => cell(a, subs[i]!, CAP_MANY)).join('')}</div>`), { running }) }];
}

// ── 시리즈를 여는 쪽 ──
/**
 * [이름 | 소개] + 그 시리즈의 첫 작품. 소개만 있는 쪽은 지면의 3분의 2가 빈다 — 그 자리에 얼굴이 되는 작품을 크게.
 * 첫 작품에 설명이 있으면 설명도 함께 온다(예전엔 여기서 말없이 빠졌다).
 * ⚠️ 소개가 길어 그림 자리가 안 남으면 null — 글 쪽으로 보낸다. 알아서 배치에서만 쓴다(손으로 고른 배치는 첫 작품을 빼내지 않는다, §32).
 */
function seriesOpenerPage(
  theme: PortfolioTheme, data: PortfolioBookData, name: string, note: string,
  work: PortfolioImage | undefined, design: PdfDesign, geom: GridGeometry, limit?: { w: number; h: number },
): { pages: PortfolioPage[] } | null {
  if (!work?.url) return null;
  const H = availH(theme), W = availW(theme), land = isLandscapePaper(theme), g = gridCols(theme);
  const paras = toParas(note);
  const align = theme.proseAlign ?? 'left';
  const size = land ? PROSE_SIZES_L[0]! : PROSE_SIZES[0]!;
  const whole = (p: string[]) => p.map((t) => ({ text: t, head: true, tail: true, cut: false }));
  const r = geom.aspectOf(work);

  if (land) {
    // 왼쪽 칸 — 위에 이름·소개, 아래에 작품의 글 / 오른쪽 — 작품
    const col = Math.round(Math.min(400, W * 0.31)), gap = 56;
    const cg: Cols = { label: col, gap, text: W - col - gap };
    const lab = labelBlock(theme, cg, name, 'SERIES');
    const st = flowStyle(theme, size, col);
    const noteH = proseHeight(paras, st);
    const head = lab.h + 26 + noteH;
    const b = fitWork(work, Math.min(W - col - gap, limit?.w ?? W), Math.min(H, limit?.h ?? H), geom);
    if (b.h < 200) return null;
    const colH = Math.max(b.h, Math.min(H, head + 60));
    const room = colH - head - 48;
    const t = sideText(theme, work, col, design, Math.max(room, H - head - 48), CAP_ONE, DESC);
    if (head > H - 100 || (t.h > H - head - 48)) return null;
    return { pages: [{ label: `${name} 소개`, html: page(theme, data, `
      <div style="height:${H}px;display:flex;gap:${gap}px;align-items:center">
        <div style="flex:0 0 ${col}px;min-width:0;min-height:${Math.max(b.h, 0)}px;display:flex;flex-direction:column;justify-content:space-between">
          <div>${lab.html}<div style="margin-top:26px">${chunksHtml(theme, whole(paras), st, 'left')}</div></div>
          ${t.html ? `<div style="margin-top:48px">${t.html}</div>` : ''}
        </div>
        <div style="flex:1;min-width:0;display:flex;justify-content:center">${workHtml(work, b, geom)}</div>
      </div>`, { running: name }) }, ...storyPages(theme, data, work, t.rest, name)] };
  }
  const lab = labelBlock(theme, g, name, 'SERIES');
  const st = flowStyle(theme, size, g.text);
  const headH = Math.max(lab.h, proseHeight(paras, st) + 4);
  const gap = headH > H * 0.3 ? 44 : 60, cg = 24;
  const roomH = H - headH - gap - 4;
  if (roomH < 320) return null;
  const rowW = (w: number) => Math.min(W, Math.max(w, descOf(work, design) ? 640 : 300));
  const at = (h: number) => {
    const b = fitWork(work, Math.min(W, limit?.w ?? W), Math.min(h, limit?.h ?? h), geom);
    const t = captionRow(theme, work, rowW(b.w), { ...design, worksCaption: 'left' }, roomH - b.h - cg);
    return { b, t, over: b.h + (t.h ? cg + t.h : 0) > roomH };
  };
  const top = Math.min(roomH, H * 0.68);
  const floor = Math.min(top, Math.max(260, roomH * 0.4));
  const h = largest(floor, top, (v) => { const x = at(v); return !x.t.rest && !x.over; }) ?? largest(220, Math.max(230, roomH * 0.58), (v) => !at(v).over);
  if (!h) return null;
  const { b, t } = at(h);
  // 소개가 긴데 작품 설명까지 넘치거나 그림이 작아지면 여는 쪽으로 삼지 않는다 — 소개는 글 쪽으로, 작품은 제 쪽에서 크게(몇 줄짜리 이어짐 쪽을 만들지 않는다)
  if (headH > H * 0.26 && (t.rest || b.h < H * 0.34) && !limit) return null;
  if (b.h < 180 && r < 2) return null;
  return { pages: [{ label: `${name} 소개`, html: page(theme, data, `
    <div style="height:${H}px;display:flex;flex-direction:column">
      ${twoCol(g, lab.html, `<div style="padding-top:4px">${chunksHtml(theme, whole(paras), st, align)}</div>`)}
      <div style="margin-top:${gap}px;display:flex;flex-direction:column;align-items:flex-start">${workHtml(work, b, geom)}${t.html ? `<div style="margin-top:${cg}px;width:${Math.round(rowW(b.w))}px">${t.html}</div>` : ''}</div>
    </div>`, { running: name }) }, ...storyPages(theme, data, work, t.rest, name)] };
}

/**
 * 시리즈를 여는 쪽 — **손으로 고른 배치**용: 이름·소개 + 그 시리즈 작품의 작은 그림 띠(차례). 최대 12점, 두 줄까지 고르게.
 * 고른 배치는 그대로 두고, 여는 쪽이 그 시리즈의 차례가 된다.
 */
function seriesIndexPage(
  theme: PortfolioTheme, data: PortfolioBookData, name: string, note: string,
  works: PortfolioImage[], geom: GridGeometry, numberOf: (a: PortfolioImage) => number,
): PortfolioPage | null {
  const shown = works.filter((w) => w.url).slice(0, 12);
  if (shown.length === 0) return null;
  const H = availH(theme), W = availW(theme), land = isLandscapePaper(theme), g = gridCols(theme);
  const paras = toParas(note);
  const size = land ? PROSE_SIZES_L[0]! : PROSE_SIZES[0]!;
  const tw = land ? Math.min(g.text, 720) : g.text;
  const st = flowStyle(theme, size, tw);
  const lab = labelBlock(theme, g, name, 'SERIES');
  const headH = Math.max(lab.h, proseHeight(paras, st) + 4);
  const strip = Math.min(Math.round(H * 0.42), H - headH - 44);
  if (strip < 130) return null;                                        // 소개가 너무 길면 글 쪽으로
  // 6점까지 한 줄, 그 이상은 두 줄로 고르게(7점 → 4+3)
  const rows = shown.length <= 6 ? 1 : 2;
  const cols = Math.ceil(shown.length / rows);
  const tg = 18, capH = 26;
  const rowH = (strip - (rows - 1) * tg) / rows - capH;
  const cellW = (W - (cols - 1) * tg) / cols;
  const cell = (a: PortfolioImage) => {
    const b = fitWork(a, cellW, rowH, geom);
    return `<div style="flex:0 0 ${Math.floor(cellW)}px;max-width:${Math.floor(cellW)}px"><div style="height:${Math.round(rowH)}px;display:flex;align-items:flex-end">${workHtml(a, b, geom)}</div><div style="margin-top:8px;font-size:12.5px;line-height:18px;color:${theme.sub};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${numberOf(a)}${hasTitle(a) ? ` · ${esc(artworkTitle(a))}` : ''}</div></div>`;
  };
  return { label: `${name} 소개`, html: page(theme, data, `
    <div style="height:${H}px;display:flex;flex-direction:column;justify-content:space-between">
      ${twoCol(g, lab.html, `<div style="padding-top:4px;max-width:${Math.round(tw)}px">${chunksHtml(theme, paras.map((t) => ({ text: t, head: true, tail: true, cut: false })), st, theme.proseAlign ?? 'left')}</div>`)}
      <div style="display:flex;flex-direction:column;gap:${tg}px">${take(shown, balancedSplit(shown.length, cols)).map((r) => `<div style="display:flex;gap:${tg}px;align-items:flex-end">${r.map(cell).join('')}</div>`).join('')}</div>
    </div>`, { running: name }) };
}

// ── 약력 ──
/** 약력의 한 줄 — 날짜는 따로 세로줄에 선다 */
export interface CvRow { date: string[]; text: string }

const DASH = '[-–—~∼〜]';
/** 숫자 날짜의 월·일(.04 · .08.03 · . 5) — '5인전'·'3회' 같은 말의 앞 숫자는 날짜가 아니다 */
const MD = String.raw`(?:\s*[./]{1,2}\s*\d{1,2}(?!\d|\s?(?:인|회|차|번|명|점|기|주년|th|st|nd|rd)))`;
const KMD = String.raw`(?:\s*년도?(?!간|째|이상|동안))(?:\s*\d{1,2}\s*월)?(?:\s*\d{1,2}\s*일)?`;
const YEAR = String.raw`(?:19|20)\d{2}(?!\d)`;
const DATE_RE = new RegExp(
  String.raw`^(${YEAR}(?:${KMD}|${MD}{0,2}\.?)|\d{2}${KMD})`
  + String.raw`(\s*${DASH}\s*(?:${YEAR}(?:${KMD}|${MD}{0,2}\.?)|현재|present|now)|${DASH}\d{2}(?=\s|$))?`, 'i');
/** 앞 날짜에 월·일이 있을 때의 끝 날짜(-08.14 · ~ 28일) */
const END_RE = new RegExp(String.raw`^(\s*${DASH}\s*\d{1,2}(?:\s*[./월]\s*\d{1,2})?\.?\s*(?:일|월)?)(?=[\s,)<《「『'"‘“\[]|$)`);
const EMPTY_LINE = /^(?:없음|없습니다|해당\s*(?:사항\s*)?없음|x|-+|\.+|n\/?a)$/i;

/**
 * 약력 한 줄에서 앞의 날짜를 떼어 낸다 — 연도를 세로줄로 세우려고. 작가들은 연도를 따로 적는 칸에 적지 않고
 * 거의 다 내용 앞에 적는다(실서버 1,495줄 중 연도 칸 8줄 · 앞에 연도 1,100줄: '2024 …' · '2026.04 …' · '2025 — …' · '2018년 6월 20일 ~ 28일 …').
 * ⚠️ 글자를 바꾸지 않는다 — 떼어 놓고, 날짜 뒤의 이음표(— : ,)와 줄머리 기호(- • *)만 뺀다.
 */
export function splitCvLine(raw: string): CvRow {
  const s = raw.trim().replace(/^[\s\-–—•·▪■●○◦ㆍ*※▶▷]+(?=\S)/, '');
  const open = /^[([]/.test(s) ? s.slice(1) : s;
  const m = DATE_RE.exec(open);
  if (!m) return { date: [], text: s };
  let head = m[1]!, tail = (m[2] ?? '').trim(), rest = open.slice(m[0].length);
  if (!tail && /[./월]/.test(head)) {
    const e = END_RE.exec(rest);
    if (e) { tail = e[1]!.trim(); rest = rest.slice(e[0].length); }
  }
  if (open !== s) { if (!/^\s*[)\]]/.test(rest)) return { date: [], text: s }; rest = rest.replace(/^\s*[)\]]/, ''); }
  head = head.trim().replace(/\s*([./])+\s*/g, '.').replace(/\.+$/, '').replace(/(\d)\s+(년|월|일)/g, '$1$2');
  tail = tail.replace(/\s*([./])\s*/g, '$1').replace(/\.+$/, '').replace(new RegExp(`^${DASH}\\s*`), '–');
  const text = rest.replace(/^[\s\-–—:|,·.~]+/, '').trim();
  if (!tail) return { date: [head], text };
  return { date: (head + tail).length <= 9 ? [head + tail] : [head, tail], text };
}

/** 약력 한 갈래의 줄들 — 연도만 적은 줄은 다음 줄의 연도가 된다 */
export function cvRows(entries: CareerEntry[]): CvRow[] {
  const lines: CvRow[] = [];
  for (const e of entries) {
    const y = tx(e.year), c = tx(e.content);
    if (EMPTY_LINE.test(c) || (!y && !c)) continue;
    const row = splitCvLine(c);
    lines.push(y ? (row.date.length && row.date[0]!.startsWith(y) ? row : { date: [y], text: c }) : row);
  }
  const out: CvRow[] = [];
  let held = '';
  for (const r of lines) {
    if (r.date.length && !r.text) { if (held) out.push({ date: [held], text: '' }); held = r.date.join(''); continue; }
    if (held) {
      if (!r.date.length) out.push({ date: [held], text: r.text });
      else { if (!r.date[0]!.startsWith(held)) out.push({ date: [held], text: '' }); out.push(r); }
      held = '';
      continue;
    }
    out.push(r);
  }
  if (held) out.push({ date: [held], text: '' });
  return out;
}

interface CvSection { key: CareerKey; label: string; en: string; rows: CvRow[]; dated: boolean }
/**
 * 약력·경력 쪽에 실을 것 — [약력] 탭의 '싣는 항목'을 거친 값. 쪽을 만들지 말지(`buildPortfolioPages`)와 그리는 쪽(`cvPages`)이
 * **같은 판정**을 본다 — 따로 세면 약력을 다 껐는데 머리말만 있는 빈 쪽이 생긴다.
 */
function cvContent(data: PortfolioBookData, design: PdfDesign): { bio: string; sections: CvSection[] } {
  const c = normalizeCareer(data.career);
  const bio = design.cvShow.bio ? proseText(data.biography).trim() : '';
  const sections = CV_ORDER
    .filter(({ key }) => design.cvShow[key])
    .map(({ key, label, en }) => { const rows = cvRows(c[key] ?? []); return { key, label, en, rows, dated: rows.some((r) => r.date.length > 0) }; })
    .filter((s) => s.rows.length > 0);
  return { bio: EMPTY_LINE.test(bio) ? '' : bio, sections };
}

interface CvScale { px: number; line: number; pad: number }
const CV_SCALES: readonly CvScale[] = [{ px: 16, line: 28, pad: 20 }, { px: 15.5, line: 27, pad: 17 }, { px: 15, line: 26, pad: 14 }];
interface CvPart { sec: CvSection; rows: CvRow[]; cont: boolean; h: number }

/**
 * 연락처 블록 — 약력 마지막 쪽 아래(또는 따로 한 쪽)에 실린다. 이메일·인스타그램·홈페이지는 눌리는 링크다.
 * 홈페이지 줄을 끄면 QR 도 함께 뺀다(같은 것을 가리킨다).
 * ⚠️ **'MADE WITH ARTLINK · artlink.cc' 를 되살리지 말 것** (2026-09-13 삭제). 이 PDF 는 작가가 갤러리·공모에 내는 **작가의 문서**다.
 *    홈페이지 QR·주소는 다르다 — 작가의 홈페이지 주소이고, 작가가 자기 문서에 자기 주소를 적는 것이다.
 */
function contactBlock(theme: PortfolioTheme, data: PortfolioBookData, design: PdfDesign): { rows: string; h: number } {
  const rows = printedContact(data, design);
  const home = rows.find((r) => r.key === 'web')?.href ?? '';
  const QR = 112, gap = 30, key = 86, kg = 18;
  // QR 은 늘 **밝은 바탕에 어두운 점** — 어두운 지면에 흰 점으로 뒤집어 그리면 못 읽는 앱이 있다
  const darkPaper = contrast(theme.bg, '#ffffff') > contrast(theme.bg, '#000000');
  const svg = home ? (darkPaper ? qrSvg(home, theme.bg, QR - 18) : qrSvg(home, theme.ink, QR)) : '';
  const qr = svg && darkPaper ? `<div style="box-sizing:border-box;width:${QR}px;height:${QR}px;padding:9px;background:${theme.ink}">${svg}</div>` : svg;
  // ⚠️ 값 칸의 폭을 **글자에 맡기지 말 것**(auto 로 두고 space-between) — 사파리는 줄 안의 gap 을 빼고 폭을 잡아 이메일이 두 줄로 꺾이고,
  //    한 줄로 잡아 둔 자리를 넘어 약력과 겹친다(2026-11-30 배포 전 점검에서 발견). 남는 폭을 전부 주고, 그 폭으로 줄 수를 센다.
  const w = gridCols(theme).text - (qr ? QR + gap : 0) - key - kg;
  const lines = rows.reduce((n, r) => n + countLines(r.value, bodyText(theme, 16), w), 0);
  const html = `<div style="display:flex;align-items:flex-start;gap:${gap}px">
    <div style="flex:1 1 0;min-width:0;font-size:16px;line-height:32px">${rows.map((r) => `<div style="display:flex;gap:${kg}px"><span style="flex:0 0 ${key}px;color:${theme.sub}">${esc(r.label)}</span><span style="flex:1 1 0;min-width:0;${WRAP}">${linkTo(r.href, esc(r.value), `border-bottom:1px solid ${theme.line}`)}</span></div>`).join('')}</div>
    ${qr ? `<div style="flex:0 0 ${QR}px">${linkTo(home, qr, 'display:block')}</div>` : ''}
  </div>`;
  return { rows: html, h: Math.max(lines * 32, qr ? QR : 0) };
}
/** 약력 쪽 아래에 앉는 높이(위 선과 여백 포함) */
const tailH = (block: number, photo: boolean) => 2 + 24 + Math.max(block, photo ? 32 + 12 + 150 : 0);
function contactTail(theme: PortfolioTheme, data: PortfolioBookData, design: PdfDesign): string {
  const g = gridCols(theme), p = PAD(theme), b = contactBlock(theme, data, design);
  const photo = photoPlacement(data, design).contact ? `<div style="margin-top:12px">${portrait(tx(data.user.avatar), Math.min(g.label, 120), 150)}</div>` : '';
  return `<div style="position:absolute;left:${p.x}px;right:${p.x}px;bottom:${p.bottom + 4}px;border-top:2px solid ${theme.ink};padding-top:24px">${
    twoCol(g, `<div style="font-size:16px;font-weight:600;line-height:32px">연락처</div>${photo}`, b.rows)}</div>`;
}
/** 연락처만 있는 쪽 — 약력 쪽이 없을 때(또는 약력이 작품 앞에 있을 때) */
function contactPage(theme: PortfolioTheme, data: PortfolioBookData, design: PdfDesign): string {
  const g = gridCols(theme), lab = labelBlock(theme, g, bookName(data), 'CONTACT');
  const photo = photoPlacement(data, design).contact ? `<div style="margin-top:36px">${portrait(tx(data.user.avatar), g.label, Math.round(Math.min(280, availH(theme) * 0.4)))}</div>` : '';
  return page(theme, data, twoCol(g, lab.html + photo, `<div style="padding-top:6px">${contactBlock(theme, data, design).rows}</div>`));
}

/**
 * 약력·경력 쪽. [이름 | 약력 글] 아래에 갈래마다 [갈래 이름 | 연도 · 내용] — 가는 선이 갈래를 가른다.
 * 글이 길면 쪽을 넘기고 이어서 갈래를 놓는다(약력 글만 있는 빈 쪽을 만들지 않는다).
 * @param reserve 마지막 쪽 아래에 비워 둘 높이(연락처). 글자를 한두 단계 줄이거나 고르게 펴서 **마지막 쪽 안에** 자리를 만든다.
 */
function cvPages(theme: PortfolioTheme, data: PortfolioBookData, design: PdfDesign, reserve: number): PortfolioPage[] {
  const { bio, sections } = cvContent(data, design);
  const H = availH(theme), W = availW(theme), g = gridCols(theme), land = isLandscapePaper(theme);
  const align = theme.proseAlign ?? 'left';
  // 단 수 — 자동이면 세로 용지는 한 단, 가로 용지는 두 단. [약력] 탭에서 직접 고를 수 있다
  const cols = design.cvColumns === 'two' || (design.cvColumns === 'auto' && land) ? 2 : 1;
  const colGap = land ? 64 : 44;
  const colW = cols === 2 ? (W - colGap) / 2 : W;
  const paras = bio ? toParas(bio) : [];
  const head = labelBlock(theme, g, bookName(data), 'CURRICULUM VITAE');
  const SEC_TOP = 40;
  const pagesOf = (p: CvPart[][]) => Math.max(1, Math.ceil(p.length / cols));

  /** 한 단계의 글자 크기로 — 약력 글과 갈래를 놓아 본다 */
  const build = (step: number) => {
    const sc = CV_SCALES[step]!;
    const bst = cvBioStyle(theme, paras, step);
    const bioCols = paras.length ? flowText(paras, bst, () => H) : [];
    const only = Math.max(0, bioCols.length - 1);                       // 글만 있는 앞쪽 수
    const startY = Math.max(bioCols.length <= 1 ? head.h : 60, bioCols.length ? bioCols[bioCols.length - 1]!.used : 0) + SEC_TOP;
    const share = sections.length === 0 || H - startY >= Math.min(240, H * 0.22);   // 글 아래에 이어서 놓을 자리가 있는가
    const first = share ? startY : 0;

    const stRow = bodyText(theme, sc.px);
    const dateW = Math.min(118, Math.max(46, ...sections.flatMap((s) => s.rows.flatMap((r) => r.date.map((d) => Math.ceil(textWidth(d, stRow)) + 4)))));
    const textW = (s: CvSection) => (cols === 2 ? colW : g.text) - (s.dated ? dateW + 18 : 0);
    const rowH = (s: CvSection, r: CvRow) => Math.max(1, r.date.length, r.text ? countLines(r.text, stRow, textW(s)) : 0) * sc.line;
    const base = cols === 2 ? sc.pad + sc.line + 10 + 12 : sc.pad * 2 + 1;   // 갈래 하나의 바깥(선·여백·두 단이면 이름 줄)
    const minH = cols === 2 ? 0 : sc.line + (design.cvEnglish ? 18 : 0);     // 한 단 — 이름 칸의 높이
    const flow = (k: number, tail: number, pagesMax: number): CvPart[][] => {
      const out: CvPart[][] = [];
      let cur: CvPart[] = [], used = 0;
      const capAt = (i: number) => {
        const pg = Math.floor(i / cols);
        return (H - (pg === 0 ? first : 0) - (pg === pagesMax - 1 ? tail : 0)) * k;
      };
      const push = () => { out.push(cur); cur = []; used = 0; };
      for (const s of sections) {
        let i = 0, cont = false;
        while (i < s.rows.length) {
          const cap = capAt(out.length);
          let h = 0, n = 0;
          while (i + n < s.rows.length) {
            const rh = rowH(s, s.rows[i + n]!);
            if (used + base + Math.max(minH, h + rh) > cap + 0.5) break;
            h += rh; n += 1;
          }
          const left = s.rows.length - i;
          // 갈래 이름 아래 한 줄만, 또는 다음 쪽에 한 줄만 남기지 않는다
          if (n > 0 && n < left) {
            if (left - n === 1 && n > 2) { n -= 1; h -= rowH(s, s.rows[i + n]!); }
            if (n === 1 && left > 2 && used > 0) n = 0;
          }
          if (n === 0) {
            // 자리가 모자란 단은 비우고 다음으로. 온 쪽인데도 안 들어가는 줄(아주 긴 한 줄)은 그래도 싣는다
            if ((used > 0 || cap < H * 0.34) && out.length < 400) { push(); continue; }
            n = 1; h = rowH(s, s.rows[i]!);
          }
          cur.push({ sec: s, rows: s.rows.slice(i, i + n), cont, h: base + Math.max(minH, h) });
          used += base + Math.max(minH, h);
          i += n; cont = true;
          if (i < s.rows.length) push();
        }
      }
      if (cur.length) push();
      return out;
    };
    /** 마지막 쪽에서 가장 많이 찬 단의 높이(위에서 시작하는 자리 포함) */
    const lastUsed = (p: CvPart[][]) => {
      const pg = pagesOf(p);
      return (pg === 1 ? first : 0) + Math.max(0, ...p.slice((pg - 1) * cols).map((c) => c.reduce((s, x) => s + x.h, 0)));
    };
    /** 갈래 쪽 n 장 안에(마지막 쪽 아래를 비우고) 들어가는가 */
    const fit = (n: number, k: number): CvPart[][] | null => {
      const p = flow(k, reserve, n);
      return pagesOf(p) <= n && lastUsed(p) + reserve <= H + 0.5 ? p : null;
    };
    const total = (n: number) => only + (share ? Math.max(1, n) : 1 + n);
    return { sc, bst, bioCols, only, share, dateW, flow, fit, total };
  };
  type Built = ReturnType<typeof build>;

  let used: Built = build(0), parts: CvPart[][] = [];
  if (sections.length) {
    const plain = used.flow(1, 0, 1e9);
    const goal = used.total(pagesOf(plain));
    let got: { b: Built; p: CvPart[][]; n: number } | null = null;
    // 같은 쪽수 안에서 — 안 들어가면 글자를 한두 단계 줄여 본다
    for (let step = 0; step < CV_SCALES.length && !got; step++) {
      const b = step === 0 ? used : build(step);
      for (let n = 1; n <= 40; n++) {
        if (b.total(n) > goal) break;
        const p = b.fit(n, 1);
        if (p) { got = { b, p, n }; break; }
      }
    }
    // 그래도 모자라면 한 쪽 늘린다
    if (!got) {
      const b = used, n = pagesOf(plain) + 1;
      for (let k = 1; k >= 0.35 && !got; k -= 0.08) { const p = b.fit(n, k); if (p) got = { b, p, n }; }
    }
    if (got) { used = got.b; parts = got.p; } else parts = plain;
    // 여러 쪽이면 고르게 — 마지막 쪽에 몇 줄만 남지 않게
    if (got && pagesOf(parts) > 1) {
      let lo = 0.35, hi = 1;
      const want = pagesOf(parts);
      for (let i = 0; i < 8; i++) {
        const mid = (lo + hi) / 2;
        const p = got.b.fit(want, mid);
        if (p) { if (pagesOf(p) === want) parts = p; hi = mid; } else lo = mid;
      }
    }
    // 두 단이면 마지막 쪽의 두 단을 고르게 — 갈래 경계에서만 옮긴다
    if (cols === 2) {
      const pg = pagesOf(parts), at = (pg - 1) * 2;
      const all = [...(parts[at] ?? []), ...(parts[at + 1] ?? [])];
      const h = (l: CvPart[]) => l.reduce((x, y) => x + y.h, 0);
      const cont = (parts[at + 1] ?? [])[0]?.cont;                      // 갈래가 두 단에 걸쳐 나뉘었으면 그 나눔을 지킨다
      if (!cont && all.length > 1) {
        let best = [parts[at] ?? [], parts[at + 1] ?? []] as [CvPart[], CvPart[]];
        for (let i = 1; i < all.length; i++) {
          const A = all.slice(0, i), B = all.slice(i);
          if (Math.max(h(A), h(B)) < Math.max(h(best[0]), h(best[1])) - 1) best = [A, B];
        }
        parts = [...parts.slice(0, at), ...best];
      }
    }
  }
  const { sc, bst, bioCols, dateW } = used;

  const rowHtml = (s: CvSection, r: CvRow) => `<div style="display:flex;gap:18px;font-size:${sc.px}px;line-height:${sc.line}px">${
    s.dated ? `<span style="flex:0 0 ${dateW}px;color:${theme.sub};white-space:nowrap;font-variant-numeric:tabular-nums">${r.date.map(esc).join('<br/>')}</span>` : ''}<span style="flex:1;min-width:0;${WRAP}">${esc(r.text)}</span></div>`;
  const partHtml = (p: CvPart) => {
    const name = `${esc(p.sec.label)}${p.cont ? ` <span style="font-size:13px;font-weight:400;color:${theme.sub}">(계속)</span>` : ''}`;
    const rows = p.rows.map((r) => rowHtml(p.sec, r)).join('');
    if (cols === 2) {
      return `<div style="border-top:1px solid ${theme.line};padding:${sc.pad}px 0 11px"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:10px;line-height:${sc.line}px"><span style="font-size:16px;font-weight:600">${name}</span>${design.cvEnglish ? `<span style="font-size:12.5px;letter-spacing:0.1em;color:${theme.sub};white-space:nowrap">${esc(p.sec.en)}</span>` : ''}</div>${rows}</div>`;
    }
    return `<div style="border-top:1px solid ${theme.line};padding:${sc.pad}px 0">${twoCol(g, `<div style="font-size:16px;font-weight:600;line-height:${sc.line}px">${name}</div>${design.cvEnglish ? `<div style="${smallCss(theme)};letter-spacing:0.1em">${esc(p.sec.en)}</div>` : ''}`, rows)}</div>`;
  };
  const secHtml = (pg: number, top: number) => {
    const list = Array.from({ length: cols }, (_, i) => parts[pg * cols + i] ?? []);
    if (list.every((x) => x.length === 0)) return '';
    const inner = cols === 2
      ? `<div style="display:flex;gap:${colGap}px;align-items:flex-start">${list.map((x) => `<div style="flex:1;min-width:0">${x.map(partHtml).join('')}</div>`).join('')}</div>`
      : list[0]!.map(partHtml).join('');
    return `<div style="margin-top:${top}px">${inner}</div>`;
  };
  const headHtml = (i: number) => twoCol(g, labelBlock(theme, g, bookName(data), 'CURRICULUM VITAE', { cont: i > 0 }).html,
    bioCols[i] ? `<div style="padding-top:4px;max-width:${Math.round(bst.width)}px">${chunksHtml(theme, bioCols[i]!.chunks, bst, align)}</div>` : '');

  const out: string[] = [];
  for (let i = 0; i < used.only; i++) out.push(headHtml(i));
  const nSec = sections.length ? pagesOf(parts) : 0;
  out.push(headHtml(used.only) + (used.share && nSec ? secHtml(0, SEC_TOP) : ''));
  for (let pg = used.share ? 1 : 0; pg < nSec; pg++) out.push(secHtml(pg, 0));
  return out.map((x, i) => ({
    label: i === 0 ? 'CV' : `CV (${i + 1})`,
    // 마지막 쪽에 연락처 자리표 — 실을지는 `buildPortfolioPages` 가 정한다
    html: page(theme, data, x + (i === out.length - 1 ? TAIL : '')),
  }));
}
/** 약력 글의 크기 — 길면 한 단계 작게, 연락처 자리를 내느라 더 줄이기도 한다 */
function cvBioStyle(theme: PortfolioTheme, paras: string[], step: number): FlowStyle {
  const g = gridCols(theme);
  const long = proseHeight(paras, flowStyle(theme, PROSE_SIZES[0]!, g.text)) > availH(theme) * 0.34 ? 1 : 0;
  return flowStyle(theme, PROSE_SIZES[Math.min(2, long + step)]!, isLandscapePaper(theme) ? Math.min(g.text, 760) : g.text);
}
/** 연락처를 약력 마지막 쪽 아래에 앉힐 수 있는가 — 갈래가 있으면 `cvPages` 가 자리를 만든다. 글만 있는 약력은 남는 높이로 판정 */
function cvTailRoom(theme: PortfolioTheme, data: PortfolioBookData, design: PdfDesign, need: number): boolean {
  const { bio, sections } = cvContent(data, design);
  if (sections.length) return true;
  const H = availH(theme);
  const paras = toParas(bio);
  const cols = flowText(paras, cvBioStyle(theme, paras, 0), () => H);
  return cols[cols.length - 1]!.used + 48 + need <= H;
}

// ── 작품 목록 (List of Works) ──
/** 작품 정보가 있는 작품이 절반은 되어야 목록을 만든다 — 번호와 쪽만 늘어선 표는 훑을 것이 없다(2026-11-30: 작품 정보가 하나도 없는 23권에도 만들어졌다) */
export const worksIndexReady = (images: PortfolioImage[]): boolean => {
  const list = images.filter((w) => w.url);
  return list.length >= 6 && list.filter(hasCaption).length * 2 >= list.length;
};
/**
 * 도록의 관례 — 실린 작품을 [번호 · 작은 그림 · 제목·재료·크기(·가격) · 쪽] 표로. 심사자가 한 장으로 훑는다.
 * **실린 순서대로**(시리즈로 묶어 싣는데 홈페이지 순서로 번호를 매겨 43권 중 10권이 어긋났다). 쪽번호는 앞 쪽들이 정해진 뒤에 안다.
 */
function worksIndexPages(theme: PortfolioTheme, data: PortfolioBookData, works: PortfolioImage[], pageOf: Map<number, number>, geom: GridGeometry): { pages: PortfolioPage[]; room: number } {
  if (!worksIndexReady(works)) return { pages: [], room: 0 };
  const H = availH(theme), W = availW(theme), g = gridCols(theme), land = isLandscapePaper(theme);
  const groups = groupBySeries(works, data.seriesInfo).filter((s) => s.images.length);
  const named = groups.filter((s) => s.name);
  const summary = [`${works.length}점`, ...(named.length && named.length <= 6 ? groups.map((s) => `${s.name || '그 밖'} ${s.images.length}`) : [])].join(' · ');
  const head = labelBlock(theme, g, '작품 목록', 'LIST OF WORKS');
  const sumN = countLines(summary, bodyText(theme, 15), g.text);
  const top = Math.max(head.h, 10 + sumN * 25) + 40;
  const cols = land ? 3 : 2, colGap = 44;
  const colW = (W - (cols - 1) * colGap) / cols;

  interface S { tw: number; th: number; title: number; titleL: number; meta: number; metaL: number; pad: number; detail: CaptionDetail }
  const SIZES: S[] = [
    { tw: 104, th: 84, title: 17, titleL: 24, meta: 13.5, metaL: 20, pad: 14, detail: 'full' },
    { tw: 84, th: 64, title: 16, titleL: 22, meta: 13, metaL: 19, pad: 11, detail: 'compact' },
    { tw: 64, th: 48, title: 15, titleL: 21, meta: 13, metaL: 18, pad: 9, detail: 'compact' },
  ];
  const textW = (s: S) => colW - 28 - s.tw - 20 * 3 - 46;
  const rowH = (a: PortfolioImage, s: S) => {
    const t = captionH(theme, a, textW(s), { title: s.title, titleL: s.titleL, meta: s.meta, metaL: s.metaL, gap: 2 }, s.detail);
    return Math.max(s.th, t) + s.pad * 2 + 1;
  };
  // 단마다 위에서 아래로. `k` 로 용량을 줄이면 마지막 쪽의 단들이 고르게 찬다
  const flow = (s: S, scale: (page: number) => number): PortfolioImage[][] => {
    const out: PortfolioImage[][] = [];
    let cur: PortfolioImage[] = [], used = 0;
    for (const a of works) {
      const h = rowH(a, s), pg = Math.floor(out.length / cols);
      if (used + h > (H - (pg === 0 ? top : 0)) * scale(pg) && cur.length) { out.push(cur); cur = []; used = 0; }
      cur.push(a); used += h;
    }
    if (cur.length) out.push(cur);
    return out;
  };
  let s = SIZES[0]!, list = flow(s, () => 1);
  for (const t of SIZES) { const l = flow(t, () => 1); if (Math.ceil(l.length / cols) < Math.ceil(list.length / cols) || t === SIZES[0]) { s = t; list = l; } if (Math.ceil(list.length / cols) === 1) break; }
  const n = Math.ceil(list.length / cols);
  let lo = 0.2, hi = 1;
  for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; const l = flow(s, (pg) => (pg === n - 1 ? mid : 1)); if (l.length <= n * cols) { list = l; hi = mid; } else lo = mid; }

  let no = 0;
  const numOf = new Map(works.map((a) => [a.id, ++no] as const));
  const cell = (a: PortfolioImage) => {
    const b = fitWork(a, s.tw, s.th, geom);
    const cap: CapSize = { title: s.title, titleL: s.titleL, meta: s.meta, metaL: s.metaL, gap: 2 };
    const p = pageOf.get(a.id);
    return `<div style="display:flex;gap:20px;align-items:center;padding:${s.pad}px 0;border-top:1px solid ${theme.line}"><div style="flex:0 0 28px;font-size:13.5px;line-height:20px;color:${theme.sub}">${numOf.get(a.id)}</div><div style="flex:0 0 ${s.tw}px;height:${s.th}px;display:flex;align-items:center">${workHtml(a, b, geom)}</div><div style="flex:1;min-width:0">${captionHtml(theme, a, 'left', cap, s.detail)}</div><div style="flex:0 0 46px;text-align:right;font-size:13.5px;line-height:20px;color:${theme.sub};white-space:nowrap">${p ? `${p}쪽` : ''}</div></div>`;
  };
  const out: PortfolioPage[] = [];
  // 마지막 쪽에 남는 높이 — 약력이 없는 책은 여기에 연락처를 싣는다(연락처만 있는 빈 장을 만들지 않는다)
  const room = H - (n === 1 ? top : 0) - Math.max(0, ...list.slice((n - 1) * cols).map((l) => l.reduce((x, a) => x + rowH(a, s), 0)));
  for (let pg = 0; pg < n; pg++) {
    const part = list.slice(pg * cols, pg * cols + cols);
    out.push({
      label: pg === 0 ? '작품 목록' : `작품 목록 (${pg + 1})`, kind: 'index',
      html: page(theme, data, `${pg === 0 ? twoCol(g, head.html, `<div style="padding-top:10px;font-size:15px;line-height:25px;color:${theme.sub};${WRAP}">${esc(summary)}</div>`) : ''}<div style="${pg === 0 ? 'margin-top:40px;' : ''}display:flex;gap:${colGap}px;align-items:flex-start">${Array.from({ length: cols }, (_, i) => `<div style="flex:1;min-width:0">${(part[i] ?? []).map(cell).join('')}</div>`).join('')}</div>${pg === n - 1 ? TAIL : ''}`),
    });
  }
  return { pages: out, room };
}

// ── QR (동기 SVG) ──
// `qrcode` 의 toDataURL 은 비동기라 순수 빌더에서 못 쓴다. 모듈 행렬만 동기로 뽑아(`create`) SVG 로 그린다.
// html2canvas·인쇄 경로 둘 다 인라인 SVG 를 그린다. 실패하면 빈 문자열 — QR 없이도 장은 나온다.
function qrSvg(text: string, color: string, sizePx: number): string {
  try {
    const q = QRCode.create(text, { errorCorrectionLevel: 'M' });
    const n = q.modules.size;
    const d = q.modules.data;
    let path = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (d[r * n + c]) path += `M${c} ${r}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" style="display:block"><path d="${path}" fill="${color}"/></svg>`;
  } catch { return ''; }
}

// ══ 쪽 계획 — "몇 점인가"가 아니라 "어떻게 편집할 것인가" ═══════════
export interface WorkPagePlan { composition: Composition; items: PortfolioImage[] }

/**
 * 남은 점수에 어울리는 구성 — 손으로 고른 배치에서 마지막 쪽이 모자랄 때. 1점은 한 점 쪽, 2점은 두 점씩(크게+작게를 골랐으면 그대로),
 * 3점은 고른 배치 그대로(고른 배치는 그 사람의 뜻이다 — §32).
 */
const fitComposition = (want: WorksLayout, n: number): WorksLayout =>
  n >= WORKS_PER_PAGE[want] ? want
    : n === 1 ? (want === 'label' || want === 'full' ? want : 'hero')
      : n === 2 ? (want === 'feature' ? 'feature' : 'duo')
        : want;

/**
 * 이 용지·이 작품 비율에서 **작품이 가장 크게 실리는 격자** — 렌더러와 같은 풀이(`solveGrid`)로 잰다.
 * 같은 '두 점씩'이 용지만 바꿔도 두 배 넘게 차이 난다(A4 세로 21% · 가로 45%, 정사각이 많은 작가).
 */
function rankGrids(theme: PortfolioTheme, design: PdfDesign, geom: GridGeometry): ('duo' | 'grid' | 'index')[] {
  return (['duo', 'grid', 'index'] as const)
    .map((k) => ({ k, c: solveGrid(WORKS_PER_PAGE[k], theme, design, geom).coverage }))
    .sort((a, b) => b.c - a.c)
    .map((x) => x.k);
}

/**
 * 시리즈 하나(작품 배열) → 쪽 계획.
 * 손으로 고른 배치면 그 구성 하나로 통일하되 **분할만 균형 있게**(고른 배치는 그 사람의 뜻이다 — 바꾸지 않는다, §32).
 * 알아서 배치면 고른 디자인의 레시피(`portfolioRecipes.ts`)가 정한다.
 *
 * @param total 책 전체의 작품 수(밀도 판정용). 없으면 이 묶음의 길이.
 * @param ctx   알아서 배치가 자리를 **재서** 고르는 데 필요한 지면·기하. 없으면 재지 않는 규칙만.
 */
export function planWorkPages(
  items: PortfolioImage[], design: PdfDesign, total = items.length,
  ctx?: { theme: PortfolioTheme; geom: GridGeometry; opened?: boolean },
): WorkPagePlan[] {
  if (items.length === 0) return [];
  if (!design.auto) {
    return take(items, balancedSplit(items.length, WORKS_PER_PAGE[design.worksLayout]))
      .map((group) => ({ composition: fitComposition(design.worksLayout, group.length), items: group }));
  }
  const ranked = ctx ? rankGrids(ctx.theme, design, ctx.geom) : (['grid', 'duo', 'index'] as const);
  return planRecipe(recipeKey(design.direction), items, {
    portrait: ctx ? !isLandscapePaper(ctx.theme) : true,
    total, opened: !!ctx?.opened,
    aspect: (a) => (ctx ? ctx.geom.aspectOf(a) : 1),
    described: (a) => !!descOf(a, design),
    hasText: (a) => !captionParts(a).empty || !!descOf(a, design),
    rowsFit: (a, b) => !!ctx && !!rowsLayout(ctx.theme, [a, b], design, ctx.geom),
    pairFit: (a, b) => !!ctx && !!pairLayout(ctx.theme, a, b, design, ctx.geom),
    bleedFit: (a, b) => !!ctx && !!bleedPairLayout(ctx.theme, a, b, design, ctx.geom),
    group: ranked[0]!,
  });
}

/** 디자인이 한 점 쪽의 크기를 정한다 — 갤러리 도록은 여백 넉넉히, 미니멀은 작게 */
function heroLimit(theme: PortfolioTheme, key: RecipeKey, a: PortfolioImage, geom: GridGeometry, described: boolean): { w: number; h: number } | undefined {
  const W = availW(theme), H = availH(theme), r = geom.aspectOf(a);
  if (key === 'gallery' && !described) return isLandscapePaper(theme) ? { w: W * 0.86, h: H * 0.86 } : r < 1.1 ? { w: W * 0.862, h: H * 0.86 } : undefined;
  if (key === 'minimal') return isLandscapePaper(theme) ? { w: W * 0.62, h: H * 0.82 } : { w: r < 0.95 ? W * 0.622 : W * 0.838, h: H * 0.6 };
  return undefined;
}

function worksPages(theme: PortfolioTheme, data: PortfolioBookData, items: PortfolioImage[], label: string, running: string | undefined, composition: Composition, design: PdfDesign, geom: GridGeometry): PortfolioPage[] {
  // ⚠️ **뮤지엄 라벨은 라벨에 적을 게 있을 때만 뮤지엄 라벨이다** — 적을 게 없으면 지면 절반이 빈 흰 칸이 된다. 그럴 땐 한 점 크게.
  const a = items[0]!;
  const key: RecipeKey = design.auto ? recipeKey(design.direction) : 'base';
  const out = ((): PortfolioPage[] => {
    switch (composition) {
      case 'hero': return heroWorksPage(theme, data, a, label, running, design, geom, heroLimit(theme, key, a, geom, !!descOf(a, design)));
      case 'label': return !captionParts(a).empty || !!descOf(a, design)
        ? labelWorksPage(theme, data, a, label, running, design, geom)
        : heroWorksPage(theme, data, a, label, running, design, geom);
      case 'full': return fullWorksPage(theme, data, a, label);
      case 'bleed': return items.length === 2 ? bleedPairPage(theme, data, items, label, running, design, geom) : bleedWorksPage(theme, data, a, label, running, design, geom);
      case 'feature': return featureWorksPage(theme, data, items, label, running, design, geom);
      case 'pair': return pairWorksPage(theme, data, items, label, running, design, geom);
      case 'rows': return rowsWorksPage(theme, data, items, label, running, design, geom);
      default: return gridWorksPage(theme, data, items, label, running, composition, design, geom);
    }
  })();
  // 첫 쪽이 작품 쪽이고, 뒤따르는 '이야기' 쪽은 글이다
  return out.map((p, i) => (p.kind === 'prose' ? p : { ...p, kind: 'works' as const, works: p.works ?? items.length, composition, workIds: p.workIds ?? (i === 0 ? items.map((x) => x.id) : []) }));
}

type BuildOpts = { forPdf?: boolean; preview?: boolean; design?: unknown };
/** 쪽을 만들기 시작할 때 한 번 — 모듈 변수(이미지 방식·캡션 관례·이름 규칙·사진 크기)를 정하고 파생 테마를 만든다 */
function begin(data: PortfolioBookData, opts?: BuildOpts): { design: PdfDesign; theme: PortfolioTheme } {
  imgMode = opts?.forPdf ? 'pdf' : opts?.preview ? 'preview' : 'display';
  // 디자인(색·판형·밀도·설명)을 입힌 파생 테마 — 아래 빌더 전부 이 theme + design 을 쓴다
  const design = normalizePdfDesign(opts?.design ?? null);
  captionStyle = design.captionStyle;
  showPriceInCaption = design.showPrice;
  nameSource = design.nameSource;
  naturals = new Map(data.images.flatMap((i) => (i.url && i.width && i.height ? [[i.url, { w: i.width, h: i.height }] as const] : [])));
  // 본문(여백·러닝요소)은 표지와 무관하게 **항상 일관**(archive 기준). 판형·색·글꼴은 design 이 override. 표지는 별도 레지스트리.
  return { design, theme: applyDesign(themeById('archive'), design) };
}

/**
 * 표지 한 쪽만 — [표지] 탭의 표지 고르기(20종 가까이)를 그릴 때 책 전체를 다시 짜지 않으려고.
 * `next` 는 지금 책의 2쪽에 실린 작품(`pages[1].workIds`) — 넘기면 실제 표지와 같은 사진이 온다.
 */
export function buildCover(data: PortfolioBookData, opts?: BuildOpts & { next?: readonly number[] }): PortfolioPage {
  const { design, theme } = begin(data, opts);
  return { label: '표지', kind: 'cover', html: coverHtml(theme, data, design, opts?.next ?? []) };
}

/**
 * 포트폴리오 전체를 페이지 배열로 만든다 (순수 함수 — 미리보기와 PDF가 같은 결과를 쓴다).
 * 순서: 표지 → 작가노트 → (약력을 작품 앞에 두면 약력) → [시리즈 여는 쪽 → 작품…]× → 작품 목록 → (기본 자리의) 약력 + 연락처
 */
export function buildPortfolioPages(
  data: PortfolioBookData,
  baseTheme: PortfolioTheme,
  opts?: {
    forPdf?: boolean; design?: unknown;
    /** 화면 미리보기용 — 사진을 800px 썸네일로 싣는다(없으면 화면이 원본으로 되돌린다). 배치는 PDF 와 같다. `forPdf` 가 우선 */
    preview?: boolean;
  },
): PortfolioPage[] {
  void baseTheme;
  const { design, theme } = begin(data, opts);
  const body: PortfolioPage[] = [];

  const statement = design.cvShow.statement ? String(data.statement ?? '').trim() : '';
  if (statement) body.push(...statementPages(theme, data, statement, design).map((p) => ({ ...p, kind: 'prose' as const, part: 'statement' as const })));

  // 약력·경력 — [약력] 탭에서 고른 자리(작품 앞이면 작가노트 바로 다음). 싣는 것이 하나도 없으면 쪽을 만들지 않는다.
  // 연락처는 약력 마지막 쪽 아래에 앉는다(약력이 뒤에 있을 때) — 연락처만 있는 마지막 장을 만들지 않는다.
  const cv = cvContent(data, design);
  const hasCv = cv.bio !== '' || cv.sections.length > 0;
  const contact = hasContactPage(data, design);
  const need = contact ? tailH(contactBlock(theme, data, design).h, photoPlacement(data, design).contact) : 0;
  const onCv = contact && hasCv && design.cvPosition === 'after' && need + 48 <= availH(theme) * 0.6 && cvTailRoom(theme, data, design, need);
  const cvBlock = hasCv ? cvPages(theme, data, design, onCv ? need + 40 : 0).map((p) => ({ ...p, kind: 'cv' as const })) : [];
  if (cvBlock.length) {
    const last = cvBlock[cvBlock.length - 1]!;
    cvBlock[cvBlock.length - 1] = { ...last, html: last.html.replace(TAIL, onCv ? contactTail(theme, data, design) : ''), ...(onCv ? { contact: true as const } : {}) };
  }
  if (design.cvPosition === 'before') body.push(...cvBlock);

  // 작품 쪽의 글(시리즈 소개·작품 설명)은 [작품] 탭의 정렬을 따른다 — 작가노트·약력의 정렬과 따로다(한 탭의 옵션은 그 쪽만 바꾼다)
  const worksTheme: PortfolioTheme = { ...theme, proseAlign: design.worksProseAlign };
  const geom = gridGeometry(data);
  // 작품 번호 = **실린 순서**(시리즈로 묶은 순서). 시리즈 차례 띠·작품 목록이 같은 번호를 쓴다
  const groups = groupBySeries(data.images, data.seriesInfo);
  const printed = groups.flatMap((g) => g.images).filter((w) => w.url);
  const numberOf = (a: PortfolioImage) => printed.findIndex((x) => x.id === a.id) + 1;

  for (const g of groups) {
    let works = g.images;
    let opened = false;
    if (g.name && g.note) {
      const series = () => prosePages(worksTheme, data, { title: g.name, en: 'SERIES', label: `${g.name} 소개`, text: g.note!, running: g.name }).map((p) => ({ ...p, kind: 'prose' as const }));
      if (design.auto) {
        // 알아서 배치면 [소개 + 첫 작품]을 한 쪽으로 — 소개만 있는 빈 쪽을 만들지 않는다
        const first = works[0];
        const merged = seriesOpenerPage(worksTheme, data, g.name, g.note, first, design, geom, first && heroLimit(worksTheme, recipeKey(design.direction), first, geom, !!descOf(first, design)));
        if (merged) {
          body.push(...merged.pages.map((p, i) => ({ ...p, kind: 'prose' as const, ...(i === 0 ? { works: 1, workIds: [works[0]!.id] } : {}) })));
          works = works.slice(1); opened = true;
        } else body.push(...series());
      } else {
        // 손으로 고른 배치면 [소개 + 작은 그림 띠] — 고른 배치는 그대로 두고, 여는 쪽이 그 시리즈의 차례가 된다
        const idx = seriesIndexPage(worksTheme, data, g.name, g.note, works, geom, numberOf);
        if (idx) body.push({ ...idx, kind: 'prose' });
        else body.push(...series());
      }
    }
    for (const plan of planWorkPages(works, design, data.images.length, { theme: worksTheme, geom, opened })) {
      body.push(...worksPages(worksTheme, data, plan.items, g.name || '작품', g.name || undefined, plan.composition, design, geom));
    }
  }

  // 작품 목록 — 작품 쪽들이 정해진 뒤라 쪽번호를 안다(표지가 1쪽)
  let onIndex = false;
  if (design.worksIndex) {
    const pageOf = new Map<number, number>();
    body.forEach((pg, i) => (pg.workIds ?? []).forEach((id) => { if (!pageOf.has(id)) pageOf.set(id, i + 2); }));
    const index = worksIndexPages(theme, data, printed, pageOf, geom);
    onIndex = contact && !onCv && index.pages.length > 0 && index.room >= need + 56 && (design.cvPosition === 'before' || cvBlock.length === 0);
    body.push(...index.pages.map((p, i, l) => {
      const last = i === l.length - 1;
      return { ...p, html: p.html.replace(TAIL, last && onIndex ? contactTail(theme, data, design) : ''), ...(last && onIndex ? { contact: true as const } : {}) };
    }));
  }

  if (design.cvPosition === 'after') body.push(...cvBlock);
  if (contact && !onCv && !onIndex) body.push({ label: '연락처', html: contactPage(theme, data, design), kind: 'contact', contact: true });

  // 표지는 마지막에 — 바로 다음 쪽에 실린 작품을 알아야 같은 그림을 연달아 놓지 않는다
  const cover: PortfolioPage = { label: '표지', html: coverHtml(theme, data, design, body[0]?.workIds ?? []), kind: 'cover' };
  const pages = [cover, ...body];
  // 쪽번호를 여기서 채운다 — 쪽을 만드는 곳이 여럿이라 각자 세게 하면 반드시 어긋난다.
  return pages.map((pg, i) => ({ ...pg, html: pg.html.split(FOLIO).join(String(i + 1)) }));
}

/** 내려받는 파일 이름(확장자 없이) — 문서에 찍히는 이름과 같은 규칙 */
export function portfolioFileName(data: Pick<PortfolioBookData, 'user'>, design: unknown): string {
  return `${safeName(portfolioName(data.user, normalizePdfDesign(design).nameSource))}_포트폴리오`;
}

/** PDF에 실릴 모든 이미지 주소 (prefetch 대상) — 작품 + 프로필 사진(작가노트·마지막 장) */
export function bookImageUrls(data: PortfolioBookData): string[] {
  const urls = data.images.map((i) => i.url).filter(Boolean);
  const avatar = String(data.user.avatar ?? '').trim();
  return avatar ? [...urls, avatar] : urls;
}

export type BookPhase = 'images' | 'retry' | 'render';

/**
 * 페이지 HTML 배열 → PDF.
 * 페이지 하나를 판형 크기 그대로 렌더해 한 장에 꽉 채운다(여백은 각 페이지 HTML이 이미 갖고 있다).
 */
export async function renderPagesToPdf(
  pages: PortfolioPage[],
  theme: PortfolioTheme,
  onProgress?: (done: number, total: number) => void,
): Promise<Blob> {
  const [{ default: jsPDF }, { default: html2canvas }] = await Promise.all([import('jspdf'), import('html2canvas')]);
  const { w, h, mmW, mmH } = theme.page;

  // 인쇄 품질 240dpi를 목표로 배율을 정한다(판형이 커질수록 배율은 낮아진다 — 파일이 무한정 커지지 않게).
  const scale = Math.max(1, Math.min(2.4, (mmW / 25.4) * 240 / w));

  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-99999px;top:0;width:${w}px;height:${h}px;z-index:-1;background:${theme.bg};`;
  document.body.appendChild(host);

  // 글꼴이 늦게 붙으면 폴백 글꼴로 렌더된 PDF가 나온다 — 표지 큰 글씨에서 바로 티가 난다.
  try { await document.fonts?.ready; } catch { /* 지원 안 하는 브라우저는 그대로 진행 */ }

  try {
    const pdf = new jsPDF({
      orientation: mmW > mmH ? 'l' : 'p',
      unit: 'mm',
      format: [Math.min(mmW, mmH), Math.max(mmW, mmH)],
    });
    const pw = pdf.internal.pageSize.getWidth();
    const ph = pdf.internal.pageSize.getHeight();

    for (let i = 0; i < pages.length; i++) {
      host.innerHTML = pages[i].html;
      await waitPageImages(host);
      const canvas = await html2canvas(host, { scale, useCORS: true, backgroundColor: theme.bg, width: w, height: h });
      if (i > 0) pdf.addPage();
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, pw, ph);
      // 큰 캔버스를 붙들고 있으면 30장 넘는 포트폴리오에서 메모리가 터진다
      canvas.width = 0; canvas.height = 0;
      onProgress?.(i + 1, pages.length);
    }
    return pdf.output('blob');
  } finally {
    document.body.removeChild(host);
  }
}

/**
 * 그 쪽에 쓰인 **글자**의 글꼴까지 받은 뒤에 굽는다 — 한글 웹 글꼴은 글자 묶음마다 파일이 따로라, 아직 안 쓴 글자는 요청조차 하지 않았다.
 * 미리보기가 화면에서 먼 쪽을 그리지 않게 된 뒤로(`ScaledPage` content-visibility) 내려받는 순간에야 처음 쓰이는 글자가 있다 —
 * `document.fonts.ready` 는 요청한 적 없는 글꼴을 기다리지 않는다. 8초 넘게 걸리면 그냥 간다(글꼴 서버가 죽어도 파일은 나와야 한다).
 */
export async function waitPageFonts(host: HTMLElement): Promise<void> {
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!fonts?.load) return;
  const want = new Map<string, Set<string>>();
  const tw = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const el = n.parentElement, text = n.nodeValue ?? '';
    if (!el || !text.trim()) continue;
    const cs = getComputedStyle(el);
    const family = cs.fontFamily.split(',')[0]?.trim();      // 첫 글꼴만 — 뒤의 대체 글꼴은 필요할 때 브라우저가 받는다
    if (!family) continue;
    const key = `${cs.fontWeight} 16px ${family}`;
    const set = want.get(key) ?? new Set<string>();
    for (const ch of text) set.add(ch);
    want.set(key, set);
  }
  if (want.size === 0) return;
  await Promise.race([
    Promise.all([...want].map(([font, set]) => Promise.resolve().then(() => fonts.load(font, [...set].join(''))).catch(() => []))).then(() => fonts.ready).catch(() => undefined),
    new Promise((r) => setTimeout(r, 8000)),
  ]);
}

// 페이지 안 이미지가 다 뜰 때까지 대기 (decode까지 기다려야 캔버스에 빈 칸으로 찍히지 않는다)
export function waitPageImages(host: HTMLElement): Promise<void> {
  const imgs = Array.from(host.querySelectorAll('img'));
  return Promise.all(
    imgs.map((im) =>
      im.complete && im.naturalWidth > 0
        ? Promise.resolve()
        : new Promise<void>((res) => {
            im.addEventListener('load', () => res(), { once: true });
            im.addEventListener('error', () => res(), { once: true });
          }),
    ),
  ).then(() => undefined);
}

/**
 * 포맷 PDF 다운로드.
 * 반환값의 `missing`은 끝내 못 받은 이미지 주소 — 호출부가 "몇 장이 비었다"고 알려야 한다(조용한 빈 칸 금지).
 */
export async function downloadPortfolioBook(
  data: PortfolioBookData,
  themeId: PortfolioThemeId,
  onProgress?: (done: number, total: number, phase: BookPhase) => void,
  design?: unknown,
): Promise<{ missing: string[]; pages: number }> {
  const base = themeById(themeId);
  const theme = applyDesign(base, normalizePdfDesign(design)); // 렌더 배경색·파일명용 파생 테마
  const urls = bookImageUrls(data);
  let failed = urls.length ? await prefetchImages(urls, (d, t) => onProgress?.(d, t, 'images')) : [];
  if (failed.length) failed = await recoverFailed(failed, (d, t) => onProgress?.(d, t, 'retry'));

  const pages = buildPortfolioPages(data, base, { forPdf: true, design });
  const blob = await renderPagesToPdf(pages, theme, (d, t) => onProgress?.(d, t, 'render'));
  triggerDownload(blob, `${portfolioFileName(data, design)}.pdf`);
  return { missing: failed, pages: pages.length };
}

// ════════════════════════════════════════════════════════════════════════
//  편집 가능한 PPTX 내보내기
//  ─ 페이지를 이미지로 통째 붙이지 않는다. **렌더된 DOM을 걸어** 각 요소를
//    네이티브 파워포인트 개체(텍스트 상자·사진·도형)로 변환한다 → 사람이 수정 가능.
//  ─ 위치는 getBoundingClientRect, 스타일은 getComputedStyle 에서 뽑아 실제 렌더와 맞춘다.
//  ⚠️ 한계: 파워포인트는 글꼴을 '이름'으로 참조한다. 한글 웹폰트(Pretendard/Noto Serif)는
//     보는 PC에 없으면 대체된다 → 널리 깔린 글꼴(맑은 고딕/바탕)으로 매핑한다. 색·위치·사진·정렬은 그대로.
// ════════════════════════════════════════════════════════════════════════
const INLINE_TAGS = new Set(['SPAN', 'B', 'I', 'EM', 'STRONG', 'A', 'U', 'SUP', 'SUB', 'BR']);

function hexOf(c: string | null | undefined): string | null {
  if (!c) return null;
  const m = c.match(/rgba?\(([^)]+)\)/i);
  if (!m) return null;
  const p = m[1].split(',').map((s) => parseFloat(s));
  if (p.length >= 4 && p[3] === 0) return null; // 완전 투명
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n || 0))).toString(16).padStart(2, '0');
  return (h(p[0]) + h(p[1]) + h(p[2])).toUpperCase();
}
function ptOf(px: number, k: number): number { return Math.round(px * k * 72 * 100) / 100; }
// ⚠️ **실제 글꼴 이름을 그대로** 내보낸다 — 보는 PC에 그 글꼴이 있으면 화면과 100% 동일하게 나온다.
//    없으면 파워포인트가 대체(그때만 다르게 보임). 생성 시점 computed 의 첫 패밀리를 쓴다.
//    generic 키워드만 남으면(드묾) 널리 깔린 한글 글꼴로 폴백.
function faceOf(cs: CSSStyleDeclaration): string {
  const first = (cs.fontFamily || '').split(',')[0].trim().replace(/^["']|["']$/g, '');
  const low = first.toLowerCase();
  if (!first || low === 'sans-serif' || low === 'monospace') return '맑은 고딕';
  if (low === 'serif') return '바탕';
  return first;
}
function alignOf(a: string): 'left' | 'center' | 'right' | 'justify' {
  if (a === 'center') return 'center';
  if (a === 'right' || a === 'end') return 'right';
  if (a === 'justify') return 'justify';
  return 'left';
}
function isTextLeaf(el: Element): boolean {
  if (!(el.textContent || '').trim()) return false;
  return Array.from(el.children).every((c) => INLINE_TAGS.has(c.tagName));
}
// ⚠️ **중첩 인라인까지 재귀**한다 — 한 겹만 처리하면 바깥 span 을 통째로 바깥 스타일로 넣어
//    안쪽 span 의 크기·색을 잃는다("수상 및 선정 (계속)" 의 옅은 '(계속)' 이 PPT 에서 제목 크기로 나오던 버그).
//    각 텍스트 조각은 그를 감싼 **가장 가까운 요소의** computed 스타일로 run 을 만든다.
function buildRuns(el: Element, k: number): { text: string; options: Record<string, unknown> }[] {
  const runs: { text: string; options: Record<string, unknown> }[] = [];
  const push = (t: string, opts: Record<string, unknown>) => {
    const clean = t.replace(/\s+/g, ' ');
    if (!clean.trim() && (!runs.length || runs[runs.length - 1].options.breakLine)) return;
    runs.push({ text: clean, options: opts });
  };
  const styleOf = (e: Element) => {
    const s = getComputedStyle(e);
    return { color: hexOf(s.color) || '000000', bold: parseInt(s.fontWeight, 10) >= 600, italic: s.fontStyle === 'italic', fontSize: ptOf(parseFloat(s.fontSize), k) };
  };
  const walk = (node: Element) => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === 3) push(child.nodeValue || '', styleOf(node));
      else if (child.nodeType === 1) {
        const e = child as Element;
        if (e.tagName === 'BR') { if (runs.length) runs[runs.length - 1].options.breakLine = true; return; }
        walk(e); // 재귀 — 안쪽 텍스트는 e 의 스타일로
      }
    });
  };
  walk(el);
  return runs;
}
// ⚠️ **브라우저가 실제로 나눈 줄** 그대로 뽑는다 — PPT 가 자기 폰트로 재줄바꿈하면 미리보기와
//    다른 데서 줄이 바뀐다("번역하는" vs "잔상을"). 이 줄들을 그대로 박고 wrap 을 끄면 100% 일치.
//    글자별 rect 의 top 이 바뀌는 지점 = 줄바꿈. `<br>` 은 명시적 줄바꿈.
function visualLines(el: Element): string[] {
  const range = document.createRange();
  const lines: string[] = [];
  let cur = '', lastTop: number | null = null;
  const flush = () => { const t = cur.replace(/\s+/g, ' ').trim(); if (t) lines.push(t); cur = ''; };
  el.childNodes.forEach((node) => {
    if (node.nodeType === 1 && (node as Element).tagName === 'BR') { flush(); lastTop = null; return; }
    if (node.nodeType !== 3) { cur += node.textContent || ''; return; }
    const txt = node.nodeValue || '';
    for (let i = 0; i < txt.length; i++) {
      range.setStart(node, i); range.setEnd(node, i + 1);
      const rects = range.getClientRects();
      const top = rects.length ? Math.round(rects[rects.length - 1].top) : null;
      if (top !== null && lastTop !== null && Math.abs(top - lastTop) > 2) flush();
      if (top !== null) lastTop = top;
      cur += txt[i];
    }
  });
  flush();
  return lines;
}
function imgDataUrl(im: HTMLImageElement): string | null {
  try {
    const nw = im.naturalWidth, nh = im.naturalHeight;
    if (!nw || !nh) return null;
    const cap = 1500; const s = Math.min(1, cap / Math.max(nw, nh));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(nw * s)); c.height = Math.max(1, Math.round(nh * s));
    c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.9);
    c.width = 0; c.height = 0;
    return url;
  } catch { return null; } // taint 등
}

// 슬라이드 하나에 DOM 트리를 개체로 풀어 넣는다. (전수조사에서 mock slide 로도 호출)
// wIn/hIn = 슬라이드 크기(inch) — 한 줄 텍스트 여유 폭을 슬라이드 안으로 클램프하는 데 쓴다.
export function serializePage(root: HTMLElement, slide: any, k: number, wIn: number, hIn: number): void {
  void hIn;
  const origin = root.getBoundingClientRect();
  const box = (r: DOMRect) => ({ x: (r.left - origin.left) * k, y: (r.top - origin.top) * k, w: r.width * k, h: r.height * k });
  const walk = (el: Element) => {
    Array.from(el.children).forEach((child) => {
      const cs = getComputedStyle(child);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return;
      const r = child.getBoundingClientRect();
      if (r.width < 0.5 || r.height < 0.5) { walk(child); return; }
      const b = box(r as DOMRect);

      if (child.tagName === 'IMG') {
        const data = imgDataUrl(child as HTMLImageElement);
        if (data) slide.addImage({ data, x: b.x, y: b.y, w: b.w, h: b.h });
        return;
      }
      // 배경·테두리 → 도형
      const fill = hexOf(cs.backgroundColor);
      const bw = parseFloat(cs.borderTopWidth);
      const bc = bw > 0 && cs.borderTopStyle !== 'none' ? hexOf(cs.borderTopColor) : null;
      if (fill || bc) {
        slide.addShape('rect', {
          x: b.x, y: b.y, w: b.w, h: b.h,
          fill: fill ? { color: fill } : { type: 'none' },
          line: bc ? { color: bc, width: ptOf(bw, k) } : { type: 'none' },
        });
      }
      if (isTextLeaf(child)) {
        const fsPx = parseFloat(cs.fontSize);
        const lhPx = parseFloat(cs.lineHeight);
        const ls = parseFloat(cs.letterSpacing);
        const lineH = Number.isFinite(lhPx) && lhPx > 0 ? lhPx : fsPx * 1.2;
        const al = alignOf(cs.textAlign);
        // 방식 3분기:
        //  ① 한 줄(이름·머리말 등) → 재줄바꿈 끔 + 여유 폭. 폰트가 넓어도 절대 두 줄로 안 쪼개진다(연락처 이름 사고 방지).
        //  ② 여러 줄 + 양쪽맞춤/리치(색 span) → **자동 줄바꿈**. 양쪽맞춤은 자동일 때만 각 줄이 늘어난다(하드 줄바꿈은 정렬 무력화).
        //  ③ 여러 줄 + 왼/오/가운데 → **브라우저 실제 줄**을 그대로 박는다(미리보기와 줄바뀜 위치 일치).
        //     단 wrap 은 켜 둔다 — 보는 PC 글꼴이 더 넓으면 그 줄만 graceful 재줄바꿈(넘침 방지), 글꼴 있으면 그대로.
        const rich = Array.from(child.children).some((c) => c.tagName !== 'BR');
        const isJustify = al === 'justify';
        const single = Math.round((child as HTMLElement).clientHeight / lineH) <= 1;
        const hard = !single && !rich && !isJustify;
        let runs: { text: string; options: Record<string, unknown> }[];
        let wrap: boolean;
        if (single) { runs = buildRuns(child, k); wrap = false; }
        else if (hard) {
          const lines = visualLines(child);
          runs = lines.map((t, i) => ({ text: t, options: i < lines.length - 1 ? { breakLine: true } : {} }));
          wrap = false; // 미리보기 줄을 그대로 고정 — 재줄바꿈 금지(아래에서 폭을 넉넉히 줘 안 잘리게)
        } else { runs = buildRuns(child, k); wrap = true; } // 양쪽맞춤 · 리치
        if (!runs.length) { return; }
        let { x, y, w, h } = b;
        if (single) {
          // 한 줄은 재줄바꿈 금지 + 여유 폭(정렬 유지).
          const slack = 0.6;
          if (al === 'center') { const cx = x + w / 2; w = Math.min(wIn, w + slack); x = Math.max(0, Math.min(wIn - w, cx - w / 2)); }
          else if (al === 'right') { const right = x + w; x = Math.max(0, x - slack); w = right - x; }
          else { w = Math.min(wIn - x, w + slack); }
        } else if (hard) {
          // 하드줄은 정렬 방향으로 **끝까지** 넓힌다 — 보는 PC 글꼴이 Chrome 보다 다소 넓어도 그 줄이 안 잘리고
          //    재줄바꿈도 안 돼 미리보기 줄바뀜이 그대로 유지된다.
          const pad = 0.04;
          if (al === 'center') { const cx = x + w / 2; w = Math.min(wIn - 2 * pad, w + 1.6); x = Math.max(pad, Math.min(wIn - pad - w, cx - w / 2)); }
          else if (al === 'right') { const right = x + w; x = pad; w = right - pad; }
          else { w = wIn - x - pad; }
        }
        slide.addText(runs, {
          x, y, w, h, margin: 0, wrap,
          fontFace: faceOf(cs), fontSize: ptOf(fsPx, k), color: hexOf(cs.color) || '000000',
          bold: parseInt(cs.fontWeight, 10) >= 600, italic: cs.fontStyle === 'italic',
          align: al, valign: 'top',
          charSpacing: Number.isFinite(ls) ? ptOf(ls, k) : 0,
          // 줄 간격은 절대값(pt) — HTML line-height 를 pt 로 고정(배율은 PPT 폰트 기준이라 어긋나 겹침).
          lineSpacing: Number.isFinite(lineH) && lineH > 0 ? ptOf(lineH, k) : undefined,
        });
        return; // 텍스트 잎은 더 안 내려간다
      }
      walk(child);
    });
  };
  walk(root);
}

/** 편집 가능한 PPTX 생성 — 각 페이지가 한 슬라이드, 요소는 네이티브 개체. */
export async function renderPagesToPptx(
  pages: PortfolioPage[], theme: PortfolioTheme, fileName: string,
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const PptxGen = (await import('pptxgenjs')).default;
  const { w, h, mmW, mmH } = theme.page;
  const wIn = mmW / 25.4, hIn = mmH / 25.4;
  const k = wIn / w; // 페이지 px → 인치

  const pptx = new PptxGen();
  pptx.defineLayout({ name: 'PF', width: wIn, height: hIn });
  pptx.layout = 'PF';
  const bg = hexOf(theme.bg) || 'FFFFFF';

  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-99999px;top:0;width:${w}px;height:${h}px;z-index:-1;background:${theme.bg};`;
  document.body.appendChild(host);
  try { await document.fonts?.ready; } catch { /* noop */ }

  try {
    for (let i = 0; i < pages.length; i++) {
      host.innerHTML = pages[i].html;
      await waitPageFonts(host);
      await waitPageImages(host);
      const slide = pptx.addSlide();
      slide.background = { color: bg };
      const root = host.firstElementChild as HTMLElement | null;
      if (root) serializePage(root, slide, k, wIn, hIn);
      onProgress?.(i + 1, pages.length);
    }
    // writeFile 은 pptxgenjs 가 스스로 <a download> 를 누른다 — 앱(WebView)에서는 아무 일도 안 일어나서 blob 으로 받아 같은 길로 보낸다
    const blob = (await pptx.write({ outputType: 'blob' })) as Blob;
    triggerDownload(blob, /\.pptx$/i.test(fileName) ? fileName : `${fileName}.pptx`);
  } finally {
    document.body.removeChild(host);
  }
}

/** 편집 가능한 PPTX 다운로드. PDF 와 같은 이미지 프리페치(동일 출처 blob → canvas taint 없음)를 재사용. */
export async function downloadPortfolioPptx(
  data: PortfolioBookData,
  themeId: PortfolioThemeId,
  onProgress?: (done: number, total: number, phase: BookPhase) => void,
  design?: unknown,
): Promise<{ missing: string[]; pages: number }> {
  const base = themeById(themeId);
  const theme = applyDesign(base, normalizePdfDesign(design));
  const urls = bookImageUrls(data);
  let failed = urls.length ? await prefetchImages(urls, (d, t) => onProgress?.(d, t, 'images')) : [];
  if (failed.length) failed = await recoverFailed(failed, (d, t) => onProgress?.(d, t, 'retry'));

  const pages = buildPortfolioPages(data, base, { forPdf: true, design });
  await renderPagesToPptx(pages, theme, `${portfolioFileName(data, design)}.pptx`, (d, t) => onProgress?.(d, t, 'render'));
  return { missing: failed, pages: pages.length };
}
