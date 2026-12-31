import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState, type ComponentProps } from "react";
import { Keyboard, Pressable, ScrollView, View } from "react-native";
import {
  Badge, Button, Details, EmptyState, ErrorCard, Input, Screen, Section, Select, Skeleton, Spinner, Txt,
} from "@/ui/components";
import {
  AxisLine, categoryColor, ChartCard, Chip, ColumnChart, DashSection, DataRows, Donut, Gauge, Heatmap,
  HighlightCard, Hero, MultiLine, RankBars, Sankey, Scatter, StackedBar,
  useDashboardLayout,
} from "@/ui/dash";
import { AnimatedNumber, BarList } from "@/ui/charts";
import { PeriodBar } from "@/ui/period-bar";
import { LineActions, type EntryEdit } from "@/ui/entry-editor";
import { Icon } from "@/ui/icons";
import { useTheme, type Theme } from "@/ui/theme";
import { ApiError, queueErrorMessage } from "@/lib/errors";
import { alpha, tokens } from "@/ui/tokens";
import { api } from "@/lib/api";
import { unwrap } from "@/lib/client";
import { loadDataset } from "@/lib/dataset";
import { capitalize, CATEGORIES, dayKey, formatDate, SOURCE_LABEL } from "@/lib/format";
import {
  formatCurrency as money, formatDayRange, formatNumber, formatPeriodKey,
  formatShare, formatShortDay, toRomeDateInput,
} from "@/lib/shared/format";
import {
  currentRange, filtersFromRange, granularityOf, periodKeys as periodKeysOf, type DashboardFilters,
} from "@/lib/shared/dashboard-period";
import { storeOptions, type CategoryLine, type Dataset, type DatasetFilters } from "@/lib/shared/dataset";
import {
  AVOIDABILITY_BUCKETS, avoidabilityByPeriod, avoidabilityLines, type AvoidabilityBucket, type AvoidabilityTotals,
} from "@/lib/shared/avoidability";
import { forecastRange, type RangeForecast } from "@/lib/shared/forecast";
import { addDays } from "@/lib/shared/period";
import { historyRange, lineLabel, toSpends } from "@/ui/dash-data";
import { dashboardView } from "@/lib/shared/view";
import { personalInflation, spendingFlow, weekdayOf } from "@/lib/shared/insights";
import {
  formatComparison, priceChanges, priceHistory, savingsRanking, savingTips, storeComparison,
} from "@/lib/shared/product-insights";
import { compactCurrency, percentChange } from "@/ui/intl";
import { CATEGORY_LABEL } from "@/ui/labels";

// Yoga allinea sulla baseline prima dello spostamento che `Txt` dà al 5xl (48/48): i testi accanto lo seguono.
const SCORE_DROP = 4.6;
const WEEKDAYS = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"];

/**
 * I momenti del periodo da scorrere, con aggancio all'inizio di ogni card (snap-mandatory). La web non
 * ha scroll-padding: la prima card si aggancia al bordo dello schermo, non a 16.
 */
function Highlights({ items }: { items: Omit<ComponentProps<typeof HighlightCard>, "index">[] }) {
  const [offsets, setOffsets] = useState<number[]>([]);
  const [width, setWidth] = useState(0);
  const [natural, setNatural] = useState(0);
  // Lo snap della web scorre di 16 solo se c'è abbastanza contenuto: con poche card il padding resta.
  const left = 16 - Math.min(16, Math.max(0, natural - width));
  return (
    <ScrollView
      horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToOffsets={offsets} snapToStart={false}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)} onContentSizeChange={(w) => setNatural(w - left + 16)}
      style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 12, paddingLeft: left, paddingRight: 16, paddingBottom: 8 }}
    >
      {items.map((p, i) => (
        <View
          key={p.label}
          onLayout={(e) => {
            const { x } = e.nativeEvent.layout;
            setOffsets((prev) => (prev[i] === x ? prev : Object.assign([...prev], { [i]: x })));
          }}
        >
          <HighlightCard index={i} {...p} />
        </View>
      ))}
    </ScrollView>
  );
}

const day = (key: string) => formatDate(`${key}T12:00:00Z`);
const short = formatShortDay;
const monthShort = (month: string) => formatPeriodKey(month, "short");
type Filters = { store: string | null; category: NonNullable<DatasetFilters["category"]> | null };
const receipts = (n: number) => (n === 1 ? "1 scontrino" : `${n} scontrini`);
/** Chiave degli scontrini senza esercente (TopMerchants della web). */
const WITHOUT = "__senza-esercente__";

/** Dettaglio di un grafico (LineDrill): torna indietro, "N voci · totale" e le voci nell'ordine ricevuto. */
function LineDrill({
  lines, color, backLabel, onBack, edit,
}: { lines: CategoryLine[]; color: string; backLabel: string; onBack: () => void; edit: EntryEdit }) {
  const router = useRouter();
  const total = lines.reduce((sum, l) => sum + l.amount, 0);
  return (
    <View style={{ gap: 12 }}>
      <Button
        variant="ghost" size="sm" icon="chevron-left" style={{ height: 44, alignSelf: "flex-start" }}
        // Chiude la tastiera: il nome scritto a metà si salva (LineActions).
        onPress={() => { Keyboard.dismiss(); onBack(); }}
      >
        {backLabel}
      </Button>
      {lines.length === 0 ? (
        <Txt size="sm" tone="muted" style={{ textAlign: "center", paddingVertical: 24 }}>Nessuna voce da mostrare.</Txt>
      ) : (
        <>
          <Txt size="sm" tone="muted" style={{ fontVariant: ["tabular-nums"] }}>
            {lines.length === 1 ? "1 voce" : `${lines.length} voci`} · {money(total)}
          </Txt>
          <BarList
            rows={lines.map((l) => ({
              key: l.key, label: lineLabel(l), value: l.amount, color,
              detail: [
                day(l.day), l.merchant,
                l.quantity !== null && l.quantity !== 1
                  ? `× ${formatNumber(l.quantity, Number.isInteger(l.quantity) ? 0 : 3)}`
                  : null,
              ].filter(Boolean).join(" · "),
              onPress: l.receiptId.startsWith("bank:") ? undefined : () => router.push({ pathname: "/receipt/[id]", params: { id: l.receiptId } }),
              // La chiave azzera il campo quando i dati tornano dal server.
              action: <LineActions key={`${l.key}-${l.merchant}`} line={l} label={lineLabel(l)} edit={edit} />,
            }))}
          />
        </>
      )}
    </View>
  );
}

type Summary = ReturnType<typeof dashboardView>["summary"];

function Merchants({
  summary, lines, colorOf, open, setOpen,
}: { summary: Summary; lines: CategoryLine[]; colorOf: (s: string) => string; open: string | null; setOpen: (k: string | null) => void }) {
  const t = useTheme();
  const { topMerchants: rows, withoutMerchant, totals } = summary;
  if (open) {
    return (
      <LineDrill
        lines={lines.filter((l) => (l.merchant ?? WITHOUT) === open)} edit="merchant" backLabel="Tutti gli esercenti"
        onBack={() => setOpen(null)} color={open === WITHOUT ? t.mutedForeground : colorOf(open)}
      />
    );
  }
  if (rows.length === 0 && !withoutMerchant) return none("Nessun dato nel periodo.");
  const detail = (n: number, amount: number) =>
    `${receipts(n)} · ${formatShare(totals.total > 0 ? (amount / totals.total) * 100 : 0)}`;
  return (
    <>
      <RankBars
        onPress={setOpen}
        rows={[
          ...rows.map((x) => ({
            key: x.merchantName, label: x.merchantName, value: x.total, color: colorOf(x.merchantName),
            detail: detail(x.nReceipts, x.total),
          })),
          // In fondo, in grigio, gli scontrini senza esercente.
          ...(withoutMerchant
            ? [{ key: WITHOUT, label: "Senza negozio", value: withoutMerchant.total, color: t.mutedForeground, detail: detail(withoutMerchant.nReceipts, withoutMerchant.total) }]
            : []),
        ]}
      />
      {rows.length > 0 ? (
        <Txt size="xs" tone="muted">Scegli un esercente per vedere le sue voci e correggerne il nome.</Txt>
      ) : null}
    </>
  );
}

