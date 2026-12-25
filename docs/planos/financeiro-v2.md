# Financeiro v2 — Regras contábeis, recibos e consultor financeiro

**Solicitação:** Melhorar o módulo financeiro: implementar todas as regras de negócio do financeiro; criar um agente especialista em contabilidade; permitir emissão de notas fiscais; agente especialista em economia dando dicas de saúde financeira.

**Data:** 2026-12-23

## Decisões (respostas do usuário)
| Tema | Decisão |
|------|---------|
| Agentes | Ambos: agentes de dev no Claude Code (`contador`, `economista`) **e** consultor financeiro dentro do painel |
| Notas fiscais | Recibos numerados agora (dízimo/oferta/doação); estrutura pronta para plugar NFS-e depois |
| Regras | Fechamento mensal, aprovação de despesas, repasse à sede, relatórios contábeis |
| Acesso | FINANCEIRO (tesoureiro) opera só a própria congregação; PASTOR aprova e vê a organização inteira |

## Progresso
| Task | Status | Observação |
|------|--------|------------|
| 0.1.1, 0.1.2 | ✅ | Agentes `contador` e `economista` criados (carregam na próxima sessão) |
| 1.1.1 | ✅ | Schema validado; **aplicação no banco pendente de autorização** (projeto usa `db push`, sem pasta de migrations) |
| 1.1.2 | ✅ | Seed + `scripts/financeiro-v2-setup.js` idempotente; plano padrão em `src/data/plano-contas-padrao.json` |
| 1.2.1 | ✅ | Trava de período em lançamentos (POST/PUT/DELETE) e pagamentos/estornos |
| 1.2.2 | ✅ | `api/financeiro/fechamentos` + `[id]/reabrir` |
| 1.2.3 | ✅ | `api/financeiro/contas`, `[id]`, `padrao`; categoria aceita `contaContabilId` |
| 1.3.1 | ✅ | Abas "Fechamento mensal" e "Plano de contas"; conta contábil nas categorias. Botões sempre visíveis (sem endpoint de permissões no front) |
| Revisões | ✅ | Contábil: 2 críticos corrigidos (competência do dia 1, trava de meses anteriores). Code review: sem bloqueantes |

**Ajustes ao plano (Sprint 1):**
- **Unidade do fechamento = organização** (decisão do usuário, 2026-12-23). Nos dados reais cada igreja local é uma `Organizacao` e quase não há congregações. O fechamento cobre todos os lançamentos da organização, com ou sem congregação, o que também resolve o risco de lançamentos sem congregação ficarem fora. A marca de sede passou para `Organizacao.sede`, e o repasse da Sprint 3 será **entre organizações**.
- Branch Neon `financeiro-v2-teste` (projeto `igreja-prod`): schema e setup aplicados e validados. A produção não foi alterada.
- Escopo do tesoureiro: o sistema **já restringe** todo usuário que não é SUPER_ADMIN à própria congregação (`resolveOrgScope`/`getEscopo`), inclusive PASTOR. Esse comportamento foi mantido. Dar ao PASTOR visão da organização inteira mudaria o modelo de acesso do sistema todo e ficou como decisão pendente.
- Schema aplicado via `prisma db push`, padrão do projeto, no lugar de `migrate dev`.

## Premissas técnicas
- Regime de caixa continua: o realizado vem de `EventoFinanceiro`. Nada de partidas dobradas completas nesta versão.
- Referência contábil: ITG 2002 (R1), para entidades sem fins lucrativos. O DRE vira "Demonstração do Superávit/Déficit".
- PDFs saem de páginas de impressão (`@media print` + `window.print()`), sem biblioteca nova.
- O consultor de IA chama a API Anthropic por `fetch`, sem SDK. Recebe só números agregados (sem nomes, CPF ou dados de membros, por causa da LGPD). Sem `ANTHROPIC_API_KEY`, usa dicas por regras (`financeiro-saude.ts`).
- Nada é apagado fisicamente: recibo cancelado, mês reaberto e despesa rejeitada viram status, com `AuditLog`.
- Novas permissões: `financeiro:fechar`, `financeiro:aprovar`, `financeiro:recibos`. Elas entram no seed **e** num script idempotente, porque o seed não roda em produção.
- Schema: `npx prisma migrate dev` cria migrations novas. Nenhuma migration aplicada é editada.

---

## Sprint 0 — Agentes especialistas (Claude Code)

