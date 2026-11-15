// PRESIDENTE — adversários virtuais.
// A IA recebe SOMENTE a visão do jogador (getView): a própria mão e informações públicas
// (mesa, cartas já jogadas, passes, quantidade de cartas de cada um). Não há acesso às mãos ocultas.

import { rankOf, strength } from './engine.js';

function groupsOf(hand) {
  const g = new Map();
  for (const c of hand) {
    const r = rankOf(c);
    if (!g.has(r)) g.set(r, []);
    g.get(r).push(c);
  }
  return g;
}

/** Todas as jogadas válidas para a visão. Cada jogada: {rank, cards}. */
export function legalPlays(view) {
  const { hand, table, revolution, mustInclude } = view;
  const out = [];
  for (const [rank, cards] of groupsOf(hand)) {
    if (table) {
      if (cards.length < table.count) continue;
      if (strength(rank, revolution) <= strength(table.rank, revolution)) continue;
      out.push({ rank, cards: cards.slice(0, table.count) });
    } else {
      for (let k = 1; k <= cards.length; k++) {
        let pick = cards.slice(0, k);
        if (mustInclude != null) {
          if (rank !== rankOf(mustInclude)) continue;
          if (!pick.includes(mustInclude)) pick = [mustInclude, ...cards.filter((c) => c !== mustInclude).slice(0, k - 1)];
        }
        out.push({ rank, cards: pick });
      }
    }
  }
  return out;
}

/** Quantas cartas de cada valor ainda não foram vistas (nem jogadas, nem na minha mão). */
function unseenByRank(view) {
  const u = Array(13).fill(4);
  for (const c of view.played) u[rankOf(c)]--;
  for (const c of view.hand) u[rankOf(c)]--;
  return u;
}

/** Uma jogada é "imbatível" se ninguém pode ter combinação maior do mesmo tamanho. */
function isBoss(rank, count, view, unseen) {
  const s = strength(rank, view.revolution);
  for (let r = 0; r < 13; r++) {
    if (strength(r, view.revolution) > s && unseen[r] >= count) return false;
  }
  // uma quadra desconhecida poderia virar a ordem com revolução
  if (view.rules.revolution && count === 4 && unseen.some((x) => x === 4)) return false;
  return true;
}

function minOpponentCount(view) {
  let m = Infinity;
  view.players.forEach((p, i) => {
    if (i !== view.seat && p.count > 0) m = Math.min(m, p.count);
  });
  return m;
}

const pick = (arr, rnd) => arr[Math.floor(rnd() * arr.length) % arr.length];

/**
 * Escolhe a ação de um adversário virtual.
 * @param {object} view getView(state, seat)
 * @param {'facil'|'normal'|'dificil'} difficulty
 * @param {() => number} rnd
 */
export function chooseAction(view, difficulty = 'normal', rnd = Math.random) {
  const plays = legalPlays(view);
  if (!view.table) {
    // começando a sequência: é obrigatório jogar
    if (plays.length === 0) return { type: 'pass' }; // não acontece com mão não vazia
    return { type: 'play', cards: lead(view, plays, difficulty, rnd) };
  }
  if (plays.length === 0) return { type: 'pass' };
  const c = follow(view, plays, difficulty, rnd);
  return c ? { type: 'play', cards: c } : { type: 'pass' };
}

function lead(view, plays, difficulty, rnd) {
  const rev = view.revolution;
  const groups = groupsOf(view.hand);
  const full = [...groups.entries()]
    .map(([rank, cards]) => ({ rank, cards }))
    .filter((g) => plays.some((p) => p.rank === g.rank && p.cards.length === g.cards.length) || view.mustInclude == null)
    .sort((a, b) => strength(a.rank, rev) - strength(b.rank, rev));

  if (view.mustInclude != null) {
    // primeira jogada: 3♣ com todos os 3 (fácil às vezes joga só o 3♣)
    const all = plays.sort((a, b) => b.cards.length - a.cards.length);
    if (difficulty === 'facil' && rnd() < 0.4) return all[all.length - 1].cards;
    return all[0].cards;
  }
  if (full.length === 1) return full[0].cards; // termina a mão

  if (difficulty === 'facil') {
    if (rnd() < 0.3) return pick(plays, rnd).cards;
    return full[0].cards;
  }

  if (difficulty === 'normal') {
    // menor grupo completo; evita abrir com o valor mais forte se houver alternativa
    return full[0].cards;
  }

  // ----- Difícil -----
  const unseen = unseenByRank(view);
  const bosses = full.filter((g) => isBoss(g.rank, g.cards.length, view, unseen));
  const nonBoss = full.filter((g) => !bosses.includes(g));
  // fim de jogo: se no máximo um grupo não é imbatível, jogar os imbatíveis e depois o último
  if (nonBoss.length <= 1 && bosses.length > 0) return bosses[0].cards;
  const danger = minOpponentCount(view);
  let candidates = nonBoss.length ? nonBoss : full;
  // revolução: considerar a quadra conforme a força da mão
  if (view.rules.revolution) {
    candidates = candidates.filter((g) => g.cards.length < 4 || revolutionHelps(view, g.rank));
    if (!candidates.length) candidates = full;
  }
  if (danger <= 2) {
    // adversário quase terminando: abrir com combinações maiores que a mão dele
    const big = candidates.filter((g) => g.cards.length > danger);
    if (big.length) return big[0].cards;
    // senão, abrir com a carta mais forte possível para dificultar
    return candidates[candidates.length - 1].cards;
  }
  // preferir livrar pares/trincas baixos antes de cartas soltas igualmente baixas
  const low = candidates.filter((g) => strength(g.rank, rev) <= strength(candidates[0].rank, rev) + 1);
  low.sort((a, b) => b.cards.length - a.cards.length || strength(a.rank, rev) - strength(b.rank, rev));
  return low[0].cards;
}

