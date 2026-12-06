import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import PizZip from 'pizzip';
import { abrirBanco } from '../server/db.js';
import { criarApp } from '../server/app.js';
import { enviarLembretes } from '../server/email.js';

const NUM = '1234567-89.2026.8.26.0100';
const chamadasDJEN = [];
async function fetchFalso(url, opts) {
  const u = String(url);
  if (u.includes('comunicaapi')) {
    chamadasDJEN.push(u);
    const oab = new URL(u).searchParams.get('numeroOab');
    const items = oab === '123456' ? [{
      id: 9001, data_disponibilizacao: '2026-03-06', siglaTribunal: 'TJSP', tipoComunicacao: 'Intimação',
      nomeOrgao: '1ª Vara Cível de São Paulo', texto: '<p>Manifeste-se a parte autora em 15 dias.</p>',
      numero_processo: '12345678920268260100', numeroprocessocommascara: NUM, link: 'https://exemplo/doc',
      destinatarios: [{ nome: 'MARIA DA SILVA', polo: 'A' }],
      destinatarioadvogados: [{ advogado: { nome: 'ANA CHEFE', numero_oab: '123456', uf_oab: 'SP' } }],
    }] : [];
    return new Response(JSON.stringify({ status: 'success', count: items.length, items }), { status: 200 });
  }
  if (u.includes('datajud')) {
    assert.match(opts.headers.Authorization, /^APIKey /);
    return new Response(JSON.stringify({ hits: { hits: [{ _source: {
      tribunal: 'TJSP', grau: 'G1', classe: { nome: 'Procedimento Comum Cível' }, assuntos: [{ nome: 'Cobrança' }],
      orgaoJulgador: { nome: '1ª Vara Cível' }, dataAjuizamento: '2026-01-10T00:00:00',
      movimentos: [{ dataHora: '2026-02-01T10:00:00', nome: 'Conclusos para despacho' }],
    } }] } }), { status: 200 });
  }
  throw new Error(`URL inesperada: ${u}`);
}

