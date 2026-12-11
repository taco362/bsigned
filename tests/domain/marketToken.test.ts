// A 서버가 보내는 Access 토큰 검증: 테스트용 RSA 키로 Keycloak 토큰과 같은 모양을 만든다.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, SignJWT, type JWTPayload } from "jose";
import { MarketTokenError, readBearer, verifyMarketToken } from "../../lib/domain/marketToken";

const ISSUER = "http://localhost:8080/realms/bside";
const AUDIENCE = "bside-appraisal";
const WALLET = "0xABCDEF0123456789abcdef0123456789ABCDEF01";

describe("verifyMarketToken", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const other = await generateKeyPair("RS256");
  const getKey = async () => publicKey;
  const opts = { issuer: ISSUER, audience: AUDIENCE };
  const now = Math.floor(Date.now() / 1000);

  // Keycloak과 같이 aud는 문자열 하나
  const make = (payload: JWTPayload, key = privateKey) =>
    new SignJWT({
      iss: ISSUER,
      aud: AUDIENCE,
      azp: "bside-market",
      sub: "member-sub",
      iat: now,
      exp: now + 300,
      realm_access: { roles: ["member", "default-roles-bside"] },
      wallet_address: WALLET,
      ...payload,
    })
      .setProtectedHeader({ alg: "RS256" })
      .sign(key);

  const rejectsWith = async (token: Promise<string>, status: number) =>
    assert.rejects(verifyMarketToken(await token, getKey, opts), (e: unknown) => e instanceof MarketTokenError && e.status === status);

  it("올바른 토큰 → sub와 소문자 지갑", async () => {
    assert.deepEqual(await verifyMarketToken(await make({}), getKey, opts), { sub: "member-sub", wallet: WALLET.toLowerCase() });
  });
  it("aud가 배열이어도 b-signed가 들어 있으면 통과", async () => {
    assert.equal((await verifyMarketToken(await make({ aud: ["account", AUDIENCE] }), getKey, opts)).sub, "member-sub");
  });
  it("다른 키 서명·만료·다른 iss·aud 없음 → 401", async () => {
    await rejectsWith(make({}, other.privateKey), 401);
    await rejectsWith(make({ exp: now - 10 }), 401);
    await rejectsWith(make({ iss: "http://evil/realms/bside" }), 401);
    await rejectsWith(make({ aud: "account" }), 401);
  });
  it("azp가 bside-market이 아니면(B 자신의 토큰 등) 401", async () => {
    await rejectsWith(make({ azp: "bside-appraisal" }), 401);
  });
  it("member 역할 없음·지갑 미연동 → 403", async () => {
    await rejectsWith(make({ realm_access: { roles: ["appraiser"] } }), 403);
    await rejectsWith(make({ wallet_address: undefined }), 403);
  });
  it("Bearer 헤더 파싱", () => {
    assert.equal(readBearer("Bearer abc.def-_.ghi"), "abc.def-_.ghi");
    assert.equal(readBearer("Basic abc"), null);
    assert.equal(readBearer(null), null);
  });
});
