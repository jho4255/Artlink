import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Check, Plus, Search, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '@/lib/axios';
import Thumb from '@/components/shared/Thumb';
import ConfirmDialog from '@/components/shared/ConfirmDialog';
import { apiErrorMessage } from '@/lib/utils';
import { useEscapeKey } from '@/hooks/useEscapeKey';
import { SERIES_LIMITS, episodeNo, moveItem, seriesDate, seriesKeys, seriesLabelText, type SeriesLabel } from '@/lib/postSeries';

/**
 * 시리즈 관리 (2026-12-07, 규칙 94) — 시리즈 페이지의 [시리즈 관리](주인만).
 *
 * - 이름·소개 · 순서(↑↓) · 빼기는 **[저장]을 눌러야** 서버로 간다(취소하면 그대로). 끌어 옮기기는 두지 않았다 — 휴대폰에서 스크롤과 싸운다.
 *   저장 순서: 뺀 글 → 순서(남은 글 전부, 다르면 서버 409 — 다른 곳에서 넣거나 뺐다) → 이름·소개.
 * - [내 글 넣기]는 따로 바로 넣는다(`AddPostsDialog`) — 넣은 글은 이 창의 순서 맨 끝에 붙는다.
 * - [시리즈 지우기] — 글은 남는다(시리즈에서만 빠진다).
 */
export interface ManagedPost { id: number; title: string; createdAt: string }
export interface ManagedSeries { id: number; title: string; description: string | null; posts: ManagedPost[] }

function useBodyLock() {
  useEffect(() => {
    const body = document.body;
    const prev = body.style.overflow;
    body.style.overflow = 'hidden';
    return () => { body.style.overflow = prev; };
  }, []);
}

