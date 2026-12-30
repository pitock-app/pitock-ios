import { describe, expect, it } from "vitest";
import { avoidabilityLines, deleteTarget, receiptTarget } from "@/lib/shared/avoidability";
import { withBankFacts } from "@/lib/shared/bank-facts";
import type { CategoryLine, Dataset } from "@/lib/shared/dataset";
import { dashboardView } from "@/lib/shared/view";
import { historyRange, lineLabel, toSpends } from "@/ui/dash-data";
// @ts-expect-error `?raw` di Vite restituisce il testo del file.
import source from "../src/app/(tabs)/index.tsx?raw";

const receipt = (id: string, total: number, extra: object = {}) => ({
  id, date: "2026-11-05T12:00:00.000Z", total, merchantName: "Lidl", merchantOriginal: null,
  category: "altro", avoidability: null, source: "camera", ...extra,
});
const item = (id: string, receiptId: string, extra: object = {}) => ({
  id, receiptId, amount: null, unitPrice: null, quantity: 1, description: "latte ps 1l", category: "alimentari",
  normalizedName: null, brand: null, size: null, sizeUnit: null, avoidability: null, ...extra,
});
const data = (receipts: object[], items: object[] = []) => ({ receipts, items, truncated: false }) as unknown as Dataset;
const sum = (lines: CategoryLine[]) => Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
const spent = (d: Dataset, f: Parameters<typeof toSpends>[1]) => toSpends(d, f).reduce((s, x) => s + x.amount, 0);

describe("dati della dashboard", () => {
  it("riga senza importo ma con prezzo e quantità: 6 alla riga, 4 al resto, niente cestino sul resto", () => {
    const d = data([receipt("r", 10)], [item("i", "r", { unitPrice: 3, quantity: 2, avoidability: "essenziale" })]);
    const view = dashboardView(d, {}, "month");
    expect(view.summary.byCategory.map((c) => [c.category, c.total])).toEqual([["alimentari", 6], ["altro", 4]]);
    expect(view.lines.map((l) => [lineLabel(l), l.amount, deleteTarget(l)])).toEqual([
      [expect.stringMatching(/latte ps 1l/i), 6, { target: "item", id: "i" }],
      ["Altre voci dello scontrino", 4, null],
    ]);
    expect(sum(avoidabilityLines(view.lines, "essenziale"))).toBe(6);
  });

  it("filtro categoria: conta le righe della categoria, non il resto", () => {
    const d = data([receipt("r", 10, { category: "casa" })], [item("i", "r", { amount: 6 })]);
    const view = dashboardView(d, { category: "casa" }, "month");
    expect(view.summary.totals).toEqual({ total: 10, nReceipts: 1, average: 10 });
    expect(sum(view.lines)).toBe(10);
    expect(spent(d, { category: "casa" })).toBe(10);
  });

  it("sconti, scontrini senza righe e banca: totali e destinatari", () => {
    const d = withBankFacts(
      data([receipt("s", 8), receipt("v", 5, { merchantName: null })], [item("i", "s", { amount: 10 })]),
      [receipt("bank:7", 20, { source: "bank" })] as never,
    );
    const view = dashboardView(d, {}, "month");
    expect(view.summary.totals).toEqual({ total: 33, nReceipts: 3, average: 11 });
    expect(sum(view.lines)).toBe(33);
    expect(spent(d, {})).toBe(33);
    const targets = Object.fromEntries(view.lines.map((l) => [`${l.receiptId} ${lineLabel(l)}`, deleteTarget(l)]));
    expect(targets).toMatchObject({
      "s Sconti e arrotondamenti": null,
      "v Scontrino senza righe": { target: "receipt", id: "v" },
      "bank:7 Scontrino senza righe": { target: "bank", id: "7" },
    });
    expect(receiptTarget(view.lines.find((l) => l.itemId === "i")!)).toEqual({ target: "receipt", id: "s" });
  });

  it("storico della previsione: mesi interi fino a fine mese, anche tra due anni", () => {
    expect(historyRange("2027-02-10")).toEqual({ from: "2026-08-01", to: "2027-02-28" });
  });
});

// I calcoli di analytics.ts raggruppano diversamente dalla web: il cestino colpiva lo scontrino intero.
it("la dashboard usa il calcolo della web", () => {
  expect(source).not.toContain("@/lib/analytics");
  expect(source).toContain("dashboardView(");
});
