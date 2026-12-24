/**
 * @jest-environment node
 */
import { lerCorpo, erroValidacao, CorpoInvalidoError } from '@/lib/validacao-http';
import {
  canalEscritaSchema,
  pregacaoEscritaSchema,
  liturgiaStatusSchema,
  liturgiaEscritaSchema,
  eventoAtualizarSchema,
  versiculoEscritaSchema,
} from '@/lib/validations';

function req(body: string) {
  return new Request('http://localhost/x', { method: 'POST', body, headers: { 'content-type': 'application/json' } });
}

describe('lerCorpo / erroValidacao', () => {
  it('JSON malformado vira 400 em português', async () => {
    const erro = await lerCorpo(req('{nao json'), canalEscritaSchema).catch((e) => e);
    expect(erro).toBeInstanceOf(CorpoInvalidoError);
    const res = erroValidacao(erro)!;
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/JSON/);
  });

  it('corpo opcional malformado conta como objeto vazio', async () => {
    await expect(lerCorpo(req(''), canalEscritaSchema, { opcional: true })).resolves.toEqual({});
  });

  it('mensagem cita o campo inválido', async () => {
    const erro = await lerCorpo(req(JSON.stringify({ nome: 123 })), canalEscritaSchema).catch((e) => e);
    expect(erro.message).toBe('Campo "nome": deve ser um texto');
  });

  it('preserva campos extras (looseObject) para não quebrar formulários', async () => {
    const corpo = await lerCorpo(req(JSON.stringify({ nome: 'YouTube', extra: 1 })), canalEscritaSchema);
    expect(corpo).toMatchObject({ nome: 'YouTube', extra: 1 });
  });

  it('erroValidacao ignora outros erros', () => {
    expect(erroValidacao(new Error('UNAUTHORIZED'))).toBeNull();
  });
});

describe('schemas de escrita', () => {
  it('bloqueia URL javascript: e data: que não seja imagem', () => {
    expect(canalEscritaSchema.safeParse({ url: 'javascript:alert(1)' }).success).toBe(false);
    expect(canalEscritaSchema.safeParse({ url: 'data:text/html,<script>' }).success).toBe(false);
    expect(canalEscritaSchema.safeParse({ url: 'https://youtube.com/@igreja' }).success).toBe(true);
    expect(canalEscritaSchema.safeParse({ url: '' }).success).toBe(true);
  });

  it('número aceita texto numérico e converte; vazio vira null', () => {
    expect(canalEscritaSchema.parse({ ordem: '3' }).ordem).toBe(3);
    expect(canalEscritaSchema.parse({ ordem: '' }).ordem).toBeNull();
    expect(eventoAtualizarSchema.parse({ taxaInscricao: '10,50' }).taxaInscricao).toBe(10.5);
    expect(canalEscritaSchema.safeParse({ ordem: 'abc' }).success).toBe(false);
  });

  it('status de pregação e de liturgia só aceitam valores do enum', () => {
    expect(pregacaoEscritaSchema.safeParse({ status: 'PUBLICADA' }).success).toBe(true);
    expect(pregacaoEscritaSchema.safeParse({ status: 'APAGADA' }).success).toBe(false);
    expect(liturgiaStatusSchema.safeParse({ status: 'PRONTA' }).success).toBe(true);
    expect(liturgiaStatusSchema.safeParse({}).success).toBe(false);
  });

  it('coluna obrigatória não aceita null', () => {
    expect(versiculoEscritaSchema.safeParse({ referencia: null }).success).toBe(false);
    expect(versiculoEscritaSchema.safeParse({}).success).toBe(true);
  });

  it('valida itens aninhados e limita o tamanho das listas', () => {
    expect(liturgiaEscritaSchema.safeParse({ itens: [{ titulo: 5 }] }).success).toBe(false);
    expect(liturgiaEscritaSchema.safeParse({ itens: Array.from({ length: 201 }, () => ({})) }).success).toBe(false);
    expect(liturgiaEscritaSchema.safeParse({ itens: [{ titulo: 'Louvor', ordem: 1 }] }).success).toBe(true);
  });
});
