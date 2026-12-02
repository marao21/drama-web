"""
Desenha o ícone do MovDrama e escreve todos os tamanhos.

    python fazer-icones.py

O ícone é o mesmo em toda parte: o degradê da marca por fundo e, em cima,
um celular em pé com o play dentro — que é o que o app é, novela curta na
vertical. A letra "M" sozinha não diria nada num quadradinho de 48 pixels.

Escreve em dois lugares:
  assets/icon-*.png                      o app na web e o atalho do navegador
  android/app/src/main/res/mipmap-*/     o ícone do APK

No Android o ícone é adaptativo: o sistema recorta a máscara que o aparelho
usa (círculo, quadrado redondo, gota). Por isso o primeiro plano desenha
pequeno no meio da tela — fora do miolo, tudo pode ser cortado.
"""

import os
from PIL import Image, ImageDraw

RAIZ = os.path.dirname(os.path.abspath(__file__))

# O mesmo degradê do nome MovDrama no alto do app.
DE = (255, 46, 99)
ATE = (255, 154, 92)


def degrade(tamanho):
    """Quadrado com o degradê da marca, na diagonal."""
    imagem = Image.new("RGB", (tamanho, tamanho))
    pintor = imagem.load()
    for y in range(tamanho):
        for x in range(tamanho):
            # Diagonal: canto de cima à esquerda rosa, de baixo à direita laranja.
            t = (x + y) / (2 * (tamanho - 1))
            pintor[x, y] = tuple(round(DE[i] + (ATE[i] - DE[i]) * t) for i in range(3))
    return imagem


def celular(lado, cor_do_play):
    """
    A figura: um celular em pé com o play dentro.

    Devolve uma camada do tamanho pedido, para ser colada por cima do fundo.
    Quando `cor_do_play` é None o play é um buraco no branco — o degradê de
    baixo aparece por ele, e a figura continua legível do tamanho de uma
    unha. Num primeiro plano transparente isso não serve, porque por baixo
    não há degradê nenhum: aí o play vai pintado.
    """
    camada = Image.new("RGBA", (round(lado), round(lado)), (0, 0, 0, 0))
    pintor = ImageDraw.Draw(camada)
    meio = lado / 2

    largura, altura, raio = lado * 0.54, lado * 0.8, lado * 0.14
    pintor.rounded_rectangle(
        [meio - largura / 2, meio - altura / 2, meio + largura / 2, meio + altura / 2],
        radius=raio,
        fill=(255, 255, 255, 255)
    )

    base = lado * 0.26
    alto = lado * 0.31
    x0 = meio - base * 0.42
    pintor.polygon(
        [(x0, meio - alto / 2), (x0 + base, meio), (x0, meio + alto / 2)],
        fill=cor_do_play + (255,) if cor_do_play else (0, 0, 0, 0)
    )
    return camada


def icone_cheio(tamanho, formato):
    """
    O ícone inteiro, com fundo.

    formato: "quadrado" (cantos arredondados), "circulo" ou "cheio" (sem
    recorte nenhum, para quem já recorta sozinho).
    """
    fundo = degrade(tamanho).convert("RGBA")
    tela = Image.new("RGBA", (tamanho, tamanho), (0, 0, 0, 0))

    mascara = Image.new("L", (tamanho, tamanho), 0)
    corte = ImageDraw.Draw(mascara)
    if formato == "circulo":
        corte.ellipse([0, 0, tamanho - 1, tamanho - 1], fill=255)
    elif formato == "quadrado":
        corte.rounded_rectangle([0, 0, tamanho - 1, tamanho - 1], radius=tamanho * 0.22, fill=255)
    else:
        corte.rectangle([0, 0, tamanho - 1, tamanho - 1], fill=255)

    tela.paste(fundo, (0, 0), mascara)

    lado = tamanho * 0.58
    figura = celular(lado, None)
    canto = round((tamanho - lado) / 2)
    # alpha_composite, e não paste: o buraco do play precisa apagar o branco
    # sem apagar o degradê que está por baixo dele.
    tela.alpha_composite(figura, (canto, canto))
    return tela


def primeiro_plano(tamanho):
    """
    Só a figura, para o ícone adaptativo: o Android põe o fundo por baixo.

    Desenha pequena no meio porque o sistema recorta a máscara do aparelho —
    círculo, quadrado redondo, gota — e fora do miolo tudo pode sumir.
    """
    tela = Image.new("RGBA", (tamanho, tamanho), (0, 0, 0, 0))
    lado = tamanho * 0.46
    canto = round((tamanho - lado) / 2)
    tela.alpha_composite(celular(lado, DE), (canto, canto))
    return tela


