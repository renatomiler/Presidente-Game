import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularPrazo, criarCalendario, pascoa, feriadosNacionais } from '../server/prazos.js';
import { valorPorExtenso, percentualPorExtenso } from '../server/extenso.js';
import { tribunalDoNumero } from '../server/datajud.js';
import { textoLimpo } from '../server/djen.js';

test('Páscoa e feriados móveis', () => {
  assert.equal(pascoa(2026), '2026-04-05');
  assert.equal(pascoa(2027), '2027-03-28');
  const f = feriadosNacionais(2026).map((x) => x.data);
  assert.ok(f.includes('2026-02-16') && f.includes('2026-02-17'), 'carnaval');
  assert.ok(f.includes('2026-04-03'), 'sexta-feira santa');
  assert.ok(f.includes('2026-06-04'), 'corpus christi');
  assert.ok(f.includes('2026-11-20'), 'consciência negra');
});

test('prazo em dias úteis a partir da disponibilização no DJEN', () => {
  const r = calcularPrazo({ marco: 'disponibilizacao', data: '2026-03-06', dias: 15, contagem: 'uteis' });
  assert.equal(r.publicacao, '2026-03-09');
  assert.equal(r.inicio, '2026-03-10');
  assert.equal(r.final, '2026-03-30');
});

test('prazo atravessa feriado da Semana Santa', () => {
  // disponibilizado 31/03 (ter), publicado 01/04, início 02/04; 03/04 é Sexta-feira Santa
  const r = calcularPrazo({ data: '2026-03-31', dias: 5, contagem: 'uteis' });
  assert.equal(r.inicio, '2026-04-02');
  assert.equal(r.final, '2026-04-09'); // 02, 06, 07, 08, 09
  assert.ok(r.memoria.some((m) => m.includes('Sexta-feira Santa')));
});

test('recesso forense suspende a contagem', () => {
  const r = calcularPrazo({ data: '2026-12-18', dias: 5, contagem: 'uteis' });
  assert.equal(r.publicacao, '2027-01-21');
  assert.equal(r.inicio, '2027-01-22');
  assert.equal(r.final, '2027-01-28');
  assert.ok(r.memoria.includes('Prazo suspenso no recesso forense de 20/12/2026 a 20/01/2027 (CPC art. 220).'));
  assert.ok(!r.memoria.some((m) => m.includes('Natal')), 'feriados dentro do recesso não são listados um a um');
});

test('dias corridos: vencimento em dia não útil é prorrogado', () => {
  const r = calcularPrazo({ marco: 'ciencia', data: '2026-04-01', dias: 10, contagem: 'corridos' });
  assert.equal(r.inicio, '2026-04-02');
  assert.equal(r.final, '2026-04-13');
});

test('prazo em dobro e feriado municipal cadastrado', () => {
  const cal = criarCalendario({ feriados: [{ data: '2026-03-19', descricao: 'São José (municipal)', uf: 'CE', recorrente: 1 }], uf: 'CE' });
  const r = calcularPrazo({ data: '2026-03-06', dias: 8, dobro: true, calendario: cal });
  assert.equal(r.dias, 16);
  assert.equal(r.final, '2026-04-01'); // 30/03 + 19/03 pulado = 31/03 (15º), 01/04 (16º)
  // Outro estado não aplica o feriado
  const sp = calcularPrazo({ data: '2026-03-06', dias: 16, calendario: criarCalendario({ feriados: [{ data: '2026-03-19', descricao: 'x', uf: 'CE' }], uf: 'SP' }) });
  assert.equal(sp.final, '2026-03-31');
});

test('valor por extenso', () => {
  assert.equal(valorPorExtenso(1), 'um real');
  assert.equal(valorPorExtenso(0.5), 'cinquenta centavos');
  assert.equal(valorPorExtenso(101), 'cento e um reais');
  assert.equal(valorPorExtenso(1100), 'mil e cem reais');
  assert.equal(valorPorExtenso(1500.5), 'mil e quinhentos reais e cinquenta centavos');
  assert.equal(valorPorExtenso(21000), 'vinte e um mil reais');
  assert.equal(valorPorExtenso(2000000), 'dois milhões de reais');
  assert.equal(valorPorExtenso(1234567.89), 'um milhão, duzentos e trinta e quatro mil, quinhentos e sessenta e sete reais e oitenta e nove centavos');
  assert.equal(percentualPorExtenso(30), 'trinta por cento');
  assert.equal(percentualPorExtenso(12.5), 'doze vírgula cinco por cento');
});

test('tribunal pelo número CNJ', () => {
  assert.equal(tribunalDoNumero('1234567-89.2024.8.26.0100'), 'tjsp');
  assert.equal(tribunalDoNumero('0001234-56.2023.5.02.0001'), 'trt2');
  assert.equal(tribunalDoNumero('0001234-56.2023.4.01.3400'), 'trf1');
  assert.equal(tribunalDoNumero('0001234-56.2023.8.07.0001'), 'tjdft');
  assert.equal(tribunalDoNumero('123'), null);
});

test('texto da publicação sem HTML', () => {
  assert.equal(textoLimpo('<p>Intime-se&nbsp;a parte.</p><br>Prazo: 15 dias'), 'Intime-se a parte.\n\nPrazo: 15 dias');
});
