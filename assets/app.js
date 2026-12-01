"use strict";

/**
 * App de novelinhas em episódios.
 *
 * O que ele faz: lê a banca de canais pela YouTube Data API, mostra
 * as playlists como novelas (a capa da playlist é o cartaz) e toca os
 * episódios no player oficial do YouTube, um atrás do outro.
 *
 * O que ele não faz, de propósito: baixar, rehospedar ou servir vídeo. O vídeo
 * vem sempre do YouTube, no player deles, e a visualização conta para o canal.
 */

const GUARDA = {
  series: "drama.series",
  progresso: "drama.progresso",
  favoritos: "drama.favoritos",
  curtidas: "drama.curtidas"
};

const CACHE_SERIES_MS = 60 * 60 * 1000;

// 8 páginas de 50 = até 400 novelas por canal a cada volta. Custa 2 unidades
// de cota por página, então uma varredura dessas sai por 16 das 10.000 do dia.
const PAGINAS_POR_VEZ = 8;

// Publicada nos últimos 10 dias leva a tarja de NOVO.
const NOVA_POR_DIAS = 10;
// "Em alta" é relativo ao próprio acervo: entram os 10% mais vistos. Um
// número fixo não serviria, porque canal grande e canal pequeno vivem em
// escalas diferentes. O piso evita dar destaque a quase ninguém num canal novo.
const EM_ALTA_FATIA = 0.9;
const EM_ALTA_PISO = 30000;
// A fileira de "em alta" continua de onde o Top 10 parou.
const EM_ALTA_NA_FILEIRA = 20;

// Retomada: abaixo disso não vale a pena voltar ao ponto, e a menos disso
// para o fim a novela conta como vista — ninguém quer voltar nos créditos.
const RETOMAR_DEPOIS_S = 15;
const PERTO_DO_FIM_S = 60;
// De quanto em quanto tempo o ponto é anotado enquanto a novela corre.
const ANOTAR_CADA_MS = 5000;

/**
 * As categorias saem do próprio nome da novela: o YouTube não diz o gênero de
 * uma playlist, então a pista que existe é o título. Não é perfeito, mas é o
 * que deixa a banca navegável sem pedir nada à pessoa.
 */
const CATEGORIAS = [
  {
    nome: "Romance",
    palavras: ["romance", "amor", "paixao", "apaixon", "casament", "casada", "noiv", "esposa", "marido", "beijo", "coracao", "namor"]
  },
  {
    nome: "Fantasia",
    palavras: ["dragao", "magia", "bruxa", "feiticeir", "lobo", "vampir", "reino", "rei ", "rainha", "principe", "princesa", "imortal", "renasc", "reencarn", "alfa", "fada", "deus", "sereia"]
  },
  {
    nome: "Vingança",
    palavras: ["vingan", "volta", "traicao", "traid", "humilh", "despreza", "ex-marido", "ex marido", "arrepend", "troco"]
  },
  {
    nome: "Riqueza",
    palavras: ["bilionari", "milionari", "ricos", "herdeir", "ceo", "chefe", "presidente", "magnata", "fortuna", "disfarc", "mendigo", "pobre"]
  },
  {
    nome: "Suspense",
    palavras: ["suspense", "misterio", "crime", "detetive", "obsess", "perigo", "sombra", "assassin", "mafia", "vilao", "segredo"]
  },
  {
    nome: "Família",
    palavras: ["familia", "mae", "pai ", "filho", "filha", "gemeos", "bebe", "gravid", "adot", "irma", "irmao", "vovo"]
  }
];

/** Tira acento e caixa, para a comparação não depender de como foi escrito. */
function simples(texto) {
  return String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/** Em que prateleiras essa novela entra (pode ser mais de uma, ou nenhuma). */
function categoriasDa(serie) {
  const texto = simples(`${serie.titulo} ${serie.descricao || ""}`);
  return CATEGORIAS.filter((cat) => cat.palavras.some((p) => texto.includes(p))).map((c) => c.nome);
}

/**
 * A tarja do canto do cartaz.
 *
 * Vale uma por novela, nesta ordem: o que é recente ganha de o que é popular,
 * e os dois ganham do que o título declara.
 */
function marcaDa(serie) {
  if (ehNova(serie)) return { texto: "NOVO", cor: "verde" };
  if (serie.views && serie.views >= estado.limiteEmAlta) return { texto: "EM ALTA", cor: "ouro" };

  const texto = simples(serie.titulo);
  if (texto.includes("dublad")) return { texto: "DUBLADO", cor: "rosa" };
  if (texto.includes("complet")) return { texto: "COMPLETO", cor: "rosa" };
  if (texto.includes("legendad")) return { texto: "LEGENDADO", cor: "rosa" };
  return null;
}

function ehNova(serie) {
  if (!serie.publicado) return false;
  return Date.now() - new Date(serie.publicado).getTime() < NOVA_POR_DIAS * 24 * 60 * 60 * 1000;
}

/** 1.234.567 -> "1,2 mi"; 45.300 -> "45 mil" */
function emMilhares(n) {
  const numero = Number(n) || 0;
  if (numero >= 1000000) {
    const mi = numero / 1000000;
    return `${(mi >= 10 ? Math.round(mi) : mi.toFixed(1)).toString().replace(".", ",")} mi`;
  }
  if (numero >= 1000) return `${Math.round(numero / 1000)} mil`;
  return String(numero);
}

const estado = {
  canais: [], // a banca, que vem do servidor
  series: [],
  pendentes: [], // canais com página por virar: [{ canal, pagina }]
  limiteEmAlta: Infinity, // views a partir das quais a novela leva "EM ALTA"
  favoritos: [],
  curtidas: {}, // as curtidas desta pessoa, por vídeo
  curtindo: null, // { video, base } do que está tocando agora
  progresso: {},
  filtro: "todos",
  busca: "",
  serieAtual: null, // { serie, episodios, proxima }
  tocando: null, // { playlist, indice }
  player: null,
  relogio: null, // marca o avanço da barra enquanto a novela corre
  anotador: null, // anota de tempos em tempos onde a novela parou
  sumir: null, // tempo até os controles sumirem sozinhos
  arrastando: false, // a pessoa está puxando a barra: não mexer nela
  criandoConta: false, // a tela da conta está em "criar" em vez de "entrar"
  pedidos: 0
};

/* ------------------------------------------------------------------ guarda */

function ler(chave, padrao) {
  try {
    const bruto = localStorage.getItem(chave);
    return bruto ? JSON.parse(bruto) : padrao;
  } catch (e) {
    return padrao;
  }
}

function gravar(chave, valor) {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
  } catch (e) {
    /* aparelho sem espaço: o app continua, só não lembra */
  }
}

function carregarEstado() {
  estado.favoritos = ler(GUARDA.favoritos, []) || [];
  estado.curtidas = ler(GUARDA.curtidas, {}) || {};
  estado.progresso = ler(GUARDA.progresso, {}) || {};
}

/* -------------------------------------------------------------------- html */

const $ = (id) => document.getElementById(id);

