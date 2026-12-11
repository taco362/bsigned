import { NextResponse } from "next/server";
import { revokeKey } from "@/lib/server/appraisers";
import { requireRole } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { handleApi } from "@/lib/server/http";

/** 감정사 키 폐기 (appraisal-admin). 행은 지우지 않고 revoked로 바꾼다 */
export async function POST(_request: Request, ctx: RouteContext<"/api/admin/appraisers/[sub]/revoke">) {
  return handleApi(async () => {
    await requireRole("appraisal-admin");
    const { sub } = await ctx.params;
    return NextResponse.json({ appraiser: revokeKey(getDb(), sub, new Date()) });
  });
}
