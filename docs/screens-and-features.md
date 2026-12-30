# Screens and features

All screens live in `src/app/`. Labels below are the Italian strings shown in the UI.

| Route                   | File                              | Access     |
| ----------------------- | --------------------------------- | ---------- |
| `/login`                | `login.tsx`                       | signed out |
| `/register`             | `register.tsx`                    | signed out |
| `/auth/callback`        | `auth/callback.tsx`               | always     |
| `/` (Dashboard)         | `(tabs)/index.tsx`                | signed in  |
| `/add`                  | `(tabs)/add.tsx`                  | signed in  |
| `/receipts`             | `(tabs)/receipts.tsx`             | signed in  |
| `/accounts`             | `(tabs)/accounts.tsx`             | signed in  |
| `/receipt/[id]`         | `(tabs)/receipt/[id].tsx`         | signed in  |
| `/receipt/edit?id=`     | `(tabs)/receipt/edit.tsx`         | signed in (redirects to the detail) |
| `/receipt/manual`       | `(tabs)/receipt/manual.tsx`       | signed in (redirects to Add, Manuale tab) |
| `/settings`             | `(tabs)/settings.tsx`             | signed in (redirects to Provider AI) |
| `/settings-ai`          | `(tabs)/settings-ai.tsx`          | signed in  |
| `/settings-usage`       | `(tabs)/settings-usage.tsx`       | signed in  |
| `/settings-account`     | `(tabs)/settings-account.tsx`     | signed in  |

Signed-in screens share a header (account menu with the three settings pages, "Esci", theme toggle) and a bottom
bar: Dashboard, Chiedi (chat dialog), Aggiungi, Scontrini, Riconciliazione. Most screens support pull to refresh.

---

## Authentication screens

### Login (`login.tsx`)

Email and password form with field checks, then `supabase.auth.signInWithPassword`. Errors are
translated by `authErrorMessage` (invalid credentials, unconfirmed email, rate limit, network). Links open
Register and the privacy notice.

### Register (`register.tsx`)

Client-side checks: email shape, password of at least 8 characters, repeated password must match, two required
consent checkboxes. Calls
`supabase.auth.signUp` with `emailRedirectTo: pitock://auth/callback`. If no session is returned, it shows a
screen that asks the user to check the email.

### Auth callback (`auth/callback.tsx`)

