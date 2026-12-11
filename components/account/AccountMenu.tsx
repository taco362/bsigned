import { ROLE_LABELS, shortAddress } from "@/lib/domain/auth";
import { getSession } from "@/lib/server/auth";

/**
 * 헤더의 로그인 상태. 세션 쿠키를 읽으므로 레이아웃에서 <Suspense> 안에 둔다.
 * 이름·역할·연동 지갑(축약)·로그아웃 버튼을 보여준다.
 */
export async function AccountMenu() {
  const session = await getSession();
  if (!session) {
    return (
      <a href="/api/auth/login?returnTo=%2F" className="rounded-full border-2 border-current px-3 py-1 text-sm font-semibold">
        로그인
      </a>
    );
  }
  const roles = session.roles.length ? session.roles.map((r) => ROLE_LABELS[r]).join("·") : "역할 없음";
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="font-semibold" title={session.username}>
        {session.name}
      </span>
      <span className="rounded-full border border-current px-2 py-0.5 text-xs">{roles}</span>
      <span className="font-mono text-xs" title={session.wallet ?? undefined}>
        {session.wallet ? shortAddress(session.wallet) : "지갑 미연동"}
      </span>
      <form action="/api/auth/logout" method="post">
        <button type="submit" className="rounded-full border-2 border-current px-3 py-1 text-sm font-semibold">
          로그아웃
        </button>
      </form>
    </div>
  );
}
