// Pure Node: the Voice page's CRACKLE GUARD for Hear myself (js/sidetone-dsp.js,
// SLSidetone.smoother; the AudioWorklet 'sl-sidetone' runs the same code).
//
// Why (the owner, 2026-12-21: "why the mic is crackling with what my sidetone
// hears. smooth that out"): Chrome hands the voice from the input clock to the
// output clock through a small FIFO with no cushion. When it runs dry, it plays
// a block of EXACT ZEROS: a hard gap = a click, many = crackle. On his PC the
// blocks are the input's 10 ms (441 samples at 44.1 kHz).
//
//   S1  gaps of 441 zeros in a sung vowel are played over: no jump bigger than
//       the voice's own, no dip in level, each gap counted once, and the sound
//       away from the gaps is the input itself, LOOK samples late
//   S2  the same without the page's pitch: the guard reads the period itself
//   S3  a long dropout: the stand-in fades out (a real stop is not held forever)
//   S4  a start from nothing and a silent channel are no gaps to fill
//   S5  the side pick: left, right, both
//   S6  the block size does not change a sample (128 in the worklet, any here)
//   S7  stats() and reset()
//   S8  what is counted as a gap (the page says "smoothed N gaps"): a short run
//       cut into a sound; not digital silence after a sound, nor before any
const S = require('../js/sidetone-dsp.js');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }

const D = S.LOOK;
function vowel(n, sr, f0, amp) {
  const x = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const f = f0 * Math.pow(2, 0.3 / 12 * Math.sin(2 * Math.PI * 5.5 * i / sr));   // vibrato
    ph += 2 * Math.PI * f / sr;
    x[i] = amp * (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.25 * Math.sin(3 * ph));
  }
  return x;
}
function run(sm, L, R, block) {
  const n = L.length, out = new Float32Array(n);
  for (let b = 0; b < n; b += block) {
    const l = L.subarray(b, b + block), o = new Float32Array(l.length);
    sm.push(l, R ? R.subarray(b, b + block) : null, o);
    out.set(o, b);
  }
  return out;
}
function maxJump(a, from, to) { let m = 0; for (let i = from + 1; i < to; i++) m = Math.max(m, Math.abs(a[i] - a[i - 1])); return m; }
function minRms(a, from, to, w) {
  let m = Infinity;
  for (let i = from; i + w <= to; i += w >> 1) { let s = 0; for (let k = i; k < i + w; k++) s += a[k] * a[k]; m = Math.min(m, Math.sqrt(s / w)); }
  return m;
}
const rmsAt = (a, i, w) => { let s = 0; for (let k = i; k < i + w; k++) s += a[k] * a[k]; return Math.sqrt(s / w); };

console.log('# S1 gaps of 441 zeros in a sung vowel (44.1 kHz, the period known)');
{
  const sr = 44100, n = sr * 2, clean = vowel(n, sr, 220, 0.3), x = clean.slice(), gaps = [];
  for (let h = 3000; h < n - 2000; h += 7919) { gaps.push(h); x.fill(0, h, h + 441); }
  const sm = S.smoother({ sr, side: 'both' });
  sm.period(sr / 220);
  const out = run(sm, x, x, 128), st = sm.stats();
  const cj = maxJump(clean, 0, n), rj = maxJump(x, 0, n), oj = maxJump(out, D + 100, n);
  ok(rj > 0.3, 'the gaps are hard edges in the raw input (biggest jump ' + rj.toFixed(3) + ')');
  ok(oj <= cj * 1.3, 'smoothed: the biggest jump ' + oj.toFixed(3) + ' is the voice\'s own (' + cj.toFixed(3) + ')');
  const cr = minRms(clean, 2000, n - 2000, 44), rr = minRms(x, 2000, n - 2000, 44), or = minRms(out, 2000 + D, n - 2000, 44);
  ok(rr < 0.001 && or >= cr * 0.8, 'no dip in level: the quietest 1 ms is ' + or.toFixed(3) + ' (the voice ' + cr.toFixed(3) + ', the raw input ' + rr.toFixed(3) + ')');
  ok(st.holes === gaps.length, 'each gap counted once: ' + st.holes + ' of ' + gaps.length);
  let far = 0;
  for (let i = 1000; i < n - D; i++) {
    if (gaps.some(h => i > h - 200 && i < h + 441 + 200)) continue;
    far = Math.max(far, Math.abs(out[i + D] - x[i]));
  }
  ok(far === 0, 'away from the gaps the output IS the input, ' + D + ' samples late (largest difference ' + far + ')');
}