### Fase 0.1 — Agentes de desenvolvimento
> Dependências: nenhuma · Paralelismo: paralelo · Orquestrador: general

#### Task 0.1.1 — Agente `contador`
- **Agent:** infra
- **Input:** este plano
- **Output esperado:** `.claude/agents/contador.md`, somente leitura e modelo sonnet. Valida regras contábeis (ITG 2002, plano de contas, fechamento, segregação de funções, imunidade tributária de templos, CF art. 150 VI b) e revisa os specs de cada task do financeiro.
- **Testes críticos:**
  - [ ] Aparece em `/agents` com frontmatter válido
  - [ ] Não tem Edit/Write

#### Task 0.1.2 — Agente `economista`
- **Agent:** infra
- **Input:** `src/lib/financeiro-saude.ts`
- **Output esperado:** `.claude/agents/economista.md`, somente leitura e modelo sonnet. Define indicadores (liquidez, reserva em meses, concentração de receita, tendência), redige o prompt do consultor in-app e revisa as dicas geradas.
- **Testes críticos:**
  - [ ] Aparece em `/agents`
  - [ ] Não tem Edit/Write

---

## Sprint 1 — Fundação: plano de contas, escopo do tesoureiro e fechamento mensal

### Fase 1.1 — Modelos e permissões
> Dependências: Sprint 0 · Paralelismo: sequencial · Orquestrador: general

#### Task 1.1.1 — Schema base
- **Agent:** infra
- **Input:** `prisma/schema.prisma`
- **Output esperado:**
  - `ContaContabil`: `organizacaoId`, `codigo` (ex.: 3.1.01), `nome`, `tipo` (RECEITA/DESPESA/ATIVO/PASSIVO), `paiId`, `ativo`, unique `[organizacaoId, codigo]`
  - `CategoriaFinanceira.contaContabilId?`
  - `Congregacao.sede Boolean @default(false)`
  - `FechamentoMensal`: `congregacaoId`, `anoMes`, `saldoInicial`, `totalEntradas`, `totalSaidas`, `saldoFinal`, `status` (ABERTO/FECHADO), `fechadoPorId`, `fechadoEm`, `reabertoPorId?`, `motivoReabertura?`, unique `[congregacaoId, anoMes]`
  - Migration nova
- **Testes críticos:**
  - [ ] `npx prisma validate` ok
  - [ ] Migration aplica em banco de dev sem perda de dados

#### Task 1.1.2 — Permissões e plano de contas padrão
- **Agent:** infra
- **Input:** Task 1.1.1
- **Output esperado:**
  - `prisma/seed.js` com as permissões `financeiro:fechar|aprovar|recibos`
  - Perfil FINANCEIRO com `fechar` e `recibos`; PASTOR com `aprovar` e `fechar`
  - Plano de contas padrão de igreja (dízimos, ofertas, doações, campanhas, despesas administrativas/manutenção/missões/ação social/pessoal)
  - Script idempotente `scripts/financeiro-v2-setup.js`
- **Testes críticos:**
  - [ ] Seed rodado 2x não duplica registros
  - [ ] Permissões aparecem para os perfis corretos

### Fase 1.2 — Regras de escopo e fechamento
> Dependências: Fase 1.1 · Paralelismo: 1.2.1 → (1.2.2 ∥ 1.2.3) · Orquestrador: general

#### Task 1.2.1 — Escopo do tesoureiro + trava de período
- **Agent:** backend-auth
- **Input:** `src/lib/tenant.ts`, `src/lib/auth-helpers.ts`
- **Output esperado:**
  - `src/lib/financeiro-escopo.ts` com `resolveEscopoFinanceiro(user)`: FINANCEIRO fica forçado à própria `congregacaoId`, PASTOR/ADMIN veem a organização, SUPER_ADMIN vê tudo
  - `assertPeriodoAberto(congregacaoId, data)`, que lança `PERIODO_FECHADO`
  - Uso em todas as rotas `api/financeiro/**` e em `pagamentos.ts`
- **Testes críticos:**
  - [ ] FINANCEIRO não lê nem grava lançamentos de outra congregação (403)
  - [ ] `congregacaoId` vindo do body/query não amplia o escopo do FINANCEIRO
  - [ ] POST/PUT/DELETE em lançamento de mês FECHADO → 400 "Período fechado"
  - [ ] Estorno de pagamento em mês fechado é bloqueado

