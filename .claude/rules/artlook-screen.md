---
paths:
  - "frontend/public/artlook/**"
  - "frontend/src/lib/artlook.ts"
  - "frontend/src/lib/wallView.ts"
  - "frontend/src/hooks/useWallView.ts"
  - "frontend/src/hooks/useArtLookBare.ts"
  - "frontend/src/hooks/useFillHeight.ts"
  - "frontend/src/components/shared/ArtworkViewer.tsx"
  - "frontend/src/components/**/ArtLook*"
  - "frontend/src/components/homepage/WorkSheet.tsx"
  - "backend/src/lib/staticCache.ts"
  - "scratchpad/artlook-ux/**"
  - "scratchpad/artlook-review/**"
  - "scratchpad/wall-view/**"
  - "frontend/src/__tests__/artlook*"
  - "frontend/src/__tests__/wallView*"
---

# ArtLook 화면 · 작품 창 [벽에 걸어 보기]

> CLAUDE.md 에서 문장 그대로 옮긴 규칙이다(2026-12-06, 번호는 그대로). ArtLook 탭 화면(ui.js·view.js)·작품 창 벽 보기·휴대폰 편집 전용 화면을 만질 때 먼저 읽을 것.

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
