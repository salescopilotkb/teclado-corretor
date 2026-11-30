package com.corretorkeyboard.glass

/**
 * Liquid glass em AGSL (Android 13+), aplicado pela GPU na camada da View que tem o
 * fundo e as telas do app (LiquidGlassView, RenderEffect + RuntimeShader).
 *
 * Adaptado do vidro do <liquid-glass> de zerowing (MIT © zerowing, v1.1.1), o mesmo de
 * src/app/glass/liquidGlassSksl.ts. A diferença: o que fica atrás do vidro é a TELA DE
 * VERDADE (`content`: a aurora, os cards, as fotos e os vídeos que rolam por baixo), lida
 * pela própria GPU a cada quadro. Nada de fotos da tela nem de JavaScript por quadro.
 *
 * Até duas peças (a barra de baixo e a bolha do item aberto). Cada pixel dentro de uma
 * peça lança um raio que entra na placa de vidro (retângulo arredondado com a face
 * abaulada), refrata, atravessa, refrata de novo e cai na tela atrás: o que passa por
 * baixo aumenta e entorta na borda. Fora das peças, a tela passa como está.
 *
 * Unidades: as contas são em dp (como no SkSL); `uDensity` converte para pixels.
 */
internal const val LIQUID_GLASS_AGSL = """
uniform shader content;
uniform float2 uSize;      // tamanho da View, em pixels
uniform float uDensity;    // pixels por dp
uniform float uCount;      // quantas peças (0, 1 ou 2)
uniform float4 uRect0;     // centro x, centro y, meia largura, meia altura (dp)
uniform float4 uShape0;    // raio dos cantos, meia espessura, arredondamento da borda, domo
uniform float4 uLook0;     // índice de refração, fosco, separação de cor, sombra
uniform float4 uTint0;     // cor (sRGB) + força
uniform float uPress0;     // brilho extra ao tocar
uniform float4 uRect1;
uniform float4 uShape1;
uniform float4 uLook1;
uniform float4 uTint1;
uniform float uPress1;

const float CAMERA = 780.0;
const float BACKGROUND = -190.0;

float3 sampleAt(float2 dp) {
  float2 px = clamp(dp * uDensity, float2(0.5), uSize - float2(0.5));
  return float3(content.eval(px).rgb);
}

// A tela atrás do vidro (linear). Fosco: média de cinco pontos em volta.
float3 sceneColor(float2 dp, float frost) {
  float3 c = sampleAt(dp);
  if (frost > 0.01) {
    float r = 2.0 + frost * 10.0;
    c = (c + sampleAt(dp + float2(r, 0.0)) + sampleAt(dp - float2(r, 0.0)) + sampleAt(dp + float2(0.0, r)) + sampleAt(dp - float2(0.0, r))) * 0.2;
  }
  return pow(clamp(c, 0.0, 1.0), float3(2.2));
}

float box(float2 p, float2 halfSize, float radius) {
  float2 q = abs(p) - halfSize + radius;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - radius;
}

float outline(float2 p, float2 H, float R) {
  return box(p, H, min(R, min(H.x, H.y)));
}

float3 field(float2 p, float2 H, float R) {
  float d = outline(p, H, R);
  float2 e = float2(0.5, 0.0);
  float2 n = float2(outline(p + e.xy, H, R) - outline(p - e.xy, H, R), outline(p + e.yx, H, R) - outline(p - e.yx, H, R));
  return float3(d, normalize(n + 1e-6));
}

// S = raio, meia espessura, arredondamento, domo
float4 solid(float3 p, float2 H, float4 S) {
  float3 boundary = field(p.xy, H, S.x);
  float2 radius = max(H, float2(20.0));
  float dome = S.w * exp(-1.5 * dot(p.xy / radius, p.xy / radius));
  float2 domeGradient = -3.0 * dome * p.xy / (radius * radius);
  float rounding = S.z;
  float2 q = float2(boundary.x + rounding, abs(p.z) - S.y - dome + rounding);
  float2 outside = max(q, 0.0);
  float outsideLength = length(outside);
  float2 weights = outsideLength > 0.0001 ? outside / outsideLength : (q.x > q.y ? float2(1.0, 0.0) : float2(0.0, 1.0));
  float distance = min(max(q.x, q.y), 0.0) + outsideLength - rounding;
  float3 gradient = weights.x * float3(boundary.yz, 0.0) + weights.y * float3(-domeGradient, sign(p.z));
  return float4(distance, gradient);
}

bool enterSolid(float3 origin, float3 direction, float2 H, float4 S, out float3 hit) {
  hit = origin;
  float3 bounds = float3(H + 6.0, S.y + S.w + 10.0);
  float3 inverseRay = 1.0 / (direction + float3(0.000001));
  float3 a = (-bounds - origin) * inverseRay;
  float3 b = (bounds - origin) * inverseRay;
  float3 nearBox = min(a, b);
  float3 farBox = max(a, b);
  float nearDistance = max(max(nearBox.x, nearBox.y), nearBox.z);
  float farDistance = min(min(farBox.x, farBox.y), farBox.z);
  float travel = max(0.0, nearDistance);
  if (farDistance < travel) return false;
  for (int i = 0; i < 56; i++) {
    hit = origin + direction * travel;
    float distance = solid(hit, H, S).x;
    if (distance < 0.12) return true;
    travel += max(0.06, distance * 0.74);
    if (travel > farDistance) return false;
  }
  return false;
}

float3 exitSolid(float3 origin, float3 direction, float2 H, float4 S, out float traveled) {
  float travel = 0.6;
  float3 point = origin + direction * travel;
  float limit = 2.0 * (H.x + H.y) + 2.0 * S.y;
  for (int i = 0; i < 48; i++) {
    point = origin + direction * travel;
    float distance = -solid(point, H, S).x;
    if (i > 1 && distance < 0.12) break;
    travel += max(0.10, distance * 0.74);
    if (travel > limit) break;
  }
  traveled = travel;
  return point;
}

float3 environment(float3 direction, float2 pixel, float2 scene) {
  float2 reflectedPixel = scene * 0.5 + direction.xy * scene * 0.42;
  float3 reflectedScene = sceneColor(reflectedPixel, 0.9);
  float softbox = exp(-pow((direction.x + 0.42) / 0.16, 2.0) - pow((direction.y + 0.58) / 0.28, 4.0));
  float fill = exp(-pow((direction.x - 0.7) / 0.10, 2.0) - pow(direction.y / 0.55, 4.0));
  return mix(reflectedScene, sceneColor(pixel, 0.65), 0.20) + float3(0.96, 0.98, 1.0) * (softbox * 1.65 + fill * 0.32);
}

// Uma peça de vidro sobre a tela (`base` é a tela neste pixel).
half4 glassPixel(float2 pixel, half4 base, float4 R, float4 S, float4 L, float4 T, float press) {
  float2 scene = uSize / uDensity;
  float2 center = R.xy;
  float2 H = R.zw;
  float2 local = pixel - center;
  float radius = min(S.x, min(H.x, H.y));
  float nearest = box(local, H, radius);

  // Sombra da peça sobre a tela
  float lift = min(H.y, 40.0);
  float s = box(local - float2(2.0, lift * 0.22), H, radius);
  float shade = (1.0 - smoothstep(-lift * 0.3, lift * 0.8, s)) * L.w * 0.16;
  float3 under = float3(base.rgb) * (1.0 - shade);
  if (nearest > 2.0) return half4(half3(under), base.a);

  float3 origin = float3(0.0, 0.0, CAMERA);
  float3 viewRay = normalize(float3(local, -CAMERA));
  float3 direction = viewRay;
  float3 front;
  if (!enterSolid(origin, direction, H, S, front)) {
    float contact = (1.0 - smoothstep(-2.0, 13.0, outline(local - float2(2.0, 7.0), H, S.x))) * 0.045;
    return half4(half3(under * (1.0 - contact)), base.a);
  }
  float3 normal = normalize(solid(front, H, S).yzw);
  float ior = L.x;
  float3 inside = refract(direction, normal, 1.0 / ior);
  float pathLength;
  float3 rear = exitSolid(front, inside, H, S, pathLength);
  float3 rearNormal = normalize(solid(rear, H, S).yzw);
  float3 outgoing = refract(inside, -rearNormal, ior);
  if (dot(outgoing, outgoing) < 0.01) {
    inside = reflect(inside, rearNormal);
    float secondLength;
    rear = exitSolid(rear, inside, H, S, secondLength);
    pathLength += secondLength;
    rearNormal = normalize(solid(rear, H, S).yzw);
    outgoing = refract(inside, -rearNormal, ior);
    if (dot(outgoing, outgoing) < 0.01) outgoing = reflect(inside, rearNormal);
  }
  float3 reflected = environment(reflect(viewRay, normal), pixel, scene);
  float3 transmitted;
  if (outgoing.z < -0.045) {
    float distance = (BACKGROUND - rear.z) / outgoing.z;
    float2 backgroundPoint = (rear.xy + outgoing.xy * distance) * CAMERA / (CAMERA - BACKGROUND);
    float2 rayPixel = center + backgroundPoint;
    float2 displacement = clamp(rayPixel - pixel, float2(-180.0), float2(180.0));
    float grazing = 1.0 - max(dot(normal, -viewRay), 0.0);
    float filtering = clamp(grazing * grazing * 1.6 + length(displacement) / 300.0 + L.y, 0.02, 0.92);
    float3 green = sceneColor(pixel + displacement, filtering);
    if (L.z > 0.0005) {
      float3 red = sceneColor(pixel + displacement * (1.0 - L.z), filtering);
      float3 blue = sceneColor(pixel + displacement * (1.0 + L.z), filtering);
      transmitted = float3(red.r, green.g, blue.b);
    } else {
      transmitted = green;
    }
  } else {
    transmitted = environment(outgoing, pixel, scene);
  }
  transmitted *= exp(-float3(0.00032, 0.00015, 0.00007) * min(pathLength, 250.0));
  transmitted = mix(transmitted, pow(T.rgb, float3(2.2)), T.a);

  float f0 = pow((ior - 1.0) / (ior + 1.0), 2.0);
  float fresnel = f0 + (1.0 - f0) * pow(1.0 - max(dot(normal, -viewRay), 0.0), 5.0);
  float3 color = mix(transmitted, reflected, fresnel);
  float3 toLight = normalize(float3(float2(scene.x * 0.18, -scene.y * 0.25) - center - front.xy, 500.0));
  float3 halfVector = normalize(toLight - viewRay);
  color += float3(0.97, 0.985, 1.0) * pow(max(dot(normal, halfVector), 0.0), 160.0) * (0.04 + press * 0.10);
  color *= 1.0 + press * 0.06;

  float coverage = max(clamp(0.5 - nearest * uDensity, 0.0, 1.0), step(nearest, -1.0));
  float3 srgb = pow(clamp(color, 0.0, 1.0), float3(1.0 / 2.2));
  return half4(half3(mix(under, srgb, coverage)), max(base.a, half(coverage)));
}

half4 main(float2 fragCoord) {
  half4 base = content.eval(fragCoord);
  if (uCount < 0.5) return base;
  float2 pixel = fragCoord / uDensity;
  // Bolha (peça 1) por cima da barra (peça 0)
  if (uCount > 1.5) {
    float2 l1 = pixel - uRect1.xy;
    if (box(l1, uRect1.zw, min(uShape1.x, min(uRect1.z, uRect1.w))) < 2.0) {
      return glassPixel(pixel, base, uRect1, uShape1, uLook1, uTint1, uPress1);
    }
  }
  // Longe da barra (e da sombra dela): a tela passa direto
  float2 l0 = abs(pixel - uRect0.xy) - uRect0.zw;
  if (l0.x > 48.0 || l0.y > 48.0) return base;
  return glassPixel(pixel, base, uRect0, uShape0, uLook0, uTint0, uPress0);
}
"""
