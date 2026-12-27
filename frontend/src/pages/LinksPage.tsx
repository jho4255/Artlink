import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/axios';
import { internalPath, linkIcon, type LinkIcon, type PublicLink } from '@/lib/linkPage';
import { cn } from '@/lib/utils';

/**
 * 링크 모음 페이지 `/links`(2026-12-27, 규칙 102) — 인스타그램 프로필 등에 거는 링크트리 대신 우리 페이지.
 *
 * - 상단 메뉴·하단 탭바 없이 이 화면만(App.tsx 에서 Layout 밖). 로고를 누르면 홈.
 * - 목록은 관리자가 [마이페이지 › 링크 페이지]에서 고친다(`GET /api/link-page` — 보이기로 둔 것만, 순서대로).
 * - 사이트 안 주소는 앱 안에서 옮기고(`<Link>`), 바깥 주소는 새 창. 아이콘은 주소를 보고 고른다(`linkIcon`).
 * - 첫 HTML 에도 같은 링크가 들어간다(서버 seoBody LISTS['/links'], 규칙 99) — 앱이 늦게 떠도 인앱 브라우저에서 링크가 보인다.
 */
export default function LinksPage() {
  const { data, isLoading, isError } = useQuery<{ items: PublicLink[] }>({
    queryKey: ['link-page'],
    queryFn: () => api.get('/link-page').then((r) => r.data),
    staleTime: 60_000,
  });
  const items = data?.items ?? [];

  return (
    <main className="min-h-dvh bg-white text-gray-900">
      <div className="mx-auto flex w-full max-w-[440px] flex-col items-center px-5 pb-12 pt-12">
        <Link to="/" aria-label="아트링크 홈" className="flex flex-col items-center">
          {/* 앱 아이콘은 글자가 가장자리까지 차 있어 원에 꽉 채우면 'Link' 아래가 잘린다 — 여백을 두고 contain */}
          <img src="/favicon.png" alt="" width={84} height={84} className="h-[84px] w-[84px] rounded-full border border-gray-200 bg-white object-contain p-3" />
          <span className="mt-4 text-[26px] font-extrabold tracking-tight">Art<span className="text-accent">Link</span></span>
        </Link>
        <p className="mt-1 text-sm text-gray-500">갤러리와 작가를 잇다</p>

        <ul className="mt-7 flex w-full flex-col gap-2.5" aria-busy={isLoading}>
          {isLoading && [0, 1, 2, 3].map((i) => <li key={i} className="h-[54px] animate-pulse rounded-2xl bg-gray-100" />)}
          {items.map((l, i) => <li key={`${i}-${l.url}`}><LinkButton link={l} /></li>)}
        </ul>

        {isError && (
          <p className="mt-6 text-center text-sm text-gray-500">
            링크를 불러오지 못했어요. <Link to="/" className="font-semibold text-gray-900 underline underline-offset-4">아트링크 홈으로</Link>
          </p>
        )}

        <p className="mt-9 text-xs text-gray-400"><span className="font-bold text-gray-500">ArtLink</span> · artlink.cc</p>
      </div>
    </main>
  );
}

function LinkButton({ link }: { link: PublicLink }) {
  const inner = internalPath(link.url);
  const className = cn(
    'flex w-full items-center gap-3 rounded-2xl border px-4 py-[15px] text-[15px] font-semibold transition',
    'hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-900',
    link.highlight ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-900 hover:border-gray-900',
  );
  const body = (
    <>
      <span className="grid h-[22px] w-[22px] shrink-0 place-items-center"><Glyph kind={linkIcon(link.url)} /></span>
      {/* 아이콘 폭만큼 오른쪽을 비워 글자가 버튼 한가운데 오게 */}
      <span className="mr-[22px] min-w-0 flex-1 text-center break-keep [overflow-wrap:anywhere]">{link.label}</span>
    </>
  );
  return inner !== null
    ? <Link to={inner} className={className}>{body}</Link>
    : <a href={link.url} target="_blank" rel="noopener noreferrer" className={className}>{body}</a>;
}

/** 브랜드 아이콘(단색) — lucide 는 브랜드 아이콘을 뺐다. 주소를 모르면 지구본 */
function Glyph({ kind }: { kind: LinkIcon }) {
  const s = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (kind) {
    case 'home': return <svg {...s} width={18} height={18}><path d="M3 10.5 12 3l9 7.5V21H3z" /></svg>;
    case 'calls': return <svg {...s} width={18} height={18}><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></svg>;
    case 'site': return <svg {...s} width={18} height={18}><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></svg>;
    case 'instagram': return <svg {...s}><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" /></svg>;
    case 'threads': return <svg {...s}><path d="M16.5 11.2c-.4-2.6-2.1-3.9-4.4-3.9-2.6 0-4.3 1.8-4.3 4.7s1.7 4.7 4.4 4.7c2.2 0 3.6-1.2 3.6-2.9 0-1.6-1.3-2.6-3.3-2.6-1.5 0-2.4.7-2.4 1.6" /><path d="M12 21c-5 0-8-3.4-8-9s3-9 8-9c4.4 0 7.2 2.5 7.8 6.6" /></svg>;
    case 'x': return <svg width={18} height={18} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.3-8.3L2 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.5z" /></svg>;
    case 'naver-blog': return <svg {...s}><rect x="2.5" y="4" width="19" height="16" rx="4" /><text x="12" y="15.5" fontSize="8.5" fontWeight="800" textAnchor="middle" fill="currentColor" stroke="none" fontFamily="Arial, sans-serif">blog</text></svg>;
    case 'youtube': return <svg {...s}><rect x="2" y="5" width="20" height="14" rx="4" /><path d="m10 9 5 3-5 3z" fill="currentColor" /></svg>;
    case 'kakao': return <svg {...s}><path d="M12 4C7 4 3 7.1 3 11c0 2.4 1.6 4.6 4 5.9L6 21l4.3-2.9c.6.1 1.1.1 1.7.1 5 0 9-3.1 9-7S17 4 12 4z" /></svg>;
    default: return <svg {...s}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>;
  }
}
