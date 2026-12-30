import { expect, test } from "vitest";
import { categoryTotals, mathLine } from "../src/ui/receipt-summary";

test("totali per categoria: eredità dallo scontrino, prezzo × quantità, senza categoria", () => {
  const item = (category: string | null, amount: number | null, unitPrice: number | null = null, quantity: number | null = null) =>
    ({ category, amount, unitPrice, quantity }) as never;
  expect(categoryTotals({ category: null, items: [item(null, 1), item("casa", null, 2, 3), item("casa", 0.1)] })).toEqual([
    { key: "casa", total: 6.1 },
    { key: "", total: 1 },
  ]);
  expect(categoryTotals({ category: "altro", items: [item(null, null, 2)] })).toEqual([{ key: "altro", total: 2 }]);
});

test("riga chiusa: quantità, prezzo e IVA", () => {
  expect(mathLine({ unitPrice: "1,50", quantity: "2", vatRate: "10" })).toBe("2 × 1,50 € · IVA 10%");
  expect(mathLine({ unitPrice: "1,50", quantity: " ", vatRate: "" })).toBe("Prezzo unitario 1,50 €");
  expect(mathLine({ unitPrice: "", quantity: "2", vatRate: "" })).toBe("Prezzo unitario non indicato");
});
