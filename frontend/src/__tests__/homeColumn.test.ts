/**
 * 홈 칼럼 칸 (2026-12-10, 규칙 96) — PC 는 [ArtStory 반 | 칼럼 반] 한 줄, 휴대폰·앱은 홈 탭 넷째 [칼럼](마감임박 공모 자리).
 * 화면 모양은 E2E(81)·하니스가 보고, 여기서는 되살아나기 쉬운 것을 소스로 막는다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const src = (p: string) => readFileSync(join(__dirname, '..', p), 'utf-8');
/** 주석을 뗀 소스 — 금지어가 주석의 설명에 걸리지 않게 */
const code = (p: string) => src(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

const column = code('components/home/HomeColumn.tsx');
const row = code('components/home/StoryColumnRow.tsx');
const hook = code('components/home/useHomeColumn.ts');
const rail = code('components/story/StoryRail.tsx');

describe('칼럼 칸', () => {
  it('★ 설명 문구가 없다 — 화면 글자는 칼럼 · 전체 보기 · 글 내용뿐(규칙 81·95 와 같은 기준)', () => {
    for (const w of ['필진', '공들', '읽어 보세요', '추천', '이런 글', '읽는 데', '새 칼럼']) expect(column, w).not.toContain(w);
    // JSX 안 한글 글자 조각은 '칼럼' 제목과 '전체 보기'(HomeTabAll 도 같은 글자) 뿐
    const texts = [...column.matchAll(/>([^<>{}]*[가-힣][^<>{}]*)</g)].map((m) => m[1].trim()).filter(Boolean);
    expect(new Set(texts)).toEqual(new Set(['칼럼', '전체 보기']));
  });
  it('★ 사진은 Thumb(목록 썸네일) · 글자 자리에 break-keep 은 늘 overflow-wrap:anywhere 와 짝(규칙 30)', () => {
    expect(column).toMatch(/<Thumb src=\{leadCover\} size="grid"/);
    expect(column).toMatch(/<Thumb src=\{img\} size="list"/);
    expect(column).not.toMatch(/<img /);
    const keeps = column.match(/break-keep/g) ?? [];
    const anys = column.match(/\[overflow-wrap:anywhere\]/g) ?? [];
    expect(keeps.length).toBeGreaterThan(0);
    expect(anys.length).toBe(keeps.length);
  });
  it('★ 비었는지는 그리기 전에 알린다 — 휴대폰 [칼럼] 탭은 글이 있다고 알려 온 뒤에만 생긴다', () => {
    expect(column).toMatch(/useLayoutEffect\(\(\) => \{\s*if \(known\) onEmpty\?\.\(empty\);/);
    // 훅은 early return 위(React #310)
    expect(column.indexOf('useHomeColumn()')).toBeLessThan(column.indexOf('return bare ? null'));
    expect(column.indexOf('useLayoutEffect(')).toBeLessThan(column.indexOf('return bare ? null'));
  });
  it('★ 칼럼 탭을 화면에서 이름으로 찾지 않는다 — 서버가 정한 탭(slug)으로 [전체 보기]', () => {
    for (const f of [column, row, hook]) expect(f).not.toMatch(/name === '칼럼'|=== "칼럼"|'칼럼'\)/);
    expect(column).toMatch(/const all = `\/community\?tab=\$\{data\.tab\.slug\}`/);
  });
  it('★ 캐시 키는 커뮤니티 아래 — 글을 올리거나 고치면 함께 새로 받는다', () => {
    expect(hook).toMatch(/queryKey: \['community', 'home-column'\]/);
    expect(hook).toMatch(/api\.get\('\/community\/column', \{ params: \{ limit: 3 \} \}\)/);
  });
});

describe('PC 줄 — [ArtStory 반 | 칼럼 반]', () => {
  it('★ 줄 폭으로 나눈다(컨테이너 쿼리) — 뷰포트 분기(lg:)가 아니다(로그인하면 사이드바가 224px 을 먹는다)', () => {
    expect(row).toContain('@container/home');
    expect(row).toContain('@4xl/home:grid-cols-2');
    expect(row).toContain('@4xl/home:gap-x-12');
    expect(row).not.toMatch(/\b(lg|xl|md):grid-cols-2/);
  });
  it('★ 칸을 div 로 감싸지 않는다 — 소식 줄이 실패하면(null) 칼럼이 only-child 로 한 줄 전체', () => {
    expect(row).toMatch(/<StoryRail split=\{split\} \/>\s*\{split && <HomeColumn \/>\}/);
    expect(row).toContain('@4xl/home:[&>*:only-child]:col-span-2');
    expect(row).toContain('[&>*]:min-w-0');
  });
  it('★ 받는 동안은 나눠 둔다 · 칼럼이 비면 소식 줄이 한 줄 전체', () => {
    expect(row).toMatch(/const split = isLoading \|\| \(data\?\.posts\.length \?\? 0\) > 0;/);
  });
  it('★ 반쪽 소식 줄은 카드 세 장이 꼭 맞게 · 넘기는 장 수는 보이는 만큼(최대 넷)', () => {
    expect(rail).toContain("CARD_HALF = '@4xl/home:h-auto @4xl/home:w-[calc((100%_-_1.5rem)/3)] @4xl/home:aspect-[3/5]'");
    expect(rail).toMatch(/split \? `\$\{CARD\} \$\{CARD_HALF\}` : CARD/);
    expect(rail).toMatch(/Math\.min\(4, Math\.floor\(/);
    expect(rail).toMatch(/data-rows=\{rows\}/);
  });
});
