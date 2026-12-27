import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ExternalLink, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '@/lib/axios';
import { cn } from '@/lib/utils';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { LINK_LABEL_MAX, LINK_MAX, linkProblem, type LinkItem } from '@/lib/linkPage';
import { AdminHead } from './AdminUi';

/**
 * 링크 페이지(Admin, 2026-12-27, 규칙 102) — `artlink.cc/links` 에 보일 링크를 고친다.
 * 줄을 고치는 동안은 이 화면 안에서만 바뀌고 [저장] 한 번에 통째로 보낸다(`PUT /admin/link-page`, 순서 = 줄 순서).
 * '보이기'를 끄면 지우지 않고 숨긴다(끝난 이벤트 링크 등). 주소가 틀리면 저장 전에 그 칸에서 알려 준다 — 최종 판정은 서버.
 */
type Row = LinkItem & { key: number };

let nextKey = 1;
const withKeys = (items: LinkItem[]): Row[] => items.map((l) => ({ ...l, key: nextKey++ }));
const strip = (rows: Row[]): LinkItem[] => rows.map(({ label, url, highlight, visible }) => ({ label: label.trim(), url: url.trim(), highlight, visible }));

export default function LinkPageSection() {
  const qc = useQueryClient();
  const { data, isLoading, isError } = useQuery<{ items: LinkItem[] }>({
    queryKey: ['admin-link-page'],
    queryFn: () => api.get('/admin/link-page').then((r) => r.data),
  });
  const [rows, setRows] = useState<Row[] | null>(null);
  const [tried, setTried] = useState(false);   // 저장을 한 번 눌러야 빈 칸을 빨갛게(쓰는 중에 미리 혼내지 않는다)

  useEffect(() => { if (data && rows === null) setRows(withKeys(data.items)); }, [data, rows]);

  const saved = useMemo(() => JSON.stringify(data?.items ?? []), [data]);
  const dirty = rows !== null && JSON.stringify(strip(rows)) !== saved;
  useUnsavedChanges(dirty);

  const problems = useMemo(() => (rows ?? []).map((r) => linkProblem(r)), [rows]);
  const hasProblem = problems.some(Boolean);

  const save = useMutation({
    mutationFn: (items: LinkItem[]) => api.put('/admin/link-page', { items }).then((r) => r.data as { items: LinkItem[] }),
    onSuccess: (res) => {
      qc.setQueryData(['admin-link-page'], res);
      qc.invalidateQueries({ queryKey: ['link-page'] });
      setRows(withKeys(res.items));
      setTried(false);
      toast.success('저장했어요. artlink.cc/links 에 바로 보여요.');
    },
    onError: (e: any) => toast.error(e.response?.data?.error || '저장하지 못했어요. 잠시 뒤 다시 해 주세요.'),
  });

  const update = (key: number, patch: Partial<LinkItem>) => setRows((prev) => prev && prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (i: number, d: -1 | 1) => setRows((prev) => {
    if (!prev) return prev;
    const j = i + d;
    if (j < 0 || j >= prev.length) return prev;
    const next = prev.slice();
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });
  const remove = (key: number) => setRows((prev) => prev && prev.filter((r) => r.key !== key));
  const add = () => setRows((prev) => [...(prev ?? []), { key: nextKey++, label: '', url: 'https://', highlight: false, visible: true }]);

  const onSave = () => {
    if (!rows) return;
    setTried(true);
    if (hasProblem) { toast.error('빨간 칸을 먼저 고쳐 주세요.'); return; }
    save.mutate(strip(rows));
  };

  return (
    <section className="space-y-5">
      <AdminHead title="링크 페이지">
        <a href="/links" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-gray-900 underline underline-offset-4">
          artlink.cc/links 열기 <ExternalLink size={14} aria-hidden />
        </a>
      </AdminHead>
      <p className="text-sm text-gray-500">인스타그램 프로필 등에 걸어 두는 링크 모음입니다. 위에서부터 순서대로 보입니다.</p>

      {isLoading && <p className="py-10 text-center text-sm text-gray-500">불러오는 중…</p>}
      {isError && <p className="py-10 text-center text-sm text-accent">링크를 불러오지 못했어요. 새로고침해 주세요.</p>}

      {rows && (
        <>
          <ol className="space-y-2.5" aria-label="링크 목록">
            {rows.map((r, i) => {
              const p = tried || r.label || (r.url && r.url !== 'https://') ? problems[i] : null;
              return (
                <li key={r.key} className={cn('rounded-xl border border-gray-200 p-3', !r.visible && 'bg-gray-50')}>
                  <div className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-3 gap-y-2 md:grid-cols-[28px_minmax(0,1fr)_minmax(0,1.5fr)_auto] md:items-end">
                    <div className="row-span-3 flex flex-col gap-1 md:row-span-1 md:self-center">
                      <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`${i + 1}번째 링크 위로`} className="grid h-6 w-7 place-items-center rounded-md border border-gray-200 text-gray-600 disabled:opacity-30"><ArrowUp size={13} /></button>
                      <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={`${i + 1}번째 링크 아래로`} className="grid h-6 w-7 place-items-center rounded-md border border-gray-200 text-gray-600 disabled:opacity-30"><ArrowDown size={13} /></button>
                    </div>
                    <label className="block min-w-0">
                      <span className="mb-1 block text-[11px] text-gray-500">버튼 글자</span>
                      <input
                        value={r.label} maxLength={LINK_LABEL_MAX} onChange={(e) => update(r.key, { label: e.target.value })} placeholder="예: 진행 중인 작가 공모 보기"
                        className={cn('w-full min-w-0 rounded-lg border px-2.5 py-2 text-sm focus:border-gray-900 focus:outline-none', p?.field === 'label' ? 'border-accent' : 'border-gray-200', !r.visible && 'text-gray-400')}
                      />
                    </label>
                    <label className="block min-w-0">
                      <span className="mb-1 block text-[11px] text-gray-500">연결 주소</span>
                      <input
                        value={r.url} inputMode="url" autoCapitalize="off" spellCheck={false} onChange={(e) => update(r.key, { url: e.target.value })} placeholder="https://… 또는 /exhibitions"
                        className={cn('w-full min-w-0 rounded-lg border px-2.5 py-2 text-sm focus:border-gray-900 focus:outline-none', p?.field === 'url' ? 'border-accent' : 'border-gray-200', !r.visible && 'text-gray-400')}
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 md:pb-1.5">
                      <Switch label="강조" checked={r.highlight} onChange={(v) => update(r.key, { highlight: v })} />
                      <Switch label="보이기" checked={r.visible} onChange={(v) => update(r.key, { visible: v })} />
                      <button type="button" onClick={() => remove(r.key)} className="inline-flex items-center gap-1 text-[13px] text-accent" aria-label={`${i + 1}번째 링크 삭제`}>
                        <Trash2 size={14} aria-hidden /> 삭제
                      </button>
                    </div>
                    {p && <p className="col-start-2 text-xs text-accent md:col-span-3">{p.message}</p>}
                  </div>
                </li>
              );
            })}
          </ol>

          {rows.length < LINK_MAX
            ? <button type="button" onClick={add} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-gray-300 py-3 text-sm text-gray-700 hover:border-gray-900"><Plus size={15} aria-hidden /> 링크 추가</button>
            : <p className="text-center text-xs text-gray-500">링크는 {LINK_MAX}개까지예요.</p>}

          <div className="sticky bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-30 flex items-center justify-between gap-3 border-t border-gray-200 bg-white py-3 lg:bottom-0">
            <span className="text-[13px] text-gray-500">{dirty ? '저장하지 않은 변경이 있어요' : '저장된 그대로예요'}</span>
            <button
              type="button" onClick={onSave} disabled={!dirty || save.isPending}
              className="rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
            >{save.isPending ? '저장 중…' : '저장'}</button>
          </div>
        </>
      )}
    </section>
  );
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="inline-flex items-center gap-1.5 text-xs text-gray-700">
      <span className={cn('relative h-5 w-9 shrink-0 rounded-full transition', checked ? 'bg-gray-900' : 'bg-gray-300')}>
        <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
      </span>
      {label}
    </button>
  );
}
