import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { AccessibilityInfo, Keyboard, Pressable, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from "react-native";
import Animated from "react-native-reanimated";
import { Button, DateField, Select, Txt, type Focusable, type SelectOption } from "./components";
import { Disclosure } from "./disclosure";
import { Icon } from "./icons";
import { AVOIDABILITY_LABEL, CATEGORY_LABEL, PAYMENT_METHOD_LABEL } from "./labels";
import { animateIn } from "./motion";
import type { SavePhase } from "./receipt-form";
import { mathLine } from "./receipt-summary";
import { useTheme } from "./theme";
import { toast } from "./toast";
import { alpha, em, tokens } from "./tokens";
import { errorMessage } from "@/lib/errors";
import {
  emptyManualItem, formItemsMismatch, totalFromItems, validateManualForm, type ItemForm, type ReceiptForm,
} from "@/lib/receipt-form";
import type { components } from "@/lib/schema";
import { avoidabilities, categories, paymentMethods } from "@/lib/shared/enums";
import { formatAmountInput, formatCurrency } from "@/lib/shared/format";

// Pezzi "iOS" del dettaglio scontrino della web (features/receipts/ios, ItemRows, ExtractionForm).

/** `--tint` di globals.css (non è tra i token generati). */
const TINT = { light: "#8f5200", dark: "#ffb340" } as const;
export const useTint = () => TINT[useTheme().scheme];

const tabular: TextStyle = { fontVariant: ["tabular-nums"] };
const PANEL_IN = animateIn({ duration: 200, y: -4 });

export const announce = (text: string) => AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true });

/** `role="alert"` della web: su iOS VoiceOver va avvisato quando il testo compare o cambia. */
export function Announce({ text }: { text: string }) {
  useEffect(() => announce(text), [text]);
  return null;
}

/** Gruppo bianco con angoli da 20. */
export function Group({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return <View style={[{ backgroundColor: t.card, borderRadius: 20, overflow: "hidden" }, style]}>{children}</View>;
}

export const SectionTitle = ({ children }: { children: string }) => (
  <Txt
    weight="bold" accessibilityRole="header"
    style={{ fontSize: 22, lineHeight: 28, letterSpacing: em(tokens.tracking.tight, 22), paddingHorizontal: 4 }}
  >
    {children}
  </Txt>
);

/** Riquadro ambra con angoli da 14 (quadratura righe/totale, confidenza bassa). */
export function Warning({ children }: { children: string }) {
  const t = useTheme();
  const p = tokens.palette;
  const dark = t.scheme === "dark";
  const fg = dark ? p.amber100 : p.amber900;
  return (
    <View
      accessibilityRole="text"
      style={{
        flexDirection: "row", alignItems: "flex-start", gap: 8, borderRadius: 14, borderWidth: 1,
        borderColor: alpha(p.amber600, 0.4), backgroundColor: dark ? alpha(p.amber950, 0.4) : p.amber50, padding: 12,
      }}
    >
      <View style={{ marginTop: 2 }}><Icon name="triangle-alert" size={16} color={fg} /></View>
      <Txt size="sm" style={{ flex: 1, color: fg }}>{children}</Txt>
    </View>
  );
}

/** Separatore sottile rientrato di 16 (`border-border ml-4 border-t`). */
export function useRowLine(first?: boolean): ViewStyle {
  const t = useTheme();
  return { marginLeft: 16, paddingRight: 16, borderTopWidth: first ? 0 : 1, borderTopColor: t.border };
}

/** Riga etichetta a sinistra, valore a destra. `stacked`: etichetta sopra (campi lunghi). */
function Row({
  label, suffix, error, stacked, first, children,
}: { label: string; suffix?: string; error?: string; stacked?: boolean; first?: boolean; children: ReactNode }) {
  const line = useRowLine(first);
  return (
    <View style={[line, { paddingVertical: 2 }]}>
      <View
        style={[
          { minHeight: 52, gap: 12 },
          stacked ? { justifyContent: "center", paddingVertical: 8 } : { flexDirection: "row", alignItems: "center" },
        ]}
      >
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
          <Txt>{label}</Txt>
          {suffix ? <Txt tone="muted" style={{ fontSize: 13 }}>({suffix})</Txt> : null}
        </View>
        {stacked ? children : <View style={{ flex: 1, minWidth: 0, alignItems: "stretch" }}>{children}</View>}
      </View>
      {error ? <Txt size="sm" tone="danger" style={{ paddingBottom: 8 }}>{error}</Txt> : null}
      {error ? <Announce text={`${label}: ${error}`} /> : null}
    </View>
  );
}

/** Campo senza bordo di una riga: testo grigio a destra, anello di 2 con il focus. */
function RowInput({
  ref, invalid, left, multiline, style, onFocus, onBlur, ...props
}: Omit<TextInputProps, "style"> & {
  ref?: (el: Focusable | null) => void;
  invalid?: boolean;
  left?: boolean;
  style?: StyleProp<TextStyle>;
}) {
  const t = useTheme();
  const [focus, setFocus] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  return (
    <TextInput
      ref={(el) => { input.current = el; ref?.(el); }}
      allowFontScaling={false}
      placeholderTextColor={alpha(invalid ? t.destructive : t.mutedForeground, 0.5)}
      multiline={multiline}
      {...props}
      onFocus={(e) => { setFocus(true); onFocus?.(e); }}
      onBlur={(e) => { setFocus(false); onBlur?.(e); }}
      style={[
        {
          fontSize: 16, color: invalid ? t.destructive : t.mutedForeground, borderRadius: tokens.radius.md,
          padding: 0, boxShadow: focus ? `0 0 0 2px ${t.ring}` : undefined,
        },
        multiline ? { lineHeight: 24 } : { minHeight: 44, textAlign: left ? "left" : "right" },
        tabular,
        style,
      ]}
    />
  );
}

/** `<select>` di una riga: senza bordo, appoggiato a destra, testo grigio (rosso se non valido). */
function RowSelect({
  focusRef, invalid, ...props
}: {
  invalid?: boolean;
  focusRef?: (el: Focusable | null) => void;
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  accessibilityLabel: string;
}) {
  return (
    <View style={{ alignItems: "flex-end" }}>
      <Select ref={focusRef} {...props} tone={invalid ? "danger" : "muted"} style={{ borderWidth: 0, backgroundColor: "transparent", maxWidth: "100%" }} />
    </View>
  );
}

/** Pulsante "nudo" della web (`<button>` con classi proprie). */
function Plain({
  label, onPress, disabled, style, textStyle,
}: { label: string; onPress: () => void; disabled?: boolean; style: ViewStyle; textStyle: TextStyle }) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled} onPress={onPress}
      style={[{ justifyContent: "center", alignItems: "center" }, style, disabled ? { opacity: 0.7 } : null]}
    >
      <Txt style={textStyle}>{label}</Txt>
    </Pressable>
  );
}

