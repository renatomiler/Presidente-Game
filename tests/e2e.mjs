// Testes de ponta a ponta no navegador (Chromium do Playwright) com tamanhos de iPhone.
// Uso: npm run test:e2e   (sobe o servidor sozinho numa porta livre)
import { createServer } from '../server/server.js';
import { chromium } from '../scripts/pw.mjs';
import { mkdirSync } from 'node:fs';

const OUT = 'test-output';
mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok, extra }); console.log(`${ok ? 'OK  ' : 'FALHA'} ${name}${extra ? ` — ${extra}` : ''}`); };

const { server, rooms, wss } = createServer();
await new Promise((r) => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();

const IPHONES = [
  { name: 'iPhone SE', w: 375, h: 667, insets: { t: 20, b: 0, l: 0, r: 0 }, land: { t: 0, b: 0, l: 0, r: 0 } },
  { name: 'iPhone 14', w: 390, h: 844, insets: { t: 47, b: 34, l: 0, r: 0 }, land: { t: 0, b: 21, l: 47, r: 47 } },
  { name: 'iPhone 15 Pro Max', w: 430, h: 932, insets: { t: 59, b: 34, l: 0, r: 0 }, land: { t: 0, b: 21, l: 59, r: 59 } },
  { name: 'iPhone 14 Safari c/ barras', w: 390, h: 664, insets: { t: 47, b: 0, l: 0, r: 0 }, land: { t: 0, b: 0, l: 47, r: 47 } },
];

async function newPage(vp, opts = {}) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, isMobile: true, hasTouch: true, ...opts });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  return { ctx, page };
}

async function setInsets(page, i) {
  await page.evaluate((i) => {
    const s = document.documentElement.style;
    s.setProperty('--sat', `${i.t}px`); s.setProperty('--sab', `${i.b}px`); s.setProperty('--sal', `${i.l}px`); s.setProperty('--sar', `${i.r}px`);
  }, i);
}

/** Verifica que botões, mão e adversários estão dentro da área segura e sem sobreposição. */
async function layoutProblems(page, insets) {
  return page.evaluate((ins) => {
    const W = innerWidth, H = innerHeight;
    const r = (sel) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect() : null; };
    const boxes = {
      play: r('#btn-play'), pass: r('#btn-pass'), sort: r('#btn-sort'), hint: r('#btn-hint'), hand: r('#hand'),
      menu: r('#btn-menu'), sound: r('#btn-sound'), score: r('#btn-score'), opps: r('#opps'), table: r('#table'), status: r('#status'),
    };
    const probs = [];
    for (const [k, b] of Object.entries(boxes)) {
      if (!b || b.width === 0) { probs.push(`${k} invisível`); continue; }
      if (b.left < ins.l - 0.5 || b.right > W - ins.r + 0.5 || b.top < ins.t - 0.5 || b.bottom > H - ins.b + 0.5) probs.push(`${k} fora da área segura ${JSON.stringify([b.left, b.top, b.right, b.bottom].map(Math.round))}`);
    }
    const inter = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const keys = ['play', 'pass', 'sort', 'hint', 'hand', 'menu', 'sound', 'score', 'opps'];
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      const a = boxes[keys[i]], b = boxes[keys[j]];
      if (a && b && inter(a, b)) probs.push(`${keys[i]} sobrepõe ${keys[j]}`);
    }
    for (const k of ['play', 'pass']) if (boxes[k] && boxes[k].height < 44) probs.push(`${k} pequeno demais (${boxes[k].height}px)`);
    const cards = [...document.querySelectorAll('#hand .card')];
    const cw = cards[0]?.getBoundingClientRect().width || 0;
    if (cw < 38) probs.push(`cartas pequenas demais (${cw}px)`);
    if (document.documentElement.scrollWidth > W + 1) probs.push('rolagem horizontal da página');
    return probs;
  }, insets);
}

