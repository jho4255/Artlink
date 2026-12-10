import { useLayoutEffect } from 'react';
import { Link } from 'react-router-dom';
import Thumb from '@/components/shared/Thumb';
import { authorLine } from '@/lib/postAuthor';
import type { PostRowData } from '@/components/community/PostListItems';
import { HomeTabAll, HomeTabHead } from './HomeTabHead';
import { useHomeColumn } from './useHomeColumn';

/**
 * 홈 칼럼 칸 (2026-12-10, 규칙 96 — 사용자: "칼럼글은 매우 공들이는 작업이니 홈에서 잘 보이면 좋겠다").
 * PC 는 ArtStory 줄의 오른쪽 반(`StoryColumnRow`), 휴대폰·앱은 홈 탭의 넷째 [칼럼](`bare` — 마감임박 공모가 있던 자리).
 *
 * - 칼럼 탭의 3편 — 관리자가 [고정]한 글 먼저(최근 고정이 앞, 같은 날 사용자 결정), 나머지는 최신 글 · 공지는 뺀다. 순서는 서버가 정한다(`GET /community/column`).
 *   맨 앞 글을 대표 사진과 함께 크게, 그다음 두 편은 제목 줄(목업 '새 글 크게' — 사용자가 따로 고르지 않아 기본값으로 정했다). 고정 표시는 달지 않는다.
 * - 글이 없거나(탭 없음 · 숨긴 탭 · 0편) 실패하면 `null` — PC 는 소식 줄이 한 줄 전체를 쓰고, 휴대폰은 [칼럼] 탭이 생기지 않는다(`onEmpty`).
 * - 대표 사진은 목록 그림이라 3:2·16:9 로 잘라 보인다(커뮤니티 카드 관례). 대표 사진이 없으면 사진 칸 없이 글만 — 회색 빈 상자를 그리지 않는다.
 * - ⚠️ 설명 문구를 두지 말 것('필진이 쓴 글이에요' 같은 — 규칙 81·95). 화면의 글자는 `칼럼` · `전체 보기` · 글 내용뿐.
 *
 * @param bare 휴대폰 홈 탭 안 — 제목은 탭이 대신하고 [전체 보기]만 칸 맨 위 오른쪽에(`HomeTabHead`)
 * @param onEmpty 답이 오면(성공·실패) 비었는지 알린다 — 휴대폰 홈이 [칼럼] 탭을 만들지 정한다
 */