console.log('# S2 the same without the page\'s pitch: the period is read from the voice');
{
  const sr = 44100, n = sr, clean = vowel(n, sr, 196, 0.3), x = clean.slice();
  for (let h = 2500; h < n - 2000; h += 6007) x.fill(0, h, h + 441);
  const out = run(S.smoother({ sr }), x, null, 128);
  const cj = maxJump(clean, 0, n), oj = maxJump(out, D + 100, n), cr = minRms(clean, 2000, n - 2000, 44), or = minRms(out, 2000 + D, n - 2000, 44);
  ok(oj <= cj * 1.5, 'the biggest jump ' + oj.toFixed(3) + ' (the voice ' + cj.toFixed(3) + ')');
  ok(or >= cr * 0.8, 'the quietest 1 ms ' + or.toFixed(3) + ' (the voice ' + cr.toFixed(3) + ')');
  // noise (nothing repeats): a 10 ms loop, still no click
  const nz = new Float32Array(n); let s = 7;
  for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; nz[i] = (s / 2147483647 * 2 - 1) * 0.2; }
  const z = nz.slice(); for (let h = 2500; h < n - 2000; h += 6007) z.fill(0, h, h + 441);
  const sm = S.smoother({ sr }), oz = run(sm, z, null, 128);
  ok(maxJump(oz, D + 100, n) <= maxJump(nz, 0, n) * 1.1 && sm.stats().holes > 5, 'breath noise (no period): played over too, no jump beyond the noise\'s own');
}

console.log('# S3 a long dropout fades out');
{
  const sr = 48000, n = sr, x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = 0.2 * Math.sin(2 * Math.PI * 300 * i / sr);
  x.fill(0, 10000, 34000);   // half a second of digital silence
  const sm = S.smoother({ sr });
  sm.period(sr / 300);
  const out = run(sm, x, null, 128);
  ok(rmsAt(out, 10000 + D, 1200) > 0.1, 'the first 25 ms are played over (level ' + rmsAt(out, 10000 + D, 1200).toFixed(3) + ')');
  ok(rmsAt(out, 10000 + D + 2900, 480) < 0.001 && rmsAt(out, 20000, 480) === 0, 'after 60 ms it is silent, as the input is');
  const cj = 0.2 * 2 * Math.PI * 300 / sr, oj = maxJump(out, D + 1, n);
  ok(oj <= cj * 1.5, 'in and out without a click: biggest jump ' + oj.toFixed(3) + ' (the tone ' + cj.toFixed(3) + ')');
  ok(Math.abs(sm.stats().hideSec - 0.5) < 0.02, 'it says how long it stood in');
}

console.log('# S4 nothing to fill');
{
  const sr = 48000, y = new Float32Array(4800);
  for (let i = 2000; i < 4800; i++) y[i] = 0.2 * Math.sin(2 * Math.PI * 300 * i / sr);
  const o = run(S.smoother({ sr }), y, null, 128);
  ok(maxJump(o, 1, 4800) <= 0.2 * 2 * Math.PI * 300 / sr * 2 + 1e-9, 'a start from nothing comes in softly: biggest jump ' + maxJump(o, 1, 4800).toFixed(3));
  // one channel silent (an unused input): not a gap, the chosen side passes as it is
  const n = sr / 2, L = new Float32Array(n), R = vowel(n, sr, 262, 0.3);
  const sm = S.smoother({ sr, side: 'right' }), out = run(sm, L, R, 128);
  let d = 0; for (let i = 0; i < n - D; i++) d = Math.max(d, Math.abs(out[i + D] - R[i]));
  ok(sm.stats().holes === 0 && d === 0, 'a silent left input with the voice on the right: no gap, the voice as it is');
  // zero crossings and short zero runs are not gaps either
  const z = vowel(n, sr, 262, 0.3); z.fill(0, 5000, 5010);
  const sm2 = S.smoother({ sr }), o2 = run(sm2, z, null, 128);
  let d2 = 0; for (let i = 0; i < n - D; i++) d2 = Math.max(d2, Math.abs(o2[i + D] - z[i]));
  ok(sm2.stats().holes === 0 && d2 === 0, 'ten zeros in a row (under ' + S.ZMIN + ') are left alone');
}

