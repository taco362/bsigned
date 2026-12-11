# 사이트 B 제작 지시문 (b-signed를 만드는 Claude Code에게)

## 0. 너의 역할과 경계
- 너는 **사이트 B "b-signed"**(화면에 보이는 서비스 이름도 `b-signed`)를 만든다. LP 공동 감정 플랫폼이며, 기존 LP 중고거래 사이트 "B-SIDE"(사이트 A)와는 **독립된 웹 서비스**다.
- 작업 폴더는 `C:\Users\gomsa\Chaeyeong\Projects\b-signed`(별도 git 저장소)이다.
- **사이트 A 폴더(`..\b-side`)는 읽기만 한다. 절대 수정하지 않는다.** A와 Keycloak 설정은 다른 Claude Code 세션이 맡는다. 연동 규약을 바꿔야 하면 구현하기 전에 사용자에게 알린다. 사용자가 A 세션에 전달한다.
- 목적: 암호학 과제(기한 2026-12-13 23:59). 핵심은 두 가지다.
  1. Keycloak SSO: A와 같은 Realm, 별도 Client
  2. BLS12-381 집계 서명(Bilinear Pairing)
  이 둘이 실제로 동작하고 시연되는 것이 최우선이다. 기능을 늘리거나 과하게 추상화하지 않는다.

