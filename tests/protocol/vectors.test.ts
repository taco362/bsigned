// 테스트 7: 고정 테스트 벡터. A도 이 JSON으로 같은 결과가 나오는지 확인한다.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hexToBytes } from "@noble/hashes/utils.js";
import {
  aggregateSignatures,
  buildAppraisalMessage,
  computeCertificateId,
  getPublicKey,
  popProve,
  sign,
  verifyCertificate,
  type Role,
} from "../../lib/appraisal-protocol";
import { buildVectors } from "./vectors/build";

const file = JSON.parse(readFileSync(new URL("./vectors/appraisal-v1.json", import.meta.url), "utf8"));

describe("7. 테스트 벡터 appraisal-v1.json", () => {
  it("현재 코드로 계산한 값이 저장된 벡터와 완전히 같다", () => {
    assert.deepEqual(buildVectors(), file);
  });

  it("벡터 파일만으로 각 단계를 다시 계산할 수 있다 (A에서 같은 절차로 확인)", () => {
    for (const a of file.appraisers) {
      const sk = hexToBytes(a.secretKey);
      assert.equal(getPublicKey(sk), a.publicKey);
      assert.equal(popProve(sk), a.pop);
    }
    type VectorAppraisal = {
      role: Role;
      appraiserId: string;
      publicKey: string;
      signedAt: string;
      result: object;
      message: string;
      signature: string;
    };
    file.appraisals.forEach((a: VectorAppraisal, i: number) => {
      const message = buildAppraisalMessage({
        ...file.request,
        role: a.role,
        appraiserId: a.appraiserId,
        publicKey: a.publicKey,
        signedAt: a.signedAt,
        result: a.result,
      });
      assert.equal(message, a.message);
      const signer = file.appraisers.find((p: { appraiserId: string }) => p.appraiserId === a.appraiserId);
      assert.equal(sign(message, hexToBytes(signer.secretKey)), a.signature, `서명 ${i}`);
    });
    assert.equal(aggregateSignatures(file.appraisals.map((a: { signature: string }) => a.signature)), file.aggregateSignature);
    const { certificateId, ...body } = file.certificate;
    assert.equal(computeCertificateId(body), certificateId);
    assert.equal(certificateId, file.certificateId);
  });

  it("벡터의 인증서가 verifyCertificate를 통과한다", () => {
    const trusted = file.appraisers.map((a: { appraiserId: string; publicKey: string; pop: string }) => ({
      appraiserId: a.appraiserId,
      publicKey: a.publicKey,
      pop: a.pop,
    }));
    assert.deepEqual(verifyCertificate(file.certificate, trusted), { ok: true });
  });
});
