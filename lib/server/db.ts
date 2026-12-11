import "server-only";

// SQLite(node:sqlite) 연결. 파일은 data/appraisal.db(gitignore). 처음 열 때 테이블을 만든다.
// 개발 서버가 모듈을 다시 불러와도 연결이 하나만 유지되도록 globalThis에 둔다.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { SCHEMA } from "./schema";

export const DB_PATH = path.join(process.cwd(), "data", "appraisal.db");

const holder = globalThis as typeof globalThis & { __bsignedDb?: DatabaseSync; __bsignedSchema?: string };

/** 테이블까지 만든 DB를 연다. 테스트는 ":memory:"를 쓴다 */
export function openDb(file: string): DatabaseSync {
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;");
  db.exec(SCHEMA);
  return db;
}

export function getDb(): DatabaseSync {
  holder.__bsignedDb ??= openDb(DB_PATH);
  // 개발 서버는 연결을 유지한 채 모듈만 다시 불러온다. 스키마 코드가 바뀌었으면 새 테이블을 만든다
  if (holder.__bsignedSchema !== SCHEMA) {
    holder.__bsignedDb.exec(SCHEMA);
    holder.__bsignedSchema = SCHEMA;
  }
  return holder.__bsignedDb;
}

/** fn 안의 쓰기를 한 트랜잭션으로 묶는다. 예외가 나면 모두 되돌린다 */
export function transaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