#### Task 1.2.2 — API de fechamento mensal
- **Agent:** backend-crud
- **Input:** Task 1.2.1
- **Output esperado:**
  - `api/financeiro/fechamentos` com GET (lista) e POST (fecha `anoMes`)
  - `api/financeiro/fechamentos/[id]/reabrir` com PATCH, exigindo `financeiro:aprovar` e `motivo`
  - O saldo inicial é o saldo final do mês anterior. Só fecha em ordem cronológica e só meses já encerrados.
  - Schemas Zod e `AuditLog` em fechar/reabrir
- **Testes críticos:**
  - [ ] 401 / 403 / 200 / SUPER_ADMIN / 400 (cobertura mínima)
  - [ ] Saldo final = inicial + entradas − saídas (centavos exatos)
  - [ ] Não fecha mês futuro nem mês com o anterior aberto
  - [ ] Reabrir sem motivo → 400; reabrir registra AuditLog

#### Task 1.2.3 — API de plano de contas
- **Agent:** backend-crud
- **Input:** Task 1.1.2
- **Output esperado:** `api/financeiro/contas` com CRUD (inativação, não DELETE) e vínculo categoria→conta
- **Testes críticos:**
  - [ ] Código duplicado na organização → 400
  - [ ] Conta com lançamentos não é excluída, só inativada

### Fase 1.3 — Frontend
> Dependências: Fase 1.2 · Paralelismo: paralelo · Orquestrador: general

#### Task 1.3.1 — Telas de fechamento e plano de contas
- **Agent:** frontend-admin
- **Input:** APIs da Fase 1.2
- **Output esperado:**
  - Abas "Fechamento" e "Plano de contas" em `src/app/admin/financeiro/`
  - Badge "mês fechado" e formulários desabilitados em período fechado
  - Modal de reabertura com motivo
- **Testes críticos:**
  - [ ] Lançamento em mês fechado mostra o erro da API
  - [ ] Botões ocultos sem permissão `fechar`/`aprovar`

---

## Sprint 2 — Aprovação de despesas (alçada)
> **Status (2026-12-24): implementada.** Ajustes: a alçada é por organização (`ConfiguracaoFinanceira.valorAlcadaAprovacao`, nulo = sem alçada) e alterá-la exige `financeiro:aprovar`; pagar fica em `POST despesas-pendentes/[id]/pagar` e aprovar/rejeitar em `PATCH [id]/aprovar`; comprovante aceita PDF só na pasta `comprovantes`. Também entrou o lock de período no banco.

### Fase 2.1 — Backend
> Dependências: Sprint 1 · Paralelismo: sequencial · Orquestrador: general

#### Task 2.1.1 — Fluxo de aprovação
- **Agent:** backend-crud
- **Input:** `DespesaPendente`, `ConfiguracaoFinanceira`
- **Output esperado:**
  - Campos novos:
    - `ConfiguracaoFinanceira.valorAlcadaAprovacao`
    - `DespesaPendente.solicitanteId`, `aprovadorId`, `aprovadaEm`, `motivoRejeicao`, `comprovante`
  - Status: PENDENTE → AGUARDANDO_APROVACAO (se valor > alçada) → APROVADA | REJEITADA → PAGA
  - Rota `despesas-pendentes/[id]/aprovar` (PATCH)
  - Pagar gera o `EventoFinanceiro` DESPESA e respeita a trava de período
- **Testes críticos:**
  - [ ] Despesa acima da alçada não pode ser paga sem aprovação (400)
  - [ ] Aprovador ≠ solicitante (segregação de funções) → 403
  - [ ] Pagar sem comprovante → 400
  - [ ] Só quem tem `financeiro:aprovar` aprova; FINANCEIRO não aprova a própria despesa
  - [ ] Rejeição exige motivo e registra AuditLog

### Fase 2.2 — Frontend
> Dependências: Fase 2.1 · Orquestrador: general

#### Task 2.2.1 — Fila de aprovação
- **Agent:** frontend-admin
- **Output esperado:**
  - Fila "Aguardando aprovação" para PASTOR
  - Upload de comprovante, botões aprovar/rejeitar
  - Campo de alçada nas configurações financeiras
- **Testes críticos:**
  - [ ] Lista recarrega após aprovar/rejeitar
  - [ ] Estados de loading e erro tratados

---

## Sprint 3 — Repasse à sede

### Fase 3.1 — Backend
> Dependências: Sprint 1 (fechamento) · Orquestrador: general

