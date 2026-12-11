// verifyCertificate: 성공 경로와 각 실패 이유
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildCertificate, verifyCertificate, type Certificate, type CertificateBody } from "../../lib/appraisal-protocol";
import { buildTestCertificate, trustedList } from "./fixtures";

const { certificate } = buildTestCertificate();
const trusted = trustedList();
const clone = (): Certificate => structuredClone(certificate);
/** 본문을 바꾼 뒤 ID까지 다시 계산(공격자가 ID를 맞춰 놓아도 서명에서 걸리는지 보기 위해) */
const reissue = (c: Certificate): Certificate => {
  const body: Partial<Certificate> = { ...c };
  delete body.certificateId;
  return buildCertificate(body as CertificateBody);
};

describe("verifyCertificate", () => {
  it("올바른 인증서는 성공", () => {
    assert.deepEqual(verifyCertificate(certificate, trusted), { ok: true });
  });
  it("결과를 바꾸면 certificateId 불일치로 실패", () => {
    const c = clone();
    (c.appraisals[1].result as { opinion: string }).opinion += ".";
    const r = verifyCertificate(c, trusted);
    assert.equal(r.ok, false);
    assert.match((r as { reason: string }).reason, /인증서 ID/);
  });
  it("결과를 바꾸고 ID까지 다시 계산해도 집계 서명에서 실패", () => {
    const c = clone();
    (c.appraisals[1].result as { opinion: string }).opinion += ".";
    const r = verifyCertificate(reissue(c), trusted);
    assert.equal(r.ok, false);
    assert.match((r as { reason: string }).reason, /집계 서명/);
  });
  it("tokenId를 바꾸고 ID를 다시 계산해도 실패", () => {
    const r = verifyCertificate(reissue({ ...clone(), tokenId: 8 }), trusted);
    assert.equal(r.ok, false);
  });
  it("신뢰 목록에 없는 공개키 → 실패", () => {
    const r = verifyCertificate(certificate, trusted.slice(1));
    assert.equal(r.ok, false);
    assert.match((r as { reason: string }).reason, /신뢰 목록/);
  });
  it("신뢰 목록의 PoP가 틀리면 실패", () => {
    const bad = trusted.map((t, i) => (i === 0 ? { ...t, pop: trusted[1].pop } : t));
    assert.match((verifyCertificate(certificate, bad) as { reason: string }).reason, /PoP/);
  });
  it("공개키 소유자(appraiserId)가 신뢰 목록과 다르면 실패", () => {
    const bad = trusted.map((t, i) => (i === 0 ? { ...t, appraiserId: "someone-else" } : t));
    assert.equal(verifyCertificate(certificate, bad).ok, false);
  });
  it("발급 전에 폐기된 키 → 실패, 발급 후에 폐기된 키 → 과거 인증서는 여전히 유효", () => {
    const before = trusted.map((t, i) => (i === 0 ? { ...t, revokedAt: "2026-12-01T00:00:00Z" } : t));
    const after = trusted.map((t, i) => (i === 0 ? { ...t, revokedAt: "2026-12-31T00:00:00Z" } : t));
    assert.equal(verifyCertificate(certificate, before).ok, false);
    assert.equal(verifyCertificate(certificate, after).ok, true);
  });
  it("항목 2개뿐이거나 순서가 다르면 실패", () => {
    const two = clone();
    two.appraisals.pop();
    assert.equal(verifyCertificate(reissue(two), trusted).ok, false);
    const reordered = clone();
    reordered.appraisals.reverse();
    assert.equal(verifyCertificate(reissue(reordered), trusted).ok, false);
  });
  it("버전·체인·컨트랙트가 다르면 실패", () => {
    assert.equal(verifyCertificate({ ...clone(), version: "V2" as never }, trusted).ok, false);
    assert.equal(verifyCertificate(reissue({ ...clone(), chainId: 1 }), trusted).ok, false);
    assert.equal(verifyCertificate(reissue({ ...clone(), nftContract: "0x" + "0".repeat(40) }), trusted).ok, false);
  });
  it("형식이 망가진 입력에도 예외 대신 실패 결과를 준다", () => {
    assert.equal(verifyCertificate(null as never, trusted).ok, false);
    assert.equal(verifyCertificate({ ...clone(), appraisals: null } as never, trusted).ok, false);
  });
});
