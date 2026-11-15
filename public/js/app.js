// PRESIDENTE — interface e controladores (solo offline e salas online).
import * as E from './engine.js';
import { chooseAction, chooseExchange, suggest, legalPlays } from './ai.js';
import {
  loadPrefs, savePrefs, loadStats, saveStats, emptyStats, loadGame, saveGame, clearGame, loadMp, saveMp, clearMp,
} from './storage.js';
import { recordProgress } from './stats.js';
import { avatarSVG, AVATAR_COUNT } from './avatars.js';
import { cardHTML } from './cards.js';
import { sfx, unlockAudio, setSoundEnabled } from './audio.js';
import { NetClient, checkServer, inviteLink } from './net.js';
import { APP_VERSION } from './config.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BOT_NAMES = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Fábio', 'Gabi', 'Heitor', 'Iara', 'Júlio', 'Lúcia', 'Marcos'];
const DIFF_LABEL = { facil: 'Fácil', normal: 'Normal', dificil: 'Difícil' };
const SPEED = { lenta: 1150, normal: 720, rapida: 380 };
const canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches;

let prefs = loadPrefs();
setSoundEnabled(prefs.sound);
let ctrl = null;
const ui = {
  selected: new Set(), hint: null, lastSeq: -1, flyFrom: null, prevTrickHTML: '', prevTrickLen: 0,
  modal: null, roundShown: null, exchangeShown: null, matchKey: null, pd: null,
};

// =====================================================================
// Navegação
// =====================================================================
function show(id) {
  $$('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  if (id === 'home') refreshHome();
  if (id === 'stats') renderStats();
  if (id === 'settings') renderSettings();
  if (id === 'game') { layout(); render(); }
}
$$('[data-back]').forEach((b) => b.addEventListener('click', () => {
  const to = ui.backTo || 'home';
  ui.backTo = null;
  show(to);
  if (to === 'game' && ctrl && ctrl.resume) ctrl.resume();
}));

function toast(msg, ms = 2400) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), ms);
}
function banner(text) {
  const b = $('#banner');
  b.innerHTML = `<span>${esc(text)}</span>`;
  b.hidden = false;
  clearTimeout(banner.t);
  banner.t = setTimeout(() => (b.hidden = true), 1350);
}
function vibrate(ms) { if (prefs.vibration && canVibrate) try { navigator.vibrate(ms); } catch { /* ignore */ } }

function openModal(html, { onClose, dismissable = false } = {}) {
  $('#modal-body').innerHTML = html;
  $('#modal').hidden = false;
  ui.modal = { onClose };
  $('#modal').onclick = (e) => { if (dismissable && e.target.id === 'modal') closeModal(); };
}
function closeModal() {
  const m = ui.modal;
  $('#modal').hidden = true;
  ui.modal = null;
  if (m && m.onClose) m.onClose();
  if (ctrl && ctrl.resume) ctrl.resume();
}
function confirmBox(text, okLabel = 'Confirmar') {
  return new Promise((resolve) => {
    openModal(`<p>${esc(text)}</p><div class="modal-actions"><button class="btn btn-gold" id="cf-ok">${esc(okLabel)}</button><button class="btn" id="cf-no">Cancelar</button></div>`);
    $('#cf-ok').onclick = () => { closeModal(); resolve(true); };
    $('#cf-no').onclick = () => { closeModal(); resolve(false); };
  });
}

// primeira interação libera o áudio (exigência do Safari)
window.addEventListener('pointerdown', unlockAudio, { capture: true });
window.addEventListener('keydown', unlockAudio, { capture: true });

// =====================================================================
// Tela inicial
// =====================================================================
function savedSolo() {
  const g = loadGame();
  return g && g.state && g.state.phase !== 'matchEnd' ? g : null;
}
function refreshHome() {
  $('#btn-continue').hidden = !savedSolo();
  $('#btn-install').hidden = isStandalone();
  $('#offline-badge').hidden = !prefs.offlineReady;
}
$('#btn-quick').onclick = async () => {
  if (savedSolo() && !(await confirmBox('Iniciar uma nova partida? A partida salva será descartada (sem contar como derrota).', 'Nova partida'))) return;
  startSolo({ players: 4, difficulty: prefs.difficulty, rounds: prefs.rounds, rules: { revolution: prefs.revolution, quadClear: prefs.quadClear } });
};
$('#btn-continue').onclick = () => {
  const g = savedSolo();
  if (g) resumeSolo(g);
};
$('#btn-custom').onclick = () => { fillForm($('#setup-form'), prefs); show('setup'); };
$('#btn-howto').onclick = () => show('howto');
$('#btn-stats').onclick = () => show('stats');
$('#btn-settings').onclick = () => show('settings');
$('#btn-friends').onclick = () => openFriends();
$('#btn-install').onclick = showInstall;
$('#btn-install-2').onclick = showInstall;

// ---------- formulários (segmentos + toggles) ----------
function fillForm(form, values) {
  form.querySelectorAll('.seg[data-name]').forEach((seg) => {
    const v = String(values[seg.dataset.name]);
    seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.value === v));
  });
  form.querySelectorAll('input[type=checkbox]').forEach((i) => { if (i.name in values) i.checked = !!values[i.name]; });
  form.querySelectorAll('input:not([type])').forEach((i) => { if (i.name in values) i.value = values[i.name]; });
}
function readForm(form) {
  const out = {};
  form.querySelectorAll('.seg[data-name]').forEach((seg) => {
    const on = seg.querySelector('button.on');
    if (on) out[seg.dataset.name] = /^\d+$/.test(on.value) ? +on.value : on.value;
  });
  form.querySelectorAll('input[type=checkbox]').forEach((i) => { if (i.name) out[i.name] = i.checked; });
  form.querySelectorAll('input:not([type])').forEach((i) => { if (i.name) out[i.name] = i.value; });
  return out;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('.seg button');
  if (!b || b.disabled) return;
  e.preventDefault();
  b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  b.parentElement.dispatchEvent(new Event('change', { bubbles: true }));
});

$('#btn-start-custom').onclick = async () => {
  const v = readForm($('#setup-form'));
  prefs = { ...prefs, ...v };
  savePrefs(prefs);
  setSoundEnabled(prefs.sound);
  if (savedSolo() && !(await confirmBox('Iniciar uma nova partida? A partida salva será descartada.', 'Nova partida'))) return;
  startSolo({ players: v.players, difficulty: v.difficulty, rounds: v.rounds, rules: { revolution: v.revolution, quadClear: v.quadClear } });
};

// =====================================================================
// Controlador SOLO (offline). A IA recebe apenas getView() do próprio assento.
// =====================================================================
class SoloController {
  constructor(saved) {
    this.kind = 'solo';
    this.state = saved.state;
    this.meta = saved.meta;
    this.mySeat = 0;
    this.timer = null;
    this.paused = false;
  }

  static create({ players, difficulty, rounds, rules }) {
    const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
    const avatars = [...Array(AVATAR_COUNT).keys()].filter((a) => a !== prefs.avatar).sort(() => Math.random() - 0.5);
    const list = [{ name: prefs.name || 'Você', avatar: prefs.avatar, type: 'human' }];
    for (let i = 1; i < players; i++) list.push({ name: names[i - 1], avatar: avatars[i - 1], type: 'bot', difficulty });
    const state = E.createMatch({ players: list, rounds, rules });
    return new SoloController({ state, meta: { kind: 'solo', difficulty, createdAt: Date.now() } });
  }

