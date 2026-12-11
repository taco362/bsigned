import { NextResponse } from "next/server";
import { requireRole } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { handleApi } from "@/lib/server/http";
import { listRequestsBy } from "@/lib/server/requests";

/** 내 감정 신청 목록 (member) */
export async function GET() {
  return handleApi(async () => {
    const session = await requireRole("member");
    return NextResponse.json({ requests: listRequestsBy(getDb(), session.sub) });
  });
}
