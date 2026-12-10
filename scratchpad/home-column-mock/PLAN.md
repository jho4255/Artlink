# 홈 칼럼 칸 — 구현 계획 (2026-12-10)

> 이 문서만 읽고 구현할 수 있게 썼다. 구현하는 쪽은 먼저 `CLAUDE.md` 와
> `.claude/rules/home-and-lists.md`('홈 레이아웃' 절) · `.claude/rules/community-story.md`(규칙 80·95)를 **직접 Read** 할 것.
> 목업: 비공개 캔버스 https://claude.ai/artifact/AU93YAEu5g9GxiEVYMYoV1 — 같은 소스가 `scratchpad/home-column-mock/project/*.dc.html` 에 있다(치수·글자 크기는 거기 인라인 style 이 정본).

## 0. 무엇을 왜

사용자: "칼럼글은 매우 공들이는 작업이니 홈에서 잘 보이면 좋겠다 — ArtStory 를 반으로 줄이고 그 우측에 칼럼" →
(목업 뒤) "모바일에선 걍 마감임박 공모를 빼고, 그 자리에 칼럼을 넣자."

근거(2026-12-10 실측): 실서버 홈 ArtStory 줄은 최근 30일 소식이 1개라 PC 에서 [소식 올리기] 칸 + 카드 1장뿐, 1184px 줄의 대부분이 빈다.
실서버 칼럼 탭(id 4 · slug `tab-4`)에는 표지 사진 있는 글이 3편.

### 정해진 것 (사용자)
| | 결정 |
|---|---|
| PC(768px 이상) | ArtWorks 아래 한 줄을 **[ArtStory 반 \| 칼럼 반]** 으로. 그 아래 [인기글 · 마감임박 공모 · 진행중인 전시 · 주목할 갤러리] 격자는 **그대로** |
| 휴대폰·앱(768px 미만) | 홈 탭에서 **'마감임박 공모'를 빼고 그 자리(넷째)에 '칼럼'** → `ArtWorks · ArtStory · 인기글 · 칼럼` |

### 답이 없어 기본값으로 둔 것 (구현은 이대로, 최종 보고에 "기본값으로 정했다"고 알릴 것)
1. **PC 칼럼 모양 = 목업의 '새 글 크게'** — 가장 새 글 하나를 표지 사진과 함께 크게 + 그다음 두 편은 제목 줄.
2. **보여 줄 글 = 칼럼 탭의 최신 3편**(쓴 시각 내림차순). 고정(`pinnedAt`)은 순서에 쓰지 않는다. **공지(`notice`) 글은 뺀다**(필진 모집 같은 안내가 '공들인 글' 자리에 오지 않게).
3. **칼럼 글이 없으면**(탭 없음 · 숨긴 탭 · 글 0편 · 요청 실패) PC 는 칼럼 칸을 빼고 ArtStory 가 지금처럼 한 줄 전체, 휴대폰은 [칼럼] 탭이 안 생긴다.
4. 읽는 시간 표기는 목업의 '읽는 데 2분' 대신 **칼럼 탭 카드와 같은 표기**(`문서진 · 2분` — `PostListItems.PostCard` 와 같게).

### 범위 밖 (하지 말 것)
- 운영자가 홈에 올릴 칼럼을 고르는 기능, 칼럼 전용 배너, 조회수·좋아요 수 표시, 시리즈 표시.
- PC 아래 격자(`data-testid="home-widgets"`)·배너·ArtWorks 변경. 마감임박 공모는 **PC 에는 그대로** 남는다.
- DB 스키마 변경(마이그레이션 없음).

---

## 1. 지금 구조 (손댈 파일)

| 파일 | 지금 |
|---|---|
| `frontend/src/pages/HomePage.tsx` | `phone ? <HomeTabs/> : (ArtWorks → <StoryRail/> → home-widgets 격자)` |
| `frontend/src/components/home/HomeTabs.tsx` | 휴대폰 탭 칸 넷: works · story · popular · closing |
| `frontend/src/lib/homeTabs.ts` | `HOME_TABS`(순서·이름·optional) · `visibleHomeTabs` · `resolveHomeTab` |
| `frontend/src/components/story/StoryRail.tsx` | 홈 소식 줄. PC 카드 184×306 고정 · 화살표로 네 장씩 · `bare`/`rows`/`onEmpty` |
| `frontend/src/components/home/ClosingSoonExhibitions.tsx` | 마감임박 공모. `bare`/`onEmpty` 는 휴대폰 탭 전용 |
| `frontend/src/components/community/PostListItems.tsx` | 커뮤니티 카드(`PostRowData` 타입 · `PostCard`) — 표기 관례의 기준 |
| `backend/src/routes/community.ts` | `GET /`(목록) · `GET /popular` · `rowSelect`/`serializeRow`/`seriesLabels` |
| `backend/src/lib/postPreview.ts` | 규칙 95 — `MEMBERS_ONLY_TAB_NAME='칼럼'` · `membersOnlyTabId()` · `findColumnTab()` |

