/**
 * 칼럼 '회원만 읽기' 확인 데이터 (2026-12-07, 규칙 95) — [칼럼] 탭 · 가상 필진 한 명 · 길이가 다른 칼럼 글 넷 · 스위치 켜기.
 *
 * ⚠️ 로컬 전용(NODE_ENV=production 이거나 DB·API 가 localhost 가 아니면 멈춘다). 백엔드가 같은 DB 로 떠 있어야 한다(글·사진은 실제 API 로).
 * ⚠️ 이 스크립트가 만든 것만 지운다(--clean): AppSetting `column-demo-seed` 에 적어 둔 계정·탭·스위치 상태.
 *    계정은 `@community-demo.example.com`(보내지 않는 주소) — 커뮤니티 데모(`seed-community-demo.ts --clean`)를 지워도 함께 지워진다.
 * 사진은 데모 그림(frontend/public/demo-art, 절차적 생성). 실제 가입자 이름·작품은 쓰지 않는다.
 *
 * 글 넷 — 비회원에게 어디서 끊기는지 보려고 길이를 다르게:
 *  ① 긴 글(덩어리 11) → 앞 3덩어리(문단·사진·문단) · ② 중간(덩어리 6) → 2 · ③ 짧은 글(덩어리 3) → 1 · ④ 한 문단 → 자르지 않음(벽 없음)
 * 넷 다 **가장 새 글**로 둔다(몇 시간 전) — 커뮤니티 목록 맨 위·'필진의 새 글'에 칼럼 글이 오게. 데모의 다른 필진 탭(작업일지·꿀팁·전시 후기·전시 준비) 글은
 *   칼럼처럼 보여도 [칼럼] 탭이 아니라 벽이 없다 — 오래된 날짜로 두면 그 글들이 위에 와서 '벽이 안 걸린다'로 보였다(2026-12-07 사용자 확인).
 *
 *   cd backend && npx tsx scripts/seed-column-demo.ts           # 채우기(+ 스위치 켜기)
 *   cd backend && npx tsx scripts/seed-column-demo.ts --clean   # 지우기(+ 스위치를 원래대로)
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { cleanupPostImages } from '../src/lib/postAssets';

const prisma = new PrismaClient();
const SETTING_KEY = 'column-demo-seed';
const MEMBERS_ONLY_KEY = 'membersOnlyTabId';
const API = process.env.API || 'http://localhost:4000/api';
const ART_DIR = path.resolve(__dirname, '../../frontend/public/demo-art');
const DOMAIN = '@community-demo.example.com';

function assertLocal() {
  if (process.env.NODE_ENV === 'production') throw new Error('운영(NODE_ENV=production)에서는 돌리지 않습니다.');
  let host = '';
  try { host = new URL(process.env.DATABASE_URL || '').hostname; } catch { /* 아래에서 멈춘다 */ }
  if (host !== 'localhost' && host !== '127.0.0.1') throw new Error('로컬 DB(localhost)에서만 돌립니다.');
  const api = new URL(API);
  if (api.hostname !== 'localhost' && api.hostname !== '127.0.0.1') throw new Error('로컬 API(localhost)에서만 돌립니다.');
}

const tokenFor = (u: { id: number; role: string }) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET 이 없습니다(backend/.env).');
  return jwt.sign({ userId: u.id, role: u.role }, secret, { expiresIn: '1h' });
};

async function call<T>(method: string, url: string, token: string, body?: unknown): Promise<T> {
  const r = await fetch(API + url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${url} → ${r.status} ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : null) as T;
}

async function upload(token: string, file: string): Promise<{ url: string; width: number | null; height: number | null }> {
  const buf = fs.readFileSync(path.join(ART_DIR, `${file}.jpg`));
  const fd = new FormData();
  fd.append('image', new Blob([new Uint8Array(buf)], { type: 'image/jpeg' }), `${file}.jpg`);
  const r = await fetch(`${API}/upload/post-image`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
  if (!r.ok) throw new Error(`사진 올리기 실패(${file}) → ${r.status} ${(await r.text()).slice(0, 200)}`);
  return (await r.json()) as { url: string; width: number | null; height: number | null };
}

type Node = Record<string, unknown>;
const p = (text: string): Node => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const h = (text: string): Node => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text }] });
const fig = (file: string, caption: string): Node => ({ $fig: file, caption });

