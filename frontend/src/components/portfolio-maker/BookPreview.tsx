import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import { editHref } from '@/lib/homepageEdit';
import { pageLabel, previewScale } from '@/lib/portfolioMaker';
import type { PortfolioPage } from '@/lib/portfolioFormats';
import { useElementWidth } from '@/hooks/useElementWidth';
import ScaledPage from './ScaledPage';

/** 쪽 위의 이름 줄 높이(px) — 꾸미기를 연 동안 한 쪽이 통째로 보이게 줄일 때 이만큼을 뺀다 */
export const PAGE_LABEL_H = 40;
/** 이름 줄의 최소 폭(px) — [글 고치기] · [실리는 정보 고치기] 가 한 줄에 든다 */
const LABEL_MIN_W = 264;

export interface BookPreviewHandle {
  /** 그 쪽을 화면 위쪽으로 데려온다 — 꾸미기에서 묶음을 바꿀 때, 쪽 줄을 누를 때 */
  scrollToPage: (index: number, opts?: { instant?: boolean }) => void;
}

/**
 * 만들어진 포트폴리오 — 쪽을 위에서 아래로 (2026-10-03).
 *
 * 이 화면의 주인공이다. 예전엔 설정 묶음·추천 카드 아래에 있어 첫 화면에 안 보였고(PC y894, 휴대폰 y1375),
 * 한 쪽을 화면 높이에 맞춰 줄여(PC 339px · 아이폰 243px) 글을 읽을 수 없었다.
 *  - 쪽 폭은 칸에 맞추되 세로 판형 600px · 가로 판형 840px 까지(`previewScale`).
 *  - 꾸미기를 연 동안에는 `fitHeight` 로 한 쪽이 통째로 보이게 줄인다 — 고르는 동안에는 지면 전체가 보여야 한다.
 *  - 쪽을 누르면 크게 보기(`PageViewer`).
 *  - **그 쪽을 고치는 단추가 쪽 위에 늘 보인다**: 표지 → [표지 고치기] · 작품이 실린 쪽 → **[작품 정보]**(그 자리에서 창, 2026-11-30) ·
 *    작가노트·약력 → **[글 고치기]**(홈페이지 편집의 그 칸으로 갔다가 저장하면 이 화면의 그 쪽으로) · 연락처가 실린 쪽 → [실리는 정보 고치기].
 *    예전엔 작품명 오타 하나를 고치려면 홈페이지 편집으로 나가야 했고, 저장하면 이 화면이 아니라 홈페이지에 떨어졌다.
 *
 * 사진은 800px 썸네일이다(엔진의 `preview` 모드) — 배치는 PDF 와 같다. 원본은 크게 보기와 저장에서만 받는다.
 */
