// BLS12-381 서명 (min-pk: 공개키 G1 48바이트, 서명 G2 96바이트).
// 암호 연산은 전부 @noble/curves에 맡기고, 여기서는 인코딩·DST·입력 검사만 한다.
import { bls12_381 } from "@noble/curves/bls12-381.js";
import { fromHex, isLowerHex, toHex, utf8 } from "./hex";

const bls = bls12_381.longSignatures;
const G1 = bls12_381.G1.Point;

/** 감정 메시지 서명용 DST */
export const SIG_DST = "BSIDE_APPRAISAL_V1_BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_NUL_";
/** 소유 증명(PoP)용 DST. 서명 DST와 달라야 PoP 값을 일반 서명으로 재사용할 수 없다. */
export const POP_DST = "BSIDE_APPRAISAL_V1_BLS_POP_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_";

export const SECRET_KEY_BYTES = 32;
export const PUBLIC_KEY_HEX_LENGTH = 96; // 48바이트 압축 G1
export const SIGNATURE_HEX_LENGTH = 192; // 96바이트 압축 G2

type Message = string | Uint8Array;
const toBytes = (m: Message) => (typeof m === "string" ? utf8(m) : m);

export type KeyCheck = { ok: true } | { ok: false; reason: string };

/**
 * 공개키 유효성 검사: 길이(48바이트 압축), 곡선 위의 점, 소수 위수 부분군, 항등원 아님.
 * noble의 fromBytes가 곡선·부분군을 검사하지만 항등원(무한원점)은 허용하므로 따로 거부한다.
 */
export function checkPublicKey(publicKeyHex: unknown): KeyCheck {
  if (!isLowerHex(publicKeyHex, PUBLIC_KEY_HEX_LENGTH)) {
    return { ok: false, reason: "공개키는 소문자 hex 96자(48바이트 압축 G1)여야 합니다" };
  }
  let point;
  try {
    point = G1.fromHex(publicKeyHex);
  } catch {
    return { ok: false, reason: "공개키가 BLS12-381 G1 부분군의 점이 아닙니다" };
  }
  if (point.is0()) return { ok: false, reason: "항등원(무한원점) 공개키는 허용하지 않습니다" };
  return { ok: true };
}

export function isValidPublicKey(publicKeyHex: unknown): publicKeyHex is string {
  return checkPublicKey(publicKeyHex).ok;
}

/** 안전한 난수로 개인키(32바이트)를 만든다. */
export function generateSecretKey(): Uint8Array<ArrayBuffer> {
  return bls.keygen().secretKey;
}

export function getPublicKey(secretKey: Uint8Array): string {
  return toHex(bls.getPublicKey(secretKey).toBytes(true));
}

function signWithDst(message: Uint8Array, secretKey: Uint8Array, dst: string): string {
  const sig = bls.sign(bls.hash(message, dst), secretKey);
  return toHex(bls.Signature.toBytes(sig));
}

function verifyWithDst(signatureHex: string, message: Uint8Array, publicKeyHex: string, dst: string): boolean {
  if (!isValidPublicKey(publicKeyHex)) return false;
  if (!isLowerHex(signatureHex, SIGNATURE_HEX_LENGTH)) return false;
  try {
    return bls.verify(fromHex(signatureHex), bls.hash(message, dst), fromHex(publicKeyHex));
  } catch {
    return false;
  }
}

export function sign(message: Message, secretKey: Uint8Array): string {
  return signWithDst(toBytes(message), secretKey, SIG_DST);
}

export function verify(signatureHex: string, message: Message, publicKeyHex: string): boolean {
  return verifyWithDst(signatureHex, toBytes(message), publicKeyHex, SIG_DST);
}

/** 개별 서명을 더해 집계 서명 하나로 만든다. 형식이 틀린 서명이 있으면 예외. */
export function aggregateSignatures(signatureHexes: string[]): string {
  if (signatureHexes.length === 0) throw new Error("집계할 서명이 없습니다");
  const points = signatureHexes.map((s) => bls.Signature.fromBytes(fromHex(s, SIGNATURE_HEX_LENGTH)));
  return toHex(bls.Signature.toBytes(bls.aggregateSignatures(points)));
}

/**
 * 서로 다른 메시지들에 대한 집계 서명 검증:
 *   e(G1, σ_agg) == Π e(pk_i, H(m_i))
 * 메시지가 하나라도 겹치면 거부한다. 같은 메시지 묶음은 공개키 합으로 검증되어
 * rogue key 공격 대상이 되기 때문이다(tests/protocol/rogue-key.test.ts 참고).
 */
export function aggregateVerify(
  aggregateSignatureHex: string,
  items: { message: Message; publicKey: string }[],
): boolean {
  if (items.length === 0) return false;
  if (!isLowerHex(aggregateSignatureHex, SIGNATURE_HEX_LENGTH)) return false;
  if (!items.every((i) => isValidPublicKey(i.publicKey))) return false;
  const encoded = items.map((i) => toBytes(i.message));
  if (new Set(encoded.map(toHex)).size !== encoded.length) return false;
  try {
    return bls.verifyBatch(
      fromHex(aggregateSignatureHex),
      items.map((item, idx) => ({ message: bls.hash(encoded[idx], SIG_DST), publicKey: fromHex(item.publicKey) })),
    );
  } catch {
    return false;
  }
}

/** 소유 증명: 자기 공개키 바이트를 PoP DST로 서명한다. */
export function popProve(secretKey: Uint8Array): string {
  const publicKey = bls.getPublicKey(secretKey).toBytes(true);
  return signWithDst(publicKey, secretKey, POP_DST);
}

export function popVerify(publicKeyHex: string, popHex: string): boolean {
  if (!isValidPublicKey(publicKeyHex)) return false;
  return verifyWithDst(popHex, fromHex(publicKeyHex), publicKeyHex, POP_DST);
}
