import { NextResponse } from "next/server";
import * as client from "openid-client";
import { getAuthEnv } from "@/lib/server/env";
import { getOidcConfig } from "@/lib/server/oidc";
import { clearSession, readStoredSession } from "@/lib/server/session";

/**
 * 로그아웃 (RP-initiated logout)
 * 1. b-signed의 로컬 세션 쿠키를 지운다.
 * 2. Keycloak end_session_endpoint로 보내 SSO 세션을 끝낸다(id_token_hint로 어떤 세션인지 알린다).
 * 3. Keycloak은 같은 SSO 세션에 로그인한 다른 사이트(A)에 back-channel logout을 보낸다.
 * A와 같이 POST만 받는다. GET을 열면 다른 사이트가 <img> 하나로 사용자를 로그아웃시킬 수 있다
 * (SameSite=Lax 쿠키는 다른 사이트의 POST에 실리지 않는다).
 */
export async function POST() {
  const env = getAuthEnv();
  const stored = await readStoredSession();
  await clearSession();
  const home = new URL("/", env.appOrigin);
  if (!stored) return NextResponse.redirect(home, 303);

  try {
    const config = await getOidcConfig();
    const url = client.buildEndSessionUrl(config, {
      id_token_hint: stored.idToken,
      post_logout_redirect_uri: home.toString(),
      client_id: env.clientId,
    });
    return NextResponse.redirect(url, 303);
  } catch (error) {
    // Keycloak에 닿지 못해도 로컬 세션은 이미 지웠다
    console.error("[auth] Keycloak 로그아웃 주소 생성 실패", error);
    return NextResponse.redirect(home, 303);
  }
}
