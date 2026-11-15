// PRESIDENTE — motor de regras (puro, sem DOM). Usado pelo navegador (modo solo)
// e pelo servidor (salas multiplayer). Nenhuma função aqui depende de UI.
//
// Carta = inteiro 0..51  →  valor = carta >> 2 (0 = "3" … 12 = "2"), naipe = carta & 3.
// Naipes: 0 ♣ paus, 1 ♦ ouros, 2 ♥ copas, 3 ♠ espadas.  O 3 de paus é a carta 0.

export const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
export const RANK_NAMES = ['3', '4', '5', '6', '7', '8', '9', '10', 'Valete', 'Dama', 'Rei', 'Ás', '2'];
export const SUITS = ['♣', '♦', '♥', '♠'];
export const SUIT_NAMES = ['paus', 'ouros', 'copas', 'espadas'];
export const COMBO_NAMES = ['', 'carta', 'par', 'trinca', 'quadra'];
export const THREE_OF_CLUBS = 0;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;

export const rankOf = (c) => c >> 2;
export const suitOf = (c) => c & 3;
export const isRed = (c) => suitOf(c) === 1 || suitOf(c) === 2;
export const cardLabel = (c) => RANKS[rankOf(c)] + SUITS[suitOf(c)];
export const cardName = (c) => `${RANK_NAMES[rankOf(c)]} de ${SUIT_NAMES[suitOf(c)]}`;

/** Força de um valor na ordem vigente (maior = mais forte). */
export const strength = (rank, revolution) => (revolution ? 12 - rank : rank);

export function comboName(count, rank) {
  if (rank == null) return COMBO_NAMES[count] || `${count} cartas`;
  if (count === 1) return `um ${RANKS[rank]}`;
  return `${COMBO_NAMES[count] || `${count} cartas`} de ${RANKS[rank]}`;
}

export function createDeck() {
  return Array.from({ length: 52 }, (_, i) => i);
}

