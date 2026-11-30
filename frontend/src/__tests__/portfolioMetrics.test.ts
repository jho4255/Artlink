/**
 * 글자 폭과 줄바꿈 — `lib/portfolioMetrics.ts` (2026-11-30)
 *
 * 쪽 빌더는 DOM 없는 순수 함수라 글이 몇 줄이 될지 **표로** 센다. 여기가 틀리면 지면(overflow:hidden)에서 글이 조용히 잘리거나,
 * 예전처럼 쪽을 반쯤 채운 채 문장 중간에서 다음 쪽으로 넘어간다. 실제 브라우저와의 대조는 하니스(`scratchpad/portfolio-review-2026-11/metrics-check.mjs`)가 한다.
 */
import { describe, it, expect } from 'vitest';
import { charEm, countLines, faceOfStack, flowText, hasMetrics, proseHeight, textWidth, wrapRanges, type FlowStyle, type MetricFace } from '../lib/portfolioMetrics';
import { FONT_PRESETS } from '../lib/portfolioFormats';

const FACES: MetricFace[] = ['pretendard', 'myeongjo', 'notoSerif', 'gowun', 'plex', 'nanumGothic'];
const st = (px = 16, face: MetricFace = 'pretendard') => ({ face, px });
const lines = (t: string, w: number, s = st()) => wrapRanges(t, s, w).map((r) => t.slice(r.start, r.end));

describe('글꼴 표', () => {
  it('★ 고를 수 있는 글꼴은 전부 표가 있다 — 프리셋을 더하면 표도 잴 것', () => {
    for (const f of FONT_PRESETS) {
      expect(hasMetrics(f.title), `${f.key} 제목 ${f.title}`).toBe(true);
      expect(hasMetrics(f.body), `${f.key} 본문 ${f.body}`).toBe(true);
    }
    expect(hasMetrics("'Comic Sans MS', cursive")).toBe(false);
  });

  it('모르는 글꼴은 가장 넓은 표로 센다(넉넉한 쪽) · 스택의 첫 글꼴을 본다', () => {
    expect(faceOfStack("'Nanum Myeongjo','Apple SD Gothic Neo',serif")).toBe('myeongjo');
    expect(faceOfStack("'Pretendard Variable',Pretendard,sans-serif")).toBe('pretendard');
    expect(faceOfStack('Unknown Font')).toBe('notoSerif');
    expect(faceOfStack(null)).toBe('notoSerif');
    for (const f of FACES) expect(charEm('가', 'notoSerif')).toBeGreaterThanOrEqual(charEm('가', f));
  });

  it('로마자·숫자·문장부호는 글자마다 폭이 다르다 — 한글 폭으로 세지 않는다', () => {
    for (const f of FACES) {
      expect(charEm(' ', f), f).toBeLessThan(0.35);
      expect(charEm('i', f), f).toBeLessThan(charEm('m', f));
      expect(charEm('W', f), f).toBeGreaterThan(0.7);
      expect(charEm('가', f), f).toBeGreaterThan(0.8);
      expect(textWidth('Kim Hyeonsoo', st(20, f)), f).toBeLessThan(textWidth('김현수김현수김현수김현수', st(20, f)) * 0.75);
    }
  });

  it('한자·이모지·결합 글자도 폭이 있다(없으면 넘친다) · 폭 없는 글자는 0', () => {
    expect(charEm('展', 'pretendard')).toBe(1);
    expect(charEm('🎨', 'pretendard')).toBeGreaterThan(1);
    expect(charEm('​', 'pretendard')).toBe(0);
    expect(charEm('️', 'pretendard')).toBe(0);
  });
});

describe('줄바꿈 — 지면과 같은 규칙', () => {
  it('★ 띄어쓰기에서만 끊는다(keep-all) — 낱말을 쪼개지 않는다', () => {
    const t = '물감이 마르는 동안 창밖의 빛이 천천히 옮겨 간다';
    const out = lines(t, 120);
    expect(out.length).toBeGreaterThan(2);
    expect(out.join(' ')).toBe(t);
    for (const l of out) for (const w of l.split(' ')) expect(t.split(' ')).toContain(w);
  });

  it('칸보다 긴 한 낱말은 새 줄로 내린 뒤 글자에서 끊는다(overflow-wrap:anywhere) — 한 글자도 잃지 않는다', () => {
    const long = '공백없이이어쓴아주긴한낱말'.repeat(6);
    const out = lines(`앞말 ${long} 뒷말`, 200);
    expect(out[0]).toBe('앞말');
    expect(out.join('').replace(/\s/g, '')).toBe(`앞말${long}뒷말`);
    for (const l of out) expect(textWidth(l, st())).toBeLessThanOrEqual(200);
  });

  it('작가가 친 줄바꿈은 강제 줄바꿈 · 빈 줄도 한 줄', () => {
    expect(countLines('하나\n둘\n\n넷', st(), 400)).toBe(4);
    expect(countLines('', st(), 400)).toBe(0);
  });

  it('좁을수록 · 클수록 줄이 는다', () => {
    const t = '물감이 마르는 동안 창밖의 빛이 천천히 옮겨 간다. '.repeat(6);
    expect(countLines(t, st(), 300)).toBeGreaterThan(countLines(t, st(), 600));
    expect(countLines(t, st(20), 400)).toBeGreaterThan(countLines(t, st(14), 400));
    expect(countLines(t, { ...st(), ls: 2 }, 400)).toBeGreaterThanOrEqual(countLines(t, st(), 400));
  });
});

