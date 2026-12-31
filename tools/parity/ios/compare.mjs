// Differenze web/app. Non fa fallire il job: si leggono negli artifact.
import fs from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { compare } from "../pixelmatch.mjs";
import { HERE, shots } from "./lib.mjs";

const OUT = process.env.OUT ?? path.join(HERE, "out");
const insets = JSON.parse(fs.readFileSync(path.join(OUT, "insets.json"), "utf8"));
fs.mkdirSync(path.join(OUT, "diff"), { recursive: true });

/** Solo l'area utile: l'app senza barra di stato e home indicator, che la web non ha. */
function crop(png, top, height) {
  const out = new PNG({ width: png.width, height });
  PNG.bitblt(png, out, 0, top, png.width, height, 0, 0);
  return out;
}

/** Media dei pixel fisici di ogni punto. */
function toPoints(png, scale) {
  const [w, h] = [png.width / scale, Math.floor(png.height / scale)];
  const data = new Float32Array(w * h * 3);
  for (let y = 0; y < h * scale; y++)
    for (let x = 0; x < png.width; x++)
      for (let c = 0; c < 3; c++)
        data[(Math.floor(y / scale) * w + Math.floor(x / scale)) * 3 + c] += png.data[(y * png.width + x) * 4 + c] / scale ** 2;
  return { w, h, data };
}

/** % di punti di `a` senza un colore simile in `b` entro 2 pt: il criterio di approvazione. */
function beyond(a, b, reach = 2, limit = 32) {
  let n = 0;
  for (let y = 0; y < a.h; y++)
    for (let x = 0; x < a.w; x++) {
      const i = (y * a.w + x) * 3;
      let found = false;
      for (let v = Math.max(0, y - reach); v <= Math.min(a.h - 1, y + reach) && !found; v++)
        for (let u = Math.max(0, x - reach); u <= Math.min(a.w - 1, x + reach) && !found; u++) {
          const j = (v * a.w + u) * 3;
          found = [0, 1, 2].every((c) => Math.abs(a.data[i + c] - b.data[j + c]) <= limit);
        }
      if (!found) n++;
    }
  return (100 * n) / (a.w * a.h);
}

const rows = ["| schermata | pixel diversi % | oltre 2 pt % |", "|---|---|---|"];
for (const { id } of shots()) {
  const [web, app] = ["web", "app"].map((side) => path.join(OUT, side, `${id}.png`));
  if (!fs.existsSync(web) || !fs.existsSync(app)) {
    rows.push(`| ${id} | manca ${fs.existsSync(web) ? "app" : "web"} | |`);
    continue;
  }
  try {
    const { scale, top, bottom, height } = insets;
    const useful = (height - top - bottom) * scale;
    const a = crop(PNG.sync.read(fs.readFileSync(web)), 0, useful);
    const b = crop(PNG.sync.read(fs.readFileSync(app)), top * scale, useful);
    const { diff, pct } = compare(a, b);
    fs.writeFileSync(path.join(OUT, "diff", `${id}.png`), PNG.sync.write(diff));
    const [p, q] = [toPoints(a, scale), toPoints(b, scale)];
    rows.push(`| ${id} | ${pct.toFixed(2)} | ${Math.max(beyond(p, q), beyond(q, p)).toFixed(2)} |`);
  } catch (error) {
    rows.push(`| ${id} | ${error.message} | |`);
  }
}
const report = [
  `Dispositivo: ${insets.device}. Confronto sull'area utile, senza barra di stato (${insets.top} pt) e home indicator (${insets.bottom} pt).`,
  "",
  ...rows,
  "",
].join("\n");
fs.writeFileSync(path.join(OUT, "confronto.md"), report);
console.log(report);
