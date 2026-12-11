import { Suspense } from "react";

const MESSAGES: Record<string, string> = {
  unavailable: "로그인 서버(Keycloak)에 연결할 수 없습니다. Keycloak이 실행 중인지 확인한 뒤 다시 시도하세요.",
  expired: "로그인 요청이 만료되었거나 확인할 수 없습니다. 다시 로그인하세요.",
  callback: "로그인 응답을 확인하지 못했습니다. 다시 로그인하세요.",
};

/** 로그인 실패 안내. 원인 세부 내용은 서버 로그에만 남긴다 */
export default function AuthErrorPage({ searchParams }: PageProps<"/auth/error">) {
  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold">로그인 실패</h1>
      <Suspense fallback={null}>
        <Reason searchParams={searchParams} />
      </Suspense>
      <div>
        <a href="/api/auth/login?returnTo=%2F" className="rounded-full border-2 px-4 py-2 font-semibold">
          다시 로그인
        </a>
      </div>
    </main>
  );
}

async function Reason({ searchParams }: Pick<PageProps<"/auth/error">, "searchParams">) {
  const reason = (await searchParams).reason;
  const message = (typeof reason === "string" && MESSAGES[reason]) || MESSAGES.callback;
  return <p className="rounded-md border-2 p-3">{message}</p>;
}