  get view() { return E.getView(this.state, 0); }
  get canControlRound() { return true; }
  seatStatus() { return null; }

  save() { saveGame({ state: this.state, meta: this.meta }); }

  act(action) {
    const r = E.applyAction(this.state, 0, action);
    if (r.ok) this.after();
    return r;
  }

  nextRound() { if (E.nextRound(this.state).ok) this.after(); }
  endMatch() { if (E.endMatchNow(this.state).ok) this.after(); }

  after() {
    recordProgress(this.state, 0, this.meta.difficulty);
    this.save();
    render();
    this.schedule();
  }

  pause() { this.paused = true; clearTimeout(this.timer); }
  resume() { this.paused = false; this.schedule(); }
  stop() { this.pause(); }

  delay() {
    let d = SPEED[prefs.speed] || SPEED.normal;
    if (this.state.players[0].hand.length === 0) d *= 0.55;
    if (this.state.lastEvent && this.state.lastEvent.type === 'clear') d *= 1.5;
    return d;
  }

  schedule() {
    clearTimeout(this.timer);
    if (this.paused || ui.modal || !$('#game').classList.contains('active')) return;
    const s = this.state;
    if (s.phase === 'exchange') {
      const botPending = s.exchange.pairs.find((p) => !p.winnerGives && p.winner !== 0);
      if (botPending) {
        this.timer = setTimeout(() => {
          const v = E.getView(s, botPending.winner);
          E.applyAction(s, botPending.winner, { type: 'exchange', cards: chooseExchange(v, botPending.count, s.players[botPending.winner].difficulty) });
          this.after();
        }, 350);
      }
      return;
    }
    if (s.phase !== 'play') return;
    if (s.turn === 0) {
      const v = this.view;
      if (prefs.autoPass && v.table && !v.passed[0] && legalPlays(v).length === 0) {
        this.timer = setTimeout(() => {
          if (this.state.turn !== 0) return;
          E.applyAction(this.state, 0, { type: 'pass' });
          toast('Sem jogada possível: você passou.');
          this.after();
        }, this.delay() * 1.1);
      }
      return;
    }
    this.timer = setTimeout(() => {
      const seat = s.turn;
      if (seat == null || seat === 0 || s.phase !== 'play') return;
      const v = E.getView(s, seat); // somente a mão do próprio bot + informações públicas
      const action = chooseAction(v, s.players[seat].difficulty, Math.random);
      const r = E.applyAction(s, seat, action);
      if (!r.ok) E.applyAction(s, seat, v.table ? { type: 'pass' } : { type: 'play', cards: [v.hand[0]] });
      this.after();
    }, this.delay());
  }
}

function startSolo(opts) {
  if (ctrl) ctrl.stop();
  ctrl = SoloController.create(opts);
  ctrl.save();
  enterGame();
}
function resumeSolo(saved) {
  if (ctrl) ctrl.stop();
  ctrl = new SoloController(saved);
  enterGame();
}
function enterGame() {
  ui.selected.clear();
  ui.hint = null;
  const v = ctrl.view;
  ui.lastSeq = v.eventSeq - (v.lastEvent && v.lastEvent.type === 'deal' ? 1 : 0); // anima a distribuição de uma partida nova
  ui.roundShown = null;
  ui.exchangeShown = null;
  ui.prevTrickHTML = '';
  ui.prevTrickLen = v.trick.length;
  show('game');
  if (ctrl.resume) ctrl.resume();
}

// =====================================================================
// Mesa: layout responsivo
// =====================================================================
function setAppHeight() {
  const h = window.innerHeight;
  document.documentElement.style.setProperty('--app-h', `${h}px`);
}
function layout() {
  setAppHeight();
  const W = window.innerWidth;
  const H = window.innerHeight;
  const landscape = W > H && H < 560;
  let cw;
  if (landscape) cw = Math.max(40, Math.min(H * 0.17, 72));
  else cw = Math.max(44, Math.min(W * 0.16, H * 0.105, 92));
  document.documentElement.style.setProperty('--cw', `${Math.round(cw)}px`);
  sizePile();
  fitHand();
}
function sizePile() {
  const t = $('#table');
  if (!t || !t.clientHeight) return;
  const pw = Math.max(40, Math.min(((t.clientHeight - 30) * 0.7) / 1.42, t.clientWidth * 0.23, 110));
  document.documentElement.style.setProperty('--pw', `${Math.round(pw)}px`);
}
function fitHand() {
  const hand = $('#hand');
  if (!hand) return;
  const n = hand.children.length;
  const cw = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw')) || 58;
  const avail = hand.clientWidth - 16;
  if (n <= 1 || avail <= 0) { hand.style.setProperty('--ov', '0px'); hand.classList.add('center'); return; }
  let step = (avail - cw) / (n - 1);
  step = Math.min(step, cw + 4);
  const minStep = cw * 0.38;
  const scroll = step < minStep;
  if (scroll) step = minStep;
  hand.style.setProperty('--ov', `${(step - cw).toFixed(1)}px`);
  hand.classList.toggle('center', !scroll);
}
let resizeT;
function onResize() {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => { layout(); if ($('#game').classList.contains('active')) render(); }, 60);
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', onResize);
if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);

// =====================================================================
// Mesa: renderização
// =====================================================================
function roleTitle(pos, n) { return E.roleName(pos, n); }
function shortRole(pos, n) {
  return { Presidente: 'Presidente', 'Vice-Presidente': 'Vice', 'Vice-Último': 'Vice-Último', 'Último Colocado': 'Último', Cidadão: 'Cidadão' }[roleTitle(pos, n)];
}
function seatOrder(v) {
  const out = [];
  for (let i = 1; i < v.n; i++) out.push((v.seat + i) % v.n);
  return out;
}
function sortHand(hand, v) {
  const rev = v.revolution;
  const st = (c) => E.strength(E.rankOf(c), rev) * 4 + E.suitOf(c);
  const h = hand.slice();
  if (prefs.sortMode === 'desc') return h.sort((a, b) => st(b) - st(a));
  if (prefs.sortMode === 'groups') {
    const cnt = {};
    h.forEach((c) => (cnt[E.rankOf(c)] = (cnt[E.rankOf(c)] || 0) + 1));
    return h.sort((a, b) => cnt[E.rankOf(b)] - cnt[E.rankOf(a)] || st(a) - st(b));
  }
  return h.sort((a, b) => st(a) - st(b));
}

function myTask(v) {
  if (v.phase === 'exchange' && v.exchange && v.exchange.give && !v.exchange.give.done) return 'exchange';
  if (v.phase === 'play' && v.turn === v.seat && v.hand.length) return 'play';
  return null;
}

