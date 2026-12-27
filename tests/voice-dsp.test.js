// Pure Node: the Voice page's engines on synthetic voices (harmonic tones
// with vibrato, jitter, shimmer and breath noise).
//   js/pitch-detector.js candidates() — same pick as detect(), sub-octaves listed
//   js/voice-dsp.js tracker()  — octave slips and dropouts smoothed, real leaps followed
//   js/voice-dsp.js tone()     — clear vs breathy (cepstral peak), soft / pressed (H1-H2), ring, color
//   js/voice-tune.js           — snap to the key with hysteresis, speed, amount, keep vibrato,
//                                the shifter's delay, a whole take tuned
const P = require('../js/pitch-detector.js');
const D = require('../js/voice-dsp.js');
const T = require('../js/voice-tune.js');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }

const sr = 48000;
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
// a voice: fn(t) -> midi (float); harmonics 1/h^tilt; vibrato cents; jitter, shimmer per cycle; noise at snr dB
function voice(fn, secs, o) {
  o = Object.assign({ tilt: 1.3, vib: 0, jit: 0, shim: 0, snr: 40, h1: 1, ring: 1, seed: 3 }, o || {});
  let s = o.seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 * 2 - 1; };
  const n = Math.round(sr * secs), x = new Float32Array(n), clean = new Float32Array(n);
  let ph = 0, cyc = 0, jf = 1, sa = 1, p = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, f = hz(fn(t)) * jf * Math.pow(2, o.vib / 1200 * Math.sin(2 * Math.PI * 5.5 * t));
    ph += 2 * Math.PI * f / sr;
    const c = Math.floor(ph / (2 * Math.PI));
    if (c !== cyc) { cyc = c; jf = 1 + o.jit * rnd(); sa = 1 + o.shim * rnd(); }
    let v = 0;
    for (let h = 1; h <= 30; h++) {
      const fh = f * h;
      if (fh > sr / 2.2) break;
      let a = Math.pow(h, -o.tilt);
      if (h === 1) a *= o.h1;
      if (fh > 2000 && fh < 4000) a *= o.ring;
      v += a * Math.sin(h * ph);
    }
    clean[i] = 0.2 * v * sa; p += clean[i] * clean[i];
  }
  const na = Math.sqrt(p / n / Math.pow(10, o.snr / 10)) * Math.sqrt(3);
  for (let i = 0; i < n; i++) x[i] = clean[i] + na * rnd();
  return x;
}
// the page's pipeline: 2048-sample window, 512 hop, candidates -> tracker
function track(x, gate) {
  const tr = D.tracker({ gate: gate == null ? 0.004 : gate }), out = [];
  for (let e = 2048; e <= x.length; e += 512) {
    const w = x.subarray(e - 2048, e);
    const c = P.candidates(w, sr, { minFrequency: 65, maxFrequency: 1100, noiseFloor: 0.004 });
    let rms = 0;
    for (let i = 2048 - 512; i < 2048; i++) rms += w[i] * w[i];
    const r = tr.push({ t: (e - 1024) / sr, rms: Math.sqrt(rms / 512), cands: c ? c.list : [] });
    if (r) out.push(r);
  }
  return out.concat(tr.flush());
}
const avg = (fr, a, b) => { const v = fr.filter(f => f.t >= a && f.t <= b && isFinite(f.midi)).map(f => f.midi); return v.length ? v.reduce((s, m) => s + m, 0) / v.length : NaN; };
function toneOf(x, f0) {
  const L = [];
  for (let o = 0; o + 4096 <= x.length; o += 2048) L.push(D.tone(x.subarray(o, o + 4096), sr, f0));
  return D.summary(L);
}

console.log('# candidates');
{
  const x = voice(() => 57, 0.1);
  const w = x.subarray(0, 2048), d = P.detect(w, sr, { minFrequency: 65, maxFrequency: 1100 }), c = P.candidates(w, sr, { minFrequency: 65, maxFrequency: 1100 });
  const pick = c.list.filter(q => q.pick);
  ok(pick.length === 1 && Math.abs(pick[0].frequency - d.frequency) < 1e-9, 'the picked candidate is detect()\'s answer: ' + d.frequency.toFixed(1) + ' Hz');
  ok(c.list.some(q => Math.abs(q.midiFloat - (d.midiFloat - 12)) < 0.1), 'the sub-octave is listed too (for the tracker to weigh)');
  ok(c.list.every((q, i) => i === 0 || q.frequency < c.list[i - 1].frequency), 'listed highest pitch first');
  ok(P.candidates(new Float32Array(2048), sr) === null, 'silence: null');
}

