# Requisiti App Store

Verifica: 2026-12-30, sul codice del repository e sulle pagine pubbliche Apple ed Expo. Nessuna build iOS e nessuna
validazione in App Store Connect sono state provate. Non è un parere legale.

## Rischi di rifiuto (ancora aperti)

1. **Consenso all'IA di terzi (5.1.2(i)): parziale.** La registrazione raccoglie il consenso sui dati sanitari letti da
   un modello di IA, non un permesso generale a inviare i dati a un fornitore di IA, che non è nominato. Chi si è
   registrato altrove non vede nulla all'accesso. Serve un consenso dedicato prima di caricamento, chat,
   classificazione e rielaborazione, con possibilità di revoca.
2. **Informativa privacy pubblica:** contiene un segnaposto "TODO" sulla garanzia di trasferimento di un fornitore e
   non cita la versione iOS (2.1(a), 5.1.1(i)). Si corregge nel progetto web.
3. **Contatto e supporto (1.5): manca** una voce di assistenza nell'app e un Support URL per App Store Connect.
4. **Account demo per il revisore (2.1(a)): manca.**
5. **Chiave API personale (3.1.1):** nell'app non ci sono acquisti, ma una chiave propria permette di continuare oltre
   la quota inclusa. Il revisore può contestarlo. Rischio non verificabile in anticipo.
6. **Dati finanziari e possibili dati sanitari (5.1.1(ix)):** la linea guida chiede un soggetto giuridico per i servizi
   regolamentati o con dati sensibili. Con un account sviluppatore individuale è possibile una contestazione.

## Decisioni del titolare

- Consenso IA: approvarlo e scegliere dove salvarlo (dispositivo, profilo utente o server). Tocca `src/lib/`
  (percorso protetto) e, per una prova lato server, l'API. La web va allineata.
- Stato di trader UE (DSA): sì o no. Un trader individuale pubblica indirizzo, telefono ed email.
- Account Apple individuale o di un soggetto giuridico.
- Chiave API personale nella versione iOS: tenerla o nasconderla.
- Support URL e contatto pubblico: da definire.
- Dichiarazione sulla crittografia: confermare `usesNonExemptEncryption: false`.
- Etichette privacy: confermare in particolare "Salute" e i dati di utilizzo (vedi [scheda.md](./scheda.md)).

## Tabella

Verifica di ogni riga: 2026-12-30. Stati: fatto, parziale, manca, non richiesto, da verificare.

| Requisito | Stato | Prova nel codice | Cosa manca | URL | Verifica |
|---|---|---|---|---|---|
| Consenso a IA di terzi, 5.1.2(i) | parziale | `src/app/register.tsx:124-134`; avvisi in `src/app/(tabs)/add.tsx:573-580`, `accounts.tsx:665-676`, `src/ui/chat-panel.tsx:23-24` | Consenso dedicato con dati inviati e fornitore, e revoca | [G] | 2026-12-30 |
| Privacy policy in app, 5.1.1(i) | fatto | `src/app/login.tsx:74`, `register.tsx`, `(tabs)/settings-account.tsx:121` | Inserire l'URL in App Store Connect | [G] | 2026-12-30 |
| Contenuto della privacy policy | parziale | pagina `/legal` del sito (progetto web) | Togliere il segnaposto, citare iOS | [G] | 2026-12-30 |
| Eliminazione account nell'app, 5.1.1(v) | fatto | `src/app/(tabs)/settings-account.tsx:27-70,140` | Provarla su iOS | [DEL] | 2026-12-30 |
| Contatto e Support URL, 1.5 | manca | nessuna voce di assistenza in `src/` | Voce nell'app e URL (da definire) | [G] | 2026-12-30 |
| Configurazione iOS | fatto | `app.json`, blocco `ios` (`bundleIdentifier`, `buildNumber`) | Registrare l'identificatore, firma, build | [UP] | 2026-12-30 |
| Permesso fotocamera in italiano | fatto | `app.json`, `expo-image-picker.cameraPermission` | Provare su dispositivo | [IMG] | 2026-12-30 |
| Permesso foto in italiano | fatto | `app.json`, `expo-image-picker.photosPermission` | Provare su dispositivo | [IMG] | 2026-12-30 |
| Privacy manifest, required reason API | fatto (da validare) | `app.json`, `ios.privacyManifests` (UserDefaults, FileTimestamp, DiskSpace, SystemBootTime) | Controllare l'esito del primo caricamento | [PM] | 2026-12-30 |
| Crittografia | fatto (da confermare) | `app.json`, `ios.config.usesNonExemptEncryption: false` | Conferma del titolare | [ENC] | 2026-12-30 |
| Etichette privacy | manca | proposta in `scheda.md` | Compilarle in App Store Connect | [LAB] | 2026-12-30 |
| Account demo, 2.1(a) | manca | note in `scheda.md` | Utente confermato con dati di prova, quota IA disponibile, backend attivo | [G] | 2026-12-30 |
| Trader UE (DSA) | manca | - | Dichiarazione in App Store Connect; senza, niente distribuzione UE | [DSA] | 2026-12-30 |
| Classificazione per età | manca | termini 18+ (`src/app/register.tsx:127`) | Questionario; decidere se alzare la classificazione a 18+ (modalità non verificata) | [AGE] | 2026-12-30 |
| Acquisti in-app, 3.1.1 | da verificare | `src/app/(tabs)/settings-ai.tsx:50,97`; `add.tsx:479` | Decisione sulla chiave personale; rivedere "paghi direttamente il provider" | [G] | 2026-12-30 |
| Sign in with Apple, 4.8 | non richiesto | solo email e password (`src/app/login.tsx:39`) | - | [G] | 2026-12-30 |
| Contenuti generati dall'IA | parziale | avvisi in `add.tsx:563` e `chat-panel.tsx:23` | La 1.2 riguarda contenuti condivisi tra utenti; segnalazione risposte facoltativa | [G] | 2026-12-30 |
| Condivisione da altre app | non richiesto | `app.json`, `expo-share-intent.disableIOS: true` | Nessuna estensione iOS: non citarla nella scheda | [G] | 2026-12-30 |
| Xcode e SDK | da verificare | nessuna configurazione di build nel repository | Oggi Xcode 26 e SDK iOS 26; da aprile 2027 SDK iOS 27 e target iOS 15 o successivo | [UP], [SUB] | 2026-12-30 |
| Icona | fatto | `assets/icon.png`: 1024×1024 RGB, senza alfa | - | [ICO] | 2026-12-30 |
| Screenshot | manca | elenco in `scheda.md` | Catturarli con dati di prova | [SHOT] | 2026-12-30 |
| iPad | non richiesto | `app.json`, `supportsTablet: false` | Il revisore può provarla su iPad in modalità compatibilità: verificare | [SHOT] | 2026-12-30 |

[G]: https://developer.apple.com/app-store/review/guidelines/
[DEL]: https://developer.apple.com/support/offering-account-deletion-in-your-app/
[UP]: https://developer.apple.com/news/upcoming-requirements/
[SUB]: https://developer.apple.com/app-store/submitting/
[IMG]: https://docs.expo.dev/versions/latest/sdk/imagepicker/
[PM]: https://docs.expo.dev/guides/apple-privacy/
[ENC]: https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations
[LAB]: https://developer.apple.com/app-store/app-privacy-details/
[DSA]: https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/
[AGE]: https://developer.apple.com/help/app-store-connect/reference/age-ratings-values-and-definitions
[ICO]: https://developer.apple.com/design/human-interface-guidelines/app-icons
[SHOT]: https://developer.apple.com/help/app-store-connect/reference/screenshot-specifications
