// Traduce i passi di screens.json in flussi Maestro.
import { EMAIL, PASSWORD } from "./lib.mjs";

const q = (text) => JSON.stringify(text);
const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const contains = (text) => q(`.*${literal(text)}.*`);

// Il campo ha etichetta visibile e nome accessibile uguali: il secondo è il campo.
const field = (name) => `- tapOn:\n    text: ${q(literal(name))}\n    index: 1`;

export function command(step) {
  const s = step.app ?? step;
  if (s.wait) return `- extendedWaitUntil:\n    visible: ${contains(s.wait)}\n    timeout: 60000`;
  if (s.tap) return `- tapOn: ${q(literal(s.tap))}`;
  if (s.focus) return field(s.focus);
  // Select e campi data: il nome accessibile è l'etichetta, a volte seguita da ": valore".
  // Se cambia il componente nell'app, si aggiorna solo questa riga.
  if (s.open) return `- tapOn:\n    text: ${q(`${literal(s.open)}(:.*)?`)}\n    index: 1`;
  if (s.fill) return `${field(s.fill.field)}\n- inputText: ${q(s.fill.value)}`;
  if (s.press) return `- pressKey: ${s.press}`;
  if (s.scrollTo) return `- scrollUntilVisible:\n    element: ${q(literal(s.scrollTo))}\n    centerElement: true\n    timeout: 60000`;
  // Lanci veloci sul margine: `scroll` è lento e in 8 volte non arriva in fondo alla dashboard.
  if (s.scrollEnd) return '- repeat:\n    times: 10\n    commands:\n      - swipe:\n          start: "3%, 70%"\n          end: "3%, 20%"\n          duration: 100';
  throw new Error(`passo sconosciuto: ${JSON.stringify(step)}`);
}

const flow = (commands, appId = "app.pitock") => [`appId: ${appId}`, "---", ...commands, "- waitForAnimationToEnd", ""].join("\n");

/** Avvio a freddo dal deep link: ad app aperta alcuni percorsi non navigano. */
const open = (route, hook, confirm = true) => [
  "- stopApp",
  call(hook, "open", `pitock:///${route}`),
  // iOS può chiedere conferma al primo deep link; il controllo costa 8 s, quindi si fa solo dove serve.
  ...(confirm
    ? [`- extendedWaitUntil:\n    visible: "Open|Apri|.*(Chiedi a Pitock|Entra in Pitock|Registrati per iniziare).*"\n    timeout: 90000`,
      `- runFlow:\n    when:\n      visible: "Open|Apri"\n    commands:\n      - tapOn: "Open|Apri"`]
    : []),
  // Il primo avvio sul runner dura circa 40 s: prima di ogni passo si aspetta una schermata vera, non lo splash.
  `- extendedWaitUntil:\n    visible: ".*(Chiedi a Pitock|Entra in Pitock|Registrati per iniziare).*"\n    timeout: 90000`,
  "- waitForAnimationToEnd",
];

export const shotFlow = (shot, route, hook) => flow([...open(route, hook), ...shot.steps.map(command)]);

/** Chiamato dai flussi: run-app.mjs prepara la schermata o la fotografa. Sta accanto ai flussi. */
export const HOOK = `const response = http.get(HOOK_URL);
if (!response.ok) throw new Error(response.body);
output.route = response.body;
`;

const call = (hook, when, id) => `- runScript:\n    file: hook.js\n    env:\n      HOOK_URL: ${q(`${hook}/${when}?id=${id}`)}`;

/** Come shotFlow, ma dati, tema e foto passano da `hook`: così un solo Maestro esegue tutte le schermate. */
export const batchFlow = (shot, hook) =>
  [
    flow([call(hook, "before", shot.id), ...open("${output.route}", hook, false), ...shot.steps.map(command)]).trimEnd(),
    call(hook, "after", shot.id),
    "",
  ].join("\n");

