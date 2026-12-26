import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { onRequest } from "../functions/_middleware.ts";

async function invoke({ env = {}, auth, method = "GET", nextResponse } = {}) {
  let nextCalls = 0;
  const headers = new Headers();
  if (auth !== undefined) headers.set("Authorization", auth);
  const request = new Request("https://tells.example.com/data/index.json", { method, headers });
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
  const hasNullBody = res.body === null;
  return { res, nextCalls, hasNullBody, body: await res.text() };
}

function assertSecurityHeaders(res, label) {
  assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff", `${label}: expected nosniff`);
  assert.equal(res.headers.get("X-Frame-Options"), "DENY", `${label}: expected X-Frame-Options DENY`);
  assert.equal(res.headers.get("Referrer-Policy"), "no-referrer", `${label}: expected Referrer-Policy no-referrer`);
  assert.equal(res.headers.get("X-Robots-Tag"), "noindex, nofollow", `${label}: expected X-Robots-Tag noindex, nofollow`);
  assert.equal(
    res.headers.get("Strict-Transport-Security"),
    "max-age=31536000; includeSubDomains",
    `${label}: expected Strict-Transport-Security`,
  );
  assert.equal(
    res.headers.get("Permissions-Policy"),
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    `${label}: expected Permissions-Policy`,
  );
  assert.equal(
    res.headers.get("Content-Security-Policy"),
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    `${label}: expected Content-Security-Policy`,
  );
}

