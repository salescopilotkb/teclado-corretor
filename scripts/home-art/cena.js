import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import kUrl from '../../src/assets/brand/keycon-symbol.png';

const C = h => new THREE.Color(h);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setClearColor(0, 0);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.92;

// Estúdio: caixas de luz branca (cima/esquerda) e coral (direita/baixo)
const pm = new THREE.PMREMGenerator(renderer);
const studio = new THREE.Scene();
studio.background = C('#0a0a0d');
const lamp = (color, k, w, h, p) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: C(color).multiplyScalar(k), side: THREE.DoubleSide }));
  m.position.set(...p); m.lookAt(0, 0, 0); studio.add(m);
};
lamp('#ffffff', 9, 5, 2.4, [-3, 6, 4]);
lamp('#ffe3d8', 5, 1.2, 6, [-6, 1, 3]);
lamp('#ff9c82', 7, 1.6, 6, [6, 1, 1]);
lamp('#ff9478', 2.6, 6, 2, [0, -5, 3]);
lamp('#c9d2e8', 3, 5, 1, [2, 4, -6]);
const env = pm.fromScene(studio, 0.03).texture;

/** Material com luz de contorno (fresnel) e brilho coral que sobe de baixo. */
function mat(o) {
  const { rim = '#ffb08f', rimK = 0.8, rimP = 2.6, low = '#ff5a35', lowK = 0, y0 = -1, y1 = 1, alphaRim = 0, ...rest } = o;
  const m = new THREE.MeshPhysicalMaterial({ envMap: env, envMapIntensity: 1, ...rest });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uRim: { value: C(rim) }, uRimK: { value: rimK }, uRimP: { value: rimP }, uLow: { value: C(low) }, uLowK: { value: lowK }, uY: { value: new THREE.Vector2(y0, y1) }, uA: { value: alphaRim } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;uniform vec3 uRim;uniform float uRimK;uniform float uRimP;uniform vec3 uLow;uniform float uLowK;uniform vec2 uY;uniform float uA;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float fr = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), uRimP);
        float up = smoothstep(uY.x, uY.y, vObj.y);
        totalEmissiveRadiance += uRim * fr * uRimK + uLow * uLowK * pow(1.0 - up, 2.0);
        diffuseColor.a = clamp(diffuseColor.a + fr * uA, 0.0, 1.0);`);
  };
  m.customProgramCacheKey = () => 'kc' + JSON.stringify([rimP, alphaRim]);
  return m;
}
const lights = scene => {
  scene.add(new THREE.AmbientLight('#ffffff', 0.15));
  const key = new THREE.DirectionalLight('#fff1ea', 1.9); key.position.set(-3, 6, 5); scene.add(key);
  const side = new THREE.DirectionalLight('#ffb49e', 1.7); side.position.set(6, 1, -1); scene.add(side);
};
const out = document.getElementById('out');
const SS = 3; // desenha 3x maior e reduz: bordas lisas
function shot(name, scene, cam, w, h) {
  renderer.setPixelRatio(1); renderer.setSize(w * SS, h * SS, false);
  cam.aspect = w / h; cam.updateProjectionMatrix(); renderer.render(scene, cam);
  let src = renderer.domElement;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h);
  if (name) { const d = document.createElement('pre'); d.dataset.name = name; d.textContent = c.toDataURL('image/png'); out.appendChild(d); }
  return c;
}
const cam = (fov, x, y, z, ty = 0) => { const c = new THREE.PerspectiveCamera(fov, 1, 0.1, 100); c.position.set(x, y, z); c.lookAt(0, ty, 0); return c; };

const load = url => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = url; });

(async () => {
  const only = new URLSearchParams(location.search).get('so') || 'pasta,equipe,cubo';
  const k = await load(kUrl);

  // ── CUBOS ──────────────────────────────────────────────
  if (only.includes('cubo')) {
    const N = 40, COLS = 8, px = 252;
    const kc = document.createElement('canvas'); kc.width = kc.height = 512;
    const g = kc.getContext('2d'); const s = 300; const r = k.width / k.height;
    g.drawImage(k, 256 - (s * Math.min(1, r)) / 2, 256 - s / Math.max(1, r) / 2, s * Math.min(1, r), s / Math.max(1, r));
    const kt = new THREE.CanvasTexture(kc); kt.colorSpace = THREE.SRGBColorSpace; kt.anisotropy = 16;
    for (const main of [true, false]) {
      const scene = new THREE.Scene(); lights(scene);
      const g3 = new THREE.Group(); scene.add(g3);
      const box = new THREE.Mesh(new RoundedBoxGeometry(2, 2, 2, 8, 0.17), mat({ color: '#34313a', roughness: 0.34, envMapIntensity: 0.8, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.18, rim: '#ffc4ae', rimK: 0.6, rimP: 2.6, low: '#ff8468', lowK: main ? 0.5 : 0.3, y0: -1.05, y1: 0.75 }));
      g3.add(box);
      if (main) {
        const face = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.75), new THREE.MeshBasicMaterial({ map: kt, transparent: true, toneMapped: false }));
        face.position.z = 1.006; g3.add(face);
      }
      const camera = cam(24, 0, 2.35, 8.1, 0);
      const size = main ? px : 150, sheet = document.createElement('canvas'); sheet.width = COLS * size; sheet.height = (N / COLS) * size;
      const sg = sheet.getContext('2d');
      for (let i = 0; i < N; i++) {
        g3.rotation.y = THREE.MathUtils.degToRad(-36 + (22 * i) / (N - 1));
        sg.drawImage(shot(null, scene, camera, size, size), (i % COLS) * size, Math.floor(i / COLS) * size);
      }
      const d = document.createElement('pre'); d.dataset.name = main ? 'cubo-k' : 'cubo'; d.textContent = sheet.toDataURL('image/png'); out.appendChild(d);
    }
  }

  // ── EQUIPE ─────────────────────────────────────────────
  if (only.includes('equipe')) {
    const skin = () => mat({ color: '#e58068', roughness: 0.42, envMapIntensity: 0.55, clearcoat: 0.45, clearcoatRoughness: 0.4, rim: '#ffc9b4', rimK: 0.6, rimP: 3, low: '#ff9a80', lowK: 0.3, y0: -0.1, y1: 0.5 });
    const bust = () => {
      const g = new THREE.Group();
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.62, 64, 48), skin()); head.position.y = 0.88; g.add(head);
      const p = []; const R = 0.98, H = 1.18; // ombros arredondados, base reta com canto macio
      p.push(new THREE.Vector2(0, 0)); p.push(new THREE.Vector2(R - 0.12, 0));
      for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (i / 8) * (Math.PI / 2); p.push(new THREE.Vector2(R - 0.12 + Math.cos(a) * 0.12, 0.12 + Math.sin(a) * 0.12)); }
      for (let i = 1; i <= 40; i++) { const a = (i / 40) * (Math.PI / 2); p.push(new THREE.Vector2(R * Math.pow(Math.cos(a), 0.72), 0.12 + (H - 0.12) * Math.pow(Math.sin(a), 0.95))); }
      const body = new THREE.Mesh(new THREE.LatheGeometry(p, 96), skin()); body.position.y = -1.02; body.scale.z = 0.72; g.add(body);
      return g;
    };
    const camera = cam(22, 0, 1.5, 9.2, 0.1);
    const one = new THREE.Scene(); lights(one); one.add(bust());
    shot('pessoa', one, camera, 210, 270);
    const base = new THREE.Scene(); lights(base);
    const disc = (r, h, y, m) => { const x = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 128), m); x.position.y = y; base.add(x); };
    disc(3.1, 0.34, -0.2, mat({ color: '#1d1b20', roughness: 0.4, clearcoat: 1, rim: '#ff8a66', rimK: 0.5, rimP: 2.4, low: '#ff8468', lowK: 0.6, y0: -0.17, y1: 0.17 }));
    disc(2.72, 0.06, 0, mat({ color: '#3a2826', roughness: 0.28, clearcoat: 1, rim: '#ffb08f', rimK: 0.5, rimP: 2.2 }));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.74, 0.022, 12, 160), new THREE.MeshBasicMaterial({ color: '#ffab8c' })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.03; base.add(ring);
    const gc = document.createElement('canvas'); gc.width = gc.height = 256; const gg = gc.getContext('2d'); const gr = gg.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,140,100,.75)'); gr.addColorStop(1, 'rgba(255,120,80,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, 256, 256);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(gc), transparent: true, blending: THREE.NormalBlending })); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.035; base.add(glow);
    shot('palco', base, cam(22, 0, 3.6, 11.2, -0.12), 510, 190);
  }

  // ── PASTA ──────────────────────────────────────────────
  if (only.includes('pasta')) {
    const camera = cam(24, 0, 0.9, 11.8, 0.42);
    const pose = g => { g.rotation.set(0.1, -0.5, -0.12, 'ZYX'); return g; };
    const plate = (shape, depth, bevel, m) => { const ge = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 6, curveSegments: 24 }); ge.translate(0, 0, -depth / 2); return new THREE.Mesh(ge, m); };
    const rr = (x, y, w, h, r) => { const s = new THREE.Shape(); s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s; };
    const W = 3.3, H = 2.05;
    const layer = (name, build, z) => { const sc = new THREE.Scene(); lights(sc); const g = pose(new THREE.Group()); const o = build(); o.position.z = z; g.add(o); sc.add(g); shot(name, sc, camera, 600, 570); };
    // folhas de vidro
    const sheet = a => { const g = new THREE.Group(); g.add(plate(rr(-1.1, -1.2, 2.2, 2.75, 0.16), 0.03, 0.025, mat({ color: '#b9b4c0', roughness: 0.22, clearcoat: 1, transparent: true, opacity: a, rim: '#ffffff', rimK: 0.55, rimP: 1.6, alphaRim: 0.55, low: '#ff8a66', lowK: 0.5, y0: -1.2, y1: 1.2 })));
      const e = rr(-1.12, -1.22, 2.24, 2.79, 0.17).getPoints(24).map(p => new THREE.Vector3(p.x, p.y, 0.05)); const curve = new THREE.CatmullRomCurve3(e, true); g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 300, 0.013, 6, true), new THREE.MeshBasicMaterial({ color: '#f4eef2', transparent: true, opacity: 0.85 }))); return g; };
    const at = (o, x, y) => { o.position.x = x; o.position.y = y; return o; };
    layer('folha3', () => at(sheet(0.3), 0.5, 0.86), -0.82);
    layer('folha2', () => at(sheet(0.34), 0.34, 0.6), -0.56);
    layer('folha1', () => at(sheet(0.4), 0.18, 0.34), -0.3);
    // pasta: fundo com aba
    const back = new THREE.Shape(); { const x = -W / 2, y = -H / 2 - 0.2, t = H / 2 + 0.42, r = 0.2; back.moveTo(x + r, y); back.lineTo(x + W - r, y); back.absarc(x + W - r, y + r, r, -Math.PI / 2, 0); back.lineTo(x + W, t - 0.32 - r); back.absarc(x + W - r, t - 0.32 - r, r, 0, Math.PI / 2); back.lineTo(x + 1.5, t - 0.32); back.bezierCurveTo(x + 1.32, t - 0.32, x + 1.3, t, x + 1.08, t); back.lineTo(x + r, t); back.absarc(x + r, t - r, r, Math.PI / 2, Math.PI); back.lineTo(x, y + r); back.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); }
    layer('pasta-tras', () => plate(back, 0.05, 0.05, mat({ color: '#b25d4a', roughness: 0.32, envMapIntensity: 0.7, clearcoat: 1, transparent: true, opacity: 0.96, rim: '#ffb096', rimK: 0.9, rimP: 2.4, low: '#ff8e74', lowK: 0.3, y0: -1.3, y1: 0.9 })), -1.05);
    // frente de vidro coral
    layer('pasta-frente', () => { const g = new THREE.Group(); const sh = rr(-W / 2, -H / 2 - 0.2, W, H + 0.02, 0.24); const p = plate(sh, 0.1, 0.07, mat({ color: '#d9705a', roughness: 0.24, envMapIntensity: 0.75, clearcoat: 1, clearcoatRoughness: 0.14, transparent: true, opacity: 0.86, rim: '#ffbfa6', rimK: 0.8, rimP: 2.4, alphaRim: 0.4, low: '#ff957c', lowK: 0.6, y0: -1.25, y1: 0.35 })); g.add(p);
      const e = sh.getPoints(24).map(q => new THREE.Vector3(q.x * 1.035, (q.y + 0.2) * 1.05 - 0.2, 0.06)); g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(e, true), 400, 0.02, 8, true), new THREE.MeshBasicMaterial({ color: '#ffd0b6', transparent: true, opacity: 0.95 }))); g.rotation.x = 0.12; return g; }, 0.1);
    // mesa
    const desk = new THREE.Scene(); lights(desk);
    const d = new THREE.Mesh(new RoundedBoxGeometry(5.4, 0.9, 3.4, 8, 0.09), mat({ color: '#26252b', roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.3, rim: '#ff9a78', rimK: 0.3, rimP: 3, low: '#ff8468', lowK: 0.22, y0: -0.45, y1: 0.3 })); d.rotation.y = -0.42; desk.add(d);
    shot('mesa', desk, cam(24, 0, 4.2, 14, 0), 640, 260);
  }
  document.title = 'pronto';
})().catch(e => { out.innerHTML = 'ERRO ' + e.stack; document.title = 'erro'; });
