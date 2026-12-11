"use client";

// 감정사 키 관리 (지시문 7장)
// - 키는 브라우저에서 만들고 서버로 보내지 않는다. 서버에는 공개키와 PoP만 보낸다.
// - 개인키는 비밀번호(PBKDF2 600,000회 + AES-256-GCM)로 암호화한 keystore로만 보관한다(IndexedDB + 파일).
// - 서버 등록이 성공한 뒤에만 IndexedDB에 저장한다. 등록이 거부됐을 때 기존 keystore를 덮어쓰지 않기 위해서다.
// - 개인키 바이트는 쓰고 나면 0으로 덮어쓴다. 평문 키는 state·localStorage·console 어디에도 두지 않는다.
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  encryptKeystore,
  generateSecretKey,
  MIN_PASSWORD_LENGTH,
  parseKeystore,
  popProve,
  type Keystore,
} from "@/lib/appraisal-protocol";
import { downloadJson, postJson, readJsonFile } from "@/lib/client/browser";
import { loadKeystore, saveKeystore } from "@/lib/client/keystoreStore";
import { formatDateTime, KEY_STATUS_LABELS } from "@/lib/domain/labels";
import type { AppraiserKey } from "@/lib/server/appraisers";
import { MonoValue } from "@/components/ui/MonoValue";

interface Props {
  sub: string;
  username: string;
  serverKeys: AppraiserKey[];
}

const keystoreFilename = (username: string, ks: Keystore) => `b-signed-keystore-${username}-${ks.publicKey.slice(0, 8)}.json`;

