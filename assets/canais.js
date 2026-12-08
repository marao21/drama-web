"use strict";

/**
 * A banca: os canais que o app mostra.
 *
 * Quem abre o app não escolhe canal nenhum — abre e já encontra a banca
 * pronta. Para mudar a lista, use o painel (node painel/servidor.js) ou
 * mexa aqui e publique de novo.
 *
 * O "uploads" é a playlist automática com tudo que o canal já postou. Está
 * guardado junto de propósito: com ele na mão, o app não precisa perguntar
 * ao YouTube quem é o canal antes de buscar as novelas, e cada abertura do
 * app sai uma chamada mais barata.
 */
const CANAIS = [
  {
    tipo: "canal",
    id: "UCOBZraFE0kXYHewpRm-F8ZA",
    nome: "Rei do Caos",
    uploads: "UUOBZraFE0kXYHewpRm-F8ZA",
    foto:
      "https://yt3.ggpht.com/GBdHGQBzIAInHVH8QwQE1f1TS8o9TQAB6rPJeZLcswh_lsCoNeyJvVtbWoHc5G6i3zykc1C_=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UC-IUjArXfwegbE4tHOsXWVA",
    nome: "BoraDrama",
    uploads: "UU-IUjArXfwegbE4tHOsXWVA",
    foto:
      "https://yt3.ggpht.com/H8s4p3_EgLh6Nla1uZVa70RhJri69RWR00QhX3F0HpXB7ntc2p-feHSAZoJ6lEN2fyAjq_ds5w=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCJF4JUZ7nVnuvGRTaAqNGqQ",
    nome: "Chicha Drama",
    uploads: "UUJF4JUZ7nVnuvGRTaAqNGqQ",
    foto:
      "https://yt3.ggpht.com/202CIjS6GskDcT2fe9Bblxx_HzcUSFMDqhd_Q47jrvfMni6-XWW16TNm9PxZB5YuXOhPluAO4w=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCJyC52IDiEZEKfg_VZLucNw",
    nome: "Drama de Maria",
    uploads: "UUJyC52IDiEZEKfg_VZLucNw",
    foto:
      "https://yt3.ggpht.com/oKdaTgM-a0Vka4CwFVmtsWDYCNDRPz4gmgmfrYIhhQCmNsm1dCjvIG9Pd_KO5yE_J7CN4kK4PNk=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCGHC9Ra05XfjDvg6gEE6BZw",
    nome: "Teatro da Ternura",
    uploads: "UUGHC9Ra05XfjDvg6gEE6BZw",
    foto:
      "https://yt3.ggpht.com/oGde1xMUS4xh6kxQEcqh3UiC2AaVmvXiRAtTIgr6dNyqM8VCVqTsMlqtqEXSO5Rrn6fRj2IDwA=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCwpFJrSmsmqBvxV8VRsAOTw",
    nome: "Teatro Chang'an",
    uploads: "UUwpFJrSmsmqBvxV8VRsAOTw",
    foto:
      "https://yt3.ggpht.com/13LOoazOTHtVxW7dk1V30FsXteXs7N4wIWYsAiUF5cwPeQo8RIF1HctKHR5Wbuzbf8orYsfxeA=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UC20f3DdBMPOWfjB5aPCaeZw",
    nome: "Cine Cola Curto",
    uploads: "UU20f3DdBMPOWfjB5aPCaeZw",
    foto:
      "https://yt3.ggpht.com/KYUIxyQg60JXwEjBdtMRCg097zcbK36BO-mxnmJpT4x_Rga2NfOvLj94wS-APmyhZJSsn5ylR2g=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCr_XswSO_AiUKEgT4FGXATQ",
    nome: "Flor da Vida",
    uploads: "UUr_XswSO_AiUKEgT4FGXATQ",
    foto:
      "https://yt3.ggpht.com/ncJ5qL4-2XFklgS556-ve2OIQ6xGjBfYUmfTiB-AMOCBjHNEpGGw00iw8fBvweqdVp1KAQBe8g=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCzet8rYNRU2Z2W3NGInAyig",
    nome: "Eco das Histórias",
    uploads: "UUzet8rYNRU2Z2W3NGInAyig",
    foto:
      "https://yt3.ggpht.com/lYhZG7oHRjKcHsVw6pVVLiR7vBT8xSyu9eWntwuZiGqg5ZX3qjDfCO1zLhUYG0b0As8OFi8906I=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCTeoJrO4_Bc3pECbpdn76yQ",
    nome: "Drama Romance Doce - Português",
    uploads: "UUTeoJrO4_Bc3pECbpdn76yQ",
    foto:
      "https://yt3.ggpht.com/uhH_WNt6I5Gykm1JGoxWGOqXijGbpSUZlf_uV5WeLgwo7Sv3yqlnW1TtnEXTLYBqrCp3FW0dCA=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCYIME5pGQ52TAoef2BrCnZQ",
    nome: "Narak Novelas",
    uploads: "UUYIME5pGQ52TAoef2BrCnZQ",
    foto:
      "https://yt3.ggpht.com/M0hm8yf_Y2zjn7nN7oUOhVzQROGRdvDdoi4U3JsbtQv0SyOH_xCTAf7Fj9GXfU4BXyXEjQkC=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCKAH7rpdqhprfzvv4cB5CJA",
    nome: "阿满讲故事Drama",
    uploads: "UUKAH7rpdqhprfzvv4cB5CJA",
    foto:
      "https://yt3.ggpht.com/nw_-_QViGH2Y2pYbXGyrJROg8V_zc_Ri-M6Wxj7kSMuN3Cv1qzoMo-qVQOjOI2WZ_6KNztDXMrc=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCpatjnnqUU3ATzsLsPtwFNw",
    nome: "Northframe Original Minidrama",
    uploads: "UUpatjnnqUU3ATzsLsPtwFNw",
    foto:
      "https://yt3.ggpht.com/IAatZRSxtBS-QSwpRNiPsyraJ9s9P4U_Cy2M5HzqAJEubH1VXa4X1icTKxTqgHvH8PcqCQcZ6Q=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCNoc_KuNiiKgRO54pTcpC8w",
    nome: "Fatal Kiss Drama",
    uploads: "UUNoc_KuNiiKgRO54pTcpC8w",
    foto:
      "https://yt3.ggpht.com/kpdqk9D8pcJMkwdNtlu4NKzn8hqBfeYYxqX57EFTi7lIkV_0lqa7J3h51ll2PkNZLGq3UpxR=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCoJ8ApmkULNnyzWA5nhk2Cg",
    nome: "Era One",
    uploads: "UUoJ8ApmkULNnyzWA5nhk2Cg",
    foto:
      "https://yt3.ggpht.com/I1yWvFyW4XoHXrtSZf7ttCOhlVWhY0J612QLwevAN6yf4Bg4GwL3kwviIlrI8cpWT-y61w7YVQ=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UC5T0BVlu1xllZbDTWkibGMg",
    nome: "Destinos Cruzados | Novelas e Doramas",
    uploads: "UU5T0BVlu1xllZbDTWkibGMg",
    foto:
      "https://yt3.ggpht.com/zC7I76zlL78CGEq9P0WWPZNX1BlsW3-gazY7Yi67-1h6uPeUH-Jlx6irT6nbgSXCsX070Qik2Q=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCmj4maLnK_K6SicgTRZuRiQ",
    nome: " Mini Dramas de Poder",
    uploads: "UUmj4maLnK_K6SicgTRZuRiQ",
    foto:
      "https://yt3.ggpht.com/g5EF1haH8mzfwJlcer-2CCgUJII9sdHEe5JglvbAuayPfkj5AEstBOY8rq00hAvcmsseWGxhjWA=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCF-yHmXbMKxxTPD9gD4o8zw",
    nome: "Dark Age Datacore",
    uploads: "UUF-yHmXbMKxxTPD9gD4o8zw",
    foto:
      "https://yt3.ggpht.com/8MfWsD2Kwmpp6jkrfkcQcsfltux2sjMvmkAK9rmkgQuaC2akRKelTi9h3EcmRKEp2Ru-WaEscg=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCn8iB5HDRqXoINt7LWPeYVw",
    nome: "Vida Drama",
    uploads: "UUn8iB5HDRqXoINt7LWPeYVw",
    foto:
      "https://yt3.ggpht.com/Y0g5F21jkQTXYk_J363Ax9v2iEe6i7SpOH8FIvDwrHLOURN-Q72yLfpSc_EZ0LjFATmp6tGNrQ=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UC2gbu9rIBpjZ1yJ79Of-_-A",
    nome: "辰曜剧场TV",
    uploads: "UU2gbu9rIBpjZ1yJ79Of-_-A",
    foto:
      "https://yt3.ggpht.com/-UYER5cLUc_Zl89_nLhY5tFRasBXeEL7CLG89JJ2XQFp_vvo17BEsi3BH6wTcFU11AARW8ikuw=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCVhzwawOpbEvgYv9I__aHtA",
    nome: "洛洛短剧DramaClub",
    uploads: "UUVhzwawOpbEvgYv9I__aHtA",
    foto:
      "https://yt3.ggpht.com/KYIzzfnHf9sj89KewWoe4d53cNtMkHP04LgppveGW0pCryF7ZyrHPzaSy5H9zwJLvXpUMG5Jo0A=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCN98qw5p418Hh_plk8X0CbA",
    nome: "霸天短剧",
    uploads: "UUN98qw5p418Hh_plk8X0CbA",
    foto:
      "https://yt3.ggpht.com/QsqncF3f0RQ24j1-RRymDWnQ9ClXrIBoPrVxRboOXVrLU0fNPBPR3gD7PUFH1PG-20117K5EprM=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCmRJhVvUTo2ZJYdbwY8ifMQ",
    nome: "Ascensão do Rei",
    uploads: "UUmRJhVvUTo2ZJYdbwY8ifMQ",
    foto:
      "https://yt3.ggpht.com/s_pjnF1dC-EuwK5kxB_mF5gGwROYkI4xYlGPLIex7_dx-PwPJxRYJ6G4djCcp4TRAKJJOUrBUA=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCgxf1xvw1Ecf-eyrAOogcAQ",
    nome: "Short Drama Treasury",
    uploads: "UUgxf1xvw1Ecf-eyrAOogcAQ",
    foto:
      "https://yt3.ggpht.com/vepsA7wQ61AsSzyfhQSpIImKWi9qT4bIaOwkp70Ld_6OI1drryA2oTy7PY57RJ4uShCtjPyJfFg=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "vid:dqCGNrQ6N_o",
    nome: "She Gave Birth to a Dragon | The Mothers Monster | Full Fantasy Movie 4K",
    uploads: undefined,
    foto:
      "https://i.ytimg.com/vi/dqCGNrQ6N_o/maxresdefault.jpg"
  },
  {
    tipo: "canal",
    id: "UCte9lcLoTgCzR67eKJGV4lQ",
    nome: "초능력 드라마",
    uploads: "UUte9lcLoTgCzR67eKJGV4lQ",
    foto:
      "https://yt3.ggpht.com/pGdKF6Y1HcdbhJQ66mfUEScoSb4hMexOIZbr4F8XpRzx5Frs9pRcmjJj5BslJRp7woh-PxB3LA=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCVRGRH2goft4HQ6fWkq-j7g",
    nome: "Choque de Drama",
    uploads: "UUVRGRH2goft4HQ6fWkq-j7g",
    foto:
      "https://yt3.ggpht.com/oatUk3nrQOJRJrUEitycqxFoXuFGzMUCxqBf_u9yUbqAhNk0DbOe8QHy_2MF_8YAHkkJ9-AliyY=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCfnX8yZaR48dj6_M7X4nZfQ",
    nome: "The Department of O.O.P.S.",
    uploads: "UUfnX8yZaR48dj6_M7X4nZfQ",
    foto:
      "https://yt3.ggpht.com/KCqE6e6qWNUgnex3UMtHIWUCi1tIazQqjkKIP7IAaM14jKPopeOSx1eDP70mgcRFrzHlQC-C=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCQnhXRLVlz161PmIuqA9e4A",
    nome: "MYTHRA",
    uploads: "UUQnhXRLVlz161PmIuqA9e4A",
    foto:
      "https://yt3.ggpht.com/XQfFHrgoDvATJARCP7BUG5lLtq_Rky6MWiEXu-KcFDo4-RZL2XqNu0NLmgi-pIO5Xyh0OTjWqw=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCqV2EHu3MkJotRqscO1bY-w",
    nome: "CANTO DA NOVELA",
    uploads: "UUqV2EHu3MkJotRqscO1bY-w",
    foto:
      "https://yt3.ggpht.com/2GggDajQnTI0eqHguCO5ays6SgXpKCx9TAEw_iTC0OI_X5bYE-MI5qEsKb-nyo1kITXJaDL5DjM=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCVlkX4WJavfyIsrtMBk8MhA",
    nome: "Tramas de Ouro TV",
    uploads: "UUVlkX4WJavfyIsrtMBk8MhA",
    foto:
      "https://yt3.ggpht.com/xzLJWh4YGw4ECCIMES4UhtNcKlfDHpJ_H1zGNj6G9oDWJesM8mTNm7WtDtmOBngV1GqjHC-7lw=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UC3aXSzi7T64FlDj6htssKTg",
    nome: "Drama Incrível",
    uploads: "UU3aXSzi7T64FlDj6htssKTg",
    foto:
      "https://yt3.ggpht.com/RKTHDToJQzttP3PNPQyHtcv_32SGCxXbEss5s3Ad5UfDHV6c1FVigJkjFy6LFHt3g9SSxsU=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCuKKb8fNg_Ta7N5d-2RFrlw",
    nome: "PortuFilmes",
    uploads: "UUuKKb8fNg_Ta7N5d-2RFrlw",
    foto:
      "https://yt3.ggpht.com/TXMlTXpXpqOSG14tx2GEXK4VkgCuXLylLM-M0ohoNYapb8VQ-tI7u1AFw7n8sfGE8G7kondS=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCixjLki-rGrBz1U8OQ5CSDw",
    nome: "宇宙剧场",
    uploads: "UUixjLki-rGrBz1U8OQ5CSDw",
    foto:
      "https://yt3.ggpht.com/i1PIci0AVtPjEkDPOSVTFK26IVR3rsOBGOEWU_E9NcfYouwBT6R1HeFcWcKpu4HsX7z3QRJduA=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCk7xi8h9uHRQ8TvmPgQKmdw",
    nome: "Sueño TV",
    uploads: "UUk7xi8h9uHRQ8TvmPgQKmdw",
    foto:
      "https://yt3.ggpht.com/HX8FaeqarM21Ul8ug_nqvden4uYN-j03CKeuzaWykrDWkpEj8qj0TAgTrvOYzib-GI6urjaeyg=s800-c-k-c0x00ffffff-no-rj"
  },
  {
    tipo: "canal",
    id: "UCP5EtTAuQC6KGpc0jsFW21Q",
    nome: "有夠扯爽劇",
    uploads: "UUP5EtTAuQC6KGpc0jsFW21Q",
    foto:
      "https://yt3.ggpht.com/4dxsofNqefBypZ7UjTbVQsybO_WPiAB327lACIAZ_irBZa-FbtIrqJx16EZIdr7_CKfWZveo=s800-c-k-c0x00ffffff-no-rj"
  }
];

if (typeof module !== "undefined" && module.exports) module.exports = { CANAIS };
else if (typeof window !== "undefined") window.CANAIS = CANAIS;
