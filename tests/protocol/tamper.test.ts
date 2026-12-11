// 테스트 3: 감정 내용·대상·서명 구성을 바꾸면 집계 검증이 실패한다.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { aggregateSignatures, aggregateVerify, type CertificateAppraisal } from "../../lib/appraisal-protocol";
import { appraisalEntries, messageFor, TEST_APPRAISERS, TEST_REQUEST, buildTestCertificate } from "./fixtures";

describe("3. 변조 탐지 (집계 검증)", () => {
  const { messages, signatures, certificate } = buildTestCertificate();
  const agg = certificate.aggregateSignature;
  const entries = appraisalEntries();
  const itemsFor = (es: CertificateAppraisal[], request = TEST_REQUEST) =>
    es.map((e) => ({ message: messageFor(e, request), publicKey: e.publicKey }));

  it("기준: 원본 그대로면 성공", () => {
    assert.equal(aggregateVerify(agg, messages.map((message, i) => ({ message, publicKey: TEST_APPRAISERS[i].publicKey }))), true);
  });
  it("감정 결과 한 글자 변경 → 실패", () => {
    const changed = entries.map((e, i) =>
      i === 0 ? { ...e, result: { ...e.result, opinion: "초판 라벨과 카탈로그 번호가 일치합니다?" } } : e,
    );
    assert.equal(aggregateVerify(agg, itemsFor(changed)), false);
  });
  it("tokenId 변경 → 실패", () => {
    assert.equal(aggregateVerify(agg, itemsFor(entries, { ...TEST_REQUEST, tokenId: 8 })), false);
  });
  it("nftContract 변경 → 실패", () => {
    const other = "0x" + "b".repeat(40);
    assert.equal(aggregateVerify(agg, itemsFor(entries, { ...TEST_REQUEST, nftContract: other })), false);
  });
  it("서명 1개 누락 (2개만 집계) → 3개 메시지 검증 실패", () => {
    const partial = aggregateSignatures(signatures.slice(0, 2));
    assert.equal(aggregateVerify(partial, itemsFor(entries)), false);
  });
  it("서명 1개 누락된 집계 서명을 항목 3개짜리 인증서로 둔갑 → 실패", () => {
    const partial = aggregateSignatures([signatures[0], signatures[2]]);
    assert.equal(aggregateVerify(partial, itemsFor(entries)), false);
  });
  it("공개키와 메시지 짝 바꾸기 → 실패", () => {
    const items = itemsFor(entries);
    const swapped = [
      { message: items[0].message, publicKey: items[1].publicKey },
      { message: items[1].message, publicKey: items[0].publicKey },
      items[2],
    ];
    assert.equal(aggregateVerify(agg, swapped), false);
  });
});
