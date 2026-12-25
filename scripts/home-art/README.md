# Peças 3D do Início

As imagens ficam em `src/assets/home/`; o app só mostra e move (`src/app/components/HomeScenes.tsx`).

- `pasta`, `equipe` e `cubo-*`: geradas em 4K no Higgsfield (Nano Banana 3), a partir das peças do
  mockup aprovado. `camadas.py` recorta, separa em camadas (as pessoas soltas da base; os três cubos)
  e reduz para o tamanho do celular (precisa de numpy e ffmpeg, na pasta dos originais).
- `mesa`: desenhada com three.js por `cena.js` (`?so=pasta`), num Chrome sem janela. O three.js não é
  dependência do app: aponte `NODE_PATH` para uma instalação dele e junte com o esbuild.
