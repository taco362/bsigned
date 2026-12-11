import "server-only";

// 감정 신청 생성과 조회.
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { CHAIN_ID, NFT_CONTRACT, ROLES, type Role } from "@/lib/appraisal-protocol";
import { ApiError, isUniqueViolation } from "./errors";
import type { OwnerOf } from "./chain";

export type RequestStatus = "open" | "issued" | "cancelled";

export interface AppraisalRequest {
  requestId: string;
  chainId: number;
  nftContract: string;
  tokenId: number;
  requesterSub: string;
  requesterWallet: string;
  status: RequestStatus;
  createdAt: string;
  /** 서명이 끝난 항목 */
  signedRoles: Role[];
  certificateId: string | null;
}

interface Row {
  id: string;
  chain_id: number;
  nft_contract: string;
  token_id: number;
  requester_sub: string;
  requester_wallet: string;
  status: RequestStatus;
  created_at: string;
  roles: string | null;
  certificate_id: string | null;
}

const SELECT = `
SELECT r.*, (SELECT group_concat(role) FROM appraisals a WHERE a.request_id = r.id) AS roles,
       (SELECT id FROM certificates c WHERE c.request_id = r.id) AS certificate_id
FROM requests r`;

const toRequest = (r: Row): AppraisalRequest => {
  const signed = new Set((r.roles ?? "").split(",").filter(Boolean));
  return {
    requestId: r.id,
    chainId: r.chain_id,
    nftContract: r.nft_contract,
    tokenId: r.token_id,
    requesterSub: r.requester_sub,
    requesterWallet: r.requester_wallet,
    status: r.status,
    createdAt: r.created_at,
    signedRoles: ROLES.filter((role) => signed.has(role)),
    certificateId: r.certificate_id,
  };
};

export function getRequest(db: DatabaseSync, id: string): AppraisalRequest | null {
  const row = db.prepare(`${SELECT} WHERE r.id = ?`).get(id) as Row | undefined;
  return row ? toRequest(row) : null;
}

export function listRequestsBy(db: DatabaseSync, requesterSub: string): AppraisalRequest[] {
  return (db.prepare(`${SELECT} WHERE r.requester_sub = ? ORDER BY r.created_at DESC`).all(requesterSub) as unknown as Row[]).map(
    toRequest,
  );
}

export function listRequests(db: DatabaseSync, status?: RequestStatus): AppraisalRequest[] {
  const rows = status
    ? db.prepare(`${SELECT} WHERE r.status = ? ORDER BY r.created_at DESC`).all(status)
    : db.prepare(`${SELECT} ORDER BY r.created_at DESC`).all();
  return (rows as unknown as Row[]).map(toRequest);
}

export function isRequestStatus(value: unknown): value is RequestStatus {
  return value === "open" || value === "issued" || value === "cancelled";
}

/**
 * 감정 신청 생성 (A 서버가 호출). 토큰 검증은 호출 전에 끝나 있어야 한다.
 * 대상 체인·컨트랙트가 고정 값인지, B가 직접 조회한 ownerOf가 신청자 지갑인지, 같은 토큰에 열린 신청이 없는지 확인한다.
 */
export async function createRequest(
  db: DatabaseSync,
  input: { chainId: unknown; nftContract: unknown; tokenId: unknown; requesterSub: string; requesterWallet: string },
  deps: { ownerOf: OwnerOf; now: Date },
): Promise<AppraisalRequest> {
  if (input.chainId !== CHAIN_ID) throw new ApiError(400, `chainId는 ${CHAIN_ID}(Sepolia)여야 합니다.`);
  if (typeof input.nftContract !== "string" || input.nftContract.toLowerCase() !== NFT_CONTRACT) {
    throw new ApiError(400, "감정 대상이 아닌 NFT 컨트랙트입니다.");
  }
  const tokenId = input.tokenId;
  if (typeof tokenId !== "number" || !Number.isSafeInteger(tokenId) || tokenId < 0) {
    throw new ApiError(400, "tokenId는 0 이상의 정수여야 합니다.");
  }
  const owner = await deps.ownerOf(tokenId);
  if (owner !== input.requesterWallet) {
    throw new ApiError(
      403,
      "연동된 지갑이 이 토큰의 현재 소유자가 아닙니다. 판매 등록 중인 NFT(에스크로 보관)는 신청할 수 없습니다.",
    );
  }

  const id = randomUUID();
  try {
    db.prepare(
      `INSERT INTO requests (id, chain_id, nft_contract, token_id, requester_sub, requester_wallet, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`,
    ).run(id, CHAIN_ID, NFT_CONTRACT, tokenId, input.requesterSub, input.requesterWallet, deps.now.toISOString());
  } catch (error) {
    if (isUniqueViolation(error)) throw new ApiError(409, "이 토큰에 이미 진행 중인 감정 신청이 있습니다.");
    throw error;
  }
  return getRequest(db, id)!;
}
