"use strict";

/**
 * A única porta que o app de dramas usa para falar com o YouTube.
 *
 * Ações:
 *   /api/dramas?acao=canais                  -> a banca fixa e o endereço da conta
 *   /api/dramas?acao=canal&ref=@algum        -> acha o canal (ou a playlist colada)
 *   /api/dramas?acao=series&canal=UC...      -> as novelas daquele canal
 *   /api/dramas?acao=playlist&id=PL...       -> uma novela avulsa
 *   /api/dramas?acao=episodios&playlist=PL.. -> os episódios, com duração
 */

const yt = require("./_lib/youtube");
const { CANAIS } = require("./_lib/canais");

/**
 * Onde fica a conta de quem assiste.
 *
 * A chave publicável do Supabase é feita para ficar exposta no navegador: é
 * ela que identifica o projeto. Quem protege os dados é a política de acesso
 * das tabelas, que só deixa cada pessoa ver e mexer nas linhas dela. Sem
 * estas variáveis o app roda igual, só não oferece conta.
 */
function enderecoDaNuvem() {
  const url = (process.env.SUPABASE_URL || "").trim();
  const chave = (process.env.SUPABASE_ANON_KEY || "").trim();
  return url && chave ? { url, chave } : null;
}

/** Chave do ambiente; em último caso, a que a pessoa guardou no aparelho. */
function pegarChave(req) {
  const daPagina = ((req.query && req.query.chave) || "").trim();
  return process.env.YOUTUBE_API_KEY || daPagina;
}

module.exports = async function handler(req, res) {
  const q = req.query || {};
  // A banca é fixa e não custa chave nenhuma: responde antes de tudo.
  if (q.acao === "canais") {
    res.setHeader("Cache-Control", "public, s-maxage=900, stale-while-revalidate=3600");
    res.status(200).json({ canais: CANAIS, nuvem: enderecoDaNuvem() });
    return;
  }

  const chave = pegarChave(req);

  if (!chave) {
    res.status(400).json({
      erro: "Falta a chave da YouTube Data API v3. Guarde ela no app ou na variável YOUTUBE_API_KEY.",
      codigo: "sem_chave"
    });
    return;
  }

  try {
    let corpo;

    switch (q.acao) {
      case "canal": {
        const achado = await yt.acharCanal(q.ref, chave);
        if (achado.playlistSolta) {
          // A pessoa colou o link de uma novela, não de um canal.
          const serie = await yt.umaPlaylist(achado.playlistSolta, chave);
          corpo = { tipo: "playlist", serie };
        } else {
          corpo = { tipo: "canal", canal: achado };
        }
        break;
      }

      case "series": {
        if (!q.canal) throw yt.falha(400, "Diga de qual canal.", "sem_canal");
        corpo = await yt.seriesDoCanal(q.canal, chave, q.pagina, q.uploads);
        break;
      }

      case "playlist": {
        if (!q.id) throw yt.falha(400, "Diga qual playlist.", "sem_playlist");
        corpo = { serie: await yt.umaPlaylist(q.id, chave) };
        break;
      }

      case "episodios": {
        if (!q.playlist) throw yt.falha(400, "Diga de qual novela.", "sem_playlist");
        corpo = await yt.episodiosDaPlaylist(q.playlist, chave, q.pagina);
        break;
      }

      default:
        throw yt.falha(400, "Ação desconhecida.", "acao_invalida");
    }

    // A CDN guarda por 15 minutos e serve a cópia velha enquanto renova:
    // é o que protege a cota da API nos horários de pico.
    res.setHeader("Cache-Control", "public, s-maxage=900, stale-while-revalidate=3600");
    res.status(200).json(corpo);
  } catch (err) {
    res.status(err.status || 500).json({ erro: err.message, codigo: err.codigo || "erro" });
  }
};
