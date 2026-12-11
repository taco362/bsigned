import Link from "next/link";
import { Suspense } from "react";
import { ROLE_LABELS as APPRAISAL_ROLE_LABELS, ROLES } from "@/lib/appraisal-protocol";
import { hasRole } from "@/lib/domain/auth";
import { formatDateTime, REQUEST_STATUS_LABELS } from "@/lib/domain/labels";
import { canViewRequest } from "@/lib/server/access";
import { listAppraisals } from "@/lib/server/appraisals";
import { requirePageSession } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { getRequest } from "@/lib/server/requests";
import { MonoValue } from "@/components/ui/MonoValue";

/** 신청 상세: 토큰·신청자 지갑, 항목 3개의 진행 상태, 인증서 링크 */
export default function RequestPage({ params }: PageProps<"/requests/[id]">) {
  return (
    <main className="flex flex-col gap-6">
      <Suspense fallback={<p className="text-sm">불러오는 중…</p>}>
        <RequestDetail params={params} />
      </Suspense>
    </main>
  );
}

async function RequestDetail({ params }: Pick<PageProps<"/requests/[id]">, "params">) {
  const { id } = await params;
  const session = await requirePageSession(`/requests/${id}`);
  const db = getDb();
  const request = getRequest(db, id);
  if (!request) return <p className="rounded-md border-2 p-3">감정 신청을 찾을 수 없습니다.</p>;
  if (!canViewRequest(session, request)) return <p className="rounded-md border-2 p-3">이 신청을 볼 권한이 없습니다.</p>;
  const appraisals = listAppraisals(db, id);
  const mine = appraisals.find((a) => a.appraiserId === session.sub);

  return (
    <>
      <h1 className="text-3xl font-bold">토큰 #{request.tokenId} 감정</h1>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md border-2 p-4 text-sm">
        <dt>상태</dt>
        <dd className="font-semibold">{REQUEST_STATUS_LABELS[request.status]}</dd>
        <dt>신청 ID</dt>
        <dd className="font-mono break-all">{request.requestId}</dd>
        <dt>NFT 컨트랙트</dt>
        <dd>
          <MonoValue value={request.nftContract} /> (Sepolia {request.chainId})
        </dd>
        <dt>신청자 지갑</dt>
        <dd>
          <MonoValue value={request.requesterWallet} />
        </dd>
        <dt>신청 시각</dt>
        <dd>{formatDateTime(request.createdAt)}</dd>
      </dl>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">감정 항목 ({request.signedRoles.length}/3)</h2>
        <ul className="flex flex-col gap-2">
          {ROLES.map((role) => {
            const a = appraisals.find((x) => x.role === role);
            return (
              <li key={role} className="rounded-md border-2 p-3 text-sm">
                <strong>{APPRAISAL_ROLE_LABELS[role]}</strong> ({role}) —{" "}
                {a ? (
                  <>
                    서명 완료: {a.name} · {formatDateTime(a.signedAt)}
                  </>
                ) : (
                  "서명 대기"
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <div className="flex flex-wrap gap-3">
        {request.certificateId && (
          <Link href={`/certificates/${request.certificateId}`} className="rounded-full border-2 px-4 py-2 font-semibold">
            인증서 보기
          </Link>
        )}
        {request.status === "open" && hasRole(session, "appraiser") && !mine && (
          <Link href={`/requests/${id}/appraise`} className="rounded-full border-2 px-4 py-2 font-semibold">
            이 신청 감정하기
          </Link>
        )}
        {mine && <p className="text-sm">내가 맡은 항목: {APPRAISAL_ROLE_LABELS[mine.role]} (서명 완료)</p>}
      </div>
    </>
  );
}
