import "server-only";

// SQLite(node:sqlite) 연결. 파일은 data/appraisal.db(gitignore). 처음 열 때 테이블을 만든다.
// 개발 서버가 모듈을 다시 불러와도 연결이 하나만 유지되도록 globalThis에 둔다.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { SCHEMA } from "./schema";

export const DB_PATH = path.join(process.cwd(), "data", "appraisal.db");

const holder = globalThis as typeof globalThis & { __bsignedDb?: DatabaseSync };

export function getDb(): DatabaseSync {
  if (!holder.__bsignedDb) {
    mkdirSync(path.dirname(DB_PATH), { recursive: true });
    const db = new DatabaseSync(DB_PATH);
    db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    db.exec(SCHEMA);
    holder.__bsignedDb = db;
  }
  return holder.__bsignedDb;
}
