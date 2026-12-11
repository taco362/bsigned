import { Suspense } from "react";
import { trustedAppraisers } from "@/lib/server/appraisers";
import { getCertificate } from "@/lib/server/certificates";
import { getDb } from "@/lib/server/db";
import { CERTIFICATE_NOTICE } from "@/lib/domain/labels";
import { CertificateView } from "./_components/CertificateView";

/** 인증서 (공개): 본문, 감정사 3명, 집계 서명, 브라우저 검증 결과, 변조 테스트 */
export default function CertificatePage({ params }: PageProps<"/certificates/[id]">) {
  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold">감정 인증서</h1>
      <p className="rounded-md border-2 p-3 text-sm">{CERTIFICATE_NOTICE}</p>
      <Suspense fallback={<p className="text-sm">불러오는 중…</p>}>
        <CertificateContent params={params} />
      </Suspense>
    </main>
  );
}

async function CertificateContent({ params }: Pick<PageProps<"/certificates/[id]">, "params">) {
  const { id } = await params;
  const db = getDb();
  const certificate = /^[0-9a-f]{64}$/.test(id) ? getCertificate(db, id) : null;
  if (!certificate) return <p className="rounded-md border-2 p-3">인증서를 찾을 수 없습니다.</p>;
  return <CertificateView certificate={certificate} trusted={trustedAppraisers(db)} />;
}
