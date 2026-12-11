// 테스트 1, 2, 6: 단일 서명, 서로 다른 메시지 집계 검증, 공개키 유효성 검사
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { bls12_381 } from "@noble/curves/bls12-381.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import {
  aggregateSignatures,
  aggregateVerify,
  checkPublicKey,
  generateSecretKey,
  getPublicKey,
  sign,
  verify,
  PUBLIC_KEY_HEX_LENGTH,
  SIGNATURE_HEX_LENGTH,
} from "../../lib/appraisal-protocol";
import { TEST_APPRAISERS } from "./fixtures";

describe("1. 단일 서명", () => {
  const sk = generateSecretKey();
  const pk = getPublicKey(sk);
  const sig = sign("감정 메시지", sk);

  it("길이와 인코딩이 규약과 같다 (소문자 hex, 0x 없음)", () => {
    assert.equal(sk.length, 32);
    assert.match(pk, new RegExp(`^[0-9a-f]{${PUBLIC_KEY_HEX_LENGTH}}$`));
    assert.match(sig, new RegExp(`^[0-9a-f]{${SIGNATURE_HEX_LENGTH}}$`));
  });
  it("올바른 메시지·공개키로 검증하면 성공", () => {
    assert.equal(verify(sig, "감정 메시지", pk), true);
  });
  it("다른 메시지로 검증하면 실패", () => {
    assert.equal(verify(sig, "감정 메시지!", pk), false);
  });
  it("다른 공개키로 검증하면 실패", () => {
    assert.equal(verify(sig, "감정 메시지", TEST_APPRAISERS[0].publicKey), false);
  });
  it("형식이 틀린 서명은 예외 없이 실패", () => {
    assert.equal(verify(sig.toUpperCase(), "감정 메시지", pk), false);
    assert.equal(verify(sig.slice(2), "감정 메시지", pk), false);
    assert.equal(verify("0x" + sig, "감정 메시지", pk), false);
  });
});

describe("2. 서로 다른 메시지 3개 집계 검증", () => {
  const messages = ["메시지 release", "메시지 pressing", "메시지 cover"];
  const sigs = messages.map((m, i) => sign(m, TEST_APPRAISERS[i].secretKey));
  const agg = aggregateSignatures(sigs);
  const items = messages.map((message, i) => ({ message, publicKey: TEST_APPRAISERS[i].publicKey }));

  it("감정사 3명의 집계 서명이 검증된다", () => {
    assert.equal(aggregateVerify(agg, items), true);
  });
  it("서명 순서와 무관하게 같은 집계 서명이 나온다", () => {
    assert.equal(aggregateSignatures([sigs[2], sigs[0], sigs[1]]), agg);
  });
  it("같은 메시지가 두 번 들어가면 거부한다 (rogue key 방지)", () => {
    assert.equal(aggregateVerify(agg, [items[0], { ...items[1], message: items[0].message }, items[2]]), false);
  });
  it("항목이 비어 있으면 실패", () => {
    assert.equal(aggregateVerify(agg, []), false);
  });
});

describe("6. 공개키 유효성 검사", () => {
  const valid = TEST_APPRAISERS[0].publicKey;
  const Fp = bls12_381.fields.Fp;

  // 압축 G1 인코딩: 첫 바이트 상위 비트 0x80(압축 플래그) + x 좌표 381비트
  function compressedWithX(x: bigint): string {
    return (x | (1n << 383n)).toString(16).padStart(96, "0");
  }
  // y² = x³ + 4 의 우변이 제곱수인지(곡선 위 점이 존재하는지)
  function onCurve(x: bigint): boolean {
    const rhs = Fp.add(Fp.mul(Fp.sqr(x), x), 4n);
    return Fp.eql(Fp.pow(rhs, (Fp.ORDER - 1n) / 2n), Fp.ONE);
  }

  it("올바른 공개키는 통과", () => {
    assert.deepEqual(checkPublicKey(valid), { ok: true });
  });
  it("항등원(무한원점) 공개키를 거부", () => {
    const identity = bytesToHex(bls12_381.G1.Point.ZERO.toBytes(true));
    assert.equal(identity, "c0" + "00".repeat(47));
    assert.equal(checkPublicKey(identity).ok, false);
    assert.equal(verify(sign("m", TEST_APPRAISERS[0].secretKey), "m", identity), false);
  });
  it("잘못된 길이를 거부 (47바이트, 49바이트, 96바이트 비압축)", () => {
    assert.equal(checkPublicKey(valid.slice(2)).ok, false);
    assert.equal(checkPublicKey(valid + "00").ok, false);
    const uncompressed = bytesToHex(bls12_381.G1.Point.fromHex(valid).toBytes(false));
    assert.equal(checkPublicKey(uncompressed).ok, false);
  });
  it("대문자 hex, 0x 접두사, 문자열이 아닌 값을 거부", () => {
    assert.equal(checkPublicKey(valid.toUpperCase()).ok, false);
    assert.equal(checkPublicKey("0x" + valid.slice(2)).ok, false);
    assert.equal(checkPublicKey(undefined).ok, false);
  });
  it("곡선 밖의 점을 거부", () => {
    let x = 1n;
    while (onCurve(x)) x++;
    assert.equal(checkPublicKey(compressedWithX(x)).ok, false);
  });
  it("곡선 위지만 소수 위수 부분군 밖의 점을 거부", () => {
    let x = 1n;
    while (!onCurve(x)) x++;
    // 부분군 밖인지 noble로 직접 확인(곡선 위 점으로 만들고 torsion 검사)
    const y = Fp.sqrt(Fp.add(Fp.mul(Fp.sqr(x), x), 4n));
    const point = bls12_381.G1.Point.fromAffine({ x, y });
    assert.equal(point.isTorsionFree(), false);
    assert.equal(checkPublicKey(compressedWithX(x)).ok, false);
  });
});