#### Task 3.1.1 — Cálculo e controle de repasse ✅ (2026-12-24; entre organizações, ver a decisão da unidade de fechamento)
- **Agent:** backend-crud
- **Output esperado:**
  - `ConfiguracaoFinanceira`: `percentualRepasse`, `baseRepasse` (DIZIMO | DIZIMO_OFERTA | TOTAL_ENTRADAS)
  - Modelo `RepasseSede`: `congregacaoId`, `anoMes`, `base`, `percentual`, `valor`, `status` PENDENTE/PAGO, `pagoEm`, `comprovante`, unique `[congregacaoId, anoMes]`
  - Gerado automaticamente ao fechar o mês (exceto na congregação `sede`)
  - Rota `api/financeiro/repasses` com GET e PATCH `[id]/pagar`
  - Pagar lança DESPESA "Repasse à sede" na congregação e RECEITA na sede
- **Testes críticos:**
  - [x] Repasse = base × percentual, arredondado a centavos
  - [x] Sede não gera repasse para si mesma
  - [x] Pagar gera os 2 lançamentos espelhados na mesma transação
  - [x] FINANCEIRO vê só o repasse da própria congregação

### Fase 3.2 — Frontend
#### Task 3.2.1 — Painel de repasses ✅ (2026-12-24)
- **Agent:** frontend-admin
- **Output esperado:**
  - Visão da sede: todas as congregações com pendente/pago
  - Visão do tesoureiro: o próprio repasse
- **Testes críticos:**
  - [x] Totais batem com a API
  - [x] Pagamento recarrega a lista

---

## Sprint 4 — Recibos (estrutura pronta para NFS-e)

### Fase 4.1 — Backend
> Dependências: Sprint 1 · Orquestrador: general

#### Task 4.1.1 — Emissão de recibos ✅ (2026-12-24)
- **Agent:** backend-crud
- **Output esperado:**
  - Modelo `DocumentoEmitido`:
    - `tipo` (RECIBO | NFSE), `numero` sequencial por organização/ano (unique), `eventoFinanceiroId`, `membroId?`
    - `contribuinteNome`, `contribuinteDocumento?`, `valor`, `status` EMITIDO/CANCELADO, `motivoCancelamento`
    - `provedor?`, `protocoloExterno?` (reservados para NFS-e)
  - `src/lib/documentos/emissor.ts` com a interface `EmissorDocumento`, `ReciboEmissor` implementado e `NfseEmissor` como stub (`NAO_CONFIGURADO`)
  - Valor por extenso em `src/lib/extenso.ts`
  - Rotas `api/financeiro/recibos` e `[id]/cancelar`
- **Testes críticos:**
  - [x] Numeração sem lacunas nem duplicatas sob emissões concorrentes (transação/serializable)
  - [x] Só DIZIMO/OFERTA/DOACAO geram recibo; um recibo ativo por lançamento
  - [x] Cancelar exige motivo; o número nunca é reutilizado
  - [x] `valorPorExtenso(1234.56)` = "mil duzentos e trinta e quatro reais e cinquenta e seis centavos"
  - [x] Emissão via `NfseEmissor` → 400 "NFS-e não configurada"

### Fase 4.2 — Frontend
#### Task 4.2.1 — Tela e impressão de recibo ✅ (2026-12-24)
- **Agent:** frontend-admin
- **Output esperado:**
  - Botão "Emitir recibo" no lançamento
  - `src/app/admin/financeiro/recibos/[id]/imprimir/page.tsx` com layout A5/A4, dados da igreja (`ConfiguracoesIgreja`), número e marca d'água "CANCELADO"
- **Testes críticos:**
  - [x] Impressão sem elementos do painel
  - [x] Recibo cancelado mostra a marca d'água

---

## Sprint 4B — Prebenda pastoral e obrigações fiscais
> **Status (2026-12-23): implementada.** Backend, telas, testes e revisão contábil aplicados. Pendências com o contador em `docs/DECISOES.md`.
> Origem: a igreja paga prebenda ao pastor (2026-12-23). Dízimos e doações **não** são dedutíveis no IRPF do membro (o aviso vai no recibo da Sprint 4). A igreja é imune ao IRPJ, mas como fonte pagadora retém o IR do pastor e tem obrigações acessórias. O sistema **calcula e prepara**; a transmissão à Receita (EFD-Reinf, DCTFWeb, ECF) continua com o contador, porque exige certificado digital.
> Dependências: Sprint 1 (fechamento/trava) · Revisão obrigatória: agente `contador` + `seguranca` (dado salarial e CPF)

