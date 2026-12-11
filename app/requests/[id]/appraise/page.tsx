import Link from "next/link";
import { Suspense } from "react";
import { ROLES, type Role } from "@/lib/appraisal-protocol";
import { listAppraisals } from "@/lib/server/appraisals";
import { getApprovedKey } from "@/lib/server/appraisers";
import { requirePageRole } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { getRequest } from "@/lib/server/requests";
import { AppraiseForm } from "./_components/AppraiseForm";

/** 감정 결과 작성·서명 (appraiser) */
export default function AppraisePage({ params }: PageProps<"/requests/[id]/appraise">) {
  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold">감정 서명</h1>
      <Suspense fallback={<p className="text-sm">불러오는 중…</p>}>
        <AppraiseContent params={params} />
      </Suspense>
    </main>
  );
}

const notice = (text: string, id?: string) => (
  <div className="flex flex-col gap-3">
    <p className="rounded-md border-2 p-3">{text}</p>
    {id && (
      <Link href={`/requests/${id}`} className="underline">
        신청 상세로
      </Link>
    )}
  </div>
);

async function AppraiseContent({ params }: Pick<PageProps<"/requests/[id]/appraise">, "params">) {
  const { id } = await params;
  const session = await requirePageRole("appraiser", `/requests/${id}/appraise`);
  if (!session) return notice("감정사 권한이 있는 계정만 서명할 수 있습니다.");
  const db = getDb();
  const request = getRequest(db, id);
  if (!request) return notice("감정 신청을 찾을 수 없습니다.");
  if (request.status !== "open") return notice("이미 마감된 신청입니다.", id);
  const appraisals = listAppraisals(db, id);
  if (appraisals.some((a) => a.appraiserId === session.sub)) return notice("이 신청에서 이미 한 항목에 서명했습니다.", id);
  const key = getApprovedKey(db, session.sub);
  if (!key) return notice("승인된 키가 없습니다. 키 관리에서 키를 등록하고 관리자 승인을 받으세요.");
  const takenRoles = appraisals.map((a) => a.role);
  const freeRoles = ROLES.filter((r) => !takenRoles.includes(r)) as Role[];
  if (freeRoles.length === 0) return notice("모든 항목이 이미 서명되었습니다.", id);

  return (
    <AppraiseForm
      request={{ chainId: request.chainId, nftContract: request.nftContract, tokenId: request.tokenId, requestId: request.requestId }}
      appraiserId={session.sub}
      approvedPublicKey={key.publicKey}
      freeRoles={freeRoles}
    />
  );
}