function el(tag, props, filhos) {
  const node = document.createElement(tag);
  if (props) {
    for (const [nome, valor] of Object.entries(props)) {
      if (valor === null || valor === undefined || valor === false) continue;
      if (nome === "texto") node.textContent = valor;
      else if (nome === "classe") node.className = valor;
      else node.setAttribute(nome, valor);
    }
  }
  for (const filho of [].concat(filhos || [])) {
    if (filho) node.appendChild(typeof filho === "string" ? document.createTextNode(filho) : filho);
  }
  return node;
}

function limpar(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function mostrarAviso(id, texto, tipo) {
  const node = $(id);
  node.textContent = texto || "";
  if (tipo) node.setAttribute("data-tipo", tipo);
  else node.removeAttribute("data-tipo");
}

function esperando(ligado) {
  estado.pedidos += ligado ? 1 : -1;
  if (estado.pedidos < 0) estado.pedidos = 0;
  $("carregando").hidden = estado.pedidos === 0;
}

function duracao(segundos) {
  if (!segundos) return "";
  const h = Math.floor(segundos / 3600);
  const m = Math.floor((segundos % 3600) / 60);
  const s = segundos % 60;
  const dois = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${dois(m)}:${dois(s)}` : `${m}:${dois(s)}`;
}

/* --------------------------------------------------------------------- api */

/**
 * O app tem dois jeitos de buscar novela, e escolhe sozinho.
 *
 * Na web há um servidor atrás, e é ele quem fala com o YouTube: a chave fica
 * lá e não passa pelo navegador de ninguém.
 *
 * Dentro do APK não há servidor nenhum — o app é inteiro o aparelho. Aí ele
 * mesmo chama o YouTube, com a chave que veio embutida. Por isso essa chave
 * precisa estar restrita ao pacote e à assinatura do app no console do
 * Google: embutida, ela é extraível, e a restrição é o que impede alguém de
 * usá-la fora do MovDrama.
 */
const SOZINHO = typeof window !== "undefined" && !!window.CHAVES && !!window.YouTube;

async function api(params) {
  esperando(true);
  try {
    return SOZINHO ? await apiLocal(params) : await apiDoServidor(params);
  } finally {
    esperando(false);
  }
}

async function apiDoServidor(params) {
  const q = new URLSearchParams(params);
  const res = await fetch(`/api/dramas?${q.toString()}`);
  const corpo = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error((corpo && corpo.erro) || "O servidor não respondeu direito.");
    err.codigo = (corpo && corpo.codigo) || "erro";
    throw err;
  }
  return corpo;
}

/** As mesmas ações de api/dramas.js, feitas aqui dentro. */
async function apiLocal(q) {
  const yt = window.YouTube;
  const chave = window.CHAVES.youtube;

  switch (q.acao) {
    case "canais":
      return { canais: window.CANAIS, nuvem: window.CHAVES.nuvem || null };

    case "canal": {
      const achado = await yt.acharCanal(q.ref, chave);
      if (achado.playlistSolta) {
        return { tipo: "playlist", serie: await yt.umaPlaylist(achado.playlistSolta, chave) };
      }
      return { tipo: "canal", canal: achado };
    }

    case "series":
      return yt.seriesDoCanal(q.canal, chave, q.pagina, q.uploads);

    case "playlist":
      return { serie: await yt.umaPlaylist(q.id, chave) };

    case "episodios":
      return yt.episodiosDaPlaylist(q.playlist, chave, q.pagina);

    default:
      throw new Error("Ação desconhecida.");
  }
}

/* ------------------------------------------------------------------- conta */

/**
 * O que é da pessoa sobe para a conta dela, quando existe uma.
 *
 * Sem conta, nada muda: o app continua guardando no aparelho, como sempre
 * guardou. Com conta, o aparelho continua sendo a cópia rápida e a nuvem
 * vira a cópia que sobrevive à troca de celular.
 *
 * Toda subida é solta de propósito: se a internet cair no meio, a pessoa não
 * pode ficar presa olhando o vídeo parado. O que estava no aparelho sobe
 * junto na próxima vez que ela entrar.
 */
function subirProgresso(visto) {
  if (!Conta.temConta() || !visto) return;
  const eu = Conta.quemEsta();
  if (!eu || !eu.id) return;
  Conta.guardarProgresso(eu.id, visto).catch(() => {});
}

function subirCurtida(video, curtiu) {
  if (!Conta.temConta()) return;
  const eu = Conta.quemEsta();
  if (!eu || !eu.id) return;
  Conta.guardarCurtida(eu.id, video, curtiu).catch(() => {});
}

function subirFavorito(playlist, favoritou) {
  if (!Conta.temConta()) return;
  const eu = Conta.quemEsta();
  if (!eu || !eu.id) return;
  Conta.guardarFavorito(eu.id, playlist, favoritou).catch(() => {});
}

/**
 * Junta o que está no aparelho com o que está na conta, e devolve o resultado
 * para os dois lados.
 *
 * Quem assistiu num aparelho e depois entrou noutro não pode perder nenhum
 * dos dois caminhos. Para cada novela vale o registro mais recente; curtidas
 * e favoritos se somam, porque tirar uma curtida é raro e perder uma é pior.
 */
async function juntarComAConta() {
  const eu = Conta.quemEsta();
  if (!eu || !eu.id) return;

  const naNuvem = await Conta.baixarTudo();

  const daqui = Object.values(estado.progresso).filter((v) => v && v.playlist);
  const juntos = Object.assign({}, naNuvem.progresso);
  const paraSubir = [];

  for (const visto of daqui) {
    const deLa = juntos[visto.playlist];
    if (!deLa || (visto.em || 0) > (deLa.em || 0)) {
      juntos[visto.playlist] = visto;
      paraSubir.push(visto);
    }
  }

  const curtidas = Object.assign({}, naNuvem.curtidas);
  for (const video of Object.keys(estado.curtidas)) {
    if (!curtidas[video]) {
      curtidas[video] = estado.curtidas[video];
      subirCurtida(video, true);
    }
  }

  const favoritos = Array.from(new Set(naNuvem.favoritos.concat(estado.favoritos)));
  for (const playlist of estado.favoritos) {
    if (!naNuvem.favoritos.includes(playlist)) subirFavorito(playlist, true);
  }

  estado.progresso = juntos;
  estado.curtidas = curtidas;
  estado.favoritos = favoritos;
  gravar(GUARDA.progresso, estado.progresso);
  gravar(GUARDA.curtidas, estado.curtidas);
  gravar(GUARDA.favoritos, estado.favoritos);

  for (const visto of paraSubir) subirProgresso(visto);
}

/* ------------------------------------------------------------------ canais */

/**
 * A banca vem do servidor, pronta.
 *
 * Ninguém escolhe canal: quem abre o app encontra as mesmas novelas que todo
 * mundo. A lista mora em api/_lib/canais.js e não gasta cota da API.
 */
async function carregarCanais() {
  const corpo = await api({ acao: "canais" });
  estado.canais = corpo.canais || [];
  return corpo;
}

/* ------------------------------------------------------------------ novelas */

/**
 * Junta as novelas de todos os canais. Guarda o resultado por uma hora: a cota
 * da API é por dia, e reabrir o app não deveria custar nada.
 */
async function carregarSeries(forcar) {
  if (!forcar) {
    const cache = ler(GUARDA.series, null);
    if (cache && Date.now() - cache.em < CACHE_SERIES_MS && cache.series.length) {
      estado.series = cache.series;
      estado.pendentes = cache.pendentes || [];
      return;
    }
  }

  const juntas = [];

  for (const item of estado.canais) {
    if (item.tipo === "playlist") {
      juntas.push({
        playlist: item.playlist,
        titulo: item.nome,
        capa: item.foto,
        episodios: 0,
        canal: item.canal || item.nome,
        canalId: item.playlist,
        descricao: ""
      });
    }
  }

  estado.series = juntas;
  estado.pendentes = estado.canais.filter((c) => c.tipo === "canal").map((c) => ({ canal: c, pagina: "" }));
  await puxarMaisSeries();
}

/**
 * Puxa mais um naco do catálogo de cada canal que ainda tem página por virar.
 *
 * A API devolve no máximo 50 por vez, e um canal de novelinha passa fácil de
 * 300 vídeos. Cada volta traz até PAGINAS_POR_VEZ páginas de cada canal e
 * guarda onde parou, para o botão continuar de lá.
 */
async function puxarMaisSeries() {
  const problemas = [];
  const aindaFaltam = [];

  for (const pendente of estado.pendentes) {
    const item = pendente.canal;
    let pagina = pendente.pagina;

    try {
      for (let volta = 0; volta < PAGINAS_POR_VEZ; volta += 1) {
        // O uploads vai junto: é dele que saem as novelas quando o canal não
        // tem playlist nenhuma e publica cada novela num vídeo só.
        const resposta = await api({
          acao: "series",
          canal: item.id,
          uploads: item.uploads || "",
          pagina: pagina || ""
        });
        for (const serie of resposta.series) estado.series.push(serie);
        pagina = resposta.proxima || "";
        if (!pagina) break;
      }
      if (pagina) aindaFaltam.push({ canal: item, pagina });
    } catch (err) {
      problemas.push(`${item.nome}: ${err.message}`);
      if (err.codigo === "cota" || err.codigo === "sem_chave" || err.codigo === "chave_invalida") {
        // Sem cota ou sem chave não adianta insistir nos outros canais.
        aindaFaltam.push({ canal: item, pagina });
        break;
      }
    }
  }

  estado.pendentes = aindaFaltam;
  if (estado.series.length) {
    gravar(GUARDA.series, { em: Date.now(), series: estado.series, pendentes: estado.pendentes });
  }
  mostrarAviso("aviso-inicio", problemas.join(" · "), problemas.length ? "erro" : null);
}

function seriesNaTela() {
  const busca = simples(estado.busca.trim());
  const filtro = estado.filtro;

  return estado.series.filter((serie) => {
    if (filtro === "favoritos" && !estado.favoritos.includes(serie.playlist)) return false;
    if (filtro.startsWith("cat:") && !categoriasDa(serie).includes(filtro.slice(4))) return false;
    if (filtro.startsWith("canal:") && serie.canalId !== filtro.slice(6)) return false;
    if (busca && !simples(`${serie.titulo} ${serie.canal}`).includes(busca)) return false;
    return true;
  });
}

/* ------------------------------------------------------------------ desenho */

/** O triângulo do play, desenhado à mão para não depender de fonte de ícone. */
function iconePlay() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const caminho = document.createElementNS("http://www.w3.org/2000/svg", "path");
  caminho.setAttribute("d", "M8 5l11 7-11 7z");
  svg.appendChild(caminho);
  return svg;
}

function cartaoDeSerie(serie) {
  const visto = estado.progresso[serie.playlist];
  const marca = marcaDa(serie);
  const umVideoSo = serie.tipo === "video";

  const play = el("span", {
    classe: "cartao-play",
    role: "button",
    tabindex: "0",
    "aria-label": `Tocar ${serie.titulo}`
  });
  play.appendChild(iconePlay());

  // Tocar direto do cartaz: pula a tela da novela e já abre o player.
  const tocarDaqui = (evento) => {
    evento.stopPropagation();
    location.hash = `#/ver/${serie.playlist}/${visto ? visto.indice : 0}`;
  };
  play.addEventListener("click", tocarDaqui);
  play.addEventListener("keydown", (evento) => {
    if (evento.key === "Enter" || evento.key === " ") tocarDaqui(evento);
  });

  const capa = el("div", { classe: "cartao-capa" }, [
    // Sem capa não entra imagem nenhuma: um ícone esticado fica pior do que
    // o fundo liso, e o nome da novela já está impresso em cima.
    serie.capa ? el("img", { src: serie.capa, alt: "", loading: "lazy" }) : null,
    el("span", { classe: "cartao-brilho" }),
    marca ? el("span", { classe: "cartao-marca", texto: marca.texto, "data-cor": marca.cor }) : null,
    // Novela em capítulos mostra quantos; novela de um vídeo só mostra quanto
    // tempo dura, que é a informação que importa antes de começar.
    serie.episodios
      ? el("span", { classe: "cartao-eps", texto: `${serie.episodios} ep.` })
      : serie.segundos
        ? el("span", { classe: "cartao-eps", texto: duracao(serie.segundos) })
        : null,
    el("span", { classe: "cartao-nome", texto: serie.titulo }),
    serie.views ? el("span", { classe: "cartao-views" }, [iconePlay(), emMilhares(serie.views)]) : null,
    play,
    visto && visto.total
      ? el("i", { classe: "cartao-progresso", style: `width:${(fracaoVista(visto) * 100).toFixed(1)}%` })
      : null
  ]);

  // Embaixo do cartaz vai o gênero, não o canal: é o que ajuda a escolher.
  const genero = categoriasDa(serie)[0] || "";
  const cartao = el("button", { classe: "cartao", type: "button", "aria-label": serie.titulo }, [
    capa,
    genero ? el("span", { classe: "cartao-genero", texto: genero }) : null
  ]);
  cartao.addEventListener("click", () => {
    // Novela de um vídeo só não tem lista de episódios para mostrar: o toque
    // no cartaz já começa a novela.
    location.hash = umVideoSo ? `#/ver/${serie.playlist}/0` : `#/serie/${serie.playlist}`;
  });
  return cartao;
}