const categoryName = (c: string) => CATEGORY_LABEL[c as keyof typeof CATEGORY_LABEL] ?? capitalize(c);

function Categories({
  rows, lines, open, setOpen,
}: { rows: Summary["byCategory"]; lines: CategoryLine[]; open: string | null; setOpen: (key: string | null) => void }) {
  const t = useTheme();
  if (rows.length === 0) return none("Nessun dato nel periodo.");
  if (open && rows.some((r) => r.category === open)) {
    return (
      <LineDrill
        lines={lines.filter((l) => l.category === open)} edit="category" backLabel="Tutte le categorie"
        color={categoryColor(open, t)} onBack={() => setOpen(null)}
      />
    );
  }
  return (
    <Donut
      onPress={setOpen}
      hint="Scegli una categoria per vedere le sue voci, riga per riga."
      slices={rows.map((r) => ({
        key: r.category, label: categoryName(r.category), value: r.total, color: categoryColor(r.category, t),
      }))}
    />
  );
}

const levelColors = (t: Theme): Record<AvoidabilityBucket, string> => ({ ...t.avoid, unclassified: t.mutedForeground });
const LEVEL_OPACITY = (l: AvoidabilityBucket) => (l === "unclassified" ? 0.35 : 1);
const levelName = (l: AvoidabilityBucket) => (l === "unclassified" ? "Non classificato" : capitalize(l));

function AvoidabilityOverview({
  totals, lines, open, setOpen,
}: { totals: AvoidabilityTotals; lines: CategoryLine[]; open: AvoidabilityBucket | null; setOpen: (l: AvoidabilityBucket | null) => void }) {
  const t = useTheme();
  const LEVEL_COLOR = levelColors(t);
  const { amounts, index } = totals;
  const levels = AVOIDABILITY_BUCKETS.filter((l) => amounts[l] > 0);
  const total = AVOIDABILITY_BUCKETS.reduce((s, l) => s + Math.max(amounts[l], 0), 0);
  const none_ = none("Nessuna spesa classificata nel periodo. Gli scontrini estratti da ora in poi vengono classificati; per i precedenti rilancia l'estrazione.");
  if (open && levels.includes(open)) {
    return (
      <LineDrill
        lines={avoidabilityLines(lines, open)} edit="avoidability" color={LEVEL_COLOR[open]}
        backLabel="Tutti i livelli" onBack={() => setOpen(null)}
      />
    );
  }
  if (index === null && levels.length === 0) return none_;
  return (
    <View style={{ gap: 16 }}>
      {index === null ? none_ : (
        <View style={{ flexDirection: "row", alignItems: "baseline", columnGap: 12, rowGap: 4, flexWrap: "wrap" }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
            <Txt size="5xl" weight="semibold" style={{ fontVariant: ["tabular-nums"] }}>{formatNumber(Math.round(index), 0)}</Txt>
            <Txt tone="muted" style={{ top: SCORE_DROP }}>su 100</Txt>
          </View>
          <Txt tone="muted" size="sm" style={{ top: SCORE_DROP }}>{money(totals.avoidable)} evitabili nel periodo</Txt>
        </View>
      )}
      <StackedBar parts={levels.map((l) => ({ value: amounts[l], color: LEVEL_COLOR[l], opacity: LEVEL_OPACITY(l), onPress: () => setOpen(l) }))} />
      <View style={{ gap: 4 }}>
        <View>
          {levels.map((l) => (
            <Pressable
              key={l} accessibilityRole="button" onPress={() => setOpen(l)}
              style={({ pressed }) => ({
                flexDirection: "row", gap: 8, alignItems: "center", minHeight: 36, paddingHorizontal: 4,
                borderRadius: tokens.radius.md, backgroundColor: pressed ? alpha(t.soft, 0.6) : "transparent",
              })}
            >
              <View style={{ width: 12, height: 12, borderRadius: tokens.radius.sm, backgroundColor: LEVEL_COLOR[l], opacity: LEVEL_OPACITY(l) }} />
              <Txt size="sm" numberOfLines={1} style={{ flex: 1 }}>{levelName(l)}</Txt>
              <Txt size="sm" style={{ fontVariant: ["tabular-nums"] }}>{money(amounts[l])}</Txt>
              <Txt size="xs" tone="muted" style={{ width: 48, textAlign: "right", fontVariant: ["tabular-nums"] }}>
                {formatShare(total > 0 ? (amounts[l] / total) * 100 : 0)}
              </Txt>
            </Pressable>
          ))}
        </View>
        <Txt size="xs" tone="muted">Scegli un livello per vedere i suoi acquisti e cambiarne l'evitabilità.</Txt>
      </View>
      {amounts.unclassified > 0 ? (
        <Txt size="xs" tone="muted">
          {money(amounts.unclassified)} di spesa non ancora classificata, esclusa dall'indice: rilancia l'estrazione degli scontrini o indica l'evitabilità correggendoli.
        </Txt>
      ) : null}
    </View>
  );
}

/** Livello (e periodo) aperto dal grafico per periodo. */
type PeriodDrill = { level: AvoidabilityBucket; period: string | null } | null;
type PeriodLevels = ReturnType<typeof avoidabilityByPeriod>;

/** Livelli presenti in almeno un periodo del grafico. */
const levelsIn = (rows: PeriodLevels) => AVOIDABILITY_BUCKETS.filter((l) => rows.some((r) => r.amounts[l] > 0));

function AvoidabilityByPeriod({
  lines, rows, open, setOpen,
}: { lines: CategoryLine[]; rows: PeriodLevels; open: PeriodDrill; setOpen: (v: PeriodDrill) => void }) {
  const t = useTheme();
  const LEVEL_COLOR = levelColors(t);
  const levels = levelsIn(rows);
  if (open && levels.includes(open.level) && (open.period === null || rows.some((r) => r.period === open.period))) {
    return (
      <LineDrill
        lines={avoidabilityLines(lines, open.level, open.period)}
        edit="avoidability" color={LEVEL_COLOR[open.level]} backLabel="Tutti i livelli" onBack={() => setOpen(null)}
      />
    );
  }
  if (levels.length === 0) return none("Nessun dato nel periodo.");
  const sumOf = (amounts: PeriodLevels[number]["amounts"]) => levels.reduce((s, l) => s + Math.max(amounts[l], 0), 0);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
        {levels.map((l) => (
          <Chip
            key={l} color={LEVEL_COLOR[l]} opacity={LEVEL_OPACITY(l)} label={levelName(l)}
            value={compactCurrency(rows.reduce((s, r) => s + Math.max(r.amounts[l], 0), 0))}
            onPress={() => setOpen({ level: l, period: null })}
          />
        ))}
      </View>
      <ColumnChart
        dashedGrid maxBar={40}
        points={rows.map((c) => ({
          label: c.period.length === 4 ? c.period : monthShort(c.period), value: sumOf(c.amounts),
          parts: levels.map((l) => ({ value: Math.max(c.amounts[l], 0), color: LEVEL_COLOR[l], opacity: LEVEL_OPACITY(l) })),
        }))}
        onSegment={(column, part) => setOpen({ level: levels[part]!, period: rows[column]!.period })}
        tooltip={(column) => {
          const c = rows[column]!;
          return (
            <View style={{ minWidth: 152, gap: 4 }}>
              <Txt size={12} weight="medium" style={{ marginBottom: 2 }}>{formatPeriodKey(c.period)}</Txt>
              {[...levels].reverse().filter((l) => c.amounts[l] > 0).map((l) => (
                <View key={l} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View style={{ width: 12, height: 12, borderRadius: tokens.radius.sm, backgroundColor: LEVEL_COLOR[l], opacity: LEVEL_OPACITY(l) }} />
                  <Txt size={12} style={{ flex: 1 }}>{levelName(l)}</Txt>
                  <Txt size={12}>{money(c.amounts[l])}</Txt>
                </View>
              ))}
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 16, borderTopWidth: 1, borderTopColor: t.border, paddingTop: 6, marginTop: 2 }}>
                <Txt size={12} tone="muted">Totale</Txt>
                <Txt size={12} weight="medium">{money(sumOf(c.amounts))}</Txt>
              </View>
              {c.index !== null ? (
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 16 }}>
                  <Txt size={12} tone="muted">Indice</Txt>
                  <Txt size={12} weight="medium">{formatNumber(Math.round(c.index), 0)} su 100</Txt>
                </View>
              ) : null}
            </View>
          );
        }}
      />
      <Txt size="xs" tone="muted">Scegli un colore o un segmento per vedere gli acquisti.</Txt>
    </View>
  );
}

