/**
 * 글의 '읽는 시간'(N분)은 화면에 싣지 않는다 (2026-12-11, 사용자: "그걸 왜 적어놨어.. 예상시간을... 빨리 지워서 배포해").
 * 홈 칼럼 칸의 '글쓴이 · 8분'이 '8분 전'이나 '8분(사람 수)'으로 읽혔다. 글 화면 위 · 목록 카드 · 홈 칼럼 칸 · 글 아래 다른 글 · 시리즈
 * 다섯 곳에서 뺐다. 서버 응답의 `readingMinutes` 는 남아 있다 — 화면 코드가 그 값을 다시 읽기 시작하면 여기서 잡는다.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { join, resolve } from 'path';

const ROOT = resolve(__dirname, '..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : sources(p);
    return /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

describe('읽는 시간은 화면에 없다', () => {
  it('★ 화면 코드가 readingMinutes 를 읽지 않는다', () => {
    const files = sources(ROOT);
    expect(files.length).toBeGreaterThan(100);
    const hits = files.filter((f) => readFileSync(f, 'utf8').includes('readingMinutes')).map((f) => f.slice(ROOT.length + 1));
    expect(hits).toEqual([]);
  });
});
