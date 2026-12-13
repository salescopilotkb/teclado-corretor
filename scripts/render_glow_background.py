"""
Plano de fundo "Brilho" (o padrão do layout novo): fundo quase preto com um brilho coral
no alto, à direita (atrás da saudação), e um brilho bem fraco embaixo. Versão clara com
o mesmo desenho. Salva em src/assets/backgrounds/ (1080 x 2400, como os outros).

Uso: python scripts/render_glow_background.py
"""
import os
import numpy as np
from PIL import Image

W, H = 1080, 2400
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'backgrounds')

def glow(cx, cy, rx, ry):
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
    return np.exp(-d * 2.2)

def render(base, coral, strength, name):
    img = np.ones((H, W, 3), np.float32) * np.array(base, np.float32)
    g = glow(W * 0.72, H * 0.17, W * 0.75, H * 0.16) * strength
    g += glow(W * 0.1, H * 0.62, W * 0.7, H * 0.18) * strength * 0.25
    g += glow(W * 0.9, H * 0.98, W * 0.8, H * 0.12) * strength * 0.18
    g = np.clip(g, 0, 1)[..., None]
    img = img * (1 - g) + np.array(coral, np.float32) * g
    # Grão bem leve: evita faixas no degradê
    img += np.random.default_rng(7).normal(0, 1.1, img.shape)
    out = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    for suffix in ('', '@3x'):
        out.save(os.path.join(OUT, f'{name}{suffix}.jpg'), quality=88, optimize=True, progressive=True)

render((11, 12, 16), (150, 62, 42), 0.55, 'dark-brilho')
render((243, 243, 246), (250, 196, 178), 0.7, 'light-brilho')
print('ok')
