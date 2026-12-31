import { formatShare, LOCALE } from "@/lib/shared/format";

// Formati della web che usano opzioni di Intl ignorate da Hermes su iOS (PlatformIntlApple.mm).

/**
 * `formatCompactNumber` e `formatCompactCurrency` della web. Su iOS Hermes ignora
 * `notation: "compact"` e scriverebbe "1800 €" invece di "2K €": qui la scala è applicata a mano,
 * con le abbreviazioni italiane di CLDR.
 */
const SCALES = [[1, ""], [1e3, "K"], [1e6, "\u00a0Mln"], [1e9, "\u00a0Mld"]] as const;

function compact(value: number, digits: number) {
  // Sul valore arrotondato: 999.999 diventa "1 Mln", non "1000K".
  const [scale, suffix] = SCALES.find(([s]) => Number((Math.abs(value) / s).toFixed(digits)) < 1000) ?? SCALES[3];
  return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: digits }).format(value / scale) + suffix;
}

export const compactNumber = (value: number) => compact(value, 1);

/** Sotto i 10 € servono i centesimi, come sulla web. */
export const compactCurrency = (value: number) => `${compact(value, Math.abs(value) < 10 ? 2 : 0)}\u00a0€`;

/** `formatPercentChange` della web: su iOS manca `signDisplay` e i rincari perderebbero il "+". */
export function percentChange(value: number) {
  const text = formatShare(value, 1);
  if (!/[1-9]/.test(text)) return text.replace("-", "");
  return value > 0 ? `+${text}` : text;
}
