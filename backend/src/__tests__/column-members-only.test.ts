/**
 * 칼럼 '회원만 읽기' (2026-12-07, 규칙 95) — 비회원은 [칼럼] 탭 글의 앞부분만 받는다. 관리자 [개발자 도구] 스위치로 켜고 끈다.
 *
 * 지켜야 하는 것:
 *  ① 숨긴 부분은 **응답에 없다** — doc·body·images·comments·poll 모두 앞부분 기준(화면에서 흐리게만 하면 주소로 다 읽힌다)
 *  ② [칼럼] 탭만 · 비회원만 — 다른 탭 글, 로그인한 사람(역할 무관)은 전부
 *  ③ 앞부분 = 내용 있는 덩어리 3개 · 짧은 글은 40%(최소 1) · 소제목·빈 문단은 세지 않는다 · 다 보여 주게 되면 자르지 않는다
 *  ④ 켤 때 '칼럼' 탭 id 를 적어 둔다 — 탭 이름을 바꿔도 계속 · 칼럼 탭이 없으면 켤 수 없다(400) · 관리자만
 *  ⑤ 목록 카드의 요약·사진 수는 그대로(바깥에서 들어올 길)
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { request, testPrisma, authToken, cleanDb, seedUsers } from './helpers';
import { previewDoc, isContentBlock } from '../lib/postPreview';
import type { PostDoc } from '../lib/postDoc';

const a1 = authToken(1, 'ARTIST');
const a2 = authToken(2, 'ARTIST');
const gallery = authToken(3, 'GALLERY');
const admin = authToken(4, 'ADMIN');
const auth = (tok: string) => ({ Authorization: `Bearer ${tok}` });
const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const h = (text: string) => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text }] });
const fig = (src: string) => ({ type: 'figure', attrs: { src } });
const IMG1 = '/uploads/1762000000000-111.jpg';
const IMG2 = '/uploads/1762000000001-222.jpg';
const poll = {
  type: 'poll',
  attrs: { question: '어느 쪽이 먼저 읽히나요?', options: [{ id: 'aaaa1', text: '첫 문단' }, { id: 'bbbb2', text: '마지막 문단' }], multiple: false, endsAt: null },
};
/** 덩어리 8개(+ 소제목·빈 문단) — 앞부분은 문단 하나 · 사진 · 문단 하나 */
const LONG = [
  p('첫 문단 — 공개'), { type: 'paragraph' }, fig(IMG1), h('소제목은 세지 않는다'), p('둘째 문단 — 공개'),
  p('셋째 문단 — 숨김 비밀문장'), fig(IMG2), p('넷째 문단 — 숨김'), poll, p('다섯째 문단 — 숨김'),
];

const setColumn = (on: boolean, tok = admin) => request.put('/api/admin/dev-settings').set(auth(tok)).send({ columnMembersOnly: on });
async function tab(name: string) {
  const r = await request.post('/api/community/categories').set(auth(admin)).send({ name, writePolicy: 'all', layout: 'card', allowAnonymous: false });
  expect(r.status).toBe(201);
  return r.body.id as number;
}
async function write(categoryId: number, content: unknown[], title = '작가 노트, 갤러리는 어디까지 읽을까') {
  const r = await request.post('/api/community').set(auth(a1)).send({ title, doc: { type: 'doc', content }, categoryId });
  expect(r.status).toBe(201);
  return r.body.id as number;
}

