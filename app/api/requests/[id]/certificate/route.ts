import { NextResponse } from "next/server";
import { requireRole } from "@/lib/server/auth";
import { issueCertificate } from "@/lib/server/certificates";
import { getDb } from "@/lib/server/db";
import { handleApi } from "@/lib/server/http";

/** 인증서 발급 (appraisal-admin). 발급 조건 6가지 중 하나라도 어기면 409와 이유를 돌려준다 */
export async function POST(_request: Request, ctx: RouteContext<"/api/requests/[id]/certificate">) {
  return handleApi(async () => {
    await requireRole("appraisal-admin");
    const { id } = await ctx.params;
    const certificate = issueCertificate(getDb(), id, new Date());
    return NextResponse.json({ certificate }, { status: 201 });
  });
}
