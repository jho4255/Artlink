/**
 * 마이페이지 메뉴 정의 — **여기가 유일한 출처다.**
 *
 * 쓰는 곳이 셋이라 한 군데 모아둔다. 예전처럼 MyPage 안에만 두면 다른 두 곳이 조용히 어긋난다.
 *   1) `components/layout/MyPageSideMenu.tsx` — lg↑ 전 페이지 우측 세로 사이드바
 *   2) `components/layout/Navbar.tsx`        — lg↓ 우측 상단 [메뉴] 버튼 안의 목록
 *   3) `pages/MyPage.tsx`                    — lg↓ 본문 위 가로 탭바 + 탭별 콘텐츠 분기
 *
 * ⚠️ 항목을 추가하면 `MyPage.tsx` 의 콘텐츠 분기(`currentTab === '...'`)에도 넣을 것.
 *    여기에만 넣으면 메뉴는 뜨는데 눌러도 **빈 화면**이 된다(역할 폴백에 걸려 프로필로 튄다).
 */
import {
  Camera, FileText, Heart, Star, Ticket, Building2, Bookmark, Home,
  Check, Eye, AlertTriangle, Search, ClipboardList, ListChecks, Wrench, Frame, Megaphone, BarChart3, MessageSquare, Link2,
  type LucideIcon,
} from 'lucide-react';

export interface MyPageTab {
  id: string;
  label: string;
  icon: LucideIcon;
  /**
   * 마이페이지 탭이 아니라 **바깥으로 나가는 항목**.
   * 지금은 [홈페이지] 하나뿐 — 공개 작가 페이지로 보낸다.
   * 이런 항목엔 MyPage 콘텐츠 분기가 없어야 한다(`resolveTab` 이 절대 돌려주지 않는다).
   */
  linkTo?: (userId: number) => string;
  /**
   * ArtLink 로고처럼 **앞은 검정 · 뒤는 빨강**으로 찍을 이름. `['Art','Look']` → Art**Look**.
   * 브랜드 이름인 항목에만 준다(그냥 기능 이름에 색을 넣으면 로고 규칙이 헐거워진다).
   * 글씨체도 로고와 맞춘다 — `font-bold tracking-tight font-serif` (렌더 쪽에서 처리).
   */
  brand?: [string, string];
  /** 이름만으로 뭔지 모를 때 옆에 작게 붙이는 설명 (예: ArtLook → '액자 걸기') */
  note?: string;
  /**
   * 묶음 이름 — 관리자 메뉴(2026-11-21)만 쓴다. 이 값이 앞 항목과 다르면 그 위에 작은 머리말(운영 · 공모 · 회원 …)을 단다.
   * 13개가 한 줄로 늘어서 무엇이 어디 있는지 안 보였다.
   */
  group?: string;
  /** 옆에 붙일 처리할 일 수 — `hooks/useAdminTodo.ts` 의 값 이름(관리자만) */
  badge?: AdminBadgeKey;
}

/** 메뉴 배지에 쓰는 처리할 일 — 서버 `GET /admin/todo-counts` 의 같은 이름 */
export type AdminBadgeKey = 'approvals' | 'reports' | 'inquiries';

export type MyPageRole = 'ARTIST' | 'GALLERY' | 'ADMIN' | string;

/*
 * ArtStory(소식)는 2026-11-14 에 가운데 메뉴(`lib/navLinks.ts`)로 옮겼다 — 전체공개 소식은 비회원도 보는 화면이 됐다(규칙 81).
 * ⚠️ 여기(역할 메뉴)에 다시 넣지 말 것 — 같은 곳으로 가는 메뉴가 두 군데가 된다(`myPageMenu.test.ts` 가 막는다).
 */

