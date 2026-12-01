"use strict";

/**
 * A conta de quem assiste.
 *
 * Sem conta o app funciona inteiro: dá para procurar, abrir e assistir. O que
 * a conta acrescenta é memória que não vive presa a um aparelho — onde cada
 * novela parou, o que foi curtido e o que foi favoritado — para a pessoa
 * continuar no celular o que começou no computador.
 *
 * Conversa direto com o Supabase por HTTP, sem biblioteca: são seis chamadas
 * contadas, e o resto do app também não depende de nada.
 *
 * A senha nunca passa por aqui mais do que o necessário para ir ao Supabase:
 * não é guardada, nem registrada, nem mandada para outro lugar. O que fica no
 * aparelho é a sessão que o Supabase devolve.
 */

const GUARDA_SESSAO = "drama.sessao";

const conta = {
  endereco: null, // { url, chave }
  sessao: null, // { access_token, refresh_token, expira, usuario }
  ouvintes: []
};

/* ------------------------------------------------------------------ sessão */

function guardarSessao(sessao) {
  conta.sessao = sessao;
  try {
    if (sessao) localStorage.setItem(GUARDA_SESSAO, JSON.stringify(sessao));
    else localStorage.removeItem(GUARDA_SESSAO);
  } catch (e) {
    /* aparelho sem espaço: a sessão vale só enquanto a aba estiver aberta */
  }
  for (const ouvinte of conta.ouvintes) ouvinte(sessao);
}

function daRespostaParaSessao(corpo) {
  return {
    access_token: corpo.access_token,
    refresh_token: corpo.refresh_token,
    // Renova um minuto antes de vencer, para não esbarrar no limite.
    expira: Date.now() + Math.max(0, (corpo.expires_in || 3600) - 60) * 1000,
    usuario: {
      id: corpo.user && corpo.user.id,
      email: corpo.user && corpo.user.email
    }
  };
}

/** Avisa a tela toda vez que alguém entra ou sai. */
function aoMudarAConta(ouvinte) {
  conta.ouvintes.push(ouvinte);
}

function temConta() {
  return !!(conta.sessao && conta.sessao.access_token);
}

function contaOferecida() {
  return !!conta.endereco;
}

function quemEsta() {
  return conta.sessao ? conta.sessao.usuario : null;
}

/* -------------------------------------------------------------------- http */

async function falarComANuvem(caminho, opcoes) {
  const { url, chave } = conta.endereco;
  const cabecalhos = Object.assign({ apikey: chave, "Content-Type": "application/json" }, (opcoes && opcoes.headers) || {});
  const resposta = await fetch(`${url}${caminho}`, Object.assign({}, opcoes, { headers: cabecalhos }));

  const corpo = await resposta.json().catch(() => null);
  if (!resposta.ok) throw new Error(mensagemDaNuvem(corpo, resposta.status));
  return corpo;
}

/**
 * Traduz o que o Supabase responde.
 *
 * As mensagens dele chegam em inglês e falando de "credentials" e "rate
 * limit"; quem está tentando entrar no app merece ler o que aconteceu.
 */
function mensagemDaNuvem(corpo, status) {
  const cru = ((corpo && (corpo.error_description || corpo.msg || corpo.message || corpo.error)) || "").toLowerCase();

  if (cru.includes("invalid login") || cru.includes("invalid credentials")) {
    return "E-mail ou senha não conferem.";
  }
  if (cru.includes("already registered") || cru.includes("already been registered")) {
    return "Esse e-mail já tem conta. Entre em vez de criar.";
  }
  if (cru.includes("password should be") || cru.includes("password must")) {
    return "A senha precisa de pelo menos 6 letras ou números.";
  }
  if (cru.includes("unable to validate email") || cru.includes("invalid format")) {
    return "Esse e-mail não parece certo.";
  }
  if (cru.includes("email not confirmed")) {
    return "Falta confirmar a conta pelo link que chegou no seu e-mail.";
  }
  if (cru.includes("rate limit") || status === 429) {
    return "Muitas tentativas seguidas. Espere um minuto.";
  }
  return "Não consegui falar com o servidor da conta. Tente de novo.";
}

/** O token de entrada, renovado quando está para vencer. */
async function autorizacao() {
  if (!temConta()) return null;

  if (Date.now() < conta.sessao.expira) return conta.sessao.access_token;

  try {
    const corpo = await falarComANuvem("/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      body: JSON.stringify({ refresh_token: conta.sessao.refresh_token })
    });
    guardarSessao(daRespostaParaSessao(corpo));
    return conta.sessao.access_token;
  } catch (err) {
    // Sessão velha demais: a pessoa entra de novo quando quiser.
    guardarSessao(null);
    return null;
  }
}

