// The arithmetic behind the pictures of the MODX Wave page (js/modx-look.js, 3.1), in plain Node with made-up sound:
// one wave is found and measured, a chord is not taken for one, the last note lies under its handles, the settings
// bend the picture the right way, nothing jumps and everything comes to rest. Time is given to it, never read.
const W = require('../js/modx-look.js');
let bad = 0;
function check(ok, what, more) { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok || more === undefined ? '' : '  -> ' + JSON.stringify(more))); }
const near = (a, b, d) => Math.abs(a - b) <= d;
const RATE = 44100, ID = {}; W.PULLS.forEach((p, i) => ID[p.id] = i);
const K = o => { const k = new Array(8).fill(0); Object.keys(o || {}).forEach(n => k[ID[n]] = o[n]); return k; };

// a player: sound(t) -> [l, r]; every look 1/30 s later
function player(sound) {
  const L = W.look(), p = { L, n: 0, now: 0 };
  p.look = (n = 1) => {
    for (; n > 0; n--) {
      p.n += RATE / 30; p.now += 1000 / 30;
      for (let i = 0; i < W.N; i++) { const s = (p.n - W.N + i) / RATE, v = s < 0 ? [0, 0] : sound(s); L.l[i] = v[0]; L.r[i] = v[1]; }
      L.take(RATE, p.now, RATE / 30); if (p.each) p.each(L);
    }
    return L;
  };
  return p;
}
const overtones = (hz, list, loud = 0.4) => t => { let v = 0; list.forEach((a, i) => { v += a * Math.sin(2 * Math.PI * hz * (i + 1) * t); }); return [v * loud, v * loud]; };