export const loginFlow = (hook) =>
  flow([
    ...open("login", hook),
    `- runFlow:
    when:
      visible: "Entra in Pitock.*"
    commands:
      - tapOn:
          id: "login-email"
      - inputText: ${q(EMAIL)}
      - tapOn:
          id: "login-password"
      - inputText: ${q(PASSWORD)}
      - pressKey: Enter
      # iOS propone di salvare la password, sul runner anche 30 s dopo l'invio, e copre l'app.
      - extendedWaitUntil:
          visible: "Not Now|Non ora"
          timeout: 90000
          optional: true
      - tapOn:
          text: "Not Now|Non ora"
          optional: true`,
    command({ wait: "Chiedi a Pitock" }),
  ]);

export const logoutFlow = (hook) =>
  flow([
    ...open("", hook),
    `- runFlow:\n    when:\n      visible: "Esci"\n    commands:\n      - tapOn: "Esci"`,
    command({ wait: "Entra in Pitock" }),
  ]);

/** Prove di comportamento: coppie [id, flusso]. Da "gesto-indietro" in poi si è usciti dall'account. */
export function behaviourFlows(receipt, hook) {
  const back = '- swipe:\n    start: "0%, 50%"\n    end: "90%, 50%"\n    duration: 300';
  const type = (text) => `- inputText: ${q(text)}`;
  const manual = [command({ tap: "Manuale" }), command({ wait: "Esercente" })];
  const checks = {
    "filtri-dashboard": ["", [command({ wait: "In sintesi" }), command({ tap: "Filtri" })]],
    "rilancia-tastiera": [
      `receipt/${receipt}`,
      [command({ scrollTo: "Rilancia estrazione" }), command({ tap: "Rilancia estrazione" }), command({ wait: "Come nelle impostazioni" }),
        '- tapOn:\n    text: "Modello.*"\n    index: 1', type("gpt-5-mini"), command({ wait: "Annulla" })],
    ],
    "campi-tastiera": ["add", [...manual, field("Esercente"), type("Bar"), command({ press: "Enter" }), field("Totale"), type("12,50"), '- assertVisible: "12,50"']],
    "select-scelta": [
      "add",
      [...manual, command({ scrollTo: "Categoria" }), command({ open: "Categoria" }), command({ tap: "Trasporti" }),
        '- assertNotVisible: "Ristorazione"', command({ wait: "Trasporti" })],
    ],
    "data-ripristina": [
      "add",
      [...manual, command({ scrollTo: "Data e ora" }), command({ open: "Data e ora" }), command({ tap: "Ripristina" }), command({ tap: "Fine" }),
        '- assertNotVisible: "Ripristina"'],
    ],
    "link-app-aperta": [
      "",
      [command({ wait: "In sintesi" }), call(hook, "open", `pitock://receipt/${receipt}`), command({ wait: "Zoom" })],
    ],
    "ritorno-da-sfondo": ["", [command({ wait: "In sintesi" }), "- pressKey: Home", "- launchApp:\n    stopApp: false", command({ wait: "In sintesi" })]],
    "data-scuro": ["add", [...manual, command({ scrollTo: "Data e ora" }), command({ open: "Data e ora" })]],
    "select-scuro": ["add", [...manual, command({ scrollTo: "Categoria" }), command({ open: "Categoria" })]],
    "zoom-immagine": [
      `receipt/${receipt}`,
      [command({ wait: "Zoom 100%" }), command({ tap: "Ingrandisci" }), '- assertNotVisible: "Zoom 100%"', "- waitForAnimationToEnd",
        '- swipe:\n    start: "70%, 45%"\n    end: "30%, 45%"\n    duration: 300'],
    ],
    "chat-tastiera": ["", [command({ tap: "Chiedi a Pitock" }), command({ wait: "Prova a chiedere" }), '- tapOn: "La tua domanda.*"', type("Quanto ho speso?")]],
    // Il video mostra ingresso e uscita del toast.
    "toast-swipe": [
      `receipt/${receipt}`,
      [command({ scrollTo: "Rilancia estrazione" }), command({ tap: "Rilancia estrazione" }), command({ wait: "Come nelle impostazioni" }),
        // Senza limite Maestro aspetta lo schermo fermo, più a lungo di quanto duri il toast.
        '- tapOn:\n    text: "Rilancia"\n    waitToSettleTimeoutMs: 500', command({ wait: "Estrazione rilanciata" }), '- swipe:\n    start: "50%, 10%"\n    end: "50%, 2%"\n    duration: 200',
        '- assertNotVisible: "Estrazione rilanciata.*"'],
    ],
    // Foto già presenti nel simulatore: la scelta avviene nel selettore di sistema.
    "carica-foto": [
      "add",
      [command({ wait: "Scatta foto" }), command({ tap: "Carica una foto" }),
        // Un tocco mentre il selettore si sta ancora aprendo va perso.
        '- extendedWaitUntil:\n    visible: "(Foto|Photo|Immagine|Image),.*"\n    timeout: 60000', "- waitForAnimationToEnd",
        '- tapOn:\n    text: "(Foto|Photo|Immagine|Image),.*"\n    index: 0\n    retryTapIfNoChange: true',
        command({ tap: "Usa questa foto" }), command({ scrollTo: "Coda di caricamento" }),
        '- extendedWaitUntil:\n    visible: "Pronto|Da controllare"\n    timeout: 60000', command({ scrollTo: "Correggi" })],
    ],
    "modello-ia": [
      "settings-ai",
      [command({ wait: "La mia chiave" }), '- tapOn: "La mia chiave.*"', command({ scrollTo: "Provider" }), command({ open: "Provider" }), command({ tap: "OpenRouter" }),
        command({ scrollTo: "Modello preferito" }), '- tapOn:\n    text: "Modello preferito.*"\n    index: 1', type("llama"),
        '- tapOn: ".*Llama 4 Scout.*"', command({ wait: "Meta: Llama 4 Scout (meta-llama/llama-4-scout)" })],
    ],
    // Codice non valido: chi è già entrato torna alla Dashboard, chi è uscito all'accesso. Mai una pagina vuota.
    "link-accesso": ["auth/callback?code=prova", [command({ wait: "In sintesi" })]],
    "gesto-indietro": [
      "",
      [command({ tap: "Esci" }), command({ wait: "Entra in Pitock" }), command({ tap: "Registrati" }), command({ wait: "Registrati per iniziare" }),
        back, command({ wait: "Entra in Pitock" })],
    ],
    "link-accesso-uscito": ["auth/callback?code=prova", [command({ wait: "Entra in Pitock" })]],
  };
  return Object.entries(checks).map(([id, [route, steps]]) => [
    id,
    [flow([...open(route, hook, false), call(hook, "before", id), ...steps]).trimEnd(), call(hook, "after", id), ""].join("\n"),
  ]);
}

