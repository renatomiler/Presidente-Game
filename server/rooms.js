// Lógica das salas multiplayer. O servidor é a autoridade: distribui as cartas,
// valida jogadas, controla turnos e envia a cada cliente SOMENTE a própria mão.
import { randomBytes, randomInt } from 'node:crypto';
import { createMatch, applyAction, getView, nextRound, endMatchNow } from '../public/js/engine.js';
import { chooseAction, chooseExchange } from '../public/js/ai.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BOT_NAMES = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Fábio', 'Gabi', 'Heitor', 'Iara', 'Júlio'];
const DIFFS = ['facil', 'normal', 'dificil'];

export const TIMING = {
  botDelay: 900,          // pausa antes de cada jogada de computador
  turnTimeout: 60000,     // humano conectado sem agir → computador joga a vez por ele
  disconnectGrace: 20000, // humano desconectado → após este prazo o computador assume suas vezes
  lobbyDropAfter: 60000,  // desconectado na sala de espera → libera a vaga
  roundAutoNext: 20000,   // próxima rodada começa sozinha
  roomIdleTtl: 10 * 60000,
};

const clampName = (s) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || 'Jogador';

export class RoomManager {
  constructor({ timing = TIMING } = {}) {
    this.rooms = new Map();
    this.timing = timing;
    this.sweeper = setInterval(() => this.sweep(), 30000);
    this.sweeper.unref?.();
  }

  newCode() {
    for (;;) {
      let c = '';
      for (let i = 0; i < 5; i++) c += CODE_CHARS[randomInt(CODE_CHARS.length)];
      if (!this.rooms.has(c)) return c;
    }
  }

  // ---------------- entrada de mensagens ----------------
  handle(conn, msg) {
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
    switch (msg.t) {
      case 'create': return this.create(conn, msg);
      case 'join': return this.join(conn, msg);
      case 'resume': return this.resume(conn, msg);
      case 'ping': return conn.send({ t: 'pong' });
      default: break;
    }
    const ctx = conn.ctx;
    if (!ctx) return conn.send({ t: 'error', msg: 'Você não está em uma sala.' });
    const room = this.rooms.get(ctx.code);
    const member = room && room.members.find((m) => m.id === ctx.memberId);
    if (!room || !member || member.conn !== conn) return conn.send({ t: 'error', msg: 'Sessão encerrada.', fatal: true });
    room.touched = Date.now();
    switch (msg.t) {
      case 'config': return this.config(room, member, msg);
      case 'start': return this.start(room, member);
      case 'act': return this.act(room, member, msg);
      case 'next': return this.next(room, member);
      case 'endMatch': return this.endMatch(room, member);
      case 'rematch': return this.rematch(room, member);
      case 'leave': return this.leave(room, member);
      default: return conn.send({ t: 'error', msg: 'Mensagem desconhecida.' });
    }
  }

  create(conn, msg) {
    if (this.rooms.size >= 1000) return conn.send({ t: 'error', msg: 'Servidor cheio. Tente mais tarde.' });
    this.detach(conn);
    const size = Math.min(6, Math.max(3, msg.size | 0 || 4));
    const room = {
      code: this.newCode(),
      size,
      settings: {
        difficulty: DIFFS.includes(msg.difficulty) ? msg.difficulty : 'normal',
        rounds: [0, 1, 3, 5, 10].includes(msg.rounds) ? msg.rounds : 5,
        rules: { revolution: !!msg.rules?.revolution, quadClear: !!msg.rules?.quadClear },
      },
      members: [],
      phase: 'lobby',
      state: null,
      seats: null,
      hostId: null,
      nextMemberId: 1,
      timer: null,
      deadline: null,
      processed: new Map(),
      touched: Date.now(),
    };
    this.rooms.set(room.code, room);
    const m = this.addMember(room, conn, msg);
    room.hostId = m.id;
    this.broadcastRoom(room);
  }

  addMember(room, conn, msg) {
    const usedAvatars = new Set(room.members.map((x) => x.avatar));
    let avatar = Number.isInteger(msg.avatar) && msg.avatar >= 0 && msg.avatar < 12 ? msg.avatar : 0;
    while (usedAvatars.has(avatar)) avatar = (avatar + 1) % 12;
    const m = {
      id: room.nextMemberId++,
      token: randomBytes(16).toString('hex'),
      name: clampName(msg.name),
      avatar,
      conn,
      connected: true,
      disconnectedAt: null,
      seat: null,
    };
    room.members.push(m);
    conn.ctx = { code: room.code, memberId: m.id };
    conn.send({ t: 'joined', code: room.code, token: m.token, memberId: m.id, name: m.name });
    return m;
  }

