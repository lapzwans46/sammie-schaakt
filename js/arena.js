/* =========================================================
   Sammie Schaakt! - Schaak-arena (3D)
   Een echt potje tegen Pim op het 3D-bord (arena3d.js); als je slaat, wordt er gevochten.
   Met een stukletter (P N B R Q K) als niveau: oefenen met één stuk. Zelfde indeling als de andere spelletjes:
   Pim links, bord rechts, knoppen 'Opnieuw' en 'Hint'.
   ========================================================= */

/* ---------- geluid (zelf gemaakt, geen bestanden) ---------- */
const ArenaSound = (() => {
  let ctx = null;
  const ac = () => {
    if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C(); }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  };
  function tone(f0, f1, start, dur, type, vol, wobble = 0) {
    const a = ac(), t = a.currentTime + start, o = a.createOscillator(), g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    if (wobble) { const l = a.createOscillator(), lg = a.createGain(); l.frequency.value = 13; lg.gain.value = wobble; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + dur); }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(start, dur, f0, f1, vol, type = 'lowpass') {
    const a = ac(), t = a.currentTime + start, n = Math.ceil(a.sampleRate * dur), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
    for (let k = 0; k < n; k++) d[k] = (Math.random() * 2 - 1) * (1 - k / n) ** 1.5;
    const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    s.buffer = b; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.value = vol;
    s.connect(f).connect(g).connect(a.destination); s.start(t);
  }
  const fx = {
    zet: () => { noise(0, 0.07, 1400, 300, 0.5); tone(210, 120, 0, 0.08, 'sine', 0.25); },
    hinnik: () => { tone(720, 1250, 0, 0.18, 'sawtooth', 0.05, 90); tone(1250, 480, 0.17, 0.65, 'sawtooth', 0.06, 150); },
    zoef: () => noise(0, 0.5, 500, 2600, 0.35, 'bandpass'),
    bam: () => { tone(130, 38, 0, 0.45, 'sine', 0.6); noise(0, 0.35, 2400, 180, 0.7); for (let k = 0; k < 7; k++) noise(0.12 + k * 0.09 + Math.random() * 0.05, 0.05, 2600, 900, 0.22, 'bandpass'); fx.ster(0.15); },
    bonk: () => { tone(240, 80, 0, 0.2, 'triangle', 0.5); noise(0, 0.12, 1800, 300, 0.5); },
    fluit: () => tone(1300, 260, 0, 0.75, 'sine', 0.1),
    laden: () => tone(220, 1400, 0, 0.55, 'triangle', 0.1, 20),
    straal: () => { tone(1500, 500, 0, 0.55, 'sawtooth', 0.05, 120); noise(0, 0.5, 3500, 1200, 0.15, 'bandpass'); },
    grom: () => { for (let k = 0; k < 4; k++) noise(k * 0.13, 0.12, 500, 180, 0.6); tone(70, 95, 0, 0.55, 'sawtooth', 0.08); },
    dender: () => { for (let k = 0; k < 5; k++) tone(95, 50, k * 0.07, 0.08, 'triangle', 0.5); },
    wervel: () => { noise(0, 1.5, 350, 2200, 0.4, 'bandpass'); tone(300, 900, 0, 1.4, 'sine', 0.05, 60); },
    dreun: () => { tone(105, 28, 0, 0.7, 'sine', 0.7); noise(0, 0.5, 1500, 90, 0.8); },
    kruimel: () => { for (let k = 0; k < 7; k++) noise(k * 0.05 + Math.random() * 0.04, 0.05, 2600, 900, 0.25, 'bandpass'); },
    wankel: () => { for (let k = 0; k < 5; k++) tone(300 + (k % 2) * 90, 260, k * 0.16, 0.12, 'triangle', 0.18); },
    ster: (s = 0) => [880, 1175, 1568].forEach((f, k) => tone(f, f, s + k * 0.07, 0.2, 'sine', 0.12)),
  };
  return {
    play: (n) => { try { if (Store.data.settings.sound) fx[n](); } catch (e) { /* geen geluid, geen probleem */ } },
    unlock: () => { try { ac(); } catch (e) { /* ok */ } },
  };
})();

