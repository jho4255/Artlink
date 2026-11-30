/**
 * 포트폴리오 포맷 — 페이지 구성 규칙.
 *
 * 렌더 결과(그림)는 눈으로 봐야 하지만, "무엇이 몇 장 나오는가"는 순수 함수라 여기서 잠근다.
 * 특히 캡션(제목/재료/크기/연도)이 페이지에 실제로 들어가는지 — 이게 빠지면 포맷을 만든 의미가 없다.
 */
import { describe, it, expect } from 'vitest';
import {
  PORTFOLIO_THEMES, buildPortfolioPages, buildCover, bookImageUrls, themeById,
  normalizePdfDesign, applyDesign, PAGE_DIMS, COVER_LAYOUTS, DESIGN_COVERS, proseText, autoCoverWorks, coverOrder, coverSlots,
  portfolioName, portfolioFileName, contactRows, hasContactPage, photoPlacement, splitCvLine, cvRows, worksIndexReady,
  type PortfolioBookData, type PortfolioPage,
} from '../lib/portfolioFormats';
import { mixHex } from '../lib/portfolioColors';
import type { PortfolioImage } from '../types';

const img = (p: Partial<PortfolioImage>): PortfolioImage =>
  ({ id: p.id ?? Math.random(), url: p.url ?? `https://x/${p.id ?? 0}.jpg`, order: 0, ...p }) as PortfolioImage;

const base: PortfolioBookData = {
  user: { name: '김작가', email: 'a@b.com', phone: '010-0000-0000', instagramUrl: 'https://instagram.com/handle' },
  tagline: '한 줄 소개',
  statement: '작가노트 본문',
  biography: '약력 본문',
  career: { artFair: [], solo: [{ year: '2025', content: '개인전' }], group: [] },
  seriesInfo: [{ name: '산', note: '시리즈 설명' }],
  images: [
    img({ id: 1, series: '산', title: '작품 A', medium: 'Acrylic on canvas', sizeText: '50×50 cm', year: '2025' }),
    img({ id: 2, series: '산', title: '작품 B' }),
    img({ id: 3, title: '작품 C' }),
  ],
  year: '2026',
};