interface PostSpec { title: string; daysAgo: number; views: number; doc: Node[] }
const POSTS: PostSpec[] = [
  {
    title: '작가 노트, 갤러리는 어디까지 읽을까', daysAgo: 0.04, views: 212,
    doc: [
      p('공모 심사를 하다 보면 작가 노트를 끝까지 읽는 일은 생각보다 드물다. 지원서가 백 장을 넘기면 심사하는 사람은 첫 문단에서 이 작가를 더 볼지 정한다. 그래서 첫 문단은 자기소개가 아니라 작업 그 자체여야 한다.'),
      fig('quiet-afternoon', '심사 때 표시해 둔 작가 노트 — 밑줄은 거의 첫 문단에만 있다'),
      p('‘어릴 때부터 그림을 좋아했고’로 시작하는 노트가 여전히 많다. 지금 무엇을 하고 있는지, 어떤 재료로, 왜 그렇게 하는지 — 이 세 가지가 첫 세 줄 안에 들어오면 다음 문단을 읽게 된다. 반대로 셋 중 하나라도 빠지면 아무리 좋은 문장이 뒤에 있어도 거기까지 가지 않는다.'),
      h('첫 문단에 넣을 세 가지'),
      p('하나, 지금 작업의 이름. 연작이라면 연작의 제목을, 아니라면 최근 작업을 한 문장으로 부를 수 있는 이름을 정한다. 이름이 있어야 심사하는 사람이 회의에서 그 작업을 다시 부를 수 있다.'),
      p('둘, 재료와 방법. ‘혼합 매체’ 대신 실제로 쓰는 것을 적는다. 한지에 먹을 세 번 겹친다, 버려진 창틀에 유화를 올린다 — 손이 보이는 문장이 기억에 남는다. 재료가 바뀐 이유가 있다면 그것도 한 줄로.'),
      p('셋, 왜 이 방법이어야 하는지. 거창한 이론보다 작업을 시작하게 된 구체적인 장면 하나가 낫다. 어느 겨울 작업실 창에 서린 김을 보다가 시작했다는 문장은, 어떤 미학 용어보다 오래 남는다.'),
      h('고쳐 쓴 예'),
      p('같은 작가의 노트를 고치기 전과 후로 나란히 놓아 본다. 고치기 전 노트는 학교와 수상 이력으로 시작해 다섯째 줄에서야 작업 이야기가 나왔다. 고친 노트는 첫 줄에 연작의 이름과 재료가 있다.'),
      fig('small-room', '고친 노트를 붙인 지원서 — 다음 심사에서 이 작가는 2차까지 올라갔다'),
      p('노트를 고치는 데 든 시간은 한 시간이 채 안 됐다. 문장을 더 잘 쓰게 된 게 아니라, 순서를 바꿨을 뿐이다. 읽는 사람이 어디서 멈추는지를 알면 무엇을 앞에 둘지가 보인다.'),
      p('다음 글에서는 포트폴리오의 첫 장, 그러니까 표지 다음 장에 무엇을 둘지를 같은 방식으로 이야기해 보려 한다.'),
    ],
  },
  {
    title: '포트폴리오 첫 장에 무엇을 둘까', daysAgo: 0.2, views: 98,
    doc: [
      p('표지 다음 장이 사실상 첫인상이다. 대표작 한 점을 크게 두는 쪽과 여러 점을 모아 두는 쪽, 둘 중 어느 쪽이 나은지는 작업의 성격에 따라 다르다.'),
      fig('horizon', '대표작 한 점을 크게 — 연작이 하나뿐일 때'),
      p('연작이 하나라면 한 점을 크게 두는 편이 낫다. 여러 점을 작게 늘어놓으면 화면의 결이 보이지 않는다.'),
      p('반대로 연작이 둘 이상이라면 첫 장에서 그 갈래를 보여 주는 게 좋다. 각 연작에서 한 점씩, 같은 크기로.'),
      fig('red-hill', '연작마다 한 점씩 — 갈래가 한눈에'),
      p('어느 쪽이든 캡션은 빼지 말 것. 제목·연도·재료·크기 네 가지가 없으면 심사하는 사람은 작품의 크기를 짐작하느라 그림을 보지 못한다.'),
    ],
  },
  {
    title: '작품 가격을 처음 정할 때', daysAgo: 0.5, views: 64,
    doc: [
      p('처음 가격을 정할 때 가장 흔한 실수는 재료비에서 출발하는 것이다. 재료비는 바닥일 뿐 기준이 되지 못한다.'),
      p('비슷한 경력의 작가가 비슷한 크기의 작품을 어디서 얼마에 팔았는지 세 군데만 찾아보면 범위가 나온다. 그 범위의 아래쪽에서 시작하고, 팔리는 속도를 보며 올린다.'),
      p('한 번 올린 가격은 내리지 않는다. 그래서 처음은 조금 낮게 시작하는 편이 길게 보면 낫다.'),
    ],
  },
  {
    title: '이번 달 칼럼 필진을 모십니다', daysAgo: 0.8, views: 41,
    doc: [p('현장에서 일하는 큐레이터·작가·기획자의 긴 글을 기다립니다. 쓰고 싶은 주제가 있으면 1:1 문의로 알려 주세요.')],
  },
];

