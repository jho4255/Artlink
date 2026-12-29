---
paths:
  - "backend/src/lib/seoMeta.ts"
  - "backend/src/lib/seoBody.ts"
  - "backend/src/lib/seoHtml.ts"
  - "backend/src/routes/seo.ts"
  - "backend/src/lib/bot.ts"
  - "backend/src/lib/viewCount.ts"
  - "backend/src/lib/contentDate.ts"
  - "backend/src/lib/indexNow.ts"
  - "backend/src/lib/searchNotify.ts"
  - "backend/src/lib/seoFeedCache.ts"
  - "backend/src/__tests__/seo.test.ts"
  - "backend/src/__tests__/content-date.test.ts"
  - "backend/src/__tests__/search-notify.test.ts"
  - "backend/src/__tests__/seo-bots.test.ts"
  - "backend/src/__tests__/seo-body.test.ts"
  - "frontend/index.html"
  - "frontend/src/__tests__/seoMarkers.test.ts"
  - "frontend/src/__tests__/seoBotFilter.test.ts"
---

# 검색 노출(robots · 사이트맵 · RSS · 네이버 알림 · 페이지 제목 · 첫 HTML 의 본문) · 로봇 거르기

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
    - **목록 화면 제목**(`seoMeta.ts PAGE_META` — `/`·`/exhibitions`·`/galleries`·`/shows`·`/artists`·`/community`, 제목·설명은 DB 를 안 본다 → `seoLimiter`(10분 800) 밖에 단다 — 가장 많이 열리는 홈이 상세의 주입 몫을 먹지 않게) · 대표 주소는 경로만(`?scope=`·`?tab=` 은 뗀다).
      화면(SPA)은 `document.title` 을 바꾸지 않으므로 처음 HTML 의 제목이 곧 검색 제목이다. index.html 기본 제목 = 홈 제목(테스트가 대조) · **한글 '아트링크'를 빼지 말 것**(예전엔 'ArtLink' 뿐).
    - **링크 모음 `/links` 도 `PAGE_META`·첫 HTML 본문(`LISTS`)에 있다**(2026-12-27, admin.md 규칙 102) — 관리자가 고친 목록. 주소는 저장할 때 https·사이트 안 경로만 받는다.
    - **약관 둘(`/terms`·`/privacy`)도 `PAGE_META` 에 있다**(2026-12-14) — 서치 콘솔이 '리디렉션 페이지'·'대표 주소 없는 사본'으로 잡았다.
      ①`frontend/public/terms/`(약관 원문 txt 폴더) 때문에 정적 서버가 `/terms` 를 `/terms/` 로 301 했다 → `express.static({ redirect: false })`.
      ②약관에 canonical 이 없어 `/privacy` 와 `/privacy/` 가 둘 다 200 사본이었다 → 제목·canonical 주입(끝 `/` 는 떼고 대표 주소를 적는다).
      ⚠️ `public/` 에 **화면 주소와 같은 이름의 폴더**를 만들지 말 것 — `redirect:false` 를 되돌리면 그 주소가 다시 301 된다.
    - **사이트맵**: 정적 주소 = `PAGE_PATHS`(약관 둘 포함 — 넘기기만 하는 `/explore` 는 뺐다) · 커뮤니티 글은 **익명·숨긴 탭만 빼고 전부**(예전 '필진 탭만'은 실서버 탭이 모두 '누구나 쓰기'라 0개였다) ·
      주소는 대표 주소(핸들) · ⚠️ **`lastmod` 에 `updatedAt` 을 쓰지 말 것** — 상세를 열 때마다 조회수를 올리고 Prisma `@updatedAt` 이 그때마다 바뀐다
      (실서버 갤러리 13곳이 전부 '12월 수정'). 틀린 수정일을 계속 주면 구글이 이 사이트의 lastmod 를 통째로 무시한다. 공모·글은 내용이 바뀐 날(규칙 101), 포트폴리오는 `updatedAt`, 갤러리·전시는 싣지 않는다.
    - 검색 노출은 우리 코드만으로 끝나지 않는다 — 구글 서치 콘솔(사이트맵 제출·색인 요청)·네이버 서치어드바이저 등록은 사용자 몫. 확인은 서치 콘솔 'URL 검사 → 실제 URL 테스트'의 스크린샷·페이지 리소스.
    - 회귀: backend `seo-bots.test.ts`(로봇 판정 · robots · noindex 표시 · 조회수·방문·둘러보기에서 로봇 빼기) · `seo.test.ts`(갤러리 없는 공모 · canonical · 목록 제목 · 사이트맵 글·핸들·수정일) ·
      frontend `seoBotFilter.test.ts`(식 대조 · 기본 제목).

