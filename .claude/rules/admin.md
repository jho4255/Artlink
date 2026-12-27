---
paths:
  - "frontend/src/components/admin/**"
  - "backend/src/routes/admin.ts"
  - "backend/src/routes/approval.ts"
  - "backend/src/routes/visit.ts"
  - "backend/src/routes/guestActivity.ts"
  - "backend/src/routes/inquiry.ts"
  - "backend/src/lib/adminConsole.ts"
  - "backend/src/lib/adminStats.ts"
  - "backend/src/lib/visitStats.ts"
  - "backend/src/lib/guestActivity.ts"
  - "backend/src/lib/exportStats.ts"
  - "frontend/src/lib/guestActivity.ts"
  - "frontend/src/lib/visitBeacon.ts"
  - "frontend/src/lib/myPageMenu.ts"
  - "frontend/src/lib/adminFormat.ts"
  - "frontend/src/lib/adminOversight.ts"
  - "frontend/src/lib/guestStatsView.ts"
  - "frontend/src/lib/visitStatsView.ts"
  - "frontend/src/hooks/useAdminTodo.ts"
  - "frontend/src/pages/SupportPage.tsx"
  - "scratchpad/guest-activity/**"
  - "scratchpad/admin-review-2026-11/**"
  - "backend/src/lib/linkPage.ts"
  - "backend/src/routes/linkPage.ts"
  - "frontend/src/lib/linkPage.ts"
  - "frontend/src/pages/LinksPage.tsx"
---

# 관리자 화면 · 통계 · 1:1 문의 알림

> CLAUDE.md 에서 문장 그대로 옮긴 규칙이다(2026-12-06, 번호는 그대로). 관리자 화면·통계(방문/비회원 둘러보기)·고객센터를 만질 때 먼저 읽을 것.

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
    - JS 를 안 돌리는 크롤러는 요청을 안 보내 자연히 빠진다. **JS 를 돌리는 검색 로봇(구글)은 서버가 UA 로 뺀다**(2026-12-10, 규칙 97 — robots.txt 가 `/api` 를 열어 둬서 이 요청까지 온다). localStorage 가 막힌 기기는 새로 열 때마다 새 기기로 셀 수 있다(메모리로 한 세션은 버틴다).
    - 개인정보처리방침 1항에 '방문자 집계용 기기 식별값(무작위, 개인과 연결하지 않음)'을 적었다.
    - 비회원이 **무엇을 보고 얼마나 머물렀는지**는 같은 탭의 '비회원 둘러보기'(규칙 64) — 기기 번호와 다른 값으로 묶는다.
    - **[사용자 관리]에서도 쓴다**(2026-10-25) — 마지막 탭 **[오늘 방문]**(`GET /admin/users?visited=today`, 오늘 기록이 있는 회원 · Admin 제외 · 최근 접속 순,
      탭 옆 숫자는 [통계] 와 같은 `stats/visitors?days=1` 의 회원 수)와 회원마다 **'최근 7일 중 N일 방문'**(`visitDays7`) · 오늘 탭에선 '오늘 처음 HH:MM'.
      규칙은 `lib/visitStats.ts` 의 `memberVisitSummary`·`visitedTodayWhere`. ⚠️ 단위는 **날**이다(기기 × 하루 한 줄이라 하루에 몇 번 왔는지는 모른다) —
      '방문 횟수'로 부르지 말 것(`adminUserVisits.test.ts` 가 막는다). 횟수가 필요하면 기록 방식부터 바꿔야 한다.
    - 회귀: backend `visit-stats.test.ts`(11 — 하루 한 줄·동시 요청·비회원→회원·사람 단위·Admin 제외·KST 경계·0 채우기·권한·오늘 방문 회원·7일 방문한 날) · frontend `adminUserVisits.test.ts`(3) ·
      frontend `visitStats.test.ts`(7) · e2e `59-admin-stats.spec.ts`(4 — **실제 브라우저가 들어오면 세어지는지**를 전후 차이로 잰다, 여러 화면을 다녀도 요청 한 번).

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
      그래서 **운영자가 자기 브라우저로 확인하면 아무것도 안 쌓인다 — 시크릿 창으로 볼 것.** E2E 의 `openAs`(세션 주입)도 이 표시를 남긴다. 검색 로봇 UA 도 뺀다(HeadlessChrome 은 안 뺀다 — 서버도 같은 식으로 한 번 더 뺀다, 규칙 97).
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

78. **1:1 문의 알림** (2026-10-31 사용자 요청) — 새 문의는 **관리자 전원**에게(`INQUIRY_NEW`, 탈퇴한 관리자 제외), 답변은 **작성자**에게(`INQUIRY_REPLY`, 작가·갤러리·일반 모두). 벨(사이트 안 알림)만이고 메일은 보내지 않는다.
    - 링크는 둘 다 `lib/notifyLinks.ts inquiryLink` → `/support?inquiry=<id>` — `InquirySection` 이 그 문의를 펼치고 그 자리로 내려간다. 그냥 `/support` 면 FAQ 부터 뜨고 문의를 다시 찾아 눌러야 했다. 값 이름은 서버·화면이 같아야 한다(`notify-links.test.ts` 가 소스로 대조).
    - ⚠️⚠️ **목록 캐시(5분)로 열지 말 것** — `fetchQuery({ staleTime: 0 })` 로 새로 받아서 연다. 답변 알림을 눌렀는데 '대기중'이 뜨고, 관리자에겐 새 문의가 목록에 없다(e2e `78` B 가 이 결함을 잡는 것을 일부러 망가뜨려 확인했다).
    - ⚠️ 연 뒤 **주소에서 값을 뗀다** — 남겨 두면 접고 같은 알림을 다시 눌러도 주소가 그대로라 안 열린다. 남의 문의 번호면 열지 않고 값만 뗀다. '답변완료'를 보던 관리자는 전체로 돌아간다. FAQ 가 늦게 뜨면 아래로 밀리므로 FAQ 도 기다린 뒤 내려간다.
    - 답변을 고치면 '수정되었습니다' 로 알리고, 같은 글자로 다시 저장하면 알리지 않는다.
    - 회귀: backend `inquiry.test.ts` · `notify-links.test.ts` · e2e `78-inquiry-notifications.spec.ts`(4 — 벨을 눌러 어디에 도착하는가).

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

