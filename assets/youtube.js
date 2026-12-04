"use strict";

/**
 * Ponte com a YouTube Data API v3.
 *
 * Aqui não se hospeda nem se baixa vídeo nenhum: a API devolve o que é público
 * e oficial — título, capa em alta e o ID do vídeo — e quem toca é o player
 * embutido do próprio YouTube. É o uso previsto nos termos, e a monetização
 * continua com o canal.
 *
 * Este arquivo roda nos dois lados: no servidor, onde a chave fica na
 * variável de ambiente YOUTUBE_API_KEY e nunca chega ao navegador; e dentro
 * do app Android, que não tem servidor nenhum atrás dele e leva a chave
 * consigo. Só usa fetch e AbortController, que existem nos dois lugares.
 */

const API = "https://www.googleapis.com/youtube/v3";
const TIMEOUT_MS = 10000;

// A cota diária é de 10.000 unidades, e cada lista custa 1. Guardar a resposta
// por 15 minutos é o que faz o app aguentar muita gente sem estourar a cota.
const CACHE_MS = 15 * 60 * 1000;
const CACHE_MAX = 300;

// A partir de 20 minutos, um vídeo não é capítulo de novela: é a novela
// inteira. É a linha que separa os dois feitios de canal.
const NOVELA_INTEIRA_S = 20 * 60;

const cache = new Map();

function lerCache(chaveCache) {
  const item = cache.get(chaveCache);
  if (!item) return null;
  if (Date.now() - item.em > CACHE_MS) {
    cache.delete(chaveCache);
    return null;
  }
  return item.corpo;
}

function gravarCache(chaveCache, corpo) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(chaveCache, { em: Date.now(), corpo });
}

function falha(status, mensagem, codigo) {
  const err = new Error(mensagem);
  err.status = status;
  err.codigo = codigo || "erro";
  return err;
}

/** Uma chamada à API, com cache e com os erros já traduzidos. */
async function pedir(recurso, params, chave) {
  const chaveCache = `${recurso}?${new URLSearchParams(params).toString()}`;
  const guardado = lerCache(chaveCache);
  if (guardado) return guardado;

  const q = new URLSearchParams({ ...params, key: chave });
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), TIMEOUT_MS);

  let res;
  try {
    res = await fetch(`${API}/${recurso}?${q.toString()}`, { signal: controle.signal });
  } catch (err) {
    throw falha(504, "O YouTube não respondeu a tempo. Tente de novo.", "timeout");
  } finally {
    clearTimeout(relogio);
  }

  const corpo = await res.json().catch(() => null);

  if (!res.ok) {
    const motivo =
      (corpo && corpo.error && corpo.error.errors && corpo.error.errors[0] && corpo.error.errors[0].reason) || "";
    if (motivo === "quotaExceeded" || motivo === "dailyLimitExceeded") {
      throw falha(429, "A cota diária da API do YouTube acabou. Ela zera à meia-noite no Pacífico.", "cota");
    }
    if (motivo === "keyInvalid") {
      throw falha(400, "A chave da API foi recusada. Confira se você copiou ela inteira.", "chave_invalida");
    }
    if (res.status === 403) {
      throw falha(403, "A chave existe mas não tem permissão: ative a YouTube Data API v3 nela.", "chave_sem_permissao");
    }
    throw falha(res.status, (corpo && corpo.error && corpo.error.message) || "O YouTube recusou o pedido.", "api");
  }

  gravarCache(chaveCache, corpo);
  return corpo;
}

/** A maior capa que o vídeo ou a playlist tiver. */
function melhorCapa(thumbs) {
  if (!thumbs) return null;
  const ordem = ["maxres", "standard", "high", "medium", "default"];
  for (const nome of ordem) {
    if (thumbs[nome] && thumbs[nome].url) return thumbs[nome].url;
  }
  return null;
}

/** PT4M13S -> 253 */
function duracaoEmSegundos(iso) {
  if (!iso) return 0;
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!m) return 0;
  return Number(m[1] || 0) * 86400 + Number(m[2] || 0) * 3600 + Number(m[3] || 0) * 60 + Number(m[4] || 0);
}

/**
 * Entende o que a pessoa colou: link do canal, @arroba, ID UC..., link de
 * playlist ou o ID da playlist solto.
 */