function desenharFiltros() {
  const node = $("filtros");
  limpar(node);

  const opcoes = [{ valor: "todos", nome: "Todos" }];
  if (estado.favoritos.length) opcoes.push({ valor: "favoritos", nome: "Favoritos" });

  // Só entram as prateleiras que têm novela dentro: categoria vazia é ruído.
  const quantas = new Map();
  for (const serie of estado.series) {
    for (const nome of categoriasDa(serie)) quantas.set(nome, (quantas.get(nome) || 0) + 1);
  }
  for (const cat of CATEGORIAS) {
    if (quantas.get(cat.nome)) opcoes.push({ valor: `cat:${cat.nome}`, nome: cat.nome });
  }

  const canais = estado.canais.filter((c) => c.tipo === "canal");
  if (canais.length > 1) {
    for (const canal of canais) opcoes.push({ valor: `canal:${canal.id}`, nome: canal.nome });
  }

  $("titulo-filtros").hidden = opcoes.length < 2;
  if (opcoes.length < 2) return;

  for (const opcao of opcoes) {
    const botao = el("button", {
      classe: "filtro",
      type: "button",
      texto: opcao.nome,
      "aria-pressed": String(estado.filtro === opcao.valor)
    });
    botao.addEventListener("click", () => {
      estado.filtro = opcao.valor;
      desenharInicio();
    });
    node.appendChild(botao);
  }
}

