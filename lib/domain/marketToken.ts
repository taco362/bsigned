// A 서버가 POST /api/requests에 실어 보내는 사용자 Access 토큰 검증.
// 키 조회 함수를 받으므로 실제 Keycloak JWKS와 테스트용 키 모두로 쓸 수 있다.
import { jwtVerify, type JWTVerifyGetKey } from "jose";
import { hasRole, readRealmRoles, readWalletClaim } from "./auth";

export const MARKET_CLIENT_ID = "bside-market";

export interface MarketTokenOptions {
  issuer: string;
  /** b-signed의 client_id. aud가 문자열이든 배열이든 이 값이 있어야 한다 */
  audience: string;
}

export interface MarketTokenUser {
  sub: string;
  wallet: string;
}

export class MarketTokenError extends Error {
  constructor(
    readonly status: 401 | 403,
    message: string,
  ) {
    super(message);
  }
}

/** 서명(JWKS)·iss·exp·aud·azp를 확인하고, member 역할과 연동 지갑이 있는지 본다 */
export async function verifyMarketToken(
  token: string,
  getKey: JWTVerifyGetKey,
  options: MarketTokenOptions,
): Promise<MarketTokenUser> {
  let payload;
  try {
    ({ payload } = await jwtVerify(token, getKey, {
      issuer: options.issuer,
      audience: options.audience, // jose는 aud가 문자열·배열 모두 처리한다
      requiredClaims: ["exp", "sub"],
    }));
  } catch {
    throw new MarketTokenError(401, "토큰을 확인할 수 없습니다. 다시 로그인한 뒤 신청하세요.");
  }
  if (payload.azp !== MARKET_CLIENT_ID) throw new MarketTokenError(401, "B-SIDE 마켓에서 발급된 토큰이 아닙니다.");
  if (!hasRole({ roles: readRealmRoles(payload) }, "member")) throw new MarketTokenError(403, "회원 권한이 필요합니다.");
  const wallet = readWalletClaim(payload.wallet_address);
  if (!wallet) throw new MarketTokenError(403, "연동된 지갑이 없습니다. B-SIDE 마켓에서 지갑을 연동한 뒤 다시 로그인하세요.");
  return { sub: payload.sub as string, wallet };
}

/** Authorization 헤더에서 Bearer 토큰을 꺼낸다 */
export function readBearer(header: string | null): string | null {
  const match = header?.match(/^Bearer ([A-Za-z0-9._~+/=-]+)$/);
  return match ? match[1] : null;
}
