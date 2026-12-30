/**
 * Tacche "nice" dell'asse numerico di recharts 3 (YAxis con domain [0, "auto"], tickCount 5,
 * niceTicks "auto" = adaptive): stesso algoritmo di getNiceTickValues/getAdaptiveStep di
 * recharts, con l'aritmetica decimale sostituita da arrotondamenti a 12 cifre.
 * Il dominio dell'asse diventa [prima tacca, ultima tacca].
 */
const fix = (v: number) => Number(v.toPrecision(12));
const digitCount = (v: number) => (v === 0 ? 1 : Math.floor(Math.log10(Math.abs(v))) + 1);

function adaptiveStep(rough: number, correction: number) {
  if (rough <= 0) return 0;
  const digits = digitCount(rough);
  const pow = 10 ** digits;
  const scale = digits !== 1 ? 0.05 : 0.1;
  return fix(fix((Math.ceil(fix(rough / pow / scale)) + correction) * scale) * pow);
}

function calculateStep(min: number, max: number, count: number, correction = 0): { step: number; lo: number; hi: number } {
  const step = adaptiveStep(fix((max - min) / (count - 1)), correction);
  let middle: number;
  if (min <= 0 && max >= 0) middle = 0;
  else {
    middle = fix((min + max) / 2);
    middle = fix(middle - (middle % step));
  }
  let below = Math.ceil(fix((middle - min) / step));
  let up = Math.ceil(fix((max - middle) / step));
  const scaled = below + up + 1;
  if (scaled > count) return calculateStep(min, max, count, correction + 1);
  if (scaled < count) {
    if (max > 0) up += count - scaled;
    else below += count - scaled;
  }
  return { step, lo: fix(middle - below * step), hi: fix(middle + up * step) };
}

export function niceTicks(max: number, min = 0, count = 5): number[] {
  if (min === max) {
    // getTickOfSingleValue: passo 1 intorno al valore (0 → 0..count-1)
    const mid = min === 0 ? Math.floor((count - 1) / 2) : Math.floor(min);
    return Array.from({ length: count }, (_, i) => mid + i - Math.floor((count - 1) / 2));
  }
  const { step, lo, hi } = calculateStep(Math.min(min, max), Math.max(min, max), Math.max(count, 2));
  const out: number[] = [];
  for (let v = lo; v < hi + step * 0.1 && out.length < 1000; v = fix(v + step)) out.push(v);
  return out;
}

/** Curva `type="monotone"` di recharts (d3 curveMonotoneX): tangenti senza sovraelongazioni. */
export function monotonePath(points: readonly (readonly [number, number])[]): string {
  if (points.length === 0) return "";
  const slope = points.slice(1).map(([x, y], i) => (y - points[i]![1]) / (x - points[i]![0] || 1));
  const sign = (v: number) => (v < 0 ? -1 : 1);
  const tangent = points.map((_, i) => {
    if (i === 0 || i === points.length - 1) return 0;
    const h0 = points[i]![0] - points[i - 1]![0], h1 = points[i + 1]![0] - points[i]![0];
    const s0 = slope[i - 1]!, s1 = slope[i]!;
    const p = (s0 * h1 + s1 * h0) / (h0 + h1);
    return (sign(s0) + sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0;
  });
  const n = points.length - 1;
  if (n === 1) tangent[0] = tangent[1] = slope[0]!;
  else if (n > 1) {
    tangent[0] = (3 * slope[0]! - tangent[1]!) / 2;
    tangent[n] = (3 * slope[n - 1]! - tangent[n - 1]!) / 2;
  }
  return points.slice(1).reduce((d, [x, y], i) => {
    const [x0, y0] = points[i]!;
    const dx = (x - x0) / 3;
    return `${d} C ${x0 + dx} ${y0 + dx * tangent[i]!} ${x - dx} ${y - dx * tangent[i + 1]!} ${x} ${y}`;
  }, `M ${points[0]![0]} ${points[0]![1]}`);
}
