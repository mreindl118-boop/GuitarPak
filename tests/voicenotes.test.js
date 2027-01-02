// WHICH NOTE THE VOICE MEANS (3.6; js/voice-notes.js, pure Node; the page: suite voiceplay). A made-up singer
// (tests/voice-kit.js) sings, hums and la-las; every note must come out once, soon, and none that was not sung. Checks:
// twelve ways to sing a tune; 24 singers who sing anything; one note again and again; a long note with any vibrato stays
// one; how firmly a note is struck does not depend on the microphone; the key, all 12 notes, an octave away; slides and
// loudness; fast and clean; a loudspeaker in the room; silence, hiss and a hum from the wall play nothing; the same at
// every sample rate and in any size of piece; stop.
const V = require('../js/voice-notes.js'), kit = require('./voice-kit.js');
let fails = 0; const ok = (c, m) => { if (c) console.log('  PASS', m); else { fails++; console.log('  FAIL', m); } }, J = JSON.stringify;
const C = [0, 2, 4, 5, 7, 9, 11], MAJOR = r => Array.from({ length: 12 }, (_, i) => C.includes((i - r + 12) % 12));
const hear = (s, o, n) => { const p = V.player(s.sr, Object.assign({ mask: MAJOR(0) }, o)), ev = []; n = n || 128; for (let i = 0; i < s.pcm.length; i += n) p.push(s.pcm.subarray(i, i + n), i / s.sr).forEach(e => ev.push(Object.assign({ at: Math.min(s.pcm.length, i + n) / s.sr }, e))); return ev; };
const ons = ev => ev.filter(e => 'on' in e), offs = ev => ev.filter(e => 'off' in e), mid = l => l.slice().sort((a, b) => a - b)[l.length >> 1];
// each sung note is looked for from just before it is there until a fifth of a second later
function judge(notes, ev) {
  const l = ons(ev), used = new Set(), late = []; let miss = 0;
  notes.forEach(n => { const k = l.findIndex((e, i) => !used.has(i) && e.on === n.m && e.at > n.t0 - .05 && e.at < n.t0 + .2); if (k < 0) miss++; else { used.add(k); late.push((l[k].at - n.t0) * 1000); } });
  return { n: notes.length, miss, extra: l.length - used.size, late };
}

