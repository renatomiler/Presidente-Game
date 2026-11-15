import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMatch, applyAction, getView, validatePlay, checkIntegrity, createDeck, rankOf, suitOf,
  strength, RANKS, nextRound, endMatchNow, computeStandings, exchangePairs, roleName,
} from '../public/js/engine.js';
import { chooseAction, chooseExchange } from '../public/js/ai.js';

const players = (n) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, type: 'bot' }));
const card = (rank, suit) => RANKS.indexOf(rank) * 4 + suit;

/** Estado controlado para testar regras específicas. */
function rigged(hands, opts = {}) {
  const s = createMatch({ players: players(hands.length), rules: opts.rules || {}, seed: 1 });
  s.players.forEach((p, i) => (p.hand = hands[i].slice().sort((a, b) => a - b)));
  s.played = [];
  s.mustInclude = opts.mustInclude ?? null;
  s.turn = opts.turn ?? 0;
  return s;
}

test('baralho tem 52 cartas únicas, 13 valores x 4 naipes', () => {
  const d = createDeck();
  assert.equal(d.length, 52);
  assert.equal(new Set(d).size, 52);
  for (let r = 0; r < 13; r++) assert.equal(d.filter((c) => rankOf(c) === r).length, 4);
  for (let s = 0; s < 4; s++) assert.equal(d.filter((c) => suitOf(c) === s).length, 13);
});

test('distribuição de 3 a 6 jogadores: todas as cartas, sem duplicação, diferença máx. 1', () => {
  for (let n = 3; n <= 6; n++) {
    for (let seed = 1; seed <= 30; seed++) {
      const s = createMatch({ players: players(n), seed });
      assert.equal(checkIntegrity(s), null);
      const sizes = s.players.map((p) => p.hand.length);
      assert.equal(sizes.reduce((a, b) => a + b, 0), 52);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `n=${n} sizes=${sizes}`);
      // quem tem 3♣ começa e precisa incluí-lo
      assert.ok(s.players[s.turn].hand.includes(0));
      assert.equal(s.mustInclude, 0);
    }
  }
  assert.throws(() => createMatch({ players: players(2) }));
  assert.throws(() => createMatch({ players: players(7) }));
});

test('ordem de força: 3 < 4 < … < A < 2 e inversão na revolução', () => {
  for (let r = 0; r < 12; r++) {
    assert.ok(strength(r + 1, false) > strength(r, false));
    assert.ok(strength(r + 1, true) < strength(r, true));
  }
  assert.equal(RANKS[12], '2');
});

test('combinações: simples, par, trinca, quadra; sem sequências; mesmo tamanho e maior valor', () => {
  const hand = [card('5', 0), card('5', 1), card('5', 2), card('5', 3), card('6', 0), card('7', 1), card('2', 3)];
  const ctx = (table, revolution = false) => ({ hand, table, revolution, mustInclude: null });
  assert.equal(validatePlay(ctx(null), [card('5', 0)]), null);
  assert.equal(validatePlay(ctx(null), [card('5', 0), card('5', 1)]), null);
  assert.equal(validatePlay(ctx(null), [card('5', 0), card('5', 1), card('5', 2)]), null);
  assert.equal(validatePlay(ctx(null), [card('5', 0), card('5', 1), card('5', 2), card('5', 3)]), null);
  assert.match(validatePlay(ctx(null), [card('5', 0), card('6', 0), card('7', 1)]), /mesmo valor/);
  assert.match(validatePlay(ctx(null), []), /Selecione/);
  assert.match(validatePlay(ctx(null), [card('9', 0)]), /não está/);
  const t = { rank: RANKS.indexOf('6'), count: 1 };
  assert.equal(validatePlay(ctx(t), [card('7', 1)]), null);
  assert.equal(validatePlay(ctx(t), [card('2', 3)]), null);
  assert.match(validatePlay(ctx(t), [card('6', 0)]), /maior/);
  assert.match(validatePlay(ctx(t), [card('5', 0)]), /maior/);
  assert.match(validatePlay(ctx(t), [card('5', 0), card('5', 1)]), /exatamente 1/);
  const pair = { rank: RANKS.indexOf('4'), count: 2 };
  assert.equal(validatePlay(ctx(pair), [card('5', 0), card('5', 1)]), null);
  assert.match(validatePlay(ctx(pair), [card('7', 1)]), /exatamente 2/);
  // revolução: menor vence
  assert.equal(validatePlay(ctx(t, true), [card('5', 0)]), null);
  assert.match(validatePlay(ctx(t, true), [card('7', 1)]), /MENOR/);
  // primeira jogada
  assert.match(validatePlay({ hand: [0, 1, 8], table: null, revolution: false, mustInclude: 0 }, [8]), /3♣/);
  assert.equal(validatePlay({ hand: [0, 1, 8], table: null, revolution: false, mustInclude: 0 }, [0, 1]), null);
});