function entenderReferencia(bruto) {
  const texto = String(bruto || "").trim();
  if (!texto) return null;

  if (/^https?:\/\//i.test(texto) || /^(www\.)?youtube\.com/i.test(texto) || /^youtu\.be/i.test(texto)) {
    let url;
    try {
      url = new URL(texto.startsWith("http") ? texto : `https://${texto}`);
    } catch (e) {
      return null;
    }
    // O v= manda sobre o list=: colar o endereço de um vídeo que por acaso
    // está numa playlist quer dizer aquele vídeo, não a playlist inteira.
    const video = url.searchParams.get("v");
    if (video) return { tipo: "video", valor: video };
    if (/youtu\.be$/i.test(url.hostname)) {
      const curto = url.pathname.split("/").filter(Boolean)[0];
      if (curto) return { tipo: "video", valor: curto };
    }
    const lista = url.searchParams.get("list");
    if (lista) return { tipo: "playlist", valor: lista };

    const partes = url.pathname.split("/").filter(Boolean);
    for (let i = 0; i < partes.length; i += 1) {
      const parte = partes[i];
      if (parte === "shorts" && partes[i + 1]) return { tipo: "video", valor: partes[i + 1] };
      if (parte.startsWith("@")) return { tipo: "arroba", valor: parte };
      if (parte === "channel" && partes[i + 1]) return { tipo: "id", valor: partes[i + 1] };
      if ((parte === "user" || parte === "c") && partes[i + 1]) return { tipo: "usuario", valor: partes[i + 1] };
    }
    return null;
  }

  if (texto.startsWith("@")) return { tipo: "arroba", valor: texto };
  if (/^UC[\w-]{20,}$/.test(texto)) return { tipo: "id", valor: texto };
  if (/^(PL|UU|OL|RD)[\w-]{10,}$/.test(texto)) return { tipo: "playlist", valor: texto };
  // Um id de vídeo são onze caracteres, e não se parece com nome de canal.
  if (/^[\w-]{11}$/.test(texto)) return { tipo: "video", valor: texto };
  return { tipo: "arroba", valor: `@${texto}` };
}

/** Do que a pessoa colou até o canal de verdade, com a pasta de uploads. */
async function acharCanal(bruto, chave) {
  const ref = entenderReferencia(bruto);
  if (!ref) throw falha(400, "Não reconheci esse link. Cole o endereço do canal ou da playlist.", "ref_invalida");
  if (ref.tipo === "playlist") return { playlistSolta: ref.valor };

  const params = { part: "snippet,contentDetails,statistics" };
  if (ref.tipo === "id") params.id = ref.valor;
  else if (ref.tipo === "arroba") params.forHandle = ref.valor;
  else params.forUsername = ref.valor;

  const corpo = await pedir("channels", params, chave);
  const canal = corpo.items && corpo.items[0];
  if (!canal) throw falha(404, "Não achei esse canal no YouTube. Confira o endereço.", "canal_nao_achado");

  return {
    id: canal.id,
    nome: canal.snippet.title,
    descricao: canal.snippet.description || "",
    foto: melhorCapa(canal.snippet.thumbnails),
    uploads: canal.contentDetails.relatedPlaylists.uploads,
    inscritos: (canal.statistics && canal.statistics.subscriberCount) || null
  };
}

/**
 * Um vídeo solto, para entrar na banca sem o canal dele.
 *
 * É a mesma informação que o app usa para qualquer novela de vídeo único:
 * título, capa, duração e quantos viram. O que muda é a origem — aqui não
 * se varre canal nenhum, pergunta-se por aquele vídeo e pronto.
 */
async function umVideo(id, chave) {
  const corpo = await pedir("videos", { part: "snippet,contentDetails,statistics", id }, chave);
  const video = corpo.items && corpo.items[0];
  if (!video) throw falha(404, "Não achei esse vídeo no YouTube. Confira o endereço.", "video_nao_achado");

  const e = video.statistics || {};
  return {
    video: id,
    titulo: video.snippet.title,
    descricao: video.snippet.description || "",
    capa: melhorCapa(video.snippet.thumbnails),
    canal: video.snippet.channelTitle || "",
    canalId: video.snippet.channelId || "",
    publicado: video.snippet.publishedAt,
    segundos: duracaoEmSegundos(video.contentDetails.duration),
    views: Number(e.viewCount || 0),
    curtidas: Number(e.likeCount || 0)
  };
}

