// Stesse schermate sulla web (WebKit, 393x759 a DPR 3: iPhone 15 senza barra di stato e home indicator), con lo stesso server di prova.
// Variabili: WEB_DIR (già compilata), CERT_DIR; facoltative OUT, ONLY, BROWSER.
import fs from "node:fs";
import path from "node:path";
import { devices, chromium, webkit } from "playwright";
import { EMAIL, env, HERE, PASSWORD, shots, startServer, startWeb } from "./lib.mjs";

const OUT = process.env.OUT ?? path.join(HERE, "out");
const WEB_PORT = Number(process.env.WEB_PORT ?? 3100);
const BASE = `https://localhost:${WEB_PORT}`;
const webDir = path.resolve(env("WEB_DIR"));
const certDir = path.resolve(env("CERT_DIR"));
for (const dir of ["web", "logs"]) fs.mkdirSync(path.join(OUT, dir), { recursive: true });

function locate(page, name) {
  const exact = { name, exact: true };
  return page
    .getByRole("button", exact)
    .or(page.getByRole("tab", exact))
    .or(page.getByRole("link", exact))
    .or(page.getByRole("menuitem", exact))
    .or(page.getByLabel(name, { exact: true }))
    .or(page.getByText(name, { exact: true }))
    .filter({ visible: true })
    .first();
}

async function run(page, step) {
  const s = step.web ?? step;
  if (s.wait)
    return page.getByText(s.wait).or(page.getByLabel(s.wait)).filter({ visible: true }).first().waitFor();
  if (s.tap) return locate(page, s.tap).click();
  // Select e data nativi non si aprono in una cattura: basta il fuoco.
  if (s.select) return page.getByLabel(s.select.field).first().selectOption({ label: s.select.value });
  if (s.open) return page.getByLabel(s.open).first().focus();
  if (s.focus) return page.getByLabel(s.focus, { exact: true }).first().focus();
  if (s.fill) return page.getByLabel(s.fill.field, { exact: true }).first().fill(s.fill.value);
  if (s.press) return page.keyboard.press(s.press);
  if (s.scrollTo) return locate(page, s.scrollTo).scrollIntoViewIfNeeded();
  if (s.scrollEnd) {
    await page.waitForTimeout(500);
    return page.evaluate(() => {
      for (const el of document.querySelectorAll("*"))
        if (/auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTop = el.scrollHeight;
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
  }
  throw new Error(`passo sconosciuto: ${JSON.stringify(step)}`);
}

const results = [];
let server, web, browser;
try {
  server = await startServer({
    webDir, certDir, port: Number(process.env.PORT ?? 8443), log: path.join(OUT, "logs/server-web.log"),
  });
  web = await startWeb({ webDir, certDir, port: WEB_PORT, log: path.join(OUT, "logs/next.log") });

  const type = process.env.BROWSER === "chromium" ? chromium : webkit;
  browser = await type.launch();
  const clock = fs.readFileSync(path.join(HERE, "clock.js"), "utf8");
  async function open(options) {
    const context = await browser.newContext({
      userAgent: devices["iPhone 15"].userAgent,
      viewport: { width: 393, height: 759 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      locale: "it-IT",
      timezoneId: "Europe/Rome",
      // Solo certificati di prova verso localhost.
      ignoreHTTPSErrors: true,
      ...options,
    });
    context.setDefaultTimeout(20_000);
    await context.addInitScript(clock);
    return context;
  }

  const list = shots();
  let auth;
  if (list.some((s) => s.auth)) {
    await server.reset("default");
    const context = await open({});
    const page = await context.newPage();
    await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
    await run(page, { fill: { field: "Email", value: EMAIL } });
    await run(page, { fill: { field: "Password", value: PASSWORD } });
    await run(page, { press: "Enter" });
    await page.waitForURL(/dashboard/);
    auth = await context.storageState();
    await context.close();
  }

  for (const shot of list) {
    const result = { id: shot.id, ok: false };
    results.push(result);
    let context;
    try {
      const data = await server.reset(shot.scenario);
      context = await open({ colorScheme: shot.theme, ...(shot.auth ? { storageState: auth } : {}) });
      const page = await context.newPage();
      // Con le richieste in sospeso la rete non si ferma mai.
      const settle = async () => {
        if (shot.scenario !== "loading") await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
      };
      await page.goto(BASE + shot.route.web.replace("{receipt}", data.receipts[1]));
      await settle();
      for (const step of shot.steps) await run(page, step);
      await settle();
      // Un tocco non lascia il puntatore sopra: via eventuali tooltip da hover.
      await page.mouse.move(0, 0);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(800);
      await page.screenshot({ path: path.join(OUT, "web", `${shot.id}.png`), caret: "initial" });
      result.ok = true;
    } catch (error) {
      result.error = error.message.split("\n")[0];
      await context?.pages()[0]?.screenshot({ path: path.join(OUT, "logs", `${shot.id}__fallita-web.png`) }).catch(() => {});
    }
    await context?.close();
    console.log(`${result.ok ? "ok" : "KO"} ${shot.id} ${result.error ?? ""}`);
  }
} finally {
  fs.writeFileSync(path.join(OUT, "results-web.json"), JSON.stringify(results, null, 1));
  await browser?.close();
  web?.stop();
  server?.stop();
}

const failed = results.filter((r) => !r.ok);
console.log(`${results.length - failed.length}/${results.length} schermate web`);
process.exit(failed.length ? 1 : 0);
