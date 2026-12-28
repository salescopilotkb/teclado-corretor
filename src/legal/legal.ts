/**
 * Termos de Uso e Política de Privacidade do KEYCON (pt, en, es).
 *
 * Os textos descrevem o que o app faz hoje: conta e perfil na nuvem
 * (Supabase), Locker na nuvem (arquivos privados no Cloudflare R2, organização no
 * Supabase, links permanentes só do que a pessoa compartilha, compartilhar com
 * e-mails e equipes, lixeira de 30 a 90 dias, Locker web no navegador), planos e
 * assinaturas pelas lojas (RevenueCat), contas de empresa com dependentes, fotos/vídeos/
 * áudios do catálogo e dos atalhos em links públicos, catálogo/atalhos/clientes/
 * agenda no aparelho com cópia na nuvem (Cloudflare R2), lista de espera do site (nome, e-mail,
 * WhatsApp, celular e idioma), teclado que processa o que é
 * digitado só no aparelho. A IA saiu por enquanto (ver IMPLEMENTACOES-FUTURAS.md).
 * Mudou algo disso no app? Atualize aqui e a data em LEGAL_UPDATED.
 *
 * ⚠️ Antes de publicar: preencha LEGAL_INFO com os dados da empresa e revise
 * com um advogado.
 */
import type { Lang } from '../i18n';

/** Dados de quem oferece o app (aparecem nos textos). */
export const LEGAL_INFO = {
  company: '7STUDIO DIGITAL MARKETING CORP.',
  // Florida Profit Corporation (EIN fica fora dos textos públicos)
  address: '5256 International Drive, Apt 561, Orlando, FL 32819, United States',
  email: 'contact@keyconapp.com',
  city: 'Orange County, Florida',
};

/** Data da última atualização dos textos (AAAA-MM-DD). */
export const LEGAL_UPDATED = '2026-12-28';

export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export interface LegalDocument {
  title: string;
  sections: LegalSection[];
}

type Docs = Record<Lang, LegalDocument>;

/** Troca {company}, {address}, {email} e {city} pelos dados de LEGAL_INFO. */
export function fillLegal(text: string): string {
  return text.replace(/\{(company|address|email|city)\}/g, (_, k: keyof typeof LEGAL_INFO) => LEGAL_INFO[k]);
}

// ── Termos de Uso ───────────────────────────────────────────────────────

