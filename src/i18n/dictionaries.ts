/**
 * Traduções carregadas só quando o idioma é usado (como as listas de palavras do
 * teclado): no iPhone o teclado tem pouca memória, e quem usa em português nunca
 * carrega inglês e espanhol. Com o `require` dentro da função, o Metro só roda o
 * módulo do idioma pedido.
 *
 * (Na versão web, dictionaries.web.ts carrega tudo de uma vez: lá não há limite.)
 */
/* eslint-disable @typescript-eslint/no-var-requires */
export function loadDictionary(lang: 'en' | 'es'): Record<string, string> {
  if (lang === 'en') return require('./en').EN as Record<string, string>;
  return require('./es').ES as Record<string, string>;
}
