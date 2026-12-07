import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Eye, Heart, Layers, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '@/lib/axios';
import Thumb from '@/components/shared/Thumb';
import ConfirmDialog from '@/components/shared/ConfirmDialog';
import SeriesManageDialog, { AddPostsDialog } from '@/components/post/SeriesManageDialog';
import { useAuthStore } from '@/stores/authStore';
import { apiErrorMessage, roleLabel } from '@/lib/utils';
import { episodeNo, seriesDate, seriesKeys } from '@/lib/postSeries';
import type { PostRowData } from '@/components/community/PostListItems';

/**
 * 시리즈 페이지 `/community/series/:id` (2026-12-07, 규칙 94) — 목업 ⑤.
 *
 * - 표지(앞 편부터 처음 나오는 사진 — 서버가 고른다) · '시리즈 · N편' · 이름 · 소개 · 글쓴이 · 시작·업데이트 날짜.
 * - [1편부터 읽기] · [최신 편 · N편] · 주인은 [시리즈 관리](이름·소개·순서·빼기·내 글 넣기·지우기 — `SeriesManageDialog`).
 * - 목차: 1편부터 / 최신부터. 번호는 늘 원래 편 번호(최신부터 봐도 4·3·2·1).
 * - 커뮤니티 목록 위에 시리즈를 늘어놓지 않는다(사용자: "시리즈가 몇 개가 될지 모르잖아") — 이 페이지는 글 화면·카드의 시리즈 이름으로만 들어온다.
 * - 글이 다 빠진 시리즈는 주인·관리자 말고 404(서버).
 */
interface SeriesPageData {
  id: number; title: string; description: string | null; createdAt: string; updatedAt: string;
  count: number; cover: string | null; firstAt: string | null; lastAt: string | null;
  author: { id: number | null; name: string; avatar: string | null; role: string | null; anonymous: boolean; mine: boolean; homepage?: string | null };
  mine: boolean;
  posts: (PostRowData & { readingMinutes?: number })[];
}