const savePassword = `- extendedWaitUntil:
    visible: "Not Now|Non ora"
    timeout: 45000
    optional: true
- tapOn:
    text: "Not Now|Non ora"
    optional: true`;

// Safari nello stesso simulatore: pagina aperta per URL, poi gli stessi tipi di passo.
const dismiss = (text) => `- tapOn:\n    text: ${q(text)}\n    optional: true`;

/** Con `hook` la foto la scatta safari.mjs a fine flusso. */
export const safariFlow = (url, steps, { hook, id } = {}) =>
  [
    flow(
      [...(hook ? [call(hook, "before", id)] : []), `- openLink: ${q(url)}`, "- waitForAnimationToEnd", ...steps.map(command)],
      "com.apple.mobilesafari",
    ).trimEnd(),
    ...(hook ? [call(hook, "after", id)] : []),
    "",
  ].join("\n");

/** Prima apertura: via gli avvisi di benvenuto di Safari, che coprono la pagina e i suoi testi. */
export const safariWelcome = (base) =>
  flow(
    [`- openLink: ${q(`${base}/login`)}`, dismiss("Continua|Continue"), "- waitForAnimationToEnd", dismiss("Chiudi|Close")],
    "com.apple.mobilesafari",
  );

export const safariLogin = (base) =>
  flow(
    [
      `- openLink: ${q(`${base}/login`)}`,
      command({ wait: "Entra in Pitock" }),
      // Prima la password: con la tastiera aperta dal campo Email, il campo Password resta coperto.
      command({ fill: { field: "Password", value: PASSWORD } }),
      command({ fill: { field: "Email", value: EMAIL } }),
      command({ press: "Enter" }),
      savePassword,
      command({ wait: "Chiedi" }),
    ],
    "com.apple.mobilesafari",
  );
