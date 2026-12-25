# Decisões

| Data | Decisão | Motivo |
|---|---|---|
| 2025-11-13 | `EventoFinanceiro` é a fonte única do financeiro (regime de caixa) | Evitar receitas duplicadas entre módulos |
| 2026-12-15 | Uploads no Neon Object Storage | Persistência fora do filesystem da Vercel |
| 2026-12-22 | Agentes Claude Code em `.claude/agents/<nome>.md`. Hooks ativos só no PreToolUse (escopo); PostToolUse e Stop desligados | O formato antigo em pastas não era carregado; rodar testes a cada edição gastava muitos tokens |
| 2026-12-23 | Escopo do financeiro: fechamento mensal, aprovação por alçada, repasse à sede, relatórios contábeis, recibos (NFS-e depois), consultor de IA | Pedido do usuário (plano financeiro-v2) |
| 2026-12-23 | Notas fiscais: recibos para dízimo, oferta e doação; NFS-e só se a igreja cobrar por serviços | Templos são imunes, e doações não geram NF |
| 2026-12-23 | **Unidade do fechamento mensal = Organização** (cada igreja local). `Organizacao.sede` marca a sede | Nos dados reais cada igreja é uma Organização, e quase não há congregações |
| 2026-12-23 | Usuários que não são SUPER_ADMIN continuam restritos à própria congregação/organização, inclusive o PASTOR | Ampliar a visão do PASTOR mudaria o modelo de acesso do sistema todo (decisão adiada) |
| 2026-12-23 | Datas de movimentação financeira gravadas ao meio-dia de Fortaleza (`parseDataFinanceira`) | Meia-noite UTC jogava o lançamento do dia 1 no mês anterior |
| 2026-12-23 | Prebenda: o sistema calcula IRRF/INSS e prepara o informe; a transmissão à Receita fica com o contador | Transmitir exige certificado digital e software homologado |
| 2026-12-23 | Dízimo e doação não são dedutíveis no IRPF; o recibo traz esse aviso | Evitar expectativa errada dos membros |
| 2026-12-23 | Prebenda no livro-caixa: o pagamento lança só o líquido (4.3) e o recolhimento lança IRRF+INSS no mês do DARF (4.3, categoria própria); a obrigação a recolher (2.2) é saldo derivado dos pagamentos PAGO | Livro-caixa único em regime de caixa; o total da despesa fecha no bruto. Efeito: o mês do pagamento fica subestimado e o do DARF superestimado |
| 2026-12-23 | Cancelar pagamento de prebenda ≠ apagar: o registro fica CANCELADO com motivo, usuário e data; o lançamento do líquido sai do caixa | Trilha para o contador (revisão contábil) |
| 2026-12-23 | Tabela fiscal sugerida entra com `conferida=false`; INSS retido é desligado por padrão para PASTOR | Valores precisam de conferência do contador; o pastor recolhe como contribuinte individual |
| 2026-12-23 | Limitações da prebenda, a validar com o contador: IRRF ≤ R$ 10 é dispensado por pagamento (pode ser só o piso do DARF); IRRF e INSS saem numa só guia/status; sem 13º, natureza do rendimento, pensão alimentícia nem aviso da cota patronal de 20% para autônomos | Dependem de regra fiscal ou decisão de produto |
| 2026-12-24 | Alçada de aprovação por organização; despesa PENDENTE que passa a ficar acima de uma alçada nova também exige aprovação | Segregação de funções sem brecha por mudança de configuração |
| 2026-12-24 | Repasse à sede calculado sobre as ENTRADAS do mês fechado (base configurável), arredondado a centavos (meio para cima) e gerado no fechamento; o pagamento cria lançamentos espelhados na igreja e na sede | Regime de caixa nas duas pontas, sem conta de compensação; o fechamento garante que a base não muda |
| 2026-12-24 | Numeração de recibos por organização, tipo e ano, com contador próprio (`SequenciaDocumento`) incrementado atomicamente na mesma transação da emissão; cancelar mantém o número | Recibo é documento fiscal de controle: sem lacunas nem reaproveitamento |
| 2026-12-25 | Consultor financeiro envia à IA só um snapshot agregado montado por lista branca (sem nomes, CPF, e-mail, IDs nem nomes de igrejas); a pergunta do usuário não é gravada; limite diário contado no AuditLog | LGPD e custo; sem tabela nova para o limite |
| 2026-12-25 | Consultor sem chave de API, ou com falha/recusa/timeout da IA, responde por regras com 200 (`fonte: "regras"`) | O painel nunca fica sem dicas por causa de um serviço externo |
| 2026-12-24 | Upload aceita PDF só na pasta `comprovantes` (assinatura %PDF- conferida no conteúdo) | Comprovantes costumam ser PDF; o arquivo é servido pela URL do storage, em outro domínio |
