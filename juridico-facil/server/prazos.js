// Contagem de prazos processuais com feriados (CPC/2015).
//
// Regras aplicadas na sugestão (o advogado sempre confere antes de confirmar):
//  - Publicação pelo DJEN: considera-se publicada no primeiro dia útil seguinte
//    à disponibilização (Lei 11.419/2006, art. 4º, §3º; Res. CNJ 455/2022) e o
//    prazo começa no primeiro dia útil seguinte à publicação (art. 4º, §4º; CPC art. 224).
//  - Dias úteis (CPC art. 219): sábados, domingos, feriados e dias sem expediente não contam.
//  - Dias corridos: conta todos os dias; o vencimento em dia não útil passa para
//    o primeiro dia útil seguinte (CPC art. 224, §1º).
//  - Recesso forense de 20/12 a 20/01 suspende o curso dos prazos (CPC art. 220).
//  - Prazo em dobro (CPC arts. 180, 183, 186 e 229) é opcional.

const DIA = 86400000;

export function parseData(s) {
  const [a, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}
export function fmtISO(dt) {
  return dt.toISOString().slice(0, 10);
}
export function fmtBR(s) {
  const [a, m, d] = String(s).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}
export function somarDias(iso, n) {
  return fmtISO(new Date(parseData(iso).getTime() + n * DIA));
}
const SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
export function diaSemana(iso) {
  return SEMANA[parseData(iso).getUTCDay()];
}

// Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher)
export function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return fmtISO(new Date(Date.UTC(ano, mes - 1, dia)));
}

// Feriados nacionais e dias sem expediente forense em todo o país.
export function feriadosNacionais(ano) {
  const p = pascoa(ano);
  const lista = [
    [`${ano}-01-01`, 'Confraternização Universal'],
    [somarDias(p, -48), 'Carnaval (segunda-feira)'],
    [somarDias(p, -47), 'Carnaval (terça-feira)'],
    [somarDias(p, -2), 'Sexta-feira Santa'],
    [`${ano}-04-21`, 'Tiradentes'],
    [`${ano}-05-01`, 'Dia do Trabalho'],
    [somarDias(p, 60), 'Corpus Christi'],
    [`${ano}-09-07`, 'Independência do Brasil'],
    [`${ano}-10-12`, 'Nossa Senhora Aparecida'],
    [`${ano}-11-02`, 'Finados'],
    [`${ano}-11-15`, 'Proclamação da República'],
    [`${ano}-12-25`, 'Natal'],
  ];
  if (ano >= 2024) lista.push([`${ano}-11-20`, 'Dia Nacional de Zumbi e da Consciência Negra']);
  return lista.map(([data, descricao]) => ({ data, descricao, abrangencia: 'nacional' }));
}

export function emRecesso(iso) {
  const md = iso.slice(5);
  return md >= '12-20' || md <= '01-20';
}

// Cria o calendário: recebe feriados cadastrados (estaduais, municipais, de tribunal).
export function criarCalendario({ feriados = [], uf = null, suspenderRecesso = true } = {}) {
  const cacheAno = new Map();
  function mapaDoAno(ano) {
    if (cacheAno.has(ano)) return cacheAno.get(ano);
    const m = new Map();
    for (const f of feriadosNacionais(ano)) m.set(f.data, f.descricao);
    for (const f of feriados) {
      if (f.uf && uf && f.uf.toUpperCase() !== uf.toUpperCase()) continue;
      if (f.uf && !uf && f.abrangencia !== 'nacional') continue;
      const data = f.recorrente ? `${ano}-${f.data.slice(5, 10)}` : f.data.slice(0, 10);
      if (data.startsWith(String(ano))) m.set(data, f.descricao);
    }
    cacheAno.set(ano, m);
    return m;
  }
  function motivoNaoUtil(iso) {
    const dow = parseData(iso).getUTCDay();
    if (dow === 0) return 'domingo';
    if (dow === 6) return 'sábado';
    const fer = mapaDoAno(Number(iso.slice(0, 4))).get(iso);
    if (fer) return `feriado: ${fer}`;
    if (suspenderRecesso && emRecesso(iso)) return 'recesso forense (CPC art. 220)';
    return null;
  }
  const ehUtil = (iso) => motivoNaoUtil(iso) === null;
  function proximoUtil(iso, pulados) {
    let d = somarDias(iso, 1);
    let guarda = 0;
    while (!ehUtil(d) && guarda++ < 400) {
      if (pulados) pulados.push([d, motivoNaoUtil(d)]);
      d = somarDias(d, 1);
    }
    return d;
  }
  return { ehUtil, motivoNaoUtil, proximoUtil, suspenderRecesso, feriadosDoAno: (a) => [...mapaDoAno(a)].sort() };
}

