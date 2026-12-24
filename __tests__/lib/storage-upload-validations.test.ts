/**
 * @jest-environment node
 */
// Testes das validações de upload em src/lib/storage.ts
// Foco: magic bytes, tamanho por finalidade, extensão mascarada, nome/pasta seguro, escopo.

const mockStoredFile = {
  findMany: jest.fn(),
  create: jest.fn(),
  updateMany: jest.fn(),
};
const mockStorageConfig = { findFirst: jest.fn() };
const mockStorageMeasurement = { findFirst: jest.fn(), create: jest.fn() };
const mockStorageAlert = { findFirst: jest.fn(), updateMany: jest.fn() };

jest.mock('@/lib/prisma', () => ({
  prisma: {
    storedFile: mockStoredFile,
    storageConfig: mockStorageConfig,
    storageMeasurement: mockStorageMeasurement,
    storageAlert: mockStorageAlert,
  },
}));

const mockRemove = jest.fn().mockResolvedValue(undefined);
const mockUpload = jest.fn();
const mockGetPublicUrl = jest.fn((path: string) => `https://storage.test/imagens/${path}`);

jest.mock('@/lib/object-storage', () => ({
  isStorageConfigured: jest.fn(() => true),
  uploadObject: mockUpload,
  removeObject: mockRemove,
  getPublicUrl: mockGetPublicUrl,
  STORAGE_BUCKET: 'imagens',
}));

import {
  detectarTipoReal,
  lerDimensoes,
  validarDimensoes,
  limiteDaPasta,
  sanitizarPasta,
  extrairPathDoUrl,
  removerArquivo,
  uploadArquivo,
  MIME_PERMITIDOS,
} from '@/lib/storage';

function pngBuffer(largura = 1, altura = 1): Buffer {
  const buf = Buffer.alloc(33);
  buf.writeUInt8(0x89, 0); buf.write('PNG', 1, 'ascii'); buf.writeUInt8(0x0d, 4); buf.writeUInt8(0x0a, 5);
  buf.writeUInt8(0x1a, 6); buf.writeUInt8(0x0a, 7);
  buf.writeUInt32BE(13, 8); buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(largura, 16); buf.writeUInt32BE(altura, 20);
  return buf;
}

function fileFrom(buffer: Buffer, name: string, type: string): File {
  return new File([new Uint8Array(buffer)], name, { type });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockStoredFile.findMany.mockResolvedValue([]);
  mockStorageConfig.findFirst.mockResolvedValue(null);
  mockStoredFile.create.mockResolvedValue({});
  mockStoredFile.updateMany.mockResolvedValue({ count: 0 });
  mockUpload.mockResolvedValue({ path: 'org-a/galeria/123_uuid.png', etag: 'e1' });
});