function Calendar({ daily, from, to }: { daily: Map<string, number>; from: string; to: string }) {
  if (from > to || ![...daily.values()].some((v) => v > 0)) {
    return <Txt size="sm" tone="muted" style={{ textAlign: "center", paddingVertical: 24 }}>Nessun dato nel periodo.</Txt>;
  }
  return <Heatmap daily={daily} from={from} to={to} />;
}

type Product = ReturnType<typeof dashboardView>["products"][number];
type Purchase = ReturnType<typeof dashboardView>["purchases"][number];

const UNIT_SUFFIX: Record<string, string> = { pz: "/pz", kg: "/kg", l: "/l" };
const formatUnitPrice = (value: number, unit: string) => `${money(value)}${UNIT_SUFFIX[unit] ?? ""}`;
const formatGap = (gap: number) => formatShare(gap, gap < 10 ? 1 : 0);
const purchasesLabel = (n: number) => (n === 1 ? "1 acquisto" : `${n} acquisti`);
const RANKING_LIMIT = 10;
const SHOWN_GROUPS = 6;

/** Quadratino 10 r4 del colore del negozio + nome, barra h8 e prezzo; il più economico in verde con check 12. */
function PriceRow({
  name, color, width, barColor, price, best, nameWidth, swatch,
}: { name: string; color?: string; width: number; barColor: string; price: string; best: boolean; nameWidth: number; swatch: boolean; }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View style={{ width: nameWidth, flexDirection: "row", alignItems: "center", gap: 6 }}>
        {swatch ? <View style={{ width: 10, height: 10, borderRadius: tokens.radius.sm, backgroundColor: color }} /> : null}
        <Txt size="xs" numberOfLines={1} style={{ flexShrink: 1 }}>{name}</Txt>
      </View>
      <View style={{ flex: 1, height: 8, borderRadius: tokens.radius.full, backgroundColor: t.soft, overflow: "hidden" }}>
        <View style={{ height: "100%", width: `${width}%`, borderRadius: tokens.radius.full, backgroundColor: barColor }} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        {best ? <Icon name="check" size={12} color={t.saving} /> : null}
        <Txt size="xs" weight={best ? "semibold" : "normal"} style={{ fontVariant: ["tabular-nums"], color: best ? t.saving : undefined }}>{price}</Txt>
      </View>
    </View>
  );
}

function StoreComparisonBody({ products, colorOf }: { products: Product[]; colorOf: (s: string) => string }) {
  const t = useTheme();
  const [expanded, setExpanded] = useState(false);
  const rows = storeComparison(products);
  if (rows.length === 0) return none("Nessun prodotto con la stessa descrizione comprato in due negozi diversi. Negozi diversi scrivono lo stesso prodotto in modo diverso: il confronto funziona solo quando le descrizioni coincidono.");
  return (
    <View style={{ gap: 8 }}>
      <View style={{ gap: 16 }}>
        {(expanded ? rows : rows.slice(0, RANKING_LIMIT)).map(({ product, cheapest, gap }) => {
          const max = Math.max(...product.merchants.map((m: { averagePrice: number }) => m.averagePrice));
          return (
            <View key={product.key} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
                <Txt size="sm" weight="medium" numberOfLines={1} style={{ flexShrink: 1 }}>{product.label}</Txt>
                <Txt size="xs" weight="medium" style={{ color: t.saving }}>{formatGap(gap)} in meno</Txt>
              </View>
              {product.merchants.map((m: { merchant: string; averagePrice: number }) => (
                <PriceRow
                  key={m.merchant} name={m.merchant} swatch nameWidth={128} color={colorOf(m.merchant)}
                  width={(m.averagePrice / max) * 100} barColor={colorOf(m.merchant)}
                  price={formatUnitPrice(m.averagePrice, product.unit)} best={m.merchant === cheapest!.merchant}
                />
              ))}
            </View>
          );
        })}
      </View>
      {rows.length > RANKING_LIMIT ? (
        <Button variant="ghost" size="sm" style={{ height: 44, alignSelf: "flex-start" }} onPress={() => setExpanded(!expanded)}>
          {expanded ? "Mostra meno" : `Mostra tutti (${rows.length})`}
        </Button>
      ) : null}
    </View>
  );
}