const choose = (labels: Record<string, string>, list: readonly string[], first: string): SelectOption[] => [
  { value: "", label: first },
  ...list.map((value) => ({ value, label: labels[value]! })),
];
const CATEGORY_OPTIONS = choose(CATEGORY_LABEL, categories, "Scegli…");
const ITEM_CATEGORY_OPTIONS = choose(CATEGORY_LABEL, categories, "Come lo scontrino");
const AVOIDABILITY_OPTIONS = choose(AVOIDABILITY_LABEL, avoidabilities, "Non indicata");
const PAYMENT_OPTIONS = choose(PAYMENT_METHOD_LABEL, paymentMethods, "Scegli…");

const DOT: Record<string, string> = { essenziale: "#2f9e5b", utile: "#3b7ddd", superfluo: "#e8930c" };

const TOP_FIELDS = [
  "merchantName", "purchasedAt", "total", "currency", "category", "paymentMethod", "merchantVat", "taxTotal", "notes",
];
const ITEM_FIELDS = ["description", "category", "quantity", "unitPrice", "amount", "vatRate"];

/**
 * ExtractionForm della web: "Righe" e "Dati dello scontrino" chiuse, righe in sintesi con una sola
 * aperta, poi "Salva modifiche". `onSave` riceve il form e il corpo validato; se lancia, l'errore
 * compare sotto il pulsante. I messaggi di esito li mostra il chiamante.
 */
