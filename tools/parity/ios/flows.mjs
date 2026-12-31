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
  if (s.scrollTo) return `- scrollUntilVisible:\n    element: ${q(literal(s.scrollTo))}\n    centerElement: true`;
  if (s.scrollEnd) return "- repeat:\n    times: 8\n    commands:\n      - scroll";
  throw new Error(`passo sconosciuto: ${JSON.stringify(step)}`);
}

const flow = (commands, appId = "app.pitock") => [`appId: ${appId}`, "---", ...commands, "- waitForAnimationToEnd", ""].join("\n");

/** Avvio a freddo dal deep link: ad app aperta alcuni percorsi non navigano. */
const open = (route, confirm = true) => [
  "- stopApp",
  `- openLink: ${q(`pitock:///${route}`)}`,
  // iOS può chiedere conferma al primo deep link; il controllo costa 8 s, quindi si fa solo dove serve.
  ...(confirm
    ? [`- runFlow:\n    when:\n      visible: "Open|Apri"\n    commands:\n      - tapOn: "Open|Apri"`]
    : []),
  // Il primo avvio sul runner dura circa 40 s: prima di ogni passo si aspetta una schermata vera, non lo splash.
  `- extendedWaitUntil:\n    visible: ".*(Chiedi a Pitock|Entra in Pitock|Registrati per iniziare).*"\n    timeout: 90000`,
  "- waitForAnimationToEnd",
];

export const shotFlow = (shot, route) => flow([...open(route), ...shot.steps.map(command)]);

/** Chiamato dai flussi: run-app.mjs prepara la schermata o la fotografa. Sta accanto ai flussi. */
export const HOOK = `const response = http.get(HOOK_URL);
if (!response.ok) throw new Error(response.body);
output.route = response.body;
`;

/** Come shotFlow, ma dati, tema e foto passano da `hook`: così un solo Maestro esegue tutte le schermate. */
export const batchFlow = (shot, hook) => {
  const call = (when) =>
    `- runScript:\n    file: hook.js\n    env:\n      HOOK_URL: ${q(`${hook}/${when}?id=${shot.id}`)}`;
  return [
    flow([call("before"), ...open("${output.route}", false), ...shot.steps.map(command)]).trimEnd(),
    call("after"),
    "",
  ].join("\n");
};

export const loginFlow = () =>
  flow([
    ...open("login"),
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

export const logoutFlow = () =>
  flow([
    ...open(""),
    `- runFlow:\n    when:\n      visible: "Esci"\n    commands:\n      - tapOn: "Esci"`,
    command({ wait: "Entra in Pitock" }),
  ]);

// Safari nello stesso simulatore: pagina aperta per URL, poi gli stessi tipi di passo.
const dismiss = (text) => `- tapOn:\n    text: ${q(text)}\n    optional: true`;

export const safariFlow = (url, steps) =>
  flow(
    [`- openLink: ${q(url)}`, dismiss("Continua|Continue"), "- waitForAnimationToEnd", ...steps.map(command)],
    "com.apple.mobilesafari",
  );

export const safariLogin = (base) =>
  flow(
    [
      `- openLink: ${q(`${base}/login`)}`,
      dismiss("Continua|Continue"),
      command({ wait: "Entra in Pitock" }),
      command({ fill: { field: "Email", value: EMAIL } }),
      command({ fill: { field: "Password", value: PASSWORD } }),
      command({ press: "Enter" }),
      dismiss("Not Now|Non ora"),
      command({ wait: "Chiedi" }),
    ],
    "com.apple.mobilesafari",
  );
