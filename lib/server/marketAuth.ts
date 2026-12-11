import "server-only";

// A 서버가 보낸 Authorization: Bearer <사용자 Access 토큰> 확인 (Keycloak JWKS 사용)
import { MarketTokenError, readBearer, verifyMarketToken, type MarketTokenUser } from "@/lib/domain/marketToken";
import { getAuthEnv } from "./env";
import { getJwks } from "./oidc";
import { ApiError } from "./errors";

export async function requireMarketUser(request: Request): Promise<MarketTokenUser> {
  const token = readBearer(request.headers.get("authorization"));
  if (!token) throw new ApiError(401, "Authorization: Bearer 토큰이 필요합니다.");
  const env = getAuthEnv();
  try {
    return await verifyMarketToken(token, await getJwks(), { issuer: env.issuer, audience: env.clientId });
  } catch (error) {
    if (error instanceof MarketTokenError) throw new ApiError(error.status, error.message);
    throw error;
  }
}
