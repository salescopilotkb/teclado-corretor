/**
 * true quando as telas do app rodam no painel do computador (locker/src/painel), que liga
 * esta marca antes de carregá-las. No celular e na versão web de testes, é sempre false.
 */
export const DESKTOP_PANEL = !!(globalThis as { __KEYCON_PANEL__?: boolean }).__KEYCON_PANEL__;
