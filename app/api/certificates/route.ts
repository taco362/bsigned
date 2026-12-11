import { NextResponse, type NextRequest } from "next/server";
import { listCertificates } from "@/lib/server/certificates";
import { getDb } from "@/lib/server/db";
import { ApiError } from "@/lib/server/errors";
import { handleApi } from "@/lib/server/http";

function intParam(value: string | null, name: string): number | undefined {
  if (value === null) return undefined;
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) throw new ApiError(400, `${name}는 0 이상의 정수여야 합니다.`);
  return Number(value);
}

/** 공개 인증서 조회: ?chainId=&nftContract=&tokenId= → { certificates: [Certificate…] } (최신순) */
export async function GET(request: NextRequest) {
  return handleApi(async () => {
    const params = request.nextUrl.searchParams;
    const nftContract = params.get("nftContract");
    if (nftContract !== null && !/^0x[0-9a-fA-F]{40}$/.test(nftContract)) throw new ApiError(400, "nftContract는 0x 주소여야 합니다.");
    const certificates = listCertificates(getDb(), {
      chainId: intParam(params.get("chainId"), "chainId"),
      nftContract: nftContract ?? undefined,
      tokenId: intParam(params.get("tokenId"), "tokenId"),
    });
    return NextResponse.json({ certificates });
  });
}
