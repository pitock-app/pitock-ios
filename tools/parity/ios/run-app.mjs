// Sul simulatore: prova breve, poi tutte le schermate di screens.json.
// Variabili: WEB_DIR, CERT_DIR, APP_PATH; facoltative OUT e ONLY (espressione sugli id).
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { batchFlow, HOOK, loginFlow, logoutFlow, shotFlow } from "./flows.mjs";
import { env, HERE, pngSize, run, screens, shots, startServer } from "./lib.mjs";

const OUT = process.env.OUT ?? path.join(HERE, "out");
const BUNDLE = "app.pitock";
// Il passo della CI ha 60 minuti: si esce prima, altrimenti il server resta acceso e occupa la porta.
const deadline = Date.now() + 55 * 60_000;
const logs = path.join(OUT, "logs");
for (const dir of ["app", "logs/flows", "logs/maestro"]) fs.mkdirSync(path.join(OUT, dir), { recursive: true });

const simctl = (...args) => execFileSync("xcrun", ["simctl", ...args], { encoding: "utf8" });

function createDevice() {
  const types = JSON.parse(simctl("list", "devicetypes", "-j")).devicetypes;
  const runtimes = JSON.parse(simctl("list", "runtimes", "-j"))
    .runtimes.filter((r) => r.isAvailable && r.platform === "iOS")
    .sort((a, b) => b.version.localeCompare(a.version, "en", { numeric: true }));
  // Tutti e tre hanno lo schermo di 393x852 punti.
  for (const name of ["iPhone 15", "iPhone 16", "iPhone 15 Pro"]) {
    const type = types.find((t) => t.name === name);
    const runtime = type && runtimes.find((r) => r.supportedDeviceTypes.some((d) => d.identifier === type.identifier));
    if (!runtime) continue;
    console.log(`simulatore: ${name}, iOS ${runtime.version}`);
    return { name, udid: simctl("create", "parita", type.identifier, runtime.identifier).trim() };
  }
  throw new Error("nessun iPhone 393x852 nel runner");
}

const device = createDevice();
const { udid } = device;
fs.writeFileSync(path.join(OUT, "simulator.txt"), udid);

function boot() {
  // Tastiera a schermo visibile.
  execFileSync("defaults", ["write", "com.apple.iphonesimulator", "ConnectHardwareKeyboard", "-bool", "false"]);
  simctl("bootstatus", udid, "-b");
  simctl("spawn", udid, "defaults", "write", "-g", "AppleLanguages", "-array", "it-IT");
  simctl("spawn", udid, "defaults", "write", "-g", "AppleLocale", "it_IT");
  simctl("shutdown", udid);
  simctl("bootstatus", udid, "-b");
  simctl("keychain", udid, "add-root-cert", path.join(env("CERT_DIR"), "ca.pem"));
  simctl("status_bar", udid, "override", "--time", "9:41", "--batteryState", "charged", "--batteryLevel", "100");
  simctl("install", udid, env("APP_PATH"));
}

let driverReady = false;
/** `flows`: coppie [nome, yaml], eseguite in ordine nella stessa sessione; un fallimento non ferma le altre. */
async function maestro(id, flows, timeout = driverReady ? 300_000 : 900_000) {
  const files = flows.map(([name, yaml]) => {
    const file = path.join(logs, "flows", `${name}.yaml`);
    fs.writeFileSync(file, yaml);
    return file;
  });
  // La prima volta Maestro installa il suo driver sul simulatore: servono alcuni minuti.
  const reuse = driverReady ? ["--no-reinstall-driver"] : [];
  // Senza --flatten-debug-output i file finiscono in .maestro, cartella nascosta che l'artifact salta.
  const debug = ["--debug-output", path.join(logs, "maestro", id), "--flatten-debug-output"];
  await run("maestro", ["--device", udid, "test", ...reuse, ...debug, ...files], {
    timeout: Math.max(1000, Math.min(timeout, deadline - Date.now())),
    env: { ...process.env, MAESTRO_DRIVER_STARTUP_TIMEOUT: "300000" },
  });
  driverReady = true;
}

const reports = path.join(os.homedir(), "Library/Logs/DiagnosticReports");
const crashReports = () =>
  fs.existsSync(reports) ? fs.readdirSync(reports).filter((f) => f.startsWith("Pitock") && f.endsWith(".ips")) : [];
const seen = new Set(crashReports());

/** True se l'app non è più in esecuzione o ha lasciato un rapporto di crash. */
function crashed() {
  const fresh = crashReports().filter((f) => !seen.has(f));
  for (const file of fresh) {
    seen.add(file);
    fs.copyFileSync(path.join(reports, file), path.join(logs, file));
  }
  const running = simctl("spawn", udid, "launchctl", "list")
    .split("\n")
    .some((line) => line.includes(`UIKitApplication:${BUNDLE}`) && /^\d/.test(line));
  return fresh.length > 0 || !running;
}

