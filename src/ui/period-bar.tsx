import { useEffect, useRef, useState, type ComponentRef, type RefObject } from "react";
import { AccessibilityInfo, findNodeHandle, Modal, Pressable, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { periodTitle, quickRange, shiftRange, stepMonths } from "@/lib/shared/dashboard-period";
import type { DateRange } from "@/lib/shared/period";
import { DateField, Field, Select, Txt } from "./components";
import { Icon } from "./icons";
import { useTheme } from "./theme";
import { tokens } from "./tokens";

// ---------------------------------------------------------------- periodo (come la web: PeriodBar)

const QUICK = [1, 3, 6, 12] as const;
const QUICK_LABEL: Record<number, string> = { 1: "1 mese", 3: "3 mesi", 6: "6 mesi", 12: "1 anno" };

// ---------------------------------------------------------------- barra e pannello

type Draft = { from: string; to: string; store: string | null; category: string | null };

/**
 * Barra del periodo (frecce + titolo) e pulsante "Filtri" con il pannello sotto la barra, sopra i
 * contenuti. Le scelte sono una bozza finché non si preme "Applica"; indietro o un tocco fuori la
 * scartano. Il pannello è in un Modal: un figlio assoluto fuori dai bordi non riceve i tocchi.
 */
export function PeriodBar({
  range, store, category, stores, categoryOptions, onApply,
}: {
  range: DateRange;
  store: string | null;
  category: string | null;
  stores: string[];
  categoryOptions: { value: string; label: string }[];
  onApply: (next: Draft) => void;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const barRef = useRef<ComponentRef<typeof View>>(null);
  const triggerRef = useRef<ComponentRef<typeof View>>(null);
  const firstRef = useRef<ComponentRef<typeof Pressable>>(null);
  const [open, setOpen] = useState(false);
  const [top, setTop] = useState(0);
  const [draft, setDraft] = useState<Draft>({ from: "", to: "", store, category });
  const activeFilters = (store ? 1 : 0) + (category ? 1 : 0);
  const previous = stepMonths(range, -1);
  const next = stepMonths(range, 1);
  const title = periodTitle(range) ?? "Date personalizzate";
  const current = () => ({ from: range.from ?? "", to: range.to ?? "" });

  const focus = (ref: RefObject<object | null>) => {
    const tag = ref.current ? findNodeHandle(ref.current as never) : null;
    if (tag) AccessibilityInfo.setAccessibilityFocus(tag);
  };
  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) setTimeout(() => focus(triggerRef), 100);
  };
  const toggle = () => {
    if (open) return close(true);
    setDraft({ ...current(), store, category });
    barRef.current?.measureInWindow((_x, y, _w, h) => {
      setTop(y + h + 8);
      setOpen(true);
    });
  };
  useEffect(() => {
    if (open) setTimeout(() => focus(firstRef), 150);
  }, [open]);

  const move = (direction: -1 | 1) => {
    const delta = stepMonths(range, direction);
    if (delta === 0 || !range.from || !range.to) return;
    onApply({ ...shiftRange({ from: range.from, to: range.to }, delta), store, category });
  };

  const invalid = Boolean(draft.from && draft.to && draft.from > draft.to);
  const quick = QUICK.findIndex((n) => {
    const q = quickRange(n);
    return draft.from === q.from && draft.to === q.to;
  });
  const storeList = draft.store && !stores.includes(draft.store) ? [draft.store, ...stores] : stores;
  const apply = () => {
    if (invalid) return;
    onApply(draft);
    close(true);
  };
  const arrow = (dir: -1 | 1, disabled: boolean) => (
    <Pressable
      accessibilityRole="button" accessibilityLabel={dir === -1 ? "Mese precedente" : "Mese successivo"}
      accessibilityState={{ disabled }} disabled={disabled} onPress={() => move(dir)}
      style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.4 : 1 }}
    >
      <Icon name={dir === -1 ? "chevron-left" : "chevron-right"} size={20} color={t.mutedForeground} />
    </Pressable>
  );
  const panelWidth = Math.min(600, width - 32);

  return (
    <View ref={barRef} collapsable={false} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 1 }}>
        {arrow(-1, previous === 0)}
        <Txt size="xl" weight="bold" tracking="tight" accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1, fontSize: 21, lineHeight: 28 }}>
          {title.charAt(0).toUpperCase() + title.slice(1)}
        </Txt>
        {arrow(1, next <= 0)}
      </View>
      <View ref={triggerRef} collapsable={false}>
        <Pressable
          accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={toggle}
          style={{
            height: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: t.border, backgroundColor: t.card,
            flexDirection: "row", alignItems: "center", gap: 8,
          }}
        >
          <Icon name="list-filter" size={18} color={t.foreground} />
          <Txt weight="medium" style={{ fontSize: 15 }}>{activeFilters > 0 ? `Filtri · ${activeFilters}` : "Filtri"}</Txt>
        </Pressable>
      </View>

      <Modal transparent visible={open} animationType="none" onRequestClose={() => close(true)}>
        {/* Un tocco fuori chiude e scarta la bozza. */}
        <Pressable accessibilityLabel="Chiudi i filtri" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} onPress={() => close(false)} />
        <View
          accessibilityViewIsModal accessibilityLabel="Filtri"
          style={{
            position: "absolute", top: Math.min(top, height - insets.bottom - 120), right: 16, width: panelWidth, padding: 20, gap: 16,
            backgroundColor: t.card, borderRadius: 20, borderWidth: 1, borderColor: t.border,
            boxShadow: "0 18px 48px rgba(30,41,59,0.22)",
          }}
        >
          <View
            accessibilityLabel="Scorciatoie del periodo"
            style={{ flexDirection: "row", gap: 4, padding: 4, borderRadius: 26, backgroundColor: t.soft }}
          >
            {QUICK.map((n, i) => (
              <Pressable
                key={n} ref={i === 0 ? firstRef : undefined} accessibilityRole="button"
                accessibilityState={{ selected: quick === i }}
                onPress={() => setDraft({ ...draft, ...quickRange(n) })}
                style={{
                  flex: 1, height: 44, borderRadius: 22, paddingHorizontal: 8, alignItems: "center", justifyContent: "center",
                  backgroundColor: quick === i ? t.background : "transparent",
                  boxShadow: quick === i ? tokens.shadow.sm : undefined,
                }}
              >
                <Txt size="sm" weight={quick === i ? "bold" : "normal"} tone={quick === i ? "text" : "muted"} numberOfLines={1}>
                  {QUICK_LABEL[n]}
                </Txt>
              </Pressable>
            ))}
          </View>
          {/* Griglia a due colonne della web: gap 12 anche tra le righe. */}
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
              <Field label="Dal" style={{ flex: 1 }}>
                {(c) => (
                  <DateField
                    {...c} value={draft.from} onChange={(from) => setDraft({ ...draft, from })}
                    style={{ borderRadius: tokens.radius.xl, backgroundColor: t.card }}
                  />
                )}
              </Field>
              <Field label="Al" style={{ flex: 1 }} invalid={invalid}
                error={invalid ? "La data finale è prima di quella iniziale." : null}>
                {(c) => (
                  <DateField
                    {...c} value={draft.to} onChange={(to) => setDraft({ ...draft, to })} invalid={invalid}
                    style={{ borderRadius: tokens.radius.xl, backgroundColor: t.card }}
                  />
                )}
              </Field>
            </View>
            <View style={{ flexDirection: "row", gap: 12 }}>
              <Field label="Negozio" style={{ flex: 1 }}>
                {(c) => (
                  <Select
                    {...c} look="card" value={draft.store ?? ""}
                    options={[{ value: "", label: "Tutti i negozi" }, ...storeList.map((s) => ({ value: s, label: s }))]}
                    onChange={(v) => setDraft({ ...draft, store: v || null })}
                  />
                )}
              </Field>
              <Field label="Categoria" style={{ flex: 1 }}>
                {(c) => (
                  <Select
                    {...c} look="card" value={draft.category ?? ""}
                    options={[{ value: "", label: "Tutte le categorie" }, ...categoryOptions]}
                    onChange={(v) => setDraft({ ...draft, category: v || null })}
                  />
                )}
              </Field>
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <Pressable
              accessibilityRole="button" onPress={() => setDraft({ ...quickRange(1), store: null, category: null })}
              style={{ height: 44, justifyContent: "center", paddingHorizontal: 8 }}
            >
              <Txt size="sm" tone="muted">Togli i filtri</Txt>
            </Pressable>
            <Pressable
              accessibilityRole="button" accessibilityState={{ disabled: invalid }} disabled={invalid} onPress={apply}
              style={{
                height: 44, paddingHorizontal: 24, borderRadius: 22, justifyContent: "center",
                backgroundColor: t.primary, opacity: invalid ? 0.5 : 1,
              }}
            >
              <Txt weight="medium" style={{ fontSize: 15, color: t.primaryForeground }}>Applica</Txt>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}
