/**
 * 커뮤니티 시리즈(2026-12-07, 규칙 94) — 글쓴이가 자기 글을 묶는다. 서버 규칙은 backend `community-series.test.ts`, 실제 흐름은 e2e `93`.
 * 여기는 화면 도우미(번호·순서·목차 접기·날짜)와 소스 가드:
 * - 한도가 서버와 같다 · 커뮤니티 목록 위에 시리즈를 늘어놓지 않는다(사용자: "시리즈가 몇 개가 될지 모르잖아")
 * - 글쓰기 화면: 자동 저장 서명에 시리즈가 든다 · 익명이면 시리즈 없음 · 고치는 글은 바꿨을 때만 보낸다 · 고르기 창이 글쓰기 화면(z-[60]) 위에 뜬다
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SERIES_LIMITS, episodeNo, moveItem, seriesDate, seriesLabelText, visibleEpisodes } from '@/lib/postSeries';
import { contentSig } from '@/components/post-editor/postBackup';

const read = (...p: string[]) => readFileSync(join(__dirname, '..', ...p), 'utf8');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('시리즈 도우미', () => {
  it('한도는 서버 SERIES_LIMITS 와 같다', () => {
    const server = readFileSync(join(__dirname, '..', '..', '..', 'backend', 'src', 'lib', 'postSeries.ts'), 'utf8');
    for (const [k, v] of Object.entries(SERIES_LIMITS)) {
      expect(server).toMatch(new RegExp(`${k}:\\s*${v}\\b`));
    }
  });

  it('번호·이름표', () => {
    expect(episodeNo(1)).toBe('01');
    expect(episodeNo(12)).toBe('12');
    expect(episodeNo(105)).toBe('105');
    expect(seriesLabelText({ title: '물의 기억', index: 3 })).toBe('물의 기억 · 3편');
  });

  it('순서 바꾸기 — 끝에서 더 못 가면 그대로(같은 배열)', () => {
    const l = [1, 2, 3];
    expect(moveItem(l, 1, -1)).toEqual([2, 1, 3]);
    expect(moveItem(l, 1, 1)).toEqual([1, 3, 2]);
    expect(moveItem(l, 0, -1)).toBe(l);
    expect(moveItem(l, 2, 1)).toBe(l);
    expect(l).toEqual([1, 2, 3]);   // 원본은 안 바뀐다
  });

  it('글 화면 목차 — 7편까지는 다, 넘으면 지금 편 앞뒤 둘씩(끝에서는 안쪽으로 채운다)', () => {
    expect(visibleEpisodes(7, 3)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(visibleEpisodes(9, 4)).toEqual([2, 3, 4, 5, 6]);
    expect(visibleEpisodes(9, 0)).toEqual([0, 1, 2, 3, 4]);
    expect(visibleEpisodes(9, 8)).toEqual([4, 5, 6, 7, 8]);
    expect(visibleEpisodes(9, 1)).toEqual([0, 1, 2, 3, 4]);
  });

  it('날짜는 한국 날짜 — UTC 로는 전날 밤이어도 한국 아침이면 그날(규칙 14) · 올해가 아니면 연도', () => {
    const now = new Date('2026-12-07T03:00:00Z');
    expect(seriesDate('2026-12-03T16:30:00Z', now)).toBe('12.04');
    expect(seriesDate('2025-11-20T03:00:00Z', now)).toBe('2025.11.20');
    expect(seriesDate('nope', now)).toBe('');
  });
});

describe('소스 가드', () => {
  it('커뮤니티 목록 화면은 시리즈 목록을 받지 않는다 — 시리즈는 카드의 한 줄과 글 화면으로만', () => {
    const page = strip(read('pages', 'CommunityPage.tsx'));
    expect(page).not.toMatch(/community\/series/);
    expect(page).not.toMatch(/community-series/);
  });

  it('시리즈 페이지 라우트가 있다(글 상세보다 구체적인 주소)', () => {
    const app = strip(read('App.tsx'));
    expect(app).toMatch(/path="\/community\/series\/:id"/);
  });

  it('자동 저장 서명에 시리즈가 든다 — 시리즈만 바꿔도 저장된다', () => {
    const base = { title: '제목', doc: { type: 'doc', content: [] } as never, categoryId: 1, anonymous: false };
    expect(contentSig({ ...base, seriesId: 3 })).not.toBe(contentSig({ ...base, seriesId: null }));
    // 옛 보관본(시리즈 칸 없음)은 '시리즈 없음'과 같다
    expect(contentSig(base)).toBe(contentSig({ ...base, seriesId: null }));
  });

  it('글쓰기 화면 — 익명이면 시리즈 없이 · 고치는 글은 시리즈를 바꿨을 때만 보낸다', () => {
    const ed = strip(read('components', 'post-editor', 'PostEditor.tsx'));
    expect(ed).toMatch(/const series = anon \? null : seriesRef\.current/);
    expect(ed).toMatch(/!postId \|\| seriesTouched\.current \? \{ seriesId: series \}/);
    // 익명을 켜면 시리즈를 비운다
    expect(ed).toMatch(/e\.target\.checked && seriesId != null\) \{ setSeriesId\(null\)/);
    // 자동 저장 내용·변경 감지에 시리즈
    expect(ed).toMatch(/seriesId: seriesRef\.current,/);
    expect(ed).toMatch(/\[title, categoryId, anonymous, seriesId, editor, scheduleChange\]/);
  });

  it('시리즈 고르기 창은 글쓰기 화면(z-[60]) 위 층(z-[90]) — 낮추면 글쓰기 화면 뒤에 깔려 눌리지 않는다', () => {
    const dlg = strip(read('components', 'post', 'SeriesDialog.tsx'));
    expect(dlg).toMatch(/fixed inset-0 z-\[90\]/);
    const ed = read('components', 'post-editor', 'PostEditor.tsx');
    expect(ed).toMatch(/fixed left-0 top-0 z-\[60\]/);
  });

  it('글 화면 — [시리즈] 단추는 내 실명 글에만 · 바꾸면 커뮤니티·시리즈 캐시를 다시 받는다', () => {
    const post = strip(read('pages', 'CommunityPostPage.tsx'));
    expect(post).toMatch(/a\.mine && !a\.anonymous && \(\s*<button[\s\S]{0,80}?setSeriesOpen\(true\)/);
    expect(post).toMatch(/api\.patch<\{ series: SeriesLabel \| null \}>\(`\/community\/\$\{post\.id\}\/series`/);
    expect(post).toMatch(/invalidateQueries\(\{ queryKey: \['community-series'\] \}\)/);
  });
});
