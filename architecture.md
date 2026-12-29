# ArtLink 아키텍처 문서

> 최종 업데이트: 2026-03-14 (Phase 1-10 + 버그 수정 + Render.com 배포 + UX/버그 4건 + Vitest + tel링크 + PWA캐시갱신 + Instagram 피드 연동 + Show(전시) 기능)

## 시스템 구조

```
ArtLink/
├── frontend/              # React 클라이언트 (Vite + TypeScript)
│   ├── src/
│   │   ├── components/    # UI 컴포넌트
│   │   │   ├── layout/    # Navbar, Layout (공통 레이아웃)
│   │   │   ├── home/      # SplashScreen, ArtWorks, HeroSlider, GalleryOfMonth
│   │   │   ├── gallery/   # InstagramFeed, InstagramPrivateMessage
│   │   │   └── shared/    # ProtectedRoute, ImageUpload, MultiImageUpload
│   │   ├── pages/         # 라우트별 페이지
│   │   ├── stores/        # Zustand 상태 관리 (authStore)
│   │   ├── lib/           # axios 인스턴스, queryClient, utils
│   │   └── types/         # TypeScript 타입 정의
│   └── public/            # 정적 파일, PWA 아이콘
├── backend/               # Express API 서버 (TypeScript)
│   ├── prisma/
│   │   ├── schema.prisma  # 데이터 모델 (Single Source of Truth)
│   │   └── seed.ts        # 초기 데이터
│   ├── uploads/           # 업로드된 이미지 파일
│   └── src/
│       ├── index.ts       # 서버 엔트리 포인트
│       ├── routes/        # API 라우트 (13개 모듈, notification 포함)
│       ├── middleware/     # auth, errorHandler
│       └── lib/           # prisma 싱글톤, mailer (nodemailer)
├── docker-compose.yml     # PostgreSQL (프로덕션용)
├── run_web.sh             # 로컬 개발 자동 실행 스크립트
├── REQUIREMENTS_CHECKLIST.md  # 요구사항 체크리스트
└── architecture.md        # 이 문서
```

## 기술 스택

| 레이어 | 기술 | 버전 |
|--------|------|------|
| 프론트엔드 | React + Vite + TypeScript | React 19, Vite 7 |
| 라우팅 | React Router | v6 |
| 서버 상태 | TanStack Query | v5 |
| 클라이언트 상태 | Zustand | v5 (persist middleware) |
| 스타일링 | Tailwind CSS | v4 |
| 애니메이션 | Framer Motion | - |
| 아이콘 | Lucide React | - |
| 알림 | react-hot-toast | - |
| PWA | vite-plugin-pwa (skipWaiting+clientsClaim) | v1.2.0 |
| 테스트 | Vitest + supertest (161 tests) | v4.0.18 |
| 백엔드 | Express + TypeScript | - |
| ORM | Prisma | v5 (⚠️ v7 사용 금지) |
| DB | PostgreSQL | 로컬: apt 설치, 배포: Render PostgreSQL |
| 인증 | JWT (개발: 퀵 로그인) | - |
| 파일 업로드 | Multer + Cloudinary (배포) | v2.1 |
| 배포 | Render.com (모놀리스) | `deploy/render` 브랜치 |

## 데이터 모델 (16개 테이블)

- **User** — 사용자 (ARTIST / GALLERY / ADMIN)
- **Gallery** — 갤러리 (승인 워크플로우: PENDING → APPROVED / REJECTED)
- **GalleryImage** — 갤러리 이미지 (1:N)
- **Exhibition** — 공모 (승인 워크플로우)
  - `galleryId Int?` — 주관 갤러리. **아트링크(Admin) 주최 공모는 null 일 수 있다**(2026-09-10, 갤러리를 안 끼고 여는 공모).
    갤러리 주최 공모는 항상 값이 있다. 읽는 쪽은 전부 `gallery?.` — 알림은 `exhibitionNotifyTargets`(비면 Admin 전원).
  - `recruitOnly Boolean @default(false)` — **공모만 진행**(수락에서 끝). true 면 자료제출·확정·종료·판매·정산 단계가 없고
    `submissionDeadline` 은 항상 null. 판정은 `lib/exhibitionStage.ts` 한 곳(`assertFullExhibition`).
- **PromoPhoto** — 전시 종료 후 홍보 사진
- **Show** — 전시 (갤러리의 실제 전시/행사, 승인 워크플로우)
- **ShowImage** — 전시 추가 이미지 (1:N)
- **HeroSlide** — 히어로 슬라이드 (Admin 관리)
- **Benefit** — 혜택 (Admin 관리)
- **GalleryOfMonth** — 이달의 갤러리 (자동 만료)
- **Review** — 갤러리 리뷰 (별점, 익명 옵션, 사진, exhibitionId로 공모 연동 — ACCEPTED 지원자만, 공모당 1회)
- **Favorite** — 찜하기 (갤러리/공모/전시)
- **Portfolio** — 아티스트 포트폴리오 (약력 biography, 경력 career[JSON: 아트페어/개인전/단체전], 포트폴리오파일 portfolioFileUrl, 작품사진)
- **PortfolioImage** — 포트폴리오 이미지 (최대 10개)
- **Application** — 공모 지원 (고정 양식: biography 필수, career[JSON], artworkImages[JSON, 1장이상 필수], portfolioFileUrl) — 갤러리별 커스텀 추가정보(customFields) 기능은 제거됨(컬럼만 하위호환 유지)
  - **상태(status)**: 접수(SUBMITTED) / 수락(ACCEPTED) / 거절(REJECTED). **검토중(REVIEWED) 폐지**(기존 데이터는 SUBMITTED로 환원, migration `convert_reviewed_to_submitted`).
  - **전이 규칙**(`PATCH /exhibitions/:id/applications/:appId`): 수락=최종(변경 불가), 거절→수락만 허용(거절→접수 차단), 접수→수락/거절. UI는 수락 시 "수락(확정)" 잠금 배지.
  - **거절 확인**: `rejectionAckedAt` — 작가가 `POST /exhibitions/applications/:appId/acknowledge-rejection` 으로 '확인'해야 본인 지원내역 목록에서 숨김(확인 전엔 거절 카드+확인 버튼 노출). 거절→수락 전환 시 자동 해제.
- **ExhibitionNotice** — 공모 운영 공지사항 (갤러리 작성, 등록 시 수락작가에게 OPERATION_NOTICE 알림)
- **ExhibitionSubmission** — 수락 작가의 전시정보 제출 (출품리스트/작가약력/작가노트 JSON, unique exhibitionId+userId)
- **ArtworkSale** — 전시종료 후 판매작 (artistUserId+artworkIndex, soldPrice 원, unique exhibitionId+artist+index)
- **ArtistSettlement** — 작가별 정산 비율 (galleryRatio %, 작가=100−갤러리, unique exhibitionId+artist)
- **SettlementApproval.snapshot** — 작가가 **응답할 때 본 금액**의 지문. 갤러리가 그 작가 금액을 고치면 어긋나 자동으로 재확인 대상이 된다(`lib/settlementFingerprint.ts`). null=옛 데이터/미응답
- **Exhibition** 상태필드: recruitmentClosed(모집마감), confirmed(확정·작가수정잠금/전시시작일경과시자동), ended(전시종료)
  - **라이프사이클 순서 강제** (오너 한정, Admin은 우회): 모집마감 → 확정 → 전시종료. 확정은 모집마감 후, 전시종료는 확정 후에만 가능. 역순 해제는 뒷 단계부터.
  - ⚠️ **`recruitOnly` 공모는 단계가 모집마감 하나뿐**이다. `PATCH /operations/:id/lifecycle` 이 `confirmed`/`ended` 만 400 으로
    막고 `recruitmentClosed` 는 통과시킨다(라우트 전체를 막으면 모집마감을 못 한다). 화면 스텝퍼(`StatusPanel`)도
    `steps`/`nodes`/`maxAdvance` 로 길이를 바꾼다 — 단계 수를 상수(3·4)로 박아 두지 말 것.
  - ⚠️ `confirmed` 는 전시 시작일이 지나면 **자동 true** 다(`computeConfirmed`). `recruitOnly` 화면에서는 이 값을 보면
    있지도 않은 '전시 확정' 이 뜬다 — `StatusPanel`·`getOperationStage`·`exhibitionStage` 모두 `recruitOnly` 를 먼저 본다.
- **ExhibitionImage** — 공모 다중 사진 (url, order, exhibitionId Cascade). 첫 사진(order 최소)이 대표 `imageUrl`과 동기화. 기존 `imageUrl`만 있던 공모는 상세 GET 시 lazy 백필. 상세 페이지 인라인 관리(추가/삭제(최소1장)/드래그 순서변경, 최대 20장)
  - API: `POST /api/exhibitions/:id/images`, `DELETE /api/exhibitions/:id/images/:imageId`(최소1장 400), `PATCH /api/exhibitions/:id/images/reorder`{orderedIds}
- **지원자 관리**: 공모 상세에서 분리된 별도 페이지 `/exhibitions/:id/applicants` (ApplicantsPage). 연락처(닉네임·전화·이메일)는 지원 시점부터 오너에게 노출(상태 무관). 지원서 PDF 다운로드(지원자별 `공모명_작가명_지원서.pdf` + 전체 ZIP `공모명_지원서.zip`). 기존 CSV 내보내기 제거. (`operationPdf.ts`: downloadApplicationPdf / downloadAllApplicationsZip)
- **찜(Favorite)**: ARTIST 전용 — 갤러리/공모/전시 목록·상세 모든 곳에서 GALLERY·ADMIN 유저는 하트 버튼 미표시
- **Notification** — 인앱 알림 (APPLICATION_STATUS, NEW_APPLICANT, APPROVAL_RESULT, INQUIRY_NEW, INQUIRY_REPLY, NEIGHBOR_FOLLOW, GUESTBOOK_NEW, GUESTBOOK_REPLY 등)
- **Inquiry** — 1:1 문의 (subject, content, reply, status: OPEN/ANSWERED)
- **ApprovalRequest** — 수정 승인 요청
- **Post / PostComment / PostLike** — 커뮤니티(글로벌 게시판). 글마다 anonymous, images[], likeCount/commentCount/viewCount 비정규화.
  `Post.cover?`(대표 사진, 2026-12-10 · CLAUDE.md 96) — 사진이 2장 이상일 때 [등록]/[수정 완료]에서 고른 사진(`lib/postCover.ts pickCover` — 글의 사진 중 하나만, 아니면 null).
  읽을 때는 `postCover`(그 사진이 글에서 빠졌으면 첫 사진) — 목록·홈 칼럼 칸·이 탭의 다른 글·시리즈 표지·공유 미리보기. 글 상세 GET 에는 싣지 않는다(회원만 읽기의 앞부분에서 숨긴 사진이 새지 않게). 마이그레이션 `20261210120000_post_cover`
- **PostCategory** — 커뮤니티 탭(말머리). **Admin 만** 만든다(`name`/`slug`/`order`/`active`/`writeAdminOnly`).
  `writeAdminOnly` 를 켜면 **Admin 만 그 탭에 글을 쓴다**(공지 탭). 읽기는 그대로 공개.
  `Post.categoryId?` 는 `onDelete: SetNull` — **탭을 지워도 글은 안 지운다**(미분류로 내려온다).
  `Post.notice`(공지 배지) 와 `Post.pinnedAt`(고정 시각) 도 Admin 전용. ⚠️ 고정을 Boolean 이 아니라
  **시각**으로 둔 이유 — 고정 글이 여럿일 때 순서가 있어야 한다(최근 고정이 위).
  마이그레이션 `20260904120000_add_community_tabs_and_notice`
- **PostSeries** — 커뮤니티 시리즈(2026-12-07, CLAUDE.md 94). 글쓴이가 자기 글을 묶는다 — `authorId`(Cascade)·`title`(40)·`description`(300)·`@@unique([authorId, title])`.
  `Post.seriesId?`(SetNull — 시리즈를 지워도 글은 남는다)·`Post.seriesOrder?`(정렬 키일 뿐 — 몇 편인지는 읽을 때 센다)·`@@index([seriesId, seriesOrder])` · `PostDraft.seriesId?`(SetNull).
  탭과 무관 · 익명 글은 넣지 않는다. 마이그레이션 `20261207120000_community_series`
- **Follow** — 이웃(단방향 팔로우). `@@unique([followerId, followingId])`
- **Story / StoryLike / StoryComment** — 스토리(작업 사진+짧은 글). visibility PUBLIC(기본, 2026-11-14 부터)|NEIGHBORS(글마다), likeCount/commentCount 비정규화.
  `bg`(글만 소식 바탕색 이름) · `hiddenAt`/`hiddenReason`('ADMIN'|'REPORTS')/`reviewedAt`(내리기·되살리기). 전체공개 소식은 홈 ArtStory 줄의 출처(CLAUDE.md 81)
- **StoryReport** — 소식 신고 `(storyId, reporterId)` unique · reason. 서로 다른 3명이면 소식이 저절로 내려간다(관리자가 되살린 뒤 신고만 센다)
- **StoryMute** — 이 사람 소식 그만 보기 `(userId, mutedUserId)` unique. 내 화면(홈 줄·ArtStory)에서만 빠진다
- **StoryHighlight** — 스토리를 주제별로 묶어 프로필에 영구 보존(인스타 하이라이트). `storyIds Int[]`(담은 순서) · `coverStoryId?` · `isPublic` · `order`.
  ⚠️ `storyIds` 는 **배열이라 FK 가 없다** — 스토리를 지워도 id 가 남으므로 읽을 때 실재하는 것만 센다.
  응답의 `coverImage`/`storyCount` 는 **서버 계산값**(DB 컬럼 아님)
- **GuestbookEntry** — 방명록(작가 홈페이지). secret(비밀글), parentId(방 주인 답글, 1단계)
- **AdBanner** — 광고 배너(Admin 관리). imageUrl/title/linkUrl/active/position. 사이드바 하단 `AdSlot` 노출

## API 엔드포인트 (14개 라우트 모듈)

| 모듈 | 경로 | 주요 기능 |
|------|------|----------|
| auth | /api/auth | 개발 퀵 로그인, 유저 정보, 아바타 변경 |
| hero | /api/hero-slides | 슬라이드 CRUD (Admin) · `PUT /order {ids 전부}`(순서 바꾸기 — 지금 목록과 다르면 409, 2026-12-10) · 새 슬라이드는 맨 끝(`order` 를 안 보내면 최댓값 + 1) · 정렬 `order` → 최근 등록 → id(같은 값끼리도 늘 같은 순서) |
| gallery | /api/galleries | 갤러리 목록(지역/별점/정렬/키워드검색 q=이름·주소·소개)/상세/등록/이미지/상세수정/삭제(Admin)/Instagram연동 |
| exhibition | /api/exhibitions | 공모 목록(지역/유형/별점/키워드검색 q=제목·소개)/상세/등록/지원(+이메일)/내 지원/내 공모/홍보사진/삭제(오너/Admin) |
| show | /api/shows | 전시 목록(지역/상태/키워드검색 q=제목·장소·작가)/상세/등록/수정/삭제/이미지관리/내 전시(GALLERY) |
| review | /api/reviews | 리뷰 CRUD, 별점 자동 계산, 익명, 공모 연동 (GET /reviewable/:galleryId) |
| favorite | /api/favorites | 찜하기 토글 (갤러리/공모/전시) |
| portfolio | /api/portfolio | 포트폴리오 CRUD, 이미지 관리 |
| approval | /api/approvals | 승인 큐 (갤러리/공모/전시), 수정 요청 관리 + 알림 트리거 |
| benefit | /api/benefits | 혜택 CRUD (Admin) |
| galleryOfMonth | /api/gallery-of-month | 이달의 갤러리 (자동 만료) |
| upload | /api/upload | 업로드 (Multer): `/image`(15MB)·`/video`(25MB, 대화 첨부용)·`/file`(20MB, PDF/DOC/HWP/ZIP) |
| notification | /api/notifications | 인앱 알림 (목록/읽음처리/전체읽음/미읽음카운트) |
| inquiry | /api/inquiries | 1:1 문의 (작성/목록/상세/Admin답변). 작성 → 관리자 전원 `INQUIRY_NEW`, 답변 → 작성자 `INQUIRY_REPLY`, 링크는 `/support?inquiry=<id>` |
| admin | /api/admin | (ADMIN 전용) 사용자 검색·역할변경 + 운영 조회: 공모 지원현황/작가 지원이력/갤러리 게시물 |
| kanban | /api/kanban | (ADMIN 전용) 할 일 보드 — 회의 내용·할 일 정리. 보드/항목/댓글 CRUD, 순서 재배치 |
| chat | /api/chats | ArtTalk — 갠톡(1:1)/단톡(공모방). 방 참여 여부로만 권한 판정. 첨부(사진/영상/파일, 우리 저장소만). `GET /:id` 는 **최근 150개**만 주고 `?after=<id>`(폴링, 새 것만)·`?before=<id>`(더 보기)·`?limit=` 지원 — 8초 폴링이 방 전체를 다시 받지 않게(2026-09-04) |
| community | /api/community | 커뮤니티 글로벌 게시판(블라인드식). 글마다 실명/익명, 좋아요·댓글·조회수. `/popular`=홈 인기글. `/column?limit=3`=홈 칼럼 칸(2026-12-10 — 칼럼 탭(규칙 95 판정)에서 고정한 글 먼저(최근 고정이 앞) → 최신 글, 공지 빼고 · 탭이 없거나 숨겼으면 `{tab:null,posts:[]}`). 글 올리기·고치기의 `cover`(대표 사진). `POST :id/view`=조회수 +1(글 화면을 열 때마다 · 비회원 포함 · 글쓴이 본인 제외 — 상세 GET 은 안 센다, 2026-12-06). **Admin 전용**: `categories` CUD(탭) · `:id/pin`(고정) · `:id/notice`(공지). `:id/category`(탭 옮기기)는 **관리자 · 글쓴이**(2026-11-21 — 글쓴이는 쓸 수 있는 탭으로만, 익명 글은 익명 금지 탭으로 못 옮김). **시리즈**(2026-12-07, CLAUDE.md 94): `series/mine` · `POST series` · `GET series/:sid`(공개, 빈 시리즈는 주인·관리자만) · `PATCH series/:sid` · `PUT series/:sid/order {postIds 전부}`(다르면 409) · `POST series/:sid/posts {postIds}` · `DELETE series/:sid/posts/:postId` · `GET series/:sid/candidates?q=` · `DELETE series/:sid`(주인·관리자) · `PATCH :id/series {seriesId\|null}`(글쓴이) · 글 올리기·고치기·작업본의 `seriesId`. ⚠️ `/categories`·`/series…` 는 `/:id` 보다 **먼저** 선언해야 한다 — 뒤에 두면 `parseInt('categories')=NaN` 으로 404 |
| follow | /api/follow | 이웃(단방향 팔로우). 추가 시 상대에게 알림(멱등). 상태 `GET /:userId`(following/팔로워수) |
| stories | /api/stories | ArtStory 소식. `GET /public`(비회원 가능 — `?rail=1` 한 사람당 하나 · `?cursor=`) · `GET /feed?scope=neighbors` · `/user/:id` · 좋아요(알림 `STORY_LIKE` 한 줄)·댓글 · `PATCH /:id/visibility`(주인) · `POST /:id/report` · `PATCH /:id/hidden`(관리자) · `GET /reports`(관리자) · `GET·POST·DELETE /mutes[/:userId]` · 하루 10개. 공개범위 글마다. **하이라이트**: `POST /highlights` · `GET /highlights/:userId`(목록, `coverImage` 포함) · `GET /highlights/:id/stories`(뷰어) · `PATCH·DELETE /highlights/:id` · `POST·DELETE /highlights/:id/stories/:storyId` |
| mentions | /api/mentions | @멘션 자동완성 — **부를 수 있는 사람만**(ArtLink=운영 + 서로 이웃). ⚠️ 전체 회원 검색이 아니다. 저장 검증과 **같은 함수**(`lib/mention.ts` `mentionTargets`)를 쓴다 |
| guestbook | /api/guestbook | 방명록(작가 홈페이지). 공개, 비밀글(본문만 가림), 답글은 방 주인만(1단계) |
| ad | /api/ads | 광고 배너. 공개 GET(활성만) / Admin CRUD. 사이드바 하단 슬롯 |

### Admin 운영 조회 (ADMIN 전용, `backend/src/routes/admin.ts`)

- `GET /admin/exhibitions?q=&galleryId=` — 전체 공모 목록 + 지원자 수
- `GET /admin/exhibitions/:id/applications` — 특정 공모 지원현황(지원자·상태·결정시각·지원서[약력/경력/작품사진/파일]·카운트)
- `GET /admin/users/:id/applications` — 작가 지원 이력(공모/갤러리/상태/지원·결정시각)
- `GET /admin/galleries?q=` — 갤러리 검색(+공모/전시 수)
- `GET /admin/galleries/:id/posts` — 갤러리가 올린 공모+전시 전체(상태 무관)
- `GET /admin/view-stats` — 상세 페이지 조회수 통계 API: `{galleries, exhibitions, shows, totals}` 각 항목 viewCount 내림차순 (Admin 대시보드용, 현재 UI 미연결·테스트 존재)
- **조회수(viewCount)**: 갤러리/공모/전시 상세 `GET /:id` 응답에 `viewCount` 포함. 각 상세 페이지에서 **ADMIN에게만** 배지로 노출(`components/shared/ViewCountBadge`, GalleryDetail/ExhibitionDetail/ShowDetailPage 제목 옆)
  - **공모는 2026-10-05 부터 올린 갤러리도 본다** — `lib/viewCount.ts canSeeExhibitionViews`(Admin 또는 `hostType='GALLERY'` 의 주관 갤러리 주인. 위임 운영 갤러리 ✗).
    그 밖의 사람에게는 공모 응답에서 `viewCount` 를 뺀다(`maskExhibition` — 공개 목록·갤러리 상세의 공모 목록, 공모 상세, 작가 `my-applications`).
    올린 갤러리는 공모 상세의 배지(`ViewCountBadge owner`)와 [내 공모] 카드의 '조회 N'(`my-operation-overview.viewCount`, 볼 수 없으면 null)으로 본다.
    갤러리·전시 상세의 `viewCount` 는 아직 응답에 실린다(화면은 Admin 만).
  - 누적: `lib/viewCount.ts`의 `bumpViewCount`가 상세 조회 시 `viewCount` +1 (best-effort). **관리자·소유자 본인 조회는 집계 제외**. 스키마: Gallery/Exhibition/Show.viewCount Int @default(0) (migration ..._add_view_count)
- `Application.updatedAt`(@updatedAt) 추가로 수락/거절 결정 시각 추적 (migration 20260603000000)
- 지원서 고정 양식 컬럼 추가: Portfolio.career/portfolioFileUrl, Application.biography/career/artworkImages/portfolioFileUrl (migration 20260607060000_artist_profile_fields)
- 공용 컴포넌트: `CareerEditor`(경력 편집), `PortfolioFileInput`(pdf/doc/hwp 업로드), `ApplicationContent`(지원서 표시) — 포트폴리오/지원모달/지원자조회 공유
- 지원 모달 '포트폴리오 불러오기' → `GET /portfolio`로 폼 자동 채움
- **공모 운영 페이지** (migration 20260607080000_exhibition_operation)
  - 접근: 갤러리 오너 / Admin / 수락(ACCEPTED) 작가. API `/api/operations/:id/(access|notices|me|submissions|submissions/:userId)`
  - 공지사항: 오너·Admin 작성, 셋 다 열람
  - 작가 제출: 출품리스트(이미지/제목/크기/재료/년도/가격) · 작가약력(헤더+학력/개인전/단체전/아트페어·옥션/수상) · 작가노트(전체+작품별 상세설명 — 출품작 드롭다운 선택, 한 작품당 1개)
  - 열람 권한: 오너·Admin만 전 작가 열람, **작가 상호 비공개** (submissions는 오너/admin, submissions/:userId는 오너/admin/본인)
  - **임시저장(draft)**: 출품작에 `draft:true` — 필수값이 덜 채워져도 보관되지만 **갤러리·Admin에게 비공개**. 서버에서 일괄 필터(`publicSubmission`/`publishedArtworks`, operation.ts) — 목록·PDF·캡션·정산·독촉 대상 판단·대시보드 카운트(exhibition.ts) 모두 여기서 걸러지고, 대표작 인덱스는 걸러낸 배열 기준 재매핑, draft 작품의 노트 상세설명도 함께 감춤. 정식 [저장] 시 draft 해제(전체 검증+대표작 필수). 프론트 상태 4색(`lib/saveState.ts`): 회색(작성 전 빈 칸, 서버 미전송)/빨강(저장 안 됨)/노랑(임시저장)/초록(저장됨). **대표작 인덱스는 참조 비교 금지** — 전송 목록은 복제본이므로 `repOrdinal()`(빈 칸 제외 서수)로 변환. 저장 기준선은 서버 응답으로 갱신(요청 중 입력 유실 방지), 미저장 이탈 경고 `useUnsavedChanges`(닫기/뒤로가기/앱 내 링크)
  - **정산 입력은 전시 종료 후에만** (`PUT /settlement`에서 차단) — 종료 전엔 작가가 출품 목록을 고칠 수 있어 위치 기반 `artworkIndex`가 어긋난다. 작가 열람용 `/my-settlement`도 갤러리와 같은 draft 제외 목록으로 계산(프레임 일치)
  - PDF: 인쇄 기반 A4 화면(`OperationPrintPage`), 파일명 `[공모명]_[작가명]_[문서종류]` 자동 제안
  - 전체 PDF 일괄 ZIP: 클라이언트(jsPDF+html2canvas+JSZip, `lib/operationPdf.ts`), `[공모명]_전체제출물.zip`
  - **엽서 대표작** (migration 20260608120000_submission_representative_index): 수락 작가가 본인 출품작 중 1점 선택(`representativeIndex`, 범위 밖은 서버에서 null). `PUT /me` 저장, submissions/readonly에 '엽서 대표작' 뱃지. UI `RepresentativeSelector`(OperationPage)
  - **작품 원본 일괄 다운로드(ZIP)**: 갤러리·Admin이 전 출품작 이미지를 캔버스로 **jpg 변환** 후 ZIP. 파일명 `작가명_제목_크기_재료_년도_가격.jpg`(중복 시 `_2`…). `downloadAllArtworkImagesZip` (`lib/operationPdf.ts`)
  - **캡션 HWP(한글)**: `GET /api/operations/:id/caption.hwp`(오너/Admin). 원본 양식 템플릿(`backend/assets/caption-template.hwp`)을 베이스로 CFB 컨테이너는 그대로 두고 BodyText/Section0의 표 셀 텍스트만 교체(채움=가변 길이+PARA_HEADER 글자수 갱신, 빈칸=같은 길이 공백). 재압축은 유효 deflate 빈 블록 패딩으로 정확 길이 맞춰 섹터 제자리 덮어쓰기+디렉터리 크기 갱신(`backend/src/lib/captionHwp.ts`, cfb 라이브러리 미사용). 한 칸=한 작품(제목/크기/재료/년도+가격, **작가명 미표기**), 최대 96작품. 파일명 `[공모명]_작품캡션.hwp`
  - **제출물 저장 검증**: 작가 전시정보 저장 시 캡션 필수항목(각 출품작 제목/크기/재료/년도/가격)이 비면 차단 + 미입력 항목 팝업(OperationPage `handleSave`/`collectMissing`)
- **공모 상태/정산** (migration 20260607100000_exhibition_lifecycle_settlement)
  - 갤러리·Admin: 운영 페이지 상단 [모집마감]/[확정]/[전시종료] 토글(재오픈 가능). API `PATCH /api/operations/:id/lifecycle`
  - 모집마감/종료 → `GET /exhibitions` 목록·지원에서 제외. 확정(또는 전시 시작일 경과) → 작가 `PUT /me` 잠금
  - 전시종료 → 정산: 작가별 출품작 판매체크+판매가(원), 갤러리비율 입력(작가 자동). API `GET/PUT /api/operations/:id/settlement`
  - 정산 PDF: 작가별/전체 (`downloadArtistSettlementPdf`, `downloadOverallSettlementPdf`). method 지정 시 라벨 "현금/카드 정산서". R2 이미지는 `proxied()`로 동일출처 프록시 경유(캔버스 taint 방지 → PDF에 작품사진 정상 표시)
  - **정산 2단계 승인제** (migration 20260614141021 settledAt, 20260615 settlement_approval):
    - `SettlementApproval{exhibitionId,artistUserId,status PENDING|APPROVED|ISSUE,comment,snapshot}` + `Exhibition.settlementRequestedAt`
    - 흐름: 갤러리 [정산 확인 요청]`POST .../settlement/request`(재확인 대상만 PENDING 생성+알림 SETTLEMENT_CONFIRM_REQUEST) → 작가 `POST .../settlement/respond`{approve|comment}(수락 APPROVED / 문제 ISSUE+코멘트→오너 알림 SETTLEMENT_ISSUE) → 전원 APPROVED여야 `POST .../settlement/complete`(settledAt) 가능
    - 요청 중에도 `PUT settlement` **수정 가능**(2026-08-17, 이전엔 403 잠금). [요청 취소]`.../settlement/request/cancel`는 정산을 작가들에게서 통째로 다시 감출 때만
    - `my-settlement`: **요청중 또는 완료 시** 작가에게 공개(+myApproval). `GET settlement`: artist별 approval + allApproved
    - 프론트: 갤러리 정산섹션 OPEN[정산저장|정산확인요청]/REQUESTED[요청취소|정산완료(전원수락시활성)]+작가별 수락/문제뱃지+코멘트, 작가 [수락]/[문제제기+코멘트]
  - **부분 재확인 — 금액이 바뀐 작가만 다시 묻는다** (2026-08-17, migration 20260817120000_add_settlement_approval_snapshot):
    - 왜: 예전엔 [요청 취소]가 `settlementApproval` 을 통째로 지워서, **한 명이 문제를 제기하면 전원이 다시 확인**해야 했다. 18명짜리 단체전(실데이터)에서 1명 때문에 17명을 다시 붙잡는 셈이라 실무에서 못 쓴다
    - 지문(`backend/src/lib/settlementFingerprint.ts`): 작가별 `r{비율}|{작품index}:{판매가}:{결제수단},…`. 응답 시 `SettlementApproval.snapshot` 에 저장. **`ArtworkSale.title` 은 넣지 않는다** — 화면 제목은 작가 출품목록에서 오고 이 컬럼은 판매 당시 스냅샷이라, 넣으면 금액이 그대로인데도 멀쩡한 수락이 풀린다. `findMany` 순서를 믿지 말고 반드시 index 정렬 후 생성
    - **요청을 유지한 채 그 작가만 고쳐 보낸다** — `PUT settlement` 의 요청 중 403 잠금을 없앴다. 예전엔 수정 경로가 [요청 취소]뿐이라, 한 명을 고치려면 요청 전체를 내려야 했고 **아직 검토 중이던 작가의 화면까지 닫혔다**(`my-settlement` 가 requested:false 로 비공개). 지금은 저장만 하면 끝
    - `PUT settlement`: 저장 후 지문이 어긋난 작가만 `PENDING`(+comment/snapshot null)로 되돌리고, **요청이 열려 있으면 그 작가에게만** 재확인 알림(`SETTLEMENT_CONFIRM_REQUEST`, "…수정되었습니다"). `{resetCount, notified}` 반환. **관리자가 요청 중 금액을 고쳐도 여기서 자동으로 풀린다** — 예전엔 작가가 못 본 금액으로 완료될 수 있었다
    - ⚠️ **낙관적 동시성**: 갤러리가 검토 중에 고칠 수 있게 되면서, 작가가 **옛 화면을 띄워둔 채 수락**하면 본 적 없는 금액에 동의한 기록이 남는다. `GET my-settlement` 이 현재 지문(`fingerprint`)을 함께 내려주고, `POST settlement/respond` 가 그걸 되돌려받아 대조 → 불일치면 **409**(프론트는 409에서 `['operation-my-settlement']` invalidate 해 최신 금액을 다시 그린다). 지문을 안 보내는 옛 클라이언트는 통과(하위호환)
    - `POST .../settlement/request/artist/:artistUserId`: **그 작가만** PENDING 으로 되돌리고(코멘트도 지움) 알림. 금액을 고칠 게 없는데 ISSUE 가 남은 경우(작가가 잘못 봤거나 전화로 이미 풀린 경우)의 출구 — 없으면 전원 수락이 안 돼 정산을 못 끝내고 결국 요청 전체를 내렸다 올려야 한다. 화면에선 **요청 중인 모든 작가 카드**에 [이 작가에게 다시 확인 요청] (상태별로 감췄더니 금액을 고쳐 PENDING 이 된 순간 버튼이 사라져 다시 보낼 길이 없었다). 수락 작가 검증(임의 id 주입 차단), 요청 전이면 400
    - `request/cancel`: 승인 기록을 **지우지 않고** `settlementRequestedAt` 만 해제(`keptCount` 반환)
    - `settlement/request`: `APPROVED && snapshot 일치` 인 작가는 건너뛰고(=수락 유지), 나머지(미응답·ISSUE·금액변경)만 PENDING 재생성 + **그들에게만 알림**. `{requestedCount, keptCount}` 반환. ISSUE 는 금액이 그대로여도 다시 묻는다(그 상태로는 어차피 완료 불가). 수락 취소된 작가 행은 이때 정리
    - `settlement/complete`: 전원 APPROVED 게이트에 더해 **지문 일치까지 확인**(PUT 을 우회한 직접 수정 방어). 어긋나면 400
    - ⚠️ **보내는 버튼은 화면 값을 먼저 저장한다** ([정산 확인 요청], [이 작가에게 다시 확인 요청]). 저장을 안 했더니 ①작가에게 **옛 금액**이 그대로 갔고 ②invalidate→refetch 가 입력 중이던 값을 **조용히 되돌렸다**(실측 재현). 저장 응답의 `resetIds` 로 그 작가가 이미 알림을 받았는지 보고 재요청을 건너뛴다(알림 2번 방지). 값을 확정/철회하는 [정산 완료]·[요청 취소]는 반대로 **미저장이면 막는다**(옛 금액으로 확정되거나 입력이 사라진다). 미저장 여부는 `lib/settlement.ts` 의 `settlementFormSignature` 로 화면 값 ↔ 서버 값 지문 비교, 화면엔 '저장 안 된 변경 있음' 배지
    - 회귀 테스트: `operation.test.ts > 정산 부분 재확인`(14), `settlement-fingerprint.test.ts`(8), `frontend/src/__tests__/settlement.test.ts`(15), E2E `e2e/_settle.mjs`(브라우저 42항목)
  - **무응답 자동 수락 (3일)** (2026-08-17, migration 20260817140000, `lib/settlementDeadline.ts`):
    - 확인 요청 후 작가가 3일간 응답하지 않으면 수락으로 처리. 응답이 없어 정산이 무기한 멈추는 걸 막는다
    - 기준은 공모의 `settlementRequestedAt` 이 아니라 **작가별 `SettlementApproval.askedAt`** — 부분 재확인 때문에 작가마다 물어본 시점이 다르다. PENDING 을 만드는 **모든 경로**에서 새로 찍는다(최초 요청 / 작가별 재요청 / 금액 수정으로 인한 초기화) = **기한이 다시 시작된다**
    - ⚠️ 특히 **금액 수정 시 연장**이 핵심 — 안 그러면 마감 직전에 금액을 바꿔놓고 자동 수락시키는 게 가능하다
    - ⚠️ **ISSUE 는 절대 자동 수락하지 않는다**. 명시적으로 이의를 낸 사람을 침묵으로 간주하는 건 취지와 정반대
    - 자동 수락 시 `autoApprovedAt` 기록 — 사람이 누른 수락과 반드시 구분(다툼 시 유일한 근거). 화면에도 '자동 수락' 회색 배지. **지문(snapshot)도 함께 써야 한다** — 안 쓰면 곧바로 '확인 이후 변경'으로 잡혀 완료가 400
    - 기한은 **KST 달력 3일**(`endOfTodayKstAsUtc(askedAt) + 3일`). 72시간으로 하면 밤에 보낸 요청이 하루를 손해 본다 — 돈 판정은 작가에게 유리한 쪽으로
    - 별도 스케줄러 없이 **정산 화면 조회/완료 시 훑는다**(`autoApproveOverdue`, 알림 TTL 정리와 같은 방식). best-effort — 실패해도 조회·완료는 진행
    - 고지: 확인 요청 알림 3종 모두에 "3일간 응답이 없으면 자동 수락" 문구, 작가 화면에 기한 날짜, 갤러리 카드에 작가별 기한. 자동 수락되면 작가에게 알림
    - ⚠️ **소급 적용하지 않는다** — 배포 시점의 기존 PENDING 행은 `askedAt` 이 NULL 이라 영원히 자동 수락되지 않는다. 안내를 받은 적 없는 사람에게 침묵=동의를 적용할 수 없기 때문. 기존 건은 갤러리가 [이 작가에게 다시 확인 요청]을 눌러야 기한이 시작되고, 그때 안내가 함께 나간다
    - 회귀: `settlement-deadline.test.ts`(12, KST 경계 실측), `operation.test.ts > 무응답 자동 수락`(11), E2E `e2e/_autoapprove2.mjs`(10)
  - **작가용 정산서 PDF 는 갤러리 몫 금액을 찍지 않는다** (2026-08-17): `downloadArtistSettlementPdf(…, { forArtist: true })` → `artistSettlementHtml` 의 `hideGalleryAmount`. 화면(`MyArtistSettlementSection`)은 원래부터 판매합계·비율·내 정산액만 보여주는데 PDF 만 '갤러리 정산' 줄을 인쇄해 어긋나 있었다. **갤러리가 받는 작가별/전체 정산서는 그대로**(운영 기록에서 자기 몫이 사라지면 안 된다). 정보 은닉이 아니라 서식 규칙 — 판매합계·비율이 남으니 갤러리 몫은 뺄셈으로 나온다. 회귀 `frontend/src/__tests__/settlementPdf.test.ts`(6)
  - **정산 섹션 컴포넌트 공용화 + 작가별 접기/열기** (2026-08-17):
    - `components/operation/SettlementSection.tsx` 한 벌을 `OperationPage`(신규)·`OperationClassicPage`(클래식)가 공유(`className` 만 다름). 예전엔 같은 코드가 두 파일에 복붙돼 있어 **돈 계산이 한쪽만 조용히 틀어질 수 있었다**
    - 계산·표기는 `lib/settlement.ts`(`won`/`artistTotals`/`initialOpenArtistIds`)로 분리 — 컴포넌트 파일이 함수를 함께 export 하면 Vite fast-refresh 가 편집 중 입력을 날린다
    - 기본 접힘. 예외 둘: **작가 2명 이하**(개인전에서 매번 한 번 더 누르게 하지 않는다), **ISSUE 작가**(갤러리가 지금 봐야 할 사람). 접힌 줄엔 상태배지·판매점수·작가지급액만. 실측 18명 기준 문서 높이 16015px → 2807px
    - ⚠️ `truncate` 는 **min-content 를 줄이지 않는다** — `overflow:hidden` 은 flex 자동 최소치의 '바닥'만 없앨 뿐이라, min-content 로 크기가 정해지는 grid 트랙 안에서는 nowrap 텍스트가 폭을 그대로 밀어낸다. `OperationPage` 의 grid 아이템에 `min-w-0` 을 **하나라도 빼먹으면** 375px 에서 가로 스크롤이 생긴다(실측 447px). 모바일에선 토글이 한 줄을 다 쓰고 PDF 버튼이 아래로 내려간다 — 한 줄에 다 넣었더니 이름이 '한' 한 글자로 뭉개졌다
- **공개 모집공고 [모집 중 / 마감된 공고] 탭** (2026-08-17, `GET /exhibitions?scope=open|closed`):
  - 마감되면 목록에서 통째로 사라져 화면이 비었다(실측 노출 4 / 숨김 6). 지원자 19명이 붙었던 공모도 흔적이 없어 갤러리가 뭘 해왔는지 알 수 없었다. `scope=closed` 는 **수동 모집마감 · 전시종료 · 마감일 경과** 를 모은다(최근 마감순). 기본은 `open`, 알 수 없는 값도 `open`(기본이 숨김)
  - ⚠️ **`status: 'APPROVED'` 는 두 scope 모두에 항상 걸린다** — 심사중·반려·탈퇴가 '마감된 공고'로 새면 남의 미승인 공모를 공개하는 셈이다(CLAUDE.md 23 과 같은 사고). 검색어(`q`)가 있으면 기존 코드가 `where.OR` 를 `AND` 로 감싸므로 scope 조건이 유지된다 — 여기를 고칠 땐 반드시 같이 확인할 것
  - ⚠️ **상세의 지원 차단은 마감일만 보면 안 된다.** `ExhibitionDetailPage` 의 `isExpired` 가 `dday < 0` 뿐이라, **마감일이 남은 채 수동 마감/전시종료된 공고**에 [지원하기]가 그대로 떴다. 목록에 안 보일 땐 드러나지 않다가 이 탭이 생기며 도달 가능해졌다 → `recruitmentClosed`/`ended` 포함으로 확장(`?apply=1` 자동 오픈 경로도 동일). 서버 `POST /:id/apply` 는 상태·수동마감·전시종료·마감일 **4중**으로 이미 막고 있어 새도 지원은 안 되지만, 눌러보고 400 을 받는 화면을 만들지 않는다
  - 카드는 D-day 대신 `마감` 배지 + 흐리게. 상세는 계속 열람 가능(기록·갤러리 신뢰도). 탭은 URL(`?scope=closed`)에 실어 뒤로가기·공유에서 유지
  - 회귀: `exhibition-closed-scope.test.ts`(11 — 미승인 누출·검색 결합·지원 차단), E2E `e2e/_closedlist.mjs`(18)
- **정산 완료 후 공모 취급** (2026-08-17):
  - 공고는 살아 있고 **잠긴다** — 상세/운영 페이지 열람·정산 PDF 는 그대로, 공지·제출자료·정산·단계 변경은 403(Admin 예외). 공개 목록에는 전시종료 때 이미 `recruitmentClosed` 로 빠져 있어 정산 완료가 추가로 하는 일은 없다. `settledAt` 을 되돌리는 API 는 없다(완료 모달에도 '되돌릴 수 없습니다')
  - ⚠️ **삭제 차단**(`DELETE /exhibitions/:id`) — cascade 가 `ArtworkSale`·`ArtistSettlement`·`SettlementApproval`·`ExhibitionSubmission` 까지 지운다. 합의가 끝난 금전 기록이라 버튼 한 번에 사라지면 다툼 시 근거가 없다. 갤러리 400, **Admin 은 허용**(잘못 만든 데이터 정리용). 회귀 `exhibition-extended.test.ts`
  - **마이페이지 내 공모 = [진행중인 공모] / [종료된 공모] 탭** — 예전엔 `신규 운영 보기 / 기존 목록 보기`(같은 목록의 렌더링 두 벌) 였는데, 한쪽만 뒤처지고(단계 배지·다음 할 일이 신규에만 있었다) 끝난 공모가 계속 쌓였다. 렌더링은 운영 허브 한 벌로 통일하고 토글 자리를 필터로 바꿨다. **종료 = `settledAt`**(전시종료는 정산이 남아 할 일이 있으므로 진행중). 종료 탭은 최근 마감순, 카드에서 [추가 질문]·[삭제] 를 감춘다(서버가 막는 동작이라 눌러보고 실패하게 두지 않는다). 필터는 localStorage 에 **저장하지 않는다** — 다음에 열었을 때 종료 탭이 떠 있으면 "공모가 다 사라졌다"로 읽힌다
  - **Admin 운영 조회(마이페이지 > 운영 조회 > 공모 지원현황)도 같은 분리** — `GET /admin/exhibitions` 가 `ended`·`settledAt` 을 함께 내려주고 화면에서 [진행중인 공모 / 종료된 공모] 로 나눈다. **기준은 갤러리 쪽과 같아야 한다**(종료 = `settledAt`) — 갈리면 두 화면의 숫자가 달라진다. 목록 줄에 `정산 단계`(주황)·`정산 완료`(초록) 배지. 검색 결과 안에서 나눈다. ⚠️ 응답에서 두 필드가 빠지면 화면이 **에러 없이 전부 진행중으로** 보인다 — 회귀 `admin-oversight.test.ts`
  - **진행 단계 스텝퍼에 4번째 '정산 완료'** (`components/operation/StatusPanel.tsx`, 두 운영 뷰 공용) — 예전엔 전시종료에서 끝나 완전히 마감됐는지 알 수 없었다. ⚠️ 앞 3단계와 달리 **버튼으로 넘어가는 단계가 아니다**(작가 확인을 거쳐야 함). `LIFECYCLE_STEPS`(버튼용 3개)와 `STEP_NODES`(표시용 4개)를 분리해 둔 이유 — 합치면 [다음 단계로]가 정산을 건너뛰고 마감시킨다. 마감 시 초록 체크 + [🔒 마감됨] 배지
- **ArtLook** (`frontend/public/artlook/` 정적 페이지, 구 poc/frameit) — 작품 액자·전시공간 목업 합성(클라이언트 Canvas). 운영페이지 정산 섹션 [ArtLook으로 홍보 이미지 만들기]가 판매작을 `localStorage 'artlook:works'`([{url,title,artist,exhibition}])로 넘겨 `/artlook/index.html` 새 탭으로 염. 다운로드 파일명 `작가_작품명_공모명_판매작.png`. 첨부 없음(판매작만). 운영(R2 외부도메인) 이미지는 캔버스 taint 방지 위해 `GET /api/upload/image-proxy?url=`(R2_PUBLIC_URL 화이트리스트, SSRF가드)로 동일출처 중계
- **ArtLook 진입 경로 2개** (2026-08-15): ① 운영페이지 정산 > 판매작 홍보 ② 마이페이지 > 포트폴리오 > [액자에 걸어보기]. (→ 지금은 ② 가 마이페이지 [ArtLook] 탭(iframe, 화면 전체)이다 — 맨 아래 「ArtLook(액자 걸기) 화면 개편 (2026-10-04)」)
  핸드오프는 `frontend/src/lib/artlook.ts` 로 공용화했고, payload 에 `kind`('sold'|'portfolio')를 실어
  **파일명에서 '판매작' 접미사를 판매작에만** 붙인다(포트폴리오 작품에 붙으면 사실과 다르다). `kind` 없는 옛 payload 는 판매작으로 본다.
  작품 카드는 네 모서리(캡션·삭제·공개토글·좋아요)가 이미 차 있어 카드마다 버튼을 얹지 않고 **섹션 헤더에 하나** 두고 전체를 넘긴다 — 고르는 건 ArtLook 안에서.
  ⚠️ 호출부는 **3곳**이다 — `MyPage`, `OperationPage`, 그리고 **`OperationClassicPage`**(클래식 뷰). 클래식 쪽을 빼먹으면
  갤러리가 어떤 뷰를 쓰느냐에 따라 `kind` 가 실리거나 안 실려 **에러 없이 조용히** 파일명만 달라진다(실제로 그랬다).
  `lib/artlook.ts` 밖에서 `localStorage.setItem('artlook:works', ...)` 를 직접 쓰지 말 것.
- **ArtLook 워터마크** (2026-08-15): 출력 우하단에 `ArtLink` 워드마크. **항상 켜짐(끌 수 없음)** —
  두 진입 경로 모두 적용된다. 체크박스는 없앴다: 이 도구를 무료로 여는 목적 자체가 작가 유입이라
  워터마크가 곧 노출 경로다. 미리보기에도 같이 그린다(저장 후 발견하면 배신감). 벽이 17종이라 밝기 편차가 커서
  **놓일 자리 배경을 캔버스에서 읽어 글자색을 뒤집는다**(밝으면 검정+흰 그림자, 어두우면 흰색+검은 그림자). 빨강 `Link` 는 유지.
  ⚠️ 캔버스에 글자를 그리기 전 `document.fonts.ready` 를 기다린다 — 없으면 Pretendard 대신 시스템 글꼴로 찍힌다(포트폴리오 PDF와 같은 함정).
  ⚠️ 로컬에서 작품이 안 뜨면 `backend/.env` 의 `R2_PUBLIC_URL` 누락이다. ArtLook 은 캔버스 taint 를 피하려고 R2 이미지를 동일출처 프록시로 받는데, 그 값이 없으면 프록시가 400 을 낸다.
- **ArtLook 장면(Scene) 모드** (2026-08-30, `public/artlook/scene.js` + `scenes/scenes.json` + `author.html`):
  [4 · 배경]의 [기본 벽 | 장면] 토글. **장면** = Flux 로 사전 생성한 *빈 액자가 걸린 방* 사진에
  원본 작품을 **원근 워프**해 끼우는 방식. 액자를 그리지 않고 사진에서 가져오므로 CG 티가 없다.
  - 파이프라인: `buildInsert`(매트+작품 contain+베벨+안쪽그림자) → `boxFaces`(입체 — 뒷면/앞면/옆면)
    → 2겹 그림자 → 옆면 `warp` → 앞면 `warp`(WebGL2 역호모그래피, 밉맵·이방성·fwidth AA)
    → `occlusion`(multiply) → `reflection`(screen) → `foreground`(작품 앞을 가리는 화분·의자).
    **전경은 반드시 마지막** — 순서가 바뀌면 가려진다.
  - **입체(2026-08-30)**: 작품을 벽에서 떠 있는 상자로 본다. `depth`(기본 0.030=짧은 변 대비)·
    `view`(시선 오프셋 `[0.58,0.32]` — **빛을 받는 왼쪽·위 면이 보이게**)로 앞면을 밀고 키워
    옆면을 드러낸다. 옆면 텍스처는 `edgeStrip()`(판 가장자리 픽셀 띠, 폭은 **실제 두께만큼**,
    바깥 `inset` 만큼 건너뜀) + 앞→벽 낙차 + 경계 그늘 선. 액자에는 옆면을 만들지 않고
    (`depth:0`) 몰딩 프로파일이 두께를 낸다. `opening` 장면도 두께 없음(사진 액자가 이미 갖고 있다).
  - **액자 몰딩 조명(2026-08-30, `shadeFrameProfile`)**: 사진 액자는 스튜디오 확산광으로 찍혀
    네 변이 같은 밝기라 그대로 걸면 인쇄한 띠로 보인다. 살을 **세 면**(바깥 모따기 18% /
    앞면 56% / 안쪽 사면 26%)으로 보고 장면 `lightDir` 로 다시 비춘다. 코너는 마이터라
    `mitreBand()` 사다리꼴로 클립. 안쪽 사면은 **폐색 지배**(기본 그늘 .58, 방향 진폭 .22)라
    빛을 향한 변에서도 어둡다 — 이게 '작품이 액자 뒤에 있다'는 유일한 신호(`rebateShadow`).
    절차적 액자도 같은 모델(`planeOf()` 가 `lightDir` 로 `PLANE_AMP` 를 회전).
  - **합성 해상도(2026-08-30 4차)**: 출력보다 `SUPERSAMPLE`(1.6)배 큰 오프스크린
    (`stageCanvas`)에서 마스크·그림자·워프·워터마크를 전부 계산하고 `finish()` 가 **한 번만**
    내린다. 벽 배율은 그대로다(`maxSrcScale`에 SS 를 곱해 넘긴다) — 좋아지는 건 그림자 계조와
    글자·대각 경계. 화면에 넘기는 좌표는 `toOut`/`artlookProbe(…,SS)` 로 출력 좌표로 되돌린다.
  - **그림자는 세 겹**: 넓은 반그림자(0.160/0.065) · 투영(0.050/0.170) · 접지(0.014/0.140).
    두 겹일 때 감쇠 꼬리가 골든보다 일찍 죽었다(폭 8% 지점 0.02~0.06 vs 0.10~0.12).
  - **코너 폐색 + 비네팅(2026-08-30 5차)**: 골든의 살은 길이 방향으로 8.5~104% 흔들리는데
    (양 끝이 어둡다 = 마이터 코너 폐색) 우리는 3% 로 균일했다. `composeScene` 이 **화면
    좌표**에서 조각 네 모서리에 곱연산 폐색(`cornerAO`)을 걸고, `sceneVignette` 이 화면
    전체에 렌즈 비네팅을 건다. ⚠️ 판(plate)에만 걸면 판 경계에서 벽과 어긋나 **검은 테**가
    생긴다(실측 벽 228 / 판 147). 조각 배치도 정중앙이 아니라 살짝 위(`fitScene` 0.485).
  - **디버그 마스크**: `/artlook/index.html?debug=1` → `window.__artlookDebug(override)` 가
    outer/front/bevel/mat/opening 마스크와 접지·투영·반그림자 레이어, BEFORE/AFTER 를 준다.
    마스크는 **본 렌더와 같은 quad 로 워프**하므로 화면과 정확히 겹친다.
    하니스 `scratchpad/vt/masks.mjs` + `masksheet.py`.
  - **그림자(2026-08-30)**: 캐스터를 캔버스 밖(−2W)에 두고 `shadowOffsetX` 로 **그림자만** 끌어온다.
    본 캔버스에 바로 `fill()` 하면 quad 가 통짜 검정이 되어 조각 둘레에 검은 테가 생기고,
    파내기로 지우면 반대로 밝은 테가 생긴다(둘 다 실측으로 확인).
  - **매트(2026-08-30)**: 색면이 아니라 **두께 있는 종이판**으로 그린다 —
    `matPaper`(평균 보존 직조 결) → `shadeMatSurface`(세로 지배 방향광) →
    `frameShadowOnMat`(액자가 드리우는 그림자) → 작품 → `matOpeningBevel`(45° 코어 사면).
    액자↔작품 틈은 **다섯 마디**(앞면 → 급락 → 회복 → 밝은 립 → 작품 위 그림자).
  - **벽 명암 LOD**: 장면 사진 크기와 무관하게 ≈11텍셀로 뭉갠다(고정 5단계는 큰 사진에서
    벽돌 줄눈이 작품에 비쳤다 — 스톤 20% 유출).
  - **`lightDir` 은 사진에서 측정**(`scratchpad/vt/lightdir.py`). 손으로 적은 값이 실제와
    반대인 장면이 11개 중 10개였다. 단, 세로는 항상 위로 보정(바닥 반사 때문).
  - **벽 진정(`wallCalm`, 2026-08-30 3차)**: 배경의 결만 죽이고 조명 낙차는 남긴다 —
    같은 사진의 **흐린 판을 알파로 덮는다**(`원본×(1−c)+흐림×c`). 반드시 화면 전체에 균일하게
    (액자 둘레만 흐리면 그게 마스크 테다). 세기는 `scratchpad/vt/wallcalm.py` 로 **재서** 넣는다
    (평평한 벽 목표 3.3 / 실내 사진 4.0 — 방은 가구까지 흐려지면 가짜 아웃포커스가 된다).
    최종 세기는 `calmtune.py` 가 **렌더 결과를 보고** 2.5~4.5 밴드 안으로 되먹임 조정한다.
  - **액자 색 보정(`FRAME_GRADE`, 2026-08-30 3차)**: 우리 액자는 실물보다 채도가 2.5배 높았다
    (오크 60.4 ↔ FrameIt 24.5, 골드 97.3 ↔ 36.1 — 'plastic wood'의 정체).
    재질별 [채도, 밝기]를 **로드 때 한 번 구워** 둔다(hex 색 + 텍스처 이미지 **둘 다**).
  - **사진 액자 기하 대칭**: 개구부가 치우쳐 있었다(오크 위 119/아래 91 = 26.7%).
    `frontend/scripts/symmetrize-photo-frames.py` 가 개구부를 고정하고 바깥을 깎아 맞춘다(멱등).
  - **화질 회귀**: `scratchpad/vt/` — FrameIt 결과물을 골든으로 고정하고 keyline·rebate·
    rail_span·dir_tb·contact·recover·aspect 7지표(`run.py`) + 매트 4지표(`mat.py`) +
    존재감 7지표(`presence.py` — 조각 면적·벽 소란도·디테일비·대비비·살 채도·색온도·살 대칭) +
    작품 보존 4지표(`artpreserve.py` — 원본 파일과 직접 대조) + 벽무늬 유출(`leak.py`)을
    같은 코드로 잰다. 전수 스윕은 `sweepcheck.py frames|scenes`. 액자·매트·배경 변경 시 필수.
  - **장면 15종**: 매크로 벽 텍스처 8 + 인테리어 7. (스톤·그레이브릭은 2026-08-31 제거)
  - **조명(2026-08-31, `applyStudioLight`)**: [3 · 조명]은 **강도 0~100 슬라이더 하나**(0=없음).
    종류(없음/스포트/소프트)와 옛 라이팅맵 9-slice(`drawLightMap`)는 제거 —
    ⚠️ 그 코드는 **장면 분기에서 호출조차 되지 않아** 무엇을 골라도 화면이 그대로였다.
    합성이 끝난 **화면 전체**에 곱연산 두 겹 + 벽에만 닿는 밝힘 한 겹:
    ① 낙차(주역) — 장면의 `lightDir` 쪽으로 편심을 준 타원 그라디언트. 안쪽 반경이 조각
    네 귀퉁이를 덮으므로 작품은 배율 1(마스크가 아니라 **기하**로 보호 → 경계 테 없음).
    타원은 **광원 축에 수직**으로 늘인다(`aniso` 0.72). ② 물듦 — `sceneLightColor`(장면 사진의
    밝은 10% 색, 편차 상한 30레벨)를 화면 전체에 곱연산(soft-light 금지: 검정이 들린다).
    ③ 빛자국 — 조각 **바깥**(변 기준 1.68배)에만 `screen`.
    강도 100 실측: 작품 dE 0.7~2.8 · 채도비 0.90~1.00 · 그늘 쪽 구석 0.67~0.70 · 방향성 1.42~1.49.
    회귀 `scratchpad/vt/light.mjs` + `lightcheck.py`, 레퍼런스 분석 `lightref.py`.
  - **매트는 캔버스 랩만 빼고 전 스타일**(2026-08-31). 플로터는 **플로트 마운트** —
    [몰딩] → [갭] → [매트 보드] → [보드 위에 떠서 그림자를 드리우는 작품]. 개구부 사면은 없다.
    캔버스 랩은 액자가 없어 매트를 받칠 것이 없다(비활성 + 이유 표시). 액자 이름의 '(사진)' 제거.
  - 셰이더가 **장면사진의 같은 자리 밝기를 읽어 작품에 곱한다**(`wallAmt`) + 그레인 매칭.
    방의 조명 낙차가 작품 위로 이어지지 않으면 작품만 균일하게 떠 보인다(=붙여넣은 티).
  - 자리 지정 둘: `opening`(액자 구멍 4점 — 매트가 비율차를 먹는다, **드래그·휠 잠금**) /
    `region`(액자 없이 캔버스만 — 작품 비율 그대로, `regionCm`+`sizeText` 로 **실제 cm 스케일**).
  - **크기는 실제 크기 하나뿐**(2026-08-31): `sizeText` 를 압축 없이 벽 대비 실제 비율로 건다.
    실측(흰 벽돌 163×154cm): 4호 5.7% · 10호 14.8% · 30호 43.6% · 100호 44%(영역 상한).
    모드 토글·크기 안내문은 제거. 작아 보이면 자동 프레이밍이 **카메라를 당겨** 채운다
    (실치수를 아는 작품엔 `gain` 을 쓰지 않는다 — 비례가 거짓말이 되므로).
  - **자동 프레이밍은 '화면에서 차지하는 면적'이 목표**(`u.frameArea`, 기본 0.44 — 2026-08-30 3차).
    예전엔 작품 **높이**의 52% 였는데 세로 작품이면 면적은 21% 뿐이라 액자가 주인공이 못 됐다
    (실측 중앙값 16.9%, FrameIt Pro 44.1%). 키우는 순서: ①`placeInRegion` 의 `gain` 으로
    **영역 안에서**(화질 손실 0) ②모자란 만큼만 카메라를 당긴다. `gain` 은 실제 크기 모드에선
    쓰지 않고(정직한 치수), 사용자 조절(`scale`)과도 별개 축이다.
    확대 상한 `maxSrcScale`(1.15배) — 그 이상은 배경이 뭉개진다.
  - **출력 해상도는 장면 원본의 1/`SCENE_HEADROOM`(1.6)**, 최소 1080(`compose()`).
    원본 크기 그대로 뽑으면 `zoom×(출력/원본)≤1.15` 때문에 **확대 한도가 1.15배**뿐이라
    액자를 키울 수 없었다. 2600px 벽 → 1625px 출력이면 같은 화질 보증 아래 1.84배까지 당긴다.
    비율은 1:1 기본, '원본'은 제거.
  - **작품이 안 넘어오면 데모 작품(`demo/*.jpg`, 절차적 생성)** 을 띄워 바로 만져볼 수 있게 한다.
    ⚠️ 실제 가입자 작품을 `public/` 에 두지 말 것(배포물에 개인정보).
  - 폴백: WebGL2 미지원이거나 `scenes.json` 이 비면 토글을 감추고 기본 벽만 남는다.
  - 회귀: `frontend/src/__tests__/artlookScene.test.ts`(38) — 호모그래피 정확도·두 크기모드·비율보존·파서·폴백 +
    자동 프레이밍 `gain`·`scenes.json` 데이터 규칙(lightDir 세로/wallCalm 범위)·사진 액자 살 대칭.
- 프론트: MyPage Admin '운영 조회' 탭 (`OversightSection` → 공모 지원현황/작가 지원이력/갤러리 게시물 서브탭)

## 인증 구조

```
클라이언트 → [Axios 인터셉터: Bearer 토큰 자동 첨부]
          → 백엔드 [authenticate 미들웨어: JWT 검증]
                   [authorize 미들웨어: 역할 확인]
                   [optionalAuth: 비인증도 허용, 인증 시 추가 정보]
```

- `authStore` (Zustand + localStorage persist) — 토큰/유저 정보 영속화
- 개발: POST /api/auth/dev-login으로 유저 선택 로그인
- 추후: OAuth 교체 시 authStore.login() 호출만 변경
- Navbar 배치: 로고는 본문 컨테이너 왼쪽, **가운데 메뉴는 네비바 전체의 정중앙**(absolute), **우측 그룹은 네비바 오른쪽 끝**(`absolute right-4`).
  `right-4`(16px)는 우측 사이드바 `nav` 의 `px-4` 와 같은 값이라 [로그아웃] 오른쪽 끝이 사이드바 메뉴 항목과 맞는다.
  실측(1024~1920, 로그인): 로그아웃 우단 = 사이드바 우단, 메뉴 중심 = 화면 중심, 겹침 없음.
- Navbar 우측 상단: 비로그인 시 [로그인] 하나. 로그인 시 `이름 (역할)` → [로그아웃](캐시 clear + logout + /login)
  - **[마이페이지] 버튼은 제거**(2026-08-27) — 우측 세로 사이드바가 각 탭으로 바로 보내 중복이었다
  - 🔑 **로고 왼쪽 끝 = 본문 제목 왼쪽 끝.** 네비바도 본문과 같은 컨테이너(`max-w-7xl mx-auto px-6 md:px-12`)를 쓰고,
    사이드바가 뜨는 조건과 **같은 조건으로** `w-56` 자리를 비운다. 안 맞추면 1600px에서 48~144px 어긋난다(실측)
  - **로그아웃도 Navbar 전용** — MyPage 본문 우상단의 로그아웃 버튼은 제거(한 화면에 두 개였다)

### 회원 탈퇴 (소프트 삭제 + 익명화, migration 20260614120048_add_user_deleted_at)
- `User.deletedAt DateTime?` — null 아니면 로그인 차단 + 공개 표시 '탈퇴한 회원'. 행은 유지(참조 무결성·거래기록 보존)
- `GET /auth/me/withdraw-info` — 탈퇴 영향 요약(보유 갤러리/진행 공고/대기 지원자) + 본인확인 방식(`confirmMethod`: LOCAL=password, OAuth=text)
- `DELETE /auth/me` — 본인확인(비번 or '탈퇴' 입력) → 갤러리 보유 시 책임고지 `acknowledge` 필수 → 트랜잭션: ①소유 갤러리/공모/전시 `status='WITHDRAWN'`(공개 목록 APPROVED 필터에서 자동 제외) ②PII 익명화(name/email/phone/avatar/nickname/instagram/password/providerId) + `deletedAt`. ADMIN은 403
- 차단 지점: `authenticate`/`optionalAuth`(deletedAt), 카카오/로컬 로그인, 갤러리·공모·전시 상세(WITHDRAWN→404, ADMIN 제외), 공모 지원(status!=APPROVED→400)
- 프론트: MyPage 프로필 탭 하단 [회원 탈퇴] → `WithdrawModal`(영향 안내+동의+확인입력) → 성공 시 logout+/login

### 카카오 API 호출 · 중계 (2026-11-19, CLAUDE.md 86)
- 서버가 카카오를 부르는 곳은 셋 — 웹 로그인 토큰 교환(`POST kauth /oauth/token`) · 사용자 정보(`GET kapi /v2/user/me`) · 앱 토큰 확인(`GET kapi /v1/user/access_token_info`).
  전부 `backend/src/lib/kakaoHttp.ts kakaoFetch('auth'|'api', path)` 를 지난다(8초 제한 · 못 닿으면 503 + `err.cause` 로그).
- 주소는 환경 변수: `KAKAO_AUTH_URL`·`KAKAO_API_URL`(비우면 공식 주소 · https 만) + `KAKAO_RELAY_SECRET`(중계로 갈 때만 `X-Relay-Secret`).
- 중계 = Cloudflare Worker `infra/cloudflare/kakao-relay.js` — 세 경로만 · 비밀이 맞을 때만(아니면 404) · content-type·authorization 만 넘김 · 저장 없음.
  설치·확인·되돌리기는 `infra/cloudflare/README.md`.
- 계기: 실서버(Render 싱가포르 · 나가는 IP 74.220.52.222)에서만 카카오 TCP 연결이 막혀 카카오 로그인·가입이 멈췄다(다른 곳에서는 정상). 코드 배포 없이 환경 변수로 돌리려고 만들었다.

## 프론트엔드 라우트

| 경로 | 페이지 | 인증 |
|------|--------|------|
| / | HomePage | X |
| /galleries | GalleriesPage | X |
| /galleries/:id | GalleryDetailPage | X |
| /artists | ArtistsPage | X |
| /explore | → `/artists` 리다이렉트 (2026-09-13 통합) | X |
| /exhibitions | ExhibitionsPage | X |
| /exhibitions/:id | ExhibitionDetailPage | X |
| /shows | ShowsPage | X |
| /shows/:id | ShowDetailPage | X |
| /benefits | ⏸ 비활성화 → `/` 리다이렉트 (BenefitsPage 파일·API·Admin 관리탭은 유지) | X |
| /login | LoginPage | X |
| /mypage | MyPage | O (ProtectedRoute) |

## 주요 컴포넌트 가이드

### 페이지별 기능 매핑

| 페이지 | 주요 기능 | 관련 코드 |
|--------|----------|-----------|
| HomePage | PC: Hero 슬라이더 → ArtWorks → [ArtStory 반 \| 칼럼 반] 한 줄(2026-12-10 `StoryColumnRow` — 줄 폭 896px 미만이면 위아래) → 인기글·마감임박공모·진행중전시·GotM (2026-09-05 배너를 맨 위로). 휴대폰·앱(768px 미만): 배너 → 탭 [ArtWorks · ArtStory · 인기글 · 칼럼] — 마감임박공모·진행중전시·GotM 없음, 소식은 두 줄 (2026-11-14 `HomeTabs`·`lib/homeTabs.ts`, 칼럼은 2026-12-10) | `components/home/*` |
| GalleriesPage | 갤러리 목록, 지역/별점 필터, 정렬, 찜 | `pages/GalleriesPage.tsx` |
| GalleryDetailPage | 이미지 슬라이더, 찜, 상세수정, 공모목록, 홍보사진, 리뷰 | `pages/GalleryDetailPage.tsx` |
| ArtistsPage | [작가] 탭 — 좌 작가 색인(누르면 `/portfolio/:id`) / 우 작품 격자(무한스크롤·좋아요순·기간). **둘러보기를 흡수** | `pages/ArtistsPage.tsx` |
| ExhibitionsPage | 공모 목록, 필터, 카드 클릭→상세 이동, 빠른 지원 | `pages/ExhibitionsPage.tsx` |
| ExhibitionDetailPage | 공모 상세, 지원하기(+이메일), 홍보사진, 삭제(오너/Admin) | `pages/ExhibitionDetailPage.tsx` |
| ShowsPage | 전시 목록, 지역/상태 필터, 찜 (optimistic) | `pages/ShowsPage.tsx` |
| ShowDetailPage | 전시 상세, ImageLightbox, 소개수정(오너), 삭제, 찜, 작가→포트폴리오 | `pages/ShowDetailPage.tsx` |
| PortfolioPage | 공개 포트폴리오 (약력, 경력[아트페어/개인전/단체전], 포트폴리오파일, 작품 이미지 그리드) | `pages/PortfolioPage.tsx` |

> **작가 공개페이지 표시 규칙** (2026-08-16)
> - **작품 격자**: `aspect-square` 칸 + `object-contain`, 칸 배경은 **흰색**. 예전 masonry(`columns`)는 폭만 맞고
>   높이가 제각각이라 줄이 어긋났다. 칸을 정사각으로 고정해 행렬을 맞추되, 회색 타일을 깔면 타일이
>   작품보다 먼저 읽히므로 배경은 두지 않는다. 비율은 그대로다(18번 규칙).
> - **이미지 프리로드 제거**: masonry 시절 높이를 미리 몰라 30장을 전부 받은 뒤 한꺼번에 보여줬다.
>   칸 높이가 정해지면서 불필요해졌다 — 한 장씩 lazy 로 들어와도 레이아웃이 움직이지 않는다.
> - **캡션**: `hasTitle()` 이 false 면 제목 줄을 그리지 않는다. `artworkTitle()` 은 빈 제목에 '무제' 를
>   돌려주므로 **표시 여부 판정에 쓰면 안 된다** — 실데이터 372점 중 제목이 있는 건 9점(2%)뿐이라
>   그대로 그리면 화면이 '무제' 로 도배된다. 편집 화면(MyPage)은 반대로 보여줘야 작가가 빠진 걸 안다.
>   보여줄 게 아무것도 없으면 `<figcaption>` 자체를 그리지 않는다(빈 요소가 여백을 먹는다).
> - **약력·작가노트**: `reflowProse()`(`lib/prose.ts`)로 손으로 넣은 줄바꿈을 정리해 표시한다.
>   **저장값은 건드리지 않는다.**
> - **뒤로가기**: `useGoBack('/explore')`. `navigate(-1)` 은 기록이 있을 때만 동작하는데, 공개페이지는
>   공유·새 탭으로 열리는 일이 잦아 그때 버튼이 죽는다. 기록이 없으면 목록으로 보낸다.
| OperationPage | 공모 운영 페이지 (`/exhibitions/:id/operation`) — 공지/작가 전시정보 입력/갤러리·admin 열람 | `pages/OperationPage.tsx` |
| OperationPrintPage | 작가 제출문서 PDF 인쇄 (`/exhibitions/:id/operation/print/:userId/:doc`) | `pages/OperationPrintPage.tsx` |
| BenefitsPage | 혜택 목록 | `pages/BenefitsPage.tsx` |
| MyPage | 역할별 메뉴 — **lg↑ 우측 세로 사이드바 / lg↓ 가로 탭바** (아래 상세) | `pages/MyPage.tsx` |

### MyPage 섹션별 가이드

| 섹션 | 역할 | 기능 |
|------|------|------|
| ProfileCard | 공통 | 아바타 업로드, 로그아웃 |
| PortfolioSection | Artist | 약력, 경력(아트페어/개인전/단체전 +/-), 포트폴리오파일(pdf/doc/hwp), 작품사진(최대10) |
| FavoritesSection | Artist | 갤러리/공모/전시 찜 목록 (탭 분리) |
| MyReviewsSection | Artist | 작성 리뷰 목록 |
| ApplicationsSection | Artist | 지원한 공고 목록 |
| MyGalleriesSection | Gallery | 갤러리 등록 요청, 상태 확인, Instagram 연동/토글 |
| MyExhibitionsSection | Gallery | 공모 등록 요청 (진행 범위 · 승인된 갤러리 선택), 공모 삭제 |
| ExhibitionScopePicker | Gallery/Admin | 진행 범위 [전시까지 진행 / 공모만 진행] — 갤러리 폼과 아트링크 주최 폼 **공용** (`components/shared/ExhibitionScopePicker.tsx`) |
| HostedExhibitionsSection | Admin | 아트링크 주최 공모 등록·운영 갤러리 지정. **운영 갤러리는 선택** — 비우면 관리자가 직접 운영 |
| MyShowsSection | Gallery | 전시 등록 (갤러리 선택, 작가 연동/검색, 다중 이미지), 목록/상태/삭제 |
| ApprovalsSection | Admin | 승인 큐 (갤러리/공모/전시 승인/거절+사유), 등록 관리 (삭제) |
| (등록 폼 WYSIWYG) | Gallery | 갤러리·공고·전시 등록 폼을 상세페이지 디자인 그대로 인라인 편집 (`components/shared/EditableField.tsx`: EditableText/HeroImageEdit). 제출 전 실제 노출 모습 확인 |
| HeroManageSection | Admin | Hero CRUD + 미리보기 |
| BenefitManageSection | Admin | 혜택 CRUD + 미리보기 |
| GotmManageSection | Admin | 이달의 갤러리 검색/선정/기한 |
| KanbanSection | Admin | 할 일 보드 (`components/admin/KanbanSection.tsx`) — 보드 여러 개, 체크박스 목록, 세부항목 인라인, 담당자·마감일·댓글 |

## Admin 할 일 보드 (2026-08-21)

마이페이지(Admin) > **할 일 보드** 탭. Admin 계정끼리 회의 내용과 할 일을 정리한다.

### 화면은 한 장뿐이다
보드를 클릭해 **들어가는 단계가 없다.** 보드 목록 화면에 각 보드의 할 일이 그대로 펼쳐지고,
추가·체크·순서·세부항목까지 전부 거기서 끝낸다. 보드가 많아지면 머리말을 눌러 접을 수 있고,
접어 둔 보드는 `localStorage`(`artlink-todo-collapsed`)에 기억된다(읽기·쓰기 모두 try/catch).

그래서 **`GET /kanban/boards` 가 항목과 세부항목까지 통째로** 준다 — 보드마다 따로 부르면
화면 하나 그리는 데 N+1 번을 부르게 된다. 쿼리 키도 `['todo-boards']` 하나뿐이라 모든 변경이
이 키만 무효화하면 된다. 낙관적 업데이트는 **해당 보드의 cards 만** 갈아끼운다(다른 보드는 그대로).

### 구조
- **보드 여러 개** — 회의별·주제별로 나눈다(`KanbanBoard`). 머리말에 진행 표시줄과 완료/전체.
- **각 보드는 체크박스 목록 하나** — 한 줄에 항목 하나(`KanbanCard`). 제목, 본문(회의 내용),
  담당자(Admin 중에서만), 마감일, 댓글(`KanbanComment`).
- **세부항목**(`KanbanSubtask`) — 항목 아래에 **목록 화면에서 그대로 펼쳐진다.** 거기서 바로
  추가·체크·이름수정·삭제한다(모달을 열지 않는다). 상위 줄에는 `2/3` 배지만 붙는다.

> 이름이 `Kanban*` / `/api/kanban` 인 이유: 처음엔 3열 칸반으로 만들었다가 목록형 체크리스트로 바꿨다
> (2026-08-21 당일). 테이블·경로 이름만 남았을 뿐 **열(column) 개념은 없다.**

### 지켜야 할 규칙
1. **라우터 전체가 Admin 전용** — `routes/kanban.ts` 는 `router.use(authenticate, authorize('ADMIN'))` 로
   한 번에 건다. 보드 제목·항목 본문·댓글에 내부 논의가 그대로 들어가므로 공개 엔드포인트를 하나라도
   만들면 그 즉시 샌다. 회귀 방지는 `__tests__/kanban.test.ts` 의 '접근 제어' 블록(엔드포인트 전수 검사).
2. **완료는 `doneAt` 하나로만 판정** — 상태 필드를 따로 만들지 말 것. 두 곳에 두면 반드시 어긋나고,
   어긋난 쪽이 화면이면 "체크했는데 안 된 것처럼 보이는" 상태가 된다.
3. **체크해도 `position` 은 건드리지 않는다** — 완료 항목은 `sortItems` 정렬로만 뒤로 간다.
   실제로 줄을 옮겨버리면 **체크를 푸는 순간 원래 자리로 돌아올 수 없다.**
   정렬 규칙: 안 한 일(position 순) → 완료(최근 체크 순). 백엔드·프론트 양쪽 `sortItems` 가 같아야 한다.
4. **position 은 보드 안에서 0부터 연속** — 소수점 사이값(0.5)을 끼워 넣는 방식은 옮길수록 자릿수가 늘어
   부동소수점에서 순서가 뒤집힌다. 재정렬할 때마다 서버가 0..n-1 로 다시 매긴다.
5. **순서 변경은 전체 순서 id 배열을 통째로 보낸다**(`PATCH /boards/:id/reorder`). "몇 번째 앞으로" 를
   index 로 주고받으면 완료 항목이 뒤로 밀려 보이는 화면과 실제 position 이 어긋나 계산이 틀어진다.
   ids 에 빠진 항목(그 사이 다른 Admin 이 추가한 것)은 **뒤에 붙인다** — 여기서 409 로 거절하면
   같이 쓰는 보드에서 재정렬이 자꾸 실패한다.
6. **순서 이동 경로가 둘인 이유** — 드래그앤드롭은 HTML5 네이티브라 **터치에서 동작하지 않는다.**
   이 사이트는 모바일웹이 기본이므로 줄의 `↑ ↓` 버튼이 폰에서의 유일한 경로다. 지우지 말 것.
   (Framer Motion drag 는 CLAUDE.md 제약 9 때문에 쓰지 않는다.)
   ⚠️ 목록 컨테이너의 `onDragOver` 에서 목표 위치를 **덮어쓰지 말 것** — 줄 사이 여백에서도 이 핸들러가
   뜨는데, 그때마다 '맨 끝'으로 덮으면 마지막 순간이 하필 여백일 때 항목이 엉뚱하게 맨 아래로 간다
   (2026-08-21 E2E 에서 잡음). 목표는 줄의 dragover 가 정한다.
7. **드래그는 같은 보드 안에서만** — 보드를 건너뛰면 그 항목이 어느 보드 소속인지가 흔들린다.
   보드 구획(`BoardSection`)이 각자 dragging 상태를 들고 있어 자연히 갈라진다.
8. **댓글은 작성자 본인만 삭제** — 다른 Admin 이 남긴 회의 기록을 지울 수 있으면 논의 근거가 조용히 사라진다.
9. **마감일 판정은 KST 달력 날짜** — `dueBadge()` 가 `getDday` 를 쓴다. 순수 `new Date()` 비교를 쓰면
   마감일 당일 오전 9시에 '지남'으로 바뀐다(CLAUDE.md 제약 14).
10. **담당자는 Admin + 미탈퇴만** — 서버 `assertAssignee()` 가 검증한다. 작가/갤러리를 넣으면 400.
11. **세부항목을 다 체크해도 상위 항목을 자동 완료시키지 말 것** — 확인·보고가 남아 있을 수 있고,
    자동으로 목록에서 사라지면 되돌리기도 번거롭다. 진행(2/3)만 보여주고 마무리는 사람이 누른다.
12. **세부항목은 체크해도 자리가 안 바뀐다**(상위 항목과 다른 점) — 언제나 position 순 그대로다.
    서너 줄짜리 목록에서 체크할 때마다 줄이 튀어 다니면 다음 걸 누르기가 힘들다.
    담당자·마감일·댓글도 없다 — 그 정도로 무거운 일이면 상위 항목으로 올리는 게 맞다.

### API
```
GET    /api/kanban/members                담당자 후보(Admin 목록)
GET    /api/kanban/boards                 보드 목록 (항목·세부항목 통째로, 정렬 완료 상태)
POST   /api/kanban/boards                 보드 생성
GET    /api/kanban/boards/:id             보드 하나 (테스트·단건 조회용)
PATCH  /api/kanban/boards/:id             이름·설명 수정
PATCH  /api/kanban/boards/:id/reorder     항목 순서 { ids: 전체 순서 }
DELETE /api/kanban/boards/:id             삭제 (항목·댓글 Cascade)
POST   /api/kanban/boards/:id/cards       항목 추가 (목록 맨 뒤)
POST   /api/kanban/cards/:id/subtasks     세부항목 추가 (맨 뒤)
PATCH  /api/kanban/subtasks/:id           세부항목 수정 (이름 / done 체크)
DELETE /api/kanban/subtasks/:id           세부항목 삭제
PATCH  /api/kanban/cards/:id              항목 수정 (+ done 체크)
DELETE /api/kanban/cards/:id              항목 삭제
GET    /api/kanban/cards/:id/comments     댓글 목록
POST   /api/kanban/cards/:id/comments     댓글 작성
DELETE /api/kanban/comments/:id           댓글 삭제 (작성자 본인만)
```

## Instagram 피드 연동

### 연동 방식: Instagram OAuth (Instagram API with Instagram Login)
- **비즈니스/크리에이터 계정 전용** (개인 계정 불가 — Basic Display API는 2024-12 폐기)
- 필요한 권한(scope): `instagram_business_basic` 하나
- 환경변수: backend `INSTAGRAM_APP_ID`/`INSTAGRAM_APP_SECRET`(호출 시점 read), frontend `VITE_INSTAGRAM_APP_ID`

### OAuth 플로우
1. MyPage `[연동하기]` → `handleConnectInstagram` → `www.instagram.com/oauth/authorize` 리다이렉트 (`state`=nonce, `sessionStorage`에 nonce+galleryId 저장)
2. `/auth/instagram/callback` (`InstagramCallbackPage`) — state 검증 후 `POST /galleries/:id/instagram/connect` 호출
3. 백엔드: code → 단기토큰(`api.instagram.com/oauth/access_token`) → 장기토큰 60일(`graph.instagram.com/access_token`, `ig_exchange_token`) → `/me`로 username 조회 → 저장

### DB 필드 (Gallery 모델)
- `instagramAccessToken` — 장기 토큰 60일 (서버 전용, 응답에 미노출)
- `instagramTokenExpiresAt` — 장기 토큰 만료 시각 (만료 7일 이내면 피드 조회 시 자동 갱신)
- `instagramFeedVisible` — 피드 공개 여부 (기본 false)
- `instagramUrl` — @handle (연동 시 자동 설정, 프로필 링크 토글로 null 가능)

### API 엔드포인트
| 메서드 | 경로 | 인증 | 기능 |
|--------|------|------|------|
| PATCH | /api/galleries/:id/detail | 오너 | 한줄소개·상세소개 + **전화번호·주소 무승인 즉시 수정** (빈 값 400) |
| POST | /api/galleries/:id/instagram/connect | 오너 | OAuth code → 토큰 교환·저장 |
| PATCH | /api/galleries/:id/instagram-profile-visibility | 오너 | @handle 프로필 링크 표시 토글 |
| PATCH | /api/galleries/:id/instagram-visibility | 오너 | 피드 공개/비공개 토글 |
| GET | /api/galleries/:id/instagram-feed | 공개 | 최근 9개 게시물 조회 (best-effort, 만료 임박 시 토큰 갱신) |

### 토큰 보안
- `maskInstagram()` 헬퍼: 모든 갤러리 응답에서 `instagramAccessToken`을 제거하고 `instagramConnected: boolean`으로 변환
- 토큰은 서버 DB에만 저장, 클라이언트에 노출 안 됨

### 프론트엔드 컴포넌트
- `InstagramFeed.tsx` — 3x3 그리드 + 앱 내 ImageLightbox 확대 (외부 이탈 없음)
- `InstagramPrivateMessage.tsx` — 비공개 상태 안내 (오너에게 설정 링크)
- `InstagramCallbackPage.tsx` — OAuth 콜백 처리 (`/auth/instagram/callback`)
- GalleryDetailPage — Instagram 섹션 (연동 시만 표시)
- MyPage MyGalleriesSection — `[연동하기]`(OAuth 리다이렉트) + 프로필/피드 토글 스위치

### Meta App Review (승인)
- 개발 모드에선 앱에 등록된 **테스터(인스타 비즈니스 계정)**만 OAuth 통과 → 이 상태로 시연 영상 촬영
- 심사엔 실제 사용하는 권한(`instagram_business_basic`)만 제출 (미사용 권한 제출 시 거절 위험)

## 개발 계정 (Seed 데이터)

| ID | 이름 | 역할 | 비고 |
|----|------|------|------|
| 1 | Artist 1 | ARTIST | 포트폴리오 있음 |
| 2 | Artist 2 | ARTIST | - |
| 3 | Gallery Owner | GALLERY | 3개 갤러리 보유 |
| 4 | Admin | ADMIN | 전체 관리 권한 |

## 로컬 개발 실행

```bash
./run_web.sh
# 또는 수동:
cd backend && npx prisma db push && npx ts-node prisma/seed.ts && npx ts-node src/index.ts
cd frontend && npm run dev
```

- 프론트엔드: http://localhost:5173
- 백엔드: http://localhost:4000
- API 프록시: Vite proxy `/api` → `http://localhost:4000/api`

## 검증 결과

- API 테스트: 35/36 통과 (100% - 1개는 테스트 스크립트 regex 이슈)
- 프론트-백엔드 라우트 매칭: 40+개 전수 검증 → 0개 불일치
- E2E 시나리오: 갤러리 등록 → Admin 승인 → 검색 노출 → 공모 등록 → 승인 → Artist 지원 ✅
- 거절 워크플로우: 거절 사유 미입력 시 차단, 사유 입력 시 정상 처리 ✅
- 인증 보호: 비인증 접근 차단, 권한 없는 역할 차단 ✅

## 이메일 전송 (nodemailer)

- 지원하기 시 Artist 포트폴리오를 Gallery 오너에게 자동 전송
- SMTP 설정: `.env`에 `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` 설정
- 미설정 시 콘솔 로그 출력 (개발 환경)
- 전송 실패해도 지원 자체는 성공 처리 (best-effort)
- 구현: `backend/src/lib/mailer.ts`

## 별점 제거 (2026-09-10)

갤러리 리뷰에서 **점수만** 뺐다. 리뷰 글·사진·익명은 그대로다.

- `Review.rating` → **nullable**(마이그레이션 `20260910160000_review_rating_optional`). 컬럼은 지우지 않는다 —
  그 전에 쓰인 점수는 실제 사용자가 남긴 기록이다. 신규 리뷰는 null.
- `Gallery.rating` → **동결**. 더 이상 갱신하지 않는다(새 점수가 null 이라 계속 평균을 내면 옛 표본의 평균이 된다).
  `Gallery.reviewCount` 는 **계속 갱신**한다 — 별점과 무관한 '리뷰 개수'다(`routes/review.ts` 의 `syncReviewCount`).
- 없앤 것: 작성 폼의 별 선택 · 목록/상세/홈/찜목록의 별점 표시 · 갤러리 [별점 필터]·[별점순 정렬] ·
  공모 목록 [갤러리 별점 필터] · SEO 설명의 별점.
- ⚠️ 필터·정렬 쿼리는 **400 이 아니라 무시**한다(옛 주소·북마크가 죽지 않게).
- ⚠️ 되살아나기 쉬워서 `frontend/src/__tests__/noRatingUi.test.ts` 가 소스를 훑어 감시한다.

## [작가] 탭 / ArtistsPage (2026-09-10, 색인 2026-09-13)

Navbar 가운데 **홈과 갤러리 사이**. 좌 작가 목록 / 우 작품 격자.

- **둘러보기(`/explore`)를 흡수했다**(2026-09-13) — 작품 화면이 둘인데 제목이 둘 다 `ArtWorks` 라
  "왜 다르지?" 가 됐다. `ExplorePage.tsx` 삭제, `/explore` 는 `/artists` 로 리다이렉트(404 아님).
  작품 격자는 `GET /api/explore`(무한스크롤 30장/쪽) + [좋아요순] + 기간 필터를 그대로 쓴다.
- 작가 목록: `GET /api/explore/artists` → `[{ id, name, avatar, initial, workCount }]`.
  **작품이 있는 작가만**('작가 탭에도'/`showInExplore` 와 무관 — 2026-10-05, 작품을 전부 홈페이지에만 둔 작가가 명단에서 빠졌다), 탈퇴 작가 제외.
  `showInExplore` 는 오른쪽 작품 격자(`GET /api/explore`)에만 걸린다.
  `workCount` 는 응답에만 있고 **화면에는 안 그린다**(목록 필터의 근거라 남겨 둔다).
- 이름 클릭 → `/portfolio/:id`(그 작가의 공개 홈페이지). 격자를 거르지는 않는다.
- 작품 격자는 홈 `ArtWorks` 와 같은 `GET /explore/highlight`(여기는 24장, 홈은 8장).

### 가나다순 + ㄱ/ㄴ/ㄷ 색인 (2026-09-13, 랜덤 정렬에서 되돌림)

```
backend/src/lib/hangulIndex.ts     초성 판정 + 정렬   ← 규칙은 여기 한 곳뿐
  initialOf(name)                  → 'ㄱ'…'ㅎ'(14) | 'A–Z' | '#'
  sortByInitialThenName(items)     → 칸 순서 → 이름순, `initial` 을 붙여 돌려준다
        ↓ GET /api/explore/artists (이미 정렬된 목록 + initial)
frontend/src/lib/artistIndex.ts    묶기만 한다      ← 초성을 다시 계산하지 않는다
  groupByInitial(artists)          → [{ initial, artists }]  (서버 순서 그대로)
  initiallyExpanded(groups, n)     → 처음 펼쳐 둘 칸 (n ≤ AUTO_EXPAND_MAX 면 전부)
        ↓
frontend/src/pages/ArtistsPage.tsx 칸 머리말(button[aria-expanded]) + [모두 펼치기/접기]
```

- **왜 서버가 정하나**: 순서와 칸이 어긋나면 'ㄱ' 칸을 폈는데 'ㄴ' 이름이 나오거나 같은 칸이
  목록에 두 번 뜬다. 한 곳에서 정하면 구조적으로 불가능하다.
- **칸은 14개**(쌍자음은 홑자음에 합침) + `A–Z`(대소문자 한 칸) + `#`(숫자·기호·한자·모음).
- 왼쪽 칸에 그리는 글자는 **칸 이름과 [모두 펼치기] 뿐** — 인원수·'가나다순' 안내는 두지 않는다(2026-09-13).
- 자세한 함정(서로게이트 쌍·`w-7` 줄바꿈·effect 의존성·e2e 의 한 칸 문제)은 CLAUDE.md 「[작가] 탭」 절.

## HeroSlider 구현 방식

- **CSS scroll-snap 기반 네이티브 캐러셀** (Framer Motion AnimatePresence 방식에서 변경)
- `IntersectionObserver` (threshold 0.5)로 현재 슬라이드 감지
- `scrollTo({ behavior: 'smooth' })`로 슬라이드 이동
- 3초 자동 슬라이드, `current` 변경 시 타이머 리셋
- `scrollbar-hide` CSS 유틸리티로 스크롤바 숨김
- **높이는 사진의 원래 비율을 따른다**(2026-09-10). 틀 `aspectRatio` = 로드된 사진 중 **가장 세로로 긴 것**(비율 최소,
  [1.2, 3.4] 로 클램프) + `object-contain`. 예전엔 `aspect-[4/3] sm:aspect-[16/9]` + `object-cover` 라 창이 좁아지면
  **사진이 잘렸다** — 실서버 배너 2000×667(3:1)이 375px 화면에서 가로의 44% 만 보였다.
- **얇은 배너(높이 200px 미만)는 글씨를 사진 아래로 내린다** — `ResizeObserver` 로 실제 높이를 재서 판정.
  사진 위에 얹으면 배너 자체 디자인과 겹쳐 둘 다 안 읽힌다.
- 구현: `frontend/src/components/home/HeroSlider.tsx`

## 갤러리 상세 이미지 캐러셀 (GalleryImageCarousel)

- HeroSlider와 동일한 scroll-snap + IntersectionObserver 방식, 5초 자동 슬라이드(hover 시 정지)
- **휠 가로채기 방지**: scroll-snap 컨테이너에 비-passive `wheel` 리스너를 달아, 브라우저가 세로 휠을 가로 스크롤로 변환해 이미지가 움직이는 것을 막는다. 세로 휠은 `window.scrollBy`로 페이지 스크롤에 전달, 가로 휠(트랙패드)은 `preventDefault`로 무시
- **데스크톱 마우스 드래그 비활성화**: 마우스로 이미지를 끌어 옮기는 동작 제거. 이동은 좌우 화살표·하단 점·자동 슬라이드로만. 클릭 시 라이트박스 오픈
- **모바일 터치 스와이프**: `overflow-x-auto` 네이티브 스크롤로 동작(유지)
- 구현: `frontend/src/pages/GalleryDetailPage.tsx`

## 갤러리 대표 이미지(mainImage) 동기화 규칙

- `mainImage`는 `GalleryImage[]`의 **첫 이미지(order asc)를 비정규화한 대표 썸네일**. 목록(GalleriesPage)·이달의 갤러리·공모 카드·찜 목록 등 `images` 배열을 include 하지 않는 화면이 이 값을 사용
- 이미지 **추가/삭제 시 백엔드에서 항상 첫 이미지로 재동기화**(`POST/DELETE /galleries/:id/images`) → 사진 변경이 mainImage-only 화면에도 즉시 반영. 남은 이미지가 없으면 `null`
- 목록 카드(`GalleriesPage`)는 상세 페이지와 동일하게 `images[0]?.url || mainImage` 순으로 표시

## 모바일 반응형 규칙 (2026-07 전수 수리)

별도 모바일 UI 없이 기존 UI를 반응형으로 유지한다. 320~412px 실기기에서 확인된 깨짐 2건(운영 페이지 헤더 세로 깨짐, 지원자 행 액션 잘림)을 수리하면서 프론트 전체에 아래 규칙을 적용했다:

- **헤더/툴바**: 제목+버튼이 한 줄 flex일 때 `flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`(제목 `shrink-0`, 버튼 그룹 `flex flex-wrap`) 또는 최소 `flex-wrap` 추가. 한글은 공백 없이도 글자 단위 줄바꿈되므로 제목 컬럼이 짜부라지면 세로로 깨진다 (OperationPage/OperationClassicPage `작가 제출 정보` 헤더, 목록 페이지 h1 헤더)
- **truncate + min-w-0**: flex 자식은 `min-width:auto`가 기본이라 `min-w-0` 없이는 truncate가 동작하지 않음. 이름/이메일/제목 등 긴 텍스트 flex 자식에 `min-w-0`(+필요 시 `break-all`) 필수 (ApplicantManager 행, GalleryDetailPage 연락처, 카드 h3)
- **모바일 2줄 접기**: 한 행에 많은 요소가 있으면 `flex-col gap-2 sm:flex-row`로 모바일에서 2줄 분리 (ApplicantManager 지원자 행: 1줄 체크박스+이름, 2줄 날짜+뱃지+액션 / 운영 페이지 작가 제출 행: 1줄 아바타+이름, 2줄 요약을 `pl-[38px]`로 이름 시작점에 들여쓰기)
- **목록 컬럼 정렬**: sm+에서 이름 등 가변 텍스트는 고정폭+truncate(`sm:w-44 truncate` + `title` 속성)로 뒤 컬럼 시작점을 정렬. 접힌 행에서 잘린 풀네임은 펼침 영역 상단에 다시 노출. 출품작 가격은 `formatArtworkPrice`(`lib/utils.ts`: 숫자만이면 콤마+원, 비매/협의는 원문)로 우측 정렬(`tabular-nums`)
- **터치 타겟 ≥44px**: 관례는 `min-h-[44px] min-w-[44px] (inline-)flex items-center justify-center` + 시각 크기 유지가 필요하면 네거티브 마진(`-m-2`~`-m-3`). 찜 하트, 삭제 휴지통, 모달 닫기 X, 네브바 아이콘, 다이얼로그 버튼 등에 적용
- **hover 전용 컨트롤 금지**: 터치 기기에는 hover가 없음. `opacity-0 group-hover:opacity-100`은 `opacity-100 md:opacity-0 md:group-hover:opacity-100`으로 — 모바일 항상 노출, md 이상만 hover 게이트 (ImageUpload 삭제 버튼, EditableField HeroImageEdit 변경/삭제 오버레이)
- **그리드 모바일 축소**: base가 4열 이상이면 `grid-cols-3 sm:grid-cols-4 md:grid-cols-5`식으로 (ApplicationContent 작품 썸네일)
- **Navbar 데스크톱 분기점은 lg(1024px)**: 가운데 링크(현 6개)+우측 아이콘·[마이페이지]·[로그아웃]이 768px에서는 안 들어가 라벨이 2줄로 깨짐 → `hidden lg:flex`/`lg:hidden` (기존 md에서 상향)
- **검증**: dev 서버 + 디바이스 모드 320/375/768/1024에서 `document.body.scrollWidth > window.innerWidth`가 false여야 함

### 글꼴 크게 설정까지 같이 봐야 한다 (2026-08-14)

갤럭시에서 "내 공모 화면이 가로모드 아니면 잘리고 스크롤도 안 된다"는 신고. **폭만 줄여서는 재현되지 않았다.**
안드로이드의 **글꼴 크기 크게** 설정(=루트 폰트 배율)을 같이 걸어야 터진다 — rem 기반 텍스트가 통째로 커지면서
`min-width:auto` 인 flex 자식들이 화면을 밀어낸다.

| 조건 | 문서 폭 (뷰포트 360) |
|---|---|
| 기본 | 360 (정상) |
| 글꼴 125% | 360 (정상) |
| **글꼴 150%** | **424 → 64px 넘침** |

범인은 **마이페이지 프로필 카드의 이메일**이었다. `min-w-0` 이 없어 공백 없는 이메일이 카드를 밀어냈고,
프로필 카드는 **모든 탭 공통**이라 내 공모 화면까지 같이 넓어졌다. 문서 폭이 뷰포트를 넘으면 화면이 좌우로
흔들리고 오른쪽이 잘려 보인다 — 가로모드에선 폭이 남아 멀쩡해 보여서 "가로면 괜찮다"가 된다.
같은 원인으로 닉네임 중복확인·사용자 관리·운영 조회의 `flex-1` 입력칸도 넘쳤다(`min-w-0` 누락).

- 검증 스크립트: `e2e/_galaxy.mjs`(폭×글꼴 조합), `e2e/_galaxy2.mjs`(마이페이지 전 탭×역할)
- 320px 미만(갤럭시 폴드 커버화면)은 `max-[320px]:` 로 아바타만 축소 — 일반 폰 모양은 건드리지 않는다
- 남은 것: 관리자/사용자 관리의 역할 셀렉트(`flex-none`), 작가/포트폴리오 16px — 별건

## 모바일 tel: 링크

- 갤러리 상세 페이지 전화번호: 모바일 터치 시 다이얼러 오픈, 데스크톱은 일반 텍스트
- Tailwind 반응형 분기: `md:hidden` (모바일 `<a>`) / `hidden md:flex` (데스크톱 `<p>`)
- 구현: `frontend/src/pages/GalleryDetailPage.tsx:288`

## PWA 자동 캐시 갱신 & HTTP 캐시 정책

- `vite.config.ts`: workbox `skipWaiting: true` + `clientsClaim: true`
- `main.tsx`: `controllerchange` → `window.location.reload()` 자동 새로고침 — **새 버전으로 바뀔 때만**(`lib/swUpdate.ts controllerChangeReloader`).
  ⚠️ 처음 설치(관리자 없던 페이지 → `clientsClaim`)는 업데이트가 아니다. 구분하지 않던 때 첫 방문자의 페이지가 들어온 지 7초쯤에 저절로 다시 불러와졌다(2026-10-04 실서버 실측 PC 7.4초·휴대폰 6.5초)
- 배포 후 수동 Clear site data 불필요

### 서비스워커 등록 — 버전 쿼리로 CDN 엣지 캐시 우회 (2026-07 사고 재발 방지)
- **등록은 `main.tsx`에서 직접**: `navigator.serviceWorker.register('/sw.js?v=' + __BUILD_ID__)` (PROD에서만).
  `__BUILD_ID__`는 `vite.config.ts`의 `define`으로 빌드 시 주입되는 타임스탬프.
- `vite.config.ts` VitePWA에 `injectRegister: null` — 자동 생성 `registerSW.js`를 만들지 않음.
- **배경(2026-07 실사고)**: Cloudflare 엣지가 고정 URL `/sw.js`·`/registerSW.js`를 옛 헤더(1년 immutable) 시절에
  캐시해버려, 오리진(Render)에 신버전이 배포돼도 전 사용자에게 7/8자 워커가 계속 서빙됨.
  쿼리스트링은 CF 캐시 키에 포함되므로 빌드마다 URL이 바뀌어 **반드시 오리진에서 새로 받는다**.
  (같은 스코프에 다른 URL을 등록하면 브라우저가 기존 등록을 새 워커로 교체)

### 커스텀 서비스워커 — 네비게이션 네트워크 우선, precache 소실 내성 (Safari/삼성인터넷)
- `frontend/src/sw.js` (vite-plugin-pwa `strategies: 'injectManifest'`, srcDir `src`, 출력 `dist/sw.js`):
  페이지 이동(navigation)을 **NetworkOnly(5초 타임아웃)**로 처리 — 온라인이면 항상 최신 index.html.
  실패(오프라인/타임아웃) 시에만 precache된 '현재 배포' 셸로 폴백(`createHandlerBoundToURL`, 키 없으면 가드).
  skipWaiting/clientsClaim/cleanupOutdatedCaches/precache는 기존 generateSW와 동등. `/api`·`/uploads`는 denylist.
- **배경**: 기존 방식(precache된 index.html에 네비게이션 바인딩, 캐시 우선)은 Safari(ITP 7일 제한)·삼성인터넷이
  CacheStorage를 임의로 비우면(워커 등록은 살아있음) 서빙할 것이 없어 **"화면을 불러오지 못했어요"** 에러로 죽고,
  precache가 낡으면 죽은 청크를 가리키는 옛 셸에 갇혔음. 네트워크 우선이라 캐시 소실/노후 모두 내성.

### 캐시 무효화 (파일명 버전)
- `vite.config.ts` `build.rollupOptions.output`에서 `entry/chunk/assetFileNames`를 `[name]-[hash]`로 **명시 고정**.
  내용이 바뀌면 파일명(=버전)이 바뀌어 브라우저·CDN이 무조건 새 파일을 받는다. (Vite 기본값이지만 해싱이 꺼지는 사고 방지용으로 명시)

### HTTP 캐시 만료 정책 (`backend/src/index.ts`)
- **해시 번들** (`assets/*-[hash].js/css`, `workbox-*.js`): `Cache-Control: public, max-age=31536000, immutable` (1년 장기 캐시)
- **고정 파일명** (`index.html`, `sw.js`, `registerSW.js`, `manifest.webmanifest`): `Cache-Control: no-store`
  → CDN 엣지·브라우저가 아예 저장하지 못하게 함. `no-cache`는 CDN 설정(Browser Cache TTL 등)에 덮어써질 수 있어
  실제로 `sw.js`가 엣지에 1년 immutable로 굳는 사고 발생(2026-07). `NO_CACHE_FILES` Set으로 관리.
- **SPA fallback** (`/{*path}` → index.html): `no-store`
- **API 응답** (`/api/*`): `Cache-Control: no-store` (Safari ETag 휴리스틱 캐싱으로 인한 stale 목록 방지)
- **Cloudflare 대시보드 권장 설정**: ① Browser Cache TTL = "Respect Existing Headers", ② `/sw.js*`·`/workbox-*.js` Cache Rule = Bypass.
  (코드만으로도 버전 쿼리 덕에 안전하지만, 이중 방어)

## 로깅 & 안정성 시스템

### 로거 (`backend/src/lib/logger.ts`)
- 콘솔 + 파일 동시 기록 (INFO/WARN/ERROR/DEBUG 레벨)
- 로그 파일 위치: `backend/logs/app.log` (전체), `backend/logs/error.log` (에러 전용)
- 10MB 초과 시 `.old`로 자동 로테이션
- 확인 방법: `tail -f backend/logs/error.log` (실시간 에러 모니터링)

### 전역 에러 핸들러
- `process.on('unhandledRejection')` — 비동기 에러 로그 기록, 프로세스 유지
- `process.on('uncaughtException')` — 예외 로그 기록, 프로세스 유지
- Express errorHandler — 구조화된 로그 (method, url, userId, stack)
- Prisma 커넥션 풀 타임아웃 감지 → 503 응답

### DB 커넥션 풀
- `connection_limit=20` (기본 10에서 증가) — `.env` DATABASE_URL 파라미터
- `pool_timeout=10` — 커넥션 대기 타임아웃 10초
- Prisma 이벤트 로깅: error/warn, slow query(100ms 초과)

### Instagram API 타임아웃
- 모든 Graph API fetch에 `AbortSignal.timeout(5000)` 적용
- 타임아웃 시 빈 배열 반환 (서비스 중단 방지)

### Rate Limit
- 일반 API: 300 req/15min (SPA 특성상 완화, 기존 100)
- Auth API: 30 req/15min (기존 20)

### Frontend 에러 대응
- Axios: 15초 타임아웃, 500+/네트워크 에러 console.error
- TanStack Query: retry 3회 + 지수 백오프 (1s, 2s, 4s)

### Health Check
- `GET /api/health` — DB 연결 상태 포함 (`{ status, db, timestamp }`)
- DB 연결 실패 시 503 반환

## Vitest 테스트 스위트

- **1547 tests**: Backend 1087 (68 files), Frontend 460 (30 files) — 2026-08-28 기준
- Test DB: `artlink_test`, Backend: supertest, Frontend: jsdom
- Show 테스트: show.test.ts(17), show-extended.test.ts(10), favorite-show.test.ts(4), approval-show.test.ts(4), frontend show.test.ts(11)
- Run: `cd backend && npm test` + `cd frontend && npm test`

### 소스를 훑는 '가드 테스트'

타입도 단위 테스트도 못 잡는 어긋남이 있다 — **주소·라벨이 문자열**이라서다. 그런 자리는 소스를 직접 대조한다.

| 파일 | 무엇을 지키나 | 왜 |
|---|---|---|
| `frontend/…/myPageMenu.test.ts` | 메뉴 정의 ↔ `MyPage.tsx` 분기 양방향 | 메뉴엔 있는데 눌러도 **빈 화면**이 되는 걸 막는다 |
| `frontend/…/retiredApis.test.ts` | 은퇴한 API 호출 · **갠톡 진입점 목록** | 옛 `POST /messages` 를 계속 부르던 [쪽지 보내기]가 **에러 없이** 허공으로 갔다(2026-08-28) |
| `backend/…/notify-links.test.ts` | 알림 링크가 받는 사람에 맞는가 | 작가 링크로 바꾸면 오너가 작가 탭으로 튕겨 아무것도 못 한다 |
| `backend/…/chat-wiring.test.ts` | 승인·수락 라우트가 실제로 단톡을 만드는가 | 세 호출부가 전부 `try{}catch{}` 라 **호출이 빠져도 조용하다** |

### 2026-08-28 추가분

- `chatView.test.ts`(21) — 카톡식 묶음(이름은 첫 줄, 시각은 마지막 줄) · 갠톡 제목 · 시각 표기
- `artworkGridSignature.test.ts`(13) — 작품 격자 재렌더 방지 지문(무관한 편집엔 안 바뀌고, 캡션·시리즈엔 바뀐다)
- `careerColumnsBreakpoint.test.ts`(6) — 경력 열 수가 Tailwind sm/lg 경계와 같은가
- `retiredApis.test.ts`(4) · `chat-wiring.test.ts`(9) · `artlook.test.ts` 확장(15) · `myPageMenu.test.ts` 확장(44)

## Show(전시) 기능 (2026-03-14)

갤러리의 실제 전시/행사를 소개하는 기능. 기존 "모집공고"(Exhibition)와는 별개.

### 데이터 모델
- **Show** — title, description, startDate/endDate, openingHours, admissionFee, location, region, artists(JSON string), posterImage, status(PENDING/APPROVED/REJECTED), galleryId
- **ShowImage** — url, order, showId (cascade delete)
- **Favorite** — showId 추가 (@@unique([userId, showId]))

### API (`backend/src/routes/show.ts`)
| Method | Path | Auth | 설명 |
|--------|------|------|------|
| GET | /shows | optionalAuth | APPROVED 목록, region/showStatus 필터, isFavorited |
| GET | /shows/my-shows | GALLERY | 내 전시 (전 상태) |
| GET | /shows/:id | optionalAuth | 상세 (gallery, images, artists JSON parse) |
| POST | /shows | GALLERY | 등록 → PENDING (소유권 확인) |
| PATCH | /shows/:id | owner | description/artists 수정 |
| DELETE | /shows/:id | owner/ADMIN | 삭제 |
| POST | /shows/:id/images | owner | 추가 이미지 등록 |
| DELETE | /shows/:id/images/:imageId | owner | 이미지 삭제 |

### 승인 (`backend/src/routes/approval.ts`)
- GET /approvals → `pendingShows` 추가 반환
- PATCH /approvals/show/:id → 승인/거절 (거절 시 사유 필수)

### 프론트엔드
- `ShowsPage.tsx` — 목록, 지역/상태 필터, optimistic 찜 토글
- `ShowDetailPage.tsx` — 포스터+추가이미지 캐러셀(ImageLightbox), 정보 그리드, 소개수정(오너), 삭제, 찜
- `MyPage.tsx` — Gallery: MyShowsSection(등록폼+목록), Admin: pendingShows 승인, Artist: 찜에 전시 표시
- Navbar: '전시' 탭 (갤러리와 모집공고 사이)
- Utils: `getShowStatus(startDate, endDate)` → 'upcoming' | 'ongoing' | 'ended'

### showStatus 필터 로직 (서버)
- ongoing: `startDate <= now AND endDate >= now`
- upcoming: `startDate > now`
- ended: `endDate < now`

## Admin 찜하기

- Admin 계정은 갤러리/공모 찜하기 버튼이 표시되지 않음
- GalleriesPage, GalleryDetailPage, ExhibitionsPage에서 처리

## UI/UX 개선 (2026-07-19 전수 점검 반영)

PC/모바일 × 4계정 Playwright 전수 점검에서 나온 항목 일괄 반영:

- **쪽지 접근 제어**: `/messages` 라우트에 `roles={['ARTIST','GALLERY']}` (백엔드 authorize와 동일). Admin은 홈으로 리다이렉트 — 이전엔 403 무한 "불러오는 중". 대화목록 쿼리에 에러 상태 UI("다시 시도") + 403은 retry 안 함 (`MessagesPage.tsx`)
- **이미지 404 폴백**: `SkeletonImage`가 onError 시 '이미지 없음' 플레이스홀더로 폴백 (`errored` 상태, src 교체 시 렌더 중 상태 조정 패턴으로 리셋 — effect 내 setState 금지). ExhibitionDetail `PosterImage`·ShowDetail 포스터도 동일
- **목록 카드 = 실제 링크**: Galleries(GlowCard `to` prop)/Exhibitions/Shows 목록 카드를 div onClick → `<Link>`. 새 탭·주소 복사·키보드 접근 가능. **내부 버튼(찜·갤러리명 등)은 `e.preventDefault()+stopPropagation()` 필수** (앵커 기본 이동 차단)
- **리뷰 0건 표시**: `reviewCount === 0`이면 ★0.0 대신 "아직 리뷰 없음" — GalleriesPage, GalleryDetailPage, ExhibitionDetailPage, GotM, MyPage 찜 목록. favorites API의 gallery select에 `reviewCount` 추가
- **갤러리 등록 검증**: 공모 폼과 동일하게 누락 항목 나열 toast + `EditableText error` 빨간 테두리 + 입력 시 즉시 해제 (`galleryFormErrors` Set)
- **FAQ 번호**: 내부 정렬값(`faq.order`) 노출 중단 → 화면엔 1부터 순번 (`SupportPage`)
- **마이페이지 메뉴는 전 페이지에 뜨고, 폭에 따라 두 형태**(2026-08-27, artspoon.io 참고. 그쪽은 좌측, 우리는 우측):
  - 정의는 **`lib/myPageMenu.ts` 하나** (`myPageTabs(role)` / `resolveTab` / `myPageHref`). 쓰는 곳 셋이 이걸 공유한다.
  - **lg(1024px)↑ — 전 페이지 우측 세로 사이드바** (`components/layout/MyPageSideMenu.tsx`, `Layout` 이 `<Outlet/>` 옆에 렌더):
    `<aside className="hidden lg:block w-56 shrink-0 border-l">`, 안의 `<nav>`는 `sticky top-24`
    (= 네비바 `h-20` 80px + 16px. **네비바 높이를 바꾸면 여기도 맞출 것**).
    항목은 아이콘+라벨, 선택 항목만 `bg-gray-100` 라운드 채움 + `aria-current="page"`.
    **로그인 시에만** 렌더하고, **강조는 `/mypage` 에서만** — 홈에서 '프로필'이 눌린 것처럼 보이면 현재 위치를 잘못 알려준다.
    ⚠️ `Layout` 의 `<main>` 에 **`min-w-0` 필수** — 없으면 안쪽 표·긴 제목의 min-content 가 폭을 밀어 사이드바를 화면 밖으로 낸다(위 27번).
    ⚠️ sticky 는 부모(`aside`) 높이 안에서만 움직인다. **본문이 메뉴보다 짧으면 여유가 0이라 안 붙는다** —
    버그가 아니다(그 경우 메뉴가 페이지에서 제일 긴 요소라 어차피 화면에 다 들어온다). 실측: 본문 774 > 메뉴 480 → top 96 고정, 본문 480 = 메뉴 480 → 여유 0.
    ⚠️ **MyPage 안에 같은 사이드바를 또 두지 말 것** — 마이페이지에서만 메뉴가 두 개가 된다.
  - **lg↓ — Navbar 우측 상단 [메뉴] 버튼**: 같은 목록이 'MY PAGE' 구분선 아래로 들어간다(`Navbar.tsx`).
    **버튼을 따로 만들지 않는다** — 우측 상단에 햄버거가 둘이면 구분이 안 된다.
    ⚠️ 메뉴는 sticky 상단바 안에서 펼쳐진다 — **메뉴 안쪽(`data-mobile-menu`)이 화면 높이(100svh − 상단바 64px) 안에서 따로 스크롤**된다(`overscroll-contain`).
    2026-12-06 전엔 메뉴가 화면보다 길면(관리자·좁은 폰) 밀어도 뒤 페이지만 움직이고 메뉴는 페이지 끝에서야 올라가 [로그아웃]에 닿을 수 없었다. 회귀 `pasteAndMobileMenu.test.ts` · e2e `30`.
  - **lg↓ 마이페이지 본문의 가로 탭바는 유지**: 375px에 224px 사이드바를 붙이면 본문이 150px밖에 안 남고,
    그 화면 안에서 탭을 바꾸는 데는 가로 탭바가 제일 빠르다.
    가로 오버플로 시 우측 페이드 그라데이션(`pointer-events-none`)으로 스크롤 힌트 — Admin 11탭 모바일 대응.
    훅(`tabBarRef` 측정)은 early return(`if (!user)`)보다 위에 선언
  - **작가 메뉴 개편(2026-08-27)**:
    | 메뉴 | 가는 곳 | 내용 |
    |---|---|---|
    | 홈페이지 | `/portfolio/:userId` (바깥 링크, `linkTo`) | 공개 작가 페이지. 마이페이지 탭이 **아니다** |
    | 포트폴리오 | `?tab=portfolio` | PDF 포맷 4종 (`PortfolioFormatSection`) |
    | (숨김) | `?tab=homepage-edit` | 홈페이지 편집 (`PortfolioSection`) — 공개 페이지 [수정] 에서만 |
    - 작가에게 공개 페이지는 '관리 화면'이 아니라 **남에게 보여줄 홈페이지**다. 그래서 메뉴는 편집이 아니라 공개 페이지로 보낸다 —
      고치기 전에 남 눈에 어떻게 보이는지 반드시 한 번 보게 된다.
    - **[수정] → 한 번에 편집 모드**. 그 탭은 진입 즉시 `initForm()` 으로 편집을 연다(읽기 화면을 거치지 않는다).
      ⚠️ `autoEditedRef` 로 **한 번만** — 저장 시 invalidate→재조회마다 걸리면 저장 결과를 못 보고 튕기고 [취소]가 무력해진다.
    - **[수정] 은 주인 본인에게만**. 판정은 `viewer.id === params.userId` 뿐 — 역할(ARTIST)만 보면 **남의 페이지에서도 뜬다**.
    - PDF 포맷은 예전에 편집 화면 **맨 아래**(작품 30장 뒤)에 있어 있는 줄도 모르는 기능이었다.
    - `?tab=homepage` 로 들어와도 열 화면이 없다 → `resolveTab` 은 **`linkTo` 항목 id 를 절대 돌려주지 않는다**.
  - **편집 화면 = 좌우 2단**(lg↑): 왼쪽 입력 **+ 작품 사진 관리(2열)** / 오른쪽 실시간 미리보기(`lg:sticky top-24`). lg↓ 는 아래로 쌓임.
    - ⚠️ 작품 사진 관리를 2단 **바깥**에 두면 거기까지 스크롤한 순간 미리보기가 사라진다(sticky 는 부모 높이 안에서만).
    - ⚠️ 2단 컨테이너에 `items-start` 금지 — 오른쪽 열이 제 내용 높이로 줄어 sticky 여지가 0이 된다(실측 y=800에서 이탈).
    - 미리보기는 편집 영역 끝(2단 구간, 실측 0~6668px)까지 상단 고정. 그 아래 324px(저장바+푸터)에서는 자연히 올라간다.
    - 미리보기와 공개 페이지는 **같은 컴포넌트** `components/shared/HomepageView.tsx` 를 쓴다. 따로 만들면 반드시 어긋나고,
      실제와 다른 미리보기는 볼 이유가 없다. 페이지 껍데기(뒤로가기·[수정]·라이트박스)만 `PortfolioPage` 가 붙인다.
    - 미리보기 경력 열 수는 폭이 절반이라 `careerColumnCount - 1`.
    - ⚡ **작품 격자 memo**: 미리보기는 한 글자 칠 때마다 부모가 다시 렌더된다. 작품 30장을 매번 재조정하면 입력이 밀리므로
      `HomepageView` 가 **내용 지문**(`id|url|title|series|status|caption` + seriesInfo JSON)으로 `useMemo`/`memo` 한다.
      참조가 아니라 내용으로 판단하므로 부모가 데이터 객체를 매번 새로 만들어도 안전하다.
      ⚠️ `onOpenImage` 는 **`useCallback` 필수** — 매 렌더 새 함수면 memo 가 매번 깨진다.
      실측: 10글자 타이핑 후에도 첫 `<img>` DOM 노드가 동일(30→30장).
  - **편집 저장은 하단 고정 저장바**(`sticky bottom-0`, 미저장 시 빨간 안내). ⚠️ **폼 안이 아니라 섹션 맨 끝**에 둘 것 —
    폼 안에 두면 sticky 가 폼 높이에서 끝나 아래 '작품 사진 관리'로 내리는 순간 저장 안 된 변경을 안은 채 사라진다(실측 y=-299).
  - 🔑 **메뉴에 항목을 추가하면 `MyPage.tsx` 의 `currentTab === '...'` 분기도 추가**할 것. 빠뜨리면 역할 폴백에도
    안 걸려(id 가 유효하므로) **에러 없이 빈 화면**이 된다. `__tests__/myPageMenu.test.ts` 가 MyPage.tsx 소스를
    직접 읽어 양방향(분기 누락/죽은 분기)으로 잡는다 — 일부러 깨뜨려 실패하는 것까지 확인했다.
- **히어로 조작부**: 화살표/인디케이터에 aria-label, 인디케이터는 시각 2px 라인 유지 + 버튼 패딩으로 히트영역 확대(22px+). '자세히 보기'는 `p-3 -m-3`
- **터치 타겟**: 별점순/리뷰순·푸터 링크·공모상세 갤러리명 버튼 — 패딩+네거티브 마진으로 시각 유지하며 히트영역만 확대
- **상태 뱃지**: `whitespace-nowrap` ("승인 대/기" 줄바꿈 방지)
- **목록 이미지 lazy**: Galleries/Exhibitions/Shows/GotM/찜 목록 `loading="lazy"` (히어로 첫 장은 eager 유지)
- **OG 태그**: `og:url`=artlink.cc, `og:image`=`/og-image.png`(1200×630, `frontend/public/`), `twitter:card` 추가. og-image 재생성은 `e2e/og-image-gen.mjs` 참조. ⚠️ og-image.png는 고정 파일명이라 1y immutable로 캐시됨 — **내용을 바꾸면 파일명도 바꿔야** CDN/브라우저에 반영됨

## Admin 개발자 도구 + 운영페이지 개선 (2026-07-20)

### 개발자 도구 탭 (수락 되돌리기 토글)
- **AppSetting 모델** (key-value, 마이그레이션 `add_app_setting`): 런타임 전역 플래그 영속화. 헬퍼 `backend/src/lib/appSettings.ts` (`getSettingBool`/`setSettingBool`, 키 `allowAcceptedRevert`)
- **API**: `GET/PUT /api/admin/dev-settings` (ADMIN 전용 토글, `admin.ts` — 2026-12-07 부터 `{allowAcceptedRevert?, columnMembersOnly?}` 보낸 것만 바꾸고 `columnTab` 도 돌려준다, 아래 '칼럼 회원만 읽기') · `GET /api/settings/flags` (로그인 유저 누구나 — 갤러리 UI가 토글 상태 확인, `routes/settings.ts`)
- **UI**: Admin 마이페이지 '운영 조회' 오른쪽 `개발자 도구` 탭 (`DevToolsSection`, MyPage.tsx). 스위치 토글 + 경고 배너. 쿼리키 `['dev-settings']`, 변경 시 `['feature-flags']` invalidate
- **전이 규칙 변경** (`exhibition.ts` PATCH `/:id/applications/:appId`): 토글 ON이면 **전체 갤러리**가 수락→거절 가능. 수락→접수는 여전히 차단, **정산 완료(`settledAt`) 공모는 차단**
- **되돌리기 정리 트랜잭션**: 해당 작가의 `ExhibitionSubmission`(제출물) + `ArtworkSale`(판매) + `ArtistSettlement`(정산비율) + `SettlementApproval`(정산승인) 삭제 + 제출 작품 이미지 파일 best-effort 삭제. 정원 슬롯·지원횟수는 동적 계산이라 자동 정상화 (지원 이력은 거절 상태로 유지)
- **갤러리 UI** (`ApplicantManager.tsx`): `['feature-flags']` 조회 → 토글 ON이면 "수락 (확정)" 배지 대신 셀렉트(수락/거절) 노출, 거절 선택 시 삭제 경고 ConfirmDialog(variant danger). 되돌리기 후 `['operation-submissions']`까지 invalidate
- **테스트**: `dev-settings-revert.test.ts` (14개 — 토글 API 권한/기본값, OFF 시 차단 유지, ON 시 되돌리기+타 작가 데이터 보존+정원 복구+알림). `helpers.ts cleanDb`에 `appSetting.deleteMany` 추가 (FK 없어 cascade 안 됨 — 테스트 간 토글 누수 방지)

### 작가별 작품 원본(ZIP) 다운로드
- `downloadAllArtworkImagesZip(exTitle, rows, zipName?)` — zipName 파라미터 추가 (`operationPdf.ts`). rows에 1명만 넘기면 개별 작가용
- OperationPage/OperationClassicPage 작가 펼침 패널에 `작품 원본(ZIP)` 버튼 (PDF 3종 옆). 파일명 `{공모명}_{작가명}_작품원본.zip`

### 이름/닉네임 병기
- `nameWithNickname(user)` 헬퍼 (`lib/utils.ts`): `"이름 (닉네임)"`, 닉네임 없거나 이름과 같으면 이름만. **공개 화면은 기존 `displayName`(닉네임 우선) 유지** — 병기는 갤러리/Admin 내부 화면 전용
- 적용: ApplicantManager(목록+연락처), OperationPage/Classic 작가 제출 정보, Admin 운영 조회(공모 지원현황·작가 지원이력)

## 캡션 HWP 적응형 페이지 (2026-07-30)

`GET /api/operations/:id/caption.hwp` — 출품작 수에 맞춰 페이지 수가 자동으로 늘어난다.

- **이전 문제**: 템플릿이 4페이지=96칸 고정이라 96점 초과분을 `slice`로 **조용히 버렸다**(서버 로그 경고만). 실측 재현 = 100점 요청 시 97~100번 누락.
- **해결** (`lib/captionHwp.ts`): 템플릿의 "표 1개 = 1페이지" 레코드 묶음을 복제/삭제해 `pageCount = ceil(작품수 / 24)`로 재구성. 1페이지(구역 정의 보유)는 항상 유지하고 2페이지부터 복제한다.
- **복제 시 반드시 조정하는 필드** (템플릿 4페이지 바이트 비교로 특정):
  1. 표 CTRL_HEADER `offset 24` = 개체 서수(0,1,2…)
  2. 표 CTRL_HEADER `offset 36` = instance id — **페이지마다 유일**해야 함
  3. 최상위(level 0) PARA_HEADER 글자수 MSB(0x80000000) = "마지막 문단" → 문서 전체에서 **마지막 1개만** 설정
  (TABLE 38B·CTRL_DATA 120B·셀 LIST_HEADER는 페이지 간 동일 → 그대로 복제)
- **복제 원본 선택 주의**: 템플릿 3페이지의 18번 칸은 제목 앞에 여분 글자가 있어 **CHAR_SHAPE 런 경계 ≠ 앞쪽 공백 수** → 그 페이지를 복제하면 제목 앞 4글자가 다른 서체로 쪼개진다. `pageCellsAligned()`로 정렬된 페이지만 복제 원본으로 고른다. (기존 4페이지 출력의 67번째 캡션에 있던 결함도 이로써 해소)
- **스트림 확장**: 압축 결과가 Section0 체인 용량(11섹터=5632B)을 넘으면 파일 끝에 섹터를 붙이고 FAT 체인을 연장한다(FAT 여유 엔트리 범위 내). 미니스트림 경계(4096B) 위 유지 + 정확한 선언 크기는 그대로.
- **상한**: `CAPTION_MAX_WORKS = 1200`. 초과 시 400으로 명확히 안내(잘림 없음).
- **검증**: `caption-hwp.test.ts` 19개 (페이지 수 적응·전 작품 포함·구조 불변식·섹터 확장·상한). 추가로 독립 파서(pyhwp)로 20/30/100/200작품 전 제목 존재 + ODT→PDF 렌더 페이지 수(2·5) 확인. ⚠️ 리눅스에는 한글이 없고 LibreOffice HWP 필터는 v3 전용이라(원본 템플릿도 못 엶) **한글 열림 최종 확인은 수동**이다.

## 둘러보기 참여 설계 — 홈 하이라이트 · 좋아요 보드 · 스크랩/초대 (2026-08-01)

실측 진단에서 출발했다: 공개 작품 157점에 **좋아요 총합 18개**(95%가 0개). 작품 공급이 아니라
**참여 루프가 닫혀 있지 않은 것**이 원인이었다. 좋아요를 눌러도 ① 누른 사람에게 아무것도 남지 않고
② 받은 작가는 알 방법이 없고 ③ 눌러봐야 아무것도 결정되지 않았다. 이 셋을 각각 메운다.

### ① 눌러도 남지 않던 문제 → 좋아요 보드
- `GET /api/explore/my-likes` (로그인) — 내가 좋아요한 작품 최신순. 마이페이지 ARTIST **"좋아요한 작품"** 탭.
- 작가가 `showInExplore`를 내렸거나 탈퇴하면 보드에서도 빠진다(작가 선택 존중).

### ② 받아도 모르던 문제 → ARTWORK_LIKE 알림 (작가↔작가 상호성)
- `POST /api/explore/:imageId/like`가 좋아요를 **켤 때만** 작가에게 알린다(취소는 알리지 않음).
- **linkUrl은 누른 사람 프로필(`/portfolio/{likerId}`)** — 맞방문을 유도하는 게 목적이다.
- **24시간 집계**: `Notification.refKey = "artwork-like:{imageId}"`로 미읽음 알림을 찾아 있으면
  새로 쌓지 않고 문구·링크·`createdAt`만 갱신("A님 외 3명이…") → 목록 최상단으로 올라온다.
- 자기 작품 자기 좋아요는 알리지 않는다. 알림 실패해도 좋아요는 성공(best-effort).

### ③ 눌러도 아무것도 안 정해지던 문제 → 홈 ArtWorks (D)
- `GET /api/explore/highlight?limit=8` (인증 불필요) → `{ images, basis }`
  - **정렬 = 전체 좋아요 수 내림차순**. 동점이면 최근 7일 좋아요 많은 순(신선도) → 최신 순.
  - `all`(좋아요 하나라도 있음) / `random`(좋아요 전무, **날짜 시드**로 하루 고정)
  - ⚠️ **정렬 기준은 카드에 찍히는 배지(전체 좋아요 수)와 반드시 같아야 한다.** 처음엔 '최근 7일' 기준으로 정렬하면서 배지는 전체 수를 보여줘 실서비스에서 하트가 `1,1,1,…,3` 순으로 보이는(=하트순이 아닌 것처럼 보이는) 신고가 있었다 — 전체 3개지만 이번 주엔 0개인 작품이 주간 정렬에서 꼴찌로 밀린 것. 회귀 방지 테스트: "화면에 찍히는 하트 수 기준으로 항상 내림차순".
- `GET /api/explore/highlight?seed=N` — **홈 ArtWorks [새로고침]** (2026-08-27). 그 시드로 랜덤 재정렬 + 같은 작가 연속 방지.
  - 둘러보기(`/explore`)의 새로고침과 **같은 함수**(`shuffleNoAdjacent`)를 쓴다 — 두 화면에서 누른 느낌이 같아야 한다.
  - seed가 있으면 좋아요 집계 쿼리 2개를 **건너뛴다**. 연타되는 버튼이라 매번 전체 집계를 돌릴 이유가 없다. `basis`는 `random`.
  - `seed=0`·문자·빈값은 seed 없음으로 취급(좋아요순 유지), 음수는 절대값 — Explore 피드와 동일.
### 경력 배치 — `lib/careerColumns.ts` (2026-08-27)
공개 작가 페이지와 마이페이지 읽기 뷰가 함께 쓴다. 열 수는 `hooks/useCareerColumns`(sm 640 / lg 1024 — Tailwind 와 같은 경계).
- **grid 를 쓰면 안 된다**: 한 **행**의 높이가 그 행에서 제일 긴 칸에 맞춰진다. 실제 데이터가 단체전 20줄 / 개인전·아트페어 3줄이라
  '수상 및 선정'이 개인전에서 한참 떨어져 보였다. `items-start` 는 칸 안에서 위로 붙일 뿐 **행 높이를 못 줄인다**.
- **CSS columns 도 아니다**: 브라우저가 알아서 세로로 채워 어느 항목이 어느 열에 갈지 예측이 안 된다(예전에 개인전+단체전이 한 열에 몰렸다).
- **항목의 줄 수를 무게로 주고, 그때그때 제일 짧은 열에 담는다.** 단순 라운드로빈(i%n)은 2열에서 무너진다 —
  열0=[학력,단체전,수상](26줄) / 열1=[개인전,아트페어](6줄) 이 되어 수상이 1180px 밀리고 오른쪽이 텅 빈다.
- 실측(작가A 데이터, 수상↔개인전 세로 간격): 3열 227px · 2열 509px(개선 전 1180px) · 1열은 단일 열이라 해당 없음.
- **항목 이름은 내용보다 크게**: 이름 `text-sm font-semibold text-gray-900` + 밑줄 / 내용 `text-[13px] text-gray-600`.
  예전엔 이름 12px 회색 · 내용 14px 이라 **이름이 더 작아** 한 열에 두 덩어리가 들어가면 경계가 안 읽혔다.

- `components/home/ArtWorks.tsx` (구 `ExploreHighlight`) — **HomePage 최상단**(2026-08-27 개편 전에는 GalleryOfMonth 아래였다).
  - 제목은 ArtLink 로고와 같은 색 규칙 `Art` + `Works`(#c4302b), 크기는 **로고보다 작게**(20/24px vs 로고 30/36px) — 회사 이름이 섹션 제목에 눌리면 안 된다. **부제는 없다.**
  - **첫 진입부터 랜덤**이다 — 마운트마다 새 시드(`newSeed()`, 1 이상)를 만들어 `?seed=N`으로 부른다.
    좋아요순 고정은 홈에 늘 같은 작품만 걸려 좋아요가 적은 작가가 영영 노출되지 않는 문제가 있었다.
    ⚠️ 그 대가로 "좋아요 → 홈 노출"이라는 참여 동기(위 ③의 원래 설계)는 없어졌다. 되돌리려면 프론트에서 seed만 빼면 서버는 그대로 좋아요순을 준다.
  - 우측 상단 [⟳ 새로고침] · [모두 모아보기 →]. **둘러보기의 유일한 진입점**이다(Navbar 메뉴에서 뺐다).
    색은 `text-gray-500` 이 하한 — gray-300/400 은 흰 배경에서 안 보인다(실사용 지적). 현재 대비 4.84:1.
  - 재정렬 중 `placeholderData: prev => prev` 필수 — 없으면 `images.length === 0 → null` 때문에 섹션이 사라졌다 나타나며 홈이 위로 튄다.

### 갤러리 스카우팅 + 공모 초대 (E)
> ⚠️ **2026-08-28 개편** — 아래 '비공개 스크랩' 설계는 **하트(좋아요)로 통합**됐다. 갤러리도 하트로 작품을 모으고,
> 그 작가에게 초대를 보낸다. 스크랩과 달리 **하트는 작가에게 보인다**("관심을 숨길 이유가 없다"). 백엔드 스크랩
> 모델·라우트·테스트는 **그대로 남겨 두되 화면에서만 뗐다**(`ArtworkDetailModal` 북마크 버튼 삭제, [관심 작품] 탭은 `/explore/my-likes`).

원래 설계(참고 — 백엔드는 유효):

| | 공개 | 작가 알림 | 용도 |
|---|---|---|---|
| 하트(좋아요) | 공개 | O | 응원 → (지금은) 스카우팅도 겸함 |
| 🔖 스크랩 | **비공개** | X | 스카우팅 메모 (UI 미사용) |

- **모델 2개(순수 추가)**: `ArtworkScrap`(userId+imageId unique, memo), `ExhibitionInvite`(exhibitionId+artistId unique, status SENT/APPLIED/DECLINED)
- **API**: `POST /explore/:imageId/scrap`(토글) · `GET /explore/scraps` · `PATCH /explore/scraps/:id`(메모) · `POST /exhibitions/:id/invite` · `GET /exhibitions/:id/invites` · `GET /exhibitions/invites/received` · `PATCH /exhibitions/invites/:id`(숨김)
- **초대는 알림일 뿐 자동 지원이 아니다** — 공모마다 커스텀 질문이 다르므로 작가가 직접 지원해야 한다(단, 초대 수락 = 바로 참가 경로는 별도, `POST /invites/:id/accept`).
- **초대 방어**: 소유 갤러리만 / `APPROVED` + 모집중(`recruitmentClosed·confirmed·ended` 아님) + 마감 전(KST) / 이미 지원한 작가 400 / 중복 초대 409 / 탈퇴·비ARTIST 404 / **공모당 100명·계정당 하루 50명 상한**
- **초대 진입 2방향**(2026-08-28): 작가 고정+공모 선택(`InviteModal` — 작품 모달·관심 작품 탭), 공모 고정+작가 선택(`ExhibitionInviteModal` — 내 공모 지원자 관리 패널, 대상은 하트 저장 작가). UI: ArtistsPage(구 ExplorePage)/홈 모달, MyPage GALLERY **"관심 작품"**(=하트 보드), MyPage ARTIST **[내 전시] 초대받은 전시 탭**.

### 초대 간편 지원 (자동 수락 아님)
갤러리가 작품을 보고 직접 부른 것이므로 지원서를 다시 쓰게 하지 않는다.

- `POST /exhibitions/:id/apply` 에 `viaInvite: true` → **작가 포트폴리오의 약력·경력·작품사진(최대 10장)·포트폴리오 파일을 서버가 복사해 첨부**한다(스냅샷이며 이후 포트폴리오 수정과 무관). 약력이 비면 `(초대 지원 — 작가 포트폴리오 참조)` 폴백.
- **약관 동의와 필수 추가질문은 그대로 받는다** — 법적 요건이고, 갤러리가 직접 물은 항목이기 때문. 추가질문이 없으면 약관 체크 한 번으로 끝.
- 포트폴리오에 작품이 0장이면 400(빈 지원서가 갤러리에 가는 것 방지).
- **자동 수락하지 않는다** — 상태는 평소와 같은 `SUBMITTED`, 수락/거절은 갤러리가 결정. 갤러리 알림: *"초대한 작가(X)가 지원했습니다. 수락 여부를 결정해주세요."*
- 진입점 2곳: 마이페이지 **"받은 초대"**, 공모 상세(초대받은 작가만 버튼이 **간편 지원**으로 바뀜 — `GET /exhibitions/:id` 응답의 `invited`). 초대받은 작가도 "지원서를 직접 작성해서 지원하기" 링크로 기존 폼 사용 가능.
- 지원자 목록(`GET /:id/applications`)에 `invited` 플래그 → **"초대한 작가"** 배지.

### 초대 남용 방지 / 정원 연동
- **하루 10명 상한**(갤러리 계정 기준 24시간 롤링, 공모를 나눠 보내도 합산).
- **선정 인원(수락 수)이 찬 공모**는 ① 초대 자체가 400 ② 받은 초대 목록에서 자동 제외 ③ 상세 `invited=false`. (2026-09-27 부터 정원 = 선정 인원 — 아래 「정원 = 선정 인원 · 초대 코드」)
  ⚠️ **DB에서 지우지 않고 조회 시점 계산으로 감춘다** — 수락이 되돌려지면(개발자 도구) 자리가 다시 생기므로 그때 다시 유효해져야 한다. 이미 지원한 건은 상태 확인이 필요하므로 정원과 무관하게 남긴다. 계산은 `lib/inviteCode.ts` 의 `countSelected`/`selectedCounts`(`status = 'ACCEPTED'`) 한 곳 — 옛 `activeApplicationCounts`(거절 제외 전체)는 지웠다.
- 작가의 초대 **삭제**(`PATCH /invites/:id`)는 행을 지우지 않고 `status='DECLINED'` — 유니크 제약(exhibitionId+artistId)이 살아 있어야 **재초대 스팸**이 막힌다. 작가 목록에서는 완전히 사라진다.

### 검증
- `explore-engagement.test.ts` **53개** — 하이라이트 폴백 3분기·`isLiked` 반영·비공개/탈퇴 제외, 좋아요 보드, 알림 집계(5명 "외 4명"·읽은 알림 분리·24시간 창)·자기좋아요 제외, 스크랩 권한/토글/메모/**작가 미노출**, 간편 지원(포트폴리오 첨부·약관 필수·작품 0장 차단·우회 시도), 초대 방어(중복·마감·정원·상한 10명·재초대 차단)·정원 복구 시 재노출.
- E2E `e2e/tests/26-invite-engagement.spec.ts` **9개** — 홈 확대·좋아요 지속, 좋아요 명단, 보드, 스크랩 프라이버시, **복합 시나리오(발견→스크랩→초대→알림→간편지원→수락→운영페이지)**, 상세 버튼 분기, 삭제 다이얼로그, 정원 마감, 하루 상한.
- ⚠️ **확대 모달 이미지에 `min-h-[200px]` 필수** — 이미지 로드가 실패하면 높이가 0이 되어 정보줄이 위로 올라오고 우상단 닫기 버튼이 좋아요 버튼을 덮어 클릭이 막힌다(E2E에서 실제 재현).

## 트래픽·동시성 하드닝 (2026-09-04)

E2E 부하 스위트(`e2e/tests/39~41`)로 **실측해서** 찾은 것 셋. 전부 "기능은 되는데 사람이 몰리면 깨지는" 종류라
단발 기능 테스트로는 안 잡혔다.

### ① 토글 연타 → 400 (커뮤니티·ArtStory 좋아요, 이웃 추가)
- **증상**: 하트를 빠르게 두 번 누르면 `{"error":"데이터 처리 중 오류가 발생했습니다."}`.
  실측 동시 10회에 **200 1건 + 400 9건**. 커뮤니티는 조용히 롤백("눌렀는데 안 눌림"),
  ArtStory 는 **에러 토스트**까지 떴다.
- **원인**: `findUnique` 로 확인한 뒤 `create`/`delete` 하는데 그 확인이 **트랜잭션 밖**이라,
  동시 요청이 둘 다 "없음"을 보고 들어가 unique 제약을 위반했다.
- **수정**: `deleteMany`/`createMany({skipDuplicates})` 로 **던지지 않게** 하고, 카운터는
  `1` 이 아니라 **실제로 바뀐 행 수(`.count`)만큼** 증감한다 → 에러도 드리프트도 사라진다.
  `routes/community.ts`·`routes/story.ts`·`routes/follow.ts`. (`explore.ts` 는 이미 같은 해법이 있었다)
- **결과**: 동시 10회 → **전부 200**. 좋아요 17명 동시 = 정확히 17.

### ② 대화방이 메시지를 전부 내려주고, 화면이 그걸 8초마다 다시 받음
- **실측**: 메시지당 287 bytes. 233개 65KB(8.2KB/s) · 1,000개 280KB(35KB/s) ·
  **5,000개 1.4MB(175KB/s, 1시간 616MB)** — 방이 오래될수록 무거워지는 구조.
- **수정**: `lib/chat.ts readChat` 에 창(`CHAT_PAGE_SIZE` 150)을 두고 커서를 붙였다.
  `GET /chats/:id` 는 최근 150개 + `hasMore` + `readers`,
  `?after=<id>` 는 새 것만(폴링), `?before=<id>` 는 지난 것(더 보기). 커서는 `createdAt` 이 아니라 **`id`**.
  화면(`MessagesPage`)은 누적 state 에 **id 로 병합**(`chatView.mergeMessages`)하고,
  `readers` 로 **모든** 메시지의 읽음 표시를 다시 계산한다(`applyReadState`).
- **결과**: 200개 방 열기 42KB · **조용한 폴링 391 bytes**(방 크기와 무관).

### ③ 안읽음 배지 N+1
- `unreadChatCount` 는 **모든 로그인 사용자가 30초마다**, `listChats` 는 15초마다 부르는데
  둘 다 방 수만큼 쿼리를 돌았다(실측 방1 13ms → 방17 25ms). 사용자가 늘면 배경 폴링이 커넥션을 먹는다.
- 기준 시각(`lastReadAt`)이 방마다 다르므로 `unreadWhere` 로 **`OR` 한 덩어리**를 만들어
  `groupBy` **한 번**에 묻는다(`@@index([chatId, createdAt])` 를 그대로 탄다).

### 이상 없음으로 확인된 것 (같은 하니스)
카운트 정합성(17명 동시 좋아요·댓글·조회, 동시 삭제) · 페이지네이션(글 103개 6페이지 중복·누락 0) ·
목록 응답 5~7ms · 동시 30요청 실패 0 · 메시지 동시 30건 유실·중복 0 · 같은 상대 방 20회 동시 개설 → 1개 ·
ArtLook 장면 21개 × 2바퀴에 WebGL 컨텍스트 **1개** 유지·손실 0·메모리 10.0MB 고정.

## 운영페이지 일괄 다운로드 성능 (2026-08-03)

**신고**: 실서비스 운영페이지에서 "전체 작품원본(ZIP)"·"전체 PDF(ZIP)"가 끝나지 않음.

### 원인 (운영 로그 + 실측으로 확정)
1. **모든 이미지가 백엔드 `image-proxy` 경유** — R2 버킷에 CORS가 없어 브라우저가 직접 읽지 못했고(캔버스 taint), 어쩔 수 없이 Render 인스턴스가 전 이미지를 중계했다. 로그에 `AbortSignal.timeout(10000)` 초과 **500이 다수**(`10003.984 ms`).
2. **완전 순차** — `for` 루프에서 한 장씩 `await`.
3. **PDF가 같은 이미지를 다시 받음** — ZIP과 캐시를 공유하지 않아 작가마다 재요청, `waitImages`가 최대 8초씩 대기.
4. **캔버스 재인코딩** — "원본"이라면서 JPEG 0.95로 재압축(화질 손실·EXIF 소실)하고 디코딩/인코딩 비용까지 냈다.
5. 재시도·진행률 없음 → 멈춘 것처럼 보임.

> R2 자체는 정상이었다(직접 20회 연속 0.3초, 열화 없음). 병목은 **중계 구간**.

### 해결
- **R2 버킷 CORS 개방**(대시보드 작업, `artlink.cc`/`onrender.com`/`localhost:5173`만 `GET,HEAD`) → 브라우저가 **R2에서 직접** 수신.
- **`lib/imageFetch.ts` 신설** — 이미지 획득을 한 곳으로 모음
  - 경로: **R2 직접 → 동일출처 프록시 폴백 → 1회 재시도**, 각 25초 상한(무한 대기 불가)
  - **URL 캐시**를 ZIP/PDF가 공유 → 같은 이미지를 두 번 받지 않음
  - `mapLimit(items, 5, fn, onProgress)` — 동시 5개(브라우저 호스트당 연결 한계 고려), 결과는 입력 순서 유지
- **ZIP은 원본 바이트 그대로 저장** — 캔버스 재인코딩 제거. 확장자는 실제 MIME 기준(jpg/png/webp)
- **PDF는 이미지 선수집 후 `blob:` URL 주입** — 동일출처라 taint 없음, 렌더 중 네트워크 0
- **진행률 실시간 표시**("작품 원본 12/60장 모으는 중") + **실패 목록 명시**
- **프록시 스트리밍 전환** — `arrayBuffer()` 버퍼링 → `Readable.fromWeb().pipe(res)`, 클라이언트 중단 시 업스트림도 중단. 타임아웃 10초 → **20초**

### 실측 (실제 R2 원본 24장, 프로덕션 브라우저)
| | 소요 | 장당 | 실패 |
|---|---|---|---|
| 전 | 95.7초 | 3988ms | 1장 |
| 후 | 1.0초 | 41ms | 0장 |

→ **97배**. 작품 100점 환산 시 약 400초 → 4초.

### 타임아웃은 '총 시간'이 아니라 '무응답'으로 판정
총 시간으로 자르면 **죽은 요청과 느린 요청을 구분하지 못한다.** 작품 이미지가 평균 1MB(실측: 중앙 1042KB)라 1Mbps 회선에선 정상 다운로드도 8초가 걸린다 — 짧은 총 시간 제한은 멀쩡한 다운로드를 끊는다. 이어받기가 없어 재시도는 0부터 다시 받으므로, 느린 회선에서 '짧은 타임아웃 + 재시도'는 순손해다.
  - 첫 응답(헤더)까지 **10초** / 이후 **무응답 15초**(청크가 올 때마다 리셋) / 이미지 1장 총 예산 **90초**
  - 재시도는 **retryable(연결오류·5xx·429)에만**. `fatal`(404·비이미지)과 `slow`(타임아웃)는 재시도해도 결과가 같아 시간만 3배가 된다
  - 결과: 죽은 이미지 판정이 75초 → 최대 ~20초로 줄고, **느리지만 살아 있는 다운로드는 오히려 성공률이 올라간다**

### 실패 시 사용자 안내
- 작품 원본 ZIP: 실패 건수 + 작품명(최대 5건 + "외 N건")
- **전체 PDF ZIP**: `prefetchImages`가 못 받은 URL을 반환 → 작가·작품명으로 변환해 `(이미지 N개 누락)` + 목록 안내. 예전엔 실패를 삼켜 **PDF에 이미지가 빈 채로 나가도 알 수 없었다**(2026-08-04 지적).

### 진행률 표시 위치 — 토스트가 아니라 **버튼**
"N장째 불러오는 중"이 **사라졌다 생겼다** 한다는 신고(2026-08-04). 토스트는 성격상 사라질 수 있어 장시간 작업의 진행률을 담기에 부적합하다.
→ 진행률은 **버튼 라벨**(`이미지 12/60장`)로 옮겼다. 작업이 끝날 때까지 유지되고 끝나면 원래 라벨로 돌아온다. 토스트는 시작/완료/실패 안내만 담당.
부수적으로 전역 `toastOptions.duration`이 **로딩 토스트의 기본값(Infinity)까지 덮어쓰는** 문제도 확인해 `loading: { duration: Infinity }`로 분리했다(`lib/toastOptions.ts`).
⚠️ 로컬에서 토스트가 사라지는 현상 자체는 재현하지 못했다(갱신 간격 4초로 벌려도 유지). 그래서 duration 수정은 방어적 조치이고, **실질 해결은 버튼 인라인 표시**다.

### 검증
- `frontend/src/__tests__/imageFetch.test.ts` 14개 — 동시성 상한·순서 보존·진행률, 직접→폴백→재시도, **캐시 공유(같은 URL 네트워크 1회)**, 확장자 판정, 비이미지 거부
- `backend/src/__tests__/upload-proxy-stream.test.ts` 5개 — 스트리밍 후에도 바이트 무손실·보안 헤더·SSRF/리다이렉트/MIME 차단 유지
- E2E `e2e/tests/27-operation-zip.spec.ts` 3개 — 실제 R2 이미지로 ZIP·PDF 다운로드 발생, 진행률 문구, **실패 시 작품명 안내**
- ⚠️ E2E에서 갤러리 소유 갤러리는 `ownedGalleryId()`로 찾을 것. 목록에서 아무 승인 갤러리나 집으면 **다른 갤러리 계정 소유**라 403이 난다(스펙 26 F4가 별도 갤러리 계정을 만든다).

## 일괄 다운로드 — "하나라도 빠지면 안 된다" (2026-08-04)

**지적**: 전체 다운로드에서 이미지 하나가 빠지면 그대로 넘어가는 게 문제다. "될 때까지 해야 하는 것 아니냐 — 다만 무작정 기다리게 하는 건 아니고."

이 둘은 충돌한다. 무한 재시도는 "안 끝나는" 그 사고로 되돌아가고, 한 번 실패에 포기하면 조용히 빠진다. 그래서 **3겹**으로 나눴다.

| 겹 | 무엇 | 어디 | 대기 |
|---|---|---|---|
| ① 자동 회수 | 배치가 끝난 뒤 **실패분만** 다시 (최대 2라운드, 백오프 1.5s→4s) | `imageFetch.ts` `recoverFailed()` | 전체 **45초 예산** 상한 |
| ② 수동 재시도 | 사라지지 않는 **배너 + [다시 받기]** | `components/shared/MissingImagesBanner.tsx` | 사용자가 원할 때만 |
| ③ 자기기록 | ZIP 안에 `_받지못한작품.txt` | `operationPdf.ts` `missingNote()` | — |

### ① 왜 "배치 후" 재시도는 배치 중 재시도와 다른가
배치 도중엔 동시 5장이 회선을 나눠 쓰고 서버도 같은 순간 몰린 요청을 처리한다. **배치가 끝나면 그 경쟁이 사라져 같은 요청도 성공할 여지가 생긴다.** 그래서 배치 중엔 재시도하지 않던 `slow`(타임아웃)까지 여기서는 대상에 넣는다. 상한이 두 개(라운드 수 + 시간 예산)라 "무작정"이 되지 않는다.

### ⚠️ 전제 조건 — 실패는 캐시에 남기지 않는다
`fetchImage`가 **실패한 약속(null)까지 캐시에 영구 보관**하고 있었다. 이 상태로는 [다시 받기]를 눌러도 캐시가 즉시 null을 돌려주며 **네트워크를 아예 타지 않는다** — 재시도 기능 자체가 무력화된다. 진행 중일 때만 공유하고(중복 요청 방지) 실패로 끝나면 즉시 비운다. 성공은 계속 캐시하므로 **재시도가 이미 받은 것까지 다시 받지는 않는다**(그래서 다시 받기가 빠르다).

### ZIP 구조 — 작가별 폴더 (2026-08-04)
전체 다운로드는 파일이 평평하게 쏟아져 작가가 여럿이면 정리가 안 됐다. **작가명 폴더**로 나눈다.

```
공모명_작품원본.zip              공모명_전체제출물.zip
  ├ 한도윤/                        ├ 한도윤/
  │   └ 한도윤_작품A_50x50_….jpg   │   ├ 공모명_한도윤_출품리스트.pdf
  └ 이서준/                        │   ├ 공모명_한도윤_작가약력.pdf
      └ …                          │   └ 공모명_한도윤_작가노트.pdf
                                   └ 이서준/ …
  _받지못한작품.txt (있을 때만, 최상단)
```

- **폴더에 작가명이 있어도 파일명에 그대로 둔다.** 파일을 폴더 밖으로 꺼내 인쇄소·디자이너에게 넘기거나 메일로 보내는 일이 잦은데, 그때 이름이 없으면 어느 작가 것인지 알 수 없다.
- ⚠️ **동명이인은 폴더를 분리한다**(`artistFolderNames()` → `김민수`, `김민수 (2)`). 합치면 갤러리가 서로 다른 작가의 작품을 섞어버리는데, **파일이 사라지지 않아 눈치채기도 어렵다.**
- 이름 중복 검사(`_2`, `_3`)는 **폴더별**로 한다 — 다른 작가 폴더의 같은 파일명은 충돌이 아니다.
- 누락 메모는 작가를 가로지르는 정보라 **최상단**에 둔다.
- 지원서 ZIP은 지원자당 PDF가 1개라 폴더를 만들지 않는다(폴더당 파일 1개는 의미 없음).

### ③ 왜 파일에까지 남기나
화면 안내는 페이지를 닫으면 사라진다. 작품이 하나 빠졌는데 안내마저 사라지면 **빠진 사실 자체를** 모른다. ZIP 안 메모는 화면과 달리 목록을 **자르지 않는다**(화면은 3건까지만 보여줌).

### 개별 PDF 경로도 선수집 적용 (그동안 누락돼 있던 부분)
`prefetchImages`가 "전체 제출물 ZIP" 한 곳에서만 호출되고 있었다. 나머지는 `<img src>`가 전부 백엔드 프록시를 타 **바로 그 성능 사고와 같은 구조**였다. 전부 `prefetchForPdf()`(선수집 + 자동 회수 + 누락 목록 반환)를 거치게 했다.

| 경로 | 이미지 규모 | 반환 |
|---|---|---|
| 작가별/전체 정산서 | 판매작 수 | `{ missing: string[] }` |
| 지원서 1건 | 작가당 최대 150장(2026-09-22 전엔 30) | `{ missing: number }` |
| 전체 지원서 ZIP | 지원자 × 30장 (**가장 큼**) | `{ count, missing: string[] }` |

### ⚠️ 이 작업 중 발견 — 직접 경로가 조용히 죽어 있었다 (브라우저 캐시 CORS 오염)
정산서 PDF E2E를 붙이자 **프록시 요청이 6건** 나왔다(선수집을 넣었으니 0이어야 한다). 추적 결과:

1. 운영 페이지가 같은 이미지를 먼저 평범한 `<img src>`(**`crossorigin` 없음**)로 그린다 → 브라우저 HTTP 캐시에 **CORS 정보 없는 항목**이 남는다.
2. 곧이어 ZIP/PDF가 같은 URL을 **CORS 모드 `fetch`** 로 요청 → 브라우저가 그 캐시 항목을 재사용하며 `has been blocked by CORS policy`로 **차단**한다. 서버 응답 헤더는 정상이다(`curl`로 확인: `Access-Control-Allow-Origin: http://localhost:5173` 정상 반환).
3. 직접 경로가 죽고 **조용히 프록시로 되돌아간다** — 우리가 없앤 바로 그 느린 구조.

> 화면에 썸네일이 이미 떠 있는 상태에서 다운로드를 누르면 재현된다. 목록이 접혀 있으면(썸네일 미렌더) 재현되지 않아, 앞선 실측에서 드러나지 않았다.

**해결**: R2 직접 요청에만 `cache: 'reload'`. 캐시를 건너뛰고 네트워크에서 새로 받아 오염된 항목을 피한다. 검증: 프록시 요청 **6건 → 0건**.
- `crossOrigin="anonymous"`를 화면 `<img>`에 다는 방법도 있지만, R2 CORS 허용목록에 없는 출처에서는 **이미지가 아예 안 보이게** 되어 위험이 더 크다. 다운로드 경로만 고치는 쪽을 택했다.
- `cache: 'force-cache'`를 제거하는 것만으로는 **해결되지 않는다**(실측). 브라우저는 캐시 옵션과 무관하게 그 항목을 재사용한다.

`imageSrc`의 캐시 미스는 **프록시 유지**(R2 직접으로 바꾸지 않음). 이제 모든 경로가 선수집을 하므로 여기까지 오는 건 선수집이 실패한 이미지뿐인데, 브라우저에서 실패한 주소를 브라우저로 다시 요청해봐야 결과가 같다. **프록시는 서버가 대신 받아오는 다른 경로**라 오히려 성공할 여지가 있다.

### 검증
- `frontend/src/__tests__/imageFetch.test.ts` 26개(+7) — 실패 캐시 무효화, 회수 성공/실패/예산초과/라운드 진행률
- `frontend/src/__tests__/operationZip.test.ts` 10개 — 누락 메모(목록을 자르지 않는지), **작가 폴더 동명이인 분리·경로구분자 제거**
- E2E `e2e/tests/28-download-recovery.spec.ts` 6개 — 자동 회수, 배너 지속(토스트 소멸 시간 경과 후에도), ZIP 자기기록, **작가 2명 → 폴더 2개**, **정산서·지원서 PDF(그동안 커버리지 0)**

## R2 이미지 도메인 전환 — 개발용 URL → 커스텀 도메인 (2026-08-04)

### 배경
모든 이미지 주소가 Cloudflare의 **Public Development URL**(`pub-<hash>.r2.dev`)이었다. 이름 그대로 **개발용**이라 Cloudflare가 속도 제한을 걸어두며, 캐싱도 프로덕션 수준이 아니다. 프로덕션 트래픽을 여기에 태우면 안 된다. → 커스텀 도메인 `img.artlink.cc`로 옮긴다.

### 전환기의 함정 — `R2_PUBLIC_URL`을 그냥 바꾸면 두 곳이 조용히 깨진다
DB에 **이미 저장된 이미지 주소는 전부 옛 도메인**이다(실측: 표본 69/69). 그런데 `R2_PUBLIC_URL`은 단순 접두사 비교로 3곳에서 쓰인다.

| 위치 | 그냥 바꾸면 |
|---|---|
| `routes/upload.ts` 업로드 URL 생성 | (정상 — 새 주소로 저장) |
| `routes/upload.ts` `image-proxy` SSRF 허용검사 | 옛 주소가 **400**으로 막혀 R2 직접 수신이 실패했을 때의 **폴백이 죽는다** |
| `lib/storage.ts` `deleteUploadedFile` | 옛 주소를 "우리 것"으로 못 알아봐 **에러 없이 조용히** 건너뛴다 → R2에 고아 파일이 계속 쌓인다 |

### 해결 — `lib/r2Urls.ts` (공개 주소를 목록으로)
`R2_PUBLIC_URL`에 **쉼표로 여러 개**를 넣을 수 있게 했다.

```
R2_PUBLIC_URL="https://img.artlink.cc,https://pub-xxxx.r2.dev"
                 └ 첫 번째 = 신규 업로드에 쓸 정식 주소
                 └ 전체    = 프록시 허용·파일 삭제 시 "우리 것"으로 인정
```

- `r2CanonicalBase()` — 업로드 URL 생성 (`upload.ts`)
- `matchR2Base(url)` — 일치하면 그때 쓴 base를 반환(키 추출에 필요). 프록시 허용검사·파일 삭제가 공유
- 값이 하나면 예전과 **완전히 동일하게 동작**(하위호환)

**SSRF 방어는 그대로**: 호스트네임 정확 일치 + 동일 프로토콜 + 경로 접두사(`base + '/'`) 3중 검사. `evil.com/?x=https://img.artlink.cc/a.jpg`, `img.artlink.cc.evil.com` 같은 우회는 여전히 차단.

### 적용 순서 (반드시 지킬 것)
1. **먼저 배포** — 위 코드(두 도메인 허용)를 올린다.
2. **그 다음** Render 환경변수 `R2_PUBLIC_URL`을 `https://img.artlink.cc,https://pub-xxxx.r2.dev`로 변경.
   순서를 바꾸면 배포 전까지 옛 이미지의 프록시 폴백이 400으로 막힌다.
3. 옛 주소는 **지우지 않는다**. DB에 남아 있는 한 계속 목록에 둬야 삭제·폴백이 동작한다.

> R2 CORS 정책은 **버킷 단위**라 커스텀 도메인에도 그대로 적용된다(별도 설정 불필요). 실측: `img.artlink.cc` 200 + `access-control-allow-origin: https://artlink.cc`, 응답 0.345s(옛 도메인 0.312s와 동등, 캐싱 켜기 전 기준).

### 검증
- `backend/src/__tests__/r2-urls.test.ts` 12개 — 단일/다중 도메인, 정식 주소 선택, 키 추출, SSRF 우회 6종 차단
- `backend/src/__tests__/storage-delete.test.ts` 4개 — 신·구 도메인 삭제, 폴더 키 보존, 남의 도메인 무시
- `backend/src/__tests__/upload-proxy-stream.test.ts` +3개 — 라우트에서 두 도메인 모두 중계, 화이트리스트 밖은 400

## 프로그래매틱 SEO — robots/sitemap + 페이지별 meta 주입 (2026-08-01)

SPA라 서버가 내려주는 HTML이 모든 URL에서 동일했다. 그 결과 ① 검색엔진에 공모/갤러리 수백 개가 중복 페이지로 보이고 ② **JS를 실행하지 않는 카톡/페북 공유봇**에는 어떤 링크를 공유해도 같은 미리보기가 떴다. SSR 도입 없이 `<head>`의 meta 블록만 서버에서 갈아끼워 해결한다.

### (a) 색인 진입로 — `routes/seo.ts`
- `GET /robots.txt` (text/plain), `GET /sitemap.xml` (application/xml). 이전엔 SPA 와일드카드에 걸려 **index.html이 200으로** 나갔다(sitemap 제출 시 파싱 에러).
- `NODE_ENV` 조건 **밖**에 등록 — dist가 필요 없어 기존 supertest 스위트로 그대로 검증된다.
- robots.txt 가 막는 곳: `/mypage` `/messages` `/login` `/auth` `/operations`. ⚠️⚠️ **`/api` 는 막지 않는다**(2026-12-10, 규칙 97 — `.claude/rules/seo.md`).
  화면이 먼저 뜬 뒤 `/api` 로 내용을 받는데, 구글은 robots.txt 를 지키며 화면을 그린다. 2026-08~12 동안 `/api` 를 막아 두어
  실서버 상세가 구글에겐 전부 '공모를 찾을 수 없습니다'·'글을 찾을 수 없습니다'(soft 404)였다. 대신 모든 `/api` 응답에 `X-Robots-Tag: noindex`(`index.ts`, `Cache-Control: no-store` 와 같은 미들웨어).
- sitemap 대상: 정적 주소(`seoMeta.ts PAGE_PATHS` — `/`·`/exhibitions`·`/galleries`·`/shows`·`/artists`·`/community` + `/terms`·`/privacy`) +
  승인 갤러리 · 공개 공모(`publicExhibitionWhere` — **갤러리 없이 연 아트링크 주최 공모 포함**) · 승인 전시 · `user.deletedAt:null`이고 이미지 1장 이상인 포트폴리오 ·
  커뮤니티 글(익명·숨긴 탭 제외). 주소는 대표 주소(핸들이 있으면 `/@핸들`). `lastmod` 는 공모·글 = `contentUpdatedAt`(내용이 바뀐 날, (a-2)) · 포트폴리오 = `updatedAt` · 갤러리·전시는 없음(조회수 증가가 `@updatedAt` 을 바꿔 수정일이 틀린다).
  TTL 10분 캐시, 상한 5,000 URL(종류마다 최근 것부터). DB 실패 시 **정적 URL만 담은 유효한 sitemap**을 반환(503로 죽이지 않음).

### (a-2) 내용이 바뀐 날 · 네이버 자동 알림 · RSS · 404 (2026-12-27, 규칙 101 — `.claude/rules/seo.md`)
- `Exhibition.contentUpdatedAt` · `Post.contentUpdatedAt` — 방문자에게 보이는 값이 실제로 달라졌을 때만. 판정 `lib/contentDate.ts`(저장 전 값과 저장할 값을 견준다 — jsonb 키 순서·날짜 글자·없음을 같은 것으로).
- 공개·내용 수정·삭제 → `lib/searchNotify.ts`: ① 그 화면의 첫 HTML·사이트맵·RSS 기억 버리기(`forgetSeo`·`lib/seoFeedCache.ts`) ② 공개된 공고·칼럼이면 `lib/indexNow.ts` 로 네이버에 알림(10초 모아 한 번, 5초 제한, 실서버에서만, 저장은 기다리지 않는다).
  부르는 곳: `routes/exhibition.ts`(주최 등록·수정·사진) · `approval.ts`(승인·거절·수정 요청 승인·갤러리 승인/거절) · `operation.ts`(모집 마감) · `community.ts`(글 CUD·탭 옮기기) · `lib/deletion.ts`(공모·갤러리 삭제) · `auth.ts`(탈퇴).
- `GET /rss.xml`(최신 공고·칼럼 50, 비회원이 보는 본문까지, 10분 기억, 실패하면 503) · `GET /<IndexNow 키>.txt`.
- 없는·비공개 공고와 없는 글은 **404**(같은 SPA 화면 · `no-store`) — 우리 앱(`isOurApp`)과 DB 실패에만 200.

### (b) 상세 페이지 meta 주입 — `lib/seoMeta.ts`
- 대상: `/exhibitions/:id`, `/galleries/:id`, `/shows/:id`, `/portfolio/:id`, `/@:handle`(작가→갤러리 순), `/community/:id`, `/feed?story=` +
  **목록 화면**(2026-12-10, 종류 `page` — `PAGE_META` 의 정해 둔 제목·설명, DB 를 안 본다 → 아래 rate limit(`seoLimiter`) 밖 — 홈이 상세의 주입 몫을 먹지 않게. 대표 주소는 경로만).
- 주입하는 화면마다 `<link rel="canonical">` = og:url. 기본 블록(index.html)에는 canonical 을 두지 않는다(주입 안 하는 모든 화면이 홈을 가리키게 된다).
  index.html 기본 제목 = 홈 제목(`ArtLink 아트링크 | …` — 한글 이름 포함, 프론트 테스트가 대조). 화면은 `document.title` 을 바꾸지 않는다.
- 공모는 `publicExhibitionWhere`(승인 + 갤러리가 있으면 그 갤러리도 승인) — 예전 `gallery: { status: 'APPROVED' }` 는 갤러리 없는 공모를 걸러 실서버 48개 중 31개가 기본 제목이었다.
  갤러리 없는 공모의 제목은 '공모명 | 작가 모집 - ArtLink'(바깥 기관 공모가 많아 주최 이름을 붙이지 않는다).
- **기존 SPA 와일드카드(`index.ts`의 `/{*path}`)는 수정하지 않는다.** 명시 라우트 4개를 그 앞에 추가하고, 조건 미달이면 `next()`로 흘려보내 와일드카드가 원본을 내려준다 → 최악의 경우가 "현재 동작".
- `frontend/index.html`의 `<!--SEO_META_START-->` ~ `<!--SEO_META_END-->` 사이를 통째로 교체(og 태그 중복 없음). 마커가 없으면 주입하지 않으며, **프론트 테스트 `seoMarkers.test.ts`가 마커 존재를 감시**한다. `facebook-domain-verification`은 마커 밖.

**방어 4종 (설계 근거)**
1. **인젝션**: 값이 HTML이 되는 지점은 `buildMetaTags()` 하나뿐이고 전부 `escapeAttr()`(`& < > " '` + 제어문자 제거)를 통과. 문맥이 `content="..."` 속성값 하나로 고정돼 이 치환이면 완전하다. 호출부에서 문자열을 이어붙일 수 없는 구조 → 이스케이프 누락 불가. og:image는 `https://` 또는 `/uploads/` **화이트리스트**만 통과.
2. **DB 장애**: 경로 allowlist(정수 id `^\d{1,9}$`만) + 1.5초 타임아웃 + `try/catch` → 실패 시 `next()`. 템플릿은 기동 후 1회만 읽어 메모리 보관(읽기 실패 시 주입만 비활성).
3. **비공개 노출**: 쿼리에 `status:'APPROVED'`(공모/전시는 소속 갤러리도) / `deletedAt:null`을 못 박음. 노출 필드 화이트리스트 = 제목·지역·기간·한줄소개·대표이미지 (연락처/주소상세/이메일 제외). 작가는 닉네임 우선.
4. **부하**: TTL 60초 인메모리 캐시(상한 500, **없는 id도 캐시**해 열거 공격 흡수) + `/api`와 별개의 rate limit **10분 800회**. ⚠️ 초과해도 **429를 던지지 않고** `SEO_RATE_LIMITED` 표시만 남겨 주입만 생략한다(공유 링크로 트래픽이 몰려도 페이지는 정상).

### (b-2) 첫 HTML 에 본문 — `lib/seoBody.ts` (2026-12-19, 규칙 99 — `.claude/rules/seo.md`)
- 위와 같은 요청·같은 조회에서 본문 HTML 도 만들어 빈 `#root` 안에 `<style>` + `<main id="seo-body">` 로 넣는다(`injectBody`). React `createRoot` 가 뜨면서 비운다 — SSR·hydrate 가 아니다.
- 종류별: 글(`postBody` — 문서 JSON 의 모든 블록, 시리즈·이 탭의 다른 글 링크) · 공모 · 갤러리 · 전시 · 작가 홈페이지(캡션·작가노트·약력·경력) · 작품 공유 주소 · 소식 · 홈과 목록(`listBody` — 상세로 가는 링크, 60초마다 뒤에서 새로 만든다).
- **비회원 화면에 보이는 것만**. 회원만 읽는 칼럼은 `postPreview.ts guestDoc` 하나가 상세 응답과 이 HTML 을 같이 자른다. 연락처·주소·가격·조회수·익명 글쓴이는 없다. 로봇과 사람이 같은 HTML 을 받는다.
- 값은 `lib/seoHtml.ts escapeAttr` 또는 `sanitizeRichText` 를 거친 것만. 본문을 만들다 실패하면 제목·설명만 나간다(`tryBody`). 기억은 500개 또는 본문 글자 합 800만까지.
- 사람에게는 높이 0(요소에 직접 건 스타일) · 4초 뒤에도 앱이 안 뜨면 펼친다 · 사진은 받지 않는다.

### 킬스위치 / 환경변수
- `INDEXNOW=off` → 네이버 자동 알림만 끈다. 켜는 변수는 없다(`NODE_ENV=production` + Render 의 `RENDER=true`).
- `SEO_BODY=off` → 본문만 끈다(제목·설명은 그대로).
- `SEO_META=off` → 주입만 비활성(robots/sitemap은 유지). Render 대시보드에서 즉시 되돌릴 수 있는 1차 롤백 수단.
- `PUBLIC_BASE_URL` (기본 `https://artlink.cc`) → sitemap·og:url·이미지 절대경로 기준값.

### (c) 로봇 거르기 — `lib/bot.ts` (2026-12-10)
- `/api` 를 열었으니 구글이 화면을 그리며 상세·조회수·방문 요청을 보낸다. `isBotUserAgent`(UA)가 로봇이면: 갤러리·공모·전시 조회수(`bumpViewCount(…, userAgent)`) ·
  커뮤니티 글 조회수(`counted:false`) · 일간 방문자(204, 안 남김) · 비회원 둘러보기(204, 안 남김)에서 뺀다. 내용 응답은 그대로.
- 식은 화면 `guestActivity.ts BOT_RE` 와 같다(프론트 `seoBotFilter.test.ts` 가 대조). HeadlessChrome(E2E)·'naver'(네이버 앱 인앱 = 사람)는 넣지 않는다.
- 재현 하니스 `scratchpad/seo/googlebot-view.mjs` — 그 사이트의 robots.txt 를 읽어 막힌 주소를 끊고 Pixel 7 로 그린다(UA 에 Bot, 통계 요청은 늘 끊고 sendBeacon 바꿔 끼움).

### 검증
- `backend/src/__tests__/seo.test.ts` 27개 + `frontend/src/__tests__/seoMarkers.test.ts` 4개.
- 2026-12-10: `seo.test.ts` +9(갤러리 없는 공모 · canonical · 목록 제목 · 사이트맵 글·핸들·수정일) · `seo-bots.test.ts` 9(로봇 판정 · robots · noindex · 통계에서 빼기) · 프론트 `seoBotFilter.test.ts` 2.
  로컬 운영 모드(빌드 + `NODE_ENV=production`)에서 목록·상세 제목·대표 주소, 하니스로 고치기 전('찾을 수 없습니다') / 뒤(공모 제목·칼럼 본문) 확인.
- 2026-12-19: `seo-body.test.ts` 20 · `seoMarkers.test.ts` +1. 운영 모드로 띄워 사이트맵 주소 전부(약관 둘 빼고)에 본문이 있는지, `scratchpad/seo/first-html.mjs` 로 크롬·사파리 엔진에서 앱이 뜨기 전 높이 0 확인.
- 2026-12-27: `content-date.test.ts` 15(고치면·같은 값이면·조회로는 · 소스 가드) · `search-notify.test.ts` 16(어디서·무엇을 보내나 · 실패해도 · 404 · RSS) · 프론트 `searchLinks.test.ts` 3.
- 로컬 프로덕션 모드 실기동 확인: 공모/갤러리별 meta 주입, PENDING·탈퇴·비정수 id·없는 id 전부 원본 폴백(공모·글은 2026-12-27 부터 404), 킬스위치 동작, 805회 연속 요청 시 **429 없이 전부 200**(한도 초과분은 기본 meta).
- XSS 실물 검증: 제목 `"><script>...`, 소개 `<img src=x onerror=...>`인 공모를 실제로 만들어 응답을 **jsdom으로 파싱** → script 태그는 앱 번들 1개뿐, img 0개, `on*` 이벤트 핸들러 0개, 페이로드는 전부 텍스트로 파싱됨.

## 배포 구조 (Render.com)

```
[브라우저] → [Render Web Service (Express)]
                 ├── /api/* → API 라우트 (Express)
                 ├── /uploads/* → 로컬 정적 파일 (fallback)
                 ├── 정적 파일 → frontend/dist/ (express.static)
                 └── 나머지 → index.html (SPA fallback)

[이미지 업로드] → Multer memoryStorage → Cloudinary SDK → https://res.cloudinary.com/...
[DB] → Render PostgreSQL (무료 1GB, 90일)
```

- **브랜치**: `deploy/render` (main 기반, 배포 전용 변경만)
- **빌드**: `frontend build` → `backend build` → `prisma migrate deploy` → `seed` → `npm start`
- **환경 전환**: Cloudinary 환경변수 유무로 업로드 방식 자동 전환 (있으면 Cloudinary, 없으면 디스크)
- **Express v5**: SPA wildcard `/{*path}` 문법 필수 (`*` 단독 사용 불가)

## 작가 포트폴리오 포맷 (2026-08-10)

실제 작가 5명의 포트폴리오 PDF를 기준으로 삼아, 우리 포트폴리오가 무엇이 부족했는지 정리하고 포맷 4종을 만들었다.

### 무엇이 문제였나 (레퍼런스 대비)

| 레퍼런스 5종의 공통 문법 | 기존 ArtLink |
|---|---|
| 작품마다 **[제목 / 재료 / 크기 / 제작연도]** 캡션 (5/5) | `PortfolioImage = {url, order}` — 정보가 아예 없음 |
| 작품을 **자르지 않음**. 중립 배경에 원본 비율 (5/5) | `aspect-square object-cover` — 회화를 정사각으로 크롭 |
| **시리즈 단위** 구성 + 시리즈별 설명 (4/5) | 30장 평면 나열 |
| **작가노트(ARTIST STATEMENT)** 전용 페이지 (5/5) | 약력만 있음 (정작 제출 플로우엔 작가노트가 있었다) |
| **표지 + 연락처 페이지**로 시작·마무리 (5/5) | 없음 |
| 학력·수상까지 담은 CV (5/5) | 경력 = 아트페어/개인전/단체전 3종 |

### 데이터 (migration `20260810135150_add_portfolio_artwork_meta`)

- `PortfolioImage` + `title` `medium` `sizeText` `year` `series` `description` `status`(AVAILABLE/SOLD/NFS)
- `Portfolio` + `statement`(작가노트) `tagline`(한 줄 소개) `themeId`(고른 포맷) `seriesInfo`(JSON `[{name,note}]`)
- `career` JSON에 `education` `award` 선택 항목 추가 — **기존 JSON엔 없으므로 항상 `normalizeCareer()`로 통과**시킬 것

### 포맷 4종 (`frontend/src/lib/portfolioFormats.ts`)

| id | 이름 | 판형 | 작품/쪽 | 성격 |
|---|---|---|---|---|
| `gallery` | 포맷 A | 16:9 (1600×900 → 297×167mm) | 2 | 아이보리 + 명조, 무장식 |
| `studio` | 포맷 B | A4 가로 (1414×1000) | 3 | 차콜/오렌지, 큰 시리즈 제목 + 그리드 + 하단 러닝 푸터 |
| `story` | 포맷 C | A4 가로 | 1 | 좌 작품 / 우 이야기, 매 장 하단 연락처 |
| `archive` | 포맷 D | A4 세로 (1000×1414) | 2 | 인쇄·공모 첨부용 정통 문서 |

페이지 순서(공통): 표지 → 작가노트 → [시리즈 소개 → 작품…]× → CV → 연락처

### 엔진이 `operationPdf.htmlToPdfBlob`과 다른 점

`htmlToPdfBlob`은 **긴 세로 문서 한 장**을 렌더해 잘라내므로 페이지마다 다른 레이아웃을 줄 수 없다.
포맷 엔진은 반대로 **페이지 하나 = 판형 크기 HTML 하나**를 렌더해 1:1로 넣는다(`renderPagesToPdf`).
덕분에 표지·시리즈 표지·작품 페이지가 각기 다른 구성을 갖고, **미리보기 화면이 같은 HTML을 축소해 보여주므로
미리보기와 PDF가 구조적으로 어긋날 수 없다**(`PortfolioFormatPicker`).

배율은 판형 폭 기준 240dpi를 목표로 자동 계산한다(`scale = min(2.4, mm/25.4*240 / px)`).
실측: 작품 9점 + 전시전경 2장 기준 13~18쪽, 5~8MB, 7~10초.

### 페이지 레이아웃에서 주의할 점

- **`PAD` 상수에서만 여백을 읽을 것.** 페이지별로 손으로 숫자를 적었더니 아카이브에서 머리말과 작품이 겹치고,
  스토리 전시전경이 하단 연락처 줄을 뚫고 나갔다. `availH()` / `captionH()`로 이미지 높이를 계산한다.
- **대각선은 `transform` 대신 `linear-gradient`로.** html2canvas가 transform을 항상 정확히 재현하지는 않는다.
  기울어진 배너는 `linear-gradient(100deg, transparent 0 3%, accent 3% 97%, transparent 97%)` 형태.
- **글꼴 대기 필수** — `await document.fonts.ready` 없이 렌더하면 표지 큰 글씨가 폴백 글꼴로 찍힌다.
  명조(Nanum Myeongjo)는 `frontend/index.html`에서 로드한다.
- **작품 이미지는 반드시 prefetch 후 렌더** — 안 하면 페이지 수만큼 프록시 요청이 붙는다(`operationPdf` 주석 참고).
- **작품은 절대 자르거나 늘리지 않는다.** 회화에서 비율은 작품 그 자체다. `img()` 헬퍼가 `object-fit:contain`을
  강제로 덧붙이므로 호출부가 `cover`를 적어도 무시된다. 크기는 `max-width`/`max-height`로만 준다.
  표지를 꾸미려고 `cover`로 깔았다가 그림이 잘린 적이 있어(포맷 A·C 표지) 회귀 방지 테스트를 뒀다
  (`portfolioFormats.test.ts` — 전 포맷 전 페이지 HTML에 cover/fill 및 img의 width/height가 없어야 통과).
- **높이 추정은 실측과 맞춘다 — 넘치면 조용히 잘린다** (2026-08-16 전수조사).
  페이지가 고정 크기 + `overflow:hidden` 이라 추정이 실제보다 작으면 **에러 없이 내용이 사라진다**.
  실서버 복제본의 전 작가 × 4포맷을 브라우저에 그려 재보니 17장이 넘쳤고, 원인이 넷이었다.
  - **약력 높이가 줄바꿈을 안 셌다** — 화면엔 `\n`이 `<br/>`로 나가는데 글자 수만 폭으로 나눠 줄 수를 잡아
    90~136px 모자랐다(4개 포맷 전부). 글 페이지가 쓰는 `estimateParaH` 와 같은 규칙으로 통일.
  - **긴 약력을 나눌 데가 없었다** — 약력만 600px 넘는 작가가 있다. 첫 장에 경력 칸이 200px도 안 남으면
    약력을 `prosePages` 로 빼고 경력은 다음 장부터 시작한다.
  - **경력이 0건이면 CV 페이지가 아예 안 생겨 약력이 통째로 사라졌다** — `sections` 가 비어도 약력이 있으면 한 장을 만든다.
  - **`captionH` 가 상수(104)였다** — 캡션 줄 수는 작품마다 다르다(실측 0줄 45 / 1줄 70 / 2줄 94 / 3줄 119).
    포맷 D는 한 장에 2점을 세로로 쌓아 오차가 두 배가 됐다. 지금은 `captionH(theme, items)` 로 그 장의 작품에서 계산.
  - `splitParagraphs` 의 조각내기도 줄바꿈을 세도록 고쳤다(`takeLines`). 빈 줄 없이 줄바꿈만 22번 쓴 약력에서
    조각의 실제 줄 수가 예산을 넘겼다. 추정치엔 `SAFETY`(24px) 쿠션을 둔다.
  - 회귀: `portfolioFormats.test.ts`(순수 함수·문자열) + **`scratchpad/pf/`(브라우저 실측 하니스, 2026-08-31 재구축)**.
    ⚠️ vitest 는 jsdom 이라 레이아웃을 못 잰다 — 넘침·작품 크기·렌더 색 대비·PDF 저장 성패는 하니스 몫이다.

#### 2026-08-31 실측 감사에서 고친 것 (`scratchpad/pf/` README 에 수치)

| | 전 | 후 |
|---|---|---|
| PDF 가 나오는 표지×작품 조합 | **16/126 (13%)** | 126/126 |
| 작품설명 2줄 예약 초과 | 216건 (최대 60px / 예약 42px) | 0건 |
| 대비 미달 조합 | 216/216 (최저 2.76:1) | 0/216 |
| 구분선 대비(어두운 배경) | 1.03:1 | 1.51:1 |
| 작품 지면점유 `grid`@와이드 | 4.2% | 10.3% |
| 작품 지면점유 `hero`@와이드 | 17.6% | 24.5% |
| 넘침 | 0 | 0 (유지) |

**실데이터로 본 것** (`artlink_prod` 복제본, 작품 372점) — 지금까지 수치로만 판정하고 렌더를 본 적이 없었다.

- **작품 372점 중 361점(97%)이 제목·재료·크기·연도가 전부 비어 있다.** `artworkTitle()` 이 '무제' 를
  돌려주므로 26점짜리 포트폴리오가 **26쪽 내내 '무제'** 한 단어만 달고 나왔다. 공개 홈페이지는 이미
  `hasTitle()` 로 걸러 왔는데 PDF 만 안 걸렀다 → `captionParts()` 로 통일, 캡션이 비면 자리도 예약하지 않는다.
- **`hero` 의 이미지 상자가 `height` 고정이라** 정사각 작품이 상자 안에서 뜨고 캡션이 145~185px 떨어졌다
  → `max-height` 로 바꿔 작품+캡션이 한 덩어리로 앉는다.
- **표지 `bandTop`(기본값) 하단 28.7% 가 비어 있었다** — 사진 높이를 `h*0.5` 로 못박고 글을 그 아래 붙였는데,
  그 자리를 메울 한 줄 소개를 채운 작가가 **81명 중 0명**이라 전원이 그 표지를 받았다 → 위아래를 잡은
  flex 기둥으로 바꿔 사진이 남는 높이를 가져간다(7.1/8.5 대칭). ⚠️ 21종 전수 측정에서 비대칭인 건 이것 하나 —
  `serifCenter`·`nameplate`·`accentField` 는 위아래가 같이 비는 **가운데 정렬**이라 의도된 구성이다.
- **`label`(뮤지엄 라벨)은 적을 게 없으면 `hero` 로 전환** — 캡션 칸이 지면 44% 인데 97% 는 넣을 게 없었다.
- 결과(실데이터 4명, A4 세로 `hero`): 골든 42.2% 대비 **93~117%**. 실데이터 4명 PDF 생성 전부 성공.

- **`color-mix()` 가 PDF 를 죽이고 있었다** — 크롬 계산값 `color(srgb …)` 를 html2canvas 1.4.1 이
  파싱하다 던진다. `softPanel()` 하나 때문에 표지 13/21 · 작품 4/6 이 걸려 **기본값 포함 87% 조합에서
  PDF 가 안 나왔다**. PPTX 는 `hexOf()` 가 null 을 돌려 배경 도형이 조용히 빠졌다. → `mixHex()` 로 hex 고정.
- **여백이 판형에 안 따라갔다** — A4 세로 기준 픽셀 상수를 전 판형에 써서 와이드에서 상하 여백이 24.9%.
  `PAD_RATIO` + `runTop()` 으로 비례화(그 판형에서는 기존 값 그대로 재현).
- **파생 색을 아무도 안 쟀다** — `sub`(캡션·설명·CV 라벨·연락처)가 최선 조합에서도 3.90:1.
  `towardBg()` 가 대비를 만족하는 가장 물린 값을 찾는다. 강조색 추천 기준 3.0 → 4.5.
- **죽은 코드 82줄** — `paragraphs`/`studioSeriesHead`/`fullDescWork` 는 호출부가 0이었고,
  `captionHtml` 의 `worksPerPage === 3` 분기는 `WORKS_PER_PAGE` 가 1·2·4·6 만 내므로 도달 불가였다.
- **전시 전경(설치 사진) 기능은 두지 않는다.** 2026-08-11 철회 — 작품/전시전경 분류 입력이 작가에게 부담이었고
  포트폴리오 본문과 겹쳤다. `PortfolioImage.category`는 migration `20260811001500_remove_portfolio_image_category`로 제거.
- **시리즈 제목은 페이지 '내용'이 그린다(머리말 장식이 아니다).** 스튜디오에서 시리즈명을 상단 배너 장식에
  넣어뒀더니, 시리즈를 쓰지 않는 작가에게 **내용 없는 빈 띠**만 남았다. 지금은 `worksHtml`이 직접 그리고
  시리즈가 없으면 아예 그리지 않는다. 같은 시리즈가 여러 장 이어지면 첫 장만 큰 제목, 이후는 축약형.

## 포트폴리오 아트디렉션 층 (2026-09-04)

> ⚠️ 자동 편집의 배치 규칙은 2026-11-30 에 **디자인별 레시피**(`lib/portfolioRecipes.ts`)로 바뀌었다 — 맨 아래 「포트폴리오 제작 리뷰 후속」. 비율 측정·균형 분할·열 폭 규칙은 그대로다.

포맷 엔진 위에 **"어떻게 편집할 것인가"를 정하는 층**을 얹었다. 템플릿을 버리지 않고,
템플릿을 *디자인 언어*로 쓰는 편집기를 그 위에 둔 것이다.

### 무엇이 문제였나 (렌더 실측으로 확인)

엔진은 잘 만들어져 있었지만 **편집을 하지 않았다.** 페이지 구성의 전부가 이 한 줄이었다.

```ts
chunk(g.images, theme.worksPerPage)   // 작품 수 ÷ 상수
```

그래서 셋이 따라왔다(마은영 작가 27점 실측).

| 증상 | 실측 |
|---|---|
| **꼬리 페이지가 텅 빈다** — 시리즈마다 따로 잘라 7점@6 = 6+1, 남은 1점이 6칸 격자의 한 칸 크기로 혼자 한 장 | 17장 중 3장이 지면점유 5% |
| **같은 구성이 끝없이 반복** — 27점을 hero 로 뽑으면 똑같이 생긴 27장 | 같은 구성 20~27장 연속 |
| **시리즈 소개가 한 문장에 한 쪽** | 5개 시리즈 = 거의 빈 장 5장 |

더 깊은 원인은 **엔진이 작품의 모양을 몰랐다**는 것이다. `PortfolioImage` 에 폭·높이가 없어
배치 근거가 "작품이 몇 점인가" 하나뿐이었다. 그래서 칸은 늘 같은 크기였고 작품은 그 안에서
contain 되어 **빈 자리가 남았다**(칸 채움률 실측 67~85%). 회색 패널이 그 빈 자리를 그려
"비어 있다"가 눈에 보였다 — 그게 "템플릿을 채웠다"는 인상의 정체였다.

### 새 층 (셋 다 순수 함수 · 결정적)

| 파일 | 역할 |
|---|---|
| `lib/artworkAnalysis.ts` | 작품 비율·방향·면적 측정, 포트폴리오 성격 집계(`PortfolioCharacter`) |
| `lib/portfolioDirection.ts` | 디자인 방향 6종 + **실제 속성 기반 추천 3종**(이유 포함) |
| `lib/portfolioFormats.ts` 안 `planWorkPages`/`solveGrid` | 페이지 전략 · 격자 기하 풀이 |

```
작품/글  →  분석(비율·캡션·설명)  →  성격  →  추천 방향
                                              ↓
                          페이지 전략(balancedSplit + autoCadence)
                                              ↓
                          격자 기하 풀이(solveGrid: 배열 후보 평가)
                                              ↓
                          렌더 → 채점(scratchpad/pf/score.mjs) → 개선
```

**비율은 어디서 오나**: 사진 실측(`naturalWidth/Height`) → `sizeText` → 1.0.
⚠️ **사진이 실치수보다 우선**이다 — 지면에 놓이는 건 사진이라, 실치수를 먼저 믿으면 사진이
그 상자 안에서 다시 레터박스돼 회색 여백이 생긴다(테두리째 찍은 사진이 흔하다).
실치수는 크기 **위계**(`areaCm2`)에만 쓴다.
⚠️ 측정은 화면(`PortfolioFormatPicker`)이 하고 결과만 `PortfolioBookData.aspects` 로 넘긴다 —
`buildPortfolioPages` 는 **순수 동기 함수여야** 미리보기와 PDF 가 어긋나지 않는다. 비율을 몰라도
문서는 그대로 나온다(전부 정사각으로 봄 = 옛 동작).

### 핵심 변경 넷

**① 균형 분할 (`balancedSplit`)** — 고아 페이지를 만들지 않는다. 7점@6 → **4+3**(6+1 아님).
남는 게 정원의 60% 이상이면 꽉 찬 페이지를 지킨다(11@6 → 6+5). 합계는 언제나 보존.

**② 정렬 격자(justified row)** — 한 행의 작품이 **같은 높이**를 갖고 폭은 각자 비율만큼 가져간다.
칸의 빈 자리가 사라지고(채움 **99.9%**), 가로 작품은 넓게 세로 작품은 좁게 놓여 **크기 차이가
내용에서 나온다**. 아래 선이 저절로 맞는다(도록이 실제로 쓰는 방식).
⚠️ 기준 높이는 **가득 찬 행**(정원 × 전체 중앙비율)에서 뽑는다. 행마다 제 비율로 높이를 정하면
마지막 한 점이 혼자 커진다. 행이 기준보다 넓을 때만 그 행을 줄인다 — 절대 키우지 않는다.

**③ 배열 후보 평가 (`solveGrid`)** — 열×행을 판형만 보고 정하지 않고 **재서** 고른다.
같은 '2점씩'이 판형만 바꿔도 두 배 넘게 차이 난다(실측: A4세로 21% ↔ A4가로 45%).
행이 늘면 캡션 자리를 **행 수만큼** 물어야 하는데 그 비용을 아무도 안 재고 있었다.
⚠️ 면적만 보면 안 된다 — 2열×1행이 3% 넓다고 뽑혔는데 결과는 **아래 절반이 통째로 비는** 페이지였다.
점수 = 면적 × (채운 높이 비율). ⚠️ 배열은 **정원 기준으로 한 번만** 푼다(장마다 풀면 쪽마다 작품 크기가 달라진다).

**④ 자동 편집 (`design.auto`)** — 페이지마다 구성이 달라진다. 시리즈 첫 장은 여는 장,
이후 `feature`(1점 크게 + 2점 작게)와 그 지면에서 가장 좋은 격자를 교대한다.
⚠️ 밀도는 **전체 작품 수**로 정한다 — 시리즈만 보면 27점을 5시리즈로 나눈 작가가
"시리즈마다 6점이니 넉넉하게"가 되어 결국 27장이 전부 같은 구성이 된다(실측 20장 연속).
⚠️ 격자 밀도를 여러 개 섞지 말 것(2점→4점→6점 교대는 리듬이 아니라 **일관성 없음**으로 읽힌다).
⚠️ 무작위 금지 — 패턴은 고정이고 순서대로 돈다. 같은 입력이면 같은 결과다.

**시리즈 여는 장** — [소개만 있는 장] + [작품 첫 장]을 **한 장으로** 합쳤다(제목 + 대표 도판 =
잡지·도록의 장 여는 페이지). 소개가 길어 그림 자리가 안 남으면 `null` 을 돌려 예전 글 페이지로 보낸다.
자동 편집에서만 — 수동은 사용자가 고른 구성이 곧 의도라 첫 작품을 다른 배치로 바꾸지 않는다.

**촘촘한 격자의 캡션** — 4점 이상은 보조 정보를 **한 줄**로 접는다(`CaptionDetail: full|compact|minimal`).
세 줄 캡션은 22px×3 + 여백 = 90px 인데 2행 격자면 그게 두 번 들어가 **A4 가로 본문의 32%** 를 먹는다.
6점 목록은 제목도 한 줄로 자른다(목록에 붙는 건 캡션이 아니라 라벨이다).

### 하위호환

`normalizePdfDesign` 이 **저장된 설정이 있으면 `auto:false`** 로 눕힌다 — 이미 배치를 고른
사람에게 갑자기 다른 배치가 나오면 "내가 만든 게 사라졌다"가 된다. 새 사용자만 `auto:true`.
작품 7종·색·글꼴·판형·PDF/PPTX 내보내기는 하나도 없애지 않았다(§38).

⚠️ **표지는 사용자 요청으로 21 → 15종**(2026-09-04): 큰 이름(좌측)·이름 아래쪽·큰 이름+사진·
3점 가로·이름+작품 띠·구석 여백 삭제. 한 줄 소개도 표지에서 뺐다 — 실서버 작가 81명 중 채운 사람이
**0명**이라 자리만 차지하고 구성을 흔들었다(`Portfolio.tagline` 자체는 공개 홈페이지가 쓰므로 유지).
저장된 값은 `RETIRED` 표가 **같은 그룹에서 가장 가까운 표지**로 옮긴다 — 기본값(`bandTop`)으로
떨어뜨리면 타이포 표지를 고른 사람이 갑자기 사진 표지를 받는다.

⚠️ **세로 기준선(칼럼) 정렬** — 정렬 격자 첫 판은 한 행의 작품을 폭만큼만 붙여 놓고 행 전체를
가운데 정렬했다. 행마다 비율 합이 달라 이음매와 좌우 끝이 장마다 다른 x 에 와서 **삐뚤빼뚤해 보였다**.
지금은 행을 **같은 폭의 칸**으로 나누고 작품을 칸 안에서 가운데 둔다. 칸 폭은 `cols` 가 아니라
**그 행의 점수**로 나눈다 — 남은 칸을 비워 두면 파노라마가 칸 하나에 갇혀 반쪽이 된다(396 ↔ 836).

### 제작 화면 — 추천 우선 (`PortfolioFormatPicker`)
> ⚠️ 이 화면은 2026-10-03 에 통째로 바뀌었다 — 맨 아래 「포트폴리오 만들기(PDF) 화면 개편」. 아래는 당시의 기록이다.

```
1단계  추천 3종     (표지 + 작품면을 실제로 그려 보여준다. 왜 추천인지 한 줄)
2단계  디자인 방향   ('다른 방향 보기' → 6종)
3단계  작품 배치     (자동 / 직접 7종)
4단계  표지 · 색·글꼴·판형 · 세부   (접힌 섹션)
```

⚠️ 방향의 색 조합은 전부 **WCAG 실측으로 걸렀다**(글자·강조 모두 배경 대비 ≥4.5:1).
아이보리+골드는 4.22 라 탈락하고 플럼(7.3)으로 바꿨다. **어두운 배경에서 통과하는 유채색
강조는 오렌지 하나뿐**이다. 새 방향을 추가하면 `portfolioArtDirection.test.ts` 가 막는다.
⚠️ 자동 편집이면 '작품 배치' 섹션은 접어 둔다 — 시스템이 정하는 값을 펼쳐 두면 고르라고 재촉하는 셈이다.
`PortfolioPage.kind`/`works`/`composition` 을 엔진이 붙여 주므로 화면이 HTML 을 다시 파싱하지 않고
전체 구성("작품 27점 실림 · 글 3쪽 · CV 1쪽")을 말할 수 있다.

### 시각 품질 채점 (`scratchpad/pf/score.mjs`)

렌더한 페이지를 재서 100점을 낸다 — 구성 20 · 위계 15 · 타이포 15 · 여백 10 · 이미지 15 ·
일관성 10 · 편집 10 · 표지 5. 잘림은 하드 감점. 검증 세트는 합성 작가 4명(중앙값 8점 /
30점 / 최악 콘텐츠 / 갓 가입 1점) × 설계 10조합 = 40조합.

⚠️ **임계값은 레퍼런스에서 나온다** — 작품 지면점유는 실제 작가 포트폴리오 5종 실측
(`golden2.py`: 쪽당 1점 42.2% / 2점 48.7% / 3점 49.9% / 4점 56.1%). 통과시키려고 느슨하게 고치지 말 것.
⚠️ 6점/쪽 골든은 n=5 에 116.5%(양면 스프레드가 한 장으로 잡힌 값)라 **못 믿는다** — 4점 값을 쓴다.

**채점기를 만들면서 잡은 지표 버그 넷** — 지표가 멀쩡한 디자인을 실패로 찍으면 없느니만 못하다.

| 잘못 잰 것 | 왜 틀렸나 |
|---|---|
| 여백 비대칭을 **전 페이지**에서 | 러닝 머리말·꼬리말은 페이지 가구다. 그걸 내용으로 세면 세로 중앙 정렬 페이지가 전부 "위 0 / 아래 38%" 로 나온다(연락처 장이 늘 최악으로 잡혔다). → 작품 장만, 본문 상자 기준 |
| 위계를 **크기 편차**로만 | 1~6점 포트폴리오는 한 장에 한 점이 정답이라 크기가 비슷한 게 당연하다. 감점하면 "작품을 더 그려라"는 채점이 된다 |
| '빈 장'을 **여백 합계**로 | 연락처·짧은 CV 는 원래 차분한 장이다. → 내용 높이가 본문 상자의 20% 미만 |
| 칸 높이 편차 | 한 행에 파노라마가 들면 그 행만 낮아지는 건 **의도**(justified row)다. 세 번 다르게 재도 사고와 못 가려서 폐기하고 **단위 테스트**로 옮겼다 |

**채점기가 잡은 실제 결함**: 새 `feature` 배치가 보조 칸의 **캡션 줄바꿈을 안 세** 최악 콘텐츠에서
17px 이 조용히 잘렸다(`titleLines` 는 "제목 줄을 그리는가"이지 "몇 줄이 되는가"가 아니다).

### 실데이터 조합 렌더 (2026-09-13)

합성 데이터로는 안 보이던 결함이 있었다. 실서버 **공개** 라우트(`/api/portfolio/:id`, 로그인 불필요)에서
실제 작가 6명을 받아 **조합 20개를 진짜 PDF 로** 뽑아 보고서야 드러났다.

| 하니스 | 하는 일 |
|---|---|
| `scratchpad/pf/combos.mjs` | 실데이터 × 20조합 → PDF + 미리보기 PNG + 목록 HTML |
| `scratchpad/pf/fill.mjs` | **빠진 작품정보만** 대역으로 채운다(있으면 덮지 않음, 치수는 사진 비율에서) |
| `scratchpad/pf/review.mjs` | 장마다 판·내용높이·지면점유·최장줄을 잰다 |
| `scratchpad/pf/coverage.mjs` | 고정 배치 7 × 판형 3 × 작가 3 의 작품 지면점유 — `coverage-baseline.json` 회귀 |

⚠️ 결과물은 **실제 가입자의 작품**이다. `scratchpad/pf/combos/`·`cache/` 는 gitignore —
커밋·배포·외부 공유 금지(`frontend/public/` 에 넣지 말라는 것과 같은 이유).

**왜 실데이터여야 했나** — 실서버 작가 31명 중 작품정보를 채운 사람은 **3명**이다. 합성 데이터는
캡션이 늘 있으므로, 캡션이 없을 때 지면이 어떻게 무너지는지가 한 번도 안 보였다.
반대로 `fill.mjs` 로 채워 넣어야 **캡션이 있을 때의 지면 압박**(4점 격자가 지면 높이의 47% 를
캡션 예약에 쓰는 것)이 보인다. 둘 다 필요하다.

**고친 것 여섯** (자세한 이유는 CLAUDE.md 45b):
① 연락처 장의 `MADE WITH ARTLINK` 삭제 — 작가의 제출 문서다 ② 작품 그림 뒤 연회색 판 제거
③ 격자 열 폭을 **페이지 단위 최대 비율**로(균등 분할 폐기) + 4점 이상 격자는 설명 미포함
④ 세로 지면의 뮤지엄 라벨은 **작품 아래**로, 가로 지면 hero 는 캡션을 **옆으로**
⑤ 이어지는 장 균등 분배(`evenPages` — 같은 쪽수를 유지하는 최소 용량을 이분탐색)
⑥ 산문 줄바꿈 정리(`proseText` — 목록이면 줄을 지키고 산문이면 잇는다) · 쪽번호(`<!--FOLIO-->` 자리표)

### 결과 (마은영 27점 · 실데이터)

| | 전 | 후 |
|---|---|---|
| 쪽수 (기본값) | 37쪽(같은 구성 27장 연속) | **18쪽** |
| 칸 채움률 | 67~85% | **99.9%** |
| 작품 크기 편차(위계) | 0.14 | **0.74** |
| 같은 구성 최대 연속 | 27장 | **2장** |
| 거의 빈 장 | 5장 | **0장** |
| 작품 지면점유(쪽 평균) | 15.5~36.8% | **39.3%** |
| 넘침(조용한 잘림) | 0 | 0 (유지) |
| 채점 | — | **94.1 / 100** |

합성 검증 세트 40조합 평균 **91.6점**, 잘림 0. 가장 낮은 조합은 사용자가 직접 고른
`label`(30장 연속) 81점 — 반복은 그 사람의 선택이라 감점은 하되 바꾸지 않는다(§32).

### 공용 순수 함수 (`frontend/src/lib/artwork.ts`)

캡션 조립(`captionInline`/`captionLines` — **있는 항목만** 이어붙임), 시리즈 그룹핑(`groupBySeries` — 미지정 묶음은 맨 뒤),
크기 합성(`composeSize`/`splitSize` — 운영페이지 출품리스트와 공용), 경력 정규화(`normalizeCareer`).
`normalizeCareer`는 MyPage/PortfolioPage/ExhibitionDetailPage/ApplicationContent 4곳에 복붙돼 있던 것을 여기로 합쳤다.

## 아트링크(Admin) 주최 공모 · 운영 갤러리 위임 (2026-08-14)

Admin 계정이 직접 공모를 **주최**하고, 지정한 **여러 갤러리**에게 실제 운영을 맡기는 기능.

### 데이터 모델

| | 설명 |
|---|---|
| `Exhibition.hostType` | `'GALLERY'`(기본, 기존 전부) \| `'ADMIN'`(아트링크 주최) |
| `ExhibitionManager` | `(exhibitionId, galleryId)` 유니크. **아트링크 주최 공모에서만** 의미가 있다 |

마이그레이션: `20260814120000_add_admin_hosted_exhibition`

### `galleryId`는 왜 그대로 두었나

목록 카드의 갤러리명, 지원 통계(`galleryApplicationStats`), 정산, SEO, 찜, 메시지 그룹핑 등
**기존 코드 79곳**이 "공모에는 갤러리 1곳이 붙어 있다"를 전제로 한다. nullable로 바꾸면 프론트까지 전부 손봐야 한다.
그래서 아트링크 주최 공모도 **주관 갤러리 1곳을 반드시 지정**하고(선택 목록의 첫 번째),
그 갤러리는 운영 갤러리 목록에도 함께 들어간다. 화면에서는 `hostType`을 보고 "아트링크 주최" 배지를 붙인다.

### 권한 판정 — `backend/src/lib/exhibitionAccess.ts` 한 곳

```
canOperateExhibition(ex, userId)   주관 갤러리 오너 || (hostType==='ADMIN' && 위임 갤러리 오너)
operableExhibitionWhere(ownerId)   목록 조회용 where 절
assertCanManageExhibition(id, u)   단건 조회 + 403 (Admin 은 항상 통과)
operatorUserIds(ex)                알림 발송 대상 전부
```

⚠️ **위임은 `hostType === 'ADMIN'` 일 때만 인정한다.** 갤러리가 등록한 공모에 `ExhibitionManager` 행이
어떤 경로로든 섞여 들어가도 권한을 주지 않는다 — 뚫리면 **남의 공모 지원자 개인정보가 통째로** 열린다.
데이터(행을 만들지 않음)와 코드(hostType 먼저 확인) 양쪽에서 막고, 회귀 테스트로 고정했다.

적용 지점: `exhibition.ts`(내 공모/운영 대시보드/지원자 조회·상태변경/초대/소개·추가질문 수정/홍보사진/사진관리),
`operation.ts`(`getAccess` — 공지·제출자료·캡션·확정·정산 전부가 여기를 지난다), `message.ts`(지원자 쪽지).

### 갤러리 주최와 다른 점

| | 갤러리 주최 | 아트링크 주최 |
|---|---|---|
| 등록 | `POST /exhibitions` (GALLERY) | `POST /exhibitions/hosted` (ADMIN) |
| 승인 | `PENDING` → Admin 승인 필요 | **`APPROVED` 즉시 게시** (주최자가 관리자) |
| 운영 | 오너 1명 | 지정된 갤러리 전부 |
| 삭제 | 오너 또는 Admin | **Admin만** (갤러리는 운영만 위임받았다) |

추가 API: `GET /exhibitions/hosted`(목록), `PATCH /exhibitions/:id/managers`(운영 갤러리 전체 교체 — 첫 번째가 새 주관).

### Admin 도 지원자 관리를 한다 (2026-08-14)

`authorize('GALLERY')` 가 ADMIN 을 걸러내는 바람에 관리자가 **지원자 수락/거절을 못 했다**.
운영 페이지·승인·삭제는 이미 다 열려 있었는데 이 한 줄 때문에 막혀 있던 것. 다음 라우트를
`authorize('GALLERY', 'ADMIN')` + `assertCanManageExhibition` 로 바꿨다.

| 라우트 | 하는 일 |
|---|---|
| `GET/PATCH /exhibitions/:id/applications[/:appId]` | 지원자 조회 · 수락/거절 |
| `POST /exhibitions/:id/invite`, `GET .../invites` | 작가 초대 |
| `PATCH /exhibitions/:id/description`, `.../custom-fields` | 소개 · 추가 질문 |
| `POST/DELETE /exhibitions/:id/promo-photos[...]` | 홍보 사진 |

화면 진입점은 마이페이지(Admin) > 주최 공모 카드의 **[지원자 관리]** — 갤러리와 같은
인라인 `ApplicantManager` 를 그대로 쓴다(역할 분기 없음).

⚠️ 순수 함수 `canOperateExhibition` 에는 Admin 을 넣지 않았다. `operation.ts` 는 `isOwner` 와 `isAdmin` 을
나눠 쓴다(정산 완료 후 수정은 Admin만 허용하는 식) — 섞으면 그 구분이 무너진다.

### 화면

- Admin 마이페이지 **'주최 공모'** 탭 — `frontend/src/components/admin/HostedExhibitionsSection.tsx`
  (MyPage.tsx가 이미 4400줄이라 별도 파일로 분리)
- 표시 `components/shared/HostBadge.tsx` — 모집공고 목록·상세, 갤러리 내 공모(운영/클래식 뷰), 갤러리 상세.
  글자("아트링크 주최") 대신 **로고 워드마크**만 찍는다(`ArtLinkWordmark` — Navbar 와 동일한 `Art`+빨간 `Link`).
  칩(테두리·바탕)도 "주최" 글자도 붙이지 않는다 — 로고 자체로 읽힌다는 판단.
  크기는 자리마다 다르므로 호출부에서 `className` 으로 준다(목록 카드는 갤러리명과 같은 `text-base`).
  ⚠️ `<span>` 이라 `mb-*` 만 주면 안 먹는다 — 상세 페이지처럼 아래를 띄워야 하면 `block` 을 함께
- **모집공고 목록 카드는 갤러리명 자리를 배지로 대체한다.** 거기 나오는 갤러리는 '주관' 1곳일 뿐이라
  이름을 그대로 두면 그 갤러리가 주최한 것으로 읽힌다. 참여 갤러리 전체는 상세에서 밝힌다
- **갤러리 상세 페이지**는 자기 공모(relation) + 위임받은 아트링크 주최 공모를 합쳐 마감일 순으로 보여준다
  (`routes/gallery.ts`). 실제로 그 갤러리가 운영하는 공고이므로 갤러리 페이지에 없으면 관람객이 찾지 못한다.
  주관 갤러리는 relation 에 이미 들어 있으므로 `galleryId: { not: id }` 로 **중복을 뺀다**
- 판정 규칙은 `frontend/src/lib/exhibitionHost.ts` (`isAdminHosted`/`canOperate`/`canManage`/`canDelete`) — 순수 함수 + 테스트
- ⚠️ **편집 버튼은 `canOperate` 가 아니라 `canManage` 로 판단할 것.** `canOperate` 는 운영 위임을
  판정하는 함수라 갤러리 계정만 인정한다 — 그걸로 버튼을 그리면 **Admin 이 자기가 주최한 공고의
  소개·포스터를 못 고친다**(서버는 허용하는데 버튼만 없는 상태였다). 백엔드 `assertCanManageExhibition` 과 짝
- **공고 상세는 "참여 갤러리 : A, B"** 로만 쓴다. 아트링크가 주최고 갤러리들은 같이 참여하는 것이라
  누가 주관인지 화면에 드러내지 않는다. 갤러리 별점·리뷰 줄도 붙이지 않는다 — 이 공모의 평가가 아니다
- 상세 API가 `canOperate`를 계산해 내려준다 — 프론트에서 오너 비교를 다시 구현하지 않는다
- 갤러리 화면에서 아트링크 주최 공모의 **삭제 버튼은 숨긴다** (서버도 403)

## 목록 썸네일 (2026-08-12)

목록 화면이 **원본을 그대로** 받아 작은 자리에 그리고 있었다. 실측:

| | 값 |
|---|---|
| 갤러리 운영 페이지 1회 열람 | 이미지 149건 · 평균 674KB · **약 96MB** |
| 표시 크기 대비 원본 | 16~28배 (원본 2000px급 → 표시 28×28px) |
| 240px 썸네일 적용 시 | 평균 8KB · 같은 페이지 **1.3MB** |

- 업로드 시 `t240/` 아래에 240px JPEG를 함께 올린다(`backend/src/lib/thumb.ts`).
  **실패해도 업로드는 성공**으로 둔다 — 사진이 올라가는 게 우선이고, 화면은 폴백이 있다.
- 화면은 `components/shared/Thumb.tsx`. 썸네일이 404면 원본으로 되돌린다.
- **기존 이미지(약 785장)는 백필하지 않았다.** 업로드 파일명이 `<Date.now()>-난수` 라서
  `THUMB_SINCE` 이전 파일은 **아예 썸네일을 요청하지 않는다** — 헛된 404가 0건. 백필하면 이 값을 0으로.
- **확대·라이트박스·PDF는 원본**을 쓴다. 240px를 키우면 뭉개진다.
- ⚠️ `thumbKey`를 `String.replace`로 만들면 `artlinkartlink/t240/…` 처럼 디렉터리가 중복된다
  (replace는 매칭 부분만 치환). 로컬은 디스크 경로를 따로 써서 **R2에서만 조용히** 깨진다 — 문자열을 직접 조립할 것.

## 승인 전 항목은 주소로도 열리지 않는다 (2026-08-15)

목록은 `status: 'APPROVED'` 로 거르는데 **상세 라우트는 탈퇴(WITHDRAWN)만 막고 있었다.**
그래서 심사중(PENDING)·반려(REJECTED) 갤러리·공모·전시가 목록에는 없는데
**주소로 id 를 치면 비로그인에게도 전부 열렸다.** 순번 id 라 1번부터 훑으면
아직 공개되지 않은 신청 내용과 반려 사유까지 긁을 수 있었다.

| 상태 | 비로그인·무관 | 당사자(운영자) | Admin |
|---|---|---|---|
| APPROVED | 공개 | 공개 | 공개 |
| PENDING · REJECTED | **404** | 열림 | 열림 |
| WITHDRAWN | **404** | **404** | 열림 |

- 적용: `exhibition.ts` / `gallery.ts` / `show.ts` 의 `GET /:id`
- **화이트리스트로 둔다** (`status !== 'APPROVED'` 면 일단 숨김) — 나중에 상태가 늘어도 기본이 '숨김'이 되게
- **403 이 아니라 404** — 403 은 "그 번호에 뭔가 있다"까지 알려주는 셈이다
- 공모는 아트링크 주최의 **참여 갤러리도 당사자**로 본다(`canOperateExhibition`)
- 당사자를 여는 이유: 갤러리가 마이페이지에서 자기 신청 건과 **반려 사유**를 확인해야 한다
- 회귀 방지: `backend/src/__tests__/private-detail.test.ts` (31건)

> ⚠️ URL 의 순번 id 자체는 취약점이 아니다 — 권한이 지키면 된다. 다만 위처럼 권한이 비는 곳이
> 있으면 순번 id 가 그 구멍을 훑기 쉽게 만든다. id 체계를 바꿔도 구멍은 그대로이므로 순서가 중요하다.

## 배포 전 데이터 유출 점검 (2026-08-11)

`scripts/predeploy-check.sh` — 커밋 예정분 + 아직 push 하지 않은 커밋을 훑어 다음을 차단한다.

| 검사 | 막는 것 |
|---|---|
| 덤프·데이터 파일 | `*.sql/dump/csv/sqlite/db/bak/tar/gz/zip` (`prisma/migrations/` 는 제외) |
| 접속정보 파일 | `.env`, `.env.*` (`.env.example` 제외) |
| 업로드 원본 | `backend/uploads/*` (`.gitkeep` 제외) |
| 파일 **내용** | Render Postgres 호스트명, 비밀번호가 박힌 DB URL, GitHub 토큰(classic·fine-grained) |
| 덩치 | 2MB 초과 신규 파일 경고 |

`.githooks/pre-push`가 push마다 자동 실행한다(활성화: `git config core.hooksPath .githooks`).
세 가지 유출 시나리오(덤프 add / 소스에 접속정보 / `.env` 강제 add)로 **차단되는 것까지 확인**했다.

배경: 실서버 DB를 로컬 `artlink_prod`로 복제해 확인하는 작업이 반복된다. 그 과정에서 만들어지는
덤프와 `.env` 백업이 실수로 커밋되면 실제 가입자 개인정보가 공개된다 — 되돌릴 수 없는 사고다.

## 주의사항

- **Prisma v5만 사용** — v7은 `datasource url` 제거로 인한 breaking change
- **Tailwind v4** — `@import "tailwindcss"` 문법 사용 (구 `@tailwind` 디렉티브 아님)
- **PostgreSQL 사용** — 로컬/배포 동일 DB 엔진. `.env`의 `DATABASE_URL`만 환경별로 변경
- **PostgreSQL 설치 가이드** — `howtosetPostGreSQL.txt` 참조
- **Express v5 wildcard** — `app.get('/{*path}', ...)` (path-to-regexp v8 호환)

## 버그 수정 이력 (submission/2, 2026-03-05)

| 버그 | 근본원인 | 수정 파일 |
|------|----------|-----------|
| 공모 찜 미작동 | exhibition API에 optionalAuth 미사용, isFavorited 미반환 | `backend/src/routes/exhibition.ts` |
| 공모 찜 하트 항상 회색 | isFavorited 상태 미반영 | `frontend/src/pages/ExhibitionsPage.tsx` |
| 공모 상세에 찜 버튼 없음 | Heart 버튼 누락 | `frontend/src/pages/ExhibitionDetailPage.tsx` |
| 마이페이지 찜 공모 클릭 무반응 | exhibitionId navigate 분기 누락 | `frontend/src/pages/MyPage.tsx` |
| GotM 평점 미갱신 | 리뷰 mutation에서 gallery-of-month 쿼리 미invalidate | `frontend/src/pages/GalleryDetailPage.tsx` |
| Exhibition 타입에 isFavorited 없음 | 타입 정의 누락 | `frontend/src/types/index.ts` |

### ArtLook 6차 — 물리 일관성 (2026-08-31)

브리핑("효과를 더 넣지 말고 한 촬영 환경에서 액자만 교체된 것처럼")에 따라 잣대를
**세기에서 관계로** 바꿨다. 새 지표 `scratchpad/vt/physics.py`(그림자 방향·얇은 선·틈 바닥)와
`framelight.mjs`(액자 18종이 광원을 따르는가). 자세한 함정은 CLAUDE.md 44b.

| | 전 | 후 | 골든 |
|---|---|---|---|
| 그림자가 광원 반대쪽으로 지는가 | (미측정, 사실상 헤일로) | **9/9** cos≥0.969 | — |
| 액자↔작품 틈 바닥 ÷ 살 | **0.002** (플로터 3종 = 순검정) | 0.12~0.55 | 0.11~0.38 |
| 액자가 광원에 반응하는 폭 Δ | 플로터 **0** (좌상단 고정) | 전 18종 5.1~37 | — |
| 액자를 바꿀 때 작품 밝기 편차 | 1.6 레벨 | **0.5 레벨** | 0 이어야 |
| 살의 1~2px 임펄스 | 최대 60.6 | 최대 30.7(대부분 액자 사진 자체의 결) | 2.1~14.4 |

주요 변경: `hexToRgb` 가 `rgb(...)` 도 파싱(그렇지 않아 오크·골드·월넛 트레이가 순검정이었다) ·
작품 둘레 stroke 전부 제거(면으로 대체) · 개구부 밝은 립 폐기 · 살 한 변을 폴리곤 하나 +
다중 스톱 그라디언트로(밴드 이음매 제거) · 그림자 오프셋 > 블러 + lightDir 정규화 ·
플로터 트레이/마이터/리베이트의 좌상단 고정광 제거 · `SUPERSAMPLE` 1.6→2.0 ·
디버그에 조명 변조 레이어와 토글 목록.

**최소 크기**(신고: 12×12cm 소품이 안 보임): 실치수를 유지하되 **무릎(soft knee)** 으로 바닥만
든다(KNEE 11% / FLOOR 5.5%). 딱딱한 clamp 는 12~60cm 를 전부 같은 크기로 만들어 기각했다.
부풀린 경우 `fitNote.enlarged` 로 화면에 알린다.

### ArtLook 7차 — 덜어내기 (2026-09-01)

평가 기준이 바뀌었다: **'입체감이 더 강해졌나'가 아니라 '아무것도 안 한 것처럼 자연스러운가'.**
사용자가 든 실패 조건 — [액자 → 흰 테두리 → 검은 선 → 흰 매트 → 작품] 으로 층이 보이면 실패.

- 바닥값(`>=`) 임계는 "효과를 더 넣어라"로 민다 → 골든 **밴드**로 교체.
- 절대값으로는 "합성이 지배적인가"를 못 가른다(합성을 다 꺼도 `rail_span` 73.5, 켜면 75.2 —
  그건 액자 **사진 자체**의 대비였다) → `syncheck.py` 가 **합성만 끈 렌더와 비교**한다.
- 한 노브로 일괄 조절하면 장면 광원 추종까지 죽는다 → `SYN_DIR`(면의 방향광, 층을 안 만든다) /
  `SYN_EDGE`(아리스·매트 사면·리베이트·매트 그늘, 사용자가 본 테두리가 전부 여기서 나온다)로 분리.
- 넓은 반그림자 제거(회색 헤일로였다) · 액자가 매트에 지는 그늘 62%→20% · 매트 결 진폭 하향.

### ArtLook 8차 — 상수를 재서 조건부로 (2026-09-01)

브리핑: "모든 규칙은 **조건부**다. 자산에 이미 있으면 다시 만들지 말고, 확신이 없으면 덜 해라."
7차까지 `SYN_DIR`·`SYN_EDGE` 는 전역 상수 하나라 액자 18종 × 장면 15개에 같은 세기를 걸었다 —
그래서 노브를 돌릴 때마다 어떤 조합은 좋아지고 어떤 조합은 나빠졌다. 이제 **측정값에서 유도**한다.

| 무엇을 재나 | 어디서 | 무엇이 달라지나 |
|---|---|---|
| 액자 자산에 **이미 구워진** 방향광·단면 | `measureAssetLight()` (로드 때 1회) | 잔차만 채운다. 충분하면 **아무것도 안 한다** |
| 장면 벽의 조명 낙차 → **신뢰도** | `sceneLightModel()` (장면당 1회) | 근거 없는 가로 성분을 줄인다 |
| 매트 사면이 **1px 을 채우는가** | `matOpeningBevel(…, vis)` | 못 채우면 알파로 사라진다(선 금지) |

실측으로 뒤집힌 전제 둘: ①사진 액자 5종의 위살−아래살이 `+27.8 / +15.8 / +20.6 / **−17.3** /
**−41.2**` — "네 변이 똑같이 밝다"가 전부 틀렸고, 우리 음영은 셋에서 **중복**, 둘에서 **싸우다
지고** 있었다. ②장면 15개 중 6개는 벽 낙차가 0.0~4.5 라 광원 방향의 근거가 **없는데** 전부 손으로
적은 `[-1,-1]` 이었다.

주요 변경: 균일 항을 상수 → **잔차**(이미 충분하면 delta=0) · 밝히기를 `screen` → `lighter`
(밝은 액자에서 +16% 요청이 +3.8% 로 뭉갰다) · 깊은 폐색의 곱연산 색을 근사 검정으로(따뜻한
그늘색은 검은 살에서 **바닥**이 된다) · 리베이트의 방향 성분(자산에 있다)과 폐색 성분(자산에
없다)을 분리 · 폴백 사다리 `?level=0..3` · 계측 훅이 **뒷면**(`back`)도 알려준다.

지표(7차→8차): 합성 기여 0.9~20% → **0.0~17.7%** · 그림자 방향 최소 0.774 → **0.865** ·
매트 방향광 8/9 → **9/9** · `run.py` 8/10 동률 · 작품 보존 10/10. 자세한 건 CLAUDE.md 44g.

### ArtLook 매트 '없음' 복원 (2026-09-01)

44e(2026-08-31)에서 없앴던 **매트 없음**을 되살렸다 — 선택지는 없음 / 좁게(5%) / 넓게(10%),
캔버스 랩만 예외. `matFrac` 을 한 곳에서만 정하는 구조(44e 의 진짜 값)는 그대로 뒀다.

매트를 빼면 **매트가 가려 주던 것이 드러난다.** 브리핑의 NO-MAT SAFETY SYSTEM 을 지표로
만들어(`scratchpad/vt/nomat.mjs`·`nomat.py`) 재 보니 둘이 걸렸다.

| 무엇이 | 왜 | 어떻게 고쳤나 |
|---|---|---|
| 사진 액자에 **흰 테두리** (검정 40.2 · 월넛 38.1) | 자산의 밝은 안쪽 립. 촬영 때 개구부에 댄 **회색판 반사광**이지 그 액자의 성질이 아니다 | `LIP_TARGET`(0.85)으로 **상쇄** — 테두리를 더하지 않고 없어야 할 밝기를 던다. 립이 이미 어두운 자산엔 아무 일도 안 한다 |
| 플로터에 **검은 선** (샴페인 19.5 · 아이보리 23.5) | 트레이 폐색과 작품 접지 그림자가 **같은 자리에 겹친다** | 매트가 없을 때 트레이 폐색을 끈다(ANTI-COMPOUNDING) |

⚠️ 판정은 **차등**으로. 합성을 끄고 재도 골드 42.8 인데 그건 그 액자의 금장 비드(재질)다.
`syncheck.py` 와 같은 논리로 합성이 더한 몫만 본다 — 18/18, 기여 중앙 **−1.0**.

부수 효과: `suite.json` 의 `mat: 0` 여섯 케이스가 진짜 매트 없음이 되면서 액자 전수 스윕이
19/36 → **24/36** 으로 올랐다(매트가 없으면 겹칠 레이어가 줄어든다).

### ArtLook 9차 — 리베이트가 깊이를 만든다 (2026-09-01)

브리핑: "NO-MAT ↑ · WITH-MAT = 또는 ↑. 가짜 매트 띠 대신 **액자 자신의 리베이트·폐색**에서
깊이를 얻어라." 8차 지표가 전부 통과하는데도 매트 없는 렌더가 납작했다 — 지표 둘이 이 결함을
구조적으로 못 봤기 때문이다. `nomat.py` 의 임펄스는 중앙값 필터라 **넓은 띠**를 못 보고,
`rebate_ratio` 는 **골의 최솟값만** 본다. 눈에 '층'으로 보이는 건 골 다음에 되올라오는 띠다.
4배 확대 시트(`sheet.py`)를 보고서야 찾았다.

**골든 5장이 전부 매트 없음**이라는 걸 그제야 확인했다 — 이 구성의 정답지가 이미 있었다.
단면을 재면 한결같다: 앞면 → 3~5px 에 **깊은 골(0.15~0.40)** → 3~5px 에 **회복(0.43~0.63)** → 작품.

| | 골 | 끝(작품 직전) | 앞면보다 밝은 px |
|---|---|---|---|
| 골든(실제 사진 5장) | 0.15~0.40 | 0.43~0.63 | — |
| 8차 오크 / 골드 | 0.67 / 0.58 | 0.83 / 0.83 | 0 / 0 |
| 8차 검정 / 월넛 | 0.34 / 0.31 | **1.54** / 1.17 | 5 / 3 |
| **9차 사진 액자 5종** | 0.36~0.55 | **0.52~0.60** | **0** |
| 8차 → 9차 슬림 액자 | 0.80 → **0.34** | | |

핵심 기전은 하나다 — `f(d) = min(1, 목표(d) / 자산(d))`. **한 방향으로만** 작동해서 결과가
`min(자산, 목표)` 가 된다. 사진에 이미 더 깊은 골이 있으면 살리고(SOURCE-FIRST), 개구부
반사광으로 **밝아지는** 구간만 목표까지 내린다. 그래서 이미 옳은 자산에는 아무 일도 안 한다.

바뀐 코드(전부 `frontend/public/artlook/index.html`):
- `measureAssetLight` 가 **변별** 단면 프로파일 `prof4`(24구간, 각 변을 제 앞면으로 정규화)를
  로드 때 한 번 잰다. 평균 하나로는 안 된다 — 골드의 봉우리는 왼쪽 살에만 있다.
- `assetRel(A,d,s)` + `shadeFrameProfile` 의 절대 프로파일 분기(`absReb`). 얇은 살은
  구간 폭(px)으로 깊이를 줄인다(`kd`) — 몇 px 안에 표현 못 할 깊이는 안 그리는 게 낫다.
- 절차적 액자용 `rebateOnly` 모드 + `planeShade(…, rebOwn)`. 슬림 액자는 리베이트가 아예
  없었다(골 0.80). `planeShade` 가 아랫변 사면을 **밝히고** 리베이트는 **어둡게** 해서
  두 모델이 충돌하므로, 사면과 아리스를 리베이트에 통째로 넘긴다.
- 소수점 좌표 액자의 이음매 보정(`OV`) — 살 마지막 픽셀이 폴리곤에 절반만 덮여 밝은 실선이 됐다.

지표 쪽도 둘을 고쳤다(둘 다 **상상한 한계값**이었다):
- `metrics.py` 에 `face_span` 추가 — 골든의 `rail` 은 앞면만이라 우리 `railPx`(리베이트 포함)와
  다른 구간을 재고 있었다. `syncheck` 을 이걸로 바꾸니 우리 합성은 앞면 대비를 **줄인다**(−26%·−7%).
- `nomat.py` 를 골든 실측으로 재보정 — 종전 "≤8" 은 **실제 사진(1.5~27.4 / 12.4~24.7)도 탈락**시킨다.

🔒 **매트 있는 렌더는 픽셀 하나도 안 바뀐다**(전 케이스 최대 차이 0). 실버 플로터 무매트
(브리핑이 지목한 성공 레퍼런스)도 동일. 검증: `nomat` 18/18 · `run.py` 8/10 동률 ·
`artpreserve` 10/10 · 그림자 방향 10/10 · 프론트 587 통과.

### ArtLook 10차 — 선이 아니라 폭 (2026-09-01)

사용자 지적: 매트 없는 일부 렌더에서 [액자 → 안쪽 리베이트 → 작품] 전이가 **얇은 그래픽 선**으로
읽힌다. 더 진한 테두리·그림자로 풀지 말고 물리 해석을 고칠 것. 지금 자연스러운 것들은 보호.

`edge.py` 로 골든과 우리를 같은 코드로 재서 원인을 갈랐다.

| | band(골↔끝) | cross(작품 첫 px) | width(px) |
|---|---|---|---|
| 골든 5장 | 0.00~0.46 (중앙 0.28) | 0.76~1.06 (중앙 **0.95**) | 2.5~20.5 |
| 9차 우리 | 0.01~0.60 (중앙 0.07) | 0.95~0.99 (중앙 **0.97**) | 2.5~12.5 |

`cross` 가 이미 골든 범위라 **"폐색이 작품 경계에서 끊긴다"는 가설은 기각**됐다 — 작품 쪽
그림자를 더할 이유가 없다. 남은 건 `width`: 약한 케이스는 전부 **조각이 작게 그려지는 렌더**
(실내 장면 `maxLong` 0.49 · 얇은 액자)였다. 오크는 살 44px·리베이트 10px 인데 갤러리 살롱의
같은 오크는 살 20px·리베이트 4~5px 다. 그 4px 에 온전한 V 를 넣으면 선이 된다.

고친 것 넷 (`frontend/public/artlook/index.html`):
1. **해상도 판정을 화면 기준으로.** `kd` 가 판(plate) 픽셀을 보고 있어서 **한 번도 작동하지
   않았다**(판은 작품 원본 크기라 늘 넉넉하다). `compose()` 가 출력 크기를 판보다 **먼저** 구해
   `state.outLongEst` 로 넘긴다.
2. **못 그릴 폭이면 '없음'으로 수렴.** 예전엔 골만 얕게 해서 골=끝인 **평평한 어두운 띠**가
   남았다. 양 끝을 함께 1 로 보내 V 모양은 지키고 세기만 준다(골든 case_06 이 그 증거 — 살 8px
   짜리 실제 사진의 골이 0.87 이다).
3. **회복에 별도 게이트(`krec`).** 되밝아짐 자체는 물리적으로 맞지만 2~3px 안에 그리면 밝은 링이
   된다. 원인은 자산의 립이 **아니다** — 얇은 실버 자산은 개구부 직전이 0.94~1.05 로 깨끗한데도
   실패했고, 검정(3.7배)·월넛 자산은 살이 넓어 통과한다.
4. **smoothstep.** 리베이트는 두 평면이 만나는 각이 아니라 오목한 곡면이다.

되돌린 것: 자산 개구부의 촬영판 잘라내기(`L ≥ 앞면` 기준이 기존 5종의 문서화된 립과 구분되지
않아 골드를 깎았다 — git 복원).

🔒 보호: 매트 전 케이스 · 실버 플로터 무매트 · 캔버스 랩 **0px 변화**. 큰 사진 액자 5종은
최대 4~14레벨(0.2~1.0% 픽셀, smoothstep 때문).
검증: 얇은 오크 32.7→**17.8** · 샴페인 슬림 28.0→**20.3** · 실버 슬림 26.3→**13.6** ·
화이트 매트 25.3→**4.6** · `nomat` 21/21 · 나머지 지표 동률 · 프론트 590.

### ArtLook 추가 자산 (2026-09-01)

- **얇은 사진 액자 3종**(`oak-thin`·`walnut-thin`·`silver-thin`, native 살 5.0~5.7% = 기존의 절반).
  추출기에 한정어(`QUALS`)를 넣어 키 충돌을 막는다. ⚠️ 추출기를 다시 돌리면 `gptsamplecase/` 에
  원본이 없는 액자가 `frames.json` 에서 사라진다(walnut) — 재추출 후 `git checkout` + 새 키만 병합.
- **콰이어트 스터디** 실내 장면. 원본 382×332 를 3배 확대(벽이 매끈해 손실 없음을 재고 결정).
  ⚠️ 그래서 벽 결이 0.44 로 목표 밴드(2.5~4.5) 아래 — 배경이 평평하게 읽힌다. 더 큰 원본이
  생기면 교체할 것.
- **리넨 리빙 · 클레이 살롱**(`frameit_test_assets.zip`). 우리 장면 중 **방향광 근거가 가장
  뚜렷하다**(영역 실측 좌−우 +18.4 · +33.5, 대부분의 장면은 4 미만 = 근거 없음). 둘 다 왼쪽 창.
  ⚠️ 광원 기울기는 **`region` 안에서** 잴 것 — 리넨 리빙은 왼쪽 화분 탓에 이미지 전체로 재면
  부호가 뒤집힌다(−10.7 ↔ 영역 +18.4).
- ⛔ 같은 zip 에서 **쓰지 않은 것**: 액자 3종(앞서 넣은 1024px 판과 같은 액자를 271px 로 담은 것) ·
  wall_01~03(결 1.07~1.37 = 밴드의 1/3, 색도 기존 8종과 중복) · room_03(이미 작품이 걸려 있다).
- **배경 [벽]/[공간] 탭.** `scenes.json` 의 `group` 으로 가른다(벽 8 · 공간 10).
  `state.sceneIdx` 는 전체 목록 인덱스를 유지한다.

⚠️ 엔진은 `main` 에 있지만 **`deploy/render` 는 아직 `9ed4713`** — 실서버에는 장면 모드가
빠져 있다(CLAUDE.md 44d).

## 강조색 단일화 · 배너 모바일 이미지 (2026-09-16)

- **빨강은 `--color-accent`(#c4302b) 하나.** 로고(`Art**Link**`)·화면 이름·D-day·판매완료·오류·삭제 전부 같은 값이다.
  `frontend/src/index.css` 의 `@theme` 이 유일한 정의처이고 화면은 `text-accent`·`bg-accent/10`·`border-accent/40` 토큰 클래스만 쓴다.
  16진수 클래스(`text-[#c4302b]`)와 Tailwind `red-*` 는 `frontend/src/__tests__/singleAccent.test.ts` 가 소스를 훑어 막는다.
  예외는 PDF 엔진(`lib/portfolio*.ts`, 인쇄 팔레트).
- **`HeroSlide.mobileImageUrl`**(마이그레이션 `20260916100000_hero_mobile_image`): 좁은 화면(`(max-width: 639px)`) 전용 이미지.
  `HeroSlider` 가 `<picture>` 로 고르고, 비율은 슬라이드별 map 에서 최솟값을 매번 다시 구한다(소스가 바뀌면 onLoad 가 다시 온다).
  관리자 폼(`MyPage` HeroManageSection)에 두 번째 업로드 칸, 백엔드 `routes/hero.ts` 가 create/patch/delete 에서 다룬다.
  회귀: `backend/src/routes/__tests__/hero.test.ts`(모바일 이미지 붙이기·떼기·없으면 null).

## 작가 홈페이지 v2 (2026-09-16)

- **`/@handle`** — `User.handle`(unique). 규칙 `backend/src/lib/handle.ts` ↔ 거울 `frontend/src/lib/handle.ts`. 공개 GET(`/api/portfolio/@handle` 또는 숫자)이
  핸들이 없으면 인스타 아이디로 한 번 만든다(`ensureHandle`). `GET /api/auth/handle-check` · `PUT /api/auth/me/handle`(400 규칙 / 409 중복).
  프론트 라우트는 `/:handleSeg` + `HandleRoute`(App.tsx). 서버 SEO 는 `/@:handle` + `?work=<id>`(`lib/seoMeta.ts`, `SeoId = number | '@…'`).
- **작가와 갤러리가 이름공간 하나를 나눠 쓴다**(2026-09-16). 중복 판정은 `handleTaken(handle, {userId?, galleryId?})` 한 함수가 `User`·`Gallery` 를 둘 다 본다.
  `GET /api/handles/:handle`(`routes/handle.ts` → `resolveHandle`) 이 `{kind:'artist'|'gallery', id}` 를 돌려주고 `HandleRoute` 가 어느 페이지를 그릴지 고른다(작가 먼저).
  `lib/seoMeta.ts` 도 같은 순서 — 포트폴리오를 못 찾으면 `galleryFields(id)` 로 떨어진다.
- **숫자 주소 → 정식 주소 리다이렉트**. `PortfolioPage`·`GalleryDetailPage` 가 응답의 `handle` 을 보고 `navigate(..., {replace:true})`(search 유지).
  앱 안의 링크를 전부 고치는 대신 이 한 곳으로 모은다 — 목록·알림·옛 북마크가 숫자 주소를 들고 있다. 목록 API 는 `handle` 을 함께 내려줘야 링크도 정식 주소가 된다(`explore.ts`).
- **`PortfolioImage.width/height`** — 업로드(`POST /api/portfolio/images`) 때 `lib/imageDims.ts` 가 sharp 로 잰다(디스크/R2, 4초 상한, EXIF 회전).
  옛 행 백필: `backend/scripts/backfill-image-dims.ts`(Render 셸). 프론트 `lib/justifiedRows.ts` 가 이 비율로 행을 짠다(없으면 로드 후 실측).
- **화면** — `components/shared/HomepageView.tsx`(마스트헤드·대표작·정렬 격자·미술관식 캡션·테마 CSS 변수) / `pages/PortfolioPage.tsx`(액션 줄·`?work=`·QR·공유·방명록) /
  `lib/homepageTheme.ts`(designConfig → 테마, `heroImageId`) / `lib/portfolioFonts.ts`(글꼴 프리셋, PDF 와 공용) / `components/shared/HomepageStylePicker.tsx`(편집) /
  `components/shared/QrModal.tsx`. `Guestbook`·`FollowButton(variant="text")` 은 테마 색을 물려받는다.
- 회귀: `backend/src/__tests__/handle.test.ts` · `frontend/src/__tests__/homepageV2.test.ts`.

## 갤러리 홈페이지 v2 (2026-09-16)

`pages/GalleryDetailPage.tsx` — 작가 홈페이지와 같은 위계로 다시 짰다.
사진 전폭 → 이름 마스트헤드(오른쪽 끝에 [이웃 추가]·[메시지]·조회수) → 지역·리뷰 수 → 연락처 → 한 줄 소개 → 소개 →
모집 중 공모(포스터 카드) → 함께한 작가 → 지난 전시·아트페어 → 리뷰. 비어 있는 섹션은 방문자에게 그리지 않는다.

- **`Gallery.handle`**(unique, 마이그레이션 `20260916150000_gallery_handle_and_archive`) — 작가와 **같은 이름공간**(위 「작가 홈페이지 v2」 참고).
  `GET /galleries/:id` 는 숫자와 `@handle` 을 둘 다 받고, `GET /galleries/:id/handle-check` · `PUT /galleries/:id/handle`(400 규칙 / 409 중복).
  화면에서는 **연락처 편집 안**에서 함께 저장한다. 자동 생성은 없다(한글 상호를 로마자로 옮길 방법이 없다).
- **함께한 작가** — `GET /galleries/:id` 의 `artists`. 이 갤러리가 운영한 공모(위임받은 아트링크 공모 포함)에 **수락된** 작가를
  최근 순 중복 제거, 탈퇴·비작가 제외, 커버는 포트폴리오 첫 작품. 숨기기는 `PATCH /galleries/:id/artists/:artistId {hidden}`
  (`Gallery.hiddenArtistIds Int[]`, 마이그레이션 `20260916130000_gallery_hidden_artists`) — 응답에는 `artists[].hidden` 으로만 나간다.
- **지난 활동 기록**(`GalleryArchive`) — 아트링크 밖에서 해 온 전시·아트페어. 제목만 필수, 나머지(기간 자유 텍스트·정렬용 날짜·장소·참여 작가·본문·사진 12장)는 선택.
  `POST/PATCH/DELETE /galleries/:id/archives[/:archiveId]`, 화면은 `components/gallery/GalleryArchiveRow|Form` + `lib/galleryArchive.ts`(draft 헬퍼).
  공개 페이지에서 **아트링크 공모와 한 배열로 합쳐 날짜 내림차순**으로 그린다(출처 배지 없음). 사진은 `ownImageUrls` 로 우리 저장소 주소만.
  수정·삭제는 기록의 `galleryId` 를 다시 확인해 404(IDOR 방지).
- 확인용 로컬 데이터: `backend/scripts/seed-gallery-artists.ts`(작가 8명 + 갤러리별 수락 지원, `--clean` 으로 되돌림).
- 회귀: `backend/src/__tests__/gallery-artists.test.ts` · `gallery-archive.test.ts`.

## 작가 온보딩 · 완성도 (2026-09-16)

- `frontend/src/lib/completeness.ts` `computeCompleteness({images, statement, biography})` → 5칸(작품 3점 · 작품 정보 · 작가노트 · 약력 · 공개) + percent.
- ~~`components/shared/ArtistChecklist.tsx`~~ — 작품 0점: 환영 패널 / 있음: 체크리스트 상자. **2026-10-02 에 없앴다**(아래 「작가 홈페이지 편집 화면 개편」의 '완성도 안내').
  지금은 `CompletenessLine`(한 줄)을 편집 화면과 [프로필] 탭(`ArtistHomepageLine`)이 쓴다.
- `lib/postLoginRedirect.ts` `resolvePostLoginPath` — 로그인·가입 후 작품 0점 작가는 `/mypage?tab=homepage-edit`. `PortfolioSection` 은 `#artworks` 해시로 작품 관리로 스크롤.

## '일반'(VISITOR) 역할 (2026-09-16)

- `User.role` 에 `VISITOR` 추가(스키마 변경 없음 — 문자열). 가입 enum(`routes/auth.ts`)·Admin 역할 변경(`routes/admin.ts` `VALID_ROLES`).
- 권한은 기존 `authorize()` 화이트리스트가 그대로 가른다: 찜·좋아요·이웃·갠톡·방명록·소식·커뮤니티 O / 지원·갤러리 등록·리뷰·작품 등록 X.
- **표시 이름은 '일반'**(enum 값은 `VISITOR` 그대로). 가입 카드에만 부제 `VISITOR_ROLE_HINT`('디렉터 · 관람객')를 붙인다 —
  '관람객'만 적으면 컬렉터·디렉터가 자기 자리로 읽지 않는다. 이름은 `lib/utils.ts` 의 `roleLabel()` **한 곳**에서만 정한다
  (예전엔 같은 삼항식이 여섯 파일에 복사돼 있었다 — CommunityPage·CommunityPostPage·FeedPage·Guestbook·PopularPosts·utils).
- 화면: `lib/myPageMenu.ts` `VISITOR_TABS`, `AuthCallbackPage` 역할 카드 3개, `LoginPage` 개발자 로그인 버튼(`visitor@artlink.com`, seed).
- 회귀: `backend/src/__tests__/visitor-role.test.ts`.

## 단체전 도록 (2026-09-16)

- `frontend/src/lib/boothKit.ts` — `loadBoothContext(exhibitionId)`(공개 API 로 전시·갤러리 정보) → `downloadCataloguePdf`.
  순수 빌더(`catalogueCoverHtml`·`catalogueIntroHtml`·`catalogueBackCoverHtml`·`artistBookData`·`representativeWork`·`periodText`)는 export.
- ⚠️ 처음엔 **엽서·가격표·QR 캡션·도록** 네 가지였는데 앞의 셋을 지웠다(2026-09-16 사용자 결정) — 작품 캡션(.hwp)이 이미 하는 일이라서.
  HWP 에 QR 을 넣는 건 불가(바이트 교체 방식이라 글자만 바꿀 수 있고, 새 스트림을 끼우면 한글이 파일을 거부한다).
- UI: `components/operation/BoothKitBar.tsx`(운영 페이지 `AdminSubmissionsSection` 안, 수락 작가가 있을 때만). 라이브러리는 동적 import.
- 엔진 확장(`lib/portfolioFormats.ts`): `PageKey 'a5-portrait'`(720×1018px, 148×210mm). ~~`buildPortfolioPages` 옵션 `folioStart`·`skipContact`·`runningHead`~~ —
  2026-11-24 도록을 전용 조판으로 옮기며 지웠다(아래 「갤러리 결과물」).
- 백엔드: `GET /operations/:id/submissions` 의 user 에 `handle` 추가(QR 주소용).

## 포트폴리오 PDF v3 — 지면 체계 · 벡터 PDF · 세로×가로 · 버전 (2026-09-16)

> ⚠️ '지면 체계 v2'(캡션 기준선 `heroCapZone` · 글 쪽 · 연락처 장 · 남은 2·3점 · 작품 목록)는 2026-11-30 에 다시 짰다 — 맨 아래 「포트폴리오 제작 리뷰 후속」.

근거(조사 두 편, 이 세션 산출물 — 요지만):
- **제출 관례**: 작품 10~20점(국내 공모는 10점 이내·A4 24~30장 제한이 흔함, 1년 내 신작 요구), 단일 PDF ≤10MB 안전(SeMA·리플랫)/≤20MB(오픈갤러리),
  사진 1,500~2,000px, 캡션은 작품명·연도·재료·**세로×가로** 4항목, 국내식은 연도가 재료 앞. 작가노트 150~300단어(≈A4 1장), CV ≤2쪽.
  표지는 이름·연도만, 장식·배경·그림자 없이. 심사자가 꼽는 탈락: 이미지 품질(디렉터 47%), 과다·비일관, 캡션 누락, 규격 미준수.
- **도구**: Artwork Archive·Artlogic 이 '내보내기 시 표시 항목 토글', '저장된 템플릿·재편집', '보조 이미지(세부·설치)' 를 공통으로 갖는다.
  가치÷복잡도 1위는 **이름 붙인 버전**(작품 선택·순서), 2위 용량 프리셋, 3위 가격 토글. 갤러리 CMS 필드(재고번호·소장이력)는 이 대상에 잡음.
  사용자 결정: 새 데이터(보조 이미지·영문·가격·평론)는 **받지 않음**, 기능은 **버전**만.

### 엔진 (`frontend/src/lib/portfolioFormats.ts`)
- `PdfDesign` 에 `captionStyle('kr'|'intl')`·`artistPhoto`·`worksIndex` 추가, 기본 `accent:'mono'`. `PortfolioBookData.user.avatar`·`homepageUrl`.
  `PortfolioPage.kind` 에 `'index'`, `workIds`(작품 목록의 쪽번호 근거).
- `GridGeometry.heroCapZone` — 캡션 기준선 칸(문서 최대 캡션 높이). `heroWorksPage`·`labelWorksPage`·`seriesIndexPage`·`worksIndexPages`·
  `contactHtml(QR·사진)`·`statementPages(사진)`·`prosePages(continuation)` 이 2026-09-16 에 다시 쓰였다. 세부 규칙은 CLAUDE.md 54.
- `captionParts` 가 `head`(국내식 "작품명, 연도")·`meta` 를 정한다. `labelLines` 는 라벨 블록용. `displayYear`(lib/artwork.ts).

### 벡터 PDF (`frontend/src/lib/portfolioPrint.ts`)
- `buildPrintDocument(pages, theme, title)` → `@page size mm` 문서. `shrinkPageImages`/`shrinkToBudget`(사다리 2000→1200px, 예산 9.4MB)
  → `printDocument`(숨은 iframe, fonts.ready·이미지 로드 후 `print()`, afterprint 에 정리). `printPortfolioBook` 이 한 번에 묶는다.
- 화면(2026-09-16~10-02): `PortfolioFormatPicker` [PDF 저장]=인쇄 경로, 안내문의 [이미지형 PDF]=옛 `downloadPortfolioBook`, [PPT 저장] 그대로.
  **2026-10-03 부터** [PDF 저장] 의 기본은 바로 내려받기(`lib/portfolioExport.ts`)이고 인쇄 경로는 저장 창의 '글자가 살아 있는 PDF' 다.
- 검증: `e2e/_pfprint.mjs`(page.pdf 로 같은 문서를 뽑아 pymupdf 로 쪽수·텍스트·글꼴·용량 확인).

### 세로×가로
- `frontend/src/lib/artwork.ts` `composeSize(h, w)`·`splitSize → {h, w}`; `artworkAnalysis.parseAspect`(첫 수 = 세로); `public/artlook/scene.js parseSizeCm`
  (문자열 세로×가로 → 반환 [가로, 세로]); `ArtworkMetaModal`·`OperationPage`·`OperationClassicPage` 폼 순서 세로 먼저.
- `backend/src/lib/sizeOrder.ts` `toHeightFirst(sizeText, {width,height})`·`artworkListSize(entry)`; `scripts/migrate-size-order.ts`(dry-run·AppSetting 잠금).

### 버전
- `PortfolioVersion { id, portfolioId, name, workIds Int[], design String?, createdAt, updatedAt }` (`Portfolio.versions`). `helpers.ts` cleanDb 에 포함.
- `routes/portfolio.ts`: `GET /portfolio` 응답 `versions[]`(createdAt 순, design 은 객체) · `POST /portfolio/versions {name, workIds?, design?}`(201, 12개 상한)
  · `PATCH /portfolio/versions/:id {name?, workIds?, design?}` · `DELETE`. `ownWorkIds` 가 내 작품 id 만 남긴다. 남의 것은 404.
- 프론트: `types.PortfolioVersion`, `lib/portfolioVersions.ts`(`versionWorks`·`versionDesign`·`nextVersionName`·`moveId`), `components/shared/PortfolioWorkPicker.tsx`,
  `MyPage PortfolioFormatSection` 버전 바. 기본 디자인은 여전히 `Portfolio.designConfig`, 버전 디자인은 `PortfolioVersion.design`.
  (2026-10-03: 화면 이름은 **구성**, 아래 바 [작품 고르기] → `portfolio-maker/WorkPicker.tsx`. 12개 상한은 `withKeyLock` 안에서 센다)

### 하니스 (`scratchpad/pf/`)
- `combos.mjs` 20권(실데이터, 커밋 금지) → `combos-before/` 에 v2 이전 PDF 를 남겨 전/후 비교. `emptypages.py` 거의 빈 장 비율(13.1% → 2.0%).
- 골든 5권(`portfolio/`)과 같은 배율 비교 시트·전/후 시트는 세션 스크래치패드에서 만들어 사용자에게 보냈다(pymupdf+PIL).

## 배포 전 점검 (2026-09-17) — 작가 홈페이지 테마 적용 규칙 · designConfig 저장 경로

`Portfolio.designConfig` 는 PDF 제작 화면과 작가 홈페이지가 **함께 쓰는 한 객체**다. 그 공유에서 결함 셋이 나왔다(전부 에러 없이 조용히 어긋나는 종류).

| 결함 | 원인 | 지금 |
|---|---|---|
| 고른 적 없는 테마가 공개 홈페이지에 입혀진다 | PDF 피커가 바꿀 때마다 전체 디자인(기본 글꼴 '명조' 포함)을 자동 저장해 왔고, v2 가 그 키를 그대로 읽었다 | `webTheme: true` 표식이 있을 때만 색·글꼴을 읽는다(`themeKeysFrom`). 대표작은 표식과 무관 |
| 홈페이지를 저장하면 PDF 가 바뀐다 | `handleSave` 가 매번 웹 기본 키 전체를 designConfig 에 병합 → `hasSavedChoice` 가 참이 되어 자동 편집이 꺼지고 글꼴·강조색이 웹 기본으로 | `themeSavePatch` — 안 건드렸으면 null(=designConfig 미전송), 첫 선택은 네 값+표식, 이후는 바뀐 키만. `auto` 고정 |
| PDF 에서 디자인을 바꾸면 대표작이 사라진다 | `designMutation` 이 `PdfDesign`(웹 전용 키 없음)을 보내고 서버는 통째로 교체 | `keepWebOnlyKeys(next, saved)` 로 `heroImageId`·`webTheme` 를 옮겨 싣는다 |

- 위치: `frontend/src/lib/homepageTheme.ts`(규칙) · `pages/MyPage.tsx`(`handleSave`, `designMutation`, 편집 미리보기는 `{...design, webTheme:true}`).
- E2E: `e2e/tests/53-release-homepage-v2.spec.ts` — `/@핸들` 주소 교체·공유 이름공간 409, 테마 규칙 넷(PUT payload 가로채기), 비로그인 액션, '일반' 역할(메뉴·403·찜), 버전, 갤러리 기록.
  같은 날 낡은 스펙 여섯(`24`·`29`·`30`·`32`·`34`·`37`)을 v2·단일 강조색·비밀 방명록 폐지에 맞췄다.
  (전체 실행 231개 중 227 통과·4 실패 → 넷 다 스펙이 낡은 것이라 고쳐 재실행 통과, 신규 13개 통과.)
- 마이페이지 프로필 카드의 역할 배지가 날것의 `ARTIST`/`VISITOR` 를 찍고 있었다 → `roleLabel()`.


## 전수 버그 감사 1차 수정 (2026-09-19)
감사 결과 정본은 `scratchpad/bug-audit-2026-09-18.md`(P0 1 · P1 21 · P2 ~90). 사용자 지정 순서로 8건을 먼저 고쳤다.

| # | 결함 | 고친 곳 | 회귀 |
|---|---|---|---|
| 1 | 운영 DM(자료 제출 안내·정산 재안내)이 폐기된 `Message` 테이블에 쓰여 작가가 못 봄 | `lib/chat.ts sendDirectNotice`(갠톡 + `lastMessageAt` + 발신자 읽음), `routes/operation.ts` 두 라우트, 알림 링크 `/messages?chat=<id>`, 안내 본문 바로가기를 절대 주소 `baseUrl()+artistExhibitionLink` 로 | `operation.test.ts` "ArtTalk 갠톡에 들어간다"·"같은 방에 쌓인다" |
| 6 | 찜 더블탭 400 | `routes/favorite.ts` `deleteMany`+`createMany({skipDuplicates})` | `favorite-show.test.ts` 동시 4회 전부 200 |
| 7 | 모바일 탭바가 지원 모달·하이라이트 뷰어 위를 덮음 | `BottomTabBar` z-50 → **z-40** (모달은 z-50 유지) | `favoriteButtons.test.ts` |
| 4 | 작품 사진 삭제 무확인 | `MyPage PortfolioSection` `removeImageId` + `ConfirmDialog` | — |
| 5 | 초대 [거절] 무확인(재초대 불가) | `MyPage ApplicationsSection` `decliningInviteId` + `ConfirmDialog` + 성공 토스트 | — |
| 11 | VISITOR 1:1 문의 403 | `routes/inquiry.ts` `authorize(...,'VISITOR')` | `visitor-role.test.ts` |
| 12 | VISITOR 찜 버튼이 목록·전시/공모 상세에 없음 | `lib/utils.ts canFavorite(user)` 하나로 6화면 통일 | `favoriteButtons.test.ts`(소스 가드) |
| 13 | 관리자 [사용자 관리]에 VISITOR 탭·옵션 없음 | `MyPage` `ADMIN_USER_ROLE_TABS` + `<option>`, 라벨은 `roleLabel()` | — |

남은 P1(갤러리 없는 주최 공모 알림 3곳, ArtTalk 새 메시지 알림, rate limit, 스토리 이웃공개 우회, 커뮤니티 수정 익명, recruitOnly 제출 버튼, 폼 접기 유실,
운영 갤러리 전부 떼기, 지원서 글자수, 모바일 고객센터 링크, 하이라이트 수정/삭제, 커뮤니티 페이지네이션, 알림 링크 404, 초대만 받은 작가 빈 화면)은 감사 파일 참고.

## 전수 버그 감사 2차 수정 + 공모만 진행 시 전시 일자 제거 (2026-09-19)

| 결함 | 고친 곳 | 회귀 |
|---|---|---|
| 갤러리 없는 아트링크 주최 공모 알림 3곳 누락(정산 이의·재촉/자동종료·초대 수락) | `operation.ts respond`·`lib/settlementReminder.ts`·`exhibition.ts invites/accept` → `exhibitionNotifyTargets`; `exhibitionAccess.ts` Admin 조회에 `deletedAt:null` | `admin-hosted-exhibition.test.ts` 초대 수락 알림 |
| ArtTalk 새 메시지 알림 없음 | `lib/chat.ts notifyChatMessage`(방마다 미읽음 하나, `refKey chat:<id>`) + `markChatNotificationsRead`(`GET /:id`·`POST /:id/read`) | `chat.test.ts` |
| 폴링이 전역 rate limit 소진 | `index.ts` `isPollingRequest` → 전역 300 에서 skip, 폴링 전용 1,500 | — |
| 모바일·비로그인 고객센터 링크 없음 | `Layout` 푸터 [고객센터], Navbar 햄버거 [1:1 문의] | — |
| **공모만 진행인데 전시 일자 필수** | `Exhibition.exhibitDate` nullable(마이그레이션), `withStageRules` 조건부 필수, 두 폼 칸 제거·값 비움, 상세/갤러리 페이지 null 처리, `types.Exhibition.exhibitDate: string \| null` | `exhibition-recruit-only.test.ts` 4개 |

- `POST /exhibitions/hosted` 에 `withStageRules` 적용(감사 의심 항목 확정 수정).
- 프론트 `validateExhibitionDates` 는 `exhibitDate` 없으면 공모 기간만 검사한다.

## 전수 버그 감사 3차 수정 — 남은 P1 (2026-09-19)

| 결함 | 고친 곳 | 회귀 |
|---|---|---|
| 이웃공개 소식이 댓글·좋아요·좋아요 명단 경로에서 우회됨 | `routes/story.ts` `visibleStory()` 하나를 네 라우트가 통과(못 보면 404), 댓글 목록 `take:500` | `follow-story.test.ts` |
| 커뮤니티 글 수정이 `anonymous` 생략 시 익명을 벗김 | `routes/community.ts` `updateSchema`(anonymous optional, 생략 시 유지) | `community.test.ts` |
| recruitOnly 공고에 「작가 제출자료 점검」 no-op 버튼 | `OperationPage` `submissionPhaseActive`·`nextTasks`·`priorityTitle` 이 `recruitOnly` 먼저 판정 | — |
| 제출자료·대신입력 폼 접으면 입력 유실 | `ArtistOperationPanel.Block` 한 번 펼치면 `hidden` 토글(언마운트 없음), `OperationPage` `proxyOpened` Set | — |
| [운영 갤러리 변경]에서 전부 떼기 불가 | `HostedExhibitionsSection` 저장 버튼 `disabled={isPending}` + 0개 안내문 | — |
| 지원서 추가 질문 글자수 미적용 | `ExhibitionDetailPage` textarea `maxLength`+카운터, 서버 `normalizeCustomAnswers` text 길이 검사 | — |
| 하이라이트 만들면 끝 | `HighlightViewer` 주인에게 이름 바꾸기·공개 전환·이 소식 빼기·삭제(`ConfirmDialog`), API 응답에 `mine` | — |
| 커뮤니티 목록 20개 너머 도달 불가 | `CommunityPage` `useInfiniteQuery` + [더 보기] | — |
| 알림·명단의 사람 링크가 비작가면 404 | `lib/profileLink.ts profileLinkFor(userId)`(역할별 주소; follow/explore 알림), `Guestbook`·`LikerList` 는 작가만 링크(explore likers 에 `role`) | — |
| 초대만 받은 작가의 [내 전시]가 빈 화면 | `MyPage ApplicationsSection` 기본 탭을 지원 0·초대 있음이면 `INVITED` | — |

## 전수 버그 감사 P2 1·2차 수정 (2026-09-19)

**백엔드**: `seed.ts` 별점 평균 재계산 제거(개수는 `_count:{_all}`) · `lib/storage.ts` 원본 삭제 시 t240·t800 썸네일 동반 삭제(R2·디스크) ·
`ad.ts` 삭제 시 이미지 파일 삭제 · 탈퇴 시 `handle:null`(이름공간 해제) · 초대 수락에 `termsTextHash` · `PATCH /exhibitions/:id/description` zod ·
대화 첨부 `attachmentUrl`↔`attachmentType` 상호 필수 · 커뮤니티 댓글 → 글쓴이 `POST_COMMENT` 알림 · `listChats` 마지막 메시지 `id` 정렬 ·
`GET /inquiries/:id` 남의 것 404 · `errorHandler` P2002 → **409** "이미 사용 중인 값입니다"(가입·닉네임·핸들 경합).

**프론트**: `components/shared/ConfirmDeleteButton.tsx`(확인창 품은 삭제 버튼) — 히어로·혜택·이달의 갤러리·광고·방명록·소식·소식 댓글 삭제 ·
소식/댓글 삭제 버튼을 Admin 에게도 · 소식 댓글·할 일 댓글 Enter 의 `isComposing`/pending 검사 · `queryClient` retry 는 5xx 만 ·
운영페이지 [이전 단계로] 뒤 「운영 작업」 빈 화면 · 공지 삭제 onError · `#dc2f45` → `bg-accent` · recruitOnly 배너 · 지원서 작품 사진 `Thumb`+contain ·
홈·[작가] 탭 격자 `object-contain`(규칙 18) · 이달의 갤러리 검색 키 고정·중복 제출 가드 · 운영 갤러리 변경 후 문자열 키 무효화 ·
갤러리 없는 주최 공모 카드 '아트링크 직접 운영' 칩 · 자료제출 마감 `started` 를 `getDday`(KST) · 공모·전시 본문 `overflow-wrap` ·
개발자 로그인·관리자 문의 목록 `roleLabel()` · 커뮤니티 관리자 버튼 터치에서 보이게 · `/shows/new` 참여 작가 `min-w-0` ·
공모 상세 [뒤로가기] 폴백 · 포스터 없으면 라이트박스 안 열림 · 피드 사람 링크 `PersonLink`(작가만) · `extractColor` tainted canvas 방어 ·
`useFormDraft` `hasDraft` lazy init(임시저장 복원 확인이 이제 뜬다) · 찜 목록·초대 모달 `Thumb` · ArtTalk 404 → [대화 목록으로] ·
`PortfolioPage` 라이트박스 주소 동기화가 `/@handle` 리다이렉트를 되돌리지 않게 · 홈페이지 편집 이탈 경고+취소 확인 · 비로그인 `/support` 로그인 안내.

## 전수 버그 감사 P2 3차 수정 (2026-09-19)
- 백엔드: 초대 수락의 정원 검사+생성을 Serializable 트랜잭션으로(`apply` 와 동일) · 리뷰 `imageUrl`·전시 `posterImage/additionalImages` `safeFileUrl` ·
  `POST /chats/direct` 서버 관문(상대가 작가·갤러리가 아니면 기존 방 또는 서로 이웃일 때만; Admin 예외) · `logger` 비동기 append + 60초 회전 검사 ·
  커뮤니티 조회수 — ~~`shouldCountView` 같은 사람 30분 창~~ → 2026-12-06 부터 **`POST /community/:id/view` 를 글 화면이 열 때 한 번**(비회원·같은 사람 다시 열기도 센다, 글쓴이 본인만 뺀다). 상세 GET 은 세지 않는다(좋아요·댓글 refetch 로 +1 되던 것).
- 프론트: `/exhibitions/:id/operation`(클래식) → `/operation/new` 리다이렉트(`OperationClassicPage` 라우트 제거) · [내 정보·포트폴리오 불러오기]가
  `award` 포함·기존 입력 보존 · 빈 작품 칸만 있으면 "출품작을 등록해주세요" · 일괄 상태 변경 pending/이중 클릭 방지 · 추가 질문 maxSelect>선택지 경고 ·
  `Thumb` 빈 src 방어(홈 `src=""` 경고) · 라이트박스 alt · 하이라이트 뷰어 `pointercancel` · `ProtectedRoute` 가 가려던 곳 기억 ·
  카카오 state 저장값 없으면 실패 · PDF 디자인 저장 0.8초 디바운스 + 언마운트 flush(`MyPage PortfolioFormatSection`).

## 전수 버그 감사 P2 4차 수정 (2026-09-19)
할 일 보드 드롭 표시선 좌표계 통일 · 히어로 미리보기 데스크톱/모바일 두 칸(contain) · 작가 홈페이지 테마 배경 `min-h-[calc(100vh-4rem)]` ·
작품 모달 비로그인 좋아요 → 로그인 후 그 자리로 · 갤러리 상세 이력에 '전시 중'(모집 끝·전시 진행) 배지 · 리뷰 본문 `overflow-wrap` ·
갤러리 캐러셀 세로 휠을 브라우저에 맡김(Firefox 3px·Ctrl+휠) · 로그인 상태에서 `/login` → 마이페이지 · Layout 하단 여백 +1px(탭바 테두리) · `AdSlot` 비로그인 미호출.

## 전수 버그 감사 P2 5차 수정 — 남은 P2 4건 (2026-09-19)
- **작품 순서 바꾸기 UI**: `MyPage PortfolioImageGrid` 에 `onReorder`(사진 위 ←→, `lib/portfolioVersions.moveId`) → `reorderMutation`(낙관적 갱신·롤백) → `PUT /portfolio/images/order`.
- **홈페이지 라이트박스 캡션·좋아요**: `ImageLightbox` 에 `captions`·`renderExtra` 슬롯. `PortfolioPage` 가 `museumCaption` 과 하트(`POST /explore/:id/like`, 공개 작품만)를 넘긴다.
  `GET /portfolio/:userId` 가 `optionalAuth` 로 바뀌고 `likedImageIds` 를 응답에 싣는다.
- 공개 상세 `GET /exhibitions/:id`·`/shows/:id` 의 NaN id → 404(갤러리와 통일). 대화 첨부 `attachmentSize` 상한 25MB.

## 전수 버그 감사 P3 수정 — 남은 P3 전부 (2026-09-19)
- **탭 강조**: `lib/navLinks.ts isNavActive`(홈은 정확 일치, 나머지는 세그먼트 접두) — Navbar·BottomTabBar 공용. 상세 페이지에서 탭이 꺼지던 것(S6).
- **ArtTalk**: `GET /chats/:id` 는 방을 열 때·폴링이 새 메시지를 실어 왔을 때만 `lastReadAt` 을 쓴다(S11, 조용한 8초 폴링은 DB 무접촉) ·
  보낸 메시지의 201 응답을 `mergeMessages` 로 바로 합치고 커서를 올린다(S12) · 첨부에 입력 중이던 글을 함께 보낸다(S9) · 빈 대화 안내 문구(S10).
- **커뮤니티**: 글 본문 @멘션(`POST /community` 도 `resolveMentions/notifyMentions`, S23) · 댓글칸 자동완성 · 정렬·탭·필터를 `?sort=&scope=&tab=` 로(S24) ·
  탭 이름 칸 `TabNameInput`(controlled, 실패 시 되돌림, S25). **멘션 자동완성 키보드**(↑↓ Enter/Tab Esc, `useMention().onKeyDown` → 호출부 Enter 처리보다 먼저, S18).
- **ArtStory**: 소식 작성 `resetQueries`, 삭제는 캐시에서 그 글만 제거(S19).
- **고객센터**: 제목 + FAQ 섹션 복원(Admin 이 FAQ 를 만들 유일한 UI. 방문자에겐 0건이면 안 그림, S28).
- **마이페이지(작가)**: 닉네임 오류 `data.error`(M1) · 핸들 [중복확인] 진행 중·시퀀스(M2) · 죽은 `themeMutation`/`bookData` 삭제(M4) · ArtLook iframe `key` 를 내용 지문으로(M5) ·
  작품 0점이면 저장분을 비우고 데모 작품 iframe(M6, `stageArtLookWorks` 가 `removeItem`) · 버전 칩 전환 시 [이름 바꾸기] 닫힘(M8) · 작품 고르기 죽은 id 제거(M9) ·
  여러 장 업로드가 등록(`POST /portfolio/images`)까지 세고 한 번만 재조회(M12, `onAdd` Promise) · `ArtworkMetaModal` 변경 시 닫기 확인(M23).
- **마이페이지(갤러리)**: `.catch(() => [])` 제거 + 오류 문구(M18) · 전시 폼 `useFormDraft('draft_show_form')`+이탈 경고(M19) · 작가 검색 드롭다운 바깥 클릭·ESC 닫힘, [연동 해제] 버튼(M20) ·
  작가 검색 `OR nickname` + `displayName` 표시(M21) · 임베드 `OperationBody` 는 `<main>` 대신 `<div>`(B4).
- **백엔드 portfolio.ts**: 파일 교체·해제 시 옛 `portfolioFileUrl` 삭제(M22) · 작품 삭제 시 `designConfig.coverImageIds` 정리(M14) · `designConfig` 8000자 초과는 400(조용한 null 금지) · NaN 이미지 id 404.
- 자잘: `AdSlot` t240·`safeHttpUrl` · `GalleryArchiveRow` key · 목록 페이지 `staleTime:0/refetchOnMount` 제거 · 갤러리 상세 [메시지] 를 Admin 만 제외(갤러리끼리도) ·
  `/explore` 리다이렉트가 쿼리 유지 · `AuthCallbackPage` `handleSuccess` 반환 · 필터 칩 모르는 값 폴백 · 작품 좋아요가 `['explore']` 를 invalidate 하지 않고 캐시 한 칸만 고침(F22).
- 회귀: `chat.test.ts`(읽음 쓰기 빈도) · `community.test.ts`(글 본문 멘션 3) · `portfolio-artwork.test.ts`(표지 칸 정리·닉네임 검색·옛 파일 삭제·NaN 404) · `navLinks.test.ts`(isNavActive).
- 보류(제품 판단 필요): 메시지 신고(규칙 33) · 공개 하이라이트 안의 이웃공개 소식.

## 핫픽스 — 작가 홈페이지·홈페이지 편집 탭 React #310 (2026-09-21)
2026-09-19 P2 5차(라이트박스 캡션·좋아요)와 P2 1·2차(홈페이지 편집 이탈 경고)에서 훅을 `if (isLoading) return` **아래**에 두었다.
로딩 중엔 훅이 적고 데이터가 오면 늘어 "Rendered more hooks than during the previous render" → ErrorBoundary 가
"화면을 불러오지 못했어요"를 띄웠다. 실서버 작가 홈페이지 전체(`/portfolio/:id`·`/@handle`)와 마이페이지 홈페이지 편집 탭이 죽었다(사용자 신고).
jsdom 테스트는 로딩 분기를 거의 안 지나 못 잡았고, 배포 후 스모크도 갤러리 상세만 봤다.
- 수정: `PortfolioPage`·`MyPage PortfolioSection` 의 훅을 early return 위로.
- 가드: `frontend/src/__tests__/hooksBeforeReturn.test.ts` — pages/·components/ 전수에서 최상위 `if (...) return` 뒤의 `useXxx(` 를 실패로 잡는다(옛 코드에서 정확히 두 파일 5곳을 잡는 것을 확인).
- 교훈: **배포 후 스모크에 데이터가 늦게 오는 화면(작가 홈페이지·마이페이지 탭)을 반드시 넣을 것.**


## 업로드 PNG → JPEG q90 · 작품 한도 150장 (2026-09-22)
사용자 결정 둘. ① 공격적 마케팅을 위해 작가별 작품 사진 한도를 30 → **150** 으로. ② PNG 로 올라온 사진은 서버가 **JPEG q90** 으로 바꿔 저장.
- 실측(로컬 uploads PNG 23장): 30.2MB → 4.6MB(15%). PSNR 36~43dB, 3배 확대 비교에서 구분 불가. 목록·격자는 이미 JPEG 썸네일이라 변화 없고,
  원본을 여는 라이트박스·ArtLook·PDF(원본 내장, 예산 9.4MB)에서 4~12배 빨라진다. 비용 이득은 미미(R2 GB 당 월 0.015달러) — 속도가 목적.
- `backend/src/lib/imageNormalize.ts` `normalizeUploadImage(buf, ext, mime)` 한 곳. 투명 픽셀이 실제로 있는 PNG·APNG·JPEG/WebP/GIF 는 그대로,
  JPEG 가 더 커지면 PNG 유지, 실패하면 원본. `routes/upload.ts` 의 `uploadToR2`(R2) 와 `normalizeDiskFile`(디스크) 둘 다 이걸 타고 그 결과 버퍼로 썸네일을 만든다.
- 한도: `backend/src/lib/portfolioLimits.ts` · `frontend/src/lib/artwork.ts` 의 `PORTFOLIO_IMAGE_MAX`(둘 다 150, 테스트가 대조).
- 백필: `backend/scripts/convert-png-to-jpg.ts`(PortfolioImage 만, Render 셸, `--dry-run`/`--limit`). 옛 PNG 는 지원서·제출자료 JSON 이 참조하므로 **지우지 않는다**.
- 테스트: `imageNormalize.test.ts`(7) · `upload.test.ts`(+3) · `portfolio-artwork.test.ts`(+2). 자세한 함정은 CLAUDE.md 55번.

## 작가 홈페이지 작품 격자 — 정렬 격자 → 같은 폭의 열 (2026-09-22)
사용자 지적 "작품들 오와열이 안 맞는 느낌". 실측(김다은, 1280px)으로 확인: 정렬 격자(justified rows)는 세로 이음매가 행마다
다른 x 에 오고(369/441 · 348/372 · 370/394), 마지막 행을 키우지 않아 오른쪽 끝이 1007 · 1232 · 1062 로 들쭉날쭉했다. 시리즈마다
격자를 따로 짜서 3~4점 시리즈에선 거의 모든 행이 마지막 행이었다. 사용자 결정으로 **같은 폭의 열**로 바꿨다.
- `frontend/src/lib/columnGrid.ts` `columnGrid()`/`columnWidth()`/`aspectOf()`: 데스크톱 3열·<640px 2열, 열 폭 한 번 계산,
  칸 높이 = 행 최대 그림 높이(상한 열 폭×1.3), 그림은 contain(자르지도 늘리지도 않음 §18). `HomepageView` 의 `ColumnGridView` 가
  칸을 행 높이로 고정하고 그림을 바닥 가운데에 둔다 — 캡션이 그림 바로 아래 한 줄로 맞는다.
- `lib/justifiedRows.ts` 삭제(홈페이지만 쓰던 것). PDF 엔진의 정렬 격자는 `portfolioFormats.ts` 안의 별개 구현이라 무관.
- 테스트: `columnGrid.test.ts`(7) 신설, `homepageV2.test.ts` 의 justifyRows 묶음 제거. 회귀 방지 요지는 CLAUDE.md 49번.
- **2차(같은 날)**: 사용자가 옛 정사각 칸 방식을 다시 골랐다. `columnGrid` 기본이 **칸 높이 = 열 폭**(정사각), 그림은 칸 정가운데(contain).
  첫 번째 안(행 최대 높이 + 바닥 정렬)은 행마다 높이가 달라 윗선이 어긋났다. `maxRowRatio` 를 넘기면 첫 번째 안으로 동작한다(쓰는 곳 없음).
- **시리즈 없는 묶음 머리말**(2026-09-23): `ungroupedLabel(groups)` 가 시리즈가 하나라도 있을 때만 '그 밖의 작품'을 돌려주고 `ArtworkSection` 이 시리즈명
  자리에 회색으로 그린다. 없으면 시리즈 격자 아래 5점이 그 시리즈로 읽혔다(양현서 실서버). 테스트 `homepageV2.test.ts` +4.

## 작가 홈페이지 탭 · 포트폴리오 PDF 펼쳐 보기 (2026-09-25)
사용자 요청 둘: ① 첨부한 포트폴리오 파일을 내려받게 하지 말고 페이지 안에서 그대로 보여 달라 ② 작품·약력·경력·파일·방명록을 탭으로 나눠 페이지가 너무 길어지지 않게.
- **탭** — `frontend/src/lib/homepageTabs.ts`(구성·폴백·주소 값) → `components/shared/HomepageView.tsx`(`TabBar`, 패널 하나만 렌더).
  [작품(대표작+시리즈 격자) · 작가노트 · 약력(약력 줄글 + 경력) · 포트폴리오 · 방명록]. 빈 탭은 안 만든다(방명록 제외). 마스트헤드 아래 sticky.
  공개 페이지(`pages/PortfolioPage.tsx`)는 `?tab=` 로 탭을 쥐고(replace, 정식 주소 유지), 편집 미리보기(`MyPage` PortfolioSection)는 포커스한 칸의 탭을 따라 연다.
  방명록은 `guestbook={{ count, content: <Guestbook bare /> }}` 로 들어간다. 방명록 알림 `linkUrl` = `/portfolio/:id?tab=guestbook`(`routes/guestbook.ts`).
- **PDF 뷰어** — `components/shared/PdfViewer.tsx`(lazy). 흐름: `fetch`(실패 시 `cache:'reload'` 재시도, 진행률) → pdfjs-dist 6 legacy `getDocument({data})`
  → 전 쪽 크기 선계산(자리 확보) → 쪽마다 IntersectionObserver 로 가까울 때만 캔버스에 그리고 멀어지면 비운다. 폭·배율은 `lib/portfolioFile.ts`
  (`pdfPageWidth`: 한 화면에 한 쪽, 640~1000px, 컨테이너 이하 / `pdfRenderScale`: 배율 ≤2, 한 장 ≤800만 px). 워커는 `?url` 로 번들, CMap·글꼴·wasm 은 jsDelivr.
  PDF 가 아니면(HWP·DOC·ZIP) `FileDownloadCard`. 편집 화면 업로드 칸에 PDF 권장 안내.
- 자잘: 편집 화면 "작품 사진 (N/30)" 이 150 한도 변경 뒤에도 30 으로 남아 있던 표시를 `PORTFOLIO_IMAGE_MAX` 로(`artwork.test.ts` 가 소스 대조).
- 테스트: `homepageTabs.test.ts`(17) · `artwork.test.ts`(+1) · backend `guestbook.test.ts`(linkUrl) · e2e `54-homepage-tabs.spec.ts`(7) 신설, `10`·`32`·`37` 스펙을 `?tab=` 로 갱신.
  실측: 박기량 A4 19쪽 7.9MB 첫 쪽 2.2초(로컬), 스크롤 중 동시 렌더 최대 5쪽, 390px 가로 넘침 0. 자세한 함정은 CLAUDE.md 56번.
- **전체 E2E(2026-09-25, 로컬 데모 DB)**: 233 통과 / 18 실패 / 4 건너뜀. 실패 18건은 이번 변경과 무관한 **낡은 스펙**이다(원인을 하나씩 확인함) —
  9-19 감사 수정 뒤로 E2E 가 따라가지 못했다: `12-support`(FAQ 복원 4f2ff73) · `21`·`22`·`24`(×5)·`28`(옛 `/operation` 주소가 새 운영 화면으로 리다이렉트 1c3e3ec,
  작가는 마이페이지로 돌아간다) · `26` B(좋아요 알림 링크가 누른 사람 역할별 프로필 — `profileLink.ts`) · `26` F2(초대 거절 확인창) · `50`(멘션 자동완성이 listbox/option) ·
  `51`(공모만 진행이면 전시 일자 칸이 사라진다) · `53` 핸들 2건(36번 스펙이 작가 1 닉네임을 바꿔 둔 순서 의존) · `00-smoke` desktop(숨은 가로 탭을 라벨로 집음, 규칙 35) ·
  `38` 동의 시각(DATABASE_URL 에 Prisma 쿼리 파라미터가 붙으면 psql 이 못 읽는다 — `?connection_limit` 없이 넘기면 통과).
  `32` 경력 배치 1건은 `/portfolio/1` → `/@핸들` 재마운트 경합이라 스펙을 고쳤다(요소가 보일 때까지 기다린다).

## 정원 = 선정 인원 · 공모 초대 코드 (2026-09-27)
사용자 결정 셋: ① 지원은 제한 없이 받고 정원은 선정(수락) 인원 ② 이미 선정이 끝난 공모를 옮겨 올 수 있게 **공모당 초대 코드 하나**(작가가 넣으면 곧바로 수락)
③ 공모는 그대로 공개(코드 전용 비공개 모드 없음). 같은 날 테스트에서 찾은 화면 문제 다섯(아래)도 함께 고쳤다.
- **정원** — `backend/src/lib/inviteCode.ts` `countSelected`/`selectedCounts`(ACCEPTED 수), `withSeatLock`(공모마다 줄 세우는 advisory lock · 교착이면 다시 — 2026-11-21 전엔 Serializable).
  지원(`POST /:id/apply`)은 정원 검사를 없애고 중복만 DB unique(P2002 → '이미 지원한 공모입니다')로 막는다. 막는 곳 넷: 수락 상태 변경 · 1:1 초대 · 초대 수락 · 코드 참여.
- **초대 코드** — 모델 `ExhibitionJoinCode { exhibitionId @id, code @unique, createdAt }`(Exhibition 컬럼 아님 — 공개 응답 유출 방지), `Application.joinedVia`(null·INVITE·CODE).
  마이그레이션 `20260927120000_exhibition_invite_code`. API: 운영자 `GET/POST/DELETE /exhibitions/:id/join-code`, 공개 `GET /exhibitions/join/:code`(미리보기, optionalAuth),
  작가 `POST /exhibitions/join {code}`. 화면: `components/shared/JoinCodePanel.tsx`(ApplicantManager 맨 위) · `JoinCodeInput.tsx`([내 전시]·공모 상세) ·
  `pages/JoinExhibitionPage.tsx`(`/join/:code`) · 지원자 목록 '코드 참여' 배지.
- **화면 수정** — 공모 상세 `myApplication`(지원한 작가에게 상태) · 지원서 불러오기 때 빈 경력·파일 '없음' 자동 · 갤러리 카드([공모만 진행] 칸 정리, 중복 배지, `수락 N/정원`, 0/0 문구) ·
  일괄 수락 실패 토스트에 서버 이유 · 등록 폼 정원 안내.
- **약관** — 제8조를 정원 = 선정 인원 · 초대 코드 동의로 고치고 버전 `artist_apply_2026-09-27`·해시를 올렸다. 9-05 에 제7조를 넣으며 버전을 안 올린 문제를 발견(과거 기록은 유지).
  `terms-consistency.test.ts` 로 재발 방지. 이용약관(`TermsPage`) 자동 처리 절의 정원 문구도 같이.
- 테스트: `invite-code.test.ts`(20) · KI-2 묶음 재작성 · `explore-engagement`·`dev-settings-revert` 정원 케이스 갱신 · `terms-consistency.test.ts`(3) · 프론트 `inviteCode.test.ts`(4) ·
  e2e `55-invite-code.spec.ts`(3) · `06`·`08` 재작성. 로컬 실측: 갤러리 코드 생성 → 비로그인 링크 → 로그인 복귀 → 작가 2명(링크·입력칸) 참여 → 갤러리 '코드 참여' 2 · 수락 2/5, 콘솔·API 오류 0.

### 2026-09-27 추가 — 약관 판본 보관 · 갤러리 지난 활동 사진
- **약관**: 작가 지원 약관 제4조 ②(초대·초대 코드 참여 시 홈페이지 정보 제공) 추가, 해시 재계산. 판본 전문 보관소 `docs/terms-history/`
  (`artist_apply.json` 목록 + 판본별 txt + README — 2026-09-05~09-27 동의 기록은 버전이 7월로 남아 있으나 실제로 본 글은 09-05 판본).
  갤러리 공모 등록 약관 제8조, 이용약관 [변경 이력]·최종 수정일, 개인정보처리방침 4항(갤러리 회원 제공)·1항(초대·코드 참여 시 수집 항목).
- **사진 격자** `components/shared/SquarePhotoGrid.tsx` — 갤러리 페이지 지난 활동 기록 사진·지난 공모 홍보 사진. 3열(<640 2열), 정사각 칸, contain.
  `MultiImageUpload` 미리보기도 정사각 + contain, 칸 아래 슬롯 `renderBelow`(홍보 사진 설명 입력).
- **여러 장 업로드**: 기록 폼 `onChange` 를 updater 전용으로(연달아 오는 onAdd 가 앞 장을 덮던 결함). 홍보 사진은 여러 장 + 사진별 설명을 차례로 POST
  (중간 실패 시 올라간 만큼 목록에서 빼고 알린다). `GET /galleries/:id` 의 `promoPhotos` 정렬 desc → **asc**(올린 순서).
- **갤러리 홈페이지 탭** (`GalleryDetailPage` + `lib/galleryTabs.ts` + `components/shared/PageTabBar.tsx`) — 소개·모집 중·함께한 작가·지난 전시·리뷰,
  `?tab=`(첫 탭 생략, replace, 모르는 값은 첫 탭). 숨긴 작가는 관리자에게 [숨긴 작가] 상자로 따로(되돌리기 버튼 또렷). e2e `57-gallery-tabs`.
- **서식 있는 글** (2026-09-28) — 갤러리 소개(`detailDesc`)·지난 활동 기록 본문(`GalleryArchive.body`). 편집 `components/shared/RichTextEditor.tsx`(TipTap, lazy
  via `LazyRichTextEditor`) · 보기 `RichText.tsx` · 규칙 `frontend/src/lib/richText.ts` ↔ `backend/src/lib/richText.ts`(허용 목록 거울, 서버 sanitize-html + 화면 DOMPurify).
  `PATCH /galleries/:id/detail` 과 기록 POST/PATCH 가 저장 전에 거르고, 보이는 글자 수로 한도를 본다. 옛 평범한 글은 그대로(줄바꿈).

### 2026-09-28 — Admin [통계] 탭 · 일간 방문자
- 모델 `DailyVisit { day @db.Date(KST), visitorId, userId?, @@unique([day, visitorId]) }` · 마이그레이션 `20260928120000_daily_visit`.
- 기록 `POST /api/visits { visitorId }`(optionalAuth, 204) ← 화면 `lib/visitBeacon.ts useVisitBeacon`(App 맨 위, 하루 한 번 + 신원이 바뀔 때).
- 조회 `GET /api/admin/stats/visitors?days=N` → `{ rows:[{date,members,guests,total}], since }`(`lib/visitStats.ts dailyVisitorStats`, 회원=서로 다른 userId·Admin 제외, 비회원=userId 없는 기기).
- 화면 `components/admin/AdminStatsSection.tsx`(마이페이지 Admin 탭 `stats`) + 계산 `lib/visitStatsView.ts`.

### 2026-10-03 — Admin [통계] 탭 · 비회원 둘러보기 (무엇을 보고 얼마나 머물렀나)
사용자 요청: 광고로 들어온 비회원의 가입이 적은 이유를 보려고. **들어온 경로(광고·검색·이전 사이트)는 남기지 않는다**(사용자 결정) — 들어와서 본 것과 머문 시간만.
- 모델 `GuestVisit { id(화면이 방문마다 만드는 무작위 값), startedAt, lastSeenAt, outcome(LOGIN|SIGNUP)?, leftAt? }` ·
  `GuestPageView { visitId, seq, path, durationMs, @@unique([visitId, seq]) }`(cascade) · 마이그레이션 `20261003200000_guest_activity`. 90일 뒤 지운다.
- 기록 `POST /api/guest-activity { visitId, views:[{seq,path,ms}], outcome?, left? }`(204, 인증 없음 — 계정과 잇지 않는다, `text/plain` 본문도 받는다) ←
  화면 `lib/guestActivity.ts useGuestActivity(isAuthenticated)`(App 맨 위). 기록기 `GuestTracker` 는 시계·저장소·전송을 `deps` 로 받는 상태 기계(테스트가 시계를 돌린다).
  - 방문 = 탭 하나(sessionStorage) · 탭이 열려 있는 한 같은 방문(2026-10-04 — 예전 '30분 쉬면 새 방문'은 띄워 둔 탭의 화면을 '처음 본 화면'에 섞어 없앴다. '보는 중일 수 있음' 표시만 마지막 기록 뒤 30분 기준) · 머문 시간은 보이는 동안만(한 화면 최대 30분) · 0.7초 미만 화면(리다이렉트)은 버림 · 300화면까지.
  - 보내는 때: 화면 이동(5초 묶음) · 가려짐 · `pagehide`(= 떠남 `left`) · 문서 첫 화면 3·15·35초 · bfcache 복귀(`pageshow persisted`)는 같은 화면을 새 순번으로.
  - 로그인하면 LOGIN, 카카오 가입을 마쳤으면 SIGNUP 으로 닫고 멈춘다(`noteGuestSignup` → login). 가입 정보 입력 단계는 `noteGuestStep('/auth/register')`.
  - 로그인한 적 있는 브라우저(`artlink-member-device`)·검색 로봇 UA 는 기록하지 않는다.
- 서버 `lib/guestActivity.ts` — `normalizeGuestPath`(경로 + `tab`·`work` 만) · `recordGuestActivity`(createMany skipDuplicates · 시간은 더 큰 값으로만 ·
  떠남은 **새 화면이 들어오면** 지움) · `pruneGuestActivity`(시간당 한 번) · `guestStats(days)`(요약 · 처음 본 화면 · 많이 본 화면 · 둘러보다 나간 곳 · 최근 방문 40,
  화면 이름과 공모 제목·작가/갤러리 이름은 `guestPageKind` + `resolveRefs` 가 붙인다 — `@주소`는 작가/갤러리를 가른다).
- 조회 `GET /api/admin/stats/guests?days=N`(1~90, Admin). 화면 `AdminStatsSection` 의 `GuestSection` + 글자 `lib/guestStatsView.ts`.
- 요청 한도: 전역 300/15분에서 빼고 별도 300/15분(`index.ts isGuestBeacon`) · 한 요청 화면 10개(`GUEST_MAX_BATCH`, 화면이 10개씩 나눠 보냄) · 본문 16KB · 방문당 300화면.
- 끄개 `GUEST_ACTIVITY=off` — 기록 라우트가 받기만 하고 204(아무것도 안 쓴다). 통계는 그대로.
- 통계는 방문을 2,000개씩 커서로 나눠 읽는다(한 번에 올리면 2만 방문에서 +450MB — 운영 512MB), 최근 5만 방문까지(`capped`), 같은 기간 1분 저장.
- 화면 쪽 기록기는 effect·이벤트·타이머·보내기를 전부 `safely` 로 감싼다(App 맨 위라 던지면 사이트 전체가 죽는다).
- 통계는 **바로 이어진 같은 주소를 한 화면으로 친 뒤에** 센다(`mergeRepeatedViews`, 머문 시간은 더함) — 새로고침이 '화면 둘'로 세어져 '바로 나감'이 빠졌다(2026-10-04).
  첫 방문자의 페이지가 서비스워커 설치 때 7초쯤 저절로 새로고침되던 게 원인이었다(아래 PWA 항목, `lib/swUpdate.ts`).
- 개인정보처리방침 1항(수집 항목)·3항(90일).
- **카카오 인증 뒤 콜백이 다른 탭에서 열린다**(2026-10-04 실서버 기록 `카카오 로그인 → 로그인 → 카카오 로그인 → 가입 정보 입력 → 가입 완료` — 콜백에서 시작한 방문).
  원인은 기록기가 아니라 로그인 흐름: 콜백 탭의 sessionStorage 가 비어 OAuth state 검증이 실패('보안 검증 실패' 2초 → `/login`)했고, 다시 눌러야 가입됐다.
  로그인 뒤 갈 곳(`post_login_redirect`)도 원래 탭에 남아 마이페이지로 떨어졌고, 원래 방문(광고 → 공모 → 로그인)은 '나감'으로 따로 남았다.
  - `frontend/src/lib/oauthState.ts` — state 를 탭(`kakao_state`, 옛 키) + 브라우저(`artlink-oauth-pending`: `[{state, provider, at, returnTo?}]`, 최근 5개 · 30분)에 적고,
    콜백이 `checkOAuthState` 로 맞춘다(한 번 쓰면 양쪽에서 지움). 이 브라우저가 적지 않은 state 는 거절(로그인 CSRF 방어 유지). 다른 탭이면 `returnTo` 를 그 탭에 되살린다.
  - 다른 브라우저(저장소가 다르다)는 못 맞춘다 → `AuthCallbackPage` 의 `elsewhere` 단계: [카카오로 계속하기](사용자 동작으로만 — 자동 재시도 안 함).
  - 카카오로 보내는 길은 `lib/kakaoLogin.ts startKakaoLogin`(+ `components/shared/KakaoLoginButton.tsx`) 하나 — state 저장 → `noteGuestOAuthStart(state)` → 이동.
  - 기록기: `GuestTracker.handoff()` 가 `{id, seq + HANDOFF_SEQ_GAP(20)}` 을 주고 `noteGuestOAuthStart` 가 localStorage `artlink-guest-handoff`(`{state, id, seq, at}`, 30분)에 적는다.
    새 탭의 `load()` 가 `readHandoff`(콜백 주소 + 같은 state 일 때만)로 그 방문을 이어받는다. 같은 탭으로 돌아오면 넘긴 값은 지워진다. 방문 번호는 카카오로 보내지 않는다.
  - 서버 변경 없음(순번이 건너뛰어도 본 순서대로 정렬된다). 재현 하니스 `scratchpad/oauth-newtab/repro.js`(MODE=newtab|otherctx|sametab, ENGINE=webkit, 데모 DB 전용) ·
    COOP 헤더 왕복 실측 `coop.js`(크롬·WebKit 둘 다 sessionStorage 유지 — 원인 아님).
- 테스트: 백엔드 `guest-activity.test.ts`(16) · 프론트 `guestActivity.test.ts`(26) · `oauthState.test.ts`(11) · `swUpdate.test.ts`(3) · e2e `68-guest-activity.spec.ts`(5) ·
  하니스 `scratchpad/guest-activity/browse.js`(실제 브라우저로 비회원 방문, 크롬·WebKit)·`shot.js`·`load.mjs`(부하·용량).


## 공모 흐름 UX 개편 — 등록 · 지원 · 지원자 관리 · 출품 자료 · 정산 (2026-09-29)
> ⚠️ 2026-11-20 개편(맨 아래 「공모 흐름 개편 2」, CLAUDE.md 규칙 88)으로 카드·`OperationBody`·`StatusPanel`·`ArtistOperationPanel` 은 없어졌다. 아래는 그 전 기록 — 말(`flowLabels`)·부품·확인창 규칙은 그대로다.
로컬에서 5단계(공모 등록 → 지원 → 지원자 관리 → 출품 자료 → 정산)를 데스크톱·모바일로 끝까지 밟아 보고 "처음 온 사람이 다음에 뭘 눌러야 하는지 모른다"를
핵심 문제로 잡았다. **백엔드 API·스키마 변경 없음**(화면만). 사용자 결정: DESIGN.md 는 참고하지 않고 이 흐름 화면만, 지원서는 전용 페이지.
- **디자인 언어**(흐름 화면 공통, `components/flow/`): `StatusChip`(neutral·attention·done 셋) · `Notice`(neutral·attention 둘) · `ProgressSteps`(단색, nodes/inline) ·
  `Disclosure`(접힌 구역 · 링크형 한 줄) · `MenuButton`(내려받기 같은 도구 모음) · `FormParts`(`FormSection`·`FormField`) · `DraftNotice`(작성하던 초안).
  카드 `rounded-2xl border`·그림자 없음, 색은 흑백 + 빨강(accent) 하나(지금 할 일·위험), 한 구역에 주 버튼 하나, 탭은 `PageTabBar sticky={false}`.
- **어휘 한 곳** `frontend/src/lib/flowLabels.ts` — `stageOf`(공모 단계 이름·칩), `applicationStatusView`(갤러리: 검토 대기·수락됨·거절 / 작가: 심사 중·선정·미선정),
  `galleryNextTask`·`artistNextTask`(카드의 '지금 할 일' 한 줄과 누르면 열 구역), `SUBMISSION_TERM='출품 자료'`, `ddayText('마감', d)`.
- **[내 공모] 카드**(`MyPage MyExhibitionsSection`): 칩 · '지금 할 일' 줄 · 통계 · 카드 아래 토글 [지원자 N]/[운영](한 번에 하나). 딥링크 `?ex=&panel=applicants|operation`.
- **지원자 관리**(`ApplicantManager`): 줄을 펼쳐 지원서 아래 [수락하기]·[거절](확인창). 일괄 선택은 **검토 대기 줄에만**(수락·거절 탭엔 체크박스 없음).
  초대 코드는 목록 아래 한 줄(`이미 선정한 작가를 초대 코드로 데려오기`)로 접었다.
- **운영**(`OperationBody`): 진행 단계(`StatusPanel`, 모든 단계 전환에 결과를 적은 `ConfirmDialog details`) → 할 일 → 접힌 구역 셋(운영 공지·출품 자료·정산, 현재 단계 것만 펼쳐 시작).
  전용 페이지 머리말은 공모 제목. 정산 확인 현황(`settlement` prop)을 받아 '모두 확인' 을 구분한다.
- **작가 출품 자료**(`MySubmissionSection`): 버튼은 [임시저장]·[갤러리에 제출] 둘, 대표작은 작품 카드의 [☆ 대표작](저장 전에도), 체크리스트 한 줄
  (`lib/submissionChecklist.ts`, 서버 `hasSubmissionContent` 와 같은 기준). 약력·노트가 비면 막지 않고 한 번 묻는다([출품작만 먼저 제출]).
- **정산**(`SettlementSection`): 단계 판매 입력 → 작가 확인 → 정산 완료, 상황별 주 버튼 하나, 갤러리 몫 0% 로 요청하면 확인창, 작가가 모두 확인하면 단계·문구가 '정산 완료 차례'로.
- **지원서 페이지** `pages/ApplyPage.tsx`(`/exhibitions/:id/apply`, 옛 `?apply=1` 은 여기로) — 홈페이지로 미리 채움, 경력·파일 '없음' 체크 없음, 하단 고정 줄이 '남은 것'을 말한다.
- **등록 폼**: 일정 칸을 일어나는 순서대로, 아래 한 줄 요약(`lib/scheduleSummary.ts`), [등록 요청]은 늘 눌리고 빠진 곳으로 데려간다.
- **등록 폼 임시저장**(`lib/formDraft.ts` + `hooks/useFormDraft.ts` + `DraftNotice`) — 갤러리·공모·전시 공통. 만료 없음(예전 24시간),
  저장된 초안이 있으면 폼 위에 [이어서 쓰기]·[새로 쓰기](되묻기), **고르기 전엔 자동저장·[임시저장]·제출 정리 모두 그 칸에 쓰지 않는다**(예전엔 복원 팝업에서 [취소] 후
  입력하면 3초 만에 옛 초안이 덮였다). 칸은 폼마다 하나, 이 브라우저에만.
- **공용 수정**: `ConfirmDialog` 에 `role="dialog"`·`aria-labelledby`, `details`. `PageTabBar` 에 `done`. 카드 `min-w-0`(390px 에서 408~472px 로 밀리던 것).
- **확인용 데이터** `backend/scripts/seed-flow-stages.ts` — 단계마다 공모 하나(승인 대기 ~ 정산 완료, 공모만 진행 둘). 로컬 데모 DB 전용, `--clean`.
- 테스트: 프론트 `flowLabels.test.ts`(28) · `submissionFlow.test.ts`(13) · `hooks/__tests__/useFormDraft.test.ts`(10) · e2e `60-flow-ux.spec.ts`(A~F) ·
  옛 운영 페이지를 열던 `21`·`22`·`24`·`28` 을 새 화면으로 옮겼고 `03`·`15`·`17`·`23`·`33`·`35`·`55` 를 새 조작으로 고쳤다(헬퍼 `openApplicantManager`·`applicantRow`·
  `acceptApplicant`·`cardToggle`·`openSection`·`openGallerySubmissions`·`openArtistExhibition`).

## 작가 로그인 팝업(홈페이지 완성) · 홈 배너 사파리 잘림 (2026-10-01)

### 로그인 팝업 — "홈페이지에 아직 빈 곳이 있어요"
- **왜**: 완성도 안내는 마이페이지에만 있다(당시엔 상자형 체크리스트 `ArtistChecklist` — 2026-10-02 에 [프로필] 탭의 한 줄로 바꿨다). 로그인한 작가가 다른 화면만 보고 나가면
  작품 정보·작가노트가 비어 있다는 걸 알 수 없었다(실서버: 캡션이 전부 빈 작품 76%).
- **구성**
  - `frontend/src/lib/homepageNudge.ts` — 언제 띄우는가(순수 함수 + 저장소 래퍼). `armHomepageNudge`(로그인 시 예약, 작가만·'보지 않기' 기간 제외) ·
    `disarmHomepageNudge` · `snoozeHomepageNudge`(7일) · `nudgePlace(pathname, search)` → `show | wait | done`.
  - `frontend/src/components/shared/HomepageNudge.tsx` — `Layout` 에 한 번. `useSyncExternalStore` 로 예약을 읽고, `['portfolio']` 쿼리(마이페이지와 공유)로
    `computeCompleteness` 를 계산해 **비어 있는 항목만** 보여준다. 모바일은 아래에서 올라오는 시트, sm↑ 는 가운데 카드. ESC·배경 클릭·[나중에]로 닫는다.
  - 예약하는 곳: `LoginPage.enter` · `AuthCallbackPage.handleSuccess`(둘 다 `resolvePostLoginPath` 뒤, `navigate` 앞). 지우는 곳: `authStore.logout`.
- **판정 흐름**: 예약됨 && 작가 && `nudgePlace==='show'` && 포트폴리오를 받아 보니 미완성 && 그 주소에 0.6초 머묾 → 열림.
  `done`(홈페이지 편집 화면) 이거나 받아 보니 완성이면 예약을 지운다. `wait`(지원서·초대 코드·로그인)에서는 예약을 둔 채 기다린다.
- **서버 변경 없음.** 저장은 브라우저에만(sessionStorage 예약 · localStorage '보지 않기').
- 확인: 프론트 `homepageNudge.test.ts`(13) · e2e `61-homepage-nudge.spec.ts` A~D · 로컬 계정 `backend/scripts/seed-nudge-demo.ts`.
- **2026-10-11 — '로그인할 때 한 번' → '하루 첫 방문에 한 번'**(사용자 결정). 로그인이 7일 유지돼, 가입한 주에 돌아온 작가는 팝업을 못 봤다
  (실서버: 사진만 올리고 정보를 비운 초원·박경연 — 둘 다 그 뒤 로그인한 적이 없다). 예약하는 곳이 늘었다 — `HomepageNudge` 마운트 한 번(이미 로그인된 채로 앱을 열 때) ·
  `visibilitychange`(숨겼던 탭으로 돌아올 때). `armHomepageNudge` 가 '오늘(KST) 이미 보여 줬는가'(`artlink-homepage-nudge-seen`)를 보고 건너뛴다.
  보여 주면 · 편집 화면에 와 있으면 · 다 채웠으면 그날을 적는다(`markHomepageNudgeSeen`, 지난 날짜는 버린다). [나중에] = 내일 첫 방문에 다시.
  E2E·하니스의 세션 주입은 `noNudgeEntry`(=보지 않기)로 팝업을 끈다. 확인: `homepageNudge.test.ts`(17) · e2e `61` A(같은 날 다시 로그인해도 안 뜬다 → 다음 날 뜬다) · F(로그인 없이).
- **2026-10-12 사고 — 팝업이 0.5초 만에 지워지고 그날 다시 안 떴다.** 실서버 '초원'(10/8 가입, 로그인 유지)이 10/12 15:54 에 들어와 4시간 머물고 아무것도 저장하지 않았다.
  재현(`scratchpad/homepage-edit/returning-artist.js` — 10/8 판을 서비스워커에 받아 둔 휴대폰이 새 판을 연다): 0.0초 옛 판 → 3.8초 새 판으로 새로고침 →
  **4.4초 팝업 → 4.9초 두 번째 새로고침이 지움**. 팝업이 뜨는 순간 '오늘 봤다'를 적었기 때문에 그날은 끝이었다.
  - 두 번째 새로고침의 원인: 서비스워커를 `/sw.js?v=빌드ID` 로 등록해서, 새 판이 **다른 주소로 같은 워커를 또 설치**했다. → 고정 `/sw.js` + `updateViaCache:'none'`
    (`sw.js` 는 no-store·Cloudflare BYPASS 실측이라 2026-07 의 엣지 캐시 문제는 서버가 막는다). 이번 배포 한 번만은 주소가 바뀌어 두 번째 새로고침이 남는다.
  - '오늘 봤다'는 **사람이 답했을 때만**(`HomepageNudge` 의 `dismiss` — 나중에·배경·ESC·항목·지금 채우기). 답하지 않은 채 사라지면 다음 화면에서 다시 뜬다.
  - 고친 뒤 재현: 옛 판 → 고친 판 = 새로고침 두 번(마지막 주소 변경)이지만 팝업이 다시 떠 10초 뒤에도 그대로 · 고친 판 → 다음 배포 = **새로고침 한 번**, 팝업 유지.
  - ⚠️ E2E 는 개발 서버라 서비스워커가 없다 — 이 종류는 위 하니스로만 잡힌다.
  - 배포 뒤 실서버 점검(`scratchpad/guest-activity/prod-sw-check.mjs` before/after, 비회원·기록 차단): 옛 판 0.3초 → **19.9초** 새 판 → 21.2초 한 번 더(주소 변경, 이번만) →
    이후 열기 1번 · 오류 0. 로컬(3.7초)보다 훨씬 길었다 — 그래서 **이 탭에 예약이 남아 있으면(답하지 않았다) '봤다'가 적혀 있어도 다시 띄운다**(`armHomepageNudge`):
    10-12 판(뜨는 순간 '봤다')이 남은 휴대폰은 옛 판이 20초 동안 팝업을 띄우고 적어 둔 뒤 새 판으로 바뀐다. 재현 4가지(어제 판 무응답/바로 답함·다음 배포·10-8 판) 통과,
    바로 답한 경우 두 번 뜨지 않는다(`ANSWER_EARLY=1`).
  - **18초의 원인과 제거**: 서비스워커는 '페이지 이동은 네트워크'(NetworkOnly)인데 precache 라우트가 `/` 를 `index.html` 로 먼저 잡아 **첫 주소만** 옛 화면이었다.
    새 워커가 precache 95개를 차례로 받은 뒤에야 넘겨받아 새로고침 → 실서버 18초. 고침: `precacheAndRoute(…, { directoryIndex: null, cleanURLs: false })` +
    넘겨받을 때 이미 최신이면 새로고침하지 않음(`lib/swUpdate.ts reloadIfStale`, 서버 `index.html` 의 첫 화면 묶음과 비교). 재현(배포 빌드): 다음 배포 때 `/`·`/exhibitions` 모두
    0.1초에 새 판 · 로드 1번 · 팝업 유지 / 탭을 열어 둔 채 배포 = 새로고침 1번으로 새 판 / 이번 배포(옛 설치 파일)만 마지막으로 옛 화면 → 새로고침. 비용: `/` 를 열 때 index.html 1KB(압축).
    DB·환경 변수·Cloudflare 설정 변경 없음.

### 홈 배너 — 사파리에서 잘리던 사진
- **증상**: 사파리(WebKit)에서 배너 높이가 상한(`max-h-[70vh]`/`md:max-h-[46vh]`)에 걸리면 사진 아래가 잘렸다. 크롬은 정상.
  실측 — PC 사파리 1280×720: 3:1 배너의 77.6% · 아이폰 13 가로 95.7% · 4:5 모바일 이미지 + 아이폰 13 세로 95.3% · 16:9 배너 46~57%.
- **원인**: 트랙 한 요소에 `aspect-ratio` 와 `max-height` 를 함께 걸고 자식을 `height:100%` 로 잡았다. WebKit 은 그 퍼센트를
  max-height 적용 전 높이로 푼다 → 사진 칸이 트랙보다 커져 넘친 만큼 잘린다(`overflow-x:auto` 라 세로 스크롤까지 생겼다).
- **수정**(`HeroSlider.tsx`): 크기 상자(`data-hero-frame`: aspect-ratio + max-h, relative) ▸ 트랙(`absolute inset-0`, 가로 스크롤·`overflow-y-hidden`) ▸
  슬라이드 ▸ `<img className="absolute inset-0 … object-contain">`. 크롬의 배치는 픽셀 단위로 그대로다(128조합 전후 비교).
- **덤**: 제목·설명·바로가기가 모두 비고 슬라이드가 한 장이면 얇은 배너 아래 캡션 줄을 그리지 않는다(빈 색 띠 제거).
- **하니스**: `scratchpad/hero/`(README) — `matrix.js` 가 크롬+WebKit × 화면 8 × 슬라이드 구성 8 을 잰다. `setup-webkit.sh` 는 WebKit 을 sudo 없이 띄운다.
  회귀: 프론트 `heroSlider.test.ts`(4, 구조 고정) · e2e `61` E(크롬).


## 작가 홈페이지 편집 화면 개편 · 운영자 링크 (2026-10-02)

### 홈페이지 편집 화면 — 묶음 다섯, 작품이 첫 화면
- **왜**: 새 작가 계정으로 가입 직후부터 밟아 보니(PC 1280 · 아이폰 13 · 픽셀 7) 첫 화면에 작품 올리기가 없고(업로드 칸이 PC 2,518px · 모바일 2,747px 아래,
  앞에 입력칸 8·버튼 33개), 모바일은 [저장] 바가 하단 탭바 밑에 깔려 페이지 맨 끝에서만 보였고, 약력을 안 쓰면 한 줄 소개조차 저장되지 않았다(서버는 요구하지 않는다).
  실서버 복제본 집계: 작가 97명 중 작품 0점 50명 · 작품 있는 47명 중 작품 정보가 전부 빈 작가 38명 · 작가노트 8명 · 올린 작품이 전부 '비공개'라 [작가] 탭에 없는 작가 16명.
- **사용자 결정**: 편집 화면은 묶음(탭) · [작가] 탭 노출은 기본 꺼짐 유지 + 올린 직후 한 번 묻기 · 작품 정보는 지금의 창 + [저장하고 다음 작품] · 공개 홈페이지의 주인 화면은 지금처럼.
- **구성** (`frontend/src/components/homepage-edit/`, 옛 `MyPage.tsx PortfolioSection`·`PortfolioImageGrid` 를 대체 — MyPage 5,222 → 4,530행)
  - `HomepageEditor.tsx` — 머리(제목·[내 홈페이지 보기]·주소 복사) → 완성도 한 줄(남은 항목 칩, 누르면 그 자리로) → 묶음 탭 `PageTabBar`(sticky, 채운 묶음 ✓)
    → 묶음 + 넓은 화면(lg↑)은 오른쪽 미리보기 → 저장 바. 폼 값(약력·작가노트·한 줄 소개·경력·파일·시리즈 소개·스타일·주소)은 전부 여기서 든다.
  - `WorksSection.tsx` — 올리기(0점이면 큰 구역, 있으면 한 줄) · '지금 할 일'(정보 없는 작품 N점) · "방금 올린 N점을 [작가] 탭에도 소개할까요" · 격자.
    전부 **누르는 즉시 저장**. 묶음을 바꿔도 떼어 내지 않고 `hidden` 으로 감춘다(올리는 중 상태 보존) + `memo`.
  - `sections.tsx` — `IntroSection`(한 줄 소개·작가노트·시리즈 소개) · `CvSection`(약력 글 + 항목별 경력, 하나만 써도 된다) · `FileSection` · `StyleSection`(주소·대표작·색·글꼴).
  - `PreviewSheet.tsx` — 좁은 화면의 미리보기(전체 화면 시트, 저장 전 값 그대로).
  - `components/shared/ArtworkMetaModal.tsx` — 캡션 미리보기(`museumCaption`) · 칸 순서 = 캡션 순서 · '선택' 구분 · 전에 쓴 재료·연도 칩 · [저장하고 다음 작품].
    Enter 는 다음 칸(저장이 아니다), 마지막 칸에서만 주 버튼(마우스·키보드 화면), Ctrl/⌘+Enter 는 어디서든 주 버튼.
  - **다 올리면 방금 올린 첫 작품의 정보 창이 바로 열린다**(2026-10-11, 사용자 결정). 실서버 10/4~10/10 가입 작가 중 사진을 올린 넷 가운데
    셋이 정보를 비웠다 — 초원(31점)·박경연(6점)은 올린 직후 첫 화면에 "작품 N점에 정보가 없어요" 가 보였는데도(로컬 재현 PC·아이폰)
    작가노트를 붙여 넣고 저장한 뒤 다시 오지 않았다. 창 머리말 "방금 올린 N점 — 작품명·크기를 넣으면 홈페이지 작품 아래에 나와요",
    [취소] 대신 [나중에 하기](닫으면 화면 그대로). 이때는 "올렸어요" 알림을 띄우지 않는다(휴대폰에서 알림이 머리말을 덮었다).
    ⚠️ 올리기가 끝날 때 **다른 묶음에서 글을 쓰는 중이면 열지 않는다**(`WorksSection` 의 `active`, 끝난 시점 값을 ref 로 읽는다). 회귀 e2e `62` B3.
  - `components/shared/HomepageAddressField.tsx` — 주소(@) 칸. 프로필 탭과 [꾸미기] 가 같은 부품.
  - `components/flow/TaskLine.tsx` — '지금 할 일' 한 줄(MyPage 에서 꺼내 공용으로).
- **순수 함수** `frontend/src/lib/homepageEdit.ts` — `EDIT_SECTIONS` · `editHref(section, {focus, info})` · `resolveEditEntry(search)` · `editSectionForTab(tab)` ·
  `sectionDone` · `previewTabFor` · `uncaptionedCount` · `nextUncaptionedId` · `recentValues` · `tileLabel`. `lib/completeness.ts` 는 링크를 `editHref` 로 만들고,
  약력은 **약력 글 또는 항목별 경력**이 있으면 완료, 칩용 짧은 이름 `short` 를 갖는다.
- **저장**: 글·꾸미기·주소는 저장 바 하나(`PUT /auth/me/handle`(바뀌었을 때만) → `PUT /portfolio`). designConfig 는 스타일을 건드렸을 때만(`themeSavePatch`, 규칙 49).
  저장하면 공개 홈페이지의 그 묶음 탭으로 가고(규칙 31), 거기서 [수정] 을 누르면 같은 묶음으로 돌아온다. 고친 게 없으면 [저장] 대신 [내 홈페이지 보기].
  바는 모바일에서 하단 탭바 위(`bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] lg:bottom-0 z-30`), 한 줄.
- **서버**: `PUT /api/portfolio/images/explore { ids, show }` 신설 — 내 작품만(남의 id 가 섞이면 404), `updateMany`, 멱등. "N점 소개"를 토글 N번으로 하지 않는다(규칙 46 의 취지).
  토글(`PATCH /portfolio/images/:id/explore`)은 그대로 남아 있다. 스키마 변경 없음.
- **라벨**: '공개/비공개' → '작가 탭에도/홈페이지에만'. 그 단추가 정하는 건 [작가] 탭·홈 화면 노출뿐이고, 작품은 올리는 순간 내 홈페이지에 보인다(비로그인 실측 4/4).
- **주변**: 공개 홈페이지의 [수정] 은 보던 탭의 묶음으로(`editSectionForTab`) · 빈 홈페이지는 주인에게 [작품 올리기] · 사이드바 [포트폴리오] 옆에 'PDF 만들기' ·
  로그인 팝업의 항목이 그 묶음·그 칸으로(`focus=`) · MyPage 는 이 탭에서 프로필 카드·가로 탭바를 그리지 않는다.
- **완성도 안내**(같은 날 로컬 확인 중 사용자 지적 → 결정): 상자형 체크리스트(`ArtistChecklist` — 진행 막대 + 5칸 목록, 프로필·포트폴리오·ArtLook 세 탭 위)를 없앴다.
  입력 유도는 로그인 팝업이 맡고, 마이페이지에는 **[프로필] 탭에만 한 줄**(`components/shared/ArtistHomepageLine.tsx`)이 남는다 —
  작품이 있으면 `CompletenessLine`("N/5 완료 · 남은 것" + 남은 항목 칩, 편집 화면의 줄과 같은 부품. 여기선 칩이 링크),
  0점이면 `TaskLine`("아직 올린 작품이 없어요 → 작품 올리기", `to` prop 을 새로 받는다). `completeness.ts` 의 `why`(상자의 툴팁)는 쓰는 곳이 없어져 뺐다.
- **문구**: [소개] 묶음 작가노트 칸 설명 → "홈페이지 [작가노트] 탭에 나옵니다. 작업물과 작가님에 대한 이야기를 채워주세요."(사용자 문구).
- **확인**: 프론트 `homepageEdit.test.ts`(21) · `homepageEditor.test.ts`(22, 소스 가드) · `completeness.test.ts`(7) · 백엔드 `portfolio-artwork.test.ts`(일괄 노출 5 + 약력 없이 저장 1) ·
  e2e `62-homepage-editor.spec.ts`(18, A~G) · `10`·`25`·`30`·`32`·`53`·`54`·`61` 을 새 화면으로(헬퍼 `openHomepageEditor`·`openEditSection`·`editSectionTab`·`editorSave`·`previewTab`) ·
  하니스 `scratchpad/homepage-edit/walk.js`(크롬+WebKit × 7화면 × 18항목 = 252 확인, README).

### 운영자 링크 — 역할마다 다른 '일터'
- **증상**(2026-10-02 신고): 관리자가 [운영 조회] → [운영 페이지] → [지원자 보기] 를 누르면 프로필(닉네임 입력 칸)이 떴다.
- **원인**: 운영 화면(`OperationPage`)의 [← 내 공모]·[지원자 보기]·할 일 버튼이 전부 갤러리 전용 탭 주소(`/mypage?tab=my-exhibitions…`)였다. 관리자에겐 그 탭이 없어
  `resolveTab` 이 프로필로 폴백했다. 2026-09-29 개편 전의 [내 공모 운영] 버튼도 같은 주소라 관리자에겐 그 전부터 그랬다.
  **갤러리는 영향이 없었다**(자기 공모·종료된 공모·위임받은 아트링크 주최 공모 × PC·모바일을 고치기 전후로 눌러 확인) — 그 탭이 자기 일터라서다.
- **수정**: `frontend/src/lib/operationLinks.ts operatorWorkspace(role, hostType, exhibitionId)` 가 역할에 맞는 주소·이름을 준다 —
  갤러리 → [내 공모] 그 카드(지원자 탭) / 관리자·아트링크 주최 → [주최 공모] 그 카드(지원자 관리 열림) / 관리자·갤러리 주최 → [운영 조회] 그 공모(조회 전용).
  `OperationAccess.hostType`(서버는 원래 내려주고 있었다)으로 가른다. `HostedExhibitionsSection`·`OvExhibitions` 가 `?ex=&panel=` 딥링크를 받는다.
- **안전망**: `lib/myPageMenu.ts aliasTab` — 관리자가 갤러리의 `tab=my-exhibitions` 주소로 들어오면 [운영 조회] 로(주소도 고쳐 쓴다, `ex` 유지).
- **확인**: 프론트 `operationLinks.test.ts`(20 — 여러 역할이 들어오는 화면에 역할 전용 탭 주소를 손으로 적지 못하게 소스를 훑는다) · e2e `63-operator-links.spec.ts`(8).

## 포트폴리오 만들기(PDF) 화면 개편 (2026-10-03)

> ⚠️ 2026-11-30 리뷰 뒤 바뀐 것(배치 레시피 · 글자 폭 표 · 캡션·연락처 자리 · 쪽 줄/한눈에 · 쪽에서 바로 고치기 · 처음 디자인)은 맨 아래 「포트폴리오 제작 리뷰 후속」이 먼저다.

### 왜
마이페이지 [포트폴리오] 탭을 새 작가 계정으로 밟아 봤다(2026-10-02 조사, PC·아이폰·픽셀 · 크롬+WebKit).
- 첫 화면에 결과물도 저장 버튼도 없었다 — 프로필 카드 아래로 제목 y409 · [PDF 저장] y856 · 미리보기 y894(PC 1280×800), 휴대폰 미리보기 y1375.
- 설정 묶음은 안쪽 스크롤 상자(PC 420px · SE 188px)에 1,126px 내용 · 다 펴면 누를 것 68개 · 글자의 47% 가 11px 이하.
- [PDF 저장] 은 인쇄 창을 열었고(대상 바꾸기 안내는 11px 회색), 인쇄가 막힌 브라우저에서도 성공 토스트가 떴다.
- 표지 이름은 닉네임 우선, 마지막 장엔 전화번호까지 자동으로 실렸고 끄는 곳도 알림도 없었다.
- 탭을 열면 원본 사진을 받았다(8점 5.7MB · 30점 23.5MB). 실서버: 작품 있는 작가 47명 중 디자인을 바꿔 본 사람 1명 · 버전 0개.

### 사용자 결정 (계획 8 + 로컬 검토 뒤 7)
미리보기 중심 한 화면 · 바로 내려받기가 기본 · 이름은 작가가 고르게(기본 실명) · 연락처 항목별(기본 전부 켬) · 만든 PDF 는 저장할 때 '홈페이지에도 올리기'(기본 꺼짐) ·
버전 → [작품 고르기]/구성 · 알리는 곳 = 지원서 파일 칸 + 홈페이지 편집 저장 직후 · PDF 저장 횟수 기록.
로컬 검토 뒤: '내용 고치기' → '작품·글 추가·수정' · 설명 줄 삭제 · 편집이 처음부터 보이게(PC 패널 열림 / 휴대폰 탭 줄) · '작품 쪽' → '작품' ·
용지를 맨 위에 따로 · [약력] 탭 신설 · 한 탭의 옵션은 그 쪽만(색·글꼴만 공통) · 디자인 6종 다 보이게(설명 없음, 휴대폰 3×2).

### 구성 (`frontend/src/components/portfolio-maker/`)
| 파일 | 하는 일 |
|---|---|
| `PortfolioMaker.tsx` | 조회·빈 화면(`PortfolioMaker`) + 화면 본체(`MakerScreen`): 머리(제목·[+ 작품·글 추가·수정]·`PaperPicker`·상태·할 일·구성 고르기) → `DesignRow` → `BookPreview` + `CustomizePanel` → `MakerBar` → 창들 |
| `DesignRow.tsx` | 디자인 6종(추천을 앞에) — 표지를 이 작가의 작품으로 실제로 그린 카드, 지금 용지로. ✓ 는 `directionMatches`. [되돌리기] |
| `BookPreview.tsx` | 쪽 목록(t800, `previewScale`), 쪽 클릭 = 크게 보기, 표지·마지막 장에 [고치기], `PAGE_LABEL_H`·`tailRoom` |
| `PageViewer.tsx` | 크게 보기(원본 사진, 맞춤/크게, ← →, Esc) |
| `CustomizePanel.tsx` + `customizeTabs.tsx` | 편집 탭 다섯(`CoverTab`·`WorksTab`·`CvTab`·`StyleTab`·`InfoTab`). PC 오른쪽 패널(보이는 띠에 높이 맞춤) / 휴대폰 시트(52%, 뒤 화면 안 잠금). 탭별 [처음 상태로] + 되돌리기 |
| `MakerBar.tsx` | 아래 바 — 휴대폰 탭 줄 + [작품 고르기]·저장 상태·[PDF 저장] (PC 는 [꾸미기]) |
| `SaveDialog.tsx` | 저장 창 — 이렇게 실립니다 · 홈페이지에도 올리기 · [PDF 내려받기] · 다른 형식(인쇄·PPT) · 진행/결과/다음 할 일 · 인앱 브라우저 안내 |
| `WorkPicker.tsx` | 작품 고르기(구성) — "N점 · 약 M쪽", 이름, 44px 화살표, 구성 지우기 |
| `ScaledPage.tsx` | 쪽 HTML 축소 렌더(썸네일 없으면 원본으로 되돌림) · `PageMock` |
| `useDesignAutosave.ts` | 0.8초 디바운스 · 줄 세운 저장 · 떠날 때 flush · 지워진 구성(404) → `onGone` |

순수 함수 `lib/portfolioMaker.ts`: `CUSTOMIZE_TABS`·`TAB_KEYS`·`resetTab`·`pageIndexForTab`·`customizeTabForPage`·`PAPER_OPTIONS`·`cvItems`·`printedInfo`·`applyDirection`·
`directionMatches`·`previewScale`·`EXPORT_LADDER`/`pickStep`·`isDefaultSelection`·`nextSelectionName`·`inAppBrowserName`·`pdfHintDismissed`.
훅 `hooks/useEscapeKey.ts`(맨 위의 것 하나만 닫기) · `useElementWidth.ts` · `useViewport.ts`.

### 엔진 (`lib/portfolioFormats.ts`)
- `PdfDesign` 새 키: `nameSource` · `contact` · `contactPhoto` · `worksProseAlign` · `cvShow` · `cvPosition` · `cvColumns` · `cvEnglish`. 옛 저장값은 기본값(실명·전부 켬·작품 뒤·자동·영문 켬),
  `worksProseAlign`/`contactPhoto` 는 옛 `proseAlign`/`artistPhoto` 를 물려받는다.
- `portfolioName(user, source)` 하나로 문서 이름 · `contactRows`/`hasContactPage` · `cvContent`(약력 쪽에 실을 것 — 만들지 말지와 그리기가 같은 판정) ·
  작품 쪽은 `worksTheme`(proseAlign = worksProseAlign)로 그린다 · 작가노트 쪽은 `part: 'statement'`.
- `buildPortfolioPages(…, { preview: true })` — 사진을 t800 썸네일로(`data-full` 에 원본), 배치는 PDF 와 같다.
- 순서: 표지 → 작가노트 → (약력, 작품 앞일 때) → 시리즈·작품 → 작품 목록 → (약력, 기본) → 연락처.

### 저장 (`lib/portfolioExport.ts`)
- `exportPortfolioPdf(book, design, {budget=9.4MB, onProgress})`: 사진 미리 받기(`prefetchImages`·`recoverFailed`) → 쪽마다 html2canvas 한 번(≈240dpi, JPEG 0.9,
  `ignoreElements` 로 앱 DOM 복제 생략) → 예산을 넘으면 0단계 JPEG 를 `pickStep` 단계로 다시 압축(쪽을 다시 그리지 않는다) → jsPDF.
  실측: 12점 11쪽 크롬 5.8초 5.7MB · WebKit 8.7초 6.0MB · 30점 12쪽 휴대폰(CPU 4배 느리게) 19.4초.
- `uploadPortfolioPdf` → `POST /upload/file` · `setHomepagePortfolioFile` → `PUT /portfolio/file` · `logExport` → `POST /portfolio/exports`(실패해도 조용히).

### 서버
- `PUT /api/portfolio/design { designConfig }` — 디자인만(전체 교체 경로가 다른 탭의 글을 되돌리던 것). 형태가 깨지면 400, null 을 명시하면 비운다.
- `PUT /api/portfolio/file { portfolioFileUrl }` — 우리 저장소 주소만. `PUT /api/portfolio` 는 `portfolioFileUrl` 을 **보냈을 때만** 바꾼다.
  옛 파일은 `deletePortfolioFileIfUnused` — `Application.portfolioFileUrl` 이 가리키면 지우지 않는다(지원서가 그 주소를 복사해 들고 있다).
- `POST /api/portfolio/exports`(작가만, 204) + `GET /api/admin/stats/portfolio-exports?days=N`(Admin) — `lib/exportStats.ts`, 모델 `PortfolioExport`
  (마이그레이션 `20261003120000_portfolio_export`). 하루 100줄 상한.
- `lib/keyLock.ts withKeyLock(ns, key, fn)` — Postgres 트랜잭션 advisory lock 으로 '세고 나서 만들기'를 줄 세운다. 구성 12개(key=portfolioId)·저장 기록 100줄(key=userId).
  신뢰성 검사에서 동시 5개 → 14개, 26개씩 5번 → 104줄이 나와 넣었다.

### 알리는 곳 · 통계
- `ApplyPage` 포트폴리오 파일 칸(파일 없을 때) — [PDF 만들기] 새 탭 + [홈페이지에 올린 파일 불러오기].
- `PortfolioPage` — 홈페이지 편집 저장 직후(`location.state.savedHomepage`) 주인·작품 3점 이상이면 한 줄, 닫거나 PDF 를 저장하면 다시 안 뜬다(localStorage).
- `AdminStatsSection` — '포트폴리오 PDF 저장' 섹션(KPI · 날짜별 막대 · 표), 기간 버튼은 방문자와 공용.

### 검증
- 프론트 `portfolioMaker.test.ts` · `portfolioMakerScreen.test.ts` · `portfolioFormats.test.ts`「약력 탭 · 쪽마다 따로」 · `visitStats.test.ts`(저장 요약) · `boothKit.test.ts`.
- 백엔드 `portfolio-export.test.ts`(디자인만 · 파일 · 기록 · 통계 · 동시 상한) · `portfolio-versions.test.ts`(동시 12개).
- e2e `64-portfolio-maker.spec.ts`(18) · `65-portfolio-maker-reliability.spec.ts`(13 — 빠른 연속 변경 · 저장 실패와 복구 · 떠날 때 flush · 탭 둘 · 연속 저장과 메모리 ·
  홈페이지 3번 올리기 · 구성 동시 생성 · 30점 · 기록 상한 · 지워진 구성 · 휴대폰 창 반복 · 창 크기 변경).
- 하니스 `scratchpad/portfolio-maker/`(walk.js 크롬+WebKit 8화면 · export.js · shrink.js · shot.js, README).

## 공모 흐름 점검 후속 — 버그·보안 (2026-10-03)

### 왜
공모 등록 → 지원 → 지원자 관리 → 출품 자료 → 전시 → 정산 → 종료를 PC·모바일 × 작가·갤러리로 끝까지 밟고(데모 DB, 크롬+WebKit), 실서버 복제본(9/13)으로 숫자를 대조했다.
보고서 `scratchpad/flow-audit-2026-10-03.md`(P1 5 · P2 12 · P3 · 보안 S1~S12), 하니스 `scratchpad/flow-audit/`. 계획 `~/.claude/plans/flow-fixes-2026-10.md`.
**DB 스키마 변경 없음 · Render 환경 변수 추가 없음.**

### 사용자 결정
수락 작가가 생기면 갤러리가 직접 못 지운다 → **관리자에게 삭제 요청**(승인 관리) · 정원이 차면 **갤러리에게만** 알린다 · **모집 인원은 갤러리가 직접** 고친다(날짜는 1:1 문의) ·
지원서·출품 자료 약력 **5항목** · 비밀번호 가입·로그인 API 는 **운영에서 닫는다** · 한 번에 배포 · 공모 상세의 **따라오는 [지원하기]** · **전시 종료 뒤 수락·거절 잠금** ·
미선정 알림은 `"<공모명>" 지원 결과가 나왔어요.` 까지만. 넣지 않은 것: 정산 수락 확인창 · 닉네임 작가 실명 빼기.

### 서버
| 무엇 | 어디 | 규칙 |
|---|---|---|
| 삭제 규칙 | `lib/deletion.ts` | 공모 = 수락 작가 · 판매 · 정산 기록이 있으면 갤러리 직접 삭제 불가(관리자는 가능). 갤러리 = 그런 공모가 있거나 아트링크 주최 공모의 주관이면 불가. 삭제 본체 `deleteExhibitionWithNotice`/`deleteGalleryWithNotice` 를 세 경로(직접 · 갤러리 삭제 · 요청 승인)가 같이 쓰고, 지원·참여 작가에게 `EXHIBITION_DELETED` 알림 |
| 삭제 요청 | `routes/approval.ts` | `ApprovalRequest` 유형 `EXHIBITION_DELETE`·`GALLERY_DELETE`, `changes={reason,title}`. `POST /approvals/delete-request`(갤러리 · 본인 소유 · 사유 5~1000자 · 같은 대상 대기 중 하나 — `withKeyLock`) · `GET /approvals/my-delete-requests` · `DELETE /approvals/delete-request/:id`(취소) · `PATCH /approvals/delete-request/:id`(관리자 승인 = 삭제 / 거절 = 사유 필수). `GET /approvals` 가 대상 요약을 붙인다. `GET /exhibitions|galleries/:id/delete-check` |
| 모집 인원 | `PATCH /exhibitions/:id/capacity` | 1~1000(`CAPACITY_MAX`) · 갤러리 주최 = 그 갤러리, 아트링크 주최 = 관리자만(403) · 전시 종료 전까지 · `withSeatLock` 안에서 수락 수보다 적게는 400 |
| 종료 뒤 결정 잠금 | `PATCH /:id/applications/:appId` | `ended` 면 갤러리는 400(관리자 예외, 개발자 도구 '수락 되돌리기' 는 그대로) |
| 종료 되돌리기 | `operation.ts` lifecycle | `ended:false` 는 판매나 정산 확인 요청이 있으면 400(관리자 예외). [대신 입력] 도 판매 기록이 있는 작가는 막는다 |
| 출품 자료 모양 | `lib/submissionSchema.ts` | 쓸 때 `parseSubmissionBody`(작품 ≤100 · 칸 길이 · 사진은 `ownFileUrl` · 모르는 키 제거, **키 순서 유지·기본값 없음** — 화면의 미저장 판정이 JSON 비교라서), 읽을 때 `readArtworkList`·`readCv`·`readNote`(틀린 모양은 건너뛴다, 던지지 않는다). 키는 프론트 타입과 대조(`submission-schema.test.ts`) |
| 정산 입력 | `operation.ts` settlement | 판매가 1~20억 · 작품 번호가 그 작가의 출품 목록 안 · 같은 작품 두 번 400 |
| 날짜 | `assertExhibitionDates` | 시작 ≤ 마감 · 지난 마감일 400 · 전시 시작 ≤ 종료 · 마감 ≤ 전시 시작(공모만 진행도 공모 기간은 본다). 지원은 공모 시작일 전 400("N월 N일부터 지원을 받아요") |
| 길이·범위 | 공모 zod · 공지 · 이의 · DM · 지원서 | 제목 ≤100 · 소개 ≤20000 · 지역 enum · 공지 제목 100/본문 5000 · 이의 1000 · DM 2000 · 약력 5000 · 큰 수가 500 대신 400 |
| 주소 | `lib/safeUrl.ts ownFileUrl` | 우리 저장소(`/uploads/`·`/demo-art/`·`/images/` 또는 `matchR2Base`)만. `safeFileUrl` 은 `//`·`/\` 거절. 지원서 사진·파일 · 공모 포스터·사진 · 홍보 사진 · 출품 자료 · 작가 홈페이지 작품·파일에 적용(프로필 사진·대화 첨부는 `safeFileUrl` 그대로) |
| 공개 응답 | `lib/sanitize.ts` | `maskGallery` 가 `hiddenArtistIds` 를 뺀다. `maskExhibition` — 운영자·관리자가 아니면 `cardFeeRate`·`settlementRequestedAt`·`rejectReason` 을 뺀다(목록·상세·갤러리 상세의 공모) |
| 보안 헤더 | `index.ts` helmet 8 | X-Frame-Options SAMEORIGIN + `frame-ancestors 'self'` · HSTS(운영만, 180일) · nosniff · Referrer-Policy · COOP `same-origin-allow-popups` · CORP `cross-origin` · `x-powered-by` 끔. **CSP 전체는 안 했다** |
| 비밀번호 인증 | `routes/auth.ts` | 운영(`NODE_ENV=production`)에서 `/signup`·`/login` 404 — `ENABLE_PASSWORD_AUTH=true` 면 다시 열린다. 실서버 회원 103명 전원 카카오 |
| 인증 한도 | `index.ts` | 15분 30회는 로그인·가입 POST 에만(`isSignInAttempt`). `/auth/me`·중복 확인은 전역 한도 |
| 업로드 | `routes/upload.ts` | `/upload/images`(여러 장, 화면 미사용) 삭제 · `uploadSlot` 동시 3개(대기 30, 넘치면 503) |
| 알림 문구 | `exhibition.ts` | 선정 `"<공모명>"에 선정되었어요. [내 전시]에서 출품 자료를 제출해 주세요.`(공모만 진행은 앞 문장만) · 미선정 `"<공모명>" 지원 결과가 나왔어요.` · 링크는 그 전시를 연 [내 전시] |
| 내 정산 답 | `GET /exhibitions/my-applications` | `mySettlementStatus`(PENDING·APPROVED·ISSUE) |
| 의존성 | `npm audit fix`(호환 범위) | backend 운영 의존성 0건(multer 2.4 · sharp 0.35.5 · path-to-regexp 8.4 · qs 6.16 …, Prisma 5.22 그대로). frontend axios 1.20 · react-router 7.18 · vite 7.3.6. 남은 것: `pptxgenjs → image-size` 1건(상위가 고쳐야 한다 — PPT 내보내기에서 사용자 자신의 이미지를 읽을 때만) |

### 화면
- **경로가 바뀌면 맨 위로** `components/layout/ScrollToTop.tsx` — 라우터 안·App 앞, POP·같은 경로(쿼리·해시)는 건드리지 않는다. **`useLayoutEffect`**(useEffect 면 첫 프레임이 옛 위치로 그려졌다).
- **저장 전 입력 지키기** `hooks/useUnsavedChanges.ts` 의 `confirmDiscardUnsaved()` — 페이지 이동만 막던 경고를 화면 안 동작(카드 접기·다른 카드·탭·카드 제목 이동)에도.
  갤러리 카드의 [지원자]↔[운영] 은 한 번 연 패널을 `hidden` 으로 남긴다. 정산 입력에도 이탈 경고(`SettlementSection`).
- **모바일 토스트는 위쪽** `components/layout/AppToaster.tsx`(lg 미만 top-center, 상단바 아래) — 하단 저장 줄의 버튼을 가렸다.
- **공모 상세** — 따라오는 [지원하기]/[간편 지원]/[로그인하고 지원하기] 줄(`data-apply-bar`, 바깥 래퍼의 자식이라 첫 화면부터 붙는다, 휴대폰은 탭바 위.
  비회원에겐 버튼 아래 "작가 회원은 아트링크의 모든 서비스를 무료로 이용해요" 한 줄 — `data-apply-sub`, 2026-10-04) ·
  시작 전이면 날짜만 · 홍보 사진 `SquarePhotoGrid` · 삭제는 `checkDeletable` → 직접 확인창 또는 삭제 요청 창.
- **지원자 관리** `ApplicantManager` — `recruitOnly`(출품 자료를 말하지 않는다) · `ended`(결정 잠금 + 한 줄, 체크박스·일괄·초대 코드 줄 없음) ·
  `capacityEditable` → [모집 인원 변경](`CapacityEditor`). 호출: [내 공모] 카드(아트링크 주최면 고칠 수 없음) · 관리자 [주최 공모].
- **삭제 요청** `components/shared/DeleteRequest.tsx` — `checkDeletable` · `DeleteRequestDialog`(사유 5자 이상) · `useMyDeleteRequests` · `DeleteRequestLine`([요청 취소] · 반려 사유).
  [내 공모] 카드 · [내 갤러리] · 공모 상세. 관리자 [승인 관리]에 '공모/갤러리 삭제 요청'(요청자 · 사유 · 지워질 것) → [삭제 승인](확인창) / [거절](사유).
- **할 일** `lib/flowLabels.ts` — 갤러리: 모집 중인데 수락 ≥ 정원이면 "정원(N명)이 찼어요. 모집을 마감하세요 · 검토 대기 M명" ·
  작가: 정산에 `APPROVED` 면 할 일 없음, `ISSUE` 면 "이의를 전달했어요. 갤러리의 수정을 기다리고 있어요"(회색). `ArtistOperationPanel` 의 '확인 필요' 도 같은 기준.
- **운영 화면** `OperationBody` — 전시 종료로 바뀐 순간 정산 구역을 펼치고 그 자리로 · 할 일 문장이 실제 판매 건수·정원을 본다 · `<main>` 중첩 제거.
  `StatusPanel` — 판매·정산을 시작했으면 [이전 단계로] 대신 이유 한 줄(`data-undo-blocked`), 전시 기간 전 [전시 종료]에 날짜 경고.
- **[내 전시]** — 첫 탭은 지원·초대 두 목록이 다 온 뒤에 정한다 · [닫기]·다른 카드·탭 전환은 미저장 확인 · 카드 제목·토글 44px.
- **약력 5항목** — 지원서 `CareerEditor categories={PORTFOLIO_CATEGORIES}` 로 다섯을 그리고 보낸다. 출품 자료 약력 항목은 `lib/submissionChecklist.ts CV_SECTIONS` **한 곳**
  (편집기·읽기·약력 PDF·인쇄·옛 운영 화면, 예전엔 네 군데 복사본에 학력이 없었다). [홈페이지에서 불러오기]도 학력을 가져온다.
- **등록 폼** — 모집 인원 1~1000 검사(`capacityError`) · `validateExhibitionDates` 가 공모만 진행도 보고 지난 마감일을 막는다 · 확인창 "승인 뒤에는 공고 소개·포스터·추가 질문·모집 인원을 고칠 수 있어요. 날짜를 바꿔야 하면 1:1 문의로 알려 주세요."
- **용어** — '작가 자료(제출) 마감일' → **'출품 자료 제출 마감일'**(폼·상세·서버 문구·일정 칩 '출품 자료 마감').

### 검증
- 백엔드 `flow-fixes.test.ts`(40) · `lib/__tests__/submission-schema.test.ts`(7) · 외부 이미지 주소를 쓰던 픽스처 16파일을 `/uploads/` 로.
- 프론트 `flowFixes.test.ts`(13, 순수 함수 + 소스 가드) · `flowLabels.test.ts`(정원 · 정산 답) · 날짜 검증 테스트는 2099 년 날짜로.
- e2e `66-flow-fixes.spec.ts`(11 — 맨 위에서 열림 · 휴대폰 따라오는 버튼 hit-test · 시작 전 · 5항목이 갤러리까지 · 정산/출품 자료 미저장 확인 · 종료 되돌리기 400 · 삭제 요청 → 승인 → 알림 ·
  모집 인원 변경 → 수락 · 종료 뒤 잠금 · 정산 답한 뒤). 헬퍼 `applyToExhibition` 의 작품 사진을 `/uploads/e2e-artwork.jpg` 로, 공모 픽스처의 지역 `'서울'` → `'SEOUL'`.

### 2026-10-03 추가 — 지원 안내 문구 정리 · 공모·전시 소개 서식 있는 글 (사용자 요청)
- **지원 줄·지원서 문구 삭제** — 공모 상세 따라오는 줄의 '홈페이지에 적은 약력·작품으로 지원서가 미리 채워져요'(버튼만 남김), 지원서 하단 줄의
  '남은 것 · …'/'다 채웠어요 …'(버튼만, 휴대폰에선 줄을 채움), 약력 칸 설명. 빈 칸 안내는 [지원하기]를 누를 때 토스트 + 빨간 칸 + 그 칸으로 이동.
- **공모 소개·전시 소개 = 서식 있는 글** — 갤러리 소개(2026-09-28)와 같은 TipTap 편집기·같은 허용 목록.
  - 서버: `lib/richText.ts richField(input, {label, maxText, required, emptyMessage})` — 저장 경로 다섯(공모 등록 · 아트링크 주최 등록 · `PATCH /exhibitions/:id/description` ·
    `POST/PATCH /shows` · `POST /approvals/edit-request` 의 소개 칸)이 전부 탄다. 한도는 보이는 글자 2만 자(zod 는 HTML 원문을 넉넉히만 본다).
    `richTextPlain` 은 문단 경계에 띄어쓰기를 넣고 벗긴다 → 검색엔진·공유 미리보기 설명(`seoMeta.ts`).
  - 화면: 공모 상세·전시 상세(보기 `RichText`, [수정] `LazyRichTextEditor`, 실패 시 서버 문구), 등록 폼 셋(갤러리 공모 · 아트링크 주최 공모 · 전시 —
    `richTextLength` 로 빈 글 판정, 함수형 `setForm`), 관리자 [승인 관리](`RichText`), 단체전 도록(`richToText` — 문단·목록 줄바꿈).
  - `RichTextEditor` 가 바깥 값 변경을 따라간다(`lastEmitted` 와 다른 값이면 `setContent(…, { emitUpdate: false })`), `onChange` 는 ref.
  - 테스트: 백엔드 `rich-descriptions.test.ts`(9) · 프론트 `richText.test.ts`(+richToText·소스 가드) · e2e `67-rich-descriptions.spec.ts`(3) ·
    `15`·`51`·`60` 은 `typeRich` 로(60 F 는 [이어서 쓰기] 뒤 편집기에 복원된 소개가 보이는지까지).

## ArtLook(액자 걸기) 화면 개편 (2026-10-04)

### 왜
2026-10-04 조사(보고서 https://claude.ai/artifact/N14Ln33D4mvv7zr1gaoK4H)에서 — 휴대폰 첫 화면 미리보기 0px · 좁은 화면 CSS 가 죽어(미디어 쿼리가 기본 규칙보다 앞) 설정 1,611px 를
141px 틈으로 · 탭을 열면 41.5MB(벽 23장·액자 8장·작품 원본) · 미리보기를 32번 다시 그림 · 저장해도 표시 없음 · [완료]는 경고창 · 끌면 화면이 같이 밀림.
실서버는 고정 이름 파일이 1년 immutable 이라 Cloudflare 가 9/4 판 scene.js 를 30일째 내보냈고, 서비스워커가 모든 방문자에게 액자 PNG 5.5MB 를 미리 받게 했다.

### 사용자 결정
탭 안 화면 전체(전용 주소 분리 X) · 휴대폰은 미리보기 위 + 탭 줄 + 옆으로 미는 칩 한 줄 · 저장 뒤 = 저장 확인 + 공유 창 + [ArtStory에 올리기] ·
알리는 곳 지금 그대로 · 출력 비율 용도 설명 없음.

### 구성
- `frontend/public/artlook/index.html` — 스타일·마크업·**엔진**(합성은 그대로). 불러오기만 바뀌었다: `ensurePhotoFrame`·`ensureMatTexture`·`ensureWall`·`frameAssetsReady`·
  `assetArrived` · `PRELOAD_ALL`(`?preload=all`) · `BUILD`(빌드 ID) · `state.draft`(끄는 동안 합성 배율 1) · `FRAMES[].id` · 워터마크 #c4302b.
- `frontend/public/artlook/ui.js`(신규) — **화면**: 탭 6 · 칩(미리 구운 그림) · 고른 것 설명 줄 · 끌기·두 손가락·휠·[−][+][원위치] · 저장(PC 내려받기 / 휴대폰 공유 창 /
  앱 안 브라우저 길게 눌러 저장) · [ArtStory에 올리기] · 마지막 선택 기억(`artlook:prefs`) · `requestRender`(기다리던 자산이 오면 한 프레임에 한 번).
- `frontend/public/artlook/scene.js` — `ensureScene`·`sceneReady`(장면 사진은 고를 때), `loadScenes(url, cb, {preloadAll})`.
- `frontend/scripts/build-artlook-thumbs.mjs`(신규) — 같은 엔진으로 칩(`frames/chips/<id>.webp` 21개 56KB)·배경 썸네일(`walls/thumbs/` 23개 155KB)을 굽고 scenes.json 에 `thumb`.
- `frontend/src/lib/artlook.ts` — `portfolioArtLookWorks`(t800 썸네일·id·빈 제목은 비움) · `clearArtLookWorks`(로그아웃) · `readArtLookMessage`(iframe 말) ·
  `readComposeImages`/`COMPOSE_STATE_KEY`(글쓰기 칸 사진).
- `frontend/src/pages/MyPage.tsx` `ArtLookSection` — `focused`+`fill`(프로필 카드·탭 줄 없음, 휴대폰 좌우 여백 없음) · `hooks/useFillHeight.ts`(상단바 아래~하단 탭바 위) ·
  message 를 받아 편집 화면(`editHref('works', {info, work})`)·ArtStory(`/upload/image` → `/story/new` state, 2026-11-14 전엔 `/feed`)로.
- `frontend/src/pages/FeedPage.tsx` `Composer` — `location.state.composeImages` 를 한 번 받아 사진을 싣고 state 를 비운다.
- `frontend/src/lib/homepageEdit.ts` — `editHref` 의 `work`, `resolveEditEntry().work`, `entryInfoImageId`(그 작품의 정보 창).
- `backend/src/lib/staticCache.ts`(신규) — dist 정적 파일 Cache-Control(해시 번들만 immutable · 앱 셸 no-store · 나머지 no-cache). `index.ts` 가 `cacheControl:false` + 이 함수.
- `frontend/vite.config.ts` — `artlook-build-id` 플러그인(dist/artlook/index.html 의 `__ARTLOOK_BUILD__` → 빌드 ID) · `globIgnores` 에 `artlook/**`. `src/sw.js` denylist `/artlook/`.

### 실측 (데모 DB, 헤드리스 — GPU 없음)
| | 고치기 전 | 지금 |
|---|---|---|
| 열 때 그리는 횟수 | 31~32 | **1** |
| ArtLook 자산(작가 탭을 열 때) | 34.5MB | **1.37MB** |
| 서비스워커 미리받기 | 8.2MB(액자 5.5MB) | **2.7MB** |
| 아이폰 13 첫 화면 미리보기 | 0px | 234px 통째로 |
| PC 1280 첫 화면 미리보기·저장 | 278/444px · 저장 화면 밖 | 577px 통째로 · 저장 보임 |
| 끌 때 바깥이 밀린 거리 | 63~73px | 0 |

### 검증
- 화질: `scratchpad/vt` 기준 렌더 10장 — 바꾸기 전과 **픽셀 단위로 같다**(전부 미리 받는 하니스 경로 · 고른 것만 받는 실제 경로 둘 다). 워터마크 색만 그 글자 자리에서 다르다.
- 하니스 `scratchpad/artlook-ux/walk.js`(크롬 138 + 사파리 120 확인) — 좁은 칸 칩 칸 2~5px 잘림을 잡았다.
- 프론트 `artlookScreen.test.ts`(19) · `artlook.test.ts`(24) · `artlookScene.test.ts`(화면 가드를 ui.js 로) · `homepageEdit.test.ts`(work) · 백엔드 `static-cache.test.ts`(8) ·
  e2e `69-artlook-ux.spec.ts`(9) · `41-load-artlook` 은 탭을 열고 고르게.

## 히어로 배너 — 글자 색과 [자세히 보기] 자리 (2026-10-05)

- **요청**: [자세히 보기]를 오른쪽 위로, 글자는 그 자리 배경에 맞춰 검정/흰색. 사용자와 정한 기준 넷 — ①자동(그 자리를 실제로 잰다) + 관리자 고정
  ②사진의 오른쪽 위(틀이 아니라) ③얇은 배너(<200px)는 지금처럼 사진 아래 줄 ④사진 위 글자·표시 전부.
- **판정**(`frontend/src/lib/heroTone.ts`): `loadHeroAnalysis(url)` 가 t240 썸네일(없으면 원본)을 `fetchImage` 로 받아 240px 이하 밝기 표(`HeroAnalysis`)를 만든다(주소당 한 번).
  `HeroSlider` 가 렌더 뒤 rAF 에서 `[data-tone-key]` 요소들의 상자를 재고(`data-tone-slide` 가 있으면 그 슬라이드, 없으면 지금 슬라이드 — 화살표·넘김 표시),
  `containRect` 로 사진 자리를 구해 `sampleBox` → `pickTone`(흰=1 대 p90, 검=0 대 p10 명암비 비교). 사진 밖은 슬라이드 칸 배경색(`colorLum`). 색만 바뀌어 effect 가 스스로 다시 돌지 않는다.
  클래스는 `TONE_CLASS[tone]`(통째 문자열 — Tailwind 가 소스를 훑는다). 우선순위: `slide.textTone`(관리자) > 잰 값 > 흰색.
- **자리**: 버튼 `top = 사진 위 + 20(md)/12`, `right = 사진 오른쪽 여백 + 28/16`. 제목 `left = 사진 왼쪽 + 40/20`, `bottom = 사진 아래 여백 + 64/48`.
- **데이터**: `HeroSlide.textTone String?`('black'|'white', null = 자동). API 는 `'auto'` 를 받아 null 로 저장, 그 밖의 값은 400.
- **관리 화면**: `components/admin/HeroToneField.tsx`(세 칸 선택 + 자동 결과 미리 알림), 미리보기의 [자세히 보기]도 오른쪽 위.
- **검증**: `scratchpad/hero/tone.js`(크롬+WebKit × 7화면 × 8구성) + `tone_check.py`(스크린샷 픽셀로 명암비) — 잘못 고른 자리 77 → 0. `matrix.js`(잘림 128조합) 0건 유지.

## 작품 격자 노출 순서 — 홈페이지를 채운 작가 먼저 (2026-10-06)

- **요청**: 홈 ArtWorks와 [작가] 탭 작품 격자에서 홈페이지 정보를 다 입력한 작가의 작품이 먼저 올라오게. 사용자와 정한 기준 —
  ①완성도 4항목(작품 3점 이상 · 모든 작품에 작품 정보 · 작가노트 · 약력) ②그중 **3개 이상** 채운 작가 우선 ③[좋아요순]에는 적용 안 함.
- **서버**: `backend/src/lib/artistCompleteness.ts` — `filledCount`(0~4) · `priorityArtistIds`(후보 작가의 포트폴리오·작품 캡션 칸을 쿼리 한 번에 읽어 3칸 이상인 id).
  `routes/explore.ts prioritizedShuffle` 가 후보를 [앞 묶음 | 뒤 묶음]으로 나눠 각각 `shuffleNoAdjacent`(시드 랜덤 + 같은 작가 연속 방지) 후 이어 붙인다.
  두 묶음은 작가가 겹치지 않으므로 이음매에서도 연속이 없다. 쓰는 곳: `GET /explore`(sort=random) · `GET /explore/highlight`(seed 있을 때 · 좋아요 0일 때의 날짜 시드).
  좋아요순(`sort=popular`, highlight 의 좋아요 정렬)은 그대로.
- **판정의 짝**: 프론트 `lib/completeness.ts computeCompleteness` 의 앞 네 칸과 같은 규칙(작품 정보 = 작품명·재료·크기·연도 중 하나 · 약력 = 글 또는 항목별 경력).
- 회귀: `backend/src/__tests__/explore-priority.test.ts`(판정 4 · 격자/홈/페이지 경계/좋아요순/채운 작가 없음 6).


## 이메일 가입 · 메일 발송 · 로그인/회원가입 · 가입 약관 · 공모 첨부파일 (2026-10-08)

- **요청**: ①갤러리·관리자가 모집 공고를 올릴 때 첨부파일도 ②갤러리는 이메일·비밀번호로도 가입 — 입력한 메일로 인증번호를 보내 맞으면 가입.
  관리자는 갤러리 등록을 승인할 때 그 메일이 갤러리 메일인지 본다. 사용자와 정한 것 셋 — 카카오 가입은 그대로 두고 이메일 가입을 **추가** ·
  첨부는 **누구나**(비회원 포함) 내려받는다 · **비밀번호 찾기**도 같이.
  로컬 확인 중 더 정한 것 — ④이메일 가입은 갤러리만이 아니라 **아티스트·일반도** ⑤로그인 화면은 역할을 묻지 않고 **[회원가입]을 따로** 둔다(역할은 가입에서 고른다 —
  잠깐 '로그인에서 역할 먼저'였다가 "어짜피 공통이니" 로 되돌렸다) ⑥가입 약관은 회색 요약 문구를 지우고 **전문을 끝까지 읽어야 체크**된다.
- **메일 발송**(`backend/src/lib/mailer.ts`): nodemailer → Gmail SMTP(465). 환경 변수 `SMTP_HOST·SMTP_PORT·SMTP_USER·SMTP_PASS·MAIL_FROM·MAIL_REPLY_TO`
  (`MAIL_TRANSPORT=log` 면 보내지 않는다). 테스트는 절대 안 보낸다(보관함 `devOutbox` 만). 운영에서 설정이 없으면 503.
  로컬은 실제로 보내되 **테스트용 주소**(예약 도메인 + 시드·테스트가 쓰는 남의 도메인 — `isDevFakeAddress`)는 보관함으로만. 보관함은 `GET /api/auth/dev-mails`(개발자 로그인과 같은 이중 차단)로 본다 — E2E 70 이 인증번호를 여기서 읽는다.
  지금 보내는 메일은 **인증번호뿐**이다(광고·소식 없음 → 수신 동의 없음).
- **인증번호**(`lib/emailCode.ts`, 표 `EmailCode` — 번호는 HMAC 해시로만): 6자리 · 10분 · 5번 틀리면 끝(맞혀 보기 **전에** 횟수를 먼저 올려 동시 시도도 5번까지) ·
  다시 받기 1분 · 주소당 1시간 5번(advisory lock `LOCK_NS.emailCodes` 로 '세고 나서 만들기' 경합을 막는다) · 가장 최근 번호만 · 하루 지난 줄은 지운다.
  **하루 전체 300통**(`DAILY_SEND_MAX`) + **IP 당 1시간 10번**(index.ts) — Gmail 하루 한도(약 500, 갤러리 홍보 메일 발송기와 같은 계정)를 남이 바닥내지 못하게. 넘으면 503.
  로그인·가입 한도의 IP 는 `CF-Connecting-IP` 먼저(`lib/clientIp.ts` — Render 앞단이 Cloudflare 라 `req.ip` 가 엣지일 수 있다). 로그인은 **이메일별로도** 센다
  (`lib/loginThrottle.ts` — 이메일+주소 15분 10번 · 이메일 전체 하루 50번 · 비밀번호 확인 **전에** 센다(동시 요청 우회 방지) ·
  기록 5만 건 상한(차면 실패가 적게 쌓인 것부터 한 번에 비운다 — 쏟아붓기로 공격받는 계정의 기록을 밀어내지 못하게)) — IP 판정이 틀려도 무차별 대입을 막고,
  한 주소에서 일부러 틀려 주인을 막지는 못한다. 이메일 전체 50번은 남이 채울 수 있어(무차별 대입 방어와 맞바꿈) 그때는 비밀번호 찾기를 안내한다 — 재설정하면 풀리고 바로 로그인된다.
  맞히면 **인증 토큰**(JWT `kind:'email-verified'`, 30분)을 주고, 가입·재설정이 그 토큰으로 줄을 **한 번만** 쓴다(`consumeEmailCode`, 같은 트랜잭션).
  ⚠️ '인증된 줄이 있나' 만 보고 이메일 주소로 가입시키면, 맞힌 사람보다 먼저 남이 같은 주소로 가입 요청을 보내 자기 비밀번호로 계정을 만들 수 있다 — 그래서 토큰.
- **라우트**(`routes/auth.ts`): `POST /email/code {email, purpose:'signup'|'reset'}` · `POST /email/verify` · `POST /email-signup {verificationToken, role, password, name, phone, 동의}`
  (역할 ARTIST·GALLERY·VISITOR — ADMIN 은 400, `emailVerifiedAt` 기록, 바로 로그인) · `POST /password/reset {verificationToken, password}`(바로 로그인).
  `POST /login` 은 **운영에서도 열렸다**(비밀번호 있는 계정만 · 대소문자 무시 · 존재 여부 타이밍 방어는 그대로). 확인 없는 옛 `POST /signup` 만 계속 운영에서 404.
  가입·찾기의 '이미 가입된 주소'·'카카오 계정' 안내는 그대로 말한다(다음 할 일이 들어 있다) — 대신 IP 한도(로그인·가입 15분 30회에 새 경로 넷을 더했다)와 주소별 한도가 막는다.
  비밀번호 규칙: 8~72바이트 · 영문+숫자(서버 `passwordProblem` ↔ 프론트 `lib/emailAuth.ts`). 이메일로 로그인하는 계정은 프로필에서 이메일을 못 바꾼다(400).
- **보안 수정**: 카카오 가입 완료(`POST /complete-registration`)가 임시 토큰의 provider 를 확인하지 않아, **로그인 토큰을 그 자리에 넣으면** Prisma 가 undefined 조건을 빼고
  '아무 회원'(첫 행)을 찾아 그 회원의 로그인 토큰을 돌려줬다(테스트로 재현 — 작가 2의 토큰 → 회원 1 로그인). `provider==='KAKAO' && providerId` 를 확인한다.
- **화면**: 로그인 `/login` = [카카오로 로그인] · 이메일 로그인(이 브라우저에서 쓴 주소를 채워 둔다) · [비밀번호 찾기] · [회원가입] — **역할을 묻지 않는다**(가입했던 계정 그대로).
  회원가입 `/signup`(`SignupPage`) = [아티스트 · 갤러리 · 일반](`components/shared/RoleChoice.tsx`) → [카카오로 가입하기](고른 역할을 30분 localStorage 에 적고 떠난다 →
  '회원 정보 입력'이 골라 둔다, `lib/signupRole.ts`) / [이메일로 가입하기](`/signup/email?role=`). 지원·초대 코드로 온 길이면 아티스트를 골라 둔다.
  이메일 가입 `/signup/email`(`EmailSignupPage` — 역할 칸(바꿀 수 있다) · 인증번호 · 비밀번호 · 이름 · 연락처 · 약관) · 비밀번호 찾기 `/password/reset`(`PasswordResetPage`).
  인증 칸은 `components/shared/EmailVerifyField.tsx`.
  가입하면 로그인 전에 온 곳 > 갤러리는 `/galleries/new` > 그 밖에는 로그인과 같은 규칙. 관리자 [승인 관리]의 갤러리 카드에 **가입 계정 · 이메일 · '이메일 인증됨'/'카카오 가입 · 이메일 미확인'** 과 갤러리 이메일이 같으면 '(가입 계정과 같음)'.
- **가입 약관**(`components/shared/SignupConsent.tsx`, 카카오 가입·이메일 가입 공용): 이용약관·개인정보 처리방침 **전문**을 칸(높이 160px)에 띄우고 맨 아래까지 내려야 그 항목·전체 동의가 체크된다.
  읽기 전에 누르면 체크하지 않고 "끝까지 읽어야 체크할 수 있어요" 를 보이며 그 칸으로 데려간다(`aria-disabled` — 진짜 disabled 면 이유를 못 보여 준다). 예전의 회색 요약 두 줄은 지웠다.
  전문은 `/terms`·`/privacy` 화면과 같은 컴포넌트(`TermsBody`·`PrivacyBody`의 `compact`)라 문구가 한 곳에서 바뀐다.
- **첨부파일**: `Exhibition.attachments` JSON `[{url, name, size}]`(마이그레이션 `20261008120000_gallery_email_auth_and_attachments`). 규칙 `lib/exhibitionAttachments.ts` —
  우리 저장소 주소만(`ownFileUrl`) · 10개 · 이름은 NFC·경로문자 제거 · 읽을 땐 이상한 줄을 건너뛴다. 쓰는 곳: `POST /exhibitions`·`POST /exhibitions/hosted`·`PATCH /exhibitions/:id/attachments`
  (공모 소개와 같은 권한, 승인 없이 바로). 업로드는 전용 `POST /api/upload/attachment`(갤러리·관리자, PDF·한글·워드·엑셀·파워포인트·ZIP·JPG·PNG, 20MB) —
  **받은 그대로** 저장(PNG→JPEG·썸네일 없음), R2 에는 원래 이름을 `Content-Disposition`(ASCII 대체 + UTF-8 `filename*`)으로 함께 적는다(R2 는 다른 출처라 `<a download>` 가 안 먹는다).
  뺀 파일·지운 공고의 첨부 파일은 **지우지 않는다**(주소만 알면 다른 공고에 같은 주소를 넣을 수 있어 지우면 남의 첨부가 깨진다).
  화면: 갤러리 등록 폼 [2 공고 내용]·아트링크 주최 폼의 첨부 칸(`AttachmentEditor`, 여러 파일을 차례로, 함수형 갱신, 올리는 중엔 등록을 막는다) · 공고 상세 [첨부파일] 구역(누구나 · 운영자 [편집]/[추가]) ·
  관리자 승인 화면의 공고 카드.
- 회귀: backend `email-auth.test.ts`(38) · `exhibition-attachments.test.ts`(14) · `flow-fixes.test.ts`(운영 로그인) · frontend `emailAuth.test.ts` · `signupRole.test.ts` · `attachments.test.ts` ·
  e2e `70-email-signup-and-attachments.spec.ts`(10 — 로그인 → [회원가입] → 갤러리 이메일 가입·약관 끝까지 읽기·번호 틀림/맞음 · 아티스트 이메일 가입 → 홈페이지 편집 ·
  이메일 로그인(역할 칸 없음) · 비밀번호 찾기 · 회원가입에서 역할(카카오로 떠났다 돌아오면 역할이 골라져 있다) · 지원으로 오면 아티스트 · 카카오 주소 안내 ·
  상세에서 붙이고 비회원이 받기 · 등록 폼 payload · 승인 화면).

## 지역 15곳 · 올린 공모의 지역 바꾸기 · 추가 질문 창 (2026-10-08 · 2026-10-14 충북·충남·제주)

사용자 요청: "모집공고 올릴 때 지역에 경남·경북·전남·전북도 추가 · 이미 올린 것 지역 수정 · 아트링크 주최 공모에서 추가 질문 수정·삭제가 제대로 안 됨(갤러리도 검증)".

- **지역 목록 한 곳** — 서버 `lib/regions.ts`(`REGIONS` 15곳 — 10-14 충북·충남·제주 추가 · `REGION_LABELS` · `isRegion` · `regionLabel`)를 공모 등록 스키마(`routes/exhibition.ts`)·갤러리 지역 수정(`routes/gallery.ts PATCH /:id/detail`)·검색엔진 설명(`lib/seoMeta.ts`)이 같이 쓴다.
  화면은 `lib/utils.ts` 의 `regionLabels`·`REGION_CODES` 하나를 등록 폼(갤러리·공모·전시·아트링크 주최)·목록 필터(갤러리·공모·전시)가 같이 쓴다. 두 목록은 테스트가 소스로 대조한다.
  갤러리·전시 등록 스키마는 예전처럼 문자열만 본다(이번에 좁히지 않았다).
- **지역 바꾸기** — `PATCH /exhibitions/:id/region { region }`. `assertCanManageExhibition` + 아트링크 주최면 관리자만(모집 인원 `PATCH /:id/capacity` 와 같은 규칙).
  승인 상태·종료 여부와 무관하게 바로 바뀐다. 화면은 공고 상세의 [지역] 줄 → [변경] → 고르기 → [저장](`RegionRow`, `canChangeRegion`).
- **추가 질문 창** — 원인: `CustomQuestionsEditModal` 이 저장 뒤 `['my-exhibitions']`·`['exhibition', id]`·`['exhibitions']` 만 무효화하고, 관리자 [주최 공모]가 쓰는 `['hosted-exhibitions']` 는 건드리지 않았다.
  그래서 관리자가 질문을 고치거나 지워도 다시 열면 옛 질문이 보였다(서버 저장은 정상 · 갤러리 쪽은 정상 — 재현으로 확인). 지금은 받은 값을 두 목록 캐시에 바로 써 넣고(`setQueriesData`) 무효화도 한다.
- 검증: backend `exhibition-region.test.ts`(7) + 관련 17파일 352개 · frontend 1179개 · e2e `71`(4, A 는 옛 코드에서 실패) + 관련 `07`·`09`·`35`·`51`·`63` 26개 · 휴대폰 390px·PC 1280px 가로 넘침 없음.

## 모집 인원 '0명'·'00명' (2026-10-14)

사용자 요청: "모집인원을 0명 / 00명 으로도 설정할 수 있게". 결정: 0명 = 9명까지, 00명 = 99명까지 수락.

- **저장** — `Exhibition.capacityMask String?`(NULL = 숫자 그대로 · 'ONE' = 0명 · 'TWO' = 00명) + 기존 `capacity` 에 한도(9·99)를 함께 넣는다.
  규칙은 `backend/src/lib/capacity.ts`(`CAPACITY_MAX` 도 여기로 옮겼다 · `resolveCapacity` · `capacityText` · `seatsFullMessage`).
  공모 등록(`POST /exhibitions`·`/hosted`)·[모집 인원 변경](`PATCH /:id/capacity { capacity?, capacityMask? }`)·수정 요청이 전부 `resolveCapacity` 를 거친다.
  정원을 세는 코드(`countSelected` 와 네 곳)는 바꾸지 않았다 — 한도는 여전히 `capacity` 다.
- **화면** — `lib/utils.ts` 의 `CAPACITY_MASKS`·`capacityText`(공고: '0명')·`capacityLimit`(운영자: '최대 9')·`capacityWithLimit`(정원 안내: '0명 — 최대 9명')·`capacityPayload`.
  고르는 칸 `components/shared/CapacityPicker.tsx` 를 갤러리 공모 등록(MyPage)·아트링크 주최 등록·`ApplicantManager` 의 `CapacityEditor` 가 같이 쓴다.
  공개 응답은 행을 통째로 내려주므로 `capacityMask` 가 따라간다(그래서 `capacity` 9 도 보이지만 비밀이 아니다 — 관례의 상한일 뿐).
- 검증: backend `exhibition-capacity-mask.test.ts`(7) + 정원·공모·지역 관련 16파일 311개 · frontend 전체 1,195개 · 로컬 브라우저(PC 1280·iPhone 13)로 목록·상세 '0명'('9명' 없음)·등록 폼·[모집 인원 변경] 0명 → 00명.


## 작가 요청·신고 — PDF 제목 잘림 · 홈페이지 PDF 화질 · 작품 가격 · 끌어서 옮기기 (2026-10-15)

사용자 전달: ① "작가 홈페이지에서 포트폴리오 업로드한 걸 볼 때 왜 화질이 깨지지?" ② 작가 요청 — 작품 금액도 원할 때 넣게 ·
김현수 작가 "포트폴리오에서 작품 이름이 위아래가 잘린다(재현 조건 확인 후 필수 개선)" · 작품 파일 순서를 드래그로도 · (작가노트 쓰기 도움은 사용자 결정으로 나중에).

### PDF 제목 잘림 (CLAUDE.md 69)
- 재현: 김현수 작가 설정(12점 · 고딕 · 캡션 '제목만' · 작품 목록 켬)을 실제 [PDF 내려받기]와 같은 html2canvas 옵션(≈240dpi)으로 그리니
  한 장 여러 점 쪽의 제목과 맨 뒤 '작품 목록' 제목 12개가 아래쪽 절반 가까이 잘렸다. 화면 미리보기는 멀쩡했다.
- 원인: html2canvas 의 기준선 측정(1px GIF)이 Tailwind preflight `img{display:block}` 을 받아 기준선을 한 줄만큼 잘못 쟀다 → 모든 글자가 아래로 밀림(17px +9px · 11px +8px).
  높이가 딱 맞는 칸(작품 목록 11px/14px · line-clamp 제목)에서 잘린다. [PDF 내려받기]·단체전 도록·운영 PDF 모두 같은 경로.
- 고침: `index.css` 의 GIF 한 줄(`display:inline`). 회귀 — vitest(`html2canvasBaseline.test.ts`), 하니스(`scratchpad/pf/textshift.mjs`, 앱 CSS 를 싣고 313곳), e2e 72 D.

### 홈페이지 PDF 화질 (CLAUDE.md 70)
- 실서버 홈페이지 PDF 15개 분석(우리 내려받기 1 · PPT 7 · Canva·Acrobat·한컴 등) + 같은 뷰어로 PC 1·1.25·2배, 아이폰 3배 재현.
- `PdfViewer`: 기기 배율 최대 3 · 확대가 멈추면 보이는 쪽만 다시 그린다(`visualViewport`, 계단 1.5·2·3·4, 한 장 12M px) · 기기 배율이 바뀌면 다시 · 새 캔버스에 그린 뒤 바꿔 끼운다.
- [PDF 내려받기] → 홈페이지에도 올리기: 10MB 에 맞추느라 줄였으면 줄이기 전 판을 올린다(`homepageBlob`).

### 작품 가격 (CLAUDE.md 71)
- `ArtworkPrice`(별도 표) + `Portfolio.showPrice` — 마이그레이션 `20261015120000_artwork_price`. 규칙 `backend/src/lib/artworkPrice.ts` ↔ `frontend/src/lib/artwork.ts`.
- 작품 정보 창 [가격](원) · [꾸미기] '홈페이지에 작품 가격 보이기' · 포트폴리오 만들기 [작품] '작품 가격 싣기'(`PdfDesign.showPrice`). 판매완료·비매는 어디에도 안 나온다.
- 공개 응답: `attachPublicPrices`(켜졌을 때만, 판매 가능한 작품만). 갤러리의 지원자 목록에는 싣지 않는다.

### 끌어서 옮기기 (CLAUDE.md 72)
- dnd-kit(`SortableTiles.tsx` + `sortableHooks.ts`) — 홈페이지 편집 [작품] 격자(마우스 늘 · 손가락은 [순서 바꾸기] 에서 0.25초 길게) · PDF [작품 고르기] '실릴 순서' 줄(손가락도 늘).
- 놓으면 `moveIdTo`(끼워 넣기) 전체 순서를 한 번 저장. ◀ ▶ 그대로.

### 검증
- backend 전체 1,649 · frontend 전체 1,215 · 두 쪽 빌드 · e2e `72`(9) + 관련 `54`·`62`·`64`·`65`(58) + `10`·`25`·`30`·`31`·`32`·`52`·`53`·`61`·`69`(95) 전부 통과 ·
  편집 화면 기하 `scratchpad/homepage-edit/walk.js`(크롬+WebKit 7화면 252 확인) 실패 0 · `textshift.mjs` 고친 뒤 0 / 고치기 전 170.

### 로컬 확인 뒤 고친 것 (같은 날, 사용자 지적 넷)
1. **놓는 순간 다른 그림이 흔들린다** — 순서가 캐시 갱신(mutate → onMutate await → setTimeout 알림)을 거쳐 몇 프레임 늦게 와서, 끌기 라이브러리가
   칸을 원래 자리로 되돌렸다가 다시 미끄러뜨렸다(프레임 기록: 칸이 172~357px 되돌아갔다 140ms 동안 돌아옴). `WorksSection` 이 놓은 순서를 그 렌더에서 바로 그린다(`dropped`).
   [작품 고르기] 줄은 원래 지역 state 라 흔들리지 않았다(같은 기록으로 확인). e2e 72 B 에 프레임별 위치 검사 — 고치기 전 코드에서 실패하는 걸 확인했다.
2. **홈페이지 PDF 가 아직도 흐리다** — 첫 수정(기기 배율 3)은 휴대폰만 바꿨다. PC 원인 둘: ⓐ 쪽이 640px(10pt 본문 7px) ⓑ 캔버스가 상자보다 1px 작아 쪽 전체를 보간
   (+ 1.25·1.5·1.75배는 폭이 정수가 아니고 반 픽셀 위치). → 폭에 맞추기(`pdfPageWidth`, 배율 상한) · `pdfPageBox`/`pdfCanvasSize`(상자 × 배율 = 정수 캔버스) ·
   기기 픽셀 경계로 옮기기. 크롬 8배율 × 3쪽 · 사파리 엔진 4배율에서 화면 픽셀 = 캔버스 픽셀(차이 0, 하니스는 세션 스크래치 `snapall.mjs` → 같은 검사를 e2e 72 C 로).
3. **글자 잘림 — 정말 다 확인했나** → `scratchpad/pf/download-check.mjs`·`.py`: 앱에서 [PDF 내려받기] 를 실제로 눌러 받은 파일 ↔ 같은 쪽을 크롬이 그린 그림을
   쪽마다 비교. 4개 설정(김현수 설정 · 명조 격자+가격 · 가로 뮤지엄 라벨 · 와이드 2점씩) 62쪽 전부 통과, `NOFIX=1` 이면 전 쪽 실패.
   **왜 그동안 못 잡았나**: 엔진 하니스는 앱 CSS 없이 돌았고, vitest 는 그리지 않고, E2E 는 미리보기만 봤다 — 받은 파일을 여는 검사가 없었다.
   같은 점검에서 '다른 뭉개짐'도 봤다: 내려받기 파일은 쪽마다 240dpi(1984×2805) · 4개 모두 10MB 안이라 줄이지 않는다 · 그 파일을 홈페이지 뷰어가 그리면 Lanczos 축소와 같다(평균 차이 0.44).
4. **가격이 크기 바로 밑에 붙어 중복처럼 보인다** — 홈페이지 캡션의 가격 줄을 살짝 뗐다(대표작 10px · 격자 6px).

## 배너·광고 링크 — 우리 사이트면 같은 탭 (2026-10-17)
- 계기: "홈 히어로 [자세히 보기] 를 누르면 새 탭이 열려 기존 탭이 안 닫히는데, 조회수 통계가 잘못되는 것 아니냐".
  실서버 배너 링크가 `https://artlink.cc/exhibitions`(우리 화면의 전체 주소)라 `HeroSlider` 가 `http` 로 시작한다는 이유로 `window.open(url, '_blank')` 했다.
- 영향(로컬 실측, 크롬·WebKit 같음): 공모 조회수·일간 방문자는 그대로(목록 화면이라 조회수를 안 세고, 방문자는 기기×날짜). **비회원 둘러보기만 틀렸다** —
  noopener 없는 `window.open` 은 sessionStorage 를 복사하므로 새 탭이 같은 방문 번호·같은 다음 순번으로 시작했고, 원래 탭으로 돌아와 본 화면이 같은 순번을 받아
  `(visitId, seq)` unique 에 걸려 버려졌다. 빠진 줄은 흔적이 없어 실서버에서 몇 건이 빠졌는지는 셀 수 없다.
- 고침: `frontend/src/lib/siteLink.ts` — `resolveSiteLink(url)` 이 우리 사이트(지금 열린 주소 · `SITE_HOSTS`)의 화면이면 `{route, path}`, 바깥·파일이면 `{external}`,
  쓸 수 없는 주소면 null. `openSiteLink` 가 화면은 `navigate`, 그 밖은 `window.open(url, '_blank', 'noopener')`. `HeroSlider`·`AdSlot` 둘 다 이걸 쓴다.
- 확인: 크롬·WebKit × PC·휴대폰 — 같은 탭으로 열리고 뒤로가기로 홈에 돌아오며, 기록이 홈 → 모집공고 → 작가 → 갤러리 로 빠짐없이 남는다. 회귀 `siteLink.test.ts`(9).

## 소개 팝업 'Welcome to ArtLink' (2026-10-18)
- 계기: 광고로 들어온 비회원이 공모 상세 한 화면만 보고 나간다(비회원 둘러보기 통계). 아트링크로 무엇을 할 수 있는지를 첫 화면에서 보여 준다. 같은 날 회원·갤러리로 넓혔다.
- `frontend/src/lib/guestIntro.ts`(언제·누구에게) + `components/shared/GuestIntro.tsx`(화면, `Layout` 에 한 번). [작가 | 갤러리] 바꾸기 —
  작가 네 칸(ArtLook · 포트폴리오 자동제작 · 작가 홈페이지 · 공모 간편지원) / 갤러리 네 칸(ArtLook · 공모 운영 자동화 · 갤러리 홈페이지 · 전시 홍보).
- 로그인 안 함: 방문(탭)마다 한 번(sessionStorage `artlink-intro-guest-answered` — 닫으면 그 탭에선 새로고침해도 안 뜨고 새 탭·다음 방문엔 다시) · 로그인한 적 있는 브라우저도 포함 · 그 브라우저에서 누가 [다시 보지 않기] 를 눌렀으면 제외.
  [무료로 시작하기] → `/signup?role=ARTIST|GALLERY`(보고 있던 쪽). 작가 쪽에서 공모 상세로부터 떠나면 `post_login_redirect` 에 그 공모를 적는다(없을 때만).
- 회원(관리자 제외): 하루 첫 방문에 한 번(`artlink-intro-member-day`) · [다시 보지 않기] → `artlink-intro-hidden[userId]`. 홈페이지 완성 팝업(`homepage-nudge`)이 뜨는 날엔 양보.
- 공통: 로봇·자동화(`navigator.webdriver`) 제외 · `introAllowedAt` 이 로그인·가입·초대 코드·지원서·운영·약관·마이페이지 등과 **홈페이지 주소(`/@핸들`·`/portfolio/:id`, 2026-10-26 — 작가가 자기 홈페이지로 걸어 두는 링크)** 를 뺀다 · 0.6초 머문 뒤(그림을 받는 동안 최대 2초 더) · 다른 `aria-modal` 창이 없을 때.
  미리보기 `?intro=1` — 조건과 상관없이 띄운다. 닫으면 주소에서 뗀다.
- 그림은 **실제 화면**(사용자 결정): 샘플 작가·샘플 갤러리·샘플 전시(`backend/scripts/seed-intro-sample.ts`, 사진은 `scratchpad/guest-intro/sample-media.mjs`)·로컬 데모 갤러리 공모로 찍어
  (`capture.mjs` → `compose.mjs` → `make-assets.py`) `public/intro/` 600×450 webp 여덟(합 약 80KB).
- 확인: `scratchpad/guest-intro/walk.mjs`·`member-check.mjs`·`preview-check.mjs`(크롬·WebKit) · 회귀 `guestIntro.test.ts`(22) · e2e `73-guest-intro.spec.ts`(17, 기능 + 신뢰성).

## 작가 홈페이지 작품 창 — [사진 | 벽에 걸어 보기] (2026-10-22)
- 계기: 미미오(mimio.life) 작가 페이지의 [See More] 창은 작품을 회색 벽에 그림자와 함께 걸어 보여 준다(캡션 두 줄 · 공유 · 썸네일 줄). 우리 라이트박스는 검은 바탕에 사진뿐이었다.
  우리에겐 같은 일을 더 잘하는 ArtLook 엔진이 있어 그걸로 채웠다(CLAUDE.md 규칙 74, 분석·계획 `scratchpad/wall-view/PLAN.md`).
- 화면 `frontend/src/components/shared/ArtworkViewer.tsx`(작품 전용 — 갤러리·전시 사진의 `ImageLightbox` 는 그대로) ← `PortfolioPage`(`?work=` · 좋아요 · 공유 주소 `artistUrl(user, id)`).
  위 [몇 번째 · 보기 방식 · (PC) 좋아요·[공유] · 닫기] / 작품(원본, contain, 모서리 그대로) + **바로 아래 가운데 캡션 두 줄** / (휴대폰) 좋아요·[공유] / PC 썸네일 줄(t800, 정사각 + contain).
  `role="dialog" aria-modal`, 불투명 바탕, Esc·←/→·손가락 넘기기. 캡션은 처음엔 왼쪽 아래 구석이었다가 "안 보인다"는 확인 뒤 작품 아래로 옮겼다(2026-10-22).
- 벽 그림 `hooks/useWallView.ts` → 화면 밖 iframe `/artlook/index.html?view=1` → `public/artlook/view.js`(ui.js 대신, 그리기 전용).
  말: `artlook:render {req, blob, ss}`(초안 1 · 완성 2) → `artlook:rendered {req, blob(JPEG 0.95), ratio}` / `artlook:render-failed` / `artlook:view-ready` / `artlook:view-unsupported {reason}`(WebGL 을 잃으면 `gl-lost` → 새 iframe).
  바깥은 `lib/wallView.ts readWallMessage`(같은 출처 · 그 iframe 의 창에서 온 것만).
- 그리는 값(2026-10-23 사용자 지정): `charcoal` 장면을 복사(목록은 그대로) · 오크 플로터(`floater-oak`, 결 텍스처 한 장) · 매트 넓게(10%, 미색) · 조명 없음 · 워터마크 없음(`state.watermark=false`) · 실치수 없이(30호 가정) ·
  합성 배율 완성 **2**(ArtLook 탭 저장과 같은 화질 — 1·0.6 으로 낮췄더니 "아트룩보다 퀄리티가 개쓰레기") · 초안 1 · 작품 사진은 `capToCanvas`(2,600px) ·
  출력 비율은 작품 방향(4:5·9:16·1:1·5:4·16:9 — 엇갈리면 잘린다) · 작품 사진 긴 변 2,200px 상한.
- 순서·보관(`lib/wallView.ts`): 지금 작품 초안(t800) → 원본(0.45초 머문 뒤) → 이웃 초안(넘기기 0.7초 멈춘 뒤, 데이터 절약·느린 회선 제외). 한 번에 하나, 일 사이 160ms.
  그린 그림은 `WallCache`(작품당 가장 좋은 한 장, 12장, 버릴 때 objectURL 해제). 못 그린 작품은 이번 방문에서 다시 안 그린다([다시 시도]).
  ⚠️ 같은 출처 iframe 은 같은 스레드라 합성 동안 바깥도 멈춘다 — 그래서 위 순서·틈을 둔다.
- 첫 그림을 빨리(2026-10-23): 작품 사진은 엔진 준비와 **함께** 받고(`useWallView` `source`), view.js 는 준비 신호 전에 벽 사진 해독·광원 측정·벽 텍스처 올리기를 미리 치른다(`warmUp`).
  [벽에 걸어 보기]에 마우스를 올리거나 누르기 시작하면(`warm`) 엔진을 띄우고 초안 사진을 받아 둔다. 헤드리스 첫 초안 1.15 → 0.8초, 완성(배율 2) 약 2.2초.
- 미리 띄우기(2026-10-26): `ArtworkViewer` 가 사진 모드에서 지금 작품 사진의 `onLoad`(없으면 3초) 뒤 0.3초 + `requestIdleCallback` 으로 `wall.warm()` —
  데이터 절약·2G·3G 면 안 한다(`wallPrefetchAllowed`). `useWallView` 의 `aliveRef` 가 창이 닫힌 뒤의 warm 을 막고, warm 이 만든 엔진이 `Unsupported` 로 죽으면 토글을 감춘다.
  실서버 실측(배포 전 코드): 누르고 첫 그림 1.7초 중 파일 받기 약 1.1초 → 미리 받으면 로컬 0.32~0.39초.
- WebGL 을 잃으면(휴대폰 메모리 등) 워프가 투명한 판을 돌려줘 작품 없이 그림자만 남는다 — view.js 가 그린 뒤 `ArtLookScene.glLost()` 를 보고 그 그림을 버리고 `gl-lost` 로 접는다.
  훅은 새 iframe 으로 다시 그린다(탭당 2번).
- 엔진 변경(합성 규칙은 그대로): index.html `VIEW_ONLY` · `.view-only body{display:none}` · `drawWatermark` 가드 · `<script src="view.js?v=__ARTLOOK_BUILD__">` ·
  scene.js `glLost` 내보내기 / ui.js 첫 줄 반환.
  `lib/imageFetch.ts` 에 `fetchImageOnce`(쥐지 않는 받기).
- 실측(헤드리스, GPU 없음): 합성 배율 1 = 0.2~0.6초 · 2 = 1.2~2.3초(캔버스 랩에선 화면 차이가 없었지만 액자·매트는 모서리·결 차이가 드러나 완성은 2로 그린다 — 오크 플로터 완성 약 0.7초) · 캔버스 옆면 없음은 약 절반. 실서버 복제본 작품으로 첫 벽 초안 약 1.4초 · 원본 약 2.3초 ·
  미리 그린 다음 작품 0.1초. 받는 것: 엔진 파일(index·scene·ui·view·목록 둘) + 벽 사진 1장(차콜 1.7MB) + 오크 결 텍스처(0.3MB) + 작품 t800·원본 — 사진만 보면 0.
- 확인: `scratchpad/wall-view/walk.mjs`(크롬+WebKit 6화면 · `NOGL=1`) · `extremes.mjs` · `engine-probe.mjs` · `timing.mjs`·`warm.mjs`(첫 그림 시간) · `quality.mjs`(ArtLook 저장과 화질 대조) ·
  회귀 `wallView.test.ts`(32) · e2e `74-wall-view.spec.ts`(8, 2회 반복 16/16).

### 사진 액자 안쪽 홈 (2026-10-24, CLAUDE.md 44l)
- 사용자 지적: 사진 액자 '오크'는 '오크 플로터'보다 납작하다. 같은 조건으로 단면을 재 보니 차이는 몰딩 안쪽 — 플로터는 어두운 홈(빛 방향을 따라 한쪽 벽이 밝다), 사진 오크는
  촬영용 회색판이 비친 **회색 띠**(위살의 42%)였다. 매트가 있을 때는 이 띠를 손대지 않아 [액자 → 회색 테 → 매트] 로 보였다.
- `public/artlook/index.html` `shadeFrameProfile` — 사진 액자 + 매트면 `recess` 분기: 자산에서 앞면이 끝나는 자리(`assetFaceEnd`)부터 개구부까지를 홈으로
  (앞면 1 → 중간 → 벽, smoothstep). 벽 밝기 = `RECESS_TROUGH 0.32 + RECESS_DIR 0.22 × litIn`(litIn = 안쪽을 향한 벽이 빛을 받는 정도) · 절대 바닥 15 · 빛 받는 벽 하한 0.30×255×litIn ·
  밝은 재질은 얕게(`faceAlbedo`). 결과는 `min(자산, 목표)`. 그다음 홈을 앞면 평균색(`measureAssetLight` 의 `faceRGB`)으로 `color` 합성. 매트 없음(`absReb`)도 같은 색 입히기 + 밝은 재질의 얕은 골.
- 자산: 얇은 액자 3종·골드의 바깥 흰 테를 `frontend/scripts/trim-photo-frame-rims.py` 로 깎고 `symmetrize-photo-frames.py` 로 네 살을 다시 맞췄다(`frames.json` 의 inner·w·h·rail 갱신). 칩 8개 다시 구움.
- 매트 → 작품 경계(2026-10-25): 매트가 있으면 **모든 액자가 플로트 마운트**다 — `floatMountShadow`(플로터가 쓰던 그림자)를 사진 액자 분기(작품 그리기 직전)와
  절차적 경로(`style.kind==='floater' || mat>0`)가 같이 부른다. 매트에 창을 뚫는 방식(`matOpeningBevel`·45° 사면)은 지웠다 — 같은 매트인데 오크 플로터 옆에서 경계가 납작했다.
- 홈 벽 밝기 규칙 `recessWall(litIn, faceLum)`(2026-10-25) — 플로터 갭(`drawFloaterTray`, 재질 앞면 색 `matFaceRGB` × 비율)과 사진 액자 홈(`shadeFrameProfile` recess)이 같이 쓴다.
  예전 플로터 갭은 고정 색 + 고정 양의 빛이라 어두운 재질(월넛)에서 앞면보다 밝은 띠가 됐다. 기준은 오크 플로터.
- 비교 쿼리 `?recess=0`. 하니스: `scratchpad/vt/framecmp.mjs`(액자 21종을 같은 작품·벽·매트·저장 화질로) · `framecmp.py`(모서리 시트) · `framezoom.py`(세트끼리 3배 모서리) · `railprof.py`(살 단면).

### Admin [사용자 관리] — 오늘 방문 · 최근 7일 방문한 날 (2026-10-25, CLAUDE.md 58)
- `GET /api/admin/users` 가 사용자마다 `visitDays7`(최근 7일, 오늘 포함 KST, 방문 기록이 있는 **날** 수) · `visitedToday` · `todayFirstAt` 를 붙인다(`lib/visitStats.ts memberVisitSummary` — 페이지의 회원 id 로 한 번에 읽는다).
- `?visited=today` 는 오늘 기록이 있는 회원만(Admin 제외 — [통계] 일간 방문자의 '회원'과 같은 사람들), 최근 접속 순. 역할·검색어와 함께 걸 수 있다.
- 화면 `MyPage.tsx UserManageSection` — 역할 탭 끝에 [오늘 방문](옆 숫자 = `stats/visitors?days=1` 의 회원 수) · 줄마다 '최근 7일 중 N일 방문' · 오늘 탭은 '오늘 처음 HH:MM'. 휴대폰에선 버튼이 아래 줄로 내려간다.
- 데이터는 `DailyVisit`(기기 × KST 하루 한 줄, 2026-09-28 부터) — 하루에 몇 번 왔는지는 없다.


### ArtLook — FrameIt 비교 뒤 더한 것 (2026-10-25, CLAUDE.md 75)
- FrameIt 을 계정·업로드 없이 예시 그림으로 써 보고(인기 액자 약 20종 · 원형 약 35종 · 벽 63장 · 매트 결 약 100종 · 갤러리 월 편집기) 같은 그림으로 우리 엔진과 같은 배율로 맞댔다.
  결론: 기본 액자(블랙·오크·월넛·화이트·얇은 액자)는 대등 이상, 절차적 금속·아이보리의 결 얼룩·필릿·흰 플로터·원형·박물관 색 벽·천 매트·여러 점이 모자랐다.
- **원형 액자** — `public/artlook/index.html` `buildRoundFramed`(사진 가운데 정사각 → 원, 원형 매트, 링 `roundRingLayer`: 반원 단면 튜브를 픽셀마다 `metalLight` 로 비춤, 3×3 슈퍼샘플, 캐시 6개).
  `compose()` 가 판 바깥을 `_roundEdge` 색으로 채워 넘기고 `scene.js` 셰이더 `uRound` 가 내접원으로 자른다. 그림자 캐스터 `circleOnQuad`, cornerAO 없음. 평면 합성 폴백은 `castShape`.
- **금테·은테** — 사진 액자 + `style.fillet` → `drawFilletBand`(작품 둘레 0.9% 띠, 반원 비드·마이터). 판이 그만큼 커지고 `floatMountShadow` 는 작품 + 띠 단위.
  액자 3종은 넣었다가 사용자 요청으로 뺐다(엔진만 남음 — 쓰는 액자가 없어 `fp=0`).
- **작품의 원** — `detectArtCircle`(외접 사각형 → 72 방향 경계 → Kasa 원 맞춤 → 1% 안쪽) · `clampCircle` · `buildRoundFramed` 가 `o.circle` 로 떼어 낸다(`_roundArtPx`).
  화면 `ui.js` `savedCircles`(localStorage `artlook:circles`)·`autoCircles`·`applyCircles`(그리기 직전) · [원 맞추기] 시트(`#circleSheet`, 끌기·막대·자동·다음 작품·완료).
  여는 곳은 원형 묶음의 칩들 바로 뒤 `circleChip`(`#circleChip`, 원형이 아니면 원형으로 바꾸고 연다).
- **액자 묶음·재질** — `ui.js FRAME_GROUPS`/`frameGroups`(화면 순서만, FRAMES 번호는 그대로) · 화이트 플로터·화이트 슬림 · 박스 5종(`box:true`, 살 3.2~3.4% · 갭 2.2%).
  **박스는 사진 액자**(2026-10-26, `frames/photo/*-deep.png` · `kind:'photo', box:true, rail:BOX_RAIL, fallback`) — 추출기 `refine_deep`(개구부 = 벽 → 뒤판 계단, `wallFrom` = 앞면 → 벽)
  → `buildFramedCore` 사진 분기가 `shadeFrameProfile({box:true})`(홈·리베이트 끔) 뒤에 `shadeBoxWalls`(자산 벽 평균 유지, 네 벽 차이만 장면 빛으로 · `applyRailGain`).
  `measureAssetLight` 는 `meta.wallFrom` 이 있으면 앞면만 잰다. 사진을 못 받으면 `style.fallback`(코드 박스):
  안쪽 벽 `drawBoxWalls`(앞면과 같은 결 `paintMaterialStrip` · 벽마다 `BOX_WALL_BASE ± BOX_WALL_DIR·litIn` · 뒤로 `BOX_WALL_BACK` · 빛 오는 쪽 벽의 매트 그림자).
  플로터는 그대로 `drawFloaterTray`. 매트 없는 (코드) 박스는 `floatMountShadow` 없음 · 바탕은 벽 색.
- **2차 사진 액자**(2026-10-26) — 플로터 5종도 사진(`X-floater.png`, `deep:true` — 박스와 같은 `refine_deep`·`shadeBoxWalls` 경로, `rail:FLOATER_RAIL`, 코드 플로터는 `fallback`).
  `shadeFrameProfile` 은 `o.deep` 을 보고 끈다(이름은 `box` 변수 그대로). 슬림 블랙·화이트 → `black-thin`·`white-thin` 사진 · 몰딩 4종(`maple`·`silver`·`black-wide`·`white-wide`)은 FRAMES 맨 뒤.
  사진으로 대신한 코드 액자는 `hidden:true, alias` — FRAMES 에 남고(번호·하니스) `ui.js frameGroups` 가 거르며, 기억된 `prefs.frame` 이 숨긴 액자면 `alias` 로.
  묶음은 `FRAME_GROUPS = [[이름, 설명, ids]]` · `frameGroupOf(id)` · `buildFrames` 가 `<span class="group"><b>이름</b><span class="gdesc"> — 설명</span></span>` ·
  `updateFrameLine` 이 고른 액자의 묶음 설명(넓은 칸은 CSS 로 `.gdesc` 보이고 `#framesLine` 감춤). 추출기 `KEYS` 에 champagne·maple·floater·ivory, `QUALS` 에 floater.
- **크기 조절** — `composeScene` 이 사용자 확대가 벽 한계에 막힌 몫을 카메라 확대로(`userS`·`rem`·`zCap`), `ui.js resetAllAdj` 가 한 점 ↔ 여러 점 전환 때 조절을 처음대로.
- **매끈한 마감** — `MATS[black|silver|ivory|white].calm` 만큼 `drawTextureSide` 가 결을 평균색으로 덮고 결 줄 세기를 줄인다. 화이트 플로터(`floater-white`) 추가.
- **박물관 색 벽** — `frontend/scripts/recolor-wall.py` 로 네이비 ← wall21 차콜 · 버건디 ← wall24 테라코타 · 포레스트 그린 ← wall22 올리브(OKLab 편차를 목표 평균색에,
  결의 세기가 원본과 같게). `scenes.json` 에 각 원본 벽 값을 옮겨 3개 추가. (10-25 판은 wall26 상대 밝기 × 목표 색이라 결이 없었다.)
- **벽 3종**(2026-10-26, GPT) — `wall30-red-brick`·`wall31-fieldstone`·`wall32-leaf-shadow`(×2 업스케일, 썸네일 `walls/thumbs/`). scenes.json 은 화이트 플라스터 항목 복사 + 잰 `lightDir`·`regionCm`·`wallCalm`.
- **벽 캡션 카드** — 2026-10-25 에 넣고 **2026-11-18 사용자 결정으로 없앴다**(스위치·`captionCard`·`placeWallLabel`·`ArtLookWork.year/medium` 전부 삭제).
- **리넨·스웨이드 매트** — `linenTile`(굵기 편차 있는 평직, 실 단면 명암) · `suedeTile`(두 번 흐린 잡음 + 가로 결) · `matSurface` 가 고른다. 화면은 `MAT_COLORS` 의 세 번째 값.
- **여러 점** — `groupLayout`(row·col·grid·big·stairs, cm) · `groupPiece`(판 + 실치수: 높이 = 적힌 세로, 폭 = 사진 비율) → `composeScene` 의 `group`(칸마다 `rect` 0~1 · 판 · 원형 여부).
  엔진은 `groupItems` 로 칸 quad 를 만들어 그림자(한 경로) · 워프(칸마다 `buildInsert`, 한 GL 화면에 `keep` 으로 이어 그리고 한 번 읽음) · cornerAO(칸마다). 화면은 `ui.js` 의 `multi`·`imgCache`·`syncGroup`·`cycleGroupLayout`, 측정 훅 `__artlook.items`.
- **끄는 동안(초안)** — `draftOf`(작품 긴 변 1000px, WeakMap) · `framedFor`(판 캐시 8개, 키 = 작품·액자·매트·원·광원·해상도 추정 등) · 합성 배율 1. `scene.js warp` 는 판 bbox 만 scissor.
  손을 떼면 `buildFramedCore` 를 바로 부르는 원래 경로로 한 번 더 그린다(최종 그림은 바뀌지 않는다).
- 검증: HEAD ↔ 지금 픽셀 비교(세션 스크래치 `frameit/regress/`) · 단위 `artlookFrameItAdds.test.ts` · e2e `75-artlook-frameit-adds.spec.ts` · `scratchpad/vt/leak.mjs` · `nomat.mjs`.

### ArtLook 편집 화면 개편 (2026-11-17, CLAUDE.md 85)

리뷰(퀄리티·UX) → 계획 `scratchpad/artlook-review/PLAN.md` → 구현. 진행·수치는 같은 폴더 `PROGRESS.md`.

**결과물(엔진, `scene.js`·`index.html`)**
- 그림자: 모서리 그늘을 액자 앞면 quad 로 클립(`cornerAOClip`) · 투영 1.5배(`castGain`), 접지는 그대로. URL `?cast=&contact=&aoclip=` 로 비교.
- 실내 7장 2508px + `srcScale:2` → 저장본 1:1 1568² · 9:16 1080×1920. `compose()` 의 `keepZoom` 이 구도를 예전과 같게 묶는다.
- 워터마크 'Link' 는 `watermarkRedReadable`(배경 평균 대비 명암비·OKLab ΔE)로 빨강/흑백을 고른다.
- 색 옮긴 사진 액자: `PHOTO_TINTS`('<원본>@<이름>' → 원본 사진·목표 색·결 색 배율) → `registerPhotoTints`(frames.json 이 올 때 같은 메타로 열쇠 등록) →
  `ensurePhotoFrame` 이 원본을 받아 `tintImage`(OKLab 평균 이동) → `gradeImage` → `measureAssetLight`. 파일은 늘지 않는다.

**화면(`ui.js` · `index.html`)**
- 탭 `reco · works · frames · scenes · finish`. 좁은 칸 칩 칸 176px(`--pane-h`).
- 추천 조합 `PRESETS` → `applyPreset`(상태를 한꺼번에 바꾸고 `requestRender` 한 번) · 칩 그림 `presets/<id>.webp`.
- 액자 `FRAME_SHAPES`(모양 → 재질 `[id, 이름, 재질 키]`) · `selectShape`(같은 재질 → `MAT_NEAR` → 첫 재질) · `syncFrameControls`(코드로 바꿔도 모양 줄이 따라온다) · 칩 그림 `frames/corners/<id>.webp`.
- 크기 칩 `HOSU` · `workOf`(넘겨받은 작품의 사본에 `artlook:sizes` 의 크기를 얹는다) · `setWorkSize` · 직접 입력 창 `#sizeSheet`.
- 배경 `#sceneKinds`(좁은 칸에서 고른 무리만) · 마무리 `#capSwitch`(`captionState` 가 못 붙이는 이유를 준다).
- 편집 전용 화면: `.bare`(바깥 창이 1024px 미만인 iframe) → 머리 `#closeX`·`#saveOpen`, 저장 창 `#saveBox` 로 `#actions` 를 옮긴다(`placeActions`). 확대 단추 `placeZoom`.
- 읽기 전용 훅: `window.__artlookRenders`(그린 횟수) · `__artlookPresets`(굽기) · `__artlookShapeOf(id)`(테스트·하니스).

**바깥(React)**
- `lib/siteMode.ts isArtLookEditor` · `hooks/useArtLookBare.ts`(`ARTLOOK_BARE_MEDIA`) → `Layout` 이 틀을 빼고 `MyPage` 가 여백·제목 줄을 뺀다.
- `lib/artlook.ts` — 메시지 `artlook:goto {to:'close'}` · 로그아웃 때 `artlook:sizes` 도 지운다.

**칩 굽기** `frontend/scripts/build-artlook-thumbs.mjs` — 모서리 칩(흰 플라스터 · 데모 그림 · 매트 5%, 조각 왼쪽 위 190px → 96px) · 추천 조합 칩(224px) · 배경 썸네일.

**품질 관문(색 옮긴 액자)** `scratchpad/artlook-review/wp9.mjs`(액자별 렌더) · `wp9assets.mjs`(엔진이 그리는 액자 사진) · `wp9gate.py`(G1~G6) +
`scratchpad/vt/sweep.mjs frames`·`sweepcheck.py` · `nomat.mjs`(`NOMAT_OUT`)·`nomat.py`(`NOMAT_DIR`) · `framelight.mjs` · 시트 `wp9sheet.cjs`.

**2026-11-18 사용자 지적 셋 뒤** — ①공간(실내) 장면은 자동 프레이밍이 카메라를 당기지 않는다(`scenes.json maxZoom:1` → `scene.js composeScene`, 방 전체가 보이고 작품은 실제 크기로 작게).
②벽 캡션 카드는 크기·자리를 다시 짰다가(화면 기준 크기·작품 오른쪽 아래) 같은 날 **기능째로 뺐다** ·
③작품 자리·크기는 캡션 몫으로 흔들지 않는다(옛 `labelU` 삭제). 추천 칩 중 실내 셋(cube·living·home)을 다시 구웠다.
측정 하니스 `scratchpad/artlook-review/fb/`(`measure.cjs` 배경별 작품 크기·당김 · `zoomsheet.cjs` 실내 당김 비교 · `capsheet.cjs` 는 캡션을 뺀 뒤로 쓰지 않는다).

### 아트링크 주최 공모의 제목·소개 고치기 (2026-10-26, CLAUDE.md 76)
- `PATCH /exhibitions/:id/title`(`routes/exhibition.ts`, `authorize('ADMIN')` + `assertCanManageExhibition` + `hostType==='ADMIN'`) → 제목 저장 + `syncExhibitionChatTitle`(`lib/chat.ts`, 단톡방 이름).
  `approval.ts` 의 수정 요청 승인도 제목이 바뀌면 같은 함수를 부른다. 소개는 기존 `PATCH /:id/description`.
- 화면: `components/admin/HostedContentEditModal.tsx`([주최 공모] 카드 [제목·소개 수정] — 제목 input + `LazyRichTextEditor`, 바뀐 것만 PATCH, 닫기 전 `ConfirmDialog`) ·
  `ExhibitionDetailPage` 제목 옆 [수정](`canEditTitle`). 권한 판정 `lib/exhibitionHost.ts canEditTitle` · `EXHIBITION_TITLE_MAX`(100).


### 공모 일정 달력 · 홈페이지 프로필 사진 (2026-10-28, CLAUDE.md 77)
- **일정 달력**(Skyscanner 가는 날/오는 날 방식): 판단 `frontend/src/lib/scheduleCalendar.ts`(순수 — `stepMin`·`applyPick`·`monthGrid`·`todayKst`·`exhibitionSchedule`),
  화면 `components/shared/SchedulePicker.tsx`. 갤러리 공모 등록(`MyPage` 일정 구역)·아트링크 주최 공모 등록(`HostedExhibitionsSection`)이 같이 쓴다.
  칸 = 버튼(id 는 예전 그대로 `ex-start`…, 주최 `hosted-…`) → 넓은 화면은 칸들 아래 패널(칸 폭 ≥560px 이면 두 달) / 휴대폰(<640px)은 아래에서 올라오는 창(z-50, 한 달).
  고르면 다음 칸으로(`applyPick` — 순서가 깨진 뒤 칸은 '' 로 비운다), 마지막이면 닫힌다. 고를 수 있는 날 = 한국 오늘 이후 + 앞 칸 + 간격(마감 이후 자료 제출·전시 시작은 다음 날부터).
  값은 그대로 'YYYY-MM-DD' — 저장·임시저장·서버 검사(`validateExhibitionDates`)는 바뀌지 않았다. E2E 는 `pickSchedule`(e2e/lib/helpers.ts).
- **프로필 사진**: `Portfolio.showAvatar Boolean @default(false)`(마이그레이션 `20261028120000_portfolio_show_avatar`). `PUT /portfolio` 는 보냈을 때만 바꾸고(boolean 아니면 400),
  공개 `GET /portfolio/:id` 가 `showAvatar` 를 싣는다(사진 주소는 원래 싣던 `user.avatar`). `HomepageView` 가 켜졌고 사진이 있을 때 이름 위에 원(PC 112px · 휴대폰 80px · 미리보기 64px)을 그리고
  이름을 한 단계 줄인다(6xl→5xl · 4xl→3xl). 편집은 [소개] 맨 위 `ProfilePhotoField`(sections.tsx) — 업로드는 `lib/avatarUpload.ts uploadAvatar`(프로필 카드와 공용, 즉시 저장), 보이기는 [저장].
- **포스터 미리보기**(같은 날): `EditableField.tsx HeroImageEdit` 에 `fit` — `contain` 이면 흐린 배경(같은 사진 blur) + `object-contain`(목록 카드 `SkeletonImage blurFill` 과 같은 모양).
  공모 등록(갤러리)·주최 공모 등록(210:297)·전시 등록(4:3)이 쓴다.
- **홈페이지 [수정] 자리**: `HomepageView` 의 `ownerAction`(주인만, PortfolioPage 가 넣는다) — 머리말 격자 `grid-cols-[minmax(0,1fr)_auto]` 의 오른쪽 위 칸. 액션 줄은 휴대폰 둘째 줄 · PC 오른쪽 아래.
- **주최 공모 등록 폼**(같은 날): `HostedExhibitionsSection` 의 폼을 갤러리 공모 등록(MyPage)과 같은 `FormSection`/`FormField`/`formInputCls` 틀로 — 1 진행 범위 · 2 운영 갤러리(`GalleryPicker bare`) ·
  3 공고 내용(포스터 168px + 구분·지역·제목·모집 인원, 소개, 첨부) · 4 일정(`SchedulePicker` form, 칸 id `hosted-*`) · 5 추가 질문. 등록 로직(`submit`·`createMutation`·확인창)은 그대로.


## iOS 앱 — 같은 껍데기 (2026-11-12, CLAUDE.md 80)

안드로이드 앱(아래 절)을 iOS 로 옮겼다. **웹·서버는 한 벌** — 웹은 `lib/native.ts` 에 `nativePlatform()` 만 더했고, 서버는 FCM 메시지에 `apns` 블록과
유니버설 링크 검증 파일(`/.well-known/apple-app-site-association`, `APPLE_TEAM_ID`)을 더했다.

| 일 | 안드로이드 | iOS |
|---|---|---|
| 프로젝트 | `mobile/android`(Gradle) | `mobile/ios/App`(Xcode, SPM) |
| 앱 전용 플러그인 `ArtLinkShell` | `ArtLinkShellPlugin.java` — `MainActivity.registerPlugin` | `ArtLinkShellPlugin.swift` — `ShellViewController.capacitorDidLoad` |
| 화면 자리 | 상태표시줄 자리 흰색(테마) | `ShellContainerViewController` 가 WKWebView 를 안전 영역 안에만 |
| 뒤로가기 | `backButton` → 창이면 Esc, 아니면 이전 화면 | 왼쪽 끝 밀기(`allowsBackForwardNavigationGestures`) |
| 내려받기(주소) | DownloadListener → 시스템 | `shouldOverrideLoad`(`<a download>`·`/uploads/`) → 사파리 |
| 푸시 토큰 | FCM 토큰 그대로 | `AppDelegate` 가 APNs → FCM 토큰으로 바꿔 플러그인에 |
| Firebase 설정 | `google-services.json`(없으면 플러그인 미적용) | `GoogleService-Info.plist`(없으면 빌드 단계가 안 넣고 configure 안 함) |
| 카카오 로그인 | 카카오 SDK v2-user 2.26.0, `AuthCodeHandlerActivity` | 카카오 iOS SDK 2.30.0, `SceneDelegate` 가 `kakao<키>://oauth` 처리 |
| 앱으로 여는 링크 | App Links(`assetlinks.json`, `ANDROID_CERT_SHA256`) | 유니버설 링크(AASA, `APPLE_TEAM_ID`) — 경로 목록은 같다 |
| 확인 도구 | `scripts/emu.sh` | `scripts/sim.sh` |

## 안드로이드 앱 — Capacitor 껍데기 + 푸시 (2026-11-09, CLAUDE.md 79)

사용자 결정: 지금 모바일 웹과 **똑같은 화면**을 앱으로 싸고 알림만 더한다 · 안드로이드 먼저(iOS 는 Apple 개발자 계정·맥이 생긴 뒤). 계획·검증 체크리스트는 `mobile/PLAN.md`.

```
 [사용자 폰]                                [Render — artlink.cc]                     [Firebase]
 ArtLink 앱(cc.artlink.app)                 Express + React 빌드(웹과 같은 것)
  └ WebView ── https://artlink.cc ────────▶ 페이지·API 그대로
      └ lib/native.ts(앱일 때만)
          · 내려받기 → 공유 창                Notification 쓰기 ─▶ Prisma 갈고리 ─▶ lib/push.ts ─▶ FCM ─▶ 폰 알림
          · 뒤로가기 · 앱 링크                 PUT/DELETE /api/push/tokens (PushToken)
          · 푸시 토큰 등록/해제               /.well-known/assetlinks.json (App Links)
  └ ArtLinkShell(앱 전용 Java 플러그인): info()·intent://·내려받기 넘기기
```

- **`mobile/`** — `capacitor.config.ts`(`server.url` = `ARTLINK_APP_URL` 또는 실서버 · `appendUserAgent: 'ArtLinkApp/1'` · `errorPath: offline.html` · `allowNavigation` 카카오 로그인 3곳 ·
  SystemBars LIGHT · 스플래시 3초 상한) · `android/`(cap add 산출물 + `ArtLinkShellPlugin.java`·`MainActivity.java`·매니페스트·밝은 테마·아이콘) · `www/offline.html`(첫 화면을 못 불러올 때 — 앱 안의
  `https://localhost/offline.html` 이라 [다시 시도]가 갈 서버 주소를 `scripts/post-sync.mjs` 가 sync 뒤 채운다) · `scripts/`(env.sh · emu.sh · ui_find.py · cdp.ps1 · make-icons.py · post-sync.mjs) · `assets/`(아이콘·스플래시 원본).
  npm 스크립트: `sync`(cap sync + post-sync) · `build:debug`.
- **웹 쪽(`frontend/src/lib/native.ts`)** — `isNativeApp` · `shellInfo`(ArtLinkShell.info, `{plugin}` 으로 감싸 받는다) · `saveFile`(Filesystem 캐시 1MB 조각 → Share) · `shareLinkNative` · `handleBackButton` ·
  `appPathFor`(앱 링크·알림 주소 → 앱 안 경로, `resolveSiteLink` 재사용) · `registerPush`/`forgetPushToken`/`openNotification`/`onPushReceived` · `cleanOldExports` · `useNativeBridge(userId)`(App.tsx).
  붙인 곳: `operationPdf.triggerDownload`(모든 파일) · `portfolioFormats` PPTX(blob → triggerDownload) · 캡션 HWP 두 곳 · `PortfolioPage`·`ArtworkViewer` 공유 · `authStore.logout` · ArtLook `ui.js`(nativePromise, `window.top`).
  모달 세 개(`ImageLightbox`·`ArtworkDetailModal`(+좋아요한 사람·전시 초대)·`InviteApplyModal`)에 `role="dialog" aria-modal` — 앱 뒤로가기가 창만 닫는다.
- **서버** — `lib/push.ts`(`pushItemsFor` 판정 · `queuePush` 같은 틱 묶음 · `deliver` 토큰 조회(탈퇴 제외) → `sendEach` 500개씩 → 죽은 토큰 정리 · `pushIdle`) ·
  `lib/prisma.ts`(`$use` 미들웨어 한 번 + `setNotificationHook` 자리) · `routes/push.ts` · `lib/assetLinks.ts` + `index.ts` 의 `/.well-known/assetlinks.json` · 탈퇴(`DELETE /auth/me`)가 토큰 삭제.
  메시지: 제목 'ArtLink' · 본문 = 알림 문구(180자) · data `{linkUrl, notificationId, type}` · android `{priority high, channelId 'artlink', color #c4302b, tag}`.
- **빌드 산출물**: 웹 번들에서 `@capacitor/*` 만으로 된 청크는 `capacitor-*.js` 이름(vite `chunkFileNames`) → 서비스워커 미리받기에서 뺀다. 브라우저는 처음부터 끝까지 그 청크를 안 받는다.
- **확인한 것(에뮬레이터, 로컬 서버)**: 홈·상태표시줄(흰색) · 뒤로가기(창만 닫기 / 이전 화면 / 앱 내리기, 다시 열면 그대로) · 벨 알림 → 그 문의가 펼쳐진 고객센터 · 앱 링크(켜진 채·꺼진 채, 목록 밖 경로는 안 받음) ·
  사진 선택기로 3장 올리기 · 포트폴리오 PDF(23쪽 6.7MB)·ArtLook PNG → 공유 창(기기에서 꺼내 파일이 온전한지 확인) · 인스타 링크 → 크롬 · 파일 주소 → 시스템 '열기' ·
  카카오 로그인 화면이 앱 안에서 열림 · 키보드가 입력칸을 가리지 않음. **못 본 것**: 카카오톡 앱 전환 로그인(카카오톡이 깔린 기기) · 실서버 App Links 검증.
- **FCM 실제 수신(2026-11-11, Firebase `artlink-56a2b`)**: 로그인 직후 허용 창 → 토큰 저장 · 앱을 보는 중엔 시스템 알림 없이 벨 갱신 · 내려 둔 채·프로세스가 죽은 채 상단 알림 → 누르면 그 화면 ·
  대화 2통 = 2번 울림(서랍 한 칸) · 좋아요 두 사람 = 1번 · 로그아웃 뒤 안 옴. 이때 찾은 것 둘 —
  **`lib/popupHold.ts`**(알림으로 들어온 화면에선 소개·홈페이지 팝업이 기다린다 — 꺼진 앱을 켜면 '하루 첫 방문'이라 소개 팝업이 그 문의를 덮었다) ·
  **`lib/scrollToTarget.ts`**(크롬 124 WebView 는 overflow:hidden 요소의 scroll-margin 을 무시해 `scrollIntoView` 가 제목을 상단바 뒤에 붙였다 — 여백을 직접 계산).
- **카카오톡처럼**(2026-11-11): 대화 푸시는 제목 = 보낸 사람·방 이름, 본문 = 메시지(`lib/push.ts chatStyle` ← `lib/chat.ts splitChatNotice`) · 앱이 앞이면 위쪽 배너
  (`lib/pushBanner.ts` 판정 + `PushBanner.tsx`, 그 화면을 보고 있으면 안 띄움) · 채널은 중요도 높음 + 진동 · **방마다 알림 끄기**(`ChatParticipant.muted`, `PATCH /chats/:id/mute`).
- **알림 제목은 종류별**(`lib/push.ts PUSH_TITLES`) · **바깥 사이트의 HTTP 오류 페이지는 그대로**(`ArtLinkShellPlugin` 이 Capacitor WebViewClient 를 바꾼다 — 기본은 어느 사이트든 4xx·5xx 를
  오류 화면으로 바꿔 카카오 KOE 안내를 가렸다). 개발 앱의 카카오 로그인은 localhost 돌아올 주소가 미등록이라 KOE006(실서버 앱은 해당 없음).

## 커뮤니티 블로그형 글쓰기 — 글 문서 · 탭이 곧 칼럼 · 자동 저장 (2026-11-13, CLAUDE.md 80)

사용자 결정: 칼럼(작업일지·꿀팁·전시 후기·전시 준비)을 따로 만들지 않고 **커뮤니티 글쓰기 전체**를 블로그형 편집기로 · 칼럼은 **탭** · 커뮤니티 목록·글 화면도 다시. 기록 `scratchpad/column-editor/PLAN.md`.

```
 글쓰기 /community/write · /:id/edit  (Layout 밖, 편집기 lazy)           서버 /api/community
  PostEditor(TipTap) ─ 2초 쉬면 ─▶ PUT /drafts/:id {baseRev} ───────▶ PostDraft (rev 맞을 때만 · 아니면 409)
   │  사진 ─▶ POST /api/upload/post-image ─▶ 파일 + t240·t800·t1280 + PostAsset(올린 사람·치수)
   │  이 기기 보관(postBackup) · 로그인 풀림/새 배포에도 안 날아감
   │  동영상 ─▶ POST /api/upload/post-video(25MB) ─▶ 파일 + PostAsset
   └ [등록] ─▶ POST /community {title, doc, categoryId, anonymous, draftId}
                 └ sanitizePostDoc(publish) ─▶ Post{doc, body(글), images, videos, poll, excerpt(리드)}   (목록 그림 = 첫 사진)
                 └ 탭 규칙(communityAccess) · 필진 탭 실명 글이면 이웃에게 POST_NEW
 읽기 /community/:id ── GET /community/:id ─▶ PostBody(편집기 없이 React 요소: 사진·넘겨 보기·동영상·투표) · 작성자 카드 · 이 탭의 다른 글
                         {comments(맨 위 + replies), profiles(실명 → 홈페이지·소개), poll(결과는 투표한 사람·글쓴이·관리자·마감 뒤)}
      투표 ─▶ POST/DELETE /community/:id/poll ─▶ PostPollVote · 답글 ─▶ POST /:id/comments {replyTo} ─▶ COMMENT_REPLY(?comment=)
 목록 /community     ── GET /community?category&policy=writers&take&page ─▶ rowSelect(문서 JSON 안 읽음) · 페이지 번호(20개/쪽)
```

- **데이터**(마이그레이션 `20261113120000_community_editor` 하나 — 로컬 확인 중 둘이던 것을 합쳤다. 아직 배포 전)
  - `Post` + `doc Json?`·`docVersion`·`excerpt`·`videos String[]`·`poll Json?` — `body`(글만)·`images`(사진 순서)는 서버가 문서에서 뽑아 채운다(멘션·검색·공유 미리보기·옛 화면). 표지 칸은 없다(첫 사진).
  - `PostComment` + `parentId`(맨 위 댓글, Cascade) · `replyToId`(답글의 답글, SetNull) · `deletedAt`(답글이 남아 자리만 둔 것).
  - `PostPollVote`(postId · userId · optionId unique) — 투표의 표. 보기 id 는 화면이 만든 무작위 값(글자를 고쳐도 표가 따라간다).
  - `PostCategory` + `writePolicy all|writers|admin`(옛 `writeAdminOnly` 와 맞춘다) · `layout list|card` · `allowAnonymous` · `description`.
  - `PostDraft`(authorId · postId? unique · categoryId? · anonymous · title · doc · images · videos · rev) — 새 글 작업본(30개)과 고치기 작업본(글당 하나). 고치는 작업본은 `pollLocked`(그 글 투표에 표가 있나)를 함께 준다.
  - `PostAsset`(url unique · userId · width · height) — 글쓰기로 올린 사진의 주인과 치수. 정리의 근거.
  - `CommunityWriter`(userId PK · addedById) — 필진.
- **문서 규칙**(`lib/postDoc.ts` 서버 ↔ 화면 거울): 블록 `paragraph·heading(2·3)·bulletList·orderedList·blockquote(line=인용구·pull=강조 문장)·horizontalRule·figure·gallery·callout(tip·note)·youtube(붙여 넣기만)·video(파일, 10개)·poll(한 글에 하나, 보기 2~10)`,
  서식 `bold·italic·underline·strike·highlight·link`, 사진 크기 `text·wide·full` 또는 직접 정한 폭 `displayWidth`(px, 사진 160·모음 320 ~ 1040 — 정했을 때만 싣는다, 2026-12-29), 모음 배치 `row·grid·slide`(12장), 한도(글자 3만 · 사진 100 · 블록 1,500 · JSON 60만 자).
  등록은 엄격(400 이유 목록), 작업본은 느슨(버리고 저장). 사진 치수·큰 썸네일 여부는 `PostAsset` 이 이긴다(`applyAssetInfo`).
- **화면**
  - `components/post-editor/` — `PostEditor`(화면·저장·안내 띠) · `extensions`(figure·gallery·youtube·video·poll·callout·highlight·블록 속성) · `nodes/`(사진·모음·영상·동영상·투표 NodeView, 설명 칸, `ResizeBox` = 양옆 크기 손잡이) ·
    `Toolbar`(PC 위 / 휴대폰 자판 위 — 사진·동영상·투표·인용구·강조 문장) · `formatState`(켜짐 상태 훅) · `PhotoTools`(크기(휴대폰은 막대도)·배치·자르기·설명·대체 글·바꾸기·더하기·풀기·투표 고치기·위아래·삭제) · `CropDialog`(따로 받는 청크) ·
    `PollDialog`(질문·보기·복수·마감 — 표가 있으면 마감만) · `uploadStore`(사진·동영상 동시 2개·재시도·HEIC/크기 검사) · `imageOps` · `postBackup` · `EditorDialog`.
  - `lib/postAutosave.ts` 자동 저장 상태 기계 · `lib/postLayout.ts`(정렬 줄·srcset) · `lib/swUpdate.ts holdReload`(쓰는 중 새 배포 새로고침 미루기) · `lib/axios.ts skipAuthLogout`.
  - `components/post/` — `PostBody`·`PostImage`·`PostGalleryLayout`(넘겨 보기는 한 장씩, 틀은 화면 높이 75% 안)·`PostYoutube`(썸네일 facade)·`PostVideo`·`PostPoll`(정의만/누를 수 있는 것)·`ProfilePopover`(이름 → 홈페이지·이웃). 편집기와 같은 `.post-body` CSS.
  - `pages/CommunityPage`(목록 — 페이지 번호 `components/shared/Pagination`·`lib/pagination`) · `CommunityPostPage`(글 화면 — 답글 한 단계·지운 자리·?comment=) · `CommunityWritePage`(편집기 lazy) · `components/community/PostListItems`·`TabManager`(탭 정책 + 필진).
  - 글의 '읽는 시간'(N분)은 화면에 싣지 않는다(2026-12-11, 규칙 98) — 글 화면 위·목록·홈 칼럼 칸·다른 글·시리즈 모두. 서버 응답의 `readingMinutes` 는 남았고 쓰는 화면이 없다(가드 `noReadingTime.test.ts`).
- **빌드**: 편집기 엔진(`@tiptap/core`)이 든 청크는 `tiptap-*.js` 로 이름 붙여 PWA 미리받기에서 뺀다(두 편집기가 나눠 쓰며 `index-*.js` 410KB 로 떨어졌었다). `PostEditor-*.js`·`CropDialog-*.js` 도 뺀다.
- **확인 데이터**: `backend/scripts/seed-community-demo.ts`(가상 계정 `@community-demo.example.com` · 실제 API 로 올림 · 투표 2·동영상 1·넘겨 보기·답글·지운 자리 · `--clean`) + `scratchpad/community-editor/demo-media.mjs`(ArtLook 렌더 사진) · `demo-video.py`(7초 WebM, Playwright 의 ffmpeg).
- **붙여넣기(2026-12-06)**: Word·한글·엑셀은 글과 함께 '그 부분을 찍은 그림'(image/png)도 클립보드에 올린다 — 글(text/plain)이 있고 HTML 에도 태그 밖 글자가 있으면 **글로 넣는다**(`lib/pasteKind.ts pastedFiles`, ArtTalk 입력칸도 같은 함수). 그림만 온 것([이미지 복사]·캡처)은 사진으로. 회귀 `pasteAndMobileMenu.test.ts` · e2e `79` I · `85` M.
- **2차(2026-11-13 로컬 확인 뒤)**: 표지 고르기 없앰(첫 사진) · 넘겨 보기 한 장씩 · [동영상]은 파일(유튜브는 붙여 넣기만) · 인용구/강조 문장 · 투표 · 답글 한 단계(댓글 @멘션 없앰) · 이름 → 프로필 카드 · 목록 페이지 번호. 규칙은 CLAUDE.md 80 의 '2차'.
- **알림**: 댓글 → 글쓴이 `POST_COMMENT` · 답글 → 받은 사람 `COMMENT_REPLY`(링크 `?comment=`) · 필진 탭 새 글 → 이웃 `POST_NEW` · **글 좋아요 → 글쓴이 `POST_LIKE`(2026-11-14, 글마다 24시간 한 줄로 합침 — `notifyPostLike`, 글마다 advisory lock `LOCK_NS.postLikeNotes`)**.
- **검증**: backend `postDoc.test.ts` 36 · `community-editor.test.ts` 54 · frontend `postDoc`·`postAutosave`·`communityEditorScreens`·`communityRound2` · e2e `79-community-editor` 10(+ `36`·`38`·`39` 새 화면으로) ·
  하니스 `scratchpad/community-editor/{smoke,look,look-editor,look2,editor2}.js`(크롬·사파리 엔진, PC·휴대폰 — 사파리 엔진은 이 PC 에 미디어가 없어 동영상 단계만 건너뛴다). 진짜 휴대폰 자판(에뮬레이터·실기기)은 아직.

## ArtStory 홈 공개 — 블라인드 스토리 방식 (2026-11-14, CLAUDE.md 81)

### 왜
그 전 ArtStory(`/feed`)는 '내가 이웃한 사람 + 나'의 소식만, 로그인해야 보였다. 실서버 9월 말 복제본: 소식 0건 · 이웃 관계 7건 · 하이라이트 0건 —
이웃이 없으니 볼 게 없고 볼 사람이 없으니 아무도 올리지 않았다. 사용자 결정: 블라인드 스토리처럼 **이웃이 아니어도 모두의 소식을 홈에서**.
작업·전시가 중심이되 일상도 괜찮다. 보기·올리기 모두 제품 수준으로, 사용자가 보는 화면엔 설명 문구를 두지 않는다.

### 구성
```
홈 (HomePage)
  배너 → StoryRail ─ GET /stories/public?rail=1 (한 사람당 1장, 12장)
          │  카드(StoryCard 3:5, 사진 contain + 흐린 배경) · PC 화살표 · [소식 올리기] 칸(4장 미만)
          ├─ 누르면 StoryViewer (lazy) ─ 진행 막대(CSS storyFill) · [이전]/[다음] · 밀기 · 좋아요 · 댓글(StoryComments)
          │                              · 공유 · 이웃 · [홈페이지] · 더 보기(신고·그만 보기 / 내 것 / 관리자) · 끝 화면
          └─ 머리 [+](아이콘) → 곧바로 /story/new (StoryComposePage, Layout 밖 — 한 페이지: 색 바탕 글 · [사진] · 사진 위 글 [Aa])
       → ArtWorks …
/feed (FeedPage, 비회원 가능 · 가운데 메뉴/하단 탭 [ArtStory]) 탭 [전체 · 이웃 · 내 소식] · 격자 · ?story=&comment= 딥링크 · 하이라이트 · 그만 본 사람
사진 + 사진 위 글 = StoryPhoto (카드·보기 화면·올리기 화면이 같은 부품 — containBox 안 비율 좌표, 글자 크기는 사진 폭 비례)
하이라이트 (HighlightViewer) = StoryViewer + 이름·관리 단추
관리자 [신고 관리] 맨 위 StoryReportsSection (GET /stories/reports · PATCH /:id/hidden · DELETE)
```

### 규칙이 사는 곳
- 서버 `backend/src/lib/storyRules.ts`(바탕색 이름 · 신고 사유 · 3명 · 하루 10개 · 줄 12장) ↔ 화면 `frontend/src/lib/story.ts`(거울 + 넘김 시간 · 본 소식 기억 · 줄 순서 · 손동작 · 다음 자리).
- 쓰던 소식 `frontend/src/lib/storyDraft.ts`(계정별 · 7일 · 올라간 사진 주소 · 사진 위 글).
- 사진 위 글 `Story.overlays` JSON `[{i,text,x,y,size,style}]` — 서버 `cleanOverlays`(사진을 거르면 번호를 다시 매긴다 · 80자 · 0.05~0.95 · 사진 하나에 하나), 화면 `overlayFontPx`·`containBox`·`clampOverlayPos`.
- 작성자 홈페이지 주소 `backend/src/lib/authorProfiles.ts` — 커뮤니티와 같이 쓴다(그 전엔 community.ts 안에 있었다).
- 잠금 `LOCK_NS.storyLikeNotes`(7109) · `storyDaily`(7110).

### 사용자 지적으로 정한 것
- 동그라미 줄(인스타식 — 이웃·팔로우한 사람의 소식처럼 보인다) → **세로 카드 줄**(블라인드 화면).
- 휴대폰 올리기가 휑하다 → 빈 편집 화면을 없애고 **고르는 창 → 화면 가득 편집**.
- PC 아래 스크롤바가 '끝'처럼 보인다 → **화살표로 넘기기** + 보기 창 양옆에 앞뒤 소식.
- PC 에도 댓글·좋아요·공유 → 댓글은 보기 창 오른쪽 칸.
- '누구나 올리고 모두가 봐요' 등 설명 문구 → 전부 뺐다(소스 가드).
- (2차, 같은 날) 테두리 '올리기' 단추가 홈 칸들과 결이 안 맞다 → **테두리 없는 [+]** · 사진/글을 먼저 고르는 창 없이 **[+] → 곧바로 한 페이지**(인스타처럼) ·
  **사진 위 글**(꾸밈·크기·끌어 옮기기) · ArtStory 는 누구나 보니 **가운데 메뉴**로(마이페이지 메뉴에서 뺐다) ·
  인기글 옆 반쪽이 비어 있다(진행중인 전시 0건) → 홈 아래 칸을 **한 격자에 흘려 넣는다**(인기글 옆이 마감임박 공모 · 빈 칸은 자리를 안 차지 · 혼자 남은 칸은 두 칸 폭).

### 검증
- backend `story-public.test.ts`(22) · frontend `story.test.ts`(21) · `navLinks`·`myPageMenu`·`softKeyboard` · e2e `80-artstory-home.spec.ts`(6 — B 가 한 페이지 → 사진 위 글 → 끌기 → 카드·보기 화면 같은 자리) · `30`·`37`·`50`·`69` D · 홈·메뉴·팝업 116개.
- 하니스 `scratchpad/artstory/look.js` — 크롬·사파리 엔진 × 휴대폰·PC 42·38 확인(+ 가운데 메뉴/하단 탭 · 홈 아래 칸 · 한 페이지 올리기 · 사진 위 글 끌기 · 카드·보기 화면의 글).
  커뮤니티 하니스(`look2`·`editor2`)도 같은 날 크롬·사파리 × PC·휴대폰 122 확인.
- **안드로이드 앱(에뮬레이터)** — ArtStory·커뮤니티를 손가락 탭·밀기·자판·안드로이드 사진/동영상 선택 창·공유 창·뒤로가기·푸시(앞: 배너 / 뒤: 알림 서랍 → 그 댓글)로 끝까지 눌러 봤다(CLAUDE.md 81).
  거기서 고친 것: 자판이 떠 있으면 하단 탭바 감추기(`hooks/useSoftKeyboard.ts`) · 꾸밈·크기·바탕색 단추가 글 칸 포커스를 안 뺏기.
- 확인용 데이터 `backend/scripts/seed-story-demo.ts`(가상 계정만 — 사진 위 글 넷 포함).
- 아직: 실기기(아이폰 사파리 · 실제 안드로이드 폰).


## 휴대폰·앱 홈 — 배너 아래를 탭으로 (2026-11-14, CLAUDE.md '홈 레이아웃')

휴대폰 홈은 칸이 세로로 이어져 3,225px(화면 3.8장)이었다. 768px 미만(휴대폰·앱)에서만 배너 아래 칸들을 탭 한 줄로 바꿔 한 번에 한 칸만 보인다(1,300~1,400px). PC·태블릿은 그대로.

- **흐름**: `pages/HomePage.tsx` 가 `useMediaQuery(HOME_TABS_MEDIA)` 로 하나만 그린다 — 휴대폰이면 `components/home/HomeTabs.tsx`, 아니면 지금 칸들(`home-widgets`).
  두 벌을 CSS 로 감추면 ArtWorks 가 시드 둘로 두 번 받아 온다.
- **탭**(`lib/homeTabs.ts`): ArtWorks · ArtStory · 인기글 · 칼럼(2026-12-10 — 그 전엔 넷째가 마감임박 공모, 지금은 PC 에만). 진행중인 전시·주목할 갤러리는 '일단' 뺐다(사용자 결정). 처음은 ArtWorks.
  `visibleHomeTabs(empty)` — 늘 있는 칸은 비었다고 알려 오기 전까지, 빌 수 있는 칸(칼럼)은 내용이 있다고 알려 온 뒤에만 탭이 생긴다. 옛 기록의 `homeTab: 'closing'` 은 첫 탭으로 연다.
  ArtStory 칸은 `StoryRail rows={2}` — 카드 두 줄(CSS grid `grid-flow-col grid-rows-2`, 위→아래→다음 칸). 칸 폭은 화면 폭의 2.8칸(118~140px, 셋째 칸이 늘 조금 잘려 보이게), 비율 2:3. PC 는 3:5 한 줄(기본 `rows=1`).
  마우스로 볼 때(좁은 PC 창)는 두 줄에도 양옆 화살표(`pointer-fine:grid`, 두 칸씩) — 손가락 화면엔 없다.
  `resolveHomeTab(state.homeTab, tabs)` — 되살린 탭이 줄에 있으면 그 탭, 아니면 첫 탭.
- **칸**: 네 칸을 모두 띄워 두고 `hidden` 으로 고른 칸만 보인다(다시 띄우면 작품이 바뀌고 소식 줄이 보던 자리를 잃는다). 각 칸 컴포넌트에 `bare`(제목 줄 대신 `HomeTabHead` — 오른쪽 단추만,
  링크는 `HomeTabAll` [전체 보기])와 `onEmpty`(답이 오면 useLayoutEffect 로 비었는지 알림 — ArtWorks·StoryRail·HomeColumn)를 더했다. PC 경로는 두 값을 안 넘겨 예전 그대로다.
- **고른 탭 기억**: 주소는 `/` 그대로, `navigate(같은 주소, { replace, state: { …, homeTab } })`. 뒤로 오면 그 기록의 state 로 되살아나고, 새로 열면 첫 탭.
- **탭 줄**: `PageTabBar`(sticky, 상단바 아래 64px). 고른 탭이 줄 밖에 걸치면 가로로 밀어 보인다. 내린 채로 탭을 바꾸면 칸을 바꾼 뒤(useLayoutEffect) 줄이 붙는 자리로
  스크롤 — 먼저 스크롤하면 크롬 scroll anchoring 이 5~6px 옮겼다. 칸 묶음 최소 높이 = 100svh − 상단바 − 탭 줄 − 하단 탭바(짧은 칸에서도 화면이 끌려 올라가지 않게).
- 회귀: `frontend/src/__tests__/homeTabs.test.ts`(18) · e2e `81-home-tabs.spec.ts`(6 — 순서·한 칸만·[전체 보기]·소식 두 줄·sticky·뒤로·빈 칸·PC 그대로) · 26·31·36·80 은 칸을 `home-panel-<id>`·탭으로 찾게 고쳤다.

## ArtStory [전체 보기] — 무작위 순서 · 최근 30일 (2026-11-14, CLAUDE.md 81)

사용자 결정: "새로고침하면 안 본 스토리 걍 랜덤으로, 대신 너무 오래된 건 안 뜨게 · 이미 본 건 새로고침 시 후순위로".

- 서버 `GET /api/stories/public` — 공개 목록(홈 줄·전체)은 최근 `STORY_PUBLIC_DAYS`(30)일 안만. `?seed=N&seen=1,2&offset=K` 면 `lib/storyOrder.ts shuffledStoryIds`:
  하루 안 된 내 소식(최신순) → 안 본 남의 소식(`storyRank(seed, id)` 로 정렬 — 하나가 빠져도 나머지 순서 그대로) → 본 소식·하루 지난 내 소식(최신순). 후보는 최근 것부터 `STORY_SHUFFLE_MAX`(1000).
  `nextCursor` = 다음 offset. 시드 없으면 예전처럼 최신순 + (시각, id) 커서.
- 화면 `FeedPage` — [전체] 탭은 `{ seed, seen }` 을 열 때 한 번(`readSeenStories`) 찍어 쿼리 키(`['stories','public',seed]`)로 쓴다. 기록(location.key)마다 기억해 뒤로 오면 같은 순서,
  [새로고침]·새로 들어오기·페이지 새로고침이면 새 순서(그사이 본 소식은 뒤로). 쪽을 이을 때 id 로 겹침을 거른다.
- 회귀: `backend/src/__tests__/story-public.test.ts`(30일 · 무작위 · offset · 내 소식 맨 앞 · 빠져도 순서 그대로) · `src/lib/__tests__/storyOrder.test.ts` · 프론트 `story.test.ts` · e2e `81` G·H.

## 작가·갤러리 홈페이지 — '내 사이트' 모드 · 버튼 한 벌 · [소식] 탭 · 작품 페이지 · 문의 (2026-11-14, CLAUDE.md 82)

### 왜
작가들은 공개 페이지(`/@핸들`)를 인스타·명함에 '내 홈페이지'로 걸어 둔다. 그런데 화면 위·아래에 아트링크 상단바·하단 탭바·회사 정보가 그대로 있어
아트링크 안의 프로필로 읽혔고, [문의하기]·[이웃 추가]·[공유] 단추가 모양이 제각각이라 "튄다·일관성 없다"(사용자 지적).
계획 `scratchpad/homepage-product/PLAN.md` · 목업 캔버스(비공개). 사용자 결정: 방문 통계는 뺀다 · 이미 올린 작가들이 있으니 **지금 [꾸미기]와 엮는다** · 갤러리 PC 화면도 같이 ·
§9 확인 사항은 계획서 기본안대로(회원에게도 사이트 모드 · 비회원 문의는 켠 사람만 · 전시 중 띠 기본 켜짐 · 작은 Made with ArtLink · 작가노트 탭 이름 유지 · 빈 소식 탭은 주인에게도 없음).

### 구성
```
Layout ─ isHomepagePath(path)? ─ 예: Navbar·하단 탭바·마이페이지 사이드바·회사 정보 푸터를 그리지 않는다
                                └ 아니오: 예전 그대로
PortfolioPage (/@핸들 · /portfolio/:id)
  SiteHeader(이름 · ArtLink 글자 · 주인 [수정]) — 탭은 머리에 두지 않는다(2026-11-15)
  HomepageView
    표지: [이름·소개·인스타 · NowStrip] | 대표작(contain)   ← COVER_GRID(대표작 모양)
    TabBar(PC·휴대폰 하나, 내리면 머리 밑에 붙는다 · 누르면 그 탭 내용으로 내려간다 · 오른쪽에 TabActions([문의하기] 강조 글자 · 이웃 추가 · 공유 · QR, 휴대폰은 [⋯])) · [작품](시리즈 이름 줄 → 정사각 칸 격자) [소식](NewsTab) [작가노트] [약력] [포트폴리오] [방명록]
  SiteFooter(인스타 · [문의하기] · Made with ArtLink · 방침·약관)
  ?work=<id> → WorkSheet(작품 페이지) ─ [크게 보기] → ArtworkViewer(검은 작품 창)   ※ 벽 그림 iframe 은 둘이 나눠 쓴다
  [문의하기]·[작품 문의하기] → InquirySheet ─ 회원: POST /chats/direct + 메시지(작품 사진 첨부)
                                            └ 비회원: 받기 켜짐이면 POST /homepage-inquiries, 아니면 로그인 안내
GalleryDetailPage (/@핸들 · /galleries/:id) — 같은 SiteHeader/SiteFooter/ActionRow/InquirySheet/NewsTab, 테마는 SITE_THEME
  표지: [지역·리뷰 수 · 이름 · 한 줄 소개 · 방문 정보(관람 시간·주소 [지도]·전화·메일·인스타) · 지금 전시] | 사진(4:3 contain) — 버튼 묶음은 탭 줄 오른쪽
  탭: 소개 · 모집 중 · 작가 · 지난 전시 · 소식 · 리뷰
마이페이지 [받은 문의](숨은 탭 received-inquiries) ← 알림 HOMEPAGE_INQUIRY
```

### 서버
- `lib/homepageNews.ts` — `personStoryScope(viewer, targetId)` 하나를 `/stories/user/:id` 와 홈페이지 응답의 `storyCount`·`highlightCount` 가 같이 쓴다(탭이 있는데 비어 있거나, 없는데 소식이 있는 일이 없게).
- `lib/nowShowing.ts` — `artistNowShowing`(선정 · 승인 · 공모만 진행 아님 · 끝나지 않음 · KST 오늘이 전시 기간 안이면 ongoing, 30일 안 시작이면 upcoming · 갤러리가 숨긴 작가면 뺀다) ·
  `galleryNowShow`(승인된 Show 중 진행 중 → 없으면 60일 안 시작) · `showNowEnabled(designConfig)`.
- `GET /portfolio/:userId` 가 `storyCount·highlightCount·nowShowing·guestInquiry` 를 더 싣는다(`nowShowing` 은 작가가 끈 경우 공개 응답에서 뺀다, 본인 `GET /portfolio` 엔 늘).
  `PUT /portfolio` 는 `guestInquiry` 를 보냈을 때만 바꾼다. `GET /galleries/:id` 에 `storyCount·highlightCount·nowShow`, `PATCH /galleries/:id/detail` 에 `openHours`(80자)·`guestInquiry`.
- `lib/homepageInquiry.ts` + `routes/homepageInquiry.ts`(`/api/homepage-inquiries`) — 비회원 문의. 한도 셋(IP 1시간 5 · 받는 사람 하루 30 · 전역), 숨은 칸, 링크 3개 상한, 연락처 모양,
  동의 필수, 1년 보관, 탈퇴 시 삭제. 알림·푸시에는 이름·작품 이름까지만.
- 마이그레이션 `20261114160000_homepage_product` — `Gallery.openHours`·`Gallery.guestInquiry`·`Portfolio.guestInquiry`·`HomepageInquiry`.

### 화면
- 판정: `lib/siteMode.ts`(어디가 홈페이지 · 머리 높이) · `lib/homepageSite.ts`(표지 비율 · 띠 글자·링크 · 지도/전화 · 문의 초안 · 서버와 같은 글자 수 · 주인 안내) ·
  `lib/homepageTabs.ts`(`news` · `homepageTabsFor`) · `lib/galleryTabs.ts`(`news`, '작가') · `lib/homepageTheme.ts`(`showNow` 웹 전용 키 · `themeVarStyle`).
- 부품: `components/homepage/` — `Actions`(버튼 한 벌) · `SiteHeader` · `SiteFooter` · `NewsTab` · `WorkSheet` · `InquirySheet` · `NowStrip` · `ReceivedInquiriesSection`.
- 편집: [꾸미기] = 주소 · 첫 화면(대표작 · 프로필 사진 — [소개]에서 옮김 · 진행 중인 전시 띠) · 색과 글꼴 · 작품(가격) · 문의(비회원 문의 받기). 전부 아래 [저장] 한 번에.
- `useWallView` 의 iframe 을 한 탭에 하나로(`acquireFrame`/`releaseFrame`) — 작품 페이지와 [크게 보기]가 같은 엔진을 쓴다.
- 개인정보처리방침 1·2·3·4항(홈페이지 비회원 문의 — 항목·목적·1년·작가/갤러리에 제공), 최종 수정일 2026-11-14.

### 검증
- backend `homepage-product.test.ts`(19) · frontend `homepageSite.test.ts`·`homepageChrome.test.ts`(소스 가드 — 테마 색만, 버튼 한 벌, 레이아웃) · `galleryTabs`·`guestIntro`·`retiredApis`·`scheduleCalendar`·`wallView` 갱신.
- e2e `82-homepage-product.spec.ts`(5 — 사이트 모드 · 작품 페이지 push/뒤로 · 회원 문의 → 대화 · 비회원 문의 받기 꺼짐/켜짐 → 받은 문의 · 갤러리 방문 정보·작가 탭) ·
  `24`·`29`·`32`·`53`·`57`·`74`·`77` 을 새 화면으로.
- 하니스 `scratchpad/homepage-product/shot.js`(PC·휴대폰·어두운 테마) · `flows.js`(크롬·WebKit 비회원 흐름) · `flows2.js`(회원·주인 — 가상 계정만, 만든 것을 지운다).
- 실행 결과(2026-11-14): 백엔드 1,848 · 프론트 1,662 통과 · 빌드 통과 · 홈페이지에 닿는 E2E 33파일 284개 중 273 통과 → 실패 8개를 고친 뒤 그 10파일 81개 통과.
  그 8개 가운데 결함은 하나 — 홈페이지에서 `<main>` 이 두 겹(Layout 의 main 안에 페이지 main). 사이트 모드에선 Layout 감싸개를 `div` 로 바꿨다.
  나머지는 새 화면에 맞춘 스펙(`24` [정보 수정] · `54` 탭 목록이 둘이라 `:visible`)과 실행 순서 의존(`53` 핸들 2건 · `82` C)이다.

### 2026-11-15 로컬 확인 뒤 고친 것 (사용자 지적 셋)
- **탭이 오른쪽 위 머리에 있어 잘 안 보인다** → 머리에서 탭을 뺐다. 탭 줄은 PC·휴대폰 모두 표지 아래 하나(`HomepageView` TabBar · 갤러리 `PageTabBar site`), 내리면 머리 밑에 붙는다.
- **탭을 눌러도 그 내용으로 화면이 안 간다** → `liftToHomepageTabs` 가 탭 줄을 지나 내려가 있을 때만 끌어올렸다. 지금은 늘 탭 줄을 머리 밑에 붙인다 —
  새 내용을 그린 뒤(useLayoutEffect) · 지금 탭을 또 눌러도 · 짧은 탭도(내용 칸 최소 높이 `HOMEPAGE_PANEL_MIN_H`). 작가는 `active` 가, 갤러리는 `?tab=` 값이 바뀐 뒤.
- **소식이 없어 [소식] 탭을 볼 수 없다** → 확인용 `backend/scripts/seed-homepage-news-demo.ts`(가상 작가 윤서진·가상 갤러리에 소식 10 · 하이라이트 2, 먼저 `seed-intro-sample.ts`).
- **문의하기·이웃 추가·공유·QR 은 탭 줄 오른쪽으로 — 내리면서도 보이게 · 문의하기만 검은 상자로 '띡' 있는 게 어색하다** → `TabActions`
  (`components/homepage/Actions.tsx`): 탭 줄과 함께 머리 밑에 붙는다. PC 는 한 줄로 다, 1024px 미만은 [문의하기] + [⋯](이웃 추가·공유·QR — 갤러리는 찜도).
  [문의하기]는 다른 버튼과 같은 '아이콘 + 글자' 모양에 **테마 강조색 · 굵은 글자**(`INQUIRY_ACTION`). 채움 `PrimaryAction` 은 혼자 서는 자리(문의 창 [보내기] · 작품 페이지)만.
  휴대폰에서 탭이 넘치면 탭 줄 끝을 흐리게(mask) 한다. 표지에는 버튼 줄이 없다(탭이 하나도 없을 때만 표지에).
- 같은 날 [작가] 탭 휴대폰 B안(초성 한 줄 + 이름 창, `components/artists/InitialSheet.tsx`)과 `GET /explore/artists` 의 `cover`(홈페이지 대표작)를 더했다.
- 실측(크롬·사파리 엔진): 홈페이지 탭 — 작가·갤러리 × 휴대폰·PC 에서 [소식]·짧은 탭·같은 탭·첫 탭 모두 탭 줄이 56/72px 에 붙는다 ·
  작가 탭 — 5화면에서 첫 작품 196~221px(예전 968px) · 초성 줄 64px 고정 · 이름 창 열기·바꾸기·Esc·포커스 복귀·홈페이지 이동.

## 모집공고 찾기 · 모집공고 상세 · 갤러리 찾기 개편 (2026-11-15, CLAUDE.md 83)

### 왜
광고로 온 비회원 대부분이 공모 상세 한 화면만 보고 나간다(규칙 64 통계). 고치기 전 실측(복제본·비회원): 모집공고 휴대폰 8,121px(카드 580px — 한 화면에 포스터 하나) ·
PC 첫 화면에 제목·마감이 없음 · 지역 15곳 중 공고가 있는 곳 3곳 · 상세 PC 제목 955px(첫 화면 밖) · 긴 공고의 첨부파일 7,890px 아래 · 공유·다음 갈 곳 없음 ·
갤러리 카드는 11곳 전부 '아직 리뷰 없음'에 전화번호, 모집·전시 신호 없음. 목업(비공개 캔버스) → 사용자 결정(상세 휴대폰 A안 · PC 에도 마감 묶음 · 건수 없음 · 갤러리는 모집 중 먼저 + 조회수 순).

### 규칙이 사는 곳
- 화면 판단 `frontend/src/lib/listings.ts` — `deadlineView` · `groupByDeadline` · `scheduleSteps` · `presentRegions`/`presentTypes` · `addressArea` · `shortDate`/`daysUntil`(KST).
- 모집 중 판정 `backend/src/lib/openCalls.ts` — `openCallWhere`(모집공고 [모집 중]) · `galleryOpenCalls`(갤러리 카드, 쿼리 하나).
- 지금 전시 `backend/src/lib/nowShowing.ts` — `galleryNowShows`(여러 갤러리 한 번에) · `galleryNowShow` 는 이걸 부른다(같은 규칙).
- 공용 부품 `frontend/src/components/listing/ListControls.tsx` — `ListHeader`(제목 + 검색, 휴대폰은 돋보기) · `ChoiceButton`/`ChoiceGroup`(글자 단추, 고르면 밑줄) · `HeartButton`.
- `SkeletonImage thumb` — 목록 칸은 썸네일(t240/t800), 없으면 원본(`Thumb` 와 같은 규칙).

### 화면
- 모집공고 찾기: 탭 [모집 중 | 마감] + [마감 임박순 | 최신 등록순] · 있는 지역·유형만 · 마감 임박순이면 '마감 임박 → N월 마감' 묶음.
  PC 격자는 묶음마다 줄을 끊지 않고 카드 위 가는 선에 묶음 이름을 얹는다(줄 끝이 비지 않게). 휴대폰은 작은 포스터 + 글 줄 목록.
- 모집공고 상세: PC 두 칸(포스터 | 내용), 휴대폰 A안(작은 포스터 옆 마감·제목). 일정 띠(접수 시작 → 접수 마감 → 출품 자료 제출 → 전시, 다음 단계만 진하게) ·
  모집 내용 한 줄 표 · 첨부파일을 소개 글 위로 · 주최 갤러리 카드 · 다른 모집공고 3건 · [지원하기]는 따라오는 줄 하나.
- 갤러리 찾기: 카드에 모집 중(마감 가까운 공모 · 외 N · D-n)·전시 중/예정 · 동네까지만 · 리뷰는 있을 때만 · 모집 중 먼저 → 조회수 순(기준은 안 적는다).
- 갤러리 홈페이지 [모집 중] 탭도 같은 판정(`isOpenCall`) — 일찍 닫은 공모는 [지난 전시·아트페어]로, 시작 전 공모는 시작일까지 안 나온다(같은 날 사용자 지시).

### 검증
backend `gallery-list-summary.test.ts`(8) · frontend `listings.test.ts`(23) · 전체 backend 1861 · frontend 1692 · 빌드 · E2E 25개 파일 136개(`20`·`02` 를 새 화면에 맞춤) ·
하니스 `scratchpad/opencall-mock/states.cjs`(작가·지원한 작가·갤러리 주인 × 휴대폰·PC × 크롬·WebKit, 복제본·가상 계정 전용) · 비회원 화면 크롬·WebKit 스크린샷.

## 등록 화면 셋(공모 · 갤러리 · 전시) · 전시 찾기/상세 개편 (2026-11-15, CLAUDE.md 84)

### 왜
공개 화면(모집공고 찾기·상세, 갤러리 홈페이지)이 바뀌었는데 그 내용을 **만드는 화면**은 옛 모양이었다(복제본·가상 갤러리 계정 실측):
공모 등록 휴대폰 3,344px · [등록 요청]이 맨 끝(3,009px) · 순서가 상세와 다르고 이름도 달랐다(폼 '공모 시작일' ↔ 상세 '접수 시작') · 어떻게 보일지 볼 방법이 없었다 ·
갤러리 등록은 '실제 상세 페이지 모습'이라며 **바뀌기 전** 상세를 흉내 냈고 비공개 대표자명이 공개 칸 사이에 섞여 있었다 · 약관 상자에 체크하기 전엔 [등록 요청]이 이유 없이 회색 ·
주소가 자유 글이라 카드의 '서울 종로구'가 안 나오는 갤러리가 있었다. 전시 찾기·상세도 옛 모양이었다(지역 15곳 늘어놓기 · 긴 날짜 줄 · 글로우 그림자 포스터).

### 틀(세 화면 공통)
```
RegisterShell(max-w-6xl)
 ├ 뒤로가기 · 제목
 ├ [DraftNotice — 작성하던 것이 있으면]
 ├ grid(xl: 입력 1fr | 미리보기 300px)
 │   ├ *FormBody — 번호 구역(FormSection) · 칸(FormField) · data-field="<키>"
 │   └ PreviewAside(xl 이상) — 상세 화면 하나
 ├ StickySubmitBar — '남은 필수 N · 칸 이름'(→ jumpToField) · [임시저장] · [미리보기](xl 미만) · [등록 요청]
 ├ PreviewSheet(xl 미만, [미리보기]) — 같은 상세 하나, 화면 가득
 └ SubmitSheet(확인 창) — 요약 줄 · (약관 동의 + [약관 보기]) · [고치기] · [등록 요청]
```
- 남은 필수 판정은 화면마다 함수 하나(`exhibitionMissing`·`galleryMissing`·`showMissing`) — 하단 줄과 [등록 요청]이 같은 목록을 본다.
- 미리보기는 **상세 화면 하나**(`exhibitionPreview`·`galleryPreview`·`showPreview` → `{ label, node }`)이고 공개 화면의 **부품 그대로**:
  공고 상세 = `DeadlineText`·`ScheduleStrip`·`Fact` · 갤러리 홈페이지 = `GalleryVisitInfo` · 전시 상세 = `ShowPeriodLine`·`ScheduleStrip`·`Fact`.
  찾기(목록) 카드 미리보기는 2026-11-15 로컬 확인 뒤 사용자 결정으로 뺐다(목록 카드의 `preview` 모드도 지웠다).

### 파일
- 공통 `components/form/` — `StickySubmitBar` · `SubmitSheet` · `PreviewPane`(`PreviewAside`·`PreviewSheet`) · `AddressField` · `lib/formJump.ts` · `lib/postcode.ts`
- 공모 `components/exhibition-form/` — `ExhibitionFormBody`(갤러리 공모·아트링크 주최 공용) · `exhibitionForm.tsx`(남은 칸·날짜 순서·미리보기)
- 갤러리 `components/gallery-form/` — `GalleryFormBody` · `galleryForm.tsx`(남은 칸·주소 한 줄·이메일·미리보기)
- 전시 `components/show-form/` — `ShowFormBody`(참여 작가 찾기 포함) · `showForm.tsx`(남은 칸·관람 시간 순서·미리보기)
- 전시 목록·상세 `components/listing/ShowCards.tsx` · `pages/ShowsPage.tsx` · `pages/ShowDetailPage.tsx` · 상세 공용 `components/exhibition/DetailBits.tsx`(`DetailPoster` 추가) · `lib/detailStyles.ts`
- 판단 `lib/listings.ts` — `showView` · `groupShows` · `sortEnded` · `showSteps` · `openingHoursText` · `artistsLine` · `regionFromAddress` · `addressCheck`
- 달력 `lib/scheduleCalendar.ts` — `exhibitionSchedule`(칸 이름 '접수') · `showSchedule` · `showScheduleFloor` / `SchedulePicker` 에 `openFrom`·실제 오늘 표시

### 주소 검색
카카오 우편번호(`t1.kakaocdn.net/.../postcode.v2.js`, 무료·키 없음)를 **누를 때** 받아 우리 창(`role="dialog"`) 안에 `embed` 한다 — 팝업(`.open`)은 안드로이드 앱 WebView·인앱 브라우저에서 막힌다.
고르면 도로명 주소(지번을 골랐으면 지번) + `regionFromAddress` 로 지역 칸, 커서는 상세 주소로. 스크립트를 못 받으면 토스트 + 직접 입력(칸은 늘 직접 입력도 된다).
저장은 지금처럼 문자열 하나(`주소 + ' ' + 상세 주소`) — 서버·기존 갤러리를 바꾸지 않는다.

### 이미 등록된 갤러리
`addressCheck(address, region)` — 'unknown'(시·도·구를 못 읽음) / 'mismatch'(주소의 지역 ≠ 지역 칸) / 'ok'(광주·세종·강원처럼 지역 칸에 없는 곳은 읽히면 ok).
주인에게만 갤러리 홈페이지 방문 정보의 주소 아래 '주소 다시 넣기' → [정보 수정](같은 `AddressField`). 실서버 복제본: 실제 10곳 중 2곳.

### 서버
- 날짜 순서 오류 문구만 '공모 …' → '접수 …'(`routes/exhibition.ts`). 그 밖의 서버 변경 없음(전시 등록·갤러리 등록 API 그대로).

### 검증
frontend `registrationForms.test.ts`(21) · `listings.test.ts`(addressCheck 보완) · 소스 가드 이동(attachments·capacityMask·richText·scheduleCalendar) · `utils`·`submissionFlow`('접수') ·
e2e `83-registration-and-shows.spec.ts`(5) + 07·15·24·25·51·60·67·70·77 · 하니스 `opencall/reg-flow.cjs`(주소 검색까지 눌러 본다 — 공개 예시 주소 '판교역로 166')·`show-shot.cjs` — 크롬·사파리 엔진.

## ArtTalk 개편 (2026-11-19, CLAUDE.md 규칙 87)

사용자 신고("갤러리 계정으로 작가 홈페이지에서 문의를 보냈는데 ArtTalk 에 아무것도 없다가 한참 뒤에 나타났다")에서 시작해 전수 점검 → 목업 → 계획
(`scratchpad/arttalk-renewal/PLAN.md`, 목업 캔버스 https://claude.ai/artifact/5gk1T5nTDEXbKvb4tKQeY1) → 구현. 같은 날 1:1 공모 초대를 통째로 없앴다.

### 신고된 버그 — 캐시
보내는 쪽(문의 창·작품 창·공모 상세)이 `['chats']` 를 무효화하지 않았고 목록 쿼리는 전역 staleTime 5분 — 앱 안에서 ArtTalk 로 돌아오면 옛 목록이 그대로였다.
지금은 `/chats` 에 쓰는 화면이 전부 `lib/chatCache.ts chatsChanged(qc)` 를 부르고(소스 가드), 목록은 `staleTime 0 · refetchOnMount 'always' · refetchOnWindowFocus` + 보이는 동안 10초.
방을 열면 `chatRead(qc, id)` — 목록의 그 방 안 읽음 0 + 배지·벨 다시 받기.

### 서버
| 무엇 | 어디 |
|---|---|
| 맥락 카드 `ChatMessage.ref` (WORK·EXHIBITION·SHOW·GALLERY — 화면은 `{type,id}`, 카드는 서버가) | `lib/chatRef.ts` `resolveChatRef`·`readChatRef` |
| 보내기 한도(30/분 메모리) · 새 1:1 방 30/24h(DB, `withKeyLock(directChats)` 안에서 `tx` 만) · 차단 판정 | `lib/chatSafety.ts` |
| 신고 사본(앞뒤 4줄 / 사람 신고는 최근 10줄) · 관리자 알림 `CHAT_REPORT` | `lib/chatReport.ts` · `POST /chats/:id/report` · `routes/chatReport.ts`(`/api/chat-reports`, 관리자) |
| 차단 `UserBlock` | `routes/block.ts`(`/api/blocks`) — 1:1 보내기·새 방 403(양쪽), 막은 사람의 목록·배지에서 그 방을 뺀다, 단톡은 그대로 |
| 숨기기 `ChatParticipant.hiddenAt` | `PATCH /chats/:id/hidden` — 새 말이 오면 다시 보인다 |
| 빈 1:1 방은 목록에서 뺀다 · 탈퇴 상대 · 방 정보(`counterpart`·`operatorIds`·`context`·`canSend`·`blockReason`) | `lib/chat.ts` `listChats`·`readChat`·`chatRoomMeta`·`directSendBlock` |
| 단톡은 운영자가 연다 — `Chat.openedAt`(운영자의 첫 메시지), 그 전엔 작가에게 없는 방(목록·주소 404) | `lib/chat.ts` `groupClosedFor`·`canEnterChat` · 마이그레이션 `20261119180000_group_chat_opened_at`(말이 있던 단톡은 열린 것으로 채움) |
| 알림 합치기 경쟁 — 받는 사람마다 `withKeyLock(chatNotes)` | `lib/chat.ts notifyChatMessage` |
마이그레이션 `20261119120000_arttalk_renewal`(UserBlock · ChatReport · hiddenAt · ref). 1:1 초대 라우트·`lib/inviteEligibility.ts` 삭제(`ExhibitionInvite` 표는 남김).

### 화면
- `pages/MessagesPage.tsx` — 목록 쿼리 · 1024px 미만은 목록 / 대화 전용 화면(`hooks/useChatBare.ts` → `Layout` 이 틀을 빼고, 방은 `visualViewport` 높이 + 스크롤 잠금),
  그 이상은 두 칸(`useFillHeight`). [←]는 목록에서 왔으면 `navigate(-1)`, 아니면 `replace`.
- `hooks/useChatRoom.ts` — 방 하나의 상태(150개 → 4초 `?after=` 병합 · 보이기·포커스·푸시 `pokeChat` 이면 곧바로) · 보내는 말 줄 세우기 · 실패/다시 보내기 · 403 → 보낼 수 없음.
- `components/chat/` — `ChatList` · `ChatRoom` · `MessageList`(따라 내려가기·[새 메시지 N]·날짜 줄) · `MessageBubble`(길게 누르기·주소 토막·첨부) · `Composer`(여러 줄·한글 조합·글자 수·쓰던 글)
  · `RefCard` · `RoomSheets`(방 메뉴·말 메뉴·신고·참여자) · `ChatSheet`(창 하나) · `NeighborPicker` · `ChatAvatar`(이름 첫 글자 · 포스터) · `BlockedUsersSection`.
- 관리자 `components/admin/ChatReportsSection.tsx` · 문의 창 `InquirySheet` 에 `context`(공모·갤러리 카드).
- 자리 — 상단바 **종 바로 왼쪽 말풍선**(`Navbar`, 안 읽은 대화 수, PC·휴대폰 같다 — 2026-11-19 하루는 메뉴 맨 위 줄이었다가 11-20 에 되돌림) · 1:1 문의는 메뉴 맨 아래 로그아웃 줄.

### 검증
backend `chat-renewal.test.ts`(25) · frontend `arttalk.test.ts`(19) · `chatView.test.ts` · e2e `85-arttalk.spec.ts`(12) · `29`·`04`·`26`·`30`·`33`·`34`·`35`·`40`.

## 공모 흐름 개편 2 — 줄 목록 · 공모 한 건 화면 · 진행 띠 · 넘어감 알림 (2026-11-20, CLAUDE.md 규칙 88)
검토(7단계 × 단계 사이) → 목업 12장 → 계획서(`scratchpad/flow-review-2026-11/PLAN.md`) → 사용자 지시 "기본값(D1~D6)으로 구현 · 정산 '팔림' → '판매' · 이의 처리도 목업과 같게".
**스키마 변경 없음.** 서버는 알림 3종과 모집 마감 옵션 하나만 더했다.

- **화면 구조**
  - 갤러리 [내 공모] · 작가 [내 전시] = 줄 목록(`components/flow/ExhibitionRow.tsx`, '지금 할 일' → '기다리는 중'). 줄 = 포스터 · 상태 + 한 줄 · 제목 · 진행 띠(`FlowStrip variant="row"`, 휴대폰 `bar`) · 할 일 + 버튼.
  - 공모 한 건 화면 — 갤러리 `components/workspace/ExhibitionWorkspace.tsx`(`?tab=my-exhibitions&ex=`) · 작가 `ArtistExhibitionWorkspace.tsx`(`?tab=applications&ex=`).
    머리(포스터·상태·제목·[공고 보기]·[⋯]) → 진행 띠(full) → 할 일 줄(PC `TaskBar`) → 탭(`PageTabBar`) → 탭 내용 → 휴대폰 하단 고정 줄(`data-workspace-bar`).
  - 관리자는 옛 운영 주소(`/exhibitions/:id/operation/new`)에서 같은 화면을 단독으로(`standalone`). 갤러리·작가는 그 주소로 오면 마이페이지의 그 공모로 간다.
- **판단은 `lib/flowLabels.ts`** — `stageOf` · `flowStrip`(다섯 칸, 공모만 진행 둘) · `galleryNextTask`/`artistNextTask`(할 일 문장 · 주 버튼 · 보조 버튼 · 데려갈 탭) ·
  `gallerySubText`/`artistSubText`(줄·머리의 한 줄) · `workspaceDefaultView`/`artistDefaultView`(처음 열 탭) · `viewForTarget`.
- **단계 전환** `hooks/useLifecycle.tsx` — 확인창(`ConfirmDialog details`). 모집 마감은 2026-11-21 부터 되돌릴 수 없고 남은 검토 대기는 늘 미선정(알림 없음) — 아래 「모집 마감 · 지원서 고치기·취소」(D2 체크는 없앴다).
- **지원자 심사** `ApplicantManager` — 두 칸(≥1180px) / 한 장씩 창(그 아래) · 결정 줄 `data-decision-bar` · 결정 뒤 다음 검토 대기 · 도구 글자 버튼(≥640px) / [관리 ▾].
- **출품 자료 취합** `AdminSubmissionsSection` — 작가 표(`data-submission-artist`) · [내려받기 ▾](`hooks/useSubmissionDownloads.ts` — 캡션 HWP · 작품 리스트 PDF·엑셀(2026-11-24) · 출품 자료 PDF ZIP · 작품 원본 ZIP · 도록 PDF, 규칙 92) · 아직 안 낸 작가에게 안내(`SubmissionRemindDialog`).
  작가 쪽 `MySubmissionSection` — 번호 붙은 구역(출품작 · 약력 · 작가노트) · 하단 줄 '남은 것 N · <첫 칸>' + [임시저장]·[갤러리에 제출].
- **정산** `SettlementSection`(표) + `settlementController.tsx`(상태·변이·주 버튼, 규칙 26 그대로) · 열 이름 '판매' · 이의 한 줄기
  (작가 `SettlementIssueDialog` → 갤러리 할 일 줄 + 작가 머리의 이의 글 → '저장하고 ○○ 님에게 다시 요청' → 작가 확인 → [정산 완료] → [요약]).
- **요약** `WorkspaceSummary` — 숫자 다섯 · 다음 할 일(판매작 홍보 이미지 · 지난 전시 · 새 공모) · 기록 내려받기 · 참여 작가 표. 작가는 [갤러리 리뷰 쓰기](D6).
- **지원서** `ApplyPage` — 약관은 [지원하기] 확인 창(`SubmitSheet`) 안(D5), 위 회색 안내 상자 삭제.
- **서버**(`backend/src/lib/flowNotify.ts`, `routes/operation.ts`) — `SUBMISSION_RECEIVED`(공모마다 한 줄 · `withKeyLock(submissionNotes)` · REPUSH) ·
  `EXHIBITION_CONFIRMED` · `SETTLEMENT_ALL_APPROVED`(`withKeyLock(settlementAllNotes)`, 자동 확인 포함) · `PATCH lifecycle {rejectPending}` → `rejectedCount` ·
  `operationLink(id, view)` 의 `view` 가 공모 화면의 탭을 연다. 푸시 제목은 `lib/push.ts PUSH_TITLES`.
- **결함(검증 중 잡아 고친 것)** — ① 알림을 눌러 왔는데 옛 단계(목록·공모 화면 쿼리 staleTime) → `staleTime: 0 · refetchOnMount: 'always'` ② '강윤서 외 1명 님이'(어순) ③ 이의 다시 보내기에 지난 글 없음 ④ 정산 완료 뒤 [요약]으로 안 넘어감
  ⑤ 미저장 입력이 있을 때 [← 내 공모]가 확인창을 두 번 띄움(뒤로 가기 + 가드 기록) → replace ⑥ 휴대폰 [내려받기] 메뉴 아래 항목이 하단 고정 줄(z-30)에 깔림 → 메뉴 z-[35] + 막히면 위로
  ⑦ 같은 메뉴가 오른쪽 끝 맞춤이라 화면 왼쪽 밖으로 잘림(앱) → 화면 밖이면 반대쪽 끝 맞춤(`data-flip-x`).
- **검증** — backend 1879 · frontend 1808 · e2e 관련 18개 파일(새 `86` 포함) 전부 통과 · 하니스 `scratchpad/flow-review-2026-11/walk.cjs`(크롬 + WebKit × PC 1280 · 휴대폰 390 — 가로 넘침 0, 하단 줄 hit-test, [내려받기] 메뉴 전부 눌림) ·
  안드로이드 에뮬레이터 앱(데모 DB · `pushkit.sh`): 알림 3종 + 이의 알림이 실제로 오고, 눌러서 그 탭으로 들어가는지 · 창이 자판 위에 · 뒤로가기가 창만 닫는지.

## 공모 흐름 신뢰성 점검 (2026-11-21, CLAUDE.md 규칙 88 「신뢰성 점검」)

개편(규칙 88) 직후 실유저 시나리오 TC 190개(`scratchpad/flow-review-2026-11/TESTCASES.md`)를 세우고 돌렸다. 결과·근거는 같은 폴더 `RESULTS.md`.
P0 40/40 · P1 64/100 · P2 6/49. 의심 지점 S1~S14 중 12개가 실제로 재현됐고, 진행 중 목록에 없던 결함 9개를 더 찾았다.

- **서버 — '바뀌는 순간'을 한 요청이 차지한다.** 모집 마감·전시 확정(`PATCH /operations/:id/lifecycle`)·정산 확인 요청·정산 완료가 트랜잭션 안의
  조건부 `updateMany`(아직 false/null 일 때만) 결과 `count === 1` 로 이긴 요청을 가리고, 그 요청만 알린다. 동시 두 번이면 예전엔 알림이 두 통이거나(마감·확정·완료)
  409 '이미 사용 중인 값입니다.'(정산 요청)였다. D2 미선정은 `UPDATE … RETURNING`(그 문장이 바꾼 행만 알림), 지원 상태 수동 변경은
  `updateMany({ where: { id, status: 읽은 상태 } })`(`changeIfUnchanged` — 다른 결정이 먼저면 409, 같은 결정이면 알림 없이 같은 답).
  '모두 확인' 알림은 확인으로 바뀐 순간에만, 출품 자료 알림은 문구가 같으면 고쳐 쓰지 않는다.
- **화면 — 연타는 ref 로.** `ConfirmDialog` 는 닫히는 애니메이션 동안 옛 버튼이 남아 옛 클로저로 한 번 더 불렸다(state 잠금은 그 버튼에 안 보인다).
  작가 응답·미선정 확인은 '보내는 중' ref, 할 일 버튼·목록 줄 버튼은 0.4초.
- **화면 — 같은 주소 재진입 · 받기 전/실패 · 열 수 없는 탭.** 공모 화면은 `location.key` 가 바뀌면(그 공모의 알림을 다시 누름) 관련 쿼리를 무효화하고 탭을 다시 정한다
  (렌더 중 상태 맞추기 + effect 의 invalidate). 할 일 줄은 숫자가 다 온 뒤에(`countsReady`), 못 받으면 이유(`countsFailed`). 한 번 쓴 `act` 는 `history.replaceState` 로 지운다.
- **화면 — 공모마다 새로 시작.** MyPage 의 두 화면은 원래 `key={공모 번호}` 였고 관리자 단독 화면(`OperationPage`)만 없어서, 벨로 다른 공모에 가면
  저장 안 한 정산 입력이 따라왔다(`useSettlementController` 가 '사람이 고친 값은 서버 값으로 덮지 않는다'를 지키므로 그대로 남았다). `key={id}`.
- **이탈 가드의 빈틈 — `navigate()`.** `useUnsavedChanges` 는 링크 클릭(캡처)·뒤로가기(가드 기록)·새로고침(beforeunload)만 막는다. 벨 알림·앱 안 알림 배너는
  버튼에서 `navigate()` 를 불러 그대로 빠져나갔다 → `confirmLeaveUnsaved()`(그 입력의 '이 페이지를 벗어나면…' 문구)를 먼저 부른다.
- **앱(WebView)** — 자판이 뜨면 레이아웃이 줄고 탭바는 감춰지는데(규칙 79 앞 '하단 고정 탭바') 탭바 위에 붙던 고정 줄은 57px 떠 있었다 → BottomTabBar 가 `<html data-tabbar-hidden>` 을 달고
  공모 흐름 고정 줄 다섯이 `tabbar-hidden:bottom-0`(index.css `@custom-variant tabbar-hidden (html[data-tabbar-hidden] &)` — 클래스 하나보다 세서 순서와 관계없이 이긴다).
  앱 뒤로 키는 `[data-back-closes]` 도 '떠 있는 창'으로 본다(MenuButton 메뉴 — Esc 로 닫힌다).
- **검증** — backend 1899(신뢰성 20 — 동시성은 6회 반복) · frontend 1814 · e2e `87`(19)·`88`(11)·`89`(11)·`90`(6) + 바뀐 범위 회귀 ·
  하니스 `walk-widths.cjs`(8폭 × 단계 13 × 갤러리·작가, 크롬·사파리 엔진 302씩 실패 0) · 에뮬레이터 앱(자판 5곳 · 뒤로 키 · 내려받기 4종 · 푸시 3상태 · 합쳐 울림).
- **사용자 결정 뒤 고친 것(같은 날)**
  - **로그인이 풀려도 쓰던 입력이 남는다 — `frontend/src/lib/authStash.ts`.** 입력 화면이 `useStashOnAuthLoss(key, () => 저장 안 된 것 | null)` 로 함수를 등록하고,
    axios 인터셉터가 401 로 로그아웃하기 **직전** `stashBeforeAuthLoss(userId)` 가 그것들을 localStorage(`artlink-auth-stash:<계정>:<열쇠>`, 3일)에 적는다. 로그아웃은
    `logout({ expired: true })` — 이때만 남기고, 사람이 누른 [로그아웃]은 `clearAuthStashes()`. 붙인 곳: 정산(`settlementController` — 처음 받은 서버 값에 작가·작품 번호로 맞춰 얹는다) ·
    출품 자료(`MySubmissionSection` — 작가 본인과 갤러리 대신 입력, 열쇠 `submission:<공모>:<작가>`) · 지원서(`ApplyPage` — 렌더 중이라 `peekAuthStash` 로 보고 effect 에서 지운다).
    공모 화면은 남은 것이 있으면 그 탭부터 열고, 대신 입력은 그 작가를 펼친 채로. 되살린 값은 기준선(서버 값)과 달라 '저장 안 된 변경'으로 보이고 저장은 사람이 누른다.
  - **`useUnsavedChanges` 정리의 `history.back()` 을 microtask 로 미뤘다.** 입력이 남은 채 로그인이 풀리면 페이지가 내려가며 그 정리가 ProtectedRoute 의
    `<Navigate to="/login" replace>` 효과보다 먼저 돌았고, 그 back() 이 /login 으로 바뀐 기록을 되감아 **로그아웃된 채 빈 화면**에 멈췄다(개편 전부터). 이동이 끝난 뒤 지금 기록이 가드 항목일 때만 걷는다.
  - '새 지원자'·초대 코드 참여 알림은 공모 제목으로 시작하고 그 공모 화면 [지원자] 탭으로 간다(`operationLink(id, 'applicants')`).
  - 커뮤니티 글쓰기 메뉴 셋과 ArtTalk [+] 첨부 메뉴가 Esc·앱 뒤로 키로 닫힌다 — 이제 소스의 모든 `role="menu"` 가 `data-back-closes` + Esc(`native.test.ts` 가 훑는다).
  - 흐름 밖 고정 줄 셋(등록 화면 셋 `StickySubmitBar` · 홈페이지 편집 저장 바 · 포트폴리오 만들기 `MakerBar`)도 자판이 뜨면 바닥으로(`tabbar-hidden:bottom-0`). 공고 상세 [지원하기] 줄만 그대로(글 칸이 없다).

## 관리자 화면 개편 (2026-11-21, CLAUDE.md 규칙 89)

관리자 마이페이지의 통계 · 승인 관리 · 주최 공모 · 사용자 관리 · 운영 조회를 다시 짰다. 혜택 관리는 없앴다(`Benefit` 표만 남김).

| 화면 | 파일 | API |
|---|---|---|
| 메뉴 묶음·배지 | `lib/myPageMenu.ts`(group · badge · defaultTabFor · footerLinksFor) · `hooks/useAdminTodo.ts` · `components/layout/MenuBadge.tsx` | `GET /admin/todo-counts` |
| 통계 | `components/admin/AdminStatsSection.tsx`(기간 + 탭 · 방문 탭) · `stats/StatsTabs.tsx` · `stats/StatParts.tsx` · `stats/VisitorChart.tsx` | `GET /admin/stats/{summary,members,calls,galleries,usage}` (+ 원래 visitors · guests · portfolio-exports) |
| 승인 관리 | `components/admin/ApprovalsSection.tsx` | `GET /approvals`(place · current · targetFacts 추가) · `GET /approvals/history` |
| 주최 공모 | `components/admin/HostedExhibitionsSection.tsx`(줄 목록 · `&ex=` 공모 화면 · `&new=1` 등록) | `GET /exhibitions/hosted`(pendingCount · acceptedCount · attachmentDownloads …) |
| 사용자 관리 | `components/admin/UserManageSection.tsx` | `GET /admin/users?paged=1` · `GET /admin/users/:id/summary` |
| 운영 조회 | `components/admin/OversightSection.tsx` · `lib/adminOversight.ts` | `GET /admin/exhibitions`(adminExhibitionRows) · `/admin/exhibitions/:id/applications`(+row) · `/admin/galleries` · `/admin/shows` |
| 공용 | `components/admin/AdminUi.tsx` · `lib/adminFormat.ts` | — |

서버 집계는 `lib/adminConsole.ts`(todoCounts · stallOf · stalledExhibitions · exhibitionCounts · adminExhibitionRows · recordAttachmentHit)와 `lib/adminStats.ts`(탭별 · 1분 저장).

**DB**(마이그레이션 `20261121120000_admin_console`): `Gallery/Exhibition/Show.reviewedAt` · `ApprovalRequest.decidedAt`(결정 시각 — 처리한 요청 · 운영 속도) ·
`ExhibitionAttachmentHit`(공모 × KST 날짜 × 수, `POST /exhibitions/:id/attachment-hit` — 공고 상세의 첨부를 누를 때, 관리자·운영자 제외).

**멈춘 공모**: 정산 이의 · 전시 끝나고 7~19일 정산 요청 전 · 접수 마감 지나 3일 넘게 검토 대기(20일 지나면 '종료'로 정리된 공모라 뺀다).

**통계에서 일부러 뺀 것**: 비회원 → 가입 · 가입한 작가 → 지원 깔때기(사용자 결정) · 유입 경로(2026-10-03 결정 그대로 안 모음).

## 모집 마감 · 수락만 · 선정 마감일 · 지원서 고치기·취소 (2026-11-21, CLAUDE.md 규칙 90)

사용자: 마감된 공고에 '검토 대기'가 남을 필요가 없다(작가가 보면 미선정이면 된다, 알림은 필요 없다) → 모집 마감은 되돌릴 수 없게 · 강조해서 알리기 →
수락·거절은 마감 후에만 → **"직접 거절은 없이 있는 사람들 중에서 수락만 — 안 뽑으면 그게 거절 · 선정 후엔 되돌릴 수 없게"** → **"[선정 마치기]보다 선정 마감일"** →
"이미 올라간 공고는 그대로, 새 공고부터 · 선정 마감일은 고칠 수 있게 · 3일 전부터 공고 주인에게 알림". 목업 https://claude.ai/artifact/8Qku8cRnAxPjq9MQWZM92m.

**두 시기**: 접수 중 = 작가가 지원서를 고치거나 취소(갤러리는 읽기만) / 접수가 끝나면(모집 마감 **또는** 접수 마감일 경과) = 갤러리가 **수락만**(작가는 못 바꾼다) ~ 선정 마감일.
선정 마감일이 지나면 남은 검토 대기는 알림 없이 미선정 — 되돌릴 수 없다.

| 무엇 | 어디 |
|---|---|
| 규칙 한 곳(열린 창 · 선정 시작/끝 · 행 잠금) | `backend/src/lib/applicationWindow.ts`(`selectionStarted`·`selectionDeadlinePassed`) ↔ `frontend/src/lib/applicationWindow.ts` |
| 선정 마감일 — 순서 · 지나면 조용히 미선정 · 3일 전부터 알림 · 훑기 | `backend/src/lib/selectionDeadline.ts`(`assertSelectionOrder`·`closeOutExpiredSelections`·`sendSelectionReminders`·`sweepSelectionDeadlines`) |
| 수락만(거절 400 `NO_REJECT` · 검토 대기만 · 접수 중 400 · 선정 마감일 뒤 400, 관리자도) | `routes/exhibition.ts PATCH /:id/applications/:appId` |
| 등록 때 필수 · 순서 | `routes/exhibition.ts POST /` · `POST /hosted`(`withStageRules`) · 출품 자료 마감 변경 · 수정 요청 승인(`routes/approval.ts`) |
| [선정 마감일 변경](지나기 전까지 · 주최자) | `routes/exhibition.ts PATCH /:id/selection-deadline` · 화면 `ApplicantManager SelectionDeadlineEditor`(`SchedulePicker ceiling`) |
| 읽기 직전 정리(지원자 목록 · 작가 내 지원) · 1분 훑기(공개 목록 · 내 공모 · 운영 요약 · 공모 상세) | `routes/exhibition.ts` 각 GET |
| 모집 마감(되돌리기 400 · 아무도 미선정으로 바꾸지 않는다) | `routes/operation.ts PATCH /:id/lifecycle` |
| [선정 마치기] — 모든 공고 · 할 일 줄 버튼(휴대폰 아래 고정 줄 · 목록 줄, `act: 'finish-selection'`) · 아무도 안 뽑았으면 빨간 [아무도 뽑지 않고 마치기] | `routes/operation.ts POST /:id/finish-selection` · `lib/flowLabels.ts galleryNextTask` · `hooks/useLifecycle.tsx` 'finish' |
| 정원을 다 뽑으면 선정이 끝난다(남은 검토 대기 → 미선정, 알림 없음) | `lib/applicationWindow.ts closeOutIfFull` — 수락 · 초대 코드 참여 · 모집 인원 변경 · 모집 마감 / 저절로 시작된 선정은 `closeOutExpiredSelections` |
| 전시 확정·종료가 선정을 끝낸다(남은 검토 대기 → `closedOutAt`) | `lifecycle` 의 `confirmedNow`·`endedNow` |
| 지원 · 지원서 고치기 · 지원 취소(공모 행 `FOR SHARE`) | `routes/exhibition.ts POST /:id/apply` · `PUT/DELETE /:id/my-application` · `parseApplicationBody` |
| 확인창 빨간 한 줄(모집 마감 · 선정 마치기) | `ConfirmDialog warning` · `useLifecycle CLOSE_WARNING` |
| 할 일('M.D까지 선정하세요 · 검토 대기 N명' + `note`) · 단계(접수 마감일 경과 = 선정) · 띠 '선정 마감 · D-n' · 작가 '○○까지 선정 결과가 나와요' | `lib/flowLabels.ts galleryNextTask`·`recruitmentOver`·`flowStrip`·`artistPendingText` |
| 등록 달력 칸 '선정 마감일' · 한눈에 줄 '선정 ~M/D' · 상세 일정 띠 '선정 마감' | `lib/scheduleCalendar.ts exhibitionSchedule` · `lib/scheduleSummary.ts` · `lib/listings.ts scheduleSteps` |
| 갤러리 지원자 화면([수락하기]만 · '미선정' 줄은 까닭만 · 휴대폰 '선정 마감 D-n') | `components/shared/ApplicantManager.tsx` |
| 작가 [지원서 수정]·[지원 취소] | `components/workspace/ArtistExhibitionWorkspace.tsx` |
| 지원서 고치기 화면(`/exhibitions/:id/apply/edit`) | `pages/ApplyPage.tsx mode="edit"` |
| 알림 — 지원 취소 · 선정 마감(3일 전부터) | `APPLICATION_CANCELED`('지원 취소') · `SELECTION_DEADLINE`('선정 마감') |
| 배포 정리(선정이 이미 끝난 공모의 검토 대기 → 미선정) · 열 | `prisma/migrations/20261121160000_application_closeout_edit` · `20261121180000_selection_deadline` |

- 마감은 `claim('recruitmentClosed')` 로 공모 행을 잠근다 — 같은 때 온 지원·고치기·취소가 `lockOpenExhibition` 에서 기다렸다가 '마감됨'을 본다(마감된 공모의 지원서가 바뀌거나 새로 생기지 않는다).
  접수 마감일 경과로 넘어가는 쪽은 작가 쪽 판정(`applicationChangeBlock` — 마감일)과 갤러리 쪽 판정(`selectionStarted` — 마감일)이 같은 날짜를 보므로 겹치지 않는다.
- 결정 라우트: 전이 규칙(결과가 난 지원은 그대로) → 거절 400 → 접수가 끝났나 → 선정 마감일이 지났나(개발자 도구의 '수락 되돌리기'만 예외).
- 선정 마감일 정리·선정 마치기·확정·종료의 미선정 처리는 상태 조건 UPDATE(`status IN ('SUBMITTED','REVIEWED')`) 하나 — 동시에 둘이 와도 합이 실제 수다(LIF-13). 선정 마감일 정리는
  `e.selectionDeadline < 오늘 KST 0시` 조인 UPDATE 하나(`closeOutExpiredSelections` — 공모·작가로 좁힐 수 있다).
- 알림은 refKey 에 선정 마감일과 D-n 을 넣어 같은 날 두 번 가지 않는다(날짜를 늦추면 새 날짜 기준으로 다시 간다)(정산 재촉 `settlementReminder.ts` 와 같은 방식). 아직 접수 중이거나 검토 대기가 없으면 보내지 않는다.
- 정원을 다 뽑아 끝나는 길은 자리 잠금(`withSeatLock` — 공모마다 줄을 세운다) 안에서 수락과 같은 트랜잭션이다 — 남은 2자리에 4건이 동시에 와도 수락 2 · 나머지 미선정(늦은 쪽은 정원 400 또는 '선정이 끝나').
  Serializable 이던 때는 그 정리 UPDATE 가 다른 수락이 잡은 줄과 엇갈려 교착이 났다(동시 수락 5건 테스트가 잡았다).
  화면은 그 전에 말한다: 마지막 자리 수락 확인창 · [선택 수락]은 남은 자리보다 많이 고르면 열지 않는다 · 인원을 수락 수만큼으로 줄이면 확인창 · 모집 마감 때 이미 찼으면 그 줄.
- 관리자 할 일의 직접 운영 공모 '검토 대기'는 접수가 끝난 공모만 센다(`todoCounts`) · '멈춘 공모'의 검토 대기는 선정 마감일 없는 옛 공고만(`stallOf`).
  '지원 → 결과' 시간(`adminStats operationSpeed`)은 `closedOutAt` 행을 뺀다 — 사람이 내린 결정이 아니다.


## 비회원 작가 (2026-11-23, CLAUDE.md 규칙 91)

사용자 요청: "공모 주최자가 직접 자료 입력(참가자 없어도) — 가끔 사이트 가입 안 한 사람 것도 추가하고 싶다". 결정: 정원에 안 센다 · 작가 탭에 안 나온다 ·
사용자 관리에 안 넣는다 · 나중에 가입해도 이어 주지 않는다 · 연락처는 약력 칸에만 · 한 명씩. 목업 https://claude.ai/artifact/6ijvmJkTP8wYgYxCjoYoz5.

**데이터** — 작가 한 명 = 로그인할 수 없는 계정(`User.role='GUEST'`, 비밀번호·카카오 없음, `.invalid` 주소) + `ExhibitionGuestArtist`(공모 ↔ 계정, userId unique).
출품 자료(`ExhibitionSubmission`)·판매(`ArtworkSale`)·정산 비율(`ArtistSettlement`)이 회원 번호를 쓰므로 그대로 그 계정 번호를 쓴다.
지원(`Application`)을 만들지 않는다 — 지원자 목록·정원·단톡방·갤러리 [작가]·공고 지원 수·알림은 Application 기준이라 저절로 빠진다.

```
참여 작가(participantsOf) = 수락된 Application(지원 순) + ExhibitionGuestArtist(추가한 순)
  ├─ 들어가는 곳: 출품 자료 목록·대신 입력·한 사람 자료(PDF)·캡션 HWP·도록·정산 표·판매 저장 대상·[내 공모] 출품 자료 칸·출품 자료 알림 (n/m)·관리자 운영 조회 필요 수
  └─ 회원만: 출품 자료 안내·정산 확인 요청/재요청/미응답 알림/3일 자동 확인·완료 조건·확정/공지/정산 공개 알림
```

**서버** — `lib/guestArtists.ts`(규칙 한 곳) · `routes/operation.ts` `POST/PATCH/DELETE /operations/:id/guest-artists[/:userId]` ·
비회원만 있는 공모는 `POST /settlement/complete` 를 확인 요청 없이 받는다(요청 시각을 함께 적는다) · 공모·갤러리를 지우면 그 계정도 지운다(`lib/deletion.ts`) ·
사용자 목록(관리자 사용자 관리·회원 통계·멘션·개발자 로그인)과 이웃·대화·방명록에서 `role: GUEST` 를 뺀다.

**화면** — [출품 자료] 맨 아래 [비회원 작가 추가](`GuestArtistDialog`) → 그 작가 입력 칸이 열린다 · '비회원'(`GuestChip`) · '갤러리가 입력' · '입력함' ·
[이름 바꾸기]·[이 작가 빼기] · 정산 표 '확인 요청 없음' · 요약 탭 홈페이지 링크 없음 · 할 일 줄은 회원만 안내(`flowLabels galleryNextTask` 의 `guests`·`guestIncomplete`).

**검증** — backend `guest-artists.test.ts`(22) · frontend `guestArtists.test.ts` · e2e `92-guest-artists.spec.ts`(3).

## 갤러리 결과물 — 글자 PDF · 작품 리스트 · 정산서·지원서 · 도록 펼침면 (2026-11-24, CLAUDE.md 규칙 92 · 53)

사용자: "갤러리가 쓰는 자동화 기능의 결과물(캡션·작가노트 PDF 등) 퀄리티 점검 → 목업" → "캡션은 그대로 유지하고 나머지는 너 말대로 진행해".
목업 https://claude.ai/artifact/Btx9WUtbhETceu3D4CZ9gp · 하니스 `scratchpad/output-audit-2026-11/README.md`.

**왜** — 운영 문서가 전부 html2canvas 로 쪽을 그림으로 찍은 PDF 였다(글자 복사·검색 불가 · A4 높이로 잘라 붙여 쪽 경계에서 글자 줄이 반으로 잘림 · 출품 자료 ZIP 23.8초 11.5MB).
출품 자료는 작가마다 세 파일, 지원서는 사진이 찌그러지고 학력·수상이 빠졌고, 정산서는 빈 표가 많았고, 도록은 포트폴리오 엔진을 이어 붙여 105쪽(빈 쪽 17)이었다.

```
[내려받기 ▾] (hooks/useSubmissionDownloads.ts)          [정산서 ▾] (settlementController)      [지원서 전체 받기] (ApplicantManager)
  │ 작품 캡션(HWP)  — 서버, 예전 그대로(사용자 결정)
  │ 작품 리스트(PDF·엑셀) ─┐                                 │                                       │
  │ 출품 자료 PDF(ZIP)  ──┼── lib/operationPdf.ts ───────────┴───────────────────────────────────────┘
  │ 작품 원본(ZIP)      ──┘    │  빌더(순수): galleryDocs/{workList,submissionDoc,settlementDoc,applicationDoc}.ts
  │                            │  표기·번호: galleryDocs/format.ts  · 글자 조각: galleryDocs/text.ts · 엑셀: galleryDocs/xlsx.ts
  │                            │  약력 두 단(쪽마다 왼→오): galleryDocs/cvFlow.ts · 지원서·출품 자료는 compose*(미리 배치 → 다시 짜기, render.ts layoutProbe·loadMeasure)
  │                            └─ import('./galleryDocs/render') — 누를 때만: pdfmake(청크 pdfmake-*, PWA 제외) · Pretendard OTF(assets/fonts)
  │                                  · 그림 미리 받기(imageFetch) → 칸 크기로 줄여 JPEG(240/720px)
  │                                  · 한자·이모지 → GET /api/fonts/fallback(서버가 구글 글꼴 text= 의 TTF 를 대신 받음)
  └ 도록 PDF — lib/boothKit.ts(전용 조판, html2canvas 그림 PDF 그대로)
```

**두 번 도는 빌더** — 빌더는 그림 함수(`ImgFn`)를 받는 순수 함수다. 처음엔 `imageRecorder` 로 돌려 '어떤 그림을 어느 크기로'를 적고,
`prepareImages` 가 받아 줄인 뒤(못 받은 건 빈 칸 + 알림) 진짜로 돈다. 같은 입력이면 같은 문서라 두 번 돌아도 어긋나지 않는다.

**글꼴** — Pretendard OTF 보통·굵게(WOFF2 금지 — fontkit 이 빈칸으로 심는다). 없는 글자는 `glyphCoverage.ts` 범위 표로 가려 `FbCjk`/`FbEmoji` 조각으로 나누고,
`prepareFallbackFonts` 가 문서에 쓰인 그 글자만 서버에 물어 가상 파일로 등록한다(머리말·꼬리말 함수의 글자까지). 서버(`lib/fallbackFont.ts`)는
`User-Agent: Mozilla/5.0` 으로 구글에 물어 TTF 를 받는다(브라우저 UA 면 WOFF2) — gstatic 주소만 따라가고, 글자 600자·글꼴 4MB 상한, 메모리 200개.

**번호·표기** — `numberWorks`(참여 작가 순 × 출품 목록 순)가 작품 리스트·출품 자료 표·원본 ZIP 파일 이름(`padNo`)에 같은 번호를 준다.
재료·크기·가격·날짜 정리는 문서에 찍을 때만(저장값·화면·캡션은 그대로).

**서버가 더 내려주는 것** — 정산 응답 `approval.respondedAt` / `my-settlement` 의 `myApproval.respondedAt`(확인한 날 — 확인한 행은 뒤에 안 바뀌어 `updatedAt`, 자동이면 `autoApprovedAt`) ·
지원자 목록 user 의 `handle`(지원서의 홈페이지 링크). 스키마 변경 없음.

**도록** — `planCatalogue(artists, measure)`(순수, 잣대 주입) → 표지·소개·차례 → 작가마다 `planArtist`(짝수 쪽 — 다음 작가가 왼쪽에서 시작) → 4의 배수 → 뒷표지.
작품 쪽 나누기는 동적 계획법(`partition` — 넓이 로그 합 최대, 그림 하한 150px·42,000px²), 작가노트는 실제로 재서(`domMeasure`) 넘치면 잇고 조금 넘치면 한 단계 작게,
재기 전에 쓰이는 글자까지 웹 글꼴을 받는다(`loadCatalogueFonts`). 데모 10명 64점: 105쪽 → 64쪽(빈 쪽 0).

**검증** — frontend `galleryDocsText`·`operationPdfDocs`·`settlementPdf`·`applicationPdf`·`boothKit`·`galleryDocsGuards`(+ 도우미 `docTestUtils.ts`) ·
backend `gallery-docs.test.ts` · e2e `24`·`27`·`28` · 하니스로 실제 내려받기(크롬): 출품 자료 ZIP 2.3~3.1초 2.9MB · 작품 리스트 0.4~1.2초 · 정산서 0.3~0.9초 · 한자·이모지 글꼴이 실제로 심겼는지(Noto Sans KR·Noto Emoji 부분 글꼴).

## 포트폴리오 제작 리뷰 후속 — 결함 8 · 결과물 9 · 제작 화면 5 (2026-11-30, CLAUDE.md 규칙 93)

사용자: "포트폴리오 제작기능의 제작/결과물 각각에 대한 디자인/UX/UI를 모두 상세히 리뷰 → 개선안을 반영한 목업 먼저" → **"1,2,3 모두 반영해서 구현하자"**
(① 범위 전부 — 결함 → 결과물 → 화면 ② 처음 디자인 = 추천 첫째, 이미 고른 작가는 그대로 ③ 작품 설명은 쓴 작가에게 처음부터 켠다).
목업 https://claude.ai/artifact/YEVUkUyGmGc1JDXskY37TE · 하니스 `scratchpad/portfolio-review-2026-11/README.md`. **프론트만 바뀌었다**(서버·스키마·환경 변수 변경 없음).

### 왜 — 작품이 있는 작가 75명의 책 702쪽을 뽑아 쟀다
| | 고치기 전 | 지금 |
|---|---|---|
| A1 미리보기 글 정렬 | 버튼 안이라 가운데(13쪽 중 7쪽이 PDF 와 다름) | 어긋난 글자 0 |
| A2 미리보기 작품 크기 | 한 점 쪽 넓이 화면 36% ↔ PDF 49% | 같다 |
| A3 크게+작게 | 75권 중 22권 깨짐(세로로 쌓은 칸의 `flex:0 0 폭` 이 높이가 됐다) | 0 |
| A4 작품 설명 | 쓴 149점 중 47점만 실림(알아서 배치) | 149/149 (디자인 여섯 · 손 배치 · 용지 셋) |
| A5 디자인 여섯 | 표지·색·글꼴만 다르고 속지가 같음 | 디자인마다 배치가 다름 |
| A6 긴 작가노트 | 쪽을 42~64% 만 채우고 문장 중간에서 넘어감 | 쪽 끝까지 채우고 문장 끝에서 |
| A7 작품 목록 번호 | 실린 순서와 다름(43권 중 10권) | 실린 순서 |
| A8 프로필 사진 | 3:4 로 잘리고 두 번 나옴(15권) | 자르지 않고 한 번 |
| B1 캡션 거리 | 13mm 넘게 떨어진 쪽 99 중 82 | 작품 바로 아래 5mm |
| B2 글자 크기 | 8pt 아래가 58% | 글 10.4 · 약력 9.5 · 설명 9.2 · 캡션 11.3/8.6pt |
| B3 마지막 장 | 연락처 몇 줄뿐 | 약력 쪽 아래(없으면 작품 목록 쪽 아래), 눌리는 링크 |

### 구조
```
design(PdfDesign) ─ auto? ─┬─ 예 → planRecipe(design.direction)  lib/portfolioRecipes.ts   (무엇을 어느 쪽에)
                            └─ 아니오 → balancedSplit(worksLayout)                         (고른 배치 그대로, 나누기만 고르게)
                                   │  쪽 계획 { composition, items }
                                   ▼
lib/portfolioFormats.ts  worksPages → hero·label·full·bleed·pair·rows·feature·duo/grid/index   (그리기 — 크기는 전부 재서)
                                   │  글의 줄 수·높이
                                   ▼
lib/portfolioMetrics.ts  글꼴 6종의 실제 폭 표 → countLines · proseHeight · flowText(문장 끝에서 넘김)
```
- **레시피는 '무엇을 어느 쪽에'만** 정하고 자리가 되는지는 엔진에 묻는다(`rowsFit`·`pairFit`·`bleedFit` — 그리는 함수와 같은 계산). 작가의 순서를 바꾸지 않고 무작위가 없다.
- **한 점 쪽**: `placeBelow`(글 아래 — 글이 다 실리는 가장 큰 그림을 이분탐색) ↔ `placeSide`(글 옆)를 재서 `better`. 남는 글은 `storyPages`(자르지 않는다).
- **글 쪽**: `prosePages` — [이름 칸 | 글 칸] 격자, 짧으면 크게, 몇 줄 남으면 글자를 한 단계 줄이거나 `evenPages`, 가로 용지는 두 단.
- **약력**: `splitCvLine`·`cvRows`(앞의 날짜를 세로줄로) → `cvPages(reserve)` 가 글자를 한두 단계 줄여서라도 **마지막 쪽에 연락처 자리**를 만든다 → `contactTail`.
  `TAIL` 자리표는 약력 마지막 쪽·작품 목록 마지막 쪽에 있고 `buildPortfolioPages` 가 채우거나 지운다. `PortfolioPage.contact` 로 화면이 그 쪽을 찾는다.
- **링크**: 엔진은 `<a data-href>` 로만 적는다. 내려받기 `portfolioExport.pageLinks`(getClientRects → mm) → `pdf.link`, 인쇄 `portfolioPrint.withLinks`.
- **표지**: 고르는 15종(`COVER_LAYOUTS`) + 디자인의 표지 다섯(`DESIGN_COVERS`). 자동 사진은 `coverOrder`(홈페이지 대표작 먼저, 2쪽과 겹치면 다른 작품) — 표지는 **맨 마지막에** 만든다(2쪽에 무엇이 실렸는지 알아야 한다).
  `buildCover` 는 표지 한 쪽만(표지 고르기 20종을 그릴 때 책 전체를 다시 짜지 않는다).
- **미리보기 사진**: t800 + `srcset="… {썸네일 폭}w" sizes="{원본 폭}px"` → 브라우저가 원본과 같은 크기로 놓는다. 작품 칸은 `min-width:100%`(비율을 아는 사진만).

### 제작 화면 (`components/portfolio-maker/`)
| 파일 | 바뀐 것 |
|---|---|
| `PortfolioMaker.tsx` | 머리 한 줄(제목·용지·상태·[작품·글], 1024px 은 상태가 다음 줄) · 처음 디자인(`initialDesign`) · [작품 정보] 창(`ArtworkMetaModal` — 같은 쪽 작품 오가기 `onSwitch`) · 돌아온 쪽으로 스크롤(`location.state.pfmPart`) · 쪽 줄은 `useDeferredValue` |
| `PageRail.tsx` | **새** — PC 왼쪽 쪽 줄(보는 쪽을 따라온다) · 휴대폰 [한눈에] 격자 |
| `BookPreview.tsx` | 쪽 위 단추 — [표지 고치기]·[작품 정보]·[글 고치기]·[실리는 정보 고치기] · `data-page-contact`·`data-page-part` |
| `DesignRow.tsx` | 표지·속지를 함께 보이는 카드 — 지금 값으로 그리고 지금 것이 늘 표시(`isCurrentDirection`). 고른 카드만 매번 다시 그린다 |
| `customizeTabs.tsx` | [표지] 내 작품으로 그린 표지 · 대표작 1점 먼저 · '이 디자인의 표지' / [작품] 디자인별 배치 한 줄 설명 · 설명이 실리는 작품 번호 |
| `ScaledPage.tsx` | `text-align:start`(버튼 안에서도) · `content-visibility:auto` |

`lib/portfolioMaker.ts`: `initialDesign`·`isMakerSaved`(저장한 적이 없으면 추천 첫째 · 홈페이지에서 고른 색·글꼴은 지킴) · `isCurrentDirection` · `resetTab`('처음' = 고른 디자인의 값) ·
`printableAvatar`(우리 저장소 사진만 — 카카오 프로필 사진은 파일을 만들 때 받아 올 수 없다) · `pageWorks`.
`lib/homepageEdit.ts`: `editHref(…, { from: 'portfolio' })` / `editReturn` — 글을 고치러 갔다가 저장·취소·나가기가 이 화면의 그 쪽으로 돌아온다.

### 추천 점수 (`lib/portfolioDirection.ts`)
처음 디자인이 추천 첫째라 점수가 곧 첫인상이다. 작품 정보가 없는 책을 '미니멀'로 올리던 값(+18)을 뺐다 — 미니멀의 속지는 작품을 작게 두므로 캡션도 없는 책에서는 빈 쪽에 작은 그림만 뜬다(75명 중 47명).
지금 시작: 갤러리 도록 53 · 모아보기 10 · 작품 우선 8 · 에디토리얼 4(`node scratchpad/portfolio-review-2026-11/recs.mjs`).

### 검증
- `audit.mjs all` — 75권 × (디자인 7 + 손 배치 7) × 용지 3 × 크롬·사파리 엔진(`ENGINE=webkit`): 넘침·겹침·비율·쪽번호 0, 설명 149/149. `engines.mjs` 는 두 엔진의 줄 수·자리를 맞댄다(배포 전 점검에서 사파리만 연락처 이메일이 두 줄로 꺾이는 것을 찾아 고쳤다 — 값 칸에 남는 폭을 전부 준다).
- 굽기 전에 `waitPageFonts` — 그 쪽에 쓰인 글자의 글꼴 묶음까지 받는다(미리보기가 먼 쪽을 그리지 않아 내려받을 때 처음 쓰이는 글자가 있다). 남은 것: 약력이 없는 11~13명의 연락처만 있는 끝 쪽 · 아주 긴 비율/미니멀의 작은 쪽 34.
- `preview-vs-pdf.cjs` 13쪽 어긋난 글자 0 · `pf/download-check`(실제 내려받은 파일 ↔ 미리보기, 디자인 여섯 포함 13조합, 줄 밀림 ≤2px · 어두운 지면은 반전해 잰다) · `portfolio-maker/walk.js`(크롬·사파리 엔진 × 8화면).
- 프론트 `portfolioMetrics`·`portfolioLinks`(신설)·`portfolioFormats`·`portfolioArtDirection`·`portfolioMaker`·`portfolioMakerScreen`·`homepageEdit(or)` · e2e `64`(L 8개 추가) · `65` · `72` 외.

## 커뮤니티 시리즈 — 글쓴이가 자기 글을 묶는다 (2026-12-07, CLAUDE.md 94)

사용자 결정(목업 뒤): 칼럼 탭 위에 시리즈를 늘어놓지 않는다("시리즈가 나중에 몇 개가 될지 모르잖아") · **글쓴이의 그루핑** · 시리즈를 안 고른 글도 **나중에 넣고 빼기 쉽게**.
목업은 비공개 캔버스(메모리 `column-series-mock-2026-12`). 탭과 무관하게 묶고, 목록 카드에는 '시리즈명 · N편' 한 줄만 둔다(사용자에게 알린 기본값).

```
 글쓰기 [시리즈 ▾] ─ SeriesDialog(내 시리즈 · 새로 만들기) ─▶ 작업본 PUT {seriesId} · 등록 POST /community {seriesId} ─▶ 맨 끝 편(appendToSeries, 시리즈마다 잠금)
 글 화면 /community/:id ── 시리즈 줄(제목 위, 누르면 목차 창) · 본문 끝 시리즈 상자(목차·앞뒤 편, 길면 접힘) · 글쓴이 [시리즈] ─▶ PATCH /:id/series
 시리즈 페이지 /community/series/:id ── 표지(앞 편부터 첫 사진)·소개·[1편부터 읽기]·목차(1편부터/최신부터)
      └ 주인 [시리즈 관리] ─ 이름·소개 · ↑↓ 순서 · 빼기 ([저장]에서 한 번에: 빼기 → PUT order → PATCH) · [내 글 넣기](candidates → POST posts) · 지우기
 목록 카드 ── rowSelect.seriesId → seriesLabels(한 번에 셈) → '시리즈명 · N편'
```

- **서버** `backend/src/lib/postSeries.ts`(규칙 한 곳): `SERIES_LIMITS`(이름 40 · 소개 300 · 한 사람 100개 · 한 번에 넣기 50 — 프론트 `lib/postSeries.ts` 와 같은 값, 테스트가 대조) ·
  `appendToSeries`(잠금 `LOCK_NS.postSeriesOrder` — 같은 순서 값이 둘 생기지 않게) · `reorderSeries`(전체 목록이 아니면 409) · `seriesLabels`(목록 줄들의 시리즈를 한 번에) · `createSeries`(잠금 `postSeriesCreate` — 개수 상한).
  같은 이름은 DB unique → P2002 → 409. 편 번호는 저장하지 않는다 — 빼고 지워도 번호가 비지 않는다.
- **익명과 함께 못 쓴다** — 시리즈엔 글쓴이 이름이 붙는다. 올리기·넣기는 400, 시리즈 칸 없는 옛 화면이 익명으로 고치면 시리즈에서 뺀다.
- **고치기**: 편집기는 시리즈를 **바꿨을 때만** 보낸다(`seriesTouched`) · 다시 연 고치기 작업본은 **글의 지금 시리즈**를 싣는다(글 화면에서 바꾼 것을 옛 값으로 되돌려 올리지 않게).
- **화면**: `components/post/SeriesDialog.tsx`(고르기 — 글쓰기·글 화면 공용, z-[90]: 글쓰기 화면이 z-[60]) · `SeriesNav.tsx`(시리즈 줄·목차 창·본문 끝 상자) · `SeriesManageDialog.tsx`(관리 + `AddPostsDialog`) ·
  `pages/CommunitySeriesPage.tsx` · `PostListItems` 의 `data-series-tag` · 날짜는 `seriesDate`(한국 날짜, 규칙 14).
- **알림**: 필진 탭의 시리즈 글은 이웃 알림이 "○○님이 ‘시리즈’ N편을 올렸어요: 제목".
- **확인 데이터**: `seed-community-demo.ts` 가 시리즈 6개를 실제 API 로 — 한지우 '물의 기억'(3편 + 시리즈를 골라 둔 쓰던 글) · '처음 여는 개인전'(작업일지·전시 준비 두 탭) · 빈 '사진 찍기 연습' ·
  도하린 '목판 일기' 2 · 오세린 '버려진 것들로' 2 · 서도윤 '전시장 산책' 9(긴 시리즈). 한지우의 '작품 사진…' 글은 시리즈 밖(넣어 보기용).
- **검증**: backend `community-series.test.ts` 18 · frontend `communitySeries.test.ts` 11 · e2e `93-community-series` 4 · 하니스 `scratchpad/series/look.js`(크롬·사파리 엔진 × PC·휴대폰, 17 확인 — 바꾼 것은 끝에 되돌린다).

## 칼럼 '회원만 읽기' — 비회원은 앞부분만 (2026-12-07, CLAUDE.md 95)

사용자 결정(목업 뒤): [칼럼] 탭에만 · 관리자 [개발자 도구] 스위치로 켜고 끈다 · '남은 분량 · 사진 N장' 줄은 없다. 목업은 비공개 캔버스(메모리 `column-preview-wall-mock-2026-12`).

```
 관리자 [개발자 도구] [칼럼 회원만 읽기] ─ PUT /admin/dev-settings {columnMembersOnly} ─▶ '칼럼' 탭 id → AppSetting membersOnlyTabId (끄면 행 삭제)
 비회원 GET /community/:id ─ optionalAuth · viewerId 없음 · categoryId == 적어 둔 탭 ─▶ previewDoc(doc | legacyToPostDoc)
      └ 잘렸으면 doc·body·images = 앞부분 · comments [] · poll(앞부분에 없으면 null) · profiles 글쓴이만 · preview {from}
 글 화면 ─ preview 면 흐림 + MembersWall(카카오 · 이메일 가입 · 로그인 — 모두 setPostLoginRedirect('/community/:id?from=N'))
      └ 돌아오면 전문 → .post-body 의 N 번째 덩어리로 내려가고 ?from 삭제 · 화면 이동 없이 로그인되면 상세 다시 받기
```

- **규칙 한 곳** `backend/src/lib/postPreview.ts` — `previewDoc`(내용 덩어리 3개 · 짧은 글 40%·최소 1 · 소제목·빈 문단·구분선은 세지 않음 · 전체면 자르지 않음) · `membersOnlyTabId` · `findColumnTab`(이름 '칼럼', 보이는 탭 먼저) · `membersOnlyState`(개발자 도구 카드).
  설정 값은 `lib/appSettings.ts` 의 `getSetting`/`setSetting`(null 이면 행 삭제).
- **안 바꾼 것**: 목록(`rowSelect` 의 요약·사진 수·첫 사진) · 공유 미리보기 · 검색 · 읽는 시간(전문 기준) · 숫자 · 이 탭의 다른 글 · 시리즈 목차. 회원은 역할과 무관하게 전부.
- **화면**: `components/post/MembersWall.tsx` · `frontend/src/lib/postPreview.ts`(`continueHref`·`readContinue`·`continueTarget`) · `CommunityPostPage`(흐림 `data-preview-fade` · 앞부분이면 댓글 칸 없음) ·
  MyPage `DevToolsSection`(카드 둘 · 공용 `DevSwitch` · 칼럼 탭이 없으면 스위치 잠금).
- **확인 데이터**: `backend/scripts/seed-column-demo.ts`(로컬 전용, 실제 API — 칼럼 탭·가상 필진·길이 다른 글 넷·댓글·스위치 켬, `--clean`).
- **검증**: backend `column-members-only.test.ts` 12 · frontend `columnMembersOnly.test.ts` 6 · e2e `94-column-members-only` 2 · 하니스 `scratchpad/column-wall/look.js`(크롬·사파리 엔진 × PC·휴대폰, 27 확인).

## 홈 칼럼 칸 · 커뮤니티 대표 사진 · 배너 순서 (2026-12-10, CLAUDE.md 96)

사용자 결정: "칼럼은 공들이는 글이니 홈에서 잘 보이게 — ArtStory 를 반으로 줄이고 그 오른쪽에" → 목업(`scratchpad/home-column-mock/`) → "모바일은 마감임박 공모를 빼고 그 자리에 칼럼" →
구현 지시와 함께 "관리자 배너 순서 바꾸기" · "사진이 여러 개인 글은 올릴 때 대표 사진을 고르게".

```
 PC  HomePage ─ HeroSlider → ArtWorks → StoryColumnRow(@container/home)
                                          ├ StoryRail split  ── GET /stories/public?rail=1
                                          └ HomeColumn        ── GET /community/column?limit=3  ({tab, posts} — 칼럼 탭 3편: 고정 먼저 → 최신 · 공지 빼고)
                 줄 폭 ≥ 56rem(896px) 이면 두 칸(반반, gap 48) · 아니면 위아래 · 칼럼 글이 없으면 소식 줄이 한 줄 전체 · 받는 동안은 나눠 둔다
 휴대폰 HomeTabs ─ [ArtWorks · ArtStory · 인기글 · 칼럼] — 칼럼 칸은 HomeColumn bare (글이 있다고 알려 온 뒤에만 탭)
 글쓰기 [등록]/[수정 완료] ─ coverCandidates(doc) 2장 이상? ─ 예 → CoverDialog(라디오 · 처음은 지금 대표 사진/첫 사진) → body.cover
                                                       └ 아니오 → cover null(서버가 첫 사진)
 관리자 [히어로 관리] ↑↓ ─ 낙관적으로 ['hero-slides'] 옮김 → PUT /hero-slides/order {ids 전부} (409 면 되돌리고 알림) — 홈 배너도 같은 캐시
```

- **칼럼 탭 판정은 서버 한 곳** — `lib/postPreview.ts activeColumnTab()`: 회원만 읽기(규칙 95)가 적어 둔 탭 id → 없으면 이름 '칼럼' → 숨긴 탭이면 없음. 화면은 응답의 `tab.slug` 로 [전체 보기].
- **반쪽 소식 줄**: `StoryRail split` — 카드 폭 `calc((100% - 1.5rem)/3)` 로 세 장이 꼭 맞고(3:5), 화살표는 보이는 장 수(최대 4)만큼 넘긴다.
  컨테이너 쿼리(`@4xl/home:`)인 이유: 로그인하면 오른쪽 사이드바가 224px 를 먹어 같은 1280 창에서도 줄 폭이 1184 ↔ 960 으로 다르다 — 뷰포트(`lg:`)로 가르면 좁은 줄에서 카드가 뭉개진다.
- **대표 사진**: 서버 `pickCover`(쓸 때 — 2장 이상 · 글의 사진 중 하나, 아니면 null) · `postCover`(읽을 때 — 없거나 빠졌으면 첫 사진). 고치기 작업본(`draftPostInfo`)이 지금 대표 사진을 싣는다.
  고치는 화면이 `cover` 를 안 보내면(배포 사이 옛 화면) 지금 값을 지킨다. 쓰는 동안 사진마다 [표지로] 같은 단추는 두지 않는다(고르는 곳은 올릴 때 하나).
- **배너 순서**: 숫자 '순서' 칸을 없애고 목록의 ↑↓(끌어 옮기기 없음 — 휴대폰에서 스크롤과 싸운다). PATCH 는 여전히 `order` 를 받는다(옛 화면).
- **검증**: backend `community-home-column.test.ts` 6 · `community-cover.test.ts` 6 · `hero.test.ts`「히어로 배너 순서」5 · frontend `homeColumn.test.ts` 9 · `homeTabs.test.ts` · `postCover.test.ts` 11 · `heroOrder.test.ts` 3 ·
  e2e `81`(칼럼 탭 · PC 한 줄 · 빈 칼럼 · 좁은 줄) · `79` A(대표 사진 고르기 → 목록 그림) · `13`(배너 ↑↓ → 홈 순서) · 하니스 `scratchpad/home-column-mock/look.js [chromium|webkit]`(PC 5폭 × 비회원·로그인 · 가로채기 다섯 · 휴대폰 3폭).

## 링크 모음 페이지 `/links` (2026-12-27, admin.md 규칙 102)

인스타그램 프로필 등에 거는 링크트리를 대신하는 우리 페이지. 관리자가 마이페이지 [화면 관리 › 링크 페이지]에서 고친다.

| 층 | 파일 | 하는 일 |
|---|---|---|
| 규칙 | `backend/src/lib/linkPage.ts` | 기본 목록 · 주소 검사(`isAllowedLinkUrl` — https 또는 `/…`) · zod 스키마 · `AppSetting`(key `linkPage`) 읽기/쓰기 · 방문자용 걸러내기 |
| API | `routes/linkPage.ts` · `routes/admin.ts` | `GET /api/link-page`(공개, 보이는 것만) · `GET/PUT /api/admin/link-page`(ADMIN, 통째로 저장) |
| 검색 | `lib/seoMeta.ts PAGE_META` · `lib/seoBody.ts LISTS` | 제목·canonical · 첫 HTML 에 링크 목록(규칙 99) · 사이트맵 정적 주소 |
| 통계 | `lib/guestActivity.ts guestPageKind` | 비회원 둘러보기에서 '링크 모음' |
| 화면 | `frontend/src/pages/LinksPage.tsx` | Layout 밖 단독 화면 · 사이트 안은 `<Link>`, 바깥은 새 창 · 주소로 아이콘 |
| 편집 | `frontend/src/components/admin/LinkPageSection.tsx` | 줄 편집 · ▲▼ · 강조/보이기 · 저장 전 칸 검사(`frontend/src/lib/linkPage.ts` — 서버 함수의 거울) |

DB 스키마 변경 없음. 테스트: backend `link-page.test.ts` · frontend `linkPage.test.ts`.