/** Joga pela interface até o fim da partida (dica → jogar, ou passar). */
async function playThrough(page, { maxSteps = 4000, stopAt } = {}) {
  for (let step = 0; step < maxSteps; step++) {
    const st = await page.evaluate(() => {
      const m = document.querySelector('#modal');
      const c = window.__presidente.ctrl;
      return { modal: !m.hidden, ids: [...document.querySelectorAll('#modal button')].map((b) => b.id), phase: c && c.view && c.view.phase, myTurn: c && c.view && ((c.view.phase === 'play' && c.view.turn === c.view.seat && c.view.hand.length > 0) || (c.view.phase === 'exchange' && c.view.exchange.give && !c.view.exchange.give.done)), round: c && c.view && c.view.round };
    });
    if (stopAt && (await stopAt(st))) return st;
    if (st.modal) {
      if (st.ids.includes('re-again')) return st; // fim da partida
      const btn = ['ex-ok', 're-next', 'sc-ok', 'pm-resume', 'in-ok'].find((id) => st.ids.includes(id));
      if (btn === 'ex-ok' && !playThrough.shotEx) { playThrough.shotEx = 1; await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/troca.png` }); }
      if (btn === 're-next' && !playThrough.shotRe) { playThrough.shotRe = 1; await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/fim-rodada.png` }); }
      if (btn) { await page.click(`#${btn}`); continue; }
      if (st.ids.includes('re-menu')) { await page.waitForTimeout(200); continue; }
    }
    if (st.myTurn) {
      if (!playThrough.shotMid && st.round === 1) { const n = await page.$$eval('#pile .play', (e) => e.length); if (n >= 2) { playThrough.shotMid = 1; await page.screenshot({ path: `${OUT}/mesa-jogada.png` }); } }
      await page.click('#btn-hint');
      const canPlay = await page.isEnabled('#btn-play');
      if (canPlay) await page.click('#btn-play');
      else if (await page.isEnabled('#btn-pass')) await page.click('#btn-pass');
      continue;
    }
    await page.waitForTimeout(60);
  }
  return null;
}

