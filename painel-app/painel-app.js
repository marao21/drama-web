"use strict";

/**
 * O painel de bolso: controlar o MovDrama do celular.
 *
 * Aqui não há servidor nosso por trás. O aparelho fala direto com duas
 * casas: o Supabase, para os números, as pessoas e a banca, e o YouTube,
 * para saber quem é o canal que se quer acrescentar.
 *
 * As chaves vêm de chaves.js, gerado na hora de montar o APK a partir do
 * .env. A senha do painel é o que abre os números e a lista de pessoas —
 * ela nunca sai daqui e nunca entra no repositório.
 */

const C = window.CHAVES || {};
const NUVEM = (C.nuvem && C.nuvem.url) || "";
const ANON = (C.nuvem && C.nuvem.chave) || "";
const SENHA = C.painel || "";
const CHAVE_YOUTUBE = C.youtube || "";

const $ = (id) => document.getElementById(id);

function el(tag, props, filhos) {
  const node = document.createElement(tag);
  for (const [chave, valor] of Object.entries(props || {})) {
    if (valor === null || valor === undefined) continue;
    if (chave === "texto") node.textContent = valor;
    else if (chave === "classe") node.className = valor;
    else node.setAttribute(chave, valor);
  }
  for (const filho of [].concat(filhos || [])) {
    if (filho) node.appendChild(typeof filho === "string" ? document.createTextNode(filho) : filho);
  }
  return node;
}

