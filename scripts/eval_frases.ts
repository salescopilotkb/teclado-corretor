/**
 * Mede o corretor com FRASES de conversa (português do Brasil), como no teclado: a cada espaço, a
 * palavra digitada passa pelo corretor com o contexto das anteriores.
 *  - limpa: a frase certa não pode mudar;
 *  - colada: faltou o espaço entre duas palavras;
 *  - letra no lugar do espaço: o dedo pegou c, v, b, n ou m em vez da barra ("vouniajar");
 *  - sem acento; dedo na tecla vizinha; letra faltando; letras invertidas.
 *
 * Uso: [NOVAS=1] npx tsx scripts/eval_frases.ts [tipo para listar as falhas]
 */
import { setLanguage, setSellingLanguage } from '../src/i18n';
import { buildLexicon, suggest } from '../src/keyboard/typing/lexicon';

const FRASES = `bom dia tudo bem com você
oi boa tarde como você está
eu vou te mandar as fotos da casa agora
você quer marcar uma visita amanhã às dez horas
não consegui falar com ele ontem
me passa seu telefone por favor
qual é o melhor horário para você
essa casa tem três quartos e dois banheiros
o preço já inclui a documentação
posso te ligar mais tarde
estou no trânsito chego em dez minutos
a gente precisa resolver isso hoje
muito obrigado pela atenção
fica tranquilo que eu resolvo
vou verificar com o banco e te aviso
o cliente pediu um desconto maior
quanto custa a entrada desse apartamento
você já viu o contrato que eu mandei
preciso dos seus documentos para continuar
qualquer dúvida é só me chamar
eu também acho que ficou muito bom
ela disse que não pode vir hoje
vamos fechar negócio ainda essa semana
quando você puder me liga
desculpa a demora para responder
o condomínio tem piscina e academia
tem vaga de garagem para dois carros
já estou chegando aí
pode ser na segunda de manhã
não tem problema a gente remarca
quero saber se ainda está disponível
o valor do financiamento depende da sua renda
vou te enviar a proposta por aqui
depois a gente conversa melhor
minha esposa gostou bastante da cozinha
acho que ele não entendeu direito
me manda a localização por favor
esse mês eu não vou conseguir
o pagamento foi feito ontem à noite
bom final de semana para você também
eles vão se mudar no próximo mês
será que dá para fazer mais barato
tenho outra opção na mesma região
o vídeo ficou muito grande para enviar
vou conversar com meu marido e te falo
obrigado por me avisar
eu preciso de uma resposta até sexta
está tudo certo com a sua aprovação
que horas você vai chegar
o corretor vai te mostrar a casa
fiquei muito feliz com a notícia
não esquece de trazer a identidade
estamos esperando por você
você pode me ajudar com uma coisa
faz tempo que a gente não se fala
eu te amo muito meu amor
onde você está agora
hoje eu estou de folga
vamos almoçar juntos amanhã
o carro está na oficina
minha mãe mandou um abraço
as crianças estão na escola
deixa que eu faço isso
acabei de sair do trabalho
me avisa quando chegar em casa
vou dormir cedo hoje
tá bom combinado então
sem problema nenhum
pode deixar comigo
já fiz o pagamento
qual o endereço da loja
vocês entregam aos sábados
o produto chegou com defeito
quero trocar por outro tamanho
tem na cor azul
aceita cartão de crédito
faço por cem reais à vista
o prazo de entrega é de cinco dias
gostaria de fazer um pedido
quantas unidades você precisa`.split('\n').map(l => l.split(' '));

/** Frases que não foram olhadas para ajustar o corretor: o número que vale é o delas. */
const NOVAS = `oi tudo certo por aí
bom dia pessoal hoje tem promoção
o apartamento fica perto do metrô
posso passar aí depois do almoço
você conseguiu falar com o gerente
a chave está na portaria do prédio
me manda uma foto do documento
o imóvel já foi vendido infelizmente
tenho interesse mas preciso pensar melhor
qual o valor do aluguel com condomínio
o banco aprovou o seu crédito
amanhã eu passo para pegar a chave
ele falou que vai demorar um pouco
não estou achando o endereço
pode mandar o orçamento por email
a reunião ficou para quinta de tarde
meu filho está doente vou ficar em casa
vou precisar cancelar nossa visita
aquele terreno ainda está à venda
o pintor termina a sala hoje
esqueci minha carteira no escritório
parabéns pelo seu aniversário
que notícia boa fico feliz por você
o motorista já saiu para a entrega
manda o comprovante quando pagar
essa cor não combina com a parede
estou com fome vamos comer alguma coisa
a loja abre às nove horas
o desconto vale só até domingo
preciso trocar a lâmpada do quarto
ninguém respondeu minha mensagem
vocês fazem entrega no meu bairro
o prazo termina na próxima semana
comprei um presente para minha irmã
a internet caiu de novo aqui
vou buscar as crianças mais cedo
o cliente gostou do projeto
faltou assinar a última página
você tem outra foto da varanda
a proposta foi aceita pelo dono`.split('\n').map(l => l.split(' '));

