# Peças 3D do Início

`cena.js` desenha, com three.js (WebGL, num Chrome sem janela), as peças que ficam em
`src/assets/home/`: pasta do Locker em camadas, equipe do Teams e a folha com os 40 quadros do
giro dos cubos. O app só mostra e move essas imagens (`src/app/components/HomeScenes.tsx`).

Só é preciso rodar de novo para mudar o desenho. O three.js não é dependência do app: aponte
`NODE_PATH` para uma instalação dele, junte com o esbuild (`--loader:.png=dataurl`), abra a página
com `?so=pasta`, `?so=equipe` ou `?so=cubo` e salve cada `<pre data-name>` como PNG.
