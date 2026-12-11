// B3 서비스 흐름: 키 등록·승인 → 신청 → 감정사 3명 서명 → 인증서 발급, 그리고 각 단계의 거부 조건.
// 메모리 DB를 쓰고, ownerOf(RPC)는 가짜 함수로 바꾼다. 실행: npm test (react-server 조건으로 server-only 허용)
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import type { DatabaseSync } from "node:sqlite";
import { generateSecretKey, getPublicKey, popProve, sign, toSignedAt, verifyCertificate, NFT_CONTRACT, CHAIN_ID } from "../../lib/appraisal-protocol";
import { openDb } from "../../lib/server/db";
import { ApiError } from "../../lib/server/errors";
import { approveKey, listKeysOf, registerKey, revokeKey, trustedAppraisers } from "../../lib/server/appraisers";
import { createRequest, getRequest } from "../../lib/server/requests";
import { messageFor, submitAppraisal } from "../../lib/server/appraisals";
import { issueCertificate, listCertificates } from "../../lib/server/certificates";
import { TEST_APPRAISERS, TEST_RESULTS } from "../protocol/fixtures";

const NOW = new Date("2026-12-12T03:00:00Z");
const ADMIN = "admin-sub";
const WALLET = "0x1234567890abcdef1234567890abcdef12345678";
const REQUESTER = "member-sub";
const ownerIsWallet = async () => WALLET;

/** fn이 ApiError(status)를 던지는지 */
async function expectApiError(fn: () => unknown, status: number, pattern?: RegExp) {
  await assert.rejects(
    async () => fn(),
    (e: unknown) => {
      assert.ok(e instanceof ApiError, `ApiError가 아님: ${e}`);
      assert.equal(e.status, status, e.message);
      if (pattern) assert.match(e.message, pattern);
      return true;
    },
  );
}

function registerAndApprove(db: DatabaseSync) {
  for (const a of TEST_APPRAISERS) {
    registerKey(db, { sub: a.appraiserId, name: a.name, publicKey: a.publicKey, pop: a.pop }, NOW);
    approveKey(db, a.appraiserId, ADMIN, NOW);
  }
}

async function newRequest(db: DatabaseSync, tokenId = 7) {
  return createRequest(
    db,
    { chainId: CHAIN_ID, nftContract: NFT_CONTRACT, tokenId, requesterSub: REQUESTER, requesterWallet: WALLET },
    { ownerOf: ownerIsWallet, now: NOW },
  );
}

/** 감정사 i가 자기 역할로 서명한 제출 값 */
function signedInput(db: DatabaseSync, requestId: string, i: number, overrides: Record<string, unknown> = {}) {
  const a = TEST_APPRAISERS[i];
  const request = getRequest(db, requestId)!;
  const signedAt = toSignedAt(NOW);
  const result = TEST_RESULTS[a.role];
  const message = messageFor(request, { role: a.role, appraiserId: a.appraiserId, publicKey: a.publicKey, signedAt, result });
  return { requestId, appraiserSub: a.appraiserId, role: a.role, result, signedAt, signature: sign(message, a.secretKey), ...overrides };
}

