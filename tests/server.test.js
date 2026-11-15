// Teste de integração do multiplayer com clientes WebSocket independentes.
import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createServer } from '../server/server.js';
import { chooseAction, chooseExchange } from '../public/js/ai.js';

const FAST = { botDelay: 5, turnTimeout: 4000, disconnectGrace: 150, lobbyDropAfter: 500, roundAutoNext: 30, roomIdleTtl: 60000 };

function client(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const c = { ws, msgs: [], cursor: 0 };
  ws.on('message', (d) => c.msgs.push(JSON.parse(d.toString())));
  c.send = (o) => ws.send(JSON.stringify(o));
  // espera a próxima mensagem (ainda não consumida) que satisfaz pred
  c.wait = async (pred, ms = 5000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      for (let i = c.cursor; i < c.msgs.length; i++) {
        if (pred(c.msgs[i])) { c.cursor = i + 1; return c.msgs[i]; }
      }
      await new Promise((r) => setTimeout(r, 5));
    }
    throw new Error('timeout esperando mensagem');
  };
  c.open = new Promise((r) => ws.on('open', r));
  c.close = () => ws.close();
  return c;
}

test('multiplayer: sala, convites, privacidade das mãos, turnos, repetição, reconexão e partida completa', async (t) => {
  const { server, rooms, wss } = createServer({ timing: FAST });
  t.after(() => { for (const c of wss.clients) c.terminate(); server.close(); rooms.close(); });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;

  // saúde
  const h = await (await fetch(`http://127.0.0.1:${port}/api/health`)).json();
  assert.equal(h.ok, true);
  const page = await fetch(`http://127.0.0.1:${port}/`);
  assert.equal(page.status, 200);

  const A = client(port), B = client(port);
  await Promise.all([A.open, B.open]);

  A.send({ t: 'create', name: 'Ana', avatar: 1, size: 6, difficulty: 'normal', rounds: 3, rules: {} });
  const joinedA = await A.wait((m) => m.t === 'joined');
  const roomA = await A.wait((m) => m.t === 'room');
  assert.equal(roomA.room.size, 6);
  const code = joinedA.code;
  assert.match(code, /^[A-Z0-9]{5}$/);

  B.send({ t: 'join', code: 'ZZZZZ', name: 'Beto' });
  assert.match((await B.wait((m) => m.t === 'error')).msg, /não encontrada/);
  B.send({ t: 'join', code, name: 'Beto', avatar: 1 });
  const joinedB = await B.wait((m) => m.t === 'joined');
  const roomB = await B.wait((m) => m.t === 'room' && m.room.members.length === 2);
  assert.notEqual(roomB.room.members[0].avatar, roomB.room.members[1].avatar, 'avatares distintos');
  assert.ok(!JSON.stringify(roomB).includes(joinedA.token), 'token secreto não vaza');

  // só o criador inicia
  B.send({ t: 'start' });
  assert.match((await B.wait((m) => m.t === 'error')).msg, /criador/);

  // 6 lugares: 2 humanos + 4 computadores
  A.send({ t: 'start' });
  const sA = await A.wait((m) => m.t === 'state');
  const sB = await B.wait((m) => m.t === 'state');
  assert.equal(sA.view.n, 6);
  assert.equal(sA.seats.filter((s) => s.status === 'bot').length, 4);
  assert.equal(sA.view.seat, 0);
  assert.equal(sB.view.seat, 1);
  // privacidade: cada cliente só recebe a própria mão
  const room = rooms.rooms.get(code);
  assert.deepEqual(sA.view.hand, room.state.players[0].hand);
  assert.deepEqual(sB.view.hand, room.state.players[1].hand);
  for (const m of [...A.msgs, ...B.msgs]) {
    if (m.t !== 'state') continue;
    for (const p of m.view.players) assert.equal(p.hand, undefined);
    const other = m.view.seat === 0 ? room.state.players[1] : room.state.players[0];
    if (other.hand.length > 2) assert.ok(!other.hand.every((c) => m.view.hand.includes(c)));
  }

  // fora da vez é recusado
  const st = room.state;
  const notTurn = st.turn === 0 ? B : A;
  const notSeat = st.turn === 0 ? 1 : 0;
  if (st.turn <= 1) {
    notTurn.send({ t: 'act', aid: 'x1', seq: st.eventSeq, action: { type: 'play', cards: [st.players[notSeat].hand[0]] } });
    assert.match((await notTurn.wait((m) => m.t === 'reject')).msg, /vez/);
  }

  // joga a partida inteira: cada cliente decide com base SOMENTE no que recebeu
  let dupTested = false, staleTested = false, reconnectTested = false;
  const clients = { 0: A, 1: B };
  const deadline = Date.now() + 20000;
  while (room.state && room.state.phase !== 'matchEnd' && Date.now() < deadline) {
    const s = room.state;
    let acted = false;
    for (const seat of [0, 1]) {
      const c = clients[seat];
      const last = [...c.msgs].reverse().find((m) => m.t === 'state');
      if (!last || last.view.eventSeq !== s.eventSeq) continue;
      const v = last.view;
      if (v.phase === 'exchange' && v.exchange.give && !v.exchange.give.done) {
        c.send({ t: 'act', aid: `e${seat}${s.eventSeq}`, seq: v.eventSeq, action: { type: 'exchange', cards: chooseExchange(v, v.exchange.give.count) } });
        acted = true;
      } else if (v.phase === 'play' && v.turn === seat) {
        const action = chooseAction(v, 'normal');
        const aid = `p${seat}-${v.eventSeq}`;
        if (!staleTested) {
          c.send({ t: 'act', aid: 'stale', seq: v.eventSeq - 1, action });
          assert.match((await c.wait((m) => m.t === 'reject' && m.aid === 'stale')).msg, /mudou/);
          staleTested = true;
        }
        const before = s.eventSeq;
        c.send({ t: 'act', aid, seq: v.eventSeq, action });
        if (!dupTested) {
          c.send({ t: 'act', aid, seq: v.eventSeq, action }); // mesma ação repetida (toque duplo / reenvio)
          await new Promise((r) => setTimeout(r, 30));
          const applied = room.state.log.filter((e) => e.seq > before && e.seat === seat && (e.type === 'play' || e.type === 'pass'));
          assert.equal(applied.length, 1, 'ação repetida aplicada só uma vez');
          dupTested = true;
        }
        acted = true;
      }
    }
    if (!reconnectTested && room.state.round === 1 && room.state.played.length > 10) {
      // B cai e volta com o mesmo token: mesmo lugar, sem jogador duplicado
      B.close();
      await new Promise((r) => setTimeout(r, 60));
      assert.equal(room.members.find((m) => m.id === joinedB.memberId).connected, false);
      const B2 = client(port);
      await B2.open;
      B2.send({ t: 'resume', code, token: joinedB.token });
      const s2 = await B2.wait((m) => m.t === 'state');
      assert.equal(s2.view.seat, 1);
      assert.equal(room.members.length, 2);
      assert.deepEqual(s2.view.hand, room.state.players[1].hand);
      clients[1] = B2;
      reconnectTested = true;
      // token inválido não entra
      const X = client(port); await X.open;
      X.send({ t: 'resume', code, token: 'f'.repeat(32) });
      assert.equal((await X.wait((m) => m.t === 'error')).fatal, true);
      X.close();
    }
    await new Promise((r) => setTimeout(r, acted ? 15 : 10));
  }
  assert.equal(room.state.phase, 'matchEnd', 'partida multiplayer chegou ao fim');
  assert.ok(dupTested && staleTested && reconnectTested);
  assert.equal(room.state.history.length, 3);
  assert.equal(new Set(room.state.history[2].ranking).size, 6);

  // queda sem retorno: o computador assume a vez depois do prazo
  A.send({ t: 'rematch' });
  await A.wait((m) => m.t === 'room' && m.room.phase === 'lobby');
  A.send({ t: 'config', size: 3 });
  await A.wait((m) => m.t === 'room' && m.room.size === 3);
  A.send({ t: 'start' });
  await A.wait((m) => m.t === 'state');
  clients[1].close();
  const t0 = Date.now();
  while (room.state.phase === 'play' && Date.now() - t0 < 15000) {
    const s = room.state;
    if (s.turn === 0) {
      const last = [...A.msgs].reverse().find((m) => m.t === 'state' && m.view.eventSeq === s.eventSeq);
      if (last) A.send({ t: 'act', aid: `q${s.eventSeq}`, seq: s.eventSeq, action: chooseAction(last.view, 'normal') });
    }
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.notEqual(room.state.phase, 'play', 'a rodada terminou com o computador jogando pelo ausente');

  A.close();
});