function limpar(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function quando(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" })} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

function avisar(id, texto, tipo) {
  const node = $(id);
  node.textContent = texto || "";
  if (tipo) node.setAttribute("data-tipo", tipo);
  else node.removeAttribute("data-tipo");
}

/* ------------------------------------------------------------- a nuvem */

function cabecalhos() {
  return { apikey: ANON, Authorization: `Bearer ${ANON}`, "Content-Type": "application/json" };
}

/** Chama uma função do banco, daquelas guardadas pela senha do painel. */
async function funcaoDoBanco(nome, extra) {
  const resposta = await fetch(`${NUVEM}/rest/v1/rpc/${nome}`, {
    method: "POST",
    headers: cabecalhos(),
    body: JSON.stringify({ senha: SENHA, ...(extra || {}) })
  });
  if (!resposta.ok) {
    const texto = await resposta.text();
    throw new Error(texto.includes("senha") ? "A senha do painel não confere." : `A nuvem respondeu ${resposta.status}`);
  }
  return resposta.json();
}

async function lerBanca() {
  const colunas = "id,nome,uploads,foto,tipo,video,segundos,views,canal";
  const resposta = await fetch(`${NUVEM}/rest/v1/canais?select=${colunas}&order=ordem`, {
    headers: cabecalhos()
  });
  if (!resposta.ok) throw new Error(`A nuvem respondeu ${resposta.status}`);
  return resposta.json();
}

/* ------------------------------------------------------------- resumo */

function umNumero(valor, rotulo) {
  return el("div", { classe: "numero" }, [
    el("b", { texto: valor === undefined || valor === null ? "—" : String(valor) }),
    el("span", { texto: rotulo })
  ]);
}

async function carregarResumo() {
  avisar("aviso-resumo", "");
  const caixa = $("numeros");
  try {
    const n = await funcaoDoBanco("painel_numeros");
    const banca = await lerBanca();
    limpar(caixa);
    caixa.appendChild(umNumero(n.cadastros, "cadastros"));
    caixa.appendChild(umNumero(n.ativos1, "ativos hoje"));
    caixa.appendChild(umNumero(n.ativos7, "ativos em 7 dias"));
    caixa.appendChild(umNumero(n.ativos30, "ativos em 30 dias"));
    caixa.appendChild(umNumero(n.cadastrosHoje, "entraram hoje"));
    caixa.appendChild(umNumero(n.semConfirmar, "sem confirmar"));
    caixa.appendChild(umNumero(n.progresso, "novelas começadas"));
    caixa.appendChild(umNumero(n.curtidas, "curtidas"));
    caixa.appendChild(umNumero(n.favoritos, "favoritos"));
    caixa.appendChild(umNumero(banca.length, "canais na banca"));
  } catch (erro) {
    avisar("aviso-resumo", erro.message, "erro");
  }
}

/* ------------------------------------------------------------ pessoas */

async function carregarPessoas() {
  const lista = $("lista-pessoas");
  limpar(lista);
  $("resumo-pessoas").textContent = "Consultando…";
  try {
    const pessoas = await funcaoDoBanco("painel_pessoas");
    $("resumo-pessoas").textContent = pessoas.length
      ? `${pessoas.length} ${pessoas.length === 1 ? "conta" : "contas"}.`
      : "Ninguém se cadastrou ainda. Assim que a primeira pessoa criar conta, ela aparece aqui.";
    for (const p of pessoas) {
      lista.appendChild(
        el("li", { classe: "pessoa" }, [
          el("b", { texto: p.email || "—" }),
          el("span", { texto: `entrou ${quando(p.criado)} · último acesso ${quando(p.ultimoAcesso)}` })
        ])
      );
    }
  } catch (erro) {
    $("resumo-pessoas").textContent = erro.message;
  }
}

/* -------------------------------------------------------------- banca */

function desenharCanais(canais) {
  const lista = $("lista-canais");
  limpar(lista);
  $("conta-canais").textContent = `${canais.length} ${canais.length === 1 ? "canal" : "canais"}`;

  for (const canal of canais) {
    const tirar = el("button", { classe: "tirar", type: "button", texto: "Tirar" });
    tirar.addEventListener("click", async () => {
      if (!confirm(`Tirar "${canal.nome}" da banca? As novelas dele somem do app.`)) return;
      tirar.disabled = true;
      try {
        const sobram = canais.filter((c) => c.id !== canal.id);
        await funcaoDoBanco("painel_salvar_canais", { lista: paraSalvar(sobram) });
        desenharCanais(sobram);
        avisar("aviso-canal", `${canal.nome} saiu da banca.`, "bom");
      } catch (erro) {
        avisar("aviso-canal", erro.message, "erro");
        tirar.disabled = false;
      }
    });

    lista.appendChild(
      el("li", { classe: "canal" }, [
        canal.foto ? el("img", { src: canal.foto, alt: "", loading: "lazy" }) : el("img", { alt: "" }),
        el("div", { classe: "canal-nome" }, [
          el("b", { texto: canal.nome }),
          el("span", {
            texto: canal.tipo === "video" ? `vídeo · ${canal.canal || ""}`.trim() : canal.id
          })
        ]),
        tirar
      ])
    );
  }
}

/** O formato que a função do banco espera, nos dois feitios de linha. */
function paraSalvar(canais) {
  return canais.map((c) => ({
    id: c.id,
    nome: c.nome,
    uploads: c.uploads || "",
    foto: c.foto || "",
    tipo: c.tipo || "canal",
    video: c.video || null,
    segundos: c.segundos || 0,
    views: c.views || 0,
    canal: c.canal || null
  }));
}

async function carregarCanais() {
  try {
    desenharCanais(await lerBanca());
  } catch (erro) {
    avisar("aviso-canal", erro.message, "erro");
  }
}

$("forma-canal").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const campo = $("campo-canal");
  const ref = campo.value.trim();
  if (!ref) return;
  if (!CHAVE_YOUTUBE) return avisar("aviso-canal", "Sem a chave do YouTube neste app.", "erro");

  const botao = evento.target.querySelector("button");
  botao.disabled = true;
  avisar("aviso-canal", "Perguntando ao YouTube quem é…");
  try {
    const pedido = window.YouTube.entenderReferencia(ref);
    const canais = await lerBanca();

    // Link de vídeo traz só aquela novela; link de canal traz o canal
    // inteiro. Quem decide é o que foi colado.
    if (pedido && pedido.tipo === "video") {
      const v = await window.YouTube.umVideo(pedido.valor, CHAVE_YOUTUBE);
      const id = `vid:${v.video}`;
      if (canais.some((c) => c.id === id)) throw new Error(`"${v.titulo}" já está na banca.`);

      const comVideo = canais.concat({
        tipo: "video",
        id,
        nome: v.titulo,
        video: v.video,
        canal: v.canal,
        segundos: v.segundos,
        views: v.views,
        foto: v.capa
      });
      await funcaoDoBanco("painel_salvar_canais", { lista: paraSalvar(comVideo) });
      campo.value = "";
      desenharCanais(comVideo);
      avisar("aviso-canal", `"${v.titulo}" entrou. O app pega na próxima abertura.`, "bom");
      return;
    }

    const achado = await window.YouTube.acharCanal(ref, CHAVE_YOUTUBE);
    if (canais.some((c) => c.id === achado.id)) throw new Error(`${achado.nome} já está na banca.`);

    const nova = canais.concat({
      tipo: "canal",
      id: achado.id,
      nome: achado.nome,
      uploads: achado.uploads,
      foto: achado.foto
    });
    await funcaoDoBanco("painel_salvar_canais", { lista: paraSalvar(nova) });
    campo.value = "";
    desenharCanais(nova);
    avisar("aviso-canal", `${achado.nome} entrou. O app pega na próxima abertura.`, "bom");
  } catch (erro) {
    avisar("aviso-canal", erro.message, "erro");
  } finally {
    botao.disabled = false;
  }
});

