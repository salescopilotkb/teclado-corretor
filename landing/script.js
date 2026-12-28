/* KEYCON · landing page */

// Versão dos arquivos: troque a cada publicação para o navegador não usar imagens antigas
// (a mesma usada no ?v= de index.html)
var ASSET_VERSION = '2026122801';

// ── Preencha aqui quando tiver os links ────────────────────────────────
// Enquanto um link das lojas estiver vazio, o botão mostra "Em breve".
// Sem e-mail, o botão "Fale com a gente" fica escondido.
var CONFIG = {
  googlePlayUrl: 'https://play.google.com/store/apps/details?id=com.keycon.app',
  appStoreUrl: '',    // ex.: 'https://apps.apple.com/app/idXXXXXXXXXX'
  contactEmail: 'support@keyconapp.com',
  // Pixel da Meta: só carrega depois do "Aceitar" no aviso de cookies (veja o fim do arquivo)
  metaPixelId: '1825988711961690',
  // Google Tag Manager: também só carrega depois do "Aceitar"
  gtmId: 'GTM-K4FM43WW',
  // Google Analytics 4: também só carrega depois do "Aceitar". Não crie outra tag
  // do Analytics com este ID dentro do GTM, senão as visitas contam em dobro.
  gaId: 'G-P4XQBDV735',
  // Lista de espera: tabela "waitlist" do Supabase do app (supabase/schema.sql).
  // A chave "anon" é pública (a mesma do app) e só permite SE INSCREVER;
  // ninguém lê a lista pelo site. NUNCA coloque aqui a chave "service_role".
  waitlist: {
    url: 'https://ldobmaflbrqruqfalkvi.supabase.co',
    anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imxkb2JtYWZsYnJxcnVxZmFsa3ZpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI1MzEwOTEsImV4cCI6MjEwODEwNzA5MX0.k1WcYVSUeLarzNLIMC5lx0f-_8Citgajgu13KV2w1iw',
  },
};

