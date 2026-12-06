// Consulta de comunicações processuais no Diário de Justiça Eletrônico Nacional (DJEN),
// pela API pública de comunicações do CNJ (comunicaapi.pje.jus.br), usando a OAB de cada advogado.
import { getConfig, setConfig, soDigitos, formatarCNJ } from './db.js';

export const DJEN_URL = process.env.DJEN_URL || 'https://comunicaapi.pje.jus.br/api/v1/comunicacao';
const POR_PAGINA = 100;
const MAX_PAGINAS = 30;

export function hojeISO(agora = new Date()) {
  // Data local do Brasil (UTC-3)
  return new Date(agora.getTime() - 3 * 3600000).toISOString().slice(0, 10);
}

function menosDias(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

export function textoLimpo(html) {
  return String(html || '')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export async function buscarComunicacoes({ oab, uf, inicio, fim, fetchImpl = fetch }) {
  const itens = [];
  for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
    const q = new URLSearchParams({
      numeroOab: soDigitos(oab), ufOab: String(uf).toUpperCase(),
      dataDisponibilizacaoInicio: inicio, dataDisponibilizacaoFim: fim,
      pagina: String(pagina), itensPorPagina: String(POR_PAGINA),
    });
    const r = await fetchImpl(`${DJEN_URL}?${q}`, {
      headers: { accept: 'application/json', 'user-agent': 'JuridicoFacil/1.0' },
      signal: AbortSignal.timeout(30000),
    });
    if (!r.ok) throw new Error(`DJEN respondeu HTTP ${r.status}`);
    const json = await r.json();
    const lote = Array.isArray(json?.items) ? json.items : [];
    itens.push(...lote);
    const total = Number(json?.count) || 0;
    if (lote.length < POR_PAGINA || (total && itens.length >= total)) break;
  }
  return itens;
}

function normalizar(item) {
  const numero = item.numeroprocessocommascara || item.numero_processo || '';
  const dest = [];
  for (const d of item.destinatarios || []) if (d?.nome) dest.push(`${d.nome}${d.polo ? ` (${d.polo})` : ''}`);
  for (const a of item.destinatarioadvogados || []) {
    const adv = a?.advogado || a;
    if (adv?.nome) dest.push(`Adv. ${adv.nome}${adv.numero_oab ? ` — OAB ${adv.numero_oab}/${adv.uf_oab || ''}` : ''}`);
  }
  return {
    djen_id: String(item.id ?? item.hash ?? ''),
    data_disponibilizacao: String(item.data_disponibilizacao || item.datadisponibilizacao || '').slice(0, 10),
    tribunal: item.siglaTribunal || item.sigla_tribunal || null,
    orgao: item.nomeOrgao || item.nome_orgao || null,
    tipo: item.tipoComunicacao || item.tipo_comunicacao || item.tipoDocumento || null,
    classe: item.nomeClasse || item.nome_classe || null,
    numero_processo: formatarCNJ(numero) || numero,
    numero_digitos: soDigitos(numero),
    texto: textoLimpo(item.texto),
    link: item.link || null,
    destinatarios: dest.join('\n') || null,
  };
}

let emAndamento = null;

// Busca as publicações de todos os advogados com OAB cadastrada.
export function sincronizarDJEN(db, opcoes = {}) {
  if (emAndamento) return emAndamento;
  emAndamento = executar(db, opcoes).finally(() => { emAndamento = null; });
  return emAndamento;
}
export const sincronizando = () => !!emAndamento;

async function executar(db, { fetchImpl = fetch, hoje = hojeISO(), diasRetroativos = 7, motivo = 'manual' } = {}) {
  const advogados = db.prepare(`SELECT id, nome, oab_numero, oab_uf FROM usuarios
    WHERE ativo = 1 AND oab_numero IS NOT NULL AND oab_numero != '' AND oab_uf IS NOT NULL AND oab_uf != ''`).all();
  const inserir = db.prepare(`INSERT OR IGNORE INTO publicacoes
    (djen_id, advogado_id, oab, data_disponibilizacao, tribunal, orgao, tipo, classe, numero_processo, numero_digitos,
     texto, link, destinatarios, processo_id, responsavel_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const acharProcesso = db.prepare('SELECT id, responsavel_id FROM processos WHERE numero_digitos = ? ORDER BY id LIMIT 1');
  const resultado = { novas: 0, encontradas: 0, advogados: advogados.length, erros: [], motivo, inicio: new Date().toISOString() };

  for (const adv of advogados) {
    const ultima = getConfig(db, `djen_ultima_data_${adv.id}`);
    const inicio = ultima ? menosDias(ultima, 1) : menosDias(hoje, diasRetroativos);
    try {
      const itens = await buscarComunicacoes({ oab: adv.oab_numero, uf: adv.oab_uf, inicio, fim: hoje, fetchImpl });
      resultado.encontradas += itens.length;
      for (const it of itens) {
        const n = normalizar(it);
        if (!n.djen_id) continue;
        const proc = n.numero_digitos ? acharProcesso.get(n.numero_digitos) : null;
        const r = inserir.run(n.djen_id, adv.id, `${adv.oab_numero}/${adv.oab_uf}`, n.data_disponibilizacao, n.tribunal, n.orgao,
          n.tipo, n.classe, n.numero_processo, n.numero_digitos, n.texto, n.link, n.destinatarios,
          proc?.id ?? null, proc?.responsavel_id ?? adv.id);
        if (r.changes) resultado.novas++;
      }
      setConfig(db, `djen_ultima_data_${adv.id}`, hoje);
    } catch (e) {
      resultado.erros.push(`${adv.nome} (OAB ${adv.oab_numero}/${adv.oab_uf}): ${e.message}`);
    }
  }
  resultado.fim = new Date().toISOString();
  setConfig(db, 'djen_ultima_execucao', resultado.fim);
  setConfig(db, 'djen_ultimo_resultado', JSON.stringify(resultado));
  db.prepare(`INSERT INTO auditoria (acao, entidade, detalhes) VALUES ('djen_busca', 'publicacao', ?)`)
    .run(JSON.stringify({ motivo, novas: resultado.novas, encontradas: resultado.encontradas, erros: resultado.erros.length }));
  return resultado;
}

// Primeira entrada da equipe no dia: dispara a busca uma vez por dia.
export function buscaDiariaSePreciso(db, opcoes = {}) {
  const hoje = opcoes.hoje || hojeISO();
  if (getConfig(db, 'djen_busca_auto_dia') === hoje) return null;
  setConfig(db, 'djen_busca_auto_dia', hoje);
  return sincronizarDJEN(db, { ...opcoes, hoje, motivo: 'primeira entrada do dia' }).catch(() => null);
}
