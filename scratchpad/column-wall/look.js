/**
 * 칼럼 '회원만 읽기'(규칙 95) 눈으로 보기 + 흐름 확인 — 비회원 벽 · 짧은 글/다른 탭은 벽 없음 · 벽의 세 길이 돌아올 곳을 적는가 ·
 * 로그인하면 이 글의 끊긴 자리로 · 관리자 [개발자 도구] 스위치 끄기/켜기.
 *   node scratchpad/column-wall/look.js [chromium|webkit] [desktop|mobile]
 * 결과: scratchpad/column-wall/out/<engine>-<form>-<name>.png
 * ⚠️ 데모 DB 전용 — `seed-column-demo.ts` 가 만든 글. 로그인은 시드 '일반'·관리자(로컬 개발자 로그인). 스위치는 끝에 켜 둔 상태로 되돌린다.
 */
const { BASE, API, session, launch, devices, path, fs } = require('../community-editor/lib');
const engine = process.argv[2] || 'chromium';
const form = process.argv[3] || 'desktop';
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });

async function columnPosts() {
  const tabs = await (await fetch(`${API}/community/categories`)).json();
  const col = (Array.isArray(tabs) ? tabs : tabs.categories || []).find((t) => t.name === '칼럼');
  if (!col) throw new Error('칼럼 탭 없음 — seed-column-demo.ts 를 먼저');
  const j = await (await fetch(`${API}/community?category=${col.slug}&sort=recent`)).json();
  const by = (t) => (j.posts || []).find((p) => p.title === t);
  const other = (await (await fetch(`${API}/community?sort=recent`)).json()).posts.find((p) => p.category?.id !== col.id);
  return { long: by('작가 노트, 갤러리는 어디까지 읽을까'), mid: by('포트폴리오 첫 장에 무엇을 둘까'), one: by('이번 달 칼럼 필진을 모십니다'), other };
}
async function adminSession() {
  const r = await fetch(`${API}/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@artlink.com' }) });
  const j = await r.json();
  return session({ ...j.user });
}

(async () => {
  const posts = await columnPosts();
  const browser = await launch(engine);
  const errors = [];
  const checks = [];
  const ok = (cond, msg) => { checks.push(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) errors.push(`실패: ${msg}`); };
  const mk = async (storageState) => {
    const opts = form === 'mobile' ? { ...devices['iPhone 13'], storageState } : { viewport: { width: 1280, height: 900 }, storageState };
    if (engine === 'chromium' && form === 'mobile') delete opts.defaultBrowserType;
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_ABORTED|kakao/i.test(m.text())) errors.push(`console: ${m.text().slice(0, 200)}`); });
    return { ctx, page };
  };
  const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, `${engine}-${form}-${name}.png`), ...opts });
  const bodyCount = (page) => page.locator('[data-post-body] .post-body > *').count();

  // 1) 비회원 — 긴 칼럼: 앞 3덩어리 · 흐림 · 벽 · 댓글 칸 없음 · 숨긴 글은 화면 어디에도
  const g = await mk(undefined);
  const detail = g.page.waitForResponse((r) => /\/api\/community\/\d+$/.test(new URL(r.url()).pathname) && r.request().method() === 'GET');
  await g.page.goto(`${BASE}/community/${posts.long.id}`);
  const res = await (await detail).json();
  await g.page.locator('[data-members-wall]').waitFor();
  ok(res.preview && res.preview.from === 3, `응답 preview.from = 3 (${JSON.stringify(res.preview)})`);
  ok((await bodyCount(g.page)) === 3, `본문 덩어리 3개 (${await bodyCount(g.page)})`);
  ok(await g.page.locator('[data-preview-fade]').isVisible(), '본문 끝 흐림');
  ok((await g.page.locator('#comments').count()) === 0, '댓글 칸 없음');
  ok(!(await g.page.content()).includes('첫 문단에 넣을 세 가지'), '숨긴 소제목이 페이지에 없다');
  ok((await g.page.getByText('댓글 3').count()) > 0, '댓글 수는 보인다');
  const wall = g.page.locator('[data-members-wall]');
  ok(await wall.getByRole('heading', { name: '가입하고 이어서 읽기' }).isVisible(), '벽 제목');
  ok(await wall.getByRole('button', { name: '카카오로 시작하기' }).isVisible(), '[카카오로 시작하기]');
  ok(await wall.getByRole('link', { name: '이메일로 가입' }).isVisible(), '[이메일로 가입]');
  // 벽이 화면 안에서 잘리지 않는가(가로 넘침)
  const overflow = await g.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(overflow <= 0, `가로 넘침 없음 (${overflow}px)`);
  await shot(g.page, '1-guest-full', { fullPage: true });
  await wall.scrollIntoViewIfNeeded();
  await g.page.evaluate(() => window.scrollBy(0, -260));
  await g.page.waitForTimeout(200);
  await shot(g.page, '2-guest-wall');

  // 2) 벽의 세 길이 돌아올 곳을 적는가 — 카카오(바깥으로 가는 요청은 끊는다) · 이메일 가입
  // 204 로 답하면 이동이 취소돼 이 페이지에 남는다(끊으면 오류 페이지로 가 sessionStorage 를 못 읽는다)
  await g.page.route(/kakao\.com/, (r) => r.fulfill({ status: 204, body: '' }));
  await g.page.evaluate(() => sessionStorage.removeItem('post_login_redirect'));
  await wall.getByRole('button', { name: '카카오로 시작하기' }).click().catch(() => {});
  await g.page.waitForTimeout(400);
  const kakaoRedirect = await g.page.evaluate(() => sessionStorage.getItem('post_login_redirect')).catch(() => null);
  ok(kakaoRedirect === `/community/${posts.long.id}?from=3`, `카카오 → 돌아올 곳 (${kakaoRedirect})`);
  await g.ctx.close();

  const e = await mk(undefined);
  await e.page.goto(`${BASE}/community/${posts.long.id}`);
  await e.page.locator('[data-members-wall]').getByRole('link', { name: '이메일로 가입' }).click();
  await e.page.waitForURL('**/signup/email');
  ok((await e.page.evaluate(() => sessionStorage.getItem('post_login_redirect'))) === `/community/${posts.long.id}?from=3`, '이메일 가입 → 돌아올 곳');
  await e.ctx.close();

  // 3) 로그인 → 끊긴 자리로(?from 은 떼고) · 전문 · 댓글
  const l = await mk(undefined);
  await l.page.goto(`${BASE}/community/${posts.long.id}`);
  await l.page.locator('[data-members-wall]').getByRole('link', { name: '로그인' }).click();
  await l.page.waitForURL('**/login');
  ok((await l.page.evaluate(() => sessionStorage.getItem('post_login_redirect'))) === `/community/${posts.long.id}?from=3`, '로그인 → 돌아올 곳');
  await l.page.getByRole('button', { name: /일반/ }).first().click();
  await l.page.waitForURL((u) => u.pathname === `/community/${posts.long.id}`);
  await l.page.locator('#comments').waitFor();
  await l.page.waitForFunction(() => !location.search.includes('from='), null, { timeout: 5000 }).catch(() => {});
  await l.page.waitForTimeout(400);
  ok(!l.page.url().includes('from='), `주소에서 ?from 을 뗐다 (${l.page.url()})`);
  ok((await l.page.locator('[data-members-wall]').count()) === 0, '벽 없음');
  ok((await bodyCount(l.page)) > 10, `전문 (${await bodyCount(l.page)}덩어리)`);
  const top = await l.page.locator('[data-post-body] .post-body > *').nth(3).evaluate((el) => el.getBoundingClientRect().top);
  ok(top > 40 && top < 260, `끊긴 자리(4번째 덩어리)가 화면 위쪽 (${Math.round(top)}px)`);
  ok((await l.page.locator('#comments li').count()) >= 3, '댓글이 보인다');
  await shot(l.page, '3-after-login');
  await l.ctx.close();

  // 4) 벽이 없어야 하는 글 — 한 문단 칼럼 · 다른 탭
  const n = await mk(undefined);
  await n.page.goto(`${BASE}/community/${posts.one.id}`);
  await n.page.locator('[data-post-body]').waitFor();
  ok((await n.page.locator('[data-members-wall]').count()) === 0, '한 문단 칼럼은 벽 없음');
  ok((await n.page.locator('#comments').count()) === 1, '한 문단 칼럼은 댓글 칸 있음');
  await n.page.goto(`${BASE}/community/${posts.other.id}`);
  await n.page.locator('[data-post-body]').waitFor();
  ok((await n.page.locator('[data-members-wall]').count()) === 0, `다른 탭 글은 벽 없음 (${posts.other.category?.name})`);
  await n.page.goto(`${BASE}/community/${posts.mid.id}`);
  await n.page.locator('[data-members-wall]').waitFor();
  ok((await bodyCount(n.page)) === 2, `중간 글은 앞 2덩어리 (${await bodyCount(n.page)})`);
  await n.ctx.close();

  // 5) 관리자 [개발자 도구] — 끄면 비회원도 전부 · 다시 켜기
  const adm = await adminSession();
  const a = await mk(adm.storage);
  await a.page.goto(`${BASE}/mypage?tab=dev-tools`);
  const card = a.page.locator('[data-dev-column]');
  await card.waitFor();
  const sw = card.getByRole('switch', { name: '칼럼 회원만 읽기' });
  await sw.waitFor();
  ok((await sw.getAttribute('aria-checked')) === 'true', '스위치 켜짐(시드)');
  ok(await card.getByText('현재 활성화됨 — [칼럼] 탭에 적용 중').isVisible(), '켜짐 줄');
  await shot(a.page, '4-devtools-on', { fullPage: form === 'mobile' });
  await sw.click();
  await a.page.waitForFunction(() => document.querySelector('[data-dev-column] [role=switch]')?.getAttribute('aria-checked') === 'false');
  ok(await card.getByText('현재 비활성화됨 (기본값)').isVisible(), '꺼짐 줄');
  const off = await (await fetch(`${API}/community/${posts.long.id}`)).json();
  ok(off.preview === null && off.doc.content.length > 10, '끄면 비회원도 전문');
  await shot(a.page, '5-devtools-off');
  await sw.click();
  await a.page.waitForFunction(() => document.querySelector('[data-dev-column] [role=switch]')?.getAttribute('aria-checked') === 'true');
  const on = await (await fetch(`${API}/community/${posts.long.id}`)).json();
  ok(on.preview && on.preview.from === 3, '다시 켜면 앞부분만');
  await a.ctx.close();

  await browser.close();
  console.log(`[${engine} ${form}]`);
  console.log(checks.join('\n'));
  if (errors.length) { console.log('\n' + errors.join('\n')); process.exitCode = 1; }
})().catch((e) => { console.error(e); process.exitCode = 1; });
