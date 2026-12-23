---
paths:
  - "mobile/**"
  - "infra/cloudflare/**"
  - "backend/src/routes/auth.ts"
  - "backend/src/routes/push.ts"
  - "backend/src/routes/upload.ts"
  - "backend/src/lib/mailer.ts"
  - "backend/src/lib/emailCode.ts"
  - "backend/src/lib/loginThrottle.ts"
  - "backend/src/lib/clientIp.ts"
  - "backend/src/lib/jwt.ts"
  - "backend/src/lib/push.ts"
  - "backend/src/lib/kakaoHttp.ts"
  - "backend/src/lib/assetLinks.ts"
  - "backend/src/lib/exhibitionAttachments.ts"
  - "frontend/src/lib/attachments.ts"
  - "frontend/src/lib/native.ts"
  - "frontend/src/lib/pushBanner.ts"
  - "frontend/src/lib/popupHold.ts"
  - "frontend/src/lib/oauthState.ts"
  - "frontend/src/lib/kakaoLogin.ts"
  - "frontend/src/lib/signupRole.ts"
  - "frontend/src/lib/emailAuth.ts"
  - "frontend/src/lib/scrollToTarget.ts"
  - "frontend/src/pages/LoginPage.tsx"
  - "frontend/src/pages/SignupPage.tsx"
  - "frontend/src/pages/EmailSignupPage.tsx"
  - "frontend/src/pages/PasswordResetPage.tsx"
  - "frontend/src/pages/AuthCallbackPage.tsx"
  - "frontend/src/components/shared/SignupConsent.tsx"
  - "frontend/src/components/shared/KakaoLoginButton.tsx"
  - "frontend/src/components/shared/PushBanner.tsx"
  - "scratchpad/oauth-newtab/**"
---

# 가입·로그인·메일 · 안드로이드 앱 · 카카오

> CLAUDE.md 에서 문장 그대로 옮긴 규칙이다(2026-12-06, 번호는 그대로). 로그인/가입·메일·앱(mobile/)·푸시·카카오 API 를 만질 때 먼저 읽을 것.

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