export const TERMS: Docs = {
  pt: {
    title: 'Termos de Uso',
    sections: [
      {
        title: '1. Aceitação',
        paragraphs: [
          'Estes Termos de Uso regem o uso do aplicativo KEYCON e do teclado KEYCON (juntos, o "KEYCON"), oferecidos por {company}, empresa registrada no estado da Flórida (EUA), com sede em {address}. Ao criar uma conta ou usar o KEYCON, você declara que leu e aceita estes Termos e a Política de Privacidade.',
          'Se você usa o KEYCON em nome de uma empresa, declara ter autorização para aceitar estes Termos por ela.',
        ],
      },
      {
        title: '2. O que é o KEYCON',
        paragraphs: [
          'O KEYCON é um aplicativo de apoio a vendas composto por um app e por um teclado para o celular. Ele permite organizar produtos, arquivos, atalhos de mensagens, clientes e compromissos, e enviar esse conteúdo nas conversas com seus clientes, além de oferecer correção ortográfica e sugestões de palavras.',
          'O KEYCON não é afiliado, patrocinado ou aprovado pelo WhatsApp, pela Meta ou por qualquer outro aplicativo de mensagens em que o teclado seja usado.',
        ],
      },
      {
        title: '3. Conta',
        paragraphs: [
          'Para usar os recursos de vendas, você precisa criar uma conta com e-mail e senha. Você deve ter pelo menos 18 anos, informar dados verdadeiros e manter sua senha em segredo. Você é responsável por tudo o que for feito com a sua conta.',
          'Avise-nos pelo e-mail {email} se suspeitar de uso não autorizado da sua conta.',
        ],
      },
      {
        title: '4. Uso permitido',
        paragraphs: [
          'Você se compromete a usar o KEYCON de forma lícita e de acordo com as regras dos aplicativos em que envia mensagens. É proibido, entre outros: enviar mensagens em massa ou não solicitadas (spam); enviar conteúdo ilegal, enganoso, ofensivo ou que viole direitos de terceiros; vender produtos ou serviços proibidos; tentar acessar dados de outros usuários; copiar, descompilar ou modificar o KEYCON; ou usá-lo para prejudicar o serviço ou outras pessoas.',
        ],
      },
      {
        title: '5. Seu conteúdo',
        paragraphs: [
          'Produtos, textos, fotos, vídeos, áudios, links e demais conteúdos que você cadastra continuam sendo seus. Você declara ter os direitos necessários sobre eles e nos concede uma licença limitada, apenas para armazená-los, processá-los e exibi-los na medida necessária para prestar o serviço a você.',
          'Os arquivos do Locker (a área de arquivos do app, do teclado e do site locker.keyconapp.com) ficam privados. Quem você escolher pode abri-los: quem recebe o link de um arquivo, quem recebe o link de uma pasta que você deixou como "com o link" ou "pública", e as pessoas e equipes com quem você compartilha. Você é responsável por esses compartilhamentos.',
          'As fotos, vídeos e áudios do catálogo de produtos e dos atalhos ficam acessíveis por um link público, para que o teclado consiga enviá-los: qualquer pessoa que tenha o link pode abrir o arquivo.',
          'O que cabe no Locker depende do seu plano: no plano grátis, 1 pasta com até 3 arquivos, em até 5 GB; no Basic, 100 GB; no Plus, 500 GB; no Pro, 1 TB. Não há limite de tamanho por arquivo, só o espaço do plano; os aplicativos de mensagens têm limites próprios. O que vai para a lixeira do Locker fica lá por 30 dias (60 no Plus e 90 no Pro) e depois é apagado para sempre. Não use o Locker para guardar conteúdo ilegal ou que viole direitos de terceiros; podemos remover esse conteúdo e suspender a conta.',
        ],
      },
      {
        title: '6. Planos e assinaturas',
        paragraphs: [
          'O KEYCON tem um plano grátis e três planos pagos, por mês ou por ano: Basic, Plus e Pro. O plano grátis permite 1 pasta com até 3 produtos, 1 pasta com até 3 arquivos e 1 atalho de cada tipo, sem agenda, clientes (CRM) e Locker no computador. O que cada plano inclui e o preço aparecem no app, na tela de planos, e na loja de aplicativos, na moeda do seu país.',
          'As assinaturas são vendidas e cobradas só pelas lojas: pela App Store, no iPhone, e pela Google Play, no Android. O pagamento é cobrado na sua conta Apple ou Google quando você confirma a compra, e a assinatura renova sozinha a cada mês ou a cada ano, conforme o que você escolheu, pelo mesmo preço, até você cancelar. Para não ser cobrado no período seguinte, cancele antes da renovação (na App Store, até 24 horas antes) nas configurações de assinaturas da sua conta Apple ou Google. Apagar o app ou a conta KEYCON não cancela a assinatura.',
          'Quem nunca assinou pode experimentar o Plus mensal por 7 dias grátis. Se você não cancelar antes do fim do teste, a cobrança mensal começa sozinha; se cancelar, a conta volta ao plano grátis. Subir de plano vale na hora; descer de plano vale na próxima renovação, conforme as regras de cada loja. Pedidos de reembolso seguem as regras da Apple e da Google, que fazem a cobrança. Mudanças de preço seguem as regras e os avisos de cada loja.',
          'Quando a assinatura vence ou é cancelada, a conta passa a valer como plano grátis: você não envia arquivos além do que ele permite, e os seus arquivos ficam guardados por 30 dias. Depois disso, ficam só os 3 arquivos mais antigos, numa pasta, e o resto é apagado. Se você mudar para um plano menor e passar do novo limite, tem 30 dias para escolher o que manter; se não escolher, apagamos os arquivos mais recentes que passam do limite. O app avisa quantos dias faltam.',
        ],
      },
      {
        title: '7. Contas de empresa',
        paragraphs: [
          'Nos planos Plus e Pro, a conta que assina (a "empresa") pode criar o acesso de pessoas da sua equipe (os "dependentes"): até 2 no Plus e até 5 no Pro. O Basic é um plano individual. A empresa informa o nome e o e-mail de cada pessoa e declara ter autorização para isso, e é responsável pelo uso que os dependentes fazem do KEYCON. O acesso é criado por um convite (um link que vale 7 dias, uma vez só, no qual a pessoa cria a própria senha) ou pela empresa com uma senha inicial, que a pessoa troca no primeiro acesso.',
          'O dependente entra com o próprio e-mail e senha, usa os produtos e o Locker da empresa (sem poder mudá-los) e tem teclado, produtos, atalhos, clientes e agenda só dele. A empresa pode escolher, item por item ou de uma vez, quais dos seus atalhos, compromissos e clientes a equipe vê; o que ela não marcar fica privado. Ela é responsável por ter autorização para mostrar à equipe os dados dos seus clientes. O dependente não vê a assinatura nem o que ficou privado. Quando a empresa remove o acesso, ele deixa de ver o que é dela e a conta continua como uma conta comum. O dependente também pode sair da equipe sozinho: perde o acesso ao Locker da empresa e a conta continua como uma conta comum, no plano grátis, podendo assinar um plano. Se a assinatura da empresa vencer, os dependentes ficam bloqueados, sem nada apagado, até a empresa renovar ou até saírem da equipe.',
        ],
      },
      {
        title: '8. Mensagens e dados dos seus clientes',
        paragraphs: [
          'Você é o único responsável pelas mensagens que envia aos seus clientes e por ter a autorização deles para contatá-los. Os dados dos seus clientes que você registra no KEYCON (como nome, WhatsApp, etiquetas e anotações) ficam no seu aparelho, com uma cópia privada na nuvem ligada à sua conta, e você atua como controlador desses dados perante a legislação de proteção de dados.',
        ],
      },
      {
        title: '9. Serviços de terceiros',
        paragraphs: [
          'O KEYCON funciona junto com serviços de terceiros, como o sistema do seu celular, os aplicativos de mensagens, os provedores de nuvem e as lojas de aplicativos. O uso desses serviços está sujeito aos termos de cada um, e não respondemos por falhas ou mudanças deles.',
        ],
      },
      {
        title: '10. Disponibilidade e mudanças',
        paragraphs: [
          'Trabalhamos para manter o KEYCON disponível e funcionando bem, mas não garantimos que ele estará livre de erros ou interrupções. Podemos alterar, incluir ou remover recursos a qualquer momento, inclusive em versões de teste.',
        ],
      },
      {
        title: '11. Limitação de responsabilidade',
        paragraphs: [
          'Na máxima extensão permitida pela lei, o KEYCON é oferecido "no estado em que se encontra". Não respondemos por perdas indiretas, lucros cessantes, perda de dados mantidos apenas no seu aparelho ou por danos causados pelo conteúdo que você envia. Nada nestes Termos afasta direitos que a lei garante ao consumidor.',
        ],
      },
      {
        title: '12. Encerramento',
        paragraphs: [
          'Você pode parar de usar o KEYCON e excluir a sua conta a qualquer momento, no próprio app (Conta › Excluir minha conta) ou pelo e-mail {email}. Podemos suspender ou encerrar contas que violem estes Termos ou a lei.',
        ],
      },
      {
        title: '13. Alterações destes Termos',
        paragraphs: [
          'Podemos atualizar estes Termos. Quando a mudança for relevante, avisaremos no app. Continuar usando o KEYCON depois do aviso significa que você aceita a nova versão.',
        ],
      },
      {
        title: '14. Lei aplicável e foro',
        paragraphs: [
          'Estes Termos seguem as leis do Estado da Flórida (EUA), sem prejuízo das normas obrigatórias de proteção ao consumidor do seu país de residência, como o Código de Defesa do Consumidor no Brasil. Fica eleito o foro de {city}, ressalvado o direito do consumidor de propor ação no foro do seu domicílio.',
        ],
      },
      {
        title: '15. Contato',
        paragraphs: ['Dúvidas sobre estes Termos: {email}.'],
      },
    ],
  },
  en: {
    title: 'Terms of Use',
    sections: [
      {
        title: '1. Acceptance',
        paragraphs: [
          'These Terms of Use govern the use of the KEYCON app and the KEYCON keyboard (together, "KEYCON"), provided by {company}, a Florida profit corporation located at {address}. By creating an account or using KEYCON, you confirm that you have read and accept these Terms and the Privacy Policy.',
          'If you use KEYCON on behalf of a company, you confirm that you are authorized to accept these Terms for it.',
        ],
      },
      {
        title: '2. What KEYCON is',
        paragraphs: [
          'KEYCON is a sales-support app made of an app and a phone keyboard. It lets you organize products, files, message shortcuts, clients and appointments and send this content in your chats with clients, and it offers spell checking and word suggestions.',
          'KEYCON is not affiliated with, sponsored or endorsed by WhatsApp, Meta or any other messaging app in which the keyboard is used.',
        ],
      },
      {
        title: '3. Account',
        paragraphs: [
          'To use the sales features you need an account with an email and password. You must be at least 18 years old, provide accurate information and keep your password secret. You are responsible for everything done with your account.',
          'Let us know at {email} if you suspect unauthorized use of your account.',
        ],
      },
      {
        title: '4. Acceptable use',
        paragraphs: [
          'You agree to use KEYCON lawfully and in line with the rules of the apps in which you send messages. You may not, among other things: send bulk or unsolicited messages (spam); send illegal, misleading or offensive content or content that infringes the rights of others; sell prohibited products or services; try to access other users\' data; copy, decompile or modify KEYCON; or use it to harm the service or other people.',
        ],
      },
      {
        title: '5. Your content',
        paragraphs: [
          'Products, texts, photos, videos, audios, links and other content you add remain yours. You confirm that you hold the necessary rights to them and grant us a limited license only to store, process and display them as needed to provide the service to you.',
          'Locker files (the files area of the app, the keyboard and the locker.keyconapp.com website) are private. Only the people you choose can open them: whoever receives the link to a file, whoever receives the link to a folder you set as "with the link" or "public", and the people and teams you share with. You are responsible for what you share.',
          'Photos, videos and audios in your product catalog and shortcuts are available through a public link so the keyboard can send them: anyone who has the link can open the file.',
          'What fits in the Locker depends on your plan: on the free plan, 1 folder with up to 3 files, within 5 GB; on Basic, 100 GB; on Plus, 500 GB; on Pro, 1 TB. There is no size limit per file, only your plan\'s storage; messaging apps have their own limits. Items moved to the Locker trash stay there for 30 days (60 on Plus and 90 on Pro) and are then permanently deleted. Don\'t use the Locker to store illegal content or content that infringes third-party rights; we may remove such content and suspend the account.',
        ],
      },
      {
        title: '6. Plans and subscriptions',
        paragraphs: [
          'KEYCON has a free plan and three paid plans, billed monthly or annually: Basic, Plus and Pro. The free plan allows 1 folder with up to 3 products, 1 folder with up to 3 files and 1 shortcut of each type, without calendar, clients (CRM) or the Locker on the computer. What each plan includes and its price are shown in the app, on the plans screen, and in the app store, in your local currency.',
          'Subscriptions are sold and billed only by the app stores: the App Store on iPhone and Google Play on Android. Payment is charged to your Apple or Google account when you confirm the purchase, and the subscription renews automatically every month or every year, depending on what you chose, at the same price until you cancel. To avoid being charged for the next period, cancel before renewal (on the App Store, at least 24 hours before) in your Apple or Google account\'s subscription settings. Deleting the app or your KEYCON account does not cancel the subscription.',
          'If you\'ve never subscribed, you can try monthly Plus free for 7 days. If you don\'t cancel before the trial ends, monthly billing starts automatically; if you cancel, your account goes back to the free plan. Upgrades take effect immediately; downgrades take effect at the next renewal, according to each store\'s rules. Refund requests follow the rules of Apple and Google, which handle billing. Price changes follow each store\'s rules and notices.',
          'When a subscription expires or is canceled, the account works as the free plan: you can\'t upload files beyond what it allows, and your files are kept for 30 days. After that, only the 3 oldest files are kept, in one folder, and the rest is deleted. If you move to a smaller plan and go over the new limit, you have 30 days to choose what to keep; if you don\'t choose, we delete the most recent files over the limit. The app shows how many days are left.',
        ],
      },
      {
        title: '7. Company accounts',
        paragraphs: [
          'On the Plus and Pro plans, the subscribing account (the "company") can create access for people on its team (the "dependents"): up to 2 on Plus and up to 5 on Pro. Basic is an individual plan. The company provides each person\'s name and email, represents that it is authorized to do so, and is responsible for how dependents use KEYCON. Access is created through an invite (a link valid for 7 days, usable once, where the person creates their own password) or by the company with a starting password, which the person changes on first sign-in.',
          'A dependent signs in with their own email and password, can use the company\'s products and Locker (without changing them) and has their own keyboard, products, shortcuts, clients and calendar. The company can choose, item by item or all at once, which of its shortcuts, appointments and clients the team sees; anything it doesn\'t mark stays private. The company is responsible for being authorized to show its clients\' data to the team. A dependent can\'t see the subscription or anything kept private. When the company removes access, the dependent no longer sees the company\'s content and the account continues as a regular account. A dependent can also leave the team on their own: they lose access to the company\'s Locker and the account continues as a regular account on the free plan, and can subscribe to a plan. If the company\'s subscription expires, dependents are blocked, with nothing deleted, until the company renews or until they leave the team.',
        ],
      },
      {
        title: '8. Messages and your clients\' data',
        paragraphs: [
          'You are solely responsible for the messages you send to your clients and for having their permission to contact them. Your clients\' data that you record in KEYCON (such as name, WhatsApp, tags and notes) stays on your device, with a private cloud copy tied to your account, and you act as the controller of that data under data protection laws.',
        ],
      },
      {
        title: '9. Third-party services',
        paragraphs: [
          'KEYCON works together with third-party services such as your phone\'s operating system, messaging apps, cloud providers and app stores. Your use of those services is subject to their own terms, and we are not responsible for their failures or changes.',
        ],
      },
      {
        title: '10. Availability and changes',
        paragraphs: [
          'We work to keep KEYCON available and working well, but we do not guarantee that it will be free of errors or interruptions. We may change, add or remove features at any time, including in test versions.',
        ],
      },
      {
        title: '11. Limitation of liability',
        paragraphs: [
          'To the fullest extent permitted by law, KEYCON is provided "as is". We are not liable for indirect losses, lost profits, loss of data kept only on your device, or damage caused by content you send. Nothing in these Terms limits rights that consumer law grants you.',
        ],
      },
      {
        title: '12. Termination',
        paragraphs: [
          'You may stop using KEYCON and delete your account at any time, in the app (Account › Delete my account) or by writing to {email}. We may suspend or close accounts that violate these Terms or the law.',
        ],
      },
      {
        title: '13. Changes to these Terms',
        paragraphs: [
          'We may update these Terms. If a change is significant, we will let you know in the app. Continuing to use KEYCON after the notice means you accept the new version.',
        ],
      },
      {
        title: '14. Governing law and jurisdiction',
        paragraphs: [
          'These Terms are governed by the laws of the State of Florida, United States, without prejudice to mandatory consumer protection laws of your country of residence. The courts of {city} have jurisdiction, without prejudice to your right as a consumer to bring a claim in the courts where you live.',
        ],
      },
      {
        title: '15. Contact',
        paragraphs: ['Questions about these Terms: {email}.'],
      },
    ],
  },
  es: {
    title: 'Términos de Uso',
    sections: [
      {
        title: '1. Aceptación',
        paragraphs: [
          'Estos Términos de Uso regulan el uso de la app KEYCON y del teclado KEYCON (juntos, "KEYCON"), ofrecidos por {company}, sociedad registrada en el estado de Florida (EE. UU.), con domicilio en {address}. Al crear una cuenta o usar KEYCON, declaras que leíste y aceptas estos Términos y la Política de Privacidad.',
          'Si usas KEYCON en nombre de una empresa, declaras tener autorización para aceptar estos Términos en su nombre.',
        ],
      },
      {
        title: '2. Qué es KEYCON',
        paragraphs: [
          'KEYCON es una aplicación de apoyo a las ventas formada por una app y un teclado para el celular. Permite organizar productos, archivos, accesos rápidos de mensajes, clientes y citas, y enviar ese contenido en las conversaciones con tus clientes, además de ofrecer corrección ortográfica y sugerencias de palabras.',
          'KEYCON no está afiliado, patrocinado ni aprobado por WhatsApp, Meta ni ninguna otra aplicación de mensajería en la que se use el teclado.',
        ],
      },
      {
        title: '3. Cuenta',
        paragraphs: [
          'Para usar las funciones de ventas necesitas una cuenta con correo y contraseña. Debes tener al menos 18 años, informar datos verdaderos y mantener tu contraseña en secreto. Eres responsable de todo lo que se haga con tu cuenta.',
          'Avísanos a {email} si sospechas de un uso no autorizado de tu cuenta.',
        ],
      },
      {
        title: '4. Uso permitido',
        paragraphs: [
          'Te comprometes a usar KEYCON de forma lícita y según las reglas de las aplicaciones en las que envías mensajes. Está prohibido, entre otros: enviar mensajes masivos o no solicitados (spam); enviar contenido ilegal, engañoso u ofensivo o que viole derechos de terceros; vender productos o servicios prohibidos; intentar acceder a datos de otros usuarios; copiar, descompilar o modificar KEYCON; o usarlo para perjudicar el servicio o a otras personas.',
        ],
      },
      {
        title: '5. Tu contenido',
        paragraphs: [
          'Los productos, textos, fotos, videos, audios, enlaces y demás contenido que registras siguen siendo tuyos. Declaras tener los derechos necesarios sobre ellos y nos concedes una licencia limitada, solo para almacenarlos, procesarlos y mostrarlos en la medida necesaria para prestarte el servicio.',
          'Los archivos del Locker (el área de archivos de la app, del teclado y del sitio locker.keyconapp.com) son privados. Solo pueden abrirlos quienes tú elijas: quien reciba el enlace de un archivo, quien reciba el enlace de una carpeta que dejaste "con el enlace" o "pública", y las personas y equipos con quienes compartas. Eres responsable de lo que compartes.',
          'Las fotos, videos y audios del catálogo de productos y de los accesos rápidos quedan accesibles mediante un enlace público, para que el teclado pueda enviarlos: cualquier persona que tenga el enlace puede abrir el archivo.',
          'Lo que cabe en el Locker depende de tu plan: en el plan gratis, 1 carpeta con hasta 3 archivos, en hasta 5 GB; en Basic, 100 GB; en Plus, 500 GB; en Pro, 1 TB. No hay límite de tamaño por archivo, solo el espacio del plan; las aplicaciones de mensajería tienen sus propios límites. Lo que va a la papelera del Locker queda ahí 30 días (60 en Plus y 90 en Pro) y después se borra para siempre. No uses el Locker para guardar contenido ilegal o que viole derechos de terceros; podemos eliminar ese contenido y suspender la cuenta.',
        ],
      },
      {
        title: '6. Planes y suscripciones',
        paragraphs: [
          'KEYCON tiene un plan gratis y tres planes de pago, por mes o por año: Basic, Plus y Pro. El plan gratis permite 1 carpeta con hasta 3 productos, 1 carpeta con hasta 3 archivos y 1 atajo de cada tipo, sin agenda, clientes (CRM) ni Locker en la computadora. Lo que incluye cada plan y su precio aparecen en la app, en la pantalla de planes, y en la tienda de aplicaciones, en la moneda de tu país.',
          'Las suscripciones se venden y cobran solo a través de las tiendas: la App Store en el iPhone y Google Play en Android. El pago se cobra en tu cuenta de Apple o de Google al confirmar la compra, y la suscripción se renueva automáticamente cada mes o cada año, según lo que elegiste, al mismo precio, hasta que la canceles. Para que no se te cobre el período siguiente, cancela antes de la renovación (en la App Store, al menos 24 horas antes) en la configuración de suscripciones de tu cuenta de Apple o de Google. Borrar la app o la cuenta KEYCON no cancela la suscripción.',
          'Si nunca te suscribiste, puedes probar Plus mensual gratis por 7 días. Si no cancelas antes de que termine la prueba, el cobro mensual empieza solo; si cancelas, la cuenta vuelve al plan gratis. Subir de plan vale de inmediato; bajar de plan vale en la próxima renovación, según las reglas de cada tienda. Los pedidos de reembolso siguen las reglas de Apple y Google, que hacen el cobro. Los cambios de precio siguen las reglas y avisos de cada tienda.',
          'Cuando la suscripción vence o se cancela, la cuenta pasa a funcionar como el plan gratis: no puedes subir archivos más allá de lo que permite, y tus archivos se guardan 30 días. Después, solo se conservan los 3 archivos más antiguos, en una carpeta, y el resto se borra. Si cambias a un plan menor y superas el nuevo límite, tienes 30 días para elegir qué conservar; si no eliges, borramos los archivos más recientes que superan el límite. La app avisa cuántos días faltan.',
        ],
      },
      {
        title: '7. Cuentas de empresa',
        paragraphs: [
          'En los planes Plus y Pro, la cuenta que se suscribe (la "empresa") puede crear el acceso de personas de su equipo (los "dependientes"): hasta 2 en Plus y hasta 5 en Pro. Basic es un plan individual. La empresa indica el nombre y el correo de cada persona, declara tener autorización para hacerlo y es responsable del uso que los dependientes hagan de KEYCON. El acceso se crea con una invitación (un enlace que vale 7 días, una sola vez, en el que la persona crea su propia contraseña) o por la empresa con una contraseña inicial, que la persona cambia en el primer acceso.',
          'El dependiente entra con su propio correo y contraseña, usa los productos y el Locker de la empresa (sin poder cambiarlos) y tiene teclado, productos, atajos, clientes y agenda propios. La empresa puede elegir, uno por uno o todo de una vez, cuáles de sus atajos, citas y clientes ve el equipo; lo que no marque queda privado. La empresa es responsable de tener autorización para mostrar al equipo los datos de sus clientes. El dependiente no ve la suscripción ni lo que quedó privado. Cuando la empresa quita el acceso, deja de ver lo que es de ella y la cuenta sigue como una cuenta común. El dependiente también puede salir del equipo por su cuenta: pierde el acceso al Locker de la empresa y la cuenta sigue como una cuenta común, en el plan gratis, y puede suscribirse a un plan. Si la suscripción de la empresa vence, los dependientes quedan bloqueados, sin que se borre nada, hasta que la empresa renueve o hasta que salgan del equipo.',
        ],
      },
      {
        title: '8. Mensajes y datos de tus clientes',
        paragraphs: [
          'Eres el único responsable de los mensajes que envías a tus clientes y de tener su autorización para contactarlos. Los datos de tus clientes que registras en KEYCON (como nombre, WhatsApp, etiquetas y notas) quedan en tu dispositivo, con una copia privada en la nube vinculada a tu cuenta, y actúas como responsable de esos datos ante la legislación de protección de datos.',
        ],
      },
      {
        title: '9. Servicios de terceros',
        paragraphs: [
          'KEYCON funciona junto con servicios de terceros, como el sistema de tu celular, las aplicaciones de mensajería, los proveedores de nube y las tiendas de aplicaciones. El uso de esos servicios está sujeto a sus propios términos, y no respondemos por sus fallas o cambios.',
        ],
      },
      {
        title: '10. Disponibilidad y cambios',
        paragraphs: [
          'Trabajamos para mantener KEYCON disponible y funcionando bien, pero no garantizamos que esté libre de errores o interrupciones. Podemos cambiar, incluir o quitar funciones en cualquier momento, incluso en versiones de prueba.',
        ],
      },
      {
        title: '11. Limitación de responsabilidad',
        paragraphs: [
          'En la máxima medida permitida por la ley, KEYCON se ofrece "tal cual". No respondemos por pérdidas indirectas, lucro cesante, pérdida de datos guardados solo en tu dispositivo ni por daños causados por el contenido que envías. Nada en estos Términos limita los derechos que la ley otorga al consumidor.',
        ],
      },
      {
        title: '12. Terminación',
        paragraphs: [
          'Puedes dejar de usar KEYCON y eliminar tu cuenta en cualquier momento, en la propia app (Cuenta › Eliminar mi cuenta) o escribiendo a {email}. Podemos suspender o cerrar cuentas que violen estos Términos o la ley.',
        ],
      },
      {
        title: '13. Cambios en estos Términos',
        paragraphs: [
          'Podemos actualizar estos Términos. Si el cambio es relevante, te avisaremos en la app. Seguir usando KEYCON después del aviso significa que aceptas la nueva versión.',
        ],
      },
      {
        title: '14. Ley aplicable y jurisdicción',
        paragraphs: [
          'Estos Términos se rigen por las leyes del Estado de Florida (EE. UU.), sin perjuicio de las normas obligatorias de protección al consumidor de tu país de residencia. Son competentes los tribunales de {city}, sin perjuicio de tu derecho como consumidor a presentar una demanda en los tribunales de tu domicilio.',
        ],
      },
      {
        title: '15. Contacto',
        paragraphs: ['Dudas sobre estos Términos: {email}.'],
      },
    ],
  },
};

