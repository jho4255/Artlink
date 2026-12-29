# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

ArtLink — 갤러리-아티스트 매칭 모바일웹 플랫폼 (PWA). 3가지 역할: Artist(포트폴리오/지원/리뷰), Gallery(갤러리/공모 등록), Admin(승인/운영). Frontend와 Backend가 분리된 모노레포 구조.

> 🔑 **새 세션/계정 인계 시**: `HANDOFF.md`의 **0장(계정 인계)** 을 먼저 읽으세요. 현재 상태·최근 변경 이력·다음 작업·운영(배포/계정) 정보가 정리돼 있습니다.

## 영역별 규칙 — 그 영역을 고치기 전에 해당 파일을 먼저 읽을 것

이 파일에는 어디서나 지킬 규칙만 둔다(2026-12-06 에 나눴다 — 예전 한 파일이 38만 자라 매 세션 컨텍스트의 3분의 1을 먹었다).
기능별 규칙은 **번호 그대로** `.claude/rules/` 에 있고, 그 영역 파일을 Read/Edit 하면 자동으로 붙는다.
⚠️ 파일을 `sed`·`grep` 으로만 보면 자동으로 안 붙을 수 있다 — **그 영역을 고치기 전에 아래 파일을 직접 Read 할 것.**
문서·코드 주석의 "규칙 NN" 도 이 표로 찾는다. 새 규칙은 그 영역 파일에 이어 적고, 어디서나 지킬 규칙만 이 파일에 둔다.
⚠️ 배포 뒤 실서버 브라우저 점검은 `admin.md` 규칙 64 의 비콘 막기(`page.route` 로는 못 막는다)를 먼저 볼 것.

| 파일 | 영역 | 규칙 |
|---|---|---|
| `.claude/rules/artlook-engine.md` | ArtLook 합성 엔진 · 액자 · 벽 자산 | 36, 37, 38, 39, 40, 41, 42, 43, 44, 44b, 44c, 44d, 44e, 44f, 44g, 44h, 44i, 44j, 44k, 44l, 75 |
| `.claude/rules/artlook-screen.md` | ArtLook 화면 · 작품 창 [벽에 걸어 보기] | 65, 74, 85 |
| `.claude/rules/portfolio-pdf.md` | 포트폴리오 PDF(엔진·제작 화면·뷰어) | 19, 45, 45b, 54, 62, 70, 93 |
| `.claude/rules/gallery-docs.md` | 갤러리 결과물(도록·출품 자료·작품 리스트·정산서·지원서) | 53, 92 |
| `.claude/rules/exhibition-flow.md` | 공모 흐름(등록·지원·선정·운영·정산) | 26, 57, 59, 61, 63, 67, 68, 76, 77, 88, 90, 91 · '1:1 공모 초대는 없앴다' · '공모 진행 범위' |
| `.claude/rules/homepage.md` | 작가·갤러리 홈페이지 · 편집 화면 | 31, 49, 50, 51, 56, 60, 71, 72, 82 |
| `.claude/rules/home-and-lists.md` | 홈 · 작가 탭 · 목록/상세 · 등록 화면 · 배너 · 소개 팝업 · 홈 칼럼 칸 | 48, 73, 83, 84, 96 · '갤러리 리뷰에서' · '[작가] 탭' · '홈 레이아웃' |
| `.claude/rules/chat.md` | ArtTalk(대화) | 33, 87 · '대화 — 갠톡' |
| `.claude/rules/community-story.md` | 커뮤니티 · ArtStory · 멘션 · 이웃 · 시리즈 · 칼럼 회원만 읽기 · 읽는 시간 없음 | 80, 81, 94, 95, 98 · '커뮤니티 · 소셜' · '@멘션 · 하이라이트' · '커뮤니티 (1단계' |
| `.claude/rules/admin.md` | 관리자 화면 · 통계 · 1:1 문의 알림 · 링크 모음 페이지(`/links`) | 58, 64, 78, 89, 102 |
| `.claude/rules/auth-mobile.md` | 가입·로그인·메일 · 안드로이드/iOS 앱 · 카카오 | 52, 66, 79, 86, 100 |
| `.claude/rules/images.md` | 업로드 이미지 · 썸네일 | 21b, 55 |
| `.claude/rules/seo.md` | 검색 노출(robots · 사이트맵 수정일 · RSS · 네이버 자동 알림 · 페이지 제목 · 첫 HTML 의 본문 · 없는 글 404) · 로봇 거르기(조회수·방문 통계) — **공모·글을 고치거나 지우는 라우트를 만들 때도** | 97, 99, 101 (마커는 이 파일 25) |
| `.claude/rules/ui-scenarios.md` | 유저 시나리오 · 공통 화면(Navbar·하단 탭바·마이페이지) | '유저 시나리오 및 UI 로직 상세' 절 |

## Commands

```bash
# 전체 실행 (PostgreSQL 시작 → 마이그레이션 → 시드 → 백엔드+프론트엔드 동시 실행)
bash run_web.sh

# Frontend (frontend/ 디렉토리에서)
cd frontend && npm run dev           # 개발 서버 (localhost:5173)
cd frontend && npm run build         # 프로덕션 빌드
cd frontend && npm run lint          # ESLint
cd frontend && npm test              # Vitest 전체 테스트
cd frontend && npx vitest run src/__tests__/show.test.ts  # 단일 테스트 파일

# Backend (backend/ 디렉토리에서)
cd backend && npm run dev            # tsx watch 개발 서버 (localhost:4000)
cd backend && npm test               # Vitest 전체 테스트 (순차 실행, artlink_test DB 사용)
cd backend && npx vitest run src/__tests__/gallery.test.ts  # 단일 테스트 파일

# Database (backend/ 디렉토리에서)
cd backend && npx prisma migrate dev    # 마이그레이션 생성+실행
cd backend && npx prisma generate       # Prisma 클라이언트 재생성
cd backend && npx prisma studio         # DB GUI (localhost:5555)
cd backend && npx tsx prisma/seed.ts    # 시드 데이터 실행

# WSL2 필수: PostgreSQL 재부팅 후 수동 시작
sudo service postgresql start

# 안드로이드 앱(mobile/, 규칙 79) — 환경을 불러온 뒤 윈도우 쪽 에뮬레이터로
. mobile/scripts/env.sh                  # JDK 21 · Android SDK · Node 22 (리눅스 쪽 빌드)
bash mobile/scripts/emu.sh start         # 윈도우 에뮬레이터(ArtLink_Pixel7) 띄우고 부팅 대기
bash mobile/scripts/emu.sh dev           # 앱이 로컬 개발 서버(localhost:5173)를 보게 빌드·설치·실행
bash mobile/scripts/emu.sh shot | dump | tapon "<글자>" | pageurl | js "<식>"   # 확인 도구

# iOS 앱(mobile/ios, 규칙 100) — 맥 + Xcode. 시뮬레이터는 맥의 localhost 를 그대로 본다
bash mobile/scripts/sim.sh dev           # 앱이 로컬 개발 서버(localhost:5173)를 보게 sync·빌드·설치·실행
bash mobile/scripts/sim.sh shot | url <주소> | push <json> | log       # 확인 도구

# ⚠️ 고친 게 화면에 안 나오면 **dev 서버가 겹쳐 떴는지 먼저 볼 것** (2026-09-04 실제로 겪음)
#    run_web.sh 를 여러 번 돌리면 vite 가 5173→5174→5175 로 밀려 뜨고, tsx watch 도 여러 개가 된다.
#    포트 4000 을 잡은 게 옛 프로세스면 **코드를 고쳐도 API 응답이 안 바뀐다** — 고쳤는데 안 고쳐진 것처럼 보인다.
ss -ltnp | grep -E ':4000|:517'          # 하나씩만 떠 있어야 정상
#    ⚠️ 떠 있는 게 하나여도 **그 프로세스가 고친 파일을 놓쳤을 수 있다**(2026-10-03: 4001 의 tsx watch 가 admin.ts 수정을 못 받아 옛 코드로 500 —
#       vitest 는 새로 읽으니 통과했다). 서버 로그의 마지막 '서버 실행 중' 시각과 파일 수정 시각을 비교하고, 늦었으면 그 서버를 다시 띄울 것.
pkill -f 'ArtLink/backend/node_modules/.bin/tsx watch'; pkill -f 'ArtLink/frontend/node_modules/.bin/vite'
```

