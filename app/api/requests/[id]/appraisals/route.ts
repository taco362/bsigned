import { NextResponse } from "next/server";
import { submitAppraisal } from "@/lib/server/appraisals";
import { requireRole } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { handleApi, readJsonBody } from "@/lib/server/http";

/** 감정 결과 제출 (appraiser): { role, result, signedAt, signature }. 서버가 메시지를 다시 만들어 서명을 검증한 뒤 저장한다 */
export async function POST(request: Request, ctx: RouteContext<"/api/requests/[id]/appraisals">) {
  return handleApi(async () => {
    const session = await requireRole("appraiser");
    const { id } = await ctx.params;
    const body = await readJsonBody(request);
    const saved = submitAppraisal(
      getDb(),
      { requestId: id, appraiserSub: session.sub, role: body.role, result: body.result, signedAt: body.signedAt, signature: body.signature },
      new Date(),
    );
    return NextResponse.json({ appraisal: saved }, { status: 201 });
  });
}