Opened by `pitock://auth/callback?code=…`. Exchanges the code once with `exchangeCodeForSession` and goes to
`/`, or to `/login` if the exchange fails. See [architecture.md](./architecture.md#authentication).

---

## Dashboard (`(tabs)/index.tsx`)

Client-side analytics over the user's data for a period.

**Data loading.** `loadDataset(from, to)` (`src/lib/dataset.ts`) fetches every page of
`GET /v1/stats/dataset` (pages of 1000, newest first, up to 50,000 receipts; beyond that a warning says only the
most recent 50,000 are shown). In parallel it fetches `GET /v1/reconciliation` for the same period and adds bank
transactions classified as `expense` (spending without a receipt) as receipts with source `bank` and no line
items. If the reconciliation call fails or there are no accounts, the dashboard shows only receipts.

**Lines.** `buildLines` turns receipts and items into spending lines whose sum always equals the receipt total:
each item with an amount is a line, and any difference from the total becomes a "rest" line (discounts and
rounding, or other receipt entries). A receipt without items becomes one line.

**Controls.** The period bar has arrows to move by period, and a "Filtri" panel with quick ranges, custom dates,
store (top 30 by spend) and category. If nothing matches, an empty state explains why (`GET /v1/stats` is used to
tell "no receipts at all" from "none in this period").

Cards can be collapsed and reordered by dragging; the layout is saved in SecureStore (`pitock.dashboard`) and
"Ripristina layout" resets it.

**Sections:**

| Section              | Cards                                                                                                                                  |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| In sintesi           | Period total with trend and averages, highlights of the period, forecast, potential saving, saving tips.                                |
| Andamento generale   | Spend per month or year, per category, main stores, store-to-category flow, calendar, spend by source.                                  |
| Spesa evitabile      | Avoidability index and avoidability per month or year.                                                                                   |
| Prodotto per prodotto | Personal inflation, biggest products, biggest potential savings, same product in different stores, price rises and drops, price history, price per kg or litre, frequent purchases. |

A product is identified by normalised name, brand and size (falling back to the description).

**Forecast** (`analytics.forecast`). It loads the last 6 months plus the current one (independently of the
selected period, but with the same store/category filters). The daily pace for the remaining days blends the
current month's pace with the past months' pace, weighting the current month more as the month progresses.
Recurring expenses (a store with exactly one receipt in each of the last 3 months, amounts within 10% of their
mean) are excluded from the pace and added once if they have not appeared yet this month.

**Editing from the dashboard.** The category and store drill-downs list the single lines, each with the controls of
`src/ui/entry-editor.tsx`:

| Action          | Endpoint                                                   |
| --------------- | ---------------------------------------------------------- |
| Change category | `PATCH /v1/entries/{target}/{id}` with `category`          |
| Rename merchant | `PATCH /v1/entries/{target}/{id}` with `merchantName` (applied to the receipt or bank transaction) |
| Avoidability    | `PUT /v1/avoidability`                                     |
| Delete          | `DELETE /v1/entries/{target}/{id}`                         |

`target` is `item`, `receipt` or `bank`. Deleting an item removes the line and lowers the receipt total;
deleting a receipt-level line deletes the receipt and its file; deleting a bank line removes the transaction
(it comes back if a statement containing it is imported again).

---

## Receipts (`(tabs)/receipts.tsx`)

- `GET /v1/receipts` with `useInfiniteQuery`, 20 per page, cursor-based; "Carica altri" loads the next page.
- Search by store (debounced 300 ms, max 100 chars) mapped to `q`.
- Filters: period (with custom dates), category, status and source, plus a reset button.
- Each row: thumbnail (cached in memory by receipt id because signed URLs change), merchant, total, date,
  category, source and status.
- Auto-refresh every 3 s while any listed receipt is `uploaded` or `processing`.

## Receipt detail (`receipt/[id].tsx`)

- `GET /v1/receipts/{id}`: original file (image with zoom, or a button that opens it through the signed URL),
  merchant, date, total, badges, status notices.
- The edit form is inline (see below); "Dettagli dell'estrazione" shows provider, model and usage.
- "Rilancia estrazione" (only for non-manual receipts in `extracted` or `failed`):
  `POST /v1/receipts/{id}/reextract`, optionally with a different provider and model.
- "Storico estrazioni": `GET /v1/receipts/{id}/extractions`.
- "Elimina" with confirmation: `DELETE /v1/receipts/{id}`.

## Edit receipt and manual entry

Both use `ReceiptFormView` (`src/ui/receipt-form.tsx`) and the conversions in `src/lib/receipt-form.ts`.

- Editing happens on the detail screen; `/receipt/edit?id=` only redirects there with the focus on the store.
  Manual entry is the "Manuale" tab of Add.
- Numbers are typed in Italian notation and parsed by `parseNumber`; ambiguous values such as `1.234` are
  rejected with a message naming the field.
- Manual entry sends `POST /v1/receipts/manual`. It does not use the LLM.
- Edit sends `PATCH /v1/extractions/{id}`. If the day is unchanged, the original timestamp (with time) is kept.
  For a receipt still marked for review, saving also re-runs the extraction with the corrections as confirmed data.

## Add (`(tabs)/add.tsx`)

| Tab       | Behaviour                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------------ |
| Foto      | Requests camera permission and takes one photo at a time, which can be rotated or retaken; several parts are uploaded as one receipt (merged into a PDF). A single photo can also come from the library. If permission is denied, a button opens the system settings. |
| File      | Document picker (images and PDF, up to 20 files; images up to 25 MB, PDF up to 10 MB). Each file is one receipt.    |
| Manuale   | The manual entry form.                                                                                              |

Uploads go through the in-memory queue (`src/lib/upload-queue.ts`), up to 3 in parallel, then each receipt is
polled every 3 s for up to 2 minutes. Each item shows its step, with retry and removal when it fails. A finished
item with doubtful data is marked "Da controllare".

Receiving files from other apps (a share extension) is not available on iOS yet. The code that handles shared
files (`src/lib/share-intent.ts`) is inactive because the extension is not built.

**Upload pipeline** (`src/lib/upload.ts`):

1. Several photos: each is re-encoded to JPEG (max width 1600 px) and merged with `jpegsToPdf`.
2. Single file: the real type is sniffed from the first bytes. Unknown formats (for example HEIC) and images over
   the size limit are re-encoded to JPEG (max width 3000 px); PDFs are never re-encoded.
3. Files over 10,485,760 bytes are rejected client-side (`FILE_TOO_LARGE`); the server remains the authority.
4. SHA-256 of the bytes, then `POST /v1/receipts/upload-url` with source, hash, MIME type, size, optional
   `capturedAt` (camera) and original filename.
5. Upload to Supabase Storage bucket `receipts` with `uploadToSignedUrl`.
6. `POST /v1/receipts/{id}/complete` starts extraction on the backend.

A `DUPLICATE` error marks the item as duplicate and links to the existing receipt (`duplicateOf`).

## Accounts (`(tabs)/accounts.tsx`)

- List of accounts (`GET /v1/bank-accounts`).
- New account: name (max 60) and kind (`bank`, `credit_card`, `wallet`). The kind is guessed from the name until
  the user picks one (`guessKind`).
- Statement import: picks one or more files up to 3 MB each, sends each as base64 to
  `POST /v1/bank-accounts/{id}/import`, and reports imported transactions and duplicates already present. PDFs are
  read by the LLM on the backend.
- Delete account with confirmation: `DELETE /v1/bank-accounts/{id}`.

**Riconciliazione** (shown when at least one account exists), from `GET /v1/reconciliation` (empty dates =
backend default period):

- Totals: overall spending, receipts, expenses without receipt, excluded amounts (transfers, card settlements,
  duplicates).
- "Come si spostano i soldi": net flows income → accounts → other accounts → spending (`accountFlows`); between
  two accounts only the net balance is shown.
- Expenses without a receipt, and a button to categorise uncategorised ones with the LLM
  (`POST /v1/bank-accounts/categorize`).
- Optional list of all transactions with their outcome (`Senza scontrino`, `Scontrino`, `Giroconto`, `Doppione`,
  `Saldo carta`, `Entrata`); covered ones link to their receipt.

## Chat (`src/ui/chat-dialog.tsx`, `chat-panel.tsx`)

- Opened by "Chiedi" in the bottom bar. Example questions when empty; free text up to 2000 characters.
- `POST /v1/chat` with the last 20 messages. The answer may include charts rendered with the app's chart
  components, and a `grounded: false` flag that shows a warning.
- Retry on error; the trash button clears the conversation. It is kept in memory only and cleared on sign-out.

## Settings

`/settings` redirects to Provider AI. The three pages share a tab bar (`src/ui/settings-shell.tsx`).

### Provider AI (`settings-ai.tsx`)

- `GET /v1/settings/ai`. Mode: `platform` ("Pitock AI", included quota) or `byok` (own key).
- In `byok` mode: provider (`anthropic`, `openai`, `openrouter`), save, replace or delete the key
  (`PUT`/`DELETE /v1/settings/ai/keys/{provider}`), model from `GET /v1/settings/ai/models` or typed by hand,
  optional fallback to Pitock AI.
- "Prova configurazione": `POST /v1/settings/ai/test`.
- "Salva impostazioni": `PUT /v1/settings/ai`.

### Consumo token (`settings-usage.tsx`)

- Period selector and `GET /v1/usage` grouped by day: totals, chart and per-model breakdown.
- "Ultime chiamate": `GET /v1/usage/calls`, 20 per page; items linked to a receipt open it.

### Account (`settings-account.tsx`)

- Email, "Scarica i miei dati (JSON)" (`GET /v1/stats/dataset`, shared through the iOS share sheet), link to
  terms and privacy, "Esci" (this device only).
- Permanent deletion of account, receipts, files, statistics and saved keys. The user must type `ELIMINA`; the app
  sends `DELETE /v1/account` with `{ confirm: "ELIMINA" }` and then signs out locally.
