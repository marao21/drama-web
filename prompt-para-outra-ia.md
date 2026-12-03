# Como o MovDrama acha os vídeos

Cole este texto na outra IA. Ele descreve, sem esconder nada, de onde vem
cada coisa que aparece na tela do app.

As duas chaves estão no arquivo `chaves-para-colar.js`, nesta mesma pasta.
Cole os valores no lugar de `SUA_CHAVE_YOUTUBE` e `SUA_CHAVE_ANON` — eu não
escrevo chave em texto que vai para outro serviço.

---

## O que o app precisa fazer

O app não guarda vídeo nenhum. Ele monta a tela com duas fontes: a lista de
canais, que vem do Supabase, e os vídeos de cada canal, que vêm da API do
YouTube na hora.

### 1. A lista de canais

```
GET https://kvimkzcvwbhrqllnxhsm.supabase.co/rest/v1/canais?select=id,nome,uploads,foto&order=ordem
Headers:
  apikey: SUA_CHAVE_ANON
  Authorization: Bearer SUA_CHAVE_ANON
```

Devolve algo assim:

```json
[
  { "id": "UCOBZraFE0kXYHewpRm-F8ZA",
    "nome": "Rei do Caos",
    "uploads": "UUOBZraFE0kXYHewpRm-F8ZA",
    "foto": "https://yt3.ggpht.com/..." }
]
```

O campo `uploads` é a playlist automática do canal, com tudo que ele já
postou. É por ela que se buscam os vídeos — não por busca de texto.

Essa tabela é escrita por um painel de controle. Ler a lista toda vez que o
app abre é o que faz um canal novo aparecer sem reinstalar o aplicativo.

### 2. Os vídeos de cada canal

Para cada canal da lista, com o `uploads` dele:

```
GET https://www.googleapis.com/youtube/v3/playlistItems
    ?part=snippet,contentDetails
    &playlistId=UUOBZraFE0kXYHewpRm-F8ZA
    &maxResults=50
    &key=SUA_CHAVE_YOUTUBE
```

Cada item traz `contentDetails.videoId`, `snippet.title`, as miniaturas em
`snippet.thumbnails` e a data em `contentDetails.videoPublishedAt`. Para as
páginas seguintes, repita passando `pageToken=` com o `nextPageToken` da
resposta.

Descarte os itens cujo título é `Private video` ou `Deleted video`: são
vídeos que saíram do ar e vêm vazios.

### 3. Duração e visualizações

Junte até 50 ids de vídeo numa chamada só — custa o mesmo que uma:

```
GET https://www.googleapis.com/youtube/v3/videos
    ?part=contentDetails,statistics
    &id=id1,id2,id3,...
    &key=SUA_CHAVE_YOUTUBE
```

`contentDetails.duration` vem no formato ISO 8601 (`PT1H35M58S`), então
precisa ser convertido para segundos. `statistics.viewCount` e `likeCount`
são os números que aparecem no cartaz.

### 4. Tocar

O vídeo nunca sai do YouTube. Use o player embutido (IFrame Player API),
passando o id e o segundo de início:

```javascript
new YT.Player("alvo", {
  videoId: "abc123",
  playerVars: {
    autoplay: 1,
    start: 0,
    playsinline: 1,
    rel: 0,
    controls: 0,        // os controles são do app
    iv_load_policy: 3,  // sem cartões do canal por cima
    disablekb: 1,
    cc_load_policy: 0   // sem legenda
  }
});
```

Importante: não cubra nem esconda a identificação do player do YouTube (o
logo, o nome do canal, o botão de compartilhar, que aparecem com o vídeo
pausado). Os termos da API proíbem, e a punição é o cancelamento da chave —
que derruba o app inteiro.

### 5. Episódios curtos

Cada canal publica a novela inteira num vídeo só, de uma hora e meia ou
mais. O app serve isso em capítulos de 2 a 5 minutos, cortados a partir da
duração — nunca exatamente 2 nem 5 minutos, que denuncia a máquina.

O corte precisa ser **o mesmo em qualquer aparelho**, senão o ponto guardado
("você parou no episódio 12") apontaria para outra cena em cada celular.
Para isso, o sorteio nasce de um número tirado do próprio id do vídeo:

```javascript
const EP_MIN_S = 125;
const EP_MAX_S = 295;
const EP_ALVO_S = 205;

function sementeDe(texto) {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function sorteador(semente) {
  let x = semente || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x / 4294967296;
  };
}

function fatiarEmEpisodios(totalSegundos, semente) {
  const total = Math.floor(totalSegundos || 0);
  if (total < EP_MIN_S * 2) return [{ inicio: 0, fim: total, segundos: total }];

  let n = Math.max(1, Math.round(total / EP_ALVO_S));
  while (total / n > EP_MAX_S) n++;
  while (n > 1 && total / n < EP_MIN_S) n--;

  const sorte = sorteador(semente);
  const partes = [];
  let usado = 0;
  for (let i = 0; i < n - 1; i++) {
    const faltam = n - 1 - i;
    const sobra = total - usado;
    const piso = Math.max(EP_MIN_S, Math.ceil(sobra - faltam * EP_MAX_S));
    const teto = Math.min(EP_MAX_S, Math.floor(sobra - faltam * EP_MIN_S));
    const dura = teto <= piso ? piso : piso + Math.floor(sorte() * (teto - piso + 1));
    partes.push({ inicio: usado, fim: usado + dura, segundos: dura });
    usado += dura;
  }
  partes.push({ inicio: usado, fim: total, segundos: total - usado });
  return partes;
}

// uso: fatiarEmEpisodios(duracaoEmSegundos, sementeDe(videoId))
```

Tocar o episódio N é dar play no mesmo vídeo começando em `inicio` e passar
ao próximo capítulo ao chegar em `fim` — o vídeo continua, quem troca é o
app.

## A cota

A chave do YouTube tem 10.000 unidades por dia, e a conta é da chave, não do
aplicativo. Cada página de 50 vídeos custa 1 unidade, e a chamada de duração
custa mais 1. Dois aplicativos lendo os mesmos canais gastam o dobro, e
quando a cota acaba os dois param juntos.