function statusText(v) {
  const name = (s) => (s === v.seat ? 'Você' : v.players[s].name);
  const n = v.n;
  if (v.phase === 'exchange') {
    const ex = v.exchange;
    if (ex.give && !ex.give.done) {
      const pos = v.roles[v.seat];
      return { text: `Você é ${roleTitle(pos, n)}: escolha ${ex.give.count} ${ex.give.count === 1 ? 'carta' : 'cartas'} para entregar a ${name(ex.give.to)}.`, mine: true };
    }
    return { text: 'Trocas de cartas em andamento…' };
  }
  if (v.phase !== 'play') return { text: '' };
  const fin = v.finished.indexOf(v.seat);
  if (fin >= 0) return { text: `Você terminou em ${fin + 1}º — ${roleTitle(fin, n)}! Acompanhe o fim da rodada.` };
  if (v.turn === v.seat) {
    if (v.mustInclude != null) return { text: 'Sua vez: comece com o 3♣ (pode incluir outros 3).', mine: true };
    if (!v.table) return { text: 'Sua vez: mesa livre, jogue o que quiser.', mine: true };
    return { text: `Sua vez: supere ${E.comboName(v.table.count, v.table.rank)} ou passe.`, mine: true };
  }
  if (v.passed[v.seat]) return { text: 'Você passou. Aguarde a mesa ser limpa.' };
  const away = ctrl.seatStatus && ctrl.seatStatus(v.turn);
  return { text: `${name(v.turn)} ${away === 'bot' ? '(computador)' : ''} está jogando`.replace('  ', ' '), dots: true };
}

function render() {
  if (!ctrl) return;
  const v = ctrl.view;
  if (!v) return;
  processEvents(v);

  // topo
  const rounds = v.rounds ? `Rodada ${v.round}/${v.rounds}` : `Rodada ${v.round} · contínua`;
  $('#g-round').textContent = rounds;
  $('#g-rev').hidden = !v.revolution;
  $('#btn-sound use').setAttribute('href', prefs.sound ? '#i-sound' : '#i-mute');

  // adversários
  const opps = seatOrder(v);
  $('#opps').innerHTML = opps.map((s) => seatHTML(v, s)).join('');
  sizePile();

  // meu selo
  const myFin = v.finished.indexOf(v.seat);
  const myRole = v.roles ? v.roles[v.seat] : null;
  $('#me').className = `me${v.turn === v.seat && v.phase === 'play' ? ' turn' : ''}`;
  $('#me').innerHTML = `<div class="av">${avatarSVG(v.players[v.seat].avatar)}</div>${myRole === 0 ? '<svg class="role"><use href="#i-crown"/></svg>' : ''}<div class="nm">${myFin >= 0 ? `${myFin + 1}º` : myRole != null ? shortRole(myRole, v.n) : 'Você'}</div>`;

  renderPile(v);

  // mão
  const handSet = new Set(v.hand);
  for (const c of [...ui.selected]) if (!handSet.has(c)) ui.selected.delete(c);
  const task = myTask(v);
  const hand = $('#hand');
  const sorted = sortHand(v.hand, v);
  const autoGive = v.phase === 'exchange' && v.exchange && v.exchange.autoGive ? v.exchange.autoGive.cards : [];
  hand.innerHTML = sorted.map((c) => cardHTML(c, `${ui.selected.has(c) ? 'sel' : ''} ${ui.hint && ui.hint.includes(c) ? 'hint' : ''} ${autoGive.includes(c) ? 'exch' : ''}`)).join('');
  hand.querySelectorAll('.card').forEach((el) => { el.tabIndex = 0; el.setAttribute('aria-selected', el.classList.contains('sel')); });
  hand.classList.toggle('disabled', !task);
  fitHand();
  animateDeal(v);

  // status
  const st = statusText(v);
  $('#status').className = `status${st.mine ? ' mine' : ''}`;
  $('#status').innerHTML = esc(st.text) + (st.dots ? '<span class="dots"></span>' : '');
  if (ctrl.deadline && ctrl.deadline(v)) $('#status').innerHTML += ` <small>(${ctrl.deadline(v)}s)</small>`;

  // botões e motivo
  const sel = [...ui.selected];
  const play = $('#btn-play');
  const pass = $('#btn-pass');
  let reason = '';
  const pending = ctrl.pending;
  if (task === 'exchange') {
    const need = v.exchange.give.count;
    play.textContent = `ENTREGAR (${sel.length}/${need})`;
    play.disabled = sel.length !== need || pending;
    pass.disabled = true;
    pass.style.visibility = 'hidden';
    reason = sel.length > need ? `Escolha apenas ${need}.` : '';
  } else {
    play.textContent = 'JOGAR';
    pass.style.visibility = '';
    if (task === 'play') {
      const err = sel.length ? E.validatePlay({ hand: v.hand, table: v.table, revolution: v.revolution, mustInclude: v.mustInclude }, sel) : 'Selecione cartas para jogar.';
      play.disabled = !!err || pending;
      if (sel.length) reason = err || '';
      pass.disabled = !v.table || pending;
      if (!sel.length && v.table && legalPlays(v).length === 0) reason = 'Você não tem jogada que supere a mesa — toque em PASSAR.';
    } else {
      play.disabled = true;
      pass.disabled = true;
      if (sel.length && v.phase === 'play' && v.finished.indexOf(v.seat) < 0) reason = 'Aguarde sua vez para jogar a seleção.';
    }
  }
  $('#reason').textContent = reason;
  $('#btn-hint').disabled = !task;
  $('#sort-label').textContent = { asc: '↑', desc: '↓', groups: '≡' }[prefs.sortMode] || '↑';

  // rede
  const net = $('#g-net');
  if (ctrl.kind === 'mp') {
    net.hidden = false;
    const ok = ctrl.net.status === 'open';
    net.textContent = ok ? `Sala ${ctrl.code}` : 'Reconectando…';
    net.classList.toggle('bad', !ok);
  } else net.hidden = true;

  maybeShowModals(v);
}

function seatHTML(v, s) {
  const p = v.players[s];
  const fin = v.finished.indexOf(s);
  const role = v.roles ? v.roles[s] : null;
  const status = ctrl.seatStatus ? ctrl.seatStatus(s) : null;
  let tag = '';
  let tagClass = '';
  if (fin >= 0) { tag = `${fin + 1}º ${shortRole(fin, v.n)}`; tagClass = 'done'; }
  else if (v.phase === 'play' && v.passed[s]) { tag = 'Passou'; tagClass = 'pass'; }
  else if (status === 'away') tag = 'ausente · computador';
  else if (status === 'offline') tag = 'desconectado';
  else if (role != null) tag = shortRole(role, v.n);
  else if (status === 'bot') tag = 'computador';
  const turn = v.phase === 'play' && v.turn === s;
  const cls = ['seat', turn && 'turn', v.passed[s] && v.phase === 'play' && 'passed', fin >= 0 && 'out', (status === 'away' || status === 'offline') && 'away'].filter(Boolean).join(' ');
  return `<div class="${cls}" data-seat="${s}"><div class="av">${avatarSVG(p.avatar)}<span class="cnt" aria-label="${p.count} cartas">${p.count}</span>${role === 0 ? '<svg class="role"><use href="#i-crown"/></svg>' : ''}</div>`
    + `<div class="meta"><div class="nm">${esc(p.name)}</div><div class="tag ${tagClass}">${esc(tag)}</div></div></div>`;
}

