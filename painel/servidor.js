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
 * As chaves vêm do .env, que não está no repositório. Nada aqui pede a
 * chave de serviço do Supabase, que abriria o banco inteiro: os números e a
 * lista de pessoas vêm de funções do banco guardadas por uma senha própria,
 * que devolvem contagem e três colunas, e mais nada. Quem tiver a chave de
 * serviço no .env é atendido por ela; quem não tiver nem percebe.
 */

const http = require("http");
const { spawn } = require("child_process");
const os = require("os");
const fs = require("fs");
const path = require("path");

const PORTA = Number(process.env.PORTA_PAINEL || 4100);

// Onde fica anotada a pasta do projeto, para o programa não perguntar duas
// vezes. Mora na pasta da pessoa, fora do projeto: o programa pode estar
// instalado em Arquivos de Programas, onde não se escreve.
const ANOTACAO = path.join(os.homedir(), ".movdrama-painel.json");

function lerAnotacao() {
  try {
    return JSON.parse(fs.readFileSync(ANOTACAO, "utf8"));
  } catch (e) {
    return {};
  }
}

function anotar(dados) {
  fs.writeFileSync(ANOTACAO, JSON.stringify(dados, null, 2), "utf8");
}

/** Uma pasta só serve se tiver a banca dentro: é o que o painel edita. */
function ehProjeto(pasta) {
  return Boolean(pasta) && fs.existsSync(path.join(pasta, "assets", "canais.js"));
}

/**
 * Acha a pasta do projeto.
 *
 * Pela ordem: o que a pessoa já apontou, o que veio por variável, a pasta de
 * cima (que é o caso de rodar pelo node), de onde o programa foi aberto e,
 * por fim, a pasta onde o terminal está. Não achando, o painel abre mesmo
 * assim e pergunta — é melhor perguntar do que abrir uma tela morta.
 */
function acharRaiz() {
  const tentativas = [];
  const anotado = lerAnotacao().projeto;
  if (anotado) tentativas.push(anotado);
  if (process.env.MOVDRAMA_PROJETO) tentativas.push(process.env.MOVDRAMA_PROJETO);

  const subindo = (de) => {
    let aqui = de;
    for (let i = 0; i < 5 && aqui; i++) {
      tentativas.push(aqui);
      const acima = path.dirname(aqui);
      if (acima === aqui) break;
      aqui = acima;
    }
  };
  subindo(path.join(__dirname, ".."));
  if (process.env.PORTABLE_EXECUTABLE_DIR) subindo(process.env.PORTABLE_EXECUTABLE_DIR);
  subindo(path.dirname(process.execPath));
  tentativas.push(process.cwd());

  return tentativas.find(ehProjeto) || null;
}

let RAIZ = acharRaiz();

/**
 * O módulo do YouTube e as chaves moram no projeto, que pode só ser
 * apontado depois que o painel já está aberto. Por isso nada disso é
 * carregado na partida: é buscado na hora em que se precisa.
 */
function youtube() {
  const caminho = path.join(RAIZ, "assets", "youtube.js");
  delete require.cache[require.resolve(caminho)];
  return require(caminho);
}