try {
  // ---------------------------------------------------------------- solo completo + layout
  {
    const { ctx, page } = await newPage({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem('presidente.prefs.v1', JSON.stringify({ speed: 'rapida', rounds: 3, name: 'Teste' })));
    await page.goto(BASE);
    await page.click('#btn-quick');
    await page.waitForSelector('#game.active');
    const cards = await page.$$eval('#hand .card', (els) => els.length);
    check('JOGAR AGORA inicia mesa com 4 jogadores e 13 cartas', cards === 13, `${cards} cartas`);
    const opp = await page.$$eval('#opps .seat', (els) => els.map((e) => e.querySelector('.cnt').textContent));
    check('3 adversários com quantidade de cartas visível', opp.length === 3 && opp.every((x) => +x === 13), opp.join(','));
    const leaked = await page.evaluate(() => document.querySelectorAll('#opps .card').length);
    check('cartas dos adversários nunca aparecem', leaked === 0);

    // seleção: tocar seleciona, tocar de novo desmarca; jogada inválida explicada
    await page.evaluate(() => { window.__presidente.ctrl.pause(); });
    const v = await page.evaluate(() => window.__presidente.ctrl.view);
    const mine = v.turn === 0;
    const tap = (c) => page.click(`#hand .card[data-c="${c}"]`, { position: { x: 6, y: 14 } });
    const handCards = await page.$$eval('#hand .card', (e) => e.map((x) => +x.dataset.c));
    await tap(handCards[0]);
    const selOn = await page.$eval(`#hand .card[data-c="${handCards[0]}"]`, (e) => e.classList.contains('sel'));
    await tap(handCards[0]);
    const selOff = await page.$eval(`#hand .card[data-c="${handCards[0]}"]`, (e) => e.classList.contains('sel'));
    check('tocar seleciona e tocar de novo desmarca', selOn && !selOff);
    // seleção de dois valores diferentes → motivo
    const c0 = handCards[0];
    const other = handCards.find((c) => (c >> 2) !== (c0 >> 2));
    await tap(c0); await tap(other);
    const reason = await page.textContent('#reason');
    const playDisabled = await page.isDisabled('#btn-play');
    check('seleção inválida desabilita JOGAR e explica o motivo', playDisabled && reason.length > 5, reason);
    // rotação preserva seleção
    const selBefore = await page.$$eval('#hand .card.sel', (e) => e.map((x) => x.dataset.c).sort().join());
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(300);
    const selAfter = await page.$$eval('#hand .card.sel', (e) => e.map((x) => x.dataset.c).sort().join());
    check('girar a tela preserva a seleção', selBefore === selAfter && selBefore.length > 0, selAfter);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await tap(c0); await tap(other);
    if (!mine) check('fora da vez: JOGAR e PASSAR desabilitados', await page.isDisabled('#btn-play') && await page.isDisabled('#btn-pass'));
    await page.evaluate(() => { window.__presidente.ctrl.resume(); });

    // joga 1 rodada e recarrega no meio da 2ª
    const mid = await playThrough(page, { stopAt: (s) => s.round === 2 && s.phase === 'play' && !s.modal });
    const seqBefore = await page.evaluate(() => window.__presidente.ctrl.view.eventSeq);
    const handBefore = await page.evaluate(() => window.__presidente.ctrl.view.hand.join());
    await page.reload();
    await page.waitForSelector('#home.active');
    const hasContinue = await page.isVisible('#btn-continue');
    await page.click('#btn-continue');
    await page.waitForSelector('#game.active');
    const seqAfter = await page.evaluate(() => window.__presidente.ctrl.view.eventSeq);
    const handAfter = await page.evaluate(() => window.__presidente.ctrl.view.hand.join());
    check('retomada após recarregar: CONTINUAR volta ao mesmo ponto', mid && hasContinue && seqAfter >= seqBefore && (seqAfter > seqBefore || handAfter === handBefore), `seq ${seqBefore}→${seqAfter}`);
    const statsMid = await page.evaluate(() => JSON.parse(localStorage.getItem('presidente.stats.v1')));
    check('rodada concluída contada uma vez', statsMid.rounds === 1, `rounds=${statsMid.rounds}`);

    const end = await playThrough(page);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/solo-fim.png` });
    check('partida solo de 3 rodadas jogada até o fim pela interface', !!end);
    const stats1 = await page.evaluate(() => JSON.parse(localStorage.getItem('presidente.stats.v1')));
    await page.reload();
    await page.waitForTimeout(500);
    const stats2 = await page.evaluate(() => JSON.parse(localStorage.getItem('presidente.stats.v1')));
    check('estatísticas: partida registrada e não duplicada após recarregar', stats1.matches === 1 && stats2.matches === 1 && stats2.rounds === 3, `matches=${stats2.matches} rounds=${stats2.rounds} wins=${stats2.wins}`);
    check('sem erros de JavaScript (solo)', page.errors.length === 0, page.errors.join(' | '));
    await ctx.close();
  }

  // ---------------------------------------------------------------- layouts de iPhone
  for (const dev of IPHONES) {
    for (const orient of ['vertical', 'horizontal']) {
      const vp = orient === 'vertical' ? { width: dev.w, height: dev.h } : { width: dev.h, height: dev.w };
      const ins = orient === 'vertical' ? dev.insets : dev.land;
      for (const players of [4, 6, 3]) {
        const { ctx, page } = await newPage(vp);
        await page.addInitScript((p) => localStorage.setItem('presidente.prefs.v1', JSON.stringify({ speed: 'rapida', players: p })), players);
        await page.goto(BASE);
        await setInsets(page, ins);
        await page.click('#btn-custom');
        await page.click(`#setup-form .seg[data-name=players] button[value="${players}"]`);
        await page.click('#btn-start-custom');
        await page.waitForSelector('#game.active');
        await page.waitForTimeout(700);
        await page.evaluate(() => window.__presidente.ctrl.pause());
        // seleciona uma carta para ver a elevação
        await page.click('#hand .card >> nth=0', { position: { x: 6, y: 14 } });
        const probs = await layoutProblems(page, ins);
        const tag = `${dev.name} ${orient} ${players}j`;
        if (players === 4 || players === 6) await page.screenshot({ path: `${OUT}/${tag.replace(/[^a-z0-9]+/gi, '-')}.png` });
        check(`layout ${tag} (${vp.width}x${vp.height})`, probs.length === 0, probs.join('; '));
        await ctx.close();
      }
    }
  }

  // ---------------------------------------------------------------- offline
  {
    const { ctx, page } = await newPage({ width: 390, height: 844 });
    await page.goto(BASE);
    await page.waitForFunction(() => document.querySelector('#offline-badge') && !document.querySelector('#offline-badge').hidden, null, { timeout: 15000 });
    check('confirmação de modo offline exibida após armazenar arquivos', true);
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForSelector('#home.active', { timeout: 10000 });
    await page.click('#btn-quick');
    await page.waitForSelector('#game.active');
    const n = await page.$$eval('#hand .card', (e) => e.length);
    check('abre e joga sem internet (após primeiro carregamento)', n === 13, `${n} cartas`);
    await page.click('#game #btn-menu');
    await page.click('#pm-exit');
    await page.click('#btn-friends');
    await page.waitForFunction(() => /sem internet/.test(document.querySelector('#mp-status').textContent));
    check('multiplayer offline mostra aviso claro (sem simular)', true);
    check('sem erros de JavaScript (offline)', page.errors.filter((e) => !/Failed to load|ERR_INTERNET/.test(e)).length === 0, page.errors.join(' | '));
    await ctx.close();
  }

  // ---------------------------------------------------------------- multiplayer: dois navegadores independentes
  {
    const A = await newPage({ width: 390, height: 844 });
    const B = await newPage({ width: 844, height: 390 });
    for (const P of [A, B]) await P.page.addInitScript(() => { if (!localStorage.getItem('presidente.prefs.v1')) localStorage.setItem('presidente.prefs.v1', JSON.stringify({ speed: 'rapida' })); });
    await A.page.goto(BASE);
    await A.page.click('#btn-friends');
    await A.page.waitForSelector('#mp-forms:not([hidden])');
    await A.page.fill('#mp-name', 'Ana');
    await A.page.click('#mp-size button[value="5"]');
    await A.page.click('#mp-rounds button[value="3"]');
    await A.page.click('#btn-create');
    await A.page.waitForSelector('#lobby.active');
    const code = (await A.page.textContent('#lobby-code')).trim();
    check('sala criada com código', /^[A-Z0-9]{5}$/.test(code), code);
    // B entra pelo link de convite
    await B.page.goto(`${BASE}?sala=${code}`);
    await B.page.waitForSelector('#mp-forms:not([hidden])');
    const pre = await B.page.inputValue('#mp-code');
    await B.page.fill('#mp-name', 'Beto');
    await B.page.click('#btn-join');
    await B.page.waitForSelector('#lobby.active');
    await A.page.waitForFunction(() => document.querySelectorAll('#lobby-seats li:not(.bot)').length === 2);
    const bots = await A.page.$$eval('#lobby-seats li.bot', (e) => e.length);
    check('link de convite preenche o código e B entra na sala', pre === code);
    check('sala de espera mostra 2 pessoas + 3 vagas para computador', bots === 3, `${bots} vagas`);
    check('só o criador vê INICIAR', await A.page.isVisible('#btn-start-room') && !(await B.page.isVisible('#btn-start-room')));
    await A.page.screenshot({ path: `${OUT}/mp-lobby.png` });
    await A.page.click('#btn-start-room');
    await A.page.waitForSelector('#game.active');
    await B.page.waitForSelector('#game.active');
    const room = rooms.rooms.get(code);
    const handA = await A.page.$$eval('#hand .card', (e) => e.map((x) => +x.dataset.c).sort((a, b) => a - b).join());
    const handB = await B.page.$$eval('#hand .card', (e) => e.map((x) => +x.dataset.c).sort((a, b) => a - b).join());
    check('cada aparelho mostra somente a própria mão (servidor confere)', handA === room.state.players[0].hand.join() && handB === room.state.players[1].hand.join() && handA !== handB);
    const viewB = await B.page.evaluate(() => JSON.stringify(window.__presidente.ctrl.view));
    check('cliente B não recebe a mão de A', !room.state.players[0].hand.every((c) => JSON.parse(viewB).hand.includes(c)) && !viewB.includes('"hand":[' + room.state.players[0].hand.join(',') + ']'));
    // joga alternando os dois aparelhos até o fim de uma rodada; B cai e volta no meio
    let reconnected = false;
    for (let i = 0; i < 2000 && room.state.round < 2; i++) {
      for (const P of [A, B]) {
        const st = await P.page.evaluate(() => { const c = window.__presidente.ctrl; const v = c && c.view; return v ? { my: v.phase === 'play' && v.turn === v.seat && v.hand.length > 0, pend: !!c.pending } : {}; });
        if (st.my && !st.pend) {
          await P.page.click('#btn-hint');
          if (await P.page.isEnabled('#btn-play')) await P.page.click('#btn-play'); else if (await P.page.isEnabled('#btn-pass')) await P.page.click('#btn-pass');
        }
      }
      if (!reconnected && room.state.played.length > 12) {
        await B.page.reload(); // fecha e reabre: deve voltar ao MESMO lugar
        await B.page.waitForSelector('#home.active');
        await B.page.click('#btn-friends');
        await B.page.waitForSelector('#btn-resume-room');
        await B.page.click('#btn-resume-room');
        await B.page.waitForSelector('#game.active');
        const seatB = await B.page.evaluate(() => window.__presidente.ctrl.view.seat);
        check('reconexão volta ao mesmo lugar, sem duplicar jogador', seatB === 1 && room.members.length === 2, `seat=${seatB} membros=${room.members.length}`);
        reconnected = true;
      }
      await A.page.waitForTimeout(40);
    }
    check('rodada multiplayer concluída com jogadas sincronizadas', room.state.round >= 2 || room.state.phase !== 'play', `rodada ${room.state.round}`);
    await B.page.screenshot({ path: `${OUT}/mp-game-B-landscape.png` });
    check('sem erros de JavaScript (multiplayer)', A.page.errors.length === 0 && B.page.errors.length === 0, [...A.page.errors, ...B.page.errors].join(' | '));
    await A.ctx.close(); await B.ctx.close();
  }
} catch (e) {
  check('execução sem exceções', false, e.stack);
} finally {
  await browser.close();
  for (const c of wss.clients) c.terminate();
  server.close();
  rooms.close();
}
const fails = results.filter((r) => !r.ok);
console.log(`\n${results.length - fails.length}/${results.length} verificações OK`);
process.exit(fails.length ? 1 : 0);