describe('detectarTipoReal (magic bytes)', () => {
  it('rejeita arquivo .png com conteúdo HTML (extensão mascarada)', () => {
    const html = Buffer.from('<!DOCTYPE html><html><body><script>alert(1)</script></body></html>');
    expect(detectarTipoReal(html)).not.toBe('image/png');
    expect(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/x-icon']).not.toContain(detectarTipoReal(html));
  });

  it('PDF é reconhecido como PDF (nunca como imagem); só a pasta comprovantes o aceita', () => {
    const pdf = Buffer.from('%PDF-1.4\n%%EOF');
    expect(detectarTipoReal(pdf)).toBe('application/pdf');
  });

  it('rejeita executável (MZ header)', () => {
    const exe = Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00');
    expect(detectarTipoReal(exe)).toBeNull();
  });

  it('detecta JPEG, PNG, GIF, WebP e ICO reais', () => {
    expect(detectarTipoReal(pngBuffer())).toBe('image/png');
    const jpeg = Buffer.alloc(12);
    jpeg[0] = 0xff; jpeg[1] = 0xd8; jpeg[2] = 0xff; jpeg[3] = 0xe0;
    expect(detectarTipoReal(jpeg)).toBe('image/jpeg');
    expect(detectarTipoReal(Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00\x00\x00\x00'))).toBe('image/gif');
    const webp = Buffer.alloc(16);
    webp.write('RIFF', 0, 'ascii'); webp.write('WEBP', 8, 'ascii');
    expect(detectarTipoReal(webp)).toBe('image/webp');
    const ico = Buffer.alloc(12);
    ico[0] = 0x00; ico[1] = 0x00; ico[2] = 0x01; ico[3] = 0x00; ico[4] = 0x01;
    expect(detectarTipoReal(ico)).toBe('image/x-icon');
  });

  it('rejeita SVG com <script> (sem sanitização)', () => {
    const svg = Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(detectarTipoReal(svg)).toBe('image/svg+xml');
    expect(MIME_PERMITIDOS).not.toContain('image/svg+xml');
  });
});

describe('limiteDaPasta (tamanho por finalidade)', () => {
  it('logo/favicon: 2 MB', () => {
    expect(limiteDaPasta('config')).toBe(2 * 1024 * 1024);
    expect(limiteDaPasta('favicon')).toBe(2 * 1024 * 1024);
  });
  it('galeria: 8 MB', () => {
    expect(limiteDaPasta('galeria')).toBe(8 * 1024 * 1024);
  });
  it('banners/eventos/pregações/site e padrão: 5 MB', () => {
    expect(limiteDaPasta('banners')).toBe(5 * 1024 * 1024);
    expect(limiteDaPasta('eventos')).toBe(5 * 1024 * 1024);
    expect(limiteDaPasta('pregacoes')).toBe(5 * 1024 * 1024);
    expect(limiteDaPasta('site')).toBe(5 * 1024 * 1024);
    expect(limiteDaPasta('desconhecida')).toBe(5 * 1024 * 1024);
  });
});

describe('sanitizarPasta (bloqueia path traversal)', () => {
  it('remove "../" e caracteres perigosos', () => {
    expect(sanitizarPasta('../../etc')).toBe('etc');
    expect(sanitizarPasta('..\\..\\windows')).toBe('windows');
    expect(sanitizarPasta('Confi g..!')).toBe('confi-g');
  });
  it('pasta vazia vira geral', () => {
    expect(sanitizarPasta('')).toBe('geral');
    expect(sanitizarPasta('///')).toBe('geral');
  });
});

describe('lerDimensoes e validarDimensoes', () => {
  it('lê dimensões de PNG', () => {
    expect(lerDimensoes(pngBuffer(800, 200), 'image/png')).toEqual({ largura: 800, altura: 200 });
  });
  it('banner vertical é rejeitado', () => {
    expect(validarDimensoes('banners', { largura: 200, altura: 800 })).toContain('proporção larga');
  });
  it('banner horizontal é aceito', () => {
    expect(validarDimensoes('banners', { largura: 800, altura: 200 })).toBeNull();
  });
  it('favicon não quadrado é rejeitado; quadrado é aceito', () => {
    expect(validarDimensoes('favicon', { largura: 64, altura: 32 })).toContain('quadrado');
    expect(validarDimensoes('favicon', { largura: 64, altura: 64 })).toBeNull();
  });
  it('lado acima de 8000px é rejeitado', () => {
    expect(validarDimensoes('galeria', { largura: 9000, altura: 100 })).toContain('8000');
  });
});

describe('uploadArquivo (nome seguro e escopo do arquivo antigo)', () => {
  it('gera path com uuid no servidor e descarta o nome original', async () => {
    const resultado = await uploadArquivo({
      organizacaoId: 'org-a',
      arquivo: fileFrom(pngBuffer(4, 4), 'MALICIOUS_NAME<script>.png', 'image/png'),
      pasta: 'galeria',
    });
    expect(resultado.ok).toBe(true);
    const chamada = mockUpload.mock.calls[0][0] as string;
    expect(chamada).toMatch(/^org-a\/galeria\/\d+_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/);
    expect(chamada).not.toContain('MALICIOUS');
  });

  it('envia contentType real detectado, não o do navegador', async () => {
    await uploadArquivo({
      organizacaoId: 'org-a',
      arquivo: fileFrom(pngBuffer(4, 4), 'foto.png', 'application/octet-stream'),
    });
    const contentType = mockUpload.mock.calls[0][2] as string;
    expect(contentType).toBe('image/png');
  });

  it('remove o arquivo antigo da mesma organização após substituição', async () => {
    const { STORAGE_BUCKET } = jest.requireMock('@/lib/object-storage') as { STORAGE_BUCKET: string };
    mockStoredFile.create.mockResolvedValue({});
    await uploadArquivo({
      organizacaoId: 'org-a',
      arquivo: fileFrom(pngBuffer(4, 4), 'nova.png', 'image/png'),
      pasta: 'galeria',
      oldUrl: `https://storage.test/${STORAGE_BUCKET}/org-a/galeria/antiga.png`,
    });
    expect(mockRemove).toHaveBeenCalledWith('org-a/galeria/antiga.png');
    expect(mockStoredFile.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ path: 'org-a/galeria/antiga.png' }),
      })
    );
  });

  it('NÃO remove arquivo antigo de outra organização (escopo)', async () => {
    const { STORAGE_BUCKET } = jest.requireMock('@/lib/object-storage') as { STORAGE_BUCKET: string };
    await uploadArquivo({
      organizacaoId: 'org-a',
      arquivo: fileFrom(pngBuffer(4, 4), 'nova.png', 'image/png'),
      pasta: 'galeria',
      oldUrl: `https://storage.test/${STORAGE_BUCKET}/org-b/galeria/antiga.png`,
    });
    expect(mockRemove).not.toHaveBeenCalled();
    expect(mockStoredFile.updateMany).not.toHaveBeenCalled();
  });

  it('rejeita acima do limite da pasta (favicon 2 MB)', async () => {
    const grande = Buffer.concat([pngBuffer(4, 4), Buffer.alloc(2 * 1024 * 1024 + 1)]);
    const resultado = await uploadArquivo({
      organizacaoId: 'org-a',
      arquivo: fileFrom(grande, 'favicon.png', 'image/png'),
      pasta: 'favicon',
    });
    expect(resultado.ok).toBe(false);
    expect(resultado.codigo).toBe('GRANDE_DEMAIS');
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it('rejeita favicon não quadrado', async () => {
    const resultado = await uploadArquivo({
      organizacaoId: 'org-a',
      arquivo: fileFrom(pngBuffer(64, 32), 'favicon.png', 'image/png'),
      pasta: 'favicon',
    });
    expect(resultado.ok).toBe(false);
    expect(resultado.codigo).toBe('DIMENSOES_INVALIDAS');
    expect(mockUpload).not.toHaveBeenCalled();
  });
});

describe('extrairPathDoUrl', () => {
  it('extrai path após o bucket', () => {
    const { STORAGE_BUCKET } = jest.requireMock('@/lib/object-storage') as { STORAGE_BUCKET: string };
    expect(extrairPathDoUrl(`https://x.test/${STORAGE_BUCKET}/org-a/banners/foto.png`))
      .toBe('org-a/banners/foto.png');
  });
  it('retorna null para URL externa', () => {
    expect(extrairPathDoUrl('https://externo.test/foto.png')).toBeNull();
  });
});

describe('removerArquivo', () => {
  it('remove do bucket e desativa o registro', async () => {
    await removerArquivo('org-a/galeria/antiga.png');
    expect(mockRemove).toHaveBeenCalledWith('org-a/galeria/antiga.png');
    expect(mockStoredFile.updateMany).toHaveBeenCalledWith({
      where: { bucket: 'imagens', path: 'org-a/galeria/antiga.png' },
      data: { ativo: false },
    });
  });
});

describe('PDF de comprovante (Sprint 2)', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { detectarTipoReal, tipoPermitido } = require('@/lib/storage');
  const pdf = Buffer.from('%PDF-1.7\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\n', 'latin1');

  it('reconhece PDF pela assinatura %PDF-', () => {
    expect(detectarTipoReal(pdf)).toBe('application/pdf');
  });

  it('upload: PDF com extensão .png na galeria é recusado; na pasta comprovantes vira .pdf', async () => {
    const recusado = await uploadArquivo({ organizacaoId: 'org-a', arquivo: fileFrom(pdf, 'foto.png', 'image/png'), pasta: 'galeria' });
    expect(recusado.ok).toBe(false);
    expect(recusado.codigo).toBe('TIPO_INVALIDO');
    const aceito = await uploadArquivo({ organizacaoId: 'org-a', arquivo: fileFrom(pdf, 'nota.pdf', 'application/pdf'), pasta: 'comprovantes' });
    expect(aceito.ok).toBe(true);
    const chamada = mockUpload.mock.calls.at(-1);
    expect(chamada?.[0]).toMatch(/^org-a\/comprovantes\/.+\.pdf$/);
    expect(chamada?.[2]).toBe('application/pdf');
  });

  it('PDF só é aceito na pasta comprovantes; imagens continuam aceitas em qualquer pasta', () => {
    expect(tipoPermitido('application/pdf', 'comprovantes')).toBe(true);
    expect(tipoPermitido('application/pdf', 'galeria')).toBe(false);
    expect(tipoPermitido('application/pdf', 'geral')).toBe(false);
    expect(tipoPermitido('image/png', 'galeria')).toBe(true);
    expect(tipoPermitido('image/svg+xml', 'comprovantes')).toBe(false);
    expect(tipoPermitido(null, 'comprovantes')).toBe(false);
  });
});