function renderPile(v) {
  const pile = $('#pile');
  const trick = v.trick.slice(-3);
  const html = trick.map((t, i) => {
    const k = trick.length - 1 - i;
    const tr = `translate(${-k * 16}px, ${-k * 12}px) rotate(${-k * 5}deg)`;
    return `<div class="play${k ? ' old' : ' top'}" style="transform:${tr};z-index:${10 - k}" data-seat="${t.seat}">${t.cards.map((c) => cardHTML(c)).join('')}</div>`;
  }).join('');
  const prevHTML = ui.prevTrickHTML;
  const newPlay = v.trick.length > 0 && (v.trick.length !== ui.prevTrickLen || html !== prevHTML) && ui.animPlay;
  if (v.trick.length === 0 && ui.prevTrickLen > 0 && prevHTML) {
    // mesa limpa: as cartas saem deslizando
    const g = document.createElement('div');
    g.className = 'ghost';
    g.innerHTML = prevHTML;
    pile.innerHTML = '';
    pile.appendChild(g);
    g.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-30px) scale(.85)' }], { duration: animMs(1.2), easing: 'ease-in', fill: 'forwards' })
      .finished.then(() => g.remove()).catch(() => {});
  } else if (html !== prevHTML) {
    pile.innerHTML = html;
  }
  ui.prevTrickHTML = html;
  ui.prevTrickLen = v.trick.length;
  if (newPlay) {
    const top = pile.querySelector('.play.top');
    if (top) flyIn(top, ui.animPlay);
  }
  ui.animPlay = null;

  const label = $('#table-label');
  const name = (s) => (s === v.seat ? 'Você' : v.players[s].name);
  if (v.phase === 'play' && v.table) label.textContent = `${E.comboName(v.table.count, v.table.rank)} · ${name(v.table.seat)}`;
  else if (v.phase === 'play' && v.turn != null) label.textContent = v.mustInclude != null ? `${name(v.turn)} começa com o 3♣` : `Mesa livre · ${name(v.turn)} começa`;
  else label.textContent = '';
}

function animMs(f = 1) { return Math.round((SPEED[prefs.speed] || 720) * 0.42 * f); }

