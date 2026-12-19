// THE CHORD LISTENER'S TUNING (js/chordtrack.js), pure Node, a few seconds.
//
// Why (2.7.2): the owner's Everybody Wants to Rule the World read "D# Gm G#" in its intro
// where the song plays D F#m G. A recording tuned about half way between two notes can be
// read as the notes above or the notes below; the listener learned the tuning as it played
// and could land on the wrong side. Now the side is never flipped by a small drift, and the
// song's key picks it (the reading with more of the sound on the key's notes).
//
//   C1  in tune, and tuned 30 / 45 / 48 / 52 cents sharp and 45 / 48 flat: D F#m G D F#m G
//       Em A Em A in a D major song reads exactly that, from the first chord
//   C2  52 cents sharp with no key: the old reading still has no key to lean on (no crash)
//   C3  a song with a chord outside the key (D Bb C D, D major, 52 cents sharp) still reads
//       Bb and C
const CT = require('../js/chordtrack.js');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function render(chords, cents, sr, dur) {
  let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out = new Float32Array(Math.round(chords.length * dur * sr));
  chords.forEach((notes, k) => {
    for (const m of notes) {
      const f0 = 440 * Math.pow(2, (m - 69 + cents / 100) / 12);
      for (let h = 1; h <= 5; h++) {
        const a = 0.3 / h, ph = R() * 6.28;
        for (let i = 0; i < dur * sr; i++) { const t = i / sr; out[k * dur * sr + i] += a * Math.sin(2 * Math.PI * f0 * h * t + ph) * Math.exp(-t * 0.4); }
      }
    }
  });
  for (let i = 0; i < out.length; i++) out[i] += (R() - 0.5) * 0.02;
  return out;
}
function listen(chords, cents, key) {
  const sr = 11025, tr = CT.create(); if (key) tr.setKey(key);
  const x = render(chords, cents, sr, 2), res = [];
  for (let i = 0; i < x.length; i += 2048) { const seg = x.subarray(i, i + 2048); res.push(...tr.feed(seg, sr, (i + seg.length) / sr)); }
  return res.map(e => NAMES[e.chord.root] + (e.chord.q === 'min' ? 'm' : e.chord.q === 'dim' ? 'dim' : '')).join(' ');
}
const D = [38, 50, 54, 57, 62], Fm = [42, 54, 57, 61, 66], G = [43, 55, 59, 62, 67], Em = [40, 52, 55, 59, 64], A = [45, 52, 57, 61, 64], Bb = [46, 53, 58, 62, 65], C = [36, 48, 52, 55, 60];
const RULE = [D, Fm, G, D, Fm, G, Em, A, Em, A], WANT = 'D F#m G D F#m G Em A Em A', KEY = { pc: 2, mode: 'major' };

console.log('# C1 the song key picks the side of a half-way tuning');
[0, 30, 45, 48, 52, -45, -48].forEach(c => { const got = listen(RULE, c, KEY); ok(got === WANT, (c > 0 ? '+' : '') + c + ' cents: ' + got); });
console.log('# C2 no key');
const nk = listen(RULE, 52, null); ok(nk.split(' ').length >= 8, 'no key: still reads chords (' + nk + ')');
console.log('# C3 chords outside the key stay');
const out = listen([D, Bb, C, D], 52, KEY); ok(out === 'D A# C D', 'D Bb C D at +52 cents: ' + out);

console.log(fails ? fails + ' FAILED' : 'ALL PASS');
process.exit(fails ? 1 : 0);
