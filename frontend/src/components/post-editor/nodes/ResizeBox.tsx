import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { Editor } from '@tiptap/core';
import { GripVertical } from 'lucide-react';
import { useFinePointer } from '@/components/shared/sortableHooks';
import { MEDIA_WIDTH, type MediaSizeAttrs } from '@/lib/postDoc';
import { dragMediaWidth, mediaBox, mediaMin, mediaPercent, mediaSizeName, mediaWidthOf, percentWidth, pickMediaWidth, type MediaKind } from '@/lib/postLayout';
import { setNodeAttrs } from '../imageOps';

/**
 * 편집기의 사진·모음을 감싸는 칸 — 고르면 양옆에 손잡이가 나와 끌어서 크기를 바꾼다(2026-12-29, 필진 요청 — 세 가지 크기로는 사진을 줄일 수 없었다).
 *
 * - 손이 움직인 만큼만(1:1), 1% 씩 바뀐다(lib/postLayout.ts dragMediaWidth). 가운데 놓인 사진이라 손잡이는 손의 절반만 따라온다.
 * - 끄는 동안은 **DOM 의 폭만** 바꾸고 놓을 때 문서에 한 번 적는다 — 움직일 때마다 적으면 되돌리기·자동 저장이 그만큼 쌓인다. Esc 는 그만두기.
 * - 마우스 화면만. 손가락 화면은 손잡이를 잡기 어려워 아래 도구의 크기 막대를 쓴다(PhotoTools). 키보드는 오른쪽 손잡이에서 ←→.
 */
export default function ResizeBox({ editor, kind, attrs, selected, getPos, children }: {
  editor: Editor; kind: MediaKind; attrs: MediaSizeAttrs; selected: boolean; getPos: () => number | undefined; children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; width: number; room: number; side: 1 | -1; id: number } | null>(null);
  const [live, setLive] = useState<MediaSizeAttrs | null>(null);
  const fine = useFinePointer();

  const paint = (a: MediaSizeAttrs) => {
    const block = box.current?.closest<HTMLElement>('.post-block');
    if (!block) return;
    const b = mediaBox(a);
    block.classList.remove('size-text', 'size-wide', 'size-full', 'has-width');
    block.classList.add(...b.className.split(' '));
    if (b.width) block.style.setProperty('--media-w', b.width); else block.style.removeProperty('--media-w');
  };
  /** 지금 보이는 폭과 글 칸이 내줄 수 있는 폭 */
  const measure = () => {
    const root = box.current?.closest<HTMLElement>('.post-body');
    const pad = root ? getComputedStyle(root) : null;
    return {
      width: box.current?.getBoundingClientRect().width || mediaWidthOf(attrs),
      room: root && pad ? root.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight) : MEDIA_WIDTH.max,
    };
  };
  const commit = (next: MediaSizeAttrs) => {
    const pos = getPos();
    if (typeof pos === 'number') setNodeAttrs(editor, pos, { ...next });
  };
  const cancel = () => { drag.current = null; setLive(null); paint(attrs); };

  const down = (side: 1 | -1) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !box.current) return;
    e.preventDefault();
    drag.current = { x: e.clientX, ...measure(), side, id: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const next = pickMediaWidth(kind, dragMediaWidth(d.width, (e.clientX - d.x) * d.side), d.room);
    setLive(next);
    paint(next);
  };
  const up = (e: PointerEvent<HTMLElement>) => {
    if (!drag.current || drag.current.id !== e.pointerId) return;
    drag.current = null;
    if (live) commit(live);   // 누르기만 했으면 그대로
    setLive(null);
  };

  const dragging = live !== null;
  const cancelRef = useRef(cancel);
  useEffect(() => { cancelRef.current = cancel; });
  useEffect(() => {
    if (!dragging) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelRef.current(); } };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [dragging]);

  const now = live ?? attrs;
  const handlers = (side: 1 | -1) => ({
    'data-nv-control': '', onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
    onPointerDown: down(side), onPointerMove: move, onPointerUp: up, onPointerCancel: cancel,
  });

  return (
    <div ref={box} className="post-media-box">
      {editor.isEditable && (
        <div data-drag-handle draggable="true" className="post-drag-handle" title="끌어서 옮기기" aria-hidden="true">
          <GripVertical size={16} />
        </div>
      )}
      {children}
      {editor.isEditable && selected && fine && (
        <>
          <div {...handlers(-1)} className="post-resize left" aria-hidden="true"><span /></div>
          <div
            {...handlers(1)} className="post-resize right" tabIndex={0} title="끌어서 크기 바꾸기"
            role="slider" aria-label="사진 크기 조절" aria-valuemin={mediaMin(kind)} aria-valuemax={MEDIA_WIDTH.max}
            aria-valuenow={mediaWidthOf(now)} aria-valuetext={mediaSizeName(now)}
            onKeyDown={(e) => {
              const step = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 2 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -2 : 0;
              if (!step) return;
              e.preventDefault();
              const { width, room } = measure();   // '넓게'도 창이 좁으면 1040 보다 작다 — 보이는 폭에서 센다
              // 2% 씩 — 1% 면 본문 폭에 붙는 자리(±8px)를 못 벗어난다
              commit(pickMediaWidth(kind, percentWidth(mediaPercent(Math.min(mediaWidthOf(attrs), width)) + step), room));
            }}
          ><span /></div>
          {live && <span className="post-resize-badge" role="status">{mediaSizeName(live)}</span>}
        </>
      )}
    </div>
  );
}
