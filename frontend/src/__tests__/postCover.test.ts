/**
 * 커뮤니티 글 대표 사진(2026-12-10, 사용자 결정) — 사진이 **2장 이상**인 글만 [등록]/[수정 완료]를 누르면 '대표 사진' 창이 뜬다.
 * 고른 사진이 목록 카드·홈 칼럼 칸·공유 미리보기의 그림이 된다(서버 `Post.cover` · `lib/postCover.ts`). 1장 이하면 창 없이 첫 사진.
 * (2026-11-13 ~ 12-09 에는 고르기가 없었다 — 규칙 80 2차 ①. 쓰는 동안 사진마다 [표지로] 단추를 두는 방식은 여전히 하지 않는다.)
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'fs';
import { join } from 'path';
import { coverCandidates, type PostNode } from '@/lib/postDoc';
import { CoverDialog } from '@/components/post-editor/EditorDialog';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fig = (src: string | null): PostNode => ({ type: 'figure', attrs: { src, width: 800, height: 600 } });
const gal = (...srcs: string[]): PostNode => ({ type: 'gallery', attrs: { layout: 'grid', items: srcs.map((src) => ({ src, width: 800, height: 600 })) } });
const para = (text: string): PostNode => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const doc = (...content: PostNode[]) => ({ type: 'doc' as const, content });

describe('대표 사진 후보 — 2장 이상일 때만', () => {
  it('사진이 없거나 1장이면 고를 게 없다(창을 띄우지 않는다)', () => {
    expect(coverCandidates(doc(para('글만')))).toEqual([]);
    expect(coverCandidates(doc(fig('/uploads/a.jpg'), para('한 장')))).toEqual([]);
    // 같은 사진 두 번은 한 장이다(서버 images 도 한 번만 센다)
    expect(coverCandidates(doc(fig('/uploads/a.jpg'), fig('/uploads/a.jpg')))).toEqual([]);
    expect(coverCandidates(null)).toEqual([]);
  });
  it('2장 이상이면 문서 순서대로 — 모음(gallery) 안 사진도 · 올라가지 않은 칸(src 없음)은 빼고', () => {
    expect(coverCandidates(doc(fig('/uploads/a.jpg'), para('x'), gal('/uploads/b.jpg', '/uploads/c.jpg'), fig(null)))).toEqual(['/uploads/a.jpg', '/uploads/b.jpg', '/uploads/c.jpg']);
  });
  it('동영상·유튜브는 후보가 아니다', () => {
    const video: PostNode = { type: 'video', attrs: { src: '/uploads/v.mp4', width: 640, height: 360 } };
    const yt: PostNode = { type: 'youtube', attrs: { id: 'dQw4w9WgXcQ' } };
    expect(coverCandidates(doc(fig('/uploads/a.jpg'), video, yt))).toEqual([]);
    expect(coverCandidates(doc(video, fig('/uploads/a.jpg'), fig('/uploads/b.jpg')))).toEqual(['/uploads/a.jpg', '/uploads/b.jpg']);
  });
});

describe('대표 사진 창', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;
  afterEach(async () => {
    if (root) await act(async () => root!.unmount());
    host?.remove();
    root = null; host = null;
    document.body.innerHTML = '';
  });
  async function open(props: { photos: string[]; initial: string; submitText?: string }) {
    const onSubmit = vi.fn();
    const onClose = vi.fn();
    host = document.createElement('div');
    document.body.appendChild(host);
    await act(async () => {
      root = createRoot(host!);
      root.render(createElement(CoverDialog, { submitText: '등록', ...props, onSubmit, onClose }));
    });
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    const radios = [...dialog.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    const button = (text: string) => [...dialog.querySelectorAll('button')].find((b) => b.textContent === text)!;
    return { dialog, radios, button, onSubmit, onClose };
  }
  const P = ['/uploads/1796000000000-a.jpg', '/uploads/1796000000000-b.jpg', '/uploads/1796000000000-c.jpg']; // 썸네일이 생긴 뒤(2026-11) 올린 사진

  it('사진마다 라디오 하나 · 처음 골라 둔 사진에 포커스 · 제목이 묶음의 이름', async () => {
    const { dialog, radios } = await open({ photos: P, initial: P[1] });
    expect(radios).toHaveLength(3);
    expect(radios.map((r) => r.checked)).toEqual([false, true, false]);
    expect(document.activeElement).toBe(radios[1]);
    const group = dialog.querySelector('[role="radiogroup"]')!;
    expect(document.getElementById(group.getAttribute('aria-labelledby')!)?.textContent).toBe('대표 사진');
    expect(dialog.getAttribute('aria-labelledby')).toBe(group.getAttribute('aria-labelledby'));
    expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual(['사진 1', '사진 2', '사진 3']);
  });
  it('골라 둔 사진이 글에 없으면(그 사이 뺐다) 첫 사진', async () => {
    const { radios } = await open({ photos: P, initial: '/uploads/gone.jpg' });
    expect(radios.map((r) => r.checked)).toEqual([true, false, false]);
  });
  it('다른 사진을 누르고 [등록] → 그 사진으로 올린다 · [취소]는 아무것도 올리지 않는다', async () => {
    const { radios, button, onSubmit, onClose } = await open({ photos: P, initial: P[0] });
    await act(async () => { radios[2].click(); });
    expect(radios.map((r) => r.checked)).toEqual([false, false, true]);
    await act(async () => { button('등록').click(); });
    expect(onSubmit).toHaveBeenCalledWith(P[2]);
    await act(async () => { button('취소').click(); });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
  it('고치는 글은 단추가 [수정 완료] · Esc 는 닫기', async () => {
    const { button, onClose } = await open({ photos: P, initial: P[0], submitText: '수정 완료' });
    expect(button('수정 완료')).toBeTruthy();
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(onClose).toHaveBeenCalled();
  });
  it('★ 설명 문구가 없다 — 창의 글자는 제목과 단추 둘뿐', async () => {
    const { dialog } = await open({ photos: P, initial: P[0] });
    expect(dialog.textContent).toBe('대표 사진취소등록');
  });
  it('사진은 목록 썸네일(t240)로 — 원본을 받지 않는다', async () => {
    const { dialog } = await open({ photos: P, initial: P[0] });
    expect([...dialog.querySelectorAll('img')].map((i) => i.getAttribute('src'))).toEqual(P.map((p) => p.replace('/uploads/', '/uploads/t240/')));
  });
});

describe('편집기 — 올리기 흐름(소스)', () => {
  const ed = readFileSync(join(__dirname, '..', 'components/post-editor/PostEditor.tsx'), 'utf-8');
  const publish = ed.slice(ed.indexOf('const publish = async ('), ed.indexOf('/* ── 화면 ── */'));
  it('★ 창은 검사(제목·올리는 중·빈 글·탭)를 다 지난 뒤, 투표 확인·보내기 전에 뜬다', () => {
    const at = (s: string) => { const i = publish.indexOf(s); expect(i, s).toBeGreaterThan(-1); return i; };
    expect(at('const photos = coverCandidates(doc);')).toBeGreaterThan(at("toast.error(`‘${tab.name}’ 탭에는 쓸 수 없어요.`)"));
    expect(at("setDialog({ kind: 'cover'")).toBeLessThan(at('if (lockedPoll.current)'));
    expect(at("setDialog({ kind: 'cover'")).toBeLessThan(at('setPublishing(true)'));
  });
  it('★ 보내는 값 — 2장 이상이면 고른 사진, 아니면 null(서버가 첫 사진) · 새 글·고치기 모두', () => {
    expect(publish).toContain('const cover = photos.length > 0 ? chosenCover ?? null : null;');
    expect(publish).toMatch(/const body = \{ title: t, doc, categoryId: catRef\.current, anonymous: anon, cover,/);
    expect(ed).toContain("submitText={postId ? '수정 완료' : '등록'}");
    // 고치는 글은 지금 대표 사진을 먼저 골라 둔다(서버 작업본이 싣는다)
    expect(ed).toContain('const coverRef = useRef<string | null>(initial.cover);');
    expect(ed).toContain('cover: d.cover ?? null,');
  });
});