function revolutionHelps(view, quadRank) {
  // soma da força da mão restante na ordem atual vs. invertida
  const rest = view.hand.filter((c) => rankOf(c) !== quadRank);
  if (!rest.length) return true;
  const now = rest.reduce((s, c) => s + strength(rankOf(c), view.revolution), 0);
  const flipped = rest.reduce((s, c) => s + strength(rankOf(c), !view.revolution), 0);
  return flipped >= now;
}

function follow(view, plays, difficulty, rnd) {
  const rev = view.revolution;
  const groups = groupsOf(view.hand);
  const sorted = plays.slice().sort((a, b) => strength(a.rank, rev) - strength(b.rank, rev));
  const handLeft = view.hand.length;

  // jogar a mão inteira é sempre bom
  const finishing = sorted.find((p) => p.cards.length === handLeft);
  if (finishing) return finishing.cards;

  if (difficulty === 'facil') {
    if (rnd() < 0.18) return null; // passa às vezes sem motivo
    if (rnd() < 0.3) return pick(sorted, rnd).cards;
    return sorted[0].cards;
  }

  const exact = sorted.filter((p) => groups.get(p.rank).length === p.cards.length);
  const topStrength = 12; // força do valor mais forte na ordem vigente

  if (difficulty === 'normal') {
    const choice = exact[0] || (sorted[0] && strength(sorted[0].rank, rev) < 8 ? sorted[0] : null);
    if (!choice) return null;
    if (strength(choice.rank, rev) >= topStrength - 1 && handLeft > 5 && rnd() < 0.6) return null; // guarda A/2
    return choice.cards;
  }

  // ----- Difícil -----
  const unseen = unseenByRank(view);
  const danger = minOpponentCount(view);
  const remainingGroupsAfter = (p) => {
    let g = groups.size;
    if (groups.get(p.rank).length === p.cards.length) g -= 1;
    return g;
  };
  // uma jogada imbatível que deixa só um grupo restante: ganha a vez e termina em seguida
  for (const p of sorted) {
    if (isBoss(p.rank, p.cards.length, view, unseen) && remainingGroupsAfter(p) <= 1) return p.cards;
  }
  if (view.rules.revolution) {
    const quads = sorted.filter((p) => p.cards.length === 4);
    for (const q of quads) if (revolutionHelps(view, q.rank)) return q.cards;
  }
  const threatened = danger <= (view.table?.count ?? 1) + 1;
  let choice = exact[0];
  if (!choice && (threatened || handLeft <= 6)) choice = sorted[0];
  if (!choice) {
    const cheap = sorted.find((p) => strength(p.rank, rev) <= 6);
    if (cheap) choice = cheap;
  }
  if (!choice) return null;
  const s = strength(choice.rank, rev);
  if (!threatened && s >= topStrength - 1 && handLeft > 4) {
    // guarda as cartas de controle, a menos que a mesa já esteja alta
    if (strength(view.table.rank, rev) < 8) return null;
  }
  return choice.cards;
}

/** Cartas que um vencedor (Presidente/Vice) entrega: as mais fracas, evitando desfazer pares. */
export function chooseExchange(view, count, difficulty = 'normal') {
  const hand = view.hand.slice().sort((a, b) => a - b); // trocas sempre na ordem normal
  if (difficulty !== 'dificil') return hand.slice(0, count);
  const groups = groupsOf(hand);
  const singles = hand.filter((c) => groups.get(rankOf(c)).length === 1);
  const out = singles.filter((c) => rankOf(c) <= 7).slice(0, count);
  for (const c of hand) if (out.length < count && !out.includes(c)) out.push(c);
  return out.sort((a, b) => a - b);
}

/** Sugestão para o jogador humano (dica). */
export function suggest(view) {
  return chooseAction(view, 'dificil', () => 0.5);
}