(() => {
  console.log('# twelve ways to sing a tune');
  const mel = [0, 2, 4, 5, 7, 9, 7, 5, 4, 2, 0, 4, 7, 12, 7, 4, 0], m = (b, d, x) => mel.map((k, i) => Object.assign({ m: b + k, d, v: 'aouie'[i % 5] }, x));
  const ways = { 'da (a man)': [m(48, .3, { c: 'd' })], 'ta': [m(48, .25, { c: 't' })], 'na': [m(48, .3, { c: 'n' })], 'la': [m(48, .3, { c: 'l' })], 'aah, tied': [m(48, .35, { v: 'a' })], 'humming': [m(48, .4, { v: 'm' })], 'humming low': [m(36, .4, { v: 'm' })],
    'da (a woman)': [m(60, .3, { c: 'd' })], 'scoops from below': [m(48, .5, { c: 'h', scoop: -1.5 })], 'six notes a second': [m(48, .165, { c: 'd' })], 'breathy': [m(48, .35, { c: 'h' }), { breath: .25 }], 'a noisy room': [m(48, .35, { c: 'd' }), { noise: .006 }] };
  let miss = 0, extra = 0, n = 0; const late = [];
  for (const k in ways) { const s = kit.sing(ways[k][0], ways[k][1]), r = judge(s.notes, hear(s)); miss += r.miss; extra += r.extra; n += r.n; late.push(...r.late); ok(r.miss <= 1 && r.extra <= (k === 'scoops from below' ? 8 : 1) && mid(r.late) < 125, k + ': ' + (r.n - r.miss) + ' of ' + r.n + ' notes, ' + r.extra + ' too many, ' + Math.round(mid(r.late)) + ' ms after the voice'); }
  ok(miss <= 2 && extra <= 10 && mid(late) < 75, 'all together: ' + (n - miss) + ' of ' + n + ', ' + extra + ' too many, half within ' + Math.round(mid(late)) + ' ms');

  console.log('# singers who sing anything');
  const S = [0, 2, 4, 5, 7, 9, 11, 12, 14], sum = {};
  for (const care of [0, .5, 1]) {
    let N = 0, M = 0, X = 0; const L = [];
    for (let seed = 1; seed <= 12; seed++) {
      const d = kit.dice(seed * 7919), base = 41 + Math.floor(d() * 20), score = []; let at = 3;
      for (let i = 0; i < 24; i++) { at = Math.max(0, Math.min(8, at + Math.round((d() - .5) * 5))); if (d() < .12) score.push({ rest: .15 + d() * .4 }); score.push({ m: base + S[at], d: .16 + d() * d() * .9, v: 'aouiem'[Math.floor(d() * 6)], c: ['', 'd', 't', 'n', 'l', 's', 'h', 'm'][Math.floor(d() * 8)], g: -d() * 8, vib: d() < .3 ? d() * .6 : 0, scoop: d() < .15 ? -1 - d() : 0 }); }
      const s = kit.sing(score, { seed, sloppy: 18, breath: .02 + d() * .12, noise: .0005 + d() * .003, peak: .08 + d() * .6 });
      // the same note twice without a letter between is one note to any ear
      const r = judge(s.notes.filter((x, i) => !(i && s.notes[i - 1].m === x.m && !'dtnshm'.includes(x.c || '-'))), hear(s, { mask: MAJOR(base % 12), care })); N += r.n; M += r.miss; X += r.extra; L.push(...r.late);
    }
    sum[care] = { N, M, X, half: mid(L) };
  }
  ok(sum[.5].M / sum[.5].N < .035 && sum[.5].half < 85, 'in the middle of Fast and Clean: ' + J(sum[.5]));
  ok(sum[0].half < sum[.5].half && sum[.5].half < sum[1].half && sum[0].X > sum[.5].X, 'Fast comes sooner and plays more by mistake, Clean later: ' + J([sum[0], sum[1]]));

  console.log('# one note');
  for (const c of ['d', 't', 'n', 'l']) { const s = kit.sing(Array.from({ length: 12 }, () => ({ m: 52, d: .24, c })), {}), n = ons(hear(s)).length; ok(n >= 11 && n <= 12, c + 'a ' + c + 'a ' + c + 'a, twelve times: ' + n); }
  for (const vib of [0, .4, .7, 1]) { const ev = hear(kit.sing([{ m: 55, d: 3, v: 'a', vib }], {})); ok(ons(ev).length === 1 && offs(ev).length === 1, 'a long note with a vibrato of ' + Math.round(vib * 100) + ' cents to each side is one note: ' + ons(ev).length); }

  {
    // looks made by hand: a note, the lips close (20 thousandths of a second without a tone), and then ...
    const play = rest => { const d = V.notes({ mask: MAJOR(9), care: .7 }), out = []; let t = 0; Array(60).fill([61, .12]).concat(Array(4).fill([NaN, .036]), rest).forEach(([midi, rms]) => { t += .0053; out.push(...d.push({ t, midi, clarity: .95, rms })); }); return ons(out).map(e => e.on).join(' '); };
    const hum = Array(9).fill([61.25, .031]), up = m => [.05, .08, .1].map(r => [m, r]).concat(Array(40).fill([m, .11]));
    ok(play(hum.concat(up(62))) === '61 62' && play(up(61)) === '61 61' && play(up(62)) === '61 62', 'an "m" that hums on at the old pitch does not strike the old note again, "da da" does: ' + J([play(hum.concat(up(62))), play(up(61)), play(up(62))]));
  }

  console.log('# how firm');
  const score = [50, 52, 53, 55, 57].map(x => ({ m: x, d: .4, c: 'd' })), vel = pk => ons(hear(kit.sing(score, { peak: pk, noise: pk * .002 }))).map(e => e.vel), loud = vel(.7), soft = vel(.05);
  ok(loud.length === 5 && soft.length === 5 && loud.every((v, i) => v >= 60 && v <= 127 && Math.abs(v - soft[i]) <= 12), 'a microphone turned down by 23 dB plays as firmly: ' + J(loud) + ' ' + J(soft));
  const gs = Array.from({ length: 24 }, (_, i) => i % 8 < 4 ? 0 : -12), dyn = ons(hear(kit.sing(gs.map((g, i) => ({ m: 48 + [0, 2, 4, 5, 7, 5, 4, 2][i % 8], d: .4, c: ['d', 'n', 't', 'd'][i % 4], g })), {}))).map(e => e.vel), avg = f => { const l = dyn.filter((v, i) => i && f(gs[i])); return Math.round(l.reduce((a, b) => a + b, 0) / l.length); };
  ok(dyn.length === 24 && avg(g => g === 0) > avg(g => g < 0) + 18 && Math.min(...dyn) >= 45, 'sung softer, it is struck softer, and never a whisper: ' + avg(g => g === 0) + ' and ' + avg(g => g < 0) + ': ' + J(dyn));

  console.log('# the key');
  const chrom = kit.sing([48, 49, 50, 51, 52].map(x => ({ m: x, d: .4, c: 'd' })), { sloppy: 0 });
  ok(ons(hear(chrom)).every(e => MAJOR(0)[e.on % 12]), 'notes outside the key never sound: ' + J(ons(hear(chrom)).map(e => e.on)));
  ok(J(ons(hear(chrom, { mask: null })).map(e => e.on)) === J([48, 49, 50, 51, 52]), 'all 12 notes: every half step'); ok(J(ons(hear(chrom, { mask: null, shift: 1 })).map(e => e.on)) === J([60, 61, 62, 63, 64]), 'an octave up');
  ok(!ons(hear(chrom, { mask: Array(12).fill(false) })).length, 'no note allowed: none');
  const p = V.player(48000, { mask: MAJOR(0) }), one = kit.sing([{ m: 52, d: 1, c: 'd' }].concat([50, 52, 53].map(x => ({ m: x, d: .4, c: 'd' }))), { sloppy: 0 }), got = [];
  for (let i = 0; i < one.pcm.length; i += 128) { if (i === 128 * 250) p.set({ mask: MAJOR(3) }); got.push(...p.push(one.pcm.subarray(i, i + 128), i / 48000)); }
  const now = got.filter(e => 'on' in e).map(e => e.on); ok(now.length === 4 && now[0] === 52 && offs(got)[0].t > 1.1 && now.slice(1).every(n => MAJOR(3)[n % 12]), 'the key moves under a held note: that one sounds on, the next ones are of the new key: ' + J(now));

  console.log('# a chord on a sung note');
  {
    const walk = (l, four, key) => { let b = null; return l.map(n => { const c = V.chord(n, MAJOR(key || 0), four, b); b = c.hand; return c; }); }, pcs = c => [c.low].concat(c.hand).map(x => x % 12), set = l => [...new Set(l)].sort((a, b) => a - b).join();
    const a = walk([48, 57, 53, 55, 48]), move = a.slice(1).map((c, i) => c.hand.reduce((t, x, j) => t + Math.abs(x - a[i].hand[j]), 0));
    ok(a.map(pcs).map(set).join(' ') === '0,4,7 0,4,9 0,5,9 2,7,11 0,4,7' && Math.max(...move) <= 6, 'C Am F G C: the right chords, and the hand moves by ' + move.join(', ') + ' half steps in all');
    const all = []; for (let k = 0; k < 12; k++) for (const four of [false, true]) { let b = null; for (let n = 30; n < 90; n++) { const c = V.chord(n, MAJOR(k), four, b); if (!c) { all.push(!MAJOR(k)[n % 12]); continue; } b = c.hand; all.push(c.low % 12 === n % 12 && c.low >= 38 && c.low <= 49 && c.hand[0] >= 53 && c.hand[2] <= 80 && c.hand[0] < c.hand[1] && c.hand[1] < c.hand[2] && pcs(c).every(x => MAJOR(k)[x]) && new Set(pcs(c)).size === (four ? 4 : 3)); } }
    ok(all.every(Boolean), 'in every key from every note: the sung note low, three notes of the key around middle C, no chord on a note outside the key (' + all.length + ')');
    ok(set(pcs(walk([50], true)[0])) === '0,2,5,9', 'with the 7th: D F A C on a D');
  }

  console.log('# slides and loudness');
  let ev = hear(kit.sing([{ m: 55, d: 2, v: 'a', vib: .4, off: 25 }], {}), { bends: true }), b = ev.filter(e => 'bend' in e).map(e => e.bend);
  ok(Math.max(...b) > .25 && Math.max(...b) < .6 && Math.min(...b) < -.25 && Math.min(...b) > -.6 && b[b.length - 1] === 0, 'a vibrato bends the note around its middle, also when it is sung a quarter tone high, and ends in tune: ' + Math.min(...b) + ' .. ' + Math.max(...b));
  ok(!hear(kit.sing([{ m: 55, d: 1, v: 'a', vib: .4 }], {})).some(e => 'bend' in e), 'off: no bends at all');
  ev = hear(kit.sing([{ m: 55, d: .8, v: 'a', tie: 1 }, { m: 55, d: .8, v: 'a', g: -14 }], {})).filter(e => 'level' in e).map(e => e.level); ok(Math.max(...ev) > .6 && ev[ev.length - 1] < .35, 'loudness goes with the voice, 0 to 1: ' + Math.max(...ev) + ' .. ' + ev[ev.length - 1]);

  console.log('# not a voice');
  const sr = 48000, mk = f => { const a = new Float32Array(sr * 2); for (let i = 0; i < a.length; i++) a[i] = f(i / sr, i); return { pcm: a, sr }; }, r = kit.dice(9);
  ok(!hear(mk(() => 0)).length, 'silence'); ok(!ons(hear(mk(() => (r() - .5) * .05))).length, 'hiss'); ok(!ons(hear(mk(t => .02 * Math.sin(2 * Math.PI * 50 * t)))).length, 'a hum from the wall'); ok(!ons(hear(mk((t, i) => i % 9600 < 200 ? (r() - .5) * .8 : 0))).length, 'clicks and claps');
  // the piano the voice plays, out of a loudspeaker into the same microphone, 20 dB under the voice: it must not keep itself going
  const a5 = [57, 59, 61, 62, 64, 62, 61, 59, 57], s5 = kit.sing(a5.map(x => ({ m: x, d: .45, c: 'd' })), { seed: 3 }), L = new Float32Array(s5.pcm.length + sr * 3); L.set(s5.pcm);
  const q = V.player(sr, { mask: MAJOR(9) }), held = {}, out = []; let last = 0;
  for (let i = 0; i + 128 <= L.length; i += 128) q.push(L.subarray(i, i + 128), i / sr).forEach(e => {
    if (e.on != null) { out.push(e.on); const f = 440 * Math.pow(2, (e.on - 69) / 12), h = held[e.on] = { st: i + 480, y: [] }; for (let k = h.st; k < L.length; k++) { const t = (k - h.st) / sr; let y = 0; for (let n = 1; n < 6; n++) y += Math.sin(2 * Math.PI * f * n * t) / n / n; y *= .025 * (e.vel / 127) * Math.exp(-t * 1.2) * Math.min(1, t * 200); L[k] += y; h.y.push(y); } }
    if (e.off != null) { last = e.t; const h = held[e.off]; if (h) for (let k = i + 480; k < L.length && k - h.st < h.y.length; k++) if (k >= h.st) L[k] -= h.y[k - h.st] * (1 - Math.exp(-(k - i - 480) / sr * 14)); delete held[e.off]; }
  });
  ok(J(out) === J(a5) && last < s5.pcm.length / sr + .1, 'through loudspeakers: the same nine notes, and the last one ends with the voice: ' + J(out) + ' ' + last.toFixed(2) + ' of ' + (s5.pcm.length / sr).toFixed(2));

  console.log('# a microphone stream with holes in it');
  {
    // (Chrome plays exact zeros when its microphone buffer runs dry, and goes on where it was: nothing is lost, it comes later)
    const one = kit.sing([50, 52, 54, 55, 57].map((m, i) => ({ m, d: .8, c: 'dnml'[i % 4], vib: .15 })), { noise: .0005 }), r = [];
    for (const ms of [0, 3, 10, 20, 40]) { const d = kit.dice(ms + 1), b = [], gap = Math.round(ms * 48); let next = 48000 * .3; for (let i = 0; i < one.pcm.length; i++) { if (gap && i >= next) { for (let k = 0; k < gap; k++) b.push(0); next = i + 48000 * (.2 + d() * .4); } b.push(one.pcm[i]); } r.push(ons(hear({ sr: 48000, pcm: Float32Array.from(b) }, { mask: MAJOR(2) })).map(e => e.on).join(' ')); }
    ok(r.every(x => x === '50 52 54 55 57'), 'holes of 3 to 40 thousandths of a second strike no note again: ' + J(r));
    const mute = Float32Array.from(one.pcm.subarray(0, 48000 * .5)), dead = new Float32Array(48000); dead.set(mute); const e = hear({ sr: 48000, pcm: dead }, { mask: MAJOR(2) }), off = offs(e).slice(-1)[0];
    ok(ons(e).length === offs(e).length && off.t > .5 && off.t < .6, 'an input that goes dead ends the note: after ' + Math.round((off.t - .5) * 1000) + ' ms');
  }

  console.log('# any machine');
  const at = (rate, n) => { const s = kit.sing(a5.map(x => ({ m: x, d: .35, c: 'd' })), { sr: rate, seed: 4 }); return ons(hear(s, { mask: MAJOR(9) }, n)).map(e => e.on); };
  ok([44100, 48000, 96000].every(x => J(at(x)) === J(a5)), '44.1, 48 and 96 kHz: the same notes'); ok([64, 480, 4096].every(n => J(at(48000, n)) === J(a5)), 'pieces of 64, 480 and 4096 samples: the same notes');
  const z = V.player(sr, {}), w = kit.sing([{ m: 60, d: 1, v: 'a' }], {}); for (let i = 0; i < sr * .8; i += 128) z.push(w.pcm.subarray(i, i + 128), i / sr);
  ok(z.now === 60 && J(z.stop().filter(e => 'off' in e).map(e => e.off)) === J([60]) && z.now === null && !z.stop().length, 'stop: the note that sounds ends, once');
  let t0 = process.hrtime.bigint(), long = kit.sing(Array.from({ length: 20 }, (_, i) => ({ m: 50 + i % 8, d: .4, c: 'd' })), {}); const g0 = process.hrtime.bigint(); hear(long); t0 = Number(process.hrtime.bigint() - g0) / 1e6 / (long.pcm.length / sr * 1000);
  ok(t0 < .5, 'it takes a small part of the time the sound takes: ' + (t0 * 100).toFixed(1) + ' %');
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})();