/** Lê o .env do projeto sem depender de biblioteca, igual ao resto daqui. */
function lerEnv() {
  if (!RAIZ) return {};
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

// Relidas a cada pedido: trocar a chave no .env passa a valer sem fechar o
// painel, e a pasta do projeto pode ser apontada depois de ele abrir.
const chaveYoutube = () => lerEnv().YOUTUBE_API_KEY || "";
const nuvemUrl = () => (lerEnv().SUPABASE_URL || "").replace(/\/+$/, "");
const chaveServico = () => lerEnv().SUPABASE_SERVICE_KEY || "";
const chaveAnon = () => lerEnv().SUPABASE_ANON_KEY || "";
const senhaDoPainel = () => lerEnv().PAINEL_SENHA || "";
const arquivoCanais = () => path.join(RAIZ, "assets", "canais.js");

/* ---------------------------------------------------------------- a banca */

/** Lê a banca do arquivo, sempre do disco: o painel edita e relê. */
function lerCanais() {
  if (!RAIZ) return [];
  const caminho = arquivoCanais();
  delete require.cache[require.resolve(caminho)];
  return require(caminho).CANAIS;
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
    .map((c) =>
      c.tipo === "video"
        ? `  {
    tipo: "video",
    id: ${JSON.stringify(c.id)},
    nome: ${JSON.stringify(c.nome)},
    video: ${JSON.stringify(c.video || "")},
    canal: ${JSON.stringify(c.canal || "")},
    segundos: ${Number(c.segundos || 0)},
    views: ${Number(c.views || 0)},
    foto:
      ${JSON.stringify(c.foto || "")}
  }`
        : `  {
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

  fs.writeFileSync(arquivoCanais(), cabecalho + corpo + rodape, "utf8");
}

/**
 * Escreve a banca também como channels.json, na raiz do projeto.
 *
 * É o formato que outros aplicativos leem direto do GitHub: uma lista
 * simples, com o id do canal e o nome, sem código em volta. O nosso app usa
 * o Supabase, que é mais rápido e não depende do GitHub estar no ar — este
 * arquivo existe para quem lê de fora.
 */
function gravarChannelsJson(canais) {
  const lista = canais.map((c) =>
    c.tipo === "video"
      ? {
          id: c.id,
          kind: "video",
          name: c.nome,
          video: c.video || "",
          channel: c.canal || "",
          seconds: c.segundos || 0,
          views: c.views || 0,
          thumbnail: c.foto || ""
        }
      : { id: c.id, kind: "channel", name: c.nome, uploads: c.uploads, thumbnail: c.foto || "" }
  );
  fs.writeFileSync(path.join(RAIZ, "channels.json"), JSON.stringify(lista, null, 2) + "\n", "utf8");
  return lista.length;
}

/**
 * Publica a banca no GitHub.
 *
 * Commita e empurra só os dois arquivos da banca — nunca o que mais estiver
 * mexido na pasta, que pode ser trabalho pela metade. Falhar aqui não
 * desfaz nada: o arquivo e a nuvem já estão certos, e a próxima mudança
 * leva tudo junto.
 */
function publicarNoGit() {
  return new Promise((aceita) => {
    const quantos = lerCanais().length;
    const passos = [
      ["git", ["add", "channels.json", "assets/canais.js"]],
      ["git", ["commit", "-m", `Banca: ${quantos} canais`]],
      ["git", ["push", "origin", "HEAD"]]
    ];

    const seguir = (i) => {
      if (i >= passos.length) return aceita({ git: true, canais: quantos });
      const [comando, argumentos] = passos[i];
      // Sem shell: a mensagem do commit tem espaços, e o shell do Windows a
      // quebraria em pedaços, cada um virando um caminho que o git não acha.
      const filho = spawn(comando, argumentos, { cwd: RAIZ, shell: false });
      let fala = "";
      filho.stdout.on("data", (p) => (fala += p));
      filho.stderr.on("data", (p) => (fala += p));
      filho.on("error", (erro) => aceita({ git: false, erro: erro.message }));
      filho.on("close", (codigo) => {
        // "nothing to commit" não é erro: quer dizer que já estava publicado.
        if (codigo !== 0 && /nothing to commit|nada a submeter/i.test(fala)) {
          return aceita({ git: true, semMudanca: true, canais: quantos });
        }
        if (codigo !== 0) return aceita({ git: false, erro: fala.trim().split("\n").slice(-2).join(" ") });
        seguir(i + 1);
      });
    };
    seguir(0);
  });
}

/**
 * Manda a banca para a nuvem.
 *
 * É o que faz o canal novo chegar ao celular sem gerar APK: o app lê esta
 * lista na abertura. O arquivo continua sendo escrito do mesmo jeito, para
 * o app funcionar mesmo sem internet na primeira vez.
 */
async function espelharNaNuvem(canais) {
  gravarChannelsJson(canais);
  if (!temNumeros()) return { nuvem: false };
  const chave = chaveAnon();
  const resposta = await fetch(`${nuvemUrl()}/rest/v1/rpc/painel_salvar_canais`, {
    method: "POST",
    headers: {
      apikey: chave,
      Authorization: `Bearer ${chave}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      senha: senhaDoPainel(),
      lista: canais.map((c) => ({
        id: c.id,
        nome: c.nome,
        uploads: c.uploads || "",
        foto: c.foto || "",
        tipo: c.tipo || "canal",
        video: c.video || null,
        segundos: c.segundos || 0,
        views: c.views || 0,
        canal: c.canal || null
      }))
    })
  });
  if (!resposta.ok) throw new Error(`A nuvem recusou a banca: ${resposta.status}`);
  return { nuvem: true, guardados: await resposta.json() };
}

