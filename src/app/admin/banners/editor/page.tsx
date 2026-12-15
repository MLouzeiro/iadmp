'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, Check, Download, ImagePlus, Loader2, Sparkles, UploadCloud } from 'lucide-react';
import { Badge, Button, PageHead, Select, useToast } from '@/components/ui';
import { useOrganizacoes } from '@/hooks/useOrganizacoes';
import styles from './page.module.css';

interface Modelo {
  id: string;
  nome: string;
  fundo: string;
  fundo2: string;
  destaque: string;
  texto: string;
}

const MODELOS: Modelo[] = [
  { id: 'ouro', nome: 'Ouro e fé', fundo: '#0A1628', fundo2: '#16304f', destaque: '#C9A84C', texto: '#F0ECE2' },
  { id: 'claro', nome: 'Claro elegante', fundo: '#F7F3EA', fundo2: '#E8DFC9', destaque: '#8B6914', texto: '#1A1A1A' },
  { id: 'fogo', nome: 'Vermelho vivo', fundo: '#2B0B0B', fundo2: '#5C1A14', destaque: '#F0B429', texto: '#FFF6E8' },
  { id: 'noite', nome: 'Azul profundo', fundo: '#0B1B33', fundo2: '#123A63', destaque: '#7FC8F8', texto: '#EAF4FF' },
  { id: 'verde', nome: 'Esperança', fundo: '#0E2418', fundo2: '#1C4A32', destaque: '#D6B25E', texto: '#F2F7EF' },
];

const LARGURA = 1200;
const ALTURA = 630;

function wrapLines(ctx: CanvasRenderingContext2D, texto: string, maxWidth: number, maxLines: number): string[] {
  const palavras = texto.replace(/\s+/g, ' ').trim().split(' ');
  const linhas: string[] = [];
  let atual = '';
  for (const palavra of palavras) {
    const teste = atual ? `${atual} ${palavra}` : palavra;
    if (ctx.measureText(teste).width <= maxWidth || !atual) {
      atual = teste;
    } else {
      linhas.push(atual);
      atual = palavra;
      if (linhas.length === maxLines - 1) break;
    }
  }
  if (atual && linhas.length < maxLines) linhas.push(atual);
  return linhas;
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const raio = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + raio, y);
  ctx.arcTo(x + w, y, x + w, y + h, raio);
  ctx.arcTo(x + w, y + h, x, y + h, raio);
  ctx.arcTo(x, y + h, x, y, raio);
  ctx.arcTo(x, y, x + w, y, raio);
  ctx.closePath();
}

type Cores = { fundo: string; fundo2: string; destaque: string; texto: string };

