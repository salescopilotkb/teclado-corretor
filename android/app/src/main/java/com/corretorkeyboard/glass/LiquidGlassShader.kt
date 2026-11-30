package com.corretorkeyboard.glass

/**
 * Liquid glass em AGSL (Android 13+), aplicado pela GPU na camada da View que tem o
 * fundo e as telas do app (LiquidGlassView, RenderEffect + RuntimeShader).
 *
 * Uma LENTE LEVE, sem laços: o que está atrás (a tela de verdade, `content`, lida pela GPU
 * a cada quadro, sem fotos e sem JavaScript) aparece um pouco ampliado no meio e curvado
 * na borda, com as cores separando de leve na borda, um brilho na borda de cima, a cor do
 * vidro e a sombra embaixo. Poucas leituras da tela por pixel e só dentro das peças.
 *
 * (A versão da 1.0.84 traçava raios por dentro de uma placa de vidro, com laços de até 100
 * passos por pixel: pesada demais para rodar a cada quadro e para compilar no celular.)
 *
 * Até duas peças (a barra de baixo e a bolha do item aberto). Unidades em dp; `uDensity`
 * converte para pixels.
 */
internal const val LIQUID_GLASS_AGSL = """
uniform shader content;
uniform float2 uSize;      // tamanho da View, em pixels
uniform float uDensity;    // pixels por dp
uniform float uCount;      // quantas peças (0, 1 ou 2)
uniform float4 uRect0;     // centro x, centro y, meia largura, meia altura (dp)
uniform float4 uShape0;    // raio dos cantos, espessura (força da curva), arredondamento, domo (zoom)
uniform float4 uLook0;     // índice de refração, fosco, separação de cor, sombra
uniform float4 uTint0;     // cor (sRGB) + força
uniform float uPress0;     // brilho extra ao tocar
uniform float4 uRect1;
uniform float4 uShape1;
uniform float4 uLook1;
uniform float4 uTint1;
uniform float uPress1;

half4 tela(float2 dp) {
  return content.eval(clamp(dp * uDensity, float2(0.5), uSize - float2(0.5)));
}

float box(float2 p, float2 halfSize, float radius) {
  float2 q = abs(p) - halfSize + radius;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - radius;
}

// Uma peça de vidro sobre a tela (`base` é a tela neste pixel)
half4 lens(float2 pixel, half4 base, float4 R, float4 S, float4 L, float4 T, float press) {
  float2 center = R.xy;
  float2 H = R.zw;
  float2 local = pixel - center;
  float radius = min(S.x, min(H.x, H.y));
  float d = box(local, H, radius);

  // Sombra embaixo da peça (o vidro "descola" da tela)
  float lift = min(H.y, 40.0);
  float s = box(local - float2(0.0, lift * 0.25), H, radius);
  float shade = (1.0 - smoothstep(-lift * 0.25, lift * 0.8, s)) * L.w * 0.24;
  half3 under = base.rgb * half(1.0 - shade);
  if (d > 1.0) return half4(under, base.a);

  // Normal da borda (direção para fora) e quanto o pixel está perto da borda
  float2 e = float2(0.75, 0.0);
  float2 n = normalize(float2(box(local + e.xy, H, radius) - box(local - e.xy, H, radius),
                              box(local + e.yx, H, radius) - box(local - e.yx, H, radius)) + 1e-5);
  float rim = min(H.y, 26.0);
  float edge = 1.0 - smoothstep(0.0, rim, -d);       // 1 na borda, 0 no meio
  // Zoom no meio (domo) e a curva forte na borda puxando para dentro (refração)
  float zoom = 1.0 - 0.06 * clamp(S.w / 12.0, 0.0, 1.5);
  float bend = edge * edge * rim * 0.55 * clamp(S.y / 14.0, 0.4, 1.6) * (L.x - 1.0) / 0.38;
  float2 look = center + local * zoom - n * bend;
  half3 c;
  if (L.z > 0.0005) {
    float2 split = n * bend * L.z * 3.0;
    c = half3(tela(look + split).r, tela(look).g, tela(look - split).b);
  } else {
    c = tela(look).rgb;
  }
  // Um pouco fosco sempre (o vidro "pega" a luz), mais com uFrost: média com quatro vizinhos
  float frost = clamp(0.35 + L.y, 0.0, 1.0);
  float r = 3.0 + L.y * 8.0;
  half3 blur = (tela(look + float2(r, 0.0)).rgb + tela(look - float2(r, 0.0)).rgb + tela(look + float2(0.0, r)).rgb + tela(look - float2(0.0, r)).rgb) * 0.25;
  c = mix(c, blur, half(frost));
  // Corpo do vidro: um véu claro (mais forte embaixo e nas bordas, como espessura) e a cor
  float body = 0.10 + 0.07 * edge + 0.05 * clamp(local.y / H.y, 0.0, 1.0) + press * 0.06;
  c = mix(c, half3(1.0), half(body));
  c = mix(c, half3(T.rgb), half(T.a));
  // Reflexo no alto: uma faixa clara suave na metade de cima, como luz vinda de cima
  float top = clamp(-local.y / H.y, 0.0, 1.0);
  c = mix(c, half3(1.0), half(0.10 * top * top));
  // Contorno com luz: forte em cima à esquerda, fraco embaixo; mais um brilho interno na borda
  float light = clamp(dot(n, normalize(float2(-0.35, -1.0))), 0.0, 1.0);
  float line = 1.0 - smoothstep(0.0, 1.6, -d);
  float shine = line * (0.35 + 0.55 * light) + edge * edge * 0.10;
  c = mix(c, half3(1.0), half(clamp(shine, 0.0, 0.85)));
  // Sombra interna fina embaixo (dá volume)
  float low = clamp(dot(n, float2(0.0, 1.0)), 0.0, 1.0);
  c = c * half(1.0 - (1.0 - smoothstep(0.0, 4.0, -d)) * low * 0.18);
  // Borda lisa (antisserrilhado)
  float coverage = clamp(0.5 - d * uDensity, 0.0, 1.0);
  return half4(mix(under, c, half(coverage)), max(base.a, half(coverage)));
}

half4 main(float2 fragCoord) {
  half4 base = content.eval(fragCoord);
  if (uCount < 0.5) return base;
  float2 pixel = fragCoord / uDensity;
  // Bolha (peça 1) por cima da barra (peça 0)
  if (uCount > 1.5) {
    float2 l1 = pixel - uRect1.xy;
    if (box(l1, uRect1.zw, min(uShape1.x, min(uRect1.z, uRect1.w))) < 1.0) {
      return lens(pixel, base, uRect1, uShape1, uLook1, uTint1, uPress1);
    }
  }
  // Longe da barra (e da sombra dela): a tela passa direto
  float2 l0 = abs(pixel - uRect0.xy) - uRect0.zw;
  if (l0.x > 44.0 || l0.y > 44.0) return base;
  return lens(pixel, base, uRect0, uShape0, uLook0, uTint0, uPress0);
}
"""