const ARTIST_TABS: MyPageTab[] = [
  { id: 'profile', label: '프로필', icon: Camera },
  // 작가에게 이 페이지는 '내 포트폴리오 관리 화면'이 아니라 **남에게 보여줄 홈페이지**다.
  // 그래서 메뉴에서는 편집 화면이 아니라 공개 페이지로 바로 보낸다 — 고치기 전에 남에게
  // 어떻게 보이는지 반드시 한 번 보게 된다. 편집은 그 페이지의 [수정] 버튼(주인만)으로.
  { id: 'homepage', label: '홈페이지', icon: Home, linkTo: (userId) => `/portfolio/${userId}` },
  // PDF로 뽑는 포맷 4종. 예전엔 편집 화면 맨 아래에 붙어 있어 있는 줄도 몰랐다.
  // '포트폴리오'가 세 곳(이 메뉴 · 공개 홈페이지의 [포트폴리오] 탭 · 편집 화면의 파일 올리기)에서 다른 뜻으로 쓰여,
  // 여기가 무엇을 하는 곳인지 옆에 적는다(ArtLook '액자 걸기' 와 같은 방식, 2026-10-02).
  { id: 'portfolio', label: '포트폴리오', icon: FileText, note: 'PDF 만들기' },
  // [받은 초대] 탭은 없앴다 — 초대도 결국 '내 전시'의 한 단계라 [내 전시] 첫 탭(초대받은 전시)으로 합쳤다.
  // 좋아요한 작품은 [찜 목록] 안의 '작품' 필터로 들어갔다(둘 다 '모아둔 것'이라 탭을 나눌 이유가 없었다).
  { id: 'favorites', label: '찜 목록', icon: Heart },
  // '내 리뷰' 탭은 없앴다 — 리뷰 수정·삭제는 갤러리 상세에서 본인에게 그대로 열려 있다.
  { id: 'applications', label: '내 전시', icon: Ticket },
  // 작품을 액자·전시 공간에 얹어 SNS 홍보 이미지를 만드는 도구.
  // 예전엔 홈페이지 편집 화면 안 버튼이라 '수정'에 들어가야만 보였다 — 편집과 무관한 기능인데.
  // 이름이 ArtLink 와 비슷해 헷갈리므로 옆에 무엇인지 작게 적는다.
  { id: 'artlook', label: 'ArtLook', brand: ['Art', 'Look'], note: '액자 걸기', icon: Frame },
];


/**
 * 메뉴에는 없지만 살아 있는 마이페이지 탭 — 다른 화면의 버튼으로만 들어간다.
 * `homepage-edit`: 공개 작가 페이지의 [수정](주인만)에서 온다.
 */
const HIDDEN_TABS: Record<string, string[]> = {
  // received-inquiries: 홈페이지 비회원 문의(2026-11-14, 규칙 82) — 알림·[꾸미기]·갤러리 정보 수정의 링크로만 들어온다.
  //   받기를 켠 작가·갤러리만 쓰는 곳이라 메뉴에 두지 않는다(대부분에게 늘 빈 메뉴가 된다)
  ARTIST: ['homepage-edit', 'received-inquiries'],
  GALLERY: ['received-inquiries'],
  // 관리자의 프로필은 메뉴 맨 아래 줄(로그아웃 옆)에서 들어온다 — 첫 화면은 [통계](2026-11-21)
  ADMIN: ['profile'],
};

const GALLERY_TABS: MyPageTab[] = [
  { id: 'profile', label: '프로필', icon: Camera },
  { id: 'my-galleries', label: '내 갤러리', icon: Building2 },
  { id: 'my-exhibitions', label: '내 공모', icon: FileText },
  { id: 'my-shows', label: '내 전시', icon: Ticket },
  { id: 'scraps', label: '관심 작품', icon: Bookmark },
];

/**
 * 관리자 메뉴(2026-11-21 개편, 규칙 89) — 묶음 다섯. 처리할 일이 있는 메뉴엔 배지.
 * [통계]가 첫 화면이다(관리자가 `/mypage` 로 들어오면 여기) · [프로필]은 메뉴 맨 아래 줄로 내려갔다(`footerLinksFor`).
 * [혜택 관리]는 없앴다(2026-11-21 — 기능째로).
 * [1:1 문의]는 관리자에겐 메뉴 항목이다(다른 역할은 맨 아래 작은 글자) — 답할 문의 수가 배지로 붙는다.
 */