// ── Textos em português e espanhol (o inglês está no próprio HTML) ─────
var I18N = {
  pt: {
    "cv.b1": "Olá, tudo bem? Quanto é esse bolo?",
    "cv.b2": "$145. Massa de baunilha e morango fresco.",
    "cv.b3": "Que lindo! Quero um para sábado.",
    "cv.c1": "Você tem fotos e vídeos desse carro?",
    "cv.c2": "$28,900. Um dono, revisões em dia.",
    "cv.c3": "Perfeito! Posso ver amanhã?",
    "cv.s1": "Olá, tudo bem? Pode me explicar mais sobre essa bolsa?",
    "cv.s2": "Adorei! Vou querer.",
    "cv.h1": "Oi! Posso visitar essa casa amanhã?",
    "cv.h2": "Visita marcada: amanhã às 3:00 PM. Te espero lá!",
    "cv.h3": "Ótimo, até amanhã!",
    "cv.bt": "foto e preço",
    "cv.ct": "fotos e vídeo",
    "cv.st": "áudio salvo",
    "cv.ht": "visita marcada",
    "ms.m.lk": "Locker",
    "ms.m.prod": "Produtos",
    "ms.m.at": "Atalhos",
    "ms.m.cal": "Agenda",
    "ms.m.cl": "CRM",
    "ms.m.ask": "Perguntas",
    "ms.1a": "Guarda esse vídeo no KEYCON, na pasta Casamentos.",
    "ms.1r": "Pronto. Está no Locker, na pasta Casamentos.",
    "ms.1o": "No KEYCON, em Locker",
    "ms.1b": "Casamentos",
    "ms.1c": "1 vídeo novo",
    "ms.2a": "Cadastra esse buquê no KEYCON por 68 dólares.",
    "ms.2r": "Está nos seus produtos: Buquê de rosas coral, $68.",
    "ms.2o": "No KEYCON, em Produtos",
    "ms.2b": "Buquê de rosas coral",
    "ms.2c": "$68, com a foto",
    "ms.3a": "Salva um atalho no KEYCON: entregamos até as 6 da tarde, de segunda a sábado.",
    "ms.3r": "Salvei como Horário de entrega.",
    "ms.3o": "No KEYCON, em Atalhos",
    "ms.3b": "Horário de entrega",
    "ms.3c": "Pronto para mandar pelo teclado",
    "ms.4a": "Agenda no KEYCON uma reunião com a Marina amanhã às 3 da tarde e me lembra 30 minutos antes.",
    "ms.4r": "Pronto. Marina, amanhã às 3:00 PM, com lembrete às 2:30.",
    "ms.4o": "No KEYCON, em Agenda",
    "ms.4b": "Reunião com Marina",
    "ms.4c": "Amanhã, 3:00 PM. Lembrete 30 min antes.",
    "ms.5a": "Coloca a Ana nos meus clientes do KEYCON. Ela quer 40 arranjos para um casamento.",
    "ms.5r": "A Ana está nos seus clientes, com a anotação do casamento.",
    "ms.5o": "No KEYCON, em CRM",
    "ms.5b": "Ana",
    "ms.5c": "Anotação: 40 arranjos, casamento",
    "ms.6a": "Tenho alguma reunião amanhã no KEYCON?",
    "ms.6r": "Tem duas: Marina às 3:00 PM e a entrega da igreja às 5:30 PM.",
    "ms.6o": "No KEYCON, em Agenda",
    "ms.6b": "Amanhã: 2 compromissos",
    "ms.6c": "3:00 PM Marina, 5:30 PM Entrega da igreja",
    "ms.lead": "Fale com o Muse, o assistente oficial da Meta, no seu próprio WhatsApp. Mande um áudio, um texto ou uma foto e vai direto para o seu KEYCON, no lugar certo.",
    "pl.pro.5": "Produtos e Locker sincronizados com toda a equipe",
    "pl.pro.6": "Você escolhe quais atalhos, compromissos e clientes a equipe vê",
    "pl.pro.7": "Produtos, atalhos e arquivos sem limite",
    "pl.pro.8": "Agenda e CRM",
    "pl.pro.9": "Acesso completo ao teclado, com correção e tradução",
    "pl.pro.10": "Muse pelo WhatsApp para tudo isso",
    "pl.pro.11": "Pastas inteiras por link",
    "pl.pro.12": "KEYCON no computador, com arquivos sem internet",
    "pl.pro.t": "Você e mais 5 pessoas vendendo com o KEYCON",
    "pl.pro.cm": "Menos de $10 por mês para cada uma das 6 pessoas",
    "pl.pro.ca": "Menos de $7 por mês para cada uma das 6 pessoas",
    "pl.pro.d2": "O KEYCON completo, para a equipe inteira:",
    "ab.bolsa.i": "Bolsa vinho",
    "ab.bolsa.tab": "Bolsas",
    "ab.muse": "Agora com o Muse, o assistente oficial da Meta, no WhatsApp",
    "ms.title": "Mande um áudio. Já está no KEYCON.",
    "ms.who": "Assistente oficial da Meta, no WhatsApp",
    "ms.how": "Conecte uma vez",
    "ms.s1": "Na tela inicial do KEYCON, toque em Conectar com o Muse.",
    "ms.s2": "Confirme no app do Muse.",
    "ms.s3": "De volta ao KEYCON, abra a conversa no WhatsApp.",
    "ms.note": "Em todos os planos, dentro do que cada um inclui. Você escolhe o que o Muse pode ver e salvar, ele não apaga nada e dá para desconectar quando quiser. É preciso ter o app do Muse, com o seu WhatsApp ligado nele. O Muse é um serviço da Meta e pode não estar disponível no seu país.",
    "pl.free.4": "Muse pelo WhatsApp, até o limite do plano",
    "pl.basic.7": "Muse pelo WhatsApp para tudo isso",
    "priv.go5": "Se você ligar o Muse: o que você pede a ele passa pela Meta, e no KEYCON ele só alcança o que você permitir. Dá para desconectar a qualquer momento.",
    "faq.12q": "O que é o Muse e o que ele faz no KEYCON?",
    "faq.12a": "O Muse é o assistente oficial da Meta. Depois de ligado, ele cria produtos, atalhos, compromissos, clientes e arquivos do Locker no seu KEYCON a partir de um áudio, um texto ou uma foto, e responde perguntas como se você tem reunião amanhã. É opcional: o KEYCON funciona igual sem ele.",
    "faq.13q": "O Muse vê os meus clientes?",
    "faq.13a": "Só se você permitir na hora de conectar. Sem essa permissão, ele cadastra os clientes novos que você pedir, e a sua lista fica fechada para ele. Ele não apaga nada do KEYCON.",
    "store.soon": "Em breve na",
    "m.locker": "Locker",
    "m.products": "Produtos",
    "m.shortcuts": "Atalhos",
    "m.agenda": "Agenda",
    "m.crm": "CRM",
    "m.more": "Mais",
    "skip": "Pular para o conteúdo",
    "nav.features": "Recursos",
    "nav.plans": "Planos",
    "nav.privacy": "Privacidade",
    "nav.faq": "Perguntas",
    "nav.cta": "Quero o KEYCON",
    "hero.title": "Seu negócio na ponta dos dedos.",
    "hero.lead": "O KEYCON é o teclado do seu celular com suas fotos, produtos, respostas prontas e clientes dentro dele. Responda e envie tudo sem sair da conversa.",
    "hero.note": "Grátis para começar. Em português, inglês e espanhol.",
    "demo.title": "Toque, envie e continue a conversa.",
    "d.locker": "Fotos, vídeos e PDFs em pastas. Mande um arquivo ou o link da pasta inteira.",
    "d.products": "Seu catálogo com foto, preço e detalhes. Toque em Usar e ele vai para a conversa.",
    "d.shortcuts": "Respostas prontas em texto, áudio e link, para não digitar tudo de novo.",
    "d.agenda": "A sua agenda e a da equipe, em duas abas, marcadas sem fechar a conversa.",
    "d.crm": "Cada cliente na etapa certa da venda, com etiquetas e anotações.",
    "demo.ios": "No iPhone, por regra da Apple, fotos e vídeos são copiados e você cola com um toque.",
    "c.ask": "Oi! Você consegue me mandar as fotos do SUV?",
    "c.field": "Mensagem",
    "a.locker": "Teclado KEYCON na aba Locker",
    "a.products": "Teclado KEYCON na aba Produtos",
    "a.shortcuts": "Teclado KEYCON na aba Atalhos",
    "a.agenda": "Teclado KEYCON na aba Agenda",
    "a.crm": "Teclado KEYCON na aba CRM",
    "a.keys": "Teclado KEYCON com o menu acima das letras",
    "c.send": "Enviar para a conversa",
    "demo.pause": "Pausar",
    "c.p1": "SUV branco 2023",
    "c.l1": "3 arquivos · locker.keyconapp.com",
    "c.s1": "Oi! Que bom falar com você. Qual carro você procura?",
    "lk.title": "Uma pasta inteira em um link.",
    "lk.lead": "O Locker guarda suas fotos, vídeos e documentos por cliente, produto ou coleção. Quem recebe o link abre tudo no navegador, sem criar conta.",
    "lk.1t": "Vídeo grande cabe",
    "lk.1d": "O KEYCON prepara uma versão mais leve para a conversa, no próprio celular.",
    "lk.2t": "Você escolhe quem vê",
    "lk.2d": "Cada pasta é privada ou aberta só para quem tem o link.",
    "lk.3t": "Também no computador",
    "lk.3d": "Suba tudo em locker.keyconapp.com e encontre no teclado.",
    "lk.note": "Pastas inteiras por link fazem parte do Plus e do Pro.",
    "tm.title": "Sua equipe com o mesmo material.",
    "tm.lead": "A conta principal organiza os arquivos e produtos. Eles aparecem no teclado de cada pessoa da equipe, sempre na versão atual.",
    "tm.note": "1 conta principal + 2 pessoas no plano Plus, ou + 5 pessoas no Pro.",
    "pc.title": "Prepare tudo na tela grande.",
    "pc.lead": "Entre com o e-mail e a senha do app. O que você salva no computador aparece no teclado do celular.",
    "pc.t1": "Produtos",
    "pc.t3": "Agenda",
    "pc.t4": "Clientes",
    "pc.a1": "KEYCON no computador: produtos com foto e preço",
    "pc.a2": "KEYCON no computador: pastas e arquivos no Locker",
    "pc.a3": "KEYCON no computador: agenda e compromissos do dia",
    "pc.a4": "KEYCON no computador: clientes por etapa da venda",
    "pc.a5": "Teclado KEYCON com o produto novo no topo da lista",
    "pc.folder": "Fotos novas",
    "pc.ask": "Oi! Tem bolsa na cor caramelo?",
    "pc.1t": "Arraste e solte",
    "pc.1": "Fotos, vídeos, PDFs e documentos, de uma pasta do computador ou do Google Drive para computador.",
    "pc.2t": "O app inteiro, com teclado de verdade",
    "pc.2": "Cadastre produtos, escreva atalhos, marque compromissos e atualize clientes sem digitar no celular.",
    "pc.3t": "Nada para exportar",
    "pc.3": "Salve no computador, abra uma conversa no celular e já está no teclado.",
    "pc.cta": "Entrar pelo computador",
    "pc.note": "No plano grátis você usa produtos e atalhos no computador. Locker, agenda e clientes fazem parte dos planos pagos.",
    "ap.title": "Organize no app. Use no teclado.",
    "ap.lead": "Produtos, pastas, agenda e clientes ficam em um só app e já aparecem quando você abre qualquer conversa.",
    "s.locker": "Tela do Locker com as pastas e o espaço usado",
    "s.agenda": "Tela da Agenda com os compromissos do dia",
    "s.home": "Tela inicial do KEYCON",
    "s.crm": "Tela de clientes por etapa da venda",
    "s.products": "Tela do catálogo com bolos e preços",
    "dd.title": "Um teclado para o dia todo.",
    "dd.1t": "Correção e sugestões",
    "dd.1d": "Em português, inglês e espanhol, processadas no celular.",
    "dd.2t": "Tradução no teclado",
    "dd.2d": "Escreva no seu idioma e a mensagem entra traduzida. Seis idiomas.",
    "dd.3t": "Seus áudios prontos",
    "dd.3d": "Grave uma vez e mande sempre que a mesma pergunta aparecer.",
    "dd.4t": "Do jeito do seu ramo",
    "dd.4d": "Imóveis, lojas, seguros, restaurantes, beleza, veículos, advocacia e outros. Os campos mudam com o seu negócio.",
    "priv.title": "O que você digita fica no seu celular.",
    "priv.lead": "Um teclado vê tudo o que você digita. Por isso, aqui está exatamente o que sai do seu celular e o que nunca sai.",
    "priv.stayT": "Nunca sai",
    "priv.stay1": "Tudo o que você digita. É usado no celular para corrigir e sugerir palavras, e nunca é guardado nem enviado.",
    "priv.stay2": "As traduções, que rodam no próprio celular.",
    "priv.goT": "Vai para a sua conta",
    "priv.go1": "Seu e-mail e seu perfil.",
    "priv.go2": "Uma cópia privada dos seus produtos, atalhos, clientes e agenda, para você não perder nada se trocar de celular.",
    "priv.go3": "Os arquivos do Locker, que são privados até você compartilhar.",
    "priv.go4": "Fotos, vídeos e áudios de produtos e atalhos, guardados como links para poderem ir às conversas.",
    "priv.iosT": "Por que o iPhone pede Acesso Total?",
    "priv.iosD": "O iOS pede Acesso Total a todo teclado que usa a internet e avisa que ele poderia enviar o que você digita. O KEYCON precisa dele para ler seu catálogo do app e para copiar fotos para você colar. O que você digita continua sendo processado só no celular.",
    "priv.sell": "Nós nunca vendemos seus dados.",
    "priv.link": "Ler a Política de Privacidade",
    "pl.title": "Comece grátis.",
    "pl.lead": "Pague por mês ou economize 33% no plano anual. Preços em dólar, cobrados pela loja de apps.",
    "pl.free": "Grátis",
    "pl.free.d": "Para testar o teclado na próxima venda.",
    "pl.free.1": "3 produtos e 3 arquivos",
    "pl.free.2": "1 atalho de texto, 1 de áudio e 1 de link",
    "pl.free.3": "Teclado com correção e tradução",
    "pl.basic": "Basic",
    "pl.month": "/mês",
    "pl.basic.d": "Para quem vende sozinho todos os dias.",
    "pl.basic.1": "100 GB no Locker",
    "pl.basic.2": "Acesso completo ao teclado",
    "pl.basic.3": "Produtos, atalhos e arquivos sem limite",
    "pl.basic.4": "Agenda e CRM",
    "pl.basic.5": "Locker no computador",
    "pl.plus": "Plus",
    "pl.plus.d": "Para equipes pequenas que vendem com o mesmo material.",
    "pl.plus.1": "500 GB no Locker",
    "pl.plus.2": "Tudo do Basic",
    "pl.plus.3": "1 conta principal + 2 pessoas na equipe",
    "pl.plus.4": "Produtos e Locker sincronizados com a equipe",
    "pl.plus.5": "Você escolhe quais atalhos, compromissos e clientes a equipe vê",
    "pl.pro": "Pro",
    "pl.pro.1": "1 TB no Locker",
    "pl.pro.3": "1 conta principal + 5 pessoas na equipe",
    "pl.pro.4": "Suporte prioritário",
    "how.title": "Pronto em três passos.",
    "how.1t": "Cadastre no app",
    "how.1d": "Crie sua conta, escolha seu ramo e coloque produtos, fotos e respostas.",
    "how.2t": "Ative o teclado",
    "how.2d": "O app leva você ao lugar certo nos ajustes do celular.",
    "how.3t": "Venda na conversa",
    "how.3d": "Abra qualquer conversa, toque no menu e envie o que o cliente pediu.",
    "faq.title": "Dúvidas comuns",
    "faq.1q": "Funciona no WhatsApp?",
    "faq.1a": "Sim. O KEYCON é um teclado, então funciona em qualquer app em que você digita: WhatsApp, Instagram, Messenger, e-mail e outros.",
    "faq.2q": "Funciona no Android e no iPhone?",
    "faq.2a": "Já está na Google Play e chega em breve à App Store. No iPhone, por regra da Apple, fotos e vídeos são copiados pelo teclado e você cola na conversa com um toque.",
    "faq.3q": "Preciso trocar o teclado do meu celular?",
    "faq.3a": "O KEYCON pode ser o seu teclado do dia a dia, com correção e sugestões. Você volta para o teclado do sistema quando quiser.",
    "faq.4q": "O KEYCON lê o que eu digito?",
    "faq.4a": "Não. O que você digita é processado só no celular, para corrigir e sugerir palavras, e nunca é enviado aos nossos servidores.",
    "faq.5q": "E se eu trocar de celular?",
    "faq.5a": "Entre com a mesma conta e seus produtos, atalhos, clientes e agenda voltam. O KEYCON guarda uma cópia privada ligada à sua conta.",
    "faq.6q": "Posso mandar vídeos grandes?",
    "faq.6a": "Sim. Quando o vídeo é grande demais para a conversa, o KEYCON prepara uma versão mais leve no próprio celular. Você também pode mandar o link e manter a qualidade original.",
    "faq.7q": "Em quais idiomas funciona?",
    "faq.7a": "O app e o teclado estão em português, inglês e espanhol. O tradutor também traduz para francês, italiano e alemão.",
    "faq.8q": "Como cancelo um plano?",
    "faq.8a": "Nas assinaturas da Google Play ou da App Store, quando você quiser.",
    "cta.title": "Seu catálogo inteiro cabe no teclado.",
    "cta.lead": "O KEYCON chega em breve à Google Play e à App Store.",
    "cta.button": "Fale com a gente",
    "wl.title": "Você usa iPhone?",
    "wl.sub": "Avisamos assim que o KEYCON chegar à App Store.",
    "wl.nameLabel": "Nome",
    "wl.namePlaceholder": "Seu nome",
    "wl.emailLabel": "E-mail",
    "wl.placeholder": "voce@seunegocio.com.br",
    "wl.whatsappLabel": "WhatsApp (opcional)",
    "wl.whatsappPlaceholder": "+55 11 98765-4321",
    "wl.submit": "Avise-me",
    "wl.doneTitle": "Você está na lista.",
    "wl.reset": "Usar outro e-mail",
    "wl.consent": "Aceito receber novidades e ofertas do KEYCON por e-mail e WhatsApp. Posso cancelar quando quiser.",
    "foot.privacy": "Política de Privacidade",
    "foot.terms": "Termos de Uso",
    "foot.blog": "Blog",
    "foot.choices": "Suas escolhas de privacidade",
    "foot.note": "WhatsApp, Instagram, Messenger e Muse são marcas da Meta. O KEYCON não é afiliado à Meta.",
    "ck.title": "Cookies no nosso site",
    "ck.text": "Com a sua permissão, usamos ferramentas da Meta e do Google para medir as visitas e os nossos anúncios. Elas só funcionam se você aceitar.",
    "ck.more": "Política de Privacidade",
    "ck.decline": "Recusar",
    "ck.accept": "Aceitar",
    "meta.title": "KEYCON: teclado de vendas para iPhone e Android",
    "store.get": "Disponível no",
    "store.download": "Baixar na",
    "nav.ctaLive": "Quero o KEYCON",
    "cta.leadLive": "Já está na Google Play. Baixe, monte seu catálogo e faça a próxima venda pelo teclado.",
    "wl.sending": "Enviando…",
    "wl.doneText": "Vamos avisar em {email} quando o KEYCON chegar ao {platform}.",
    "wl.errName": "Digite o seu nome.",
    "wl.errEmail": "Digite um e-mail como nome@seunegocio.com.br.",
    "wl.errNetwork": "Não deu para salvar seu e-mail. Confira a internet e tente de novo.",
    "wl.errConsent": "Para entrar na lista, marque que aceita receber as novidades.",
    "wl.errWhatsapp": "Digite o WhatsApp com o código do país, como +55 11 98765-4321, ou deixe em branco.",
    "demo.play": "Continuar",
    "nav.examples": "Exemplos",
    "ex.title": "O que você vende cabe no teclado.",
    "ex.lead": "Escolha o seu ramo e o KEYCON muda junto: o nome do catálogo, os campos e as etapas da venda.",
    "a.example": "Teclado KEYCON com os produtos deste negócio",
    "ex.casa.tab": "Casas",
    "ex.casa.h": "Para quem vende casas",
    "ex.casa.p": "Fotos, preço e bairro vão juntos para a conversa. A visita já fica marcada na agenda, ali mesmo.",
    "ex.casa.ask": "Oi! Você consegue me mandar as fotos da casa?",
    "ex.casa.i": "Casa moderna com piscina",
    "ex.casa.alt": "Corretora respondendo no celular em frente a uma casa",
    "ex.carro.tab": "Carros",
    "ex.carro.h": "Para quem vende carros",
    "ex.carro.p": "Ano, preço e fotos de cada carro do pátio. O test drive é marcado na mesma conversa.",
    "ex.carro.ask": "O SUV branco ainda está disponível?",
    "ex.carro.i": "SUV branco 2023",
    "ex.carro.s": "$28,900 · Um dono",
    "ex.carro.alt": "Vendedor de carros respondendo no celular ao lado de um SUV",
    "ex.bolo.tab": "Bolos",
    "ex.bolo.h": "Para quem faz bolos",
    "ex.bolo.p": "Um cardápio com fotos e preços. Cada encomenda tem seu lugar no CRM, do pedido à entrega.",
    "ex.bolo.ask": "Você faz bolo para 30 pessoas?",
    "ex.bolo.i": "Bolo de morango 2 andares",
    "ex.bolo.s": "$145 · Serve 30 pessoas",
    "ex.bolo.alt": "Confeiteira respondendo no celular ao lado de um bolo de morango",
    "ex.unha.tab": "Unhas",
    "ex.unha.h": "Para quem faz unhas",
    "ex.unha.p": "Seu trabalho como portfólio, com preço e duração. A cliente escolhe e você marca o horário.",
    "ex.unha.ask": "Oi! Quanto é a francesinha?",
    "ex.unha.i": "Francesinha",
    "ex.unha.alt": "Manicure respondendo no celular na mesa de atendimento",
    "c.p1d": "$28,900 · Um dono",
    "tm.vt": "Você escolhe o que a equipe vê.",
    "tm.vl": "Tudo o que é seu começa privado. Na conta principal, ligue só o que a equipe deve ter.",
    "tm.1t": "Atalhos",
    "tm.1d": "Grave um áudio e a equipe toda pode enviar. O mesmo vale para textos e links.",
    "tm.2t": "Agenda",
    "tm.2d": "Mostre os compromissos que a equipe precisa saber. Os outros ficam só com você.",
    "tm.3t": "Clientes",
    "tm.3d": "Abra um cliente ou todos. A equipe vê e conversa, mas não muda nem exclui.",
    "tm.vn": "Incluído no Plus e no Pro. Só a conta principal pode compartilhar.",
    "s.team": "Tela de Atalhos mostrando o que a equipe vê e o que é privado",
    "pl.basic.6": "Plano individual, para 1 pessoa",
    "pl.plus.6": "Pastas inteiras por link",
    "pl.plus.7": "Arquivos sem internet no computador",
    "faq.9q": "O que a minha equipe vê?",
    "faq.9a": "Os produtos e arquivos da empresa, sempre atualizados. Seus atalhos, agenda e clientes começam privados, e a conta principal escolhe o que mostrar. A equipe usa o que foi compartilhado, mas não muda nem exclui.",
    "pl.year": "/ano",
    "pl.or": "ou",
    "pl.same": "equivale a",
    "pl.free.e": "pelo tempo que você quiser",
    "pl.monthly": "Mensal",
    "pl.annual": "Anual",
    "pl.note": "A primeira assinatura mensal do Plus começa com 7 dias grátis. Cancele quando quiser na Google Play ou na App Store.",
    "nav.computer": "No computador",
    "nav.signin": "Entrar",
    "foot.panel": "Entrar no painel",
    "faq.10q": "Posso usar o KEYCON no computador?",
    "faq.10a": "Sim. Entre pelo site com o mesmo e-mail e a mesma senha do app. Arraste arquivos para o Locker, cadastre produtos, atalhos, compromissos e clientes, e encontre tudo no teclado. Faz parte dos planos pagos.",
    "faq.11q": "Como funciona o plano anual?",
    "faq.11a": "Você paga uma vez por ano e economiza 33% em relação a doze mensalidades: $119,99 no Basic, $239,99 no Plus e $479,99 no Pro.",
    "ag.title": "A sua agenda e a da equipe.",
    "ag.lead": "Duas abas, uma ao lado da outra. O que é privado fica com você, e o que é da empresa aparece para todos.",
    "ag.1t": "O horário exato",
    "ag.1d": "Gire a roda até o minuto certo, com AM e PM.",
    "ag.2t": "As suas etiquetas",
    "ag.2d": "Toque no + e crie as que precisar, como Médico ou Entrega.",
    "ag.3t": "Também no teclado",
    "ag.3d": "Marque o compromisso no meio da conversa e mande a confirmação.",
    "s.agTeam": "Agenda da equipe com os compromissos da empresa",
    "s.agTime": "Roda de horário com hora, minuto, AM e PM",
  },
  es: {
    "cv.b1": "¡Hola! ¿Cómo estás? ¿Cuánto cuesta este pastel?",
    "cv.b2": "$145. Vainilla y fresas frescas.",
    "cv.b3": "¡Qué lindo! Quiero uno para el sábado.",
    "cv.c1": "¿Tienes fotos y videos de este auto?",
    "cv.c2": "$28,900. Un dueño, servicios al día.",
    "cv.c3": "¡Perfecto! ¿Puedo verlo mañana?",
    "cv.s1": "¡Hola! ¿Me puedes contar más sobre este bolso?",
    "cv.s2": "¡Me encantó! Lo quiero.",
    "cv.h1": "¡Hola! ¿Puedo visitar esta casa mañana?",
    "cv.h2": "Visita agendada: mañana a las 3:00 PM. ¡Te espero!",
    "cv.h3": "¡Genial, hasta mañana!",
    "cv.bt": "foto y precio",
    "cv.ct": "fotos y video",
    "cv.st": "audio guardado",
    "cv.ht": "visita agendada",
    "ms.m.lk": "Locker",
    "ms.m.prod": "Productos",
    "ms.m.at": "Accesos",
    "ms.m.cal": "Agenda",
    "ms.m.cl": "CRM",
    "ms.m.ask": "Preguntas",
    "ms.1a": "Guarda este video en KEYCON, en la carpeta Bodas.",
    "ms.1r": "Listo. Está en el Locker, en la carpeta Bodas.",
    "ms.1o": "En KEYCON, Locker",
    "ms.1b": "Bodas",
    "ms.1c": "1 video nuevo",
    "ms.2a": "Registra este ramo en KEYCON a 68 dólares.",
    "ms.2r": "Ya está en tus productos: Ramo de rosas coral, $68.",
    "ms.2o": "En KEYCON, Productos",
    "ms.2b": "Ramo de rosas coral",
    "ms.2c": "$68, con la foto",
    "ms.3a": "Guarda un acceso en KEYCON: entregamos hasta las 6 de la tarde, de lunes a sábado.",
    "ms.3r": "Lo guardé como Horario de entrega.",
    "ms.3o": "En KEYCON, Accesos",
    "ms.3b": "Horario de entrega",
    "ms.3c": "Listo para enviar desde el teclado",
    "ms.4a": "Agenda en KEYCON una reunión con Marina mañana a las 3 de la tarde y recuérdame 30 minutos antes.",
    "ms.4r": "Listo. Marina, mañana a las 3:00 PM, con recordatorio a las 2:30.",
    "ms.4o": "En KEYCON, Agenda",
    "ms.4b": "Reunión con Marina",
    "ms.4c": "Mañana, 3:00 PM. Recordatorio 30 min antes.",
    "ms.5a": "Agrega a Ana a mis clientes de KEYCON. Quiere 40 arreglos para una boda.",
    "ms.5r": "Ana está en tus clientes, con la nota de la boda.",
    "ms.5o": "En KEYCON, CRM",
    "ms.5b": "Ana",
    "ms.5c": "Nota: 40 arreglos, boda",
    "ms.6a": "¿Tengo alguna reunión mañana en KEYCON?",
    "ms.6r": "Tienes dos: Marina a las 3:00 PM y la entrega de la iglesia a las 5:30 PM.",
    "ms.6o": "En KEYCON, Agenda",
    "ms.6b": "Mañana: 2 citas",
    "ms.6c": "3:00 PM Marina, 5:30 PM Entrega de la iglesia",
    "ms.lead": "Habla con Muse, el asistente oficial de Meta, en tu propio WhatsApp. Manda un audio, un texto o una foto y va directo a tu KEYCON, en el lugar correcto.",
    "pl.pro.5": "Productos y Locker sincronizados con todo el equipo",
    "pl.pro.6": "Tú eliges qué accesos rápidos, citas y clientes ve el equipo",
    "pl.pro.7": "Productos, accesos y archivos sin límite",
    "pl.pro.8": "Agenda y CRM",
    "pl.pro.9": "Acceso completo al teclado, con corrección y traducción",
    "pl.pro.10": "Muse por WhatsApp para todo eso",
    "pl.pro.11": "Carpetas completas por enlace",
    "pl.pro.12": "KEYCON en la computadora, con archivos sin internet",
    "pl.pro.t": "Tú y 5 personas más vendiendo con KEYCON",
    "pl.pro.cm": "Menos de $10 al mes por cada una de las 6 personas",
    "pl.pro.ca": "Menos de $7 al mes por cada una de las 6 personas",
    "pl.pro.d2": "El KEYCON completo, para todo el equipo:",
    "ab.bolsa.i": "Bolso borgoña",
    "ab.bolsa.tab": "Bolsos",
    "ab.muse": "Ahora con Muse, el asistente oficial de Meta, en WhatsApp",
    "ms.title": "Manda un audio. Ya está en KEYCON.",
    "ms.who": "Asistente oficial de Meta, en WhatsApp",
    "ms.how": "Conecta una sola vez",
    "ms.s1": "En la pantalla de inicio de KEYCON, toca Conectar con Muse.",
    "ms.s2": "Confirma en la app de Muse.",
    "ms.s3": "De vuelta en KEYCON, abre la conversación en WhatsApp.",
    "ms.note": "En todos los planes, dentro de lo que incluye cada uno. Tú eliges qué puede ver y guardar Muse, no borra nada y puedes desconectarlo cuando quieras. Necesitas la app de Muse con tu WhatsApp conectado. Muse es un servicio de Meta y puede no estar disponible en tu país.",
    "pl.free.4": "Muse por WhatsApp, hasta el límite del plan",
    "pl.basic.7": "Muse por WhatsApp para todo eso",
    "priv.go5": "Si conectas Muse: lo que le pides pasa por Meta, y en KEYCON solo llega a lo que tú permitas. Puedes desconectarlo en cualquier momento.",
    "faq.12q": "¿Qué es Muse y qué hace en KEYCON?",
    "faq.12a": "Muse es el asistente oficial de Meta. Una vez conectado, crea productos, accesos, citas, clientes y archivos del Locker en tu KEYCON a partir de un audio, un texto o una foto, y responde preguntas como si tienes una reunión mañana. Es opcional: KEYCON funciona igual sin él.",
    "faq.13q": "¿Muse ve a mis clientes?",
    "faq.13a": "Solo si lo permites al conectar. Sin ese permiso, agrega los clientes nuevos que le pidas y tu lista queda cerrada para él. No borra nada de KEYCON.",
    "store.soon": "Muy pronto en",
    "m.locker": "Locker",
    "m.products": "Productos",
    "m.shortcuts": "Accesos",
    "m.agenda": "Agenda",
    "m.crm": "CRM",
    "m.more": "Más",
    "skip": "Ir al contenido",
    "nav.features": "Funciones",
    "nav.plans": "Planes",
    "nav.privacy": "Privacidad",
    "nav.faq": "Preguntas",
    "nav.cta": "Quiero KEYCON",
    "hero.title": "Tu negocio en la punta de los dedos.",
    "hero.lead": "KEYCON es el teclado de tu celular con tus fotos, productos, respuestas listas y clientes dentro. Responde y envía todo sin salir de la conversación.",
    "hero.note": "Gratis para empezar. En español, inglés y portugués.",
    "demo.title": "Toca, envía y sigue la conversación.",
    "d.locker": "Fotos, videos y PDF en carpetas. Envía un archivo o el enlace de la carpeta completa.",
    "d.products": "Tu catálogo con foto, precio y detalles. Toca Usar y va a la conversación.",
    "d.shortcuts": "Respuestas listas en texto, audio y enlace, para no escribir todo otra vez.",
    "d.agenda": "Tu agenda y la del equipo, en dos pestañas, sin cerrar la conversación.",
    "d.crm": "Cada cliente en la etapa correcta de la venta, con etiquetas y notas.",
    "demo.ios": "En iPhone, por regla de Apple, las fotos y los videos se copian y los pegas con un toque.",
    "c.ask": "¡Hola! ¿Me puedes enviar las fotos del SUV?",
    "c.field": "Mensaje",
    "a.locker": "Teclado KEYCON en la pestaña Locker",
    "a.products": "Teclado KEYCON en la pestaña Productos",
    "a.shortcuts": "Teclado KEYCON en la pestaña Accesos",
    "a.agenda": "Teclado KEYCON en la pestaña Agenda",
    "a.crm": "Teclado KEYCON en la pestaña CRM",
    "a.keys": "Teclado KEYCON con el menú encima de las letras",
    "c.send": "Enviar a la conversación",
    "demo.pause": "Pausar",
    "c.p1": "SUV blanco 2023",
    "c.l1": "3 archivos · locker.keyconapp.com",
    "c.s1": "¡Hola! Qué gusto saludarte. ¿Qué auto buscas?",
    "lk.title": "Una carpeta completa en un enlace.",
    "lk.lead": "El Locker guarda tus fotos, videos y documentos por cliente, producto o colección. Quien recibe el enlace abre todo en el navegador, sin crear cuenta.",
    "lk.1t": "Los videos grandes caben",
    "lk.1d": "KEYCON prepara una versión más ligera para la conversación, en tu celular.",
    "lk.2t": "Tú eliges quién lo ve",
    "lk.2d": "Cada carpeta es privada o abierta solo para quien tiene el enlace.",
    "lk.3t": "También en la computadora",
    "lk.3d": "Sube todo en locker.keyconapp.com y encuéntralo en el teclado.",
    "lk.note": "Las carpetas completas por enlace son parte de Plus y Pro.",
    "tm.title": "Todo tu equipo con el mismo material.",
    "tm.lead": "La cuenta principal organiza los archivos y productos. Aparecen en el teclado de cada persona del equipo, siempre en la versión actual.",
    "tm.note": "1 cuenta principal + 2 personas en el plan Plus, o + 5 personas en Pro.",
    "pc.title": "Prepara todo en la pantalla grande.",
    "pc.lead": "Entra desde la computadora con el mismo correo y contraseña de la app. Lo que guardas ahí aparece en el teclado del celular.",
    "pc.t1": "Productos",
    "pc.t3": "Agenda",
    "pc.t4": "Clientes",
    "pc.a1": "KEYCON en la computadora: productos con foto y precio",
    "pc.a2": "KEYCON en la computadora: carpetas y archivos en el Locker",
    "pc.a3": "KEYCON en la computadora: agenda y citas del día",
    "pc.a4": "KEYCON en la computadora: clientes por etapa de la venta",
    "pc.a5": "Teclado KEYCON con el producto nuevo al inicio de la lista",
    "pc.folder": "Fotos nuevas",
    "pc.ask": "¡Hola! ¿Tienes un bolso color caramelo?",
    "pc.1t": "Arrastra y suelta",
    "pc.1": "Fotos, videos, PDF y documentos, desde una carpeta de tu computadora o desde Google Drive para computadoras.",
    "pc.2t": "Toda la app, con un teclado de verdad",
    "pc.2": "Agrega productos, escribe accesos rápidos, agenda citas y actualiza clientes sin escribir en el celular.",
    "pc.3t": "Nada que exportar",
    "pc.3": "Guarda en la computadora, abre un chat en el celular y ya está en el teclado.",
    "pc.cta": "Entrar desde la computadora",
    "pc.note": "En el plan gratis usas productos y accesos rápidos en la computadora. Locker, agenda y clientes son parte de los planes de pago.",
    "ap.title": "Organiza en la app. Usa en el teclado.",
    "ap.lead": "Productos, carpetas, agenda y clientes viven en una sola app y aparecen cuando abres cualquier conversación.",
    "s.locker": "Pantalla del Locker con las carpetas y el espacio usado",
    "s.agenda": "Pantalla de la Agenda con las citas del día",
    "s.home": "Pantalla de inicio de KEYCON",
    "s.crm": "Pantalla de clientes por etapa de la venta",
    "s.products": "Pantalla del catálogo con pasteles y precios",
    "dd.title": "Un teclado para todo el día.",
    "dd.1t": "Corrección y sugerencias",
    "dd.1d": "En español, inglés y portugués, procesadas en tu celular.",
    "dd.2t": "Traducción en el teclado",
    "dd.2d": "Escribe en tu idioma y el mensaje entra traducido. Seis idiomas.",
    "dd.3t": "Tus audios listos",
    "dd.3d": "Graba una vez y envíalo cada vez que llegue la misma pregunta.",
    "dd.4t": "A la medida de tu rubro",
    "dd.4d": "Inmuebles, tiendas, seguros, restaurantes, belleza, vehículos, abogacía y más. Los campos cambian con tu negocio.",
    "priv.title": "Lo que escribes se queda en tu celular.",
    "priv.lead": "Un teclado ve todo lo que escribes. Por eso, aquí está exactamente qué sale de tu celular y qué nunca sale.",
    "priv.stayT": "Nunca sale",
    "priv.stay1": "Todo lo que escribes. Se usa en el celular para corregir y sugerir palabras, y nunca se guarda ni se envía.",
    "priv.stay2": "Las traducciones, que se hacen en el propio celular.",
    "priv.goT": "Va a tu cuenta",
    "priv.go1": "Tu correo y tu perfil.",
    "priv.go2": "Una copia privada de tus productos, accesos rápidos, clientes y agenda, para que no pierdas nada si cambias de celular.",
    "priv.go3": "Los archivos del Locker, que son privados hasta que los compartes.",
    "priv.go4": "Fotos, videos y audios de productos y accesos rápidos, guardados como enlaces para poder ir a las conversaciones.",
    "priv.iosT": "¿Por qué el iPhone pide Acceso Total?",
    "priv.iosD": "iOS pide Acceso Total a todo teclado que usa internet y avisa que podría enviar lo que escribes. KEYCON lo necesita para leer tu catálogo de la app y para copiar fotos que tú pegas. Lo que escribes se sigue procesando solo en tu celular.",
    "priv.sell": "Nunca vendemos tus datos.",
    "priv.link": "Leer la Política de Privacidad",
    "pl.title": "Empieza gratis.",
    "pl.lead": "Paga por mes o ahorra un 33% con el plan anual. Precios en dólares, cobrados por la tienda de apps.",
    "pl.free": "Gratis",
    "pl.free.d": "Para probar el teclado en tu próxima venta.",
    "pl.free.1": "3 productos y 3 archivos",
    "pl.free.2": "1 acceso rápido de texto, 1 de audio y 1 de enlace",
    "pl.free.3": "Teclado con corrección y traducción",
    "pl.basic": "Basic",
    "pl.month": "/mes",
    "pl.basic.d": "Para quien vende por su cuenta todos los días.",
    "pl.basic.1": "100 GB en el Locker",
    "pl.basic.2": "Acceso completo al teclado",
    "pl.basic.3": "Productos, accesos rápidos y archivos sin límite",
    "pl.basic.4": "Agenda y CRM",
    "pl.basic.5": "Locker en la computadora",
    "pl.plus": "Plus",
    "pl.plus.d": "Para equipos pequeños que venden con el mismo material.",
    "pl.plus.1": "500 GB en el Locker",
    "pl.plus.2": "Todo lo de Basic",
    "pl.plus.3": "1 cuenta principal + 2 personas en el equipo",
    "pl.plus.4": "Productos y Locker sincronizados con el equipo",
    "pl.plus.5": "Tú eliges qué accesos rápidos, citas y clientes ve el equipo",
    "pl.pro": "Pro",
    "pl.pro.1": "1 TB en el Locker",
    "pl.pro.3": "1 cuenta principal + 5 personas en el equipo",
    "pl.pro.4": "Soporte prioritario",
    "how.title": "Listo en tres pasos.",
    "how.1t": "Regístrate en la app",
    "how.1d": "Crea tu cuenta, elige tu rubro y agrega productos, fotos y respuestas.",
    "how.2t": "Activa el teclado",
    "how.2d": "La app te lleva al lugar correcto en los ajustes del celular.",
    "how.3t": "Vende en la conversación",
    "how.3d": "Abre cualquier conversación, toca el menú y envía lo que el cliente pidió.",
    "faq.title": "Preguntas comunes",
    "faq.1q": "¿Funciona en WhatsApp?",
    "faq.1a": "Sí. KEYCON es un teclado, así que funciona en cualquier app donde escribes: WhatsApp, Instagram, Messenger, correo y otras.",
    "faq.2q": "¿Funciona en Android y iPhone?",
    "faq.2a": "Ya está en Google Play y llega muy pronto a la App Store. En iPhone, por regla de Apple, las fotos y los videos se copian desde el teclado y los pegas en la conversación con un toque.",
    "faq.3q": "¿Tengo que cambiar el teclado de mi celular?",
    "faq.3a": "KEYCON puede ser tu teclado de todos los días, con corrección y sugerencias. Vuelves al teclado del sistema cuando quieras.",
    "faq.4q": "¿KEYCON lee lo que escribo?",
    "faq.4a": "No. Lo que escribes se procesa solo en tu celular, para corregir y sugerir palabras, y nunca se envía a nuestros servidores.",
    "faq.5q": "¿Y si cambio de celular?",
    "faq.5a": "Entra con la misma cuenta y tus productos, accesos rápidos, clientes y agenda vuelven. KEYCON guarda una copia privada vinculada a tu cuenta.",
    "faq.6q": "¿Puedo enviar videos grandes?",
    "faq.6a": "Sí. Cuando un video es demasiado grande para la conversación, KEYCON prepara una versión más ligera en tu celular. También puedes enviar el enlace y conservar la calidad original.",
    "faq.7q": "¿En qué idiomas funciona?",
    "faq.7a": "La app y el teclado están en español, inglés y portugués. El traductor también cubre francés, italiano y alemán.",
    "faq.8q": "¿Cómo cancelo un plan?",
    "faq.8a": "En las suscripciones de Google Play o de la App Store, cuando quieras.",
    "cta.title": "Todo tu catálogo cabe en el teclado.",
    "cta.lead": "KEYCON llega muy pronto a Google Play y a la App Store.",
    "cta.button": "Contáctanos",
    "wl.title": "¿Usas iPhone?",
    "wl.sub": "Te avisamos en cuanto KEYCON llegue a la App Store.",
    "wl.nameLabel": "Nombre",
    "wl.namePlaceholder": "Tu nombre",
    "wl.emailLabel": "Correo",
    "wl.placeholder": "tu@tunegocio.com",
    "wl.whatsappLabel": "WhatsApp (opcional)",
    "wl.whatsappPlaceholder": "+1 305 555 0123",
    "wl.submit": "Avísame",
    "wl.doneTitle": "Ya estás en la lista.",
    "wl.reset": "Usar otro correo",
    "wl.consent": "Acepto recibir novedades y ofertas de KEYCON por correo y WhatsApp. Puedo darme de baja cuando quiera.",
    "foot.privacy": "Política de Privacidad",
    "foot.terms": "Términos de Uso",
    "foot.blog": "Blog",
    "foot.choices": "Tus opciones de privacidad",
    "foot.note": "WhatsApp, Instagram, Messenger y Muse son marcas de Meta. KEYCON no está afiliado a Meta.",
    "ck.title": "Cookies en nuestro sitio",
    "ck.text": "Con tu permiso, usamos herramientas de Meta y Google para medir las visitas y nuestros anuncios. Solo funcionan si aceptas.",
    "ck.more": "Política de Privacidad",
    "ck.decline": "Rechazar",
    "ck.accept": "Aceptar",
    "meta.title": "KEYCON: teclado de ventas para iPhone y Android",
    "store.get": "Disponible en",
    "store.download": "Descárgalo en",
    "nav.ctaLive": "Quiero KEYCON",
    "cta.leadLive": "Ya está en Google Play. Descárgalo, arma tu catálogo y haz tu próxima venta desde el teclado.",
    "wl.sending": "Enviando…",
    "wl.doneText": "Te avisaremos en {email} cuando KEYCON llegue a {platform}.",
    "wl.errName": "Escribe tu nombre.",
    "wl.errEmail": "Escribe un correo como nombre@tunegocio.com.",
    "wl.errNetwork": "No pudimos guardar tu correo. Revisa tu conexión e inténtalo de nuevo.",
    "wl.errConsent": "Para entrar en la lista, marca que aceptas recibir las novedades.",
    "wl.errWhatsapp": "Escribe el WhatsApp con el código del país, como +1 305 555 0123, o déjalo en blanco.",
    "demo.play": "Continuar",
    "nav.examples": "Ejemplos",
    "ex.title": "Lo que vendes cabe en el teclado.",
    "ex.lead": "Elige tu rubro y KEYCON cambia contigo: el nombre del catálogo, los campos y las etapas de la venta.",
    "a.example": "Teclado KEYCON con los productos de este negocio",
    "ex.casa.tab": "Casas",
    "ex.casa.h": "Para quien vende casas",
    "ex.casa.p": "Fotos, precio y zona van juntos a la conversación. La visita queda en la agenda ahí mismo.",
    "ex.casa.ask": "¡Hola! ¿Me puedes enviar las fotos de la casa?",
    "ex.casa.i": "Casa moderna con piscina",
    "ex.casa.alt": "Agente inmobiliaria respondiendo en el celular frente a una casa",
    "ex.carro.tab": "Autos",
    "ex.carro.h": "Para quien vende autos",
    "ex.carro.p": "Año, precio y fotos de cada auto del lote. La prueba de manejo se agenda en la misma conversación.",
    "ex.carro.ask": "¿El SUV blanco sigue disponible?",
    "ex.carro.i": "SUV blanco 2023",
    "ex.carro.s": "$28,900 · Un dueño",
    "ex.carro.alt": "Vendedor de autos respondiendo en el celular junto a un SUV",
    "ex.bolo.tab": "Pasteles",
    "ex.bolo.h": "Para quien hace pasteles",
    "ex.bolo.p": "Un menú con fotos y precios. Cada pedido tiene su lugar en el CRM, de nuevo a entregado.",
    "ex.bolo.ask": "¿Haces pasteles para 30 personas?",
    "ex.bolo.i": "Pastel de fresa 2 pisos",
    "ex.bolo.s": "$145 · Para 30 personas",
    "ex.bolo.alt": "Pastelera respondiendo en el celular junto a un pastel de fresa",
    "ex.unha.tab": "Uñas",
    "ex.unha.h": "Para quien hace uñas",
    "ex.unha.p": "Tu trabajo como portafolio, con precio y duración. La clienta elige y tú agendas la hora.",
    "ex.unha.ask": "¡Hola! ¿Cuánto cuesta la francesa?",
    "ex.unha.i": "Manicura francesa",
    "ex.unha.alt": "Manicurista respondiendo en el celular en su mesa",
    "c.p1d": "$28,900 · Un dueño",
    "tm.vt": "Tú eliges lo que ve el equipo.",
    "tm.vl": "Todo lo tuyo empieza privado. En la cuenta principal, activa solo lo que el equipo debe tener.",
    "tm.1t": "Accesos rápidos",
    "tm.1d": "Graba un audio y todo el equipo puede enviarlo. Lo mismo con textos y enlaces.",
    "tm.2t": "Agenda",
    "tm.2d": "Muestra las citas que el equipo debe conocer. Las demás quedan solo contigo.",
    "tm.3t": "Clientes",
    "tm.3d": "Abre un cliente o todos. El equipo ve y conversa, pero no cambia ni elimina.",
    "tm.vn": "Incluido en Plus y Pro. Solo la cuenta principal puede compartir.",
    "s.team": "Pantalla de accesos rápidos con lo que ve el equipo y lo que es privado",
    "pl.basic.6": "Plan individual, para 1 persona",
    "pl.plus.6": "Carpetas completas por enlace",
    "pl.plus.7": "Archivos sin internet en la computadora",
    "faq.9q": "¿Qué ve mi equipo?",
    "faq.9a": "Los productos y archivos de la empresa, siempre al día. Tus accesos rápidos, agenda y clientes empiezan privados, y la cuenta principal elige qué mostrar. El equipo usa lo compartido, pero no lo cambia ni lo elimina.",
    "pl.year": "/año",
    "pl.or": "o",
    "pl.same": "equivale a",
    "pl.free.e": "por el tiempo que quieras",
    "pl.monthly": "Mensual",
    "pl.annual": "Anual",
    "pl.note": "La primera suscripción mensual de Plus empieza con 7 días gratis. Cancela cuando quieras en Google Play o en la App Store.",
    "nav.computer": "En la computadora",
    "nav.signin": "Entrar",
    "foot.panel": "Entrar al panel",
    "faq.10q": "¿Puedo usar KEYCON en la computadora?",
    "faq.10a": "Sí. Entra desde el sitio con el mismo correo y la misma contraseña de la app. Arrastra archivos al Locker, agrega productos, accesos rápidos, citas y clientes, y encuentra todo en el teclado. Es parte de los planes de pago.",
    "faq.11q": "¿Cómo funciona el plan anual?",
    "faq.11a": "Pagas una vez al año y ahorras un 33% frente a doce mensualidades: $119.99 en Basic, $239.99 en Plus y $479.99 en Pro.",
    "ag.title": "Tu agenda y la del equipo.",
    "ag.lead": "Dos pestañas, una al lado de la otra. Lo privado se queda contigo y lo de la empresa aparece para todos.",
    "ag.1t": "La hora exacta",
    "ag.1d": "Gira la rueda hasta el minuto justo, con AM y PM.",
    "ag.2t": "Tus propias etiquetas",
    "ag.2d": "Toca el + y crea las que necesites, como Médico o Entrega.",
    "ag.3t": "También en el teclado",
    "ag.3d": "Agenda la cita en medio de la conversación y envía la confirmación.",
    "s.agTeam": "Agenda del equipo con las citas de la empresa",
    "s.agTime": "Rueda de hora con hora, minutos, AM y PM",
  },
};
// Textos em inglês que só aparecem quando os links forem preenchidos
var EN_EXTRA = {
  'store.get': 'Get it on', 'store.download': 'Download on the', 'cta.leadLive': 'Now on Google Play. Download it, add your catalog and make your next sale from the keyboard.',
  'nav.ctaLive': 'Get KEYCON', 'wl.sending': 'Sending…',
  'demo.play': 'Play',
  'wl.doneText': 'We’ll email {email} when KEYCON is ready for {platform}.',
  'wl.errName': 'Enter your name.',
  'wl.errEmail': 'Enter an email like name@yourbusiness.com.',
  'wl.errNetwork': 'We couldn’t save your email. Check your connection and try again.',
  'wl.errConsent': 'To join the list, check that you agree to receive the news.',
  'wl.errWhatsapp': 'Enter your WhatsApp with the country code, like +1 305 555 0123, or leave it blank.',
};

