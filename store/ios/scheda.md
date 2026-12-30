# Scheda App Store

Testi da copiare in App Store Connect. Lingua: italiano. Prima dell'invio vedere [requisiti.md](./requisiti.md).

## Nome (max 30 caratteri)

```text
Pitock
```

Disponibilità del nome: non verificata.

## Sottotitolo (max 30 caratteri)

```text
Scontrini e spese sotto occhio
```

## Testo promozionale (max 170 caratteri)

```text
Fotografa gli scontrini e scopri dove vanno i tuoi soldi: categorie, negozi, prezzi nel tempo e risposte alle tue domande sulle spese.
```

## Descrizione (max 4000 caratteri)

```text
Pitock (in piemontese "pitòch", tirchio) raccoglie i tuoi scontrini e ti mostra dove vanno i soldi.

• Fotografa uno scontrino o carica un PDF: un modello di intelligenza artificiale di un fornitore esterno legge esercente, data, importi e prodotti. Puoi correggere i dati.
• Inserisci a mano le spese senza scontrino.
• Carica gli estratti conto (CSV, Excel, PDF): Pitock riconosce giroconti, saldi della carta e doppioni.
• Dashboard con categorie, negozi, calendario, previsione di fine mese, spesa evitabile, inflazione personale e prezzi dei prodotti nel tempo.
• Chat: fai domande sulle tue spese.
• Usa la quota inclusa oppure una tua chiave API.
• Scarica i tuoi dati ed elimina l'account dall'app.

Serve un account e bisogna avere almeno 18 anni. Serve la connessione a Internet. Pitock non si collega alla tua banca.

Le letture dell'intelligenza artificiale possono contenere errori: controllale. Stime e consigli sono indicativi e non sono consulenza finanziaria.
```

## Parole chiave (max 100 byte)

```text
scontrini,spese,risparmio,budget,finanze,estratto conto,categorie,prezzi,inflazione,spesa
```

## Altri campi

| Campo | Valore |
|---|---|
| Categoria principale | Finanza |
| URL privacy policy | https://pitock-web.vercel.app/legal |
| URL di supporto | da definire |
| URL marketing (facoltativo) | da definire |
| Copyright | da definire |
| Prezzo | Gratis, senza acquisti in-app |
| Pubblicità | No |

## Etichette privacy proposte

Nessun dato usato per il tracciamento. Tutti i dati sotto sono **collegati all'identità** e usati solo per la
**funzionalità dell'app**. Proposta da confermare.

| Categoria Apple | Tipo | Che cosa |
|---|---|---|
| Informazioni di contatto | Indirizzo email | Account |
| Identificativi | ID utente | Account |
| Acquisti | Cronologia acquisti | Scontrini, righe, importi |
| Informazioni finanziarie | Altre informazioni finanziarie | Movimenti degli estratti conto |
| Contenuti dell'utente | Foto o video | Foto degli scontrini |
| Contenuti dell'utente | Altri contenuti dell'utente | File caricati, note, domande della chat |
| Salute e fitness | Salute | Possibili dati sanitari negli scontrini (es. farmacia) |

Da decidere: se dichiarare anche "Dati di utilizzo" per il registro delle chiamate all'IA (modello, token, costo,
esito, senza contenuto).

## Note per il revisore (max 4000 byte)

Le credenziali vanno solo nei campi di accesso di App Store Connect, mai in questo file. Testo in inglese:

```text
Pitock is a personal expense tracker. The user interface is in Italian. An account is required: use the demo account provided in the Sign-In Information fields. It is already confirmed and contains sample data.

How to test:
1. Sign in ("Accedi").
2. Tab "Dashboard": spending analytics on the sample data.
3. Tab "Aggiungi": take a photo of a receipt, pick an image or PDF, or enter an expense by hand.
4. Tab "Scontrini": list and details of receipts.
5. Tab "Riconciliazione": bank statement import.
6. Chat: questions about your own spending.

Account deletion: tap the email at the top, then "Account", then "Elimina account", and type ELIMINA. Deletion is immediate and permanent.

AI: receipts, statements and chat questions are processed by a third-party AI provider (Anthropic with the included quota, or the provider of the user's own API key: Anthropic, OpenAI or OpenRouter).

There are no in-app purchases, ads or tracking. The included monthly AI quota is free. Users may optionally add their own API key.
```

Prima dell'invio: aggiungere il passo del consenso all'IA quando esiste, e verificare che la quota dell'account demo
sia disponibile. Se il revisore elimina l'account demo, va ricreato.

## Screenshot

iPhone 6.9" verticali, 1320×2868 (accettati anche 1290×2796 e 1260×2736), PNG o JPG senza alfa, da 1 a 10. Catturati
dall'app iOS, solo con dati di prova: nessuna email o dato reale visibile. Gli screenshot iPad non servono.

| # | Schermata | Didascalia proposta |
|---|---|---|
| 1 | Dashboard, riepilogo e categorie | Dove vanno i tuoi soldi |
| 2 | Aggiungi, foto di uno scontrino di prova | Fotografa lo scontrino |
| 3 | Dettaglio scontrino con i prodotti | Ogni riga, correggibile |
| 4 | Scontrini, elenco | Tutti i tuoi scontrini |
| 5 | Riconciliazione | Ogni spesa conta una volta |
| 6 | Dashboard, prezzi e inflazione personale | Segui i prezzi nel tempo |
| 7 | Chat | Chiedi delle tue spese |

Stato: **manca** (da catturare). La sezione "Riconciliazione" va mostrata solo con estratti inventati.