function BannerEditor() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const logoUrlRef = useRef<string | null>(null);
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const { orgs, loading: orgsLoading, multiOrg, orgAtualId } = useOrganizacoes();

  const [modeloId, setModeloId] = useState('ouro');
  const modelo = MODELOS.find((m) => m.id === modeloId) || MODELOS[0];
  const [tag, setTag] = useState('CULTO ESPECIAL');
  const [titulo, setTitulo] = useState(() => (searchParams.get('titulo') || 'Uma noite de adoração').slice(0, 80));
  const [subtitulo, setSubtitulo] = useState('Venha celebrar com a sua família');
  const [versiculo, setVersiculo] = useState('“O Senhor é a minha força e o meu escudo.”');
  const [referencia, setReferencia] = useState('Salmos 28:7');
  const [rodape, setRodape] = useState('IADMP • Ministério da Promessa');
  const [alinhamento, setAlinhamento] = useState<'left' | 'center'>('left');
  const [cores, setCores] = useState<Partial<Cores>>({});
  const corFundo = cores.fundo ?? modelo.fundo;
  const corFundo2 = cores.fundo2 ?? modelo.fundo2;
  const corDestaque = cores.destaque ?? modelo.destaque;
  const corTexto = cores.texto ?? modelo.texto;
  const [logoImg, setLogoImg] = useState<HTMLImageElement | null>(null);
  const [orgId, setOrgId] = useState('');
  const orgEfetivo = orgId || orgAtualId || (orgs.length === 1 ? orgs[0].id : '');
  const [salvando, setSalvando] = useState(false);
  const [baixando, setBaixando] = useState(false);
  const [previaUrl, setPreviaUrl] = useState<string | null>(null);

  useEffect(() => () => {
    if (logoUrlRef.current) URL.revokeObjectURL(logoUrlRef.current);
  }, []);

  useEffect(() => () => {
    if (previaUrl) URL.revokeObjectURL(previaUrl);
  }, [previaUrl]);

  const desenhar = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, LARGURA, ALTURA);

    const gradiente = ctx.createLinearGradient(0, 0, LARGURA, ALTURA);
    gradiente.addColorStop(0, corFundo);
    gradiente.addColorStop(1, corFundo2);
    ctx.fillStyle = gradiente;
    ctx.fillRect(0, 0, LARGURA, ALTURA);

    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = corDestaque;
    ctx.beginPath();
    ctx.arc(LARGURA - 90, 40, 260, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(70, ALTURA + 40, 190, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = corDestaque;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(70, 72);
    ctx.lineTo(LARGURA - 70, 72);
    ctx.stroke();
    ctx.restore();

    const x = alinhamento === 'center' ? LARGURA / 2 : 90;
    ctx.textAlign = alinhamento === 'center' ? 'center' : 'left';

    if (tag.trim()) {
      ctx.font = '600 20px Montserrat, Arial, sans-serif';
      const tagTexto = tag.toUpperCase();
      const tagW = ctx.measureText(tagTexto).width + 44;
      const tagX = alinhamento === 'center' ? LARGURA / 2 - tagW / 2 : 90;
      ctx.fillStyle = corDestaque;
      roundedRect(ctx, tagX, 108, tagW, 44, 22);
      ctx.fill();
      ctx.fillStyle = corFundo;
      ctx.textBaseline = 'middle';
      ctx.fillText(tagTexto, tagX + tagW / 2, 131);
      ctx.textBaseline = 'alphabetic';
    }

    if (logoImg) {
      const logoW = 96;
      const logoH = 96;
      ctx.save();
      ctx.globalAlpha = 0.95;
      ctx.drawImage(logoImg, LARGURA - 90 - logoW, 108, logoW, logoH);
      ctx.restore();
    } else if (alinhamento === 'left') {
      ctx.save();
      ctx.fillStyle = corDestaque;
      ctx.globalAlpha = 0.9;
      ctx.font = '700 34px Georgia, serif';
      ctx.textAlign = 'right';
      ctx.fillText('IA', LARGURA - 90, 156);
      ctx.restore();
      ctx.textAlign = 'left';
    }

    let y = tag.trim() ? 220 : 178;
    const maxTexto = alinhamento === 'center' ? LARGURA - 180 : LARGURA - 250;

    ctx.fillStyle = corTexto;
    ctx.font = '700 70px Georgia, "Times New Roman", serif';
    const linhasTitulo = wrapLines(ctx, titulo, maxTexto, 3);
    for (const linha of linhasTitulo) {
      ctx.fillText(linha, x, y);
      y += 82;
    }

    if (subtitulo.trim()) {
      ctx.font = '400 30px Montserrat, Arial, sans-serif';
      ctx.globalAlpha = 0.88;
      const linhasSub = wrapLines(ctx, subtitulo, maxTexto, 2);
      for (const linha of linhasSub) {
        ctx.fillText(linha, x, y + 2);
        y += 42;
      }
      ctx.globalAlpha = 1;
    }

    if (versiculo.trim()) {
      const versiculoX = alinhamento === 'center' ? LARGURA / 2 - (LARGURA - 180) / 2 : 90;
      const versoY = Math.max(y + 22, 452);
      ctx.fillStyle = corDestaque;
      roundedRect(ctx, versiculoX, versoY, 5, 96, 3);
      ctx.fill();
      ctx.font = 'italic 26px Georgia, serif';
      ctx.globalAlpha = 0.9;
      ctx.textAlign = 'left';
      const linhasVerso = wrapLines(ctx, versiculo, LARGURA - 240, 2);
      let vy = versoY + 34;
      for (const linha of linhasVerso) {
        ctx.fillText(linha, versiculoX + 22, vy);
        vy += 34;
      }
      if (referencia.trim()) {
        ctx.font = '600 18px Montserrat, Arial, sans-serif';
        ctx.fillStyle = corDestaque;
        ctx.fillText(referencia.toUpperCase(), versiculoX + 22, vy + 2);
      }
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = corTexto;
    ctx.globalAlpha = 0.7;
    ctx.font = '500 20px Montserrat, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(rodape, 90, ALTURA - 52);
    ctx.textAlign = 'right';
    ctx.fillText('IADMP', LARGURA - 90, ALTURA - 52);
    ctx.globalAlpha = 1;
  }, [
    alinhamento, corDestaque, corFundo, corFundo2, corTexto, logoImg, referencia, rodape, subtitulo, tag, titulo, versiculo,
  ]);

  useEffect(() => {
    desenhar();
  }, [desenhar]);

  const escolherLogo = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast('A logo deve ter no máximo 2 MB.', 'warn');
      return;
    }
    if (logoUrlRef.current) URL.revokeObjectURL(logoUrlRef.current);
    const url = URL.createObjectURL(file);
    logoUrlRef.current = url;
    const img = new Image();
    img.onload = () => setLogoImg(img);
    img.src = url;
  };

  const gerarBlob = (): Promise<Blob | null> =>
    new Promise((resolve) => {
      canvasRef.current?.toBlob((blob) => resolve(blob), 'image/png', 1);
    });

  const baixar = async () => {
    setBaixando(true);
    try {
      const blob = await gerarBlob();
      if (!blob) throw new Error();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `banner-${Date.now()}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast('PNG gerado. Confira a pasta de downloads.');
    } catch {
      toast('Não foi possível gerar o PNG.', 'err');
    } finally {
      setBaixando(false);
    }
  };

  const salvarBanner = async () => {
    const organizacao = orgEfetivo;
    if (!organizacao) {
      toast('Selecione a congregação antes de salvar.', 'warn');
      return;
    }
    if (!titulo.trim()) {
      toast('Informe um título para o banner.', 'warn');
      return;
    }
    setSalvando(true);
    try {
      const blob = await gerarBlob();
      if (!blob) throw new Error('Falha ao gerar imagem');

      const arquivo = new File([blob], `banner-${Date.now()}.png`, { type: 'image/png' });
      const fd = new FormData();
      fd.append('arquivo', arquivo);
      fd.append('organizacaoId', organizacao);
      fd.append('pasta', 'banners');
      fd.append('entityTipo', 'Banner');

      const up = await fetch('/api/upload', { method: 'POST', body: fd });
      const upData = await up.json().catch(() => ({}));
      if (!up.ok || !upData.url) {
        throw new Error(upData.error || 'Falha no upload da imagem.');
      }

      const res = await fetch('/api/banners', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organizacaoId: organizacao,
          titulo: titulo.trim(),
          imagemUrl: upData.url,
          tipo: 'BANNER',
          ativo: true,
          ordem: 0,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha ao salvar o banner.');

      if (previaUrl) URL.revokeObjectURL(previaUrl);
      const preview = URL.createObjectURL(blob);
      setPreviaUrl(preview);
      toast('Banner criado e publicado no site.');
    } catch (e) {
      toast((e as Error).message || 'Erro ao salvar o banner.', 'err');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className={styles.page}>
      <PageHead
        title="Editor de banners"
        subtitle="Monte a arte no navegador, baixe o PNG ou publique direto no site"
        actions={
          <div className={styles.headActions}>
            <Link href="/admin/banners" className={styles.backLink}>
              <ArrowLeft size={15} /> Voltar aos banners
            </Link>
            <Button variant="secondary" size="sm" icon={<Download size={15} />} onClick={baixar} disabled={baixando}>
              {baixando ? 'Gerando...' : 'Baixar PNG'}
            </Button>
            <Button size="sm" icon={salvando ? <Loader2 size={15} className={styles.spin} /> : <UploadCloud size={15} />} onClick={salvarBanner} disabled={salvando || orgsLoading}>
              {salvando ? 'Publicando...' : 'Salvar e publicar'}
            </Button>
          </div>
        }
      />

      <div className={styles.layout}>
        <section className={styles.previewCol}>
          <div className={styles.canvasWrap}>
            <canvas ref={canvasRef} width={LARGURA} height={ALTURA} className={styles.canvas} aria-label="Prévia do banner" />
          </div>
          <div className={styles.previewMeta}>
            <Badge variant="gold">1200 × 630 px</Badge>
            <span>PNG otimizado para o carrossel do site e redes sociais.</span>
          </div>
          {previaUrl && (
            <div className={styles.savedBox}>
              <Check size={16} />
              <span>Banner publicado.</span>
              <Link href="/admin/banners">Ver na lista</Link>
            </div>
          )}
        </section>

        <section className={styles.formCol}>
          <div className={styles.card}>
            <div className={styles.cardHead}>
              <Sparkles size={16} />
              <strong>Modelos</strong>
            </div>
            <div className={styles.models}>
              {MODELOS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`${styles.model} ${modeloId === m.id ? styles.modelActive : ''}`}
                  onClick={() => { setModeloId(m.id); setCores({}); }}
                  aria-pressed={modeloId === m.id}
                >
                  <span className={styles.modelChip} style={{ background: `linear-gradient(135deg, ${m.fundo}, ${m.fundo2})` }}>
                    <span style={{ background: m.destaque }} />
                    <span style={{ background: m.texto }} />
                  </span>
                  <span>{m.nome}</span>
                </button>
              ))}
            </div>
          </div>

          <div className={styles.card}>
            <div className={styles.cardHead}>
              <strong>Conteúdo</strong>
            </div>
            <div className={styles.fields}>
              <label className={styles.field}>
                <span>Etiqueta</span>
                <input value={tag} onChange={(e) => setTag(e.target.value)} maxLength={40} placeholder="CULTO ESPECIAL" />
              </label>
              <label className={styles.field}>
                <span>Título</span>
                <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={80} placeholder="Título do banner" />
              </label>
              <label className={styles.field}>
                <span>Subtítulo</span>
                <input value={subtitulo} onChange={(e) => setSubtitulo(e.target.value)} maxLength={120} placeholder="Complemento do convite" />
              </label>
              <div className={styles.twoCols}>
                <label className={styles.field}>
                  <span>Versículo</span>
                  <input value={versiculo} onChange={(e) => setVersiculo(e.target.value)} maxLength={140} placeholder="Texto bíblico" />
                </label>
                <label className={styles.field}>
                  <span>Referência</span>
                  <input value={referencia} onChange={(e) => setReferencia(e.target.value)} maxLength={40} placeholder="Salmos 28:7" />
                </label>
              </div>
              <label className={styles.field}>
                <span>Rodapé</span>
                <input value={rodape} onChange={(e) => setRodape(e.target.value)} maxLength={80} placeholder="IADMP • Ministério da Promessa" />
              </label>
              <div className={styles.twoCols}>
                <label className={styles.field}>
                  <span>Alinhamento</span>
                  <Select
                    value={alinhamento}
                    onChange={(e) => setAlinhamento(e.target.value as 'left' | 'center')}
                    options={[{ value: 'left', label: 'À esquerda' }, { value: 'center', label: 'Centralizado' }]}
                  />
                </label>
                <label className={styles.field}>
                  <span>Congregação</span>
                  <Select
                    value={orgEfetivo}
                    onChange={(e) => setOrgId(e.target.value)}
                    options={orgs.map((o) => ({ value: o.id, label: o.nome }))}
                    disabled={orgsLoading || !multiOrg}
                  />
                </label>
              </div>
            </div>
          </div>

          <div className={styles.card}>
            <div className={styles.cardHead}>
              <strong>Cores e logo</strong>
            </div>
            <div className={styles.colors}>
              <label className={styles.colorField}>
                <input type="color" value={corFundo} onChange={(e) => setCores((c) => ({ ...c, fundo: e.target.value }))} />
                <span>Fundo</span>
              </label>
              <label className={styles.colorField}>
                <input type="color" value={corFundo2} onChange={(e) => setCores((c) => ({ ...c, fundo2: e.target.value }))} />
                <span>Fundo 2</span>
              </label>
              <label className={styles.colorField}>
                <input type="color" value={corDestaque} onChange={(e) => setCores((c) => ({ ...c, destaque: e.target.value }))} />
                <span>Destaque</span>
              </label>
              <label className={styles.colorField}>
                <input type="color" value={corTexto} onChange={(e) => setCores((c) => ({ ...c, texto: e.target.value }))} />
                <span>Texto</span>
              </label>
            </div>
            <div className={styles.logoRow}>
              <label className={styles.logoBtn}>
                <ImagePlus size={15} />
                {logoImg ? 'Trocar logo' : 'Adicionar logo'}
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={escolherLogo} />
              </label>
              {logoImg && (
                <button type="button" className={styles.linkBtn} onClick={() => setLogoImg(null)}>
                  Remover logo
                </button>
              )}
            </div>
            <p className={styles.hint}>A logo é opcional e não é enviada separadamente: ela entra no PNG final.</p>
          </div>
        </section>
      </div>
    </div>
  );
}

export default function BannerEditorPage() {
  return (
    <Suspense fallback={null}>
      <BannerEditor />
    </Suspense>
  );
}
