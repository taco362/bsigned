import { Suspense } from "react";
import { listKeysOf } from "@/lib/server/appraisers";
import { requirePageRole } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { KeyManager } from "./_components/KeyManager";

/** 감정사 키 관리 (appraiser): 키 생성·암호화·보관·등록, keystore 가져오기 */
export default function KeysPage() {
  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold">감정사 키 관리</h1>
      <Suspense fallback={<p className="text-sm">불러오는 중…</p>}>
        <KeysContent />
      </Suspense>
    </main>
  );
}

async function KeysContent() {
  const session = await requirePageRole("appraiser", "/keys");
  if (!session) return <p className="rounded-md border-2 p-3">감정사 권한이 있는 계정만 키를 관리할 수 있습니다.</p>;
  return <KeyManager sub={session.sub} username={session.username} serverKeys={listKeysOf(getDb(), session.sub)} />;
}