const ADMIN_TABS: MyPageTab[] = [
  { id: 'stats', label: '통계', icon: BarChart3, group: '운영' },
  { id: 'approvals', label: '승인 관리', icon: Check, group: '운영', badge: 'approvals' },
  { id: 'report-manage', label: '신고 관리', icon: AlertTriangle, group: '운영', badge: 'reports' },
  { id: 'support', label: '1:1 문의', icon: MessageSquare, group: '운영', badge: 'inquiries', linkTo: () => '/support' },
  { id: 'hosted-exhibitions', label: '주최 공모', icon: FileText, group: '공모' },
  { id: 'oversight', label: '운영 조회', icon: ClipboardList, group: '공모' },
  { id: 'user-manage', label: '사용자 관리', icon: Search, group: '회원' },
  { id: 'hero-manage', label: '히어로 관리', icon: Eye, group: '화면 관리' },
  { id: 'gotm-manage', label: '이달의 갤러리', icon: Star, group: '화면 관리' },
  { id: 'ad-manage', label: '광고 관리', icon: Megaphone, group: '화면 관리' },
  { id: 'link-page', label: '링크 페이지', icon: Link2, group: '화면 관리' },   // artlink.cc/links(2026-12-27, 규칙 102)
  { id: 'todo', label: '할 일 보드', icon: ListChecks, group: '도구' },
  { id: 'dev-tools', label: '개발자 도구', icon: Wrench, group: '도구' },
];

/**
 * 관람객(컬렉터, 2026-09-16) — 작품을 보고 찜·좋아요하고 작가에게 메시지를 보내는 역할.
 * 지원·등록 탭이 없다. 찜 목록은 작가와 같은 화면(찜한 갤러리·공모·전시 + 좋아요한 작품).
 */
const VISITOR_TABS: MyPageTab[] = [
  { id: 'profile', label: '프로필', icon: Camera },
  { id: 'favorites', label: '찜 목록', icon: Heart },
];

export function myPageTabs(role?: MyPageRole | null): MyPageTab[] {
  if (role === 'ARTIST') return ARTIST_TABS;
  if (role === 'GALLERY') return GALLERY_TABS;
  if (role === 'ADMIN') return ADMIN_TABS;
  if (role === 'VISITOR') return VISITOR_TABS;
  return [];
}

/** 메뉴에는 없지만 그 역할에서 유효한 탭 (다른 화면의 버튼으로만 들어온다) */
export const hiddenTabs = (role?: MyPageRole | null): string[] => HIDDEN_TABS[String(role)] ?? [];

/** 그 역할이 실제로 **열 수 있는** 마이페이지 탭인가. 바깥 링크 항목(linkTo)은 탭이 아니다. */
export function isMyPageTab(role: MyPageRole | null | undefined, tab?: string | null): boolean {
  if (!tab) return false;
  return myPageTabs(role).some(t => t.id === tab && !t.linkTo) || hiddenTabs(role).includes(tab);
}

/**
 * **다른 역할의 탭 주소**로 들어왔을 때, 그 역할에서 같은 일을 하는 탭 (2026-10-02).
 *
 * 갤러리의 [내 공모] 주소(`?tab=my-exhibitions&ex=7`)를 관리자가 열면 — 갤러리가 "이 공모 좀 봐 주세요" 하며 보낸 링크,
 * 옛 화면이 만든 링크 — 프로필(닉네임 입력 칸)로 떨어졌다. 관리자가 남의 공모를 보는 곳은 [운영 조회]다.
 * `ex=` 는 그대로 남아 그 공모가 선택된 채로 열린다.
 * ⚠️ 여기는 **안전망**이다. 새 링크는 처음부터 역할에 맞게 만들 것(`lib/operationLinks.ts`).
 */
const TAB_ALIASES: Record<string, Record<string, string>> = {
  ADMIN: { 'my-exhibitions': 'oversight' },
};

/** 그 역할에 없는 탭인데 같은 일을 하는 탭이 있으면 그 id, 없으면 null */
export function aliasTab(role: MyPageRole | null | undefined, tab?: string | null): string | null {
  if (!tab || isMyPageTab(role, tab)) return null;
  const alias = TAB_ALIASES[String(role)]?.[tab];
  return alias && isMyPageTab(role, alias) ? alias : null;
}

/**
 * 역할과 맞지 않는 `?tab=` 값으로 들어오면 빈 화면이 되므로 첫 유효 탭으로 폴백한다.
 * 사이드바(어느 페이지에서든 뜬다)와 MyPage 본문이 **같은 규칙**을 써야 강조와 내용이 어긋나지 않는다.
 */
