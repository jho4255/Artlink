import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import api from '@/lib/axios';
import Thumb from '@/components/shared/Thumb';
import { getDday, regionLabels } from '@/lib/utils';
import type { Exhibition } from '@/types';

/**
 * 마감임박 공모 — PC 홈 아래 칸(인기글 옆). 휴대폰·앱 홈에는 없다(2026-12-10 사용자 결정 — 그 탭 자리에 칼럼, 규칙 96).
 * `/exhibitions?scope=open` 은 이미 마감일 오름차순(=임박순)이라 앞에서부터 자른다.
 * 이미 지난 것(dday<0)·수동마감은 scope=open 에서 서버가 걸러준다.
 * ⚠️ 카드는 진짜 링크(`<a href>`)여야 한다(2026-12-27, 규칙 101) — 누를 때 옮기는 `<article onClick>` 이면 검색 로봇이 공고 주소를 못 찾고 새 탭으로도 못 연다.
 *    카드 안에 단추를 넣게 되면 링크 안이 아니라 옆에 둘 것(링크 속 단추는 둘 다 눌린다).
 */
const ddayLabel = (d: number) => (d === 0 ? 'D-day' : d > 0 ? `D-${d}` : '마감');

export default function ClosingSoonExhibitions() {
  const { data = [] } = useQuery<Exhibition[]>({
    queryKey: ['exhibitions', 'home-closing'],
    queryFn: () => api.get('/exhibitions?scope=open').then((r) => r.data),
  });

  const items = data.filter((e) => getDday(e.deadline) >= 0).slice(0, 4);
  if (items.length === 0) return null;

  return (
    <section>
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-lg font-serif text-gray-900">마감임박 공모</h2>
        <Link to="/exhibitions" className="text-xs text-gray-500 hover:text-gray-900">전체 →</Link>
      </div>
      <div className="space-y-3">
        {items.map((ex) => {
          const d = getDday(ex.deadline);
          const urgent = d <= 3;
          return (
            <Link key={ex.id} to={`/exhibitions/${ex.id}`} className="group flex gap-3">
              <div className="h-16 w-16 shrink-0 overflow-hidden rounded bg-gray-100">
                <Thumb src={ex.imageUrl || ex.gallery?.mainImage || ''} alt={ex.title}
                  className="h-full w-full object-cover group-hover:opacity-80 transition-opacity" loading="lazy" />
              </div>
              <div className="min-w-0">
                <span className={`inline-block rounded-sm px-1.5 py-0.5 text-[10px] font-bold ${urgent ? 'bg-accent text-white' : 'bg-gray-100 text-gray-600'}`}>
                  {ddayLabel(d)}
                </span>
                <h3 className="mt-0.5 truncate font-serif text-[15px] text-gray-900 group-hover:underline">{ex.title}</h3>
                <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-gray-400">
                  <MapPin size={11} className="shrink-0" />
                  <span className="truncate">{ex.gallery?.name || regionLabels[ex.region] || ''}</span>
                </p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
