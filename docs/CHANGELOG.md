# Changelog

## 2026-12-29
- Eventos (correção): "Destacar no portal geral" marcado pelo master ao **criar** o evento era ignorado (só a edição gravava), e a contagem regressiva não ia para a página principal. Agora a criação grava o destaque já aprovado; de não-master continua ignorado, e sem "publicar no site" não destaca.
- Dashboard: painel "Fechamento mensal" (o mesmo da saúde financeira) logo abaixo dos indicadores, com link para o financeiro. Só aparece para quem tem `financeiro:visualizar` e com uma igreja no escopo; falha no cálculo não afeta o restante do dashboard. O resumo do fechamento passou a ser uma função compartilhada (`resumoFechamentoRecente`).

## 2026-12-28
- Saúde financeira: painel "Fechamento mensal" com o último mês fechado (data e responsável) e os meses dos últimos 12 ainda sem fechamento (com movimento ou reabertos, com quem reabriu e o motivo). Só com uma igreja selecionada; o consultor financeiro não recebe esses dados.
- Livro caixa (tela e impressão): mesma tabela "Fechamento dos meses", no início do relatório.
- Balancete (tela e impressão): mesma tabela "Fechamento dos meses" da demonstração do resultado, no início do relatório.
- Demonstração do resultado (tela e impressão): tabela "Fechamento dos meses" com a situação de cada mês do período (fechado, reaberto ou não fechado), data e responsável pelo fechamento e, se reaberto, data, responsável e motivo; ressalva de valores provisórios quando algum mês não está fechado.

## 2026-12-25
- Prestação de contas (tela e impressão): bloco "Fechamento do mês" com situação (fechado, reaberto ou não fechado), data e responsável pelo fechamento e, se reaberto, data, responsável e motivo da reabertura; só o nome do usuário é exibido.
- Prestação de contas: bloco "Saldos do mês" com saldo inicial, entradas, saídas e saldo final. Em mês fechado valem os saldos do fechamento (com a data); em mês aberto, os calculados pelos lançamentos, com ressalva; alerta se o fechamento divergir dos lançamentos atuais.
- Recibos: ao emitir, o nome do contribuinte pode ser buscado entre os membros da igreja do lançamento (só id e nome, exige `financeiro:recibos`); o membro escolhido fica vinculado ao recibo, e a API recusa membro de outra igreja (400). Nome livre continua aceito (visitantes).
- Financeiro v2, Sprint 5 (relatórios contábeis): livro-caixa com saldo acumulado, demonstração do resultado (superávit/déficit) por conta, balancete e prestação de contas mensal (fechamento, repasses, despesas pagas, orçamento × realizado); aba "Relatórios contábeis" e impressão A4 com assinaturas de tesoureiro, pastor e conselho fiscal.
- Financeiro v2, Sprint 6 (consultor financeiro): card "Pedir dicas" na aba de saúde; usa a API da Anthropic quando `ANTHROPIC_API_KEY` está configurada (modelo em `FINANCEIRO_CONSULTOR_MODEL`, padrão `claude-haiku-5-5`) e regras automáticas caso contrário ou em falha; só números agregados saem do sistema; limite de 20 consultas por usuário por dia.