99. **첫 HTML 에 본문도 넣는다** (2026-12-19, 사용자: "칼럼이 구글에 검색도 색인도 안 된다" + 다른 AI 의 진단 '본문 0자 — CSR 이라 색인이 안 된다' → "맞아? 맞다면 개선해야지")
    - **진단은 반만 맞았다**(실측) — 실서버 `/community/6` 의 첫 HTML 은 제목·설명뿐이고 `<div id="root"></div>` 는 0자였다(맞음). 하지만 구글은 화면을 그린다 —
      규칙 97 을 배포한 뒤 구글봇 방식으로 그리면 본문 4,165자가 나온다. '크롤링됨 - 색인 안 됨'은 12-11 전('찾을 수 없습니다'로 그려지던 때)의 크롤링일 수 있다 → 서치 콘솔의 '마지막 크롤링' 날짜로 가린다.
      그래도 넣는 이유: 구글은 첫 HTML 을 먼저 읽고 그리기는 뒤로 미룬다 · 네이버·다음·공유 로봇은 잘 그리지 않는다.
    - **어떻게** — SSR·hydrate 가 **아니다**. `seoMeta.ts` 가 제목을 만들 때 같은 조회로 본문 HTML 도 만들어(`lib/seoBody.ts`) `#root` 안에 `<main id="seo-body">` 로 넣는다(`injectBody`).
      앱이 뜨면 `createRoot` 가 그 안을 비우고 진짜 화면을 그린다. ⚠️ `frontend/index.html` 의 `<div id="root"></div>` 모양을 바꾸면 **에러 없이 조용히** 안 들어간다(`seoMarkers.test.ts` 가 대조).
    - ⚠️⚠️ **비회원이 그 화면에서 보는 것만 넣는다** — 이 HTML 은 '페이지 소스 보기'로 누구나 읽는다.
      회원만 읽는 칼럼(규칙 95)은 상세 응답과 **같은 함수** `postPreview.ts guestDoc` 이 자른 앞부분만 — `post.doc`·`post.body` 를 바로 쓰지 말 것(스위치를 못 읽으면 본문을 통째로 뺀다).
      익명 글의 이름 · 탈퇴한 사람 · 갤러리 전화·주소·이메일·대표자 · 작품 가격 · 0명 공고의 실제 한도 · 조회수는 넣지 않는다. 새 칸을 넣을 땐 비회원 화면에 보이는지부터 볼 것.
    - ⚠️ **로봇에게만 주지 말 것** — 모두에게 같은 HTML 이다. UA 로 가르면 구글이 속임수(클로킹)로 본다(테스트가 같은지 본다).
    - ⚠️ 사용자가 쓴 값은 `escapeAttr`(`lib/seoHtml.ts`) 또는 허용 목록(`sanitizeRichText`)을 거친 것만 — 여기는 속성값이 아니라 **태그 사이**라 빠뜨리면 곧바로 저장형 XSS 다.
    - **사람 화면은 그대로** — 높이 0 으로 접어 둔다. 4초가 지나도 앱이 안 뜨면(스크립트 실패·느린 망) 글만이라도 펼친다. 사진은 `display:none` + lazy 라 사람 화면에선 받지 않는다.
      ⚠️ 접는 속성은 `<style>` 이 아니라 **요소에 직접**(`FOLD`) — 사파리는 바깥 CSS 를 받기 전엔 `<style>` 도 적용하지 않아 그 사이 396px 로 펼쳐져 있었다(실측). 사파리는 스크립트를 '기다리는' 동안엔 화면을 안 그려 예전과 같은 흰 화면이다.
    - **홈·목록**(`listBody`) — 상세로 가는 링크 목록(모집 중 공모 · 갤러리 · 전시 · 작가 · 글). 60초마다 새로 만들되 지난 것을 바로 주고 **뒤에서** 만든다 — 가장 많이 열리는 화면이 DB 를 기다리지 않게.
      기다리는 건 아직 만든 적이 없을 때 만들기를 시작한 그 요청뿐(1.5초까지).
    - 본문을 들고 있게 되어 `seoMeta.ts` 의 기억은 개수(500) 말고 글자 수 합(800만)으로도 막는다. 지운·고친 글은 60초까지 옛 본문이 나갈 수 있다(제목도 원래 그랬다) — 회원만 읽기를 켤 때는 바로 버린다(규칙 101 `columnRulesChanged`).
    - **작가가 아니게 된 사람**(관리자가 역할을 바꿈)의 홈페이지는 화면이 404 다 — 검색용 제목·본문·사이트맵도 `role: 'ARTIST'` 로 거른다(그 전엔 사이트맵에 남았다).
    - 끄개 **`SEO_BODY=off`**(본문만 · 제목은 그대로) — `SEO_META=off` 는 둘 다 끈다.
    - 하지 않은 것: SSR·Next.js(화면 전체를 다시 짜는 일) · 프리렌더 서비스(로봇에게만 다른 길) · JSON-LD. (없는 공고·글의 404 는 2026-12-27 에 넣었다 — 규칙 101)
    - 회귀: backend `seo-body.test.ts`(20 — 글의 모든 블록 · 회원만 읽기 · 익명·탈퇴 · 꺾쇠·나쁜 링크 · 공모/갤러리/전시/작가에 있는 것과 없는 것 · 목록 60초·DB 실패·멈춤 · 로봇과 사람이 같은 HTML) ·
      frontend `seoMarkers.test.ts`(#root 모양) · 하니스 `scratchpad/seo/first-html.mjs <주소> <경로들> chromium|webkit`(앱이 뜨기 전 프레임마다 높이 0 · 사진 0 · 스크립트를 막으면 4초 뒤 보인다 — 배포용 빌드로).

101. **내용이 바뀐 날 · 네이버 자동 알림(IndexNow) · RSS · 없는 글은 404 · 홈 공고 링크 · 파비콘** (2026-12-27, 사용자가 다른 AI 의 '색인이 늦다' 진단을 확인시키고 항목마다 지시)
    - **내용이 바뀐 날** `Exhibition.contentUpdatedAt` · `Post.contentUpdatedAt`(마이그레이션 `20261227120000_content_updated_at` — 옛 글은 올린 날로, `updatedAt` 은 건드리지 않았다).
      방문자에게 보이는 값이 **실제로 달라졌을 때만** 바뀐다 — 판정은 `lib/contentDate.ts` 하나(`exhibitionStamp(저장 전, 저장할 값)` · `postStamp` · 다른 표의 것은 `contentChangedNow`). 사이트맵 lastmod(시각까지 — 날짜만 자르면 UTC 라 아침 9시 전 수정이 전날이 된다)와 네이버 알림의 기준.
      ⚠️⚠️ **공모·글을 고치는 새 길을 만들면 이 판정을 펼쳐 넣을 것** — 빠뜨리면 고쳐도 날짜가 안 바뀌고 알림도 안 간다(에러 없음). `content-date.test.ts` 가 소스를 훑어 막는다. 새 칸을 만들면 보이는 칸인지 보고 목록(`EXHIBITION_CONTENT_FIELDS`·`POST_CONTENT_FIELDS`)에 넣는다.
      바꾸는 것: 공고 제목·소개·지역·모집 인원·일정·첨부·사진·홍보 사진·운영 갤러리·모집 마감·**승인된 때**(처음 보인 때) / 글 제목·본문·사진·동영상·투표·대표 사진·익명.
      바꾸지 않는 것: 조회·찜·좋아요·댓글·투표 참여 · 고정·공지·시리즈·탭 옮기기 · 지원서 질문 · 전시 확정·종료·정산 · 상세를 열 때 옛 대표 사진을 사진 표로 옮기는 것 · 같은 값으로 다시 저장(옛 글을 새 편집기로 열어 그대로 올린 것 포함).
      포트폴리오는 조회로 `updatedAt` 이 바뀌지 않는다(실측 + 테스트) — 다만 PDF 디자인 저장은 바꾸고 작품 추가·수정은 바꾸지 않는다(그대로 두었다, 사용자에게 알림).
    - **네이버 자동 알림** `lib/indexNow.ts`(보내기) · `lib/searchNotify.ts`(무엇을 언제). **공개된** 공고, **[칼럼] 탭의 실명 글**만 — 공개·내용 수정·삭제(갤러리 삭제·탈퇴·승인 취소로 내려간 것 포함)·칼럼 탭으로 옮겨 온 글. 심사 중·반려·익명·다른 탭·숨긴 탭·쓰던 글은 보내지 않는다.
      ⚠️⚠️ **실서버에서만** — `NODE_ENV=production` 만 보면 이 PC 에서 배포용 빌드를 띄워 볼 때도 나간다. Render 가 넣는 `RENDER=true` 를 함께 보고, 미리보기 배포(`IS_PULL_REQUEST`)는 뺀다. 끄개 **`INDEXNOW=off`**.
      10초 모아 한 번에 · 5초에 끊음 · 저장은 기다리지 않는다 · 실패는 로그(`IndexNow`)만, 다시 보내지 않는다(사이트맵·RSS 가 있다). 서버가 내려갈 때 남은 것을 보낸다. 키는 비밀이 아니다(`/<키>.txt` 로 열려 있어야 한다 — 바꾸려면 상수 하나).
      네이버 창구에 보내면 IndexNow 에 참여한 다른 검색엔진에도 전해진다. **구글은 받지 않는다.**
      ⚠️ 알리기 **전에** 그 화면의 첫 HTML·사이트맵·RSS 기억을 버린다(`forgetSeo`·`clearFeeds`) — 안 버리면 바로 온 로봇이 방금 승인한 공고를 404 로, 방금 지운 글을 200 으로 읽는다. 공고·글을 공개·삭제하는 새 길은 `searchNotify` 의 함수를 부를 것.
      글 여럿의 공개 범위가 한꺼번에 바뀌는 길([칼럼 회원만 읽기] 스위치 · 탭 고치기·지우기)은 `columnRulesChanged` — 빠지면 회원만 읽게 바꾼 뒤에도 RSS 가 전문을 10분까지 내보낸다(배포 직후 보안 검토가 찾았다).
    - **없는 공고·글은 404**(`seoMeta.ts GONE_KINDS`) — 화면은 그대로 떠서 '찾을 수 없습니다'(주인이면 자기 심사 중 공고)를 그린다. 심사 중과 없는 것을 가리지 않는다(규칙 23). DB 실패·한도 초과·`SEO_META=off` 는 예전처럼 200(잠깐의 장애로 검색에서 빠지지 않게).
      ⚠️⚠️ **우리 앱에만 200**(`isOurApp` — UA `ArtLinkApp/` 또는 `X-Requested-With: cc.artlink.app`. 서비스워커를 거치면 UA 의 앱 이름이 빠지고 뒤의 것만 남는다, 에뮬레이터 실측) — UA `; wv)` 로 넓히지 말 것(카카오톡·네이버 앱 안에서 연 화면까지 200 이 된다). 안드로이드 껍데기는 우리 서버의 4xx 를 '연결하지 못했어요' 화면으로 바꾼다(규칙 79) — 갤러리가 알림으로 자기 심사 중 공고를 열어도 막힌다. 갤러리·전시·작가의 없는 주소는 아직 200 이다.
    - **`/rss.xml`** — 최신 공고(마감분 포함)·칼럼 50개, 본문까지(네이버 안내: 전체 본문). ⚠️⚠️ 칼럼 본문은 반드시 `guestDoc` — 회원만 읽는 글이 새지 않게(규칙 95·99). 만들지 못하면 빈 RSS 가 아니라 503.
    - **홈 공고 링크** — PC 홈 '마감임박 공모' 카드는 `<Link>`(모양·동작 그대로). 누르면 옮기는 `<article onClick>` 이면 로봇이 주소를 못 찾는다. 카드 안에 단추를 넣게 되면 링크 옆에 둘 것. 첫 HTML 의 홈 본문에는 모집 중 공고를 **전부** 싣는다(`openCalls`). 휴대폰 홈에는 공고 카드가 없다(규칙 96) — 첫 HTML 의 링크만 있다.
    - **파비콘** `/favicon.ico`(16·32·48) · `/favicon.png`(192) — 앱 아이콘 `mobile/assets/icon-only.png` 을 줄인 것. ⚠️ 파일 이름을 바꾸지 말 것(검색엔진이 주소로 기억한다).
      PWA manifest 의 `/icons/icon-192x192.png`·`512` 는 파일이 없다(예전부터 — 홈 화면에 추가할 때 아이콘이 안 나온다, 손대지 않았다).
    - 회귀: backend `content-date.test.ts`(15) · `search-notify.test.ts`(17) · `seo.test.ts` 기대값 · frontend `searchLinks.test.ts`(3).
