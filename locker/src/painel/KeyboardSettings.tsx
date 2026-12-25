/**
 * Ajustes › Configurações do teclado, no painel: a mesma tela do app, baixada só quando a
 * pessoa abre. Ela traz o teclado de amostra e os dicionários, que pesam mais que o resto todo.
 */
import React, { lazy, Suspense } from 'react';
import { prepareWords } from './lexiconData';

const Screen = lazy(async () => {
  const [screen] = await Promise.all([import('../../../src/app/screens/KeyboardSettingsScreen'), prepareWords()]);
  return { default: screen.KeyboardSettingsScreen };
});

export function KeyboardSettingsScreen(props: { onBack: () => void }) {
  return (
    <Suspense fallback={<div className="splash" aria-busy="true"><span className="spinner" /></div>}>
      <Screen {...props} />
    </Suspense>
  );
}