// ---------- RNG determinístico (mulberry32) guardado no próprio estado ----------
export function nextRandom(state) {
  let s = (state.rng + 0x6d2b79f5) | 0;
  state.rng = s;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function shuffle(arr, state) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRandom(state) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const sortCards = (a) => a.sort((x, y) => x - y);

// ---------- Papéis e trocas ----------
export function roleName(pos, n) {
  if (pos === 0) return 'Presidente';
  if (pos === n - 1) return 'Último Colocado';
  if (n >= 4 && pos === 1) return 'Vice-Presidente';
  if (n >= 4 && pos === n - 2) return 'Vice-Último';
  return 'Cidadão';
}

/** Pares de troca a partir da classificação anterior (ranking[0] = Presidente). */
export function exchangePairs(ranking) {
  const n = ranking.length;
  const pairs = [{ winner: ranking[0], loser: ranking[n - 1], count: 2 }];
  if (n >= 4) pairs.push({ winner: ranking[1], loser: ranking[n - 2], count: 1 });
  return pairs;
}

/** As `count` cartas mais fortes (ordem normal) de uma mão. */
export function bestCards(hand, count) {
  return sortCards(hand.slice()).slice(-count);
}

/** Pontos de uma posição: 1º recebe n-1, … último recebe 0. */
export const pointsFor = (pos, n) => n - 1 - pos;

// ---------- Validação de jogadas (pura: também usada pela interface) ----------
/**
 * @param {{hand:number[], table:{rank:number,count:number}|null, revolution:boolean, mustInclude:number|null}} ctx
 * @param {number[]} cards
 * @returns {string|null} mensagem de erro em português, ou null se a jogada é válida.
 */
export function validatePlay(ctx, cards) {
  if (!Array.isArray(cards) || cards.length === 0) return 'Selecione ao menos uma carta.';
  const set = new Set(cards);
  if (set.size !== cards.length) return 'Carta repetida na seleção.';
  for (const c of cards) {
    if (!Number.isInteger(c) || !ctx.hand.includes(c)) return 'Essa carta não está na sua mão.';
  }
  const rank = rankOf(cards[0]);
  if (cards.some((c) => rankOf(c) !== rank)) {
    return 'As cartas precisam ter o mesmo valor (carta, par, trinca ou quadra). Sequências não são permitidas.';
  }
  if (ctx.mustInclude != null && !cards.includes(ctx.mustInclude)) {
    return 'A primeira jogada da partida precisa incluir o 3♣.';
  }
  const t = ctx.table;
  if (t) {
    if (cards.length !== t.count) {
      return `Na mesa há ${comboName(t.count, t.rank)}: jogue exatamente ${t.count} ${t.count === 1 ? 'carta' : 'cartas'}.`;
    }
    if (strength(rank, ctx.revolution) <= strength(t.rank, ctx.revolution)) {
      return ctx.revolution
        ? `Revolução ativa: é preciso um valor MENOR que ${RANKS[t.rank]}.`
        : `É preciso um valor maior que ${RANKS[t.rank]}.`;
    }
  }
  return null;
}

// ---------- Criação de partida e rodadas ----------
function randomId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

/**
 * @param {object} o
 * @param {{name:string, avatar?:number, type?:'human'|'bot', difficulty?:string}[]} o.players
 * @param {number} [o.rounds] 0 = partida contínua
 * @param {{revolution?:boolean, quadClear?:boolean}} [o.rules]
 * @param {number} [o.seed]
 */
export function createMatch({ players, rounds = 0, rules = {}, seed, id } = {}) {
  if (!Array.isArray(players) || players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new Error('A mesa precisa ter de 3 a 6 participantes.');
  }
  const n = players.length;
  const state = {
    v: 1,
    id: id || randomId(),
    rng: (seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0,
    config: {
      rounds: Math.max(0, rounds | 0),
      rules: { revolution: !!rules.revolution, quadClear: !!rules.quadClear },
    },
    players: players.map((p, i) => ({
      name: String(p.name || `Jogador ${i + 1}`),
      avatar: p.avatar ?? i,
      type: p.type === 'human' ? 'human' : 'bot',
      difficulty: p.difficulty || 'normal',
      hand: [],
    })),
    round: 0,
    phase: 'init',
    scores: Array(n).fill(0),
    presCount: Array(n).fill(0),
    history: [],
    eventSeq: 0,
    log: [],
    lastEvent: null,
  };
  startRound(state);
  return state;
}

function pushEvent(state, ev) {
  ev.seq = ++state.eventSeq;
  state.lastEvent = ev;
  state.log.push(ev);
  if (state.log.length > 40) state.log.shift();
  return ev;
}

export function startRound(state) {
  const n = state.players.length;
  state.round += 1;
  const deck = shuffle(createDeck(), state);
  const dealStart = (state.round - 1) % n;
  for (const p of state.players) p.hand = [];
  deck.forEach((c, i) => state.players[(dealStart + i) % n].hand.push(c));
  for (const p of state.players) sortCards(p.hand);

  state.revolution = false;
  state.table = null;
  state.trick = [];
  state.passed = Array(n).fill(false);
  state.finished = [];
  state.lastPlayer = null;
  state.played = [];
  state.mustInclude = null;
  state.exchange = null;
  state.exchangeResult = null;
  state.standings = null;

  const prev = state.history.length ? state.history[state.history.length - 1].ranking : null;
  state.roles = prev ? (() => { const r = Array(n); prev.forEach((s, pos) => (r[s] = pos)); return r; })() : null;

  if (!prev) {
    state.turn = state.players.findIndex((p) => p.hand.includes(THREE_OF_CLUBS));
    state.mustInclude = THREE_OF_CLUBS;
    state.phase = 'play';
  } else {
    state.exchange = {
      pairs: exchangePairs(prev).map((p) => ({
        ...p,
        loserGives: bestCards(state.players[p.loser].hand, p.count),
        winnerGives: null,
      })),
    };
    state.turn = prev[n - 1]; // o último colocado começa depois das trocas
    state.phase = 'exchange';
  }
  pushEvent(state, { type: 'deal', round: state.round, dealStart });
}

const activeSeats = (state) => state.players.map((_, i) => i).filter((i) => state.players[i].hand.length > 0);
const isFinished = (state, s) => state.players[s].hand.length === 0;

function nextActive(state, from) {
  const n = state.players.length;
  for (let i = 1; i <= n; i++) {
    const s = (from + i) % n;
    if (!isFinished(state, s)) return s;
  }
  return null;
}

function clearTrick(state, reason) {
  let leader = state.lastPlayer;
  if (leader == null || isFinished(state, leader)) leader = nextActive(state, leader ?? state.turn);
  state.table = null;
  state.trick = [];
  state.passed.fill(false);
  state.turn = leader;
  pushEvent(state, { type: 'clear', leader, reason });
}

function advanceTurn(state, from) {
  const n = state.players.length;
  const responders = activeSeats(state).filter((s) => s !== state.lastPlayer);
  if (state.table && responders.every((s) => state.passed[s])) return clearTrick(state, 'pass');
  for (let i = 1; i <= n; i++) {
    const s = (from + i) % n;
    if (!isFinished(state, s) && !state.passed[s]) {
      state.turn = s;
      return;
    }
  }
  clearTrick(state, 'pass'); // salvaguarda — não deveria ocorrer
}

function checkRoundEnd(state) {
  const active = activeSeats(state);
  if (active.length > 1) return false;
  if (active.length === 1) {
    state.finished.push(active[0]);
  }
  endRound(state);
  return true;
}

function endRound(state) {
  const n = state.players.length;
  const ranking = state.finished.slice();
  const points = Array(n).fill(0);
  ranking.forEach((seat, pos) => {
    points[seat] = pointsFor(pos, n);
    state.scores[seat] += points[seat];
  });
  state.presCount[ranking[0]] += 1;
  state.history.push({ round: state.round, ranking, points });
  state.table = null;
  state.trick = [];
  state.turn = null;
  pushEvent(state, { type: 'roundEnd', round: state.round, ranking });
  if (state.config.rounds > 0 && state.round >= state.config.rounds) finishMatch(state);
  else state.phase = 'roundEnd';
}

/** Classificação final: pontos ↓, vezes como Presidente ↓, posição na última rodada ↑. */
export function computeStandings(state) {
  const last = state.history[state.history.length - 1]?.ranking || [];
  return state.players
    .map((_, s) => s)
    .sort(
      (a, b) =>
        state.scores[b] - state.scores[a] ||
        state.presCount[b] - state.presCount[a] ||
        last.indexOf(a) - last.indexOf(b),
    );
}

function finishMatch(state) {
  state.phase = 'matchEnd';
  state.standings = computeStandings(state);
  pushEvent(state, { type: 'matchEnd', standings: state.standings });
}

/** Encerrar uma partida contínua ao fim de uma rodada. */
export function endMatchNow(state) {
  if (state.phase !== 'roundEnd') return { ok: false, error: 'Só é possível encerrar ao fim de uma rodada.' };
  finishMatch(state);
  return { ok: true };
}

export function nextRound(state) {
  if (state.phase !== 'roundEnd') return { ok: false, error: 'A rodada ainda não terminou.' };
  startRound(state);
  return { ok: true };
}

// ---------- Ações dos jogadores ----------
/**
 * Aplica uma ação. Nunca lança erro por entrada inválida: devolve {ok:false, error}.
 * @param {object} state
 * @param {number} seat
 * @param {{type:'play', cards:number[]}|{type:'pass'}|{type:'exchange', cards:number[]}} action
 */
export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return { ok: false, error: 'Ação inválida.' };
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.players.length) return { ok: false, error: 'Jogador inválido.' };
  const p = state.players[seat];

  if (action.type === 'exchange') {
    if (state.phase !== 'exchange') return { ok: false, error: 'Não é momento de troca.' };
    const pair = state.exchange.pairs.find((x) => x.winner === seat);
    if (!pair) return { ok: false, error: 'Você não precisa escolher cartas para entregar.' };
    if (pair.winnerGives) return { ok: false, error: 'Você já escolheu suas cartas.' };
    const cards = action.cards;
    if (!Array.isArray(cards) || cards.length !== pair.count || new Set(cards).size !== cards.length) {
      return { ok: false, error: `Escolha exatamente ${pair.count} ${pair.count === 1 ? 'carta' : 'cartas'}.` };
    }
    if (cards.some((c) => !p.hand.includes(c))) return { ok: false, error: 'Essa carta não está na sua mão.' };
    pair.winnerGives = sortCards(cards.slice());
    pushEvent(state, { type: 'exchangeChoice', seat });
    if (state.exchange.pairs.every((x) => x.winnerGives)) applyExchange(state);
    return { ok: true };
  }

  if (state.phase !== 'play') return { ok: false, error: 'Não é momento de jogar.' };
  if (state.turn !== seat) return { ok: false, error: 'Não é sua vez.' };
  if (isFinished(state, seat)) return { ok: false, error: 'Você já terminou suas cartas.' };
  if (state.passed[seat]) return { ok: false, error: 'Você passou e aguarda a mesa ser limpa.' };

  if (action.type === 'pass') {
    if (!state.table) return { ok: false, error: 'Você inicia a sequência: escolha cartas para jogar.' };
    state.passed[seat] = true;
    pushEvent(state, { type: 'pass', seat });
    advanceTurn(state, seat);
    return { ok: true };
  }

  if (action.type === 'play') {
    const cards = Array.isArray(action.cards) ? action.cards.slice() : action.cards;
    const err = validatePlay(
      { hand: p.hand, table: state.table, revolution: state.revolution, mustInclude: state.mustInclude },
      cards,
    );
    if (err) return { ok: false, error: err };
    sortCards(cards);
    p.hand = p.hand.filter((c) => !cards.includes(c));
    state.mustInclude = null;
    const rank = rankOf(cards[0]);
    state.table = { rank, count: cards.length, cards, seat };
    state.trick.push({ seat, cards });
    state.played.push(...cards);
    state.lastPlayer = seat;
    let revolution = false;
    if (cards.length === 4 && state.config.rules.revolution) {
      state.revolution = !state.revolution;
      revolution = true;
    }
    const done = p.hand.length === 0;
    if (done) state.finished.push(seat);
    const quadClear = cards.length === 4 && state.config.rules.quadClear;
    pushEvent(state, {
      type: 'play', seat, cards, revolution, revolutionOn: state.revolution, quadClear,
      finishedPos: done ? state.finished.length - 1 : null,
    });
    if (checkRoundEnd(state)) return { ok: true };
    if (quadClear) clearTrick(state, 'quad');
    else advanceTurn(state, seat);
    return { ok: true };
  }
  return { ok: false, error: 'Ação desconhecida.' };
}