---

## 2. 백엔드

### 2-1. '칼럼 탭은 어느 탭인가' — 한 곳에서 정한다
`backend/src/lib/postPreview.ts` 에 추가(규칙 95 와 **같은 판정**이어야 한다 — 홈이 가리키는 칼럼과 '회원만 읽기'가 걸리는 칼럼이 달라지면 안 된다):

```ts
/** 홈 칼럼 칸이 보여 줄 탭 — '회원만 읽기' 스위치가 적어 둔 탭이 먼저(이름을 바꿔도 따라간다), 없으면 이름이 '칼럼'인 탭. 숨긴 탭이면 null */
export async function activeColumnTab(): Promise<{ id: number; name: string; slug: string } | null>
```
- 순서: `membersOnlyTabId()` 로 적어 둔 id → 그 탭 / 없으면 `name === MEMBERS_ONLY_TAB_NAME` (`orderBy: [{active:'desc'},{id:'asc'}]`).
- `active === false` 면 null. ⚠️ 프론트에서 탭 이름으로 찾지 말 것(관리자가 이름을 바꿀 수 있다 — 규칙 80).

### 2-2. `GET /api/community/column?limit=3`
`routes/community.ts`, **`/popular` 바로 아래**(⚠️ `/:id` 보다 위 — 아래에 두면 `parseInt('column')=NaN` 으로 404).

- 인증 없음(`/popular` 와 같다). `limit` 1~6, 기본 3.
- `where: { categoryId: tab.id, notice: false }` · `orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]` · `select: rowSelect`(⚠️ `doc` 을 싣지 말 것 — 규칙 80).
- 응답: `{ tab: { id, name, slug } | null, posts: serializeRow(...)[] }` — 탭이 없으면 `{ tab: null, posts: [] }`(200. 404 로 하지 말 것 — 홈이 매번 에러를 찍는다).
- `seriesLabels` 는 부르지 않아도 된다(홈은 시리즈를 안 그린다 — `series: null`).
- '회원만 읽기'와 충돌 없음: 여기 실리는 건 목록 카드와 같은 `excerpt`·첫 사진뿐이다(규칙 95 '그대로 두는 것').

### 2-3. 테스트 — `backend/src/__tests__/community-home-column.test.ts` (새 파일)
1. 칼럼 탭이 없으면 `{tab:null, posts:[]}` 200
2. 최신순 3편 · 다른 탭 글은 안 섞인다 · `limit` 은 1~6 으로 묶인다
3. 공지 글은 빠진다 · 고정해도 순서가 안 바뀐다
4. 숨긴 탭(`active:false`)이면 빈 응답
5. 스위치를 켠 뒤 탭 이름을 바꿔도 그 탭을 따라간다(`PUT /admin/dev-settings {columnMembersOnly:true}` → 이름 변경 → 여전히 그 글)
6. 응답 문자열 어디에도 `doc`·본문 뒷부분이 없다(스위치 켠 상태에서, `column-members-only.test.ts` 의 '응답 전체 문자열 훑기' 방식)
7. 익명 글이 있어도 신원이 안 샌다(`author.id === null`)
8. `/column` 이 `/:id` 에 먹히지 않는다(404 아님)

---

## 3. 프론트엔드

### 3-1. 데이터 — `frontend/src/components/home/useHomeColumn.ts` (새 파일)
```ts
export interface HomeColumnData { tab: { id: number; name: string; slug: string } | null; posts: PostRowData[] }
export function useHomeColumn() // useQuery({ queryKey: ['community', 'home-column'], queryFn: GET /community/column?limit=3, staleTime: 60_000 })
```
- 키를 `['community', …]` 로 시작하게 둘 것 — 글 등록·좋아요가 이미 `['community']` 를 무효화한다.
- [전체 보기] 주소: `/community?tab=${tab.slug}`(커뮤니티 화면이 쓰는 형식 — `CommunityPage.tsx` 184행 참고).

