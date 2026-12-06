---
paths:
  - "backend/src/routes/chat.ts"
  - "backend/src/routes/chatReport.ts"
  - "backend/src/routes/block.ts"
  - "backend/src/routes/message.ts"
  - "backend/src/routes/report.ts"
  - "backend/src/lib/chat*"
  - "frontend/src/components/chat/**"
  - "frontend/src/pages/MessagesPage.tsx"
  - "frontend/src/hooks/useChatRoom.ts"
  - "frontend/src/hooks/useChatBare.ts"
  - "frontend/src/lib/chat*"
  - "frontend/src/components/homepage/InquirySheet.tsx"
  - "scratchpad/arttalk-renewal/**"
---

# ArtTalk(대화)

> CLAUDE.md 에서 문장 그대로 옮긴 규칙이다(2026-12-06, 번호는 그대로). ArtTalk 서버/화면을 만질 때 먼저 읽을 것.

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

33. **메시지 신고 — 2026-11-19 해결(규칙 87)** — 2026-08-28 대화 개편 뒤로 신고가 화면에서 끊겨 있었다(옛 `routes/report.ts` 는 옛 `Message` 만 받았고
    말풍선에 신고 버튼이 없었다). 지금은 ArtTalk 신고(`POST /chats/:id/report` → `ChatReport`, 관리자 `GET/PATCH /chat-reports`)가 따로 있고,
    옛 쪽지 신고 라우트·[신고 관리]의 옛 구역(`ReportManageSection`)은 화면에서 뗐다(라우트·표는 남아 있다 — 화면은 `/reports` 를 부르지 않는다, `retiredApis.test.ts`).
    e2e `04-report-moderation.spec.ts` 가 말풍선 → 신고 → 관리자 처리까지 본다.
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
        [+] 사진(여러 장)·동영상·파일 · 사진 붙여넣기(Word·한글에서 복사한 글은 그림이 같이 와도 글로 — `lib/pasteKind.ts`, 2026-12-06).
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
