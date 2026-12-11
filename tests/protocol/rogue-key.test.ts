// 테스트 5: Rogue key 공격 시연
//
// [공격] "같은 메시지 m에 여러 명이 서명 → 공개키를 더한 값 하나로 검증"하는 방식은
//   e(G1, σ) == e(pk_1 + pk_2, H(m)) 를 확인한다.
//   공격자는 임의의 x를 골라 pk_atk = g1·x − pk_victim 을 "자기 공개키"로 등록한다.
//   그러면 pk_victim + pk_atk = g1·x 이므로, 공격자 혼자 σ = x·H(m) 를 만들어
//   피해자가 서명하지 않았는데도 "두 사람이 서명했다"는 검증을 통과시킨다.
//   공격자는 pk_atk의 개인키(x − sk_victim)를 모른다.
//
// [방어 1: PoP] 키 등록 때 자기 공개키에 대한 소유 증명(PoP)을 요구한다.
//   pk_atk의 개인키를 모르므로 올바른 PoP를 만들 수 없어 등록 단계에서 거부된다.
//
// [방어 2: 메시지 분리] 우리 프로토콜의 서명 메시지에는 role, appraiserId, publicKey가 들어간다.
//   그래서 감정사마다 메시지가 반드시 다르고, 집계 검증은 Π e(pk_i, H(m_i))로
//   각 공개키를 자기 메시지와 따로 짝짓는다. 공개키를 더해 상쇄시킬 여지가 없다.
//   aggregateVerify는 메시지가 겹치면 아예 거부한다. 두 방어를 함께 쓴다.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { bls12_381 } from "@noble/curves/bls12-381.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import {
  aggregateVerify,
  checkPublicKey,
  getPublicKey,
  popProve,
  popVerify,
  sign,
  SIG_DST,
} from "../../lib/appraisal-protocol";
import { TEST_APPRAISERS } from "./fixtures";

const bls = bls12_381.longSignatures;
const G1 = bls12_381.G1.Point;

describe("5. Rogue key 공격", () => {
  const victim = TEST_APPRAISERS[0];
  const x = hexToBytes("44".repeat(32)); // 공격자가 고른 비밀 값
  const gx = G1.BASE.multiply(bls12_381.fields.Fr.fromBytes(x));
  const pkAtk = bytesToHex(gx.subtract(G1.fromHex(victim.publicKey)).toBytes(true));
  const message = "같은 메시지: 이 LP는 초판입니다";
  const forged = sign(message, x); // 공격자 혼자 만든 서명 x·H(m)

  it("pk_atk는 형식상 유효한 공개키다 (점 검사만으로는 막을 수 없음)", () => {
    assert.deepEqual(checkPublicKey(pkAtk), { ok: true });
  });

  it("공개키 합 검증 방식에서는 피해자 서명 없이 통과한다 (공격 성공)", () => {
    const aggregatePk = bls.aggregatePublicKeys([hexToBytes(victim.publicKey), hexToBytes(pkAtk)]);
    assert.equal(bytesToHex(aggregatePk.toBytes(true)), getPublicKey(x)); // pk_victim + pk_atk = g1·x
    const ok = bls.verify(hexToBytes(forged), bls.hash(new TextEncoder().encode(message), SIG_DST), aggregatePk);
    assert.equal(ok, true, "naive 방식은 위조 서명을 받아들인다");
  });

  it("같은 pk_atk는 popVerify에서 거부된다", () => {
    // 공격자가 낼 수 있는 값: x로 만든 PoP(g1·x의 PoP) — pk_atk의 PoP가 아니다
    assert.equal(popVerify(pkAtk, popProve(x)), false);
    // 피해자의 PoP를 베껴도 실패
    assert.equal(popVerify(pkAtk, victim.pop), false);
  });

  it("우리 aggregateVerify는 같은 메시지 묶음을 거부한다", () => {
    assert.equal(
      aggregateVerify(forged, [
        { message, publicKey: victim.publicKey },
        { message, publicKey: pkAtk },
      ]),
      false,
    );
  });
});
