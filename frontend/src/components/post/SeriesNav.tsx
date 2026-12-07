import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronDown, Layers, X } from 'lucide-react';
import { useEscapeKey } from '@/hooks/useEscapeKey';
import { episodeNo, visibleEpisodes, type PostSeriesInfo, type SeriesEpisode } from '@/lib/postSeries';

/**
 * 글 화면의 시리즈 (2026-12-07, 규칙 94) — 목업 ①~④.
 *
 * - `SeriesLine` — 제목 바로 위 한 줄('시리즈명 2 / 4'). 누르면 목차 창(`SeriesToc` — 휴대폰은 아래 시트, 넓은 화면은 가운데 창).
 * - `SeriesBox` — 본문 끝, 좋아요 줄 위. 목차(지금 편 표시) + 앞뒤 편. 휴대폰은 [다음 편]을 크게(이어 읽기가 핵심).
 *   목차가 길면 지금 편 앞뒤만 보이고 [목차 전체]로 편다(`visibleEpisodes`).
 * - 번호는 서버가 센 `index` 그대로 — 화면에서 다시 세지 않는다.
 */
export function SeriesLine({ series }: { series: PostSeriesInfo }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" data-series-line
        className="mt-4 flex min-h-11 w-full max-w-full items-center gap-2 border border-gray-200 px-3 text-left text-[14px] text-gray-700 hover:border-gray-400 sm:inline-flex sm:w-auto md:mt-5">
        <Layers size={16} className="shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate font-semibold text-gray-900">{series.title}</span>
        <span className="shrink-0 tabular-nums text-gray-500"><span className="sr-only">시리즈 </span>{series.index} / {series.count}</span>
        <ChevronDown size={16} className="shrink-0 text-gray-500" aria-hidden="true" />
      </button>
      {open && <SeriesToc series={series} onClose={() => setOpen(false)} />}
    </>
  );
}

function EpisodeRow({ e, n, current, onGo }: { e: SeriesEpisode; n: number; current: boolean; onGo?: () => void }) {
  const inner = (
    <>
      <span className={`w-7 shrink-0 text-[13px] tabular-nums ${current ? 'font-bold text-accent' : 'text-gray-400'}`}>{episodeNo(n)}</span>
      <span className={`min-w-0 flex-1 break-keep [overflow-wrap:anywhere] ${current ? 'font-semibold text-gray-900' : ''}`}>{e.title}</span>
      {current && <span className="shrink-0 text-[12px] text-accent">읽는 중</span>}
    </>
  );
  const cls = 'flex min-h-12 items-center gap-3 px-5 py-2.5 text-[15px] text-gray-700';
  return (
    <li>
      {current
        ? <div aria-current="page" className={`${cls} bg-gray-50`}>{inner}</div>
        : <Link to={`/community/${e.id}`} onClick={onGo} className={`${cls} hover:bg-gray-50`}>{inner}</Link>}
    </li>
  );
}

/** 목차 창 — 시리즈 줄을 누르면 */
function SeriesToc({ series, onClose }: { series: PostSeriesInfo; onClose: () => void }) {
  const titleId = useId();
  useEscapeKey(onClose);
  useEffect(() => {
    const body = document.body;
    const prev = body.style.overflow;
    body.style.overflow = 'hidden';
    return () => { body.style.overflow = prev; };
  }, []);
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} data-series-toc
        className="flex max-h-[85svh] w-full flex-col rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)] shadow-xl sm:max-w-md sm:rounded-2xl sm:pb-0">
        <div className="flex items-start gap-3 border-b border-gray-100 px-5 pb-3.5 pt-5">
          <div className="min-w-0 flex-1">
            <p className="text-[12px] text-gray-500">시리즈</p>
            <h2 id={titleId} className="mt-0.5 break-keep text-[18px] font-semibold text-gray-900 [overflow-wrap:anywhere]">{series.title}</h2>
            <p className="mt-0.5 text-[13px] text-gray-500">{series.count}편</p>
          </div>
          <button type="button" onClick={onClose} aria-label="닫기" className="-mr-2 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100"><X size={20} /></button>
        </div>
        <ol aria-label="목차" className="min-h-0 flex-1 overflow-y-auto py-1.5">
          {series.posts.map((e, i) => <EpisodeRow key={e.id} e={e} n={i + 1} current={i + 1 === series.index} onGo={onClose} />)}
        </ol>
        <div className="px-5 pb-5 pt-2">
          <Link to={`/community/series/${series.id}`} onClick={onClose}
            className="flex h-12 items-center justify-center border border-gray-300 text-[15px] font-semibold text-gray-900 hover:border-gray-500">시리즈 보기</Link>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** 본문 끝 — 목차 + 앞뒤 편 */
