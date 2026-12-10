import StoryRail from '@/components/story/StoryRail';
import HomeColumn from './HomeColumn';
import { useHomeColumn } from './useHomeColumn';

/**
 * PC 홈의 [ArtStory 반 | 칼럼 반] 줄 (2026-12-10, 규칙 96 — 사용자: "ArtStory 를 반으로 줄이고 그 우측에 칼럼").
 *
 * - ⚠️ 두 칸으로 나눌지는 화면 폭이 아니라 **줄의 실제 폭**으로 정한다 — 컨테이너 쿼리(`@container/home` · `@4xl/home:` = 56rem/896px).
 *   로그인하면 lg 이상에서 오른쪽 사이드바가 224px 을 먹어 같은 화면 폭이라도 줄이 좁다(1024 회원 704px). 뷰포트 분기(`lg:`)로 나누면
 *   그 화면에서 반쪽이 328px 로 뭉개진다. 896px 보다 좁으면 위아래로 쌓는다(소식 한 줄 전체 → 그 아래 칼럼 한 줄 전체).
 * - 받는 동안은 나눠 둔다 — 늦게 온 칼럼 때문에 소식 줄이 줄어드는 일이 없게(실서버엔 칼럼이 있다). 칼럼이 비었거나 실패하면 소식 줄이 한 줄 전체(예전 모습).
 * - ⚠️ 칸을 div 로 감싸지 말 것 — 소식 줄은 실패하면 `null` 이라, 남은 칸이 `only-child` 로 한 줄 전체를 써야 한다.
 * - 칸 사이 `gap-x-12` 는 아래 칸들(`home-widgets`, md:gap-x-12)과 같아 세로 선이 이어진다.
 */
export default function StoryColumnRow() {
  const { data, isLoading } = useHomeColumn();
  const split = isLoading || (data?.posts.length ?? 0) > 0;
  return (
    <div className="@container/home">
      <div
        data-testid="home-story-column"
        className={`grid grid-cols-1 gap-y-12 [&>*]:min-w-0 ${split ? '@4xl/home:grid-cols-2 @4xl/home:gap-x-12 @4xl/home:[&>*:only-child]:col-span-2' : ''}`}
      >
        <StoryRail split={split} />
        {split && <HomeColumn />}
      </div>
    </div>
  );
}
