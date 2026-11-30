# drama-web

App de novelinhas de drama em episódios curtos: capas em grade, tela da novela
com a lista de episódios e play que emenda um episódio no outro.

## Como ele consegue os vídeos e as capas

Pela **YouTube Data API v3**, e só por ela:

- a **playlist** de um canal é uma novela, e a capa dela é o cartaz;
- cada **vídeo** da playlist é um episódio, com título, miniatura e duração;
- o vídeo toca no **player oficial do YouTube** (IFrame Player API), embutido na
  tela.

Nada é baixado, copiado ou rehospedado aqui. O vídeo sai sempre dos servidores
do YouTube, a visualização conta para o canal e a monetização continua com quem
publicou — que é o uso previsto nos termos da API e do player embutido.

Por isso o app **não** traz um catálogo pronto de ReelShort ou DramaBox: o
acervo desses apps é protegido por direito autoral. Você monta a sua banca
apontando para canais que publicam no YouTube.

## Rodando

```
node dev-server.js
```

Abre em `http://localhost:3100`. A chave da API pode vir do ambiente:

```
YOUTUBE_API_KEY=AIza... node dev-server.js
```

Sem ela, o app pede a chave na primeira tela e guarda no aparelho — bom para
testar, mas em produção prefira a variável de ambiente.

## A chave da API

1. Crie um projeto em [console.cloud.google.com](https://console.cloud.google.com/).
2. Ative a **YouTube Data API v3**.
3. Gere uma chave em *Credenciais* e restrinja ela ao seu domínio.
4. Na Vercel, guarde como `YOUTUBE_API_KEY` nas variáveis de ambiente.

A cota é de **10.000 unidades por dia**, de graça. Cada listagem custa 1
unidade, então o limite real é alto — e o servidor ainda guarda cada resposta
por 15 minutos (em memória e na CDN) para não gastar à toa.

## Estrutura

```
index.html              a casca: as cinco telas do app
assets/style.css        o visual (fundo escuro, capa em pé, acento rosa)
assets/app.js           estado, rotas por hash, desenho das telas e player
api/dramas.js           a única porta do app para o YouTube
api/_lib/youtube.js     ponte com a API: cache, erros traduzidos, normalização
dev-server.js           servidor local que imita o roteamento da Vercel
sw.js                   service worker: guarda só a casca, nunca o catálogo
```

A chave nunca chega ao navegador quando está no ambiente: quem fala com o
Google é `api/dramas.js`, no servidor.

## Telas

1. **Primeira vez** — chave da API e o primeiro canal.
2. **Banca** — capas em grade, filtro por canal, favoritos e "continuar
   assistindo".
3. **Novela** — cartaz, descrição e a lista de episódios com duração.
4. **Player** — tela cheia, anterior/próximo, e o próximo episódio entra
   sozinho quando o atual acaba.
5. **Canais** — adicionar e tirar canais, e guardar a chave.

Aceita, no campo de canal: `@arroba`, link do canal, ID `UC...`, link de
playlist ou o ID `PL...` solto.
