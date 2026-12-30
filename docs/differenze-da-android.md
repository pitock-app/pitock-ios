# Differenze da pitock-android

Solo le differenze nella logica dati (`src/lib/`, `openapi/`, tipi generati), per riportare facilmente le modifiche future.

| File | Differenza | Motivo |
|---|---|---|
| `src/lib/shared/dashboard-period.ts` | Rigenerato con `scripts/sync-web-lib.sh` da pitock-web 59283c9: funzioni per intervalli e frecce al posto di quelle dello slider | La web ha cambiato la barra del periodo (072f16f) dopo l'ultima copia |

## Correzioni da riportare su Android

| File | Correzione | Motivo |
|---|---|---|
| `src/app/(tabs)/index.tsx`, `src/ui/dash-data.ts`, `src/ui/entry-editor.tsx` | Le voci della dashboard vengono da `src/lib/shared/view.ts` e non da `buildLines` di `src/lib/analytics.ts` | Con righe che hanno prezzo e quantità ma non importo, i totali differivano dalla web e il cestino eliminava l'intero scontrino |
