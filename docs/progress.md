# 진행 상태

| 단계 | 내용 | 상태 |
|---|---|---|
| 준비 | Next.js 16.5.1 생성, 패키지 설치, GitHub 연결, 지시문 문서화 | 완료 |
| B1 | BLS 프로토콜 모듈 + 테스트 | 완료 (테스트 64개 통과, tsc·lint 통과) |
| A 반영 | 서비스 이름 b-signed, 지시문을 A의 site-b-brief.md로 교체, @noble 2.4.0 고정 | 완료 (테스트 64개·벡터 그대로 통과) |
| B2 | Keycloak SSO | 완료 (브라우저 확인 1~4 통과, 5는 아래 참고) |
| B3 | DB와 API | 구현 완료 (테스트 109개 통과). 실제 RPC ownerOf와 A→B 신청 호출은 미확인 |
| B4 | 감정사 키 관리 화면 | 완료 (브라우저 확인 4항목 통과) |
| B5 | 감정 흐름 화면 | 완료 (전체 시연 통과: A 신청 → 서명 3개 → 발급 → B·A 검증, 변조 실패) |
| B6 | 디자인 통일 + 마무리 | 완료 (test 109·lint·build 통과, 사용자 화면 확인 완료) |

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

## B3 결과
- DB: `lib/server/schema.ts`(테이블 5개), `lib/server/db.ts`(`openDb`, `getDb`, `transaction`). 초기화는 `npm run reset-db`(개발 서버를 끈 뒤 실행).
- 서비스(모두 DB를 인자로 받아 메모리 DB로 테스트): `appraisers.ts`, `requests.ts`, `appraisals.ts`, `certificates.ts`, `chain.ts`(ownerOf, JSON-RPC eth_call), `marketAuth.ts`
- API는 지시문 B3 목록 그대로다. 오류는 `{ error: "한국어 문구" }`로 응답한다.
- **지시문과 다른 점: `appraisers` 테이블의 PK는 `public_key`다.** 지시문은 `sub` PK인데, 그러면 키를 교체할 때 기존 키를 revoked로 남길 수 없다(7장). sub당 사용 중(pending/approved) 키는 하나만 허용한다(부분 UNIQUE 인덱스).
  - 그래서 `GET /api/appraisers`에 같은 `appraiserId`가 여러 번 나올 수 있다(폐기된 옛 키 + 새 키). A의 신뢰 목록은 publicKey로 찾으므로 영향이 없다.
- 키 등록 규칙: 승인 대기 키가 있으면 새 키로 바꾼다. 승인된 키가 있으면 409를 돌려주고, 관리자가 먼저 폐기해야 한다.
- 신뢰 목록(`trustedAppraisers`): 한 번이라도 승인된 키(승인 중 + 승인 후 폐기, revokedAt 포함)다. 승인되지 않고 폐기된 대기 키는 들어가지 않는다.
- 같은 토큰의 열린 신청 중복과 감정 항목·감정사 중복은 앞선 확인 외에 DB UNIQUE 제약으로도 막는다(동시 요청 대비).
- `GET /api/requests`는 감정사와 감정 관리자 모두 쓸 수 있다(관리 화면의 발급 목록용).
- `npm test`에 `--conditions=react-server`를 붙였다. 서버 전용(`server-only`) 모듈을 테스트에서 불러오기 위해서다.
- 고친 문제:
  - 개발 서버가 예전 DB 연결을 재사용해 새 테이블이 만들어지지 않았다. 스키마가 바뀌면 다시 적용하도록 고쳤다.
  - `handleApi`가 Next 내부 신호까지 잡아 500으로 바꾸고 있었다. `unstable_rethrow`로 내부 신호는 다시 던지도록 고쳤다.
- 미확인: 실제 Sepolia RPC로 `ownerOf`를 조회하는 경로, A 서버가 실제 토큰으로 `POST /api/requests`를 호출하는 흐름. 감정사 키 등록부터 발급까지의 실제 화면 흐름은 B4·B5 화면이 생긴 뒤 확인한다.

## B4 결과
- `/keys`(appraiser)
  - 브라우저에서 키를 생성하고 비밀번호로 keystore를 만든다(PBKDF2 600,000회 + AES-256-GCM). 서버에는 `{publicKey, pop}`만 보낸다.
  - **등록이 성공한 뒤에만** IndexedDB(`bside-appraisal`/`keystores`, key=sub)에 저장하고 파일을 내려받는다. 등록이 거부돼도 기존 keystore를 덮어쓰지 않기 위해서다.
  - 개인키 바이트는 `finally`에서 0으로 덮어쓰고, 비밀번호 입력값은 비운다.
  - keystore 파일 가져오기를 지원한다(다른 계정 파일은 거부, 다른 키로 바꿀 때는 확인을 받는다). 서버 키와 브라우저 keystore가 일치하는지 표시한다.
  - 승인된 키가 있으면 새 키 만들기를 막는다(관리자 폐기가 먼저).
