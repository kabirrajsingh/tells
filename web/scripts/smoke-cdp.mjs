#!/usr/bin/env node
/**
 * Zero-dependency headless Chrome CDP end-to-end smoke check for TELLS static export (`web/out`).
 * Uses Node 22+ built-in WebSocket, fetch, http, fs, path, os, child_process, and url modules.
 *
 * Run after building:
 *   cd web && npm run build && npm run smoke
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUT_DIR = fileURLToPath(new URL("../out", import.meta.url));
const CSP_HEADER =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".ico": "image/x-icon",
};

const SAFE_COMMON_WORDS = new Set([
  "team",
  "none",
  "play",
  "open",
  "high",
  "edge",
  "site",
  "zone",
  "hold",
  "pick",
  "auto",
  "demo",
  "link",
  "copy",
  "undo",
  "maps",
  "wins",
  "lost",
]);

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function resolveChromeBinary() {
  if (process.env.CHROME_PATH) {
    if (fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
    throw new Error(`CHROME_PATH does not exist: ${process.env.CHROME_PATH}`);
  }

  const fixedCandidates =
    process.platform === "darwin"
      ? [
          "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
          "/Applications/Chromium.app/Contents/MacOS/Chromium",
        ]
      : ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome"];

  for (const candidate of fixedCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  const pathDirs = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  const binNames = ["chromium", "chromium-browser", "google-chrome"];
  for (const dir of pathDirs) {
    for (const bin of binNames) {
      const full = path.join(dir, bin);
      try {
        fs.accessSync(full, fs.constants.X_OK);
        return full;
      } catch {
        // continue searching PATH
      }
    }
  }

  throw new Error(
    "Chrome/Chromium binary not found. Install Google Chrome/Chromium or set CHROME_PATH.",
  );
}

function startStaticServer(rootDir) {
  const rootResolved = path.resolve(rootDir);
  const rootPrefix = rootResolved.endsWith(path.sep) ? rootResolved : rootResolved + path.sep;

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
    let pathname;
    try {
      pathname = decodeURIComponent(reqUrl.pathname);
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Bad Request");
      return;
    }

    const candidate = path.resolve(rootResolved, `.${pathname}`);
    if (candidate !== rootResolved && !candidate.startsWith(rootPrefix)) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }

    let filePath = candidate;
    try {
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, "index.html");
      } else if (!fs.existsSync(filePath) && !path.extname(filePath)) {
        const dirIndex = path.join(filePath, "index.html");
        const htmlFile = `${filePath}.html`;
        if (fs.existsSync(dirIndex)) filePath = dirIndex;
        else if (fs.existsSync(htmlFile)) filePath = htmlFile;
      }
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }
    } catch {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Internal Server Error");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
    const stream = fs.createReadStream(filePath);
    stream.on("error", () => {
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Internal Server Error");
      } else {
        res.destroy();
      }
    });
    stream.once("open", () => {
      if (res.destroyed) {
        stream.destroy();
        return;
      }
      res.writeHead(200, {
        "Content-Type": contentType,
        "Content-Security-Policy": CSP_HEADER,
      });
      stream.pipe(res);
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        reject(new Error("Could not determine HTTP server port."));
        return;
      }
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function buildPrivacyGuard(indexDoc, extraPlayerDocs = []) {
  const mapWords = new Set((indexDoc.maps ?? []).map((m) => String(m.name ?? "").toLowerCase()));
  const agentWords = new Set((indexDoc.placeables ?? []).map((p) => String(p.agent ?? "").toLowerCase()));
  const isCheckable = (raw) => {
    const name = String(raw ?? "").trim();
    if (name.length < 4) return false;
    const lower = name.toLowerCase();
    if (SAFE_COMMON_WORDS.has(lower) || mapWords.has(lower) || agentWords.has(lower)) return false;
    if (lower === "cloud9" || lower === "cloud9 gc") return false;
    return true;
  };
  const teamNames = (indexDoc.teams ?? [])
    .filter((t) => !t.isC9)
    .map((t) => String(t.name ?? "").trim())
    .filter(isCheckable);
  const playerNames = [];
  for (const doc of extraPlayerDocs) {
    if (!doc || doc.isC9) continue;
    for (const pl of doc.players ?? []) {
      const n = String(pl?.name ?? "").trim();
      if (isCheckable(n)) playerNames.push(n);
    }
  }

  const uniqueNames = [...new Set([...teamNames, ...playerNames])];
  const rules = uniqueNames.map((name) => ({
    len: name.length,
    re: new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(name)}(?![\\p{L}\\p{N}])`, "giu"),
  }));

  return {
    checkedCount: rules.length,
    teamCount: new Set(teamNames).size,
    playerCount: new Set(playerNames).size,
    findLeaks(text) {
      if (!text) return { count: 0, lengths: [] };
      const lengths = [];
      let count = 0;
      for (const rule of rules) {
        rule.re.lastIndex = 0;
        if (rule.re.test(text)) {
          count += 1;
          lengths.push(rule.len);
        }
      }
      return { count, lengths };
    },
    redact(text) {
      let out = String(text ?? "");
      for (const rule of rules) {
        rule.re.lastIndex = 0;
        out = out.replace(rule.re, "[REDACTED]");
      }
      return out;
    },
  };
}

function sumRounds(teamRef) {
  return Object.values(teamRef?.maps ?? {}).reduce((acc, n) => acc + Number(n || 0), 0);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForDevToolsPort(userDataDir, chromeProc, timeoutMs = 15000) {
  const portFile = path.join(userDataDir, "DevToolsActivePort");
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (chromeProc.exitCode !== null) {
      throw new Error(`Chrome exited early with code ${chromeProc.exitCode}`);
    }
    if (fs.existsSync(portFile)) {
      const firstLine = fs.readFileSync(portFile, "utf8").split(/\r?\n/)[0]?.trim();
      const port = Number(firstLine);
      if (Number.isInteger(port) && port > 0) return port;
    }
    await sleep(100);
  }
  throw new Error("Timed out waiting for Chrome DevToolsActivePort.");
}

async function waitForPageTargetWsUrl(debugPort, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  const listUrl = `http://127.0.0.1:${debugPort}/json/list`;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(listUrl);
      if (res.ok) {
        const targets = await res.json();
        const page = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {
      // retry until Chrome finishes booting the HTTP endpoint
    }
    await sleep(100);
  }
  throw new Error("Timed out waiting for Chrome /json/list page target.");
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.handlers = new Map();
    this.opened = new Promise((resolve, reject) => {
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onError = (err) => {
        cleanup();
        reject(err instanceof Error ? err : new Error("CDP WebSocket connection failed"));
      };
      const cleanup = () => {
        this.ws.removeEventListener("open", onOpen);
        this.ws.removeEventListener("error", onError);
      };
      this.ws.addEventListener("open", onOpen);
      this.ws.addEventListener("error", onError);
    });

    this.ws.addEventListener("message", (event) => {
      const raw = typeof event.data === "string" ? event.data : String(event.data);
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (msg.id != null) {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.error) {
          entry.reject(new Error(msg.error.message ?? JSON.stringify(msg.error)));
        } else {
          entry.resolve(msg.result);
        }
        return;
      }
      if (msg.method) {
        const list = this.handlers.get(msg.method);
        if (list) {
          for (const fn of list) fn(msg.params ?? {});
        }
      }
    });

    this.ws.addEventListener("close", () => {
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error("CDP WebSocket closed"));
      }
      this.pending.clear();
    });
  }

  on(method, fn) {
    const list = this.handlers.get(method) ?? [];
    list.push(fn);
    this.handlers.set(method, list);
  }

  async send(method, params = {}, timeoutMs = 15000) {
    await this.opened;
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout after ${timeoutMs}ms: ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  async eval(expression, timeoutMs = 15000) {
    const res = await this.send(
      "Runtime.evaluate",
      { expression, returnByValue: true, awaitPromise: true },
      timeoutMs,
    );
    if (res.exceptionDetails) {
      const desc =
        res.exceptionDetails.exception?.description ??
        res.exceptionDetails.text ??
        "Runtime.evaluate exception";
      throw new Error(desc);
    }
    return res.result?.value;
  }

  close() {
    if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
      this.ws.close();
    }
  }
}

async function stopChrome(chromeProc) {
  if (!chromeProc || chromeProc.exitCode !== null) return;
  chromeProc.kill("SIGTERM");
  const exited = await Promise.race([
    new Promise((resolve) => chromeProc.once("exit", () => resolve(true))),
    sleep(2000).then(() => false),
  ]);
  if (!exited && chromeProc.exitCode === null) {
    chromeProc.kill("SIGKILL");
    await Promise.race([
      new Promise((resolve) => chromeProc.once("exit", () => resolve(true))),
      sleep(1000),
    ]);
  }
}

async function removeTempDir(dir) {
  for (let i = 0; i < 4; i++) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      return;
    } catch {
      await sleep(150);
    }
  }
}

let activePrivacy = null;

async function main() {
  if (typeof WebSocket !== "function") {
    console.error("[FAIL] Global WebSocket is unavailable. Use Node 22+ to run smoke-cdp.mjs.");
    process.exit(1);
  }

  if (!fs.existsSync(OUT_DIR) || !fs.existsSync(path.join(OUT_DIR, "index.html"))) {
    console.error(`[FAIL] Static build not found at ${OUT_DIR}. Run npm run build first.`);
    process.exit(1);
  }

  const indexPath = path.join(OUT_DIR, "data", "index.json");
  if (!fs.existsSync(indexPath)) {
    console.error(`[FAIL] Missing ${indexPath}. Run the pipeline and npm run build first.`);
    process.exit(1);
  }

  const indexDoc = JSON.parse(fs.readFileSync(indexPath, "utf8"));

  const oppTeams = (indexDoc.teams ?? []).filter((t) => t.c9gcOpponent);
  const defaultTeam =
    [...oppTeams].sort((a, b) => sumRounds(b) - sumRounds(a))[0] ?? indexDoc.teams[0];
  const defaultTeamId = defaultTeam?.id ?? "";
  const defaultTeamDocPath = path.join(OUT_DIR, "data", "teams", `${defaultTeamId}.json`);
  const defaultTeamDoc = fs.existsSync(defaultTeamDocPath)
    ? JSON.parse(fs.readFileSync(defaultTeamDocPath, "utf8"))
    : null;
  const defaultMapName = defaultTeamDoc
    ? Object.entries(defaultTeamDoc.maps ?? {}).sort(
        (a, b) => (b[1].evidence?.all?.rounds ?? 0) - (a[1].evidence?.all?.rounds ?? 0),
      )[0]?.[0] ?? null
    : null;
  const defaultMapDoc =
    defaultTeamDoc && defaultMapName ? defaultTeamDoc.maps?.[defaultMapName] ?? null : null;
  const hasDefKills = (defaultMapDoc?.op?.sides?.defender?.kills?.length ?? 0) > 0;
  const hasTells = (defaultMapDoc?.tells?.tells?.length ?? 0) > 0;
  const hasReplayCard = (defaultMapDoc?.cards ?? []).some((c) => Boolean(c.replayId));

  const nonC9Others = (indexDoc.teams ?? []).filter((t) => !t.isC9 && t.id !== defaultTeamId);
  const sharedMapCount = (t) =>
    Object.keys(t.maps ?? {}).filter((m) => Object.prototype.hasOwnProperty.call(defaultTeam?.maps ?? {}, m))
      .length;
  const prepCompareTeam =
    nonC9Others.find((t) => sharedMapCount(t) >= 7) ??
    nonC9Others.find((t) => sharedMapCount(t) >= 3) ??
    nonC9Others[0] ??
    null;
  const prepCmpId = prepCompareTeam?.id ?? "";
  const prepCompareDocPath = prepCmpId
    ? path.join(OUT_DIR, "data", "teams", `${prepCmpId}.json`)
    : "";
  const prepCompareDoc =
    prepCompareDocPath && fs.existsSync(prepCompareDocPath)
      ? JSON.parse(fs.readFileSync(prepCompareDocPath, "utf8"))
      : null;
  const privacy = buildPrivacyGuard(indexDoc, [defaultTeamDoc, prepCompareDoc]);
  activePrivacy = privacy;

  let chromePath;
  try {
    chromePath = resolveChromeBinary();
  } catch (err) {
    console.error(`[FAIL] ${err.message}`);
    process.exit(1);
  }

  let server;
  let chromeProc;
  let cdp;
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "tells-smoke-cdp-"));

  let failures = 0;
  let totalPrivacyLeaks = 0;
  let privacyScopesChecked = 0;

  const pass = (label, detail = "") => {
    console.log(`[PASS] ${label}${detail ? ` — ${detail}` : ""}`);
  };
  const fail = (label, detail = "") => {
    failures += 1;
    console.error(`[FAIL] ${label}${detail ? ` — ${detail}` : ""}`);
  };

  const exportSlug = (raw) =>
    String(raw ?? "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "tells";
  const alphaLabel = (i) => {
    let s = "";
    let n = i + 1;
    while (n > 0) {
      const r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  };
  let defaultTeamAlias = "Opponent";
  {
    let n = 0;
    for (const t of indexDoc.teams ?? []) {
      if (t.isC9) continue;
      const alias = `Opponent ${alphaLabel(n)}`;
      n += 1;
      if (t.id === defaultTeamId) {
        defaultTeamAlias = alias;
        break;
      }
    }
  }
  const expectedDefaultExport = `tells-${exportSlug(defaultTeamAlias)}-${exportSlug(defaultMapName ?? "map")}-utility-defence.png`;

  let cleanupPromise = null;
  let signalHandled = false;
  const cleanup = () => {
    if (cleanupPromise) return cleanupPromise;
    cleanupPromise = (async () => {
      if (cdp) {
        try {
          await Promise.race([cdp.send("Browser.close"), sleep(800)]);
        } catch {
          // ignore close races
        }
        cdp.close();
        cdp = null;
      }
      await stopChrome(chromeProc);
      chromeProc = null;
      if (server) {
        server.closeAllConnections?.();
        await new Promise((resolve) => server.close(() => resolve()));
        server = null;
      }
      await removeTempDir(userDataDir);
    })();
    return cleanupPromise;
  };

  const onSignal = (sig) => {
    if (signalHandled) return;
    signalHandled = true;
    cleanup().finally(() => process.exit(sig === "SIGINT" ? 130 : 143));
  };
  process.on("SIGINT", () => onSignal("SIGINT"));
  process.on("SIGTERM", () => onSignal("SIGTERM"));

  try {
    const started = await startStaticServer(OUT_DIR);
    server = started.server;
    const baseUrl = started.baseUrl;

    const chromeArgs = [
      "--headless=new",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--no-first-run",
      "--no-default-browser-check",
      "--mute-audio",
      "--window-size=1440,900",
      "--remote-debugging-port=0",
      `--user-data-dir=${userDataDir}`,
    ];
    if (process.env.CI === "true" || process.platform !== "darwin") {
      chromeArgs.push("--no-sandbox");
    }
    chromeArgs.push("about:blank");

    chromeProc = spawn(chromePath, chromeArgs, {
      stdio: ["ignore", "ignore", "pipe"],
    });
    // Drain stderr so Chrome cannot block on a full pipe buffer.
    chromeProc.stderr?.resume();

    const debugPort = await waitForDevToolsPort(userDataDir, chromeProc);
    const wsUrl = await waitForPageTargetWsUrl(debugPort);
    cdp = new CdpClient(wsUrl);

    let bucket = {
      consoleErrors: [],
      reactWarnings: [],
      exceptions: [],
      httpErrors: [],
      networkFailures: [],
    };
    const requestUrls = new Map();
    const resetBucket = () => {
      bucket = {
        consoleErrors: [],
        reactWarnings: [],
        exceptions: [],
        httpErrors: [],
        networkFailures: [],
      };
      requestUrls.clear();
    };

    const reactWarnRe =
      /\b(Warning:|React|Hydration|Invalid DOM|Each child in a list|cannot appear as a descendant|unrecognized in this browser|Minified React error|Uncaught)\b/i;

    cdp.on("Runtime.consoleAPICalled", (params) => {
      const text = (params.args ?? [])
        .map((a) => (a.value !== undefined ? String(a.value) : a.description ?? a.type ?? ""))
        .join(" ");
      const safe = privacy.redact(text).slice(0, 220);
      if (params.type === "error") {
        bucket.consoleErrors.push(safe);
      }
      if ((params.type === "warning" || params.type === "error") && reactWarnRe.test(text)) {
        bucket.reactWarnings.push(safe);
      }
    });

    cdp.on("Runtime.exceptionThrown", (params) => {
      const d = params.exceptionDetails ?? {};
      const text = d.exception?.description ?? d.text ?? "Uncaught exception";
      bucket.exceptions.push(privacy.redact(text).slice(0, 220));
    });

    cdp.on("Log.entryAdded", (params) => {
      const entry = params.entry ?? {};
      if (entry.level === "error") {
        const entryUrl = String(entry.url ?? "");
        if (entryUrl.endsWith("/favicon.ico")) return;
        const msg = privacy.redact(String(entry.text ?? "")).slice(0, 220);
        if (/status of 404/i.test(msg) && /favicon\.ico/i.test(entryUrl)) return;
        bucket.consoleErrors.push(`log:${msg}`);
      }
    });

    cdp.on("Network.requestWillBeSent", (params) => {
      if (params.requestId && params.request?.url) {
        requestUrls.set(params.requestId, params.request.url);
      }
    });

    cdp.on("Network.responseReceived", (params) => {
      const url = String(params.response?.url ?? "");
      const status = Number(params.response?.status ?? 0);
      if (!url.startsWith(baseUrl) || status < 400) return;
      const relPath = url.slice(baseUrl.length).split("?")[0];
      if (relPath === "/favicon.ico") return;
      bucket.httpErrors.push(`${status} ${relPath}`);
    });

    cdp.on("Network.loadingFailed", (params) => {
      if (params.canceled) return;
      const url = requestUrls.get(params.requestId) ?? "";
      if (!url.startsWith(baseUrl)) return;
      const relPath = url.slice(baseUrl.length).split("?")[0];
      if (relPath === "/favicon.ico") return;
      bucket.networkFailures.push(`${params.errorText || "load_failed"} ${relPath}`);
    });

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Network.enable");

    // Stub clipboard writes so headless permissions never falsely fail copy flows.
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `
        (() => {
          window.__lastClipboardText = null;
          Object.defineProperty(navigator, "clipboard", {
            configurable: true,
            value: {
              writeText: async (text) => {
                window.__lastClipboardText = String(text ?? "");
              },
            },
          });
        })();
      `,
    });

    const waitFor = async (expression, timeoutMs = 12000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        try {
          if (await cdp.eval(expression)) return true;
        } catch {
          // page may still be swapping documents
        }
        await sleep(100);
      }
      return false;
    };

    const navigateAndWait = async (route, readyExpr, timeoutMs = 12000) => {
      resetBucket();
      await cdp.send("Page.navigate", { url: `${baseUrl}${route}` });
      const ok = await waitFor(
        `document.readyState === "complete" && (${readyExpr})`,
        timeoutMs,
      );
      if (ok) {
        await cdp.eval(
          "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))",
        );
      }
      return ok;
    };

    const checkBucketAndPrivacy = async (label, checkPrivacy = true) => {
      const issues = [];
      if (bucket.consoleErrors.length) issues.push(`consoleErrors=${bucket.consoleErrors.join(" | ")}`);
      if (bucket.reactWarnings.length) issues.push(`reactWarnings=${bucket.reactWarnings.join(" | ")}`);
      if (bucket.exceptions.length) issues.push(`exceptions=${bucket.exceptions.join(" | ")}`);
      if (bucket.httpErrors.length) issues.push(`httpErrors=${bucket.httpErrors.join(", ")}`);
      if (bucket.networkFailures.length) issues.push(`netFailures=${bucket.networkFailures.join(", ")}`);

      if (checkPrivacy) {
        const surfaceText = await cdp.eval(`
          (() => {
            if (!document.body) return "";
            const parts = [document.title, document.body.innerText];
            for (const opt of document.querySelectorAll("option")) {
              if (opt.textContent) parts.push(opt.textContent);
            }
            for (const el of document.querySelectorAll("[aria-label], [title]")) {
              const a = el.getAttribute("aria-label");
              const t = el.getAttribute("title");
              if (a) parts.push(a);
              if (t) parts.push(t);
            }
            return parts.join("\\n");
          })()
        `);
        const leaks = privacy.findLeaks(surfaceText);
        privacyScopesChecked += 1;
        if (leaks.count > 0) {
          totalPrivacyLeaks += leaks.count;
          issues.push(`privacyLeak=[REDACTED_COUNT=${leaks.count}, lens=${leaks.lengths.join(",")}]`);
        }
      }
      return issues;
    };

    const runViewCheck = async (label, route, readyExpr, assertFn) => {
      const loaded = await navigateAndWait(route, readyExpr);
      if (!loaded) {
        fail(label, `timed out waiting for route ${route}`);
        return;
      }
      const issues = await checkBucketAndPrivacy(label, true);
      if (assertFn) {
        const customIssue = await assertFn();
        if (customIssue) issues.push(customIssue);
      }
      if (issues.length) fail(label, issues.join("; "));
      else pass(label, route);
    };

    // --- 10 Route / View Checks ---
    await runViewCheck(
      "View 1/10: Utility overview",
      "/?demo=1",
      `Boolean(document.querySelector("#panel-utility .evidence"))`,
      async () => {
        const issues = [];
        const ok = await cdp.eval(`
          (() => {
            const txt = document.body.textContent ?? "";
            return !/Loading TELLS/i.test(txt) && Boolean(document.querySelector("#panel-utility .panel"));
          })()
        `);
        if (!ok) {
          issues.push("utility panel did not settle");
        }
        const pageTitle = await cdp.eval(`document.title`);
        if (
          typeof pageTitle !== "string" ||
          !pageTitle.startsWith(defaultTeamAlias) ||
          !pageTitle.includes("TELLS")
        ) {
          issues.push(
            `unexpected View 1 document.title: ${JSON.stringify(privacy.redact(String(pageTitle ?? "")))}`,
          );
        }
        const clicked = await cdp.eval(`
          (() => {
            window.__lastClipboardText = null;
            delete window.__utilCopyBtn;
            const btn = [...document.querySelectorAll("#panel-utility button")].find((b) =>
              /^Copy utility brief$/i.test((b.textContent ?? "").trim()),
            );
            if (!btn) return false;
            window.__utilCopyBtn = btn;
            btn.click();
            return true;
          })()
        `);
        if (!clicked) {
          issues.push("Copy utility brief button not found inside #panel-utility");
        } else {
          try {
            const copiedOk = await waitFor(
              `typeof window.__lastClipboardText === "string" && window.__lastClipboardText.trim().length > 0`,
              3000,
            );
            if (!copiedOk) {
              issues.push(
                "Copy utility brief clipboard stub did not receive non-empty text within 3s",
              );
            } else {
              await waitFor(
                `(window.__utilCopyBtn?.textContent?.trim() ?? "") === "Copied!"`,
                500,
              );
              const btnText = await cdp.eval(
                `window.__utilCopyBtn?.textContent?.trim() ?? ""`,
              );
              const clipText = await cdp.eval(`window.__lastClipboardText ?? ""`);
              if (btnText !== "Copied!") {
                issues.push(
                  `expected Copy utility brief button to read "Copied!", got ${JSON.stringify(privacy.redact(btnText))}`,
                );
              }
              if (!clipText.startsWith(defaultTeamAlias)) {
                issues.push(
                  `Utility brief clipboard text did not start with ${JSON.stringify(defaultTeamAlias)} (len=${clipText.length})`,
                );
              }
              const clipLeaks = privacy.findLeaks(clipText);
              privacyScopesChecked += 1;
              if (clipLeaks.count > 0) {
                totalPrivacyLeaks += clipLeaks.count;
                issues.push(
                  `utilClipboardLeak=[REDACTED_COUNT=${clipLeaks.count}, lens=${clipLeaks.lengths.join(",")}]`,
                );
              }
            }
          } finally {
            await cdp.eval(`delete window.__utilCopyBtn`).catch(() => {});
          }
        }
        return issues.length ? issues.join("; ") : null;
      },
    );

    await runViewCheck(
      "View 2/10: Operator profile",
      "/?demo=1&tab=operator",
      `Boolean(document.querySelector("#panel-operator .op-summary"))`,
      async () => {
        const tc = await cdp.eval(`document.querySelector("#panel-operator")?.textContent ?? ""`);
        const missing = [];
        if (!/opening duels/i.test(tc)) missing.push("Opening duels");
        if (!/op presence/i.test(tc)) missing.push("Op presence");
        if (hasDefKills && !/kill timing/i.test(tc)) missing.push("Kill timing");
        return missing.length ? `missing expected text: ${missing.join(", ")}` : null;
      },
    );

    await runViewCheck(
      "View 3/10: Tells tab",
      "/?demo=1&tab=tells",
      `Boolean(document.querySelector("#panel-tells .panel"))`,
      async () => {
        const tc = await cdp.eval(`document.querySelector("#panel-tells")?.textContent ?? ""`);
        const missing = [];
        if (!/where they hit/i.test(tc)) missing.push("Where they hit");
        if (hasTells && !/copy igl callouts/i.test(tc)) missing.push("Copy IGL callouts");
        return missing.length ? `missing expected text: ${missing.join(", ")}` : null;
      },
    );

    await runViewCheck(
      "View 4/10: tab=antistrat resilience",
      "/?demo=1&tab=antistrat",
      `Boolean(document.querySelector("#main-workspace .evidence"))`,
      async () => {
        const ok = await cdp.eval(
          `Boolean(document.querySelector("#main-workspace .panel") && !document.querySelector("[role='alert']"))`,
        );
        return ok ? null : "workspace failed to render cleanly for tab=antistrat";
      },
    );

    await runViewCheck(
      "View 5/10: Predictability tab",
      "/?demo=1&tab=predict",
      `Boolean(document.querySelector("#panel-predict .pi-scatter"))`,
      async () => {
        const issues = [];
        const baseOk = await cdp.eval(
          `Boolean(document.querySelector("#panel-predict .pi-scatter") && /across maps/i.test(document.querySelector("#panel-predict")?.textContent ?? ""))`,
        );
        if (!baseOk) {
          issues.push("predictability scatter chart or Across maps table missing");
        }
        const clicked = await cdp.eval(`
          (() => {
            window.__lastClipboardText = null;
            delete window.__piCopyBtn;
            const btn = [...document.querySelectorAll("#panel-predict button")].find((b) =>
              /^Copy PI brief$/i.test((b.textContent ?? "").trim()),
            );
            if (!btn) return false;
            window.__piCopyBtn = btn;
            btn.click();
            return true;
          })()
        `);
        if (!clicked) {
          issues.push("Copy PI brief button not found inside #panel-predict");
        } else {
          try {
            const copiedOk = await waitFor(
              `typeof window.__lastClipboardText === "string" && window.__lastClipboardText.trim().length > 0`,
              3000,
            );
            if (!copiedOk) {
              issues.push("Copy PI brief clipboard stub did not receive non-empty text within 3s");
            } else {
              await waitFor(
                `(window.__piCopyBtn?.textContent?.trim() ?? "") === "Copied!"`,
                500,
              );
              const btnText = await cdp.eval(
                `window.__piCopyBtn?.textContent?.trim() ?? ""`,
              );
              const clipText = await cdp.eval(`window.__lastClipboardText ?? ""`);
              if (btnText !== "Copied!") {
                issues.push(
                  `expected Copy PI brief button to read "Copied!", got ${JSON.stringify(privacy.redact(btnText))}`,
                );
              }
              if (!clipText.startsWith(defaultTeamAlias)) {
                issues.push(
                  `PI brief clipboard text did not start with ${JSON.stringify(defaultTeamAlias)} (len=${clipText.length})`,
                );
              }
              const clipLeaks = privacy.findLeaks(clipText);
              privacyScopesChecked += 1;
              if (clipLeaks.count > 0) {
                totalPrivacyLeaks += clipLeaks.count;
                issues.push(
                  `piClipboardLeak=[REDACTED_COUNT=${clipLeaks.count}, lens=${clipLeaks.lengths.join(",")}]`,
                );
              }
            }
          } finally {
            await cdp.eval(`delete window.__piCopyBtn`).catch(() => {});
          }
        }
        return issues.length ? issues.join("; ") : null;
      },
    );

    await runViewCheck(
      "View 6/10: Match Prep + cmp veto board",
      `/?demo=1&tab=prep&cmp=${encodeURIComponent(prepCmpId)}`,
      `Boolean(document.querySelector("#panel-prep .veto-board"))`,
      async () => {
        const res = await cdp.eval(`
          ({
            slots: document.querySelectorAll("#panel-prep .veto-slot").length,
            rows: document.querySelectorAll("#panel-prep .prep-table tbody tr").length,
            h2hChart: Boolean(document.querySelector("#panel-prep .h2h-edge-chart svg")),
            h2hBars: document.querySelectorAll("#panel-prep .h2h-edge-chart .h2h-bar-row").length,
          })
        `);
        if (res.slots < 3 || res.rows < 1 || !res.h2hChart || res.h2hBars < 2) {
          return `unexpected prep state: vetoSlots=${res.slots}, mapRows=${res.rows}, h2hChart=${res.h2hChart}, h2hBars=${res.h2hBars}`;
        }
        return null;
      },
    );

    await runViewCheck(
      "View 7/10: Thrown utility + aim rays",
      "/?demo=1&cat=thrown&rays=1",
      `Boolean(document.querySelector("#panel-utility .evidence"))`,
      async () => {
        const res = await cdp.eval(`
          (() => {
            const thrownBtn = [...document.querySelectorAll("button")].find((b) => /thrown\\s*\\(\\d+\\)/i.test(b.textContent ?? ""));
            const raysLabel = [...document.querySelectorAll("label")].find((l) => /aim rays/i.test(l.textContent ?? ""));
            const raysChecked = Boolean(raysLabel?.querySelector("input")?.checked);
            return {
              href: location.search,
              thrownOn: thrownBtn?.getAttribute("aria-pressed") === "true",
              raysChecked,
            };
          })()
        `);
        if (!res.thrownOn || !res.raysChecked || !res.href.includes("cat=thrown") || !res.href.includes("rays=1")) {
          return `unexpected thrown/rays state: ${JSON.stringify(res)}`;
        }
        return null;
      },
    );

    await runViewCheck(
      "View 8/10: Match Prep veto=auto",
      "/?demo=1&tab=prep&veto=auto",
      `Boolean(document.querySelector("#panel-prep .veto-board .veto-map-btn"))`,
      async () => {
        const res = await cdp.eval(`
          ({
            search: location.search,
            totalSlots: document.querySelectorAll("#panel-prep .veto-slot").length,
            filledSlots: document.querySelectorAll("#panel-prep .veto-slot .veto-map-btn").length,
          })
        `);
        if (!res.search.includes("veto=auto") || res.totalSlots < 3 || res.filledSlots !== res.totalSlots) {
          return `unexpected veto=auto state: ${JSON.stringify(res)}`;
        }
        return null;
      },
    );

    await runViewCheck(
      "View 9/10: Method page",
      "/method?demo=1",
      `Boolean(document.querySelector("h1") && /geometric plausibility summary/i.test(document.body.textContent ?? ""))`,
      async () => {
        const res = await cdp.eval(`({
          hasSummary: /geometric plausibility summary/i.test(document.body.textContent ?? ""),
          hasBackLink: Boolean(document.querySelector("a[href='/?demo=1']")),
          title: document.title,
        })`);
        const issues = [];
        if (!res.hasSummary || !res.hasBackLink) {
          issues.push("missing Geometric Plausibility Summary or ?demo=1 back link");
        }
        if (res.title !== "How TELLS works · TELLS") {
          issues.push(
            `unexpected /method document.title: ${JSON.stringify(privacy.redact(res.title))}`,
          );
        }
        return issues.length ? issues.join("; ") : null;
      },
    );

    await runViewCheck(
      "View 10/10: Label page",
      "/label?demo=1",
      `Boolean(document.querySelector(".label-row input") && document.querySelector("canvas") && document.querySelector("canvas").width > 0)`,
      async () => {
        const res = await cdp.eval(`
          (() => {
            const h1 = document.querySelector("h1")?.textContent ?? "";
            const cv = document.querySelector("canvas");
            return {
              ok: /callout labeller/i.test(h1) && Boolean(cv && cv.width > 0 && cv.height > 0),
              title: document.title,
            };
          })()
        `);
        const issues = [];
        if (!res.ok) {
          issues.push("missing Callout Labeller heading or rendered canvas");
        }
        if (!/^Callout Labeller · .+ · TELLS$/.test(res.title)) {
          issues.push(
            `unexpected /label document.title: ${JSON.stringify(privacy.redact(res.title))}`,
          );
        }
        return issues.length ? issues.join("; ") : null;
      },
    );

    // --- 9 Interactive / Resilience Flows ---

    // Flow 1: 2D demo replay modal open + canvas/controls + Escape close
    {
      const label = "Flow 1/9: 2D demo replay modal & Escape close";
      const loaded = await navigateAndWait(
        "/?demo=1&tab=tells",
        `Boolean(document.querySelector("#panel-tells .panel"))`,
      );
      if (!loaded) {
        fail(label, "could not load /?demo=1&tab=tells");
      } else if (!hasReplayCard) {
        pass(label, "skipped click (no replay card in default fixture)");
      } else {
        const opened = await cdp.eval(`
          (() => {
            const cardBtn = [...document.querySelectorAll(".cards button")].find((b) =>
              /watch 2d demo replay/i.test(b.textContent ?? ""),
            );
            const fallbackBtn = [...document.querySelectorAll("button")].find((b) =>
              /watch 2d demo replay/i.test(b.textContent ?? ""),
            );
            const btn = cardBtn ?? fallbackBtn;
            if (!btn) return false;
            btn.click();
            return true;
          })()
        `);
        if (!opened) {
          fail(label, "Watch 2D demo replay button not found");
        } else {
          const dialogReady = await waitFor(
            `(() => {
              const dlg = document.querySelector("[role='dialog']");
              const cv = dlg?.querySelector("canvas");
              const ctrl = dlg && [...dlg.querySelectorAll("button")].some((b) => /^(Play|Pause)$/i.test((b.textContent ?? "").trim()));
              return Boolean(dlg && cv && cv.width > 0 && cv.height > 0 && ctrl);
            })()`,
            6000,
          );
          if (!dialogReady) {
            fail(label, "replay dialog/canvas/controls did not render");
          } else {
            const overflowLocked = await cdp.eval(`document.body.style.overflow`);
            let replayFrameRes = {
              btnFound: false,
              download: "",
              hrefIsPng: false,
              hrefLength: 0,
              btnText: "",
            };
            try {
              const setup = await cdp.eval(`
                (() => {
                  const dlg = document.querySelector("[role='dialog']");
                  const btn = dlg && [...dlg.querySelectorAll("button")].find((b) =>
                    /^Save frame PNG$/i.test((b.textContent ?? "").trim()),
                  );
                  if (!btn) return { btnFound: false };
                  window.__replayFrameExport = null;
                  window.__replaySaveBtn = btn;
                  window.__replayOrigAnchorClick = HTMLAnchorElement.prototype.click;
                  HTMLAnchorElement.prototype.click = function () {
                    window.__replayFrameExport = {
                      download: this.download ?? "",
                      href: this.href ?? "",
                    };
                  };
                  btn.click();
                  return { btnFound: true };
                })()
              `);
              if (setup?.btnFound) {
                await waitFor(
                  `Boolean(window.__replayFrameExport && window.__replayFrameExport.download)`,
                  3000,
                );
                await waitFor(
                  `(window.__replaySaveBtn?.textContent?.trim() ?? "") === "Saved PNG!"`,
                  500,
                );
                const captured = await cdp.eval(`
                  (() => {
                    const exp = window.__replayFrameExport;
                    const href = typeof exp?.href === "string" ? exp.href : "";
                    return {
                      download: String(exp?.download ?? ""),
                      hrefIsPng: href.startsWith("data:image/png;base64,"),
                      hrefLength: href.length,
                      btnText: (window.__replaySaveBtn?.textContent ?? "").trim(),
                    };
                  })()
                `);
                replayFrameRes = { btnFound: true, ...captured };
              }
            } finally {
              await cdp.eval(`
                (() => {
                  if (typeof window.__replayOrigAnchorClick === "function") {
                    HTMLAnchorElement.prototype.click = window.__replayOrigAnchorClick;
                    delete window.__replayOrigAnchorClick;
                  }
                  delete window.__replayFrameExport;
                  delete window.__replaySaveBtn;
                })()
              `).catch(() => {});
            }

            // Exercise C (cue jump), P (plant jump), and R (restart) replay keyboard shortcuts
            await cdp.send("Input.dispatchKeyEvent", {
              type: "rawKeyDown",
              key: "c",
              code: "KeyC",
              windowsVirtualKeyCode: 67,
              nativeVirtualKeyCode: 67,
            });
            await cdp.send("Input.dispatchKeyEvent", {
              type: "keyUp",
              key: "c",
              code: "KeyC",
              windowsVirtualKeyCode: 67,
              nativeVirtualKeyCode: 67,
            });
            const cueReadoutOk = await waitFor(
              `(() => {
                const dlg = document.querySelector("[role='dialog']");
                const txt = dlg?.querySelector(".t-readout")?.textContent?.trim() ?? "";
                const playPaused = dlg && [...dlg.querySelectorAll("button")].some((b) => /^Play$/i.test((b.textContent ?? "").trim()));
                return Boolean(playPaused && txt && txt !== "Buy");
              })()`,
              3000,
            );
            const cueReadout = cueReadoutOk
              ? await cdp.eval(`
                  (() => {
                    const dlg = document.querySelector("[role='dialog']");
                    const txt = dlg?.querySelector(".t-readout")?.textContent?.trim() ?? "";
                    return { text: txt, num: Number.parseFloat(txt) };
                  })()
                `)
              : { text: "", num: NaN };

            await cdp.send("Input.dispatchKeyEvent", {
              type: "rawKeyDown",
              key: "p",
              code: "KeyP",
              windowsVirtualKeyCode: 80,
              nativeVirtualKeyCode: 80,
            });
            await cdp.send("Input.dispatchKeyEvent", {
              type: "keyUp",
              key: "p",
              code: "KeyP",
              windowsVirtualKeyCode: 80,
              nativeVirtualKeyCode: 80,
            });
            const plantReadoutOk =
              cueReadoutOk && Number.isFinite(cueReadout.num)
                ? await waitFor(
                    `(() => {
                      const dlg = document.querySelector("[role='dialog']");
                      const txt = dlg?.querySelector(".t-readout")?.textContent?.trim() ?? "";
                      const val = Number.parseFloat(txt);
                      return Number.isFinite(val) && val > ${cueReadout.num};
                    })()`,
                    3000,
                  )
                : false;

            await cdp.send("Input.dispatchKeyEvent", {
              type: "rawKeyDown",
              key: "r",
              code: "KeyR",
              windowsVirtualKeyCode: 82,
              nativeVirtualKeyCode: 82,
            });
            await cdp.send("Input.dispatchKeyEvent", {
              type: "keyUp",
              key: "r",
              code: "KeyR",
              windowsVirtualKeyCode: 82,
              nativeVirtualKeyCode: 82,
            });
            const restartOk = await waitFor(
              `(() => {
                const dlg = document.querySelector("[role='dialog']");
                const raw = dlg?.querySelector("input[type='range']")?.value ?? "";
                const val = raw === "" ? NaN : Number(raw);
                return Number.isFinite(val) && val < 5;
              })()`,
              3000,
            );
            const restartState = restartOk
              ? null
              : await cdp.eval(`
                  (() => {
                    const dlg = document.querySelector("[role='dialog']");
                    return {
                      readout: dlg?.querySelector(".t-readout")?.textContent?.trim() ?? "",
                      value: dlg?.querySelector("input[type='range']")?.value ?? "",
                    };
                  })()
                `);

            await cdp.send("Input.dispatchKeyEvent", {
              type: "rawKeyDown",
              key: "Escape",
              code: "Escape",
              windowsVirtualKeyCode: 27,
              nativeVirtualKeyCode: 27,
            });
            await cdp.send("Input.dispatchKeyEvent", {
              type: "keyUp",
              key: "Escape",
              code: "Escape",
              windowsVirtualKeyCode: 27,
              nativeVirtualKeyCode: 27,
            });
            const closed = await waitFor(`!document.querySelector("[role='dialog']")`, 4000);
            const overflowAfter = await cdp.eval(`document.body.style.overflow`);
            const issues = await checkBucketAndPrivacy(label, true);
            if (overflowLocked !== "hidden") issues.push(`body overflow did not lock on open (${JSON.stringify(overflowLocked)})`);
            if (!replayFrameRes.btnFound) {
              issues.push("Save frame PNG button not found in replay dialog");
            } else {
              if (!/^tells-replay-[a-z0-9-]+-example-\d+-(buy|\d+s)\.png$/.test(replayFrameRes.download)) {
                issues.push(
                  `unexpected replay frame filename: ${JSON.stringify(privacy.redact(replayFrameRes.download))}`,
                );
              }
              if (!replayFrameRes.hrefIsPng || replayFrameRes.hrefLength <= 5000) {
                issues.push(
                  `invalid replay frame PNG data URL: isPng=${replayFrameRes.hrefIsPng}, length=${replayFrameRes.hrefLength}`,
                );
              }
              if (replayFrameRes.btnText !== "Saved PNG!") {
                issues.push(
                  `Save frame PNG button text did not become "Saved PNG!" (got ${JSON.stringify(privacy.redact(replayFrameRes.btnText))})`,
                );
              }
              const frameLeaks = privacy.findLeaks(replayFrameRes.download);
              privacyScopesChecked += 1;
              if (frameLeaks.count > 0) {
                totalPrivacyLeaks += frameLeaks.count;
                issues.push(
                  `replayFrameLeak=[REDACTED_COUNT=${frameLeaks.count}, lens=${frameLeaks.lengths.join(",")}]`,
                );
              }
            }
            if (!cueReadoutOk) {
              issues.push("replay shortcut 'c' did not pause and jump past Buy phase");
            } else if (!plantReadoutOk) {
              issues.push(`replay shortcut 'p' did not advance readout past cue (${JSON.stringify(cueReadout.text)})`);
            }
            if (!restartOk) {
              issues.push(`replay shortcut 'r' did not reset scrubber below 5s (${JSON.stringify(restartState)})`);
            }
            if (!closed) issues.push("Escape did not close replay dialog");
            if (overflowAfter !== "") issues.push(`body overflow did not restore after Escape (${JSON.stringify(overflowAfter)})`);
            if (issues.length) fail(label, issues.join("; "));
            else pass(label, `opened, locked overflow, rendered canvas/controls, saved ${replayFrameRes.download} (${replayFrameRes.hrefLength} chars PNG data URL, 0 leaks), C/P/R shortcuts verified, Escape closed & restored`);
          }
        }
      }
    }

    // Flow 2: Operator view summary + Kill timing + shift button toggle + Copy Op brief
    {
      const label = "Flow 2/9: Operator summary, Kill timing, shift toggle & Copy Op brief";
      const loaded = await navigateAndWait(
        "/?demo=1&tab=operator",
        `Boolean(document.querySelector("#panel-operator .op-summary"))`,
      );
      if (!loaded) {
        fail(label, "could not load Operator view");
      } else {
        const res = await cdp.eval(`
          (() => {
            const panel = document.querySelector("#panel-operator");
            const tc = panel?.textContent ?? "";
            const shiftBtn = panel?.querySelector(".op-summary button.op-stat");
            const before = shiftBtn ? shiftBtn.getAttribute("aria-pressed") : null;
            if (shiftBtn) shiftBtn.click();
            return {
              hasPresence: /op presence/i.test(tc),
              hasOpeningDuels: /opening duels/i.test(tc),
              hasKillTiming: /kill timing/i.test(tc),
              hasShiftBtn: Boolean(shiftBtn),
              before,
            };
          })()
        `);
        let toggledOk = true;
        let toggleDetail = "";
        if (res.hasShiftBtn) {
          const expectedAfter = res.before === "true" ? "false" : "true";
          const changed = await waitFor(
            `document.querySelector("#panel-operator .op-summary button.op-stat")?.getAttribute("aria-pressed") === ${JSON.stringify(expectedAfter)}`,
            3000,
          );
          if (!changed) {
            toggledOk = false;
            const actual = await cdp.eval(
              `document.querySelector("#panel-operator .op-summary button.op-stat")?.getAttribute("aria-pressed")`,
            );
            toggleDetail = `shift button aria-pressed did not toggle (${res.before} -> ${actual})`;
          } else {
            await cdp.eval(`document.querySelector("#panel-operator .op-summary button.op-stat")?.click()`);
            const restored = await waitFor(
              `document.querySelector("#panel-operator .op-summary button.op-stat")?.getAttribute("aria-pressed") === ${JSON.stringify(res.before)}`,
              3000,
            );
            if (!restored) {
              toggledOk = false;
              toggleDetail = `shift button aria-pressed did not restore to ${res.before}`;
            }
          }
        }
        const opCopyIssues = [];
        let opCopyLines = 0;
        const clicked = await cdp.eval(`
          (() => {
            window.__lastClipboardText = null;
            delete window.__opCopyBtn;
            const btn = [...document.querySelectorAll("#panel-operator button")].find((b) =>
              /^Copy Op brief$/i.test((b.textContent ?? "").trim()),
            );
            if (!btn) return false;
            window.__opCopyBtn = btn;
            btn.click();
            return true;
          })()
        `);
        if (!clicked) {
          opCopyIssues.push("Copy Op brief button not found inside #panel-operator");
        } else {
          try {
            const copiedOk = await waitFor(
              `typeof window.__lastClipboardText === "string" && window.__lastClipboardText.trim().length > 0`,
              3000,
            );
            if (!copiedOk) {
              opCopyIssues.push("Copy Op brief clipboard stub did not receive non-empty text within 3s");
            } else {
              await waitFor(
                `(window.__opCopyBtn?.textContent?.trim() ?? "") === "Copied!"`,
                500,
              );
              const btnText = await cdp.eval(
                `window.__opCopyBtn?.textContent?.trim() ?? ""`,
              );
              const clipText = await cdp.eval(`window.__lastClipboardText ?? ""`);
              opCopyLines = clipText.trim().split("\n").length;
              if (btnText !== "Copied!") {
                opCopyIssues.push(
                  `expected Copy Op brief button to read "Copied!", got ${JSON.stringify(privacy.redact(btnText))}`,
                );
              }
              if (!clipText.startsWith(defaultTeamAlias)) {
                opCopyIssues.push(
                  `Op brief clipboard text did not start with ${JSON.stringify(defaultTeamAlias)} (len=${clipText.length})`,
                );
              }
              const clipLeaks = privacy.findLeaks(clipText);
              privacyScopesChecked += 1;
              if (clipLeaks.count > 0) {
                totalPrivacyLeaks += clipLeaks.count;
                opCopyIssues.push(
                  `opClipboardLeak=[REDACTED_COUNT=${clipLeaks.count}, lens=${clipLeaks.lengths.join(",")}]`,
                );
              }
            }
          } finally {
            await cdp.eval(`delete window.__opCopyBtn`).catch(() => {});
          }
        }
        const issues = await checkBucketAndPrivacy(label, true);
        if (!res.hasPresence) issues.push("missing Op presence");
        if (!res.hasOpeningDuels) issues.push("missing Opening duels");
        if (hasDefKills && !res.hasKillTiming) issues.push("missing Kill timing");
        if (!toggledOk) issues.push(toggleDetail);
        issues.push(...opCopyIssues);
        if (issues.length) fail(label, issues.join("; "));
        else {
          const shiftDetail = res.hasShiftBtn ? "tiles verified + shift toggled" : "tiles verified (no shift button)";
          pass(label, `${shiftDetail}; copied ${opCopyLines} lines ("Copied!"), 0 leaks`);
        }
      }
    }

    // Flow 3: Tells Copy IGL callouts button + clipboard privacy
    {
      const label = "Flow 3/9: Tells Copy IGL callouts button";
      const loaded = await navigateAndWait(
        "/?demo=1&tab=tells",
        `Boolean(document.querySelector("#panel-tells .panel"))`,
      );
      if (!loaded) {
        fail(label, "could not load Tells view");
      } else if (!hasTells) {
        pass(label, "skipped click (no visible tells in default fixture)");
      } else {
        const clicked = await cdp.eval(`
          (() => {
            window.__lastClipboardText = null;
            const btn = [...document.querySelectorAll("#panel-tells button")].find((b) =>
              /copy igl callouts/i.test(b.textContent ?? ""),
            );
            if (!btn) return false;
            btn.click();
            return true;
          })()
        `);
        if (!clicked) {
          fail(label, "Copy IGL callouts button not found");
        } else {
          const copiedOk = await waitFor(
            `typeof window.__lastClipboardText === "string" && window.__lastClipboardText.trim().length > 0`,
            4000,
          );
          if (copiedOk) {
            await waitFor(
              `(document.querySelector("#panel-tells .copy-tells-btn")?.textContent?.trim() ?? "") === "Copied!"`,
              500,
            );
          }
          const copyBtnState = await cdp.eval(
            `document.querySelector("#panel-tells .copy-tells-btn")?.textContent?.trim() ?? ""`,
          );
          const clipText = await cdp.eval(`window.__lastClipboardText ?? ""`);
          const issues = await checkBucketAndPrivacy(label, true);
          if (!copiedOk) {
            issues.push("clipboard stub did not receive non-empty callout text");
          } else {
            if (copyBtnState !== "Copied!") {
              issues.push(
                `expected Copy button to read "Copied!", got ${JSON.stringify(privacy.redact(copyBtnState))}`,
              );
            }
            if (!clipText.startsWith(defaultTeamAlias)) {
              issues.push(
                `Tells callouts clipboard text did not start with ${JSON.stringify(defaultTeamAlias)} (len=${clipText.length})`,
              );
            }
            const clipLeaks = privacy.findLeaks(clipText);
            privacyScopesChecked += 1;
            if (clipLeaks.count > 0) {
              totalPrivacyLeaks += clipLeaks.count;
              issues.push(`clipboardLeak=[REDACTED_COUNT=${clipLeaks.count}, lens=${clipLeaks.lengths.join(",")}]`);
            }
          }
          if (issues.length) fail(label, issues.join("; "));
          else pass(label, `copied ${clipText.trim().split("\n").length} lines ("Copied!"), 0 leaks`);
        }
      }
    }

    // Flow 4: Veto Simulator Auto-suggest BO3 -> single-click Undo -> Reset & CSV export
    {
      const label = "Flow 4/9: Veto Simulator Auto / Undo / Reset & CSV export";
      const loaded = await navigateAndWait(
        `/?demo=1&tab=prep&cmp=${encodeURIComponent(prepCmpId)}`,
        `Boolean(document.querySelector("#panel-prep .veto-board"))`,
      );
      if (!loaded) {
        fail(label, "could not load Prep Veto Simulator");
      } else {
        const totalSlots = await cdp.eval(
          `document.querySelectorAll("#panel-prep .veto-slot").length`,
        );
        const clickBtn = async (reSource) =>
          cdp.eval(`
            (() => {
              const btn = [...document.querySelectorAll("#panel-prep .veto-actions button")].find((b) =>
                new RegExp(${JSON.stringify(reSource)}, "i").test((b.textContent ?? "").trim()),
              );
              if (!btn || btn.disabled) return false;
              btn.click();
              return true;
            })()
          `);

        const autoClicked = await clickBtn("^Auto-suggest BO3$");
        const autoFilledOk =
          autoClicked &&
          (await waitFor(
            `document.querySelectorAll("#panel-prep .veto-slot .veto-map-btn").length === ${totalSlots}`,
            4000,
          ));
        const expectedAfterUndo = Math.max(0, totalSlots - 2);
        const undoClicked = autoFilledOk && (await clickBtn("^Undo$"));
        const undoOk =
          undoClicked &&
          (await waitFor(
            `(() => {
              const filled = document.querySelectorAll("#panel-prep .veto-slot .veto-map-btn").length;
              const v = new URLSearchParams(location.search).get("veto") ?? "";
              const parts = v && v !== "auto" ? v.split(",").filter(Boolean) : [];
              return filled === ${expectedAfterUndo} && parts.length === ${expectedAfterUndo};
            })()`,
            4000,
          ));
        const resetClicked = undoOk && (await clickBtn("^Reset$"));
        const resetOk =
          resetClicked &&
          (await waitFor(
            `document.querySelectorAll("#panel-prep .veto-slot .veto-map-btn").length === 0 && !new URLSearchParams(location.search).has("veto")`,
            4000,
          ));

        const csvRes = await cdp.eval(`
          (async () => {
            const origClick = HTMLAnchorElement.prototype.click;
            let captured = null;
            let resolveCapture = null;
            const capturedPromise = new Promise((resolve) => {
              resolveCapture = resolve;
            });
            HTMLAnchorElement.prototype.click = function () {
              captured = {
                download: this.download ?? "",
                href: this.href ?? "",
              };
              if (resolveCapture) resolveCapture(captured);
            };
            let btnFound = false;
            try {
              const btn = document.querySelector("button[aria-label='Export map pool as CSV']");
              if (!btn) {
                return { btnFound: false, download: null, href: "" };
              }
              btnFound = true;
              btn.click();
              if (!captured) {
                await Promise.race([
                  capturedPromise,
                  new Promise((resolve) => setTimeout(resolve, 1500)),
                ]);
              }
            } finally {
              HTMLAnchorElement.prototype.click = origClick;
            }
            return {
              btnFound,
              download: captured?.download ?? null,
              href: typeof captured?.href === "string" ? captured.href : "",
            };
          })()
        `);

        const expectedCsvHeader =
          "Map,Rounds,Matches,ATK_WR_Pct,ATK_Wins,ATK_Rounds,DEF_WR_Pct,DEF_Wins,DEF_Rounds,ATK_PI,DEF_PI,Top_Agents,Compare_Team,Compare_WR_Pct,Compare_Wins,Compare_Rounds,Edge_PP,Veto_Lean,Low_Sample";
        const csvPrefix = "data:text/csv;charset=utf-8,";
        const issues = await checkBucketAndPrivacy(label, true);
        if (!autoFilledOk) issues.push(`Auto-suggest BO3 did not fill all ${totalSlots} slots`);
        else if (!undoOk) issues.push(`Single-click Undo did not step back to ${expectedAfterUndo} picks`);
        else if (!resetOk) issues.push("Reset did not clear veto slots and ?veto param");

        let csvLineCount = 0;
        if (!csvRes.btnFound) {
          issues.push("Export map pool as CSV button not found");
        } else {
          const dl = String(csvRes.download ?? "");
          if (!dl.startsWith("tells-") || !dl.endsWith("-map-pool.csv")) {
            issues.push(`unexpected CSV download filename: ${JSON.stringify(privacy.redact(dl))}`);
          }
          if (!csvRes.href.startsWith(csvPrefix)) {
            issues.push("CSV href does not start with data:text/csv;charset=utf-8,");
          } else {
            let decodedCsv = "";
            let decodeOk = false;
            try {
              decodedCsv = decodeURIComponent(csvRes.href.slice(csvPrefix.length));
              decodeOk = true;
            } catch {
              issues.push("CSV data URL failed decodeURIComponent");
            }
            if (decodeOk) {
              const csvLines = decodedCsv.split(/\r?\n/);
              csvLineCount = csvLines.length;
              if (csvLines[0] !== expectedCsvHeader) {
                issues.push("CSV header row did not match expected schema");
              }
              if (csvLines.length < 4) {
                issues.push(`CSV expected >= 4 lines (header + >= 3 map rows), got ${csvLines.length}`);
              }
              const csvLeaks = privacy.findLeaks([dl, decodedCsv].join(" "));
              privacyScopesChecked += 1;
              if (csvLeaks.count > 0) {
                totalPrivacyLeaks += csvLeaks.count;
                issues.push(`csvLeak=[REDACTED_COUNT=${csvLeaks.count}, lens=${csvLeaks.lengths.join(",")}]`);
              }
            }
          }
        }
        if (issues.length) fail(label, issues.join("; "));
        else pass(label, `${totalSlots} slots filled → undo stepped back 1 (${expectedAfterUndo} picks) → reset cleared; CSV exported (${csvRes.download}, ${csvLineCount} lines, 0 leaks)`);
      }
    }

    // Flow 5: Invalid URL resilience
    {
      const label = "Flow 5/9: Invalid URL resilience";
      const badRoute = "/?demo=1&team=does-not-exist&map=no-such-map&zone=999";
      const loaded = await navigateAndWait(
        badRoute,
        `Boolean(document.querySelector("[role='alert']") || document.querySelector("#panel-utility .evidence"))`,
      );
      if (!loaded) {
        fail(label, "stuck loading or crashed on invalid URL");
      } else {
        const stuckLoading = await cdp.eval(`/Loading TELLS/i.test(document.body.textContent ?? "")`);
        const issues = await checkBucketAndPrivacy(label, true);
        if (stuckLoading) issues.push("stuck on Loading TELLS…");
        if (issues.length) fail(label, issues.join("; "));
        else pass(label, "rendered graceful fallback/alert with zero crashes");
      }
    }

    // Flow 6: Tactical map PNG export + filename/data-URL + privacy guard
    {
      const label = "Flow 6/9: Map PNG export";
      const loaded = await navigateAndWait(
        "/?demo=1",
        `Boolean(document.querySelector("#panel-utility .evidence") && document.querySelector("canvas") && document.querySelector("canvas").width > 0 && document.querySelector("button[aria-label='Export tactical map as PNG']"))`,
      );
      if (!loaded) {
        fail(label, "could not load /?demo=1 with map and Export tactical map as PNG button");
      } else {
        const res = await cdp.eval(`
          (async () => {
            const origClick = HTMLAnchorElement.prototype.click;
            let captured = null;
            let resolveCapture = null;
            const capturedPromise = new Promise((resolve) => {
              resolveCapture = resolve;
            });
            HTMLAnchorElement.prototype.click = function () {
              captured = {
                download: this.download ?? "",
                href: this.href ?? "",
              };
              if (resolveCapture) resolveCapture(captured);
            };
            let btnFound = false;
            let btnText = "";
            try {
              const btn = document.querySelector("button[aria-label='Export tactical map as PNG']");
              if (!btn) {
                return {
                  btnFound: false,
                  btnText: "",
                  statusText: "",
                  download: null,
                  hrefIsPng: false,
                  hrefLength: 0,
                };
              }
              btnFound = true;
              btnText = (btn.textContent ?? "").trim();
              btn.click();
              if (!captured) {
                await Promise.race([
                  capturedPromise,
                  new Promise((resolve) => setTimeout(resolve, 2500)),
                ]);
              }
            } finally {
              HTMLAnchorElement.prototype.click = origClick;
            }
            await new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            );
            const statusText = [...document.querySelectorAll("[role='status'], [aria-live]")]
              .map((el) => (el.textContent ?? "").trim())
              .filter(Boolean)
              .join(" | ");
            const href = typeof captured?.href === "string" ? captured.href : "";
            return {
              btnFound,
              btnText,
              statusText,
              download: captured?.download ?? null,
              hrefIsPng: href.startsWith("data:image/png;base64,"),
              hrefLength: href.length,
            };
          })()
        `);
        const issues = await checkBucketAndPrivacy(label, true);
        if (!res.btnFound) {
          issues.push("Export tactical map as PNG button not found");
        } else {
          const expectedDownload = expectedDefaultExport;
          if (res.download !== expectedDownload) {
            const safeDownload = privacy.redact(String(res.download ?? ""));
            issues.push(`unexpected download filename: ${JSON.stringify(safeDownload)} (expected ${expectedDownload})`);
          }
          if (!res.hrefIsPng || res.hrefLength <= 5000) {
            issues.push(`invalid PNG data URL: isPng=${res.hrefIsPng}, length=${res.hrefLength}`);
          }
          const exportSurfaceText = [res.download ?? "", res.btnText ?? "", res.statusText ?? ""].join(" ");
          const exportLeaks = privacy.findLeaks(exportSurfaceText);
          privacyScopesChecked += 1;
          if (exportLeaks.count > 0) {
            totalPrivacyLeaks += exportLeaks.count;
            issues.push(`exportLeak=[REDACTED_COUNT=${exportLeaks.count}, lens=${exportLeaks.lengths.join(",")}]`);
          }
        }
        if (issues.length) fail(label, issues.join("; "));
        else pass(label, `${res.download} (${res.hrefLength} chars PNG data URL, 0 leaks)`);
      }
    }

    // Flow 7: Keyboard shortcuts (? modal + Escape close + number-key tab switch)
    {
      const label = "Flow 7/9: Keyboard shortcuts (? modal + number-key tab switch)";
      const loaded = await navigateAndWait(
        "/?demo=1",
        `Boolean(document.querySelector("#panel-utility .evidence"))`,
      );
      if (!loaded) {
        fail(label, "could not load /?demo=1 for keyboard shortcuts flow");
      } else {
        await cdp.send("Input.dispatchKeyEvent", {
          type: "keyDown",
          key: "?",
          text: "?",
          code: "Slash",
          modifiers: 8, // Shift
          windowsVirtualKeyCode: 191,
          nativeVirtualKeyCode: 191,
        });
        await cdp.send("Input.dispatchKeyEvent", {
          type: "keyUp",
          key: "?",
          code: "Slash",
          modifiers: 8, // Shift
          windowsVirtualKeyCode: 191,
          nativeVirtualKeyCode: 191,
        });
        const modalOpen = await waitFor(
          `Boolean(document.querySelector("[role='dialog'] #shortcuts-title"))`,
          4000,
        );
        const overflowLocked = modalOpen
          ? await cdp.eval(`document.body.style.overflow`)
          : null;

        await cdp.send("Input.dispatchKeyEvent", {
          type: "rawKeyDown",
          key: "Escape",
          code: "Escape",
          windowsVirtualKeyCode: 27,
          nativeVirtualKeyCode: 27,
        });
        await cdp.send("Input.dispatchKeyEvent", {
          type: "keyUp",
          key: "Escape",
          code: "Escape",
          windowsVirtualKeyCode: 27,
          nativeVirtualKeyCode: 27,
        });
        const modalClosed = modalOpen
          ? await waitFor(`!document.querySelector("[role='dialog']")`, 4000)
          : false;
        const overflowAfter = modalClosed
          ? await cdp.eval(`document.body.style.overflow`)
          : null;

        await cdp.send("Input.dispatchKeyEvent", {
          type: "keyDown",
          key: "2",
          text: "2",
          code: "Digit2",
          windowsVirtualKeyCode: 50,
          nativeVirtualKeyCode: 50,
        });
        await cdp.send("Input.dispatchKeyEvent", {
          type: "keyUp",
          key: "2",
          code: "Digit2",
          windowsVirtualKeyCode: 50,
          nativeVirtualKeyCode: 50,
        });
        const switchedOk = await waitFor(
          `Boolean(document.querySelector("#panel-operator .op-summary")) && new URLSearchParams(location.search).get("tab") === "operator"`,
          4000,
        );
        const switchState = switchedOk
          ? null
          : await cdp.eval(`({ hasOp: Boolean(document.querySelector("#panel-operator .op-summary")), tab: new URLSearchParams(location.search).get("tab") })`);

        const issues = await checkBucketAndPrivacy(label, true);
        if (!modalOpen) issues.push("? did not open shortcuts dialog (#shortcuts-title)");
        else {
          if (overflowLocked !== "hidden") {
            issues.push(`body overflow did not lock on shortcuts modal open (${JSON.stringify(overflowLocked)})`);
          }
          if (!modalClosed) issues.push("Escape did not close shortcuts dialog");
          else if (overflowAfter !== "") {
            issues.push(`body overflow did not restore after Escape (${JSON.stringify(overflowAfter)})`);
          }
        }
        if (!switchedOk) {
          issues.push(`key '2' did not switch to operator tab: ${JSON.stringify(switchState)}`);
        }
        if (issues.length) fail(label, issues.join("; "));
        else pass(label, "? opened modal (overflow locked), Escape closed (restored), '2' switched to ?tab=operator, 0 CSP/privacy issues");
      }
    }

    // Flow 8: Cloud9 GC & Cloud9 (1 Hz) self-scout quick-switch
    {
      const label = "Flow 8/9: Cloud9 GC & Cloud9 (1 Hz) self-scout quick-switch";
      const loaded = await navigateAndWait(
        "/?demo=1",
        `Boolean(document.querySelector("#panel-utility .evidence"))`,
      );
      if (!loaded) {
        fail(label, "could not load /?demo=1 for Cloud9 quick-switch flow");
      } else {
        const issues = [];
        const gcClicked = await cdp.eval(`
          (() => {
            const btn = [...document.querySelectorAll(".quick-pill")].find((b) =>
              /^Cloud9 GC$/.test((b.textContent ?? "").trim()),
            );
            if (!btn) return false;
            btn.click();
            return true;
          })()
        `);
        let gcSwitched = false;
        if (!gcClicked) {
          issues.push("Cloud9 GC .quick-pill button not found");
        } else {
          gcSwitched = await waitFor(
            `location.search.includes("team=3429") && document.querySelector("#panel-utility .evidence strong")?.textContent?.trim() === "Cloud9 GC" && document.querySelector(".quick-pill.on")?.textContent?.trim() === "Cloud9 GC" && /self-scout/i.test(document.querySelector("#tab-predict")?.textContent ?? "") && Boolean(document.querySelector(".badge.c9")) && /^Cloud9 GC (?:on |· )/.test(document.title)`,
            5000,
          );
          if (!gcSwitched) {
            const state = await cdp.eval(`({
              search: location.search,
              evidenceStrong: document.querySelector("#panel-utility .evidence strong")?.textContent?.trim() ?? "",
              activePill: document.querySelector(".quick-pill.on")?.textContent?.trim() ?? "",
              tabPredict: document.querySelector("#tab-predict")?.textContent?.trim() ?? "",
              hasC9Badge: Boolean(document.querySelector(".badge.c9")),
              title: document.title,
            })`);
            issues.push(`Cloud9 GC quick-switch timed out: ${privacy.redact(JSON.stringify(state))}`);
          }
          const gcIssues = await checkBucketAndPrivacy(label + " (Cloud9 GC)", true);
          for (const iss of gcIssues) issues.push(`Cloud9 GC: ${iss}`);
        }

        const c9Clicked = await cdp.eval(`
          (() => {
            const btn = [...document.querySelectorAll(".quick-pill")].find((b) =>
              /^Cloud9$/.test((b.textContent ?? "").trim()),
            );
            if (!btn) return false;
            btn.click();
            return true;
          })()
        `);
        let c9Switched = false;
        if (!c9Clicked) {
          issues.push("Cloud9 .quick-pill button not found");
        } else {
          c9Switched = await waitFor(
            `location.search.includes("team=79") && document.querySelector("#panel-utility .evidence strong")?.textContent?.trim() === "Cloud9" && document.querySelector(".quick-pill.on")?.textContent?.trim() === "Cloud9" && Boolean(document.querySelector(".badge.c9")) && /100%.*1 Hz/i.test(document.querySelector(".badge.warn")?.textContent ?? "") && /^Cloud9 (?:on |· )/.test(document.title)`,
            5000,
          );
          if (!c9Switched) {
            const state = await cdp.eval(`({
              search: location.search,
              evidenceStrong: document.querySelector("#panel-utility .evidence strong")?.textContent?.trim() ?? "",
              activePill: document.querySelector(".quick-pill.on")?.textContent?.trim() ?? "",
              hasC9Badge: Boolean(document.querySelector(".badge.c9")),
              warnBadge: document.querySelector(".badge.warn")?.textContent?.trim() ?? "",
              title: document.title,
            })`);
            issues.push(`Cloud9 (1 Hz) quick-switch timed out: ${privacy.redact(JSON.stringify(state))}`);
          }
          const c9Issues = await checkBucketAndPrivacy(label + " (Cloud9 1 Hz)", true);
          for (const iss of c9Issues) issues.push(`Cloud9 (1 Hz): ${iss}`);
        }

        // Step 3: return to Top Opponent
        const topClicked = await cdp.eval(`
          (() => {
            const btn = [...document.querySelectorAll(".quick-pill")].find((b) =>
              /^Top Opponent$/.test((b.textContent ?? "").trim()),
            );
            if (!btn) return false;
            btn.click();
            return true;
          })()
        `);
        let topReturned = false;
        if (!topClicked) {
          issues.push("Top Opponent .quick-pill button not found");
        } else {
          topReturned = await waitFor(
            `!location.search.includes("team=79") && !location.search.includes("team=3429") && document.querySelector("#panel-utility .evidence strong")?.textContent?.trim() === ${JSON.stringify(defaultTeamAlias)} && document.querySelector(".quick-pill.on")?.textContent?.trim() === "Top Opponent" && !document.querySelector(".badge.c9") && document.title.startsWith(${JSON.stringify(defaultTeamAlias)})`,
            5000,
          );
          if (!topReturned) {
            const state = await cdp.eval(`({
              search: location.search,
              evidenceStrong: document.querySelector("#panel-utility .evidence strong")?.textContent?.trim() ?? "",
              activePill: document.querySelector(".quick-pill.on")?.textContent?.trim() ?? "",
              hasC9Badge: Boolean(document.querySelector(".badge.c9")),
              title: document.title,
            })`);
            issues.push(`Top Opponent return timed out: ${privacy.redact(JSON.stringify(state))}`);
          }
          const topIssues = await checkBucketAndPrivacy(label + " (Top Opponent return)", true);
          for (const iss of topIssues) issues.push(`Top Opponent return: ${iss}`);
        }

        // Step 4: same-pill click preserves Match Prep ?veto=auto
        let prepPreserved = false;
        const prepLoaded = await navigateAndWait(
          "/?demo=1&tab=prep&veto=auto",
          `Boolean(document.querySelector("#panel-prep .veto-board .veto-map-btn")) && Boolean(document.querySelector(".quick-pill.on"))`,
        );
        if (!prepLoaded) {
          issues.push("could not load /?demo=1&tab=prep&veto=auto for same-pill check");
        } else {
          const prepBefore = await cdp.eval(`({
            search: location.search,
            filledSlots: document.querySelectorAll("#panel-prep .veto-slot .veto-map-btn").length,
            activePill: document.querySelector(".quick-pill.on")?.textContent?.trim() ?? "",
          })`);
          if (!prepBefore.search.includes("veto=auto")) {
            issues.push(`Match Prep did not keep veto=auto before same-pill click: ${JSON.stringify(prepBefore)}`);
          } else if (prepBefore.filledSlots === 0) {
            issues.push(`Match Prep had 0 filled veto slots before same-pill click: ${JSON.stringify(prepBefore)}`);
          } else {
            const samePillClicked = await cdp.eval(`
              (() => {
                const btn = document.querySelector(".quick-pill.on");
                if (!btn || !/^Top Opponent$/.test((btn.textContent ?? "").trim())) return false;
                btn.click();
                return true;
              })()
            `);
            if (!samePillClicked) {
              issues.push(`active .quick-pill.on was not Top Opponent on Match Prep: ${JSON.stringify(prepBefore.activePill)}`);
            } else {
              await sleep(200);
              const prepAfter = await cdp.eval(`({
                search: location.search,
                filledSlots: document.querySelectorAll("#panel-prep .veto-slot .veto-map-btn").length,
                activePill: document.querySelector(".quick-pill.on")?.textContent?.trim() ?? "",
              })`);
              if (!prepAfter.search.includes("veto=auto") || prepAfter.filledSlots === 0) {
                issues.push(
                  `same-pill click did not preserve Match Prep veto=auto: before=${JSON.stringify(prepBefore)} after=${JSON.stringify(prepAfter)}`,
                );
              } else {
                prepPreserved = true;
              }
            }
          }
          const prepIssues = await checkBucketAndPrivacy(label + " (same-pill prep veto=auto)", true);
          for (const iss of prepIssues) issues.push(`Same-pill veto=auto: ${iss}`);
        }

        if (issues.length || !gcSwitched || !c9Switched || !topReturned || !prepPreserved) {
          fail(label, issues.join("; "));
        } else {
          pass(
            label,
            "Cloud9 GC & Cloud9 (100% 1 Hz badge) switched, Top Opponent return verified, same-pill click preserved ?tab=prep&veto=auto, titles & badges verified, 0 leaks",
          );
        }
      }
    }

    // Flow 9: Aggregate privacy verification across all ?demo=1 views + clipboard + CSV export + PNG export + shortcuts + Cloud9 quick-switch
    {
      const label = "Flow 9/9: ?demo=1 privacy guard";
      if (totalPrivacyLeaks > 0) {
        fail(label, `[REDACTED_COUNT=${totalPrivacyLeaks}] across ${privacyScopesChecked} checks (${privacy.teamCount} teams + ${privacy.playerCount} players checked)`);
      } else {
        pass(label, `0 leaks across ${privacyScopesChecked} ?demo=1 views/flows (${privacy.teamCount} non-C9 teams + ${privacy.playerCount} player handles checked)`);
      }
    }
  } finally {
    await cleanup();
  }

  console.log(`TOTAL_FAILURES=${failures}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  const rawMessage = err?.message ?? String(err);
  const safeMessage = activePrivacy ? activePrivacy.redact(rawMessage) : rawMessage;
  console.error(`[FAIL] Fatal error: ${safeMessage}`);
  console.log("TOTAL_FAILURES=1");
  process.exit(1);
});