## Architecture

**모노레포**: `frontend/` (React+Vite+TS) + `backend/` (Express+Prisma+PostgreSQL)

### Key Patterns
- **Vite proxy**: `/api` → `localhost:4000`, `/uploads` → `localhost:4000`
- **Auth flow**: Axios 인터셉터가 JWT 자동 첨부, 401 → `authStore.logout()`
- **TanStack Query**: `invalidateQueries` on all mutations (cross-component 포함)
- **Optimistic updates**: 모든 찜 토글에 적용 — `onMutate`(cancelQueries + setQueryData flip) → `onError`(rollback) → `onSettled`(invalidate)
- **MyPage 찜 삭제**: `setQueriesData`로 galleries/exhibitions 캐시까지 직접 수정 (stale 캐시 깜빡임 방지)
- **Review CUD → gallery rating 자동 재계산** (aggregate)
- **GotM**: GET에서 만료된 항목 where 필터 (deleteMany 아님, DB 레코드 유지)
- **Favorite toggle**: existing→delete, not→create, return `{favorited: bool}`
- **Cascade delete**: Gallery→Images/Exhibitions/Shows/Reviews, Exhibition→PromoPhotos/Applications
- **AppError class**: `statusCode` 포함 구조화된 에러
- **ImageLightbox**: Portal 기반, `initialIndex` prop 사용 (NOT `currentIndex`), 부모에서 `AnimatePresence`로 감싸야 exit 애니메이션 동작

## Testing

- **테스트 수**(2026-12-29): Backend 2133 (supertest, `artlink_test` DB 순차) · Frontend 2088 (jsdom) · E2E 556(11-30 기준 — 그 뒤 `93`·`94` 스펙 6 · 12-10 `81` 3·`13` 1 · 12-29 `79` 1 추가). 그 전 실행 기록은 git 이력(`git log -p CLAUDE.md`)에 있다.
  ⚠️ `selection-deadline` 의 '선정 마감일 당일' 1건은 **로컬에서 KST 0~9시에 돌리면 실패한다**(코드 결함 아님, 2026-12-11 확인) — 로컬 Postgres 시간대가 `Asia/Seoul` 이고
  Prisma 는 raw SQL 의 Date 를 `timestamptz` 로 보내 `timestamp` 칸이 9시간 당겨 읽히는데, 그 테스트만 '지금 시각'을 마감일로 넣는다. 실제 마감일은 날짜만(UTC 0시)이라 어느 시간대에서도 맞게 판정된다.
- 전체 실행 기준선: 실패는 `12`(FAQ 복원 전 스펙) 1개·`53`(핸들 주소 2개, 실행 순서 의존 — 2026-11-14 고쳤다, 전체 실행 재확인 전) 뿐 — 2026-11-13 445개 중 435 통과 · 4 건너뜀 · 그 밖의 실패 3개는 아래 두 ⚠️ 와 `59` 위치자로 고쳤다. (옛 주의 '전체 실행 전에 백엔드를 새로 띄울 것'의 이유였던 조회수 '30분 안 같은 사람' 기억은 2026-12-06 에 없앴다 — 커뮤니티 조회수는 화면을 열 때마다 센다.) ⚠️ 읽은 알림은 안 읽은 알림 뒤로 가므로(벨은 10줄) 알림을 다시 누르는 스펙은 시작할 때 `read-all` 할 것(`78` B — 전체 실행에선 작가 계정에 안 읽은 알림이 99개 넘게 쌓인다). ⚠️ E2E 의 `DATABASE_URL` 에 Prisma 전용 옵션(`?connection_limit=…`)을 붙이지 말 것 — `38`·`56` 이 그 주소로 `psql` 을 불러 'invalid URI query parameter' 로 실패한다. 그 밖에 `62` F(프로필 탭 주소 칸)가 가끔 흔들린다: 프로필 탭이 `/auth/me` 응답으로 입력 칸을 다시 채워, 응답이 늦으면 먼저 친 글자를 덮는 옛 경쟁 — 다시 돌리면 통과
- ⚠️ **훅은 `if (isLoading) return` 위에** — `__tests__/hooksBeforeReturn.test.ts` 가 소스를 훑어 막는다. 2026-09-19 배포에서 아래에 둔 훅 때문에
  작가 홈페이지 전체가 React #310 으로 죽었는데 jsdom 은 로딩 분기를 안 지나 못 잡았다. **배포 후 스모크는 데이터가 늦게 오는 화면을 포함할 것.**
- **E2E**: `e2e/` Playwright 60개 파일(부하·신뢰성 4종 포함 — `38-newfeature-reliability`·`39-load-community-story`·`40-load-chat`·`41-load-artlook`). 🚨 **DB 를 확인하고 돌릴 것** — `global-setup` 이 `prisma migrate reset --force` 로
  대상 DB 를 통째로 지운다. `backend/.env` 가 실서버 복제본(`artlink_prod`)을 가리키면 **실제 가입자 데이터가 사라진다**.
  `DATABASE_URL=...localhost:5432/artlink` 를 명시해 로컬 데모 DB 로 돌릴 것(백엔드도 같은 DB 로 띄운다). 자세한 건 `e2e/README.md`
