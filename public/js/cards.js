// Renderização das cartas (HTML + SVG embutido).
import { RANKS, rankOf, suitOf, isRed, cardName } from './engine.js';

const use = (id) => `<svg><use href="#${id}"/></svg>`;

export function cardHTML(c, extraClass = '') {
  const r = rankOf(c);
  const s = suitOf(c);
  const label = RANKS[r];
  const suit = use(`s-${s}`);
  let mid;
  if (r >= 8 && r <= 10) {
    mid = `<span class="mid face">${use('i-crown').replace('<svg>', '<svg class="crown">')}<b>${label}</b>${suit.replace('<svg>', '<svg class="fs">')}</span>`;
  } else if (r === 11) {
    mid = `<span class="mid ace">${suit}</span>`;
  } else {
    mid = `<span class="mid">${suit}</span>`;
  }
  return `<div class="card${isRed(c) ? ' red' : ''} ${extraClass}" data-c="${c}" role="option" aria-label="${cardName(c)}">`
    + `<span class="ix"><b>${label}</b>${suit}</span>${mid}<span class="ix br"><b>${label}</b>${suit}</span></div>`;
}

export function cardsHTML(cards, extraClass = '') {
  return cards.map((c) => cardHTML(c, extraClass)).join('');
}