function screenshot(id) {
  const file = path.join(OUT, "app", `${id}.png`);
  simctl("io", udid, "screenshot", file);
  const { width, height } = pngSize(file);
  if (width !== 1179 || height !== 2556) throw new Error(`screenshot ${width}x${height}, attesi 1179x2556`);
}

const tail = (file, lines = 80) =>
  fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").slice(-lines).join("\n") : "";

const results = shots().map((shot) => ({ id: shot.id, ok: false, crash: false }));
let server, logStream, hook;
try {
  server = await startServer({
    webDir: env("WEB_DIR"), certDir: env("CERT_DIR"), port: Number(process.env.PORT ?? 8443),
    log: path.join(logs, "server.log"),
  });
  boot();
  logStream = spawn(
    "xcrun",
    ["simctl", "spawn", udid, "log", "stream", "--style", "compact", "--predicate", 'process == "Pitock" AND subsystem != "com.apple.dt.xctest"'],
    { stdio: ["ignore", fs.openSync(path.join(logs, "simulator.log"), "w"), "inherit"] },
  );
  // Inset nominali del dispositivo, in punti: la web non ha aree di sistema.
  fs.writeFileSync(
    path.join(OUT, "insets.json"),
    JSON.stringify({ device: device.name, width: 393, height: 852, scale: 3, top: 59, bottom: 34, measured: false }),
  );

  // Prova breve: se fallisce non si esegue il resto.
  const [dashboard] = screens().filter((s) => s.name === "dashboard");
  try {
    await maestro("prova-login", [["prova-login", loginFlow()]]);
    await maestro("prova-dashboard", [["prova-dashboard", shotFlow({ steps: dashboard.steps }, "")]]);
    screenshot("prova__dashboard");
    if (crashed()) throw new Error("crash dell'app");
    const served = fs.readFileSync(path.join(logs, "server.log"), "utf8");
    for (const line of ["POST /auth/v1/token 200", "GET /v1/stats/dataset 200"])
      if (!served.includes(line)) throw new Error(`il server non ha visto "${line}"`);
  } catch (error) {
    try {
      simctl("io", udid, "screenshot", path.join(OUT, "app", "prova__fallita.png"));
    } catch {}
    crashed();
    console.error("--- server ---\n" + tail(path.join(logs, "server.log")));
    console.error("--- simulatore ---\n" + tail(path.join(logs, "simulator.log")));
    throw new Error(`prova breve fallita: ${error.message}`);
  }
  fs.writeFileSync(path.join(OUT, "smoke-ok"), "ok\n");

  const list = shots();
  let theme;
  const steps = {
    /** Dati e tema della schermata; risponde con il percorso da aprire. */
    async before(shot) {
      const data = await server.reset(shot.scenario);
      if (shot.theme !== theme) simctl("ui", udid, "appearance", shot.theme);
      theme = shot.theme;
      return shot.route.app.replace("{receipt}", data.receipts[1]);
    },
    async after(shot, result) {
      screenshot(shot.id);
      result.crash = crashed();
      result.ok = true;
      console.log(`${result.crash ? "CRASH" : "ok"} ${shot.id}`);
      return "";
    },
  };
  hook = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://127.0.0.1");
      const id = url.searchParams.get("id");
      response.end(await steps[url.pathname.slice(1)](list.find((s) => s.id === id), results.find((r) => r.id === id)));
    } catch (error) {
      console.error(error);
      response.writeHead(500).end(error.message);
    }
  });
  await new Promise((done) => hook.listen(0, "127.0.0.1", done));
  const hookUrl = `http://127.0.0.1:${hook.address().port}`;
  fs.writeFileSync(path.join(logs, "flows", "hook.js"), HOOK);

  // Prima le schermate senza accesso. Due giri: a volte il simulatore non risponde in tempo a un deep link.
  for (const auth of [false, true]) {
    for (const round of [1, 2]) {
      const missing = list.filter((s) => s.auth === auth && !results.find((r) => r.id === s.id).ok);
      if (!missing.length || Date.now() > deadline) continue;
      const session = [auth ? "accesso" : "uscita", auth ? loginFlow() : logoutFlow()];
      try {
        await server.reset("default");
        // Anche al secondo giro: se il primo cambio di sessione è fallito, si riprova.
        await maestro(`${session[0]}-${round}`, [session, ...missing.map((s) => [s.id, batchFlow(s, hookUrl)])], Infinity);
      } catch (error) {
        console.log(`giro ${session[0]}-${round}: ${error.message}`);
      }
    }
  }
  // Un crash prima della foto non passa da "after": qui si raccolgono i rapporti rimasti.
  crashed();
} finally {
  fs.writeFileSync(path.join(OUT, "results-app.json"), JSON.stringify(results, null, 1));
  logStream?.kill();
  hook?.close();
  server?.stop();
  // Il simulatore resta acceso: safari.mjs lo riusa.
}

const failed = results.filter((r) => !r.ok || r.crash);
console.log(`${results.length - failed.length}/${results.length} schermate`);
for (const r of failed) console.log(`${r.crash ? "CRASH" : "mancata"}: ${r.id}`);
process.exit(failed.length ? 1 : 0);
