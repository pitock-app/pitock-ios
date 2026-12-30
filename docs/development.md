# Development

## Requirements

| Tool         | Version                                                                 |
| ------------ | ----------------------------------------------------------------------- |
| Node.js      | 24                                                                      |
| pnpm         | pinned in `package.json` → `packageManager`                             |
| macOS, Xcode | only to build the native app or to run the iOS Simulator                |

A running `pitock-api` and a Supabase project are needed to use the app; there is no offline or mock mode.

## Setup

```bash
pnpm install
cp .env.example .env.local     # EXPO_PUBLIC_API_URL, EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY
```

All URLs must be HTTPS (see [configuration.md](./configuration.md)). For a backend running on your machine, expose
it through an HTTPS URL reachable from the phone or simulator; `http://` values make the app show the
"App non configurata" screen.

## Running the app

```bash
pnpm start          # expo start: Metro bundler and Expo dev server
```

On an iPhone you can use Expo Go from Linux: see [ios-test.md](./ios-test.md) for steps and limits. On macOS you
can build and run a native app:

```bash
npx expo prebuild --platform ios --no-install   # generate ios/ from app.json
npx expo run:ios
```

After changing `app.json`, config plugins or native dependencies, run the prebuild again. The `ios/` folder is
generated and ignored by git.

Environment variables are inlined when the bundle is built: after editing `.env.local`, restart Metro (and rebuild
the app for release builds).

### Testing the email-confirmation deep link

This needs an installed build: Expo Go uses its own `exp://` scheme. The callback is
`pitock://auth/callback?code=…`. With a real sign-up, open the confirmation email on the same
device: the link opens the app and the code is exchanged with the PKCE verifier stored on that device. Opening it
on another device fails by design.

## Scripts

| Script           | Command                                                    |
| ---------------- | ---------------------------------------------------------- |
| `pnpm start`     | `expo start`                                               |
| `pnpm api:types` | `openapi-typescript openapi/openapi.json -o src/lib/schema.d.ts` |
| `pnpm typecheck` | `tsc --noEmit`                                             |
| `pnpm test`      | `vitest run --dir tests`                                   |

## Tests

Unit tests use Vitest and run in Node; they cover pure logic (mostly `src/lib/`), not the screens.

| File                           | What it covers                                                          |
| ------------------------------ | ----------------------------------------------------------------------- |
| `tests/core.test.ts`           | API client (401 refresh and retry, network errors), MIME sniffing, Italian number parsing. |
| `tests/analytics.test.ts`      | Dashboard calculations: lines, filters, products, avoidability, forecast. |
| `tests/bank.test.ts`           | Bank expenses in the dataset, flows between accounts, account kind.      |
| `tests/forms.test.ts`          | `jpegsToPdf` and receipt form conversion.                                |
| `tests/manual-form.test.ts`    | Manual entry form.                                                       |
| `tests/errors.test.ts`         | Error messages.                                                          |
| `tests/legal.test.ts`          | Legal links and consent metadata.                                        |
| `tests/upload-queue.test.ts`   | Upload queue states, retry, parallelism.                                 |
| `tests/share-intent.test.ts`   | Shared-file parsing and target guess.                                    |
| `tests/ui-ticks.test.ts`       | Chart axis ticks.                                                        |

```bash
pnpm test
pnpm typecheck
```

## Working on the code

- Add a screen by creating a file under `src/app/`; signed-in screens go under `src/app/(tabs)/` and are listed in
  `(tabs)/_layout.tsx`.
- Call the backend only through `api` + `unwrap`, inside TanStack Query hooks. After a mutation that changes data
  shown elsewhere, invalidate queries (most screens call `invalidateQueries()` with no key).
- Show errors with `ErrorText` / `ErrorCard` / `ErrorState`; add new error codes to `API_MESSAGES` in `src/lib/errors.ts`.
- Keep calculation logic in `src/lib/` as pure functions and test it in `tests/`. `src/lib/shared/` is copied from the
  web app: change it there, then run `scripts/sync-web-lib.sh`.
- Use `useTheme()` colours instead of hard-coded ones so light and dark themes keep working.
- When the backend contract changes, update `openapi/openapi.json`, run `pnpm api:types` and `pnpm typecheck`.
