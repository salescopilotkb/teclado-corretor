"""Acha a setinha coral do menu num print do teclado (teste no emulador).

A setinha é o círculo coral mais alto na faixa da direita da parte de baixo da tela
(o Enter, também coral, fica mais embaixo). Imprime "x y" do centro, ou nada.
"""
import sys

from PIL import Image


def coral(p):
    r, g, b = p[:3]
    return r > 200 and 70 < g < 160 and 50 < b < 140 and r - g > 70


def main(path):
    img = Image.open(path).convert("RGB")
    w, h = img.size
    px = img.load()
    x0, y0, y1 = int(w * 0.82), int(h * 0.45), int(h * 0.97)
    rows = []
    for y in range(y0, y1, 2):
        xs = [x for x in range(x0, w, 2) if coral(px[x, y])]
        if len(xs) >= 6:
            rows.append((y, xs))
    if not rows:
        return
    top = rows[0][0]
    blob = [(y, xs) for y, xs in rows if y - top < int(h * 0.04)]
    ys = [y for y, _ in blob]
    xs = [x for _, row in blob for x in row]
    print(sum(xs) // len(xs), (min(ys) + max(ys)) // 2)


if __name__ == "__main__":
    main(sys.argv[1])
