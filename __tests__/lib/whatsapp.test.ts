import { criarLinkParabens, normalizarTelefoneWhatsApp } from '@/lib/whatsapp';

describe('whatsapp', () => {
  it('normaliza DDI 55 sem duplicar e ignora pontuação', () => {
    expect(normalizarTelefoneWhatsApp('(91) 98888-7777')).toBe('5591988887777');
    expect(normalizarTelefoneWhatsApp('+55 91 98888-7777')).toBe('5591988887777');
  });

  it('gera link com modelo preenchido e retorna null sem telefone', () => {
    expect(criarLinkParabens({
      telefone: '91 98888-7777', nome: 'Ana', igreja: 'IADMP', modelo: 'Parabéns, {nome}! {igreja}',
    })).toBe('https://wa.me/5591988887777?text=Parab%C3%A9ns%2C%20Ana!%20IADMP');
    expect(criarLinkParabens({ telefone: null, nome: 'Ana', igreja: 'IADMP', modelo: 'Olá {nome}' })).toBeNull();
  });
});
