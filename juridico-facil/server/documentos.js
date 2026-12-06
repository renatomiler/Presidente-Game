// Modelos do Word (.docx): preenchimento com dados do cliente, do processo e do contrato.
// Os modelos usam marcadores entre chaves, por exemplo {cliente_nome} ou {valor_extenso}.
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import { valorPorExtenso, formatarMoeda, percentualPorExtenso, inteiroPorExtenso } from './extenso.js';
import { getConfig } from './db.js';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export function dataPorExtenso(iso) {
  const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return `${d === 1 ? '1º' : d} de ${MESES[m - 1]} de ${a}`;
}
const br = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');

// ---------- Geração de .docx a partir de parágrafos ----------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function paragrafoXML(p) {
  if (typeof p === 'string') p = { t: p };
  const ppr = [];
  if (p.align) ppr.push(`<w:jc w:val="${p.align}"/>`);
  ppr.push(`<w:spacing w:after="${p.after ?? 160}" w:line="360" w:lineRule="auto"/>`);
  if (p.indent) ppr.push('<w:ind w:firstLine="709"/>');
  const rpr = `<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>${p.b ? '<w:b/>' : ''}<w:sz w:val="${(p.size || 12) * 2}"/></w:rPr>`;
  // **trecho** vira negrito
  const runs = String(p.t || '').split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((seg) => {
    const negrito = seg.startsWith('**');
    const txt = negrito ? seg.slice(2, -2) : seg;
    const r = negrito ? rpr.replace('<w:sz', '<w:b/><w:sz') : rpr;
    return `<w:r>${r}<w:t xml:space="preserve">${esc(txt)}</w:t></w:r>`;
  }).join('');
  return `<w:p><w:pPr>${ppr.join('')}</w:pPr>${runs}</w:p>`;
}

