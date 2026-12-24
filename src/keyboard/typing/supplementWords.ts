/**
 * Palavras de venda e atendimento que faltam nas listas de frequência (elas vêm de
 * legendas de filmes, onde quase não se fala "boleto", "parcelamento" ou "CNPJ").
 * Entram no dicionário com uma posição intermediária (comuns, mas não tanto quanto
 * "que" ou "você"). As que já existem na lista são ignoradas.
 *
 * As flexões (plural, feminino, verbos conjugados) vêm das regras de morphPt.
 */
import type { Lang } from '../../i18n';

const PT =
  'boleto boletos parcelamento parcelamentos parcelado parcelada parcelados parceladas parcelar parcelei parcelou ' +
  'parcelinha parcelinhas frete fretes freteiro orçar orçamentos orçado orçada cotação cotações cotar ' +
  'agendamento agendamentos reagendar reagendamento remarcar remarcação cancelamento cancelamentos ' +
  'estorno estornos estornar reembolsar reembolsado ressarcimento rastreio rastreamento rastrear ' +
  'entregador entregadora transportadora transportadoras retirada retiradas retirar ' +
  'vendedoras revendedor revendedora revendedores revenda revendas atacado atacadista varejo varejista ' +
  'fornecedor fornecedora fornecedores fornecimento distribuidor distribuidora consignado consignação ' +
  'faturamento faturar faturado nota fiscal notas fiscais emissão emitir emitido ' +
  'cnpj cpf débito crédito cartão cartões maquininha maquininhas link checkout ' +
  'desconto descontos promoção promoções promocional cupom cupons cashback brinde brindes combo combos kit kits ' +
  'catálogo catálogos portfólio vitrine estoque estoques reposição lançamento lançamentos novidade novidades ' +
  'tamanho tamanhos numeração modelo modelos cor cores sabor sabores unidade unidades pacote pacotes ' +
  'orçamento proposta propostas contrato contratos aditivo assinatura assinaturas mensalidade mensalidades ' +
  'anuidade plano planos pagamento pagamentos vencimento vencimentos juros multa taxa taxas tarifa tarifas ' +
  'financiamento financiamentos financiar financiado simulação simulações simular entrada entradas ' +
  'imóvel imóveis apartamento apartamentos condomínio condomínios loteamento lote lotes terreno terrenos ' +
  'locação locatário locatária locador locadora aluguel aluguéis fiador fiadora escritura matrícula ' +
  'corretor corretora corretores corretagem imobiliária imobiliárias vistoria vistorias avaliação avaliações ' +
  'visita visitas agendar agendado agendada disponibilidade disponível disponíveis ' +
  'atendimento atendimentos atendente atendentes suporte chamado protocolo protocolos ' +
  'cliente clientes clientela lead leads prospect prospecção prospectar follow-up feedback ' +
  'comissão comissões meta metas faturamento ticket ' +
  'email e-mail site online delivery app ' +
  'atenciosamente cordialmente grato grata agradecemos agradecida agradecidas obrigadinho obrigadinha ' +
  'disponha prezado prezada prezados prezadas ' +
  'segunda-feira terça-feira quarta-feira quinta-feira sexta-feira ' +
  'garantia garantias troca trocas devolução devoluções defeito defeitos assistência técnica manutenção ' +
  'instalação instalações montagem medidas metragem ' +
  'perfume perfumes cosmético cosméticos maquiagem skincare semijoia semijoias bijuteria acessório acessórios ' +
  'roupa roupas calçado calçados sapato sapatos tênis bolsa bolsas ' +
  'seguro seguros apólice apólices sinistro consórcio consórcios carta contemplada contemplado ' +
  'veículo veículos seminovo seminovos zero quilômetro quilometragem revisão revisões ' +
  'quitinete quitinetes kitnet kitnets geminado geminada geminados rufo rufos porcelanato porcelanatos drywall ' +
  'edícula mezanino marcenaria rejunte laminado laminados vinílico alvenaria sanca esquadria esquadrias persiana persianas ' +
  'blindex averbação usucapião brinquedoteca coworking bicicletário permuta permutas amortização indexador incorporadora ' +
  'incorporadoras mobiliado mobiliada semimobiliado poente reajuste reajustes pós-venda crediário carnê carnês ipva ' +
  'licenciamento micropigmentação preenchimento harmonização marmita marmitas açaí funilaria mentoria mentorias ' +
  'engajamento ortodontia clareamento sextou';

const EN =
  'invoice invoices quote quotes quotation checkout cart refund refunds refunded shipping shipment tracking ' +
  'discount discounts coupon coupons promo promos bundle bundles catalog catalogs restock preorder ' +
  'pricing subscription subscriptions installment installments financing downpayment ' +
  'listing listings realtor realtors brokerage escrow mortgage mortgages appraisal closing showing showings ' +
  'lead leads prospect prospects prospecting followup follow-up feedback onboarding upsell crosssell ' +
  'commission commissions quota dealership warranty warranties email online app ' +
  'regards sincerely cheers asap';

const ES =
  'factura facturas facturación cotización cotizaciones presupuesto presupuestos cuota cuotas ' +
  'envío envíos rastreo reembolso reembolsos devolución devoluciones descuento descuentos cupón cupones ' +
  'promoción promociones catálogo catálogos inventario existencias financiamiento financiación ' +
  'hipoteca inmueble inmuebles inmobiliaria inmobiliarias corredor corredora alquiler alquileres arriendo ' +
  'cliente clientes prospecto prospectos seguimiento comisión comisiones garantía garantías ' +
  'email online app atentamente saludos cordiales';

export const SUPPLEMENT_BY_LANG: Record<Lang, string> = { pt: PT, en: EN, es: ES };
