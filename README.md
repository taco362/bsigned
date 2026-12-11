# b-signed — LP 공동 감정 플랫폼

LP 중고거래 사이트 **B-SIDE**(사이트 A)와 같은 Keycloak으로 로그인하는 별도 서비스입니다.
감정사 3명이 LP NFT의 감정 결과에 각자 **BLS12-381 서명**을 하고, 관리자는 세 서명을 **집계 서명 하나**로 합쳐 인증서를 발급합니다.
인증서는 누구나 브라우저에서 페어링 연산으로 직접 검증할 수 있습니다.

> 이 인증서는 감정 결과의 출처와 무결성을 보장하며, 실물 LP의 진품 여부 자체를 암호학적으로 보장하지 않습니다.

## 핵심 기술

| 주제 | 내용 | 위치 |
|---|---|---|
| Keycloak SSO | A와 같은 realm `bside`, 별도 confidential client `bside-appraisal`. OIDC Authorization Code + PKCE, ID 토큰·Access 토큰 서명 검증(JWKS), JWE 세션 쿠키, RP-initiated logout, Back-Channel Logout | `app/api/auth/*`, `lib/server/{oidc,session,auth}.ts` |
| BLS 집계 서명 | min-pk(공개키 G1 48B, 서명 G2 96B), 사용자 DST, 서로 다른 메시지의 집계 검증 `e(G1, σ) = Π e(pkᵢ, H(mᵢ))`, PoP로 rogue key 방어 | `lib/appraisal-protocol/` |
| 개인키 보관 | 브라우저에서 생성, PBKDF2-SHA256 600,000회 + AES-256-GCM keystore(IndexedDB + 파일), 서명할 때만 메모리에서 복호화 | `lib/appraisal-protocol/keystore.ts`, `app/keys` |

`lib/appraisal-protocol/`은 `@noble/curves`·`@noble/hashes`(2.4.0 고정) 외에는 아무것도 import하지 않습니다. A도 이 폴더를 그대로 복사해 같은 테스트 벡터(`tests/protocol/vectors/appraisal-v1.json`)로 결과가 일치함을 확인했습니다.

## 실행 방법

### 1. 준비
- Node 24 (`node:sqlite` 사용)
- Keycloak: 사이트 A 폴더에서 먼저 실행합니다. 설정은 `..\b-side\keycloak\`(docker-compose, realm 파일)에 있습니다.
  ```
  cd ..\b-side\keycloak
  docker compose up -d
  ```
  `http://localhost:8080/realms/bside/.well-known/openid-configuration`이 열리면 준비된 것입니다.

### 2. 환경 변수
`.env.example`을 `.env.local`로 복사해 채웁니다. 값은 커밋하지 않습니다.

| 변수 | 값 |
|---|---|
| `APP_ORIGIN` | `http://appraisal.localhost:3001` |
| `KEYCLOAK_ISSUER` | `http://localhost:8080/realms/bside` |
| `KEYCLOAK_CLIENT_ID` | `bside-appraisal` |
| `KEYCLOAK_CLIENT_SECRET` | `..\b-side\keycloak\.env`의 `KC_APPRAISAL_CLIENT_SECRET` (A의 client secret과 다름) |
| `SESSION_SECRET` | 32자 이상 무작위 값. A와 다른 값을 쓴다. `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` |
| `RPC_URL` | Sepolia RPC 주소 (감정 신청 때 `ownerOf` 조회) |

### 3. 실행
```
npm install
npm run dev
```
브라우저에서 **`http://appraisal.localhost:3001`** 로 접속합니다(`localhost:3001`이 아님. 쿠키를 A와 분리하기 위해 호스트를 나눈다).
개발 서버는 0.0.0.0에 바인딩되어 Docker 안의 Keycloak이 `host.docker.internal:3001`로 back-channel logout을 보낼 수 있습니다.

### 명령
| 명령 | 설명 |
|---|---|
| `npm test` | 프로토콜·인증·서비스 테스트 109개 (`node:test` + `tsx`) |
| `npm run lint`, `npm run build` | 정적 검사, 프로덕션 빌드 |
| `npm run reset-db` | DB(`data/appraisal.db`) 초기화. 개발 서버를 끈 뒤 실행 |
| `npm run vectors` | 테스트 벡터 재생성. 프로토콜을 바꿀 때만 (A와 다시 맞춰야 함) |

## 시연 순서

계정(Keycloak, A가 만듦): `member1`(회원), `appraiser1`~`3`(감정사), `admin1`(감정 관리자).
같은 브라우저는 SSO 세션을 공유하므로 **감정사마다 다른 Chrome 프로필**을 씁니다. 화면 위에 "현재 로그인: 이름 (역할)"이 크게 나옵니다.