export default function HomeColumn({ bare = false, onEmpty }: { bare?: boolean; onEmpty?: (empty: boolean) => void } = {}) {
  const { data, isLoading, isSuccess, isError } = useHomeColumn();
  const posts = data?.posts ?? [];
  const known = isSuccess || isError;
  const empty = posts.length === 0 || !data?.tab;
  useLayoutEffect(() => {
    if (known) onEmpty?.(empty);
  }, [known, empty, onEmpty]);

  // PC 는 받는 동안 같은 높이의 뼈대 — 줄이 먼저 반으로 나뉘어 있다(StoryColumnRow). 휴대폰은 탭이 아직 없어 뼈대가 필요 없다
  if (isLoading) return bare ? null : <ColumnSkeleton />;
  if (empty || !data?.tab) return null;
  const all = `/community?tab=${data.tab.slug}`;
  const [lead, ...rest] = posts;
  const leadCover = lead.cover ?? lead.thumbnail;

  if (bare) {
    return (
      <section data-testid="home-column">
        <HomeTabHead><HomeTabAll to={all} /></HomeTabHead>
        <Link to={`/community/${lead.id}`} className="group block" data-column-lead>
          {leadCover && (
            <span className="block aspect-[16/9] overflow-hidden bg-gray-100">
              <Thumb src={leadCover} size="grid" alt="" loading="lazy" className="h-full w-full object-cover" />
            </span>
          )}
          <span className={`${leadCover ? 'mt-3.5 ' : ''}line-clamp-2 break-keep text-[19px] font-bold leading-[1.35] text-gray-900 group-hover:underline [overflow-wrap:anywhere]`}>{lead.title}</span>
          {lead.excerpt && <span className="mt-2 line-clamp-2 break-keep text-[14px] leading-relaxed text-gray-600 [overflow-wrap:anywhere]">{lead.excerpt}</span>}
          <span className="mt-2 block text-[13px] text-gray-500">{byline(lead)}</span>
        </Link>
        {rest.length > 0 && (
          <ul className="mt-[18px] border-t border-gray-900">
            {rest.map((p) => {
              const img = p.cover ?? p.thumbnail;
              return (
                <li key={p.id} className="border-b border-gray-200">
                  <Link to={`/community/${p.id}`} className="group flex items-center gap-3.5 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 break-keep text-[15px] font-semibold leading-snug text-gray-900 group-hover:underline [overflow-wrap:anywhere]">{p.title}</span>
                      <span className="mt-1 block text-[13px] text-gray-500">{byline(p)}</span>
                    </span>
                    {img && (
                      <span className="block h-14 w-[84px] shrink-0 overflow-hidden bg-gray-100">
                        <Thumb src={img} size="list" alt="" loading="lazy" className="h-full w-full object-cover" />
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  }

  return (
    <section aria-labelledby="home-column" data-testid="home-column">
      {/* 머리 — ArtStory 머리와 같은 줄 높이(min-h-10)·같은 제목 모양. 두 칸이 나란할 때 제목이 한 줄에 선다 */}
      <div className="mb-4 flex min-h-10 items-center justify-between gap-3 md:mb-5">
        <h2 id="home-column" className="text-xl font-bold tracking-tight font-serif text-gray-900 md:text-2xl">칼럼</h2>
        <Link to={all} className="-mr-2 shrink-0 px-2 py-2.5 text-sm text-gray-500 hover:text-gray-900">전체 보기</Link>
      </div>
      <Link to={`/community/${lead.id}`} className="group flex gap-5" data-column-lead>
        {leadCover && (
          <span className="block aspect-[3/2] w-[46%] max-w-[300px] shrink-0 overflow-hidden bg-gray-100">
            <Thumb src={leadCover} size="grid" alt="" loading="lazy" className="h-full w-full object-cover transition-opacity duration-300 group-hover:opacity-80" />
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="line-clamp-2 break-keep text-[21px] font-bold leading-[1.35] tracking-[-0.01em] text-gray-900 group-hover:underline [overflow-wrap:anywhere]">{lead.title}</span>
          {lead.excerpt && <span className="mt-2.5 line-clamp-3 break-keep text-[14px] leading-relaxed text-gray-600 [overflow-wrap:anywhere]">{lead.excerpt}</span>}
          <span className="mt-auto pt-3 text-[13px] text-gray-500">{byline(lead)}</span>
        </span>
      </Link>
      {rest.length > 0 && (
        <ul className="mt-5 border-t border-gray-900">
          {rest.map((p) => (
            <li key={p.id} className="border-b border-gray-200">
              <Link to={`/community/${p.id}`} className="group flex items-baseline gap-4 py-3.5">
                <span className="min-w-0 flex-1 truncate text-[16px] font-semibold text-gray-900 group-hover:underline">{p.title}</span>
                <span className="max-w-[40%] shrink-0 truncate text-[13px] text-gray-500">{p.author.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** 글쓴이 · 읽는 시간 — 커뮤니티 카드(PostCard)와 같은 표기 */
const byline = (p: PostRowData) => `${authorLine(p.author)}${p.readingMinutes ? ` · ${p.readingMinutes}분` : ''}`;

function ColumnSkeleton() {
  return (
    <section aria-hidden="true" data-testid="home-column-skeleton">
      <div className="mb-4 flex min-h-10 items-center md:mb-5"><span className="h-6 w-16 animate-pulse rounded bg-gray-100" /></div>
      <div className="flex gap-5">
        <span className="block aspect-[3/2] w-[46%] max-w-[300px] shrink-0 animate-pulse bg-gray-100" />
        <span className="flex min-w-0 flex-1 flex-col gap-2.5">
          <span className="h-6 w-11/12 animate-pulse rounded bg-gray-100" />
          <span className="h-4 w-full animate-pulse rounded bg-gray-100" />
          <span className="h-4 w-4/5 animate-pulse rounded bg-gray-100" />
        </span>
      </div>
      <div className="mt-5 border-t border-gray-200">
        {[0, 1].map((i) => <div key={i} className="border-b border-gray-100 py-3.5"><span className="block h-5 w-3/4 animate-pulse rounded bg-gray-100" /></div>)}
      </div>
    </section>
  );
}
