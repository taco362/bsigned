// 감정사 개인키를 비밀번호로 암호화·복호화한다 (지시문 7장).
// WebCrypto(globalThis.crypto.subtle)만 쓰므로 Node와 브라우저에서 같이 동작한다.
import { getPublicKey, isValidPublicKey } from "./bls";
import { fromHex, isLowerHex, toHex, utf8 } from "./hex";

export const KEYSTORE_VERSION = 1;
export const PBKDF2_ITERATIONS = 600_000;
export const MIN_PASSWORD_LENGTH = 12;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const AAD_PREFIX = "B-SIDE-APPRAISAL-KEYSTORE-V1|";

export interface Keystore {
  version: 1;
  sub: string;
  publicKey: string;
  kdf: { name: "PBKDF2"; hash: "SHA-256"; iterations: number; salt: string };
  cipher: { name: "AES-GCM"; iv: string };
  ciphertext: string;
}

const subtle = () => globalThis.crypto.subtle;
const aad = (sub: string, publicKey: string) => utf8(AAD_PREFIX + sub + "|" + publicKey);

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const base = await subtle().importKey("raw", utf8(password.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptKeystore(params: {
  secretKey: Uint8Array;
  sub: string;
  password: string;
}): Promise<Keystore> {
  const { secretKey, sub, password } = params;
  if ([...password].length < MIN_PASSWORD_LENGTH) {
    throw new Error(`비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다`);
  }
  if (!sub) throw new Error("사용자 ID(sub)가 필요합니다");
  const publicKey = getPublicKey(secretKey);
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(password, salt, PBKDF2_ITERATIONS);
  const plain = new Uint8Array(secretKey); // WebCrypto에 넘길 복사본, 끝나면 지운다
  try {
    const ct = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: aad(sub, publicKey) }, key, plain);
    return {
      version: KEYSTORE_VERSION,
      sub,
      publicKey,
      kdf: { name: "PBKDF2", hash: "SHA-256", iterations: PBKDF2_ITERATIONS, salt: toHex(salt) },
      cipher: { name: "AES-GCM", iv: toHex(iv) },
      ciphertext: toHex(new Uint8Array(ct)),
    };
  } finally {
    plain.fill(0);
  }
}

/** 파일·IndexedDB에서 읽은 값이 keystore 형식인지 검사한다. */
export function parseKeystore(value: unknown): Keystore {
  const ks = value as Keystore;
  const bad = () => new Error("keystore 형식이 올바르지 않습니다");
  if (typeof ks !== "object" || ks === null || ks.version !== KEYSTORE_VERSION) throw bad();
  if (typeof ks.sub !== "string" || ks.sub === "" || !isValidPublicKey(ks.publicKey)) throw bad();
  if (ks.kdf?.name !== "PBKDF2" || ks.kdf.hash !== "SHA-256") throw bad();
  if (!Number.isInteger(ks.kdf.iterations) || ks.kdf.iterations < PBKDF2_ITERATIONS) throw bad();
  if (!isLowerHex(ks.kdf.salt, SALT_BYTES * 2)) throw bad();
  if (ks.cipher?.name !== "AES-GCM" || !isLowerHex(ks.cipher.iv, IV_BYTES * 2)) throw bad();
  if (!isLowerHex(ks.ciphertext) || ks.ciphertext.length === 0) throw bad();
  return ks;
}

/**
 * 비밀번호로 개인키를 복호화한다. 복호화한 키로 만든 공개키가 keystore의 publicKey와 같은지도 확인한다.
 * 반환된 배열은 서명 직후 호출자가 .fill(0)으로 지워야 한다.
 */
export async function decryptKeystore(value: unknown, password: string): Promise<Uint8Array<ArrayBuffer>> {
  const ks = parseKeystore(value);
  const key = await deriveKey(password, fromHex(ks.kdf.salt), ks.kdf.iterations);
  let plain: ArrayBuffer;
  try {
    plain = await subtle().decrypt(
      { name: "AES-GCM", iv: fromHex(ks.cipher.iv), additionalData: aad(ks.sub, ks.publicKey) },
      key,
      fromHex(ks.ciphertext),
    );
  } catch {
    throw new Error("비밀번호가 틀렸거나 keystore가 변조되었습니다");
  }
  const secretKey = new Uint8Array(plain);
  let derived: string;
  try {
    derived = getPublicKey(secretKey);
  } catch {
    secretKey.fill(0);
    throw new Error("복호화한 개인키가 올바르지 않습니다");
  }
  if (derived !== ks.publicKey) {
    secretKey.fill(0);
    throw new Error("복호화한 개인키의 공개키가 keystore의 공개키와 다릅니다");
  }
  return secretKey;
}
