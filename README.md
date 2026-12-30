<div align="center">

# 🧾 pitock-ios

**The iPhone app of Pitock: photograph a receipt, let the LLM read it, see where your money goes.**

_Pitock_ (from Piedmontese _pitòch_, "stingy") is a personal finance tool for people who want to know exactly where their grocery money goes.

![Expo](https://img.shields.io/badge/Expo-SDK_58-000020?logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React_Native-0.88-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![TanStack Query](https://img.shields.io/badge/TanStack_Query-5-FF4154?logo=reactquery&logoColor=white)
![Supabase](https://img.shields.io/badge/Auth-Supabase-3FCF8E?logo=supabase&logoColor=white)
![Vitest](https://img.shields.io/badge/tests-Vitest-6E9F18?logo=vitest&logoColor=white)

[Backend → `pitock-api`](https://github.com/pitock-app/pitock-api) · [Web app → `pitock-web`](https://github.com/pitock-app/pitock-web) · [Developer docs → `docs/`](./docs/README.md)

</div>

---

## 📱 What it does

A native React Native + Expo app (iPhone only) that mirrors the web app. It talks to the
`pitock-api` backend over HTTPS and uses Supabase for authentication and for uploading receipt files. The UI is in Italian.

| Tab / screen        | What it offers                                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dashboard**       | Period bar with store and category filters, totals, forecast, savings tips, charts by period, category, store and product, avoidable spending. Cards can be collapsed and reordered. |
| **Chiedi**          | Questions about your own spending, answered by the backend with optional charts.                                                                   |
| **Aggiungi**        | Camera (a long receipt can be shot in several parts and is merged into one PDF), photo library, images/PDF from Files, manual entry. In-memory upload queue with retry. |
| **Scontrini**       | Receipt list with search and filters (period, category, status, source), 20 per page, auto-refresh while a receipt is still being read.            |
| **Riconciliazione** | Bank accounts, credit cards and wallets; statement import (CSV, Excel, PDF); every expense counted once; LLM categorisation of uncovered expenses. |
| **Account menu**    | Included AI quota or your own key (Anthropic, OpenAI, OpenRouter), model choice and test, AI usage and cost, data export, sign-out, account deletion. A theme toggle is in the header. |

Full description: [docs/screens-and-features.md](./docs/screens-and-features.md).

---

## 🚀 Quick start

**Requirements:** Node.js 24 and pnpm (version pinned in `packageManager`). To try the app on an iPhone from
Linux see [docs/ios-test.md](./docs/ios-test.md) (Italian). Building the native project needs macOS with Xcode.

```bash
pnpm install
cp .env.example .env.local   # fill in API URL, Supabase URL and anon key (HTTPS only)
pnpm start                   # Expo dev server
```

To generate the native iOS project (the `ios/` folder, ignored by git):

```bash
npx expo prebuild --platform ios --no-install
```

The three `EXPO_PUBLIC_*` values are inlined into the JavaScript bundle at build time. If any is missing or
not HTTPS, the app shows an "App non configurata" screen and makes no requests. See
[docs/configuration.md](./docs/configuration.md).

---

## 📜 Scripts

| Script           | What it does                                                                         |
| ---------------- | ------------------------------------------------------------------------------------ |
| `pnpm start`     | `expo start`, the Metro/Expo development server.                                     |
| `pnpm api:types` | Regenerates `src/lib/schema.d.ts` from `openapi/openapi.json` with `openapi-typescript`. |
| `pnpm typecheck` | `tsc --noEmit`.                                                                      |
| `pnpm test`      | `vitest run --dir tests`.                                                            |

---

## 🏗️ At a glance

```
src/
├─ app/    expo-router screens (file-based routing): (tabs)/, auth/callback, login, register
├─ lib/    API client, Supabase, session, upload pipeline, analytics, preferences
└─ ui/     shared components, charts (react-native-svg), receipt form, theme
openapi/   copy of the pitock-api OpenAPI contract
tests/     Vitest unit tests
tools/     visual comparison with the web app
```

The app is not published yet. See [docs/release.md](./docs/release.md) for what exists and what is missing.

## 📚 Documentation

| Document                                                     | Contents                                                        |
| ------------------------------------------------------------ | --------------------------------------------------------------- |
| [docs/architecture.md](./docs/architecture.md)               | Folders, routing, state, TanStack Query, auth flow, theme       |
| [docs/screens-and-features.md](./docs/screens-and-features.md) | Every screen and what it does                                 |
| [docs/api-client.md](./docs/api-client.md)                   | Typed client, tokens, 401 handling, errors, endpoints used      |
| [docs/configuration.md](./docs/configuration.md)             | Environment variables, `app.json`, permissions                  |
| [docs/development.md](./docs/development.md)                 | Setup, running on a device or simulator, tests                  |
| [docs/release.md](./docs/release.md)                         | Release status: what exists, what is missing, CI                |
| [docs/ios-test.md](./docs/ios-test.md)                       | Testing on an iPhone from Linux (Italian)                       |
