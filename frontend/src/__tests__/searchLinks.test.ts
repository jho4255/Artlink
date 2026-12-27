/**
 * 검색 로봇이 따라올 수 있는 화면 (2026-12-27, 규칙 101)
 *  ① PC 홈 '마감임박 공모' 카드는 진짜 링크다 — 누르면 옮기는 `<article onClick>` 이던 때는 렌더된 홈에 공고 링크가 0개였다(실서버 실측)
 *  ② 파비콘은 ArtLink 로고 — vite.svg 로 돌아가지 않는다. 검색 결과에도 뜬다
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import fs from 'fs';
import path from 'path';
import ClosingSoonExhibitions from '@/components/home/ClosingSoonExhibitions';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DAY = 864e5;
const calls = [11, 12, 13, 14, 15].map((id, i) => ({
  id, title: `공고 ${id}`, deadline: new Date(Date.now() + (i + 1) * DAY).toISOString(), region: 'SEOUL', imageUrl: '/uploads/1762000000000-1.jpg', gallery: { name: '갤러리' },
}));
vi.mock('@/lib/axios', () => ({ default: { get: vi.fn(async () => ({ data: calls })) } }));

describe('홈 공고 카드', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;
  afterEach(async () => { if (root) await act(async () => root!.unmount()); host?.remove(); root = null; host = null; });

  it('★ 카드 네 개가 모두 <a href> · 링크 안에 단추가 없다 · 누르면 화면 이동 없이(새로고침 없이) 그 공고로', async () => {
    host = document.createElement('div'); document.body.append(host);
    root = createRoot(host);
    const At = () => createElement('output', null, useLocation().pathname);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      root!.render(createElement(QueryClientProvider, { client }, createElement(MemoryRouter, null, createElement(ClosingSoonExhibitions), createElement(At))));
    });
    await vi.waitFor(async () => { await act(async () => {}); expect(host!.querySelectorAll('a[href^="/exhibitions/"]').length).toBe(4); });
    const links = [...host.querySelectorAll<HTMLAnchorElement>('a[href^="/exhibitions/"]')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/exhibitions/11', '/exhibitions/12', '/exhibitions/13', '/exhibitions/14']);
    for (const a of links) {
      expect(a.querySelector('button, a, input')).toBeNull();
      expect(a.textContent).toContain('공고');
    }
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    await act(async () => { links[1].dispatchEvent(click); });
    expect(click.defaultPrevented).toBe(true);   // 라우터가 받았다 — 문서를 새로 받지 않는다
    expect(host.querySelector('output')!.textContent).toBe('/exhibitions/12');
  });
});

describe('파비콘', () => {
  const root = path.resolve(__dirname, '../..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf-8');
  const icons = [...html.matchAll(/<link rel="icon"[^>]*href="([^"]+)"/g)].map((m) => m[1]);

  it('★ 로고 파일을 가리키고, 그 파일이 있다 · vite.svg 는 없다', () => {
    expect(icons).toEqual(['/favicon.ico', '/favicon.png']);
    for (const i of icons) expect(fs.existsSync(path.join(root, 'public', i)), i).toBe(true);
    expect(html).not.toContain('vite.svg');
    expect(fs.existsSync(path.join(root, 'public/vite.svg'))).toBe(false);
  });

  it('정사각형 · 네이버 권장(96px) 이상 · ico 에 16·32·48', () => {
    const png = fs.readFileSync(path.join(root, 'public/favicon.png'));
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([192, 192]);
    const ico = fs.readFileSync(path.join(root, 'public/favicon.ico'));
    const n = ico.readUInt16LE(4);
    expect(Array.from({ length: n }, (_, i) => ico[6 + 16 * i])).toEqual([16, 32, 48]);
  });
});
