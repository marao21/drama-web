"use strict";

/**
 * O painel do MovDrama: o lado de dentro da banca.
 *
 *   node painel/servidor.js       (ou clique duas vezes em Painel.cmd)
 *
 * Roda só na sua máquina, em http://localhost:4100. Não é publicado, não é
 * acessível de fora e nunca entra no APK: é a sala dos fundos, onde se vê
 * quanta gente se cadastrou, quem continua voltando, e onde se mexe na
 * banca de canais sem abrir editor de texto.
 *
 * As chaves vêm do .env, que não está no repositório. A de serviço do
 * Supabase (SUPABASE_SERVICE_KEY) é a única que enxerga a lista de pessoas;
 * sem ela o painel abre do mesmo jeito, só que a parte de pessoas fica
 * apagada, explicando onde pegá-la.
 */

const http = require("http");
const fs = require("fs");
const path = require("path");

const RAIZ = path.join(__dirname, "..");
const PORTA = Number(process.env.PORTA_PAINEL || 4100);

const YouTube = require(path.join(RAIZ, "assets", "youtube.js"));

/** Lê o .env sem depender de biblioteca, igual ao resto do projeto. */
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
const CHAVE_YOUTUBE = env.YOUTUBE_API_KEY || "";
const NUVEM = (env.SUPABASE_URL || "").replace(/\/+$/, "");
const CHAVE_SERVICO = env.SUPABASE_SERVICE_KEY || "";

const ARQUIVO_CANAIS = path.join(RAIZ, "assets", "canais.js");

/* ---------------------------------------------------------------- a banca */

/** Lê a banca do arquivo, sempre do disco: o painel edita e relê. */
function lerCanais() {
  delete require.cache[require.resolve(ARQUIVO_CANAIS)];
  return require(ARQUIVO_CANAIS).CANAIS;
}

/**
 * Reescreve assets/canais.js inteiro.
 *
 * O arquivo é código que o app e o servidor carregam, então é gerado com o
 * mesmo formato de sempre — nada de emendar texto no meio, que é como se
 * quebra um arquivo que ninguém está olhando na hora.
 */
function gravarCanais(canais) {
  const cabecalho = `"use strict";

/**
 * A banca: os canais que o app mostra.
 *
 * Quem abre o app não escolhe canal nenhum — abre e já encontra a banca
 * pronta. Para mudar a lista, use o painel (node painel/servidor.js) ou
 * mexa aqui e publique de novo.
 *
 * O "uploads" é a playlist automática com tudo que o canal já postou. Está
 * guardado junto de propósito: com ele na mão, o app não precisa perguntar
 * ao YouTube quem é o canal antes de buscar as novelas, e cada abertura do
 * app sai uma chamada mais barata.
 */
const CANAIS = [
`;

  const corpo = canais
    .map(
      (c) => `  {
    tipo: "canal",
    id: ${JSON.stringify(c.id)},
    nome: ${JSON.stringify(c.nome)},
    uploads: ${JSON.stringify(c.uploads)},
    foto:
      ${JSON.stringify(c.foto || "")}
  }`
    )
    .join(",\n");

  const rodape = `
];

if (typeof module !== "undefined" && module.exports) module.exports = { CANAIS };
else if (typeof window !== "undefined") window.CANAIS = CANAIS;
`;

  fs.writeFileSync(ARQUIVO_CANAIS, cabecalho + corpo + rodape, "utf8");
}

/* ----------------------------------------------------------------- a nuvem */

function temNuvem() {
  return Boolean(NUVEM && CHAVE_SERVICO);
}

async function naNuvem(caminho, opcoes = {}) {
  const resposta = await fetch(`${NUVEM}${caminho}`, {
    ...opcoes,
    headers: {
      apikey: CHAVE_SERVICO,
      Authorization: `Bearer ${CHAVE_SERVICO}`,
      "Content-Type": "application/json",
      ...(opcoes.headers || {})
    }
  });
  if (!resposta.ok) {
    const texto = await resposta.text();
    throw new Error(`A nuvem respondeu ${resposta.status}: ${texto.slice(0, 200)}`);
  }
  return resposta;
}

/** Quantas linhas tem a tabela, sem trazer linha nenhuma. */
async function quantasLinhas(tabela) {
  const resposta = await naNuvem(`/rest/v1/${tabela}?select=usuario`, {
    headers: { Prefer: "count=exact", Range: "0-0" }
  });
  const faixa = resposta.headers.get("content-range") || "";
  return Number(faixa.split("/")[1] || 0);
}

/**
 * As pessoas cadastradas.
 *
 * A lista de contas mora no admin do Supabase e vem em páginas; aqui ela é
 * puxada inteira porque, no tamanho que o MovDrama tem, inteira é barato.
 */
async function pessoas() {
  const todas = [];
  for (let pagina = 1; pagina <= 20; pagina++) {
    const resposta = await naNuvem(`/auth/v1/admin/users?page=${pagina}&per_page=200`);
    const dados = await resposta.json();
    const lote = dados.users || [];
    todas.push(...lote);
    if (lote.length < 200) break;
  }
  return todas.map((u) => ({
    id: u.id,
    email: u.email || "",
    criado: u.created_at,
    ultimoAcesso: u.last_sign_in_at || null,
    confirmado: Boolean(u.email_confirmed_at)
  }));
}

function desde(dias) {
  return Date.now() - dias * 24 * 60 * 60 * 1000;
}

