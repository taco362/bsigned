import { Suspense } from "react";
import { ROLE_LABELS } from "@/lib/domain/auth";
import { requirePageSession } from "@/lib/server/auth";

/**
 * 첫 화면. 로그인이 필요하다. 로그인하지 않았으면 로그인으로 보내고,
 * Keycloak SSO 세션이 있으면(A에서 로그인) 입력 없이 돌아온다.
 * 역할별 안내(내 신청 / 감정 대기열 / 관리)는 B5에서 붙인다.
 */
export default function HomePage() {
  return (
    <main className="flex flex-col gap-6">
      <Suspense fallback={<p className="text-sm">불러오는 중…</p>}>
        <CurrentUser />
      </Suspense>
    </main>
  );
}

async function CurrentUser() {
  const session = await requirePageSession("/");
  const roles = session.roles.map((r) => ROLE_LABELS[r]).join(", ") || "역할 없음";
  return (
    <>
      <h1 className="text-3xl font-bold">
        현재 로그인: {session.name} ({roles})
      </h1>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md border-2 p-4 text-sm">
        <dt>아이디</dt>
        <dd>{session.username}</dd>
        <dt>사용자 ID (sub)</dt>
        <dd className="font-mono break-all">{session.sub}</dd>
        <dt>SSO 세션 (sid)</dt>
        <dd className="font-mono break-all">{session.sid}</dd>
        <dt>연동 지갑</dt>
        <dd className="font-mono break-all">{session.wallet ?? "미연동 (B-SIDE 마켓에서 연동한 뒤 다시 로그인)"}</dd>
        <dt>세션 만료</dt>
        <dd>{new Date(session.expiresAt * 1000).toLocaleString("ko-KR")}</dd>
      </dl>
    </>
  );
}
