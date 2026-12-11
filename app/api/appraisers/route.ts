import { connection, NextResponse } from "next/server";
import { listAppraiserKeys } from "@/lib/server/appraisers";
import { getDb } from "@/lib/server/db";
import { handleApi } from "@/lib/server/http";

/**
 * 공개 감정사 키 목록. A가 신뢰 목록(trustedAppraisers.json)을 만들 때 쓴다.
 * 폐기된 키도 빼지 않는다(revokedAt으로 과거 인증서를 계속 검증할 수 있게).
 */
export async function GET() {
  // 요청마다 DB를 읽는다(cacheComponents에서 빌드 시점 값으로 고정되지 않게)
  await connection();
  return handleApi(async () => {
    const appraisers = listAppraiserKeys(getDb()).map((k) => ({
      appraiserId: k.appraiserId,
      name: k.name,
      publicKey: k.publicKey,
      pop: k.pop,
      status: k.status,
      approvedAt: k.approvedAt,
      revokedAt: k.revokedAt,
    }));
    return NextResponse.json({ appraisers });
  });
}