function UnitPricesBody({ products }: { products: Product[] }) {
  const t = useTheme();
  const groups = formatComparison(products);
  if (groups.length === 0) return none('Servono almeno due prodotti dello stesso tipo con il formato scritto nella descrizione (es. "500G", "1L").');
  return (
    <View style={{ gap: 16 }}>
      {groups.slice(0, SHOWN_GROUPS).map((g) => {
        const max = g.products[g.products.length - 1]!.measuredPrice!.value;
        return (
          <View key={g.id} style={{ gap: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
              <Txt size="sm" weight="medium" style={{ textTransform: "capitalize" }}>{g.type}</Txt>
              <Txt size="xs" weight="medium" style={{ color: t.saving }}>{formatGap(g.gap)} in meno</Txt>
            </View>
            {g.products.map((p: Product, i: number) => (
              <PriceRow
                key={p.key} name={p.label} swatch={false} nameWidth={160}
                width={(p.measuredPrice!.value / max) * 100} barColor={i === 0 ? t.saving : t.chart2}
                price={formatUnitPrice(p.measuredPrice!.value, g.unit)} best={i === 0}
              />
            ))}
          </View>
        );
      })}
    </View>
  );
}

function InflationBody({ products }: { products: Product[] }) {
  const t = useTheme();
  const inf = personalInflation(products);
  if (!inf) return none("Ricompra gli stessi prodotti in giorni diversi per misurare la tua inflazione.");
  const color = inf.rate > 0.05 ? t.increase : inf.rate < -0.05 ? t.saving : t.foreground;
  const movers = (title: string, items: { key: string; label: string; priceChange: number }[], up: boolean) =>
    items.length === 0 ? null : (
      <View style={{ gap: 8 }}>
        <Txt size="xs" weight="medium" tone="muted">{title}</Txt>
        <View style={{ gap: 6 }}>
        {items.map((m) => (
          <View key={m.key} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name={up ? "trending-up" : "trending-down"} size={16} color={up ? t.increase : t.saving} />
            <Txt size="sm" numberOfLines={1} style={{ flex: 1 }}>{m.label}</Txt>
            <Txt size="sm" weight="medium" style={{ color: up ? t.increase : t.saving, fontVariant: ["tabular-nums"] }}>{percentChange(m.priceChange)}</Txt>
          </View>
        ))}
        </View>
      </View>
    );
  return (
    <View style={{ gap: 16 }}>
      <View style={{ alignItems: "center" }}>
        <Gauge rate={inf.rate} />
        <AnimatedNumber
          value={inf.rate} format={percentChange} size="4xl" weight="bold"
          style={{ marginTop: -40, color, fontVariant: ["tabular-nums"] }}
        />
        <Txt size="sm" tone="muted" style={{ textAlign: "center" }}>
          {Math.abs(inf.rate) < 0.05 ? "Prezzi stabili · " : ""}
          {inf.tracked === 1 ? "su 1 prodotto ricomprato" : `su ${inf.tracked} prodotti ricomprati`} · {inf.up} rincarati · {inf.down} scesi
        </Txt>
        {Math.abs(inf.impact) >= 0.01 ? (
          <Txt size="sm" style={{ textAlign: "center", marginTop: 4 }}>
            Ai prezzi di oggi la stessa spesa costerebbe {money(Math.abs(inf.impact))}{" "}
            <Txt size="sm" weight="medium" style={{ color: inf.impact > 0 ? t.increase : t.saving }}>{inf.impact > 0 ? "in più" : "in meno"}</Txt>
          </Txt>
        ) : null}
      </View>
      {movers("Rincari maggiori", inf.risers, true)}
      {movers("Ribassi maggiori", inf.fallers, false)}
    </View>
  );
}

function PriceHistory({ products, purchases, colorOf }: { products: Product[]; purchases: Purchase[]; colorOf: (store: string | null) => string }) {
  const [search, setSearch] = useState("");
  const [key, setKey] = useState<string | null>(null);
  // In cima i prodotti comprati in più giorni diversi.
  const candidates = products.filter((p) => p.days >= 2).sort((x, y) => y.days - x.days || y.totalSpent - x.totalSpent);
  if (candidates.length === 0) return none("Nessun prodotto comprato più di una volta nel periodo.");
  const needle = search.trim().toLowerCase();
  const matches = needle ? candidates.filter((p) => p.label.toLowerCase().includes(needle)) : candidates;
  const selected = candidates.find((p) => p.key === key && matches.includes(p)) ?? matches[0] ?? null;
  const points = selected ? priceHistory(purchases, selected.key, selected.unit) : [];
  const stores = [...new Set(points.map((p: { merchant: string | null }) => p.merchant ?? "Negozio sconosciuto"))] as string[];
  return (
    <View style={{ gap: 12 }}>
      {/* Nella web i controlli sono nell'header, tra maniglia e freccia: 44 per lato. */}
      <View style={{ gap: 8, marginHorizontal: 44 }}>
        <View style={{ gap: 4 }}>
          <Txt size="xs" tone="muted">Cerca un prodotto</Txt>
          <Input height={44} value={search} onChangeText={setSearch} accessibilityLabel="Cerca un prodotto" />
        </View>
        <View style={{ gap: 4 }}>
          <Txt size="xs" tone="muted">Prodotto</Txt>
          <Select
            look="background" accessibilityLabel="Prodotto" value={selected?.key ?? ""} disabled={matches.length === 0}
            options={matches.map((p) => ({ value: p.key, label: `${p.label} (${purchasesLabel(p.purchases)})` }))}
            onChange={setKey}
          />
        </View>
      </View>
      {!selected ? none("Nessun dato nel periodo.") : (
        <>
          <MultiLine
            label={`Andamento del prezzo di ${selected.label}`}
            formatPrice={(v) => formatUnitPrice(v, selected.unit)}
            series={stores.map((store) => ({
              name: store, color: colorOf(store === "Negozio sconosciuto" ? null : store),
              points: points.filter((p: { merchant: string | null }) => (p.merchant ?? "Negozio sconosciuto") === store)
                .map((p: { day: string; price: number }) => ({ day: p.day, value: p.price })),
            }))}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 4 }}>
            {stores.map((store) => (
              <View key={store} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View style={{ width: 10, height: 10, borderRadius: tokens.radius.sm, backgroundColor: colorOf(store === "Negozio sconosciuto" ? null : store) }} />
                <Txt size="xs">{store}</Txt>
              </View>
            ))}
          </View>
          <Details summary="Dati del grafico">
            <ScrollView style={{ maxHeight: 288 }}>
              <DataRows rows={[["Data", "Negozio", "Prezzo"], ...points.map((p: { day: string; merchant: string | null; price: number }) => [
                formatDate(`${p.day}T12:00:00Z`), p.merchant ?? "Negozio sconosciuto", formatUnitPrice(p.price, selected.unit),
              ])]} />
            </ScrollView>
          </Details>
        </>
      )}
    </View>
  );
}


/** Confronto con un riferimento (media o mese scorso): valore medium, variazione xs con freccia e suggerimento. */
function Comparison({
  label, hint, reference, projected,
}: { label: string; hint: string; reference: number | null; projected: number }) {
  const t = useTheme();
  const change = reference && reference > 0 ? ((projected - reference) / reference) * 100 : null;
  const up = change !== null && change > 0;
  const arrow = change === null || Math.abs(change) < 0.05 ? null : up ? "trending-up" : "trending-down";
  const color = arrow ? (up ? t.increase : t.saving) : undefined;
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Txt size="xs" tone="muted">{label}</Txt>
      <Txt weight="medium">{reference === null ? "n/d" : money(reference)}</Txt>
      {change !== null ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          {arrow ? <Icon name={arrow} size={14} color={color!} /> : null}
          <Txt size="xs" weight="medium" style={{ color }}>{percentChange(change)}</Txt>
          <Txt size="xs" tone="muted" style={{ flexShrink: 1 }}>{hint}</Txt>
        </View>
      ) : null}
    </View>
  );
}

const recurringList = (list: { merchant: string; amount: number }[]) =>
  list.map((x) => `${x.merchant} ${money(x.amount)}`).join(", ");

/** Previsione del periodo scelto (ForecastCard della web). */
function Forecast({
  f, filtered,
}: { f: RangeForecast; filtered: boolean }) {
  const { month } = f;
  const note =
    f.reliability === null || f.reliability === "good"
      ? null
      : f.historyMonths === 0
        ? "Nessuno storico dei mesi precedenti: la stima segue solo il ritmo di questo mese."
        : Number(f.today.slice(8)) < 10
          ? f.historyMonths < 2
            ? "Inizio mese e poco storico: la stima può cambiare molto."
            : "Inizio mese: la stima si basa soprattutto sui mesi passati."
          : f.historyMonths === 1
            ? "Basata su 1 solo mese di storico."
            : `Basata su ${f.historyMonths} mesi di storico.`;
  const range = formatDayRange(f.from, f.to);
  const progress =
    f.elapsedDays === 0
      ? `${range} · non ancora iniziato`
      : !f.hasProjection ? range : `${range} · giorno ${f.elapsedDays} di ${f.days}`;
  const averageLabel =
    f.averageMonths === 0 ? "Spesa media" : f.averageMonths === 1 ? "Spesa media (dall'ultimo mese)" : `Spesa media (ultimi ${f.averageMonths} mesi)`;
  const n = f.series.length;
  const actual = f.series.flatMap((p) => (p.actual === null ? [] : [p.actual]));
  const labelIdx = [...new Set([0, Math.round((n - 1) / 4), Math.round((n - 1) / 2), Math.round(((n - 1) * 3) / 4), n - 1])];
  return (
    <Section gap={16}>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap" }}>
        <View style={{ flexShrink: 1 }}>
          <Txt weight="semibold">{f.hasProjection ? "Previsione del periodo" : "Spesa nel periodo"}</Txt>
          <Txt size="sm" tone="muted">{progress}</Txt>
        </View>
        {note ? <Badge variant="secondary" icon="info" label="Stima indicativa" /> : null}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
        <View style={{ width: "47%", flexGrow: 1 }}>
          <Txt size="sm" tone="muted">{f.hasProjection ? "Speso finora" : "Speso nel periodo"}</Txt>
          <Txt size="2xl" weight="semibold">{money(f.spent)}</Txt>
        </View>
        {f.hasProjection ? (
          <View style={{ width: "47%", flexGrow: 1 }}>
            <Txt size="sm" tone="muted">Previsti a fine periodo</Txt>
            <Txt size="2xl" weight="semibold">{note ? "≈ " : ""}{money(f.projected)}</Txt>
          </View>
        ) : null}
        <View style={{ width: "47%", flexGrow: 1 }}>
          <Comparison label={averageLabel} hint="rispetto alla media del periodo" reference={f.averageTotal} projected={f.projected} />
        </View>
        {f.previousMonthTotal !== null ? (
          <View style={{ width: "47%", flexGrow: 1 }}>
            <Comparison label="Mese scorso" hint="rispetto al mese scorso" reference={f.previousMonthTotal} projected={f.projected} />
          </View>
        ) : null}
      </View>
      <AxisLine
        label={`Spesa cumulata del periodo: speso ${money(f.spent)}, previsti ${money(f.projected)}`}
        actual={actual} steps={n} projected={f.projected} average={f.averageTotal}
        showProjection={f.hasProjection}
        path={f.series.flatMap((p, i) => (p.projected === null ? [] : [[i, p.projected] as [number, number]]))}
        xLabels={labelIdx.map((i) => [i, short(f.series[i]!.day)] as [number, string])}
        dayLabels={f.series.map((p) => short(p.day))}
      />
      <View style={{ gap: 4 }}>
        {note ? <Txt size="xs" tone="muted">{note}</Txt> : null}
        {month ? (
          <Txt size="xs" tone="muted">
            Ritmo usato per i giorni che mancano a fine mese: {money(month.dailyRate)} al giorno ({Math.round(month.currentWeight * 100)}% dal ritmo di questo mese, il resto dalla media dei mesi passati).
          </Txt>
        ) : null}
        {month && month.pendingRecurring.length > 0 ? (
          <Txt size="xs" tone="muted">Spese ricorrenti non ancora arrivate, incluse nella previsione: {recurringList(month.pendingRecurring)}</Txt>
        ) : null}
        {f.futureDailyRate !== null ? (
          <Txt size="xs" tone="muted">
            {f.futureMonths === 1 ? "Mese successivo" : `${f.futureMonths} mesi successivi`}: {money(f.futureDailyRate)} al giorno, media dei mesi passati.
          </Txt>
        ) : null}
        {f.recurring.length > 0 ? (
          <Txt size="xs" tone="muted">Spese ricorrenti contate ogni mese: {recurringList(f.recurring)}</Txt>
        ) : null}
        {filtered ? <Txt size="xs" tone="muted">Calcolata sui filtri di negozio e categoria attivi.</Txt> : null}
      </View>
    </Section>
  );
}


