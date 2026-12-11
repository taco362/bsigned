import Link from "next/link";
import { Suspense } from "react";
import { ROLES } from "@/lib/appraisal-protocol";
import { formatDateTime, KEY_STATUS_LABELS, KEY_STATUS_TONE, REQUEST_STATUS_LABELS } from "@/lib/domain/labels";
import { listAppraiserKeys } from "@/lib/server/appraisers";
import { requirePageRole } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { listRequests } from "@/lib/server/requests";
import { MonoValue } from "@/components/ui/MonoValue";
import { ActionButton } from "./_components/ActionButton";

/** 감정 관리 (appraisal-admin): 감정사 키 승인·폐기, 신청 목록과 인증서 발급. 최소 형태 */
export default function AdminPage() {
  return (
    <main className="flex flex-col gap-8">
      <h1 className="text-3xl sm:text-4xl">감정 관리</h1>
      <Suspense fallback={<p className="text-sm">불러오는 중…</p>}>
        <AdminContent />
      </Suspense>
    </main>
  );
}

async function AdminContent() {
  const session = await requirePageRole("appraisal-admin", "/admin");
  if (!session) return <p className="notice-warn">감정 관리자 권한이 있는 계정만 볼 수 있습니다.</p>;
  const db = getDb();
  const keys = listAppraiserKeys(db);
  const requests = listRequests(db);

  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">감정사 키</h2>
        {keys.length === 0 ? (
          <p className="text-sm">등록된 키가 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b-2 border-ink">
                  <th className="py-1 pr-3">감정사</th>
                  <th className="pr-3">공개키</th>
                  <th className="pr-3">상태</th>
                  <th className="pr-3">등록 / 승인 / 폐기</th>
                  <th>동작</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.publicKey} className="border-b border-zinc-200 align-top dark:border-zinc-800">
                    <td className="py-2 pr-3">{k.name}</td>
                    <td className="pr-3">
                      <MonoValue value={k.publicKey} />
                    </td>
                    <td className={`pr-3 font-semibold ${KEY_STATUS_TONE[k.status]}`}>{KEY_STATUS_LABELS[k.status]}</td>
                    <td className="pr-3 text-xs">
                      {formatDateTime(k.createdAt)}
                      <br />
                      {formatDateTime(k.approvedAt)}
                      <br />
                      {formatDateTime(k.revokedAt)}
                    </td>
                    <td className="flex flex-wrap gap-2 py-2">
                      {k.status === "pending" && (
                        <ActionButton url={`/api/admin/appraisers/${encodeURIComponent(k.appraiserId)}/approve`} label="승인" />
                      )}
                      {k.status !== "revoked" && (
                        <ActionButton
                          url={`/api/admin/appraisers/${encodeURIComponent(k.appraiserId)}/revoke`}
                          label="폐기"
                          confirmText={`${k.name}의 키를 폐기합니다. 폐기한 키로는 더 이상 서명·발급할 수 없습니다. 계속할까요?`}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">감정 신청</h2>
        {requests.length === 0 ? (
          <p className="text-sm">감정 신청이 없습니다. B-SIDE 마켓에서 신청하면 여기에 나옵니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b-2 border-ink">
                  <th className="py-1 pr-3">신청</th>
                  <th className="pr-3">토큰</th>
                  <th className="pr-3">신청자 지갑</th>
                  <th className="pr-3">상태</th>
                  <th className="pr-3">서명</th>
                  <th>인증서</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.requestId} className="border-b border-zinc-200 align-top dark:border-zinc-800">
                    <td className="py-2 pr-3">
                      <Link href={`/requests/${r.requestId}`} className="font-mono underline">
                        {r.requestId.slice(0, 8)}
                      </Link>
                      <div className="text-xs">{formatDateTime(r.createdAt)}</div>
                    </td>
                    <td className="pr-3">#{r.tokenId}</td>
                    <td className="pr-3">
                      <MonoValue value={r.requesterWallet} head={6} tail={4} />
                    </td>
                    <td className="pr-3 font-semibold">{REQUEST_STATUS_LABELS[r.status]}</td>
                    <td className="pr-3">
                      {r.signedRoles.length}/{ROLES.length}
                      <div className="text-xs">{r.signedRoles.join(", ") || "-"}</div>
                    </td>
                    <td className="py-2">
                      {r.certificateId ? (
                        <Link href={`/certificates/${r.certificateId}`} className="underline">
                          인증서 보기
                        </Link>
                      ) : r.status === "open" && r.signedRoles.length === ROLES.length ? (
                        <ActionButton url={`/api/requests/${r.requestId}/certificate`} label="인증서 발급" />
                      ) : (
                        <span className="text-xs">서명 대기</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
