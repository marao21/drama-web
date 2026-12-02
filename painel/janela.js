"use strict";

/**
 * A janela do painel: o aplicativo de Windows.
 *
 * Por dentro é o mesmo painel de sempre — o servidor sobe aqui mesmo, dentro
 * do processo, e a janela abre nele. Quem clica no ícone não vê terminal,
 * não vê navegador, não digita endereço: vê um programa.
 *
 * A janela não tem menu nem atalho de ferramentas: isto é um programa de uso,
 * não uma página para inspecionar.
 */

const path = require("path");
const { app, BrowserWindow, shell } = require("electron");

const PORTA = Number(process.env.PORTA_PAINEL || 4100);

// Subir o servidor aqui dentro é o que dispensa abrir o terminal antes.
require("./servidor.js");

function abrirJanela() {
  const janela = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: "Painel do MovDrama",
    icon: path.join(__dirname, "icone-painel.ico"),
    // A janela nasce escura: sem isto, pisca branco antes de a tela chegar.
    backgroundColor: "#0b0b10",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      // A tela do painel não precisa de Node, e o que não precisa fica de
      // fora: o que entra ali vem do YouTube e do Supabase, não é nosso.
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  janela.removeMenu();
  janela.loadURL(`http://localhost:${PORTA}/`);
  janela.once("ready-to-show", () => janela.show());

  // Link para fora abre no navegador da pessoa, não dentro do painel.
  janela.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  return janela;
}

app.whenReady().then(() => {
  abrirJanela();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) abrirJanela();
  });
});

app.on("window-all-closed", () => {
  // Fechou a janela, fechou o painel: o servidor dele não fica rodando atrás.
  app.quit();
});