describe('앞부분 규칙(previewDoc)', () => {
  const d = (...content: unknown[]) => ({ type: 'doc', content }) as PostDoc;

  it('★ 덩어리 3개까지 · 소제목·빈 문단은 세지 않지만 사이에 있으면 함께 간다 · from = 보낸 맨 바깥 노드 수', () => {
    const r = previewDoc(d(...LONG));
    expect(r.cut).toBe(true);
    expect(r.blocks).toBe(5);   // 첫 문단 · 빈 문단 · 사진 · 소제목 · 둘째 문단
    expect(r.doc.content.map((n) => n.type)).toEqual(['paragraph', 'paragraph', 'figure', 'heading', 'paragraph']);
  });

  it('★ 짧은 글은 40%(최소 1) · 다 보여 주게 되면 자르지 않는다', () => {
    const five = previewDoc(d(p('1'), p('2'), p('3'), p('4'), p('5')));
    expect([five.cut, five.doc.content.length]).toEqual([true, 2]);
    const three = previewDoc(d(p('1'), p('2'), p('3')));
    expect([three.cut, three.doc.content.length]).toEqual([true, 1]);
    const one = previewDoc(d(h('제목만'), p('하나뿐')));
    expect(one.cut).toBe(false);
    expect(one.doc.content).toHaveLength(2);
  });

  it('내용 있는 덩어리 — 빈 문단·소제목·구분선은 아니다, 사진·목록·투표는 그렇다', () => {
    expect(isContentBlock({ type: 'paragraph' })).toBe(false);
    expect(isContentBlock({ type: 'paragraph', content: [{ type: 'text', text: '  ' }] })).toBe(false);
    expect(isContentBlock({ type: 'horizontalRule' })).toBe(false);
    expect(isContentBlock(h('x'))).toBe(false);
    expect(isContentBlock(fig(IMG1))).toBe(true);
    expect(isContentBlock({ type: 'figure', attrs: { src: '' } })).toBe(false);
    expect(isContentBlock({ type: 'bulletList', content: [] })).toBe(true);
    expect(isContentBlock(poll)).toBe(true);
  });
});

describe('개발자 도구 스위치', () => {
  beforeEach(async () => { await cleanDb(); await seedUsers(); });

  it('★ 기본은 꺼짐 · 켜면 칼럼 탭 id 를 적어 둔다 · 끄면 지운다 · 다른 스위치는 그대로', async () => {
    const col = await tab('칼럼');
    const get = await request.get('/api/admin/dev-settings').set(auth(admin));
    expect(get.body).toEqual({ allowAcceptedRevert: false, columnMembersOnly: false, columnTab: { id: col, name: '칼럼' } });
    const on = await setColumn(true);
    expect(on.status).toBe(200);
    expect(on.body).toMatchObject({ columnMembersOnly: true, columnTab: { id: col }, allowAcceptedRevert: false });
    expect((await testPrisma.appSetting.findUnique({ where: { key: 'membersOnlyTabId' } }))?.value).toBe(String(col));
    // 되돌리기 스위치만 바꿔도 칼럼은 그대로
    const revert = await request.put('/api/admin/dev-settings').set(auth(admin)).send({ allowAcceptedRevert: true });
    expect(revert.body).toMatchObject({ allowAcceptedRevert: true, columnMembersOnly: true });
    const off = await setColumn(false);
    expect(off.body).toMatchObject({ columnMembersOnly: false, allowAcceptedRevert: true });
    expect(await testPrisma.appSetting.findUnique({ where: { key: 'membersOnlyTabId' } })).toBeNull();
  });

  it('★ 칼럼 탭이 없으면 켤 수 없다(400) · 관리자만 · 값이 이상하면 400', async () => {
    const r = await setColumn(true);
    expect(r.status).toBe(400);
    expect(r.body.error).toContain('칼럼');
    expect((await request.get('/api/admin/dev-settings').set(auth(admin))).body).toMatchObject({ columnMembersOnly: false, columnTab: null });
    await tab('칼럼');
    expect((await setColumn(true, gallery)).status).toBe(403);
    expect((await setColumn(true, a1)).status).toBe(403);
    expect((await request.put('/api/admin/dev-settings').set(auth(admin)).send({ columnMembersOnly: 'on' })).status).toBe(400);
    expect((await request.put('/api/admin/dev-settings').set(auth(admin)).send({})).status).toBe(400);
  });
});

