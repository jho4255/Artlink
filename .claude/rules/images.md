---
paths:
  - "backend/src/lib/thumb.ts"
  - "backend/src/lib/imageNormalize.ts"
  - "backend/src/lib/imageDims.ts"
  - "backend/src/lib/storage.ts"
  - "backend/src/lib/r2Urls.ts"
  - "backend/src/lib/portfolioLimits.ts"
  - "backend/src/routes/upload.ts"
  - "backend/scripts/**"
  - "frontend/src/components/shared/Thumb.tsx"
---

# 업로드 이미지 · 썸네일

> CLAUDE.md 에서 문장 그대로 옮긴 규칙이다(2026-12-06, 번호는 그대로). 업로드·썸네일·이미지 변환·백필 스크립트를 만질 때 먼저 읽을 것.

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
