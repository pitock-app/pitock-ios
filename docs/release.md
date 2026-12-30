# Release

There is no iOS release yet: the app is not on the App Store or TestFlight, and no workflow produces an `.ipa`.

## What exists

- App configuration in `app.json`: bundle identifier `app.pitock`, version, build number, iPhone only, icon,
  splash colours, permission texts, privacy manifest, encryption declaration. See
  [configuration.md](./configuration.md).
- The native project is generated from `app.json` and not committed:

  ```bash
  npx expo prebuild --platform ios --no-install
  ```

- In-app account deletion (Impostazioni › Account › Elimina account) and data export.
- Links to the terms and privacy pages of the web app.

A build for a device needs macOS with Xcode. Testing without a paid Apple account is described in
[ios-test.md](./ios-test.md) (Italian).

## What is missing

- Apple Developer Program membership (paid), signing certificate and provisioning profiles.
- App record in App Store Connect.
- Store listing: texts, screenshots, support URL, privacy policy covering the iOS app, privacy answers ("App
  Privacy"), age rating.
- Review of App Store rules that may apply before submission, for example consent for sending data to AI providers
  and the use of a personal API key.
- A signed build and upload step, local or in CI.

## Version numbers

`expo.version` is the version users see; `expo.ios.buildNumber` must increase for every upload to App Store
Connect. Both are set by hand in `app.json`.

## CI

A workflow (`ios.yml`) is being prepared from the scripts in `tools/parity/ios/`. Its goal is to build the app on a
macOS runner, run it in the iOS Simulator against a local fake server and compare the screenshots with the web app.
It has no signing secrets and does not publish anything. It has not been verified yet.

## Checklist before any build you share

1. `pnpm typecheck && pnpm test` pass.
2. If the backend contract changed, `openapi/openapi.json` and `src/lib/schema.d.ts` are updated together.
3. Remember that the `EXPO_PUBLIC_*` values are readable inside the app: see
   [configuration.md](./configuration.md).