export function resolveTab(role: MyPageRole | null | undefined, tab?: string | null): string {
  if (isMyPageTab(role, tab)) return tab as string;
  const alias = aliasTab(role, tab);
  if (alias) return alias;
  return defaultTabFor(role);
}

/**
 * `/mypage`(쿼리 없음)가 여는 탭 — 대개 [프로필], **관리자는 [통계]**(2026-11-21: 관리자 첫 화면이 닉네임 칸이었다).
 * MyPage 의 '쿼리가 없을 때 되돌리기'(규칙 28)와 주소 만들기가 같은 값을 써야 한다.
 */
export function defaultTabFor(role: MyPageRole | null | undefined): string {
  if (role === 'ADMIN') return 'stats';
  return myPageTabs(role).find(t => !t.linkTo)?.id ?? 'profile';
}

/** 마이페이지 탭 주소. 그 역할의 기본 탭은 쿼리를 붙이지 않는다(주소가 깔끔하고 딥링크도 같다). */
export const myPageHref = (tabId: string, role?: MyPageRole | null): string =>
  tabId === defaultTabFor(role) ? '/mypage' : `/mypage?tab=${tabId}`;

/**
 * 메뉴 항목이 실제로 가리키는 주소.
 * `linkTo` 가 있으면 바깥 페이지로(홈페이지 → 공개 작가 페이지), 없으면 마이페이지 탭으로.
 * userId 를 모르면(비로그인 등) 바깥 링크를 만들 수 없으므로 마이페이지로 떨어뜨린다.
 */
export function tabHref(tab: MyPageTab, userId?: number | null, role?: MyPageRole | null): string {
  if (tab.linkTo) return userId != null ? tab.linkTo(userId) : '/mypage';
  return myPageHref(tab.id, role);
}

/** 공개 작가 페이지의 [수정] 이 가는 곳 — 홈페이지 편집 화면 */
export const HOMEPAGE_EDIT_HREF = '/mypage?tab=homepage-edit';

/**
 * 사이드바 **맨 아래**(로그아웃 바로 위)에 붙는 항목.
 * 역할과 무관하고 자주 쓰지 않는 것들이라 역할별 메뉴와 섞지 않는다.
 * ⚠️ Navbar 가운데 메뉴에서 [고객센터]를 뺐으므로 **로그인 사용자의 유일한 문의 경로**다.
 */
export interface FooterLink {
  label: string;
  to: string;
  /** ArtLink 로고처럼 앞 검정 · 뒤 빨강 (`['Art','Story']` → Art**Story**). 브랜드 항목만. */
  brand?: [string, string];
  /** 이름 옆 작은 설명 (예: '1:1 문의' 옆 안내) */
  note?: string;
  icon?: LucideIcon;
}
/**
 * 역할 메뉴 **바로 아래, 구분선 위**에 붙는 링크 — 자주 쓰는 기능이라 footer(구분선 아래)와 분리한다.
 */
export const MYPAGE_PRIMARY_LINKS: FooterLink[] = [];

/**
 * 맨 아래 **로그아웃과 같은 줄**(작은 글자) — 자주 쓰지 않는 것(2026-11-19 사용자 결정).
 * ArtTalk 은 메뉴가 아니라 **상단바 종 옆 말풍선 아이콘**이다(2026-11-20 사용자 결정 — PC·휴대폰 같다, Navbar).
 * ⚠️ 로그인 사용자가 고객센터로 가는 길은 이것과 모든 화면 푸터의 [고객센터]다 — 빼지 말 것.
 */
export const MYPAGE_FOOTER_LINKS: FooterLink[] = [
  { label: '1:1 문의', to: '/support' },
];

/** 맨 아래 줄 — 관리자는 [1:1 문의]가 메뉴에 있으니 그 자리에 [프로필](2026-11-21) */
export function footerLinksFor(role?: MyPageRole | null): FooterLink[] {
  if (role === 'ADMIN') return [{ label: '프로필', to: '/mypage?tab=profile' }];
  return MYPAGE_FOOTER_LINKS;
}

/** 메뉴 항목의 표시 이름 조각 — 브랜드 이름이면 [앞, 뒤]로, 아니면 [라벨, ''] */
export function tabNameParts(tab: MyPageTab): [string, string] {
  return tab.brand ?? [tab.label, ''];
}
