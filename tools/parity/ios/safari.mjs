// Controlli nativi (select, data, checkbox, radio) con Safari nello stesso simulatore.
// Facoltativo: segnala cosa manca ma esce sempre con 0. Va eseguito dopo run-app.mjs.
// Variabili: WEB_DIR (già compilata), CERT_DIR; facoltativa OUT.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { safariFlow, safariLogin } from "./flows.mjs";
import { env, HERE, run, startServer, startWeb } from "./lib.mjs";

const OUT = process.env.OUT ?? path.join(HERE, "out");
const logs = path.join(OUT, "logs/safari");
for (const dir of [logs, path.join(OUT, "safari")]) fs.mkdirSync(dir, { recursive: true });
const list = JSON.parse(fs.readFileSync(path.join(HERE, "safari.json"), "utf8"));

let server, web;
try {
  const udid = fs.readFileSync(path.join(OUT, "simulator.txt"), "utf8").trim();
  const simctl = (...args) => execFileSync("xcrun", ["simctl", ...args], { stdio: "inherit" });
  const webDir = path.resolve(env("WEB_DIR"));
  const certDir = path.resolve(env("CERT_DIR"));
  server = await startServer({ webDir, certDir, port: Number(process.env.PORT ?? 8443), log: path.join(logs, "server.log") });
  web = await startWeb({ webDir, certDir, port: Number(process.env.WEB_PORT ?? 3100), log: path.join(logs, "next.log") });
  simctl("bootstatus", udid, "-b");
  simctl("ui", udid, "appearance", "light");

  const maestro = async (id, yaml) => {
    const file = path.join(logs, `${id}.yaml`);
    fs.writeFileSync(file, yaml);
    const debug = ["--debug-output", path.join(logs, id), "--flatten-debug-output"];
    await run("maestro", ["--device", udid, "test", "--no-reinstall-driver", ...debug, file], { timeout: 240_000 });
  };

  let logged = false;
  // Prima le pagine senza accesso: se l'accesso non riesce, quelle restano.
  for (const shot of [...list].sort((a, b) => Number(a.auth !== false) - Number(b.auth !== false))) {
    try {
      await server.reset("default");
      if (shot.auth !== false && !logged) {
        await maestro("accesso", safariLogin(web.url));
        logged = true;
      }
      // Indirizzo sempre diverso: Safari ricarica anche se la pagina è già aperta.
      await maestro(shot.id, safariFlow(`${web.url}${shot.path}?scatto=${shot.id}`, shot.steps));
      simctl("io", udid, "screenshot", path.join(OUT, "safari", `${shot.id}.png`));
      console.log(`ok ${shot.id}`);
    } catch (error) {
      console.log(`mancata (facoltativa): ${shot.id} ${error.message.split("\n")[0]}`);
      try {
        simctl("io", udid, "screenshot", path.join(logs, `${shot.id}__fallita.png`));
      } catch {}
      // Senza accesso le altre pagine protette fallirebbero tutte allo stesso modo.
      if (shot.auth !== false && !logged) break;
    }
  }
} catch (error) {
  console.log(`catture Safari saltate: ${error.message}`);
} finally {
  web?.stop();
  server?.stop();
}
