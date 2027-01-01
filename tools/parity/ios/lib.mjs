// Parti comuni: avvio del server di prova, passi delle schermate, controllo dei PNG.
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";

export const HERE = import.meta.dirname;
export const EMAIL = "prova@pitock.test";
export const PASSWORD = "password-finta";

export const env = (name) => {
  if (!process.env[name]) throw new Error(`variabile ${name} mancante`);
  return process.env[name];
};

/**
 * Esegue un comando senza bloccare Node: durante i flussi di Maestro questo processo deve
 * continuare a scrivere il log del server e a fare da proxy per la web.
 */
export const run = (command, args, options) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", ...options });
    child.on("error", reject);
    child.on("exit", (code, signal) =>
      code === 0 ? resolve() : reject(new Error(`${command}: ${signal ? `interrotto (${signal})` : `uscita ${code}`}`)),
    );
  });

/** Richiesta HTTPS che accetta solo la CA di prova. */
function secureFetch(url, ca, { method = "GET", headers = {}, body, timeout = 15_000 } = {}) {
  return new Promise((resolve, reject) => {
    const request = https.request(url, { method, headers, ca, timeout }, (response) => {
      const chunks = [];
      response.on("data", (c) => chunks.push(c));
      response.on("end", () =>
        resolve({
          status: response.statusCode,
          type: response.headers["content-type"] ?? "",
          text: async () => Buffer.concat(chunks).toString(),
        }),
      );
    });
    request.on("timeout", () => request.destroy(new Error("tempo scaduto")));
    request.on("error", reject);
    request.end(body);
  });
}

/** Avvia server.mjs e aspetta che sia pronto. `port: 0` sceglie una porta libera. */
export async function startServer({ webDir, certDir, port, log }) {
  fs.mkdirSync(path.dirname(log), { recursive: true });
  const child = spawn(process.execPath, ["--import", "tsx", path.join(HERE, "server.mjs")], {
    cwd: HERE,
    env: {
      ...process.env,
      TZ: "Europe/Rome",
      WEB_DIR: webDir,
      CERT_DIR: certDir,
      PORT: String(port),
      TSX_TSCONFIG_PATH: path.join(webDir, "tsconfig.json"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const out = fs.createWriteStream(log);
  child.stderr.pipe(out, { end: false });
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server non pronto, vedi ${log}`)), 60_000);
    child.stdout.on("data", (chunk) => {
      out.write(chunk);
      const ready = /server pronto: (\S+)/.exec(chunk);
      if (ready) {
        clearTimeout(timer);
        resolve(ready[1]);
      }
    });
    child.on("exit", (code) => reject(new Error(`server uscito (${code}), vedi ${log}`)));
  });
  const ca = fs.readFileSync(path.join(certDir, "ca.pem"));
  const fetch_ = (route, options) => secureFetch(url + route, ca, options);
  return {
    url,
    fetch: fetch_,
    async reset(scenario) {
      const response = await fetch_(`/__reset?scenario=${scenario}`, { timeout: 30_000 });
      if (response.status !== 200) throw new Error(`reset ${scenario}: ${response.status}`);
      return JSON.parse(await response.text());
    },
    stop: () => child.kill(),
  };
}

/**
 * pitock-web compilata, dietro HTTPS con lo stesso certificato: i cookie di sessione sono
 * Secure e Safari/WebKit non li accetta su http://localhost.
 */
export async function startWeb({ webDir, certDir, port, log }) {
  const inner = port + 1;
  const out = fs.openSync(log, "w");
  const next = spawn(path.join(webDir, "node_modules/.bin/next"), ["start", "-p", String(inner), "-H", "127.0.0.1"], {
    cwd: webDir,
    env: { ...process.env, TZ: "Europe/Rome", NODE_EXTRA_CA_CERTS: path.join(certDir, "ca.pem") },
    stdio: ["ignore", out, out],
  });
  const proxy = https.createServer(
    { key: fs.readFileSync(path.join(certDir, "server.key")), cert: fs.readFileSync(path.join(certDir, "server.pem")) },
    (req, res) => {
      const forward = http.request(
        { host: "127.0.0.1", port: inner, method: req.method, path: req.url,
          headers: { ...req.headers, "x-forwarded-proto": "https" } },
        (response) => {
          res.writeHead(response.statusCode, response.headers);
          response.pipe(res);
        },
      );
      forward.on("error", () => res.writeHead(502).end());
      req.pipe(forward);
    },
  );
  const stop = () => {
    next.kill();
    proxy.closeAllConnections();
    proxy.close();
  };
  await new Promise((done, fail) => proxy.once("error", fail).listen(port, done));
  for (let i = 0; ; i++) {
    if (await fetch(`http://127.0.0.1:${inner}/login`).then((r) => r.ok, () => false)) break;
    if (i === 60) {
      stop();
      throw new Error(`pitock-web non risponde, vedi ${log}`);
    }
    await new Promise((done) => setTimeout(done, 1000));
  }
  return { url: `https://localhost:${port}`, stop };
}

/**
 * Server locale chiamato dai flussi di Maestro (runScript): `steps[nome](id)` prepara o fotografa una
 * schermata. Così tutte girano nella stessa sessione, senza riavviare Maestro ogni volta.
 */
export async function startHook(steps) {
  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://127.0.0.1");
      response.end(await steps[url.pathname.slice(1)](url.searchParams.get("id")));
    } catch (error) {
      console.error(error);
      response.writeHead(500).end(error.message);
    }
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${server.address().port}`, stop: () => server.close() };
}

/** Passo `open` dell'hook: su un runner lento `simctl openurl` scade anche se l'app si apre. Qui non si aspetta: decide l'attesa nel flusso. */
export const openLink = (udid) => (url) => {
  spawn("xcrun", ["simctl", "openurl", udid, url], { stdio: ["ignore", "ignore", "inherit"] }).on("error", console.error);
  return "";
};

export const screens = () => JSON.parse(fs.readFileSync(path.join(HERE, "screens.json"), "utf8"));

/** Ogni voce di screens.json diventa uno scatto per variante. */
export function shots() {
  const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
  return screens()
    .flatMap(({ name, variants = ["default"], auth = true, path: route, steps = [], states = {} }) =>
      variants.map((state) => ({
        id: `${name}__${state}`,
        auth,
        route,
        scenario: ["empty", "error", "loading", "processing"].includes(state) ? state : "default",
        theme: state === "dark" ? "dark" : "light",
        steps: [...(states[state]?.steps ?? steps), ...(state === "scroll" ? [{ scrollEnd: true }] : [])],
      })),
    )
    .filter((shot) => !only || only.test(shot.id));
}

/** Tema del simulatore per le prove e le catture con id che finisce in "-scuro". */
export const themeOf = (id) => (id.endsWith("-scuro") ? "dark" : "light");

/** Larghezza e altezza dall'intestazione del PNG. */
export function pngSize(file) {
  const head = fs.readFileSync(file).subarray(16, 24);
  return { width: head.readUInt32BE(0), height: head.readUInt32BE(4) };
}
