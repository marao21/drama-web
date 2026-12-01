"use strict";

/**
 * Para onde o APK do MovDrama aponta.
 *
 *   node apontar.js casa          -> o PC desta casa, para testar hoje
 *   node apontar.js https://...   -> o MovDrama publicado, para valer
 *
 * O APK é uma casca: as telas não moram dentro dele, vêm deste endereço. É o
 * que faz uma correção publicada — ou um anúncio novo — aparecer no celular
 * sem ninguém reinstalar nada.
 *
 * Endereço de casa é http puro, que o Android bloqueia por padrão. Só por
 * isso o "casa" liga o cleartext, e só nele: no endereço publicado o app
 * exige https, como tem de ser.
 */

const fs = require("fs");
const path = require("path");

const CASA = "http://192.168.1.15:3100";
const ARQUIVO = path.join(__dirname, "capacitor.config.json");

const pedido = (process.argv[2] || "").trim();
if (!pedido) {
  console.error("Diga para onde: 'casa' ou um endereço https://");
  process.exit(1);
}

const url = pedido === "casa" ? CASA : pedido;
if (!/^https?:\/\//.test(url)) {
  console.error(`Endereço estranho: ${url}`);
  process.exit(1);
}

const emCasa = url.startsWith("http://");
const config = JSON.parse(fs.readFileSync(ARQUIVO, "utf8"));

config.server = {
  url,
  androidScheme: "https",
  cleartext: emCasa
};
config.android = { allowMixedContent: emCasa };

fs.writeFileSync(ARQUIVO, `${JSON.stringify(config, null, 2)}\n`);

console.log(`MovDrama vai abrir: ${url}`);
if (emCasa) {
  console.log("Atenção: só funciona com o PC ligado e o celular na mesma Wi-Fi.");
}
console.log("Agora: npx cap sync android && npm run apk");