function desenharContinuar() {
  const trilha = $("trilha-continuar");
  limpar(trilha);

  const vistos = Object.values(estado.progresso)
    .filter((p) => p && p.playlist)
    .sort((a, b) => b.em - a.em)
    .slice(0, 12);

  $("faixa-continuar").hidden = vistos.length === 0;

  for (const visto of vistos) {
    const cartao = el("button", { classe: "cartao", type: "button" }, [
      el("div", { classe: "cartao-capa" }, [
        visto.capa ? el("img", { src: visto.capa, alt: "", loading: "lazy" }) : null,
        el("span", { classe: "cartao-brilho" }),
        // Novela de um vídeo só não tem episódio para anunciar: o que
        // interessa a quem vai voltar é quanto ainda falta.
        el("span", { classe: "cartao-eps", texto: faltaDe(visto) }),
        el("span", { classe: "cartao-nome", texto: visto.serie || visto.titulo }),
        visto.total
          ? el("i", { classe: "cartao-progresso", style: `width:${(fracaoVista(visto) * 100).toFixed(1)}%` })
          : null
      ])
    ]);
    cartao.addEventListener("click", () => {
      location.hash = `#/ver/${visto.playlist}/${visto.indice}`;
    });
    trilha.appendChild(cartao);
  }
}

/**
 * Deixa uma fileira rolar com o mouse: arrastando, e com a roda do mouse.
 *
 * No celular o dedo já rolava, mas no computador a barra está escondida e a
 * roda rola a página, não a fileira — o Top 10 e o "continuar assistindo"
 * ficavam presos no primeiro cartaz. O arrasto só vira arrasto depois de uns
 * poucos pixels, senão um clique no cartaz viraria rolagem e a novela não
 * abriria.
 */
const ARRASTO_MINIMO = 6;

function trilhaArrastavel(trilha) {
  let pegando = false;
  let arrastou = false;
  let xInicial = 0;
  let rolagemInicial = 0;

  trilha.addEventListener("pointerdown", (evento) => {
    if (evento.pointerType === "touch") return; // o dedo já faz isso sozinho
    pegando = true;
    arrastou = false;
    xInicial = evento.clientX;
    rolagemInicial = trilha.scrollLeft;
  });

  trilha.addEventListener("pointermove", (evento) => {
    if (!pegando) return;
    const andou = evento.clientX - xInicial;
    if (!arrastou && Math.abs(andou) < ARRASTO_MINIMO) return;
    arrastou = true;
    trilha.dataset.arrastando = "sim";
    trilha.scrollLeft = rolagemInicial - andou;
  });

  const soltar = () => {
    pegando = false;
    delete trilha.dataset.arrastando;
  };
  trilha.addEventListener("pointerup", soltar);
  trilha.addEventListener("pointercancel", soltar);
  trilha.addEventListener("pointerleave", soltar);

  // Soltar depois de arrastar não pode abrir a novela que estava sob o dedo.
  trilha.addEventListener("click", (evento) => {
    if (!arrastou) return;
    evento.preventDefault();
    evento.stopPropagation();
    arrastou = false;
  }, true);

  // Roda do mouse vertical rola a fileira de lado; quem tem roda horizontal
  // ou trackpad continua usando a dele.
  trilha.addEventListener("wheel", (evento) => {
    if (Math.abs(evento.deltaY) <= Math.abs(evento.deltaX)) return;
    const cabe = trilha.scrollWidth > trilha.clientWidth + 1;
    if (!cabe) return;
    evento.preventDefault();
    trilha.scrollLeft += evento.deltaY;
  }, { passive: false });
}

/**
 * A fileira de "em alta", logo abaixo do Top 10.
 *
 * Começa onde o Top 10 termina: as dez primeiras já estão ali em cima, e
 * repetir as mesmas capas duas vezes seguidas não diz nada a ninguém. O corte
 * é o mesmo da tarja EM ALTA, para a fileira e a tarja contarem a mesma
 * história.
 */
function desenharEmAlta() {
  const trilha = $("trilha-alta");
  limpar(trilha);

  const emAlta = seriesNaTela()
    .filter((s) => s.views && s.views >= estado.limiteEmAlta)
    .sort((a, b) => b.views - a.views)
    .slice(10, 10 + EM_ALTA_NA_FILEIRA);

  $("faixa-alta").hidden = emAlta.length < 3;
  if (emAlta.length < 3) return;

  for (const serie of emAlta) trilha.appendChild(cartaoDeSerie(serie));
}

/**
 * As dez mais vistas, com o número grande atrás do cartaz.
 *
 * Segue o que está na tela: filtrou por canal ou buscou, o top passa a ser o
 * daquele recorte. Um top fixo contradiria a lista logo abaixo dele.
 */
function desenharTop() {
  const trilha = $("trilha-top");
  limpar(trilha);

  const dez = seriesNaTela()
    .filter((s) => s.views)
    .sort((a, b) => b.views - a.views)
    .slice(0, 10);

  $("faixa-top").hidden = dez.length < 3;
  if (dez.length < 3) return;

  dez.forEach((serie, posicao) => {
    const visto = estado.progresso[serie.playlist];
    const umVideoSo = serie.tipo === "video";

    const cartao = el("button", { classe: "top-cartao", type: "button", "aria-label": `${posicao + 1}. ${serie.titulo}` }, [
      el("span", { classe: "top-numero", texto: String(posicao + 1), "aria-hidden": "true" }),
      // Sem o nome sobreposto, que deixaria a fileira ilegível, mas com as
      // visualizações: é o que explica por que a novela está nessa posição.
      el("span", { classe: "top-capa" }, [
        serie.capa ? el("img", { src: serie.capa, alt: "", loading: "lazy" }) : null,
        el("span", { classe: "cartao-brilho" }),
        serie.views ? el("span", { classe: "cartao-views" }, [iconePlay(), emMilhares(serie.views)]) : null,
        visto && visto.total
          ? el("i", { classe: "cartao-progresso", style: `width:${(fracaoVista(visto) * 100).toFixed(1)}%` })
          : null
      ])
    ]);

    cartao.addEventListener("click", () => {
      location.hash = umVideoSo
        ? `#/ver/${serie.playlist}/${visto ? visto.indice : 0}`
        : `#/serie/${serie.playlist}`;
    });

    trilha.appendChild(cartao);
  });
}

/** Onde começa o topo do acervo: daí para cima, a novela leva "EM ALTA". */
function calcularLimiteEmAlta() {
  const vistas = estado.series
    .map((s) => s.views || 0)
    .filter((v) => v > 0)
    .sort((a, b) => a - b);

  if (vistas.length < 10) {
    estado.limiteEmAlta = Infinity;
    return;
  }
  const corte = vistas[Math.floor(vistas.length * EM_ALTA_FATIA)];
  estado.limiteEmAlta = Math.max(corte, EM_ALTA_PISO);
}