console.log('# tracker');
{
  const tr = D.tracker(), out = [];
  for (let i = 0; i < 40; i++) {
    let c = [{ midiFloat: 57, clarity: 0.97, pick: true }, { midiFloat: 45, clarity: 0.9 }];
    if (i === 10) c = [{ midiFloat: 69, clarity: 0.96, pick: true }, { midiFloat: 57, clarity: 0.95 }]; // one-frame octave slip
    if (i === 30) c = [{ midiFloat: 57, clarity: 0.98, pick: true }, { midiFloat: 45, clarity: 0.99 }]; // a sub-octave a hair stronger
    const r = tr.push({ t: i, rms: 0.05, cands: c });
    if (r) out.push(r);
  }
  out.push(...tr.flush());
  ok(out.length === 40 && out.every(f => Math.round(f.midi) === 57), 'a one-frame octave slip and an equal sub-octave are ignored');
  const t2 = D.tracker(), o2 = [];
  for (let i = 0; i < 30; i++) { const m = i < 15 ? 57 : 69, r = t2.push({ t: i, rms: 0.05, cands: [{ midiFloat: m, clarity: 0.97, pick: true }, { midiFloat: m - 12, clarity: 0.85 }] }); if (r) o2.push(r); }
  o2.push(...t2.flush());
  ok(o2.slice(16).every(f => Math.round(f.midi) === 69) && o2.slice(0, 15).every(f => Math.round(f.midi) === 57), 'a real octave leap is followed at once');
  const t3 = D.tracker(), o3 = [];
  for (let i = 0; i < 12; i++) { const r = t3.push({ t: i, rms: i >= 5 && i < 8 ? 0.0005 : 0.05, cands: i >= 5 && i < 8 ? [] : [{ midiFloat: 60, clarity: 0.97, pick: true }] }); if (r) o3.push(r); }
  o3.push(...t3.flush());
  ok(o3.slice(5, 8).every(f => isNaN(f.midi)) && isFinite(o3[4].midi) && isFinite(o3[8].midi), 'a real gap (quiet, no period) is unvoiced; the note comes back after it');
  const t4 = D.tracker({ lag: 3 });
  ok(t4.push({ t: 0, rms: 0.05, cands: [] }) === null && t4.lag === 3, 'decides LAG frames late');
  // a sung line through the whole pipeline: A3 -> C#4 -> E4, the tracker follows
  const x = voice(t => t < 0.6 ? 57.1 : t < 1.2 ? 61 : 64, 1.8, { vib: 30, jit: 0.005, shim: 0.03, snr: 25 });
  const fr = track(x);
  ok(Math.abs(avg(fr, 0.15, 0.5) - 57.1) < 0.05 && Math.abs(avg(fr, 0.75, 1.1) - 61) < 0.05 && Math.abs(avg(fr, 1.35, 1.7) - 64) < 0.05, 'a sung A3 / C#4 / E4 line read through the pipeline');
  const holes = fr.filter(f => f.t > 0.1 && f.t < 1.75 && !isFinite(f.midi)).length;
  ok(holes <= 4, 'no holes inside the notes (' + holes + ' unvoiced frames, at the two jumps)');
}

