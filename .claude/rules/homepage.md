---
paths:
  - "frontend/src/components/homepage/**"
  - "frontend/src/components/homepage-edit/**"
  - "frontend/src/components/gallery/**"
  - "frontend/src/components/shared/HomepageView.tsx"
  - "frontend/src/components/shared/HomepageNudge.tsx"
  - "frontend/src/components/shared/SortableTiles.tsx"
  - "frontend/src/components/shared/sortableHooks.ts"
  - "frontend/src/pages/PortfolioPage.tsx"
  - "frontend/src/pages/GalleryDetailPage.tsx"
  - "frontend/src/lib/homepage*"
  - "frontend/src/lib/handle.ts"
  - "frontend/src/lib/completeness.ts"
  - "frontend/src/lib/galleryTabs.ts"
  - "frontend/src/lib/siteMode.ts"
  - "frontend/src/lib/columnGrid.ts"
  - "frontend/src/lib/artwork.ts"
  - "frontend/src/lib/richText.ts"
  - "frontend/src/lib/galleryArchive.ts"
  - "backend/src/routes/portfolio.ts"
  - "backend/src/routes/handle.ts"
  - "backend/src/routes/gallery.ts"
  - "backend/src/routes/homepageInquiry.ts"
  - "backend/src/routes/guestbook.ts"
  - "backend/src/lib/handle.ts"
  - "backend/src/lib/nowShowing.ts"
  - "backend/src/lib/homepage*"
  - "backend/src/lib/artworkPrice.ts"
  - "backend/src/lib/richText.ts"
  - "scratchpad/homepage-edit/**"
  - "scratchpad/homepage-product/**"
---

# 작가·갤러리 홈페이지 · 편집 화면

> CLAUDE.md 에서 문장 그대로 옮긴 규칙이다(2026-12-06, 번호는 그대로). 작가/갤러리 홈페이지·편집 화면·@핸들·작품 가격/순서를 만질 때 먼저 읽을 것.

31. **홈페이지 편집은 저장하면 공개 페이지로 돌아간다** — 그 화면은 공개 페이지의 [수정]으로만 들어오는
    편집 전용이라, 저장 후 남으면 '나만 보는 옛 관리 화면'에 갇힌 것처럼 보인다.
    돌아갈 때 `['portfolio', userId]` 캐시도 함께 invalidate 할 것 — 안 하면 방금 저장한 게 아니라 옛 화면이 뜬다.
    **[취소] 도 공개 페이지로 간다**(2026-10-02, 고친 게 있으면 확인창) — 예전엔 취소하면 옛 '읽기 화면'이 나왔다. 그 화면은 없앴다(규칙 60).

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