function desenharInicio() {
  calcularLimiteEmAlta();
  desenharFiltros();
  desenharContinuar();
  desenharTop();
  desenharEmAlta();

  const grade = $("grade");
  limpar(grade);

  const lista = seriesNaTela();
  $("titulo-grade").textContent = estado.busca
    ? `Resultados (${lista.length})`
    : `Novelas (${lista.length})`;

  for (const serie of lista) grade.appendChild(cartaoDeSerie(serie));

  // Canal grande não cabe numa varredura só: o botão continua de onde parou.
  $("botao-mais-series").hidden = estado.pendentes.length === 0;

  if (!lista.length) {
    mostrarAviso(
      "aviso-inicio",
      estado.busca
        ? "Nenhuma novela com esse nome na banca."
        : "Nenhuma novela ainda. Tente de novo daqui a pouco."
    );
  }
}

function desenharSerie() {
  const atual = estado.serieAtual;
  if (!atual) return;
  const { serie, episodios } = atual;

  $("serie-fundo").src = serie.capa || "";
  $("serie-cartaz").src = serie.capa || "assets/icon-512.png";
  $("serie-cartaz").alt = serie.titulo;
  $("serie-titulo").textContent = serie.titulo;

  // Novela de um vídeo só se mede em minutos, não em episódios.
  const umVideoSo = serie.tipo === "video" || episodios.length === 1;
  const total = serie.episodios || episodios.length;
  const medida = umVideoSo
    ? duracao(serie.segundos || (episodios[0] && episodios[0].segundos))
    : total
      ? `${total} episódios`
      : "";
  $("serie-meta").textContent = [serie.canal, medida].filter(Boolean).join(" · ");

  const descricao = $("serie-descricao");
  descricao.textContent = serie.descricao || "";
  descricao.removeAttribute("data-aberta");

  const favorito = estado.favoritos.includes(serie.playlist);
  const botaoFav = $("botao-favorito");
  botaoFav.textContent = favorito ? "Favoritada" : "Favoritar";
  botaoFav.setAttribute("aria-pressed", String(favorito));

  const visto = estado.progresso[serie.playlist];
  $("botao-assistir").textContent = visto && !umVideoSo ? `Continuar do ep. ${visto.indice + 1}` : "Assistir";

  const lista = $("episodios");
  limpar(lista);

  episodios.forEach((ep, indice) => {
    const botao = el("button", { classe: "episodio", type: "button" }, [
      el("div", { classe: "episodio-capa" }, [
        el("img", { src: ep.capa || "", alt: "", loading: "lazy" }),
        ep.segundos ? el("span", { classe: "episodio-duracao", texto: duracao(ep.segundos) }) : null
      ]),
      el("div", { classe: "episodio-texto" }, [
        el("span", { classe: "episodio-numero", texto: `Episódio ${indice + 1}` }),
        el("span", { classe: "episodio-titulo", texto: ep.titulo })
      ])
    ]);
    if (visto && visto.indice === indice) botao.setAttribute("aria-current", "true");
    botao.addEventListener("click", () => {
      location.hash = `#/ver/${serie.playlist}/${indice}`;
    });
    lista.appendChild(el("li", null, botao));
  });

  $("botao-mais-episodios").hidden = !atual.proxima;
}

/** A tela da conta muda de cara conforme a pessoa esteja dentro ou fora. */
function desenharConta() {
  const dentro = Conta.temConta();
  $("conta-dentro").hidden = !dentro;
  $("conta-fora").hidden = dentro;
  mostrarAviso("aviso-conta", "");

  if (!dentro) {
    pintarModoDaConta();
    return;
  }

  const eu = Conta.quemEsta();
  $("conta-email-dentro").textContent = (eu && eu.email) || "";

  const assistindo = Object.keys(estado.progresso).length;
  const curtidas = Object.keys(estado.curtidas).length;
  $("conta-numeros").textContent = [
    `${assistindo} ${assistindo === 1 ? "novela começada" : "novelas começadas"}`,
    `${curtidas} ${curtidas === 1 ? "curtida" : "curtidas"}`,
    `${estado.favoritos.length} ${estado.favoritos.length === 1 ? "favorito" : "favoritos"}`
  ].join(" · ");
}

/** Entrar e criar conta usam os mesmos dois campos: só muda o que dizem. */
function pintarModoDaConta() {
  const criando = estado.criandoConta;
  $("conta-titulo").textContent = criando ? "Criar sua conta" : "Entrar na sua conta";
  $("botao-entrar").textContent = criando ? "Criar conta" : "Entrar";
  $("conta-pergunta").textContent = criando ? "Já tem conta?" : "Ainda não tem conta?";
  $("botao-trocar-modo").textContent = criando ? "Entrar" : "Criar uma";
  $("conta-senha").setAttribute("autocomplete", criando ? "new-password" : "current-password");
}

/** A bolinha verde no boneco do topo: entrou. */
function pintarBotaoDaConta() {
  $("botao-conta").hidden = !Conta.contaOferecida();
  $("topo-ponto").hidden = !Conta.temConta();
}

/* ------------------------------------------------------------------ player */

let apiDoPlayer = null;

/** Carrega a IFrame Player API uma vez só. */
function carregarApiDoPlayer() {
  if (apiDoPlayer) return apiDoPlayer;
  apiDoPlayer = new Promise((pronto) => {
    if (window.YT && window.YT.Player) {
      pronto(window.YT);
      return;
    }
    window.onYouTubeIframeAPIReady = () => pronto(window.YT);
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(script);
  });
  return apiDoPlayer;
}

/**
 * Desenha o coração: o número que veio do YouTube mais a curtida desta pessoa.
 *
 * A curtida é nossa e fica no aparelho. Mandar a curtida para o YouTube
 * exigiria o login da conta Google de cada um, e o app não pede isso a
 * ninguém: aqui o coração conta para quem está assistindo.
 */
function pintarCurtida(pulando) {
  const atual = estado.curtindo;
  const lado = $("player-lado-curtidas");
  if (!atual) {
    lado.hidden = true;
    return;
  }

  const meu = !!estado.curtidas[atual.video];
  lado.hidden = false;
  lado.dataset.curtido = meu ? "sim" : "nao";
  lado.setAttribute("aria-pressed", meu ? "true" : "false");
  lado.setAttribute("aria-label", meu ? "Descurtir" : "Curtir");
  $("player-curtidas").textContent = emMilhares(atual.base + (meu ? 1 : 0));

  if (!pulando) return;
  // O pulinho só acontece quando a pessoa toca: redesenhar não pula.
  lado.dataset.pulo = "sim";
  setTimeout(() => delete lado.dataset.pulo, 320);
}

/** Liga e desliga a curtida do vídeo que está tocando. */
function curtir() {
  const atual = estado.curtindo;
  if (!atual) return;

  if (estado.curtidas[atual.video]) delete estado.curtidas[atual.video];
  else estado.curtidas[atual.video] = Date.now();

  gravar(GUARDA.curtidas, estado.curtidas);
  subirCurtida(atual.video, !!estado.curtidas[atual.video]);
  pintarCurtida(true);
  mostrarControles();
}

