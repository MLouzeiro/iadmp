# Status do projeto

_Atualizado em 2026-12-25. Financeiro v2 concluído (Sprints 0 a 6) e publicado em https://iadmp-ma.vercel.app (PRs #1 a #5)._

## Em andamento: Financeiro v2 ([plano](planos/financeiro-v2.md))
| Sprint | Situação |
|---|---|
| 0: agentes `contador` e `economista` | ✅ |
| 1: plano de contas, fechamento mensal (unidade = organização), trava de período | ✅ (em produção desde 2026-12-24) |
| 2: aprovação de despesas por alçada | ✅ (2026-12-24) |
| 3: repasse à sede (entre organizações) | ✅ (2026-12-24). Para gerar repasses, marcar a sede em Organizações e definir o percentual (SUPER_ADMIN) |
| 4: recibos numerados (estrutura para NFS-e) | ✅ (2026-12-24). NFS-e só com provedor configurado (hoje responde "não configurada") |
| 4B: prebenda pastoral, IRRF/INSS, informe de rendimentos, obrigações | ✅ em produção. Tabela 2026 carregada, aguarda conferência do contador |
| 5: relatórios contábeis | ✅ (2026-12-25) |
| 6: consultor financeiro no painel | ✅ (2026-12-25). Sem `ANTHROPIC_API_KEY` na Vercel, as dicas saem por regras |

## Banco de dados
- Produção: Neon `igreja-prod`, branch `production`. Schema do Financeiro v2 e setup aplicados em 2026-12-24 (permissões no ADMIN_IGREJA, plano de contas nas 6 organizações). Backup anterior: branch `backup-pre-financeiro-v2-2026-12-24`.
- Tabela fiscal 2026 carregada na produção em 2026-12-24 a partir de `src/data/tabela-fiscal-sugerida.json`, com `conferida=false` (carga por script, auditada no nome do SUPER_ADMIN). O contador deve conferir na aba Prebenda › Tabela fiscal, principalmente o teto do INSS e os prazos, e marcá-la como conferida.
- Teste: branch `financeiro-v2-teste`, com o schema e o setup aplicados e validados.
- Nenhuma organização está marcada como `sede` ainda (necessário para o repasse à sede).

## Pendências conhecidas
- O frontend não conhece as permissões granulares. Os botões ficam visíveis e o 403 vira mensagem amigável. Falta criar `/api/me/permissoes`.
- Os perfis PASTOR e FINANCEIRO não existem no banco; as permissões novas foram dadas ao ADMIN_IGREJA.
