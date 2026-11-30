/**
 * Cena do liquid glass na web (/app e simulador): o componente <liquid-glass>
 * original de zerowing (https://zerowing.in/glass, MIT). As peças (GlassPane.web.tsx)
 * são elementos marcados com `glass` dentro dela.
 *
 * O fundo: o plano de fundo escolhido em Ajustes › Aparência (src/app/backgrounds.ts),
 * passado ao componente como imagem (`backdrop`): é ele que o vidro refrata.
 */
import React, { createElement, useCallback } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import '@zerowing/liquid-glass';
import { useColors } from '../../keyboard/theme';
import { AppBackdrop } from '../components/AppBackdrop';
import { useBackground } from '../backgrounds';

/**
 * O componente põe o conteúdo num bloco interno (.content, no shadow DOM) que não
 * estica. Para o layout do React Native (flex em coluna, altura toda) funcionar
 * dentro dele, acrescenta uma regra ao shadow DOM do componente.
 */
const CONTENT_CSS = '.content { display: flex; flex-direction: column; height: 100%; min-height: 0; }';

// O tsconfig do app não tem os tipos do DOM: só o que é usado aqui
type Host = {
  shadowRoot: { adoptedStyleSheets?: unknown[]; appendChild(node: unknown): void } | null;
  ownerDocument: { createElement(tag: string): any };
  getBoundingClientRect(): { width: number; height: number };
  setAttribute(name: string, value: string): void;
  __keyconBackdrop?: string;
};

function stretchContent(el: Host) {
  const root = el.shadowRoot;
  if (!root || (root as { __keycon?: boolean }).__keycon) return;
  (root as { __keycon?: boolean }).__keycon = true;
  const Sheet = (globalThis as { CSSStyleSheet?: new () => { replaceSync(css: string): void } }).CSSStyleSheet;
  if (Sheet && Array.isArray(root.adoptedStyleSheets)) {
    const sheet = new Sheet();
    sheet.replaceSync(CONTENT_CSS);
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  } else {
    const tag = el.ownerDocument.createElement('style');
    tag.textContent = CONTENT_CSS;
    root.appendChild(tag);
  }
}

/** Põe a imagem de fundo na cena (só quando muda). */
function paintBackdrop(el: Host, url: string) {
  if (el.__keyconBackdrop === url) return;
  el.__keyconBackdrop = url;
  el.setAttribute('backdrop', url);
}

/** `overlay`: peças por cima das telas (a barra de baixo), dentro da cena para virarem vidro. */
export function GlassScene({ style, children, overlay }: { style?: StyleProp<ViewStyle>; children: ReactNode; overlay?: ReactNode }) {
  const colors = useColors();
  const { source } = useBackground(colors.scheme);
  const url = String(source);
  const attach = useCallback(
    (node: unknown) => {
      if (!node) return;
      const el = node as Host;
      stretchContent(el);
      paintBackdrop(el, url);
    },
    [url],
  );

  const layer = overlay ? (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {overlay}
    </View>
  ) : null;
  if (!colors.glass) {
    return (
      <View style={style}>
        <AppBackdrop />
        {children}
        {layer}
      </View>
    );
  }
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>;
  return createElement(
    'liquid-glass',
    {
      ref: attach,
      // Parado: sem o vidro seguindo o cursor. As peças continuam acompanhando o
      // layout, então a bolha da barra desliza normalmente.
      'reduce-motion': '',
      dim: '0',
      style: {
        // O conteúdo segue o layout do React Native (flex em coluna)
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        flex: flat.flex ?? 1,
        minHeight: 0,
        background: colors.canvas,
        color: 'inherit',
      },
    },
    children,
    layer,
  );
}
