import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import {
  Badge, Button, EmptyState, ErrorState, ErrorText, Field, Screen, Select, Skeleton, Spinner, Txt,
} from "@/ui/components";
import { ReceiptStatusBadge, SourceBadge } from "@/ui/badges";
import { Disclosure } from "@/ui/disclosure";
import { Dialog, DialogActions, DialogFooter } from "@/ui/dialog";
import { Icon, type IconName } from "@/ui/icons";
import { CATEGORY_LABEL, PROVIDER_LABEL } from "@/ui/labels";
import { announce, ExtractionForm, Group, SectionTitle, Warning, useRowLine, useTint } from "@/ui/receipt-extraction";
import { BackLink, type SavePhase } from "@/ui/receipt-form";
import { categoryTotals } from "@/ui/receipt-summary";
import { useTheme } from "@/ui/theme";
import { toast } from "@/ui/toast";
import { alpha, em, tokens } from "@/ui/tokens";
import { api, type Schemas } from "@/lib/api";
import { ApiError, errorMessage, extractionErrorMessage } from "@/lib/errors";
import { unwrap } from "@/lib/client";
import { safeFileUrl } from "@/ui/file-url";
import { formFromExtraction, type ReceiptForm } from "@/lib/receipt-form";
import { isLowConfidence } from "@/lib/shared/extraction";
import { formatAmountInput, formatCurrency, formatDateTime, formatNumber } from "@/lib/shared/format";

const AI_SETTINGS_CODES = new Set([
  "USER_KEY_MISSING", "USER_KEY_INVALID", "USER_KEY_QUOTA", "PLATFORM_QUOTA_EXCEEDED", "AI_NOT_CONFIGURED",
]);
const OWN_KEY_CODES = new Set(["PLATFORM_QUOTA_EXCEEDED", "AI_NOT_CONFIGURED"]);
const ZOOM_LEVELS = [1, 1.5, 2, 3] as const;
const METHOD_LABEL = { llm: "Lettura automatica", manual: "Inserimento manuale" } as const;
const NA = "n/d";

const merchantLabel = (name: string | null | undefined) => name?.trim() || "Esercente non indicato";
const providerLabel = (p: string | null | undefined) =>
  !p ? NA : (PROVIDER_LABEL as Record<string, string>)[p] ?? p;
const isPending = (status: string) => status === "uploaded" || status === "processing";

const tabular = { fontVariant: ["tabular-nums" as const] };

function SummaryRow({ first, label, share, value }: { first: boolean; label: string; share: number; value: string }) {
  const t = useTheme();
  const line = useRowLine(first);
  return (
    <View style={[line, { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12 }]}>
      <View style={{ flex: 1, gap: 6, paddingVertical: 8 }}>
        <Txt>{label}</Txt>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: t.soft, overflow: "hidden" }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: t.brand, width: `${share}%` }} />
        </View>
      </View>
      <Txt weight="semibold" style={tabular}>{value}</Txt>
    </View>
  );
}

/** Totali per categoria delle righe (quelle senza categoria seguono lo scontrino), in sola lettura. */
function CategorySummary({ e }: { e: Schemas["ExtractionDetail"] }) {
  const rows = categoryTotals(e);
  if (rows.length === 0) return null;
  const sum = rows.reduce((s, r) => s + Math.max(r.total, 0), 0) || 1;
  return (
    <View style={{ gap: 14 }}>
      <SectionTitle>Per categoria</SectionTitle>
      <Group>
        {rows.map((r, i) => (
          <SummaryRow
            key={r.key} first={i === 0}
            label={r.key ? (CATEGORY_LABEL as Record<string, string>)[r.key] ?? r.key : "Senza categoria"}
            share={Math.max(2, Math.round((Math.max(r.total, 0) / sum) * 100))}
            value={formatCurrency(r.total, e.currency)}
          />
        ))}
      </Group>
    </View>
  );
}

