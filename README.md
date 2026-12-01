# MovDrama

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

Sem ela o app não funciona: quem fala com o Google é o servidor, e a chave
não passa pelo navegador de ninguém.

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
index.html              a casca: as três telas do app
assets/style.css        o visual (fundo escuro, capa em pé, acento rosa)
assets/app.js           estado, rotas por hash, desenho das telas e player
assets/conta.js         a conta: entrar, criar, e o que sobe para a nuvem
api/dramas.js           a única porta do app para o YouTube
api/_lib/youtube.js     ponte com a API: cache, erros traduzidos, normalização
api/_lib/canais.js      a banca: os canais que o app mostra
dev-server.js           servidor local que imita o roteamento da Vercel
sw.js                   service worker: guarda só a casca, nunca o catálogo
```

A chave nunca chega ao navegador quando está no ambiente: quem fala com o
Google é `api/dramas.js`, no servidor.

## Telas

1. **Banca** — capas em grade, filtro por canal, favoritos e "continuar
   assistindo".
2. **Novela** — cartaz, descrição e a lista de episódios com duração.
3. **Player** — tela cheia, anterior/próximo, curtida, volta no ponto onde
   parou e o próximo episódio entra sozinho quando o atual acaba.
4. **Conta** — entrar, criar e sair.

## A conta

Assistir não pede conta. A conta guarda o que é da pessoa — onde cada novela
parou, as curtidas e os favoritos — para ela continuar no celular o que
começou no computador.

Fica no Supabase, em três tabelas (`progresso`, `curtidas`, `favoritos`).
Cada linha pertence a um usuário, e a política de acesso só deixa cada um ver
e mexer no que é seu: a chave publicável sozinha não lê nem escreve nada.

```
SUPABASE_URL=https://....supabase.co
SUPABASE_ANON_KEY=sb_publishable_...
```

Sem essas variáveis o app roda igual, só não oferece conta. A senha nunca é
guardada nem registrada aqui: vai direto para o Supabase, e o que fica no
aparelho é a sessão que ele devolve.

Quem assistiu sem conta e depois entra não perde nada: para cada novela vale
o registro mais recente dos dois lados, e curtidas e favoritos se somam.

## A banca

Os canais ficam em `api/_lib/canais.js`, no servidor — ninguém escolhe canal
pelo app. Quem abre encontra a banca pronta, igual para todo mundo.

Para mudar a lista, descubra o canal uma vez:

```
curl "http://localhost:3100/api/dramas?acao=canal&ref=@OCanal"
```

e copie `id`, `nome`, `uploads` e `foto` da resposta para o arquivo. Guardar o
`uploads` junto evita uma consulta ao YouTube a cada abertura do app.