export function ExtractionForm({
  initial, onSave, autoFocus, phase,
}: {
  initial: ReceiptForm;
  onSave: (form: ReceiptForm, input: components["schemas"]["ManualReceiptInput"]) => Promise<ReceiptForm | void>;
  /** Link "Correggi": sezione dati aperta e focus sull'Esercente. */
  autoFocus?: boolean;
  phase: SavePhase;
}) {
  const t = useTheme();
  const tint = useTint();
  const [form, setForm] = useState(initial);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [rowsOpen, setRowsOpen] = useState(false);
  const [dataOpen, setDataOpen] = useState(!!autoFocus);
  const pending = busy || phase !== "idle";

  const set = (patch: Partial<ReceiptForm>) => setForm((old) => ({ ...old, ...patch }));
  const setItem = (index: number, patch: Partial<ItemForm>) =>
    setForm((old) => ({ ...old, items: old.items.map((item, i) => (i === index ? { ...item, ...patch } : item)) }));

  const refs = useRef<Record<string, Focusable | null>>({});
  const reg = (key: string) => (el: Focusable | null) => { refs.current[key] = el; };
  const validation = validateManualForm(form);
  const errors: Record<string, string | undefined> = submitted && !validation.ok ? validation.errors : {};
  const mismatch = formItemsMismatch(form);

  const computeTotal = () => {
    const total = totalFromItems(form.items);
    if (total === null) return toast.info("Nessuna riga con un importo da sommare.");
    set({ total: formatAmountInput(total) });
  };

  const save = async () => {
    setSubmitted(true);
    if (!validation.ok) {
      // Le sezioni con errori si aprono; il focus va al primo campo dopo il ridisegno.
      const top = TOP_FIELDS.find((k) => validation.errors[k]);
      const row = form.items
        .flatMap((_, i) => ITEM_FIELDS.map((f) => `items.${i}.${f}`))
        .find((k) => validation.errors[k]);
      if (row) {
        setRowsOpen(true);
        setOpen(Number(row.split(".")[1]));
      }
      if (top) setDataOpen(true);
      const first = top ?? row;
      if (first) setTimeout(() => refs.current[first]?.focus(), 50);
      return;
    }
    // Come il fieldset disabled della web: niente testo digitato durante il salvataggio.
    Keyboard.dismiss();
    setBusy(true);
    setError(null);
    try {
      const next = await onSave(form, validation.input);
      if (next) {
        setForm(next);
        setSubmitted(false);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const dateValue = form.day && form.time ? `${form.day}T${form.time}` : form.day;
  const decimal = { keyboardType: "decimal-pad", autoComplete: "off" } as const;

  return (
    <View accessibilityLabel="Dati dello scontrino" style={{ gap: 36 }}>
      {/* `<fieldset disabled>`: fermo durante salvataggio e rilancio. */}
      <View pointerEvents={pending ? "none" : "auto"} style={{ gap: 36 }}>
        <Disclosure title="Righe" badge={String(form.items.length)} open={rowsOpen} onOpenChange={setRowsOpen}>
          <Txt size="sm" tone="muted" style={{ marginTop: -8, paddingHorizontal: 4 }}>
            Facoltative: i singoli articoli dello scontrino.
          </Txt>
          <Group>
            {form.items.map((item, i) => {
              const at = `items.${i}.`;
              const isOpen = open === i;
              return (
                <View key={i} accessibilityLabel={`Riga ${i + 1}`} style={{ borderBottomWidth: 1, borderBottomColor: t.border }}>
                  <Pressable
                    accessibilityRole="button" accessibilityState={{ expanded: isOpen }} onPress={() => setOpen(isOpen ? null : i)}
                    style={{ minHeight: 44, flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 16, paddingVertical: 18 }}
                  >
                    <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
                      <Txt weight="semibold" style={{ fontSize: 17, lineHeight: 22 }}>{item.description.trim() || "Nuova riga"}</Txt>
                      <Txt tone="muted" style={[{ fontSize: 15, lineHeight: 20 }, tabular]}>{mathLine(item)}</Txt>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 7 }}>
                        <Txt size="sm" tone="muted">{item.category ? CATEGORY_LABEL[item.category] : "Come lo scontrino"}</Txt>
                        <View style={{ width: 8, height: 8, borderRadius: 4, marginLeft: 5, backgroundColor: DOT[item.avoidability ?? ""] ?? "#a5a5ad" }} />
                        <Txt size="sm" tone="muted">{item.avoidability ? AVOIDABILITY_LABEL[item.avoidability] : "Non indicata"}</Txt>
                      </View>
                    </View>
                    <Txt weight="semibold" style={[{ fontSize: 17, lineHeight: 22 }, tabular]}>
                      {item.amount.trim() ? `${item.amount.trim()} €` : "–"}
                    </Txt>
                    {/* chevron-up = chevron-down capovolta */}
                    <View style={{ marginTop: 2, transform: [{ rotate: isOpen ? "180deg" : "0deg" }] }}>
                      <Icon name="chevron-down" size={20} color={t.mutedForeground} />
                    </View>
                  </Pressable>
                  {isOpen ? (
                    <Animated.View
                      style={[{ marginHorizontal: 12, marginBottom: 14, borderRadius: 14, backgroundColor: t.background }, PANEL_IN]}
                    >
                      <Row first label="Descrizione" error={errors[`${at}description`]}>
                        <RowInput
                          ref={reg(`${at}description`)} accessibilityLabel="Descrizione" value={item.description}
                          invalid={!!errors[`${at}description`]} onChangeText={(description) => setItem(i, { description })}
                        />
                      </Row>
                      <Row label="Categoria prodotto">
                        <RowSelect
                          focusRef={reg(`${at}category`)} accessibilityLabel="Categoria prodotto" value={item.category ?? ""}
                          options={ITEM_CATEGORY_OPTIONS}
                          onChange={(v) => setItem(i, { category: (v || null) as ItemForm["category"] })}
                        />
                      </Row>
                      <Row label="Evitabilità">
                        <RowSelect
                          accessibilityLabel="Evitabilità" value={item.avoidability ?? ""} options={AVOIDABILITY_OPTIONS}
                          onChange={(v) => setItem(i, { avoidability: (v || null) as ItemForm["avoidability"] })}
                        />
                      </Row>
                      {([
                        ["quantity", "Quantità", "Non indicata"],
                        ["unitPrice", "Prezzo unitario", undefined],
                        ["amount", "Importo", undefined],
                        ["vatRate", "Aliquota IVA %", undefined],
                      ] as const).map(([name, label, placeholder]) => (
                        <Row key={name} label={label} error={errors[`${at}${name}`]}>
                          <RowInput
                            ref={reg(`${at}${name}`)} accessibilityLabel={label} value={item[name]} placeholder={placeholder}
                            keyboardType="decimal-pad" invalid={!!errors[`${at}${name}`]}
                            onChangeText={(value) => setItem(i, { [name]: value })}
                          />
                        </Row>
                      ))}
                      <View
                        style={{
                          marginLeft: 16, paddingRight: 16, borderTopWidth: 1, borderTopColor: t.border,
                          flexDirection: "row", alignItems: "center", justifyContent: "space-between",
                        }}
                      >
                        <Button variant="ghost" px={0} style={{ height: 44 }} textStyle={{ color: tint, fontSize: 16 }} onPress={() => setOpen(null)}>
                          Chiudi
                        </Button>
                        <Button
                          variant="ghost" px={0} style={{ height: 44 }} textStyle={{ color: t.destructive, fontSize: 16 }}
                          accessibilityLabel={`Rimuovi la riga ${i + 1}`}
                          onPress={() => { setOpen(null); set({ items: form.items.filter((_, index) => index !== i) }); }}
                        >
                          Rimuovi la riga
                        </Button>
                      </View>
                    </Animated.View>
                  ) : null}
                </View>
              );
            })}
            <Plain
              label="Aggiungi riga" style={{ minHeight: 54, paddingHorizontal: 16, alignItems: "flex-start" }}
              textStyle={{ fontSize: 17, color: tint }}
              onPress={() => {
                // Una riga nuova si apre subito, con il focus sulla descrizione.
                const i = form.items.length;
                setOpen(i);
                set({ items: [...form.items, emptyManualItem()] });
                setTimeout(() => refs.current[`items.${i}.description`]?.focus(), 50);
              }}
            />
          </Group>
          <Plain
            label="Calcola totale dalle righe" onPress={computeTotal}
            style={{ minHeight: 48, borderRadius: 14, backgroundColor: t.card }} textStyle={{ fontWeight: "600" }}
          />
        </Disclosure>

        <Disclosure title="Dati dello scontrino" open={dataOpen} onOpenChange={setDataOpen}>
          <Group>
            <Row first stacked label="Esercente" error={errors.merchantName}>
              <RowInput
                left ref={reg("merchantName")} accessibilityLabel="Esercente" value={form.merchantName} autoFocus={autoFocus}
                autoComplete="organization" invalid={!!errors.merchantName} onChangeText={(merchantName) => set({ merchantName })}
              />
            </Row>
            <Row label="Data e ora" error={errors.purchasedAt}>
              <View style={{ alignItems: "flex-end" }}>
                <DateField
                  ref={reg("purchasedAt")} accessibilityLabel="Data e ora" mode="datetime" value={dateValue}
                  tone={errors.purchasedAt ? "danger" : "muted"}
                  style={{ borderWidth: 0, backgroundColor: "transparent", paddingHorizontal: 0, minWidth: 172, alignItems: "flex-end" }}
                  onChange={(v) => { const [day = "", time = ""] = v.split("T"); set({ day, time }); }}
                />
              </View>
            </Row>
            <Row label="Totale" error={errors.total}>
              <RowInput
                ref={reg("total")} accessibilityLabel="Totale" value={form.total} placeholder="0,00" {...decimal}
                invalid={!!errors.total} onChangeText={(total) => set({ total })}
              />
            </Row>
            <Row label="Valuta" error={errors.currency}>
              <RowInput
                ref={reg("currency")} accessibilityLabel="Valuta" value={form.currency} maxLength={3} autoCapitalize="characters"
                autoComplete="off" invalid={!!errors.currency} onChangeText={(currency) => set({ currency: currency.toUpperCase() })}
              />
            </Row>
          </Group>
          <Txt tone="muted" style={{ fontSize: 13, paddingHorizontal: 16 }}>Usa la virgola per i decimali, es. 12,50.</Txt>
          <Group>
            <Row first label="Categoria" error={errors.category}>
              <RowSelect
                focusRef={reg("category")} invalid={!!errors.category} accessibilityLabel="Categoria" value={form.category ?? ""} options={CATEGORY_OPTIONS}
                onChange={(v) => set({ category: (v || null) as ReceiptForm["category"] })}
              />
            </Row>
            <Row label="Evitabilità" suffix="facoltativo">
              <RowSelect
                accessibilityLabel="Evitabilità" value={form.avoidability ?? ""} options={AVOIDABILITY_OPTIONS}
                onChange={(v) => set({ avoidability: (v || null) as ReceiptForm["avoidability"] })}
              />
            </Row>
            <Row label="Metodo di pagamento" error={errors.paymentMethod}>
              <RowSelect
                focusRef={reg("paymentMethod")} invalid={!!errors.paymentMethod} accessibilityLabel="Metodo di pagamento" value={form.paymentMethod ?? ""}
                options={PAYMENT_OPTIONS} onChange={(v) => set({ paymentMethod: (v || null) as ReceiptForm["paymentMethod"] })}
              />
            </Row>
          </Group>
          <Group>
            <Row first label="Partita IVA" suffix="facoltativo" error={errors.merchantVat}>
              <RowInput
                ref={reg("merchantVat")} accessibilityLabel="Partita IVA" value={form.merchantVat} autoComplete="off"
                invalid={!!errors.merchantVat} onChangeText={(merchantVat) => set({ merchantVat })}
              />
            </Row>
            <Row label="IVA totale" suffix="facoltativo" error={errors.taxTotal}>
              <RowInput
                ref={reg("taxTotal")} accessibilityLabel="IVA totale" value={form.taxTotal} placeholder="0,00" {...decimal}
                invalid={!!errors.taxTotal} onChangeText={(taxTotal) => set({ taxTotal })}
              />
            </Row>
          </Group>
          <Group style={{ paddingHorizontal: 16, paddingVertical: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
              <Txt>Note</Txt>
              <Txt tone="muted" style={{ fontSize: 13 }}>(facoltativo)</Txt>
            </View>
            <RowInput
              multiline ref={reg("notes")} accessibilityLabel="Note" value={form.notes} textAlignVertical="top"
              style={{ marginTop: 8, height: 120 }} onChangeText={(notes) => set({ notes })}
            />
            {errors.notes ? <Txt size="sm" tone="danger">{errors.notes}</Txt> : null}
          </Group>
        </Disclosure>
      </View>
      {mismatch ? (
        <Warning>
          {`La somma delle righe (${formatCurrency(mismatch.sum)}) non coincide con il totale (${formatCurrency(mismatch.total)}): differenza di ${formatCurrency(Math.abs(mismatch.difference))}. Controlla che non manchino righe o che non ce ne siano di ripetute, oppure usa "Calcola totale dalle righe".`}
        </Warning>
      ) : null}
      <Plain
        label={phase === "reextracting" ? "Rilancio estrazione…" : busy || phase === "saving" ? "Salvataggio…" : "Salva modifiche"}
        disabled={pending} onPress={() => void save()}
        style={{ minHeight: 54, borderRadius: 18, backgroundColor: t.brand }}
        textStyle={{ fontSize: 17, fontWeight: "700", color: t.brandForeground }}
      />
      {error ? (
        <View accessibilityRole="alert" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Announce text={error} />
          <Icon name="triangle-alert" size={16} color={t.destructive} />
          <Txt size="sm" tone="danger" style={{ flex: 1 }}>{error}</Txt>
        </View>
      ) : null}
    </View>
  );
}
