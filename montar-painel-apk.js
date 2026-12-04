"use strict";

/**
 * Monta a pasta que vai dentro do APK do painel.
 *
 *   node montar-painel-apk.js
 *
 * O painel de bolso não tem servidor atrás: o aparelho fala direto com o
 * Supabase e com o YouTube. Por isso as chaves viajam junto — e por isso
 * são geradas aqui, a partir do .env, num arquivo que nunca entra no
 * repositório.
 *
 * Uma delas é a senha do painel, que abre os números e a lista de pessoas.
 * Este APK é seu: não publique no Releases junto com o do app, e não o
 * mande para ninguém. O APK do app não leva essa senha.
 */

const fs = require("fs");
const path = require("path");

const RAIZ = __dirname;
const DESTINO = path.join(RAIZ, "painel-nativo");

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
const faltando = ["YOUTUBE_API_KEY", "SUPABASE_URL", "SUPABASE_ANON_KEY", "PAINEL_SENHA"].filter(
  (c) => !env[c]
);
// O token do GitHub é opcional: sem ele o painel ainda lista as versões,
// e pede um na própria tela para publicar e apagar.
if (faltando.length) {
  console.error(`Faltam no .env: ${faltando.join(", ")}`);
  process.exit(1);
}

fs.rmSync(DESTINO, { recursive: true, force: true });
fs.mkdirSync(DESTINO, { recursive: true });

const ARQUIVOS = [
  ["painel-app/index.html", "index.html"],
  ["painel-app/painel.css", "painel.css"],
  ["painel-app/painel-app.js", "painel-app.js"],
  // O mesmo módulo do app: é ele que sabe perguntar ao YouTube quem é um
  // canal a partir do @ dele.
  ["assets/youtube.js", "youtube.js"]
];

for (const [de, para] of ARQUIVOS) {
  fs.copyFileSync(path.join(RAIZ, de), path.join(DESTINO, para));
}

// Os ícones do painel, para a tela de abertura e o atalho.
for (const nome of ["icone-painel.png"]) {
  const de = path.join(RAIZ, "painel", nome);
  if (fs.existsSync(de)) fs.copyFileSync(de, path.join(DESTINO, nome));
}

const chaves = `"use strict";

/*
 * Gerado por montar-painel-apk.js. Não edite e não versione.
 *
 * Contém a senha do painel: este APK é só seu.
 */
window.CHAVES = ${JSON.stringify(
  {
    youtube: env.YOUTUBE_API_KEY,
    painel: env.PAINEL_SENHA,
    github: env.GITHUB_TOKEN || "",
    nuvem: { url: env.SUPABASE_URL, chave: env.SUPABASE_ANON_KEY }
  },
  null,
  2
)};
`;
fs.writeFileSync(path.join(DESTINO, "chaves.js"), chaves);

console.log(`painel-nativo pronto: ${ARQUIVOS.length + 1} arquivos`);
console.log(
  env.GITHUB_TOKEN
    ? "Este APK leva a senha do painel e o token do GitHub. Não publique e não repasse."
    : "Este APK leva a senha do painel. Não publique e não repasse."
);
