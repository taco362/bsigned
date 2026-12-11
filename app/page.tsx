import Link from "next/link";
import { Suspense } from "react";
import { ROLES } from "@/lib/appraisal-protocol";
import { hasRole, ROLE_LABELS, type AccountSession } from "@/lib/domain/auth";
import { formatDateTime, KEY_STATUS_LABELS, REQUEST_STATUS_LABELS } from "@/lib/domain/labels";
import { MARKET_URL } from "@/lib/config";
import { listKeysOf } from "@/lib/server/appraisers";
import { requirePageSession } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { listRequests, listRequestsBy, type AppraisalRequest } from "@/lib/server/requests";

/** 첫 화면: 로그인 사용자 역할에 따른 안내 (내 신청 / 감정 대기열 / 관리) */
export default function HomePage() {
  return (
    <main className="flex flex-col gap-8">
      <Suspense fallback={<p className="text-sm">불러오는 중…</p>}>
        <Home />
      </Suspense>
    </main>
  );
}

async function Home() {
  const session = await requirePageSession("/");
  const roles = session.roles.map((r) => ROLE_LABELS[r]).join(", ") || "역할 없음";
  return (
    <>
      <h1 className="text-3xl font-bold">
        현재 로그인: {session.name} ({roles})
      </h1>
      {hasRole(session, "member") && <MyRequests session={session} />}
      {hasRole(session, "appraiser") && <AppraiserQueue session={session} />}
      {hasRole(session, "appraisal-admin") && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">관리</h2>
          <p className="text-sm">
            감정사 키 승인·폐기와 인증서 발급은{" "}
            <Link href="/admin" className="underline">
              감정 관리
            </Link>
            에서 합니다.
          </p>
        </section>
      )}
    </>
  );
}

function RequestRow({ r, action }: { r: AppraisalRequest; action?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-md border-2 p-3 text-sm">
      <span>
        <Link href={`/requests/${r.requestId}`} className="font-semibold underline">
          토큰 #{r.tokenId}
        </Link>{" "}
        · {REQUEST_STATUS_LABELS[r.status]} · 서명 {r.signedRoles.length}/{ROLES.length} · {formatDateTime(r.createdAt)}
      </span>
      <span className="flex gap-3">
        {r.certificateId && (
          <Link href={`/certificates/${r.certificateId}`} className="underline">
            인증서 보기
          </Link>
        )}
        {action}
      </span>
    </li>
  );
}

function MyRequests({ session }: { session: AccountSession }) {
  const requests = listRequestsBy(getDb(), session.sub);
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">내 감정 신청</h2>
      <p className="text-sm">
        감정 신청은{" "}
        <a href={MARKET_URL} className="underline">
          B-SIDE 마켓
        </a>
        의 내 NFT에서 합니다.
      </p>
      {requests.length === 0 ? (
        <p className="text-sm">아직 신청한 감정이 없습니다.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {requests.map((r) => (
            <RequestRow key={r.requestId} r={r} />
          ))}
        </ul>
      )}
    </section>
  );
}

function AppraiserQueue({ session }: { session: AccountSession }) {
  const db = getDb();
  const active = listKeysOf(db, session.sub).find((k) => k.status !== "revoked");
  const open = listRequests(db, "open");
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">감정 대기열</h2>
      {active?.status !== "approved" && (
        <p className="rounded-md border-2 p-3 text-sm">
          서명하려면 승인된 키가 필요합니다. 현재 키 상태: {active ? KEY_STATUS_LABELS[active.status] : "없음"} ·{" "}
          <Link href="/keys" className="underline">
            키 관리
          </Link>
        </p>
      )}
      {open.length === 0 ? (
        <p className="text-sm">감정을 기다리는 신청이 없습니다.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {open.map((r) => (
            <RequestRow
              key={r.requestId}
              r={r}
              action={
                <Link href={`/requests/${r.requestId}/appraise`} className="rounded-full border-2 px-3 py-0.5 font-semibold">
                  감정하기
                </Link>
              }
            />
          ))}
        </ul>
      )}
    </section>
  );
}