function applyExchange(state) {
  const pairs = state.exchange.pairs;
  // Simultânea: as cartas de cada lado foram definidas a partir das mãos anteriores à troca.
  for (const x of pairs) {
    const w = state.players[x.winner];
    const l = state.players[x.loser];
    w.hand = w.hand.filter((c) => !x.winnerGives.includes(c));
    l.hand = l.hand.filter((c) => !x.loserGives.includes(c));
  }
  for (const x of pairs) {
    state.players[x.winner].hand.push(...x.loserGives);
    state.players[x.loser].hand.push(...x.winnerGives);
    sortCards(state.players[x.winner].hand);
    sortCards(state.players[x.loser].hand);
  }
  state.exchangeResult = pairs.map((x) => ({ ...x }));
  state.exchange = null;
  state.phase = 'play';
  pushEvent(state, { type: 'exchange', leader: state.turn });
}

// ---------- Visão de um jogador (somente informação permitida) ----------
/**
 * O que um participante pode ver: a própria mão e informações públicas.
 * É a ÚNICA entrada da inteligência artificial e o que o servidor envia a cada cliente.
 */
export function getView(state, seat) {
  const n = state.players.length;
  const me = seat != null ? state.players[seat] : null;
  let exchange = null;
  if (state.phase === 'exchange' && state.exchange) {
    const pending = state.exchange.pairs.filter((x) => !x.winnerGives).map((x) => x.winner);
    const asWinner = state.exchange.pairs.find((x) => x.winner === seat);
    const asLoser = state.exchange.pairs.find((x) => x.loser === seat);
    exchange = {
      pending,
      give: asWinner ? { count: asWinner.count, to: asWinner.loser, done: !!asWinner.winnerGives } : null,
      // o perdedor sabe quais cartas suas serão entregues automaticamente
      autoGive: asLoser ? { cards: asLoser.loserGives.slice(), to: asLoser.winner } : null,
    };
  }
  let exchangeResult = null;
  if (state.exchangeResult && seat != null) {
    exchangeResult = state.exchangeResult
      .filter((x) => x.winner === seat || x.loser === seat)
      .map((x) => (x.winner === seat
        ? { with: x.loser, gave: x.winnerGives.slice(), received: x.loserGives.slice(), asWinner: true }
        : { with: x.winner, gave: x.loserGives.slice(), received: x.winnerGives.slice(), asWinner: false }));
  }
  return {
    matchId: state.id,
    seat,
    n,
    phase: state.phase,
    round: state.round,
    rounds: state.config.rounds,
    rules: { ...state.config.rules },
    revolution: !!state.revolution,
    turn: state.turn,
    lastPlayer: state.lastPlayer,
    mustInclude: state.mustInclude,
    table: state.table ? { ...state.table, cards: state.table.cards.slice() } : null,
    trick: (state.trick || []).map((t) => ({ seat: t.seat, cards: t.cards.slice() })),
    played: (state.played || []).slice(),
    passed: (state.passed || []).slice(),
    finished: (state.finished || []).slice(),
    roles: state.roles ? state.roles.slice() : null,
    players: state.players.map((p, i) => ({
      name: p.name,
      avatar: p.avatar,
      type: p.type,
      count: p.hand.length,
      score: state.scores[i],
      presCount: state.presCount[i],
    })),
    hand: me ? me.hand.slice() : [],
    exchange,
    exchangeResult,
    history: state.history.map((h) => ({ round: h.round, ranking: h.ranking.slice(), points: h.points.slice() })),
    standings: state.standings ? state.standings.slice() : null,
    eventSeq: state.eventSeq,
    lastEvent: state.lastEvent ? publicEvent(state.lastEvent) : null,
    log: state.log.map(publicEvent),
  };
}

function publicEvent(e) {
  const out = { ...e };
  if (out.cards) out.cards = out.cards.slice();
  return out;
}

/** Verificação de integridade usada nos testes: as 52 cartas existem exatamente uma vez. */
export function checkIntegrity(state) {
  const all = [...state.played];
  for (const p of state.players) all.push(...p.hand);
  if (all.length !== 52) return `Total de cartas = ${all.length}`;
  if (new Set(all).size !== 52) return 'Cartas duplicadas';
  return null;
}
