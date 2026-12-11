// 테스트 전용 고정값. 여기 개인키는 공개된 테스트 상수이므로 실제로 쓰면 안 된다.
import { hexToBytes } from "@noble/hashes/utils.js";
import {
  aggregateSignatures,
  buildAppraisalMessage,
  buildCertificate,
  CHAIN_ID,
  getPublicKey,
  NFT_CONTRACT,
  popProve,
  sign,
  type Certificate,
  type CertificateAppraisal,
  type CertificateBody,
  type Role,
  type TrustedAppraiser,
} from "../../lib/appraisal-protocol";

export const TEST_SECRET_KEYS = ["11".repeat(32), "22".repeat(32), "33".repeat(32)];

export const TEST_APPRAISERS = [
  { appraiserId: "a1a1a1a1-0000-4000-8000-000000000001", name: "감정사 하나", role: "release" as Role },
  { appraiserId: "b2b2b2b2-0000-4000-8000-000000000002", name: "감정사 둘", role: "pressing" as Role },
  { appraiserId: "c3c3c3c3-0000-4000-8000-000000000003", name: "감정사 셋", role: "cover" as Role },
].map((a, i) => {
  const secretKey = hexToBytes(TEST_SECRET_KEYS[i]);
  return { ...a, secretKey, publicKey: getPublicKey(secretKey), pop: popProve(secretKey) };
});

export const TEST_REQUEST = {
  chainId: CHAIN_ID,
  nftContract: NFT_CONTRACT,
  tokenId: 7,
  requestId: "5f0c6b1e-7d2a-4c3b-9e8f-0123456789ab",
  requester: { sub: "d4d4d4d4-0000-4000-8000-000000000004", wallet: "0x1234567890abcdef1234567890abcdef12345678" },
  issuedAt: "2026-12-12T04:00:00Z",
};

export const TEST_RESULTS: Record<Role, object> = {
  release: {
    firstPress: true,
    releaseYear: 1977,
    label: "Warner Bros. Records",
    catalogNumber: "BSK 3010",
    opinion: "초판 라벨과 카탈로그 번호가 일치합니다.",
  },
  pressing: {
    matrix: "BSK-1-3010-A1 / BSK-2-3010-B1",
    pressingPlant: "Specialty Records Corporation",
    vinylGrade: "VG+",
    opinion: "가벼운 헤어라인 외에 재생에 문제 없음.",
  },
  cover: { coverGrade: "VG", inserts: "이너 슬리브 원본 포함", opinion: "모서리 마모, 링웨어 약간." },
};

export const TEST_SIGNED_AT: Record<Role, string> = {
  release: "2026-12-12T03:04:05Z",
  pressing: "2026-12-12T03:10:00Z",
  cover: "2026-12-12T03:20:30Z",
};

export function trustedList(): TrustedAppraiser[] {
  return TEST_APPRAISERS.map(({ appraiserId, publicKey, pop }) => ({ appraiserId, publicKey, pop }));
}

export function appraisalEntries(): CertificateAppraisal[] {
  return TEST_APPRAISERS.map((a) => ({
    role: a.role,
    appraiserId: a.appraiserId,
    name: a.name,
    publicKey: a.publicKey,
    result: TEST_RESULTS[a.role],
    signedAt: TEST_SIGNED_AT[a.role],
  }));
}

export function messageFor(entry: CertificateAppraisal, request = TEST_REQUEST): string {
  return buildAppraisalMessage({ ...request, ...entry });
}

/** 고정 입력으로 메시지 → 개별 서명 → 집계 서명 → 인증서를 만든다. */
export function buildTestCertificate(): {
  certificate: Certificate;
  messages: string[];
  signatures: string[];
} {
  const entries = appraisalEntries();
  const messages = entries.map((e) => messageFor(e));
  const signatures = messages.map((m, i) => sign(m, TEST_APPRAISERS[i].secretKey));
  const body: CertificateBody = {
    version: "B-SIDE-APPRAISAL-V1",
    ...TEST_REQUEST,
    appraisals: entries,
    aggregateSignature: aggregateSignatures(signatures),
  };
  return { certificate: buildCertificate(body), messages, signatures };
}