- **Backend**: `artlink_test` DB 사용, `fileParallelism: false` 순차 실행, `setup.ts`에서 migrate deploy
- **Frontend**: jsdom 환경, 순수함수(utils) + zustand store 테스트
- **Test helper** (`backend/src/__tests__/helpers.ts`): `cleanDb` (TRUNCATE CASCADE), `seedUsers` (id 1-4), `seedGallery`, `seedShow`
- **Backend index.ts**: `NODE_ENV=test` 시 listen/rateLimit/morgan 비활성화
- **모든 코드 수정 완료 후** `cd backend && npm test` + `cd frontend && npm test` 실행 필수. 기존 코드 수정 시 변경된 로직에 대응하는 테스트가 없으면 추가 작성 필수.

## Critical Constraints

1. **Prisma v5만 사용** — v7은 `datasource url` 제거 등 breaking change, 절대 업그레이드 금지
2. **Tailwind CSS v4** — `@import "tailwindcss"` 문법 사용 (구 `@tailwind` 디렉티브 아님), `@tailwindcss/vite` 플러그인
3. **Express v5** — SPA wildcard `/{*path}` 문법 필수 (`*` 단독 사용 불가)
4. **seed.ts upsert 규칙**: 스키마에 새 필드 추가 시 `update` 블록에도 반드시 해당 필드 포함 (Render DB는 유지되므로 기존 레코드는 update 경로를 탐. 로컬 migrate reset에서는 드러나지 않음)
5. **architecture.md 업데이트** — 코드 변경 시 반드시 갱신
6. **승인 거절 시 rejectReason 필수** — 없으면 400 에러
7. **Admin은 찜 버튼 미표시** — 판정은 `lib/utils.ts` 의 **`canFavorite(user)` 하나**(= 로그인 && Admin 아님). GalleriesPage, GalleryDetailPage, ExhibitionsPage, ExhibitionDetailPage, ShowsPage, ShowDetailPage 여섯 곳이 다 이걸 쓴다.
   ⚠️ `role === 'ARTIST' &&` 식 화이트리스트로 하트를 가르지 말 것 — 2026-09-16 에 '일반' 역할을 넣을 때 갤러리 상세 한 곳만 늘려서, 같은 갤러리가 **목록엔 하트가 없고 상세엔 있는** 화면이 됐다(2026-09-19 수정). 서버 `POST /favorites/toggle` 은 역할 제한이 없다. `__tests__/favoriteButtons.test.ts` 가 소스를 훑어 막는다.
   ⚠️ 서버 토글은 `deleteMany` + `createMany({skipDuplicates})` 다(규칙 46). 예전 `findUnique → create` 는 더블탭에서 400 을 냈다(동시 4회 → 성공 1).
