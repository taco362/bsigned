// 브라우저 IndexedDB에 keystore(암호화된 개인키 JSON)를 보관한다 (지시문 7장).
// DB `bside-appraisal`, store `keystores`, key = sub. 평문 개인키는 여기에 들어오지 않는다.
import { parseKeystore, type Keystore } from "@/lib/appraisal-protocol";

const DB_NAME = "bside-appraisal";
const STORE = "keystores";

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openStore();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

/** 저장된 keystore. 없거나 형식이 깨졌으면 null */
export async function loadKeystore(sub: string): Promise<Keystore | null> {
  const value = await run("readonly", (s) => s.get(sub));
  if (value === undefined) return null;
  try {
    return parseKeystore(value);
  } catch {
    return null;
  }
}

export async function saveKeystore(keystore: Keystore): Promise<void> {
  await run("readwrite", (s) => s.put(keystore, keystore.sub));
}