async function resolveDoc(nodes: Node[], token: string): Promise<Node[]> {
  const out: Node[] = [];
  for (const n of nodes) {
    if (typeof n.$fig === 'string') {
      const u = await upload(token, n.$fig);
      out.push({ type: 'figure', attrs: { src: u.url, width: u.width, height: u.height, alt: '', caption: n.caption ?? '', size: 'text' } });
    } else out.push(n);
  }
  return out;
}

interface SeedRecord { userId: number; tabId: number | null; wasOn: string | null }

async function fill() {
  if (await prisma.appSetting.findUnique({ where: { key: SETTING_KEY } })) {
    console.log('이미 채워져 있습니다. 다시 채우려면 먼저 --clean 으로 지우세요.');
    return;
  }
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN', deletedAt: null }, orderBy: { id: 'asc' }, select: { id: true, role: true } });
  if (!admin) throw new Error('관리자 계정이 없습니다(seed.ts 를 먼저).');
  const A = tokenFor(admin);

  // 1) [칼럼] 탭 — 있으면 그대로 쓰고, 없으면 만든다(만든 것만 적어 둔다)
  let tab = await prisma.postCategory.findFirst({ where: { name: '칼럼' }, select: { id: true } });
  let createdTab: number | null = null;
  if (!tab) {
    const t = await call<{ id: number }>('POST', '/community/categories', A, { name: '칼럼', writePolicy: 'writers', layout: 'card', allowAnonymous: false, description: '현장의 사람들이 쓰는 긴 글' });
    await prisma.postCategory.update({ where: { id: t.id }, data: { order: -10 } });   // 맨 앞
    tab = { id: t.id };
    createdTab = t.id;
  }

  // 2) 가상 필진
  const email = `moon${DOMAIN}`;
  if (await prisma.user.findUnique({ where: { email } })) throw new Error(`${email} 가 남아 있습니다 — --clean 뒤 다시 돌려 주세요.`);
  const u = await prisma.user.create({ data: { email, name: '문서진', nickname: '문서진', role: 'VISITOR', provider: 'LOCAL' } });
  const record: SeedRecord = { userId: u.id, tabId: createdTab, wasOn: (await prisma.appSetting.findUnique({ where: { key: MEMBERS_ONLY_KEY } }))?.value ?? null };
  await prisma.appSetting.create({ data: { key: SETTING_KEY, value: JSON.stringify(record) } });
  await call('PUT', `/community/writers/${u.id}`, A).catch(() => { /* 누구나 쓰는 탭이면 필요 없다 */ });
  const T = tokenFor({ id: u.id, role: 'VISITOR' });

  // 3) 글 — 실제 API 로(등록 검증·썸네일·사진 기록이 화면과 같은 길)
  const readers = await prisma.user.findMany({ where: { email: { endsWith: DOMAIN }, id: { not: u.id }, role: { not: 'ADMIN' } }, select: { id: true, role: true }, take: 3 });
  const made: number[] = [];
  for (const spec of POSTS) {
    const doc = { type: 'doc', content: await resolveDoc(spec.doc, T) };
    const r = await call<{ id: number }>('POST', '/community', T, { title: spec.title, doc, categoryId: tab.id });
    made.push(r.id);
    const at = new Date(Date.now() - spec.daysAgo * 86_400_000);
    await prisma.post.update({ where: { id: r.id }, data: { createdAt: at, updatedAt: at, viewCount: spec.views } });
  }
  // 댓글 — 회원에게만 보이는지 확인용(커뮤니티 데모 계정이 있으면)
  const comments = ['첫 문단 얘기, 지원서 다시 열어 봤어요.', '고친 예가 있어서 바로 이해됐습니다.', '다음 글 기다릴게요.'];
  for (let i = 0; i < readers.length; i++) {
    await call('POST', `/community/${made[0]}/comments`, tokenFor(readers[i]!), { body: comments[i] });
  }

  // 4) 스위치 켜기(개발자 도구와 같은 API)
  await call('PUT', '/admin/dev-settings', A, { columnMembersOnly: true });
  console.log(`채움: [칼럼] 탭 ${createdTab ? '새로 만듦' : '있던 것'}(id ${tab.id}) · 필진 문서진 · 글 ${made.length}(${made.join(', ')}) · 댓글 ${readers.length} · 칼럼 회원만 읽기 켬`);
  console.log(`비회원으로 열어 볼 글: /community/${made[0]}(긴 글) · /community/${made[1]} · /community/${made[2]}(짧은 글) · /community/${made[3]}(한 문단 — 벽 없음)`);
}

