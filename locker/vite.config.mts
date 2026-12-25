/**
 * Build do painel e do Locker web (locker.keyconapp.com).
 *   npm run locker:dev    → servidor local para desenvolvimento
 *   npm run locker:build  → gera a pasta dist-locker/ (estática, para o subdomínio)
 *
 * O Locker é React de navegador. Produtos, Atalhos, Agenda, CRM e Ajustes usam as telas do
 * próprio app (react-native-web), carregadas só depois do login (src/painel). Usa o mesmo
 * projeto Supabase do app (src/config/supabase.ts), os mesmos limites e as mesmas traduções.
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const lockerDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(lockerDir, '../src');

// Arquivos .web.* (ex.: KeyboardBridge.web.ts) têm prioridade, como em web/vite.config.mts
const extensions = ['.web.tsx', '.web.ts', '.web.jsx', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'];

/** Peças do app que aqui são outras: um login só na página, e servidor de verdade fora da demonstração. */
const SWAP: Record<string, string> = {
  [path.join(appDir, 'services/supabase.ts')]: path.join(lockerDir, 'src/supabase.ts'),
  [path.join(appDir, 'config/demo.web.ts')]: path.join(lockerDir, 'src/painel/demoMode.ts'),
  [path.join(appDir, 'native/MediaPicker.web.ts')]: path.join(lockerDir, 'src/painel/MediaPicker.ts'),
  [path.join(appDir, 'config/demo.ts')]: path.join(lockerDir, 'src/painel/demoMode.ts'),
  [path.join(appDir, 'app/screens/KeyboardSettingsScreen.tsx')]: path.join(lockerDir, 'src/painel/KeyboardSettings.tsx'),
  [path.join(appDir, 'keyboard/typing/lexiconData.web.ts')]: path.join(lockerDir, 'src/painel/lexiconData.ts'),
};
const swapAppParts = (): Plugin => ({
  name: 'keycon-painel',
  enforce: 'pre',
  async resolveId(source, importer, options) {
    // As peças do painel usam as originais do app
    if (!importer || !source.startsWith('.') || importer.startsWith(path.join(lockerDir, 'src/painel'))) return null;
    const found = await this.resolve(source, importer, { ...options, skipSelf: true });
    const to = found && SWAP[found.id.split('?')[0]];
    return to || null;
  },
});

export default defineConfig({
  root: lockerDir,
  // Caminho absoluto: os links /f/<código> e /d/<código> carregam o mesmo index.html
  base: '/',
  plugins: [swapAppParts(), react()],
  define: { __DEV__: 'false', global: 'globalThis' },
  resolve: {
    alias: {
      'react-native-mmkv': path.join(lockerDir, 'src/painel/mmkv.ts'),
      'react-native-purchases': path.join(lockerDir, 'src/painel/purchases.ts'),
      'react-native': 'react-native-web',
      // O react-native-svg importa o registro de assets do RN (Flow); na web usa o do react-native-web
      '@react-native/assets-registry/registry': 'react-native-web/dist/modules/AssetRegistry',
    },
    extensions,
  },
  optimizeDeps: { esbuildOptions: { resolveExtensions: extensions, loader: { '.js': 'jsx' } } },
  server: { port: 5174 },
  build: {
    outDir: path.resolve(lockerDir, '../dist-locker'),
    emptyOutDir: true,
  },
});