/**
 * Desliga a legenda do YouTube, que vem ligada quando a pessoa deixou isso
 * marcado na conta dela. cc_load_policy sozinho não basta: o módulo precisa
 * ser descarregado depois que o player carrega cada vídeo.
 */
function desligarLegenda(p) {
  if (!p || !p.unloadModule) return;
  for (const modulo of ["captions", "cc"]) {
    try {
      p.unloadModule(modulo);
    } catch (e) {
      /* o módulo pode nem estar carregado: tudo bem */
    }
  }
}

async function tocar(playlistId, indice) {
  const atual = estado.serieAtual;
  if (!atual || atual.serie.playlist !== playlistId) return;

  const ep = atual.episodios[indice];
  if (!ep) return;

  estado.tocando = { playlist: playlistId, indice };

  const umVideoSo = atual.episodios.length === 1;

  $("player-titulo").textContent = ep.titulo;
  $("player-serie").textContent = umVideoSo
    ? atual.serie.canal || ""
    : `${atual.serie.titulo} · Ep. ${indice + 1}`;

  // A ficha: quantos viram, quantos curtiram e do que se trata.
  const views = ep.views || atual.serie.views;
  const curtidas = ep.curtidas || atual.serie.curtidas;
  // O ícone já diz o que é o número, então aqui só vai o número.
  $("player-views").textContent = views ? emMilhares(views) : "";
  $("player-lado-views").hidden = !views;

  estado.curtindo = { video: ep.video, base: curtidas || 0 };
  pintarCurtida();

  $("player-contador").textContent = umVideoSo ? "" : `${indice + 1} de ${atual.episodios.length}`;
  $("player-navegacao").hidden = umVideoSo;
  document.body.dataset.navegacao = umVideoSo ? "nao" : "sim";

  // O ponto salvo tem de ser lido antes de o registro ser reescrito, senão
  // abrir a novela apaga justamente o que se quer retomar.
  const salvo = estado.progresso[playlistId];
  const retomarDe =
    salvo && salvo.video === ep.video && salvo.segundos > RETOMAR_DEPOIS_S ? Math.floor(salvo.segundos) : 0;

  // A barra já nasce no ponto de onde a novela vai voltar, em vez de piscar
  // no zero antes de o player se situar.
  const totalDoEp = ep.segundos || (salvo && salvo.duracao) || 0;
  const fracaoInicial = totalDoEp ? Math.min(1, retomarDe / totalDoEp) : 0;
  $("player-linha").value = String(Math.round(fracaoInicial * 1000));
  $("player-linha").style.setProperty("--andado", `${(fracaoInicial * 100).toFixed(2)}%`);
  $("player-agora").textContent = duracao(retomarDe);
  $("player-total").textContent = duracao(totalDoEp) || "0:00";
  mostrarControles();
  $("botao-anterior").disabled = indice === 0;
  $("botao-proximo").disabled = indice >= atual.episodios.length - 1;

  estado.progresso[playlistId] = {
    playlist: playlistId,
    serie: atual.serie.titulo,
    titulo: ep.titulo,
    capa: atual.serie.capa || ep.capa,
    indice,
    total: atual.episodios.length,
    video: ep.video,
    segundos: retomarDe,
    duracao: (salvo && salvo.duracao) || ep.segundos || 0,
    em: Date.now()
  };
  gravar(GUARDA.progresso, estado.progresso);

  const YT = await carregarApiDoPlayer();

  // startSeconds no próprio carregamento: a novela já abre no ponto, sem
  // começar do zero e dar um pulo na frente da pessoa.
  if (estado.player && estado.player.loadVideoById) {
    estado.player.loadVideoById({ videoId: ep.video, startSeconds: retomarDe });
    desligarLegenda(estado.player);
    return;
  }

  estado.player = new YT.Player("player-alvo", {
    videoId: ep.video,
    playerVars: {
      autoplay: 1,
      start: retomarDe,
      playsinline: 1,
      rel: 0,
      // Sem a barra do YouTube: quem comanda são os controles do app.
      controls: 0,
      // Sem as anotações e cartões que o canal põe por cima do vídeo.
      iv_load_policy: 3,
      disablekb: 1,
      // Sem legenda: nem a do canal, nem a automática.
      cc_load_policy: 0,
      origin: location.origin
    },
    events: {
      onReady: (evento) => {
        desligarLegenda(evento.target);
        pintarTempos();
        mostrarControles();
      },
      onApiChange: (evento) => desligarLegenda(evento.target),
      onStateChange: (evento) => aoMudarOEstado(evento, YT),
      onError: () => {
        mostrarAviso("aviso-serie", "Esse episódio não pode ser tocado fora do YouTube.", "erro");
      }
    }
  });
}

/* ------------------------------------------------- controles do app */

function aoMudarOEstado(evento, YT) {
  const tocando = evento.data === YT.PlayerState.PLAYING;
  const botao = $("botao-play");
  botao.dataset.estado = tocando ? "tocando" : "parado";
  botao.setAttribute("aria-label", tocando ? "Pausar" : "Tocar");
  botao.querySelector("path").setAttribute("d", tocando ? "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" : "M8 5l11 7-11 7z");

  if (tocando) {
    // O módulo de legenda só existe depois que o vídeo começa a correr.
    desligarLegenda(estado.player);
    ligarRelogio();
    esconderControlesDepois();
  } else {
    anotarPosicao();
    pararRelogio();
    mostrarControles(true);
  }

  if (evento.data === YT.PlayerState.ENDED) {
    anotarPosicao();
    pararRelogio();
    const atual = estado.serieAtual;
    const temProximo = atual && estado.tocando && estado.tocando.indice < atual.episodios.length - 1;
    // Sair na hora evita a grade de "Mais vídeos" do YouTube, que aparece
    // assim que o vídeo termina e que não dá para desligar.
    if (temProximo) irPara(1);
    else location.hash = atual && atual.serie.tipo !== "video" ? `#/serie/${atual.serie.playlist}` : "#/";
  }
}

function relogioDoVideo() {
  const p = estado.player;
  if (!p || !p.getDuration) return null;
  const total = p.getDuration() || 0;
  const agora = p.getCurrentTime() || 0;
  return { total, agora };
}

function pintarTempos() {
  if (estado.arrastando) return;
  const t = relogioDoVideo();
  if (!t || !t.total) return;

  const fracao = Math.min(1, t.agora / t.total);
  const linha = $("player-linha");
  linha.value = String(Math.round(fracao * 1000));
  linha.style.setProperty("--andado", `${(fracao * 100).toFixed(2)}%`);
  $("player-agora").textContent = duracao(Math.floor(t.agora));
  $("player-total").textContent = duracao(Math.floor(t.total));
}

/**
 * Anota onde a novela está, para voltar daqui quando a pessoa abrir de novo.
 *
 * Essas novelas passam de uma hora e meia: recomeçar do zero depois de vinte
 * minutos assistidos seria perder a noite toda. Perto do fim o ponto zera,
 * porque voltar nos créditos não serve a ninguém.
 */
function anotarPosicao() {
  const tocandoAgora = estado.tocando;
  const t = relogioDoVideo();
  if (!tocandoAgora || !t || !t.total) return;

  const visto = estado.progresso[tocandoAgora.playlist];
  if (!visto) return;

  const acabando = t.total - t.agora < PERTO_DO_FIM_S;
  visto.segundos = acabando ? 0 : Math.floor(t.agora);
  visto.duracao = Math.floor(t.total);
  visto.em = Date.now();
  gravar(GUARDA.progresso, estado.progresso);
  subirProgresso(visto);
}