(function () {
  // ---- one look
  let p = player(() => [0, 0]), L = p.look(5);
  check(L.quiet && !L.hasCycle && L.pitch === '' && !L.clip, 'silence is silence');
  p = player(overtones(220, [1])); L = p.look(6);
  check(!L.quiet && L.hasCycle && near(L.period, RATE / 220, 0.05), 'the length of one wave, to a twentieth of a sample', L.period);
  check(L.pitch === 'A2  220 Hz', 'its note in the MODX\'s own octave names', L.pitch);
  check(L.harm[1] > 0.99 && L.harm[2] < 0.05, 'a sine has no overtones', [L.harm[1], L.harm[2]]);
  p = player(overtones(110, [1, 0.5, 0.33, 0.25, 0.2])); L = p.look(6);
  check(near(L.harm[1], 1, 0.01) && near(L.harm[2], 1 + Math.log10(0.5) / 3, 0.02) && near(L.harm[5], 1 + Math.log10(0.2) / 3, 0.02) && L.harm[6] < 0.1, 'and a rich note has the overtones it was made of', Array.from(L.harm).slice(0, 7).map(v => +v.toFixed(2)));
  check(Math.max(...L.bass) > 0.1 && Math.max(...L.bass) < Math.max(...L.cycle), 'the low part of it is a part of it');
  p = player(overtones(65.4, [1, 0.6, 0.4, 0.3])); L = p.look(6); check(near(RATE / L.period, 65.4, 0.1), 'a low bass note too', RATE / L.period);
  p = player(overtones(1760, [1, 0.3])); L = p.look(6); check(near(RATE / L.period, 1760, 4), 'and a high one', RATE / L.period);
  p = player(t => { const a = overtones(261.6, [1, 0.5])(t)[0], b = overtones(311.1, [1, 0.5])(t)[0], c = overtones(392, [1, 0.5])(t)[0], d = overtones(466.2, [1, 0.5])(t)[0]; const v = (a + b + c + d) / 3; return [v, v]; });
  L = p.look(6); check(!L.quiet && !L.hasCycle, 'a chord has no single wave', [L.hasCycle, L.period, L.sure]);
  const o = L.overtones(40); check(o && o[1] > 0, 'but it has a brightness');
  p = player(t => [overtones(220, [1, 0.4])(t)[0], 0]); L = p.look(6); check(L.hasCycle && near(L.period, RATE / 220, 0.1) && L.peakR < 0.001, 'a sound on one side only is heard');
  p = player(t => { const v = overtones(220, [1, 0.4])(t)[0]; return [v, -v]; }); L = p.look(6); check(L.hasCycle && near(L.period, RATE / 220, 0.1), 'left against right does not cancel out');
  p = player(overtones(220, [1], 1.2)); L = p.look(3); check(L.clip, 'too loud is seen');
  let q = 7; p = player(() => { q = (q * 16807) % 2147483647; const v = (q / 1073741823.5 - 1) * 0.3; return [v, v]; }); L = p.look(6); check(!L.hasCycle, 'noise is no wave');
  p = player(t => { const v = overtones(200, [1, 0.3, 0.2, 0.15, 0.12, 0.8, 0.1, 0.05])(t)[0]; return [v, v]; }); L = p.look(6); check(L.ringAt === 6, 'the overtone that sticks out is found (edge)', L.ringAt);
  // the wave stands still from look to look
  p = player(overtones(233.1, [1, 0.5, 0.25])); L = p.look(8); const c1 = Float32Array.from(L.cycle); p.look(3); let far = 0; for (let i = 0; i < 256; i++) far = Math.max(far, Math.abs(L.cycle[i] - c1[i])); check(far < 0.02, 'one wave stands still in the picture', far);

  // ---- the last four seconds: 20 ms slots
  p = player(t => { const e = t < 1 ? 0 : Math.exp(-(t - 1) * 3), v = overtones(220, [1, 0.5])(t)[0] * e; return [v, v]; });
  L = p.look(60); check(L.slots === 100, 'two seconds are a hundred slots', L.slots); check(L.history[199 - 45] > 0.3 && L.history[199 - 55] === 0, 'and the note starts where it started', [L.history[154], L.history[144]]);
  L.take(RATE, p.now + 400, RATE * 0.4); check(L.slots === 120, 'a page that was busy for a moment does not lose time', L.slots);
  check(L.kind(131) === 1 && L.kind(145) === 2, 'where it swells and where it dies away', [L.kind(130), L.kind(131), L.kind(145)]);
  L.forget(); check(L.quiet && L.history[199] === 0 && !L.trail.length, 'nothing listens any more: no frozen picture');
  // brightness
  const dark = player(overtones(220, [1])).look(4), bright = player(overtones(220, [1, 1, 1, 1, 1, 1, 1, 1, 1, 1])).look(4);
  check(bright.trail[3][1] > dark.trail[3][1] + 0.15, 'how bright it is', [dark.trail[3][1], bright.trail[3][1]]);

  // ---- what the settings do to the picture
  const flat = W.gains(K()), open = W.gains(K({ cutoff: 1 })), shut = W.gains(K({ cutoff: -1 })), edge = W.gains(K({ resonance: 1 })), heavy = W.gains(K({ low: 1 })), light = W.gains(K({ low: -1 }));
  check(open[20] > flat[20] * 5 && shut[6] < flat[6] / 5 && near(shut[1], flat[1], 0.35), 'Cutoff opens and closes the overtones');
  check(edge[6] > flat[6] * 3 && near(edge[1], flat[1], 0.05), 'Resonance lifts the ones at the edge'); check(heavy[1] > flat[1] * 1.8 && light[1] < flat[1] * 0.2 && heavy[10] === flat[10], 'Low is the ground note');
  check(W.noteIn(K({ attack: -1 })) < 0.04 && near(W.noteIn(K({ attack: 1 })), 0.27, 0.001) && W.noteOut(K({ release: 1 })) > W.noteOut(K({ release: -1 })) + 0.2 && W.noteFar(K({ reverb: 1 })) > W.noteFar(K({ reverb: -1 })) + 0.15, 'Attack, Release and Reverb move their handles');
  check(W.noteEnv(0, K()) === 0 && W.noteEnv(W.noteOut(K()), K()) === 0 && W.noteEnv(W.noteIn(K()), K()) > 0.99, 'the made-up note starts, is full and ends where the handles are');
  check(W.frac(-64, 63, 0) === 0 && W.frac(-64, 63, 63) === 1 && near(W.frac(0, 127, 63.5), 0, 1e-9) && W.frac(0, 127, 127) === 1 && W.frac(0, 127, 0) === -1, 'every setting as -1 to 1');

  // ---- the stage
  let T = W.stage(), now = 0; const st = (n, o, dt = 1 / 60) => { for (let i = 0; i < n; i++) { now += dt * 1000; T.step(dt, now, Object.assign({ k: K(), ready: true, of: 'A', held: -1, want: null }, o)); } };
  st(200, {}); check(T.stir < 0.004 && T.level === 0, 'nothing sounds and nothing is pulled: it comes to rest, nothing more is painted', T.stir);
  T.lines(80, 500); check(Math.max(...T.front) > 20 && Math.max(...T.front.map(Math.abs)) < 110 && Math.abs(T.front[0]) < 12, 'a wave is there before anything was played', [Math.max(...T.front), T.front[0]]);
  const was = Float32Array.from(T.shown.b); st(1, { k: K({ cutoff: 1 }) }); const one = Math.abs(T.shown.b[8] - was[8]); st(90, { k: K({ cutoff: 1 }) }); const all = Math.abs(T.shown.b[8] - was[8]);
  check(all > 0.01 && one > 0 && one < all * 0.4, 'a pull bends the line, it does not jump', [one, all]);
  T.grab(); check(T.ghost && T.ghost.b[8] === T.shown.b[8], 'the wave before the pull is kept');
  // the hand holds the line at Cutoff 40 px above it
  st(30, { k: K({ cutoff: 1 }), held: 0, want: -40 }); T.lines(80, 500); const held = T.front[Math.round(0.57 * 256)]; check(near(T.bend[0], -40, 1), 'the line sticks to the finger', T.bend[0]);
  st(12, { k: K({ cutoff: 1 }) }); check(T.bend[0] > -40, 'let go: it swings back'); st(150, { k: K({ cutoff: 1 }) }); check(Math.abs(T.bend[0]) < 0.3 && T.stir < 0.02, 'and stands still again', [T.bend[0], T.stir]);
  T.lines(80, 500); check(near(held - T.front[Math.round(0.57 * 256)], -40, 1.5), 'the finger moved the line itself');
  // a real sound takes over, then its picture is bent by the settings
  T = W.stage(); p = player(t => { const e = t > 2 ? 0 : 1, v = overtones(220, [1, 0, 0.6, 0, 0.3])(t)[0] * e; return [v, v]; }); p.each = L => { T.hear(L, K(), true, p.now); for (let i = 0; i < 2; i++) T.step(1 / 60, p.now, { k: K(), ready: true, of: 'A', held: -1, want: null }); };
  p.look(45); check(T.everHeard && T.taking && near(T.shown.b[3] / T.shown.b[1], 0.6, 0.06) && Math.abs(T.shown.b[2]) < 0.05 && T.level > 0.6, 'a note is heard: its own overtones are in the picture', [T.shown.b[1], T.shown.b[2], T.shown.b[3], T.level]);
  p.look(35); check(!T.taking && T.note && T.note.length > 60 && T.level < 0.1, 'it is over: the note stays as a picture', [T.taking, T.note && T.note.length, T.level]);
  now = p.now; st(120, {}); check(near(T.shown.b[3] / T.shown.b[1], 0.6, 0.06), 'the last wave stays');
  const before = T.shown.b[5]; st(200, { k: K({ cutoff: -1 }) }); check(Math.abs(T.shown.b[5]) < Math.abs(before) * 0.3, 'and Cutoff darkens that very wave'); st(200, {}); check(near(T.shown.b[5], before, 0.01), 'and gives it back');
  const b1 = T.shown.b[3]; st(200, { k: K({ cutoff: 0.5 }), of: 'B' }); check(near(T.shown.b[3], b1, 0.05), 'another Part is picked: its numbers jump, the wave in the air does not', [b1, T.shown.b[3]]);
  // the note under the handles
  const k = K(); st(300, { k }); const full = Math.round(W.noteIn(k) * 100), gone = Math.round(W.noteOut(k) * 100);
  check(T.bars[full + 2] > 0.8 && T.bars[gone + 1] < 0.02 && T.bars[0] < 0.4, 'the last note starts, lets go and ends under its handles', [T.bars[0], T.bars[full + 2], T.bars[gone + 1]]);
  T.lay([0, 0, 0.5, 0.45, 0.4, 0.3, 0.2, 0.1, 0.05, 0.5, 0.5, 0.45, 0.4, 0.35, 0.3, 0.2, 0.15, 0.1, 0.06, 0.03]); check(T.note.length < 13 && T.note[1] > 0.9, 'of two notes the last one is shown', T.note && T.note.length);
  // springs
  T.spring('x', 10); T.spring('x', 20); st(3, {}); const x1 = T.spring('x', 20); st(60, {}); check(x1 > 10 && x1 < 20 && near(T.spring('x', 20), 20, 0.05), 'orbs move with a little weight', x1);
  T.calm = true; T.step(1 / 60, now, { k: K({ cutoff: 1 }), ready: true, of: 'B', held: 0, want: -50 }); check(T.spring('x', 70) === 70 && T.bend[0] === 0, 'with less motion asked for, everything is simply there'); T.calm = false;
  // the plain waves
  const sq = W.rawTone(W.RAWS[3]), sn = W.rawTone(W.RAWS[1]), sw = W.rawTone(W.RAWS[5]);
  check(near(sn.b[1], 0.8, 0.01) && Math.abs(sn.b[2]) < 1e-6 && Math.abs(sq.b[2]) < 1e-3 && sq.b[3] > 0.2 && sw.b[2] > 0.2, 'sine, square and saw have the overtones they should', [sn.b[1], sq.b[3], sw.b[2]]);
  T.guess(sq, K(), 'B'); st(120, { of: 'B' }); check(Math.abs(T.shown.b[2]) < 0.02 && T.shown.b[3] > 0.1, 'a picked wave is shown before it is heard');
  const sc = T.shape(K({ cutoff: -1 })); check(Math.abs(sc.b[7]) < Math.abs(T.shown.b[7]) * 0.3, 'and what a Scene would make of it');
  const y = new Float32Array(31); W.line(sq, 30, 10, y); check(Math.max(...y) > 0.5 && Math.max(...y) < 1.5 && y.every(v => isFinite(v)), 'a small picture of it');
  check(W.noteName(60) === 'C3' && W.noteName(21) === 'A-1' && W.noteName(108) === 'C7' && W.noteName(0) === 'C-2', 'Yamaha\'s octave names');
  const t0 = process.hrtime.bigint(), pp = player(overtones(110, [1, 0.5, 0.3])); pp.look(1); const LL = pp.L; for (let i = 0; i < 100; i++) LL.take(RATE, i * 33, 1470); const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 100; check(ms < 12, 'one look takes ' + ms.toFixed(2) + ' ms');

  console.log(bad ? 'FAILED: ' + bad : 'ALL PASS'); process.exit(bad ? 1 : 0);
})();
