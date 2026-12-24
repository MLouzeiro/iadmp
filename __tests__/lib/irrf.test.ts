import { calcularPrebenda, calcularInss, validarFaixas, type TabelaCalculo } from '@/lib/irrf';
import { cpfValido, mascararCpf, formatarCpf, limparCpf } from '@/lib/cpf';
import sugerida from '@/data/tabela-fiscal-sugerida.json';

const tabela = sugerida as unknown as TabelaCalculo;
const semRedutor: TabelaCalculo = { ...tabela, redutor: null };

describe('calcularPrebenda (tabela sugerida 2026)', () => {
  it('faixa isenta: desconto simplificado leva a base para a isenção', () => {
    const r = calcularPrebenda({ bruto: 3000 }, tabela);
    expect(r.descontoSimplificado).toBe(true);
    expect(r.baseCalculo).toBe('2392.80');
    expect(r.irrf).toBe('0.00');
    expect(r.liquido).toBe('3000.00');
  });

  it('até R$ 5.000: o redutor zera o imposto', () => {
    const r = calcularPrebenda({ bruto: 4800 }, tabela);
    expect(r.baseCalculo).toBe('4192.80');
    expect(r.aliquota).toBe('22.50');
    expect(r.irrfTabela).toBe('267.89');
    expect(r.redutor).toBe('267.89');
    expect(r.irrf).toBe('0.00');
  });

  it('entre R$ 5.000 e R$ 7.350: redução parcial (978,62 − 0,133145 × bruto)', () => {
    const r = calcularPrebenda({ bruto: 6000 }, tabela);
    expect(r.baseCalculo).toBe('5392.80');
    expect(r.irrfTabela).toBe('574.29');
    expect(r.redutor).toBe('179.75');
    expect(r.irrf).toBe('394.54');
    expect(r.liquido).toBe('5605.46');
  });

  it('acima de R$ 7.350, com INSS no teto e dependentes: deduções legais vencem o simplificado', () => {
    const r = calcularPrebenda({ bruto: 10000, dependentes: 2, reterInss: true }, tabela);
    expect(r.inss).toBe('932.31');
    expect(r.deducaoDependentes).toBe('379.18');
    expect(r.descontoSimplificado).toBe(false);
    expect(r.baseCalculo).toBe('8688.51');
    expect(r.irrfTabela).toBe('1480.61');
    expect(r.redutor).toBe('0.00');
    expect(r.irrf).toBe('1480.61');
    expect(r.liquido).toBe('7587.08');
  });

  it('limite exato de faixa usa a faixa de baixo', () => {
    const r = calcularPrebenda({ bruto: 2428.8 + 607.2 }, semRedutor);
    expect(r.baseCalculo).toBe('2428.80');
    expect(r.irrf).toBe('0.00');
  });

  it('IRRF igual ou menor que o mínimo de retenção é dispensado', () => {
    // base 2900 − 607,20 = 2292,80 isenta; força faixa de 1% para gerar imposto pequeno
    const t: TabelaCalculo = { ...semRedutor, faixasIrrf: [{ ate: null, aliquota: 0.4, deducao: 0 }] };
    const r = calcularPrebenda({ bruto: 2900 }, t);
    expect(r.irrfTabela).toBe('9.17');
    expect(r.irrf).toBe('0.00');
  });

  it('arredonda a centavos (meio para cima)', () => {
    const r = calcularPrebenda({ bruto: '1234.565' }, tabela);
    expect(r.bruto).toBe('1234.57');
  });

  it('valor negativo é rejeitado', () => {
    expect(() => calcularPrebenda({ bruto: -1 }, tabela)).toThrow();
  });
});

describe('calcularInss', () => {
  it('aplica a alíquota até o teto', () => {
    expect(calcularInss(1000, tabela).toFixed(2)).toBe('110.00');
    expect(calcularInss(20000, tabela).toFixed(2)).toBe('932.31');
  });
});

describe('validarFaixas', () => {
  it('aceita a tabela sugerida e rejeita faixas fora de ordem ou sem a última aberta', () => {
    expect(validarFaixas(tabela.faixasIrrf)).toBeNull();
    expect(validarFaixas([{ ate: 100, aliquota: 0, deducao: 0 }])).toMatch(/última faixa/);
    expect(validarFaixas([{ ate: 200, aliquota: 0, deducao: 0 }, { ate: 100, aliquota: 5, deducao: 0 }, { ate: null, aliquota: 10, deducao: 0 }])).toMatch(/ordem/);
  });
});

describe('cpf', () => {
  it('valida dígitos verificadores', () => {
    expect(cpfValido('529.982.247-25')).toBe(true);
    expect(cpfValido('529.982.247-24')).toBe(false);
    expect(cpfValido('111.111.111-11')).toBe(false);
    expect(cpfValido('123')).toBe(false);
  });

  it('mascara e formata', () => {
    expect(limparCpf('529.982.247-25')).toBe('52998224725');
    expect(mascararCpf('52998224725')).toBe('***.982.247-**');
    expect(formatarCpf('52998224725')).toBe('529.982.247-25');
  });
});
