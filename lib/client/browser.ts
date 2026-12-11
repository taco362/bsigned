// 브라우저 공용 도구: JSON API 호출, JSON 파일 내려받기·읽기

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** 같은 사이트 API에 JSON을 POST한다. 실패하면 서버의 { error } 문구를 돌려준다 */
export async function postJson<T>(url: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: typeof data.error === "string" ? data.error : `요청 실패 (${res.status})` };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, error: "서버에 연결할 수 없습니다." };
  }
}

export function downloadJson(value: unknown, filename: string): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readJsonFile(file: File): Promise<unknown> {
  return JSON.parse(await file.text());
}