8. **gradient overlay에 `pointer-events-none` 필수** — `absolute inset-0` 오버레이가 아래 요소 클릭 차단
9. **Framer Motion drag+animate 동시 사용 금지** — `drag="x"` + `animate={controls}` 이중 x 제어 충돌. AnimatePresence+variants 방식 사용
10. **찜 연동은 invalidate만으로 부족** — cross-cache `setQueriesData`로 즉시 수정해야 stale 깜빡임 방지
11. **ImageLightbox**: `initialIndex` prop 사용 (NOT `currentIndex`), 부모에서 `AnimatePresence`로 감싸야 exit 애니메이션 동작
12. **ImageUpload**: `placeholder` prop 사용 (NOT `label`)
13. **Show artists 필드** — DB에 JSON string 저장 (`JSON.stringify`), API에서 `JSON.parse`로 배열 반환. null 허용
14. **날짜 경계는 KST 기준** — `<input type="date">`→`new Date("YYYY-MM-DD")`는 UTC 자정(=KST 09:00)로 저장됨. 마감/만료/전시상태 판정은 반드시 KST 달력 날짜 단위로: 백엔드 `lib/kstDate.ts`(`startOfTodayKstAsUtc`/`endOfTodayKstAsUtc`/`isDeadlinePassedKst`), 프론트 `utils.ts`(`getDday`/`getShowStatus`). 순수 `new Date()` 비교 금지(마감일 당일 09시 소멸 버그)
15. **작가 제출자료 완료 판정** — cv/note는 빈 객체도 저장되므로 `!!`로 판정 금지. `lib/submission.ts`의 `hasSubmissionContent`(내용 존재 검사)로 통일. 프론트도 동일 predicate 사용
16. **R2 이미지를 `fetch`로 받을 땐 `cache: 'reload'` 필수** (`lib/imageFetch.ts`) — 화면이 같은 이미지를 평범한 `<img src>`(crossorigin 없음)로 먼저 그리면 브라우저 캐시에 **CORS 정보 없는 항목**이 남고, 이후 CORS 모드 `fetch`가 그 항목을 재사용하며 차단된다(서버 헤더는 정상). 그러면 R2 직접 경로가 죽고 **에러 없이 조용히** 백엔드 프록시로 되돌아가 느려진다. `force-cache` 제거만으로는 해결되지 않음(실측). 썸네일이 떠 있는 상태로 다운로드해야 재현된다
17. **`R2_PUBLIC_URL`은 쉼표 구분 목록** — **첫 번째**가 신규 업로드용 정식 주소, **전체**가 프록시 허용·파일 삭제로 인정할 주소(`backend/src/lib/r2Urls.ts`). 2026-08-04 개발용 `pub-*.r2.dev` → `img.artlink.cc` 전환 때문. **DB에 옛 주소가 남아 있는 한 목록에서 빼지 말 것** — 빼면 ①프록시가 옛 주소를 400으로 막아 폴백이 죽고 ②`deleteUploadedFile`이 옛 주소를 못 알아봐 **에러 없이 조용히** 고아 파일을 남긴다. 코드에서 `process.env.R2_PUBLIC_URL`을 직접 접두사 비교하지 말고 `r2CanonicalBase()`/`matchR2Base()`를 쓸 것
18. **작품 이미지는 자르지도 늘리지도 말 것** — 회화에서 비율은 작품 그 자체다. 포맷 엔진의 `img()` 헬퍼가 `object-fit:contain`을 강제하고, 크기는 `max-width`/`max-height`로만 준다. 화면 쪽도 마찬가지(`aspect-square + object-cover` 금지). 회귀 방지 테스트가 `portfolioFormats.test.ts`에 있다
20. **경력(`Career`)의 `education`/`award`는 선택 항목** — 기존에 저장된 JSON엔 없다. 직접 `career[key].length`로 접근 금지, 반드시 `lib/artwork.ts`의 `normalizeCareer()`를 통과시킬 것 (안 그러면 옛 데이터에서 런타임 에러)
21. **목록 썸네일은 `Thumb` 컴포넌트로** (`components/shared/Thumb.tsx`) — 목록이 원본을 받아 한 페이지에 96MB를 쓰던 문제. 업로드 시 `t240/`에 240px를 함께 생성(`backend/src/lib/thumb.ts`), 없으면 원본 폴백. **확대·라이트박스·PDF는 원본 유지**(키우면 뭉개짐). 썸네일 키를 `String.replace`로 만들지 말 것 — 디렉터리가 중복돼 **R2에서만 조용히** 깨진다
22. **공모 운영 권한은 `lib/exhibitionAccess.ts`로만 판정** — 아트링크(Admin) 주최 공모(`hostType='ADMIN'`)는 admin이 지정한 여러 갤러리(`ExhibitionManager`)가 오너처럼 운영한다. **위임은 `hostType==='ADMIN'`일 때만 인정**할 것 — 갤러리 주최 공모에 위임 행이 섞여도 권한을 주면 **남의 공모 지원자 개인정보가 통째로** 열린다. 새 엔드포인트에서 `gallery.ownerId !== req.user.id` 를 직접 쓰지 말고 `assertCanManageExhibition`(Admin 포함)/`operableExhibitionWhere` 를 쓸 것. **지원자 관리·초대·홍보사진 라우트에 `authorize('GALLERY')` 만 걸면 Admin이 막힌다** — 실제로 관리자가 수락/거절을 못 했다.
    ⚠️⚠️ **`galleryId` 는 2026-09-10 부터 nullable 이다** (그 전 문구 "nullable 로 바꾸지 말 것" 은 폐기).
    아트링크가 **갤러리를 아예 안 끼고** 여는 공모를 허용한다 — `POST /exhibitions/hosted` 에 `galleryIds: []`,
    `PATCH /:id/managers` 에 빈 배열이면 주관도 함께 null 이 된다. **갤러리 주최(`hostType='GALLERY'`) 공모는 여전히 항상 값이 있다.**
    - ⚠️ 읽는 쪽은 전부 **`gallery?.`** 로 볼 것. 타입이 다 잡아 주지 않는다 — `exhibition.ts` 는 `as any` 가 많아
      `(exhibition.gallery as any).owner` 같은 코드가 **컴파일은 통과하고 런타임에 500** 을 낸다(공모 상세가 통째로 안 열린다).
      그 라우트에서는 `exhibitionOwner()` 헬퍼 한 곳으로 모아 뒀다.
    - ⚠️ 프론트에서 **로컬 타입으로 non-null 을 덮어쓰지 말 것** — `ExhibitionDetailPage` 가 `gallery` 를 다시 선언해
      두는 바람에, 전역 타입을 nullable 로 바꿔도 **그 화면만 검사를 빠져나갔다**.
    - ⚠️⚠️ **알림은 `operatorUserIds` 가 아니라 `exhibitionNotifyTargets` 로 보낼 것.** 갤러리를 안 낀 공모는
      운영자 목록이 비어서, 그대로 두면 새 지원자가 들어와도 **아무에게도 알림이 안 간다**. 그럴 때만 Admin 전원에게 보낸다.
      단톡방(`ensureExhibitionChat`)도 같은 함수를 쓴다 — 안 그러면 **작가들만 있는 방**이 되어 주최자가 공지도 못 한다.
      ⚠️ 2026-09-19 전수 감사에서 **세 곳이 빠져 있었다** — 정산 이의(`operation.ts respond`, 이의가 와도 몰라 정산이 영구 정지),
      정산 재촉·D+20 자동종료 스윕(`lib/settlementReminder.ts`), 초대 수락(`exhibition.ts`, `ex.gallery?.ownerId` 한 명만 — 1:1 초대는 2026-11-19 에 없앴다, 규칙 87).
      `operatorUserIds` 를 알림 대상으로 쓰는 코드가 남아 있으면 그게 다음 사고다 — `grep operatorUserIds` 로 훑을 것.
      회귀는 `admin-hosted-exhibition.test.ts`(갤러리 없는 공모의 지원·초대 코드 참여 알림이 Admin 에게).
    - ⚠️ 갤러리 단위 지원 통계(`galleryApplicationStats`)는 `galleryId` 가 null 이면 **빈 Map**. 전체 공모를 합산해
      메우려 하지 말 것 — 갤러리 단위가 아닌 숫자가 같은 라벨로 나간다
23. **공개 상세 라우트는 `status !== 'APPROVED'` 를 먼저 막을 것** — 목록만 거르고 상세를 열어두면 목록에 없는 심사중·반려 항목이 **주소로 id 만 치면 비로그인에게 다 보인다**(2026-08-15 수정). 당사자·Admin 만 열고 **404**로 응답(403은 존재를 알려준다). 탈퇴(WITHDRAWN)는 Admin 전용 유지. 새 공개 상세를 만들면 `private-detail.test.ts` 에 케이스를 추가할 것
24. **공개 목록에 마감분을 노출할 땐 `status: 'APPROVED'` 를 절대 빼지 말 것** — `GET /exhibitions?scope=closed`(마감된 공고 탭)는 수동마감·전시종료·마감일경과를 모으는데, 승인 필터가 빠지면 심사중·반려·탈퇴 공모가 **공개된다**(23번과 같은 사고). 검색어가 있으면 `where.OR` 가 `AND` 로 감싸지므로 scope 조건이 유지되는지 함께 확인할 것.
    **상세의 지원 차단을 마감일로만 판정하지 말 것** — `recruitmentClosed`/`ended` 를 빼면 마감일이 남은 채 마감된 공고에 [지원하기]가 뜬다(`?apply=1` 자동 오픈 경로 포함). 서버는 4중으로 막고 있으니 데이터는 안전하지만, 눌러보고 400 을 받는 화면이 된다
