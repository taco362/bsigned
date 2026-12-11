import "server-only";

// Route Handler 공용: 오류를 { error: "한국어 문구" } JSON으로 바꾸고, 요청 본문을 읽는다.
import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { AuthError } from "./auth";
import { ApiError } from "./errors";

export async function handleApi(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (error) {
    // Next 내부 신호(사전 렌더링 중단, redirect 등)는 잡지 않고 Next에 돌려준다
    unstable_rethrow(error);
    if (error instanceof AuthError || error instanceof ApiError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[api] 처리 실패", error);
    return NextResponse.json({ error: "서버 오류가 발생했습니다. 잠시 후 다시 시도하세요." }, { status: 500 });
  }
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, "요청 본문이 올바른 JSON이 아닙니다.");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new ApiError(400, "요청 본문은 JSON 객체여야 합니다.");
  }
  return body as Record<string, unknown>;
}
