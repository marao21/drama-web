"use strict";

/**
 * A tela do painel.
 *
 * Tudo vem do servidor que roda ao lado (painel/servidor.js). Aqui não há
 * chave nenhuma: o navegador só pede e desenha.
 */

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

async function pedir(caminho, opcoes) {
  const resposta = await fetch(caminho, opcoes);
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new Error(dados.erro || `Deu ${resposta.status}`);
  return dados;
}

/** Data curta, do jeito que se lê em voz alta. */
function quando(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  const dia = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `${dia} ${hora}`;
}

/* ------------------------------------------------------------------- abas */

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
  if (nome === "versoes") carregarVersoes();
}

/* ----------------------------------------------------------------- resumo */

function umNumero(valor, rotulo) {
  return el("div", { classe: "numero" }, [
    el("b", { texto: valor === undefined || valor === null ? "—" : String(valor) }),
    el("span", { texto: rotulo })
  ]);
}

/** Sem pasta apontada o painel não tem o que mostrar: só a pergunta. */
function pedirAPasta(ligado) {
  $("pagina-projeto").hidden = !ligado;
  document.querySelector(".abas").hidden = ligado;
  if (ligado) for (const id of Object.values(PAGINAS)) $(id).hidden = true;
}

async function carregarResumo() {
  const dados = await pedir("/api/resumo");

  if (dados.semProjeto) {
    pedirAPasta(true);
    const selo = $("selo-nuvem");
    selo.textContent = "falta apontar a pasta";
    selo.dataset.estado = "apagada";
    return;
  }
  pedirAPasta(false);

  const selo = $("selo-nuvem");
  selo.textContent = dados.nuvem ? "nuvem ligada" : dados.numeros ? "números ligados" : "nuvem apagada";
  selo.dataset.estado = dados.nuvem || dados.numeros ? "ligada" : "apagada";


  const caixa = $("numeros");
  limpar(caixa);
  caixa.appendChild(umNumero(dados.cadastros, "cadastros"));
  caixa.appendChild(umNumero(dados.ativos1, "ativos hoje"));
  caixa.appendChild(umNumero(dados.ativos7, "ativos em 7 dias"));
  caixa.appendChild(umNumero(dados.ativos30, "ativos em 30 dias"));
  caixa.appendChild(umNumero(dados.cadastrosHoje, "entraram hoje"));
  caixa.appendChild(umNumero(dados.cadastros7, "entraram em 7 dias"));
  caixa.appendChild(umNumero(dados.semConfirmar, "sem confirmar e-mail"));
  caixa.appendChild(umNumero(dados.progresso, "novelas começadas"));
  caixa.appendChild(umNumero(dados.curtidas, "curtidas"));
  caixa.appendChild(umNumero(dados.favoritos, "favoritos"));
  caixa.appendChild(umNumero(dados.canais, "canais na banca"));

  const corpo = $("tabela-novelas").querySelector("tbody");
  limpar(corpo);
  const { novelas } = await pedir("/api/novelas");
  if (!novelas.length) {
    corpo.appendChild(
      el("tr", null, el("td", { classe: "vazio", colspan: "2", texto: "Ninguém com conta começou novela ainda." }))
    );
    return;
  }
  for (const novela of novelas) {
    corpo.appendChild(
      el("tr", null, [el("td", { texto: novela.nome }), el("td", { texto: String(novela.pessoas) })])
    );
  }
}

/* ---------------------------------------------------------------- pessoas */

async function carregarPessoas() {
  const corpo = $("tabela-pessoas").querySelector("tbody");
  limpar(corpo);
  const dados = await pedir("/api/pessoas");

  if (!dados.nuvem) {
    $("resumo-pessoas").textContent =
      dados.erro || "A nuvem não respondeu. Confira a internet e aperte Atualizar.";
    corpo.appendChild(
      el("tr", null, el("td", { classe: "vazio", colspan: "4", texto: "Não deu para consultar agora." }))
    );
    return;
  }

  $("resumo-pessoas").textContent = dados.pessoas.length
    ? `${dados.pessoas.length} ${dados.pessoas.length === 1 ? "conta" : "contas"}.`
    : "Ninguém se cadastrou ainda. Assim que a primeira pessoa criar conta, ela aparece aqui.";

  if (!dados.pessoas.length) {
    corpo.appendChild(
      el("tr", null, el("td", { classe: "vazio", colspan: "4", texto: "Ninguém se cadastrou ainda." }))
    );
    return;
  }

  // Mais recente primeiro: é o que se quer ver ao abrir.
  const lista = dados.pessoas.slice().sort((a, b) => new Date(b.criado) - new Date(a.criado));
  for (const pessoa of lista) {
    corpo.appendChild(
      el("tr", null, [
        el("td", { texto: pessoa.email || "—" }),
        el("td", { texto: quando(pessoa.criado) }),
        el("td", { texto: quando(pessoa.ultimoAcesso) }),
        el("td", { texto: pessoa.confirmado ? "sim" : "não" })
      ])
    );
  }
}

