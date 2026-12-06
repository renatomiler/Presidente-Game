// Teste de ponta a ponta no navegador (Chromium/Playwright) com DJEN e DataJud simulados.
// Uso: node tests/e2e.mjs [pasta-de-capturas]
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs';
import PizZip from 'pizzip';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium, devices } from '../scripts/pw.mjs';

const pasta = process.argv[2] || join(tmpdir(), 'jf-capturas');
mkdirSync(pasta, { recursive: true });
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const ontem = new Date(Date.now() - 27 * 3600000).toISOString().slice(0, 10);

// --- APIs externas simuladas ---
const simulado = createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.url.startsWith('/djen')) {
    return res.end(JSON.stringify({ status: 'success', count: 2, items: [
      { id: 501, data_disponibilizacao: ontem, siglaTribunal: 'TJSP', tipoComunicacao: 'Intimação', nomeOrgao: '3ª Vara Cível do Foro Central', nomeClasse: 'Procedimento Comum Cível',
        numeroprocessocommascara: '1012345-67.2026.8.26.0100', texto: 'Vistos. Manifeste-se a parte autora sobre a contestação, no prazo de 15 (quinze) dias. Int.',
        destinatarios: [{ nome: 'MARIA DA SILVA', polo: 'A' }], destinatarioadvogados: [{ advogado: { nome: 'ANA RIBEIRO', numero_oab: '123456', uf_oab: 'SP' } }] },
      { id: 502, data_disponibilizacao: ontem, siglaTribunal: 'TRT2', tipoComunicacao: 'Intimação', nomeOrgao: '12ª Vara do Trabalho de São Paulo',
        numeroprocessocommascara: '1000987-12.2025.5.02.0012', texto: 'Designada audiência de instrução para 10/02/2027 às 14h00.' },
    ] }));
  }
  if (req.url.startsWith('/datajud')) {
    return res.end(JSON.stringify({ hits: { hits: [{ _source: { tribunal: 'TJSP', grau: 'G1', classe: { nome: 'Procedimento Comum Cível' }, assuntos: [{ nome: 'Cobrança' }],
      orgaoJulgador: { nome: '3ª Vara Cível do Foro Central' }, dataAjuizamento: '2026-01-15T00:00:00', sistema: { nome: 'SAJ' },
      movimentos: [{ dataHora: '2026-02-20T10:00:00', nome: 'Juntada de contestação' }, { dataHora: '2026-01-15T10:00:00', nome: 'Distribuição' }] } }] } }));
  }
  res.statusCode = 404; res.end('{}');
});
await new Promise((r) => simulado.listen(0, r));
const ps = simulado.address().port;

