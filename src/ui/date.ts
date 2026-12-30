// Conversioni del campo data. Si scambiano solo anno, mese, giorno, ora e minuti nel fuso del
// telefono (quello del selettore di sistema): mai istanti né ISO in UTC.

const VALUE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/;
const MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const two = (n: number) => String(n).padStart(2, "0");

/** "aaaa-mm-gg[Thh:mm]" -> Date locale (mezzogiorno se manca l'ora); `fallback` se vuoto. */
export function parseFieldDate(value: string, fallback: Date): Date {
  const m = VALUE.exec(value);
  return m ? new Date(+m[1]!, +m[2]! - 1, +m[3]!, m[4] ? +m[4] : 12, m[5] ? +m[5] : 0) : fallback;
}

/** Date locale -> valore dell'input web: "aaaa-mm-gg" o "aaaa-mm-ggThh:mm". */
export function formatFieldDate(d: Date, mode: "date" | "datetime"): string {
  const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  return mode === "date" ? day : `${day}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

/**
 * Valore di "Imposta": se la data non è cambiata resta `value` com'è. Un'ora che il passaggio
 * all'ora legale salta (02:30) in una Date diventa 03:30 e non va riscritta così.
 */
export function confirmedFieldValue(value: string, draft: Date, mode: "date" | "datetime"): string {
  const unchanged = value !== "" && parseFieldDate(value, draft).getTime() === draft.getTime();
  return unchanged ? value : formatFieldDate(draft, mode);
}

/** Testo del campo come Safari iOS in it-IT (data media, ora breve); "" se vuoto. */
export function fieldDateText(value: string): string {
  const m = VALUE.exec(value);
  if (!m) return "";
  const day = `${+m[3]!} ${MONTHS[+m[2]! - 1]} ${m[1]}`;
  return m[4] ? `${day}, ${m[4]}:${m[5]}` : day;
}
