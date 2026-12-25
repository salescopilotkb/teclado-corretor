/** Início do painel: o dia, o que já está cadastrado e os atalhos para cadastrar. */
import React from 'react';
import { formatDayLong, formatDayMedium, kindLabel, todayISO, upcoming } from '../../../src/agenda/agenda';
import { getLanguage, t } from '../../../src/i18n';
import { formatClock } from '../../../src/i18n/clock';
import type { PlanInfo } from '../../../src/plans/planInfo';
import { getSegment } from '../../../src/segments/segments';
import { Repo } from '../../../src/storage/storage';
import type { SellerProfile } from '../../../src/types';
import { Icon } from '../icons';
import type { IconName } from '../icons';
import type { OpenWith } from './Screens';
import type { PanelSection } from './sections';

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? t('Bom dia') : h < 18 ? t('Boa tarde') : t('Boa noite');
}

export function Home({ seller, plan, onOpen }: { seller: SellerProfile; plan: PlanInfo; onOpen: (section: PanelSection, openWith?: OpenWith) => void }) {
  const segment = getSegment(seller.segment);
  const folders = Repo.getCatalog();
  const products = folders.flatMap(f => f.products.map(p => ({ ...p, folder: f.name })));
  const shortcuts = Repo.getAllShortcuts();
  const next = plan.limits.agenda ? upcoming(Repo.getAllAgenda(), 5) : [];
  const today = todayISO();
  const count = shortcuts.texts.length + shortcuts.audios.length + shortcuts.links.length;
  const first = seller.name.trim().split(/\s+/)[0] ?? '';

  const actions: Array<{ icon: IconName; title: string; text: string; go: () => void }> = [
    { icon: 'arrowUp', title: t('Enviar arquivos'), text: t('Arraste do computador para o Locker'), go: () => onOpen('locker') },
    { icon: 'box', title: t('Novo {item}', { item: segment.terms.item }), text: t('Foto, preço e descrição'), go: () => onOpen('products', { newProduct: true }) },
    { icon: 'bolt', title: t('Novo atalho'), text: t('Texto, áudio ou link pronto'), go: () => onOpen('shortcuts') },
    { icon: 'calendar', title: t('Novo compromisso'), text: t('Com dia, hora e cliente'), go: () => onOpen('agenda') },
  ];
  const totals: Array<{ id: PanelSection; label: string; value: number }> = [
    { id: 'products', label: segment.terms.catalog, value: products.length },
    { id: 'shortcuts', label: t('Atalhos'), value: count },
    ...(plan.limits.crm ? [{ id: 'clients' as const, label: t('Clientes'), value: Repo.getAllCRM().length }] : []),
  ];

  return (
    <div className="inicio">
      <header className="inicio-top">
        <p className="muted">{formatDayLong(today, getLanguage())}</p>
        <h1>{first ? `${greeting()}, ${first}` : greeting()}</h1>
        <p className="muted">{t('O que você cadastra aqui aparece no teclado do celular.')}</p>
      </header>

      <section className="inicio-actions" aria-label={t('Cadastrar')}>
        {actions.map(a => (
          <button key={a.title} className="inicio-action" onClick={a.go}>
            <span className="inicio-icon">
              <Icon name={a.icon} size={22} />
            </span>
            <b>{a.title}</b>
            <span className="muted">{a.text}</span>
          </button>
        ))}
      </section>

      <div className="inicio-cols">
        <section className="inicio-card">
          <div className="inicio-head">
            <h2>{t('Próximos compromissos')}</h2>
            <button className="btn ghost" onClick={() => onOpen('agenda')}>
              {t('Ver agenda')}
            </button>
          </div>
          {next.length ? (
            <ul className="inicio-list">
              {next.map(i => (
                <li key={i.id}>
                  <button onClick={() => onOpen('agenda')}>
                    <span className="inicio-when">
                      <b>{i.time ? formatClock(i.time) : t('Dia todo')}</b>
                      <span className="muted">{i.date === today ? t('Hoje') : formatDayMedium(i.date)}</span>
                    </span>
                    <span className="inicio-what">
                      <b>{i.title}</b>
                      <span className="muted">{[kindLabel(i), i.clientName].filter(Boolean).join(' · ')}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted inicio-empty">{plan.limits.agenda ? t('Nada marcado por enquanto.') : t('A agenda faz parte dos planos pagos.')}</p>
          )}
        </section>

        <section className="inicio-card">
          <div className="inicio-head">
            <h2>{t('No seu teclado')}</h2>
          </div>
          <div className="inicio-totals">
            {totals.map(x => (
              <button key={x.id} onClick={() => onOpen(x.id)}>
                <strong>{x.value}</strong>
                <span className="muted">{x.label}</span>
              </button>
            ))}
          </div>
          {products.length ? (
            <div className="inicio-photos">
              {products
                .filter(p => p.photos[0]?.url)
                .slice(0, 4)
                .map(p => (
                  <button key={p.id} onClick={() => onOpen('products')} title={p.title}>
                    <img src={p.photos[0].url} alt={p.title} loading="lazy" />
                  </button>
                ))}
            </div>
          ) : (
            <p className="muted inicio-empty">{t('Cadastre o primeiro produto e ele já aparece no teclado.')}</p>
          )}
        </section>
      </div>
    </div>
  );
}