console.log('# S5 the side pick');
{
  const sr = 48000, n = 4800, L = vowel(n, sr, 220, 0.3), R = vowel(n, sr, 330, 0.2);
  const pick = side => run(S.smoother({ sr, side }), L, R, 128);
  const same = (o, f) => { let d = 0; for (let i = 0; i < n - D; i++) d = Math.max(d, Math.abs(o[i + D] - f(i))); return d < 1e-7; };
  ok(same(pick('left'), i => L[i]), 'left = input 1');
  ok(same(pick('right'), i => R[i]), 'right = input 2');
  ok(same(pick('both'), i => (L[i] + R[i]) / 2), 'both = the two mixed');
  const sm = S.smoother({ sr, side: 'left' }), o = new Float32Array(n);
  sm.push(L.subarray(0, 2400), R.subarray(0, 2400), o.subarray(0, 2400));
  sm.side('right');
  sm.side('nonsense');
  sm.push(L.subarray(2400), R.subarray(2400), o.subarray(2400));
  ok(Math.abs(o[3000 + D] - R[3000]) < 1e-7, 'side() switches on the fly and ignores a wrong value');
}

console.log('# S6 the block size changes nothing');
{
  const sr = 44100, n = sr / 2, x = vowel(n, sr, 247, 0.3);
  for (let h = 1500; h < n - 1000; h += 5003) x.fill(0, h, h + 441);
  const a = run(S.smoother({ sr }), x, null, 128), b = run(S.smoother({ sr }), x, null, 441), c = run(S.smoother({ sr }), x, null, 37);
  let d = 0; for (let i = 0; i < n; i++) d = Math.max(d, Math.abs(a[i] - b[i]), Math.abs(a[i] - c[i]));
  ok(d === 0, 'blocks of 128, 441 and 37 give the same samples');
}

console.log('# S7 stats and reset');
{
  const sr = 48000, sm = S.smoother({ sr }), x = vowel(4800, sr, 220, 0.4);
  run(sm, x, null, 128);
  const a = sm.stats(), b = sm.stats();
  ok(a.peak > 0.5 && b.peak === 0 && a.blocks === 38, 'peak since the last look (' + a.peak.toFixed(2) + ', then 0), blocks counted (' + a.blocks + ')');
  x.fill(0, 1000, 1441);
  run(sm, x, null, 128);
  ok(sm.stats().holes === 1, 'a gap after it is counted');
  sm.reset();
  const o = new Float32Array(256); sm.push(new Float32Array(256).fill(0.1), null, o);
  const r = sm.stats();
  ok(r.holes === 0 && r.blocks === 1 && o[D - 1] === 0 && Math.abs(o[D] - 0.1) < 1e-7, 'reset() starts again from nothing');
}

console.log('# S8 what counts as a gap');
{
  const sr = 48000, n = sr, count = x => { const sm = S.smoother({ sr }); run(sm, x, null, 128); return sm.stats().holes; };
  const a = vowel(n, sr, 220, 0.3); a.fill(0, 4000, 4480);
  ok(count(a) === 1, 'one empty 10 ms block in a sound: 1 gap');
  const b = vowel(n, sr, 220, 0.3); b.fill(0, 4000, 4960);
  ok(count(b) === 1, 'two blocks in a row: still 1 gap');
  const c = vowel(n, sr, 220, 0.3); c.fill(0, 20000);
  ok(count(c) === 0, 'the sound stops and the input goes digitally silent: no gap');
  const d = vowel(n, sr, 220, 0.3); d.fill(0, 0, 9000);
  ok(count(d) === 0, 'silence before the first sound: no gap');
  const e = vowel(n, sr, 220, 0.0004); e.fill(0, 4000, 4480);
  ok(count(e) === 0, 'a block lost in near silence (under -60 dBFS): not counted (nothing to hear)');
}

console.log(fails ? fails + ' FAILED' : 'ALL PASS');
process.exit(fails ? 1 : 0);