/* ----------------------------------------------------------------- a nuvem */

/** Com a chave de serviço o painel vê tudo, inclusive quem são as pessoas. */
function temNuvem() {
  return Boolean(nuvemUrl() && chaveServico());
}

/**
 * O caminho sem chave de serviço: o banco entrega só as contagens.
 *
 * A chave de serviço abre o banco inteiro, e pedir que ela viaje até aqui
 * era muito trabalho para ver sete números. Então existe no banco uma
 * função que devolve contagem e mais nada — nenhum e-mail, nenhum id,
 * nenhuma linha — guardada por uma senha que só mora neste .env.
 */
function temNumeros() {
  return Boolean(nuvemUrl() && chaveAnon() && senhaDoPainel());
}

/** A lista de contas pela mesma função guardada por senha. */
async function pessoasPelaFuncao() {
  const chave = chaveAnon();
  const resposta = await fetch(`${nuvemUrl()}/rest/v1/rpc/painel_pessoas`, {
    method: "POST",
    headers: {
      apikey: chave,
      Authorization: `Bearer ${chave}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ senha: senhaDoPainel() })
  });
  if (!resposta.ok) throw new Error(`A nuvem respondeu ${resposta.status}`);
  return resposta.json();
}

async function numerosPelaFuncao() {
  const chave = chaveAnon();
  const resposta = await fetch(`${nuvemUrl()}/rest/v1/rpc/painel_numeros`, {
    method: "POST",
    headers: {
      apikey: chave,
      Authorization: `Bearer ${chave}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ senha: senhaDoPainel() })
  });
  if (!resposta.ok) throw new Error(`A nuvem respondeu ${resposta.status}`);
  return resposta.json();
}

