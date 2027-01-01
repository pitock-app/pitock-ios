import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { batchFlow, behaviourFlows, loginFlow, logoutFlow, safariFlow, safariLogin, shotFlow } from "./flows.mjs";
import { run, shots } from "./lib.mjs";

test("ogni schermata di screens.json diventa un flusso", () => {
  const list = shots();
  assert.equal(new Set(list.map((s) => s.id)).size, list.length);
  for (const shot of list) {
    assert.equal(typeof shot.route.app, "string", shot.id);
    assert.equal(typeof shot.route.web, "string", shot.id);
    assert.match(shotFlow(shot, shot.route.app, "http://h"), /^appId: app\.pitock\n---\n- stopApp[^]*open\?id=pitock:/);
    assert.match(batchFlow(shot, "http://h"), /runScript:[^]*before\?id=[^]*stopApp[^]*output\.route[^]*waitForAnimationToEnd\n- runScript:[^]*after\?id=/);
  }
  // Senza attesa, sullo splash l'accesso verrebbe saltato.
  for (const flow of [loginFlow("http://h"), logoutFlow("http://h")]) assert.match(flow, /extendedWaitUntil:[^]*Entra in Pitock[^]*runFlow:/);
});

test("catture Safari: ogni voce diventa un flusso", () => {
  const list = JSON.parse(fs.readFileSync(new URL("safari.json", import.meta.url), "utf8"));
  for (const shot of list) assert.match(safariFlow(`https://localhost:3100${shot.path}`, shot.steps), /mobilesafari/);
  assert.ok(safariLogin("https://localhost:3100"));
});

test("run: riporta uscita diversa da zero e tempo scaduto, senza bloccare Node", async () => {
  let ticks = 0;
  const timer = setInterval(() => ticks++, 10);
  await run("sleep", ["0.2"]);
  clearInterval(timer);
  assert.ok(ticks > 5);
  await assert.rejects(run("false", []), /uscita 1/);
  await assert.rejects(run("sleep", ["5"], { timeout: 100 }), /interrotto/);
});

test("prove di comportamento: ogni flusso apre l'app e scatta", () => {
  for (const [id, yaml] of behaviourFlows("abc", "http://127.0.0.1:1")) assert.match(yaml, new RegExp(`open\\?id=pitock:[\\s\\S]*after\\?id=${id}`));
});
