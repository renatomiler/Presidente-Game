// Registro idempotente de estatísticas: cada rodada/partida é contada uma única vez,
// mesmo que a página seja recarregada no meio do processo.
import { loadStats, saveStats } from './storage.js';

/** @returns {boolean} true se registrou algo novo */
export function recordProgress(state, humanSeat, difficulty) {
  const st = loadStats();
  let changed = false;
  const n = state.players.length;
  for (const h of state.history) {
    const key = `${state.id}:${h.round}`;
    if (st.countedRounds.includes(key)) continue;
    st.countedRounds.push(key);
    st.rounds += 1;
    const pos = h.ranking.indexOf(humanSeat);
    if (pos === 0) st.president += 1;
    if (pos === n - 1) st.last += 1;
    changed = true;
  }
  if (state.phase === 'matchEnd' && !st.countedMatches.includes(state.id)) {
    st.countedMatches.push(state.id);
    const pos = state.standings.indexOf(humanSeat);
    const won = pos === 0;
    st.matches += 1;
    if (won) { st.wins += 1; st.streak += 1; st.bestStreak = Math.max(st.bestStreak, st.streak); } else st.streak = 0;
    st.history.unshift({
      id: state.id, date: Date.now(), n, difficulty, rounds: state.history.length,
      pos: pos + 1, score: state.scores[humanSeat], won,
    });
    st.history = st.history.slice(0, 30);
    changed = true;
  }
  st.countedRounds = st.countedRounds.slice(-400);
  st.countedMatches = st.countedMatches.slice(-200);
  if (changed) saveStats(st);
  return changed;
}