function flyIn(el, info) {
  const cards = [...el.querySelectorAll('.card')];
  cards.forEach((card, i) => {
    const t = card.getBoundingClientRect();
    let src = null;
    if (info.seat === (ctrl.view.seat) && ui.flyFrom && ui.flyFrom[+card.dataset.c]) src = ui.flyFrom[+card.dataset.c];
    if (!src) {
      const seatEl = document.querySelector(`#opps .seat[data-seat="${info.seat}"] .av`) || $('#me');
      src = seatEl.getBoundingClientRect();
    }
    const dx = src.left + src.width / 2 - (t.left + t.width / 2);
    const dy = src.top + src.height / 2 - (t.top + t.height / 2);
    const sc = Math.max(0.3, Math.min(1.2, src.width / t.width));
    card.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(${sc}) rotate(${-12 + i * 6}deg)`, opacity: 0.4 },
      { transform: 'none', opacity: 1 },
    ], { duration: animMs(), easing: 'cubic-bezier(.2,.8,.2,1)', delay: i * 30, fill: 'backwards' });
  });
  ui.flyFrom = null;
}

function animateDeal(v) {
  if (!ui.dealAnim) return;
  ui.dealAnim = false;
  const pile = $('#table').getBoundingClientRect();
  const cx = pile.left + pile.width / 2;
  const cy = pile.top + pile.height / 2;
  $$('#hand .card').forEach((card, i) => {
    const r = card.getBoundingClientRect();
    card.animate([
      { transform: `translate(${cx - r.left - r.width / 2}px, ${cy - r.top - r.height / 2}px) scale(.5) rotate(20deg)`, opacity: 0 },
      { transform: 'none', opacity: 1 },
    ], { duration: animMs(0.9), delay: i * Math.max(18, animMs(0.09)), easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
  });
  $$('#opps .seat .cnt').forEach((c) => c.animate([{ transform: 'scale(0)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: animMs(1.6) }));
  sfx('deal');
}

/** Reage a eventos novos (sons, faixas, animações). Nunca reaplica eventos já vistos. */
function processEvents(v) {
  if (ui.lastSeq < 0) ui.lastSeq = v.eventSeq;
  const fresh = v.log.filter((e) => e.seq > ui.lastSeq);
  if (!fresh.length) return;
  ui.lastSeq = v.eventSeq;
  const name = (s) => (s === v.seat ? 'Você' : v.players[s].name);
  let myTurnNow = false;
  for (const e of fresh) {
    if (e.type === 'deal') { ui.dealAnim = true; ui.selected.clear(); ui.hint = null; ui.prevTrickHTML = ''; ui.prevTrickLen = 0; }
    if (e.type === 'play') {
      ui.animPlay = { seat: e.seat };
      sfx('play');
      if (e.revolution) { banner(e.revolutionOn ? 'REVOLUÇÃO!' : 'ORDEM RESTAURADA'); sfx('revolution'); }
      if (e.quadClear) toast(`Quadra limpa! ${name(e.seat)} começa a nova sequência.`);
      if (e.finishedPos != null) {
        const t = E.roleName(e.finishedPos, v.n);
        if (e.seat === v.seat) { banner(`${e.finishedPos + 1}º LUGAR`); sfx(e.finishedPos === 0 ? 'win' : 'card'); }
        else toast(`${name(e.seat)} terminou em ${e.finishedPos + 1}º — ${t}`);
      }
    }
    if (e.type === 'pass') sfx('pass');
    if (e.type === 'clear') sfx('clear');
    if (e.type === 'exchange') ui.selected.clear();
  }
  if (v.phase === 'play' && v.turn === v.seat && fresh.some((e) => e.type !== 'deal')) myTurnNow = true;
  if (v.phase === 'exchange' && v.exchange && v.exchange.give && !v.exchange.give.done) myTurnNow = true;
  if (myTurnNow) { setTimeout(() => sfx('turn'), 120); vibrate(15); }
  ui.hint = null;
}

// ---------- modais automáticos: trocas e fim de rodada ----------
function maybeShowModals(v) {
  if (ui.modal) return;
  const key = `${v.matchId}:${v.round}`;
  if (v.phase === 'play' && v.exchangeResult && v.exchangeResult.length && ui.exchangeShown !== key && v.trick.length === 0 && v.played.length === 0) {
    ui.exchangeShown = key;
    showExchangeSummary(v);
    return;
  }
  if ((v.phase === 'roundEnd' || v.phase === 'matchEnd') && ui.roundShown !== `${key}:${v.phase}`) {
    ui.roundShown = `${key}:${v.phase}`;
    showRoundEnd(v);
  }
}

function showExchangeSummary(v) {
  const name = (s) => esc(v.players[s].name);
  const rows = v.exchangeResult.map((x) => {
    const myRole = E.roleName(v.roles[v.seat], v.n);
    return `<p>Como <b>${myRole}</b>, você entregou a <b>${name(x.with)}</b>:</p><div class="mini-cards">${x.gave.map((c) => cardHTML(c, 'small')).join('')}</div>`
      + `<p>e recebeu:</p><div class="mini-cards">${x.received.map((c) => cardHTML(c, 'small')).join('')}</div>`;
  }).join('');
  if (ctrl.pause) ctrl.pause();
  openModal(`<h2>Trocas da rodada ${v.round}</h2>${rows}<p class="note">${name(v.turn)} (último colocado) começa.</p><div class="modal-actions"><button class="btn btn-gold" id="ex-ok">OK</button></div>`);
  $('#ex-ok').onclick = closeModal;
}

function rankRows(v, order, { pointsOf, sub }) {
  return `<ol class="rank-list">${order.map((s, i) => `<li class="${s === v.seat ? 'me-row' : ''}"><span class="pos">${i + 1}º</span><span class="av">${avatarSVG(v.players[s].avatar)}</span>`
    + `<span class="who"><b>${esc(s === v.seat ? `${v.players[s].name} (você)` : v.players[s].name)}</b><small>${esc(sub(s, i))}</small></span><span class="pts">${pointsOf(s, i)}</span></li>`).join('')}</ol>`;
}

function showRoundEnd(v) {
  const h = v.history[v.history.length - 1];
  if (!h) return;
  if (ctrl.pause) ctrl.pause();
  const isMatch = v.phase === 'matchEnd';
  let html;
  if (!isMatch) {
    html = `<h2>Fim da rodada ${h.round}</h2>`
      + rankRows(v, h.ranking, { pointsOf: (s) => `+${h.points[s]} <small>(${v.players[s].score})</small>`, sub: (s, i) => E.roleName(i, v.n) })
      + `<p class="note">Pontos por rodada: 1º = ${v.n - 1}, … último = 0. Na próxima rodada acontecem as trocas de cartas.</p>`;
    const can = ctrl.canControlRound;
    html += `<div class="modal-actions">${can ? '<button class="btn btn-gold" id="re-next">PRÓXIMA RODADA</button>' : '<p class="note">Aguardando o criador da sala iniciar a próxima rodada (início automático em instantes).</p>'}`
      + `${can && !v.rounds ? '<button class="btn" id="re-end">ENCERRAR PARTIDA</button>' : ''}<button class="btn btn-sm" id="re-menu">${ctrl.kind === 'mp' ? 'Sair da sala' : 'Menu (progresso salvo)'}</button></div>`;
    sfx(h.ranking[0] === v.seat ? 'win' : 'card');
  } else {
    const st = v.standings;
    const won = st[0] === v.seat;
    html = `<h2>${won ? 'Você venceu a partida!' : `${esc(v.players[st[0]].name)} venceu a partida`}</h2>`
      + rankRows(v, st, { pointsOf: (s) => `${v.players[s].score} pts`, sub: (s) => `${v.players[s].presCount}× Presidente` })
      + '<p class="note">Desempate: mais vezes Presidente, depois melhor posição na última rodada.</p>'
      + `<div class="modal-actions">${ctrl.kind === 'solo' ? '<button class="btn btn-gold" id="re-again">NOVA PARTIDA</button>' : ctrl.canControlRound ? '<button class="btn btn-gold" id="re-again">VOLTAR À SALA</button>' : '<p class="note">Aguardando o criador da sala.</p>'}`
      + `<button class="btn" id="re-menu">${ctrl.kind === 'mp' ? 'Sair da sala' : 'Menu'}</button></div>`;
    sfx(won ? 'win' : 'lose');
  }
  openModal(html, { onClose: null });
  const next = $('#re-next');
  if (next) next.onclick = () => { closeModal(); ctrl.nextRound(); };
  const end = $('#re-end');
  if (end) end.onclick = () => { closeModal(); ctrl.endMatch(); };
  const again = $('#re-again');
  if (again) again.onclick = () => {
    closeModal();
    if (ctrl.kind === 'solo') {
      const s = ctrl.state;
      clearGame();
      startSolo({ players: s.players.length, difficulty: ctrl.meta.difficulty, rounds: s.config.rounds, rules: s.config.rules });
    } else ctrl.rematch();
  };
  $('#re-menu').onclick = () => { closeModal(); leaveGame(); };
}

// =====================================================================
// Mesa: interação
// =====================================================================
const handEl = $('#hand');
handEl.addEventListener('pointerdown', (e) => { ui.pd = { x: e.clientX, y: e.clientY, sl: handEl.scrollLeft }; }, { passive: true });
handEl.addEventListener('click', (e) => {
  const el = e.target.closest('.card');
  if (!el) return;
  const pd = ui.pd;
  // ignora toques que foram, na verdade, rolagem da mão
  if (pd && e.detail !== 0 && (Math.abs(e.clientX - pd.x) > 12 || Math.abs(e.clientY - pd.y) > 18 || Math.abs(handEl.scrollLeft - pd.sl) > 4)) return;
  toggleCard(+el.dataset.c);
});
handEl.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const el = e.target.closest('.card');
  if (el) { e.preventDefault(); toggleCard(+el.dataset.c); }
});

function toggleCard(c) {
  if (!ctrl) return;
  const v = ctrl.view;
  if (ui.selected.has(c)) ui.selected.delete(c);
  else {
    if (myTask(v) === 'exchange' && ui.selected.size >= v.exchange.give.count) {
      toast(`Escolha exatamente ${v.exchange.give.count}. Toque numa carta selecionada para desmarcar.`);
      sfx('error');
      return;
    }
    ui.selected.add(c);
  }
  ui.hint = null;
  sfx('select');
  const scroll = handEl.scrollLeft;
  render();
  handEl.scrollLeft = scroll;
}

function captureFly(cards) {
  ui.flyFrom = {};
  for (const c of cards) {
    const el = handEl.querySelector(`.card[data-c="${c}"]`);
    if (el) ui.flyFrom[c] = el.getBoundingClientRect();
  }
}

$('#btn-play').onclick = () => {
  if (!ctrl) return;
  const v = ctrl.view;
  const sel = [...ui.selected];
  const task = myTask(v);
  if (!task) return;
  const action = task === 'exchange' ? { type: 'exchange', cards: sel } : { type: 'play', cards: sel };
  if (task === 'play') captureFly(sel);
  const r = ctrl.act(action);
  if (r && !r.ok) { toast(r.error); sfx('error'); vibrate(40); return; }
  if (!r || !r.pending) ui.selected.clear();
  render();
};
$('#btn-pass').onclick = () => {
  if (!ctrl || myTask(ctrl.view) !== 'play') return;
  const r = ctrl.act({ type: 'pass' });
  if (r && !r.ok) { toast(r.error); sfx('error'); return; }
  ui.selected.clear();
  render();
};
$('#btn-hint').onclick = () => {
  if (!ctrl) return;
  const v = ctrl.view;
  const task = myTask(v);
  if (task === 'exchange') {
    ui.selected = new Set(chooseExchange(v, v.exchange.give.count, 'dificil'));
    toast('Sugestão: entregue as cartas mais fracas.');
  } else if (task === 'play') {
    const a = suggest(v);
    if (a.type === 'pass') { toast('Sugestão: passar e guardar suas cartas.'); ui.hint = null; ui.selected.clear(); }
    else { ui.selected = new Set(a.cards); ui.hint = a.cards; toast(`Sugestão: ${E.comboName(a.cards.length, E.rankOf(a.cards[0]))}.`); }
  }
  render();
  const first = handEl.querySelector('.card.sel');
  if (first) first.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
};
$('#btn-sort').onclick = () => {
  const order = ['asc', 'desc', 'groups'];
  prefs.sortMode = order[(order.indexOf(prefs.sortMode) + 1) % order.length];
  savePrefs(prefs);
  toast({ asc: 'Ordem: mais fracas → mais fortes', desc: 'Ordem: mais fortes → mais fracas', groups: 'Ordem: pares e trincas primeiro' }[prefs.sortMode], 1400);
  render();
};
$('#btn-sound').onclick = () => {
  prefs.sound = !prefs.sound;
  savePrefs(prefs);
  setSoundEnabled(prefs.sound);
  toast(prefs.sound ? 'Som ligado' : 'Som desligado', 1200);
  render();
};
$('#btn-score').onclick = showScore;
$('#btn-menu').onclick = () => {
  if (!ctrl) return;
  if (ctrl.pause) ctrl.pause();
  openModal(`<h2>Menu</h2><div class="modal-actions">
    <button class="btn btn-gold" id="pm-resume">CONTINUAR</button>
    <button class="btn" id="pm-score">PLACAR</button>
    <button class="btn" id="pm-rules">COMO JOGAR</button>
    <button class="btn" id="pm-sound">${prefs.sound ? 'DESLIGAR SOM' : 'LIGAR SOM'}</button>
    <button class="btn btn-danger" id="pm-exit">${ctrl.kind === 'mp' ? 'SAIR DA SALA' : 'SAIR (PROGRESSO SALVO)'}</button></div>`, { dismissable: true });
  $('#pm-resume').onclick = closeModal;
  $('#pm-score').onclick = () => { closeModal(); showScore(); };
  $('#pm-rules').onclick = () => { closeModal(); if (ctrl.pause) ctrl.pause(); ui.backTo = 'game'; show('howto'); };
  $('#pm-sound').onclick = () => { closeModal(); $('#btn-sound').click(); };
  $('#pm-exit').onclick = async () => {
    closeModal();
    if (ctrl.kind === 'mp' && !(await confirmBox('Sair da sala? Seu lugar será assumido pelo computador.', 'Sair'))) return;
    leaveGame();
  };
};

function showScore() {
  if (!ctrl) return;
  const v = ctrl.view;
  if (ctrl.pause) ctrl.pause();
  const order = v.players.map((_, i) => i).sort((a, b) => v.players[b].score - v.players[a].score || v.players[b].presCount - v.players[a].presCount);
  const hist = v.history.slice(-8).map((h) => `<tr><td>R${h.round}</td>${order.map((s) => `<td>${h.ranking.indexOf(s) + 1}º</td>`).join('')}</tr>`).join('');
  openModal(`<h2>Placar</h2>${rankRows(v, order, { pointsOf: (s) => `${v.players[s].score} pts`, sub: (s) => `${v.players[s].presCount}× Presidente` })}`
    + (hist ? `<table class="hist"><tr><th></th>${order.map((s) => `<th>${esc(v.players[s].name.slice(0, 6))}</th>`).join('')}</tr>${hist}</table>` : '')
    + `<p class="note">${v.rounds ? `Partida de ${v.rounds} rodadas.` : 'Partida contínua.'} 1º = ${v.n - 1} pts … último = 0. Desempate: mais vezes Presidente; depois melhor posição na última rodada.</p>`
    + '<div class="modal-actions"><button class="btn btn-gold" id="sc-ok">FECHAR</button></div>', { dismissable: true });
  $('#sc-ok').onclick = closeModal;
}

function leaveGame() {
  if (ctrl) {
    ctrl.stop();
    if (ctrl.kind === 'mp') ctrl.leave();
    if (ctrl.kind === 'solo' && ctrl.state.phase === 'matchEnd') clearGame();
  }
  ctrl = null;
  show('home');
}

window.addEventListener('pagehide', () => { if (ctrl && ctrl.kind === 'solo') ctrl.save(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && ctrl && ctrl.kind === 'solo') ctrl.save(); });

// =====================================================================
// Estatísticas
// =====================================================================
function renderStats() {
  const s = loadStats();
  const rate = s.matches ? Math.round((100 * s.wins) / s.matches) : 0;
  const box = (n, l) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`;
  $('#stats-body').innerHTML = `<div class="stat-grid">${box(s.matches, 'Partidas concluídas')}${box(s.wins, 'Vitórias')}${box(`${rate}%`, 'Aproveitamento')}`
    + `${box(s.president, 'Vezes como Presidente')}${box(s.rounds, 'Rodadas jogadas')}${box(s.last, 'Vezes como Último')}${box(s.bestStreak, 'Melhor sequência de vitórias')}${box(s.streak, 'Sequência atual')}</div>`
    + '<h3 style="color:var(--gold-2);font-family:var(--serif)">Últimas partidas</h3>'
    + (s.history.length
      ? `<table class="hist"><tr><th>Data</th><th>Mesa</th><th>Nível</th><th>Posição</th><th>Pts</th></tr>${s.history.map((h) => `<tr><td>${new Date(h.date).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</td><td>${h.n} · ${h.rounds}R</td><td>${DIFF_LABEL[h.difficulty] || '—'}</td><td class="${h.won ? 'win' : 'loss'}">${h.pos}º${h.won ? ' 🏆' : ''}</td><td>${h.score}</td></tr>`).join('')}</table>`
      : '<p class="note">Nenhuma partida concluída ainda. Partidas com amigos não entram nestas estatísticas.</p>')
    + '<p class="note small">Vitória = 1º lugar na classificação final da partida. Cada rodada e cada partida são contadas uma única vez, mesmo após recarregar.</p>';
}

// =====================================================================
// Configurações
// =====================================================================
function renderSettings() {
  const f = $('#settings-form');
  fillForm(f, prefs);
  $('#avatar-pick').innerHTML = [...Array(AVATAR_COUNT).keys()].map((i) => `<button type="button" data-av="${i}" class="${i === prefs.avatar ? 'on' : ''}" aria-label="Avatar ${i + 1}">${avatarSVG(i)}</button>`).join('');
  const vib = f.querySelector('[name=vibration]');
  vib.disabled = !canVibrate;
  $('#vib-note').textContent = canVibrate ? 'Ao chegar sua vez e em jogadas inválidas.' : 'Este navegador não permite vibração (o Safari do iPhone não oferece esse recurso).';
  const fsOk = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  $('#fs-row').innerHTML = fsOk
    ? '<button class="btn btn-sm" type="button" id="btn-fs">Alternar tela cheia</button>'
    : `<p class="note">${isIOS ? (isStandalone() ? 'Você está usando o app instalado: o jogo já ocupa a tela inteira.' : 'O Safari do iPhone não permite tela cheia em páginas. Para usar a tela inteira, instale o jogo na Tela de Início.') : 'Tela cheia não disponível neste navegador.'}</p>`;
  const fsBtn = $('#btn-fs');
  if (fsBtn) fsBtn.onclick = toggleFullscreen;
  $('#app-version').textContent = APP_VERSION;
  updateOfflineStatus();
}
$('#avatar-pick').addEventListener('click', (e) => {
  const b = e.target.closest('[data-av]');
  if (!b) return;
  prefs.avatar = +b.dataset.av;
  savePrefs(prefs);
  $$('#avatar-pick button').forEach((x) => x.classList.toggle('on', x === b));
});
$('#settings-form').addEventListener('change', () => {
  const v = readForm($('#settings-form'));
  v.name = (v.name || '').trim().slice(0, 16) || 'Você';
  prefs = { ...prefs, ...v };
  savePrefs(prefs);
  setSoundEnabled(prefs.sound);
});
$('#settings-form').addEventListener('input', (e) => { if (e.target.name === 'name') $('#settings-form').dispatchEvent(new Event('change')); });
$('#btn-reset-stats').onclick = async () => {
  if (await confirmBox('Apagar todas as estatísticas deste aparelho?', 'Apagar')) { saveStats(emptyStats()); toast('Estatísticas apagadas.'); }
};
function toggleFullscreen() {
  const d = document;
  const el = d.documentElement;
  try {
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
  } catch { toast('Não foi possível ativar a tela cheia.'); }
}

function showInstall() {
  let body;
  if (isStandalone()) body = '<p>O Presidente já está instalado e aberto como aplicativo. 🎉</p>';
  else if (isIOS) {
    body = `<ol style="line-height:1.6;padding-left:1.2em">
      <li>Abra este endereço no <b>Safari</b>.</li>
      <li>Toque em <b>Compartilhar</b> <svg class="ico" style="vertical-align:-3px;fill:none;stroke:currentColor"><use href="#i-share"/></svg> (na barra inferior ou superior).</li>
      <li>Role a lista e toque em <b>Adicionar à Tela de Início</b> <svg class="ico" style="vertical-align:-3px"><use href="#i-plus"/></svg>.</li>
      <li>Confirme em <b>Adicionar</b>. Abra pelo novo ícone.</li></ol>
      <p class="note">Instalado, o jogo abre em tela inteira, sem as barras do Safari, e o modo solo funciona offline. No iOS 16.4 ou superior também é possível pelo menu Compartilhar do Chrome/Edge.</p>`;
  } else if (deferredInstall) {
    body = '<p>Instale o Presidente como aplicativo neste aparelho.</p><div class="modal-actions"><button class="btn btn-gold" id="do-install">INSTALAR</button></div>';
  } else {
    body = '<p>No menu do navegador, procure <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</p>';
  }
  openModal(`<h2>Instalar o jogo</h2>${body}<div class="modal-actions"><button class="btn" id="in-ok">FECHAR</button></div>`, { dismissable: true });
  $('#in-ok').onclick = closeModal;
  const di = $('#do-install');
  if (di) di.onclick = async () => { closeModal(); deferredInstall.prompt(); await deferredInstall.userChoice.catch(() => {}); deferredInstall = null; refreshHome(); };
}
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; refreshHome(); });

// =====================================================================
// Service worker e confirmação de modo offline
// =====================================================================
async function verifyOffline() {
  if (!('serviceWorker' in navigator)) return { ok: false, reason: 'unsupported' };
  const reg = await navigator.serviceWorker.ready;
  const sw = reg.active;
  if (!sw) return { ok: false };
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    const t = setTimeout(() => resolve({ ok: false }), 8000);
    ch.port1.onmessage = (e) => { clearTimeout(t); resolve(e.data); };
    sw.postMessage({ type: 'verify' }, [ch.port2]);
  });
}
async function updateOfflineStatus() {
  const el = $('#offline-status');
  if (!('serviceWorker' in navigator)) { el.textContent = 'Este navegador não oferece modo offline (service worker indisponível).'; return; }
  const r = await verifyOffline().catch(() => ({ ok: false }));
  el.textContent = r.ok
    ? `✓ Modo solo disponível offline (${r.count} arquivos armazenados).`
    : 'Modo offline ainda não está pronto: mantenha o jogo aberto com internet por alguns segundos.';
}
async function setupSW() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('./sw.js');
    const r = await verifyOffline();
    if (r.ok) {
      if (!prefs.offlineReady) toast('✓ Pronto para jogar offline no modo solo.', 3200);
      prefs.offlineReady = true;
    } else prefs.offlineReady = false;
    savePrefs(prefs);
    refreshHome();
  } catch { /* sem SW: o jogo continua funcionando online */ }
}

