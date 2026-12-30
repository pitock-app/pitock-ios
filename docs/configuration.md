# Configuration

## Environment variables

`src/lib/config.ts` reads three public variables. Expo replaces `process.env.EXPO_PUBLIC_*` at build time, so the
names must be written out in full in the code (no dynamic access).

| Variable                         | Meaning                                                        | Rule                                  |
| -------------------------------- | -------------------------------------------------------------- | ------------------------------------- |
| `EXPO_PUBLIC_API_URL`            | Base URL of `pitock-api`. Trailing slashes are stripped.        | Must start with `https://`            |
| `EXPO_PUBLIC_SUPABASE_URL`       | URL of the Supabase project used for auth and Storage.          | Must start with `https://`            |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY`  | Supabase anon (public) key.                                     | Must not be empty                     |

`isConfigured` is true only when all three rules hold. If it is false, the root layout shows "App non
configurata" and the Supabase client is created with a placeholder `.invalid` URL, so no request is made.
HTTPS is required so that the access token never travels in clear text.

Local setup:

```bash
cp .env.example .env.local
# then fill in the three values
```

`.env`, `.env.*` (except `.env.example`) are ignored by git.

> [!WARNING]
> These values are compiled into the app and can be read by anyone who has the `.ipa`. Never put the Supabase
> `service_role` key, a database URL or LLM provider keys here. Those belong to the backend only.

## Supabase project settings

- Add `pitock://auth/callback` to the project's **Redirect URLs**, otherwise the email-confirmation link cannot
  return to the app.
- The app uploads receipt files to the Storage bucket `receipts` using signed upload URLs issued by the backend.

## `app.json`

| Key                                   | Value / effect                                                            |
| ------------------------------------- | ------------------------------------------------------------------------- |
| `name`, `slug`                        | `Pitock`, `pitock-ios`                                                    |
| `version`                             | User-visible version.                                                     |
| `scheme`                              | `pitock`: deep links such as `pitock://auth/callback`.                     |
| `platforms`                           | `["ios"]` only.                                                           |
| `orientation`                         | `default` (portrait and landscape, like the web app).                      |
| `userInterfaceStyle`                  | `automatic` (follows the system; can be overridden in the app).            |
| `backgroundColor`                     | `#f8fafc`                                                                 |
| `ios.bundleIdentifier`                | `app.pitock`                                                              |
| `ios.buildNumber`                     | `1`                                                                       |
| `ios.supportsTablet`                  | `false`: iPhone only.                                                      |
| `ios.config.usesNonExemptEncryption`  | `false`                                                                   |
| `ios.infoPlist`                       | Development region and localization `it`, so system pickers and dialogs are in Italian. |
| `ios.privacyManifests`                | Required-reason APIs used by React Native and Expo modules (UserDefaults, file timestamp, disk space, boot time). |
| `icon`                                | `assets/icon.png`, 1024×1024 without alpha channel.                        |

### Config plugins

| Plugin                                   | Options                                                                  |
| ---------------------------------------- | ------------------------------------------------------------------------ |
| `expo-router`                            | defaults                                                                 |
| `expo-secure-store`                      | `faceIDPermission: false`                                                 |
| `expo-image-picker`                      | Camera and photo library permission texts (Italian), `microphonePermission: false` |
| `@react-native-community/datetimepicker` | defaults                                                                 |
| `expo-share-intent`                      | `disableIOS: true`, `disableAndroid: true` (no share extension yet)       |
| `expo-sharing`                           | defaults                                                                 |
| `expo-splash-screen`                     | Background `#f8fafc` (dark `#0f172a`). The image `assets/splash-empty.png` is transparent: without an image the plugin does not apply the colour on iOS. |

After changing `app.json` or plugins, regenerate the native project with
`npx expo prebuild --platform ios --no-install`.

## Permissions

The app asks for the camera permission when the user taps "Scatta foto". If it is denied, the Add screen offers a
button that opens the system settings. Microphone access is not requested.

## Values stored on the device

All in `expo-secure-store`:

| Key                  | Contents                                                        |
| -------------------- | --------------------------------------------------------------- |
| Supabase auth keys   | The session (access and refresh token), managed by supabase-js. |
| `pitock.theme`       | `system`, `light` or `dark`.                                    |
| `pitock.dashboard`   | `{ order: string[], closed: string[] }` of dashboard cards.     |

On iOS these values are in the Keychain and can survive uninstalling the app.

## TypeScript and tooling

- `tsconfig.json` extends `expo/tsconfig.base`, enables `strict` and `noUncheckedIndexedAccess`, maps `@/*` to
  `./src/*` and excludes `ios/`.
- `vitest.config.mts` sets the same `@` alias for tests.
- `pnpm-workspace.yaml` sets `nodeLinker: hoisted`: native modules look for packages in a flat
  `node_modules`.
