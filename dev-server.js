"use strict";

/**
 * Servidor local de desenvolvimento: serve os arquivos estáticos e roteia
 * /api/<nome> para api/<nome>.js, imitando o ambiente da Vercel.
 *
 *   node dev-server.js   ->  http://localhost:3100
 *
 * A chave da API pode vir do ambiente:
 *   YOUTUBE_API_KEY=AIza... node dev-server.js
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = Number(process.env.PORT || 3100);
const ROOT = __dirname;

/**
 * Lê o .env, se existir, sem depender de biblioteca nenhuma.
 *
 * É onde a chave da API mora durante o desenvolvimento. O arquivo está no
 * .gitignore de propósito: chave não entra em repositório.
 */
(function lerEnv() {
  const arquivo = path.join(ROOT, ".env");
  if (!fs.existsSync(arquivo)) return;
  for (const linha of fs.readFileSync(arquivo, "utf8").split(/\r?\n/)) {
    const limpa = linha.trim();
    if (!limpa || limpa.startsWith("#")) continue;
    const corte = limpa.indexOf("=");
    if (corte < 1) continue;
    const nome = limpa.slice(0, corte).trim();
    const valor = limpa.slice(corte + 1).trim().replace(/^["']|["']$/g, "");
    if (!(nome in process.env)) process.env[nome] = valor;
  }
})();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

/**
 * Esquece tudo que mora em api/, não só o arquivo da função.
 *
 * Recarregar só o handler não adianta: ele faz require das bibliotecas em
 * api/_lib, e essas voltariam do cache do Node, velhas. Limpando a pasta
 * inteira, editar uma biblioteca vale no pedido seguinte, sem reiniciar.
 */
function esquecerApi() {
  const pasta = path.join(ROOT, "api");
  for (const caminho of Object.keys(require.cache)) {
    if (caminho.startsWith(pasta)) delete require.cache[caminho];
  }
}

function enviarJson(res, status, corpo) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(corpo));
}

/** Acrescenta ao res os atalhos que as funções da Vercel usam. */
function enfeitar(res) {
  res.status = (codigo) => {
    res.statusCode = codigo;
    return res;
  };
  res.json = (corpo) => {
    if (!res.getHeader("Content-Type")) {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
    }
    res.end(JSON.stringify(corpo));
    return res;
  };
  res.send = (corpo) => {
    res.end(corpo);
    return res;
  };
  return res;
}

const server = http.createServer(async (req, res) => {
  const parsed = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = decodeURIComponent(parsed.pathname);

  if (pathname.startsWith("/api/")) {
    const nome = pathname.slice(5).replace(/[^\w-]/g, "");
    const arquivo = path.join(ROOT, "api", `${nome}.js`);
    if (!fs.existsSync(arquivo)) {
      enviarJson(res, 404, { erro: `A função /api/${nome} não existe.` });
      return;
    }
    req.query = Object.fromEntries(parsed.searchParams.entries());
    enfeitar(res);
    try {
      esquecerApi();
      await require(arquivo)(req, res);
    } catch (err) {
      console.error(`[api/${nome}]`, err);
      if (!res.headersSent) enviarJson(res, 500, { erro: err.message });
      else res.end();
    }
    return;
  }

  let arquivo = path.join(ROOT, pathname === "/" ? "index.html" : pathname.replace(/^\/+/, ""));

  // Pasta: serve o index.html dela, como a Vercel faz.
  if (fs.existsSync(arquivo) && fs.statSync(arquivo).isDirectory()) {
    arquivo = path.join(arquivo, "index.html");
  }

  if (!arquivo.startsWith(ROOT) || !fs.existsSync(arquivo)) {
    res.statusCode = 404;
    res.end("Not found");
    return;
  }

  res.setHeader("Content-Type", MIME[path.extname(arquivo).toLowerCase()] || "application/octet-stream");
  fs.createReadStream(arquivo).pipe(res);
});

server.listen(PORT, () => {
  console.log(`dev server em http://localhost:${PORT}`);
  if (!process.env.YOUTUBE_API_KEY) {
    console.log("sem YOUTUBE_API_KEY no ambiente: o app vai pedir a chave na tela");
  }
});
