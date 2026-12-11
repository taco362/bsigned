// 서명 대상 메시지 v1 빌더와 감정 결과 스키마 (지시문 5장, A와 공유하는 규약).
import { canonicalJson } from "./canonicalJson";
import { isLowerHex } from "./hex";
import { PUBLIC_KEY_HEX_LENGTH } from "./bls";

export const PROTOCOL_VERSION = "B-SIDE-APPRAISAL-V1";

export const ROLES = ["release", "pressing", "cover"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  release: "초판 여부·발매 정보",
  pressing: "프레싱 정보·음반 상태",
  cover: "커버·구성품 상태",
};

export const GRADES = ["M", "NM", "VG+", "VG", "G", "P"] as const;
export type Grade = (typeof GRADES)[number];

export interface ReleaseResult {
  firstPress: boolean;
  releaseYear: number;
  label: string;
  catalogNumber: string;
  opinion: string;
}
export interface PressingResult {
  matrix: string;
  pressingPlant: string;
  vinylGrade: Grade;
  opinion: string;
}
export interface CoverResult {
  coverGrade: Grade;
  inserts: string;
  opinion: string;
}
export type ResultByRole = { release: ReleaseResult; pressing: PressingResult; cover: CoverResult };
export type AppraisalResult = ResultByRole[Role];

export const MAX_TEXT_LENGTH = 500;

type FieldKind = "text" | "boolean" | "year" | "grade";
const RESULT_FIELDS: Record<Role, Record<string, FieldKind>> = {
  release: { firstPress: "boolean", releaseYear: "year", label: "text", catalogNumber: "text", opinion: "text" },
  pressing: { matrix: "text", pressingPlant: "text", vinylGrade: "grade", opinion: "text" },
  cover: { coverGrade: "grade", inserts: "text", opinion: "text" },
};

export type Check = { ok: true } | { ok: false; reason: string };

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/** 결과 스키마 검사: 필드가 정확히 일치(누락·추가 금지)하고 각 값의 형식이 맞아야 한다. */
export function checkResult(role: Role, result: unknown): Check {
  if (typeof result !== "object" || result === null || Array.isArray(result)) {
    return { ok: false, reason: "감정 결과는 객체여야 합니다" };
  }
  const fields = RESULT_FIELDS[role];
  const record = result as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!(key in fields)) return { ok: false, reason: `알 수 없는 결과 항목입니다: ${key}` };
  }
  for (const [key, kind] of Object.entries(fields)) {
    if (!(key in record)) return { ok: false, reason: `결과 항목이 빠졌습니다: ${key}` };
    const v = record[key];
    switch (kind) {
      case "boolean":
        if (typeof v !== "boolean") return { ok: false, reason: `${key}는 참/거짓이어야 합니다` };
        break;
      case "year":
        if (!Number.isInteger(v) || (v as number) < 1900 || (v as number) > 2100) {
          return { ok: false, reason: `${key}는 1900~2100 사이 정수여야 합니다` };
        }
        break;
      case "grade":
        if (!(GRADES as readonly unknown[]).includes(v)) {
          return { ok: false, reason: `${key}는 ${GRADES.join("/")} 중 하나여야 합니다` };
        }
        break;
      case "text": {
        if (typeof v !== "string" || v.trim() === "") return { ok: false, reason: `${key}를 입력해야 합니다` };
        if ([...v.normalize("NFC")].length > MAX_TEXT_LENGTH) {
          return { ok: false, reason: `${key}는 ${MAX_TEXT_LENGTH}자 이하여야 합니다` };
        }
        break;
      }
    }
  }
  return { ok: true };
}

export interface MessageInput {
  chainId: number;
  nftContract: string;
  tokenId: number;
  requestId: string;
  role: Role;
  appraiserId: string;
  publicKey: string;
  signedAt: string;
  result: unknown;
}

const ADDRESS_RE = /^0x[0-9a-f]{40}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SIGNED_AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/** ISO 8601 UTC 초 단위 (예 2026-12-12T03:04:05Z) */
export function isSignedAt(value: unknown): value is string {
  return (
    typeof value === "string" &&
    SIGNED_AT_RE.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().replace(".000Z", "Z") === value
  );
}

export function toSignedAt(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/**
 * 서명할 메시지 문장을 만든다. 입력이 규약에 어긋나면 예외(한국어 문구)를 던진다.
 * 메시지에 publicKey가 들어가므로 감정사마다 메시지가 반드시 달라진다.
 */
export function buildAppraisalMessage(input: MessageInput): string {
  const fail = (reason: string): never => {
    throw new Error(reason);
  };
  if (!Number.isSafeInteger(input.chainId) || input.chainId <= 0) fail("chainId가 올바르지 않습니다");
  if (!ADDRESS_RE.test(input.nftContract)) fail("nftContract는 소문자 0x 주소여야 합니다");
  if (!Number.isSafeInteger(input.tokenId) || input.tokenId < 0) fail("tokenId가 올바르지 않습니다");
  if (!UUID_RE.test(input.requestId)) fail("requestId는 소문자 UUID여야 합니다");
  if (!isRole(input.role)) fail("감정 항목(role)이 올바르지 않습니다");
  if (typeof input.appraiserId !== "string" || input.appraiserId === "" || /[\r\n]/.test(input.appraiserId)) {
    fail("appraiserId가 올바르지 않습니다");
  }
  if (!isLowerHex(input.publicKey, PUBLIC_KEY_HEX_LENGTH)) fail("publicKey는 소문자 hex 96자여야 합니다");
  if (!isSignedAt(input.signedAt)) fail("signedAt은 ISO 8601 UTC 초 단위여야 합니다");
  const check = checkResult(input.role, input.result);
  if (!check.ok) fail(check.reason);

  return [
    PROTOCOL_VERSION,
    `chainId:${input.chainId}`,
    `nftContract:${input.nftContract}`,
    `tokenId:${input.tokenId}`,
    `requestId:${input.requestId}`,
    `role:${input.role}`,
    `appraiserId:${input.appraiserId}`,
    `publicKey:${input.publicKey}`,
    `signedAt:${input.signedAt}`,
    `result:${canonicalJson(input.result)}`,
  ].join("\n");
}