export default function SeriesManageDialog({ series, onClose, onDeleted }: { series: ManagedSeries; onClose: () => void; onDeleted: () => void }) {
  const qc = useQueryClient();
  const titleId = useId();
  const [name, setName] = useState(series.title);
  const [desc, setDesc] = useState(series.description ?? '');
  const [order, setOrder] = useState<number[]>(() => series.posts.map((p) => p.id));
  const [removed, setRemoved] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const busy = useRef(false);

  // [내 글 넣기]로 들어온 글은 맨 끝에 — 뺀 글·이미 있는 글은 그대로
  const byId = useMemo(() => new Map(series.posts.map((p) => [p.id, p])), [series.posts]);
  useEffect(() => {
    setOrder((cur) => {
      const have = new Set(cur);
      const fresh = series.posts.map((p) => p.id).filter((id) => !have.has(id) && !removed.includes(id));
      const kept = cur.filter((id) => byId.has(id));
      return fresh.length || kept.length !== cur.length ? [...kept, ...fresh] : cur;
    });
  }, [series.posts, byId, removed]);

  useEscapeKey(onClose, { enabled: !saving && !adding && !confirmDelete });
  useBodyLock();

  const serverOrder = series.posts.map((p) => p.id);
  const trimmedName = name.replace(/\s+/g, ' ').trim();
  const changed = trimmedName !== series.title || desc.trim() !== (series.description ?? '').trim()
    || removed.length > 0 || order.join(',') !== serverOrder.filter((id) => !removed.includes(id)).join(',');

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['community-series'] });
    qc.invalidateQueries({ queryKey: ['community'] });
  };

  const save = async () => {
    if (busy.current || !changed) return;
    if (!trimmedName) { toast.error('시리즈 이름을 입력해 주세요.'); return; }
    busy.current = true;   // ⚠️ ref — 연타에 두 번 가지 않게(규칙 88)
    setSaving(true);
    try {
      for (const id of removed) await api.delete(`/community/series/${series.id}/posts/${id}`);
      const nextOrder = order.filter((id) => !removed.includes(id));
      if (nextOrder.join(',') !== serverOrder.filter((id) => !removed.includes(id)).join(',')) {
        await api.put(`/community/series/${series.id}/order`, { postIds: nextOrder });
      }
      if (trimmedName !== series.title || desc.trim() !== (series.description ?? '').trim()) {
        await api.patch(`/community/series/${series.id}`, { title: trimmedName, description: desc.trim() || null });
      }
      refresh();
      toast.success('저장했어요.');
      onClose();
    } catch (e) {
      refresh();
      toast.error(apiErrorMessage(e, '저장하지 못했어요.'));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const remove = async () => {
    setConfirmDelete(false);
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      await api.delete(`/community/series/${series.id}`);
      refresh();
      toast.success('시리즈를 지웠어요. 글은 그대로 있어요.');
      onDeleted();
    } catch (e) {
      toast.error(apiErrorMessage(e, '지우지 못했어요.'));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const rows = order.filter((id) => byId.has(id));

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} data-series-manage
        className="flex max-h-[90svh] w-full flex-col rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)] shadow-xl sm:max-w-lg sm:rounded-2xl sm:pb-0">
        <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-5">
          <h2 id={titleId} className="text-[18px] font-semibold text-gray-900">시리즈 관리</h2>
          <button type="button" onClick={onClose} disabled={saving} aria-label="닫기" className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100"><X size={20} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-2">
          <label className="block">
            <span className="text-[13px] font-medium text-gray-700">이름</span>
            <input value={name} onChange={(e) => setName(e.target.value.slice(0, SERIES_LIMITS.titleChars))} maxLength={SERIES_LIMITS.titleChars}
              className="mt-1.5 h-11 w-full rounded-lg border border-gray-300 px-3 text-[15px] focus:border-gray-900 focus:outline-none" />
          </label>
          <label className="mt-4 block">
            <span className="text-[13px] font-medium text-gray-700">소개</span>
            <textarea value={desc} onChange={(e) => setDesc(e.target.value.slice(0, SERIES_LIMITS.descriptionChars))} rows={3} maxLength={SERIES_LIMITS.descriptionChars}
              className="mt-1.5 w-full resize-none rounded-lg border border-gray-300 px-3 py-2.5 text-[15px] leading-relaxed focus:border-gray-900 focus:outline-none" />
          </label>

          <div className="mt-5 flex items-baseline justify-between">
            <span className="text-[13px] font-medium text-gray-700">순서 <span className="font-normal text-gray-500">{rows.length}편</span></span>
          </div>
          <ol aria-label="순서" className="mt-1.5 border-t border-gray-200">
            {rows.map((id, i) => {
              const p = byId.get(id)!;
              return (
                <li key={id} className="flex min-h-14 items-center gap-2 border-b border-gray-100 py-1.5">
                  <span className="w-7 shrink-0 text-[13px] tabular-nums text-gray-400">{episodeNo(i + 1)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] text-gray-900">{p.title}</span>
                    <span className="block text-[12px] text-gray-500">{seriesDate(p.createdAt)}</span>
                  </span>
                  <button type="button" aria-label={`${p.title} 위로`} disabled={i === 0 || saving} onClick={() => setOrder((cur) => moveItem(cur.filter((x) => byId.has(x)), i, -1))}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-900 disabled:text-gray-200 disabled:hover:bg-transparent"><ArrowUp size={16} /></button>
                  <button type="button" aria-label={`${p.title} 아래로`} disabled={i === rows.length - 1 || saving} onClick={() => setOrder((cur) => moveItem(cur.filter((x) => byId.has(x)), i, 1))}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-900 disabled:text-gray-200 disabled:hover:bg-transparent"><ArrowDown size={16} /></button>
                  <button type="button" disabled={saving} onClick={() => { setRemoved((r) => [...r, id]); setOrder((cur) => cur.filter((x) => x !== id)); }}
                    className="h-10 shrink-0 rounded-md px-2.5 text-[13px] text-gray-600 hover:bg-gray-100 hover:text-gray-900">빼기</button>
                </li>
              );
            })}
            {rows.length === 0 && <li className="border-b border-gray-100 py-6 text-center text-[14px] text-gray-500">아직 글이 없어요.</li>}
          </ol>
          {removed.length > 0 && (
            <p className="mt-2 text-[13px] text-gray-500">
              {removed.length}편을 뺄게요 · <button type="button" onClick={() => { setRemoved([]); setOrder(series.posts.map((p) => p.id)); }} className="underline underline-offset-4 hover:text-gray-900">되돌리기</button>
            </p>
          )}
          <button type="button" onClick={() => setAdding(true)} disabled={saving} data-series-add
            className="mt-3 inline-flex h-11 items-center gap-1.5 rounded-lg border border-gray-300 px-4 text-[14px] font-medium text-gray-900 hover:border-gray-500"><Plus size={16} />내 글 넣기</button>
        </div>
        <div className="flex items-center gap-2 border-t border-gray-100 px-5 py-4">
          <button type="button" onClick={() => setConfirmDelete(true)} disabled={saving} className="h-11 rounded-lg px-1 text-[14px] text-gray-500 hover:text-accent">시리즈 지우기</button>
          <span className="flex-1" />
          <button type="button" onClick={onClose} disabled={saving} className="h-11 rounded-lg px-4 text-[15px] text-gray-600 hover:bg-gray-100 disabled:opacity-50">취소</button>
          <button type="button" onClick={() => void save()} disabled={!changed || saving}
            className="h-11 rounded-lg bg-gray-900 px-5 text-[15px] font-semibold text-white hover:bg-gray-800 disabled:bg-gray-300">{saving ? '저장하는 중…' : '저장'}</button>
        </div>
      </div>
      {adding && <AddPostsDialog seriesId={series.id} seriesTitle={series.title} onClose={() => setAdding(false)} />}
      <ConfirmDialog
        open={confirmDelete}
        title="시리즈 지우기"
        message={`‘${series.title}’ 시리즈를 지울까요? 글은 지워지지 않고 시리즈에서만 빠져요.`}
        confirmText="지우기"
        variant="danger"
        onConfirm={() => void remove()}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>,
    document.body,
  );
}

