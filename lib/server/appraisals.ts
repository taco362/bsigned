import "server-only";

// 감정 결과 제출(개별 BLS 서명)과 조회.
import type { DatabaseSync } from "node:sqlite";
import {
  buildAppraisalMessage,
  canonicalJson,
  checkResult,
  isLowerHex,
  isRole,
  isSignedAt,
  SIGNATURE_HEX_LENGTH,
  verify,
  type Role,
} from "@/lib/appraisal-protocol";
import { getApprovedKey } from "./appraisers";
import { ApiError, isUniqueViolation } from "./errors";
import { getRequest, type AppraisalRequest } from "./requests";

/** signedAt이 서버 시각에서 벗어나도 되는 범위 */
export const SIGNED_AT_TOLERANCE_MS = 5 * 60 * 1000;

export interface StoredAppraisal {
  requestId: string;
  role: Role;
  appraiserId: string;
  name: string;
  publicKey: string;
  result: object;
  signedAt: string;
  signature: string;
}

interface Row {
  request_id: string;
  role: Role;
  appraiser_sub: string;
  public_key: string;
  result_json: string;
  signed_at: string;
  signature: string;
  name: string;
}

export function listAppraisals(db: DatabaseSync, requestId: string): StoredAppraisal[] {
  const rows = db
    .prepare(
      `SELECT a.*, k.name FROM appraisals a JOIN appraisers k ON k.public_key = a.public_key WHERE a.request_id = ?`,
    )
    .all(requestId) as unknown as Row[];
  return rows.map((r) => ({
    requestId: r.request_id,
    role: r.role,
    appraiserId: r.appraiser_sub,
    name: r.name,
    publicKey: r.public_key,
    result: JSON.parse(r.result_json),
    signedAt: r.signed_at,
    signature: r.signature,
  }));
}

/** 서명 대상 메시지 (화면의 "서명 미리보기"와 서버 검증이 같은 함수를 쓴다) */
export function messageFor(request: AppraisalRequest, a: { role: Role; appraiserId: string; publicKey: string; signedAt: string; result: unknown }) {
  return buildAppraisalMessage({
    chainId: request.chainId,
    nftContract: request.nftContract,
    tokenId: request.tokenId,
    requestId: request.requestId,
    role: a.role,
    appraiserId: a.appraiserId,
    publicKey: a.publicKey,
    signedAt: a.signedAt,
    result: a.result,
  });
}

/**
 * 감정 결과 제출. 확인 순서:
 * 신청이 열려 있음 → 감정사 키가 approved → 같은 역할이 비어 있고 이 감정사가 다른 역할을 맡지 않음
 * → 결과 스키마 → signedAt이 서버 시각 ±5분 → 서버가 메시지를 다시 만들어 개별 서명 검증 → 저장
 */
export function submitAppraisal(
  db: DatabaseSync,
  input: { requestId: string; appraiserSub: string; role: unknown; result: unknown; signedAt: unknown; signature: unknown },
  now: Date,
): StoredAppraisal {
  const request = getRequest(db, input.requestId);
  if (!request) throw new ApiError(404, "감정 신청을 찾을 수 없습니다.");
  if (request.status !== "open") throw new ApiError(409, "이미 마감된 감정 신청입니다.");

  const key = getApprovedKey(db, input.appraiserSub);
  if (!key) throw new ApiError(403, "승인된 감정사 공개키가 없습니다. 키를 등록하고 관리자 승인을 받으세요.");

  if (!isRole(input.role)) throw new ApiError(400, "감정 항목(role)은 release, pressing, cover 중 하나여야 합니다.");
  const role = input.role;
  const taken = db
    .prepare("SELECT role, appraiser_sub FROM appraisals WHERE request_id = ? AND (role = ? OR appraiser_sub = ?)")
    .all(request.requestId, role, input.appraiserSub) as unknown as { role: Role; appraiser_sub: string }[];
  if (taken.some((t) => t.role === role)) throw new ApiError(409, "이 항목은 이미 다른 감정사가 서명했습니다.");
  if (taken.some((t) => t.appraiser_sub === input.appraiserSub)) {
    throw new ApiError(409, "이 신청에서 이미 다른 항목을 맡았습니다. 감정사 한 명은 한 항목만 서명할 수 있습니다.");
  }

  const resultCheck = checkResult(role, input.result);
  if (!resultCheck.ok) throw new ApiError(400, resultCheck.reason);
  if (!isSignedAt(input.signedAt)) throw new ApiError(400, "signedAt은 ISO 8601 UTC 초 단위여야 합니다 (예 2026-12-12T03:04:05Z).");
  if (Math.abs(Date.parse(input.signedAt) - now.getTime()) > SIGNED_AT_TOLERANCE_MS) {
    throw new ApiError(400, "서명 시각이 서버 시각과 5분 넘게 차이 납니다. 기기 시계를 확인한 뒤 다시 서명하세요.");
  }
  if (!isLowerHex(input.signature, SIGNATURE_HEX_LENGTH)) throw new ApiError(400, "서명은 소문자 hex 192자여야 합니다.");

  const message = messageFor(request, {
    role,
    appraiserId: input.appraiserSub,
    publicKey: key.publicKey,
    signedAt: input.signedAt,
    result: input.result,
  });
  if (!verify(input.signature, message, key.publicKey)) {
    throw new ApiError(400, "서명 검증에 실패했습니다. 승인된 키로 이 감정 내용에 서명했는지 확인하세요.");
  }

  try {
    db.prepare(
      `INSERT INTO appraisals (request_id, role, appraiser_sub, public_key, result_json, signed_at, signature)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(request.requestId, role, input.appraiserSub, key.publicKey, canonicalJson(input.result), input.signedAt, input.signature);
  } catch (error) {
    if (isUniqueViolation(error)) throw new ApiError(409, "방금 다른 서명이 먼저 저장되었습니다. 새로고침 후 확인하세요.");
    throw error;
  }
  return listAppraisals(db, request.requestId).find((a) => a.role === role)!;
}