/**
 * Quantos vídeos cada canal tem, e quantos inscritos.
 *
 * Uma chamada só responde por até cinquenta canais e custa uma unidade de
 * cota — o mesmo que perguntar por um. É o número que o YouTube mantém, não
 * uma contagem nossa: não é preciso varrer nada.
 */
async function numerosDosCanais(ids, chave) {
  const numeros = {};
  for (let i = 0; i < ids.length; i += 50) {
    const lote = ids.slice(i, i + 50);
    const corpo = await pedir("channels", { part: "statistics", id: lote.join(",") }, chave);
    for (const canal of corpo.items || []) {
      const e = canal.statistics || {};
      numeros[canal.id] = {
        videos: Number(e.videoCount || 0),
        inscritos: Number(e.subscriberCount || 0),
        views: Number(e.viewCount || 0)
      };
    }
  }
  return numeros;
}

/**
 * As novelas de um canal.
 *
 * Existem dois feitios de canal de novelinha, e o app precisa dos dois:
 *
 *   - por playlist: cada playlist é uma novela e cada vídeo dela é um
 *     episódio. É o formato de quem publica em capítulos;
 *   - por vídeo avulso: o canal não tem playlist nenhuma e cada vídeo já é a
 *     novela inteira, de uma hora ou mais, montada num arquivo só.
 *
 * Quem decide é o próprio canal: se não há playlist, cada upload vira uma
 * novela de um vídeo só.
 */
async function seriesDoCanal(canalId, chave, pagina, uploads) {
  // As duas listas têm paginação própria, e os cursores não se misturam. O
  // prefixo vid: no cursor diz que estamos virando página no feed de vídeos,
  // não na lista de playlists.
  const modoVideo = typeof pagina === "string" && pagina.startsWith("vid:");
  if (modoVideo) return novelasDeVideoAvulso(canalId, chave, uploads, pagina.slice(4));

  // Primeira página: é aqui que se decide o feitio do canal.
  if (!pagina && uploads) {
    const feed = await episodiosDaPlaylist(uploads, chave, "");
    if (feed.episodios.length && tempoDoMeio(feed.episodios) >= NOVELA_INTEIRA_S) {
      return daFeedParaNovelas(feed, canalId);
    }
    // Vídeo curto: o canal publica em capítulos, então as playlists é que são
    // as novelas. Se não houver nenhuma, cada vídeo vira uma novela mesmo.
    const comPlaylists = await playlistsComoNovelas(canalId, chave, "");
    return comPlaylists.series.length ? comPlaylists : daFeedParaNovelas(feed, canalId);
  }

  return playlistsComoNovelas(canalId, chave, pagina);
}

/**
 * A duração do meio dos vídeos do canal.
 *
 * É o que separa os dois feitios sem precisar adivinhar pelo título: canal de
 * capítulos publica vídeos de poucos minutos, e canal de novela fechada
 * publica vídeos de uma hora ou mais. A mediana ignora o vídeo esquisito
 * solto no meio, que a média não ignoraria.
 */
function tempoDoMeio(itens) {
  const tempos = itens.map((i) => i.segundos).filter((s) => s > 0).sort((a, b) => a - b);
  if (!tempos.length) return 0;
  return tempos[Math.floor(tempos.length / 2)];
}

/** Transforma o feed de vídeos do canal em novelas de um vídeo só. */
function daFeedParaNovelas(feed, canalId) {
  return {
    series: feed.episodios.map((ep) => ({
      // O prefixo deixa o resto do app saber, só de olhar o identificador,
      // que essa novela é um vídeo só.
      playlist: `vid:${ep.video}`,
      tipo: "video",
      video: ep.video,
      titulo: ep.titulo,
      descricao: ep.descricao,
      capa: ep.capa,
      episodios: 0,
      segundos: ep.segundos,
      views: ep.views,
      curtidas: ep.curtidas,
      publicado: ep.publicado,
      canal: ep.canal,
      canalId
    })),
    proxima: feed.proxima ? `vid:${feed.proxima}` : null
  };
}