(function () {
  var LANGS = ['en', 'pt', 'es'];
  var HTML_LANG = { en: 'en', pt: 'pt-BR', es: 'es' };
  // Cada idioma tem a sua página (/, /pt/, /es/), gerada por scripts/build_landing_site.mjs
  var PAGE_LANG = document.documentElement.getAttribute('data-lang') || 'en';
  var ROOT = PAGE_LANG === 'en' ? '' : '../';
  function langUrl(l) { return (ROOT + (l === 'en' ? '' : l + '/')) || './'; }
  var textEls = document.querySelectorAll('[data-i18n]:not([data-store] small)');
  var altEls = document.querySelectorAll('[data-i18n-alt]');
  var placeholderEls = document.querySelectorAll('[data-i18n-placeholder]');

  var shotEls = document.querySelectorAll('img[data-shot]');

  // O inglês é o próprio HTML: guarda para poder voltar a ele
  var en = Object.assign({ 'meta.title': document.title }, EN_EXTRA);
  document.querySelectorAll('[data-i18n]').forEach(function (el) { en[el.dataset.i18n] = en[el.dataset.i18n] || el.textContent; });
  altEls.forEach(function (el) { en[el.dataset.i18nAlt] = el.alt; });
  placeholderEls.forEach(function (el) { en[el.dataset.i18nPlaceholder] = el.placeholder; });
  I18N.en = en;

  var current = 'en';
  var afterApply = [];
  var tr = function (key) { return (I18N[current] && I18N[current][key]) || en[key] || ''; };

  // Lojas: com link, o selo vira um link para a loja; sem link, fica só o "Em breve"
  var stores = { play: CONFIG.googlePlayUrl, appstore: CONFIG.appStoreUrl };
  document.querySelectorAll('span[data-store]').forEach(function (badge) {
    var url = stores[badge.dataset.store];
    if (!url) return;
    var link = document.createElement('a');
    link.className = badge.className; link.dataset.store = badge.dataset.store;
    link.href = url; link.target = '_blank'; link.rel = 'noopener';
    link.innerHTML = badge.innerHTML;
    link.querySelector('small').dataset.i18n = badge.dataset.store === 'play' ? 'store.get' : 'store.download';
    badge.replaceWith(link);
  });
  function applyStores() {
    document.querySelectorAll('[data-store] small').forEach(function (label) {
      label.textContent = tr(label.dataset.i18n);
    });
    var lead = document.querySelector('[data-i18n="cta.lead"], [data-i18n="cta.leadLive"]');
    if (lead && (stores.play || stores.appstore)) lead.dataset.i18n = 'cta.leadLive';
    if (lead) lead.textContent = tr(lead.dataset.i18n);
  }

  function apply(lang) {
    current = LANGS.indexOf(lang) >= 0 ? lang : 'en';
    textEls.forEach(function (el) { el.textContent = tr(el.dataset.i18n); });
    altEls.forEach(function (el) { el.alt = tr(el.dataset.i18nAlt); });
    placeholderEls.forEach(function (el) { el.placeholder = tr(el.dataset.i18nPlaceholder); });
    // Telas do teclado no idioma escolhido (img/<idioma>/<tela>.webp)
    shotEls.forEach(function (img) { img.src = ROOT + 'img/' + current + '/' + img.dataset.shot + '.webp?v=' + ASSET_VERSION; });
    document.title = tr('meta.title');
    document.documentElement.lang = HTML_LANG[current];
    document.querySelectorAll('[data-set-lang]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.setLang === current)); });
    document.querySelectorAll('a[href*=".html"]').forEach(function (a) {
      a.href = a.getAttribute('href').split('?')[0] + (current === 'en' ? '' : '?lang=' + current);
    });
    applyStores();
    renderWaitlist();
    afterApply.forEach(function (fn) { fn(); });
    try { localStorage.setItem('keycon.lang', current); } catch (e) {}
  }

  // ── Lista de espera ───────────────────────────────────────────────────
  // Aparece enquanto o app não está nas duas lojas, para a loja que falta. Sem a lista configurada
  // (ou sem JavaScript), ficam só os selos das lojas.
  var anyLive = !!(stores.play || stores.appstore);
  var bothLive = !!(stores.play && stores.appstore);
  var wl = CONFIG.waitlist || {};
  var waitlistOn = !bothLive && !!(wl.url && wl.anonKey);
  var forms = document.querySelectorAll('[data-waitlist]');
  var dones = document.querySelectorAll('[data-waitlist-done]');
  var SAVED_KEY = 'keycon.waitlist';
  var PLATFORM_NAME = { iphone: 'iPhone', android: 'Android' };
  var EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  // WhatsApp (opcional): com o código do país; só dígitos, espaços, parênteses, ponto e traço
  var PHONE_RE = /^\+?[0-9 ().-]{8,20}$/;
  var MISSING = stores.appstore ? 'android' : 'iphone';
  var joined = null;
  try { joined = JSON.parse(localStorage.getItem(SAVED_KEY) || 'null'); } catch (e) {}
  if (!joined || !joined.email || !PLATFORM_NAME[joined.platform]) joined = null;

  var ctas = document.querySelectorAll('[data-cta]');
  if (anyLive) ctas.forEach(function (c) { c.dataset.i18n = 'nav.ctaLive'; });

  function showError(form, key, field) {
    var box = form.querySelector('.wl-error');
    box.dataset.key = key || '';
    box.textContent = key ? tr(key) : '';
    form.querySelector('.name').setAttribute('aria-invalid', String(key === 'wl.errName'));
    form.querySelector('.email').setAttribute('aria-invalid', String(key === 'wl.errEmail'));
    form.querySelector('.whatsapp').setAttribute('aria-invalid', String(key === 'wl.errWhatsapp'));
    if (field) field.focus();
  }

  function renderWaitlist() {
    forms.forEach(function (f) {
      f.hidden = !waitlistOn || !!joined;
      var box = f.querySelector('.wl-error');
      if (box.dataset.key) box.textContent = tr(box.dataset.key);
      f.querySelector('button[type="submit"] span').textContent = tr(f.dataset.sending ? 'wl.sending' : 'wl.submit');
    });
    dones.forEach(function (d) {
      d.hidden = !waitlistOn || !joined;
      if (joined) d.querySelector('[data-wl-done-text]').textContent = tr('wl.doneText').replace('{email}', joined.email).replace('{platform}', PLATFORM_NAME[joined.platform]);
    });
  }

  function setSending(form, on) {
    var btn = form.querySelector('button[type="submit"]');
    btn.disabled = on;
    btn.setAttribute('aria-busy', String(on));
    if (on) form.dataset.sending = '1'; else delete form.dataset.sending;
    renderWaitlist();
  }

  function finish(form, entry) {
    joined = entry;
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(entry)); } catch (e) {}
    renderWaitlist();
    // Leva o foco para a confirmação do mesmo bloco (leitor de tela e teclado)
    form.parentNode.querySelector('[data-waitlist-done]').focus({ preventScroll: true });
  }

  forms.forEach(function (form) {
    var name = form.querySelector('.name');
    var email = form.querySelector('.email');
    var errorKey = function () { return form.querySelector('.wl-error').dataset.key; };
    name.addEventListener('input', function () { if (errorKey() === 'wl.errName') showError(form, ''); });
    email.addEventListener('input', function () { if (errorKey() === 'wl.errEmail') showError(form, ''); });
    var phone = form.querySelector('.whatsapp');
    var consent = form.querySelector('.consent');
    phone.addEventListener('input', function () { if (errorKey() === 'wl.errWhatsapp') showError(form, ''); });
    consent.addEventListener('change', function () { if (errorKey() === 'wl.errConsent') showError(form, ''); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (form.dataset.sending) return;
      // Nome: espaços repetidos viram um só; de 2 a 80 caracteres
      var fullName = name.value.replace(/\s+/g, ' ').trim();
      var value = email.value.trim();
      if (fullName.length < 2 || fullName.length > 80) return showError(form, 'wl.errName', name);
      if (value.length > 254 || !EMAIL_RE.test(value)) return showError(form, 'wl.errEmail', email);
      var whatsapp = phone.value.trim();
      var digits = whatsapp.replace(/\D/g, '');
      if (whatsapp && (!PHONE_RE.test(whatsapp) || digits.length < 10 || digits.length > 15)) return showError(form, 'wl.errWhatsapp', phone);
      if (!consent.checked) return showError(form, 'wl.errConsent', consent);
      showError(form, '');
      var entry = { email: value, platform: MISSING };
      // Robô preencheu o campo-isca: finge que deu certo e não envia nada
      if (form.querySelector('.hp').value) return finish(form, entry);

      setSending(form, true);
      var ctrl = window.AbortController ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 12000);
      fetch(wl.url + '/rest/v1/waitlist', {
        method: 'POST',
        headers: { apikey: wl.anonKey, Authorization: 'Bearer ' + wl.anonKey, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        // A autorização vai junto com o texto exato que a pessoa aceitou (prova do consentimento)
        body: JSON.stringify({
          name: fullName,
          email: value,
          platform: MISSING,
          language: current,
          whatsapp: whatsapp || null,
          marketing_consent: true,
          consent_text: tr('wl.consent'),
        }),
        signal: ctrl ? ctrl.signal : undefined,
      }).then(function (res) {
        clearTimeout(timer);
        setSending(form, false);
        // 409 = e-mail já inscrito: para a pessoa, é o mesmo que dar certo
        if (res.ok || res.status === 409) return finish(form, entry);
        showError(form, 'wl.errNetwork');
      }, function () {
        clearTimeout(timer);
        setSending(form, false);
        showError(form, 'wl.errNetwork');
      });
    });
  });

  document.querySelectorAll('[data-wl-reset]').forEach(function (b) {
    b.addEventListener('click', function () {
      joined = null;
      try { localStorage.removeItem(SAVED_KEY); } catch (e) {}
      renderWaitlist();
      var email = b.closest('.signup').querySelector('.email');
      email.value = '';
      email.focus();
    });
  });

  // Celular: botão fixo embaixo depois da abertura; some no capítulo do Muse (cobriria os botões dele) e quando a seção de baixar aparece.
  var bar = document.querySelector('[data-mobile-cta]');
  var small = window.matchMedia('(max-width: 640px)');
  if ('IntersectionObserver' in window) {
    var hide = { inicio: true, muse: false, baixar: false };
    var updateBar = function () { bar.hidden = !small.matches || hide.inicio || hide.muse || hide.baixar; };
    var watch = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { hide[e.target.id] = e.isIntersecting; });
      updateBar();
    });
    Object.keys(hide).forEach(function (id) { watch.observe(document.getElementById(id)); });
    if (small.addEventListener) small.addEventListener('change', updateBar);
  }

  // Trocar de idioma = ir para a página daquele idioma
  function goLang(l) {
    try { localStorage.setItem('keycon.lang', l); } catch (e) {}
    location.href = langUrl(l) + location.hash;
  }
  document.querySelectorAll('[data-set-lang]').forEach(function (b) {
    b.addEventListener('click', function () { if (b.dataset.setLang !== PAGE_LANG) goLang(b.dataset.setLang); });
  });

  // ?lang= (links antigos) leva à página do idioma. Na página inicial em inglês, quem
  // já escolheu outro idioma aqui vai direto para ele (buscadores não guardam escolha).
  var saved = null;
  try { saved = localStorage.getItem('keycon.lang'); } catch (e) {}
  var query = new URLSearchParams(location.search).get('lang');
  var wanted = LANGS.indexOf(query) >= 0 ? query : (PAGE_LANG === 'en' && LANGS.indexOf(saved) >= 0 ? saved : PAGE_LANG);
  if (wanted !== PAGE_LANG) { location.replace(langUrl(wanted) + location.hash); return; }
  apply(PAGE_LANG);

  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Roda "on" só com o elemento na tela e a aba à vista; "off" quando sai
  function whileSeen(el, on, off, threshold) {
    var seen = false, running = false;
    var check = function () {
      var go = seen && !document.hidden;
      if (go === running) return;
      running = go;
      if (go) on(); else off();
    };
    if (!('IntersectionObserver' in window)) { seen = true; check(); return; }
    new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; check(); }, { threshold: threshold || 0 }).observe(el);
    document.addEventListener('visibilitychange', check);
  }

  // ── Cinema: contas que a abertura e o Muse usam ──
  var lim = function (x, a, b) { return Math.min(b, Math.max(a, x)); };
  var parte = function (p, a, b) { return lim((p - a) / (b - a), 0, 1); };
  var macio = function (x) { return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  var estreita = window.matchMedia('(max-width: 960px)');
  var economia = navigator.connection && navigator.connection.saveData;
  // Quanto da seção já rolou, de 0 a 1 (a parte de dentro fica parada na tela)
  var rolado = function (sec) { return lim(-sec.getBoundingClientRect().top / Math.max(1, sec.offsetHeight - innerHeight), 0, 1); };

  // Cabeçalho transparente em cima do filme
  var topo = document.querySelector('.site-header');
  if (document.querySelector('[data-abre]')) {
    var noTopo = function () { topo.classList.toggle('no-topo', window.scrollY < 24); };
    window.addEventListener('scroll', noTopo, { passive: true }); noTopo();
  }

  // ── Abertura: quatro negócios filmados. A marca segue o produto e, ao lado, a pessoa responde o cliente pelo teclado ──
  var abre = document.querySelector('[data-abre]');
  if (abre && !still) {
    // Onde o produto está ao longo do filme: x0, y0, x1, y1, em fração do quadro do computador
    var RASTRO = { bolo: [[0.655,0.334,0.855,0.8],[0.651,0.334,0.852,0.803],[0.646,0.333,0.85,0.806],[0.642,0.332,0.847,0.809],[0.638,0.331,0.844,0.813],[0.634,0.331,0.842,0.816],[0.629,0.33,0.839,0.819],[0.624,0.329,0.835,0.823],[0.619,0.328,0.832,0.827],[0.613,0.327,0.829,0.831],[0.609,0.326,0.826,0.834],[0.603,0.325,0.823,0.838],[0.597,0.324,0.819,0.842],[0.591,0.322,0.815,0.846],[0.585,0.32,0.811,0.852],[0.58,0.319,0.807,0.855],[0.573,0.317,0.804,0.86],[0.567,0.316,0.8,0.865],[0.561,0.314,0.796,0.87],[0.555,0.312,0.793,0.875],[0.55,0.31,0.79,0.879],[0.544,0.308,0.786,0.883],[0.539,0.306,0.783,0.888],[0.533,0.304,0.78,0.894],[0.527,0.302,0.777,0.899],[0.524,0.301,0.775,0.902]],
      carro: [[0.432,0.334,0.893,0.805],[0.43,0.334,0.894,0.806],[0.429,0.333,0.895,0.808],[0.427,0.333,0.896,0.809],[0.426,0.331,0.897,0.811],[0.424,0.331,0.898,0.813],[0.423,0.33,0.899,0.815],[0.421,0.329,0.9,0.817],[0.419,0.328,0.901,0.819],[0.417,0.328,0.902,0.82],[0.416,0.328,0.903,0.822],[0.414,0.327,0.904,0.823],[0.412,0.326,0.905,0.825],[0.411,0.325,0.906,0.827],[0.409,0.325,0.907,0.829],[0.408,0.324,0.908,0.83],[0.406,0.323,0.909,0.833],[0.404,0.319,0.913,0.839],[0.402,0.318,0.915,0.841],[0.4,0.316,0.916,0.844],[0.397,0.317,0.918,0.845],[0.395,0.315,0.92,0.849],[0.393,0.314,0.921,0.851],[0.391,0.312,0.923,0.854],[0.389,0.311,0.924,0.856],[0.388,0.31,0.925,0.857]],
      bolsa: [[0.525,0.334,0.795,0.859],[0.523,0.334,0.791,0.858],[0.52,0.334,0.788,0.857],[0.518,0.334,0.784,0.857],[0.515,0.336,0.781,0.856],[0.512,0.336,0.778,0.856],[0.51,0.338,0.773,0.854],[0.508,0.338,0.77,0.853],[0.506,0.339,0.767,0.852],[0.505,0.339,0.765,0.851],[0.504,0.34,0.763,0.848],[0.503,0.339,0.762,0.846],[0.504,0.339,0.756,0.845],[0.504,0.339,0.754,0.843],[0.504,0.34,0.752,0.842],[0.503,0.34,0.749,0.841],[0.502,0.342,0.747,0.841],[0.5,0.342,0.747,0.842],[0.5,0.343,0.744,0.841],[0.499,0.344,0.741,0.839],[0.498,0.345,0.739,0.838],[0.497,0.345,0.736,0.836],[0.496,0.345,0.733,0.833],[0.495,0.345,0.73,0.831],[0.494,0.345,0.728,0.83],[0.485,0.345,0.736,0.828]],
      casa: [[0.487,0.119,0.8,0.665],[0.487,0.119,0.8,0.665],[0.486,0.119,0.799,0.665],[0.486,0.119,0.799,0.665],[0.485,0.119,0.799,0.665],[0.485,0.119,0.798,0.665],[0.484,0.118,0.798,0.665],[0.483,0.118,0.797,0.665],[0.483,0.118,0.797,0.666],[0.482,0.118,0.796,0.666],[0.482,0.117,0.796,0.666],[0.481,0.117,0.796,0.666],[0.481,0.117,0.795,0.666],[0.48,0.117,0.795,0.666],[0.479,0.117,0.794,0.666],[0.479,0.116,0.794,0.666],[0.478,0.116,0.793,0.666],[0.477,0.116,0.793,0.666],[0.476,0.116,0.792,0.666],[0.476,0.116,0.791,0.666],[0.475,0.115,0.791,0.666],[0.474,0.115,0.79,0.666],[0.473,0.115,0.789,0.666],[0.472,0.114,0.789,0.667],[0.471,0.114,0.788,0.667],[0.471,0.113,0.788,0.667]] };
    var CORTE = { bolo: .42, carro: .44, bolsa: .44, casa: .46 }; // no celular o filme é um recorte de 900 dos 1920 pontos
    var DESVIO = { bolo: -.12, carro: -.14, bolsa: -.16, casa: -.16 }; // no computador a cena diminui e vai para a esquerda, para caber o celular (igual ao CSS)
    var cine = abre.querySelector('[data-cine]'), tela = abre.querySelector('[data-abre-tela]');
    var marca = abre.querySelector('[data-marca]'), trilha = abre.querySelector('[data-trilha]');
    var tomadas = Array.prototype.slice.call(abre.querySelectorAll('[data-tomada]'));
    var idas = Array.prototype.slice.call(abre.querySelectorAll('[data-ir]'));
    var convs = tomadas.map(function (x) { return abre.querySelector('[data-conv="' + x.dataset.tomada + '"]'); });
    var passos = convs.map(function (c) { return Array.prototype.slice.call(c.querySelectorAll('[data-de]')).map(function (e) { return { e: e, de: +e.dataset.de, ate: +(e.dataset.ate || 999), on: false }; }); });
    var duras = convs.map(function (c) { return +c.dataset.dura; });
    var parar = abre.querySelector('[data-cine-pausa]'), pararT = parar.querySelector('span');
    var etiqueta = marca.querySelector('.marca-n'), larga = 0, limite = 0, chao = 0;
    var agora = 0, tempo = 0, ultimo = 0, rodando = true, naTela = false, abreRaf = 0;
    abre.classList.add('viva'); trilha.hidden = false;
    var filmeDe = function (i) { return tomadas[i].querySelector('video'); };
    var carrega = function (i) {
      var v = filmeDe(i), nome = tomadas[i].dataset.tomada + (estreita.matches ? '-m' : '');
      if (v.dataset.nome === nome) return v;
      v.dataset.nome = nome; v.muted = true; v.preload = 'auto';
      v.src = ROOT + 'img/cine/' + nome + '.mp4?v=' + ASSET_VERSION;
      return v;
    };
    var toca = function () {
      if (economia || !rodando || !naTela) return;
      var p = carrega(agora).play(); if (p) p.catch(function () {});
    };
    var conversa = function () {
      passos[agora].forEach(function (s) {
        var on = tempo >= s.de && tempo < s.ate;
        if (on === s.on) return;
        s.on = on; s.e.classList.toggle('on', on);
        if (on && s.e.tagName === 'IMG') tela.dataset.modo = 'painel' in s.e.dataset ? 'painel' : 'keys';
      });
    };
    var mede = function () { larga = etiqueta.offsetWidth; limite = estreita.matches ? cine.clientWidth - 14 : abre.querySelector('.abre-fone').getBoundingClientRect().left - 18; chao = estreita.matches ? 9999 : trilha.getBoundingClientRect().top - abre.getBoundingClientRect().top - 38; };
    window.addEventListener('resize', mede);
    var vai = function (i) {
      var antes = filmeDe(agora), nome = tomadas[i].dataset.tomada;
      passos[agora].forEach(function (s) { s.on = false; s.e.classList.remove('on'); });
      agora = i; tempo = 0;
      tomadas.forEach(function (x, n) { x.classList.toggle('ativa', n === i); convs[n].hidden = n !== i; });
      idas.forEach(function (b, n) { if (n === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); b.querySelector('i').style.transform = n < i ? 'scaleX(1)' : 'scaleX(0)'; });
      marca.querySelectorAll('[data-nome]').forEach(function (x) { x.hidden = x.dataset.nome !== nome; });
      mede();
      if (!economia) { var v = carrega(i); if (v.readyState) v.currentTime = 0; }
      setTimeout(function () { if (filmeDe(agora) !== antes) antes.pause(); }, 700);
      marca.classList.remove('entra'); void marca.offsetWidth; marca.classList.add('entra');
      convs[(i + 1) % convs.length].querySelectorAll('img').forEach(function (g) { g.loading = 'eager'; });
      conversa(); toca();
    };
    tomadas.forEach(function (x, i) { var v = filmeDe(i); v.addEventListener('playing', function () { v.classList.add('pronto'); }); });
    var cobre = function (W, H, nome, andou) {
      // O filme cobre a caixa (object-fit: cover): converte a fração do quadro em pontos da caixa
      var m = estreita.matches, aw = m ? 720 : 1920, ah = m ? 864 : 1080, s = Math.max(W / aw, H / ah), k = RASTRO[nome];
      var pos = lim(andou, 0, 1) * (k.length - 1), a = Math.floor(pos), b = Math.min(k.length - 1, a + 1), f = pos - a;
      return [0, 1, 2, 3].map(function (j) {
        var v = k[a][j] + (k[b][j] - k[a][j]) * f;
        var z = m ? 1 : nome === 'carro' ? .8 : .85;
        if (j % 2) return H - (H - ((H - ah * s) * (m ? .5 : .6) + v * ah * s)) * z;
        if (m) v = (v - CORTE[nome]) / .46875;
        return W * .5 + ((W - aw * s) * .5 + v * aw * s - W * .5) * z + (m ? 0 : DESVIO[nome] * W);
      });
    };
    var quadro = function (ms) {
      var passou = Math.min(.1, (ms - (ultimo || ms)) / 1000); ultimo = ms;
      if (rodando) tempo += passou;
      if (tempo >= duras[agora]) vai((agora + 1) % tomadas.length);
      conversa();
      var f = filmeDe(agora), W = cine.clientWidth, H = cine.clientHeight, folga = estreita.matches ? 6 : 14;
      var r = cobre(W, H, tomadas[agora].dataset.tomada, f.duration ? f.currentTime / f.duration : 0);
      var x0 = lim(r[0] - folga, 14, W), x1 = lim(r[2] + folga, 0, limite), y0 = Math.max(r[1] - folga, estreita.matches ? 86 : 78), y1 = Math.min(r[3] + folga, chao);
      marca.style.cssText = 'left:' + x0.toFixed(1) + 'px;top:' + y0.toFixed(1) + 'px;width:' + (x1 - x0).toFixed(1) + 'px;height:' + (y1 - y0).toFixed(1) + 'px';
      etiqueta.style.left = (estreita.matches ? Math.min(10, limite - x0 - larga) : x1 - x0 - larga - 34).toFixed(1) + 'px';
      idas[agora].querySelector('i').style.transform = 'scaleX(' + lim(tempo / duras[agora], 0, 1).toFixed(3) + ')';
      abreRaf = requestAnimationFrame(quadro);
    };
    idas.forEach(function (b, i) { b.addEventListener('click', function () { vai(i); }); });
    parar.addEventListener('click', function () {
      rodando = !rodando; parar.setAttribute('aria-pressed', String(!rodando)); abre.classList.toggle('parada', !rodando);
      pararT.dataset.i18n = rodando ? 'demo.pause' : 'demo.play'; pararT.textContent = tr(pararT.dataset.i18n);
      if (rodando) toca(); else filmeDe(agora).pause();
    });
    vai(0);
    whileSeen(abre, function () { if (naTela) return; naTela = true; ultimo = 0; toca(); abreRaf = requestAnimationFrame(quadro); },
      function () { naTela = false; cancelAnimationFrame(abreRaf); filmeDe(agora).pause(); });
  }

  // ── Muse: a cada trecho da rolagem, um pedido; a câmera chega perto do buquê no segundo e no terceiro ──
  var museEl = document.querySelector('[data-muse]');
  if (museEl && !still) {
    var falas = Array.prototype.slice.call(museEl.querySelectorAll('[data-ms-cena]'));
    var indo = Array.prototype.slice.call(museEl.querySelectorAll('[data-ms-ir]'));
    var va = museEl.querySelector('[data-ms="a"]'), vb = museEl.querySelector('[data-ms="b"]'), palcoM = museEl.querySelector('.muse-palco');
    var cena = -1, museRaf = 0, perto = false;
    museEl.classList.add('viva');
    var liga = function (v) {
      if (economia) return;
      if (!v.src) { v.muted = true; v.src = ROOT + 'img/cine/muse-' + v.dataset.ms + (estreita.matches ? '-m' : '') + '.mp4?v=' + ASSET_VERSION; }
      var p = v.play(); if (p) p.catch(function () {});
    };
    [va, vb].forEach(function (v) { v.addEventListener('playing', function () { v.classList.add('pronto'); }); });
    var progresso = function () { return rolado(palcoM); };
    var olha = function () {
      var i = Math.min(falas.length - 1, Math.floor(progresso() * falas.length));
      if (i !== cena) {
        cena = i;
        falas.forEach(function (f, n) { f.classList.toggle('ativa', n === i); f.classList.toggle('foi', n < i); });
        indo.forEach(function (b, n) { if (n === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
        var fila = indo[i].closest('ul'); fila.scrollTo({ left: indo[i].parentNode.offsetLeft - fila.clientWidth / 2 + indo[i].offsetWidth / 2, behavior: 'smooth' });
        var q = i === 1 || i === 2;
        if (q !== perto) { perto = q; museEl.classList.toggle('perto', q); if (q) { if (vb.readyState) vb.currentTime = 0; liga(vb); } else liga(va); }
      }
      museRaf = requestAnimationFrame(olha);
    };
    indo.forEach(function (b, i) {
      b.addEventListener('click', function () {
        var cheio = palcoM.offsetHeight - innerHeight;
        window.scrollTo({ top: window.scrollY + palcoM.getBoundingClientRect().top + cheio * (i + .5) / falas.length, behavior: 'smooth' });
      });
    });
    whileSeen(museEl, function () { liga(perto ? vb : va); museRaf = requestAnimationFrame(olha); }, function () { cancelAnimationFrame(museRaf); va.pause(); vb.pause(); });
  }

  // ── Dia a dia: o teclado inclina com o mouse, as teclas descem e as peças flutuam ──
  var stage = document.querySelector('[data-palco]');
  if (stage && !still) {
    var aim = { x: 0, y: 0 }, now = { x: 0, y: 0 }, raf = 0, typeTimer = 0, typeAt = 0;
    window.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      aim.x = e.clientX / innerWidth - .5; aim.y = e.clientY / innerHeight - .5;
    }, { passive: true });
    var frame = function (ms) {
      now.x += (aim.x - now.x) * .06; now.y += (aim.y - now.y) * .06;
      stage.style.setProperty('--mx', now.x.toFixed(4));
      stage.style.setProperty('--my', now.y.toFixed(4));
      var sr = stage.getBoundingClientRect();
      stage.style.setProperty('--sobe', Math.max(0, Math.min(1, .5 - (sr.top + sr.height / 2) / innerHeight / 1.4 + .36)).toFixed(4));
      raf = requestAnimationFrame(frame);
    };
    // Digita KEYCON; no retorno, acende uma aba e a peça dela sobe
    var WORD = ['K', 'E', 'Y', 'C', 'O', 'N', 'enter'], LIT = ['locker', 'products', 'crm'], lit = -1;
    var type = function () {
      var k = WORD[typeAt], el = stage.querySelector('[data-k="' + k + '"]');
      el.classList.add('bate');
      setTimeout(function () { el.classList.remove('bate'); }, 150);
      if (k === 'enter') {
        lit = (lit + 1) % LIT.length;
        stage.querySelectorAll('[data-t], [data-p]').forEach(function (x) { x.classList.toggle('acesa', (x.dataset.t || x.dataset.p) === LIT[lit]); });
      }
      typeAt = (typeAt + 1) % WORD.length;
      typeTimer = setTimeout(type, typeAt === 0 ? 2600 : 190);
    };
    whileSeen(stage, function () { raf = requestAnimationFrame(frame); typeTimer = setTimeout(type, 1500); },
      function () { cancelAnimationFrame(raf); clearTimeout(typeTimer); });
  }

  // Peças soltas: as camadas se afastam de leve conforme a página rola
  if (!still) {
    document.querySelectorAll('[data-solta]').forEach(function (el) {
      var id = 0;
      var move = function () {
        var r = el.getBoundingClientRect();
        var p = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
        el.style.setProperty('--p', Math.max(-1, Math.min(1, p)).toFixed(4));
        id = requestAnimationFrame(move);
      };
      whileSeen(el, function () { id = requestAnimationFrame(move); }, function () { cancelAnimationFrame(id); });
    });
  }

  // ── Exemplos: em cada negócio o cliente pergunta, "Usar" é tocado e a foto vai ──
  // Passa sozinho até a pessoa mexer (arrastar, tocar num botão ou pausar).
  var examples = document.querySelector('[data-exemplos]');
  if (examples) {
    var track = examples.querySelector('[data-trilho]');
    var slides = Array.prototype.slice.call(track.children);
    var goTo = Array.prototype.slice.call(examples.querySelectorAll('[data-ex-ir]'));
    var exPause = examples.querySelector('[data-ex-pausa]');
    var exText = exPause.querySelector('span');
    var at = 0, exAuto = !still, exSeen = false, exTimer = 0;
    var phase = function (slide, name) { slide.querySelector('.tela').dataset.modo = name; };
    var mark = function (i) {
      at = i;
      goTo.forEach(function (b, n) { if (n === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    };
    // Janela mudou de tamanho (ou o celular virou): continua no mesmo quadro
    var width = track.clientWidth;
    var slideTo = function (i) {
      track.scrollTo({ left: slides[i].offsetLeft - slides[0].offsetLeft, behavior: still ? 'auto' : 'smooth' });
    };
    // A conversa do quadro atual; no fim, vai para o próximo
    var play = function () {
      clearTimeout(exTimer);
      if (still || !exSeen) return;
      var slide = slides[at], use = slide.querySelector('.usar');
      slides.forEach(function (s) { s.querySelector('.usar').classList.remove('toca'); if (s !== slide) phase(s, 'products'); });
      phase(slide, 'products');
      exTimer = setTimeout(function () {
        use.classList.add('toca');
        exTimer = setTimeout(function () {
          use.classList.remove('toca'); phase(slide, 'keys');
          if (exAuto) exTimer = setTimeout(function () { slideTo((at + 1) % slides.length); }, 3600);
        }, 380);
      }, 2000);
    };
    var exSetAuto = function (on) {
      exAuto = on;
      exPause.setAttribute('aria-pressed', String(!on));
      exText.dataset.i18n = on ? 'demo.pause' : 'demo.play';
      exText.textContent = tr(exText.dataset.i18n);
      if (on) play();
    };
    window.addEventListener('resize', function () {
      width = track.clientWidth;
      track.scrollTo({ left: slides[at].offsetLeft - slides[0].offsetLeft, behavior: 'instant' });
    });
    track.addEventListener('scroll', function () {
      if (track.clientWidth !== width) return;
      var step = slides[1].offsetLeft - slides[0].offsetLeft;
      var i = Math.max(0, Math.min(slides.length - 1, Math.round(track.scrollLeft / step)));
      if (i !== at) { mark(i); play(); }
    }, { passive: true });
    // Só para de passar; a conversa que já começou termina
    ['pointerdown', 'touchstart', 'keydown'].forEach(function (n) {
      track.addEventListener(n, function (e) { if (exAuto && e.key !== 'Tab') exSetAuto(false); }, { passive: true });
    });
    track.addEventListener('wheel', function (e) { if (exAuto && Math.abs(e.deltaX) > Math.abs(e.deltaY)) exSetAuto(false); }, { passive: true });
    goTo.forEach(function (b, i) { b.addEventListener('click', function () { exSetAuto(false); if (i === at) play(); else slideTo(i); }); });
    exPause.addEventListener('click', function () { exSetAuto(!exAuto); });
    exPause.hidden = still;
    whileSeen(track, function () { exSeen = true; play(); }, function () { exSeen = false; clearTimeout(exTimer); }, .3);
  }

  // ── Planos: por mês ou por ano ──
  var period = document.querySelector('[data-periodo]');
  if (period) {
    var plans = document.getElementById('planos');
    period.querySelectorAll('[data-ver]').forEach(function (b) {
      b.addEventListener('click', function () {
        period.querySelectorAll('[data-ver]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        plans.querySelectorAll('[data-de]').forEach(function (p) { p.hidden = p.dataset.de !== b.dataset.ver; });
      });
    });
  }

  // ── Exemplos: as pessoas se mexem. O vídeo só é baixado e só toca no quadro que está na tela ──
  var saveData = navigator.connection && navigator.connection.saveData;
  if (!still && !saveData && 'IntersectionObserver' in window) {
    document.querySelectorAll('video[data-video]').forEach(function (v) {
      v.muted = true;
      v.addEventListener('playing', function () { v.classList.add('pronto'); });
      whileSeen(v, function () {
        if (!v.src) v.src = ROOT + v.dataset.video + '?v=' + ASSET_VERSION;
        var p = v.play(); if (p) p.catch(function () {});
      }, function () { v.pause(); }, .25);
    });
  }

  // ── Locker: a pasta abre com a rolagem ──
  // Os quadros só são baixados perto da seção. Sem movimento, economia de dados ou sem suporte: fica a imagem final.
  var film = document.querySelector('[data-filme]');
  if (film && !still && !saveData && 'IntersectionObserver' in window) {
    var FRAMES = 96, canvas = film.querySelector('canvas'), g = canvas.getContext('2d');
    var pequena = Math.min(innerWidth, innerHeight) < 640, dir = pequena ? 'm' : 'g';
    var pics = [], drawn = -1, eased = 0, filmRaf = 0;
    var steps = Array.prototype.slice.call(film.querySelectorAll('.filme-p li'));
    canvas.width = pequena ? 960 : 1600; canvas.height = pequena ? 540 : 900;
    film.classList.add('viva');
    var ready = function (i) { return pics[i] && pics[i].complete && pics[i].naturalWidth; };
    // O quadro pedido ou o mais perto que já chegou
    var near = function (i) {
      for (var d = 0; d < FRAMES; d++) { if (ready(i - d)) return i - d; if (ready(i + d)) return i + d; }
      return -1;
    };
    var draw = function () {
      var r = film.querySelector('.filme-fixo').getBoundingClientRect(), box = film.getBoundingClientRect();
      var room = film.offsetHeight - r.height;
      var p = Math.max(0, Math.min(1, -box.top / Math.max(1, room)));
      eased += (p - eased) * .16;
      var i = near(Math.round(Math.min(1, eased / .82) * (FRAMES - 1)));
      if (i >= 0 && i !== drawn) {
        g.drawImage(pics[i], 0, 0, canvas.width, canvas.height); drawn = i;
        if (canvas.hidden) { canvas.hidden = false; film.classList.add('rodando'); }
      }
      steps.forEach(function (s, n) { s.classList.toggle('vista', eased > .3 + n * .2); });
      filmRaf = requestAnimationFrame(draw);
    };
    var load = function () {
      // Primeiro um em cada oito, para o filme inteiro já existir; depois o resto
      var order = [];
      [8, 4, 2, 1].forEach(function (n) { for (var i = 0; i < FRAMES; i += n) if (order.indexOf(i) < 0) order.push(i); });
      if (order.indexOf(FRAMES - 1) > 12) { order.splice(order.indexOf(FRAMES - 1), 1); order.splice(12, 0, FRAMES - 1); }
      var next = function () {
        var i = order.shift(); if (i == null) return;
        var im = new Image(); im.onload = im.onerror = next;
        im.src = ROOT + 'img/pasta/' + dir + '/' + ('0' + i).slice(-2) + '.webp?v=' + ASSET_VERSION; pics[i] = im;
      };
      for (var k = 0; k < 6; k++) next();
    };
    var loader = new IntersectionObserver(function (e) { if (e[e.length - 1].isIntersecting) { loader.disconnect(); load(); } }, { rootMargin: '150% 0px' });
    loader.observe(film);
    whileSeen(film, function () { filmRaf = requestAnimationFrame(draw); }, function () { cancelAnimationFrame(filmRaf); });
  }

  // ── No computador: a foto sai da pasta, vira produto no painel e chega ao teclado ──
  // Passos: 0 pasta, 1 arrastando, 2 cadastro, 3 salvo, 4 no teclado. Sem movimento, fica no 4.
  var pc = document.querySelector('[data-pc]');
  if (pc) {
    var pcCena = pc.querySelector('[data-pc-cena]'), pcTabs = [].slice.call(pc.querySelectorAll('[data-pc-aba]')), pcStop = pc.querySelector('[data-pc-pausa]');
    var PASSOS = [1700, 1500, 2500, 1100, 4600], pcAt = 0, pcTimer = 0, pcSeen = false, pcPaused = false;
    var pcStep = function () {
      pcCena.dataset.passo = pcAt;
      pcTimer = setTimeout(function () { pcAt = (pcAt + 1) % PASSOS.length; pcStep(); }, PASSOS[pcAt]);
    };
    var pcRun = function () {
      clearTimeout(pcTimer);
      if (pcSeen && !pcPaused && !still && pcCena.dataset.aba === 'produtos') pcStep();
    };
    var pcOpen = function (tab) {
      pcTabs.forEach(function (b) { var on = b === tab; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
      pcCena.dataset.aba = tab.dataset.pcAba;
      pc.querySelector('.pc-tela').setAttribute('aria-labelledby', tab.id);
      if (!still) { pcStop.style.visibility = pcCena.dataset.aba === 'produtos' ? '' : 'hidden'; pcAt = 0; }
      pcRun();
    };
    pcTabs.forEach(function (b, i) {
      b.addEventListener('click', function () { pcOpen(b); });
      b.addEventListener('keydown', function (e) {
        var to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -1;
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var next = pcTabs[(to + pcTabs.length) % pcTabs.length];
        next.focus(); pcOpen(next);
      });
    });
    if (!still) {
      pcStop.hidden = false;
      pcStop.addEventListener('click', function () {
        pcPaused = !pcPaused;
        pcStop.setAttribute('aria-pressed', pcPaused);
        var label = pcStop.querySelector('span');
        label.dataset.i18n = pcPaused ? 'demo.play' : 'demo.pause';
        label.textContent = tr(label.dataset.i18n);
        pcRun();
      });
      whileSeen(pcCena, function () { pcSeen = true; pcRun(); }, function () { pcSeen = false; pcRun(); }, .4);
    }
  }

  // ── Demonstração: as abas trocam o teclado; "Usar" manda para a conversa ──
  // Anda sozinha até a pessoa tocar em alguma coisa (ou no botão de pausa).
  var demo = document.querySelector('[data-demo]');
  if (demo) {
    var tabs = Array.prototype.slice.call(demo.querySelectorAll('[data-aba]'));
    var screen = demo.querySelector('[data-tela]');
    var panel = document.getElementById('demo-tela');
    var msgs = demo.querySelector('[data-msgs]');
    var use = demo.querySelector('[data-usar]');
    var caption = demo.querySelector('[data-aba-legenda]');
    var pause = demo.querySelector('[data-pausa]');
    var pauseText = pause.querySelector('span');
    var tab = 'products', auto = !still, timer = 0, visible = false;
    var showKeys = function (name) {
      demo.querySelectorAll('[data-kb]').forEach(function (img) { img.hidden = img.dataset.kb !== name; });
      screen.dataset.modo = name;
    };
    var writeCaption = function () { caption.textContent = demo.querySelector('[data-aba="' + tab + '"] small').textContent; };
    var clearSent = function () { msgs.querySelectorAll('.eu').forEach(function (m) { m.remove(); }); };
    var select = function (name) {
      tab = name;
      tabs.forEach(function (b) {
        var on = b.dataset.aba === name;
        b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
      });
      panel.setAttribute('aria-labelledby', 'aba-' + name);
      clearSent(); showKeys(name);
      use.hidden = !demo.querySelector('[data-envio="' + name + '"]');
      writeCaption();
    };
    var send = function () {
      var model = demo.querySelector('[data-envio="' + tab + '"]');
      if (!model || use.hidden) return;
      clearSent();
      var msg = model.content.firstElementChild.cloneNode(true);
      msgs.appendChild(msg);
      showKeys('keys'); use.hidden = true;
    };
    var next = function () {
      clearTimeout(timer);
      if (!auto || !visible) return;
      if (!use.hidden) {
        timer = setTimeout(function () {
          use.classList.add('toca');
          timer = setTimeout(function () { use.classList.remove('toca'); send(); next(); }, 420);
        }, 2400);
      } else {
        timer = setTimeout(function () {
          var i = tabs.findIndex(function (b) { return b.dataset.aba === tab; });
          select(tabs[(i + 1) % tabs.length].dataset.aba); next();
        }, 3000);
      }
    };
    var setAuto = function (on) {
      auto = on;
      pause.setAttribute('aria-pressed', String(!on));
      pauseText.dataset.i18n = on ? 'demo.pause' : 'demo.play';
      pauseText.textContent = tr(pauseText.dataset.i18n);
      msgs.setAttribute('aria-live', on ? 'off' : 'polite');
      use.classList.remove('toca');
      next();
    };
    tabs.forEach(function (b, i) {
      b.addEventListener('click', function () { setAuto(false); select(b.dataset.aba); });
      b.addEventListener('keydown', function (e) {
        var d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
        if (!d) return;
        e.preventDefault();
        var to = tabs[(i + d + tabs.length) % tabs.length];
        setAuto(false); select(to.dataset.aba); to.focus({ preventScroll: true });
      });
    });
    demo.querySelectorAll('[data-alvo]').forEach(function (b) {
      b.addEventListener('click', function () { setAuto(false); select(b.dataset.alvo); });
    });
    use.addEventListener('click', function () { setAuto(false); send(); });
    pause.addEventListener('click', function () { setAuto(!auto); });
    afterApply.push(writeCaption);
    select(tab); setAuto(auto);
    whileSeen(panel, function () { visible = true; next(); }, function () { visible = false; clearTimeout(timer); }, .3);
  }

  // Contato
  var contact = document.getElementById('contato');
  if (CONFIG.contactEmail) {
    contact.href = 'mailto:' + CONFIG.contactEmail + '?subject=KEYCON';
    contact.hidden = false;
  }

  document.getElementById('ano').textContent = new Date().getFullYear();
})();

// ── Cookies: pixel da Meta e Google Tag Manager só com o consentimento ──
// Sem escolha salva: mostra o aviso. "Aceitar" carrega o pixel; "Recusar" não.
// O sinal Global Privacy Control do navegador conta como recusa (lei da Califórnia).
// "Suas escolhas de privacidade", no rodapé, reabre o aviso para mudar a escolha.
(function () {
  var KEY = 'keycon.consent';
  var box = document.getElementById('consent');
  var loaded = false;

  function loadPixel() {
    if (loaded || !CONFIG.metaPixelId) return;
    loaded = true;
    /* Meta Pixel Code */
    !function(f,b,e,v,n,t,s)
    {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
    n.callMethod.apply(n,arguments):n.queue.push(arguments)};
    if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
    n.queue=[];t=b.createElement(e);t.async=!0;
    t.src=v;s=b.getElementsByTagName(e)[0];
    s.parentNode.insertBefore(t,s)}(window, document,'script',
    'https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('consent', 'grant');
    window.fbq('init', CONFIG.metaPixelId);
    window.fbq('track', 'PageView');
    /* End Meta Pixel Code */
  }
  // Google (Tag Manager e Analytics): também só depois do "Aceitar"
  var googleStarted = false, gtmLoaded = false, gaLoaded = false;
  function consentGoogle(state) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    window.gtag('consent', googleStarted || state === 'denied' ? 'update' : 'default', {
      ad_storage: state, analytics_storage: state, ad_user_data: state, ad_personalization: state,
    });
  }
  function startGoogle() {
    if (googleStarted) return;
    consentGoogle('granted');
    googleStarted = true;
    window.gtag('js', new Date());
  }
  function addScript(src) {
    var s = document.createElement('script');
    s.async = true;
    s.src = src;
    document.head.appendChild(s);
  }
  function loadGTM() {
    if (gtmLoaded || !CONFIG.gtmId) return;
    startGoogle();
    gtmLoaded = true;
    /* Google Tag (Tag Manager) */
    addScript('https://www.googletagmanager.com/gtm.js?id=' + CONFIG.gtmId);
    // evento padrão do GTM: dispara as tags de "Todas as páginas"
    window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
    /* End Google Tag */
  }
  function loadGA() {
    if (gaLoaded || !CONFIG.gaId) return;
    startGoogle();
    gaLoaded = true;
    /* Google tag (gtag.js) - Google Analytics */
    addScript('https://www.googletagmanager.com/gtag/js?id=' + CONFIG.gaId);
    window.gtag('config', CONFIG.gaId);
    /* End Google tag */
  }
  function loadTrackers() { loadPixel(); loadGTM(); loadGA(); }

  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function save(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }
  function show(on) { if (box) box.hidden = !on; }

  function choose(v) {
    save(v);
    show(false);
    if (v === 'granted') loadTrackers();
    else {
      if (loaded && window.fbq) window.fbq('consent', 'revoke');
      if (googleStarted) consentGoogle('denied');
    }
  }

  var gpc = navigator.globalPrivacyControl === true;
  var choice = saved();
  if (choice === 'granted' && !gpc) loadTrackers();
  else if (!choice && !gpc) show(true);

  document.querySelectorAll('[data-consent]').forEach(function (b) {
    b.addEventListener('click', function () { choose(b.dataset.consent); });
  });
  document.querySelectorAll('[data-consent-open]').forEach(function (b) {
    b.addEventListener('click', function () {
      show(true);
      var first = box && box.querySelector('[data-consent="denied"]');
      if (first) first.focus();
    });
  });
})();