/* ------------------------------------------------------------ versões */

const REPO = "marao21/drama-web";
const GUARDA_TOKEN = "movdrama.painel.token";

/**
 * O token do GitHub: o que veio dentro do app, ou o que foi colado aqui.
 *
 * O colado tem precedência, para dar como trocar sem gerar APK novo quando
 * o embutido for revogado.
 */
const token = () => localStorage.getItem(GUARDA_TOKEN) || C.github || "";

async function noGitHub(caminho, opcoes = {}) {
  const t = token();
  const resposta = await fetch(`https://api.github.com${caminho}`, {
    ...opcoes,
    headers: {
      Accept: "application/vnd.github+json",
      ...(t ? { Authorization: `Bearer ${t}` } : {}),
      ...(opcoes.headers || {})
    }
  });
  if (!resposta.ok) {
    const texto = await resposta.text();
    if (resposta.status === 401 || resposta.status === 403) {
      throw new Error("O GitHub recusou o token. Confira se ele tem Contents: Read and write.");
    }
    throw new Error(`O GitHub respondeu ${resposta.status}: ${texto.slice(0, 120)}`);
  }
  return resposta.status === 204 ? null : resposta.json();
}

function proximaVersao(releases) {
  const numeros = (releases || [])
    .map((r) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(r.tag_name || ""))
    .filter(Boolean)
    .map((m) => [Number(m[1]), Number(m[2]), Number(m[3])])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2]);
  if (!numeros.length) return "v1.0.0";
  const [a, b, c] = numeros[0];
  return `v${a}.${b}.${c + 1}`;
}

function desenharVersoes(releases) {
  const lista = $("lista-versoes");
  limpar(lista);

  if (!releases.length) {
    lista.appendChild(el("li", { classe: "vazio", texto: "Nenhuma versão publicada ainda." }));
    return;
  }

  releases.forEach((r, i) => {
    const apagar = el("button", { classe: "tirar", type: "button", texto: "Apagar" });
    apagar.addEventListener("click", async () => {
      if (!token()) return avisar("aviso-versao", "Guarde o token do GitHub primeiro.", "erro");
      if (!confirm(`Apagar a versão ${r.tag_name}?`)) return;
      apagar.disabled = true;
      try {
        await noGitHub(`/repos/${REPO}/releases/${r.id}`, { method: "DELETE" });
        // A etiqueta fica para trás quando só a versão é apagada.
        await noGitHub(`/repos/${REPO}/git/refs/tags/${r.tag_name}`, { method: "DELETE" }).catch(() => {});
        await carregarVersoes();
        avisar("aviso-versao", `${r.tag_name} apagada.`, "bom");
      } catch (erro) {
        avisar("aviso-versao", erro.message, "erro");
        apagar.disabled = false;
      }
    });

    lista.appendChild(
      el("li", { classe: "canal" }, [
        el("div", { classe: "canal-nome" }, [
          el("b", { texto: `${r.tag_name}${i === 0 ? "  ·  é a que baixam" : ""}` }),
          el("span", { texto: quando(r.published_at) })
        ]),
        apagar
      ])
    );
  });
}

async function carregarVersoes() {
  try {
    const releases = await noGitHub(`/repos/${REPO}/releases?per_page=30`);
    desenharVersoes(releases);
    const campo = $("campo-versao");
    if (!campo.value.trim()) campo.value = proximaVersao(releases);
  } catch (erro) {
    avisar("aviso-versao", erro.message, "erro");
  }
  // Com token embutido, o cartão vira um detalhe de manutenção: só
  // interessa a quem for trocá-lo.
  $("cartao-token").hidden = Boolean(C.github) && !localStorage.getItem(GUARDA_TOKEN);
  $("aviso-token").textContent = localStorage.getItem(GUARDA_TOKEN)
    ? "Usando o token colado neste aparelho."
    : C.github
      ? "Usando o token que veio no app."
      : "";
}

