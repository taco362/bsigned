// 소문자 hex(0x 없음) 인코딩 규칙을 한곳에서 검사한다.
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";

/** 길이(hex 글자 수)를 지정하면 정확히 그 길이인지도 확인한다. */
export function isLowerHex(value: unknown, hexLength?: number): value is string {
  if (typeof value !== "string") return false;
  if (hexLength !== undefined && value.length !== hexLength) return false;
  return value.length % 2 === 0 && /^[0-9a-f]*$/.test(value);
}

export function toHex(bytes: Uint8Array): string {
  return bytesToHex(bytes);
}

/** 소문자 hex만 받는다. 형식이 틀리면 예외. */
export function fromHex(hex: string, hexLength?: number): Uint8Array<ArrayBuffer> {
  if (!isLowerHex(hex, hexLength)) {
    throw new Error(
      hexLength === undefined
        ? "소문자 hex 형식이 아닙니다"
        : `소문자 hex ${hexLength}자 형식이 아닙니다`,
    );
  }
  return hexToBytes(hex);
}

export function utf8(text: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>;
}