function Notice({
  icon, title, error, spin, children,
}: { icon: IconName; title: string; error?: boolean; spin?: boolean; children?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View
      accessibilityRole={spin ? "progressbar" : undefined}
      style={{
        flexDirection: "row", gap: 12, padding: 16, borderRadius: tokens.radius.xl, borderWidth: 1,
        borderColor: error ? alpha(t.destructive, 0.3) : t.border,
        backgroundColor: error ? alpha(t.destructive, 0.05) : alpha(t.soft, 0.4),
      }}
    >
      <View style={{ marginTop: 2 }}>
        {spin ? <Spinner size={20} color={t.mutedForeground} /> : <Icon name={icon} size={20} color={error ? t.destructive : t.mutedForeground} />}
      </View>
      <View style={{ flex: 1, gap: 8 }}>
        <Txt size="sm" weight="semibold">{title}</Txt>
        {children}
      </View>
    </View>
  );
}

function StatusNotice({ status, errorCode }: { status: string; errorCode: string | null }) {
  const router = useRouter();
  if (isPending(status)) {
    return (
      <Notice icon="loader-circle" spin title="Estrazione in corso">
        <Txt size="sm" tone="muted">Stiamo leggendo lo scontrino: i dati compaiono qui tra poco.</Txt>
      </Notice>
    );
  }
  if (status === "pending_upload") {
    return (
      <Notice icon="cloud-upload" title="Caricamento non completato">
        <Txt size="sm" tone="muted">Il file non è stato caricato del tutto. Eliminalo e caricalo di nuovo da Aggiungi.</Txt>
      </Notice>
    );
  }
  if (status === "failed") {
    return (
      <Notice error icon="circle-alert" title="Estrazione non riuscita">
        <Txt size="sm">{extractionErrorMessage(errorCode)}</Txt>
        {AI_SETTINGS_CODES.has(errorCode ?? "") ? (
          <Button
            variant="outline" icon="settings" style={{ height: 44, alignSelf: "flex-start" }}
            onPress={() => router.push("/settings-ai")}
          >
            {OWN_KEY_CODES.has(errorCode ?? "") ? "Inserisci una chiave" : "Vai alle impostazioni"}
          </Button>
        ) : null}
      </Notice>
    );
  }
  return null;
}

function Placeholder({ icon, title, description }: { icon: IconName; title: string; description: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        minHeight: 192, alignItems: "center", justifyContent: "center", gap: 8, padding: 24, borderWidth: 1,
        borderStyle: "dashed", borderColor: t.border, borderRadius: tokens.radius.xl, backgroundColor: alpha(t.soft, 0.4),
      }}
    >
      <Icon name={icon} size={32} color={t.mutedForeground} />
      <Txt weight="semibold" style={{ textAlign: "center" }}>{title}</Txt>
      <Txt size="sm" tone="muted" style={{ textAlign: "center", maxWidth: 320 }}>{description}</Txt>
    </View>
  );
}

/** "Apri il file in una nuova scheda", ultima riga del gruppo. */
function OpenFile({ url }: { url: string }) {
  const t = useTheme();
  const tint = useTint();
  return (
    <View style={{ marginLeft: 16, paddingRight: 16, borderTopWidth: 1, borderTopColor: t.border, alignItems: "flex-start" }}>
      <Pressable
        accessibilityRole="link" onPress={() => void Linking.openURL(url)} style={{ minHeight: 48, justifyContent: "center" }}
      >
        <Txt style={{ color: tint }}>Apri il file in una nuova scheda</Txt>
      </Pressable>
    </View>
  );
}