/** Testo di un consiglio, come `tipText` della web. */
function tipText(tip: ReturnType<typeof savingTips>[number]): string {
  switch (tip.kind) {
    case "store":
      return `${tip.product} costa il ${formatGap(tip.gap)} in meno da ${tip.cheaper} che da ${tip.pricier}.`;
    case "format": {
      const type = tip.type.charAt(0).toUpperCase() + tip.type.slice(1);
      const text = `${type}: ${tip.cheaper} costa il ${formatGap(tip.gap)} in meno al ${tip.unit === "kg" ? "kg" : tip.unit === "l" ? "litro" : "pezzo"} di ${tip.pricier}.`;
      return tip.cheaper.toLowerCase().startsWith(tip.type) ? text.slice(type.length + 2) : text;
    }
    case "increase":
      return `${tip.product} è rincarato del ${percentChange(tip.change).replace("+", "")} dal ${formatDate(`${tip.since}T12:00:00Z`)}.`;
    case "best-price":
      return `${tip.product}: pagandolo sempre ${money(tip.price)}${UNIT_SUFFIX[tip.unit] ?? ""}${tip.merchant ? ` (${tip.merchant})` : ""} avresti risparmiato ${money(tip.saving)}.`;
  }
}

/** Skeleton della dashboard (DashboardSkeleton): due blocchi h-80, tre h-24 in griglia, due h-64. */
function DashboardSkeleton() {
  const xl = tokens.radius.xl;
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Caricamento delle statistiche…" style={{ gap: 16 }}>
      <Skeleton height={320} radius={xl} />
      <Skeleton height={320} radius={xl} />
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Skeleton width="48%" height={96} radius={xl} style={{ flex: 1 }} />
          <Skeleton width="48%" height={96} radius={xl} style={{ flex: 1 }} />
        </View>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Skeleton width="48%" height={96} radius={xl} style={{ flex: 1 }} />
          <View style={{ flex: 1 }} />
        </View>
      </View>
      <Skeleton height={256} radius={xl} />
      <Skeleton height={256} radius={xl} />
    </View>
  );
}

const none = (text: string) => (
  <Txt size="sm" tone="muted" style={{ textAlign: "center", paddingVertical: 24 }}>{text}</Txt>
);

