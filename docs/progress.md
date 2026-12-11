# 진행 상태

| 단계 | 내용 | 상태 |
|---|---|---|
| 준비 | Next.js 16.5.1 생성, 패키지 설치, GitHub 연결, 지시문 문서화 | 완료 |
| B1 | BLS 프로토콜 모듈 + 테스트 | 완료 (테스트 64개 통과, tsc·lint 통과) |
| A 반영 | 서비스 이름 b-signed, 지시문을 A의 site-b-brief.md로 교체, @noble 2.4.0 고정 | 완료 (테스트 64개·벡터 그대로 통과) |
| B2 | Keycloak SSO | 대기 (Keycloak 준비 완료 확인됨, 시작 가능) |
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

## 메모
- 설치된 주요 버전: next 16.5.1, @noble/curves 2.4.0(고정), @noble/hashes 2.4.0(고정), openid-client 6.9.1, jose 6.3.1, tsx 4.23.15
- tsc 증분 캐시(`tsconfig.tsbuildinfo`)가 남아 있으면 tsconfig 변경이 반영되지 않을 수 있다. 이상하면 캐시 파일을 지운다.