function assertUnauthorized(result, label) {
  assert.equal(result.res.status, 401, `${label}: expected 401`);
  assert.match(
    result.res.headers.get("WWW-Authenticate") ?? "",
    /Basic realm="TELLS Judge Login"/,
    `${label}: missing Basic realm header`,
  );
  assert.equal(result.res.headers.get("Cache-Control"), "no-store", `${label}: expected no-store`);
  assert.equal(
    result.res.headers.get("Content-Type"),
    "text/plain; charset=utf-8",
    `${label}: expected text/plain; charset=utf-8`,
  );
  const varyTokens = (result.res.headers.get("Vary") ?? "")
    .split(",")
    .map((v) => v.trim().toLowerCase());
  assert.ok(varyTokens.includes("authorization"), `${label}: expected Vary to include Authorization`);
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
      ["empty Basic credentials", "Basic"],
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

  it("accepts RFC 7617 case-insensitive Basic scheme prefixes", async () => {
    const env = { JUDGE_USER: "judge", JUDGE_PASS: "secret" };
    const token = btoa("judge:secret");
    for (const scheme of ["basic", "BASIC"]) {
      const result = await invoke({
        env,
        auth: `${scheme} ${token}`,
      });
      assert.equal(result.res.status, 200, `${scheme}: expected 200`);
      assert.equal(result.nextCalls, 1, `${scheme}: expected next() once`);
      assert.equal(result.body, "secret-payload", `${scheme}: unexpected body`);
      assert.equal(result.res.headers.get("Cache-Control"), "private, no-store", `${scheme}: expected private, no-store`);
      assertSecurityHeaders(result.res, `${scheme} scheme`);
    }
  });

  it("decodes UTF-8 Basic Auth credentials including non-ASCII chars and colons in password", async () => {
    const user = "jüdgé";
    const pass = "päss:wörd:🔐";
    const env = { JUDGE_USER: user, JUDGE_PASS: pass };
    const utf8Bytes = new TextEncoder().encode(`${user}:${pass}`);
    const token = btoa(String.fromCharCode(...utf8Bytes));
    const result = await invoke({ env, auth: `Basic ${token}` });
    assert.equal(result.res.status, 200);
    assert.equal(result.nextCalls, 1);
    assert.equal(result.body, "secret-payload");
    assertSecurityHeaders(result.res, "utf8 creds");
  });

  it("rejects invalid UTF-8 byte sequences in Basic Auth base64", async () => {
    const env = { JUDGE_USER: "judge", JUDGE_PASS: "secret" };
    // 0xff 0xfe is never valid UTF-8
    const token = btoa(String.fromCharCode(0xff, 0xfe, 0x3a, 0x61));
    const result = await invoke({ env, auth: `Basic ${token}` });
    assertUnauthorized(result, "invalid utf8");
  });

  it("passes null body cleanly for 204 and 304 responses with all security headers", async () => {
    const env = { JUDGE_USER: "judge", JUDGE_PASS: "secret" };
    const auth = `Basic ${btoa("judge:secret")}`;
    for (const status of [204, 304]) {
      const result = await invoke({
        env,
        auth,
        nextResponse: new Response(null, { status }),
      });
      assert.equal(result.res.status, status, `${status}: expected status`);
      assert.equal(result.body, "", `${status}: expected empty body`);
      assert.equal(result.res.headers.get("Cache-Control"), "private, no-store");
      assertSecurityHeaders(result.res, `status ${status}`);
    }
  });

  it("fails closed when JUDGE_USER or JUDGE_PASS is whitespace-only", async () => {
    const envs = [
      ["spaces user", { JUDGE_USER: "   ", JUDGE_PASS: "secret" }],
      ["tab-newline user", { JUDGE_USER: "\t\n", JUDGE_PASS: "secret" }],
      ["spaces pass", { JUDGE_USER: "judge", JUDGE_PASS: "   " }],
      ["tab-newline pass", { JUDGE_USER: "judge", JUDGE_PASS: "\t\n" }],
    ];
    for (const [label, env] of envs) {
      const auth = `Basic ${btoa(`${env.JUDGE_USER}:${env.JUDGE_PASS}`)}`;
      const result = await invoke({ env, auth });
      assertUnauthorized(result, label);
    }
  });

  it("returns null body and Vary: Authorization on unauthenticated and authenticated HEAD requests", async () => {
    const env = { JUDGE_USER: "judge", JUDGE_PASS: "secret" };
    const unauth = await invoke({ env, method: "HEAD" });
    assertUnauthorized(unauth, "unauthenticated HEAD");
    assert.equal(unauth.hasNullBody, true, "unauthenticated HEAD: expected null body");
    assert.equal(unauth.body, "", "unauthenticated HEAD: expected empty body text");
    assert.equal(unauth.res.headers.get("Vary"), "Authorization");
    assert.equal(unauth.res.headers.get("Content-Type"), "text/plain; charset=utf-8");

    const auth = await invoke({
      env,
      method: "HEAD",
      auth: `Basic ${btoa("judge:secret")}`,
      nextResponse: new Response("secret-payload", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    });
    assert.equal(auth.res.status, 200);
    assert.equal(auth.nextCalls, 1);
    assert.equal(auth.hasNullBody, true, "authenticated HEAD: expected null body");
    assert.equal(auth.body, "", "authenticated HEAD: expected empty body text");
    assert.equal(auth.res.headers.get("Vary"), "Authorization");
    assert.equal(auth.res.headers.get("Cache-Control"), "private, no-store");
    assertSecurityHeaders(auth.res, "authenticated HEAD");
  });

  it("rejects internal whitespace inside base64 token and oversized Basic tokens", async () => {
    const validToken = btoa("judge:secret");
    const longPass = "x".repeat(3070);
    const oversizedToken = btoa(`judge:${longPass}`);
    assert.ok(oversizedToken.length > 4096, "test setup: expected token > 4096 chars");

    const cases = [
      ["internal space", { JUDGE_USER: "judge", JUDGE_PASS: "secret" }, `Basic ${validToken.slice(0, 4)} ${validToken.slice(4)}`],
      ["internal tab", { JUDGE_USER: "judge", JUDGE_PASS: "secret" }, `Basic ${validToken.slice(0, 4)}\t${validToken.slice(4)}`],
      ["oversized token", { JUDGE_USER: "judge", JUDGE_PASS: longPass }, `Basic ${oversizedToken}`],
    ];
    for (const [label, env, auth] of cases) {
      const result = await invoke({ env, auth });
      assertUnauthorized(result, label);
    }
  });

  it("preserves existing Vary values without duplicating Authorization or modifying wildcard", async () => {
    const env = { JUDGE_USER: "judge", JUDGE_PASS: "secret" };
    const auth = `Basic ${btoa("judge:secret")}`;
    const cases = [
      ["absent Vary", undefined, "Authorization"],
      ["whitespace Vary", "   ", "Authorization"],
      ["existing Accept-Encoding", "Accept-Encoding", "Accept-Encoding, Authorization"],
      ["existing Authorization exact", "Authorization", "Authorization"],
      ["existing Authorization mixed case", "Accept-Encoding, authorization", "Accept-Encoding, authorization"],
      ["wildcard Vary", "*", "*"],
      ["wildcard in list", "Accept-Encoding, *", "Accept-Encoding, *"],
    ];
    for (const [label, varyIn, varyExpected] of cases) {
      const headers = new Headers();
      if (varyIn !== undefined) headers.set("Vary", varyIn);
      const result = await invoke({
        env,
        auth,
        nextResponse: new Response("secret-payload", { status: 200, headers }),
      });
      assert.equal(result.res.status, 200, `${label}: expected 200`);
      assert.equal(result.res.headers.get("Vary"), varyExpected, `${label}: unexpected Vary header`);
    }
  });
});