/* De 3D-bestanden zijn groot: pas ophalen als Sam de arena opent (ze staan wel klaar om offline te werken). */
const ARENA_MAP = document.currentScript.src.replace(/[^/]*$/, '');
let arenaLoading = null;
function loadArena() {
  const get = (f) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = ARENA_MAP + f; s.onload = ok; s.onerror = () => { s.remove(); no(new Error(f)); }; document.head.appendChild(s); });
  arenaLoading = arenaLoading || get('three.bundle.js').then(() => get('arena3d.js')).catch((e) => { arenaLoading = null; throw e; });
  return arenaLoading;
}
document.addEventListener('pointerdown', () => ArenaSound.unlock(), { once: true });

/* ---------- het spel ---------- */
const ARENA_AI = { makkelijk: 2, moeilijker: 8 };
/* oefenen: wit heeft één stuk en kan zwart in een rondje slaan */
const ARENA_TRY = {
  P: { e2: 'wP', d3: 'bN', e4: 'bB', d5: 'bR', e6: 'bQ', d7: 'bP' },
  N: { e3: 'wN', d5: 'bP', b4: 'bR', c2: 'bB', e1: 'bQ', g2: 'bN', h4: 'bP', f5: 'bP' },
  B: { c1: 'wB', g5: 'bN', d8: 'bR', a5: 'bP', e1: 'bQ' },
  R: { a1: 'wR', a5: 'bN', e5: 'bB', e2: 'bP', h2: 'bQ' },
  Q: { d1: 'wQ', d5: 'bN', g5: 'bR', g2: 'bP', b7: 'bB' },
  K: { e1: 'wK', e2: 'bP', e3: 'bP', e4: 'bP', e5: 'bP' },
};

