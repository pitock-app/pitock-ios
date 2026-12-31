// Sul simulatore: prova breve, poi tutte le schermate di screens.json.
// Variabili: WEB_DIR, CERT_DIR, APP_PATH; facoltative OUT e ONLY (espressione sugli id).
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loginFlow, logoutFlow, shotFlow } from "./flows.mjs";
import { env, HERE, pngSize, run, screens, shots, startServer } from "./lib.mjs";

const OUT = process.env.OUT ?? path.join(HERE, "out");
const BUNDLE = "app.pitock";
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
async function maestro(id, yaml) {
  const file = path.join(logs, "flows", `${id}.yaml`);
  fs.writeFileSync(file, yaml);
  // La prima volta Maestro installa il suo driver sul simulatore: servono alcuni minuti.
  const reuse = driverReady ? ["--no-reinstall-driver"] : [];
  // Senza --flatten-debug-output i file finiscono in .maestro, cartella nascosta che l'artifact salta.
  const debug = ["--debug-output", path.join(logs, "maestro", id), "--flatten-debug-output"];
  await run("maestro", ["--device", udid, "test", ...reuse, ...debug, file], {
    timeout: driverReady ? 300_000 : 900_000,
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

const results = [];
let server, logStream;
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
    await maestro("prova-login", loginFlow());
    await maestro("prova-dashboard", shotFlow({ steps: dashboard.steps }, ""));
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

  // Prima le schermate senza accesso.
  const list = shots().sort((a, b) => Number(a.auth) - Number(b.auth));
  let logged = true;
  let theme = "light";
  for (const shot of list) {
    const result = { id: shot.id, ok: false, crash: false };
    results.push(result);
    try {
      const data = await server.reset(shot.scenario);
      if (shot.auth !== logged) {
        // Lo stato noto si aggiorna solo se il flusso riesce.
        await maestro(shot.auth ? "accesso" : "uscita", shot.auth ? loginFlow() : logoutFlow());
        logged = shot.auth;
      }
      if (shot.theme !== theme) {
        simctl("ui", udid, "appearance", shot.theme);
        theme = shot.theme;
      }
      await maestro(shot.id, shotFlow(shot, shot.route.app.replace("{receipt}", data.receipts[1])));
      screenshot(shot.id);
      result.ok = true;
    } catch (error) {
      result.error = error.message.split("\n")[0];
      try {
        simctl("io", udid, "screenshot", path.join(logs, `${shot.id}__fallita.png`));
      } catch {}
    }
    result.crash = crashed();
    console.log(`${result.ok && !result.crash ? "ok" : "KO"} ${shot.id}`);
  }
} finally {
  fs.writeFileSync(path.join(OUT, "results-app.json"), JSON.stringify(results, null, 1));
  logStream?.kill();
  server?.stop();
  // Il simulatore resta acceso: safari.mjs lo riusa.
}

const failed = results.filter((r) => !r.ok || r.crash);
console.log(`${results.length - failed.length}/${results.length} schermate`);
for (const r of failed) console.log(`${r.crash ? "CRASH" : "mancata"}: ${r.id} ${r.error ?? ""}`);
process.exit(failed.length ? 1 : 0);