test('ações fora da vez, passe inicial e repetição são bloqueados', () => {
  const s = createMatch({ players: players(4), seed: 7 });
  const t = s.turn;
  const other = (t + 1) % 4;
  const before = JSON.stringify(s);
  assert.equal(applyAction(s, other, { type: 'play', cards: [s.players[other].hand[0]] }).ok, false);
  assert.equal(applyAction(s, other, { type: 'pass' }).ok, false);
  assert.equal(applyAction(s, t, { type: 'pass' }).ok, false, 'quem abre não pode passar');
  assert.equal(applyAction(s, t, { type: 'play', cards: [s.players[t].hand.find((c) => c !== 0)] }).ok, false);
  assert.equal(applyAction(s, 9, { type: 'pass' }).ok, false);
  assert.equal(applyAction(s, t, null).ok, false);
  assert.equal(JSON.stringify(s), before, 'ações inválidas não alteram o estado');
  assert.equal(applyAction(s, t, { type: 'play', cards: [0] }).ok, true);
  assert.equal(applyAction(s, t, { type: 'play', cards: [s.players[t].hand[0]] }).ok, false, 'mesma pessoa não joga duas vezes');
});

test('passes, quem passou fica fora, mesa limpa e último a jogar começa', () => {
  const s = rigged([
    [card('4', 0), card('9', 0), card('K', 0)],
    [card('5', 0), card('8', 0), card('Q', 0)],
    [card('6', 0), card('7', 0), card('J', 0)],
    [card('3', 1), card('10', 0), card('A', 0)],
  ]);
  assert.ok(applyAction(s, 0, { type: 'play', cards: [card('4', 0)] }).ok);
  assert.equal(s.turn, 1);
  assert.ok(applyAction(s, 1, { type: 'pass' }).ok);
  assert.ok(applyAction(s, 2, { type: 'play', cards: [card('6', 0)] }).ok);
  assert.ok(applyAction(s, 3, { type: 'pass' }).ok);
  assert.equal(s.turn, 0, 'jogador 1 passou e é pulado');
  assert.ok(applyAction(s, 0, { type: 'pass' }).ok);
  // todos os outros passaram: mesa limpa e quem jogou por último (2) começa
  assert.equal(s.table, null);
  assert.equal(s.turn, 2);
  assert.deepEqual(s.passed, [false, false, false, false]);
  assert.equal(s.lastEvent.type, 'clear');
});

test('jogador que termina: posição, próximo ativo começa e último recebe a última posição', () => {
  const s = rigged([
    [card('2', 0)],
    [card('5', 0), card('8', 0)],
    [card('6', 0), card('7', 0)],
    [card('3', 1), card('10', 0)],
  ]);
  assert.ok(applyAction(s, 0, { type: 'play', cards: [card('2', 0)] }).ok);
  assert.deepEqual(s.finished, [0]);
  assert.equal(s.turn, 1);
  applyAction(s, 1, { type: 'pass' });
  applyAction(s, 2, { type: 'pass' });
  applyAction(s, 3, { type: 'pass' });
  // o 0 terminou: começa o próximo com cartas (1)
  assert.equal(s.table, null);
  assert.equal(s.turn, 1);
  assert.ok(applyAction(s, 1, { type: 'play', cards: [card('5', 0)] }).ok);
  assert.ok(applyAction(s, 2, { type: 'play', cards: [card('7', 0)] }).ok);
  assert.ok(applyAction(s, 3, { type: 'play', cards: [card('10', 0)] }).ok);
  assert.ok(applyAction(s, 1, { type: 'pass' }).ok);
  assert.ok(applyAction(s, 2, { type: 'pass' }).ok);
  assert.equal(s.turn, 3);
  assert.ok(applyAction(s, 3, { type: 'play', cards: [card('3', 1)] }).ok);
  assert.deepEqual(s.finished.slice(0, 2), [0, 3]);
  assert.equal(s.turn, 1);
  assert.ok(applyAction(s, 1, { type: 'play', cards: [card('8', 0)] }).ok);
  // 1 terminou; sobra só o 2 → última posição
  assert.deepEqual(s.finished, [0, 3, 1, 2]);
  assert.equal(s.phase, 'roundEnd');
  assert.deepEqual(s.history[0].points, [3, 1, 0, 2]);
});

