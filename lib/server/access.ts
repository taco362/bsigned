import "server-only";

// 화면별 열람 권한 (서버 판단)
import { hasRole, type AccountSession } from "@/lib/domain/auth";
import type { AppraisalRequest } from "./requests";

/** 신청 상세: 신청자 본인, 감정사, 감정 관리자만 본다 */
export function canViewRequest(session: AccountSession, request: AppraisalRequest): boolean {
  return request.requesterSub === session.sub || hasRole(session, "appraiser") || hasRole(session, "appraisal-admin");
}