25. **`frontend/index.html`의 SEO 마커 삭제 금지** — `<!--SEO_META_START-->`~`<!--SEO_META_END-->` 사이를 서버(`lib/seoMeta.ts`)가 상세 페이지 요청 시 교체한다. 마커가 사라지면 **에러 없이 조용히** 기본 meta로 되돌아감(카톡 공유 미리보기·검색 노출 전부 무력화). meta 값을 코드로 만들 때는 반드시 `buildMetaTags()`를 통과시킬 것 — 직접 문자열 연결 시 XSS. 킬스위치 `SEO_META=off`. 같은 요청에서 **빈 `<div id="root"></div>` 에 본문도 넣는다**(규칙 99, 끄개 `SEO_BODY=off`) — 그 모양도 바꾸지 말 것. ⚠️ robots.txt 에 `/api` 를 넣지 말 것 — 구글이 상세를 '찾을 수 없습니다'로 그려 검색에서 뺀다(넉 달 동안 그랬다, 규칙 97)
30. **작가가 넣는 글에는 `break-keep` 만으로 부족하다** — `word-break: keep-all` 은 낱말 안에서 안 끊는데,
    **공백 없이 이어 쓴 한글 한 덩어리는 통째로 한 낱말**이라 아무 데서도 안 끊긴다.
    실측(2026-08-28, 실서버 작가노트 432자 무공백): 글상자가 4848px 넘치고 **페이지 전체가 가로로 4224px 밀렸다**.
    글이 들어가는 자리마다 `[overflow-wrap:anywhere]` 를 함께 줄 것(`components/shared/HomepageView.tsx`).
    `break-words`(break-word)로는 **min-content 가 안 줄어** 부모를 계속 밀어낸다 — `anywhere` 여야 한다.
    ⚠️ **포트폴리오 PDF 엔진(`lib/portfolioFormats.ts`)도 똑같다** (2026-08-28 전수조사) — keep-all 만 있고
    overflow-wrap 이 없어 무공백 장문이 가로로 뻗어 페이지(overflow:hidden)에서 **조용히 잘렸다**. 작가노트·약력·
    태그라인·시리즈명/소개·작품제목·경력·연락처 **모든 `esc()` 텍스트 자리**에 `overflow-wrap:anywhere` 를 붙였다.
    높이 계산(지금은 `portfolioMetrics.countLines`, 규칙 93)은 줄바꿈을 전제하므로, CSS 를 맞추면 추정과 렌더가 일치한다.
    회귀는 `portfolioFormats.test.ts` 가 **전 포맷에서 keep-all 은 반드시 anywhere 와 짝** 인지 검사해 잡는다.
28. **`?tab=` 이 없어질 때도 탭을 되돌릴 것** — MyPage 의 searchParams effect 가 `if (t && …)` 라
    값이 없으면 아무것도 안 했다. 프로필은 기본 탭이라 주소에 쿼리를 안 붙이므로(`myPageHref`),
    사이드바에서 [프로필]을 누르면 **주소만 바뀌고 화면은 이전 탭에 머물렀다**(2026-08-28 신고).
    `const t = rawTab ?? 'profile'` 로 항상 판정할 것.
29. **한 작품의 상태(좋아요·관심작품)를 두 곳에 나눠 들지 말 것** — `ArtworkDetailModal` 이
    스크랩만 별도 state 로 뒀더니, 좋아요가 `image` 를 갈아끼울 때 부모→`initial` 동기화 effect 가
    **옛 `isScrapped(false)`** 로 되돌려 저장해 둔 관심 작품의 불이 꺼졌다(2026-08-28 신고).
    진실은 `image` 하나여야 한다.

27. **`truncate` 는 min-content 를 줄이지 않는다** — `overflow:hidden` 은 flex 자동 최소치의 '바닥'만 없앨 뿐이다. min-content 로 트랙 폭이 정해지는 grid 안에서는 nowrap 텍스트가 폭을 그대로 밀어내므로, **grid 아이템마다 `min-w-0` 을 빠짐없이** 붙일 것. 하나만 빼먹어도 375px 에서 페이지 전체가 가로로 밀린다(실측 447px). 상태 배지처럼 짧은 칩은 `shrink-0 whitespace-nowrap` 이 없으면 '대 기 중' 으로 세로로 쪼개진다
    ⚠️ **바깥 상자가 `overflow-hidden` 이면 밀려난 게 안 보이고 잘린다** (2026-11-11 ArtTalk) — 대화 격자가 `md:grid-cols-[300px_1fr]` 라 휴대폰에선 칸이 `auto` 였고,
    입력칸·버튼의 최소 폭만큼 대화 칸이 상자보다 64px 넓어져 [보내기]가 잘리고 '첫 메시지를 보내보세요'가 오른쪽으로 치우쳤다(가로 스크롤은 안 생겨 눈치채기 어렵다).
    격자는 `grid-cols-1` · `minmax(0,1fr)` + 칸마다 `min-w-0`. 화면 전수 점검 하니스: `scratchpad/layout-audit/walk.mjs`(상자에 잘린 내용·화면 밖 버튼·가로 밀림을
    크롬 6폭 + 사파리 엔진으로 잰다 — 공개 화면은 실서버 복제본, 로그인 화면은 데모 DB. 고치기 전 ArtTalk 를 실제로 잡는 것 확인)

32. **화면에서만 뗀 API 는 소스로 감시할 것** (`frontend/src/__tests__/retiredApis.test.ts`) —
    대화가 옛 쪽지(`Message`)에서 ArtTalk(`Chat`)으로 바뀐 뒤에도 **갤러리 상세·공모 상세의 [쪽지 보내기]가
    옛 `POST /messages` 를 계속 부르고 있었다.** 서버는 200 을 주고 화면은 "쪽지가 전송되었습니다"를 띄우는데
    ArtTalk 은 `Chat` 만 읽으므로 **그 글을 아무도 볼 수 없었다** — 에러가 없어 아무도 몰랐다(2026-08-28 수정).
    주소가 문자열이라 타입도 테스트도 못 잡는다. 그래서 소스를 훑는 가드 테스트를 둔다.
    같은 파일이 **갠톡 진입점 목록**도 고정한다 — 방을 여는 곳이 늘면 "아무나 말 걸 수 없다"는 설계가 조용히 무너진다.
    ⚠️⚠️ **그 가드는 프론트만 본다 — 서버가 내부에서 옛 `Message` 에 쓰는 경로는 못 잡는다** (2026-09-19 발견·수정).
    운영페이지의 [자료 제출 안내 DM]·[정산 확인 재안내] 두 라우트(`routes/operation.ts`)가 `prisma.message.create` 로 남아 있어
    갤러리는 "N명에게 보냈습니다"를 보는데 **작가는 그 글을 볼 방법이 없었다**(정산 금액 설명까지 유실). 알림 링크도 ArtTalk 이
    해석 못 하는 `/messages?partner=` 였다. 지금은 `lib/chat.ts` 의 **`sendDirectNotice`** 로 작가별 **갠톡**에 넣고 링크는 `/messages?chat=<id>`
    (단톡이면 "누가 안 냈는지"가 전원에 노출된다). 서버에서 사용자에게 글을 보내는 새 경로를 만들면 반드시 `Chat`/`ChatMessage` 로.
    회귀는 `operation.test.ts` 가 `ChatMessage` 에 실제로 들어갔는지 본다.