// ── Política de Privacidade ─────────────────────────────────────────────

export const PRIVACY: Docs = {
  pt: {
    title: 'Política de Privacidade',
    sections: [
      {
        title: '1. Quem somos',
        paragraphs: [
          'Esta Política explica como {company} ("nós"), empresa registrada no estado da Flórida (EUA), com sede em {address}, trata os dados pessoais de quem usa o aplicativo e o teclado KEYCON, de acordo com a Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018) e, quando aplicável, com outras leis de proteção de dados, como o GDPR europeu e as leis de privacidade dos Estados Unidos.',
        ],
      },
      {
        title: '2. Dados que guardamos na nuvem',
        paragraphs: [
          'Conta: e-mail e senha. A senha é guardada de forma protegida pelo nosso provedor de autenticação; nós não temos acesso a ela.',
          'Perfil: seu nome, nome do negócio, WhatsApp, ramo do negócio, idioma e país onde você vende. Eles aparecem nas suas mensagens prontas e ajustam o app ao seu negócio.',
          'Locker: os arquivos que você envia (fotos, vídeos, áudios, PDFs e documentos), com nome, tipo, tamanho e datas, e a organização deles (pastas, ordem, o que aparece no teclado, estrela e lixeira). A organização fica no nosso banco de dados e sincroniza o app, o teclado e o site locker.keyconapp.com; os arquivos ficam guardados de forma privada no nosso provedor de armazenamento e são abertos por links temporários.',
          'Cópia dos seus dados do app: seus produtos e categorias, atalhos de texto, áudio e link, clientes do CRM (nome, WhatsApp, etiquetas, anotações) e compromissos da agenda. Enquanto você está conectado à sua conta, o app guarda uma cópia desses dados, de forma privada, no nosso provedor de armazenamento. Assim, se você reinstalar o app ou entrar em outro celular, eles voltam automaticamente.',
          'Compartilhamento no Locker: os e-mails das pessoas com quem você compartilha pastas ou arquivos, as equipes que você cria (nome e e-mails dos participantes) e quem pode ver cada pasta. Quem recebe um compartilhamento vê o seu e-mail como dono.',
          'Fotos, vídeos e áudios do catálogo de produtos e dos atalhos: ficam acessíveis por um link público, para que o teclado consiga enviá-los nas conversas.',
          'Assinatura: o seu plano, a loja em que você assinou (App Store ou Google Play), se é teste grátis, as datas de início, renovação e vencimento e o código da compra na loja. Não recebemos dados de cartão ou de pagamento: a cobrança é feita pela Apple ou pela Google.',
          'Conta de empresa: o nome, o e-mail e a equipe das pessoas que a empresa cadastra como dependentes. A empresa vê esses dados; ela não vê os produtos, atalhos, clientes e agenda dos dependentes, que são só de cada um. Se a empresa escolher mostrar atalhos, compromissos ou clientes dela para a equipe, os dependentes veem esses itens, inclusive os dados de clientes que estiverem neles.',
          'Conexão com o Muse, se você conectar: o que você permitiu (criar itens, ver clientes), o seu fuso horário, as datas de conexão e de último uso e as chaves de acesso, guardadas de forma protegida. Quando você manda um arquivo pelo Muse, ele passa por uma área temporária do nosso armazenamento até ir para o lugar que você pediu; o que sobra ali é apagado automaticamente.',
          'Dados técnicos: registros de acesso mantidos pelos nossos provedores (como data, hora e endereço IP), exigidos para segurança e pela lei.',
          'Lista de novidades do site: se você se inscrever, guardamos o seu nome, o seu e-mail, o seu WhatsApp (se você informar), o tipo de celular que você escolheu (iPhone ou Android), o idioma da página e a sua autorização (o texto que você aceitou, com data e hora). Com essa autorização, mandamos novidades e ofertas do KEYCON, incluindo o aviso de lançamento, por e-mail e, se você informou, por WhatsApp. Você pode cancelar quando quiser: pelo link de descadastro no fim de cada e-mail, respondendo SAIR no WhatsApp ou escrevendo para {email}.',
          'Medição de visitas e anúncios no site (pixel da Meta, Google Tag Manager e Google Analytics): só se você aceitar no aviso de cookies do keyconapp.com, o site carrega o pixel da Meta, o Google Analytics e o Google Tag Manager, com as ferramentas de medição e anúncios do Google configuradas nele. Elas registram as páginas que você visita no site, com dados do navegador e do aparelho, o endereço IP e identificadores de cookies, e enviam esses dados à Meta e ao Google. Usamos para medir as visitas e o resultado dos nossos anúncios e para mostrar anúncios a quem visitou o site. A Meta e o Google também tratam esses dados conforme as políticas de privacidade deles. Se você recusar, ou se o seu navegador enviar o sinal Global Privacy Control, essas ferramentas não são carregadas. Você pode mudar a escolha a qualquer momento em "Suas escolhas de privacidade", no rodapé do site. Elas não fazem parte do app nem do teclado.',
        ],
      },
      {
        title: '3. Dados guardados no seu aparelho',
        paragraphs: [
          'Seus produtos e categorias, atalhos de texto, áudio e link, clientes do CRM, compromissos da agenda e as suas preferências ficam guardados no seu celular, compartilhados entre o app e o teclado KEYCON, para funcionar sem internet. A cópia desses dados na nuvem está descrita na seção 2; as preferências (como o tema e a ordem do menu do teclado) ficam só no celular.',
          'No navegador, o Locker web guarda no seu aparelho a sua sessão, o idioma escolhido, uma cópia da organização para abrir sem internet e, se você marcar "Disponível sem internet", cópias desses arquivos. Ao sair da conta no Locker web, apagamos essas cópias. O Locker web não usa cookies de publicidade nem ferramentas de rastreamento.',
        ],
      },
      {
        title: '4. O teclado e o que você digita',
        paragraphs: [
          'O que você digita com o teclado KEYCON é processado somente no seu aparelho, para corrigir palavras e sugerir as próximas. Não guardamos, não registramos e não enviamos o texto que você digita. Em campos de senha, e-mail e link o teclado desliga as sugestões e a correção automática.',
          'Ditado por voz (Android): quando você toca no microfone do teclado, a sua fala é transformada em texto pelo serviço de reconhecimento de voz do próprio Android (em geral, do Google), sem internet quando o idioma está baixado no celular. O KEYCON não grava, não guarda e não recebe o áudio; só o texto reconhecido vai para o campo em que você está escrevendo.',
          'Área de transferência (Android): quando você copia um texto ou uma imagem, o teclado mostra uma prévia na faixa de sugestões para você colar com um toque. O teclado só lê o que foi copiado para mostrar essa prévia e colar; nada disso é guardado nem sai do seu celular. Conteúdo marcado como sensível, como uma senha copiada, aparece escondido.',
        ],
      },
      {
        title: '5. Permissões do celular',
        paragraphs: [
          'Microfone: usado apenas enquanto você grava um atalho de áudio ou usa o ditado por voz do teclado, depois que você autoriza.',
          'Fotos, vídeos e câmera: o KEYCON usa o seletor de arquivos e a câmera do próprio sistema; só recebe o arquivo que você escolher ou capturar.',
          'Internet e vibração: para enviar e receber dados e para a vibração ao reorganizar o menu do teclado.',
        ],
      },
      {
        title: '6. Para que usamos os dados e bases legais',
        paragraphs: [
          'Usamos os dados para criar e manter sua conta, prestar os recursos do KEYCON (inclusive guardar e sincronizar o Locker entre o app, o teclado e o site, e os compartilhamentos que você fizer), enviar seus arquivos nas conversas, dar suporte, garantir a segurança e cumprir obrigações legais. As bases legais são a execução do contrato com você, o cumprimento de obrigação legal, o nosso legítimo interesse em manter o serviço seguro e, para o microfone e a conexão com o Muse, o seu consentimento.',
        ],
      },
      {
        title: '7. Com quem compartilhamos',
        paragraphs: [
          'Com provedores que nos ajudam a prestar o serviço: banco de dados, autenticação e armazenamento (Supabase), armazenamento dos arquivos do Locker e da cópia dos dados do app (Cloudflare) e hospedagem do site. Eles só podem usar os dados para prestar esses serviços. Se você aceitar os cookies de medição no site, os dados de visita descritos na seção 2 também vão para a Meta e o Google, para medir e direcionar os nossos anúncios. Também podemos compartilhar dados quando a lei ou uma ordem judicial exigir. Nós não vendemos seus dados.',
          'Assinaturas: a Apple (App Store) e a Google (Google Play) fazem a cobrança e seguem as próprias políticas de privacidade. Usamos a RevenueCat, Inc. (EUA) para confirmar as compras com as lojas e saber se a assinatura está ativa; ela recebe o código da sua conta KEYCON e os dados da compra, nunca dados de cartão.',
          'Com quem você escolher, no Locker: as pessoas e equipes com quem você compartilha e quem recebe os links que você envia.',
          'Muse, se você conectar: o Muse é o assistente da Meta. Só depois que você permite, ele pode consultar o KEYCON para fazer o que você pede, e recebe para isso: o seu plano e a quantidade de itens; os nomes, os tipos e as pastas dos arquivos do Locker (não o conteúdo deles); os seus produtos (nome, preço, descrição e link); os títulos dos atalhos; e os seus compromissos (título, data, hora e lembrete, como você escreveu). Ele só recebe os dados dos seus clientes (nome, telefone, etapa, etiquetas e anotações, também nos compromissos) se você permitir isso ao conectar; sem essa permissão, ele ainda pode cadastrar um cliente novo que você pedir. Se a sua conta faz parte de uma empresa, isso inclui o que a empresa compartilha com você.',
          'As mensagens, os áudios, as fotos e os arquivos que você manda ao Muse, e o que ele recebe do KEYCON, são tratados pela Meta conforme as políticas de privacidade dela. Você pode desconectar o Muse a qualquer momento na tela inicial do app: ele perde o acesso ao seu KEYCON na hora, mas o que a Meta já recebeu continua sujeito às políticas dela.',
          'Esses provedores podem manter servidores fora do Brasil. Nesses casos, adotamos as garantias previstas na LGPD para a transferência internacional.',
        ],
      },
      {
        title: '8. Por quanto tempo guardamos',
        paragraphs: [
          'Guardamos os dados da conta, do perfil, a cópia dos dados do app, o Locker e os arquivos enviados enquanto sua conta existir. O que você manda para a lixeira do Locker é apagado para sempre depois de 30 dias (ou antes, se você esvaziar a lixeira). Se você pedir a exclusão da conta, apagamos esses dados, inclusive os arquivos do Locker e a cópia dos dados do app, em até 30 dias, exceto o que a lei nos obrigar a manter (por exemplo, registros de acesso, por 6 meses). Os dados guardados no aparelho permanecem até você apagá-los, criar outra conta no mesmo aparelho ou desinstalar o app.',
          'Quando a assinatura vence ou o plano diminui e a conta passa do limite, os arquivos do Locker ficam guardados por 30 dias e depois os que passam do limite são apagados, como explicam os Termos de Uso. Os dados da assinatura ficam guardados enquanto a conta existir, para registro das compras.',
          'O registro da conexão com o Muse é apagado quando você desconecta ou quando a conta é excluída.',
          'Os dados da lista de novidades ficam guardados enquanto a sua autorização valer. Quando você cancela, paramos de mandar mensagens e apagamos o seu nome, o seu WhatsApp e o seu e-mail da lista em até 30 dias (guardamos só o registro de que você cancelou, para não mandar de novo). Você também pode pedir a remoção pelo e-mail {email}.',
        ],
      },
      {
        title: '9. Segurança',
        paragraphs: [
          'Os dados viajam com conexão criptografada e cada conta só acessa os próprios dados na nuvem, além do que outras pessoas compartilharem com ela. Os arquivos do Locker são privados e abertos por links que vencem; só ficam abertos a quem tiver o link os arquivos que você compartilha e as pastas que você deixa "com o link" ou "públicas". As fotos, vídeos e áudios do catálogo e dos atalhos podem ser abertos por quem tiver o link. Nenhum sistema é 100% seguro; se ocorrer um incidente relevante, avisaremos você e as autoridades, como manda a lei.',
        ],
      },
      {
        title: '10. Seus direitos',
        paragraphs: [
          'Você pode pedir a confirmação de que tratamos seus dados, o acesso, a correção, a anonimização, a portabilidade, a exclusão, informações sobre compartilhamento e a revogação do consentimento, além de se opor a tratamentos. Os cookies de medição do site podem ser recusados ou retirados a qualquer momento em "Suas escolhas de privacidade", no rodapé do keyconapp.com, e respeitamos o sinal Global Privacy Control do navegador. Seu nome, negócio e WhatsApp podem ser corrigidos no próprio app, em Conta. Para os demais pedidos, escreva para {email}. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD) ou à autoridade do seu país.',
        ],
      },
      {
        title: '11. Dados dos seus clientes',
        paragraphs: [
          'Os dados dos seus clientes que você registra no CRM ficam no seu aparelho, com uma cópia privada na nuvem ligada à sua conta, e são de sua responsabilidade como controlador. Nós os tratamos só para guardar essa cópia, devolvê-la a você e, se você permitir, mostrá-los à sua equipe ou ao Muse. Use-os apenas para atender esses clientes e com a autorização deles.',
        ],
      },
      {
        title: '12. Crianças',
        paragraphs: ['O KEYCON é destinado a maiores de 18 anos e não coleta intencionalmente dados de crianças ou adolescentes.'],
      },
      {
        title: '13. Alterações desta Política',
        paragraphs: ['Podemos atualizar esta Política. Quando a mudança for relevante, avisaremos no app. A data da última atualização aparece no topo.'],
      },
      {
        title: '14. Contato e encarregado de dados',
        paragraphs: ['Para falar sobre privacidade ou com o nosso encarregado pelo tratamento de dados pessoais: {email}.'],
      },
    ],
  },
  en: {
    title: 'Privacy Policy',
    sections: [
      {
        title: '1. Who we are',
        paragraphs: [
          'This Policy explains how {company} ("we"), a Florida profit corporation located at {address}, handles the personal data of people who use the KEYCON app and keyboard, in accordance with Brazil\'s General Data Protection Law (LGPD) and, where applicable, other data protection laws such as the EU GDPR and U.S. state privacy laws.',
        ],
      },
      {
        title: '2. Data we store in the cloud',
        paragraphs: [
          'Account: email and password. The password is stored securely by our authentication provider; we do not have access to it.',
          'Profile: your name, business name, WhatsApp, line of business, language and the country where you sell. They appear in your ready-made messages and tailor the app to your business.',
          'Locker: the files you upload (photos, videos, audios, PDFs and documents), with name, type, size and dates, and how they are organized (folders, order, what shows on the keyboard, stars and trash). The organization is kept in our database and syncs the app, the keyboard and the locker.keyconapp.com website; the files are stored privately with our storage provider and opened through temporary links.',
          'Copy of your app data: your products and categories, text, audio and link shortcuts, CRM clients (name, WhatsApp, tags, notes) and calendar appointments. While you are signed in, the app keeps a private copy of this data with our storage provider, so if you reinstall the app or sign in on another phone, it comes back automatically.',
          'Locker sharing: the email addresses of people you share folders or files with, the teams you create (name and members\' emails) and who can see each folder. People who receive a share see your email as the owner.',
          'Photos, videos and audios in your product catalog and shortcuts: available through a public link so the keyboard can send them in your chats.',
          'Subscription: your plan, the store where you subscribed (App Store or Google Play), whether it\'s a free trial, the start, renewal and expiration dates, and the store\'s purchase ID. We don\'t receive card or payment details: billing is handled by Apple or Google.',
          'Company account: the name, email and team of the people the company adds as dependents. The company can see this data; it can\'t see dependents\' products, shortcuts, clients and calendar, which belong to each person only. If the company chooses to show its own shortcuts, appointments or clients to the team, dependents see those items, including any client data in them.',
          'Muse connection, if you connect it: what you allowed (create items, see clients), your time zone, the connection and last-use dates and the access keys, stored in protected form. When you send a file through Muse, it passes through a temporary area of our storage until it goes where you asked; anything left there is deleted automatically.',
          'Technical data: access logs kept by our providers (such as date, time and IP address), required for security and by law.',
          'Website news list: if you sign up, we keep your name, your email, your WhatsApp number (if you provide it), the type of phone you chose (iPhone or Android), the language of the page and your consent (the text you accepted, with date and time). With that consent, we send news and offers about KEYCON, including the launch notice, by email and, if you provided it, by WhatsApp. You can unsubscribe at any time: through the unsubscribe link at the end of every email, by replying STOP on WhatsApp or by writing to {email}.',
          'Website visit and ad measurement (Meta Pixel, Google Tag Manager and Google Analytics): only if you accept it in the cookie notice on keyconapp.com, the website loads the Meta Pixel, Google Analytics and Google Tag Manager, with the Google measurement and advertising tools set up in it. They record the pages you visit on the website, along with browser and device information, your IP address and cookie identifiers, and send this data to Meta and Google. We use them to measure visits and the results of our ads and to show ads to people who visited the website. Meta and Google also process this data under their own privacy policies. If you decline, or if your browser sends a Global Privacy Control signal, these tools are not loaded. You can change your choice at any time under "Your Privacy Choices" at the bottom of the website. They are not part of the app or the keyboard.',
        ],
      },
      {
        title: '3. Data stored on your device',
        paragraphs: [
          'Your products and categories, text, audio and link shortcuts, CRM clients, calendar appointments and your preferences are stored on your phone and shared between the KEYCON app and keyboard, so they work offline. The cloud copy of this data is described in section 2; preferences (such as the theme and the keyboard menu order) stay only on your phone.',
          'In the browser, the Locker website keeps on your device your session, the language you chose, a copy of your Locker organization to open offline and, if you mark files as "Available offline", copies of those files. When you sign out of the Locker website, we delete these copies. The Locker website does not use advertising cookies or tracking tools.',
        ],
      },
      {
        title: '4. The keyboard and what you type',
        paragraphs: [
          'What you type with the KEYCON keyboard is processed only on your device, to correct words and suggest the next ones. We do not store, log or send the text you type. In password, email and link fields the keyboard turns off suggestions and autocorrect.',
          'Voice typing (Android): when you tap the keyboard microphone, your speech is turned into text by Android\'s own speech recognition service (usually Google\'s), offline when the language is downloaded on your phone. KEYCON does not record, store or receive the audio; only the recognized text goes into the field you are typing in.',
          'Clipboard (Android): when you copy text or an image, the keyboard shows a preview in the suggestion strip so you can paste it with one tap. The keyboard reads what you copied only to show this preview and paste it; none of it is stored or leaves your phone. Content marked as sensitive, such as a copied password, is hidden.',
        ],
      },
      {
        title: '5. Phone permissions',
        paragraphs: [
          'Microphone: used only while you record an audio shortcut or use the keyboard voice typing, after you allow it.',
          'Photos, videos and camera: KEYCON uses the system\'s own file picker and camera; it only receives the file you choose or capture.',
          'Internet and vibration: to send and receive data and for the vibration when you rearrange the keyboard menu.',
        ],
      },
      {
        title: '6. How we use data and legal bases',
        paragraphs: [
          'We use data to create and maintain your account, provide KEYCON\'s features (including storing and syncing your Locker across the app, keyboard and website, and the shares you make), send your files in chats, offer support, keep the service secure and meet legal obligations. The legal bases are performance of our contract with you, compliance with legal obligations, our legitimate interest in keeping the service secure and, for the microphone and the Muse connection, your consent.',
        ],
      },
      {
        title: '7. Who we share data with',
        paragraphs: [
          'With providers that help us run the service: database, authentication and storage (Supabase), storage of Locker files and of the copy of your app data (Cloudflare) and website hosting. They may use the data only to provide those services. If you accept the measurement cookies on the website, the visit data described in section 2 also goes to Meta and Google, to measure and target our ads. We may also share data when required by law or court order. We do not sell your data.',
          'Subscriptions: Apple (App Store) and Google (Google Play) handle billing and follow their own privacy policies. We use RevenueCat, Inc. (USA) to verify purchases with the stores and know whether a subscription is active; it receives your KEYCON account ID and purchase details, never card details.',
          'With whoever you choose in the Locker: the people and teams you share with and the people who receive the links you send.',
          'Muse, if you connect it: Muse is Meta\'s assistant. Only after you allow it can it look things up in KEYCON to do what you ask, and for that it receives: your plan and how many items you have; the names, types and folders of your Locker files (not their contents); your products (name, price, description and link); the titles of your shortcuts; and your events (title, date, time and reminder, as you wrote them). It receives your clients\' data (name, phone, stage, tags and notes, including in events) only if you allow that when you connect; without that permission, it can still add a new client you ask for. If your account is part of a company, this includes what the company shares with you.',
          'The messages, audio, photos and files you send to Muse, and what it receives from KEYCON, are handled by Meta under its own privacy policies. You can disconnect Muse at any time on the app\'s home screen: it loses access to your KEYCON right away, but what Meta has already received remains subject to its policies.',
          'These providers may keep servers outside Brazil. In those cases we apply the safeguards required by the LGPD for international transfers.',
        ],
      },
      {
        title: '8. How long we keep data',
        paragraphs: [
          'We keep account and profile data, the copy of your app data, your Locker and uploaded files while your account exists. Items you move to the Locker trash are deleted forever after 30 days (or sooner, if you empty the trash). If you ask us to delete your account, we delete this data, including your Locker files and the copy of your app data, within 30 days, except what the law requires us to keep (for example, access logs, for 6 months). Data stored on your device remains until you delete it, create another account on the same device or uninstall the app.',
          'When a subscription expires or a plan is reduced and the account goes over the limit, Locker files are kept for 30 days and then the files over the limit are deleted, as described in the Terms of Use. Subscription data is kept while the account exists, as a record of purchases.',
          'The record of the Muse connection is deleted when you disconnect it or when the account is deleted.',
          'News list data is kept while your consent is valid. When you unsubscribe, we stop sending messages and delete your name, WhatsApp number and email from the list within 30 days (we keep only a record that you unsubscribed, so we do not contact you again). You can also ask for removal by writing to {email}.',
        ],
      },
      {
        title: '9. Security',
        paragraphs: [
          'Data travels over encrypted connections and each account can only access its own data in the cloud, plus what other people share with it. Locker files are private and opened through links that expire; only the files you share and the folders you set as "with the link" or "public" are open to whoever has the link. Photos, videos and audios in your catalog and shortcuts can be opened by anyone who has the link. No system is 100% secure; if a significant incident occurs, we will notify you and the authorities as required by law.',
        ],
      },
      {
        title: '10. Your rights',
        paragraphs: [
          'You can ask us to confirm that we process your data and request access, correction, anonymization, portability, deletion, information about sharing and withdrawal of consent, and you can object to processing. California residents may also request to know and delete personal information; we do not sell personal information. If you accept the measurement cookies on our website, the Meta Pixel, Google Analytics and Google Tag Manager share your website activity with Meta and Google, which California law may treat as "sharing" for cross-context behavioral advertising; you can opt out at any time under "Your Privacy Choices" at the bottom of keyconapp.com, and we honor Global Privacy Control signals. Your name, business and WhatsApp can be corrected in the app under Account. For other requests, write to {email}. You may also complain to Brazil\'s National Data Protection Authority (ANPD) or to the authority in your country.',
        ],
      },
      {
        title: '11. Your clients\' data',
        paragraphs: [
          'Your clients\' data that you record in the CRM stays on your device, with a private cloud copy tied to your account, and is your responsibility as controller. We process it only to keep that copy, return it to you and, if you allow it, show it to your team or to Muse. Use it only to serve those clients and with their permission.',
        ],
      },
      {
        title: '12. Children',
        paragraphs: ['KEYCON is intended for people aged 18 and over and does not knowingly collect data from children or teenagers.'],
      },
      {
        title: '13. Changes to this Policy',
        paragraphs: ['We may update this Policy. If a change is significant, we will let you know in the app. The date of the last update appears at the top.'],
      },
      {
        title: '14. Contact and data protection officer',
        paragraphs: ['To talk about privacy or reach our data protection officer: {email}.'],
      },
    ],
  },
  es: {
    title: 'Política de Privacidad',
    sections: [
      {
        title: '1. Quiénes somos',
        paragraphs: [
          'Esta Política explica cómo {company} ("nosotros"), sociedad registrada en el estado de Florida (EE. UU.), con domicilio en {address}, trata los datos personales de quienes usan la app y el teclado KEYCON, de acuerdo con la Ley General de Protección de Datos de Brasil (LGPD) y, cuando corresponda, con otras leyes de protección de datos, como el RGPD europeo y las leyes de privacidad de tu país.',
        ],
      },
      {
        title: '2. Datos que guardamos en la nube',
        paragraphs: [
          'Cuenta: correo y contraseña. La contraseña la guarda de forma protegida nuestro proveedor de autenticación; no tenemos acceso a ella.',
          'Perfil: tu nombre, nombre del negocio, WhatsApp, rubro, idioma y país donde vendes. Aparecen en tus mensajes listos y adaptan la app a tu negocio.',
          'Locker: los archivos que subes (fotos, videos, audios, PDF y documentos), con nombre, tipo, tamaño y fechas, y su organización (carpetas, orden, lo que aparece en el teclado, destacados y papelera). La organización se guarda en nuestra base de datos y sincroniza la app, el teclado y el sitio locker.keyconapp.com; los archivos se guardan de forma privada en nuestro proveedor de almacenamiento y se abren mediante enlaces temporales.',
          'Copia de tus datos de la app: tus productos y categorías, accesos rápidos de texto, audio y enlace, clientes del CRM (nombre, WhatsApp, etiquetas, notas) y citas de la agenda. Mientras tienes la sesión iniciada, la app guarda una copia privada de estos datos en nuestro proveedor de almacenamiento. Así, si reinstalas la app o entras en otro celular, vuelven automáticamente.',
          'Compartir en el Locker: los correos de las personas con quienes compartes carpetas o archivos, los equipos que creas (nombre y correos de los miembros) y quién puede ver cada carpeta. Quien recibe algo compartido ve tu correo como dueño.',
          'Fotos, videos y audios del catálogo de productos y de los accesos rápidos: quedan accesibles mediante un enlace público para que el teclado pueda enviarlos en las conversaciones.',
          'Suscripción: tu plan, la tienda en la que te suscribiste (App Store o Google Play), si es prueba gratis, las fechas de inicio, renovación y vencimiento y el código de la compra en la tienda. No recibimos datos de tarjeta ni de pago: el cobro lo hacen Apple o Google.',
          'Cuenta de empresa: el nombre, el correo y el equipo de las personas que la empresa registra como dependientes. La empresa ve esos datos; no ve los productos, atajos, clientes ni la agenda de los dependientes, que son solo de cada uno. Si la empresa elige mostrar al equipo sus atajos, citas o clientes, los dependientes ven esos elementos, incluidos los datos de clientes que contengan.',
          'Conexión con Muse, si lo conectas: lo que permitiste (crear elementos, ver clientes), tu zona horaria, las fechas de conexión y de último uso y las claves de acceso, guardadas de forma protegida. Cuando envías un archivo por Muse, pasa por un área temporal de nuestro almacenamiento hasta ir al lugar que pediste; lo que queda allí se borra automáticamente.',
          'Datos técnicos: registros de acceso que mantienen nuestros proveedores (como fecha, hora y dirección IP), exigidos por seguridad y por la ley.',
          'Lista de novedades del sitio: si te inscribes, guardamos tu nombre, tu correo, tu WhatsApp (si lo indicas), el tipo de celular que elegiste (iPhone o Android), el idioma de la página y tu autorización (el texto que aceptaste, con fecha y hora). Con esa autorización, enviamos novedades y ofertas de KEYCON, incluido el aviso de lanzamiento, por correo y, si lo indicaste, por WhatsApp. Puedes darte de baja cuando quieras: con el enlace al final de cada correo, respondiendo BAJA en WhatsApp o escribiendo a {email}.',
          'Medición de visitas y anuncios en el sitio (píxel de Meta, Google Tag Manager y Google Analytics): solo si lo aceptas en el aviso de cookies de keyconapp.com, el sitio carga el píxel de Meta, Google Analytics y Google Tag Manager, con las herramientas de medición y anuncios de Google configuradas en él. Registran las páginas que visitas en el sitio, junto con datos del navegador y del dispositivo, tu dirección IP e identificadores de cookies, y envían esos datos a Meta y a Google. Las usamos para medir las visitas y el resultado de nuestros anuncios y para mostrar anuncios a quienes visitaron el sitio. Meta y Google también tratan estos datos según sus propias políticas de privacidad. Si lo rechazas, o si tu navegador envía la señal Global Privacy Control, estas herramientas no se cargan. Puedes cambiar tu elección en cualquier momento en "Tus opciones de privacidad", al pie del sitio. No forman parte de la app ni del teclado.',
        ],
      },
      {
        title: '3. Datos guardados en tu dispositivo',
        paragraphs: [
          'Tus productos y categorías, accesos rápidos de texto, audio y enlace, clientes del CRM, citas de la agenda y tus preferencias se guardan en tu celular y se comparten entre la app y el teclado KEYCON, para funcionar sin conexión. La copia de estos datos en la nube se describe en la sección 2; las preferencias (como el tema y el orden del menú del teclado) quedan solo en el celular.',
          'En el navegador, el Locker web guarda en tu dispositivo tu sesión, el idioma elegido, una copia de la organización para abrir sin conexión y, si marcas archivos como "Disponible sin conexión", copias de esos archivos. Al cerrar sesión en el Locker web, borramos esas copias. El Locker web no usa cookies de publicidad ni herramientas de rastreo.',
        ],
      },
      {
        title: '4. El teclado y lo que escribes',
        paragraphs: [
          'Lo que escribes con el teclado KEYCON se procesa solo en tu dispositivo, para corregir palabras y sugerir las siguientes. No guardamos, no registramos y no enviamos el texto que escribes. En campos de contraseña, correo y enlace el teclado desactiva las sugerencias y la corrección automática.',
          'Dictado por voz (Android): cuando tocas el micrófono del teclado, tu voz se convierte en texto con el servicio de reconocimiento de voz del propio Android (en general, de Google), sin internet cuando el idioma está descargado en el celular. KEYCON no graba, no guarda ni recibe el audio; solo el texto reconocido va al campo en el que estás escribiendo.',
          'Portapapeles (Android): cuando copias un texto o una imagen, el teclado muestra una vista previa en la franja de sugerencias para que la pegues con un toque. El teclado solo lee lo que copiaste para mostrar esa vista previa y pegarlo; nada de eso se guarda ni sale de tu celular. El contenido marcado como sensible, como una contraseña copiada, aparece oculto.',
        ],
      },
      {
        title: '5. Permisos del celular',
        paragraphs: [
          'Micrófono: se usa solo mientras grabas un acceso rápido de audio o usas el dictado por voz del teclado, después de que lo autorices.',
          'Fotos, videos y cámara: KEYCON usa el selector de archivos y la cámara del propio sistema; solo recibe el archivo que elijas o captures.',
          'Internet y vibración: para enviar y recibir datos y para la vibración al reorganizar el menú del teclado.',
        ],
      },
      {
        title: '6. Para qué usamos los datos y bases legales',
        paragraphs: [
          'Usamos los datos para crear y mantener tu cuenta, prestar las funciones de KEYCON (incluido guardar y sincronizar el Locker entre la app, el teclado y el sitio, y lo que compartas), enviar tus archivos en las conversaciones, dar soporte, mantener la seguridad y cumplir obligaciones legales. Las bases legales son la ejecución del contrato contigo, el cumplimiento de obligaciones legales, nuestro interés legítimo en mantener el servicio seguro y, para el micrófono y la conexión con Muse, tu consentimiento.',
        ],
      },
      {
        title: '7. Con quién compartimos',
        paragraphs: [
          'Con proveedores que nos ayudan a prestar el servicio: base de datos, autenticación y almacenamiento (Supabase), almacenamiento de los archivos del Locker y de la copia de los datos de la app (Cloudflare) y alojamiento del sitio. Solo pueden usar los datos para prestar esos servicios. Si aceptas las cookies de medición en el sitio, los datos de visita descritos en la sección 2 también van a Meta y a Google, para medir y dirigir nuestros anuncios. También podemos compartir datos cuando lo exija la ley o una orden judicial. No vendemos tus datos.',
          'Suscripciones: Apple (App Store) y Google (Google Play) hacen el cobro y siguen sus propias políticas de privacidad. Usamos RevenueCat, Inc. (EE. UU.) para confirmar las compras con las tiendas y saber si la suscripción está activa; recibe el código de tu cuenta KEYCON y los datos de la compra, nunca datos de tarjeta.',
          'Con quien tú elijas en el Locker: las personas y equipos con quienes compartes y quienes reciben los enlaces que envías.',
          'Muse, si lo conectas: Muse es el asistente de Meta. Solo después de que lo permites puede consultar KEYCON para hacer lo que pides, y para eso recibe: tu plan y la cantidad de elementos; los nombres, los tipos y las carpetas de los archivos del Locker (no su contenido); tus productos (nombre, precio, descripción y enlace); los títulos de los accesos rápidos; y tus citas (título, fecha, hora y recordatorio, como las escribiste). Solo recibe los datos de tus clientes (nombre, teléfono, etapa, etiquetas y notas, también en las citas) si lo permites al conectar; sin ese permiso, aún puede registrar un cliente nuevo que le pidas. Si tu cuenta forma parte de una empresa, esto incluye lo que la empresa comparte contigo.',
          'Los mensajes, audios, fotos y archivos que envías a Muse, y lo que recibe de KEYCON, los trata Meta según sus propias políticas de privacidad. Puedes desconectar Muse en cualquier momento en la pantalla de inicio de la app: pierde el acceso a tu KEYCON al instante, pero lo que Meta ya recibió sigue sujeto a sus políticas.',
          'Estos proveedores pueden tener servidores fuera de Brasil. En esos casos, aplicamos las garantías que exige la LGPD para la transferencia internacional.',
        ],
      },
      {
        title: '8. Cuánto tiempo guardamos los datos',
        paragraphs: [
          'Guardamos los datos de la cuenta, del perfil, la copia de los datos de la app, el Locker y los archivos subidos mientras exista tu cuenta. Lo que mandas a la papelera del Locker se elimina para siempre después de 30 días (o antes, si vacías la papelera). Si pides la eliminación de la cuenta, borramos estos datos, incluidos los archivos del Locker y la copia de los datos de la app, en un plazo de 30 días, salvo lo que la ley nos obligue a conservar (por ejemplo, registros de acceso, por 6 meses). Los datos guardados en el dispositivo permanecen hasta que los borres, crees otra cuenta en el mismo dispositivo o desinstales la app.',
          'Cuando la suscripción vence o el plan baja y la cuenta supera el límite, los archivos del Locker se guardan 30 días y después se borran los que superan el límite, como explican los Términos de Uso. Los datos de la suscripción se guardan mientras exista la cuenta, como registro de las compras.',
          'El registro de la conexión con Muse se borra cuando lo desconectas o cuando se elimina la cuenta.',
          'Los datos de la lista de novedades se guardan mientras tu autorización siga vigente. Cuando te das de baja, dejamos de enviar mensajes y borramos tu nombre, tu WhatsApp y tu correo de la lista en un plazo de 30 días (guardamos solo el registro de que te diste de baja, para no volver a escribirte). También puedes pedir que los borremos escribiendo a {email}.',
        ],
      },
      {
        title: '9. Seguridad',
        paragraphs: [
          'Los datos viajan con conexión cifrada y cada cuenta solo accede a sus propios datos en la nube, además de lo que otras personas compartan con ella. Los archivos del Locker son privados y se abren con enlaces que vencen; solo quedan abiertos a quien tenga el enlace los archivos que compartes y las carpetas que dejas "con el enlace" o "públicas". Las fotos, videos y audios del catálogo y de los accesos rápidos pueden abrirlos quienes tengan el enlace. Ningún sistema es 100% seguro; si ocurre un incidente relevante, te avisaremos a ti y a las autoridades, como exige la ley.',
        ],
      },
      {
        title: '10. Tus derechos',
        paragraphs: [
          'Puedes pedir la confirmación de que tratamos tus datos, el acceso, la corrección, la anonimización, la portabilidad, la eliminación, información sobre el uso compartido y la revocación del consentimiento, además de oponerte a tratamientos. Las cookies de medición del sitio pueden rechazarse o retirarse en cualquier momento en "Tus opciones de privacidad", al pie de keyconapp.com, y respetamos la señal Global Privacy Control del navegador. Tu nombre, negocio y WhatsApp pueden corregirse en la propia app, en Cuenta. Para los demás pedidos, escribe a {email}. También puedes presentar un reclamo ante la Autoridad Nacional de Protección de Datos de Brasil (ANPD) o ante la autoridad de tu país.',
        ],
      },
      {
        title: '11. Datos de tus clientes',
        paragraphs: [
          'Los datos de tus clientes que registras en el CRM quedan en tu dispositivo, con una copia privada en la nube vinculada a tu cuenta, y son tu responsabilidad como responsable del tratamiento. Los tratamos solo para guardar esa copia, devolvértela y, si lo permites, mostrarlos a tu equipo o a Muse. Úsalos solo para atender a esos clientes y con su autorización.',
        ],
      },
      {
        title: '12. Menores de edad',
        paragraphs: ['KEYCON está destinado a mayores de 18 años y no recopila intencionalmente datos de niños o adolescentes.'],
      },
      {
        title: '13. Cambios en esta Política',
        paragraphs: ['Podemos actualizar esta Política. Si el cambio es relevante, te avisaremos en la app. La fecha de la última actualización aparece arriba.'],
      },
      {
        title: '14. Contacto y delegado de protección de datos',
        paragraphs: ['Para hablar sobre privacidad o contactar a nuestro delegado de protección de datos: {email}.'],
      },
    ],
  },
};