### Fase 4B.1 — Backend
#### Task 4B.1.1 — Beneficiários e tabelas tributárias
- **Agent:** backend-crud
- **Output esperado:**
  - `Beneficiario`: organização, nome, CPF, tipo PASTOR/AUTONOMO, ativo. CPF mascarado nas respostas (LGPD), completo só no informe.
  - `TabelaIrrf` por ano: faixas, alíquotas, deduções, dedução por dependente, desconto simplificado e regras de isenção/redutor vigentes. **Cadastrada por ano e conferida pelo contador, nunca fixa no código.**
  - Teto e alíquota do INSS de contribuinte individual configuráveis.
- **Testes críticos:**
  - [ ] CPF inválido → 400; CPF nunca aparece completo na listagem
  - [ ] Só `financeiro:aprovar` vê e edita valores de prebenda (403 para os demais)

#### Task 4B.1.2 — Pagamento de prebenda com cálculo de IRRF/INSS
- **Agent:** backend-crud
- **Output esperado:**
  - `PagamentoPrebenda`: beneficiário, competência YYYY-MM, bruto, INSS, base de cálculo, IRRF, líquido, dependentes, data de pagamento, status
  - Lib `src/lib/irrf.ts`, com funções puras para calcular IRRF e INSS
  - Ao pagar, gera os lançamentos: DESPESA conta 4.3 (bruto) e "IRRF a recolher" (conta 2.2), respeitando a trava de período
  - Unique `[beneficiarioId, competencia]`
- **Testes críticos:**
  - [ ] Cálculo bate com a tabela cadastrada em cada faixa (incluindo isenção e limites), arredondado a centavos
  - [ ] Competência de mês fechado → 400
  - [ ] Não duplica pagamento da mesma competência

#### Task 4B.1.3 — Informe de Rendimentos e calendário de obrigações
- **Agent:** backend-metrics
- **Output esperado:**
  - `GET /api/financeiro/prebenda/informe?ano=&beneficiarioId=` com rendimentos tributáveis, INSS e IRRF retido por mês e total anual, e dados da fonte pagadora (CNPJ da organização)
  - `GET /api/financeiro/obrigacoes?ano=` com a lista de vencimentos e pendências: DARF do IRRF, EFD-Reinf R-4010, DCTFWeb, ECF, entrega do informe
  - Prazos configuráveis e conferidos pelo contador
  - Relatório mensal para o contador (base, retenções)
- **Testes críticos:**
  - [ ] Totais anuais = soma das competências pagas
  - [ ] Informe só para quem tem `financeiro:aprovar`

### Fase 4B.2 — Frontend
#### Task 4B.2.1 — Telas de prebenda, informe e obrigações
- **Agent:** frontend-admin
- **Output esperado:**
  - Aba "Prebenda": beneficiários, pagamento mensal com o cálculo exibido (bruto → INSS → base → IRRF → líquido)
  - Página imprimível do Informe de Rendimentos
  - Card "Obrigações do mês" com alertas de vencimento
- **Testes críticos:**
  - [ ] Valores exibidos batem com a API
  - [ ] Aviso "conferir com o contador" visível no cálculo e no informe

### Fora do escopo (decisão)
- NFS-e: só se a igreja passar a cobrar por serviços (cursos, eventos pagos, aluguel do salão). Preferir o emissor nacional gratuito, se São Luís aderir.
- Transmissão de declarações à Receita: fica com o contador.

---

## Sprint 5 — Relatórios contábeis

### Fase 5.1 — Backend
> Dependências: Sprints 1–3 · Orquestrador: general

#### Task 5.1.1 — Relatórios ✅ (2026-12-25)
- **Agent:** backend-metrics
- **Output esperado:** `api/financeiro/relatorios/contabeis?tipo=` com:
  - `livro-caixa`
  - `demonstracao-resultado` (superávit/déficit por conta)
  - `balancete` (saldos por conta no período)
  - `prestacao-contas` (resumo mensal da congregação: fechamento, repasse, despesas aprovadas, orçamento × realizado)
- **Testes críticos:**
  - [x] Soma do balancete = soma dos lançamentos do período
  - [x] Superávit = receitas − despesas
  - [x] Escopo do tesoureiro respeitado
  - [x] 401/403/200/400