function contarDesde(lista, campo, dias) {
  return lista.filter((p) => p[campo] && new Date(p[campo]).getTime() >= desde(dias)).length;
}

async function resumo() {
  const canais = lerCanais();
  const base = { canais: canais.length, nuvem: temNuvem() };
  if (!temNuvem()) return base;

  const lista = await pessoas();
  const [progresso, curtidas, favoritos] = await Promise.all([
    quantasLinhas("progresso"),
    quantasLinhas("curtidas"),
    quantasLinhas("favoritos")
  ]);

  return {
    ...base,
    cadastros: lista.length,
    cadastrosHoje: contarDesde(lista, "criado", 1),
    cadastros7: contarDesde(lista, "criado", 7),
    cadastros30: contarDesde(lista, "criado", 30),
    ativos1: contarDesde(lista, "ultimoAcesso", 1),
    ativos7: contarDesde(lista, "ultimoAcesso", 7),
    ativos30: contarDesde(lista, "ultimoAcesso", 30),
    semConfirmar: lista.filter((p) => !p.confirmado).length,
    progresso,
    curtidas,
    favoritos
  };
}

/** As novelas mais vistas segundo quem está logado — não o YouTube. */
async function maisVistas() {
  if (!temNuvem()) return [];
  const resposta = await naNuvem("/rest/v1/progresso?select=serie,playlist,indice,em&order=em.desc&limit=500");
  const linhas = await resposta.json();
  const porNovela = new Map();
  for (const linha of linhas) {
    const chave = linha.playlist;
    const atual = porNovela.get(chave) || { nome: linha.serie || chave, pessoas: 0, ultima: linha.em };
    atual.pessoas += 1;
    porNovela.set(chave, atual);
  }
  return [...porNovela.values()].sort((a, b) => b.pessoas - a.pessoas).slice(0, 20);
}

/* ---------------------------------------------------------------- respostas */

function responder(res, codigo, dados) {
  const corpo = JSON.stringify(dados);
  res.writeHead(codigo, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(corpo);
}

const TIPOS = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8" };

function servirArquivo(res, nome) {
  const arquivo = path.join(__dirname, nome);
  if (!arquivo.startsWith(__dirname) || !fs.existsSync(arquivo)) {
    res.writeHead(404).end("não achei");
    return;
  }
  res.writeHead(200, { "Content-Type": TIPOS[path.extname(arquivo)] || "application/octet-stream" });
  res.end(fs.readFileSync(arquivo));
}

function lerCorpo(req) {
  return new Promise((aceita) => {
    let texto = "";
    req.on("data", (pedaco) => (texto += pedaco));
    req.on("end", () => {
      try {
        aceita(JSON.parse(texto || "{}"));
      } catch (e) {
        aceita({});
      }
    });
  });
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORTA}`);

  try {
    if (url.pathname === "/api/resumo") return responder(res, 200, await resumo());

    if (url.pathname === "/api/pessoas") {
      if (!temNuvem()) return responder(res, 200, { pessoas: [], nuvem: false });
      return responder(res, 200, { pessoas: await pessoas(), nuvem: true });
    }

    if (url.pathname === "/api/novelas") return responder(res, 200, { novelas: await maisVistas() });

    if (url.pathname === "/api/canais" && req.method === "GET") {
      return responder(res, 200, { canais: lerCanais() });
    }

    if (url.pathname === "/api/canais" && req.method === "POST") {
      const corpo = await lerCorpo(req);
      const ref = String(corpo.ref || "").trim();
      if (!ref) return responder(res, 400, { erro: "Faltou o endereço ou o @ do canal." });
      if (!CHAVE_YOUTUBE) return responder(res, 400, { erro: "Sem YOUTUBE_API_KEY no .env." });

      const achado = await YouTube.acharCanal(ref, CHAVE_YOUTUBE);
      const canais = lerCanais();
      if (canais.some((c) => c.id === achado.id)) {
        return responder(res, 409, { erro: `${achado.nome} já está na banca.` });
      }
      canais.push({ tipo: "canal", id: achado.id, nome: achado.nome, uploads: achado.uploads, foto: achado.foto });
      gravarCanais(canais);
      return responder(res, 200, { canal: achado, canais });
    }

    if (url.pathname === "/api/canais" && req.method === "DELETE") {
      const corpo = await lerCorpo(req);
      const canais = lerCanais();
      const sobram = canais.filter((c) => c.id !== corpo.id);
      if (sobram.length === canais.length) return responder(res, 404, { erro: "Esse canal não está na banca." });
      gravarCanais(sobram);
      return responder(res, 200, { canais: sobram });
    }

    if (url.pathname === "/" || url.pathname === "/index.html") return servirArquivo(res, "index.html");
    if (url.pathname === "/painel.css") return servirArquivo(res, "painel.css");
    if (url.pathname === "/painel.js") return servirArquivo(res, "painel.js");

    res.writeHead(404).end("não achei");
  } catch (erro) {
    responder(res, 500, { erro: erro.message });
  }
});

servidor.listen(PORTA, "127.0.0.1", () => {
  console.log(`Painel do MovDrama em http://localhost:${PORTA}`);
  console.log(temNuvem() ? "Nuvem ligada: a lista de pessoas vai aparecer." : "Sem SUPABASE_SERVICE_KEY no .env: a parte de pessoas fica apagada.");
});
