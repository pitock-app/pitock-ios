// Controlli nativi (select, data, checkbox, radio) con Safari nello stesso simulatore.
// Facoltativo: segnala cosa manca ma esce sempre con 0. Va eseguito dopo run-app.mjs.
// Variabili: WEB_DIR (già compilata), CERT_DIR; facoltativa OUT.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { HOOK, safariFlow, safariLogin, safariWelcome } from "./flows.mjs";
import { env, HERE, run, startHook, startServer, startWeb, themeOf } from "./lib.mjs";

const OUT = process.env.OUT ?? path.join(HERE, "out");
const logs = path.join(OUT, "logs/safari");
for (const dir of [logs, path.join(OUT, "safari")]) fs.mkdirSync(dir, { recursive: true });
const list = JSON.parse(fs.readFileSync(path.join(HERE, "safari.json"), "utf8"));

let server, web, hook;
try {
  const udid = fs.readFileSync(path.join(OUT, "simulator.txt"), "utf8").trim();
  const simctl = (...args) => execFileSync("xcrun", ["simctl", ...args], { stdio: "inherit" });
  const webDir = path.resolve(env("WEB_DIR"));
  const certDir = path.resolve(env("CERT_DIR"));
  server = await startServer({ webDir, certDir, port: Number(process.env.PORT ?? 8443), log: path.join(logs, "server.log") });
  web = await startWeb({ webDir, certDir, port: Number(process.env.WEB_PORT ?? 3100), log: path.join(logs, "next.log") });
  simctl("bootstatus", udid, "-b");

  const done = new Set();
  hook = await startHook({
    async before(id) {
      simctl("ui", udid, "appearance", themeOf(id));
      return "";
    },
    async after(id) {
      simctl("io", udid, "screenshot", path.join(OUT, "safari", `${id}.png`));
      done.add(id);
      console.log(`ok ${id}`);
    },
  });
  fs.writeFileSync(path.join(logs, "hook.js"), HOOK);
  await server.reset("default");

  const shot = (s) => [
    s.id,
    // Indirizzo sempre diverso: Safari ricarica anche se la pagina è già aperta.
    safariFlow(`${web.url}${s.path}${s.path.includes("?") ? "&" : "?"}scatto=${s.id}`, s.steps, { hook: hook.url, id: s.id }),
  ];
  // Prima le pagine senza accesso: se l'accesso non riesce, quelle restano.
  const flows = [
    ["benvenuto", safariWelcome(web.url)],
    ...list.filter((s) => s.auth === false).map(shot),
    ["accesso", safariLogin(web.url)],
    ...list.filter((s) => s.auth !== false).map(shot),
  ];
  const files = flows.map(([name, yaml]) => {
    const file = path.join(logs, `${name}.yaml`);
    fs.writeFileSync(file, yaml);
    return file;
  });
  const debug = ["--debug-output", path.join(logs, "maestro"), "--flatten-debug-output"];
  // Il passo della CI ha 15 minuti: si esce prima per chiudere server e web.
  await run("maestro", ["--device", udid, "test", "--no-reinstall-driver", ...debug, ...files], { timeout: 12 * 60_000 })
    .catch((error) => console.log(error.message));
  for (const { id } of list) if (!done.has(id)) console.log(`mancata (facoltativa): ${id}`);
} catch (error) {
  console.log(`catture Safari saltate: ${error.message}`);
} finally {
  hook?.stop();
  web?.stop();
  server?.stop();
}
