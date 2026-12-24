import { prisma } from '@/lib/prisma';
import {
  getPublicUrl,
  isStorageConfigured,
  removeObject,
  STORAGE_BUCKET,
  uploadObject,
} from '@/lib/object-storage';

import { randomUUID } from 'crypto';

// ---------- Tipos ----------
export type NivelAlerta = 'NORMAL' | 'ATENCAO' | 'CRITICO' | 'URGENTE' | 'CHEIO' | 'INDISPONIVEL';

export interface ResumoUso {
  totalBytes: number;
  fileCount: number;
  buckets: Record<string, { bytes: number; count: number }>;
  fonte: 'INVENTARIO' | 'API_OFICIAL';
  ultimaMedicao: string | null;
  integraao: 'NORMAL' | 'INDISPONIVEL' | 'CONFIG_INCOMPLETA' | 'ERRO';
  observacao?: string;
}

export interface ConfigLimites {
  limiteBytes: number;
  alertaAtencao: number;
  alertaCritico: number;
  alertaUrgente: number;
}

export const LIMITES_PADRAO: ConfigLimites = {
  limiteBytes: 1024 * 1024 * 1024, // 1 GB — configurável, NÃO é cota real do provedor
  alertaAtencao: 70,
  alertaCritico: 85,
  alertaUrgente: 95,
};

// ---------- Upload ----------
// SVG é bloqueado: não há sanitização de SVG neste projeto (risco de XSS).
export const MIME_PERMITIDOS = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/x-icon',
  'image/vnd.microsoft.icon',
];

// PDF só nas pastas de documentos (comprovantes de despesa). Ele é servido pela URL pública
// do storage, em outro domínio, e a assinatura %PDF- é conferida no conteúdo.
export const PASTAS_COM_PDF = ['comprovantes'];

export function tipoPermitido(tipoReal: string | null, pasta?: string | null): tipoReal is string {
  if (!tipoReal) return false;
  if (MIME_PERMITIDOS.includes(tipoReal)) return true;
  return tipoReal === 'application/pdf' && PASTAS_COM_PDF.includes(pasta || '');
}

// Limite de tamanho por finalidade (pasta). Pasta desconhecida usa o padrão.
export const LIMITE_PADRAO_BYTES = 5 * 1024 * 1024; // 5 MB
export const LIMITE_POR_PASTA: Record<string, number> = {
  config: 2 * 1024 * 1024, // logo / identidade: 2 MB
  favicon: 2 * 1024 * 1024, // favicon: 2 MB
  galeria: 8 * 1024 * 1024, // fotos de galeria: 8 MB
  banners: 5 * 1024 * 1024,
  eventos: 5 * 1024 * 1024,
  pregacoes: 5 * 1024 * 1024,
  site: 5 * 1024 * 1024,
  comprovantes: 8 * 1024 * 1024, // nota fiscal / recibo (imagem ou PDF): 8 MB
};

export function limiteDaPasta(pasta?: string): number {
  if (!pasta) return LIMITE_PADRAO_BYTES;
  return LIMITE_POR_PASTA[pasta] ?? LIMITE_PADRAO_BYTES;
}

/** Normaliza a pasta para um slug seguro (bloqueia path traversal). */
export function sanitizarPasta(pasta?: string | null): string {
  const slug = (pasta || 'geral')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'geral';
}

