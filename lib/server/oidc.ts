import "server-only";

// Keycloak OIDC 설정. discovery 결과(엔드포인트, JWKS 주소)는 서버 프로세스에서 한 번만 받아 재사용한다.
import * as client from "openid-client";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { getAuthEnv } from "./env";

/** 로그인 진행 중 값(PKCE verifier·state·nonce·돌아갈 경로)을 담는 단기 암호화 쿠키 */
export const OIDC_COOKIE = "bside_appraisal_oidc";
export const OIDC_MAX_AGE_SECONDS = 10 * 60;

export interface PendingLogin {
  codeVerifier: string;
  state: string;
  nonce: string;
  returnTo: string;
}

let configPromise: Promise<client.Configuration> | null = null;
let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

export function getOidcConfig(): Promise<client.Configuration> {
  if (!configPromise) {
    const env = getAuthEnv();
    const execute = [client.enableNonRepudiationChecks]; // ID 토큰 서명도 JWKS로 검증한다
    // 시연 환경의 Keycloak은 http(localhost)로 실행한다
    if (env.issuer.startsWith("http://")) execute.push(client.allowInsecureRequests);
    configPromise = client
      .discovery(new URL(env.issuer), env.clientId, undefined, client.ClientSecretPost(env.clientSecret), { execute })
      .catch((error) => {
        configPromise = null;
        throw error;
      });
  }
  return configPromise;
}

/** Keycloak 서명 키 목록(JWKS). 키 교체 시 자동으로 다시 받는다 */
export async function getJwks() {
  if (!jwks) {
    const meta = (await getOidcConfig()).serverMetadata();
    if (!meta.jwks_uri) throw new Error("JWKS 주소가 없습니다.");
    jwks = createRemoteJWKSet(new URL(meta.jwks_uri));
  }
  return jwks;
}

/** Keycloak이 서명한 JWT(Access 토큰 등)의 서명·발급자·만료를 확인한다. audience는 필요할 때만 */
export async function verifyKeycloakJwt(token: string, audience?: string): Promise<JWTPayload> {
  const { payload } = await jwtVerify(token, await getJwks(), { issuer: getAuthEnv().issuer, audience });
  return payload;
}

/** 로그인 콜백 주소. Keycloak client의 redirect URI와 정확히 같아야 한다 */
export function callbackUrl(): string {
  return `${getAuthEnv().appOrigin}/api/auth/callback`;
}