console.log('# tone');
{
  const clean = toneOf(voice(() => 57, 1.5, { vib: 40, jit: 0.005, shim: 0.03, snr: 25 }), 220);
  const airy = toneOf(voice(() => 57, 1.5, { vib: 40, jit: 0.005, shim: 0.03, snr: 12 }), 220);
  const breathy = toneOf(voice(() => 57, 1.5, { vib: 40, jit: 0.01, shim: 0.05, snr: 4 }), 220);
  ok(clean.cpp > airy.cpp && airy.cpp > breathy.cpp, 'cepstral peak falls with breath noise: ' + [clean, airy, breathy].map(s => s.cpp.toFixed(1)).join(' > ') + ' dB');
  const W = [clean, airy, breathy].map(D.words);
  ok(W[0].clear === 'Clear' && W[2].clear === 'Breathy', 'words: ' + W.map(w => w.clear).join(' / '));
  ok(/Hum on "ng"/.test(W[2].tip) && !W[2].ring, 'a breathy voice gets the breath tip, and no ring reading (noise fakes ring)');
  const low = toneOf(voice(() => 45, 1.5, { vib: 40, jit: 0.005, shim: 0.03, snr: 25 }), 110);
  ok(D.words(low).clear === 'Clear', 'a clean low voice (A2) still reads Clear: ' + low.cpp.toFixed(1) + ' dB');
  const soft = toneOf(voice(() => 57, 1, { h1: 5 }), 220), pressed = toneOf(voice(() => 57, 1, { tilt: 0.4, h1: 0.6 }), 220);
  ok(soft.h1h2 > 14 && D.words(soft).closure === 'Soft', 'a strong first harmonic = Soft (H1-H2 ' + soft.h1h2.toFixed(1) + ' dB)');
  ok(pressed.h1h2 < 0 && D.words(pressed).closure === 'Pressed' && /squeezed/.test(D.words(pressed).tip), 'a weak first harmonic = Pressed (H1-H2 ' + pressed.h1h2.toFixed(1) + ' dB) + its tip');
  const ring = toneOf(voice(() => 57, 1, { ring: 6 }), 220);
  ok(ring.ring > clean.ring + 10 && D.words(ring).ring === 'Strong ring', 'energy at 2-4 kHz = ring: ' + ring.ring.toFixed(1) + ' vs ' + clean.ring.toFixed(1) + ' dB');
  ok(D.tone(new Float32Array(4096), sr, 220) === null && D.summary([null, null]) === null, 'silence / too little: null, never invented');
}

console.log('# auto-tune: snapping');
{
  const A = T.allowed(9, [0, 2, 4, 5, 7, 9, 11]); // A major
  ok(A.filter(Boolean).length === 7 && A[1] && !A[0] && A[8], 'A major allows C# and G#, not C');
  ok(T.snap(60.4, A, null) === 61 && T.snap(59.6, A, null) === 59, 'C4 +40 -> C#4 (C is not in A major); B3 +60 -> B3');
  ok(T.snap(58.1, A, 57) === 57 && T.snap(58.1, A, null) === 59 && T.snap(58.3, A, 57) === 59, 'hysteresis: stays on A3 a little past half-way to B3, then moves on');
  ok(T.allowed(0, null).every(Boolean) && T.snap(60.4, T.allowed(0, null), null) === 60, 'all 12 notes: nearest semitone');
  const p0 = T.planner({ mask: A, speed: 0 }), r0 = p0.step(57.3, 0.01);
  ok(Math.abs(r0.corr + 0.3) < 1e-9 && r0.target === 57, 'speed 0: the whole correction at once (-30 c to A3)');
  const p1 = T.planner({ mask: A, speed: 300 }), r1 = p1.step(57.3, 0.01);
  ok(Math.abs(r1.corr) < 0.05, 'speed 300 ms: eases in (' + Math.round(r1.corr * 100) + ' c after 10 ms)');
  let rr; for (let i = 0; i < 40; i++) rr = p1.step(57.3, 0.01);
  ok(Math.abs(rr.corr + 0.3) < 0.02, 'and gets there within the speed (' + Math.round(rr.corr * 100) + ' c after 400 ms)');
  const ph = T.planner({ mask: A, speed: 0, amount: 0.5 });
  ok(Math.abs(ph.step(57.3, 0.01).corr + 0.15) < 1e-9, 'amount 50 %: half the way');
  const pu = T.planner({ mask: A, speed: 0 }); pu.step(57.3, 0.01);
  ok(Math.abs(pu.step(NaN, 0.2).corr) < 0.01, 'no pitch (a breath): the correction lets go');
}

