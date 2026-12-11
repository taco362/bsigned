// Back-Channel Logout의 logout_token 검증 (OpenID Connect Back-Channel Logout 1.0 2.6절).
// 키 조회 함수를 받으므로 실제 Keycloak JWKS와 테스트용 키 모두로 쓸 수 있다.
import { jwtVerify, type JWTVerifyGetKey } from "jose";

export const BACKCHANNEL_LOGOUT_EVENT = "http://schemas.openid.net/event/backchannel-logout";

export interface LogoutTokenOptions {
  issuer: string;
  /** 이 사이트의 client_id */
  audience: string;
  /** 발급 후 허용 시간 (기본 5분) */
  maxTokenAge?: string;
}

/** 서명·iss·aud·iat·events·sid·nonce를 확인하고 sid를 돌려준다. 하나라도 틀리면 예외 */
export async function verifyLogoutToken(token: string, getKey: JWTVerifyGetKey, options: LogoutTokenOptions): Promise<string> {
  const { payload } = await jwtVerify(token, getKey, {
    issuer: options.issuer,
    audience: options.audience,
    maxTokenAge: options.maxTokenAge ?? "5m",
    requiredClaims: ["iat", "jti"],
  });
  const events = payload.events as Record<string, unknown> | undefined;
  if (typeof events !== "object" || events === null || typeof events[BACKCHANNEL_LOGOUT_EVENT] !== "object") {
    throw new Error("logout 이벤트가 아닙니다");
  }
  if ("nonce" in payload) throw new Error("logout_token에 nonce가 있으면 안 됩니다");
  if (typeof payload.sid !== "string" || payload.sid === "") throw new Error("logout_token에 sid가 없습니다");
  return payload.sid;
}