function ImageViewer({ url }: { url: string }) {
  const t = useTheme();
  const [zoomIndex, setZoomIndex] = useState(0);
  const [failed, setFailed] = useState(false);
  const [ratio, setRatio] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const zoom = ZOOM_LEVELS[zoomIndex]!;
  if (failed) {
    return (
      <Placeholder
        icon="file-x" title="Non è stato possibile mostrare l'immagine."
        description="Il file non è stato caricato del tutto o non è più disponibile."
      />
    );
  }
  const zoomButton = (icon: IconName, size: number, label: string, disabled: boolean, next: number) => (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled}
      onPress={() => { setZoomIndex(next); announce(`Zoom ${Math.round(ZOOM_LEVELS[next]! * 100)}%`); }}
      style={{ width: 44, height: 48, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.4 : 1 }}
    >
      <Icon name={icon} size={size} color={t.foreground} />
    </Pressable>
  );
  return (
    <Group>
      {/* Altezza fissa: con lo zoom l'immagine si esplora scorrendo. */}
      <View
        accessibilityLabel="Immagine dello scontrino"
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ height: 360, overflow: "hidden", backgroundColor: t.soft }}
      >
        <ScrollView nestedScrollEnabled>
          {ratio === null ? <Skeleton height={width * (4 / 3)} radius={0} /> : null}
          <ScrollView horizontal nestedScrollEnabled>
            <Image
              source={{ uri: url }} contentFit="fill" accessibilityLabel="Immagine dello scontrino"
              onLoad={(e) => setRatio(e.source.width / e.source.height)}
              onError={() => setFailed(true)}
              style={ratio === null ? { width: 1, height: 1, position: "absolute", opacity: 0 } : { width: width * zoom, aspectRatio: ratio }}
            />
          </ScrollView>
        </ScrollView>
      </View>
      <View
        accessibilityRole="toolbar" accessibilityLabel="File originale"
        style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingLeft: 6, paddingRight: 16 }}
      >
        {zoomButton("zoom-out", 20, "Riduci", zoomIndex === 0, Math.max(0, zoomIndex - 1))}
        {zoomButton("zoom-in", 20, "Ingrandisci", zoomIndex === ZOOM_LEVELS.length - 1, Math.min(ZOOM_LEVELS.length - 1, zoomIndex + 1))}
        {zoomButton("maximize", 18, "Adatta alla finestra", zoomIndex === 0, 0)}
        <Txt tone="muted" style={[{ fontSize: 15, marginLeft: "auto" }, tabular]}>
          Zoom {Math.round(zoom * 100)}%
        </Txt>
      </View>
      <OpenFile url={url} />
    </Group>
  );
}

/** File originale: immagine con zoom, PDF da aprire fuori dall'app o riquadro per gli inserimenti manuali. */
function Viewer({ receipt, fileUrl }: { receipt: Schemas["Receipt"]; fileUrl?: string }) {
  const t = useTheme();
  if (receipt.source === "manual") {
    return <Placeholder icon="pen-line" title="Inserito a mano" description="Questo scontrino non ha un file: i dati sono stati inseriti con il form." />;
  }
  const url = safeFileUrl(fileUrl);
  if (!url) {
    return <Placeholder icon="file-x" title="File non disponibile" description="Il file non è stato caricato del tutto o non è più disponibile." />;
  }
  if (receipt.mimeType === "application/pdf") {
    return (
      <Group>
        <View style={{ alignItems: "center", gap: 8, padding: 24 }}>
          <Icon name="file-text" size={32} color={t.mutedForeground} />
          <Txt size="sm" style={{ textAlign: "center" }}>Apri il PDF per vederlo a schermo intero.</Txt>
        </View>
        <OpenFile url={url} />
      </Group>
    );
  }
  return <ImageViewer key={url} url={url} />;
}

function MetaRow({ first, label, value }: { first: boolean; label: string; value: string }) {
  const line = useRowLine(first);
  return (
    <View style={[line, { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12 }]}>
      <Txt>{label}</Txt>
      <Txt tone="muted" style={{ flex: 1, textAlign: "right" }}>{value}</Txt>
    </View>
  );
}

