import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, applyAction, getView, checkIntegrity, nextRound, nextRandom } from '../public/js/engine.js';
import { chooseAction, chooseExchange, legalPlays } from '../public/js/ai.js';

const DIFFS = ['facil', 'normal', 'dificil'];

/** Joga uma partida inteira só com IA. A IA recebe exclusivamente getView(). */
function simulate({ n, rounds, rules, seed, diffs }) {
  const s = createMatch({
    players: Array.from({ length: n }, (_, i) => ({ name: `B${i}`, difficulty: diffs[i % diffs.length] })),
    rounds, rules, seed,
  });
  const rng = { rng: seed * 7 + 1 };
  const rnd = () => nextRandom(rng);
  let actions = 0;
  while (s.phase !== 'matchEnd') {
    assert.ok(actions++ < 20000, 'partida não termina');
    if (s.phase === 'roundEnd') { nextRound(s); continue; }
    if (s.phase === 'exchange') {
      for (const p of s.exchange.pairs) {
        if (p.winnerGives) continue;
        const v = getView(s, p.winner);
        const r = applyAction(s, p.winner, { type: 'exchange', cards: chooseExchange(v, p.count, s.players[p.winner].difficulty) });
        assert.ok(r.ok, r.error);
      }
      assert.equal(checkIntegrity(s), null);
      continue;
    }
    const seat = s.turn;
    const v = getView(s, seat);
    assert.equal(v.hand.length > 0, true);
    const act = chooseAction(v, s.players[seat].difficulty, rnd);
    const r = applyAction(s, seat, act);
    assert.ok(r.ok, `${r.error} ${JSON.stringify(act)}`);
    const err = checkIntegrity(s);
    assert.equal(err, null, err);
    // ninguém que já terminou ou passou fica com a vez
    if (s.phase === 'play') {
      assert.ok(s.players[s.turn].hand.length > 0);
      assert.equal(s.passed[s.turn], false);
    }
  }
  return s;
}

test('partidas completas em todas as dificuldades, 3 a 6 jogadores, com e sem regras opcionais', () => {
  let games = 0;
  const ruleSets = [{}, { revolution: true }, { quadClear: true }, { revolution: true, quadClear: true }];
  for (let n = 3; n <= 6; n++) {
    for (const d of DIFFS) {
      for (const [ri, rules] of ruleSets.entries()) {
        for (let k = 0; k < 4; k++) {
          const s = simulate({ n, rounds: 3, rules, seed: n * 1000 + ri * 100 + k + DIFFS.indexOf(d) * 10, diffs: [d] });
          assert.equal(s.history.length, 3);
          for (const h of s.history) assert.equal(new Set(h.ranking).size, n);
          assert.equal(s.standings.length, n);
          games++;
        }
      }
    }
  }
  assert.equal(games, 4 * 3 * 4 * 4);
});

test('mesas mistas e força relativa (difícil deve vencer fácil na média)', () => {
  const pts = { facil: 0, normal: 0, dificil: 0 };
  for (let seed = 1; seed <= 120; seed++) {
    const diffs = ['facil', 'normal', 'dificil', 'facil', 'normal', 'dificil'].slice(0, 6);
    const shift = seed % 3;
    const order = [...diffs.slice(shift), ...diffs.slice(0, shift)];
    const s = simulate({ n: 6, rounds: 3, rules: {}, seed, diffs: order });
    s.players.forEach((p, i) => (pts[p.difficulty] += s.scores[i]));
  }
  console.log('  pontos por dificuldade (120 partidas):', pts);
  assert.ok(pts.dificil > pts.facil, JSON.stringify(pts));
});

test('a IA só escolhe jogadas legais e respeita o 3♣ inicial', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const s = createMatch({ players: Array.from({ length: 4 }, () => ({})), seed });
    const v = getView(s, s.turn);
    for (const d of DIFFS) {
      const a = chooseAction(v, d, Math.random);
      assert.equal(a.type, 'play');
      assert.ok(a.cards.includes(0));
    }
    for (const p of legalPlays(v)) assert.ok(p.cards.includes(0));
  }
});