describe("감정사 키 등록·승인·폐기", () => {
  it("올바른 키는 pending으로 등록되고, 승인하면 approved", () => {
    const db = openDb(":memory:");
    const a = TEST_APPRAISERS[0];
    assert.equal(registerKey(db, { sub: a.appraiserId, name: a.name, publicKey: a.publicKey, pop: a.pop }, NOW).status, "pending");
    const approved = approveKey(db, a.appraiserId, ADMIN, NOW);
    assert.equal(approved.status, "approved");
    assert.equal(approved.approvedBy, ADMIN);
  });
  it("PoP가 틀리거나 공개키가 잘못되면 400", async () => {
    const db = openDb(":memory:");
    const [a, b] = TEST_APPRAISERS;
    await expectApiError(() => registerKey(db, { sub: "x", name: "x", publicKey: a.publicKey, pop: b.pop }, NOW), 400, /PoP/);
    await expectApiError(() => registerKey(db, { sub: "x", name: "x", publicKey: "c0" + "00".repeat(47), pop: a.pop }, NOW), 400);
    await expectApiError(() => registerKey(db, { sub: "x", name: "x", publicKey: 123, pop: a.pop }, NOW), 400);
  });
  it("같은 공개키 재등록 409, 승인된 키가 있으면 새 등록 409", async () => {
    const db = openDb(":memory:");
    registerAndApprove(db);
    const a = TEST_APPRAISERS[0];
    await expectApiError(() => registerKey(db, { sub: "other", name: "o", publicKey: a.publicKey, pop: a.pop }, NOW), 409);
    const sk = generateSecretKey();
    await expectApiError(() => registerKey(db, { sub: a.appraiserId, name: a.name, publicKey: getPublicKey(sk), pop: popProve(sk) }, NOW), 409, /폐기/);
  });
  it("대기 중인 키는 새 키로 바뀐다", () => {
    const db = openDb(":memory:");
    const [sk1, sk2] = [generateSecretKey(), generateSecretKey()];
    registerKey(db, { sub: "s", name: "n", publicKey: getPublicKey(sk1), pop: popProve(sk1) }, NOW);
    registerKey(db, { sub: "s", name: "n", publicKey: getPublicKey(sk2), pop: popProve(sk2) }, NOW);
    assert.deepEqual(listKeysOf(db, "s").map((k) => k.publicKey), [getPublicKey(sk2)]);
  });
  it("폐기해도 행은 남고, 폐기 후 새 키를 등록할 수 있다", () => {
    const db = openDb(":memory:");
    registerAndApprove(db);
    const a = TEST_APPRAISERS[0];
    revokeKey(db, a.appraiserId, NOW);
    const sk = generateSecretKey();
    registerKey(db, { sub: a.appraiserId, name: a.name, publicKey: getPublicKey(sk), pop: popProve(sk) }, NOW);
    assert.deepEqual(listKeysOf(db, a.appraiserId).map((k) => k.status).sort(), ["pending", "revoked"]);
  });
  it("승인 대기 키가 없으면 승인 404", async () => {
    await expectApiError(() => approveKey(openDb(":memory:"), "nobody", ADMIN, NOW), 404);
  });
});

describe("감정 신청 생성", () => {
  it("고정 체인·컨트랙트, ownerOf가 신청자 지갑이면 open으로 생성", async () => {
    const db = openDb(":memory:");
    const r = await newRequest(db);
    assert.equal(r.status, "open");
    assert.match(r.requestId, /^[0-9a-f-]{36}$/);
  });
  it("컨트랙트 주소 대소문자(체크섬 표기)는 받아서 소문자로 저장", async () => {
    const db = openDb(":memory:");
    const r = await createRequest(
      db,
      { chainId: CHAIN_ID, nftContract: "0xA0e39Cf8fc00b4Bd7C383a38d90801a41f936348", tokenId: 1, requesterSub: REQUESTER, requesterWallet: WALLET },
      { ownerOf: ownerIsWallet, now: NOW },
    );
    assert.equal(r.nftContract, NFT_CONTRACT);
  });
  it("다른 체인·다른 컨트랙트·잘못된 tokenId → 400", async () => {
    const db = openDb(":memory:");
    const base = { chainId: CHAIN_ID, nftContract: NFT_CONTRACT, tokenId: 1, requesterSub: REQUESTER, requesterWallet: WALLET };
    const deps = { ownerOf: ownerIsWallet, now: NOW };
    await expectApiError(() => createRequest(db, { ...base, chainId: 1 }, deps), 400);
    await expectApiError(() => createRequest(db, { ...base, nftContract: "0x" + "1".repeat(40) }, deps), 400);
    await expectApiError(() => createRequest(db, { ...base, tokenId: "7" }, deps), 400);
    await expectApiError(() => createRequest(db, { ...base, tokenId: -1 }, deps), 400);
  });
  it("현재 소유자가 신청자 지갑이 아니면(에스크로 보관 등) 403", async () => {
    const db = openDb(":memory:");
    await expectApiError(
      () =>
        createRequest(
          db,
          { chainId: CHAIN_ID, nftContract: NFT_CONTRACT, tokenId: 7, requesterSub: REQUESTER, requesterWallet: WALLET },
          { ownerOf: async () => "0x" + "e".repeat(40), now: NOW },
        ),
      403,
      /에스크로/,
    );
  });
  it("같은 토큰에 열린 신청이 있으면 409", async () => {
    const db = openDb(":memory:");
    await newRequest(db);
    await expectApiError(() => newRequest(db), 409);
  });
});

