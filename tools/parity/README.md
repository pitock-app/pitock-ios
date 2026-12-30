# tools/parity

Confronto visivo tra l'app iOS e la web app, solo con dati finti.

- `ios/`: server di prova, cattura dell'app sul simulatore, cattura della web e confronto. Il simulatore serve macOS con Xcode; l'elenco delle schermate è in `ios/screens.json`.
- `pixelmatch.mjs a.png b.png diff.png [--threshold 0.1]`: percentuale di pixel diversi; `--selftest` lo prova.
- `gen-icons.mjs`: rigenera `src/ui/lucide.ts` dalle icone importate da `../pitock-web`.
- `gen-tokens.mjs`: rigenera `src/ui/tokens.ts`. Legge anche `docs/parity/styles/`, che non è versionata: contiene stili catturati da un account reale.

Installazione: `pnpm install --ignore-workspace` in questa cartella, poi `pnpm install` in `ios/`.
