import PLANO_PADRAO from '@/data/plano-contas-padrao.json';

/** Plano de contas (ITG 2002) — criação do plano padrão e regras de hierarquia. */
export interface ContaPadrao {
  codigo: string;
  nome: string;
  tipo: 'RECEITA' | 'DESPESA' | 'ATIVO' | 'PASSIVO';
  pai?: string;
}

export const PLANO_CONTAS_PADRAO = PLANO_PADRAO as ContaPadrao[];

export type ContaClient = {
  contaContabil: {
    count: (args: { where: { organizacaoId: string } }) => Promise<number>;
    create: (args: { data: Record<string, unknown>; select: { id: true } }) => Promise<{ id: string }>;
  };
};

/** Cria o plano padrão se a organização ainda não tiver contas. Retorna quantas contas criou. */
export async function criarPlanoPadrao(tx: ContaClient, organizacaoId: string): Promise<number> {
  if ((await tx.contaContabil.count({ where: { organizacaoId } })) > 0) return 0;
  const ids: Record<string, string> = {};
  for (const conta of PLANO_CONTAS_PADRAO) {
    const criada = await tx.contaContabil.create({
      data: { organizacaoId, codigo: conta.codigo, nome: conta.nome, tipo: conta.tipo, paiId: conta.pai ? ids[conta.pai] : null },
      select: { id: true },
    });
    ids[conta.codigo] = criada.id;
  }
  return PLANO_CONTAS_PADRAO.length;
}

/** A conta filha deve ter código prefixado pelo código do pai e o mesmo tipo. */
export function validarHierarquia(
  filha: { codigo: string; tipo: string },
  pai: { codigo: string; tipo: string } | null
): string | null {
  if (!pai) return null;
  if (pai.tipo !== filha.tipo) return 'A conta deve ter o mesmo tipo da conta pai';
  if (!filha.codigo.startsWith(`${pai.codigo}.`)) return `O código deve começar com ${pai.codigo}.`;
  return null;
}