console.log('# auto-tune: a take');
{
  const A = T.allowed(9, [0, 2, 4, 5, 7, 9, 11]);
  // sung A3 +40 c, C#4 -35 c, D4 +45 c
  const x = voice(t => t < 1 ? 57.4 : t < 2 ? 60.65 : 62.45, 3, { snr: 35 });
  const fr = track(x);
  for (const speed of [0, 50]) {
    const out = T.render(x, sr, fr, { mask: A, speed: speed, amount: 1 });
    const f2 = track(out.pcm);
    const a = avg(f2, 0.3, 0.8), b = avg(f2, 1.3, 1.8), c = avg(f2, 2.3, 2.8);
    ok(out.pcm.length === x.length && Math.abs(a - 57) < 0.04 && Math.abs(b - 61) < 0.04 && Math.abs(c - 62) < 0.04,
      'speed ' + speed + ' ms: +40 / -35 / +45 c sung -> ' + [a, b, c].map(v => v.toFixed(2)).join(' / ') + ' (A3, C#4, D4)');
  }
  const half = T.render(x, sr, fr, { mask: A, speed: 0, amount: 0.5 });
  ok(Math.abs(avg(track(half.pcm), 0.3, 0.8) - 57.2) < 0.04, 'amount 50 %: A3 +40 c -> +20 c');
  const ch = T.render(x, sr, fr, { mask: T.allowed(0, null), speed: 0 });
  ok(Math.abs(avg(track(ch.pcm), 1.3, 1.8) - 61) < 0.04, 'all 12 notes: C#4 -35 c -> C#4');
  // the tuned take lines up with the original (the shifter's delay taken out)
  let best = 0, bestLag = 0;
  const seg = (arr, o) => arr.subarray(sr + o, sr + o + 4096);
  for (let lag = -400; lag <= 400; lag += 4) {
    const s1 = seg(x, 0), s2 = seg(half.pcm, lag);
    let num = 0, d1 = 0, d2 = 0;
    for (let i = 0; i < 4096; i++) { num += s1[i] * s2[i]; d1 += s1[i] * s1[i]; d2 += s2[i] * s2[i]; }
    const r = num / Math.sqrt(d1 * d2);
    if (r > best) { best = r; bestLag = lag; }
  }
  ok(Math.abs(bestLag) <= 240, 'tuned take is in time with the original (within ' + (Math.abs(bestLag) / 48).toFixed(1) + ' ms)');
  // keep vibrato
  const xv = voice(() => 57.3, 2, { vib: 60, snr: 35 }), fv = track(xv);
  const sd = arr => { const m = arr.reduce((s, v) => s + v, 0) / arr.length; return Math.sqrt(arr.reduce((s, v) => s + (v - m) * (v - m), 0) / arr.length) * 100; };
  const keep = track(T.render(xv, sr, fv, { mask: A, speed: 0, keepVibrato: true }).pcm).filter(f => f.t > 0.3 && f.t < 1.7).map(f => f.midi);
  const flat = track(T.render(xv, sr, fv, { mask: A, speed: 0, keepVibrato: false }).pcm).filter(f => f.t > 0.3 && f.t < 1.7).map(f => f.midi);
  ok(sd(keep) > 30 && Math.abs(keep.reduce((s, v) => s + v, 0) / keep.length - 57) < 0.05, 'keep vibrato: centred on A3, the wobble stays (±' + Math.round(sd(keep)) + ' c)');
  ok(sd(flat) < 12, 'vibrato off: flattened to the note (±' + Math.round(sd(flat)) + ' c)');
  // breaths pass through
  const nz = voice(() => 57, 0.5, { snr: -60, seed: 11 }), tn = T.render(nz, sr, track(nz), { mask: A, speed: 0 }).pcm;
  let num = 0, d1 = 0, d2 = 0;
  for (let i = 2000; i < nz.length - 2000; i++) { num += nz[i] * tn[i]; d1 += nz[i] * nz[i]; d2 += tn[i] * tn[i]; }
  ok(num / Math.sqrt(d1 * d2) > 0.95, 'noise with no pitch passes through untouched (r = ' + (num / Math.sqrt(d1 * d2)).toFixed(3) + ')');
  const sh = T.shifter(sr);
  const blk = new Float32Array(128), o = new Float32Array(128);
  for (let i = 0; i < 40; i++) sh.process(blk, o, 1.03, 1.03, sr / 220);
  ok(sh.latency() / sr < 0.03, 'live delay at A3: ' + (sh.latency() / sr * 1000).toFixed(1) + ' ms');

  // 2.8.9 the live head: as close behind the voice as it can be, never ahead of it
  const live = (x, r, P) => {
    const s = T.shifter(sr, { live: true }), y = new Float32Array(x.length), lat = [];
    for (let i = 0; i + 128 <= x.length; i += 128) { s.process(x.subarray(i, i + 128), y.subarray(i, i + 128), r, r, P); lat.push(s.latency() / sr * 1000); }
    return { y, lat };
  };
  const f0 = 150, P = sr / f0, N = sr * 2;
  const tone = Float32Array.from({ length: N }, (_, i) => 0.4 * Math.sin(2 * Math.PI * i / P) + 0.2 * Math.sin(4 * Math.PI * i / P + 1));
  const step = a => { let m = 0; for (let i = 3000; i < a.length - 200; i++) m = Math.max(m, Math.abs(a[i] - a[i - 1])); return m; };
  [1.03, 0.97, 1.12, 0.89].forEach(r => {
    const L = live(tone, r, P), mean = L.lat.reduce((a, b) => a + b, 0) / L.lat.length, top = Math.max(...L.lat);
    let up = 0, a = -1, b = -1;   // the pitch, by rising zero crossings of the fundamental
    let lp = 0, was = 0;
    for (let i = 0; i < N - 200; i++) { lp += (L.y[i] - lp) * 0.02; if (i > 4000 && was < 0 && lp >= 0) { if (a < 0) a = i; else up++; b = i; } was = lp; }
    const cents = 1200 * Math.log2(up * sr / (b - a) / f0), want = 1200 * Math.log2(r);
    ok(Math.abs(cents - want) < 6, 'live ' + (r > 1 ? 'up' : 'down') + ' ' + Math.round(Math.abs(want)) + ' c: lands within ' + Math.abs(cents - want).toFixed(1) + ' c');
    ok(Math.min(...L.lat) * sr / 1000 >= 3 && top < 12 && mean < 7, '  its delay: ' + mean.toFixed(1) + ' ms on average, ' + top.toFixed(1) + ' at most (150 Hz)');
    ok(step(L.y) < step(tone) * 1.35, '  no clicks (biggest step ' + step(L.y).toFixed(3) + ', the voice itself ' + step(tone).toFixed(3) + ')');
  });
  const gap = new Float32Array(N); gap.set(tone.subarray(0, sr)); // one second of voice, then silence
  const G = live(gap, 0.97, P);
  ok(G.lat[G.lat.length - 1] < 1.5, 'a quiet moment brings the head back to the front: ' + G.lat[G.lat.length - 1].toFixed(2) + ' ms');
}

