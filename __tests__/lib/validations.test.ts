import {
  membroSchema,
  eventoSchema,
  eventoCreateSchema,
  avisoSchema,
  financeiroSchema,
  loginSchema,
} from '@/lib/validations';

describe('validations — schemas Zod', () => {
  describe('membroSchema', () => {
    it('rejeita membro sem nome', () => {
      const result = membroSchema.safeParse({ nome: '' });
      expect(result.success).toBe(false);
    });

    it('aceita membro com dados válidos', () => {
      const result = membroSchema.safeParse({
        nome: 'João Silva',
        email: 'joao@example.com',
        status: 'ATIVO',
      });
      expect(result.success).toBe(true);
    });

    it('aceita membro sem email (opcional)', () => {
      const result = membroSchema.safeParse({ nome: 'Maria' });
      expect(result.success).toBe(true);
    });

    it('rejeita status fora do enum', () => {
      const result = membroSchema.safeParse({ nome: 'Ana', status: 'FOO' });
      expect(result.success).toBe(false);
    });
  });

  describe('eventoSchema', () => {
    it('rejeita evento sem datas', () => {
      const result = eventoSchema.safeParse({ nome: 'Culto' });
      expect(result.success).toBe(false);
    });

    it('aceita evento com dados válidos', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        status: 'PLANEJADO',
        publicarNoSite: true,
      });
            expect(result.success).toBe(true);
    });

    it('rejeita dataFim anterior \u00e0 data do evento', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        dataFim: '2026-10-01',
      });
      expect(result.success).toBe(false);
    });

    it('aceita dataFim igual ou posterior \u00e0 data do evento', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        dataFim: '2026-10-03',
      });
      expect(result.success).toBe(true);
    });

    it('rejeita inscricoesFechamEm anterior \u00e0 abertura', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        inscricoesAbremEm: '2026-10-01',
        inscricoesFechamEm: '2026-09-30',
      });
      expect(result.success).toBe(false);
    });

    it('aceita janela de inscri\u00e7\u00f5es v\u00e1lida', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        inscricoesAbremEm: '2026-09-01',
        inscricoesFechamEm: '2026-09-30',
      });
      expect(result.success).toBe(true);
    });

    it('aceita evento sem janela de inscri\u00e7\u00f5es', () => {
      const result = eventoSchema.safeParse({
        nome: 'Culto',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-01',
        aceitaInscricoes: true,
      });
      expect(result.success).toBe(true);
    });

    it('rejeita hora de término anterior \u00e0 hora de in\u00edcio no mesmo dia', () => {
      const result = eventoSchema.safeParse({
        nome: 'Culto',
        dataInicio: '2026-10-03',
        dataEvento: '2026-10-03',
        horaInicio: '19:30',
        dataFim: '2026-10-03',
        horaFim: '18:00',
      });
      expect(result.success).toBe(false);
    });

    it('aceita término posterior ao início (mesmo dia e dia seguinte)', () => {
      expect(
        eventoSchema.safeParse({
          nome: 'Culto',
          dataInicio: '2026-10-03',
          dataEvento: '2026-10-03',
          horaInicio: '19:30',
          dataFim: '2026-10-03',
          horaFim: '21:00',
        }).success
      ).toBe(true);
      expect(
        eventoSchema.safeParse({
          nome: 'Congresso',
          dataInicio: '2026-10-03',
          dataEvento: '2026-10-03',
          horaInicio: '23:00',
          dataFim: '2026-10-04',
          horaFim: '12:00',
        }).success
      ).toBe(true);
    });

    it('aceita editar sem hora de in\u00edcio (evento antigo sem hora definida)', () => {
      const result = eventoSchema.safeParse({
        nome: 'Culto antigo',
        dataInicio: '2025-04-20',
        dataEvento: '2025-04-20',
        dataFim: '2025-04-21',
      });
      expect(result.success).toBe(true);
    });
  });

  describe('eventoCreateSchema', () => {
    const dataFutura = () => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() + 7);
      return d.toISOString().slice(0, 10);
    };

    it('exige a hora de in\u00edcio na cria\u00e7\u00e3o', () => {
      const result = eventoCreateSchema.safeParse({
        nome: 'Culto',
        dataInicio: dataFutura(),
        dataEvento: dataFutura(),
      });
      expect(result.success).toBe(false);
    });

    it('rejeita data+hora de in\u00edcio no passado ao criar', () => {
      const result = eventoCreateSchema.safeParse({
        nome: 'Culto',
        dataInicio: '2020-01-01',
        dataEvento: '2020-01-01',
        horaInicio: '19:30',
      });
      expect(result.success).toBe(false);
    });

    it('aceita cria\u00e7\u00e3o com data e hora futuras', () => {
      const result = eventoCreateSchema.safeParse({
        nome: 'Culto',
        dataInicio: dataFutura(),
        dataEvento: dataFutura(),
        horaInicio: '19:30',
      });
      expect(result.success).toBe(true);
    });
  });

  describe('avisoSchema', () => {
    it('rejeita aviso sem titulo/descricao', () => {
      expect(avisoSchema.safeParse({ titulo: '', descricao: '' }).success).toBe(false);
    });

    it('aceita aviso válido', () => {
      const result = avisoSchema.safeParse({
        titulo: 'Reunião de líderes',
        descricao: 'Sexta às 19h',
        urgencia: 'ALTA',
      });
      expect(result.success).toBe(true);
    });

    it('aceita campos opcionais nulos (categoria, dataFim, publicoAlvo)', () => {
      const result = avisoSchema.safeParse({
        titulo: 'Aviso importante',
        descricao: 'Programação semanal',
        categoria: null,
        dataFim: null,
        publicoAlvo: null,
      });
      expect(result.success).toBe(true);
    });

    it('rejeita dataFim anterior \u00e0 data do evento', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        dataFim: '2026-10-01',
      });
      expect(result.success).toBe(false);
    });

    it('aceita dataFim igual ou posterior \u00e0 data do evento', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        dataFim: '2026-10-03',
      });
      expect(result.success).toBe(true);
    });

    it('rejeita inscricoesFechamEm anterior \u00e0 abertura', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        inscricoesAbremEm: '2026-10-01',
        inscricoesFechamEm: '2026-09-30',
      });
      expect(result.success).toBe(false);
    });

    it('aceita janela de inscri\u00e7\u00f5es v\u00e1lida', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        inscricoesAbremEm: '2026-09-01',
        inscricoesFechamEm: '2026-09-30',
      });
      expect(result.success).toBe(true);
    });

    it('aceita evento sem janela de inscri\u00e7\u00f5es', () => {
      const result = eventoSchema.safeParse({
        nome: 'Culto',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-01',
        aceitaInscricoes: true,
      });
      expect(result.success).toBe(true);
    });
  });

  describe('financeiroSchema', () => {
    it('rejeita valor negativo', () => {
      const result = financeiroSchema.safeParse({
        descricao: 'Dízimo',
        valor: -10,
        tipo: 'ENTRADA',
      });
      expect(result.success).toBe(false);
    });

    it('aceita registro válido', () => {
      const result = financeiroSchema.safeParse({
        descricao: 'Dízimo',
        valor: 100,
        tipo: 'ENTRADA',
      });
            expect(result.success).toBe(true);
    });

    it('rejeita dataFim anterior \u00e0 data do evento', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        dataFim: '2026-10-01',
      });
      expect(result.success).toBe(false);
    });

    it('aceita dataFim igual ou posterior \u00e0 data do evento', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        dataFim: '2026-10-03',
      });
      expect(result.success).toBe(true);
    });

    it('rejeita inscricoesFechamEm anterior \u00e0 abertura', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        inscricoesAbremEm: '2026-10-01',
        inscricoesFechamEm: '2026-09-30',
      });
      expect(result.success).toBe(false);
    });

    it('aceita janela de inscri\u00e7\u00f5es v\u00e1lida', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        inscricoesAbremEm: '2026-09-01',
        inscricoesFechamEm: '2026-09-30',
      });
      expect(result.success).toBe(true);
    });

    it('aceita evento sem janela de inscri\u00e7\u00f5es', () => {
      const result = eventoSchema.safeParse({
        nome: 'Culto',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-01',
        aceitaInscricoes: true,
      });
      expect(result.success).toBe(true);
    });
  });

  describe('loginSchema', () => {
    it('rejeita email inválido', () => {
      const result = loginSchema.safeParse({ email: 'not-an-email', password: '123456' });
      expect(result.success).toBe(false);
    });

    it('rejeita senha com menos de 6 caracteres', () => {
      const result = loginSchema.safeParse({ email: 'a@b.com', password: '123' });
      expect(result.success).toBe(false);
    });

    it('aceita credenciais válidas', () => {
      const result = loginSchema.safeParse({ email: 'admin@igreja.com', password: 'secret123' });
            expect(result.success).toBe(true);
    });

    it('rejeita dataFim anterior \u00e0 data do evento', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        dataFim: '2026-10-01',
      });
      expect(result.success).toBe(false);
    });

    it('aceita dataFim igual ou posterior \u00e0 data do evento', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        dataFim: '2026-10-03',
      });
      expect(result.success).toBe(true);
    });

    it('rejeita inscricoesFechamEm anterior \u00e0 abertura', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        inscricoesAbremEm: '2026-10-01',
        inscricoesFechamEm: '2026-09-30',
      });
      expect(result.success).toBe(false);
    });

    it('aceita janela de inscri\u00e7\u00f5es v\u00e1lida', () => {
      const result = eventoSchema.safeParse({
        nome: 'Congresso',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-03',
        inscricoesAbremEm: '2026-09-01',
        inscricoesFechamEm: '2026-09-30',
      });
      expect(result.success).toBe(true);
    });

    it('aceita evento sem janela de inscri\u00e7\u00f5es', () => {
      const result = eventoSchema.safeParse({
        nome: 'Culto',
        dataInicio: '2026-10-01',
        dataEvento: '2026-10-01',
        aceitaInscricoes: true,
      });
      expect(result.success).toBe(true);
    });
  });
});