### 3-2. 칼럼 칸 — `frontend/src/components/home/HomeColumn.tsx` (새 파일)
`HomeColumn({ bare = false, onEmpty }: { bare?: boolean; onEmpty?: (empty: boolean) => void })` — 다른 홈 칸과 같은 계약.

- 훅은 전부 early return **위에**(`hooksBeforeReturn.test.ts`). `onEmpty` 는 `ClosingSoonExhibitions` 처럼 `useLayoutEffect` 에서, 답이 온 뒤(성공·실패)에 `posts.length === 0` 을 알린다.
- 글이 0편이면 `null`.
- **PC(`bare=false`)** — 목업 `Main.dc.html` '모양 1':
  - 머리: `<h2>칼럼</h2>`(ArtStory 제목과 같은 클래스 `text-xl font-bold tracking-tight font-serif text-gray-900 md:text-2xl`, 줄 높이도 ArtStory 머리와 같게 `min-h-10`) · 오른쪽 `전체 보기`(`px-2 py-2.5 text-sm text-gray-500 hover:text-gray-900`).
  - 대표 글(첫 글): `<Link to=/community/:id>` 가로 배치 — 왼쪽 사진 `w-[46%] max-w-[300px] aspect-[3/2] object-cover bg-gray-100`(`Thumb size="grid"`), 오른쪽 제목(21px bold · 2줄) · 요약(14px `text-gray-600` · 3줄) · 맨 아래 `authorLine(author) · N분`(13px `text-gray-500`).
    표지가 없으면 사진 칸 없이 글만 전체 폭(회색 빈 상자를 그리지 말 것).
  - 나머지 글(최대 2): 위쪽 `border-t border-gray-900`, 줄마다 `border-b border-gray-200 py-3.5` — 제목(16px semibold · 한 줄 `truncate`) + 오른쪽 글쓴이(13px, `shrink-0`).
- **휴대폰(`bare=true`)** — 목업 `Mobile.dc.html`:
  - `<HomeTabHead><HomeTabAll to={`/community?tab=${slug}`} /></HomeTabHead>`
  - 대표 글: 사진 전체 폭 `aspect-[16/9] object-cover` → 제목(19px bold · 2줄) → 요약(14px · 2줄) → 글쓴이·분.
  - 나머지 글: 줄마다 제목(15px semibold · 2줄) + 글쓴이·분, 표지가 있으면 오른쪽 84×56 사진(`Thumb size="list"`).
- 공통:
  - 제목·요약에 `break-keep [overflow-wrap:anywhere]`(규칙 30), 가로 배치의 글 칸마다 `min-w-0`(규칙 27).
  - 빨강은 쓰지 않는다(쓸 일이 생기면 `text-accent` 만 — 규칙 47). 둥근 모서리·그림자 없음(DESIGN.md).
  - ⚠️ **설명 문구 금지**('필진이 쓴 글이에요' 같은 — 규칙 81·95 와 같은 기준). 화면에 있는 글자는 `칼럼`·`전체 보기`·글 내용뿐.
  - 받는 동안: PC 는 같은 높이의 회색 뼈대(`animate-pulse`), 휴대폰은 뼈대 없이(탭이 아직 없다).
  - `data-testid="home-column"`.

### 3-3. PC 줄 — `frontend/src/components/home/StoryColumnRow.tsx` (새 파일) + `StoryRail` 에 `split`
폭이 화면 폭이 아니라 **줄의 실제 폭**으로 정해져야 한다 — 로그인하면 lg 이상에서 오른쪽 사이드바가 224px 을 먹는다
(줄 폭: 1440 비회원 1184 · 1440 회원 1120 · 1280 비회원 1184 · 1280 회원 960 · 1024 비회원 928 · **1024 회원 704** · 768 은 672).
뷰포트 분기(`lg:`)로 나누면 1024 회원 화면에서 반쪽이 328px 로 뭉개진다 → **컨테이너 쿼리**(Tailwind v4 내장, 이 저장소에선 처음 쓴다 — 빌드 결과를 꼭 볼 것).