  join(conn, msg) {
    const code = String(msg.code || '').toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return conn.send({ t: 'error', msg: 'Sala não encontrada. Confira o código.' });
    if (room.phase !== 'lobby') return conn.send({ t: 'error', msg: 'A partida desta sala já começou.' });
    if (room.members.length >= room.size) return conn.send({ t: 'error', msg: 'A sala está cheia.' });
    this.detach(conn);
    this.addMember(room, conn, msg);
    room.touched = Date.now();
    this.broadcastRoom(room);
  }

  /** Reconexão: o token identifica o lugar. Nunca cria um jogador novo. */
  resume(conn, msg) {
    const room = this.rooms.get(String(msg.code || '').toUpperCase());
    const m = room && room.members.find((x) => x.token === msg.token);
    if (!m) return conn.send({ t: 'error', msg: 'Essa sala não existe mais.', fatal: true });
    if (conn.ctx && conn.ctx.code === room.code && conn.ctx.memberId === m.id && m.conn === conn) {
      return this.sendState(room, m);
    }
    this.detach(conn);
    if (m.conn && m.conn !== conn) {
      const old = m.conn;
      old.ctx = null;
      old.close?.(); // a conexão antiga deixa de valer: não há jogador duplicado
    }
    m.conn = conn;
    m.connected = true;
    m.disconnectedAt = null;
    conn.ctx = { code: room.code, memberId: m.id };
    conn.send({ t: 'joined', code: room.code, token: m.token, memberId: m.id, name: m.name });
    room.touched = Date.now();
    this.broadcastRoom(room);
    if (room.phase === 'game') { this.broadcastState(room); this.schedule(room); }
  }

  /** Desvincula uma conexão de sala anterior (troca de sala no mesmo aparelho). */
  detach(conn) {
    if (!conn.ctx) return;
    const room = this.rooms.get(conn.ctx.code);
    const m = room && room.members.find((x) => x.id === conn.ctx.memberId);
    conn.ctx = null;
    if (room && m && m.conn === conn) this.leave(room, m, true);
  }

  disconnected(conn) {
    const ctx = conn.ctx;
    if (!ctx) return;
    const room = this.rooms.get(ctx.code);
    const m = room && room.members.find((x) => x.id === ctx.memberId);
    if (!m || m.conn !== conn) return;
    m.connected = false;
    m.conn = null;
    m.disconnectedAt = Date.now();
    this.broadcastRoom(room);
    if (room.phase === 'game') { this.broadcastState(room); this.schedule(room); }
  }

  config(room, m, msg) {
    if (m.id !== room.hostId || room.phase !== 'lobby') return m.conn.send({ t: 'error', msg: 'Só o criador altera a sala antes do início.' });
    if (msg.size != null) {
      const size = msg.size | 0;
      if (size < 3 || size > 6) return;
      if (size < room.members.length) return m.conn.send({ t: 'error', msg: 'Já há mais pessoas na sala do que esse número de lugares.' });
      room.size = size;
    }
    if (DIFFS.includes(msg.difficulty)) room.settings.difficulty = msg.difficulty;
    this.broadcastRoom(room);
  }

  start(room, m) {
    if (m.id !== room.hostId) return m.conn.send({ t: 'error', msg: 'Só o criador pode iniciar.' });
    if (room.phase !== 'lobby') return;
    const humans = room.members.slice(0, room.size);
    const used = new Set(humans.map((h) => h.avatar));
    const freeAvatars = [...Array(12).keys()].filter((a) => !used.has(a));
    const names = BOT_NAMES.filter((n) => !humans.some((h) => h.name === n));
    const players = [];
    room.seats = [];
    humans.forEach((h, i) => {
      h.seat = i;
      players.push({ name: h.name, avatar: h.avatar, type: 'human', difficulty: 'normal' });
      room.seats.push({ memberId: h.id });
    });
    for (let i = players.length; i < room.size; i++) {
      players.push({ name: `${names[i - humans.length] || 'Bot'} (PC)`, avatar: freeAvatars[i - humans.length] ?? i, type: 'bot', difficulty: room.settings.difficulty });
      room.seats.push({ memberId: null });
    }
    room.state = createMatch({ players, rounds: room.settings.rounds, rules: room.settings.rules, seed: randomInt(2 ** 31) });
    room.phase = 'game';
    room.processed = new Map();
    this.broadcastRoom(room);
    this.broadcastState(room);
    this.schedule(room);
  }