- `/admin`(appraisal-admin): 감정사 키 목록(승인·폐기 버튼), 신청 목록(서명 진행 수, 3개가 다 모이면 발급 버튼, 인증서 링크). 실패하면 서버의 이유를 버튼 옆에 보여준다.
- 헤더에 역할별 메뉴(키 관리, 감정 관리)를 추가했다. 편의 기능이며 권한은 서버에서 확인한다.
- 공용: `lib/client/keystoreStore.ts`(IndexedDB), `lib/client/browser.ts`(postJson, 파일 내려받기·읽기), `components/ui/MonoValue.tsx`(축약 + 복사), `lib/domain/labels.ts`(상태 글자)
- 디자인은 아직 최소 형태다(B6에서 A 디자인으로 맞춘다).

## B5 결과
- `/`: "현재 로그인: 이름 (역할)"을 보여주고, 역할별로 안내한다.
  - member: 내 감정 신청
  - appraiser: 감정 대기열과 키 상태 경고
  - admin: 감정 관리 링크
- `/requests/[id]`: 신청 정보(신청 ID, 컨트랙트, 신청자 지갑), 항목 3개의 진행 상태, 인증서 링크. 신청자 본인·감정사·관리자만 볼 수 있다(`lib/server/access.ts`).
- `/requests/[id]/appraise`: 아래 순서로 진행한다.
  1. 항목 선택
  2. 결과 입력
  3. 서명 미리보기: 서명할 문장을 그대로 보여주고, signedAt을 이때 고정한다. 4분이 지나면 다시 만들게 한다(서버는 ±5분만 받는다).
  4. 비밀번호를 받아 keystore를 복호화한다.
  5. 공개키가 keystore와도, 승인된 키와도 같은지 확인한다.
  6. 서명해 제출하고 키 바이트를 0으로 덮어쓴다.
- `/certificates/[id]`(공개): 인증서 본문, 감정사 3명, 집계 서명, 고지 문구, **브라우저에서 실행한 `verifyCertificate` 결과**(걸린 시간 표시)를 보여준다. 변조 테스트는 두 가지다.
  - ① 결과 한 글자 변경 → 인증서 ID(해시) 불일치로 실패
  - ② 결과 변경 + 인증서 ID 재계산 → BLS 집계 서명 검증(페어링)에서 실패
  - 둘 다 화면 사본만 바꾸고 저장된 데이터는 건드리지 않는다.
- 인증서 화면의 신뢰 목록은 B 서버가 내려준다. A는 자기가 고정해 둔 신뢰 목록 파일로 따로 검증한다.
- A 쪽 상태(A의 docs/progress.md 기준): 감정 신청 화면·API(`/appraisal`)가 이미 있고, B 벡터 일치도 확인했다. 성공 경로는 B3 이후 확인하기로 되어 있었다.

## 메모
- 설치된 주요 버전: next 16.5.1, @noble/curves 2.4.0(고정), @noble/hashes 2.4.0(고정), openid-client 6.9.1, jose 6.3.1, tsx 4.23.15
- tsc 증분 캐시(`tsconfig.tsbuildinfo`)가 남아 있으면 tsconfig 변경이 반영되지 않을 수 있다. 이상하면 캐시 파일을 지운다.

## B6 결과
- `app/globals.css`는 A의 파일을 그대로 복사했다(토큰, 다크 모드 값, `btn-*`·`field`·`notice-*` 유틸리티, zinc 덮어쓰기). 끝에 B 전용 `panel` 유틸리티 하나만 덧붙였다(A 토큰만 사용).
- 글꼴은 A와 같다(IBM Plex Sans KR, Black Han Sans, IBM Plex Mono). 헤더는 `border-b-2 border-ink`, `max-w-5xl`이다.
- 로고는 "b-signed"(font-display) 옆에 기울인 핑크 면 스티커 "공동 감정"을 붙였다.
- 규칙 적용:
  - 주소·공개키·서명은 font-mono로 축약하고 복사 버튼을 둔다.
  - 상태는 글자와 색을 함께 쓴다(✓ 서명 완료 / ○ 서명 대기, 승인됨/승인 대기/폐기).
  - 버튼·배지는 rounded-full, 상자는 rounded-md다.
  - 검증 성공은 `ok`, 실패는 `danger`다.
  - 변조 테스트 영역은 `riso-yellow` 면이다. 다크 모드 대비를 위해 노란 면 위 글자·버튼은 A의 `notice-alert`처럼 `#10142f`로 고정했다.
- README: 실행 방법(Keycloak 먼저), env 목록, 명령, 시연 순서(A 신뢰 목록 내보내기 포함), 보안 설계, 한계를 적었다.
- 시연 중 알게 된 것: A는 b-signed의 감정사 목록을 파일(`trustedAppraisers.json`)로 고정해 쓴다. 키를 승인·폐기한 뒤 A에서 `npm run appraisers:export`를 실행해야 A 화면 검증이 성공한다.
