import { calcularAniversariantes } from '@/lib/aniversariantes';

describe('calcularAniversariantes', () => {
  const pessoas = [
    { id: '1', nome: 'Ana', dataNascimento: '1990-11-12' },
    { id: '2', nome: 'Bia', dataNascimento: '2000-11-19' },
    { id: '3', nome: 'Caio', dataNascimento: '2000-11-20' },
    { id: '4', nome: 'Davi', dataNascimento: null },
  ];

  it('calcula janela semanal pelo fuso America/Fortaleza', () => {
    const resultado = calcularAniversariantes(pessoas, new Date('2026-11-12T03:00:00.000Z'));
    expect(resultado.map((pessoa) => [pessoa.nome, pessoa.idade, pessoa.diasAte])).toEqual([
      ['Ana', 36, 0],
      ['Bia', 26, 7],
    ]);
  });

  it('trata 29/02 em ano sem dia 29', () => {
    const resultado = calcularAniversariantes(
      [{ id: '5', nome: 'Lia', dataNascimento: '2000-02-29' }],
      new Date('2025-02-28T15:00:00.000Z')
    );
    expect(resultado[0]).toMatchObject({ idade: 25, diasAte: 0 });
  });
});
