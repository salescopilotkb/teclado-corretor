/** Conta de exemplo do painel (demonstração e prévia): uma loja, com os mesmos produtos do Locker de exemplo. */
import { addDays, todayISO } from '../../../src/agenda/agenda';
import { DEMO_FILES } from '../../../src/files/demoLocker';
import { getLanguage } from '../../../src/i18n';
import { Repo, storage } from '../../../src/storage/storage';
import type { CRMLead, ProductFolder, ScheduleItem, SellerProfile, ShortcutsData } from '../../../src/types';
import { themePreference } from '../theme';

type Three = [pt: string, en: string, es: string];

export function seedDemo(userId: string) {
  if (Repo.getUserId() === userId && Repo.getFolders().length) return;
  Repo.setAuthToken('demo');
  Repo.setUserId(userId);
  Repo.setTheme(themePreference());
  // Só no desenvolvimento: conteúdo próprio para as imagens do site
  const own = import.meta.env.DEV ? (globalThis as { __KEYCON_SEED__?: Record<string, unknown> }).__KEYCON_SEED__ : undefined;
  if (own) {
    for (const [key, value] of Object.entries(own)) storage.set(key, typeof value === 'string' ? value : JSON.stringify(value));
    return;
  }
  const lang = getLanguage();
  const x = ([pt, en, es]: Three) => ({ pt, en, es })[lang];
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const file = (id: string) => DEMO_FILES.find(f => f.id === id)!;
  const product = (id: string, price: number, about: Three) => ({
    id: `p-${id}`,
    title: file(id).title[lang],
    price,
    shortDescription: x(about),
    attributes: [],
    datasheetUrl: '',
    photos: [{ id: `f-${id}`, type: 'image' as const, title: file(id).title[lang], url: file(id).art ?? '' }],
    videos: [],
  });
  const seller: SellerProfile = {
    name: 'Rafael Martinez',
    business: 'Bella Store',
    phone: '',
    segment: 'general',
    language: lang,
    market: ({ pt: 'US_PT', en: 'US_EN', es: 'US_ES' } as const)[lang],
    country: 'US',
    currency: 'USD',
  };
  const folders: ProductFolder[] = [
    {
      id: 'c-bolsas',
      name: x(['Bolsas', 'Bags', 'Bolsos']),
      products: [
        product('a1', 129, ['Couro macio, alça ajustável e bolso interno.', 'Soft leather, adjustable strap and inner pocket.', 'Cuero suave, correa ajustable y bolsillo interior.']),
        product('a2', 149, ['Para o dia a dia, cabe um notebook de 13".', 'Everyday bag that fits a 13" laptop.', 'Para el día a día, cabe una laptop de 13".']),
      ],
    },
    {
      id: 'c-calcados',
      name: x(['Calçados', 'Shoes', 'Calzado']),
      products: [
        product('a3', 89, ['Leve e confortável. Do 5 ao 11.', 'Light and comfortable. Sizes 5 to 11.', 'Ligeras y cómodas. Del 5 al 11.']),
        product('a4', 64, ['Tira de couro e salto baixo.', 'Leather straps and a low heel.', 'Tiras de cuero y tacón bajo.']),
      ],
    },
  ];
  const shortcuts: ShortcutsData = {
    texts: [
      { id: 't1', title: x(['Boas-vindas', 'Welcome', 'Bienvenida']), text: x(['Oi! Que bom falar com você. O que você procura?', 'Hi! Great to hear from you. What are you looking for?', '¡Hola! Qué gusto saludarte. ¿Qué buscas?']) },
      { id: 't2', title: x(['Prazo de entrega', 'Delivery time', 'Plazo de entrega']), text: x(['Entregamos em 2 a 4 dias úteis.', 'We deliver in 2 to 4 business days.', 'Entregamos en 2 a 4 días hábiles.']) },
      { id: 't3', title: x(['Formas de pagamento', 'Payment options', 'Formas de pago']), text: x(['Você pode pagar com cartão ou transferência.', 'You can pay by card or bank transfer.', 'Puedes pagar con tarjeta o transferencia.']) },
    ],
    audios: [],
    links: [{ id: 'l1', title: x(['Nosso site', 'Our website', 'Nuestro sitio']), url: 'https://keyconapp.com' }],
  };
  const today = todayISO();
  const agenda: ScheduleItem[] = [
    { id: 'g1', kind: 'meeting', title: x(['Mostrar a coleção nova', 'Show the new collection', 'Mostrar la nueva colección']), date: today, time: '15:00', clientName: 'Jessica Miller', clientPhone: '+1 407 555 0132', done: false },
    { id: 'g2', kind: 'task', title: x(['Mandar fotos das bolsas', 'Send the bag photos', 'Enviar fotos de los bolsos']), date: today, clientName: 'Sarah Davis', done: false },
    { id: 'g3', kind: 'meeting', title: x(['Entrega do pedido', 'Order delivery', 'Entrega del pedido']), date: addDays(today, 1), time: '10:30', clientName: 'David Wilson', clientPhone: '+1 407 555 0177', done: false },
  ];
  const lead = (id: string, clientName: string, end: string, stage: string, days: number, tags: string[]): CRMLead => ({ id, clientName, phone: `+1 407 555 01${end}`, stage, lastContactAt: ago(days), createdAt: ago(days + 4), tags });
  const crm = [
    lead('c1', 'Jessica Miller', '32', 'Proposta', 0, ['VIP']),
    lead('c2', 'Michael Brown', '55', 'Novo Lead', 0, ['Instagram']),
    lead('c3', 'Sarah Davis', '61', 'Em Atendimento', 1, []),
    lead('c4', 'David Wilson', '77', 'Fechamento', 2, ['VIP']),
  ];
  Repo.setSeller(seller);
  Repo.setFolders(folders);
  storage.set('user.shortcuts', JSON.stringify(shortcuts));
  storage.set('user.agenda', JSON.stringify(agenda));
  storage.set('user.crm', JSON.stringify(crm));
}