## 1. 작업 규칙
1. 설명, 커밋 메시지, 문서, UI 문구는 모두 한국어로 쓴다.
2. Next.js 16이다. 학습 데이터와 API가 다르므로 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 문서를 읽는다(middleware → `proxy`, `cookies()`·`params`는 async, 인증 가이드 `01-app/02-guides/authentication.md`). AGENTS.md는 Next가 관리하므로 수정하지 않는다.
3. 한 번에 다 만들지 않는다. 아래 단계(B1~B6) 순서로 진행하고, 단계마다 테스트를 실행한 뒤 사용자에게 결과(변경 파일, 테스트 결과, 미완성 사항)를 보고한다. 테스트 실패나 미완성 기능은 숨기지 않는다.
4. 비밀값(client secret, 세션 암호화 키, RPC 키)을 코드에 넣지 않는다. `.env.example`에는 변수 이름만 적고, `.env.local`은 읽지 않는다.
5. 기능별로 모듈화한다. 화면(app, components), 순수 로직(lib/domain, lib/appraisal-protocol), 서버 전용(lib/server/*, `import "server-only"`)을 나누고, 파일 하나는 한 가지 역할만 한다.
6. 암호 알고리즘을 직접 구현하지 않는다. `@noble/curves`(bls12-381)와 `@noble/hashes`, WebCrypto만 쓴다.
7. 프로젝트 루트에 `CLAUDE.md`(이 지시문 요약 + 규칙)와 `docs/progress.md`(단계별 상태)를 만들어 유지한다.

## 2. 실행 환경과 주소 (고정 값)
| 항목 | 값 |
|---|---|
| 사이트 B | `http://appraisal.localhost:3001` (`next dev -p 3001 -H appraisal.localhost`. 안 되면 `-H 127.0.0.1`로 띄우고 브라우저에서는 appraisal.localhost로 접속하며, `allowedDevOrigins` 확인) |
| 사이트 A | `http://market.localhost:3000` |
| Keycloak | `http://localhost:8080`, Realm `bside`, issuer `http://localhost:8080/realms/bside` |
| B Client | `bside-appraisal` (confidential). secret은 `.env.local`의 `KEYCLOAK_CLIENT_SECRET` |
| Redirect URI | `http://appraisal.localhost:3001/api/auth/callback` |
| 로그아웃 후 이동 | `http://appraisal.localhost:3001/` |
| Back-Channel Logout URL | `http://host.docker.internal:3001/api/auth/backchannel-logout` (Keycloak이 Docker 안에서 호출) |
| 블록체인 | Ethereum Sepolia, chainId `11155111` |
| NFT 컨트랙트 (BSideNFT, ERC-721) | `0xA0e39Cf8fc00b4Bd7C383a38d90801a41f936348` |
| RPC | `.env.local`의 `RPC_URL` (서버 전용) |
| Node | 24 (`node:sqlite` 사용 가능) |

- Keycloak realm 설정(`..\b-side\keycloak\`)은 A 세션이 만든다. 아직 없으면 B1(인증 없는 단계)부터 진행하고, B2 전에 사용자에게 Keycloak 준비 여부를 확인한다.
- 쿠키는 포트를 구분하지 않는다. 그래서 호스트를 `appraisal.localhost`로 분리하고, 세션 쿠키 이름은 `bside_appraisal_session`으로 한다(A와 겹치지 않게).

## 3. Keycloak 토큰에서 쓰는 값
- 역할: `realm_access.roles` 배열
  | 역할 | 할 수 있는 일 |
  |---|---|
  | `member` | 감정 신청, 자기 신청 조회 |
  | `appraiser` | 공개키 등록, 감정 대기열, 결과 작성·서명 |
  | `appraisal-admin` | 감정사 키 승인·폐기, 인증서 발급 실행 |
- `wallet_address`: 사용자가 A에서 지갑 서명으로 연동한 주소. 사용자는 수정할 수 없고 A 서버만 쓴다. 없을 수 있다(미연동).
- `sub`(사용자 ID), `sid`(Keycloak 세션 ID), `preferred_username`, `name`
- **권한은 반드시 서버에서 검증한다.** 공용 함수 `requireSession()`, `requireRole(role)`(lib/server/auth)을 만들어 모든 Route Handler와 보호 페이지 첫 줄에서 호출한다. 실패하면 401(미로그인) 또는 403(역할 없음)을 돌려준다. UI에서 메뉴를 숨기는 것은 편의 기능일 뿐이다.

## 4. 단계별 작업

### B1. 프로젝트 생성 + BLS 독립 검증 (가장 먼저, 인증 없이)
- `create-next-app`(TypeScript, App Router, Tailwind, ESLint)을 실행하고 `git init`을 한다. 테스트는 A와 같은 `node:test` + `tsx`로 한다(`npm test` = `tsx --test "tests/**/*.test.ts"`).
- `lib/appraisal-protocol/`을 만든다. **외부 의존은 `@noble/*`뿐이다. Next·DB·React를 import하지 않는다.** A가 이 폴더를 그대로 복사해 쓴다.
  - `bls.ts`: 다음을 구현한다.
    - 키 생성
    - 공개키 도출
    - sign
    - verify
    - aggregateSignatures
    - aggregateVerify(서로 다른 메시지)
    - popProve / popVerify
    - 공개키 유효성 검사(항등원 거부, 부분군 검사, 길이 48바이트 압축 G1)
  - `message.ts`: 서명 대상 문장 빌더(5장)
  - `certificate.ts`: 인증서 타입, `certificateId` 계산, `verifyCertificate`(6장)
  - `canonicalJson.ts`: 키를 재귀적으로 정렬하고 공백 없이 직렬화한다
  - `keystore.ts`: 비밀번호 기반 암호화·복호화(7장, WebCrypto라 Node와 브라우저 공용)
- 설치한 `@noble/curves` 버전의 실제 API(v1 `bls12_381.sign…` / v2 `bls12_381.longSignatures…` 등)를 node_modules에서 확인하고 쓴다. 방식은 **min-pk**(공개키 G1 48B, 서명 G2 96B)다.
- DST:
  - 서명 `BSIDE_APPRAISAL_V1_BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_NUL_`
  - PoP `BSIDE_APPRAISAL_V1_BLS_POP_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_`
  - 라이브러리가 DST를 바꾸는 옵션을 지원하는지 확인한다. 지원하지 않으면 사용자에게 보고하고 대안(라이브러리 기본 DST + 메시지 앞에 도메인 태그)을 제안한다.
- 인코딩: 공개키·서명·해시는 **소문자 hex, `0x` 없음**으로 한다.
- **테스트(`tests/protocol/*.test.ts`), 모두 통과해야 B2로 간다:**
  1. 단일 서명 검증 성공. 다른 메시지나 다른 공개키로 검증하면 실패
  2. 서로 다른 메시지 3개(감정사 3명)를 집계 검증하면 성공
  3. 결과 한 글자 변경, tokenId 변경, nftContract 변경, 서명 1개 누락, 공개키와 메시지 짝 바꾸기 → 모두 실패
  4. PoP: 올바른 PoP는 성공. 다른 키의 PoP, 서명 DST로 만든 값, 변조된 PoP는 실패
  5. **Rogue key 시연 테스트**:
     - 같은 메시지를 공개키 합으로 검증하는 방식에서, 공격자가 `pk_atk = g1·x − pk_victim`을 등록하면 피해자 서명 없이 검증을 통과한다는 것을 보인다(공격 성공 = 테스트가 그 사실을 확인).
     - 같은 `pk_atk`는 popVerify에서 거부된다.
     - 우리 프로토콜은 메시지에 공개키가 들어가 메시지가 서로 다르다는 점도 주석으로 설명한다.
  6. 항등원 공개키, 잘못된 길이, 곡선 밖의 점 거부
  7. `message.ts` 고정 테스트 벡터: 고정 개인키 3개(테스트 전용 상수)와 고정 입력으로 만든 메시지 문자열, 서명, 집계 서명, certificateId를 `tests/protocol/vectors/appraisal-v1.json`에 저장하고 비교한다. A도 이 파일로 같은 결과가 나오는지 확인한다.
  8. keystore: 암호화 후 복호화하면 원래 키가 나온다. 틀린 비밀번호와 변조된 ciphertext는 실패한다. 평문 키가 출력 JSON에 들어가지 않는다.

### B2. Keycloak SSO (로그인, 세션, 로그아웃)
- `openid-client` v6과 직접 작성하는 Route Handler를 쓴다. Auth.js는 쓰지 않는다(Next 16 호환 불확실 + 동작 원리 설명용).
  - `GET /api/auth/login?returnTo=`: discovery → PKCE(code_verifier) + state + nonce를 단기 암호화 쿠키에 저장 → Keycloak authorize로 리다이렉트. `returnTo`는 같은 사이트 상대 경로만 허용한다(오픈 리다이렉트 방지).
  - `GET /api/auth/callback`: state 확인 → code 교환(PKCE) → ID 토큰 서명·iss·aud·nonce·만료 검증 → 세션 생성
  - `GET /api/auth/logout`(POST도 허용): 로컬 쿠키 삭제 → `end_session_endpoint`로 리다이렉트(`id_token_hint`, `post_logout_redirect_uri`, `client_id`)
  - `POST /api/auth/backchannel-logout`: form의 `logout_token`(JWT)을 Keycloak JWKS로 검증한다(iss, aud=`bside-appraisal`, `events`에 `http://schemas.openid.net/event/backchannel-logout`, `sid` 존재, `nonce` 없음) → `revoked_sessions`에 sid를 저장한다. 성공하면 200을 돌려준다.
- 세션: `jose` JWE(dir + A256GCM, 키는 `SESSION_SECRET` env 32바이트)로 암호화한 쿠키를 쓴다. HttpOnly, SameSite=Lax, Path=/, 최대 수명 30분.
  - 쿠키 내용: `sub, sid, name, roles, wallet_address, id_token, access_token, exp`
  - `requireSession()`은 쿠키를 복호화하고 만료와 **`sid`가 `revoked_sessions`에 있는지**를 확인한다. 폐기된 세션이면 쿠키를 지우고 재로그인으로 보낸다.
- 보호 페이지에서 로그인되어 있지 않으면 `/api/auth/login?returnTo=현재경로`로 리다이렉트한다. Keycloak 세션이 있으면 로그인 화면 없이 바로 돌아온다. 이것이 SSO다.
- 헤더에 표시할 것: 로그인 사용자 이름·역할, 연동 지갑(축약), "B-SIDE 마켓으로"(A 링크 `http://market.localhost:3000`), 로그아웃 버튼
- **확인하고 사용자에게 보고할 것**(브라우저로 직접 확인):
  1. A에 로그인한 상태에서 B에 접속하면 로그인 화면이 나오지 않는다
  2. B에서 로그아웃하면 B를 새로고침했을 때 재로그인을 요구한다
  3. A에서 로그아웃하면 Keycloak이 back-channel 요청을 보내고, B를 새로고침했을 때 재로그인을 요구한다
  4. 시크릿 창에서 B에 접속하면 로그인을 요구한다
  5. 로그아웃 후 Keycloak 관리 콘솔 Sessions에 해당 세션이 없다
  - back-channel이 Docker → 호스트 통신 문제로 도착하지 않으면, 숨기지 말고 보고하고 대안을 제안한다.

### B3. DB와 API
- `node:sqlite`(`DatabaseSync`)를 쓴다. 파일은 `data/appraisal.db`이고 gitignore에 넣는다. 시작할 때 테이블을 만들고, `scripts/reset-db.ts`를 둔다.
- 테이블(필요한 열만):
  | 테이블 | 열 |
  |---|---|
  | `appraisers` | `sub` PK, `name`, `public_key` UNIQUE, `pop`, `status`(pending/approved/revoked), `created_at`, `approved_at`, `approved_by`, `revoked_at` |
  | `requests` | `id`(UUID), `chain_id`, `nft_contract`(소문자), `token_id`, `requester_sub`, `requester_wallet`, `status`(open/issued/cancelled), `created_at` |
  | `appraisals` | `request_id`, `role`, `appraiser_sub`, `public_key`, `result_json`(정준), `signed_at`, `signature` |
  | `certificates` | `id`(certificateId), `request_id` UNIQUE, `body_json`, `aggregate_signature`, `issued_at` |
  | `revoked_sessions` | `sid` PK, `revoked_at` |
  - `appraisals`에는 UNIQUE(`request_id`, `role`)와 UNIQUE(`request_id`, `appraiser_sub`) 제약을 둔다.
- API 규약(A가 이 형식에 맞춰 호출하므로 바꾸려면 사용자에게 먼저 알린다):
  - `POST /api/requests`: **A 서버가 호출한다.**
    - 헤더: `Authorization: Bearer <사용자 access token>`
    - 본문: `{ "chainId": 11155111, "nftContract": "0x…", "tokenId": 7 }`
    - 검증:
      - JWT 서명(JWKS), `iss`, `exp`, `aud`에 `bside-appraisal` 포함, `azp` = `bside-market`
      - `member` 역할, `wallet_address` 존재
      - chainId와 nftContract가 고정 값과 같음
      - **B가 RPC로 `ownerOf(tokenId)`를 직접 조회해 wallet과 같은지 확인**(A를 믿지 않음. 판매 등록 중이라 에스크로가 보관한 NFT는 거부)
      - 같은 토큰에 열린 신청이 있으면 409
    - 응답 201: `{ "requestId": "…", "status": "open", "url": "http://appraisal.localhost:3001/requests/<id>" }`
    - 오류 응답: `{ "error": "한국어 안내 문구" }` + 400/401/403/409/502
  - `GET /api/certificates?chainId=&nftContract=&tokenId=`: 공개. `{ "certificates": [Certificate…] }`(최신순)
  - `GET /api/appraisers`: 공개. `{ "appraisers": [{ appraiserId, name, publicKey, pop, status, approvedAt, revokedAt }] }`. A가 신뢰 목록을 만들 때 쓴다.
  - `GET /api/requests/mine`(`member`), `GET /api/requests?status=open`(`appraiser`)
  - `POST /api/appraisers/keys`(`appraiser`): `{ publicKey, pop }` → 서버가 popVerify와 공개키 검사를 하고 `pending`으로 저장한다
  - `POST /api/admin/appraisers/:sub/approve`, `/revoke`(`appraisal-admin`)
  - `POST /api/requests/:id/appraisals`(`appraiser`): `{ role, result, signedAt, signature }`
    - 서버 확인:
      - 감정사 키가 approved 상태
      - 이 신청에서 같은 역할이 이미 서명되지 않았고, 이 감정사가 다른 역할을 맡지 않았음
      - 결과 스키마
      - signedAt이 서버 시각 ±5분 안
    - 확인이 끝나면 서버가 메시지를 다시 만들어 **개별 서명을 검증한 뒤** 저장한다
  - `POST /api/requests/:id/certificate`(`appraisal-admin`): 6장의 발급 조건으로 발급한다

### B4. 감정사 키 관리 (브라우저)
- `/keys` 화면(`appraiser`): 7장 방식대로 키를 생성하고 비밀번호로 암호화한다 → IndexedDB 저장 + keystore 파일 내려받기 → `{publicKey, pop}` 등록 → 상태 표시(승인 대기, 승인됨, 폐기)
- 다른 브라우저에서 쓸 수 있도록 keystore 파일 가져오기를 지원한다
- `/admin` 화면(`appraisal-admin`): 감정사 목록, 승인·폐기 버튼, 신청 목록, 발급 버튼. 최소 형태로 만든다.
- 개인키 평문은 어디에도 저장하지 않는다: localStorage, 서버, 로그, URL, console 모두 금지

### B5. 감정 흐름 화면
- `/`: 로그인 사용자 역할에 따른 안내(내 신청 / 감정 대기열 / 관리)
- `/requests/[id]`: 신청 정보(토큰, 신청자 지갑), 항목 3개의 진행 상태, 인증서 링크
- `/requests/[id]/appraise`(`appraiser`):
  1. 맡을 항목 선택
  2. 결과 입력 폼(5장 스키마)
  3. "서명 미리보기"(실제 서명할 메시지 문장을 그대로 보여준다)
  4. keystore 비밀번호 입력 → 메모리에서 복호화
  5. **복호화한 키로 만든 공개키 = 등록·승인된 공개키**인지 확인
  6. sign → 제출 → 키 변수 정리
- `/certificates/[id]`: 인증서 본문, 감정사 3명, 집계 서명. **브라우저에서 `verifyCertificate` 실행 결과**(성공·실패와 그 이유)를 보여준다. "변조 테스트" 버튼은 화면 사본의 결과 한 글자를 바꿔 다시 검증하고 실패를 보여준다. 저장된 데이터는 바꾸지 않는다.
- 고지 문구(인증서 화면에 항상 표시): "이 인증서는 감정 결과의 출처와 무결성을 보장하며, 실물 LP의 진품 여부 자체를 암호학적으로 보장하지 않습니다."

### B6. 디자인 통일 + 마무리
- A의 디자인 시스템("B면 크레딧")을 그대로 쓴다:
  - `..\b-side\app\globals.css`의 토큰(paper, ink, ink-soft, pink, overprint, riso-yellow, danger, ok), 어두운 화면 값, `btn-primary`·`btn-secondary`·`btn-small`·`field`·`notice-*` 유틸리티, `zinc` 덮어쓰기를 복사한다.
  - `..\b-side\app\layout.tsx`의 글꼴 설정을 따른다(IBM Plex Sans KR, Black Han Sans, IBM Plex Mono, next/font/google).
  - 헤더 구조(`border-b-2 border-ink`, `max-w-5xl`)를 맞춘다.
  - 로고는 서비스 이름 "b-signed"를 `font-display`로 쓰고, 옆에 "공동 감정" 꼬리표(핑크 면 스티커)를 붙여 B-SIDE와 같은 계열의 다른 서비스로 보이게 한다.
- 규칙:
  - 지갑 주소, 공개키, 서명은 `font-mono`로 쓰고 축약 + 복사 버튼을 둔다
  - 상태는 색만으로 구분하지 않고 글자를 함께 쓴다
  - 버튼과 배지는 `rounded-full`, 상자는 `rounded-md`
- 검증 성공은 `ok`, 실패는 `danger`, 변조 테스트 영역은 `riso-yellow` 면에 `ink` 글자를 쓴다.
- `npm test`, `npm run lint`, `npm run build`를 모두 통과시키고, README에 실행 방법을 적는다(Keycloak 먼저 실행, env 목록, 시연 순서).

## 5. 서명 메시지 형식 v1 (A와 공유하는 규약, 바꾸지 말 것)
UTF-8, 줄바꿈 `\n`, 끝에 줄바꿈 없음:
```
B-SIDE-APPRAISAL-V1
chainId:11155111
nftContract:<소문자 0x 주소>
tokenId:<10진수>
requestId:<UUID>
role:<release|pressing|cover>
appraiserId:<Keycloak sub>
publicKey:<공개키 hex 96자>
signedAt:<ISO 8601 UTC 초 단위, 예 2026-12-12T03:04:05Z>
result:<정준 JSON>
```
- 정준 JSON: 객체 키를 재귀적으로 사전순 정렬하고, 공백 없이 `JSON.stringify` 형식으로 쓴다. 문자열은 NFC로 정규화한다. 숫자는 정수만 쓴다.
- 감정 항목 3개와 결과 스키마(모두 필수, 문자열 최대 500자):
  | role | 담당 | result 필드 |
  |---|---|---|
  | `release` | 초판 여부·발매 정보 | `firstPress`(boolean), `releaseYear`(정수), `label`, `catalogNumber`, `opinion` |
  | `pressing` | 프레싱 정보·음반 상태 | `matrix`, `pressingPlant`, `vinylGrade`(M/NM/VG+/VG/G/P), `opinion` |
  | `cover` | 커버·구성품 상태 | `coverGrade`(M/NM/VG+/VG/G/P), `inserts`, `opinion` |

## 6. 인증서 형식과 발급 조건
```ts
interface Certificate {
  version: "B-SIDE-APPRAISAL-V1";
  certificateId: string;      // sha256(canonicalJson(certificateId를 뺀 나머지 전체)) hex
  chainId: number; nftContract: string; tokenId: number; requestId: string;
  requester: { sub: string; wallet: string };
  issuedAt: string;           // ISO 8601 UTC
  appraisals: Array<{ role: "release"|"pressing"|"cover"; appraiserId: string; name: string;
                      publicKey: string; result: object; signedAt: string }>; // role 순서 release, pressing, cover
  aggregateSignature: string; // G2 압축 hex 192자
}
```
- 개별 서명은 인증서에 넣지 않는다. 집계 서명만 넣는다. 개별 서명은 DB의 `appraisals`에만 남는다.
- **발급 조건(하나라도 어기면 발급 거부, 이유를 응답한다):**
  1. 항목 3개(release, pressing, cover)마다 서명이 정확히 1개씩 있다
  2. 서명자 3명의 `sub`와 공개키가 모두 서로 다르다
  3. 각 서명자의 키가 지금 `approved` 상태이고, 등록 PoP가 검증되어 있다
  4. 저장된 개별 서명을 메시지를 다시 만들어 다시 검증하면 모두 통과한다
  5. 집계 서명을 만든 뒤 `verifyCertificate`(집계 검증 포함)가 성공한다. 실패하면 저장하지 않는다
  6. chainId와 nftContract가 고정 값과 같다
- `verifyCertificate(cert, trustedAppraisers)`는 순수 함수다(A도 그대로 쓴다). 결과는 `{ ok: boolean, reason?: string }`이고 다음을 확인한다.
  - version
  - certificateId 재계산이 일치하는지
  - 항목 3개와 서명자 3명 조건
  - 각 publicKey가 신뢰 목록에 있고 PoP 검증이 통과하는지
  - 메시지를 다시 만들어 aggregateVerify가 성공하는지
  - 실패 이유는 한국어 문구로 준다.

## 7. 감정사 개인키 저장·재사용 방식
- 생성은 브라우저에서 noble의 안전한 난수 키 생성으로 한다. **서버로 보내지 않는다.**
- 암호화(WebCrypto):
  - 비밀번호(12자 이상)를 PBKDF2-SHA256(600,000회, salt 16바이트)로 256비트 키로 만든다
  - AES-256-GCM(IV 12바이트)으로 암호화한다
  - AAD는 `"B-SIDE-APPRAISAL-KEYSTORE-V1|" + sub + "|" + publicKey`로 한다
- keystore JSON: `{ version: 1, sub, publicKey, kdf: { name: "PBKDF2", hash: "SHA-256", iterations, salt }, cipher: { name: "AES-GCM", iv }, ciphertext }`(값은 hex)
- 보관:
  - IndexedDB(DB `bside-appraisal`, store `keystores`, key = sub)
  - 같은 JSON을 파일로 내려받아 백업한다
  - 다른 브라우저에서는 파일을 가져와 쓴다
- 재사용:
  1. 서명할 때마다 비밀번호를 입력받아 복호화한다
  2. 도출한 공개키가 keystore의 publicKey와 같고, 서버에 승인된 공개키와도 같은지 확인한다
  3. 서명한 뒤 키 바이트 배열을 0으로 덮어쓴다
  - 비밀번호와 키를 상태 관리나 캐시에 오래 두지 않는다
- 키를 분실하거나 교체할 때: 새 키를 등록하고 승인을 받는다. 기존 키는 `revoked`로 바꾸되 삭제하지 않는다(과거 인증서 검증용).
- README에 남길 한계: JS는 메모리 소거와 상수 시간 연산을 보장하지 않는다. XSS가 생기면 복호화 순간에 키가 노출될 수 있다.

## 8. 시연 계정 (Keycloak, A 세션이 만듦)
- 일반 사용자 1명(`member`): 지갑 연동은 A에서 한다
- 감정사 3명(`appraiser`)
- 관리자 1명(`appraisal-admin`)
- 같은 브라우저는 SSO 세션을 공유하므로, 감정사마다 다른 Chrome 프로필로 시연한다. 화면에 "현재 로그인: ○○ (감정사)"를 크게 보여 캡처에서 구분되게 한다.

## 9. 완료 기준
- B1 테스트가 전부 통과하고, A와 공유하는 테스트 벡터 파일이 있다
- B2의 SSO와 로그아웃 확인 5항목을 실제 브라우저에서 확인하고 보고한다
- 다음 흐름이 끝까지 된다: A에서 신청 → B 감정사 3명 서명 → 관리자 발급 → 인증서 화면 검증 성공 → 변조 테스트 실패
- `npm test`, `npm run lint`, `npm run build`를 통과한다. `.env.example`, README, CLAUDE.md, docs/progress.md가 있다
- 단계마다 사용자에게 변경 파일, 테스트 결과, 미완성 사항을 보고한다

---

## 부록. B에서 덧붙인 사항 (A와 합의된 것)
> 위 본문은 `..\b-side\docs\site-b-brief.md`를 그대로 복사한 것이다(A 기준이 우선). A가 원본을 고치면 다시 복사한다.

### 라이브러리 버전 고정
- `@noble/curves`와 `@noble/hashes`는 `2.4.0`으로 정확히 고정한다(`^` 없음). A도 같은 버전을 쓴다. 버전을 바꾸려면 A와 함께 바꾼다.

### B1에서 정한 프로토콜 동작 (A 수용)
- 메시지 빌더는 대문자가 섞인 주소나 UUID를 소문자로 바꾸지 않고 거부한다. 소문자 변환은 호출하는 쪽에서 한다.
- 결과 스키마는 추가 필드와 빈 문자열을 거부한다. `releaseYear`는 1900~2100만 받는다.
- 신뢰 목록 항목은 `{ appraiserId, publicKey, pop, revokedAt? }`이다. `revokedAt`이 인증서 `issuedAt`보다 앞서면 검증에 실패한다. A는 `GET /api/appraisers` 응답을 고정 파일(`trustedAppraisers.json`)로 받아 두고, 폐기된 키도 빼지 않는다.
- `verifyCertificate`는 chainId와 NFT 컨트랙트가 고정 값인지도 확인한다.

### Keycloak에서 확인된 사실 (B2 구현 시 반영)
- `realm_access.roles`는 **Access 토큰에만** 있다. ID 토큰에는 없으므로 역할은 Access 토큰에서 읽는다.
- `sid`, `preferred_username`, `name`, `wallet_address`는 ID 토큰과 Access 토큰 모두에 있다.
- `wallet_address`는 A에서 지갑을 연동한 계정에만 있다. 로그인할 때의 값이므로, A에서 연동한 뒤에는 B에 다시 로그인해야 반영된다.
- A가 보내는 토큰(`POST /api/requests`)은 `azp`가 `bside-market`이고, `aud`는 배열이 아니라 문자열 `"bside-appraisal"`이다. 문자열과 배열을 모두 처리한다.
- Client secret은 `..\b-side\keycloak\.env`의 `KC_APPRAISAL_CLIENT_SECRET`에 있다. 사용자가 B의 `.env.local`에 `KEYCLOAK_CLIENT_SECRET`로 직접 넣는다.
- 시연 계정: `member1`(member), `appraiser1`·`appraiser2`·`appraiser3`(member, appraiser), `admin1`(member, appraisal-admin)

### 개발 서버 실행 방식 (본문 2장 보완)
- Keycloak 컨테이너가 `host.docker.internal:3001`로 back-channel 요청을 보낸다. 그런데 `-H appraisal.localhost`로 띄우면 127.0.0.1에만 바인딩되어 컨테이너에서 접근할 수 없다.
- 그래서 `next dev -p 3001`(기본 0.0.0.0 바인딩)로 띄우고, 브라우저에서는 `http://appraisal.localhost:3001`로 접속한다. `allowedDevOrigins`에 `appraisal.localhost`를 넣는다.

### B3에서 정한 것
- `appraisers` 테이블의 PK는 `public_key`다(본문은 `sub`). 키를 교체할 때 기존 키를 revoked로 남기기 위해서다. sub당 사용 중(pending/approved) 키는 하나만 둔다.
- 따라서 `GET /api/appraisers`에 같은 `appraiserId`가 여러 번(폐기된 옛 키 + 새 키) 나올 수 있다. 응답 형식은 본문 그대로다.
