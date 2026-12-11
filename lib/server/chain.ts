import "server-only";

// Sepolia RPC로 ERC-721 ownerOf(tokenId)를 직접 조회한다. A가 보낸 소유 정보를 믿지 않기 위해서다.
// 라이브러리 없이 JSON-RPC eth_call 하나만 쓴다.
import { NFT_CONTRACT } from "@/lib/appraisal-protocol";
import { ApiError } from "./errors";

const OWNER_OF_SELECTOR = "6352211e"; // keccak256("ownerOf(uint256)")의 앞 4바이트

export type OwnerOf = (tokenId: number) => Promise<string>;

/** 토큰 소유자 주소(소문자). 없는 토큰이면 400, RPC에 닿지 못하면 502 */
export const ownerOf: OwnerOf = async (tokenId) => {
  const rpcUrl = process.env.RPC_URL;
  if (!rpcUrl) throw new ApiError(502, "블록체인 조회 설정(RPC_URL)이 없습니다.");
  const data = "0x" + OWNER_OF_SELECTOR + BigInt(tokenId).toString(16).padStart(64, "0");

  let body: { result?: string; error?: { message?: string } };
  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: NFT_CONTRACT, data }, "latest"] }),
      signal: AbortSignal.timeout(10_000),
    });
    body = await res.json();
  } catch (error) {
    console.error("[chain] ownerOf 조회 실패", error);
    throw new ApiError(502, "블록체인에서 토큰 소유자를 조회하지 못했습니다. 잠시 후 다시 시도하세요.");
  }
  if (body.error) {
    // 없는 토큰이면 ERC-721이 revert한다
    throw new ApiError(400, "존재하지 않는 토큰입니다.");
  }
  if (typeof body.result !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(body.result)) {
    throw new ApiError(502, "블록체인 응답 형식이 올바르지 않습니다.");
  }
  return "0x" + body.result.slice(-40).toLowerCase();
};