export function criarDocx(paragrafos) {
  const zip = new PizZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragrafos.map(paragrafoXML).join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1701" w:right="1134" w:bottom="1134" w:left="1701" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// ---------- Modelos padrão ----------
const J = 'both';
export const MODELOS_PADRAO = {
  procuracao: {
    nome: 'Procuração ad judicia et extra',
    categoria: 'procuracao',
    paragrafos: [
      { t: 'PROCURAÇÃO AD JUDICIA ET EXTRA', b: true, align: 'center', size: 14, after: 400 },
      { t: '**OUTORGANTE:** {cliente_qualificacao}.', align: J },
      { t: '**OUTORGADO(S):** {advogados_qualificacao}, integrante(s) de {escritorio_nome}, com endereço profissional em {escritorio_endereco}, e-mail {escritorio_email}, telefone {escritorio_telefone}.', align: J },
      { t: '**PODERES:** pelo presente instrumento, o(a) outorgante nomeia e constitui o(s) outorgado(s) seu(s) bastante(s) procurador(es), conferindo-lhe(s) os poderes da cláusula ad judicia et extra para o foro em geral, podendo propor ações, contestar, recorrer, transigir, desistir, renunciar ao direito sobre o qual se funda a ação, receber, dar quitação, firmar compromisso, reconhecer a procedência do pedido e substabelecer, com ou sem reserva de iguais poderes, nos termos do art. 105 do Código de Processo Civil{#tem_processo}, em especial para atuar no processo nº {processo_numero}, em trâmite perante {processo_orgao} ({processo_tribunal}){/tem_processo}.', align: J },
      { t: '{escritorio_cidade}, {data_extenso}.', align: 'right', after: 800 },
      { t: '_____________________________________________', align: 'center', after: 0 },
      { t: '{cliente_nome}', align: 'center', after: 0 },
      { t: '{cliente_documento}', align: 'center' },
    ],
  },
  contrato: {
    nome: 'Contrato de honorários advocatícios',
    categoria: 'contrato',
    paragrafos: [
      { t: 'CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS E HONORÁRIOS', b: true, align: 'center', size: 14, after: 400 },
      { t: '**CONTRATANTE:** {cliente_qualificacao}.', align: J },
      { t: '**CONTRATADO(S):** {advogados_qualificacao}, integrante(s) de {escritorio_nome}, com endereço profissional em {escritorio_endereco}.', align: J },
      { t: 'As partes acima identificadas têm, entre si, justo e contratado o presente instrumento, que se regerá pelas cláusulas seguintes e pela Lei nº 8.906/1994 (Estatuto da Advocacia) e pelo Código de Ética e Disciplina da OAB.', align: J, indent: true },
      { t: '**CLÁUSULA 1ª – DO OBJETO.** O presente contrato tem por objeto a prestação de serviços advocatícios consistentes em: {contrato_objeto}{#tem_processo}, relativos ao processo nº {processo_numero}{/tem_processo}.', align: J },
      { t: '**CLÁUSULA 2ª – DOS HONORÁRIOS.** {#tem_fixo}Pelos serviços, o(a) CONTRATANTE pagará ao(s) CONTRATADO(S) honorários no valor total de **{valor} ({valor_extenso})**, em {parcelas} ({parcelas_extenso}) parcela(s) de {valor_parcela} ({valor_parcela_extenso}), com primeiro vencimento em {primeiro_vencimento}, mediante {forma_pagamento}.{/tem_fixo}{#tem_exito} {#tem_fixo}Além disso, a título de honorários de êxito, {/tem_fixo}{^tem_fixo}A título de honorários de êxito, {/tem_fixo}o(a) CONTRATANTE pagará ao(s) CONTRATADO(S) **{percentual_exito}% ({percentual_extenso})** sobre o proveito econômico obtido, devidos no recebimento.{/tem_exito}', align: J },
      { t: '**CLÁUSULA 3ª – DAS DESPESAS.** Custas, emolumentos, perícias, diligências e demais despesas processuais correm por conta do(a) CONTRATANTE, não estando incluídas nos honorários ajustados.', align: J },
      { t: '**CLÁUSULA 4ª – DOS HONORÁRIOS DE SUCUMBÊNCIA.** Os honorários de sucumbência pertencem exclusivamente ao(s) CONTRATADO(S), nos termos do art. 23 da Lei nº 8.906/1994, sem prejuízo dos honorários aqui contratados.', align: J },
      { t: '**CLÁUSULA 5ª – DA INADIMPLÊNCIA.** O atraso no pagamento sujeitará o(a) CONTRATANTE a multa de 2% (dois por cento), juros de 1% (um por cento) ao mês e correção monetária, podendo o(s) CONTRATADO(S) renunciar ao mandato, observado o art. 112 do CPC.', align: J },
      { t: '{#tem_observacoes}**CLÁUSULA 6ª – DISPOSIÇÕES ADICIONAIS.** {observacoes}{/tem_observacoes}', align: J },
      { t: '**DO FORO.** Fica eleito o foro da comarca de {escritorio_cidade} para dirimir quaisquer controvérsias oriundas deste contrato.', align: J },
      { t: 'E, por estarem assim justas e contratadas, as partes assinam o presente em 2 (duas) vias de igual teor.', align: J, indent: true },
      { t: '{escritorio_cidade}, {data_extenso}.', align: 'right', after: 800 },
      { t: '_____________________________________________', align: 'center', after: 0 },
      { t: 'CONTRATANTE: {cliente_nome}', align: 'center', after: 600 },
      { t: '_____________________________________________', align: 'center', after: 0 },
      { t: 'CONTRATADO(S): {escritorio_nome}', align: 'center' },
    ],
  },
  hipossuficiencia: {
    nome: 'Declaração de hipossuficiência',
    categoria: 'outro',
    paragrafos: [
      { t: 'DECLARAÇÃO DE HIPOSSUFICIÊNCIA ECONÔMICA', b: true, align: 'center', size: 14, after: 400 },
      { t: '{cliente_qualificacao}, DECLARA, para os fins dos arts. 98 e 99 do Código de Processo Civil, que não possui condições de arcar com as custas processuais e os honorários advocatícios sem prejuízo do próprio sustento e de sua família, razão pela qual requer os benefícios da gratuidade da justiça.', align: J, indent: true },
      { t: 'Declara, ainda, estar ciente de que a falsidade desta declaração sujeita o declarante às sanções civis e penais cabíveis.', align: J, indent: true },
      { t: '{escritorio_cidade}, {data_extenso}.', align: 'right', after: 800 },
      { t: '_____________________________________________', align: 'center', after: 0 },
      { t: '{cliente_nome}', align: 'center' },
    ],
  },
};

export const MARCADORES = [
  ['cliente_nome', 'Nome do cliente'], ['cliente_qualificacao', 'Qualificação completa do cliente'],
  ['cliente_cpf_cnpj', 'CPF/CNPJ'], ['cliente_documento', 'CPF/CNPJ com rótulo'], ['cliente_rg', 'RG'],
  ['cliente_nacionalidade', 'Nacionalidade'], ['cliente_estado_civil', 'Estado civil'], ['cliente_profissao', 'Profissão'],
  ['cliente_endereco', 'Endereço'], ['cliente_cidade', 'Cidade'], ['cliente_uf', 'UF'], ['cliente_cep', 'CEP'],
  ['cliente_email', 'E-mail'], ['cliente_telefone', 'Telefone'],
  ['processo_numero', 'Número do processo'], ['processo_titulo', 'Título/ação'], ['processo_tribunal', 'Tribunal'],
  ['processo_orgao', 'Vara/órgão'], ['processo_classe', 'Classe'], ['processo_parte_contraria', 'Parte contrária'],
  ['processo_valor_causa', 'Valor da causa'], ['processo_valor_causa_extenso', 'Valor da causa por extenso'],
  ['advogados_qualificacao', 'Advogados com OAB'], ['advogado_nome', 'Advogado responsável'], ['advogado_oab', 'OAB do responsável'],
  ['escritorio_nome', 'Nome do escritório'], ['escritorio_endereco', 'Endereço do escritório'], ['escritorio_cidade', 'Cidade do escritório'],
  ['escritorio_email', 'E-mail do escritório'], ['escritorio_telefone', 'Telefone do escritório'],
  ['valor', 'Honorários (R$)'], ['valor_extenso', 'Honorários por extenso'], ['parcelas', 'Nº de parcelas'],
  ['valor_parcela', 'Valor da parcela'], ['valor_parcela_extenso', 'Parcela por extenso'],
  ['percentual_exito', 'Percentual de êxito'], ['percentual_extenso', 'Percentual por extenso'],
  ['primeiro_vencimento', '1º vencimento'], ['forma_pagamento', 'Forma de pagamento'], ['contrato_objeto', 'Objeto do contrato'],
  ['data', 'Data de hoje (dd/mm/aaaa)'], ['data_extenso', 'Data por extenso'],
];

// ---------- Dados para preenchimento ----------
function qualificacao(c) {
  if (!c) return '';
  if (c.tipo === 'PJ') {
    const partes = [c.nome, 'pessoa jurídica de direito privado'];
    if (c.cpf_cnpj) partes.push(`inscrita no CNPJ sob o nº ${c.cpf_cnpj}`);
    if (c.endereco) partes.push(`com sede em ${[c.endereco, c.cidade && `${c.cidade}${c.uf ? `/${c.uf}` : ''}`, c.cep && `CEP ${c.cep}`].filter(Boolean).join(', ')}`);
    return partes.join(', ');
  }
  const partes = [c.nome, c.nacionalidade, c.estado_civil, c.profissao].filter(Boolean);
  if (c.rg) partes.push(`portador(a) do RG nº ${c.rg}`);
  if (c.cpf_cnpj) partes.push(`inscrito(a) no CPF sob o nº ${c.cpf_cnpj}`);
  if (c.endereco) partes.push(`residente e domiciliado(a) em ${[c.endereco, c.cidade && `${c.cidade}${c.uf ? `/${c.uf}` : ''}`, c.cep && `CEP ${c.cep}`].filter(Boolean).join(', ')}`);
  if (c.email) partes.push(`e-mail ${c.email}`);
  return partes.join(', ');
}

export function montarDados(db, { cliente, processo, contrato, hoje }) {
  const advs = db.prepare(`SELECT nome, oab_numero, oab_uf FROM usuarios WHERE ativo = 1 AND oab_numero IS NOT NULL AND oab_numero != '' ORDER BY papel = 'chefe' DESC, nome`).all();
  const resp = processo?.responsavel_id ? db.prepare('SELECT nome, oab_numero, oab_uf FROM usuarios WHERE id = ?').get(processo.responsavel_id) : null;
  const d = {
    cliente_nome: cliente?.nome || '', cliente_qualificacao: qualificacao(cliente),
    cliente_cpf_cnpj: cliente?.cpf_cnpj || '',
    cliente_documento: cliente?.cpf_cnpj ? `${cliente.tipo === 'PJ' ? 'CNPJ' : 'CPF'}: ${cliente.cpf_cnpj}` : '',
    escritorio_nome: getConfig(db, 'escritorio_nome', 'Escritório de Advocacia'),
    escritorio_endereco: getConfig(db, 'escritorio_endereco', ''),
    escritorio_cidade: getConfig(db, 'escritorio_cidade', ''),
    escritorio_email: getConfig(db, 'escritorio_email', ''),
    escritorio_telefone: getConfig(db, 'escritorio_telefone', ''),
    advogados_qualificacao: advs.map((a) => `${a.nome}, inscrito(a) na OAB/${a.oab_uf} sob o nº ${a.oab_numero}`).join('; '),
    advogado_nome: resp?.nome || advs[0]?.nome || '',
    advogado_oab: resp?.oab_numero ? `OAB/${resp.oab_uf} ${resp.oab_numero}` : (advs[0] ? `OAB/${advs[0].oab_uf} ${advs[0].oab_numero}` : ''),
    data: br(hoje), data_extenso: dataPorExtenso(hoje),
    tem_processo: !!processo?.numero,
  };
  for (const k of ['rg', 'nacionalidade', 'estado_civil', 'profissao', 'endereco', 'cidade', 'uf', 'cep', 'email', 'telefone']) d[`cliente_${k}`] = cliente?.[k] || '';
  if (processo) {
    Object.assign(d, {
      processo_numero: processo.numero || '', processo_titulo: processo.titulo || '',
      processo_tribunal: processo.tribunal || '', processo_orgao: processo.orgao || '',
      processo_classe: processo.classe || '', processo_parte_contraria: processo.parte_contraria || '',
      processo_valor_causa: processo.valor_causa ? formatarMoeda(processo.valor_causa) : '',
      processo_valor_causa_extenso: processo.valor_causa ? valorPorExtenso(processo.valor_causa) : '',
    });
  }
  if (contrato) {
    const valor = Number(contrato.valor) || 0;
    const parcelas = Math.max(1, Number(contrato.parcelas) || 1);
    const parcela = Math.round((valor / parcelas) * 100) / 100;
    Object.assign(d, {
      contrato_objeto: contrato.objeto || '',
      tem_fixo: contrato.modalidade !== 'exito' && valor > 0,
      tem_exito: contrato.modalidade !== 'fixo' && Number(contrato.percentual_exito) > 0,
      valor: formatarMoeda(valor), valor_extenso: valorPorExtenso(valor),
      parcelas, parcelas_extenso: inteiroPorExtenso(parcelas).replace(/^um$/, 'uma').replace(/^dois$/, 'duas').replace(/ e dois$/, ' e duas').replace(/ e um$/, ' e uma'),
      valor_parcela: formatarMoeda(parcela), valor_parcela_extenso: valorPorExtenso(parcela),
      percentual_exito: String(contrato.percentual_exito || '').replace('.', ','),
      percentual_extenso: contrato.percentual_exito ? percentualPorExtenso(contrato.percentual_exito) : '',
      primeiro_vencimento: br(contrato.primeiro_vencimento),
      forma_pagamento: contrato.forma_pagamento || 'PIX ou transferência bancária',
      observacoes: contrato.observacoes || '', tem_observacoes: !!contrato.observacoes,
    });
  }
  return d;
}

export function preencherModelo(bufferDocx, dados) {
  const zip = new PizZip(bufferDocx);
  const doc = new Docxtemplater(zip, { paragraphLoop: true, linebreaks: true, nullGetter: () => '' });
  doc.render(dados);
  return doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export function instalarModelosPadrao(db) {
  const existe = db.prepare('SELECT COUNT(*) n FROM modelos').get().n;
  if (existe) return;
  const ins = db.prepare('INSERT INTO modelos (nome, categoria, conteudo) VALUES (?, ?, ?)');
  for (const m of Object.values(MODELOS_PADRAO)) ins.run(m.nome, m.categoria, criarDocx(m.paragrafos));
}
