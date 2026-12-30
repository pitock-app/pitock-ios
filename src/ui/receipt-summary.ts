import type { ItemForm } from "@/lib/receipt-form";
import type { components } from "@/lib/schema";

type Extraction = components["schemas"]["ExtractionDetail"];

/**
 * categoryTotals della web: totali per categoria delle righe (quelle senza seguono lo scontrino;
 * `key` vuota = senza categoria), dal più alto.
 */
export function categoryTotals(e: Pick<Extraction, "items" | "category">) {
  const totals = new Map<string, number>();
  for (const i of e.items) {
    const key = i.category ?? e.category ?? "";
    const amount = i.amount ?? (i.unitPrice != null ? i.unitPrice * (i.quantity ?? 1) : 0);
    totals.set(key, (totals.get(key) ?? 0) + amount);
  }
  return [...totals.entries()]
    .map(([key, total]) => ({ key, total: Math.round(total * 100) / 100 }))
    .sort((a, b) => b.total - a.total);
}

/** Seconda riga di una riga chiusa (mathLine della web). */
export function mathLine(item: Pick<ItemForm, "unitPrice" | "quantity" | "vatRate">): string {
  const price = item.unitPrice.trim();
  const quantity = item.quantity.trim();
  const base = !price ? "Prezzo unitario non indicato" : quantity ? `${quantity} × ${price} €` : `Prezzo unitario ${price} €`;
  return item.vatRate.trim() ? `${base} · IVA ${item.vatRate.trim()}%` : base;
}
