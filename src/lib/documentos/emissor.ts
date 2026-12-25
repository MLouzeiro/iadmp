import { ErroFinanceiro } from '@/lib/financeiro-erro';

/**
 * Emissores de documentos fiscais/de quitação (Financeiro v2, Sprint 4).
 * O recibo é emitido pelo próprio sistema. A NFS-e fica como stub: quando a igreja
 * contratar um provedor (Focus NFe, NFE.io...), basta implementar `NfseEmissor.emitir`.
 */
export type TipoDocumento = 'RECIBO' | 'NFSE';

export interface ContextoEmissao {
  organizacaoId: string;
  numero: number;
  ano: number;
  valor: string;
  contribuinteNome: string;
  contribuinteDocumento: string | null;
  descricao: string;
}

export interface ResultadoEmissao {
  provedor: string | null;
  protocoloExterno: string | null;
}

export interface EmissorDocumento {
  readonly tipo: TipoDocumento;
  /** Valida pré-condições antes de reservar número (lança ErroFinanceiro). */
  verificarDisponivel(): void;
  emitir(ctx: ContextoEmissao): Promise<ResultadoEmissao>;
}

export class ReciboEmissor implements EmissorDocumento {
  readonly tipo = 'RECIBO' as const;
  verificarDisponivel() {}
  async emitir(): Promise<ResultadoEmissao> {
    return { provedor: null, protocoloExterno: null };
  }
}

export const NFSE_NAO_CONFIGURADA = 'NAO_CONFIGURADO';

export class NfseEmissor implements EmissorDocumento {
  readonly tipo = 'NFSE' as const;
  verificarDisponivel() {
    throw new ErroFinanceiro(400, 'NFS-e não configurada: contrate um provedor e configure a emissão antes de usar');
  }
  async emitir(): Promise<ResultadoEmissao> {
    this.verificarDisponivel();
    return { provedor: null, protocoloExterno: NFSE_NAO_CONFIGURADA };
  }
}

export function emissorPara(tipo: TipoDocumento): EmissorDocumento {
  return tipo === 'NFSE' ? new NfseEmissor() : new ReciboEmissor();
}
