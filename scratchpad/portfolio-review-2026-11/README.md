# 포트폴리오 제작 — 리뷰 · 목업 · 구현 점검 (2026-11-30)

리뷰·목업(비공개 캔버스): https://claude.ai/artifact/YEVUkUyGmGc1JDXskY37TE — `canvas/project/*.dc.html`.
규칙은 CLAUDE.md 「93」(결과물·제작 화면) · 「62」(제작 화면) · 「54」(지면).

⚠️ `out*/ real/ assets/ png/` 은 git 제외 — 실제 작가 사진이 든 렌더다. 공유하지 말 것.
⚠️ 실제 작가 데이터는 **로그인 없이 공개 홈페이지 API** 로만 읽는다(5173 → 4000 이 실서버 복제본일 때). 쓰지 않는다.

| 무엇 | 어떻게 |
|---|---|
| 지면 전수 점검(넘침·겹침·비율·쪽번호·설명 누락·빈 쪽) — 작가 75명 × (디자인 7 + 손배치 7) × 용지 3 | `node audit.mjs all` (auto · manual · 용지 · uid 로 좁힐 수 있다) |
| 같은 점검을 **사파리 엔진**으로(파일은 보는 브라우저가 그린다) | `ENGINE=webkit node audit.mjs all` |
| 두 엔진의 글 줄 수·자리 대조 | `node engines.mjs [용지,…] [uid,…]` |
| 한 권을 통째로 펼쳐 보기(사진까지) → real/ | `node books.mjs <uid\|demo:id> <default\|saved\|디자인키\|json>` · 여러 권 `-f jobs.mjs` |
| 글자 폭 표가 실제 크롬과 맞는가 | `node metrics-check.mjs` |
| 글꼴 폭을 다시 재기(프리셋을 더했을 때) | `node measure-fonts.mjs && python3 gen-metrics.py` → `lib/portfolioMetrics.ts` TABLES |
| 미리보기 ↔ PDF 의 글자 자리 | `node preview-vs-pdf.cjs [email]` (5183 · 4001 데모) |
| 처음 디자인(추천 첫째)이 작가마다 무엇이 되는가 | `node recs.mjs` |
| 제작 화면 스크린샷(여섯 화면) | `node screens-new.cjs [pc,xl,lg,tablet,iphone,se]` |
| 실제로 내려받은 PDF ↔ 미리보기 픽셀 비교(디자인 여섯 포함) | `API=http://localhost:4001/api APP=http://localhost:5183 EMAIL=intro-sample@artlink.test node ../pf/download-check.mjs && python3 ../pf/download-check.py` |
| 제작 화면의 가림·눌림·넘침(크롬 + 사파리 엔진 × 8화면) | `BASE=http://localhost:5183 API=http://localhost:4001/api node ../portfolio-maker/walk.js` |

리뷰 때 쓴 것(지금 코드가 아니라 **고치기 전** 을 잰 것): `before.mjs` · `census.mjs` · `covers.mjs` · `desc-drop.mjs` · `overflow.mjs` · `golden.py` · `after.mjs`(목업의 조판).
