// Prova il server con supabase-js vero. Uso: WEB_DIR=<pitock-web con node_modules> node --test server.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { startServer } from "./lib.mjs";

const web = path.resolve(process.env.WEB_DIR ?? "");
const certs = fs.mkdtempSync(path.join(os.tmpdir(), "pitock-cert-"));
let server, base, supabase;

before(async () => {
  execFileSync(path.join(import.meta.dirname, "make-cert.sh"), [certs], { stdio: "ignore" });
  server = await startServer({ webDir: web, certDir: certs, port: 0, log: path.join(certs, "server.log") });
  base = server.url;
  const { createClient } = await import(
    pathToFileURL(path.join(web, "node_modules/@supabase/supabase-js/dist/index.mjs")).href
  );
  // supabase-js usa fetch globale, che non conosce la CA di prova.
  const trusted = async (input, init = {}) => {
    const url = new URL(input);
    const response = await server.fetch(url.pathname + url.search, {
      method: init.method, body: init.body, headers: Object.fromEntries(new Headers(init.headers)),
    });
    return new Response(response.status === 204 ? null : await response.text(), {
      status: response.status, headers: { "content-type": response.type },
    });
  };
  supabase = createClient(base, "chiave-di-prova", {
    auth: { persistSession: false, flowType: "pkce" },
    global: { fetch: trusted },
  });
});
after(() => {
  server?.stop();
  fs.rmSync(certs, { recursive: true, force: true });
});

const call = async (route, token, init = {}) => {
  const response = await server.fetch(route, {
    ...init,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...init.headers },
  });
  const text = await response.text();
  return { status: response.status, body: text && response.type.includes("json") ? JSON.parse(text) : text };
};
const login = async () => {
  const { data, error } = await supabase.auth.signInWithPassword({ email: "prova@pitock.test", password: "password-finta" });
  assert.equal(error, null);
  return data.session.access_token;
};

test("login, refresh, getUser, getClaims, logout", async () => {
  await login();
  assert.equal((await supabase.auth.refreshSession()).error, null);
  assert.equal((await supabase.auth.getUser()).data.user.email, "prova@pitock.test");
  assert.equal((await supabase.auth.getClaims()).data.claims.email, "prova@pitock.test");
  assert.equal((await supabase.auth.signOut({ scope: "local" })).error, null);
  const wrong = await supabase.auth.signInWithPassword({ email: "prova@pitock.test", password: "sbagliata" });
  assert.equal(wrong.error.code, "invalid_credentials");
  assert.equal((await call("/v1/me", "falso")).status, 401);
});

test("tutte le GET usate dall'app", async () => {
  const token = await login();
  const { body } = await call("/__reset");
  const id = body.receipts[1];
  const accounts = (await call("/v1/bank-accounts", token)).body;
  assert.ok((accounts.items ?? accounts).length > 0);
  for (const route of [
    "/v1/me",
    "/v1/receipts?limit=20",
    `/v1/receipts/${id}`,
    `/v1/receipts/${id}/extractions`,
    "/v1/stats?granularity=year",
    "/v1/stats/dataset?from=2026-12-01&to=2026-12-31",
    "/v1/reconciliation?from=2026-12-01&to=2026-12-31",
    "/v1/settings/ai",
    "/v1/settings/ai/models?provider=openrouter",
    "/v1/usage?from=2026-12-01T00:00:00Z&groupBy=day",
    "/v1/usage/calls?limit=20",
  ]) {
    assert.equal((await call(route, token)).status, 200, route);
  }
  const detail = (await call(`/v1/receipts/${id}`, token)).body;
  assert.ok(detail.fileUrl.startsWith(`${base}/storage/v1/object/sign/receipts/`), detail.fileUrl);
  assert.equal((await server.fetch(detail.fileUrl.slice(base.length))).status, 200);
});

test("stessi dati dopo ogni reset", async () => {
  const token = await login();
  const read = async () => {
    await call("/__reset");
    const { body } = await call("/v1/receipts?limit=20", token);
    return body.items.map((r) => [r.id, r.merchantName, r.total, r.purchasedAt?.slice(0, 16), r.status]);
  };
  assert.deepEqual(await read(), await read());
});

test("scenari vuoto, errore, lento, attesa", async () => {
  const token = await login();
  const list = () => call("/v1/receipts?limit=20", token);
  await call("/__reset?scenario=empty");
  assert.equal((await list()).body.items.length, 0);
  await call("/__reset?scenario=error");
  assert.equal((await list()).status, 500);
  assert.equal((await call("/v1/me", token)).status, 200);
  await call("/__reset?scenario=slow");
  const start = performance.now();
  assert.equal((await list()).status, 200);
  assert.ok(performance.now() - start >= 2900);
  await call("/__reset?scenario=loading");
  await assert.rejects(server.fetch("/v1/receipts", { headers: { authorization: `Bearer ${token}` }, timeout: 1000 }));
  assert.equal((await call("/__reset?scenario=boh")).status, 400);
});

test("caricamento di un file: URL firmato, PUT, conferma", async () => {
  const token = await login();
  await call("/__reset");
  const send = (route, body) => call(route, token, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const target = await send("/v1/receipts/upload-url", { source: "file", sha256: "a".repeat(64), mimeType: "image/jpeg", sizeBytes: 3 });
  assert.equal(target.status, 201);
  assert.equal((await send(`/v1/receipts/${target.body.receiptId}/complete`, {})).status, 409);
  const { error } = await supabase.storage.from("receipts").uploadToSignedUrl(target.body.path, target.body.token, new Uint8Array([1, 2, 3]), { contentType: "image/jpeg" });
  assert.equal(error, null);
  assert.equal((await send(`/v1/receipts/${target.body.receiptId}/complete`, {})).status, 202);
});
