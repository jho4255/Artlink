/**
 * 히어로 배너 순서 바꾸기(2026-12-10, 사용자: "admin 계정에서 히어로배너간 순서바꾸는 기능") — 관리자 [히어로 관리] 목록의 ↑↓.
 * 서버 `PUT /hero-slides/order {ids}`(목록 전체 — 그 사이 넣거나 지웠으면 409, backend `hero.test.ts`).
 * 예전엔 폼의 숫자 '순서' 칸뿐이라, 같은 숫자(기본 0)끼리는 순서가 정해지지 않았고 고칠 때마다 그 숫자로 덮었다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const src = (p: string) => readFileSync(join(__dirname, '..', p), 'utf-8');
const my = src('pages/MyPage.tsx');
const section = my.slice(my.indexOf('function HeroManageSection('), my.indexOf('function GotmManageSection('));

describe('관리자 [히어로 관리] — 순서', () => {
  it('★ 숫자 순서 칸은 없다 — 폼은 순서를 보내지 않는다(옮겨 둔 자리를 고치기가 덮지 않게 · 새 슬라이드는 서버가 맨 끝에)', () => {
    expect(section).not.toMatch(/placeholder="순서"/);
    expect(section).not.toMatch(/\border: (0|s\.order)\b/);
    expect(section).toMatch(/api\.post\('\/hero-slides', form\)/);
    expect(section).toMatch(/api\.patch\(`\/hero-slides\/\$\{editingId\}`, form\)/);
  });
  it('★ ↑↓ 는 목록 전체를 보낸다 — 홈 배너와 같은 캐시를 먼저 옮기고(낙관적) 실패하면 되돌린다', () => {
    expect(section).toMatch(/api\.put\('\/hero-slides\/order', \{ ids \}\)/);
    expect(section).toMatch(/onMutate:[\s\S]*cancelQueries\(\{ queryKey: \['hero-slides'\] \}\)[\s\S]*setQueryData\(\['hero-slides'\]/);
    expect(section).toMatch(/onError:[\s\S]*if \(ctx\?\.prev\) queryClient\.setQueryData\(\['hero-slides'\], ctx\.prev\)/);
    expect(section).toMatch(/onSettled: \(\) => queryClient\.invalidateQueries\(\{ queryKey: \['hero-slides'\] \}\)/);
    // 홈 배너도 같은 키 — 바꾸면 홈에서도 그 순서로 돈다
    expect(src('components/home/HeroSlider.tsx')).toMatch(/queryKey: \['hero-slides'\]/);
  });
  it('★ 단추 — 이름이 있고(화면 낭독기·E2E) 맨 앞의 ↑·맨 뒤의 ↓ 는 잠긴다 · 누르는 동안 겹쳐 보내지 않는다', () => {
    expect(section).toMatch(/aria-label=\{`\$\{s\.title\?\.trim\(\) \|\| '슬라이드'\} 앞으로`\}/);
    expect(section).toMatch(/aria-label=\{`\$\{s\.title\?\.trim\(\) \|\| '슬라이드'\} 뒤로`\}/);
    expect(section).toMatch(/disabled=\{i === 0\}/);
    expect(section).toMatch(/disabled=\{i === slides\.length - 1\}/);
    expect(section).toMatch(/if \(to < 0 \|\| to >= slides\.length \|\| moveMutation\.isPending\) return;/);
    // 끌어 옮기기는 두지 않는다(휴대폰에서 스크롤과 싸운다 — 시리즈 순서와 같은 판단)
    expect(section).not.toMatch(/draggable|onDragStart/);
  });
});
