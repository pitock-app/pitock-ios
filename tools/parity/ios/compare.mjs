// Differenze web/app. Non fa fallire il job: si leggono negli artifact.
import fs from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { compare } from "../pixelmatch.mjs";
import { HERE, shots } from "./lib.mjs";

const OUT = process.env.OUT ?? path.join(HERE, "out");
const insets = JSON.parse(fs.readFileSync(path.join(OUT, "insets.json"), "utf8"));
fs.mkdirSync(path.join(OUT, "diff"), { recursive: true });

// Quota di pixel rossi (diversi) nelle righe [from, to).
function share(diff, from, to) {
  let n = 0;
  for (let i = from * diff.width * 4; i < to * diff.width * 4; i += 4)
    if (diff.data[i] === 255 && diff.data[i + 1] === 0 && diff.data[i + 2] === 0) n++;
  return ((100 * n) / (diff.width * (to - from))).toFixed(2);
}

const rows = ["| schermata | totale % | area alta % | contenuto % | area bassa % |", "|---|---|---|---|---|"];
for (const { id } of shots()) {
  const [web, app] = ["web", "app"].map((side) => path.join(OUT, side, `${id}.png`));
  if (!fs.existsSync(web) || !fs.existsSync(app)) {
    rows.push(`| ${id} | manca ${fs.existsSync(web) ? "app" : "web"} | | | |`);
    continue;
  }
  try {
    const { diff, pct } = compare(PNG.sync.read(fs.readFileSync(web)), PNG.sync.read(fs.readFileSync(app)));
    fs.writeFileSync(path.join(OUT, "diff", `${id}.png`), PNG.sync.write(diff));
    const top = insets.top * insets.scale;
    const bottom = diff.height - insets.bottom * insets.scale;
    rows.push(
      `| ${id} | ${pct.toFixed(2)} | ${share(diff, 0, top)} | ${share(diff, top, bottom)} | ${share(diff, bottom, diff.height)} |`,
    );
  } catch (error) {
    rows.push(`| ${id} | ${error.message} | | | |`);
  }
}
const report = [
  `Dispositivo: ${insets.device}. Area alta ${insets.top} pt e bassa ${insets.bottom} pt (nominali):`,
  "lì le differenze possono venire dalla safe area, che la web non ha. Nulla è mascherato.",
  "",
  ...rows,
  "",
].join("\n");
fs.writeFileSync(path.join(OUT, "confronto.md"), report);
console.log(report);
