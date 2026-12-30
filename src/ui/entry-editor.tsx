import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Keyboard, View } from "react-native";
import { Button, Input, Select } from "./components";
import { Dialog, DialogActions } from "./dialog";
import { AVOIDABILITY_LABEL, CATEGORY_LABEL } from "./labels";
import { toast } from "./toast";
import { useTheme } from "./theme";
import { tokens } from "./tokens";
import { api } from "@/lib/api";
import { unwrap } from "@/lib/client";
import { AVOIDABILITIES, CATEGORIES } from "@/lib/format";
import { avoidabilityTarget, deleteTarget, receiptTarget } from "@/lib/shared/avoidability";
import { BANK_PREFIX } from "@/lib/shared/bank-facts";
import type { CategoryLine, Dataset } from "@/lib/shared/dataset";

/** Cosa mostra il grafico da cui si arriva: la voce lo può cambiare. */
export type EntryEdit = "category" | "avoidability" | "merchant";

const CHANGE_ERROR = "Non sono riuscito a salvare la modifica. Riprova.";

/** Cestino con conferma (DeleteEntryButton): niente per sconti e resto, che non sono spese a sé. */
function DeleteButton({ line, label }: { line: CategoryLine; label: string }) {
  const target = deleteTarget(line);
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/v1/entries/{target}/{id}", { params: { path: target! } })),
    onSuccess: () => {
      setOpen(false);
      toast.success("Voce eliminata");
      void client.invalidateQueries();
    },
    onError: () => toast.error("Non sono riuscito a eliminare la voce. Riprova."),
  });
  if (!target) return null;
  return (
    <>
      <Button
        variant="ghost" size="icon" icon="trash" accessibilityLabel={`Elimina ${label}`}
        style={{ width: 44, height: 44 }}
        // Prima si chiude la tastiera: il nome scritto a metà si salva, come il blur della web.
        onPress={() => { Keyboard.dismiss(); setOpen(true); }}
      />
      <Dialog open={open} onClose={() => setOpen(false)} title="Eliminare questa voce?"
        description={
          target.target === "item"
            ? "La riga sparisce dallo scontrino e il totale scende del suo importo. Non si può annullare."
            : target.target === "bank"
              ? "Il movimento viene eliminato dal conto. Se ricarichi un estratto che lo contiene, torna."
              : "Lo scontrino viene eliminato con il suo file. Non si può annullare."
        }
      >
        <DialogActions
          kind="danger" cancel="Annulla" confirm={remove.isPending ? "Elimino…" : "Elimina"}
          busy={remove.isPending} onCancel={() => setOpen(false)} onConfirm={() => remove.mutate()}
        />
      </Dialog>
    </>
  );
}

/**
 * Azioni di una voce dalla dashboard (EntryActions): tendina categoria o evitabilità (w-32, h-11),
 * oppure campo dell'esercente (si salva uscendo dal campo o con Invio), e cestino con conferma.
 */
export function LineActions({ line, label, edit }: { line: CategoryLine; label: string; edit: EntryEdit }) {
  const th = useTheme();
  const client = useQueryClient();
  const [name, setName] = useState(line.merchant ?? "");
  // Testo digitato e non ancora salvato.
  const typed = useRef<string | null>(null);
  const done = () => client.invalidateQueries();
  const patch = useMutation({
    mutationFn: (body: { category?: CategoryLine["category"]; merchantName?: string }) => {
      const path = body.merchantName ? receiptTarget(line) : avoidabilityTarget(line);
      return unwrap(api.PATCH("/v1/entries/{target}/{id}", { params: { path }, body }));
    },
    onSuccess: done,
  });
  const level = useMutation({
    mutationFn: (avoidability: CategoryLine["avoidability"]) =>
      unwrap(api.PUT("/v1/avoidability", { body: { ...avoidabilityTarget(line), avoidability } })),
    // Come useSetAvoidability della web: la dashboard si aggiorna subito e torna com'era se fallisce.
    onMutate: async (avoidability) => {
      await client.cancelQueries({ queryKey: ["dataset"] });
      const previous = client.getQueriesData<Dataset>({ queryKey: ["dataset"] });
      const { target, id } = avoidabilityTarget(line);
      const receiptId = target === "bank" ? BANK_PREFIX + id : id;
      client.setQueriesData<Dataset>({ queryKey: ["dataset"] }, (data) => data && (target === "item"
        ? { ...data, items: data.items.map((i) => (i.id === id ? { ...i, avoidability } : i)) }
        : { ...data, receipts: data.receipts.map((r) => (r.id === receiptId ? { ...r, avoidability } : r)) }));
      return { previous };
    },
    onError: (_error, _value, context) => {
      for (const [key, data] of context?.previous ?? []) client.setQueryData(key, data);
    },
    onSettled: done,
  });
  const saveName = () => {
    if (typed.current === null) return;
    const merchantName = typed.current.trim();
    typed.current = null;
    if (!merchantName || merchantName === line.merchant) return setName(line.merchant ?? "");
    // mutateAsync: l'esito arriva anche se nel frattempo la voce è sparita.
    patch.mutateAsync({ merchantName }).then(
      () => toast.success(`Esercente rinominato in «${merchantName}»`),
      () => { setName(line.merchant ?? ""); toast.error(CHANGE_ERROR); },
    );
  };
  // Il blur non arriva se il campo viene smontato (indietro, card chiusa, filtri, nuovi dati).
  const flush = useRef(saveName);
  flush.current = saveName;
  useEffect(() => () => flush.current(), []);
  const setLevel = (value: CategoryLine["avoidability"], previous: CategoryLine["avoidability"]) =>
    level.mutate(value, {
      onSuccess: () =>
        toast.success(`«${label}» spostato in ${value ? AVOIDABILITY_LABEL[value] : "Non classificato"}`, {
          action: { label: "Annulla", onClick: () => level.mutate(previous) },
        }),
      onError: () => toast.error("Non sono riuscito a cambiare l'evitabilità. Riprova."),
    });
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      {edit === "category" ? (
        <Select
          look="compact" accessibilityLabel={`Categoria di ${label}`} value={line.category} disabled={patch.isPending}
          options={CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
          onChange={(category) =>
            patch.mutate({ category }, {
              onSuccess: () => toast.success(`«${label}» spostato in ${CATEGORY_LABEL[category]}`),
              onError: () => toast.error(CHANGE_ERROR),
            })
          }
        />
      ) : edit === "avoidability" ? (
        <Select
          look="compact" accessibilityLabel={`Evitabilità di ${label}`} value={line.avoidability ?? ""}
          disabled={level.isPending}
          options={[
            ...(line.avoidability === null ? [{ value: "", label: "Scegli…" }] : []),
            ...AVOIDABILITIES.map((l) => ({ value: l as string, label: AVOIDABILITY_LABEL[l] })),
          ]}
          onChange={(v) => v && setLevel(v as CategoryLine["avoidability"], line.avoidability)}
        />
      ) : (
        <Input
          accessibilityLabel={`Esercente di ${label}`} value={name} maxLength={200}
          onChangeText={(v) => { typed.current = v; setName(v); }}
          autoCorrect={false} editable={!patch.isPending} onBlur={saveName}
          height={44} style={{ width: 128, borderRadius: tokens.radius.xl, backgroundColor: th.card }}
          inputStyle={{ ...tokens.text.sm, paddingHorizontal: 8 }}
        />
      )}
      <DeleteButton line={line} label={label} />
    </View>
  );
}