// =====================================================================
// MULTIPLAYER — controlador e telas
// =====================================================================
class MpController {
  constructor(net, code) {
    this.kind = 'mp';
    this.net = net;
    this.code = code;
    this.v = null;
    this.seats = [];
    this.isHost = false;
    this.pending = null;
    this.deadlineAt = null;
  }
  get view() { return this.v; }
  get canControlRound() { return this.isHost; }
  seatStatus(s) { return this.seats[s] ? this.seats[s].status : null; }
  deadline(v) {
    if (!this.deadlineAt || v.turn !== v.seat) return null;
    const left = Math.round((this.deadlineAt - Date.now()) / 1000);
    return left <= 20 && left >= 0 ? left : null;
  }
  act(action) {
    if (this.pending) return { ok: false, error: 'Aguarde a confirmação do servidor.' };
    if (this.net.status !== 'open') return { ok: false, error: 'Sem conexão com a sala. Reconectando…' };
    const aid = Math.random().toString(36).slice(2) + Date.now().toString(36);
    this.pending = aid;
    this.net.send({ t: 'act', aid, seq: this.v.eventSeq, action });
    clearTimeout(this.pendingT);
    this.pendingT = setTimeout(() => { this.pending = null; render(); }, 6000);
    return { ok: true, pending: true };
  }
  nextRound() { this.net.send({ t: 'next' }); }
  endMatch() { this.net.send({ t: 'endMatch' }); }
  rematch() { this.net.send({ t: 'rematch' }); }
  pause() {}
  resume() {}
  stop() { clearInterval(this.tick); }
  leave() { this.net.send({ t: 'leave' }); clearMp(); setTimeout(() => this.net.close(), 150); }
}