console.log('# a take with a key change: tuned in the key of each moment (2.6.3)');
{
  const Dm = T.allowed(2, [0, 2, 4, 5, 7, 9, 11]), Eb = T.allowed(3, [0, 2, 4, 5, 7, 9, 11]);
  const fr = []; for (let i = 0; i < 200; i++) fr.push({ t: i * 0.01, midi: 66.1 });   // F#4 +10 c for 2 s
  const one = T.plan(fr, { mask: Dm, speed: 0 }), two = T.plan(fr, { mask: Dm, keys: [{ t: 0, mask: Dm }, { t: 1, mask: Eb }], speed: 0 });
  ok(one.every(p => p.target === 66), 'one key (D major): F#4 all the way');
  const a = two.filter(p => p.t < 1), b = two.filter(p => p.t >= 1.02);
  ok(a.every(p => p.target === 66) && b.every(p => p.target === 65 || p.target === 67) && b.every(p => p.target === b[0].target), 'D major, then E-flat major from 1 s: F#4, then ' + (b[0] && b[0].target === 65 ? 'F4' : 'G4'));
  ok(T.plan(fr, { mask: Dm, keys: [{ t: 0, mask: Eb }], speed: 0 }).every(p => p.target !== 66), 'keys wins over mask');
}

console.log(fails ? fails + ' FAILED' : 'ALL PASS');
process.exit(fails ? 1 : 0);
