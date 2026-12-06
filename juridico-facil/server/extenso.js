// Valor por extenso em português (reais e centavos).
const UNID = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove',
  'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const DEZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CEM = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

function ate999(n) {
  if (n === 0) return '';
  if (n === 100) return 'cem';
  const c = Math.floor(n / 100), r = n % 100;
  const partes = [];
  if (c) partes.push(CEM[c]);
  if (r) {
    if (r < 20) partes.push(UNID[r]);
    else {
      const d = Math.floor(r / 10), u = r % 10;
      partes.push(u ? `${DEZ[d]} e ${UNID[u]}` : DEZ[d]);
    }
  }
  return partes.join(' e ');
}

const ESCALAS = [
  ['', ''],
  ['mil', 'mil'],
  ['milhão', 'milhões'],
  ['bilhão', 'bilhões'],
  ['trilhão', 'trilhões'],
];

export function inteiroPorExtenso(n) {
  n = Math.floor(Math.abs(n));
  if (n === 0) return 'zero';
  const grupos = [];
  while (n > 0) { grupos.push(n % 1000); n = Math.floor(n / 1000); }
  if (grupos.length > ESCALAS.length) throw new Error('Valor muito grande.');
  const partes = [];
  for (let i = grupos.length - 1; i >= 0; i--) {
    const g = grupos[i];
    if (!g) continue;
    let txt;
    if (i === 1 && g === 1) txt = 'mil';
    else if (i === 0) txt = ate999(g);
    else txt = `${ate999(g)} ${g === 1 ? ESCALAS[i][0] : ESCALAS[i][1]}`;
    partes.push({ txt, g, i });
  }
  // Conectivo "e": antes do último grupo quando ele é < 100 ou múltiplo de 100
  let saida = '';
  partes.forEach((p, idx) => {
    if (idx === 0) { saida = p.txt; return; }
    const ultimo = idx === partes.length - 1;
    const usaE = ultimo && (p.g < 100 || p.g % 100 === 0);
    saida += usaE ? ` e ${p.txt}` : `, ${p.txt}`;
  });
  return saida;
}

export function valorPorExtenso(valor) {
  const v = Math.round(Math.abs(Number(valor) || 0) * 100);
  const reais = Math.floor(v / 100), centavos = v % 100;
  const partes = [];
  if (reais) {
    let txt = inteiroPorExtenso(reais);
    // "um milhão de reais", "dois milhões de reais"
    const deReais = reais % 1000000 === 0;
    txt += reais === 1 ? ' real' : deReais ? ' de reais' : ' reais';
    partes.push(txt);
  }
  if (centavos) partes.push(`${inteiroPorExtenso(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`);
  if (!partes.length) return 'zero real';
  return partes.join(' e ');
}

export function formatarMoeda(valor) {
  return (Number(valor) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function percentualPorExtenso(p) {
  const n = Number(p) || 0;
  const [i, d = ''] = n.toFixed(2).split('.');
  const dec = d.replace(/0+$/, '');
  let txt = inteiroPorExtenso(Number(i));
  if (dec) txt += ` vírgula ${dec.length === 2 && dec[0] === '0' ? 'zero ' : ''}${inteiroPorExtenso(Number(dec))}`;
  return `${txt} por cento`;
}