$("botao-token").addEventListener("click", () => {
  const campo = $("campo-token");
  const valor = campo.value.trim();
  if (!valor) {
    localStorage.removeItem(GUARDA_TOKEN);
    avisar("aviso-token", "Token apagado deste aparelho.");
    return;
  }
  localStorage.setItem(GUARDA_TOKEN, valor);
  campo.value = "";
  avisar("aviso-token", "Token guardado neste aparelho.", "bom");
});

$("botao-publicar").addEventListener("click", async () => {
  const arquivo = $("campo-arquivo").files[0];
  const versao = $("campo-versao").value.trim();
  if (!token()) return avisar("aviso-versao", "Guarde o token do GitHub primeiro.", "erro");
  if (!arquivo) return avisar("aviso-versao", "Escolha o APK no telefone.", "erro");
  if (!versao) return avisar("aviso-versao", "Dê um nome à versão, como v1.0.0.", "erro");

  const botao = $("botao-publicar");
  botao.disabled = true;
  avisar("aviso-versao", "Enviando… um APK leva um tempo.");
  try {
    // Versão que já existe recebe o arquivo por cima; versão nova é criada.
    let release = await noGitHub(`/repos/${REPO}/releases/tags/${versao}`).catch(() => null);
    if (!release) {
      release = await noGitHub(`/repos/${REPO}/releases`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tag_name: versao, name: `MovDrama ${versao}`, body: `Versão ${versao}.` })
      });
    }

    // O nome do anexo é sempre o mesmo, para o endereço de download não
    // mudar: o antigo sai antes de o novo entrar.
    const velho = (release.assets || []).find((a) => a.name === "MovDrama.apk");
    if (velho) await noGitHub(`/repos/${REPO}/releases/assets/${velho.id}`, { method: "DELETE" });

    // O GitHub recebe arquivo de release por uma porta separada
    // (uploads.github.com) que não aceita chamada vinda de aplicativo — ela
    // recusa a verificação que o navegador faz antes de enviar. Criar e
    // apagar versão funciona daqui; o arquivo em si tem de subir pelo
    // painel do Windows, onde não há essa barreira.
    const bytes = await arquivo.arrayBuffer();
    const envio = await fetch(
      `https://uploads.github.com/repos/${REPO}/releases/${release.id}/assets?name=MovDrama.apk`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token()}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/vnd.android.package-archive"
        },
        body: bytes
      }
    );
    if (!envio.ok) throw new Error(`O envio falhou: ${envio.status}`);

    $("campo-versao").value = "";
    await carregarVersoes();
    avisar("aviso-versao", `${versao} publicada com ${(arquivo.size / 1048576).toFixed(1)} MB.`, "bom");
  } catch (erro) {
    const barrado = /Failed to fetch|NetworkError|CORS/i.test(erro.message);
    avisar(
      "aviso-versao",
      barrado
        ? "A versão foi criada, mas o GitHub não aceita o arquivo vindo de um aplicativo. Suba o APK pelo painel do Windows."
        : erro.message,
      "erro"
    );
  } finally {
    botao.disabled = false;
  }
});

/* ------------------------------------------------------------- as abas */

const PAGINAS = {
  resumo: "pagina-resumo",
  pessoas: "pagina-pessoas",
  canais: "pagina-canais",
  versoes: "pagina-versoes"
};

function abrirAba(nome) {
  for (const [chave, id] of Object.entries(PAGINAS)) $(id).hidden = chave !== nome;
  for (const chave of Object.keys(PAGINAS)) {
    const aba = $(`aba-${chave}`);
    if (chave === nome) aba.dataset.agora = "sim";
    else aba.removeAttribute("data-agora");
  }
  if (nome === "pessoas") carregarPessoas();
  if (nome === "canais") carregarCanais();
  if (nome === "versoes") carregarVersoes();
}

for (const nome of Object.keys(PAGINAS)) {
  $(`aba-${nome}`).addEventListener("click", () => abrirAba(nome));
}

$("botao-atualizar").addEventListener("click", () => {
  const aberta = Object.keys(PAGINAS).find((n) => !$(PAGINAS[n]).hidden);
  if (aberta === "pessoas") carregarPessoas();
  else if (aberta === "canais") carregarCanais();
  else if (aberta === "versoes") carregarVersoes();
  else carregarResumo();
});

if (!NUVEM || !SENHA) {
  avisar("aviso-resumo", "Este app foi montado sem as chaves: refaça com montar-painel-apk.js.", "erro");
} else {
  carregarResumo();
}
