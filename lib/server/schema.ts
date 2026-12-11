// DB 테이블 정의 (지시문 B3). 시작할 때 CREATE TABLE IF NOT EXISTS로 만든다.
//
// appraisers: 지시문은 sub를 PK로 두지만, 키 교체 때 기존 키를 지우지 않고 revoked로 남겨야 하므로(7장)
// public_key를 PK로 두고 sub당 사용 중(pending/approved) 키는 하나만 허용한다(부분 UNIQUE 인덱스).
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS revoked_sessions (
  sid TEXT PRIMARY KEY,
  revoked_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS appraisers (
  public_key TEXT PRIMARY KEY,
  sub TEXT NOT NULL,
  name TEXT NOT NULL,
  pop TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'revoked')),
  created_at TEXT NOT NULL,
  approved_at TEXT,
  approved_by TEXT,
  revoked_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS appraisers_one_active_key
  ON appraisers (sub) WHERE status IN ('pending', 'approved');

CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY,
  chain_id INTEGER NOT NULL,
  nft_contract TEXT NOT NULL,
  token_id INTEGER NOT NULL,
  requester_sub TEXT NOT NULL,
  requester_wallet TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open', 'issued', 'cancelled')),
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS requests_one_open_per_token
  ON requests (chain_id, nft_contract, token_id) WHERE status = 'open';

CREATE TABLE IF NOT EXISTS appraisals (
  request_id TEXT NOT NULL REFERENCES requests (id),
  role TEXT NOT NULL CHECK (role IN ('release', 'pressing', 'cover')),
  appraiser_sub TEXT NOT NULL,
  public_key TEXT NOT NULL REFERENCES appraisers (public_key),
  result_json TEXT NOT NULL,
  signed_at TEXT NOT NULL,
  signature TEXT NOT NULL,
  UNIQUE (request_id, role),
  UNIQUE (request_id, appraiser_sub)
);

CREATE TABLE IF NOT EXISTS certificates (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE REFERENCES requests (id),
  body_json TEXT NOT NULL,
  aggregate_signature TEXT NOT NULL,
  issued_at TEXT NOT NULL
);
`;
