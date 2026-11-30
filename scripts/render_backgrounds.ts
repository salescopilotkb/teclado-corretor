/**
 * Quadros parados dos planos de fundo do app (6 desenhos × escuro e claro), feitos com o
 * MESMO shader que anima o fundo no celular (src/app/glass/backgroundSksl.ts). Saem em
 * JPEG em src/assets/backgrounds/ e servem para as miniaturas de Ajustes › Aparência, a
 * versão web e as telas de login/ativação.
 *
 * Uso: npx tsx scripts/render_backgrounds.ts   (demora alguns minutos: o Skia daqui
 * desenha na CPU; no celular quem desenha é a GPU)
 */
import * as fs from 'fs';
import * as path from 'path';
import { BACKGROUND_SKSL } from '../src/app/glass/backgroundSksl';

// Os mesmos do app (src/app/backgrounds.ts; aquele arquivo importa as imagens e não roda aqui)
type BackgroundScheme = 'dark' | 'light';
const BACKGROUND_COLORS = {
  dark: { base: '#15171E', ink: '#F5F6F8', coral: '#F17860', dusk: '#4A5F8A' },
  light: { base: '#F1F2F4', ink: '#242833', coral: '#F17860', dusk: '#8FA3C7' },
};
const BACKGROUNDS = ['fios', 'ondas', 'facetas', 'teclas', 'contornos', 'orbitas'].map((id, design) => ({ id, design }));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const CanvasKitInit = require('canvaskit-wasm/bin/full/canvaskit.js');

/** Tamanho da cena em pt (um celular comum) e a escala da imagem (pixels por pt). */
const SCENE = { width: 390, height: 866 };
const SCALE = 2.5;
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