export default function Dashboard() {
  const router = useRouter();
  const t = useTheme();
  const today = dayKey(new Date());
  // Come la web si tiene il periodo, non le date: "questo mese" segue il mese in corso.
  const [period, setPeriod] = useState<DashboardFilters>({ period: "this-month" });
  const range = currentRange(period);
  const { from, to } = range;
  const [filters, setFilters] = useState<Filters>({ store: null, category: null });
  const [drill, setDrill] = useState<string | null>(null);
  const [avoidOpen, setAvoidOpen] = useState<AvoidabilityBucket | null>(null);
  const [periodDrill, setPeriodDrill] = useState<PeriodDrill>(null);
  const [merchOpen, setMerchOpen] = useState<string | null>(null);
  const valid = !(from && to && from > to);
  const granularity = granularityOf(range);
  const yearly = granularity === "year";

  const data = useQuery({
    queryKey: ["dataset", from, to],
    // Senza "Dal" la riconciliazione userebbe 3 mesi: la web chiede dal 2000 (useBankExpenses).
    // Senza "Al" il parametro non si manda, come la web.
    queryFn: ({ signal }) => loadDataset(from ?? "2000-01-01", to!, signal),
    enabled: valid,
    placeholderData: keepPreviousData,
  });
  const dataset = data.data as unknown as Dataset | undefined;
  const dimensions = useMemo<DatasetFilters>(
    () => ({ ...(filters.store ? { store: filters.store } : {}), ...(filters.category ? { category: filters.category } : {}) }),
    [filters],
  );
  // Calcoli della web (shared/view): riepilogo, voci, momenti, prodotti e consigli del periodo.
  const view = useMemo(
    () => (dataset ? dashboardView(dataset, dimensions, granularity) : null),
    [dataset, dimensions, granularity],
  );
  const { from: histFrom, to: histTo } = historyRange(today);
  const history = useQuery({
    queryKey: ["dataset", histFrom, histTo],
    queryFn: ({ signal }) => loadDataset(histFrom, histTo, signal),
  });
  const historyDataset = history.data as unknown as Dataset | undefined;
  // Come il sito: il colore di un negozio segue la sua spesa nel periodo e nello storico, senza filtri.
  const storeRanking = useMemo(
    () => storeOptions([...(dataset?.receipts ?? []), ...(historyDataset?.receipts ?? [])]),
    [dataset, historyDataset],
  );
  const stores = useMemo(() => storeOptions(dataset?.receipts ?? []), [dataset]);
  const forecast = useMemo(
    () =>
      dataset && historyDataset
        ? forecastRange(toSpends(dataset, dimensions), toSpends(historyDataset, dimensions), { from, to }, today)
        : null,
    [dataset, historyDataset, dimensions, from, to, today],
  );
  const filtered = Boolean(filters.store || filters.category);
  const storeColor = (s: string) => { const i = storeRanking.indexOf(s); return i >= 0 && i < t.series.length ? t.series[i]! : t.mutedForeground; };

  // Giorni già trascorsi: dall'inizio del periodo (o dal primo scontrino) a oggi o alla sua fine.
  const spanFrom = from ?? (dataset?.receipts ?? []).reduce<string | null>((min, r) => {
    const d = toRomeDateInput(new Date(r.date));
    return !min || d < min ? d : min;
  }, null);
  const spanTo = to && to < today ? to : today;
  const hasSpan = Boolean(spanFrom && spanFrom <= spanTo);
  const days: string[] = [];
  if (hasSpan) for (let d = spanFrom!; d <= spanTo; d = addDays(d, 1)) days.push(d);
  const lines: CategoryLine[] = view?.lines ?? [];
  const daily: Map<string, number> = view?.daily ?? new Map();
  const weekly = days.length > 62;
  const series: number[] = [];
  const seriesLabels: string[] = [];
  days.forEach((d) => {
    const amount = daily.get(d) ?? 0;
    if (weekly && series.length && weekdayOf(d) !== 0) series[series.length - 1]! += amount;
    else {
      series.push(amount);
      seriesLabels.push(weekly ? `Settimana dal ${short(d)}` : short(d));
    }
  });

  // Con i dati del periodo precedente ancora a schermo valgono le chiavi della risposta.
  const keys = data.isPlaceholderData ? null : periodKeysOf(range, granularity);
  const byPeriod = new Map((view?.summary.byPeriod ?? []).map((r) => [r.period, r]));
  const periodRows = (keys ?? [...byPeriod.keys()]).map((k) => ({
    key: k, label: yearly ? k : monthShort(k), title: formatPeriodKey(k), value: byPeriod.get(k)?.total ?? 0, n: byPeriod.get(k)?.nReceipts ?? 0,
  }));

  const h = view?.highlights;
  const highlights = h
    ? [
        h.biggest && {
          icon: "crown" as const, label: "Lo scontrino più alto", value: money(h.biggest.amount), tone: t.series4,
          detail: [h.biggest.merchant, formatDate(h.biggest.date)].filter(Boolean).join(" · "),
          onPress: h.biggest.receiptId.startsWith("bank:") ? undefined : () => router.push({ pathname: "/receipt/[id]", params: { id: h.biggest!.receiptId } }),
        },
        h.favorite && {
          icon: "store" as const, label: "Il tuo negozio", value: h.favorite.merchant, tone: t.series1,
          detail: h.favorite.visits === 1 ? "1 visita" : `${h.favorite.visits} visite`,
        },
        h.topDay && { icon: "flame" as const, label: "Il giorno più caro", value: short(h.topDay.day), detail: money(h.topDay.amount), tone: t.series2 },
        h.topWeekday && {
          icon: "calendar-heart" as const, label: "Il giorno in cui spendi di più", value: WEEKDAYS[h.topWeekday.weekday]!,
          detail: `${formatShare(h.topWeekday.share)} della spesa`, tone: t.series5,
        },
        h.mostBought && { icon: "repeat" as const, label: "Il più comprato", value: h.mostBought.label, detail: `${h.mostBought.purchases} volte`, tone: t.series6 },
      ].filter((x): x is NonNullable<typeof x> => Boolean(x))
    : [];

  const losing = (view?.products ?? []).filter((p: { potentialSaving: number }) => p.potentialSaving >= 0.01);
  const savingTotal = losing.reduce((s: number, p: { potentialSaving: number }) => s + p.potentialSaving, 0);
  const productSpend = (view?.products ?? []).reduce((s: number, p: { totalSpent: number }) => s + p.totalSpent, 0);
  const tips = view ? savingTips(view.products) : [];

  const pstats: Product[] = view?.products ?? [];
  const flow = view ? spendingFlow(view.lines, { otherStores: "Altri negozi", noStore: "Senza negozio" }) : { nodes: [], links: [] };
  const nodeName = (n: { kind: string; name: string; category?: string }) =>
    n.kind === "category" && n.category ? CATEGORY_LABEL[n.category as keyof typeof CATEGORY_LABEL] ?? n.name : n.name;
  const bySource = view?.summary.bySource ?? [];
  const inflation = personalInflation(pstats);
  const ranking = savingsRanking(pstats);
  const comparison = storeComparison(pstats);
  const changes = priceChanges(pstats);
  const unitGroups = formatComparison(pstats);
  // Prezzi al pezzo e al kg non stanno sullo stesso asse: solo l'unità più comune.
  const recurring = pstats.filter((p) => p.purchases >= 2);
  const freqUnit = recurring.filter((p) => p.unit === "kg").length > recurring.length / 2 ? "kg" : "pz";
  const freq = recurring.filter((p) => p.unit === freqUnit).map((p) => ({
    x: p.purchases, y: p.averagePrice, size: p.totalSpent, label: p.label, color: categoryColor(p.category, t),
  }));
  const layout = useDashboardLayout();
  const avoid = view?.avoidability.amounts;
  const avoidLevels = avoid ? AVOIDABILITY_BUCKETS.filter((l) => avoid[l] > 0) : [];
  const avoidTotal = avoid ? AVOIDABILITY_BUCKETS.reduce((s, l) => s + Math.max(avoid[l], 0), 0) : 0;
  const avoidRows = avoidabilityByPeriod(lines, granularity === "year" ? "year" : "month", keys);
  const periodLevels = levelsIn(avoidRows);
  const byCategory = view?.summary.byCategory ?? [];
  const merchOpenNow =
    merchOpen && (merchOpen === WITHOUT ? view?.summary.withoutMerchant : view?.summary.topMerchants.some((r) => r.merchantName === merchOpen))
      ? merchOpen
      : null;
  const periodEmpty = dataset?.receipts.length === 0;
  const spendDays = [...daily].filter(([, v]) => v > 0).sort((x, y) => x[0].localeCompare(y[0]));
  // Solo con il periodo vuoto: distingue "nessuno scontrino in assoluto" da "nessuno nel periodo".
  const allTime = useQuery({
    queryKey: ["stats-all-time"],
    queryFn: () => unwrap(api.GET("/v1/stats", { params: { query: { granularity: "year" } } })),
    enabled: valid && periodEmpty,
  });
  const AddReceipt = (
    <Button brand icon="plus" style={{ height: 44 }} onPress={() => router.push("/add")}>Aggiungi scontrino</Button>
  );
  const clearFilters = () => setFilters({ store: null, category: null });

  return (
    <Screen onRefresh={() => data.refetch()}>
      <View style={{ gap: 32 }}>
        <View style={{ gap: 12 }}>
          <PeriodBar
            range={range} store={filters.store} category={filters.category} stores={stores}
            categoryOptions={CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
            onApply={(n) => {
              setPeriod(filtersFromRange({ from: n.from || undefined, to: n.to || undefined }));
              setFilters({ store: n.store, category: n.category as Filters["category"] });
            }}
          />
          {/* Sempre presente, anche vuota: sulla web lo stato nascosto tiene comunque il gap di 12. */}
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            {data.isFetching && data.isPlaceholderData ? (
              <View accessibilityRole="progressbar" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Spinner size={16} color={t.mutedForeground} />
                <Txt size="sm" tone="muted">Caricamento delle statistiche…</Txt>
              </View>
            ) : <View />}
            {layout.customized ? (
              <Button variant="ghost" size="sm" icon="rotate-ccw" style={{ height: 44 }} onPress={layout.reset}>
                Ripristina layout
              </Button>
            ) : null}
          </View>
        </View>
      {!valid ? null : data.isError ? (
        <ErrorCard
          error={data.error instanceof ApiError ? queueErrorMessage(data.error.code) : "Non è stato possibile caricare le statistiche."}
          retry={data.refetch}
        />
      ) : !data.data || !view ? (
        <DashboardSkeleton />
      ) : (
        <>
          {data.data.truncated ? (
            <Txt size="sm" style={{ backgroundColor: t.soft, borderRadius: tokens.radius.lg, paddingHorizontal: 12, paddingVertical: 8 }}>
              Il periodo ha troppi scontrini: i grafici usano solo i 50.000 più recenti. Scegli un periodo più breve.
            </Txt>
          ) : null}
          {periodEmpty && allTime.isLoading ? (
            <DashboardSkeleton />
          ) : periodEmpty && allTime.data?.totals.nReceipts === 0 ? (
            <EmptyState
              icon="layout-dashboard" title="Aggiungi il tuo primo scontrino"
              description="Fotografa uno scontrino, carica un file o inseriscilo a mano: qui vedrai dove vanno i tuoi soldi."
              action={AddReceipt}
            />
          ) : periodEmpty ? (
            <EmptyState
              icon="layout-dashboard" title="Nessuna spesa nel periodo"
              description="Scegli un altro periodo oppure aggiungi uno scontrino." action={AddReceipt}
            />
          ) : view.receipts.length === 0 ? (
            <EmptyState
              icon="funnel" title="Nessuno scontrino con questi filtri"
              description="Nel periodo scelto non ci sono spese per questo negozio o categoria."
              action={<Button variant="outline" style={{ height: 44 }} onPress={clearFilters}>Togli i filtri</Button>}
            />
          ) : (
            <>
              <DashSection icon="sparkles" title="In sintesi" description="Come sta andando il mese e quanto potresti risparmiare.">
                <Hero
                  total={view.summary.totals.total}
                  subtitle={days.length ? `${formatDayRange(days[0]!, days.at(-1)!)} · ${daily.size === 1 ? "1 giorno di spesa" : `${daily.size} giorni di spesa`}` : ""}
                  series={series}
                  labels={seriesLabels}
                  items={[
                    { icon: "receipt-text", label: "Scontrini", value: view.summary.totals.nReceipts, format: (v) => formatNumber(Math.round(v), 0) },
                    { icon: "receipt", label: "Scontrino medio", value: view.summary.totals.average, format: money },
                    ...(days.length ? [{ icon: "calendar-days" as const, label: "Al giorno", value: view.summary.totals.total / days.length, format: money }] : []),
                  ]}
                />
                {highlights.length ? <Highlights items={highlights} /> : null}
                {forecast ? (
                  <Forecast f={forecast} filtered={filtered} />
                ) : history.isError ? (
                  <Section gap={8} style={{ alignItems: "flex-start" }}>
                    <Txt weight="semibold">Previsione del periodo</Txt>
                    <Txt size="sm" tone="muted">Previsione non disponibile.</Txt>
                    <Button variant="outline" style={{ height: 44 }} onPress={() => void history.refetch()}>Riprova</Button>
                  </Section>
                ) : (
                  <Skeleton height={320} radius={tokens.radius.xl} />
                )}
                <Section gap={8}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Icon name="piggy-bank" size={20} color={t.saving} />
                    <Txt weight="semibold">Risparmio potenziale</Txt>
                  </View>
                  <Txt size="sm" tone="muted">Se avessi pagato ogni prodotto sempre al miglior prezzo registrato nel periodo.</Txt>
                  {losing.length === 0 ? (
                    <Txt size="sm" tone="muted" style={{ marginTop: 8 }}>Nessuna differenza di prezzo: servono prodotti comprati più volte.</Txt>
                  ) : (
                    <>
                      <Txt size="3xl" weight="semibold" style={{ marginTop: 8, color: t.saving }}>{money(Math.round(savingTotal * 100) / 100)}</Txt>
                      <Txt size="sm" tone="muted">
                        {losing.length === 1 ? "su 1 prodotto" : `su ${losing.length} prodotti`} · {formatShare(productSpend > 0 ? (savingTotal / productSpend) * 100 : 0, 1)} della spesa per prodotti
                      </Txt>
                    </>
                  )}
                </Section>
                <Section gap={12}>
                  <View>
                    <Txt weight="semibold">Consigli di risparmio</Txt>
                    <Txt size="sm" tone="muted">Generati dai tuoi scontrini, dal più conveniente.</Txt>
                  </View>
                  {tips.length === 0 ? (
                    <Txt size="sm" tone="muted">Ancora nessun consiglio: servono prodotti comprati più volte o in negozi diversi.</Txt>
                  ) : (
                    <View style={{ gap: 8 }}>
                      {tips.map((tip, i) => (
                        <View key={i} style={{ flexDirection: "row", gap: 8 }}>
                          <View style={{ marginTop: 2 }}>
                            <Icon name={tip.kind === "increase" ? "trending-up" : "lightbulb"} size={16} color={tip.kind === "increase" ? t.increase : t.saving} />
                          </View>
                          <Txt size="sm" style={{ flex: 1 }}>{tipText(tip)}</Txt>
                        </View>
                      ))}
                    </View>
                  )}
                </Section>
              </DashSection>

              <DashSection icon="chart" title="Andamento generale" description="Dove vanno i soldi nel periodo scelto: mesi, categorie, negozi.">
                <ChartCard
                  id="by-period" title={yearly ? "Spesa per anno" : "Spesa per mese"} description="Totale speso in ogni periodo."
                  table={<DataRows rows={[[yearly ? "Anno" : "Mese", "Importo", "Scontrini"], ...periodRows.map((r) => [r.title, money(r.value), formatNumber(r.n, 0)])]} />}
                >
                  {periodRows.length === 0 ? none("Nessun dato nel periodo.") : <ColumnChart points={periodRows} />}
                </ChartCard>
                <ChartCard
                  title="Per categoria"
                  description={drill && byCategory.some((r) => r.category === drill) ? `Voci in ${categoryName(drill)}` : "Come si divide la spesa del periodo."}
                  table={byCategory.length ? <DataRows rows={[["Categoria", "Importo", "Scontrini", "Quota"], ...byCategory.map((x) => [categoryName(x.category), money(x.total), formatNumber(x.nReceipts, 0), formatShare(view.summary.totals.total > 0 ? (x.total / view.summary.totals.total) * 100 : 0, 1)])]} /> : undefined}
                >
                  <Categories rows={byCategory} lines={lines} open={drill} setOpen={setDrill} />
                </ChartCard>
                <ChartCard title="Esercenti principali" description={merchOpenNow ? `Voci da ${merchOpenNow === WITHOUT ? "Senza negozio" : merchOpenNow}` : "Gli esercenti dove hai speso di più."}>
                  <Merchants summary={view.summary} lines={lines} colorOf={storeColor} open={merchOpenNow} setOpen={setMerchOpen} />
                </ChartCard>
                <ChartCard
                  title="Flusso della spesa" description="Da quale negozio a quale categoria vanno i tuoi soldi."
                  table={flow.links.length > 0 ? (
                    <DataRows rows={[["Negozio", "Categoria", "Importo"], ...[...flow.links].sort((x, y) => y.value - x.value).map((l) => [
                      nodeName(flow.nodes[l.source]!), nodeName(flow.nodes[l.target]!), money(l.value),
                    ])]} />
                  ) : undefined}
                >
                  {flow.nodes.some((n) => n.kind === "store") && flow.links.length > 0 ? (
                    <Sankey
                      flow={flow} categoryLabel={(c) => CATEGORY_LABEL[c as keyof typeof CATEGORY_LABEL] ?? capitalize(c)}
                      colorOf={(n) =>
                        n.kind === "category" ? categoryColor(n.category ?? "", t)
                          : n.store === "Altri negozi" || n.store === "Senza negozio" ? t.mutedForeground : storeColor(n.store ?? "")}
                    />
                  ) : none("Servono almeno un negozio e una categoria con spese.")}
                </ChartCard>
                <ChartCard
                  title="Calendario della spesa" description="Ogni casella è un giorno: più è intensa, più hai speso."
                  table={spendDays.length ? <DataRows rows={[["Giorno", "Importo"], ...spendDays.map(([d, v]) => [short(d), money(v)])]} /> : undefined}
                >
                  {hasSpan ? <Calendar daily={daily} from={spanFrom!} to={spanTo} /> : none("Nessun dato nel periodo.")}
                </ChartCard>
                <ChartCard title="Per sorgente" description="Come sono stati inseriti gli scontrini.">
                  {bySource.length === 0 ? none("Nessun dato nel periodo.") : (
                    <BarList
                      rows={bySource.map((x: { source: string; total: number; nReceipts: number }) => ({
                        key: x.source, label: SOURCE_LABEL[x.source as keyof typeof SOURCE_LABEL] ?? x.source, value: x.total, color: t.chart2,
                        detail: `${receipts(x.nReceipts)} · ${formatShare(view.summary.totals.total > 0 ? (x.total / view.summary.totals.total) * 100 : 0)}`,
                      }))}
                    />
                  )}
                </ChartCard>
              </DashSection>

              <DashSection icon="scale" title="Spesa evitabile" description="Quanto di ciò che compri è essenziale, utile o superfluo, secondo la lettura degli scontrini.">
                <ChartCard
                  title="Indice di evitabilità"
                  description={avoidOpen && avoidLevels.includes(avoidOpen) ? `Acquisti «${levelName(avoidOpen)}» nel periodo` : "Quota della spesa che si poteva evitare: il superfluo conta per intero, l'utile per metà."}
                  table={avoidLevels.length ? <DataRows rows={[["Livello", "Importo", "Quota"], ...avoidLevels.map((l) => [levelName(l), money(view.avoidability.amounts[l]), formatShare(avoidTotal > 0 ? (view.avoidability.amounts[l] / avoidTotal) * 100 : 0, 1)])]} /> : undefined}
                >
                  <AvoidabilityOverview totals={view.avoidability} lines={lines} open={avoidOpen} setOpen={setAvoidOpen} />
                </ChartCard>
                <ChartCard
                  id="avoidability-by-period" title={yearly ? "Evitabilità per anno" : "Evitabilità per mese"}
                  description={periodDrill && periodLevels.includes(periodDrill.level)
                    ? `Acquisti «${levelName(periodDrill.level)}» ${periodDrill.period ? `· ${formatPeriodKey(periodDrill.period)}` : "nel periodo"}`
                    : "Spesa di ogni periodo divisa per livello di evitabilità."}
                  table={avoidRows.length ? <DataRows rows={[[yearly ? "Anno" : "Mese", ...periodLevels.map(levelName), "Indice"], ...avoidRows.map((x) => [formatPeriodKey(x.period), ...periodLevels.map((l) => money(x.amounts[l])), x.index === null ? "–" : formatNumber(Math.round(x.index), 0)])]} /> : undefined}
                >
                  <AvoidabilityByPeriod lines={lines} rows={avoidRows} open={periodDrill} setOpen={setPeriodDrill} />
                </ChartCard>
              </DashSection>

              <DashSection icon="package" title="Prodotto per prodotto" description="Dalle righe degli scontrini: quali prodotti pesano di più e dove li paghi meno.">
                <ChartCard
                  title="La tua inflazione" description="Quanto sono cambiati i prezzi dei prodotti che compri più volte, pesati su quanto spendi."
                  table={inflation ? <DataRows rows={[["Prodotto", "Variazione"], ...[...inflation.risers, ...inflation.fallers].map((m: { label: string; priceChange: number }) => [m.label, percentChange(m.priceChange)])]} /> : undefined}
                >
                  <InflationBody products={pstats} />
                </ChartCard>
                <ChartCard
                  title="Dove finiscono i soldi" description="I prodotti su cui hai speso di più nel periodo."
                  table={pstats.length ? <DataRows rows={[["Prodotto", "Importo", "Scontrini", "Prezzo"], ...pstats.map((p) => [p.label, money(p.totalSpent), formatNumber(p.purchases, 0), formatUnitPrice(p.averagePrice, p.unit)])]} /> : undefined}
                >
                  {pstats.length === 0 ? none("Nessuna riga prodotto nel periodo: gli scontrini letti dall'AI o inseriti con le righe compaiono qui.") : (
                    <BarList
                      rows={pstats.map((p) => ({
                        key: p.key, label: p.label, value: p.totalSpent, color: categoryColor(p.category, t),
                        detail: `${CATEGORY_LABEL[p.category as keyof typeof CATEGORY_LABEL] ?? p.category} · ${purchasesLabel(p.purchases)} · ${formatUnitPrice(p.averagePrice, p.unit)}`,
                      }))}
                    />
                  )}
                </ChartCard>
                <ChartCard
                  title="Dove perdi di più" description="Differenza tra quanto hai pagato e il miglior prezzo registrato per lo stesso prodotto."
                  table={ranking.length ? <DataRows rows={[["Prodotto", "Risparmio potenziale", "Prezzo", "Negozio"], ...ranking.map((p) => [p.label, money(p.potentialSaving), formatUnitPrice(p.bestPrice, p.unit), p.bestMerchant ?? "Negozio sconosciuto"])]} /> : undefined}
                >
                  {ranking.length === 0 ? none("Nessuna differenza di prezzo: servono prodotti comprati più volte.") : (
                    <BarList
                      rows={ranking.map((p) => ({
                        key: p.key, label: p.label, value: p.potentialSaving, color: t.saving, valueColor: t.saving,
                        detail: `miglior prezzo ${formatUnitPrice(p.bestPrice, p.unit)}${p.bestMerchant ? ` (${p.bestMerchant})` : ""}`,
                      }))}
                    />
                  )}
                </ChartCard>
                <ChartCard
                  title="Stesso prodotto, negozi diversi" description="Prezzo medio per negozio; in verde il più economico."
                  table={comparison.length ? <DataRows rows={[["Prodotto", "Negozio", "Prezzo"], ...comparison.flatMap((r) => r.product.merchants.map((m: { merchant: string; averagePrice: number }) => [r.product.label, m.merchant, formatUnitPrice(m.averagePrice, r.product.unit)]))]} /> : undefined}
                >
                  <StoreComparisonBody products={pstats} colorOf={storeColor} />
                </ChartCard>
                <ChartCard
                  title="Rincari e ribassi" description="Variazione del prezzo tra il primo e l'ultimo acquisto nel periodo."
                  table={changes.length ? <DataRows rows={[["Prodotto", "Variazione", "Prezzo"], ...changes.map((p) => [p.label, percentChange(p.priceChange), `${formatUnitPrice(p.firstPrice, p.unit)} → ${formatUnitPrice(p.lastPrice, p.unit)}`])]} /> : undefined}
                >
                  {changes.length === 0 ? none("Nessun prodotto comprato in giorni diversi con un prezzo cambiato.") : (
                    <BarList
                      rows={changes.map((p) => {
                        const up = p.priceChange > 0;
                        return {
                          key: p.key, label: p.label, value: p.priceChange, valueLabel: percentChange(p.priceChange),
                          color: up ? t.increase : t.saving, valueColor: up ? t.increase : t.saving,
                          detail: `${formatUnitPrice(p.firstPrice, p.unit)} il ${day(p.firstDay)} → ${formatUnitPrice(p.lastPrice, p.unit)} il ${day(p.lastDay)}`,
                        };
                      })}
                    />
                  )}
                </ChartCard>
                <ChartCard title="Andamento del prezzo" description="Il prezzo pagato a ogni acquisto, per negozio.">
                  <PriceHistory
                    products={pstats} purchases={view?.purchases ?? []}
                    colorOf={(s) => (s === null ? t.mutedForeground : storeColor(s))}
                  />
                </ChartCard>
                <ChartCard
                  title="Prezzo al kg e al litro"
                  description="Formati e marche dello stesso tipo di prodotto (stessa prima parola) confrontati sul prezzo al kg o al litro."
                  table={unitGroups.length ? <DataRows rows={[["Prodotto", "Prezzo"], ...unitGroups.flatMap((g) => g.products.map((p: Product) => [p.label, formatUnitPrice(p.measuredPrice!.value, g.unit)]))]} /> : undefined}
                >
                  <UnitPricesBody products={pstats} />
                </ChartCard>
                <ChartCard
                  title="Acquisti frequenti"
                  description="Quante volte compri un prodotto e quanto lo paghi in media: in alto a destra quelli su cui conviene concentrarsi. La dimensione è la spesa totale."
                  table={freq.length ? <DataRows rows={[["Prodotto", "Acquisti", "Prezzo medio", "Spesa totale"], ...[...freq].sort((x, y) => y.size - x.size).map((p) => [p.label, formatNumber(p.x, 0), formatUnitPrice(p.y, freqUnit), money(p.size)])]} /> : undefined}
                >
                  {freq.length === 0 ? none("Nessun prodotto comprato più di una volta nel periodo.") : (
                    <Scatter points={freq} formatPrice={(v) => formatUnitPrice(v, freqUnit)} />
                  )}
                </ChartCard>
              </DashSection>
            </>
          )}
        </>
      )}
      </View>
    </Screen>
  );
}
