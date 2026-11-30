/**
 * PDF 의 눌리는 자리 — 이메일 · 인스타그램 · 홈페이지 (2026-11-30)
 *
 * 쪽 HTML 은 `<a data-href>` 로만 적는다(미리보기는 버튼 안이라 진짜 링크가 들어가면 안 되고, 누르면 메일 창이 열린다).
 * 내려받는 PDF 는 쪽이 그림 한 장이라 **자리를 재서** 링크 칸을 얹고, 인쇄 문서는 속성을 바꿔 진짜 링크로 만든다.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pageLinks } from '../lib/portfolioExport';
import { buildPrintDocument } from '../lib/portfolioPrint';
import { PAGE_DIMS, applyDesign, buildPortfolioPages, normalizePdfDesign, themeById, waitPageFonts, type PortfolioBookData } from '../lib/portfolioFormats';

const book: PortfolioBookData = {
  user: { name: '김작가', email: 'a@b.com', phone: '010-0000-0000', instagramUrl: 'https://instagram.com/handle' },
  homepageUrl: 'https://artlink.cc/@handle', biography: '약력', images: [],
};
const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

describe('내려받는 PDF — 자리를 재서 링크를 얹는다', () => {
  const hostOf = (html: string, rects: Record<string, DOMRect[]>) => {
    const host = document.createElement('div');
    host.innerHTML = html;
    host.getBoundingClientRect = () => rect(-99999, 0, 1000, 1414);
    host.querySelectorAll('[data-href]').forEach((el) => { el.getClientRects = () => (rects[el.getAttribute('data-href')!] ?? []) as unknown as DOMRectList; });
    return host;
  };
  const theme = { page: PAGE_DIMS['a4-portrait'] };

  it('★ 쪽의 px 자리를 mm 로 — 화면 밖에 그린 상자를 기준으로', () => {
    const host = hostOf('<a data-href="mailto:a@b.com">a@b.com</a>', { 'mailto:a@b.com': [rect(-99999 + 400, 1200, 200, 32)] });
    const [l] = pageLinks(host, theme);
    expect(l!.url).toBe('mailto:a@b.com');
    expect(l!.x).toBeCloseTo(84, 5);          // 400px × 0.21mm
    expect(l!.y).toBeCloseTo(252, 5);
    expect(l!.w).toBeCloseTo(42, 5);
    expect(l!.h).toBeCloseTo(6.72, 5);
  });

  it('두 줄로 꺾인 주소는 줄마다 하나 · 크기 0 인 조각은 버린다', () => {
    const host = hostOf('<a data-href="https://artlink.cc/@x">…</a>', { 'https://artlink.cc/@x': [rect(-99999 + 10, 10, 100, 20), rect(-99999 + 10, 30, 40, 20), rect(-99999, 0, 0, 20)] });
    expect(pageLinks(host, theme)).toHaveLength(2);
  });

  it('⚠️ http·https·mailto 만 — 이상한 주소는 링크가 되지 않는다', () => {
    const host = hostOf('<a data-href="javascript:alert(1)">x</a><a data-href="file:///etc">y</a><a data-href="">z</a>', {
      'javascript:alert(1)': [rect(-99999, 0, 10, 10)], 'file:///etc': [rect(-99999, 0, 10, 10)], '': [rect(-99999, 0, 10, 10)],
    });
    expect(pageLinks(host, theme)).toEqual([]);
  });

  it('책의 연락처 — 눌리는 자리가 이메일·인스타그램·홈페이지 글자와 QR(홈페이지) 넷', () => {
    const html = buildPortfolioPages(book, themeById('archive')).map((p) => p.html).join('');
    const urls = [...html.matchAll(/data-href="([^"]+)"/g)].map((m) => m[1]);
    expect(urls).toEqual(['mailto:a@b.com', 'https://instagram.com/handle', 'https://artlink.cc/@handle', 'https://artlink.cc/@handle']);
  });
});

describe('인쇄 문서 — 진짜 링크', () => {
  it('★ data-href 가 href 로 바뀐다 · 쪽마다 판형 상자 하나', () => {
    const design = normalizePdfDesign(null);
    const pages = buildPortfolioPages(book, themeById('archive'), { forPdf: true, design });
    const doc = buildPrintDocument(pages, applyDesign(themeById('archive'), design), '김작가_포트폴리오');
    expect(doc).toContain('<a href="mailto:a@b.com"');
    expect(doc).toContain('<a href="https://artlink.cc/@handle"');
    expect(doc).not.toContain('data-href');
    expect(doc.match(/class="pg"/g)).toHaveLength(pages.length);
  });
});

describe('연락처 칸 — 폭을 글자에 맡기지 않는다 (사파리에서 이메일이 두 줄로 꺾였다, 2026-11-30)', () => {
  const tail = (d: PortfolioBookData, design: object = {}) => {
    const html = buildPortfolioPages(d, themeById('archive'), { design: normalizePdfDesign(design) }).find((p) => p.contact)!.html;
    return html.slice(html.lastIndexOf('연락처'));
  };
  it('★ 값 칸이 남는 폭을 전부 갖는다 — space-between 으로 벌려 놓지 않는다', () => {
    const t = tail(book);
    expect(t).not.toContain('space-between');
    expect(t).toContain('flex:1 1 0;min-width:0;font-size:16px;line-height:32px');          // 줄들의 상자
    expect((t.match(/<span style="flex:1 1 0;min-width:0/g) ?? []).length).toBe(4);          // 이메일·전화·인스타·홈페이지
    expect(t).toContain('<div style="flex:0 0 112px">');                                       // QR 은 정해진 폭
  });
  it('★ 긴 주소가 두 줄이 되면 그만큼 자리를 더 비운다 — 한 줄로 잡아 두면 약력과 겹친다', () => {
    const many = { ...book, biography: Array.from({ length: 60 }, (_, i) => `${2024 - (i % 20)} 개인전 《제목 ${i}》, 서울`).join('\n') };
    const top = (d: PortfolioBookData) => {
      // 글(약력)이 실린 높이가 줄어드는지로 본다 — 자리를 더 비우면 마지막 쪽의 약력이 앞쪽으로 밀린다
      const pages = buildPortfolioPages(d, themeById('archive'), { design: normalizePdfDesign({}) });
      return pages.filter((p) => p.kind === 'cv').length + pages.filter((p) => p.kind === 'contact').length;
    };
    const long = `${'a'.repeat(60)}@${'b'.repeat(60)}.example.com`;
    expect(top({ ...many, user: { ...many.user, email: long } })).toBeGreaterThanOrEqual(top(many));
    // 값이 네 줄이 넘게 길어져도 쪽을 만들다 죽지 않는다
    expect(() => tail({ ...book, user: { ...book.user, email: 'x'.repeat(400) + '@e.com' } })).not.toThrow();
  });
});

describe('굽기 전에 — 그 쪽에 쓰인 글자의 글꼴까지 받는다', () => {
  const real = Object.getOwnPropertyDescriptor(document, 'fonts');
  afterEach(() => { if (real) Object.defineProperty(document, 'fonts', real); else delete (document as unknown as { fonts?: unknown }).fonts; });
  const host = (html: string) => { const d = document.createElement('div'); d.innerHTML = html; document.body.appendChild(d); return d; };

  it('★ 글꼴마다 쓰인 글자를 모아 한 번씩 부르고 기다린다 (첫 글꼴만 — 뒤의 대체 글꼴까지 받지 않는다)', async () => {
    let done = false;
    const load = vi.fn(() => new Promise<unknown[]>((r) => setTimeout(() => { done = true; r([]); }, 20)));
    Object.defineProperty(document, 'fonts', { configurable: true, value: { load, ready: Promise.resolve() } });
    const h = host(`<div style="font-family:'Nanum Myeongjo', serif;font-weight:400">가나가<b style="font-family:'Nanum Myeongjo', serif;font-weight:700">다</b></div><div style="font-family:'Nanum Myeongjo', serif;font-weight:400">라</div>`);
    await waitPageFonts(h);
    expect(done, '받을 때까지 기다린다').toBe(true);
    const calls = load.mock.calls as unknown as [string, string][];
    const of = (w: string) => calls.filter(([f]) => f.startsWith(`${w} `));
    expect(of('400')).toHaveLength(1);
    expect([...of('400')[0]![1]].sort().join('')).toBe('가나라');
    expect([...of('700')[0]![1]].join('')).toBe('다');
    for (const [f] of calls) { expect(f).toContain('Nanum Myeongjo'); expect(f).not.toContain('serif'); }
    h.remove();
  });

  it('★ 글꼴을 못 받아도 파일은 나온다 — 실패해도 던지지 않고, 지원하지 않는 브라우저는 그냥 간다', async () => {
    Object.defineProperty(document, 'fonts', { configurable: true, value: { load: () => Promise.reject(new Error('network')), ready: Promise.resolve() } });
    const h = host('<p style="font-family:X">글</p>');
    await expect(waitPageFonts(h)).resolves.toBeUndefined();
    Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
    await expect(waitPageFonts(h)).resolves.toBeUndefined();
    h.remove();
  });

  it('★ 내려받기·PPT 는 쪽을 놓은 뒤 글꼴 → 사진 순으로 기다린다 (미리보기가 먼 쪽을 그리지 않아 처음 쓰이는 글자가 있다)', () => {
    const src = (f: string) => readFileSync(resolve(__dirname, '../lib', f), 'utf8');
    expect(src('portfolioExport.ts')).toMatch(/host\.innerHTML = pages\[i\]!\.html;\s*await waitPageFonts\(host\);\s*await waitPageImages\(host\);/);
    const f = src('portfolioFormats.ts');
    expect(f.slice(f.indexOf('export async function renderPagesToPptx'))).toMatch(/host\.innerHTML = pages\[i\]\.html;\s*await waitPageFonts\(host\);\s*await waitPageImages\(host\);/);
  });
});