function Arena(levelKey) {
  const solo = levelKey in ARENA_TRY ? levelKey : null; // oefenen met één stuk
  const setText = gameScreen(solo ? 'Gevechten oefenen' : `Schaak-arena (${levelKey})`, '<div class="spacer"></div>');
  const G = gameTimers();
  const wrap = document.createElement('div');
  wrap.className = 'board-wrap arena';
  $('#stage').appendChild(wrap);

  if (typeof Arena3D === 'undefined') {
    setText('De arena gaat open...', '', true);
    loadArena().then(() => { if (wrap.isConnected) go(Arena, levelKey); })
      .catch(() => { if (wrap.isConnected) setText('Oei, de arena gaat niet open. Probeer het later nog eens.', 'oops'); });
    return;
  }
  let view;
  try { view = new Arena3D.View(wrap, { onTap: tap }); } catch (e) {
    console.error(e);
    wrap.innerHTML = '';
    $('#again').disabled = $('#hintBtn').disabled = true;
    setText('Oei, 3D werkt niet op dit apparaat.', 'oops');
    return;
  }

  let state, sel, dests, last, hint, busy, over, keys, taken, round = 0;
  view.canDrag = (i) => !busy && !over && i === sel;
  screenCleanup = () => { round++; view.dispose(); };
  window.__arena = { // voor de testscripts
    get state() { return state; }, set state(s) { state = s; sel = null; dests = []; last = null; view.sync(s.board); draw(); }, get busy() { return busy; }, view, tap };

  function draw() {
    const chk = !solo && Chess.inCheck(state, state.turn) ? Chess.findKing(state.board, state.turn) : -1;
    view.mark({ selected: sel, dests: qMoves(dests), lastMove: last, check: chk, hint });
  }
  function start() {
    round++; G.stop();
    state = solo ? Chess.fromPieces(ARENA_TRY[solo], 'w') : Chess.fromFEN(Chess.START_FEN);
    keys = [Chess.positionKey(state)];
    sel = null; dests = []; last = null; hint = null; busy = false; over = false; taken = 0;
    view.reset(state.board);
    draw();
    setText(solo ? `Laat je ${Pieces.NAMES[solo]} vechten! Tik erop, en dan op een rode ring.` : 'Welkom in de arena! Jij bent wit. Als je slaat, wordt er gevochten!');
  }

  /* piece = het stuk dat je echt aanraakt, square = het vakje eronder.
     Een hoog stuk bedekt soms het vakje erachter: wat je ziet, dat tik je aan. */
  function tap(piece, square) {
    if (busy || over) return;
    const can = (i) => i !== null && dests.some((m) => m.to === i);
    const mine = (i) => i !== null && state.board[i] && state.board[i][0] === 'w';
    if (sel !== null) {
      if (piece !== null && can(piece)) return choose(piece);
      if (mine(piece)) { if (piece !== sel) select(piece); return; }
      if (can(square)) return choose(square);
    }
    const i = mine(piece) ? piece : square;
    if (mine(i)) return select(i);
    sel = null; dests = []; draw();
  }
  /* Bij het oefenen mag je alleen slaan, zolang dat kan. */
  function moves(i = null) {
    const all = Chess.legalMoves(state, i), caps = all.filter((m) => m.captured);
    return solo && caps.length ? caps : all;
  }
  function select(i) {
    sel = i; dests = moves(i); hint = null;
    Sound.play('tap');
    draw();
    if (!dests.length) setText('Dit stuk kan nu niet weg. Kies een ander stuk.', '', true);
  }
  function choose(to) {
    const m = dests.find((x) => x.to === to);
    if (!m.promo) return move(m);
    busy = true;
    const r = round;
    const picked = (t) => { if (r === round) move(withPromo(state, m, t)); };
    askPromotion('w', picked);
  }
  async function move(m) {
    const r = round;
    busy = true; sel = null; dests = []; hint = null;
    const next = Chess.makeMove(state, m);
    if (solo) next.turn = 'w';
    await view.play(m, next.board);
    if (r !== round) return;
    if (m.captured && m.piece[0] === 'w') taken++;
    state = next; last = { from: m.from, to: m.to };
    keys.push(Chess.positionKey(state));
    draw();
    if (solo) {
      busy = false;
      const left = state.board.filter((p) => p && p[0] === 'b').length;
      if (!left) return finish('💥', 'Alles geslagen!', `Jouw ${Pieces.NAMES[solo]} is de held van de arena!`);
      if (m.captured) setText(pick(PRAISE), 'happy');
      return;
    }
    const st = Chess.gameStatus(state, keys);
    if (st === 'checkmate') {
      over = true;
      await view.mate(Chess.findKing(state.board, state.turn), m.piece[0]);
      if (r !== round) return;
      return m.piece[0] === 'w' ? finish('🏆', 'Schaakmat!', 'Jij wint in de arena!') : finish('🐴', 'Pim wint!', 'Goed gevochten! Probeer het nog een keer.', false);
    }
    if (st) return finish('🤝', 'Gelijkspel!', 'Niemand wint. Dat was spannend!');
    const chk = Chess.inCheck(state, state.turn);
    if (state.turn === 'b') {
      if (m.captured) setText(chk ? 'Boem! En schaak!' : pick(['Boem! Raak!', 'Wauw, wat een klap!', 'Die is weg!']), 'happy');
      else setText(chk ? 'Oei, schaak! Ik moet oppassen.' : 'Nu ben ik...', '', !chk);
      G.later(() => {
        if (r !== round) return;
        const a = AI.chooseMove(state, ARENA_AI[levelKey]);
        if (a) move(a);
      }, 450);
    } else {
      busy = false;
      setText(chk ? 'Schaak! Red je koning!' : m.captured ? 'Hap! Die is van mij. Jij bent!' : 'Jij bent!', chk ? 'oops' : '', !chk && !m.captured);
    }
  }
  function finish(trophy, title, text, win = true) {
    over = true; busy = false;
    if (!solo) {
      gamePlayed('arena');
      if (title === 'Schaakmat!') { Store.data.extra.arenaWins = (Store.data.extra.arenaWins || 0) + 1; Store.save(); }
      text += ` Je pakte ${taken} ${taken === 1 ? 'stuk' : 'stukken'}.${gameBest('arena', taken) ? ' Nieuw record!' : ''}`;
    }
    gameEnd({ trophy, title, text, win, onAgain: start });
  }
  $('#again').onclick = () => { Sound.play('tap'); start(); };
  $('#hintBtn').onclick = () => {
    if (busy || over) return;
    const m = solo ? moves()[0] : AI.hint(state);
    if (!m) return;
    Sound.play('magic');
    sel = null; dests = []; hint = { from: m.from, to: m.to };
    draw();
    setText('Kijk naar de blauwe vakjes!');
  };
  start();
}
