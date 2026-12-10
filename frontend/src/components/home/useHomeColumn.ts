import { useQuery } from '@tanstack/react-query';
import api from '@/lib/axios';
import type { PostRowData } from '@/components/community/PostListItems';

/**
 * 홈 칼럼 칸의 데이터(2026-12-10, 규칙 96) — 칼럼 탭의 3편(고정한 글 먼저 → 최신 글, 공지 빼고), `GET /community/column`.
 * 어느 탭이 칼럼인가는 **서버가 정한다**('회원만 읽기'와 같은 판정 — 관리자가 탭 이름을 바꿔도 따라간다). 화면에서 탭 이름으로 찾지 말 것.
 * PC 줄(`StoryColumnRow` — 나눌지 정한다)과 칼럼 칸(`HomeColumn`)이 같은 캐시를 쓴다.
 */
export interface HomeColumnData { tab: { id: number; name: string; slug: string } | null; posts: PostRowData[] }

export function useHomeColumn() {
  return useQuery<HomeColumnData>({
    // ⚠️ 키를 'community' 로 시작하게 둘 것 — 글 등록·고치기·탭 옮기기·[고정]이 이미 ['community'] 를 무효화한다(고정하면 홈 칸 맨 앞이 바뀐다)
    queryKey: ['community', 'home-column'],
    queryFn: () => api.get('/community/column', { params: { limit: 3 } }).then((r) => r.data),
    staleTime: 60_000,
  });
}