describe('비회원이 칼럼 글을 열면', () => {
  let col: number;
  let free: number;
  beforeEach(async () => {
    await cleanDb(); await seedUsers();
    col = await tab('칼럼');
    free = await tab('자유');
  });

  it('★ 꺼져 있으면 지금처럼 전부', async () => {
    const id = await write(col, LONG);
    const r = await request.get(`/api/community/${id}`);
    expect(r.body.preview).toBeNull();
    expect(JSON.stringify(r.body.doc)).toContain('비밀문장');
  });

  it('★ 켜면 앞부분만 — 숨긴 글·사진·댓글·투표가 응답 어디에도 없다', async () => {
    const id = await write(col, LONG);
    await request.post(`/api/community/${id}/comments`).set(auth(a2)).send({ body: '댓글도 회원에게만' });
    expect((await setColumn(true)).status).toBe(200);

    const r = await request.get(`/api/community/${id}`);
    expect(r.status).toBe(200);
    expect(r.body.preview).toEqual({ from: 5 });
    const raw = JSON.stringify(r.body);
    expect(raw).not.toContain('비밀문장');
    expect(raw).not.toContain('넷째 문단');
    expect(raw).not.toContain(IMG2);
    expect(raw).not.toContain('댓글도 회원에게만');
    expect(raw).not.toContain('어느 쪽이 먼저');
    expect(r.body.doc.content).toHaveLength(5);
    expect(r.body.body).toContain('둘째 문단');
    expect(r.body.images).toEqual([IMG1]);
    expect(r.body.comments).toEqual([]);
    expect(r.body.poll).toBeNull();
    // 숫자·제목·글쓴이는 그대로
    expect(r.body).toMatchObject({ title: '작가 노트, 갤러리는 어디까지 읽을까', commentCount: 1, category: { id: col } });
  });

  it('★ 회원은 역할과 상관없이 전부 · 다른 탭 글은 비회원도 전부', async () => {
    const id = await write(col, LONG);
    const other = await write(free, LONG, '자유 글');
    await setColumn(true);
    for (const tok of [a2, gallery, admin, a1]) {
      const r = await request.get(`/api/community/${id}`).set(auth(tok));
      expect(r.body.preview).toBeNull();
      expect(JSON.stringify(r.body.doc)).toContain('비밀문장');
    }
    const o = await request.get(`/api/community/${other}`);
    expect(o.body.preview).toBeNull();
    expect(JSON.stringify(o.body.doc)).toContain('비밀문장');
  });

  it('★ 짧은 글(덩어리 하나)은 자르지 않는다 — 벽도 없다', async () => {
    const id = await write(col, [p('한 문단짜리 칼럼')]);
    await setColumn(true);
    const r = await request.get(`/api/community/${id}`);
    expect(r.body.preview).toBeNull();
    expect(r.body.doc.content).toHaveLength(1);
  });

  it('★ 옛 글(문서 없이 본문·사진만)도 앞부분만 — 문서로 바꿔 자른다', async () => {
    const id = await write(col, [p('x')], '옛 글');
    await testPrisma.post.update({
      where: { id },
      data: { doc: undefined, body: '첫 문단\n\n둘째 문단\n\n셋째 문단 비밀문장\n\n넷째 문단\n\n다섯째 문단', images: [IMG1, IMG2] },
    });
    await testPrisma.$executeRaw`UPDATE "Post" SET "doc" = NULL WHERE "id" = ${id}`;
    await setColumn(true);
    const r = await request.get(`/api/community/${id}`);
    expect(r.body.preview).toEqual({ from: 2 });   // 덩어리 7개(문단 5 + 사진 2) → 40% = 2
    expect(JSON.stringify(r.body)).not.toContain('비밀문장');
    expect(r.body.images).toEqual([]);
  });

  it('★ 켠 뒤 탭 이름을 바꿔도 계속 걸린다 · 끄면 바로 전부', async () => {
    const id = await write(col, LONG);
    await setColumn(true);
    await request.patch(`/api/community/categories/${col}`).set(auth(admin)).send({ name: '이달의 칼럼' });
    expect((await request.get(`/api/community/${id}`)).body.preview).toEqual({ from: 5 });
    const st = await request.get('/api/admin/dev-settings').set(auth(admin));
    expect(st.body).toMatchObject({ columnMembersOnly: true, columnTab: { id: col, name: '이달의 칼럼' } });
    await setColumn(false);
    expect((await request.get(`/api/community/${id}`)).body.preview).toBeNull();
  });

  it('★ 목록 카드의 요약·사진 수는 그대로(공유·검색과 같다)', async () => {
    const id = await write(col, LONG);
    await setColumn(true);
    const list = await request.get('/api/community');
    const row = list.body.posts.find((x: { id: number }) => x.id === id);
    expect(row).toMatchObject({ imageCount: 2, cover: IMG1 });
    expect(row.excerpt).toContain('첫 문단');
  });
});
