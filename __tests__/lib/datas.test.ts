/**
 * @jest-environment node
 */
import {
  parseDataLocal,
  parseDataDateOnly,
  paraInputDate,
  formatarDataBR,
  formatarDataCurta,
  formatarDataLonga,
  formatarHora,
  formatarDataHora,
  diaDoMes,
  diasAte,
  formatarContagem,
  combinarDataHora,
  separarDataHora,
  temHorarioDefinido,
  formatarDataHoraLista,
  formatarDataHoraInicio,
} from '@/lib/datas';

describe('lib/datas', () => {
  describe('parseDataDateOnly', () => {
    it('grava YYYY-MM-DD como meia-noite UTC (sem deslocamento de dia)', () => {
      const d = parseDataDateOnly('2026-10-11');
      expect(d.toISOString()).toBe('2026-10-11T00:00:00.000Z');
    });

    it('preserva a data civil mesmo em fuso negativo (bug 11/10 -> 10/10)', () => {
      const d = parseDataDateOnly('2026-10-11');
      expect(formatarDataBR(d)).toBe('11/10/2026');
    });
  });

  describe('parseDataLocal', () => {
    it('interpreta YYYY-MM-DD como data local (janelas de período)', () => {
      const d = parseDataLocal('2026-01-01');
      expect(d.getFullYear()).toBe(2026);
      expect(d.getMonth()).toBe(0);
      expect(d.getDate()).toBe(1);
    });
  });

  describe('formatarDataBR', () => {
    it('formata ISO UTC como dd/mm/aaaa', () => {
      expect(formatarDataBR('2026-10-11T00:00:00.000Z')).toBe('11/10/2026');
    });

    it('nao desloca um dia para tras (regressao do bug)', () => {
      const iso = parseDataDateOnly('2026-10-11').toISOString();
      expect(formatarDataBR(iso)).toBe('11/10/2026');
      expect(formatarDataBR(iso)).not.toBe('10/10/2026');
    });

    it('retorna vazio para valor nulo ou invalido', () => {
      expect(formatarDataBR(null)).toBe('');
      expect(formatarDataBR(undefined)).toBe('');
      expect(formatarDataBR('nao-e-data')).toBe('');
    });

    it('funciona para datas de fim de ano', () => {
      expect(formatarDataBR('2026-12-31T00:00:00.000Z')).toBe('31/12/2026');
      expect(formatarDataBR('2027-01-01T00:00:00.000Z')).toBe('01/01/2027');
    });
  });

  describe('formatarDataCurta / formatarDataLonga', () => {
    it('curta usa mes abreviado', () => {
      expect(formatarDataCurta('2026-10-11T00:00:00.000Z')).toBe('11 out 2026');
    });

    it('longa usa mes por extenso', () => {
      expect(formatarDataLonga('2026-10-11T00:00:00.000Z')).toBe('11 de outubro de 2026');
    });
  });

  describe('formatarHora / formatarDataHora', () => {
    it('hora usa componentes UTC', () => {
      expect(formatarHora('2026-10-11T19:30:00.000Z')).toBe('19:30');
    });

    it('data+hora mostra hora apenas quando relevante', () => {
      expect(formatarDataHora('2026-10-11T00:00:00.000Z')).toBe('11/10/2026');
      expect(formatarDataHora('2026-10-11T19:30:00.000Z')).toBe('11/10/2026 19:30');
    });
  });

  describe('paraInputDate', () => {
    it('converte ISO para YYYY-MM-DD (input date)', () => {
      expect(paraInputDate('2026-10-11T00:00:00.000Z')).toBe('2026-10-11');
    });

    it('retorna vazio para nulo', () => {
      expect(paraInputDate(null)).toBe('');
    });
  });

  describe('diaDoMes', () => {
    it('retorna o dia com 2 digitos', () => {
      expect(diaDoMes('2026-10-11T00:00:00.000Z')).toBe('11');
      expect(diaDoMes('2026-10-05T00:00:00.000Z')).toBe('05');
    });
  });

  describe('diasAte', () => {
    it('retorna null para data inv\u00e1lida', () => {
      expect(diasAte(null)).toBeNull();
      expect(diasAte(undefined)).toBeNull();
      expect(diasAte('not-a-date')).toBeNull();
    });

    it('retorna 0 para hoje', () => {
      const hoje = new Date();
      const iso = hoje.toISOString().slice(0, 10);
      expect(diasAte(iso)).toBe(0);
    });

    it('retorna positivo para data futura', () => {
      const futura = new Date();
      futura.setUTCDate(futura.getUTCDate() + 10);
      const iso = futura.toISOString().slice(0, 10);
      expect(diasAte(iso)).toBe(10);
    });

    it('retorna negativo para data passada', () => {
      const passada = new Date();
      passada.setUTCDate(passada.getUTCDate() - 5);
      const iso = passada.toISOString().slice(0, 10);
      expect(diasAte(iso)).toBe(-5);
    });
  });

  describe('formatarContagem', () => {
    it('formata dias positivos', () => {
      expect(formatarContagem(12)).toBe('em 12 dias');
    });

    it('formata 1 dia como amanh\u00e3', () => {
      expect(formatarContagem(1)).toBe('amanh\u00e3');
    });

    it('formata 0 como hoje', () => {
      expect(formatarContagem(0)).toBe('hoje');
    });

    it('formata -1 como ontem', () => {
      expect(formatarContagem(-1)).toBe('ontem');
    });

    it('formata dias negativos', () => {
      expect(formatarContagem(-3)).toBe('h\u00e1 3 dias');
    });

    it('retorna vazio para null', () => {
      expect(formatarContagem(null)).toBe('');
    });
  });

  describe('combinarDataHora / separarDataHora (fuso America/Fortaleza, UTC-3)', () => {
    it('19:30 em Fortaleza vira 22:30Z no mesmo dia civil', () => {
      const d = combinarDataHora('2026-11-21', '19:30');
      expect(d.toISOString()).toBe('2026-11-21T22:30:00.000Z');
      expect(separarDataHora(d)).toEqual({ data: '2026-11-21', hora: '19:30' });
    });

    it('23:30 n\u00e3o vira dia seguinte no fuso local', () => {
      const d = combinarDataHora('2026-11-21', '23:30');
      expect(separarDataHora(d).data).toBe('2026-11-21');
      expect(separarDataHora(d).hora).toBe('23:30');
      expect(d.toISOString()).toBe('2026-11-22T02:30:00.000Z');
    });

    it('sobrevive \u00e0 virada de m\u00eas (31/10 -> 01/11)', () => {
      const d = combinarDataHora('2026-10-31', '23:30');
      expect(separarDataHora(d)).toEqual({ data: '2026-10-31', hora: '23:30' });
      expect(d.toISOString()).toBe('2026-11-01T02:30:00.000Z');
    });

    it('sobrevive \u00e0 virada de ano (31/12 -> 01/01)', () => {
      const d = combinarDataHora('2026-12-31', '23:30');
      expect(separarDataHora(d)).toEqual({ data: '2026-12-31', hora: '23:30' });
      expect(d.toISOString()).toBe('2027-01-01T02:30:00.000Z');
    });

    it('lida com 29/02 em ano bissexto', () => {
      const d = combinarDataHora('2028-02-29', '00:30');
      expect(separarDataHora(d)).toEqual({ data: '2028-02-29', hora: '00:30' });
      expect(d.toISOString()).toBe('2028-02-29T03:30:00.000Z');
    });

    it('hora vazia ou 00:00 grava meia-noite UTC (data civil sem hora)', () => {
      expect(combinarDataHora('2026-11-21', null).toISOString()).toBe('2026-11-21T00:00:00.000Z');
      expect(combinarDataHora('2026-11-21', '').toISOString()).toBe('2026-11-21T00:00:00.000Z');
      expect(combinarDataHora('2026-11-21', '00:00').toISOString()).toBe('2026-11-21T00:00:00.000Z');
    });

    it('separarDataHora preserva a data civil de instantes em meia-noite UTC', () => {
      expect(separarDataHora('2026-11-21T00:00:00.000Z')).toEqual({ data: '2026-11-21', hora: '00:00' });
      expect(separarDataHora(new Date('2026-11-21T00:00:00.000Z'))).toEqual({ data: '2026-11-21', hora: '00:00' });
    });

    it('separarDataHora converte para Fortaleza sem deslocar o dia (23:59 -> 02:59Z)', () => {
      expect(separarDataHora('2026-11-22T02:59:00.000Z')).toEqual({ data: '2026-11-21', hora: '23:59' });
      expect(separarDataHora('2026-11-22T03:00:00.000Z')).toEqual({ data: '2026-11-22', hora: '00:00' });
    });

    it('ida e volta mant\u00e9m o instante e a leitura civil', () => {
      const d = combinarDataHora('2026-05-30', '16:00');
      expect(combinarDataHora(separarDataHora(d).data, separarDataHora(d).hora).getTime()).toBe(d.getTime());
    });

    it('retorna vazio para valores inv\u00e1lidos', () => {
      expect(separarDataHora(null)).toEqual({ data: '', hora: '' });
      expect(separarDataHora('data-invalida')).toEqual({ data: '', hora: '' });
    });
  });

  describe('temHorarioDefinido', () => {
    it('meia-noite UTC \u00e9 "sem hora definida" (eventos antigos)', () => {
      expect(temHorarioDefinido('2025-04-20T00:00:00.000Z')).toBe(false);
      expect(temHorarioDefinido(new Date('2025-04-20T00:00:00.000Z'))).toBe(false);
    });

    it('instantes com hor\u00e1rio real t\u00eam hora definida', () => {
      expect(temHorarioDefinido('2026-11-21T22:30:00.000Z')).toBe(true);
      expect(temHorarioDefinido('2026-11-21T03:00:00.000Z')).toBe(true);
      expect(temHorarioDefinido(null)).toBe(false);
    });
  });

  describe('formatarDataHoraLista / formatarDataHoraInicio', () => {
    it('lista exibe "dd/mm/aaaa \u00e0s HH:mm"', () => {
      expect(formatarDataHoraLista('2026-11-21T22:30:00.000Z')).toBe('21/11/2026 \u00e0s 19:30');
    });

    it('lista sem hora definida exibe s\u00f3 a data', () => {
      expect(formatarDataHoraLista('2025-04-20T00:00:00.000Z')).toBe('20/04/2025');
    });

    it('inicio exibe dia da semana, data e hora', () => {
      expect(formatarDataHoraInicio('2026-11-21T22:30:00.000Z')).toBe('s\u00e1bado, 21/11/2026 \u00e0s 19:30');
    });

    it('inicio sem hora definida omite a hora e usa a data civil', () => {
      expect(formatarDataHoraInicio('2025-04-20T00:00:00.000Z')).toBe('domingo, 20/04/2025');
    });
  });
});