1. **SSO**: A(`http://market.localhost:3000`)에 로그인한 뒤 b-signed에 접속하면 로그인 화면 없이 들어갑니다. A에서 로그아웃하면 Keycloak이 b-signed에 back-channel logout을 보내고, b-signed를 새로고침하면 다시 로그인을 요구합니다.
2. **감정사 키 등록**: `appraiser1`~`3`이 각자 `/keys`에서 비밀번호로 키를 만들어 등록합니다(keystore 파일이 내려받아짐).
3. **승인**: `admin1`이 `/admin`에서 세 키를 승인합니다.
4. **A 신뢰 목록 갱신**: A 폴더에서 `npm run appraisers:export`를 실행합니다(b-signed 실행 중). A는 b-signed를 실시간으로 믿지 않고 이 파일로만 인증서를 검증합니다. 키를 승인·폐기할 때마다 다시 실행합니다.
5. **감정 신청**: `member1`이 A의 `/appraisal`에서 판매 등록하지 않은 NFT의 감정을 신청합니다. b-signed는 A의 토큰을 JWKS로 검증하고, Sepolia에서 `ownerOf`를 직접 조회해 신청자 지갑이 소유자인지 확인합니다.
6. **서명**: 감정사 3명이 각자 `/` → 감정 대기열 → 감정하기에서 서로 다른 항목(release, pressing, cover)을 하나씩 맡아 결과를 입력하고, 서명 미리보기를 확인한 뒤 keystore 비밀번호로 서명합니다.
7. **발급**: `admin1`이 `/admin`에서 인증서를 발급합니다. 서버는 발급 조건 6가지를 확인하고, 집계 서명을 만든 뒤 검증에 성공할 때만 저장합니다.
8. **검증과 변조 테스트**: 인증서 화면(`/certificates/<id>`, 로그인 불필요)에서 브라우저가 직접 검증한 결과(성공)를 봅니다.
   - ① 결과 한 글자 바꾸기 → 인증서 ID(해시) 불일치로 실패
   - ② 결과를 바꾸고 인증서 ID까지 다시 계산 → 해시는 맞지만 **BLS 집계 서명 검증에서 실패**(감정사 개인키 없이는 서명을 다시 만들 수 없다)
   - A의 토큰 페이지에서도 같은 인증서가 A의 신뢰 목록으로 검증됩니다.

## 서명 메시지와 인증서 (A와 공유하는 규약)

서명 대상 메시지 v1 (UTF-8, `\n` 구분, 끝 줄바꿈 없음). 메시지에 `publicKey`와 `role`이 들어가므로 감정사마다 메시지가 반드시 다릅니다.
```
B-SIDE-APPRAISAL-V1
chainId:11155111
nftContract:<소문자 0x 주소>
tokenId:<10진수>
requestId:<UUID>
role:<release|pressing|cover>
appraiserId:<Keycloak sub>
publicKey:<공개키 hex 96자>
signedAt:<ISO 8601 UTC 초 단위>
result:<정준 JSON>
```
인증서에는 개별 서명이 아니라 집계 서명 하나만 들어갑니다. `certificateId = sha256(canonicalJson(certificateId를 뺀 본문))`. 자세한 규약은 [docs/spec.md](docs/spec.md) 5·6장.

## 보안 설계 메모

- **Rogue key 공격**: 같은 메시지를 공개키 합으로 검증하면 공격자가 `pk_atk = g1·x − pk_victim`을 등록해 피해자 서명 없이 통과할 수 있습니다(`tests/protocol/rogue-key.test.ts`가 실제로 공격을 성공시켜 보여줌). b-signed는 ① 키 등록 때 PoP(별도 DST) 검증, ② 메시지에 공개키를 넣어 메시지를 모두 다르게 하고 같은 메시지 묶음은 거부, 두 가지로 막습니다.
- **권한**: 모든 API와 보호 화면이 서버에서 `requireSession`/`requireRole`로 확인합니다. 메뉴 숨김은 편의 기능입니다. 로그아웃은 POST만 받습니다(다른 사이트의 `<img>`로 로그아웃시키는 것 방지).
- **신청 검증**: A가 보낸 소유 정보를 믿지 않고 b-signed가 직접 `ownerOf`를 조회합니다. 판매 중(에스크로 보관) NFT는 거부됩니다.
- **키 교체**: 폐기한 키는 지우지 않고 `revoked`로 남깁니다. 발급 이후에 폐기된 키라면 과거 인증서는 계속 검증됩니다(`revokedAt`과 `issuedAt` 비교).

## 한계

- JavaScript는 메모리 소거와 상수 시간 연산을 보장하지 않습니다. 키 바이트를 0으로 덮어쓰지만 엔진 내부 사본까지 지워진다는 보장은 없습니다.
- XSS가 생기면 서명하려고 비밀번호를 넣어 복호화하는 순간 개인키가 노출될 수 있습니다.
- keystore 비밀번호를 잊으면 키를 복구할 수 없습니다. 새 키를 등록하고 관리자 승인을 다시 받아야 합니다.
- 인증서는 감정 결과의 출처와 무결성만 보장합니다. 실물 LP가 진품인지는 감정사의 판단입니다.
- 시연 환경 전용 설정입니다(HTTP, localhost Keycloak, 개발 서버).

## 문서
- [docs/spec.md](docs/spec.md): 제작 지시문(A의 `site-b-brief.md` 복사본) + B 부록
- [docs/progress.md](docs/progress.md): 단계별 진행 상태와 결정 사항
- [CLAUDE.md](CLAUDE.md): 작업 규칙 요약
