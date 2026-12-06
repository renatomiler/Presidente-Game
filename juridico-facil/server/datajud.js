// Consulta de processos na API Pública do DataJud (CNJ).
// A chave pública é divulgada pelo CNJ e pode mudar: configure DATAJUD_API_KEY se necessário.
import { soDigitos } from './db.js';

const BASE = process.env.DATAJUD_URL || 'https://api-publica.datajud.cnj.jus.br';
const CHAVE_PUBLICA = 'cDZHYzlZa0JadVREZDJCendQbXY6SkJlTzNjLV9TRENyQk1RdnFKZGRQdw==';

const UF_TJ = {
  '01': 'tjac', '02': 'tjal', '03': 'tjap', '04': 'tjam', '05': 'tjba', '06': 'tjce', '07': 'tjdft',
  '08': 'tjes', '09': 'tjgo', '10': 'tjma', '11': 'tjmt', '12': 'tjms', '13': 'tjmg', '14': 'tjpa',
  '15': 'tjpb', '16': 'tjpr', '17': 'tjpe', '18': 'tjpi', '19': 'tjrj', '20': 'tjrn', '21': 'tjrs',
  '22': 'tjro', '23': 'tjrr', '24': 'tjsc', '25': 'tjse', '26': 'tjsp', '27': 'tjto',
};
const UF_SIGLA = {
  '01': 'ac', '02': 'al', '03': 'ap', '04': 'am', '05': 'ba', '06': 'ce', '07': 'dft', '08': 'es', '09': 'go',
  '10': 'ma', '11': 'mt', '12': 'ms', '13': 'mg', '14': 'pa', '15': 'pb', '16': 'pr', '17': 'pe', '18': 'pi',
  '19': 'rj', '20': 'rn', '21': 'rs', '22': 'ro', '23': 'rr', '24': 'sc', '25': 'se', '26': 'sp', '27': 'to',
};
const UF_TJM = { '13': 'tjmmg', '21': 'tjmrs', '26': 'tjmsp' };

// Descobre o índice (tribunal) pelo número CNJ: NNNNNNN-DD.AAAA.J.TR.OOOO
export function tribunalDoNumero(numero) {
  const d = soDigitos(numero);
  if (d.length !== 20) return null;
  const j = d[13], tr = d.slice(14, 16);
  switch (j) {
    case '1': return 'stf';
    case '2': return 'cnj';
    case '3': return 'stj';
    case '4': return tr === '90' ? null : `trf${Number(tr)}`;
    case '5': return tr === '00' ? 'tst' : `trt${Number(tr)}`;
    case '6': return tr === '00' ? 'tse' : (UF_SIGLA[tr] ? `tre-${UF_SIGLA[tr]}` : null);
    case '7': return 'stm';
    case '8': return UF_TJ[tr] || null;
    case '9': return UF_TJM[tr] || null;
    default: return null;
  }
}

export async function consultarDataJud(numero, { fetchImpl = fetch } = {}) {
  const digitos = soDigitos(numero);
  const indice = tribunalDoNumero(digitos);
  if (!indice) throw new Error('Número de processo inválido ou tribunal não identificado (use o padrão CNJ de 20 dígitos).');
  const r = await fetchImpl(`${BASE}/api_publica_${indice}/_search`, {
    method: 'POST',
    headers: {
      Authorization: `APIKey ${process.env.DATAJUD_API_KEY || CHAVE_PUBLICA}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query: { match: { numeroProcesso: digitos } }, size: 10 }),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`DataJud respondeu HTTP ${r.status}`);
  const json = await r.json();
  const hits = json?.hits?.hits || [];
  if (!hits.length) return { indice, encontrado: false };
  // Pode haver um registro por grau; une as movimentações.
  const registros = hits.map((h) => h._source);
  const p = registros[0];
  const movimentos = registros.flatMap((s) => (s.movimentos || []).map((m) => ({
    data: m.dataHora, nome: m.nome, grau: s.grau,
    complemento: (m.complementosTabelados || []).map((c) => c.nome || c.descricao).filter(Boolean).join('; '),
  }))).sort((a, b) => String(b.data).localeCompare(String(a.data)));
  return {
    indice,
    encontrado: true,
    tribunal: p.tribunal,
    classe: p.classe?.nome,
    assuntos: (p.assuntos || []).flat().map((a) => a?.nome).filter(Boolean),
    orgao: p.orgaoJulgador?.nome,
    grau: registros.map((s) => s.grau).filter(Boolean).join(', '),
    dataAjuizamento: p.dataAjuizamento,
    sistema: p.sistema?.nome,
    ultimaAtualizacao: p.dataHoraUltimaAtualizacao,
    movimentos: movimentos.slice(0, 200),
  };
}