```tsx
export default function StoryColumnRow() {
  const { data, isLoading } = useHomeColumn();
  // 받는 동안은 나눠 둔다 — 실서버엔 칼럼이 있어, 늦게 온 칼럼 때문에 소식 줄이 줄어드는 일이 없게. 비었거나 실패면 소식 줄이 한 줄 전체(지금 모습)
  const split = isLoading || (data?.posts.length ?? 0) > 0;
  return (
    <div className="@container/home">
      <div data-testid="home-story-column"
        className={`grid grid-cols-1 gap-y-12 [&>*]:min-w-0 ${split ? '@4xl/home:grid-cols-2 @4xl/home:gap-x-12 @4xl/home:[&>*:only-child]:col-span-2' : ''}`}>
        <StoryRail split={split} />
        {split && <HomeColumn />}
      </div>
    </div>
  );
}
```
- `@4xl` = 56rem(896px): 줄이 896px 이상이면 두 칸(1280 회원 960 → 반쪽 456px 도 두 칸), 그보다 좁으면 **위아래로 쌓는다**(ArtStory 한 줄 전체 → 그 아래 칼럼 한 줄 전체).
- 간격 `gap-x-12` 는 아래 `home-widgets` 격자(`md:gap-x-12`)와 같아 세로 선이 이어진다.
- 칸을 div 로 감싸지 말 것(둘 중 하나가 `null` 이면 남은 칸이 `only-child` 로 한 줄 전체를 써야 한다 — 소식 줄은 실패하면 `null`).
- `HomePage.tsx` PC 분기: `<StoryRail />` 자리를 `<StoryColumnRow />` 로(감싼 `max-w-7xl mx-auto px-6 md:px-12 pt-10 md:pt-16` 은 그대로). 머리 주석도 고칠 것.

`StoryRail` 변경(`split?: boolean` 하나, 기본 false — 휴대폰 탭·다른 쓰임은 그대로):
- 카드 폭: `split` 이면 기존 `CARD` 에 `@4xl/home:h-auto @4xl/home:w-[calc((100%_-_1.5rem)/3)] @4xl/home:aspect-[3/5]` 를 더한다 → 두 칸일 때 **반쪽에 정확히 세 장**(고정 184px 이면 568px 반쪽에서 셋째 카드가 8px 만 잘린다 — '여기가 끝'처럼 보인다는 11-14 지적과 같은 문제).
  쌓였을 땐(896px 미만) 변형이 안 걸려 지금 고정 크기 그대로. [소식 올리기] 칸·뼈대도 같은 클래스를 쓴다.
- 넘기는 장 수: 고정 4 대신 `Math.min(4, 한 번에 보이는 장 수)`(= `floor((scroller.clientWidth + 간격) / (카드 폭 + 간격))`, 최소 1) → 한 줄 전체는 지금처럼 4, 반쪽은 3. `rows === 2`(휴대폰)는 지금처럼 2.
- `data-rows="1"` 은 그대로(e2e 81 F 가 본다). 화살표(`-left-5`/`-right-5`)는 그대로 — 오른쪽 화살표가 48px 간격 안으로 20px 나온다(목업과 같다, 칼럼 칸과 겹치지 않는지 확인).

### 3-4. 휴대폰 탭
- `lib/homeTabs.ts`: `HomeTabId = 'works' | 'story' | 'popular' | 'column'` · `HOME_TABS` 넷째를 `{ id: 'column', label: '칼럼', optional: true }` 로(‘closing’ 삭제). 머리 주석의 순서·사유도 고친다(2026-12-10 사용자 결정 — 마감임박 공모는 휴대폰 홈에서 뺐다, PC 에만).
  - 옛 기록 state 의 `homeTab: 'closing'` 은 `resolveHomeTab` 이 첫 탭으로 돌린다(따로 처리 불필요 — 테스트로 고정).
- `HomeTabs.tsx`: `report.closing` → `report.column`, 마지막 칸을 `{panel('column', <HomeColumn bare onEmpty={report.column} />)}` 로. `ClosingSoonExhibitions` import 삭제.
- `ClosingSoonExhibitions.tsx`: 쓰는 곳이 PC 뿐이므로 `bare`·`onEmpty`·`HomeTabHead` 를 걷어낸다(죽은 분기를 남기지 않는다). PC 모습은 그대로.
- 탭 넷의 폭(14px 글자 · 간격 24px): 약 62+58+39+26+72 = 257px < 342px(390 화면) — 360 화면에서도 한 줄에 다 든다.

