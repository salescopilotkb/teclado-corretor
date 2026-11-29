import { useEffect, useState } from 'react';
import { isLiteMode, onLiteModeChange } from '../utils/idle';

/** true = celular fraco ou em economia de bateria (o teclado corta os enfeites). */
export function useLiteMode(): boolean {
  const [lite, setLite] = useState(isLiteMode);
  useEffect(() => onLiteModeChange(setLite), []);
  return lite;
}
