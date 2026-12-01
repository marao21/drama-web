"use strict";

/**
 * Monta a pasta que vai dentro do APK do MovDrama.
 *
 *   node montar-apk.js
 *
 * O app completo não tem servidor atrás dele: as telas vão dentro do APK e é
 * o próprio aparelho que chama o YouTube. Por isso a chave precisa viajar
 * junto — e por isso ela é gerada aqui, a partir do .env, num arquivo que
 * nunca entra no repositório (que é público).
 *
 * A chave embutida é extraível de qualquer APK. O que a protege não é
 * esconder: é restringi-la, no console do Google, ao pacote com.movdrama.app
 * e à impressão digital da assinatura. Assim, extraída, ela não serve fora
 * do MovDrama.
 */

const fs = require("fs");
const path = require("path");

const RAIZ = __dirname;
const DESTINO = path.join(RAIZ, "app-nativo");

/** Lê o .env sem depender de biblioteca, igual ao dev-server. */
function lerEnv() {
  const arquivo = path.join(RAIZ, ".env");
  const valores = {};
  if (!fs.existsSync(arquivo)) return valores;
  for (const linha of fs.readFileSync(arquivo, "utf8").split(/\r?\n/)) {
    const limpa = linha.trim();
    if (!limpa || limpa.startsWith("#")) continue;
    const corte = limpa.indexOf("=");
    if (corte < 1) continue;
    valores[limpa.slice(0, corte).trim()] = limpa
      .slice(corte + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
  }
  return valores;
}

const env = lerEnv();
const chaveYoutube = (process.env.YOUTUBE_API_KEY || env.YOUTUBE_API_KEY || "").trim();

if (!chaveYoutube) {
  console.error("Sem YOUTUBE_API_KEY no .env: o app sairia sem novela nenhuma.");
  process.exit(1);
}

// Pasta limpa a cada volta: sobra de build anterior vira bug difícil de achar.
fs.rmSync(DESTINO, { recursive: true, force: true });
fs.mkdirSync(DESTINO, { recursive: true });

/** Copia um arquivo da raiz do projeto para dentro da pasta do app. */
function levar(relativo) {
  const de = path.join(RAIZ, relativo);
  const para = path.join(DESTINO, relativo);
  fs.mkdirSync(path.dirname(para), { recursive: true });
  fs.copyFileSync(de, para);
}

const ARQUIVOS = [
  "index.html",
  "assets/style.css",
  "assets/app.js",
  "assets/conta.js",
  "assets/youtube.js",
  "assets/canais.js"
];

for (const arquivo of ARQUIVOS) levar(arquivo);

// Ícones e manifesto, se existirem.
for (const extra of fs.readdirSync(path.join(RAIZ, "assets"))) {
  if (/\.(png|svg|ico|webp)$/i.test(extra)) levar(`assets/${extra}`);
}
if (fs.existsSync(path.join(RAIZ, "manifest.webmanifest"))) levar("manifest.webmanifest");

// As chaves, que só existem nesta pasta e nunca no repositório.
const nuvem =
  env.SUPABASE_URL && env.SUPABASE_ANON_KEY
    ? { url: env.SUPABASE_URL, chave: env.SUPABASE_ANON_KEY }
    : null;

const chaves = `"use strict";

/*
 * Gerado por montar-apk.js. Não edite e não versione.
 *
 * A chave do YouTube só funciona restrita ao pacote com.movdrama.app e à
 * assinatura do app, no console do Google.
 */
window.CHAVES = ${JSON.stringify({ youtube: chaveYoutube, nuvem }, null, 2)};
`;
fs.writeFileSync(path.join(DESTINO, "assets/chaves.js"), chaves);

/*
 * O index.html da web não carrega nada disso: lá quem fala com o YouTube é o
 * servidor. Aqui os três arquivos entram antes do app.js, que decide sozinho
 * qual caminho usar ao ver que window.CHAVES existe.
 */
const paginaOriginal = fs.readFileSync(path.join(DESTINO, "index.html"), "utf8");
const marca = '    <script src="assets/conta.js"></script>';
if (!paginaOriginal.includes(marca)) {
  console.error("Não achei onde enfiar os scripts no index.html.");
  process.exit(1);
}

const pagina = paginaOriginal.replace(
  marca,
  [
    '    <script src="assets/chaves.js"></script>',
    '    <script src="assets/canais.js"></script>',
    '    <script src="assets/youtube.js"></script>',
    marca
  ].join("\n")
);
fs.writeFileSync(path.join(DESTINO, "index.html"), pagina);

// O service worker fica de fora: dentro do APK não há o que cachear da rede,
// e ele só atrapalharia guardando uma versão velha das telas.

console.log(`app-nativo pronto: ${ARQUIVOS.length + 1} arquivos`);
console.log("Chave do YouTube embutida. Restrinja-a a com.movdrama.app no console do Google.");
console.log(nuvem ? "Conta do Supabase embutida." : "Sem Supabase no .env: o app sai sem conta.");
