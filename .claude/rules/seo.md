---
paths:
  - "backend/src/lib/seoMeta.ts"
  - "backend/src/routes/seo.ts"
  - "backend/src/lib/bot.ts"
  - "backend/src/lib/viewCount.ts"
  - "backend/src/__tests__/seo.test.ts"
  - "backend/src/__tests__/seo-bots.test.ts"
  - "frontend/index.html"
  - "frontend/src/__tests__/seoMarkers.test.ts"
  - "frontend/src/__tests__/seoBotFilter.test.ts"
---

# 검색 노출(robots · 사이트맵 · 페이지 제목) · 로봇 거르기

> SEO 마커 자체는 CLAUDE.md 규칙 25, 설계 전체는 `architecture.md` '프로그래매틱 SEO'. 검색 노출이나 조회·방문 통계를 만질 때 먼저 읽을 것.

97. **구글이 상세를 그릴 수 있게 — robots.txt 는 `/api` 를 막지 않는다 · 로봇은 통계에서 뺀다** (2026-12-10, 사용자: "구글에 공모명·칼럼 제목으로 검색하면 잘 안 나온다")
    - **원인(실측)**: 화면은 먼저 뜬 뒤 `/api` 로 내용을 받는데, robots.txt 가 `Disallow: /api` 였다. 구글은 robots.txt 를 지키며 화면을 그려서
      실서버 상세가 전부 **'공모를 찾을 수 없습니다'·'글을 찾을 수 없습니다'** 로 그려졌다(= 없는 페이지, soft 404 → 검색에서 빠짐). 2026-08 SEO 를 넣을 때부터 넉 달 동안 그랬다.
      재현 `scratchpad/seo/googlebot-view.mjs`(그 사이트의 robots.txt 를 읽어 막힌 주소를 끊고 그린다 · `EXTRA_DISALLOW=/api` 로 고치기 전 상태).
    - ⚠️⚠️ **robots.txt(`routes/seo.ts DISALLOW`)에 `/api` 를 다시 넣지 말 것.** API 응답(JSON)이 검색 결과에 뜨지 않게 하는 건 `index.ts` 의 `X-Robots-Tag: noindex`(모든 `/api` 응답)가 맡는다 —
      이 표시는 '이 주소를 결과에 싣지 말라'일 뿐 화면을 그리는 데는 쓰게 둔다.
    - **로봇은 통계에서 뺀다** — `/api` 를 열었으니 구글이 화면을 그리며 상세·조회수·방문 요청을 보낸다. 판정은 `backend/src/lib/bot.ts isBotUserAgent`(UA) 하나:
      갤러리·공모·전시 상세 조회수(`bumpViewCount` 의 `userAgent`) · 커뮤니티 글 조회수(`POST /community/:id/view` → `counted:false`) · 일간 방문자(`POST /visits` → 204, 안 남김) · 비회원 둘러보기(204, 안 남김).
      내용 응답은 그대로 준다(그래야 그린다). ⚠️ **조회·방문을 세는 새 길을 만들면 이 함수로 로봇을 뺄 것.**
      ⚠️ 식은 화면 `frontend/src/lib/guestActivity.ts BOT_RE`(비회원 둘러보기·소개 팝업)와 **같아야 한다** — `seoBotFilter.test.ts` 가 소스를 대조한다.
      **HeadlessChrome 은 넣지 말 것**(E2E 59·68 이 '실제 브라우저가 세어지는지' 잰다) · **'naver' 도 넣지 말 것**(네이버 앱 인앱 브라우저 = 사람).
    - **갤러리 없이 연 아트링크 주최 공모도 검색용 제목·사이트맵에** — 조건은 `seoMeta.ts publicExhibitionWhere`(승인 + 갤러리가 있으면 그 갤러리도 승인) 하나를 메타·사이트맵이 같이 쓴다.
      예전 `gallery: { status: 'APPROVED' }` 는 관계가 없는 행을 걸러 실서버 공모 48개 중 31개가 `<title>ArtLink</title>` 에 사이트맵에도 없었다.
      제목은 '공모명 | 작가 모집 - ArtLink'(주최 이름 없이) — 갤러리 없이 올린 공고 대부분이 바깥 기관(미술관·재단)의 공모라 '아트링크 작가 모집'이면 아트링크가 뽑는 것처럼 읽힌다.
    - **대표 주소(canonical)** — 주입하는 화면마다 `<link rel="canonical">` = og:url(`buildMetaTags`). 갤러리·작가는 핸들이 있으면 `/@핸들`(화면도 그 주소로 바꾼다).
      ⚠️ index.html 의 기본 블록에는 넣지 말 것 — 주입하지 않는 모든 화면(로그인·고객센터…)이 홈을 대표 주소로 가리키게 된다(`seoBotFilter.test.ts` 가 막는다).
    - **목록 화면 제목**(`seoMeta.ts PAGE_META` — `/`·`/exhibitions`·`/galleries`·`/shows`·`/artists`·`/community`, DB 를 안 본다 → `seoLimiter`(10분 800) 밖에 단다 — 가장 많이 열리는 홈이 상세의 주입 몫을 먹지 않게) · 대표 주소는 경로만(`?scope=`·`?tab=` 은 뗀다).
      화면(SPA)은 `document.title` 을 바꾸지 않으므로 처음 HTML 의 제목이 곧 검색 제목이다. index.html 기본 제목 = 홈 제목(테스트가 대조) · **한글 '아트링크'를 빼지 말 것**(예전엔 'ArtLink' 뿐).
    - **약관 둘(`/terms`·`/privacy`)도 `PAGE_META` 에 있다**(2026-12-14) — 서치 콘솔이 '리디렉션 페이지'·'대표 주소 없는 사본'으로 잡았다.
      ①`frontend/public/terms/`(약관 원문 txt 폴더) 때문에 정적 서버가 `/terms` 를 `/terms/` 로 301 했다 → `express.static({ redirect: false })`.
      ②약관에 canonical 이 없어 `/privacy` 와 `/privacy/` 가 둘 다 200 사본이었다 → 제목·canonical 주입(끝 `/` 는 떼고 대표 주소를 적는다).
      ⚠️ `public/` 에 **화면 주소와 같은 이름의 폴더**를 만들지 말 것 — `redirect:false` 를 되돌리면 그 주소가 다시 301 된다.
    - **사이트맵**: 정적 주소 = `PAGE_PATHS`(약관 둘 포함 — 넘기기만 하는 `/explore` 는 뺐다) · 커뮤니티 글은 **익명·숨긴 탭만 빼고 전부**(예전 '필진 탭만'은 실서버 탭이 모두 '누구나 쓰기'라 0개였다) ·
      주소는 대표 주소(핸들) · ⚠️ **갤러리·공모·전시·글에는 `lastmod` 를 싣지 않는다** — 상세를 열 때마다 조회수를 올리고 Prisma `@updatedAt` 이 그때마다 바뀐다
      (실서버 갤러리 13곳이 전부 '12월 수정'). 틀린 수정일을 계속 주면 구글이 이 사이트의 lastmod 를 통째로 무시한다. 포트폴리오만 싣는다.
    - 검색 노출은 우리 코드만으로 끝나지 않는다 — 구글 서치 콘솔(사이트맵 제출·색인 요청)·네이버 서치어드바이저 등록은 사용자 몫. 확인은 서치 콘솔 'URL 검사 → 실제 URL 테스트'의 스크린샷·페이지 리소스.
    - 회귀: backend `seo-bots.test.ts`(로봇 판정 · robots · noindex 표시 · 조회수·방문·둘러보기에서 로봇 빼기) · `seo.test.ts`(갤러리 없는 공모 · canonical · 목록 제목 · 사이트맵 글·핸들·수정일) ·
      frontend `seoBotFilter.test.ts`(식 대조 · 기본 제목).
