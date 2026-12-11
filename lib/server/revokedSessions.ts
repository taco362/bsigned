import "server-only";

// back-channel logout으로 종료된 Keycloak 세션(sid). DB에 두므로 서버를 재시작해도 유지된다.
import { getDb } from "./db";

export function revokeSid(sid: string): void {
  getDb()
    .prepare("INSERT OR IGNORE INTO revoked_sessions (sid, revoked_at) VALUES (?, ?)")
    .run(sid, new Date().toISOString());
}

export function isSidRevoked(sid: string): boolean {
  return getDb().prepare("SELECT 1 FROM revoked_sessions WHERE sid = ?").get(sid) !== undefined;
}
