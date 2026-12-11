"use client";

// 감정 서명 (지시문 B5)
// 1 항목 선택 → 2 결과 입력 → 3 서명 미리보기(실제 서명할 문장 그대로) → 4 비밀번호로 keystore 복호화(메모리)
// → 5 복호화한 키의 공개키 = keystore 공개키 = 승인된 공개키 확인 → 6 서명·제출 → 키 바이트 0으로 덮어쓰기
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  buildAppraisalMessage,
  checkResult,
  decryptKeystore,
  getPublicKey,
  GRADES,
  ROLE_LABELS,
  sign,
  toSignedAt,
  type Role,
} from "@/lib/appraisal-protocol";
import { postJson } from "@/lib/client/browser";
import { loadKeystore } from "@/lib/client/keystoreStore";
import { MonoValue } from "@/components/ui/MonoValue";

interface Props {
  request: { chainId: number; nftContract: string; tokenId: number; requestId: string };
  appraiserId: string;
  approvedPublicKey: string;
  freeRoles: Role[];
}

type Fields = Record<string, string>;

const EMPTY: Record<Role, Fields> = {
  release: { firstPress: "true", releaseYear: "", label: "", catalogNumber: "", opinion: "" },
  pressing: { matrix: "", pressingPlant: "", vinylGrade: "NM", opinion: "" },
  cover: { coverGrade: "NM", inserts: "", opinion: "" },
};

const FIELD_LABELS: Record<string, string> = {
  firstPress: "초판 여부",
  releaseYear: "발매 연도",
  label: "레이블",
  catalogNumber: "카탈로그 번호",
  matrix: "매트릭스(런아웃) 번호",
  pressingPlant: "프레싱 공장",
  vinylGrade: "음반 등급",
  coverGrade: "커버 등급",
  inserts: "구성품(이너 슬리브·인서트 등)",
  opinion: "감정 의견",
};

/** 입력값을 결과 스키마의 정확한 형태로 바꾼다 */
function toResult(role: Role, f: Fields): object {
  switch (role) {
    case "release":
      return {
        firstPress: f.firstPress === "true",
        releaseYear: /^\d+$/.test(f.releaseYear) ? Number(f.releaseYear) : f.releaseYear,
        label: f.label,
        catalogNumber: f.catalogNumber,
        opinion: f.opinion,
      };
    case "pressing":
      return { matrix: f.matrix, pressingPlant: f.pressingPlant, vinylGrade: f.vinylGrade, opinion: f.opinion };
    case "cover":
      return { coverGrade: f.coverGrade, inserts: f.inserts, opinion: f.opinion };
  }
}

/** 미리보기 뒤 이 시간이 지나면 다시 미리보기를 요구한다(서버는 ±5분만 받는다) */
const PREVIEW_TTL_MS = 4 * 60 * 1000;