const porta = 18000 + Math.floor(Math.random() * 1000);
const app = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
  env: { ...process.env, PORT: String(porta), DB_PATH: join(mkdtempSync(join(tmpdir(), 'jf-')), 'db.sqlite'),
    DJEN_URL: `http://127.0.0.1:${ps}/djen`, DATAJUD_URL: `http://127.0.0.1:${ps}/datajud`, NODE_USE_ENV_PROXY: '', HTTPS_PROXY: '', HTTP_PROXY: '', https_proxy: '', http_proxy: '' },
  stdio: ['ignore', 'inherit', 'inherit'],
});
const base = `http://localhost:${porta}`;
for (let i = 0; i < 50; i++) { try { await fetch(`${base}/api/health`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

const browser = await chromium.launch();
const erros = [];
try {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  const foto = (n) => page.screenshot({ path: join(pasta, `${n}.png`) });

  // Configuração inicial
  await page.goto(base);
  await page.fill('[name=escritorio]', 'Ribeiro & Associados');
  await page.fill('[name=nome]', 'Ana Ribeiro');
  await page.fill('[name=email]', 'ana@ribeiro.adv.br');
  await page.fill('[name=senha]', 'senha-segura-1');
  await page.fill('[name=oab_numero]', '123456');
  await page.selectOption('[name=oab_uf]', 'SP');
  await foto('01-configuracao');
  await page.click('text=Criar escritório');
  await page.waitForSelector('text=Publicações para você');
  // A busca do dia roda em segundo plano; recarrega até aparecer
  for (let i = 0; i < 20 && !(await page.locator('text=1012345-67.2026.8.26.0100').count()); i++) {
    await page.waitForTimeout(400); await page.evaluate(() => dispatchEvent(new HashChangeEvent('hashchange')));
  }
  await page.waitForSelector('text=1012345-67.2026.8.26.0100');
  await foto('02-inicio');

  // Publicação → lançar prazo
  await page.click('text=1012345-67.2026.8.26.0100');
  await page.waitForSelector('text=Manifeste-se a parte autora');
  await foto('03-publicacao');
  await page.click('text=Lançar prazo');
  await page.waitForSelector('.data-final');
  const final = await page.textContent('.data-final');
  assert.match(final, /\d{2}\/\d{2}\/\d{4}/);
  await page.selectOption('#c-uf', 'SP');
  await page.waitForTimeout(300);
  await page.locator('#c-res').scrollIntoViewIfNeeded();
  await foto('04-prazo');
  await page.check('[name=conferido]');
  await page.click('#ev-salvar');
  await page.waitForSelector('text=Prazo salvo e conferido');
  await page.waitForSelector('.etq.prazo_lancado');

  // Cadastrar processo a partir da publicação (com novo cliente)
  await page.click('text=Cadastrar processo com este número');
  await page.fill('[name=titulo]', 'Cobrança — Maria da Silva x Banco Alfa');
  await page.click('#novo-contato');
  await page.fill('#f-ct [name=nome]', 'Maria da Silva');
  await page.fill('#f-ct [name=cpf_cnpj]', '123.456.789-00');
  await page.fill('#f-ct [name=estado_civil]', 'casada');
  await page.fill('#f-ct [name=profissao]', 'engenheira');
  await page.fill('#f-ct [name=endereco]', 'Rua das Flores, 100');
  await page.fill('#f-ct [name=cidade]', 'São Paulo');
  await page.click('#c-salvar');
  await page.waitForFunction(() => document.querySelector('#f-proc [name=cliente_id]')?.selectedOptions[0]?.textContent === 'Maria da Silva');
  await page.check('#f-proc [name=confidencial]');
  await page.fill('#f-proc [name=valor_causa]', '48.500,00');
  await page.click('#p-salvar');
  await page.waitForSelector('text=Abrir processo');
  await page.click('text=Abrir processo');
  await page.waitForSelector('.abas');
  await page.waitForSelector('text=Agenda (1)'); // o prazo lançado antes passou a pertencer ao processo
  await page.click('[data-aba=datajud]');
  await page.click('#consultar');
  await page.waitForSelector('text=Juntada de contestação');
  await foto('05-processo-datajud');

  // Agenda
  await page.click('.barra-baixo >> text=Agenda');
  await page.waitForSelector('.cal');
  await foto('06-agenda');

  // Contrato de honorários
  await page.goto(`${base}/#/modelos`);
  await page.click('#novo-k');
  await page.selectOption('#f-k [name=cliente_id]', { label: 'Maria da Silva' });
  await page.fill('#f-k [name=objeto]', 'acompanhamento da ação de cobrança até o trânsito em julgado');
  await page.selectOption('#f-k [name=modalidade]', 'misto');
  await page.fill('#f-k [name=valor]', '4.500,00');
  await page.fill('#f-k [name=parcelas]', '3');
  await page.fill('#f-k [name=percentual_exito]', '20');
  await page.waitForSelector('text=quatro mil e quinhentos reais');
  await foto('07-contrato');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#k-ok')]);
  // (o Chromium sem interface troca nomes com acento por "download"; confere o conteúdo)
  const xml = new PizZip(readFileSync(await download.path())).file('word/document.xml').asText();
  assert.match(xml, /quatro mil e quinhentos reais/);
  assert.match(xml, /mil e quinhentos reais/);
  assert.match(xml, /vinte por cento/);
  assert.match(xml, /Maria da Silva/);

  // Desktop: Início do chefe e auditoria
  const ctx2 = await browser.newContext({ viewport: { width: 1360, height: 860 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', storageState: await ctx.storageState() });
  const p2 = await ctx2.newPage();
  p2.on('pageerror', (e) => erros.push(e.message));
  await p2.goto(base);
  await p2.waitForSelector('text=Equipe');
  await p2.screenshot({ path: join(pasta, '08-inicio-desktop.png') });
  await p2.goto(`${base}/#/auditoria`);
  await p2.waitForSelector('text=Gerou documento');
  await p2.screenshot({ path: join(pasta, '09-auditoria.png') });

  assert.deepEqual(erros, []);
  console.log(`E2E ok — capturas em ${pasta}`);
} finally {
  await browser.close();
  app.kill();
  simulado.close();
}
