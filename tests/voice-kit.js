// A singer made of numbers, for the suites that listen (voicenotes): the cords (an open-quotient pulse with jitter, shimmer
// and breath), the mouth (five resonances per vowel), consonants, slides, scoops, vibrato and a room. No recording of a
// real person is in this repo, and this voice is the same on every machine: the dice are seeded.
//   sing([{m: 60, d: .5, v: 'a', c: 't', g: 0, scoop: -2, slide: .08, vib: .4}, {rest: .3}, ...], {sr, seed, noise}) ->
//   {pcm (Float32Array), sr, notes: [{m, t0, t1, c}]}   t0 = when the note is there: the voice starts, or a legato change is
//   half way between the two notes.
'use strict';
const VOWELS = { // F1..F5 (Hz)
  a: [730, 1090, 2440, 3400, 4500], o: [500, 850, 2500, 3400, 4500], u: [310, 800, 2250, 3300, 4400], i: [290, 2250, 2950, 3500, 4600], e: [500, 1800, 2500, 3500, 4600],
  m: [250, 1050, 2200, 3100, 4300], n: [270, 1500, 2400, 3200, 4300], l: [340, 1150, 2700, 3400, 4500]
};
const BW = [80, 95, 130, 200, 260];
function dice(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
function sing(score, opts) {
  opts = opts || {};
  const sr = opts.sr || 48000, rnd = dice(opts.seed || 7), gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.2;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12), lead = opts.lead == null ? .25 : opts.lead;
  // 1. the plan: for each moment the pitch wanted, how loud the voice and the breath are, the mouth
  const len = score.reduce((a, n) => a + (n.rest || n.d), 0) + lead + .3, N = Math.round(len * sr), K = Math.ceil(len * 1000);   // K: one line a millisecond
  const pitch = new Float32Array(K).fill(NaN), voice = new Float32Array(K), air = new Float32Array(K), burst = new Float32Array(K), mouth = new Array(K).fill(null), notes = [];
  let t = lead, prev = null;
  score.forEach(n => {
    if (n.rest) { t += n.rest; prev = null; return; }
    const off = (n.off == null ? gauss() * (opts.sloppy == null ? 12 : opts.sloppy) : n.off) / 100, c = n.c || '', g = Math.pow(10, (n.g || 0) / 20), v = VOWELS[n.v || 'a'];
    const closed = c === 't' ? .055 : c === 'd' ? .04 : c === 's' ? .1 : c === 'h' ? .05 : 0, vot = c === 't' ? .03 : c === 'd' ? .004 : 0, on = t + closed + vot, end = t + n.d;
    const atk = n.atk || (c === 't' || c === 'd' ? .012 : .035), legato = prev && !closed;
    const from = legato ? prev.m + prev.off : n.scoop ? n.m + off + n.scoop : n.m + off, slide = n.slide || (legato ? .08 : n.scoop ? .12 : .001), mid = legato ? t : on + slide / 2;
    for (let k = Math.max(0, Math.floor((legato ? t - slide : t) * 1000)); k < Math.min(K, Math.round(end * 1000)); k++) {
      const s = k / 1000, x = (s - mid) / slide, w = 1 / (1 + Math.exp(-6 * x)), inn = s - on;
      const vibOn = n.vib ? Math.min(1, Math.max(0, (inn - .22) / .15)) : 0;
      pitch[k] = from + (n.m + off - from) * w + vibOn * (n.vib || 0) * Math.sin(2 * Math.PI * (5.4 + .3 * Math.sin(s * 1.7)) * s);
      if (s < t) continue;
      if (c === 't' && s >= t + closed && s < t + closed + .012) burst[k] = .5 * g;
      if (c === 'd' && s >= t + closed - .003 && s < t + closed + .005) burst[k] = .2 * g;
      if (c === 's' && s < on) burst[k] = .22 * g;
      if (c === 'h' && s < on) air[k] = .5 * g;
      if (c === 't' && s >= t + closed && s < on) air[k] = .35 * g;
      if (c === 'd' && s < on) voice[k] = .05 * g;
      const nasal = (c === 'n' || c === 'm' || c === 'l') && s < t + .06;
      if (s >= on) voice[k] = g * (nasal ? (c === 'l' ? .55 : .38) : 1) * Math.min(1, legato ? 1 : inn / atk) * Math.min(1, (end - s) / .03 + (n.tie ? 1 : 0));
      if (s >= on) air[k] = Math.max(air[k], (opts.breath == null ? .03 : opts.breath) * voice[k]);
      mouth[k] = nasal ? VOWELS[c] : v;
    }
    notes.push({ m: n.m, t0: legato ? t : on, t1: end, c: c, g: n.g || 0 });
    t = end; prev = { m: n.m, off: off };
  });
  // 2. the sound: pulses through the mouth
  const pcm = new Float32Array(N), y1 = new Float64Array(5), y2 = new Float64Array(5), F = VOWELS.a.slice(); let ph = 0, jit = 1, shim = 1, tilt = 0, hp = 0, hpx = 0, lastBreath = 0;
  const A = new Float64Array(5), B = new Float64Array(5), C = new Float64Array(5), room = opts.noise == null ? .0012 : opts.noise; let pink = 0, vs = 0, as = 0, bs = 0;
  for (let i = 0; i < N; i++) {
    const k = Math.min(K - 1, Math.floor(i * 1000 / sr)), p = pitch[k], f0 = isFinite(p) ? hz(p) : 120;
    if (i % 32 === 0) {
      const m = mouth[k]; if (m) for (let j = 0; j < 5; j++) F[j] += (m[j] - F[j]) * .045;
      for (let j = 0; j < 5; j++) { const r = Math.exp(-Math.PI * BW[j] / sr); C[j] = -r * r; B[j] = 2 * r * Math.cos(2 * Math.PI * Math.min(F[j], sr * .45) / sr); A[j] = 1 - B[j] - C[j]; }
    }
    vs += (voice[k] - vs) * .01; as += (air[k] - as) * .01; bs += (burst[k] - bs) * .05;
    ph += f0 * jit / sr; if (ph >= 1) { ph -= 1; jit = 1 + gauss() * .004; shim = 1 + gauss() * .03; }
    const oq = .62, u = ph < oq ? ph / oq : 0, pulse = ph < oq ? (2 * u - 3 * u * u) : 0;            // the flow's slope: soft opening, sharp closing
    const white = rnd() * 2 - 1, src0 = pulse * vs * shim; tilt += (src0 - tilt) * .55;
    let x = tilt + white * as * (.5 + .5 * (ph < oq ? 1 : 0));
    for (let j = 0; j < 5; j++) { const o = A[j] * x + B[j] * y1[j] + C[j] * y2[j]; y2[j] = y1[j]; y1[j] = o; x = o; }
    lastBreath += (white - lastBreath) * .35; const hiss = white - lastBreath; pink += (white - pink) * .02;
    x = x * .55 + hiss * bs * .35; hp = .995 * (hp + x - hpx); hpx = x; pcm[i] = hp + (pink * 3 + white * .3) * room;
  }
  // as loud as a close mic: the loudest note peaks at opts.peak
  let top = 0; for (let i = 0; i < N; i++) top = Math.max(top, Math.abs(pcm[i])); const q = (opts.peak || .35) / (top || 1); if (!opts.raw) for (let i = 0; i < N; i++) pcm[i] *= q;
  return { pcm: pcm, sr: sr, notes: notes };
}
// a WAV both sides of Chrome's fake microphone can read
function wav(pcm, sr) {
  const n = pcm.length, b = Buffer.alloc(44 + n * 4); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const v = Math.round(Math.max(-1, Math.min(1, pcm[i])) * 32767); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4); }
  return b;
}
module.exports = { sing: sing, wav: wav, VOWELS: VOWELS, dice: dice };
