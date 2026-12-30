/** Ingressi della dashboard, come DashboardView.tsx della web: solo funzioni di shared. */
import { filterDataset, receiptAmounts, type CategoryLine, type Dataset, type DatasetFilters } from "@/lib/shared/dataset";
import { FORECAST_HISTORY_MONTHS, type DailySpend } from "@/lib/shared/forecast";
import { toRomeDateInput } from "@/lib/shared/format";
import { lastDay, shiftMonth, ymd } from "@/lib/shared/period";

/** Storico della previsione: i mesi interi prima di quello in corso, più il mese in corso. */
export function historyRange(today: string) {
  const [year, month] = today.split("-").map(Number) as [number, number];
  const start = shiftMonth(year, month, -FORECAST_HISTORY_MONTHS);
  return { from: ymd(start.year, start.month, 1), to: ymd(year, month, lastDay(year, month)) };
}

/** Spese per la previsione, una per scontrino, con gli importi che contano per i filtri. */
export function toSpends(dataset: Dataset, filters: DatasetFilters): DailySpend[] {
  const { receipts, items } = filterDataset(dataset, filters);
  const amounts = receiptAmounts(receipts, items, filters.category);
  return receipts.map((r) => ({
    day: toRomeDateInput(new Date(r.date)),
    amount: amounts.get(r.id) ?? 0,
    merchant: r.merchantName,
  }));
}

export function lineLabel(line: CategoryLine): string {
  if (line.kind === "item") return line.label ?? "";
  if (line.kind === "receipt") return "Scontrino senza righe";
  return line.amount < 0 ? "Sconti e arrotondamenti" : "Altre voci dello scontrino";
}
