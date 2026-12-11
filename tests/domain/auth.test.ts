import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hasRole, readRealmRoles, readWalletClaim, safeReturnTo, shortAddress } from "../../lib/domain/auth";

describe("safeReturnTo (오픈 리다이렉트 방지)", () => {
  it("같은 사이트 상대 경로는 그대로", () => {
    assert.equal(safeReturnTo("/requests/abc?x=1"), "/requests/abc?x=1");
    assert.equal(safeReturnTo("/"), "/");
  });
  it("외부 주소·프로토콜 상대 주소·역슬래시·제어 문자는 기본 경로로", () => {
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "evil.com", "/a\nb", "javascript:alert(1)", "", null, 1]) {
      assert.equal(safeReturnTo(bad), "/", String(bad));
    }
  });
  it("너무 긴 값은 기본 경로로", () => {
    assert.equal(safeReturnTo("/" + "a".repeat(600)), "/");
  });
});

describe("토큰 클레임 읽기", () => {
  it("realm_access.roles에서 알려진 역할만 고른다", () => {
    const claims = { realm_access: { roles: ["appraiser", "offline_access", "member", "default-roles-bside"] } };
    assert.deepEqual(readRealmRoles(claims), ["member", "appraiser"]);
  });
  it("역할 정보가 없거나 형식이 틀리면 빈 배열 (ID 토큰에는 역할이 없다)", () => {
    assert.deepEqual(readRealmRoles({ sub: "x" }), []);
    assert.deepEqual(readRealmRoles({ realm_access: { roles: "member" } }), []);
    assert.deepEqual(readRealmRoles(null), []);
  });
  it("hasRole", () => {
    assert.equal(hasRole({ roles: ["member"] }, "member"), true);
    assert.equal(hasRole({ roles: ["member"] }, "appraisal-admin"), false);
  });
  it("지갑 주소는 형식이 맞으면 소문자, 아니면 null (미연동)", () => {
    assert.equal(readWalletClaim("0xABCDEF0123456789abcdef0123456789ABCDEF01"), "0xabcdef0123456789abcdef0123456789abcdef01");
    assert.equal(readWalletClaim(undefined), null);
    assert.equal(readWalletClaim("0x1234"), null);
  });
  it("주소 축약", () => {
    assert.equal(shortAddress("0xabcdef0123456789abcdef0123456789abcdef01"), "0xabcd…ef01");
  });
});
