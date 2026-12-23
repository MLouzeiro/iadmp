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
