import { expect, test } from "vitest";
import { formatCompactCurrency, formatCompactNumber, formatPercentChange } from "@/lib/shared/format";
import { compactCurrency, compactNumber, percentChange } from "@/ui/intl";

// Node ha ICU completo: i formati della web sono il riferimento.
test("formato compatto uguale a quello della web", () => {
  for (const v of [0, 0.4, 1.35, 5, 9.99, 12, 645.4, 999, 1000, 1449, 1800, 2600, 12_345, 645_400, 999_999, 1_800_000, 2_500_000_000, -1.4, -1800]) {
    expect(compactNumber(v), `numero ${v}`).toBe(formatCompactNumber(v));
    expect(compactCurrency(v), `importo ${v}`).toBe(formatCompactCurrency(v));
  }
});

test("variazione con il segno uguale a quella della web", () => {
  for (const v of [0, 0.04, -0.04, 0.05, 3, 12.5, -3, -12.55, 100, 1234.5]) expect(percentChange(v), String(v)).toBe(formatPercentChange(v));
});
