import "server-only";

// 쿠키 값 암호화 (JWE dir + A256GCM). 용도(purpose)를 함께 넣어 한 쿠키 값을 다른 용도로 바꿔 넣지 못하게 한다.
// 만료(exp)는 jwtDecrypt가 확인한다.
import { createHash } from "node:crypto";
import { EncryptJWT, jwtDecrypt, type JWTPayload } from "jose";
import { getAuthEnv } from "./env";

export type SealPurpose = "session" | "token" | "oidc";

function sealKey(): Uint8Array {
  // 비밀값 길이와 관계없이 32바이트 키를 만든다
  return createHash("sha256").update(getAuthEnv().sessionSecret).digest();
}

export async function seal(purpose: SealPurpose, payload: JWTPayload, maxAgeSeconds: number): Promise<string> {
  return new EncryptJWT({ ...payload, purpose })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + maxAgeSeconds)
    .encrypt(sealKey());
}

/** 복호화 실패, 만료, 다른 용도면 null */
export async function unseal<T>(purpose: SealPurpose, value: string | undefined): Promise<(T & JWTPayload) | null> {
  if (!value) return null;
  try {
    const { payload } = await jwtDecrypt(value, sealKey());
    if (payload.purpose !== purpose) return null;
    return payload as T & JWTPayload;
  } catch {
    return null;
  }
}