34. **테스트 픽스처의 공모 등록은 `exhibitionDates()`/`createExhibition()` 으로만** (`e2e/lib/helpers.ts`) —
    2026-08-19 에 `submissionDeadline` 이 필수가 됐는데(지원마감 < 자료제출 < 전시시작 순서까지 검사) 픽스처들이 그걸 안 보내
    **공모 생성이 전부 400** 이 났고, 그 뒤의 지원·수락·운영·정산이 줄줄이 실패했다(2026-08-28: 30여 개).
    필수 필드가 또 늘면 이 헬퍼 한 곳만 고치면 된다.
35. **마이페이지 탭을 라벨로 클릭하지 말 것** — 같은 라벨이 이제 **세 곳**에 있다(Navbar [메뉴]·본문 가로 탭바·우측 사이드바).
    `getByText('내 갤러리').first()` 는 보이는지 따지지 않아 모바일에서 `hidden lg:block` 인 사이드바를 집어 타임아웃 난다.
    `openMyPageTab(page, label, role)` 을 쓸 것. **역할마다 라벨의 뜻이 다르다** — '내 전시'는 작가에게 `applications`,
    갤러리에게 `my-shows` 다.

46. **토글은 '확인하고 만들지' 말 것 — 연타에 에러가 난다** (2026-09-04, 하니스 `e2e/tests/39-load-community-story.spec.ts`)
    좋아요·이웃 추가가 `findUnique` 로 있나 본 뒤 `create`/`delete` 했는데, 그 확인이 **트랜잭션 밖**이라
    동시에 두 번 누르면 둘 다 "없음"을 보고 들어가 unique 위반으로 떨어졌다.
    실측 동시 10회에 **200 1건 + 400 9건**(`{"error":"데이터 처리 중 오류가 발생했습니다."}`).
    - 하트는 **모바일에서 더블탭이 흔하다** — 재현이 어려운 게 아니라 자주 났다.
      커뮤니티는 낙관적 갱신이 조용히 롤백돼 "눌렀는데 안 눌림"이 되고,
      **ArtStory 는 에러 토스트까지** 떴다("잠시 후 다시 시도해주세요").
    - 고치는 방법은 둘을 **함께** 지키는 것이다:
      ① `deleteMany` / `createMany({skipDuplicates:true})` — 없는 걸 지우거나 있는 걸 만들어도 **안 던진다**
      ② 카운터를 `1` 이 아니라 **실제로 바뀐 행 수(`.count`)만큼** 움직인다
         → 아무것도 안 바뀐 요청은 카운터도 안 건드리므로 드리프트가 **원천 차단**된다
    - ⚠️ `explore.ts` 작품 좋아요에는 **이 해법이 먼저 들어가 있었다**(P2002/P2025 를 잡고 `count()` 로 다시 셈).
      커뮤니티·스토리가 나중에 만들어지며 그 패턴을 안 가져온 것이다 — **새 토글을 만들 땐 먼저 여기를 볼 것.**
      다만 거긴 매번 세도 되지만, 커뮤니티·스토리는 **인기순 정렬 근거**로 `likeCount` 컬럼을 들고 있어 셀 수 없다.
    - ⚠️ 이웃 추가(`follow.ts`)는 알림이 두 번 갈 수 있었다 — `Notification.refKey` 는 **유니크가 아니라**
      (`@@index([userId, refKey])` 뿐) DB 가 안 막아 준다. `createMany` 의 `count > 0` 을 "이번에 새로 맺어졌는가"로 쓴다.
    - ⚠️⚠️ **회귀 임계를 '5xx 만 아니면 통과' 로 두지 말 것.** 실제로 나던 건 **400** 이었다 —
      500 만 보면 사용자가 겪던 증상을 통째로 놓친다. 지금은 `!== 200` 이면 실패다.

