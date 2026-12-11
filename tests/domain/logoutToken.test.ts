// back-channel logout_token 검증: 테스트용 RSA 키로 Keycloak이 보내는 것과 같은 모양의 토큰을 만든다.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, SignJWT, type JWTPayload } from "jose";
import { BACKCHANNEL_LOGOUT_EVENT, verifyLogoutToken } from "../../lib/domain/logoutToken";

const ISSUER = "http://localhost:8080/realms/bside";
const AUDIENCE = "bside-appraisal";

describe("verifyLogoutToken", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const other = await generateKeyPair("RS256");
  const getKey = async () => publicKey;
  const opts = { issuer: ISSUER, audience: AUDIENCE };

  // 기본값 위에 payload로 덮어쓴다(iss·aud·iat를 바꿔 보는 테스트용)
  const make = (payload: JWTPayload, key = privateKey) =>
    new SignJWT({
      iss: ISSUER,
      aud: AUDIENCE,
      iat: Math.floor(Date.now() / 1000),
      jti: crypto.randomUUID(),
      events: { [BACKCHANNEL_LOGOUT_EVENT]: {} },
      sid: "sid-123",
      ...payload,
    })
      .setProtectedHeader({ alg: "RS256", typ: "logout+jwt" })
      .sign(key);

  it("올바른 토큰이면 sid를 돌려준다", async () => {
    assert.equal(await verifyLogoutToken(await make({}), getKey, opts), "sid-123");
  });
  it("aud가 배열이어도 우리 client_id가 들어 있으면 통과", async () => {
    assert.equal(await verifyLogoutToken(await make({ aud: [AUDIENCE, "other"] }), getKey, opts), "sid-123");
  });
  it("다른 키로 서명 → 실패", async () => {
    await assert.rejects(verifyLogoutToken(await make({}, other.privateKey), getKey, opts));
  });
  it("다른 client(aud) → 실패", async () => {
    await assert.rejects(verifyLogoutToken(await make({ aud: "bside-market" }), getKey, opts));
  });
  it("다른 발급자(iss) → 실패", async () => {
    await assert.rejects(verifyLogoutToken(await make({ iss: "http://evil/realms/bside" }), getKey, opts));
  });
  it("logout 이벤트 없음 → 실패", async () => {
    await assert.rejects(verifyLogoutToken(await make({ events: {} }), getKey, opts), /logout 이벤트/);
  });
  it("nonce 포함(ID 토큰 재사용 공격) → 실패", async () => {
    await assert.rejects(verifyLogoutToken(await make({ nonce: "n" }), getKey, opts), /nonce/);
  });
  it("sid 없음 → 실패", async () => {
    await assert.rejects(verifyLogoutToken(await make({ sid: undefined }), getKey, opts), /sid/);
  });
  it("오래된 토큰(iat 10분 전) → 실패", async () => {
    await assert.rejects(verifyLogoutToken(await make({ iat: Math.floor(Date.now() / 1000) - 600 }), getKey, opts));
  });
});