  /** Ação de jogo. Protegida contra ações repetidas (aid) e desatualizadas (seq). */
  act(room, m, msg) {
    const reply = (t, extra) => m.conn && m.conn.send({ t, aid: msg.aid, ...extra });
    if (room.phase !== 'game' || m.seat == null) return reply('reject', { msg: 'A partida não está em andamento.' });
    const aid = typeof msg.aid === 'string' ? msg.aid.slice(0, 40) : null;
    if (!aid) return reply('reject', { msg: 'Ação sem identificador.' });
    const seen = room.processed.get(m.id) || [];
    if (seen.includes(aid)) return this.sendState(room, m, aid); // reenvio: não aplica de novo
    if (msg.seq !== room.state.eventSeq) return reply('reject', { msg: 'A mesa mudou antes da sua ação chegar. Confira e tente de novo.' });
    const a = msg.action || {};
    const action = { type: a.type, cards: Array.isArray(a.cards) ? a.cards.slice(0, 4).map((x) => x | 0) : undefined };
    const r = applyAction(room.state, m.seat, action);
    if (!r.ok) return reply('reject', { msg: r.error });
    seen.push(aid);
    room.processed.set(m.id, seen.slice(-20));
    this.afterChange(room, { [m.id]: aid });
  }

  next(room, m) {
    if (m.id !== room.hostId || room.phase !== 'game') return;
    if (nextRound(room.state).ok) this.afterChange(room);
  }

  endMatch(room, m) {
    if (m.id !== room.hostId || room.phase !== 'game') return;
    if (endMatchNow(room.state).ok) this.afterChange(room);
  }

  rematch(room, m) {
    if (m.id !== room.hostId || room.phase !== 'game' || room.state.phase !== 'matchEnd') return;
    this.toLobby(room);
  }

  toLobby(room) {
    clearTimeout(room.timer);
    room.phase = 'lobby';
    room.state = null;
    room.seats = null;
    room.members.forEach((x) => (x.seat = null));
    room.members = room.members.filter((x) => x.connected);
    if (!room.members.length) { this.rooms.delete(room.code); return; }
    if (!room.members.some((x) => x.id === room.hostId)) room.hostId = room.members[0].id;
    this.broadcastRoom(room);
  }

  leave(room, m, silent = false) {
    if (room.phase === 'lobby') {
      room.members = room.members.filter((x) => x !== m);
    } else {
      // na partida, o lugar passa definitivamente ao computador
      const seat = room.seats[m.seat];
      if (seat) { seat.memberId = null; seat.left = true; }
      room.state.players[m.seat].type = 'bot';
      room.state.players[m.seat].difficulty = room.settings.difficulty;
      room.members = room.members.filter((x) => x !== m);
    }
    if (m.conn) { m.conn.ctx = null; if (!silent) m.conn.send({ t: 'left' }); }
    m.conn = null;
    if (!room.members.length) { clearTimeout(room.timer); this.rooms.delete(room.code); return; }
    if (room.hostId === m.id) room.hostId = room.members[0].id;
    this.broadcastRoom(room);
    if (room.phase === 'game') { this.broadcastState(room); this.schedule(room); }
  }

  // ---------------- turnos automáticos ----------------
  memberAt(room, seat) {
    const id = room.seats?.[seat]?.memberId;
    return id ? room.members.find((x) => x.id === id) : null;
  }

  /** Quem decide por este lugar agora: 'human' | 'bot' (computador). */
  controller(room, seat) {
    const m = this.memberAt(room, seat);
    if (!m) return { kind: 'bot', wait: this.timing.botDelay };
    if (m.connected) return { kind: 'human', wait: this.timing.turnTimeout };
    const left = m.disconnectedAt + this.timing.disconnectGrace - Date.now();
    return { kind: 'away', wait: Math.max(this.timing.botDelay, left) };
  }

