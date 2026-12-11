// 테스트 4: 소유 증명(PoP)
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hexToBytes } from "@noble/hashes/utils.js";
import { popProve, popVerify, sign } from "../../lib/appraisal-protocol";
import { TEST_APPRAISERS } from "./fixtures";

describe("4. PoP", () => {
  const [a, b] = TEST_APPRAISERS;

  it("올바른 PoP는 성공", () => {
    assert.equal(popVerify(a.publicKey, a.pop), true);
  });
  it("다른 키의 PoP는 실패", () => {
    assert.equal(popVerify(a.publicKey, b.pop), false);
  });
  it("서명 DST로 공개키를 서명한 값은 PoP로 인정하지 않음 (도메인 분리)", () => {
    const sigDstValue = sign(hexToBytes(a.publicKey), a.secretKey);
    assert.notEqual(sigDstValue, a.pop);
    assert.equal(popVerify(a.publicKey, sigDstValue), false);
  });
  it("변조된 PoP는 실패", () => {
    const last = a.pop.at(-1) === "0" ? "1" : "0";
    assert.equal(popVerify(a.publicKey, a.pop.slice(0, -1) + last), false);
  });
  it("PoP는 결정적이다 (같은 키 → 같은 값)", () => {
    assert.equal(popProve(a.secretKey), a.pop);
  });
});