const mp = { net: null, room: null, you: null, ctrl: null };

function mpNet() {
  if (mp.net) return mp.net;
  const net = new NetClient();
  mp.net = net;
  net.on('status', (s) => {
    if (s === 'open') {
      const sess = loadMp();
      if (sess && mp.room) net.send({ t: 'resume', code: sess.code, token: sess.token });
    }
    if (ctrl && ctrl.kind === 'mp') render();
    if (s === 'reconnecting' && $('#lobby').classList.contains('active')) $('#lobby-info').textContent = 'Conexão perdida. Reconectando…';
  });
  net.on('joined', (m) => {
    saveMp({ code: m.code, token: m.token, name: m.name });
    mp.you = m.memberId;
  });
  net.on('room', (m) => {
    mp.room = m.room;
    if (m.room.phase === 'lobby') {
      if (ctrl && ctrl.kind === 'mp') { ctrl.stop(); ctrl = null; closeModal(); }
      renderLobby();
      if (!$('#lobby').classList.contains('active')) show('lobby');
    }
  });
  net.on('state', (m) => {
    if (!ctrl || ctrl.kind !== 'mp') {
      if (ctrl) ctrl.stop();
      ctrl = new MpController(net, m.code);
      ctrl.v = m.view;
      ctrl.seats = m.seats;
      ctrl.isHost = m.isHost;
      ctrl.deadlineAt = m.deadline ? Date.now() + m.deadline : null;
      ctrl.tick = setInterval(() => { if (ctrl && ctrl.kind === 'mp' && ctrl.deadline(ctrl.v) != null) render(); }, 1000);
      enterGame();
      return;
    }
    ctrl.v = m.view;
    ctrl.seats = m.seats;
    ctrl.isHost = m.isHost;
    ctrl.deadlineAt = m.deadline ? Date.now() + m.deadline : null;
    if (m.ack && m.ack === ctrl.pending) { ctrl.pending = null; ui.selected.clear(); }
    if (ui.modal && $('#re-menu') && m.view.phase !== 'roundEnd' && m.view.phase !== 'matchEnd') closeModal();
    if ($('#game').classList.contains('active')) render(); else show('game');
  });
  net.on('reject', (m) => {
    if (ctrl && ctrl.kind === 'mp') { ctrl.pending = null; toast(m.msg || 'Ação recusada.'); sfx('error'); render(); }
  });
  net.on('error', (m) => {
    toast(m.msg || 'Erro na sala.', 3500);
    if (m.fatal) { clearMp(); mp.room = null; net.close(); mp.net = null; if (ctrl && ctrl.kind === 'mp') { ctrl.stop(); ctrl = null; } openFriends(); }
  });
  net.on('left', () => { mp.room = null; });
  return net;
}