---

## 4. 테스트 — 고칠 것 / 새로 쓸 것

### 프론트 (vitest)
- `__tests__/homeTabs.test.ts` **수정**
  - 순서 `['ArtWorks','ArtStory','인기글','칼럼']` · '마감임박 공모'가 **없다**는 단언 추가
  - `visibleHomeTabs`/`resolveHomeTab` 의 `closing` → `column`(+ 옛 값 `'closing'` 은 첫 탭)
  - 소스 가드: `<ClosingSoonExhibitions bare` → `<HomeColumn bare` · `onEmpty` useLayoutEffect 목록에서 ClosingSoon 을 빼고 `HomeColumn.tsx` 를 넣는다 ·
    `HomeTabAll to="/exhibitions"` 단언 삭제 · `expect(home).toMatch(/<StoryRail \/>/)` → `home` 은 `<StoryColumnRow />`, 줄 파일은 `<StoryRail split={split} />`
  - `tabs` 에 `ClosingSoonExhibitions` 가 없다 · `home`(PC 격자)에는 `<ClosingSoonExhibitions />` 가 그대로 있다
- `__tests__/story.test.ts` 196~204행 가드(home-widgets 순서)는 **안 고쳐도 통과해야 한다** — 깨지면 PC 격자를 건드린 것이다.
- `__tests__/homeColumn.test.ts` **새로**: 설명 문구 없음(주석 뗀 소스에 금지어) · `Thumb` 사용 · `break-keep`+`[overflow-wrap:anywhere]` 짝 · 쿼리 키 `['community','home-column']` ·
  줄이 컨테이너 쿼리(`@container/home` · `@4xl/home:grid-cols-2`)이고 뷰포트 분기(`lg:grid-cols-2`)가 아니다 · `StoryRail` 의 넘기는 장 수가 `Math.min(4,` 형태 · 탭 이름을 화면에서 찾지 않는다(`name === '칼럼'` 없음).

### E2E — `e2e/tests/81-home-tabs.spec.ts` **수정** (바꾼 범위만 돌린다: 81 + 80·31·36·26·94)
- `beforeAll`: 칼럼 탭이 없으면 만들고(관리자, `94-column-members-only.spec.ts` 의 beforeAll 과 같은 방식 — 있으면 그대로 쓴다) 표지 없는 글 3편을 올린다. `afterAll`: 올린 글 삭제, **이 스펙이 만든 탭만** 삭제.
  `createExhibition`(모집 중 공고)은 남긴다 — "공고가 있어도 휴대폰엔 탭이 없다"와 PC 의 마감임박 칸 확인에 쓴다.
- A: 탭 글자 `['ArtWorks','ArtStory','인기글','칼럼']` · `마감임박 공모` 탭 0개(공고가 있어도) · 숨은 칸 id `story/popular/column`
- B: 마지막 경우를 `['칼럼','column','/community?tab=<slug>']` 로 · `home-tab-column` 이 줄 안에 다 보인다
- D: [칼럼] 탭 → 첫 글 누름 → `/community/\d+` → 뒤로 → [칼럼] 탭 그대로
- E: `**/api/community/column*` 을 `{tab:null,posts:[]}` 로 채우면 탭은 셋 — 나타났다 사라지지도 않는다
- F(PC 1280 비회원): 제목 `칼럼` 보임 · `home-artstory` 와 `home-column` 이 **같은 줄 좌우**(top 차 ≤ 2px, column.left ≥ story.right) · `data-rows="1"` · `마감임박 공모`·`진행중인 전시`·`주목할 갤러리` 제목은 그대로
- F2(새): 칼럼 API 가 비면 `칼럼` 제목 0개 · 소식 줄 폭 = 줄 전체
- I(새): 뷰포트 900px(줄 804px)에서는 위아래로 쌓인다(column.top > story.bottom) · 가로 넘침 없음(`scrollWidth <= innerWidth`)

