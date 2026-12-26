// Cloudflare Pages Functions middleware enforcing HTTP Basic Auth behind JUDGE_USER / JUDGE_PASS.
// Zero credentials live in this repo. Configure JUDGE_USER and JUDGE_PASS as encrypted env vars
// in Cloudflare Pages so full team names and per-round 2D replays stay strictly judge-only.

interface Env {
  JUDGE_USER?: string;
  JUDGE_PASS?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
  next: () => Promise<Response>;
}

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

function withSecurityHeaders(headers: Headers): Headers {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  return headers;
}

function appendVaryAuthorization(headers: Headers): void {
  const existing = headers.get("Vary");
  if (!existing || !existing.trim()) {
    headers.set("Vary", "Authorization");
    return;
  }
  const tokens = existing.split(",").map((token) => token.trim().toLowerCase());
  if (tokens.includes("*") || tokens.includes("authorization")) {
    return;
  }
  headers.set("Vary", `${existing}, Authorization`);
}

function unauthorized(isHead: boolean): Response {
  const headers = withSecurityHeaders(
    new Headers({
      "WWW-Authenticate": 'Basic realm="TELLS Judge Login", charset="UTF-8"',
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8",
      "Vary": "Authorization",
    }),
  );
  return new Response(isHead ? null : "TELLS Judge Preview — Authentication Required", {
    status: 401,
    headers,
  });
}

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

function safeEqual(a: string, b: string): boolean {
  const ab = utf8Encoder.encode(a);
  const bb = utf8Encoder.encode(b);
  const len = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < len; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const isHead = context.request.method.toUpperCase() === "HEAD";
  const expectedUser = context.env.JUDGE_USER;
  const expectedPass = context.env.JUDGE_PASS;

  // Fail closed whenever either judge credential secret is unset or whitespace-only.
  if (!expectedUser?.trim() || !expectedPass?.trim()) {
    return unauthorized(isHead);
  }

  const header = context.request.headers.get("Authorization") ?? "";
  const match = /^Basic[ \t]+([A-Za-z0-9+/]+={0,2})$/i.exec(header.trim());
  if (!match || match[1].length > 4096) {
    return unauthorized(isHead);
  }

  let decoded = "";
  try {
    const bin = atob(match[1]);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    decoded = utf8Decoder.decode(bytes);
  } catch {
    return unauthorized(isHead);
  }

  const sep = decoded.indexOf(":");
  if (sep < 0) return unauthorized(isHead);
  const user = decoded.slice(0, sep);
  const pass = decoded.slice(sep + 1);

  const userOk = safeEqual(user, expectedUser);
  const passOk = safeEqual(pass, expectedPass);
  if (!userOk || !passOk) {
    return unauthorized(isHead);
  }

  const res = await context.next();
  // Prevent shared CDN/proxy caching of judge-protected assets or JSON data.
  const headers = withSecurityHeaders(new Headers(res.headers));
  headers.set("Cache-Control", "private, no-store");
  appendVaryAuthorization(headers);
  const dropBody = isHead || res.status === 204 || res.status === 205 || res.status === 304;
  if (dropBody) {
    void res.body?.cancel?.().catch(() => {});
  }
  const body = dropBody ? null : res.body;
  return new Response(body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}
