import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import * as client from "openid-client";
import { safeReturnTo } from "@/lib/domain/auth";
import { OIDC_COOKIE, OIDC_MAX_AGE_SECONDS, callbackUrl, getOidcConfig } from "@/lib/server/oidc";
import { seal } from "@/lib/server/seal";
import { clearSession, cookieOptions } from "@/lib/server/session";

/**
 * 로그인 시작 (OIDC Authorization Code + PKCE)
 * PKCE verifier·state·nonce를 단기 암호화 쿠키에 두고 Keycloak 로그인 화면으로 보낸다.
 * Keycloak SSO 세션이 이미 있으면(A에서 로그인) Keycloak은 입력 없이 바로 콜백으로 돌려보낸다. 이것이 SSO다.
 */
export async function GET(request: NextRequest) {
  const returnTo = safeReturnTo(request.nextUrl.searchParams.get("returnTo"));
  let config: client.Configuration;
  try {
    config = await getOidcConfig();
  } catch (error) {
    console.error("[auth] Keycloak 설정 조회 실패", error);
    return NextResponse.redirect(new URL("/auth/error?reason=unavailable", request.nextUrl));
  }

  // 만료·폐기된 세션 쿠키가 남아 있으면 여기서 지운다(화면 렌더링 중에는 쿠키를 지울 수 없다)
  await clearSession();

  const codeVerifier = client.randomPKCECodeVerifier();
  const state = client.randomState();
  const nonce = client.randomNonce();
  (await cookies()).set(
    OIDC_COOKIE,
    await seal("oidc", { codeVerifier, state, nonce, returnTo }, OIDC_MAX_AGE_SECONDS),
    cookieOptions(OIDC_MAX_AGE_SECONDS),
  );

  const url = client.buildAuthorizationUrl(config, {
    redirect_uri: callbackUrl(),
    scope: "openid profile email",
    code_challenge: await client.calculatePKCECodeChallenge(codeVerifier),
    code_challenge_method: "S256",
    state,
    nonce,
  });
  return NextResponse.redirect(url);
}