102. **링크 모음 페이지 `/links` — 링크트리 대신 우리 페이지, 관리자가 [링크 페이지] 탭에서 고친다** (2026-12-27, 사용자: "링크트리 말고 우리 서버에서" → 목업 확인 → B안(관리자 편집))
    - **화면** `pages/LinksPage.tsx` — **Layout 밖**(App.tsx, 커뮤니티 글쓰기와 같은 자리): 상단 메뉴·하단 탭바·소개/홈페이지 팝업 없이 로고 + '갤러리와 작가를 잇다' + 버튼 목록.
      로고는 앱 아이콘 `/favicon.png`(글자가 가장자리까지 차 있어 원에 `object-contain p-3` — 꽉 채우면 'Link' 아래가 잘린다).
      사이트 안 주소(`/…` 또는 `https://artlink.cc/…`)는 `<Link>` 로 앱 안에서, 바깥은 새 창. 아이콘은 주소로 고른다(`lib/linkPage.ts linkIcon` — 인스타·스레드·X·네이버 블로그·유튜브·카카오·홈·공모·그 밖).
      검정(강조) 버튼은 줄마다 `highlight`. `/:handleSeg` 보다 정적 경로가 우선이라 작가 주소로 잡히지 않는다.
    - **저장** `AppSetting` 한 행(key `linkPage`, JSON 배열 `{label,url,highlight,visible}`) — **표를 새로 만들지 않았다**(마이그레이션 없음). 행이 없거나 깨졌으면 기본 목록(`lib/linkPage.ts DEFAULT_LINKS` — 홈페이지 · 진행 중인 작가 공모 · Instagram · Threads · X · 네이버 블로그).
      ⚠️ 빈 배열은 '전부 지움'으로 저장된다(기본 목록으로 돌아가지 않는다).
    - **API** `GET /api/link-page`(누구나 — 보이기 둔 것만, `visible` 칸 없이) · `GET/PUT /api/admin/link-page`(ADMIN — 숨긴 줄까지, 통째로 저장, 순서 = 배열 순서, 틀리면 400 + 'N번째 링크').
    - ⚠️⚠️ **주소는 https 또는 사이트 안 경로(`/…`)만** — `backend/src/lib/linkPage.ts isAllowedLinkUrl` 하나. `javascript:`·`data:`·`http:`·`//다른곳`·`/\`·계정 정보가 붙은 주소는 받지 않는다.
      이 주소가 공개 페이지의 `<a href>` 와 **첫 HTML**(규칙 99, `seoBody LISTS['/links']`)에 그대로 들어가기 때문이다. 화면 `frontend/src/lib/linkPage.ts` 는 **같은 함수의 거울**(저장 전 그 칸에서 알려 주는 용도) — `linkPage.test.ts` 가 두 함수 본문·상한을 소스로 대조한다.
    - **검색** — `seoMeta PAGE_META['/links']`(제목·canonical) + 첫 HTML 본문(보이는 링크만). 그래서 **사이트맵 정적 주소에도 실린다**(`PAGE_PATHS`). 저장하면 그 본문의 60초 기억을 버린다(`seoBody forgetListBody('/links')`).
      비회원 둘러보기 화면 이름 '링크 모음'(`guestActivity.ts guestPageKind`, 규칙 64) — 인스타에서 몇 명이 들어와 어디를 눌렀는지 [통계]에서 본다.
    - **편집 화면** `components/admin/LinkPageSection.tsx`(메뉴 [화면 관리 › 링크 페이지], `myPageMenu.ts` `link-page`): 줄마다 버튼 글자 · 연결 주소 · 강조 · 보이기 · 삭제 · ▲▼.
      고치는 동안은 화면 안에서만 바뀌고 아래 [저장] 한 번에 보낸다 · 저장 안 하고 떠나면 `useUnsavedChanges` 가 묻는다 · 빈/틀린 칸은 [저장]을 한 번 누른 뒤부터 빨갛게(쓰는 중엔 혼내지 않는다).
      저장 바는 다른 편집 화면처럼 모바일 하단 탭바 위(`bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))]`).
    - 로컬 확인은 **테스트 관리자**로(규칙 89 — 복제본의 관리자 셋은 실제 계정): `admin-test@test.artlink.local` 행을 만들고 개발자 로그인.
    - 회귀: backend `link-page.test.ts`(기본 목록 · 권한 · 저장·숨김 · 빈 목록 · 나쁜 주소 10종 · 상한 · 깨진 값 · 첫 HTML 이스케이프·숨김 · 저장 즉시 반영) · `seo.test.ts`(PAGE_PATHS) ·
      frontend `linkPage.test.ts`(서버와 같은 함수 · 아이콘 · 안쪽 주소 · Layout 밖 · 메뉴와 분기 짝).