describe('쪽(단)으로 흘려보내기', () => {
  const fs: FlowStyle = { face: 'pretendard', px: 17.5, lineH: 32, gap: 20, width: 588 };
  const para = (n: number, tag = '') => Array.from({ length: n }, (_, i) => `${tag}${i + 1}번째 문장은 작업실의 긴 하루와 창밖의 빛에 관한 이야기다.`).join(' ');
  const text = (cols: ReturnType<typeof flowText>) => cols.flatMap((c) => c.chunks.map((x) => x.text)).join(' ').replace(/\s+/g, ' ');

  it('★ 한 글자도 잃지 않는다 — 어떤 높이로 잘라도', () => {
    const paras = [para(14, 'ㄱ'), para(3, 'ㄴ'), para(30, 'ㄷ')];
    for (const cap of [80, 140, 300, 777, 1188]) {
      const cols = flowText(paras, fs, () => cap);
      expect(text(cols), `${cap}`).toBe(paras.join(' ').replace(/\s+/g, ' '));
      for (const c of cols.slice(0, -1)) expect(c.used, `${cap}`).toBeLessThanOrEqual(cap + 0.5);
    }
  });

  it('★ 문장 끝에서 넘긴다 — 예전엔 쪽을 42~64% 만 채우고 문장 중간에서 끊었다', () => {
    const cols = flowText([para(60)], fs, () => 1188);
    expect(cols.length).toBeGreaterThan(1);
    for (const c of cols.slice(0, -1)) {
      const last = c.chunks[c.chunks.length - 1]!;
      expect(last.text.endsWith('이야기다.')).toBe(true);
      expect(last.cut).toBe(false);
      expect(c.used).toBeGreaterThan(1188 * 0.82);   // 쪽을 거의 채운다(빈 줄 다섯까지)
    }
  });

  it('문장이 아주 길어 끝을 못 찾으면 줄 끝에서 넘기고 그렇다고 알린다(cut)', () => {
    const one = '끝나지 않고 이어지는 말은 쉼표만 남기며 다음 줄로 또 다음 줄로 넘어가고, '.repeat(60);
    const cols = flowText([one], fs, () => 600);
    expect(cols.length).toBeGreaterThan(1);
    expect(cols[0]!.chunks[0]!.cut).toBe(true);
    expect(cols[0]!.used).toBeGreaterThan(560);
  });

  it('숫자 뒤의 점(2024. 5. 1)을 문장 끝으로 보지 않는다', () => {
    const dates = '2024. 5. 1 서울에서, 2024. 6. 2 부산에서, '.repeat(40);
    const cols = flowText([dates], fs, () => 320);
    // 문장 끝이 하나도 없다 → 줄 끝에서 넘겼다고 알린다
    for (const c of cols.slice(0, -1)) expect(c.chunks[c.chunks.length - 1]!.cut).toBe(true);
  });

  it('쪽 앞뒤로 한 줄만 남기지 않는다', () => {
    for (let cap = 300; cap <= 460; cap += 32) {
      const cols = flowText([para(9), para(8)], fs, () => cap);
      for (const c of cols) for (const ch of c.chunks) {
        const n = countLines(ch.text, fs, fs.width);
        if (!ch.head || !ch.tail) expect(n, `${cap}`).toBeGreaterThan(1);
      }
    }
  });

  it('높이 계산과 흘려보낸 높이가 같다(한 단에 다 들어갈 때)', () => {
    const paras = [para(3), para(2)];
    const cols = flowText(paras, fs, () => 5000);
    expect(cols).toHaveLength(1);
    expect(cols[0]!.used).toBe(proseHeight(paras, fs));
  });

  it('빈 글이어도 단은 하나다(부르는 쪽이 [0] 을 읽는다)', () => {
    expect(flowText([], fs, () => 100)).toEqual([{ chunks: [], used: 0 }]);
    expect(flowText(['   '], fs, () => 100)[0]!.chunks).toEqual([]);
  });

  it('⚠️ 용량이 비정상으로 작아도 끝난다(무한 반복 금지) · 글은 남는다', () => {
    const cols = flowText([para(6)], fs, () => 10);
    expect(text(cols)).toBe(para(6));
  });
});
