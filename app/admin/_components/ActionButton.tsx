"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/client/browser";

/** 관리 동작 버튼: POST 후 화면을 새로 고친다. 실패하면 서버의 이유를 버튼 옆에 보여준다 */
export function ActionButton({ url, label, confirmText }: { url: string; label: string; confirmText?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError(null);
    const res = await postJson(url);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    router.refresh();
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" onClick={run} disabled={busy} className="btn-small">
        {busy ? "처리 중…" : label}
      </button>
      {error && <span className="max-w-xs text-xs text-danger">실패: {error}</span>}
    </span>
  );
}