export function KeyManager({ sub, username, serverKeys }: Props) {
  const router = useRouter();
  const [local, setLocal] = useState<Keystore | null | undefined>(undefined); // undefined = 읽는 중
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const active = serverKeys.find((k) => k.status !== "revoked") ?? null;
  const past = serverKeys.filter((k) => k.status === "revoked");

  useEffect(() => {
    loadKeystore(sub)
      .then(setLocal)
      .catch(() => setLocal(null));
  }, [sub]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    if ([...password].length < MIN_PASSWORD_LENGTH) return setMessage({ ok: false, text: `비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다.` });
    if (password !== confirm) return setMessage({ ok: false, text: "비밀번호 확인이 일치하지 않습니다." });
    setBusy(true);
    const secretKey = generateSecretKey();
    try {
      const keystore = await encryptKeystore({ secretKey, sub, password });
      const pop = popProve(secretKey);
      const res = await postJson("/api/appraisers/keys", { publicKey: keystore.publicKey, pop });
      if (!res.ok) return setMessage({ ok: false, text: res.error });
      await saveKeystore(keystore);
      downloadJson(keystore, keystoreFilename(username, keystore));
      setLocal(keystore);
      setMessage({ ok: true, text: "키를 등록했습니다. 관리자 승인을 기다리세요. 내려받은 keystore 파일은 안전한 곳에 보관하세요." });
      router.refresh();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "키를 만들지 못했습니다." });
    } finally {
      secretKey.fill(0);
      setPassword("");
      setConfirm("");
      setBusy(false);
    }
  }

  async function handleImport(file: File | undefined) {
    setMessage(null);
    if (!file) return;
    try {
      const keystore = parseKeystore(await readJsonFile(file));
      if (keystore.sub !== sub) return setMessage({ ok: false, text: "다른 계정의 keystore입니다. 지금 로그인한 감정사의 파일을 선택하세요." });
      if (local && local.publicKey !== keystore.publicKey && !window.confirm("이 브라우저에 저장된 다른 keystore를 바꿉니다. 계속할까요?")) return;
      await saveKeystore(keystore);
      setLocal(keystore);
      setMessage({ ok: true, text: "keystore를 이 브라우저에 저장했습니다." });
    } catch {
      setMessage({ ok: false, text: "keystore 파일을 읽을 수 없습니다. b-signed에서 내려받은 JSON 파일인지 확인하세요." });
    }
  }

  const localMatches = local && active && local.publicKey === active.publicKey;

  return (
    <div className="flex flex-col gap-8">
      {message && (
        <p role="status" className={`rounded-md border-2 p-3 ${message.ok ? "border-green-700" : "border-red-700"}`}>
          {message.ok ? "완료: " : "오류: "}
          {message.text}
        </p>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">서버에 등록된 키</h2>
        {active ? (
          <div className="rounded-md border-2 p-4 text-sm">
            <p>
              상태: <strong>{KEY_STATUS_LABELS[active.status]}</strong>
              {active.status === "pending" && " — 관리자가 승인하면 감정 서명에 쓸 수 있습니다."}
            </p>
            <p>
              공개키: <MonoValue value={active.publicKey} />
            </p>
            <p>등록: {formatDateTime(active.createdAt)} · 승인: {formatDateTime(active.approvedAt)}</p>
          </div>
        ) : (
          <p className="rounded-md border-2 p-4 text-sm">등록된 키가 없습니다. 아래에서 새 키를 만드세요.</p>
        )}
        {past.length > 0 && (
          <details className="text-sm">
            <summary>폐기된 키 {past.length}개 (과거 인증서 검증용으로 보존)</summary>
            <ul className="mt-2 flex flex-col gap-1">
              {past.map((k) => (
                <li key={k.publicKey}>
                  <MonoValue value={k.publicKey} /> · 폐기 {formatDateTime(k.revokedAt)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">이 브라우저의 keystore</h2>
        <div className="rounded-md border-2 p-4 text-sm">
          {local === undefined ? (
            <p>확인하는 중…</p>
          ) : local ? (
            <>
              <p>
                공개키: <MonoValue value={local.publicKey} />
              </p>
              <p>
                {active
                  ? localMatches
                    ? "서버에 등록된 키와 같습니다. 이 브라우저에서 서명할 수 있습니다."
                    : "서버에 등록된 키와 다릅니다. 등록된 키의 keystore 파일을 가져오세요."
                  : "서버에 등록된 키가 없습니다."}
              </p>
              <button type="button" className="mt-2 rounded-full border-2 px-3 py-1" onClick={() => downloadJson(local, keystoreFilename(username, local))}>
                keystore 파일 내려받기
              </button>
            </>
          ) : (
            <p>이 브라우저에 저장된 keystore가 없습니다. 새 키를 만들거나 파일을 가져오세요.</p>
          )}
          <label className="mt-3 block">
            keystore 파일 가져오기:{" "}
            <input type="file" accept="application/json,.json" onChange={(e) => handleImport(e.target.files?.[0])} />
          </label>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">새 키 만들기</h2>
        {active?.status === "approved" ? (
          <p className="rounded-md border-2 p-4 text-sm">
            승인된 키가 있습니다. 키를 잃어버렸거나 바꾸려면 관리자에게 기존 키 폐기를 요청한 뒤 새로 만드세요.
          </p>
        ) : (
          <form onSubmit={handleCreate} className="flex max-w-md flex-col gap-3 rounded-md border-2 p-4 text-sm">
            {active?.status === "pending" && <p>승인 대기 중인 키가 있습니다. 새로 만들면 대기 중인 키를 대체합니다.</p>}
            <p>
              키는 이 브라우저에서 만들어지고 서버로 보내지지 않습니다. 서명할 때마다 이 비밀번호가 필요하며, 잊으면 키를 다시 등록해야 합니다.
            </p>
            <label className="flex flex-col gap-1">
              keystore 비밀번호 ({MIN_PASSWORD_LENGTH}자 이상)
              <input type="password" autoComplete="new-password" className="rounded-md border-2 px-2 py-1" value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1">
              비밀번호 확인
              <input type="password" autoComplete="new-password" className="rounded-md border-2 px-2 py-1" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </label>
            <button type="submit" disabled={busy} className="rounded-full border-2 px-4 py-2 font-semibold disabled:opacity-50">
              {busy ? "키 생성·암호화·등록 중…" : "키 만들고 등록하기"}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