/** Certas do jeito que estão (gíria, abreviação, nome, inglês de todo dia): nunca podem mudar. */
const FICA = (
  'vc tb tbm pq td blz vlw flw pfv obg msg kkk kkkk rs rsrs haha hum opa eita uai ué né tá tô pra pro pros pras cê ' +
  'ok link site online show shopping delivery marketing feedback design layout post stories reels live chat login email ' +
  'whatsapp instagram facebook google youtube tiktok uber ifood pix nubank iphone samsung ceo seo lead leads closer coach ' +
  'Mario Mário Sid Bel Luca Léa Ivo Lia Noé Kaique Thiago Rafael Larissa Vitória Matheus Bruna Jéssica Cauã Enzo Luan Yuri ' +
  'cpf cnpj iptu itbi fgts inss rg cep sp rj mg bh tv dvd wifi gps zap mano mina bora partiu top massa véi cara sextou ' +
  'cozinhar varanda suíte lavabo sobrado quitinete kitnet cobertura geminado laje rufo drywall porcelanato corretor corretora'
).split(' ');

const VIZ: Record<string, string> = {
  q: 'wa', w: 'qes', e: 'wrd', r: 'etf', t: 'ryg', y: 'tuh', u: 'yij', i: 'uok', o: 'ipl', p: 'o', a: 'qsz', s: 'adw', d: 'sfe',
  f: 'dgr', g: 'fht', h: 'gjy', j: 'hku', k: 'jli', l: 'ko', z: 'xa', x: 'zcs', c: 'xvd', v: 'cbf', b: 'vng', n: 'bmh', m: 'nj',
};
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (s: string) => s[Math.floor(rand() * s.length)];
const plain = (w: string) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

setSellingLanguage('pt');
setLanguage('pt');
buildLexicon();

/** O que fica no campo depois do espaço. */
const ms: number[] = [];
function type(word: string, before: string[]): string {
  const ctx = before.slice(-12).map(w => w.toLowerCase());
  const t = performance.now();
  const r = suggest(word, 3, before.length ? ctx[ctx.length - 1] : '^', false, ctx, []);
  ms.push(performance.now() - t);
  return r.autocorrect ?? word;
}

const ver = process.argv[2];
const falhas: Record<string, string[]> = {};
const conta: Record<string, [ok: number, igual: number, total: number]> = {};
function caso(tipo: string, digitado: string, certo: string, before: string[]) {
  const saiu = type(digitado, before);
  const c = (conta[tipo] ??= [0, 0, 0]);
  c[2]++;
  if (saiu.toLowerCase() === certo) c[0]++;
  else {
    if (saiu === digitado) c[1]++;
    (falhas[tipo] ??= []).push(`${before.slice(-2).join(' ')} [${digitado}] → ${saiu}  (certo: ${certo})`);
  }
}

const conjunto = process.env.NOVAS ? NOVAS : FRASES;
for (const w of FICA) caso('não mexer', w, w.toLowerCase(), ['oi', 'tem']);
for (const f of conjunto) {
  f.forEach((w, i) => {
    const before = f.slice(0, i);
    caso('limpa', w, w, before);
    if (plain(w) !== w) caso('sem acento', plain(w), w, before);
    if (i + 1 < f.length && w.length + f[i + 1].length >= 5) {
      caso('colada', w + f[i + 1], `${w} ${f[i + 1]}`, before);
      caso('colada sem acento', plain(w + f[i + 1]), `${w} ${f[i + 1]}`, before);
      caso('letra no espaço', w + pick('cvbnm') + f[i + 1], `${w} ${f[i + 1]}`, before);
    }
    const p = plain(w);
    if (p.length >= 4) {
      const k = 1 + Math.floor(rand() * (p.length - 1));
      caso('tecla vizinha', p.slice(0, k) + pick(VIZ[p[k]] ?? 'e') + p.slice(k + 1), w, before);
      caso('letra faltando', p.slice(0, k) + p.slice(k + 1), w, before);
      const j = Math.floor(rand() * (p.length - 1));
      if (p[j] !== p[j + 1]) caso('invertidas', p.slice(0, j) + p[j + 1] + p[j] + p.slice(j + 2), w, before);
    }
  });
}
for (const [tipo, [ok, igual, total]] of Object.entries(conta)) {
  const erra = total - ok - igual;
  console.log(`${tipo.padEnd(18)} certo ${((ok / total) * 100).toFixed(1).padStart(5)}% | não mexeu ${((igual / total) * 100).toFixed(1).padStart(4)}% | trocou errado ${((erra / total) * 100).toFixed(1).padStart(4)}%  (${total})`);
}
ms.sort((a, b) => a - b);
console.log(`tempo: normal ${ms[ms.length >> 1].toFixed(2)} ms | pior 1% ${ms[Math.floor(ms.length * 0.99)].toFixed(2)} ms`);
if (ver) console.log((falhas[ver] ?? []).join('\n'));
