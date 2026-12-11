import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import * as client from "openid-client";
import { getAuthEnv } from "@/lib/server/env";
import { OIDC_COOKIE, getOidcConfig, type PendingLogin } from "@/lib/server/oidc";
import { unseal } from "@/lib/server/seal";
import { createSession } from "@/lib/server/session";

/**
 * 로그인 콜백
 * state 확인 → code를 토큰으로 교환(PKCE verifier 제출) → ID 토큰 서명·iss·aud·nonce·만료 확인 → 로컬 세션 생성
 */
export async function GET(request: NextRequest) {
  const store = await cookies();
  const pending = await unseal<PendingLogin>("oidc", store.get(OIDC_COOKIE)?.value);
  store.delete(OIDC_COOKIE);
  const fail = (reason: string) => NextResponse.redirect(new URL(`/auth/error?reason=${reason}`, request.nextUrl), 303);
  if (!pending) return fail("expired");

  try {
    const config = await getOidcConfig();
    // redirect_uri 비교를 위해 등록한 공개 주소 기준으로 현재 URL을 만든다
    const currentUrl = new URL(request.nextUrl.pathname + request.nextUrl.search, getAuthEnv().appOrigin);
    const tokens = await client.authorizationCodeGrant(config, currentUrl, {
      pkceCodeVerifier: pending.codeVerifier,
      expectedState: pending.state,
      expectedNonce: pending.nonce,
      idTokenExpected: true,
    });
    await createSession(tokens);
  } catch (error) {
    console.error("[auth] 로그인 콜백 처리 실패", error);
    return fail("callback");
  }
  return NextResponse.redirect(new URL(pending.returnTo, getAuthEnv().appOrigin), 303);
}
