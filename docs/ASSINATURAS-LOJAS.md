# Assinaturas: configurar Google Play, App Store e RevenueCat

Roteiro da tarefa 10. Siga na ordem. Os nomes e códigos abaixo são os que o app e o
servidor esperam: copie exatamente.

**Preços de 25/12/2026** (decisão do dono: mensal mais baixo e anual com 33% de desconto).

| Plano | Mensal (código · preço) | Anual (código · preço) | Nível de acesso (RevenueCat) |
| --- | --- | --- | --- |
| Basic | `keycon_basic_monthly` · US$ 14,99 | `keycon_basic_annual` · US$ 119,99 | `basic` |
| Plus | `keycon_plus_monthly` · US$ 29,99, com 7 dias grátis para quem nunca assinou | `keycon_plus_annual` · US$ 239,99 | `plus` |
| Pro | `keycon_pro_monthly` · US$ 59,99 | `keycon_pro_annual` · US$ 479,99 | `pro` |

**O que falta fazer nas lojas** (os mensais já existem, com o preço antigo). Faça **antes** de
publicar o app novo, para o app e a loja mostrarem o mesmo valor:

1. **Google Play:** nos 3 mensais, plano básico `monthly` → mudar o preço (US$ 14,99 / 29,99 /
   59,99) e **Atualizar preços** nos outros países. Criar 3 assinaturas novas, com os códigos
   `_annual`, cada uma com o plano básico `annual`: renovação automática, período **1 ano**.
2. **App Store:** mudar o preço dos 3 mensais. No **mesmo grupo** (`KEYCON Plans`), criar as 3
   anuais com duração **1 ano**. Níveis: Pro mensal e Pro anual no nível 1, Plus (os dois) no 2 e
   Basic (os dois) no 3.
3. **RevenueCat:** importar os 3 produtos novos de cada loja, ligar cada um ao nível de acesso do
   plano (`basic`, `plus`, `pro`) e pôr na offering `default` mais 3 pacotes: `basic_annual`,
   `plus_annual` e `pro_annual`.
4. Teste grátis: continua só no Plus **mensal**. O cupom MAGNETICO continua no Pro mensal.
5. Quem já assina: antes de baixar o preço, conferir em cada loja se a mudança vale também para
   os assinantes atuais.

Antes de começar:

- Google: perfil de pagamentos e conta de serviço `revenuecat@keycon.iam.gserviceaccount.com`
  (com a chave JSON) prontos.
- Apple: contrato **Paid Apps** aceito, com banco e impostos (W-9) aprovados.
- Um AAB com a cobrança (versão com o RevenueCat) enviado ao **teste interno** da Google: sem
  ele, a Google não libera "Assinaturas".

---

## 1. Google Play: as 3 assinaturas

Play Console → app KEYCON → **Monetizar com o Google Play** → **Produtos** → **Assinaturas** →
**Criar assinatura**. Para cada plano:

1. **ID do produto:** o código da tabela (ex.: `keycon_basic_monthly`). Não muda depois.
2. **Nome:** `KEYCON Basic` (Plus, Pro). → **Criar**.
3. **Detalhes da assinatura:** nome e benefícios em inglês, português e espanhol (ex.: "100 GB
   in the Locker", "Calendar and clients").
4. **Adicionar plano básico:**
   - ID do plano básico: `monthly`;
   - tipo: **Renovação automática**, período de faturamento **1 mês**;
   - **Período de carência:** 7 dias; **Suspensão da conta:** 30 dias (o padrão);
   - **Preços:** US$ 14,99 (29,99 / 59,99) nos Estados Unidos e **Atualizar preços** para a
     Google converter para os outros países;
   - **Salvar** e **Ativar**.
5. Só no **Plus**: no plano básico `monthly` → **Adicionar oferta**:
   - ID da oferta: `trial7`;
   - qualificação: **Aquisição de novos clientes** → "Nunca teve nenhuma assinatura";
   - fase: **Teste sem custo financeiro**, duração **7 dias**;
   - **Salvar** e **Ativar**.

### Campos de "Editar detalhes da assinatura" (Google Play)

Idioma padrão: inglês (en-US). Espanhol e português entram em **Gerenciar traduções**.
Benefícios: até 4, com no máximo 40 caracteres cada.

| Campo | Basic | Plus | Pro |
| --- | --- | --- | --- |
| Nome | KEYCON Basic | KEYCON Plus | KEYCON Pro |
| Benefício 1 | 100 GB Locker storage | 500 GB Locker storage | 1 TB Locker storage |
| Benefício 2 | Unlimited products and shortcuts | 1 team: main account + 2 people | 1 team: main account + 5 people |
| Benefício 3 | Calendar and clients (CRM) | Shareable folder links | Priority support |
| Benefício 4 | Individual plan for 1 person | Everything in Basic | Everything in Plus |
| Descrição (interna) | Monthly KEYCON Basic plan: 100 GB in the Locker, unlimited products and shortcuts, calendar and clients (CRM). | Monthly KEYCON Plus plan: 500 GB in the Locker, 1 team (main account + 2 people), shareable folder links. 7-day free trial for new subscribers. | Monthly KEYCON Pro plan: 1 TB in the Locker, 1 team with up to 5 people, priority support. |

Traduções dos benefícios:

| Plano | Espanhol (es-US) | Português (pt-BR) |
| --- | --- | --- |
| Basic | 100 GB de almacenamiento en el Locker · Productos y atajos ilimitados · Calendario y clientes (CRM) · Plan individual para 1 persona | 100 GB de armazenamento no Locker · Produtos e atalhos ilimitados · Agenda e clientes (CRM) · Plano individual para 1 pessoa |
| Plus | 500 GB de almacenamiento en el Locker · 1 equipo: cuenta principal + 2 personas · Enlaces de carpetas para compartir · Todo lo de Basic | 500 GB de armazenamento no Locker · 1 equipe: conta principal + 2 pessoas · Links de pastas para compartilhar · Tudo do Basic |
| Pro | 1 TB de almacenamiento en el Locker · 1 equipo de hasta 5 personas · Soporte prioritario · Todo lo de Plus | 1 TB de armazenamento no Locker · 1 equipe com até 5 pessoas · Suporte prioritário · Tudo do Plus |

Nos planos anuais, os mesmos textos, trocando "Monthly/Mensal/Mensual" por "Annual/Anual/Anual".

Traduções da descrição:

| Plano | Espanhol (es-US) | Português (pt-BR) |
| --- | --- | --- |
| Basic | Plan mensual KEYCON Basic: 100 GB en el Locker, productos y atajos ilimitados, agenda y clientes (CRM). | Plano mensal KEYCON Basic: 100 GB no Locker, produtos e atalhos ilimitados, agenda e clientes (CRM). |
| Plus | Plan mensual KEYCON Plus: 500 GB en el Locker, 1 equipo (cuenta principal + 2 personas), enlaces de carpetas para compartir. Prueba gratis de 7 días para nuevos suscriptores. | Plano mensal KEYCON Plus: 500 GB no Locker, 1 equipe (conta principal + 2 pessoas), links de pastas para compartilhar. Teste grátis de 7 dias para novos assinantes. |
| Pro | Plan mensual KEYCON Pro: 1 TB en el Locker, 1 equipo de hasta 5 personas, soporte prioritario. | Plano mensal KEYCON Pro: 1 TB no Locker, 1 equipe com até 5 pessoas, suporte prioritário. |

Iguais nos três planos:

- **Ícone:** `assets/planos/keycon-basic.png`, `keycon-plus.png`, `keycon-pro.png` (1024×1024, PNG de 32 bits).
- **Categoria fiscal do produto:** Vendas de apps digitais (o padrão).
- **Configurações de conformidade:** Serviço (o padrão).
- **Classificação indicativa:** a mesma do app (Painel → Classificação do conteúdo).
- **Restrição de local de pagamento:** nenhuma.

## 2. App Store: o grupo e as 3 assinaturas

App Store Connect → app KEYCON → **Monetização** → **Assinaturas**:

1. **Grupo de assinaturas** → **Criar** → nome `KEYCON Plans`.
2. Dentro do grupo, **Criar** cada assinatura:
   - **Nome de referência:** `KEYCON Basic` (Plus, Pro);
   - **ID do produto:** o código da tabela;
   - **Duração:** 1 mês;
   - **Preço:** US$ 14,99 (29,99 / 59,99), deixando a Apple calcular os outros países;
   - **Localização** (inglês, português, espanhol): nome de exibição e descrição;
   - **Revisão:** uma captura da tela de planos do app e uma nota (ex.: "Monthly plan with
     100 GB of storage in the KEYCON Locker").
3. **Níveis** (no grupo, arraste para ordenar): **Pro = nível 1**, **Plus = nível 2**,
   **Basic = nível 3**. Assim, subir de plano vale na hora e descer vale na renovação.
4. Só no **Plus**: **Preços da assinatura** → **Ofertas introdutórias** → **Criar** → **Grátis**,
   duração **1 semana**, em todos os países.
5. As assinaturas vão para a revisão **junto com a primeira versão do app** enviada à App Store.

## 3. RevenueCat

[app.revenuecat.com](https://app.revenuecat.com) → projeto **KEYCON**:

1. **Apps**: o app da Google Play (`com.keycon.app`, com o JSON da conta de serviço) e o da App
   Store (`com.keycon.app`, com a chave In-App Purchase `.p8`, Key ID e Issuer ID).
   Na Google, ative **Google developer notifications** (Connect to Google).
   Na Apple, copie a **URL de notificações do servidor** que o RevenueCat mostra e cole em App
   Store Connect → app → **Informações do app** → **Notificações do servidor da App Store**
   (produção e sandbox).
2. **Products** → **+ New** → importe os 3 produtos de cada loja (na Google aparecem como
   `keycon_basic_monthly:monthly` etc.).
3. **Entitlements** (níveis de acesso) → crie `basic`, `plus` e `pro` → em cada um, **Attach**
   os produtos daquele plano das duas lojas.
4. **Offerings** → **+ New** → identificador `default` → marque **Current** → adicione 3
   pacotes, cada um com o produto de cada loja:
   - `basic` (Custom) → `keycon_basic_monthly` (Google e Apple);
   - `plus` (Custom) → `keycon_plus_monthly`;
   - `pro` (Custom) → `keycon_pro_monthly`.
5. **Project settings → API keys:**
   - as duas **chaves públicas** (`goog_...` e `appl_...`): mande para mim, elas vão no app
     (`src/config/revenuecat.ts`);
   - a **chave secreta** (`sk_...`): **não mande**; ela vai nos segredos do Supabase (passo 4).
6. **Integrations → Webhooks → + New**:
   - URL: `https://ldobmaflbrqruqfalkvi.supabase.co/functions/v1/revenuecat-webhook`
   - **Authorization header value:** `Bearer ` seguido de uma senha longa que você inventa
     (a mesma do passo 4).
   - Ambiente: **Both** (produção e sandbox).

## 4. Supabase

1. SQL Editor: rode o `supabase/plans.sql` de novo (seção 8: o plano muda na tela na hora).
2. Segredos (eu abro uma janela para você colar, como no R2):
   `REVENUECAT_SECRET_KEY` (a `sk_...`) e `REVENUECAT_WEBHOOK_SECRET` (a senha do webhook).
3. Funções (eu publico): `billing` e `revenuecat-webhook --no-verify-jwt`.

## 5. Testar (sem pagar)

- **Android:** a conta do Play Console e a lista "Testadores Keycon" compram com cartões de
  teste. A assinatura mensal renova a cada 5 minutos (até 6 vezes) e o teste grátis dura 3 minutos.
- **iPhone:** use o testador **sandbox** (App Store Connect → Usuários e acesso → Sandbox).
  Renovações também aceleradas (1 mês = 5 minutos).
- Confira: assinar o Plus com 7 dias grátis, subir para o Pro, descer para o Basic, cancelar e
  ver o aviso dos 30 dias, **Restaurar compras** num celular novo e a **troca de celular**
  (assinar no Android e abrir no iPhone).

## 6. Cupom MAGNETICO (30 dias grátis do Pro)

Para os alunos do curso: 1 mês grátis do **Pro**, com o cartão da conta Apple ou Google; depois
do mês grátis, a assinatura renova sozinha pelo preço normal, a menos que a pessoa cancele.

- **App Store:** Assinaturas → **KEYCON Pro** → **Códigos de oferta** → criar a oferta
  (**Grátis**, **1 mês**, para novos assinantes) → **Códigos personalizados** → `MAGNETICO`.
  A oferta "MAGNETICO - 1 mes gratis do Pro (curso)" já existe (criada em 2026-12-21: novos e
  expirados, todos os países, renova sozinha). O **código personalizado** só pode ser criado
  depois que o KEYCON Pro for aprovado e o app estiver "Pronto para distribuição": falta esse passo.
- **Google Play:** Monetizar → **Códigos promocionais** → promoção **"MAGNETICO 30 dias Pro"**
  (id 132014062, criada em 2026-12-21): assinatura KEYCON Pro, **30 dias** de teste grátis,
  código personalizado, **5.000 resgates**, de 21/12/2026 18:30 a 20/12/2027 00:00 (a Google
  não deixa passar de 365 dias: renovar a promoção antes do fim). A Google gravou o código como
  **`MAGNET1C0`** (número 1 no lugar do I, zero no lugar do O) mesmo digitado com letras: o
  alfabeto dela não usa I nem O. Mínimo de 2.000 resgates por código personalizado.
  **Código personalizado de assinatura só é aceito dentro da compra**, não na Play Store nem no
  link `play.google.com/redeem`.
- **No app:** Conta › Planos › **Tem um cupom?**
  - iPhone: a pessoa digita o código e a App Store abre com ele preenchido
    (`apps.apple.com/redeem?ctx=offercodes&id=6840694446&code=...`, `redeemCode` em
    `src/plans/billing.ts`). Também dá para resgatar direto na App Store (foto › Resgatar
    cartão-presente ou código).
  - Android: o botão explica o caminho e abre a compra do Pro; na folha da Google Play a pessoa
    toca na seta da forma de pagamento → **Resgatar código** e digita o cupom.
  - Ao voltar, o app relê o plano.

## 7. Preços no app

O app mostra sempre o preço em dólar (US$ 14,99 / 29,99 / 59,99 por mês; 119,99 / 239,99 / 479,99
por ano, no botão Mensal/Anual da tela de planos), em qualquer país e idioma
(`LIST_PRICES_USD` em `src/plans/billing.ts`). O valor na moeda da pessoa aparece só na tela de
pagamento da loja.

## 8. Equipes

O **Plus** tem 1 equipe com até **2 pessoas** e o **Pro**, 1 equipe com até **5** (`max_teams` e
`max_dependents` em `supabase/plans.sql`). O Basic é individual. Decisão de 25/12/2026.