export function AppraiseForm({ request, appraiserId, approvedPublicKey, freeRoles }: Props) {
  const router = useRouter();
  const [role, setRole] = useState<Role>(freeRoles[0]);
  const [fields, setFields] = useState<Fields>(EMPTY[freeRoles[0]]);
  const [preview, setPreview] = useState<{ message: string; signedAt: string; result: object; at: number } | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function chooseRole(next: Role) {
    setRole(next);
    setFields(EMPTY[next]);
    setPreview(null);
    setError(null);
  }
  function setField(name: string, value: string) {
    setFields((f) => ({ ...f, [name]: value }));
    setPreview(null);
  }

  function makePreview() {
    setError(null);
    const result = toResult(role, fields);
    const check = checkResult(role, result);
    if (!check.ok) return setError(check.reason);
    const signedAt = toSignedAt(new Date());
    const message = buildAppraisalMessage({ ...request, role, appraiserId, publicKey: approvedPublicKey, signedAt, result });
    setPreview({ message, signedAt, result, at: Date.now() });
  }

  async function handleSign(event: FormEvent) {
    event.preventDefault();
    if (!preview) return;
    setError(null);
    if (Date.now() - preview.at > PREVIEW_TTL_MS) {
      setPreview(null);
      return setError("미리보기를 만든 지 오래되었습니다. 서명 시각을 새로 넣도록 다시 미리보기를 누르세요.");
    }
    setBusy(true);
    let secretKey: Uint8Array | null = null;
    try {
      const keystore = await loadKeystore(appraiserId);
      if (!keystore) return setError("이 브라우저에 keystore가 없습니다. 키 관리에서 keystore 파일을 가져오세요.");
      if (keystore.publicKey !== approvedPublicKey) {
        return setError("이 브라우저의 keystore가 승인된 키와 다릅니다. 키 관리에서 승인된 키의 keystore를 가져오세요.");
      }
      try {
        secretKey = await decryptKeystore(keystore, password);
      } catch (e) {
        return setError(e instanceof Error ? e.message : "keystore를 복호화하지 못했습니다.");
      }
      // 5단계: 복호화한 키로 만든 공개키가 서버에 승인된 공개키와 같은지 확인
      if (getPublicKey(secretKey) !== approvedPublicKey) return setError("복호화한 키의 공개키가 승인된 공개키와 다릅니다.");
      const signature = sign(preview.message, secretKey);
      secretKey.fill(0);
      secretKey = null;

      const res = await postJson(`/api/requests/${request.requestId}/appraisals`, {
        role,
        result: preview.result,
        signedAt: preview.signedAt,
        signature,
      });
      if (!res.ok) return setError(res.error);
      router.push(`/requests/${request.requestId}`);
      router.refresh();
    } finally {
      secretKey?.fill(0);
      setPassword("");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm">
        토큰 #{request.tokenId} · 서명에 쓸 공개키 <MonoValue value={approvedPublicKey} />
      </p>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">1. 맡을 항목</h2>
        <div className="flex flex-wrap gap-2">
          {freeRoles.map((r) => (
            <label key={r} className={`cursor-pointer rounded-full border-2 px-3 py-1 text-sm ${r === role ? "font-bold" : ""}`}>
              <input type="radio" name="role" className="mr-1" checked={r === role} onChange={() => chooseRole(r)} />
              {ROLE_LABELS[r]} ({r})
            </label>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">2. 감정 결과</h2>
        <div className="grid max-w-xl gap-3 text-sm">
          {Object.keys(EMPTY[role]).map((name) => (
            <label key={name} className="flex flex-col gap-1">
              {FIELD_LABELS[name]}
              {name === "firstPress" ? (
                <select className="rounded-md border-2 px-2 py-1" value={fields[name]} onChange={(e) => setField(name, e.target.value)}>
                  <option value="true">초판</option>
                  <option value="false">초판 아님</option>
                </select>
              ) : name === "vinylGrade" || name === "coverGrade" ? (
                <select className="rounded-md border-2 px-2 py-1" value={fields[name]} onChange={(e) => setField(name, e.target.value)}>
                  {GRADES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              ) : name === "opinion" ? (
                <textarea rows={3} maxLength={500} className="rounded-md border-2 px-2 py-1" value={fields[name]} onChange={(e) => setField(name, e.target.value)} />
              ) : (
                <input
                  inputMode={name === "releaseYear" ? "numeric" : undefined}
                  maxLength={500}
                  className="rounded-md border-2 px-2 py-1"
                  value={fields[name]}
                  onChange={(e) => setField(name, e.target.value)}
                />
              )}
            </label>
          ))}
        </div>
        <div>
          <button type="button" onClick={makePreview} className="rounded-full border-2 px-4 py-2 font-semibold">
            3. 서명 미리보기
          </button>
        </div>
      </section>

      {error && <p role="alert" className="rounded-md border-2 border-red-700 p-3">오류: {error}</p>}

      {preview && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">3. 서명할 메시지 (이 문장 그대로 BLS 서명합니다)</h2>
          <pre className="overflow-x-auto rounded-md border-2 p-3 font-mono text-xs whitespace-pre-wrap break-all">{preview.message}</pre>
          <form onSubmit={handleSign} className="flex max-w-md flex-col gap-3 text-sm">
            <label className="flex flex-col gap-1">
              4. keystore 비밀번호
              <input type="password" autoComplete="current-password" className="rounded-md border-2 px-2 py-1" value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <button type="submit" disabled={busy || !password} className="rounded-full border-2 px-4 py-2 font-semibold disabled:opacity-50">
              {busy ? "복호화·서명·제출 중…" : "5·6. 복호화하고 서명 제출"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
