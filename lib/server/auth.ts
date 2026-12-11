import "server-only";

// 서버 권한 확인. 모든 Route Handler와 보호 화면은 첫 단계에서 이 함수로 로그인·역할을 확인한다.
// 메뉴를 숨기는 것은 편의 기능이며, 권한 판단은 항상 여기서 한다.
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { ROLE_LABELS, hasRole, type AccountRole, type AccountSession } from "@/lib/domain/auth";
import { readStoredSession, toAccountSession } from "./session";

export class AuthError extends Error {
  constructor(
    readonly status: 401 | 403,
    message: string,
  ) {
    super(message);
  }
}

export async function getSession(): Promise<AccountSession | null> {
  const stored = await readStoredSession();
  return stored ? toAccountSession(stored) : null;
}

/** Route Handler용: 로그인하지 않았으면 AuthError(401) */
export async function requireSession(): Promise<AccountSession> {
  const session = await getSession();
  if (!session) throw new AuthError(401, "로그인이 필요합니다. 다시 로그인하세요.");
  return session;
}

/** Route Handler용: 역할이 없으면 AuthError(403) */
export async function requireRole(role: AccountRole): Promise<AccountSession> {
  const session = await requireSession();
  if (!hasRole(session, role)) throw new AuthError(403, `${ROLE_LABELS[role]} 권한이 필요합니다.`);
  return session;
}

/** Route Handler의 catch에서: AuthError면 JSON 응답, 아니면 null */
export function authErrorResponse(error: unknown): NextResponse | null {
  if (!(error instanceof AuthError)) return null;
  return NextResponse.json({ error: error.message }, { status: error.status });
}

/**
 * 보호 화면용: 로그인하지 않았거나 세션이 폐기됐으면 로그인으로 보낸다.
 * 로그인 경로가 남은 쿠키를 지우고, Keycloak SSO 세션이 있으면 입력 없이 돌아온다.
 */
export async function requirePageSession(returnTo: string): Promise<AccountSession> {
  const session = await getSession();
  if (!session) redirect(`/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`);
  return session;
}

/** 보호 화면용: 역할이 없으면 403 화면(forbidden) 대신 안내 문구를 보여줄 수 있도록 null */
export async function requirePageRole(role: AccountRole, returnTo: string): Promise<AccountSession | null> {
  const session = await requirePageSession(returnTo);
  return hasRole(session, role) ? session : null;
}
