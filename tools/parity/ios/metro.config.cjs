// Solo per la build di prova: si attiva con EXPO_OVERRIDE_METRO_CONFIG.
const path = require("node:path");

const root = path.resolve(__dirname, "../../..");
const { getDefaultConfig } = require(require.resolve("expo/metro-config", { paths: [root] }));

const config = getDefaultConfig(root);
const polyfills = config.serializer.getPolyfills;
config.serializer.getPolyfills = (options) => [...polyfills(options), path.join(__dirname, "clock.js")];

module.exports = config;
