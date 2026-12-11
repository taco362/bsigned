import "server-only";

// 인증서 발급(집계 서명)과 조회 (지시문 6장).
import type { DatabaseSync } from "node:sqlite";
import {
  aggregateSignatures,
  buildCertificate,
  CHAIN_ID,
  NFT_CONTRACT,
  popVerify,
  PROTOCOL_VERSION,
  ROLES,
  toSignedAt,
  verify,
  verifyCertificate,
  type Certificate,
} from "@/lib/appraisal-protocol";
import { getKey, trustedAppraisers } from "./appraisers";
import { listAppraisals, messageFor } from "./appraisals";
import { transaction } from "./db";
import { ApiError } from "./errors";
import { getRequest } from "./requests";

export function getCertificate(db: DatabaseSync, id: string): Certificate | null {
  const row = db.prepare("SELECT body_json FROM certificates WHERE id = ?").get(id) as { body_json: string } | undefined;
  return row ? (JSON.parse(row.body_json) as Certificate) : null;
}

/** 공개 조회. 조건을 준 것만 거른다. 최신순 */
export function listCertificates(
  db: DatabaseSync,
  filter: { chainId?: number; nftContract?: string; tokenId?: number },
): Certificate[] {
  const where: string[] = [];
  const params: (string | number)[] = [];
  const add = (clause: string, value: string | number) => {
    where.push(clause);
    params.push(value);
  };
  if (filter.chainId !== undefined) add("r.chain_id = ?", filter.chainId);
  if (filter.nftContract !== undefined) add("r.nft_contract = ?", filter.nftContract.toLowerCase());
  if (filter.tokenId !== undefined) add("r.token_id = ?", filter.tokenId);
  const sql = `SELECT c.body_json FROM certificates c JOIN requests r ON r.id = c.request_id
    ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY c.issued_at DESC, c.id`;
  return (db.prepare(sql).all(...params) as { body_json: string }[]).map((r) => JSON.parse(r.body_json) as Certificate);
}

/**
 * 인증서 발급. 발급 조건(하나라도 어기면 거부하고 이유를 응답한다):
 * 1. 항목 3개마다 서명이 정확히 1개  2. 서명자 sub·공개키가 모두 다름
 * 3. 각 서명자의 키가 지금 approved이고 PoP 검증 통과  4. 저장된 개별 서명을 메시지를 다시 만들어 재검증
 * 5. 집계 서명을 만든 뒤 verifyCertificate 성공(실패하면 저장하지 않음)  6. chainId·nftContract가 고정 값
 */
export function issueCertificate(db: DatabaseSync, requestId: string, now: Date): Certificate {
  const request = getRequest(db, requestId);
  if (!request) throw new ApiError(404, "감정 신청을 찾을 수 없습니다.");
  if (request.status !== "open") throw new ApiError(409, "이미 인증서가 발급되었거나 마감된 신청입니다.");
  if (request.chainId !== CHAIN_ID || request.nftContract !== NFT_CONTRACT) {
    throw new ApiError(409, "감정 대상 체인 또는 NFT 컨트랙트가 고정 값과 다릅니다."); // 조건 6
  }

  const stored = listAppraisals(db, requestId);
  const byRole = ROLES.map((role) => stored.filter((a) => a.role === role));
  const missing = ROLES.filter((_, i) => byRole[i].length !== 1);
  if (missing.length) throw new ApiError(409, `서명이 없는 항목이 있습니다: ${missing.join(", ")}`); // 조건 1
  const ordered = byRole.map((list) => list[0]);

  if (new Set(ordered.map((a) => a.appraiserId)).size !== ROLES.length || new Set(ordered.map((a) => a.publicKey)).size !== ROLES.length) {
    throw new ApiError(409, "감정사 3명과 공개키 3개가 모두 서로 달라야 합니다."); // 조건 2
  }
  for (const a of ordered) {
    const key = getKey(db, a.publicKey);
    if (!key || key.status !== "approved" || key.appraiserId !== a.appraiserId) {
      throw new ApiError(409, `${a.role} 감정사(${a.name})의 키가 승인 상태가 아닙니다.`); // 조건 3
    }
    if (!popVerify(key.publicKey, key.pop)) throw new ApiError(409, `${a.role} 감정사(${a.name})의 PoP 검증에 실패했습니다.`);
    if (!verify(a.signature, messageFor(request, a), a.publicKey)) {
      throw new ApiError(409, `${a.role} 감정사(${a.name})의 저장된 서명 검증에 실패했습니다.`); // 조건 4
    }
  }

  const certificate = buildCertificate({
    version: PROTOCOL_VERSION,
    chainId: request.chainId,
    nftContract: request.nftContract,
    tokenId: request.tokenId,
    requestId: request.requestId,
    requester: { sub: request.requesterSub, wallet: request.requesterWallet },
    issuedAt: toSignedAt(now),
    appraisals: ordered.map((a) => ({
      role: a.role,
      appraiserId: a.appraiserId,
      name: a.name,
      publicKey: a.publicKey,
      result: a.result,
      signedAt: a.signedAt,
    })),
    aggregateSignature: aggregateSignatures(ordered.map((a) => a.signature)),
  });
  const check = verifyCertificate(certificate, trustedAppraisers(db)); // 조건 5
  if (!check.ok) throw new ApiError(409, `인증서 검증에 실패해 발급하지 않았습니다: ${check.reason}`);

  transaction(db, () => {
    db.prepare("INSERT INTO certificates (id, request_id, body_json, aggregate_signature, issued_at) VALUES (?, ?, ?, ?, ?)").run(
      certificate.certificateId,
      requestId,
      JSON.stringify(certificate),
      certificate.aggregateSignature,
      certificate.issuedAt,
    );
    db.prepare("UPDATE requests SET status = 'issued' WHERE id = ?").run(requestId);
  });
  return certificate;
}
