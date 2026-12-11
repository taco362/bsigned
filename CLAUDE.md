@AGENTS.md

# b-signed (사이트 B)

LP 공동 감정 플랫폼. 화면에 보이는 서비스 이름도 **b-signed**다("B-SIDE 감정소"는 쓰지 않는다).
사이트 A("B-SIDE" LP 중고거래, `..\b-side`)와 독립된 웹 서비스다. **A 기준이 우선이다.**
암호학 과제(기한 2026-12-13 23:59)이며 **Keycloak SSO**와 **BLS12-381 집계 서명**이 실제로 동작·시연되는 것이 최우선이다.

- 전체 지시문: [docs/spec.md](docs/spec.md) — A의 `..\b-side\docs\site-b-brief.md` 복사본 + B 부록. 작업 전에 해당 장과 부록을 읽는다
- 진행 상태: [docs/progress.md](docs/progress.md) — 단계가 끝날 때마다 갱신한다

## 반드시 지킬 규칙
1. 설명, 커밋 메시지, 문서, UI 문구는 한국어로 쓴다.
2. `..\b-side`(사이트 A)는 읽기만 한다. 절대 수정하지 않는다.
3. A·Keycloak과의 연동 규약(주소, Client ID `bside-appraisal`, 쿠키 이름, API 형식, 서명 메시지 형식 v1, 인증서 형식)은 바꾸기 전에 사용자에게 먼저 알린다.
4. Next.js 16: 코드 작성 전 `node_modules/next/dist/docs/`의 해당 문서를 읽는다. AGENTS.md는 수정하지 않는다.
5. 단계(B1~B6) 순서로 진행하고, 단계마다 테스트 후 변경 파일·테스트 결과·미완성 사항을 보고한다. 실패를 숨기지 않는다.
6. 비밀값을 코드에 넣지 않는다. `.env.example`에는 이름만, `.env.local`은 읽지 않는다.
7. 암호 알고리즘을 직접 구현하지 않는다. `@noble/curves`, `@noble/hashes`, WebCrypto만 쓴다.
8. `lib/appraisal-protocol/`은 `@noble/*` 외에 아무것도 import하지 않는다(A가 그대로 복사해 쓴다).
9. 서버 전용 코드는 `lib/server/*`에 두고 `import "server-only"`. 권한은 `requireSession()`/`requireRole()`로 서버에서 검증한다.
10. 감정사 개인키 평문은 어디에도 저장·전송·로그하지 않는다.
11. `@noble/curves`·`@noble/hashes`는 `2.4.0`으로 정확히 고정한다(A와 같은 버전). 혼자 올리지 않는다.
12. 역할(`realm_access.roles`)은 Access 토큰에서 읽는다(ID 토큰에는 없음).

## 명령
- `npm test` — `tsx --test "tests/**/*.test.ts"` (node:test)
- `npm run lint`, `npm run build`
- `npm run vectors` — 테스트 벡터 재생성(프로토콜을 의도적으로 바꿀 때만)
- 개발 서버: `next dev -p 3001`(0.0.0.0 바인딩, Docker의 back-channel 수신용) → 브라우저는 `http://appraisal.localhost:3001`