/**
 * Sugere a data final de um prazo.
 * @param {object} o
 * @param {string} o.marco  'disponibilizacao' (DJEN) ou 'ciencia' (intimação/citação efetivada)
 * @param {string} o.data   data do marco (AAAA-MM-DD)
 * @param {number} o.dias   quantidade de dias do prazo
 * @param {'uteis'|'corridos'} o.contagem
 * @param {boolean} o.dobro prazo em dobro
 */
export function calcularPrazo({ marco = 'disponibilizacao', data, dias, contagem = 'uteis', dobro = false, calendario }) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(data || ''))) throw new Error('Data inválida.');
  const n0 = Number(dias);
  if (!Number.isInteger(n0) || n0 < 1 || n0 > 3650) throw new Error('Quantidade de dias inválida.');
  const cal = calendario || criarCalendario();
  const n = dobro ? n0 * 2 : n0;
  const memoria = [];
  const pulados = [];
  let publicacao = null;
  let inicio;

  if (marco === 'disponibilizacao') {
    memoria.push(`Disponibilização no DJEN: ${fmtBR(data)} (${diaSemana(data)}).`);
    publicacao = cal.proximoUtil(data, pulados);
    memoria.push(`Publicação considerada: ${fmtBR(publicacao)} (primeiro dia útil seguinte).`);
    inicio = cal.proximoUtil(publicacao, pulados);
  } else {
    memoria.push(`Ciência/intimação: ${fmtBR(data)} (${diaSemana(data)}).`);
    inicio = cal.proximoUtil(data, pulados);
  }
  memoria.push(`Início da contagem: ${fmtBR(inicio)} (${diaSemana(inicio)}).`);
  memoria.push(`Prazo: ${n0} dia(s) ${contagem === 'uteis' ? 'úteis' : 'corridos'}${dobro ? ` em dobro = ${n} dias` : ''}.`);

  let final = inicio;
  if (contagem === 'uteis') {
    for (let c = 1; c < n; c++) final = cal.proximoUtil(final, pulados);
  } else {
    let c = 1;
    while (c < n) {
      final = somarDias(final, 1);
      const mot = cal.motivoNaoUtil(final);
      if (mot && mot.startsWith('recesso')) { pulados.push([final, mot]); continue; }
      c++;
    }
    if (!cal.ehUtil(final)) {
      const original = final;
      final = cal.proximoUtil(final, pulados);
      memoria.push(`Vencimento em ${fmtBR(original)} (${cal.motivoNaoUtil(original)}) prorrogado para o primeiro dia útil seguinte.`);
    }
  }

  // Dias não úteis pulados, sem repetição, só os dentro do período
  // (o recesso forense aparece numa linha só, com o período)
  const vistos = new Set();
  const naoUteis = [];
  const recessos = new Set();
  for (const [d, mot] of pulados) {
    if (d > final || vistos.has(d)) continue;
    vistos.add(d);
    if (cal.suspenderRecesso && emRecesso(d)) {
      const anoInicio = d.slice(5) >= '12-20' ? Number(d.slice(0, 4)) : Number(d.slice(0, 4)) - 1;
      recessos.add(anoInicio);
      continue;
    }
    if (mot !== 'sábado' && mot !== 'domingo') naoUteis.push(`${fmtBR(d)} — ${mot}`);
  }
  for (const a of recessos) memoria.push(`Prazo suspenso no recesso forense de 20/12/${a} a 20/01/${a + 1} (CPC art. 220).`);
  if (naoUteis.length) memoria.push(`Dias não contados (além de fins de semana): ${naoUteis.join('; ')}.`);
  memoria.push(`Data final sugerida: ${fmtBR(final)} (${diaSemana(final)}). Confira antes de confirmar.`);

  return { publicacao, inicio, final, dias: n, memoria };
}