def gravar(imagem, caminho):
    destino = os.path.join(RAIZ, caminho)
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    imagem.save(destino, "PNG")
    print(caminho, imagem.size)


# ---- a web: o atalho do navegador e o manifesto
for tamanho in (32, 180, 192, 512):
    gravar(icone_cheio(tamanho, "quadrado"), f"assets/icon-{tamanho}.png")

# O maskable é recortado pelo sistema: desenha de borda a borda.
gravar(icone_cheio(512, "cheio"), "assets/icon-maskable-512.png")

# ---- o APK
DENSIDADES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
for nome, escala in DENSIDADES.items():
    pasta = f"android/app/src/main/res/mipmap-{nome}"
    legado = round(48 * escala)
    gravar(icone_cheio(legado, "quadrado"), f"{pasta}/ic_launcher.png")
    gravar(icone_cheio(legado, "circulo"), f"{pasta}/ic_launcher_round.png")
    gravar(primeiro_plano(round(108 * escala)), f"{pasta}/ic_launcher_foreground.png")


# ---- a tela de abertura do APK
#
# Vinha branca, do molde do Capacitor: um clarão branco antes de cair no app,
# que é escuro. Agora abre no mesmo fundo do app, com a marca no meio.
FUNDO_APP = (11, 11, 16)

ABERTURAS = {
    "drawable": (480, 320),
    "drawable-land-mdpi": (480, 320),
    "drawable-land-hdpi": (800, 480),
    "drawable-land-xhdpi": (1280, 720),
    "drawable-land-xxhdpi": (1600, 960),
    "drawable-land-xxxhdpi": (1920, 1280),
    "drawable-port-mdpi": (320, 480),
    "drawable-port-hdpi": (480, 800),
    "drawable-port-xhdpi": (720, 1280),
    "drawable-port-xxhdpi": (960, 1600),
    "drawable-port-xxxhdpi": (1280, 1920)
}

for pasta, (largura, altura) in ABERTURAS.items():
    tela = Image.new("RGBA", (largura, altura), FUNDO_APP + (255,))
    lado = min(largura, altura) * 0.3
    selo = icone_cheio(round(lado), "quadrado")
    tela.alpha_composite(selo, (round((largura - lado) / 2), round((altura - lado) / 2)))
    gravar(tela, f"android/app/src/main/res/{pasta}/splash.png")


# ---- o ícone do painel
#
# A mesma figura do app, para não parecerem dois produtos, com uma engrenagem
# no canto dizendo que ali é a sala de controle, e não o app de assistir.
def engrenagem(pintor, cx, cy, raio, cor):
    """Roda dentada simples: um círculo com dentes e um furo no meio."""
    import math

    dentes = 7
    for i in range(dentes):
        a = (2 * math.pi / dentes) * i
        largura = raio * 0.38
        px = cx + math.cos(a) * raio * 0.92
        py = cy + math.sin(a) * raio * 0.92
        pintor.ellipse([px - largura / 2, py - largura / 2, px + largura / 2, py + largura / 2], fill=cor)
    pintor.ellipse([cx - raio * 0.78, cy - raio * 0.78, cx + raio * 0.78, cy + raio * 0.78], fill=cor)
    furo = raio * 0.3
    pintor.ellipse([cx - furo, cy - furo, cx + furo, cy + furo], fill=(0, 0, 0, 0))


def icone_do_painel(tamanho):
    tela = icone_cheio(tamanho, "quadrado")
    selo = Image.new("RGBA", (tamanho, tamanho), (0, 0, 0, 0))
    pintor = ImageDraw.Draw(selo)

    # O selo fica no canto de baixo à direita, sobre um disco escuro: assim a
    # engrenagem se lê mesmo em cima do degradê claro.
    raio = tamanho * 0.115
    cx = tamanho * 0.775
    cy = tamanho * 0.775
    disco = raio * 1.5
    pintor.ellipse([cx - disco, cy - disco, cx + disco, cy + disco], fill=(11, 11, 16, 255))
    engrenagem(pintor, cx, cy, raio, (255, 255, 255, 255))

    tela.alpha_composite(selo)
    return tela


gravar(icone_do_painel(512), "painel/icone-painel.png")

# O Windows quer .ico, com todos os tamanhos dentro do mesmo arquivo.
ico = icone_do_painel(256)
caminho_ico = os.path.join(RAIZ, "painel", "icone-painel.ico")
ico.save(caminho_ico, "ICO", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print("painel/icone-painel.ico")
