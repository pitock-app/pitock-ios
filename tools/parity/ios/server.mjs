// Server HTTPS di prova: API finta (handler MSW di pitock-web), Auth e Storage finti.
// Avvio: node --import tsx server.mjs, con WEB_DIR, CERT_DIR e TSX_TSCONFIG_PATH=$WEB_DIR/tsconfig.json
import "./clock.js";
import { createHmac } from "node:crypto";
import fs from "node:fs";
import https from "node:https";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { WEB_DIR, CERT_DIR } = process.env;
if (!WEB_DIR || !CERT_DIR) throw new Error("WEB_DIR e CERT_DIR sono obbligatorie");
const PORT = Number(process.env.PORT ?? 8443);
const HOST = process.env.HOST ?? "127.0.0.1";

const fromWeb = (file) => import(pathToFileURL(path.resolve(WEB_DIR, file)).href);
const { getResponse } = await fromWeb("node_modules/msw/lib/core/index.js");
const { handlers, resetMockDb, mockTiming } = await fromWeb("src/mocks/index.ts");
const { rememberMockFile } = await fromWeb("src/lib/storage/mock-files.ts");
const { MOCK_USER_ID, createMockAccessToken } = await fromWeb("src/lib/auth/mock-session.ts");

// Id a contatore: stessi dati, stessi id a ogni riavvio.
let uuid = 0;
Object.defineProperty(globalThis.crypto, "randomUUID", {
  configurable: true,
  value: () => `00000000-0000-4000-8000-${(++uuid).toString(16).padStart(12, "0")}`,
});

const EMAIL = "prova@pitock.test";
// "sbagliata" anche se un runner lento perde qualche lettera: queste non compaiono nella password giusta.
const WRONG_PASSWORD = /[bgl]/;
const SCENARIOS = ["default", "empty", "error", "loading", "slow", "processing"];
let scenario = "default";
let origin = `https://localhost:${PORT}`;

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const sign = (data) => createHmac("sha256", "segreto-di-prova").update(data).digest("base64url");

function makeToken(email) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64({
    sub: MOCK_USER_ID, email, role: "authenticated", aud: "authenticated",
    iat: now, exp: now + 30 * 86_400,
  });
  return `${head}.${body}.${sign(`${head}.${body}`)}`;
}

/** Email del token, oppure null se manca o non è firmato da questo server. */
function emailOf(authorization) {
  const [head, body, signature] = (authorization?.replace(/^Bearer\s+/i, "") ?? "").split(".");
  if (!signature || signature !== sign(`${head}.${body}`)) return null;
  return JSON.parse(Buffer.from(body, "base64url").toString()).email ?? null;
}

const user = (email) => ({
  id: MOCK_USER_ID, aud: "authenticated", role: "authenticated", email,
  email_confirmed_at: "2026-01-01T00:00:00Z", created_at: "2026-01-01T00:00:00Z",
  app_metadata: { provider: "email" }, user_metadata: {},
});

function session(email) {
  const expiresIn = 30 * 86_400;
  return {
    access_token: makeToken(email), token_type: "bearer", expires_in: expiresIn,
    expires_at: Math.floor(Date.now() / 1000) + expiresIn,
    refresh_token: `refresh.${Buffer.from(email).toString("base64url")}`, user: user(email),
  };
}

const json = (body, status = 200) => Response.json(body, { status });
const authError = (status, code, msg) => json({ code, error_code: code, msg }, status);

async function auth(request, url) {
  const route = url.pathname.slice("/auth/v1/".length);
  if (route === "token") {
    const body = await request.json();
    if (url.searchParams.get("grant_type") === "refresh_token") {
      const email = Buffer.from(String(body.refresh_token).split(".")[1] ?? "", "base64url").toString();
      return email ? json(session(email)) : authError(400, "refresh_token_not_found", "Invalid refresh token");
    }
    if (WRONG_PASSWORD.test(body.password)) return authError(400, "invalid_credentials", "Invalid login credentials");
    return json(session(body.email ?? EMAIL));
  }
  if (route === "signup") return json(session((await request.json()).email ?? EMAIL));
  if (route === "user") {
    const email = emailOf(request.headers.get("authorization"));
    return email ? json(user(email)) : authError(401, "bad_jwt", "invalid JWT");
  }
  if (route === "logout") return new Response(null, { status: 204 });
  return authError(404, "not_found", "Not found");
}

/** I file di esempio del mock, con l'URL firmato che l'app accetta. */
function storage(url) {
  const name = path.basename(url.pathname);
  const file = path.join(WEB_DIR, "public/mock", name);
  if (!fs.existsSync(file)) return json({ error: "not_found" }, 404);
  const type = name.endsWith(".pdf") ? "application/pdf" : "image/svg+xml";
  return new Response(fs.readFileSync(file), { headers: { "content-type": type } });
}

const signed = (text) =>
  text.replace(/"(?:https?:\/\/[^"/]+)?\/mock\/([\w.-]+)"/g, `"${origin}/storage/v1/object/sign/receipts/$1?token=prova"`);

