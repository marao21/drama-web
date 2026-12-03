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
  const resposta = await fetch(`${NUVEM}/rest/v1/canais?select=id,nome,uploads,foto&order=ordem`, {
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
          el("span", { texto: canal.id })
        ]),
        tirar
      ])
    );
  }
}

/** O formato que a função do banco espera. */
function paraSalvar(canais) {
  return canais.map((c) => ({ id: c.id, nome: c.nome, uploads: c.uploads, foto: c.foto || "" }));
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
    const achado = await window.YouTube.acharCanal(ref, CHAVE_YOUTUBE);
    const canais = await lerBanca();
    if (canais.some((c) => c.id === achado.id)) throw new Error(`${achado.nome} já está na banca.`);

    const nova = canais.concat({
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

/* ------------------------------------------------------------- as abas */

const PAGINAS = { resumo: "pagina-resumo", pessoas: "pagina-pessoas", canais: "pagina-canais" };

function abrirAba(nome) {
  for (const [chave, id] of Object.entries(PAGINAS)) $(id).hidden = chave !== nome;
  for (const chave of Object.keys(PAGINAS)) {
    const aba = $(`aba-${chave}`);
    if (chave === nome) aba.dataset.agora = "sim";
    else aba.removeAttribute("data-agora");
  }
  if (nome === "pessoas") carregarPessoas();
  if (nome === "canais") carregarCanais();
}

for (const nome of Object.keys(PAGINAS)) {
  $(`aba-${nome}`).addEventListener("click", () => abrirAba(nome));
}

$("botao-atualizar").addEventListener("click", () => {
  const aberta = Object.keys(PAGINAS).find((n) => !$(PAGINAS[n]).hidden);
  if (aberta === "pessoas") carregarPessoas();
  else if (aberta === "canais") carregarCanais();
  else carregarResumo();
});

if (!NUVEM || !SENHA) {
  avisar("aviso-resumo", "Este app foi montado sem as chaves: refaça com montar-painel-apk.js.", "erro");
} else {
  carregarResumo();
}