/** Detecta o tipo REAL do arquivo pelo conteúdo (magic bytes). Retorna null se desconhecido. */
export function detectarTipoReal(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  const b = buffer;
  if (b.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.subarray(0, 3).toString('ascii') === 'GIF') return 'image/gif';
  if (b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (b[0] === 0x00 && b[1] === 0x00 && b[2] === 0x01 && b[3] === 0x00) return 'image/x-icon';
  const head = b.subarray(0, 512).toString('utf8').toLowerCase();
  if (head.includes('<svg') || head.includes('<?xml')) return 'image/svg+xml';
  return null;
}

export interface Dimensoes {
  largura: number;
  altura: number;
}

/** Lê as dimensões de uma imagem (JPEG, PNG, GIF, WebP, ICO). Retorna null se não conseguir. */
export function lerDimensoes(buffer: Buffer, mime: string): Dimensoes | null {
  const b = buffer;
  try {
    if (mime === 'image/png' && b.length >= 24) {
      return { largura: b.readUInt32BE(16), altura: b.readUInt32BE(20) };
    }
    if (mime === 'image/gif' && b.length >= 10) {
      return { largura: b.readUInt16LE(6), altura: b.readUInt16LE(8) };
    }
    if (mime === 'image/x-icon' && b.length >= 8) {
      return { largura: (b[6] || 256), altura: (b[7] || 256) };
    }
    if (mime === 'image/jpeg') {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const marker = b[i + 1];
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { largura: b.readUInt16BE(i + 7), altura: b.readUInt16BE(i + 5) };
        }
        const len = b.readUInt16BE(i + 2);
        i += 2 + len;
      }
      return null;
    }
    if (mime === 'image/webp' && b.length >= 30) {
      const formato = b.subarray(12, 16).toString('ascii');
      if (formato === 'VP8 ') {
        return { largura: b.readUInt16LE(26) & 0x3fff, altura: b.readUInt16LE(28) & 0x3fff };
      }
      if (formato === 'VP8L') {
        const bits = b.readUInt32LE(21);
        return { largura: (bits & 0x3fff) + 1, altura: ((bits >> 14) & 0x3fff) + 1 };
      }
      if (formato === 'VP8X') {
        return { largura: b.readUIntLE(24, 3) + 1, altura: b.readUIntLE(27, 3) + 1 };
      }
    }
  } catch {
    return null;
  }
  return null;
}

const DIMENSAO_MAX_LADO = 8000;

/** Regras de dimensão por finalidade. Retorna mensagem de erro ou null se OK. */
export function validarDimensoes(pasta: string, dims: Dimensoes | null): string | null {
  if (!dims) return null;
  if (dims.largura > DIMENSAO_MAX_LADO || dims.altura > DIMENSAO_MAX_LADO) {
    return `Imagem muito grande (${dims.largura}x${dims.altura}px). Máximo: ${DIMENSAO_MAX_LADO}px por lado.`;
  }
  if (pasta === 'banners' && dims.altura > dims.largura) {
    return 'Banner deve ter proporção larga (largura maior que a altura).';
  }
  if (pasta === 'favicon' && dims.largura !== dims.altura) {
    return 'Favicon deve ser quadrado (largura igual à altura).';
  }
  return null;
}

const EXTENSAO_POR_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/x-icon': '.ico',
  'image/vnd.microsoft.icon': '.ico',
  'application/pdf': '.pdf',
};

export interface ResultadoUpload {
  ok: boolean;
  url?: string;
  path?: string;
  sizeBytes?: number;
  erro?: string;
  codigo?: 'SEM_ESPACO' | 'TIPO_INVALIDO' | 'GRANDE_DEMAIS' | 'DIMENSOES_INVALIDAS' | 'ERRO_INTERNO' | 'NAO_CONFIGURADO';
}

export function sanitizarNomeArquivo(nome: string): string {
  return nome
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 100);
}

export async function verificarEspacoAntesDeUpload(
  organizacaoId: string
): Promise<{ permite: boolean; motivo?: string; nivel?: NivelAlerta }> {
  const uso = await coletarUso(organizacaoId);
  if (uso.integraao !== 'NORMAL' && uso.integraao !== 'CONFIG_INCOMPLETA') {
    // Monitoramento indisponível: política segura = permitir mas registrar.
    // Não afirmamos falsamente que há espaço.
    return { permite: true };
  }

  const config = await obterConfigLimites(organizacaoId);
  const pct = config.limiteBytes > 0 ? (uso.totalBytes / config.limiteBytes) * 100 : 0;

  if (pct >= 100) {
    return {
      permite: false,
      motivo: 'Armazenamento cheio. Novos uploads podem falhar. Libere espaço antes de continuar.',
      nivel: 'CHEIO',
    };
  }
  if (pct >= config.alertaUrgente) {
    return {
      permite: true,
      motivo: 'Armazenamento em nível urgente (≥95%). Considere liberar espaço antes de novos uploads não essenciais.',
      nivel: 'URGENTE',
    };
  }
  return { permite: true };
}