async function clean() {
  const row = await prisma.appSetting.findUnique({ where: { key: SETTING_KEY } });
  if (!row) { console.log('지울 것이 없습니다.'); return; }
  const rec = JSON.parse(row.value) as SeedRecord;
  const assets = await prisma.postAsset.findMany({ where: { userId: rec.userId }, select: { url: true } });
  const posts = await prisma.post.deleteMany({ where: { authorId: rec.userId } });
  await prisma.postDraft.deleteMany({ where: { authorId: rec.userId } });
  const files = await cleanupPostImages(assets.map((a) => a.url), rec.userId);
  await prisma.user.deleteMany({ where: { id: rec.userId } });
  if (rec.tabId) await prisma.postCategory.deleteMany({ where: { id: rec.tabId } });
  // 스위치는 채우기 전 상태로
  if (rec.wasOn == null) await prisma.appSetting.deleteMany({ where: { key: MEMBERS_ONLY_KEY } });
  else await prisma.appSetting.upsert({ where: { key: MEMBERS_ONLY_KEY }, update: { value: rec.wasOn }, create: { key: MEMBERS_ONLY_KEY, value: rec.wasOn } });
  await prisma.appSetting.delete({ where: { key: SETTING_KEY } });
  console.log(`지움: 글 ${posts.count} · 사진 파일 ${files} · 필진 1 · 탭 ${rec.tabId ? 1 : 0} · 스위치 ${rec.wasOn == null ? '끔' : '원래대로'}`);
}

async function main() {
  assertLocal();
  if (process.argv.includes('--clean')) await clean();
  else await fill();
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
