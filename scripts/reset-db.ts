// DB를 지우고 빈 테이블로 다시 만든다: npm run reset-db
// 개발 서버를 끈 뒤 실행한다(열린 연결이 있으면 파일을 지울 수 없다).
import { rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { SCHEMA } from "../lib/server/schema";

const file = path.join(process.cwd(), "data", "appraisal.db");
for (const suffix of ["", "-wal", "-shm"]) rmSync(file + suffix, { force: true });
const db = new DatabaseSync(file);
db.exec(SCHEMA);
db.close();
console.log(`DB를 초기화했습니다: ${file}`);