## 2026-12-24
- Financeiro v2, Sprint 4 (recibos numerados):
  - recibo para ENTRADA de dízimo, oferta ou doação, com numeração própria por igreja e ano (000001/2026), sem lacunas nem repetição mesmo em emissões simultâneas; um recibo ativo por lançamento;
  - cancelamento com motivo, auditado; o número cancelado nunca é reutilizado; lançamento com recibo não é editável na tela comum;
  - botão "Emitir recibo" nos lançamentos, aba "Recibos" e página de impressão (valor por extenso, dados da igreja, marca d'água CANCELADO, aviso de que dízimo e doação não são dedutíveis no IRPF);
  - emissor plugável: NFS-e prevista, mas desativada até haver provedor.
- Financeiro v2, Sprint 3 (repasse à sede, entre organizações):
  - percentual e base do repasse (dízimos, dízimos + ofertas ou total de entradas) na configuração financeira, só SUPER_ADMIN; `Organizacao.sede` marca a sede (uma só);
  - fechar o mês gera o repasse PENDENTE na mesma transação (a sede não repassa a si mesma; repasse PAGO nunca é recalculado); dá para gerar depois para um mês já fechado;
  - pagar lança a SAÍDA "Repasse à sede" (4.7) na igreja e a ENTRADA "Repasses recebidos" (3.5) na sede, na mesma transação e com os dois períodos abertos; esses lançamentos não são editáveis na tela comum;
  - aba "Repasses" no financeiro; selo "Sede" em Organizações.
- Financeiro v2, Sprint 2 (aprovação de despesas por alçada):
  - alçada por organização; despesa acima dela nasce "Aguardando aprovação" e só é paga depois de aprovada por outra pessoa com `financeiro:aprovar` (quem solicitou não aprova); rejeição exige motivo; tudo auditado;
  - pagar exige comprovante (imagem ou PDF, pasta `comprovantes`), respeita a trava de período e lança a SAÍDA no caixa na mesma transação; o lançamento gerado não é editável na tela comum;
  - aba "Aprovações" no financeiro; alçada no modal de metas (alterar exige `financeiro:aprovar`);
  - trava transacional (`pg_advisory_xact_lock`) entre o fechamento do mês e as escritas no caixa.
- PR #1 (`feat/portal-v2` → `master`) integrado e publicado na Vercel (https://iadmp-ma.vercel.app).
- Produção: schema do Financeiro v2 e setup aplicados (backup na branch Neon `backup-pre-financeiro-v2-2026-12-24`).
- Produção: tabela fiscal 2026 carregada como não conferida, com auditoria; aguarda conferência do contador.
- Impressão do admin sem barra lateral; informe da prebenda legível no papel.

## 2026-12-23
- Financeiro v2, Sprint 4B (prebenda pastoral):
  - beneficiários (CPF mascarado nas listas), tabela fiscal anual (sugestão 2026 marcada como "não conferida"), simulação e pagamento com IRRF 2026 (redutor da Lei 15.270/2025) e INSS opcional;
  - o pagamento lança o LÍQUIDO no caixa; o recolhimento (DARF 0588) lança IRRF+INSS do mês e marca RECOLHIDO, com trava contra duplicidade (409);
  - cancelamento lógico (CANCELADO, motivo, usuário e data), auditado; cancelados ficam fora de informe, relatório e obrigações;
  - informe de rendimentos imprimível (alerta de CNPJ ausente), relatório mensal e calendário de obrigações (DARF, EFD-Reinf, DCTFWeb, informe, ECF);
  - lançamentos gerados pela prebenda não podem ser editados nem apagados pela tela comum;
  - CNPJ da fonte pagadora na configuração financeira; aba "Prebenda" no painel; tudo exige `financeiro:aprovar`.
- Financeiro v2, Sprints 0 e 1: plano de contas (ITG 2002), fechamento mensal por organização com reabertura auditada, trava de período em lançamentos, pagamentos e estornos, abas no painel.
- Plano: Sprint 4B (prebenda, IRRF/INSS, informe de rendimentos, obrigações fiscais).
- Revisão estrutural (comportamento preservado):
  - código morto removido de `tenant.ts` e `auth-helpers.ts`;
  - `formatarMoeda` e `arredondar2` unificados;
  - imports relativos trocados pelo alias `@/`;
  - cores fixas trocadas por variáveis do tema;
  - `admin/layout.tsx` dividido em `admin-nav.ts` e `admin-nav-utils.ts`;
  - 13 botões só com ícone ganharam `aria-label`.
- Segurança:
  - status de usuário só pode ser alterado por quem tem nível superior (`canAssignRole`);
  - `limit` limitado a 2000 em `/api/membros` e `/api/usuarios`.
  - GETs de membros, usuários, financeiro (lançamento, campanha, categoria), liderança (lista, item, indicadores) e configuração de aniversariantes passam a exigir `modulo:visualizar` (403); o próprio usuário continua vendo o seu cadastro.
  - canais, pregações e versículos: leitura restrita à organização da congregação do usuário (`getEscopoOrganizacao`), com auditoria; vínculos extras em `UsuarioOrganizacao` não liberam mais outras organizações; exigem `comunicacao:visualizar` / `pregacoes:visualizar`. Modelos de liturgia: exigem `liturgia:visualizar` e perderam checagens redundantes.
  - liturgia e músicas: GETs exigem `liturgia:visualizar`; lista de liturgias filtra pela organização da congregação (não mais pelos vínculos) e nega outra organização; só o SUPER_ADMIN move liturgia entre organizações; `canManageOrganization` redundante removido (fica só `assertOrgAccess`).
  - validação Zod nas 29 rotas de escrita que gravavam sem validar: `lerCorpo(request, schema)` e `erroValidacao` (`@/lib/validacao-http`), schemas em `validations.ts`; tipo e tamanho dos campos, URLs sem `javascript:`/`data:` não-imagem, enums de status, JSON malformado vira 400 (antes 500).
  - GETs de avisos (lista e item), eventos (lista e item) e item da galeria passam a exigir `modulo:visualizar` (403).
  - GETs de item de banners, oportunidades e ministérios passam a exigir `modulo:visualizar` (as listas já exigiam).
  - painel de comunicação (`/api/comunicacao/dashboard`) passa a exigir `comunicacao:visualizar`.
- Limpeza: removidos 19 componentes antigos do site público sem uso (`layout/Navbar`, `layout/Footer`, `public/site/*` exceto `novosite.css`, `BannerCarousel` e outros) e o CSS órfão; o layout público é o `PortalShell`.
- `AGENTS.md`: regras de escopo multi-tenant e do Financeiro v2.
- Documentação reorganizada: índice em `docs/README.md`, docs substituídos movidos para `docs/arquivo/`, STATUS, DECISOES e CHANGELOG criados.

## 2026-12-22
- Agentes do Claude Code migrados para o formato reconhecido; `.gitattributes` força LF em `.sh`.

## 2026-12-15
- Comunicação: publicações, versículo diário, congregações inativas.
- Uploads migrados para o Neon Object Storage.
- Admin: notificações com assuntos dos chamados; ações de banners responsivas.

## 2026-12-14
- Kanban de tarefas, editor de banners com o Levi, tour de onboarding, logos das congregações por slug.

## 2026-11
- Financeiro: saúde financeira (score, previsão, reserva), orçamento, despesas pendentes, múltiplas campanhas por evento.
- `EventoFinanceiro` como fonte única do financeiro.