async function openFriends(prefillCode) {
  show('friends');
  $('#mp-forms').hidden = true;
  $('#mp-status').textContent = 'Verificando servidor de salas…';
  $('#mp-name').value = prefs.name === 'Você' ? '' : prefs.name;
  if (prefillCode) $('#mp-code').value = prefillCode;
  setSeg('#mp-size', 4); setSeg('#mp-diff', prefs.difficulty); setSeg('#mp-rounds', [3, 5, 10, 0].includes(prefs.rounds) ? prefs.rounds : 5);
  const r = await checkServer();
  if (!r.ok) {
    $('#mp-status').innerHTML = r.reason === 'offline'
      ? 'Você está sem internet. Jogar com amigos exige conexão; o modo solo continua disponível offline.'
      : 'O servidor de salas não está disponível neste endereço. Salas com amigos só funcionam quando o jogo é publicado com o servidor incluído (<code>npm start</code>) — veja o README. O modo solo funciona normalmente.';
    return;
  }
  $('#mp-status').textContent = 'Servidor de salas conectado. Crie uma sala e convide pelo WhatsApp, ou entre com um código.';
  $('#mp-forms').hidden = false;
  const sess = loadMp();
  const res = $('#mp-resume');
  if (sess) {
    res.hidden = false;
    res.innerHTML = `<button class="btn btn-gold btn-xl" id="btn-resume-room">VOLTAR À SALA ${esc(sess.code)}</button>`;
    $('#btn-resume-room').onclick = () => mpConnectThen({ t: 'resume', code: sess.code, token: sess.token });
  } else res.hidden = true;
}
function setSeg(sel, val) { $$(`${sel} button`).forEach((b) => b.classList.toggle('on', b.value === String(val))); }
function segVal(sel) { const b = $(`${sel} button.on`); return b ? b.value : null; }

function mpName() {
  const n = ($('#mp-name').value || '').trim().slice(0, 16);
  if (!n) { toast('Digite seu nome.'); $('#mp-name').focus(); return null; }
  if (n !== prefs.name) { prefs.name = n; savePrefs(prefs); }
  return n;
}
async function mpConnectThen(msg) {
  const net = mpNet();
  mp.room = mp.room || { pending: true };
  try {
    if (net.status !== 'open') await net.connect();
    net.send(msg);
  } catch {
    toast('Não foi possível conectar ao servidor de salas.');
  }
}
$('#btn-create').onclick = () => {
  const name = mpName();
  if (!name) return;
  mpConnectThen({
    t: 'create', name, avatar: prefs.avatar, size: +segVal('#mp-size'), difficulty: segVal('#mp-diff'), rounds: +segVal('#mp-rounds'),
    rules: { revolution: $('#mp-rev').checked, quadClear: $('#mp-quad').checked },
  });
};
$('#btn-join').onclick = () => {
  const name = mpName();
  if (!name) return;
  const code = ($('#mp-code').value || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{5}$/.test(code)) { toast('O código tem 5 caracteres.'); return; }
  mpConnectThen({ t: 'join', code, name, avatar: prefs.avatar });
};
$('#mp-code').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });

function renderLobby() {
  const r = mp.room;
  if (!r || !r.code) return;
  $('#lobby-code').textContent = r.code;
  const me = r.members.find((m) => m.id === r.you);
  const host = me && me.isHost;
  $('#lobby-size-box').hidden = !host;
  setSeg('#lobby-size', r.size);
  $$('#lobby-size button').forEach((b) => (b.disabled = +b.value < r.members.length));
  const humans = r.members.map((m) => `<li><span class="av">${avatarSVG(m.avatar)}</span><span class="who"><b>${esc(m.name)}${m.id === r.you ? ' (você)' : ''}</b><small>${m.isHost ? 'Criador da sala' : 'Jogador'}${m.connected ? '' : ' · desconectado'}</small></span><span class="dot${m.connected ? '' : ' off'}"></span></li>`);
  const bots = Math.max(0, r.size - r.members.length);
  for (let i = 0; i < bots; i++) humans.push(`<li class="bot"><span class="av" style="opacity:.6">${avatarSVG(11 - i)}</span><span class="who"><b>Vaga livre</b><small>Será preenchida por um computador (${DIFF_LABEL[r.settings.difficulty]}) se ninguém entrar</small></span></li>`);
  $('#lobby-seats').innerHTML = humans.join('');
  $('#lobby-info').textContent = `${r.members.length} ${r.members.length === 1 ? 'pessoa' : 'pessoas'} + ${bots} ${bots === 1 ? 'computador' : 'computadores'} · ${r.settings.rounds ? `${r.settings.rounds} rodadas` : 'contínua'}${r.settings.rules.revolution ? ' · Revolução' : ''}${r.settings.rules.quadClear ? ' · Quadra limpa' : ''}`
    + (host ? '' : ' · Aguardando o criador iniciar.');
  $('#btn-start-room').hidden = !host;
}
$('#lobby-size').addEventListener('change', () => { const v = +segVal('#lobby-size'); if (mp.net) mp.net.send({ t: 'config', size: v }); });
$('#btn-start-room').onclick = () => { if (mp.net) mp.net.send({ t: 'start' }); };
$('#btn-leave-lobby').onclick = async () => {
  if (!(await confirmBox('Sair da sala?', 'Sair'))) return;
  if (mp.net) { mp.net.send({ t: 'leave' }); setTimeout(() => { mp.net && mp.net.close(); mp.net = null; }, 150); }
  clearMp();
  mp.room = null;
  show('home');
};
function inviteText() { return `Vamos jogar PRESIDENTE! Entre na minha sala: ${inviteLink(mp.room.code)} (código ${mp.room.code})`; }
$('#btn-wa').onclick = () => { window.open(`https://wa.me/?text=${encodeURIComponent(inviteText())}`, '_blank', 'noopener'); };
$('#btn-share').onclick = async () => {
  if (navigator.share) { try { await navigator.share({ title: 'Presidente', text: inviteText(), url: inviteLink(mp.room.code) }); } catch { /* cancelado */ } }
  else $('#btn-copy').click();
};
$('#btn-copy').onclick = async () => {
  try { await navigator.clipboard.writeText(inviteLink(mp.room.code)); toast('Link copiado!'); } catch { toast(inviteLink(mp.room.code), 5000); }
};

// =====================================================================
// Inicialização
// =====================================================================
function init() {
  layout();
  refreshHome();
  const params = new URLSearchParams(location.search);
  const sala = (params.get('sala') || '').toUpperCase();
  if (/^[A-Z0-9]{5}$/.test(sala)) {
    history.replaceState(null, '', location.pathname);
    openFriends(sala);
  }
  setupSW();
}
init();

// exposto para testes automatizados (não altera regras)
window.__presidente = { get ctrl() { return ctrl; }, ui, prefs: () => prefs };