interface Candidate { id: number; title: string; thumbnail: string | null; createdAt: string; category: { name: string } | null; series: SeriesLabel | null }

/** [내 글 넣기] — 내 실명 글 중 이 시리즈에 없는 것. 고른 것을 쓴 순서대로 맨 끝에 넣는다(바로 서버로) */
export function AddPostsDialog({ seriesId, seriesTitle, onClose, onAdded }: { seriesId: number; seriesTitle: string; onClose: () => void; onAdded?: (added: number) => void }) {
  const qc = useQueryClient();
  const titleId = useId();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  // 검색은 치는 걸 멈추면(0.3초) — 한 글자마다 묻지 않는다
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const { data, isLoading, isError, refetch } = useQuery<Candidate[]>({
    queryKey: seriesKeys.candidates(seriesId, query),
    queryFn: () => api.get(`/community/series/${seriesId}/candidates`, { params: query ? { q: query } : {} }).then((r) => r.data),
    staleTime: 0,
    placeholderData: (prev) => prev,
  });

  useEscapeKey(onClose, { enabled: !saving });

  const toggle = (id: number) => setPicked((cur) => {
    if (cur.includes(id)) return cur.filter((x) => x !== id);
    if (cur.length >= SERIES_LIMITS.addAtOnce) { toast(`한 번에 ${SERIES_LIMITS.addAtOnce}개까지 넣을 수 있어요.`, { id: 'series-add-max' }); return cur; }
    return [...cur, id];
  });

  const add = async () => {
    if (busy.current || picked.length === 0) return;
    busy.current = true;
    setSaving(true);
    try {
      const { data: r } = await api.post<{ added: number; count: number }>(`/community/series/${seriesId}/posts`, { postIds: picked });
      qc.invalidateQueries({ queryKey: ['community-series'] });
      qc.invalidateQueries({ queryKey: ['community'] });
      toast.success(`${r.added}편을 넣었어요.`);
      onAdded?.(r.added);
      onClose();
    } catch (e) {
      toast.error(apiErrorMessage(e, '넣지 못했어요.'));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} data-series-add-dialog
        className="flex h-[85svh] w-full flex-col rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)] shadow-xl sm:h-auto sm:max-h-[85svh] sm:max-w-lg sm:rounded-2xl sm:pb-0">
        <div className="px-5 pb-3 pt-5">
          <h2 id={titleId} className="text-[18px] font-semibold text-gray-900">내 글 넣기</h2>
          <p className="mt-0.5 truncate text-[13px] text-gray-500">{seriesTitle}</p>
          <label className="relative mt-3 block">
            <span className="sr-only">내 글 찾기</span>
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <input value={q} onChange={(e) => setQ(e.target.value.slice(0, 60))} placeholder="내 글 찾기" type="search" enterKeyHint="search"
              className="h-11 w-full rounded-lg border border-gray-300 pl-9 pr-3 text-[15px] focus:border-gray-900 focus:outline-none" />
          </label>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto border-y border-gray-100">
          {isLoading ? (
            <p className="px-5 py-6 text-[14px] text-gray-500">불러오는 중…</p>
          ) : isError ? (
            <p className="px-5 py-6 text-[14px] text-gray-600">불러오지 못했어요. <button type="button" onClick={() => void refetch()} className="underline underline-offset-4">다시 시도</button></p>
          ) : (data ?? []).length === 0 ? (
            <p className="px-5 py-8 text-center text-[14px] text-gray-500">{query ? '찾는 글이 없어요.' : '넣을 수 있는 글이 없어요.'}</p>
          ) : (
            <ul aria-label="내 글">
              {(data ?? []).map((p) => {
                const on = picked.includes(p.id);
                return (
                  <li key={p.id}>
                    <label className={`flex min-h-16 cursor-pointer items-center gap-3 px-5 py-2.5 hover:bg-gray-50 ${on ? 'bg-gray-50' : ''}`}>
                      <input type="checkbox" checked={on} onChange={() => toggle(p.id)} className="h-4 w-4 shrink-0 accent-gray-900" />
                      <span className="min-w-0 flex-1">
                        <span className={`block break-keep text-[15px] leading-snug [overflow-wrap:anywhere] ${on ? 'font-semibold text-gray-900' : 'text-gray-900'}`}>{p.title}</span>
                        <span className="mt-0.5 block text-[12px] text-gray-500">
                          {[p.category?.name, seriesDate(p.createdAt)].filter(Boolean).join(' · ')}
                          {p.series && <span> · {seriesLabelText(p.series)}{on && <span className="text-gray-900"> → 이 시리즈로</span>}</span>}
                        </span>
                      </span>
                      {p.thumbnail && (
                        <span className="block aspect-[4/3] w-14 shrink-0 overflow-hidden bg-gray-100">
                          <Thumb src={p.thumbnail} size="list" alt="" loading="lazy" className="h-full w-full object-cover" />
                        </span>
                      )}
                      {on && <Check size={16} className="shrink-0 text-gray-900" aria-hidden="true" />}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="flex items-center gap-2 px-5 py-4">
          <span className="text-[14px] text-gray-600" aria-live="polite">{picked.length > 0 ? `${picked.length}개 선택` : ''}</span>
          <span className="flex-1" />
          <button type="button" onClick={onClose} disabled={saving} className="h-11 rounded-lg px-4 text-[15px] text-gray-600 hover:bg-gray-100 disabled:opacity-50">취소</button>
          <button type="button" onClick={() => void add()} disabled={picked.length === 0 || saving}
            className="h-11 rounded-lg bg-gray-900 px-5 text-[15px] font-semibold text-white hover:bg-gray-800 disabled:bg-gray-300">{saving ? '넣는 중…' : '넣기'}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
