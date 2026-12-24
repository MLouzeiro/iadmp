/**
 * @jest-environment node
 */

jest.mock('@/lib/auth-helpers', () => ({ requireAuth: jest.fn() }));
jest.mock('@/lib/storage', () => ({ uploadArquivo: jest.fn() }));
jest.mock('@/lib/audit', () => ({ writeAudit: jest.fn() }));
jest.mock('@/lib/tenant', () => ({
  ORG_FORBIDDEN: 'ORG_FORBIDDEN',
  ORG_REQUIRED: 'ORG_REQUIRED',
  resolveOrgScope: jest.fn(),
  resolveTargetOrgId: jest.fn(),
}));

import { POST } from '@/app/api/upload/route';
import { requireAuth } from '@/lib/auth-helpers';
import { uploadArquivo } from '@/lib/storage';
import { resolveOrgScope, resolveTargetOrgId } from '@/lib/tenant';

function requestWithUpload(organizacaoId: string) {
  const formData = new FormData();
  formData.append('arquivo', new File(['image'], 'foto.png', { type: 'image/png' }));
  formData.append('organizacaoId', organizacaoId);
  return new Request('http://localhost/api/upload', { method: 'POST', body: formData });
}

beforeEach(() => jest.clearAllMocks());

describe('POST /api/upload', () => {
  it('retorna 401 sem sessão', async () => {
    (requireAuth as jest.Mock).mockRejectedValue(new Error('UNAUTHORIZED'));

    const response = await POST(requestWithUpload('org-a') as never);

    expect(response.status).toBe(401);
    expect(uploadArquivo).not.toHaveBeenCalled();
  });

  it('retorna 403 quando não-MASTER solicita organização fora do escopo', async () => {
    (requireAuth as jest.Mock).mockResolvedValue({ id: 'u1', role: 'ADMIN_IGREJA' });
    (resolveOrgScope as jest.Mock).mockImplementation(() => { throw new Error('ORG_FORBIDDEN'); });

    const response = await POST(requestWithUpload('org-b') as never);

    expect(response.status).toBe(403);
    expect(resolveOrgScope).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1' }), 'org-b');
    expect(uploadArquivo).not.toHaveBeenCalled();
  });

  it('usa a organização validada da sessão para não-MASTER', async () => {
    (requireAuth as jest.Mock).mockResolvedValue({ id: 'u1', role: 'ADMIN_IGREJA' });
    (resolveOrgScope as jest.Mock).mockResolvedValue({ mode: 'SINGLE', orgIds: ['org-a'], requestedOrgId: 'org-a', congregacaoId: 'cong-a' });
    (uploadArquivo as jest.Mock).mockResolvedValue({ ok: true, url: 'https://example.test/foto.png', path: 'org-a/foto.png', sizeBytes: 5 });

    const response = await POST(requestWithUpload('org-a') as never);

    expect(response.status).toBe(201);
    expect(resolveOrgScope).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1' }), 'org-a');
    expect(resolveTargetOrgId).not.toHaveBeenCalled();
    expect(uploadArquivo).toHaveBeenCalledWith(expect.objectContaining({ organizacaoId: 'org-a' }));
  });

  it('resolve a organização solicitada pelo MASTER no servidor', async () => {
    (requireAuth as jest.Mock).mockResolvedValue({ id: 'master', role: 'SUPER_ADMIN' });
    (resolveOrgScope as jest.Mock).mockResolvedValue({ mode: 'SINGLE', orgIds: ['org-b'], requestedOrgId: 'org-b' });
    (resolveTargetOrgId as jest.Mock).mockResolvedValue('org-b');
    (uploadArquivo as jest.Mock).mockResolvedValue({ ok: true, url: 'https://example.test/foto.png', path: 'org-b/foto.png', sizeBytes: 5 });

    const response = await POST(requestWithUpload('org-b') as never);

    expect(response.status).toBe(201);
    expect(resolveTargetOrgId).toHaveBeenCalledWith(expect.objectContaining({ role: 'SUPER_ADMIN' }), 'org-b');
    expect(uploadArquivo).toHaveBeenCalledWith(expect.objectContaining({ organizacaoId: 'org-b' }));
  });
});
