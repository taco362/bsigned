// API 오류. 서비스 함수가 던지고 Route Handler가 { error } JSON으로 바꾼다. 문구는 사용자에게 그대로 보인다.
export class ApiError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 502,
    message: string,
  ) {
    super(message);
  }
}

/** SQLite UNIQUE 제약 위반인지 (동시 요청이 앞선 확인을 지나쳐도 DB가 막는다) */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /UNIQUE constraint failed/.test(error.message);
}
