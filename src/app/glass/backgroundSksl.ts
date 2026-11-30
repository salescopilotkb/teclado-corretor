/**
 * Planos de fundo do app, desenhados pela GPU (SkSL): 6 desenhos vetoriais da marca, com
 * fundo de cor sólida (sem degradê), que se movem devagar e reagem ao toque.
 *
 * A mesma função `background(p)` desenha o fundo atrás das telas (BACKGROUND_SKSL) e é o
 * que o vidro refrata (glassOverBackground em liquidGlassSksl.ts). Assim o vidro mostra
 * exatamente o fundo em movimento, sem imagem e sem ler a tela.
 *
 * Leve: só contas simples (sem seno no ruído), e o app só anima enquanto a pessoa mexe
 * (ver backgroundClock.ts). scripts/render_backgrounds.ts gera, com este mesmo código, as
 * imagens paradas da web e das miniaturas.
 *
 * Uniforms: uScene (tamanho da cena, pt), uTime (s), uTouch (x, y, força 0–1), uDesign
 * (0–5), uDark (1 escuro), cores uBase (fundo), uInk (traço neutro), uCoral, uDusk.
 */

export const BACKGROUND_FUNCS = `
uniform float2 uScene;
uniform float uTime;
uniform float3 uTouch;
uniform float uDesign;
uniform float uDark;
uniform float3 uBase;
uniform float3 uInk;
uniform float3 uCoral;
uniform float3 uDusk;

float bgHash(float2 p) {
  float3 p3 = fract(float3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float bgNoise(float2 p) {
  float2 i = floor(p);
  float2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(bgHash(i), bgHash(i + float2(1.0, 0.0)), f.x), mix(bgHash(i + float2(0.0, 1.0)), bgHash(i + float2(1.0, 1.0)), f.x), f.y);
}

// Traço com borda suave: d = distância até o centro do traço (pt), w = meia largura
float bgStroke(float d, float w) {
  return 1.0 - smoothstep(w - 0.6, w + 0.6, d);
}

// Quanto o toque puxa este ponto (0 longe, 1 em cima)
float bgTouch(float2 p, float radius) {
  float2 d = p - uTouch.xy;
  return uTouch.z * exp(-dot(d, d) / (radius * radius));
}

float3 bgOver(float3 base, float3 color, float alpha) {
  return mix(base, color, clamp(alpha, 0.0, 1.0));
}

// 0. Fios: linhas finas que atravessam a tela e ondulam; o toque puxa as linhas
float3 bgThreads(float2 p) {
  float3 c = uBase;
  float W = uScene.x;
  float H = uScene.y;
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    float h1 = bgHash(float2(fi, 3.0));
    float h2 = bgHash(float2(fi, 7.0));
    float baseY = H * (0.50 + 0.42 * h1) - (i < 2 ? H * 0.38 : 0.0);
    float f1 = (1.2 + 1.6 * h2) / W * 3.14159;
    float t = uTime * (0.10 + 0.08 * h1);
    float y = baseY + sin(p.x * f1 + t + fi * 1.7) * H * 0.045 + sin(p.x * f1 * 2.3 - t * 1.3 + fi) * H * 0.015;
    float dy = cos(p.x * f1 + t + fi * 1.7) * H * 0.045 * f1;
    // O dedo puxa a linha na direção dele
    y += (uTouch.y - y) * 0.35 * bgTouch(float2(p.x, y), 140.0);
    float d = abs(p.y - y) / sqrt(1.0 + dy * dy);
    float3 col = (i - (i / 3) * 3) == 0 ? uDusk : uCoral;
    float glow = bgTouch(p, 120.0);
    c = bgOver(c, col, bgStroke(d, 1.0 + 0.5 * h2 + glow * 0.8) * (0.55 + 0.35 * glow));
  }
  return c;
}

// 1. Ondas: faixas de onda de cor chapada que sobem do pé da tela e correm devagar
float3 bgWaves(float2 p) {
  float W = uScene.x;
  float H = uScene.y;
  float3 c = uBase;
  for (int k = 0; k < 5; k++) {
    float fk = float(k);
    float top = H * (0.56 + fk * 0.085);
    float amp = H * (0.035 - fk * 0.004);
    float y = top + sin(p.x / W * 5.0 + uTime * (0.25 + fk * 0.06) + fk * 1.3) * amp + sin(p.x / W * 12.0 - uTime * 0.4 + fk) * amp * 0.25;
    y -= 60.0 * bgTouch(float2(p.x, y), 110.0);
    float3 tone = k == 0 ? mix(uBase, uDusk, 0.45) : k == 1 ? uDusk : k == 2 ? mix(uDusk, uCoral, 0.5) : k == 3 ? uCoral : mix(uCoral, uInk, 0.18);
    float inside = smoothstep(y - 0.7, y + 0.7, p.y);
    c = mix(c, tone, inside * (0.55 + fk * 0.1));
  }
  return c;
}

// 2. Facetas: triângulos chapados; uma luz passeia devagar e o toque acende as facetas
float3 bgFacets(float2 p) {
  float size = 96.0;
  float2 q = float2(p.x / size - p.y / (size * 1.732), p.y / (size * 0.866));
  float2 cell = floor(q);
  float2 f = fract(q);
  float upper = f.x + f.y > 1.0 ? 1.0 : 0.0;
  float2 id = cell * 2.0 + float2(upper, 0.0);
  // Centro da faceta, de volta em pt (para a luz e o toque)
  float2 cq = cell + (upper > 0.5 ? float2(0.6667, 0.6667) : float2(0.3333, 0.3333));
  float2 center = float2((cq.x + cq.y * 0.5) * size, cq.y * size * 0.866);
  float2 light = uScene * float2(0.5 + 0.35 * sin(uTime * 0.12), 0.75 + 0.15 * cos(uTime * 0.09));
  float near = exp(-dot(center - light, center - light) / (uScene.x * uScene.x * 0.18));
  float shade = bgHash(id) * 0.5 + near * 0.9 + bgTouch(center, 110.0) * 1.2;
  // O meio da tela fica mais calmo (os cards ficam por cima)
  float calm = 0.35 + 0.65 * smoothstep(0.25, 0.55, abs(center.y / uScene.y - 0.42));
  float3 c = mix(uBase, mix(uDusk, uCoral, clamp(near * 1.4 + bgTouch(center, 110.0), 0.0, 1.0)), clamp(shade * 0.42 * calm, 0.0, 0.9));
  // Arestas finas
  float edge = min(min(f.x, f.y), abs(1.0 - f.x - f.y) * 0.7071);
  c = bgOver(c, uInk, bgStroke(edge * size * 0.866, 0.5) * 0.06);
  return c;
}

// 3. Teclas: fileiras de teclas no pé da tela; algumas acendem em coral, como digitando,
//    e as que o dedo toca acendem também
float3 bgKeys(float2 p) {
  float3 c = uBase;
  float step = 68.0;
  float key = 56.0;
  float rowsFromBottom = floor((uScene.y - p.y) / step);
  if (rowsFromBottom > 5.0) return c;
  float row = rowsFromBottom;
  float offset = (row - floor(row / 3.0) * 3.0) * step / 3.0;
  float2 local = float2(p.x + offset, uScene.y - p.y);
  float2 cell = floor(local / step);
  float2 f = local - cell * step - (step - key) * 0.5;
  float2 d2 = abs(f - key * 0.5) - (key * 0.5 - 12.0);
  float dist = length(max(d2, 0.0)) + min(max(d2.x, d2.y), 0.0) - 12.0;
  float fade = 1.0 - row / 6.5;
  float h = bgHash(cell + 17.0);
  float pulse = fract(uTime * 0.12 + h * 7.0);
  float lit = (h > 0.82 ? smoothstep(0.0, 0.05, pulse) * (1.0 - smoothstep(0.08, 0.35, pulse)) : 0.0);
  float2 keyCenter = float2((cell.x + 0.5) * step - offset, uScene.y - (cell.y + 0.5) * step);
  lit = max(lit, smoothstep(0.15, 0.6, bgTouch(keyCenter, 70.0)));
  float inside = 1.0 - smoothstep(-0.7, 0.7, dist);
  float border = bgStroke(abs(dist), 0.8);
  c = bgOver(c, uInk, inside * (uDark > 0.5 ? 0.05 : 0.06) * fade);
  c = bgOver(c, uCoral, inside * lit * 0.75 * fade);
  c = bgOver(c, lit > 0.05 ? uCoral : uInk, border * (0.12 + lit * 0.7) * fade);
  return c;
}

// 4. Contornos: curvas de nível de um relevo que se move devagar; o dedo levanta o relevo
float heightAt(float2 p) {
  float2 q = p / 260.0 + float2(uTime * 0.02, -uTime * 0.015);
  float n = bgNoise(q) * 0.65 + bgNoise(q * 2.1 + 5.2) * 0.35;
  return n + bgTouch(p, 150.0) * 0.35;
}

float3 bgContours(float2 p) {
  float h = heightAt(p);
  float hx = heightAt(p + float2(1.5, 0.0)) - h;
  float hy = heightAt(p + float2(0.0, 1.5)) - h;
  float slope = max(length(float2(hx, hy)) / 1.5, 0.0004);
  float levels = 14.0;
  float v = h * levels;
  float d = abs(fract(v + 0.5) - 0.5) / (slope * levels);
  float major = abs(fract(v / 5.0 + 0.5) - 0.5) * 5.0 < 0.5 ? 1.0 : 0.0;
  float3 col = h > 0.5 ? uCoral : uDusk;
  return bgOver(uBase, col, bgStroke(d, major > 0.5 ? 1.3 : 0.75) * (0.45 + 0.2 * major));
}

// 5. Órbitas: anéis que saem do canto, com pontos de luz girando; o toque acende o anel
float3 bgOrbits(float2 p) {
  float3 c = uBase;
  float2 center = uScene * float2(1.08, 0.8);
  float2 d = p - center;
  float r = length(d);
  float ang = atan(d.y, d.x);
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    float radius = 150.0 + fi * 85.0;
    float near = bgTouch(center + d / max(r, 1.0) * radius, 90.0);
    float3 col = (i - (i / 2) * 2) == 1 ? uCoral : uDusk;
    c = bgOver(c, col, bgStroke(abs(r - radius), (i - (i / 3) * 3) == 0 ? 1.4 : 0.8) * (0.5 - fi * 0.03 + near * 0.5));
    // O ponto de luz da órbita
    float speed = (0.05 + 0.03 * bgHash(float2(fi, 1.0))) * ((i - (i / 2) * 2) == 1 ? 1.0 : -1.0);
    float a = 3.14159 * (0.95 + 0.5 * bgHash(float2(fi, 9.0))) + uTime * speed;
    float2 spot = center + float2(cos(a), sin(a)) * radius;
    float dd = length(p - spot);
    c = bgOver(c, uCoral, (1.0 - smoothstep(4.5 + near * 4.0, 6.0 + near * 4.0, dd)) * 0.95);
  }
  return c;
}

// O fundo no ponto p (pt), em sRGB
float3 background(float2 p) {
  if (uDesign < 0.5) return bgThreads(p);
  if (uDesign < 1.5) return bgWaves(p);
  if (uDesign < 2.5) return bgFacets(p);
  if (uDesign < 3.5) return bgKeys(p);
  if (uDesign < 4.5) return bgContours(p);
  return bgOrbits(p);
}
`;

/** O fundo na tela inteira (atrás das telas). */
export const BACKGROUND_SKSL = `${BACKGROUND_FUNCS}
half4 main(float2 xy) {
  return half4(half3(clamp(background(xy), 0.0, 1.0)), 1.0);
}
`;