const labels = (d: PortfolioBookData, themeId = 'gallery') => buildPortfolioPages(d, themeById(themeId)).map((p) => p.label);
/** 태그를 벗긴 글자 */
const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
/** 그 쪽에 놓인 작품들의 크기(px) — 그림을 싣는 칸은 모두 이 모양이다(`workHtml`) */
const boxes = (html: string) => [...html.matchAll(/flex:0 0 auto;width:(\d+)px;height:(\d+)px;display:flex;align-items:center;justify-content:center"><img/g)]
  .map((m) => ({ w: Number(m[1]), h: Number(m[2]) }));

describe('페이지 구성', () => {
  it('표지로 시작하고 마지막 쪽(약력) 아래에 연락처가 있다 (모든 포맷) — 연락처만 있는 빈 장을 만들지 않는다', () => {
    for (const t of PORTFOLIO_THEMES) {
      const l = buildPortfolioPages(base, t);
      expect(l[0]!.label).toBe('표지');
      const last = l[l.length - 1]!;
      expect(last.kind).toBe('cv');
      expect(last.contact).toBe(true);
      expect(last.html).toContain('a@b.com');
      expect(l.some((p) => p.kind === 'contact')).toBe(false);
    }
  });

  it('순서: 표지 → 작가노트 → 시리즈 여는 장 → 작품 → 약력(연락처)', () => {
    // 알아서 배치: '산 소개'가 첫 작품을 함께 실으므로 남은 1점이 '산' 1쪽. 무시리즈 1점 → '작품' 1쪽.
    expect(labels(base)).toEqual(['표지', '작가노트', '산 소개', '산', '작품', 'CV']);
  });

  it('손으로 고른 배치면 시리즈 소개는 첫 작품을 빼내지 않는다 (고른 배치를 건드리지 않는다)', () => {
    const l = buildPortfolioPages(base, themeById('archive'), { design: { worksLayout: 'hero' } }).map((p) => p.label);
    expect(l).toEqual(['표지', '작가노트', '산 소개', '산', '산', '작품', 'CV']);
  });

  it('약력 쪽이 없으면(또는 작품 앞이면) 연락처를 따로 — 작품 목록 쪽에 자리가 있으면 거기에', () => {
    const noCv: PortfolioBookData = { ...base, biography: null, career: null };
    const own = buildPortfolioPages(noCv, themeById('archive'));
    expect(own[own.length - 1]!.kind).toBe('contact');
    const before = buildPortfolioPages(base, themeById('archive'), { design: { cvPosition: 'before' } });
    expect(before[before.length - 1]!.kind).toBe('contact');
    expect(before.find((p) => p.kind === 'cv')!.html).not.toContain('a@b.com');
    // 목록이 있는 책 — 마지막 목록 쪽 아래
    const listed: PortfolioBookData = { ...noCv, seriesInfo: [], images: Array.from({ length: 6 }, (_, i) => img({ id: i + 1, title: `작품 ${i + 1}`, medium: '캔버스에 유채' })) };
    const l = buildPortfolioPages(listed, themeById('archive'));
    expect(l[l.length - 1]!.kind).toBe('index');
    expect(l[l.length - 1]!.contact).toBe(true);
    expect(l[l.length - 1]!.html).toContain('a@b.com');
  });

  it('자동 편집의 시리즈 여는 장은 **대표작을 함께 싣는다** (글만 있는 빈 장을 만들지 않는다)', () => {
    const opener = buildPortfolioPages(base, themeById('archive')).find((p) => p.label === '산 소개')!;
    expect(opener.html).toContain('<img');          // 대표작이 실렸다
    expect(opener.html).toContain('산');            // 시리즈 제목
    expect(opener.html).toContain('시리즈 설명');
  });

  it('작가노트가 없으면 그 페이지를 넣지 않는다', () => {
    expect(labels({ ...base, statement: null })).not.toContain('작가노트');
  });

  it('시리즈 설명이 없으면 소개 페이지를 넣지 않는다 (작품 페이지는 그대로)', () => {
    const l = labels({ ...base, seriesInfo: [] });
    expect(l).not.toContain('산 소개');
    expect(l).toContain('산');
  });


  it('약력·경력이 모두 비면 CV 페이지를 넣지 않는다', () => {
    const l = labels({ ...base, biography: null, career: { artFair: [], solo: [], group: [] } });
    expect(l).not.toContain('CV');
  });

  it('작품이 하나도 없어도 표지·연락처는 나온다 (빈 문서로 죽지 않는다)', () => {
    const l = buildPortfolioPages({ ...base, images: [] }, themeById('archive'));
    expect(l[0]!.label).toBe('표지');
    expect(l[l.length - 1]!.contact).toBe(true);
  });
});

describe('작품 페이지 레이아웃 (design.worksLayout)', () => {
  const many = Array.from({ length: 6 }, (_, i) => img({ id: i + 1, series: 'S', title: `작품 ${i + 1}` }));
  const d: PortfolioBookData = { ...base, seriesInfo: [], images: many };
  const count = (worksLayout: string) => buildPortfolioPages(d, PORTFOLIO_THEMES[0], { design: { worksLayout } }).filter((p) => p.label === 'S').length;

  it('레이아웃이 쪽당 작품 수를 정한다 (hero 1→6쪽, duo 2→3쪽, grid 4→2쪽, index 6→1쪽)', () => {
    expect(count('hero')).toBe(6);
    expect(count('label')).toBe(6);
    expect(count('full')).toBe(6);
    expect(count('duo')).toBe(3);
    expect(count('grid')).toBe(2);
    expect(count('index')).toBe(1);
  });

  it('옛 density → worksLayout 마이그레이션 (1→hero, 2→duo, 4→grid)', () => {
    expect(normalizePdfDesign({ density: 1 }).worksLayout).toBe('hero');
    expect(normalizePdfDesign({ density: 2 }).worksLayout).toBe('duo');
    expect(normalizePdfDesign({ density: 4 }).worksLayout).toBe('grid');
  });

  it('뮤지엄 라벨은 작품+캡션블록(재료·크기), 대형은 세로 중앙', () => {
    const detailed = { ...d, images: [img({ id: 1, series: 'S', title: '무제', medium: 'Oil on canvas', sizeText: '100 × 80 cm', year: '2024' })] };
    const labelP = buildPortfolioPages(detailed, PORTFOLIO_THEMES[0], { design: { worksLayout: 'label' } }).find((p) => p.label === 'S')!.html;
    expect(labelP).toContain('Oil on canvas');
    expect(labelP).toContain('무제');
  });

  it('설명 전체 — hero 는 긴 설명 전문을 뒤 글 페이지로 잇는다(none 이면 안 잇는다)', () => {
    // ⚠️ 2026-09-16 부터 그림을 지면의 55% 까지 양보해 설명을 먼저 흡수한다(두세 줄 넘쳐 빈 장이 생기던 병).
    //    1,200자는 한 장에 들어가므로 **정말 긴 글**(4,000자)로 잇기를 확인한다.
    const one = { ...d, images: [img({ id: 1, series: 'S', title: '무제', description: '가'.repeat(4000) })] };
    const full = buildPortfolioPages(one, PORTFOLIO_THEMES[0], { design: { worksLayout: 'hero', desc: 'full' } });
    expect(full.some((p) => p.label.includes('이야기'))).toBe(true);
    const none = buildPortfolioPages(one, PORTFOLIO_THEMES[0], { design: { worksLayout: 'hero', desc: 'none' } });
    expect(none.some((p) => p.label.includes('이야기'))).toBe(false);
  });
});

describe('작품 글 배치 — worksCaption (격자 레이아웃에 적용)', () => {
  // worksCaption 은 격자(duo/grid/index)의 캡션 배치를 정한다. 2점 이상이라야 격자로 렌더.
  const two = [
    img({ id: 1, series: 'S', title: '제목작품', medium: '캔버스에 유화', sizeText: '100 × 80 cm', year: '2024' }),
    img({ id: 2, series: 'S', title: '작품 둘', medium: '캔버스에 유화', sizeText: '80 × 60 cm', year: '2024' }),
  ];
  const d: PortfolioBookData = { ...base, seriesInfo: [], images: two };
  const worksHtml = (worksCaption: string) =>
    buildPortfolioPages(d, PORTFOLIO_THEMES[0], { design: { worksLayout: 'duo', worksCaption } }).find((p) => p.label === 'S')!.html;

  it('minimal 은 제목만 남기고 메타(재료·크기)를 뺀다', () => {
    expect(worksHtml('below')).toContain('캔버스에 유화');
    const min = worksHtml('minimal');
    expect(min).toContain('제목작품');
    expect(min).not.toContain('캔버스에 유화');
  });

  it('left 는 캡션을 왼쪽 정렬한다', () => {
    expect(worksHtml('left')).toContain('text-align:left');
    expect(worksHtml('below')).toContain('text-align:center');
  });
});

describe('본문 정렬 — proseAlign (작가노트·약력 등 읽는 글 전체)', () => {
  const note = (proseAlign: string) =>
    buildPortfolioPages(base, themeById('archive'), { design: { proseAlign } }).find((p) => p.label === '작가노트')!.html;

  it('proseAlign 이 산문 문단에 text-align 으로 적용된다', () => {
    expect(note('justify')).toContain('text-align:justify');
    expect(note('right')).toContain('text-align:right');
    expect(note('left')).toContain('text-align:left');
  });
});

describe('페이지 내용', () => {
  it('작품 페이지에 제목·재료·크기·연도가 들어간다', () => {
    // 자동 편집은 첫 작품을 시리즈 여는 장에 싣는다 — 캡션은 '어느 장에든' 반드시 있어야 한다.
    const p = { html: buildPortfolioPages(base, themeById('gallery')).map((x) => x.html).join('') };
    expect(p.html).toContain('작품 A');
    expect(p.html).toContain('Acrylic on canvas');
    expect(p.html).toContain('50×50 cm');
    expect(p.html).toContain('2025');
  });

  it('표지에 이름·연도가 들어간다 (한 줄 소개는 2026-09-04 제거)', () => {
    const cover = buildPortfolioPages(base, themeById('gallery'))[0]!.html;
    expect(cover).toContain('김작가');
    expect(cover).toContain('2026');
    expect(cover).not.toContain('한 줄 소개');
  });

  it('연락처 페이지에 이메일·전화·인스타 핸들이 들어간다', () => {
    const pages = buildPortfolioPages(base, themeById('story'));
    const last = pages[pages.length - 1]!.html;
    expect(last).toContain('a@b.com');
    expect(last).toContain('010-0000-0000');
    expect(last).toContain('@handle'); // instagram.com/handle → @handle 축약
  });

  it('HTML 특수문자는 이스케이프된다 (작가가 <, & 를 써도 문서가 깨지지 않는다)', () => {
    const p = buildPortfolioPages(
      { ...base, images: [img({ id: 9, title: '<script>x</script> & Co' })], seriesInfo: [] },
      themeById('gallery'),
    ).find((x) => x.label === '작품')!;
    expect(p.html).not.toContain('<script>');
    expect(p.html).toContain('&lt;script&gt;');
    expect(p.html).toContain('&amp; Co');
  });

  it('시리즈 미지정 작품은 시리즈명 없이 "작품" 페이지로 묶인다', () => {
    const p = buildPortfolioPages(base, themeById('gallery')).find((x) => x.label === '작품')!;
    expect(p.html).toContain('작품 C');
  });
});

describe('표지 = 디자인 레이아웃 15종', () => {
  // 작품 5장 있는 작가(그리드 레이아웃 폴백 안 타게)
  const many = { ...base, images: Array.from({ length: 5 }, (_, i) => img({ id: i + 1, title: `작품 ${i + 1}` })) };
  const cover = (design: Record<string, unknown>, data = many) =>
    buildPortfolioPages(data, themeById('archive'), { design })[0]!.html;
  const ALL = COVER_LAYOUTS.map((c) => c.key);

  it('15종이 있고, 모든 레이아웃에 이름이 들어가고 빌드가 죽지 않는다', () => {
    expect(ALL.length).toBe(15);
    for (const coverLayout of ALL) expect(cover({ coverLayout }), coverLayout).toContain('김작가');
  });

  it('한 줄 소개는 **어느 표지에도 나오지 않는다** (2026-09-04 제거)', () => {
    // 실서버 작가 81명 중 한 줄 소개를 채운 사람이 0명이라, 자리만 차지하고 구성을 흔들었다.
    const TAG = '표지에만 나오는 한줄소개 문구입니다';
    const withTag = { ...many, tagline: TAG };
    for (const coverLayout of ALL) {
      expect(cover({ coverLayout }, withTag), coverLayout).not.toContain(TAG);
    }
  });

  it('기본(bandTop)은 글 요소 + 이미지가 표시된다', () => {
    const h = cover({});
    expect(h).toContain('김작가');
    expect(h).toContain('2026');
    expect(h).toContain('ARTWORK PORTFOLIO');
    expect(h).toContain('<img');
  });

  it('글 요소 표시/숨김 (머리말·연도) — 여러 레이아웃에서', () => {
    for (const coverLayout of ['bandTop', 'fullTint', 'colorBand', 'matted', 'grid2x2'] as const) {
      expect(cover({ coverLayout, coverEyebrow: false, coverYear: false }), coverLayout).not.toContain('ARTWORK PORTFOLIO');
      expect(cover({ coverLayout }), coverLayout).toContain('김작가');
    }
  });

  it('타이포 레이아웃(serifCenter/stacked/…)은 이미지가 없다', () => {
    for (const coverLayout of ['serifCenter', 'stacked', 'nameplate', 'accentField'] as const) {
      expect(cover({ coverLayout }), coverLayout).not.toContain('<img');
    }
  });

  it('여러 작품 레이아웃은 작품이 부족하면 bandTop 으로 폴백(빈 그리드 방지)', () => {
    const oneImg: PortfolioBookData = { ...base, images: [img({ id: 1 })] };
    // grid2x2 는 4장 필요 → 1장뿐이면 폴백. 그래도 이미지 1장은 나온다.
    const h = buildPortfolioPages(oneImg, themeById('archive'), { design: { coverLayout: 'grid2x2' } })[0]!.html;
    expect(h).toContain('<img');
    expect(h).toContain('김작가');
  });

  it('이미지 레이아웃인데 작품이 없으면 serifCenter(타이포)로 폴백', () => {
    const noImg: PortfolioBookData = { ...base, images: [] };
    const h = buildPortfolioPages(noImg, themeById('archive'), { design: { coverLayout: 'bandTop' } })[0]!.html;
    expect(h).not.toContain('<img');
    expect(h).toContain('김작가');
  });

  it('이미지는 절대 크롭하지 않는다(전 레이아웃 그리드 포함) — object-fit:cover 없음', () => {
    for (const coverLayout of ALL) {
      expect(cover({ coverLayout }), coverLayout).not.toMatch(/object-fit\s*:\s*cover/);
    }
  });

  it('이름 강조색 on/off', () => {
    // 기본 강조색은 무채(2026-09-16)라 빨강을 명시해 확인한다
    const accentHex = '#C4302B';
    expect(cover({ coverLayout: 'serifCenter', coverNameAccent: true, accent: 'red' })).toContain(accentHex);
    expect(cover({ coverLayout: 'serifCenter', coverNameAccent: false, accent: 'red' })).toContain('color:#1A1A1A'); // ink
  });

  it('긴 이름은 자동 축소된다 (fitTitle — 슬롯을 넘지 않게)', () => {
    const px = (h: string) => Math.max(...[...h.matchAll(/font-size:(\d+)px/g)].map((m) => Number(m[1])));
    const short = buildPortfolioPages({ ...base, user: { name: '김작' } }, themeById('archive'), { design: { coverLayout: 'poster' } })[0]!.html;
    const long = buildPortfolioPages({ ...base, user: { name: '김작가아주긴이름테스트가나다라마바사아자차카타파하' } }, themeById('archive'), { design: { coverLayout: 'poster' } })[0]!.html;
    expect(px(long)).toBeLessThan(px(short));
  });
});

describe('작품 비율 보존 (회귀 방지)', () => {
  // 회화에서 비율은 작품 그 자체다. 표지를 꾸미려고 cover로 깔면 그림이 잘린다 — 실제로 그런 적이 있다.
  it('어떤 포맷의 어떤 페이지에도 이미지를 자르거나 늘리는 규칙이 없다', () => {
    for (const t of PORTFOLIO_THEMES) {
      for (const p of buildPortfolioPages(base, t)) {
        expect(p.html, `${t.id} / ${p.label}`).not.toMatch(/object-fit\s*:\s*(cover|fill|scale-down)/);
      }
    }
  });

  it('모든 작품 이미지가 object-fit:contain 으로 나간다', () => {
    for (const t of PORTFOLIO_THEMES) {
      for (const p of buildPortfolioPages(base, t)) {
        for (const tag of p.html.match(/<img[^>]*>/g) ?? []) {
          expect(tag, `${t.id} / ${p.label}`).toContain('object-fit:contain');
        }
      }
    }
  });

  it('이미지에 width/height를 못 박지 않는다 (max-* 로만 제한 → 늘어남 방지)', () => {
    for (const t of PORTFOLIO_THEMES) {
      for (const p of buildPortfolioPages(base, t)) {
        for (const tag of p.html.match(/<img[^>]*>/g) ?? []) {
          expect(tag, `${t.id} / ${p.label}`).not.toMatch(/[;"\s](width|height)\s*:/);
        }
      }
    }
  });
});

describe('bookImageUrls', () => {
  it('모든 작품을 포함한다 (prefetch 대상이 빠지면 PDF에 빈 칸이 생긴다)', () => {
    expect(bookImageUrls(base)).toHaveLength(3);
  });
});

describe('themeById', () => {
  it('모르는 id는 첫 번째 포맷으로 되돌린다', () => {
    expect(themeById('nope').id).toBe('gallery');
    expect(themeById(null).id).toBe('gallery');
    expect(themeById('archive').id).toBe('archive');
  });

  it('포맷 4종의 id가 서로 겹치지 않는다', () => {
    expect(new Set(PORTFOLIO_THEMES.map((t) => t.id)).size).toBe(4);
  });
});

describe('CV 분할 (경력이 많은 작가)', () => {
  // 실서버에 경력 72건짜리 작가가 있다. 한 장 고정이던 시절엔 넘치는 만큼 잘려 나갔다.
  const many = (n: number, p: string) => Array.from({ length: n }, (_, i) => `${2026 - i} ${p} ${i + 1}`);
  it('항목이 적으면 CV는 한 장', () => {
    const l = buildPortfolioPages(base, themeById('gallery')).filter((p) => p.label.startsWith('CV'));
    expect(l).toHaveLength(1);
    expect(l[0]!.label).toBe('CV');
  });

  it('항목이 많으면 여러 장으로 나뉜다 (모든 포맷)', () => {
    const big: PortfolioBookData = {
      ...base,
      career: {
        artFair: many(35, '아트페어').map((content) => ({ year: '', content })),
        solo: many(7, '개인전').map((content) => ({ year: '', content })),
        group: many(30, '단체전').map((content) => ({ year: '', content })),
      },
    };
    for (const t of PORTFOLIO_THEMES) {
      const cv = buildPortfolioPages(big, t).filter((p) => p.label.startsWith('CV'));
      expect(cv.length, t.id).toBeGreaterThan(1);
      // 항목이 하나도 유실되지 않아야 한다
      const html = cv.map((p) => p.html).join('');
      for (const n of [1, 18, 35]) expect(html, `${t.id} 아트페어 ${n}`).toContain(`아트페어 ${n}`);
      for (const n of [1, 30]) expect(html, `${t.id} 단체전 ${n}`).toContain(`단체전 ${n}`);
    }
  });

  it('쪽을 넘긴 갈래는 다음 쪽에 (계속) 을 적는다 — 모든 줄이 실린다', () => {
    const solo = Array.from({ length: 70 }, (_, i) => ({ year: '', content: `${2026 - i} 개인전 ${i + 1}` }));
    const cv = buildPortfolioPages({ ...base, career: { artFair: [], solo, group: [] } }, themeById('archive')).filter((p) => p.kind === 'cv');
    expect(cv.length).toBeGreaterThan(1);
    expect(cv[0]!.html).not.toContain('(계속)');
    expect(cv[1]!.html).toContain('(계속)');
    const text = plain(cv.map((p) => p.html).join(''));
    for (const n of [1, 35, 70]) expect(text, `${n}`).toContain(`개인전 ${n} `);
  });

  it('★ 연도만 있는 끝이 거의 빈 쪽을 만들지 않는다 — 마지막 쪽이 아래에 연락처를 두고도 고르게 찬다', () => {
    for (const n of [18, 24, 30, 44, 60]) {
      const solo = Array.from({ length: n }, (_, i) => ({ year: `${2026 - i}`, content: `개인전 《전시 제목 ${i}》 어느 갤러리, 서울` }));
      const cv = buildPortfolioPages({ ...base, career: { artFair: [], solo, group: [] } }, themeById('archive')).filter((p) => p.kind === 'cv');
      const rows = cv.map((p) => (p.html.match(/개인전 《/g) ?? []).length);
      expect(rows.reduce((x, y) => x + y, 0), `${n}`).toBe(n);
      if (cv.length > 1) expect(Math.min(...rows), `${n}줄 → ${rows.join('+')}`).toBeGreaterThan(2);
    }
  });
});

describe('약력 한 줄 — 앞의 날짜를 떼어 세로줄로', () => {
  // 실서버 1,495줄의 꼴. 글자는 바꾸지 않는다 — 떼어 놓고, 날짜 뒤의 이음표와 줄머리 기호만 뺀다.
  const cases: [string, string[], string][] = [
    ['2024 개인전 《여름》, 어느 갤러리', ['2024'], '개인전 《여름》, 어느 갤러리'],
    ['2026.04 단체전', ['2026.04'], '단체전'],
    ['2025. 아트페어', ['2025'], '아트페어'],
    ['2025 — 초대전', ['2025'], '초대전'],
    ['- 2019 신진작가상', ['2019'], '신진작가상'],
    ['2018년 6월 20일 ~ 28일 개인전', ['2018년 6월 20일', '–28일'], '개인전'],
    ['2020-2023 대학원 수료', ['2020–2023'], '대학원 수료'],
    ['2021~현재 작업실 운영', ['2021–현재'], '작업실 운영'],
    ['(2024) 기획전', ['2024'], '기획전'],
    ['19년 졸업', ['19년'], '졸업'],
    ['5인전 《다섯》', [], '5인전 《다섯》'],
    ['홍익대학교 회화과 졸업', [], '홍익대학교 회화과 졸업'],
    ['2024 5인전', ['2024'], '5인전'],
    ['2023 3회 공모전 입선', ['2023'], '3회 공모전 입선'],
  ];
  it.each(cases)('%s', (raw, date, text) => {
    const r = splitCvLine(raw);
    expect(r.date.join('|')).toBe(date.join('|'));
    expect(r.text).toBe(text);
  });

  it('연도만 적은 줄은 다음 줄의 연도가 된다 · 연도 칸이 먼저다 · 빈 줄과 없음은 뺀다', () => {
    const rows = cvRows([
      { year: '', content: '2024' }, { year: '', content: '개인전 《여름》' }, { year: '2023', content: '단체전' },
      { year: '', content: '없음' }, { year: '', content: '' },
    ]);
    expect(rows).toEqual([{ date: ['2024'], text: '개인전 《여름》' }, { date: ['2023'], text: '단체전' }]);
  });

  it('★ 책에 찍힌 글자는 작가가 쓴 글자 그대로다 (연도와 내용이 세로줄 둘로 갈릴 뿐)', () => {
    const lines = ['2024 개인전 《여름》, 어느 갤러리', '2026.04 단체전', '홍익대학교 회화과 졸업'];
    const html = buildPortfolioPages({ ...base, career: { artFair: [], group: [], solo: lines.map((content) => ({ year: '', content })) } }, themeById('archive')).find((p) => p.kind === 'cv')!.html;
    const t = plain(html);
    for (const x of ['2024', '개인전 《여름》, 어느 갤러리', '2026.04', '단체전', '홍익대학교 회화과 졸업']) expect(t, x).toContain(x);
    // 연도 칸은 줄바꿈 없는 고정 폭
    expect(html).toMatch(/flex:0 0 \d+px;color:#[0-9a-f]{6};white-space:nowrap;font-variant-numeric:tabular-nums">2024</i);
  });
});

describe('이미지 주소 — 미리보기 vs PDF', () => {
  it('미리보기는 원본 주소를 그대로 쓴다 (프록시 왕복·미설정 환경 깨짐 방지)', () => {
    const html = buildPortfolioPages(base, themeById('gallery')).map((x) => x.html).join('');
    expect(html).toContain('https://x/1.jpg');
    expect(html).not.toContain('image-proxy');
  });

  it('PDF는 프록시/blob 경로를 쓴다 (canvas taint 방지)', () => {
    const html = buildPortfolioPages(base, themeById('gallery'), { forPdf: true }).map((x) => x.html).join('');
    expect(html).toContain('image-proxy');
  });

  // 같은 사진을 화면 어딘가에서 crossorigin 없는 <img>로 먼저 그리면 브라우저 캐시에 'CORS 정보 없는'
  // 항목이 남고, 그 뒤 crossorigin 요청이 그 항목을 재사용하며 차단된다 → 미리보기 사진이 안 뜬다.
  it('미리보기 img에는 crossorigin을 붙이지 않는다 (캐시 CORS 오염으로 사진이 차단됨)', () => {
    for (const t of PORTFOLIO_THEMES) {
      for (const p of buildPortfolioPages(base, t)) {
        expect(p.html, `${t.id} / ${p.label}`).not.toContain('crossorigin');
      }
    }
  });

  it('PDF img에는 crossorigin이 붙는다', () => {
    const p = buildPortfolioPages(base, themeById('gallery'), { forPdf: true }).find((x) => x.label === '산')!;
    expect(p.html).toContain('crossorigin="anonymous"');
  });
});

describe('긴 글 분할 (작가노트 · 시리즈 소개 · 작품 이야기)', () => {
  // 실서버에 작가노트 3,316자짜리 작가가 있었고 4개 포맷 전부에서 최대 1,154px가 잘리고 있었다.
  const long = (n: number) => Array.from({ length: n }, (_, i) => `문단 ${i + 1}. ` + '어떤 내용이 이어집니다. '.repeat(12)).join('\n\n');

  it('짧으면 한 장', () => {
    const l = buildPortfolioPages(base, themeById('gallery')).filter((p) => p.label.startsWith('작가노트'));
    expect(l).toHaveLength(1);
  });

  it('작가노트가 길면 여러 장으로 나뉘고 내용이 유실되지 않는다 (모든 포맷)', () => {
    const d: PortfolioBookData = { ...base, statement: long(12) };
    for (const t of PORTFOLIO_THEMES) {
      const ps = buildPortfolioPages(d, t).filter((p) => p.label.startsWith('작가노트'));
      expect(ps.length, t.id).toBeGreaterThan(1);
      const html = ps.map((p) => p.html).join('');
      for (const n of [1, 6, 12]) expect(html, `${t.id} 문단 ${n}`).toContain(`문단 ${n}.`);
    }
  });

  it('시리즈 소개가 길어도 나뉜다', () => {
    const d: PortfolioBookData = { ...base, seriesInfo: [{ name: '산', note: long(10) }] };
    const ps = buildPortfolioPages(d, themeById('gallery')).filter((p) => p.label.startsWith('산 소개'));
    expect(ps.length).toBeGreaterThan(1);
    expect(ps.map((p) => p.html).join('')).toContain('문단 10.');
  });

  it('뮤지엄 라벨 · 긴 작품 설명은 이어지는 이야기 페이지로 넘어간다 (잘리지 않음)', () => {
    const d: PortfolioBookData = {
      ...base, seriesInfo: [],
      images: [img({ id: 1, title: '작품 A', description: long(8) })],
    };
    const ps = buildPortfolioPages(d, PORTFOLIO_THEMES[0], { design: { worksLayout: 'label', desc: 'full' } });
    expect(ps.some((p) => p.label.includes('이야기'))).toBe(true);
    const html = ps.map((p) => p.html).join('');
    for (const n of [1, 4, 8]) expect(html, `문단 ${n}`).toContain(`문단 ${n}.`);
  });

  it('★ 쪽 끝까지 채운 뒤 **문장 끝에서** 넘긴다 — 쪽을 반쯤 채우고 문장 중간에서 끊던 것(2026-11-30 실측 42~64%)', () => {
    const sentence = (i: number) => `${i + 1}번째 문장은 작업실에서 보낸 긴 하루와 창밖의 빛에 관한 이야기를 조용히 이어 간다.`;
    const text = Array.from({ length: 90 }, (_, i) => sentence(i)).join(' ');
    const ps = buildPortfolioPages({ ...base, statement: text }, themeById('archive')).filter((p) => p.part === 'statement');
    expect(ps.length).toBeGreaterThan(1);
    const texts = ps.map((p) => plain(p.html.slice(p.html.indexOf('<p '))).replace(/\s*\d+\s*$/, '').trim());
    // 마지막 쪽이 아닌 쪽은 문장으로 끝난다
    for (const t of texts.slice(0, -1)) expect(t.endsWith('이어 간다.'), t.slice(-30)).toBe(true);
    // 유실 없이 이어진다
    const all = texts.join(' ');
    for (const n of [1, 45, 90]) expect(all, `${n}`).toContain(`${n}번째 문장은`);
  });
});

/**
 * 여백 넘침 회귀 방지 (2026-08-16 전수조사).
 *
 * 페이지는 고정 크기 + `overflow:hidden` 이라 넘치면 **에러 없이 조용히 잘린다**.
 * 실제로 40여 명 × 4포맷을 브라우저에 그려 재보니 17장이 넘쳤고, 원인이 넷이었다.
 * 여기서는 그 넷을 순수 함수 수준에서 잠근다(픽셀 실측은 e2e 몫).
 */
describe('여백 넘침 회귀 방지', () => {
  const bioOnly = (bio: string): PortfolioBookData => ({
    ...base, statement: null, seriesInfo: null, biography: bio,
    career: { artFair: [], solo: [], group: [] },   // 경력 0건
  });

  it('경력이 없어도 약력은 반드시 문서에 실린다 — 예전엔 CV 페이지가 통째로 안 생겨 약력이 사라졌다', () => {
    for (const t of PORTFOLIO_THEMES) {
      const pages = buildPortfolioPages(bioOnly('단국대학교 서양화과 졸업'), t);
      const html = pages.map((p) => p.html).join('');
      expect(html, `${t.name}: 약력이 어느 페이지에도 없다`).toContain('단국대학교 서양화과 졸업');
    }
  });

  it('약력이 아무리 길어도 한 줄도 잃지 않는다', () => {
    // 세로 판형(포맷 D)은 페이지가 높아 같은 약력이 첫 장에 들어가기도 한다 —
    // 어디에 실리느냐가 아니라 **내용이 남아 있느냐**가 지켜야 할 규칙이다.
    const long = Array.from({ length: 60 }, (_, i) => `${2000 + i}년 어느 전시에 참여하고 무엇을 배웠는지에 대한 긴 문장`).join('\n');
    for (const t of PORTFOLIO_THEMES) {
      const text = buildPortfolioPages(bioOnly(long), t).map((p) => p.html).join('').replace(/<[^>]*>/g, '');
      for (const line of long.split('\n')) {
        expect(text, `${t.name}: "${line.slice(0, 12)}" 이 빠졌다`).toContain(line.slice(0, 24));
      }
    }
  });

  it('긴 약력 글이 끝난 쪽에 이어서 경력이 온다 — 글만 있는 빈 쪽을 만들지 않는다 (용지마다)', () => {
    const long = Array.from({ length: 48 }, (_, i) => `${2000 + i}년 어느 전시에 참여하고 무엇을 배웠는지에 대한 긴 문장`).join('\n');
    const d: PortfolioBookData = { ...bioOnly(long), career: { artFair: [], group: [], solo: [{ year: '2025', content: '개인전 《마지막》' }] } };
    for (const page of ['a4-portrait', 'a4-landscape', 'wide'] as const) {
      const cv = buildPortfolioPages(d, themeById('archive'), { design: { page } }).filter((p) => p.kind === 'cv');
      const last = cv[cv.length - 1]!;
      expect(last.html, page).toContain('개인전 《마지막》');
      expect(last.contact, page).toBe(true);
      // 경력이 실린 쪽에 약력 글도 함께 있거나(이어서), 글이 쪽을 꽉 채워 경력만 다음 쪽으로 갔다
      expect(cv.length, page).toBeLessThanOrEqual(4);
    }
  });

  it('약력이 짧으면 CV 첫 장에 같이 실린다 (쓸데없이 장을 늘리지 않는다)', () => {
    for (const t of PORTFOLIO_THEMES) {
      const pages = buildPortfolioPages(bioOnly('짧은 약력'), t);
      expect(pages.filter((p) => p.kind === 'cv'), `${t.name}`).toHaveLength(1);
      expect(pages.find((p) => p.label === 'CV')!.html).toContain('짧은 약력');
    }
  });

  it('캡션 줄 수가 많은 작품은 그림이 그만큼 양보한다 — 상수로 고정하면 잘렸다', () => {
    // 세로로 긴 작품(0.55)이라 높이가 먼저 걸린다 — 캡션이 차지하는 만큼 그림이 낮아져야 한다
    const tall = (extra: Partial<PortfolioImage>): PortfolioBookData => ({
      user: { name: '김작가' }, images: [img({ id: 1, width: 1100, height: 2000, ...extra })],
    });
    const h = (d: PortfolioBookData) => boxes(buildPortfolioPages(d, themeById('archive')).find((p) => p.kind === 'works')!.html)[0]!.h;
    const bare = h(tall({})), one = h(tall({ title: 'A' })), three = h(tall({ title: 'A', sizeText: '50×50 cm', medium: 'Oil on canvas', year: '2025' }));
    expect(one).toBeLessThan(bare);
    expect(three).toBeLessThan(one);
  });
});

describe('긴 무공백 글 줄바꿈 (회귀 방지 — 작가노트/약력/경력/연락처)', () => {
  /*
    `word-break:keep-all` 만으로는 **공백 없이 이어 쓴 한글 한 덩어리**가 아무 데서도 안 끊긴다.
    화면(HomepageView)에서 한 번 겪은 문제인데(CLAUDE.md 30번) PDF 엔진도 같았다 —
    keep-all 이라 무공백 장문이 한 줄로 뻗어 가로로 넘치고, 페이지가 overflow:hidden 이라 조용히 잘렸다.
    모든 사용자 텍스트 자리에 `overflow-wrap:anywhere` 가 붙어 있어야 한다.
  */
  const NOSPACE = '작가노트가공백없이쭉이어집니다'.repeat(30); // 400자+, 공백 0
  const longData: PortfolioBookData = {
    ...base,
    statement: NOSPACE,
    biography: NOSPACE,
    tagline: NOSPACE,
    career: { artFair: [], solo: [{ year: '2025', content: NOSPACE }], group: [] },
    seriesInfo: [{ name: NOSPACE, note: NOSPACE }],
    user: { ...base.user, instagramUrl: 'https://instagram.com/' + 'x'.repeat(120) },
  };

  it('★ 모든 포맷에서 keep-all 이 쓰인 곳엔 반드시 overflow-wrap:anywhere 가 함께 있다', () => {
    for (const t of PORTFOLIO_THEMES) {
      const html = buildPortfolioPages(longData, t).map((p) => p.html).join('\n');
      // keep-all 등장 횟수 == 'keep-all;overflow-wrap:anywhere' 등장 횟수
      const keepAll = (html.match(/word-break:keep-all/g) ?? []).length;
      const paired = (html.match(/word-break:keep-all;overflow-wrap:anywhere/g) ?? []).length;
      expect(paired, `${t.id}: keep-all ${keepAll}곳 중 ${keepAll - paired}곳에 overflow-wrap 누락`).toBe(keepAll);
    }
  });

  it('★ 작가노트 페이지 본문에 overflow-wrap:anywhere 가 있다 (무공백 장문이 잘리지 않게)', () => {
    for (const t of PORTFOLIO_THEMES) {
      const notePage = buildPortfolioPages(longData, t).find((p) => p.label.startsWith('작가노트'));
      expect(notePage, `${t.id}: 작가노트 페이지 없음`).toBeTruthy();
      expect(notePage!.html).toContain('overflow-wrap:anywhere');
      expect(notePage!.html).toContain('작가노트가공백없이'); // 본문이 실제로 실렸다
    }
  });

  it('★ 경력·연락처의 자유 텍스트도 anywhere 로 감싼다', () => {
    const pages = buildPortfolioPages(longData, themeById('gallery'));
    const cvOrContact = pages.filter((p) => /연락처|경력|CV|프로필/i.test(p.label) || p.html.includes('instagram'));
    // 경력 엔트리(무공백 전시명)와 연락처 값(긴 URL)이 들어간 페이지들에 anywhere 가 보인다
    const joined = pages.map((p) => p.html).join('\n');
    expect(joined).toContain('overflow-wrap:anywhere');
    expect(cvOrContact.length).toBeGreaterThan(0);
  });

  it('무공백 장문이 있어도 페이지 빌드가 죽지 않는다 (전 포맷)', () => {
    for (const t of PORTFOLIO_THEMES) {
      expect(() => buildPortfolioPages(longData, t)).not.toThrow();
    }
  });
});

// ── 가이드형 디자인 (색: 배경/글자/강조) ──
describe('색 (normalizePdfDesign / applyDesign)', () => {
  // 기본 = 디자인 레이아웃(bandTop) + 글요소 전부 표시
  // ⚠️ 기본 강조색은 **무채**(2026-09-16 사용자 결정) — 색은 작품이 갖고 지면은 물러난다.
  const DEFAULT_DESIGN = {
    bg: 'white', ink: 'black', accent: 'mono', font: 'myeongjo', page: 'a4-portrait',
    // 본문 정렬 기본값은 **양쪽맞춤**(2026-09-13) — 공개 홈페이지의 작가노트·약력과 맞춘다
    // 작품 설명은 쓴 작가에게 처음부터 켠다 · 캡션은 작품의 왼쪽 끝에(2026-11-30 사용자 결정)
    worksLayout: 'hero', desc: 'full', worksCaption: 'left', proseAlign: 'justify',
    coverLayout: 'bandTop', coverEyebrow: true, coverEyebrowText: null, coverYear: true, coverNameAccent: false,
    coverImageIds: [], coverImageScale: 1, coverTextScale: 1,
    // 캡션은 국내식(작품명, 연도 / 재료 / 크기) · 프로필 사진 · 작품 목록은 기본 켬
    captionStyle: 'kr', artistPhoto: true, worksIndex: true,
    // 문서에 찍는 이름은 실명 · 연락처는 전부 싣는다(2026-10-03 사용자 결정)
    nameSource: 'real', contact: { email: true, phone: true, instagram: true, web: true },
    // 쪽마다 따로(2026-10-03): 작품 쪽 글 정렬 · 약력 탭(전부 싣기 · 작품 뒤 · 자동 단 · 영문 머리말) · 마지막 장 사진
    worksProseAlign: 'justify',
    cvShow: { statement: true, bio: true, education: true, solo: true, group: true, artFair: true, award: true },
    cvPosition: 'after', cvColumns: 'auto', cvEnglish: true, contactPhoto: true,
    // 작품 가격은 기본으로 싣지 않는다(2026-10-15 사용자 결정 — 홈페이지·PDF 둘 다 기본 꺼짐)
    showPrice: false,
    auto: true, direction: null,
  };

  it('normalizePdfDesign: 알 수 없거나 깨진 값은 기본으로 눕힌다', () => {
    expect(normalizePdfDesign(null)).toEqual(DEFAULT_DESIGN);
    expect(normalizePdfDesign('{bad')).toEqual(DEFAULT_DESIGN);
    // 값이 전부 깨졌어도 **키가 있었다는 사실**은 "고른 적 있음"이라 auto 는 꺼진다(옛 저장값 보호)
    expect(normalizePdfDesign({ bg: 'neon', ink: 'zz', accent: 'qq', worksLayout: 'zz', desc: 'x', page: 'z', font: 'z', worksCaption: 'zz', coverLayout: 'zz' }))
      .toEqual({ ...DEFAULT_DESIGN, auto: false });
    // 명시값 그대로 보존(round-trip)
    const explicit = { bg: 'ink', ink: 'white', accent: 'gold', font: 'plex', page: 'wide', worksLayout: 'label', desc: 'full', worksCaption: 'minimal', proseAlign: 'justify', coverLayout: 'matted', coverEyebrow: false, coverEyebrowText: 'SOLO SHOW', coverYear: false, coverNameAccent: true, coverImageIds: [42], coverImageScale: 0.8, coverTextScale: 1.1, captionStyle: 'intl', artistPhoto: false, worksIndex: false, nameSource: 'nickname', contact: { email: true, phone: false, instagram: false, web: true }, auto: false, direction: 'gallery',
      worksProseAlign: 'left', cvShow: { statement: false, bio: true, education: true, solo: true, group: false, artFair: true, award: false },
      cvPosition: 'before', cvColumns: 'two', cvEnglish: false, contactPhoto: true, showPrice: true };
    expect(normalizePdfDesign(explicit)).toEqual(explicit);
    // 옛 단일값(coverImageId) → 배열 마이그레이션
    expect(normalizePdfDesign({ coverImageId: 7 }).coverImageIds).toEqual([7]);
  });

  it('인라인 편집 — coverImageIds 로 슬롯별 사진 지정, coverEyebrowText 로 머리말 override', () => {
    const imgs = [img({ id: 10, title: '작품10' }), img({ id: 20, title: '작품20' })];
    const d: PortfolioBookData = { ...base, seriesInfo: [], images: imgs, tagline: '원래 소개' };
    // 대표 사진을 20번으로 → 표지(밴드상단)의 이미지가 20번 url
    const cover = (design: Record<string, unknown>) => buildPortfolioPages(d, themeById('archive'), { design: { coverLayout: 'bandTop', ...design } })[0]!.html;
    expect(cover({ coverImageIds: [20] })).toContain(imgs[1].url);
    // 한 줄 소개는 표지에 안 나온다(2026-09-04 제거)
    expect(cover({})).not.toContain('원래 소개');
    // 영문 머리말 override(없으면 기본 ARTWORK PORTFOLIO)
    expect(cover({})).toContain('ARTWORK PORTFOLIO');
    expect(cover({ coverEyebrowText: 'SOLO SHOW 2025' })).toContain('SOLO SHOW 2025');
    expect(cover({ coverEyebrowText: 'SOLO SHOW 2025' })).not.toContain('ARTWORK PORTFOLIO');
  });

  it('표지 슬롯 — 부분/전부 빈 칸도 레이아웃 유지(폴백 안 함), 자동일 땐 부족하면 폴백', () => {
    const imgs = [img({ id: 10 }), img({ id: 20 }), img({ id: 30 }), img({ id: 40 })];
    const dd: PortfolioBookData = { ...base, seriesInfo: [], images: imgs };
    const cover = (design: Record<string, unknown>) => buildPortfolioPages(dd, themeById('archive'), { design: { coverLayout: 'grid2x2', ...design } })[0]!.html;
    // 명시 목록 1장만(나머지 0=빈칸) → grid2x2(2×2 격자) 유지
    expect(cover({ coverImageIds: [10] })).toContain('grid-template-columns:1fr 1fr');
    // 전부 빈 칸(0,0,0,0)이어도 격자 유지 — 폴백 안 함
    expect(cover({ coverImageIds: [0, 0, 0, 0] })).toContain('grid-template-columns:1fr 1fr');
    // 자동(미편집)인데 이미지가 4장 미만이면 빈 표지 방지 폴백 → 격자 아님
    const auto = buildPortfolioPages({ ...dd, images: [img({ id: 99 })] }, themeById('archive'), { design: { coverLayout: 'grid2x2' } })[0]!.html;
    expect(auto).not.toContain('grid-template-columns:1fr 1fr');
  });

  it('없어진 표지 키는 **가장 가까운 표지**로 옮긴다 — 기본값으로 튀지 않는다', () => {
    // 큰 이름 타이포(editorialLeft·baseline) → stacked(가운데 여백)
    expect(normalizePdfDesign({ coverLayout: 'editorialLeft' }).coverLayout).toBe('stacked');
    expect(normalizePdfDesign({ coverLayout: 'baseline' }).coverLayout).toBe('stacked');
    // 큰 이름+사진(poster·overlap) → fullTint(사진 크게)
    expect(normalizePdfDesign({ coverLayout: 'poster' }).coverLayout).toBe('fullTint');
    expect(normalizePdfDesign({ coverLayout: 'overlap' }).coverLayout).toBe('fullTint');
    // 3점 가로 · 이름+작품 띠 → 4점 격자 / 구석·여백 → 얇은 테두리
    expect(normalizePdfDesign({ coverLayout: 'triptych' }).coverLayout).toBe('grid2x2');
    expect(normalizePdfDesign({ coverLayout: 'filmstrip' }).coverLayout).toBe('grid2x2');
    expect(normalizePdfDesign({ coverLayout: 'corner' }).coverLayout).toBe('ruleFrame');
    // 아예 모르는 값은 기본값
    expect(normalizePdfDesign({ coverLayout: 'nonsense' }).coverLayout).toBe('bandTop');
  });

  it('옛 값 마이그레이션 — palette / font / 이미지없음 → minimal / 옛 축·cover키(무시)', () => {
    expect(normalizePdfDesign({ palette: 'dark' })).toMatchObject({ bg: 'ink', ink: 'white' });
    expect(normalizePdfDesign({ palette: 'ivory' })).toMatchObject({ bg: 'ivory' });
    expect(normalizePdfDesign({ font: 'serif' }).font).toBe('myeongjo');
    expect(normalizePdfDesign({ font: 'sans' }).font).toBe('gothic');
    // 옛 대표이미지 숨김(coverImage:false / imagePlace:'none') → 이미지 없는 레이아웃(serifCenter)
    expect(normalizePdfDesign({ coverImage: false }).coverLayout).toBe('serifCenter');
    expect(normalizePdfDesign({ coverImagePlace: 'none' }).coverLayout).toBe('serifCenter');
    // 옛 6-레이아웃 키(editorial/gallery/…)는 새 22-키로 매핑
    expect(normalizePdfDesign({ coverLayout: 'editorial' }).coverLayout).toBe('bandTop');
    expect(normalizePdfDesign({ coverLayout: 'gallery' }).coverLayout).toBe('matted');
    expect(normalizePdfDesign({ coverLayout: 'band' }).coverLayout).toBe('colorBand');
    // 옛 축·프리셋 키는 필드가 없으므로 조용히 무시 → 기본 bandTop
    const migrated = normalizePdfDesign({ cover: 'studio', coverAlign: 'right', coverDecor: 'band' });
    expect(migrated).not.toHaveProperty('cover');
    expect(migrated.coverLayout).toBe('bandTop');
  });

  it('applyDesign 기본은 화이트 배경 + 세로(표지와 독립) + hero(쪽당 1점) + 명조', () => {
    for (const t of PORTFOLIO_THEMES) {
      const w = applyDesign(t, normalizePdfDesign(null));
      expect(w.bg).toBe('#FFFFFF');
      expect(w.page).toEqual(PAGE_DIMS['a4-portrait']);
      expect(w.worksPerPage).toBe(1); // hero
      expect(w.display).toContain('Nanum Myeongjo');
      expect(w.id).toBe(t.id);
    }
  });

  it('applyDesign 은 배경/판형/작품수/글꼴을 갈아끼우고 sub/line 을 도출한다', () => {
    const t = PORTFOLIO_THEMES[0];
    const w = applyDesign(t, normalizePdfDesign({ bg: 'ivory', ink: 'brown', accent: 'gold', page: 'wide', worksLayout: 'grid', font: 'sans' }));
    expect(w.bg).toBe('#FAF7F0');
    expect(w.ink).toBe('#4A3F31');
    expect(w.accent).toBe('#8A7350');
    expect(w.sub).toMatch(/^#[0-9a-f]{6}$/i); // 자동 도출
    expect(w.line).toMatch(/^#[0-9a-f]{6}$/i);
    expect(w.page).toEqual(PAGE_DIMS['wide']);
    expect(w.worksPerPage).toBe(4);
    expect(w.display).toContain('Pretendard');
  });

  it('색을 바꿔도 페이지 수는 그대로다 (색은 레이아웃에 영향 없음)', () => {
    const data: PortfolioBookData = {
      user: { name: '김작가' }, biography: '약력', statement: '작가노트',
      images: [img({ id: 1, title: '작품', medium: 'Oil', sizeText: '10x10', year: '2024' })],
    };
    for (const t of PORTFOLIO_THEMES) {
      const base = buildPortfolioPages(data, t).length;
      for (const bg of ['white', 'ivory', 'ink', 'navy'] as const) {
        expect(buildPortfolioPages(data, t, { design: { bg } }).length).toBe(base);
      }
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PDF·PPTX 렌더 안전 가드
//
// 왜 문자열 검사인가: 이 테스트는 jsdom 이라 **레이아웃을 못 잰다**. 그래서 넘침·크기 같은
// 건 여기서 못 잡고 `scratchpad/pf/` 하니스가 실측으로 잡는다. 다만 아래 두 가지는
// **HTML 문자열만 봐도 확정**되는 사고라 여기서 잠근다 — 둘 다 화면(크롬)에서는 멀쩡해
// 보이고 저장할 때만 터져서, 눈으로는 절대 못 찾는다.
// ─────────────────────────────────────────────────────────────────────────────
describe('PDF/PPTX 렌더 안전', () => {
  const rich: PortfolioBookData = {
    ...base,
    images: [1, 2, 3, 4, 5, 6].map((i) =>
      img({ id: i, series: i % 2 ? '산' : '들', title: `작품 ${i}`, medium: 'Oil on canvas', sizeText: '50×50 cm', year: '2025', description: '설명 '.repeat(40) })),
  };
  const everyPageHtml = () => {
    const out: { label: string; html: string; where: string }[] = [];
    for (const c of COVER_LAYOUTS)
      for (const worksLayout of ['hero', 'label', 'full', 'duo', 'grid', 'index'] as const)
        for (const pg of buildPortfolioPages(rich, themeById('archive'),
          { design: { coverLayout: c.key, worksLayout, desc: 'short' } }))
          out.push({ ...pg, where: `${c.key}/${worksLayout}` });
    return out;
  };

  // ⚠️ 크롬이 `color-mix()` 를 `color(srgb …)` 로 계산해 내리는데 html2canvas 1.4.1 이 그걸
  //    파싱하다 **던진다** → PDF 저장이 통째로 실패한다("PDF 생성에 실패했습니다" 만 뜬다).
  //    PPTX 는 `hexOf()` 가 rgba?() 만 받아 null → 배경 도형이 **에러 없이 조용히** 빠진다.
  //    실측(2026-08-31): 표지 21종 중 13종 · 작품 6종 중 4종이 걸려 **조합의 87% 에서 PDF 가 안 나왔다**
  //    (기본값 포함). 색은 반드시 `mixHex` 로 미리 섞어 hex 로 넣을 것.
  it('페이지 HTML 에 color-mix() 가 없다 — html2canvas 가 파싱하다 던진다', () => {
    const bad = everyPageHtml().filter((p) => p.html.includes('color-mix'));
    expect(bad.map((b) => `${b.where}:${b.label}`)).toEqual([]);
  });

  // 같은 이유로 CSS 색 함수 중 html2canvas 가 모르는 것들. 크롬 computed 가 color() 로
  // 바뀌는 최신 문법을 통째로 막는다(lab/lch/oklab/oklch/color()).
  it('페이지 HTML 에 최신 CSS 색 함수가 없다 (lab/lch/oklab/oklch/color())', () => {
    const bad = everyPageHtml().filter((p) => /\b(ok)?(lab|lch)\(|[^-]\bcolor\(/.test(p.html));
    expect(bad.map((b) => `${b.where}:${b.label}`)).toEqual([]);
  });
});

describe('표지 글 요소 토글', () => {
  // ⚠️ `coverBaseline` 이 `metaLine(v) || EYEBROW` 라 **머리말·연도를 다 꺼도 기본 문구가 남았다**
  //    (21종 중 이것만). 상수를 직접 쓰지 말고 v 를 따를 것 — 토글이 거짓말하면 안 된다.
  it('머리말·연도·소개를 전부 끄면 어느 표지에도 기본 문구가 남지 않는다', () => {
    const leaked = COVER_LAYOUTS.filter(({ key }) => {
      const html = buildPortfolioPages(base, themeById('archive'), {
        design: { coverLayout: key, coverEyebrow: false, coverYear: false, coverTagline: false },
      })[0]!.html;
      return html.includes('ARTWORK PORTFOLIO') || html.includes('2026');
    }).map((c) => c.key);
    expect(leaked).toEqual([]);
  });
});

describe('여백은 판형에 비례한다', () => {
  // ⚠️ 예전엔 A4 세로 기준 픽셀 상수 하나를 전 판형에 썼다. 상하 224px 은 A4 세로(1414)에서
  //    15.8% 지만 와이드(900)에서는 **24.9%** — 같은 설정인데 지면의 4분의 1이 여백이 됐고
  //    그만큼 작품이 작아졌다(실측: hero 45.8% → 17.6%). 비율이 유지되는지 잠근다.
  const topPad = (page: 'a4-portrait' | 'a4-landscape' | 'wide') => {
    const html = buildPortfolioPages(base, themeById('archive'),
      { design: { page, worksLayout: 'hero' } }).find((p) => p.label === '산')!.html;
    return Number(/padding:(\d+)px/.exec(html)![1]);
  };
  it('짧은 판형일수록 위 여백이 작다', () => {
    expect(topPad('a4-portrait')).toBeGreaterThan(topPad('a4-landscape'));
    expect(topPad('a4-landscape')).toBeGreaterThan(topPad('wide'));
  });
  it('여백 비율이 판형과 무관하게 대체로 일정하다 (±3%p)', () => {
    const ratio = { 'a4-portrait': topPad('a4-portrait') / 1414, 'a4-landscape': topPad('a4-landscape') / 1000, wide: topPad('wide') / 900 };
    const v = Object.values(ratio);
    expect(Math.max(...v) - Math.min(...v)).toBeLessThan(0.03);
  });
  it('본문이 러닝 머리말을 침범하지 않는다 (머리말도 함께 비례해야 한다)', () => {
    for (const page of ['a4-portrait', 'a4-landscape', 'wide'] as const) {
      const html = buildPortfolioPages(base, themeById('archive'),
        { design: { page, worksLayout: 'hero' } }).find((p) => p.label === '산')!.html;
      const runY = Number(/position:absolute;top:(\d+)px;left:/.exec(html)![1]);
      expect(runY + 27, page).toBeLessThan(topPad(page));
    }
  });
});

describe('캡션 — 제목이 없으면 제목 줄을 그리지 않는다', () => {
  // ⚠️ `artworkTitle()` 은 빈 제목에 '무제' 를 돌려준다. 그대로 쓰면 캡션이 '무제' 로 도배된다 —
  //    실서버 작품 372점 중 제목이 있는 건 10점(2.7%), **361점(97%)은 제목·재료·크기·연도가 전부 비어 있다**.
  //    26점짜리 포트폴리오가 26쪽 내내 '무제' 한 단어만 달고 나왔다(2026-08-31 실데이터 확인).
  //    공개 홈페이지(`HomepageView`)는 이미 `hasTitle()` 로 걸러 왔는데 PDF 만 안 걸렀다.
  const bare = (n: number): PortfolioBookData => ({
    user: { name: '김작가' },
    images: Array.from({ length: n }, (_, i) => img({ id: i + 1, url: `https://x/${i}.jpg` })),
  });
  const workPages = (d: PortfolioBookData, design: Record<string, unknown> = {}) =>
    buildPortfolioPages(d, themeById('archive'), { design })
      .filter((p) => !/표지|CV|연락처|작가노트|소개$|이야기$/.test(p.label));

  it('정보가 하나도 없는 작품에 "무제" 가 찍히지 않는다 (전 레이아웃)', () => {
    for (const worksLayout of ['hero', 'label', 'full', 'duo', 'grid', 'index'] as const) {
      const html = workPages(bare(6), { worksLayout }).map((p) => p.html).join('');
      expect(html.includes('무제'), worksLayout).toBe(false);
    }
  });

  it('제목이 있으면 그대로 나온다 (거르기가 과하지 않다)', () => {
    const html = workPages({ user: { name: '김작가' }, images: [img({ id: 1, title: '달빛 아래' })] })
      .map((p) => p.html).join('');
    expect(html).toContain('달빛 아래');
  });

  it('제목이 없어도 판매상태는 남는다', () => {
    const html = workPages({ user: { name: '김작가' }, images: [img({ id: 1, status: 'SOLD' })] })
      .map((p) => p.html).join('');
    expect(html).toContain('Sold');
    expect(html).not.toContain('무제');
  });

  it('캡션이 통째로 비면 작품이 지면을 더 쓴다 (자리를 예약하지 않는다)', () => {
    // 세로 작품이라 높이가 먼저 걸린다
    const h = (d: PortfolioBookData) => boxes(workPages(d, { worksLayout: 'hero' })[0]!.html)[0]!.h;
    const empty = h({ user: { name: '김작가' }, images: [img({ id: 1, width: 1100, height: 2000 })] });
    const titled = h({ user: { name: '김작가' }, images: [img({ id: 1, width: 1100, height: 2000, title: '달빛', medium: 'Oil', sizeText: '50×50 cm', year: '2025' })] });
    expect(empty).toBeGreaterThan(titled);
  });
});

describe('실데이터가 비었을 때의 구성', () => {
  const bare: PortfolioBookData = {
    user: { name: '김작가' }, tagline: null,   // ⚠️ 실서버 작가 81명 중 한 줄 소개를 채운 사람은 0명
    images: [1, 2].map((i) => img({ id: i, url: `https://x/${i}.jpg` })),
  };
  const workPages = (d: PortfolioBookData, design: Record<string, unknown>) =>
    buildPortfolioPages(d, themeById('archive'), { design })
      .filter((p) => !/표지|CV|연락처|작가노트|소개$|이야기$/.test(p.label));

  // ⚠️ 뮤지엄 라벨은 지면의 44% 를 캡션 칸으로 비운다. 실서버 작품 372점 중 361점(97%)은
  //    적을 게 아무것도 없어서 그 칸이 통째로 빈 흰 판이 됐다.
  it('라벨에 적을 게 없으면 뮤지엄 라벨 대신 대형 단독으로 그린다', () => {
    const empty = workPages(bare, { worksLayout: 'label' })[0]!.html;
    const filled = workPages({ ...bare, images: [img({ id: 1, title: '달빛', medium: 'Oil' })] },
      { worksLayout: 'label' })[0]!.html;
    // 라벨 블록은 짧은 잉크 룰(44×2)로 시작한다 — hero 에는 없다. (2026-09-16 강조색 3px 막대 → 잉크 2px)
    // ⚠️ 예전엔 `gap:56px`(좌우 2단)로 판정했는데, 라벨이 옆인지 아래인지는 그림 모양이 정하므로
    //    그 문자열로 볼 수 없다. 배치 방식이 아니라 **라벨이 그려졌는가**로 볼 것.
    expect(empty).not.toContain('width:44px;height:2px');
    expect(filled).toContain('width:44px;height:2px');
  });

  it('정보를 채운 작품은 그대로 뮤지엄 라벨이다 (전환이 과하지 않다)', () => {
    const html = workPages({ ...bare, images: [img({ id: 1, medium: 'Oil on canvas' })] },
      { worksLayout: 'label' })[0]!.html;
    expect(html).toContain('Oil on canvas');
    expect(html).toContain('width:44px;height:2px');
  });
});

describe('표지 구성 균형', () => {
  // ⚠️ `bandTop` 은 사진 높이를 `h*0.5` 로 못박고 글을 그 아래 붙여서, 한 줄 소개가 없으면
  //    하단 **28.7%** 가 빈 채로 남았다(위는 7.1%). 그런데 한 줄 소개를 채운 작가가 0명이라
  //    예외가 아니라 **전원**이 그 표지를 받았다. 지금은 위아래를 잡은 flex 기둥이다.
  //    ⚠️ 가운데 정렬 표지(serifCenter·nameplate·accentField)는 위아래가 같이 비는 게 **의도**다 — 건드리지 말 것.
  const noTag: PortfolioBookData = { user: { name: '김작가' }, tagline: null, images: [img({ id: 1 })] };
  it('bandTop 은 사진 높이를 못박지 않는다 (남는 높이를 사진이 가져간다)', () => {
    const html = buildPortfolioPages(noTag, themeById('archive'),
      { design: { coverLayout: 'bandTop' } })[0]!.html;
    expect(html).toMatch(/top:\d+px;bottom:\d+px;display:flex;flex-direction:column/);
    expect(html).toContain('flex:1;min-height:0');
  });
  it('bandTop 의 위아래 여백이 판형에 비례한다', () => {
    const pad = (page: 'a4-portrait' | 'wide') => {
      const html = buildPortfolioPages(noTag, themeById('archive'), { design: { coverLayout: 'bandTop', page } })[0]!.html;
      const m = /top:(\d+)px;bottom:(\d+)px;display:flex/.exec(html)!;
      const h = PAGE_DIMS[page].h;
      return { top: +m[1] / h, bottom: +m[2] / h };
    };
    const a = pad('a4-portrait'), w = pad('wide');
    expect(Math.abs(a.top - w.top)).toBeLessThan(0.01);
    expect(Math.abs(a.bottom - w.bottom)).toBeLessThan(0.01);
  });
});

// ════════════════════════════════════════════════════════════════════════
//  2026-09-13 — 실서버 작가 5명 렌더를 실측해 고친 것들
// ════════════════════════════════════════════════════════════════════════

const many: PortfolioBookData = {
  ...base,
  images: Array.from({ length: 8 }, (_, i) =>
    img({ id: i + 1, title: `작품 ${i + 1}`, medium: '캔버스에 아크릴', sizeText: '60.6 × 50 cm', year: '2025' })),
};

describe('작가의 문서에 우리 이름을 넣지 않는다', () => {
  // 이 PDF 는 작가가 갤러리에 내는 **작가의 문서**다. 거기 우리 배지가 박혀 있으면
  // 받는 쪽에는 '무료 툴로 만들었다'는 신호로 읽힌다.
  it('어느 포맷·판형에도 MADE WITH ARTLINK / artlink.cc 가 없다', () => {
    for (const t of PORTFOLIO_THEMES) {
      for (const page of ['a4-portrait', 'a4-landscape', 'wide'] as const) {
        const html = buildPortfolioPages(many, t, { design: normalizePdfDesign({ page }) })
          .map((p) => p.html).join('');
        expect(html, `${t.id}/${page}`).not.toMatch(/MADE WITH ARTLINK/i);
        expect(html, `${t.id}/${page}`).not.toMatch(/artlink\.cc/i);
      }
    }
  });
});

describe('그림 뒤에 연회색 판을 깔지 않는다', () => {
  // 그림은 자르지 않으므로 슬롯 비율과 그림 비율이 다른 만큼 판이 드러난다.
  // 실측: 표지 4점 격자는 판의 30% 만 그림이 덮었고, 전면 배치 작품 페이지는 65% 였다.
  const panelOf = (design: unknown) => {
    const th = applyDesign(themeById('archive'), normalizePdfDesign(design));
    return `background:${mixHex(th.ink, th.bg, 0.95)}`;
  };
  const count = (html: string, needle: string) => html.split(needle).length - 1;

  it('표지 15종 — 판이 남는 건 전면 틴트 표지 하나뿐', () => {
    for (const c of COVER_LAYOUTS) {
      const design = normalizePdfDesign({ coverLayout: c.key });
      const cover = buildPortfolioPages(many, themeById('archive'), { design })[0]!.html;
      // 전면 틴트는 '그림 뒤'가 아니라 지면 전체가 그 색인 디자인이라 그대로 둔다
      expect(count(cover, panelOf(design)), c.key).toBe(c.key === 'fullTint' ? 1 : 0);
    }
  });

  it('작품 배치 7종 — 어디에도 판이 없다', () => {
    for (const worksLayout of ['hero', 'label', 'full', 'feature', 'duo', 'grid', 'index'] as const) {
      const design = normalizePdfDesign({ worksLayout, coverLayout: 'serifCenter' });
      const works = buildPortfolioPages(many, themeById('archive'), { design })
        .filter((p) => p.kind === 'works').map((p) => p.html).join('');
      expect(works.length, worksLayout).toBeGreaterThan(0);
      expect(count(works, panelOf(design)), worksLayout).toBe(0);
    }
  });

  it('표지에서 비운 칸은 판으로 자리를 표시한다 (전부 비워도 격자 유지)', () => {
    const design = normalizePdfDesign({ coverLayout: 'grid2x2', coverImageIds: [0, 0, 0, 0] });
    const cover = buildPortfolioPages(many, themeById('archive'), { design })[0]!.html;
    expect(count(cover, panelOf(design))).toBe(4);
  });
});

describe('쪽번호', () => {
  it('표지엔 없고, 그다음 장부터 제 번호가 찍힌다', () => {
    const pages = buildPortfolioPages(many, themeById('archive'));
    const folio = (html: string) => html.match(/text-align:center;font-size:12\.5px;line-height:15px[^>]*>(\d+)<\/div>/)?.[1];
    expect(folio(pages[0]!.html)).toBeUndefined();          // 표지는 1쪽으로 세되 찍지 않는다
    expect(folio(pages[1]!.html)).toBe('2');
    expect(folio(pages[pages.length - 1]!.html)).toBe(String(pages.length));
  });

  it('자리표가 그대로 남지 않는다 (모든 포맷·판형·배치)', () => {
    for (const t of PORTFOLIO_THEMES) {
      for (const worksLayout of ['hero', 'full', 'grid'] as const) {
        const html = buildPortfolioPages(many, t, { design: normalizePdfDesign({ worksLayout }) })
          .map((p) => p.html).join('');
        expect(html, `${t.id}/${worksLayout}`).not.toContain('<!--FOLIO-->');
      }
    }
  });
});

describe('산문 줄바꿈 정리 (proseText)', () => {
  // 실데이터: 박기량 작가노트 246자에 단일 개행 5·빈 줄 0, 오무 약력 1246자에 단일 개행 21·빈 줄 0.
  // "빈 줄만 문단" 규칙을 그대로 넣으면 이 둘이 통째로 한 덩어리가 된다 — 글의 모양을 보고 가른다.
  it('문장마다 엔터를 친 산문은 한 문단으로 잇는다', () => {
    const src = '전통 민화의 평면적 구성과 채색 감각을 바탕으로,\n동시대인의 감정을 상징적인 존재와 풍경으로 형상화한다.\n작품 속 감정은 사라지지 않고 다른 모습으로 순환한다.';
    expect(proseText(src)).not.toContain('\n');
    expect(proseText(src)).toContain('바탕으로, 동시대인의');
  });

  it('★ 연도로 시작하는 목록은 줄을 지킨다 (경력을 줄 나눠 적는 흔한 형태)', () => {
    const src = '2024 개인전 《여름》 서울\n2023 단체전 《바다》 부산\n2022 아트페어 참가';
    expect(proseText(src)).toBe(src);
  });

  it('★ 짧은 줄이 이어지면 목록으로 본다', () => {
    const src = '홍익대학교 회화과\n동 대학원 졸업\n한국미술협회 회원';
    expect(proseText(src)).toBe(src);
  });

  it('빈 줄(문단 구분)은 지킨다', () => {
    const src = '작업은 매일의 관찰에서 시작한다. 같은 자리를 여러 번 지나며 기다린다.\n빛이 달라지는 순간을 붙잡아 화면에 옮기는 일이 나에게는 그리는 일이다.\n\n둘째 문단이다. 색을 겹쳐 올리면 그만큼의 시간이 화면에 쌓인다고 믿는다.';
    const out = proseText(src);
    expect(out.split('\n\n')).toHaveLength(2);
    expect(out.split('\n\n')[0]).not.toContain('\n');
  });

  it('★ 글자를 지우지 않는다 (줄바꿈만 공백이 된다)', () => {
    const src = '문장 하나입니다.\n둘입니다.\n셋입니다.';
    expect(proseText(src).replace(/\s/g, '')).toBe(src.replace(/\s/g, ''));
  });

  it('한 줄짜리·빈 글에는 아무 일도 하지 않는다', () => {
    expect(proseText('한 줄')).toBe('한 줄');
    expect(proseText('')).toBe('');
    expect(proseText(null)).toBe('');
  });
});

describe('이어지는 장에 몇 줄만 남기지 않는다', () => {
  // 실측(실서버 5명): CV (계속) 이 지면의 30%·30%·17%, 약력 (계속) 이 16% 였다.
  const bodyLen = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, '').length;

  it('★ 두 장으로 나뉜 글은 뒷장도 충분히 찬다 (쪽수는 그대로)', () => {
    // 앞장을 꽉 채우고 조금 넘치는 길이 — 예전 방식이면 뒷장에 몇 줄만 남는다
    const para = '작업은 매일의 관찰에서 시작한다. 같은 자리를 여러 번 지나며 빛이 달라지는 순간을 기다린다. '.repeat(60);
    const pages = buildPortfolioPages({ ...many, statement: para }, themeById('archive'))
      .filter((p) => p.kind === 'prose');
    expect(pages.length).toBeGreaterThan(1);
    const lens = pages.map((p) => bodyLen(p.html));
    const avg = lens.reduce((a, b) => a + b, 0) / lens.length;
    expect(Math.min(...lens)).toBeGreaterThan(avg * 0.45);
  });

  it('★ 경력이 넘칠 때도 마지막 CV 장이 텅 비지 않는다', () => {
    const solo = Array.from({ length: 46 }, (_, i) => ({ year: `${2026 - i}`, content: `개인전 《전시 제목 ${i}》 · 어느 갤러리, 서울` }));
    const pages = buildPortfolioPages({ ...many, career: { artFair: [], solo, group: [] } }, themeById('archive'))
      .filter((p) => p.kind === 'cv');
    expect(pages.length).toBeGreaterThan(1);
    const lens = pages.map((p) => bodyLen(p.html));
    expect(Math.min(...lens)).toBeGreaterThan((lens.reduce((a, b) => a + b, 0) / lens.length) * 0.45);
  });
});

describe('가로 판형에서 세로 작품은 캡션을 옆에 둔다', () => {
  // 캡션을 아래 두면 그림이 높이에서 먼저 걸려 지면의 22~24% 밖에 못 쓴다(골든 42~56%).
  // 크기 문자열은 세로×가로 — 세로 116.8 · 가로 90.9 = 세로 그림
  const portrait = (id: number) => img({ id, title: `작품 ${id}`, medium: '캔버스에 유채', sizeText: '116.8 × 90.9 cm', year: '2025' });
  const data: PortfolioBookData = { ...many, images: [portrait(1), portrait(2)], seriesInfo: [] };

  /** 글이 그림 옆 칸에 있다(그림 바닥선에 맞춰) */
  const SIDE = /gap:\d+px;align-items:center;justify-content:center"><div style="flex:0 0 auto;width:\d+px;height:\d+px[\s\S]*justify-content:flex-end/;

  it('가로 판형 + 세로 작품이면 캡션이 그림 옆 칸으로 간다', () => {
    const html = buildPortfolioPages(data, themeById('archive'), {
      design: normalizePdfDesign({ worksLayout: 'hero', page: 'a4-landscape' }),
    }).find((p) => p.kind === 'works')!.html;
    expect(html).toMatch(SIDE);
  });

  it('세로 판형에서는 그대로 아래에 둔다 (폭에서 걸리므로 옆에 두면 그림이 좁아진다)', () => {
    const html = buildPortfolioPages(data, themeById('archive'), {
      design: normalizePdfDesign({ worksLayout: 'hero', page: 'a4-portrait' }),
    }).find((p) => p.kind === 'works')!.html;
    expect(html).not.toMatch(SIDE);
  });
});

describe('산문 한 줄이 너무 길어지지 않는다', () => {
  // 줄이 길면 눈이 다음 줄 첫머리를 못 찾는다. 본문 폭을 그대로 쓰면 가로 판형에서 69자까지 갔다(실측).
  // ⚠️ 재는 폭과 그리는 폭이 같아야 한다 — 다르면 높이 추정이 틀려 글이 조용히 잘린다.
  const longBio = '작업은 매일의 관찰에서 시작한다. 같은 자리를 여러 번 지나며 빛이 달라지는 순간을 기다린다. '.repeat(8);

  it('작가노트·CV 의 글 상자에 폭 상한이 걸린다 (판형 무관)', () => {
    for (const page of ['a4-portrait', 'a4-landscape', 'wide'] as const) {
      const html = buildPortfolioPages({ ...many, statement: longBio, biography: longBio }, themeById('archive'),
        { design: normalizePdfDesign({ page }) }).map((p) => p.html).join('');
      const widths = [...html.matchAll(/max-width:(\d+)px/g)].map((m) => Number(m[1]));
      // 15px 글자 기준 46자 ≈ 655px. 그보다 넓은 글 상자가 있으면 줄이 길어진 것이다.
      const proseBoxes = widths.filter((w) => w > 200);
      expect(Math.max(...proseBoxes, 0), page).toBeLessThanOrEqual(800);   // 18px 작가노트 = 46자 ≈ 787px
    }
  });
});

describe('본문 정렬 — 양쪽맞춤', () => {
  const 약력 = '작업은 매일의 관찰에서 시작한다. 같은 자리를 여러 번 지나며 빛이 달라지는 순간을 기다린다. '.repeat(4);

  it('★ CV 약력도 본문 정렬을 따른다 (예전엔 text-align 이 아예 없어 설정을 무시했다)', () => {
    const html = buildPortfolioPages({ ...many, biography: 약력 }, themeById('archive'))
      .find((p) => p.kind === 'cv')!.html;
    expect(html).toMatch(/text-align:justify[^"]*"[^>]*>작업은/);
  });

  it('본문 정렬을 왼쪽으로 고르면 그대로 따른다', () => {
    const html = buildPortfolioPages({ ...many, biography: 약력 }, themeById('archive'),
      { design: normalizePdfDesign({ proseAlign: 'left' }) }).find((p) => p.kind === 'cv')!.html;
    expect(html).not.toMatch(/text-align:justify[^"]*"[^>]*>작업은/);
  });
});

describe('작품 설명 — 자르지 않는다', () => {
  // ⚠️ '요약 2줄(short)' 옵션은 없앴다(2026-09-13). 포트폴리오에서 작가가 쓴 설명을 문장 한가운데서
  //    끊고 '…' 를 붙이는 건 말이 안 된다. 지면이 모자라면 뒤 「〇〇 이야기」 장으로 잇는다.
  // ⚠️ 2026-09-16 부터 그림을 55% 까지 양보해 설명을 먼저 흡수한다 — 1,100자는 한 장에 들어간다.
  //    '잇기'를 확인하려면 **한 장을 확실히 넘는 길이**(≈3,300자)여야 한다.
  const long = '작품 속 복슬복슬한 연갈색 포메라니안은 지친 마음 결을 지켜주는 작고 사랑스러운 수호신과 같은 존재다. '.repeat(60)
    + '강아지 머리 위에 자리한 유니콘 튜브는 시리즈에서 반복해서 등장하는 쉼의 상징이다.';
  const one = img({ id: 1, title: '파란 것', medium: '캔버스에 유채', sizeText: '86.4 × 72.7 cm', year: '2026',
    description: '형태를 설명하지 않는다. 두꺼운 물감이 지나간 자리와 남겨 둔 바탕 사이에서 무엇인가가 서 있을 뿐이다.' });
  const pages = (im: PortfolioImage, design: Record<string, unknown>) =>
    buildPortfolioPages({ ...many, images: [im], seriesInfo: [] }, themeById('archive'), { design: normalizePdfDesign(design) });

  it('★ 어디에도 생략 부호를 찍지 않는다', () => {
    for (const page of ['a4-portrait', 'a4-landscape', 'wide'] as const) {
      const html = pages(img({ id: 1, title: 'Comma', medium: '순지에 채색', sizeText: '40.9 × 31.8 cm', year: '2026', description: long }),
        { worksLayout: 'hero', page, desc: 'full' }).map((p) => p.html).join('');
      expect(html, page).not.toContain('…');
    }
  });

  it('★ 지면에 못 담은 설명은 뒤 글 페이지로 이어진다 (사라지지 않는다)', () => {
    const out = pages(img({ id: 1, title: 'Comma', medium: '순지에 채색', sizeText: '40.9 × 31.8 cm', year: '2026', description: long }),
      { worksLayout: 'hero', page: 'a4-portrait', desc: 'full' });
    const all = out.map((p) => p.html).join('').replace(/<[^>]+>/g, '');
    expect(out.some((p) => /이야기$/.test(p.label))).toBe(true);
    expect(all).toContain('쉼의 상징이다');   // 마지막 문장까지 실린다
  });

  it("★ 옛 '짧게(short)' 설정은 '전체'로 올라온다 (잘린 글을 그대로 두지 않는다)", () => {
    expect(normalizePdfDesign({ desc: 'short' }).desc).toBe('full');
    expect(normalizePdfDesign({ desc: 'none' }).desc).toBe('none');
  });

  it('★ 격자 계열에는 설명을 싣지 않는다 (여러 점의 설명을 뒤로 이으면 책이 글로 뒤덮인다)', () => {
    for (const worksLayout of ['duo', 'grid', 'index', 'feature', 'full'] as const) {
      const html = buildPortfolioPages({ ...many, images: many.images.map((im) => ({ ...im, description: long })) },
        themeById('archive'), { design: normalizePdfDesign({ worksLayout, desc: 'full' }) })
        .filter((p) => p.kind === 'works').map((p) => p.html).join('');
      expect(html, worksLayout).not.toContain('수호신과 같은 존재다');
    }
  });

  it('★ 설명은 늘 왼쪽 정렬 · 본문 크기(9pt 대) — 작은 회색 글씨를 가운데로 놓지 않는다(2026-11-30)', () => {
    for (const worksCaption of ['below', 'left'] as const) for (const worksProseAlign of ['left', 'justify'] as const) {
      const html = pages(one, { worksLayout: 'hero', page: 'a4-portrait', worksCaption, worksProseAlign }).find((p) => p.kind === 'works')!.html;
      const p = html.match(/<p style="([^"]*)"[^>]*>형태를/)![1]!;
      expect(p, `${worksCaption}/${worksProseAlign}`).toContain('text-align:left');
      expect(Number(p.match(/font-size:([\d.]+)px/)![1])).toBeGreaterThanOrEqual(15);
      expect(p).toContain('color:#1A1A1A');   // 글자색(회색이 아니다)
    }
  });

  it('★ 옆 칸(좁다)에서도 양쪽맞춤을 쓰지 않는다 — 낱말 사이가 벌어진다', () => {
    const html = pages(img({ id: 1, title: 'Comma', medium: '순지에 채색', sizeText: '40.9 × 31.8 cm', year: '2026', description: long }),
      { worksLayout: 'hero', page: 'a4-landscape', desc: 'full', proseAlign: 'justify', worksProseAlign: 'justify' })
      .find((p) => p.kind === 'works')!.html;
    expect(html).toMatch(/justify-content:flex-end/);   // 옆 칸 배치인지 먼저 확인
    expect(html).not.toMatch(/text-align:justify[^"]*"[^>]*>작품 속/);
  });

  it('★★ 알아서 배치는 쓴 설명을 **하나도** 빠뜨리지 않는다 — 디자인 여섯 × 용지 셋 (예전엔 149점 중 47점만)', () => {
    // 세로·가로·정사각을 섞고 시리즈와 소개까지 — 시리즈 여는 쪽·크게+작게·격자가 설명을 떨어뜨렸다
    const shapes = [[1200, 1600], [1600, 1100], [1400, 1400], [2000, 900], [1100, 1900]] as const;
    const works = Array.from({ length: 16 }, (_, i) => img({
      id: i + 1, title: `작품 ${i + 1}`, medium: '캔버스에 유채', sizeText: '100 × 80 cm', year: '2025', width: shapes[i % 5]![0], height: shapes[i % 5]![1],
      series: i < 6 ? '산' : i < 11 ? '물' : null,
      description: i % 3 === 1 ? null : `설명${i + 1}번. ` + '물감이 마르는 동안 창밖의 빛이 천천히 옮겨 갔다. '.repeat(2 + (i % 4) * 2) + `끝${i + 1}번.`,
    }));
    const d: PortfolioBookData = { ...base, images: works, seriesInfo: [{ name: '산', note: '산을 오래 바라본 기록이다. '.repeat(4) }, { name: '물', note: '물의 시간.' }] };
    for (const direction of [null, 'gallery', 'minimal', 'editorial', 'artwork', 'dark', 'collection']) {
      for (const page of ['a4-portrait', 'a4-landscape', 'wide'] as const) {
        const ps = buildPortfolioPages(d, themeById('archive'), { design: { auto: true, direction, page, desc: 'full', coverLayout: 'bandTop' } });
        const t = plain(ps.map((p) => p.html).join(' '));
        for (const w of works) {
          if (!w.description) continue;
          expect(t, `${direction}/${page} 설명${w.id} 앞`).toContain(`설명${w.id}번.`);
          expect(t, `${direction}/${page} 설명${w.id} 끝`).toContain(`끝${w.id}번.`);
        }
        // 작품도 한 점씩 빠짐없이
        expect(ps.flatMap((p) => p.workIds ?? []).sort((a, b) => a - b), `${direction}/${page}`).toEqual(works.map((w) => w.id));
      }
    }
  });

  it('설명 싣기를 끄면 하나도 싣지 않는다', () => {
    const ps = pages(one, { auto: true, desc: 'none' });
    expect(plain(ps.map((p) => p.html).join(' '))).not.toContain('형태를 설명하지 않는다');
  });
});


// ── 이름 · 연락처 (2026-10-03, 포트폴리오 만들기 화면 개편) ──
// 예전엔 표지 이름이 늘 닉네임 우선이었고, 마지막 장에는 이메일·전화번호·인스타·홈페이지 QR 이 전부 자동으로 실렸다.
// 실서버 작가 47명 중 18명은 닉네임이 실명과 다르고 47명 전원이 전화번호를 등록해 두었는데, 무엇이 찍히는지는 저장한 뒤에야 알았다.
describe('문서에 찍는 이름 — 실명이 기본', () => {
  const d: PortfolioBookData = {
    ...base,
    user: { ...base.user, name: '홍길동', nickname: 'moonriver' },
    homepageUrl: 'https://artlink.cc/@moonriver',
  };
  const text = (design?: Record<string, unknown>) =>
    buildPortfolioPages(d, themeById('archive'), { design }).map((p) => p.html.replace(/<[^>]+>/g, ' ')).join(' ');

  it('★ 기본은 실명 — 표지·머리말·약력·연락처 어디에도 닉네임이 찍히지 않는다', () => {
    const pages = buildPortfolioPages(d, themeById('archive'));
    for (const p of pages) expect(p.html, p.label).toContain('홍길동');
    // 닉네임은 마지막 장의 홈페이지 주소(@moonriver)로만 나온다 — 이름 자리에는 없다
    const t = text().replace(/artlink\.cc\/@moonriver/g, '');
    expect(t).not.toContain('moonriver');
  });

  it('닉네임을 고르면 모든 장이 닉네임으로 바뀐다', () => {
    const pages = buildPortfolioPages(d, themeById('archive'), { design: { nameSource: 'nickname' } });
    expect(pages[0]!.html).toContain('moonriver');
    for (const p of pages) expect(p.html, p.label).not.toContain('홍길동');
  });

  it('닉네임이 없으면 닉네임을 골라도 실명이다 (빈 표지 금지)', () => {
    expect(portfolioName({ name: '홍길동', nickname: null }, 'nickname')).toBe('홍길동');
    expect(portfolioName({ name: '홍길동', nickname: '  ' }, 'nickname')).toBe('홍길동');
    expect(portfolioName({ name: '홍길동', nickname: 'moon' }, 'nickname')).toBe('moon');
    expect(portfolioName({ name: '홍길동', nickname: 'moon' })).toBe('홍길동');
    expect(portfolioName({ name: '', nickname: 'moon' }, 'real')).toBe('moon');
  });

  it('내려받는 파일 이름도 같은 규칙을 따른다', () => {
    expect(portfolioFileName(d, null)).toBe('홍길동_포트폴리오');
    expect(portfolioFileName(d, { nameSource: 'nickname' })).toBe('moonriver_포트폴리오');
  });

  it('옛 저장값(키 없음)은 실명 · 연락처 전부 켬으로 읽힌다', () => {
    const n = normalizePdfDesign({ bg: 'ivory', coverLayout: 'matted' });
    expect(n.nameSource).toBe('real');
    expect(n.contact).toEqual({ email: true, phone: true, instagram: true, web: true });
    expect(normalizePdfDesign({ contact: { phone: false } }).contact).toEqual({ email: true, phone: false, instagram: true, web: true });
    expect(normalizePdfDesign({ contact: 'x', nameSource: 'x' })).toMatchObject({ nameSource: 'real', contact: { email: true, phone: true, instagram: true, web: true } });
  });
});

describe('연락처 — 항목마다 켜고 끈다', () => {
  const d: PortfolioBookData = { ...base, homepageUrl: 'https://artlink.cc/@handle' };
  const last = (design?: Record<string, unknown>) => {
    const pages = buildPortfolioPages(d, themeById('archive'), { design });
    return pages[pages.length - 1]!;
  };

  it('기본은 전부 싣는다 (이메일·전화번호·인스타·홈페이지 + QR)', () => {
    const p = last();
    expect(p.contact).toBe(true);
    expect(p.html).toContain('a@b.com');
    expect(p.html).toContain('010-0000-0000');
    expect(p.html).toContain('@handle');
    expect(p.html).toContain('artlink.cc/@handle');
    expect(p.html).toContain('<svg');   // QR
  });

  it('★ 끈 항목은 찍히지 않는다 — 전화번호만 끄면 전화번호만 빠진다', () => {
    const p = last({ contact: { phone: false } });
    expect(p.html).not.toContain('010-0000-0000');
    expect(p.html).toContain('a@b.com');
    expect(p.html).toContain('artlink.cc/@handle');
  });

  it('★ QR 은 늘 밝은 바탕에 어두운 점 — 어두운 지면에서 뒤집힌 QR 은 못 읽는 앱이 있다', () => {
    const qrOf = (design: object) => {
      const html = last(design as Record<string, unknown>).html;
      const fill = /<path d="[^"]+" fill="(#[0-9a-fA-F]{6})"\/><\/svg>/.exec(html)![1]!;
      const box = /background:(#[0-9a-fA-F]{6})">\s*<svg/.exec(html)?.[1] ?? null;
      return { fill, box };
    };
    const lum = (h: string) => parseInt(h.slice(1, 3), 16) + parseInt(h.slice(3, 5), 16) + parseInt(h.slice(5, 7), 16);
    const light = qrOf({ bg: 'white', ink: 'black' });
    expect(light.box).toBeNull();
    expect(lum(light.fill)).toBeLessThan(200);
    const dark = qrOf({ bg: 'ink', ink: 'white' });
    expect(dark.box, '어두운 지면에는 밝은 칸을 깐다').not.toBeNull();
    expect(lum(dark.box!)).toBeGreaterThan(600);
    expect(lum(dark.fill)).toBeLessThan(200);
  });

  it('홈페이지 주소를 끄면 QR 도 함께 빠진다 (같은 것을 가리킨다)', () => {
    const p = last({ contact: { web: false } });
    expect(p.html).not.toContain('artlink.cc/@handle');
    expect(p.html).not.toContain('<svg');
    expect(p.html).toContain('a@b.com');
  });

  it('★ 전부 끄면 연락처를 싣지 않는다 (이름만 뜬 빈 장 금지) — 프로필 사진만으로 장을 만들지 않는다', () => {
    const off = { contact: { email: false, phone: false, instagram: false, web: false } };
    for (const data of [d, { ...d, user: { ...d.user, avatar: '/uploads/me.jpg' } }, { ...d, biography: null, career: null }]) {
      const pages = buildPortfolioPages(data, themeById('archive'), { design: off });
      expect(pages.some((p) => p.kind === 'contact' || p.contact)).toBe(false);
      expect(pages.map((p) => p.html).join('')).not.toContain('a@b.com');
      expect(hasContactPage(data, normalizePdfDesign(off))).toBe(false);
    }
  });

  it('★ 이메일·인스타그램·홈페이지는 눌리는 링크가 될 자리를 갖는다 — 미리보기에는 href 를 달지 않는다(쪽은 버튼 안이다)', () => {
    const p = last();
    for (const href of ['mailto:a@b.com', 'https://instagram.com/handle', 'https://artlink.cc/@handle']) expect(p.html, href).toContain(`data-href="${href}"`);
    expect(p.html).not.toMatch(/<a [^>]*\shref=/);
    expect(p.html).not.toContain('data-href="tel:');   // 전화번호는 글자로만
  });

  it('인스타 주소를 어떻게 적었든 링크는 하나 — 아이디만 적은 사람도', () => {
    const href = (instagramUrl: string) => contactRows({ user: { name: '가', instagramUrl } }).find((r) => r.key === 'instagram')?.href;
    expect(href('https://instagram.com/handle')).toBe('https://instagram.com/handle');
    expect(href('@handle')).toBe('https://instagram.com/handle');
    expect(href('instagram.com/handle')).toBe('https://instagram.com/handle');
    expect(href('없음 (준비 중)')).toBeUndefined();
  });

  it('contactRows — 값이 있는 것만, 지면에 놓이는 순서대로 (화면의 체크 목록과 같은 출처)', () => {
    expect(contactRows(d).map((r) => r.key)).toEqual(['email', 'phone', 'instagram', 'web']);
    expect(contactRows({ user: { name: '가', email: 'a@b.com' }, homepageUrl: null }).map((r) => r.key)).toEqual(['email']);
    expect(contactRows(d).find((r) => r.key === 'web')!.value).toBe('artlink.cc/@handle');
    expect(contactRows(d).find((r) => r.key === 'instagram')!.value).toBe('@handle');
  });
});

// ── 미리보기 사진 (2026-10-03) ──
// 제작 화면이 탭을 열 때마다 원본을 전부 받고 있었다(실측: 실제 작가 8점 5.7MB · 30점 23.5MB).
// 미리보기는 작품 격자와 같은 800px 썸네일을 쓴다 — 다만 **배치는 PDF 와 한 글자도 달라선 안 된다**(미리보기 = 결과물이라는 약속).
describe('미리보기는 썸네일로 그린다 — 배치는 PDF 와 같다', () => {
  const srcOnly = (h: string) => h.replace(/ data-full="[^"]*"/g, '').replace(/ srcset="[^"]*" sizes="[^"]*"/g, '').replace(/ crossorigin="anonymous"/g, '')
    .replace(/ loading="lazy" decoding="async"/g, '').replace(/src="[^"]*"/g, 'src=""');
  const designs: Record<string, unknown>[] = [{}, { auto: false, worksLayout: 'grid' }, { auto: false, worksLayout: 'label', desc: 'full' }, { coverLayout: 'grid2x2', page: 'a4-landscape' }];

  it('★ 사진 주소를 빼면 미리보기·화면·PDF 의 HTML 이 같다', () => {
    for (const design of designs) {
      const display = buildPortfolioPages(base, themeById('archive'), { design });
      const preview = buildPortfolioPages(base, themeById('archive'), { design, preview: true });
      const pdf = buildPortfolioPages(base, themeById('archive'), { design, forPdf: true });
      expect(preview.length, JSON.stringify(design)).toBe(display.length);
      preview.forEach((p, i) => {
        expect(srcOnly(p.html), `${JSON.stringify(design)} ${p.label}`).toBe(srcOnly(display[i]!.html));
        expect(srcOnly(p.html), `${JSON.stringify(design)} ${p.label} (pdf)`).toBe(srcOnly(pdf[i]!.html));
      });
    }
  });

  it('미리보기의 사진은 t800 썸네일 + 원본 주소(data-full, 썸네일이 없을 때 되돌릴 곳)', () => {
    const html = buildPortfolioPages(base, themeById('archive'), { preview: true }).map((p) => p.html).join('');
    expect(html).toContain('src="https://x/t800/1.jpg"');
    expect(html).toContain('data-full="https://x/1.jpg"');
    expect(html).not.toMatch(/src="https:\/\/x\/\d+\.jpg"/);   // 원본을 직접 싣는 img 가 없다
  });

  it('★★ 썸네일도 **원본과 같은 크기**로 놓인다 — srcset·sizes 로 원본 폭을 알려 준다(예전: 800px 에서 멈춰 작품이 PDF 보다 작았다)', () => {
    const d: PortfolioBookData = { ...base, images: [img({ id: 1, width: 1600, height: 2000 }), img({ id: 2, width: 600, height: 500 }), img({ id: 3 })] };
    const html = buildPortfolioPages(d, themeById('archive'), { preview: true }).map((p) => p.html).join('');
    // 긴 변 800 으로 줄인 썸네일의 폭 = 640, 놓일 폭 = 원본 1600
    expect(html).toContain('src="https://x/t800/1.jpg" data-full="https://x/1.jpg" srcset="https://x/t800/1.jpg 640w" sizes="1600px"');
    // 작은 원본은 키우지 않는다(썸네일도 600)
    expect(html).toContain('srcset="https://x/t800/2.jpg 600w" sizes="600px"');
    // 크기를 모르는 사진은 넉넉히
    expect(html).toContain('srcset="https://x/t800/3.jpg 800w" sizes="2000px"');
    // 화면(크게 보기)·PDF 에는 없다
    expect(buildPortfolioPages(d, themeById('archive')).map((p) => p.html).join('')).not.toContain('srcset');
    expect(buildPortfolioPages(d, themeById('archive'), { forPdf: true }).map((p) => p.html).join('')).not.toContain('srcset');
  });

  it('화면(크게 보기)·PDF 는 원본을 쓴다 — 썸네일을 늘리면 뭉개진다', () => {
    const html = buildPortfolioPages(base, themeById('archive')).map((p) => p.html).join('');
    expect(html).toContain('src="https://x/1.jpg"');
    expect(html).not.toContain('/t800/');
  });

  it('data: 주소(목업의 자리표시 그림)는 건드리지 않는다', () => {
    const gray = "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%3E%3C/svg%3E";
    const html = buildPortfolioPages({ ...base, images: [img({ id: 1, url: gray })] }, themeById('archive'), { preview: true }).map((p) => p.html).join('');
    expect(html).not.toContain('t800');
    expect(html).not.toContain('data-full');
  });
});

/**
 * 한 탭의 옵션은 그 쪽만 바꾼다 — [약력] 탭 신설 (2026-10-03 사용자 결정).
 * 예전엔 '글 정렬' 하나가 작가노트·시리즈 소개·약력을, '프로필 사진' 하나가 작가노트·마지막 장을 함께 바꿨다. 약력 쪽에는 고를 것이 없었다.
 */
describe('약력 탭 · 쪽마다 따로', () => {
  const withAvatar: PortfolioBookData = {
    ...base,
    user: { ...base.user, avatar: '/uploads/me.jpg' },
    career: {
      education: [{ year: '2015', content: '한국예술종합학교 졸업' }],
      solo: [{ year: '2025', content: '개인전 〈산〉' }],
      group: [{ year: '2024', content: '단체전 〈물〉' }],
      artFair: [{ year: '2023', content: '화랑미술제' }],
      award: [{ year: '2022', content: '신진작가상' }],
    },
  };
  const build = (design: Record<string, unknown>, d: PortfolioBookData = withAvatar) => buildPortfolioPages(d, themeById('archive'), { design });
  const cvHtml = (design: Record<string, unknown>, d?: PortfolioBookData) => build(design, d).filter((p) => p.kind === 'cv').map((p) => p.html).join('');

  it('싣는 항목 — 끈 항목만 빠지고 나머지는 그대로', () => {
    const all = cvHtml({});
    for (const t of ['한국예술종합학교 졸업', '개인전 〈산〉', '단체전 〈물〉', '화랑미술제', '신진작가상', '약력 본문']) expect(all, t).toContain(t);
    const noAward = cvHtml({ cvShow: { award: false } });
    expect(noAward).not.toContain('신진작가상');
    expect(noAward).not.toContain('수상 및 선정');
    expect(noAward).toContain('화랑미술제');
    const noBio = cvHtml({ cvShow: { bio: false } });
    expect(noBio).not.toContain('약력 본문');
    expect(noBio).toContain('개인전 〈산〉');
  });

  it('작가노트를 끄면 작가노트 쪽이 없다 · 약력을 다 끄면 약력 쪽이 없다(머리말만 남은 빈 쪽을 만들지 않는다)', () => {
    expect(build({}).some((p) => p.part === 'statement')).toBe(true);
    expect(build({ cvShow: { statement: false } }).some((p) => p.part === 'statement' || p.label === '작가노트')).toBe(false);
    const none = build({ cvShow: { bio: false, education: false, solo: false, group: false, artFair: false, award: false } });
    expect(none.some((p) => p.kind === 'cv')).toBe(false);
    expect(none[none.length - 1]!.kind).toBe('contact');
  });

  it('약력 자리 — 작품 뒤(기본) | 작품 앞(작가노트 다음). 작품 목록의 쪽번호는 옮긴 뒤의 번호다', () => {
    const many: PortfolioBookData = { ...withAvatar, seriesInfo: [], images: Array.from({ length: 7 }, (_, i) => img({ id: i + 1, title: `작품 ${i + 1}` })) };
    const after = build({ worksIndex: true }, many);
    const firstWorks = (ps: typeof after) => ps.findIndex((p) => p.kind === 'works');
    expect(after.findIndex((p) => p.kind === 'cv')).toBeGreaterThan(firstWorks(after));
    const before = build({ worksIndex: true, cvPosition: 'before' }, many);
    const cvAt = before.findIndex((p) => p.kind === 'cv');
    expect(cvAt).toBeLessThan(firstWorks(before));
    expect(before[cvAt - 1]!.part).toBe('statement');      // 작가노트 바로 다음
    // 작품 목록이 가리키는 쪽 = 그 작품이 실제로 실린 쪽(1부터)
    const idx = before.find((p) => p.kind === 'index')!;
    const realPage = before.findIndex((p) => (p.workIds ?? []).includes(1)) + 1;
    expect(idx.html).toContain(`>${realPage}쪽<`);
    expect(idx.html).not.toContain(`>${realPage - 1}쪽<`);   // 약력 쪽을 앞에 넣기 전의 번호가 아니다
  });

  it('경력 단 수 — 자동은 용지를 따르고, 한 단·두 단은 고른 대로', () => {
    // 두 단이면 갈래 이름이 줄의 머리(왼쪽 이름 · 오른쪽 영문)로, 한 단이면 왼쪽 이름 칸으로 온다
    const two = (html: string) => /justify-content:space-between;align-items:baseline;gap:12px[^>]*><span[^>]*>개인전<\/span>/.test(html);
    expect(two(cvHtml({ page: 'a4-portrait' }))).toBe(false);
    expect(two(cvHtml({ page: 'a4-landscape' }))).toBe(true);
    expect(two(cvHtml({ page: 'a4-portrait', cvColumns: 'two' }))).toBe(true);
    expect(two(cvHtml({ page: 'a4-landscape', cvColumns: 'one' }))).toBe(false);
  });

  it('영문 머리말을 끄면 EDUCATION 같은 영문이 빠지고 한글 이름은 남는다', () => {
    expect(cvHtml({})).toContain('SOLO EXHIBITIONS');
    const off = cvHtml({ cvEnglish: false });
    expect(off).not.toContain('SOLO EXHIBITIONS');
    expect(off).not.toContain('EDUCATION');
    expect(off).toContain('개인전');
  });

  it('★ 글 정렬은 쪽마다 따로 — 작가노트·약력은 [약력] 탭, 시리즈 소개는 [작품] 탭', () => {
    const ps = build({ proseAlign: 'right', worksProseAlign: 'left' });
    const statement = ps.find((p) => p.part === 'statement')!.html;
    const series = ps.find((p) => p.label === '산 소개')!.html;
    const cv = ps.find((p) => p.kind === 'cv')!.html;
    expect(statement).toContain('text-align:right');
    expect(cv).toContain('text-align:right');
    expect(series).not.toContain('text-align:right');
    // 반대로도
    const ps2 = build({ proseAlign: 'left', worksProseAlign: 'right' });
    expect(ps2.find((p) => p.label === '산 소개')!.html).toContain('text-align:right');
    expect(ps2.find((p) => p.part === 'statement')!.html).not.toContain('text-align:right');
  });

  it('★ 프로필 사진은 책에 한 번만 — 작가노트가 먼저, 작가노트에 없으면 연락처(둘 다 켜 두어도)', () => {
    const photos = (ps: PortfolioPage[]) => ps.map((p) => (p.html.includes('/uploads/me.jpg') ? (p.part ?? (p.contact ? 'contact' : p.kind)) : null)).filter(Boolean);
    expect(photos(build({}))).toEqual(['statement']);
    expect(photos(build({ artistPhoto: true, contactPhoto: true }))).toEqual(['statement']);
    expect(photos(build({ artistPhoto: false, contactPhoto: true }))).toEqual(['contact']);
    expect(photos(build({ artistPhoto: true, contactPhoto: false }))).toEqual(['statement']);
    expect(photos(build({ artistPhoto: false, contactPhoto: false }))).toEqual([]);
    // 작가노트가 없거나 싣지 않으면 연락처로
    expect(photos(build({}, { ...withAvatar, statement: '' }))).toEqual(['contact']);
    expect(photos(build({ cvShow: { statement: false } }))).toEqual(['contact']);
    // 화면이 묻는 것과 같은 판정
    expect(photoPlacement(withAvatar, normalizePdfDesign({}))).toEqual({ statement: true, contact: false });
    expect(photoPlacement(withAvatar, normalizePdfDesign({ artistPhoto: false, contactPhoto: true }))).toEqual({ statement: false, contact: true });
    expect(photoPlacement(base, normalizePdfDesign({}))).toEqual({ statement: false, contact: false });
  });

  it('★ 프로필 사진을 자르지 않는다 — 로고를 올린 작가는 글자가 잘렸다(3:4 로 채우던 것)', () => {
    const onContact = { artistPhoto: false, contactPhoto: true };
    const books: [Record<string, unknown>, PortfolioBookData][] = [
      [{}, withAvatar], [onContact, withAvatar], [onContact, { ...withAvatar, biography: null, career: null }],   // 작가노트 · 약력 아래 · 연락처 쪽
    ];
    for (const [design, d] of books) {
      const html = build(design, d).map((p) => p.html).join('');
      const tag = html.match(/<img[^>]*\/uploads\/me\.jpg[^>]*>/)![0];
      expect(tag).toContain('object-fit:contain');
      expect(tag).not.toMatch(/object-fit:cover/);
      expect(html).not.toContain('background-image');
    }
  });

  it('옛 저장값은 하나였던 값을 둘 다 물려받는다 — 모양이 바뀌지 않게', () => {
    const d = normalizePdfDesign({ proseAlign: 'left', artistPhoto: false });
    expect(d.worksProseAlign).toBe('left');
    expect(d.contactPhoto).toBe(false);
    // 새 값이 있으면 그것
    expect(normalizePdfDesign({ proseAlign: 'left', worksProseAlign: 'right' }).worksProseAlign).toBe('right');
    expect(normalizePdfDesign({ artistPhoto: false, contactPhoto: true }).contactPhoto).toBe(true);
    // 깨진 값은 기본
    const bad = normalizePdfDesign({ cvPosition: 'middle', cvColumns: 3, cvShow: 'x' });
    expect(bad.cvPosition).toBe('after');
    expect(bad.cvColumns).toBe('auto');
    expect(Object.values(bad.cvShow).every(Boolean)).toBe(true);
  });

  it('기본값의 쪽 구성·순서', () => {
    expect(labels(base)).toEqual(['표지', '작가노트', '산 소개', '산', '작품', 'CV']);
  });
});


/** 2026-11-30 — 디자인과 한 벌인 표지 다섯(고르는 15종과 따로) · 표지 사진을 자동으로 고르는 법 */
describe('디자인의 표지', () => {
  const shapes = [[1200, 1600], [1600, 1100], [1400, 1400], [2400, 1000], [900, 2000]] as const;
  const d: PortfolioBookData = {
    ...base,
    images: Array.from({ length: 6 }, (_, i) => img({ id: i + 1, title: `작품 ${i + 1}`, year: String(2019 + i), width: shapes[i % 5]![0], height: shapes[i % 5]![1] })),
  };
  const cover = (key: string, data = d, extra: Record<string, unknown> = {}) => buildCover(data, { design: { coverLayout: key, ...extra } }).html;

  it('고르는 15종은 그대로 — 디자인의 표지 다섯은 따로 센다', () => {
    expect(COVER_LAYOUTS).toHaveLength(15);
    expect(DESIGN_COVERS.map((c) => c.direction)).toEqual(['minimal', 'editorial', 'artwork', 'dark', 'collection']);
    expect(COVER_LAYOUTS.some((c) => DESIGN_COVERS.some((x) => x.key === c.key))).toBe(false);
    for (const c of DESIGN_COVERS) expect(normalizePdfDesign({ coverLayout: c.key }).coverLayout).toBe(c.key);   // 저장값이 살아남는다
    expect([coverSlots('collage'), coverSlots('quiet'), coverSlots('serifCenter')]).toEqual([4, 1, 0]);
  });

  it('★ 어느 모양의 작품이 와도 자르지 않고, 그림이 지면 안이며, 비율 그대로다 — 용지 셋', () => {
    for (const { key } of DESIGN_COVERS) for (const page of ['a4-portrait', 'a4-landscape', 'wide'] as const) for (let first = 0; first < 5; first++) {
      const data = { ...d, images: [...d.images.slice(first), ...d.images.slice(0, first)] };
      const html = cover(key, data, { page });
      const { w, h } = PAGE_DIMS[page];
      expect(html, key).toContain('김작가');
      expect(html, key).not.toMatch(/object-fit\s*:\s*(cover|fill)/);
      const bs = [...html.matchAll(/<div style="width:(\d+)px;height:(\d+)px;display:flex;align-items:center;justify-content:center"><img src="([^"]+)"/g)];
      expect(bs.length, `${key}/${page}`).toBe(key === 'collage' ? 4 : 1);
      for (const m of bs) {
        const bw = Number(m[1]), bh = Number(m[2]);
        expect(bw, `${key}/${page}/${first} 폭`).toBeLessThanOrEqual(w);
        expect(bh, `${key}/${page}/${first} 높이`).toBeLessThanOrEqual(h);
        const a = data.images.find((x) => x.url === m[3])!;
        expect(bw / bh / (a.width! / a.height!), `${key}/${page}/${first} 비율`).toBeGreaterThan(0.97);
        expect(bw / bh / (a.width! / a.height!), `${key}/${page}/${first} 비율`).toBeLessThan(1.03);
      }
    }
  });

  it('작품이 모자라면 다른 표지로 — 빈 격자·빈 표지가 되지 않는다', () => {
    const two = { ...d, images: d.images.slice(0, 2) };
    expect(cover('collage', two)).toContain('<img');
    const none = { ...d, images: [] };
    for (const { key } of DESIGN_COVERS) expect(cover(key, none), key).not.toContain('<img');
  });

  it('표지 글(머리말·연도)을 끄면 디자인의 표지에도 남지 않는다', () => {
    const noYear = { ...d, year: '2031', images: d.images.map((w) => ({ ...w, year: null })) };
    for (const { key } of DESIGN_COVERS) {
      const html = cover(key, noYear, { coverEyebrow: false, coverYear: false });
      expect(html, key).not.toContain('ARTWORK PORTFOLIO');
      expect(html, key).not.toContain('2031');
    }
  });

  it('★ 기본 표지(사진 위·이름 아래) — 그림과 이름의 왼쪽 끝이 같다(세로 작품에서 어긋나던 것)', () => {
    const html = cover('bandTop', { ...d, images: [d.images[0]!] });
    expect(html).toMatch(/top:\d+px;bottom:\d+px;display:flex;flex-direction:column/);
    expect(html).not.toMatch(/justify-content:center[^"]*"><img/);
  });
});

describe('표지 사진 — 자동으로 고르는 법', () => {
  const works = [1, 2, 3, 4, 5, 6].map((id) => img({ id, title: `작품 ${id}` }));
  const ids = (l: PortfolioImage[]) => l.map((w) => w.id);

  it('홈페이지 대표작이 먼저, 없으면 첫 작품', () => {
    expect(ids(coverOrder(works, 4, []))[0]).toBe(4);
    expect(ids(coverOrder(works, null, []))[0]).toBe(1);
    expect(ids(coverOrder(works, 99, []))[0]).toBe(1);   // 지운 작품
    expect(coverOrder([], 1, [])).toEqual([]);
  });

  it('★ 바로 다음 쪽에 또 나올 그림이면 다른 작품 — 75권 중 52권은 표지를 넘기면 같은 그림이었다', () => {
    expect(ids(coverOrder(works, null, [1]))[0]).toBe(2);
    expect(ids(coverOrder(works, 4, [4, 5]))[0]).toBe(1);
    expect(ids(coverOrder(works, 4, [1]))[0]).toBe(4);       // 대표작이 2쪽에 없으면 그대로
    expect(ids(coverOrder([works[0]!], null, [1]))[0]).toBe(1);   // 한 점뿐이면 어쩔 수 없다
    expect(ids(autoCoverWorks({ images: works, heroImageId: null }, 4, [1])).slice(0, 4)).toEqual([2, 3, 4, 5]);
    expect(ids(autoCoverWorks({ images: works, heroImageId: null }, 4, [1, 2, 3])).slice(0, 4)).toEqual([1, 2, 3, 4]);   // 남는 게 모자라면 그대로
  });

  it('★ 실제 책 — 작가노트가 없어 2쪽이 작품이어도 표지와 2쪽의 그림이 다르다 · 직접 고른 사진은 그대로', () => {
    const d: PortfolioBookData = { ...base, statement: null, seriesInfo: [], images: works };
    const pages = buildPortfolioPages(d, themeById('archive'), { design: { coverLayout: 'bandTop' } });
    const second = pages[1]!.workIds!;
    expect(second).toEqual([1]);
    expect(pages[0]!.html).not.toContain('https://x/1.jpg');
    expect(pages[0]!.html).toContain('https://x/2.jpg');
    const mine = buildPortfolioPages(d, themeById('archive'), { design: { coverLayout: 'bandTop', coverImageIds: [1] } });
    expect(mine[0]!.html).toContain('https://x/1.jpg');
    // [표지] 탭이 그리는 표지(한 쪽만)와 책의 표지가 같다
    expect(buildCover(d, { design: { coverLayout: 'bandTop' }, next: second }).html).toBe(pages[0]!.html);
  });

  it('작가노트가 있으면(2쪽이 글이면) 첫 작품이 표지에 온다', () => {
    const pages = buildPortfolioPages({ ...base, seriesInfo: [], images: works }, themeById('archive'), { design: { coverLayout: 'bandTop' } });
    expect(pages[0]!.html).toContain('https://x/1.jpg');
  });
});

describe('작품 목록 — 실린 순서대로, 적을 것이 있는 책에만', () => {
  const full = (id: number, extra: Partial<PortfolioImage> = {}) => img({ id, title: `작품 ${id}`, medium: '캔버스에 유채', sizeText: '100 × 80 cm', year: '2025', ...extra });

  it('★ 작품 정보가 절반은 되어야 만든다 — 번호와 쪽만 늘어선 표를 만들지 않는다(정보가 하나도 없는 23권에도 만들어졌다)', () => {
    const bare = (n: number) => Array.from({ length: n }, (_, i) => img({ id: 100 + i }));
    expect(worksIndexReady([...Array.from({ length: 3 }, (_, i) => full(i + 1)), ...bare(3)])).toBe(true);
    expect(worksIndexReady([...Array.from({ length: 2 }, (_, i) => full(i + 1)), ...bare(4)])).toBe(false);
    expect(worksIndexReady(Array.from({ length: 5 }, (_, i) => full(i + 1)))).toBe(false);   // 6점부터
    const pages = (images: PortfolioImage[]) => buildPortfolioPages({ ...base, seriesInfo: [], images }, themeById('archive'));
    expect(pages(bare(8)).some((p) => p.kind === 'index')).toBe(false);
    expect(pages(Array.from({ length: 8 }, (_, i) => full(i + 1))).some((p) => p.kind === 'index')).toBe(true);
    expect(buildPortfolioPages({ ...base, seriesInfo: [], images: Array.from({ length: 8 }, (_, i) => full(i + 1)) }, themeById('archive'), { design: { worksIndex: false } }).some((p) => p.kind === 'index')).toBe(false);
  });

  it('★★ 번호 = 실린 순서 · 쪽번호 = 실제 쪽 — 시리즈로 묶어 싣는데 홈페이지 순서로 번호를 매기던 것(43권 중 10권)', () => {
    // 홈페이지 순서는 산·물·산·물… 이지만 책은 시리즈로 묶어 싣는다
    const images = Array.from({ length: 10 }, (_, i) => full(i + 1, { series: i % 2 ? '물' : '산' }));
    const pages = buildPortfolioPages({ ...base, images, seriesInfo: [{ name: '물', note: '물의 시간' }, { name: '산', note: '산의 기록' }] }, themeById('archive'));
    const order = pages.flatMap((p) => p.workIds ?? []);
    expect(order).toEqual([1, 3, 5, 7, 9, 2, 4, 6, 8, 10]);
    const idx = pages.filter((p) => p.kind === 'index').map((p) => p.html).join('');
    const rows = [...idx.matchAll(/flex:0 0 28px;[^>]*>(\d+)<\/div>[\s\S]*?작품 (\d+)[\s\S]*?white-space:nowrap">(\d+)쪽</g)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])] as const);
    expect(rows.map((r) => r[0])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(rows.map((r) => r[1])).toEqual(order);
    for (const [, id, pg] of rows) expect(pages[pg - 1]!.workIds, `작품 ${id}`).toContain(id);
  });

  it('재료·크기까지 적는다 — 제목·쪽번호뿐이던 것', () => {
    const pages = buildPortfolioPages({ ...base, seriesInfo: [], images: Array.from({ length: 8 }, (_, i) => full(i + 1)) }, themeById('archive'));
    const t = plain(pages.find((p) => p.kind === 'index')!.html);
    expect(t).toContain('캔버스에 유채');
    expect(t).toContain('100 × 80 cm');
  });

  it('작품이 많으면(40점) 여러 쪽 — 한 점도 빠지지 않는다', () => {
    const images = Array.from({ length: 40 }, (_, i) => full(i + 1));
    for (const page of ['a4-portrait', 'a4-landscape', 'wide'] as const) {
      const idx = buildPortfolioPages({ ...base, seriesInfo: [], images }, themeById('archive'), { design: { page, auto: true } }).filter((p) => p.kind === 'index');
      const n = [...idx.map((p) => p.html).join('').matchAll(/flex:0 0 28px;[^>]*>(\d+)<\/div>/g)].map((m) => Number(m[1]));
      expect(n, page).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    }
  });
});
