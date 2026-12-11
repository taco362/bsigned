// DB 테이블 정의. B2에서는 revoked_sessions만 쓰고, 나머지 테이블은 B3에서 추가한다.
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS revoked_sessions (
  sid TEXT PRIMARY KEY,
  revoked_at TEXT NOT NULL
);
`;
