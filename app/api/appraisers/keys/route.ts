import { NextResponse } from "next/server";
import { registerKey } from "@/lib/server/appraisers";
import { requireRole } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { handleApi, readJsonBody } from "@/lib/server/http";

/** 공개키 등록 (appraiser): { publicKey, pop } → 서버가 공개키 검사와 popVerify 후 pending으로 저장 */
export async function POST(request: Request) {
  return handleApi(async () => {
    const session = await requireRole("appraiser");
    const body = await readJsonBody(request);
    const key = registerKey(getDb(), { sub: session.sub, name: session.name, publicKey: body.publicKey, pop: body.pop }, new Date());
    return NextResponse.json({ appraiser: key }, { status: 201 });
  });
}
