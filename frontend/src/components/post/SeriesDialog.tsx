import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '@/lib/axios';
import { apiErrorMessage } from '@/lib/utils';
import { useEscapeKey } from '@/hooks/useEscapeKey';
import { SERIES_LIMITS, seriesKeys, type MySeries } from '@/lib/postSeries';

/**
 * 시리즈 고르기 창 (2026-12-07, 규칙 94) — 글쓰기 화면의 [시리즈] 칸과 글 화면의 [시리즈] 단추가 **같이 쓴다**.
 *
 * - 고르는 건 '시리즈 없음' 또는 **내 시리즈**(최근에 넣고 뺀 것부터 — 시리즈가 몇 개로 늘어도 내 것만 나온다).
 *   맨 아래 칸에 이름만 넣고 [만들기] 하면 만들어지고 바로 골라진다.
 * - 새로 넣는 글은 늘 맨 끝 편이다 — 고른 줄에 '이 글이 N편'을 붙인다. 지금 든 시리즈에는 '지금'.
 * - 글쓰기 화면은 [확인]이 칸 값만 바꾸고(올릴 때 서버로), 글 화면은 [저장]이 바로 서버로 보낸다(`onApply` 가 Promise).
 * - 휴대폰은 아래에서 올라오는 시트, 넓은 화면은 가운데 창(탭 옮기기 창과 같은 모양).
 * - z-[90] — 글쓰기 화면이 z-[60] 으로 떠 있어서(편집기 창들과 같은 층). 낮추면 글쓰기 화면 뒤에 깔린다.
 */
export default function SeriesDialog({ current, memberOf = current, subtitle, applyLabel, onApply, onClose }: {
  /** 지금 골라 둔 시리즈(없으면 null) */
  current: number | null;
  /** 글이 **이미 들어가 있는** 시리즈 — 그 줄엔 '지금'. 아직 안 올린 새 글은 null(골라 둔 줄에도 '이 글이 N편') */
  memberOf?: number | null;
  /** 창 제목 아래 한 줄(글 제목) */
  subtitle?: string;
  applyLabel: string;
  onApply: (seriesId: number | null, picked: MySeries | null) => void | Promise<void>;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const titleId = useId();
  const [choice, setChoice] = useState<number | null>(current);
  const [name, setName] = useState('');
  const [applying, setApplying] = useState(false);
  const busy = useRef(false);

  const { data: mine, isLoading, isError, refetch } = useQuery<MySeries[]>({
    queryKey: seriesKeys.mine,
    queryFn: () => api.get('/community/series/mine').then((r) => r.data),
    staleTime: 0,
  });

  const create = useMutation({
    mutationFn: (title: string) => api.post<MySeries>('/community/series', { title }).then((r) => r.data),
    onSuccess: (made) => {
      qc.setQueryData<MySeries[]>(seriesKeys.mine, (old) => [made, ...(old ?? []).filter((s) => s.id !== made.id)]);
      setChoice(made.id);
      setName('');
    },
    onError: (e) => toast.error(apiErrorMessage(e, '시리즈를 만들지 못했어요.')),
  });

  useEscapeKey(onClose, { enabled: !applying });
  useEffect(() => {
    const body = document.body;
    const prev = body.style.overflow;
    body.style.overflow = 'hidden';
    return () => { body.style.overflow = prev; };
  }, []);

  const make = () => {
    const t = name.replace(/\s+/g, ' ').trim();
    if (!t || create.isPending) return;
    create.mutate(t);
  };
  const apply = async () => {
    if (busy.current) return;
    busy.current = true;   // ⚠️ ref — 두 번 톡 치면 두 번 갔다(규칙 88 의 연타 방지)
    setApplying(true);
    try {
      await onApply(choice, (mine ?? []).find((s) => s.id === choice) ?? null);
    } finally {
      busy.current = false;
      setApplying(false);
    }
  };

  const row = (key: string, value: number | null, label: string, note: string | null) => {
    const on = choice === value;
    return (
      <li key={key}>
        <label className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-gray-50 ${on ? 'bg-gray-50' : ''}`}>
          <input type="radio" name={`series-${titleId}`} checked={on} onChange={() => setChoice(value)} className="h-4 w-4 shrink-0 accent-gray-900" />
          <span className="min-w-0 flex-1">
            <span className={`block break-keep text-[15px] [overflow-wrap:anywhere] ${on ? 'font-semibold text-gray-900' : 'text-gray-800'}`}>{label}</span>
            {note && <span className="mt-0.5 block text-[12px] text-gray-500">{note}</span>}
          </span>
          {on && <Check size={16} className="shrink-0 text-gray-900" aria-hidden="true" />}
        </label>
      </li>
    );
  };
  const noteOf = (s: MySeries) => {
    if (s.id === memberOf) return `${s.count}편 · 지금`;
    if (s.id === choice) return `${s.count}편 · 이 글이 ${s.count + 1}편`;
    return `${s.count}편`;
  };

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/40 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget && !applying) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} data-series-dialog
        className="flex max-h-[85svh] w-full flex-col rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)] shadow-xl sm:max-w-md sm:rounded-2xl sm:pb-0">
        <div className="px-5 pb-2 pt-5">
          <h2 id={titleId} className="text-[18px] font-semibold text-gray-900">시리즈</h2>
          {subtitle && <p className="mt-0.5 truncate text-[13px] text-gray-500">{subtitle}</p>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto border-y border-gray-100 px-2">
          {isLoading ? (
            <p className="px-3 py-6 text-[14px] text-gray-500">불러오는 중…</p>
          ) : isError ? (
            <p className="px-3 py-6 text-[14px] text-gray-600">불러오지 못했어요. <button type="button" onClick={() => void refetch()} className="underline underline-offset-4">다시 시도</button></p>
          ) : (
            <ul aria-label="시리즈" className="py-1">
              {row('none', null, '시리즈 없음', null)}
              {(mine ?? []).map((s) => row(String(s.id), s.id, s.title, noteOf(s)))}
            </ul>
          )}
        </div>
        <form className="flex gap-2 px-5 pt-3" onSubmit={(e) => { e.preventDefault(); make(); }}>
          <label className="min-w-0 flex-1">
            <span className="sr-only">새 시리즈 이름</span>
            <input value={name} onChange={(e) => setName(e.target.value.slice(0, SERIES_LIMITS.titleChars))} placeholder="새 시리즈 이름"
              maxLength={SERIES_LIMITS.titleChars} enterKeyHint="done"
              className="h-11 w-full rounded-lg border border-gray-300 px-3 text-[15px] focus:border-gray-900 focus:outline-none" />
          </label>
          <button type="submit" disabled={!name.trim() || create.isPending}
            className="h-11 shrink-0 rounded-lg border border-gray-300 px-4 text-[14px] font-semibold text-gray-900 hover:border-gray-500 disabled:text-gray-400">
            {create.isPending ? '만드는 중…' : '만들기'}
          </button>
        </form>
        <div className="flex justify-end gap-2 px-5 py-4">
          <button type="button" onClick={onClose} disabled={applying} className="h-11 rounded-lg px-4 text-[15px] text-gray-600 hover:bg-gray-100 disabled:opacity-50">취소</button>
          <button type="button" onClick={() => void apply()} disabled={applying || choice === current}
            className="h-11 rounded-lg bg-gray-900 px-5 text-[15px] font-semibold text-white hover:bg-gray-800 disabled:bg-gray-300">
            {applying ? '저장하는 중…' : applyLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