  schedule(room) {
    clearTimeout(room.timer);
    room.deadline = null;
    const s = room.state;
    if (!s || room.phase !== 'game') return;
    if (!room.members.some((m) => m.connected)) return; // ninguém conectado: a mesa fica pausada
    let seat = null;
    let fn = null;
    if (s.phase === 'exchange') {
      const pend = s.exchange.pairs.filter((p) => !p.winnerGives);
      const order = pend.map((p) => ({ p, c: this.controller(room, p.winner) })).sort((a, b) => a.c.wait - b.c.wait);
      if (!order.length) return;
      const { p, c } = order[0];
      seat = p.winner;
      room.deadline = { seat, at: Date.now() + c.wait };
      fn = () => {
        const v = getView(s, p.winner);
        applyAction(s, p.winner, { type: 'exchange', cards: chooseExchange(v, p.count, c.kind === 'bot' ? room.settings.difficulty : 'normal') });
      };
      room.timer = setTimeout(() => { fn(); this.afterChange(room); }, order[0].c.wait);
      return;
    }
    if (s.phase === 'play') {
      seat = s.turn;
      const c = this.controller(room, seat);
      room.deadline = { seat, at: Date.now() + c.wait };
      room.timer = setTimeout(() => {
        if (s.turn !== seat || s.phase !== 'play') return;
        const v = getView(s, seat); // a IA só enxerga a visão do próprio lugar
        const diff = c.kind === 'bot' ? s.players[seat].difficulty : 'normal';
        const r = applyAction(s, seat, chooseAction(v, diff));
        if (!r.ok) applyAction(s, seat, v.table ? { type: 'pass' } : { type: 'play', cards: [v.hand[0]] });
        this.afterChange(room);
      }, c.wait);
      return;
    }
    if (s.phase === 'roundEnd') {
      room.timer = setTimeout(() => { if (nextRound(s).ok) this.afterChange(room); }, this.timing.roundAutoNext);
    }
  }

  afterChange(room, acks = {}) {
    this.broadcastState(room, acks);
    this.schedule(room);
  }

  // ---------------- envio ----------------
  roomInfo(room, m) {
    return {
      code: room.code,
      size: room.size,
      phase: room.phase,
      you: m.id,
      settings: room.settings,
      members: room.members.map((x) => ({ id: x.id, name: x.name, avatar: x.avatar, connected: x.connected, isHost: x.id === room.hostId })),
    };
  }

  broadcastRoom(room) {
    for (const m of room.members) if (m.conn) m.conn.send({ t: 'room', room: this.roomInfo(room, m) });
  }

  seatsInfo(room) {
    return room.seats.map((s, i) => {
      const m = this.memberAt(room, i);
      if (!m) return { status: 'bot' };
      if (m.connected) return { status: 'human' };
      return { status: Date.now() - m.disconnectedAt > this.timing.disconnectGrace ? 'away' : 'offline' };
    });
  }

  sendState(room, m, ack) {
    if (!m.conn || room.phase !== 'game') return;
    const view = getView(room.state, m.seat); // somente a mão deste jogador
    const d = room.deadline && room.deadline.seat === m.seat ? room.deadline.at - Date.now() : null;
    m.conn.send({ t: 'state', code: room.code, view, seats: this.seatsInfo(room), isHost: m.id === room.hostId, ack: ack || null, deadline: d });
  }

  broadcastState(room, acks = {}) {
    for (const m of room.members) this.sendState(room, m, acks[m.id]);
  }

  sweep() {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      if (room.phase === 'lobby') {
        const drop = room.members.filter((m) => !m.connected && now - m.disconnectedAt > this.timing.lobbyDropAfter);
        for (const m of drop) this.leave(room, m, true);
      }
      if (!this.rooms.has(room.code)) continue;
      const anyone = room.members.some((m) => m.connected);
      if (!anyone && now - room.touched > this.timing.roomIdleTtl) {
        clearTimeout(room.timer);
        this.rooms.delete(room.code);
      } else if (room.phase === 'game') {
        this.broadcastState(room); // atualiza status "ausente" dos lugares
      }
    }
  }

  close() { clearInterval(this.sweeper); for (const r of this.rooms.values()) clearTimeout(r.timer); }
}