async function naTabela(caminho, opcoes) {
  const token = await autorizacao();
  if (!token) throw new Error("Entre na sua conta.");
  return falarComANuvem(`/rest/v1/${caminho}`, Object.assign({}, opcoes, {
    headers: Object.assign({ Authorization: `Bearer ${token}` }, (opcoes && opcoes.headers) || {})
  }));
}

/* ------------------------------------------------------------- entrar/sair */

async function criarConta(email, senha) {
  const corpo = await falarComANuvem("/auth/v1/signup", {
    method: "POST",
    body: JSON.stringify({ email, password: senha })
  });

  // Com confirmação por e-mail ligada, o Supabase cria a conta mas não entrega
  // sessão: a pessoa precisa clicar no link antes.
  if (!corpo.access_token) return { precisaConfirmar: true };

  guardarSessao(daRespostaParaSessao(corpo));
  return { precisaConfirmar: false };
}

async function entrar(email, senha) {
  const corpo = await falarComANuvem("/auth/v1/token?grant_type=password", {
    method: "POST",
    body: JSON.stringify({ email, password: senha })
  });
  guardarSessao(daRespostaParaSessao(corpo));
}

async function sair() {
  const token = conta.sessao && conta.sessao.access_token;
  guardarSessao(null);
  if (!token) return;
  try {
    await falarComANuvem("/auth/v1/logout", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` }
    });
  } catch (e) {
    /* a sessão já saiu daqui; o resto é com o servidor */
  }
}

/* ------------------------------------------------------------------- dados */

/** Tudo o que é desta pessoa, de uma vez só, para a tela nascer pronta. */
async function baixarTudo() {
  const [progresso, curtidas, favoritos] = await Promise.all([
    naTabela("progresso?select=*"),
    naTabela("curtidas?select=video"),
    naTabela("favoritos?select=playlist")
  ]);

  const porPlaylist = {};
  for (const linha of progresso || []) {
    porPlaylist[linha.playlist] = {
      playlist: linha.playlist,
      serie: linha.serie,
      titulo: linha.titulo,
      capa: linha.capa,
      indice: linha.indice,
      total: linha.total,
      video: linha.video,
      segundos: linha.segundos,
      duracao: linha.duracao,
      em: new Date(linha.em).getTime()
    };
  }

  const curtidasPorVideo = {};
  for (const linha of curtidas || []) curtidasPorVideo[linha.video] = true;

  return {
    progresso: porPlaylist,
    curtidas: curtidasPorVideo,
    favoritos: (favoritos || []).map((f) => f.playlist)
  };
}

function guardarProgresso(usuario, visto) {
  return naTabela("progresso?on_conflict=usuario,playlist", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      usuario,
      playlist: visto.playlist,
      serie: visto.serie || null,
      titulo: visto.titulo || null,
      capa: visto.capa || null,
      indice: visto.indice || 0,
      total: visto.total || 1,
      video: visto.video || null,
      segundos: visto.segundos || 0,
      duracao: visto.duracao || 0,
      em: new Date(visto.em || Date.now()).toISOString()
    })
  });
}

function guardarCurtida(usuario, video, curtiu) {
  if (!curtiu) {
    return naTabela(`curtidas?usuario=eq.${usuario}&video=eq.${encodeURIComponent(video)}`, { method: "DELETE" });
  }
  return naTabela("curtidas?on_conflict=usuario,video", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ usuario, video })
  });
}

function guardarFavorito(usuario, playlist, favoritou) {
  if (!favoritou) {
    return naTabela(`favoritos?usuario=eq.${usuario}&playlist=eq.${encodeURIComponent(playlist)}`, { method: "DELETE" });
  }
  return naTabela("favoritos?on_conflict=usuario,playlist", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ usuario, playlist })
  });
}

/* ----------------------------------------------------------------- arranque */

function ligarConta(endereco) {
  conta.endereco = endereco || null;
  if (!conta.endereco) return;
  try {
    const guardada = JSON.parse(localStorage.getItem(GUARDA_SESSAO) || "null");
    if (guardada && guardada.refresh_token) conta.sessao = guardada;
  } catch (e) {
    /* sessão ilegível: a pessoa entra de novo */
  }
}

window.Conta = {
  ligarConta,
  aoMudarAConta,
  contaOferecida,
  temConta,
  quemEsta,
  criarConta,
  entrar,
  sair,
  baixarTudo,
  guardarProgresso,
  guardarCurtida,
  guardarFavorito
};
