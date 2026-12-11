"use client";

// 인증서 표시와 브라우저 검증 (지시문 B5)
// - verifyCertificate를 이 브라우저에서 실행한다(서버 판단을 믿지 않고 직접 BLS 집계 검증).
// - 변조 테스트는 화면 사본만 바꾼다. 저장된 데이터는 바뀌지 않는다.
//   ① 결과 한 글자 변경 → certificateId(해시) 불일치로 실패
//   ② 결과 변경 + certificateId 재계산 → 해시는 맞지만 BLS 집계 서명 검증(페어링)에서 실패
import { useEffect, useState } from "react";
import {
  computeCertificateId,
  ROLE_LABELS,
  verifyCertificate,
  type Certificate,
  type TrustedAppraiser,
  type VerifyResult,
} from "@/lib/appraisal-protocol";
import { formatDateTime } from "@/lib/domain/labels";
import { MonoValue } from "@/components/ui/MonoValue";

interface Props {
  certificate: Certificate;
  trusted: TrustedAppraiser[];
}

interface Run {
  result: VerifyResult;
  ms: number;
}

function timedVerify(cert: Certificate, trusted: TrustedAppraiser[]): Run {
  const start = performance.now();
  const result = verifyCertificate(cert, trusted);
  return { result, ms: Math.round(performance.now() - start) };
}

/** 첫 감정 의견의 마지막 글자를 다른 글자로 바꾼 사본 */
function tamperOneChar(cert: Certificate): { copy: Certificate; before: string; after: string } {
  const copy = structuredClone(cert);
  const result = copy.appraisals[0].result as Record<string, unknown>;
  const before = String(result.opinion);
  const last = before.at(-1);
  const after = before.slice(0, -1) + (last === "다" ? "요" : "다");
  result.opinion = after;
  return { copy, before, after };
}

function ResultBox({ run, title }: { run: Run | null; title: string }) {
  if (!run) return <p className="rounded-md bg-paper px-3 py-2 text-sm text-ink">{title}: 검증 중…</p>;
  return (
    <p role="status" className={`rounded-md border-2 bg-paper px-3 py-2 text-sm ${run.result.ok ? "border-ok text-ok" : "border-danger text-danger"}`}>
      <strong>{title}: {run.result.ok ? "검증 성공" : "검증 실패"}</strong>
      {!run.result.ok && <> — {run.result.reason}</>}
      <span className="ml-2 text-xs">({run.ms}ms, 이 브라우저에서 실행)</span>
    </p>
  );
}

export function CertificateView({ certificate, trusted }: Props) {
  const [original, setOriginal] = useState<Run | null>(null);
  const [tamper, setTamper] = useState<{ label: string; detail: string; run: Run } | null>(null);

  useEffect(() => {
    // 첫 화면을 먼저 그린 뒤 페어링 계산을 한다
    const t = setTimeout(() => setOriginal(timedVerify(certificate, trusted)), 0);
    return () => clearTimeout(t);
  }, [certificate, trusted]);

  function runTamper(recomputeId: boolean) {
    const { copy, before, after } = tamperOneChar(certificate);
    if (recomputeId) {
      const { certificateId: _old, ...body } = copy;
      void _old;
      copy.certificateId = computeCertificateId(body);
    }
    setTamper({
      label: recomputeId ? "② 결과 변경 + 인증서 ID 재계산" : "① 결과 한 글자 변경",
      detail: `release 감정 의견: "${before}" → "${after}"`,
      run: timedVerify(copy, trusted),
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <ResultBox run={original} title="인증서 검증" />

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 panel text-sm">
        <dt>인증서 ID</dt>
        <dd>
          <MonoValue value={certificate.certificateId} />
        </dd>
        <dt>버전</dt>
        <dd className="font-mono">{certificate.version}</dd>
        <dt>대상</dt>
        <dd>
          토큰 #{certificate.tokenId} · <MonoValue value={certificate.nftContract} /> (Sepolia {certificate.chainId})
        </dd>
        <dt>신청자 지갑</dt>
        <dd>
          <MonoValue value={certificate.requester.wallet} />
        </dd>
        <dt>발급 시각</dt>
        <dd>{formatDateTime(certificate.issuedAt)}</dd>
        <dt>집계 서명</dt>
        <dd>
          <MonoValue value={certificate.aggregateSignature} head={12} tail={8} /> (BLS12-381 G2, 감정사 3명의 서명을 하나로 합침)
        </dd>
      </dl>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">감정사 3명</h2>
        <ul className="flex flex-col gap-2">
          {certificate.appraisals.map((a) => (
            <li key={a.role} className="notice-warn">
              <p>
                <strong>{ROLE_LABELS[a.role]}</strong> ({a.role}) · {a.name} · 서명 {formatDateTime(a.signedAt)}
              </p>
              <p>
                공개키: <MonoValue value={a.publicKey} />
              </p>
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3">
                {Object.entries(a.result).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="font-mono text-xs">{k}</dt>
                    <dd className="break-all">{String(v)}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3 rounded-md bg-riso-yellow p-4 text-[#10142f]">
        <h2 className="text-lg font-semibold">변조 테스트</h2>
        <p className="text-sm">화면에 있는 사본만 바꿔 다시 검증합니다. 저장된 인증서는 바뀌지 않습니다.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => runTamper(false)} className="inline-flex items-center rounded-full border border-[#10142f] px-4 py-1.5 text-sm font-medium text-[#10142f] hover:bg-[#10142f]/10">
            ① 결과 한 글자 바꾸기
          </button>
          <button type="button" onClick={() => runTamper(true)} className="inline-flex items-center rounded-full border border-[#10142f] px-4 py-1.5 text-sm font-medium text-[#10142f] hover:bg-[#10142f]/10">
            ② 결과를 바꾸고 인증서 ID까지 다시 계산
          </button>
        </div>
        {tamper && (
          <>
            <p className="text-sm">{tamper.detail}</p>
            <ResultBox run={tamper.run} title={tamper.label} />
          </>
        )}
      </section>
    </div>
  );
}
