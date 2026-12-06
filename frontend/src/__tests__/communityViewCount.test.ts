/**
 * 커뮤니티 조회수 — 글 화면을 열 때마다 한 번(2026-12-06 사용자 요청: 비회원도 · 같은 회원이 다시 열어도 센다).
 * 서버는 `POST /community/:id/view` 에서만 센다(상세 GET 은 안 센다 — backend community.test.ts).
 * 이 파일은 화면이 그 요청을 **열 때 한 번** 보내는지 소스로 지킨다(실제 흐름은 e2e 36).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = readFileSync(join(__dirname, '..', 'pages', 'CommunityPostPage.tsx'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('커뮤니티 글 화면 — 조회수', () => {
  it('글이 열리면 POST /community/:id/view 를 보낸다', () => {
    expect(src).toMatch(/api\.post\(`\/community\/\$\{id\}\/view`\)/);
  });

  it('같은 화면에서 한 번만(좋아요·댓글로 글을 다시 받아도 다시 보내지 않는다) — 글 번호를 ref 로 기억한다', () => {
    const effect = src.slice(src.indexOf('viewedId.current === id'), src.indexOf('/view`)'));
    expect(effect).toContain('viewedId.current = id');
    expect(src).toMatch(/\[id, postReady, queryClient\]/);
  });

  it('상세 GET 의 queryFn 에 조회 요청을 얹지 않는다', () => {
    const q = src.slice(src.indexOf("queryKey: ['community', 'post', id]"), src.indexOf('retry: false'));
    expect(q).not.toContain('/view');
  });
});