function Meta({ e, usage }: { e: Schemas["ExtractionDetail"]; usage: Schemas["ReceiptDetail"]["usage"] }) {
  const rows: [string, string][] = [["Metodo", METHOD_LABEL[e.method]]];
  if (e.method === "llm") {
    rows.push(
      ["Confidenza", e.confidence === null ? NA : `${formatNumber(Math.round(e.confidence * 100), 0)}%`],
      ["Provider", providerLabel(usage?.provider ?? e.provider)],
      ["Modello", usage?.model || e.model || NA],
      ["Token usati", usage?.totalTokens == null ? NA : formatNumber(usage.totalTokens, 0)],
    );
    if (e.keySource) rows.push(["Chiave", e.keySource === "platform" ? "Pitock AI" : "La tua chiave"]);
  }
  if (e.editedByUser) rows.push(["Correzione", "Modificata da te"]);
  return (
    <Disclosure title="Dettagli dell'estrazione">
      {isLowConfidence(e.confidence) ? <Warning>Confidenza bassa: controlla con attenzione i dati estratti.</Warning> : null}
      <Group>
        {rows.map(([label, value], i) => <MetaRow key={label} first={i === 0} label={label} value={value} />)}
      </Group>
    </Disclosure>
  );
}

/** Valori iniziali come extractionToFormValues della web: importi con due decimali. */
function editValues(e: Schemas["ExtractionDetail"]): ReceiptForm {
  const base = formFromExtraction(e);
  const amount = (v: number | null) => (v === null ? "" : formatAmountInput(v));
  return {
    ...base,
    total: amount(e.total),
    taxTotal: amount(e.taxTotal),
    items: base.items.map((item, i) => ({ ...item, amount: amount(e.items[i]!.amount) })),
  };
}

/** Corpo di PATCH /v1/extractions/{id} come toExtractionPatch della web. */
function toPatch(
  form: ReceiptForm, input: Schemas["ManualReceiptInput"], e: Schemas["ExtractionDetail"],
): Schemas["ExtractionPatch"] {
  return {
    merchantName: input.merchantName,
    purchasedAt: input.purchasedAt,
    total: input.total,
    currency: input.currency,
    category: input.category,
    paymentMethod: input.paymentMethod,
    avoidability: input.avoidability ?? null,
    merchantVat: input.merchantVat ?? null,
    taxTotal: input.taxTotal ?? null,
    notes: input.notes ?? null,
    items: (input.items ?? []).map((item, i) => {
      const f = form.items[i]!;
      // Il prodotto normalizzato vale solo se la descrizione non è cambiata.
      const original = e.items.find(
        (o) =>
          o.description.trim() === item.description.trim() && o.normalizedName === f.normalizedName &&
          (o.brand ?? "") === f.brand && (o.size === null ? "" : String(o.size).replace(".", ",")) === f.size,
      );
      return original
        ? { ...item, normalizedName: original.normalizedName, brand: original.brand, size: original.size, sizeUnit: original.sizeUnit }
        : item;
    }),
  } as Schemas["ExtractionPatch"];
}

const small = { fontSize: 15, lineHeight: 21 };

function History({ id }: { id: string }) {
  const history = useQuery({
    queryKey: ["history", id],
    queryFn: () => unwrap(api.GET("/v1/receipts/{id}/extractions", { params: { path: { id } } })),
  });
  let content;
  if (history.isPending) {
    content = (
      <View accessibilityRole="progressbar" style={{ gap: 8 }}>
        <Skeleton height={56} />
        <Skeleton height={56} />
      </View>
    );
  } else if (history.isError) {
    content = <ErrorState description="Non è stato possibile caricare lo storico." onRetry={() => void history.refetch()} />;
  } else if (history.data.items.length === 0) {
    content = <Txt size="sm" tone="muted">Nessuna estrazione per questo scontrino.</Txt>;
  } else {
    content = (
      <View style={{ gap: 12 }}>
        {history.data.items.map((x) => (
          <Group key={x.id} style={{ gap: 5, padding: 16 }}>
            <Txt weight="semibold">Estrazione del {formatDateTime(x.createdAt)}</Txt>
            <Txt tone="muted" style={small}>
              {[METHOD_LABEL[x.method], x.provider && providerLabel(x.provider), x.model].filter(Boolean).join(" · ")}
            </Txt>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
              <Txt style={[small, { flexShrink: 1 }]}>{merchantLabel(x.merchantName)}</Txt>
              {x.total !== null ? (
                <Txt weight="semibold" style={[small, tabular]}>{formatCurrency(x.total, x.currency)}</Txt>
              ) : null}
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
              {x.isCurrent ? <Badge variant="brand" label="Corrente" /> : null}
              {x.editedByUser ? <Badge variant="outline" label="Modificata" /> : null}
            </View>
          </Group>
        ))}
      </View>
    );
  }
  return (
    <Disclosure title="Storico estrazioni" badge={history.data ? String(history.data.items.length) : undefined}>
      {content}
    </Disclosure>
  );
}

