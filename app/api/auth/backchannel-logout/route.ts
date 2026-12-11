import { NextResponse, type NextRequest } from "next/server";
import { verifyLogoutToken } from "@/lib/domain/logoutToken";
import { getAuthEnv } from "@/lib/server/env";
import { getJwks } from "@/lib/server/oidc";
import { revokeSid } from "@/lib/server/revokedSessions";

/**
 * Back-Channel Logout 수신 (OpenID Connect Back-Channel Logout 1.0)
 * 다른 사이트(A)에서 로그아웃하면 Keycloak이 Docker 안에서 이 주소로 logout_token(서명된 JWT)을 보낸다.
 * 서명·발급자·대상·이벤트·sid·nonce 없음을 확인한 뒤 그 sid를 revoked_sessions에 저장한다.
 * 이 요청에는 사용자 쿠키가 없으므로 쿠키를 지우지 않고, 다음 요청에서 그 세션을 거부한다.
 */
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const form = await request.formData();
    const logoutToken = form.get("logout_token");
    if (typeof logoutToken !== "string") {
      return NextResponse.json({ error: "logout_token이 없습니다." }, { status: 400, headers });
    }
    const env = getAuthEnv();
    const sid = await verifyLogoutToken(logoutToken, await getJwks(), { issuer: env.issuer, audience: env.clientId });
    revokeSid(sid);
    console.info(`[auth] back-channel logout: sid ${sid.slice(0, 8)}… 세션 종료`);
    return new NextResponse(null, { status: 200, headers });
  } catch (error) {
    console.error("[auth] back-channel logout 거부", error);
    return NextResponse.json({ error: "logout_token을 확인할 수 없습니다." }, { status: 400, headers });
  }
}