47. **빨강은 `--color-accent`(#c4302b) 하나다 — 클래스는 `text-accent`** (2026-09-16, 사용자 결정)
    전수 조사에서 빨강이 셋이었다: 로고·화면 이름 `#dc3545` 37곳 / 토큰·D-day·판매완료 `#c4302b` 57곳 /
    오류·삭제·알림 배지 Tailwind `red-500/600` 86곳. 나란히 놓이면 다른 색으로 보인다(로고 옆 D-day).
    **로고까지 `#c4302b` 로** 통일했고, 오류·삭제 버튼도 같은 색이다(빨강이 둘이면 통일이 아니다).
    - 값은 `frontend/src/index.css` 의 `@theme --color-accent` **한 곳**. 화면은 `text-accent`·`bg-accent/10`·
      `border-accent/40`·`fill-accent` 같은 **토큰 클래스**로만 쓴다. `text-[#c4302b]`·`text-red-500` 을 쓰면
      `frontend/src/__tests__/singleAccent.test.ts` 가 소스를 훑어 잡는다(`noRatingUi` 와 같은 방식).
    - ⚠️ PDF 엔진(`lib/portfolio*.ts`)은 예외 — 작가가 고르는 인쇄 팔레트라 16진수를 직접 든다
      (html2canvas 는 CSS 변수를 못 읽는다). 기본 강조색도 `#c4302b` 라 화면과 같다.
    - 문서에 남은 `#dc3545` 언급은 전부 `#c4302b` 로 바꿨다. **되돌리지 말 것.**

69. **⚠️⚠️ [PDF 내려받기] 의 글자 기준선 — `index.css` 의 1px GIF 규칙을 지우지 말 것** (2026-10-15, 김현수 작가 신고 "포트폴리오에서 작품 이름이 위아래가 잘린다")
    html2canvas 는 글자를 그리기 전에 1px GIF(`SMALL_IMAGE`)를 글자 옆에 줄글처럼 놓고 그 위치로 기준선을 잰다(FontMetrics, **원래 문서**에서 잰다).
    Tailwind 기본값(preflight)의 `img{display:block}` 을 그 GIF 도 받아 다음 줄로 내려가면서 기준선을 '한 줄 높이 + 2px' 로 잘못 쟀다 →
    **[PDF 내려받기]·단체전 도록·운영 PDF 의 모든 글자가 아래로 밀렸다**(17px 제목 +9px · 11px 목록 +8px). 높이가 딱 맞는 칸 — 맨 뒤 '작품 목록'(작품 6점 이상이면 기본)·
    캡션이 제목 한 줄일 때(line-clamp) — 에서는 **아래쪽이 잘렸다**. 10-03 에 [PDF 저장] 기본이 이 경로가 된 뒤의 저장 3건(김현수 2 · 신승혜 1 — 신승혜 홈페이지 PDF 의 작품 목록도) 모두 해당.
    화면 미리보기·인쇄 경로(글자가 살아 있는 PDF)·PPT 는 크롬이 그려 멀쩡해서 아무도 못 봤다.
    - 고침: `index.css` 최상위(@layer 밖)에 `img[src="data:image/gif;base64,R0lGOD…"]{display:inline}` — 그 GIF 만 되돌린다(다른 img 는 그대로).
    - ⚠️ **html2canvas 를 올리면** GIF 주소가 바뀔 수 있다 — `__tests__/html2canvasBaseline.test.ts` 가 dist 의 `SMALL_IMAGE` 와 CSS 를 대조해 먼저 깨진다.
    - ⚠️⚠️ **PDF 하니스는 앱 CSS 를 넣고 돌릴 것.** `scratchpad/pf/harness.html` 은 앱 CSS 없이 돌아 몇 달 동안 이 밀림을 못 봤다(실제 저장은 앱 문서 안에서 그린다).
      `scratchpad/pf/textshift.mjs`(빌드한 앱 CSS 를 실어 크롬과 html2canvas 의 제목 윗선 비교 — 고친 뒤 313곳 최대 1.6px · `NOFIX=1` 이면 170곳 실패 최대 10.7px) ·
      e2e `72` D(**실제 앱 화면**에서 html2canvas 로 그린 제목 높이 — 고치기 전 29.7px vs 크롬 20.6px).
    - ⚠️⚠️ **내려받기 결과를 고치면 `scratchpad/pf/download-check.mjs` + `.py` 를 돌릴 것** — 앱에서 [PDF 저장] → [PDF 내려받기] 를 **실제로 눌러** 받은 파일과,
      같은 화면 미리보기 쪽을 크롬이 같은 배율로 그린 그림을 쪽마다 맞댄다(쪽 어긋남 · 글자 줄 밀림 · 다른 칸). 2026-10-15: 4개 설정 62쪽 전부 통과
      (평균 차이 0.4~1.6/255 · 줄 밀림 ≤3 기기 px — html2canvas 와 크롬의 반올림 차이). `NOFIX=1` 로 이 결함을 되살리면 전 쪽이 실패한다(밀림 18px).
      **왜 그동안 못 잡았나**: 엔진 하니스는 앱 밖에서 돌았고, vitest(jsdom)는 그리지 않고, E2E 는 미리보기(크롬이 그린 것)만 봤다 — '사용자가 받는 파일'을 연 검사가 하나도 없었다.
    - 이미 만든 PDF 는 저절로 고쳐지지 않는다 — 다시 저장해야 한다.

## Deployment (Render.com)

- **URL**: https://artlink-stmq.onrender.com
- **브랜치**: `deploy/render` (main에서 작업 → merge → push)
- **빌드 순서**: frontend build → backend build → prisma migrate deploy → seed → npm start
- ⚠️ **Node 버전 고정 필수** — `backend/package.json`의 `engines.node`는 **`24.x`(LTS)**. 예전엔 `">=20"`이라 Render가 매번 **최신 Node**를 골랐고, 2026-08-03 새로 나온 **26.6.0 설치 실패**로 배포가 죽었다(`Unable to install Node.js version 26.6.0`). 범위 지정 금지 — 새 Node가 나올 때마다 무작위로 배포가 깨진다. `.nvmrc`(24)도 함께 둔다.
- ⚠️ **배포 전 검증은 `npm run build`로** — `tsc --noEmit`은 테스트 파일을 검사하지 않아 통과하지만, 실제 빌드는 `tsc -b && vite build`라 테스트까지 검사한다. 실제로 테스트의 타입 오류로 배포가 실패한 적 있다(2026-08-03).
- **모놀리스 배포**: Backend Express가 Frontend `dist/`도 서빙
- **안드로이드 앱(규칙 79)** 환경 변수 — `KAKAO_APP_ID`(카카오 콘솔의 앱 ID 숫자 — 앱 카카오 로그인 토큰 확인, 없으면 그 길만 503) · `FIREBASE_SERVICE_ACCOUNT`(Firebase 서비스 계정 JSON 또는 base64 · **저장소·문서에 적지 말 것**, 없으면 푸시 꺼짐) ·
  `PUSH=off`(코드 배포 없이 푸시 끄기) · `ANDROID_CERT_SHA256`(App Links 지문, 쉼표 구분 — Play 앱 서명 키) · `APPLE_TEAM_ID`(iOS 유니버설 링크·비밀번호 자동 채우기 — 애플 개발자 팀 ID 10자, 규칙 100). 앱 자체는 스토어로 나가고 웹 배포와 따로다
- **카카오 중계(규칙 86)** 환경 변수 — `KAKAO_AUTH_URL`·`KAKAO_API_URL`(비우면 카카오로 바로) · `KAKAO_RELAY_SECRET`(Worker `RELAY_SECRET` 과 같은 값 · **저장소·문서에 적지 말 것**). 설치는 `infra/cloudflare/README.md`
- **네이버 자동 알림(규칙 101)** — 환경 변수를 넣을 것은 없다. Render 가 넣는 `RENDER` 로 실서버인지 가린다 · 끄개 `INDEXNOW=off`
- **이미지 업로드**: Cloudinary 환경변수 유무로 자동 전환 (있으면 Cloudinary, 없으면 디스크)
- **정적 파일 캐시**(`backend/src/lib/staticCache.ts`, 2026-10-04): 해시 번들 `assets/` 만 1년 immutable · 앱 셸(index.html·sw.js…) no-store · **그 밖의 고정 이름 파일은 no-cache**(ETag 304).
  ⚠️ 예전엔 assets 가 아닌 것까지 1년 immutable 이라 ArtLook scene.js 가 Cloudflare 에 옛 판으로 30일 굳어 있었고, 푸터 회사 정보도 고쳐도 안 바뀌었다(규칙 65).
- **PWA 캐시**: workbox `skipWaiting` + `clientsClaim`, `controllerchange` → 자동 reload. 미리받기에서 `artlook/**` 는 뺀다(규칙 65)
  ⚠️⚠️ **등록 주소는 고정 `/sw.js`**(`main.tsx`, `updateViaCache:'none'`, 2026-10-12) — 빌드마다 다른 주소(`/sw.js?v=빌드ID`)였을 땐 배포 뒤 처음 들어온 사람에게
  새로고침이 **두 번** 일어났다(옛 판이 옛 주소로 새 워커를 받아 한 번, 새 판이 새 주소로 같은 워커를 또 설치해 한 번). 두 번째가 막 뜬 '홈페이지 완성' 팝업을 지웠다(규칙 51).
  주소를 고정해도 안전한 건 `sw.js` 가 no-store 로 나가고 Cloudflare 도 BYPASS 이기 때문이다(2026-07 엣지 캐시 사고의 해법은 이제 서버 쪽이다) — `staticCache.ts` 의 `NO_STORE_FILES` 를 지우지 말 것.
  ⚠️⚠️ **`/` 도 네트워크에서 받는다**(`sw.js` 의 `precacheAndRoute(…, { directoryIndex: null, cleanURLs: false })`, 2026-10-12) — 기본값이면 precache 가 `/` 를
  `index.html` 로 먼저 잡아 '페이지 이동은 네트워크' 가 **첫 주소에서만** 안 통했다. 배포 뒤 다시 온 사람이 옛 화면을 보다가 새 워커가 파일 95개를 하나씩 다 받은 뒤
  (실서버 약 18초) 새로고침됐다. 지금은 배포 뒤에도 **첫 화면부터 새 판**이고, 새 워커가 넘겨받을 때 이 페이지가 이미 최신이면 새로고침하지 않는다
  (`reloadIfStale` — 서버의 지금 `index.html` 이 가리키는 `/assets/index-*.js` 와 비교, 모르면 새로고침). 오래 열어 둔 옛 화면만 새로고침된다.
  확인은 `scratchpad/homepage-edit/returning-artist.js`(`START_PATH=/`·`/exhibitions`, `LONG_OPEN=1`)와 실서버 `scratchpad/guest-activity/prod-sw-check.mjs`.
  ⚠️ 새로고침은 **새 버전으로 바뀔 때만**이다(`lib/swUpdate.ts`) — `clientsClaim` 은 처음 설치 때도 `controllerchange` 를 내서, 구분하지 않던 때
  **첫 방문자의 페이지가 들어온 지 7초쯤에 저절로 다시 불러와졌다**(2026-10-04 실서버 실측, 비회원 통계에 첫 화면이 '×2'로 남아 드러났다).
  E2E 는 개발 서버라 서비스워커가 없어 못 잡는다 — 바꾸면 프로덕션 빌드(`vite preview`)에서 새 브라우저로 load 횟수를 셀 것
- **요금제(Starter)**: 2026-07 무료→Starter 전환. **스핀다운/콜드스타트 없음**, PostgreSQL **90일 자동삭제 없음**(영구 유지). 백업 보존은 대시보드에서 확인 권장(별도 pg_dump→R2 오프사이트 백업 미구성)
- **재배포**: `git checkout deploy/render && git merge main && git push`
- 🔒 **배포 전 데이터 유출 점검 필수** — `bash scripts/predeploy-check.sh`
  - `.githooks/pre-push`가 **push 때 자동 실행**한다. 최초 1회만 `git config core.hooksPath .githooks`
  - 막는 것: DB 덤프(`*.dump/*.sql/*.csv` — 마이그레이션 제외) · `.env` 계열 · `backend/uploads` 원본 ·
    파일 내용의 실서버 접속정보(Render Postgres 호스트, 비밀번호가 박힌 DB URL) 및 GitHub 토큰 · 2MB 초과 신규 파일
  - **왜**: 실서버 DB를 로컬로 복제해 확인하는 일이 잦다. 그때 생기는 덤프·`.env` 백업이 커밋되면
    **실제 가입자 개인정보가 GitHub에 공개**된다. 한번 올라가면 커밋을 지워도 퍼진 것으로 봐야 하므로
    올라가기 전에 막는 게 유일한 방어다. 실제로 `.env.local-backup`이 추적 대상이라 커밋될 뻔했다(2026-08-11)
  - 우회는 `--no-verify`지만, 걸린 이유를 먼저 확인할 것

## 개발 원칙

- **아키텍처 문서 유지**: 신규 작성 및 변경 시 항상 `architecture.md`에 반영
- **사용자 가이드**: 기능 구현 시 코드 블록 위치를 명시한 개발자 가이드를 주석이나 문서로 남길 것 (큰 틀에서)
- **데이터 무결성**: 등록/수정/삭제 시 서버 상태와 DB 동기화 보장 및 예외 처리 철저
- **검증**: 단일 기능 검증 + 복합 시나리오 ([등록→승인→검색→지원]) 전체 흐름 테스트
- **상업화 고려**: 인증(OAuth), 환경 변수 교체가 용이한 추상화 구조 유지

## 미완료 항목 (우선순위 순)

1. **React-hook-form + Zod** — 설치됨(v7.71, v4.3)이나 미사용. 갤러리/공모 등록 폼에 적용 필요
2. **수정 요청 UI** — 백엔드 API 완성, 프론트엔드 MyPage Gallery 섹션에 "수정 요청" 버튼+폼 미구현
3. **ESLint + Prettier** — eslint.config.js 존재하나 팀 규칙 미설정
4. **MyPage 분리** — `MyPage.tsx` ~3000줄 단일 파일. 섹션별 컴포넌트 분리 고려
5. 나머지 페이지 `DESIGN.md` 기반 리디자인 (상세/마이페이지/혜택/고객센터)

> 2026-07 완료: 코드 스플리팅(React.lazy), 목록필터 URL 동기화, 알림 TTL 정리(읽은 90일+), 업로드 orphan 파일 정리(`lib/storage.ts`)

## 참고 문서

- `HANDOFF.md` — **인계/현재상태 우선**. 0장(계정 인계)에 최근 변경 이력·운영 정보·다음 작업 정리. 이하 장은 API 전체·인증 플로우·버그 이력 등 상세 레퍼런스
- `architecture.md` — 상세 아키텍처 (데이터 모델, API 상세, 컴포넌트 가이드, 로깅/안정성)
- `REQUIREMENTS_CHECKLIST.md` — 요구사항 체크리스트
- `docs/artlook-asset-provenance.md` — **ArtLook 벽·액자 자산 출처**. 전부 자체 제작(GPT 생성)이다.
  ⚠️ 예전엔 `frontend/public/artlook/*/ATTRIBUTION.txt` 였는데 그 자리는 `artlink.cc/...` 로
  **공개 서빙된다** — 내부 메모라 2026-09-02 에 옮겼다. 자산을 추가하면 여기에 적을 것.
  ⚠️ **출처를 추측으로 적지 말 것** — zip 파일 이름만 보고 경쟁사 자산이라 적어 둔 옛 기록 때문에
  2026-09-02 감사가 멀쩡한 자산의 배포를 막을 뻔했다. 모르면 '미확인'으로 두고 만든 사람에게 물을 것.

---
