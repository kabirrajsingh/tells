import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { onRequest } from "../functions/_middleware.ts";

async function invoke({ env = {}, auth, nextResponse } = {}) {
  let nextCalls = 0;
  const headers = new Headers();
  if (auth !== undefined) headers.set("Authorization", auth);
  const request = new Request("https://tells.example.com/data/index.json", { headers });
  const res = await onRequest({
    request,
    env,
    next: async () => {
      nextCalls += 1;
      return (
        nextResponse ??
        new Response("secret-payload", {
          status: 200,
          headers: { "Cache-Control": "public, max-age=3600" },
        })
      );
    },
  });
  return { res, nextCalls, body: await res.text() };
}

function assertSecurityHeaders(res, label) {
  assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff", `${label}: expected nosniff`);
  assert.equal(res.headers.get("X-Frame-Options"), "DENY", `${label}: expected X-Frame-Options DENY`);
  assert.equal(res.headers.get("Referrer-Policy"), "no-referrer", `${label}: expected Referrer-Policy no-referrer`);
  assert.equal(res.headers.get("X-Robots-Tag"), "noindex, nofollow", `${label}: expected X-Robots-Tag noindex, nofollow`);
}

function assertUnauthorized(result, label) {
  assert.equal(result.res.status, 401, `${label}: expected 401`);
  assert.match(
    result.res.headers.get("WWW-Authenticate") ?? "",
    /Basic realm="TELLS Judge Login"/,
    `${label}: missing Basic realm header`,
  );
  assert.equal(result.res.headers.get("Cache-Control"), "no-store", `${label}: expected no-store`);
  assertSecurityHeaders(result.res, label);
  assert.equal(result.nextCalls, 0, `${label}: next() must not be called`);
}

describe("Cloudflare judge auth middleware", () => {
  it("fails closed when JUDGE_USER or JUDGE_PASS is missing or empty", async () => {
    const envs = [
      ["no env", {}],
      ["missing user", { JUDGE_PASS: "secret" }],
      ["missing pass", { JUDGE_USER: "judge" }],
      ["empty user", { JUDGE_USER: "", JUDGE_PASS: "secret" }],
      ["empty pass", { JUDGE_USER: "judge", JUDGE_PASS: "" }],
      ["both empty", { JUDGE_USER: "", JUDGE_PASS: "" }],
    ];
    const validAuth = `Basic ${btoa("judge:secret")}`;
    for (const [label, env] of envs) {
      const result = await invoke({ env, auth: validAuth });
      assertUnauthorized(result, label);
    }
  });

  it("rejects missing, malformed, or wrong Authorization headers", async () => {
    const env = { JUDGE_USER: "judge", JUDGE_PASS: "secret" };
    const cases = [
      ["missing header", undefined],
      ["non-Basic scheme", "Bearer abc"],
      ["invalid base64", "Basic !!!"],
      ["missing colon", "Basic YWJj"],
      ["wrong user", `Basic ${btoa("other:secret")}`],
      ["wrong pass", `Basic ${btoa("judge:wrong")}`],
      ["short prefix pass", `Basic ${btoa("judge:sec")}`],
      ["extended pass", `Basic ${btoa("judge:secret2")}`],
      ["short prefix user", `Basic ${btoa("jud:secret")}`],
    ];
    for (const [label, auth] of cases) {
      const result = await invoke({ env, auth });
      assertUnauthorized(result, label);
    }
  });

  it("allows valid Basic Auth once and forces private, no-store caching", async () => {
    const env = { JUDGE_USER: "judge", JUDGE_PASS: "secret" };
    const result = await invoke({
      env,
      auth: `Basic ${btoa("judge:secret")}`,
      nextResponse: new Response("judge-data", {
        status: 200,
        statusText: "OK",
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=3600",
        },
      }),
    });
    assert.equal(result.res.status, 200);
    assert.equal(result.res.statusText, "OK");
    assert.equal(result.nextCalls, 1);
    assert.equal(result.body, "judge-data");
    assert.equal(result.res.headers.get("Content-Type"), "application/json");
    assert.equal(result.res.headers.get("Cache-Control"), "private, no-store");
    assertSecurityHeaders(result.res, "valid auth");
  });
});
