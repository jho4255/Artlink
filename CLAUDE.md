# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

ArtLink — 갤러리-아티스트 매칭 모바일웹 플랫폼 (PWA). 3가지 역할: Artist(포트폴리오/지원/리뷰), Gallery(갤러리/공모 등록), Admin(승인/운영). Frontend와 Backend가 분리된 모노레포 구조.

> 🔑 **새 세션/계정 인계 시**: `HANDOFF.md`의 **0장(계정 인계)** 을 먼저 읽으세요. 현재 상태·최근 변경 이력·다음 작업·운영(배포/계정) 정보가 정리돼 있습니다.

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

### Frontend (`frontend/src/`)
- **pages/**: 11개 라우트 페이지 (MyPage.tsx ~1400줄이 가장 큼)
- **components/**: layout(Navbar), home(HeroSlider, QuickActionCards), gallery(InstagramFeed), shared(ProtectedRoute, ImageUpload, ImageLightbox, ConfirmDialog)
- **stores/**: Zustand — `authStore` (JWT + localStorage persist)
- **lib/**: `axios.ts` (JWT 인터셉터, 15s 타임아웃), `queryClient.ts` (staleTime 5min, retry 3), `utils.ts`
- **types/**: 전역 TypeScript 타입

### Backend (`backend/src/`)
- **routes/**: 14개 모듈 — auth, gallery, exhibition, show, review, favorite, portfolio, approval, hero, benefit, galleryOfMonth, upload, notification, inquiry
- **middleware/**: `authenticate`(필수 JWT), `optionalAuth`(선택), `authorize(roles)`(역할 검증), `errorHandler`
- **lib/**: `prisma.ts` (싱글톤), `mailer.ts` (nodemailer), `logger.ts` (파일+콘솔 로깅)
- **prisma/**: `schema.prisma` (18개 모델, Single Source of Truth), `seed.ts` (4 users, 3 galleries, 2 exhibitions, 2 shows 등)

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

- **3000+ tests** (2026-11-30): Backend 1986 (supertest, `artlink_test` DB 순차), Frontend 2004 (jsdom) · E2E 556(포트폴리오 제작 리뷰 후속(규칙 93) — `64` 에 8개를 더해 26개 · `65` 13개 · `10`·`25`·`62`·`72` 40개 · `30`·`38`·`53`·`89` 에서 제작 화면에 닿는 11개 통과) · 그 전 E2E 548(갤러리 결과물(규칙 92) — `27` 에 작품 리스트(PDF·엑셀) 1개를 더하고 `24`·`27`·`28` 을 새 결과물(작가마다 한 파일 · 글자 PDF · 원본 파일 번호)에 맞췄다 — 그 셋 21개 통과) · 그 전 E2E 547(비회원 작가(규칙 91) `92` 3개를 더했다 — `92`·`19`·`28`·`60`·`86`·`87`·`88`·`89` 66개 통과) · 그 전 E2E 544(2026-11-21 **수락만 · 선정 마감일**(규칙 90)로 다시 바꾸며 바뀐 범위 12개 파일 89개를 돌렸다 — 실패 2개(거절 버튼이 없어짐 · 할 일 문구)를 스펙에서 고쳐 다시 돌려 통과. 그 전 같은 날 **수락·거절은 마감 뒤에만**(규칙 90)으로 바꾸며 수락하는 스펙 전부를 '지원 → 마감 → 결정'으로 고쳤다 — 그 29개 파일 169개 통과 · 1 건너뜀(`19` 는 실행 순서에 기대던 것을 자기 공모를 만들게 고쳤다 · `88` JRN-01 · `90` REL-08 은 새 순서로). 그 전 같은 날 모집 마감·지원서 고치기·취소 `91` 3개를 더했다) · 그 전 E2E 541(같은 날 관리자 화면 개편(규칙 89) — 혜택 생성 1개를 지우고 관리자 화면에 닿는 19개 파일 83개를 새 화면으로 맞춰 통과) · 그 전 E2E 542(같은 날 로그인 만료 시 입력 되살리기 `90` 3개 · 흐름 밖 고정 줄 셋의 자판 `89` 1개를 더했다 — `62`·`63`·`64`·`66`·`79`·`83`·`85`·`87`~`90` 통과. 그 전 E2E 538(2026-11-21 공모 흐름 신뢰성 점검 `87`·`88`·`89`·`90` 47개를 더했다 — 바뀐 범위의 스펙만 다시 돌렸다(결과 `scratchpad/flow-review-2026-11/RESULTS.md`). 그 전 E2E 491(2026-11-20 공모 흐름 개편(규칙 88) `86` 4개를 더했다 — 바뀐 화면에 닿는 스펙만 돌렸다: `03`·`17`·`21`·`22`·`23`·`24`·`26`·`27`·`28`·`33`·`35`·`55`·`60`·`63`·`66`·`71`·`83`·`86` 전부 통과(휴대폰 [내려받기] 메뉴가 하단 고정 줄에 깔리는 결함을 잡아 고쳤다 — 같은 메뉴가 화면 왼쪽 밖으로 잘리는 것은 앱 점검에서 잡았다). 그 전 E2E 487(2026-11-20 상단바 ArtTalk 말풍선 `30` 2개를 더했다 — `30`·`85` 31개 통과. 그 전 E2E 485(ArtTalk 개편(규칙 87) `85` 12개를 더했다 — 수정점 관련 스펙만 돌렸다: `85`·`29`·`04`·`30`·`40`·`12`·`55`·`82`·`17`·`66` 79개 중 78 통과(실패는 기준선 `12` FAQ 1개) · 그 전에 `26`·`33`·`34`·`35` 통과. 그 전 E2E 482(ArtLook 편집 화면 개편(규칙 85) `84` 7개를 더했다 — `84`·`69`·`75`·`41`·`30`·`74` 53개 통과(결함 둘을 잡아 고쳤다). 그 전 E2E 475(등록 화면 셋·전시 찾기/상세 개편(규칙 84) `83` 5개를 더했다 — 바뀐 화면에 닿는 34개 파일 175개 통과 · 1 건너뜀(07·14·15·23·24·25·51·60·67·70·77 을 새 화면으로). 그 전: 모집공고·갤러리 찾기 개편(규칙 83)은 새 스펙 없이 기존 스펙으로 본다 — 목록·상세·갤러리 화면에 닿는 25개 파일 136개 통과. `20` 은 휴대폰 돋보기에 맞췄고, `02` 는 갤러리 홈페이지의 찜이 버튼 묶음 [찜](aria-pressed · 휴대폰은 [⋯] 안, 규칙 82)으로 바뀐 걸 반영했다(규칙 82 때 돌린 묶음에 없어 놓쳤다). 그 전: 작가 탭 휴대폰 B안 `52` 2개를 더했다 — 이번 작업에서 바뀐 스펙 38개 파일 320개 중 317 통과 · 3 건너뜀 · 실패 0(탭 줄·버튼 묶음·작가 탭까지 반영). 그 전: 작가·갤러리 홈페이지 개편 `82` 5개를 더했다 — 홈페이지에 닿는 33개 파일 284개 중 273 통과, 실패 8개는 전부 고쳤다(`24`·`54`·`62` 는 새 화면에 맞춤 · `53` 핸들 주소 2개와 `82` C 는 실행 순서 의존을 없앴다 · `62` E 가 잡은 `<main>` 두 겹은 결함이라 코드를 고쳤다). 그 전: 휴대폰 홈 탭·[전체 보기] 무작위 `81` 8개를 더했다 — `81`·`80`·`37`·`50`·`00` 30개 통과, 그 전 판으로 `26`·`31`·`36`·`30`·`73`·`61` 포함 98개 통과. 그 전: ArtStory 2차 — 한 페이지 올리기·사진 위 글·가운데 메뉴 `30` 1개를 더했다: `80`·`37`·`50`·`69`·`30`·`31`·`00`·`73`·`61`·`36` 116개 통과. 그 전: ArtStory 홈 공개 `80` 6개 —
  `80`·`37`·`50`·`69` 와 홈·메뉴·팝업(`00`·`30`·`31`·`39`·`61`·`73`) 79개 통과. 그 전: 커뮤니티 2차 3개를 더했다 — `36`·`38`·`39`·`79` 41개 통과. 전체 실행 기준선: 실패는 `12`(FAQ 복원 전 스펙) 1개·`53`(핸들 주소 2개, 실행 순서 의존 — 2026-11-14 고쳤다, 전체 실행 재확인 전) 뿐 — 2026-11-13 445개 중 435 통과 · 4 건너뜀 · 그 밖의 실패 3개는 아래 두 ⚠️ 와 `59` 위치자로 고쳤다. ⚠️ **전체 실행 전에 백엔드를 새로 띄울 것** — 조회수 '30분 안 같은 사람' 기억이 서버 메모리에 남아, DB 를 초기화해 글 번호가 같아지면 `36` 조회수가 0 으로 실패한다. ⚠️ 읽은 알림은 안 읽은 알림 뒤로 가므로(벨은 10줄) 알림을 다시 누르는 스펙은 시작할 때 `read-all` 할 것(`78` B — 전체 실행에선 작가 계정에 안 읽은 알림이 99개 넘게 쌓인다). ⚠️ E2E 의 `DATABASE_URL` 에 Prisma 전용 옵션(`?connection_limit=…`)을 붙이지 말 것 — `38`·`56` 이 그 주소로 `psql` 을 불러 'invalid URI query parameter' 로 실패한다. 그 밖에 `62` F(프로필 탭 주소 칸)가 가끔 흔들린다: 프로필 탭이 `/auth/me` 응답으로 입력 칸을 다시 채워, 응답이 늦으면 먼저 친 글자를 덮는 옛 경쟁 — 다시 돌리면 통과)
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
19. **포트폴리오 포맷 페이지는 `PAD` 상수에서만 여백을 읽을 것** (`lib/portfolioFormats.ts`) — 페이지별로 숫자를 손으로 적었더니 포맷 D에서 머리말과 작품이 **겹치고**, 포맷 C 페이지가 하단 연락처 줄을 **뚫고 나갔다**. 이미지 높이는 `availH()`/`captionH(theme, items)`로 계산한다. 대각선 장식은 `transform` 금지 → **`linear-gradient`로** (html2canvas가 transform을 정확히 재현하지 않음). 렌더 전 `await document.fonts.ready` 필수 — 없으면 표지 큰 글씨가 폴백 글꼴로 찍힌다.
    ⚠️ **2026-11-30 부터 글의 줄 수·높이는 `lib/portfolioMetrics.ts`(글꼴 폭 표) 하나로 센다**(규칙 93) — 아래의 `estimateParaH`·`splitParagraphs`·`takeLines`·`CHAR_W_RATIO`·`captionH(theme, items)` 는 없다.
    '글자 수로 세지 말고 실측과 맞출 것'이라는 원칙은 그대로다(`scratchpad/portfolio-review-2026-11/metrics-check.mjs` 가 크롬과 대조한다).
    **높이 추정값은 반드시 브라우저 실측과 맞출 것** (2026-08-16 전수조사에서 4개 포맷 17장이 넘쳐 잘림). 셋 다 "글자 수만 보고 줄 수를 셌다"가 원인이다 — ①약력·문단 높이는 `\n`을 세야 한다(화면에선 `<br/>`로 나간다). `estimateParaH`/`splitParagraphs`의 `takeLines`가 그 규칙이고, 새로 만들지 말고 이걸 쓸 것. ②`captionH`는 작품마다 캡션 줄 수가 달라 **상수로 두면 안 된다**(포맷 D는 한 장에 2점이라 오차가 두 배). ③머리말 상수는 실측 기준(아이브로우 18 / 이름 51·48). 추정치엔 `SAFETY`(24px) 쿠션을 남길 것 — **쿠션을 산수 오류로 소진하지 말 것**(2026-08-31: 캡션 글자폭을 55% 과대평가해 놓고 넘침이 0이라 안전한 줄 알았는데, 실은 SAFETY 가 그 초과분을 먹고 있었다). 페이지가 `overflow:hidden`이라 넘치면 **에러 없이 조용히 잘린다** — 회귀는 `portfolioFormats.test.ts`(문자열)와 `scratchpad/pf/`(브라우저 실측)로 잡는다. ⚠️ vitest 는 jsdom 이라 **레이아웃을 못 잰다** — 72개가 140ms 에 통과하는 건 한 번도 렌더하지 않기 때문이다. 넘침·크기·대비는 반드시 하니스로 볼 것
20. **경력(`Career`)의 `education`/`award`는 선택 항목** — 기존에 저장된 JSON엔 없다. 직접 `career[key].length`로 접근 금지, 반드시 `lib/artwork.ts`의 `normalizeCareer()`를 통과시킬 것 (안 그러면 옛 데이터에서 런타임 에러)
21b. **작품 격자는 t800, 목록칸은 t240** (2026-08-27) — 240px 는 28~120px 칸용이라 작가 홈페이지 작품 격자
    (실측 표시 PC 377px / 레티나 754px / 모바일3x 486px)에 쓰면 0.32~0.64배로 늘어나 **뭉개진다**.
    `backend/src/lib/thumb.ts` 의 `THUMB_SPECS`(t240·t800)를 업로드 때 함께 만들고, 프론트는 `<Thumb size="grid">`.
    실측: 작품 30장 한 페이지 **원본 28.1MB → t800 4.3MB**(6.5배), t240 이면 0.3MB 지만 화질 불가.
    기존 372장은 `backend/scripts/backfill-thumbs.ts` 로 백필한다(**Render 셸에서** — 로컬엔 R2 키가 없다).
    ⚠️ **백필을 먼저 돌리고 배포할 것** — 순서가 뒤바뀌면 장당 t800 404 + 원본 으로 **요청이 두 배**가 된다(화면은 폴백으로 정상).
    ⚠️ `Thumb` 의 `THUMB_SIZES[*].backfilled` 는 "그 폴더에 옛 파일까지 채웠는가" 다. t240 은 아직 false —
    true 로 바꾸면 백필 안 된 옛 파일마다 헛된 404 가 늘어난다. t240 을 백필하면 그때 바꿀 것.
    ⚠️⚠️ **"백필했다"가 곧 "다 됐다"가 아니다** (2026-09-05). 백필 스크립트가 `PortfolioImage` **한 곳만**
    돌고 있었다. 2026-09-04 에 돌린 뒤 실서버를 R2 공개 주소로 재 보니 —
    **작품은 t240·t800 둘 다 84/84 인데 갤러리·전시·공모 이미지는 0/5, 아바타도 없었다.**
    t800 은 작품 격자 전용이라 그래도 맞지만, **t240 은 목록이라 온갖 종류가 섞이므로** 작품만 채워선 못 켠다.
    그래서 `SOURCES` 를 18개로 확장했다.
    ⚠️⚠️ **컬럼 이름만 grep 해서 목록을 만들지 말 것** — `imageUrl`·`url` 로 훑어 13개를 넣었는데,
    이름이 다르거나 **JSON 안에** 든 다섯이 빠졌다: `Gallery.mainImage` · `Show.posterImage` ·
    `ExhibitionSubmission.artworkList`(JSON `[{image}]`) · `Application.artworkImages`(JSON `[url]`) ·
    `ChatMessage.attachmentUrl`. 하필 `artworkList` 가 **운영페이지**(`<Thumb src={w.image}>`)의 그림이다 —
    **이미지 149건·96MB 라는 `Thumb` 을 만든 바로 그 화면**인데 정작 백필에서 빠져 있었다.
    ⚠️ **이미지를 들고 있는 모델을 새로 만들면 `SOURCES` 에도 추가할 것** — 빠뜨리면 그 종류만 조용히 원본을 받는다.
    ⚠️ 첨부파일·포트폴리오 파일(PDF/HWP/ZIP)은 넣지 말 것 — 썸네일을 만들 수 없어 원본만 헛되이 내려받는다.
    ⚠️ **확인 없이 플래그를 켜지 말 것.** 켜도 화면은 폴백 덕에 멀쩡해 보여서, 요청이 두 배가 된 걸 눈으로는 못 잡는다.
    검증은 R2 공개 주소로: `curl -I <원본주소를 /t240/ 끼워 넣은 것>` 이 **200** 이어야 한다(404 면 아직).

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
25. **`frontend/index.html`의 SEO 마커 삭제 금지** — `<!--SEO_META_START-->`~`<!--SEO_META_END-->` 사이를 서버(`lib/seoMeta.ts`)가 상세 페이지 요청 시 교체한다. 마커가 사라지면 **에러 없이 조용히** 기본 meta로 되돌아감(카톡 공유 미리보기·검색 노출 전부 무력화). meta 값을 코드로 만들 때는 반드시 `buildMetaTags()`를 통과시킬 것 — 직접 문자열 연결 시 XSS. 킬스위치 `SEO_META=off`
26. **정산 재확인은 `lib/settlementFingerprint.ts` 로만 판정** — 작가가 응답할 때 본 금액을 `SettlementApproval.snapshot` 에 지문으로 남기고, 저장할 때 대조해 **금액이 바뀐 작가만** 재확인 대상으로 되돌린다(그 사람에게만 알림). 지문에 `ArtworkSale.title` 을 넣지 말 것 — 화면 제목은 작가 출품목록에서 오므로, 넣으면 금액이 그대로인데도 멀쩡한 수락이 풀린다. `findMany` 순서를 믿지 말고 반드시 index 정렬 후 생성.
    되돌리면 안 되는 것 둘: ①`PUT /settlement` 에 **요청 중 잠금(403)을 다시 걸지 말 것** — 그러면 한 명을 고치려고 요청 전체를 내려야 하고, 아직 검토 중이던 작가의 화면까지 닫힌다. ②`request/cancel` 에서 **승인 행을 지우지 말 것** — 예전엔 지워서 한 명이 문제를 제기하면 전원이 다시 확인해야 했다(18명 단체전에서 17명이 헛수고).
    요청 중 수정이 열려 있으므로 `respond` 의 **지문 대조(409)는 필수** — 없으면 작가가 옛 화면을 보고 수락해 **본 적 없는 금액에 동의한 기록**이 남는다. 정산은 돈 문제라 그게 곧 분쟁 근거다.
    **무응답 3일 자동 수락**(`lib/settlementDeadline.ts`)의 기준은 작가별 `askedAt` 이다. PENDING 을 만드는 모든 경로에서 갱신할 것 — 특히 **금액을 고쳤을 때 갱신을 빼먹으면 마감 직전에 금액을 바꿔놓고 자동 통과시키는 게 가능해진다**. ISSUE 는 자동 수락 금지(이의를 낸 사람을 침묵으로 볼 수 없다). 자동 수락 시 `autoApprovedAt` 과 지문을 함께 쓸 것(지문을 빼면 곧바로 '변경됨'으로 잡혀 완료가 막힌다). `askedAt` 이 NULL 인 옛 행은 대상에서 제외 — 안내를 못 받은 사람에게 소급 적용하지 않는다.
    화면에서 **작가에게 보내는 버튼은 입력값을 먼저 저장할 것** — 저장을 안 걸었더니 옛 금액이 그대로 나가고, invalidate 후 refetch 가 입력 중이던 값을 조용히 되돌렸다. 반대로 [정산 완료]·[요청 취소]는 미저장이면 막는다(옛 금액 확정·입력 유실). 미저장 판정은 `frontend/src/lib/settlement.ts` 의 `settlementFormSignature`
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
31. **홈페이지 편집은 저장하면 공개 페이지로 돌아간다** — 그 화면은 공개 페이지의 [수정]으로만 들어오는
    편집 전용이라, 저장 후 남으면 '나만 보는 옛 관리 화면'에 갇힌 것처럼 보인다.
    돌아갈 때 `['portfolio', userId]` 캐시도 함께 invalidate 할 것 — 안 하면 방금 저장한 게 아니라 옛 화면이 뜬다.
    **[취소] 도 공개 페이지로 간다**(2026-10-02, 고친 게 있으면 확인창) — 예전엔 취소하면 옛 '읽기 화면'이 나왔다. 그 화면은 없앴다(규칙 60).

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

### 대화 — 갠톡(1:1)·단톡(공모방) (2026-08-28 전면 개편)
- 예전 `Message`(제목+본문 쪽지)는 라우트마다 "작가는 갤러리에게만" 같은 **역할 규칙이 박혀 있어 작가끼리 대화가 불가능**했다.
  새 구조(`Chat` / `ChatParticipant` / `ChatMessage`)는 **방에 들어가 있는가** 하나로만 권한을 판정한다.
- ⚠️ **역할로 막지 말 것.** 대신 **방이 생기는 길목**을 좁힌다 — 임의 검색으로 아무에게나 말을 걸 수 없다.
    - 갠톡: **문의 창 하나**(`components/homepage/InquirySheet`) — 작가·갤러리 홈페이지 [문의하기] · 작품 페이지·[작가] 탭 작품 창 [작품 문의하기] · 공모 상세 [갤러리에 문의].
      **보낼 때** `POST /chats/direct` 로 방을 열고 무엇에 대한 문의인지(맥락 카드 `ref`)를 함께 싣는다(2026-11-19, 규칙 87 — 예전엔 작품 창·공모 상세가 누르는 순간 빈 방을 만들었다)
    - 단톡: **공모 승인 시 서버가 자동 생성**(`lib/chat.ts` `ensureExhibitionChat`).
      갤러리 오너(+아트링크 주최면 운영 갤러리)와 **수락된 작가**가 자동 참여자. 작가 수락 때도 다시 부른다(멱등).
      ⚠️ **작가에게는 운영자가 첫 메시지를 보낸 뒤에 보인다**(2026-11-19, 카카오톡 단체방처럼 — `Chat.openedAt`, 규칙 87).
    - 화면에 임의 검색으로 아무나 찾는 '새 대화'는 **없다** — 만들면 이 설계가 무너진다.
      **딱 하나 예외(2026-08-29)**: 이미 **서로 이웃**(양방향 팔로우)인 사람에겐 메시지창 목록 위 [이웃에게 메시지]로 바로 갠톡을 연다
      (`GET /follow/mutuals` 로 교집합을 받아 고르면 `POST /chats/direct`). 임의 검색이 아니라 이미 맺어진 관계라 전제를 안 깬다.
      ⚠️ `frontend/src/__tests__/retiredApis.test.ts` 의 `/chats/direct` 허용 목록은 **둘**이다 — `InquirySheet.tsx` · `components/chat/NeighborPicker.tsx`(2026-11-19).
      금지 문자열('새 대화'/'새 채팅'/'대화 상대 검색')은 여전히 쓰지 말 것 — 그 가드는 살아 있다.
- ⚠️ 남의 방은 **404**로 답한다(403은 방의 존재를 알려준다). Admin 도 예외가 아니다.
- ⚠️ 수락이 풀려도 **방에서 빼지 않는다** — 지난 대화를 읽을 수 있어야 하고, 말없이 사라지면 남은 사람이 영문을 모른다.
- **카카오톡처럼 이어 보낸 말은 묶는다** — 이름은 묶음 **첫 줄**에만(단톡의 남의 말), 시각·읽음은 **마지막 줄**에만.
  묶음 = 같은 사람 + 같은 분(minute). 예전엔 메시지마다 이름·시각이 다 붙어 한 사람이 세 줄 쓰면 이름 3번·시각 3번이 나왔다.
- 읽음은 참여자별 `lastReadAt` **하나**로 판정한다(메시지마다 읽음 행을 쌓으면 20명×메시지 수만큼 불어난다).
    - 갠톡 `read` : 상대의 lastReadAt 이 그 메시지보다 뒤면 읽음
    - 단톡 `unreadBy` : 보낸 사람을 뺀 참여자 중 아직 안 읽은 수
- ⚠️⚠️ **방의 메시지를 전부 내려주지 말 것 — 화면이 그걸 몇 초마다 다시 받는다** (2026-09-04 · 지금은 방 4초 · 목록 10초, 규칙 87).
  `readChat` 에 `take` 가 없어서 방에 쌓인 걸 통째로 보냈는데, `MessagesPage` 가 `refetchInterval: 8000` 으로
  같은 응답을 계속 다시 받는다. 실측 **메시지당 287 bytes** 라 방이 오래될수록 무거워지는 구조였다 —
  233개 65KB(8.2KB/s) · 1,000개 280KB(35KB/s) · **5,000개 1.4MB(175KB/s, 1시간 616MB)**.
    - 지금은 방을 열 때 **최근 `CHAT_PAGE_SIZE`(150)개**만 주고, 폴링은 **`?after=<마지막 id>` 로 새 것만** 받는다.
      조용하면 응답이 `[]`(실측 **391 bytes**)라 **방에 몇 개가 쌓였든 폴링 비용이 같다**.
      지난 메시지는 `?before=<첫 id>` 로 [이전 메시지 더 보기].
    - ⚠️ 커서는 `createdAt` 이 아니라 **`id`** 로 잡을 것 — 동시에 들어온 메시지는 `createdAt` 이 같을 수 있어
      시각 커서로는 건너뛰거나 되받는다(정렬 자체는 화면 순서와 맞추려고 createdAt 을 쓴다).
    - ⚠️⚠️ **화면은 폴링 응답만 그리면 안 된다.** `after` 응답은 새 메시지 몇 개뿐이라, 그걸 그대로 렌더하면
      대화가 통째로 사라진다. 방 화면(`hooks/useChatRoom.ts`, 2026-11-19 — 그 전엔 `MessagesPage`)은 누적 state 가 진실이고 모든 응답을 **id 로 병합**한다
      (`lib/chatView.ts` `mergeMessages` — 겹치면 **나중 것이 이긴다**. 읽음 표시가 갱신돼야 하므로
      '있으면 건너뛰기'가 아니라 덮어쓰기다). 대화에 삭제 라우트가 없어 병합만으로 안전하다.
    - ⚠️⚠️ **`after` 응답에는 지난 메시지가 없어서 '읽음' 표시가 안 바뀐다.** 상대가 옛 메시지를 읽어도
      캐시에 든 값은 옛날 그대로다. 그래서 서버가 참여자별 `lastReadAt`(**`readers`**)을 **매번 함께** 주고
      화면이 들고 있는 **모든** 메시지를 다시 판정한다(`applyReadState`). ⚠️ 그 규칙은 서버 `readChat` 과
      **같아야 한다** — 어긋나면 화면과 서버가 다른 답을 낸다(회귀는 `chatView.test.ts`).
    - ⚠️ 맨 아래로 스크롤하는 조건을 **개수**로 두지 말 것 — [이전 메시지]로 위를 채웠을 때도 맨 아래로 튕긴다.
      **마지막 메시지 id** 를 본다. 위에 붙일 땐 늘어난 높이만큼 `scrollTop` 을 되돌려 보던 자리를 지킨다.
      2026-11-19: 새 말이 와도 **맨 아래 근처(80px)에 있을 때만** 따라 내려간다 — 위로 올려 읽는 중이면 [새 메시지 N]을 띄운다(`components/chat/MessageList.tsx`). 내가 보낸 말은 늘 내려간다.
- **새 메시지는 알림 벨에도 남는다** (`CHAT_MESSAGE`, 2026-09-19). 그 전엔 ArtTalk 에 알림이 아예 없어 유일한 신호가 30초 폴링
  배지였고, 며칠 뒤 접속한 작가의 벨은 비어 있었다("갤러리가 문의를 보냈는데 왜 몰랐지"). `lib/chat.ts notifyChatMessage` 가
  **방마다 미읽음 하나**로 합치고(`refKey: chat:<id>`, 작품 좋아요와 같은 방식), 방을 열면(`GET /:id`·`POST /:id/read`)
  `markChatNotificationsRead` 가 읽음 처리한다. ⚠️ 메시지마다 행을 쌓지 말 것 — 단톡 20명 × 메시지 수가 된다.
  ⚠️ **`GET /:id` 의 읽음 쓰기는 방을 열 때와 폴링이 새 메시지를 실어 왔을 때만** (2026-09-19). 조용한 `?after=` 폴링(빈 배열)은 DB 를 안 건드린다 —
  예전엔 GET 마다 써서 방을 열어 둔 사용자 1명당 분당 7.5회 쓰기였다. 회귀는 `chat.test.ts` 「읽음 처리 — 조용한 폴링은 쓰지 않는다」.
- ⚠️ **폴링 GET(`/chats*`·`/notifications/unread-count`)은 전역 rate limit(300/15분)에서 뺀다** (`index.ts`, 2026-09-19).
  메시지 화면만 열어둬도 15분에 232회라 탭 둘이면 정상 사용자가 429 를 맞았다. 폴링만 별도 한도(1,500/15분). 폴링 주기를
  줄이거나 새 폴링을 추가하면 `isPollingRequest` 도 같이 볼 것.
- ⚠️ **안읽음을 방마다 세지 말 것(N+1)** (2026-09-04). `unreadChatCount` 는 **로그인한 모든 사용자가 30초마다**
  (Navbar 배지), `listChats` 는 15초마다 부른다. 예전엔 둘 다 방 수만큼 쿼리를 돌아, 방이 늘고 사용자가 늘수록
  **배경 폴링이 DB 커넥션을 다 먹는** 구조였다(실측 방1 13ms → 방17 25ms). 기준 시각(`lastReadAt`)이 방마다
  다르므로 `unreadWhere` 로 **`OR` 한 덩어리**를 만들어 `groupBy` 한 번에 묻는다 — `@@index([chatId, createdAt])`
  를 그대로 탄다.
- **첨부 — 사진·동영상·파일** (2026-08-28). `ChatMessage` 에 `attachmentUrl/Type(IMAGE|VIDEO|FILE)/Name/Size` 를 얹었고 `content` 는 첨부만 있는 메시지를 위해 `@default("")` 로 바꿨다(마이그레이션 `20260828140000_add_chat_attachment`).
    - **먼저 업로드하고 그 url·메타를 함께 보낸다** — 화면이 `/api/upload/image`(사진 15MB)·`/api/upload/video`(동영상 25MB, 신규)·`/api/upload/file`(파일 20MB, PDF/DOC/HWP/ZIP)로 올린 뒤 `POST /chats/:id/messages` 에 `{attachmentUrl, attachmentType, attachmentName?, attachmentSize?}`.
    - ⚠️ **서버비 고려한 용량 상한**은 multer 가 최종 판정(초과 시 400). 동영상은 이미지·파일보다 짧게(25MB). 프론트도 선검사해 헛된 업로드를 줄인다.
    - ⚠️ 첨부 주소는 `safeFileUrl` 로 검증해 저장한다 — `javascript:` 등 이상한 스킴 400. `attachmentType` 은 IMAGE/VIDEO/FILE 만.
    - 본문·첨부 **둘 다 없으면 400**. 첨부만 있으면 텍스트 말풍선을 그리지 않는다(빈 회색 상자 금지). 목록 미리보기는 `[사진]/[동영상]/[파일]`(`lib/chat.ts attachmentLabel`).
- **방마다 알림 끄기**(`ChatParticipant.muted`, 마이그레이션 `20261111120000_chat_mute`, 2026-11-11 사용자 요청) — 카카오톡처럼. PC 는 대화방 머리의 종 버튼, 휴대폰은 방 메뉴[⋯] → `PATCH /chats/:id/mute {muted}`(상태를 적어 보낸다 — 토글 아님).
  끄면 `notifyChatMessage` 가 그 사람을 빼서 **벨 알림도 앱 푸시도 없다**. 안 읽은 수는 그대로 센다(목록 배지가 회색). 회귀 `chat-mute.test.ts`(3).
- 회귀는 `backend/src/__tests__/chat.test.ts`(39개)·`chat-renewal.test.ts`(25개)와 `e2e/tests/29-chat.spec.ts`(16개, 실제 파일 업로드 포함)·`85-arttalk.spec.ts`(12개)가 잡는다 — 특히 '남의 방 차단'·'작가↔작가 허용'·첨부. 2026-11-19 개편은 **규칙 87**.

### 1:1 공모 초대는 없앴다 — 초대 **코드**만 남았다 (2026-11-19, 사용자 결정)
- 갤러리가 하트를 누른 작가에게 공모 초대를 보내고, 작가가 [내 전시] '초대받은 전시' 탭에서 [참여하기]로 바로 선정되던 기능(2026-08-28~11-19)을 **통째로 없앴다**.
  실서버 사용 0건 · 사용자: "그냥 전시초대기능자체를 없애버려. 코드로 들어오는건 남겨놓고".
    - 서버 라우트(초대 보내기 `POST /:id/invite` · 공모별 초대 목록 · 받은 초대 · 수락·거절)가 없다 — 부르면 **404**. 공모 상세·지원자 목록 응답에 `invited` 가 없다.
      `lib/inviteEligibility.ts`(초대 관문)도 지웠다. 화면의 `InviteModal`·`ExhibitionInviteModal`·`InviteApplyModal`·[간편 지원]·[작가 초대]·[내 전시]의 '받은 초대' 탭(`INVITED` 분류)·`ExhibitionInvite` 타입도 없다.
    - ⚠️ **`ExhibitionInvite` 표는 지우지 않았다**(결정 D7) — 옛 기록. 코드에서 읽지도 쓰지도 않는다. 되살리려면 git(2026-11-19 이전)에서 가져올 것.
    - **초대 코드**(규칙 57 — `/join/:code` · [지원자 관리]의 '이미 선정한 작가를 초대 코드로 데려오기' · [내 전시]의 '초대 코드가 있나요?')는 그대로다.
    - 갤러리 [관심 작품] 카드는 **작품과 작가 이름뿐**이다 — [전시 초대]도 [문의하기]도 없다(사용자: "어짜피 홈페이지 들어가서 할 수 있으니까"). 이름을 누르면 그 작가 홈페이지.
    - 회귀: backend `explore-engagement.test.ts`「1:1 공모 초대는 없다」 · frontend `retiredApis.test.ts`(화면이 `/invite`·`/invites` 를 부르지 않는다) · `myExhibitions.test.ts` · `arttalk.test.ts` ·
      e2e `26` D·E · `33` · `34` · `35`.
- ⚠️ **되돌릴 수 없는 버튼에 확인 없이 `mutate` 를 바로 걸지 말 것** — 예전 초대 [거절](유니크 제약 때문에 재초대 불가)에서 나온 규칙이다.
  **작품 사진 삭제**(`PortfolioImageGrid` 의 ×)도 확인을 거친다(터치기기에선 × 가 항상 보이고 서버가 원본 파일까지 지운다).

### 커뮤니티 · 소셜 (2026-08-28~29)
- **세 가지가 서로 다르다 — 헷갈리지 말 것.**
    - **커뮤니티**(`routes/community.ts`, `/community`) = **글로벌 게시판**(블라인드식). 글마다 **실명/익명** 선택, 좋아요·댓글·조회수. 홈 [인기글] 위젯의 출처.
    - **스토리**(`routes/story.ts`, `/feed` = ArtStory) = 짧은 소식. ⚠️ 2026-11-14 부터 **전체공개 소식은 홈 줄에서 누구나 본다**(규칙 81 — 그 전엔 '내가 이웃한 사람 + 나'만). **익명 없음**(소식은 '누가'가 핵심).
    - **방명록**(`routes/guestbook.ts`) = **작가 홈페이지**(`/portfolio/:id`) 하단. 공개, 답글은 방 주인만.
- **이웃 = 단방향 팔로우**(`routes/follow.ts`, `Follow`). 수락 불필요, 추가하면 상대에게 **알림**(`NEIGHBOR_FOLLOW`, 내 프로필로). 멱등 — 두 번 눌러도 알림 1건. 역할 무관(작가↔갤러리도).
- ⚠️ **스토리 공개범위는 글마다** (`PUBLIC` 기본 | `NEIGHBORS`). 이웃 공개 소식은 홈·[전체]에 안 나오고 나를 이웃 추가한 사람의 [이웃] 탭·내 홈페이지 조회(`/stories/user/:id`)에서만 보인다(규칙 81).
- ⚠️⚠️ **방명록에 비밀글은 이제 없다**(2026-09-16 사용자 결정) — 남에게 보이라고 쓰는 글이라 체크박스를 없앴다.
  서버는 `secret` 을 받아도 **조용히 무시**한다(400 으로 막지 않는다 — 옛 화면·북마크가 그 필드를 달고 올 수 있고 막으면 글 자체를 못 남긴다).
  ⚠️ **읽기 쪽(`locked`)은 절대 지우지 말 것** — 기능을 없애기 전에 남긴 비밀글이 DB 에 남아 있다.
  쓴 사람은 안 보이는 줄 알고 남겼으므로, 기능을 없앴다고 그 약속을 깨면 안 된다. **본문만 가리고 신원은 보인다**(방 주인·작성자만 본문을 읽는다).
  답글(`parentId`)은 **방 주인만**, 최상위 글에만(1단계). 삭제는 글쓴이·방 주인·Admin. 회귀는 `guestbook.test.ts` 가 두 방향을 다 본다.
- **글/스토리 사진은 우리 저장소 주소만** — `ownImageUrls`(community.ts·story.ts)가 `safeFileUrl` + (`/uploads/` | `matchR2Base`)로 외부 URL 을 거른다(주입 방지).
- ArtStory 진입점은 **홈 맨 위 카드 줄**(휴대폰·앱은 홈의 [ArtStory] 탭 — 아래 '홈 레이아웃')과 **가운데 메뉴의 [ArtStory]**(PC 상단 · 휴대폰 하단 탭, `lib/navLinks.ts` — 2026-11-14, 규칙 81). `/feed` 는 비회원도 열린다. 마이페이지 메뉴에서는 뺐다(같은 곳으로 가는 메뉴가 둘이 되지 않게).
  ⚠️ 같은 자리의 **[1:1 문의]는 사이드바가 `hidden lg:block` 이라 모바일·비로그인에겐 길이 없었다**(2026-09-19). 지금은 `Layout` 푸터
  (개인정보처리방침·이용약관 옆 [고객센터], 전 화면·비로그인 포함)와 모바일 햄버거에도 있다.
  2026-11-19 부터 **[1:1 문의]는 메뉴 맨 아래 [로그아웃]과 한 줄**이다(규칙 87). [ArtTalk] 은 메뉴가 아니라 **상단바 종 옆 말풍선**(안 읽은 대화 수, 2026-11-20 — PC·휴대폰 같다).
- **스토리에도 좋아요·댓글**(`StoryLike`/`StoryComment`, 비정규화 카운트). 댓글 달면 스토리 주인에게 `STORY_COMMENT` 알림(/feed). 댓글 삭제는 작성자·스토리 주인·Admin.
- **소식 탭 이름은 ArtStory** (화면 제목은 로고 규칙: Art**Story**. 가운데 메뉴의 이름표는 다른 메뉴처럼 평범한 글자, 아이콘은 세로 카드 묶음 `GalleryVerticalEnd`).
- **커뮤니티 탭·공지·고정 — 전부 Admin 전용** (2026-09-04, `PostCategory` + `Post.notice`/`pinnedAt`,
  마이그레이션 `20260904120000_add_community_tabs_and_notice`)
    - **탭(말머리)은 Admin 이 만든다** — 이름·순서·숨김·삭제. 목록은 `?category=<slug>` 로 거른다.
      ⚠️ **`/categories` 라우트를 `/:id` 보다 먼저 선언할 것** — 뒤에 두면 `parseInt('categories')=NaN`
      으로 404 가 나고 에러 메시지가 엉뚱해 원인을 못 찾는다.
    - ⚠️ **탭을 지워도 글은 안 지운다** — 그 탭의 글(과 쓰던 글)은 **기본 탭(자유게시판)** 으로 옮긴다(2026-11-21 — 그 전엔 `SetNull` 로 '미분류'였다).
      응답이 몇 개가 어디로 갔는지(`moved`·`movedTo`) 돌려주고 화면이 미리 경고한다. 되돌릴 수 없으므로 **숨기기(active:false)를 먼저 권한다.**
    - ⚠️⚠️ **'탭 없음'(미분류)은 없다**(2026-11-21 사용자 결정 — "탭 없음은 할 수 없게 하고 그런 건 자유게시판으로"). 기본 탭은 `PostCategory.isDefault`
      (마이그레이션 `20261121200000_community_default_tab` 이 '자유게시판'을 표시하고 — 없으면 만들고 — 탭 없던 글·쓰던 글을 옮겼다). 판정은
      `lib/communityAccess.ts ensureDefaultTab`(없으면 만든다 · 같은 이름이 있으면 그걸 표시) 하나 — **이름으로 찾지 말 것**(관리자가 이름을 바꿀 수 있다).
      글쓰기에서 탭을 안 골랐거나 없는 탭 id 면 기본 탭(`resolveWritableTab`) · 글쓰기 화면은 처음에 ?tab= → 기본 탭 → 쓸 수 있는 첫 탭을 고르고 '탭 없음' 칸이 없다 ·
      [탭 옮기기]에 '탭 없음' 줄이 없고 서버도 `categoryId:null` 400 · 기본 탭은 **지우기·숨기기 400**(탭 관리 화면은 그 버튼 대신 '기본') · 이름은 바꾼다 ·
      목록의 옛 `?category=none` 은 빈 목록. 탭 응답에 `isDefault`. ⚠️ `Post.categoryId` 칼럼은 여전히 nullable 이다(옛 행·FK) — 새로 null 을 만들지 말 것.
    - ⚠️ **`slug` 는 이름을 바꿔도 안 바꾼다** — 주소·북마크가 죽는다. 한글만인 이름은 `tab-N` 로 떨어진다.
    - **공지(`notice`)와 고정(`pinnedAt`)은 다른 것이다.** 공지는 글의 성격(배지), 고정은 위치.
      남의 글도 고정할 수 있다. ⚠️ `pinned` 를 Boolean 이 아니라 **시각**으로 둔 이유: 고정 글이 여럿일 때
      순서가 있어야 한다(최근 고정이 위).
    - ⚠️⚠️ **목록 정렬에 `nulls: 'last'` 필수** — Postgres 는 `DESC` 에서 NULL 을 **먼저** 놓는다.
      빼면 고정 안 된 글이 맨 위로 올라온다(정반대). 회귀 테스트가 잡는다.
    - ⚠️ **'내 글/내 댓글' 필터에는 고정을 적용하지 않는다** — 내 활동 목록에 남이 고정한 글이 끼면 안 된다.
    - ⚠️⚠️ **클라이언트가 보낸 `notice`/`pinned` 를 믿지 말 것.** 스키마는 값을 받기만 하고
      권한은 핸들러가 `req.user.role` 로 판정한다. 작가가 보내면 **조용히 무시**된다(회귀 테스트 있음).
      탭 CUD·고정·공지는 전부 `authorize('ADMIN')`. 글의 **탭 옮기기는 관리자 · 글쓴이**(2026-11-21 — 규칙 80).
    - **공지는 익명일 수 없다** — 누가 공지했는지 모르면 공지가 아니다(서버가 `anonymous` 를 끈다).
    - ⚠️ **삭제는 원래 서버가 작성자·Admin 둘 다 허용했는데 화면이 `author.mine` 일 때만 버튼을 그렸다.**
      그래서 관리자가 신고받은 글을 못 지웠다 — 권한은 있는데 손이 닿지 않았다. 목록(hover)·상세·댓글 모두 열었다.
    - **탭마다 `writeAdminOnly`** (2026-09-04, 마이그레이션 `20260904140000_add_category_write_admin_only`) —
      켜면 **Admin 만 그 탭에 글을 쓴다**(공지 탭). **읽기는 그대로 공개**다.
      ⚠️ **탭 이름이 '공지'인지로 판단하지 말 것** — 관리자가 '안내'로 바꾸는 순간 조용히 풀린다. 플래그로 둔다.
      ⚠️ 제한 탭에 일반 사용자가 글을 보내면 **403 으로 막는다 — 조용히 미분류로 내리지 않는다.**
      조용히 옮기면 작성자는 공지 탭에 올렸다고 믿는데 실제로는 미분류에 있다(에러 없이 어긋난다).
      ⚠️ 화면에서는 **쓸 수 없는 탭을 선택지에서 아예 뺀다** — 고르게 해 놓고 등록에서 403 을 주면 함정이다.
      기본값 false 라 기존 탭 동작은 그대로.
    - ⚠️⚠️ **익명은 운영도 벗길 수 없다** (2026-09-04 수정). 공지 지정(`PATCH /:id/notice`)이 `anonymous:false` 를
      **강제**하고 있었다 — 관리자가 남의 익명 글을 공지로 만드는 순간 작성자 id·닉네임·역할이 게시판에 **영구히** 드러났다
      (공지를 풀어도 안 돌아온다). "공지는 익명일 수 없다"는 **글쓴이가 공지로 쓸 때** 얘기지, 남의 글을 벗기는 근거가 아니다.
      익명 글은 공지 지정을 **400 으로 거절**한다.
    - ⚠️⚠️ **글 수정(`PATCH /:id`)에서 `images` 를 쓰지 말 것.** 수정 폼은 제목·내용·익명만 보내는데 `createSchema` 가
      `images` 를 `[]` 로 채워 준다 — 보낸 것과 기본값을 구분할 수 없어, 그대로 쓰면 글을 고칠 때마다 **사진이 조용히 전부 지워진다**.
      (이 라우트는 2026-09-04 까지 없는 필드 `content` 에 쓰고 없는 함수 `serializePost` 를 불러 **컴파일조차 안 됐고**,
      화면에도 모달이 없어 [✏️]가 아무 일도 안 했다. 앞뒤가 다 끊겨 아무도 못 알아챘다.)
    - ⚠️ **숨긴 탭(`active:false`)도 조용히 미분류로 내리지 않는다** — `writeAdminOnly` 와 같은 이유로 **403**.
      조용히 옮기면 작성자는 그 탭에 올렸다고 믿는데 실제로는 미분류에 있다. (Admin 은 공개 전에 미리 채울 수 있어야 하므로 허용)
    - ⚠️ **탭 생성도 '확인하고 만들지' 말 것**(규칙 46). `findUnique` 로 중복을 본 뒤 `create` 하면 동시 요청에서 둘 다 통과해
      unique 위반이 나고, `errorHandler` 가 **400**("데이터 처리 중 오류")으로 뭉개 "이미 있는 이름"을 알려 줄 수 없다.
      **DB 의 unique 가 판정**하고 `P2002` 를 409 로 번역한다.
    - ⚠️ **새 테이블을 만들면 `helpers.ts` 의 `cleanDb()` 에 반드시 추가할 것.** `PostCategory` 를 빠뜨렸더니
      테스트 간에 탭이 새어 '같은 이름 409' → 뒤 테스트가 id 없는 응답을 받아 400·빈 목록으로 실패했다.
      **증상이 원인과 전혀 안 닮았다.**
- 회귀: 백엔드 `follow-story.test.ts`·`guestbook.test.ts`·`community.test.ts`(42개)·`ad.test.ts`, E2E `36-community`·`37-social`.

### @멘션 · 하이라이트 (2026-09-04)
- **멘션 규칙은 둘뿐이다** (`backend/src/lib/mention.ts`) — ①**ArtLink**(운영)는 **누구나** 부를 수 있다(문의·신고 창구)
  ②그 밖에는 **서로 이웃**(양방향 팔로우)만. 대화(ArtTalk)와 같은 설계다 — 임의 검색으로 아무나 태그할 수 없다.
    - ⚠️ **자동완성과 저장 검증이 같은 함수를 써야 한다**(`mentionTargets`). 목록에 띄워 놓고 저장에서 막으면 함정이고,
      반대면 규칙이 조용히 무너진다. 자동완성은 `GET /api/mentions?q=` — **`/users/search` 같은 이름으로 되돌리지 말 것**
      (전체 회원 검색으로 오해돼 다른 화면이 갖다 쓰고, 곧 아무나 태그하게 된다).
    - ⚠️⚠️ **정규식으로 핸들을 자르지 말 것.** 옛 구현이 `@(\w*)` 였는데 `\w` 는 `[A-Za-z0-9_]` 라 **한글이 한 글자도 안 걸렸다**
      — 한국어 서비스에서 자동완성이 한 번도 뜬 적이 없다. 이름에 공백이 있는 계정('Artist 1', 갤러리 상호)도 앞 토막만 잘렸다.
      지금은 **부를 수 있는 사람 목록에서 최장일치**로 찾는다(`matchAt`) — 공백·한글·대소문자를 다 먹고,
      **목록에 없는 사람은 애초에 매칭되지 않아** 권한이 구조로 보장된다. 프론트는 커서 앞 `@…` 만 떼어 넘긴다(`lib/mention.ts`).
    - ⚠️ **사용자가 쓴 글자를 고쳐 저장하지 말 것.** 옛 `normalizeMentions` 는 못 찾은 멘션의 `@` 를 떼어 저장했다 —
      이메일이나 '@내일' 같은 평범한 글이 조용히 바뀌고, 자기가 쓴 것과 다른 글이 올라간다. 글은 그대로 두고 **알림만** 보낸다.
    - ⚠️ **운영(Admin)은 모두와 서로 이웃으로 친다** — 공지·중재를 하려면 아무나 부를 수 있어야 한다.
      다만 `Follow` 행을 만들지도, 화면에 이웃이라고 **표기하지도 않는다**(팔로워 수·이웃 목록이 부풀면 그게 거짓말이다).
      '부를 수 있는가' 판정에서만 예외다. ⚠️ 그 경로에 `take` 를 걸지 말 것 — 저장할 때 이 목록에서 이름을 되찾으므로,
      잘라내면 목록 밖 사람은 **자동완성엔 떴는데 멘션이 안 먹는다**. 회원이 수천이 되면 검색·저장 경로를 나눌 것.
    - ⚠️⚠️ **멘션 알림은 `/feed` 가 아니라 그 소식으로 보낸다**(`storyLink` → `/feed?story=<id>&comment=<id>`).
      그냥 `/feed` 면 눌러도 첫 화면이 뜰 뿐 왜 왔는지 알 수 없고, **나를 부른 사람을 내가 팔로우하지 않았으면
      그 글이 피드에 아예 없다**(ArtLink 로 불린 글은 운영자 피드에 더더욱 없다).
      그래서 `GET /stories/:id` 로 하나만 받아 화면 맨 위에 세운다 — **공개범위는 그대로 지키고** 못 보면 404.
      ⚠️ `GET /:id` 는 **라우트 맨 아래**에 둘 것 — 위로 올리면 `/feed` 가 `id='feed'` 로 걸려 404 가 난다.
    - 알림 `MENTION`. **자기 자신은 뺀다.** 댓글에서 글 주인을 부르면 `STORY_COMMENT` 와 겹치므로 멘션 알림은 건너뛴다(한 번에 두 통은 잔소리).
      ArtLink 는 운영자가 여럿일 수 있어 **전원**에게 간다.
- **하이라이트**(`StoryHighlight`) — 스토리를 주제별로 묶어 프로필에 영구 보존(인스타 하이라이트). 만드는 곳은 **ArtStory 맨 위 [+ 추가]**,
  담는 곳은 **내 소식 카드 오른쪽 아래 별**.
    - ⚠️⚠️ **커버는 첫 스토리만 보고 포기하면 안 된다.** 스토리는 글만 있어도 되므로(사진 0장) 맨 앞이 글뿐이면 커버가 비어
      이니셜로 떨어진다 — 뒤에 사진이 멀쩡히 있는데도(2026-09-04 신고). **사진이 나올 때까지 순서대로 훑는다**:
      지정 커버(`coverStoryId`) → 담은 순서 → 없으면 null. 서버가 `coverImage` 로 계산해 내려주고 **화면은 그걸 쓰기만 한다**
      (옛 코드는 *작품 사진*(`PortfolioImage`)에서 스토리 id 를 찾고 있었다 — 다른 테이블이라 무엇을 넣어도 영영 안 맞는다).
    - ⚠️ 하이라이트마다 쿼리를 돌리지 말 것(N+1) — 프로필을 열 때마다 도는 경로다. `storyIds` 를 모아 한 번에 받는다.
      **지운 스토리 id 는 `storyIds` 에 그대로 남으므로**(배열이라 FK 가 없다) 실제로 있는 것만 센다(`storyCount`).
    - **뷰어는 인스타 스토리 방식**(`components/shared/HighlightViewer.tsx`) — 전체화면·칸 나뉜 진행바·좌우 탭·5초 자동 넘김·누르면 멈춤.
      ⚠️ **한 칸은 스토리가 아니라 사진 한 장**이다(소식 하나에 사진 3장이면 칸 3개). 목록을 늘어놓으면 스토리가 아니라 게시판이다.
      ⚠️ 동그라미는 눌리게 생겼으므로 **반드시 열려야 한다** — 만들어 놓고 `onClick` 이 없어 눌러도 반응이 없었다.
    - 비공개 하이라이트는 주인 말고는 **404**(403 은 존재를 알려준다 — 규칙 23). 남의 하이라이트에도, 내 하이라이트에 남의 스토리도 담을 수 없다.
- **피드 새로고침**(ArtStory 우상단) — ⚠️ `invalidateQueries` 를 쓰지 말 것. 무한스크롤로 5쪽을 펼쳐 뒀으면
  **5쪽을 전부 다시 받는다**. 새로고침의 목적은 새 소식을 맨 위에서 보는 것이므로 `resetQueries` 로 1쪽부터 다시 시작한다.
- 회귀: `backend/src/__tests__/mention-highlight.test.ts`(36개) · `frontend/src/__tests__/mention.test.ts`(13개) ·
  `e2e/tests/50-feed-mention-highlight.spec.ts`. ⚠️ 그 e2e 는 예전에 "입력칸이 보이는가"만 봐서, 멘션이 **없는 API**를
  부르고 하이라이트에 `onClick` 이 없던 동안에도 **통과했다**. 보이는지가 아니라 눌러서 무슨 일이 나는지를 볼 것.

### 갤러리 리뷰에서 **별점을 없앴다** (2026-09-10, 사용자 요청)
- 리뷰(글·사진·익명)는 그대로. **점수만** 뺐다 — 작성 폼의 별 선택, 목록·상세·홈·찜목록의 별점 표시,
  갤러리 목록의 [별점 3점+/4점+ 필터]와 [별점순 정렬], 공모 목록의 [갤러리 별점 필터], SEO 설명까지 전부.
- ⚠️ **컬럼은 지우지 않았다.** `Review.rating` 은 nullable 로만 바꿨고(마이그레이션
  `20260910160000_review_rating_optional`), `Gallery.rating` 은 그 시점 값에서 **동결**된다.
  그 전에 쓰인 점수는 실제 사용자가 남긴 기록이라 되돌릴 수 없게 지울 이유가 없다.
- ⚠️⚠️ **`Gallery.rating` 을 다시 갱신하지 말 것.** 새 리뷰의 점수가 null 이라 계속 평균을 내면
  **옛 점수만 남은 표본의 평균**이 되어 실제와 점점 멀어진다. 그래서 `syncReviewCount` 는 개수만 센다.
- ⚠️⚠️ **리뷰 개수는 `_count: { _all: true }` 로 셀 것.** 옛 코드처럼 별점 컬럼으로 세면
  (`_count: { rating: true }`) **null 을 빼고 세므로**, 별점 없는 새 리뷰만 쌓인 갤러리가 '리뷰 0개' 로 보인다.
- ⚠️ 필터·정렬은 **400 으로 막지 않고 무시한다** — 옛 주소·북마크가 `?minRating=4` 를 달고 올 수 있다.
  막으면 멀쩡한 링크가 죽는다. 대신 화면에서 컨트롤을 없앴다.
- ⚠️⚠️ **되살아나기 아주 쉽다** — DB에 값이 남아 있고 목록 API 는 모델을 통째로 내려주므로,
  누가 `{gallery.rating}` 한 줄만 적으면 **몇 달 전 평균이 아무 경고 없이 화면에 뜬다**.
  타입에서 뺐지만 `as any` 한 번이면 지나간다. 그래서 `frontend/src/__tests__/noRatingUi.test.ts` 가
  **소스를 훑어** 감시한다(`retiredApis.test.ts` 와 같은 방식). 실제로 이 가드가
  `ExhibitionsPage` 에 남아 있던 갤러리 별점 필터를 잡았다.
- ⚠️ 별(Star) 아이콘 자체는 금지가 아니다 — 엽서 대표작·하이라이트·[이달의 갤러리] 메뉴가 쓴다.
  금지하는 건 **별점 값을 그리는 것**이다.
- 회귀: `backend/src/routes/__tests__/review.test.ts` · `gallery-extended.test.ts` ·
  `integration/data-integrity.test.ts` · `frontend/src/__tests__/noRatingUi.test.ts` ·
  `e2e/tests/16-review.spec.ts`·`09-search-filter.spec.ts`(별 선택 UI·별 아이콘이 **0개**인지 센다).

### [작가] 탭 — `/artists` (2026-09-10)
- Navbar 가운데 메뉴 **홈과 갤러리 사이**. 왼쪽에 작가 목록, 오른쪽에 작품 격자
  (`pages/ArtistsPage.tsx`, louisethewomen.org/members 참고).
- **작가 이름을 누르면 그 작가의 공개 홈페이지**(`/portfolio/:id`)로 간다.
  ⚠️ **격자를 거르지 않는다** — 눌렀을 때 할 일이 두 가지면 무엇이 일어날지 예측이 안 된다.
- 목록은 `GET /api/explore/artists` — **홈페이지에 작품이 한 장이라도 있는 작가만**. 가입만 한 계정까지
  실으면 목록이 회원 명부가 되고, 눌러 들어가면 **텅 빈 홈페이지**가 나온다. 탈퇴 작가는 뺀다.
  ⚠️⚠️ **명단은 '작가 탭에도'(`showInExplore`)를 보지 않는다** (2026-10-05 사용자 결정 — "작품에는 안 뜨더라도 명단에는 들어가야지").
  그 값은 오른쪽 **작품 격자**(탐색 피드)에 내보낼지만 정한다. 예전엔 명단도 그 값으로 걸러서, 새 작품의 기본이
  '홈페이지에만'(규칙 60)인 탓에 작품 2점과 홈페이지가 있는 작가(@beeen_2 '빈성은')가 ㅂ 칸에 아예 없었다
  (2026-10-02 복제본 기준 작품 있는 작가 47명 중 16명). 회귀: `explore-artists.test.ts` 「★★ 작품을 전부 '홈페이지에만' 둔 작가도 명단에는 있다」.
- ⚠️⚠️ **둘러보기(`/explore`)를 여기로 합쳤다** (2026-09-13 사용자 신고 → 통합).
  작품을 보는 화면이 **둘**인데 **제목이 둘 다 `ArtWorks`** 였다 — 홈 [모두 모아보기]는 `/explore` 로,
  [작가] 탭은 `/artists` 로 갔고, `/artists` 안의 [모두 모아보기]가 다시 `/explore` 로 보냈다.
  같은 이름의 화면이 아무 설명 없이 작가 목록이 사라지고 열 수가 바뀌고 [좋아요순]이 생기니
  **"왜 다르지?"** 가 된다.
    - 지금은 **작품 화면이 하나뿐**이다. 이 화면이 둘러보기가 갖고 있던 것을 전부 갖는다 —
      **무한스크롤(30장/쪽) · [좋아요순] · 기간 필터**.
    - ⚠️ **`/explore` 를 404 로 만들지 말 것** — `<Navigate to="/artists" replace />` 로 보낸다.
      옛 링크·북마크·마이페이지 빈 화면 안내가 그 주소를 들고 있다(혜택 페이지와 같은 방식).
      앱 안의 링크는 전부 `/artists` 로 바꿨다(홈 ArtWorks·MyPage 2곳·ArtStory·작가 홈페이지 뒤로가기).
    - ⚠️ **[모두 모아보기] 버튼은 이 화면에서 없앴다** — 여기가 끝이라 갈 곳이 없다. 되살리지 말 것.
      (홈 ArtWorks 섹션의 [모두 모아보기]는 그대로 — 거기서는 여기로 온다.)
    - ⚠️ **이름은 `ArtWorks` 그대로 둔다**(2026-09-13 사용자 지정). 화면이 하나가 됐으므로 더는 겹치지 않는다.
    - ⚠️ 정렬·기간·시드는 **쿼리 키에 넣을 것**(`['explore', sort, period, seed]`) — 빼면 [좋아요순]을
      눌러도 이미 받아 둔 랜덤 페이지가 그대로 남는다.
    - ⚠️ 무한스크롤 sentinel 은 **격자 밖**에 둘 것. 안에 두면 격자 칸 하나로 잡혀 마지막 줄에 빈 칸이
      생기고 그 칸 높이(aspect-square)만큼 미리 당겨진다.
    - 넓은 화면은 **4열**(`xl:grid-cols-4`) — 왼쪽 색인이 220px 을 먹어도 칸이 220px 이라 합치기 전
      둘러보기와 밀도가 같다(실측 1280·1440 둘 다 220px). 3열이면 칸이 300px 이라 훑기 화면이 성겨진다.
- **휴대폰·태블릿(1024px 미만)은 초성 한 줄 + 이름 창** (2026-11-15, 사용자가 목업에서 고른 B안 — `components/artists/InitialSheet.tsx`).
  예전엔 PC 의 왼쪽 목록(초성 15줄 + [모두 펼치기])이 작품 위에 그대로 쌓여 **첫 작품이 968px 아래**였다(복제본 390×844). 지금은 [ArtWorks · 작품 새로고침 · 좋아요순] 한 줄 →
  **초성 한 줄**(옆으로 민다, 상단바 64px 밑에 붙는다) → 작품(첫 작품 196px). 초성을 누르면 **아래에서 이름 창**(`role="dialog"` · Esc·앱 뒤로가기·바깥 누르기로 닫힘 ·
  창 안 초성 줄로 바꾼다 · 열린 동안 뒤 페이지 잠금 · 닫으면 연 단추로 포커스). 이름을 누르면 홈페이지(PC 목록과 같은 동작). PC 는 그대로다.
  ⚠️ 두 배치를 CSS 로 둘 다 그려 감추지 말 것 — `useMediaQuery('(min-width: 1024px)')` 로 하나만(같은 이름 링크가 두 벌이 된다).
  이름 옆 작은 그림은 **`GET /explore/artists` 의 `cover`** = 그 작가 홈페이지 첫 화면의 대표작(지정한 대표작 → 없으면 순서상 첫 작품, 남의·지운 번호는 무시).
  ⚠️ 프로필 사진(`avatar`)을 쓰지 말 것 — 대개 카카오 프로필 사진이라 홈페이지도 작가가 켜야 보여 준다(규칙 77). 쿼리는 작가 수와 무관하게 셋 이하(groupBy 의 `_min.order`).
  회귀: backend `explore-artists.test.ts` cover 5 · e2e `52` '휴대폰 — 초성 한 줄 + 이름 창' 2 · 하니스(세션 스크래치 `artists-b/check.cjs`, 크롬·사파리 엔진 × 5화면).
- **순서는 가나다순 + ㄱ/ㄴ/ㄷ 펼쳐보기** (2026-09-13 사용자 요청으로 랜덤에서 되돌림).
  왼쪽 목록이 전화번호부처럼 초성 칸으로 묶이고, 머리말을 누르면 그 칸이 접혔다 펴진다.
    - ⚠️⚠️ **정렬과 초성 판정을 갈라 놓지 말 것** — 둘 다 `backend/src/lib/hangulIndex.ts` 한 곳이 한다.
      서버가 **칸 순서 → 이름순**으로 정렬해 `initial` 을 함께 내려주고, 화면(`lib/artistIndex.ts`)은
      **이어진 같은 값끼리 묶기만** 한다. 화면이 따로 초성을 계산하거나 다시 정렬하면 규칙이 둘이 되어,
      한쪽만 고치는 순간 'ㄱ' 칸을 폈는데 'ㄴ' 이름이 나오거나 같은 칸이 목록에 두 번 뜬다
      (브라우저 `localeCompare` 가 Node 의 그것과 같다는 보장도 없다).
    - ⚠️ **정렬을 DB 에 맡기지 말 것.** Postgres 기본 콜레이션이 한글 자모 순서를 보장하지 않아
      서버 로케일에 따라 목록이 달라진다. 순서는 항상 라우트에서 정한다.
    - **칸은 14개 + `A–Z` + `#`.** 쌍자음은 홑자음 칸에 합친다 — 사전에 'ㄲ' 칸은 없고, 따로 두면
      '까치'를 찾으려고 'ㄱ' 을 폈다가 없어서 되돌아 나와야 한다. 라틴 문자는 대소문자를 한 칸에.
      ⚠️ 첫 글자를 `name[0]` 으로 떼지 말 것 — 이모지처럼 서로게이트 쌍인 글자는 반쪽만 잘린다.
      ⚠️ 색인은 **화면에 보이는 이름**(닉네임 우선) 기준이다. 본명으로 잡으면 칸과 표시가 어긋난다.
    - ⚠️ **처음에 펼쳐 둘지는 작가 수로 가른다**(`AUTO_EXPAND_MAX` 24). 적은데 접어 두면 이름 하나
      보려고 한 번 더 눌러야 하고, 많은데 펼쳐 두면 왼쪽 칸이 수천 px 이 되어 sticky 가 무너지고
      작품 격자가 한참 밀린다(실측 34명 펼침 = aside 908px, 모바일 1231px). 어느 쪽이든 사용자가 바꾼다.
    - ⚠️ 펼침 상태를 되잡는 effect 의 의존성을 **`groups` 객체로 두지 말 것** — 매 렌더 새 배열이라
      재조회 때마다 돌아서 사용자가 접어 둔 칸이 제멋대로 다시 펼쳐진다. 칸 구성 문자열로 판정한다.
    - ⚠️ 칸 머리말 글자 폭을 `w-7` 로 **못박지 말 것** — 한글 한 글자는 들어가도 `A–Z` 가 두 줄로
      꺾여 그 줄만 높이가 튄다. 하한(`min-w-7`)+`whitespace-nowrap`.
    - ⚠️ **칸마다 몇 명인지도, '작가 N명'도, '가나다순' 이라는 안내도 그리지 않는다**(2026-09-13 요청).
      펼치면 바로 보이는 것이라 적어 두면 잔소리이고, 220px 짜리 왼쪽 칸에서 글자만 늘어난다.
      왼쪽 칸에 남은 글자는 **칸 이름과 [모두 펼치기] 뿐**이다.
    - ⚠️ **[순서 바꾸기]는 없앴다**(랜덤 시절의 버튼). [작품 새로고침]은 그대로 — 작가 목록과 작품은
      여전히 별개 축이라, 작가를 훑던 중에 작품이 통째로 바뀌면 보던 자리를 잃는다.
    - ⚠️ `?seed=` 는 **받되 무시한다**. 400 으로 막으면 랜덤이던 사흘 동안 만들어진 링크·캐시가 죽는다.
- **작품 격자(랜덤)는 홈페이지를 채운 작가 먼저**(2026-10-06 사용자 결정) — 완성도 4항목(작품 3점 이상 · 모든 작품에 작품 정보 · 작가노트 · 약력)
  중 **3개 이상** 채운 작가의 작품을 앞 묶음에, 나머지를 뒤 묶음에 두고 각 묶음 안은 지금처럼 시드 랜덤 + 같은 작가 연속 방지(`explore.ts prioritizedShuffle`).
  **홈 ArtWorks(`/explore/highlight`)도 같은 함수**다. [좋아요순]은 그대로(보는 사람이 고른 정렬). 왼쪽 작가 명단(가나다순)도 그대로.
  판정은 서버 `lib/artistCompleteness.ts` — 작가가 보는 완성도(프론트 `lib/completeness.ts`)의 앞 네 칸과 **같은 규칙**이어야 한다
  ("채우면 위로 올라간다"고 말할 수 있으려면). ⚠️ 한쪽을 고치면 다른 쪽도. 다섯째 칸('작가 탭에도')은 격자에 나온 것 자체가 채운 것이라 뺐다.
  작품 수는 '홈페이지에만' 작품까지 센다. 2026-08-30 복제본 기준 격자 작가 31명 중 6명(작품 79/240점)이 앞 묶음 — 첫 쪽(30장)·홈 8칸이 그 작가들로 찬다.
  회귀: `explore-priority.test.ts`(10).
- ⚠️ **작품 수는 화면에 안 그린다**(2026-09-10 요청). 응답에는 `workCount` 가 남아 있다 —
  그 값(작품 수 — '홈페이지에만' 포함)이 0 이면 애초에 목록에 없어야 하므로 회귀 테스트가 그걸로 필터를 검증한다.
- ⚠️ **홈의 ArtWorks 섹션으로 보내지 말 것** — [홈]과 같은 주소가 되어 탭이 둘일 이유가 없어진다.
  홈 섹션은 맛보기로 그대로 두고, 여기가 본판이다(작품도 8장 → 24장).
- 회귀: `backend/src/lib/__tests__/hangulIndex.test.ts`(15개, 초성 판정 자체) ·
  `backend/src/__tests__/explore-artists.test.ts`(12개, 라우트가 그 규칙을 태우는지 + 같은 칸이
  **이어져** 있는지) · `frontend/src/__tests__/artistIndex.test.ts`(8개, 묶기·기본 펼침) ·
  `frontend/src/__tests__/navLinks.test.ts`(7개, **탭 경로에 실제 라우트가 있는지 App.tsx 를 대조**한다
  — 경로는 문자열이라 타입이 안 잡아 준다) · `e2e/tests/52-artists-tab.spec.ts`(8개, **눌러서 무슨
  일이 나는지**를 본다).
  통합 회귀는 `e2e/tests/31-home-artworks.spec.ts` 의 「둘러보기는 [작가] 탭으로 합쳐졌다」 묶음이
  본다(리다이렉트 · 제목 · 컨트롤 · 기간 필터).
  ⚠️ e2e 는 **한글 이름 작가를 따로 심는다**(`seedKoreanArtists`) — 시드 작가가 둘 다 'Artist N' 이라
  그대로 두면 `A–Z` 한 칸뿐이라 색인을 한 번도 검증하지 못한다. 같은 이유로 **[모두 접기] 버튼에
  기대지 말 것**: 칸이 하나면 그 버튼이 아예 렌더되지 않는다(실제로 그래서 한 번 실패했다).

### 공모 진행 범위 — 전시까지 / 공모만 (2026-09-10)
- 공고마다 어디까지 진행할지 고른다(`Exhibition.recruitOnly`, 마이그레이션 `20260910100000_exhibition_optional_gallery_and_recruit_only`).
    - **전시까지 진행**(기본, `false`) — 지원 → 수락 → 자료제출 → 전시 확정 → 전시 종료 → 판매·정산. 지금까지의 동작 그대로.
    - **공모만 진행**(`true`) — **수락에서 끝**. 자료제출·확정·종료·판매·정산 단계가 아예 없다.
- 판정은 **`backend/src/lib/exhibitionStage.ts` 한 곳**에서만 한다(`assertFullExhibition` / `hasExhibitionStages`).
- ⚠️⚠️ **화면에서 버튼만 감추면 안 된다 — 서버가 400 으로 막는다.** 옛 알림·주소로 그대로 들어오면
  공모만 하기로 한 공고에 자료제출·정산 데이터가 생기고, 갤러리는 그런 걸 만든 적이 없으니 아무도 안 본다.
  **작가만 자료를 내고 기다리는, 에러 없이 조용히 어긋나는 상태**가 된다.
  막는 곳: `operation.ts` 의 `getStageAccess`(자료제출·정산 라우트 17곳) · `PATCH /:id/lifecycle` 의 확정·종료 ·
  `PATCH /exhibitions/:id/submission-deadline`.
- ⚠️ **`lifecycle` 라우트를 통째로 막지 말 것** — **모집마감은 공모만 진행하는 공고에도 필요하다**. 없는 건 그 뒤뿐이다.
  운영 공지(`/notices`)와 접근정보(`/access`)도 그대로 열어 둔다(수락 작가에게 안내할 일이 있다).
- ⚠️ **`recruitOnly` 일 때 `access.confirmed` 를 믿지 말 것.** 서버가 전시 시작일 경과로 **자동 true** 를 준다
  (`computeConfirmed`). 그대로 그리면 있지도 않은 '전시 확정' 이 화면에 뜬다 —
  진행 띠·할 일(`lib/flowLabels.ts flowStrip`·`galleryNextTask`·`artistNextTask`)과 공모 화면의 탭이 모두 `recruitOnly` 를 먼저 본다(2026-11-20, 규칙 88).
- ⚠️ **뒷 단계 쿼리를 끄는 것도 잊지 말 것**(`OperationPage` 의 `enabled: … && !recruitOnly`). 화면만 감추고
  쿼리를 두면 서버가 400 을 주고 화면엔 이유 없는 에러만 남는다.
- ⚠️ 자료제출 마감일은 **받지도 저장하지도 않는다**(항상 null). 보내와도 무시한다 — 없는 단계의 기한이
  작가 화면에 뜨면 안 된다. 등록 폼도 칸을 **비활성이 아니라 아예 없앤다**(회색으로 남기면 "왜 못 쓰지" 를 묻게 된다).
- ⚠️⚠️ **전시 시작·종료일도 같다** (2026-09-19 사용자 지적 → `Exhibition.exhibitDate` **nullable**, 마이그레이션 `20260919120000_exhibit_date_optional`).
  공모만 진행하면 전시가 없는데 폼이 전시 일자를 필수로 받고 있었다. 지금은 `withStageRules` 가 `recruitOnly` 가 아닐 때만
  `exhibitDate` 를 요구하고, `recruitOnly` 면 보내와도 **저장하지 않는다**(있는 척하면 상세에 '전시 기간'이 뜬다). 두 등록 폼은
  칸을 없애고 토글 때 값을 비운다. **읽는 쪽은 전부 `exhibitDate` 가 null 일 수 있다고 봐야 한다** — 프론트 타입이 `string | null`
  이라 tsc 가 잡지만 백엔드는 `as any` 가 많다(`grep exhibitDate`). 상세는 줄을 안 그리고, 갤러리 페이지의 '지난 공모' 판정은
  `exhibitDate ?? deadline`. 회귀는 `exhibition-recruit-only.test.ts` 「전시 일자를 받지 않는다」 4개.
  ⚠️ 아트링크 주최 등록(`POST /hosted`)에도 `withStageRules` 를 씌웠다 — 그 전엔 갤러리용에만 있어 스키마 주석과 어긋났다.
- ⚠️ 정산 재촉 스윕(`lib/settlementReminder.ts`)의 후보에서 `recruitOnly: false` 로 거를 것 — 없는 일을 하라는 재촉이 된다.
- 고르는 칸은 **`components/shared/ExhibitionScopePicker.tsx` 하나**를 갤러리 폼과 아트링크 주최 폼이 같이 쓴다.
  ⚠️ **고르면 무엇이 사라지는지 적어 줄 것** — 이름만 봐서는 자료제출·정산이 통째로 없어지는 선택인 줄 모른다.
- 회귀: `backend/src/__tests__/exhibition-recruit-only.test.ts`(25개) · `admin-hosted-exhibition.test.ts`(46개) ·
  `frontend/src/__tests__/myExhibitions.test.ts` · `e2e/tests/51-exhibition-scope-and-hostless.spec.ts`(4개, **폼으로 만들고
  payload 를 가로채 확인**한다 — 화면과 서버가 다른 이름을 쓰는 사고가 이 저장소에서 반복됐다).

### 홈 레이아웃 (2026-08-29, 순서는 2026-09-05 갱신)
- **휴대폰·앱(768px 미만)은 배너 아래가 탭 한 줄**(2026-11-14 사용자 결정 — 칸이 세로로 이어져 휴대폰 홈이 3,225px·화면 3.8장이었다. 바꾼 뒤 1,300~1,400px).
  `components/home/HomeTabs.tsx`, 규칙은 `lib/homeTabs.ts`. 순서 **ArtWorks · ArtStory · 인기글 · 마감임박 공모**(사용자 지정), 처음은 ArtWorks.
  **진행중인 전시·주목할 갤러리는 '일단' 탭에서 뺐다**(사용자 결정 — PC 홈에는 그대로). 탭 줄은 다른 페이지와 같은 `PageTabBar`(상단바 아래 sticky). 아래 PC 설명은 768px 이상이다.
  - 칸 제목이 곧 탭 이름 — 칸 안의 제목 줄은 빼고 제목 옆 단추만 칸 맨 위 오른쪽에(`HomeTabHead`, 각 칸의 `bare`). 링크 이름은 [전체 보기] 하나로.
  - **ArtStory 칸은 카드 두 줄**(`StoryRail rows={2}`, 사용자 지적 "한 줄이면 밑이 허하다") — 순서는 위→아래→다음 칸(새 소식이 첫 화면 왼쪽에 모인다), 두 줄이 함께 옆으로 밀린다.
    칸 폭은 **화면 폭에 맞춰 2.8칸이 보이게**(118~140px, `TWO_ROW_COLS`) — 셋째 칸이 늘 16~38px 잘려 보여 옆으로 더 있다는 걸 알린다.
    ⚠️ 고정 폭(124px)으로 두지 말 것 — 412px 앱 화면에서 셋째 칸이 5px 만 잘려 '여기가 끝'처럼 보였다. 비율은 2:3(PC 카드는 3:5) — 3:5 면 넓은 폰에서 두 줄이 첫 화면을 넘는다.
    실측: 360·390·412·430 폭 모두 두 줄이 첫 화면(하단 탭바 위)에 든다. PC 는 3:5 한 줄 그대로(`rows` 기본 1).
    ⚠️ **마우스로 볼 땐 두 줄에도 양옆 화살표**(`pointer-fine:grid`, 두 칸씩) — 좁은 PC 창은 휴대폰 화면이 되는데 화살표가 PC(`md:grid`)에만 있어 옆으로 넘길 방법이 없었다
    (사용자: "웹에서 ArtStory 옆으로 어케 넘김"). 손가락 화면엔 화살표가 없다(밀면 된다).
  - ⚠️ 칸은 **모두 띄워 두고 고른 칸만 보인다**(`hidden`). 탭마다 다시 띄우면 ArtWorks 가 새 시드로 다른 작품을 받아 오고 소식 줄이 보던 자리를 잃는다. 숨긴 칸의 사진은 lazy 라 보일 때 받는다.
  - ⚠️ 빈 칸은 탭도 없다 — 칸이 `onEmpty` 로 **그리기 전에**(useLayoutEffect) 알린다. 빌 수 있는 칸(마감임박 공모)은 내용이 있다고 알려 온 **뒤에야** 탭이 생긴다
    (나타났다 사라지는 탭이 없게). 늘 있는 칸(작품·소식·인기글)은 비었다고 알려 오기 전까지 보인다. HomeTabs 에서 데이터를 또 불러 판정하지 말 것 — '비었다'의 규칙이 두 곳이 된다.
  - 고른 탭은 **주소가 아니라 그 기록의 state(`homeTab`)에 replace** — 다른 화면에 갔다 뒤로 오면 그 탭, 로고·하단 [홈]으로 새로 열면 첫 탭. 주소가 `/` 그대로라
    공유 주소·비회원 통계(경로 + `?tab=`)가 갈라지지 않는다. 소식 올리기에서 돌아와도(뒤로) [ArtStory] 탭 그대로다.
  - 내린 채로 탭을 바꾸면 새 칸은 탭 줄 바로 아래부터. ⚠️ 그 스크롤은 칸을 바꾼 **뒤**(useLayoutEffect)에 놓을 것 — 바꾸기 전에 놓았더니 크롬의 scroll anchoring 이
    칸이 바뀌는 순간 5~6px 을 다시 옮겨 새 칸 윗부분이 탭 줄 밑에 깔렸다(사파리는 그 기능이 없어 멀쩡했다). 칸 높이는 최소 '탭 줄 아래 보이는 높이'
    (100svh − 상단바 64 − 탭 줄 45 − 하단 탭바) — 짧은 칸으로 바꿔도 화면이 끌려 올라가거나 회사 정보가 올라오지 않는다.
  - ⚠️ 휴대폰·PC 를 CSS 로 둘 다 그려 놓고 감추지 말 것(`useMediaQuery(HOME_TABS_MEDIA)` 로 하나만) — 칸이 두 벌 떠서 ArtWorks 가 시드 둘로 두 번 받아 온다.
  - ⚠️ E2E 는 휴대폰(Pixel 7)이라 홈 칸을 **제목(h2)으로 찾지 말 것** — `home-panel-<id>` 칸이나 `tab` 으로(26·31·36·80 을 고쳤다). 회귀 `homeTabs.test.ts`(18) · e2e `81-home-tabs.spec.ts`(8) ·
    하니스(세션 스크래치, 크롬+사파리 엔진 × 390·360 × 35 확인).
- PC: 배너(HeroSlider) → ArtWorks → ArtStory 줄(2026-11-19 사용자 요청으로 맞바꿈 — 11-14~18 은 ArtStory 가 위) → **아래 칸들을 한 격자에 흘려 넣는다**: [인기글 · 마감임박 공모] → [진행중인 전시 · 주목할 갤러리] (2026-11-14, `data-testid="home-widgets"`).
  ⚠️⚠️ 줄마다 짝을 못박지 말 것 — 칸은 보여 줄 게 없으면 `null` 이라(실서버: 진행중인 전시 0 · 주목할 갤러리 0) [인기글 | 진행중인 전시] 로 묶어 두면 **인기글 옆 반쪽이 통째로 빈다**(사용자 지적).
  한 격자면 빈 칸이 자리를 안 차지하고, 혼자 남은 마지막 칸은 두 칸 폭(`md:[&>*:last-child:nth-child(odd)]:col-span-2`). 칸을 div 로 감싸지 말 것(null 이어도 빈 div 가 자리를 먹는다).
  ⚠️ **로컬 복제본이 오래된 데이터면 홈 아래 칸이 거의 다 빈다**(2026-11-14 까지의 9월 복제본: 모집 중 공고 0 · 진행중인 전시 0 · 주목할 갤러리 0, 배너 사진은 실서버에서 지워져 404 — 2026-11-15 실서버 덤프로 갈아끼운 뒤엔 모집 중 공고 12) —
  칸이 숨어 인기글이 혼자 한 줄을 쓴다('마감임박을 없앴냐'는 오해가 실제로 나왔다). 실서버처럼 보려면 `cd backend && DATABASE_URL=<로컬 DB> npx tsx scripts/seed-home-demo.ts`
  (가상 갤러리 계정으로 가상 갤러리 3 = 주목할 갤러리 · 모집 중 공고 4(마감 D-1·3·6·12) · 진행 중 전시 3 · 예시 배너 1, 사진 없는 원래 배너는 잠깐 치운다 — `--clean` 이 같은 번호·같은 값으로 되살린다).
  ⚠️ 2026-08-27~09-04 는 **작품이 맨 위**였다(아래 '홈 구성' 항목 참고). 2026-09-05 사용자 요청으로 배너를 맨 위로 되돌렸다.
  ⚠️ 배너가 맨 위일 땐 **위쪽 테두리를 두지 말 것** — Navbar 가 이미 `border-b` 라 선이 두 줄로 보인다(`border-y` → `border-b`).
  ⚠️ ArtWorks 는 **공개 작품이 0점이면 `null` 을 돌려준다** — 감싼 `<section>` 의 `py` 만 남아 빈 띠가 된다.
  로컬에서 배너 아래가 휑하면 레이아웃이 아니라 **데이터**를 먼저 볼 것(`GET /api/explore/highlight` 가 `images:[]`).
- 진행중인 전시(`OngoingShows`) = `/shows?showStatus=ongoing` + `getShowStatus==='ongoing'`. 마감임박 공모(`ClosingSoonExhibitions`) = `/exhibitions?scope=open`(이미 마감일 오름차순)에서 dday≥0 앞부터. 둘 다 좁은 레일, 썸네일은 `Thumb`.
- **히어로 배너**(`HeroSlider`, 스크롤-스냅 슬라이딩): 자동 전환 **10초**, 슬라이드 애니메이션 rAF 900ms ease-in-out(브라우저 smooth 는 속도를 못 정한다). 좌우 화살표는 호버 때만 또렷이. (가로 split-flap 플립을 시도했다가 **롤백** — 슬라이딩이 낫다는 판단, 2026-08-29)
    - ⚠️⚠️ **배너 사진을 자르지 말 것** (2026-09-10 수정). 예전엔 틀을 `aspect-[4/3] sm:aspect-[16/9]` 로 못박고
      `object-cover` 라, 창이 좁아지면 사진이 잘렸다 — 실서버 배너가 2000×667(**3:1**)인데 모바일 틀이 4/3(1.33)이라
      **가로의 56% 가 잘려 나갔다**(실측: 375px 에서 보이는 건 **44%**). 창을 줄이면 사진도 같이 **작아져야** 한다.
      지금은 `<img>` 의 `naturalWidth/Height` 를 재서 **틀의 `aspectRatio` 를 사진 비율에 맞추고** `object-contain` 을 쓴다.
      ⚠️ 슬라이드는 트랙 하나를 공유하므로 높이도 하나다 — **가장 세로로 긴 사진**(비율 최소)에 맞추고 [1.2, 3.4] 로 묶는다
      (세로 사진 한 장 때문에 배너가 화면을 삼키면 안 된다). 남는 자리는 띠 배경색(dominant color)이 먹는다.
    - ⚠️⚠️ **얇은 배너에는 글씨를 사진 위에 얹지 말 것.** 안 자르게 되니 3:1 배너는 375px 화면에서 높이가 **125px** 다.
      거기에 흰 제목을 얹으면 배너가 이미 갖고 있는 디자인·글씨와 겹쳐 둘 다 안 읽힌다(2026-08-15 에 하단
      그래디언트를 뺀 것과 같은 이유). 띠 높이를 `ResizeObserver` 로 재서 **200px 미만이면** 제목·바로가기·인디케이터를
      **사진 아래 띠 색 위로** 내린다. ⚠️ 화면 폭이 아니라 **실제 높이**로 판정할 것 — 같은 폭이라도 비율에 따라 높이가 다르다.
    - 데스크톱에서 흰 배너 위 흰 제목이 잘 안 읽히는 건 **이 변경 전부터 있던 일**이다(배너 이미지가 밝으면 늘 그랬다).
      배너에 이미 제목이 들어 있으면 등록할 때 제목 칸을 비우는 게 낫다.
- **광고 슬롯**(`AdBanner`, `routes/ad.ts`, `AdSlot`): Admin 이 [광고 관리] 탭에서 등록. 사이드바 **로그아웃 아래**에 활성 배너 1개(position 순). 이미지·링크는 우리 저장소·안전 스킴만. 우상단 'AD' 라벨.
- **커뮤니티·스토리 이미지는 `Thumb`** 로 — 목록 t240 / 상세·피드 t800. 업로드(`/upload/image`)가 두 썸네일을 함께 생성하므로 추가 작업 없음.
- **작가 약력도 `text-justify`**(양쪽맞춤) — 작가노트와 동일(`HomepageView`).
- **방명록 discoverability**: 작가 홈페이지 **[방명록] 탭**(글 수 표시, 규칙 56). 예전의 헤더 [방명록] 버튼(→ `#guestbook` 스크롤)은 탭과 겹쳐 2026-09-25 에 없앴다.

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
33. **메시지 신고 — 2026-11-19 해결(규칙 87)** — 2026-08-28 대화 개편 뒤로 신고가 화면에서 끊겨 있었다(옛 `routes/report.ts` 는 옛 `Message` 만 받았고
    말풍선에 신고 버튼이 없었다). 지금은 ArtTalk 신고(`POST /chats/:id/report` → `ChatReport`, 관리자 `GET/PATCH /chat-reports`)가 따로 있고,
    옛 쪽지 신고 라우트·[신고 관리]의 옛 구역(`ReportManageSection`)은 화면에서 뗐다(라우트·표는 남아 있다 — 화면은 `/reports` 를 부르지 않는다, `retiredApis.test.ts`).
    e2e `04-report-moderation.spec.ts` 가 말풍선 → 신고 → 관리자 처리까지 본다.
34. **테스트 픽스처의 공모 등록은 `exhibitionDates()`/`createExhibition()` 으로만** (`e2e/lib/helpers.ts`) —
    2026-08-19 에 `submissionDeadline` 이 필수가 됐는데(지원마감 < 자료제출 < 전시시작 순서까지 검사) 픽스처들이 그걸 안 보내
    **공모 생성이 전부 400** 이 났고, 그 뒤의 지원·수락·운영·정산이 줄줄이 실패했다(2026-08-28: 30여 개).
    필수 필드가 또 늘면 이 헬퍼 한 곳만 고치면 된다.
35. **마이페이지 탭을 라벨로 클릭하지 말 것** — 같은 라벨이 이제 **세 곳**에 있다(Navbar [메뉴]·본문 가로 탭바·우측 사이드바).
    `getByText('내 갤러리').first()` 는 보이는지 따지지 않아 모바일에서 `hidden lg:block` 인 사이드바를 집어 타임아웃 난다.
    `openMyPageTab(page, label, role)` 을 쓸 것. **역할마다 라벨의 뜻이 다르다** — '내 전시'는 작가에게 `applications`,
    갤러리에게 `my-shows` 다.

36. **ArtLook 장면(Scene) 모드 — 액자를 그리지 말고 사진에서 가져올 것** (2026-08-30, `public/artlook/scene.js`)
    예전 방식의 한계가 셋이었다. ①액자를 Canvas 그라디언트로 **그려서** CG 티가 났다
    ②벽은 사진인데 작품만 축정렬 사각형이라 비스듬한 방에서 떠 보였다 ③그림자가 곱연산 얼룩 하나였다.
    장면 모드는 **Flux 로 사전 생성한 "빈 액자가 걸린 방" 사진**의 구멍에 원본을 **원근 워프**해 끼운다.
    ⚠️ **작품 픽셀은 워프+합성만 한다** — 생성 모델이 작품을 다시 그리지 않는다(원본 보존).
    ⚠️ **`contain` 만 쓰고 남는 자리는 매트(대지)가 먹는다** — 18번(자르지도 늘리지도 말 것)이 여기에도 적용된다.
    - **원근은 WebGL2 프래그먼트 셰이더의 역호모그래피로.** Canvas2D `setTransform` 은 **아핀**이라 원근이 안 되고,
      삼각형 둘로 쪼개 그리면 대각선에서 텍스처가 꺾인다(원근보정 없음). 밉맵+이방성 필터 필수(구멍은 판보다 작아 축소가 일어난다).
      WebGL2 가 없으면 `supported()` 가 false → **토글 자체를 감춘다**(빈 탭은 고장으로 보인다). 기본 벽이 폴백.
    - ⚠️ **액자를 다 그린 뒤 벽 위에 얹지 말 것 — 액자째로 엔진에 통과시킨다.**
      절차적 액자(`buildFramedCore`)는 늘 좌상단 고정광으로 칠해져 있어서, 어둡고 따뜻한 방에
      그냥 얹으면 **혼자 노랗게 떠 스티커처럼 보인다**(2026-08-30 A/B 실측). 판(insert)에 액자를
      포함시키면 액자도 벽 명암·방 색·그레인·원근을 함께 받아 자연스럽게 앉는다.
      즉 문제는 '절차적으로 그렸다'가 아니라 **빛이 방과 안 맞았다**는 것 — 사진 액자라도 마찬가지다.
      사진에 이미 액자가 있는 장면(`opening`)에는 우리 액자를 겹치지 않는다(`sc.frameless` 로 판정).
      액자를 통과시킬 땐 매트·캔버스결을 다시 입히지 않는다(액자가 이미 갖고 있다).
    - ⚠️ **입체(두께)가 없으면 무엇을 해도 '벽에 인쇄한 그림'이다** (2026-08-30, 경쟁사 결과물 확대 분석).
      FrameIt 샘플을 확대하면 갤러리랩 캔버스의 **감싸진 옆면**과 액자의 **바깥 측면**이 원근으로 보인다.
      우리는 납작한 링 하나였다. `boxFaces()` 가 작품을 **벽에서 떠 있는 상자**로 보고
      뒷면(벽)·앞면(두께만큼 앞)·보이는 옆면을 만든다. 옆면 텍스처는 `edgeStrip()` 으로
      **판의 가장자리 픽셀 띠**를 뽑아 쓴다(갤러리랩은 실제로 그림이 모서리를 감싸므로 물리적으로 맞다).
      셋을 반드시 함께 둘 것 — ①앞→벽 방향 어두워지는 낙차 ②앞면·옆면 경계의 얇은 그늘 선
      ③2겹 그림자(넓은 투영 + 좁은 접지). 하나만 빠져도 종잇장처럼 보인다.
      ⚠️ `edgeStrip` 은 **맨 바깥 몇 px 을 건너뛴다**(`inset`) — 액자 앞면의 어두운 외곽선을 그대로
      뽑으면 옆면이 새까매져 '검은 틈'이 된다(샴페인 플로터에서 드러났다).
      ⚠️⚠️ **액자에는 3D 옆면을 만들지 말 것** (`depth:0`). 액자는 거의 정면으로 보이고 측면은
      나무 한 줄이라, 가장자리 픽셀을 문질러 옆면을 만들면 **액자 옆으로 그림이 번져 나온다**
      (2026-08-30 신고). 경쟁사도 액자는 정면 + 그림자만 쓴다. 옆면은 **캔버스 랩**(액자 없음)에서만.
      액자의 두께감은 ①단면 명암 ②그림자 ③**플로터 갭의 안쪽 벽**이 만든다 —
      갭을 검게 칠하면 액자가 아니라 잘라낸 구멍처럼 보인다. 앞이 밝고 안쪽이 그늘진
      **오목면**으로 그릴 것(`drawFloaterTray`).
    - **매트(대지)는 모든 평면 액자에서 고를 수 있다** (`state.matWidth` 0/5%/10% + 매트색 5종).
      경쟁사(FrameIt) 예시 4개 중 3개가 넓은 흰 매트를 쓴다 — '고급스럽다'는 인상의 큰 부분이 여기서 온다.
      예전엔 '화이트 매트' 스타일에서만 나왔다. **플로터·캔버스랩에서는 줄째로 감춘다**(`updateMatRow`) —
      플로터는 갭이 그 역할을 하므로 겹치면 액자가 두 겹으로 보인다.
      화면 구성은 경쟁사와 같은 **Frame / Mat / Effect** 세 축으로 맞췄다.
    - **사진 액자(`kind:'photo'`)가 최상위 품질이다** (2026-08-30). GPT 로 뽑은 *정면·빈 회색·흰 배경*
      액자 사진에서 바깥/개구부 사각형을 검출해 **개구부가 투명한 알파 PNG** 로 자르고,
      **9-slice**(네 모서리는 원본 비율 유지, 네 변만 늘림)로 그린다. 추출은
      `frontend/scripts/extract-photo-frames.py`(원본은 `gptsamplecase/`, **파일명에 재질 이름**을 넣을 것).
      ⚠️ **9-slice 안에서 배율을 다시 계산하지 말 것** — 호출부가 이미 그 두께로 캔버스를 잡아 놨다.
         따로 계산하면 액자가 작품을 덮거나 살과 캔버스 사이에 틈이 생긴다(실제 버그).
      ⚠️ **잘라낼 때 바깥 2px 을 깎을 것**(`E=2`) — 흰 배경에서 오려낸 가장자리는 흰색과 섞여 있어
         어두운 벽에서 **액자 둘레에 흰 테**가 뜬다.
      ⚠️ **흰 액자는 배경(254,255,255)과 차이가 10 남짓**이라 임계값을 크게 잡으면 액자를 배경으로
         오인해 엉뚱한 곳을 바깥 경계로 잡는다. `min<=250` + 연속 4px 로 판정.
    - ⚠️ **액자는 '부드러운 리본'이 아니라 평면 세 개가 각을 이룬 막대다** (`PLANE`/`planeShade`).
      ①바깥면(위·바깥을 향함) ②앞면(정면) ③안쪽 사면(작품으로 내려감). **각 면은 평평하고 경계는
      또렷해야** 한다 — 부드러운 그라디언트로 이으면 인쇄한 띠로 보인다(경쟁사와 같은 배율로
      모서리를 확대해 비교한 결과, 이게 결정적 차이였다. 2026-08-30).
      면 밝기는 광원(좌상단) 기준: 윗변 바깥면은 위를 향해 가장 밝고 안쪽 사면은 그늘, 아랫변은 반대.
      면 경계에 얇은 아리스 선(밝은 선/어두운 선)을 그어야 '깎은 각'이 생긴다.
    - ⚠️ **액자 텍스처를 밴드에 통째로 욱여넣지 말 것** (`drawTextureSide`, index.html).
      1200px 나뭇결 사진을 폭 13~70px 밴드에 `drawImage(...,0,0,W,b)` 로 밀어 넣어 **17~60배 압축**했다.
      결이 사라지고 색만 남은 띠가 되는데 이게 "액자가 납작하다"의 정체였다(2026-08-30 FrameIt 확대 비교).
      **텍스처에서 작은 조각만 잘라 밴드에 맞추고(=결을 확대) 좌우 반전 타일링**한 뒤,
      그 위에 **밴드 폭 기준 절차적 결**을 얹는다 — 판은 화면까지 2~3배 더 축소되므로
      사진 결만으로는 또 사라진다.
      액자 두께도 함께 키웠다(`state.frame` 0.03→0.051, K≈1.46). 경쟁사는 작품 짧은 변의 3.5~6%인데
      우리는 1.5~2.4%라 프로파일이 보일 여지가 없었다. 대신 **플로터 갭(`gap`)은 얇게** 유지할 것 —
      두께와 함께 커지면 검은 띠가 작품을 둘러싼다.
    - ⚠️ **벽 기준 밝기(`wallRef`)는 실제 벽을 샘플링해 구할 것.** 고정값으로 두면
      **흰 벽에서 작품이 통째로 밝아져 뿌예진다**(화이트 브릭 1.18배 부양, 실측).
      `region` 장면엔 `opening` 이 없으므로 `scene.region || scene.opening` 으로 샘플할 것 —
      예전엔 undefined 라 항상 기본값 0.5 로 떨어졌다.
    - ⚠️ **벽 명암은 반드시 흐린 밉맵 단계(`textureLod`, 기본 5)로 읽을 것** — 원본 해상도로 읽으면
      **벽돌·돌 무늬가 작품 위에 그대로 찍힌다**. 우리가 원하는 건 넓은 조명 낙차지 벽의 표면 무늬가 아니다.
    - ⚠️ **[기본 벽]과 [장면]으로 나누지 말 것** (2026-08-30). 예전엔 기본 벽이 옛 평면 합성 경로를
      그대로 쓰고 장면만 새 엔진을 타서, **정작 대부분이 보는 기본 벽이 훨씬 나빴다**.
      지금은 `scenes.json` 15개가 벽 목록을 **대체**하고 토글은 감춘다. 옛 경로는
      **WebGL2 가 없을 때의 폴백**으로만 남는다(그때만 `#walls` 가 보인다).
    - ⚠️ **자동 프레이밍은 사용자 조절(휠·드래그)에 반응하면 안 된다.** 조절 후 배치로 배율을
      다시 정하면 **휠로 작품을 키울 때 배경이 거꾸로 줄어든다**("배경이 같이 움직인다" 신고).
      중립 배치(`solve(fit, null)`)로 배율을 정한 뒤 사용자 조절을 얹는다.
    - ⚠️ **판(insert) 해상도 상한은 비율을 지켜서 걸 것.** 가로·세로에 각각 `min(cap, …)` 을 걸면
      큰 작품에서 한쪽만 잘려 판이 정사각형이 되고, 작품이 contain 되어 생긴 검은 여백이
      **옆면 텍스처로도 뽑혀 작품 오른쪽에 검은 막대가 붙는다**(휠로 키우면 나타남).
    - **장면은 '평평한 매크로 벽 텍스처'가 인테리어 렌더보다 훨씬 잘 먹는다.** 경쟁사(FrameIt)도 전부 그것이다 —
      벽돌·스투코·콘크리트를 정면에서 크게 찍은 사진. 조명이 단순해 합성이 자연스럽고, 작품이 화면을 크게 차지한다.
      우리 `wall01~10`(2600×2600)이 정확히 그 종류라 12개 장면 중 10개가 이것이다.
    - **"붙여넣은 티"의 최대 원인은 벽 명암 불일치다.** 셰이더가 장면사진의 같은 자리 밝기를 읽어 작품에 곱한다(`wallAmt`).
      스포트라이트 낙차·창빛이 작품 위로 이어지지 않으면 작품만 균일하게 떠 보인다. 그레인도 맞춘다.
    - **Flux 장면은 액자 속을 '균일한 빈 회색 캔버스'로 생성할 것** — 그 명암이 곧 **액자 그림자 + 그 방의 조명**이라
      그대로 뽑아 `occlusion`(multiply)으로 쓰면 절차적 흉내와 달리 방의 실제 빛과 어긋나지 않는다.
      액자 속에 그림이 생긴 생성물은 **버린다**(가장 흔한 실패). 장면 JSON 형식은 `scenes/scenes.json` 의 `_readme`.
    - **크기는 '실제 크기' 하나뿐이다** (2026-08-31 사용자 요청으로 단일화). `sizeText`(→`parseSizeCm`)를
      **압축 없이** 벽 대비 실제 비율로 건다 — 30호와 100호가 같은 방에서 정말로 다르게 보인다.
      실측(흰 벽돌, 163×154cm 벽): 4호 5.7% · 10호 14.8% · 30호 43.6% · 100호 44%(영역 상한).
      실내 장면은 확대 여유가 적어 더 작다(갤러리 살롱 4호 1.4%).
      ⚠️ **`sizeMode` 토글도, '실제 크기입니다' 안내문도 없앴다** — 고를 게 없는데 상태를 설명하면
      잔소리다. 남긴 안내는 둘: ①치수 미입력 안내 ②장면 자리보다 커서 줄여 걸었다는 경고(둘 다 행동 가능).
      ⚠️ **작아 보이는 문제는 크기를 부풀려 풀지 말 것** — 카메라를 당겨서(자동 프레이밍) 푼다.
      그래서 `placeInRegion` 의 `gain` 은 **실치수를 아는 작품엔 적용하지 않는다**(`trueScale` 로 판정).
      **`MyPage` 가 `sizeText` 를 안 넘기면 이 기능이 조용히 죽는다**(기본 채움 비율로 앉아 티가 안 난다).
    - ⚠️ **장면 사진을 원본 해상도 이상으로 늘리지 말 것** — 1254px 사진을 2600px 로 뽑으면 2.1배 확대라
      벽 질감이 뭉개진다('확대하면 깨진다'의 원인). `compose()` 가 출력 긴 변을 **장면 원본 크기로 상한**하고,
      자동 프레이밍의 확대도 `maxSrcScale`(1.15배)로 막는다. SNS 는 1080 이면 충분하다.
    - **출력 비율 기본은 1:1, '원본'은 없앴다** — 결과물이 SNS 홍보 이미지라서다. 작품 비율은 액자 안에서 이미 지켜진다.
    - **작품이 없으면 데모 작품(`demo/*.jpg`)을 띄운다** — 예전엔 '불러온 작품이 없습니다' 한 줄만 남아
      아무것도 못 해 보고 나갔다. 데모 그림은 절차적으로 그린 것이라 개인정보가 아니다.
      ⚠️ **실제 가입자 작품(`backend/uploads`)을 `public/` 으로 옮기지 말 것** — 배포물에 개인정보가 들어간다.
    - 자리는 둘 중 하나. **`opening`**(사진에 액자가 있다 — 구멍 4점, 매트가 비율차를 먹는다) /
      **`region`**(액자 없이 캔버스만 — 작품 비율 그대로). ⚠️ `opening` 은 액자가 고정이라 **드래그·휠을 막는다**
      (움직이면 액자 밖으로 삐져나온다). `adjTarget()` 이 null 을 돌려 판정한다.
    - **전경(`foreground`) 레이어는 반드시 워프·오버레이 다음에** 그린다 — 순서가 바뀌면 가리는 게 아니라 가려진다.
      화분·의자가 작품 앞을 지나가면 깊이감이 즉시 생긴다(경쟁사 Frameit 의 간판 기능).
    - 회귀: `frontend/src/__tests__/artlookScene.test.ts`(호모그래피 정확도·실치수·비율 보존·파서·WebGL 없는 폴백).
      **WebGL 이 필요한 부분은 jsdom 에서 못 돈다** — 실제 픽셀 검사는 브라우저 하니스로 따로 돌린다.

37. **ArtLook 화질은 눈이 아니라 지표로 지킨다** (2026-08-30, `scratchpad/vt/`, 사용법은 그 안 README)
    "비슷해 보인다"로 두 번 잘못 판단했다. 이제 FrameIt 결과물을 골든으로 고정해 두고
    **같은 코드로 재서** 임계 안에 있는지 본다(`node render.mjs && python run.py`).
    액자 렌더를 건드리면 **`--vs` 로 이전 기록과 대조**할 것. 임계값은 레퍼런스 실측에서
    나왔으니 **통과시키려고 느슨하게 고치지 말 것** — 그 순간 표가 장식이 된다.
    이 루프로 잡은 실제 결함 다섯(전부 '오려 붙인 티'의 원인이었다):
    - ⚠️⚠️ **Canvas 그림자를 본 캔버스에 바로 `fill()` 하지 말 것.** 그림자는 도형을 같이
      칠하므로 quad 가 **통짜 검정**으로 덮이고, 그 위에 워프된 판을 얹으면 가장자리
      AA 픽셀(알파 .5)이 검정과 섞여 **조각 둘레에 1px 검은 테**가 생긴다
      (실측: 살 167 × .5 = 83, 다음 픽셀 167 × .7 = 117 — 정확히 일치).
      해법은 **캐스터를 캔버스 밖(−2W)에 두고 shadowOffsetX 로 그림자만 끌어오는 것**.
      ⚠️ 파내기(`destination-out`)로 해결하려 하면 이번엔 **밝은 테**가 생긴다(그림자가
      없는 띠가 남는다 — 실측 벽 177 인데 경계 밖이 217). 검은 테를 밝은 테로 바꿀 뿐이다.
    - ⚠️ **판(insert) 둘레에 투명 픽셀을 남기지 말 것.** 워프는 축소 때 밉맵을 쓰는데
      투명 픽셀의 RGB 는 (0,0,0) 이라 가장자리 텍셀이 **검정과 평균**된다.
      contain 반올림으로 생기는 **1px 여백만으로도** 둘레가 어두워진다(실측 182 vs 정상 210).
    - ⚠️ **사진 액자는 스튜디오 확산광으로 찍혀 네 변이 똑같이 밝다.** 그대로 방에 걸면
      위살·아래살 밝기차가 0 이라 아무리 결이 좋아도 **인쇄한 띠**로 읽힌다(FrameIt 은 30~90).
      `shadeFrameProfile()` 이 몰딩을 **세 면**(바깥 모따기 / 앞면 / 안쪽 사면)으로 보고
      장면의 `lightDir` 로 다시 비춘다. 코너는 마이터라 **사다리꼴로 클립**할 것 —
      사각형으로 칠하면 코너가 두 번 어두워진다. 앞면도 완전히 평평하면 안 된다(실측 183→165).
    - ⚠️ **리베이트(작품이 액자 뒤로 들어간 그늘)가 깊이의 유일한 신호다.** 없으면 액자와
      작품이 같은 평면에 인쇄된 것으로 보인다. **파인 홈이라 방향광보다 폐색이 지배** —
      빛을 향한 변에서도 어두워야 한다(진폭 .22 / 기본 그늘 .58).
    - ⚠️ **접지 그림자를 진하게 만들지 말 것.** 같은 흰 벽돌벽에서 FrameIt 은 벽 밝기를
      18~22 레벨만 떨어뜨리는데 우리는 73 이었다. 진한 접지선은 '닿았다'가 아니라
      **오려 붙였다**로 읽힌다. 넓고 옅은 투영이 주역이고 접지는 거들 뿐이다.
    - ⚠️ **옆면 조명 부호를 뒤집지 말 것.** `lightDir` 은 빛이 **오는** 방향이므로
      면 법선과의 내적이 크면 밝다. 예전엔 `-(n·ld)` 라 좌상단 조명인데 아래·오른쪽
      옆면이 밝게 칠해져 두께가 거꾸로 읽혔다. 그리고 **보이는 옆면은 빛을 받는 쪽**이어야
      한다(`view [0.58,0.32]`) — 그늘진 면이 보이면 그림자와 섞여 두께가 안 읽힌다
      (FrameIt 캔버스랩도 왼쪽·위 면이 보인다: 그쪽 단면 낙차 42~59, 반대쪽 5~8).
    - 살 두께는 **조각 폭 대비 4~6%** (FrameIt 실측 2.8~7.6, 평균 4.5). 홍보 이미지의
      주인공은 작품이지 액자가 아니다.

38. **매트(대지)와 액자↔작품 '틈'** (2026-08-30, 지표는 `scratchpad/vt/mat.py`)
    ⚠️ 2026-10-25 부터 매트 **개구부 사면은 없다** — 매트가 있으면 전부 플로트 마운트(44l). 아래의 개구부·립 이야기는 기록이다.
    "매트가 무슨 그냥 하얀 색", "틈이 조악하고 평면적"이라는 지적에서 나왔다.
    레퍼런스는 FrameIt Pro 결과물 4장(`sampleframe/sample2/3/4.png`, 저작권상 커밋 금지).
    - ⚠️ **매트는 색면이 아니다.** 확대하면 ①직조 결 ②방향광 기울기 ③개구부 45° 사면
      ④액자가 드리우는 그림자 넷이 다 있다. 우리는 결 std 0.92(골든 6.4~13.5)로
      사실상 아무것도 없었다.
    - ⚠️ **결을 `multiply` 로 얹지 말 것 — 매트 색이 통째로 어두워진다**(흰 매트 231→204).
      screen 을 더해도 흰색은 밝아질 여지가 없어 못 되돌린다. **평균이 매트색과 같은
      불투명 타일**을 만들어 덮는다(`matPaper`/`paperTile`). 결 세기는 매트 밝기에 비례
      (골든도 흰 매트가 더 세다 — 어두운 종이는 그늘이 얕아 결이 덜 드러난다).
    - ⚠️ **직조 성분을 세게 주면 체크무늬 천이 된다.** 규칙적 격자가 눈에 띈다 —
      직조는 거들고 랜덤이 주다. 다만 직조는 **주기가 있어 축소돼도 남으므로** 빼면 안 된다.
    - ⚠️ **매트 음영에 대각선 그라디언트를 쓰지 말 것.** 좌상단 '모서리'만 최대라 매트
      위쪽 중앙이 이미 30% 지점이 되어 위↔아래 낙차가 4분의 1로 죽는다. 세로를 지배시킨다.
    - ⚠️ **액자가 매트에 드리우는 그림자**를 빼먹지 말 것(골든 11~26레벨). 없으면 액자와
      매트가 같은 평면에 인쇄된 것처럼 보인다.
    - **틈은 다섯 마디다** (sample4 흰 액자 실측):
      앞면 255 → 급락 110(그늘) → 회복 171(반사광) → **밝은 립 255**(개구부 모서리)
      → 작품 위 그림자 102 → 작품 122. 우리는 급락 하나뿐이라 '대충 어둡게 칠한 테두리'였다.
      **밝은 립**이 '세심하게 만든 액자'의 인상을 만든다(`LIP` 상수).
    - ⚠️⚠️ **`shade()` 의 반환값을 다시 `shade()` 에 넣지 말 것.** 반환이 `rgb(…)` 문자열인데
      `hexToRgb` 는 16진수만 파싱한다 → NaN → `NaN|0` = 0 → **새까만 검정**. 실제로 이 실수로
      매트 개구부가 통째로 검게 칠해져 틈이 '오려 낸 구멍'이 됐다(낙차 90%, 골든 48%).

39. **장면의 `lightDir` 을 손으로 적지 말 것 — 사진에서 재라** (2026-08-30, `scratchpad/vt/lightdir.py`)
    17개 장면 전부 `[-1,-1]`(좌상단)로 적혀 있었는데, 실제 사진은 달랐다 —
    컬렉터 살롱은 벽 위쪽 110 / 아래쪽 159 로 **반대**였다. 그러면 액자 살·매트 음영이
    방과 거꾸로 칠해진다. 실내 장면 대부분이 어긋나 있었다(11개 중 10개).
    ⚠️ 다만 **측정값을 그대로 쓰면 안 된다** — 벽 밝기 기울기는 '조명 낙차'지 '광원 위치'가
    아니다. 실내 사진은 바닥·가구 반사로 벽 아래가 밝은 경우가 많은데, 그대로 쓰면
    **그림자가 위로 지고 접지 그림자가 사라진다**(실측 48→1.7). 가로 성분(창이 어느 쪽인가)은
    믿되 **세로는 항상 위**로 둔다. 평평한 매크로 벽은 기울기가 약해(<4) 기존 값을 유지한다.

40. **벽 명암 밉맵 단계를 고정값으로 두지 말 것** (2026-08-30, 사용자 신고
    "그림이 투명해져서 벽문양이 비친다") — 5단계 고정은 '1/32 축소'라는 **상대** 값이라
    사진이 클수록 덜 흐려진다. 2600px 매크로 벽(스톤·벽돌)에서는 81텍셀이 남아 줄눈이
    작품 위에 그대로 곱해졌다(단색 작품으로 실측: 스톤 20%·회벽돌 25% 통과,
    인테리어 사진 1254px 은 6%). **사진 크기와 무관하게 같은 굵기(≈11텍셀)로** 뭉갠다 →
    유출 5.6% 이하, 조명 낙차는 유지(5.3→5.0). 검증은 `scratchpad/vt/leak.mjs`+`leak.py`
    (**단색 작품**을 걸면 작품 영역에 남는 무늬가 곧 유출량이다).

41. **ArtLook 은 '액자가 주인공인 제품 사진'이다 — 배경이 아니라** (2026-08-30 3차, 지표는
    `scratchpad/vt/presence.py`). 사용자 지적: "벽 배경 위에 액자를 합성한 AI 이미지 같다,
    벽이 너무 세고 액자는 너무 작다". 넷 다 **실측으로 확인된 결함**이었다.
    - ⚠️ **자동 프레이밍의 목표는 높이가 아니라 '화면에서 차지하는 면적'이다** (`u.frameArea`,
      기본 0.44). 예전엔 "작품 **높이**가 화면의 52%"였는데, 세로 작품(4:5)이면 면적은
      21% 뿐이다 — 실측 중앙값 **16.9%**, FrameIt Pro 결과물은 **44.1%**. 높이로 잡으면
      가로·세로·정사각의 존재감이 제각각이 된다.
      키우는 순서도 중요하다. ①**영역 안에서**(`placeInRegion` 의 `gain`) 먼저 키우고
      ②모자란 만큼만 카메라를 당긴다 — ①은 벽 화질 손실이 0이다.
      ⚠️ `gain` 은 **실제 크기 모드에서 쓰지 않는다**(벽 대비 비율이 곧 정직한 치수다).
      ⚠️ `gain` 과 사용자 조절(`scale`)은 별개 축이다. 섞으면 휠 확대에 자동 프레이밍이
      반응해 배경이 거꾸로 움직인다(36번 참고).
    - ⚠️⚠️ **출력 크기를 장면 원본과 같게 두면 확대 여지가 사라진다.** 자동 프레이밍은
      `zoom × (출력/원본) ≤ 1.15`(원본 이상으로 안 늘림) 안에서만 커질 수 있는데, 출력을
      원본 크기로 잡으면 그 비가 1 이라 **한도가 1.15배**뿐이다. 그래서 액자가 16% 에서
      더 못 컸다. 출력을 원본의 1/1.6 로 잡으면(2600→1625) 같은 화질 보증 아래 1.84배까지
      당긴다(`SCENE_HEADROOM`/`SCENE_MIN_LONG`). SNS 홍보물이라 1080~1650px 이면 충분하다.
    - ⚠️ **벽 텍스처가 액자보다 세면 안 된다.** 우리 벽 사진의 결(1200px 정규화 std)이
      beige-plaster 15.6 · stone 14.4 · travertine 12.4 인데 FrameIt 기준 벽은 **2.9** 였다.
      같은 사진의 **흐린 판을 알파로 덮어**(`wallCalm`) 결만 지우고 조명 낙차는 남긴다
      (`원본×(1−c)+흐림×c` = 언샤프의 역). **반드시 화면 전체에 균일하게** — 액자 둘레만
      흐리면 그게 곧 마스크 테·헤일로다. 조각은 그 다음에 그리므로 작품·액자는 안 흐려진다.
      세기는 손으로 적지 말고 `wallcalm.py` 로 **재서** 넣을 것. **실내 사진은 목표를 느슨하게**
      (벽 3.3 / 방 4.0) — 방의 결에는 화분·조명 같은 진짜 물체가 섞여 있어 세게 흐리면
      가짜 아웃포커스가 된다.
    - ⚠️ **우리 액자는 실제 액자보다 쨍하다.** 살의 채도 폭이 오크 60.4 · 골드 97.3 인데
      FrameIt 은 24.5 · 36.1 이다. 원색에 가까운 주황 오크·놋쇠 골드가 곧 "plastic wood",
      **'AI 가 그린 액자'** 의 정체였다. 재질별 [채도, 밝기]를 `FRAME_GRADE` 로 **로드 때
      한 번만 구워** 둔다(매 렌더 필터가 아니라 오프스크린 — 액자칩까지 같은 색이 된다).
      ⚠️ **hex 색과 텍스처 이미지 둘 다** 보정할 것 — 하나만 하면 밴드와 결의 색이 어긋난다.
      ⚠️ 구운 액자는 `<canvas>` 라 `naturalWidth`·`complete` 가 없다. 안 채우면
      `drawTextureSide` 가 로딩 실패로 보고 **결 텍스처가 조용히 단색으로 폴백**한다.
    - ⚠️ **사진 액자의 개구부는 정중앙이 아니었다** — GPT 원본이 완전한 정면이 아니라
      오크는 위살 119 / 아래살 91(**26.7% 차이**)이었다. 렌더에서는 '작품이 액자 안에서
      아래로 내려앉은' 것으로 보인다. `frontend/scripts/symmetrize-photo-frames.py` 가
      **개구부를 고정하고 바깥을 깎아** 네 살을 같게 맞춘다(멱등). 그리는 쪽에서 밴드 폭만
      대칭으로 주는 방법은 **기각** — 코너 조각이 눌려 마이터가 45°에서 기운다.
      추출기를 다시 돌리면 `artlookScene.test.ts` 가 먼저 깨진다. 그때 이 스크립트를 한 번 더.
    - **작품은 그대로다** — `artpreserve.py` 가 원본 파일과 직접 대조한다(실측: 비율오차
      ≤0.17% · 평균 ΔRGB 1.6~8.4 · 채도비 0.98~1.10 · 구조상관 ≥0.992). 즉 바뀌는 건
      **사진의 노출·화이트밸런스 수준**이지 색·디테일이 아니다. ⚠️ ΔRGB 를 0 으로 만들려
      하지 말 것 — 방 조명과 무관한 작품은 오려 붙인 것으로 보인다(1차 라운드에서 확인).

42. **합성은 출력보다 크게, 줄이는 건 맨 마지막 한 번뿐** (2026-08-30 4차)
    - ⚠️ 예전엔 출력 크기 캔버스에 **바로** 합성했다. 즉 마스크·그림자·워프·워터마크가
      전부 최종 해상도에서 계산됐다. 지금은 `SUPERSAMPLE`(1.6) 배 캔버스(`stageCanvas`)에서
      그리고 `finish()` 가 **한 번만** 내린다. 실측: 그림자 계조 거칠기 10/10 개선
      (119→136 → 94~186 범위 전부 감소), 워터마크 글자 경계가 매끈해졌다.
      ⚠️ **기하는 절대 변하면 안 된다** — 10케이스 조각 사각형이 픽셀 단위로 동일한지
      확인할 것(실측 Δ 조각 안 평균 1.39 / 벽 0.33, 큰 차이는 워터마크 글자뿐).
    - ⚠️ **확대 한도(`maxSrcScale`)에 SS 를 곱해 넘길 것.** 합성 캔버스가 커진 만큼
      `base = 합성W/원본` 도 커지므로, 그대로 두면 한도가 SS 배 빡빡해져 **액자가 다시
      작아진다**. 곱해 주면 최종 벽 배율이 정확히 그대로다.
    - ⚠️ **그레인은 SS 를 곱할 것.** 합성 픽셀 단위 잡음이라 축소하면 그만큼 옅어진다.
    - ⚠️ **화면에 넘기는 좌표는 출력 좌표로 되돌릴 것**(`toOut`, `artlookProbe(…, SS)`).
      안 그러면 드래그 판정과 회귀 하니스가 SS 배만큼 어긋난다.
    - **그림자는 세 겹**(`LAYERS`): 넓은 반그림자 0.160/0.065 · 투영 0.050/0.170 ·
      접지 0.014/0.140. 두 겹만 썼을 때 감쇠 곡선을 골든과 비교하니 가까이는 같은데
      **꼬리가 일찍 죽었다**(조각 폭 8% 지점 0.02~0.06 vs 골든 0.10~0.12) — 벽으로
      퍼지는 느낌이 없었다. ⚠️ 겹을 더할 땐 **가까운 쪽 총량이 늘지 않게** 주 투영을
      줄일 것(접지가 진해지면 '오려 붙인 티'로 되돌아간다).
    - **벽 진정 세기는 렌더를 보고 되먹임으로 맞춘다**(`scratchpad/vt/calmtune.py`).
      원본 결만 보고 계산하면 빗나간다 — 자동 프레이밍이 카메라를 당기면서 벽 무늬가
      측정 대역 밖으로 밀려나기 때문(gallery-living 실측: 예상 4.0 → 실제 2.0, 과하게 뭉갬).
      ⚠️ 목표는 **밴드**(2.5~4.5)다. 위로 넘치면 시끄럽고 **아래로 빠지면 배경이 정보 없는
      면**이 된다 — 그것도 합성 티다(골든 최저 2.86).
    - ⚠️⚠️ **명암 기울기를 판(plate)에만 걸지 말 것 — 판 경계에서 벽과 어긋나 검은 테가 된다.**
      골든의 윗살 밝기를 길이 방향 9곳에서 재면 160·183·178·178·166·172·169·176·**155**
      로 8.5~104% 흔들리는데 우리는 **3%**, 사실상 상수였다("액자가 따로 조명된 물체 같다"의
      실체). 고치려고 판에 곱셈 램프를 걸었더니 빛을 등진 아래·오른변에서 판이 12% 어두워져
      **벽 228 / 판 147 의 검은 선**이 생겼다(사용자가 금지한 dark outline).
      골든을 다시 보면 **단조 기울기가 아니라 양 끝이 어둡다** — 광원 램프가 아니라
      **마이터 코너의 폐색**이다. 그래서 `composeScene` 이 **화면 좌표에서** 조각 네 모서리에
      부드러운 곱연산 폐색을 건다(`cornerAO`). 액자와 그 옆 벽이 **함께** 어두워지므로
      단차가 없고, 브리핑이 요구한 "frame 주변 벽의 미세한 ambient occlusion"도 이걸로 채운다.
      ⚠️ 반경·감쇠 모양을 함께 볼 것 — 넓고 완만하면 **둥근 얼룩**으로 보이고(0.16×조각에서
      실제로 그랬다), 좁으면 살 끝에 닿지 않아 아무 효과가 없다(0.085 에서 지표 무변화).
      현재 0.13×조각 + 급→완 4단 감쇠. 렌즈 비네팅(`VIGNETTE`)도 **화면 전체**에만 건다.
    - ⚠️ **흰색 알파로 밝은 쪽을 올리지 말 것.** `source-atop` 의 흰색은 `base×(1−a)+255a` 라
      **어두울수록 상대 상승폭이 크다**(살 40 → +32%, 리베이트 골 20 → +70%). 검은 슬림
      액자의 리베이트 대비가 0.25 → 0.23 으로 깎였다. 검은색만 써서 **곱셈**으로 어둡게 할 것.
    - **조각은 정중앙에 두지 않는다** — 자동 프레이밍이 도입되며 `fitScene` 의 `zoom>1.02`
      분기가 항상 타서 중심 이탈이 **0.0%** 가 됐다(골든 0.1~3.4, 중앙 0.7). 눈높이 카메라
      기준으로 조금 위(0.485)에 둔다 → 1.5%.
    - **경계 날카로움은 이미 사진 수준이다** — `edge_acut` 골든 0.58~1.29 / 우리 0.50~0.79.
      ⚠️ 이 지표는 **벽과 살의 밝기가 비슷하면 분모가 0 에 가까워 폭발한다**(실측 t08:
      벽 152·살 156 인데 2.67 로 나왔다. 경계는 멀쩡했다). 대비 20 미만은 측정 불가로 뺀다.
    - **디버그 마스크**: `?debug=1` 로 열면 `window.__artlookDebug(override)` 가 생긴다.
      outer/front/bevel/mat/opening 마스크 + 접지·투영·반그림자 레이어 + BEFORE/AFTER 를
      돌려준다. ⚠️ 마스크는 **렌더와 같은 quad 로 워프**해 만든다(`u.maskPlate`) —
      따로 계산하면 디버그 그림이 거짓말이 된다. 하니스는 `scratchpad/vt/masks.mjs` +
      `masksheet.py`(상호배타·유출 검사로 실패를 낸다).

43. **ArtLook 조명 — 밝히지 말고 주변을 어둡게 하라** (2026-08-31, 지표 `scratchpad/vt/lightref.py`·`lightcheck.py`)
    레퍼런스는 FrameIt Pro 조명 샘플 16장(`~/ArtLink/light/`, **커밋 금지**) — 프리셋 12개 +
    같은 프리셋의 강도 4단계(20/50/70/100). 강도 시리즈에서 나온 것이 설계를 그대로 정했다.
    - **강도를 올릴 때 일어나는 일의 주역은 '밝아짐'이 아니라 '주변이 어두워짐'이다.**
      opacity100 의 (조명후/조명전) 배율을 광원 기준 거리별로 재면 중심 1.44 → 1.07 → 0.76 →
      **0.65 에서 평평**, 화면 평균 변화는 **−58 레벨**이었다. 흰빛을 더하는 방식으로 만들면
      그게 곧 라운드 3~5 에서 금지한 HDR·글로우·헤일로다.
    - ⚠️⚠️ **밝히는 항을 조각 위에 얹지 말 것.** 조각이 화면의 44%(41번)라 `screen` 웅덩이를
      조금만 안쪽으로 놓아도 그림 위에 앉는다 — 실측 **작품이 76% 밝아졌다**. `screen` 은
      어두운 픽셀을 가장 크게 올리므로 그림이 제일 심하게 뜬다. 밝히는 항(`spill`)은
      **조각의 변** 기준으로 바깥에만 두고, 반반경(대각선) 기준으로 잡지 말 것.
    - ⚠️ **균일 캐스트에 `soft-light` 를 쓰지 말 것 — 검정이 들린다**(Cb=0.1 이 +11%).
      어두운 방에서 낙차를 그대로 상쇄해 조명이 무효가 됐고(그늘구석 0.97), 작품 채도비도
      0.83 까지 떨어졌다. 곱연산은 밝기 비를 보존한다.
    - ⚠️ **곱연산 그라디언트의 끝 색은 어두워야 한다.** 밝은 색(232,236,255)을 적어 놓고
      어두워지길 기대했더니 `base·(1−a(1−C))` 라 아무 일도 안 일어났다(그늘구석 1.00 = 무효).
    - ⚠️ **낙차 타원을 늘였으면 반경을 그 좌표계에서 다시 계산할 것.** 변환만 걸고 반경을
      두면 화면 구석이 그라디언트 끝에 못 닿아 **어두워짐이 0.67 → 0.95 로 사라진다**.
      늘이는 방향은 **광원 축에 수직**(aniso<1) — 광원 축으로 늘이면 그늘 쪽까지 밝게 남아
      방향성이 1.48 → 1.06 으로 죽는다.
    - **작품 보호는 마스크가 아니라 기하로.** 낙차의 안쪽 반경이 조각 네 귀퉁이를 다 덮으므로
      작품 영역은 정확히 배율 1 이다 — 경계가 없으니 마스크 테도 없다(경계 spike 무변화).
    - **FrameIt 은 강도 50 부터 작품을 망가뜨린다** — 작품 채도 92.6 → 63.7(50) → 46.5(100),
      지역 대비 14.2 → 9.4. 홍보 이미지의 주인공은 작품이라 **거기까지 따라가지 않는다**.
      우리 강도 100 = 작품 dE 0.7~2.8 · 채도비 0.90~1.00 · 대비비 0.98~1.00,
      그늘 쪽 구석 0.67~0.70(FrameIt 70% 가 0.69) · 방향성 1.42~1.49.
      회귀는 `lightcheck.py` — **작품 채도 한계는 `artpreserve.py` 와 같은 0.90** 이다
      (조명을 100 까지 올려도 작품 보존 약속은 그대로여야 한다).
    - 화면은 **강도 0~100 슬라이더 하나**다. 종류(없음/스포트/소프트)는 없앴다 — 세 값이
      같은 일의 강약이었고, ⚠️ **옛 라이팅맵은 장면 분기에서 호출조차 되지 않아** 장면이
      유일한 배경이 된 뒤로는 무엇을 골라도 화면이 그대로였다(에러 없이 조용히).
      기본값 0. 회귀는 `artlookScene.test.ts` 가 소스에서 호출부를 확인한다.
    - 조명 색은 **그 장면 사진의 밝은 10% 색**(`sceneLightColor`) — 방마다 전구색이 다른데
      따뜻한 색을 고정으로 박으면 화이트큐브에서 혼자 노래진다. 편차 상한 30레벨.
    - 옛 라이팅맵 `public/artlook/effects/`(eff1·eff2)는 **FrameIt 자산이라 상용 금지**라고
      ATTRIBUTION 에 적혀 있었는데 `frontend/public/` 이라 배포물에 들어가고 있었다. 삭제했다.

44. **ArtLook 매트는 캔버스 랩만 빼고 전 스타일에서 쓴다** (2026-08-31)
    옛 주석("플로터는 갭이 매트 역할을 하므로 제외")은 틀렸다 — **갭과 매트는 다른 물건**이다.
    갭은 액자 안쪽 벽이 뒤로 물러난 *면*, 매트는 그 안에 깔린 *종이판*이고, 둘이 함께 있는 게
    실제 액자업의 **플로트 마운트**(작품을 보드 위에 띄워 네 변을 다 보이게 하는 마감)다.
    바깥부터 [몰딩] → [갭(오목한 안쪽 벽)] → [매트 보드] → [떠 있는 작품] 순.
    - ⚠️ 순서를 지킬 것 — 보드를 먼저 깔고 갭을 그려야 갭의 그늘 선이 보드 위에 얹힌다.
    - ⚠️ 플로터에는 **개구부 사면(`matOpeningBevel`)을 그리지 말 것** — 작품이 보드 위에
      얹혀 있지, 뚫린 창으로 들여다보는 게 아니다. 있지도 않은 종이 두께가 작품 위에 생긴다.
    - **캔버스 랩만 못 한다** — 액자가 없어 매트를 받칠 것이 없다. 넣으면 벽에 흰 종이가
      혼자 떠 있는 그림이 된다. 못 고치는 제약이라 비활성 + 이유를 적어 둔다.
    - '화이트 매트'(kind:'mat')도 슬라이더를 따른다(하한 3%). 예전엔 style 고정값만 봐서
      **그 스타일에서만 매트 줄이 안 먹었다** — 같은 컨트롤이 스타일마다 먹었다 말았다 하면 고장으로 보인다.
    - 액자 이름에서 **'(사진)'을 뗐다** — 고르는 사람에게 구현 방식(9-slice 사진인가 절차적인가)은
      알 바가 아니다. 구분은 `kind:'photo'` 로 이미 명확하다.

44b. **ArtLook 물리 일관성 — 세게 넣지 말고 관계를 맞춘다** (2026-08-31 6차, 지표 `scratchpad/vt/physics.py`·`framelight.mjs`)
    브리핑: "shadow·shading 이 실제 물체의 물리적 관계를 따르지 않는다. 효과를 더 넣지 말고
    **한 촬영 환경에서 액자만 교체된 것처럼** 만들라." 3~5차 지표가 전부 통과하는데도 남은 지적이라,
    잣대를 **세기에서 관계로** 바꿨더니 결함 다섯이 전부 실측으로 드러났다.
    - ⚠️⚠️ **`hexToRgb` 는 `rgb(...)` 도 받아야 한다.** `gradeHex()`(재질 색 보정)와 `shade()` 가
      **둘 다 `rgb(…)` 문자열을 돌려주는데** 파서는 16진수만 읽었다 → `parseInt('rgb(44,40,35)',16)`
      = NaN → `NaN|0` = 0 → **순검정**. 그래서 플로터 트레이가 **오크·골드·월넛에서만** 새까맸다
      (틈 바닥 휘도 0~2, 골든 최저는 살 대비 0.110). 검정·실버·아이보리는 보정값이 [1,1] 이라
      hex 가 그대로 나와 멀쩡했고, 그래서 '일부 액자만 이상하다'로 보였다. 같은 함정이 38번
      (매트 개구부가 통째로 검게)에도 있다 — **파서 쪽에서 막았다.**
    - ⚠️⚠️ **깊이를 stroke 로 만들지 말 것.** 지우고 나서야 얼마나 많았는지 드러났다 —
      작품 둘레 검은 선(리베이트·캔버스랩·플로터 3곳) · 작품 둘레 흰 선 · 액자 바깥 밝은 테
      (`c.edge`) · 살 안쪽 검은 선 · 갭 안쪽 검은 선(alpha .68) · 개구부 밝은 립.
      **1px 짜리는 무엇이든 확대하면 '그려 넣은 선'으로 읽힌다.** 깊이는 **면**이 만든다.
      ⚠️ 다만 **가짜를 지웠으면 진짜로 채울 것** — 검은 선을 지웠더니 얇은 액자의
      `rebate_ratio` 가 0.3 → 0.2(임계 0.24) 로 떨어졌다. `frameBand` 의 리베이트 **그라디언트**를
      깊게 해서 되찾았다.
    - ⚠️⚠️ **맞닿은 밴드를 여러 개 그리지 말 것 — 경계 1px 이 뜬다.** canvas 는 폴리곤 가장자리를
      안티에일리어싱하므로 공유 경계를 양쪽이 **절반씩** 덮고, 곱연산에서 절반 알파를 두 번 거는
      건 온전히 한 번보다 **덜 어둡다**(실측 골드 `118 151 120`). 1px 겹쳐 그리면 이번엔 그 자리가
      **두 번 어두워진다**(중앙값 잔차 15.9 → 19.9). 살 한 변은 **폴리곤 하나 + 다중 스톱
      그라디언트 한 쌍**(multiply/screen)으로 칠한다 — 면 구분은 **스톱 위치**로 준다.
      ⚠️ 스톱은 **꺾이지 않게** — 직선 두 토막이면 꺾이는 자리에서 2차 미분이 튄다(오크가 네 위치
      전부 **살의 88%** 에서 잡혔다. 같은 자리에서 반복되면 텍스처가 아니라 우리가 그린 것이다).
    - ⚠️ **개구부에 밝은 립을 두지 말 것**(38번의 `LIP` 폐기). 최댓값이 살의 **마지막 픽셀**에
      오고 그 다음은 곧바로 작품이라 무엇을 해도 1px 밝은 선이 된다(램프로 바꾸고 꼭대기를 안으로
      옮겨도 얇은 살에서 재발). 근거였던 sample4 는 한 장이고, **골든 5장을 같은 코드로 재면 그런
      임펄스가 없다**(2.1~14.4). 브리핑 3번의 모델도 앞면→사면→파인 자리→작품의 **단조**다.
    - ⚠️⚠️ **그림자는 블러보다 오프셋이 커야 한다.** 예전엔 반그림자 블러 0.160 에 오프셋 0.057
      — **번지는 폭이 밀려난 거리보다 넓어** 사방 균일한 회색 테(=브리핑이 금지한 generic drop
      shadow)였다. 실측 `aniso` 골든 중앙 16.2 ↔ 우리 5.6. 뒤집되 **가까운 쪽 총량은 그대로**
      두었다(0.216 → 0.214) — 광원 쪽만 0.024 → 0.002 로 걷어낸다. 즉 **더 진하게 만드는 변경이
      아니다.** 접지(contact)는 벽과 맞닿은 **틈의 폐색**이라 사방에 조금씩 있는 게 맞다(건드리지 말 것).
      `lightDir` 은 **정규화해서** 쓸 것 — scenes.json 의 절반이 `[-1,-1]`(크기 1.414)이라
      그 장면들의 그림자만 이유 없이 **41% 길었다**.
    - ⚠️ **광원 방향을 손으로 적은 자리를 남기지 말 것**(브리핑 5번 = 같은 방·같은 카메라).
      실제로 넷이 좌상단 고정이었다: 플로터 트레이(`[.16,.02,-.14,.08]`, **부호까지 물리와 거꾸로**)
      · 마이터 코너 하이라이트 · 작품 위 정면광 그라디언트 · 절차적 액자의 리베이트.
      **장면 15개 중 10개가 좌상단 광이 아니다.** 실측(`framelight.mjs`, 좌우 광을 뒤집어 비교):
      플로터가 광원에 **전혀 반응하지 않았다**(Δ≈0). 지금은 18종 전부 Δ 5.1~37.
      사진 액자·절차적 액자가 **다른 리베이트 모델**을 쓰던 것도 통일했다 — 그 탓에 액자만 바꿔도
      작품 밝기가 달라졌다(편차 1.6 → **0.5** 레벨).
    - ⚠️ 밝기를 **색에 더하지 말 것**(`shade(back, light+…)`) — 양 끝에서 뭉갠다. 아이보리 트레이
      (L≈216)는 밝은 쪽이 255 로 붙어 좌우 차이가 사라지고(반응 0), 월넛(L≈29)은 어두운 쪽이 0 으로
      붙는다. **곱/스크린은 비율**이라 트레이 색과 무관하게 같은 방향성을 준다.
    - 합성 해상도 `SUPERSAMPLE` 1.6 → **2.0**(브리핑 8번). ⚠️ 확대 한도에 SS 를 곱해 넘기는 규칙
      (42번)은 그대로 — 안 그러면 액자가 다시 작아진다.
    - 디버그(브리핑 9번): `?debug=1` → `window.__artlookDebug({...})`. 마스크·그림자 3겹에
      **조명 변조 레이어**(중간 회색 판에 같은 코드를 걸어 뽑는다)와 **토글 목록**을 더했다
      (`shadow`·`cornerAO`·`wallCalm`·`wallAmt`·`innerShadow`·`glass`·`mat`·`depth`·`autoFrame` 등).
    - 검증: `physics.py`(그림자 방향 9/9 · 틈 바닥 0.12~0.55) · `framelight.mjs`(전 액자 광원 반응) ·
      `run.py`(기존 7지표, 남은 실패는 문서화된 t03 하나) · `artpreserve.py`(**10/10**, 비율오차
      ≤0.20% · ΔRGB 1.3~7.8 · 채도비 0.98~1.09).

44c. **ArtLook 최소 크기 — 실치수를 지키되 바닥은 둔다** (2026-08-31 신고, `scratchpad/vt/minsize.mjs`)
    "어느 작가 첫 작품 · 오크 · 갤러리 살롱 → 보이지도 않는다". 그 작품은 **12×12cm** 이고,
    실치수대로 걸면 화면의 **0.2%**(짧은 변 40px)다. 실측 4호도 1.43%(113px/1080).
    - ⚠️⚠️ **딱딱한 바닥(clamp)으로 두지 말 것.** 처음에 "7% 미만이면 7%" 를 넣었더니 갤러리
      살롱에서 **12cm·24cm·31cm·45cm·60cm 가 전부 7.00%** 로 붙었다 — 고치려던 실치수 기능을
      그 구간에서 죽인 셈이다. **무릎(soft knee)** 으로 둔다: `reach ≥ KNEE`(11%)면 무보정,
      아래면 `[0,KNEE]` 를 `[FLOOR,KNEE]`(5.5%~) 로 **선형 사상**한다. 순서가 보존되고 KNEE 에서
      값이 이어져 단차가 없다. 결과: 12cm 5.65% · 4호 6.62% · 30호 10.95% · 100호 34.5%.
    - **위쪽도 무릎이다**(2026-08-31 신고: "아무리 커도 벽 한 면을 꽉 채우는 게 말이 되냐").
      예전 `maxT = min(1, aspect/A)` 이라 영역보다 큰 작품이 **벽 끝에서 끝까지** 걸렸다 —
      실측: 흰 벽돌 영역이 163×154cm 인데 100호(130×162)는 세로가 영역보다 커서 **100%**,
      50호(91×116)도 75% 였다. 무릎 `KH=0.55` 위로는 포화 곡선으로 눌러 천장 `CEIL=0.82`
      에 닿지 않게 한다(벽 여백 최소 18%). 30호 0.59→0.59(무변화) · 50호 0.75→0.67 ·
      100호 1.05→0.73.
      ⚠️ 여기서도 **clamp 는 기각**했다 — 0.72 로 자르니 50호와 100호가 똑같아졌다.
      ⚠️ **상한에 걸렸다고 카메라를 멈추지도 말 것.** 그렇게 했더니 100호가 30호보다
        **작아졌다**(16.3% vs 43.7%, 순서 역전). 자동 프레이밍은 그대로 두고 영역 비율만 누른다.
      ⚠️ 안내문(`over`)의 기준은 **물리 한계**(`physMax`)로 유지할 것 — 천장 기준으로 바꾸면
        멀쩡히 들어가는 작품에 "자리보다 커서 줄였다"가 뜬다.
    - ⚠️⚠️ **절대 상한은 '영역'이 아니라 '화면' 기준으로 걸 것** (2026-08-31 재신고).
      벽 영역을 70% 로 묶었는데도 자동 프레이밍이 목표 면적을 채우려고 카메라를 다시 당겨
      **화면 긴변이 74.9%** 였다. 사용자가 보는 건 화면이다 —
      `composeScene` 이 조각의 **긴 변 ≤ 화면의 70%**(`maxLongFrac`)로 zoom 을 깎고,
      zoom 을 1 까지 내려도 넘치면 영역 안에서 줄인다.
      ⚠️⚠️ **줄일 때 `gain` 을 낮추지 말 것 — 한 픽셀도 안 변한다.** 자동 프레이밍이 영역을
        꽉 채워 놓으면 `t` 가 이미 `physMax` 에 **포화**돼 있어, gain 을 줄여도 다시 클램프된다
        (갤러리 살롱에서 상한 0.49 를 걸었는데 54.6% 가 그대로 나왔다). `placeInRegion` 에
        `fillMax` 로 **t 자체의 상한**을 넘긴다.
      ⚠️ 화면 차지는 **바운딩 박스**로 잴 것 — `quadSize` 는 마주보는 변의 평균이라 원근이
        있는 실내 장면에서 작게 나온다(계측 훅도 사용자 눈도 바운딩 박스를 본다).
      ⚠️ **상한은 장면마다 다르다**(`scenes.json` 의 `maxLong`). 평면 매크로 벽(wall01~09)은
        벽면만 크게 찍은 사진이라 70% 도 '벽에 걸린 그림'으로 읽히지만, 방이 통째로 보이는
        실내 사진(wall11~17)에서 같은 비율이면 **벽 한 면을 삼킨 크기**다 → 0.49(0.70×0.70).
      ⚠️ 영역에도 같이 상한을 두지 말 것 — 자동 프레이밍 배수(`gain`)까지 깎여 이중으로 걸린다
        (기본 채움 0.5 가 0.47 로, gain 1.3 배가 1.13 배로 깎였다. 테스트가 잡았다).
      ⚠️ **치수 미입력 작품을 잊지 말 것** — 실서버 작품 372점 중 361점(97%)이 치수가 없어
        `fill × gain` 경로를 탄다. 천장을 실치수 배치에만 걸었더니 **정작 대부분이 보는 경로가
        그대로 벽을 채웠고**, 신고된 그림이 정확히 그 경우였다.
    - 순서는 **카메라 먼저**(36·41번의 원칙) — 바닥에 못 미치는 작품에서만 확대 한도를 1.25배
      늘리고(배경이 조금 무른 건 소품 근접 촬영에서 오히려 자연스럽다), 그래도 모자란 만큼만 부풀린다.
    - ⚠️ **부풀렸으면 반드시 알린다** — `fitNote.enlarged` 로 "N배 크게 걸었습니다 + 벽 장면을
      골라 보세요". 실치수가 이 기능의 약속이라 말없이 부풀리면 그 약속이 조용히 깨진다.
      `enlarged` 는 **결과에서 잰다**(gain 을 그대로 쓰면 `placeInRegion` 이 영역 밖으로 못 나가게
      다시 깎는 만큼 과대 보고된다).

44d. ⚠️ **ArtLook 장면 엔진은 `main` 에 있고 `deploy/render` 에는 아직 없다.**
    (2026-08-31 발견 → 그날 `main` 에 커밋. 배포는 사용자 지시로 보류)
    `scene.js` · `scenes/scenes.json` · `frames/photo/` 는 한 번도 add 된 적이 없어
    3~6차 개선이 전부 로컬에만 있었다. 지금은 33개 파일이 추적된다(`git ls-files
    frontend/public/artlook/`). 다만 **실서버에는 여전히 장면 모드가 없다** —
    `deploy/render` 가 `9ed4713` 에 멈춰 있어 `scenes.json` 이 404 나고 목록이 비어
    옛 평면 합성으로 폴백한다. 배포하려면 `git checkout deploy/render && git merge main`.

44e. **ArtLook 매트는 없음 / 좁게(5%) / 넓게(10%)** (2026-09-01 — 8-31 의 '필수'를 되돌림).
    캔버스 랩만 예외(액자가 없어 매트를 받칠 것이 없다). 기본값은 좁게 그대로.
    ⚠️ **매트 비율은 `buildFramedCore` 맨 위 `matFrac` 한 곳에서만 정할 것.** 예전엔 사진 액자
    분기가 `o.matWidth` 를 직접 읽고 절차적 분기는 따로 계산해서, 규칙을 바꿨더니
    **사진 액자 5종(오크·블랙·화이트·월넛·골드)에서만 매트가 안 나왔다** — 눈으로 렌더를
    보고서야 알았다(문자열 테스트로는 안 잡힌다). **이게 44e 의 진짜 값이다** — '필수'가
    아니라 '한 곳에서만'. '없음'을 되살릴 때도 그 구조는 그대로 뒀다.
    ⚠️⚠️ **'없음'은 그냥 매트를 빼는 게 아니다 — 두 가지를 함께 꺼야 한다**
    (하니스 `scratchpad/vt/nomat.mjs`·`nomat.py`, 브리핑 NO-MAT SAFETY SYSTEM):
    - **자산의 밝은 안쪽 립을 상쇄한다.** 사진 액자 5종 전부 개구부 직전이 앞면보다 밝다
      (실측 배수: 검정 2.74 · 월넛 2.72 · 오크 1.50 · 골드 1.40 · 화이트 1.28).
      매트가 있으면 그 립이 **밝은 매트 옆**이라 이어져 안 보이는데, 매트를 빼면
      **어두운 작품에 직접** 닿아 [액자 → 흰 테두리 → 작품] 이 된다(44f 의 실패 조건 그 자체).
      실측: 작품 경계 임펄스가 검정 **40.2** · 월넛 **38.1** 로 뛴다.
      왜 밝은가 — 자산을 찍을 때 개구부에 **밝은 회색판**을 대서 그 반사광이 사면을 들었다.
      실물에서 그 자리에는 (대개 더 어두운) 작품이 있으므로 그 바운스가 없다. 즉 립이 밝은 건
      **촬영 세팅의 흔적**이지 그 액자의 성질이 아니다.
      ⚠️ 고치는 방향이 중요하다 — 브리핑대로 **테두리를 더하지 않고**, 물리적으로 없어야 할
      밝기를 **던다**(`LIP_TARGET` 0.85 = 파인 사면은 앞면보다 밝을 수 없다).
      `A.lip>1.02` 일 때만 걸어서, 이미 어두운 자산(오크 0.93·화이트 0.74·골드 0.94)에는
      **아무 일도 일어나지 않는다.** 반사광 회복 스톱(`rb*1.12`)도 함께 끈다 — 되돌아올
      매트가 없는데 그대로 두면 방금 덜어낸 립을 다시 밝힌다.
    - **플로터는 트레이 안쪽 폐색을 끈다.** 매트가 있으면 그 폐색은 트레이↔매트 이음매에,
      작품의 접지 그림자는 작품 경계에 앉아 **떨어져** 있다. 매트를 빼면 `ax=border+gap` 이라
      둘이 **겹쳐** 작품 둘레에 검은 선이 된다(샴페인 10.3 → **19.5** · 아이보리 14.6 → **23.5**).
      브리핑 ANTI-COMPOUNDING — 같은 깊이 신호를 두 겹 쌓지 않는다. 떠 있다는 신호는 접지가 만든다.
    ⚠️ **판정은 절대값이 아니라 차등으로.** 합성을 완전히 끄고 재도 골드 42.8 · 블랙 40.2 다 —
    골드의 42.8 은 그 액자의 **금장 비드**고 브리핑 7번이 보존하라고 한 재질이다.
    `nomat.py` 는 `syncheck.py` 와 같은 논리로 **합성이 더한 몫만** 본다(≤8).
    현재 18/18, 우리 합성의 기여 중앙 **−1.0**(= 사진에 있던 걸 덜어낸다).

44f. **ArtLook — 평가 기준이 바뀌었다: "아무것도 안 한 것처럼 자연스러운가"** (2026-09-01)
    ⚠️ **더 이상 '입체감이 더 강해졌나'로 판정하지 말 것.** 6차에서 물리 일관성을 맞췄더니
    오히려 "CG 합성 느낌이 강해졌다"는 지적이 왔다. 사용자가 든 실패 조건이 구체적이다 —
    **[액자 → 흰 테두리 → 검은 선 → 흰 매트 → 작품] 으로 층이 또렷이 보이는 순간 실패.**
    레이어가 몇 겹이든 눈에는 **하나의 실제 물체**로 보여야 한다.
    - ⚠️⚠️ **바닥값(`>=`) 임계는 "효과를 더 넣어라"로 민다.** 실제로 `rail_span` 은 바닥 20 을
      통과하면서 골든(7~54)의 **1.7배**(중앙 86)까지 부풀어 있었다. `run.py`·`mat.py` 의
      `rebate_ratio`·`dir_tb`·`grain_abs`·`dir_abs`·`bevel_abs` 를 **골든 범위 밴드**로 바꿨다.
    - ⚠️⚠️ **절대값으로는 "합성이 지배적인가"를 못 가른다.** `rail_span` 이 밴드를 넘길래
      음영을 더 깎으려 했는데, **합성을 완전히 끄고 재도 73.5 였다**(켜면 75.2) — 그 값은
      우리 음영이 아니라 **액자 사진 자체**의 대비였다(월넛 143·플로터 트레이 144).
      더 깎아 봐야 안 변하고 액자만 납작해진다. 그래서 `syncheck.py` 를 만들었다:
      **같은 입력으로 합성만 끈 렌더와 비교**해 ①합성 기여 ≤25% ②장면 광원 추종 증가 ≥8.
      현재 기여 0.9~20% · 추종 +15~32 (10/10). 하니스는 `SYN=0 SYNDIR=0 node render.mjs renders_off`.
    - ⚠️⚠️ **합성 세기를 한 노브로 일괄 조절하지 말 것.** 0.40 을 전부에 걸었더니 층은 줄었지만
      **장면 광원 추종까지 죽었다**(위살↔아래살 차이 골든 30~90 ↔ 19.8). 둘로 나눈다 —
      `SYN_DIR`(면의 방향광, 0.85: '층'을 만들지 않는다) / `SYN_EDGE`(아리스·매트 개구부 사면·
      리베이트·액자가 매트에 지는 그늘, **0.35**: 사용자가 본 테두리·선이 전부 여기서 나온다).
      ⚠️ 방향광을 **바깥 모따기에만** 싣지 말 것 — 살 폭의 18% 짜리 좁은 띠가 ±29% 로 흔들려
      액자 둘레의 밝은/어두운 **테두리**로 읽힌다. 살 전체에 걸리는 **균일 항**(`uni`)으로
      나눠 실으면 가로지르는 대비 없이 위↔아래 차이만 생긴다(실측 dir_tb 28 → 36.6).
    - ⚠️ **넓은 반그림자(penumbra)를 뺐다.** 방향을 줘도 결국 조각을 둘러싼 회색 헤일로로
      읽혔다. 남은 건 **접지(짧고 또렷) + 아주 옅은 투영** 둘뿐이고 **투영이 접지보다 약하다**.
    - ⚠️ **액자가 매트에 드리우는 그늘을 넓게 두지 말 것.** 매트 폭의 62%(실측 28px)를
      어둡게 칠해 [액자|검은 띠|매트] 로 층이 생겼다 → 20%. 리베이트도 **평평한 띠가 아니라
      좁고 깊은 V + 회복**이어야 한다(골든 case_01: 살 166 → 37 급락 → 62 회복). 골이 좁으면
      '층'이 아니라 두 면이 만나는 **이음매**로 읽힌다.
    - ⚠️ 매트 결 진폭 48 은 **체크무늬 천**이었다(주기 성분이 격자로 보인다). 골든 std 6.4~13.5
      에 맞추고 직조(주기) 성분을 0.26 → 0.10 으로 — 결은 랜덤이 주고 직조는 거들 뿐.
    - 전/후 비교는 `?syn=`·`?syndir=` 쿼리로 **같은 입력에서** 뽑는다(브리핑 "동시에 테스트").
    - 검증: `syncheck.py` 10/10 · `run.py` 8/10(문서화된 t03·t09) · `artpreserve.py` 10/10 ·
      그림자 방향 10/10 · 프론트 569 통과.

44g. **ArtLook 합성 세기는 상수가 아니라 측정값에서 나온다** (2026-09-01 8차, 하니스
    `scratchpad/vt/assetlight.mjs`·`scenelight.mjs`·`levels.mjs`·`ab.py`)
    브리핑: "모든 규칙은 **조건부**다. 자산에 이미 있으면 다시 만들지 말고(SOURCE-FIRST),
    확신이 없으면 덜 해라(CONFIDENCE-AWARE)." 7차까지 `SYN_DIR`·`SYN_EDGE` 는 **전역 상수
    하나**라 액자 18종 × 장면 15개에 같은 세기를 걸었다 — 그래서 노브를 돌릴 때마다 어떤
    조합은 좋아지고 어떤 조합은 나빠졌다(라운드마다 오락가락한 이유). 재서 유도한다.
    - ⚠️⚠️ **44번(=옛 37번)의 전제가 5종 전부에서 틀렸다.** "사진 액자는 스튜디오 확산광이라
      네 변이 똑같이 밝다"고 적혀 있지만, 원본 PNG 를 재면 위살−아래살이
      `black +27.8 · gold +15.8 · walnut +20.6`(위에서 온 빛)이고
      **`oak −17.3 · white −41.2` 는 아래에서 온 빛**이다. 그래서 우리 음영은 액자마다
      다른 일을 했다 — 앞의 셋은 **중복**(이미 있는데 또 +7~21), 뒤의 둘은 **싸우다 져서**
      (−41 → −12) 모순된 두 램프가 겹친 뿌연 중간을 남겼다(브리핑이 "incorrect adaptive
      lighting can be worse than doing almost nothing" 이라 한 그 상태).
      지금은 `measureAssetLight()` 가 로드 때 한 번 재고, `shadeFrameProfile` 이
      **모자란 만큼만** 채운다: 이미 충분하면 **아무것도 안 한다**(실측 add=0.0),
      어긋나면 **한 번에** 목표까지 옮긴다(상한 ±16%). 살 **단면**도 같다 — 자산의
      프로파일 낙차가 살 평균의 64~217% 인데 우리가 얹던 건 ±12% 였다. `modeled≈1` 이면
      단면을 통째로 끈다. → **"가장 낮은 단계를 고른다"가 액자별로 자동으로 일어난다.**
    - ⚠️⚠️ **밝히기를 `screen` 으로 하지 말 것 — 밝은 액자에서 헤드룸이 없어 뭉갠다.**
      화이트 위살(200)에 f=1.16 을 걸었더니 실제로는 **+3.8%** 밖에 안 올라 잔차 보정이
      무력했다. `applyRailGain` 이 `lighter` 로 **자기 자신을 alpha(f−1) 만큼 더해**
      정확한 곱셈을 만든다(투명한 개구부는 알파 0 이라 안전).
    - ⚠️⚠️ **곱연산 그늘색은 어두운 액자에서 '바닥'이 된다.** `rgba(28,22,16)` 는
      `base·(1−a)+22a` 라, 검은 살(41)에서는 22 가 절반이라 아무리 걸어도 안 어두워진다
      (폐색 19% 를 걸었는데 실제 낙차 6%). 깊은 폐색에는 **근사 검정**(`SHADE_OCCL`).
      순수 곱셈은 전 채널 같은 배율이라 **채도를 빼지 않는다**.
    - ⚠️ **장면 15개 중 6개는 광원 방향의 근거가 없다** — 벽 낙차 실측 0.0~4.5(흰 벽돌은
      정확히 0.0)인데 전부 손으로 적은 `[-1,-1]` 이었다. `sceneLightModel(scene)` 이
      낙차를 재서 신뢰도를 만들고 **가로 성분만** 줄인다(세로=위에서, 는 실내의 보편 가정).
      `composeScene` 과 `compose()` 둘 다 이 모델을 거친다 — 날것의 `scene.lightDir` 금지.
      ⚠️ 가로를 **0 까지 죽이지는 말 것** — 완벽한 좌우 대칭 자체가 CG 신호다(캔버스 랩
      왼쪽 옆면이 0.91→0.79 로 떨어져 세로 검은 띠로 보였다). 40% 를 바닥으로 남긴다.
    - ⚠️ **방향 = 신뢰도, 세기 = 물리.** 그림자 알파까지 신뢰도로 깎아 봤다가 되돌렸다
      (`contact_drop` 이 전 케이스에서 내려갔다). 근거 없는 방향 문제는 방향 보정이 이미 푼다.
    - ⚠️ **리베이트의 방향 성분과 폐색 성분을 갈라 놓을 것.** 방향은 자산에 이미 있으므로
      `P` 로 끄고, **폐색은 자산에 없으므로**(개구부에 밝은 회색판을 대고 찍어 사면이
      들렸다) `P` 와 무관하게 건다. 안 그러면 빛 받는 변에서 사면이 통째로 사라진다
      — 실측 변별 `rebate_ratio` 위 0.46~0.59 ↔ **아래 0.00~0.10**(골든은 네 변 0.63~0.89).
    - **폴백 사다리 `?level=0..3`** — 0 원본만 / 1 최소 장면 통합 / 2 기하 / 3 방향광(기본).
      `node levels.mjs` 로 네 장을 한 번에 뽑는다. 디버그 훅은 `lightModel`(쓴 광원·신뢰도·
      자산 실측치)도 돌려준다.
    - ⚠️ **되돌린 것 셋** — ①매트 사면을 물리 치수로 좁히기(`bevel_abs` 가 골든에서 더
      멀어졌다. 넓은 코어가 매트와 작품 사이의 완충이다) ②폐색 램프 넓히기(`gap_pct` 가
      밴드를 벗어난다 = 사용자가 실패라 한 방향. 자산의 골이 0.70~0.80 에 있으니 거기서
      시작한다) ③그림자 세기 신뢰도 게이팅. **되돌린 이유를 지우지 말 것** — 셋 다
      '이론적으로 옳아 보이는' 변경이었다.
    - 검증(7차→8차): `syncheck` 합성 기여 0.9~20% → **0.0~17.7%**(10/10) · 그림자 방향
      최소 0.774 → **0.865**(10/10) · aniso 중앙 4.71 → **6.03** · 매트 방향광 8/9 → **9/9** ·
      `run.py` 8/10 동률 · `artpreserve` 10/10 · 프론트 **580 통과**.

44h. **매트 없는 액자의 깊이는 '리베이트(안쪽 사면) 프로파일' 하나가 다 만든다** (2026-09-01 9차,
    하니스 `scratchpad/vt/matrix.mjs`·`sheet.py`·`profile.py`)
    브리핑: "NO-MAT ↑ · WITH-MAT = 또는 ↑. 가짜 매트 띠를 넣지 말고 **액자 자신의 몰딩·리베이트·
    폐색**에서 깊이를 얻어라." 8차까지의 지표가 다 통과하는데도 매트 없는 렌더가 납작했다.
    - ⚠️⚠️ **지표 둘이 이 결함을 구조적으로 못 봤다.** ①`nomat.py` 의 임펄스는 중앙값 필터(size 5)
      잔차라 **3px 이상 넓은 띠를 못 본다** ②`rebate_ratio` 는 골의 **최솟값만** 본다.
      그런데 눈에 '층'으로 보이는 건 골 다음에 **되올라오는 폭 4~6px 의 띠**다.
      그래서 8라운드 동안 살아남았다. 4배 확대 시트(`sheet.py`)를 눈으로 보고서야 찾았다.
    - **골든 5장(`cases/case_0*/frameit_reference.png`)은 전부 매트가 없다** — 즉 이 구성의
      정답지가 이미 있었는데 아무도 단면을 재 본 적이 없었다. 재면 한결같다:
      앞면(평탄) → 3~5px 에 **깊은 골 0.15~0.40** → 3~5px 에 **회복 0.43~0.63** → 작품.
      우리는 골 0.58~0.67(오크·골드)로 얕고, 끝이 0.83~**1.54**(검정)였다.
      **1.54 = 앞면보다 밝다** — 파인 자리가 노출면보다 밝을 수 없으므로 물리적으로 불가능하고,
      화면에서는 검은 액자와 작품 사이의 **회색 줄**로 보인다.
    - ⚠️⚠️ **자산의 밝은 립을 스칼라 하나로 누르지 말 것 — 모양이 그대로 남는다.**
      8차의 `LIP_TARGET` 은 리베이트 구간 전체에 같은 배율을 걸었다. 검정 자산은 3.62배까지
      **올라가는 램프**라 0.65 를 곱해도 1.54배가 남는다. 위치마다 다른 값을 상쇄해야 하므로
      **자산의 단면 모양**을 재서(`prof4`) 그 위치의 값으로 나눈다.
      판정식은 `f(d) = min(1, 목표(d) / 자산(d))` — **한 방향으로만** 작동한다.
      결과는 `min(자산, 목표)` 라, 이미 더 깊은 골이 있으면 살리고(SOURCE-FIRST) 밝아지는
      구간만 끌어내린다. 그래서 오크(1.02배)·골드(1.17배)에는 **거의 아무 일도 안 일어난다**.
    - ⚠️ **네 변을 평균하지 말 것.** 골드의 봉우리는 **왼쪽 살에만** 있어 평균에서 묻혔고,
      검정은 왼쪽이 평균보다 밝아 보정이 약해졌다(골 0.30 목표 → 0.51). 변별로 잰다.
    - ⚠️ **곡선을 `FACE_FRONT+e` 에서 시작하지 말 것.** `e` 는 최대 0.05 라 d 0.74~0.79 가
      무주공산이 되는데, 골드의 봉우리가 정확히 거기 있었다(렌더에 1.16배가 그대로 남았다).
      종전 코드는 d0 에서 0.853 으로 시작해 **우연히** 덮고 있었다.
    - ⚠️ **얇은 액자에 같은 깊이를 주지 말 것 — 절벽이 된다.** 화이트 매트(살 15px)는 리베이트
      구간이 4px 뿐이라 233→70 이 **검은 선**이 됐다(임펄스 6.3 → 44.8). 구간 폭(px)으로
      깊이를 줄인다 — 몇 픽셀 안에 표현 못 할 깊이는 **안 그리는 게 낫다**.
    - ⚠️⚠️ **한 밴드에 프로파일 모델을 둘 두지 말 것.** 절차적(슬림) 액자는 `planeShade` 가
      앞면 끝을 **0.80**(PLANE_OUT+PLANE_FRONT)으로 선언하는데 사진 액자 상수(0.74)를 갖다 쓰면
      리베이트가 앞면 한가운데서 시작해 그 경계에 봉우리가 남는다(+37.5).
      게다가 `planeShade` 는 아랫변 사면을 **밝히고**(+.44) 리베이트는 폐색이라 **어둡게** 한다 —
      정반대다. 물리적으로는 리베이트가 옳으므로(파인 홈은 폐색이 지배, 라운드 8과 같은 결론)
      `rebOwn` 으로 **사면을 통째로 넘긴다**. 앞면↔사면 아리스도 같이 넘긴다(같은 모서리를
      두 번 긋지 않는다). 넘긴 뒤 임펄스 33~37 → **2~7**.
    - ⚠️ **소수점 좌표 액자는 곱연산을 이음매 너머까지 끌 것.** 절차적 액자는 `border` 가 소수라
      살의 마지막 픽셀이 폴리곤에 **절반만** 덮여 절반의 알파만 받는다 → 그 한 줄만 덜 어두워져
      **밝은 실선**이 된다(실측 오크 슬림 `80 81 89 **115** | 74`). 6% 더 끌고 그 구간에서
      배율을 1 로 되돌린다(사진 액자는 `l` 이 정수라 이 문제가 없어 여태 안 드러났다).
    - ⚠️⚠️ **지표의 한계값을 상상해서 적지 말 것 — 레퍼런스로 재라.** 둘 다 틀려 있었다:
      · `syncheck` 이 쓰던 `rail_span` 은 **살 전체**(리베이트 포함)인데 골든 쪽은 `golden.py` 가
        살을 **앞면만** 손으로 재서 넣는다(case_00: rail 16 / gap 36). 애초에 다른 구간을 재고
        있었다(우리 값이 늘 골든의 1.7배였던 이유). 리베이트를 옳게 파낼수록 '합성 과다'로
        잡혔다(+158%). **앞면만** 재는 `face_span` 을 따로 만들어 그걸로 묻는다 — 그 값으로는
        우리 합성이 앞면 대비를 **오히려 줄인다**(t08 −26% · t10 −7%). 재질을 안 덮어쓴다는 뜻이다.
      · `nomat.py` 의 "합성이 더한 임펄스 ≤8" 은 **골든 사진도 전부 탈락**시킨다 — 같은 코드로
        재면 실제 사진이 밝은 1.5~27.4 · 어두운 12.4~24.7 이다(매트 없는 액자의 안쪽 턱은 원래
        또렷한 어두운 전이다). 그 잣대로 튜닝하면 리베이트를 지워야 통과한다 — 실제로 세 번
        헛돌았다(33→21→33). 지금은 **골든을 같은 표에 찍고** 그 범위로 판정한다.
    - 🔒 **매트 있는 렌더는 픽셀 하나도 안 바뀐다**(실측: 전 케이스 최대 차이 0).
      매트 쪽은 이미 합격 판정을 받은 골든이라 이번 개선에서 건드리지 않았다 — 절대 프로파일은
      `absReb = noMat && SYN_EDGE>0` 로만 켜지고, 반사광 회복(1.12)은 매트 분기에만 남는다.
      실버 플로터 무매트(브리핑이 지목한 **성공 레퍼런스**)도 픽셀 동일하다.
    - 검증(8차→9차): 매트 없는 사진 액자 **끝 밝기 0.83~1.54 → 0.52~0.60**(골든 0.43~0.63) ·
      **앞면보다 밝은 픽셀 0px**(종전 최대 5px) · 슬림 액자 골 0.80 → **0.34** ·
      `rebate_ratio` 무매트 0.30~0.39 → **0.60~0.63** · `nomat` **18/18**(골든 기준 재보정) ·
      `run.py` 8/10 동률(문서화된 t03·t09) · `syncheck` 8/10(t02·t10 은 **기준선과 소수점까지
      동일** = 이번 변경과 무관) · `artpreserve` 10/10 · 그림자 방향 10/10 · 프론트 **587 통과**.
    - ⚠️ 하지 **않은** 것: 작품 가장자리의 접지 그림자를 키우지 않았다. 골든의 그 값은
      0.82~0.92(1~2px)로 우리와 차이가 거의 없고, 깊이 신호는 이제 리베이트가 만든다 —
      같은 성질을 두 기전으로 말하는 건 브리핑 ANTI-COMPOUNDING 위반이다.

44i. **'선으로 보인다'를 가르는 건 세기가 아니라 폭이다** (2026-09-01 10차, 하니스 `scratchpad/vt/edge.py`)
    사용자 지적: *"FRAME → INNER RECESS → ARTWORK 전이가 일부 렌더에서 아직 얇은 그래픽 선으로
    읽힌다. 더 진한 테두리·그림자·매트 흉내로 풀지 말고 **물리 해석**을 고쳐라. 지금 자연스러운
    실버/어두운/밝은 무매트는 **보호 대상**이다."*
    `edge.py` 로 골든과 우리를 같은 코드로 재서 셋을 비교했다 — `band`(골↔끝 차이) ·
    `cross`(작품 첫 픽셀 ÷ 본문) · `width`(앞면의 90% 아래로 내려간 폭, px).
    - ⚠️ **작품 쪽 그림자를 더하지 말 것 — 이미 골든 범위다.** `cross` 골든 0.76~1.06(중앙 0.95),
      우리 0.95~0.99(중앙 0.97). "폐색이 경계에서 끊긴다"는 가설은 **측정으로 기각**됐다.
      (9차에서 같은 결론을 냈고 10차에서 재확인 — 다시 시도하지 말 것)
    - ⚠️⚠️ **진짜 원인은 `width`.** 약한 케이스는 전부 **조각이 작게 그려지는 렌더**였다 —
      실내 장면(`maxLong` 0.49)·얇은 액자. 오크는 살 44px 라 리베이트가 10px 인데,
      갤러리 살롱의 같은 오크는 살 **20px**·리베이트 **4~5px** 다. 그 4px 에 온전한 깊이의
      V 를 넣으니 '파인 자리'가 아니라 **그어 놓은 선**이 된다.
    - ⚠️⚠️ **해상도 판정을 판(plate) 좌표로 하지 말 것.** `kd` 가 여태 판 픽셀을 보고 있었는데,
      판은 작품 원본 크기라 **늘 넉넉했다** — 즉 그 게이트는 한 번도 작동한 적이 없다.
      `compose()` 가 출력 크기를 **판을 만들기 전에** 구해 `state.outLongEst` 로 넘긴다
      (조각 긴 변 ≈ 출력 긴 변 × 그 장면의 `maxLong`. 자동 프레이밍이 거의 늘 천장에 붙어
      실측 오차가 작다 — 오크 추정 44 ↔ 실제 44. 판을 두 번 만들지 않는다).
    - ⚠️⚠️ **못 그릴 만큼 좁으면 '없음'으로 수렴시킬 것.** 예전엔 골만 `REB_TIP` 으로 붙여서
      좁아지면 골=끝인 **평평한 어두운 띠**가 남았다(실측 band 0.01~0.07, 골든 0.28) —
      평평한 띠가 정확히 '그어 놓은 선'이다. 양 끝(`trough`·`tip`)을 **함께 1 로** 보내면
      V 모양은 지킨 채 세기만 준다. 골든이 그 증거다 — 살 8px 짜리 case_06 은 **실제 사진인데도**
      골이 0.87(=거의 없음)이다.
    - ⚠️⚠️ **회복(골→개구부의 되밝아짐)에는 별도의 게이트가 필요하다.** 회복 자체는 물리적으로
      맞지만(골든 case_00 0.23 → 0.49) **2~3px 안에** 그리면 개구부 직전의 **밝은 링**이 된다.
      실측: 오크는 회복 구간 4.3px 라 자연스럽고, 얇은 실버는 2.6px 라 같은 비율(1.8배)인데도
      임펄스 44.6(골든 최대 27.4)이었다.
      ⚠️ **자산의 밝은 립 탓이 아니다** — 얇은 실버 자산은 개구부 직전이 0.94~1.05 로 **깨끗한데도**
        실패했고, 반대로 검정(2.6~3.7배)·월넛 자산은 살이 넓어 **통과한다**. 원인은 밝기가 아니라 폭이다.
    - ⚠️ 마디를 **직선으로 잇지 말 것** — 리베이트는 두 평면이 만나는 각이 아니라 **오목한 곡면**이다.
      꺾인 자리는 축소될 때 대비가 몰려 가장자리가 뚜렷한 띠로 보인다. smoothstep 으로 잇는다.
    - ⚠️ **되돌린 것: 자산 개구부의 '촬영판 잘라내기'.** 새 얇은 액자는 개구부를 **흰 판**으로 찍어
      마지막 5px 이 앞면의 1.01·1.25·**3.39배**까지 오른다. 자산에서 깎으려 했으나 판정 기준
      (`L ≥ 앞면`)이 **기존 5종의 문서화된 립**(검정 3.68·월넛 3.00배)과 구분되지 않아 골드를
      3px 깎아 버렸다 — git 복원. 렌더 시점의 한쪽 방향 보정(44h)이 이미 레벨을 잡고 있으므로
      **자산은 건드리지 않는다.**
    - 🔒 **보호 대상은 픽셀 단위로 지켰다**: 매트 있는 전 케이스 · 실버 플로터 무매트(사용자가
      지목한 레퍼런스) · 캔버스 랩 = **0px 변화**. 자연스럽던 큰 사진 액자 5종은 최대 4~14레벨
      (전체의 0.2~1.0%, smoothstep 때문) — 눈으로 구분되지 않는다.
    - 검증(9차→10차): 얇은 오크 임펄스 32.7 → **17.8** · 샴페인 슬림 28.0 → **20.3** ·
      실버 슬림 26.3 → **13.6** · 화이트 매트 25.3 → **4.6** · `nomat` **21/21**(주의 1) ·
      `run.py` 8/10 동률 · `artpreserve` 10/10 · 그림자 방향 10/10 · `syncheck` 8/10 동률 ·
      프론트 **590 통과**.

44j. **추가 자산 — 얇은 사진 액자 3종 · 실내 장면 1 · 배경 [벽]/[공간] 탭** (2026-09-01)
    - **얇은 오크·월넛·실버**(`oak-thin`·`walnut-thin`·`silver-thin`). native 살이 5.0~5.7% 로
      기존 5종(9.0~9.8%)의 절반이라 **같은 재질의 다른 제품**이다. 그래서 추출기에 한정어
      (`QUALS`)를 넣어 `oak-thin` 처럼 키를 나눈다 — 안 그러면 `oak` 를 덮어쓴다.
      ⚠️ **추출기를 다시 돌리면 `gptsamplecase/` 에 원본이 없는 액자가 `frames.json` 에서
        사라진다**(실제로 `walnut` 이 그랬다 — 파일은 남고 메타만 증발). 재추출 후에는
        `git checkout frames/photo/` 로 되돌리고 **새 키만 병합**한 뒤 `symmetrize` 를 돌릴 것.
      ⚠️ `FRAME_GRADE` 는 자산마다 **재서** 넣는다(살 채도폭 실측 oak-thin 49.6 · walnut-thin
        34.2 · silver-thin 4.9 → 각각 0.55 / 0.72 / 보정 없음). 실버는 이미 무채색이라 손대지 않는다.
    - **콰이어트 스터디**(`walls/wall18-quiet-study.jpg`). ⚠️ 원본이 **382×332** 뿐이라 3배
      확대해 넣었다 — 벽이 매끈한 회벽(고주파 std 0.84)이라 확대해도 잃는 게 없음을 재고 결정했다.
      다만 그래서 **벽 결이 0.44 로 목표 밴드(2.5~4.5) 아래**다 → 배경이 다른 장면보다 평평하게
      읽힌다. `wallCalm:0`(흐릴 것이 없다). **더 큰 원본이 생기면 교체할 것.**
      `lightDir` 은 손으로 적지 않고 쟀다(rule 39): 좌−우 −3.4(오른쪽이 밝다) · 위−아래 −29.3
      이지만 **세로는 항상 위**로 둔다(바닥 반사를 광원으로 읽으면 그림자가 위로 진다).
    - **리넨 리빙 · 클레이 살롱**(`frameit_test_assets.zip` 의 room_01·room_02, 2026-09-01).
      우리 장면 중 **방향광 근거가 가장 뚜렷하다** — 영역만 재면 좌−우 +18.4 · +33.5 로,
      대부분의 장면(<4 = 근거 없음)과 다르다. 둘 다 빛이 **왼쪽 창**에서 온다.
      ⚠️⚠️ **광원 기울기를 이미지 전체로 재지 말 것 — 부호가 뒤집힌다.** 리넨 리빙은 왼쪽에
        어두운 화분이 있어 전체로 재면 −10.7(오른쪽이 밝다)로 나오지만, 실제 벽 영역만 재면
        **+18.4**(왼쪽이 밝다)다. 반드시 `region` 안에서 잴 것.
      ⚠️ 클레이 살롱은 결 1.81 로 밴드 아래 → `wallCalm:0`. 흐릴 것이 없다.
    - ⛔ **같은 zip 에서 쓰지 않은 것과 이유** (다시 넣지 말 것):
      · `frame_01_oak`·`frame_02_walnut`·`frame_03_silver` — 앞서 넣은 1024px 판과 **같은 액자**를
        271px 로 담은 것이다(살 5.5 ↔ 5.7% · 5.2 ↔ 5.5%). 9-slice 가 3.7배 늘려야 해서 손해만 본다.
      · `wall_01/02/03` — 결이 1.07~1.37 로 목표 밴드(2.5~4.5)의 **3분의 1**이다. 색(웜화이트·
        베이지·그레이)도 기존 8종에 이미 있다. 늘리면 목록만 길어지고 배경은 더 평평해진다.
      · `room_03` — **이미 작품이 걸려 있는** 버전이다. 우리가 쓰는 건 `_updated` zip 의
        `room_03_no_artwork`(= 콰이어트 스터디).
    - **배경 탭**: `scenes.json` 의 각 장면에 `group:'wall'|'space'`. 평면 매크로 벽 8 · 실내 8.
      고르는 기준도 결과 인상도 다르고(실내는 `maxLong` 때문에 훨씬 작게 걸린다) 한 줄에 16개는
      너무 많다. ⚠️ `state.sceneIdx` 는 **전체 목록 인덱스**를 유지할 것 — 걸러진 목록의 인덱스로
      바꾸면 탭을 옮길 때마다 가리키는 장면이 달라진다. 처음 열 때는 **지금 고른 장면이 속한 탭**을
      편다(활성 칩이 안 보이는 탭에서 시작하면 아무것도 안 고른 것처럼 보인다).
      ⚠️ 회귀 테스트는 파일명이 아니라 **`group` 으로** 실내를 가른다 — 정규식(`wall1[1-7]`)이었을 때
      새 장면 `wall18` 이 조용히 검사 밖으로 빠졌다.
      ⚠️ 2026-10-04: 토글([벽]/[공간])은 **무리 이름**이 됐다(칩 줄 안 세로 글자 · 넓은 칸은 제목, 규칙 65). `group` 과 '전체 목록 인덱스' 규칙은 그대로다.

44k. **어두운 벽·색 있는 벽 6종 추가 + 크기가 거짓말하던 두 곳** (2026-09-03)
    벽 6종(`wall21~26`: 차콜·올리브·월넛슬랫·테라코타·블루그레이·화이트플라스터)을 넣고,
    실내 장면 3종(quiet-study·linen-living·clay-salon)은 사용자 요청으로 뺐다(원본 382px 화질 부채).
    - **1254px 원본을 ×2 로 늘려 넣는다.** 같은 표시 크기에서 벽 결 손실이 **0.0%** 인데
      (실측: 두 경로 모두 최종적으로 원본을 1.15배로 보여 준다) 출력이 1080→**1568px**,
      자동 프레이밍 확대 한도가 1.34→**1.84배**가 된다. 규칙 41 이 말한 그 여유다.
    - ⚠️ **월넛 슬랫은 `wallLod:9` 를 박아 둘 것.** 세로 슬랫이 폭 200px 짜리 주기 무늬라
      자동 LOD(≈11텍셀)와 **주기가 겹쳐 앨리어싱**한다 → 단색 작품에 줄무늬가 그대로 비쳤다
      (규칙 40 의 재현: 작품 무늬 **3.41**, 평면 벽은 0.39~0.46). LOD 를 올리면
      슬랫이 평균으로 뭉개져 **1.49** 로 떨어지고 조명 낙차는 13.3→10.6 으로 남는다.
      새 벽에 규칙적 무늬(슬랫·타일·벽돌)가 있으면 `leak.mjs` 에 **반드시 태울 것**.
    - ⚠️ **`contact_drop`(접지 그림자) 임계 20~85 는 밝은 벽에서만 성립한다 — 통과시키려고
      그림자를 진하게 만들지 말 것.** 절대 밝기 낙차라 벽이 어두우면 구조적으로 못 넘는다
      (차콜 벽 87 · 낙차 7.7). **비율은 정상**이다 — 벽의 세로 기울기를 나눠 정규화하면
      새 벽 −14~−21% ↔ 기존 −15~−29% 로 겹친다. 진하게 만들면 규칙 37 이 금지한
      '오려 붙인 티'로 곧장 되돌아간다. `sweepcheck scenes` 의 이 실패는 **문서화된 예외**다.
    - ⚠️ `lightdir.py --write` 는 **전 장면을 덮어쓴다.** 그 추정기는 region **바깥 띠**를
      재는데 실내 사진은 그 띠에 화분·가구가 들어와 부호가 뒤집힌다(규칙 44j 가 리넨 리빙
      실측으로 적어 둔 그대로). 새 장면을 넣고 돌린 뒤 **기존 장면의 diff 를 반드시 확인**할 것.
    - ⚠️⚠️ **크기 무릎(KNEE/FLOOR)을 '화면 절대 면적'으로 두지 말 것 — 실내에서 전 구간을 삼킨다.**
      실내는 `maxLong` 0.49 라 조각이 화면 면적의 24% 를 못 넘는데 KNEE 가 11% 였다. 즉
      12cm 소품부터 100호까지 **전부** 보정 구간에 들어가 실치수가 절반으로 압축됐다 —
      실측 컬렉터 살롱 **12×12cm 27.1% ↔ 130×162cm 38.2%**(13.5배 차이가 화면에서 1.41배).
      평면 벽은 2.3배로 멀쩡했다. **방에는 소파·콘솔이 함께 찍혀 크기 기준이 눈에 보이므로
      그 압축이 평면 벽과 달리 즉시 '너무 크다'로 읽힌다**(2026-09-03 신고).
      `maxLong²` 에 비례시켜 무릎이 장면마다 같은 **상대 위치**에 오게 했다 → 19.3% ↔ 38.2%(1.98배).
      평면 벽은 계수 1 이라 **픽셀 단위로 그대로**다.
    - ⚠️⚠️ **치수를 모른다고 '최대치'로 걸지 말 것.** 예전엔 `fill`(0.62)에 자동 프레이밍
      `gain` 까지 걸려 화면 상한까지 커졌고, 그 결과 **크기를 모르는 작품이 100호보다 크게**
      걸렸다(흰 벽돌 70.0% ↔ 100호 65.7% · 컬렉터 살롱 49.0% ↔ 38.2%). 모르는 값을 최댓값에
      놓는 셈이라 앞뒤가 안 맞는데, 실서버 작품의 **97% 가 이 경로**다.
      지금은 **30호(높이 90cm)로 가정**하고 실치수와 같은 경로를 태운다(`ASSUMED_CM`) —
      `regionCm` 이 장면마다 다르므로 그 방에 맞는 크기가 자동으로 나온다(58.5% / 32.7%,
      둘 다 30호 바로 아래). `trueScale` 로는 치지 않는다(안내문이 거짓말하면 안 된다) —
      대신 화면이 **"크기를 몰라 30호로 걸었습니다"** 라고 밝힌다.
      ⚠️ `gain` 에서도 빼야 한다. 안 빼면 가정이 무의미해지고 다시 상한까지 커진다.
    - ⚠️ 이 크기 변경으로 **골든 스위트 10케이스가 전부 움직인다**(`render.mjs` 가
      `selectedWork=null` 로 돌려 미입력 경로를 타기 때문). `run.py` 8/10 → 7/10:
      새 실패 t07 은 **캔버스 랩 경계 오측**이라는 문서화된 위양성이고(2026-08-30 에도
      40.4 로 나왔다가 '결함 없음' 판정), 실제로 확대해 보면 어두운 띠는 작품 자신의 어두운
      가장자리가 감긴 것이다(반대편 밝은 모서리는 밝은 띠). t03 은 rebate 로 옮겨 갔는데
      조각이 작아져 살이 얇아지면 리베이트를 죽이는 게 **규칙 44i 가 의도한 동작**이다.
      `contact_drop`·`recover_pct` 는 오히려 9/10 → **10/10** 으로 좋아졌다.
      나머지는 전부 기준선 동률: `artpreserve` 10/10 · 그림자 방향 10/10 · `syncheck` 8/10 ·
      `nomat` 21/21 · 프론트 **590 통과**.

44l. **사진 액자 안쪽의 '촬영판 회색 띠'를 그늘진 홈으로 · 매트는 전부 플로트 마운트 · 얇은 액자 흰 테 깎기** (2026-10-24~25, 사용자 지적 "오크는 플로터보다 입체감이 없다")
    오크 사진 액자와 오크 플로터를 같은 작품·벽·매트·저장 화질로 나란히 놓고 살 단면을 쟀다(`scratchpad/vt/framecmp.mjs`·`framecmp.py`·`framezoom.py`·`railprof.py`).
    플로터는 [몰딩 → **8px 어두운 홈**(빛 받는 벽은 밝고 등진 벽은 어둡다) → 매트] 인데, 사진 오크는 [평평한 앞면 → **차가운 회색 띠** → 매트] 였다.
    - ⚠️⚠️ **그 회색 띠는 액자가 아니라 촬영 흔적이다.** 자산을 찍을 때 개구부에 댄 회색판이 안쪽 사면을 비췄다(규칙 44g·44h 의 '밝은 립'과 같은 원인).
      오크는 위살의 **42%**(자산 단면 94 → 189 로 되밝아짐)가 그 띠라, 매트 옆에서 [액자 → 회색 테 → 매트] 로 한 겹이 더 보였다.
      44h 는 매트 **없을 때만** 고쳤다("매트 쪽은 골든") — 매트가 있는 기본 화면에 그대로 남아 있었다.
    - 지금은 매트가 있어도 그 띠를 **홈**으로 그린다(`shadeFrameProfile` 의 `recess` 분기, 사진 액자만). 띠의 시작은 자산에서 잰다(`assetFaceEnd` — 앞면 대비 0.80 아래로
      내려가 머무는 첫 자리, 못 찾으면 FACE_FRONT). 홈 벽은 **안쪽을 향하므로** 플로터 트레이와 같은 부호(`litIn = −lit`)로 빛 받는 벽이 밝다.
      어두운 재질은 바닥(`RECESS_FLOOR` 15)과 빛 받는 벽의 하한(`RECESS_LIT`)을 **절대 휘도**로 둔다 — 상대값만 쓰면 월넛·블랙의 홈이 그어 놓은 검은 선이 된다.
      ⚠️ 결과는 여전히 `min(자산, 목표)` 다(밝히지 않는다). 좁아서 못 그릴 폭이면 `kd` 로 '없음'에 수렴(44i 와 같은 규칙).
    - ⚠️ **밝기만 낮추면 회색 홈이 된다** — 그 자리 픽셀이 촬영판의 회색이라서다. 홈을 앞면 평균색(`A.faceRGB`)으로 물들인다(`color` 합성 — 색상·채도만, 밝기는 그대로).
      매트 없음(`absReb`)도 같은 띠라 같이 물들인다.
    - **밝은 재질(흰 액자·실버)은 골이 얕다**(`faceAlbedo`) — 깊은 골 다음 밝은 끝 1px 이 작품 옆 흰 선이 됐다. nomat 화이트 42.4 → **15.1**(골든 최대 27.4, 이번에 통과).
    - ⚠️ **앞면에 둥근 기울기를 넣는 건 기각했다**(플로터의 둘째 차이). 화면 크기에서 거의 안 보이는데 `syncheck` 가 8/10 → 4/10('합성 과다' — 원본 앞면 대비 기여 +164%)으로
      떨어졌다. 44f 의 'CG 합성 느낌'으로 가는 길이다. 홈만으로 플로터와 같은 깊이가 읽힌다.
    - **얇은 액자 3종 바깥의 흰 테** — 흰 배경에서 흐리게 오려 바깥 4~13px 이 흰색과 섞인 채 불투명으로 남아 있었다(37번 E=2 와 같은 결함, 얇은 3종은 나중에 들어와 빠졌다).
      `frontend/scripts/trim-photo-frame-rims.py`(맨 바깥 픽셀이 앞면과 흰색의 중간보다 밝은 변만 깎는다 · 멱등) → `symmetrize-photo-frames.py`. 골드 오른쪽의 흰 1~2px 도 같이 깎였다.
      회귀 `artlookScene.test.ts`「사진 액자 둘레 — 흰 배경 테가 없어야 한다」(PNG 를 직접 읽는다 — 원래 자산이면 얇은 오크 네 변·골드·얇은 실버·얇은 월넛이 걸린다).
      자산을 바꾸면 칩을 다시 구울 것(규칙 65 — 그 칩 파일을 지우고 `node frontend/scripts/build-artlook-thumbs.mjs`).
    - 비교: `?recess=0` 이면 매트 있는 홈만 예전으로(자산 깎기는 되돌리지 않는다). 하니스 `framecmp.mjs` 는 `Q=recess=0`, `render.mjs` 도 `Q=` 를 받는다.
    - ⚠️⚠️ **매트가 있으면 모든 액자가 플로트 마운트다 — 매트에 창을 뚫는 방식(45° 사면 + 작품 위 그림자)은 없앴다** (2026-10-25, 사용자 결정).
      "매트와 사진을 잇는 부분도 플로터가 더 입체감 있다" → 처음엔 개구부 사면을 빛 방향으로 가르고 매트가 작품 위에 떨구는 그림자를 넣어 봤는데,
      사용자: "그 부분은 오크 플로터랑 동일하게 해도 되잖아, 왜 차이가 나는 거야". 같은 매트인데 방식이 달라 경계가 달랐다 — 다듬어서는 같아지지 않는다.
      지금은 `floatMountShadow`(플로터가 쓰던 그림자 그대로: 0.55 · 번짐 0.010 · 아래로 0.0045 × 작품 짧은 변)를 사진 액자·슬림·화이트 매트가 같이 쓴다.
      `matOpeningBevel`·`MAT_BEVEL_FRAC` 는 지웠다(규칙 38 의 개구부 사면 설명은 기록으로만 남는다). ⚠️ 되살리지 말 것 — `artlookScene.test.ts` 가 막는다.
      매트 없음은 그대로(작품이 액자 턱 뒤로 들어간다 — 44h 의 리베이트).
    - ⚠️⚠️ **액자 안쪽 홈 벽 밝기는 `recessWall(litIn, faceLum)` 하나다 — 플로터 갭과 사진 액자 홈이 같이 쓴다** (2026-10-25, 사용자 지적
      "월넛 플로터와 오크 플로터가 왜 다르냐, 모듈화가 엉망이냐"). 플로터끼리 그리는 코드는 원래 하나였지만 갭 색·빛이 **재질과 무관한 고정값**
      (재질마다 손으로 고른 트레이 색 + screen 0.24 의 고정 양의 빛)이라, 같은 빛이 밝은 오크에선 그늘(앞면의 0.53배)·어두운 월넛에선
      **앞면보다 밝은 띠**(1.9배)가 됐다. 그리고 사진 액자 홈은 같은 개념을 따로 구현한 두 번째 코드였다(어두운 재질만 밝히는 절대값 예외까지 복사해 뒀다).
      지금은 둘 다 **그 재질 앞면 색 × 비율**(앞면 대비 0.32 + 0.22·litIn, 등진 벽 기울기 0.16, 밝은 재질만 얕게, 바닥 15). 플로터 앞면 색은 재질 텍스처 평균(`meanRGB` → `MATS[k].faceRGB`).
      기준은 사용자가 고른 **오크 플로터** — 그 갭은 바꾸기 전과 거의 같다(위 58→26 ↔ 54→29 · 오른 58→23 ↔ 51→22). `MATS[k].back` 은 이제 매트 밑 바탕에만 쓴다.
      ⚠️ `framelight.mjs` 가 월넛·블랙 플로터를 '광원에 거의 반응 안 함'(Δ 0.6·1.6, 전엔 8.8·10.7)으로 찍는다 — 어두운 재질은 같은 비율이어도
      **절대** 차이가 작아서다(벽 밝기 비는 오크와 같은 2~3배). 고정 양의 빛을 다시 더해 숫자를 올리지 말 것 — 그게 이번에 지운 그 띠다.
      오크 슬림·실버 슬림·화이트 매트의 같은 경고는 바꾸기 전부터 있었다.
    - 검증: 바뀐 건 사진 액자 8종뿐(플로터·슬림·화이트 매트·캔버스 랩 픽셀 0) · `run.py` 7/10 동률(문서화된 t03·t07·t09) · `syncheck` 기준선과 동일 · `artpreserve` 10/10 ·
      그림자 방향 10/10 · `nomat` 19/21 → **20/21**(남은 얇은 실버는 자산 자체의 은색 립이다 — 60.9 → 56.6) · `rail_span` t03 71.9 → 38.7 · t05 128 → 59(골든 7~54 쪽으로).
      `mat.py` 의 t05 `gap_pct` 가 밴드를 넘는 건 **측정 창이 얇은 매트(0.05)를 넘어 홈까지 들어가서**다(같은 창의 `bevel_abs` 는 원래 0/4).
      플로트 마운트로 바꾼 뒤에도 `run.py`·`syncheck`·`artpreserve`·그림자 방향은 같은 숫자다. 매트 액자 칩 14개 다시 구움.

45. **포트폴리오 PDF 는 '템플릿 채우기'가 아니라 '편집'이다** (2026-09-04, 상세는 `architecture.md`
    「포트폴리오 아트디렉션 층」, 채점은 `scratchpad/pf/score.mjs`)
    ⚠️ **배치를 정하는 규칙(몇 점씩 · 자동 편집의 리듬 · feature 교대)은 2026-11-30 에 디자인별 레시피로 바뀌었다 — 규칙 93 이 먼저다.**
    여기 적힌 원칙(비율은 사진에서 · 빌더는 순수 동기 · 열 폭은 쪽 단위로 한 번 · 균형 분할 · 캡션 자리는 책 전체에서)은 그대로 산다.
    엔진(표지 15종·작품 7종·색·글꼴·판형)은 잘 만들어져 있었는데 **편집을 하지 않았다** —
    페이지 구성의 전부가 `chunk(images, worksPerPage)` 한 줄, 즉 작품 수를 상수로 나눈 것이었다.
    - ⚠️⚠️ **엔진이 작품의 모양을 몰랐다.** `PortfolioImage` 에 폭·높이가 없어 배치 근거가
      "몇 점인가" 하나뿐이었다. 칸은 늘 같은 크기고 작품은 그 안에서 contain 돼 **빈 자리가 남았다**
      (채움률 67~85%). 회색 패널이 그 빈 자리를 그려 "비어 있다"가 눈에 보였다 — 그게
      "템플릿을 채웠다"는 인상의 정체다. 지금은 `lib/artworkAnalysis.ts` 가 비율을 재고
      **정렬 격자**(한 행 같은 높이, 폭은 비율만큼)로 놓는다 → 채움 **99.9%**.
    - ⚠️ **배치에 쓰는 비율은 실치수가 아니라 사진이다.** 지면에 놓이는 건 사진이라 실치수를
      먼저 믿으면 사진이 상자 안에서 다시 레터박스돼 회색 여백이 생긴다. 실치수는 크기 위계(`areaCm2`)에만.
    - ⚠️ 측정은 화면이 하고 결과만 `PortfolioBookData.aspects` 로 넘긴다 —
      `buildPortfolioPages` 는 **순수 동기 함수여야** 미리보기와 PDF 가 어긋나지 않는다.
      비율을 몰라도 문서는 그대로 나온다(전부 정사각 = 옛 동작).
    - ⚠️ **시리즈마다 따로 자르면 꼬리가 텅 빈다** — 7점@6 = 6+1 이고 남은 1점이 6칸 격자의
      한 칸 크기로 혼자 한 장을 먹었다(실측 17장 중 3장이 지면점유 5%). `balancedSplit` 으로 4+3.
      다만 남는 게 정원의 60% 이상이면 꽉 찬 페이지를 지킨다(11@6 → 6+5).
    - ⚠️ **자동 편집(`design.auto`)의 밀도는 전체 작품 수로 정한다.** 시리즈만 보면 27점을
      5시리즈로 나눈 작가가 "시리즈마다 6점이니 넉넉하게"가 되어 **27장이 전부 같은 구성**이 된다(실측 20장 연속).
    - ⚠️ **격자 밀도를 여러 개 섞지 말 것** — 2점→4점→6점 교대는 리듬이 아니라 '일관성 없음'이다.
      변주는 `feature`(1점 크게+2점 작게)와 **그 지면에서 가장 좋은 격자 하나**의 교대가 만든다.
    - ⚠️ **배열(열×행)은 판형만 보고 정하면 안 된다** — 같은 '2점씩'이 A4세로 21% / A4가로 45% 다.
      행이 늘면 캡션 자리를 **행 수만큼** 무는데 그 비용을 아무도 안 재고 있었다. `solveGrid` 가
      후보를 만들어 재고, **렌더와 같은 함수**를 자동 편집도 부른다(판단과 결과가 어긋나지 않게).
      ⚠️ 점수를 **면적만으로** 두지 말 것 — 2열×1행이 3% 넓다고 뽑혔는데 결과는 아래 절반이 통째로 빈 페이지였다.
      ⚠️ 배열은 **정원 기준으로 한 번만** 푼다(장마다 풀면 쪽마다 작품 크기가 달라진다).
    - ⚠️ **캡션 예약은 그 장의 작품이 아니라 전체 작품에서 뽑는다** — 장마다 잡으면 캡션 긴 작품이
      있는 장만 칸이 작아진다(실측 272 ↔ 294px). 4점 이상 격자는 보조 정보를 **한 줄**로 접을 것
      (세 줄이면 2행에서 A4가로 본문의 32%). 6점 목록은 제목도 한 줄로 자른다.
    - ⚠️ **2점이 남았을 때 '2점씩'은 지면을 못 채운다** — A4세로에 정사각 둘을 쌓으면 각 점이
      폭의 44% 밖에 못 쓰고 좌우가 빈다(27%). '크게+작게'로 놓으면 32% 이고 의도가 보인다.
      사용자가 '2점씩'을 **직접** 골랐으면 그대로 존중한다.
    - ⚠️ **저장된 설정이 있으면 `auto` 를 켜지 말 것**(`normalizePdfDesign`) — 이미 배치를 고른
      사람에게 다른 배치가 나오면 "내가 만든 게 사라졌다"가 된다. 새 사용자만 자동이 기본.
    - ⚠️ **새 배치를 만들 때 캡션 줄바꿈을 세지 않으면 조용히 잘린다** — `titleLines` 는
      "제목 줄을 그리는가"이지 "몇 줄이 되는가"가 아니다. `feature` 의 보조 칸이 그 실수로
      17px 을 잘라먹었고 **채점 하니스가 잡았다**(눈으로는 못 본다).
    - ⚠️⚠️ **지표가 멀쩡한 디자인을 실패로 찍으면 없느니만 못하다.** 채점기를 만들며 지표 버그
      넷을 고쳤다 — ①여백 비대칭을 전 페이지에서 재면 러닝 머리말 때문에 세로 중앙 정렬 페이지가
      전부 최악으로 나온다(작품 장만·본문 상자 기준) ②위계를 크기 편차로만 재면 1~6점 작가에게
      "작품을 더 그려라"가 된다 ③'빈 장'을 여백 합계로 재면 연락처가 걸린다(내용 높이 20% 미만으로)
      ④칸 높이 편차는 **의도**(파노라마가 든 행은 낮다)와 사고를 못 가려 폐기하고 단위 테스트로 옮겼다.
    - **임계값은 레퍼런스에서 나온다** — 지면점유는 실제 작가 포트폴리오 5종 실측
      (`golden2.py`: 1점 42.2% / 2점 48.7% / 3점 49.9% / 4점 56.1%). **6점/쪽 골든은 n=5 에
      116.5% 라 못 믿는다**(양면 스프레드가 한 장으로 잡힌 값) — 4점 값을 쓴다.
    - ⚠️ **표지 한 줄 소개는 없앴다**(2026-09-04 사용자 요청). 실서버 작가 81명 중 채운 사람이 **0명**이라
      자리만 차지하고 구성을 흔들었다(`coverBandTop` 하단 28.7% 공백의 원인이 이거였다).
      `PdfDesign.coverTagline`/`coverTaglineText`·`COVER_SHOWS_TAGLINE` 전부 제거. `Portfolio.tagline` 자체는
      공개 홈페이지가 쓰므로 **남겨 둔다** — 표지에만 안 싣는다.
    - ⚠️⚠️ **여러 점을 놓을 땐 세로 기준선(칼럼)에 맞출 것.** 정렬 격자를 처음 넣었을 때 한 행의 작품을
      폭만큼만 붙여 놓고 **행 전체를 가운데 정렬**했는데, 행마다 비율 합이 달라 이음매와 좌우 끝이
      장마다 다른 x 에 와서 **삐뚤빼뚤해 보였다**(사용자 지적). 지금은 행을 **같은 폭의 칸**으로 나누고
      작품을 칸 안에서 가운데 둔다. 칸 폭은 `cols` 가 아니라 **그 행의 점수**로 나눈다 —
      2점만 남은 4점 격자에서 남은 칸을 비워 두면 파노라마가 칸 하나에 갇혀 반쪽이 된다(실측 396 ↔ 836).
      좌우 대칭이라 중앙선은 그대로 맞고, 높이는 여전히 기준 H 를 넘지 않아 마지막 한 점이 혼자 커지지 않는다.
    - ⚠️ **배치 목업의 작품 수는 그 배치 정원의 배수로 줄 것**(`worksMocks`). 6장 고정으로 뒀더니
      균형 분할(6@4 → [3,3]) 때문에 '4점씩' 목업이 **3점으로 그려져 픽토그램이 거짓말을 했다**(사용자 지적).
    - 결과(마은영 27점): 37쪽 → **18쪽** · 채움 67~85% → **99.9%** · 크기편차 0.14 → **0.74** ·
      같은 구성 최대 연속 27 → **2** · 거의 빈 장 5 → **0** · 채점 **94.4/100** · 잘림 0 유지.
      합성 검증 40조합 평균 **92.0점**. 회귀는 `portfolioArtDirection.test.ts`(28개)+`score.mjs`.

45b. **실제 작가 데이터로 뽑아 보고서야 보인 것들** (2026-09-13, 하니스 `scratchpad/pf/combos.mjs`·`review.mjs`·`coverage.mjs`)
    ⚠️ 2026-11-30 에 다시 75권 전부로 재서 고쳤다(규칙 93) — 설명이 실리는 자리·캡션 자리·라벨 옆/아래·연락처·이어지는 쪽은 **규칙 93 이 먼저다**. 회색 판 금지·열 폭·ArtLink 이름 금지·설명을 자르지 않기는 그대로.
    실서버 작가 6명 × 조합 20개를 **진짜 PDF 로** 뽑아 외부 리뷰를 받았다. 합성 데이터(`data.mjs` 색면 4명)로는
    한 번도 안 보이던 결함이 다섯 나왔다. ⚠️ 공통점: **전부 '넘치지 않는' 결함**이라 `audit.mjs` 가 구조적으로 못 잡는다 —
    텅 빈 페이지는 절대 넘치지 않는다.
    - ⚠️⚠️ **작품 그림 뒤에 연회색 판(`softPanel`)을 깔지 말 것.** 그림은 자르지 않으므로(§18) 슬롯 비율과
      그림 비율이 다른 만큼 판이 드러난다. 실측: 표지 4점 격자는 판의 **30%** 만 그림이 덮었고(70% 가 회색),
      전면 배치 작품 페이지는 **65%** 라 27쪽 내내 좌우로 회색 띠가 붙었다. 매트로도 안 읽힌다 —
      매트는 사방이 균등한데 이건 **한 축만 뜬다**. 보는 사람은 '파일이 깨졌다'고 읽는다.
      격자(`gridWorksPage`)는 이미 칸을 비율대로 잡아 판이 안 보였는데(실측 덮음 100%) **그 개정이
      표지와 전면 배치에는 안 갔던 것**이다. 남은 자리는 둘뿐: `coverFullTint` 의 전면 틴트 배경, 표지에서 **비운 칸**.
    - ⚠️⚠️ **칸 폭을 균등 분할하지 말 것 — 그 행에서 제일 넓은 작품이 나머지를 다 끌어내린다.**
      파노라마 한 점이 섞이면 행 전체가 그 점에 맞춰 납작해지고 좁은 작품 옆은 빈다(가로 판형 4점에서 **8%**).
      그렇다고 **행마다 비율 합으로 나누면 2026-08-31 의 '삐뚤빼뚤' 로 되돌아간다.**
      답은 **열 폭을 페이지 단위로 한 번** 정하는 것 — 각 열 폭 = 그 열에 오는 작품들의 **최대 비율**.
      모든 행이 같은 열 폭을 쓰니 이음매·좌우 끝은 맞고, 폭이 비율을 따르니 낭비가 사라진다.
    - ⚠️ **4점 이상 격자에는 설명을 싣지 않는다.** 칸마다 요약 두 줄을 예약하면 가로 판형 2행에서
      **지면 높이의 47%** 가 캡션 예약이 된다. 설명은 1점·2점 구성에서 읽는다.
    - ⚠️ **세로 지면에서 뮤지엄 라벨은 옆이 아니라 아래.** 옆에 두면 작품이 본문 폭의 56% 에 갇혀
      **지면의 15.5%** 밖에 못 쓴다(골든 42%). 아래로 내리면 **36%**. 실제 미술관 라벨도 작품 아래에 붙는다.
      가로 지면은 반대(높이가 먼저 걸린다) — **판형으로 가른다.**
    - ⚠️ **가로 지면 + 세로 작품이면 hero 도 캡션을 옆에.** 아래 두면 그림이 높이에서 먼저 걸려 22~24% 다(실측 33% 로 회복).
    - ⚠️⚠️ **이어지는 장에 두세 줄만 남기지 말 것.** 나누는 함수가 앞 장을 꽉 채우고 남은 걸 넘기므로
      `CV (계속)` 이 지면의 **30%·30%·17%**, `약력 (계속)` 이 **16%** 인 장이 나왔다. 쪽수를 늘리지 않고 고르게 펴는
      방법은 하나다 — **같은 쪽수를 유지하는 가장 작은 용량**을 이분탐색으로 찾는다(`evenPages`).
    - ⚠️⚠️ **작가가 문장마다 친 엔터를 그대로 `<br/>` 로 내보내면 한 단어짜리 행이 생긴다.**
      그렇다고 "빈 줄만 문단" 규칙을 넣으면 **더 나쁘다** — 실데이터에서 박기량 작가노트(246자)·오무 약력(1246자)은
      **빈 줄이 하나도 없어** 통째로 한 덩어리가 된다. `proseText` 가 **글의 모양을 보고 가른다**:
      연도로 시작하는 줄이 40% 이상이거나 짧은 줄이 60% 이상이면 **목록**(경력·학력)이라 줄을 지키고, 아니면 잇는다.
      ⚠️ 반드시 **문단으로 쪼개기 전에** 통과시킬 것 — 높이 추정과 렌더가 같은 문자열을 봐야 한다(§19).
      ⚠️ 저장된 원문은 안 건드린다. 공개 홈페이지는 작가가 친 그대로 보여준다.
    - ⚠️ **쪽번호를 빼먹지 말 것.** 20~30쪽 문서에서 심사자가 "12쪽 작품"이라고 부를 수 없으면 문서가 아니라 이미지 묶음이다.
      `page()` 가 자리표(`<!--FOLIO-->`)를 심고 `buildPortfolioPages` 가 마지막에 번호로 바꾼다 —
      장을 만드는 곳이 여럿이라 각자 세게 하면 반드시 어긋난다. 표지는 1쪽으로 세되 찍지 않는다.
    - ⚠️⚠️ **`MADE WITH ARTLINK · artlink.cc` 를 되살리지 말 것**(연락처 장에서 삭제). 이 PDF 는 작가가
      갤러리·공모에 내는 **작가의 문서**다. 우리 이름을 박는 건 남의 제출물을 우리 홍보물로 쓰는 것이고,
      받는 쪽엔 '무료 툴로 만들었다'는 신호다. **끄는 옵션도 답이 아니다** — 기본값이 켜져 있으면 대부분 그대로 나간다.
    - **지면점유 기준을 골든 절대값으로 두지 말 것** (`coverage.mjs`). 골든(1점 42.2%~4점 56.1%)은 전부
      **세로 판형 도록**이라, 판형과 작품 비율이 어긋나면 **기하학적으로 도달 불가능**하다 —
      가로 지면에 정사각 4점은 최선이 **25%** 다(2열2행은 가로 절반이, 1행 4점은 세로 절반이 빈다).
      그래서 골든은 참고 열로 두고 판정은 **회귀 방지**(`coverage-baseline.json`)로 한다.
      ⚠️ 나빠졌는데 기준선을 갱신해 통과시키지 말 것 — 갱신은 **의도한 개선을 기록할 때만**이다.
    - ⚠️⚠️ **본문 정렬 기본값은 양쪽맞춤**이고, **CV 약력은 그 설정을 아예 무시하고 있었다**(`text-align` 자체가 없었다).
      공개 홈페이지(`HomepageView`)의 작가노트·약력이 이미 양쪽맞춤이라, 같은 글이 PDF 에서만 들쭉날쭉하면
      두 화면이 다른 문서처럼 보인다. ⚠️ 양쪽맞춤이 **html2canvas(PDF 경로)에서도 유지되는지 반드시 확인할 것** —
      화면은 CSS 가 맞추지만 PDF 는 글자를 다시 그린다. 실측으로 유지됨을 확인했다(`scratchpad/pf/justify.mjs`).
    - ⚠️⚠️ **캡션의 설명(지금은 `descBlock`, 늘 왼쪽)은 본문 정렬을 따르지 않는다.** 캡션의 일부지 읽는 글이 아니다.
      ①가운데 캡션인데 설명만 왼쪽이면 **그 한 줄만 페이지 중심에서 밀려 보인다**(가운데 640px 상자 안에서 왼쪽에 붙는다).
      ②양쪽맞춤을 따르게 두면 **300px 짜리 옆 캡션 칸에서 낱말 사이가 벌어진다** — 양쪽맞춤은 줄이 충분히 길 때만 예쁘다.
      캡션이 가운데면 가운데, 아니면 왼쪽. 본문 정렬은 산문 페이지·라벨 설명에서만 쓴다.
    - ⚠️⚠️ **작품 설명을 자르는 옵션(`desc:'short'` = 요약 2줄)을 없앴다** (2026-09-13 사용자 지적).
      포트폴리오는 작가가 자기 작업을 설명하는 문서다. 거기서 작가가 쓴 글을 2줄에 맞춰 잘라내고
      `…` 를 붙이는 건 말이 안 된다 — 문장 한가운데서 끊긴 설명은 없느니만 못하다.
      (드러난 계기: 캡션을 작품 **옆** 300px 칸으로 옮겼더니 같은 2줄이 **46자**가 됐다.
      그때 "옆 칸은 줄을 더 주자"로 고쳤는데, 그건 증상만 미룬 것이었다.)
      **지금 규칙 셋**:
      ① 설명은 `싣지 않음 / 작품 설명 싣기` 둘뿐이다. `DescDepth = 'none' | 'full'`.
      ② **자르지 않는다** — 지면에 들어가는 만큼만 싣고 나머지는 뒤 「〇〇 이야기」 장으로 잇는다(`descSplit` 의 `rest`).
        작품 아래에 둘 땐 지면의 **22%** 까지만 쓴다(주인공은 작품이다). 옆 칸은 남는 높이를 다 쓴다 —
        거긴 설명을 늘려도 **작품이 작아지지 않는다**(그림 폭이 이미 정해져 있다).
      ③ 설명은 **한 장에 작품 한 점**인 구성(`hero`·`label`)에서만 싣는다. 격자에서 4점의 설명을
        각각 뒤로 이으면 책이 글 페이지로 뒤덮인다. 화면에서도 그 구성이 아니면 이유를 적어 비활성한다.
      ⚠️ 옛 저장값 `'short'` 는 **'full' 로 올린다** — 잘린 글을 그대로 두느니 전문을 싣는 게 낫다.
    - ⚠️ 리뷰 지적을 그대로 받지 말고 **재 볼 것**. 이번에도 "오무 CV 한 줄이 1090px(90자)" 는 실측 541px(42자)였고,
      "김다은 작가노트 계속 장이 3줄" 은 실측 84% 로 차 있었다. 진짜 긴 줄은 **작가노트 64자**였다.
      ⚠️ 반대로 "마은영 캡션에 재료·치수가 없다" 는 데이터가 아니라 **그 조합을 `worksCaption:'minimal'` 로 뽑은 탓**이었다 —
      조합을 만든 쪽의 설정이 결함으로 보고되는 일이 있으니, 재현 설정을 함께 볼 것.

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

48. **배너 슬라이드는 모바일 전용 이미지를 따로 받는다** (`HeroSlide.mobileImageUrl`, 2026-09-16)
    3:1 배너는 375px 폰에서 높이 **125px** 로 줄어 포스터 안 글씨가 안 읽힌다 — 어떤 카드 레이아웃으로도
    포스터에 **구워진** 글씨는 못 살린다. 답은 아트디렉션: 관리자가 세로형(4:5 권장)을 따로 올린다.
    - `HeroSlider` 가 `<picture>` + `<source media="(max-width: 639px)">` 로 고른다. 경계는 Tailwind `sm` 과 같은
      `HERO_MOBILE_MEDIA` 상수 하나 — media 문자열과 `useMediaQuery` 가 **같은 값**을 써야 비율 하한이 맞는다.
    - ⚠️ 트랙 비율은 **슬라이드별로** 들고 최솟값을 매번 다시 구한다. 창 폭이 경계를 넘으면 브라우저가 소스를
      바꿔 onLoad 가 다시 오는데, 누적 min 으로 두면 옛 소스(가로 3:1)의 비율이 남아 세로 이미지가 갇힌다.
      비율 하한도 다르다 — 데스크톱 1.2, 모바일 0.8(4:5).
    - ⚠️ 트랙은 하나라 **가장 세로로 긴 슬라이드**가 높이를 정한다. 한 슬라이드에만 모바일 이미지를 올리면
      나머지 가로 배너는 그 높이 안에서 위아래 띠가 생긴다 — 올리려면 **전부** 올리는 게 맞다.
    - 모바일 이미지가 없고 띠가 얇으면(<200px) 제목·설명·바로가기를 사진 **아래 카드**로 내린다(종전 동작 +
      제목 두 줄 허용). 이건 폴백이지 해결이 아니다.
    - 관리자 [히어로 관리] 폼에 두 번째 업로드 칸. 삭제 때 모바일 파일도 함께 지운다(orphan 방지). 그 아래 [사진 위 글자 색] 칸(`components/admin/HeroToneField.tsx`) —
      자동이면 "이 사진이면 [자세히 보기]는 검은 글자, 제목은 …" 을 미리 알려 준다(`autoTones`, 사진 좌표로 어림한 자리).
    - ⚠️⚠️ **크기를 정하는 상자와 트랙을 한 요소에 합치지 말 것 — 사파리에서 사진이 잘린다** (2026-10-01 신고 "모바일에서 사진이 자꾸 짤려").
      트랙 하나에 `aspect-ratio` + `max-h` 를 걸고 슬라이드·사진을 `h-full` 로 잡았더니, WebKit 이 그 `height:100%` 를
      **max-height 로 깎이기 전 높이**로 계산했다. 상한에 걸리는 화면마다 사진 칸이 트랙보다 커져 `object-contain` 이 지킬 상자가
      없어지고 **아래가 잘렸다**(트랙이 세로로 스크롤되기까지). 실측(WebKit): PC 사파리 1280×720 에서 3:1 배너의 **77.6%** 만 보임 ·
      아이폰 13 가로 95.7% · **4:5 모바일 이미지를 올린 아이폰 13 세로 95.3%** · 16:9 배너는 46~57%. **크롬은 전부 100%** 라
      개발 중엔 한 번도 안 보였다. 지금은 바깥 상자(`data-hero-frame`)가 비율·상한만 정하고 트랙과 `<img>` 는 `absolute inset-0` —
      절대 위치는 퍼센트 높이 해석에 기대지 않는다.
      ⚠️ **E2E 는 크롬만 돌아 이걸 못 잡는다.** 배너를 고치면 `scratchpad/hero/matrix.js`(크롬+WebKit × 화면 8 × 구성 8 = 128조합,
      보임 100%·세로 스크롤 없음·가로 넘침 없음)를 돌릴 것. WebKit 은 `bash scratchpad/hero/setup-webkit.sh` 로 **sudo 없이** 띄운다
      (`npx playwright install-deps` 는 root 가 필요해 이 WSL 에서 못 쓴다 — 라이브러리를 `~/.cache/wk-deps` 에 풀고 래퍼로 실행).
      구조는 `frontend/src/__tests__/heroSlider.test.ts` 가 소스로 고정한다.
    - **사진 위 글자 색은 그 자리 밝기로 검정/흰색을 고른다**(2026-10-05 사용자 결정, `lib/heroTone.ts`). 예전엔 흰색 고정이라 실서버 이벤트 배너(밝은 종이색)에서
      [자세히 보기]가 **1.1:1**(사실상 안 보임)이었다. 기준: 요소가 **실제로 놓인 상자**(DOM 으로 잰다)의 픽셀 → 흰 글자는 가장 밝은 10%, 검은 글자는 가장 어두운 10% 대비로
      명암비(WCAG)가 큰 쪽(`pickTone`). 픽셀은 업로드 때 만든 **t240 썸네일**로 잰다(원본을 다시 안 받는다, 없으면 원본 · `fetchImage` 경로 — 규칙 16). 못 읽으면 흰색(예전 모습).
      관리자가 슬라이드마다 '자동/검정/흰색'으로 고정할 수 있다(`HeroSlide.textTone`, 마이그레이션 `20261005120000_hero_text_tone`, null = 자동) — 사진 위 글자 전부에 걸리고,
      얇은 배너의 아래 줄(띠 색 위, 단색이라 늘 자동이 맞다)에는 안 건다. 띠 색도 같은 썸네일 평균으로 만든다(`bandColor`, 예전 `extractColor` 와 같은 0.6배).
      ⚠️ **[자세히 보기]는 사진의 오른쪽 위**, 제목은 사진의 왼쪽 아래 — **틀이 아니라 사진**(contain 자리, `containRect`) 기준이다. 비회원 1280·1366px 은 사진 양옆에 88~110px
      여백(`bg-gray-100`)이 생겨, 틀 기준이면 글자가 사진과 여백에 반씩 걸쳐 어느 색도 안 읽힌다. ⚠️ 여백 색은 `colorLum`(1px 캔버스)으로 읽을 것 — Tailwind v4 는 `oklch()` 라
      rgb 파서로는 못 읽어 연회색 여백 위에 흰 글자를 골랐다. 한 장뿐이면 사진 위 넘김 표시를 그리지 않는다.
      실측은 `scratchpad/hero/tone.js`+`tone_check.py`(크롬+WebKit 63장, 스크린샷 픽셀로 다시 잰다): 잘못 고른 자리 77 → 0. 회귀 `heroTone.test.ts`(20) · 백엔드 `hero.test.ts`.
    - ⚠️ **적을 게 없는 캡션 줄은 그리지 않는다** — 배너에 글씨가 다 들어 있어 제목을 공백으로 둔 한 장짜리(2026-10 실서버)에서
      사진 아래에 빈 색 띠만 남았다. 제목·설명(공백 제외)·바로가기·넘길 슬라이드 중 하나라도 있을 때만 그린다.
      회귀: `backend/src/routes/__tests__/hero.test.ts`.
    - ⚠️⚠️ **[자세히 보기]·광고 링크가 우리 사이트면 같은 탭** (2026-10-17, `lib/siteLink.ts` `openSiteLink`). 관리자는 우리 화면도 `https://artlink.cc/exhibitions` 처럼
      **전체 주소**로 적는다(실서버 배너가 그랬다). 예전엔 `http` 로 시작하면 새 창이라 ① 휴대폰에서 뒤로가기로 홈에 못 돌아왔고 ② `window.open` 이 이 탭의 sessionStorage 를
      **복사**해 가서 비회원 둘러보기(규칙 64)의 방문 번호·화면 순번이 두 탭에서 겹쳤다 — 원래 탭으로 돌아와 본 화면을 서버가 버렸다(크롬·WebKit 실측:
      홈 → 새 탭 모집공고 → 닫고 작가 → 갤러리 가 '홈 → 모집공고 → 갤러리' 로 남았다). 우리 주소 = 지금 열린 주소 · `SITE_HOSTS`(artlink.cc · www · onrender).
      우리 사이트라도 **파일**(`/uploads/`·`/terms/`·`/artlook/`·확장자)은 새 창. 바깥 사이트는 `noopener` 로. 관리자 링크를 여는 곳을 새로 만들면 이걸 쓸 것.
      회귀: `siteLink.test.ts`(9 — 판정 + 두 화면 소스 가드).

49. **작가 홈페이지 v2 — 작품이 먼저, 이름이 마스트헤드, `/@핸들`** (2026-09-16, 사용자 결정. 실서버 작가 31명 센서스 뒤)
    작가들이 공개 페이지를 자기 홈페이지처럼 쓰고 싶어 하는데, v1 은 ArtLink 'HomePage' 라벨 → 작은 이름 → 약력 →
    경력 → 작품 순이라 **ArtLink 안의 프로필**로 읽혔다. `components/shared/HomepageView.tsx` 를 다시 짰다.
    - **순서**: 이름(큰 글자, 테마 글꼴) + 한 줄 소개 + 액션 줄 → **대표작**(미술관 벽처럼 작품 왼쪽·라벨 오른쪽 아래) →
      작품(시리즈별 **정사각 칸 격자**) → 작가노트 → 약력 → 경력 → 파일 → 방명록. ⚠️ 2026-09-25 부터 이 순서가 **탭**이다(규칙 56). 'HomePage' 라벨·붉은 세로줄·뒤로가기 삭제.
      상단바는 사용자 결정으로 **그대로**(축소·제거 안 함). ⚠️ **2026-11-14 에 바뀌었다** — 홈페이지 주소에서는 아트링크 상단바·하단 탭바를 그리지 않고 홈페이지 자신의 머리(`SiteHeader`)를 그린다(규칙 82, 사용자 승인 계획).
      순서도 표지(이름·소개·버튼 | 대표작) → 탭으로 바뀌었다 — 미술관 벽 배치 대표작(`Hero`)은 없앴다.
    - **작품 격자는 같은 크기의 정사각 칸**(`lib/columnGrid.ts`, 2026-09-22 사용자 결정 "오와열을 맞춰라"). 데스크톱 3열·좁은 폭(<640) 2열,
      열 폭은 컨테이너에서 **한 번** 정하고 **칸 높이 = 열 폭**. 그림은 칸 안에 비율대로(contain) **정가운데** — 가로 그림은 위아래가, 세로 그림은
      좌우가 빈다. 칸에 배경·테두리가 없어 빈 자리는 상자가 아니라 매트처럼 읽히고, 이음매·오른쪽 끝·윗선·아랫선·캡션 줄이 전부 맞는다.
      ⚠️ 같은 날 첫 번째 안은 '칸 높이 = 행에서 가장 높은 그림(상한 1.3배) + 바닥 정렬'이었다 — 캡션 줄은 맞았지만 행 높이가 달라 윗선이 어긋났고,
      사용자가 옛 정사각 칸 방식을 다시 꺼냈다(`maxRowRatio` 옵션으로 남아 있다, 기본 1). 비율은 **서버가 업로드 때 잰 `PortfolioImage.width/height`**(`lib/imageDims.ts`, sharp, EXIF 회전 반영).
      옛 작품은 null → 화면이 로드 후 재서 다시 놓는다(튄다). **Render 셸에서 `scripts/backfill-image-dims.ts` 를 돌릴 것.**
      ⚠️ **2026-09-16~22 는 정렬 격자(justified rows — 행 높이 같고 폭은 비율만큼)였다가 되돌렸다.** 세로 이음매가 행마다 다른 자리에 오고
      마지막 행은 키우지 않아 오른쪽 끝이 들쭉날쭉했다(실측 이음매 369/441·348/372·370/394, 오른쪽 끝 1007·1232·1062). 시리즈마다 격자를
      따로 짜니 3~4점짜리 시리즈에선 **거의 모든 행이 마지막 행**이었고, 실서버 작품이 대부분 정사각 근처라 비율대로 폭을 줘서 얻는
      여백 절약도 거의 없었다. 되살리지 말 것 — 사진이 수십 장 이어지는 화면(피드)이라면 맞지만 시리즈별 3~4점 벽에는 안 맞는다.
      PDF 엔진의 정렬 격자(`portfolioFormats.ts`, 규칙 45·45b)는 **별개**다 — 거긴 열 폭을 페이지 단위로 정해 이음매를 맞춘다.
      ⚠️ **시리즈 없는 작품 묶음에도 머리말을 단다**(`lib/artwork.ts ungroupedLabel` → '그 밖의 작품', 2026-09-23 사용자 지적). 시리즈가 하나라도 있으면
      시리즈 없는 작품들이 앞 시리즈 격자 바로 아래에 이어져 **그 시리즈의 계속**으로 읽혔다(양현서: '의자 시리즈' 2점 아래 5점). 시리즈가 하나도 없으면 머리말 없음.
    - **미술관식 캡션** `museumCaption()`: `작품명, 연도 / 재료 / 크기`. 종전 한 줄(크기 / 재료 / 연도)은 순서가 거꾸로였다.
      PDF 캡션(`captionParts`)은 그대로다 — 인쇄 관례를 실측해 맞춘 것이라 여기 규칙을 그쪽에 옮기지 말 것.
    - **테마**(`lib/homepageTheme.ts`): `designConfig` 의 bg/ink/accent/font 를 PDF 와 **같은 함수**(`portfolioColors.resolvePalette`,
      `portfolioFonts.FONT_PRESETS`)로 푼다 — 한 디자인, 두 출력. 안 골랐으면 사이트 기본 톤(흰·검정·accent·Pretendard).
      ⚠️ 안쪽 부품은 **`var(--hp-…)` 만** 쓴다. `text-gray-500` 을 쓰면 어두운 배경에서 안 보인다(방명록도 `currentColor` 투명도로 바꿨다).
      ⚠️ PDF 기본 글꼴은 명조, 웹 기본은 고딕 — **고르기 전까지는** 각자 제 기본이고 고르면 둘이 같다.
      ⚠️⚠️ **웹 테마는 작가가 [홈페이지] 편집에서 직접 고른 뒤부터만 적용한다**(`designConfig.webTheme: true`, 2026-09-17 배포 전 점검 → 사용자 결정).
      이 기능 전에 PDF 제작 화면을 한 번이라도 만진 작가는 그때 값이 designConfig 에 **자동 저장**돼 있다(글꼴은 안 골라도 기본 '명조'가 함께).
      그대로 읽으면 본인이 고른 적 없는데 공개 홈페이지가 명조·어두운 배경으로 바뀐다. 표식이 없으면 `themeKeysFrom` 이 색·글꼴을 사이트 기본으로 돌려준다.
      같은 점검에서 나온 저장 경로 결함 둘도 `lib/homepageTheme.ts` 가 막는다 —
      ① **홈페이지 저장은 스타일을 안 건드렸으면 designConfig 를 아예 안 보낸다**(`themeSavePatch` → null). 예전엔 매번 웹 기본 키 전체
      (`bg:white·font:gothic·accent:red`)를 써 넣어, 그 작가의 **PDF 가 조용히 바뀌었다**(`bg`·`font` 가 생겨 '저장된 선택'으로 읽히며 자동 편집 꺼짐 · 명조→고딕 · 무채→빨강).
      처음 고를 땐 **화면에서 본 네 값 전부 + 표식**을 쓴다(바꾼 키만 쓰면 남아 있던 PDF 용 크림색 글자가 아이보리 배경에 얹힌다), 그 뒤로는 바뀐 키만.
      `auto` 는 저장 시점의 값으로 못박는다. ② **PDF 제작 화면의 저장은 `keepWebOnlyKeys` 로 대표작·표식을 들고 간다** — 서버가 designConfig 를
      통째로 갈아끼워서, PDF 에서 색 하나만 바꿔도 홈페이지 대표작이 사라졌다. ⚠️ designConfig 에 **웹 전용 키를 새로 만들면 `WEB_ONLY_KEYS` 에 추가할 것.**
      회귀: `homepageV2.test.ts`(23) · `e2e/tests/53-release-homepage-v2.spec.ts`(13, payload 를 가로채 확인).
      대표작은 `designConfig.heroImageId`(없으면 첫 작품). `coverImageIds` 를 쓰지 말 것 — 그건 표지 **칸** 배열이라
      `[id]` 하나만 넣으면 4칸 표지가 세 칸 비어 나간다. 글꼴 프리셋은 `lib/portfolioFonts.ts` 로 분리했다(웹이 2,000줄 PDF 엔진을 안 물게).
    - **주소 `/@handle`**(`User.handle`, 마이그레이션 `20260916120000_handle_and_image_dims`). 규칙은 `backend/src/lib/handle.ts`
      **한 곳**(인스타 아이디 규칙: 소문자·숫자·`.`·`_` 3~30자, 예약어). 프론트 `lib/handle.ts` 는 **같은 정규식의 거울** — 바꾸면 둘 다.
      ⚠️⚠️ **작가와 갤러리가 이름공간 하나를 나눠 쓴다**(2026-09-16, 갤러리 홈페이지도 `/@handle` 이 되면서).
      `/@x` 는 작가일 수도 갤러리일 수도 있으므로 **한쪽이 쓰면 다른 쪽은 못 쓴다** — 안 그러면 그 주소가 누구를 가리키는지 정해지지 않는다.
      중복 검사는 `handleTaken(handle, { userId? , galleryId? })` **한 함수**가 `User` 와 `Gallery` 를 **둘 다** 본다.
      새로 핸들을 주는 곳을 만들면 반드시 이걸 쓸 것 — `prisma.user.findUnique` 로 직접 보면 갤러리 쪽이 안 걸려
      **둘 다 같은 주소를 갖고 있는데 에러가 없다**(먼저 조회되는 쪽만 열리고 나머지는 영영 안 열린다).
      `GET /api/handles/:handle`(`routes/handle.ts` → `resolveHandle`)이 `{kind:'artist'|'gallery', id}` 를 돌려주고
      `App.tsx` 의 `HandleRoute` 가 그걸로 어느 화면을 그릴지 고른다(작가 먼저, 없으면 갤러리).
      ⚠️ **공개 페이지가 열릴 때 인스타 아이디로 한 번 자동 생성**(`ensureHandle`, lazy). 남이 먼저 쓰면 만들지 않는다.
      ⚠️ React Router 는 `/@:handle` 을 못 가른다(세그먼트 안 접두). `App.tsx` 의 `HandleRoute` 가 `/:handleSeg` 를 받아
      `@` 를 확인한다. 서버 SEO 라우트는 Express 가 `/@:handle` 을 그대로 받는다(`index.ts`).
      주인 판정은 URL 이 아니라 **응답의 `user.id`** 로(핸들 주소엔 숫자가 없다). 링크는 `artistPath(user)`.
    - **작품 고유 주소 `?work=<id>`**: 2026-11-14 부터 **작품 페이지**(`WorkSheet`, 규칙 82)를 연다 — 검은 작품 창은 거기서 [크게 보기]. 작품 창(아래 설명)에서 넘기면 주소가 따라간다(replace). 창에 **캡션(`museumCaption`)과 좋아요**가 있다
      (2026-09-19 — 같은 작품을 [작가] 탭에서 열면 눌리는데 홈페이지에선 못 눌렀다). 좋아요 상태는 `GET /portfolio/:id` 의 `likedImageIds`(optionalAuth) + `_count.likes`. 서버 `seoMeta` 가 그 작품을
      og:image·제목으로 만든다(`parseSeoWork`). ⚠️ 작품 창의 `onIndexChange` 는 **ref + index 의존성**으로만 부른다 —
      부모가 매 렌더 새 콜백을 주면 "알림 → setState → 새 콜백 → 알림" 무한 루프가 난다(실제로 났다). 부모의 `setSearchParams` 는 함수형.
      2026-10-22 부터 작품 창은 `ImageLightbox` 가 아니라 작품 전용 **`ArtworkViewer`**([사진 | 벽에 걸어 보기] — 규칙 74). 갤러리·전시 사진은 그대로 `ImageLightbox`.
    - **비로그인 방문자에게도 이웃·메시지·방명록 버튼을 보여준다.** 누르면 `setPostLoginRedirect` 로 이 페이지를 기억하고 로그인으로.
      (2026-11-14 부터 [메시지]는 [문의하기] — 비회원이면 로그인 안내, 작가가 '비회원 문의 받기'를 켰으면 그 자리에서 이름·연락처·내용을 받는다. 규칙 82)
      v1 은 버튼을 숨겨 뭘 할 수 있는지조차 몰랐다. 공유(Web Share → 클립보드)·QR(`QrModal`, `qrcode`) 추가.
    - 편집: [홈페이지] 편집 화면 맨 위 `HomepageStylePicker`(배경·글자·강조·글꼴·대표작, PDF 피커와 같은 추천 규칙),
      [프로필] 탭에 홈페이지 주소 칸(중복확인·인스타 아이디 채우기). 미리보기는 `compact` 로 같은 컴포넌트.
    - ⚠️ **숫자 주소는 죽이지 않는다 — 정식 주소로 갈아끼운다.** `/portfolio/:id`·`/galleries/:id` 로 들어와 핸들이 있으면
      `navigate(..., {replace:true})` 로 `/@handle` 이 된다(`location.search` 유지). 앱 안의 링크를 전부 고치는 것보다 이게 확실하다 —
      목록·전시·알림·옛 북마크가 숫자 주소를 들고 있고, 목록 API 가 `handle` 을 안 실어 주면 링크만 고쳐서는 조용히 빠진다.
      (실제로 `/artists` 목록이 `handle` 을 안 내려줘서 눌러도 주소가 안 바뀌었다 — `explore.ts` 의 select 에 추가했다.)
    - 회귀: `backend/src/__tests__/handle.test.ts`(20) · `gallery-archive.test.ts`(공유 이름공간 양방향) ·
      `frontend/src/__tests__/homepageV2.test.ts`(17: 캡션·주소·테마) · `columnGrid.test.ts`(7: 열 격자).
      ⚠️ jsdom 은 레이아웃을 못 잰다 — 격자는 `scratchpad` 하니스로 실제 작가 데이터를 로컬 DB 에 씌워(`import-real.mjs`) 눈으로 봤다.

50. **갤러리 홈페이지 v2 — 작가 페이지와 같은 위계, '함께한 작가' 공개** (2026-09-16, 사용자 결정)
    ⚠️ 2026-11-14 부터 머리·표지·버튼은 규칙 82 — PC 두 칸(왼쪽 이름·소개·버튼 줄·방문 정보·지금 전시 | 오른쪽 사진 4:3 contain), 버튼은 작가 홈페이지와 같은 한 벌. 아래 순서 설명은 그 전 기록이다.
    `pages/GalleryDetailPage.tsx`: 사진 전폭(둥근 모서리·글로우 그림자 삭제 — DESIGN.md 위반이었다) → 이름 마스트헤드(4xl/5xl) →
    지역·리뷰 수 → 연락처 → 이웃·메시지(**비로그인에게도** 보이고 로그인 뒤 돌아온다) → 한 줄 소개(리드) → 소개 → **모집 중 공모
    포스터 카드**(목록 페이지와 같은 210:297) → **함께한 작가** → 지난 전시·아트페어 → 리뷰. 섹션 머리는 작가 페이지와 같은 작은 대문자 라벨.
    - ⚠️ **비어 있는 섹션은 방문자에게 그리지 않는다.** 예전엔 한 페이지에 "등록되지 않았습니다" 가 셋이었다. 주인에게만 채우라는 자리가 보인다.
    - **탭**(2026-09-27, 사용자 요청 "작가 홈페이지처럼") — 마스트헤드 아래 [소개 · 모집 중 · 함께한 작가 · 지난 전시 · 리뷰].
      2026-11-14: [소식](`news`, 지난 전시 다음 — 주인에겐 비어도) 추가 · '함께한 작가' → **'작가'**(id·주소 `artists` 그대로) · 탭 줄은 PC·휴대폰 모두 표지 아래 하나, 누르면 그 탭 내용으로 내려간다(규칙 82, 2026-11-15).
      판정은 `lib/galleryTabs.ts` 한 곳(작가 `homepageTabs` 와 같은 규칙: 빈 탭은 방문자에게 없음 · `?tab=calls|artists|history|reviews`,
      첫 탭은 쿼리 없음, replace · 모르는 값은 첫 탭). 리뷰 탭은 늘 있다(쓰러 오는 곳). 주인에겐 소개·지난 전시가 비어도 보인다(채우러 들어갈 자리).
      막대는 `components/shared/PageTabBar.tsx`(작가 쪽 TabBar 와 같은 모양, 테마 색 대신 사이트 기본 색). 탭 이름이 곧 섹션 머리라 안에서 머리말을 다시 달지 않는다.
      ⚠️ 갤러리 페이지로 보내는 링크가 특정 섹션을 뜻하면 `?tab=` 을 붙일 것(리뷰 → `?tab=reviews`, 기록 → `?tab=history`). 지금은 승인 알림(갤러리 전체)뿐이라 없다.
    - **소개·지난 활동 기록 본문은 서식 있는 글**(2026-09-28, 사용자 요청 "기본적인 워드 형태") — TipTap 편집기(`RichTextEditor`, [수정]을 누를 때만
      받는 lazy 청크, PWA precache 제외) + 도구 막대(제목·소제목·굵게·기울임·밑줄·목록·번호·인용·링크·구분선·되돌리기). 저장은 HTML.
      ⚠️⚠️ **HTML 은 두 번 거른다** — 서버 `lib/richText.ts sanitizeRichText`(sanitize-html 허용 목록, 저장 전)와 화면 `lib/richText.ts sanitizeRich`
      (DOMPurify, 그리기 전). 허용 목록 `RICH_TAGS` 는 두 곳이 같아야 한다(프론트 테스트가 서버 소스와 대조). 글꼴·색·크기·style·이미지는 **받지 않는다**
      (워드에서 붙여 넣은 서식이 페이지 디자인을 깨고, 이미지는 외부 주소 주입 통로). 링크는 http·https·mailto 만, 새 창 + rel.
      ⚠️ 옛 평범한 글은 HTML 로 바꾸지 않는다 — `isRichHtml`(블록 태그로 시작하는가)이 false 면 예전처럼 줄바꿈을 살려 그린다. 편집기에 넣을 때만 문단으로.
      한도는 **보이는 글자 수**(소개 5,000 · 기록 4,000, 태그 제외). ⚠️ 편집기에서 마운트 직후 `editor.getText()` 를 부르면 스키마가 없어 페이지가 죽는다(실제로 났다).
      모양은 `index.css .rich-text` 한 곳 — 편집기 안과 공개 화면이 같은 클래스라 쓰는 모양 = 보이는 모양. 회귀: backend `richText.test.ts`(7) ·
      `gallery-archive.test.ts` 서식 4 · frontend `richText.test.ts`(5) · e2e `58-gallery-richtext.spec.ts`(3 — 도구 막대로 쓰고 방문자 화면의 요소를 센다, API 로 넣은 스크립트가 실행 안 되는지).
      **2026-10-03 — 공모 소개(`Exhibition.description`)·전시 소개(`Show.description`)도 같은 편집기·같은 규칙**(사용자 요청). 규칙 63 의 '서식 있는 소개' 참고.
    - **함께한 작가**는 서버 집계(`GET /galleries/:id` 의 `artists`): 이 갤러리가 운영한 공모(위임받은 아트링크 공모 포함)에 **수락된**
      작가, 최근 순 중복 제거, 탈퇴·비작가 제외, 커버는 포트폴리오 첫 작품. 갤러리 주인·Admin 은 `PATCH /galleries/:id/artists/:artistId`
      `{hidden}` 으로 숨긴다(`Gallery.hiddenArtistIds Int[]`, 마이그레이션 `20260916130000_gallery_hidden_artists`).
      ⚠️ `hiddenArtistIds` 는 응답에 싣지 않는다 — 주인에겐 `artists[].hidden` 으로 온다. 지원 기록은 건드리지 않는다.
      ⚠️ **숨긴 작가는 관리자(주인·Admin)에게 [숨긴 작가] 상자로 따로 모인다** — 예전엔 같은 격자에서 칸 전체를 opacity-40 으로 흐려
      [다시 보이기](11px 회색)가 사실상 안 보였다("숨긴 뒤 되돌리는 곳이 없다" 2026-09-27 신고). 그림만 흐리고 버튼은 또렷하게.
      숨긴 작가만 남아도 관리자에겐 탭이 있어야 한다(`galleryTabs` 의 `canManageArtists`). 버튼도 서버와 같이 **Admin 에게도** 보인다.
    - **갤러리도 `/@handle` 을 갖는다**(`Gallery.handle`, 마이그레이션 `20260916150000_gallery_handle_and_archive`).
      작가와 **같은 이름공간**이다 — 규칙 49 참고. `PUT /galleries/:id/handle`(409 중복) · `GET /galleries/:id/handle-check`,
      고치는 자리는 **연락처 편집 안**(따로 버튼을 두면 저장한 줄 모른다). `GET /galleries/:id` 는 숫자와 `@handle` 을 둘 다 받는다.
      ⚠️ **자동 생성은 없다** — 상호가 한글이면 로마자로 옮길 방법이 없다(작가는 인스타 아이디에서 가져온다). 주인이 직접 정한다.
    - **[이웃 추가]·[메시지]는 갤러리명과 같은 줄 오른쪽 끝**에 작게(2026-09-16 사용자 지정). 아래 블록에 크게 두면
      이름 다음에 읽히는 게 연락처가 아니라 버튼이 된다.
      ⚠️ 2026-11-14 폐기 — 사용자가 "문의하기·이웃 추가·공유 디자인이 튄다, 일관성 없다"고 해 **버튼 한 벌**(한 줄 소개 아래 `ActionRow`: [문의하기] 하나만 채움 + 이웃 추가·찜·공유 글자 링크)로 바꿨다(규칙 82).
      연락처는 그 아래 '방문 정보'로 묶여 버튼 다음에 와도 읽힌다.
    - **지난 활동 기록**(`GalleryArchive`) — 갤러리가 **아트링크 밖에서** 해 온 전시·아트페어를 사후에 적는다
      (제목만 필수, 기간은 자유 텍스트 "2025 가을", 정렬용 날짜·장소·참여 작가·본문·사진 12장은 선택).
      `POST/PATCH/DELETE /galleries/:id/archives[/:archiveId]`, 화면은 `components/gallery/GalleryArchiveRow|Form`.
      ⚠️ 공개 페이지에서 **아트링크 공모와 한 줄로 섞어** 날짜 내림차순으로 그린다 — 어디서 한 것인지 배지로 가르지 않는다.
      보는 사람에겐 둘 다 "이 갤러리가 해 온 일"이고, 작가가 갤러리를 고를 때 읽는 이력이다.
      ⚠️ 사진은 `ownImageUrls` 로 **우리 저장소 주소만**(`/uploads/` 또는 `matchR2Base`) — 커뮤니티·스토리와 같은 주입 방지.
      ⚠️ 수정·삭제는 **기록의 `galleryId` 가 내 갤러리인지** 다시 본다(404) — 안 보면 남의 기록을 내 갤러리 id 로 고칠 수 있다(IDOR).
    - **지난 전시·아트페어 사진은 정사각 칸 격자**(`components/shared/SquarePhotoGrid.tsx`, 2026-09-27 사용자 신고 "무슨 크기냐").
      기록 사진·홍보 사진 둘 다 작가 홈페이지 작품 격자와 **같은 규칙** — 3열(좁은 화면 2열) · 같은 크기 정사각 칸 · 사진은 contain 정가운데.
      ⚠️ 예전 `h-24 w-full object-cover` 로 되돌리지 말 것 — 폭만 늘고 높이는 96px 라 넓은 화면에서 사진이 가로 띠로 잘렸다(CLAUDE.md 18).
      비율을 미리 몰라도 되는 자리라 JS 측정 없이 CSS(aspect-square + object-contain)로 칸을 잡는다.
    - **사진은 여러 장을 한 번에 올린다.** ⚠️ `MultiImageUpload` 는 여러 장을 고르면 `onAdd` 를 **연달아** 부른다 — 받는 쪽은 반드시
      함수형 갱신으로 붙일 것. 기록 폼이 렌더 시점의 `draft` 에 붙여서 **마지막 한 장만 남았다**(`GalleryArchiveForm` 의 `onChange` 는 이제 updater 만 받는다).
      홍보 사진은 한 장씩 [등록]이던 것을 여러 장 + 사진마다 설명(`renderBelow`)으로 바꿨고, 고른 순서대로 올린다 — 서버도 **올린 순서(createdAt asc)** 로 내려준다
      (desc 면 한 묶음이 거꾸로 섰다). 홍보 사진 삭제는 확인을 거친다(× 가 터치 기기에서 늘 보이고 서버가 파일까지 지운다).
      업로드 칸 미리보기도 정사각 + contain(지원서 작품 사진 포함 — 예전엔 가운데만 잘라 보였다).
    - 회귀: `backend/src/__tests__/gallery-artists.test.ts`(4) · `gallery-archive.test.ts`(13) · `exhibition-extended.test.ts`「올린 순서대로」 ·
      `frontend galleryTabs.test.ts`(5) · e2e `57-gallery-tabs.spec.ts`(2 — 탭 주소·새로고침·폴백, 숨기기→[숨긴 작가]→다시 보이기, 방문자 응답·화면에서 빠지는지) ·
      e2e `56-gallery-photos.spec.ts`(2 — **다섯 장을 한 번에 골라 다섯 장이 남는지 · 칸이 같은 크기 정사각이고 열·행이 맞는지**를 잰다).

51. **작가 온보딩 — 업로드가 첫 행동, 그다음 5칸 완성도** (2026-09-16)
    가입 직후 프로필 폼에 떨어지고, 무엇이 비었는지 알려주는 화면이 없었다(캡션 전부 빈 작품 76%, 공개 작품 있는 작가 31/81).
    - **가는 곳**: `lib/postLoginRedirect.ts` 의 `resolvePostLoginPath(role, fetchPortfolio)` — 기억해 둔 곳 > 작품 0점 작가는
      `/mypage?tab=homepage-edit` > 마이페이지. `LoginPage`·`AuthCallbackPage` 둘 다 이걸 쓴다(가입 완료도 같은 함수).
    - **완성도 판정은 `lib/completeness.ts` 한 곳**(작품 3점 · 작품 정보 · 작가노트 · 약력 · [작가] 탭 소개). 보여 주는 곳은 셋이다(2026-10-02):
      ① **로그인 팝업**(아래) — 입력을 유도하는 일은 이게 맡는다 ② **홈페이지 편집 화면의 완성도 한 줄** ③ **[프로필] 탭의 한 줄**(`ArtistHomepageLine`).
      ②③ 은 같은 부품 `components/shared/CompletenessLine.tsx`("N/5 완료 · 남은 것" + 남은 항목 칩) — 편집 화면은 칩이 버튼(그 자리에서 묶음을 바꾼다),
      프로필은 링크(편집 화면의 그 칸으로). 다 채우면 스스로 사라진다.
      ⚠️⚠️ **상자형 체크리스트(`ArtistChecklist`)는 없앴다 — 되살리지 말 것**(2026-10-02 사용자 지적 "지저분하다" → 결정: 프로필 탭에만 한 줄).
      진행 막대 + 5칸 목록(작품 0점이면 3단계 '시작하기' 패널)이 프로필·포트폴리오·ArtLook 세 탭 위에 붙어 있었다. 로그인 팝업이 생긴 뒤로는 같은 말을
      두 번 했고, PDF 를 만들러 온 [포트폴리오] 탭에서는 본 내용을 밀어냈다. **[포트폴리오]·[ArtLook] 탭 위에는 아무것도 붙이지 않는다** —
      작품이 없을 때의 안내는 그 탭들이 각자 갖고 있다("홈페이지에서 작품 등록하기").
      작품 0점이면 [프로필] 탭의 줄은 칩 다섯이 아니라 **"아직 올린 작품이 없어요 → 작품 올리기"** 한 줄이다(휴대폰에서도 한 줄이게 짧게).
      ⚠️ 항목을 늘리지 말 것 — 3~5개가 활성화 체크리스트의 관례다. 항목의 링크는 `editHref`(규칙 60)로 만든다 — 편집 화면의 **그 묶음·그 칸**으로 간다
      ('작품 정보 채우기' 는 정보 없는 첫 작품의 입력 창을 연 채로). 옛 `#artworks` 주소는 [작품] 묶음으로 떨어진다.
      ⚠️ '약력 쓰기' 는 **약력 글 또는 항목별 경력** 중 하나만 있어도 완료다(2026-10-02) — 홈페이지 [약력] 탭은 둘을 함께 보여 준다.
    - 회귀: `frontend/src/__tests__/completeness.test.ts` · `homepageEditor.test.ts`「홈페이지 완성도 안내 — 프로필 탭의 한 줄뿐」(4, 소스 가드) · e2e `62` G(3).
    - **작가노트 칸의 설명**(편집 화면 [소개])은 "홈페이지 [작가노트] 탭에 나옵니다. 작업물과 작가님에 대한 이야기를 채워주세요."(2026-10-02 사용자 문구).
      '갤러리가 가장 먼저 읽는 글이에요' 로 되돌리지 말 것.
    - **로그인 팝업** `components/shared/HomepageNudge.tsx` (2026-10-01, 사용자 요청) — 완성도 안내는 마이페이지에 들어가야만 보여서,
      로그인한 작가가 홈·공모만 보고 나가면 작품 정보가 비었다는 걸 알 길이 없었다. **홈페이지를 덜 채운 작가가 로그인하면 한 번** 팝업으로
      비어 있는 항목만 보여준다(줄을 누르면 채우는 자리로). 무엇이 비었는지는 **체크리스트와 같은 `computeCompleteness`** — 두 화면이 다른 답을 내면 안 된다.
      언제 띄우는지는 `lib/homepageNudge.ts` 한 곳:
        - **하루 첫 방문에 한 번**(2026-10-11 사용자 결정 — 그 전엔 '로그인할 때 한 번'이라, 로그인이 7일 유지되는 동안 돌아온 작가는 못 봤다.
          실서버: 사진만 올리고 떠난 초원·박경연). 예약은 셋 — 로그인할 때 · 이미 로그인된 채로 앱을 열 때 · 숨겼던 탭으로 돌아올 때(`visibilitychange`).
          **사람이 답하면**(나중에·닫기·ESC·항목·지금 채우기) 또는 편집 화면에 이미 와 있거나 다 채웠으면 그 **KST 날짜**를 적어 두고(`artlink-homepage-nudge-seen`, 계정별·이 브라우저) 그날은 다시 안 뜬다.
          ⚠️⚠️ **뜨는 순간 적지 말 것**(2026-10-12 사고) — 배포 뒤 처음 들어온 휴대폰은 새 판으로 바뀌며 새로고침되는데, 그게 팝업을 0.5초 만에 지워도
          '봤다'가 남아 그날은 끝이었다. 실서버 '초원'이 그날 들어와 4시간 머물고 아무것도 안 했다. 답하지 않은 채 사라졌으면 다음 화면에서 다시 뜬다.
          ⚠️ **이 탭에 예약이 남아 있으면(띄웠는데 답하지 않았다) '봤다'가 적혀 있어도 다시 띄운다**(`armHomepageNudge`) — 10-12 이전 판은 뜨는 순간 적었고,
          그 판이 휴대폰에 남은 작가는 다음 방문 때 옛 판이 먼저 떠 적어 두고 실서버 기준 약 20초 뒤 새 판으로 바뀐다. 옛 판에서 답했으면 예약이 없어 다시 안 뜬다.
        - [7일 동안 보지 않기] 는 계정별·이 브라우저(localStorage). 그 기간엔 로그인해도 예약하지 않는다.
        - **하던 일을 끊지 않는다** — 지원서(`/exhibitions/:id/apply`)·초대 코드(`/join/:code`)·로그인 화면에서는 기다렸다가 나오면 뜬다(`nudgePlace`).
        - 이미 홈페이지 편집 화면이면 띄우지 않고 끝낸다. 그래서 **작품 0점 작가에게는 안 뜬다**(곧바로 편집 화면의 '시작하기' 안내로 간다).
      ⚠️ `armHomepageNudge` 는 **갈 곳을 정한 뒤 navigate 직전에**(LoginPage·AuthCallbackPage 두 곳) 부를 것 — `authStore.login` 안에서 켜면
      로그인 직후 잠깐 거치는 `/mypage` 에서 떴다가 목적지에서 닫히며 번쩍인다. 화면도 주소가 0.6초 머문 뒤에 띄운다.
      ⚠️ 앱을 열 때의 예약은 `HomepageNudge` 의 **마운트 한 번 + `visibilitychange`** 뿐이다 — 로그인된 사용자가 바뀔 때마다 걸면 위와 같은 번쩍임이 난다.
      ⚠️ 로그인 경로를 새로 만들면(다른 OAuth 등) 거기서도 예약할 것 — `homepageNudge.test.ts` 가 두 경로의 호출 순서를 소스로 대조한다.
      ⚠️⚠️ **E2E·하니스에서 세션을 주입하면 팝업을 꺼 둘 것** — 하루 첫 방문에도 뜨므로 안 끄면 덜 채운 작가로 여는 모든 스펙에 끼어든다.
      `global-setup` 의 역할별 세션과 스펙의 인라인 세션은 `noNudgeEntry(userId)`(`e2e/lib/helpers.ts`, [7일 동안 보지 않기] 와 같은 값)를 함께 넣는다.
      팝업 자체는 `e2e/tests/61-homepage-nudge.spec.ts`(10개)가 본다 — A~D 는 [개발자 로그인]으로 실제 로그인, F 는 끄지 않은 세션 주입(하루 첫 방문 · 답하기 전 새로고침엔 다시 뜬다).
      ⚠️⚠️ **E2E 는 개발 서버라 서비스워커가 없어 '배포 뒤 처음 들어온 사람'을 못 본다** — 팝업·첫 화면·새로고침에 닿는 변경은
      `scratchpad/homepage-edit/returning-artist.js <옛 빌드> <새 빌드> mobile`(배포용 빌드 두 개를 같은 주소·같은 브라우저 저장소로 바꿔 열고, 로드·팝업 타임라인을 찍는다)로 볼 것.
      로컬 확인 계정: `cd backend && npx tsx scripts/seed-nudge-demo.ts`(일부만 채운 작가·작품 0점 작가, `--clean`) — 데모 작가는 전부 완성 상태라 팝업이 안 뜬다.

52. **'일반'(VISITOR) 역할** (2026-09-16, 사용자 결정) — 작가 홈페이지의 방문자가 실제 대중이 되는 시작점.
    작품 문의를 '로그인 후 메시지'로 받기로 했는데 가입 역할이 작가·갤러리뿐이라 컬렉터가 가입할 길이 없었다.
    - 가입(`/auth/signup`·`/auth/complete-registration`)의 `role` enum 에 `VISITOR` 추가. 가입 화면 세 번째 카드.
    - ⚠️⚠️ **화면 이름은 '관람객'이 아니라 '일반'이다**(2026-09-16 사용자 지적). '관람객'은 전시를 보러 온 사람으로만 들려서,
      정작 이 역할이 필요한 **컬렉터·디렉터·기획자**가 "내 자리가 아니다"로 읽는다. 가입 카드에서만 부제
      `VISITOR_ROLE_HINT`(= '디렉터 · 관람객')로 누구를 뜻하는지 밝힌다. enum 값(`VISITOR`)은 그대로다 — DB·API 를 건드릴 이유가 없다.
      ⚠️ **역할 이름은 `lib/utils.ts` 의 `roleLabel()` 하나**다. 예전엔 같은 삼항식이 여섯 곳에 복사돼 있어
      이름을 바꾸려면 여섯 군데를 고쳐야 했다(하나만 빠져도 그 화면에서만 옛 이름이 남는다). 새 화면도 이걸 import 할 것.
    - **개발자 로그인에 '일반' 계정**(`visitor@artlink.com`, seed). ⚠️ `auth.ts` 의 `/dev-users` **역할 필터 화이트리스트에도**
      새 역할을 넣을 것 — 빠지면 그 역할만 필터가 조용히 무시돼 '같은 역할의 실제 계정으로 대체'가 엉뚱한 사람을 고른다.
    - **되는 것**: 찜·작품 좋아요·이웃·갠톡·방명록·소식·커뮤니티·**1:1 문의** — 전부 원래 `authenticate` 만 걸린 라우트라 서버 변경이 없다.
      ⚠️ 문의(`POST /inquiries`)만 `authorize('ARTIST','GALLERY')` 화이트리스트라 빠져 있었다 — 화면엔 폼이 보이는데 제출하면 403 (2026-09-19 수정).
      역할 화이트리스트를 쓴 라우트를 grep 해 새 역할을 넣을 것(`report.ts:23` 도 같은 이분법이지만 신고 진입점이 없어 보류, 규칙 33).
    - ⚠️ 관리자 [사용자 관리] 탭·역할 `<select>` 에도 새 역할을 넣을 것 — VISITOR 가 빠져 관리자가 일반 회원을 검색조차 못 했다(2026-09-19 수정).
      **안 되는 것**: 공모 지원·갤러리 등록·리뷰·작품 등록 — `authorize('ARTIST'|'GALLERY')` 가 그대로 막는다(403).
      관람객에겐 포트폴리오 페이지가 없다(`/portfolio/:id` 404).
    - 화면: `myPageMenu.ts` 의 `VISITOR_TABS`(프로필·찜 목록·ArtStory). 프로필의 연락처 칸은 작가·관람객, 홈페이지 주소 칸은 작가만.
      갤러리 상세의 찜·메시지는 이 역할에게도 보인다. Navbar 는 `roleLabel()` 로 한글 역할명.
    - ⚠️ 새 라우트를 만들 때 "작가가 아니면 갤러리" 식 이분법을 쓰지 말 것 — 이 역할이 갤러리 취급을 받는다.
      역할별 분기는 `authorize(...)` 화이트리스트로.
    - 회귀: `backend/src/__tests__/visitor-role.test.ts`(5).

53. **단체전 도록** (`frontend/src/lib/boothKit.ts`, 2026-09-16 · 2026-11-24 전용 조판으로 다시 짬 — 규칙 92)
    [출품 자료] 구역의 [내려받기 ▾] → [도록 PDF] — 참여 작가의 출품 자료(출품 목록·약력·작가노트·대표작)로 **A5 도록 PDF** 를 만든다.
    표지 → 전시 소개 → 참여 작가(차례) → 작가마다 **왼쪽 쪽에서 시작하는 펼침면** [대표작 | 이름 + 작가노트] → [작품 | 작품 + 약력 요약] → 뒷표지.
    - ⚠️⚠️ **처음엔 네 가지였다가 도록만 남겼다**(2026-09-16 사용자 결정). 뺀 것은 **엽서 · 가격표 · QR 캡션** 셋인데,
      이유가 하나다 — **작품 캡션(.hwp)이 이미 그 일을 한다.** 제목·재료·크기·연도·가격이 거기 다 있고, 부스에 붙이는 건 그 캡션이다.
      같은 정보를 네 가지 인쇄물로 나눠 내보내면 만드는 쪽만 고르기 어려워진다. QR 시트도 붙일 자리가 이미 캡션에 없다.
      되살리려면 git 에서 가져올 것 — `postcardFrontHtml`·`priceListHtml`·`qrCaptionCellHtml` 이 그 이름이다.
    - ⚠️ **HWP 캡션에 QR 을 넣는 건 기술적으로 불가**(2026-09-16 확인, 사용자 판단 "그냥 두어라").
      캡션 생성은 원본 템플릿의 **바이트를 바꿔치기**하는 방식이라 **글자만** 바꿀 수 있다 — 그림을 넣으려면 CFB 에 새 스트림을 끼워야 하는데
      그러면 한글이 파일을 거부한다. 빈 자리도 없다. 시도하지 말 것.
    - ⚠️⚠️ **도록은 전용 조판이다 — 포트폴리오 엔진을 작가마다 이어 붙이지 말 것**(2026-11-24). 예전엔 `buildPortfolioPages` 를 작가마다 불러 이어 붙여
      10명에 **105쪽 · 거의 빈 쪽 17쪽** · 여러 점 쪽의 캡션 잘림(재료·크기 없음) · 작가마다 '작품 목록' 쪽이 들어갔다. 그 엔진의 도록 전용 옵션(`folioStart`·`skipContact`·`runningHead`)도 지웠다.
      지금(같은 데모 10명 64점): **64쪽 · 빈 쪽 0**.
      - 작가의 쪽 수는 **늘 짝수**(`planArtist`) — 다음 작가가 왼쪽(짝수) 쪽에서 시작한다. 맞추는 순서: ① 작품을 한 쪽 더 나눠 싣기 ② 약력 요약 자리를 옮겨 작품 쪽 수 바꾸기 ③ 빈 쪽.
        전체 쪽 수는 4의 배수(제본) — 모자라면 뒷표지 앞에 빈 쪽(`planCatalogue`).
      - 작품은 한 쪽에 1~4점, 비율 그대로. 순서대로 쪽에 나누는 방법은 **동적 계획법**(`partition` — 작품 넓이의 로그 합이 가장 큰 것). 여러 점 쪽은 그림 하나라도 짧은 변 150px·넓이 42,000px²
        (`MIN_SIDE`·`MIN_AREA`, A5 에서 약 31mm·42×42mm) 아래면 그 배치를 버린다. ⚠️ 하한을 빼면 세 점이 한 줄에 작게 놓이고 쪽 절반이 빈다(실제로 났다).
      - 작가노트는 자르지 않고 다음 쪽으로 잇는다(작가의 글이다). 몇 줄만 넘치면(마지막 쪽이 30% 미만) **그 작가만** 한 단계 작게(16.5 → 15.5px) 해 보고 쪽이 줄 때만 쓴다.
        작가노트가 없으면 약력 요약을 이름 아래에(쪽 바닥에 두면 가운데가 빈다). 약력 요약은 갈래마다 최근 둘 + '외 N회'(전체 약력은 출품 자료 PDF 에).
      - ⚠️⚠️ **쪽 나누기는 브라우저에서 실제로 재서** 정한다(`domMeasure` — 화면 밖 상자에 그릴 HTML 과 **같은 문자열**을 그려 높이를 읽는다). 재기 전에 **쓰이는 글자까지** 글꼴을 받는다
        (`loadCatalogueFonts` — 명조·Pretendard 는 글자 묶음(unicode-range)마다 따로 받는 웹 글꼴이라 `document.fonts.ready` 는 아직 안 쓴 글자를 기다리지 않는다). 캡션은 폭을 8px 단위로 **내려** 잰다(넉넉하게).
        쪽 계획 함수는 잣대를 주입받는 순수 함수라 테스트가 가짜 잣대로 규칙을 본다.
      - ⚠️ 작가가 친 줄바꿈은 **줄마다 블록**으로 그린다 — 한 덩어리(pre-line)에 `text-align-last: justify` 를 걸면 줄바꿈 앞의 짧은 줄까지 글자 사이가 벌어진다(실제로 났다).
        쪽 끝에서 문장 중간에 나뉜 **맨 끝 줄만** 맞춘다(작가의 줄바꿈 자리에서 나뉘면 안 맞춘다).
      - 그리기는 예전처럼 `renderPagesToPdf`(html2canvas, 약 240dpi) — 도록은 명조 글꼴·사진이 주인공인 그림책이라 글자 PDF(규칙 92)로 바꾸지 않았다.
    - ⚠️ **A5 는 픽셀을 A4 의 72%(720×1018)로** 잡았다. A4 와 같은 1000px 로 두면 인쇄 글자가 5.9pt 로 줄어 못 읽는다.
      `PAGE_DIMS` 에 있지만 작가 화면 용지 선택지에는 안 보인다(`portfolioMaker.ts PAPER_OPTIONS` 에 없음).
    - ⚠️ 작품은 어디서도 자르지 않는다(§18) — 표지 대표 이미지도 contain 이다.
    - 쪽 계획을 **먼저** 세운다(차례에 각 작가의 시작 쪽을 적어야 한다). 이미지는 `prefetchImages` 로 모아 blob: 주소로(비율도 그걸로 잰다) —
      못 받은 장 수를 토스트로 알린다(조용히 빈 칸 금지). 못 받은 그림은 도록에서 빠진다.
    - 회귀: `frontend/src/__tests__/boothKit.test.ts`(쪽 계획·배치·캡션·약력 요약 — 가짜 잣대) · 실제 PDF 는 `scratchpad/output-audit-2026-11` 하니스(README)로 쪽을 펼쳐 본다.

54. **포트폴리오 PDF v3 — 지면 체계 · 벡터 PDF · 세로×가로 · 버전** (2026-09-16, 사용자 결정 넷)
    ⚠️ **'지면 체계 v2' 의 캡션 기준선 · 글 쪽 · 프로필 사진 · 연락처 장 · 남은 2·3점 · 작품 목록은 2026-11-30 에 다시 짰다 — 규칙 93 이 먼저다**(아래는 그때의 기록). 벡터 PDF(인쇄 경로)·세로×가로·구성(버전)·표지 크롭 금지·무채 기본은 그대로.
    출발점은 **미적 비평**이었다 — 실작가 6명 데이터로 뽑은 20권을 실제 작가 포트폴리오 5권(골든, `portfolio/`, 커밋 금지)과
    같은 배율로 나란히 놓고 봤다. 우리 결과물이 지는 지점은 다섯: ①**자신감이 없다**(표지·작품 사진이 사방 여백 안에 작게)
    ②**전부 가운데에 떠 있다**([대문자 머리말 → 제목 → 강조색 막대 → 글] 한 관용구가 15장 넘게 반복 = 템플릿 냄새)
    ③**기준선이 없다**(캡션이 그림 높이에 따라 장마다 딴 자리) ④**강조색이 잡음**(빨간 막대·빨간 CV 제목이 전 장에)
    ⑤**행간 205%**(웹 문법. 한글 단행본은 165~180%). 정량으로는 20권 390쪽 중 **거의 빈 장 13.1%**(연락처 전권·시리즈 소개·
    설명 넘침 장). 조사 두 편(공모·레지던시 요강 40여 건 / 경쟁 도구 12종)은 `scratchpad` 밖 세션 산출물 — 요약은 architecture.md.
    - **지면 체계 v2** (`lib/portfolioFormats.ts`)
        - ⚠️ **캡션 기준선**: 대형 단독 장은 캡션 칸(`geom.heroCapZone` = 문서에서 가장 긴 캡션)을 **바닥에 고정**하고 그림은 그 위 상자에
          가운데. 짧은 캡션은 칸 안에서 바닥에 붙어(flex-end) 마지막 줄이 전 장 같은 높이에 온다 — 골든(ERICA)의 문법.
        - ⚠️ **글 장은 윗선에 걸고 왼쪽에 맞춘다**(`eyebrowCss`·`proseTitleCss`·`proseParaCss`). 머리말은 회색 소문자 라벨, 강조색 막대 없음,
          행간 1.8(`PROSE_LINE` 27). `prosePages` 의 '여는 장' 모드(가운데 큰 글)는 **없앴다**. 이어짐 장은 `{ continuation: true }` 로 `· 계속`.
        - 작가노트 = 글 칸 + **프로필 사진**(오른쪽, 3:4, `photoBlock` — `<img>` 가 아니라 배경이라 작품 contain 검사와 섞이지 않는다).
          `design.artistPhoto`(기본 켬, 사진 있을 때만 의미). 마지막 장 = 연락처 + **홈페이지 QR**(`qrSvg`, `qrcode.create` 동기) + 사진.
          ⚠️ QR 주소는 `PortfolioBookData.homepageUrl` 로 **부르는 쪽이** 만든다(빌더는 origin 을 모른다). 우리 이름은 여전히 안 적는다(§45b).
        - **시리즈 여는 장**: 자동 편집은 [소개 + 대표작](기존), **수동 편집은 [소개 + 그 시리즈 썸네일 차례]**(`seriesIndexPage`, 최대 12점 2줄
          고르게). 예전엔 제목+한 줄만 있는 빈 장이었다.
        - **뮤지엄 라벨의 옆/아래는 판형이 아니라 그림 모양으로** 가른다 — 그림을 지면 높이로 세웠을 때 옆에 ≥300px 남으면 옆 칸.
        - **설명 흡수**: 그림을 55% 까지 양보하고, 그래도 몇 줄 남아 새 장이 생길 판이면 40% 까지 한 번 더(hero·label 공통). 두세 줄짜리
          이어짐 장(실측: 27점 → 47쪽)이 이걸로 사라졌다. 그래도 남는 글만 뒤 장으로(자르지 않는다 §45b).
        - 자동 편집에서 **남은 3점은 '크게+작게'**, **남은 2점은 '2점씩'**(`fitComposition(want, n, auto)`). 수동은 고른 배치 존중(§32).
        - **작품 목록**(`worksIndexPages`, `kind:'index'`, 6점 이상·`design.worksIndex`): 썸네일·번호·쪽번호. 열 수는 **한 장에 다 드는 가장 적은 열**
          (27점 4열이면 둘째 장에 7점만 남았다). `PortfolioPage.workIds` 로 쪽번호를 안다 — 그래서 CV **앞**에 온다.
        - 표지: `matted` 사진 키움(여백 최소), `grid2x2`·`mosaic` 칸을 **그림 비율**(`CoverArgs.aspects`)로 잡아 정렬, `stacked` 에
          `SELECTED WORKS 2021–2026`(제작연도 범위). ⚠️ 표지도 **자르지 않는다**(사용자 결정 — 디테일 크롭 표지 제안은 기각).
        - ⚠️ **기본 강조색은 무채(`mono`)**. 색을 고른 사람은 그대로. `DESIGN_DIRECTIONS` 의 명시 색도 그대로.
        - **캡션 관례** `design.captionStyle`: `kr`(기본) = **작품명, 연도 / 재료 / 크기**(홈페이지 `museumCaption` 과 같다), `intl` = 작품명 / 재료 / 크기 / 연도.
          `captionParts` 하나가 정하고 렌더·높이 추정이 같이 본다. 연도는 `displayYear`("2024년" → "2024"). 캡션 자간을 넓히지 않는다.
        - 실측(1~9권): 거의 빈 장 13.5% → **2.0%**(남은 4장 = 사진 없는 작가의 닫는 장). 하니스 `scratchpad/pf/emptypages.py`.
    - ⚠️ **2026-10-03 부터 [PDF 저장] 의 기본은 바로 내려받기다**(규칙 62, `lib/portfolioExport.ts`). 아래 인쇄 경로는 저장 창의 '다른 형식 → 글자가 살아 있는 PDF' 로 남았다.
    - **벡터 PDF** (`lib/portfolioPrint.ts`) — [PDF 저장]은 **브라우저 인쇄 → 'PDF 로 저장'**. 같은 페이지 HTML 을 `@page{size:mm;margin:0}` 상자에
      `transform:scale` 로 앉힌 문서를 숨은 iframe 에 써 넣고 `print()`. 글자가 글자로 남고(검색·복사), 글꼴 내장, 용량 작음.
        - ⚠️ 판형은 `@page size` 와 `.pg` 크기를 **둘 다 mm** 로 — px 환산 반올림이면 빈 장이 끼어든다. 배경은 `print-color-adjust: exact`.
        - ⚠️ 인쇄 경로는 `<img>` 원본을 그대로 내장한다(실험 20.6MB). `shrinkToBudget` 이 사진을 canvas 로 줄여(긴 변 2000→1200px 사다리)
          **9.4MB 예산**(국내 공모 10MB) 안에 맞추고 화면이 "N px 로 줄였다"고 알린다. 첫 단계로 재고 비율로 단계를 바로 고른다(매 단계 재굽기는 20초).
        - 옛 래스터 경로(`downloadPortfolioBook`)는 '이미지형 PDF' 링크로 남긴다(인쇄 대화상자가 막힌 인앱 브라우저용).
        - ⚠️ 헤드리스에서는 `print()` 를 못 누른다 — `e2e/_pfprint.mjs` 가 **같은 문서**를 `page.pdf()` 로 뽑아 쪽수·용량·텍스트·글꼴을 잰다.
          실측(박기량 27점 19쪽): 텍스트 5,179자, 글꼴 NanumMyeongjo 내장, 빈 장 0, 7.9MB(1400px).
    - **크기 표기는 세로×가로** (`lib/artwork.ts composeSize(h,w)`·`splitSize→{h,w}`, `artworkAnalysis.parseAspect`, ArtLook `parseSizeCm`,
      운영페이지 출품리스트 폼) — 국내·해외 관례 공통(현대미술의 이해 "세로×가로"·Chicago "height, width"). 그 전까지 폼이 가로→세로로 받아
      **가로×세로**로 저장했다(심사자가 보면 그림 방향이 뒤집힌 오류). ⚠️ 네 곳이 **같은 순서**를 읽어야 한다 — 한쪽만 바꾸면 비율이 거꾸로.
        - 기존 데이터: `backend/scripts/migrate-size-order.ts`(판정은 `src/lib/sizeOrder.ts`, 테스트 9개). 사진 비율(width/height)이 있으면 그것으로
          판정(관례대로 적어 둔 사람 보호), 없으면 폼 관례였다고 보고 뒤집는다. ⚠️ **두 번 돌리면 비율 없는 행이 되뒤집힌다** → `AppSetting
          sizeOrderMigratedAt` 으로 잠금(`--force` 해제). **프론트 배포와 같은 때 Render 셸에서 한 번** 돌릴 것. 로컬은 2026-09-16 에 돌렸다.
    - **버전** (`PortfolioVersion`, 마이그레이션 `20260916170000_portfolio_versions`) — 작품 선택·순서·디자인을 이름 붙여 저장. 국내 공모는
      10점 이내·A4 24장처럼 장수를 제한해(조사 A2·A3) 27점짜리 책 하나로는 제출 요건을 못 맞춘다.
        - `GET /portfolio` 에 `versions[]`, `POST/PATCH/DELETE /portfolio/versions[/:id]`. **내 포트폴리오 작품 id 만** 남기고(남의 것·없는 것 조용히 버림),
          남의 버전은 404, 12개 상한. **홈페이지 작품 순서는 건드리지 않는다**.
        - 화면은 2026-10-03 에 바뀌었다(규칙 62) — '버전' 이라 부르지 않고 **구성**, 아래 바 [작품 고르기] 로 만든다(`portfolio-maker/WorkPicker.tsx`, 누른 순서 = 실릴 순서).
          `lib/portfolioVersions.ts` 의 `versionWorks` 가 **실제 작품과 교집합**(지운 작품 id 가 배열에 남는다).
    - 회귀: `frontend/src/__tests__/portfolioFormats.test.ts`·`portfolioArtDirection.test.ts`·`artwork.test.ts`·`artlookScene.test.ts`·
      `portfolioVersions.test.ts` · `backend/src/lib/__tests__/sizeOrder.test.ts`·`src/__tests__/portfolio-versions.test.ts`(6) ·
      하니스 `scratchpad/pf/combos.mjs`(20권 실데이터)·`emptypages.py` · `e2e/_pfprint.mjs`·`_pfversions.mjs`(로컬 전용).

55. **업로드 PNG 사진은 JPEG q90 으로 바꿔 저장한다 · 작품 한도 150장** (2026-09-22, 사용자 결정 둘)
    - **왜**: PNG 는 무손실이라 회화 촬영본에서 거의 안 줄어든다. 실측(로컬 uploads, 100KB 초과 PNG 23장) PNG 30.2MB → JPEG q90 4.6MB(**15%**),
      한 장 1.95MB → 0.44MB. 화질은 PSNR 36~43dB · 최대 픽셀 차이 46/255 — 3배 확대해 나란히 놓아도 구분 안 됨. 프론트 `compressImage` 는
      2MB·2000px 을 **넘는** 것만 JPEG 로 다시 굽기 때문에 그 아래 PNG(정확히 그 1.9MB 짜리들)가 그대로 서버까지 온다.
    - **어디서 이득**: 목록·격자는 이미 JPEG 썸네일(t240·t800)이라 변화 없음. 원본을 여는 **라이트박스·ArtLook·포트폴리오 PDF**(원본 내장, 예산 9.4MB — PNG 5장이면 넘친다).
      돈은 아니다 — R2 저장은 GB 당 월 0.015달러, 전송료 0. 한도를 풀어도 PNG 유지의 비용 손해는 월 수만 원 이하다.
    - **규칙**(`backend/src/lib/imageNormalize.ts` **한 곳**, R2·디스크 모드 둘 다 이걸 탄다):
      투명 픽셀이 **실제로** 있는 PNG 는 그대로(알파 채널이 있어도 전부 불투명이면 변환 — 캡처 도구가 헛 알파를 붙인다) ·
      APNG 그대로 · JPEG/WebP/GIF 는 손대지 않음(다시 구우면 화질만 깎이고 GIF 는 애니메이션이 깨진다) · JPEG 가 더 커지면 PNG 유지 · 실패하면 원본 그대로(업로드는 막지 않는다).
      색은 4:4:4 — 기본 4:2:0 이면 빨강·파랑 경계가 번진다. 확장자·ContentType 이 `.jpg`/`image/jpeg` 로 바뀐다. 픽셀 크기는 그대로(`imageDims` 무관).
    - ⚠️ 기존 PNG 작품은 `backend/scripts/convert-png-to-jpg.ts` 로 **Render 셸에서** 바꾼다(`--dry-run` 먼저). **옛 PNG 파일은 지우지 않는다** —
      `Application.artworkImages`·`ExhibitionSubmission.artworkList` 가 지원 시점 주소를 JSON 으로 복사해 들고 있어 지우면 운영페이지 그림이 깨진다.
    - **작품 한도 30 → 150**: 서버 `lib/portfolioLimits.ts` · 프론트 `lib/artwork.ts` 의 `PORTFOLIO_IMAGE_MAX` — **같은 값**이어야 한다(`portfolio-artwork.test.ts` 가 프론트 소스를 읽어 대조).
      ⚠️ 0(무제한)으로 두지 말 것 — 봇·실수로 수천 장이 들어와도 막을 게 없다.
      ⚠️ 한도를 더 올릴 땐 **업로드 메모리**를 먼저 볼 것 — R2 모드는 multer 메모리 저장이라 한 요청 10장 × 15MB = 150MB 에 sharp 까지 겹친다(Render Starter 램 512MB).
    - 회귀: `backend/src/__tests__/imageNormalize.test.ts`(7, 실제 픽셀) · `upload.test.ts`「PNG 사진은 JPEG 로 저장」(3, 라우트가 디스크의 `.png` 를 `.jpg` 로 갈아 쓰는지) ·
      `portfolio-artwork.test.ts`(한도 150 경계 + 프론트 대조). ⚠️ 테스트 이미지는 **그라디언트+약한 노이즈** — 순수 랜덤 노이즈는 JPEG 도 못 줄여 사진을 대신하지 못하고, 단색은 PNG 가 더 작다.

56. **작가 홈페이지는 탭이다 · 포트폴리오 PDF 는 페이지 안에서 펼친다** (2026-09-25, 사용자 요청)
    예전엔 작품 → 작가노트 → 약력 → 경력 → 파일 → 방명록이 한 페이지에 세로로 이어져, 작품 30점 아래 방명록까지 몇 화면을 내려가야 했고
    포트폴리오 파일은 [파일 보기] 링크 하나(= 내려받기)였다.
    - **탭** [작품 · 소식 · 작가노트 · 약력 · 포트폴리오 · 방명록] — 판정은 `frontend/src/lib/homepageTabs.ts` 한 곳(`homepageTabs`·`homepageTabsFor`·`resolveHomepageTab`·`tabParamFor`).
      표지(이름·소개·버튼 | 대표작) 바로 아래에 붙고, 사이트 머리 아래로 **sticky**(`top-14 lg:top-[72px]` = `SiteHeader` 높이, 2026-11-14 — 그 전엔 Navbar 높이 `top-16 lg:top-20`).
      PC·휴대폰 모두 이 막대 하나다(2026-11-14 하루는 PC 에서 머리 오른쪽에 두었다가 '잘 안 보인다'로 되돌렸다 — 규칙 82). [소식](`?tab=news`)은 보이는 소식·하이라이트가 있을 때만(규칙 82). 대표작은 표지로 올라갔다.
      - **비어 있는 탭은 만들지 않는다**(방명록만 예외 — 글을 쓰러 가는 곳). **약력(줄글)과 경력(학력·개인전…)은 한 탭 [약력]** — 둘 다 이력이고
        약력 칸에 경력을 줄글로 적는 작가가 많다(45b). 나누고 싶으면 `homepageTabs` 만 고치면 된다.
      - 주소 `?tab=note|cv|file|guestbook`, 첫 탭은 쿼리 없음. **replace** 로 바꾼다(뒤로가기가 탭을 거꾸로 훑지 않게). 모르는 값·지금 없는 탭은 첫 탭(404·빈 화면 금지 —
        파일을 지운 뒤에도 옛 `?tab=file` 링크가 돈다). ⚠️ pathname 은 `syncWorkParam` 처럼 **정식 주소(canonicalRef)** 로 — 숫자 주소를 되살리지 않게.
      - ⚠️⚠️ **방명록 알림 링크는 `?tab=guestbook`**(`routes/guestbook.ts`). 쿼리가 없으면 [작품] 탭이 열려 알림을 눌러도 글이 안 보인다. 옛 알림(쿼리 없음)은 [작품] 탭으로 떨어진다(허용).
        머리말의 [방명록] 버튼(→ `#guestbook` 스크롤)은 **없앴다** — 바로 아래 탭에 같은 게 있다. `Guestbook` 은 탭 안에서 `bare`(머리 라벨·윗줄 없음, `max-w-3xl`).
        방명록 글 수는 `PortfolioPage` 가 `Guestbook` 과 **같은 쿼리 키** `['guestbook', id]` 로 읽는다(한 번만 받는다).
      - 편집 화면 미리보기(`compact`)도 같은 탭을 쓰되 sticky 가 아니고, **지금 손대는 묶음·칸의 탭을 따라 연다**(`HomepageEditor followPreview` —
        묶음을 고르면 `previewTabFor(section)`, 칸에 들어가면 `onFocusCapture` → `previewTabFor(section, field)`). **저장하면 그 탭으로 돌아간다**(`?tab=<previewTab>`) —
        약력을 고쳤는데 [작품] 탭이 뜨면 저장이 안 된 것처럼 보인다(규칙 31 의 연장). 거기서 [수정] 을 누르면 같은 묶음으로 돌아온다(`editSectionForTab`).
    - **포트폴리오 PDF 뷰어** `components/shared/PdfViewer.tsx`(pdfjs-dist **legacy** 빌드, `lazy` — 탭을 열 때만 본체 0.5MB + 워커 1.3MB 를 받는다).
      - ⚠️ **iframe 으로 되돌리지 말 것** — 안드로이드 크롬은 iframe 안 PDF 를 안 그리고(내려받기로 넘어간다) iOS 사파리는 첫 쪽만 그림처럼 보인다.
        방문자 대부분이 인스타 링크로 들어오는 휴대폰이라 "페이지에서 보여준다"가 통째로 깨진다. legacy 빌드는 인앱 브라우저(옛 OS) 때문.
      - ⚠️ **PDF 를 직접 fetch 해서 bytes 로 넘긴다**(pdf.js 에 url 을 주지 않는다) — 규칙 16 과 같은 함정: 옛 [파일 보기] 링크로 같은 파일을 연 브라우저엔 CORS 정보 없는
        캐시가 남아 CORS fetch 가 막힌다. 평소처럼 받고, 실패하면 `cache:'reload'` 로 한 번 더. 덕분에 진행률(MB)도 보인다.
      - ⚠️ **화면에서 멀어진 쪽의 캔버스는 비운다**(IntersectionObserver `rootMargin 150%`, 자리 높이는 유지) + 한 장 **800만 px 상한**(`pdfRenderScale`). 기기 배율은 최대 3, 확대하면 보이는 쪽을 다시 그린다(규칙 70 — 2026-10-15 까지 배율 ≤2 라 3배 화면에서 흐렸다).
        iOS 는 캔버스 메모리가 작아 전 쪽을 2배로 그려 두면 뒤쪽이 흰 판이 된다. 실측 19쪽 문서에서 동시에 그려진 쪽 최대 5.
      - 쪽 폭은 `pdfPageWidth`: **컨테이너 폭에 맞추되 글자가 사이트 본문보다 커지지 않게**(배율 상한 `PDF_MAX_CSS_PER_PT` = A4 세로 1000px). 휴대폰 = 화면 폭.
        ⚠️ 2026-10-15 까지는 '한 쪽이 한 화면에'(높이에 맞춤, 하한 640px)였다 — PC 에서 10pt 본문이 7px 라 뭉개졌다(규칙 70). 되돌리지 말 것.
        테두리 1px×2 를 컨테이너 폭에서 빼 둘 것 — 안 빼면 휴대폰에서 2px 가로로 밀린다. 상자·캔버스 크기는 `pdfPageBox`·`pdfCanvasSize`(규칙 70).
      - v6 API: 문서는 `loadingTask.destroy()` 로 닫는다(`PDFDocumentProxy.destroy` 없음), `isEvalSupported` 옵션 없음. CMap·표준 글꼴·wasm·ICC 는 **jsDelivr(버전 고정)** 에서
        필요할 때만(한글 글꼴을 안 심은 PDF 대비). 캔버스만 그린다 — 링크·주석·폼·스크립트 없음. 부르는 쪽은 `key={url}`(파일이 바뀌면 처음부터).
      - PWA: `vite.config.ts` 의 `globIgnores: ['**/pdf-*.js']` — pdf.js 본체를 모든 설치자에게 precache 하지 않는다(워커 `.mjs` 는 패턴에 원래 안 걸린다).
      - **PDF 만 펼친다.** HWP·DOC·ZIP 은 브라우저가 못 그려 내려받기 카드(`FileDownloadCard`). 판정은 주소 확장자(`lib/portfolioFile.ts portfolioFileKind`).
        편집 화면 업로드 칸 아래에 "PDF 로 올리면 바로 보인다"(PDF 가 아니면 빨간 경고)를 적는다.
    - 회귀: `frontend/src/__tests__/homepageTabs.test.ts`(17 — 탭 구성·폴백·쪽 폭·캔버스 상한·**알림 링크 소스 대조**) · `backend guestbook.test.ts`(linkUrl) ·
      `e2e/tests/54-homepage-tabs.spec.ts`(7 — 탭 주소·새로고침·폴백·**진짜 PDF 를 올려 캔버스에 글자 픽셀이 찍혔는지**·HWP 카드·알림→방명록 탭·미리보기 따라가기) ·
      `32`·`37`·`10` 스펙은 `?tab=` 로 들어가게 고쳤다. ⚠️ jsdom 은 캔버스를 못 그린다 — PDF 는 e2e 와 브라우저 하니스로만 확인된다.

57. **정원 = 선정 인원 · 공모 초대 코드** (2026-09-27, 사용자 결정 셋)
    - ⚠️⚠️ **정원(`capacity`)은 '뽑을 수 있는 사람 수'다 — 지원을 막지 않는다.** 예전(KI-2, 2026-07)엔 거절 안 된 지원 수로 막아
      정원 5명이면 **선착순 5명만 지원서를 낼 수 있었다**(실제 테스트에서 6번째 작가가 "모집 인원이 마감되었습니다"). 사용자 결정으로 뒤집었다.
      지금은 지원은 마감일까지 무제한이고, **수락된(ACCEPTED) 수**로 두 곳이 막는다 — 지원 상태 변경→수락(`PATCH /:id/applications/:appId`) ·
      초대 코드 참여(1:1 초대 보내기·수락은 2026-11-19 에 기능째로 없앴다, 규칙 87). 판정은 `backend/src/lib/inviteCode.ts` 의 `countSelected`/`selectedCounts` **한 곳**.
      ⚠️ 수락하는 쪽은 **`withSeatLock(prisma, exhibitionId, fn)`** 안에서 센다 — 일괄 수락은 화면이 한 건씩 동시에 보내서, 밖에서 세면
      정원을 넘긴다. 2026-11-21 부터 **공모마다 줄을 세우는 advisory lock**(`LOCK_NS.exhibitionSeats`, Read Committed)이다 — 그 전 Serializable(부딪히면 2번 다시)은
      정원을 채운 수락이 남은 검토 대기를 한 번에 미선정으로 바꾸게 되자(규칙 90 closeOutIfFull) 교착이 나 재시도가 바닥났다. 잠금 밖 쓰기와의 교착(40P01)은 5번까지 다시 한다.
      화면: 갤러리 카드 `수락 N/정원` · 일괄 수락 실패 토스트에 서버 이유. (등록 폼 '모집 작가 수' 옆의 "지원은 제한 없이 받고…" 안내는 2026-10-28 사용자 요청으로 뺐다 — 규칙 77)
      **2026-10-03 부터 모집 인원은 승인 뒤에도 갤러리가 [지원자] 의 [모집 인원 변경]으로 고친다**(규칙 63 — 그 전엔 '수정 요청을 보내라' 고 했는데 보낼 화면이 없었다).
      약관 제8조·이용약관 문구도 같이 바꿨다(아래).
    - **초대 코드**: 이미 선정이 끝난 공모를 옮겨 올 때 — 갤러리가 공모당 코드 하나(8자리, 0·O·1·I·L 제외)를 만들어 선정 작가 단톡방에 돌리면
      코드를 넣은 작가는 **지원서 없이 곧바로 ACCEPTED**(`Application.joinedVia='CODE'`) 되어 자료제출 → 전시 → 정산을 그대로 밟는다.
      공모는 **그대로 공개되고 지원도 그대로 받는다**(사용자 결정: 초대 코드 전용·비공개 모드는 만들지 않음).
      - ⚠️⚠️ **코드를 Exhibition 컬럼에 두지 말 것 — `ExhibitionJoinCode` 테이블이다.** 공모 상세·목록이 행을 통째로(`...exhibition`) 내려주므로
        컬럼이면 **공개 응답에 코드가 그대로 실린다**(코드 = 수락 권한). 처음에 컬럼으로 만들었다가 이걸 보고 옮겼다. `invite-code.test.ts` 가
        상세·목록 응답에 코드 문자열이 없는지 본다.
      - 만드는 곳: 운영자의 **[지원자 관리] 맨 위 `JoinCodePanel`**(갤러리 [내 공모]·관리자 [주최 공모] 둘 다 `ApplicantManager` 를 쓰므로 한 번에).
        지원자 0명일 때도 그린다(옮겨 온 공모는 늘 0명에서 시작). [코드 복사]·[참여 링크 복사]·[새로 발급](옛 코드 즉시 무효)·[끄기](행 삭제).
        API `GET/POST/DELETE /exhibitions/:id/join-code`(`assertCanManageExhibition` — 위임 갤러리·Admin 포함). 승인 전·전시 종료 뒤엔 못 만든다.
      - 들어오는 곳: **링크 `/join/:code`**(`JoinExhibitionPage`)가 기본 — 어떤 공모인지 먼저 보여 주고 [참여하기]를 누르게 한다
        (잘못 받은 코드로 엉뚱한 공모에 수락되면 되돌릴 길이 없다). 비로그인은 `setPostLoginRedirect('/join/코드')` → 로그인 → 돌아온다.
        코드만 받은 작가용 입력칸 `JoinCodeInput` 이 [내 전시] 맨 위(목록이 비어도)와 공모 상세('이미 선정되어 초대 코드를 받으셨나요?')에 있다 —
        둘 다 바로 참여시키지 않고 `/join/코드` 로 보낸다. ⚠️ `/join/:code`(GET)은 `/:id` 보다 **먼저** 선언할 것.
      - 규칙(`POST /exhibitions/join`, 판정은 미리보기와 같은 `joinBlockReason`): 작가만 · **작품 0점이어도 된다**(1:1 초대 수락과 다름 —
        작품은 자료제출에서 낸다) · 이미 '접수'면 수락으로 올림 · 이미 수락이면 200 `alreadyJoined`(두 번 눌러도 에러 아님) ·
        ⚠️ **거절된 지원이 있으면 400** — 코드가 단톡방에 도므로 갤러리가 거절한 사람이 코드로 결정을 뒤집으면 안 된다 ·
        정원(선정 인원) 초과 400 · **모집 마감 뒤에도 전시 종료 전까지는 된다**(이미 선정된 작가용) · 약관은 참여 행위로 동의(약관 제8조 ④) ·
        운영자 알림(`exhibitionNotifyTargets`, 규칙 22)·단톡 합류(`ensureExhibitionChat`).
      - 형식 규칙은 백엔드 `lib/inviteCode.ts` ↔ 프론트 `lib/inviteCode.ts` 거울(프론트 테스트가 글자 집합을 소스로 대조).
    - **공모 상세 `myApplication`**: 지원한 작가에게 [지원하기] 대신 상태(지원 완료·선정·미선정)+[내 전시에서 보기]. 예전엔 지원 뒤에도 버튼이 그대로라
      지원서를 다 쓰고 나서야 "이미 지원한 공모입니다" 400 을 받았다. `?apply=1` 자동 열기도 막는다.
    - 지원서 [포트폴리오 불러오기]는 **비어 있는 경력·파일을 '없음'으로 미리 체크**한다(예전엔 불러온 뒤에도 '없음'을 네 번 눌러야 제출됐다).
    - 갤러리 카드: [공모만 진행]은 작가 자료·판매/정산 칸·전시 일정 줄을 안 그린다 · 다음 할 일이 '작가 자료 수집'이 아니다 ·
      '승인 대기' 배지가 단계 배지와 같으면 한 번만 · 수락 0명일 때 '0/0 제출 확인 완료' 대신 '수락한 작가가 아직 없어요'.
    - ⚠️⚠️ **약관 원문을 고치면 버전과 해시를 같이 올릴 것** (`backend/src/lib/terms.ts`, 프론트 두 곳의 `ARTIST_APPLY_TERMS_VERSION`).
      2026-09-05 에 제7조(정산 무응답 3일 자동 수락)·제8조를 넣으며 둘 다 그대로 둬서, **그 뒤 3주간 동의 기록이 제7조 없는 7월 원문을 가리켰다**(에러 없음).
      이번에 제4조(초대·코드 참여 때 홈페이지 정보가 간다)·제8조(정원 = 선정 인원 · 초대 코드)를 고치며 `artist_apply_2026-09-27` 로 올렸다.
      **과거 동의 기록은 고쳐 쓰지 않았다** — 대신 판본 전문을 `docs/terms-history/`(+ `artist_apply.json`)에 보관하고, 9-05~9-27 기록이
      실제로는 어느 판본을 가리키는지 README 에 적었다. `terms-consistency.test.ts` 가 파일 해시 = 상수, 프론트 버전 = 서버 버전,
      보관본 해시 = 목록, 마지막 보관본 = 현재 상수를 대조한다. **판본을 올리면 보관본도 추가할 것.**
    - 같은 날 함께 고친 약관: 갤러리 공모 등록 약관 제8조(정원·초대 코드 관리 책임, 버전 기록 없는 체크박스 약관이라 새 등록부터 적용) ·
      이용약관 [변경 이력] 신설 + 최종 수정일(제3조가 적용일자·변경사유를 알리라고 한다 — 9-05 변경도 기록) ·
      개인정보처리방침 4항에 **갤러리 회원에게 제공**(항목·목적·기간)을 명시(그 전엔 '제3자 제공 없음'만 있었다) ·
      `/join/:code` 화면이 [참여하기] 전에 무엇이 갤러리에 전달되는지 적는다.
    - 회귀: `backend invite-code.test.ts`(20) · `known-issues-fixes.test.ts` KI-2 묶음(정원 = 선정 인원, 동시 수락) · `explore-engagement.test.ts`(초대·정원) ·
      `dev-settings-revert.test.ts`(되돌리면 선정 자리 복구) · `terms-consistency.test.ts`(3) · `frontend inviteCode.test.ts`(4) ·
      e2e `55-invite-code.spec.ts`(3) · `06`·`08` 스펙을 새 의미로(지원은 받고 수락이 정원까지, 동시 수락 6건 → 1건) ·
      `17`(지원 뒤 [지원하기] 대신 '지원 완료') · `26` E(1:1 초대 API 404 · 초대 코드는 그대로).

58. **Admin [통계] 탭 — 일간 방문자(회원/비회원)** (2026-09-28, 사용자 요청)
    - **세는 법**(`backend/src/lib/visitStats.ts` 한 곳): `DailyVisit` 한 줄 = **기기 × KST 날짜**(unique). 기기 id 는 브라우저가 만든 무작위 값
      (`frontend/src/lib/visitBeacon.ts`, localStorage) — IP·주소·브라우저 정보는 안 남긴다. 화면이 **하루 한 번 + 로그인·로그아웃 때 한 번** `POST /api/visits`
      (App 맨 위 `useVisitBeacon`). 로그인해 있으면 그 줄에 userId 가 붙는다 → **비회원으로 들어와 로그인하면 회원 1명**(두 번 안 센다).
      회원 = 그날 서로 다른 userId(**Admin 제외** — 관리 화면을 열어 두는 게 방문자를 부풀리지 않게), 비회원 = userId 없는 기기 수.
    - ⚠️ 날짜는 **서버가 KST 로** 정한다(규칙 14). 기기 시계를 믿지 말 것. 화면의 날짜는 '다시 보낼지' 판단용일 뿐이다.
    - ⚠️ 기록 쓰기는 **확인하고 만들지 말 것**(규칙 46) — `createMany({skipDuplicates})` + 로그인 시 `updateMany(userId:null→id)`. 동시 두 번도 한 줄.
    - ⚠️ `POST /api/visits` 는 **optionalAuth** 라 만료된 토큰이면 비회원으로 받는다(401 이 아니다) — 401 이면 axios 인터셉터가 **로그아웃시킨다**.
      통계 요청 때문에 사용자가 튕기면 안 된다. 실패는 화면에서 조용히 삼킨다.
    - 조회 `GET /api/admin/stats/visitors?days=N`(1~180, Admin) — 기록 없는 날도 0 으로 채운 날짜열 + `since`(집계 시작일).
      ⚠️ 화면은 **`since` 전의 날을 그리지 않는다** — 그 0 은 '방문 0' 이 아니라 '아직 세지 않음'이다. **과거 방문은 없다**(2026-09-28 배포부터 쌓인다).
    - 화면 `components/admin/AdminStatsSection.tsx`: KPI(오늘(지금까지)·어제·최근 7일 평균) + 쌓은 막대(회원 아래·비회원 위, 2px 틈) + 표 보기, 기간 7/30/90일.
      색은 dataviz 검증기로 통과한 2계열(파랑 #2a78d6·주황 #eb6834) — 빨강(accent)은 상태 색이라 안 쓴다(규칙 47).
      ⚠️ **오늘을 어제와 빼서 비교하지 말 것** — 오늘은 진행 중이라 아침마다 '어제보다 -8명' 으로 읽힌다(처음에 넣었다가 뺐다).
      새 지표는 이 탭 안에 섹션으로 더한다(`myPageMenu.ts` 의 `stats`).
    - JS 를 안 돌리는 크롤러는 요청을 안 보내 자연히 빠진다. localStorage 가 막힌 기기는 새로 열 때마다 새 기기로 셀 수 있다(메모리로 한 세션은 버틴다).
    - 개인정보처리방침 1항에 '방문자 집계용 기기 식별값(무작위, 개인과 연결하지 않음)'을 적었다.
    - 비회원이 **무엇을 보고 얼마나 머물렀는지**는 같은 탭의 '비회원 둘러보기'(규칙 64) — 기기 번호와 다른 값으로 묶는다.
    - **[사용자 관리]에서도 쓴다**(2026-10-25) — 마지막 탭 **[오늘 방문]**(`GET /admin/users?visited=today`, 오늘 기록이 있는 회원 · Admin 제외 · 최근 접속 순,
      탭 옆 숫자는 [통계] 와 같은 `stats/visitors?days=1` 의 회원 수)와 회원마다 **'최근 7일 중 N일 방문'**(`visitDays7`) · 오늘 탭에선 '오늘 처음 HH:MM'.
      규칙은 `lib/visitStats.ts` 의 `memberVisitSummary`·`visitedTodayWhere`. ⚠️ 단위는 **날**이다(기기 × 하루 한 줄이라 하루에 몇 번 왔는지는 모른다) —
      '방문 횟수'로 부르지 말 것(`adminUserVisits.test.ts` 가 막는다). 횟수가 필요하면 기록 방식부터 바꿔야 한다.
    - 회귀: backend `visit-stats.test.ts`(11 — 하루 한 줄·동시 요청·비회원→회원·사람 단위·Admin 제외·KST 경계·0 채우기·권한·오늘 방문 회원·7일 방문한 날) · frontend `adminUserVisits.test.ts`(3) ·
      frontend `visitStats.test.ts`(7) · e2e `59-admin-stats.spec.ts`(4 — **실제 브라우저가 들어오면 세어지는지**를 전후 차이로 잰다, 여러 화면을 다녀도 요청 한 번).

59. **공모 흐름 화면(등록·지원·지원자 관리·출품 자료·운영·정산)의 규칙** (2026-09-29, 사용자 결정 — DESIGN.md 비참조, 이 흐름 화면만)
    처음 온 사람이 "그래서 뭘 누르지?" 에서 막히던 것을 고쳤다. 상세는 architecture.md 「공모 흐름 UX 개편」.
    ⚠️ 2026-11-20 개편(**규칙 88**)으로 카드·구역 구성은 바뀌었다(줄 목록 + 공모 한 건 화면) — 아래의 말·부품·확인창·출품 자료 버튼 규칙은 그대로다.
    2026-10-03 점검 후속(삭제 요청 · 모집 인원 · 종료 뒤 잠금 · 따라오는 [지원하기] · 미저장 확인)은 **규칙 63**.
    - **말은 `frontend/src/lib/flowLabels.ts` 한 곳** — 단계 이름(`stageOf`), 지원 상태(갤러리: 검토 대기·수락됨·거절 / 작가: 심사 중·선정·미선정),
      카드의 '지금 할 일'(`galleryNextTask`·`artistNextTask`), `SUBMISSION_TERM='출품 자료'`. ⚠️ 화면에 단계·상태 문자열을 새로 적지 말 것 —
      예전엔 같은 자료를 '작가 자료·제출 자료·내 전시 정보·작가 제출 정보' 로 여섯 가지로 불렀고, '확정' 이 지원 수락과 전시 단계 두 뜻이었다.
    - **디자인 부품은 `components/flow/`** — 칩은 `StatusChip` 3종(neutral·attention·done), 안내는 `Notice` 2종, 단계는 `ProgressSteps`(단색),
      접힌 구역은 `Disclosure`. 색은 흑백 + accent 하나(지금 할 일·위험). 파랑·노랑·초록 상자, 영문 eyebrow, 이모지를 되살리지 말 것.
      **한 구역에 주 버튼(검정)은 하나**, 나머지는 테두리 버튼·밑줄 글자.
    - ⚠️ **되돌리기 어려운 단계 전환은 전부 `ConfirmDialog details`(무엇이 바뀌는지 줄 목록)를 거친다** — 모집 마감·전시 확정·전시 종료·이전 단계로·수락·거절·정산 완료.
      예전엔 [다음 단계로 — 모집마감]이 확인 없이 공고를 내렸다(전시 종료만 물었다). `ConfirmDialog` 는 이제 `role="dialog"`(이름 = 제목).
    - **작가 출품 자료의 버튼은 [임시저장]·[갤러리에 제출] 둘뿐** — 작품 카드별 [저장]·대표작 [저장]·노트 섹션 [저장]을 되살리지 말 것
      (예전: [저장] → "대표작을 선택하세요" → 대표작은 '저장한 작품만' 이라 비활성 → 카드의 [저장]을 먼저 → 순환). 대표작은 카드의 [☆ 대표작](저장 전에도).
    - **지원자 일괄 선택은 '검토 대기' 줄에만**(2026-09-29 로컬 확인 중 지적) — 수락·거절 탭에 체크박스·[선택 수락]이 뜨면 이미 수락한 작가를 바꿀 수 있는 것처럼 보인다.
      상태 칩은 이름 옆(▾ 옆에 두면 옛 상태 드롭다운처럼 읽힌다). 일괄 처리 대상·확인창 숫자는 **아직 검토 대기인 것만** 센다.
    - **초대 코드는 접어 둔다** — 갤러리는 지원자 목록 아래 한 줄, 작가는 [내 전시]의 '초대 코드가 있나요?' 한 줄(목록이 비면 펼침). 맨 위로 되돌리지 말 것(소수 상황용).
    - ⚠️ **'지금 할 일' 버튼 이름을 그 구역의 진짜 버튼과 같게 짓지 말 것** — 할 일 버튼은 구역으로 데려갈 뿐이다. '정산 완료' 로 같았다가
      한 화면에 [정산 완료]가 둘(하나는 이동, 하나는 확정)이 됐다 → '정산 마무리하기'(E2E 60 이 잡았다). 단계 버튼도 '모집 마감' ↔ '모집 마감하기' 로 다르다.
    - **정산 문구는 확인 현황을 본다** — 작가가 모두 확인했으면 '확인하고 있어요' 가 아니라 '모두 확인했어요 → [정산 완료]', 단계도 정산 완료 차례(2026-09-29 지적).
      `galleryNextTask` 는 정산 확인 현황(확인 수·전체·이의)을 받아야 이걸 가른다 — access 응답엔 없다(공모 화면은 정산 컨트롤러에서 넘긴다, 규칙 88).
    - **지원서는 전용 페이지** `/exhibitions/:id/apply`(`pages/ApplyPage.tsx`) — 옛 `?apply=1` 은 여기로 보낸다. 경력·파일 '없음' 체크를 되살리지 말 것(서버는 빈 경력을 받는다).
      ⚠️ 약관 버전 상수가 `ApplyPage.tsx`·`InviteApplyModal.tsx` 두 곳이다(`terms-consistency.test.ts` 가 둘 다 본다).
    - **등록 폼 임시저장(갤러리·공모·전시)은 `lib/formDraft.ts`** — 만료 없음, 저장된 초안이 있으면 폼 위 `DraftNotice`([이어서 쓰기]·[새로 쓰기]),
      ⚠️ **고르기 전엔 자동저장·[임시저장]·제출 뒤 정리 모두 그 칸에 쓰지 않는다.** 예전엔 `window.confirm` 에서 [취소]를 누르고 입력하면 3초 만에 옛 초안이 덮였고,
      24시간이 지나면 말없이 사라졌다. 칸은 폼마다 하나·이 브라우저에만(여러 개·다른 기기는 서버 저장이 필요 — 하지 않았다).
    - ⚠️ grid 안 카드에 `min-w-0`(규칙 27) — [내 공모] 카드가 빠져 390px 화면이 408~472px 로 가로로 밀렸다(통계 칸 1fr 두 개가 글자 폭만큼).
    - 확인용 데이터: `cd backend && npx tsx scripts/seed-flow-stages.ts`(단계마다 공모 하나, gallery@artlink.com · Artist 1, 로컬 데모 DB 전용, `--clean`).
    - 회귀: 프론트 `flowLabels.test.ts`·`submissionFlow.test.ts`·`hooks/__tests__/useFormDraft.test.ts` · e2e `60-flow-ux.spec.ts`(A~F: 지원자 선택·단계 확인창·
      한 번 제출·지원서 페이지·정산 0%/모두 확인·임시저장). E2E 헬퍼 `openApplicantManager`·`applicantRow`·`acceptApplicant`·`openOperation`·`workspaceTab`·`taskButton`·
      `openGallerySubmissions`·`openArtistExhibition`(`e2e/lib/helpers.ts`, 2026-11-20 공모 한 건 화면으로 — 규칙 88) — ⚠️ `filter({ has })` 안쪽 로케이터는 **페이지 기준**으로 만들 것(카드 기준이면 늘 빈다).

60. **작가 홈페이지 편집 화면 — 묶음 다섯, 작품이 첫 화면** (2026-10-02, 사용자 결정 넷. `components/homepage-edit/` · `lib/homepageEdit.ts`)
    새 작가 계정으로 가입 직후부터 밟아 보니 첫 화면에 작품 올리기가 없었다(업로드 칸이 PC 2,518px · 모바일 2,747px 아래, 그 앞에 입력칸 8·버튼 33개.
    맨 위는 색·글꼴). 실서버: 작가 97명 중 작품 0점 **50명** · 작품 있는 47명 중 작품 정보가 전부 빈 작가 **38명** · 작가노트 8명 · 색·글꼴을 직접 고른 사람 0명.
    - **묶음 다섯** [작품 · 소개 · 약력 · 파일 · 꾸미기] — 홈페이지 탭과 같은 순서, **작품이 첫 화면**. 채운 묶음엔 ✓(`sectionDone` — [작품]은 정보 없는 작품이 없을 때만:
      바로 아래 "작품 N점에 정보가 없어요" 와 다른 말을 하면 안 된다. 꾸미기는 선택이라 ✓ 가 없다).
      ⚠️ **묶음은 주소가 아니라 화면 상태다.** `section=`·`focus=`·`do=info` 는 **들어올 때만** 읽고 `focus`·`do` 는 곧바로 주소에서 뗀다(새로고침마다 창이 다시 열린다).
      탭을 누를 때마다 주소를 갈아끼우면 `useUnsavedChanges` 가 쌓아 둔 가드 히스토리 항목이 어긋나 저장 뒤 뒤로가기를 두 번 눌러야 한다.
      완성도 줄의 항목도 링크가 아니라 **버튼**이다 — 링크면 쓰던 글 때문에 이탈 경고가 뜬다.
    - ⚠️ **편집 화면으로 보내는 주소는 `editHref(section, { focus, info })` 한 곳**으로 만든다(프로필 탭의 완성도 한 줄·로그인 팝업·공개 페이지의 [수정]·빈 홈페이지·PDF 탭·ArtLook).
      손으로 적으면 묶음 이름을 바꿀 때 그 한 곳만 남아 조용히 [작품] 으로 떨어진다. `homepageEditor.test.ts` 가 소스를 훑어 막는다.
    - ⚠️⚠️ **저장 바는 모바일에서 하단 탭바 위에 붙인다** — `sticky bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] lg:bottom-0 z-30`(지원서 페이지와 같은 클래스).
      `bottom-0 z-20` 이었을 땐 탭바(`fixed z-40`) 밑에 깔려 **4,300px 페이지 맨 끝에서만** 저장할 수 있었다. 눈으로는 "바가 있긴 한데?" 로 보여 못 잡는다 —
      **그 자리를 눌러 보면 무엇이 잡히는지**(`elementFromPoint`)로 잰다.
      ⚠️ 바는 **한 줄**이어야 한다. 좁은 화면에서 안내 글자와 버튼이 두 줄로 꺾이면 121px 이 되어 **첫 화면의 [작품 사진 올리기] 를 덮는다**(실측 390px) —
      안내 글자는 `hidden sm:block`. 고친 것도 작품도 없으면 바를 아예 그리지 않는다.
      고친 게 없으면 [저장] 대신 **[내 홈페이지 보기]** 가 놓인다(저장할 게 없는데 저장 버튼이 있으면 눌러야 하나 싶다).
    - **저장은 둘로 나뉜다 — 화면이 그걸 말해 준다.** 사진·작품 정보·[작가] 탭 소개·순서는 **누르는 즉시**, 글·꾸미기·주소는 **아래 [저장] 한 번에**.
      예전엔 "4장 등록 완료" 옆에 "저장되지 않은 변경사항" 이 같이 떠 무엇이 저장됐는지 알 수 없었다. 바의 왼쪽 글자가 "사진·작품 정보는 올리는 즉시 저장됩니다" ↔ "저장하지 않은 변경이 있어요".
      주소(@)는 바뀌었을 때만 `PUT /auth/me/handle` 을 **먼저** 보내고, 실패하면(이미 쓰는 주소) 글도 저장하지 않은 채 [꾸미기] 의 그 칸으로 데려간다.
      ⚠️ designConfig 는 여전히 **스타일을 건드렸을 때만** 보낸다(`themeSavePatch`, 규칙 49) — 옮기면서 이 규칙을 빠뜨리면 작가의 PDF 설정이 조용히 바뀐다.
    - **'공개/비공개' 라고 부르지 말 것 — '작가 탭에도 / 홈페이지에만'.** `showInExplore` 가 정하는 건 [작가] 탭·홈 화면에 내보낼지뿐이고,
      작품은 올리는 순간 **내 홈페이지에 다 보인다**(비로그인 실측 4/4). '비공개' 라 적힌 작품이 홈페이지에 보이는 화면이었다.
      새 작품의 기본은 '홈페이지에만'(사용자 결정) — 대신 **올린 직후 한 번 묻는다**("방금 올린 N점은 지금 내 홈페이지에만 보여요 [작가 탭에도 소개] [홈페이지에만 두기]").
      작품은 있는데 소개한 작품이 0점이면 같은 자리에 [모두 소개하기](실서버 47명 중 16명이 전부 꺼진 채라 작가 목록에 없었다 —
      2026-10-05 부터 명단은 이 값과 무관하다. '작가 탭에도' 는 작품 격자에만 걸린다).
      ⚠️ 노출은 **상태를 적어 보낸다** — `PUT /portfolio/images/explore { ids, show }`(멱등, 남의 id 가 섞이면 404). 토글(PATCH)을 N번 부르면 탭 둘에서 거꾸로 꺼진다(규칙 46 의 취지).
    - **작품 칸**: 사진 위에 겹치는 단추는 **삭제(44px)·좋아요뿐**. 순서는 [순서 바꾸기] 를 눌렀을 때만 사진 아래 ◀ ▶ — 끌어서도 옮긴다(마우스는 늘 · 손가락은 [순서 바꾸기] 에서, 규칙 72). 칸 아래 한 줄은 `tileLabel`(캡션 첫 줄) 또는 빨간 '작품 정보 입력'.
      ⚠️ `artworkTitle()` 을 쓰지 말 것 — 빈 제목에 '무제' 를 돌려줘 정보를 안 넣은 작품이 넣은 것처럼 보인다.
      ⚠️ **[작품] 묶음은 다른 묶음에 가 있어도 떼어 내지 않는다**(`<div hidden>` + `memo`). 사진 열 장을 올리는 20~30초 사이에 [소개] 를 눌러 글을 쓰는 사람이 있다 —
      떼어 내면 올리는 중 표시와 "방금 올린 N점" 안내가 사라지고, 돌아왔을 때 [작품 사진 올리기] 가 다시 눌려 같은 사진을 두 번 올린다.
    - **다 올리면 방금 올린 첫 작품의 정보 창이 바로 열린다**(2026-10-11, 사용자 결정 — 실서버 작가들이 '정보가 없어요' 줄을 보고도 작가노트부터 쓰고 떠났다).
      머리말 "방금 올린 N점 — …", [나중에 하기]. 다른 묶음에서 글을 쓰는 중에 끝났으면 열지 않는다(`active`). 그때 "올렸어요" 알림은 띄우지 않는다(휴대폰에서 머리말을 덮었다).
    - **작품 정보 창**(`ArtworkMetaModal`): 칸 순서 = 홈페이지 캡션 순서(작품명 · 제작연도 · 재료 · 크기) → 아래 '선택'(시리즈·판매 상태·설명) ·
      "홈페이지에 이렇게 나옵니다"(`museumCaption`, 홈페이지와 같은 함수) · 전에 쓴 재료·연도 칩(`recentValues`) · **[저장하고 다음 작품]**(`nextUncaptionedId` — 저장 전 목록으로 정한다).
      ⚠️ **이번에 지나온 작품은 다시 띄우지 않는다**(`passed`, 2026-11-11 신고 "세 개가 계속 번갈아 뜬다") — 정보를 안 넣고 넘기면 그 작품이 여전히 '정보 없음'이라 한 바퀴 돌아 다시 걸렸다. 한 바퀴면 끝난다.
      예전엔 저장하면 창이 닫혀 27점이면 27번 열고 닫았다.
      ⚠️⚠️ **Enter 는 저장이 아니라 '다음 칸'이다.** 제출 버튼(`type="submit"`)을 두면 브라우저가 Enter 로 폼을 낸다(아이폰 자판의 [이동] 키 포함) —
      작품명만 치고 Enter 를 누른 사람은 연도·재료·크기를 건너뛴 채 **사진이 다음 작품으로 바뀐 화면**을 본다. 버튼은 전부 `type="button"`,
      Enter 는 칸 → 칸, 마지막 칸(가로)에서만 주 버튼이고 그것도 마우스·키보드 화면에서만(휴대폰 숫자 자판의 [완료] 는 자판을 내리는 키다). Ctrl/⌘+Enter 는 어디서든 주 버튼.
      한글 조합 중(`isComposing`)의 Enter 는 건드리지 않는다.
      ⚠️ 처음 열 때 휴대폰에서는 커서를 두지 않는다 — 자판이 올라와 사진·캡션 미리보기를 가린다. '처음인가'는 불리언 플래그가 아니라
      **앞서 보여 준 작품 id** 로 가린다(StrictMode 가 effect 를 두 번 돌려도 같은 답 — 규칙 61 의 ⚠️⚠️).
    - **[약력] 묶음**: 약력(자유 글)과 항목별 경력 5칸의 관계를 한 줄로 밝힌다("둘 다 [약력] 탭에 나옵니다 — 하나만 써도 됩니다"). **약력은 필수가 아니다.**
    - **[꾸미기]**: 홈페이지 주소(@) · 대표작 · 색·글꼴. 주소 칸은 `HomepageAddressField` — 프로필 탭과 **같은 부품**(프로필은 제 [주소 저장] 버튼, 편집 화면은 아래 [저장] 에 함께).
      2026-11-14 부터 구역이 주소 · 첫 화면(대표작 · 프로필 사진 · 진행 중인 전시 띠) · 색과 글꼴 · 작품(가격) · 문의(비회원 문의 받기)다(규칙 82).
    - **편집 화면에서는 프로필 카드·마이페이지 가로 탭바를 그리지 않는다**(`MyPage` 의 `focused`). 그 위에 두면 가입 직후 도착한 작가의 첫 화면이
      작품 올리기가 아니라 내 이메일이 된다. 다른 메뉴는 상단 [메뉴]·우측 사이드바로 간다.
    - **공개 홈페이지**: [수정] 은 **보던 탭의 묶음**을 연다(`editSectionForTab`) · 작품 0점이면 주인에겐 "작품 사진을 올리면 홈페이지가 바로 생깁니다 [작품 올리기]",
      방문자에겐 "아직 준비 중인 홈페이지입니다."(주인 화면의 나머지는 사용자 결정으로 그대로 — 빈 탭을 주인에게만 보여 주지 않는다).
    - ⚠️ **기하는 E2E 가 못 잰다**(크롬 한 엔진·한 화면). 편집 화면의 틀을 고치면 `scratchpad/homepage-edit/walk.js`(크롬+WebKit × 7화면 × 18항목 = 252 확인, README)를 돌릴 것.
      이 하니스가 저장 바 두 줄 꺾임과 아이폰 SE 의 할 일 줄 밀림을 잡았다(둘 다 스크린샷으로는 "괜찮아 보였다").
    - 확인용 계정: `cd backend && npx tsx scripts/seed-nudge-demo.ts`(작품 0점 / 일부만 채움, `--clean`) — 로컬 데모 DB 전용.
    - 회귀: 프론트 `homepageEdit.test.ts`(21) · `homepageEditor.test.ts`(22, 소스 가드) · `completeness.test.ts`(7) · 백엔드 `portfolio-artwork.test.ts`(일괄 노출 5 · 약력 없이 저장 1) ·
      e2e `62-homepage-editor.spec.ts`(18: 첫 화면·올리기와 소개·올리는 중 묶음 전환·작품 정보 이어 넣기·Enter·저장(모바일 hit-test)·길·주소·프로필 탭의 한 줄) ·
      `10`·`25`·`30`·`32`·`53`·`54`·`61` 은 새 화면으로 고쳤다. E2E 헬퍼 `openHomepageEditor(page, '소개')`·`openEditSection`·`editSectionTab`·`editorSave`·`previewTab`
      (⚠️ 편집 탭과 미리보기 탭에 **같은 이름**('작품'·'약력')이 있다 — 반드시 tablist 이름으로 좁힌다).

61. **여러 역할이 들어오는 화면에서 `/mypage?tab=<역할 전용 탭>` 을 손으로 적지 말 것** (2026-10-02, `lib/operationLinks.ts`)
    관리자가 [운영 조회] → [운영 페이지] → [지원자 보기] 를 누르면 **프로필(닉네임 입력 칸)** 이 떴다. 운영 화면(`OperationPage`)의 [← 내 공모]·[지원자 보기]·
    할 일 버튼이 전부 갤러리 전용 탭(`tab=my-exhibitions`)이었고, 관리자에겐 그 탭이 없어 `resolveTab` 이 프로필로 폴백했다.
    주소가 문자열이라 타입이 못 잡고, 틀려도 **에러도 빈 화면도 아니라** 멀쩡한 프로필이 떠서 더 눈에 안 띈다(2026-09-29 개편 전의 [내 공모 운영] 버튼부터 그랬다).
    - **갤러리는 영향이 없었다** — 자기 공모·종료된 공모·위임받은 아트링크 주최 공모 × PC·모바일을 **고치기 전 코드로** 눌러 확인했다(그 탭이 자기 일터라서다).
    - `operatorWorkspace(role, hostType, exhibitionId)` 가 그 역할의 '일터' 주소와 이름을 준다:
      갤러리 → [내 공모] 그 카드(`&panel=applicants`) / 관리자·아트링크 주최 → [주최 공모] 그 카드(지원자 관리를 연 채로 — 주최자인 관리자가 수락·거절한다) /
      관리자·갤러리 주최 → [운영 조회] 그 공모의 지원 현황(**조회 전용** — 수락·거절은 그 갤러리의 일이다) / 작가·일반 → null.
      `hostType` 은 `GET /exhibitions/:id/operation/access` 가 원래 내려주고 있었다(`OperationAccess.hostType`).
    - 받는 쪽: `HostedExhibitionsSection`(`?ex=&panel=applicants` → 그 카드로 스크롤 + 지원자 관리 열기, **한 번만** — refetch 마다 걸리면 닫아도 다시 열린다) ·
      `OvExhibitions`(`?ex=` → 그 공모를 고른 채로, 종료된 공모면 [종료] 탭으로, 목록까지 받은 뒤에 지원 현황으로 내려 준다).
    - ⚠️⚠️ **'한 번만' 표시(ref)는 그 일을 실제로 한 뒤에 세울 것 — effect 맨 앞에서 세우지 말 것.**
      개발 모드(StrictMode)는 마운트 때 effect 를 **두 번** 돌린다(실행 → 정리 → 실행). `done.current = true; const t = setTimeout(스크롤); return () => clearTimeout(t)` 는
      첫 실행이 표시만 남긴 채 타이머를 치우고, 두 번째는 표시를 보고 그냥 나간다 — **아무 일도 일어나지 않는다.**
      캐시가 따뜻할 때(목록 → 운영 페이지 → 돌아옴: 마운트 순간에 데이터가 이미 있다)만 그래서, 주소를 직접 열어 보는 확인으로는 못 잡는다.
      실서버(StrictMode 없음)는 멀쩡하지만 **사용자의 로컬 확인과 E2E 는 개발 서버**다. 표시는 타이머 **안**에서 세운다(이 저장소에서 세 곳을 그렇게 고쳤다:
      운영 조회·주최 공모의 딥링크, 작품 정보 창의 '처음 열었는가' — 마지막 것은 불리언 대신 **앞서 보여 준 작품 id** 와 비교한다).
    - **안전망** `aliasTab`(`lib/myPageMenu.ts`): 관리자가 갤러리의 `tab=my-exhibitions&ex=7` 주소(갤러리가 보낸 링크·옛 알림)로 들어오면 [운영 조회] 로 열고 주소도 고쳐 쓴다.
      ⚠️ 이건 안전망이다 — 새 링크는 처음부터 역할에 맞게 만들 것.
    - 회귀: 프론트 `operationLinks.test.ts`(20 — `OperationPage`·`ExhibitionDetailPage` 같은 공용 화면에 역할 전용 탭 주소가 박혀 있지 않은지 소스를 훑는다) ·
      e2e `63-operator-links.spec.ts`(8 — 관리자·갤러리·위임 갤러리가 **눌러서 어디에 도착하는지**).

62. **포트폴리오 만들기(PDF) 화면 — 미리보기가 주인공, 편집은 처음부터 보이고, 저장은 바로 내려받기** (2026-10-03, 사용자 결정 열다섯.
    `frontend/src/components/portfolio-maker/` · `lib/portfolioMaker.ts`(판단) · `lib/portfolioExport.ts`(내려받기) · 마이페이지 `?tab=portfolio`)
    새 작가로 밟아 보니 기능은 다 있는데 **처음 온 사람이 쓸 수 있는 화면이 아니었다** — 첫 화면에 결과물도 저장 버튼도 없고(PC 제목 y409 · [PDF 저장] y856 ·
    미리보기 y894), 설정을 다 펴면 누를 것 68개, [PDF 저장] 은 인쇄 창을 열었고(안 열려도 성공 토스트), 표지에 닉네임·마지막 장에 전화번호가 찍히는 줄은
    저장한 뒤에야 알았다. 실서버: 작품 있는 작가 47명 중 디자인을 바꿔 본 사람 1명 · 버전 0개.
    ⚠️ **2026-11-30 리뷰 뒤 바뀐 것은 규칙 93 에 있다** — 머리 한 줄(제목·용지·상태·[작품·글]) · 디자인 카드(표지|속지) · 쪽 줄과 [한눈에] · 쪽 위 [작품 정보]·[글 고치기] · 표지 고르기 · 처음 디자인 · 설명 기본 켬.
    - **화면(위→아래)**: `PortFolio` + [+ 작품·글 추가·수정](홈페이지 편집으로 — '내용 고치기'는 자료를 넣는 곳으로 안 읽혔다) → **용지**(세로 A4·가로 A4·와이드, 맨 위에 따로)
      → 상태 줄 "작품 N점 · M쪽" + 할 일 한 줄(`TaskLine compact`) → **디자인 6종**(넓은 화면 한 줄, 그 아래는 3×2, **설명 글 없음**, 추천은 순서로만)
      → 미리보기(t800 썸네일, 쪽을 누르면 크게 보기 — 원본) + **편집**(PC 는 오른쪽 패널이 **열린 채로** 시작 / 휴대폰은 아래 바 위 **탭 줄**이 늘 있고 누르면 시트)
      → 아래 바 [꾸미기](PC 패널 열고 닫기)·[작품 고르기]·**[PDF 저장]**(화면의 주 버튼 하나). 설명 줄("올려 둔 작품과 글로…")은 없앴다(사용자 요청).
    - **편집 탭 다섯** [표지 · 작품 · 약력 · 색·글꼴 · 이름·연락처]. ⚠️⚠️ **한 탭의 옵션은 그 쪽만 바꾼다** — 책 전체에 걸리는 건 [색·글꼴]·[이름·연락처]·용지뿐.
      그래서 둘로 나눈 값이 있다: 글 정렬 `proseAlign`(작가노트·약력) / `worksProseAlign`(시리즈 소개·작품 설명, 엔진은 `worksTheme` 로 그린다),
      프로필 사진 `artistPhoto`(작가노트 쪽) / `contactPhoto`(마지막 장). 옛 저장값은 하나였던 값을 둘 다 물려받는다(`normalizePdfDesign`).
      [처음 상태로] 도 **그 탭만**(`resetTab` + `TAB_KEYS` — '처음' 은 고른 디자인의 값이다, 규칙 93). ⚠️ 디자인 키를 더하면 `TAB_KEYS` 에도 적을 것 — `portfolioMaker.test.ts` 가 모든 키가 정확히 한 탭에
      속하는지 대조한다(빠지면 어느 탭도 그 값을 못 되돌린다). [이름·연락처] 에는 [처음 상태로] 가 없다(꺼 둔 전화번호가 한 번에 다시 실리면 안 된다).
    - **용지는 디자인이 아니다** — 디자인 카드(`applyDirection`)·[처음 상태로] 가 용지를 안 바꾼다. 예전엔 '작품 우선'·'다크 룩북' 을 누르면 말없이 가로 A4 가 됐다.
      카드 표시(`isCurrentDirection` — 2026-11-30 부터 `design.direction` 하나로 본다, 그 전 `directionMatches`)도 용지를 보지 않는다. 카드 그림은 지금 용지로 그린다(거짓말하지 않게).
    - **[약력] 탭**(신설) — 싣는 항목(작가노트 · 약력 글 · 학력 · 개인전 · 단체전 · 아트페어 · 수상, `cvShow`) · 약력 자리(작품 앞/뒤, `cvPosition`) ·
      경력 단 수(자동/한 단/두 단, `cvColumns`) · 영문 머리말(`cvEnglish`) · 글 정렬 · 작가노트 사진. 쪽을 만들지 말지와 그리는 쪽이 **같은 판정**(`cvContent`)을 본다 —
      다 꺼도 머리말만 있는 빈 쪽이 생기지 않는다. 작품 앞이면 작가노트 바로 다음이고, 작품 목록의 쪽번호는 옮긴 뒤의 번호다.
    - **이름·연락처**: 문서 이름은 **실명이 기본**(`nameSource`, 닉네임을 고를 수 있다) · 마지막 장 연락처는 항목마다(`contact`, 기본 전부 켬) · 실을 게 없으면
      마지막 장을 만들지 않는다. 이름 규칙은 `portfolioName` 하나(표지·머리말·약력·마지막 장·파일 이름). 갤러리 도록은 이 설정과 무관하다(`boothKit.test.ts`).
    - **저장 창**(`SaveDialog`): 누르기 **전에** "이렇게 실립니다"(이름·마지막 장, `printedInfo` — 꾸미기와 같은 함수) → **[PDF 내려받기]**(기본) →
      창 안에서 진행·결과(토스트 안 씀) → 다음 할 일([모집공고 보러 가기] 등). '다른 형식': 글자가 살아 있는 PDF(인쇄 창 — 누르기 전에 순서를 보여 주고, `beforeprint` 가 안 오면
      성공이라 하지 않는다) · PPT. **'내 홈페이지 [포트폴리오] 탭에도 올리기'** 는 기본 꺼짐(`PUT /portfolio/file`, 빈 칸 있는 파일·20MB 초과는 올리지 않는다).
      ⚠️ 2026-09-16 의 "[PDF 저장] = 인쇄 경로(벡터)" 를 **뒤집은** 것이다(규칙 54) — 처음 온 작가가 인쇄 창에서 대상을 바꾸지 못했고, 사이트가 파일을 받을 수도 없었다.
    - **바로 내려받기**(`lib/portfolioExport.ts`): 쪽을 **한 번만** 굽고(≈240dpi, JPEG 0.9) 9.4MB 를 넘을 때만 구운 JPEG 를 줄여 다시 압축한다(`pickStep` 사다리 —
      쪽을 다시 그리지 않는다). html2canvas 에 `ignoreElements` 로 앱 화면을 복제하지 않게 해 휴대폰 시간이 절반이 됐다(30점 43.6초 → 19.4초, CPU 4배 느리게).
    - **디자인 자동 저장**(`useDesignAutosave`): 0.8초 모아 **디자인만**(`PUT /portfolio/design`) · 요청은 줄을 세운다(겹치지 않는다) · 떠날 때 남은 것을 보낸다 ·
      웹 전용 키는 `keepWebOnlyKeys` 로 싣는다(규칙 49). ⚠️ 이 화면에서 `PUT /portfolio`(전체 교체)를 쓰지 말 것 — 다른 탭에서 고친 글을 옛 글로 되돌렸다.
      서버도 `PUT /portfolio` 는 `portfolioFileUrl` 을 **보냈을 때만** 바꾸고(편집 화면은 바꿨을 때만 보낸다), 옛 파일은 지원서가 가리키면 지우지 않는다(`deletePortfolioFileIfUnused`).
    - **구성**(= 서버 `PortfolioVersion`, 화면에서는 '버전' 이라 부르지 않는다): 아래 바 [작품 고르기] → `WorkPicker`("N점 · 약 M쪽", 이름 '제출용 N'). 12개 상한.
      ⚠️ 보던 구성이 **다른 곳에서 지워지면** 전체 작품으로 돌아온다(저장이 404 → `onGone`, 또는 목록에서 사라짐) — 그대로 두면 고칠 때마다 404 에 갇힌다.
      판정은 '목록에 **한 번 나타났다가** 사라진 것'만(방금 만든 구성은 캐시 알림이 선택보다 늦게 온다 — `seenVersions`).
    - ⚠️⚠️ **'세고 나서 만들기' 상한은 `withKeyLock`**(`backend/src/lib/keyLock.ts`, Postgres 트랜잭션 advisory lock) — 구성 12개·저장 기록 하루 100줄.
      신뢰성 검사(e2e 65)에서 동시 5개 → 14개, 26개씩 5번 → 104줄이 나왔다. Serializable 은 한 사람이 20개를 몰아 보내면 재시도가 바닥나 쓰지 않았다(정원 `withSeatLock` 도 2026-11-21 에 같은 이유로 advisory lock 이 됐다).
      ⚠️ 잠근 뒤의 읽기·쓰기는 **`tx` 로** 할 것.
    - **기하 함정**(전부 스크린샷으로는 "괜찮아 보였다" — 하니스가 잡았다):
      ① Esc 는 맨 위의 것 하나만 닫는다 — `useEscapeKey`(리스너를 한 번만 붙이고 함수는 ref). 부모가 매 렌더 새 `onClose` 를 주면 리스너가 떼어졌다 붙으며
         처리 중인 Esc 를 놓쳐 **뒤의 패널만 닫혔다**. 패널은 `yieldToModal`(모달 창이 떠 있으면 양보).
      ② 쪽 위 이름 줄은 쪽마다 40px(`PAGE_LABEL_H`) — 단추 있는 쪽만 높으면 휴대폰 시트가 표지 아랫부분을 가렸다.
      ③ PC 패널을 연 채로 시작하자 들어오자마자 표지로 스크롤돼 용지가 가려졌다 → 미리보기는 **탭을 누를 때만** 데려간다(`scrollReq`, 0 이면 안 움직인다 — StrictMode 안전).
      ④ 페이지 맨 위에서 패널 아랫부분이 아래 바 뒤에 깔렸다 → 패널 높이를 보이는 띠에 맞춘다(`CustomizePanel` 의 `fit`). 1024px 에서 마지막 장으로 가면 패널 머리가
         상단바 뒤로 숨었다 → 마지막 칸을 받쳐 둔다(`BookPreview tailRoom`).
      ⑤ 아래 바는 모바일에서 탭바 위(`bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))]`), PC 한 줄 · 휴대폰 두 줄(탭 줄 + 버튼 줄).
      ⑥ 화면 글자 12px 이상 · 누르는 곳 40px 이상(예전: 이름표 9px · 색 단추 28px · 표지 × 16px).
      아이폰 SE(568px)는 두 줄 바·용지 줄·디자인 3×2 의 대가로 첫 화면에 표지가 안 보인다 — 사용자가 알고 고른 모양이다.
    - **알리는 곳**: 지원서의 포트폴리오 파일 칸(파일이 없을 때 [PDF 만들기] **새 탭** — 지원서엔 임시저장이 없다 — + [홈페이지에 올린 파일 불러오기]) ·
      홈페이지 편집을 저장한 직후 공개 홈페이지에 한 줄(작품 3점 이상, 닫거나 PDF 를 한 번 저장하면 다시 안 뜬다).
    - **사용 기록**: `PortfolioExport`(마이그레이션 `20261003120000_portfolio_export`, 날짜·쪽수·작품 수·방식·홈페이지에 올렸는가, 파일은 남기지 않는다) →
      `POST /portfolio/exports`(작가만, 실패해도 조용히) → Admin [통계] 탭 "포트폴리오 PDF 저장"(`GET /admin/stats/portfolio-exports`). 개인정보처리방침 1항에 적었다.
    - 회귀: 프론트 `portfolioMaker.test.ts`(판단) · `portfolioMakerScreen.test.ts`(소스 가드) · `portfolioFormats.test.ts`「약력 탭 · 쪽마다 따로」 · `boothKit.test.ts` ·
      백엔드 `portfolio-export.test.ts`(디자인만 저장 · 파일 · 기록 · 동시 상한) · `portfolio-versions.test.ts`(동시 12개) ·
      e2e `64-portfolio-maker.spec.ts`(18, A~K — 눌러서 무슨 일이 나는가) · **`65-portfolio-maker-reliability.spec.ts`(13, R1~R12 — 여러 번·빠르게·동시에·망가진 상황)** ·
      하니스 `scratchpad/portfolio-maker/walk.js`(크롬+WebKit × 8화면, 720확인, README) · `export.js`(실제 내려받기 시간·용량) · `shrink.js`(용량 맞추기).
      헬퍼 `openPortfolioMaker`·`openCustomize`(PC 는 패널, 휴대폰은 탭 줄)·`customizeTab`·`customizePanel`·`makerBar`·`paperRadio`·`saveDialog`·`previewPage(OfKind)`.

63. **공모 흐름 점검 후속 — 삭제 요청 · 모집 인원 · 종료 뒤 잠금 · 출품 자료 모양 · 주소 · 보안 헤더** (2026-10-03, 사용자 결정 여덟. 보고서 `scratchpad/flow-audit-2026-10-03.md`,
    상세 architecture.md 「공모 흐름 점검 후속」). **DB 스키마·Render 환경 변수 변경 없음.**
    - **삭제** — 판정은 `backend/src/lib/deletion.ts` **한 곳**(서버 DELETE · `GET …/delete-check` · 화면이 같은 답). 공모는 수락 작가·판매·정산 기록이 있으면,
      갤러리는 그런 공모가 있거나 아트링크 주최 공모의 주관이면 **갤러리가 직접 못 지운다**(관리자는 된다). 대신 **삭제 요청**:
      `ApprovalRequest` 유형 `EXHIBITION_DELETE`·`GALLERY_DELETE`(`changes={reason,title}`) → 관리자 [승인 관리]에서 [삭제 승인]/[거절]. 같은 대상 대기 요청은 하나(`withKeyLock`).
      ⚠️ 지우는 본체는 `deleteExhibitionWithNotice`/`deleteGalleryWithNotice` — 직접·갤러리 삭제·요청 승인이 **같이 쓴다**(지원·참여 작가 알림 `EXHIBITION_DELETED`).
      새 삭제 경로를 만들면 이걸 부를 것. 정산이 끝난 공모는 요청도 받지 않는다(기록 보존 — 1:1 문의).
    - **모집 인원은 갤러리가 직접** `PATCH /exhibitions/:id/capacity`(화면: [지원자] 머리줄 [모집 인원 변경]). 1~1000(`CAPACITY_MAX`, 프론트 `lib/utils.ts` 와 같은 값) ·
      아트링크 주최는 관리자만 · 전시 종료 전까지 · 수락 수보다 적게는 400(`withSeatLock`). 정원이 차면 **갤러리 할 일만** "정원(N명)이 찼어요. 모집을 마감하세요"(작가 화면·지원은 그대로).
      날짜 변경은 여전히 1:1 문의다(지원자가 그 날짜를 보고 지원했다).
    - **전시 종료 뒤** — 갤러리는 지원 상태를 못 바꾼다(400, 관리자 예외 · 개발자 도구 '수락 되돌리기' 는 그대로) · 판매나 정산 확인 요청이 있으면 **종료를 되돌릴 수 없다**
      (공모 화면 [⋯] 의 "'전시 종료' 되돌리기" 가 잠기고 이유가 붙는다 — 규칙 88). 화면은 `ApplicantManager ended` 로 체크박스·버튼·초대 코드 줄을 감춘다.
    - ⚠️⚠️ **출품 자료는 `lib/submissionSchema.ts` 를 통과한다** — 쓸 때 `parseSubmissionBody`(틀리면 400), 읽을 때 `readArtworkList`·`readCv`·`readNote`(틀린 모양은 건너뛰고 **던지지 않는다** —
      예전엔 직접 호출로 넣은 이상한 값 하나에 갤러리 출품 자료 목록·캡션이 500).
      **키 순서를 바꾸거나 빈 키를 채우지 말 것** — 화면의 '저장 안 된 변경' 판정이 보낸 값과 받은 값의 `JSON.stringify` 비교라, 서버가 순서를 바꾸면 저장 직후에도 늘 '미저장' 이 뜬다.
      ⚠️ 출품 자료에 **새 칸을 만들면 `ARTWORK_KEYS`/`CV_*_KEYS`/`NOTE_KEYS` 에도 추가**할 것 — 빠뜨리면 그 칸이 저장할 때마다 **조용히 사라진다**(`submission-schema.test.ts` 가 프론트 타입과 대조).
    - **사용자가 올린 파일 주소는 `ownFileUrl`**(`lib/safeUrl.ts`) — 우리 저장소(`/uploads/`·`/demo-art/`·`/images/` 또는 R2 `matchR2Base`)만. `safeFileUrl` 은 `//외부`·`/\` 를 거절한다
      (`/` 로 시작해도 **다른 호스트**다). 지원서·공모 포스터·홍보 사진·출품 자료·홈페이지 작품/파일에 적용. ⚠️ **테스트 픽스처에 `https://example.com/…` 이미지를 쓰지 말 것** — 400 이다(`/uploads/…`).
      E2E 공모 픽스처의 지역도 `'SEOUL'` 같은 코드로(`'서울'` 은 400 — 등록 스키마가 지역 enum 을 본다).
    - **공개 응답은 고른다** — `maskGallery`(`hiddenArtistIds` 제거) · `maskExhibition`(운영자·관리자가 아니면 `cardFeeRate`·`settlementRequestedAt`·`rejectReason` 제거). 공모를 통째로 내려주는 새 공개 경로를 만들면 이걸 통과시킬 것.
    - **공모 조회수(`viewCount`)는 그 공모를 올린 갤러리 주인과 관리자만 본다**(2026-10-05 사용자 요청 — "다른 갤러리 것은 못 보게").
      판정은 `lib/viewCount.ts canSeeExhibitionViews` 한 곳: Admin, 또는 `hostType='GALLERY'` 이고 주관 갤러리 주인. ⚠️ **운영 권한(`canOperate`)과 기준이 다르다** —
      아트링크 주최 공모를 위임받아 운영하는 갤러리는 못 본다(올린 곳이 아트링크다). `maskExhibition` 이 `viewCount` 를 지우고(공개 목록·갤러리 상세의 공모 목록),
      공모 상세·`my-exhibitions`·`my-operation-overview` 는 이 함수로 되돌려 싣는다. 작가의 `my-applications` 에도 싣지 않는다.
      화면은 공모 상세의 `ViewCountBadge owner`(값이 왔으면 그린다)와 [내 공모] 카드의 '조회 N'. 올린 갤러리·관리자의 조회는 원래 세지 않는다(`bumpViewCount`).
      ⚠️ 갤러리·전시(Show) 상세의 `viewCount` 는 아직 누구에게나 응답에 실린다(화면은 관리자만) — 같은 규칙을 원하면 거기도 서버에서 뺄 것. 회귀: `view-count.test.ts`「공모 조회수는 올린 갤러리·관리자만 본다」(7) · 프론트 `viewCountBadge.test.ts`(5).
    - **보안 헤더** `helmet`(`index.ts`) — iframe 은 같은 출처만(`frame-ancestors 'self'` — ArtLook 은 같은 출처라 괜찮다) · HSTS(운영만) · nosniff · Referrer-Policy.
      COOP `same-origin-allow-popups`(카카오 로그인 팝업) · CORP `cross-origin`(이미지 프록시·공유 미리보기). ⚠️ **CSP 전체는 넣지 않았다** — 외부 글꼴·pdf.js(jsDelivr)·카카오·R2 목록부터 만들 것.
    - **확인 없는 비밀번호 가입(`POST /auth/signup`)은 운영에서 404**(`NODE_ENV=production` 이고 `ENABLE_PASSWORD_AUTH=true` 가 아니면) — API 로 남의 이메일을 선점할 수 있었다.
      로컬·테스트·E2E 는 그대로 열린다. ⚠️ **로그인(`POST /auth/login`)은 2026-10-08 부터 운영에서도 열려 있다** — 갤러리가 인증번호로 이메일을 확인하고 가입한다(규칙 66).
      인증 한도(15분 30회)는 **로그인·가입 POST 에만**(`/auth/me`·중복 확인이 같이 세져 15분간 로그인이 막혔다) — 인증번호 받기·확인·갤러리 가입·비밀번호 재설정도 같은 한도.
    - **업로드** — 여러 장 API(`/upload/images`)는 지웠다(화면 미사용). 동시 처리 3개(`uploadSlot`, 넘치면 기다리고 30개 넘게 밀리면 503).
    - **화면** — 경로가 바뀌면 맨 위로(`ScrollToTop`, **`useLayoutEffect`** — useEffect 면 첫 프레임이 옛 위치로 그려졌다, POP·같은 경로는 그대로) ·
      화면 안에서 입력을 떼어 내는 동작은 `confirmDiscardUnsaved()` 를 먼저(카드 접기·다른 카드·탭·카드 제목 이동 — 페이지 이동 경고만으론 못 막았다) ·
      모바일 토스트는 위쪽(`AppToaster`) · 공모 상세의 따라오는 [지원하기] 줄(`data-apply-bar` — **페이지 맨 바깥 래퍼의 자식**이어야 첫 화면부터 붙는다, 휴대폰은 탭바 위) ·
      지원서·출품 자료 약력은 **5항목**(`PORTFOLIO_CATEGORIES` · `lib/submissionChecklist.ts CV_SECTIONS` 한 곳 — 예전엔 네 군데 복사본에 학력이 없었다) ·
      '작가 자료 제출 마감일' → **'출품 자료 제출 마감일'** · 작가가 정산에 답했으면 '확인 필요' 를 띄우지 않는다(`mySettlementStatus`) · 공모 시작일 전 지원은 400.
    - ⚠️ 알림 문구 — 선정 `"<공모명>"에 선정되었어요. [내 전시]에서 출품 자료를 제출해 주세요.`(공모만 진행은 앞 문장만), 미선정 `"<공모명>" 지원 결과가 나왔어요.` **까지만**(사용자 지정).
    - **지원 줄·지원서에 안내 글자를 두지 않는다**(2026-10-03 사용자 요청) — 공모 상세 따라오는 줄의 '홈페이지에 적은 약력·작품으로 지원서가 미리 채워져요',
      지원서 하단 줄의 '남은 것 · …'/'다 채웠어요 …', 약력 칸 설명 '어떤 작업을 하는 작가인지…' 를 지웠다. 빈 칸 안내는 [지원하기]를 누를 때(토스트 + 빨간 칸 + 그 칸으로 이동).
      로그인 안내('작가 계정으로 로그인하면…')·초대 안내('지원서 없이 내 포트폴리오로…')·시작 전 날짜는 남겼다(버튼만으로는 모르는 정보).
      **예외 — 비회원의 [로그인하고 지원하기] 바로 아래 한 줄**(2026-10-04 사용자 요청, 광고로 온 비회원 90% 가 공모 상세만 보고 나가서):
      "작가 회원은 아트링크의 모든 서비스를 **무료**로 이용해요"('무료'만 `text-accent`). ⚠️ 주어 '아트링크'를 빼지 말 것 — 갤러리가 참여비를 받는 공모가 있어
      '모든 서비스 무료'만 쓰면 그 공모가 무료라고 읽힌다. 로그인한 작가의 [지원하기]·[간편 지원]에는 없다(`flowFixes.test.ts` 가 소스로 지킨다).
    - ⚠️⚠️ **서식 있는 소개 — 공모 소개·전시 소개**(2026-10-03, 갤러리 소개 규칙 50 과 같은 편집기). 저장하는 길 **다섯** — 갤러리 공모 등록 · 아트링크 주최 등록 ·
      공모 소개 수정(`PATCH /exhibitions/:id/description`) · 전시 등록/수정 · 수정 요청(`edit-request`, 관리자가 승인하면 그대로 저장되는 길) — 이 전부
      서버 `lib/richText.ts richField()` 를 탄다(허용 목록 + 보이는 글자 2만 자 + 빈 글 400). **새 저장 경로를 만들면 반드시 여기를 거칠 것** — 화면이 HTML 로 그리므로 안 거르면 저장형 XSS 다.
      ⚠️ 이 값을 **글자로만** 쓰는 곳은 태그를 벗길 것 — 서버 검색엔진 설명(`seoMeta.ts`)은 `richTextPlain`(문단 경계에 띄어쓰기), 단체전 도록 PDF 는
      프론트 `richToText`(문단·목록 줄바꿈 유지). 화면에서 그릴 땐 `<RichText>`(공모·전시 상세 · 관리자 [승인 관리]).
      ⚠️ 편집기(`RichTextEditor`)는 이제 **바깥 값 변경을 따라간다**(임시저장 [이어서 쓰기] · 제출 뒤 비우기 — `lastEmitted` 와 다르면 `setContent`) — 처음 값만 읽던 때라
      등록 폼에 붙이자 복원한 소개가 안 보였다. 부모의 `onChange` 는 ref 로 최신 것을 부르지만, 폼에서는 **함수형으로 갱신**할 것(`setForm(prev => …)`).
      E2E 에서 소개 칸은 `typeRich(page, '공모 소개', …)`(`e2e/lib/helpers.ts`) — contenteditable 이라 placeholder 로 못 찾는다.
    - 회귀: 백엔드 `flow-fixes.test.ts`(40) · `submission-schema.test.ts`(7) · `rich-descriptions.test.ts`(9) · 프론트 `flowFixes.test.ts`(13) · `flowLabels.test.ts` ·
      `richText.test.ts`(richToText·소스 가드) · e2e `66-flow-fixes.spec.ts`(11) · `67-rich-descriptions.spec.ts`(3 — 공모·전시 상세에서 도구 막대로 쓰고 방문자 화면의 요소 · API 로 넣은 위험한 HTML).

64. **Admin [통계] 탭 — 비회원 둘러보기(무엇을 보고 얼마나 머물렀나)** (2026-10-03, 사용자 요청 — 광고로 들어온 비회원이 왜 가입을 안 하는지 보려고)
    - **남기는 것**: 로그인하지 않은 방문이 본 화면의 순서 + 그 화면이 **보이는 동안** 머문 시간 + 로그인·가입으로 이어졌는지. **들어온 경로(광고·검색·이전 사이트)는 남기지 않는다**(사용자 결정).
      계정·IP·기기 정보·검색어 없음. 표 `GuestVisit`(id = 화면이 방문마다 새로 만드는 무작위 값 — 일간 방문자의 기기 번호와 **다른 값**이라 계정과 이어지지 않는다)
      + `GuestPageView`((visitId, seq) unique). 90일 뒤 지운다(`pruneGuestActivity` — 스케줄러 없이 기록·통계 요청 때 시간당 한 번).
    - 규칙은 서버 `backend/src/lib/guestActivity.ts` · 화면 `frontend/src/lib/guestActivity.ts`(`useGuestActivity(isAuthenticated)`, App 맨 위 — 라우터 안이어야 한다).
      방문 = 탭 하나(sessionStorage) — **탭이 열려 있는 한 같은 방문**(띄워 둔 탭에 몇 시간 뒤 돌아와도·새로고침해도 이어진다. 2026-10-04 사용자 결정 —
      예전엔 30분 쉬면 새 방문이라 돌아와서 보던 화면(모집공고 등)이 '처음 본 화면'에 섞였다. 쉬는 시간으로 끊는 규칙을 되살리지 말 것) · 머문 시간은 보이는 동안만(가려지면 멈춤, 한 화면 최대 30분) · 0.7초 미만으로 넘어간 화면(리다이렉트)은 안 남긴다.
      보내기는 `navigator.sendBeacon` + `text/plain`(헤더를 못 단다 — 서버 라우트가 `express.text` 로 받아 JSON.parse) — 화면 이동(5초 묶음)·가려짐·`pagehide`·문서 첫 화면 3·15·35초.
    - ⚠️ **주소는 경로 + `tab`·`work` 만** — 카카오 로그인 뒤 주소에 인증 코드(`?code=`)가 실려 온다. 화면 `guestPath` 와 서버 `normalizeGuestPath` 가 같은 규칙(프론트 테스트가 서버 소스와 대조).
    - ⚠️ 같은 화면을 여러 번 보낸다 — 머문 시간은 **더 큰 값으로만** 고친다(`updateMany … durationMs lt`, 규칙 46).
    - ⚠️ **'떠남'(`leftAt`, pagehide)은 새 화면이 들어오면 지운다**(새로고침·카카오에서 돌아옴 = 같은 방문). 판정은 시간 갱신이 아니라 **새로 들어간 행 수**(`createMany().count`) —
      늦게 도착한 가려짐 신호가 떠남을 지우면 안 된다. 떠남이 없으면 마지막 기록 뒤 30분은 '아직 보는 중일 수 있음'(처음엔 이게 없어 방금 끝난 방문이 전부 '보는 중'으로 보였다).
    - 로그인하면 그 방문을 LOGIN 으로 닫고 멈춘다. 카카오 가입을 마쳤으면 SIGNUP — `AuthCallbackPage` 가 **login 전에** `noteGuestSignup()`. 가입 정보 입력 단계는 주소가 그대로라
      `noteGuestStep('/auth/register')` 로 따로 남긴다(서버가 '가입 정보 입력'으로 읽는다 — 거기서 그만두는 사람이 가입 전환의 핵심). 새 로그인 경로를 만들면 이 둘을 볼 것.
    - ⚠️⚠️ **카카오 인증 뒤 콜백이 다른 탭에서 열린다 — 통계 문제가 아니라 가입 흐름의 구멍이었다** (2026-10-04 실서버 기록
      `카카오 로그인 3초 → 로그인 1초 → 카카오 로그인 1초 → 가입 정보 입력 23초 → 가입 완료`). 방문이 콜백에서 시작했다 = 그 콜백이 **sessionStorage 가 빈 곳**에서 열렸다
      (방문 번호도 OAuth state 도 그 저장소에 있다). 그래서 state 를 못 찾아 '보안 검증 실패' 2초 → 로그인 화면 → 다시 눌러서야 가입됐고(3초 = 2초 대기 + 화면 로드,
      서버 교환 실패라면 5초 대기다), 지원하려던 공모로 돌아갈 길(`post_login_redirect`)도 원래 탭에 두고 와 마이페이지로 떨어졌으며, 광고 → 공모 상세 → 로그인까지 본
      원래 방문은 '로그인 앞에서 나감'으로 따로 남았다. 로컬 재현(같은 브라우저 새 탭·다른 브라우저 둘 다 같은 줄이 나온다): `scratchpad/oauth-newtab/repro.js`.
      어느 환경이었는지는 기록에 없다(기기 정보를 안 남긴다) — 휴대폰에서 카카오톡 앱 인증 뒤 새 탭·다른 브라우저로 돌아오는 경우로 본다. COOP 헤더는 원인이 아니다(크롬·WebKit 실측, 왕복 뒤 sessionStorage 유지).
      - **state 는 탭 + 브라우저(localStorage) 양쪽에** 적는다(`lib/oauthState.ts`, 30분 · 한 번 쓰면 양쪽에서 지움 · 로그인 뒤 갈 곳도 함께 → 콜백이 그 탭에 되살린다).
        이 브라우저가 적지 않은 state 는 여전히 거절한다(로그인 CSRF 방어 그대로 — state 없이 받아들이지 말 것).
      - **다른 브라우저**(인앱 → 사파리·크롬)는 저장소가 달라 못 맞춘다 → 튕기지 않고 그 자리에서 [카카오로 계속하기] 를 한 번 더 누르게 한다.
        ⚠️ 자동으로 카카오에 다시 보내지 말 것 — 사용자 동작 없이 부르면 휴대폰에서 카카오톡 앱 실행이 막힌다.
      - **카카오로 보내는 길은 `lib/kakaoLogin.ts startKakaoLogin` 하나**(`KakaoLoginButton`) — 거기서 `noteGuestOAuthStart(state)` 가 방문 번호를 **그 state 에 묶어**
        브라우저 저장소에 넘겨 두고(`artlink-guest-handoff`, 30분), state 가 같은 콜백 탭이 이어받는다(`readHandoff`). 이어받는 탭은 순번을 `HANDOFF_SEQ_GAP`(20) 건너뛴 곳부터
        쓴다(떠나는 탭이 마저 보낼 로그인 화면 몫 — 같은 순번이면 서버가 버린다). 같은 탭으로 돌아오면(보통) 넘긴 값은 지워지고 순번도 건너뛰지 않는다.
        ⚠️ **방문 번호를 카카오로 보내지 말 것**(state 에 섞지 말 것) — 계정과 잇지 않는다는 약속이 깨진다. 그래서 다른 브라우저로 돌아온 방문은 여전히 콜백에서 시작한다.
      - 회귀: frontend `oauthState.test.ts`(11) · `guestActivity.test.ts` 「다른 탭에서 열려도 같은 방문」(4)+소스 가드 · backend `guest-activity.test.ts` 「다른 탭에서 열려도 한 방문」.
    - ⚠️ **이 브라우저로 로그인한 적이 있으면 기록하지 않는다**(localStorage `artlink-member-device`) — 회원이 로그아웃한 채 둘러보는 걸 비회원으로 세지 않으려고.
      그래서 **운영자가 자기 브라우저로 확인하면 아무것도 안 쌓인다 — 시크릿 창으로 볼 것.** E2E 의 `openAs`(세션 주입)도 이 표시를 남긴다. 검색 로봇 UA 도 뺀다(HeadlessChrome 은 안 뺀다).
    - **부하·고장 대비**(2026-10-03 배포 전 점검, 하니스 `scratchpad/guest-activity/load.mjs`):
      - 요청은 전역 한도(300/15분)에서 빼 **별도 300/15분**(`index.ts isGuestBeacon`) — 비회원의 화면 요청 몫을 먹지 않는다. 탭 하나는 많아야 5초에 한 번이다.
      - ⚠️ 로그인 없이 쓰는 길이라 **요청 하나가 쌓는 줄 수를 묶는다** — 한 요청 화면 10개(`GUEST_MAX_BATCH`, 화면도 10개씩 나눠 보낸다 — 프론트 테스트가 두 값을 대조) ·
        본문 16KB · 방문당 화면 300. 키우지 말 것: 줄 수 × IP 당 한도가 곧 한 IP 가 DB 에 쌓을 수 있는 양이다.
      - ⚠️⚠️ **통계를 방문째로 한 번에 올리지 말 것.** 처음엔 기간 안 방문을 화면째로(`include views`) 한 번에 읽었는데 2만 방문(화면 12만 줄)에서 요청 하나가
        서버 메모리를 **약 450MB** 더 썼다(실측 228 → 673MB — 운영 서버는 512MB). 관리자가 통계 탭을 여는 순간 서버가 죽을 수 있었다.
        지금은 `GUEST_STATS_BATCH`(2,000) 개씩 커서로 나눠 읽는다(시작 시각↓·id↓) → 2만 방문 1.1초·+90MB, 10만 방문 6초·+138MB.
        세는 방문은 최근 **5만**까지(`GUEST_STATS_CAP` — 운영 CPU 0.5 라 시간 상한, 넘으면 화면이 "최근 5만 건만" 이라 밝힌다) · 같은 기간은 **1분 저장**(`GUEST_STATS_CACHE_MS`).
        이름 찾기에 쓸 주소는 `groupBy(path)` 로 DB 가 묶는다(화면 줄을 끌어오지 않는다).
      - **끄개 `GUEST_ACTIVITY=off`**(Render 환경 변수) — 받기만 하고 204, 아무것도 안 쓴다. 통계 화면은 그대로 열린다. 부하·저장 공간이 문제면 코드 배포 없이 끈다.
      - ⚠️⚠️ **화면 쪽은 무슨 일이 있어도 던지지 않는다**(`safely`) — App 맨 위 effect 라 던지면 ErrorBoundary 까지 올라가 **사이트 전체**가 죽는다.
        effect 둘·이벤트 셋(visibilitychange·pagehide·pageshow)·타이머·보내기를 전부 감쌌다(프론트 테스트가 소스로 지킨다). 저장소(sessionStorage)가 막혀도 메모리로 버틴다.
      - 실측(로컬 개발 서버): 비콘 600 방문(3,929 요청)을 50개씩 동시에 — 초당 607 · p50 77ms · p99 211ms · 실패 0. 방문 하나에 요청 약 1 + 본 화면 수.
        저장은 줄당 약 290B(색인 포함) → 90일 보관이면 하루 100 방문 ≈ 18MB · 1,000 방문 ≈ 180MB · 10,000 방문 ≈ 1.8GB(그쯤이면 끄개나 보관 기간을 볼 것).
    - 화면 `AdminStatsSection.tsx GuestSection`: KPI(방문 · 바로 나감 % · 한 방문에 머문 시간(중간값) · 가입(로그인)) · **처음 본 화면**(공모 제목·작가 이름까지 — 광고가 보낸 곳,
      바로 나감 %·가입) · 많이 본 화면(본 방문·평균 머문 시간) · 둘러보다 나간 곳(바로 나감·가입/로그인 제외) · 최근 방문 경로(8개 + 더 보기, 최대 40).
      '바로 나감' = 화면 하나·30초 미만·로그인/가입 없음(`BOUNCE_MS`). ⚠️ 화면 수는 **바로 이어진 같은 주소를 하나로 친 뒤에** 센다(`mergeRepeatedViews`, 시간은 더함) —
      새로고침이 '화면 둘'이 되어 바로 나감이 빠졌다(2026-10-04: 첫 방문 자동 새로고침, 위 Deployment 의 PWA 항목). 경로의 '×N' 은 이제 다른 주소의 같은 종류(작품 셋을 넘겨 봄)만. 화면 이름·상세 이름은 **서버가** 붙인다(`guestPageKind` + `resolveRefs` — `@주소`는 작가/갤러리를 가른다,
      익명 글은 제목만). ⚠️ **새 공개 화면을 만들면 `guestPageKind` 에 이름을 더할 것** — 빠지면 '기타'로 뭉친다.
      색은 일간 방문자 그래프의 '비회원' 주황 하나(같은 대상 = 같은 색). 경로 줄은 `break-keep [overflow-wrap:anywhere]` + 화살표·시간을 `\u00a0` 로 앞뒤 낱말에 붙인다
      (휴대폰에서 '모\n집공고'·'나\n감'으로 갈라졌다). 끝맺음은 '로그인 완료'·'가입 완료'(그냥 '로그인'이면 앞 화면 이름과 겹쳐 '로그인 3초 → 로그인').
    - ⚠️ 새 표의 id 가 문자열(시퀀스 없음)이면 `helpers.ts` 의 `ALL_TABLES`(시퀀스 리셋 목록)에 넣지 말 것 — `"GuestVisit_id_seq" does not exist` 로 cleanDb 가 터진다. 지우기는 트랜잭션의 `deleteMany`.
    - 개인정보처리방침 1항(수집 항목)·3항(90일 뒤 자동 삭제)에 적었다.
    - 확인: `scratchpad/guest-activity/browse.js`(실제 브라우저로 비회원 방문 다섯 — 바로 나감·로그인 앞에서 그만둠·작가·갤러리·커뮤니티, `ENGINE=webkit` 사파리 엔진, `--login` 은 **데모 DB 전용**) ·
      `shot.js`(통계 칸 PC·모바일) · `load.mjs`(부하·용량 — 데모 DB 전용, 만든 줄은 `clean`).
    - ⚠️⚠️ **실서버에 브라우저 점검을 돌릴 땐 `page.route` 로 기록을 막았다고 믿지 말 것** (2026-10-04) — 페이지를 떠날 때(pagehide·`page.close()`·다른 주소로 `goto`)
      나가는 sendBeacon 은 `page.route` 를 거치지 않는다. 그래서 배포 점검을 돌릴 때마다 '커뮤니티 2초 → 나감'·'모집공고 16초 → 나감' 같은 **가짜 방문 9개가
      실서버 통계에 남았다**(사용자가 '기현상'으로 발견). 페이지 안에서 `navigator.sendBeacon` 을 바꿔 끼워 기록 주소로는 보내지 않게 할 것 —
      `scratchpad/guest-activity/prod-smoke.mjs` 의 `BEACON_TRAP`(실서버에서 새 방문 0개 확인).
    - ⚠️ **Playwright 는 sendBeacon 을 `ping` 으로 보여 주고 본문을 주지 않는다**(postData null) — E2E 는 요청 **수**만 세고, 무엇이 남았는지는 통계 API 로 본다.
      통계는 1분 저장이라 테스트마다 **다른 기간(days)** 으로 물을 것.
    - 회귀: backend `guest-activity.test.ts`(16 — 한도·끄개·저장·새로고침 합치기·다른 탭 이어받기 포함) · frontend `guestActivity.test.ts`(26 — 가짜 시계로 기록기 상태 기계 · 나눠 보내기 · 던지지 않기 · 서버 규칙 대조 · 붙이는 곳 소스 가드) ·
      e2e `68-guest-activity.spec.ts`(5 — 둘러본 화면이 통계에 남고 떠나면 '나감' · 로그인한 사람은 0 · 로그인하면 닫힘 · 500/끊김/저장소 막힘에도 화면 멀쩡 · 빠른 이동에 요청 ≤4).

65. **ArtLook(액자 걸기) 화면 — 탭 안 화면 전체 · 고른 것만 받기 · 한 번만 그리기 · 저장 뒤** (2026-10-04, 사용자 결정 다섯. 조사 보고서
    https://claude.ai/artifact/N14Ln33D4mvv7zr1gaoK4H · 메모리 `artlook-ux-audit-2026-10.md`). 합성 엔진(규칙 36~44k)은 **한 픽셀도 바꾸지 않았다** — 바꾼 건 화면 틀·불러오는 순서·끝맺음이다
    (기준 렌더 10장 픽셀 대조 0, 워터마크 빨강만 #dc3545 → #c4302b). 고치기 전: 휴대폰 첫 화면 미리보기 0px · 설정 1,611px 를 141px 틈으로 · 탭을 열면 41.5MB·32번 다시 그림 ·
    저장해도 표시 없음 · [완료]는 탭 안에서 경고창 · 끌면 화면이 같이 밀림 · 실서버는 9/4 판 scene.js 가 1년 캐시로 굳어 있었다.
    - **파일**: `public/artlook/index.html`(스타일·마크업·**엔진**) + `ui.js`(**화면** — 탭·칩·끌기·저장, IIFE. 엔진 전역 `state`·`FRAMES`·`SCENES`·`compose` 를 쓰고
      `render`·`requestRender`·`onAssetArrived` 만 window 에 내보낸다) + `scene.js`(장면 엔진). ⚠️ 엔진의 최상위 `let`/`const` 는 window 속성이 아니다 — 테스트·하니스는 맨 이름으로 읽는다.
    - **자리**: 마이페이지 [ArtLook] 탭 그대로, 대신 **화면 전체**(`MyPage` 의 `focused` + `fill` — 프로필 카드·탭 줄 없음, 휴대폰은 좌우 여백도 없음).
      iframe 높이는 `hooks/useFillHeight.ts` 가 상자의 실제 위치로 잰다(상단바 아래 ~ 하단 탭바 위). 바깥 제목 줄(ArtLook + 한 문장)은 남긴다 — 화면 이름 규칙(e2e 30).
      전용 주소 분리는 고르지 않았다. [새 탭에서 열기] 링크는 없앴다.
    - **한 구조, 두 배치**: 미리보기 + 탭 + [이미지 저장]. 탭은 2026-11-17 부터 **[추천 · 작품 · 액자 · 배경 · 마무리]**(매트는 액자 탭, 조명·비율은 마무리 탭 — 규칙 85).
      칸 폭 860px 미만(휴대폰·태블릿·1024px 노트북의 탭 안)은 미리보기 위 · 탭 줄 ·
      **옆으로 미는 칩 줄**(고정 높이 `--pane-h` 176px · 마우스 화면은 칩 줄 아래 스크롤바 자리만큼 182px — 탭을 바꿔도 미리보기가 안 들썩인다. 액자 탭은 모양·재질·매트 세 줄) · 저장. 넓은 칸은 오른쪽 360px 패널(격자, 위아래 스크롤).
      1024px 미만 마이페이지는 **편집 전용 화면**(아트링크 틀 없음, 저장은 머리 [저장] 의 창 — 규칙 85).
      ⚠️⚠️ **좁은 칸 규칙을 먼저, `@media (min-width:860px)` 를 뒤에** — 예전엔 `max-width:860px` 쿼리가 같은 선택자의 기본 규칙보다 **앞**에 있어 한 번도 안 먹었다(소스 가드).
      ⚠️ 칩 칸이 고정 높이라 안에 넣는 줄이 늘면 **아래로 잘린다** — `scratchpad/artlook-ux/walk.js` 가 탭마다 잰다(이번에도 2~5px 잘린 걸 잡았다).
      ⚠️ 마우스로 쓰는 좁은 칸(1024px 노트북)은 휠이 위아래로만 굴러 칩 줄을 넘길 수 없었다 — 줄이 넘칠 때 세로 휠을 가로로 바꾼다(ui.js) + 얇은 스크롤바.
      배경의 [벽]/[공간] 토글은 **무리 이름**이 됐다(칩 줄 안의 세로 글자 / 넓은 칸은 제목) — 토글 한 줄이 휴대폰에서 미리보기 높이를 먹었다(44j 참고).
      출력 비율의 용도 설명(피드·스토리)은 **넣지 않는다**(사용자 결정).
    - **고른 것만 받는다**: 장면 사진은 `ArtLookScene.ensureScene`(고를 때) · 액자 사진 `ensurePhotoFrame` · 결 텍스처 `ensureMatTexture` · 옛 벽 `ensureWall`(WebGL2 없을 때만).
      칩은 **미리 구운 파일**(액자 모서리 `frames/corners/<id>.webp` · 추천 조합 `presets/<id>.webp` · `walls/thumbs/*.jpg` — 2026-11-17 전엔 액자 전체 `frames/chips`) — `node frontend/scripts/build-artlook-thumbs.mjs`(같은 엔진으로 결과물 크기에 그려 나눠 줄인다.
      칩 크기에 바로 그리면 매트 결이 반짝이 무늬가 된다). ⚠️ **액자·장면·추천 조합을 더하면 이걸 돌릴 것** — `artlookScreen.test.ts` 가 파일이 다 있는지 본다. `FRAMES[].id` 는 바꾸지 말 것(칩 파일·기억이 이걸로 찾는다).
      작품 목록 칸은 넘겨받은 `thumb`(t800, `portfolioArtLookWorks`) → 못 받으면 원본 한 번 더. 실측: ArtLook 자산 34.5MB → **1.37MB**.
      ⚠️ **`?preload=all`** 이면 예전처럼 전부 받는다 — 상태를 코드로 갈아 끼우는 화질 하니스(`scratchpad/vt/*.mjs` 18개)는 전부 이걸 붙였다. 새 하니스도 붙일 것.
    - **한 번만 그린다**: 자산이 오면 `assetArrived` → 화면이 **기다리던 중일 때만** `requestRender()`(한 프레임에 하나). 지금 고른 작품·액자·배경이 다 와야 `compose()` 를 부른다
      (액자 자산은 15초 넘게 안 오면 엔진 폴백으로 그린다, 배경은 끝까지 — 못 받으면 '이 배경을 불러오지 못했어요'). 첫 그림은 워터마크 글꼴을 `document.fonts.load` 로 콕 집어 기다린다(최대 1.5초).
      `window.__artlookRenders` = 그린 횟수(e2e·하니스가 본다). 실측: 열 때 32번 → **1번**.
      끄는 동안(끌기·두 손가락·휠·조명 막대)은 `state.draft` — 합성 배율 1로 빠르게, 손을 떼면 원래 배율로 한 번 더. ⚠️ 저장은 `flushRender()` 로 초안을 정리한 뒤.
    - **조작**: 미리보기 `touch-action:none` + 끌기 · **두 손가락으로 크기** · [−][+][원위치](40px, 액자가 박힌 장면이면 감춘다) · PC 휠 · 두 번 눌러 원위치. "마우스휠" 안내는 없앴다.
      패널·칩 줄은 `touch-action: pan-x/pan-y pinch-zoom` — 끄는 동안 바깥 페이지가 안 밀린다(실측 63~73px → 0).
    - **저장 뒤**: PC = 내려받기 → "저장했어요 · 파일 이름" · 휴대폰 = **공유 창**(누른 그 순간 — `toDataURL` 로 동기로 만든다. 사용자 동작이 식으면 막힌다) ·
      앱 안 브라우저(카카오톡·인스타그램)는 이미지를 띄워 **길게 눌러 저장**. 파일 이름 `작가_작품명_[공모명]_액자_배경[_판매작].png`(여러 장이 (1)(2) 로 겹쳤다).
      [완료]·`artlook:done`·경고창은 없앴다. 새 탭(갤러리 판매작 홍보)에만 [닫기].
    - **[ArtStory에 올리기]**(탭 안에서만 — 판매작 화면엔 없다. 2026-11-17 부터 저장하기 전에도 보인다, 규칙 85): iframe 이 JPEG Blob 을 `postMessage` → `ArtLookSection` 이 `/upload/image` 로 올리고
      `/story/new` 로 `state.composeImages` → 소식 올리기 화면(`StoryComposePage`, 규칙 81)이 처음 값을 정할 때 받아 사진을 실은 채로 열고 state 를 비운다(새로고침에 두 장이 되지 않는다 — 쓰던 것으로 한 장만 되살아난다). 2026-11-14 전엔 `/feed` 의 글쓰기 칸이었다.
    - **iframe ↔ 바깥** 말은 `lib/artlook.ts` `readArtLookMessage` 가 읽는다: `artlook:goto {to:'upload'}`(작품 0점 → 편집 화면) · `{to:'size', id}`(크기를 몰라 30호로 건 작품 →
      **그 작품**의 정보 창 — `editHref('works', {info, work})`, 제목만 있고 크기가 없는 작품은 '정보 없는 작품'이 아니라 work 가 없으면 엉뚱한 창이 열린다) · `artlook:story {blob, name}`.
      ⚠️ 받는 쪽은 **`e.source === 그 iframe 의 창 && e.origin === location.origin`** 을 본다 — 다른 창이 보낸 말로 페이지를 옮기거나 올리면 안 된다.
    - 마지막 선택(액자·매트·색·배경·비율·조명)은 `localStorage artlook:prefs`(이 브라우저만). 작품은 기억하지 않는다. 로그아웃하면 넘겨 둔 작품 목록(`artlook:works`)을 지운다
      (같은 컴퓨터의 다음 사람에게 앞사람 작품이 떴다). 크기 안내는 '높이 90cm(30호 정도)로 걸었어요' + [크기 입력하기](예전 '포트폴리오에 가로×세로' 는 틀린 안내였다).
    - **캐시**(서버 `lib/staticCache.ts`): 해시 번들(`assets/`)만 1년 immutable · 앱 셸 no-store · **그 밖의 고정 이름 파일은 no-cache**(ETag 304).
      ⚠️⚠️ 고정 이름 파일을 immutable 로 되돌리지 말 것 — Cloudflare 가 9/4 판 scene.js 를 30일째 내보냈다. 이미 1년짜리로 받아 간 사본은 서버 헤더를 바꿔도 다시 묻지 않으므로
      index.html 이 `scene.js?v=__ARTLOOK_BUILD__`·`ui.js?v=…`·`frames.json?v=`·`scenes.json?v=` 로 부르고, 빌드가 끝나면 `vite.config.ts` 의 `artlook-build-id` 가 빌드 ID 로 바꾼다.
      서비스워커 미리받기에서 `artlook/**` 를 뺐다(8.2MB → 2.7MB — 모든 방문자가 액자 PNG 5.5MB 를 받았다) · NavigationRoute denylist 에 `/artlook/`(iframe 도 페이지 이동이다).
    - 하지 않은 것: 새 진입로(작품에서 바로·올린 직후·작가의 판매작 — 사용자 결정 '지금 유지') · 인스타 태그 안내 · 비율 용도 설명 · 엔진 변경 · React 로 옮기기 · 사용 기록.
    - 회귀: 프론트 `artlookScreen.test.ts`(19 — 고른 것만·한 번만·칩 파일·미디어 쿼리 순서·경고창 없음·캐시 주소·서비스워커) · `artlook.test.ts`(24 — 넘기는 모양·메시지·글쓰기 사진·로그아웃) ·
      `artlookScene.test.ts`(화면 가드를 ui.js 로) · `homepageEdit.test.ts`(work) · 백엔드 `static-cache.test.ts`(8) ·
      e2e `69-artlook-ux.spec.ts`(9 — 첫 화면 PC·휴대폰 · 받는 것·그리는 횟수 · 끌기·두 손가락 · 저장→ArtStory · 크기 입력하기 · 작품 0점 · 기억 · 판매작) · `41` 은 탭을 열고 고르게 고쳤다 ·
      하니스 `scratchpad/artlook-ux/walk.js`(크롬 138 + 사파리 120 확인, README).

66. **이메일 가입 · 메일 발송 · 로그인/회원가입 · 가입 약관 · 공모 첨부파일** (2026-10-08, 사용자 결정 — 카카오 가입은 그대로 + 이메일 가입 추가(아티스트·갤러리·일반 모두) · 첨부는 누구나 · 비밀번호 찾기 · 로그인은 역할을 묻지 않고 [회원가입]이 따로 · 약관은 끝까지 읽어야 체크. 상세 architecture.md)
    - **메일은 `backend/src/lib/mailer.ts` 하나로만 보낸다**(nodemailer → Gmail SMTP 465, 계정 artlink.aws@gmail.com, 보이는 주소 artlink@artlink.cc). 환경 변수 `SMTP_HOST·SMTP_PORT·SMTP_USER·SMTP_PASS·MAIL_FROM·MAIL_REPLY_TO`.
      ⚠️⚠️ **앱 비밀번호를 저장소·문서·메모리에 적지 말 것** — 로컬은 `backend/.env`(git 제외), 운영은 Render 환경 변수. 운영에서 설정이 없으면 인증번호 받기가 503 이다(조용히 '보냈어요' 라고 하지 않는다).
      테스트(`NODE_ENV=test`)는 절대 안 보내고(`setup.ts` 가 SMTP 값을 비운다) 로컬은 **테스트용 주소**(`isDevFakeAddress` — @…test·@example.com·시드의 @artlink.com·@test.com 등 남의 도메인)를 보내지 않고 보관함에만 둔다.
      보관함은 `GET /api/auth/dev-mails`(개발자 로그인과 같은 이중 차단). ⚠️ 새 E2E·시드에 실제 도메인 주소를 쓰지 말 것 — 로컬 백엔드가 진짜로 보낸다.
      지금 보내는 메일은 **인증번호뿐**이라 수신 동의가 없다 — 소식·광고 메일을 보내게 되면 그때 동의를 따로 받을 것.
    - **인증번호는 `lib/emailCode.ts`**: 6자리·10분·5번 틀리면 끝·다시 받기 1분·주소당 1시간 5번·가장 최근 번호만·번호는 해시로만.
      ⚠️ **하루 전체 300통(`DAILY_SEND_MAX`) + IP 당 1시간 10번**(index.ts) — Gmail 개인 계정은 하루 약 500통이고 **갤러리 홍보 메일 발송기와 같은 계정**이다.
      로그인·가입 한도의 'IP'는 `clientKey`(index.ts) — **`CF-Connecting-IP` 먼저**. 실서버는 Cloudflare(우리 도메인) → Render(이것도 Cloudflare 엣지)를 거쳐
      `req.ip` 가 엣지 주소일 수 있다 — 그러면 같은 엣지의 여러 사람이 한 칸을 나눠 써 남 때문에 인증번호를 못 받는다. Cloudflare 는 이 헤더를 덮어쓰므로 위조할 수 없다.
      ⚠️ 그 판단이 틀려도 버티게 **로그인은 이메일별로도 센다**(`lib/loginThrottle.ts`, 접속 주소는 `lib/clientIp.ts`) — ①이메일+주소 15분 10번 ②이메일 전체 **하루** 50번(15분 창이면 하루 4,800번이라 흔한 비밀번호가 뚫린다).
      이메일 하나로만(10번) 세면 **남이 일부러 틀려 주인을 막는다**(잠금 악용) — 주인의 주소는 ①에 안 걸린다. 없는 계정도 똑같이 센다.
      ⚠️ ②는 남이 채울 수 있다(한 주소로도 15분 10번씩 한 시간 남짓) — 무차별 대입 방어와 맞바꾼 것이라, ②로 막히면 '15분 뒤' 가 아니라 **비밀번호 찾기**를 안내한다
      (`loginBlock` 이 'ip'/'account' 를 가른다 · 재설정하면 그 이메일 기록이 다 풀리고 그 자리에서 로그인된다). 더 막으려면 기기 표시(OWASP device cookie)가 정석 — 아직 없다.
      로그인에 성공하면 **그 주소**와 ②만 지운다 — 남이 넣어 보던 주소의 한도는 남는다(예전엔 그 이메일의 기록을 다 훑어 지웠다).
      ⚠️⚠️ **비밀번호를 확인하기 전에 센다**(`reserveLoginAttempt` — 판정과 세기 사이에 await 없이). 틀린 뒤에 세면 bcrypt 를 기다리는 동안
      같이 들어온 요청이 같은 빈자리로 다 통과한다(동시 25개 → 25개 다 확인받았다). 맞히면 지운다.
      서버 메모리라 인스턴스를 여럿으로 늘리면 DB 로 옮길 것. 기록은 5만 건을 **절대 넘지 않는다** — 차면 한 번에 4만5천까지 비운다
      (기한 지난 것 → **실패가 적게 쌓인 것부터**, 같으면 ① 먼저·오래된 것부터). ⚠️ '오래된 것부터' 로만 지우지 말 것 — 서로 다른 이메일로 쏟아부어
      공격받는 계정의 ② 기록을 밀어내면 하루 50번이 다시 생긴다. ⚠️ 한 건씩 비우지 말 것 — 찬 뒤로 실패마다 5만 건을 훑는다
      (2026-10-08 자동 보안 검토 지적 반영, 회귀는 `email-auth.test.ts` — 쏟아붓기·동시 요청을 옛 코드에 돌리면 실패한다).
      아무 주소로 번호를 계속 요청하면 한도가 바닥나 발신 계정이 막힐 수 있어서 넘으면 503 으로 끊는다. 맞히면 **인증 토큰**(JWT `kind:'email-verified'`, 30분)을 주고
      가입·재설정이 그 토큰으로 줄을 **한 번만** 쓴다. ⚠️ '인증된 줄이 있나' 로만 판정하지 말 것(맞힌 사람보다 먼저 남이 그 주소로 가입할 수 있다).
    - **이메일 가입은 모든 역할**(`POST /auth/email-signup {verificationToken, role, …}` — 아티스트·갤러리·일반, 관리자는 400. 화면 `/signup/email`, `User.emailVerifiedAt`).
      처음엔 갤러리만이었다가 로컬 확인 중 사용자가 넓혔다("일반이랑 아티스트도"). 가입 화면에도 역할 칸이 있어 [회원가입]에서 고른 역할(`?role=`)을 거기서 바꿀 수 있다.
      갈 곳: 로그인 전에 온 곳 > 갤러리는 `/galleries/new` > 그 밖에는 로그인과 같은 규칙(작품 0점 작가 → 홈페이지 편집).
    - **로그인 화면은 역할을 묻지 않는다 — [회원가입]이 따로다**(2026-10-08 사용자 결정 "어짜피 공통이니 회원가입 버튼만 따로", `lib/signupRole.ts`).
      로그인(`/login`) = [카카오로 로그인] · 이메일 로그인(이 브라우저에서 쓴 주소를 채워 둔다) · [비밀번호 찾기] · 아래 [회원가입]. 로그인하면 **가입했던 계정 그대로**.
      카카오로 로그인했는데 아직 가입 안 한 카카오 계정이면 지금처럼 '회원 정보 입력'이 열린다(역할 기본값 아티스트, 바꿀 수 있다).
      회원가입(`/signup`) = [아티스트 · 갤러리 · 일반](`components/shared/RoleChoice.tsx`) → [카카오로 가입하기] / [이메일로 가입하기](`/signup/email?role=`).
      카카오로 가입하면 고른 역할을 적어 두고(30분, localStorage — 콜백이 다른 탭일 수 있다) '회원 정보 입력'이 미리 골라 둔다(두 번 고르지 않게).
      공모 지원/초대 코드로 온 길(`post_login_redirect`)이면 회원가입에 **아티스트**를 골라 둔다(광고 → 공모 → 지원 흐름에 한 번 더 누르지 않게).
      ⚠️ 잠깐 '로그인 화면에서 역할 먼저'였다가 되돌렸다 — 어느 역할이든 카카오·이메일 둘 다라 로그인에서 고를 이유가 없다. 로그인 화면에 역할 칸을 되살리지 말 것.
    - **가입 약관은 끝까지 읽어야 체크된다**(2026-10-08 사용자 결정, `components/shared/SignupConsent.tsx` — 카카오 가입·이메일 가입 공용). 전문을 칸 안에 띄우고 그 칸을 맨 아래까지 내려야
      그 항목(과 전체 동의)이 체크된다. 읽기 전에 누르면 체크하지 않고 "끝까지 읽어야 체크할 수 있어요" + 그 칸으로 데려간다(체크박스는 `aria-disabled` — 진짜 disabled 면 누를 때 이유를 못 보여 준다).
      전문은 `/terms`·`/privacy` 화면과 **같은 컴포넌트**(`TermsBody`·`PrivacyBody`, `compact`) — 문구를 한 곳에서 고친다.
      ⚠️ 체크 줄 아래 회색 요약(자동 처리 사항 · 수집 항목)을 되살리지 말 것(사용자가 지웠다). E2E 는 칸을 `scrollTo` 로 내린 뒤 체크한다(`readAndAgreeAll`).
      관리자 [승인 관리]의 갤러리 카드가 **가입 계정 · 이메일 · '이메일 인증됨'/'카카오 가입 · 이메일 미확인'** 을 보여 준다 — 그 메일이 갤러리 메일인지 관리자가 승인 때 본다.
      비밀번호 찾기 `POST /auth/password/reset`(같은 인증번호, 바로 로그인). 이메일로 로그인하는 계정은 프로필에서 이메일을 못 바꾼다(400 — 확인 없이 아이디가 바뀐다).
      비밀번호 규칙은 서버 `passwordProblem` ↔ 프론트 `lib/emailAuth.ts` 같은 규칙(8~72바이트 · 영문+숫자, `emailAuth.test.ts` 가 대조).
    - ⚠️⚠️ **같은 비밀 키로 서명한 토큰은 종류를 확인하고 받을 것**(2026-10-08 발견·수정). 카카오 가입 완료(`/complete-registration`)가 임시 토큰의 provider 를 안 보고
      `findFirst({ provider: payload.provider, … })` 를 했다 — 로그인 토큰을 넣으면 provider 가 undefined 라 Prisma 가 조건을 빼고 **아무 회원**을 찾아 그 회원으로 로그인시켰다.
      지금은 `provider==='KAKAO' && providerId` 확인. 새 토큰 종류를 만들면 `kind` 를 넣고 읽는 쪽이 확인한다. 회귀: `gallery-email-auth.test.ts`「카카오 가입 토큰 자리에 다른 토큰」.
    - **첨부파일**: `Exhibition.attachments` JSON `[{url,name,size}]` — 규칙 `lib/exhibitionAttachments.ts`(우리 저장소 주소만 · 10개 · 읽을 땐 이상한 줄 건너뜀). 업로드는 전용 `POST /api/upload/attachment`
      (갤러리·관리자 · 문서·압축·JPG/PNG · 20MB · **받은 그대로** 저장 · R2 에 원래 이름을 Content-Disposition 으로). 고치기 `PATCH /exhibitions/:id/attachments`(공모 소개와 같은 권한, 승인 없이).
      ⚠️ 뺀 첨부·지운 공고의 파일을 저장소에서 지우지 말 것 — 다른 공고가 같은 주소를 넣을 수 있다. ⚠️ 형식·개수 상수는 서버와 프론트 `lib/attachments.ts` 가 같아야 한다(`attachments.test.ts` 대조).
      ⚠️ 썸네일 백필 `SOURCES` 에 넣지 말 것(규칙 21b). 공고 상세 [첨부파일]의 버튼 이름에 '수정' 을 쓰지 말 것(바로 위 공모 소개 [수정]과 겹친다 — '편집'·'추가').
    - 회귀: backend `email-auth.test.ts`(38) · `exhibition-attachments.test.ts`(14) · frontend `emailAuth.test.ts` · `signupRole.test.ts` · `attachments.test.ts` · e2e `70-email-signup-and-attachments.spec.ts`(10).

67. **지역 15곳 · 올린 공모의 지역 바꾸기 · 추가 질문 창의 목록 캐시** (2026-10-08, 사용자 요청 · 2026-10-14 충북·충남·제주)
    - **지역 목록은 서버 `backend/src/lib/regions.ts`(REGIONS·REGION_LABELS·`isRegion`·`regionLabel`) ↔ 화면 `lib/utils.ts` 의 `regionLabels`·`REGION_CODES`** —
      같은 값·같은 순서여야 한다(`frontend/src/__tests__/regions.test.ts` 가 서버 소스와 대조). 경북·경남·전북·전남(10-08), 충북·충남·제주(10-14)를 더해 15곳. 갤러리·공모·전시가 같은 목록을 쓴다.
      ⚠️ 화면마다 지역 배열을 따로 적지 말 것 — 예전엔 다섯 화면에 같은 배열이 복사돼 있었다(같은 테스트가 소스를 훑어 막는다).
      ⚠️ 코드는 지우지 말 것(그 값으로 저장된 갤러리·공모·전시가 남는다) — 이름만 바꿀 수 있다.
      검색엔진 설명(`seoMeta.ts`)도 `regionLabel` 을 쓴다 — 따로 적어 둔 표에 인천·대구·울산이 빠져 공유 미리보기에 'INCHEON' 이 그대로 찍혔다.
    - **올린 공모의 지역 바꾸기** `PATCH /exhibitions/:id/region` — 권한은 모집 인원과 같다(갤러리 주최 = 그 갤러리·관리자, 아트링크 주최 = **관리자만**, 위임 갤러리 403).
      목록 필터에만 쓰이는 값이라 승인 없이, 심사 중·전시 종료 뒤에도 바꾼다. 화면은 공고 상세 [지역] 줄의 [변경](`RegionRow`, 판정 `lib/exhibitionHost.ts canChangeRegion`).
    - ⚠️⚠️ **추가 질문 수정 창(`CustomQuestionsEditModal`)은 저장한 값을 여는 목록의 캐시에 곧바로 써 넣는다**(`hosted-exhibitions`·`my-exhibitions`, `setQueriesData`).
      예전엔 관리자 [주최 공모] 목록을 무효화하지 않아, 고치거나 지우고 저장해도 다시 열면 **옛 질문이 그대로 떠 저장이 안 된 것처럼 보였다**(서버엔 저장돼 있었다 · 갤러리 [내 공모]는 멀쩡했다).
      무효화만 하면 다시 받는 사이에 열어도 옛 질문이 뜬다. 이 창을 여는 목록을 새로 만들면 그 키도 넣을 것.
    - 회귀: backend `exhibition-region.test.ts`(8) · frontend `regions.test.ts`(5) · e2e `71-regions-and-questions.spec.ts`(4 — A 는 고치기 전 코드에서 실패하는 것을 확인했다).

68. **모집 인원 '0명'·'00명'** (2026-10-14, 사용자 요청 · 결정: 0명 = 9명까지, 00명 = 99명까지 수락)
    국내 공고 관례 — 정확한 수를 밝히지 않고 한 자릿수('0명')·두 자릿수('00명')만 알린다. `Exhibition.capacityMask`(NULL = 숫자 · 'ONE' · 'TWO',
    마이그레이션 `20261014120000_exhibition_capacity_mask`). 규칙은 서버 `backend/src/lib/capacity.ts` ↔ 화면 `lib/utils.ts CAPACITY_MASKS` 거울(`capacityMask.test.ts` 가 대조).
    - ⚠️⚠️ **수락 한도는 여전히 `capacity` 하나다** — 0명이면 9, 00명이면 99 를 **함께 저장**한다(`resolveCapacity`, 표시가 이기고 보낸 숫자는 무시).
      그래서 정원을 세는 곳(수락·코드 참여, 규칙 57)은 그대로다. 두 칸을 따로 받지 말 것 — 0명인데 capacity 가 5 면 공고와 한도가 다른 말을 한다.
      수정 요청(`edit-request`)도 같은 함수로 한 쌍을 맞춘다.
    - ⚠️ **공고에 인원을 적을 땐 `capacityText(ex)`** — `${ex.capacity}명` 이면 0명 공고에 '9명' 이 뜬다(목록·상세·갤러리 페이지·주최 공모·초대 코드 화면).
      운영자 화면의 '수락 3/5' 는 `capacityLimit`('최대 9'), 정원 안내는 `capacityWithLimit`('0명 — 최대 9명' — 서버 `seatsFullMessage` 와 같은 모양).
      `capacityMask.test.ts` 가 소스에서 `{ex.capacity}명` 을 막는다.
    - 고르는 칸은 `components/shared/CapacityPicker.tsx`([숫자로 · 0명 · 00명]) 하나를 갤러리 등록·아트링크 주최 등록·[모집 인원 변경]이 같이 쓴다. 보낼 땐 `capacityPayload`.
      이미 수락한 수보다 작은 한도(10명 수락 뒤 0명)는 고를 수 없다(서버도 400).
    - 회귀: backend `exhibition-capacity-mask.test.ts`(7) · frontend `capacityMask.test.ts`(5).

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

70. **홈페이지 [포트폴리오] 탭 PDF 화질 — 크게 놓고, 1:1 로 찍고, 확대하면 다시 그린다** (2026-10-15, "홈페이지에서 포트폴리오를 보면 화질이 깨진다 · 글자가 뭉개지고 흐리다", `components/shared/PdfViewer.tsx`)
    ⚠️⚠️ **같은 날 로컬 확인에서 "아직도 흐리다" 로 다시 왔다 — 배율만 올린 첫 수정은 PC(기기 배율 1)에서 아무것도 바꾸지 못했다.** 진짜 원인 둘을 실측으로 찾았다:
    - **ⓐ 쪽을 작게 놓았다.** 높이에 맞춰 PC 의 A4 세로가 640px → 10pt 본문이 7px. 그리기는 정확했다(같은 크기로 PyMuPDF 가 그린 것과 같다). → **폭에 맞춘다**(`pdfPageWidth`, A4 세로 ≈1000px · 10pt ≈ 17px).
    - **ⓑ 캔버스가 상자보다 1px 작았다**(상자 높이는 반올림 1414, 캔버스는 내림 1413) → 브라우저가 **쪽 전체를 보간**해 모든 배율에서 흐렸다(2배 화면 평균 차이 9.1/255).
      1.25·1.5·1.75 배(윈도 노트북)는 폭도 정수로 안 떨어졌고(999 × 1.25 = 1248.75), 가운데 정렬 때문에 **반 픽셀 위치**에 놓였다.
      → `pdfPageBox` 가 상자 폭·높이를 배율 분모의 배수로(1.25 = 5/4 → 4의 배수, `ratioFraction` 분모 10 이하), `pdfCanvasSize` 가 캔버스 = 상자 × 배율(반올림만),
      뷰어가 캔버스 칸을 **기기 픽셀 경계로 1px 미만 옮긴다**(크롬은 소수 CSS 위치를 CSS px 로 반올림한 뒤 배율을 곱한다 — 그 소수만 옮기므로 1·2·3배는 아무것도 안 한다).
      실측: 크롬 8배율(1 · 1.1 · 1.25 · 1.5 · 1.75 · 2 · 2.625 · 3) × 3쪽 × 스크롤 위치, 사파리 엔진 4배율 — **화면 픽셀 = 캔버스 픽셀(차이 0)**. 하니스는 아래 회귀의 e2e `72` C.
    - ⚠️ 캔버스 크기를 `Math.floor(viewport.width/height)` 로 되돌리지 말 것(소스 가드가 막는다). 상자 크기를 따로 계산하지 말 것 — 둘은 늘 같은 함수에서 나와야 한다.
    처음 수정(아래)도 그대로 유효하다:
    원인 셋이 겹쳤다(실서버 홈페이지 PDF 15개 분석 · 같은 뷰어로 PC·휴대폰 재현): ① 기기 배율을 **2로 묶어** 3배 화면(아이폰·갤럭시)에서 1.5배 늘려 보였다
    ② 손가락 확대(휴대폰)·Ctrl 확대(PC, 쪽 폭이 640 하한에 걸리면)에서 **다시 그리지 않고** 그린 그림을 늘렸다 — 휴대폰에서 A4 한 쪽은 폭 340px 이라 글자가 6px 남짓이고 읽으려면 확대한다
    ③ 파일 자체 — 우리 [PDF 내려받기] 는 쪽마다 JPEG 한 장(글자도 그림, ≈240dpi), PPT 에서 그림을 줄여 저장한 파일(15개 중 2개 72dpi).
    - `pdfRenderScale`: 기기 배율 **최대 3** × 확대 배율 · 한 장 상한 평소 8M px / 확대 중 12M px(iOS 한 장 16.7M 아래). 메모리는 배율을 묶어서가 아니라 픽셀 상한과 '멀어진 쪽은 비운다'로 지킨다.
    - 확대: `visualViewport` 의 resize·scroll 이 **멈춘 뒤(0.25초)** 배율을 계단(`pdfZoomStep` 1·1.5·2·3·4)으로 올리고, 지금 보이는 쪽(`pagesInView`, 최대 둘)만 다시 그린다. 줄이면 평소로(메모리 반납).
      기기 배율이 바뀌면(`resolution` 미디어 쿼리) 다시 그린다. 쪽 폭은 `innerHeight` 가 아니라 **레이아웃 뷰포트**(`documentElement.clientHeight`)로 잰다 — 확대하면 innerHeight 가 줄어 쪽이 들썩였다.
    - 다시 그릴 땐 **새 캔버스에 다 그린 뒤 바꿔 끼운다**(`slot` 은 React 가 자식을 그리지 않는 빈 칸) — 한 캔버스에 다시 그리면 그리는 동안(큰 쪽은 몇 초) 빈 판이 보인다.
      멀어진 쪽은 IntersectionObserver 콜백에서 캔버스를 떼어 낸다. ⚠️ effect 본문에서 setState 하지 말 것(`react-hooks/set-state-in-effect`).
    - [PDF 내려받기] 의 '홈페이지에도 올리기' 는 10MB 에 맞추느라 **줄였으면 줄이기 전 판**을 올린다(`exportPortfolioPdf({ forHomepage })` → `homepageBlob`, 20MB 한도 안일 때).
    - ⚠️ 테스트에서 손가락 확대는 CDP `Emulation.setPageScaleFactor` 로 만든다 — `Input.synthesizePinchGesture` 는 헤드리스에서 확대가 일어나지 않는다.
    - 그래도 PDF 자체의 해상도보다 선명해지지는 않는다(그림으로 된 PDF 는 그 그림의 픽셀이 끝이다).
    - 회귀: frontend `homepageTabs.test.ts`(배율·계단·보이는 쪽·**상자 × 배율이 정수 — 8배율 × 8폭 × 4판형**·소스) ·
      e2e `72` C(**PC 1.25배: 쪽 폭 >900 · 캔버스 = 상자 × 배율 · 화면 픽셀 = 캔버스 픽셀** · 아이폰 13 배율 3 → 캔버스 0.67 → 1.0 · 2배 확대 → 보이는 쪽만 2배 · 줄이면 돌아온다).
      우리 [PDF 내려받기] 파일(쪽마다 240dpi JPEG)도 이 뷰어에서 고품질 축소(Lanczos)와 같다(평균 차이 0.44).

71. **작품 가격** (2026-10-15, 작가 요청 · 사용자 결정: **숫자(원)** · **홈페이지와 PDF 를 따로 켠다** · 둘 다 기본 꺼짐)
    - ⚠️⚠️ **가격은 별도 표 `ArtworkPrice`(imageId PK, amount Int 원) — `PortfolioImage` 컬럼으로 옮기지 말 것.** 공개 홈페이지(`GET /portfolio/:id`)와 갤러리의 지원자 목록
      (`GET /exhibitions/:id/applications`)이 작품 행을 **통째로** 내려준다. 컬럼이면 작가가 꺼 둔 가격이 응답에 실린다(초대 코드 `ExhibitionJoinCode` 와 같은 이유).
      마이그레이션 `20261015120000_artwork_price`(+ `Portfolio.showPrice Boolean @default(false)`).
    - 규칙은 서버 `lib/artworkPrice.ts` 한 곳(`parsePrice` 1 ~ `PRICE_MAX`(20억, int 상한 아래) · 쉼표·원은 떼고 받는다 · `priceVisible` · `attachPublicPrices` · `withPrice`) ↔
      화면 `lib/artwork.ts`(`PRICE_MAX`·`parsePriceInput`·`formatPrice`('1,200,000원' / 해외식 'KRW 1,200,000')·`priceLabel`). 상한은 프론트 테스트가 서버 소스와 대조한다.
    - **본인 응답에는 늘 싣고**(`GET /portfolio`·`PUT /portfolio`·`PATCH /images/:id`·토글 — PDF 를 본인 화면이 만든다), **공개 홈페이지에는** `showPrice` 가 켜졌을 때
      **판매완료·비매가 아닌 작품만**(`attachPublicPrices` — 꺼져 있으면 가격 표를 읽지도 않는다). 팔린 그림의 값은 '얼마에 팔렸다' 로 읽힌다.
      ⚠️ 새 공개 경로가 작품 행을 내려주면 가격 관계를 include 하지 말고 이 함수를 거칠 것.
    - 저장: 작품 정보 창 '선택' 의 [가격](치는 대로 쉼표 · 20억 초과면 저장 단추가 막힌다 · 칸 아래가 지금 어디에 보이는지 말한다) → `PATCH /portfolio/images/:id { price }`(null 이면 지운다).
      홈페이지 노출은 편집 화면 [꾸미기] 의 '홈페이지에 작품 가격 보이기'(`showPrice`, 아래 [저장] 에 함께 — `PUT /portfolio` 는 **보냈을 때만** 바꾼다). 미리보기는 저장 전 값을 따른다(`previewImages`).
      PDF 는 포트폴리오 만들기 [작품] 탭 '작품 가격 싣기'(`PdfDesign.showPrice`, `TAB_KEYS.works`) — 가격 적은 작품이 없으면 비활성 + 적으러 가는 길.
    - PDF 캡션: 가격은 늘 **마지막 줄**(`captionParts` 의 meta 끝 · 4점씩은 ' · ' 로 한 줄 · '제목만' 이어도 가격은 싣는다 · 뮤지엄 라벨 `labelLines` · 꽉 채우기 한 줄 끝).
      `captionParts().oneLine` 을 렌더(line-clamp)와 높이 추정(`estCaptionH`)이 같이 본다. 단체전 도록은 가격을 넘기지 않는다.
    - 홈페이지 캡션의 가격 줄은 크기 줄에서 **살짝 뗀다**(대표작 `mt-2.5` · 격자 `mt-1.5`, 2026-10-15 사용자 지적 "크기 바로 밑에 또 숫자라 중복 같고 구분이 안 된다").
    - 판매 상태 점(같은 날 사용자 결정): **판매중 = 초록 점**(`AVAILABLE_DOT` #34c759, 흔한 '구매 가능' 관례) · 판매완료 = 강조색 점·글자 · 비매 = 회색. `statusBadge` 의 tone `available`.
      ⚠️ 글자까지 초록으로 칠하지 말 것 — 대부분이 판매중이라 시끄럽고, 밝은 초록 글자는 흰 바탕에서 안 읽힌다(점만). PDF 캡션은 그대로(판매중은 적지 않는 관례, `statusLabel`).
    - 회귀: backend `artwork-price.test.ts`(8) · frontend `artworkPrice.test.ts`(10 — 일곱 배치 전부에서 켜면 실리고 끄면 없다) · e2e `72` A(4).

72. **작품 순서 — 끌어서 옮기기** (2026-10-15, 작가 요청 · 사용자 결정: **PC 마우스는 늘 · 휴대폰 손가락은 [순서 바꾸기] 를 눌렀을 때만**)
    `@dnd-kit/core`·`sortable`(MIT, 마이페이지 청크에만 실린다) — `components/shared/SortableTiles.tsx`(`SortableArea`) + `sortableHooks.ts`(`useSortableTile`·`useJustDropped`·`useFinePointer`).
    홈페이지 편집 [작품] 격자와 PDF [작품 고르기] 의 '실릴 순서' 줄(그 줄은 순서 전용이라 손가락도 늘)이 같이 쓴다. ◀ ▶ 는 그대로 둔다(키보드·한 칸 옮기기).
    - 마우스는 6px 움직여야 끌기 시작 — 그냥 누르면 예전처럼 작품 정보 창. 손가락은 0.25초 길게 눌러야 시작(평소에 켜 두면 격자를 훑다 순서가 바뀐다).
    - ⚠️ 브라우저 기본 끌기(HTML5 drag)를 쓰지 말 것 — 휴대폰에서 안 되고, 작품 사진을 끌면 사진 올리기 구역이 반응한다. 칸의 `<img>` 는 `draggable={false}`.
    - ⚠️ 놓은 직후의 클릭은 버린다(`useJustDropped`) — 마우스를 뗀 자리가 같은 칸이면 작품 정보 창이 열렸다.
    - ⚠️⚠️ **놓은 순서는 놓는 그 렌더에서 그릴 것**(`WorksSection` 의 `dropped`, 2026-10-15 "놓는 순간 다른 그림들이 흔들린다"). 순서가 캐시(['portfolio'])에서 오면
      mutate → onMutate(await) → 알림(setTimeout) 을 거쳐 몇 프레임 늦고, 그 사이 끌기 라이브러리가 칸을 원래 자리로 되돌렸다가 새 순서가 오면 다시 미끄러뜨려 출렁인다
      (실측: 칸이 48 → -357 → … → 48). 작품 목록이 바뀌면(캐시가 따라왔거나 실패해 되돌렸으면) 버린다. [작품 고르기] 줄은 원래 지역 state 라 괜찮았다.
    - 놓으면 `moveIdTo`(맞바꾸기가 아니라 **끼워 넣기**)로 만든 전체 순서를 `PUT /portfolio/images/order` 한 번(낙관적 갱신 · 실패하면 되돌린다).
    - 순서 바꾸는 중에는 길게 눌러도 사진 저장 메뉴(iOS)·글자 선택이 뜨지 않는다(`-webkit-touch-callout:none` · `select-none` · contextmenu 막기).
    - ⚠️ 테스트에서 손가락 끌기는 CDP `Input.dispatchTouchEvent`(touchStart → 0.45초 → touchMove ×12 → touchEnd) — **두 칸이 화면 안에** 있어야 한다(화면 밖 좌표는 칸이 아니라 바깥을 누른다).
    - 회귀: frontend `portfolioVersions.test.ts`(moveIdTo) · e2e `72` B(PC 끌기 → 끼워 넣기·**놓는 순간 칸마다 프레임별 위치가 둘을 넘지 않는다**(고치기 전 코드에서 실패 확인)·새로고침 뒤 유지·그냥 누르면 정보 창 ·
      휴대폰 평소엔 안 바뀌고 [순서 바꾸기] 에서 바뀐다 · [작품 고르기] 줄).

73. **소개 팝업 'Welcome to ArtLink' — [작가 · 갤러리] 를 눌러 바꿔 본다** (2026-10-18, 사용자 요청 — 광고로 들어온 비회원이 공모 한 화면만 보고 나가서. `lib/guestIntro.ts` · `components/shared/GuestIntro.tsx`)
    - 내용(문구는 전부 사용자 지정): 제목 **Welcome to ArtLink**(느낌표 없음, ArtLink 는 로고 모양) · [작가 | 갤러리] 바꾸기 ·
      작가 = "작가 회원은 아트링크의 모든 서비스를 **무료**로 이용해요." + 네 칸(2×2) [ArtLook · 포트폴리오 자동제작 · 작가 홈페이지 · 공모 간편지원] /
      갤러리 = "갤러리 회원은 2027년 6월까지 아트링크의 모든 서비스를 **무료**로 이용할 수 있어요." + 네 칸 [ArtLook · 공모 운영 자동화('…정산까지, 클릭 한번으로.') ·
      갤러리 홈페이지('갤러리 홈페이지를 꾸미고 소개해주세요.') · 전시 홍보('진행중인 전시를 홍보해보세요.' — 그림은 포스터만)].
      ⚠️ 갤러리 무료 기간(2027년 6월)이 바뀌면 이 문구도 고칠 것.
    - **처음 펼칠 쪽**: 갤러리 회원은 갤러리, 그 밖(비회원 포함)은 작가(`introDefaultSide`).
    - **로그인하지 않은 사람**: **방문(탭)마다 한 번**(사용자 결정 — 처음엔 '브라우저에서 평생 한 번'이었다) — 답하면(가입·로그인·둘러보기·닫기·ESC·바깥) 그 탭의 sessionStorage `artlink-intro-guest-answered` 에 적어 그 탭에선 새로고침해도 안 뜨고, 새 탭·다음 방문엔 다시 뜬다. [무료로 시작하기] 는 **보고 있던 쪽의 역할**을 골라 둔
      가입 화면(`/signup?role=ARTIST|GALLERY`, 가입 화면이 `?role=` 을 읽는다) · [먼저 둘러볼게요] · [이미 회원이에요]. 작가 쪽에서 공모 상세로부터 가입하러 가면 가입 뒤 **그 공모로** 돌아온다.
      ⚠️ **로그인한 적 있는 브라우저(로그아웃 상태)에도 뜬다**(사용자 결정 — 처음엔 뺐다가 되돌렸다). 다만 그 브라우저에서 누가 [다시 보지 않기] 를 눌렀으면 안 뜬다.
    - **회원**(관리자 제외): **하루 첫 방문에 한 번** — [닫기] 는 그날만, **[다시 보지 않기]** 는 그 계정을 이 브라우저에서 다시 안 띄운다(`artlink-intro-hidden`, 사용자 결정).
      ⚠️ 홈페이지 완성 팝업(규칙 51)이 뜨는 날엔 **양보한다** — 그 팝업이 떠 있으면 그날은 본 것으로 치고, 예약만 돼 있으면 기다린다(한 번에 팝업 둘 금지).
      이 탭에서 오늘 로그인 전에 소개에 답했으면(방금 가입) 그날은 회원에게도 안 띄운다. 저장은 브라우저별이다(기기를 바꾸면 다시 누른다 — 서버 저장은 안 했다).
    - 검색 로봇·**자동화(`navigator.webdriver`)** 는 뺀다 — E2E·점검 하니스는 이 팝업에 막히지 않는다. 팝업을 볼 땐 `Navigator.prototype.webdriver` 를 false 로 바꿔 연다.
    - **어디서**: `Layout` 에 한 번 — 어느 화면으로 들어와도(홈 포함). 로그인·가입·초대 코드·지원서·운영·약관·마이페이지 등은 뺀다(`introAllowedAt`).
      ⚠️⚠️ **홈페이지 주소(`/@핸들` · `/portfolio/:id` · 2026-11-14 부터 `/galleries/:id` 도)에도 안 띄운다**(2026-10-26 사용자 결정, 판정은 `lib/siteMode.ts isHomepagePath` — 규칙 82) — 작가가 그 주소를 인스타·명함·자기 사이트에 '내 홈페이지'로 걸어 둔다.
      거기로 온 방문자 앞에 우리 가입 권유가 뜨면 작가의 홈페이지가 아니라 아트링크 광고가 된다. `/@` 는 갤러리 홈페이지도 함께 빠진다(같은 이름공간, 규칙 49).
      방문자가 그 홈페이지에서 아트링크의 다른 화면으로 넘어가면 그때는 뜬다(경로로만 가른다). 회귀 `guestIntro.test.ts` · e2e `73` D(`/portfolio/1`).
      들어와 0.6초 머문 뒤(`INTRO_SETTLE_MS`, '느리게 뜬다' → 1.5초에서 줄임). 칸 그림은 그동안 미리 받는다(최대 2초 더). 다른 창(`aria-modal`)이 떠 있으면 기다린다.
    - ⚠️ **'봤다'는 답할 때만 적는다**(규칙 51 의 사고) — 답하기 전에 화면을 옮기면 다음 화면에서 다시 뜬다.
    - **미리보기 `?intro=1`**: 조건과 상관없이 띄운다(운영자 확인용, 관리자 포함). 닫으면 주소에서 그 값만 떼어 낸다.
      ⚠️⚠️ **미리보기는 아무것도 적지 않는다** — 처음엔 닫으면 '답했다'를 적어서, 미리보기를 본 브라우저에는 로그아웃 상태로 들어와도 영영 안 떴다(2026-10-18 사용자가 겪음).
    - ⚠️⚠️ **칸 그림은 실제 우리 화면이다 — 모형으로 되돌리지 말 것**(사용자 지적 "실제 결과물이면 좋겠다 · 저거면 사람들이 쓰겠냐").
      샘플 작가 '윤서진'(지어낸 이름 · `/@seojin.yoon` · 데모 그림 9점, `backend/scripts/seed-intro-sample.ts`, 로컬 데모 DB 전용 · `--clean`)으로
      ArtLook 엔진 렌더(작가: 거실 · 갤러리: 화이트 큐브) · 홈페이지(비회원 화면) · 포트폴리오 PDF('갤러리 도록' 표지·작품 쪽 — 내려받기와 같은 쪽 HTML) · 지원서(홈페이지 내용으로 채워진 화면) ·
      갤러리 공모 운영 화면(정산까지 온 공모) · 샘플 갤러리 '아트링크 갤러리'(`/@artlink.gallery`) 홈페이지 · 그 전시 '윤서진 개인전 《빛의 결》' 상세를 찍어 창 테두리만 둘렀다.
      갤러리 대표 사진·전시 포스터는 `scratchpad/guest-intro/sample-media.mjs` 가 ArtLook 렌더·데모 그림으로 만들어 로컬 업로드 폴더(`backend/uploads/intro-sample/`, git 제외)에 둔다
      (로컬 데모 갤러리·전시 사진은 출처를 알 수 없어 쓰지 않았다). 순서: `sample-media.mjs` → `seed-intro-sample.ts` → `capture.mjs` → `compose.mjs` → `make-assets.py` →
      `public/intro/{artlook,portfolio,homepage,apply,gallery-artlook,gallery-ops,gallery-home,gallery-show}.webp`(600×450, 합 약 80KB).
      ⚠️ 샘플 경력에 실존 학교·미술관·공모전 이름을 쓰지 말 것(옛 `seed-demo-portfolio.ts` 는 쓴다 — 공개 팝업에 지어낸 수상 기록이 실존 기관 이름으로 나간다).
      로컬 데모 데이터의 공모 제목('[예시] …'·'[단계 10] …')·갤러리 이름('서울 현대 갤러리' — 실존 갤러리와 헷갈린다)은 **찍는 브라우저 안에서만** 바꾼다(DB 는 그대로).
    - 회귀: `guestIntro.test.ts`(22 — 화면·비회원·회원(하루 한 번·다시 보지 않기·방금 가입)·작가/갤러리·미리보기·돌아올 곳·문구·그림 용량·소스 가드) ·
      하니스 `scratchpad/guest-intro/walk.mjs`(크롬+WebKit × PC·휴대폰·SE × 홈·공모 상세 + 로그인 화면·ESC·새로고침·새 탭·로그아웃한 회원·다시 보지 않기·자동화) ·
      `member-check.mjs`(작가↔갤러리 · 갤러리 쪽 가입 · 회원 하루 한 번 · 다시 보지 않기 · 홈페이지 완성 팝업에 양보) · `preview-check.mjs`(?intro=1) ·
      e2e **`73-guest-intro.spec.ts`(17 — 기능 A~H + 신뢰성 R1~R8: 빠른 화면 이동에도 하나 · 그림 실패·지연 · 저장소 막힘 · 스크롤 잠금 풀림 · 탭 셋 · 열고 닫기 10번 · 다른 창이 떠 있으면 기다림,
      모든 테스트에서 페이지 오류 0)**. ⚠️ 그 스펙은 `Navigator.prototype.webdriver` 를 false 로 바꿔 연다 — 다른 스펙에선 안 뜬다. 2회 반복 34/34 · 61·68·70 회귀 통과(2026-10-18).
      ⚠️ 키가 낮은 화면(≤700px, 아이폰 SE)에선 그림 칸 2:1·간격을 줄인다 — 제목·바꾸기 줄이 붙으며 창 안 스크롤이 생기고 갤러리 쪽 [무료로 시작하기]가 화면 밖으로 밀렸다(walk.mjs 가 양쪽을 잰다).

74. **작가 홈페이지 작품 창 — [사진 | 벽에 걸어 보기]** (2026-10-22, 사용자 요청 — 미미오(mimio.life) 작가 페이지의 [See More] 창(회색 벽 + 그림자)과 견줘 모자란 것을 ArtLook 으로.
    `components/shared/ArtworkViewer.tsx` · `hooks/useWallView.ts` · `lib/wallView.ts` · `public/artlook/view.js`. 분석·계획 `scratchpad/wall-view/PLAN.md`)
    - ⚠️ 2026-11-14 부터 작품을 누르면 먼저 **작품 페이지**(규칙 82)가 열리고, 이 창은 거기서 [크게 보기](또는 작품 사진을 누르면)로 연다. 작품 페이지에도 같은 [사진 | 벽에 걸어 보기]가 있고 엔진(iframe)은 둘이 나눠 쓴다.
    - 작품 전용 창 — 위 [몇 번째 · 보기 방식 · (PC) 좋아요·공유 · 닫기] / 작품 + **바로 아래 가운데 캡션 두 줄**(`작품명, 연도` / `재료 · 크기 · 가격`) /
      (휴대폰) 맨 아래 좋아요 · **[공유]**(그 작품 주소 `?work=`) / PC 만 **작품 썸네일 줄**(정사각 칸 + contain).
      ⚠️⚠️ **캡션을 화면 구석으로 되돌리지 말 것** — 처음엔 왼쪽 아래 구석이라 작품에서 멀어 "작품 정보가 안 보인다"고 했다(2026-10-22 로컬 확인, 미미오도 작품 바로 아래).
      작품과 캡션을 한 덩어리(flex column)로 가운데 두고, 캡션이 있으면 작품 높이에서 그 자리를 뺀다(`max-h-[calc(100%-5rem)]`). 정보가 하나도 없는 작품(실서버 82%)은 캡션 없이 작품만.
      좋아요·공유는 **한 벌만** 그리고 자리만 바꾼다(`useSyncExternalStore` + `(min-width: 768px)`) — CSS 로 두 벌을 숨겨 두면 같은 단추가 둘이 된다.
      사진은 원본, **모서리를 깎지 않는다**(예전 `rounded-lg`, 규칙 18) · 바탕은 불투명(비치면 휴대폰에서 뒤 페이지의 [로그인]이 [닫기] 밑에 겹쳐 보였다) ·
      `role="dialog" aria-modal`(소개 팝업(73)이 이 창 위로 뜨지 않고 기다린다). ⚠️ 갤러리·전시 사진의 `ImageLightbox` 는 그대로 — 토글·캡션·공유는 작품에만 뜻이 있다.
    - **벽 보기는 ArtLook 엔진이 그린다 — 엔진은 고치지 않는다.** 작품 창이 화면 밖 iframe(`/artlook/index.html?view=1`)을 띄우면 index.html 이 화면(ui.js) 대신
      **`view.js`**(그리기 전용)를 쓴다 — 작품 사진(Blob)을 postMessage 로 받아 `compose()` 한 JPEG(0.95)를 돌려준다. 엔진 쪽 변경은 다섯뿐: `VIEW_ONLY` 상수 ·
      `<html class="view-only">` 가 body 를 감춤(글꼴·칩을 받지 않게) · `drawWatermark` 의 `state.watermark===false` 가드 · `<script src="view.js?v=…">`(ui.js 다음, 평소엔 첫 줄에서 끝) ·
      scene.js 가 `glLost()`(WebGL 을 잃었나)를 내보낸다. ui.js 는 `VIEW_ONLY` 면 첫 줄에서 돌아간다(ArtLook 탭은 그대로).
    - 그리는 값: **차콜 벽**(scenes.json `charcoal` 을 **복사해** 쓴다, 목록은 안 바꾼다) · **오크 플로터**(`floater-oak` — 2026-10-26 부터 **사진 액자** `frames/photo/oak-floater.png` 0.8MB(규칙 75), 그 전엔 엔진이 그리는 액자 + 결 텍스처 `frame-oak-texture.jpg` 0.3MB.
      엔진의 `ensureFrameAssets` 로 받고 그 자산까지 와야 준비 신호, view.js 가 `window.onAssetArrived` 를 단다. 벽 사진(1.6MB)과 함께 받아 첫 그림은 그대로다 — 실측 첫 초안 0.73초 · 완성 1.9초) · **매트 넓게**(10%, 미색 `#f5f2ea` — ArtLook 탭 `MAT_WIDTHS`·`MAT_COLORS` 와 같은 값) · 조명 없음 ·
      (2026-10-23 사용자 지정 — 처음엔 계획서 추천안대로 흰 회벽·캔버스 랩·매트 없음, 그다음 사진 액자 '오크'를 거쳐 오크 플로터) ·
      **워터마크 없음**(작가의 홈페이지 안 · 저장 단추 없음 — ArtLook 탭·판매작 홍보는 지금처럼 찍는다) · **실치수 없이**(30호 가정 + 자동 프레이밍 — 늘 보기 좋게 크게) ·
      처음엔 사진, 벽을 고르면 이 탭에서 기억(`sessionStorage artlink-artwork-view`) · 적용은 작가 홈페이지만([작가] 탭 작품 모달은 그대로).
    - ⚠️⚠️ **출력 비율은 작품 방향**(view.js `ratioFor`: 세로 4:5 · 아주 세로 9:16 · 정사각 1:1 · 가로 5:4 · 아주 가로 16:9). 엔진의 상한(maxLong)이 '조각 긴 변 ≤ 캔버스 **긴 변**의 70%' 라
      가로 캔버스에 세로 작품을 걸면 **위아래가 잘린다**(16:9 에 세로 작품으로 실측). 두 긴 변의 축이 같아야 안에 든다.
    - ⚠️⚠️ **완성은 ArtLook 탭 저장과 같은 화질** — 합성 배율 **2**(엔진 기본) · 작품 사진은 엔진의 `capToCanvas`(2,600px) 그대로 · JPEG 0.95(저장 PNG 와 평균 1~2 단계 차이).
      초안은 t800 · 배율 1(빨리 보여 주는 용도, 머물면 곧 완성으로 바뀐다). ⚠️ **속도를 이유로 낮추지 말 것** — 완성 1 · 초안 0.6(출력보다 작게 그려 키움)으로 했더니
      "아트룩에서 보던 것보다 퀄리티가 개쓰레기"라는 지적을 받았다(2026-10-23). 캔버스 랩 때는 배율 1·2 차이가 안 보였는데 **액자·매트는 모서리·결이 세밀해서 드러난다**.
      확인은 `scratchpad/wall-view/quality.mjs`(작품 창이 실제로 쓰는 길 ↔ 같은 상태의 ArtLook 저장 합성을 픽셀로 맞댄다).
    - ⚠️⚠️ **같은 출처 iframe 은 이 페이지와 같은 스레드다** — `compose()` 가 도는 동안(헤드리스 초안 0.3초 · 완성 0.7초, 실기기는 더 짧다) 바깥 화면도 멈춘다. 그래서
      ① 무거운 완성(배율 2)은 그 작품에 머문 뒤에만(④) ② **한 번에 하나만**, 지금 작품부터: 초안(t800) → 원본 → 이웃 초안
      (`lib/wallView.ts wallJobs`) ③ 일 사이 160ms 틈(초안이 먼저 화면에 오르게 — 안 쉬면 초안이 원본과 함께 떴다) ④ 원본은 그 작품에 **0.45초 머문 뒤**에만(빠르게 넘기면 안 그린다)
      ⑤ 이웃 미리 그리기는 넘기기를 **0.7초 멈춘 뒤**, 데이터 절약·2G·3G 면 안 한다.
    - **첫 벽 그림을 빨리** (2026-10-23, "벽에 거는 중이 오래 걸린다") — 첫 장의 절반 이상이 '처음 한 번' 비용과 사진 받기였다(헤드리스 프로필: 첫 compose 0.8초 ↔ 둘째부터 0.36초).
      ① **작품 사진은 엔진 준비와 함께 받는다**(`useWallView` 의 `source` — 예전엔 엔진이 뜬 뒤에 받기 시작해 0.25초 늦었다) ② view.js 가 준비 신호(`view-ready`) **전에** 벽 사진 해독(`img.decode()`, 다른 스레드) ·
      광원 측정(`sceneLightModel` — 장면에 담긴다) · 벽 텍스처 올리기(`ArtLookScene.warp`, 장면 합성과 **같은 열쇠 `scene.src`** — 다르면 첫 장에서 또 올린다)를 치른다(`warmUp`, 실측 첫 장 0.6 → 0.3초)
      ③ [벽에 걸어 보기]에 **마우스를 올리거나 누르기 시작하면**(`wall.warm` — pointerenter·pointerdown·focus) 엔진을 띄우고 지금 작품의 초안 사진을 받아 둔다. 버튼에 손이 간 사람만이라 '사진만 보는 방문자는 안 받는다'는 그대로다
      ④ '벽에 거는 중…' 글자는 0.35초 뒤에(금방 그려지면 번쩍이지 않게 — 흐린 사진만으로도 그리는 중이다).
      결과(헤드리스, 실서버 복제본 작품, 같은 조건): 누르고 바로 첫 그림 **1.15 → 0.8초** · 완성(배율 2) 약 2.2초. 하니스 `timing.mjs`(단계별 시각) · `warm.mjs`(미리 치를 것별 효과).
    - ⚠️⚠️ **작품 창을 열면 엔진을 미리 띄운다**(2026-10-26 사용자 결정 — "누를 때 다운하니 너무 느려서". 배포 뒤 실서버 실측: 누르고 첫 그림 1.7초 · 완성 3.4초,
      그중 약 1.1초가 파일 받기 — 페이지 → 스크립트 → 목록 → 벽·액자 사진이 차례로, 하나하나 Cloudflare 가 Render 에 '바뀌었나'를 묻는다).
      사진 모드에서 **지금 작품 사진이 다 뜬 뒤**(`onLoad`, 안 뜨면 3초 뒤) 0.3초 + 한가할 때(`requestIdleCallback`) `wall.warm()` — 보고 있는 사진을 받는 동안엔 끼어들지 않는다.
      넘기면 새 작품의 초안 사진도 받아 둔다(warm 은 여러 번 불러도 된다). **홈페이지만 보고 나가는 방문자는 아무것도 받지 않는다** — 작품을 눌러 본 사람만 약 2.5MB.
      ⚠️ 데이터 절약·2G·3G(`wallPrefetchAllowed`)면 미리 받지 않는다(그때는 ③대로 버튼에 손이 갈 때) · ⚠️ 창이 닫힌 뒤 늦게 온 warm 은 아무것도 안 한다(`aliveRef` —
      안 그러면 걷을 사람이 없는 iframe 이 남는다) · 미리 띄운 엔진이 '안 되는 브라우저'라고 하면 누르기 전에 토글을 감춘다.
      돈은 거의 안 든다 — 벽·액자 파일은 Cloudflare 가 내보내고(`cf-cache-status: REVALIDATED`, Render 는 304 만) 작품 사진은 R2(전송료 0).
      로컬 실측(`timing.mjs WAIT=4000`): 누르고 첫 그림 0.32~0.39초(엔진은 누르기 3초 전에 준비 끝) — 전엔 0.8초.
    - ⚠️ **WebGL 을 잃으면 작품 없이 그림자만 남은 그림이 된다 — 에러 없이**(워프가 투명한 판을 돌려준다. 헤드리스에서 한 번 나왔다, 휴대폰 메모리 부족에서도 난다).
      view.js 가 그린 뒤 `ArtLookScene.glLost()` 를 보고, 잃었으면 그 그림을 보내지 않고 iframe 을 접는다(`gl-lost`). 바깥(useWallView)은 못 그린 것으로 치지 않고
      새 iframe 으로 다시 그린다(이 탭에서 2번까지, 그 뒤로는 '벽에 걸지 못했어요').
    - ⚠️ iframe 은 `display:none` 이 아니라 **화면 밖 1px**(감춘 문서는 일을 미룰 수 있다) · view.js 는 `requestAnimationFrame` 을 쓰지 않는다 · 창이 닫히면 iframe 을 걷는다(그린 그림은
      모듈에 12장까지 — 다시 열면 바로) · **작가 홈페이지만 보는 방문자는 엔진도 벽 사진도 받지 않는다**(작품 창을 열어야 미리 받는다 — 위).
    - ⚠️ view.js 는 **localStorage(`artlook:works`·`artlook:prefs`)를 읽지도 쓰지도 않는다** — iframe 이 같은 출처라 방문자의 브라우저에 남의 작품 목록이 남는다.
    - ⚠️ 작품 사진은 `lib/imageFetch.ts` 의 **`fetchImageOnce`**(R2 직접 → 프록시, 결과를 쥐지 않는다)로 받는다. `fetchImage`(ZIP·PDF 용, 페이지가 끝날 때까지 쥔다)를 쓰면
      넘겨 본 작품마다 원본이 메모리에 쌓인다. R2 CORS 는 `localhost:5173` 을 허용한다 — 다른 포트에서 로컬로 보면 프록시 길로 돌아가 느리다(동작은 같다).
    - 안 되는 브라우저: WebGL2 생성자가 없으면 토글을 처음부터 감추고, 엔진이 'webgl'·'frame' 으로 답하면 "이 브라우저에서는 벽에 걸어 볼 수 없어요" + 사진 · 이 탭에선 다시 안 띄운다.
      벽 목록·사진을 못 받았거나 시간이 넘으면(준비 25초·한 장 20초) "벽에 걸지 못했어요 [다시 시도]"(토글은 남는다).
    - 회귀: `wallView.test.ts`(32 — 기억·말 읽기·그릴 순서·보관·view.js 비율·합성 배율(완성 2)·오크 플로터·차콜·매트·WebGL 잃음·미리 치르기·캡션 자리·소스 가드) · `artlookScreen.test.ts`(view.js 태그) · `artworkPrice.test.ts`(창의 가격) ·
      e2e **`74-wall-view.spec.ts`(9 — A 창·캡션(작품 바로 아래 가운데)·공유 한 벌 · B 벽·비율 셋·차콜 벽 색·**가운데가 그 작품 색**(작품이 빠진 그림이 아니다) · C 넘김·닫기·다시 열기 · D 작품 창을 열면 사진이 뜬 뒤 미리 받고 누르면 더 받지 않는다(차콜 1장·오크 플로터 사진 1장·결 텍스처 0) · D2 데이터 절약이면 미리 안 받음 · E WebGL 없음 · F 실패→다시 시도 · G 빠른 넘김 · H PC 썸네일·키보드·공유는 위 줄)** ·
      하니스 `scratchpad/wall-view/walk.mjs`(크롬+WebKit × 6화면 · 화면에 오른 시각 · `NOGL=1`) · `extremes.mjs`(실제 작품 세로 0.5배·가로 2배) · `engine-probe.mjs`(합성 시간·배율) · `quality.mjs`(ArtLook 저장과 화질 대조).
      2026-10-22 실측(헤드리스, 실서버 복제본 작품): 첫 벽 초안 약 1.4초 · 원본 약 2.3초 · 미리 그려 둔 다음 작품 0.1초 · 다시 열기 0.1초 → 2026-10-23 첫 초안 0.8초 · 완성(배율 2) 2.2초.

75. **ArtLook — FrameIt 비교 뒤 더한 것** (2026-10-25, 사용자 결정: "원형은 사용자가 고르게(둥근 작품도 사진은 사각) · 말한 순서대로 · 뒤지는 건 고치되 다른 데 영향 없게").
    FrameIt 을 계정·업로드 없이 예시 그림으로 직접 써 보고 같은 그림으로 우리 엔진과 맞댔다(세션 스크래치 `frameit/` — `ours.mjs`·`corners.py`·`capture*.mjs`). 순서대로:
    - **원형 액자 2종**(`round-black`·`round-gold`, `kind:'round'`, FRAMES **맨 뒤** — 앞 항목 번호를 하니스가 쓴다). **작품의 원**(`o.circle` = 사진 비율 cx·cy + 짧은 변 대비 r)을
      정사각으로 떼어 원에 건다(`buildRoundFramed`) — 늘리지 않는다(규칙 18). 실치수 지름 = 작품의 짧은 변, 화면 지름 = 그 원의 지름(`_roundArtPx`).
      ⚠️⚠️ **사진 가운데 원(짧은 변 지름)을 그대로 쓰지 말 것**(2026-10-25 사용자: "작품의 원 크기와 테를 맞출 수 있어야") — 둥근 작품 사진엔 둘레에 바닥·벽·그림자 여백이 있어
      그게 테 안에 같이 들어갔다. 원은 ①이 브라우저에 맞춰 둔 값(`localStorage artlook:circles`, 작품 주소별) ②자동으로 찾은 값(`detectArtCircle`) ③사진 가운데 순.
      자동 찾기 = 가장자리 색을 배경으로 보고 다른 덩어리의 외접 사각형(정사각에 가깝고 네 귀가 배경이어야 원) → **72 방향으로 색이 가장 크게 바뀌는 곳**을 경계로 다시 잡아 원 맞춤
      (그림자는 흐릿하고 작품 가장자리는 또렷하다 — 외접 사각형만 쓰면 그림자까지 잡혀 반지름 +7.5%) → 1% 안쪽(배경이 실처럼 비치지 않게). 가장자리가 어수선하면 찾지 않는다.
      [원 맞추기] 창에서 원을 끌어 옮기고 막대로 크기 · [자동으로 찾기] · 여러 점이면 [다음 작품] · [완료]를 눌러야 기억(바깥을 누르면 취소). `clampCircle` 이 원을 사진 안에 둔다.
      ⚠️ [원 맞추기]는 **원형 칩 바로 옆 칩**(`ui.js circleChip`, 2026-10-26 사용자: "원 액자랑 원 맞추기가 너무 멀어서") — 예전엔 칩 목록 아래 설명 줄 끝 버튼이라
      PC 패널에서 칩과 한참 떨어져 있었다. 원형이 아닐 때 누르면 블랙 원형으로 바꾸고 연다. 설명 줄에는 두지 않는다.
      링은 사진 자산이 아니라 **픽셀마다 단면 법선으로 비춘 금속 튜브**(`roundRingLayer` + `metalLight`, 장면 광원 따라감 · 크기·광원별 캐시). 원형 매트(플로트 마운트)도 된다.
      ⚠️⚠️ **장면 엔진에 투명한 둘레를 넘기지 말 것** — 밉맵이 투명(검정)과 섞여 링 둘레에 검은 테가 된다(규칙 37). compose 가 판 바깥을 링 바깥색(`_roundEdge`)으로
      채워 넘기고 **셰이더가 원으로 자른다**(`uRound` — 가장자리 폭은 사각 페더와 같은 `fwidth(uv)`). 그림자 캐스터는 판의 내접원을 호모그래피로 옮긴 다각형(`circleOnQuad`), 모서리 폐색(cornerAO)은 없다.
    - 금테·은테(필릿) 액자 3종은 넣었다가 **사용자 요청으로 뺐다**("일단 빼고"). 엔진(`drawFilletBand`·`style.fillet`, 작품 둘레 0.9% 금속 비드)은 남아 있다 —
      쓰는 액자가 없어 `fp=0` 이고 사진 액자 판은 예전과 픽셀까지 같다. 되살릴 땐 FRAMES 에 `fillet` 을 단 항목만 더하면 된다.
    - ⚠️ **2026-11-17 부터 액자 탭은 '모양 × 재질'이다(규칙 85 — `ui.js FRAME_SHAPES`).** 아래 '묶음' 설명은 그 전 기록이다. 모양 설명(22자 이하)·'정확히 한 곳에'·FRAMES 순서 규칙은 그대로.
    - **액자는 종류별로 묶어 보이고, 묶음마다 무엇이 다른지 한 줄**(사용자: "플로터는 플로터끼리, 슬림은 슬림끼리" · 2026-10-26 "다 비슷비슷해 보여서 … 몰딩 - 어쩌고 이런 식") —
      `ui.js FRAME_GROUPS = [[이름, 설명, ids]]`: 몰딩('나무·도장 테를 두른 가장 기본 액자') · 넓은 몰딩 · 슬림 · 플로터 · 박스 · 원형 · 기타.
      넓은 칸(≥860px)은 묶음 이름 옆에 설명(`.group .gdesc`)을 붙이고 고른 액자 설명 줄(`#framesLine`)은 감춘다 · 좁은 칸(칩 한 줄)은 `#framesLine` 이 **고른 액자의 묶음** 설명을 보인다.
      ⚠️ 액자마다 따로 적던 설명(`FRAME_NOTES`)은 없앴다 — 같은 묶음끼리 거의 같은 말이었다. 설명은 22자 이하·안에 대시 없음(좁은 칸 한 줄 — 테스트가 본다).
      묶음 안은 같은 재질 순서(오크·월넛·블랙·화이트·실버·샴페인). 이름표는 배경 탭과 같은 `.group`. ⚠️ FRAMES 의 순서(=번호)는 바꾸지 않는다(하니스) — 화면 순서만 묶음으로.
      여기 없는 액자는 '기타'로 간다(테스트가 모든 액자가 정확히 한 묶음에 있는지 본다).
    - **재질 빈칸 채우기**(사용자: "박스는 아이보리뿐인 거 이런 거 개선") — 플로터·슬림 6재질씩(화이트 플로터·화이트 슬림 추가) · 박스 5종(오크·월넛·블랙·화이트·아이보리).
      박스는 **살이 두껍고(3.2~3.4%) 안쪽 벽이 넓은(2.2%) 깊은 상자**(`box:true`) — 플로터(얇은 살·좁은 갭)와 한눈에 갈리게 아이보리 박스도 이 모양으로 바꿨다(예전 .020/.010 = 사실상 아이보리 플로터).
      ⚠️⚠️ **박스는 사진 액자다**(2026-10-26 — 사용자가 GPT 로 뽑아 준 박스 사진 5종, `frames/photo/*-deep.png`, 원본은 `gptsamplecase/frame-*-deep.png`).
      FRAMES 의 id(`box-oak` 등)는 그대로이고 `kind:'photo', photo:'oak-deep', rail:BOX_RAIL(.062), box:true, fallback:{코드 박스}` — 사진을 못 받으면 아래 코드 박스로 그린다.
      ⚠️ **추출기는 박스 개구부를 '벽 → 뒤판' 계단에서 잡는다**(`extract-photo-frames.py refine_deep`, 파일명에 `deep`). 기본 규칙(회색에서 18 벗어난 첫 자리)은
      벽이 뒤판에 드리운 **그림자 그라데이션까지** 액자로 잡아 왼쪽·위 살이 40~50px 두꺼워졌고, symmetrize 가 그만큼 **바깥 앞면을 깎아** 왼쪽 앞면이 통째로 사라질 뻔했다.
      실제 박스는 네 변 모두 [앞면 ≈57% | 벽 ≈43%] — 그 경계(`wallFrom`)도 추출기가 재서 frames.json 에 적는다.
      ⚠️ **엔진은 박스 사진에 몰딩의 홈·리베이트 규칙을 걸지 않는다**(`shadeFrameProfile` 의 `box` — recess·absReb·매트용 사면 스톱 끔). 그 띠가 파인 홈이 아니라 빛을 받는 벽이라,
      걸면 벽이 앞면의 0.3~0.5 로 눌려 다시 검은 띠가 된다. 대신 `shadeBoxWalls` 가 자산 벽 밝기의 **평균은 지키고** 네 벽 사이 차이만 이 방의 빛으로 다시 나눈다
      (빛 받는 벽 ×1.42 · 등진 벽 ×0.58, 앞면보다 밝게는 안 — 흰 박스 벽이 250~255 로 포화됐었다). 방향광 판단(`measureAssetLight` tb/lr)은 **앞면만** 잰다 — 벽까지 넣으면
      위벽 그늘이 '아래서 온 빛'으로 읽힌다. 실측: 오른쪽 빛 방에서 왼벽 150 · 오른벽 104 ↔ 왼쪽 빛 방에서 100 · 154(오크).
      ⚠️ 색 보정 `FRAME_GRADE`: oak-deep [0.47,0.97] · walnut-deep [0.64,1.0](앞면 채도폭 73.1 · 45.1 → 몰딩과 같은 목표대). 다른 사진 액자 픽셀 0(HEAD 비교).
      ⚠️⚠️ 아래 코드 박스 설명은 이제 **사진을 못 받았을 때의 대체**다.
      ⚠️⚠️ **코드 박스의 안쪽 벽은 플로터의 갭이 아니다 — `drawBoxWalls`**(2026-10-26 사용자: "박스 종류는 왤케 퀄 구림?"). 처음엔 플로터 갭(`drawFloaterTray` — 앞면의 0.17~0.53배,
      결 없는 색면)을 넓혀 박스라 불러 작품 둘레에 **넓은 검은 띠**만 남았다. 실물 박스를 정면에서 보면 네 벽이 원근으로 보이고 벽은 **앞면과 같은 나무**다 →
      ①앞면과 같은 결(`paintMaterialStrip` — `drawTextureSide` 에서 떼어 낸 같은 함수, 다른 액자 픽셀 0) ②빛 받는 벽 0.91·등진 벽 0.37(앞면 대비 `BOX_WALL_BASE ± DIR·litIn`,
      밝은 재질은 튕김만큼 덜 어둡게) ③뒤(작품 쪽)로 0.80 ④빛이 오는 쪽 벽이 매트에 그림자(깊을수록 길게). 밝기는 곱(검정 알파)으로만.
      ⚠️ 매트 없는 박스는 **떠 있는 그림자(`floatMountShadow`)를 빼고 바탕을 벽 색으로** — 작품이 상자 바닥에 붙어 있고, 벽 밴드 끝이 소수 픽셀이면 트레이 색(오크 #352a1e)이
      비쳐 작품 둘레에 검은 선이 됐다(nomat 오크 박스 47.4 → 20.0, 골든 최대 24.7).
    - **2차 사진 액자 11종**(2026-10-26 — 사용자가 GPT 로 뽑아 준 `~/frames/frames2/`, 원본은 `gptsamplecase/frame-*.png`, 프롬프트 `scratchpad/artlook-asset-prompts-2026-10.md`. 사용자: "퀄 떨어지는 건 빼고")
      - **플로터 5종**(오크·월넛·블랙·화이트·샴페인 → `X-floater.png`) — 박스와 같은 깊은 사진 액자(`deep:true` — 추출기 `refine_deep` 이 개구부를 틈 → 뒤판 계단에서, `wallFrom` 0.60~0.65 ·
        엔진은 홈·리베이트 끔 + `shadeBoxWalls`). `rail:FLOATER_RAIL(.048)` — .040 이면 틈(안쪽 벽)이 너무 얇게 읽혔다. 코드 플로터는 `fallback`.
      - **슬림 2종** — `slim-black` → `black-thin.png`(살 1.8%) · `slim-white` → `white-thin.png`. ⚠️ 받은 'champagin_thin' 은 실은 **미색**이라 화이트 슬림으로 썼다(샴페인 슬림 사진은 없다).
        옛 '얇은 오크·월넛·실버'(사진, 살 4.5%)는 이름만 '오크/월넛/실버 슬림'으로 바꿔 [슬림] 묶음에 넣었다(id 는 그대로 `oak-thin` 등).
      - **몰딩 4종**(FRAMES 맨 뒤) — 메이플(`maple`) · 실버(`silver`) · 넓은 블랙(`black-wide`, 살 11.2%) · 넓은 화이트(`white-wide`, 15.3%). 아이보리 몰딩은 사진을 받지 않았다.
      - ⚠️⚠️ **숨긴 액자**(`hidden:true, alias:'<id>'`) — 사진으로 대신한 코드 액자: 실버 플로터(→ 화이트 플로터, 사진 없음) · 샴페인·오크·월넛·실버 슬림(→ 사진 슬림).
        **FRAMES 에서 지우지 말 것** — 번호를 하니스가 쓰고, 이 브라우저에 그 액자가 기억돼 있으면(`prefs.frame`) `alias` 로 연다. 화면 목록(`frameGroups`)에서만 빠진다.
      - `FRAME_GRADE` 는 자산마다 재서(앞면 채도폭 목표 28~36, 규칙 41): oak-floater [0.50,0.97] · walnut-floater [0.64,1.0] · champagne-floater [0.85,1.0] · maple [0.50,0.97] · 나머지 무보정.
      - ⚠️ `artlookScene.test.ts` 의 흰 테 검사는 **살 폭 안에서** 앞면을 잰다(살 19px 짜리 화이트 슬림에서 살 밖을 재 헛걸렸다). 실버(`silver`)는 원본의 바깥 하이라이트(외곽선 163 → 215~238 → 앞면 179)라 예외.
      - 검증: HEAD ↔ 지금 — 바뀐 건 박스·플로터·슬림 블랙/화이트(사진으로)·calm 재질뿐, 몰딩 픽셀 0 · nomat 32/33(남은 실패는 문서화된 실버 슬림 = 옛 '얇은 실버') ·
        메이플 40.9·실버 39.9 는 '주의' 대(상한 41.1). 작가 홈페이지 [벽에 걸어 보기]의 오크 플로터도 사진이 된다(규칙 74).
    - **매끈한 마감 정리** — 블랙·실버·아이보리·화이트 재질(`MATS[k].calm`)만 결 사진을 평균색으로 눌러 덮는다
      (슬림·플로터·아이보리 박스·화이트 매트가 '얼룩진 낡은 칠 나무'로 보였다). ⚠️ 나무·골드에는 `calm` 을 넣지 말 것 — 결이 곧 재질이다.
      검증: 바꾸기 전(HEAD)과 지금을 같은 입력으로 그려 비교 — **바뀐 건 그 6종뿐, 나머지 15종은 픽셀 0**(그 뒤 아이보리 박스는 박스 모양으로 일부러 바꿨다).
      ⚠️ 골드는 손대지 않았다 — FrameIt 인기 탭 골드도 같은 차분한 옛 금색이고 규칙 41 이 일부러 맞춘 값이다.
    - **박물관 색 벽 3종**(`navy`·`burgundy`·`forest`, `walls/wall27~29`) — 새 사진이 아니라 **결이 짙은 기존 벽의 재채색**(`frontend/scripts/recolor-wall.py`):
      네이비 ← 차콜 미장(wall21) · 버건디 ← 테라코타 라임워시(wall24) · 포레스트 ← 올리브 라임워시(wall22). OKLab 에서 밝기 편차·a·b 편차를 목표 평균색에 더하고,
      밝기 편차 배율은 **결의 세기(1200px 고주파 표준편차)가 원본과 같아지게** 찾는다(1.03~1.10). 광원·영역·축척은 **그 원본 벽** 값을 옮겼다. 출처는 `docs/artlook-asset-provenance.md`.
      ⚠️⚠️ 처음(10-25)엔 화이트 플라스터의 **상대 밝기를 곱해** 만들었다 — 흰 벽의 결은 밝기 대비 몇 % 라 짙은 색에선 결이 거의 0(고주파 1.2 ↔ 차콜 7.5)인 **색칠한 판**이었다
      (사용자: "텍스처가 없어서 별로, 차콜·올리브 참고"). 새 벽을 재채색으로 만들 땐 **목표와 밝기가 비슷하고 결이 짙은 벽**에서 옮길 것.
      `leak.py` 작품 쪽 잔무늬 절대값 0.66~1.36(그레인 정상 범위 1.5 아래, 차콜 0.87). '유출%' 는 어두운 벽에서 분모가 작아 커 보인다.
    - **벽 3종 추가**(2026-10-26, 사용자 GPT): 붉은 벽돌(`wall30-red-brick`, 영역 97×91cm) · 자연석(`wall31-fieldstone`, 122×115) · 잎 그림자(`wall32-leaf-shadow`, 150×141 —
      왼쪽 위에만 잎 그림자, 가운데는 비움). 1254px 원본을 ×2 LANCZOS(규칙 44k). `scenes.json` 은 화이트 플라스터 항목을 복사해 고쳤다 — `lightDir` 은 사진 기울기로
      **가로만** 재고 세로는 늘 위(규칙 39) · `wallCalm` 은 렌더 되먹임으로 0.56·0.68·없음 → 결 3.63·3.83·3.68(목표 2.5~4.5) · `leak.py` 0.59·0.57·0.37.
      ⚠️ `calmtune.py --write` 는 **다른 벽까지 덮어쓴다** — 새 벽은 출력만 읽고 손으로 넣을 것(규칙 44k 의 `lightdir.py --write` 와 같은 함정).
    - ⚠️⚠️ **벽 캡션 카드는 없앴다**(2026-11-18 사용자 결정 — 되살리지 말 것). 2026-10-25 에 넣었고(작품 옆 벽에 작가 · 작품명, 연도 · 재료 · 크기),
      11-18 에 '너무 작다'·'켜면 대칭이 깨진다'로 크기·자리를 다시 짠 뒤 같은 날 기능째로 뺐다. 스위치·카드 그리기(`captionCard`)·엔진 배치(`placeWallLabel`)·
      `ArtLookWork.year/medium` 넘기기·측정 훅 `__artlook.label` 이 다 없다. 이 브라우저에 남은 `prefs.caption` 은 읽지 않는다.
      ⚠️ 작품 자리·크기를 캡션 몫으로 흔들던 `labelU` 도 이미 없다(작품은 늘 가운데). 회귀 `artlookFrameItAdds.test.ts`「벽 캡션 카드는 없앴다」.
    - **리넨·스웨이드 매트** — 매트 색 줄 뒤쪽에 천 4종(리넨 화이트·내추럴 · 스웨이드 토프·차콜, 줄은 옆으로 민다). 매트를 칠하는 4곳이 전부 `matSurface`(모르는 마감 = 종이, 예전 그대로).
      셋 다 **평균이 매트색인 불투명 타일**(paperTile 주석 — multiply 금지). 기억은 색 하나(`prefs.matColor`, 색이 겹치지 않는다).
    - **여러 점 걸기(갤러리 월)** — [작품] 탭 맨 앞 [여러 점] 칩 → 작품 칩이 토글(최대 4점, 고른 순서 번호) → 줄의 [배치 바꾸기]
      (2점: 가로·세로 / 3점: 가로·큰 그림 + 작은 그림·계단 / 4점: 2×2·가로·큰 그림 + 작은 그림). FrameIt 은 칸 크기가 정해진 틀에 업로드하지만 **우리는 실치수(cm)로 비례·간격(8cm)이 맞는다**.
      배치는 `groupLayout`(cm, 순수 함수) → 묶음 0~1 좌표로 `composeScene` 의 `group` 에 넘긴다. 묶음 전체를 한 덩어리로 배치(자동 프레이밍·상한 그대로)한 뒤
      **칸마다 묶음 quad 의 호모그래피로** 끼운다(원근이 있는 방에서도 한 평면). 그림자는 칸 전부를 **한 경로로 한 번** 칠한다(따로 칠하면 겹친 자리가 두 번 어둡다), 모서리 폐색은 칸마다.
      ⚠️ 칸 크기는 **높이만 실치수, 폭은 사진 비율**(`groupPiece` — 한 점의 placeInRegion 과 같은 규칙). cm 의 가로·세로를 그대로 쓰면 세로 사진에 가로가 긴 치수가 적힌 작품에서
      판이 칸에 늘어나 겹쳐 보였다(실제로 났다). 액자·매트·배경은 모두 같다(같은 벽에 한 세트로 거는 관례). 저장 이름은 '작가 · N점'.
      ⚠️ 액자 없는 벽 사진(장면)에서만 — WebGL 이 없으면 [여러 점] 칩이 없다. 옆면(두께)은 만들지 않는다(캔버스 랩도 여러 점에선 정면 + 그림자).
      ⚠️⚠️ **크기 조절**(2026-10-25 신고 "여러 점에서 크기 조절이나 여러 장이었다가 한 장으로 줄 때 그림 크기가 이상해짐"): 묶음은 실치수로 늘어놓으면 벽 영역보다 넓어
      이미 벽 폭에 붙어 있다 — [+]·휠·두 손가락이 t 를 못 키워 **아무 일도 없고 확대값만 쌓였다가** 한 점으로 돌아오면 한꺼번에 먹었다. 지금은 ①사용자 확대가 벽 한계에 막히면
      **남은 만큼 카메라를 당긴다**(`composeScene` 의 `userS`·`rem` — 원본 사진을 늘리는 한도 `maxSrcScale` 의 1.25배까지, 한 점도 같은 규칙) ②한 점 ↔ 여러 점이 바뀌면
      크기·위치 조절을 처음대로(`ui.js resetAllAdj`).
      ⚠️⚠️ **끌 때 렉**(2026-10-26 신고 "여러 점을 드래그해서 움직일 때 렉") — 한 프레임 합성이 3점 기준 **~550ms** 였다(헤드리스). 칸마다 판을 새로 만들고, 칸마다 GL 화면 전체를 돌리고
      읽어 왔기 때문이다. 지금은 **끄는 동안(`state.draft`)만** ①작품을 긴 변 1000px 로 줄이고(`draftOf`) ②같은 판은 다시 만들지 않으며(`framedFor` — 키에 액자·매트·원·광원 등, 8개)
      ③합성 배율 1 ④여러 점은 한 GL 화면에 이어 그려(`warp` 의 `keep`) **마지막에 한 번만** 읽는다. ⑤`warp` 는 판 자리만 돌린다(scissor) → 3점 **~90ms**.
      손을 떼면 원래 화질로 한 번 더 그린다(최종 그림은 HEAD 와 같은 입력에서 비교 — 바뀐 건 캔버스 랩 옆면의 **원근 수평선이 화면을 가로지르던 1px 어두운 줄이 사라진 것**뿐이다
      — 옆면 판의 호모그래피 분모가 0 을 지나는 줄을 셰이더가 거르지 못했는데 scissor 가 그 줄 밖을 안 돌린다).
    - 칩: 새 액자 8개 + 손본 7개 다시 구움 · 벽 썸네일 3개 · 박스 5개 다시(사진 박스) · 2차 플로터 5·슬림 2·몰딩 4·벽 썸네일 3(칩 33개) (`build-artlook-thumbs.mjs`).
    - 회귀: `frontend/src/__tests__/artlookFrameItAdds.test.ts`(69 — 배치 계산·액자 묶음·clampCircle 은 소스에서 떼어 실제로 돌린다 · 박스 벽 · 끌 때 초안 · 벽 원본 · 묶음 설명 · 숨긴 액자와 alias · 2차 액자·벽) · `artlookScene.test.ts`·`artlookScreen.test.ts`(바뀐 자리 갱신) ·
      e2e `75-artlook-frameit-adds.spec.ts`(A 원형 귀는 벽 + [원 맞추기] 기억 · B 액자 묶음·묶음 설명(넓은 칸)·숨긴 액자 없음·박스 5종 · [원 맞추기] 칩이 원형 칩 바로 옆 · C 리넨 · D 캡션 붙고·기억·빼기 · E 여러 점 [+] 확대·한 점 복귀 초기화 휴대폰·PC) ·
      `scratchpad/vt/leak.mjs`(새 벽 3종 포함) · `nomat.mjs`(박스 5종 포함, 남은 실패는 문서화된 얇은 실버) ·
      하니스 `scratchpad/frameit/`(`boxcmp.mjs`+`sheet.py` — 액자를 같은 작품·벽에 걸어 나란히 · `regress.mjs`+`regress.py` — 커밋된 ArtLook 과 같은 입력으로 전 액자 픽셀 비교). `e2e 69` E 는 작품 칩을 순번이 아니라 `data-i` 로 고른다(맨 앞에 [여러 점] 칩).

76. **아트링크 주최 공모의 제목·소개 — 관리자가 바로 고친다** (2026-10-26 사용자 요청 "admin 주최공모는 admin 이 공모 제목이나 내용 수정 가능하게")
    - 제목: `PATCH /exhibitions/:id/title {title}` — **관리자만 · `hostType='ADMIN'` 만**(1~100자, 앞뒤 공백 뗌). 승인 절차 없음(아트링크가 주최자다).
      위임 갤러리는 403(운영만 맡았다) · 갤러리가 올린 공모는 관리자에게도 403 — 그건 지금처럼 갤러리의 수정 요청 → 승인이다(지원자가 그 제목을 보고 지원했다).
      화면 판정은 `lib/exhibitionHost.ts canEditTitle`(서버와 같은 규칙), 글자 수 `EXHIBITION_TITLE_MAX` 는 서버 스키마와 같아야 한다(테스트가 대조).
    - 소개: 원래 있던 `PATCH /exhibitions/:id/description`(관리자·운영 갤러리, 서식 있는 글 — 규칙 63).
    - 고치는 곳 둘: ① [주최 공모] 카드의 **[제목·소개 수정]** 창(`components/admin/HostedContentEditModal.tsx` — 바뀐 것만 보낸다 · 고친 채 닫으면 [버리고 닫기]/[계속 고치기] ·
      목록 캐시에 곧바로 써 넣는다, 규칙 67 의 추가 질문 창과 같은 이유) ② 공고 상세의 제목 옆 [수정](Enter 저장 · Esc 취소) · 공모 소개 옆 [수정](원래 있던 것).
    - ⚠️ **공모 단톡방 이름 = 공모 제목**이라 같이 바꾼다(`lib/chat.ts syncExhibitionChatTitle`). 갤러리 수정 요청을 승인해 제목이 바뀔 때도 이제 따라간다(그 전엔 방 이름이 옛 제목으로 남았다).
      예전에 보낸 알림 글의 제목은 그대로다(보낸 때의 기록).
    - 회귀: backend `exhibition-title.test.ts`(7) · frontend `exhibitionHost.test.ts`「canEditTitle」(3) · e2e `76-admin-hosted-edit.spec.ts`(2 — 휴대폰·PC 에서 고치고 비회원 화면 · 버릴지 묻기 · 위임 갤러리·갤러리 공모엔 버튼 없음).

77. **공모 일정은 달력으로 고른다(Skyscanner 방식) · 홈페이지 이름 위 프로필 사진** (2026-10-28 사용자 요청)
    - **일정 달력** — 판단 `lib/scheduleCalendar.ts`, 화면 `components/shared/SchedulePicker.tsx`. 갤러리 공모 등록·아트링크 주최 공모 등록이 같은 칸 정의(`exhibitionSchedule(recruitOnly)`)를 쓴다.
      칸 하나를 고르면 **다음 칸으로 넘어가고**(가는 날 → 오는 날처럼) 마지막이면 닫힌다. **지난 날(한국 오늘 전)·앞 칸보다 이른 날은 흐리게, 못 누른다** —
      간격은 서버 순서 규칙과 같다(시작 ≤ 마감 · 마감 < 자료 제출 < 전시 시작 · 시작 ≤ 종료, 테스트가 '칸마다 첫날만 골라도 서버 검사 통과'를 본다).
      앞 칸을 다시 골라 뒤 칸이 순서에 안 맞으면 **그 칸만 비운다**(막지 않는다 — 막으면 앞 칸을 고치려고 뒤 칸부터 지워야 한다).
      ⚠️ 휴대폰(<640px)은 칸 아래가 아니라 **아래에서 올라오는 창**이다 — 칸 다섯 개 밑에 열었더니 날짜가 하단 탭바에 가렸다(iPhone 13 실측). 창은 z-50(탭바 z-40 위), 그동안 뒤 페이지 스크롤을 잠근다.
      ⚠️ 칸은 `<input type="date">` 가 아니라 버튼이다 — E2E 는 `fill` 대신 `pickSchedule(page, '#ex-start', [날짜…])`(e2e/lib/helpers.ts). `exhibitionDates()` 는 **한국 날짜**로 바꿨다(UTC 면 한국 0~9시에 '어제'가 나와 못 고른다).
      ⚠️ 고르기 전 hover 를 **누를 수 없는 날에 걸지 말 것** — 막 고른 날 위에 마우스가 남아 진하게 보였다(WebKit 실측). 공모 상세의 '출품 자료 제출 마감일' 고치기는 아직 예전 칸이다(전시(Show) 등록은 2026-11-15 부터 같은 달력 — 규칙 84).
    - **프로필 사진** — `Portfolio.showAvatar`(기본 꺼짐 — 카카오 가입이면 카카오 프로필 사진이 이미 들어 있어 작가가 고를 때만). 켜고 사진이 있으면 `HomepageView` 머리말에서 **이름 위 원**,
      그때 이름·한 줄 소개를 한 단계 줄인다. 편집은 [꾸미기]의 '첫 화면'(2026-11-14 [소개] 맨 위에서 옮겼다, 사진 올리기는 즉시 · 보이기는 [저장]), 여기서 사진을 올리면 보이기가 켜진다. 사진은 마이페이지 프로필 사진과 **같은 사진**(`User.avatar`, PDF 프로필 사진도 같다).
      ⚠️ `PUT /portfolio` 는 `showAvatar` 를 **보냈을 때만** 바꾼다(showPrice·designConfig 와 같은 방식). 프로필 사진은 원형으로 자른다(object-cover) — 작품이 아니라 괜찮다(규칙 18 은 작품).
    - **포스터는 등록 창에서도 자르지 않는다** — `HeroImageEdit fit="contain"`(목록 카드와 같은 모양: 남는 자리는 같은 사진을 흐리게). 공모(갤러리·아트링크 주최)는 목록 카드 비율 210:297,
      전시 등록은 칸 모양(4:3) 그대로 contain. 예전엔 꽉 채우느라(object-cover) 포스터 위아래·옆이 잘려 보여 실제 모습과 달랐다.
    - **아트링크 주최 공모 등록도 갤러리 공모 등록과 같은 틀**(같은 날 사용자 지적 — "갤러리 것은 딱 좋은데 admin 주최 공모 등록은 이렇게 안 돼 있다"):
      번호 구역 [진행 범위 · 운영 갤러리(선택) · 공고 내용 · 일정 · 추가 질문] · 왼쪽 포스터 · `FormField` 칸 이름과 설명 · 일정 달력(form 모양) · 한눈에 줄.
      예전 '상세 페이지 미리보기 카드'(EditableText·작은 칸)는 없앴다. 다른 점은 운영 갤러리(여러 곳, `GalleryPicker bare`) · 승인 없이 바로 게시 · 약관 없음뿐.
    - **공모 등록 폼(두 곳)의 안내 글자를 뺐다**(같은 날 사용자 요청) — 포스터 아래 · 모집 작가 수 · '공고 내용' 구역 설명 · 일정 칸마다의 설명 · '추가 질문' 구역 설명 · 공모 소개의 서식 안내.
      첨부파일은 `첨부 가능 형식: …` 한 줄, 맨 아래는 "등록을 요청하면 관리자가 확인 후 모집공고에 등록해요."(주최 공모는 "등록하면 바로 모집공고에 등록돼요.") 뿐이다.
      이유: 고를 수 없는 날짜는 달력이 막고 순서가 틀리면 저장에서 알린다 — 칸마다 설명을 적을 필요가 없다. 되살리지 말 것.
    - **홈페이지 주인의 [수정] 은 머리말 오른쪽 위**(`HomepageView ownerAction`) — 액션 줄(공유·QR)에 섞여 있을 땐 휴대폰에서 인스타 바로 밑에 붙어 어색했다.
      ⚠️ 2026-11-14 부터는 **사이트 머리(`SiteHeader`) 오른쪽**의 테두리 [수정](`OwnerLink`) 하나다(규칙 82). `HomepageView` 의 `ownerAction` 자리는 남아 있지만 공개 페이지는 넘기지 않는다.
      머리말을 두 칸 격자로 — 휴대폰은 이름 줄 오른쪽 위, PC 는 오른쪽 칸 맨 위(액션 줄은 그 아래 바닥). 한 요소로만 그린다(두 벌이면 같은 링크가 둘).
    - ⚠️ 개발 서버를 띄워 둔 채 `git stash` 하지 말 것 — tsx watch 가 옛 파일로 다시 읽고 pop 을 놓쳐 **옛 코드로 응답**했다(2026-10-28, E2E 가 잡았다).
    - 회귀: frontend `scheduleCalendar.test.ts`(24 — 날짜 계산·고를 수 있는 날·다음 칸·비우기·서버 규칙과 같음·소스 가드) · backend `homepage-avatar.test.ts`(4) ·
      e2e `77-schedule-and-avatar.spec.ts`(3 — PC 달력 흐름 · 휴대폰 창이 탭바에 안 가림 · 프로필 사진 켜고 끄기) · `15`·`51`·`70` 은 `pickSchedule` 로 바꿨다 ·
      하니스 `scratchpad/schedule-picker/shot.js`(크롬·`ENGINE=webkit`, 데모 5183 전용).

78. **1:1 문의 알림** (2026-10-31 사용자 요청) — 새 문의는 **관리자 전원**에게(`INQUIRY_NEW`, 탈퇴한 관리자 제외), 답변은 **작성자**에게(`INQUIRY_REPLY`, 작가·갤러리·일반 모두). 벨(사이트 안 알림)만이고 메일은 보내지 않는다.
    - 링크는 둘 다 `lib/notifyLinks.ts inquiryLink` → `/support?inquiry=<id>` — `InquirySection` 이 그 문의를 펼치고 그 자리로 내려간다. 그냥 `/support` 면 FAQ 부터 뜨고 문의를 다시 찾아 눌러야 했다. 값 이름은 서버·화면이 같아야 한다(`notify-links.test.ts` 가 소스로 대조).
    - ⚠️⚠️ **목록 캐시(5분)로 열지 말 것** — `fetchQuery({ staleTime: 0 })` 로 새로 받아서 연다. 답변 알림을 눌렀는데 '대기중'이 뜨고, 관리자에겐 새 문의가 목록에 없다(e2e `78` B 가 이 결함을 잡는 것을 일부러 망가뜨려 확인했다).
    - ⚠️ 연 뒤 **주소에서 값을 뗀다** — 남겨 두면 접고 같은 알림을 다시 눌러도 주소가 그대로라 안 열린다. 남의 문의 번호면 열지 않고 값만 뗀다. '답변완료'를 보던 관리자는 전체로 돌아간다. FAQ 가 늦게 뜨면 아래로 밀리므로 FAQ 도 기다린 뒤 내려간다.
    - 답변을 고치면 '수정되었습니다' 로 알리고, 같은 글자로 다시 저장하면 알리지 않는다.
    - 회귀: backend `inquiry.test.ts` · `notify-links.test.ts` · e2e `78-inquiry-notifications.spec.ts`(4 — 벨을 눌러 어디에 도착하는가).

79. **안드로이드 앱 — 실서버를 그대로 띄우는 껍데기(Capacitor) + 푸시** (2026-11-09, 사용자 결정: 웹 그대로 · 알림만 추가 · 안드로이드 먼저. 계획·검증 `mobile/PLAN.md`)
    - **구조**: `mobile/`(Capacitor 8.6, appId `cc.artlink.app` — 바꾸지 말 것: 스토어·App Links·FCM 이 이 값을 쓴다)의 WebView 가 `https://artlink.cc` 를 그대로 연다(`server.url`).
      **웹을 배포하면 앱도 바뀐다**(스토어 재심사 없음). 개발은 `bash mobile/scripts/emu.sh dev`(adb reverse 5173 + 앱이 `http://localhost:5173` 을 보게 sync·빌드·설치).
      ⚠️ 실서버 주소로 sync 한 앱을 열면 [통계] 비회원 둘러보기에 방문이 남는다 — 확인은 dev 로. 출시 빌드 전에는 기본값으로 다시 `npm run sync`(`scripts/post-sync.mjs` 가 경고).
    - **환경**: 이 PC 는 Windows 10 이라 WSL2 에 가상화(/dev/kvm)가 없다 → **에뮬레이터는 윈도우 쪽**(`C:\Android\Sdk`, AVD `ArtLink_Pixel7` = Android 15 Play 이미지), **빌드는 WSL**
      (`. mobile/scripts/env.sh` — JDK 21 `~/.local/jdk` · SDK `~/Android/Sdk` · Node 22). 설치는 **윈도우 adb**(`emu.sh` — 리눅스 adb·`gradlew installDebug` 로는 에뮬레이터가 안 보인다).
      확인 도구 `emu.sh`: `shot`·`dump`·`tapon "<글자>"`·`has`·`top`·`pageurl`·`js "<식>"`(디버그 빌드 WebView 에서 JS — DevTools 를 윈도우 PowerShell 로 붙인다, `scripts/cdp.ps1` 은 **UTF-8 BOM** 필수).
    - **앱 안에서만 다른 일은 `frontend/src/lib/native.ts` 한 곳** — 판정 `isNativeApp()`(브리지가 심는 `window.Capacitor.isNativePlatform()`). `@capacitor/*` 는 거기서만 **동적 import**
      (화면이 직접 부르면 `native.test.ts` 가 막는다 · 브라우저 번들은 `capacitor-*` 청크를 안 받는다 — ⚠️ `manualChunks` 로 묶지 말 것: `__vitePreload` 가 끌려가 모든 화면이 그 청크를 받았다).
      JS 플러그인 버전은 `mobile/package.json` 과 **같아야 한다**(같은 테스트가 대조) — 사용자 폰의 네이티브에 없는 메서드를 부르면 실패한다. 새 네이티브 기능은 `shellInfo().versionCode` 로 가를 것(웹은 매일 바뀌어도 폰의 앱은 그대로다).
      - **내려받기** — WebView 는 `<a download>` 를 무시한다(눌러도 아무 일 없음). 모든 파일은 `triggerDownload`(`lib/operationPdf.ts`) 한 곳을 지나고 앱이면 `saveFile` → 캐시 폴더에 1MB 씩 쓰고 **안드로이드 공유 창**.
        ⚠️ 화면에 `a.download = …` 를 새로 만들지 말 것(테스트가 막는다) · pptxgenjs `writeFile` 도 스스로 `<a download>` 를 누른다 → `write({outputType:'blob'})` + triggerDownload.
        지난 파일은 페이지를 열 때 **한 시간 지난 것만** 지운다(통째로 지우면 새로고침이 공유 중인 파일을 지운다).
      - **링크 공유** — WebView 에는 `navigator.share` 가 없다 → `shareLinkNative`(작가 홈페이지 [공유] · 작품 창 [공유]).
      - **뒤로가기** — 떠 있는 창(`[role="dialog"]`·`[aria-modal="true"]`, 그려진 것)이 있으면 그 창에 **Esc 만** 보낸다 · 없으면 이전 화면 · 첫 화면이면 앱을 내린다(종료 아님).
        ⚠️ 새 창을 만들면 `role="dialog" aria-modal="true"` 와 Esc 닫기를 달 것 — 안 달면 앱 뒤로가기가 창 대신 화면을 넘긴다(사진 크게 보기·작품 보기·초대 창에 이번에 달았다).
        창이 아닌 떠 있는 것(메뉴)은 **Esc 로 닫히는 것만 `data-back-closes`** 를 단다(`MenuButton`, 2026-11-21 — 메뉴를 연 채 뒤로 키가 화면을 떠났다). `role="menu"` 를 통째로 넣지 말 것 —
        Esc 를 안 듣는 메뉴가 열려 있으면 뒤로 키가 아무 일도 안 하게 된다. 지금은 `role="menu"` 가 **전부** Esc 로 닫히고 표시를 단다(MenuButton · 커뮤니티 글쓰기 [⋯]·[+]·문단 종류 ·
        ArtTalk [+] 첨부 — 2026-11-21) — `native.test.ts` 가 소스의 모든 `role="menu"` 를 훑어 막는다. 새 메뉴는 `useEscapeKey` + `data-back-closes`.
      - **ArtLook**(번들 밖 `ui.js`)은 브리지의 `nativePromise` 로 같은 Filesystem·Share 를 부른다. ⚠️⚠️ **플러그인은 최상위 창(main frame)에서 부른 것만 받는다** — iframe 의 자기 브리지로 부르면
        "Plugin execution is allowed in Main Frame only" 로 버려지고 Promise 가 영영 안 끝난다(브리지는 iframe 에도 심기므로 '있다'만 보고 쓰면 눌러도 아무 일이 없다) → `window.top.Capacitor`.
      - ⚠️⚠️ **플러그인 객체(Proxy)를 Promise 로 그대로 돌려주지 말 것** — 아무 속성에나 메서드로 답해 `then` 이 있는 것처럼 보이고, Promise 가 그걸 불러 네이티브에 `then()` 을 보낸다
        ("ArtLinkShell.then() is not implemented" — 그래서 푸시 등록이 늘 실패했다). `{ plugin }` 으로 감싼다.
    - **앱 전용 플러그인 `ArtLinkShell`**(`mobile/android/…/ArtLinkShellPlugin.java`, MainActivity 가 `super.onCreate` 전에 등록): `info()` = 판·**push(이 앱에 google-services.json 이 들었나)** ·
      `intent://`(카카오톡으로 로그인 등) 처리 · WebView 내려받기(첨부 파일·포트폴리오 파일)를 시스템 '열기'로. ⚠️ push=false 인 앱에서 `PushNotifications.register()` 를 부르면 **앱이 죽는다**(플러그인이 예외를 안 잡는다).
    - **푸시**: 보내는 곳은 `backend/src/lib/push.ts` 하나 — 벨 알림(Notification) 쓰기를 Prisma 미들웨어 갈고리(`lib/prisma.ts setNotificationHook`)가 보고 보낸다. **알림을 만드는 34곳은 그대로**.
      create·createMany 는 보내고, update 는 message 를 고친 `REPUSH_TYPES`(대화방 새 메시지·대신 입력)만 다시 울린다 — 좋아요 합산·읽음은 안 울린다. 같은 방은 서랍에서 하나로(tag = refKey).
      ⚠️ 미들웨어는 **클라이언트당 한 번만** 걸고 함수는 자리에 꽂는다(테스트가 클라이언트를 globalThis 로 같이 써서 파일마다 걸면 옛 모듈을 붙잡은 것이 쌓인다).
      기기 토큰 `PushToken`(마이그레이션 `20261109120000_push_token`) · `PUT /api/push/tokens`(로그인, upsert) · `DELETE /api/push/tokens`(**인증 없이 — 토큰이 곧 자격**: 만료로 자동 로그아웃돼도 지워져야 한다).
      FCM 이 '등록 해제'라고 한 토큰만 지운다(⚠️ `invalid-argument` 로 지우지 말 것 — 우리 메시지가 틀려도 그 코드가 와서 모든 토큰이 지워진다). 탈퇴하면 토큰도 지운다.
      권한은 **로그인한 뒤 이 기기에서 처음 한 번**만 묻는다. 꺼짐: `FIREBASE_SERVICE_ACCOUNT` 없음 또는 `PUSH=off`(테스트는 `setup-push.ts` 가 끈다).
    - **App Links**: `/.well-known/assetlinks.json`(`lib/assetLinks.ts`, `ANDROID_CERT_SHA256` — 없으면 404) + 매니페스트 intent-filter. ⚠️ 경로를 '/' 전체로 열지 말 것 — `/auth/*` 를 앱이 받으면
      휴대폰 크롬에서 카카오 로그인하던 사람의 콜백이 앱으로 넘어가 로그인이 끊기고(state 는 크롬에 있다, 규칙 64), 파일 주소를 받으면 WebView 가 못 연다. '내용' 화면만(`/@`·`/exhibitions`·`/join/`…).
    - ⚠️ `allowNavigation` 에 넣은 주소는 WebView 안에서 열릴 뿐 아니라 **앱의 네이티브 통로(androidBridge)도 받는다**(Capacitor `allowedOriginRules`) — 카카오 로그인에 실제로 거치는 곳만
      (`kauth.kakao.com`·`accounts.kakao.com`·`logins.daum.net`). `*.kakao.com` 으로 넓히지 말 것(테스트가 막는다). 그 밖의 주소는 시스템(브라우저·앱)으로 나간다.
    - 앱 테마는 **밝은 것으로 고정**(`styles.xml`) — DayNight 면 다크 모드 기기에서 상태표시줄 자리가 검고 WebView 가 우리 화면을 자동으로 어둡게 바꿀 수 있다.
    - ⚠️ **알림을 눌러 들어온 화면에는 팝업을 띄우지 않는다**(`lib/popupHold.ts`, 2026-11-11) — 꺼진 앱을 알림으로 켜면 '하루 첫 방문'이라 소개 팝업(규칙 73)이
      그 문의를 덮었다. 그 화면에 있는 동안 소개·홈페이지 팝업(규칙 51)이 기다리고, 떠나면 원래대로 뜬다(답한 것으로 적지 않는다). 새 팝업을 만들면 `popupsHeldAt` 을 볼 것.
    - ⚠️ **딥링크 스크롤은 `lib/scrollToTarget.ts`** — 크롬 124 WebView(에뮬레이터 실측)는 `overflow:hidden` 요소의 `scroll-margin-top` 을 무시해 `scrollIntoView` 가 맨 위에 붙인다
      (문의 제목이 상단바 뒤로 숨었다). 기기의 WebView 판은 제각각이고 옛 휴대폰 크롬도 같다 — 그런 요소로 데려갈 땐 여백을 직접 계산하는 이 함수를 쓸 것.
    - Firebase 프로젝트 `artlink-56a2b`(2026-11-11 연결, FCM 실제 수신 확인). 키 파일은 저장소 밖 `~/firebase/` · 로컬은 `backend/.env` 의 `FIREBASE_SERVICE_ACCOUNT`(base64).
      ⚠️ 시험할 때 앱을 `am force-stop` 하지 말 것 — 강제 중지된 앱엔 FCM 이 안 온다(안드로이드 규칙). 백그라운드에서 `am kill`.
    - **대화 푸시는 카카오톡처럼**(`lib/push.ts chatStyle`, 2026-11-11) — 제목 = 보낸 사람(갠톡)·방 이름(단톡), 본문 = 메시지(단톡은 '보낸 사람: 메시지'). 벨 목록 글('○○님의 새 메시지: …')을
      그대로 보내면 이름이 길 때 정작 메시지가 잘렸다. 글 모양은 `lib/chat.ts chatNoticeMessage`/`splitChatNotice` 한 쌍 — 한쪽만 바꾸지 말 것.
    - **앱을 보고 있을 때 온 알림 = 위쪽 배너**(`lib/pushBanner.ts` + `components/shared/PushBanner.tsx`, Layout 에 한 번) — 안드로이드는 앱이 앞이면 서랍에 안 띄운다.
      그 화면(그 대화방·대화 목록)을 보고 있으면 조용히, 아니면 배너(누르면 그 화면, 4.5초). 시스템 알림으로 띄우는 `presentationOptions` 는 쓰지 않는다 — 보고 있는 방의 메시지에도 울린다.
      대화 알림이 오면 열린 방도 곧바로 다시 받는다(`pokeChat(chatId)` — 방은 쿼리 캐시가 아니라 `useChatRoom` 상태라 이벤트로 알린다, 2026-11-19).
    - 알림 채널(`artlink`)은 **중요도 높음(화면 위 팝업) + 진동**. ⚠️ 채널 설정은 한 번 만들어지면 앱이 못 바꾼다 — 출시 뒤에 바꾸려면 채널 id 를 새로 써야 한다(서버 `PUSH_CHANNEL_ID`·매니페스트·native.ts 세 곳).
    - **알림 제목은 종류별**(`lib/push.ts PUSH_TITLES` — '문의 답변' · 'ArtTalk' · '새 지원·참여' …, 2026-11-11 사용자 결정). 늘 'ArtLink' 면 알림 머리의 앱 이름과 겹쳤다.
      ⚠️ 새 알림 종류를 만들면 거기에도 넣을 것(빠지면 'ArtLink', `push.test.ts` 가 소스의 `type: '…'` 를 훑어 막는다). 본문과 같은 말이 겹치지 않게 고를 것.
    - ⚠️ **바깥 사이트의 HTTP 오류 페이지는 가리지 않는다**(`ArtLinkShellPlugin` 의 WebViewClient, 2026-11-11). Capacitor 는 화면이 4xx·5xx 를 받으면 **어느 사이트든** 오류 화면으로
      바꿔, 카카오 로그인의 KOE 안내(400)가 '아트링크에 연결하지 못했어요'로 덮였다. 우리 서버의 오류(배포 중 502 등)만 오류 화면으로 바꾼다.
    - ⚠️ **개발 앱(`emu.sh dev`)의 카카오 로그인은 KOE006** — 돌아올 주소가 `http://localhost:5173/auth/kakao/callback` 인데 카카오 앱에 등록돼 있지 않다(PC 브라우저 로컬도 같다).
      실서버 앱은 `https://artlink.cc/auth/kakao/callback`(등록됨)이라 해당 없다. 로컬에서 보려면 카카오 개발자 콘솔에 그 주소를 등록할 것.
    - **앱 카카오 로그인 = 카카오 SDK**(2026-11-11 실기기) — 앱 안 웹 화면(WebView)에서는 카카오 웹 로그인이 카카오톡으로 넘어갔다 돌아올 수 없어 이메일·비밀번호만 보였다.
      `[카카오로 …]` 버튼(`KakaoLoginButton`)이 앱이면 `ArtLinkShell.kakaoLogin()`(카카오톡 → 없거나 실패하면 카카오 계정 화면, `com.kakao.sdk:v2-user:2.26.0`) → 접근 토큰을
      콜백 화면(`/auth/kakao/callback`, location.state)으로 넘기고 → `POST /api/auth/kakao/native` → 그 뒤는 웹과 같다(가입 정보 입력·로그인 뒤 갈 곳).
      ⚠️⚠️ 서버는 **`access_token_info.app_id` = `KAKAO_APP_ID`** 를 먼저 본다 — 안 보면 다른 앱이 받은 카카오 토큰으로 남의 계정에 로그인된다(토큰 바꿔치기).
      `KAKAO_APP_ID` 가 없으면 503. 옛 앱(`info().kakao` 없음)·브라우저는 예전 웹 로그인 그대로.
      카카오 콘솔: 안드로이드 플랫폼(패키지 `cc.artlink.app` + 키 해시 — 디버그 서명 `HQ27Hdt4XP6/RjNyIT68LrfBE6Q=`, **Play 출시 땐 Play 앱 서명 키의 해시도 추가**). 네이티브 앱 키는 `app/build.gradle` 한 곳(비밀 아님).
    - 로컬에서 실서버 복제본으로 앱을 볼 땐 `.env` 를 바꾸지 말고 `DATABASE_URL=…/artlink_prod npm run dev` 로 띄울 것(E2E 가 `.env` 의 DB 를 지운다). 거기서는 개발자 로그인 버튼이
      **실제 가입자로 바꿔 들어갈 수 있다** — 점검 계정(`backend/scripts/seed-audit-chat.ts`, '점검' 작가 둘 + 대화방)을 쓸 것.
    - 회귀: backend `kakao-login.test.ts`(6) · `push.test.ts`(19) · `chat-mute.test.ts`(3) · `asset-links.test.ts`(4) · frontend `native.test.ts`(29) · `pushBanner.test.ts`(7) · `popupHold.test.ts`(10) · `scrollToTarget.test.ts`(3). 에뮬레이터 실측 체크리스트는 `mobile/PLAN.md` §3 WP1·WP3, 결과는 §6.
      개인정보처리방침에 '앱 알림 기기 토큰'(1항 수집 · 3항 보관)과 Firebase Cloud Messaging(4항 위탁)을 적었다 — 최종 수정일 2026-11-11(앱 브랜치를 실서버에 배포한 날).

80. **커뮤니티 블로그형 글쓰기 — 글 문서 · 탭이 곧 칼럼 · 자동 저장** (2026-11-13, 사용자 결정: 칼럼을 따로 만들지 않고 **커뮤니티 글쓰기 전체**를 이 도구로 · 칼럼은 **탭** · 커뮤니티 화면도 다시. 기록 `scratchpad/column-editor/PLAN.md`)
    - **글 본문은 문서 JSON**(`Post.doc`, TipTap/ProseMirror) — 서버 `lib/postDoc.ts sanitizePostDoc` 허용 목록을 거친다(등록 `publish` = 모르는 노드·바깥 사진·올리는 중 사진이면 **400** / 자동 저장 `draft` = 조용히 버리고 저장). 사진은 `ownFileUrl`, 링크는 http·https·mailto·같은 사이트, 유튜브 id 11자.
      `body`(글만)·`images`(사진 순서)·`excerpt`(목록 요약 = 맨 바깥 **문단만** — 소제목·목록이 문장 사이에 끼지 않게, `postDocLede`)를 서버가 뽑아 둔다 — 멘션·검색·공유 미리보기·옛 화면이 그대로 돈다.
      ⚠️ 노드·서식 목록은 서버 `lib/postDoc.ts` ↔ 화면 `lib/postDoc.ts` **거울**이다(프론트 테스트가 대조). 한쪽에만 더하면 쓴 것이 등록에서 400 이거나 올린 뒤 사라진다. 읽는 화면(`PostBody`)도 모든 노드에 `case` 가 있어야 한다(`communityEditorScreens.test.ts`).
      ⚠️ `doc` 이 없는 옛 글은 DB 를 고치지 않는다 — 읽을 때 `body`+`images` 로 그리고(`legacyToPostDoc`), 고치면 새 형식. **문서 글을 옛 형식(body 만)으로 고치면 409**(읽는 화면은 문서를 그려서 고친 게 아무 데도 안 보인다 — 배포 직후 옛 화면만 이 길로 온다).
    - **읽는 화면은 편집기를 받지 않는다** — `components/post/PostBody.tsx` 가 JSON 을 React 요소로 그린다(`dangerouslySetInnerHTML` 없음). 편집기는 `/community/write`·`/community/:id/edit` 에서만 lazy. 같은 클래스(`.post-body`, index.css)를 편집기와 함께 써서 쓰는 모양 = 보이는 모양.
      ⚠️⚠️ **편집기 엔진 청크는 PWA 미리받기에서 뺀다** — 커뮤니티 편집기와 서식 있는 소개(`RichTextEditor`)가 엔진을 나눠 쓰면서 Rollup 이 `index-*.js`(410KB)라는 공용 청크로 떼어 냈고, 그 이름이 `globIgnores` 에 안 걸려 **모든 설치자가 받을 뻔했다**. `vite.config.ts chunkFileNames` 가 `@tiptap/core` 든 청크에 `tiptap-` 을 붙이고 `globIgnores` 가 뺀다(가드 테스트 있음). 편집기를 쓰는 새 화면을 만들면 빌드 뒤 `dist/sw.js` 에 엔진 청크가 없는지 볼 것.
    - **글쓰기 화면은 Layout 밖**(상단바·하단 탭바·소개/홈페이지 팝업·앱 알림 배너 없음 — 휴대폰 도구 막대가 `visualViewport` 로 자판 바로 위). Layout 안으로 되돌리지 말 것.
    - **탭이 곧 종류** — `PostCategory.writePolicy: all | writers | admin`(옛 `writeAdminOnly` 는 `admin` 과 같이 맞춰 둔다 — 배포 중 옛 화면) · `layout: list | card` · `allowAnonymous`(막힌 탭에 익명이면 **400**, 말없이 실명으로 바꾸지 않는다) · `description`.
      판정은 `lib/communityAccess.ts writeBlockReason` **하나**를 등록·탭 목록 `canWrite`·글쓰기 화면이 같이 쓴다. 고칠 때 탭을 안 옮기면 필진에서 빠져도 내 글은 고친다.
      **필진**(`CommunityWriter`) = 필진 탭에 쓸 수 있는 회원(역할 무관) — 관리자가 [탭 관리 → 필진]에서 넣고 뺀다(넣으면 `COMMUNITY_WRITER` 알림 한 번, 규칙 46 방식).
      **필진 탭의 실명 글**만 처음 올릴 때 이웃에게 `POST_NEW`(익명·자유 탭·고쳐 올림은 안 보낸다). 칼럼 탭은 '필진만 · 카드 · 익명 끔'으로 만든다.
    - **작업본(`PostDraft`) — 본인만, 공개 응답에 절대 섞지 않는다.** 자동 저장 `PUT /community/drafts/:id {baseRev}` 는 rev 가 맞을 때만(`updateMany` 한 번이 판정, 규칙 46) — 아니면 **409** → 화면이 "다른 곳에서 고친 내용이 있어요 [그 내용 불러오기 / 지금 내용으로 덮어쓰기]". 말없이 덮어쓰지 말 것.
      새 글 작업본은 30개(`withKeyLock`) · 고치기 작업본은 글당 하나(동시에 열어도 P2002 → 먼저 만든 것) · 올리면 그 작업본을 지운다.
      화면은 `lib/postAutosave.ts`(2초 쉬면·최대 10초 · 한 번에 하나 · 5/10/30/60초 재시도) + 이 기기 보관(`postBackup.ts`, 서버보다 새로우면 [이어서 쓰기]).
      ⚠️ 쓰는 중에 **로그인이 풀려도 로그아웃시키지 않는다**(`skipAuthLogout` — 401 이면 "다시 로그인해 주세요"), **새 버전 배포의 자동 새로고침도 미룬다**(`swUpdate holdReload` → "저장하고 새로고침"). 둘 다 쓰던 글을 날리는 길이었다.
      자동 저장 PUT 은 전역 요청 한도(300/15분)에서 빼고 따로 600/15분(`isDraftSaveRequest`) — 긴 글 하나로 15분 한도를 다 쓴다.
    - **글 사진** `POST /api/upload/post-image` → `{url,width,height}` · t240·t800·**t1280**(큰 화면용)을 응답 전에 만든다 · `PostAsset` 에 올린 사람을 적는다. 치수·큰 썸네일 여부는 그 기록이 이긴다(`applyAssetInfo` — 화면이 보낸 값을 믿지 않는다).
      ⚠️ **글을 지우거나 사진을 빼도 남의 파일을 지우지 않는다** — `lib/postAssets.ts cleanupPostImages` 는 **그 글쓴이가 글쓰기로 올린 것** 가운데 **어느 글·작업본도 안 쓰는 것**만 지운다(`images` 를 그대로 지우면 API 로 남의 작품 주소를 넣은 글 하나로 남의 파일이 지워진다). 버려진 사진은 3일 뒤(이 기기에만 있는 글이 들고 있을 수 있다) 한 시간에 한 번.
      `deleteUploadedFile` 은 썸네일 세 폴더(`ALL_THUMB_DIRS`)를 다 지운다.
    - 목록은 `rowSelect` 로 **문서 JSON 을 안 읽는다**(요약은 `excerpt`). 목록·이 탭의 다른 글·필진 띠에 `include` 를 되살리지 말 것.
    - 화면: 목록 `Community` 머리 · 글자 탭(`role=tab`, DESIGN.md — 알약 금지) · 탭 소개 · 필진의 새 글(필진 탭 실명 글 3, 1쪽에서만) · 최신/인기(`role=radio`) · 목록형/카드형 · 이번 주 인기글 · 휴대폰 떠 있는 [글쓰기]. 글 화면 = 경로(커뮤니티 / 탭) · 읽기 진행 막대(본문 기준) · 크게 보기 · 작성자 카드(이웃·홈페이지) · 이 탭의 다른 글. 새 글은 글 화면의 "글을 올렸어요 [공유]" 줄이 알린다(알림을 겹쳐 띄우지 않는다).
    - **2차(2026-11-13 로컬 확인 뒤 사용자 결정 여덟)**:
      ① **표지 고르기는 없다** — 목록 그림은 늘 **첫 사진**(서버가 정한다, `coverUrl` 칸·[표지로] 단추를 없앴다).
      ② **넘겨 보기는 한 장씩** — 칸 폭 100% + `scroll-snap-stop: always`, 오른쪽 위 '2 / 4'. 틀 비율은 모음에 하나(가장 세로로 긴 사진, [0.8, 1.91] — `lib/postLayout.ts slideFrameRatio`) · **화면 높이의 75% 를 넘지 않는다**(세로 모음이 넓은 화면에서 한 화면을 넘겨 번호·점이 안 보였다). 사진은 자르지 않는다(contain).
      ③ **[동영상]은 파일** — `POST /api/upload/post-video`(25MB = 대화 첨부와 같은 상한, 확장자·형식만 본다) · `PostAsset` 기록 · 문서 `video` 노드(`Post.videos`). 치수는 화면이 잰다(서버는 영상을 열지 않는다). 유튜브 주소 넣는 창은 없앴다 — **빈 줄에 유튜브 주소를 붙여 넣으면 그대로 들어간다**(옛 글의 `youtube` 노드도 그대로 그린다).
      ④ 인용 이름 — **인용구**(왼쪽 선) · **강조 문장**(가운데 큰 글). 노드 값은 그대로 `line`·`pull`. '크게 인용'으로 되돌리지 말 것(소스 가드).
      ⑤ **투표** — 문서 `poll` 노드(한 글에 하나 · 2~10 보기 · 단일/복수 · 마감 없음/1·3·7·14일) → `Post.poll` · 표는 `PostPollVote`(postId·userId·optionId unique). `POST/DELETE /community/:id/poll`(`withKeyLock` — 바꾸면 내 표를 갈아 끼운다).
         결과(표 수)는 **투표한 사람·글쓴이·관리자·마감 뒤**에만(`lib/postPoll.ts pollView` — 먼저 보면 쏠린다), 참여 인원은 누구에게나. 누가 무엇을 골랐는지는 아무에게도 안 보인다.
         ⚠️ **표가 생긴 투표는 질문·보기·복수 선택을 못 바꾼다(마감만)** — 고친 것이면 400. '고친 것'과 '빼고 새로 넣은 것'은 **보기 id 가 하나라도 겹치는가**로 가른다(`samePoll`, 서버·화면 같은 규칙) — 새로 넣은 투표는 받고 옛 표를 지운다(투표를 빼도 지운다). 화면은 고치는 작업본의 `pollLocked` 로 그 투표만 잠그고, 표가 모인 투표를 빼거나 바꿔 올릴 땐 묻는다. 복사해 붙여 넣어 투표가 둘이 되면 붙여 넣은 쪽을 뺀다(`transformPasted`).
      ⑥ **댓글 = 답글 한 단계** — `PostComment.parentId`(맨 위 댓글) · `replyToId`(답글의 답글이면 '○○님에게'). 받은 사람에게 `COMMENT_REPLY`, 글쓴이에게 `POST_COMMENT`(같은 사람이면 한 통) · 링크 `/community/:id?comment=<id>` → 그 댓글로 내려가 잠깐 표시하고 주소에서 뗀다. **댓글 @멘션은 없다**(사용자: "대신 대댓글이 멘션") — 본문의 멘션은 그대로.
         답글이 달린 댓글을 지우면 **'삭제된 댓글입니다' 자리만** 남는다(`deletedAt`, 글은 비운다) · 마지막 답글이 지워지면 자리도 치운다 · `commentCount` 는 실제로 바뀐 행 수만큼(규칙 46).
      ⑦ **이름·사진을 누르면 프로필 카드**(`components/post/ProfilePopover.tsx`) — 넓은 화면은 누른 자리 아래, 휴대폰은 아래에서 올라오는 시트. [홈페이지 보기](주 버튼) · [이웃 추가]. 메시지는 두지 않는다(갠톡 길목을 넓히지 않는다). 실명인 사람만 — 서버가 글 상세에 `profiles`(user id → 홈페이지·한 줄 소개)를 싣는다.
         ⚠️ 이름 단추를 렌더 함수 안에서 컴포넌트로 만들지 말 것 — 다시 그릴 때마다 단추가 새로 생겨 카드가 떨어진 자리에 뜬다(`PersonName`/`PersonFace` 는 파일 맨 위, 소스 가드).
      ⑧ **목록은 페이지 번호**(20개/쪽, `?page=`, `components/shared/Pagination.tsx` + `lib/pagination.ts`) — [더 보기]·무한 쿼리를 되살리지 말 것. 탭·정렬·필터를 바꾸면 1쪽부터, 쪽을 넘기면 기록이 남는다(뒤로 가기 = 앞 쪽). 넘기는 동안 앞 쪽을 흐리게 둔다(`keepPreviousData`).
         ⚠️ 목록 맨 위로는 **새 쪽이 그려진 뒤**(`useLayoutEffect`) **즉시(instant)** — 2쪽부터 '필진의 새 글' 띠가 빠지고, 부드럽게 옮기는 사이 새 쪽이 와서 문서가 짧아지면 사파리가 애니메이션을 멈춰 목록 위를 152px 지나쳤다.
      ⑨ **글 좋아요 알림**(`POST_LIKE`, 2026-11-14 사용자 결정 — 그 전엔 좋아요 알림이 없었다) — 작품 좋아요(`ARTWORK_LIKE`)와 같은 방식으로 **글마다 한 줄로 합친다**:
         24시간 안에 그 글의 안 읽은 좋아요 알림이 있으면 새로 쌓지 않고 문구·시각만 고친다("○○님 외 N명이 내 글을 좋아해요: 제목", 링크는 그 글). 앱 푸시는 처음 만들 때만(합산 갱신은 `updateMany` 라 안 울린다).
         내 글에 내가 누른 것·끈 것은 알리지 않는다 · 이번 요청이 **실제로 켰을 때만**(`createMany().count`). ⚠️ '고쳐 쓸 줄이 없으면 만든다'는 글마다 `withKeyLock(LOCK_NS.postLikeNotes)` 로 줄 세운다 —
         `refKey` 가 unique 가 아니라 동시에 누르면 두 줄이 됐다(테스트로 재현). 그래서 이 알림은 트랜잭션 안에서 만든다 — **잠금 안의 마지막 쿼리**로 둘 것(lib/push.ts 주석).
         댓글 알림(`POST_COMMENT` 글쓴이 · `COMMENT_REPLY` 답글 받은 사람, 같은 사람이면 한 통)은 2차 ⑥ 그대로. 데모 데이터의 댓글·좋아요는 DB 에 바로 넣어 알림이 없다 — 확인은 다른 데모 계정으로 직접 눌러 볼 것.
    - 확인용 데이터: `cd backend && DATABASE_URL=<로컬 DB> npx tsx scripts/seed-community-demo.ts`(가상 필진·회원 `@community-demo.example.com` · 탭 · 글 23(투표 2 — 하나는 마감 · 동영상 1 · 넘겨 보기 1) · 댓글·답글·지운 자리 · 좋아요 · 쓰던 글, **실제 API 로 올린다 — 백엔드를 같은 DB 로 띄울 것**, `--clean`).
      사진은 `node scratchpad/community-editor/demo-media.mjs`(ArtLook 렌더, git 제외), 동영상은 `python3 scratchpad/community-editor/demo-video.py`(그 렌더를 천천히 당겨 보는 7초 WebM — 이 PC 엔 ffmpeg 가 없어 **Playwright 가 함께 받는 ffmpeg**(VP8·webm 만, 입력은 `pipe:0`)로 굽는다).
      하니스 `scratchpad/community-editor/`: `smoke.js`(쓰기→사진→자동 저장→새로고침→등록 — ⚠️ 데모 DB 전용, id 1 로 쓴다) · `look.js`(목록·글 화면) · `look-editor.js`(필진·회원·운영으로 글쓰기·탭 관리) ·
      **`look2.js`**(2차: 넘겨 보기·동영상·투표·답글·지운 자리·프로필 카드·?comment=·페이지 번호, 크롬·사파리 엔진 × PC·휴대폰) · **`editor2.js`**(도구 막대 → 투표·동영상·강조 문장 → 미리보기 → 등록 → 표가 생기면 잠금). 둘 다 가상 데모 계정만 쓰고 만든 것을 지운다.
    - ⚠️ 헤드리스는 진짜 휴대폰 자판을 못 띄운다 — 자판 위 도구 막대·한글 조합 중 사진 넣기는 에뮬레이터(`emu.sh dev`)·실기기로 볼 것(아직 안 봤다).
      ⚠️ **이 PC 의 sudo 없는 WebKit 은 미디어 백엔드(GStreamer)가 없다** — `<video>` 가 든 페이지가 열리다 멈춘다(`canPlayType` 이 빈 값). 우리 코드가 아니다 — 하니스는 WebKit 에서 동영상 단계를 건너뛴다. 동영상은 크롬·실기기로 볼 것.
    - **글 탭 옮기기 — 관리자 · 글쓴이**(2026-11-21 사용자 결정, `PATCH /community/:id/category` · 글 화면 머리의 [탭 옮기기] → `components/post/MoveTabDialog.tsx`).
      실서버 글 3개가 탭 없이 남아 있었다 — 예전 글쓰기 화면의 탭 칸이 '탭 없음'으로 시작해서다(10-01·10-22·11-11·11-15 실서버 덤프 모두 null — 배포가 지운 게 아니다).
      관리자는 어느 탭으로든(숨긴·관리자 전용 포함) · 글쓴이는 **지금 새로 쓸 수 있는 탭**으로만(글쓰기와 같은 `writeBlockReason`, 403) · '탭 없음'으로는 못 옮긴다(같은 날 없앴다 — 기본 탭은 자유게시판) ·
      ⚠️ **익명 글은 익명을 받지 않는 탭으로 못 옮긴다 — 관리자도**(400, 익명을 벗기지 않는다 — 글쓴이는 고쳐서 익명을 끈 뒤 옮긴다) · 옮겨도 이웃 알림(`POST_NEW`)은 없다.
      창은 못 고르는 탭도 이유와 함께 남긴다(사라지면 '왜 없지'가 된다). 같은 날 Community 머리의 설명 문구('작가와 갤러리가 나누는 작업 이야기')를 뺐다.
      회귀 backend `community.test.ts`「탭 옮기기 — 관리자 · 글쓴이」(5) · frontend `communityEditorScreens.test.ts`「2026-11-21 — 목록 머리」.
    - 회귀: backend `postDoc.test.ts`(35) · `community-editor.test.ts`(54 — 동영상·투표·대댓글·프로필 포함) · `community.test.ts`(「내 글 좋아요 알림」 6 — 한 줄로 합치기·동시 누름) · `storage-delete.test.ts`(t1280) · frontend `postDoc.test.ts` · `postAutosave.test.ts` · `communityEditorScreens.test.ts`(39) · **`communityRound2.test.ts`**(13 — 페이지 번호·투표 도우미·동영상 한도 = 서버 업로드 한도·넘겨 보기 틀) · `swUpdate.test.ts`(미루기) ·
      e2e `79-community-editor.spec.ts`(8 — 필진 탭·자동 저장·두 곳에서 같은 글·고치기·읽는 화면 가벼움 · **F 동영상·투표 · G 답글·알림·지운 자리·프로필 카드 · H 페이지 번호**) · `36`·`38`·`39` 를 새 화면으로.

81. **ArtStory 홈 공개 — 블라인드 스토리 방식** (2026-11-14, 사용자 결정: 이웃이 아니어도 **모두의 소식을 홈에서** · 보기·올리기 모두 제품 수준 · 사용자가 보는 화면에 설명 문구를 두지 않는다.
    목업은 비공개 캔버스, 계획 `scratchpad/story-mock/PLAN.md`. 실서버 9월 말 복제본: 소식 0건·이웃 관계 7건 — 이웃 기반으로는 볼 게 없어 아무도 올리지 않았다)
    - **홈**(PC 는 ArtWorks 아래 — 2026-11-19 부터, 휴대폰·앱은 홈의 둘째 탭 [ArtStory] — '홈 레이아웃') `components/story/StoryRail.tsx` ← `GET /api/stories/public?rail=1` — 전체공개 · 안 내린 것 · 탈퇴 아님 · (로그인이면) 그만 본 사람·내가 신고한 소식 빼고,
      **한 사람당 가장 새 소식 하나**, 최대 12장. 세로 3:5 카드(`StoryCard` — 사진은 contain, 남는 자리는 같은 사진을 흐리게). 이 기기에서 본 소식은 뒤로(`orderRail` — **화면을 열 때 한 번 찍은 순서**, 보는 동안 자리가 바뀌면 닫았을 때 카드 자리가 어긋난다).
      휴대폰은 손가락으로 민다(두 장 반이 보인다) · **PC 는 스크롤바 없이 양옆 화살표로 네 장씩**(아래 스크롤바는 '여기가 끝'처럼 보였다 — 사용자 지적). 4장보다 적으면 맨 앞에 [소식 올리기] 칸. 실패하면 줄만 조용히 빠진다.
      머리 오른쪽은 [전체 보기] · **테두리 없는 [+] 아이콘**(`aria-label="소식 올리기"`) — 테두리 '올리기' 단추는 홈의 다른 칸 머리(회색 글자)와 결이 안 맞았다(사용자 지적). [ArtStory] 화면 머리도 같은 [+].
    - **보기 화면** `components/story/StoryViewer.tsx` — 홈·ArtStory 격자·하이라이트·[신고 관리]가 같이 쓴다(`HighlightViewer` 는 이걸 감싸 이름·관리 단추만 얹는다). 휴대폰은 화면 가득, PC 는 가운데 9:16 창 + 양옆 앞뒤 소식 미리보기·화살표, 댓글은 창 오른쪽 칸.
      ⚠️ 진행은 **CSS 애니메이션 하나**(`storyFill`, index.css) — 멈춤은 `animation-play-state`, 다음 칸은 `animationend`. 매 프레임 React 를 다시 그리지 말 것.
      사진 5초 · 글만 6.5초 · **글이 길면 더**(`slideDuration`, 사진 소식의 글은 첫 장에서만) · **사진을 다 받은 뒤부터** 센다(8초 넘으면 그냥 센다). 멈춤: 누르고 있을 때·댓글·메뉴·확인창·탭이 가려짐·'움직임 줄이기'(그땐 직접 넘긴다).
      짧게 누르기는 눈에 안 보이는 넓은 단추 [이전](왼쪽 1/3)·[다음]이 받는다(키보드·화면 낭독기도 같은 단추) · 밀기는 `readGesture`(옆 = 다음/앞 소식, 아래 = 닫기) — **민 뒤 따라오는 click 은 버린다**(`swallowClick`).
      좋아요 · 댓글(`StoryComments`, 멘션은 위로 여는 목록 `MentionSuggest placement="above"`) · 공유(앱 공유 창 → 휴대폰 웹 공유 → 주소 복사) · 이웃 추가 · [홈페이지](작가·갤러리만, 서버 `authorProfiles` 와 같은 주소) · 더 보기
      (남의 것: 링크 복사·그만 보기·신고 / 내 것: 하이라이트에 담기·공개 범위 바꾸기·삭제 / 관리자: 홈에서 내리기·되살리기·삭제). 끝까지 보면 '새 소식을 다 봤어요' + [소식 올리기].
      비회원은 보기만 — 좋아요·댓글·이웃·신고는 로그인 안내 창 → **그 소식으로 돌아온다**(`setPostLoginRedirect('/feed?story=')`). `role="dialog" aria-modal`(소개·홈페이지 팝업이 기다리고 앱 뒤로가기가 Esc 를 보낸다).
      ⚠️ 홈 첫 묶음에서 뺐다(`lazy` — 31KB). 줄이 그려지고 1.5초 뒤 미리 받는다. 되돌리지 말 것.
    - **올리기** — [+] 를 누르면 **곧바로** `/story/new`(`pages/StoryComposePage.tsx`, **Layout 밖**) — 사진/글을 먼저 고르는 창은 없앴다(2026-11-14 사용자 결정 "인스타처럼 한 페이지에서").
      한 페이지에서 다 한다: 들어오면 **색 바탕 위에 바로 글**(바탕색 여섯, PC 는 바로 커서 · 휴대폰은 자판이 [사진] 을 가리지 않게 누를 때까지) → 아래 [사진] 으로 사진을 넣으면 사진 소식
      (사진 줄 · 사진 아래 글 칸, 사진을 다 빼면 쓰던 글을 들고 색 바탕으로) → 맨 아래 [전체 공개 | 이웃 공개] · 오른쪽 위 [올리기]. PC 는 사진을 끌어다 놓아도 된다. 글자 수는 끝에 가까울 때만.
      **사진 위 글**(`Story.overlays` JSON `[{i,text,x,y,size,style}]`, 마이그레이션 `20261114130000_story_overlays`) — 사진 오른쪽 위 [Aa] → 글(80자)·꾸밈(글자만/검은 띠/흰 띠)·크기 →
      사진 위에 얹히고 **끌어서 옮긴다**(짧게 누르면 다시 고치는 창 · 키보드는 방향키). 사진 하나에 하나. **사진 원본은 그대로 두고 글을 따로 얹는다**(작품 사진에 글을 구워 넣지 않는다 — 글은 DOM 이라 화면 낭독기도 읽는다).
      ⚠️⚠️ 카드·보기 화면·올리기 화면이 **같은 부품** `components/story/StoryPhoto.tsx` 로 그린다 — 사진이 실제로 그려진 자리(`containBox`, contain)를 재서 그 안 비율 좌표로 얹고, 글자 크기는 사진 폭에 비례(`overlayFontPx`).
      그래야 148px 카드와 화면 가득한 보기 화면에서 같은 자리·같은 비율이다. 상자 전체 기준으로 얹으면 세로 사진 옆 빈 자리에 글이 뜬다.
      ⚠️ 고치는 창은 바깥 머리·아래 줄을 `invisible` 로 감춘다(반투명 창 뒤로 두 겹의 단추가 겹쳐 보였다) · 글 칸은 숨은 같은 글(span)이 크기를 정하는 inline-grid(띠가 글을 감싸 올린 뒤 모양과 같게).
      서버(`cleanOverlays`)는 사진 주소를 거르면서 **번호를 다시 매긴다**(걸러진 사진의 글은 버린다) · 위치는 0.05~0.95 · 같은 사진에 둘이면 하나.
      사진은 고르는 대로 올리고 칸마다 진행·실패·다시 시도, 다 올라가기 전엔 [올리기]가 잠긴다. 쓰던 것은 이 기기에(`lib/storyDraft.ts` — 계정별·7일·올라간 사진 주소·사진 위 글). 고친 채 닫으면 [버리기/계속 쓰기].
      미리보기(blob:) 주소는 **정말 떠났을 때만** 돌려준다(StrictMode 의 정리→다시 실행에서 돌려주면 미리보기가 깨진다). ArtLook [ArtStory에 올리기]도 여기로 온다(`COMPOSE_STATE_KEY` — 사진을 실은 채로).
      ⚠️ `useMention` 의 값은 **나눠 받는다**(`const { ref, onChange, … } = useMention(…)`) — 한 객체로 들고 다니면 React 컴파일러 린트가 ref 덩어리로 보고 렌더 중 접근으로 잡는다.
    - **서버**(`routes/story.ts`, 규칙 값은 `lib/storyRules.ts` ↔ 화면 `lib/story.ts` **거울** — 테스트가 대조한다): 기본 공개범위 **PUBLIC**(이미 있는 소식은 그대로 — 배포 전에 실서버 소식 수를 다시 셀 것) ·
      글만 소식 바탕색 이름 6개(`bg`, 색 값은 화면이 정한다) · **하루(24시간) 10개**(`withKeyLock(storyDaily)` — 동시에 보내도 넘지 않는다, 429) ·
      **신고**(`StoryReport`, 한 사람이 한 소식에 한 번, 내 것 불가, 신고하면 내 화면에서 곧바로 빠짐, 서로 다른 **3명이면 저절로 내림** — 관리자가 되살린 뒤(`reviewedAt`)의 신고만 센다, 내리기는 `hiddenAt: null` 조건 updateMany 하나가 판정해 알림이 한 번) ·
      **운영 내리기·되살리기**(`PATCH /:id/hidden`, 관리자 — 지우지 않고 가린다, 주인에게 알림) · **그만 보기**(`StoryMute`, 내 화면에서만) · **좋아요 알림 `STORY_LIKE`**(글 좋아요처럼 소식마다 한 줄, `withKeyLock(storyLikeNotes)`).
      ⚠️ 내린 소식은 주인·관리자 말고 **404** — 상세·댓글·좋아요·명단·신고·하이라이트(`visibleStory` 하나). 공개 응답에는 `hidden` 을 싣지 않는다(주인·관리자에게만).
      `GET /feed?scope=neighbors` = [이웃] 탭(나 빼고, 이웃 공개 포함) · 쿼리 없는 `?page=` 는 옛 화면(배포 사이) 용으로 남겼다 · 이어 받기는 **(시각, id)** 커서(id 만으로 자르면 옮겨 온 데이터에서 빠지거나 겹친다).
      ⚠️ `/public`·`/reports`·`/mutes` 를 `/:id` 보다 **위에** 둘 것(`/:id` 가 한 조각 주소를 다 잡는다).
      **공개 목록(`/public` — 홈 줄·[전체 보기])은 최근 `STORY_PUBLIC_DAYS`(30)일 안 소식만**(2026-11-14 사용자 결정 "너무 오래된 건 안 뜨게"). [이웃]·[내 소식]·하이라이트·`GET /:id`(링크)는 기간과 무관.
    - **[전체 보기] 순서는 무작위**(2026-11-14 사용자 결정 — "새로고침하면 안 본 스토리 랜덤 · 이미 본 건 후순위"): `GET /public?seed=&seen=&offset=` →
      ① 올린 지 하루 안 된 **내 소식**(최신순 — 올리고 돌아와 바로 보이게) ② **안 본** 남의 소식(시드로 섞음) ③ 본 소식·하루 지난 내 소식(최신순). 규칙은 `lib/storyOrder.ts` 하나.
      '본 소식'은 서버가 모른다 — 화면이 이 기기에서 본 id(`readSeenStories`, 최대 `STORY_SEEN_MAX` 400)를 보낸다. 시드·본 소식은 **열 때 한 번 찍고** 보는 동안엔 순서가 그대로다(본 소식은 다음 새로고침 때 뒤로).
      ⚠️ 배열을 통째로 섞지(Fisher–Yates) 말고 **소식마다 시드로 정한 값(`storyRank`)으로 정렬**할 것 — 통째로 섞으면 소식 하나가 빠질 때(보기 화면에서 신고·그만 보기 뒤 닫으면) 격자 전체가 뒤섞인다.
      화면(`FeedPage`)은 시드를 기록(location.key)마다 기억한다 — 앱 안에서 다른 화면에 갔다 뒤로 오면 같은 순서, 새로 들어오거나 [새로고침]·페이지 새로고침이면 새 순서. 쪽은 offset 으로 잇고 id 로 겹침을 거른다.
      시드 없이 부르면 예전처럼 최신순 + `?cursor=`(옛 화면·다른 쓰임).
    - **[ArtStory]**(`/feed`, **비회원도 열린다** — ProtectedRoute 아님) 탭 [전체 · 이웃 · 내 소식](이웃·내 소식은 로그인일 때만) · 세로 카드 격자 · 내리면 더 받기 · 알림·공유 링크 `/feed?story=<id>[&comment=<id>]` 는 그 소식부터 보기 화면(댓글이면 댓글 창을 연 채로), 닫으면 주소에서 뗀다.
      [내 소식] = 내 소식(내려간 소식·이웃 공개 표시) + 하이라이트 + '소식을 그만 본 사람'([다시 보기]). 옛 '피드 카드 목록 + 위쪽 글쓰기 칸'은 없앴다.
    - 공유 미리보기 `/feed?story=` (`seoMeta` 의 `story` — 전체공개·안 내린 소식만, 첫 사진). 관리자 [신고 관리] 탭 맨 위 `components/admin/StoryReportsSection.tsx`([확인할 것 / 처리한 것] · 문제없음 · 내리기 · 삭제).
    - ⚠️ **설명 문구를 두지 말 것**('누구나 올리고 모두가 봐요' 같은 — 사용자 지적). 문장은 눌렀는데 막혔을 때(로그인·실패)만. `story.test.ts` 가 소스를 훑어 막는다.
    - 확인용 데이터: `cd backend && DATABASE_URL=<로컬 DB> npx tsx scripts/seed-story-demo.ts`(가상 계정 `@community-demo.example.com` — 먼저 `seed-community-demo.ts` · 소식 17 · 좋아요·댓글 · 신고 2건 · 운영이 내린 1건, `--clean`).
      ⚠️ '신고 3명 → 저절로 내림'은 시드에서 만들지 않는다 — 복제본의 **실제 관리자 계정**에 알림이 쌓인다. 하니스 `scratchpad/artstory/look.js`(크롬·사파리 엔진 × 휴대폰·PC, 42·38 확인 —
      가운데 메뉴/하단 탭 · 홈 아래 칸(모집 중 공모는 가로채 넣어 본다 — 복제본은 9월 데이터라 0건) · 한 페이지 올리기 · 사진 위 글 끌어 옮기기 · 카드·보기 화면의 같은 글).
    - **안드로이드 앱(에뮬레이터, `emu.sh dev` — 앱이 개발 서버를 본다) 점검(2026-11-14)**: 홈 줄·보기 화면(저절로 넘김 · 누르기 · 좌우 밀기 · 뒤로가기로 닫힘) ·
      올리기(자판 위 바탕색·[사진] · 안드로이드 사진 선택 창 → 올라감 · 사진 위 글 · 손가락으로 끌기 · 누르면 고치기 · 뒤로가기 = 자판 → 창 순) · 홈 카드·보기 화면의 같은 자리 ·
      댓글(자판 위 입력칸 · 보내기 키) · 안드로이드 공유 창 · 하단 [ArtStory] 탭 · **푸시**(앱을 볼 땐 위쪽 배너 → 누르면 `/feed?story=&comment=` 댓글 창을 연 채로).
      ⚠️ 거기서 고친 것 둘: ①자판이 떠 있는 동안 하단 탭바 감추기(위 '하단 고정 탭바') ②꾸밈·크기·바탕색 단추는 **글 칸의 포커스를 뺏지 않는다**
      (`onPointerDown={keepFocus}` — 뺏으면 자판이 내려가 다시 칸을 눌러야 했다).
      알아 둘 것: 올리기 화면에서 안드로이드 뒤로가기는 묻지 않고 나간다(쓰던 것은 이 기기에 남아 다음 [+] 에 되살아난다) · 앱에서 보기 화면을 열면 위 상태 표시줄은 흰색 그대로다(앱 테마 — 바꾸려면 네이티브).
    - 아직 못 본 것: 실기기(아이폰 사파리의 밀기 · 실제 안드로이드 폰).
    - 회귀: backend `story-public.test.ts`(22 — 사진 위 글 2 포함) · `follow-story.test.ts` · `mention-highlight.test.ts` · frontend `story.test.ts`(21 — 넘김 시간·순서·손동작·쓰던 소식·소스 가드: 같은 사진 부품 · 곧바로 올리기 · [+] 아이콘 · 홈 아래 칸 흐름) ·
      `navLinks.test.ts`(ArtStory = 가운데 메뉴 · /feed 비회원 라우트) · `myPageMenu.test.ts`(역할 메뉴에 없다) · `artlookScreen.test.ts` ·
      e2e `80-artstory-home.spec.ts`(6 — 올리면 비회원 홈에도 → 저절로 넘김 · **한 페이지에서 사진 → 사진 위 글 → 끌어 옮기기 → 카드·보기 화면 같은 자리** · 비회원 좋아요 → 로그인 → 돌아옴 · 댓글 알림 링크 · 신고 셋 → 관리자 문제없음 · 그만 보기·이웃 공개) ·
      `30`(ArtStory 는 가운데 메뉴·하단 탭) · `37`·`50`·`69` D 를 새 화면으로.

82. **작가·갤러리 홈페이지 — '내 사이트' 모드 · 버튼 한 벌 · [소식] 탭 · 작품 페이지 · 문의** (2026-11-14, 사용자 결정: 통계는 빼고 · 이미 올린 작가들이 있으니 **지금 [꾸미기]와 엮어서** ·
    갤러리 PC 화면도 같이 · 웹의 [문의하기]·[이웃 추가]·[공유]가 **튄다·일관성 없다** · §9 확인 사항은 계획서 기본안대로. 계획 `scratchpad/homepage-product/PLAN.md`)
    - **원칙**: 틀(머리·표지·버튼·탭·작품 페이지)은 **모든 작가에게 저절로** 바뀐다 — 고르게 하면 아무도 안 골라 옛 화면에 남는다(실측: 작품 있는 47명 중 색·글꼴 고른 사람 0).
      내용·색·노출은 지금 값 그대로(규칙 49 의 `webTheme` 표식도 그대로). 새로 **보이게 되는 것은 작가가 켠 것뿐**(프로필 사진·가격·비회원 문의) — 예외는 '전시 중' 띠(기본 켜짐,
      갤러리 페이지 '함께한 작가'에 이미 공개된 관계). 이름·작품 사진·약력만 있는 작가에서 가장 좋아 보여야 한다(한 줄 소개 5명 · 제목 20% · 시리즈 12%).
    - **'내 사이트' 모드** — 판정은 `lib/siteMode.ts isHomepagePath` 하나(`/@…` · `/portfolio/:id` · `/galleries/:id`, `/galleries/new` 제외). 그 주소에서 `Layout` 은
      Navbar · 하단 탭바 · 마이페이지 사이드바 · 회사 정보 푸터를 **그리지 않고**(로그인한 회원에게도 — 주인이 보는 화면 = 방문자가 보는 화면), 페이지가
      `components/homepage/SiteHeader`(주인 이름 · 작은 ArtLink 글자 · 주인에겐 [수정])와 `SiteFooter`(인스타 · [문의하기] · Made with ArtLink · 방침·약관)를 그린다.
      ⚠️ 로딩·없는 주소에서도 머리를 같은 높이로(`HandleRoute`·두 페이지의 로딩/없음 분기). ⚠️ 머리 높이는 `SITE_HEADER_H`(56 / lg 72) — 탭 막대 sticky(`top-14 lg:top-[72px]`)·끌어올리기(`liftToHomepageTabs`)가 같이 본다.
      ⚠️⚠️ **탭을 사이트 머리에 두지 말 것**(2026-11-15 사용자: "탭이 우측 상단에 생겨서 잘 안 보인다") — 탭 줄은 PC·휴대폰 모두 **표지 바로 아래 하나**이고,
      내리면 머리 밑에 붙어 따라온다(`HomepageView` TabBar · 갤러리 `PageTabBar site`). `homepageChrome.test.ts` 가 머리에 tablist 가 없는지 본다.
      ⚠️⚠️ **탭을 누르면 그 탭 내용으로 내려간다**(같은 날 사용자: "탭을 누르면 그 탭 내용으로 화면이동이 안 된다") — 탭 줄이 머리 밑에 붙고 그 아래가 고른 탭.
      예전 `liftToHomepageTabs` 는 탭 줄을 지나 내려가 있을 때만 끌어올려서, 표지를 보던 중(맨 위)에 누르면 화면 아래쪽만 바뀌었다. 지금은 늘 붙인다 —
      **새 내용을 그린 뒤**(useLayoutEffect, 그리기 전에 옮기면 크롬 scroll anchoring 이 몇 px 을 다시 옮긴다) · **지금 탭을 또 눌러도** · 짧은 탭이어도
      (내용 칸 최소 높이 `HOMEPAGE_PANEL_MIN_H` = 화면 − 머리 − 탭 줄). 갤러리는 탭이 주소에 있어 `?tab=` 값이 바뀐 뒤에 옮긴다 — 그 훅도 로딩 분기 **위**.
      실측(크롬·사파리 엔진 × 휴대폰·PC × 작가·갤러리): 맨 위에서 [소식]·짧은 탭·같은 탭·첫 탭 모두 탭 줄이 56/72px 에 붙는다.
      소개 팝업도 이 판정을 쓴다 — **숫자 갤러리 주소에서도 안 뜬다**(규칙 73 갱신).
      ⚠️ **`<main>` 은 한 겹** — 홈페이지에서 `Layout` 은 감싸개를 `div` 로 두고(`Shell`), 두 페이지가 머리·꼬리말 사이 본문만 `<main>`(갤러리는 `motion.main`)으로 그린다.
      Layout 의 main 안에 페이지 main 이 또 있으면 화면 낭독기의 '본문으로 가기'가 갈 곳을 모른다(E2E 62 E 가 잡았다, `homepageChrome.test.ts` 가 막는다).
    - **버튼 한 벌**(`components/homepage/Actions.tsx`) — 문의하기 · 이웃 추가 · (갤러리는 찜) · 공유 · QR 은 **탭 줄 오른쪽 묶음 `TabActions`** 하나(2026-11-15 사용자:
      "작품/방명록 줄 오른쪽으로 — 내리면서도 볼 수 있게"). 탭 줄과 함께 머리 밑에 붙어 따라온다. PC(lg↑)는 한 줄로 다, 그 아래는 **[문의하기] + [⋯]**(나머지를 작은 목록으로 —
      Esc·바깥 누르기·항목 누르기로 닫힘, 이웃 추가는 알림 글로 결과를 알린다). 두 배치는 `useMediaQuery` 로 하나만.
      ⚠️⚠️ **[문의하기]를 채움 상자로 되돌리지 말 것**(같은 날 사용자: "왜 문의하기만 검정색으로 띡 — 통일성 있되 강조할 다른 방안") — 다른 버튼과 같은 '아이콘 + 글자' 모양이고
      **테마 강조색 · 굵은 글자**(`INQUIRY_ACTION`)로만 다르다. 채움 주 버튼(`PrimaryAction`)은 문의 창의 [보내기] · 작품 페이지의 [작품 문의하기] 처럼 **혼자 서는 자리**만.
      휴대폰에서 탭이 넘치면 탭 줄 끝을 흐리게 한다(밀면 더 있다). 보조는 글자 링크(`LinkAction`/`LINK_ACTION`), 주인 도구는 테두리(`OwnerLink`).
      색은 `var(--hp-…)` 만 — 회색 클래스·`rounded-full`·`bg-white/..`·16진수 금지(`homepageChrome.test.ts`). 목업의 둥근 상자 셋은 버렸다(그게 '튄다'였다).
      옛 [메시지]는 [문의하기]로 합쳤다. 인스타는 버튼 줄이 아니라 이름 아래 작은 줄. 갤러리의 찜 하트는 사진 위가 아니라 버튼 묶음('찜').
      E2E 는 `homepageAction(page, name)`(e2e/lib/helpers.ts — 휴대폰이면 [⋯] 를 열고 그 단추).
    - **표지**(`HomepageView`) — PC 두 칸(글 | 대표작, 비율은 대표작 모양 `COVER_GRID`), 휴대폰은 대표작 → 이름 → 소개 → 띠(버튼은 탭 줄 오른쪽). 대표작은 원본 · contain · 판을 깔지 않는다(규칙 45b).
      [작품] 탭 맨 위의 미술관 벽 배치(`Hero`)는 없앴다 — 표지로 올라갔다. 시리즈가 둘 이상이면 [작품] 탭 맨 위에 시리즈 이름 줄(누르면 그 시리즈로 **내려간다** — 거르지 않는다).
      프로필 사진이 켜지면 이름·소개 한 단계 작게(규칙 77 그대로).
    - **[소식] 탭** — 작가 `news`(작품 다음) · 갤러리 `news`(지난 전시 다음, 주인에겐 비어 있어도). 내용 `components/homepage/NewsTab`(하이라이트 줄 — 예전 이름 위에 따로 있던 것을 옮김 ·
      세로 카드(머리는 이름 대신 **올린 날**, `StoryCard head="date"`) · 누르면 `StoryViewer`(lazy, 끝 화면은 주인에게만) · 내리면 더 받기). 목록 쿼리는 [내 소식]과 같은 `['stories','user',id]`.
      ⚠️ 탭을 그릴지는 서버가 센 `storyCount`·`highlightCount`(보는 사람 기준) — 규칙은 백엔드 `lib/homepageNews.ts personStoryScope` **하나**를 `/stories/user/:id` 와 같이 쓴다
      (이웃 공개는 나를 이웃 추가한 사람·본인 · 내린 소식은 본인·관리자 · 30일 제한 없음). 하이라이트는 소식이 남은 공개 것만 센다.
    - **'전시 중' 띠** — 서버 `lib/nowShowing.ts artistNowShowing`: 선정(ACCEPTED) · 승인 · `recruitOnly` 아님 · `ended` 아님 · KST 오늘이 `exhibitStartDate`~`exhibitDate`(⚠️ 이게 **종료일**이다)면 ongoing,
      없으면 30일 안에 시작하면 upcoming. 갤러리가 [함께한 작가]에서 숨긴 작가면 뺀다. 작가가 [꾸미기]에서 끄면(`designConfig.showNow=false`, **웹 전용 키 — `WEB_ONLY_KEYS` 에 있다**) 공개 응답에 없다
      (본인 조회엔 늘 실린다 — 편집 미리보기가 저장 전 토글을 따른다). 화면 `components/homepage/NowStrip`('전시 중' 글자만 강조색 · 누르면 갤러리 홈페이지, 갤러리 없는 공모면 공모 상세).
    - **작품 페이지**(`components/homepage/WorkSheet`) — `?work=<id>` 가 열면(새 라우트 없음 — 공유·SEO·통계가 이 주소를 쓴다) 흰(테마) 페이지 위 층: 작품 · 제목(없으면 작가 이름) · 연도·재료·크기 · 가격·판매 상태 ·
      설명 · [작품 문의하기](휴대폰은 아래 고정) · 좋아요 · 공유 · 같은 시리즈 · [사진 | 벽에 걸어 보기] · [크게 보기](= 예전 검은 작품 창 `ArtworkViewer`). 목록에서 열면 **push**(뒤로가기 = 목록),
      넘길 땐 replace(`history.state.usr.workFromList` 를 들고 간다), 공유 링크로 바로 왔으면 닫을 때 replace 로 뗀다. ⚠️ Esc·키보드는 위에 창(크게 보기·문의)이 있으면 양보(`childOpen`).
      ⚠️ 벽 그림 엔진(iframe)은 **한 탭에 하나** — 작품 페이지와 크게 보기가 나눠 쓴다(`useWallView` 의 `acquireFrame`/`releaseFrame`, 마지막으로 쓰던 화면이 닫히면 걷는다). 미리 띄우기 조건은 규칙 74 그대로.
    - **문의** — `components/homepage/InquirySheet`(포털이라 테마 변수는 `themeVarStyle` 로 받는다): 회원 = ArtTalk(작품 문의면 작품 사진을 첨부로 — 제목 없는 작품이 80%) → '메시지를 보냈어요 [대화 보기]',
      비회원·받기 꺼짐(기본) = 로그인 안내 + [로그인]·[회원가입], 비회원·받기 켜짐 = 이름·연락처·내용 + **[필수] 동의 체크**(항목·받는 사람·1년·거부 시 못 보냄) + 숨은 칸.
      ⚠️ 갠톡 길목은 이 창 하나로 모였다(`retiredApis.test.ts` ALLOWED — 두 페이지는 `/chats/direct` 를 직접 부르지 않는다). 갤러리 페이지는 주인·관리자에게 [문의하기]가 없다(예전 [메시지] 규칙).
    - **비회원 문의 저장**(`HomepageInquiry`, 마이그레이션 `20261114160000_homepage_product`, 규칙은 백엔드 `lib/homepageInquiry.ts`) — `POST /api/homepage-inquiries`(인증 없음, `artistId` 또는 `galleryId`):
      받기를 켠 작가(`Portfolio.guestInquiry`)·승인된 갤러리(`Gallery.guestInquiry`)만(꺼져 있으면 403) · 동의 `agree:true` · 연락처는 이메일이나 숫자 8개 이상 · 링크 4개 이상 거절 · 숨은 칸 `website` 를 채우면 201 이지만 버린다 ·
      **한도 셋**: 접속 주소(`CF-Connecting-IP` → `ipKeyGenerator`)당 1시간 5건(서버 메모리, 판정과 세기 사이 await 없음) · 받는 사람당 하루 30건(`withKeyLock(LOCK_NS.homepageInquiries)`) · 전역 요청 한도.
      알림 `HOMEPAGE_INQUIRY`(벨 + 앱 푸시 '홈페이지 문의' — **이름·작품 이름까지만**, 연락처·내용은 잠금 화면에 띄우지 않는다) → `/mypage?tab=received-inquiries&inquiry=<id>`.
      받은 사람만 보고(`GET /mine`)·읽고(`PATCH /:id/read` — 그 알림도 읽음)·지운다(`DELETE /:id` — 남의 것은 404). **1년 뒤 자동 삭제**(요청 때 시간당 한 번) · 받은 사람이 탈퇴하면 함께 지운다(`routes/auth.ts`).
      ⚠️ 1:1 문의(고객센터 `Inquiry`)와 다른 것이다 — 코드·화면에서 '홈페이지 문의'로 부를 것. ⚠️ `HomepageInquiry` 는 `cleanDb` 의 `ALL_TABLES` 에 있다(시퀀스).
      마이페이지 [받은 문의](`received-inquiries`, 작가·갤러리 **숨은 탭** — 받기를 켠 사람만 쓰는 곳이라 메뉴에 두지 않는다: 알림·[꾸미기]·갤러리 정보 수정의 링크로 들어온다).
      개인정보처리방침 1·2·3·4항에 적었다(최종 수정일 2026-11-14).
    - **[꾸미기] 재구성**(`components/homepage-edit/sections.tsx StyleSection`) — 주소 · **첫 화면**(대표작 `HomepageStylePicker part="hero"` · 프로필 사진(**[소개]에서 옮겼다**) · 진행 중인 전시 띠) ·
      색과 글꼴(`part="style"`) · 작품(가격) · **문의**(비회원 문의 받기). 전부 아래 [저장] 한 번에 — `showNow` 는 바꿨을 때만 designConfig 에 얹는다(안 건드렸으면 designConfig 를 보내지 않는 규칙 49 그대로),
      `guestInquiry` 는 `PUT /portfolio` 가 **보냈을 때만** 바꾼다. 표지 '모양'을 고르는 칸은 만들지 않았다(쓰는 사람이 생긴 뒤에).
    - **갤러리 PC**(`GalleryDetailPage`) — 두 칸: 왼쪽 지역·리뷰 수 · 이름 · 한 줄 소개 · 버튼 줄 · **방문 정보**(관람 시간 `Gallery.openHours` 자유 글 80자 · 주소 [지도](카카오맵 검색) · 전화(휴대폰은 `tel:`) · 메일 · 인스타)
      · **지금 전시**(`nowShow` — 승인된 Show 중 진행 중, 없으면 60일 안 시작, 서버 `galleryNowShow`) / 오른쪽 사진(4:3 틀 · contain + 같은 사진 흐림 — 예전 cover 크롭 폐기).
      '지금 열려 있어요'는 하지 않는다(자유 글이라 판정할 수 없다). 관람 시간·비회원 문의는 주인의 정보 수정 폼에서. 탭 이름 '함께한 작가' → **'작가'**(머리 메뉴에 여섯이 들게, id·주소 그대로).
      갤러리에는 꾸미기(색·글꼴)가 없다 — 사이트 기본 톤 변수(`SITE_THEME`)만 얹어 같은 부품을 쓴다.
    - **주인에게 한 번** — 개편 뒤 처음 자기 홈페이지에 오면 '홈페이지가 새 모양으로 바뀌었어요 · [꾸미기]'(닫으면 이 브라우저에서 다시 안 뜬다, PDF 안내가 떠 있으면 양보). 방문자 화면엔 안내 문구가 없다.
    - 하지 않은 것: 방문 통계(사용자가 뺌) · 작품 한 점에 사진 여러 장 · 갤러리 꾸미기 · 표지 모양 선택지 · 내 도메인 · 한/영.
    - 확인용 데이터(로컬 데모 DB·복제본 전용, 가상 계정만): `npx tsx scripts/seed-intro-sample.ts`(가상 작가 윤서진 `/@seojin.yoon` · 가상 갤러리 `/@artlink.gallery`) →
      `npx tsx scripts/seed-homepage-news-demo.ts`(둘에 소식 10 · 하이라이트 2 — 실제 API 로 올린다, 백엔드가 같은 DB 로 떠 있어야 한다 · 이웃 공개 1개는 비회원에게 빠진다 · `--clean`).
    - 회귀: backend `homepage-product.test.ts`(19 — 소식 수 규칙·전시 중 띠(KST·숨긴 작가·끈 설정)·지금 전시·관람 시간·비회원 문의(꺼짐 403·알림 글·남의 작품·동의·숨은 칸·IP 한도 동시·하루 한도 동시·갤러리·받은 문의 404·1년·탈퇴)) ·
      frontend `homepageSite.test.ts`(서버와 같은 값·연락처 규칙·표지 비율·띠·지도·초안·주인 안내·사이트 모드 판정·[소식] 탭·showNow 웹 전용 키) · `homepageChrome.test.ts`(테마 색만·버튼 한 벌·레이아웃·작품 페이지·문의 창) ·
      `galleryTabs.test.ts`·`guestIntro.test.ts`·`retiredApis.test.ts`·`scheduleCalendar.test.ts`·`wallView.test.ts` 갱신 · e2e **`82-homepage-product.spec.ts`(5)** · `29`·`32`·`53`·`57`·`74`·`77` 을 새 화면으로
      (E2E 도우미 `inquireAndOpenChat`(문의 창으로 방 열기)·`openEmptyDirectChat`(빈 방이 필요한 확인은 서버 길목으로)) ·
      하니스 `scratchpad/homepage-product/shot.js`·`flows.js`(비회원 흐름, `ENGINES=webkit`)·`flows2.js`(회원·주인 — ⚠️ 가상 계정만, 만든 대화·문의를 끝에서 지운다).

83. **모집공고 찾기 · 모집공고 상세 · 갤러리 찾기 개편** (2026-11-15, 사용자 결정: 목업 → 상세 휴대폰 **A안**(포스터 작게) · PC 에도 마감 묶음(줄 끝이 비지 않게) · **건수 숫자 없음** ·
    갤러리는 **모집 중 먼저, 그 안은 누적 조회수 순**(기준은 화면에 적지 않는다) · '작가 모집 중인 곳만' 체크 없음. 목업 `scratchpad/opencall-mock/project/`, 비공개 캔버스 https://claude.ai/artifact/CRPPhcdNN3FYDoqQg1SkHE)
    고치기 전(복제본·비회원 실측): 모집공고 휴대폰 8,121px(카드 한 장 580px — 한 화면에 포스터 하나) · PC 첫 화면에 제목·마감이 안 보임 · 지역 15곳을 늘 늘어놓았는데 공고는 3곳뿐 ·
    상세 PC 제목이 955px(첫 화면 밖)·긴 공고의 첨부파일이 7,890px 아래·공유와 '다음 갈 곳' 없음 · 갤러리 11곳 전부 '아직 리뷰 없음'·전화번호 노출·모집/전시 신호 없음·[리뷰순]을 눌러도 그대로.
    - **판단은 `frontend/src/lib/listings.ts` 한 곳** — `deadlineView`(목록 카드 · 상세 머리 · 따라오는 [지원하기] 줄 · 다른 모집공고 · 갤러리 카드가 같은 말: `D-9 11.24(화)까지` ·
      `오늘 마감` · `모집 예정 11.20(금)부터` · `마감 11.12(목)` · 마감일 전에 닫았으면 `조기 마감` — 마감일만 보지 않는다, 수동 마감·전시 종료도 마감) · `groupByDeadline`('마감 임박'(7일 안) → 'N월 마감', 해가 바뀌면 연도) ·
      `scheduleSteps`(상세 일정 띠) · `presentRegions`/`presentTypes`(있는 값만, 고른 값은 없어도 남긴다) · `addressArea`('서울특별시 영등포구 …' → '서울 영등포구', 시·도로 시작하지 않으면 지역 이름). 날짜는 전부 KST(규칙 14).
      빨강은 7일 안 마감만(`HOT_DAYS`, DESIGN.md).
    - **모집 중 판정은 서버 `backend/src/lib/openCalls.ts openCallWhere` 한 곳** — 모집공고 [모집 중](`GET /exhibitions`)과 갤러리 카드의 '모집 중'(`galleryOpenCalls`)이 같이 쓴다.
      ⚠️ 시작일 조건은 `AND` 안에 있다 — 부르는 쪽이 검색어·갤러리 묶음 `OR` 를 얹어도 덮어쓰지 않게(목록 라우트의 검색어도 AND 에 덧붙인다).
    - **모집공고 찾기**(`pages/ExhibitionsPage.tsx`): 제목 줄 오른쪽 검색(휴대폰은 돋보기 → 칸, 검색어가 걸려 있으면 늘 열림) · [모집 중 | 마감] = `PageTabBar`(오른쪽 [마감 임박순 | 최신 등록순], `?sort=new`) ·
      지역·유형은 **화면에서 거른다**(목록은 범위·검색어로만 받는다 — 거르기 줄을 '있는 값'으로 만들려면 거르기 전 목록이 필요, 공고 수십 건이라 충분하다) · PC 는 이름표 둘, 휴대폰은 옆으로 미는 한 줄([전체]가 둘 다 푼다).
      휴대폰(768px 미만)은 작은 포스터 + 글 **줄 목록**, 그 이상은 포스터 격자 — `useMediaQuery` 로 하나만. 카드 전체를 링크로 감싸지 않는다(포스터 링크는 `tabIndex=-1 aria-hidden` · 제목 링크 · 주최 링크 · 하트 단추가 겹치지 않게).
      ⚠️⚠️ **PC 격자에서 묶음마다 새 줄을 시작하지 말 것** — 앞 묶음의 마지막 줄 끝이 빈다(사용자: "이상하지 않게"). 카드는 끊김 없이 마감 순으로 흐르고, 카드 위 가는 선에
      묶음 이름을 얹는다(묶음이 시작되는 카드만 이름 + 진한 선 — 상세의 일정 띠와 같은 모양). 휴대폰은 묶음 머리(이름 + 진한 선).
      옛 '적용된 필터' 칩 줄·부제('진행 중인 공모를 확인하세요')·카드의 [지원하기 →]는 없앴다.
    - **모집공고 상세**(`pages/ExhibitionDetailPage.tsx`): PC(1024px 이상) = 왼쪽 포스터(원본 비율, 화면 높이 상한, 한 장이고 운영자가 아니면 따라옴) · 오른쪽 마감 → 제목 → 주최 → [찜 · 공유 · 갤러리에 문의](글자 단추) →
      상태·운영자 단추 → **일정 띠** → **모집 내용**(유형 · 모집 인원 · 지역[변경] · 공모만 진행) → **첨부파일**(소개 글 **위**로) → 공모 소개 → 홍보 사진 → 주최 갤러리 카드, 아래 전체 폭 **다른 모집공고** 3건.
      휴대폰(A안) = 작은 포스터(누르면 라이트박스, 여러 장이면 '1 / N') 옆에 마감·제목·주최, 찜·공유는 '← 모집공고' 줄 오른쪽 아이콘, [갤러리에 문의]는 주최 카드 아래.
      ⚠️ [지원하기]는 **따라오는 줄 하나뿐**(머리에 두지 않는다 — e2e 66 B 가 화면의 '지원하기' 단추 수를 센다). 줄 왼쪽은 마감(`deadlineView`), PC 는 제목도.
      ⚠️ '갤러리에 문의'(옛 [메시지])는 **갤러리 주최 공모·작가만** — 아트링크 주최는 특정 갤러리를 대표로 세우지 않는다(실서버 아트링크 주최 공모는 주관 갤러리가 없어 원래도 안 보였다).
      '다른 모집공고'는 모집공고 목록과 **같은 캐시 키**(`['exhibitions','open','']`) — 목록에서 왔으면 다시 받지 않는다. 다른 공고로 넘어가면(같은 화면) 열린 편집·창을 닫는다(렌더 중 상태 맞추기).
      포스터의 둥근 모서리·대표색 글로우 그림자는 없앴다(DESIGN.md). 출품 자료 제출 마감일은 일정 띠가 보여 주고, 운영자의 [입력]/[수정]은 띠 아래 한 줄.
      ⚠️ '공모 소개' 구역은 `div > div > h2` 모양을 지킬 것(e2e 67 이 그 모양으로 찾는다).
    - **갤러리 찾기**(`pages/GalleriesPage.tsx`): 카드 = 사진(contain) · 이름 · 동네·리뷰 수(있을 때만) · 한 줄 소개 · **모집 중**(마감 가까운 공모 + 외 N + D-n, 그 공모로) · **전시 중/예정**(그 전시로).
      서버 `GET /galleries` 가 `openCall`·`nowShow` 를 싣는다(`galleryOpenCalls` — 주관 공모 + 운영을 맡은 아트링크 주최 공모 · `galleryNowShows` — 갤러리 홈페이지 '지금 전시'와 같은 규칙,
      `galleryNowShow` 가 이걸 부른다). 쿼리는 갤러리 수와 무관하게 둘. 기본 순서 = 모집 중 먼저 → 누적 조회수(`viewCount`) 순(모집 안 하는 곳도 조회수 순) · [리뷰순]은 그대로 ·
      내 갤러리 목록(`owned=true`)은 등록 순 그대로. 지역은 화면에서 거른다. 둥근 모서리·사진 색 그림자(GlowCard)·전화번호·'아직 리뷰 없음'은 없앴다.
    - 공용 부품 `components/listing/ListControls.tsx`(머리·글자 단추·하트 — 하트 이름은 '찜하기'/'찜 해제', E2E 가 이 이름으로 찾는다).
      `SkeletonImage` 에 `thumb`(t240/t800, 없으면 원본 — `Thumb` 와 같은 규칙) — 목록 칸에 2,000px 포스터 원본을 받던 것을 줄였다. 상세의 큰 포스터·라이트박스는 원본.
    - **갤러리 홈페이지 [모집 중] 탭도 같은 규칙**(`isOpenCall` = `deadlineView(...).state === 'open'`, 같은 날 사용자 지시) — 예전엔 마감일만 봐서 갤러리가 일찍 닫은(수동 마감·전시 종료)
      공모도 'D-n' 으로 남았고 시작 전 공모도 마감일 기준 D-day 를 달았다. 일찍 닫은 공모는 [지난 전시·아트페어]로 가고(`pastCalls` = `state === 'closed'`),
      시작 전 공모는 모집공고 목록처럼 시작일까지 나오지 않는다. 탭 숫자 = 갤러리 목록 카드의 모집 중 수.
    - 전시 찾기·상세(`/shows`)도 같은 틀로 바꿨다 — 규칙 84.
    - 회귀: backend `gallery-list-summary.test.ts`(8 — 모집 중 규칙이 모집공고와 같다·위임은 아트링크 주최만·전시 중/예정·순서·검색어가 시작일 조건을 덮지 않는다) ·
      frontend `listings.test.ts`(마감 표시·모집 중(isOpenCall)·묶음·일정 띠·있는 값·짧은 주소·소스 가드 — 갤러리 홈페이지 탭 포함) · e2e `20`(휴대폰 돋보기) · `02`(목록 하트 '찜하기'/'찜 해제' · 갤러리 홈페이지 [찜] aria-pressed) — 화면에 닿는 25개 파일 136개 통과 · 하니스 `scratchpad/opencall-mock/states.cjs`
      (작가·지원한 작가·갤러리 주인 × 휴대폰·PC × 크롬·사파리 엔진 — ⚠️ 복제본·가상 계정 전용, 만든 공모는 끝에서 지운다).

84. **등록 화면 셋(공모 · 갤러리 · 전시) · 전시 찾기/상세 개편** (2026-11-15, 사용자 결정: 약관은 [등록 요청] 확인 창 안 · 주소 검색 · 일정 이름 **'접수'** ·
    '공모는 이렇게 진행돼요' 띠 없앰 · 전시도 모집공고와 같은 틀 · **갤러리 등록 때 관람 시간·@주소는 받지 않는다**(고르지 않은 안 — 승인 뒤 홈페이지 [정보 수정]에서).
    목업 = 규칙 83 의 비공개 캔버스 [등록] 페이지, 계획·결과 `scratchpad/registration-redesign/PLAN.md`)
    - **등록 화면 = 공개 화면의 거울** — 순서·이름·부품이 같다. 미리보기는 **상세 화면 하나**(공고 상세 · 갤러리 홈페이지 · 전시 상세)이고 **진짜** 상세 부품으로 그린다
      (`DeadlineText`·`ScheduleStrip`·`Fact` · `GalleryVisitInfo` · `ShowPeriodLine`). 옛 갤러리 등록은 '실제 상세 페이지 모습'이라며 바뀌기 전 상세를 흉내 내다 낡았다 — 흉내 부품을 만들지 말 것.
      ⚠️ 찾기(목록) 카드 미리보기는 **뺐다**(같은 날 로컬 확인 뒤 사용자 결정 "갤러리 홈페이지만 되면 된다, 전시·모집공고도 찾기는 안 해도 된다") — 목록 카드의 미리보기 모드(`preview`)도 지웠다.
    - **틀**: `RegisterShell`(max-w-6xl) — 왼쪽 입력(최대 720px) · 1280px 이상은 오른쪽 `PreviewAside`(300px, 따라온다), 그 아래는 하단 줄 [미리보기] → `PreviewSheet`(화면 가득, 탭 없음)
      (`components/form/PreviewPane.tsx`). 하단 고정 줄 `StickySubmitBar` — 휴대폰은 탭바 위 · '남은 필수 N · 칸 이름'(누르면 `lib/formJump.ts jumpToField` → 칸을 감싼 `data-field`,
      달력 칸은 `data-field-focus` 로 그 칸 버튼) · [임시저장](휴대폰은 첫 줄 글자 단추 — 큰 단추는 [미리보기]·[등록 요청] 둘) · [등록 요청].
      확인 창 `SubmitSheet` — 무엇이 올라가는지 · 약관 동의(체크 없이 누르면 그 줄이 빨개지고 창은 그대로) · [약관 보기] 펼침 · `role="dialog"`. 아트링크 주최는 약관 없음, 단추 '등록'.
      ⚠️ 폼 끝 약관 상자('위 약관에 동의합니다')·체크 전 회색 [등록 요청]을 되살리지 말 것(`registrationForms.test.ts`). 약관 판본은 그대로(버전 기록 없는 체크박스 약관 — 자리만 옮겼다).
    - ⚠️ **남은 필수 판정은 하단 줄과 [등록 요청]이 같은 함수** — `exhibitionMissing`·`galleryMissing`·`showMissing`(`components/*-form/*Form.tsx`). 칸을 더하면 거기에도.
      판단 함수는 컴포넌트 파일과 따로 둔다(한 파일에서 컴포넌트와 함수를 함께 내보내면 빠른 새로고침이 파일째 다시 불러온다).
    - **공모 등록**: `components/exhibition-form/ExhibitionFormBody.tsx` 하나를 갤러리 공모(`/exhibitions/new`)·아트링크 주최(`HostedExhibitionsSection`)가 같이 쓴다(예전엔 두 벌).
      순서 = 공고 상세: 공고(포스터 · 제목 · 갤러리) → (아트링크 주최: 운영 갤러리) → 일정(**진행 범위가 맨 위** — 아래 날짜 칸을 가른다) → 모집 내용(유형 글자 단추 · 모집 인원 · 지역) →
      첨부파일 → 공모 소개 → 추가 질문. 칸 id 접두는 `ex`/`hosted`(E2E 가 `#ex-start`·`#hosted-start` 로 찾는다). 승인된 갤러리가 하나면 고르는 칸 없이 이름만 + 지역을 그 갤러리로
      (렌더 중 상태 맞추기 — effect 안 setState 금지). ⚠️ 미리 채운 갤러리·지역만 있으면 쓴 것이 없다 — 이탈 경고·자동저장을 하지 않는다(`formBase` 비교).
    - **일정 이름은 '접수'** — 폼 '접수 시작일·접수 마감일'(범위 '접수 기간') · 한 줄 요약 '접수 9/27–10/11 · …' · 날짜 순서 오류 문구(화면 `validateExhibitionDates`·서버 `exhibition.ts`)도 '접수'.
      상세 일정 띠(접수 시작·접수 마감)와 같은 말. 예전엔 폼 '공모 시작일/마감일' ↔ 상세 '접수 시작/마감'.
    - **갤러리 등록**(`components/gallery-form/`): 기본(대표 사진 4:3 contain · 갤러리 이름 · 한 줄 소개 — ⚠️ 길이 제한을 두지 말 것: 실서버 소개는 584자까지 있다) ·
      방문 정보(주소 · 지역 · 전화 · 이메일 · 인스타) · **확인용 · 공개 안 함**(대표자명 — 예전엔 공개 칸 사이에 섞여 있었다). 주소는 '주소 + 상세 주소' **한 줄로** 보낸다(`fullAddress` — 서버·기존 데이터 그대로).
      ⚠️ placeholder '갤러리명'·'주소'·'전화번호'·'대표자명'·'갤러리 한줄 소개' 는 E2E 07 이 찾는다.
    - **주소 검색**(`lib/postcode.ts` + `components/form/AddressField.tsx`) — 카카오 우편번호(무료·키 없음). 스크립트는 **누를 때** 받는다 · **우리 창 안에 embed**(⚠️ `.open()` 팝업 금지 — 앱 WebView·인앱에서 막힌다) ·
      못 받으면 토스트 + 직접 입력(칸은 늘 직접 입력도 된다). 고르면 도로명 주소 + `regionFromAddress` 로 지역(경기는 시·군으로 북부/남부 — 고양·파주·의정부·양주·동두천·포천·연천·가평·남양주·구리 = 북부,
      광주·세종·강원은 지역 칸에 없어 null) · 상세 주소로 커서. 갤러리 등록과 갤러리 홈페이지 [정보 수정]이 같은 칸.
    - **이미 등록된 갤러리** — 방문자 화면은 못 읽는 주소면 지역 이름으로 대신한다(`addressArea`). 주인에게만 방문 정보 주소 아래 한 줄(`lib/listings.ts addressCheck`):
      'mismatch'(주소 시·도 ≠ 지역 칸) → '주소와 지역(서울)이 달라요 · 주소 다시 넣기' / 'unknown'(시·도·구를 못 읽음) → '주소 검색으로 다시 넣기' → [정보 수정] 칸. 광주·세종·강원은 읽히면 'ok'.
      실서버 복제본(2026-11-15): 실제 10곳 중 2곳(스포피아 — 주소 인천·지역 서울 / H.art bridge — 주소 'H 아트브릿지'). 그 주인에게 알림·관리자 직접 수정은 **정하지 않았다**(PLAN §11).
      방문 정보 블록은 `components/homepage/GalleryVisitInfo.tsx` 하나(홈페이지·등록 미리보기), 인스타 링크는 `lib/homepageSite.ts instagramHref`.
    - **전시 찾기**(`pages/ShowsPage.tsx`) — 모집공고 찾기와 같은 틀: [진행·예정 | 지난 전시](`?scope=past`, 옛 `?status=ended` 도 받는다) · 있는 지역만 · 휴대폰 줄 / PC 격자 ·
      [진행·예정] 은 '전시 중'(끝나는 날 가까운 순) → '예정'(시작 순) 묶음(`groupShows`), PC 는 카드 위 가는 선에 묶음 이름. 기간 표시는 `lib/listings.ts showView` 하나
      (`전시 중 12.20(토)까지` · 끝나기 7일 안 `D-3 종료` 빨강 · `예정 12.1(월)부터` · `종료 11.3 – 11.16`). 카드 `components/listing/ShowCards.tsx`. 쿼리 키 `['shows','all',q]`(전시 상세 '다른 전시'와 같은 캐시).
    - **전시 상세**(`pages/ShowDetailPage.tsx`) — 모집공고 상세와 같은 틀(PC 왼쪽 포스터 `DetailPoster` · 휴대폰 A안 · 찜·공유 글자 단추 `lib/detailStyles.ts`): 기간 띠(`showSteps` → `ScheduleStrip`) ·
      관람 정보(관람 시간 `openingHoursText` · 입장료 · 지역) · 장소 [지도] · 참여 작가(연동된 작가는 홈페이지로) · 전시 소개 · 전시 사진(정사각 칸) · 갤러리 카드 · 다른 전시 3.
      포스터의 둥근 모서리·글로우 그림자·`extractColor` 는 없앴다. 삭제는 `ConfirmDialog`(예전 `window.confirm`). ⚠️ '전시 소개' 구역은 `div > div > h2` 모양(e2e 67).
    - **전시 등록**(`components/show-form/`) — 전시(포스터 · 제목 · 갤러리) → 기간·관람(공모와 같은 달력 — **지난날도 고른다**: 이미 하고 있는 전시를 알리는 경우가 많다,
      `showScheduleFloor` = 1년 전 · `openFrom` = 이번 달부터 연다 · 관람 시간 시작/끝 · 입장료) → 장소(갤러리 주소로 채움 · 지역) → 참여 작가 → 전시 소개 → 전시 사진. 확인 창은 전시 등록 약관.
      `SchedulePicker` 의 '오늘' 표시는 이제 `floor` 가 아니라 실제 오늘(`today` prop) — floor 를 지난날로 내려도 오늘 점이 맞다.
    - 회귀: frontend `registrationForms.test.ts`(21 — 남은 칸·주소 한 줄·이메일·인스타·전시 기간 표시·묶음·띠·관람 시간·달력·소스 가드: 약관은 확인 창·하단 줄 셋·진짜 부품·주소 검색 embed) ·
      `listings.test.ts`(addressCheck 광주·세종·강원) · 소스 가드를 공용 폼 위치로(attachments·capacityMask·richText·scheduleCalendar) · `utils`·`submissionFlow`('접수') ·
      e2e **`83-registration-and-shows.spec.ts`**(5 — 갤러리 등록 PC · 공모 미리보기 휴대폰 · 전시 등록→승인→'전시 중' · 전시 상세 · 주인의 '주소 다시 넣기') · 07·14·15·23·24·25·51·60·67·70·77 을 새 화면으로 ·
      ⚠️ 미리보기 칸은 300px — 넓히면 1280px 에서 입력 칸이 좁아져 일정 달력이 한 달로 줄어든다(달력은 칸 폭 560px 이상이면 두 달, e2e 77 A 가 잡았다) ·
      도우미 `submitRegistration`(하단 줄 → 확인 창 → 약관 → 등록) · `pickSchedule` 이 지난 달로도 간다 · 하니스(세션 스크래치 `opencall/reg-flow.cjs`·`show-shot.cjs` — 크롬·사파리 엔진, 가상 계정, 제출하지 않는다).

85. **ArtLook 편집 화면 개편 — 휴대폰 편집 전용 화면 · 추천 조합 · 액자 모양 × 재질 · 크기 칩 · 그림자 · 실내 해상도 · 워터마크 · 색 옮긴 액자** (2026-11-17, 사용자: 리뷰 → "계획대로 구현" ·
    색 옮긴 액자는 "기존 대비 퀄리티를 철저히 검증, 퀄이 떨어지면 없는 것만 못하다". 계획 `scratchpad/artlook-review/PLAN.md` · 진행·수치 `PROGRESS.md`)
    - **결과물(엔진)** — WP1 모서리 그늘(cornerAO)을 **액자 앞면 안으로 클립**(`cornerAOClip` 기본 true — 벽까지 번져 빛 받는 모서리 벽이 −12% 어두운 '얼룩'이었다) · 투영 그림자 1.5배(`castGain`) ·
      ⚠️ 접지(contact)는 1배 그대로 — 1.2배만 해도 vt t08 keyline 이 한계(12)를 넘는다. 비교 손잡이 `?cast=&contact=&aoclip=`.
      WP2 실내 7장(wall11~17)을 2508px(Lanczos ×2)로 · `scenes.json srcScale:2` — 저장본 1:1·4:5·3:4 1568 · 16:9·9:16 1920(예전 9:16 이 608×1080). ⚠️ srcScale 사진은 '원본/1.6' 규칙을 타지 않고
      `keepZoom` 으로 카메라 당김 한도를 예전 값으로 되돌려 **구도는 그대로**(조각 차 ≤0.15%).
      WP3 워터마크 'Link' 빨강이 그 자리에서 안 읽히면(명암비 <2.5 이고 (OKLab ΔE <0.15 또는 명암비 <1.2)) 'Art' 와 같은 흑/백(`watermarkRedReadable`) — 테라코타·붉은 벽돌·컬렉터 홈.
      밝기만 보는 규칙은 베이지·트래버틴의 읽히는 빨강까지 검정으로 바꿔 기각했다.
    - **휴대폰 편집 전용 화면(WP4)** — 1024px 미만 · 작가 · [ArtLook] 탭(`useArtLookBare` = `isArtLookEditor` + `(min-width: 1024px)` 아님)이면 `Layout` 이 상단바·사이드바·푸터·하단 탭바를 그리지 않고
      마이페이지는 여백 없이 iframe 을 화면 바닥까지. ArtLook 이 머리에 **[닫기 ×]**(`artlook:goto {to:'close'}` → 앱 안에 돌아갈 기록이 있으면(`history.state.idx > 0`) 뒤로, 없으면 `/mypage` — ⚠️ `location.key` 로 가르지 말 것: 마이페이지 탭은 기록을 바꿔 끼워(replace) 주소로 연 마이페이지에서 탭만 바꿔도 key 가 'default' 가 아니라 [×]가 앱 밖으로 나갔다(2026-11-18 에뮬레이터)와 **[저장]**(저장 창 `#saveBox` — 썸네일·이름·크기 ·
      [이미지 저장]·[ArtStory에 올리기]). 실측 아이폰 13 미리보기 234 → **390px** · SE 약 130 → 294 · 1024px 이상은 그대로.
      ⚠️ 그 미디어 쿼리는 **세 곳이 같아야** 한다 — React `ARTLOOK_BARE_MEDIA` · ui.js `OUTER_WIDE` · index.html 머리 스크립트(첫 그림 전에 `.bare` — 머리가 번쩍이지 않게). 테스트가 대조한다.
      ⚠️ 저장 단추 묶음(#actions)은 **하나** — 좁은 편집 화면이면 창 안으로 옮긴다(`placeActions`). `#dl`·`#toStory` 를 두 벌 두지 말 것. 창이 떠 있으면 알림도 창 안(`#saveStatus`).
      확대 단추: 손가락 화면은 [−][+] 없음(두 손가락) · **조절한 뒤에만** 오른쪽 위 [처음 자리로] / 마우스 화면은 그림 옆 여백이 56px 이상이면 그림 바깥(`placeZoom`).
      [ArtStory에 올리기]는 저장하기 **전에도** 있다(넘기는 동안 `storyBusy` — 다시 그려도 단추가 살아나지 않게).
      앱(규칙 79) 뒤로가기는 **같은 출처 iframe 안의 창도** 닫는다(`native.ts topOpenDialog` — 저장 창·크기 창이 iframe 안이라, 그 전엔 창 대신 ArtLook 을 떠났다).
    - **탭 다섯 [추천 · 작품 · 액자 · 배경 · 마무리]** — 처음 여는 탭은 [추천](장면을 못 쓰면 감추고 [작품]부터).
      **추천 조합(WP6)** 8개(`ui.js PRESETS` — 액자·매트·배경·조명을 한 번에, 비율·크기·자리는 그대로)를 누르면 **그리기 한 번**(`applyPreset` 은 각자 그리는 selectFrame·selectScene 을 부르지 않는다) ·
      칩 그림은 미리 구운 `presets/<id>.webp` — ⚠️ 내 작품으로 그 자리에서 그리지 말 것(배경 여덟 장과 액자 사진을 다 받는다, 규칙 65). 칩 아래 한 줄은 **지금 고른 것**.
      **액자(WP5)** = 모양 일곱 × 재질(`FRAME_SHAPES` — 몰딩 11 · 넓은 몰딩 2 · 슬림 6 · 플로터 5 · 박스 5 · 원형 2 + [원 맞추기] · 액자 없음). 모양을 바꾸면 **같은 재질**, 없으면 `MAT_NEAR`(골드→샴페인→오크 ·
      메이플→오크 · 실버·아이보리→화이트 · 색 옮긴 도장→블랙 · 티크→월넛·오크), 그래도 없으면 그 모양의 첫 재질.
      ⚠️ 모양이 바뀌면 `selectShape` 가 **그 자리에서** 재질 줄을 다시 그린다 — 현재 모양을 먼저 바꿔 두면 `syncFrameControls` 가 '안 바뀜'으로 보고 옛 재질을 남겼다(e2e 75 B · 84 C). 재질 칩은 **왼쪽 위 모서리 확대**(`frames/corners`, 32개 39KB) — SNS 크기에서 같아 보이던
      블랙 5종이 살 폭·깊이로 갈린다. 모양 설명은 넓은 칸은 모양 아래 줄, 좁은 칸은 고를 때 알림. 테스트·하니스는 `window.__artlookShapeOf(id)` · e2e `pickFrame`.
      **크기 칩(WP7)** — 크기를 적지 않은 작품(10월 조사 83%)에 [10 · 20 · 30 · 50 · 100호 · 직접 입력(1~1000cm)]. 긴 변 = 국내 F형 호수, 짧은 변 = 사진 비율, 문자열은 세로 × 가로(규칙 54).
      ⚠️ **이 브라우저에만**(`artlook:sizes` — 작품 주소별). 작품 정보에 저장하지 않는다 — 그 길은 [크기 입력하기] 그대로.
      ⚠️ 지우는 곳은 **로그아웃뿐**(`clearArtLookForLogout`) — `stageArtLookWorks([])` 는 마이페이지가 작품을 불러오는 동안에도 불려서, 거기서 지웠더니 탭을 열 때마다 고른 호수가 사라졌다(e2e 84 D 가 잡았다). 넘겨받은 목록은 고치지 않고 `workOf` 사본에 얹는다. 다시 누르면 뺀다 ·
      바꾸면 손으로 키운 배율을 처음대로(`resetAllAdj`).
      **배경(WP8)** [공간 | 벽] — 좁은 칸은 고른 무리의 칩만, 넓은 칸은 둘 다(`state.sceneIdx` 는 전체 번호 그대로, 규칙 44j).
      [마무리] 탭은 비율·조명뿐이다(벽 캡션은 11-18 에 뺐다 — 규칙 75).
      ⚠️⚠️ **공간(실내) 배경은 카메라를 당기지 않는다**(2026-11-18 사용자 지적 "공간 배경은 너무 확대돼서 그냥 벽처럼 보인다", `scenes.json maxZoom:1` → `composeScene`).
      자동 프레이밍이 1.34배로 당겨 소파·벤치·콘솔이 잘리고 벽 한 면만 남았다. 지금은 방 전체를 보여 주고 작품은 그 방의 실제 크기로 앉는다(30호 가정 기준 화면 긴 변 24~27%).
      사용자가 [+]·두 손가락으로 키우면 그때는 당긴다. ⚠️ 그래서 **벽 ↔ 공간을 오가면 작품 크기가 달라진다**(벽 55~60% · 공간 24~27%) — 방이 보이려면 작품이 작아질 수밖에 없다.
      벽끼리·공간끼리는 거의 같다. 회귀 `artlookEditor.test.ts`「공간 배경은 카메라를 당기지 않는다」 · vt t03·t08(실내)은 run·syncheck·artpreserve 그대로 통과.
      ⚠️ 좁은 칸 칩 칸(176px · 마우스 182px)에 넘치는 줄이 없는지 `scratchpad/artlook-review/panegeo.cjs`·`scratchpad/artlook-ux/walk.js` 로 잴 것 — [여러 점] 칩 이름을 아래에 달았더니
      작품 줄이 19px 높아져 크기 칩과 함께일 때 7px 넘쳤다(→ 이름을 상자 안으로, 12px) · 1024px 노트북(마우스)은 칩 줄 스크롤바 자리로 매트 줄이 4px 잘렸다(→ 182px) ·
      아이폰 SE 는 비율 단추가 두 줄로 꺾여 아래 줄이 20px 잘렸다(→ `#ratios` 를 옆으로 미는 줄로).
    - **색 옮긴 액자(WP9)** 네이비·포레스트·와인(← 블랙 사진) · 티크(← 오크 사진, 결 색 편차 0.45배) — 엔진 `PHOTO_TINTS` · `tintImage`(OKLab 평균만 목표 색으로, 결·명암 그대로 · 역변환은 √선형 색인 표) ·
      **파일 없음**(frames.json 이 오면 `registerPhotoTints` 가 '<원본>@<이름>' 열쇠를 적고, 고를 때 한 번 옮겨 보관 → 그 뒤에 보정·자산 측정). 몰딩의 재질로 고른다(FRAMES 맨 뒤 — 앞 번호를 하니스가 쓴다).
      ⚠️⚠️ **품질 관문을 통과한 것만 넣는다** — `scratchpad/artlook-review/wp9gate.py`(G1 잘림이 만든 색 오차 · G2/G5 결 보존 · G3 골든 채도 폭 ≤40 · G4 얼룩 ≤ 기존 최대 · G6 **ΔE2000 ≥ 10**) +
      sweepcheck(원본이 통과하는 항목은 후보도) · nomat · framelight · 세 방에서 눈. 후보 14종 → 4종. 탈락: 버건디·체리(채도 폭 42.5·71.8 → 낮춘 와인 32.7·티크 38.8 은 통과) · 세이지(원본 화이트보다
      살 밝기 변화·무매트 흰 링이 나쁨) · 차콜·크림·허니·그레이 워시·에스프레소·블러시·더스트 블루(가장 가까운 기존 액자와 ΔE2000 4.4~9.4). ΔE 기준 10 은 기존에서 **'구분되는' 가장 가까운 쌍**
      (오크–실버 10.0 · 메이플–화이트 10.2 · 월넛–블랙 11.2)이고, '비슷한 베이지' 오크–골드·오크–메이플이 7.4~7.5 다. 평균색 OKLab 거리(첫 판정)는 밝은 색의 엷은 색조를 과소평가해 눈과 어긋나 버렸다
      (세이지–메이플 2.6 인데 시트에선 갈린다). 기존 28종은 렌더 픽셀 차이 0(64/64). **후보를 더하면 관문부터 — 통과 못 하면 넣지 말 것.**
    - 회귀: frontend `artlookEditor.test.ts`(편집 전용 화면 판정·미디어 쿼리 대조·닫기 메시지·저장 단추 하나·추천 조합 표·호수 계산·workOf·색 옮긴 액자 표·변환 정확도) ·
      `artlookScreen`·`artlookFrameItAdds`·`artlookScene`·`artlook`·`wallView` 갱신 · e2e **`84-artlook-editor.spec.ts`(7)** · `69`·`75`·`41` 을 새 화면으로(도우미 `pickFrame`·`artlookSave`·`savedNote`) ·
      하니스 `scratchpad/artlook-review/`(screens2·panegeo·sizes·wp9*·g1·cmp) · `scratchpad/artlook-ux/walk.js`(탭 다섯·새 하한·1024px 미만 틀 없음) · 엔진 화질은 vt(run·syncheck·physics·artpreserve·leak·nomat·sweepcheck).

86. **카카오 API 는 `lib/kakaoHttp.ts` 하나로 부른다 — 막히면 Cloudflare 중계로 돌린다** (2026-11-19, 실서버 사고 · 사용자 결정)
    실서버(Render 싱가포르, 나가는 IP 74.220.52.222)에서 `kauth.kakao.com`·`kapi.kakao.com` 으로의 TCP 연결이 통째로 막혀 **웹·앱 카카오 로그인·가입이 전부 멈췄다**
    (로그 `POST /api/auth/kakao 500 10494ms` · `fetch failed`). 코드 변경 없음 · 카카오 장애도 아님 — 한국·싱가포르의 다른 망·해외 40곳(check-host)에서는 다 닿았고
    같은 서버의 다른 외부 요청(R2)도 멀쩡했다. 그 IP 만 닿지 않았다(카카오 방화벽으로 추정 — 데브톡에 해제 요청).
    - **세 경로**(토큰 교환 · 사용자 정보 · 앱 토큰 확인) 모두 `kakaoFetch('auth'|'api', path)` — 주소를 코드에 적지 말 것(백엔드에서 `grep kakao.com` 이 이 파일만 나와야 한다).
    - 환경 변수만으로 중계로 돌린다(**코드 배포 없이**): `KAKAO_AUTH_URL`(기본 https://kauth.kakao.com) · `KAKAO_API_URL`(기본 https://kapi.kakao.com) ·
      `KAKAO_RELAY_SECRET`. 중계는 `infra/cloudflare/kakao-relay.js`(Cloudflare Worker — 설치·확인·되돌리기는 같은 폴더 README).
      ⚠️ https 가 아닌 주소는 무시하고 카카오로 바로 간다(인가 코드·토큰이 지나간다) · 비밀 머리는 **중계로 갈 때만** 보낸다.
    - Worker 는 그 **세 경로만**, `X-Relay-Secret` = `RELAY_SECRET` 일 때만(아니면 404 — 비밀이 없으면 전부 404), 넘기는 머리는 content-type·authorization 둘뿐, 아무것도 저장하지 않는다.
      ⚠️ 경로를 늘리면 아무 카카오 API 나 대신 불러 주는 열린 중계가 된다 — 새 카카오 API 를 쓰게 되면 Worker 의 `ROUTES` 와 이 규칙을 같이 고칠 것.
    - 못 닿으면 **8초 뒤 503** "카카오에 연결하지 못했어요 …이메일로 로그인해 주세요" + 원인(`err.cause`) 로그 — 예전엔 undici 연결 대기 10초 뒤 '서버 내부 오류' 500 에 원인이 안 남았다.
      중계가 404(비밀·주소 틀림)·5xx(중계가 카카오에 못 닿음)를 주면 그것도 503 이다 — '로그인 실패'·'만료'로 사용자 탓을 하지 않는다.
    - 진단 순서(다음에 또 그러면): 실서버에 가짜 코드로 `POST /api/auth/kakao` → 8초 503 이면 연결 문제 → Render 셸 `curl -sv -m 15 -o /dev/null https://kauth.kakao.com/` ·
      `curl -s https://api.ipify.org`(나가는 IP) → check-host.net 으로 다른 곳에서 닿는지 → 그 IP 만이면 중계를 켜고 카카오 데브톡에 해제 요청.
    - 회귀: backend `kakao-relay.test.ts`(9 — 기본은 카카오로 바로·비밀 안 보냄 · 중계 주소면 세 경로 모두 중계 + 비밀 · http 무시 · 못 닿으면 503 · 중계 404/502 → 503 ·
      Worker: 비밀 틀림·경로 밖 404 · 맞으면 그대로 넘김(머리 둘만) · 카카오 실패 502) · `kakao-login.test.ts`.

87. **ArtTalk 개편 — 목록 캐시 버그 · 휴대폰 대화 전용 화면 · 맥락 카드 · 차단·신고·숨기기 · 종 옆 말풍선** (2026-11-19, 사용자 신고 + 결정. 계획 `scratchpad/arttalk-renewal/PLAN.md` ·
    목업 https://claude.ai/artifact/5gk1T5nTDEXbKvb4tKQeY1). 기본값(D1~D11)은 계획서대로 — 폴링 유지(방 4초·목록 10초) · 신고·차단은 이번에 · 빈 1:1 방은 목록에서 뺀다 ·
    얼굴은 이름 첫 글자 · 맥락 카드 · 메시지 삭제 없음 · `ExhibitionInvite` 표 유지 · 약관 그대로 · 하단 탭 그대로 · 비회원 문의 줄.
    - ⚠️⚠️ **신고된 버그("갤러리 계정으로 작가 홈페이지에서 문의를 보냈는데 ArtTalk 에 아무것도 없다가 한참 뒤에 나타났다")의 원인은 캐시였다.**
      문의 창·작품 창·공모 상세가 보낸 뒤 `['chats']` 를 무효화하지 않았고, 목록 쿼리는 전역 staleTime 5분이라 앱 안에서 ArtTalk 로 돌아오면 **옛 목록**이 그대로 떴다
      (새로고침하면 멀쩡해서 재현이 어려웠다). 지금은 ① `/chats` 에 쓰는 화면은 전부 `lib/chatCache.ts chatsChanged(qc)` 를 부르고(`arttalk.test.ts` 가 소스로 강제)
      ② 목록 쿼리는 `staleTime: 0 · refetchOnMount: 'always' · refetchOnWindowFocus` + 보이는 동안 10초 ③ 방을 열면 `chatRead(qc, id)` 가 목록의 그 방 안 읽음을 곧바로 0 으로 쓰고
      배지·벨 숫자를 다시 받는다(예전엔 30초 폴링을 기다려 27초쯤 남았다). e2e `85` A 가 **앱 안에서만 옮겨 다니며**(새로 열면 캐시가 사라져 재현이 안 된다) 3초 안을 본다.
    - **화면** — `pages/MessagesPage.tsx`(목록 쿼리·배치) + `components/chat/*` + `hooks/useChatRoom.ts`(방 하나: 처음 150개 → 4초 `?after=` → 받은 말은 id 로 병합) + `lib/chatView.ts`(KST 시각·목록 미리보기·찾기·주소 토막) +
      `lib/chatCache.ts` + `lib/chatTypes.ts`. 1024px(`CHAT_WIDE_MEDIA`) 미만은 목록 화면과 **대화 전용 화면**(`useChatBare` — `Layout` 이 상단바·하단 탭바·사이드바를 그리지 않는다,
      방은 `visualViewport` 높이 · 뒤 페이지 스크롤 잠금 · [←]는 목록에서 왔으면 `navigate(-1)` 아니면 `replace('/messages')` — 기록이 쌓이지 않는다). 그 이상은 두 칸
      (`[340px_minmax(0,1fr)]`, 첫 방을 저절로 열고 방을 바꿔도 `replace`). `/messages` 에는 회사 푸터가 없다. ⚠️ 두 배치를 CSS 로 둘 다 그리지 말 것(소스 가드).
      - 입력 칸은 여러 줄 textarea — 마우스 화면은 Enter 보내기·Shift+Enter 줄바꿈, 손가락 화면은 Enter 줄바꿈(보내기는 단추). ⚠️ 한글 조합 중(`isComposing`·229) Enter 는 건드리지 않는다 ·
        글자 16px(iOS 확대 방지) · 2,000자 — 1,800자부터 숫자, 넘치면 [보내기]만 잠근다(말없이 자르지 않는다) · 방마다 쓰던 글은 이 탭에(sessionStorage, 로그아웃하면 지운다) ·
        [+] 사진(여러 장)·동영상·파일 · 사진 붙여넣기.
      - 보내는 말은 **줄을 세워** 하나씩(업로드 → 보내기) — 실패하면 그 자리에 [다시 보내기]/[지우기](글이 사라지지 않는다). 403·탈퇴(400)면 입력 줄 대신 이유 한 줄.
      - 새 말은 **맨 아래 근처(80px)일 때만** 따라 내려간다 — 위로 올려 읽는 중이면 [새 메시지 N]. 날짜(KST)가 바뀌는 자리에 구분 줄 · 말풍선 시각은 늘 '오후 8:46'.
      - 말풍선을 길게 누르면(마우스는 오른쪽 클릭·[⋯]) [복사] · [신고하기]. 말 속 http·https 주소는 눌린다 — **토막으로 그린다**(HTML 금지, `linkParts`).
      - 방 메뉴[⋯] — 홈페이지 보기 · 공모 보기 · 참여자(단톡, 주최 표시) · 알림 끄기/켜기 · 목록에서 숨기기 · 신고하기 · 차단하기/풀기. 창은 전부 `ChatSheet`(`role="dialog"` · Esc — 앱 뒤로가기가 창만 닫는다).
      - 목록 — [전체 · 안 읽음 · 1:1 · 공모 단체] · 찾기(휴대폰 돋보기, PC 늘 열림) · 미리보기 '나: …'/단톡 '보낸 사람: …' · 시각(오늘 시:분/어제/M.D/Y.M.D) ·
        받은 비회원 문의가 있으면 맨 위 '비회원 문의' 줄(안 읽은 수 · → [받은 문의], 규칙 82) · 빈 목록엔 [작가 둘러보기]·[모집공고 보기]. 얼굴은 **이름 첫 글자**(카카오 프로필 사진을 쓰지 않는다), 단톡은 포스터.
    - **맥락 카드(`ChatMessage.ref`)** — 화면은 `{type, id}` 만 보내고 **카드는 서버가 만든다**(`lib/chatRef.ts resolveChatRef` — 제목·한 줄·사진·링크).
      WORK(방 참여자의 작품만 · 탈퇴 작가 제외 · '제목, 연도' + '재료 · 크기' · `/portfolio/:id?work=`) · EXHIBITION(승인된 공모 · '주최 · M.D 마감') · SHOW · GALLERY(승인된 갤러리 · 지역).
      사진은 `ownFileUrl`, 읽을 때(`readChatRef`)는 사이트 안 주소만. 가장 최근 카드가 방 위에 고정된다(`chat-context`). SHOW 는 서버가 받지만 아직 여는 화면이 없다.
      ⚠️ 클라이언트가 보낸 제목·사진을 믿지 말 것(남의 이름으로 가짜 카드를 만들 수 있다). 작품 사진을 첨부로 붙이던 옛 방식(받는 작가가 그 작품 페이지로 못 갔다)은 없앴다.
    - **빈 1:1 방은 누구의 목록에도 없다**(D3) — `listChats` 가 `OR: [{kind:'GROUP'}, {messages: {some: {}}}]`. 첫 말을 보내면 양쪽에 뜬다. 주소로는 열린다.
    - **숨기기**(`ChatParticipant.hiddenAt`, 마이그레이션 `20261119120000_arttalk_renewal`) — `PATCH /chats/:id/hidden {hidden}`. 숨기면 읽음 처리 · 그 뒤 새 말이 오면(`lastMessageAt > hiddenAt`) 다시 보인다 · [되돌리기].
    - **차단**(`UserBlock`, `GET/POST /api/blocks` · `DELETE /api/blocks/:userId`) — 어느 쪽이 막았든 1:1 보내기·새 방 열기 **403**, 막힌 사람에겐 이유를 밝히지 않는다
      ('메시지를 보낼 수 없는 상대예요.' — 막은 사람에겐 '차단한 상대예요 [차단 풀기]'). 막은 사람의 목록·배지에서 그 1:1 방이 빠진다. **단톡은 그대로**(공모 운영이 끊기면 안 된다).
      차단하면 그 방 알림도 읽음 · 탈퇴하면 양쪽 차단 행을 지운다. 다시 찾아가는 곳은 [프로필] 탭 맨 아래 '차단한 사람'(`BlockedUsersSection`, 없으면 안 그린다).
    - **신고**(`ChatReport`, `POST /chats/:id/report {messageId?, reason: SPAM|ABUSE|SCAM|ETC, detail?}` — 규칙 33 을 닫는다) — 서버가 **사본**을 찍는다(그 말 앞뒤 4줄씩, 사람 신고는 최근 10줄).
      관리자는 남의 방을 못 연다(404 원칙) — 사본만 본다. 같은 사람이 같은 말을 두 번은 409 · 내 말 400 · 단톡의 사람(방) 신고 400(말을 골라서) · 남의 방 404.
      관리자 전원에게 `CHAT_REPORT` 알림(→ `/mypage?tab=report-manage`, 푸시 제목 'ArtTalk 신고'). 관리자 화면 `components/admin/ChatReportsSection.tsx`([확인할 것/처리한 것] · 처리함 · 문제없음 · 되돌리기 · [사용자 관리에서 보기] → `?tab=user-manage&role=&q=<이메일>` 로 그 회원을 찾은 채, `GET/PATCH /api/chat-reports`).
    - **보내기 한도**(`lib/chatSafety.ts`, 관리자 제외) — 말 30개/분(서버 메모리, 넘으면 429 '메시지를 너무 빨리 보내고 있어요') · **새 1:1 방 30개/24시간**(DB 로 센다 — `withKeyLock(directChats)` 안에서 **`tx` 만**:
      잠금 안에서 전역 prisma 를 부르면 풀이 바닥나 동시 35개에 8개만 열렸다). `NODE_ENV=test`·`DISABLE_RATE_LIMIT=true` 면 꺼진다(테스트는 `setChatLimitsForTest`).
    - 알림 합치기(`notifyChatMessage`)는 받는 사람마다 `withKeyLock(chatNotes)` 안에서 '있으면 고치고 없으면 만든다' — 동시에 온 말로 같은 방 알림이 두 줄 되던 것을 막는다. 탈퇴 회원은 뺀다.
    - 방 정보(`GET /chats/:id` 의 폴링이 아닌 응답) — `counterpart`(홈페이지 주소 · 갤러리 주인이면 갤러리 이름) · `operatorIds`(단톡 '주최' 표시, `exhibitionNotifyTargets`) · `context` · `canSend` · `blockReason`.
    - **ArtTalk 자리 = 상단바 종 바로 왼쪽 말풍선 아이콘**(`Navbar` 의 `aria-label="ArtTalk"` 링크 두 벌 — PC·휴대폰, 안 읽은 대화 수 배지, `/messages` 에 있으면 눌린 모양). 메뉴 맨 아래는 [1:1 문의 · 로그아웃] 한 줄.
      ⚠️ 하루 동안(2026-11-19) 메뉴 맨 위 줄이었다가 **2026-11-20 사용자 결정으로 종 옆 아이콘으로 되돌렸다**("우측 메뉴보다는 이모티콘만 해서 종 옆으로"). 메뉴에 ArtTalk 줄을 되살리지 말 것(`arttalk.test.ts` · e2e `30`).
      새 메시지는 이 말풍선의 숫자와 벨 알림(`CHAT_MESSAGE`)이 함께 알린다. 휴대폰 대화방(대화 전용 화면)에는 상단바 자체가 없다.
    - 1:1 공모 초대는 같은 날 **통째로 없앴다**(「1:1 공모 초대는 없앴다」 절) · 갤러리 [관심 작품] 카드에서 [문의하기]도 뺐다(홈페이지에서 하면 된다).
    - ⚠️⚠️ **단톡(공모방)은 운영자가 연다**(같은 날 사용자 결정 — "카톡 단체방 만드는 듯이"). 방은 지금처럼 승인 때 생기고 수락된 작가가 들어가지만,
      **운영자(작가가 아닌 참여자 — 갤러리 주인·운영 갤러리·관리자)의 첫 메시지 전에는 작가에게 없는 방**이다: 목록에서 빠지고 주소·보내기·끄기·숨기기·신고·읽음 모두 404.
      운영자의 첫 메시지가 `Chat.openedAt` 을 적고(같은 트랜잭션, 조건부 `updateMany` — 두 번 열리지 않는다) 그 말이 알림·푸시로 작가에게 간다.
      판정은 `lib/chat.ts groupClosedFor`/`canEnterChat` 하나(라우트 6곳)와 `listChats` 의 같은 조건. 작가는 운영자일 수 없으므로(지원은 작가만) **역할로 가른다**.
      운영자 화면의 빈 방 안내는 '첫 메시지를 보내면 작가들에게 이 방이 보여요.'(응답의 `opened`). 열린 뒤 수락된 작가는 들어오자마자 지난 말까지 본다.
      마이그레이션 `20261119180000_group_chat_opened_at` 이 **이미 말이 오간 단톡은 첫 메시지 시각으로 채워** 그대로 보이게 둔다(말 없는 방은 닫힌 채로 시작).
      ⚠️ 시험에서 작가가 단톡에 먼저 말하게 두지 말 것 — 운영자가 먼저 열어야 한다(e2e 29 의 `galleryOpensRoom`).
    - 앱(규칙 79) — 대화 푸시가 오면 `pokeChat(chatId)` 로 열린 방이 곧바로 받는다. 대화 화면에는 홈페이지 팝업이 뜨지 않는다(`nudgePlace` '/messages' 는 기다림).
    - ⚠️ **폴링 커서는 폴링만 올린다** — 내가 보낸 말의 id 로 올리면 그 사이 상대가 보낸 말(id 가 더 작다)을 다음 `?after=` 가 건너뛴다(구현 중 찾아 고침).
      빈 방은 첫 적재 뒤 커서를 0 으로(null 이면 폴링이 '첫 적재 전'으로 보고 계속 건너뛴다). 회귀 `useChatRoom.test.ts`(5 — 훅을 직접 돌린다).
    - 개인정보처리방침 1·2·3항에 ArtTalk 신고(대화 사본)·차단 기록을 적고 1·4항의 '초대 수락'을 뺐다(최종 수정일 2026-11-19).
    - 회귀: backend `chat-renewal.test.ts`(25 — 빈 방·탈퇴 상대·차단·숨기기·맥락 카드·방 정보·한도·알림 합치기·신고) · `chat.test.ts` · `push.test.ts` ·
      frontend `arttalk.test.ts`(19 — 캐시 규칙·소스 가드·메뉴) · `chatView.test.ts`(KST·미리보기·찾기·주소) · `native.test.ts` · `retiredApis.test.ts` ·
      e2e **`85-arttalk.spec.ts`(12)** · `29-chat`(새 화면 · 단톡은 운영자가 연다) · `04-report-moderation`(신고 → 관리자 처리) · `30`(메뉴) · `40`(방 오가기·기록).
      단톡 열기 회귀: backend `chat-renewal.test.ts`「단톡은 운영자가 연다」(4) · `chat-wiring.test.ts`.

88. **공모 흐름 개편 — 줄 목록 · 공모 한 건 화면 · 진행 띠 · 주 버튼 한 자리 · 넘어감 알림** (2026-11-20, 사용자 결정: 계획서 기본값 D1~D6 · 정산 '팔림' → **'판매'** ·
    정산 이의와 그 처리를 목업과 같게. 계획 `scratchpad/flow-review-2026-11/PLAN.md` · 진행 `PROGRESS.md` · 목업 https://claude.ai/artifact/4ajWRCuxACvWZ5WUKqFc7m)
    고치기 전: 카드 아코디언 안에 구역·탭이 겹겹이 있어 '지금 누를 것'의 자리가 단계마다 달랐고(모집 중엔 지원자 줄 맨 아래, 정산 끝엔 카드를 열고 약 1,000px 아래),
    같은 말을 카드·[운영] 탭·구역 안내에서 세 번 했으며, 작가 카드에는 단계 표시가 없었다. 단계가 넘어가도 상대에게 알림이 없는 곳이 셋이었다.
    - **목록은 줄, 일은 공모 한 건 화면**(D1) — 갤러리 [내 공모]·작가 [내 전시]는 `components/flow/ExhibitionRow.tsx` 줄('지금 할 일' → '기다리는 중' 묶음).
      줄 = 포스터 · 상태 + 한 줄(`gallerySubText`/`artistSubText` — 마감 D-n·조회수·확인 요청일) · 제목 · **진행 띠** · 지금 할 일 + 버튼.
      누르면 마이페이지 안에서 그 공모 화면 — 갤러리 `?tab=my-exhibitions&ex=<id>`(`components/workspace/ExhibitionWorkspace.tsx`) ·
      작가 `?tab=applications&ex=<id>`(`ArtistExhibitionWorkspace.tsx`). 목록 탭에는 프로필 카드가 없다(D4, `MyPage` 의 `listTab`).
      ⚠️ 줄에서 열면 push + `state.fromList` — [← 내 공모]·[← 내 전시]는 fromList 고 미저장이 없을 때만 `navigate(-1)`, 아니면 `replace` 로 목록
      (뒤로 가면 `useUnsavedChanges` 의 가드 기록이 한 번 더 물어 확인창이 두 번 떴다). 목록 스크롤은 `lib/listScroll.ts` 가 되살린다.
      줄의 할 일 버튼은 그 화면으로 **데려가서** 확인창을 연다(`state.act` — 도착해서 묻는다, 목록에서 바로 단계를 바꾸지 않는다).
    - **탭** — 갤러리 [지원자 · 출품 자료 · 정산 · 공지](정산이 끝나면 맨 앞 [요약]), [정산]은 전시 종료 전 잠김('전시를 종료하면 열려요').
      작가 [출품 자료 · 정산 · 공지 · 내 지원서](공모만 진행이면 공지·내 지원서). 탭은 화면 상태다 — `view=` 는 들어올 때만 읽고, 들른 탭은 숨겨 두고 떼지 않는다(쓰던 입력 보존).
      처음 열 탭은 단계로 정한다(`workspaceDefaultView`·`artistDefaultView`). 운영 알림 링크의 `view=`(`operationLink(id, view)`)가 그 탭으로 연다.
    - **주 버튼은 한 자리** — PC 는 진행 띠 아래 할 일 줄(`components/flow/TaskBar.tsx`, `data-task-bar`), 휴대폰은 하단 탭바 위 고정 줄
      (`data-workspace-bar`, `sticky bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-30`). 문구·버튼은 `lib/flowLabels.ts galleryNextTask`/`artistNextTask` 하나.
      드문 동작(공고 보기·되돌리기·전시 종료·공모 삭제)은 머리의 [⋯] '더 보기'(`MenuButton iconOnly`) — 막힌 항목은 잠기고 이유가 붙는다('판매·정산을 시작해서').
    - **진행 띠**(`components/flow/FlowStrip.tsx` · `flowStrip()`) 다섯 칸 모집/지원 · 전시 준비 · 전시 · 정산 · 마무리(공모만 진행은 둘). 칸 이름은 **기간**이지 누르는 동작이 아니다.
      지금 칸 `aria-current="step"`. 옛 4칸 스텝퍼(`StatusPanel` — 칸 이름이 동작이라 '전시 확정'에 동그라미가 쳐진 채 아래 글은 '지금 · 전시 준비')는 지웠다.
    - **단계 전환은 `hooks/useLifecycle.tsx`** — 확인창 문구는 옛 그대로(규칙 59). ⚠️ 2026-11-21 부터 **모집 마감은 되돌릴 수 없고 접수가 끝난 뒤 수락만(거절 없음) ·
      남은 검토 대기는 할 일 줄의 [선정 마치기] · 정원을 다 뽑았을 때 · 선정 마감일이 지나면 · 전시 확정·종료 때 미선정(알림 없음)** — 규칙 90. (2026-11-20~21 의 D2 체크 + 결과 알림은 없앴다.)
    - **지원자 심사**(`components/shared/ApplicantManager.tsx`) — 1180px 이상 두 칸(목록 | 지원서 + 결정 줄), 그 아래는 **한 장씩 창**(`role="dialog"` '<이름> 지원서' ·
      `data-decision-bar` = 정원 한 줄 + [거절 1 | 수락하기 2]). 결정하면 **다음 검토 대기**로 넘어가고 없으면 닫힌다(접고 → 찾고 → 펼치지 않는다).
      도구(모집 인원 변경 · 추가 질문 수정 · 지원서 전체 받기 · 초대 코드)는 640px 이상 글자 버튼, 그 아래 [관리 ▾]. 일괄 선택은 검토 대기 줄에만(규칙 59), 고르는 동안 하단 고정 줄은 숨는다.
    - **넘어감 알림 3종**(D3, `backend/src/lib/flowNotify.ts`) — `SUBMISSION_RECEIVED`(갤러리 · 작가가 출품 자료를 냈을 때 '○○님이 냈어요 (2/5)' →
      다 모이면 '모두 모였어요 (5/5). 전시를 확정하세요.' · **공모마다 안 읽은 한 줄로 고쳐 쓴다**(`withKeyLock(LOCK_NS.submissionNotes)`, `REPUSH_TYPES`)) ·
      `EXHIBITION_CONFIRMED`(수락 작가 → `artistExhibitionLink`) · `SETTLEMENT_ALL_APPROVED`(갤러리 · 작가 전원 확인, 3일 자동 확인 포함). 푸시 제목 '출품 자료'·'전시 확정'·'정산 확인'.
      `SETTLEMENT_ISSUE` 문구는 `"<공모>" 정산에 ○○님이 이의를 남겼어요: <글>`(링크 `view=settlement`).
    - **정산** — 표는 `components/operation/SettlementSection.tsx`, 상태·변이·주 버튼은 `settlementController.tsx useSettlementController` — 공모 화면이 들고 할 일 줄과 표에 같이 준다
      (규칙 26 의 지문·재확인·자동 확인 그대로). 열 이름 **'판매'**(체크 '<작품> 판매' · 칸 '<작품> 판매가'). 이의 처리 한 줄기:
      작가 [이의 제기] → 창(`SettlementIssueDialog` — 다시 보낼 땐 지난 글이 채워져 있다) → 갤러리 할 일 줄 '○○ 님(외 N명)이 정산에 이의를 남겼어요' + 그 작가 머리의 이의 글(`data-settle-issue`)
      → 금액을 고치면 주 버튼이 '저장하고 ○○ 님에게 다시 요청' → 작가 [정산 확인] → '모두 확인했어요' → [정산 완료].
      작가 정산 탭은 **내 정산액이 맨 위**(`data-my-settlement`), 답하는 줄 `data-settle-bar`([이의 제기]·[정산 확인]), 확인하면 줄이 사라지고 '확인했어요'.
    - **요약 탭**(`components/workspace/WorkspaceSummary.tsx`, 정산 완료 뒤 첫 탭) — 참여 작가·출품작·판매·판매 합계·작가 지급 · 판매작 홍보 이미지·지난 전시 보기·새 공모 등록 · 기록 내려받기.
      작가에겐 정산 완료 뒤 [갤러리 리뷰 쓰기](D6, `/galleries/:id?tab=reviews`).
    - **지원서 약관은 [지원하기] 확인 창 안**(D5, `SubmitSheet` — 등록 화면 셋과 같은 부품, 규칙 84) · 약관 판본은 그대로 · 맨 위 회색 안내 상자는 없앴다(채웠으면 [홈페이지 내용으로 다시 채우기] 한 줄).
    - **옛 운영 주소 `/exhibitions/:id/operation/new` 는 살아 있다**(나간 알림이 들고 있다) — 갤러리 → [내 공모]의 그 공모(`view=` 유지) · 작가 → [내 전시]의 그 전시 ·
      관리자 → 같은 공모 화면을 단독으로(돌아갈 곳은 `operatorWorkspace().listHref` — 규칙 61). 아트링크 주최 공모는 [주최 공모]의 그 공모 화면으로 보낸다(규칙 89, `view=` 유지). 갤러리가 올린 공모를 관리자가 보면 [지원자] 탭은 조회 안내뿐(수락·거절은 그 갤러리).
      지운 것: `StatusPanel` · `ArtistOperationPanel` · 옛 클래식 운영 페이지(`OperationClassicPage`, 라우트 없음).
    - ⚠️ **하단 고정 줄(z-30)이 있는 화면의 떠 있는 메뉴는 그 위(`MenuButton` z-[35])이고, 아래가 막히면 위로 · 화면 밖으로 나가면 반대쪽 끝에 맞춘다**
      (그려 본 뒤 `getBoundingClientRect`·`elementFromPoint` 로 재서 `data-up`·`data-flip-x` 를 단다). 둘 다 실제로 났다 — 휴대폰에서 [내려받기]의 [작품 원본] 이 고정 줄에 깔려 안 눌렸고(E2E,
      같은 z-30 이라 DOM 뒤의 줄이 이겼다), 왼쪽에 놓인 [내려받기]의 메뉴가 오른쪽 끝 맞춤이라 화면 왼쪽 밖으로 잘렸다(앱 — 항목 가운데는 화면 안이라 누르는 검사로는 안 잡혔다).
    - ⚠️ 목록·공모 화면의 쿼리(내 공모 요약·내 지원·운영 접근·지원자)는 `staleTime: 0 · refetchOnMount: 'always'` — 알림을 눌러 왔는데 옛 단계가 보이면 안 된다(앱 점검에서 잡았다).
      작가 화면은 내 지원 응답에 운영 접근(`confirmed`·`ended`·`settledAt`…)을 덧씌워 단계를 정한다.
    - **신뢰성 점검(2026-11-21, TC 190 — 결과 `scratchpad/flow-review-2026-11/RESULTS.md`)에서 정한 것 — 되돌리지 말 것**:
      - ⚠️⚠️ **단계가 '바뀌는 순간'은 한 요청만 차지한다** — 모집 마감·전시 확정·정산 확인 요청·정산 완료는 트랜잭션 안의 조건부 갱신
        (`updateMany({ where: { …: false/null } })` 의 `count === 1`)으로 판정하고, 이긴 요청만 알린다. 그냥 `update` 면 동시에 두 번 누를 때 알림이 두 통이었다(S2·S3·S13).
        정산 요청은 늦은 쪽이 400 '이미 정산 확인을 요청했습니다.'(예전 409 '이미 사용 중인 값입니다.' — S14), 완료는 400 '이미 정산이 완료되었습니다.'.
      - 모집 마감의 미선정 처리(규칙 90 — 마감을 차지한 트랜잭션 안, 알림 없음)는 상태 조건 UPDATE 로 검토 대기만 바꾼다. 지원 상태 수동 변경은 '읽은 상태 그대로일 때만'
        (`changeIfUnchanged`) — 그사이 다른 곳에서 같은 결정을 했으면 알림 없이 같은 답, 다른 결정이면 409 '방금 다른 곳에서 이 지원의 상태가 바뀌었어요. 새로고침해 주세요.'.
        정산 확인 알림(`SETTLEMENT_ALL_APPROVED`)은 확인으로 **바뀐 순간**에만(이미 확인한 작가가 또 눌러도 안 간다 — S10). 출품 자료 알림은 문구가 같으면 고쳐 쓰지 않는다(다시 울리지 않게 — S9).
      - ⚠️ **연타 방지는 state 가 아니라 ref** — `ConfirmDialog`(닫히는 동안 남는 옛 버튼도 같은 값을 본다) · 작가 [정산 확인]·[이의 보내기] · 미선정 [확인](보내는 중 잠금) ·
        할 일 버튼(`TaskButton`)·목록 줄 버튼(`ExhibitionRow`)은 0.4초. `isPending`·`disabled` 는 한 박자 늦게 켜져 두 번 톡 치면 요청이 두 번 갔다(S12 · ART-03).
      - 공모 화면은 **같은 주소로 다시 들어오면(그 공모의 알림 — location.key) 다시 받고 탭을 다시 정한다**(S5) · 한 번 쓴 `act` 는 기록에서 지운다(새로고침에 확인창이 다시 뜨지 않게 — S4) ·
        숫자(지원자·출품 자료·정산)가 다 오기 전엔 할 일을 말하지 않고(`countsReady`), 못 받으면 이유를 말한다(`countsFailed` · 정산 표 '불러오지 못했어요 [다시 시도]') ·
        열 수 없는 탭(`view=settlement` 인데 전시 전)이면 단계 기본 탭.
      - ⚠️⚠️ **공모 화면은 공모 번호로 새로 시작한다(`key`)** — MyPage 두 곳과 관리자 단독 화면(`OperationPage`) 모두. 단독 화면만 없어서, 관리자가 공모 A 를 보다 벨의 공모 B 알림을 누르면
        **A 에서 쓰던 저장 안 한 정산 입력이 B 화면에 남았다**(그대로 저장하면 A 의 값이 B 에 — e2e 89 WS-09).
      - 사람이 고친 정산 입력은 다시 받은 서버 값으로 덮지 않는다(`edited` + 미저장 — 망 재연결이 판매가를 덮었다, S7). 정산 변이·작가 응답이 실패하면 다시 받는다(옛 할 일이 남지 않게).
      - ⚠️ **벨·앱 안 알림 배너는 옮기기 전에 '저장 안 한 입력'을 묻는다**(`confirmLeaveUnsaved`, `hooks/useUnsavedChanges.ts`) — 이탈 가드는 링크·뒤로가기·새로고침만 보고 `navigate()` 는 못 봐서,
        정산 금액을 쓰다 벨 알림을 누르면 말없이 사라졌다(e2e 89 REL-20). `navigate()` 로 페이지를 옮기는 새 길을 만들면 이걸 먼저 부를 것.
      - 자판이 뜨면(앱) 공모 흐름의 고정 줄 다섯(공모 화면 · 출품 자료 · 작가 정산 · 지원서 · 지원자 일괄)은 탭바 자리로 내려온다(`tabbar-hidden:bottom-0` — 위 '하단 고정 탭바').
        같은 날 사용자 결정으로 흐름 밖 셋(등록 화면 셋의 `StickySubmitBar` · 홈페이지 편집 저장 바 · 포트폴리오 만들기 `MakerBar`)도. 공고 상세 [지원하기] 줄만 뺐다(그 화면엔 글 칸이 없다).
        `flowWorkspace.test.ts` 가 소스 전체에서 탭바 위 고정 줄(`bottom-[calc(3.5rem+1px+…)]`)을 찾아 막는다 — 새 줄을 만들면 `tabbar-hidden:bottom-0` 을 함께 달 것.
      - ⚠️⚠️ **로그인이 풀려도 쓰던 입력은 남는다**(2026-11-21 사용자 결정 "남겨", `lib/authStash.ts`). 로그인(7일)이 끝나면 **아무 요청이나**(30초마다 도는 알림 숫자도) 401 을 받는 순간
        로그아웃되는데, 다시 로그인해 같은 화면으로 와도 쓰던 정산·출품 자료·지원서가 사라져 있었다. 지금은 입력 화면이 '저장 안 된 것'을 내주는 함수를 등록하고(`useStashOnAuthLoss`)
        인터셉터가 로그아웃 **직전**에 그걸 이 기기(localStorage, 계정 번호별 · 3일)에 적는다(`stashBeforeAuthLoss` → `logout({ expired: true })`). 다시 로그인해 그 화면이 뜨면 **처음 받은 서버 값 위에**
        얹고(저장은 사람이 — 저장 안 된 변경으로 보인다) 지운다 · 알림 글 '…되살렸어요'. 공모 화면은 그 탭부터 연다(정산 · 출품 자료, 갤러리 대신 입력은 그 작가를 펼친 채로).
        사람이 [로그아웃]을 누르면 전부 지운다(`logout()` — expired 가 아니면 `clearAuthStashes`). ⚠️ 입력 칸이 긴 화면을 새로 만들면 여기에 붙일 것.
        ⚠️ 되살린 값은 **그 data 객체에만** 얹는다(`restore` ref) — 개발 모드(StrictMode)가 effect 를 다시 돌려도 같은 값이면 다시 얹고, 그 뒤 새로 받은 값에는 얹지 않는다.
      - ⚠️⚠️ **`useUnsavedChanges` 의 가드 항목 걷기는 microtask 로 미룬다**(같은 날) — 입력이 남은 채 로그인이 풀리면 ProtectedRoute 의 `<Navigate to="/login" replace>` 보다
        이 정리(`history.back()`)가 먼저 돌아, /login 으로 바뀐 기록을 그 back() 이 되감았다 → **로그아웃된 채 빈 마이페이지**에 멈췄다(이 개편 전부터). 이동이 끝난 뒤 지금 기록이 가드 항목일 때만 걷는다.
      - 새 지원자 알림(`NEW_APPLICANT`)은 **공모 제목으로 시작**하고(`"<공모>"에 ○○님이 지원했어요.` · 초대 코드 참여도) **그 공모 화면의 [지원자] 탭**으로 간다(`operationLink(id, 'applicants')` —
        예전엔 '"<갤러리>" 갤러리의 공모에 새로운 지원자…' + 공개 공고 상세라, 공모가 여럿인 갤러리는 어느 공모인지 몰랐다).
    - 확인용 데이터: `cd backend && npx tsx scripts/seed-gallery-artists.ts && npx tsx scripts/seed-flow-stages.ts`(데모 DB 전용, `--clean`) · 앱 푸시 `bash scratchpad/flow-review-2026-11/pushkit.sh`(데모 DB 전용).
    - 회귀: backend `flow-transitions.test.ts`(17 — 알림 3종·한 줄 합치기·남은 검토 대기 미선정·이의 문구) · frontend `flowWorkspace.test.ts`(28) · `flowLabels`·`flowFixes`·`operationLinks` 갱신 ·
      e2e **`86-flow-workspace.spec.ts`(4 — 할 일 버튼 → 확인창 → 확정 알림 · 휴대폰 하단 줄 hit-test · 모집 마감(규칙 90) · 한 장씩 심사 · 이의 → 다시 요청 → 확인 → 정산 완료 → 요약 · 리뷰 쓰기)** ·
      03·17·21·22·23·24·27·28·33·35·55·60·63·66·71 을 새 화면으로(도우미 `openExhibitionWorkspace`·`openOperation`·`workspace`·`workspaceTab`·`taskButton`·`openApplicantManager`·
      `acceptApplicant`·`closeApplicantSheet`·`applicantTool`·`openArtistExhibition`·`artistTab`) · 하니스 `scratchpad/flow-review-2026-11/walk.cjs`(크롬·`ENGINE=webkit` × PC·휴대폰, 가로 넘침·하단 줄 hit-test).
      신뢰성(2026-11-21): backend **`flow-reliability.test.ts`(20 — 동시성은 6회 반복)** · frontend `flowWorkspace.test.ts`(35)·`native.test.ts` · e2e **`87-flow-reliability`(19) · `88-flow-journeys`(11 — 실유저 여정) ·
      `89-flow-edges`(12) · `90-flow-p1`(9 — 로그인 만료 3 포함)** · frontend `authStash.test.ts`(7) · backend `notification.test.ts`「새 지원자 알림은 공모 제목으로」 ·
      하니스 `walk-widths.cjs`(8폭 × 단계 13, 크롬·사파리 엔진 302씩) · TC 목록 `TESTCASES.md`(190).

89. **관리자 화면 개편 — 메뉴 묶음·배지 · 통계 탭 · 승인 관리 · 주최 공모 줄 목록 · 사용자 관리 표 · 운영 조회 · 혜택 폐지** (2026-11-21, 사용자: "가독성·사용성이 매우 떨어진다 → 목업부터" → "깔때기 둘은 빼고 계획대로". 계획·진단 `scratchpad/admin-review-2026-11/PLAN.md` · 목업 https://claude.ai/artifact/MSkk8cJmtv1r9PquZuNAns)
    고치기 전(실측): 관리자 탭마다 프로필 카드가 PC 첫 화면의 45% · 메뉴 13개가 한 줄 · 사용자 관리는 쪽 나눔 없이 한 줄 106~124px(작가 179명 ≈ 19,000px)·역할 select 를 고르는 즉시 바뀜 ·
    운영 조회는 상세가 목록 **아래** · 승인 관리는 포스터를 가로 띠로 자르고 수정 요청을 영문 키·JSON 그대로 · 같은 공모·작가·갤러리가 세 화면에 흩어짐 · 통계에 가입·지원·공모 숫자가 없었다.
    - **메뉴**(`lib/myPageMenu.ts`): 묶음 다섯 — 운영(통계 · 승인 관리 · 신고 관리 · 1:1 문의) / 공모(주최 공모 · 운영 조회) / 회원(사용자 관리) / 화면 관리(히어로 · 이달의 갤러리 · 광고) / 도구(할 일 보드 · 개발자 도구).
      `MyPageTab.group`(머리말) · `badge`(처리할 일 수). **관리자 첫 화면은 [통계]**(`defaultTabFor` — `/mypage` 쿼리 없음) · [프로필]은 숨은 탭이고 맨 아래 줄(`footerLinksFor`, 다른 역할은 그 자리가 [1:1 문의]).
      ⚠️ `myPageHref(tab, role)`·`tabHref(tab, userId, role)` 는 **역할을 받는다** — 기본 탭만 쿼리를 뗀다. 관리자 [1:1 문의]는 메뉴 항목(`linkTo: '/support'`)이고 고객센터는 관리자에게 문의 목록을 FAQ 위에 둔다.
      관리자 화면(프로필 말고)에는 프로필 카드를 그리지 않는다(`MyPage adminWork`).
    - **처리할 일 수 하나**(`GET /admin/todo-counts` ← `lib/adminConsole.ts todoCounts`, 화면 `hooks/useAdminTodo.ts` 1분): 승인 대기 · 신고(ArtTalk OPEN + 확인 안 한 소식 신고) · 1:1 문의 OPEN ·
      직접 운영(운영 갤러리 없는) 주최 공모의 검토 대기 · 3일 안 마감(주최) · **멈춘 공모**. 메뉴 배지·휴대폰 [메뉴] 점·통계 요약이 **같은 값**이다 — 화면마다 따로 세지 말 것.
      **멈춘 공모**(`stallOf`, 순서가 우선순위): 정산 이의 → 전시 끝나고 7일 넘게 [전시 종료]/정산 요청 전 → 접수 마감 지나 3일 넘게 검토 대기. ⚠️ 전시가 끝나고 **20일**(`STALE_AFTER_DAYS`)이 지나도록
      정산을 시작 안 했으면 이미 '종료'로 정리된 공모라 세지 않는다(데모에서 139일째가 맨 위에 남았다).
    - **통계** = 기간(7·30·90) + 탭 [요약 · 방문 · 회원 · 공모·지원 · 갤러리·전시 · 기능 사용](`components/admin/AdminStatsSection.tsx` + `stats/StatsTabs.tsx`, 서버 `lib/adminStats.ts` · `GET /admin/stats/{summary|members|calls|galleries|usage}`).
      [요약] 지금 처리할 일 · 기간 KPI 5(앞 기간과 견줌) · 일간 방문자 · 주별 신규 가입 · 멈춘 공모 · 공모 성과(조회→지원 · 첨부 받음) · 운영 속도(승인·문의·지원·신고에 걸린 시간 중간값).
      [방문]은 원래 일간 방문자 · 비회원 둘러보기, [기능 사용]에 PDF 저장(규칙 58·62·64 그대로).
      ⚠️ **깔때기(비회원 → 가입 · 가입한 작가 → 지원)는 넣지 않는다**(사용자 결정 "별로 필요없을듯" — 프론트 테스트가 막는다).
      ⚠️ 집계는 count·groupBy·작은 select 만 · 같은 기간 1분 저장(테스트에선 끔) — 행을 통째로 끌어오지 말 것(규칙 64 의 450MB 사고).
      '많이 보는데 지원이 없어요' 점은 **첨부파일이 없는**(아트링크에서 지원받는) 모집 중 공모만 — 첨부로 바깥 접수하는 공고는 지원 0 이 정상이라 '첨부 받음'으로 본다.
    - **새로 기록하는 것 둘**(마이그레이션 `20261121120000_admin_console`): ① `reviewedAt`(Gallery·Exhibition·Show) · `decidedAt`(ApprovalRequest) — 승인·거절·삭제 결정 때 적는다(처리한 요청 · 운영 속도).
      지난 것은 그때 보낸 승인 알림 시각으로 채웠다(`Notification APPROVAL_RESULT` 의 linkUrl). ② `ExhibitionAttachmentHit`(공모 × KST 날짜 × 수) — 공고 상세의 첨부를 누르면
      `POST /exhibitions/:id/attachment-hit`(로그인 없이 · 늘 204 · 관리자·그 공모 운영자는 안 셈 · `INSERT … ON CONFLICT DO UPDATE` 한 문장 — 규칙 46). 누가 받았는지는 남기지 않는다.
    - **승인 관리**(`components/admin/ApprovalsSection.tsx`): [기다리는 요청 · 처리한 요청](`GET /approvals/history`). 넓은 화면(≥1280) 목록 | 한 건 + 결정 줄, 좁은 화면 목록 → 한 건 창(`DetailPane`).
      오래 기다린 순 · 종류로 거름 · 결정하면 **다음 요청으로** · 거절은 자주 쓰는 사유를 골라 채우고 고쳐 쓴다(사유 없으면 잠김) · 삭제 요청은 확인창. 한 건 = 공고와 같은 모양(포스터 **contain** ·
      일정 띠 `ScheduleStrip` · 첨부 · 소개 접기) + **등록한 곳**(`GET /approvals` 의 `place` — 갤러리 상태·지난 공모·반려·정산·가입 계정 인증·최근 접속). 수정 요청은 '지금 → 바꾸려는 값'(`current`, 한글 항목 이름)과 지금 그 공모의 지원·수락.
      옛 '등록 관리'(승인된 것 삭제)는 [운영 조회]의 한 건 칸으로 옮겼다.
    - **주최 공모**(`HostedExhibitionsSection.tsx`): 줄 목록 [모집 중 · 마감 · 전체] · 정렬(마감 가까운 순 · 조회 · 최근 등록) · 찾기 · 줄 = 마감 · 운영 · 조회 · 지원(검토 대기 빨간 점 · 첨부 받음) · 수락 · [⋯].
      줄을 누르면 갤러리 [내 공모]와 **같은 공모 한 건 화면**(`ExhibitionWorkspace backLabel="주최 공모" extraMenu`) — `?tab=hosted-exhibitions&ex=<id>`(옛 `&panel=applicants` 는 지원자 탭). 등록은 전용 화면 `&new=1`.
      운영 주소(`/exhibitions/:id/operation/new` — 알림·공고 상세)로 아트링크 주최 공모를 열면 이 화면으로 보낸다(갤러리가 [내 공모]로 가는 것과 같다 — [← 주최 공모]가 같은 공모를 또 여는 일이 없게).
      제목·소개 · 추가 질문 · 운영 갤러리 변경 · 삭제는 [⋯](공모 화면의 [⋯] 에도 앞의 셋). 옛 큰 카드·인라인 `ApplicantManager` 는 없다.
    - **사용자 관리**(`UserManageSection.tsx`, `GET /admin/users?paged=1` — 옛 배열 응답은 필진 찾기 등이 그대로 쓴다): 탭에 수 · 찾기(이름·이메일·닉네임·@주소, 치는 대로) · 걸러 보기(작품 없음 · 지원한 적 없음 · 이번 주 가입) · 정렬 · 50명씩.
      줄 = 가입(방법) · 최근 접속 · **최근 7일 칸 일곱**(단위는 '날' — 규칙 58) · 작품 · 지원. 줄을 누르면 회원 한 명(`GET /admin/users/:id/summary` — 방문 7/30일 · 홈페이지 4칸 · 활동 · **지원 이력**(옛 운영 조회 '작가 지원이력') · 가진 갤러리).
      ⚠️ 역할은 **확인창을 거쳐** 바꾼다(고르는 즉시 바뀌던 select 를 되살리지 말 것).
    - **운영 조회**(`OversightSection.tsx` + `lib/adminOversight.ts`): 탭 [공모 · 갤러리 · 전시](`GET /admin/shows` 신설). 공모는 단계(모집 중 · 전시 준비 · 전시 · 정산 · 마무리 · 승인 대기/반려 — `stageOf`, 갤러리 [내 공모]와 같은 말) ·
      주최로 거르고 멈춘 공모가 위로. 줄 데이터는 `lib/adminConsole.ts adminExhibitionRows`(숫자 `counts` · `stall`). 한 건 = 진행 띠 · 숫자 넷 · 지원자(첫 지원 / 이 갤러리 n번째, 펼치면 지원서) · [공모 화면 열기] · 삭제(확인창).
      `?ex=<id>` 로 들어오면 그 공모를 연 채로(규칙 61 의 링크 그대로). 조회 전용 — 갤러리 주최 공모의 수락·거절은 그 갤러리의 일이다.
    - 공용 부품 `components/admin/AdminUi.tsx`(머리 · `ChoiceLinks` 글자 단추 거르기 · `SearchBox` · `DetailPane` 옆 칸/창 · `NumberTile`) · 말 `lib/adminFormat.ts`. 표의 줄은 **줄 전체를 누른다**(제목 단추의 `after:absolute after:inset-0`, 줄 안 다른 단추는 `relative z-10`).
    - **혜택 관리 폐지** — 관리 탭 · `/api/benefits` 라우트 · 시드 · `BenefitsPage` 를 지웠다. `Benefit` 표는 남긴다(데이터 보존, `ExhibitionInvite` 와 같은 방식) · `/benefits` 는 홈으로(옛 링크) · 예약 핸들 `benefits` 그대로.
    - 확인용 데이터: `cd backend && npx tsx scripts/seed-admin-demo.ts`(데모 DB 전용 — 주최 공모 4 · 승인 대기 갤러리 · 수정 요청 · 문의, `--clean`). ⚠️ 복제본(`artlink_prod`)의 관리자 셋은 **실제 계정**이다 — 관리자 화면 확인은 데모 DB 에서만.
      하니스 `scratchpad/admin-review-2026-11/shots-after.cjs`(PC·휴대폰 · `webkit` — 가로 넘침 · 누를 것 크기 · 페이지 오류).
    - 회귀: backend `admin-console.test.ts`(12) · `admin-oversight.test.ts` · `operations-extended.test.ts`(혜택 404) · frontend `adminConsole.test.ts` · `myPageMenu.test.ts` · `adminUserVisits.test.ts` ·
      e2e `07`·`15`(도우미 `openApproval`) · `19` · `59`·`64`([통계] 탭) · `63`·`88` JRN-03(아트링크 주최는 [주최 공모]로) · `66` · `70` · `71`·`76`(도우미 `hostedRow`·`hostedMenu`) · `04` — 관련 19개 파일 83개 통과(2026-11-21).

90. **모집 마감은 되돌릴 수 없다 · 수락만(거절 버튼 없음) · 선정이 끝나면(선정 마감일 · [선정 마치기] · 정원을 다 뽑음 · 전시 확정·종료) 남은 검토 대기는 미선정(알림 없음 · 되돌릴 수 없다) · 작가의 지원서 고치기·취소** (2026-11-21, 사용자:
    "마감된 공고에서는 검토 대기 할 필요 없을 듯" → "모집 마감은 되돌릴 수 없게" → "수락 및 거절은 마감 후에만" → **"직접 거절은 없이 있는 사람들 중에서 수락만 — 안 뽑으면 그게 거절 ·
    선정 후에는 되돌릴 수 없게"** → **"[선정 마치기]보다 선정 마감일"** → "이미 올라간 공고는 그대로, 새 공고부터 · 선정 마감일은 고칠 수 있게 · 3일 전부터 공고 주인에게 알림" →
    (배포 뒤) **"그전에 끝내거나 더 적게 뽑고 끝내거나 아무도 안 뽑을 때 [선정 마치기]가 필요 · [⋯] 안에 있으면 있는지도 모른다"** → **"정원 다 뽑으면 자동으로 선정 마치기"**.
    목업 https://claude.ai/artifact/8Qku8cRnAxPjq9MQWZM92m (그 전 판 RSCuq6jviVPADk2dMtPitW) · 계획 `scratchpad/application-edit-2026-11/PLAN.md`)
    - **두 시기가 겹치지 않는다** — 접수 중엔 **작가가** 지원서를 고치거나 취소하고(갤러리는 읽기만), 접수가 끝나면 **갤러리가** 수락한다(작가는 못 바꾼다).
      **접수가 끝났다 = 모집 마감을 눌렀거나 접수 마감일이 지났다(KST)** — 마감을 안 눌렀다고 아무도 못 뽑으면 안 된다(그 공고는 선정 마감일에 전원 미선정이 된다).
      규칙 한 곳 — 서버 `backend/src/lib/applicationWindow.ts`(`selectionStarted`·`selectionDeadlinePassed`) ↔ 화면 `frontend/src/lib/applicationWindow.ts`(거울 — 테스트가 서버 소스와 대조한다).
      화면의 단계·할 일도 같은 판정(`flowLabels.recruitmentOver`): 접수 마감일이 지나면 [모집 마감]을 안 눌러도 '전시 준비'(공모만 진행은 '선정 중')·선정이 할 일이다.
    - **수락만 한다 — 거절은 따로 없다.** `PATCH /exhibitions/:id/applications/:appId` 에 `REJECTED` 는 **400 `NO_REJECT`**(관리자도 · 개발자 도구의 '수락 되돌리기'만 예외) ·
      수락은 **검토 대기만** — 결과가 난 지원(수락·미선정·옛 화면에서 거절한 것)은 바꾸지 않는다(`SELECTION_FINISHED` '선정이 끝나 수락할 수 없어요.' / `ALREADY_DECIDED`) ·
      접수 중 **400 `DECIDE_AFTER_CLOSE`**('접수가 끝난 뒤에 수락할 수 있어요.') · 선정 마감일 뒤 **400 `SELECTION_OVER`**. 초대 코드(`/join/:code`, 규칙 57)는 그대로 접수 중에도 바로 수락된다.
      화면(`ApplicantManager`): [거절]·[선택 거절]·[수락으로 바꾸기]가 **없다** — 결정 줄은 [수락하기] 하나 · 거르기 탭은 '전체 · 검토 대기 · 수락 · 미선정'(검토 대기·미선정은 있을 때만) ·
      휴대폰 지원서 창의 정원 줄 오른쪽에 '선정 마감 D-n'(3일 안이면 빨강). 미선정 줄은 버튼 없이 까닭만: '미선정 — 선정 마감일이 지나 바꿀 수 없어요.' / '미선정 — 선정이 끝나 바꿀 수 없어요.'
      (지원서 머리엔 '선정 마감일 M.D(요)까지 수락하지 않아 미선정이 됐어요.' — `closedOutByDeadline` 으로 날짜 때문인지 가른다). 작가 화면은 그냥 미선정('이번 공모에서는 선정되지 않았어요.').
    - **선정 마감일**(`Exhibition.selectionDeadline`, 마이그레이션 `20261121180000_selection_deadline`) — **새로 올리는 공고는 필수**(등록 두 곳 `withStageRules` · 공모만 진행도 받는다).
      접수 마감 다음 날 ~ 출품 자료 마감 전날(`lib/selectionDeadline.ts assertSelectionOrder` — KST 달력 날짜. 출품 자료 마감 변경·날짜를 바꾸는 수정 요청 승인도 이 순서를 지킨다).
      등록 달력의 '선정 마감일' 칸(`ex-selection`/`hosted-selection`, gap 1 — 전시까지면 출품 자료 마감과 한 줄, 공모만 진행이면 두 칸 너비) · 한눈에 줄 '선정 ~M/D' · 공고 상세 일정 띠 '선정 마감'.
      - 지나면(KST — **당일은 하루 종일 수락**) 남은 검토 대기는 **알림 없이** 미선정(`closeOutExpiredSelections` — `closedOutAt`). 스케줄러가 없어 **읽기에 얹는다**: 지원자 목록·작가의 내 지원 목록은
        읽기 직전에 그 공모·그 작가 것을, 공개 목록·내 공모·운영 요약·공모 상세는 1분 스로틀로 전체를(`sweepSelectionDeadlines`). 수락 라우트가 날짜로 막으므로 훑기가 늦어도 늦게 수락되지 않는다.
      - **[선정 마감일 변경]** `PATCH /exhibitions/:id/selection-deadline` — **지나기 전까지** · 새 날짜도 오늘 이후 · 같은 순서 규칙 · 권한은 모집 인원과 같다(갤러리 주최 = 그 갤러리 ·
        아트링크 주최 = 관리자만) · 날짜가 없는 옛 공고엔 새로 정하지 않는다. 화면: [지원자] 도구 줄(휴대폰은 [관리] 메뉴) → 달력(`SchedulePicker ceiling` = 출품 자료 마감 전날).
      - **3일 전부터 당일까지 매일 한 번 운영자에게 알림** `SELECTION_DEADLINE`(`exhibitionNotifyTargets` · refKey `selection-deadline:<공모>:<선정 마감일>:<D-n>` — 같은 날 두 번 안 가고, 날짜를 늦추면 새 날짜의 D-3 부터 다시 간다 · 검토 대기가 남았고
        접수가 끝났을 때만 · → 그 공모 화면 [지원자] 탭 · 푸시 제목 '선정 마감'): `"<공모>" 선정 마감까지 n일 남았어요 (M.D). 검토 대기 N명이 남아 있어요.` /
        당일 `"<공모>" 선정 마감이 오늘이에요. 오늘이 지나면 검토 대기 N명은 미선정이 돼요.`
      - 할 일 줄 'M.D(요)까지 선정하세요 · 검토 대기 N명' + 아래 작은 줄 '그날이 지나면 수락하지 않은 지원자는 미선정이 돼요'(`NextTask.note`) · 진행 띠 모집 칸 '선정 마감 M.D(요) · D-n'(3일 안 빨강) ·
        목록 보조 글 '선정 마감 D-n' · 작가 '심사 중' 안내 'M.D(요)까지 선정 결과가 나와요.'(`artistPendingText` — 미선정은 알림이 없어 '결과는 알림으로'라고 하지 않는다).
    - **[선정 마치기]는 모든 공고 · 할 일 줄의 버튼**(2026-11-21 배포 뒤 사용자 결정 — 그 전엔 옛 공고만 [⋯] 메뉴 안이었다) — `POST /operations/:id/finish-selection`(접수가 끝난 뒤 ·
      선정 마감일이 있어도 그날을 기다리지 않고 지금). 선정 중 할 일(`galleryNextTask`)의 주 버튼이고 휴대폰은 아래 고정 줄, [내 공모] 목록 줄도 같은 버튼(눌러 오면 도착해서 확인창 — `act: 'finish-selection'`).
      ⚠️ **[⋯] 메뉴에 되살리지 말 것**(사용자: "있는지도 모르겠다"). 확인창(`useLifecycle` 'finish', 수는 그릴 때 센다): 빨간 줄 '선정을 마치면 되돌릴 수 없어요.' · '수락한 N명으로 선정을 마쳐요.' ·
      '수락하지 않은 M명은 미선정이 돼요.' · (마감일 전) '선정 마감일(M/D)을 기다리지 않고 지금 끝내요.' · '그 뒤로는 더 수락할 수 없어요.' — **아무도 수락하지 않았으면** 빨간 줄이
      '아직 아무도 수락하지 않았어요. / 선정을 마치면 되돌릴 수 없어요.' · '지원자 M명이 모두 미선정이 돼요.' · 버튼 빨강 **[아무도 뽑지 않고 마치기]**(`variant: 'danger'`).
      옛 공고(선정 마감일 없음)는 이것과 [전시 확정]·[전시 종료]로 끝난다(이미 올라간 공고에 날짜를 넣지는 않는다 — 사용자 결정).
    - **정원을 다 뽑으면 선정이 끝난다**(같은 날 사용자 결정 "정원 다 뽑으면 자동으로 선정 마치기") — 선정 기간(접수가 끝난 뒤)에 수락 수가 정원에 닿으면 남은 검토 대기는 그 자리에서 미선정(알림 없음).
      규칙은 서버 `lib/applicationWindow.ts closeOutIfFull` 하나 — **갤러리 수락 · 초대 코드 참여 · 모집 인원 변경 · 모집 마감**이 같은 트랜잭션(자리 잠금)에서 부르고, 접수 마감일이 지나
      **저절로** 선정이 시작된 공모(초대 코드로 이미 찬 채)는 `closeOutExpiredSelections` 가 읽을 때 같은 규칙으로 정리한다. 접수 중엔 코드로 정원이 차도 그대로(선정이 시작될 때 끝난다).
      화면이 미리 말한다: 마지막 자리 수락 확인창의 빨간 줄 '정원이 다 차서 선정이 끝나요.' + '남은 검토 대기 M명은 미선정이 돼요.'(`ApplicantManager` — 응답 `closedOut` 으로 알림 글) ·
      [선택 수락]은 남은 자리보다 많이 고르면 열지 않는다('남은 자리는 N명이에요. N명 이하로 골라 주세요.' — 동시에 보내면 누가 먼저 될지 정할 수 없다) · [모집 인원 변경]으로 수락 수만큼
      줄이면 확인창('바꾸고 선정 마치기') · 모집 마감 때 이미 차 있으면 '정원이 이미 다 차 있어 검토 대기 M명은 미선정이 돼요.'. ⚠️ **그 뒤 인원을 늘려도 미선정은 되살리지 않는다**(사용자 결정 — 더 필요하면 초대 코드).
    - **[전시 확정]·[전시 종료]는 어느 공고든 선정을 끝낸다** — 남은 검토 대기는 미선정(확인창 '검토 대기 N명은 미선정이 돼요.', 그 전환을 차지한 트랜잭션 안). 접수 마감일이 지났으면
      마감을 안 눌렀어도 확정할 수 있다(확정이 모집도 닫는다 — 그땐 '모집도 함께 마감돼요' 경고를 띄우지 않는다).
    - **모집 마감은 되돌릴 수 없다**: `PATCH /operations/:id/lifecycle {recruitmentClosed:false}` 는 이미 마감이면 **400 '모집 마감은 되돌릴 수 없어요.' — 관리자도**.
      [⋯] 의 되돌리기는 전시 확정·전시 종료만(`useLifecycle canBack = stage > 1`). 확인창 맨 위 빨간 한 줄(`ConfirmDialog warning` → `data-confirm-warning`) "모집 마감은 되돌릴 수 없어요." ·
      '모집공고 목록에서 내려가고 더 이상 지원을 받지 않아요.' · '작가는 낸 지원서를 더 고치거나 취소할 수 없어요.' · `이제 지원자 N명 가운데 수락할 작가를 고를 수 있어요.` ·
      `선정 마감일(M/D)이 지나면 수락하지 않은 지원자는 미선정이 돼요.`(공모만 진행은 '선정에서 끝나요' 한 줄 더). ⚠️ 작가에게 알림이 가는지는 적지 않는다(사용자 지적 — 갤러리가 알 필요 없다).
      **마감은 아무도 미선정으로 바꾸지 않는다**(지금부터 선정한다). 마감하면 [지원자] 탭으로 간다. 접수 마감일이 지난 뒤엔 [모집 마감]을 따로 권하지 않는다.
      ⚠️ 같은 때 들어온 지원·고치기·취소와 마감은 `lockOpenExhibition`(공모 행 `FOR SHARE` + '아직 열렸나')이 줄 세운다 — 마감된 공모의 지원서가 바뀌거나 새로 생기지 않는다(백엔드 LIF-11·12).
      ⚠️ 예전 D2(확인창 체크 · 결과 알림 · `rejectPending`)는 없앴다 — 옛 화면이 `rejectPending` 을 보내도 무시한다. 미선정 결과 알림(`지원 결과가 나왔어요`)은 이제 개발자 도구의 되돌리기에서만 간다.
    - **작가의 지원서 고치기·취소** — **검토 대기 · 접수가 열려 있을 때만**(승인 · 접수 마감일 전(KST, 당일 포함) · 모집 마감 전 · 전시 종료 전).
      `PUT /exhibitions/:id/my-application`(지원과 같은 `parseApplicationBody` · `editedAt` · 약관은 다시 안 받는다 · 알림 없음) ·
      `DELETE /exhibitions/:id/my-application`(지원을 지운다 · 마감 전이면 다시 지원 · 운영자에게 `APPLICATION_CANCELED` "\"<공모>\"에서 ○○님이 지원을 취소했어요." → [지원자] 탭).
      화면: [내 전시]의 그 공모 '심사 중' 줄에 '접수 마감 M.D(요일)까지' [지원서 수정] [지원 취소](`data-application-actions`) ·
      고치기 = 지원서 화면의 edit 모드(`/exhibitions/:id/apply/edit` — 낸 내용으로 채움 · 고친 칸 제목 옆 '고침' · 아래 줄 '고친 곳 N · 칸 이름' + [취소] [수정 저장](`data-edit-bar`, 고친 게 없으면 잠김) ·
      고칠 수 없으면 [내 전시]로 돌려보낸다 · 로그인 만료 보관은 `stashKeys.applyEdit`) · 취소 = 확인창(빨간 [지원 취소] · [그대로 두기]) → **먼저** 공고 상세로 옮기고 목록을 다시 받는다 · '지원을 취소했어요.'.
      갤러리: 지원자 줄 상태 아래 '수정됨' · 지원서 머리 'M.D(요일) 수정'.
    - 관리자 [통계]의 직접 운영 공모 '검토 대기'(`todoCounts`)는 **접수가 끝난 공모만**(마감 또는 접수 마감일 경과) 센다 · '멈춘 공모'의 '검토 대기가 남았다'는 **선정 마감일이 없는 옛 공고만**
      (새 공고는 그날 저절로 정리된다) · '지원 → 결과' 시간은 `closedOutAt` 행을 결정으로 세지 않는다.
    - **배포 마이그레이션 둘** — `20261121160000_application_closeout_edit`(열 둘 `closedOutAt`·`editedAt` + **선정이 이미 끝난 공모(확정·시작일 경과·종료)의 검토 대기만 알림 없이 미선정**)
      · `20261121180000_selection_deadline`(열 하나). ⚠️ **모집만 마감한 옛 공고의 검토 대기는 건드리지 않는다** — 아직 고르는 중일 수 있고, 미선정이 되면 되돌릴 수 없다.
      그런 공고는 운영자가 할 일 줄의 [선정 마치기]로 정리한다. ⚠️ **공모만 진행 공고도 2026-09-19 전 등록분엔 전시 시작일이 들어 있다**(그때는 저장했다) —
      그 날짜가 지났으면 '시작일 경과'로 정리된다. 실서버 'ArtLink 우수 포트폴리오 공모전'(정원 2/2 · 검토 대기 2, 시작일 10.15)이 그래서 2026-11-21 배포(f33a509) 때
      미선정이 됐다(사용자가 처음 원한 결과). 그 배포의 정리 대상은 복제본(11-15) 기준 3개 공모 4명.
      ⚠️ 로컬 DB 세 곳(데모·테스트·복제본)은 첫 판(모집 마감한 공모까지 정리)을 이미 돌렸다 — 체크섬만 새 파일에 맞춰 두었다(그 데이터는 그대로).
    - E2E·백엔드 테스트에서 수락하려면 **지원을 다 받은 뒤 마감부터**(`closeRecruitment` — backend `__tests__/helpers.ts` · e2e `lib/helpers.ts`). e2e `exhibitionDates()` 에 `selectionDeadline`(35일 뒤) —
      등록 API 는 지난 날짜를 받지 않으므로 **선정 마감일이 지난 상황은 SQL 로 옮긴다**(`DATABASE_URL` + psql, 86·87·88 스펙). 옛 공고 흐름은 `selectionDeadline` 을 NULL 로(88 JRN-02).
      모집 중에 정원을 채우는 길은 초대 코드뿐이다(e2e `87` `joinViaCode`). 데모 시드(`seed-flow-stages` · `seed-admin-demo`)도 접수 중엔 결정이 없다(초대 코드 수락만).
    - 회귀: backend **`selection-deadline.test.ts`**(등록 순서 · 당일까지 수락 · 지나면 조용히 미선정 · 3일 전부터 알림 · 변경 권한 · 수정 요청 · **정원을 다 뽑으면 끝** 6 — 마지막 자리 · 동시 수락 · 초대 코드 · 인원 변경 · 모집 마감 · 저절로 시작된 선정) · `application-edit-cancel.test.ts` · `flow-transitions.test.ts` ④ ·
      `flow-reliability.test.ts` LIF-07·07b·13 · `exhibition-images-lifecycle.test.ts`(전이 규칙) · `admin-console.test.ts` · `dev-settings-revert.test.ts` ·
      frontend `recruitmentClose.test.ts`(할 일 줄 [선정 마치기] · 정원 규칙 소스 가드) · `flowLabels.test.ts` · `registrationForms.test.ts` · `scheduleCalendar.test.ts` · e2e `86` B · `88` JRN-01·02·03·06 · `87` REV-07·LST-05 ·
      `66` G(마지막 자리 → 미선정 · 인원을 늘려도 그대로)·H · `77` A · `15`·`51`·`70`(달력 칸) · `91`.

91. **비회원 작가 — 공모 운영자가 가입하지 않은 작가를 넣고 출품 자료·판매·정산을 직접 채운다** (2026-11-23, 사용자: "공모 주최자가 직접 자료 입력(참가자 없어도) — 가끔 사이트 가입 안 한 사람 것도".
    결정: **정원에 안 센다 · 작가 탭에 안 나온다 · 사용자 관리에 안 넣는다 · 나중에 가입해도 이어 주지 않는다** · 연락처는 약력 칸에만 · 한 명씩. 목업 https://claude.ai/artifact/6ijvmJkTP8wYgYxCjoYoz5)
    - 그 전엔 막혀 있었다 — [대신 입력]은 수락된 작가(회원)에게만이고 출품 자료·판매·정산 비율·정산 확인이 전부 회원 번호(User id)에 묶여 있다.
    - **구조**: 작가 한 명 = **로그인할 수 없는 계정**(`User.role='GUEST'` · `provider='GUEST'` · 비밀번호·카카오 없음 · 주소는 받을 수 없는 `guest-<uuid>@guest.artlink.invalid`) + 공모와의 연결 `ExhibitionGuestArtist`
      (마이그레이션 `20261123120000_guest_artist`, userId unique — 한 계정은 한 공모에만). 그 길(출품 자료·판매·정산)을 그대로 쓰려고 계정을 만든다.
      ⚠️⚠️ **지원(Application)으로 만들지 말 것** — 그래서 지원자 목록·정원(`countSelected`·`closeOutIfFull`)·단톡방(`ensureExhibitionChat`)·갤러리 [작가](함께한 작가)·공고의 지원 수·
      확정/공지/정산 알림(전부 Application 기준)에 **저절로** 안 들어간다. Application 으로 만들면 그 스무 곳을 하나하나 빼야 하고, 하나만 빠져도 비회원이 정원을 먹거나 지원자에 뜬다.
    - 규칙은 서버 `lib/guestArtists.ts` 한 곳(`participantsOf`·`participantUsersOf`·`createGuestArtist`·`deleteGuestUsers`·`NOT_GUEST`·`maskGuestUser`) ↔ 화면 `lib/guestArtists.ts`(이름 40자 — 테스트가 서버와 대조).
      **참여 작가가 필요한 곳은 `participantsOf`** — 수락된 회원(지원 순) 다음 비회원(추가한 순): 출품 자료 목록·한 사람 자료(PDF)·대신 입력 대상(`assertProxyTarget`)·캡션 한글 파일·정산 표·판매 저장 대상·
      [내 공모] 출품 자료 칸(`required` = 수락 + 비회원, `guests`·`guestIncomplete` 따로)·출품 자료 알림의 (n/m)·관리자 운영 조회의 필요 수. 도록·내려받기는 출품 자료 목록을 쓰므로 저절로 든다.
      ⚠️ 새로 '참여 작가'를 늘어놓는 곳을 만들면 Application 만 보지 말고 이걸 쓸 것 — 빠지면 그 화면에서만 비회원이 조용히 빠진다.
    - **정산 확인은 회원만** — 확인 요청·재요청·미응답 알림·3일 자동 확인·완료 조건이 다 Application 기준이라 비회원은 없다(안내를 못 받는 사람에게 자동 확인을 걸지 않는다, 규칙 26).
      정산 표에는 `guest: true` · `approval: null` 로 나오고 머리는 '확인 요청 없음'. `allApproved` = 회원 전원. **비회원만 있는 공모는 확인 요청 없이 `POST /settlement/complete`**
      (그때 `settlementRequestedAt` 도 같이 적는다 — 단계·목록이 요청 시각을 본다). 회원이 하나라도 있으면 예전처럼 요청이 먼저다.
      [정산 완료] 확인창: '회원 작가 N명이 모두 정산을 확인했어요.' + '비회원 작가 N명(이름)은 확인 요청 없이 끝나요.'
    - **라우트**(`routes/operation.ts`, 운영자·관리자 · 승인된 공모 · 공모만 진행이면 400 · 정산이 끝났으면 403): `POST /operations/:id/guest-artists {name}`(201 · 전시 종료 뒤엔 관리자만 · 공모마다 200명,
      `withKeyLock(LOCK_NS.guestArtists)`) · `PATCH …/:userId {name}` · `DELETE …/:userId`(판매 기록이 있으면 400 — **관리자도** · 전시 종료 뒤엔 관리자만 · 정산 비율·출품 자료도 함께 지운다).
      대신 입력 저장은 비회원에게 알림을 보내지 않는다. 공모·갤러리를 지우면(`deleteExhibitionWithNotice`·`deleteGalleryWithNotice`) 그 비회원 계정도 지운다(`deleteGuestUsers` — 회원 계정은 절대 안 지운다, role 로 다시 거른다).
    - **사용자를 늘어놓는 곳에서 뺀다**(`NOT_GUEST` 또는 `role: { not: 'GUEST' }`): 관리자 [사용자 관리](표·찾기·배열 — role 키를 덮어쓰지 않게 `AND` 로 묶는다)·회원 통계(`notAdmin` = ADMIN·GUEST 제외)·
      관리자 멘션 목록·개발자 로그인 목록·이웃 추가·대화 열기(관리자도 404)·방명록 쓰기. 홈페이지(`/portfolio/:id`)는 원래 ARTIST 만이라 404. 로그인·비밀번호 찾기는 비밀번호가 있는 계정만이라 들어갈 길이 없다.
      `role=GUEST` 로 사용자 관리를 찾으면 400(역할 칸은 정해진 값만). ⚠️ 사용자를 늘어놓는 새 목록·새 공개 경로를 만들면 비회원 계정을 뺄 것.
    - 응답에서 비회원의 가짜 주소는 지우고(`email: null`) `guest: true` 를 단다(`maskGuestUser`) — 출품 자료 목록·정산 표·한 사람 자료.
    - **화면**: [출품 자료] 탭 맨 아래 **[비회원 작가 추가]**(`data-add-guest`, 참여 작가가 없을 때는 빈 화면 '아직 참여 작가가 없어요'에도) → `components/operation/GuestArtistDialog.tsx`
      (이름 하나 · '추가하고 자료 입력' → 그 작가의 입력 칸을 연 채로 그 줄로 내려간다) · 줄에 '비회원'(`GuestChip`)·'갤러리가 입력' · 상태 '입력함/입력 중/시작 전' · 펼치면 바로 입력 칸 ·
      입력 칸 머리 '○○ 출품 자료'(대신 입력이 아니다) · 홈페이지에서 불러오기 없음 · 저장 알림 문구에 '작가에게 알림' 없음 · 펼친 줄 아래 [이름 바꾸기]·[이 작가 빼기](확인창).
      ⚠️ 출품 자료 **안내 창의 받는 사람에서 뺀다**(`SubmissionRemindDialog`) · 할 일 줄 '안 낸 작가 N명 · N명에게 안내 보내기' 는 **회원만** 센다 → 비회원이 비었으면 '비회원 작가 N명의 출품 자료가 비어 있어요'
      ([출품 자료]로, 보조 [전시 확정]) · 확정 뒤엔 둘을 합쳐 '비어 있는 작가가 N명' · 비회원만 있으면 '선정한 작가가 없어요'라 하지 않는다 · 비회원만 있는 정산은 '정산을 마무리하세요' + [정산 완료].
      정산 표 머리 '비회원'·'확인 요청 없음'(다시 요청 없음) · 요약 탭의 참여 작가 줄에 홈페이지 링크 대신 '비회원'.
    - 개인정보처리방침 1·3항에 '비회원 작가' 정보(운영자가 받아 적는 이름·출품 자료·판매·정산 기록, 그 작가를 빼거나 공모를 지우면 삭제)를 적었다(최종 수정일 2026-11-23).
    - 회귀: backend **`guest-artists.test.ts`**(22 — 넣기·권한·200명 동시·정원/지원자/[작가]/사용자 관리/통계/멘션/이웃/대화/방명록/홈페이지 제외·출품 자료·캡션·[내 공모] 숫자·알림 (n/m)·
      이름 바꾸기·빼기(판매 있으면 관리자도 400)·공모 삭제 때 계정 정리·정산(회원+비회원 · 비회원만 요청 없이 완료 · 남의 공모 비회원 판매 거름)) · frontend **`guestArtists.test.ts`**(할 일 말 · 소스 가드) ·
      e2e **`92-guest-artists.spec.ts`**(A PC 추가→입력 칸→지원자·정원 없음→안내 받는 사람 없음→이름 바꾸기→빼기 · B 빈 화면에서 추가(휴대폰) · C 비회원만 정산 → 확인 요청 없이 완료 → 요약).

92. **갤러리 결과물 — 글자가 살아 있는 PDF · 작가마다 한 파일 · 작품 리스트(PDF·엑셀) · 정산서·지원서 다시 짬 · 도록 펼침면** (2026-11-24, 사용자: "갤러리가 쓰는 자동화 기능의 결과물 퀄리티를 점검 → 목업"
    → **"캡션은 그대로 유지하고 나머지는 너 말대로 진행해"**. 목업 https://claude.ai/artifact/Btx9WUtbhETceu3D4CZ9gp · 하니스 `scratchpad/output-audit-2026-11/README.md`)
    고치기 전(데모 작가 10명 64점 실측): PDF 가 전부 html2canvas 로 쪽을 **그림 한 장**으로 찍어 글자를 복사·검색할 수 없었고, A4 높이로 잘라 붙여 **쪽 경계에서 글자 줄이 반으로** 잘렸다 ·
    출품 자료가 작가마다 세 파일(출품리스트·약력·작가노트) · 지원서 작품 사진을 정사각으로 **찌그러뜨렸고**(0.76 → 1) 학력·수상이 빠졌다 · 정산서는 판매 없는 작가도 빈 표 · 도록 105쪽(빈 쪽 17).
    - **작품 캡션(.hwp)은 그대로**(사용자 결정) — 아래 작품 번호도 넣지 않았다.
    - **문서는 pdfmake**(`frontend/src/lib/galleryDocs/` — 빌더는 순수 함수: `workList`·`submissionDoc`·`settlementDoc`·`applicationDoc` / 글꼴·그림·공모 정보는 `render.ts`).
      글자 PDF(복사·검색) · 표 머리는 쪽마다 다시(headerRows) · 표의 줄이 쪽 경계에서 갈라지지 않는다(dontBreakRows) · 머리만 쪽 끝에 남지 않는다(keepWithHeaderRows).
      ⚠️ pdfmake(약 0.85MB)와 글꼴은 **누를 때만** 받는다 — `operationPdf.ts` 가 `render.ts` 를 동적 import · 청크 이름 `pdfmake-*` · PWA 미리받기에서 뺐다(`vite.config.ts`, tiptap 과 같은 방식). `galleryDocsGuards.test.ts` 가 막는다.
    - **글꼴 = Pretendard 1.3.9 OTF 보통·굵게**(`src/assets/fonts`, 1.5MB 씩 · 해시 파일이라 한 번 받으면 1년 · OFL 사본 함께).
      ⚠️⚠️ **WOFF2 를 심지 말 것** — pdfmake 의 글꼴 엔진(fontkit)이 CFF WOFF2 는 RangeError, TTF WOFF2 는 **글자가 빈칸**으로 찍힌다(복사는 되는데 안 보인다 — 2026-11-24 실측).
      Pretendard 에 없는 글자(한자 — 실서버 출품 자료 32%·지원서 22%에 있다(개인展·猫) · 이모지)는 **그 문서에 쓰인 글자만** 서버 `GET /api/fonts/fallback?set=cjk|emoji&weight=400|700&text=`
      (`routes/fonts.ts` · `lib/fallbackFont.ts`, 로그인한 사람만)가 구글 글꼴 `text=`(그 글자만 담은 글꼴)로 받아 TTF 그대로 내려준다 — 브라우저가 직접 물으면 WOFF2 가 온다(User-Agent 를 못 바꾼다).
      보내는 건 정렬·중복 제거한 **글자 모음뿐**(문장·이름 아님) · CSS 가 가리키는 `fonts.gstatic.com` 만 따라간다 · 서버 메모리 200개 · 못 받으면 502 → 화면은 문서를 만들고 '한자·이모지 일부가 빈칸'을 알린다.
      어느 글자가 대체 글꼴인지는 `glyphCoverage.ts`(보통·굵게 공통 187범위)가 정한다 — ⚠️ 글꼴 파일을 바꾸면 표를 다시 뽑을 것(하니스 README · 가드 테스트가 파일과 대조해 먼저 깨진다).
    - **줄바꿈은 낱말 단위**(`text.ts runs`) — pdfmake 는 기본으로 한글을 한 글자씩 끊는다('조용\n하다'). 공백까지를 한 조각으로 · 14자(`KEEP_WORD_MAX`) 이하 낱말은 noWrap · 낱말 안에서 글꼴이 바뀌는 자리는 noNewLine.
      좁은 칸('크기')은 `maxWord` 를 더 작게. 이모지 변형 선택자(U+FE0F)·결합자는 덜어낸다(혼자서는 빈칸·네모로 찍힌다).
    - **표기 정리는 문서에 찍을 때만**(`format.ts`) — 재료 대소문자(목록에 있는 재료 낱말만 · 고유명사는 그대로) · 크기 '24.2 × 24.2 cm' · 가격(숫자로 읽히면 원, 아니면 쓴 그대로 · 비매 판정) · KST 날짜 ·
      작가 이름은 출품 자료에 적은 이름이 먼저. ⚠️ 저장값·화면·캡션은 건드리지 않는다(작가가 쓴 글자를 고쳐 저장하지 말 것).
    - **전시 전체 작품 번호**(`numberWorks` — 참여 작가 순서(수락한 작가 → 비회원 작가, 규칙 91) × 출품 목록 순서) — 작품 리스트 · 출품 자료의 작품 표 · 작품 원본 ZIP 파일 이름(`작가/01_작가_작품명….jpg`)이 **같은 번호**.
    - **[내려받기 ▾]**(`hooks/useSubmissionDownloads.ts`): 작품 캡션(HWP) · **작품 리스트(PDF)** · **작품 리스트(엑셀)** · 출품 자료 PDF(ZIP) · 작품 원본(ZIP) · 도록 PDF.
      - 작품 리스트 = 전시 전체를 한 표로(작가별 묶음 · 묶음 머리에 점수·가격 합계·비매) — 엑셀은 JSZip 으로 만든 .xlsx(`xlsx.ts`, 새 라이브러리 없음): **가격은 숫자 칸**, 글자는 inlineStr 이라 '='로 시작해도 수식이 안 된다 · 첫 줄 고정·자동 필터.
      - 출품 자료 ZIP 은 **작가마다 한 파일** `공모_작가_출품자료.pdf`(1쪽 이름·연락처·대표작 + 약력 두 단 → 작가노트·작품별 설명(그 작품 사진·재료·크기와 함께) → 출품 작품 표). ZIP 이름 `공모_출품자료.zip`.
        비회원 작가는 '비회원 작가 · 갤러리가 입력'이라 적고 가짜 주소를 싣지 않는다. 말은 규칙 59 그대로('출품 자료' — 작가 자료·제출 자료라 부르지 않는다).
    - **정산서**: 전체·현금·카드 = 요약 숫자 → 작가별 정산 표(판매 있는 작가만 · 합계 줄 · 작가 확인 날짜) → '판매 없음 N명 — 이름' 한 줄 → 판매 내역(같은 작가 둘째 줄부터 이름을 흐리게).
      작가별 = 판매 작품 → 계산 순서(판매 합계 → 카드 수수료 → 정산 대상 → 갤러리 → 작가 지급액) → 확인 기록·발행처. 카드 수수료는 카드 정산서에만(두 장을 더해도 두 번 빠지지 않게).
      작가 본인의 [내 정산서]는 **갤러리 몫 줄이 없다**(예전 그대로). 확인 날짜는 서버 정산 응답의 `approval.respondedAt`(·`my-settlement` 의 `myApproval.respondedAt`) — 확인한 행은 뒤에 안 바뀌므로 `updatedAt`(자동 확인이면 `autoApprovedAt`).
    - **지원서**: 경력 다섯 갈래 전부(학력·수상 포함) · 작품 사진은 비율 그대로 두 단 · 홈페이지(`/@handle` — 지원자 목록 응답에 `handle` 을 실었다)·포트폴리오 파일이 **눌리는 링크** · 추가 질문 규칙은 예전 그대로(지운 질문의 답은 '삭제된 질문').
    - **빈 단 정리**(2026-11-25, 사용자: "두 번째 장부터는 굳이 1컬럼으로 갈 이유가 있나? 그림도 끝났고 다 비어있는데" → 샘플 확인 뒤 "배포단계 밟아"):
      pdfmake columns 는 단마다 따로 흐르고 폭도 끝까지 그대로라, 지원서는 사진 단이 1쪽에서 끝나도 2쪽부터 글이 반 폭에 갇혔고(강윤서 8쪽 중 7쪽) 출품 자료는 긴 갈래(단체전 120줄) 한 단만 이어지며 옆 단이 비었다.
      - 약력 두 단 = `cvFlow.ts` — 줄 높이를 직접 재서(글자 폭 `measure` = render.ts `loadMeasure`, canvas + FontFace) **쪽마다 왼쪽 → 오른쪽 → 다음 쪽** · 마지막 쪽은 반반(갈래 경계 우선) · 190pt 이하면 왼쪽만 · 넘어간 갈래는 '단체전 (계속)'·연도 다시 · 시작 쪽에 머리+한 줄도 안 들어가면 다음 쪽부터.
        ⚠️ canvas 는 `textRendering='geometricPrecision'` 필수 — 기본이면 크롬이 폭을 화소로 반올림해 0.5% 좁게 재고, 한 줄에 겨우 들어가는 낱말을 pdfmake 와 다르게 셌다.
      - 지원서: 'side'(예전 배치)는 **한 쪽에 들어갈 때만**, 아니면 'stack' = 사진(본문 폭 한 줄 4장, 세로로 긴 것부터) → 약력 → 경력 두 단 → 추가 질문(8개 이하면 한 덩어리). 출품 자료: 작가노트는 본문 폭 · 작품별 설명은 사진 180pt(예전 112) 옆을 채우고 넘치는 글은 사진 아래 본문 폭(`splitToFit`, 문장 끝 우선).
      - 문단 끝 두 어절은 한 조각(`text.ts keepLastTwo`, noWrap — ⚠️ noNewLine 은 여백을 넘는다) — 마지막 줄에 한 어절만 남던 줄 245 → 0.
      - 배치에 기대는 값(쪽 수 · 약력 시작 쪽 남은 높이)은 **미리 배치**(`render.ts layoutProbe`): pdfmake `pageBreakBefore` 로 위치를 받고 그리기 전에 던져 멈춘다 · 표시(`CV_MARKER`)까지만 배치 ·
        ⚠️ **한 번에 모아서** — createPdf 마다 글꼴을 다시 읽어 문서 크기와 상관없이 약 60ms(30명 따로 1.9초) → 부른 것들을 모아 문서마다 새 쪽으로 이어 붙여 한 번(`operationPdf.ts makeDocs` 가 compose 를 나란히). 
        ⚠️ pdfmake 는 받은 정의를 고쳐 쓴다 — 미리 배치한 정의를 그대로 그리지 말고 새로 짤 것(`compose*`).
      - 실측(데모 공모 17, 30명): 쪽 177 → 170 · 반쪽만 쓴 쪽 7 → 0 · 넘침 0 · 출품 자료 ZIP 6.2 → 6.6초 · 지원서 ZIP 2.0 → 2.5초. 회귀 `galleryDocsFlow.test.ts` · `applicationPdf.test.ts`(배치·compose) · `operationPdfDocs.test.ts`.
    - ⚠️ **그림은 `fit` 만 쓴다** — 폭·높이를 둘 다 주면 늘어난다(규칙 18). 그림은 칸 크기에 맞춰 **줄여** 심는다(목록 240px · 큰 칸 720px JPEG) — 원본을 그대로 심으면 작품 리스트 한 장이 수십 MB 가 된다.
      빌더는 두 번 돈다(그림 없이 어떤 그림이 몇 크기로 필요한지 적고 → 받아 줄인 뒤 진짜로).
    - **도록**은 규칙 53(전용 조판, 펼침면 · 64쪽 · 빈 쪽 0). 도록만 여전히 그림 PDF 다(명조·사진이 주인공).
    - 실측(데모 10명 64점, 크롬): 출품 자료 ZIP **23.8초 11.5MB → 2.3~3.1초 2.9MB** · 작품 리스트 0.4~1.2초 191KB · 정산서 0.3~0.9초 70~150KB · 도록 105쪽 → 64쪽 29초 15MB.
    - 회귀: frontend `galleryDocsText.test.ts`(표기·번호·글자 조각·대체 글꼴·엑셀) · `operationPdfDocs.test.ts`(출품 자료·작품 리스트) · `settlementPdf.test.ts` · `applicationPdf.test.ts` · `boothKit.test.ts`(도록 쪽 계획) ·
      `galleryDocsGuards.test.ts`(글자 PDF·청크·메뉴 말·글자 범위 표 = 글꼴 파일) · 도우미 `__tests__/docTestUtils.ts`(문서 정의에서 글자·그림 찾기) ·
      backend `gallery-docs.test.ts`(대체 글꼴 7 · respondedAt · handle) · e2e `24`(메뉴) · `27`(작품 원본 번호 · 출품 자료 한 파일 · **글자 PDF**(Pretendard 를 심었는가) · 작품 리스트 PDF·엑셀) · `28`(작가 여럿이면 작가마다 한 파일).
      ⚠️ vitest 는 PDF 를 그리지 않는다 — 모양·쪽 나누기·글꼴은 하니스로 받아 펼쳐 볼 것.

93. **포트폴리오 제작 리뷰 후속 — 결함 8(A) · 결과물 9(B) · 제작 화면 5(C)** (2026-11-30, 사용자: "제작/결과물 각각 디자인·UX·UI 를 상세히 리뷰 → 개선안 목업" → **"1,2,3 모두 반영해서 구현하자"** —
    ① 범위는 전부, A → B → C 순 ② **처음 디자인 = 추천 첫째**(이미 고른 작가의 색·글꼴·표지는 그대로) ③ **작품 설명은 쓴 작가에게 처음부터 켠다**.
    목업 https://claude.ai/artifact/YEVUkUyGmGc1JDXskY37TE · 하니스 `scratchpad/portfolio-review-2026-11/README.md`). 규칙 45·45b·54 의 배치·글자·캡션·연락처보다 **여기가 먼저다**. 서버·스키마·환경 변수 변경 없음(프론트만).
    고치기 전(작품이 있는 작가 75권 702쪽 실측): 미리보기 글이 가운데로(13쪽 중 7쪽이 PDF 와 다름) · 한 점 쪽 작품 넓이 화면 36% ↔ PDF 49% · '크게+작게'가 75권 중 22권에서 깨짐 · 쓴 설명 149점 중 47점만 실림 ·
    디자인 여섯의 속지가 같음 · 긴 작가노트가 쪽을 42~64% 만 채우고 문장 중간에서 넘어감 · 목록 번호 ≠ 실린 순서 43권 중 10 · 프로필 사진이 잘리고 두 번 · 캡션이 작품에서 13mm 넘게 떨어진 쪽 99 중 82 · 글자의 58% 가 8pt 아래 · 마지막 장이 연락처 몇 줄뿐.
    - **디자인이 속지를 정한다**(`lib/portfolioRecipes.ts`) — '알아서 배치'(`design.auto`)면 `design.direction` 이 레시피를 고른다: gallery·minimal 한 점씩(`heroLimit` 로 여백/작게) · editorial 첫 점 크게 + 두 점 줄 [그림 | 글] ·
      artwork 지면 끝까지(`bleed`, **자르지 않는다**) · dark 크게 · collection 네 점·여섯 점씩 · base(디자인을 고르지 않은 옛 책). 가로 작품이 이어지면 세로 용지에 **둘씩**(`pair` · artwork 은 `bleed` 둘), 가로 용지에선 세로 작품을 둘씩.
      ⚠️ 작가의 순서를 바꾸지 않는다 · 무작위 없음 · **설명이 있는 작품은 설명을 실을 수 있는 구성(한 점·두 점 줄·시리즈 여는 쪽·bleed·pair)에만** — 여러 점 격자에 넣으면 말없이 빠진다(A4 의 원인).
      ⚠️ 배치를 손으로 고른 사람(`auto:false`)의 배치는 그대로다(`fitComposition` 은 남은 1·2점만 바꾼다). 디자인 여섯의 **표지 다섯은 새로 짰다**(`DESIGN_COVERS` quiet·headline·bleed·lookbook·collage — 고르는 15종 `COVER_LAYOUTS` 와 따로).
    - **글자 폭을 잰다** — `lib/portfolioMetrics.ts`(글꼴 6종의 실제 폭 표)가 크롬의 줄바꿈을 흉내 내 줄 수·높이를 세고(`countLines`·`proseHeight`·`flowText`), 엔진의 모든 높이가 이걸 본다. 글은 **쪽 끝까지 채우고 문장 끝에서** 넘긴다(A6).
      ⚠️ 글자 수로 어림하던 옛 함수(`estimateParaH`·`CHAR_W_RATIO`·`splitParagraphs`)를 되살리지 말 것. 글꼴 프리셋을 더하면 `measure-fonts.mjs` → `gen-metrics.py` 로 표를 다시 만들고 `metrics-check.mjs` 로 크롬과 대조한다.
    - **글자 크기**(A4 pt): 작가노트·시리즈 소개 10.4 · 약력 9.5 · 설명 9.2 · 캡션 11.3/8.6 · 여러 점 쪽 10/8 · 머리말·쪽번호 7.4. 글 쪽·약력·목록·연락처는 전부 **[이름 칸 | 글 칸] 한 격자**(`gridCols`·`twoCol`). 가로 용지의 긴 글은 두 단.
    - **캡션은 작품에 붙는다**(24px, 왼쪽 끝을 그림과 맞춤, 한 덩어리로 가운데 조금 위 — `placeBelow`·`placeSide`·`centerBlock`). 지면 바닥에 고정하던 '캡션 기준선'을 되살리지 말 것. 설명은 늘 왼쪽 정렬이고 들어갈 만큼 싣고 남으면 뒤 '이야기' 쪽으로(자르지 않는다 — `descBlock`·`storyPages`).
    - **연락처는 약력 마지막 쪽 아래**(`contactTail` — 약력이 없으면 작품 목록 쪽 아래, 둘 다 없을 때만 따로 한 장). `PortfolioPage.contact` 가 그 쪽을 알린다 — '마지막 장(kind contact)'을 찾지 말 것.
      ⚠️⚠️ **지면의 칸 폭을 글자에 맡기지 말 것**(auto + space-between) — 사파리는 줄 안의 gap 을 빼고 폭을 잡아 연락처 이메일이 두 줄로 꺾였다(배포 전 점검에서 발견). 남는 폭을 전부 주거나(`flex:1 1 0`) px 로 못박는다.
      QR 은 늘 밝은 바탕에 어두운 점(어두운 지면엔 밝은 칸을 깐다 — 뒤집힌 QR 을 못 읽는 앱이 있다). 이메일·인스타그램·홈페이지·QR 은 **눌린다**: 엔진은 `<a data-href>` 로만 적고(미리보기는 버튼 안이라 `href` 금지) 내려받기는 `pageLinks` 로 자리를 재서 `pdf.link`, 인쇄는 `href` 로 바꾼다.
    - **약력의 연도 세로줄** — `splitCvLine`·`cvRows` 가 줄 앞의 날짜를 떼어 세운다(작가들은 연도 칸이 아니라 내용 앞에 적는다 — 1,495줄 중 1,100줄). 글자는 바꾸지 않는다. '없음'·'해당사항 없음' 줄은 싣지 않는다.
    - **작품 목록**은 실린 순서 번호 · 작은 그림 · 재료·크기(·가격) · 쪽. 작품 정보가 절반은 있어야 만든다(`worksIndexReady`).
    - **표지** — 자동으로 고를 땐 홈페이지 대표작 먼저, 다만 2쪽과 같은 그림이면 다른 작품(`coverOrder`·`autoCoverWorks`, `buildCover(next)`). 작가가 직접 고른 사진(`coverImageIds`)은 손대지 않는다. 프로필 사진은 자르지 않고 **책에 한 번**(`photoPlacement`),
      우리 저장소 사진만(`printableAvatar` — 카카오 프로필 사진은 PDF 를 만들 때 받아 올 수 없어 빈 칸이 됐다).
    - ⚠️⚠️ **미리보기 = PDF**(A1·A2): 쪽은 `ScaledPage` 가 `text-align:start` 로 그린다(버튼이 글을 가운데로 맞춘다) · 미리보기 사진은 t800 이라도 `srcset`·`sizes` 로 **원본 폭만 한 그림**이라고 알려 PDF 와 같은 크기로 놓는다.
      작품 칸은 `min-width:100%`(비율을 아는 사진) — ⚠️ `<img>` 에 폭·높이를 둘 다 못박지 말 것(html2canvas 가 늘린다).
      ⚠️ 세로로 쌓은 칸에 `flex:0 0 <px>` 를 주지 말 것 — 그 값이 **높이**가 된다('크게+작게'가 깨진 원인, A3).
    - **제작 화면**(`components/portfolio-maker/`): 머리 한 줄(제목 · 용지 · 상태 · [+ 작품·글 추가·수정], 1024px 은 상태가 다음 줄) · 디자인 카드는 **[표지 | 속지] 함께**, 지금 것이 늘 표시(`isCurrentDirection`) ·
      PC 왼쪽 **쪽 줄**(`PageRail`, 보는 쪽을 따라온다) / 휴대폰 **[한눈에]** · 쪽 위 **[작품 정보]**(그 자리에서 창 — 같은 쪽 작품을 오가고 옮길 때 저장, 홈페이지에도 반영) · **[글 고치기]**(`editHref(…, { from: 'portfolio' })` → 저장·나가기가 이 화면의 그 쪽으로, `editReturn`) ·
      [표지] 탭은 **내 작품으로 그린 표지**, 대표작 1점 묶음이 맨 앞, '이 디자인의 표지' 가 따로.
    - **처음 디자인**(`initialDesign`·`isMakerSaved`) — 이 화면에서 저장한 적이 없으면 추천 첫째(홈페이지에서 고른 색·글꼴은 지킨다). 들어오기만 해서는 저장하지 않고 [PDF 저장] 때 함께 저장된다. 저장한 적이 있으면 **한 값도 바꾸지 않는다**.
      [처음 상태로] 의 '처음' 은 고른 디자인의 값이다(`resetTab`). 디자인이 정하지 않는 것: **용지 · 설명 싣기 · 이름·연락처**.
      ⚠️ 추천 점수를 건드리면 `node recs.mjs` 로 작가 75명이 무엇으로 시작하는지 볼 것 — 작품 정보가 없는 책이 '미니멀'(작품을 작게 두는 속지)로 시작해 빈 쪽에 작은 그림만 뜰 뻔했다(47명). 지금은 갤러리 도록 53 · 모아보기 10 · 작품 우선 8 · 에디토리얼 4.
    - ⚠️⚠️ **굽기 전에 그 쪽에 쓰인 글자의 글꼴까지 기다린다**(`waitPageFonts` — 내려받기·PPT). 미리보기가 먼 쪽을 그리지 않아(`content-visibility`) 내려받을 때 처음 쓰이는 글자가 있고, `document.fonts.ready` 는 요청한 적 없는 글꼴을 기다리지 않는다.
    - ⚠️ **파일은 보는 브라우저가 그린다 — 크롬만 보지 말 것**: `ENGINE=webkit node audit.mjs all` · `engines.mjs`(같은 쪽의 줄 수·자리를 두 엔진에서 대조. 다른 것은 둘뿐이고 둘 다 안전하다 — Noto Serif KR 이 사파리에서 1.3% 좁다 · 밑줄(_) 뒤에서 크롬만 줄을 바꾼다).
    - 검증: `audit.mjs all`(75권 × (디자인 7 + 손 배치 7) × 용지 3 × **두 엔진** — 넘침·겹침·비율·쪽번호 0, 설명 149/149) · `preview-vs-pdf.cjs`(13쪽 어긋난 글자 0) · `pf/download-check`(실제 내려받은 파일 ↔ 미리보기, 디자인 여섯 포함 13조합, 밀림 ≤2px) ·
      `portfolio-maker/walk.js`(크롬·사파리 엔진 × 8화면). 남은 것: 약력이 없는 11~13명의 연락처만 있는 끝 쪽, 아주 긴 비율·미니멀의 '작은' 쪽 34.
    - 회귀: frontend `portfolioMetrics.test.ts`(16) · `portfolioLinks.test.ts`(10) · `portfolioFormats.test.ts`(165) · `portfolioArtDirection.test.ts`(40) · `portfolioMaker.test.ts` · `portfolioMakerScreen.test.ts`(52) · `homepageEdit(or).test.ts`(`from`) ·
      e2e `64` 8개(L — 처음 디자인 · 고른 작가 그대로 · 미리보기 = PDF · [작품 정보] · [글 고치기] 왕복 · 쪽 줄/한눈에 · 설명 기본 켬 · 표지 고르기)를 더해 26개, `65`·`72` 는 그대로 통과. 헬퍼 `previewContactPage`.

### 커뮤니티 (1단계, 2026-08-28) — 홈 개편 + 글로벌 게시판
- **홈 구성**: 배너(HeroSlider) → ArtWorks → **[좌 인기글(커뮤니티) / 우 GOTM 레일]**.
    - 배너는 **화면 전체 폭의 색 띠**(슬라이드 dominant color) 위에 컨텐츠를 `max-w-7xl` 가운데로. 그라데이션·글로우 제거 — "좌우는 배경색이 자동 확장".
    - GOTM 은 우측 좁은 컬럼이라 `variant="rail"`(세로 리스트). ⚠️ 4열 grid 를 좁은 컬럼에 그대로 두면 뷰포트 media query 라 뭉개진다(container query 미사용) — rail 변형 필수.
- **커뮤니티 게시판**(블라인드식 글로벌): `Post`/`PostComment`/`PostLike`. `routes/community.ts`, 화면 `CommunityPage`(목록·글쓰기)·`CommunityPostPage`(상세·댓글·좋아요).
    - ⚠️ 2026-11-13 부터 글쓰기는 블로그형 편집기(규칙 80) — 글 본문은 문서 JSON, 탭이 곧 칼럼, 목록·글 화면도 다시 그렸다.
    - **글마다 실명(닉네임+역할)/익명 선택**(`anonymous`). ⚠️ **익명이면 서버가 신원을 통째로 가려 내려준다**(id·닉네임·아바타·역할 null) — 역추적 방지. 본인에게만 '익명(나)'. 프론트에서 가리지 말고 서버 응답을 믿을 것(`serializeAuthor`).
    - `likeCount`/`commentCount` 는 비정규화 카운트 — 좋아요·댓글 CUD 시 `$transaction` 으로 함께 증감(랭킹·목록의 근거). 인기글 = 좋아요순.
    - 읽기 공개(`optionalAuth`), 쓰기 로그인, 삭제는 작성자 또는 Admin(모더레이션). cascade 로 글 삭제 시 댓글·좋아요 함께 삭제.
    - 회귀: `backend/__tests__/community.test.ts`(17), `e2e/36-community.spec.ts`(5).
- **2·3단계 예정**(미구현): 이웃(단방향 팔로우+알림+공개/비공개) · 스토리(별도 [소식] 피드) · 방명록. snssample.png 참고.

## TanStack Query Key Map

| 쿼리 키 | 사용 위치 | invalidate 하는 곳 |
|---------|----------|-------------------|
| `['galleries', sortBy, q]` | GalleriesPage(지역은 화면에서 거른다, 2026-11-15) | 찜 토글 |
| `['gallery', id]` | GalleryDetailPage | 찜, 리뷰 CUD, 상세수정, 홍보사진 |
| `['exhibitions', scope, q]` | ExhibitionsPage(지역·유형은 화면에서 거른다) · 공모 상세 '다른 모집공고'(`['exhibitions','open','']` — 같은 캐시) | 찜, 지원 |
| `['exhibition', id]` | ExhibitionDetailPage | 찜, 지원, 삭제 |
| `['shows', 'all', q]` | ShowsPage(탭·지역은 화면에서 거른다, 2026-11-15) · 전시 상세 '다른 전시'(`['shows','all','']` — 같은 캐시) | 찜 토글 · 전시 삭제(['shows'] 접두) |
| `['show', id]` | ShowDetailPage | 찜, 소개수정 |
| `['gallery-of-month']` | GalleryOfMonth | 리뷰 CUD, Admin GotM 관리 |
| `['hero-slides']` | HeroSlider, Admin | Admin Hero CRUD |
| `['favorites']` | MyPage 찜 목록(MyPicks), 찜 토글 전체 | 모든 찜 토글 |
| `['chats']` | ArtTalk 목록(staleTime 0 · 들어올 때마다 · 보이는 동안 10초) | `chatsChanged(qc)`(`lib/chatCache.ts`) — 보내기·문의 창·이웃 고르기·숨기기·차단 · 방을 열면 `chatRead` 가 그 방 안 읽음만 0 |
| (쿼리 아님) 대화 하나 | `hooks/useChatRoom.ts` 상태(4초 `?after=` 폴링) | 앱 푸시가 오면 `pokeChat(chatId)` 이벤트 |
| `['chat-unread']` | Navbar 종 옆 ArtTalk 말풍선 배지 | 30초 폴링, `chatsChanged`·`chatRead` |
| `['mutuals']` | ArtTalk [이웃에게 메시지] 고르기(`NeighborPicker`) | (열 때만 fetch) |
| `['blocks']` | 프로필 탭 '차단한 사람' | 차단·차단 풀기 |
| `['chat-reports']` | 관리자 [신고 관리] ArtTalk 신고 | 처리함·문제없음·되돌리기 |
| `['my-likes']` | MyPage 찜 목록의 '작품' | 좋아요 토글 |
| `['portfolio']` | MyPage Artist | 포트폴리오 수정 |
| `['my-applications']` | MyPage Artist | 지원 |
| `['my-galleries']` | MyPage Gallery | 갤러리 등록 |
| `['my-exhibitions']` | MyPage Gallery | 공모 등록/삭제 |
| `['my-shows']` | MyPage Gallery | 전시 등록/삭제 |
| `['approvals']` | 관리자 [승인 관리] 기다리는 요청 | 승인/거절 · 삭제 승인 |
| `['approvals-history']` | 관리자 [승인 관리] 처리한 요청 | 승인/거절 |
| `['admin-todo-counts']` | 관리자 메뉴 배지·[통계] 요약 '지금 처리할 일'(1분) | 승인/거절·문의 답변·신고 처리 |
| `['notifications']` | Navbar 알림 dropdown | 읽음/전체읽음 |
| `['unread-count']` | Navbar 벨 뱃지 | 30초 polling, 읽음/전체읽음 |
| `['inquiries', status]` | SupportPage | 문의 작성/답변 · 알림으로 들어오면 `['inquiries', null]` 을 새로 받는다(규칙 78) |
| `['homepage-inquiries']` | 마이페이지 [받은 문의](홈페이지 비회원 문의, 규칙 82) | 읽음·삭제 |
| `['stories', 'user', userId]` | ArtStory [내 소식] 탭 · 홈페이지 [소식] 탭(NewsTab, 무한) | 올리기·삭제·공개 범위(['stories'] 접두) |
| `['community', sort, scope, tab, page]` | CommunityPage 목록(scope=all/mine/commented, tab=slug, page=쪽 — 20개씩) | 글쓰기·좋아요·삭제·고정 |
| `['community', 'writers-strip']` | CommunityPage 전체 탭 '필진의 새 글'(policy=writers, take 3) | 글쓰기(['community'] 접두로 함께) |
| `['community-tabs']` | CommunityPage 탭 줄·글쓰기 탭 고르기(canWrite) | 탭 관리 CUD·필진 넣고 빼기 |
| `['community-writers']` | 탭 관리 [필진] | 필진 넣고 빼기 |
| `['admin-users-search', q]` | 탭 관리 [필진] 회원 찾기 | (invalidate 없음) |
| `['community-popular', 7]` | CommunityPage 이번 주 인기글 | 글쓰기·좋아요(['community-popular'] 접두) |
| `['community','post', id]` | CommunityPostPage 상세(댓글·답글·`profiles`·`poll` 포함) | 좋아요·댓글·답글 CUD · 투표는 응답으로 `poll` 만 갈아 끼운다(`setQueryData`) |
| `['community-popular']` | 홈 인기글 위젯 | 글쓰기·좋아요 |
| `['todo-boards']` | MyPage Admin 할 일 보드 | 보드/항목 CUD |
| `['todo-board', id]` | 할 일 보드 상세 | 항목 CUD·체크·순서·댓글 |
| `['todo-members']` | 담당자 선택 | (5분 staleTime, invalidate 없음) |
| `['todo-comments', itemId]` | 항목 모달 | 댓글 작성/삭제 |
| `['community', sort]` | CommunityPage | 글 작성/삭제 |
| `['community-popular']` | 홈 PopularPosts | 글 작성 |
| `['follow', userId]` | FollowButton | 이웃 추가/취소 (낙관적) |
| `['stories', 'rail', viewerId]` | 홈 ArtStory 카드 줄(StoryRail) | 올리기·보기 화면에서 바뀐 것이 있으면(['stories'] 접두) |
| `['stories', 'public' \| 'neighbors']` · `['stories', 'user', userId]` | ArtStory 격자 탭(전체·이웃·내 소식, 무한) | 올리기·삭제·공개 범위·그만 보기·신고(['stories'] 접두) · 이웃 추가 → `['stories','neighbors']` |
| `['story', id]` | 알림·공유 링크로 연 소식(`/feed?story=`) | 삭제(remove) |
| `['story-comments', storyId]` | 보기 화면 댓글 창(StoryComments) | 댓글 작성/삭제(setQueryData) |
| `['story-mutes']` | [내 소식] 탭 '소식을 그만 본 사람' | 그만 보기·되돌리기 |
| `['story-reports']` | 관리자 [신고 관리] ArtStory 소식 신고 | 내리기·되살리기·삭제 |
| `['guestbook', userId]` | 작가 홈페이지 방명록 · 방명록 탭 글 수(PortfolioPage) | 방명록 작성/답글/삭제 |
| `['ads']` | AdSlot(사이드바 광고) | (5분 staleTime) Admin 광고 CUD |
| `['ads-all']` | Admin 광고 관리 | 광고 CUD |
| `['admin-export-stats', days]` | Admin [통계] 탭 '포트폴리오 PDF 저장' | (invalidate 없음 — 들어올 때 받는다) |
| `['admin-guest-stats', days]` | Admin [통계] 탭 '비회원 둘러보기' | (invalidate 없음 — 들어올 때 받는다) |

## Deployment (Render.com)

- **URL**: https://artlink-stmq.onrender.com
- **브랜치**: `deploy/render` (main에서 작업 → merge → push)
- **빌드 순서**: frontend build → backend build → prisma migrate deploy → seed → npm start
- ⚠️ **Node 버전 고정 필수** — `backend/package.json`의 `engines.node`는 **`24.x`(LTS)**. 예전엔 `">=20"`이라 Render가 매번 **최신 Node**를 골랐고, 2026-08-03 새로 나온 **26.6.0 설치 실패**로 배포가 죽었다(`Unable to install Node.js version 26.6.0`). 범위 지정 금지 — 새 Node가 나올 때마다 무작위로 배포가 깨진다. `.nvmrc`(24)도 함께 둔다.
- ⚠️ **배포 전 검증은 `npm run build`로** — `tsc --noEmit`은 테스트 파일을 검사하지 않아 통과하지만, 실제 빌드는 `tsc -b && vite build`라 테스트까지 검사한다. 실제로 테스트의 타입 오류로 배포가 실패한 적 있다(2026-08-03).
- **모놀리스 배포**: Backend Express가 Frontend `dist/`도 서빙
- **안드로이드 앱(규칙 79)** 환경 변수 — `KAKAO_APP_ID`(카카오 콘솔의 앱 ID 숫자 — 앱 카카오 로그인 토큰 확인, 없으면 그 길만 503) · `FIREBASE_SERVICE_ACCOUNT`(Firebase 서비스 계정 JSON 또는 base64 · **저장소·문서에 적지 말 것**, 없으면 푸시 꺼짐) ·
  `PUSH=off`(코드 배포 없이 푸시 끄기) · `ANDROID_CERT_SHA256`(App Links 지문, 쉼표 구분 — Play 앱 서명 키). 앱 자체는 스토어로 나가고 웹 배포와 따로다
- **카카오 중계(규칙 86)** 환경 변수 — `KAKAO_AUTH_URL`·`KAKAO_API_URL`(비우면 카카오로 바로) · `KAKAO_RELAY_SECRET`(Worker `RELAY_SECRET` 과 같은 값 · **저장소·문서에 적지 말 것**). 설치는 `infra/cloudflare/README.md`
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

## 유저 시나리오 및 UI 로직 상세

### 1. 초기 진입 및 공통 UI
- **Navigation Bar**: 전 페이지 노출. 좌측 [ArtLink 로고](클릭 시 홈 이동), 가운데 **[홈, 작가, 갤러리, 전시, 모집공고, 커뮤니티]**, 우측은 로그인 상태에 따라 갈린다.
    - [작가](2026-09-10)는 `/artists` — 좌 작가 목록 / 우 작품 격자. 위 「[작가] 탭」 절 참고.
    - 가운데 메뉴에는 **비로그인도 볼 수 있고, 다른 진입점이 없는 페이지만** 둔다.
      로그인해야 쓸 수 있는 마이페이지를 여기 두면 비로그인 사용자가 눌렀다가 로그인 화면으로 튕긴다.
    - 로그인 시 우측: [ArtTalk 말풍선] · [알림] · `이름 (역할)`(휴대폰은 말풍선 · 알림 · [메뉴], 규칙 87). 비로그인 시 우측: [로그인] 하나뿐.
      **[로그아웃]은 우측 세로 사이드바 맨 아래**로 옮겼다(2026-08-28) — 제일 자주 보는 자리에 '나가기'가 있을 이유가 없다.
      그래서 우측 그룹의 마지막이 이름이고, **이름 오른쪽 끝이 사이드바 오른쪽 끝과 맞는다**(실측 1584=1584).
      ⚠️ lg 미만에는 사이드바가 없다 — 그쪽 로그아웃은 Navbar 햄버거 메뉴 안에 그대로 있다.
      **[마이페이지] 버튼은 없앴다**(2026-08-27) — 우측 세로 사이드바가 각 탭으로 바로 보내므로 중복이었다.
    - 🔑 **로고 왼쪽 끝은 본문 제목과 정확히 맞아야 한다.** 두 가지를 지킬 것:
      ① 네비바도 본문과 **같은 컨테이너** `max-w-7xl mx-auto px-6 md:px-12` (예전엔 `px-4 sm:px-6 lg:px-8` 이라 달랐다)
      ② 로그인 시 본문이 224px 좁아지므로 네비바도 **같은 조건으로 사이드바 자리를 비운다** — 안 비우면 1600px에서 48~144px 어긋난다.
      페이지 쪽도 `px-*` 바깥 + `max-w-*` 안쪽으로 이중으로 감싸지 말 것(HomePage 가 그래서 48px 밀렸다).
    - **로그아웃 버튼은 Navbar에만 둔다** — 예전엔 마이페이지 본문 우상단에도 있어 한 화면에 두 개가 보였다.
    - **모바일(lg↓)은 가운데 5메뉴를 하단 고정 탭바로 내렸다(2026-08-29, `components/layout/BottomTabBar.tsx`, catch 앱 방식).**
      정의는 **`lib/navLinks.ts` 하나** — 데스크톱 상단 중앙과 하단 탭바가 공유(아이콘 포함). `Layout` 이 본문에 `pb`(바 높이+safe-area)를 줘 가림 방지.
      ⚠️ **탭바는 `z-40` — 모달(`fixed inset-0 z-50`)보다 아래여야 한다** (2026-09-19 실측 수정). 앱의 모달 대부분이 포털을 안 써 DOM 상 탭바보다
      앞에 오므로 같은 z-50 이면 탭바가 이겨 **공모 지원 모달의 [지원하기]·[취소]** 와 하이라이트 뷰어 하단을 덮었다. 모달마다 z 를 올리지 말고
      화면 부속을 한 단계 아래에 둔다. `favoriteButtons.test.ts` 가 z-40 을 고정한다.
      그래서 모바일 [메뉴](햄버거)에는 이제 **마이페이지 탭 + 로그아웃만** 들어가고, 햄버거 자체가 **로그인 시에만** 뜬다(비로그인은 하단바+[로그인]으로 충분).
      2026-11-14 부터 메뉴가 **일곱**이다([ArtStory] 를 끝에 더했다, 규칙 81) — 1024px 상단은 간격·여백을 한 단계 줄였다(`gap-1 xl:gap-2` · `px-3 xl:px-4`, 로그인 시 오른쪽 묶음과 닿지 않게).
      ⚠️ **자판이 떠 있는 동안 하단 탭바를 감춘다**(`hooks/useSoftKeyboard.ts`, 2026-11-14 앱 점검) — 안드로이드 앱(WebView)은 자판이 뜨면 화면이 줄어 탭바가 자판 바로 위로 따라 올라와
      댓글·답글 칸 자리를 먹었다(브라우저는 자판이 탭바를 덮어 티가 안 났다). 판정: 글자 칸에 있고 보이는 높이가 평소(글자 칸 밖에서 본 가장 큰 높이)의 80% 아래. 회귀 `softKeyboard.test.ts`.
      감춘 동안 `<html data-tabbar-hidden>` 을 달고(BottomTabBar), 탭바 위에 붙던 고정 줄은 `tabbar-hidden:bottom-0`(index.css 의 변형)으로 바닥(= 자판 바로 위)에 내린다 —
      안 내리면 앱에서 자판과 줄 사이 57px 틈으로 본문이 비치고 쓰던 칸이 줄 뒤에 반쯤 가렸다(2026-11-21). 탭바 위 고정 줄은 공고 상세 [지원하기] 줄(글 칸 없음)만 빼고 전부 달았다 — 새 줄을 만들면 함께 달 것.
- **홈 구성 (2026-09-05 현재)**: `Hero 슬라이더` → `ArtWorks` → 나머지. 이 순서다.
    - **최상단은 배너다.** 2026-08-27~09-04 사이에는 작품(ArtWorks)이 맨 위였고, 2026-09-05 사용자 요청으로 되돌렸다.
      (그 이전, 2026-08-27 개편 전에도 배너가 맨 위였다 — 즉 한 바퀴 돌아 원래대로다.)
      맞바꾸는 건 `HomePage.tsx` 의 두 블록뿐이다.
    - 히어로와 GOTM 사이에 있던 **퀵 내비게이션(QuickActionCards)은 Navbar와 중복이라 삭제**했다(파일도 제거).
- **ArtWorks 섹션** (`components/home/ArtWorks.tsx`, 구 `ExploreHighlight` = 구 'Favorites'):
    - 제목은 **ArtLink 로고와 같은 색 규칙** — `Art`(gray-900) + `Works`(#c4302b). 로고와 짝이 맞아야 브랜드 이름처럼 읽힌다. **부제는 두지 않는다.**
    - 우측 상단에 [⟳ 새로고침]과 [모두 모아보기 →]. 제목보다 작게 두되 **색은 gray-500 아래로 내리지 말 것** —
      gray-300/400 으로 뒀더니 "안 보인다"는 지적이 나왔다(흰 배경에서 gray-300 은 대비 1.5:1 수준으로 사실상 배경이다).
      현재 대비 4.84:1(AA 통과). 옅게 만들고 싶으면 크기로 조절할 것.
    - **첫 진입도 랜덤이다**(2026-08-27). 화면이 들어올 때마다 새 시드를 만들어 `?seed=N` 으로 부른다.
      좋아요순으로 고정하면 홈에 늘 같은 얼굴이 걸려 좋아요가 적은 작가는 영영 안 나온다 — 노출을 골고루 돌리는 쪽을 택했다.
      **대신 "좋아요가 홈 노출을 정한다"는 참여 동기는 사라졌다**(하트 배지는 그대로, 좋아요순은 둘러보기의 [좋아요순] 탭).
      서버는 seed 없이 부르면 **여전히 좋아요순**이고 그 경로도 테스트에 남아 있다 — 되돌리려면 프론트에서 시드만 빼면 된다.
    - [새로고침]은 둘러보기의 그것과 **같은 동작**(랜덤 재정렬 + 같은 작가 연속 방지). 시드만 갈아끼운다.
      홈페이지를 채운 작가(완성도 3/4 이상)의 작품이 먼저 온다(2026-10-06, 「[작가] 탭」 절).
      백엔드는 seed가 있으면 좋아요 집계 쿼리 2개를 건너뛴다 — 연타되는 버튼이라.
    - 재정렬 중에도 **이전 작품을 그대로 둔다**(`placeholderData: prev => prev`). 안 그러면 `images.length === 0 → null` 때문에 섹션이 통째로 사라졌다 나타나 홈이 위로 튄다.
- **둘러보기(`/explore`)는 Navbar 메뉴에서 뺐고**(2026-08-27), **2026-09-13 에 [작가] 탭(`/artists`)으로 합쳤다.**
  `ExplorePage.tsx` 는 삭제됐고 `/explore` 는 `/artists` 로 리다이렉트한다. 진입점은 ArtWorks 섹션의
  [모두 모아보기]와 Navbar [작가] 탭 둘 다 **같은 곳**으로 간다. 자세한 건 위 「[작가] 탭」 절.
- **Hero Section (슬라이더)**: 홈 중간(ArtWorks 아래).
    - Admin이 [사진, 제목, 링크 URL] 등록/수정/삭제 가능.
    - 3초 자동 슬라이드. **사용자가 수동 조작(슬라이드) 시 해당 시점부터 타이머 리셋 후 3초 뒤 다시 자동 시작.**
    - [자세히 보기] 버튼(사진 오른쪽 위): 바깥 사이트는 새 창, **우리 사이트는 전체 주소(`https://artlink.cc/…`)로 적어도 같은 탭에서 이동**(규칙 48, `lib/siteLink.ts`).
- ⏹ **혜택(`/benefits`)은 2026-11-21 에 없앴다**(규칙 89) — 2026-08-27 부터 비활성화였고, 관리 탭·`/api/benefits`·`BenefitsPage`·시드를 지웠다. `/benefits` 는 여전히 **홈으로 리다이렉트**(옛 링크·북마크가 죽지 않게) · `Benefit` 표는 남긴다(데이터 보존).

### 2. 마이페이지 및 권한 (My Page)
- **메뉴 배치(2026-08-27, artspoon.io 참고 — 그쪽은 좌측, 우리는 우측)**:
    - **lg(1024px)↑ — 전 페이지 우측 세로 사이드바** (`components/layout/MyPageSideMenu.tsx`, `Layout` 이 렌더).
      홈·갤러리 목록 어디서든 마이페이지 각 탭으로 바로 들어간다. **로그인했을 때만** 뜨고,
      **강조는 `/mypage` 에 있을 때만** — 홈에서까지 '프로필'이 눌린 것처럼 보이면 현재 위치를 잘못 알려준다.
      `Layout` 의 `<main>` 에 **`min-w-0` 필수**(27번) — 없으면 안쪽 표가 폭을 밀어 사이드바가 화면 밖으로 나간다.
      **MyPage 안에는 사이드바를 두지 말 것** — 전역 것과 겹쳐 마이페이지에서만 메뉴가 두 개로 보인다.
    - **lg↓ — Navbar 우측 상단 [메뉴] 버튼 안**에 같은 목록이 'MY PAGE' 구분선 아래로 들어간다.
      **버튼을 따로 만들지 않는다** — 우측 상단에 햄버거가 둘이면 뭐가 뭔지 알 수 없다.
      마이페이지 본문의 **가로 스크롤 탭바는 lg↓ 에서 그대로 유지**한다(그 화면 안에서 탭을 바꾸는 데는 이게 제일 빠르다).
    - **작가 메뉴(2026-08-27 개편)**: `프로필 · 홈페이지 · 포트폴리오 · 받은 초대 · 찜 목록 · 좋아요한 작품 · 내 리뷰 · 내 전시`
        - **[홈페이지]는 마이페이지 탭이 아니라 공개 작가 페이지(`/portfolio/:userId`)로 나가는 링크**(`linkTo`).
          작가에게 이 페이지는 '관리 화면'이 아니라 남에게 보여줄 홈페이지다 — 고치기 전에 남 눈에 어떻게 보이는지 반드시 한 번 보게 한다.
        - **편집은 그 공개 페이지의 [수정] 버튼(주인 본인만)** → `/mypage?tab=homepage-edit`(+`section=`). 메뉴에는 없는 숨은 탭이다.
          화면은 `components/homepage-edit/HomepageEditor.tsx` — 묶음 다섯 [작품·소개·약력·파일·꾸미기](규칙 60). 읽기 화면은 없다(2026-10-02 에 없앴다).
          주인 판정은 **로그인 id 와 주소의 userId 비교**뿐 — 역할(ARTIST)만 보면 남의 페이지에서도 [수정]이 뜬다.
        - **[포트폴리오] 탭 = 포트폴리오 PDF 만들기**(`components/portfolio-maker/PortfolioMaker.tsx`, 규칙 62). 예전엔 편집 화면 **맨 아래**에 붙어 있어
          작품 30장을 지나야 나왔고 있는 줄도 모르는 기능이었다. 사이드바에서는 옆에 'PDF 만들기' 를 적는다(`note`, 2026-10-02) —
          '포트폴리오' 가 이 메뉴·공개 홈페이지의 [포트폴리오] 탭·편집 화면의 파일 올리기 세 곳에서 다른 뜻이다.
        - **작품 순서는 끌어서(마우스는 늘 · 손가락은 [순서 바꾸기] 에서 길게 눌러, 규칙 72) 또는 [순서 바꾸기] 를 누른 뒤 작품 아래 ◀ ▶ 로 바꾼다**(`WorksSection` → `PUT /portfolio/images/order`). 평소엔 화살표가 없다 —
          178px 칸에 단추 다섯이 겹쳐 있었다(규칙 60). 이 순서가 홈페이지 첫 작품·PDF 순서다.
        - `?tab=homepage` 로 들어와도 열 화면이 없다 → `resolveTab` 이 **바깥 링크 id 는 절대 돌려주지 않는다**(프로필로 폴백).
    - 🔑 **메뉴 정의는 `frontend/src/lib/myPageMenu.ts` 하나뿐** — 위 세 곳이 같이 쓴다.
      **항목을 추가하면 `MyPage.tsx` 의 `currentTab === '...'` 분기도 함께 추가할 것.**
      빠뜨리면 역할 폴백에도 안 걸려(id 는 유효하니까) **에러 없이 빈 화면**이 된다.
      회귀는 `frontend/src/__tests__/myPageMenu.test.ts` 가 MyPage.tsx 소스를 직접 대조해 양방향으로 잡는다.
- **인증**: 비로그인 시 로그인 창 노출. 로그아웃 시 로그인 페이지 이동. **프로필 사진 변경 기능** 포함.
- **Artist 유저**:
    - **포트폴리오**: [작가 약력, 작가노트, 한 줄 소개, 경력(학력/개인전/단체전/아트페어/수상), 작품 사진(최대 **150장**, 2026-09-22 에 30 → 150)] 관리.
      ⚠️ **약력은 필수가 아니다**(2026-10-02) — 서버는 원래 요구하지 않았고 화면만 막고 있어, 한 줄 소개만 쓰고 저장하면 "작가 약력을 입력해주세요" 로 아무것도 저장되지 않았다.
      (공모 **지원서**의 약력 필수는 별개다 — 그건 `POST /exhibitions/:id/apply` 가 본다.)
      - **작품 정보**: 사진을 누르면 [작품명, 제작연도, 재료, 크기(세로×가로)] + 선택[시리즈, 판매상태, 가격(원 — 규칙 71), 작품 설명] 입력(칸 순서 = 홈페이지 캡션 순서). 실제 작가 포트폴리오는 예외 없이 작품마다 캡션을 붙이므로 이 정보가 없으면 포맷 PDF에서 캡션이 통째로 빠진다 — 미입력 작품은 칸 아래에 빨간 '작품 정보 입력', 묶음 맨 위에 "작품 N점에 정보가 없어요".
      - **시리즈**: 작품에 붙인 시리즈명으로 자동으로 묶이고, 시리즈마다 소개 글을 넣으면 PDF에 소개 페이지가 생긴다.
      - **화면 이름은 ArtLink 로고 규칙을 따른다**(앞 검정 + 뒤 빨강 #c4302b) — Art**Link** / Art**Works**(홈 섹션·둘러보기) /
        Home**Page**(공개 작가 페이지) / Port**Folio**(포트폴리오 탭) / Art**Look**(액자 걸기) / My**Picks**(찜 목록) / Art**Talk**(대화).
        **화면 좌측 상단**에 둔다 — 사이드바 메뉴 라벨은 평범한 한글 그대로다(ArtLook 만 예외: 기능 이름이 곧 브랜드라 메뉴에도 색을 준다).
        메뉴 항목에 색을 넣을 땐 `MyPageTab.brand: ['Art','Look']`, 옆 설명은 `note` (그냥 기능 이름에 색을 넣으면 로고 규칙이 헐거워진다).
      - **작품을 모아 보는 곳은 [작가] 탭(`/artists`) 하나다**(2026-09-13 통합, 옛 `/explore` 는 리다이렉트).
        홈 ArtWorks 의 [모두 모아보기]가 보내는 곳이라 **같은 이름·같은 컨트롤**을 쓴다 —
        우측 상단 [⟳ 작품 새로고침] 아래 [♡ 좋아요순] 두 글자 버튼. 예전의 알약 [랜덤]/[좋아요순] 은 없앴다
        (랜덤이 기본이라 버튼일 이유가 없었다). 기간 필터는 좋아요순일 때만 나온다.
      - **ArtLook(액자 걸기)은 마이페이지 메뉴 탭**이다. 예전엔 홈페이지 편집 화면 안 버튼이라
        '수정'에 들어가야만 보였다 — 편집과 무관한 기능인데도. 이름이 ArtLink 와 헷갈려 옆에 '액자 걸기'를 작게 적는다.
        메뉴 글씨체도 로고와 맞춘다(`font-bold tracking-tight font-serif`), 아이콘은 액자(`Frame`).
      - **ArtLook 은 새 탭이 아니라 그 탭 안 `iframe`** 이다(2026-08-28). 마이페이지 안에서 하는 일이라 왕복할 이유가 없다.
        2026-10-04 부터 **화면 전체**를 쓴다(프로필 카드·탭 줄 없이, 하단 탭바 위까지) — 화면 규칙은 **규칙 65**.
        ⚠️ 작품 목록은 **iframe 을 그리기 전에** `stageArtLookWorks()` 로 localStorage 에 올려야 한다 —
        ArtLook 은 뜰 때 **한 번만** 읽으므로 순서가 뒤바뀌면 빈 화면이 된다. (같은 출처라 iframe 안에서도 읽힌다)
        ⚠️ 임베드는 `?embed=1` 로 페이지 머리말을 감춘다 — 바깥에 이미 제목이 있어 겹친다.
        새 탭(운영페이지 정산 > 판매작 홍보)에서는 머리말과 [닫기]가 나온다.
      - **작가 알림은 그 전시를 열어둔 채로 보낸다** — `artistExhibitionLink(id)` → `?tab=applications&ex=<id>`.
        `ApplicationsSection` 이 그 값을 읽어 **탭까지 바꾸고** 해당 카드를 펼친다(다른 탭이면 카드가 아예 안 보인다).
        딱 한 번만 실행할 것(`deepLinkDone`) — refetch 마다 걸리면 사용자가 접어도 다시 열린다.
        마이페이지의 `My Page` 제목은 없앴다 — 우측 사이드바가 현재 위치를 알려주고 각 탭이 제 이름을 갖는다.
      - **공개 페이지 이름 아래는 [한 줄 소개] → [인스타]** 순. 한 줄 소개가 없으면 **아무것도 쓰지 않는다**
        (예전엔 '아티스트 포트폴리오' 라는 누구에게나 해당되는 문구가 자리만 차지했다).
      - **포맷 카드에 '포맷 A' 같은 이름과 설명을 두지 않는다** — 고르는 단서는 표지 그림과 판형 배지다.
      - **정보가 빠진 작품 안내는 빨간 글씨 한 줄**(노란 상자 아님 — '주의'로 안 읽히고 자리만 컸다):
        "작품 N점에 작품명·재료·크기·연도가 없습니다. 홈페이지에서 정보를 채워 퀄리티를 높여보세요."
      - **포맷 PDF**: 4종(16:9 / A4가로 / A4가로 / A4세로) 중 골라 미리보기 후 저장. 미리보기는 PDF와 **같은 HTML**을 축소해 보여준다(`components/shared/PortfolioFormatPicker.tsx`, `lib/portfolioFormats.ts`).
        마이페이지 **[포트폴리오] 탭**에 있다(내용은 [홈페이지]에서 고친다).
      - ⚠️ **아래 「가이드형 디자인」의 화면 설명(`PortfolioFormatPicker`·설정 탭 3개·[표지 편집] 인라인 패널)은 2026-10-03 에 화면째로 바뀌었다** — 지금 화면은 규칙 62·93.
        엔진(`portfolioFormats.ts`)의 배치·캡션·글자·설명 규칙은 2026-11-30 에 다시 짰다 — **규칙 93 이 먼저다**(여백 비율·`color-mix` 금지·파생 색 대비·자르지 않기는 그대로).
      - **가이드형 디자인 — 제작 화면(2026-08-29)**. `PortfolioFormatPicker` 는 4샘플 그리드가 아니라 **좌측 sticky 설정(탭 3개) / 우측 단일 라이브 미리보기**.
        ⚠️ **설정은 탭 3개**(표지 / 색·글꼴 / 작품·본문)로 묶고 탭 안에서만 스크롤 — 세로로 다 쌓았더니 "설정란이 존나 길어" 못 쓴다는 지적. 저장·전체화면 버튼은 탭 밖 하단 고정.
        ⚠️ **라벨은 디자이너 용어 금지, 눈에 보이는 대로** — "밴드 상단"→"사진 위·이름 아래", "타이포"→"사진 없이", "뮤지엄 라벨"→"작품+설명" 등(작가가 뭘 얻을지 바로 알게).
        **포맷 A/B/C/D 프리셋 없음. 표지는 디자인된 레이아웃 22종 선택**(자유 축 조합은 폐기 — 아래 ⚠️표지). 컨트롤:
        **표지 레이아웃 15종(그룹은 눈에 보이는 대로: 사진 없이 3·대표작 1점 6·여러 작품 2·색 배경 3·심플 1) + 글꼴 6 · 색[배경 8·글자 7·강조 7] · 판형(세로/가로/와이드) · 작품 페이지 레이아웃(1점 크게/작품+설명/꽉채우기/2점씩/4점씩/6점목록) · 설명 · 작품 정보 위치 · 본문 정렬**.
        ⚠️ **표지 글 요소(머리말·한 줄 소개·연도·이름 강조색)와 사진은 세팅 메뉴에서 뺐다** — 기본 전부 표시하고 **미리보기 표지를 클릭하면 아래 [표지 편집] 인라인 패널**이 열려 끄거나 바꾼다(미리캔버스식). **사진은 슬롯별**: `coverImageIds: number[]`(표지 칸에 넣을 작품 id를 순서대로, **`0`=빈 칸**). 여러작품 표지(4점 격자 등)는 칸을 골라(활성) 아래 작품 띠에서 채우고, 칸의 × 로 비운다. **미편집(빈 배열)이면** 포트폴리오 순서(자동)+부족 시 사진 있는 표지로 폴백; **편집하면(배열 있음)** 그 레이아웃을 그대로 유지하고 **빈 칸은 폴백 없이 빈 자리로 둔다(전부 비워도 격자 유지)** — 빈 셀은 `gridCell(url='')`이 소프트 패널만 그린다. 옛 단일 `coverImageId` 는 `[id]` 로 마이그레이션. 영문 머리말 문구=`coverEyebrowText`(override, 비우면 기본 'ARTWORK PORTFOLIO'; `EYEBROW` 상수를 직접 쓰지 말고 `v.eyebrow`), 한 줄 소개 문구=`coverTaglineText`(표지 전용 override, 포트폴리오 tagline 안 건드림 — 비우면 표지 소개 줄 없음). `CoverInlineEditor`(`PortfolioFormatPicker`), 표지 페이지 아래에만 렌더(미리보기 표지 클릭으로 열림).
        ⚠️ **작품·본문 탭은 레이아웃별로 적용 여부가 다르다**(`bodyApplicability`): 작품 설명은 **`hero`·`label`(한 장에 한 점)에서만** 나온다(나머지는 회색 비활성 + 이유 표시). 지면에 못 담은 글은 **자르지 않고** 뒤 글 페이지(「〇〇 이야기」, `prosePages`)로 잇는다. 작품 정보 위치(worksCaption)는 **duo/grid 에서만** 유효(hero=가운데 고정·label=라벨블록·full=하단좌측·index=제목만). 레이아웃 바꿀 때 못 쓰는 값은 정리(설명→싣지 않음).
        - **편집 가능한 PPTX 내보내기**(2026-08-30, `renderPagesToPptx`/`downloadPortfolioPptx`, pptxgenjs 동적 import). 페이지를 이미지로 붙이지 않는다 — **렌더된 DOM을 걸어**(`serializePage`) 각 요소를 네이티브 개체로: 텍스트→`addText`(runs, 위치=getBoundingClientRect·스타일=getComputedStyle, px→pt=`px*k*72`), `<img>`→`addImage`(canvas `toDataURL` 임베드, 1500px 캡), 배경·테두리→`addShape('rect')`. 슬라이드=페이지, 판형 mm→inch. **텍스트 잎 판정**(`isTextLeaf`: 자식이 전부 인라인)으로 컨테이너 배경과 텍스트 이중출력 방지, 색 다른 `<span>`(상태 배지)은 run 으로 분리. ⚠️ **글꼴은 이름 참조** — 한글 웹폰트는 보는 PC에 없으면 대체되므로 `faceOf`가 널리 깔린 **맑은 고딕/바탕**으로 매핑(색·위치·사진·정렬은 그대로). PDF와 같은 이미지 프리페치(동일출처 blob→canvas taint 없음) 재사용. 검증: 실제 생성 후 LibreOffice 렌더가 HTML과 일치 + slide XML 개체 카운트. ⚠️ **`hexOf()` 는 `rgba?()` 만 파싱한다** — 크롬이 `color(srgb …)` 로 내리는 색(= `color-mix` 결과)은 null 이 되어 도형이 **에러 없이 조용히** 빠진다.
        - **⚠️ 그림 크기 슬라이더는 음영(패널)도 함께 줄인다**(`panelBox`/`fillImg`, 2026-08-30) — 이미지만 줄이면 회색 패널이 남아 어색했다. 패널을 영역의 `coverImgScale`%로, 이미지는 패널 100%(비율 유지). heroBox/gridCell/squareHero/mosaic 큰칸 적용. `cImg`는 패널 없는 bandBottom 전용.
        - **표지·작품 선택 UI = 미니 목업 그리드**(2026-08-30): 텍스트 칩 대신 실제 표지/작품 페이지를 회색 자리표시 이미지로 축소 렌더(`CoverMock`, `coverMocks`/`worksMocks` useMemo). 표지에 **그림 크기(`coverImageScale` 0.6~1.0)·글자 크기(`coverTextScale` 0.8~1.25) 슬라이더**([표지 편집] 패널). 그림 스케일은 표지 전용 모듈변수 `coverImgScale`(heroBox/gridCell/cImg만 참조, body 는 1)로, 글자 스케일은 `ft(v,base,…)`가 `fitTitle` base·min 을 배율(여전히 폭·줄수로 바운드, 안전). **이름 겹침(overlap) 삭제 → 21종**(2026-08-30), **6종 더 삭제 → 15종**(2026-09-04 사용자 요청:
          큰 이름(좌측)·이름 아래쪽·큰 이름+사진·3점 가로·이름+작품 띠·구석 여백).
          ⚠️ 표지를 없앨 땐 `normalizePdfDesign` 의 `RETIRED` 표에 **같은 그룹에서 가장 가까운 표지**를 적을 것 —
          기본값(bandTop)으로 떨어뜨리면 '사진 없는 타이포 표지'를 고른 사람이 갑자기 사진 표지를 받는다.
          editorialLeft·baseline→stacked / poster·overlap→fullTint / triptych·filmstrip→grid2x2 / corner→ruleFrame.
          ⚠️ **삭제한 표지를 `DESIGN_DIRECTIONS` 가 참조하고 있지 않은지 확인할 것** — 자동 편집이 그걸 고르면
          타입은 통과하는데 렌더가 기본값으로 폴백한다(에러 없이 조용히).
        저장은 `Portfolio.designConfig`(JSON: `{bg,ink,accent,font,page,worksLayout,desc,worksCaption,proseAlign,coverLayout,coverEyebrow,coverEyebrowText,coverTagline,coverYear,coverNameAccent,coverImageIds,coverTaglineText,coverImageScale,coverTextScale}`). `normalizePdfDesign` 기본 = 화이트/블랙/레드·명조·세로·**작품 hero(쪽당 1점)**·설명none·글배치below·본문왼쪽·표지 bandTop·글요소 전부표시. 옛 `palette`·옛 글꼴(serif→myeongjo/sans→gothic)·**옛 `density`(1/2/4)→`worksLayout`(hero/duo/grid)**·옛 이미지없음→`coverLayout:'serifCenter'`·옛 6키(editorial→bandTop 등) 자동 마이그레이션. 옛 표지 축·`cover:'studio'` 키는 **조용히 무시**.
        - **⚠️ 본문도 디자인됐다(2026-08-29, 표지만 22종 만들고 본문 방치한 걸 사용자가 지적 → 격상)**. 실서버 40명 = 작품 중앙 8점·회화, 그래서 **작품 페이지가 PDF의 핵심**. `worksLayout`(WORKS_PER_PAGE hero1/label1/full1/duo2/grid4/index6): **hero**(대형 단독) · **label**(뮤지엄 라벨=작품+옆 캡션블록[재료·크기·연도·상태·설명], 긴 설명은 뒤 글페이지로 spill) · **full**(전면, 소프트패널) · **duo/grid/index**(격자, `gridWorksPage`). 작가노트는 **`statementPages`**: 짧으면 세로 중앙+대형 인용(옛날엔 상단에 붙어 90% 텅 빔), 길면 `prosePages` 폴백. 회귀 **`scratchpad/pf/audit.mjs`**(worksLayout×설명×판형×작가 216조합 2,688장, 넘침 0).
        - **색은 `lib/portfolioColors.ts`** — 배경/글자/강조를 **따로** 고르고 sub·line 은 자동 도출(mix). **배경색별 추천 글자색**은 WCAG 대비(≥4.5), **추천 강조색**은 ≥3.0(`mono`=글자색은 항상 추천)으로 자동 판정(화면에 초록 점). 배경 바꾸면 대비 부족한 값을 추천값으로 자동 교체(`setBg`). ⚠️ **표지·본문 전부 `theme.bg/ink/sub/accent/line` 만 쓸 것**(하드코딩 금지) — 실제로 CV/약력을 `#4a4a4a`/`#3a3a3a`, 작품이야기를 `#444` 로 박아 **다크 배경에서 작가이력이 안 보였다**(2026-08-29 수정). 렌더 host 배경도 `theme.bg`(옛 `#fff` 는 다크에서 흰 플래시).
        - **⚠️ 표지 = 디자인된 레이아웃 22종(2026-08-29, 진화: 8프리셋→자유축조합→6레이아웃→22레이아웃)**. **왜 6→22**: 실서버 40명 조사 결과 **한줄소개 0명·작가노트 대부분 없음·작품 중앙 8점**(한국화가들) → 표지는 **이름+(선택)작품+연도만으로 아름다워야** 하고, 6종은 "개짜쳐"(사용자). fliphtml5/캔바 같은 템플릿 갤러리로 일반화. `COVER_LAYOUTS`(22, `group`·`minImages`·`render`). 그룹: **타이포**(serifCenter/editorialLeft/stacked/baseline/nameplate) · **이미지**(bandTop/bandBottom/matted/fullTint/squareHero/side/poster/overlap) · **여러 작품**(grid2x2/triptych/mosaic/filmstrip — 실제 여러 그림을 표지에 보여줌) · **색**(accentField/colorBand/split) · **미니멀**(corner/ruleFrame). 색·글꼴은 theme 토큰(자유). **회화 크롭 금지** → 이미지·그리드셀 전부 `img()`(object-fit:contain). **안전**: 표지는 고정 page(overflow:hidden) 안 absolute라 페이지를 못 넘긴다. 이름 `fitTitle`(슬롯 폭·줄수 자동축소 min32), 한 줄 소개 `-webkit-line-clamp`. `coverHtml`이 **이미지 부족 시 폴백**(minImages 미달 → 1장↑ bandTop, 0장 serifCenter). 회귀 **`scratchpad/pf/audit.mjs covers`**(21레이아웃 × 작가 3 × 판형 3 = 189조합, 요소 페이지밖 검사, 넘침 0).
        - **엔진 이음새**: `applyDesign(theme, design)` 가 색·판형(`page`)·밀도(`worksPerPage`)·글꼴(`display`/`bodyFont`/`titleSerif`)·본문정렬(`proseAlign`)을 갈아끼운 **파생 테마**를 만든다. ⚠️ **본문(여백 PAD·러닝요소)은 표지와 무관하게 항상 `archive` base** — `buildPortfolioPages` 가 `applyDesign(themeById('archive'), design)` 로 고정. 글꼴 프리셋(`FONT_PRESETS` 6)은 제목+본문 한 쌍, Google Fonts `<link>`(`PORTFOLIO_FONT_HREF`)를 피커 마운트 때 지연 로드.
        - 데모 리뷰용 리치 포트폴리오(작동 사진 + 캡션·약력·경력·시리즈)는 `backend/scripts/seed-demo-portfolio.ts [userId]`(로컬 전용).
        - **작품 배치는 밀도 기반 일반 그리드**(`gridWorksPage`) 하나로 통일 — 판형 방향(가로/세로)×밀도(1/2/4)로 cols×rows 결정. 옛 포맷별 분기(studio 3업/story 내러티브)는 미사용(참고용 dead code).
        - ⚠️ **높이 안전이 전부다**: 페이지는 `height:avail` 고정, 캡션 높이는 **제목·재료 줄바꿈까지 추정**(한글 글자폭 넓음)해야 한다 — 상수로 뒀더니 좁은 칸(밀도4)+긴 제목에서 **300장이 조용히 잘렸다**. `gridWorksPage` 의 `estCaptionH`(제목·메타 줄 추정 + SAFETY 24)로 잡는다. 설명은 밀도1(한 장에 한 점)에서만 — 좌작품/우설명 + 넘치면 뒤 글페이지로, **자르지 않는다**.
        - ⚠️ **검증은 실측으로 — 하니스는 `scratchpad/pf/`** (사용법은 그 안 README, 2026-08-31 재구축).
          `node audit.mjs all`(넘침·설명줄수·대비 전수 2,688장) · `probe3.mjs`(작품 지면점유) ·
          `blast.mjs`(PDF 가 깨지는 조합) · `fidelity.mjs`(미리보기 vs html2canvas) ·
          `golden*.py`(실제 작가 포트폴리오 5종 실측). **웹폰트 로드 + `document.fonts.ready` 대기 필수** —
          안 그러면 폴백글꼴로 측정돼 무의미하다.
          ⚠️ **하니스를 지우지 말 것.** 여기 적혀 있던 옛 하니스 6개(`pdf-overflow-audit.mjs`·
          `cover-layout-audit.mjs`·`works-caption-audit.mjs`·`covers-22-engine.mjs`·
          `works-layouts-engine.mjs`·`pptx-test.mjs`)가 **전부 사라져 있었고**, 그래서 아래 P0 사고를
          아무도 못 잡았다. 문서에 적힌 "46,752장 → 0" 은 재현 불가능한 숫자였다.
        - ⚠️ **표지에서 사진 높이를 못박고 글을 그 아래 붙이지 말 것** (`coverBandTop`, 2026-08-31).
          사진이 `h*0.5` 고정 + 글이 `top:100+imgH+56` 이라 A4 세로에서 하단 **28.7%**(414px)가 빈 채로
          남았다(위는 7.1%). 한 줄 소개가 그 자리를 메우게 돼 있었는데 — **실서버 작가 81명 중
          한 줄 소개를 채운 사람은 0명**이다(작가노트 2명 / 약력 54명). 즉 예외가 아니라 **전원**이 그 표지를 받았고,
          `bandTop` 은 기본값이라 대부분이 그걸 본다. 지금은 위아래를 다 잡은 flex 기둥 —
          글이 바닥에 앉고 사진이 남는 높이를 전부 가져간다.
          ⚠️ **21종을 전수 측정해서 고칠 것을 고를 것**(`scratchpad/pf/covervoid.mjs`). 비대칭인 건 이것 하나였다 —
          `serifCenter`(41/41)·`nameplate`(43/43)·`accentField`(42/42)는 **위아래가 같이 비는 가운데 정렬**이라
          하단 공백만 보고 고치면 멀쩡한 구성을 망친다. 판정은 **하단 공백이 아니라 위아래 비대칭**으로.
        - ⚠️ **뮤지엄 라벨(`label`)은 라벨에 적을 게 있을 때만 뮤지엄 라벨이다** (2026-08-31).
          이 배치는 지면의 44% 를 캡션 칸으로 비우는데 실서버 작품의 97% 는 적을 게 아무것도 없어,
          페이지 절반이 빈 흰 판이 됐다. `worksPages` 가 캡션·설명이 모두 비면 조용히 `hero` 로 그린다.
          고른 사람에게 배신이 아니다 — "라벨에 넣을 정보가 없으니 작품을 크게" 가 그 의도에 더 맞다.
        - ⚠️⚠️ **`artworkTitle()` 을 캡션에 그대로 쓰지 말 것 — '무제' 로 도배된다** (2026-08-31 실데이터 확인).
          그 함수는 빈 제목에 '무제' 를 돌려준다(정렬이 흔들리지 않게). 그런데 실서버 작품 372점 중
          제목이 있는 건 **10점(2.7%)**, **361점(97%)은 제목·재료·크기·연도가 전부 비어 있다**.
          그래서 26점짜리 포트폴리오가 **26쪽 내내 그림 아래 '무제' 한 단어만** 달고 나왔다 —
          정보가 아니라 "작가가 대충 만들었다"는 인상만 준다. 공개 홈페이지(`HomepageView`)는
          이미 `hasTitle()` 로 걸러 왔는데 **PDF 엔진만 안 걸렀다.**
          지금은 `captionParts()` 하나가 "무엇을 그리는가"를 정하고 **렌더와 높이 추정이 그걸 같이 본다** —
          캡션이 통째로 비면 자리를 아예 예약하지 않아 작품이 지면을 더 쓴다(실데이터 hero 골든의 93~117%).
          ⚠️ `captionHtml` 만 고치면 안 된다 — `labelWorksPage`·`fullWorksPage` 가 **따로** `artworkTitle()` 을
          쓰고 있었다(회귀 테스트가 잡았다). 새 레이아웃을 만들 때도 `captionParts` 를 통과시킬 것.
        - ⚠️ **작품 이미지 상자에 `height` 를 못박지 말 것 — `max-height` 여야 한다** (`heroWorksPage`).
          정사각·가로 작품은 폭에서 먼저 걸리므로(세로 지면에서 흔하다) 고정 높이 상자 안에서 위아래로 뜨고,
          그만큼 캡션이 작품에서 멀어진다 — 실측 **145~185px**. 미술관 캡션은 작품 바로 아래 붙는다.
          상자를 내용 높이로 두면 바깥 flex 가 작품+캡션을 **한 덩어리로** 가운데 정렬한다.
          넘침은 `max-height` 가 그대로 막으므로 안전하다.
          ⚠️ 다만 **격자(`gridWorksPage`)의 `height:imgH` 는 유지할 것** — 거긴 칸마다 같은 크기 패널을
          만들어 좌우를 맞추는 게 목적이다(비율이 제각각인 작품을 나란히 둘 때 필요).
        - ⚠️⚠️ **페이지 HTML 에 `color-mix()` 를 쓰지 말 것 — PDF 저장이 통째로 실패한다** (2026-08-31).
          크롬은 `color-mix()` 를 `color(srgb …)` 로 계산해 내리는데 **html2canvas 1.4.1 이 그걸
          파싱하다 던진다**(`unsupported color function "color"`). `renderPagesToPdf` 에 방어가 없어
          그대로 reject 되고 화면엔 "PDF 생성에 실패했습니다" 한 줄만 뜬다. PPTX 는 더 나쁘다 —
          `hexOf()` 가 `rgba?()` 만 받아 null 을 돌려주고 배경 도형이 **에러 없이 조용히** 빠진다.
          실측: `softPanel()` 하나 때문에 **표지 21종 중 13종 · 작품 6종 중 4종**이 걸려
          **조합 126가지 중 16가지(13%)에서만 PDF 가 나왔다**(기본값 bandTop+hero 포함).
          색은 `portfolioColors.ts` 의 **`mixHex()` 로 미리 섞어 hex 로** 넣을 것.
          회귀는 `portfolioFormats.test.ts` 가 전 조합 페이지 HTML 에서 `color-mix`·`lab/lch/oklab/oklch/color()`
          를 금지해 잡는다. **화면(크롬)에서는 멀쩡해 보이므로 눈으로는 절대 못 찾는다.**
        - ⚠️ **여백(`PAD`)·행간·캡션 상수는 판형에 비례시킬 것** (2026-08-31). 예전엔 A4 세로 기준
          픽셀 상수 하나를 전 판형에 썼는데, `applyDesign` 은 판형만 갈아끼우므로 그 값이 크기가
          다른 지면에 그대로 갔다 — 상하 224px 은 A4 세로(1414)에서 15.8% 지만 **와이드(900)에서는 24.9%**,
          같은 설정인데 지면의 4분의 1이 여백이 되고 그만큼 작품이 작아졌다(hero 45.8% → 17.6%).
          비율의 분모는 **각 테마의 원래 판형**이라 그 판형에서는 기존 값이 그대로 재현된다.
          ⚠️ 러닝 머리말 자리(`runTop`)도 **같이** 내릴 것 — 여백만 비례시키면 짧은 판형에서 머리말이
          본문 시작선을 넘어 작품과 겹친다. 머리말 덩어리는 글꼴이 고정이라 안 줄어드니 위 여백에 바닥을 둔다.
        - ⚠️ **캡션 높이 상수는 실측값이어야 한다** (`CAP_TOP`/`CAP_TITLE_LINE`/`CAP_META_LINE`, 글꼴 6종 실측).
          옛 상수(제목 28·보조 23)는 실제(21~26·15~17+5)보다 커서 **그 차이만큼 작품이 작아졌다** —
          격자에서 캡션 예약이 한 행의 40% 를 먹는데 실제 캡션은 그 3분의 2였다.
          `shortDescHtml` 의 글자폭은 `13*0.62`(=8.06px)로 잡혀 있었지만 **실측은 12.1px** 이라
          55% 과대평가였고, "2줄" 컷이 실제로는 3줄을 통과시켰다(예약 42px에 60px). 넘침이 안 났던 건
          `SAFETY`(24px) 쿠션이 그 초과분을 먹고 있었기 때문 — **글꼴 편차용 쿠션이 산수 오류에 이미
          소진돼 있었다.** 글 전체가 쓰는 `CHAR_W_RATIO` 로 통일했다. ⚠️ SAFETY 자체는 줄이지 말 것(별개).
        - ⚠️ **파생 색(`sub`/`line`)도 대비를 재야 한다** (`portfolioColors.ts`). `ink`·`accent` 만 검사하고
          거기서 나오는 색은 아무도 안 쟀는데, **작품 캡션(재료·크기·연도)·작품 설명·CV 영문 라벨·연락처**가
          전부 `sub` 다. 옛 상수 `mix(ink,bg,0.45)` 는 흰 배경·검정 글자에서도 **3.90:1**(AA 미달)이었고,
          화면이 '추천'(초록 점)으로 표시하는 29조합 중 **23개(79%)가 미달**, 최저 2.76:1 이었다.
          이제 `towardBg()` 가 **대비를 만족하는 가장 물린 값**을 찾는다(상수 아님).
          `line` 은 헤어라인이라 인쇄 관례(1.2~1.3:1)를 따르되 **하한**을 둔다 — 어두운 배경에서 1.03:1 이라
          사실상 안 보였는데, 그 선이 곧 디자인인 표지가 셋이다(얇은 테두리·명패·가운데 액자).
          강조색 추천 기준도 3.0 → **4.5** 로 올렸다 — 강조색은 10~13px 글자로도 쓰이는데
          3.0 기준 추천 38조합 중 **19개(50%)가 12px 기준 미달**이었다. 초록 점은 약속이므로 가장 가혹한 쓰임에 맞춘다.
        - ⚠️ **표지는 색을 하드코딩하지 말 것** — `theme.bg/ink/sub/accent/line`(팔레트)만 쓴다(`renderCover`/`coverTextBlockHtml` 준수). 밴드 위 글자는 `theme.bg` 로 뒤집는다.
        - ⚠️ **미리보기 스케일은 적용된 판형(design.page)으로** — `PortfolioFormatPicker` 가 `PAGE_DIMS[design.page]` 를 `MakerPreview`/`PreviewModal` 에 넘긴다. 노브(표지축·글꼴·색·판형·밀도·설명·작품글배치·본문정렬) 서로 독립.
        - ⚠️ **PUT /portfolio 는 designConfig 를 '보냈을 때만' 갱신**(백엔드) — 홈페이지 내용 저장(전체 교체)이 이 설정을 안 지운다. 디자인 저장(`designMutation`)만 실어 보내고 포맷 저장은 안 보내 보존. 회귀: `portfolioFormats.test.ts`·`portfolio-artwork.test.ts`.
      - **편집 화면은 좌우 2단**(lg↑): 왼쪽 묶음 / 오른쪽 **홈페이지 모양 실시간 미리보기**. lg↓ 에서는 저장 바의 [미리보기] → 전체 화면 시트(`PreviewSheet`).
        (예전엔 좁은 화면의 미리보기가 입력란 **전체 뒤**, 3,289px 아래에 있어 보면서 쓸 수가 없었다.)
        ⚠️ 2단 컨테이너에 **`items-start` 를 주지 말 것** — 오른쪽 열이 제 내용 높이로 줄어 sticky 가 움직일 여지가 0이 된다
        (실측: y=800 에서 미리보기가 화면 밖으로). 기본값 stretch 여야 왼쪽 열 높이만큼 늘어난다.
        미리보기는 편집 영역 끝(2단 구간)까지 따라오고, 그 아래 저장바+푸터 구간에서는 자연히 올라간다.
        미리보기는 공개 페이지와 **같은 컴포넌트**(`components/shared/HomepageView.tsx`)를 쓴다 — 따로 만들면 어긋나고,
        실제와 다른 미리보기는 볼 이유가 없다. 저장 전 입력값을 그대로 반영한다.
      - ⚡ **작품 격자는 타이핑할 때마다 다시 그리지 않는다** — 30장이면 한 글자마다 30개 figure/img 가 재조정돼 입력이 밀린다.
        `HomepageView` 가 **내용 지문(artSignature)** 으로 memo 한다(참조가 아니라 내용으로 판단하므로 부모가 객체를 매번 새로 만들어도 안전).
        지문에 캡션·시리즈를 포함해야 작품 정보를 고쳤을 때는 다시 그려진다. 라이트박스 콜백(`onOpenImage`)은 **`useCallback` 필수** — 매 렌더 새로 만들면 memo 가 깨진다.
      - **편집 화면의 저장은 하단 고정 저장바** 하나다. ⚠️ **모바일에서는 하단 탭바 위**에 붙인다 —
        `sticky bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] lg:bottom-0 z-30`. `bottom-0` 이면 탭바(`fixed z-40`) 밑에 깔려
        페이지 맨 끝에서만 보인다(2026-10-02 실측: 저장 버튼 자리를 눌러 보면 탭바의 [커뮤니티] 가 잡혔다). 자세한 규칙은 60.
        ⚠️ 저장바는 **묶음 안이 아니라 화면 맨 끝**에 둘 것 — 안에 두면 sticky 가 그 묶음 높이에서 끝난다(예전 실측 y=-299).
      - **경력 항목 이름(개인전·단체전…)은 그 아래 줄들보다 커야 한다** — 예전엔 이름이 12px 회색, 내용이 14px 이라
        이름이 더 작았다. 한 열에 두 덩어리가 들어가면 어디서 개인전이 끝나고 수상이 시작되는지 안 읽힌다.
        지금은 이름 14px 진하게+밑줄 / 내용 13px 회색.
      - **경력 배치는 `lib/careerColumns.ts` 의 `splitIntoColumns`** — 공개 페이지·마이페이지 읽기 뷰 공용.
        grid 는 한 **행**의 높이가 제일 긴 칸에 맞춰져(단체전 20줄 vs 개인전 3줄) '수상 및 선정'이 개인전에서 한참 떨어졌다.
        `items-start` 로도 행 높이는 안 줄어든다. **항목 줄 수를 무게로 주고 그때그때 제일 짧은 열에 담는다** —
        단순 라운드로빈은 2열에서 무너진다(수상이 20줄 단체전 아래로 밀려 1180px). 열 수는 `useCareerColumns`(sm 640/lg 1024, Tailwind 와 같은 경계).
    - **찜 목록**: 필터 `전체 / 갤러리 / 공모 / 전시 / 작품`. **찜 취소 시 목록에서 즉시 제거.**
      **좋아요한 작품은 별도 탭이 아니라 여기 '작품' 필터**다(2026-08-27) — 둘 다 '모아둔 것'이라 탭을 나눌 이유가 없었다.
      '전체'에서는 찜한 항목 아래에 좋아요한 작품을 이어 붙인다(카드 모양이 달라 격자는 따로 둔다).
    - ⏹ **'내 리뷰' 탭은 삭제**(2026-08-27). 리뷰 **수정·삭제는 갤러리 상세에서 작성자 본인에게 그대로 열려 있다** —
      없어진 것은 '내 리뷰를 한곳에 모아 보는 목록' 뿐이다. 되살리려면 git 에서 `MyReviewsSection` 을 가져오면 된다.
    - **[내 전시]에서 전시 운영까지 끝낸다** — 2026-11-20 부터 **줄 목록 + 전시 화면**(규칙 88): 줄을 누르면 마이페이지 안에서 그 전시 화면
      (`components/workspace/ArtistExhibitionWorkspace.tsx`, 탭 [출품 자료 · 정산 · 공지 · 내 지원서])이 열린다. 출품 자료·정산·공지는 운영 화면과 **같은 컴포넌트**
      (`OperationPage` 가 export) — 복제하면 갤러리의 '대신 입력'(proxyFor)과 갈라진다. 처음 열 탭은 지금 할 일(`artistDefaultView`).
        - 작가가 `/exhibitions/:id/operation/new` 로 오면 **마이페이지의 그 전시로 되돌려 보낸다**(라우트는 살려둘 것 — 아래 참고).
        - (2026-08-27~11-19 의 카드 아코디언 · `ArtistOperationPanel` · 늘 그리던 일정 줄은 없앴다.)
    - 🧪 **단계별 확인용 테스트 데이터**: `backend/scripts/seed-artist-stages.ts`
      (심사중·거절·수락/자료미제출·자료제출완료·확정·전시종료·정산요청·정산완료 8단계).
      제목이 전부 `[TEST]` 로 시작하고 `--clean` 으로 남김없이 지운다. **로컬 전용**(NODE_ENV=production 이면 중단).
      ⚠️ 만든 공모는 `status='APPROVED'` 라 **공개 모집공고 목록에도 뜬다** — 확인이 끝나면 반드시 --clean 할 것.
    - 🔑 **알림 링크는 받는 사람에 따라 다르다** (`backend/src/lib/notifyLinks.ts`).
      작가에게 가는 것은 `ARTIST_EXHIBITION_LINK`(`/mypage?tab=applications`), 갤러리·Admin 은 `operationLink(id)`.
      ⚠️ 실수하기 쉽다 — 정산 재촉(`SETTLEMENT_REMINDER`)과 이의 제기(`SETTLEMENT_ISSUE`)는 **오너에게** 간다.
      작가 링크로 바꾸면 오너가 작가 전용 탭으로 튕겨 아무것도 못 한다(실제로 그렇게 바꿨다가 테스트에 걸렸다).
      회귀는 `backend/src/__tests__/notify-links.test.ts` 가 소스를 대조해 잡는다.
      ⚠️ **운영페이지 라우트를 지우지 말 것** — 이 변경 전에 발송된 알림이 옛 주소를 들고 있다.
    - **지원 내역 관리**: 지원한 공모 목록에서 상태 배지 표시 (접수/검토중/수락/거절).
      - **상태 필터**: 전체/접수/검토중/수락/거절 탭으로 필터링 + 각 상태별 카운트 표시.
      - **지원 답변 확인**: 카드 클릭 시 확장하여 내가 입력한 커스텀 답변(텍스트, 선택, 다중선택, 파일) 확인 가능.
      - **공모 상세 이동**: 확장 영역에서 해당 공모 상세 페이지로 바로 이동.
- **Gallery 유저**:
    - **등록 진입점은 전용 페이지**(2026-08-29) — 목록(갤러리/전시/모집공고)·마이페이지의 [등록] 버튼은 **`/galleries/new`·`/exhibitions/new`·`/shows/new`** 로 이동한다(커뮤니티 글쓰기처럼 화면 전환, 새 탭 아님). 이 페이지들은 `MyPage.tsx` 의 `MyGalleriesSection`/`MyExhibitionsSection`/`MyShowsSection` 을 **`createOnly` 모드**(폼만·목록/헤더 숨김)로 렌더하는 export 래퍼(`GalleryRegisterPage` 등, GALLERY 전용). 제출 성공 시 `/mypage?tab=my-...` 로, 취소/뒤로가기는 이전 화면으로. 버튼 스타일은 옅은 빨강 아웃라인 알약(커뮤니티 [글쓰기]와 통일).
    - **갤러리 등록**: [이름, 주소, 소개, 대표자명, 전화번호, 대표 이미지, 지역 태그] 승인 요청.
    - **공모 등록**: [**진행 범위**, 대상 갤러리 선택, 제목, 구분(개인전/아트페어), 공모시작일, 공모마감일, 전시시작일, 전시종료일, 모집인원, 지역, 소개] 승인 요청. **4개 날짜 필드 모두 필수.**
      - **진행 범위**(2026-09-10): [전시까지 진행] / [공모만 진행]. **공모만 진행하면 자료제출 마감일 칸이 사라지고**,
        수락 이후 단계(자료제출·전시·정산)가 생기지 않는다. 자세한 규칙은 위 「공모 진행 범위」 절.
      - **검증 강화**: 미입력 필수 항목을 구체적으로 표시 (줄바꿈 toast + 빨간 테두리/라벨 하이라이트). 입력 시 즉시 에러 해제.
    - **공모 추가정보 (커스텀 필드)**: 공모 등록 시 지원자에게 추가 요청할 정보 설정 가능.
      - 필드 타입: **텍스트**(text, 글자수 제한 설정 가능 / maxLength > 200이면 textarea로 자동 렌더링), **선택형**(select, maxSelect로 단일/복수 제어: 1=단일선택 라디오버튼, 2+=최대N개 체크박스, 0=무제한 체크박스), **파일 업로드**(file)
      - 각 필드에 라벨, 필수 여부, 옵션(선택형 시) 개별 추가/삭제 가능
      - 텍스트 필드: `maxLength` 속성으로 글자수 제한 (0 = 무제한). 지원 모달에서 실시간 글자수 카운트 표시.
      - 선택형 필드: `maxSelect` 속성으로 동작 제어 (1=단일선택 라디오버튼, 2+=최대N개 체크박스, 0=무제한 체크박스). 초과 시 체크박스 비활성화 + 카운트 표시.
      - **maxSelect vs 옵션 수 검증**: 최대 선택 수가 옵션 수보다 많으면 등록/수정 시 경고 후 차단.
      - 게시(승인) 후에도 Gallery 오너가 커스텀 필드 수정 가능 — **공유 모달** `components/shared/CustomQuestionsEditor.tsx`(default export `CustomQuestionsEditModal`)를 **MyPage 내 공모 카드의 [지원자 관리] 패널 안 "추가 질문 수정" 버튼**에서 호출 → `PATCH /exhibitions/:id/custom-fields`. (카드 상단 버튼이었는데 2026-08-28 패널 안으로 옮겼다 — "질문은 등록 때 받는데 왜 있냐"는 지적에, 기능은 유지하되 눈에 덜 띄게. 공고 상세 페이지에는 진입점 없음 — 마이페이지 전용). 단일선택(`type:'select'`,maxSelect 1)↔다중선택(`type:'multiselect'`)은 "중복 선택 허용" 토글로 전환, `maxSelect`도 편집. 등록 폼과 동일한 `CustomQuestionBuilder`/`sanitizeCustomFields`를 공유. 기존 지원자 답변은 유지됨.
      - **백엔드 Zod 스키마**: `customFieldSchema`에 `maxLength`, `maxSelect` optional 필드 포함 → DB 저장/조회 시 유실 방지.
    - **지원자 관리**: 공모별 지원자 목록 조회, 커스텀 답변 확인, 상태 변경 (접수 → 검토중 → 수락/거절).
      - **엑셀(CSV) 다운로드**: 지원자 목록을 CSV로 내보내기 (이름, 이메일, 지원일, 상태, 커스텀 답변 포함). BOM 포함 UTF-8 인코딩.
      - API: `GET /exhibitions/:id/applications`, `PATCH /exhibitions/:id/applications/:appId`
    - **상태 확인**: 승인 대기 / 승인 거절(**거절 사유 확인 가능**) / 승인 완료 상태 제공.
    - **수정 정책**: 승인 후 상세 내용만 수정 가능. 초기 정보 수정은 Admin에게 수정 요청 기능 사용.
- **Admin 유저**:
    - **승인 큐**: 갤러리/공모 등록 및 수정 요청 승인/거절(**거절 시 사유 작성 필수**).
    - **아트링크 주최 공모**: 마이페이지 [주최 공모] 탭. 승인 절차 없이 바로 게시된다.
      **운영 갤러리는 선택**이다(2026-09-10) — 비워 두면 주관 갤러리 없이 아트링크(관리자)가 직접 운영하고,
      지원 알림도 관리자에게 간다. 등록 후에도 [운영 갤러리 변경]에서 전부 떼어낼 수 있다.
    - **운영 관리**: Hero Section 관리 시 **[등록 전 미리보기]** 기능 제공. (혜택 관리는 2026-11-21 에 없앴다 — 규칙 89)
    - **이달의 갤러리**: 갤러리 검색 선정 및 **등록 기한 만료 시 자동 제거** 로직 구현.
    - **할 일 보드**: 마이페이지 '할 일 보드' 탭 (`components/admin/KanbanSection.tsx`). Admin 계정끼리 회의 내용·할 일 정리.
      - **화면은 한 장뿐** — 보드를 클릭해 들어가는 단계가 없다. 보드 목록에 각 보드의 할 일이 그대로 펼쳐지고 거기서 다 한다. 머리말을 눌러 접을 수 있고 접은 상태는 localStorage 에 남는다.
      - 그래서 `GET /kanban/boards` 가 **항목·세부항목까지 통째로** 준다(보드별로 또 부르면 N+1). 쿼리 키는 `['todo-boards']` 하나.
      - **보드 여러 개**(회의별·주제별), 각 보드는 **체크박스 목록 하나**. 항목에 담당자(Admin만)·마감일·본문·댓글·세부항목.
      - **세부항목은 목록 화면에 그대로 펼쳐진다** — 모달을 열지 않고 거기서 바로 추가·체크·이름수정·삭제. 상위 줄엔 `2/3` 배지.
      - **세부를 다 체크해도 상위 항목은 자동 완료 안 됨** — 확인·보고가 남을 수 있고, 자동으로 목록에서 사라지면 되돌리기 번거롭다.
      - 세부항목은 **체크해도 자리가 안 바뀐다**(상위와 다름). 서너 줄에서 줄이 튀면 다음 걸 누르기 힘들다.
      - **완료는 `doneAt` 하나로만 판정** — 상태 필드를 따로 만들지 말 것. 두 곳에 두면 어긋난다.
      - **체크해도 `position` 은 안 바꾼다** — 완료 항목은 정렬로만 뒤로 간다. 실제로 줄을 옮기면 **체크를 푸는 순간 원래 자리로 못 돌아온다**. [완료한 항목 숨기기] 토글 제공.
      - **순서 변경은 전체 순서 id 배열**을 통째로 보낸다(`PATCH /boards/:id/reorder`). index 로 주고받으면 화면(완료가 뒤로 밀림)과 실제 position 이 어긋난다.
      - **이동 두 경로**: 드래그앤드롭(데스크톱) + 줄의 `↑ ↓` 버튼(모바일). HTML5 DnD 는 터치에서 안 되므로 버튼을 지우면 폰에서 순서를 못 바꾼다. 목록 컨테이너의 `onDragOver` 에서 목표 위치를 덮어쓰지 말 것(여백에서도 떠서 맨 아래로 튄다).
      - 드래그는 **같은 보드 안에서만** — 보드를 건너뛰면 항목의 소속이 흔들린다.
      - ⚠️ `routes/kanban.ts` 는 **라우터 전체가** `authenticate, authorize('ADMIN')` 뒤에 있다. 새 엔드포인트를 추가하면 `__tests__/kanban.test.ts` 의 접근 제어 전수 목록에도 넣을 것 — 빠지면 내부 회의 내용이 그대로 샌다.
      - 이름이 `kanban` 인 것은 처음에 3열 칸반으로 만들었던 흔적(2026-08-21 당일 변경). **열 개념은 없다.**
    - **개발자 도구**: 마이페이지 '개발자 도구' 탭의 **[수락 상태 되돌리기 허용]** 전역 토글(`AppSetting` key-value, `GET/PUT /api/admin/dev-settings`). ON이면 **전체 갤러리**가 수락한 지원을 거절로 되돌릴 수 있음 — 되돌리면 해당 작가의 운영페이지 제출물·판매·정산 데이터 삭제 + 정원 슬롯 복구 (정산 완료 공모는 불가). 갤러리 UI는 `GET /api/settings/flags`로 토글 상태 확인.

### 갤러리 스카우팅 — 하트로 모은다 (2026-08-28 개편 · 2026-11-19 초대 폐지)
- **갤러리의 비공개 스크랩(북마크)을 없앴다.** 갤러리도 이제 **하트(좋아요)** 로 작품을 모은다.
    - `ArtworkDetailModal` 에서 갤러리 전용 북마크 버튼 제거(`scrapMutation`·`isScrapped` 표시 삭제). 백엔드 `/explore/scraps`·`/explore/:id/scrap` 라우트와 `explore-engagement.test.ts` 는 **그대로 살려 둔다**(화면만 뗐다).
    - 작품 모달에 남은 액션은 [이웃(FollowButton iconOnly)]·[작품 문의하기](문의 창 — 맥락 카드가 붙는다, 규칙 87)·[하트].
    - ⚠️ **트레이드오프**: 스크랩은 비공개였지만 하트는 **작가에게 보인다**(포트폴리오의 '좋아요한 사람' 명단). "관심을 숨길 이유가 없다"는 판단이라 의도된 것. 회귀는 `e2e/26-invite-engagement.spec.ts` D.
- **[관심 작품] 탭(`tab=scraps`, 라벨 유지)** = 하트 보드. `ArtworkScrapsSection` 이 `/explore/my-likes` 를 읽는다(작가 [찜 목록]의 '좋아요한 작품'과 같은 소스).
  카드는 **작품과 작가 이름뿐**(2026-11-19) — [전시 초대]·[문의하기]·안내 문구 없음. 1:1 공모 초대 자체를 없앴다(위 「1:1 공모 초대는 없앴다」).
- **⚠️ `like` 는 토글이라** 테스트에서 같은 이미지를 두 번 좋아요하면 취소된다. E2E 는 `seedGalleryLike`(`e2e/lib/helpers.ts`)로 **매번 새 작품**에 하트를 눌러 my-likes 를 확실히 채운다.
- **내 공모는 줄 목록 + 공모 한 건 화면**(2026-11-20, 규칙 88 — 그 전 2026-08-28~11-19 는 카드 안 인라인 아코디언 `OperationBody`). 줄을 누르면 `?tab=my-exhibitions&ex=<id>`.
  ⚠️ **`/operation/new` 전용 라우트는 유지 필수** — 옛 알림이 그 주소를 가리킨다(갤러리는 그 공모 화면으로, 관리자는 같은 화면을 단독으로). 회귀 `e2e/35-gallery-exhibition-ops.spec.ts`.

### 3. 서비스 화면별 세부 동작
- **갤러리 찾기**: ⚠️ 2026-11-15 개편 — 지금 모양은 **규칙 83**(카드에 모집 중·전시 중, 모집 중 먼저 → 조회수 순, 있는 지역만, 휴대폰 줄 목록). 아래는 그 전 기록이다.
    - 그리드: 반응형 masonry 레이아웃 (모바일 1열, 태블릿 2열, 데스크톱 3열). 세로형 카드: 상단 이미지(4:3), 하단 정보(이름, 주소, 전화번호, 한줄소개, 찜하기, 별점).
    - 필터: 지역(서울, 경기 북/남, 대전, 부산). **현재 적용된 필터 목록을 화면에 표시.**
      ⚠️ 별점 필터(3/4점+)는 2026-09-10 에 없앴다 — 별점을 안 보여주면서 그걸로 거르게 하면 기준을 알 수 없다.
    - 정렬: 리뷰순(리뷰 **개수**). 별점순은 없앴다.
- **갤러리 상세**:
    - 상단 스와이프 사진, 우상단 하트(찜), 상세 소개(주인일 때만 수정 버튼 노출), 진행 중 공고(D-day).
    - 이름 아래는 **리뷰 개수**(0건이면 '아직 리뷰 없음'). 별점은 2026-09-10 에 없앴다.
    - 전시 종료 후 **홍보용 사진 및 후기 글 등록** 기능 (Gallery 유저 전용).
    - **리뷰**: Artist 전용. [사진(옵션), 텍스트]. 익명 시 `익명의 예술가 N` 표기. Admin은 삭제 버튼 노출.
      ⚠️ **별점 없음**(2026-09-10) — 작성 폼의 별 선택도, 목록의 별 표시도 없다. 서버가 `rating` 을 받지도 않는다.
- **모집 공고**: ⚠️ 2026-11-15 개편 — 목록·상세의 지금 모양은 **규칙 83**(마감 묶음 · 있는 값만 거르기 · 상세 A안 · 일정 띠 · 다른 모집공고). 지원 규칙은 아래 그대로다.
    - D-day가 남은 공고만 노출. 갤러리 별점 및 지역 필터 제공.
    - **지원하기**: 클릭 시 갤러리 오너에게 인앱 알림(NEW_APPLICANT) 발송 (Artist 전용). ※ 포트폴리오 이메일 자동전송 기능은 제거됨(2026-07, mailer 삭제).
    - **커스텀 필드 지원**: 공모에 추가정보 항목이 있으면 지원 시 모달에서 입력.
      - 텍스트: 글자수 제한 시 실시간 카운트 표시, maxLength > 200이면 textarea로 자동 전환.
      - 선택형(select): maxSelect=1이면 **라디오 버튼**, 2+/0이면 **체크박스**. 최대 선택 수 도달 시 나머지 비활성화 + 카운트 표시.
      - **검증 강화**: 제출 시 모든 필수/글자수/선택수 오류를 한번에 수집하여 줄바꿈 toast로 표시. 오류 필드에 빨간 테두리(ring) + 라벨 색상 강조.
      - **커스텀 답변 표시**: 긴 텍스트 overflow 방지 (`whitespace-pre-wrap break-all`), 배경 박스(`bg-gray-50 rounded px-2 py-1`)로 가독성 향상.
    - **지원 상태**: Artist는 마이페이지에서 본인의 지원 상태(접수/검토중/수락/거절) 확인 가능.
