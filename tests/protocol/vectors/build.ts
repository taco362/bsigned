// A와 공유하는 테스트 벡터(appraisal-v1.json)를 고정 입력으로 계산한다.
// scripts/generate-vectors.ts가 파일로 쓰고, vectors.test.ts가 파일과 비교한다.
import { canonicalJson, POP_DST, SIG_DST } from "../../../lib/appraisal-protocol";
import { appraisalEntries, buildTestCertificate, TEST_APPRAISERS, TEST_REQUEST, TEST_SECRET_KEYS } from "../fixtures";

export function buildVectors() {
  const { certificate, messages, signatures } = buildTestCertificate();
  return {
    description:
      "B-SIDE-APPRAISAL-V1 테스트 벡터. 개인키는 공개된 테스트 전용 상수다. " +
      "message는 UTF-8, 줄바꿈 \\n, 끝 줄바꿈 없음. 모든 hex는 소문자, 0x 없음.",
    scheme: "BLS12-381 min-pk (공개키 G1 48바이트 압축, 서명 G2 96바이트 압축)",
    dst: { signature: SIG_DST, pop: POP_DST },
    appraisers: TEST_APPRAISERS.map((a, i) => ({
      appraiserId: a.appraiserId,
      name: a.name,
      secretKey: TEST_SECRET_KEYS[i],
      publicKey: a.publicKey,
      pop: a.pop,
    })),
    request: TEST_REQUEST,
    appraisals: appraisalEntries().map((e, i) => ({
      ...e,
      resultCanonical: canonicalJson(e.result),
      message: messages[i],
      signature: signatures[i],
    })),
    aggregateSignature: certificate.aggregateSignature,
    certificateId: certificate.certificateId,
    certificate,
  };
}