export default function CommunitySeriesPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isAdmin = user?.role === 'ADMIN';
  const [latestFirst, setLatestFirst] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [adminDelete, setAdminDelete] = useState(false);

  const { data: s, isLoading, error } = useQuery<SeriesPageData>({
    queryKey: seriesKeys.one(id ?? ''),
    queryFn: () => api.get(`/community/series/${id}`).then((r) => r.data),
    enabled: !!id,
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="mx-auto max-w-[1200px] px-5 py-12 md:px-12 md:py-14" role="status" aria-label="시리즈를 불러오는 중">
        <div className="h-4 w-28 animate-pulse bg-gray-100" />
        <div className="mt-7 flex flex-wrap gap-8">
          <div className="aspect-[4/3] w-full max-w-[480px] animate-pulse bg-gray-100" />
          <div className="flex-1"><div className="h-10 w-3/4 animate-pulse bg-gray-100" /><div className="mt-4 h-20 animate-pulse bg-gray-100" /></div>
        </div>
      </div>
    );
  }
  if (error || !s) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-24 text-center">
        <p className="text-gray-600">시리즈를 찾을 수 없습니다.</p>
        <Link to="/community" className="mt-4 inline-block text-sm text-gray-900 underline underline-offset-4">커뮤니티로</Link>
      </div>
    );
  }

  const first = s.posts[0] ?? null;
  const last = s.posts[s.posts.length - 1] ?? null;
  const rows = s.posts.map((p, i) => ({ p, n: i + 1 }));
  if (latestFirst) rows.reverse();
  const a = s.author;

  const deleteAsAdmin = async () => {
    setAdminDelete(false);
    try {
      await api.delete(`/community/series/${s.id}`);
      toast.success('시리즈를 지웠어요. 글은 그대로 있어요.');
      navigate('/community', { replace: true });
    } catch (e) {
      toast.error(apiErrorMessage(e, '지우지 못했어요.'));
    }
  };

  return (
    <div className="bg-white">
      <div className="mx-auto max-w-[1200px] px-5 pb-16 pt-8 md:px-12 md:pb-24 md:pt-12">
        <div className="flex items-start justify-between gap-3">
          <nav aria-label="경로" className="flex flex-wrap items-center gap-x-2 text-[14px]">
            <Link to="/community" className="text-gray-500 hover:text-gray-900">커뮤니티</Link>
            <span aria-hidden="true" className="text-gray-300">/</span>
            <span className="text-gray-500">시리즈</span>
          </nav>
          {isAdmin && !s.mine && (
            <button type="button" onClick={() => setAdminDelete(true)} aria-label="시리즈 지우기 (관리자)" title="시리즈 지우기 (관리자)"
              className="-mr-2 -mt-1.5 inline-flex h-10 w-10 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-accent"><Trash2 size={17} /></button>
          )}
        </div>

        <header className="mt-6 flex flex-wrap items-end gap-x-12 gap-y-7 md:mt-8">
          {s.cover && (
            <div className="aspect-[4/3] w-full overflow-hidden bg-gray-100 md:max-w-[520px] md:flex-[1_1_420px]">
              <Thumb src={s.cover} size="grid" alt="" className="h-full w-full object-cover" />
            </div>
          )}
          <div className="min-w-0 flex-[999_1_400px]">
            <p className="flex items-center gap-1.5 text-[13px] text-gray-500"><Layers size={14} aria-hidden="true" />시리즈 · {s.count}편</p>
            <h1 className="mt-2 break-keep text-[28px] font-bold leading-[1.28] tracking-[-0.02em] text-gray-900 [overflow-wrap:anywhere] md:text-[40px] md:leading-[1.25]">{s.title}</h1>
            {s.description && <p className="mt-4 max-w-[560px] whitespace-pre-line break-keep text-[15px] leading-[1.8] text-gray-700 [overflow-wrap:anywhere] md:text-[16px]">{s.description}</p>}
            <div className="mt-6 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14px]">
              {a.avatar
                ? <img src={a.avatar} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                : <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gray-200 text-[13px] font-semibold text-gray-500">{a.name.slice(0, 1)}</span>}
              {a.homepage ? <Link to={a.homepage} className="font-semibold text-gray-900 hover:underline">{a.name}</Link> : <span className="font-semibold text-gray-900">{a.name}</span>}
              {roleLabel(a.role) && <span className="text-gray-500">· {roleLabel(a.role)}</span>}
              {s.firstAt && s.lastAt && (
                <span className="text-[13px] text-gray-500">
                  <span aria-hidden="true" className="mr-2 text-gray-300">·</span>{seriesDate(s.firstAt)} 시작{s.lastAt !== s.firstAt ? ` · ${seriesDate(s.lastAt)} 업데이트` : ''}
                </span>
              )}
            </div>
            <div className="mt-7 flex flex-wrap gap-2">
              {first && <Link to={`/community/${first.id}`} data-series-start className="inline-flex h-12 items-center bg-gray-900 px-6 text-[15px] font-semibold text-white hover:bg-gray-800">1편부터 읽기</Link>}
              {last && s.count > 1 && <Link to={`/community/${last.id}`} className="inline-flex h-12 items-center border border-gray-300 px-5 text-[15px] text-gray-900 hover:border-gray-500">최신 편 · {s.count}편</Link>}
              {s.mine && (
                <button type="button" onClick={() => setManageOpen(true)} aria-haspopup="dialog" data-series-manage-open
                  className="inline-flex h-12 items-center px-4 text-[14px] text-gray-600 underline underline-offset-4 hover:text-gray-900">시리즈 관리</button>
              )}
            </div>
          </div>
        </header>

        <section aria-label="목차" className="mt-14 border-t-2 border-gray-900 md:mt-16">
          <div className="flex items-center justify-between gap-4 border-b border-gray-200 py-3.5">
            <h2 className="text-[18px] font-bold text-gray-900">목차</h2>
            {s.count > 1 && (
              <div role="radiogroup" aria-label="목차 순서" className="flex gap-4 text-[14px]">
                {([[false, '1편부터'], [true, '최신부터']] as const).map(([v, label]) => (
                  <button key={label} type="button" role="radio" aria-checked={latestFirst === v} onClick={() => setLatestFirst(v)}
                    className={`h-11 ${latestFirst === v ? 'font-semibold text-gray-900' : 'text-gray-500 hover:text-gray-900'}`}>{label}</button>
                ))}
              </div>
            )}
          </div>
          {s.count === 0 ? (
            <div className="py-14 text-center">
              <p className="text-[15px] text-gray-500">아직 글이 없어요.</p>
              {s.mine && (
                <button type="button" onClick={() => setAddOpen(true)} className="mt-4 inline-flex h-11 items-center gap-1.5 border border-gray-300 px-4 text-[14px] font-medium text-gray-900 hover:border-gray-500"><Plus size={16} />내 글 넣기</button>
              )}
            </div>
          ) : (
            <ol>
              {rows.map(({ p, n }) => {
                const img = p.cover ?? p.thumbnail;
                return (
                  <li key={p.id} className="border-b border-gray-200">
                    <Link to={`/community/${p.id}`} className="group flex items-start gap-4 py-6 md:gap-7 md:py-7">
                      <span className="w-8 shrink-0 text-[18px] font-bold tabular-nums text-gray-900 md:w-10 md:text-[22px]">{episodeNo(n)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-keep text-[17px] font-bold leading-snug text-gray-900 group-hover:underline [overflow-wrap:anywhere] md:text-[20px]">{p.title}</span>
                        {p.excerpt && <span className="mt-2 line-clamp-2 break-keep text-[14px] leading-[1.7] text-gray-600 [overflow-wrap:anywhere] md:text-[15px]">{p.excerpt}</span>}
                        <span className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-gray-500 md:text-[13px]">
                          <span>{seriesDate(p.createdAt)}</span>
                          {p.readingMinutes ? <span>{p.readingMinutes}분</span> : null}
                          <span className="inline-flex items-center gap-1"><Eye size={13} aria-hidden="true" /><span className="sr-only">조회</span>{p.viewCount}</span>
                          {p.likeCount > 0 && <span className="inline-flex items-center gap-1"><Heart size={13} aria-hidden="true" /><span className="sr-only">좋아요</span>{p.likeCount}</span>}
                          {p.category && <span>{p.category.name}</span>}
                        </span>
                      </span>
                      {img && (
                        <span className="mt-1 block aspect-[4/3] w-24 shrink-0 overflow-hidden bg-gray-100 md:w-[168px]">
                          <Thumb src={img} size="list" alt="" loading="lazy" className="h-full w-full object-cover transition-opacity group-hover:opacity-80" />
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>

      {manageOpen && (
        <SeriesManageDialog
          series={{ id: s.id, title: s.title, description: s.description, posts: s.posts.map((p) => ({ id: p.id, title: p.title, createdAt: p.createdAt })) }}
          onClose={() => setManageOpen(false)}
          onDeleted={() => { setManageOpen(false); navigate('/community', { replace: true }); }}
        />
      )}
      {addOpen && <AddPostsDialog seriesId={s.id} seriesTitle={s.title} onClose={() => setAddOpen(false)} />}
      <ConfirmDialog
        open={adminDelete}
        title="시리즈 지우기"
        message={`‘${s.title}’ 시리즈를 지울까요? 글은 지워지지 않고 시리즈에서만 빠져요.`}
        confirmText="지우기"
        variant="danger"
        onConfirm={() => void deleteAsAdmin()}
        onCancel={() => setAdminDelete(false)}
      />
    </div>
  );
}
