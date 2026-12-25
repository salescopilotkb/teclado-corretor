/**
 * Avisos e perguntas das telas do app (Alert.alert) no painel: uma janela com todos os
 * botões. Aviso curto de sucesso vira uma faixa que some sozinha.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { t } from '../../../src/i18n';

interface Choice {
  text?: string;
  onPress?: (value?: string) => void;
  style?: 'default' | 'cancel' | 'destructive';
}
interface Question {
  id: number;
  title: string;
  message?: string;
  buttons: Choice[];
}

let nextId = 1;
let queue: Question[] = [];
let show: (list: Question[]) => void = () => {};
let toast: (text: string) => void = () => {};

export function ask(title: string, message?: string, buttons?: Choice[]) {
  // "Sucesso", "Salvo": não precisa parar a pessoa
  if ((!buttons || !buttons.length) && message && [t('Sucesso'), t('Salvo')].includes(title)) return toast(message);
  queue = [...queue, { id: nextId++, title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] }];
  show(queue);
}

Alert.alert = ask as typeof Alert.alert;

export const isAsking = () => queue.length > 0;

export function Dialogs() {
  const [list, setList] = useState(queue);
  const [note, setNote] = useState('');
  useEffect(() => {
    show = setList;
    toast = setNote;
    return () => {
      show = () => {};
      toast = () => {};
    };
  }, []);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(''), 3500);
    return () => clearTimeout(timer);
  }, [note]);
  const q = list[0];
  return (
    <>
      {q ? <QuestionBox key={q.id} q={q} /> : null}
      <div className="painel-toast" role="status" hidden={!note}>
        {note}
      </div>
    </>
  );
}

function QuestionBox({ q }: { q: Question }) {
  const box = useRef<HTMLDivElement>(null);
  const answer = (b?: Choice) => {
    queue = queue.filter(x => x.id !== q.id);
    show(queue);
    b?.onPress?.();
  };
  const cancel = q.buttons.find(b => b.style === 'cancel') ?? (q.buttons.length === 1 ? q.buttons[0] : undefined);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLButtonElement>('.dialog-actions button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !cancel) return;
      e.stopImmediatePropagation();
      answer(cancel);
    };
    addEventListener('keydown', onKey, true);
    return () => {
      removeEventListener('keydown', onKey, true);
      before?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const main = [...q.buttons].reverse().find(b => b.style !== 'cancel');
  return (
    <div className="dialog-layer over" onMouseDown={e => e.target === e.currentTarget && cancel && answer(cancel)}>
      <div ref={box} className="dialog" role="alertdialog" aria-modal="true" aria-labelledby={`q${q.id}`}>
        <h2 id={`q${q.id}`}>{q.title}</h2>
        {q.message ? <p className="muted dialog-text">{q.message}</p> : null}
        <div className="dialog-actions wrap">
          {q.buttons.map((b, i) => (
            <button key={i} className={`btn ${b.style === 'destructive' ? 'danger' : b === main ? 'primary' : 'ghost'}`} onClick={() => answer(b)}>
              {b.text ?? 'OK'}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
