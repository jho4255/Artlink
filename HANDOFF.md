# ArtLink HANDOFF

> 최종 업데이트: **2026-06-24** | 브랜치: `main`(개발), `deploy/render`(배포) | 최신 커밋: `8b2f627`

이 문서를 읽으면 프로젝트의 모든 맥락을 파악하고 바로 이어서 개발할 수 있습니다.
아래 **0장(계정 인계)** 이 가장 최신 상태이며, 1장부터는 기반 레퍼런스입니다.

---

## 0. ⭐ 계정 인계 — 새 세션은 여기부터 (2026-06-24)

> Claude 구독 계정 전환 대비 인계 문서. 새 계정/머신에서 이 저장소를 받으면 아래만 읽고 바로 이어서 작업 가능.

### 0-1. 한 줄 요약
ArtLink는 **거의 완성된 운영 중 서비스**(https://artlink.cc). 코드는 GitHub `jho4255/Artlink`에 있고, 진실의 원천은 **이 저장소 + `CLAUDE.md`(세션 자동 로드)**. 대화 기록이 없어도 이 문서 + `git log` + `CLAUDE.md`로 전부 복원됨.

### 0-2. 새 세션 첫 단계 (순서대로)
1. `CLAUDE.md` 읽기 (자동 로드됨) — 명령어·아키텍처·**Critical Constraints**·유저 시나리오.
2. 이 HANDOFF 0장(여기) 읽기 — 현재 상태·최근 변경·다음 작업.
3. `git log --oneline -30` — 최근 작업 흐름.
4. 로컬 띄우기: PostgreSQL 확인(`pg_isready`) → 백엔드/프론트 실행(아래 0-4).
5. 작업 후 **반드시** `cd backend && npm test` + `cd frontend && npm test`.

### 0-3. 운영/계정 정보 (비밀값은 저장 안 함)
- **서비스 URL**: https://artlink.cc/ (커스텀 도메인)
- **배포**: Render.com, 계정 `artlink.aws@gmail.com`(Google 로그인). 브랜치 `deploy/render` push 시 자동 배포.
  - 빌드 체인: frontend build → backend build → `prisma migrate deploy` → seed → `npm start` (Express가 `frontend/dist`도 서빙하는 모놀리스).
  - **환경변수(R2_*, JWT_SECRET, SMTP 등)는 Render 대시보드에 설정됨** — 코드/저장소에 없음. Claude 계정과 무관하므로 전환해도 영향 없음.
- **이미지 저장소**: Cloudflare R2 (env 있으면 R2, 없으면 로컬 디스크 fallback). 변수: `R2_ACCOUNT_ID/R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY/R2_BUCKET_NAME/R2_PUBLIC_URL`.
  - ⚠️ `R2_PUBLIC_URL`은 **쉼표로 여러 개** 가능. **첫 번째 = 신규 업로드에 쓰는 정식 주소**, **전체 = 프록시 허용·파일 삭제로 인정할 주소**(`lib/r2Urls.ts`). 2026-08-04 개발용 `pub-*.r2.dev` → 커스텀 도메인 `img.artlink.cc` 전환 때문. **DB에 옛 주소가 남아 있는 한 옛 주소를 목록에서 빼면 안 된다**(빼면 고아 파일 + 프록시 폴백 사망). 상세는 architecture.md "R2 이미지 도메인 전환".
- **로컬 DB(dev 전용, 비밀 아님)**: PostgreSQL16, user=`artlink` pw=`artlink_dev_password` db=`artlink` :5432. WSL2는 재부팅 후 `sudo service postgresql start`.
- **GitHub**: `https://github.com/jho4255/Artlink.git` (origin). main + deploy/render.

### 0-4. 빠른 시작 명령
```bash
# 한 번에 (PostgreSQL→마이그레이션→시드→백+프론트)
bash run_web.sh
# 또는 개별
sudo service postgresql start                                  # WSL2 재부팅 후
cd backend  && DISABLE_RATE_LIMIT=true ENABLE_DEV_LOGIN=true npm run dev   # :4000
cd frontend && npm run dev                                     # :5173 (Vite proxy /api,/uploads → 4000)
# 테스트 (코드 수정 후 필수)
cd backend && npm test     # 433 통과 (순차, artlink_test DB)
cd frontend && npm test    # 46 통과
```
- 로컬 인증 우회: `ENABLE_DEV_LOGIN=true`일 때 `POST /api/auth/dev-login {email}` 로 시드 계정 토큰 발급(시드 이메일: `artist1@artlink.com`, `gallery@artlink.com`, `admin@artlink.com`).

### 0-5. 현재 상태 (2026-06-24)
- **테스트**: 백엔드 **433** / 프론트 **46** 통과. (백엔드 순차 실행, `artlink_test` DB)
- **DB 모델 22개**, 마이그레이션은 `backend/prisma/migrations/`에 누적(최신: `convert_reviewed_to_submitted`).
- 배포 정상(번들 해시 교체로 확인). 마지막 배포 커밋 `8b2f627`.
- ⚠️ 알려진 flaky 테스트 1건: `exhibition-extended.test.ts > 상세 조회 시 gallery 정보 포함` — 동시성 테스트 데이터 누수로 가끔 실패. 단독 재실행하면 통과(회귀 아님).

### 0-6. 최근 변경 이력 (이번 인계 직전 세션들, 최신순)
- (2026-12-29, **실서버 배포**) **커뮤니티 글 사진 크기 직접 정하기**(규칙 80) — 칼럼 필진 요청. PC 는 사진 양옆 손잡이(손과 1:1 · 1% 씩), 휴대폰은 크기 막대(5% 씩)(160~1040px). DB 변경 없음 · 이미 올린 글은 그대로 · [고치기]로 바꿀 수 있다.
  같이 고침: 편집기의 [넓게]가 올린 글보다 좁던 것(944 → 1040) · 긴 사진에서 도구 막대가 화면 밖에 있던 것 · 사파리에서 모음 칸 높이가 폭을 안 따라가던 것.
  **함께 나갈 것**: [칼럼 회원만 읽기]를 켜면 RSS·첫 HTML 의 기억을 바로 버린다(`lib/searchNotify.ts columnRulesChanged`, 규칙 101) — 그전엔 켠 뒤 최대 10분 동안 `/rss.xml` 에 전문이 남았다.
- (2026-12-27, **실서버 배포** — DB 칸 둘을 먼저 넣고 코드) **검색 색인 빠르게**(규칙 101, `.claude/rules/seo.md`) — 내용이 바뀐 날(`contentUpdatedAt`, 공모·글) → 사이트맵 lastmod · 네이버 자동 알림(IndexNow, 실서버에서만) · `/rss.xml` ·
  없는 공고·글 404(우리 앱에만 200) · PC 홈 공고 카드를 진짜 링크로 · 첫 HTML 의 홈 본문에 모집 중 공고 전부 · 파비콘을 로고로. **DB 변경 있음**: `20261227120000_content_updated_at`(칸 둘 추가 + 올린 날로 채움). 끄개 `INDEXNOW=off`.
  네이버 소유확인 파일(`frontend/public/naver3edca….html`)은 같은 날 **먼저 배포했다**(84d5ef5). 배포 뒤 사용자 몫: 네이버 서치어드바이저에 `/sitemap.xml`·`/rss.xml` 제출.
- (2026-12-19, **실서버 배포**) **첫 HTML 에 본문 넣기**(규칙 99, `.claude/rules/seo.md`) — 사용자: 칼럼이 구글에 색인되지 않는다 + 다른 AI 진단('본문 0자') → "맞다면 개선해야지". 빈 `#root` 에 비회원이 보는 글을 평범한 HTML 로 넣어 보낸다
  (글·공모·갤러리·전시·작가·홈·목록). **백엔드만** · DB·환경 변수 변경 없음 · 끄개 `SEO_BODY=off`. 배포 뒤 사용자 몫: 서치 콘솔 URL 검사 → 실제 URL 테스트 → 색인 생성 요청.
- (2026-12-11, **실서버 배포**) **글의 '읽는 시간'(N분) 지우기**(규칙 98) — 사용자: 홈 칼럼 칸 'xxx 작가, xx분'의 '분'이 뭐냐 → "빨리 지워서 배포해". 글 화면 위·목록·홈 칼럼 칸·다른 글·시리즈 다섯 곳. **프론트만**(서버 응답의 `readingMinutes` 는 남음).
- (2026-12-11, **실서버 배포**) **구글 검색 노출 — robots.txt 의 `/api` 막기 풀기**(CLAUDE.md 규칙 97, `.claude/rules/seo.md`) — 사용자: "구글에 공모명·칼럼 제목으로 검색하면 잘 안 나온다" → "구현 필요한 건 하고 내가 해 줄 일 정리(방법까지)".
  원인: robots.txt 가 `/api` 를 막아 구글이 상세를 '찾을 수 없습니다'로 그려 soft 404 로 뺐다(2026-08~). `/api` 는 열고 API 응답엔 `X-Robots-Tag: noindex` · 로봇 UA(`lib/bot.ts`)는 조회수·일간 방문자·비회원 둘러보기에서 뺀다 ·
  갤러리 없는 공모(실서버 48개 중 31개)도 검색용 제목('공모명 | 작가 모집 - ArtLink')·사이트맵에 · 사이트맵에 커뮤니티 글(익명·숨긴 탭 제외)·@핸들 주소·lastmod 는 포트폴리오만 · canonical · 홈·목록 제목('ArtLink 아트링크 | …'). 스키마·환경 변수 변경 없음.
  **사용자 몫(남음)**: 구글 서치 콘솔(도메인 속성 DNS TXT · 사이트맵 제출 · URL 검사 → 색인 요청 · soft 404 [수정 결과 확인]) · 네이버 서치어드바이저(HTML 태그 값을 받으면 `index.html` 마커 밖에 넣어 배포) · (선택) 빙·다음.
  하니스 `scratchpad/seo/googlebot-view.mjs`(그 사이트의 robots.txt 를 지키며 구글처럼 열어 '찾을 수 없습니다' 여부·제목·canonical 을 본다 — UA 에 Bot 이라 조회수 안 셈).
- (2026-11-30, **실서버 배포**) **포트폴리오 제작 리뷰 후속 — 결함 8 · 결과물 9 · 제작 화면 5**(CLAUDE.md 규칙 93) — 사용자: "제작/결과물 디자인·UX·UI 상세 리뷰 → 목업"(https://claude.ai/artifact/YEVUkUyGmGc1JDXskY37TE) → "1,2,3 모두 반영해서 구현하자".
  미리보기 = PDF(정렬·작품 크기) · '크게+작게' 깨짐 · 쓴 설명 149점 모두 실림(처음부터 켬) · 디자인마다 속지가 다름(`lib/portfolioRecipes.ts`) · 글자 폭을 재서 문장 끝에서 넘김(`lib/portfolioMetrics.ts`) · 캡션은 작품에 붙음 · 연락처는 약력 쪽 아래(눌리는 링크) ·
  약력 연도 세로줄 · 표지 다섯 새로 · 쪽 줄/[한눈에] · 쪽 위 [작품 정보]·[글 고치기] · 처음 디자인 = 추천 첫째(이미 고른 작가는 한 값도 안 바뀐다). **프론트만** — 서버·스키마·환경 변수 변경 없음.
  하니스 `scratchpad/portfolio-review-2026-11/README.md`(작가 75명 책 전수 점검 · 실제 작가 렌더는 git 제외).
- (2026-11-24, **실서버 배포 cbd02a8**) **갤러리 결과물 개편**(CLAUDE.md 규칙 92 · 53) — 사용자: "결과물 퀄리티 점검 → 목업"(https://claude.ai/artifact/Btx9WUtbhETceu3D4CZ9gp) → "캡션은 그대로 유지하고 나머지는 너 말대로".
  작품 리스트(PDF·엑셀, 신설) · 출품 자료(작가마다 한 파일) · 정산서(전체·현금·카드·작가) · 지원서를 **글자가 살아 있는 PDF**(pdfmake + Pretendard OTF, 한자·이모지는 `GET /api/fonts/fallback`)로 ·
  전시 전체 작품 번호(작품 리스트·출품 자료·원본 ZIP 파일 이름) · 표기 정리는 문서에서만 · 도록은 전용 조판(펼침면 · 105쪽 → 64쪽 · 빈 쪽 0). 캡션 .hwp 는 그대로.
  서버: 새 라우트 `routes/fonts.ts`(로그인 · 구글 글꼴을 서버가 대신 받음 — Render 에서 바깥(fonts.googleapis.com·fonts.gstatic.com)으로 나가는 요청이 새로 생긴다) · 정산 응답 `respondedAt` · 지원자 `handle`. 스키마·환경 변수 변경 없음.
  하니스 `scratchpad/output-audit-2026-11/README.md`(데모 DB 에 공모 하나를 만들어 화면 버튼으로 받아 펼쳐 본다).
- (2026-11-23, **실서버 배포 c4ab0cc**) **비회원 작가**(CLAUDE.md 규칙 91) — 공모 운영자가 가입하지 않은 작가를 [출품 자료] 탭에서 이름만 넣고 출품 자료·판매·정산을 직접 채운다.
  목업 https://claude.ai/artifact/6ijvmJkTP8wYgYxCjoYoz5 → 사용자 결정(정원에 안 셈 · 작가 탭에 안 나옴 · 사용자 관리에 안 넣음 · 가입해도 안 이어 줌) → 구현.
  로그인할 수 없는 계정(`role GUEST`) + `ExhibitionGuestArtist`(마이그레이션 `20261123120000_guest_artist`) — 지원이 아니라 지원자·정원·단톡방에 저절로 안 든다. 정산 확인은 회원만 · 비회원만이면 요청 없이 완료.
- (2026-11-21, **실서버 배포 ff13f0a**) **커뮤니티 '탭 없음'을 없앴다 — 기본 탭은 자유게시판**(CLAUDE.md 규칙 80 · 커뮤니티 절). 사용자: "탭 없음은 할 수 없게 하고 그런 건 자유게시판으로".
  `PostCategory.isDefault`(마이그레이션 `20261121200000_community_default_tab` — 실서버 '자유게시판'(id 2)이 기본이 되고, 탭 없는 글·쓰던 글이 그리로) · 글쓰기 탭 칸·[탭 옮기기]의 '탭 없음' 삭제 ·
  안 고른 글은 기본 탭 · 탭을 지우면 글은 자유게시판으로 · 자유게시판은 지우기·숨기기 불가(이름은 바꾼다). 실서버 글 3개는 이미 탭이 있어 옮겨지는 글은 없을 것(배포 전 공개 API 로 확인).
- (2026-11-21, **실서버 배포 7cd0245**) **[선정 마치기]를 모든 공고의 할 일 줄로 · 정원을 다 뽑으면 선정이 끝난다**(CLAUDE.md 규칙 90 갱신) — f33a509 배포 뒤 사용자:
  "그전에 끝내거나 더 적게 뽑고 끝내거나 아무도 안 뽑을 때 선정 마치기가 필요 · 점 세 개 안이면 있는지도 모른다" → 목업(같은 캔버스 ④⑤) → "정원 다 뽑으면 자동으로 선정 마치기" → 구현.
  [선정 마치기]는 선정 마감일이 있어도 열리고(서버 `FINISH_HAS_DEADLINE` 없앰) 할 일 줄·휴대폰 아래 고정 줄·목록 줄의 버튼이다([⋯]엔 없다). 아무도 안 뽑았으면 빨간 [아무도 뽑지 않고 마치기].
  선정 기간에 정원이 다 차면 남은 검토 대기는 그 자리에서 미선정(`closeOutIfFull` — 수락·코드 참여·인원 변경·모집 마감, 저절로 시작된 선정은 읽을 때). 마지막 자리 수락 확인창이 미리 말하고,
  [선택 수락]은 남은 자리보다 많이 고르면 막는다. 인원을 늘려도 미선정은 그대로. ⚠️ 배포하면 실서버에서 **이미 접수가 끝났고 정원이 찬 옛 공고**의 검토 대기도 첫 읽기 때 미선정이 된다.
- (2026-11-21, **실서버 배포 f33a509**) **모집 마감은 되돌릴 수 없다 · 수락만(거절 없음) · 선정 마감일 · 지원서 고치기·취소**(CLAUDE.md 규칙 90) — 목업 두 판
  (https://claude.ai/artifact/RSCuq6jviVPADk2dMtPitW → https://claude.ai/artifact/8Qku8cRnAxPjq9MQWZM92m) → 사용자 피드백 → 구현.
  접수 중엔 작가가 지원서를 고치거나 취소하고 갤러리는 읽기만 · 마감은 되돌릴 수 없다(관리자도 400, 확인창 맨 위 빨간 한 줄) · 접수가 끝나면(마감 또는 접수 마감일 경과) 갤러리는 **수락만**
  (거절 400 · 결과가 난 지원은 그대로) · **새 공고는 선정 마감일 필수**(접수 마감 < 선정 마감 < 출품 자료 마감) — 지나면 남은 검토 대기는 알림 없이 미선정(되돌릴 수 없다) ·
  지나기 전까지 [선정 마감일 변경] · 3일 전부터 당일까지 운영자 알림(`SELECTION_DEADLINE`) · **이미 올라간 공고는 그대로**([⋯] [선정 마치기] · 전시 확정·종료로 끝난다) ·
  작가는 검토 대기 · 접수 중에만 [지원서 수정](`/exhibitions/:id/apply/edit`)·[지원 취소](운영자 알림 `APPLICATION_CANCELED`).
  마이그레이션 둘: `20261121160000_application_closeout_edit`(배포 때 **선정이 이미 끝난**(확정·시작·종료) 공모의 검토 대기만 미선정 — 모집만 마감한 옛 공고는 그대로) ·
  `20261121180000_selection_deadline`. 'ArtLink 우수 포트폴리오 공모전'(공모만 진행 · 정원 2/2 · 검토 대기 2)은 옛 데이터라 전시 시작일(10.15)이 있어
  배포 때 '시작일 경과'로 검토 대기 2명이 미선정이 됐다(실서버 공개 API 로 날짜 확인 · 따로 [선정 마치기] 할 필요 없음). 배포 뒤 비회원 점검(PC·휴대폰) 통과.
- (2026-11-21, **실서버 배포 c62543f**) 공모 흐름 개편(규칙 88, 27f1d36) · 관리자 화면 개편(규칙 89, d2ec79a) · 커뮤니티 글 탭 옮기기(관리자·글쓴이, 규칙 80) + Community 설명 문구 삭제 — 같은 날 17:11 배포.
  실서버 글 3개가 탭 없음인 건 예전 글쓰기의 기본값 '탭 없음' 때문(덤프로 확인) — 사용자가 관리자 계정으로 직접 '건의사항'으로 옮기기로.
- (2026-11-21, 배포됨 — 위 c62543f) **관리자 화면 개편**(CLAUDE.md 규칙 89) — 목업(https://claude.ai/artifact/MSkk8cJmtv1r9PquZuNAns) → 계획(`scratchpad/admin-review-2026-11/PLAN.md`) → 같은 날 구현.
  메뉴 묶음 다섯 + 처리할 일 배지(`GET /admin/todo-counts`) · 관리자 첫 화면 [통계](탭 여섯: 요약·방문·회원·공모·지원·갤러리·전시·기능 사용 — 깔때기 둘은 사용자 결정으로 뺐다) ·
  승인 관리(목록 | 한 건, 결정하면 다음 요청, 처리한 요청) · 주최 공모(줄 목록 + 갤러리와 같은 공모 화면) · 사용자 관리(50명씩 표 · 회원 한 명 · 역할은 확인창) ·
  운영 조회(공모·갤러리·전시 탭, 멈춘 공모가 위로) · **혜택 관리 폐지**(표는 남김). 새 기록: 결정 시각(`reviewedAt`·`decidedAt`) · 공고 첨부 받은 수(`ExhibitionAttachmentHit`) —
  마이그레이션 `20261121120000_admin_console`(데모·복제본에 적용). 확인 데이터 `backend/scripts/seed-admin-demo.ts`(데모 전용). 백엔드 1902 · 프론트 1835 · 관리자 화면에 닿는 E2E 19개 파일 83개 통과.
  관리자가 운영 주소로 아트링크 주최 공모를 열면 [주최 공모]의 그 공모 화면으로 간다(갤러리의 [내 공모]와 같다).
- (2026-11-21, 배포됨 — 위 c62543f) **공모 흐름 신뢰성 점검** — 실유저 시나리오 TC 190개(`scratchpad/flow-review-2026-11/TESTCASES.md`)를 돌려
  P0 40/40 · P1 64/100 · P2 6/49 확인. 의심 지점 12개 재현 → 고침(동시 단계 전환 알림 두 통 · 정산 요청 409 · 연타 요청 두 번 · 확인창 재등장 · 옛 화면 등) +
  새로 찾은 결함 9개(관리자 단독 화면에서 공모 A 의 미저장 정산 입력이 B 에 남음 · 벨 알림이 쓰던 정산 입력을 말없이 버림 · 앱 자판 위 고정 줄 57px 틈 · 메뉴 연 채 앱 뒤로 키 등).
  결과·남긴 결정 `RESULTS.md` · CLAUDE.md 규칙 88 「신뢰성 점검」 · architecture.md 「공모 흐름 신뢰성 점검」. 백엔드 1899 · 프론트 1814 · E2E 새 47개(87~90).
  같은 날 사용자 결정 셋을 반영: 새 지원자 알림에 공모 제목 + [지원자] 탭 링크 · 커뮤니티 글쓰기·ArtTalk 첨부 메뉴가 앱 뒤로 키로 닫힘 ·
  **로그인이 풀려도 쓰던 정산·출품 자료·지원서가 남는다**(`lib/authStash.ts` — 그러다 찾은 '입력 중 로그인 만료 → 빈 마이페이지에 멈춤'도 고침). 흐름 밖 고정 줄 셋(등록·홈페이지 편집·포트폴리오 만들기)의 앱 자판 틈도 고침.
- (2026-11-20, **로컬만 — 커밋·배포 전**) **공모 흐름 개편** — 갤러리 [내 공모]·작가 [내 전시]가 줄 목록 + 공모 한 건 화면(탭 · 진행 띠 · 주 버튼 한 자리)으로.
  넘어감 알림 3종(출품 자료 모임 · 전시 확정 · 정산 모두 확인) · 모집 마감 때 남은 검토 대기를 미선정으로(선택) · 지원자 한 장씩 심사 · 정산 열 '판매' · 이의 처리 한 줄기 · 요약 탭 ·
  지원서 약관은 확인 창 안. 스키마 변경 없음. CLAUDE.md 규칙 88 · architecture.md 「공모 흐름 개편 2」 · 계획 `scratchpad/flow-review-2026-11/PLAN.md` · 진행 `PROGRESS.md`.
- (2026-11-20, 배포) **ArtTalk 은 다시 상단바 종 옆 말풍선** — 하루 동안 메뉴 맨 위 줄이었던 것을 사용자 결정으로 되돌렸다(PC·휴대폰 같다, 안 읽은 대화 수 배지). 메뉴에는 ArtTalk 줄이 없다(1:1 문의는 로그아웃 줄 그대로). CLAUDE.md 규칙 87.
- (2026-11-19 밤, `807abb4` — 11-20 배포) **단톡(공모방)은 운영자가 연다** — 방은 승인 때 생기고 수락된 작가가 들어가지만, 운영자(갤러리·관리자)가 첫 메시지를 보내기 전엔 작가에게 안 보인다
  (카카오톡 단체방처럼, 사용자 요청). `Chat.openedAt` · 마이그레이션 `20261119180000_group_chat_opened_at`(이미 말이 있던 단톡은 열린 것으로). CLAUDE.md 규칙 87.
- (2026-11-19, `efee931` 배포) **ArtTalk 개편 · 1:1 공모 초대 폐지** — 신고된 버그(문의를 보낸 뒤 ArtTalk 목록에 한참 안 뜸)는 목록 캐시가 원인이었다(`chatsChanged`·staleTime 0).
  휴대폰 대화 전용 화면 · PC 두 칸 · 여러 줄 입력 · 실패하면 [다시 보내기] · [새 메시지 N] · 맥락 카드(작품·공모) · 차단·신고·숨기기 · 빈 1:1 방은 목록에서 뺌 ·
  메뉴 맨 위 ArtTalk(11-20 에 종 옆 말풍선으로 되돌림) · 1:1 문의는 로그아웃 줄. 1:1 공모 초대는 서버·화면 모두 없앴다(초대 코드는 그대로, `ExhibitionInvite` 표는 남김). 마이그레이션 `20261119120000_arttalk_renewal`.
  상세 CLAUDE.md 규칙 87 · architecture.md 「ArtTalk 개편」 · 계획 `scratchpad/arttalk-renewal/PLAN.md`.
- (2026-11-11 밤) **ArtTalk 잘림 수정 · 대화방 알림 끄기 · 카카오톡식 알림 · 작품 정보 [다음 작품] 맴돌기 수정 · 화면 전수 점검 하니스(미커밋)** — 로컬 DB 는 실서버 복제본(`artlink_prod`, 9월 말 판)으로
  다시 올렸다. 백엔드는 `DATABASE_URL=…/artlink_prod npm run dev`(`.env` 는 데모 그대로). 상세 `mobile/PLAN.md` §6.
- (2026-11-12) **iOS 앱 포팅(미배포)** — `mobile/ios/`(Capacitor SPM), 규칙 100. 안드로이드와 같은 플러그인·카카오 SDK·FCM(APNs 토큰 변환)·유니버설 링크. 시뮬레이터에서 첫 화면·안전 영역·
  카카오 인증 시트·뒤로 밀기까지 확인. 남은 것(사용자): Apple 개발자 계정·서명 팀 · Firebase iOS 앱 + APNs 키(`GoogleService-Info.plist`) · 카카오 콘솔 iOS 플랫폼 · Render `APPLE_TEAM_ID`. 푸시·유니버설 링크·실기기는 미검증.
- (2026-11-11) **안드로이드 앱 — Firebase 연결, 실제 푸시 수신 확인(미커밋)** — 프로젝트 `artlink-56a2b`, 키 파일은 저장소 밖 `~/firebase/`, 로컬 `backend/.env` 에만 넣었다(Render 는 웹 배포 때).
  에뮬레이터에서 찾아 고친 것: 알림으로 켠 화면을 소개 팝업이 덮음(`lib/popupHold.ts`) · 문의 제목이 상단바 뒤로 숨음(옛 WebView 가 scroll-margin 무시, `lib/scrollToTarget.ts`). 결과 `mobile/PLAN.md` §6.
- (2026-11-09) **안드로이드 앱 개발 시작(미배포·미커밋)** — artlink.cc 를 그대로 띄우는 Capacitor 껍데기(`mobile/`) + 푸시 알림. 웹 쪽 분기는 `lib/native.ts` 한 곳, 푸시는 서버 `lib/push.ts` 한 곳(벨 알림이 생기면 기기로도).
  에뮬레이터는 **윈도우 쪽**(`C:\Android`, AVD `ArtLink_Pixel7`) — 이 PC 의 WSL 에는 가상화가 없다. 다음 단계: Firebase 프로젝트(사용자) → 실제 푸시 수신 확인 → Play 계정. 계획·체크리스트 `mobile/PLAN.md`, 규칙 79.
- (2026-10-31) **1:1 문의 알림** — 새 문의는 관리자 전원에게(`INQUIRY_NEW`), 답변은 작성자에게. 둘 다 `/support?inquiry=<id>` 로 그 문의가 펼쳐진 채 열린다(목록 캐시가 아니라 새로 받아서). 벨 알림만이고 메일은 없다(CLAUDE.md 78).
- (2026-10-15) **작가 요청·신고** — ① [PDF 내려받기] 의 모든 글자가 아래로 밀려 제목이 잘리던 문제(김현수 작가 신고 · html2canvas 기준선이 Tailwind `img{display:block}` 을 받았다, `index.css` 한 줄, CLAUDE.md 69) ② 홈페이지 [포트폴리오] 탭 PDF 화질 — 기기 배율 3 · 확대하면 보이는 쪽을 다시 그린다(70) ③ 작품 가격 — 별도 표 `ArtworkPrice`, 홈페이지([꾸미기])·PDF([작품] 탭) 따로 켜기, 기본 꺼짐(71, 마이그레이션 `20261015120000_artwork_price`) ④ 작품 순서 끌어서 옮기기 — dnd-kit, 마우스 늘·손가락은 [순서 바꾸기] 에서(72). 작가노트 쓰기 도움은 사용자 결정으로 나중에. 로컬 확인 뒤 같은 날: 놓는 순간 칸이 출렁이던 것(72) · PC 에서 PDF 가 여전히 흐리던 것(쪽 640px + 캔버스 1px 보간 + 반 픽셀 위치, 70) · 가격 줄 간격(71) · 실제 내려받은 PDF 를 미리보기와 쪽마다 맞대는 `scratchpad/pf/download-check`(69).
- (2026-10-08) **이메일 가입 · 비밀번호 찾기 · 가입 약관 · 공모 첨부파일** — 아티스트·갤러리·일반 모두 카카오 말고 이메일로도 가입한다(인증번호 6자리 메일, `lib/emailCode.ts`·`lib/mailer.ts`,
  Gmail SMTP, `/signup/email`). 로그인은 운영에서도 열렸다(비밀번호 계정만). 로그인 화면은 역할을 묻지 않고 [회원가입](`/signup`, 역할 → 카카오/이메일)이 따로다.
  가입 약관은 전문을 끝까지 읽어야 체크된다(`SignupConsent`).
  관리자 [승인 관리]에 가입 이메일과 '이메일 인증됨'. 공고에 첨부파일(누구나 내려받기, `POST /api/upload/attachment`, `Exhibition.attachments`).
  ⚠️ **Render 환경 변수 SMTP_* · MAIL_* 를 넣어야** 운영에서 인증 메일이 나간다(없으면 503). 같이 고친 보안 구멍: 카카오 가입 완료가 로그인 토큰을
  임시 토큰으로 받아 아무 회원으로 로그인시키던 것(provider 확인). 마이그레이션 `20261008120000_gallery_email_auth_and_attachments`.
- (2026-10-06) **홈 ArtWorks·[작가] 탭 작품 격자 — 홈페이지를 채운 작가 먼저** — 완성도 4항목(작품 3점·작품 정보·작가노트·약력) 중 3개 이상 채운
  작가의 작품을 앞 묶음에(그 안은 지금처럼 랜덤 + 같은 작가 연속 방지). [좋아요순]·작가 명단은 그대로. 서버 `lib/artistCompleteness.ts` ↔ 프론트 `lib/completeness.ts` 같은 규칙.
- (2026-10-05) **히어로 배너 — 글자 검정/흰색 자동 + [자세히 보기] 사진 오른쪽 위** — 글자가 놓인 자리의 밝기(t240 썸네일)로 명암비가 큰 쪽을 고른다
  (`lib/heroTone.ts`). 관리자가 슬라이드마다 자동/검정/흰색 고정(`HeroSlide.textTone`, 마이그레이션 `20261005120000_hero_text_tone`). 실서버 이벤트 배너의
  [자세히 보기]가 흰 글자 1.1:1 → 검은 글자 15~18:1. 하니스 `scratchpad/hero/tone.js`(크롬+WebKit, 잘못 고른 자리 77 → 0).
- (2026-10-05) **공모 조회수는 올린 갤러리도 본다** — 공모 상세 배지 · [내 공모] 카드 '조회 N'. 다른 갤러리·작가·비회원 응답에서는 `viewCount` 를 뺀다
  (그 전엔 화면만 관리자 전용이고 API 는 누구에게나 실었다). 판정은 `lib/viewCount.ts canSeeExhibitionViews` — 아트링크 주최 공모의 위임 운영 갤러리는 못 본다.
- (2026-10-05) **[작가] 탭 명단은 작품이 있으면 싣는다** — '작가 탭에도'(showInExplore)는 오른쪽 작품 격자에만 건다. 작품 2점·홈페이지가 있는
  작가(@beeen_2)가 작품이 전부 '홈페이지에만'(새 작품의 기본)이라 ㅂ 칸에 없었다. `routes/explore.ts GET /artists` 한 줄 + 테스트.
- (2026-10-05) **ArtLook(액자 걸기) 화면 개편**: 마이페이지 [ArtLook] 탭이 화면 전체(하단 탭바 위까지)를 쓰고,
  미리보기 + 탭 [작품·액자·매트·배경·조명·비율] + 저장. 고른 벽·액자만 받고(34.5MB → 1.37MB) 한 번만 그린다(32 → 1). 휴대폰 끌기·두 손가락·[−][+][원위치],
  저장 = PC 내려받기 / 휴대폰 공유 창 / 앱 안 브라우저 길게 눌러 저장, 저장 뒤 [ArtStory에 올리기](사진이 실린 글쓰기 칸). 고정 이름 정적 파일 캐시를 no-cache 로
  (`backend/src/lib/staticCache.ts`, 실서버 scene.js 가 9/4 판으로 굳어 있었다) · 서비스워커 미리받기에서 artlook 제외(8.2 → 2.7MB). 엔진은 그대로(픽셀 대조 0).
  ⚠️ 배포 뒤 확인: `curl -I https://artlink.cc/artlook/scene.js` = no-cache, `assets/*` = immutable, `sw.js` 목록에 artlook 없음. 상세는 CLAUDE.md 규칙 65.
- (2026-10-04, `927a770` 배포) **카카오 로그인 콜백이 다른 탭에서 열릴 때 가입이 한 번 튕기던 문제**: 비회원 통계에 콜백에서 시작한 방문
  (`카카오 로그인 3초 → 로그인 1초 → 카카오 로그인 1초 → 가입 정보 입력 → 가입 완료`)이 남아 드러났다. 콜백 탭의 sessionStorage 가 비어 state 검증 실패 →
  로그인 화면으로 튕김 · 지원하려던 공모로 못 돌아감 · 광고로 온 원래 방문과 가입이 끊김. state 를 브라우저 저장소에도 적고(`lib/oauthState.ts`),
  다른 브라우저면 [카카오로 계속하기] 한 번, 비회원 방문은 state 에 묶어 넘긴다(`noteGuestOAuthStart`). 서버·스키마 변경 없음. 상세는 CLAUDE.md 규칙 64.
- (2026-07-16) **크롬 외 브라우저 에러 화면 사고 해결**: Cloudflare 엣지가 7/8자 `sw.js`·`registerSW.js`를 1년 immutable로 캐시(옛 헤더 시절) → 오리진에 수정이 배포돼도 전 사용자에게 옛 워커가 서빙되고, Safari/삼성인터넷은 CacheStorage 소실 시 "화면을 불러오지 못했어요"로 죽음. 대응: ① SW 등록을 `main.tsx`에서 `/sw.js?v=BUILD_ID`(빌드마다 새 URL → CF 캐시 키 우회)로 직접, `registerSW.js` 생성 중단(`injectRegister: null`) ② 네비게이션을 precache 바인딩→**네트워크 우선**으로 전환(`1ce07ea` injectManifest 커스텀 `frontend/src/sw.js` — NetworkOnly 5s + 오프라인만 precache 폴백, 캐시 소실 내성) ③ 고정 파일명 응답 `no-cache`→**no-store**. **잔여 조치**: 크롬 사용자 복구를 위해 Cloudflare 대시보드에서 캐시 퍼지 + Browser Cache TTL="Respect Existing Headers" 권장(architecture.md 캐시 정책 절 참고).
- `8b2f627` **지원 상태 전이 규칙 정비**: 수락=최종(변경 불가, UI "수락(확정)" 잠금 배지), 거절→수락만 허용(거절→접수 차단), **검토중(REVIEWED) 폐지**(기존 데이터는 접수로 환원 마이그레이션). 거절 시 작가가 **"확인"** 눌러야 지원내역에서 제거(`Application.rejectionAckedAt` + `POST /exhibitions/applications/:appId/acknowledge-rejection`).
- `f1dd47e` **인스타 OAuth/피드 연동 전면 제거**(인증 어려움). 인스타 **주소(instagramUrl)는 유지** — 갤러리 등록 폼/상세 페이지에서 직접 입력, 상세에 링크 표시. `maskGallery`는 토큰만 가림. 개인정보처리방침에서 인스타 OAuth 항목 삭제. 갤러리 삭제는 마이페이지에서만(상세 페이지 삭제 제거), **갤러리/공모/전시 삭제 시 "삭제" 입력 이중확인 모달**(`DeleteConfirmModal`). 승인완료/거절 갤러리 삭제 가능.
- `e6466f3` 수락 알림 메시지에 "운영 페이지에서 전시정보 입력" + 클릭 시 운영페이지 이동. 지원내역에 **공모 진행상태 배지**(모집중/모집마감/확정/전시종료/정산완료), 필터를 **전체/진행중/정산완료** 3개로 단순화. 마이페이지 찜목록 하트 빨강 채움.
- `3711f61` 모집공고 포스터: 목록 **A4 비율**, 상세는 **원본 비율 보존 + 여러 장 세로 나열**, **포스터별 대표색 글로우**, 그라데이션 제거, "포스터 관리" 라벨.
- `4a1e2ce` **공모 다중 사진**(`ExhibitionImage`, 추가/삭제(최소1장)/드래그 순서변경, lazy 백필). **지원자 관리 별도 페이지**(`/exhibitions/:id/applicants`) — 지원서 PDF(닉네임·전화·메일 포함)+전체 ZIP, CSV 제거, 연락처 지원 시점부터 노출. 운영 **상태 스텝퍼**(모집마감→확정→전시종료 순서 강제, Admin 우회). 전 페이지 찜 버튼 ARTIST 전용. 공모 삭제 버튼 소형화.
- `286250c`~`d17b2a9` **정산 2단계 승인제**(갤러리 확인요청→작가 수락/문제제기→전원 수락 시 완료), 정산서 PDF(R2 이미지 동일출처 프록시로 캔버스 taint 해결), **ArtLook**(판매작 홍보 이미지 도구) 연동.
- `bd25047` **회원탈퇴**(소프트삭제+익명화), Navbar 로그인/로그아웃 버튼.
- 그 외 보안 강화(PII/IDOR/SSRF/XSS/SSE 티켓), 메시지 실시간(SSE), 캡션 .hwp 생성 등 — `git log` 참고.

### 0-7. 다음 작업 / 미해결 (우선순위)
1. **React-hook-form + Zod** 설치됨(v7.71/v4.3)이나 미사용 — 갤러리/공모 등록 폼에 적용 권장.
2. **수정 요청 UI** — 백엔드 API는 완성, 프론트 MyPage Gallery에 "수정 요청" 버튼/폼 미구현.
3. **Nodemailer 실제 SMTP** — 현재 콘솔 로그만. Render env에 SMTP 설정 시 작동.
4. **코드 스플리팅** — 프론트 번들 큼. React.lazy + Suspense 페이지 분리.
5. **MyPage 분리** — `MyPage.tsx` ~3000줄 단일 파일. 섹션별 컴포넌트 분리.
6. 나머지 페이지 `DESIGN.md` 기반 리디자인(상세/마이페이지/혜택/고객센터).
7. **갤러리·전시의 사이트맵 수정일(lastmod)** — 지금은 싣지 않는다(`updatedAt` 이 조회할 때마다 바뀐다). 공모·글처럼 내용이 바뀐 날을 따로 두어야 한다(규칙 101). (2026-12-27 사용자: 다음 작업으로 기록만)
8. **작품을 추가·수정하면 작가·포트폴리오 lastmod 도 바뀌게** — 지금은 포트폴리오 `updatedAt` 이라 작품을 올려도 그대로고 PDF 디자인 저장은 바뀐다(규칙 101). (2026-12-27 사용자: 다음 작업으로 기록만)

### 0-8. 절대 함정 (실수 빈발 — CLAUDE.md Critical Constraints도 필독)
- **Prisma v5 고정**(v7 금지), **Tailwind v4**(`@import "tailwindcss"`), **Express v5**(SPA wildcard `/{*path}`).
- **seed.ts upsert**: 스키마 새 필드 추가 시 `update` 블록에도 반드시 포함(Render DB는 유지되어 update 경로 탐).
- **ImageLightbox** `initialIndex` prop(`currentIndex` 아님), 부모 `AnimatePresence` 필요. **ImageUpload** `placeholder` prop(`label` 아님).
- **찜 연동**은 invalidate만으론 부족 — cross-cache `setQueriesData`로 즉시 수정.
- **시드 ID 계약**: 1=artist1, 2=artist2, 3=gallery, 4=admin (추가 작가는 admin 뒤에 생성).
- **배포 흐름**: `git checkout deploy/render && git merge origin/deploy/render && git merge main && git push origin deploy/render` 후 main도 push. Render가 자동 배포(~2분, 번들 해시 교체로 확인).
- **GitHub 토큰 등 비밀값을 출력/커밋 금지** — 과거 트랜스크립트에 토큰이 섞였을 수 있어 `.jsonl`은 절대 커밋하지 말 것.

### 0-9. 대화 기록(대화내역)의 위치
- 과거 세션 원본 트랜스크립트(JSONL): `~/.claude/projects/-home-jho4255-ArtLink/*.jsonl` — **로컬에만 존재**(같은 OS 계정이면 Claude 구독 전환과 무관하게 유지). 비밀값이 섞일 수 있어 **저장소엔 커밋하지 않음**. 다른 머신으로 옮기려면 이 디렉토리를 별도로 백업.
- 자동 메모리: `~/.claude/projects/-home-jho4255-ArtLink/memory/`(MEMORY.md + 개별 파일) — 같은 머신이면 새 계정 세션도 자동 로드. 머신 이동 시엔 함께 복사.
- 대화의 *핵심*(결정·변경·이유)은 이 0장 + `git log` 커밋 메시지에 모두 녹여둠.

---

## 1. 프로젝트 개요

갤러리-아티스트 매칭 **모바일 웹 플랫폼(PWA)**. 아티스트가 갤러리를 찾고, 공모에 지원하며, 갤러리 오너가 전시를 관리하고, Admin이 전체를 운영합니다.

**3가지 유저 역할**: Artist (포트폴리오/지원/리뷰), Gallery (갤러리/공모 등록), Admin (승인/운영 관리)

---

## 2. 기술 스택 (정확한 버전)

| 레이어 | 기술 | 버전 |
|--------|------|------|
| Frontend | React + Vite + TypeScript | 19.2 / 7.3 / 5.9 |
| 라우팅 | React Router | v7.13 |
| 서버 상태 | TanStack Query | v5.90 |
| 클라이언트 상태 | Zustand (localStorage persist) | v5.0 |
| 스타일링 | Tailwind CSS v4 | v4.2 (`@import "tailwindcss"` 문법) |
| 애니메이션 | Framer Motion | v12.34 |
| 아이콘 | Lucide React | v0.577 |
| 알림 | react-hot-toast | v2.6 |
| HTTP | Axios (JWT 인터셉터, 401 자동 로그아웃) | v1.13 |
| 백엔드 | Express + TypeScript | v5.2 |
| ORM | **Prisma v5** (v7 사용 금지 - breaking change) | v5.22 |
| DB | PostgreSQL 16 (apt 설치, WSL2) | 16.13 |
| 인증 | JWT (7일 만료) | jsonwebtoken v9 |
| 파일 업로드 | Multer (10MB, jpeg/png/gif/webp) + Cloudinary (배포) | v2.1 |
| 이메일 | Nodemailer (SMTP 미설정시 콘솔 로그) | v8.0 |
| PWA | vite-plugin-pwa | v1.2 |
| 배포 | Render.com (모놀리스), Cloudinary (이미지) | `deploy/render` 브랜치 |

**설치되었지만 미사용**: react-hook-form v7.71, zod v4.3, bcryptjs v3.0

---

## 3. 프로젝트 구조

```
ArtLink/
├── CLAUDE.md                     # 최상위 요구사항 스펙 (절대 기준)
├── architecture.md               # 아키텍처 문서 (변경시 업데이트 필수)
├── REQUIREMENTS_CHECKLIST.md     # 요구사항 체크리스트
├── HANDOFF.md                    # 이 문서
├── render.yaml                   # Render.com Blueprint (deploy/render 브랜치)
├── package.json                  # 루트 (Render 빌드용, deploy/render 브랜치)
├── howtosetPostGreSQL.txt        # PostgreSQL 설치 가이드
├── run_web.sh                    # 자동 실행 스크립트
├── .env.example                  # 환경변수 템플릿
├── docker-compose.yml            # PostgreSQL Docker (배포용)
│
├── backend/
│   ├── .env                      # DB URL, JWT 시크릿 등
│   ├── prisma/
│   │   ├── schema.prisma         # 16개 모델 (Single Source of Truth)
│   │   ├── seed.ts               # 초기 데이터
│   │   └── migrations/           # PostgreSQL 마이그레이션
│   ├── uploads/                  # 업로드 이미지 파일
│   └── src/
│       ├── index.ts              # Express 서버 (CORS, 미들웨어, 12개 라우트)
│       ├── routes/               # 12개 API 모듈 (~1400줄)
│       │   ├── auth.ts           # 로그인, 유저 정보, 아바타
│       │   ├── gallery.ts        # 갤러리 CRUD, 필터, 찜
│       │   ├── exhibition.ts     # 공모 CRUD, 지원, 홍보사진, 찜
│       │   ├── show.ts           # 전시 CRUD, 필터, 이미지, 찜 (2026-03-14 신규)
│       │   ├── review.ts         # 리뷰 CRUD, 별점 자동계산, 익명
│       │   ├── favorite.ts       # 찜 토글 (갤러리/공모/전시)
│       │   ├── portfolio.ts      # 포트폴리오 CRUD (이미지 max 30)
│       │   ├── approval.ts       # 승인 큐 (갤러리/공모/전시), 수정 요청
│       │   ├── hero.ts           # 히어로 슬라이드 CRUD
│       │   ├── benefit.ts        # 혜택 CRUD
│       │   ├── galleryOfMonth.ts # 이달의 갤러리 (자동 만료)
│       │   └── upload.ts         # Multer 이미지 업로드 + Cloudinary (배포용)
│       ├── middleware/
│       │   ├── auth.ts           # authenticate, optionalAuth, authorize
│       │   └── errorHandler.ts   # AppError 클래스, 글로벌 에러 핸들러
│       └── lib/
│           ├── prisma.ts         # Prisma 싱글톤
│           └── mailer.ts         # Nodemailer (포트폴리오 이메일)
│
└── frontend/
    ├── vite.config.ts            # Tailwind v4 플러그인, PWA, /api 프록시
    └── src/
        ├── main.tsx              # QueryClientProvider, BrowserRouter, Toaster
        ├── App.tsx               # 10개 라우트, SplashScreen 전환
        ├── index.css             # Tailwind v4 import, 커스텀 CSS 변수
        ├── pages/                # 10개 페이지 (~4500줄)
        │   ├── HomePage.tsx      # Hero, 캐치프레이즈, 퀵액션, GotM (43줄)
        │   ├── GalleriesPage.tsx # 목록, 필터, 정렬, 찜 (277줄)
        │   ├── GalleryDetailPage.tsx  # 이미지, 찜, 리뷰, 홍보사진, 수정 (655줄)
        │   ├── ExhibitionsPage.tsx    # D-day 필터, 빠른 지원, 찜 (207줄)
        │   ├── ExhibitionDetailPage.tsx # 상세, 지원, 찜, 삭제 (239줄)
        │   ├── ShowsPage.tsx     # 전시 목록, 지역/상태 필터, 찜 (213줄, 2026-03-14 신규)
        │   ├── ShowDetailPage.tsx # 전시 상세, ImageLightbox, 소개수정, 삭제 (239줄, 2026-03-14 신규)
        │   ├── BenefitsPage.tsx  # 혜택 목록 (57줄)
        │   ├── LoginPage.tsx     # 개발용 퀵 로그인 (83줄)
        │   └── MyPage.tsx        # 역할별 탭 (~1400줄, 가장 복잡)
        ├── components/
        │   ├── layout/           # Layout.tsx (Navbar+Outlet), Navbar.tsx (sticky, 모바일 햄버거)
        │   ├── home/             # SplashScreen, HeroSlider(AnimatePresence+variants), QuickActionCards, GalleryOfMonth
        │   └── shared/           # ProtectedRoute, ImageUpload/MultiImageUpload, ImageLightbox(Portal)
        ├── stores/
        │   └── authStore.ts      # Zustand: token, user, login/logout/updateUser
        ├── lib/
        │   ├── axios.ts          # baseURL:/api, JWT 인터셉터, 401 로그아웃
        │   ├── queryClient.ts    # staleTime:5분, retry:1
        │   └── utils.ts          # cn(), getDday(), regionLabels, exhibitionTypeLabels, getShowStatus, showStatusLabels, validateExhibitionDates
        └── types/
            └── index.ts          # 13개 인터페이스 (User, Gallery, Exhibition, Show, ShowImage 등)
```

---

## 4. 데이터 모델 (16개 테이블)

```
User (id, email[unique], name, role, avatar)
  ├─ Gallery (name, address, phone, description, detailDesc, region, rating, reviewCount, status, rejectReason, ownerName, mainImage)
  │    ├─ GalleryImage (url, order) [cascade]
  │    ├─ Exhibition (title, type, deadline, exhibitDate, capacity, region, description, status, rejectReason)
  │    │    ├─ PromoPhoto (url, caption) [cascade]
  │    │    ├─ Application (userId, status) [unique: userId+exhibitionId, cascade]
  │    │    └─ Favorite (userId) [unique: userId+exhibitionId, cascade]
  │    ├─ Show (title, description, startDate, endDate, openingHours, admissionFee, location, region, artists[JSON], posterImage, status) [2026-03-14 추가]
  │    │    ├─ ShowImage (url, order) [cascade]
  │    │    └─ Favorite (userId) [unique: userId+showId, cascade]
  │    ├─ Review (rating, content, imageUrl, anonymous) [cascade]
  │    ├─ Favorite (userId) [unique: userId+galleryId, cascade]
  │    └─ GalleryOfMonth (expiresAt) [unique: galleryId, cascade]
  ├─ Portfolio (biography, exhibitionHistory) [unique: userId]
  │    └─ PortfolioImage (url, order) [cascade]
  └─ Application (exhibitionId, status) [unique: userId+exhibitionId]

HeroSlide (title, description, imageUrl, linkUrl, order)
Benefit (title, description, imageUrl, linkUrl)
ApprovalRequest (type, targetId, changes[JSON], status, rejectReason, requesterId)
```

**승인 워크플로우**: Gallery/Exhibition 등록 → status: PENDING → Admin 승인/거절(사유 필수) → APPROVED/REJECTED

---

## 5. API 엔드포인트 전체 (50개)

### 인증 `/api/auth`
| Method | Path | Auth | 설명 |
|--------|------|------|------|
| POST | /dev-login | X | `{userId}` → `{token, user}` |
| GET | /me | O | 현재 유저 정보 |
| GET | /dev-users | X | 개발용 유저 목록 |
| PUT | /me/avatar | O | `{avatar}` 아바타 URL 변경 |

### 갤러리 `/api/galleries`
| Method | Path | Auth | 설명 |
|--------|------|------|------|
| GET | / | opt | 목록 (query: region, minRating, sortBy, owned) + isFavorited |
| GET | /:id | opt | 상세 (images, exhibitions, reviews, isFavorited) |
| POST | / | GALLERY | 등록 → PENDING |
| POST | /:id/images | O | 이미지 추가 (owner) |
| PATCH | /:id/detail | O | 상세소개 수정 (owner) |
| DELETE | /:id | ADMIN | 삭제 (cascade) |

### 공모 `/api/exhibitions`
| Method | Path | Auth | 설명 |
|--------|------|------|------|
| GET | / | opt | 진행중 목록 (deadline≥now) + isFavorited |
| GET | /my-applications | ARTIST | 내 지원 내역 |
| GET | /my-exhibitions | GALLERY | 내 공모 목록 |
| GET | /:id | opt | 상세 (gallery.ownerId, promoPhotos, isFavorited) |
| POST | / | GALLERY | 등록 → PENDING |
| POST | /:id/apply | ARTIST | 지원 + 포트폴리오 이메일 (best-effort) |
| POST | /:id/promo-photos | GALLERY | 홍보사진 추가 (owner) |
| DELETE | /:id | O | 삭제 (owner 또는 admin) |
| DELETE | /:id/promo-photos/:photoId | GALLERY | 홍보사진 삭제 |

### 리뷰 `/api/reviews`
| Method | Path | Auth | 설명 |
|--------|------|------|------|
| GET | /gallery/:galleryId | X | 갤러리 리뷰 목록 |
| GET | /my | O | 내 리뷰 목록 |
| POST | / | ARTIST | 작성 (rating 자동 재계산) |
| PATCH | /:id | O | 수정 (author only, 재계산) |
| DELETE | /:id | O | 삭제 (author/admin, 재계산) |

### 전시 `/api/shows` (2026-03-14 추가)
| Method | Path | Auth | 설명 |
|--------|------|------|------|
| GET | / | opt | APPROVED 목록 (query: region, showStatus) + isFavorited |
| GET | /my-shows | GALLERY | 내 전시 목록 (전 상태) |
| GET | /:id | opt | 상세 (gallery, images, artists JSON parse, isFavorited) |
| POST | / | GALLERY | 등록 → PENDING (galleryId 소유권 확인) |
| PATCH | /:id | O | description/artists 수정 (owner) |
| DELETE | /:id | O | 삭제 (owner 또는 admin) |
| POST | /:id/images | GALLERY | 추가 이미지 등록 (owner) |
| DELETE | /:id/images/:imageId | GALLERY | 이미지 삭제 (owner) |

### 찜 `/api/favorites`
| Method | Path | Auth | 설명 |
|--------|------|------|------|
| GET | / | O | 내 찜 목록 (gallery/exhibition/show 포함) |
| POST | /toggle | O | `{galleryId}` 또는 `{exhibitionId}` 또는 `{showId}` → `{favorited}` |

### 포트폴리오 `/api/portfolio`
| Method | Path | Auth | 설명 |
|--------|------|------|------|
| GET | / | ARTIST | 조회 (없으면 자동 생성) |
| PUT | / | ARTIST | biography, exhibitionHistory 수정 |
| POST | /images | ARTIST | 이미지 추가 (max 30) |
| DELETE | /images/:id | ARTIST | 이미지 삭제 |

### 승인 `/api/approvals`
| Method | Path | Auth | 설명 |
|--------|------|------|------|
| GET | / | ADMIN | `{pendingGalleries, pendingExhibitions, pendingShows, pendingRequests}` |
| PATCH | /gallery/:id | ADMIN | 승인/거절 (`rejectReason` 필수 if REJECTED) |
| PATCH | /exhibition/:id | ADMIN | 승인/거절 |
| PATCH | /show/:id | ADMIN | 전시 승인/거절 (2026-03-14 추가) |
| POST | /edit-request | GALLERY | 수정 요청 제출 |
| PATCH | /edit-request/:id | ADMIN | 수정 요청 승인/거절 |

### 히어로/혜택/GotM/업로드
- `/api/hero-slides` — GET, POST(ADMIN), PATCH(ADMIN), DELETE(ADMIN)
- `/api/benefits` — GET, POST(ADMIN), PATCH(ADMIN), DELETE(ADMIN)
- `/api/gallery-of-month` — GET(자동 만료 삭제), POST(ADMIN), DELETE(ADMIN)
- `/api/upload` — POST /image(single), POST /images(max 10)
- `/api/health` — GET (헬스체크)

---

## 6. 프론트엔드 TanStack Query 키 맵

| 쿼리 키 | 사용 위치 | invalidate 하는 곳 |
|---------|----------|-------------------|
| `['galleries', region?, rating?, sort?]` | GalleriesPage | 찜 토글 |
| `['gallery', id]` | GalleryDetailPage | 찜, 리뷰 CUD, 상세수정, 홍보사진 |
| `['exhibitions', region?, rating?]` | ExhibitionsPage | 찜, 지원 |
| `['exhibition', id]` | ExhibitionDetailPage | 찜, 지원, 삭제 |
| `['gallery-of-month']` | GalleryOfMonth | 리뷰 CUD, Admin GotM 관리 |
| `['hero-slides']` | HeroSlider, Admin | Admin Hero CRUD |
| `['benefits']` | BenefitsPage, Admin | Admin Benefit CRUD |
| `['shows', region?, status?]` | ShowsPage | 찜 토글 |
| `['show', id]` | ShowDetailPage | 찜, 소개수정 |
| `['my-shows']` | MyPage Gallery | 전시 등록/삭제 |
| `['favorites']` | MyPage, 찜 토글 전체 | 모든 찜 토글 (MyPage는 setQueriesData로 cross-cache 수정도) |
| `['portfolio']` | MyPage Artist | 포트폴리오 수정 |
| `['my-reviews']` | MyPage Artist | 리뷰 수정/삭제 |
| `['my-applications']` | MyPage Artist | 지원 |
| `['my-galleries']` | MyPage Gallery | 갤러리 등록 |
| `['my-exhibitions']` | MyPage Gallery | 공모 등록/삭제 |
| `['approvals']` | MyPage Admin | 승인/거절 |

---

## 7. 인증 플로우

```
1. LoginPage → POST /api/auth/dev-login {userId} → {token, user}
2. authStore.login(token, user) → localStorage 저장
3. axios interceptor → 모든 요청에 Authorization: Bearer {token}
4. 백엔드 authenticate → JWT 검증 → req.user 설정
5. optionalAuth → 토큰 있으면 검증, 없으면 통과
6. authorize('ADMIN') → req.user.role 체크
7. 401 응답 → axios interceptor → authStore.logout() → /login 이동
```

카카오 로그인(실서버): `KakaoLoginButton` → `lib/kakaoLogin.ts startKakaoLogin` (state 를 탭 + 브라우저 저장소에 적음, `lib/oauthState.ts`) →
kauth.kakao.com → `/auth/kakao/callback?code&state` (`AuthCallbackPage` 가 `checkOAuthState` — 같은 브라우저면 다른 탭이어도 맞춤, 다른 브라우저면
[카카오로 계속하기] 한 번 더) → `POST /api/auth/kakao` → 가입이 필요하면 `POST /api/auth/complete-registration`. (2026-10-04)

---

## 8. 완료된 기능 (Phase 1-10 전체)

- Splash Screen (1.5초, Framer Motion 애니메이션)
- Navigation Bar (sticky, 모바일 햄버거, 활성 라우트 하이라이팅)
- Hero Slider (3초 자동, 수동시 리셋, 외부/내부 URL 분기)
- Quick Action Cards (갤러리/공모/혜택 3개)
- Gallery of the Month (가로 스크롤, 자동 만료)
- 갤러리 목록 (지역/별점 필터, 별점순 정렬, 필터 칩 표시, 찜)
- 갤러리 상세 (이미지 슬라이더, 찜, 상세수정, 리뷰 CRUD, 홍보사진, 공모 목록)
- 공모 목록 (D-day 필터, 갤러리 별점 필터, 빠른 지원, 찜)
- 공모 상세 (지원, 찜, 삭제, 홍보사진)
- 혜택 목록
- MyPage Artist (포트폴리오, 찜 목록, 내 리뷰, 지원 내역)
- MyPage Gallery (갤러리 등록, 공모 등록, 상태 확인)
- MyPage Admin (승인 큐 + 거절사유, Hero/Benefit/GotM 관리 + 미리보기)
- 이미지 업로드 (단일/다중, 10MB 제한)
- PWA manifest + service worker + 자동 캐시 갱신 (skipWaiting/clientsClaim)
- PostgreSQL 마이그레이션 완료
- 갤러리 상세 전화번호 모바일 tel: 링크 (데스크톱은 일반 텍스트)
- 전시(Show) 기능: 목록(필터)/상세/등록(PENDING→승인)/수정/삭제/이미지/찜 + MyPage 통합
- Vitest 테스트 스위트 (Backend 128, Frontend 33 = 161개)

---

## 9. 버그 수정 이력 (submission/2)

| 버그 | 근본원인 | 수정 파일 | 수정 내용 |
|------|----------|-----------|-----------|
| 공모 찜 안됨 | exhibition GET에 optionalAuth 없음, isFavorited 미반환 | `backend/routes/exhibition.ts` | optionalAuth + isFavorited 계산 추가 |
| 공모 하트 항상 회색 | isFavorited 상태 미반영 | `frontend/pages/ExhibitionsPage.tsx` | `ex.isFavorited` 조건부 스타일 |
| 공모 상세에 찜 버튼 없음 | Heart 버튼 누락 | `frontend/pages/ExhibitionDetailPage.tsx` | Heart 버튼 + favMutation 추가 |
| 마이페이지 찜 공모 클릭 무반응 | exhibitionId navigate 분기 누락 | `frontend/pages/MyPage.tsx:316` | `else if (fav.exhibitionId) navigate(...)` |
| GotM 평점 미갱신 | 리뷰 mutation에서 gallery-of-month 미invalidate | `frontend/pages/GalleryDetailPage.tsx` | 3개 리뷰 mutation에 invalidate 추가 |
| Exhibition 타입 isFavorited 없음 | 타입 정의 누락 | `frontend/types/index.ts` | `isFavorited?: boolean` 추가 |

### UX 버그 수정 (2026-03-07, commits `6dca041`→`0ec0bd1`→`e5aba83`)

| 버그 | 근본원인 | 수정 |
|------|----------|------|
| 찜 토글 반응 느림 (3페이지) | onSuccess+invalidate만, optimistic update 없음 | onMutate 캐시 flip + onError rollback 추가 |
| 이미지 확대 불가 | lightbox 컴포넌트 없었음 | ImageLightbox 신규 + 2페이지 5곳 적용 |
| 히어로 여러장 넘어감 + 화살표 안됨 | drag="x" + animate={controls} 이중 x 제어 충돌 | AnimatePresence + direction variants 방식으로 전면 교체 |
| 공모 상세 이미지 확대 안됨 | gradient overlay가 img onClick 차단 | `pointer-events-none` 추가 |
| MyPage 찜 삭제→타페이지 하트 깜빡임 | invalidate만 → stale 캐시 렌더 후 refetch | setQueriesData로 cross-cache isFavorited 즉시 수정 |
| MyPage 찜 빠른 연타시 되살아남 | optimistic update 없이 invalidation race | onMutate filter 제거 + onError rollback |

---

## 10. Render.com 배포 (2026-03-06)

### 구조
- **브랜치**: `deploy/render` (main 기반, 배포 전용 변경만 포함)
- **모놀리스 배포**: Backend Express가 Frontend `dist/`도 서빙 (Render Web Service 1개)
- **이미지 저장**: Cloudinary (환경변수 기반 자동 전환, 미설정시 로컬 디스크)
- **DB**: Render PostgreSQL 무료 (1GB, 90일 제한)

### deploy/render 브랜치 변경 파일
| 파일 | 변경 내용 |
|------|-----------|
| `render.yaml` (신규) | Render Blueprint — Web Service + PostgreSQL 설정 |
| `package.json` (루트, 신규) | Render 빌드/스타트 스크립트 |
| `backend/package.json` | `cloudinary` 의존성 추가 |
| `backend/src/routes/upload.ts` | Cloudinary 업로드 (memoryStorage + SDK), 환경변수 없으면 기존 diskStorage |
| `backend/src/index.ts` | 프로덕션: frontend/dist 정적 서빙 + SPA fallback (`/{*path}`), CORS same-origin |

### Cloudinary 계정
- Cloud Name: `df8uht2ry`
- API Key: `198794618252623`
- (API Secret은 Render 환경변수에 설정됨)

### 배포 URL
- https://artlink-2esp.onrender.com
- 무료 플랜: 15분 미사용시 sleep, 접속 시 ~30초 콜드스타트

### 무료 플랜 한도
| 서비스 | 한도 |
|--------|------|
| Render Web Service | 750시간/월 |
| Render PostgreSQL | 1GB, **90일 후 자동 삭제** |
| Cloudinary | 25GB 저장, 25GB 대역폭/월, 25,000 변환/월 |

### 배포 시 주의사항
- `render.yaml`의 `buildCommand`에 `--include=dev` 필수 (TypeScript 타입 패키지가 devDependencies)
- Express v5에서 SPA wildcard는 `/{*path}` 문법 (`*` 불가)
- `startCommand`에서 `prisma migrate deploy` + `seed.ts` 실행 후 서버 시작
- seed는 upsert 기반이라 매 재시작마다 안전하게 실행 가능
- **⚠️ seed.ts upsert `update` 블록 필수** — 아래 "과거 배포 장애" 참조

### 재배포 방법
```bash
# deploy/render 브랜치에서 변경 후
git checkout deploy/render
# ... 수정 ...
git add . && git commit -m "..." && git push
# Render가 자동 감지하여 재배포 (또는 대시보드에서 Manual Deploy)
```

### main에서 변경사항 반영
```bash
git checkout deploy/render
git merge main
git push
```

---

## 11. UX 개선 (2026-03-07, 3 commits)

### 찜 Optimistic Update (5개 페이지)
모든 찜 토글에 낙관적 업데이트 적용. 서버 응답 전 즉시 UI 반영, 실패 시 rollback.

| 페이지 | 패턴 | 비고 |
|--------|------|------|
| GalleriesPage | 리스트 map flip (기존) | — |
| GalleryDetailPage | 단일 객체 flip | queryKey: `['gallery', id]` |
| ExhibitionsPage | 리스트 map flip | queryKey에 필터 포함 |
| ExhibitionDetailPage | 단일 객체 flip | queryKey: `['exhibition', id]` |
| MyPage FavoritesSection | 리스트 filter 제거 + **cross-cache setQueriesData** | galleries/exhibitions 캐시까지 isFavorited 직접 수정 |

**MyPage cross-cache 패턴**: invalidate만으로는 페이지 이동 시 stale 캐시 렌더 → 하트 깜빡임. `queryClient.setQueriesData({ queryKey: ['galleries'], exact: false }, ...)` 로 모든 필터 조합의 캐시에서 해당 항목의 isFavorited를 즉시 false로 설정.

### ImageLightbox 컴포넌트 (신규)
- 파일: `frontend/src/components/shared/ImageLightbox.tsx`
- Portal 기반, Framer Motion, 좌우 화살표, 터치 스와이프, Escape/배경클릭 닫기
- **부모에서 `<AnimatePresence>` 로 감싸야 exit 애니메이션 동작**
- didSwipe ref로 스와이프 vs 탭 구분 (close 오작동 방지)
- 적용 위치:
  - GalleryDetailPage: 갤러리 이미지 슬라이더, 홍보사진 그리드, 리뷰 이미지
  - ExhibitionDetailPage: 상단 이미지, 홍보사진 그리드

### HeroSlider 재작성
- **AnimatePresence + direction variants 방식** (translateX ±100% 전환)
- 이전 방식(Framer Motion `drag="x"` + `animate={controls}`)은 이중 x 제어 충돌로 폐기
  - 증상: 여러 장 동시 넘어감, 화살표 안됨, 1장 넘기면 멈춤
  - 원인: drag 내부 x 오프셋과 controls.start x가 분리되어 합산됨
- 터치 스와이프: 수동 onTouchStart/End (threshold 50px)
- spring 물리 (stiffness:300, damping:30)

### pointer-events-none 수정
- ExhibitionDetailPage 상단 그래디언트 오버레이에 `pointer-events-none` 추가
- 원인: `absolute inset-0` div가 아래 img의 onClick을 차단 → 이미지 확대 불가

---

## 12. Show(전시) 기능 (2026-03-14)

갤러리의 실제 전시/행사를 소개하는 기능. 기존 "모집공고"(Exhibition, 아티스트 모집)와 별도.

### 변경 파일 (20개)
| 파일 | 작업 |
|------|------|
| `backend/prisma/schema.prisma` | Show, ShowImage 모델 추가, Favorite/Gallery 확장 |
| `backend/prisma/migrations/20260314003729_add_show_model/` | 마이그레이션 SQL |
| `backend/prisma/seed.ts` | 샘플 전시 2건 (진행중 SEOUL + 예정 BUSAN) |
| `backend/src/index.ts` | show 라우트 등록 |
| `backend/src/routes/show.ts` | **신규** — 전시 CRUD API (8 endpoints) |
| `backend/src/routes/favorite.ts` | showId 찜 토글 추가 |
| `backend/src/routes/approval.ts` | pendingShows + show 승인/거절 |
| `backend/src/__tests__/helpers.ts` | cleanDb에 Show/ShowImage, seedShow 헬퍼 추가 |
| `backend/src/__tests__/show.test.ts` | **신규** — 17 tests |
| `backend/src/__tests__/show-extended.test.ts` | **신규** — 10 tests |
| `backend/src/__tests__/favorite-show.test.ts` | **신규** — 4 tests |
| `backend/src/__tests__/approval-show.test.ts` | **신규** — 4 tests |
| `frontend/src/types/index.ts` | Show, ShowImage 인터페이스 |
| `frontend/src/lib/utils.ts` | getShowStatus, showStatusLabels |
| `frontend/src/pages/ShowsPage.tsx` | **신규** — 전시 목록 (지역/상태 필터, optimistic 찜) |
| `frontend/src/pages/ShowDetailPage.tsx` | **신규** — 전시 상세 (ImageLightbox, 소개수정, 삭제) |
| `frontend/src/pages/MyPage.tsx` | MyShowsSection(Gallery), pendingShows(Admin), 찜에 전시(Artist) |
| `frontend/src/components/layout/Navbar.tsx` | '전시' 탭 추가 |
| `frontend/src/App.tsx` | /shows, /shows/:id 라우트 |
| `frontend/src/__tests__/show.test.ts` | **신규** — 11 tests |

### 핵심 패턴
- **artists 필드**: DB에 JSON string 저장 (`JSON.stringify`), API 응답에서 `JSON.parse` → 배열 반환
- **showStatus 필터**: ongoing(`startDate<=now AND endDate>=now`), upcoming(`startDate>now`), ended(`endDate<now`)
- **ImageLightbox**: `initialIndex` prop 사용 (NOT `currentIndex`), 부모에서 AnimatePresence 감싸기
- **seed.ts upsert**: update 블록에 title, description, status, galleryId 등 전체 필드 포함 (Render 배포 호환)

---

## 13. 약관 동의 기능 (2026-03-08)

갤러리/공모 등록 시 약관 동의 체크박스 필수화.

### 구조
- 약관 파일: `frontend/public/terms/gallery-registration.txt`, `exhibition-application.txt`
- `public/` 폴더에 위치하여 빌드 없이 파일 교체만으로 약관 수정 가능
- 프론트엔드에서 `fetch('/terms/...')` 로 런타임 로드

### 동작
- 폼 열릴 때 `useEffect`로 약관 텍스트 fetch
- 스크롤 가능한 약관 표시 영역(max-h-40) + 체크박스
- **미동의 시 등록 버튼 disabled** (기존 isPending 조건에 `|| !agreed` 추가)
- 등록 성공, 취소 시 체크박스 리셋

### 수정 파일
| 파일 | 변경 |
|------|------|
| `frontend/src/pages/MyPage.tsx` | `useEffect` import 추가, MyGalleriesSection/MyExhibitionsSection에 약관 state+UI+disabled 조건 |
| `frontend/public/terms/*.txt` (신규) | 약관 텍스트 파일 2개 |

---

## 14. Vitest 테스트 스위트 (2026-03-10 → 2026-03-14)

- **161 tests total**: Backend 128 (20 files), Frontend 33 (4 files)
- Test DB: `artlink_test` (별도 PostgreSQL DB)
- Backend: supertest + vitest, `fileParallelism: false` (순차 실행), setupFiles로 migrate deploy
- Frontend: jsdom environment, 순수함수(utils) + zustand store 테스트
- Helper: `backend/src/__tests__/helpers.ts` — TRUNCATE CASCADE로 cleanDb, seedUsers (id 1-4), seedGallery, seedShow
- index.ts: NODE_ENV=test 시 listen/rateLimit/morgan 비활성화
- **Show 테스트 (2026-03-14)**: show.test.ts(17), show-extended.test.ts(10), favorite-show.test.ts(4), approval-show.test.ts(4), frontend show.test.ts(11)
- Run: `cd backend && npm test`, `cd frontend && npm test`

---

## 15. 모바일 tel: 링크 (2026-03-10)

- 갤러리 상세 페이지 전화번호: 모바일에서 터치 시 전화 다이얼러 오픈
- 데스크톱에서는 일반 텍스트 (클릭 불가)
- Tailwind 반응형: `<a>` + `md:hidden` (모바일) / `<p>` + `hidden md:flex` (데스크톱)
- 파일: `frontend/src/pages/GalleryDetailPage.tsx:288`

---

## 16. PWA 자동 캐시 갱신 (2026-03-10)

배포 후 구버전 캐시가 남아 변경이 안 보이는 문제 해결.

| 파일 | 변경 |
|------|------|
| `frontend/vite.config.ts` | workbox `skipWaiting: true` + `clientsClaim: true` 추가 |
| `frontend/src/main.tsx` | `controllerchange` 이벤트 감지 → `window.location.reload()` 자동 새로고침 — 새 버전으로 바뀔 때만, 처음 설치는 제외(`lib/swUpdate.ts`, 2026-10-04) |

- `skipWaiting` — 새 서비스워커가 대기 없이 즉시 활성화
- `clientsClaim` — 활성화 즉시 모든 탭의 제어권 획득
- 사용자가 수동으로 Clear site data 할 필요 없음

---

## 17. 미완료 항목 (다음 단계) {#remaining}

### 높은 우선순위
1. **React-hook-form + Zod** — 설치됨(`v7.71`, `v4.3`)이나 미사용. 갤러리/공모 등록 폼에 적용 필요
2. **수정 요청 UI** — 백엔드 API(`POST /api/approvals/edit-request`, `PATCH /edit-request/:id`) 완성. 프론트엔드 MyPage Gallery 섹션에 "수정 요청" 버튼+폼 미구현

### 중간 우선순위
3. **Nodemailer 실제 전송** — SMTP 설정시 작동. 현재 콘솔 로그만
4. **코드 스플리팅** — 프론트 번들 572KB. React.lazy + Suspense로 페이지별 분리
5. **ESLint + Prettier** — eslint.config.js 존재하나 팀 규칙 미설정
6. **MyPage 분리** — 1207줄 단일 파일. 섹션별 컴포넌트 분리 고려

### 낮은 우선순위
7. **PWA 아이콘** — placeholder 경로만 설정. 실제 png 파일 필요
8. **Shadcn/ui** — CLAUDE.md 스펙에 있지만 현재 커스텀 Tailwind 사용
9. **OAuth 인증** — 현재 dev quick login. `authStore.login()` 호출만 교체하면 됨

---

## 18. 환경 실행

```bash
# 전체 자동 (PostgreSQL + 백엔드 + 프론트엔드)
bash run_web.sh

# 수동 실행
sudo service postgresql start                    # WSL2 필수
cd backend && npx tsx src/index.ts               # http://localhost:4000
cd frontend && npx vite                          # http://localhost:5173

# DB 리셋
cd backend && npx prisma migrate reset           # 스키마 재생성 + 시드

# DB GUI
cd backend && npx prisma studio                  # http://localhost:5555
```

### PostgreSQL 접속 정보
```
Host: localhost:5432
Database: artlink
User: artlink
Password: artlink_dev_password
```

### 개발 계정
| ID | 이름 | 역할 | 이메일 |
|----|------|------|--------|
| 1 | Artist 1 | ARTIST | artist1@artlink.com |
| 2 | Artist 2 | ARTIST | artist2@artlink.com |
| 3 | Gallery Owner | GALLERY | gallery@artlink.com |
| 4 | Admin | ADMIN | admin@artlink.com |

---

## 19. 과거 배포 장애 기록

### [2026-03-06] 새 필드 추가 후 Render에 데이터 반영 안 됨
- **증상**: 코드 배포 성공(Live), 새 컬럼(instagramUrl, deadlineStart 등) 전부 `null`
- **원인**: `seed.ts`의 upsert에 `update: {}`(빈 객체). Render DB는 유지되므로 기존 row에 create가 아닌 update가 실행됨 → 빈 객체라 아무것도 갱신 안 됨
- **왜 로컬에서 못 잡았나**: 로컬은 `prisma migrate reset`으로 DB를 날린 뒤 create 경로로 실행되어 항상 정상
- **해결**: upsert의 `update` 블록에 새 필드 값을 명시적으로 포함
- **재발 방지 규칙**: **스키마에 새 필드를 추가할 때마다 seed.ts의 해당 upsert `update` 블록에도 반드시 해당 필드를 추가할 것**

---

## 20. 절대 지켜야 할 제약사항

1. **Prisma v5만 사용** — v7은 `datasource url` 제거로 인한 breaking change
2. **Tailwind v4** — `@import "tailwindcss"` 문법 (구 `@tailwind` 디렉티브 아님), `@tailwindcss/vite` 플러그인
3. **architecture.md 업데이트** — 코드 변경시 반드시 갱신 (CLAUDE.md 요구사항)
4. **DB 무결성** — 등록/수정/삭제 시 서버-DB 동기화 보장, cascade delete 활용
5. **승인 거절시 사유 필수** — rejectReason 없으면 400 에러
6. **Admin은 찜 버튼 미표시** — GalleriesPage, GalleryDetailPage, ExhibitionsPage, ExhibitionDetailPage
7. **Hero 슬라이더 타이머** — 수동 조작시 타이머 리셋 후 3초 뒤 재시작
8. **seed.ts upsert `update` 블록** — 스키마에 새 필드 추가 시 seed의 `update: {}`를 방치하면 Render 등 프로덕션 DB에 반영 안 됨. 반드시 update에도 새 필드를 넣을 것
9. **Framer Motion drag+animate 금지** — `drag="x"` + `animate={controls}`는 이중 x 제어 충돌. AnimatePresence+variants 방식 사용
10. **absolute inset-0 오버레이에 pointer-events-none** — 아래 요소의 click 이벤트를 차단하므로 필수
11. **찜 연동은 invalidate만으로 부족** — cross-cache setQueriesData로 즉시 수정해야 stale 깜빡임 방지
12. **ImageLightbox는 부모에서 AnimatePresence로 감싸기** — 컴포넌트 자체는 motion.div만, 부모가 unmount하면 exit 애니메이션 안됨
13. **Show artists 필드** — DB에 JSON string으로 저장 (`JSON.stringify`), API에서 `JSON.parse`로 배열 반환. null 허용
14. **Admin은 Show 찜 버튼도 미표시** — ShowsPage, ShowDetailPage에서 `!isAdmin` 조건
