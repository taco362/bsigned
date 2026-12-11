# 진행 상태

| 단계 | 내용 | 상태 |
|---|---|---|
| 준비 | Next.js 16.5.1 생성, 패키지 설치, GitHub 연결, 지시문 문서화 | 완료 |
| B1 | BLS 프로토콜 모듈 + 테스트 | 완료 (테스트 64개 통과, tsc·lint 통과) |
| A 반영 | 서비스 이름 b-signed, 지시문을 A의 site-b-brief.md로 교체, @noble 2.4.0 고정 | 완료 (테스트 64개·벡터 그대로 통과) |
| B2 | Keycloak SSO | 완료 (브라우저 확인 1~4 통과, 5는 아래 참고) |
| B3 | DB와 API | 대기 |
| B4 | 감정사 키 관리 화면 | 대기 |
| B5 | 감정 흐름 화면 | 대기 |
| B6 | 디자인 통일 + 마무리 | 대기 |

## B1 결과
- `lib/appraisal-protocol/`: `bls`, `message`, `certificate`, `canonicalJson`, `keystore`, `hex`, `index`. 외부 의존은 `@noble/curves`, `@noble/hashes`뿐이다.
- `@noble/curves` 2.4.0(처음엔 2.5.0, A 요청으로 고정)의 `bls12_381.longSignatures`(min-pk)를 쓴다. `hash(msg, DST)`가 사용자 DST를 지원하므로 지시문의 DST를 그대로 쓴다.
- 테스트 벡터: `tests/protocol/vectors/appraisal-v1.json`. 다시 만들려면 `npm run vectors`를 실행한다(프로토콜을 바꿀 때만, A와 다시 맞춰야 함).
- 지시문에 없던 결정:
  - `aggregateVerify`는 메시지가 겹치면 거부한다.
  - 메시지 빌더는 대문자가 섞인 주소나 UUID를 소문자로 바꾸지 않고 거부한다. 소문자로 바꾸는 일은 입력을 받는 쪽(서버)이 한다.
  - 결과 스키마는 추가 필드와 빈 문자열을 거부한다. `releaseYear`는 1900~2100 사이만 받는다.
  - `TrustedAppraiser.revokedAt`(선택): 인증서 발급(`issuedAt`) 이전에 폐기된 키면 검증에 실패한다. 발급 이후에 폐기된 키라면 과거 인증서는 계속 유효하다.
  - `verifyCertificate`는 chainId와 nftContract가 고정 값인지도 확인한다.
- tsconfig `target`을 ES2017에서 ES2020으로 올렸다(테스트의 BigInt 리터럴 때문).

## B2 결과
- 구조는 A의 `lib/auth/*`, `app/api/auth/*`와 같다(같은 쿠키 암호화·세션 분리·guard 방식). 차이:
  - 쿠키 이름 `bside_appraisal_session`, `bside_appraisal_token`, `bside_appraisal_oidc`
  - 폐기된 sid는 메모리가 아니라 SQLite `revoked_sessions`에 저장한다(재시작해도 유지)
  - ID 토큰 서명은 openid-client `enableNonRepudiationChecks`로 JWKS 검증. 역할을 읽는 Access 토큰도 JWKS로 서명·iss를 검증하고 `azp`=`bside-appraisal`, `sub` 일치를 확인한다
- 로그아웃은 A와 같이 **POST만** 받는다(지시문은 "GET, POST도 허용"). GET을 열면 다른 사이트가 `<img>` 하나로 사용자를 로그아웃시킬 수 있다.
- `cacheComponents`는 A와 같이 켜 둔다. 세션을 읽는 부분은 `<Suspense>` 안에 둔다.
- 폐기·만료 세션: 화면 렌더링 중에는 쿠키를 지울 수 없으므로, 로그인 경로(`/api/auth/login`)가 남은 세션 쿠키를 지운 뒤 Keycloak으로 보낸다.
- 테스트: `tests/domain/auth.test.ts`(returnTo·역할·지갑), `tests/domain/logoutToken.test.ts`(테스트용 RSA 키로 만든 logout_token 9가지)
- 확인한 것: Keycloak 컨테이너 안에서 `host.docker.internal:3001`로 B에 접근된다(back-channel 경로 열림).
- `@types/node`를 20에서 24로 올렸다(`node:sqlite` 타입).
- 브라우저 확인 (2026-12-11, 사용자 확인 + 서버 로그 대조):
  1. A 로그인 상태에서 B 접속 → 로그인 화면 없이 콜백 성공(303): 통과
  2. B 로그아웃 → 새로고침 시 재로그인 요구: 통과
  3. A 로그아웃 → Keycloak back-channel 수신(200, sid 기록) → B 새로고침 시 재로그인 요구: 통과
  4. 시크릿 창에서 B 접속 → 로그인 요구: 통과
  5. Keycloak Sessions: 테스트한 세션은 남지 않음. 30분 전 시작된 세션 1개가 남아 있었는데, A 세션의 테스트로 보인다(사용자 Clients 열 확인 예정)

## 메모
- 설치된 주요 버전: next 16.5.1, @noble/curves 2.4.0(고정), @noble/hashes 2.4.0(고정), openid-client 6.9.1, jose 6.3.1, tsx 4.23.15
- tsc 증분 캐시(`tsconfig.tsbuildinfo`)가 남아 있으면 tsconfig 변경이 반영되지 않을 수 있다. 이상하면 캐시 파일을 지운다.
