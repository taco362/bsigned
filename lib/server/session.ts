import "server-only";

// b-signed 로컬 세션.
// - 세션 쿠키(bside_appraisal_session): 로그인 정보 + ID 토큰(로그아웃 때 id_token_hint로 사용)
// - 토큰 쿠키(bside_appraisal_token): Access 토큰. 쿠키 하나의 크기 제한(4KB) 때문에 나눈다(A와 같은 방식).
// 두 쿠키 모두 JWE로 암호화한 HttpOnly 쿠키이며, 수명은 30분이다.
// 쿠키를 쓰고 지우는 함수는 Route Handler에서만 호출한다(Server Component 렌더링 중에는 쿠키를 바꿀 수 없다).
import { cookies } from "next/headers";
import { readRealmRoles, readWalletClaim, type AccountSession } from "@/lib/domain/auth";
import { getAuthEnv } from "./env";
import { verifyKeycloakJwt } from "./oidc";
import { isSidRevoked } from "./revokedSessions";
import { seal, unseal } from "./seal";

export const SESSION_MAX_AGE_SECONDS = 30 * 60;
export const SESSION_COOKIE = "bside_appraisal_session";
export const TOKEN_COOKIE = "bside_appraisal_token";

interface StoredSession extends AccountSession {
  idToken: string;
}

export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: getAuthEnv().appOrigin.startsWith("https://"),
    maxAge,
  };
}

/** 토큰 응답에서 세션을 만들어 쿠키에 저장한다 (로그인 콜백) */
export async function createSession(tokens: {
  id_token?: string;
  access_token: string;
  claims(): Record<string, unknown> | undefined;
}): Promise<AccountSession> {
  // ID 토큰은 openid-client가 서명·iss·aud·nonce·만료를 이미 확인했다
  const idClaims = tokens.claims();
  if (!idClaims || !tokens.id_token) throw new Error("ID 토큰이 없습니다.");
  const { sub, sid } = idClaims;
  if (typeof sub !== "string" || typeof sid !== "string") throw new Error("ID 토큰에 sub 또는 sid가 없습니다.");

  // 역할은 Access 토큰(realm_access)에만 있다. 서명·발급자를 확인하고, 이 client에 발급된 토큰인지(azp) 본다
  const accessClaims = await verifyKeycloakJwt(tokens.access_token);
  if (accessClaims.azp !== getAuthEnv().clientId || accessClaims.sub !== sub) {
    throw new Error("Access 토큰이 이 로그인과 맞지 않습니다.");
  }

  const username = typeof idClaims.preferred_username === "string" ? idClaims.preferred_username : sub;
  const session: AccountSession = {
    sub,
    sid,
    username,
    name: typeof idClaims.name === "string" && idClaims.name ? idClaims.name : username,
    roles: readRealmRoles(accessClaims),
    wallet: readWalletClaim(idClaims.wallet_address),
    expiresAt: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
  };
  const stored: StoredSession = { ...session, idToken: tokens.id_token };

  const store = await cookies();
  store.set(SESSION_COOKIE, await seal("session", { ...stored }, SESSION_MAX_AGE_SECONDS), cookieOptions(SESSION_MAX_AGE_SECONDS));
  store.set(
    TOKEN_COOKIE,
    await seal("token", { accessToken: tokens.access_token, sid }, SESSION_MAX_AGE_SECONDS),
    cookieOptions(SESSION_MAX_AGE_SECONDS),
  );
  return session;
}

/** 쿠키의 세션. 없거나, 만료됐거나, back-channel logout으로 종료된 세션이면 null */
export async function readStoredSession(): Promise<StoredSession | null> {
  const stored = await unseal<StoredSession>("session", (await cookies()).get(SESSION_COOKIE)?.value);
  if (!stored || isSidRevoked(stored.sid)) return null;
  return stored;
}

export async function clearSession(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  store.delete(TOKEN_COOKIE);
}

/** 화면과 권한 확인용: 토큰 원문을 뺀 로그인 정보 */
export function toAccountSession(stored: StoredSession): AccountSession {
  const { sub, sid, username, name, roles, wallet, expiresAt } = stored;
  return { sub, sid, username, name, roles, wallet, expiresAt };
}