describe("감정 서명 제출", () => {
  let db: DatabaseSync;
  let requestId: string;
  before(async () => {
    db = openDb(":memory:");
    registerAndApprove(db);
    requestId = (await newRequest(db)).requestId;
  });

  it("승인된 키가 없는 사람 → 403", async () => {
    const other = openDb(":memory:");
    const id = (await newRequest(other)).requestId;
    await expectApiError(() => submitAppraisal(other, signedInput(other, id, 0), NOW), 403);
  });
  it("결과 스키마 위반 → 400", async () => {
    await expectApiError(() => submitAppraisal(db, signedInput(db, requestId, 0, { result: { firstPress: true } }), NOW), 400);
  });
  it("signedAt이 서버 시각과 5분 넘게 차이 → 400", async () => {
    const late = new Date(NOW.getTime() + 6 * 60 * 1000);
    await expectApiError(() => submitAppraisal(db, signedInput(db, requestId, 0), late), 400, /5분/);
  });
  it("서명한 내용과 제출한 결과가 다르면 → 400", async () => {
    const input = signedInput(db, requestId, 0);
    const tampered = { ...input, result: { ...(input.result as object), opinion: "바꾼 의견" } };
    await expectApiError(() => submitAppraisal(db, tampered, NOW), 400, /서명 검증/);
  });
  it("올바른 서명은 저장된다", () => {
    const saved = submitAppraisal(db, signedInput(db, requestId, 0), NOW);
    assert.equal(saved.role, "release");
    assert.equal(saved.name, TEST_APPRAISERS[0].name);
  });
  it("같은 항목 두 번 → 409, 같은 감정사가 다른 항목 → 409", async () => {
    await expectApiError(() => submitAppraisal(db, signedInput(db, requestId, 0), NOW), 409);
    await expectApiError(() => submitAppraisal(db, signedInput(db, requestId, 0, { role: "cover" }), NOW), 409, /한 항목/);
  });
  it("항목이 모자라면 발급 거부 409", async () => {
    await expectApiError(() => issueCertificate(db, requestId, NOW), 409, /pressing, cover/);
  });
});

describe("인증서 발급", () => {
  it("3명 서명 후 발급 → verifyCertificate 성공, 신청은 issued, 공개 조회에 나온다", async () => {
    const db = openDb(":memory:");
    registerAndApprove(db);
    const { requestId } = await newRequest(db);
    for (const i of [0, 1, 2]) submitAppraisal(db, signedInput(db, requestId, i), NOW);
    const cert = issueCertificate(db, requestId, NOW);
    assert.deepEqual(verifyCertificate(cert, trustedAppraisers(db)), { ok: true });
    assert.equal(getRequest(db, requestId)!.status, "issued");
    assert.equal(getRequest(db, requestId)!.certificateId, cert.certificateId);
    assert.deepEqual(listCertificates(db, { chainId: CHAIN_ID, nftContract: NFT_CONTRACT, tokenId: 7 }), [cert]);
    assert.deepEqual(listCertificates(db, { tokenId: 8 }), []);
    await expectApiError(() => issueCertificate(db, requestId, NOW), 409);

    // 발급 후 키를 폐기해도 과거 인증서는 신뢰 목록(revokedAt 포함)으로 계속 검증된다
    revokeKey(db, TEST_APPRAISERS[0].appraiserId, new Date(NOW.getTime() + 60_000));
    assert.deepEqual(verifyCertificate(cert, trustedAppraisers(db)), { ok: true });
  });
  it("서명 후 키가 폐기되면 발급 거부 409", async () => {
    const db = openDb(":memory:");
    registerAndApprove(db);
    const { requestId } = await newRequest(db);
    for (const i of [0, 1, 2]) submitAppraisal(db, signedInput(db, requestId, i), NOW);
    revokeKey(db, TEST_APPRAISERS[1].appraiserId, NOW);
    await expectApiError(() => issueCertificate(db, requestId, NOW), 409, /승인 상태/);
    assert.equal(getRequest(db, requestId)!.status, "open");
  });
  it("DB의 개별 서명이 변조되면 발급 거부 409", async () => {
    const db = openDb(":memory:");
    registerAndApprove(db);
    const { requestId } = await newRequest(db);
    for (const i of [0, 1, 2]) submitAppraisal(db, signedInput(db, requestId, i), NOW);
    db.prepare("UPDATE appraisals SET result_json = replace(result_json, 'VG+', 'NM') WHERE role = 'pressing'").run();
    await expectApiError(() => issueCertificate(db, requestId, NOW), 409, /저장된 서명/);
  });
  it("없는 신청 → 404", async () => {
    await expectApiError(() => issueCertificate(openDb(":memory:"), "00000000-0000-4000-8000-000000000000", NOW), 404);
  });
});