export function SeriesBox({ series, authorName }: { series: PostSeriesInfo; authorName: string | null }) {
  const [all, setAll] = useState(false);
  const shown = all ? series.posts.map((_, i) => i) : visibleEpisodes(series.count, series.index - 1);
  const hidden = series.count - shown.length;
  return (
    <section aria-label="시리즈" data-series-box className="border border-gray-200">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b border-gray-200 px-5 py-4 md:px-6">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[13px] text-gray-500"><Layers size={14} aria-hidden="true" />시리즈</p>
          <Link to={`/community/series/${series.id}`} className="mt-1 block break-keep text-[18px] font-bold text-gray-900 hover:underline [overflow-wrap:anywhere] md:text-[19px]">{series.title}</Link>
          <p className="mt-0.5 text-[13px] text-gray-500">{authorName ? `${authorName} · ` : ''}{series.count}편</p>
        </div>
        <Link to={`/community/series/${series.id}`} className="text-[14px] text-gray-600 underline underline-offset-4 hover:text-gray-900">전체 보기</Link>
      </div>
      <ol aria-label="목차" className="py-1.5">
        {shown.map((i) => <EpisodeRow key={series.posts[i].id} e={series.posts[i]} n={i + 1} current={i + 1 === series.index} />)}
      </ol>
      {hidden > 0 && (
        <button type="button" onClick={() => setAll(true)} className="mb-2 ml-5 h-10 text-[14px] text-gray-600 underline underline-offset-4 hover:text-gray-900">목차 전체 · {series.count}편</button>
      )}
      {(series.prev || series.next) && (
        <div className="flex flex-col border-t border-gray-200 sm:grid sm:grid-cols-2">
          {/* 휴대폰: 다음 편을 먼저·크게(검은 띠), 이전 편은 그 아래 한 줄 */}
          {series.next ? (
            <Link to={`/community/${series.next.id}`} data-series-next
              className="order-1 flex min-w-0 items-center gap-3 bg-gray-900 px-5 py-4 text-white sm:order-2 sm:block sm:bg-white sm:py-[18px] sm:text-right sm:text-gray-900 sm:hover:bg-gray-50 md:px-6">
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] text-gray-300 sm:text-[13px] sm:text-gray-500">다음 편 · {series.index + 1}편<span className="hidden sm:inline"> →</span></span>
                <span className="mt-1 block break-keep text-[16px] font-bold leading-snug [overflow-wrap:anywhere] sm:text-[15px] sm:font-semibold">{series.next.title}</span>
              </span>
              <ArrowRight size={20} className="shrink-0 sm:hidden" aria-hidden="true" />
            </Link>
          ) : <span className="hidden sm:order-2 sm:block" />}
          {series.prev ? (
            <Link to={`/community/${series.prev.id}`} data-series-prev
              className="order-2 flex min-h-12 min-w-0 items-center gap-2 px-5 text-[14px] text-gray-600 hover:bg-gray-50 sm:order-1 sm:block sm:border-r sm:border-gray-200 sm:py-[18px] md:px-6">
              <span className="inline-flex shrink-0 items-center gap-1 sm:text-[13px] sm:text-gray-500"><ArrowLeft size={14} className="sm:hidden" aria-hidden="true" />이전 편<span className="hidden sm:inline"> · {series.index - 1}편</span></span>
              <span className="min-w-0 flex-1 truncate text-gray-900 sm:mt-1 sm:block sm:whitespace-normal sm:break-keep sm:text-[15px] sm:font-semibold sm:[overflow-wrap:anywhere]">{series.prev.title}</span>
            </Link>
          ) : <span className="hidden sm:order-1 sm:block sm:border-r sm:border-gray-200" />}
        </div>
      )}
    </section>
  );
}
