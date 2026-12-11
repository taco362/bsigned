// 서명 메시지 v1 형식, 결과 스키마, 정준 JSON
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildAppraisalMessage, canonicalJson, checkResult, isSignedAt, toSignedAt } from "../../lib/appraisal-protocol";
import { appraisalEntries, TEST_REQUEST } from "./fixtures";

describe("정준 JSON", () => {
  it("키를 재귀적으로 정렬하고 공백 없이 쓴다", () => {
    assert.equal(canonicalJson({ b: 1, a: { d: [3, { z: true, y: null }], c: "x" } }), '{"a":{"c":"x","d":[3,{"y":null,"z":true}]},"b":1}');
  });
  it("문자열을 NFC로 정규화한다 (조합형 한글 = 완성형 한글)", () => {
    const nfd = "감정".normalize("NFD");
    assert.notEqual(nfd, "감정");
    assert.equal(canonicalJson({ [nfd]: nfd }), canonicalJson({ 감정: "감정" }));
  });
  it("정수가 아닌 숫자와 JSON이 아닌 값을 거부한다", () => {
    assert.throws(() => canonicalJson({ a: 1.5 }));
    assert.throws(() => canonicalJson({ a: Number.NaN }));
    assert.throws(() => canonicalJson({ a: undefined }));
    assert.throws(() => canonicalJson({ a: new Date() }));
  });
});

describe("서명 메시지 v1", () => {
  const entry = appraisalEntries()[0];
  const input = { ...TEST_REQUEST, ...entry };

  it("10줄, \\n 구분, 끝 줄바꿈 없음, 정해진 순서", () => {
    const msg = buildAppraisalMessage(input);
    const lines = msg.split("\n");
    assert.equal(lines.length, 10);
    assert.equal(msg.endsWith("\n"), false);
    assert.deepEqual(
      lines.map((l) => l.split(":")[0]),
      ["B-SIDE-APPRAISAL-V1", "chainId", "nftContract", "tokenId", "requestId", "role", "appraiserId", "publicKey", "signedAt", "result"],
    );
    assert.equal(lines[9], "result:" + canonicalJson(entry.result));
  });
  it("결과 문자열의 줄바꿈은 JSON 이스케이프되어 줄 구조를 깨지 못한다", () => {
    const msg = buildAppraisalMessage({ ...input, result: { ...entry.result, opinion: "첫 줄\nrole:cover" } });
    assert.equal(msg.split("\n").length, 10);
  });
  it("규약에 어긋난 입력은 예외", () => {
    assert.throws(() => buildAppraisalMessage({ ...input, nftContract: TEST_REQUEST.nftContract.toUpperCase().replace("0X", "0x") }));
    assert.throws(() => buildAppraisalMessage({ ...input, tokenId: 1.5 }));
    assert.throws(() => buildAppraisalMessage({ ...input, requestId: "not-a-uuid" }));
    assert.throws(() => buildAppraisalMessage({ ...input, publicKey: "0x" + input.publicKey }));
    assert.throws(() => buildAppraisalMessage({ ...input, signedAt: "2026-12-12T03:04:05.000Z" }));
    assert.throws(() => buildAppraisalMessage({ ...input, appraiserId: "a\nb" }));
  });
  it("signedAt 형식", () => {
    assert.equal(isSignedAt("2026-12-12T03:04:05Z"), true);
    assert.equal(isSignedAt("2026-02-30T00:00:00Z"), false);
    assert.equal(toSignedAt(new Date("2026-12-12T03:04:05.678Z")), "2026-12-12T03:04:05Z");
  });
});

describe("결과 스키마", () => {
  const base = { coverGrade: "VG", inserts: "없음", opinion: "양호" };
  it("올바른 결과 통과", () => assert.deepEqual(checkResult("cover", base), { ok: true }));
  it("필드 누락, 추가 필드, 잘못된 등급, 빈 문자열, 500자 초과 거부", () => {
    assert.equal(checkResult("cover", { coverGrade: "VG", inserts: "없음" }).ok, false);
    assert.equal(checkResult("cover", { ...base, extra: "x" }).ok, false);
    assert.equal(checkResult("cover", { ...base, coverGrade: "A" }).ok, false);
    assert.equal(checkResult("cover", { ...base, opinion: "  " }).ok, false);
    assert.equal(checkResult("cover", { ...base, opinion: "가".repeat(501) }).ok, false);
    assert.equal(checkResult("cover", { ...base, opinion: "가".repeat(500) }).ok, true);
  });
  it("release: firstPress는 boolean, releaseYear는 정수", () => {
    const r = { firstPress: true, releaseYear: 1977, label: "L", catalogNumber: "C", opinion: "O" };
    assert.equal(checkResult("release", r).ok, true);
    assert.equal(checkResult("release", { ...r, firstPress: "true" }).ok, false);
    assert.equal(checkResult("release", { ...r, releaseYear: 1977.5 }).ok, false);
  });
});
