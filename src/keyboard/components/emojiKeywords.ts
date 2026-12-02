/**
 * Palavras para a busca de emojis (português, inglês e espanhol), uma linha por
 * emoji: "emoji palavra palavra...". Sem acento (a busca tira os acentos).
 * Lido só quando a pessoa abre a busca.
 */
const DATA = `
😀 sorriso feliz alegre rindo smile happy grin feliz sonrisa
😃 sorriso feliz alegre animado smile happy feliz
😄 sorriso feliz rindo alegre smile happy laugh
😁 sorriso dentes feliz grin smile
😆 rindo risada gargalhada laugh haha jaja
😅 rindo suor nervoso alivio sweat laugh
🤣 rolando de rir gargalhada kkk rofl laugh
😂 chorando de rir kkk risada lagrimas joy laugh lol jaja
🙂 sorriso leve ok smile
🙃 de cabeca para baixo ironia upside down
😉 piscadinha piscando wink guino
😊 sorriso timido fofo blush feliz smile
😇 anjo inocente angel halo
🥰 apaixonado amor coracoes love hearts amor
😍 apaixonado olhos de coracao amei love heart eyes
🤩 estrela deslumbrado incrivel star struck wow
😘 beijo beijinho kiss beso
😗 beijo kiss
😚 beijo olhos fechados kiss
😙 beijo sorriso kiss
😋 delicia gostoso fome yum delicioso
😛 lingua brincadeira tongue
😜 lingua piscando brincadeira zoeira crazy wink
🤪 maluco doido zoeira crazy loco
😝 lingua olhos fechados tongue
🤑 dinheiro rico grana money rich dinero
🤗 abraco abracar hug abrazo
🤭 risinho ops mao na boca giggle oops
🤫 silencio segredo shh quiet secreto
🤔 pensando duvida hmm thinking pensar
🤐 boca fechada zipper calado segredo
🤨 desconfiado sobrancelha suspeito suspicious
😐 neutro serio sem expressao neutral
😑 sem expressao tedio expressionless
😶 sem boca mudo sem palavras speechless
😏 malicioso sorriso de canto smirk
😒 entediado descontente unamused
🙄 revirando os olhos eye roll
😬 careta constrangido grimace nervioso
🤥 mentiroso pinoquio lying liar
😌 aliviado tranquilo relieved calma
😔 pensativo triste pensive triste
😪 sono sonolento sleepy
🤤 babando drool vontade
😴 dormindo sono zzz sleeping dormir
😷 mascara doente sick mask enfermo
🤒 doente febre termometro sick fever
🤕 machucado ferido hurt bandage
🤢 enjoo nausea nauseated
🤮 vomitando vomit nojo
🥵 calor quente hot calor
🥶 frio congelando cold frio
🥴 tonto bebado woozy mareado
😵 tonto confuso dizzy
🤯 cabeca explodindo chocado mind blown
🤠 cowboy vaqueiro chapeu
🥳 festa comemoracao aniversario party celebrar fiesta
😎 oculos escuros legal top cool
🤓 nerd oculos estudioso
🧐 monoculo analisando curioso
😕 confuso confused
😟 preocupado worried preocupado
🙁 triste frowning
😮 surpreso boca aberta surprised
😯 surpreso hushed
😲 espantado chocado astonished
😳 envergonhado corado flushed vergonha
🥺 por favor olhos pidoes pleading carinha
😦 assustado frowning
😧 angustiado anguished
😨 medo assustado fearful miedo
😰 ansioso suor frio anxious
😥 triste aliviado sad
😢 chorando triste lagrima cry sad llorar
😭 chorando muito triste sob cry llorando
😱 grito medo panico scream
😖 confuso aflito confounded
😣 persistente perseverante
😞 decepcionado disappointed
😓 suor cansado sweat
😩 exausto cansado weary
😫 cansado tired
🥱 bocejo sono yawn
😤 bufando orgulho triunfo huff
😡 raiva bravo furioso angry enojado
😠 bravo irritado angry
🤬 xingando palavrao cursing
😈 diabinho malvado devil
👿 diabo bravo imp
💀 caveira morto morri skull
💩 coco poop
🤡 palhaco clown payaso
👻 fantasma ghost
👽 alien et extraterrestre
🤖 robo robot
👋 tchau oi ola acenando wave hola adios
🤚 mao levantada raised hand
🖐️ mao aberta hand
✋ mao pare stop high five
🖖 vulcan spock
👌 ok perfeito beleza ok perfecto
🤏 pouquinho pinch poco
✌️ paz vitoria peace
🤞 dedos cruzados sorte torcendo fingers crossed suerte
🤟 te amo love you
🤘 rock roqueiro
🤙 me liga ligar call me hang loose
👈 esquerda apontando left
👉 direita apontando right
👆 para cima up
👇 para baixo down abajo
☝️ um dedo atencao up
👍 joinha legal ok positivo like sim thumbs up
👎 negativo nao dislike thumbs down
✊ punho forca fist
👊 soco punho bump
🤛 soco esquerda fist
🤜 soco direita fist
👏 palmas aplausos parabens clap aplausos
🙌 maos para cima celebrar comemorar hooray
👐 maos abertas open hands
🤲 maos juntas palms
🤝 aperto de maos acordo negocio fechado deal handshake trato
🙏 por favor obrigado reza gratidao amem please thanks gracias
✍️ escrevendo assinar contrato writing firmar
💅 unha esmalte manicure nails
🤳 selfie
💪 forca musculo academia strong fuerza
👀 olhos olhando vendo eyes mirar
👅 lingua tongue
👄 boca labios lips
💋 beijo batom kiss
👶 bebe baby
🧒 crianca child
👦 menino boy nino
👧 menina girl nina
🧑 pessoa person
👨 homem man hombre
👩 mulher woman mujer
🧓 idoso older
👴 avo vovo idoso grandpa abuelo
👵 avo vovo idosa grandma abuela
🙋 levantando a mao pergunta raising hand
🙆 ok gesto
🙅 nao nada feito no
🤷 sei la nao sei duvida shrug
🤦 facepalm vergonha que isso
💁 atendente informacao tipping hand
🙇 reverencia desculpa bow
🧑‍💻 programador computador trabalho tech
👨‍💼 empresario homem de negocios vendedor corretor businessman
👩‍💼 empresaria mulher de negocios vendedora corretora businesswoman
👪 familia family
💑 casal couple pareja
💏 beijo casal kiss couple
❤️ coracao amor vermelho love heart corazon
🧡 coracao laranja orange heart
💛 coracao amarelo yellow heart
💚 coracao verde green heart
💙 coracao azul blue heart
💜 coracao roxo purple heart
🖤 coracao preto black heart
🤍 coracao branco white heart
🤎 coracao marrom brown heart
💔 coracao partido triste broken heart
❣️ exclamacao coracao heart
💕 dois coracoes amor love
💞 coracoes girando amor
💓 coracao batendo amor
💗 coracao crescendo amor
💖 coracao brilhante amor sparkle
💘 coracao flecha cupido amor
💝 coracao presente amor gift
💟 coracao decoracao
✅ certo feito concluido check sim ok listo
☑️ marcado check
✔️ certo correto check
❌ errado nao cancelar x no
❎ errado x cross
➕ mais adicionar plus
➖ menos minus
❗ exclamacao importante atencao
❓ pergunta duvida interrogacao question
⭐ estrela favorito star estrella
🌟 estrela brilhante destaque star
✨ brilho brilhante novo sparkles magia
⚡ raio rapido energia lightning
🔥 fogo quente top bombando fire fuego oferta
💯 cem cem por cento perfeito hundred
💢 raiva anger
💥 explosao boom
💫 tonto estrela dizzy
💦 gotas agua suor water
💨 rapido vento dash
⏰ despertador horario hora alarme alarm reloj
⌛ ampulheta tempo prazo hourglass
⚠️ atencao aviso cuidado warning
🚫 proibido nao pode prohibited
⛔ proibido entrada no entry
📌 fixar alfinete importante pin
📍 local localizacao endereco mapa pin location ubicacion
🔔 sino notificacao lembrete bell
🎉 festa parabens comemoracao party celebrar fiesta felicidades
🎊 confete festa confetti
🎁 presente gift regalo
🏆 trofeu campeao vencedor trophy
🥇 medalha de ouro primeiro gold
🥈 medalha de prata segundo silver
🥉 medalha de bronze terceiro bronze
🆕 novo new nuevo
🆗 ok
🆓 gratis free gratuito
🔝 top
▶️ play video iniciar
⏸️ pausa pause
🔁 repetir repeat
🐶 cachorro cao dog perro
🐱 gato cat
🐭 rato mouse
🐹 hamster
🐰 coelho rabbit conejo
🦊 raposa fox
🐻 urso bear oso
🐼 panda
🐨 coala koala
🐯 tigre tiger
🦁 leao lion leon
🐮 vaca cow
🐷 porco pig cerdo
🐸 sapo frog
🐵 macaco monkey mono
🐔 galinha chicken gallina
🐧 pinguim penguin
🐦 passaro bird pajaro
🐤 pintinho chick
🦆 pato duck
🦅 aguia eagle
🦉 coruja owl
🐴 cavalo horse caballo
🦄 unicornio unicorn
🐝 abelha bee
🦋 borboleta butterfly mariposa
🐌 caracol lento snail
🐞 joaninha ladybug
🐢 tartaruga lento turtle tortuga
🐍 cobra snake
🐙 polvo octopus
🐠 peixe fish pez
🐬 golfinho dolphin
🐳 baleia whale
🌵 cacto cactus
🎄 arvore de natal natal christmas navidad
🌲 pinheiro arvore tree
🌳 arvore tree arbol
🌴 coqueiro praia palmeira palm
🌱 broto planta muda sprout
🌿 erva planta herb
🍀 trevo sorte clover luck
🍁 folha outono maple
🌷 tulipa flor tulip
🌹 rosa flor rose
🌻 girassol flor sunflower
🌼 flor blossom
🌸 flor de cerejeira flor blossom
💐 buque flores bouquet ramo
🌞 sol sorrindo sun
🌝 lua cheia moon
🌙 lua noite moon luna
🌈 arco iris rainbow
☀️ sol calor sun sol
⛅ sol com nuvem tempo
☁️ nuvem cloud nube
🌧️ chuva rain lluvia
⛈️ tempestade storm
❄️ neve frio snow
☃️ boneco de neve snowman
🌊 onda mar praia wave ola
🍏 maca verde apple
🍎 maca apple manzana
🍐 pera pear
🍊 laranja orange naranja
🍋 limao lemon limon
🍌 banana platano
🍉 melancia watermelon sandia
🍇 uva grapes
🍓 morango strawberry fresa
🍒 cereja cherry
🍑 pessego peach durazno
🥭 manga mango
🍍 abacaxi pineapple pina
🥥 coco coconut
🥝 kiwi
🍅 tomate tomato
🥑 abacate avocado aguacate
🥦 brocolis broccoli
🥕 cenoura carrot zanahoria
🌽 milho corn maiz
🥔 batata potato papa
🍞 pao bread pan
🥐 croissant
🥖 baguete pao
🧀 queijo cheese queso
🥚 ovo egg huevo
🍳 ovo frito cafe da manha fried egg
🥓 bacon
🥩 carne bife churrasco meat steak
🍗 frango coxa chicken pollo
🍖 carne osso meat
🌭 cachorro quente hot dog
🍔 hamburguer lanche burger hamburguesa
🍟 batata frita fries papas
🍕 pizza
🥪 sanduiche sandwich
🌮 taco
🌯 burrito
🥗 salada salad ensalada
🍝 macarrao espaguete pasta
🍜 lamen sopa ramen
🍣 sushi japones
🍱 bento marmita
🍤 camarao shrimp
🍦 sorvete ice cream helado
🍰 bolo fatia torta cake pastel
🎂 bolo de aniversario parabens birthday cake cumpleanos
🧁 cupcake bolinho
🍫 chocolate
🍬 bala doce candy
🍭 pirulito lollipop
🍩 rosquinha donut
🍪 biscoito cookie galleta
☕ cafe coffee
🍵 cha tea te
🥤 refrigerante suco copo drink
🍺 cerveja beer cerveza
🍻 brinde cerveja cheers
🍷 vinho wine vino
🥂 brinde champanhe celebrar cheers
🍾 champanhe comemorar champagne
⚽ futebol bola soccer futbol
🏀 basquete basketball
🏈 futebol americano football
⚾ beisebol baseball
🎾 tenis tennis
🏐 volei volleyball
🏉 rugby
🎱 sinuca bilhar pool
🏓 ping pong
🏸 badminton
🥊 boxe luva boxing
🏋️ academia musculacao gym
🚴 bicicleta ciclismo bike
🏊 natacao nadar swim
⛳ golfe golf
🎮 videogame jogo game
🎲 dado jogo dice
🎯 alvo meta objetivo target
🎸 violao guitarra musica guitar
🎤 microfone cantar karaoke mic
🎧 fone de ouvido musica audio headphones
🎬 filme cinema video movie
🎨 arte pintura art
🚗 carro auto car coche
🚕 taxi
🚙 carro suv car
🚌 onibus bus
🏎️ carro de corrida race car
🚓 policia police
🚑 ambulancia ambulance
🚒 bombeiros fire truck
🚚 caminhao entrega frete mudanca truck delivery
🛵 moto entrega motoboy scooter
🏍️ moto motorcycle
🚲 bicicleta bike bici
✈️ aviao viagem voo plane travel avion
🚀 foguete lancamento rocket
⛵ barco veleiro boat
🚢 navio ship
🏠 casa lar imovel home house casa
🏡 casa com jardim imovel house garden
🏢 predio escritorio apartamento building office edificio
🏬 loja shopping store
🏦 banco bank
🏨 hotel
🏪 loja conveniencia store tienda
🏫 escola school
⛪ igreja church iglesia
🏖️ praia ferias beach playa
🏝️ ilha island
⛰️ montanha mountain
🗽 estatua da liberdade nova york
🗼 torre tower
🌎 mundo terra globo world
📱 celular telefone phone celular movil
💻 notebook computador laptop
⌨️ teclado keyboard
🖥️ computador desktop
🖨️ impressora printer
📷 camera foto camera
📸 foto flash camera
📹 filmadora video
🎥 camera de filme video
📞 telefone ligacao phone call llamada
☎️ telefone phone
📺 televisao tv
📻 radio
⏱️ cronometro tempo timer
💡 ideia lampada idea
🔦 lanterna flashlight
🕯️ vela candle
💸 dinheiro voando gastos money
💵 dinheiro nota dolar money dinero
💰 saco de dinheiro grana money bag
💳 cartao de credito pagamento card tarjeta
💎 diamante joia diamond
⚖️ balanca justica scale
🔧 chave inglesa ferramenta wrench
🔨 martelo hammer
🛠️ ferramentas tools herramientas
🔑 chave key llave
🗝️ chave antiga key
🚪 porta door puerta
🛏️ cama bed
🛋️ sofa couch
🚿 chuveiro shower
🛁 banheira bath
🧴 frasco locao lotion
🧹 vassoura limpeza broom
🧺 cesto basket
🛒 carrinho de compras compras shopping cart carrito
✉️ envelope carta email mail
📧 email e-mail correio
📦 caixa pacote entrega encomenda package caja
📝 anotacao nota memo
📄 documento pagina document
📅 calendario data agenda calendar
📆 calendario agenda calendar
📊 grafico relatorio chart
📈 grafico subindo crescimento vendas chart up
📉 grafico caindo chart down
📋 prancheta lista clipboard
📎 clipe anexo clip
✂️ tesoura scissors
🔒 cadeado fechado seguro lock
🔓 cadeado aberto unlock
🖊️ caneta pen
✏️ lapis pencil
📚 livros books libros
📖 livro aberto book libro
🏁 bandeira quadriculada chegada finish
🚩 bandeira vermelha flag
🏳️ bandeira branca flag
🇧🇷 brasil bandeira brazil
🇵🇹 portugal bandeira
🇺🇸 estados unidos eua usa bandeira
🇨🇦 canada bandeira
🇲🇽 mexico bandeira
🇦🇷 argentina bandeira
🇨🇴 colombia bandeira
🇨🇱 chile bandeira
🇪🇸 espanha spain bandeira
🇬🇧 reino unido inglaterra uk bandeira
🇫🇷 franca france bandeira
🇮🇹 italia italy bandeira
🇩🇪 alemanha germany bandeira
🇯🇵 japao japan bandeira
🇺🇾 uruguai uruguay bandeira
🇵🇾 paraguai paraguay bandeira
🇵🇪 peru bandeira
🇧🇴 bolivia bandeira
🇻🇪 venezuela bandeira
🇪🇺 uniao europeia europa bandeira
`;

let index: Array<{ emoji: string; words: string }> | null = null;

/** Lista emoji → palavras (montada uma vez, na primeira busca). */
function emojiIndex() {
  if (index) return index;
  index = DATA.split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const space = line.indexOf(' ');
      return { emoji: line.slice(0, space), words: ` ${line.slice(space + 1)} ` };
    });
  return index;
}

/** Minúsculas e sem acento. */
function plain(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/**
 * Emojis que combinam com a busca: todas as palavras digitadas aparecem (início de
 * palavra conta mais). "cora" acha ❤️ e 💔; "casa" acha 🏠 e 🏡.
 */
export function searchEmojis(query: string, limit = 60): string[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: Array<{ emoji: string; score: number }> = [];
  for (const { emoji, words: text } of emojiIndex()) {
    let score = 0;
    let all = true;
    for (const w of words) {
      if (text.includes(` ${w} `)) score += 3;
      else if (text.includes(` ${w}`)) score += 2;
      else if (text.includes(w)) score += 1;
      else {
        all = false;
        break;
      }
    }
    if (all) scored.push({ emoji, score });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(s => s.emoji);
}
