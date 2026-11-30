import { memo, useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { pageLabel } from '@/lib/portfolioMaker';
import type { PortfolioPage } from '@/lib/portfolioFormats';
import { useElementWidth } from '@/hooks/useElementWidth';
import ScaledPage from './ScaledPage';

/**
 * 쪽 줄 — 넓은 화면의 왼쪽(84px) (2026-11-30).
 *
 * 12점 책이 화면 11.6장 길이라 **책 전체를 볼 수 없었다**. 왼쪽에 작은 쪽들이 늘 보이고, 누르면 그 쪽으로 간다.
 * 지금 보는 쪽은 진한 테두리로 따라온다. 길면 이 줄만 스크롤한다(바깥 화면은 그대로).
 * 좁은 화면은 자리가 없어 [한눈에](`PageOverview`)로 본다.
 */
function PageRail({ pages, pageW, pageH, current, onPick }: {
  pages: PortfolioPage[];
  pageW: number;
  pageH: number;
  current: number;
  onPick: (index: number) => void;
}) {
  const THUMB_W = 56;
  const scale = THUMB_W / pageW;
  const box = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  // 지금 쪽이 줄 밖이면 줄 안에서만 데려온다 — `scrollIntoView` 는 바깥 화면까지 움직인다
  useEffect(() => {
    const el = items.current[current], b = box.current;
    if (!el || !b) return;
    const top = el.offsetTop, bottom = top + el.offsetHeight;
    if (top < b.scrollTop + 8) b.scrollTop = Math.max(0, top - 8);
    else if (bottom > b.scrollTop + b.clientHeight - 8) b.scrollTop = bottom - b.clientHeight + 8;
  }, [current]);

  // 줄의 높이 = 보이는 띠(줄 윗선 ~ 아래 바). 꾸미기 패널과 같은 방식
  useEffect(() => {
    let raf = 0;
    const fit = () => {
      raf = 0;
      const el = box.current;
      if (!el) return;
      const top = Math.max(el.getBoundingClientRect().top, 96);
      const barTop = document.querySelector('[data-maker-bar]')?.getBoundingClientRect().top ?? window.innerHeight;
      el.style.maxHeight = `${Math.max(200, Math.min(barTop, window.innerHeight) - top - 16)}px`;
    };
    const ask = () => { if (!raf) raf = window.requestAnimationFrame(fit); };
    fit();
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(ask) : null;
    ro?.observe(document.documentElement);
    return () => {
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', ask);
      ro?.disconnect();
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <nav aria-label="쪽" data-page-rail className="w-[84px] shrink-0">
      <div ref={box} className="sticky top-24 max-h-[calc(100vh-11.5rem)] overflow-y-auto overscroll-contain py-[3px] pr-[3px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <ol className="flex flex-col gap-2.5">
          {pages.map((p, i) => {
            const on = i === current;
            return (
              <li key={i}>
                <button
                  ref={(el) => { items.current[i] = el; }}
                  type="button"
                  onClick={() => onPick(i)}
                  aria-label={`${i + 1}쪽 ${pageLabel(p.label)}`}
                  aria-current={on ? 'page' : undefined}
                  className="flex min-h-10 w-full items-start gap-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900"
                >
                  <span aria-hidden className={cn('w-[18px] shrink-0 text-right text-xs tabular-nums', on ? 'font-bold text-gray-950' : 'text-gray-500')}>{i + 1}</span>
                  <ScaledPage html={p.html} w={pageW} h={pageH} scale={scale} className={on ? 'outline outline-2 outline-gray-950' : 'outline outline-1 outline-black/15'} />
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}
export default memo(PageRail);

/**
 * 한눈에 — 좁은 화면에서 책 전체를 한 격자로 (2026-11-30). 쪽을 누르면 그 쪽으로 돌아간다([한 쪽씩]).
 */
export const PageOverview = memo(function PageOverview({ pages, pageW, pageH, onPick }: {
  pages: PortfolioPage[];
  pageW: number;
  pageH: number;
  onPick: (index: number) => void;
}) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const GAP = 14;
  const cols = width >= 900 ? 6 : width >= 640 ? 5 : width >= 480 ? 4 : 3;
  const cell = width > 0 ? Math.floor((width - GAP * (cols - 1)) / cols) : 104;
  return (
    <section aria-label="책 전체" data-page-overview className="-mx-6 bg-gray-100 px-6 py-4 md:-mx-12 md:px-12 lg:mx-0 lg:px-6">
      <div ref={ref} className="grid" style={{ gap: GAP, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {pages.map((p, i) => (
          <button
            key={i}
            type="button"
            onClick={() => onPick(i)}
            aria-label={`${i + 1}쪽 ${pageLabel(p.label)}`}
            className="flex min-w-0 flex-col items-start gap-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900"
          >
            <ScaledPage html={p.html} w={pageW} h={pageH} scale={cell / pageW} className="outline outline-1 outline-black/10" />
            <span aria-hidden className="text-xs tabular-nums text-gray-600">{i + 1}</span>
          </button>
        ))}
      </div>
    </section>
  );
});
