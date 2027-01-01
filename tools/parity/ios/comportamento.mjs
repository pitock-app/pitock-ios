// Prove di comportamento sull'app: gesti, tastiera, deep link, ritorno dallo sfondo. Una foto e un video per prova.
// Facoltativo: segnala cosa non riesce ma esce sempre con 0. Va eseguito dopo run-app.mjs, che lascia il simulatore acceso.
// Variabili: WEB_DIR, CERT_DIR; facoltativa OUT.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { behaviourFlows, HOOK, loginFlow } from "./flows.mjs";
import { env, HERE, openLink, run, startHook, startServer, themeOf } from "./lib.mjs";

const OUT = process.env.OUT ?? path.join(HERE, "out");
const dir = path.join(OUT, "comportamento");
const logs = path.join(OUT, "logs/comportamento");
for (const d of [dir, logs]) fs.mkdirSync(d, { recursive: true });

let server, hook, video;
/** Chiude il video in corso: simctl lo completa solo con SIGINT. */
const stopVideo = async () => {
  if (!video) return;
  const ended = new Promise((done) => video.once("exit", done));
  if (video.exitCode === null && video.kill("SIGINT")) await ended;
  video = undefined;
};
try {
  const udid = fs.readFileSync(path.join(OUT, "simulator.txt"), "utf8").trim();
  const simctl = (...args) => execFileSync("xcrun", ["simctl", ...args], { stdio: "inherit" });
  server = await startServer({
    webDir: env("WEB_DIR"), certDir: env("CERT_DIR"), port: Number(process.env.PORT ?? 8443), log: path.join(logs, "server.log"),
  });
  const { receipts } = await server.reset("default");

  const done = new Set();
  hook = await startHook({
    open: openLink(udid),
    // Se la prova precedente è fallita, il suo video è ancora in corso.
    async before(id) {
      await stopVideo();
      simctl("ui", udid, "appearance", themeOf(id));
      video = spawn("xcrun", ["simctl", "io", udid, "recordVideo", "--codec", "h264", "--force", path.join(dir, `${id}.mp4`)], { stdio: ["ignore", "inherit", "pipe"] });
      video.on("error", (error) => console.log(`video ${id}: ${error.message}`));
      // simctl avvisa quando la registrazione parte davvero: senza attesa si perdono le prime animazioni.
      await new Promise((ready) => {
        const timer = setTimeout(ready, 15_000);
        video.stderr.on("data", (chunk) => {
          process.stderr.write(chunk);
          if (/recording started/i.test(chunk)) { clearTimeout(timer); ready(); }
        });
      });
      return "";
    },
    async after(id) {
      simctl("io", udid, "screenshot", path.join(dir, `${id}.png`));
      await stopVideo();
      done.add(id);
      console.log(`ok ${id}`);
    },
  });
  fs.writeFileSync(path.join(logs, "hook.js"), HOOK);
  const checks = behaviourFlows(receipts[1], hook.url);
  const files = [["accesso", loginFlow(hook.url)], ...checks].map(([name, yaml]) => {
    const file = path.join(logs, `${name}.yaml`);
    fs.writeFileSync(file, yaml);
    return file;
  });
  const debug = ["--debug-output", path.join(logs, "maestro"), "--flatten-debug-output"];
  // Il passo della CI ha 20 minuti: si esce prima per chiudere il server.
  await run("maestro", ["--device", udid, "test", "--no-reinstall-driver", ...debug, ...files], { timeout: 17 * 60_000 })
    .catch((error) => console.log(error.message));
  for (const [id] of checks) if (!done.has(id)) console.log(`non riuscita: ${id}`);
} catch (error) {
  console.log(`prove di comportamento saltate: ${error.message}`);
} finally {
  await stopVideo();
  hook?.stop();
  server?.stop();
}