/* ------------------------------------------------------------------ banca */

function desenharCanais(canais) {
  const lista = $("lista-canais");
  limpar(lista);
  $("conta-canais").textContent = `${canais.length} ${canais.length === 1 ? "canal" : "canais"}`;

  for (const canal of canais) {
    const tirar = el("button", { classe: "tirar", type: "button", texto: "Tirar da banca" });
    tirar.addEventListener("click", async () => {
      if (!confirm(`Tirar "${canal.nome}" da banca? As novelas dele somem do app.`)) return;
      tirar.disabled = true;
      try {
        const dados = await pedir("/api/canais", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: canal.id })
        });
        desenharCanais(dados.canais);
        avisar(`${canal.nome} saiu da banca.`, "bom");
      } catch (erro) {
        avisar(erro.message, "erro");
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

function avisar(texto, tipo) {
  const node = $("aviso-canal");
  node.textContent = texto || "";
  if (tipo) node.setAttribute("data-tipo", tipo);
  else node.removeAttribute("data-tipo");
}

async function carregarCanais() {
  const dados = await pedir("/api/canais");
  if (dados.semProjeto) return;
  desenharCanais(dados.canais);
  contarVideos();
}

/**
 * Quantos vídeos há em cada canal, e no total.
 *
 * Vem depois da lista, numa chamada à parte: a banca aparece na hora, e os
 * números chegam quando o YouTube responder.
 */
async function contarVideos() {
  try {
    const dados = await pedir("/api/canais/numeros");
    if (dados.erro) return;
    for (const li of document.querySelectorAll("#lista-canais .canal")) {
      const id = li.querySelector(".canal-nome span").textContent;
      const n = dados.numeros[id];
      if (!n) continue;
      li.querySelector(".canal-nome span").textContent =
        `${id}  ·  ${n.videos.toLocaleString("pt-BR")} vídeos`;
    }
    $("conta-canais").textContent =
      `${dados.canais} canais  ·  ${dados.total.toLocaleString("pt-BR")} vídeos`;
  } catch (e) {
    /* sem os números a banca continua servindo: eles são um extra */
  }
}

/* ---------------------------------------------------------------- ligação */

$("forma-projeto").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const aviso = $("aviso-projeto");
  aviso.textContent = "Conferindo…";
  aviso.removeAttribute("data-tipo");
  try {
    await pedir("/api/projeto", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pasta: $("campo-projeto").value.trim() })
    });
    await carregarResumo();
    await carregarCanais();
  } catch (erro) {
    aviso.textContent = erro.message;
    aviso.setAttribute("data-tipo", "erro");
  }
});

$("forma-canal").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const campo = $("campo-canal");
  const ref = campo.value.trim();
  if (!ref) return;

  avisar("Perguntando ao YouTube quem é…");
  const botao = evento.target.querySelector("button");
  botao.disabled = true;
  try {
    const dados = await pedir("/api/canais", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ref })
    });
    campo.value = "";
    desenharCanais(dados.canais);
    const paradas = [];
    paradas.push(dados.nuvem ? "nuvem" : "nuvem NÃO");
    paradas.push(dados.git ? "GitHub" : "GitHub NÃO");
    avisar(
      dados.nuvem
        ? `${dados.canal.nome} entrou na banca (${paradas.join(", ")}). No celular ele aparece na próxima abertura do app.`
        : `${dados.canal.nome} entrou no arquivo, mas a nuvem não respondeu (${dados.erro || "sem detalhe"}). No celular ele só aparece depois.`,
      dados.nuvem ? "bom" : "erro"
    );
  } catch (erro) {
    avisar(erro.message, "erro");
  } finally {
    botao.disabled = false;
  }
});

/* ------------------------------------------------------------ versões */

function emMB(bytes) {
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function avisarVersao(texto, tipo) {
  const node = $("aviso-versao");
  node.textContent = texto || "";
  if (tipo) node.setAttribute("data-tipo", tipo);
  else node.removeAttribute("data-tipo");
}

function desenharReleases(releases) {
  const lista = $("lista-versoes");
  limpar(lista);

  if (!releases || !releases.length) {
    lista.appendChild(el("li", { classe: "vazio", texto: "Nenhuma versão publicada ainda." }));
    return;
  }

  for (const r of releases) {
    const apagar = el("button", { classe: "tirar", type: "button", texto: "Apagar" });
    apagar.addEventListener("click", async () => {
      if (!confirm(`Apagar a versão ${r.tagName}? Quem tentar baixá-la não acha mais.`)) return;
      apagar.disabled = true;
      try {
        const dados = await pedir("/api/versoes", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ versao: r.tagName })
        });
        desenharReleases(dados.releases);
        avisarVersao(`${r.tagName} apagada.`, "bom");
      } catch (erro) {
        avisarVersao(erro.message, "erro");
        apagar.disabled = false;
      }
    });

    const publicado = r.publishedAt ? quando(r.publishedAt) : "";
    lista.appendChild(
      el("li", { classe: "canal" }, [
        el("div", { classe: "canal-nome" }, [
          el("b", { texto: `${r.tagName}${r.isLatest ? "  ·  é a que baixam" : ""}` }),
          el("span", { texto: publicado })
        ]),
        apagar
      ])
    );
  }
}

