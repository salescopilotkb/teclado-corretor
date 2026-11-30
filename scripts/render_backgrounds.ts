/**
 * Planos de fundo do app (6 desenhos × escuro e claro): desenhados pelo shader vetorial de
 * scripts/backgroundSksl.ts e salvos em JPEG em src/assets/backgrounds/, um pouco maiores
 * que a tela (o app desliza a imagem devagar, ver src/app/glass/MovingBackground.tsx).
 *
 * Uso: npx tsx scripts/render_backgrounds.ts   (demora alguns minutos: o Skia daqui
 * desenha na CPU; no celular quem desenha é a GPU)
 */
import * as fs from 'fs';
import * as path from 'path';
import { BACKGROUND_SKSL } from './backgroundSksl';

// Os mesmos do app (src/app/backgrounds.ts; aquele arquivo importa as imagens e não roda aqui)
type BackgroundScheme = 'dark' | 'light';
const BACKGROUND_COLORS = {
  dark: { base: '#15171E', ink: '#F5F6F8', coral: '#F17860', dusk: '#4A5F8A' },
  light: { base: '#F1F2F4', ink: '#242833', coral: '#F17860', dusk: '#8FA3C7' },
};
const BACKGROUNDS = ['fios', 'ondas', 'facetas', 'teclas', 'contornos', 'orbitas'].map((id, design) => ({ id, design }));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const CanvasKitInit = require('canvaskit-wasm/bin/full/canvaskit.js');

/**
 * Tamanho em pt: um celular comum (390 × 866) com 12% a mais (o fundo desliza devagar
 * no app e precisa de sobra nas bordas). SCALE: pixels por pt.
 */
const SCENE = { width: 436, height: 970 };
const SCALE = 2.4;
/** Um instante da animação com o desenho bem distribuído. */
const TIME = 6;
const OUT = path.resolve(__dirname, '../src/assets/backgrounds');

const rgb = (hex: string) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

CanvasKitInit({ locateFile: (f: string) => require.resolve('canvaskit-wasm/bin/full/' + f) }).then((CK: any) => {
  const effect = CK.RuntimeEffect.Make(BACKGROUND_SKSL, (e: string) => console.error(e));
  if (!effect) throw new Error('shader do fundo não compilou');
  fs.mkdirSync(OUT, { recursive: true });
  const only = process.argv[2];
  for (const scheme of ['dark', 'light'] as BackgroundScheme[]) {
    const c = BACKGROUND_COLORS[scheme];
    for (const bg of BACKGROUNDS) {
      if (only && only !== bg.id) continue;
      // A mesma ordem dos uniforms do shader
      const uniforms = [
        SCENE.width, SCENE.height, TIME, 0, 0, 0, bg.design, scheme === 'dark' ? 1 : 0,
        ...rgb(c.base), ...rgb(c.ink), ...rgb(c.coral), ...rgb(c.dusk),
      ];
      const W = Math.round(SCENE.width * SCALE);
      const H = Math.round(SCENE.height * SCALE);
      const surface = CK.MakeSurface(W, H);
      const canvas = surface.getCanvas();
      canvas.scale(SCALE, SCALE);
      const paint = new CK.Paint();
      paint.setShader(effect.makeShader(uniforms));
      canvas.drawRect(CK.LTRBRect(0, 0, SCENE.width, SCENE.height), paint);
      const bytes = surface.makeImageSnapshot().encodeToBytes(CK.ImageFormat.JPEG, 86);
      const file = path.join(OUT, `${scheme}-${bg.id}.jpg`);
      fs.writeFileSync(file, bytes);
      console.log(path.basename(file), Math.round(bytes.length / 1024) + ' KB');
      surface.delete();
    }
  }
});