async function naNuvem(caminho, opcoes = {}) {
  const chave = chaveServico();
  const resposta = await fetch(`${nuvemUrl()}${caminho}`, {
    ...opcoes,
    headers: {
      apikey: chave,
      Authorization: `Bearer ${chave}`,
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
  const base = { canais: canais.length, nuvem: temNuvem(), numeros: temNumeros(), projeto: RAIZ };

  // Sem a chave de serviço, os números ainda vêm — pela função do banco.
  if (!temNuvem()) {
    if (!temNumeros()) return base;
    try {
      return { ...base, ...(await numerosPelaFuncao()) };
    } catch (erro) {
      return { ...base, erroNumeros: erro.message };
    }
  }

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

/* ------------------------------------------------------------- versões */

/**
 * Onde ficam os APKs à espera de publicação.
 *
 * O painel lista o que estiver aqui. Serve para o APK gerado pelo botão e
 * para o que vier de fora, do AI Studio: basta largar o arquivo na pasta.
 */
function pastaDosApks() {
  const pasta = path.join(RAIZ, "apks");
  if (!fs.existsSync(pasta)) fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

/**
 * Qual repositório é este, para dizer ao gh sem depender de adivinhação.
 *
 * Rodando de dentro do aplicativo empacotado, o gh não descobria sozinho o
 * repositório e devolvia uma lista de versões vazia, sem erro nenhum — o
 * pior tipo de falha, a que parece resposta.
 */
let repositorioLembrado = null;

function repositorio() {
  if (repositorioLembrado !== null) return repositorioLembrado;
  try {
    const conf = fs.readFileSync(path.join(RAIZ, ".git", "config"), "utf8");
    const achado = conf.match(/url\s*=\s*.*github\.com[:/]([^\s/]+\/[^\s/]+?)(?:\.git)?\s/);
    repositorioLembrado = achado ? achado[1] : "";
  } catch (e) {
    repositorioLembrado = "";
  }
  return repositorioLembrado;
}

/** Roda o gh e devolve o que ele falou, sem shell pelo meio. */
function rodarGh(argumentos) {
  return new Promise((aceita) => {
    const alvo = repositorio();
    const completos = alvo && !argumentos.includes("--repo") ? [...argumentos, "--repo", alvo] : argumentos;
    const filho = spawn("gh", completos, { cwd: RAIZ, shell: false });
    let fala = "";
    filho.stdout.on("data", (p) => (fala += p));
    filho.stderr.on("data", (p) => (fala += p));
    filho.on("error", (erro) => aceita({ bom: false, fala: erro.message }));
    filho.on("close", (codigo) => aceita({ bom: codigo === 0, fala: fala.trim() }));
  });
}

/** Os APKs na pasta, mais o que o botão Gerar APK deixou na raiz. */
function apksAqui() {
  const pasta = pastaDosApks();
  const achados = [];

  const anotar = (caminho, nome) => {
    if (!fs.existsSync(caminho)) return;
    const d = fs.statSync(caminho);
    achados.push({ nome, caminho, tamanho: d.size, em: d.mtime.toISOString() });
  };

  anotar(path.join(RAIZ, "MovDrama.apk"), "MovDrama.apk (gerado aqui)");
  for (const nome of fs.readdirSync(pasta)) {
    if (nome.toLowerCase().endsWith(".apk")) anotar(path.join(pasta, nome), nome);
  }
  return achados.sort((a, b) => (a.em < b.em ? 1 : -1));
}

/** O que já está publicado no Releases, com os arquivos de cada versão. */
async function releasesPublicados() {
  const r = await rodarGh([
    "release",
    "list",
    "--limit",
    "30",
    "--json",
    "tagName,name,publishedAt,isLatest"
  ]);
  if (!r.bom) return { releases: [], erro: r.fala };
  let lista = [];
  try {
    lista = JSON.parse(r.fala || "[]");
  } catch (e) {
    return { releases: [], erro: "Não entendi a resposta do GitHub." };
  }
  return { releases: lista };
}

/**
 * Põe um APK no Releases.
 *
 * Versão que ainda não existe é criada; versão que existe recebe o arquivo
 * por cima. O arquivo sobe sempre com o nome MovDrama.apk, para o endereço
 * de download não mudar a cada versão.
 */
async function publicarApk(caminho, versao, notas) {
  if (!fs.existsSync(caminho)) return { bom: false, erro: "Não achei esse arquivo." };
  if (!/^[\w.\-]{1,40}$/.test(versao)) return { bom: false, erro: "Nome de versão inválido (use algo como v1.2.0)." };

  // O gh batiza o anexo com o nome do arquivo no disco. Por isso o APK é
  // copiado com o nome final antes de subir: é o que mantém o endereço de
  // download igual em toda versão, e o app procura sempre MovDrama.apk.
  const copia = path.join(os.tmpdir(), "MovDrama.apk");
  fs.copyFileSync(caminho, copia);

  const existe = await rodarGh(["release", "view", versao, "--json", "tagName"]);
  const r = existe.bom
    ? await rodarGh(["release", "upload", versao, copia, "--clobber"])
    : await rodarGh([
        "release",
        "create",
        versao,
        copia,
        "--title",
        `MovDrama ${versao}`,
        "--notes",
        notas || `Versão ${versao}.`
      ]);

  try {
    fs.unlinkSync(copia);
  } catch (e) {
    /* a cópia é temporária: se sobrar, o sistema limpa */
  }

  if (!r.bom) return { bom: false, erro: r.fala.split("\n").slice(-2).join(" ") };
  return { bom: true, versao, novo: !existe.bom };
}

/* --------------------------------------------------------------- o APK */

// Uma obra por vez, e o que ela foi dizendo fica guardado para a tela ler.
const obra = { rodando: false, passo: "", linhas: [], fim: null, apk: null };

function acharJava() {
  if (process.env.JAVA_HOME) return process.env.JAVA_HOME;
  const candidatos = [
    "C:/Program Files/Android/Android Studio/jbr",
    "C:/Program Files/Android/Android Studio/jre",
    path.join(process.env.LOCALAPPDATA || "", "Programs/Android Studio/jbr")
  ];
  return candidatos.find((c) => c && fs.existsSync(path.join(c, "bin", "java.exe"))) || "";
}

function rodar(comando, argumentos, pasta, ambiente) {
  return new Promise((aceita, recusa) => {
    const filho = spawn(comando, argumentos, {
      cwd: pasta,
      shell: true,
      env: { ...process.env, ...ambiente }
    });
    const guardar = (pedaco) => {
      for (const linha of String(pedaco).split(/\r?\n/)) {
        if (linha.trim()) obra.linhas.push(linha.trim());
      }
      // Só o fim interessa: o Gradle fala muito.
      if (obra.linhas.length > 400) obra.linhas.splice(0, obra.linhas.length - 400);
    };
    filho.stdout.on("data", guardar);
    filho.stderr.on("data", guardar);
    filho.on("error", recusa);
    filho.on("close", (codigo) => (codigo === 0 ? aceita() : recusa(new Error(`${comando} saiu com ${codigo}`))));
  });
}

/**
 * Gera o APK do celular, do começo ao fim.
 *
 * É o mesmo caminho do "npm run apk", só que sem terminal e, principalmente,
 * na pasta certa: digitar o comando na pasta errada é o erro mais fácil de
 * cometer, e o npm só responde que não achou o script.
 */
async function fazerOApk() {
  obra.rodando = true;
  obra.linhas = [];
  obra.fim = null;
  obra.apk = null;

  try {
    const java = acharJava();
    if (!java) throw new Error("Não achei o Java do Android Studio para compilar.");

    obra.passo = "Juntando as telas do app";
    await rodar("node", ["montar-apk.js"], RAIZ, {});

    obra.passo = "Levando para o projeto Android";
    await rodar("npx", ["cap", "sync", "android"], RAIZ, {});

    obra.passo = "Compilando o APK (demora um pouco)";
    await rodar("gradlew.bat", ["assembleDebug"], path.join(RAIZ, "android"), { JAVA_HOME: java });

    const saida = path.join(RAIZ, "android", "app", "build", "outputs", "apk", "debug", "app-debug.apk");
    if (!fs.existsSync(saida)) throw new Error("O Gradle terminou mas não achei o arquivo do APK.");

    const destino = path.join(RAIZ, "MovDrama.apk");
    fs.copyFileSync(saida, destino);
    obra.apk = destino;
    obra.passo = "Pronto";
    obra.fim = { bom: true, tamanho: fs.statSync(destino).size };
  } catch (erro) {
    obra.passo = "Deu errado";
    obra.fim = { bom: false, erro: erro.message };
  } finally {
    obra.rodando = false;
  }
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
  res.writeHead(200, {
    "Content-Type": TIPOS[path.extname(arquivo)] || "application/octet-stream",
    // Nada de cache: versão nova do painel tem de aparecer na primeira volta.
    "Cache-Control": "no-store"
  });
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
    // Sem projeto apontado não há o que mostrar: a tela pede a pasta.
    if (url.pathname === "/api/projeto" && req.method === "POST") {
      const corpo = await lerCorpo(req);
      const pasta = String(corpo.pasta || "").trim().replace(/[\/]+$/, "");
      if (!ehProjeto(pasta)) {
        return responder(res, 400, { erro: "Não achei assets/canais.js nessa pasta." });
      }
      RAIZ = pasta;
      anotar({ ...lerAnotacao(), projeto: pasta });
      return responder(res, 200, { projeto: RAIZ });
    }

    if (!RAIZ && url.pathname.startsWith("/api/")) {
      return responder(res, 200, { semProjeto: true, canais: [], pessoas: [], novelas: [] });
    }

    if (url.pathname === "/api/resumo") return responder(res, 200, await resumo());

    if (url.pathname === "/api/pessoas") {
      // A chave de serviço, quando existe, é o caminho de casa. Sem ela, a
      // função guardada por senha entrega a mesma lista — e só ela.
      if (temNuvem()) return responder(res, 200, { pessoas: await pessoas(), nuvem: true });
      if (!temNumeros()) return responder(res, 200, { pessoas: [], nuvem: false });
      try {
        return responder(res, 200, { pessoas: await pessoasPelaFuncao(), nuvem: true, porFuncao: true });
      } catch (erro) {
        return responder(res, 200, { pessoas: [], nuvem: false, erro: erro.message });
      }
    }

    if (url.pathname === "/api/novelas") return responder(res, 200, { novelas: await maisVistas() });

    if (url.pathname === "/api/versoes" && req.method === "GET") {
      const { releases, erro } = await releasesPublicados();
      return responder(res, 200, { arquivos: apksAqui(), releases, erro, pasta: pastaDosApks() });
    }

    if (url.pathname === "/api/versoes" && req.method === "POST") {
      const corpo = await lerCorpo(req);
      const feito = await publicarApk(String(corpo.caminho || ""), String(corpo.versao || ""), corpo.notas);
      const { releases } = await releasesPublicados();
      return responder(res, feito.bom ? 200 : 400, { ...feito, releases });
    }

    if (url.pathname === "/api/versoes" && req.method === "DELETE") {
      const corpo = await lerCorpo(req);
      const versao = String(corpo.versao || "");
      if (!/^[\w.\-]{1,40}$/.test(versao)) return responder(res, 400, { erro: "Versão inválida." });
      // --cleanup-tag tira também a etiqueta: versão apagada não deixa rastro
      // confuso no repositório.
      const r = await rodarGh(["release", "delete", versao, "--yes", "--cleanup-tag"]);
      const { releases } = await releasesPublicados();
      if (!r.bom) return responder(res, 400, { erro: r.fala.split("\n").slice(-2).join(" "), releases });
      return responder(res, 200, { apagada: versao, releases });
    }

    if (url.pathname === "/api/versoes/pasta" && req.method === "POST") {
      spawn("explorer", [pastaDosApks()], { shell: false });
      return responder(res, 200, { pasta: pastaDosApks() });
    }

    if (url.pathname === "/api/apk" && req.method === "POST") {
      if (obra.rodando) return responder(res, 200, { jaRodando: true, passo: obra.passo });
      fazerOApk();
      return responder(res, 200, { comecou: true });
    }

    if (url.pathname === "/api/apk" && req.method === "GET") {
      return responder(res, 200, {
        rodando: obra.rodando,
        passo: obra.passo,
        fim: obra.fim,
        apk: obra.apk,
        ultimas: obra.linhas.slice(-6)
      });
    }

    if (url.pathname === "/api/espelhar" && req.method === "POST") {
      const canais = lerCanais();
      const eco = await espelharNaNuvem(canais);
      const git = await publicarNoGit();
      return responder(res, 200, { ...eco, ...git });
    }

    // Quantos vídeos cada canal tem, direto do YouTube: é o número que ele
    // mantém, e uma chamada responde por até cinquenta canais.
    if (url.pathname === "/api/canais/numeros" && req.method === "GET") {
      const chave = chaveYoutube();
      if (!chave) return responder(res, 200, { numeros: {}, erro: "Sem YOUTUBE_API_KEY no .env." });
      const canais = lerCanais();
      try {
        const soCanais = canais.filter((c) => c.tipo !== "video");
        const numeros = await youtube().numerosDosCanais(soCanais.map((c) => c.id), chave);
        // Vídeo solto é uma novela só: não há o que perguntar ao YouTube.
        for (const v of canais.filter((c) => c.tipo === "video")) numeros[v.id] = { videos: 1 };
        const total = Object.values(numeros).reduce((soma, n) => soma + n.videos, 0);
        return responder(res, 200, { numeros, total, canais: canais.length });
      } catch (erro) {
        return responder(res, 200, { numeros: {}, erro: erro.message });
      }
    }

    if (url.pathname === "/api/canais" && req.method === "GET") {
      return responder(res, 200, { canais: lerCanais() });
    }

    if (url.pathname === "/api/canais" && req.method === "POST") {
      const corpo = await lerCorpo(req);
      const ref = String(corpo.ref || "").trim();
      if (!ref) return responder(res, 400, { erro: "Faltou o endereço ou o @ do canal." });
      const chave = chaveYoutube();
      if (!chave) return responder(res, 400, { erro: "Sem YOUTUBE_API_KEY no .env do projeto." });

      const yt = youtube();
      const canais = lerCanais();
      const pedido = yt.entenderReferencia(ref);

      // Endereço de vídeo entra como novela de um vídeo só; endereço de
      // canal entra como canal inteiro. Quem decide é o que foi colado.
      if (pedido && pedido.tipo === "video") {
        const v = await yt.umVideo(pedido.valor, chave);
        const id = `vid:${v.video}`;
        if (canais.some((c) => c.id === id)) {
          return responder(res, 409, { erro: `"${v.titulo}" já está na banca.` });
        }
        canais.push({
          tipo: "video",
          id,
          nome: v.titulo,
          video: v.video,
          canal: v.canal,
          segundos: v.segundos,
          views: v.views,
          foto: v.capa
        });
        gravarCanais(canais);
        const ecoDoVideo = await espelharNaNuvem(canais).catch((erro) => ({ nuvem: false, erro: erro.message }));
        const gitDoVideo = await publicarNoGit();
        return responder(res, 200, {
          canal: { nome: v.titulo, video: v.video },
          canais,
          ...ecoDoVideo,
          ...gitDoVideo
        });
      }

      const achado = await yt.acharCanal(ref, chave);
      if (canais.some((c) => c.id === achado.id)) {
        return responder(res, 409, { erro: `${achado.nome} já está na banca.` });
      }
      canais.push({ tipo: "canal", id: achado.id, nome: achado.nome, uploads: achado.uploads, foto: achado.foto });
      gravarCanais(canais);
      const eco = await espelharNaNuvem(canais).catch((erro) => ({ nuvem: false, erro: erro.message }));
      const git = await publicarNoGit();
      return responder(res, 200, { canal: achado, canais, ...eco, ...git });
    }

    if (url.pathname === "/api/canais" && req.method === "DELETE") {
      const corpo = await lerCorpo(req);
      const canais = lerCanais();
      const sobram = canais.filter((c) => c.id !== corpo.id);
      if (sobram.length === canais.length) return responder(res, 404, { erro: "Esse canal não está na banca." });
      gravarCanais(sobram);
      const eco = await espelharNaNuvem(sobram).catch((erro) => ({ nuvem: false, erro: erro.message }));
      const git = await publicarNoGit();
      return responder(res, 200, { canais: sobram, ...eco, ...git });
    }

    if (url.pathname === "/" || url.pathname === "/index.html") return servirArquivo(res, "index.html");
    if (url.pathname === "/painel.css") return servirArquivo(res, "painel.css");
    if (url.pathname === "/painel.js") return servirArquivo(res, "painel.js");

    res.writeHead(404).end("não achei");
  } catch (erro) {
    responder(res, 500, { erro: erro.message });
  }
});

// Painel já aberto? A porta estará ocupada por ele. Não é motivo para o
// programa morrer: a janela se liga no painel que já está de pé.
servidor.on("error", (erro) => {
  if (erro.code === "EADDRINUSE") {
    console.log(`Já havia um painel em http://localhost:${PORTA}; usando esse.`);
    return;
  }
  throw erro;
});

servidor.listen(PORTA, "127.0.0.1", () => {
  console.log(`Painel do MovDrama em http://localhost:${PORTA}`);
  console.log(RAIZ ? `Projeto: ${RAIZ}` : "Sem projeto apontado: o painel vai perguntar onde ele está.");
  // Ao abrir, a banca do arquivo sobe para a nuvem. Canal posto com o painel
  // de uma versão antiga, ou com a internet fora, ficava só no arquivo — e o
  // celular nunca ficava sabendo. Agora a abertura seguinte acerta.
  if (RAIZ) {
    espelharNaNuvem(lerCanais())
      .then((eco) => {
        if (eco && eco.nuvem) console.log(`Banca espelhada na nuvem: ${eco.guardados} canais.`);
      })
      .catch((erro) => console.log(`Não deu para espelhar a banca: ${erro.message}`));
  }

  if (temNuvem()) console.log("Nuvem ligada pela chave de serviço.");
  else if (temNumeros()) console.log("Nuvem ligada pela senha do painel.");
  else console.log("Sem nuvem no .env: números e pessoas ficam apagados.");
});