/** O que o cartaz de "continuar assistindo" anuncia: o que falta, ou o episódio. */
function faltaDe(visto) {
  const umVideoSo = visto.total === 1;
  if (!umVideoSo) return `Ep. ${visto.indice + 1}`;
  const falta = (visto.duracao || 0) - (visto.segundos || 0);
  return visto.segundos && falta > 0 ? `faltam ${duracao(falta)}` : "do começo";
}

/** Quanto da novela inteira já foi vista, de 0 a 1. */
function fracaoVista(visto) {
  if (!visto || !visto.total) return 0;
  const dentroDoEpisodio = visto.duracao ? Math.min(1, (visto.segundos || 0) / visto.duracao) : 0;
  return Math.min(1, ((visto.indice || 0) + dentroDoEpisodio) / visto.total);
}

function ligarRelogio() {
  pararRelogio();
  estado.relogio = setInterval(pintarTempos, 300);
  estado.anotador = setInterval(anotarPosicao, ANOTAR_CADA_MS);
}

function pararRelogio() {
  if (estado.relogio) clearInterval(estado.relogio);
  if (estado.anotador) clearInterval(estado.anotador);
  estado.relogio = null;
  estado.anotador = null;
}

/** Mostra os controles; fixo quando pausado, sumindo sozinho quando toca. */
function mostrarControles(fixo) {
  $("player-controles").removeAttribute("data-escondido");
  $("player-barra").removeAttribute("data-escondido");
  clearTimeout(estado.sumir);
  if (!fixo) esconderControlesDepois();
}

function esconderControlesDepois() {
  clearTimeout(estado.sumir);
  estado.sumir = setTimeout(() => {
    const p = estado.player;
    if (p && p.getPlayerState && p.getPlayerState() === 1) {
      $("player-controles").dataset.escondido = "sim";
      $("player-barra").dataset.escondido = "sim";
    }
  }, 3200);
}

function alternarPlay() {
  const p = estado.player;
  if (!p || !p.getPlayerState) return;
  if (p.getPlayerState() === 1) p.pauseVideo();
  else p.playVideo();
}

function pular(segundos) {
  const t = relogioDoVideo();
  if (!t) return;
  estado.player.seekTo(Math.max(0, Math.min(t.total, t.agora + segundos)), true);
  pintarTempos();
  mostrarControles();
}

function irPara(passo) {
  if (!estado.tocando) return;
  const proximo = estado.tocando.indice + passo;
  const atual = estado.serieAtual;
  if (!atual || proximo < 0 || proximo >= atual.episodios.length) return;
  location.hash = `#/ver/${estado.tocando.playlist}/${proximo}`;
}

function pararPlayer() {
  anotarPosicao();
  pararRelogio();
  clearTimeout(estado.sumir);
  if (estado.player && estado.player.stopVideo) {
    try {
      estado.player.stopVideo();
    } catch (e) {
      /* o player já pode ter ido embora */
    }
  }
}

/* ------------------------------------------------------------------- rotas */

function mostrarTela(nome) {
  const telas = {
    inicio: "tela-inicio",
    serie: "tela-serie",
    player: "tela-player",
    conta: "tela-conta"
  };
  for (const [chave, id] of Object.entries(telas)) $(id).hidden = chave !== nome;
  document.body.dataset.tela = nome;
  if (nome !== "player") pararPlayer();
  if (nome !== "player") window.scrollTo(0, 0);
}

/** Garante que os episódios daquela novela estão na mão. */
async function abrirSerie(playlistId) {
  if (estado.serieAtual && estado.serieAtual.serie.playlist === playlistId) return;

  // Novela de um vídeo só: a fila tem um item, e ele já está no catálogo.
  if (playlistId.startsWith("vid:")) {
    const video = playlistId.slice(4);
    const achada = estado.series.find((s) => s.playlist === playlistId);
    const serieDeUm = achada || {
      playlist: playlistId,
      tipo: "video",
      video,
      titulo: "Novela",
      capa: `https://i.ytimg.com/vi/${video}/hqdefault.jpg`,
      canal: "",
      descricao: ""
    };
    estado.serieAtual = {
      serie: serieDeUm,
      episodios: [
        {
          video,
          titulo: serieDeUm.titulo,
          descricao: serieDeUm.descricao || "",
          capa: serieDeUm.capa,
          segundos: serieDeUm.segundos || 0,
          views: serieDeUm.views || 0,
          curtidas: serieDeUm.curtidas || 0,
          posicao: 0
        }
      ],
      proxima: null
    };
    return;
  }

  let serie = estado.series.find((s) => s.playlist === playlistId);
  if (!serie) {
    const resposta = await api({ acao: "playlist", id: playlistId });
    serie = resposta.serie;
  }

  const resposta = await api({ acao: "episodios", playlist: playlistId });
  estado.serieAtual = { serie, episodios: resposta.episodios, proxima: resposta.proxima };
}

async function aplicarRota() {
  const partes = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  mostrarAviso("aviso-serie", "");

  try {
    if (partes[0] === "conta") {
      desenharConta();
      mostrarTela("conta");
      return;
    }

    // Link direto para uma novela precisa do catálogo na mão, senão o título
    // e a capa chegam vazios.
    if (partes.length && !estado.series.length) await carregarSeries(false);

    if (partes[0] === "serie" && partes[1]) {
      await abrirSerie(partes[1]);
      desenharSerie();
      mostrarTela("serie");
      return;
    }

    if (partes[0] === "ver" && partes[1]) {
      await abrirSerie(partes[1]);
      desenharSerie();
      mostrarTela("player");
      await tocar(partes[1], Number(partes[2] || 0));
      return;
    }

    if (!estado.series.length) await carregarSeries(false);
    desenharInicio();
    mostrarTela("inicio");
  } catch (err) {
    mostrarTela(partes.length ? "serie" : "inicio");
    mostrarAviso(partes.length ? "aviso-serie" : "aviso-inicio", err.message, "erro");
  }
}

/* ------------------------------------------------------------------ ligação */