100. **iOS 앱 — 안드로이드 앱(규칙 79)과 같은 껍데기** (2026-11-12, `mobile/ios/`. 맥 + Xcode 필요 — 시뮬레이터 `bash mobile/scripts/sim.sh dev`)
    - **웹 코드는 하나다.** `lib/native.ts` 가 두 앱에서 그대로 돈다(내려받기 → 공유 창 · 링크 공유 · 앱 링크 · 푸시 · 앱 카카오 로그인). 갈라야 하면 `nativePlatform()`('android'|'ios') —
      기기 토큰 등록(`PUT /push/tokens` 의 platform)이 이걸 쓴다. `ArtLinkShell` 의 **메서드 이름·돌려주는 값은 두 플랫폼이 같아야 한다**(`native.test.ts` 가 Java·Swift 소스를 대조).
      ⚠️ `info().versionCode` 는 플랫폼마다 따로 간다 — 새 네이티브 기능을 가를 땐 플랫폼과 함께 볼 것.
    - **패키지**: Capacitor 는 SPM(CocoaPods 없음). `CapApp-SPM/Package.swift` 는 `cap sync` 가 다시 쓴다 — 손대지 말 것. 카카오 SDK(2.30.0)·Firebase(13.1.1)는
      **Xcode 프로젝트(`project.pbxproj`)에 직접** 걸었다(판 고정). 앱 전용 코드는 `ios/App/App/` 의 네 파일: `ArtLinkShellPlugin.swift` · `ShellViewController.swift` · `AppDelegate.swift` · `SceneDelegate.swift`.
    - ⚠️⚠️ **웹 화면은 안전 영역 안에만 놓는다**(`ShellContainerViewController`) — Capacitor 기본은 WKWebView 를 화면 전체에 깔아 사이트 상단바가 시계·다이내믹 아일랜드 밑에,
      하단 탭바가 홈 막대에 겹쳤다(시뮬레이터 실측). 사이트는 `viewport-fit=cover` 가 아니라 `env(safe-area-inset-*)` 가 0 이다. 웹(상단바 + `sticky top-16` 탭 줄들)을 고치면
      브라우저 사용자에게도 가므로 **앱이 자리를 비운다**(비운 자리는 흰색). `capacitor.config` 의 `ios.contentInset` 으로 풀지 말 것 — 내용이 상태표시줄 밑으로 비쳐 스크롤된다.
    - **뒤로가기** = 왼쪽 끝에서 미는 동작(`allowsBackForwardNavigationGestures`, `ShellViewController.capacitorDidLoad`). 안드로이드의 `backButton` 이벤트는 오지 않는다 —
      떠 있는 창은 그 창의 닫기 버튼으로 닫는다(밀면 창이 아니라 화면이 넘어간다).
    - **내려받기**: `<a download>`·같은 서버의 `/uploads/` 파일은 `shouldOverrideLoad` 가 사파리로 넘긴다(WKWebView 안에서 PDF 가 열리면 돌아올 길이 없다). 새 창(`target=_blank`)·바깥 주소는 Capacitor 가 원래 시스템으로 보낸다.
      ⚠️ 안드로이드의 '바깥 사이트 HTTP 오류 페이지는 가리지 않는다' · `intent://` 처리는 iOS 에 없다 — Capacitor iOS 는 HTTP 오류로 화면을 바꾸지 않고(연결 실패만 offline.html), iOS 에는 intent 주소가 없다.
    - **푸시**: 서버는 그대로 FCM 한 길. `AppDelegate` 가 APNs 토큰을 **FCM 토큰으로 바꿔** Capacitor 푸시 플러그인에 넘긴다(웹은 안드로이드와 같은 'registration' 이벤트를 받는다).
      `GoogleService-Info.plist` 는 커밋하지 않는다(`mobile/.gitignore`) — `ios/App/App/` 에 두면 빌드 단계 'Copy GoogleService-Info.plist' 가 앱에 넣고, 없으면 `FirebaseApp.configure()` 를 부르지 않아
      `info().push=false`(웹이 등록을 건너뛴다). ⚠️ 파일 없이 configure 하면 앱이 죽는다. 서버 `buildMessage` 는 `apns` 블록(소리 · `apns-collapse-id`/thread = 안드로이드 tag 의 짝, 64바이트 넘으면 싣지 않음)을 함께 보낸다.
      알림 채널은 iOS 에 없다(`createChannel` 은 실패하고 무시된다). 앱을 보고 있을 때는 안드로이드처럼 시스템 알림 대신 웹 배너(`presentationOptions` 를 넣지 말 것).
      ⚠️ 실제 수신에는 Firebase 콘솔에 **iOS 앱 등록 + APNs 인증 키(.p8) 올리기**가 필요하다 — 아직 안 했다(2026-11-12 기준 푸시 미검증).
    - **카카오 로그인**: 카카오 iOS SDK — 카카오톡 → 없거나 실패하면 카카오 계정 화면(시스템 인증 시트). 돌아오는 주소 `kakao<네이티브 앱 키>://oauth` 는 `SceneDelegate` 가 SDK 에 넘긴다(웹 `appUrlOpen` 으로 보내지 않는다).
      키는 빌드 설정 `KAKAO_NATIVE_APP_KEY`(Debug·Release 두 곳 — 테스트가 둘이 같은지 대조) → Info.plist 가 URL 스킴을 만든다.
      ⚠️ **iOS 키는 안드로이드 키와 다르다**(2026-12-23) — 카카오 콘솔 '플랫폼 키'가 플랫폼마다 네이티브 앱 키를 따로 주고, 번들 ID 는 iOS 키(`db2075d7…`)에만 등록돼 있다. 같은 카카오 앱이라 서버는 그대로다. 안드로이드 키(`bafdd1b8…`)로 맞추면 iOS 로그인이 죽는다. 서버 쪽(`/auth/kakao/native`, `KAKAO_APP_ID`)은 그대로.
      카카오 콘솔 iOS 플랫폼(번들 ID `cc.artlink.app`) 등록 완료 — 2026-12-23 실제 iPhone 에서 카카오 로그인 끝까지 확인.
    - **유니버설 링크**: `App.entitlements` 의 `applinks:artlink.cc` + 서버 `/.well-known/apple-app-site-association`(`lib/assetLinks.ts appleAppSiteAssociationJson`, 환경 변수 **`APPLE_TEAM_ID`** — 없으면 404).
      경로(`APP_LINK_PATHS`)는 안드로이드 매니페스트와 **같은 목록**이어야 한다(백엔드 테스트가 대조) — 규칙 79 의 '/' 전체로 열지 말 것이 그대로 적용된다.
    - **비밀번호 자동 채우기(Face ID)**(2026-11-24 사용자 결정: Face ID 는 넣고 **애플 로그인은 넣지 않는다**) — 우리가 만든 생체 인증 코드는 없다. iOS 의 iCloud 키체인이
      이메일 로그인 칸에 artlink.cc 로 저장된 비밀번호를 Face ID 확인 뒤 채운다. 필요한 건 짝 둘: `App.entitlements` 의 `webcredentials:artlink.cc` + AASA 의 `webcredentials`(같은 `APPLE_TEAM_ID`).
      칸 표시가 맞아야 iOS 가 알아본다 — 로그인 `username`·`current-password`, 가입·재설정(`EmailVerifyField`) `username`·`new-password`, 인증번호 `one-time-code`. ⚠️ 이메일 칸을 `email` 로 되돌리지 말 것(새 비밀번호를 그 계정으로 묶지 않는다).
      ⚠️ `LocalAuthentication`(앱 잠금)을 넣게 되면 Info.plist 에 `NSFaceIDUsageDescription` 필수 — 없으면 앱이 죽는다.
    - 밝은 화면 고정(`UIUserInterfaceStyle=Light`) · 사진/카메라/마이크 사용 설명(파일 올리기 칸이 카메라를 열 때 없으면 앱이 죽는다) · `NSAllowsLocalNetworking`(개발 서버 http://localhost) · 수출 규정 `ITSAppUsesNonExemptEncryption=false`.
    - 시뮬레이터 실측(2026-11-12, iPhone 18 Pro Max · 로컬 개발 서버): 첫 화면 · 위아래 안전 영역 · 개발자 로그인 · [카카오로 로그인] → 플러그인 → 카카오 인증 시트 → 취소(조용히 멈춤) · 왼쪽 끝 밀기로 이전 화면.
      **확인하지 못한 것**: 푸시 수신(Firebase iOS 설정 없음) · 유니버설 링크(팀 ID·서버 배포 필요) · 파일 공유 창 · 실기기.
    - 출시 전 할 일(사용자): Apple 개발자 계정 · Xcode 에서 팀 선택(서명) · Firebase iOS 앱 + APNs 키 · 카카오 콘솔 iOS 플랫폼 · Render `APPLE_TEAM_ID` · 개인정보처리방침의 앱 알림 문구에 iOS(APNs) 반영 여부 검토.
    - 회귀: frontend `native.test.ts`「iOS 앱」(6) · backend `asset-links.test.ts`(유니버설 링크 4) · `push.test.ts`(apns · ios 토큰 2).
    - 서명 팀(2026-12-23) — 애플 개발자 조직 계정 `Art Link Co., Ltd.`, 팀 ID `23R7MYQTQK`(비밀 아님) → `project.pbxproj` 의 `DEVELOPMENT_TEAM`(Debug·Release). Render `APPLE_TEAM_ID` 도 같은 값.
    - **시작 화면은 앱이 그린다**(2026-12-23 사용자 요청 "로딩 화면 개선", `ShellViewController.swift LaunchOverlayView`) — Capacitor 시작 화면은 iOS 에서 끈다(`instanceDescriptor` 가 `launchShowDuration` 0 — 설정 파일은 안드로이드와 같이 써서 여기서만).
      예전엔 로고가 3초 뒤 사라지고 사이트가 그려질 때까지 **빈 흰 화면**이 이어졌고, 그 화면이 안전 영역 안 뷰에 붙어 로고가 상태표시줄 높이만큼 내려앉았다.
      지금은 LaunchScreen.storyboard 와 같은 그림·같은 자리(화면 전체)의 로고 + 가는 진행 줄(0.5초 안에 뜨면 안 보인다 · `estimatedProgress`) → 웹에 내용이 **그려진 뒤**(#root 높이 · 0.12초마다 물음) 흐려지며 걷힌다.
      ⚠️ 못 그려도 10초 뒤엔 무조건 걷는다(`maxWait`) · 웹 코드는 그대로다(`SplashScreen.hide()` 는 iOS 에서 아무 일도 안 한다) · 로고 그림(`Splash`)을 바꾸면 진행 줄 자리(`layoutSubviews` 의 0.0775)도 볼 것. 안드로이드는 예전 그대로다.
    - **입력 칸 자동 확대를 끈다**(2026-12-23 실기기 — 이메일 칸을 누르면 확대된 채 돌아오지 않았다, `ShellViewController.webViewConfiguration`). iOS 는 글자가 16px 보다 작은 칸에 커서가 가면 저절로 확대하는데,
      앱은 손가락 확대가 꺼져 있어(Capacitor 기본 `zoomEnabled` false — 안드로이드 앱도 같다) 되돌릴 길이 없었다. 앱이 뷰포트에 `maximum-scale=1` 을 얹고(문서가 끝날 때 넣는 스크립트) `ignoresViewportScaleLimits` 를 켠다.
      ⚠️ 웹 `index.html` 의 뷰포트는 고치지 말 것(브라우저·안드로이드에서는 손가락 확대까지 막는다).
      **손가락 확대는 iOS 앱에서 켰다**(같은 날 사용자 결정 "확대 켜줘" — `instanceDescriptor` 의 `zoomingEnabled`, 포트폴리오 PDF·작품 사진을 키워 본다). 안드로이드 앱은 꺼진 그대로다(`android.zoomEnabled`).