const BookPreview = forwardRef<BookPreviewHandle, {
  pages: PortfolioPage[];
  /** 판형 크기(px) */
  pageW: number;
  pageH: number;
  /** 한 쪽이 이 높이 안에 들어오게(꾸미기를 열었을 때). 없으면 폭에만 맞춘다 */
  fitHeight?: number | null;
  /**
   * 마지막 쪽 아래에 자리를 남긴다 — 넓은 화면에서 꾸미기 패널(옆에 붙어 따라온다)을 연 동안.
   * 패널은 이 줄(미리보기 칸)이 끝나는 곳에서 함께 밀려 올라간다. 마지막 쪽이 패널보다 낮으면([이름·연락처] 가 마지막 장으로 데려간다)
   * 패널 머리(탭·닫기)가 상단바 뒤로 숨는다 — 1024px 폭에서 실제로 그랬다(하니스 ④). 마지막 칸을 패널 높이만큼 받쳐 둔다.
   */
  tailRoom?: boolean;
  onOpen: (index: number) => void;
  onEditCover: () => void;
  onEditInfo: () => void;
  /** [작품 정보] — 그 쪽에 실린 작품의 정보 창을 연다 */
  onEditWorks: (index: number) => void;
  /** 지금 보고 있는 쪽이 바뀌었다 — 왼쪽 쪽 줄(`PageRail`)이 따라온다 */
  onCurrent?: (index: number) => void;
}>(function BookPreview({ pages, pageW, pageH, fitHeight, tailRoom, onOpen, onEditCover, onEditInfo, onEditWorks, onCurrent }, ref) {
  const { ref: boxRef, width } = useElementWidth<HTMLDivElement>();
  const scale = previewScale(pageW, pageH, width, fitHeight);
  const items = useRef<(HTMLDivElement | null)[]>([]);
  useImperativeHandle(ref, () => ({
    scrollToPage: (i, opts) => items.current[i]?.scrollIntoView({ block: 'start', behavior: opts?.instant ? 'auto' : 'smooth' }),
  }), []);

  // 지금 보고 있는 쪽 — 화면 위에서 40% 줄을 지나는 쪽
  const count = pages.length;
  useEffect(() => {
    if (!onCurrent) return;
    let raf = 0, last = -1;
    const read = () => {
      raf = 0;
      const y = window.innerHeight * 0.4;
      let best = 0;
      for (let i = 0; i < count; i++) {
        const el = items.current[i];
        if (el && el.getBoundingClientRect().top <= y) best = i;
      }
      if (best !== last) { last = best; onCurrent(best); }
    };
    const ask = () => { if (!raf) raf = window.requestAnimationFrame(read); };
    ask();
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    return () => {
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', ask);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [count, onCurrent, scale]);

  const editBtn = 'inline-flex min-h-[40px] shrink-0 items-center gap-1 whitespace-nowrap px-1 text-xs font-medium text-gray-800 underline-offset-4 hover:underline';
  return (
    <section aria-label="포트폴리오 미리보기" data-book-preview className="-mx-6 bg-gray-100 px-3 pb-5 pt-1.5 sm:px-6 sm:pt-3 md:-mx-12 md:px-12 lg:mx-0 lg:px-6">
      <div ref={boxRef} className="flex flex-col items-center gap-6">
        {pages.map((p, i) => {
          const works = (p.workIds ?? []).length > 0;
          const part = p.part === 'statement' ? 'statement' : p.kind === 'cv' ? 'cv' : null;
          return (
            <div
              key={i}
              ref={(el) => { items.current[i] = el; }}
              data-page-index={i}
              data-page-kind={p.kind}
              data-page-part={p.part}
              data-page-contact={p.kind === 'contact' || p.contact ? '' : undefined}
              // 상단바(h-16 / lg:h-20) 아래에 걸리게 — scrollIntoView 가 쪽 머리를 상단바 밑에 숨기지 않게
              className="scroll-mt-[76px] lg:scroll-mt-[92px]"
              // 12.5rem = 패널의 높이 한계(100vh − 11.5rem)에서 이 칸 아래 여백(1.25rem)을 빼고 패널과 칸의 머리 차이(0.25rem)를 더한 값
              // 좁은 화면에서 꾸미기 시트를 연 동안에는 쪽이 137px 까지 줄어든다 — 이름 줄은 그보다 넓게 두고 쪽을 가운데에(단추가 쪽 밖으로 삐져나오지 않게)
              style={{ width: Math.max(pageW * scale, Math.min(LABEL_MIN_W, width)), minHeight: tailRoom && i === pages.length - 1 ? 'calc(100vh - 12.5rem)' : undefined }}
            >
              {/* 줄 높이는 쪽마다 같다(40px) — 단추가 있는 쪽만 높으면 꾸미기를 열었을 때 그 쪽의 아랫부분이 시트에 가린다(`PAGE_LABEL_H`) */}
              <div className="flex h-10 items-center gap-2 text-xs text-gray-500">
                <span className="tabular-nums text-gray-500">{String(i + 1).padStart(2, '0')}</span>
                <span className="min-w-0 truncate">{pageLabel(p.label)}</span>
                <span className="ml-auto flex shrink-0 items-center gap-2">
                  {p.kind === 'cover' && (
                    <button type="button" onClick={onEditCover} className={editBtn}><Pencil size={12} aria-hidden /> 표지 고치기</button>
                  )}
                  {works && (
                    <button type="button" onClick={() => onEditWorks(i)} aria-label={`${i + 1}쪽 작품 정보`} className={editBtn}><Pencil size={12} aria-hidden /> 작품 정보</button>
                  )}
                  {part && (
                    <Link
                      to={part === 'statement' ? editHref('intro', { focus: 'statement', from: 'portfolio' }) : editHref('cv', { focus: 'biography', from: 'portfolio' })}
                      className={editBtn}
                    >
                      <Pencil size={12} aria-hidden /> 글 고치기
                    </Link>
                  )}
                  {(p.kind === 'contact' || p.contact) && (
                    <button type="button" onClick={onEditInfo} className={editBtn}>{!part && <Pencil size={12} aria-hidden />} 실리는 정보 고치기</button>
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onOpen(i)}
                aria-label={`${i + 1}쪽 ${pageLabel(p.label)} 크게 보기`}
                className="mx-auto block cursor-zoom-in ring-1 ring-black/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900"
              >
                <ScaledPage html={p.html} w={pageW} h={pageH} scale={scale} />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
});

export default BookPreview;