test('quem termina com o último lance da sequência: a vez passa ao próximo ativo depois dele', () => {
  const s = rigged([
    [card('4', 0), card('9', 0)],
    [card('K', 0)],
    [card('6', 0), card('7', 0)],
    [card('5', 1), card('10', 0)],
  ]);
  applyAction(s, 0, { type: 'play', cards: [card('4', 0)] });
  applyAction(s, 1, { type: 'play', cards: [card('K', 0)] }); // 1 termina
  assert.equal(s.turn, 2);
  applyAction(s, 2, { type: 'pass' });
  applyAction(s, 3, { type: 'pass' });
  applyAction(s, 0, { type: 'pass' });
  assert.equal(s.table, null);
  assert.equal(s.turn, 2, 'próximo com cartas depois do 1');
});

test('quadra limpa encerra a sequência imediatamente; revolução inverte e outra quadra restaura', () => {
  const q = (r) => [0, 1, 2, 3].map((x) => card(r, x));
  let s = rigged([[...q('7'), card('9', 0)], [card('8', 0), card('2', 0)], [card('3', 1), card('Q', 0)]], { rules: { quadClear: true } });
  applyAction(s, 0, { type: 'play', cards: q('7') });
  assert.equal(s.table, null);
  assert.equal(s.turn, 0, 'quem fez a quadra recomeça');
  assert.equal(s.revolution, false);

  s = rigged([[...q('7'), card('9', 0), card('K', 1)], [card('8', 0), card('2', 0), ...q('J')], [card('3', 1), card('Q', 0), card('4', 2)]], { rules: { revolution: true } });
  applyAction(s, 0, { type: 'play', cards: q('7') });
  assert.equal(s.revolution, true);
  assert.equal(s.turn, 1);
  applyAction(s, 1, { type: 'play', cards: q('J') }); // quadra de J na revolução: precisa ser menor que 7? não — J é mais fraco
  assert.equal(s.revolution, true, 'J não supera 7 na revolução');
  applyAction(s, 1, { type: 'pass' });
  applyAction(s, 2, { type: 'pass' });
  assert.equal(s.turn, 0);
  applyAction(s, 0, { type: 'play', cards: [card('K', 1)] });
  assert.match(validatePlay({ hand: s.players[1].hand, table: s.table, revolution: s.revolution, mustInclude: null }, [card('2', 0)]), /MENOR/);
  assert.ok(applyAction(s, 1, { type: 'play', cards: [card('8', 0)] }).ok);
  applyAction(s, 2, { type: 'pass' });
  applyAction(s, 0, { type: 'pass' });
  assert.equal(s.turn, 1);
  assert.ok(applyAction(s, 1, { type: 'play', cards: q('J') }).ok);
  assert.equal(s.revolution, false, 'segunda quadra restaura');

  // ambas as regras juntas: inverte e limpa
  s = rigged([[...q('7'), card('9', 0)], [card('8', 0)], [card('3', 1)]], { rules: { revolution: true, quadClear: true } });
  applyAction(s, 0, { type: 'play', cards: q('7') });
  assert.equal(s.revolution, true);
  assert.equal(s.table, null);
  // revolução reinicia na rodada seguinte
  s.players.forEach((p, i) => { if (i) { s.played.push(...p.hand); p.hand = []; } });
});

