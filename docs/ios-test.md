# Provare l'app su iPhone da Ubuntu

Per chi ha un PC con Ubuntu, un iPhone 15 e nessun account Apple a pagamento. Informazioni controllate il
30 dicembre 2026 sulle fonti indicate. "Non verificato" vuol dire che nessuna prova o fonte lo conferma. Nessuno di
questi passi è ancora stato eseguito su un iPhone con questa app.

> [!WARNING]
> Con il backend reale, ogni scontrino caricato è un dato vero. Usa un account di prova.

## Strada 1: Expo Go

È la strada più semplice: l'app gira dentro Expo Go e il codice arriva dal PC.

### Compatibilità

- L'app usa Expo SDK 58. La versione di Expo Go sull'App Store supporta l'ultimo SDK
  ([documentazione](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/)) e
  [expo.dev/go](https://expo.dev/go) indica "SDK 58 (latest)".
- Il 30/12/2026 l'App Store offre Expo Go 58.0.10 (28/12/2026), per iOS 16.4 o successivo
  ([scheda](https://apps.apple.com/it/app/expo-go/id982107779)). Il
  [changelog di SDK 58](https://expo.dev/changelog/sdk-58) (ottobre) diceva ancora che la versione per gli store
  sarebbe arrivata in seguito.
- La documentazione Expo indica come incluse in Expo Go le librerie native usate dall'app: reanimated,
  gesture-handler, screens, svg, safe-area-context, blur, masked-view, picker, datetimepicker, secure-store,
  image-picker, document-picker, file-system, image-manipulator, crypto, image. Per `react-native-worklets` non c'è
  una pagina dedicata: non verificato.
- `expo-share-intent` non è in Expo Go
  ([README](https://github.com/achorein/expo-share-intent#expo-go-)). L'app salta la funzione se il modulo manca,
  quindi dovrebbe avviarsi: non verificato sul telefono.

### Limiti

- Il link di conferma email (`pitock://`) non apre Expo Go, che usa `exp://`
  ([documentazione](https://docs.expo.dev/linking/into-your-app/)).
- Icona, nome, schermata di avvio e testi delle richieste di permesso sono quelli di Expo Go, non di Pitock.
- La modalità di sviluppo è più lenta dell'app vera: non giudicare la fluidità da qui.

### Passi

1. Sul PC installa Node.js 24 e pnpm, poi nella cartella del progetto esegui `pnpm install`.
2. Esegui `cp .env.example .env.local` e compila i tre valori (indirizzi HTTPS e chiave anon).
3. Crea un account gratuito su [expo.dev](https://expo.dev/signup). Esegui `npx expo login`.
4. Sull'iPhone installa Expo Go dall'App Store e accedi con lo stesso account Expo. Senza, su iPhone il progetto
   non si apre ([documentazione](https://docs.expo.dev/get-started/set-up-your-environment/)).
5. Metti PC e iPhone sulla stessa rete Wi-Fi, poi esegui `npx expo start`.
6. Inquadra il codice QR con la fotocamera dell'iPhone.
7. Se non si collega: esegui `npx expo start --tunnel`. Se usi il firewall `ufw`, controlla che la porta 8081 sia
   aperta.

## Strada 2: file .ipa senza firma, firmato da Ubuntu

Installa l'app vera, con la sua icona e il suo `pitock://`. La firma usa il tuo Apple ID gratuito.

### Prima: procurarsi l'.ipa

Un `.ipa` si compila solo su macOS con Xcode. Oggi il repository non ha un workflow che lo produce.

> [!CAUTION]
> Gli artifact di un repository pubblico si possono scaricare da chiunque abbia un account GitHub
> ([documentazione](https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-workflow-runs/downloading-workflow-artifacts)).
> Un `.ipa` compilato con il backend reale contiene l'indirizzo del backend e la chiave anon. Non va prodotto in un
> artifact pubblico senza una conferma esplicita del proprietario del progetto.

### Strumento: iloader

[iloader](https://github.com/nab138/iloader) è lo strumento indicato dalla documentazione di
[SideStore](https://docs.sidestore.io/docs/installation/prerequisites) per Linux. Ha pacchetti AppImage, deb e rpm
(versione 2.4.8 del 26/12/2026) e una funzione "Import IPA". Sideloadly non è adatto: il
[sito](https://sideloadly.io) offre solo Windows e macOS. Che iloader accetti un `.ipa` del tutto privo di firma:
non verificato.

È un programma di terze parti che chiede le credenziali Apple. Valuta un Apple ID secondario. Scrivi la password
solo tu, nella finestra del programma: non darla a nessuno, né in chat né in file.

### Passi

1. Scarica iloader solo dalla [pagina delle release](https://github.com/nab138/iloader/releases).
2. Installa `usbmuxd`, se manca: `sudo apt install usbmuxd`.
3. Collega l'iPhone con il cavo USB. Sul telefono tocca "Autorizza" e inserisci il codice.
4. Apri iloader, accedi con il tuo Apple ID, scegli l'iPhone.
5. Scegli "Import IPA" e il file.
6. Sull'iPhone: Impostazioni › Generali › VPN e gestione dispositivi › il tuo Apple ID › Autorizza.
7. Impostazioni › Privacy e sicurezza › Modalità sviluppatore: attivala e riavvia il telefono
   ([guida](https://docs.sidestore.io/docs/installation/install)).

### Limiti dell'account gratuito

Fonte: [Apple](https://developer.apple.com/support/compare-memberships/).

- L'app scade dopo 7 giorni: poi va reinstallata (ripeti i passi 3–5).
- Massimo 3 app installate così su un dispositivo.
- Massimo 10 App ID ogni 7 giorni e 3 dispositivi.
- Lo strumento potrebbe cambiare il bundle identifier: non verificato. Se cambia, la sessione salvata non si
  ritrova.

## Lista di prove

Segna per ogni riga: passata, fallita (con che cosa hai visto) o non provata.

| Prova | Che cosa fare | Che cosa ti aspetti |
| --- | --- | --- |
| Fotocamera | Aggiungi › Foto › Scatta foto | Anteprima, "Ruota 90°" e "Rifai" funzionano, lo scontrino va in coda. |
| Scontrino lungo | Scatta, "Aggiungi un pezzo", scatta ancora, "Unisci … pezzi e usa" | Un solo scontrino con le parti in ordine. |
| HEIC | In Impostazioni › Fotocamera › Formati scegli "Alta efficienza"; carica la foto sia da "Carica una foto" sia dalla scheda File | Il caricamento riesce. |
| Permesso negato | Nega la fotocamera, poi tocca di nuovo "Scatta foto" | Messaggio chiaro e bottone che apre le impostazioni. |
| Foto dalla libreria | "Carica una foto" | Si apre il selettore di sistema. |
| Rete assente | Modalità aereo: apri le schede e prova a caricare | Messaggi di errore con "Riprova"; con la rete di nuovo attiva funziona. |
| Background | Carica un file grande e passa subito a un'altra app per un minuto | Il caricamento finisce, oppure mostra un errore con "Riprova". |
| App chiusa durante il caricamento | Chiudi l'app dal multitasking | La coda si perde (è in memoria). Ricaricando lo stesso file non nasce un doppione completo. |
| Email di conferma (solo .ipa) | Registrati e apri il link sullo stesso iPhone | Si apre Pitock già collegato. Serve `pitock://auth/callback` nei Redirect URLs di Supabase. |
| Scroll | Dashboard e una lunga lista di scontrini | Fluido, senza scatti (valido solo con l'.ipa). |
| Sessione dopo reinstallazione | Accedi, elimina l'app, reinstallala | Probabilmente sei ancora collegato: il Keychain di iOS conserva i dati, ma non è garantito ([documentazione](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/)). |
| Selettore data | Filtri e inserimento manuale | Calendario in italiano; "Imposta", "Annulla" e "Cancella" funzionano. |
| Tema e rotazione | Tema scuro, telefono orizzontale | Niente testo coperto da tacca o bordi. |