### Fase 5.2 — Frontend
#### Task 5.2.1 — Páginas de relatório imprimíveis ✅ (2026-12-25)
- **Agent:** frontend-admin
- **Output esperado:**
  - Aba "Relatórios contábeis" com filtros de período e congregação
  - Página de impressão com espaço para assinatura do tesoureiro, pastor e conselho fiscal
- **Testes críticos:**
  - [x] Valores formatados em pt-BR só no frontend

---

## Sprint 6 — Consultor financeiro no painel

### Fase 6.1 — Backend
> Dependências: Sprints 1–5 (dados mais ricos) · Orquestrador: general

#### Task 6.1.1 — API do consultor ✅ (2026-12-25)
- **Agent:** backend-metrics
- **Input:** `financeiro-saude.ts`, prompt redigido pelo agente `economista`
- **Output esperado:**
  - `src/lib/consultor-financeiro.ts` monta um snapshot agregado: score, tendência de 6 meses, reserva em meses, concentração de receita, orçamento × realizado, despesas pendentes
  - `POST /api/financeiro/consultor`: pergunta opcional; resposta com dicas priorizadas
  - Usa a API Anthropic via `fetch` (modelo configurável em `FINANCEIRO_CONSULTOR_MODEL`, padrão `claude-haiku-5-5`) se `ANTHROPIC_API_KEY` existir; senão, dicas por regras
  - Limite de 20 consultas por usuário por dia (contadas no banco)
- **Testes críticos:**
  - [x] O snapshot não contém nomes, CPF, e-mail nem IDs de membros
  - [x] Sem chave → resposta por regras com `fonte: "regras"`
  - [x] Falha/timeout da API → fallback por regras, 200
  - [x] Acima do limite diário → 429
  - [x] Exige `financeiro:visualizar`; escopo do tesoureiro respeitado

### Fase 6.2 — Frontend
#### Task 6.2.1 — Painel "Consultor financeiro" ✅ (2026-12-25)
- **Agent:** frontend-admin
- **Output esperado:**
  - Card na página do financeiro com as dicas e um campo de pergunta
  - Aviso: "orientação automática, não substitui contador"
- **Testes críticos:**
  - [x] Loading/erro tratados
  - [x] Mostra a origem da dica (IA ou regras)

---

## Resumo de paralelismo e agents

### Tasks que rodam em paralelo
| Momento | Tasks |
|---------|-------|
| Sprint 0 | 0.1.1 ∥ 0.1.2 |
| Sprint 1, Fase 1.2 | 1.2.2 ∥ 1.2.3 (após 1.2.1) |
| Após Sprint 1 | Sprint 2 ∥ Sprint 3 ∥ Sprint 4 (independentes entre si) |

### Sequência de implementação
| Ordem | Task | Agent |
|-------|------|-------|
| 1 | 0.1.1, 0.1.2 | infra |
| 2 | 1.1.1 → 1.1.2 | infra |
| 3 | 1.2.1 | backend-auth |
| 4 | 1.2.2, 1.2.3 | backend-crud |
| 5 | 1.3.1 | frontend-admin |
| 6 | 2.1.1 → 2.2.1 | backend-crud → frontend-admin |
| 7 | 3.1.1 → 3.2.1 | backend-crud → frontend-admin |
| 8 | 4.1.1 → 4.2.1 | backend-crud → frontend-admin |
| 9 | 5.1.1 → 5.2.1 | backend-metrics → frontend-admin |
| 10 | 6.1.1 → 6.2.1 | backend-metrics → frontend-admin |

Os agentes `contador` (regras) e `seguranca` (escopo/RBAC) revisam o diff no fim das Sprints 1, 2 e 4.

### Critérios de conclusão
| Sprint | Critério |
|--------|----------|
| 0 | Agentes `contador` e `economista` reconhecidos |
| 1 | Mês fechado bloqueia alterações; tesoureiro restrito à congregação; plano de contas ativo |
| 2 | Despesa acima da alçada só é paga após aprovação por outra pessoa |
| 3 | Repasse gerado no fechamento e quitado com lançamentos espelhados |
| 4 | Recibo numerado impresso e cancelável; stub de NFS-e pronto |
| 5 | Livro caixa, superávit/déficit, balancete e prestação de contas imprimíveis |
| 6 | Consultor responde com IA ou regras, sem dados pessoais |

## Pendências fora do escopo
- NFS-e real: contratar provedor (Focus NFe/NFE.io), certificado A1, inscrição municipal.
- `ANTHROPIC_API_KEY` na Vercel para ativar o consultor com IA (custo por uso).