/** As playlists do canal tratadas como novelas em capítulos. */
async function playlistsComoNovelas(canalId, chave, pagina) {
  const params = { part: "snippet,contentDetails", channelId: canalId, maxResults: "50" };
  if (pagina) params.pageToken = pagina;

  const corpo = await pedir("playlists", params, chave);
  const series = (corpo.items || [])
    .map((item) => ({
      playlist: item.id,
      tipo: "playlist",
      titulo: item.snippet.title,
      descricao: item.snippet.description || "",
      capa: melhorCapa(item.snippet.thumbnails),
      episodios: (item.contentDetails && item.contentDetails.itemCount) || 0,
      canal: item.snippet.channelTitle,
      canalId: item.snippet.channelId
    }))
    .filter((s) => s.episodios > 0);

  // Lista vazia é resposta legítima: quem chamou decide o que fazer.
  return { series, proxima: series.length ? corpo.nextPageToken || null : null };
}

/** Os vídeos do canal, cada um virando uma novela de um vídeo só. */
async function novelasDeVideoAvulso(canalId, chave, uploads, pagina) {
  if (!uploads) return { series: [], proxima: null };
  return daFeedParaNovelas(await episodiosDaPlaylist(uploads, chave, pagina), canalId);
}

/** Os episódios de uma playlist, já com a duração de cada um. */
async function episodiosDaPlaylist(playlistId, chave, pagina) {
  const params = { part: "snippet,contentDetails", playlistId, maxResults: "50" };
  if (pagina) params.pageToken = pagina;

  const corpo = await pedir("playlistItems", params, chave);

  const itens = (corpo.items || [])
    .filter((item) => {
      const t = item.snippet.title;
      // O YouTube devolve o lugar vazio quando o vídeo virou privado.
      return t !== "Private video" && t !== "Deleted video" && item.contentDetails && item.contentDetails.videoId;
    })
    .map((item) => ({
      video: item.contentDetails.videoId,
      titulo: item.snippet.title,
      descricao: item.snippet.description || "",
      capa: melhorCapa(item.snippet.thumbnails),
      posicao: item.snippet.position,
      canal: item.snippet.videoOwnerChannelTitle || item.snippet.channelTitle,
      publicado: item.contentDetails.videoPublishedAt || item.snippet.publishedAt,
      segundos: 0,
      views: 0,
      curtidas: 0
    }));

  // Uma chamada só traz duração e números de até 50 vídeos, e custa 1 unidade
  // de cota — a mesma que custaria só a duração.
  if (itens.length) {
    try {
      const detalhes = await pedir(
        "videos",
        { part: "contentDetails,statistics", id: itens.map((i) => i.video).join(",") },
        chave
      );
      const porId = new Map(
        (detalhes.items || []).map((v) => [
          v.id,
          {
            segundos: duracaoEmSegundos(v.contentDetails.duration),
            views: Number((v.statistics && v.statistics.viewCount) || 0),
            // O canal pode esconder as curtidas; aí o campo simplesmente não vem.
            curtidas: Number((v.statistics && v.statistics.likeCount) || 0)
          }
        ])
      );
      for (const item of itens) {
        const d = porId.get(item.video);
        if (!d) continue;
        item.segundos = d.segundos;
        item.views = d.views;
        item.curtidas = d.curtidas;
      }
    } catch (err) {
      // Sem esses números o app funciona igual; não vale derrubar a tela.
    }
  }

  return { episodios: itens, proxima: corpo.nextPageToken || null };
}

/** Dados de uma playlist avulsa, para quando a pessoa cola o link dela. */
async function umaPlaylist(playlistId, chave) {
  const corpo = await pedir("playlists", { part: "snippet,contentDetails", id: playlistId }, chave);
  const item = corpo.items && corpo.items[0];
  if (!item) throw falha(404, "Não achei essa playlist. Ela pode estar privada.", "playlist_nao_achada");
  return {
    playlist: item.id,
    titulo: item.snippet.title,
    descricao: item.snippet.description || "",
    capa: melhorCapa(item.snippet.thumbnails),
    episodios: (item.contentDetails && item.contentDetails.itemCount) || 0,
    canal: item.snippet.channelTitle,
    canalId: item.snippet.channelId
  };
}

const ponte = {
  acharCanal,
  umVideo,
  numerosDosCanais,
  seriesDoCanal,
  episodiosDaPlaylist,
  umaPlaylist,
  entenderReferencia,
  duracaoEmSegundos,
  melhorCapa,
  falha
};

// No servidor sai por require; no app sai pela janela. Um arquivo só.
if (typeof module !== "undefined" && module.exports) module.exports = ponte;
else if (typeof window !== "undefined") window.YouTube = ponte;
