/**
 * 2026-12-06 사용자 신고 둘
 *  ① "커뮤니티 글쓰기에 Word 파일을 그대로 복붙하니까 사진으로 인식된다"
 *     — Word·한글은 글과 함께 '그 부분을 찍은 그림'(image/png)도 클립보드에 올린다. 그림이 있으면 무조건 사진으로 넣던 것이 원인.
 *       같은 처리가 ArtTalk 입력칸에도 있었다. 판단은 lib/pasteKind.ts 하나.
 *  ② "앱·모바일웹 우측 상단 메뉴를 밀면 안 내려가다가 마지막에 내려간다"
 *     — 메뉴가 sticky 상단바 안에서 펼쳐져, 화면보다 길면 밀어도 뒤 페이지만 움직였다. 메뉴 안쪽이 따로 스크롤되게 했다.
 * 브라우저 실측(크롬·사파리 엔진)·에뮬레이터 앱 확인은 세션 기록에 — 이 파일은 규칙과 소스를 지킨다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { htmlHasText, pastedTextWins } from '@/lib/pasteKind';

const SRC = join(__dirname, '..');
const code = (rel: string) => readFileSync(join(SRC, rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/.*$/gm, '$1');

const WORD_HTML = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><style>p.MsoNormal{margin:0}</style>
<!--[if gte mso 9]><xml><w:WordDocument></w:WordDocument></xml><![endif]--></head><body><!--StartFragment-->
<p class=MsoNormal><b>제목</b><o:p></o:p></p><p class=MsoNormal><![if !supportLists]>·<![endif]>둘째 문단<o:p></o:p></p><!--EndFragment--></body></html>`;

describe('붙여넣기 — 글이 같이 오면 글로 넣는다', () => {
  it('Word·한글(글 + 찍은 그림) → 글', () => {
    expect(pastedTextWins('제목\r\n둘째 문단', WORD_HTML)).toBe(true);
  });

  it('엑셀 표 → 글', () => {
    expect(pastedTextWins('a\tb\n1\t2', '<table><tr><td>a</td><td>b</td></tr></table>')).toBe(true);
  });

  it('글만 있고 HTML 이 없다 → 글', () => {
    expect(pastedTextWins('그냥 글', '')).toBe(true);
    expect(pastedTextWins('그냥 글', undefined)).toBe(true);
  });

  it('브라우저 [이미지 복사]·캡처(그림만) → 사진', () => {
    expect(pastedTextWins('', '<html><body><!--StartFragment--><img src="https://x/a.png"><!--EndFragment--></body></html>')).toBe(false);
    expect(pastedTextWins(undefined, undefined)).toBe(false);
    expect(pastedTextWins('   \n', '')).toBe(false);
  });

  it('글자처럼 보이는 주소가 따라와도 HTML 이 그림 하나뿐이면 → 사진', () => {
    expect(pastedTextWins('https://x/a.png', '<img src="https://x/a.png" alt="">')).toBe(false);
  });

  it('HTML 의 태그·주석·<style>·<xml>·&nbsp; 는 글이 아니다', () => {
    expect(htmlHasText('<style>p{color:red}</style><!-- 메모 --><p>&nbsp;</p><xml><o:x>숨은 값</o:x></xml>')).toBe(false);
    expect(htmlHasText('<p>&nbsp;안녕</p>')).toBe(true);
    expect(htmlHasText(WORD_HTML)).toBe(true);
  });

  it('커뮤니티 편집기·ArtTalk 입력칸이 같은 판단을 쓴다(그림 파일을 바로 사진으로 넣지 않는다)', () => {
    for (const f of ['components/post-editor/PostEditor.tsx', 'components/chat/Composer.tsx']) {
      const s = code(f);
      expect(s, f).toContain('pastedFiles(');
      expect(s, f).not.toMatch(/clipboardData\?\.files/);
    }
  });
});

describe('휴대폰 우측 상단 [메뉴] — 메뉴 안쪽이 따로 스크롤된다', () => {
  it('화면 높이 안에 들고 · 넘치면 스크롤 · 끝에 닿아도 뒤 페이지로 넘기지 않는다', () => {
    const s = readFileSync(join(SRC, 'components/layout/Navbar.tsx'), 'utf8');
    const m = s.match(/data-mobile-menu[\s\S]*?className="([^"]+)"/);
    expect(m, '메뉴 안쪽 상자(data-mobile-menu)').toBeTruthy();
    const cls = m![1];
    expect(cls).toMatch(/max-h-\[calc\(100vh-4rem-1px\)\]/);
    expect(cls).toMatch(/max-h-\[calc\(100svh-4rem-1px\)\]/);
    expect(cls).toContain('overflow-y-auto');
    expect(cls).toContain('overscroll-contain');
  });
});