let base, server, db;
const cookies = {};
async function api(quem, metodo, rota, corpo) {
  const r = await fetch(base + rota, {
    method: metodo,
    headers: { 'content-type': 'application/json', cookie: cookies[quem] || '' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const sc = r.headers.get('set-cookie');
  if (sc) cookies[quem] = sc.split(';')[0];
  const tipo = r.headers.get('content-type') || '';
  return { status: r.status, corpo: tipo.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  db = abrirBanco(':memory:');
  const app = criarApp(db, { fetchImpl: fetchFalso, hoje: () => '2026-03-09' });
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('fluxo completo do escritório', async () => {
  let r = await api('chefe', 'GET', '/api/estado');
  assert.equal(r.corpo.configurado, false);

  r = await api('chefe', 'POST', '/api/setup', { escritorio: 'Silva Advocacia', nome: 'Ana Chefe', email: 'ana@ex.com', senha: 'senha-forte-1', oab_numero: '123.456', oab_uf: 'sp' });
  assert.equal(r.status, 200);
  assert.equal((await api('x', 'POST', '/api/setup', { nome: 'b', email: 'b@b', senha: '12345678' })).status, 409);

  // Primeira entrada do dia dispara a busca no DJEN
  r = await api('chefe', 'GET', '/api/inicio');
  assert.equal(r.status, 200);
  await esperar(50);
  assert.equal(chamadasDJEN.length, 1);
  assert.match(chamadasDJEN[0], /numeroOab=123456&ufOab=SP/);
  await api('chefe', 'GET', '/api/inicio');
  assert.equal(chamadasDJEN.length, 1, 'só uma busca automática por dia');

  r = await api('chefe', 'GET', '/api/publicacoes?situacao=pendentes');
  assert.equal(r.corpo.length, 1);
  const pub = r.corpo[0];
  assert.equal(pub.numero_processo, NUM);
  assert.equal(pub.responsavel_nome, 'Ana Chefe');

  // Busca manual: não duplica
  r = await api('chefe', 'POST', '/api/publicacoes/buscar');
  assert.equal(r.corpo.novas, 0);
  assert.equal(chamadasDJEN.length, 2);

  // Equipe
  r = await api('chefe', 'POST', '/api/usuarios', { nome: 'Bruno Adv', email: 'bruno@ex.com', senha: 'senha-bruno-1', papel: 'advogado', oab_numero: '999', oab_uf: 'SP' });
  const brunoId = r.corpo.id;
  r = await api('bruno', 'POST', '/api/login', { email: 'bruno@ex.com', senha: 'senha-bruno-1' });
  assert.equal(r.status, 200);
  assert.equal((await api('bruno', 'GET', '/api/auditoria')).status, 403);

  // Cliente e processo confidencial do chefe; publicação é vinculada pelo número
  r = await api('chefe', 'POST', '/api/contatos', { tipo: 'PF', nome: 'Maria da Silva', cpf_cnpj: '123.456.789-00', nacionalidade: 'brasileira', estado_civil: 'casada', profissao: 'engenheira', endereco: 'Rua A, 10', cidade: 'São Paulo', uf: 'SP' });
  const mariaId = r.corpo.id;
  r = await api('chefe', 'POST', '/api/processos', { titulo: 'Cobrança — Maria x Banco', numero: '12345678920268260100', cliente_id: mariaId, confidencial: true, uf: 'SP', valor_causa: '50.000,00' });
  const procId = r.corpo.id;
  r = await api('chefe', 'GET', `/api/publicacoes/${pub.id}`);
  assert.equal(r.corpo.processo_id, procId);

  // Restrição de confidencialidade
  assert.equal((await api('bruno', 'GET', `/api/processos/${procId}`)).status, 403);
  assert.equal((await api('bruno', 'GET', '/api/processos')).corpo.length, 0);
  assert.equal((await api('bruno', 'GET', '/api/publicacoes')).corpo.length, 0);
  await api('chefe', 'PUT', `/api/processos/${procId}/acesso`, { usuarios: [brunoId] });
  assert.equal((await api('bruno', 'GET', `/api/processos/${procId}`)).status, 200);

  // Prazo sugerido e conferido
  r = await api('chefe', 'POST', '/api/prazos/calcular', { marco: 'disponibilizacao', data: '2026-03-06', dias: 15, contagem: 'uteis', uf: 'SP' });
  assert.equal(r.corpo.final, '2026-03-30');
  r = await api('chefe', 'POST', '/api/eventos', { tipo: 'prazo', titulo: 'Manifestação', data: r.corpo.final, data_sugerida: r.corpo.final, memoria_calculo: r.corpo.memoria, processo_id: procId, publicacao_id: pub.id, responsavel_id: brunoId, prazo_dias: 15, prazo_contagem: 'uteis' });
  const evId = r.corpo.id;
  r = await api('chefe', 'GET', `/api/publicacoes/${pub.id}`);
  assert.equal(r.corpo.situacao, 'prazo_lancado');
  r = await api('bruno', 'GET', '/api/inicio');
  assert.equal(r.corpo.a_conferir, 1);
  assert.equal(r.corpo.eventos.length, 0, 'prazo de 30/03 fica fora da janela de 15 dias do Início');
  await api('bruno', 'POST', `/api/eventos/${evId}/conferir`);
  r = await api('bruno', 'GET', '/api/eventos?responsavel=eu');
  assert.equal(r.corpo[0].conferido_nome, 'Bruno Adv');
  // Mudar a data exige nova conferência
  await api('bruno', 'PUT', `/api/eventos/${evId}`, { data: '2026-03-31' });
  r = await api('bruno', 'GET', '/api/eventos?conferir=1');
  assert.equal(r.corpo.length, 1);

  // DataJud
  r = await api('chefe', 'POST', `/api/processos/${procId}/datajud`);
  assert.equal(r.corpo.encontrado, true);
  r = await api('chefe', 'GET', `/api/processos/${procId}`);
  assert.equal(r.corpo.classe, 'Procedimento Comum Cível');
  assert.equal(r.corpo.datajud.movimentos.length, 1);

  // Contrato de honorários com valor por extenso
  r = await api('chefe', 'POST', '/api/contratos', { cliente_id: mariaId, processo_id: procId, objeto: 'ação de cobrança', modalidade: 'misto', valor: '3.000,00', parcelas: 3, percentual_exito: '20', primeiro_vencimento: '2026-04-10' });
  const contratoId = r.corpo.id;
  assert.equal(r.corpo.valor_extenso, 'três mil reais');
  const modelos = (await api('chefe', 'GET', '/api/modelos')).corpo.modelos;
  const mContrato = modelos.find((m) => m.categoria === 'contrato');
  r = await api('chefe', 'POST', `/api/modelos/${mContrato.id}/gerar`, { contrato_id: contratoId, salvar: true });
  assert.equal(r.status, 200);
  const xml = new PizZip(r.corpo).file('word/document.xml').asText();
  assert.match(xml, /três mil reais/);
  assert.match(xml, /mil reais<\/w:t>|um mil reais|mil reais/);
  assert.match(xml, /vinte por cento/);
  assert.match(xml, /Maria da Silva, brasileira, casada, engenheira/);
  assert.match(xml, /OAB\/SP sob o nº 123456/);
  assert.doesNotMatch(xml, /\{[a-z_]+\}/, 'nenhum marcador sobrando');
  const mProc = modelos.find((m) => m.categoria === 'procuracao');
  r = await api('chefe', 'POST', `/api/modelos/${mProc.id}/gerar`, { cliente_id: mariaId, processo_id: procId });
  assert.match(new PizZip(r.corpo).file('word/document.xml').asText(), new RegExp(NUM.replace(/[.-]/g, '\\$&')));
  r = await api('chefe', 'GET', `/api/processos/${procId}`);
  assert.equal(r.corpo.documentos.length, 1);

  // Upload de documento
  r = await api('chefe', 'POST', '/api/documentos', { processo_id: procId, nome: 'inicial.pdf', mime: 'application/pdf', base64: Buffer.from('%PDF-1.4 teste').toString('base64') });
  r = await api('chefe', 'GET', `/api/documentos/${r.corpo.id}`);
  assert.equal(r.corpo.toString(), '%PDF-1.4 teste');

  // Lembrete por e-mail (sem SMTP fica registrado; com transporte de teste é enviado)
  const enviados = [];
  db.prepare("UPDATE eventos SET data = '2026-03-10' WHERE id = ?").run(evId);
  const lr = await enviarLembretes(db, { hoje: '2026-03-09', enviar: async (m) => enviados.push(m) });
  assert.equal(lr.enviados, 1);
  assert.equal(enviados[0].to, 'bruno@ex.com');
  assert.match(enviados[0].subject, /Manifestação/);
  assert.equal((await enviarLembretes(db, { hoje: '2026-03-09', enviar: async (m) => enviados.push(m) })).devidos, 0);

  // Auditoria
  r = await api('chefe', 'GET', '/api/auditoria');
  const acoes = r.corpo.map((a) => a.acao);
  for (const a of ['login', 'criou', 'conferiu_prazo', 'gerou_documento', 'alterou_acesso', 'djen_busca', 'baixou_documento']) assert.ok(acoes.includes(a), a);
});

test('bloqueios básicos', async () => {
  assert.equal((await api('anon', 'GET', '/api/inicio')).status, 401);
  for (let i = 0; i < 8; i++) assert.equal((await api('anon', 'POST', '/api/login', { email: 'bruno@ex.com', senha: 'errada' })).status, 401);
  assert.equal((await api('anon', 'POST', '/api/login', { email: 'bruno@ex.com', senha: 'senha-bruno-1' })).status, 429);
});
