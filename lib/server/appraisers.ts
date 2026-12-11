import "server-only";

// 감정사 공개키 등록·승인·폐기와 조회.
import type { DatabaseSync } from "node:sqlite";
import { checkPublicKey, isLowerHex, popVerify, SIGNATURE_HEX_LENGTH, type TrustedAppraiser } from "@/lib/appraisal-protocol";
import { transaction } from "./db";
import { ApiError, isUniqueViolation } from "./errors";

export type AppraiserStatus = "pending" | "approved" | "revoked";

export interface AppraiserKey {
  appraiserId: string;
  name: string;
  publicKey: string;
  pop: string;
  status: AppraiserStatus;
  createdAt: string;
  approvedAt: string | null;
  approvedBy: string | null;
  revokedAt: string | null;
}

interface Row {
  sub: string;
  name: string;
  public_key: string;
  pop: string;
  status: AppraiserStatus;
  created_at: string;
  approved_at: string | null;
  approved_by: string | null;
  revoked_at: string | null;
}

const toKey = (r: Row): AppraiserKey => ({
  appraiserId: r.sub,
  name: r.name,
  publicKey: r.public_key,
  pop: r.pop,
  status: r.status,
  createdAt: r.created_at,
  approvedAt: r.approved_at,
  approvedBy: r.approved_by,
  revokedAt: r.revoked_at,
});

export function listAppraiserKeys(db: DatabaseSync): AppraiserKey[] {
  return (db.prepare("SELECT * FROM appraisers ORDER BY created_at, public_key").all() as unknown as Row[]).map(toKey);
}

/** 감정사의 모든 키(최신순) */
export function listKeysOf(db: DatabaseSync, sub: string): AppraiserKey[] {
  const rows = db.prepare("SELECT * FROM appraisers WHERE sub = ? ORDER BY created_at DESC").all(sub) as unknown as Row[];
  return rows.map(toKey);
}

export function getKey(db: DatabaseSync, publicKey: string): AppraiserKey | null {
  const row = db.prepare("SELECT * FROM appraisers WHERE public_key = ?").get(publicKey) as Row | undefined;
  return row ? toKey(row) : null;
}

/** 감정사의 승인된 키. 없으면 null */
export function getApprovedKey(db: DatabaseSync, sub: string): AppraiserKey | null {
  const row = db.prepare("SELECT * FROM appraisers WHERE sub = ? AND status = 'approved'").get(sub) as Row | undefined;
  return row ? toKey(row) : null;
}

/**
 * 공개키 등록(승인 대기). 서버가 공개키 형식·부분군과 PoP를 검사한다.
 * - 승인 대기 중인 키가 있으면 새 키로 바꾼다(대기 키는 서명에 쓰인 적이 없다).
 * - 승인된 키가 있으면 거부한다. 교체하려면 관리자가 먼저 폐기한다(폐기 키는 지우지 않는다).
 */
export function registerKey(
  db: DatabaseSync,
  input: { sub: string; name: string; publicKey: unknown; pop: unknown },
  now: Date,
): AppraiserKey {
  const keyCheck = checkPublicKey(input.publicKey);
  if (!keyCheck.ok) throw new ApiError(400, keyCheck.reason);
  const publicKey = input.publicKey as string;
  if (!isLowerHex(input.pop, SIGNATURE_HEX_LENGTH)) throw new ApiError(400, "PoP는 소문자 hex 192자여야 합니다.");
  if (!popVerify(publicKey, input.pop)) throw new ApiError(400, "소유 증명(PoP) 검증에 실패했습니다. 이 공개키의 개인키로 만든 PoP가 아닙니다.");

  const existing = getKey(db, publicKey);
  if (existing) throw new ApiError(409, "이미 등록된 공개키입니다. 새 키를 만들어 등록하세요.");
  if (getApprovedKey(db, input.sub)) {
    throw new ApiError(409, "이미 승인된 키가 있습니다. 키를 바꾸려면 관리자에게 기존 키 폐기를 요청하세요.");
  }
  try {
    transaction(db, () => {
      db.prepare("DELETE FROM appraisers WHERE sub = ? AND status = 'pending'").run(input.sub);
      db.prepare(
        "INSERT INTO appraisers (public_key, sub, name, pop, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)",
      ).run(publicKey, input.sub, input.name, input.pop as string, now.toISOString());
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ApiError(409, "이미 등록된 키가 있습니다. 새로고침 후 다시 확인하세요.");
    throw error;
  }
  return getKey(db, publicKey)!;
}

/** 승인 대기 키를 승인한다 */
export function approveKey(db: DatabaseSync, sub: string, adminSub: string, now: Date): AppraiserKey {
  const row = db.prepare("SELECT * FROM appraisers WHERE sub = ? AND status = 'pending'").get(sub) as Row | undefined;
  if (!row) throw new ApiError(404, "승인을 기다리는 키가 없습니다.");
  // 등록 때 검사했지만, 승인 시점에 다시 한 번 PoP를 확인한다(발급 조건 3)
  if (!popVerify(row.public_key, row.pop)) throw new ApiError(400, "저장된 PoP 검증에 실패해 승인할 수 없습니다.");
  db.prepare("UPDATE appraisers SET status = 'approved', approved_at = ?, approved_by = ? WHERE public_key = ?").run(
    now.toISOString(),
    adminSub,
    row.public_key,
  );
  return getKey(db, row.public_key)!;
}

/** 사용 중인 키(승인 또는 대기)를 폐기한다. 행은 지우지 않는다(과거 인증서 검증용) */
export function revokeKey(db: DatabaseSync, sub: string, now: Date): AppraiserKey {
  const row = db
    .prepare("SELECT * FROM appraisers WHERE sub = ? AND status IN ('pending', 'approved')")
    .get(sub) as Row | undefined;
  if (!row) throw new ApiError(404, "폐기할 키가 없습니다.");
  db.prepare("UPDATE appraisers SET status = 'revoked', revoked_at = ? WHERE public_key = ?").run(now.toISOString(), row.public_key);
  return getKey(db, row.public_key)!;
}

/** verifyCertificate에 넘길 신뢰 목록: 한 번이라도 승인된 키(승인 중 + 승인 후 폐기) */
export function trustedAppraisers(db: DatabaseSync): TrustedAppraiser[] {
  return listAppraiserKeys(db)
    .filter((k) => k.approvedAt !== null)
    .map((k) => ({ appraiserId: k.appraiserId, publicKey: k.publicKey, pop: k.pop, revokedAt: k.revokedAt }));
}