test('trocas simultâneas com 3, 4, 5 e 6 jogadores e quem começa após a troca', () => {
  for (let n = 3; n <= 6; n++) {
    const s = createMatch({ players: players(n), seed: 11 + n });
    // termina a rodada 1 com IA
    let guard = 0;
    while (s.phase === 'play' && guard++ < 2000) {
      const v = getView(s, s.turn);
      assert.ok(applyAction(s, s.turn, chooseAction(v, 'normal', Math.random)).ok);
    }
    assert.equal(s.phase, 'roundEnd');
    const ranking = s.history[0].ranking;
    assert.equal(new Set(ranking).size, n);
    nextRound(s);
    assert.equal(s.phase, 'exchange');
    assert.equal(s.revolution, false);
    assert.equal(s.turn, ranking[n - 1], 'último colocado começa');
    const pairs = exchangePairs(ranking);
    assert.equal(pairs.length, n === 3 ? 1 : 2);
    assert.deepEqual(s.exchange.pairs.map((p) => [p.winner, p.loser, p.count]), pairs.map((p) => [p.winner, p.loser, p.count]));
    const before = s.players.map((p) => p.hand.slice());
    const gifts = {};
    for (const p of s.exchange.pairs) {
      // o perdedor entrega suas melhores cartas
      const best = before[p.loser].slice().sort((a, b) => a - b).slice(-p.count);
      assert.deepEqual(p.loserGives, best);
      gifts[p.winner] = before[p.winner].slice(0, p.count);
    }
    // jogar fora da fase de troca é rejeitado
    assert.equal(applyAction(s, s.turn, { type: 'pass' }).ok, false);
    // um não vencedor não pode escolher
    const middle = ranking.find((x) => !s.exchange.pairs.some((p) => p.winner === x));
    assert.equal(applyAction(s, middle, { type: 'exchange', cards: before[middle].slice(0, 1) }).ok, false);
    for (const p of s.exchange.pairs) {
      assert.equal(applyAction(s, p.winner, { type: 'exchange', cards: before[p.winner].slice(0, p.count + 1) }).ok, false);
      assert.ok(applyAction(s, p.winner, { type: 'exchange', cards: gifts[p.winner] }).ok);
    }
    assert.equal(s.phase, 'play');
    assert.equal(checkIntegrity(s), null);
    for (const p of s.exchangeResult) {
      for (const c of p.loserGives) assert.ok(s.players[p.winner].hand.includes(c));
      for (const c of p.winnerGives) assert.ok(s.players[p.loser].hand.includes(c));
    }
    // posições intermediárias não trocam
    if (n >= 5) assert.deepEqual(s.players[middle].hand, before[middle]);
    assert.equal(s.mustInclude, null);
    assert.equal(roleName(0, n), 'Presidente');
    assert.equal(roleName(n - 1, n), 'Último Colocado');
  }
});

test('visão do jogador não expõe mãos dos outros', () => {
  const s = createMatch({ players: players(5), seed: 3 });
  const v = getView(s, 2);
  assert.deepEqual(v.hand, s.players[2].hand);
  const json = JSON.stringify(v);
  for (const p of v.players) assert.equal(p.hand, undefined);
  assert.ok(!('rng' in v));
  // as cartas de outro jogador não aparecem na visão (exceto as que coincidem por acaso em listas públicas vazias)
  assert.ok(!json.includes(JSON.stringify(s.players[0].hand)));
});

test('pontuação e desempate de partida com várias rodadas', () => {
  const s = createMatch({ players: players(4), rounds: 2, seed: 5 });
  let guard = 0;
  while (s.phase !== 'matchEnd' && guard++ < 5000) {
    if (s.phase === 'roundEnd') nextRound(s);
    else if (s.phase === 'exchange') {
      for (const p of s.exchange.pairs) applyAction(s, p.winner, { type: 'exchange', cards: chooseExchange(getView(s, p.winner), p.count) });
    } else applyAction(s, s.turn, chooseAction(getView(s, s.turn), 'normal'));
  }
  assert.equal(s.phase, 'matchEnd');
  assert.equal(s.history.length, 2);
  const total = s.scores.reduce((a, b) => a + b, 0);
  assert.equal(total, 2 * (3 + 2 + 1 + 0));
  assert.deepEqual(s.standings, computeStandings(s));
  for (let i = 1; i < s.standings.length; i++) {
    const a = s.standings[i - 1], b = s.standings[i];
    assert.ok(s.scores[a] > s.scores[b] || (s.scores[a] === s.scores[b] && s.presCount[a] >= s.presCount[b]));
  }
  // desempate manual
  s.scores = [4, 4, 4, 0];
  s.presCount = [0, 1, 1, 0];
  s.history[1].ranking = [2, 1, 0, 3];
  assert.deepEqual(computeStandings(s), [2, 1, 0, 3]);
  // partida contínua
  const c = createMatch({ players: players(3), rounds: 0, seed: 9 });
  while (c.phase === 'play') applyAction(c, c.turn, chooseAction(getView(c, c.turn), 'normal'));
  assert.equal(c.phase, 'roundEnd');
  assert.ok(endMatchNow(c).ok);
  assert.equal(c.phase, 'matchEnd');
});

test('estado sobrevive a serialização JSON (salvar/continuar) e continua igual', () => {
  const s = createMatch({ players: players(4), rounds: 3, seed: 21 });
  for (let i = 0; i < 10; i++) applyAction(s, s.turn, chooseAction(getView(s, s.turn), 'normal', () => 0.3));
  const copy = JSON.parse(JSON.stringify(s));
  const a = [], b = [];
  for (let i = 0; i < 15 && s.phase === 'play'; i++) {
    const act = chooseAction(getView(s, s.turn), 'normal', () => 0.3);
    applyAction(s, s.turn, act); applyAction(copy, copy.turn, act);
    a.push(s.eventSeq); b.push(copy.eventSeq);
  }
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(s), JSON.stringify(copy));
});
