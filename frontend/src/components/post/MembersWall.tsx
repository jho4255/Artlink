import { Link } from 'react-router-dom';
import KakaoLoginButton from '@/components/shared/KakaoLoginButton';
import { setPostLoginRedirect } from '@/lib/postLoginRedirect';

/**
 * 칼럼 '회원만 읽기'의 벽 (2026-12-07, 규칙 95) — 비회원에게 앞부분이 끝나는 자리에.
 * 세 길 모두 떠나기 전에 돌아올 곳(`returnTo` — 이어 읽을 자리가 붙은 이 글)을 적어 둔다:
 * 카카오(새 계정이면 회원 정보 입력을 거쳐) · 이메일 가입 · 로그인 → 로그인·가입이 끝나면 이 글의 끊긴 자리로.
 * ⚠️ 설명 문구를 더하지 말 것(사용자: '남은 분량 약 N분 · 사진 N장' 도 뺐다).
 */
export default function MembersWall({ returnTo }: { returnTo: string }) {
  const remember = () => setPostLoginRedirect(returnTo);
  return (
    <section data-members-wall aria-labelledby="members-wall-title" className="mx-auto max-w-[680px] border-t border-gray-900 pt-9 text-center md:pt-10">
      <h2 id="members-wall-title" className="text-[20px] font-bold tracking-tight text-gray-900 md:text-[24px]">가입하고 이어서 읽기</h2>
      <div className="mx-auto mt-6 flex max-w-[360px] flex-col gap-2.5 md:mt-7">
        <KakaoLoginButton label="카카오로 시작하기" onStart={remember} />
        <Link
          to="/signup/email"
          onClick={remember}
          className="flex h-12 w-full items-center justify-center rounded-lg border border-gray-300 text-sm font-semibold text-gray-800 transition-colors hover:border-gray-900"
        >이메일로 가입</Link>
      </div>
      <p className="mt-5 text-[14px] text-gray-500">
        이미 회원이라면 <Link to="/login" onClick={remember} className="font-semibold text-gray-900 underline underline-offset-4">로그인</Link>
      </p>
    </section>
  );
}