export async function uploadArquivo(params: {
  organizacaoId: string;
  arquivo: File;
  pasta?: string;
  entityTipo?: string;
  entityId?: string;
  uploadedById?: string;
  oldUrl?: string | null;
}): Promise<ResultadoUpload> {
  const { organizacaoId, arquivo, pasta: pastaBruta = 'geral', entityTipo, entityId, uploadedById, oldUrl } = params;
  const pasta = sanitizarPasta(pastaBruta);

  if (!isStorageConfigured()) {
    return { ok: false, erro: 'Armazenamento não configurado.', codigo: 'NAO_CONFIGURADO' };
  }

  const buffer = Buffer.from(await arquivo.arrayBuffer());

  // Validação do tipo REAL pelo conteúdo (magic bytes) — não confiar no navegador
  const tipoReal = detectarTipoReal(buffer);
  if (!tipoPermitido(tipoReal, pasta)) {
    const aceitaPdf = PASTAS_COM_PDF.includes(pasta || '');
    const motivo = tipoReal === 'image/svg+xml'
      ? 'SVG não é permitido por segurança.'
      : `Conteúdo não reconhecido como ${aceitaPdf ? 'imagem ou PDF' : 'imagem (JPEG, PNG, WebP, GIF ou ICO)'}. Recebido: ${arquivo.type || 'desconhecido'}.`;
    return {
      ok: false,
      erro: `Tipo de arquivo não permitido. ${motivo}`,
      codigo: 'TIPO_INVALIDO',
    };
  }

  // Validação de tamanho por finalidade
  const limiteBytes = limiteDaPasta(pasta);
  if (arquivo.size > limiteBytes) {
    return {
      ok: false,
      erro: `Arquivo muito grande (${(arquivo.size / 1024 / 1024).toFixed(1)} MB). Máximo para "${pasta}": ${limiteBytes / 1024 / 1024} MB.`,
      codigo: 'GRANDE_DEMAIS',
    };
  }

  // Dimensões por finalidade
  const dims = lerDimensoes(buffer, tipoReal);
  const erroDims = validarDimensoes(pasta, dims);
  if (erroDims) {
    return { ok: false, erro: erroDims, codigo: 'DIMENSOES_INVALIDAS' };
  }

  // Bloqueio se armazenamento cheio
  const espaco = await verificarEspacoAntesDeUpload(organizacaoId);
  if (!espaco.permite) {
    return { ok: false, erro: espaco.motivo, codigo: 'SEM_ESPACO' };
  }

  // Nome gerado NO SERVIDOR (uuid + extensão segura); nome original é descartado do path
  const ext = EXTENSAO_POR_MIME[tipoReal] || '';
  const path = `${organizacaoId}/${pasta}/${Date.now()}_${randomUUID()}${ext}`;

  try {
    const enviado = await uploadObject(path, buffer, tipoReal);
    const urlPublica = getPublicUrl(enviado.path);

    // Registrar no inventário (StoredFile)
    try {
      await prisma.storedFile.create({
        data: {
          organizacaoId,
          bucket: STORAGE_BUCKET,
          path: enviado.path,
          fileName: arquivo.name || 'arquivo',
          sizeBytes: arquivo.size,
          contentType: tipoReal,
          etag: enviado.etag,
          entityTipo: entityTipo || null,
          entityId: entityId || null,
          uploadedById: uploadedById || null,
        },
      });
    } catch {
      // Upload ok no provedor mas falhou registro — não bloquear, mas logar
      console.warn('[storage] Upload ok mas falhou registrar StoredFile para', enviado.path);
    }

    // Substituição: remover o arquivo antigo (bucket + registro) sem deixar órfãos
    if (oldUrl) {
      const pathAntigo = extrairPathDoUrl(oldUrl);
      if (pathAntigo && pathAntigo.startsWith(`${organizacaoId}/`) && pathAntigo !== enviado.path) {
        try {
          await removerArquivo(pathAntigo);
        } catch {
          // Falha ao remover o antigo não deve invalidar o novo upload
          console.warn('[storage] Falhou remover arquivo antigo:', pathAntigo);
        }
      }
    }

    return { ok: true, url: urlPublica, path: enviado.path, sizeBytes: arquivo.size };
  } catch (e) {
    const err = e as { message?: string; name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
    const msg = `${err.message || ''} ${err.Code || ''} ${err.name || ''}`;
    const msgLower = msg.toLowerCase();
    const status = err.$metadata?.httpStatusCode;

    if (msgLower.includes('fetch failed') || msgLower.includes('enotfound') || msgLower.includes('getaddrinfo') || msgLower.includes('econnrefused') || msgLower.includes('timeout')) {
      return {
        ok: false,
        erro: 'Armazenamento indisponível: o servidor de imagens não respondeu. Verifique a configuração do serviço de armazenamento.',
        codigo: 'NAO_CONFIGURADO',
      };
    }
    if (status === 401 || status === 403 || msgLower.includes('accessdenied') || msgLower.includes('invalidaccesskeyid') || msgLower.includes('signaturedoesnotmatch')) {
      return {
        ok: false,
        erro: 'Armazenamento indisponível: credenciais do serviço de imagens foram rejeitadas.',
        codigo: 'NAO_CONFIGURADO',
      };
    }
    if (status === 507 || status === 413 || msgLower.includes('exceeded') || msgLower.includes('quota') || msgLower.includes('limit')) {
      await registrarAlertaNivel(organizacaoId, 100, 'Armazenamento cheio (falha no upload)', 'O upload falhou por possível esgotamento de cota no provedor.', ['Verifique arquivos grandes e duplicados', 'Considere comprimir imagens', 'Não é recomendado excluir automaticamente']);
      return { ok: false, erro: 'Upload falhou: possível esgotamento de espaço no armazenamento.', codigo: 'SEM_ESPACO' };
    }
    return { ok: false, erro: 'Erro no upload. Tente novamente em instantes.', codigo: 'ERRO_INTERNO' };
  }
}

/** Extrai o path do objeto a partir de uma URL pública do bucket. */
export function extrairPathDoUrl(url: string): string | null {
  try {
    const parsed = new URL(url, 'http://placeholder.local');
    const segments = parsed.pathname.split('/').filter(Boolean);
    const bucketIndex = segments.indexOf(STORAGE_BUCKET);
    if (bucketIndex === -1) return null;
    const path = segments.slice(bucketIndex + 1).join('/');
    return path || null;
  } catch {
    return null;
  }
}

/** Remove o arquivo do bucket e marca o registro como inativo (sem DELETE físico do registro). */
export async function removerArquivo(path: string): Promise<void> {
  await removeObject(path);
  await prisma.storedFile.updateMany({
    where: { bucket: STORAGE_BUCKET, path },
    data: { ativo: false },
  });
}

// ---------- Coleta de uso ----------
export async function obterConfigLimites(organizacaoId?: string): Promise<ConfigLimites> {
  try {
    // Tenta config específica da organização, senão global, senão padrão
    const especifica = organizacaoId
      ? await prisma.storageConfig.findFirst({ where: { organizacaoId, ativo: true } })
      : null;
    const global = await prisma.storageConfig.findFirst({ where: { organizacaoId: null, ativo: true } });
    const cfg = especifica || global;
    if (!cfg) return LIMITES_PADRAO;
    return {
      limiteBytes: Number(cfg.limiteBytes),
      alertaAtencao: cfg.alertaAtencao,
      alertaCritico: cfg.alertaCritico,
      alertaUrgente: cfg.alertaUrgente,
    };
  } catch {
    return LIMITES_PADRAO;
  }
}

export async function coletarUso(organizacaoId?: string): Promise<ResumoUso> {
  const vazio: ResumoUso = {
    totalBytes: 0,
    fileCount: 0,
    buckets: {},
    fonte: 'INVENTARIO',
    ultimaMedicao: null,
    integraao: 'INDISPONIVEL',
  };

  if (!isStorageConfigured()) {
    return { ...vazio, integraao: 'CONFIG_INCOMPLETA', observacao: 'Armazenamento não configurado. Defina as variáveis de ambiente.' };
  }

  try {
    const where = organizacaoId ? { organizacaoId, ativo: true } : { ativo: true };
    const files = await prisma.storedFile.findMany({
      where,
      select: { sizeBytes: true, bucket: true },
    });

    if (files.length === 0) {
      // Sem arquivos registrados — pode ser real (novo) ou falha de leitura anterior.
      // Verificamos última medição para distinguir.
      const ultima = await prisma.storageMeasurement.findFirst({
        where: organizacaoId ? { organizacaoId } : { organizacaoId: null },
        orderBy: { medidoEm: 'desc' },
      });
      return {
        totalBytes: 0,
        fileCount: 0,
        buckets: {},
        fonte: 'INVENTARIO',
        ultimaMedicao: ultima?.medidoEm.toISOString() || null,
        integraao: 'NORMAL',
        observacao: 'Inventário vazio (nenhum arquivo registrado no sistema).',
      };
    }

    const buckets: Record<string, { bytes: number; count: number }> = {};
    let total = 0;
    for (const f of files) {
      total += f.sizeBytes;
      if (!buckets[f.bucket]) buckets[f.bucket] = { bytes: 0, count: 0 };
      buckets[f.bucket].bytes += f.sizeBytes;
      buckets[f.bucket].count += 1;
    }

    // Registrar medição histórica
    try {
      await prisma.storageMeasurement.create({
        data: {
          organizacaoId: organizacaoId || null,
          totalBytes: BigInt(total),
          fileCount: files.length,
          buckets,
          fonte: 'INVENTARIO',
        },
      });
    } catch {
      // Não bloquear se falhar registrar histórico
    }

    return {
      totalBytes: total,
      fileCount: files.length,
      buckets,
      fonte: 'INVENTARIO',
      ultimaMedicao: new Date().toISOString(),
      integraao: 'NORMAL',
      observacao: 'Uso calculado a partir do inventário interno (StoredFile). Pode não refletir arquivos fora do sistema.',
    };
  } catch (e) {
    return { ...vazio, integraao: 'ERRO', observacao: `Falha ao consultar uso: ${(e as Error).message}` };
  }
}

// ---------- Alertas ----------
function nivelDoPercentual(pct: number, cfg: ConfigLimites): NivelAlerta | null {
  if (pct >= 100) return 'CHEIO';
  if (pct >= cfg.alertaUrgente) return 'URGENTE';
  if (pct >= cfg.alertaCritico) return 'CRITICO';
  if (pct >= cfg.alertaAtencao) return 'ATENCAO';
  return null;
}

function nivelNumerico(n: NivelAlerta): number {
  switch (n) {
    case 'ATENCAO': return 70;
    case 'CRITICO': return 85;
    case 'URGENTE': return 95;
    case 'CHEIO': return 100;
    default: return 0;
  }
}

export function gerarSugestoes(nivel: NivelAlerta, uso: ResumoUso, config: ConfigLimites): string[] {
  const pct = config.limiteBytes > 0 ? Math.round((uso.totalBytes / config.limiteBytes) * 100) : 0;
  switch (nivel) {
    case 'ATENCAO':
      return [
        'Identifique imagens grandes no módulo de limpeza.',
        'Revise banners antigos e versões duplicadas.',
        'Comprima imagens antes de novos uploads (WebP é mais leve).',
        `Consumo atual: ${pct}% de ${(config.limiteBytes / 1024 / 1024 / 1024).toFixed(2)} GB configurados.`,
      ];
    case 'CRITICO':
      return [
        'Priorize compressão de imagens já enviadas.',
        'Arquive arquivos antigos que não são mais exibidos.',
        uso.fileCount > 0
          ? `Há ${uso.fileCount} arquivos registrados; identifique os maiores antes de remover.`
          : 'Verifique a distribuição por congregação quando disponível.',
        'Se houver histórico suficiente, avalie a tendência de crescimento.',
      ];
    case 'URGENTE':
      return [
        'Novos uploads podem falhar se a cota se esgotar.',
        'Considere suspender uploads não essenciais temporariamente.',
        'Revise arquivos dispensáveis antes de removê-los.',
        'Avalie otimização, arquivamento ou outro serviço de armazenamento (pode gerar cobrança — requer autorização).',
        'Não migre arquivos automaticamente.',
      ];
    case 'CHEIO':
      return [
        'Alerta urgente: armazenamento cheio ou possível esgotamento.',
        'Novos uploads provavelmente falharão.',
        'Revise arquivos grandes, duplicados e antigos.',
        'Procedimento seguro: primeiro diagnostique, depois remova com confirmação — nunca exclua automaticamente.',
        'Mudar de plano ou serviço pode gerar cobrança e exige autorização.',
      ];
    default:
      return [];
  }
}

export async function registrarAlertaNivel(
  organizacaoId: string | null,
  nivel: number,
  titulo: string,
  mensagem: string,
  sugestoes: string[],
  fonte = 'INVENTARIO'
): Promise<void> {
  // Evitar duplicado: se já existe ATIVO com mesmo nível e organização, não criar novo
  const existente = await prisma.storageAlert.findFirst({
    where: { organizacaoId, nivel, status: 'ATIVO' },
  });
  if (existente) return;

  // Registrar recuperação: se havia alerta ATIVO de nível maior, marcar como RESOLVIDO
  await prisma.storageAlert.updateMany({
    where: { organizacaoId, status: 'ATIVO', nivel: { gt: nivel } },
    data: { status: 'RESOLVIDO', resolvidoEm: new Date() },
  });

  await prisma.storageAlert.create({
    data: {
      organizacaoId,
      nivel,
      titulo,
      mensagem,
      sugestoes,
      fonte,
      status: 'ATIVO',
    },
  });
}

export async function avaliarEAlertar(organizacaoId?: string): Promise<{ nivel: NivelAlerta; pct: number; alertaCriado: boolean }> {
  const uso = await coletarUso(organizacaoId);
  const config = await obterConfigLimites(organizacaoId);

  if (uso.integraao !== 'NORMAL') {
    return { nivel: 'INDISPONIVEL', pct: 0, alertaCriado: false };
  }

  const pct = config.limiteBytes > 0 ? (uso.totalBytes / config.limiteBytes) * 100 : 0;
  const nivel = nivelDoPercentual(pct, config);

  let alertaCriado = false;
  if (nivel) {
    const n = nivelNumerico(nivel);
    const antes = await prisma.storageAlert.findFirst({
      where: { organizacaoId: organizacaoId || null, nivel: n, status: 'ATIVO' },
    });
    if (!antes) {
      await registrarAlertaNivel(
        organizacaoId || null,
        n,
        `Armazenamento em nível ${nivel} (${Math.round(pct)}%)`,
        `O uso do armazenamento atingiu ${Math.round(pct)}% do limite configurado.`,
        gerarSugestoes(nivel, uso, config)
      );
      alertaCriado = true;
    }
  } else {
    // Recuperação: marcar alertas ATIVO como RESOLVIDO se voltou a normal
    await prisma.storageAlert.updateMany({
      where: { organizacaoId: organizacaoId || null, status: 'ATIVO' },
      data: { status: 'RESOLVIDO', resolvidoEm: new Date() },
    });
  }

  return { nivel: nivel || 'NORMAL', pct: Math.round(pct * 10) / 10, alertaCriado };
}

// ---------- Limpeza (diagnóstico) ----------
export interface CandidatoLimpeza {
  id: string;
  fileName: string;
  sizeBytes: number;
  path: string;
  bucket: string;
  createdAt: string;
  organizacaoId: string;
  organizacaoNome: string;
  entityTipo: string | null;
  entityId: string | null;
  possivelDuplicado: boolean;
}

export async function listarCandidatosLimpeza(
  organizacaoId?: string,
  limite = 50
): Promise<CandidatoLimpeza[]> {
  const where = organizacaoId ? { organizacaoId, ativo: true } : { ativo: true };
  const files = await prisma.storedFile.findMany({
    where,
    include: { organizacao: { select: { nome: true } } },
    orderBy: { sizeBytes: 'desc' },
    take: limite,
  });

  // Detectar duplicados por nome+size
  const contagem = new Map<string, number>();
  for (const f of files) {
    const key = `${f.fileName}:${f.sizeBytes}`;
    contagem.set(key, (contagem.get(key) || 0) + 1);
  }

  return files.map((f) => ({
    id: f.id,
    fileName: f.fileName,
    sizeBytes: f.sizeBytes,
    path: f.path,
    bucket: f.bucket,
    createdAt: f.createdAt.toISOString(),
    organizacaoId: f.organizacaoId,
    organizacaoNome: f.organizacao.nome,
    entityTipo: f.entityTipo,
    entityId: f.entityId,
    possivelDuplicado: (contagem.get(`${f.fileName}:${f.sizeBytes}`) || 0) > 1,
  }));
}
