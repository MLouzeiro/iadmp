# Financeiro v2 — Sprint 1 (técnico)

Plano: `docs/planos/financeiro-v2.md`. Entrega: plano de contas, fechamento mensal com trava de período e os agentes `contador`/`economista`.

## Modelos (prisma/schema.prisma)
| Modelo/campo | Descrição |
|---|---|
| `ContaContabil` | Plano de contas por organização (`codigo` único por org, `tipo` RECEITA/DESPESA/ATIVO/PASSIVO, hierarquia `paiId`, inativação por `ativo`) |
| `CategoriaFinanceira.contaContabilId` | Vínculo categoria → conta |
| `FechamentoMensal` | Fechamento por **organização** (`organizacaoId + anoMes` único), cobrindo todos os lançamentos dela: saldos `Decimal(12,2)`, status FECHADO/ABERTO, quem fechou e quem reabriu, motivo. `onDelete: Restrict` |
| `Organizacao.sede` | Marca a igreja sede, para os repasses entre organizações da Sprint 3 |

Aplicação: `npm run db:push`, que só acrescenta tabelas e colunas (**pendente de autorização**).

## Regras
```
fechar(anoMes)
  ├─ anoMes < mês atual (Fortaleza)?            não → 400
  ├─ já FECHADO? / existe mês posterior FECHADO? sim → 400
  ├─ há fechamento anterior?
  │    sim → precisa ser o mês imediatamente anterior e FECHADO; saldoInicial = saldoFinal dele
  │    não → saldoInicial = Σentradas − Σsaídas de todo o histórico
  └─ saldoFinal = inicial + entradas − saídas (Prisma.Decimal) → upsert FECHADO + AuditLog FECHAMENTO_MES

reabrir(id, motivo≥10)  → só o último FECHADO; status ABERTO + AuditLog REABERTURA_MES

trava(organização, data) → bloqueia se existir FECHADO com anoMes ≥ mês da data
```
- A trava vale em POST/PUT/DELETE de `/api/financeiro` (no PUT confere a data original e a nova), em `registrarPagamento` e em `estornarPagamento`.
- A unidade é a organização: lançamentos com ou sem congregação entram no mesmo fechamento.
- Datas de movimentação gravadas ao meio-dia de Fortaleza (`parseDataFinanceira`, 15:00 UTC). Assim o dia 1 fica no mês certo, e a exibição por componentes UTC continua igual.

## Endpoints
| Método e rota | Permissão | Observação |
|---|---|---|
| GET `/api/financeiro/fechamentos?ano=` | financeiro:visualizar | Escopo `getEscopo` |
| POST `/api/financeiro/fechamentos` | financeiro:fechar | `{ anoMes, organizacaoId? }`. Não-master usa sempre a própria organização; SUPER_ADMIN informa a organização |
| PATCH `/api/financeiro/fechamentos/[id]/reabrir` | financeiro:aprovar | `{ motivo }` |
| GET/POST `/api/financeiro/contas` | visualizar / aprovar | Valida código duplicado e hierarquia (prefixo + mesmo tipo) |
| PATCH `/api/financeiro/contas/[id]` | financeiro:aprovar | Sem DELETE: inativação |
| POST `/api/financeiro/contas/padrao` | financeiro:aprovar | 29 contas (`src/data/plano-contas-padrao.json`) |
| PUT `/api/financeiro/categorias/[id]` | financeiro:editar | Aceita `contaContabilId` |

## Arquivos
- **lib:** `financeiro-fechamento.ts`, `financeiro-periodo.ts`, `financeiro-http.ts`, `plano-contas.ts`, `datas.ts` (`parseDataFinanceira`), `pagamentos.ts`, `validations.ts` (4 schemas)
- **front:** `src/components/admin/financeiro/{FechamentoMensal,PlanoContas}.tsx`, `CategoriasManager.tsx`, abas em `admin/financeiro/page.tsx`
- **scripts:**
  - `financeiro-v2-setup.js`: permissões e plano padrão, idempotente
  - `financeiro-v2-corrigir-datas.js`: corrige lançamentos antigos gravados à meia-noite UTC. Simulação por padrão; `--aplicar` executa
- **testes:** `__tests__/lib/financeiro-{periodo,fechamento}.test.ts`, `__tests__/api/financeiro-{fechamentos,contas}.test.ts`, casos novos em `financeiro.test.ts`/`pagamentos.test.ts`, `__tests__/components/FechamentoMensal.test.tsx`
- **jest:** `moduleNameMapper` para CSS
- Sem dependências novas.

## Revisão contábil: pendências (próximas sprints)
1. ~~Lançamentos sem congregação fora do fechamento~~: resolvido ao usar a organização como unidade.
2. Corrida entre a trava e a gravação. Checar dentro da transação com lock (`FOR UPDATE`/advisory).
3. AuditLog da reabertura fora da transação; falta histórico de reaberturas; permissão própria `financeiro:reabrir`.
4. `generoMovimentacao` como String livre. Migrar para enum.
5. Estorno lançado como OUTRO. Tratar como dedução de receita.
6. O frontend não conhece as permissões granulares, então os botões ficam sempre visíveis e o 403 vira mensagem amigável. Criar `/api/me/permissoes`.
