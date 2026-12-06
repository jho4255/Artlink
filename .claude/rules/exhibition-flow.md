---
paths:
  - "backend/src/routes/exhibition.ts"
  - "backend/src/routes/operation.ts"
  - "backend/src/routes/approval.ts"
  - "backend/src/lib/exhibition*"
  - "backend/src/lib/applicationWindow.ts"
  - "backend/src/lib/selectionDeadline.ts"
  - "backend/src/lib/inviteCode.ts"
  - "backend/src/lib/capacity.ts"
  - "backend/src/lib/flowNotify.ts"
  - "backend/src/lib/deletion.ts"
  - "backend/src/lib/submission*"
  - "backend/src/lib/settlement*"
  - "backend/src/lib/guestArtists.ts"
  - "backend/src/lib/openCalls.ts"
  - "backend/src/lib/terms.ts"
  - "backend/src/lib/regions.ts"
  - "backend/src/lib/notifyLinks.ts"
  - "backend/src/lib/applicationStats.ts"
  - "frontend/src/components/workspace/**"
  - "frontend/src/components/flow/**"
  - "frontend/src/components/operation/**"
  - "frontend/src/components/exhibition/**"
  - "frontend/src/components/exhibition-form/**"
  - "frontend/src/components/shared/ApplicantManager.tsx"
  - "frontend/src/components/shared/SchedulePicker.tsx"
  - "frontend/src/components/shared/CapacityPicker.tsx"
  - "frontend/src/components/shared/ExhibitionScopePicker.tsx"
  - "frontend/src/lib/flowLabels.ts"
  - "frontend/src/lib/applicationWindow.ts"
  - "frontend/src/lib/scheduleCalendar.ts"
  - "frontend/src/lib/settlement.ts"
  - "frontend/src/lib/submissionChecklist.ts"
  - "frontend/src/lib/operationLinks.ts"
  - "frontend/src/lib/myExhibitions.ts"
  - "frontend/src/lib/exhibitionHost.ts"
  - "frontend/src/lib/inviteCode.ts"
  - "frontend/src/lib/guestArtists.ts"
  - "frontend/src/lib/formDraft.ts"
  - "frontend/src/lib/authStash.ts"
  - "frontend/src/hooks/useLifecycle.tsx"
  - "frontend/src/hooks/useUnsavedChanges.ts"
  - "frontend/src/pages/ApplyPage.tsx"
  - "frontend/src/pages/ExhibitionDetailPage.tsx"
  - "frontend/src/pages/OperationPage.tsx"
  - "frontend/src/pages/JoinExhibitionPage.tsx"
  - "scratchpad/flow-review-2026-11/**"
  - "scratchpad/application-edit-2026-11/**"
  - "scratchpad/guest-artist-2026-11/**"
  - "e2e/lib/helpers.ts"
---

# 공모 흐름(등록·지원·선정·운영·정산)

> CLAUDE.md 에서 문장 그대로 옮긴 규칙이다(2026-12-06, 번호는 그대로). 공모·지원·선정·출품 자료·운영·정산 서버/화면을 만질 때 먼저 읽을 것.

26. **정산 재확인은 `lib/settlementFingerprint.ts` 로만 판정** — 작가가 응답할 때 본 금액을 `SettlementApproval.snapshot` 에 지문으로 남기고, 저장할 때 대조해 **금액이 바뀐 작가만** 재확인 대상으로 되돌린다(그 사람에게만 알림). 지문에 `ArtworkSale.title` 을 넣지 말 것 — 화면 제목은 작가 출품목록에서 오므로, 넣으면 금액이 그대로인데도 멀쩡한 수락이 풀린다. `findMany` 순서를 믿지 말고 반드시 index 정렬 후 생성.
    되돌리면 안 되는 것 둘: ①`PUT /settlement` 에 **요청 중 잠금(403)을 다시 걸지 말 것** — 그러면 한 명을 고치려고 요청 전체를 내려야 하고, 아직 검토 중이던 작가의 화면까지 닫힌다. ②`request/cancel` 에서 **승인 행을 지우지 말 것** — 예전엔 지워서 한 명이 문제를 제기하면 전원이 다시 확인해야 했다(18명 단체전에서 17명이 헛수고).
    요청 중 수정이 열려 있으므로 `respond` 의 **지문 대조(409)는 필수** — 없으면 작가가 옛 화면을 보고 수락해 **본 적 없는 금액에 동의한 기록**이 남는다. 정산은 돈 문제라 그게 곧 분쟁 근거다.
    **무응답 3일 자동 수락**(`lib/settlementDeadline.ts`)의 기준은 작가별 `askedAt` 이다. PENDING 을 만드는 모든 경로에서 갱신할 것 — 특히 **금액을 고쳤을 때 갱신을 빼먹으면 마감 직전에 금액을 바꿔놓고 자동 통과시키는 게 가능해진다**. ISSUE 는 자동 수락 금지(이의를 낸 사람을 침묵으로 볼 수 없다). 자동 수락 시 `autoApprovedAt` 과 지문을 함께 쓸 것(지문을 빼면 곧바로 '변경됨'으로 잡혀 완료가 막힌다). `askedAt` 이 NULL 인 옛 행은 대상에서 제외 — 안내를 못 받은 사람에게 소급 적용하지 않는다.
    화면에서 **작가에게 보내는 버튼은 입력값을 먼저 저장할 것** — 저장을 안 걸었더니 옛 금액이 그대로 나가고, invalidate 후 refetch 가 입력 중이던 값을 조용히 되돌렸다. 반대로 [정산 완료]·[요청 취소]는 미저장이면 막는다(옛 금액 확정·입력 유실). 미저장 판정은 `frontend/src/lib/settlement.ts` 의 `settlementFormSignature`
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