function api(path_, email, init = {}) {
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${createMockAccessToken(email)}`);
  return getResponse(handlers, new Request(`${origin}${path_}`, { ...init, headers }));
}

const post = (path_, body) =>
  api(path_, EMAIL, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });

/** Riparte da zero e semina subito, così le date non dipendono da quando arriva la prima richiesta. */
async function reset(name) {
  scenario = name;
  uuid = 0;
  resetMockDb();
  globalThis.__clockReset();
  if (name === "processing") Object.assign(mockTiming, { doneMs: 1e12 });
  await api("/v1/me", EMAIL);
  const account = await (await post("/v1/bank-accounts", { name: "Conto di prova", kind: "bank" })).json();
  const csv = [
    "Data;Descrizione;Importo",
    "15/12/2026;Pagamento Bar Centrale;-9,87",
    "20/12/2026;Affitto;-650,00",
    "22/12/2026;Stipendio;1800,00",
    "23/12/2026;Ferramenta Rossi;-34,50",
  ].join("\n");
  await post(`/v1/bank-accounts/${account.id}/import`, {
    fileName: "estratto.csv", data: Buffer.from(csv).toString("base64"),
  });
  // Lo scontrino più recente risulta già letto, salvo nello scenario "processing".
  globalThis.__clockReset(10_000);
  const list = await (await api("/v1/receipts?limit=20", EMAIL)).json();
  return { scenario, receipts: list.items.map((r) => r.id) };
}

async function handle(request) {
  const url = new URL(request.url);
  if (url.pathname === "/__reset") {
    const name = url.searchParams.get("scenario") ?? "default";
    return SCENARIOS.includes(name) ? json(await reset(name)) : json({ error: "scenario sconosciuto" }, 400);
  }
  if (url.pathname.startsWith("/auth/v1/")) return auth(request, url);
  if (url.pathname.startsWith("/storage/v1/object/sign/receipts/")) return storage(url);
  const upload = "/storage/v1/object/upload/sign/receipts/";
  if (request.method === "PUT" && url.pathname.startsWith(upload)) {
    const file = await request.blob();
    if (!file.size) return json({ error: "file vuoto" }, 400);
    rememberMockFile(decodeURIComponent(url.pathname.slice(upload.length)), file);
    return json({ Key: url.pathname.slice(upload.length) });
  }

  const email = emailOf(request.headers.get("authorization"));
  if (!email) return json({ error: { code: "UNAUTHORIZED", message: "Token mancante", requestId: "prova" } }, 401);
  // /v1/me resta buono: l'intestazione deve mostrarsi anche negli stati di errore e attesa.
  if (url.pathname !== "/v1/me") {
    if (scenario === "error")
      return json({ error: { code: "INTERNAL_ERROR", message: "Errore di prova", requestId: "prova" } }, 500);
    if (scenario === "loading") return null; // richiesta lasciata in sospeso
    if (scenario === "slow") await new Promise((done) => setTimeout(done, 3000));
  }
  const headers = new Headers(request.headers);
  headers.set("authorization", `Bearer ${createMockAccessToken(scenario === "empty" && url.pathname !== "/v1/me" ? "vuoto@pitock.test" : email)}`);
  const response = await getResponse(handlers, new Request(request, { headers }));
  if (!response) return json({ error: { code: "NOT_FOUND", message: "Percorso non gestito", requestId: "prova" } }, 404);
  if (!response.headers.get("content-type")?.includes("json")) return response;
  const rewritten = new Headers(response.headers);
  rewritten.delete("content-length");
  return new Response(signed(await response.text()), { status: response.status, headers: rewritten });
}

const server = https.createServer(
  { key: fs.readFileSync(path.join(CERT_DIR, "server.key")), cert: fs.readFileSync(path.join(CERT_DIR, "server.pem")) },
  async (req, res) => {
    const cors = {
      "access-control-allow-origin": req.headers.origin ?? "*",
      "access-control-allow-credentials": "true",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
      "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "authorization,content-type",
    };
    // Nel log solo metodo, percorso e stato: mai corpi o token.
    const line = `${req.method} ${req.url.split("?")[0]}`;
    try {
      if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers))
        if (!key.startsWith(":") && value !== undefined) headers.set(key, String(value));
      const request = new Request(`${origin}${req.url}`, {
        method: req.method, headers,
        ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
      });
      const response = await handle(request);
      if (!response) return console.log(`${line} in sospeso`);
      res.writeHead(response.status, { ...Object.fromEntries(response.headers), ...cors });
      res.end(Buffer.from(await response.arrayBuffer()));
      console.log(`${line} ${response.status}`);
    } catch (error) {
      console.error(line, error);
      if (!res.headersSent) res.writeHead(500, cors);
      res.end();
    }
  },
);

await reset("default");
server.listen(PORT, HOST, () => {
  origin = `https://localhost:${server.address().port}`;
  console.log(`server pronto: ${origin}`);
});