export default function ReceiptDetail() {
  const { id, edit } = useLocalSearchParams<{ id: string; edit?: string }>();
  const router = useRouter();
  const t = useTheme();
  const client = useQueryClient();
  const path = { params: { path: { id } } };
  const [showReextract, setShowReextract] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [provider, setProvider] = useState<Schemas["Provider"] | "">("");
  const [model, setModel] = useState("");
  const [phase, setPhase] = useState<SavePhase>("idle");
  const [relaunchError, setRelaunchError] = useState<string | null>(null);
  // Blocca doppi invii e rilanci concorrenti prima del ridisegno.
  const busy = useRef(false);

  const detail = useQuery({
    queryKey: ["receipt", id],
    queryFn: () => unwrap(api.GET("/v1/receipts/{id}", path)),
    // L'URL firmato del file dura 10 minuti.
    refetchInterval: (query) => {
      const status = query.state.data?.receipt.status;
      return status && isPending(status) ? 3000 : 8 * 60_000;
    },
  });
  // A elaborazione finita lo storico ha una nuova estrazione.
  const status = detail.data?.receipt.status;
  const previous = useRef(status);
  useEffect(() => {
    if (previous.current && status && isPending(previous.current) && !isPending(status)) {
      void client.invalidateQueries({ queryKey: ["history", id] });
      void client.invalidateQueries({ queryKey: ["receipts"] });
    }
    previous.current = status;
  }, [client, id, status]);

  const reextract = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/v1/receipts/{id}/reextract", {
        ...path, body: { ...(provider ? { provider } : {}), ...(model.trim() ? { model: model.trim() } : {}) },
      })),
    onSuccess: () => {
      setShowReextract(false);
      toast.success("Estrazione rilanciata: i nuovi dati arrivano tra poco.");
      void client.invalidateQueries();
    },
  });
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/v1/receipts/{id}", path)),
    onSuccess: () => {
      client.removeQueries({ queryKey: ["receipt", id] });
      void client.invalidateQueries();
      setShowDelete(false);
      toast.success("Scontrino eliminato.");
      router.replace("/receipts");
    },
  });

  /** Rilancio con le correzioni come dati confermati; attende la fine dell'elaborazione sul server. */
  const relaunch = async () => {
    setPhase("reextracting");
    try {
      await unwrap(api.POST("/v1/receipts/{id}/reextract", { ...path, body: { confirmCurrent: true } }));
      for (let i = 0; i < 80; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const d = await unwrap(api.GET("/v1/receipts/{id}", path));
        if (isPending(d.receipt.status)) continue;
        if (d.receipt.errorCode) setRelaunchError(extractionErrorMessage(d.receipt.errorCode));
        else if (d.receipt.status === "extracted") toast.success("Dati confermati: lo scontrino è pronto.");
        break;
      }
    } catch (err) {
      setRelaunchError(errorMessage(err));
    } finally {
      // Lista, dashboard e storico si aggiornano subito.
      void client.invalidateQueries();
      setPhase("idle");
      busy.current = false;
    }
  };
  const retry = () => {
    if (busy.current) return;
    busy.current = true;
    setRelaunchError(null);
    void relaunch();
  };

  if (detail.isPending) {
    return (
      <Screen gap={0}>
        <BackLink />
        <View accessibilityRole="progressbar" accessibilityLabel="Caricamento dello scontrino…" style={{ gap: 16 }}>
          <Skeleton width={240} height={32} />
          <View style={{ gap: 24 }}>
            <Skeleton height={384} radius={tokens.radius.xl} />
            <Skeleton height={384} radius={tokens.radius.xl} />
          </View>
        </View>
      </Screen>
    );
  }
  if (detail.isError) {
    const missing = detail.error instanceof ApiError && (detail.error.status === 404 || detail.error.status === 400);
    return (
      <Screen gap={0}>
        <BackLink />
        {missing ? (
          <EmptyState title="Scontrino non trovato" description="Lo scontrino non esiste o è stato eliminato." />
        ) : (
          <ErrorState description="Non è stato possibile caricare lo scontrino." onRetry={() => void detail.refetch()} />
        )}
      </Screen>
    );
  }

  const { receipt, extraction: e, fileUrl, usage } = detail.data;
  const isManual = receipt.source === "manual";
  const pending = isPending(receipt.status);
  const canReextract = !isManual && (receipt.status === "extracted" || receipt.status === "failed");
  const modelError = model.trim().length > 200 ? "Massimo 200 caratteri." : undefined;

  const openReextract = () => {
    setProvider("");
    setModel("");
    reextract.reset();
    setShowReextract(true);
  };
  const openDelete = () => {
    remove.reset();
    setShowDelete(true);
  };

  const actionBusy = phase !== "idle";
  const showForm = e && (!pending || actionBusy);
  const failure =
    phase === "idle" && !pending
      ? (relaunchError ?? (receipt.status === "extracted" && receipt.errorCode ? extractionErrorMessage(receipt.errorCode) : null))
      : null;

  const actionButton = { fontSize: 16, lineHeight: 24, fontWeight: "600" as const };

  return (
    <Screen gap={0} onRefresh={() => detail.refetch()}>
      <BackLink />
      <View style={{ gap: 36, paddingBottom: 16 }}>
        <View style={{ gap: 14 }}>
          <SectionTitle>File originale</SectionTitle>
          <Viewer receipt={receipt} fileUrl={fileUrl} />
        </View>

        <View>
          <Txt size="xl" weight="semibold" accessibilityRole="header" style={{ lineHeight: 26, marginTop: 12 }}>
            {merchantLabel(e?.merchantName)}
          </Txt>
          <Txt tone="muted" style={{ fontSize: 15, marginTop: 4 }}>{formatDateTime(e?.purchasedAt ?? receipt.createdAt)}</Txt>
          <Txt
            weight="bold"
            style={[{ fontSize: 44, lineHeight: 52, letterSpacing: em(-0.05, 44), marginTop: 12 }, tabular]}
          >
            {e?.total != null ? formatCurrency(e.total, e.currency) : "—"}
          </Txt>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 12 }}>
            <SourceBadge source={receipt.source} />
            <ReceiptStatusBadge status={receipt.status} review={e?.review} />
            {!isManual && !canReextract ? (
              <Txt size="xs" tone="muted">Si può rilanciare a elaborazione finita.</Txt>
            ) : null}
          </View>
          <View
            accessibilityRole="toolbar" accessibilityLabel="Azioni sullo scontrino"
            style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 20 }}
          >
            {!isManual ? (
              <Button
                variant="ghost" icon="refresh-cw" colors={{ bg: t.card, fg: t.foreground }} radius={14} textStyle={actionButton}
                style={{ height: 48, flexGrow: 1, flexBasis: 180 }} disabled={!canReextract || actionBusy} onPress={openReextract}
              >
                Rilancia estrazione
              </Button>
            ) : null}
            <Button
              variant="ghost" icon="trash" colors={{ bg: t.card, fg: t.destructive }} radius={14} textStyle={actionButton}
              style={{ height: 48, flexGrow: 1, flexBasis: 110 }} onPress={openDelete}
            >
              Elimina
            </Button>
          </View>
          {e && e.items.length > 0 ? (
            <View style={{ marginTop: 36 }}><CategorySummary e={e} /></View>
          ) : null}
        </View>

        <View style={{ gap: 36 }}>
          <StatusNotice status={receipt.status} errorCode={receipt.errorCode ?? null} />
          {failure ? (
            <Notice error icon="circle-alert" title="Rilancio non riuscito">
              <Txt size="sm">{failure}</Txt>
              <Txt size="sm" tone="muted">Le tue correzioni sono salvate e lo scontrino resta da controllare.</Txt>
              <Button variant="outline" style={{ height: 44, alignSelf: "flex-start" }} onPress={retry}>Riprova</Button>
            </Notice>
          ) : null}
          {showForm ? (
            <ExtractionForm
              key={e.id}
              autoFocus={edit === "1"}
              initial={editValues(e)}
              phase={phase}
              onSave={async (form, input) => {
                if (busy.current) return;
                busy.current = true;
                setRelaunchError(null);
                setPhase("saving");
                let updated: Schemas["ExtractionDetail"];
                try {
                  updated = await unwrap(
                    api.PATCH("/v1/extractions/{id}", { params: { path: { id: e.id } }, body: toPatch(form, input, e) }),
                  );
                } catch (err) {
                  setPhase("idle");
                  busy.current = false;
                  throw err;
                }
                // Giallo: rilancia con le correzioni come dati confermati. Verde: salva e basta.
                if (e.review === "attention" && !isManual) await relaunch();
                else {
                  void client.invalidateQueries();
                  toast.success("Modifiche salvate.");
                  setPhase("idle");
                  busy.current = false;
                }
                return editValues(updated);
              }}
            />
          ) : null}
          {e && !pending ? <Meta e={e} usage={usage} /> : null}
          <History id={id} />
          {!e && !pending && receipt.status !== "failed" ? (
            <Txt size="sm" tone="muted">Non ci sono ancora dati estratti per questo scontrino.</Txt>
          ) : null}
        </View>
      </View>

      <Dialog
        variant="dialog" open={showReextract && canReextract} onClose={() => setShowReextract(false)}
        title="Rilancia estrazione"
        description="Lo scontrino viene letto di nuovo. L'estrazione attuale resta nello storico."
      >
        <Field label="Provider">
          {(c) => (
            <Select
              {...c} value={provider}
              options={[{ value: "", label: "Come nelle impostazioni" }, ...Object.entries(PROVIDER_LABEL).map(([value, label]) => ({ value, label }))]}
              onChange={(v) => setProvider(v as Schemas["Provider"] | "")}
            />
          )}
        </Field>
        <Field
          label="Modello" labelSuffix="facoltativo" value={model} error={modelError} autoComplete="off"
          autoCapitalize="none" autoCorrect={false} onChangeText={setModel}
          hint="Facoltativo, vale solo con la tua chiave API: ad esempio gpt-5-mini. Con Pitock AI si usa il modello predefinito."
        />
        <ErrorText error={reextract.error} />
        <DialogFooter>
          <Button variant="outline" style={{ height: 44 }} onPress={() => setShowReextract(false)}>Annulla</Button>
          <Button brand style={{ height: 44 }} disabled={reextract.isPending} onPress={() => !modelError && reextract.mutate()}>
            {reextract.isPending ? "Invio…" : "Rilancia"}
          </Button>
        </DialogFooter>
      </Dialog>
      <Dialog
        open={showDelete} onClose={() => setShowDelete(false)} title="Eliminare lo scontrino?"
        description="Il file, le estrazioni e le righe vengono cancellati. L'operazione non si può annullare."
      >
        <ErrorText error={remove.error} />
        <DialogActions
          kind="danger" confirm={remove.isPending ? "Eliminazione…" : "Elimina"} disabled={remove.isPending}
          onCancel={() => setShowDelete(false)} onConfirm={() => remove.mutate()}
        />
      </Dialog>
    </Screen>
  );
}
