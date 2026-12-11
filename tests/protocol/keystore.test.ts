// 테스트 8: 비밀번호 기반 keystore (PBKDF2-SHA256 600,000회 + AES-256-GCM)
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { bytesToHex } from "@noble/hashes/utils.js";
import { decryptKeystore, encryptKeystore, generateSecretKey, getPublicKey, PBKDF2_ITERATIONS } from "../../lib/appraisal-protocol";

const PASSWORD = "correct horse battery";
const SUB = "a1a1a1a1-0000-4000-8000-000000000001";

describe("8. keystore", async () => {
  const secretKey = generateSecretKey();
  const skHex = bytesToHex(secretKey);
  const ks = await encryptKeystore({ secretKey, sub: SUB, password: PASSWORD });

  it("형식: version 1, PBKDF2 600,000회, salt 16B, iv 12B, 공개키 포함", () => {
    assert.equal(ks.version, 1);
    assert.equal(ks.sub, SUB);
    assert.equal(ks.publicKey, getPublicKey(secretKey));
    assert.equal(ks.kdf.iterations, PBKDF2_ITERATIONS);
    assert.equal(ks.kdf.salt.length, 32);
    assert.equal(ks.cipher.iv.length, 24);
  });
  it("평문 개인키가 출력 JSON 어디에도 없다", () => {
    assert.equal(JSON.stringify(ks).includes(skHex), false);
  });
  it("암호화한 뒤 복호화하면 원래 키가 나온다", async () => {
    assert.equal(bytesToHex(await decryptKeystore(ks, PASSWORD)), skHex);
  });
  it("파일로 저장했다 읽은 JSON에서도 복호화된다", async () => {
    assert.equal(bytesToHex(await decryptKeystore(JSON.parse(JSON.stringify(ks)), PASSWORD)), skHex);
  });
  it("틀린 비밀번호 → 실패", async () => {
    await assert.rejects(decryptKeystore(ks, PASSWORD + "!"), /비밀번호가 틀렸거나/);
  });
  it("ciphertext 변조 → 실패", async () => {
    const flipped = (ks.ciphertext[0] === "0" ? "1" : "0") + ks.ciphertext.slice(1);
    await assert.rejects(decryptKeystore({ ...ks, ciphertext: flipped }, PASSWORD), /변조/);
  });
  it("AAD에 묶인 sub·publicKey를 바꾸면 실패", async () => {
    await assert.rejects(decryptKeystore({ ...ks, sub: "other-user" }, PASSWORD));
    await assert.rejects(decryptKeystore({ ...ks, publicKey: getPublicKey(generateSecretKey()) }, PASSWORD));
  });
  it("반복 횟수를 낮춘 keystore는 형식 오류로 거부", async () => {
    await assert.rejects(decryptKeystore({ ...ks, kdf: { ...ks.kdf, iterations: 1000 } }, PASSWORD), /형식/);
  });
  it("12자 미만 비밀번호로는 만들 수 없다", async () => {
    await assert.rejects(encryptKeystore({ secretKey, sub: SUB, password: "short-pass1" }), /12자/);
  });
});
