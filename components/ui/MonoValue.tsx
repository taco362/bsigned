"use client";

import { useState } from "react";

/** 지갑 주소·공개키·서명 표시: font-mono로 축약하고 복사 버튼을 둔다 (지시문 B6) */
export function MonoValue({ value, head = 8, tail = 6 }: { value: string; head?: number; tail?: number }) {
  const [copied, setCopied] = useState(false);
  const short = value.length > head + tail + 1 ? `${value.slice(0, head)}…${value.slice(-tail)}` : value;
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // 클립보드 권한이 없으면 무시한다(전체 값은 title로 볼 수 있다)
    }
  }
  return (
    <span className="inline-flex items-center gap-1">
      <span className="font-mono" title={value}>
        {short}
      </span>
      <button type="button" onClick={copy} className="rounded-full border px-2 text-xs" aria-label="복사">
        {copied ? "복사됨" : "복사"}
      </button>
    </span>
  );
}