async function carregarVersoes() {
  const dados = await pedir("/api/versoes");

  const escolha = $("escolha-apk");
  limpar(escolha);
  if (!dados.arquivos.length) {
    escolha.appendChild(el("option", { value: "", texto: "Nenhum APK na pasta ainda" }));
  }
  for (const a of dados.arquivos) {
    escolha.appendChild(
      el("option", { value: a.caminho, texto: `${a.nome} — ${emMB(a.tamanho)} — ${quando(a.em)}` })
    );
  }

  desenharReleases(dados.releases);
  // Sugere a próxima versão, em vez de deixar o campo vazio e recusar na
  // hora de publicar: é o passo que mais se esquece.
  const campo = $("campo-versao");
  if (!campo.value.trim()) campo.value = proximaVersao(dados.releases);
  if (dados.erro) avisarVersao(dados.erro, "erro");
}

/** v1.0.0 na primeira vez; depois, um a mais no último número. */
function proximaVersao(releases) {
  const numeros = (releases || [])
    .map((r) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(r.tagName || ""))
    .filter(Boolean)
    .map((m) => [Number(m[1]), Number(m[2]), Number(m[3])])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2]);
  if (!numeros.length) return "v1.0.0";
  const [maior, meio, menor] = numeros[0];
  return `v${maior}.${meio}.${menor + 1}`;
}

$("botao-pasta").addEventListener("click", async () => {
  try {
    const d = await pedir("/api/versoes/pasta", { method: "POST" });
    avisarVersao(`Pasta aberta: ${d.pasta}`);
  } catch (erro) {
    avisarVersao(erro.message, "erro");
  }
});

$("botao-publicar").addEventListener("click", async () => {
  const caminho = $("escolha-apk").value;
  const versao = $("campo-versao").value.trim();
  if (!caminho) return avisarVersao("Escolha um APK primeiro.", "erro");
  if (!versao) return avisarVersao("Dê um nome à versão, como v1.0.0.", "erro");

  const botao = $("botao-publicar");
  botao.disabled = true;
  avisarVersao("Enviando para o GitHub… leva alguns segundos.");
  try {
    const dados = await pedir("/api/versoes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caminho, versao })
    });
    desenharReleases(dados.releases);
    avisarVersao(
      dados.novo ? `Versão ${versao} publicada.` : `Versão ${versao} teve o APK trocado.`,
      "bom"
    );
    $("campo-versao").value = "";
  } catch (erro) {
    avisarVersao(erro.message, "erro");
  } finally {
    botao.disabled = false;
  }
});

/* -------------------------------------------------------------- o APK */

let olhandoAObra = null;

function contarAObra(dados) {
  const aviso = $("aviso-apk");
  const botao = $("botao-apk");

  if (dados.rodando) {
    botao.disabled = true;
    const ultima = (dados.ultimas || []).slice(-1)[0] || "";
    aviso.textContent = `${dados.passo}…  ${ultima}`.trim();
    aviso.removeAttribute("data-tipo");
    return;
  }

  botao.disabled = false;
  clearInterval(olhandoAObra);
  olhandoAObra = null;

  if (!dados.fim) return;
  if (dados.fim.bom) {
    const mb = (dados.fim.tamanho / 1048576).toFixed(1);
    aviso.textContent = `Pronto: ${mb} MB em ${dados.apk}`;
    aviso.setAttribute("data-tipo", "bom");
  } else {
    aviso.textContent = dados.fim.erro;
    aviso.setAttribute("data-tipo", "erro");
  }
}

$("botao-apk").addEventListener("click", async () => {
  $("botao-apk").disabled = true;
  $("aviso-apk").textContent = "Começando…";
  $("aviso-apk").removeAttribute("data-tipo");
  try {
    await pedir("/api/apk", { method: "POST" });
  } catch (erro) {
    $("aviso-apk").textContent = erro.message;
    $("aviso-apk").setAttribute("data-tipo", "erro");
    $("botao-apk").disabled = false;
    return;
  }
  clearInterval(olhandoAObra);
  olhandoAObra = setInterval(async () => {
    try {
      contarAObra(await pedir("/api/apk"));
    } catch (e) {
      /* o painel pode estar fechando: a próxima volta resolve */
    }
  }, 1500);
});

for (const nome of Object.keys(PAGINAS)) {
  $(`aba-${nome}`).addEventListener("click", () => abrirAba(nome));
}

$("botao-atualizar").addEventListener("click", () => {
  carregarResumo().catch((e) => console.error(e));
  carregarCanais().catch((e) => console.error(e));
});

carregarResumo().catch((erro) => {
  $("selo-nuvem").textContent = erro.message;
  $("selo-nuvem").dataset.estado = "apagada";
});
carregarCanais().catch((erro) => avisar(erro.message, "erro"));