function ligarEventos() {
  // O nome do app é o caminho de volta: não há botão de voltar.
  $("marca").addEventListener("click", () => {
    location.hash = "#/";
  });

  let relogioDaBusca = null;
  $("campo-busca").addEventListener("input", (evento) => {
    estado.busca = evento.target.value;
    clearTimeout(relogioDaBusca);
    relogioDaBusca = setTimeout(() => {
      if (document.body.dataset.tela !== "inicio") location.hash = "#/";
      else desenharInicio();
    }, 180);
  });

  // Novela
  $("botao-assistir").addEventListener("click", () => {
    const atual = estado.serieAtual;
    if (!atual) return;
    const visto = estado.progresso[atual.serie.playlist];
    location.hash = `#/ver/${atual.serie.playlist}/${visto ? visto.indice : 0}`;
  });

  $("botao-favorito").addEventListener("click", () => {
    const atual = estado.serieAtual;
    if (!atual) return;
    const id = atual.serie.playlist;
    estado.favoritos = estado.favoritos.includes(id)
      ? estado.favoritos.filter((x) => x !== id)
      : estado.favoritos.concat(id);
    gravar(GUARDA.favoritos, estado.favoritos);
    subirFavorito(id, estado.favoritos.includes(id));
    desenharSerie();
  });

  $("serie-descricao").addEventListener("click", (evento) => {
    const node = evento.currentTarget;
    if (node.dataset.aberta === "sim") node.removeAttribute("data-aberta");
    else node.dataset.aberta = "sim";
  });

  $("botao-mais-series").addEventListener("click", async () => {
    const botao = $("botao-mais-series");
    botao.disabled = true;
    botao.textContent = "Carregando...";
    try {
      await puxarMaisSeries();
      desenharInicio();
    } finally {
      botao.disabled = false;
      botao.textContent = "Carregar mais";
    }
  });

  $("botao-mais-episodios").addEventListener("click", async () => {
    const atual = estado.serieAtual;
    if (!atual || !atual.proxima) return;
    try {
      const resposta = await api({ acao: "episodios", playlist: atual.serie.playlist, pagina: atual.proxima });
      atual.episodios = atual.episodios.concat(resposta.episodios);
      atual.proxima = resposta.proxima;
      desenharSerie();
    } catch (err) {
      mostrarAviso("aviso-serie", err.message, "erro");
    }
  });

  // Controles do player
  // Tocar na tela só mostra e esconde os controles: nunca pausa.
  //
  // O player embutido se identifica quando o vídeo está pausado — foto do
  // canal, compartilhar, logo — e isso não dá para desligar nem cobrir, sob
  // pena de perder a chave da API. Então a pausa fica só no nosso botão, e
  // ninguém cai nessa tela por um toque sem querer.
  $("player-toque").addEventListener("click", () => {
    const escondidos = $("player-controles").dataset.escondido === "sim";
    if (escondidos) mostrarControles();
    else {
      $("player-controles").dataset.escondido = "sim";
      $("player-barra").dataset.escondido = "sim";
    }
  });

  $("botao-play").addEventListener("click", alternarPlay);

  $("player-lado-curtidas").addEventListener("click", curtir);

  $("botao-voltar10").addEventListener("click", () => pular(-10));
  $("botao-frente10").addEventListener("click", () => pular(10));

  const linha = $("player-linha");
  const pegarBarra = () => {
    estado.arrastando = true;
    clearTimeout(estado.sumir);
  };
  linha.addEventListener("pointerdown", pegarBarra);
  linha.addEventListener("keydown", pegarBarra);

  // Enquanto arrasta, só o relógio escrito muda: o vídeo não pula a cada pixel.
  linha.addEventListener("input", () => {
    const t = relogioDoVideo();
    if (!t || !t.total) return;
    const fracao = Number(linha.value) / 1000;
    linha.style.setProperty("--andado", `${(fracao * 100).toFixed(2)}%`);
    $("player-agora").textContent = duracao(Math.floor(fracao * t.total));
  });

  linha.addEventListener("change", () => {
    const t = relogioDoVideo();
    estado.arrastando = false;
    if (!t || !t.total) return;
    estado.player.seekTo((Number(linha.value) / 1000) * t.total, true);
    mostrarControles();
  });

  // Player
  $("botao-fechar-player").addEventListener("click", () => {
    const atual = estado.serieAtual;
    location.hash = atual ? `#/serie/${atual.serie.playlist}` : "#/";
  });
  $("botao-anterior").addEventListener("click", () => irPara(-1));
  $("botao-proximo").addEventListener("click", () => irPara(1));

  for (const id of ["trilha-continuar", "trilha-top", "trilha-alta", "filtros"]) trilhaArrastavel($(id));

  // Conta
  $("botao-conta").addEventListener("click", () => {
    location.hash = "#/conta";
  });

  $("botao-trocar-modo").addEventListener("click", () => {
    estado.criandoConta = !estado.criandoConta;
    mostrarAviso("aviso-conta", "");
    pintarModoDaConta();
  });

  $("conta-form").addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const email = $("conta-email").value.trim();
    const senha = $("conta-senha").value;
    if (!email || !senha) return;

    const botao = $("botao-entrar");
    botao.disabled = true;
    mostrarAviso("aviso-conta", estado.criandoConta ? "Criando..." : "Entrando...");

    try {
      if (estado.criandoConta) {
        const { precisaConfirmar } = await Conta.criarConta(email, senha);
        if (precisaConfirmar) {
          mostrarAviso("aviso-conta", "Conta criada. Confirme pelo link que chegou no seu e-mail e volte aqui para entrar.");
          estado.criandoConta = false;
          pintarModoDaConta();
          return;
        }
      } else {
        await Conta.entrar(email, senha);
      }

      // A senha não fica no campo depois de usada.
      $("conta-senha").value = "";
      await juntarComAConta();
      desenharConta();
      pintarBotaoDaConta();
      mostrarAviso("aviso-conta", "");
      location.hash = "#/";
    } catch (err) {
      mostrarAviso("aviso-conta", err.message, "erro");
    } finally {
      botao.disabled = false;
    }
  });

  $("botao-sair").addEventListener("click", async () => {
    await Conta.sair();
    pintarBotaoDaConta();
    desenharConta();
    location.hash = "#/";
  });

  window.addEventListener("hashchange", aplicarRota);

  // Fechar a aba ou trocar de app não pode custar o que já foi assistido:
  // o intervalo de 5s deixaria um pedaço de fora.
  window.addEventListener("pagehide", anotarPosicao);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") anotarPosicao();
  });

  document.addEventListener("keydown", (evento) => {
    if (document.body.dataset.tela !== "player") return;
    if (evento.target === $("player-linha")) return; // a barra tem as teclas dela
    if (evento.key === "Escape") $("botao-fechar-player").click();
    if (evento.key === " " || evento.key === "k") {
      evento.preventDefault();
      alternarPlay();
    }
    if (evento.key === "ArrowRight") pular(10);
    if (evento.key === "ArrowLeft") pular(-10);
    if (evento.key === "PageDown") irPara(1);
    if (evento.key === "PageUp") irPara(-1);
  });
}

function registrarServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  if (location.protocol !== "https:" && location.hostname !== "localhost") return;
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

/**
 * Arranque: a banca vem do servidor antes de qualquer tela, senão a rota não
 * tem de onde tirar as novelas.
 */
(async function comecar() {
  carregarEstado();
  ligarEventos();
  registrarServiceWorker();

  try {
    const corpo = await carregarCanais();
    Conta.ligarConta(corpo.nuvem);
    pintarBotaoDaConta();

    // Já tinha sessão guardada: a conta volta sozinha, sem pedir senha de novo.
    if (Conta.temConta()) {
      try {
        await juntarComAConta();
      } catch (e) {
        /* sem internet para a conta: o aparelho basta por enquanto */
      }
      pintarBotaoDaConta();
    }
  } catch (err) {
    mostrarTela("inicio");
    mostrarAviso("aviso-inicio", "Não consegui falar com o servidor. Tente de novo daqui a pouco.", "erro");
    return;
  }

  aplicarRota();
})();