### 하니스 — `scratchpad/home-column-mock/look.js [chromium|webkit]` (새로, `scratchpad/community-editor/lib.js` 의 `session`/`launch` 사용)
E2E 는 크롬·휴대폰 위주라 폭별 모양을 못 본다. 스크린샷 + 수치:
- PC: 폭 1440 · 1280 · 1024 · 900 · 768 × 비회원/로그인(시드 작가) — 두 칸/쌓임이 3-3 의 표대로인가 · 가로 넘침 0 · 반쪽에 카드 세 장이 잘림 없이 · 화살표가 칼럼 칸을 덮지 않는가 · 대표 글 제목이 칸을 안 넘는가
- 휴대폰: 390 · 360 · 412 — 탭 넷이 한 줄 · [칼럼] 칸의 대표 글·줄 목록 · 하단 탭바에 안 가린다
- 응답을 가로채 넣어 보는 경우: 글 1편 · 2편 · 표지 없는 대표 글 · **공백 없는 긴 제목(60자)** · 소식 0개/8개
- WebKit 은 `~/.cache/wk-deps/run.sh`(lib 의 `launch('webkit')` 이 알아서 쓴다).

### 마지막에 반드시
`cd backend && npm test` → `cd frontend && npm test` → `cd frontend && npm run build`(`tsc -b` 포함 — `tsc --noEmit` 로 대신하지 말 것) → 바꾼 줄 lint.
빌드 뒤 `dist/assets/*.css` 에 `@container` 규칙이 실제로 들어갔는지 grep 으로 확인.

---

## 5. 로컬에서 보는 법
- 데모 DB(`artlink`)에 칼럼 글이 이미 있다(`backend/scripts/seed-column-demo.ts` — 글 4편 중 둘은 표지 있음, 하나는 표지 없음). 없으면 백엔드를 띄운 채 `cd backend && npx tsx scripts/seed-column-demo.ts`.
- 서버: `cd backend && DISABLE_RATE_LIMIT=true PUSH=off npm run dev` · `cd frontend && npm run dev`. `ss -ltnp | grep -E ':4000|:517'` 로 하나씩만 떠 있는지 볼 것.
- 🚨 E2E 는 `global-setup` 이 DB 를 통째로 지운다 — `DATABASE_URL` 이 로컬 `artlink`(Prisma 옵션 `?connection_limit=…` 없이)인지 확인하고, 먼저 `pg_dump -Fc` 로 떠 둔 뒤 끝나면 `pg_restore --clean --if-exists --no-owner` 로 되돌리고 백엔드를 다시 띄운다. 포트 4000 이 복제본(`artlink_prod`)을 보고 있으면 돌리지 않는다.

## 6. 문서 (코드와 같은 변경에)
- `.claude/rules/home-and-lists.md`: '홈 레이아웃'의 휴대폰 탭 순서·PC 순서 줄을 고치고, 끝에 **규칙 96**(홈 칼럼 칸 — 결정·기본값·컨테이너 쿼리인 이유·반쪽 카드 세 장·빈 때 동작·회귀 목록) 추가.
- `CLAUDE.md`: 영역 표의 `home-and-lists.md` 줄에 96 추가 · Testing 의 테스트 수 갱신.
- `architecture.md`: `GET /api/community/column` 한 줄 + 홈 구성 절.
- `frontend/src/lib/homeTabs.ts` · `HomePage.tsx` · `HomeTabs.tsx` 머리 주석(순서와 사유).

## 7. 함정 모음
- 라우트 순서: `/column` 은 `/:id` 위.
- 훅은 early return 위(React #310 — 2026-09-19 실서버 사고).
- 휴대폰·PC 를 둘 다 그려 CSS 로 감추지 말 것(`HomePage` 의 `phone ? … : …` 유지) — 칸이 두 벌 뜬다.
- 휴대폰 탭 칸은 모두 띄워 두고 `hidden` 으로 가린다(지금 방식 유지). 비었는지는 칸이 `onEmpty` 로 알린다 — `HomeTabs` 에서 칼럼 데이터를 또 불러 판정하지 말 것.
- 표지 사진은 목록 썸네일이라 4:3·3:2 로 잘라도 된다(커뮤니티 카드 관례). **ArtStory 카드 사진은 자르지 않는다**(지금 `StoryCard` 그대로).
- 커밋·푸시·배포는 사용자가 시킬 때만. 배포 뒤 실서버 확인은 https://artlink.cc 에서 읽기만, `admin.md` 규칙 64 의 비콘 막기를 먼저 볼 것(실서버 칼럼 탭 slug `tab-4`).
- 사용자에게 하는 말은 전부 한국어.
