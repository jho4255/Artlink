/**
 * 붙여 넣은 것이 '글'인가 '사진'인가 (2026-12-06 사용자 신고 — "Word 에서 복붙하니 사진으로 들어간다")
 *
 * Word·한글·엑셀·파워포인트는 고른 부분을 글(text/html · text/plain)과 함께 **그 부분을 찍은 그림**으로도
 * 클립보드에 올린다 — 크롬은 그 그림을 `clipboardData.files` 의 image/png 로 내준다.
 * 그림 파일이 있다고 곧장 사진으로 넣으면 붙여 넣은 글이 통째로 사진 한 장이 된다.
 *
 * 규칙: 글(text/plain)에 보이는 글자가 있고, HTML 이 왔다면 그 HTML 에도 태그 밖 글자가 있으면 → 글로 넣는다.
 * 브라우저의 [이미지 복사]·캡처 도구는 HTML 이 <img> 하나뿐이거나(글자 없음) 글이 아예 없어서 → 사진.
 * 글로 넣을 때 HTML 안의 <img>(Word 의 file:/// 임시 파일 등)는 각 편집기가 원래대로 빼고 알린다.
 *
 * 커뮤니티 편집기(`components/post-editor/PostEditor.tsx`)와 ArtTalk 입력칸(`components/chat/Composer.tsx`)이 같이 쓴다.
 */

/** HTML 에 태그 밖 글자가 있는가 — 주석·<head>·<style>·<script>·<xml> 은 글이 아니다(Word HTML 이 이것들을 잔뜩 싣는다) */
export function htmlHasText(html: string): boolean {
  const body = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(head|style|script|title|xml)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|&#160;|&#xa0;/gi, ' ');
  return body.trim().length > 0;
}

/** 클립보드에 그림 파일이 같이 있어도 글로 넣어야 하는가 */
export function pastedTextWins(text: string | null | undefined, html: string | null | undefined): boolean {
  if (!text || !text.trim()) return false;
  if (!html) return true;
  return htmlHasText(html);
}

/** DataTransfer 에서 바로 판단한다 — 글이 이기면 사진·동영상 파일은 없는 것으로 본다 */
export function pastedFiles(data: DataTransfer | null | undefined): { images: File[]; videos: File[]; textWins: boolean } {
  const textWins = pastedTextWins(data?.getData('text/plain'), data?.getData('text/html'));
  if (!data || textWins) return { images: [], videos: [], textWins };
  const files = Array.from(data.files ?? []);
  return {
    images: files.filter((f) => f.type.startsWith('image/')),
    videos: files.filter((f) => f.type.startsWith('video/')),
    textWins,
  };
}
