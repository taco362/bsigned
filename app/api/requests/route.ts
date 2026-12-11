import { NextResponse, type NextRequest } from "next/server";
import { hasRole } from "@/lib/domain/auth";
import { AuthError, requireSession } from "@/lib/server/auth";
import { ownerOf } from "@/lib/server/chain";
import { getDb } from "@/lib/server/db";
import { getAuthEnv } from "@/lib/server/env";
import { ApiError } from "@/lib/server/errors";
import { handleApi, readJsonBody } from "@/lib/server/http";
import { requireMarketUser } from "@/lib/server/marketAuth";
import { createRequest, isRequestStatus, listRequests } from "@/lib/server/requests";

/**
 * 감정 신청 생성. A 서버가 사용자 Access 토큰(Bearer)으로 호출한다.
 * 토큰 검증(서명·iss·exp·aud·azp·member·wallet) → 고정 체인·컨트랙트 → B가 직접 ownerOf 조회 → 열린 신청 중복 409
 */
export async function POST(request: NextRequest) {
  return handleApi(async () => {
    const user = await requireMarketUser(request);
    const body = await readJsonBody(request);
    const created = await createRequest(
      getDb(),
      { chainId: body.chainId, nftContract: body.nftContract, tokenId: body.tokenId, requesterSub: user.sub, requesterWallet: user.wallet },
      { ownerOf, now: new Date() },
    );
    return NextResponse.json(
      {
        requestId: created.requestId,
        status: created.status,
        url: `${getAuthEnv().appOrigin}/requests/${created.requestId}`,
      },
      { status: 201 },
    );
  });
}

/** 신청 목록 (감정사: 감정 대기열, 관리자: 발급 관리). 예: ?status=open */
export async function GET(request: NextRequest) {
  return handleApi(async () => {
    const session = await requireSession();
    if (!hasRole(session, "appraiser") && !hasRole(session, "appraisal-admin")) {
      throw new AuthError(403, "감정사 또는 감정 관리자 권한이 필요합니다.");
    }
    const status = request.nextUrl.searchParams.get("status");
    if (status !== null && !isRequestStatus(status)) throw new ApiError(400, "status는 open, issued, cancelled 중 하나여야 합니다.");
    return NextResponse.json({ requests: listRequests(getDb(), status ?? undefined) });
  });
}
