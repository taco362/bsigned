import { NextResponse } from "next/server";
import { approveKey } from "@/lib/server/appraisers";
import { requireRole } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { handleApi } from "@/lib/server/http";

/** 감정사 키 승인 (appraisal-admin) */
export async function POST(_request: Request, ctx: RouteContext<"/api/admin/appraisers/[sub]/approve">) {
  return handleApi(async () => {
    const admin = await requireRole("appraisal-admin");
    const { sub } = await ctx.params;
    return NextResponse.json({ appraiser: approveKey(getDb(), sub, admin.sub, new Date()) });
  });
}
