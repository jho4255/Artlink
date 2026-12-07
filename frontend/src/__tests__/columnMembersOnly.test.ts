/**
 * 칼럼 '회원만 읽기'(2026-12-07, 규칙 95) — 비회원은 [칼럼] 탭 글의 앞부분만. 자르는 건 서버(backend `column-members-only.test.ts`),
 * 실제 흐름은 e2e `94-column-members-only`. 여기는 화면 도우미(돌아올 주소·이어 읽을 자리)와 소스 가드:
 * - 벽의 세 길(카카오·이메일 가입·로그인)이 모두 떠나기 전에 돌아올 곳을 적는다 · 설명 문구가 없다(사용자가 '남은 분량' 줄을 뺐다)
 * - 글 화면: 앞부분이면 끝을 흐리게(누르는 걸 막지 않게) · 벽 · 댓글 칸 없음 · 로그인하면 전문을 다시 받는다 · 돌아오면 끊긴 자리로
 * - 개발자 도구: 칼럼 스위치가 columnMembersOnly 를 보낸다 · '임시 도구' 안내는 되돌리기 카드 안
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { continueHref, continueTarget, readContinue } from '@/lib/postPreview';

const src = (rel: string) => readFileSync(resolve(__dirname, '..', rel), 'utf8');

describe('돌아올 주소 · 이어 읽을 자리', () => {
  it('★ continueHref ↔ readContinue', () => {
    expect(continueHref(12, 5)).toBe('/community/12?from=5');
    expect(readContinue(new URLSearchParams('from=5'))).toBe(5);
    expect(readContinue(new URLSearchParams(''))).toBeNull();
    for (const bad of ['0', '-1', '2.5', 'x', '']) expect(readContinue(new URLSearchParams(`from=${bad}`))).toBeNull();
  });

  it('★ 이어 읽을 자리 = 본문(.post-body)의 n 번째 자식 · 없으면 null', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div class="post-body"><p>1</p><figure>2</figure><h2>3</h2><p id="t">4</p></div>';
    expect(continueTarget(root, 3)?.id).toBe('t');
    expect(continueTarget(root, 9)).toBeNull();
    expect(continueTarget(null, 1)).toBeNull();
  });
});

describe('소스 가드', () => {
  const wall = src('components/post/MembersWall.tsx');
  const page = src('pages/CommunityPostPage.tsx');
  const my = src('pages/MyPage.tsx');

  it('★ 벽 — 세 길 모두 떠나기 전에 돌아올 곳을 적는다 · 설명 문구 없음', () => {
    expect(wall).toMatch(/<KakaoLoginButton[^>]*onStart=\{remember\}/);
    expect(wall).toMatch(/to="\/signup\/email"\s+onClick=\{remember\}/);
    expect(wall).toMatch(/to="\/login" onClick=\{remember\}/);
    expect(wall).toMatch(/setPostLoginRedirect\(returnTo\)/);
    expect(wall).toContain('가입하고 이어서 읽기');
    // 주석(왜 뺐는지)은 빼고 화면에 나가는 것만 본다
    expect(wall.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/남은 분량|사진 \d+장/);
  });

  it('★ 글 화면 — 흐림은 누르는 걸 막지 않는다 · 벽은 이어 읽을 자리를 단 주소로 · 앞부분이면 댓글 칸이 없다', () => {
    expect(page).toMatch(/data-preview-fade className="pointer-events-none/);
    expect(page).toMatch(/<MembersWall returnTo=\{continueHref\(post\.id, post\.preview\.from\)\}/);
    expect(page).toMatch(/\{!post\.preview && \(\s*<section id="comments"/);
  });

  it('★ 앞부분을 받아 둔 채 로그인하면 전문을 다시 받는다 · 돌아오면 끊긴 자리로 가고 ?from 을 뗀다', () => {
    expect(page).toMatch(/if \(isAuthenticated && previewed\) void queryClient\.invalidateQueries\(\{ queryKey: \['community', 'post', id\] \}\)/);
    expect(page).toMatch(/continueTarget\(document\.querySelector\('\[data-post-body\]'\), wantFrom\)/);
    expect(page).toMatch(/p\.delete\('from'\)/);
  });

  it('★ 개발자 도구 — 칼럼 스위치는 columnMembersOnly 를 보낸다 · 칼럼 탭이 없으면 켤 수 없다', () => {
    expect(my).toMatch(/toggleMutation\.mutate\(\{ columnMembersOnly: !columnOn \}\)/);
    expect(my).toMatch(/disabled=\{toggleMutation\.isPending \|\| \(!columnOn && !columnTab\)\}/);
    // '임시 도구' 안내는 되돌리기 카드 안 — 칼럼 카드보다 앞, 되돌리기 제목과 같은 카드
    const dev = my.slice(my.indexOf('function DevToolsSection'), my.indexOf('// ===== 전용 등록 화면'));
    expect(dev.indexOf('개발/운영 지원용 임시 도구')).toBeLessThan(dev.indexOf('수락 상태 되돌리기 허용</p>'));
    expect(dev.indexOf('개발/운영 지원용 임시 도구')).toBeGreaterThan(dev.indexOf('<div className="border border-gray-200 rounded-2xl p-5">'));
  });
});
