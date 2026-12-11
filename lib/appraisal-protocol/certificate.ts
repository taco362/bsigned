// 인증서 형식, certificateId 계산, 순수 검증 함수 (지시문 6장, A도 그대로 쓴다).
import { sha256 } from "@noble/hashes/sha2.js";
import { aggregateVerify, checkPublicKey, popVerify, SIGNATURE_HEX_LENGTH } from "./bls";
import { canonicalJson } from "./canonicalJson";
import { isLowerHex, toHex, utf8 } from "./hex";
import { buildAppraisalMessage, PROTOCOL_VERSION, ROLES, type Role } from "./message";

/** 이 서비스가 감정하는 체인과 NFT 컨트랙트(고정 값) */
export const CHAIN_ID = 11155111;
export const NFT_CONTRACT = "0xa0e39cf8fc00b4bd7c383a38d90801a41f936348";

export interface CertificateAppraisal {
  role: Role;
  appraiserId: string;
  name: string;
  publicKey: string;
  result: object;
  signedAt: string;
}

export interface Certificate {
  version: typeof PROTOCOL_VERSION;
  certificateId: string;
  chainId: number;
  nftContract: string;
  tokenId: number;
  requestId: string;
  requester: { sub: string; wallet: string };
  issuedAt: string;
  appraisals: CertificateAppraisal[];
  aggregateSignature: string;
}

export type CertificateBody = Omit<Certificate, "certificateId">;

/** 신뢰 목록의 한 항목 (B의 GET /api/appraisers 응답에서 만든다) */
export interface TrustedAppraiser {
  appraiserId: string;
  publicKey: string;
  pop: string;
  /** 폐기 시각. 인증서 발급(issuedAt) 이전에 폐기된 키면 검증 실패 */
  revokedAt?: string | null;
}

export type VerifyResult = { ok: true } | { ok: false; reason: string };

/** certificateId = sha256(canonicalJson(certificateId를 뺀 나머지 전체)) 소문자 hex */
export function computeCertificateId(body: CertificateBody): string {
  return toHex(sha256(utf8(canonicalJson(body))));
}

export function buildCertificate(body: CertificateBody): Certificate {
  return { ...body, certificateId: computeCertificateId(body) };
}

/** 인증서 한 항목의 서명 대상 메시지를 다시 만든다. */
export function appraisalMessage(cert: CertificateBody, a: CertificateAppraisal): string {
  return buildAppraisalMessage({
    chainId: cert.chainId,
    nftContract: cert.nftContract,
    tokenId: cert.tokenId,
    requestId: cert.requestId,
    role: a.role,
    appraiserId: a.appraiserId,
    publicKey: a.publicKey,
    signedAt: a.signedAt,
    result: a.result,
  });
}

export function verifyCertificate(cert: Certificate, trustedAppraisers: TrustedAppraiser[]): VerifyResult {
  const fail = (reason: string): VerifyResult => ({ ok: false, reason });
  try {
    if (typeof cert !== "object" || cert === null) return fail("인증서 형식이 아닙니다");
    if (cert.version !== PROTOCOL_VERSION) return fail("지원하지 않는 인증서 버전입니다");
    if (cert.chainId !== CHAIN_ID) return fail("감정 대상 체인이 다릅니다");
    if (cert.nftContract !== NFT_CONTRACT) return fail("감정 대상 NFT 컨트랙트가 다릅니다");

    const { certificateId, ...body } = cert;
    if (computeCertificateId(body) !== certificateId) {
      return fail("인증서 ID가 본문과 일치하지 않습니다 (본문이 변경되었습니다)");
    }

    const appraisals = cert.appraisals;
    if (!Array.isArray(appraisals) || appraisals.length !== ROLES.length) {
      return fail("감정 항목 3개의 서명이 모두 있어야 합니다");
    }
    for (let i = 0; i < ROLES.length; i++) {
      if (appraisals[i].role !== ROLES[i]) return fail("감정 항목이 release, pressing, cover 순서가 아닙니다");
    }
    if (new Set(appraisals.map((a) => a.appraiserId)).size !== ROLES.length) {
      return fail("감정사 3명이 서로 다른 사람이어야 합니다");
    }
    if (new Set(appraisals.map((a) => a.publicKey)).size !== ROLES.length) {
      return fail("감정사 3명의 공개키가 서로 달라야 합니다");
    }

    for (const a of appraisals) {
      const keyCheck = checkPublicKey(a.publicKey);
      if (!keyCheck.ok) return fail(`${a.role} 감정사 공개키 오류: ${keyCheck.reason}`);
      const trusted = trustedAppraisers.find((t) => t.publicKey === a.publicKey);
      if (!trusted) return fail(`${a.role} 감정사(${a.name})의 공개키가 신뢰 목록에 없습니다`);
      if (trusted.appraiserId !== a.appraiserId) {
        return fail(`${a.role} 감정사 공개키의 소유자가 신뢰 목록과 다릅니다`);
      }
      if (!popVerify(trusted.publicKey, trusted.pop)) {
        return fail(`${a.role} 감정사(${a.name})의 소유 증명(PoP)이 유효하지 않습니다`);
      }
      if (trusted.revokedAt && Date.parse(trusted.revokedAt) <= Date.parse(cert.issuedAt)) {
        return fail(`${a.role} 감정사(${a.name})의 키가 인증서 발급 전에 폐기되었습니다`);
      }
    }

    if (!isLowerHex(cert.aggregateSignature, SIGNATURE_HEX_LENGTH)) {
      return fail("집계 서명 형식이 올바르지 않습니다 (G2 압축 hex 192자)");
    }
    const items = appraisals.map((a) => ({ message: appraisalMessage(body, a), publicKey: a.publicKey }));
    if (!aggregateVerify(cert.aggregateSignature, items)) {
      return fail("집계 서명 검증에 실패했습니다 (감정 내용이나 서명이 변경되었습니다)");
    }
    return { ok: true };
  } catch (e) {
    return fail(`인증서 형식 오류: ${e instanceof Error ? e.message : String(e)}`);
  }
}
