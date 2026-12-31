// Up-and-down practice runs (Theory.exerciseSeq 'updown'): for every scale,
// mode and pattern the top note plays ONCE, then the mirrored pattern walks
// back down in whole groups / pairs (never a cut-off first group), and the
// loop seam never repeats the bottom. Pure Node — no browser needed.
const fs = require('fs'), vm = require('vm'), env = require('./env');
const c = { window: {} }; vm.createContext(c);
vm.runInContext(fs.readFileSync(env.ROOT + '/js/theory.js', 'utf8'), c);
const T = c.window.Theory;
let fails = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.log('  FAIL', msg); } }

const PATS = ['scale', 'g3', 'g4', 'g5', 'g6', 'g7', 'i2', 'i3', 'i4', 'i5', 'i6', 'i8', 'ss0', 'ss5', 'f5'];
function unitOf(pat, n) {
  if (pat === 'f5' && n >= 5) return 9; // the five-finger exercise: a unit is one hand position
  const g = /^g(\d)$/.exec(pat), i = /^i(\d+)/.exec(pat);
  if (g && n >= +g[1]) return +g[1];
  if (i && n > +i[1] - 1) return 2;
  return 1;
}

// paths: Keys-style tonic-to-tonic octaves and the guitar boxes of every mode
const paths = [];
T.SCALE_ORDER.forEach(id => {
  const steps = T.SCALES[id].steps;
  [1, 2].forEach(oct => {
    const p = [];
    for (let o = 0; o < oct; o++) steps.forEach(s => p.push({ midi: 48 + o * 12 + s }));
    p.push({ midi: 48 + oct * 12 });
    paths.push({ name: id + ' keys ' + oct + ' oct', p });
  });
  for (let m = 1; m <= (steps.length === 7 ? 7 : 1); m++) {
    const gp = T.exercisePath({ rootPc: 7, scaleId: id, tuningId: 'standard', maxFret: 22, mode: m, pentBox: steps.length === 5 ? 1 : 0 });
    if (gp.length) paths.push({ name: id + ' guitar mode ' + m, p: gp });
  }
});

paths.forEach(({ name, p }) => PATS.forEach(pat => {
  const up = T.exerciseSeq(p, pat, 'up'), seq = T.exerciseSeq(p, pat, 'updown'), n = p.length;
  const u = unitOf(pat, n), tag = name + ' ' + pat;
  ok(seq.slice(0, up.length).join() === up.join(), tag + ': the way up is unchanged');
  const top = n - 1;
  ok(seq.filter(i => i === top).length === up.filter(i => i === top).length, tag + ': the top note plays once (' + seq.filter(i => i === top).length + 'x)');
  const down = seq.slice(up.length), mirror = up.slice().reverse();
  if (mirror.length > 2 * u) ok(down.join() === mirror.slice(u, mirror.length - u).join(), tag + ': the way down is the whole mirrored pattern');
  // (one five-finger position alone ends on the note it began with: that is the exercise, not a seam)
  ok(seq[seq.length - 1] !== seq[0] || seq.length === 1 || (pat === 'f5' && n === 5), tag + ': no doubled bottom at the loop seam');
}));

// the reported case: C major (Ionian), straight scale, 1 octave
const cMaj = [0, 2, 4, 5, 7, 9, 11, 12].map(s => ({ midi: 60 + s }));
const names = s => s.map(i => T.midiName(cMaj[i].midi)).join(' ');
ok(names(T.exerciseSeq(cMaj, 'scale', 'updown')) === 'C4 D4 E4 F4 G4 A4 B4 C5 B4 A4 G4 F4 E4 D4', 'C Ionian scale: ' + names(T.exerciseSeq(cMaj, 'scale', 'updown')));
ok(names(T.exerciseSeq(cMaj, 'g3', 'updown')).indexOf('A4 B4 C5 B4 A4 G4 A4 G4 F4') > 0, 'C Ionian groups of 3 turn on a full group: ' + names(T.exerciseSeq(cMaj, 'g3', 'updown')));
ok(names(T.exerciseSeq(cMaj, 'i3', 'updown')).indexOf('A4 C5 B4 G4 A4 F4') > 0, 'C Ionian 3rds turn on a full pair: ' + names(T.exerciseSeq(cMaj, 'i3', 'updown')));

// the five-finger exercise ('f5'): one hand position = five notes next to each other, up and back
// (1-2-3-4-5-4-3-2-1), then the same one note of the path higher
const two = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24].map(s => ({ midi: 48 + s }));
const posOf = seq => { const out = []; for (let i = 0; i < seq.length; i += 9) out.push(seq[i]); return out; };
const shapeOk = seq => seq.length % 9 === 0 && posOf(seq).every((p, c) => seq.slice(c * 9, c * 9 + 9).join() === [0, 1, 2, 3, 4, 3, 2, 1, 0].map(o => p + o).join());
const f5up = T.exerciseSeq(two.slice(0, 12), 'f5', 'up'), f5ud = T.exerciseSeq(two.slice(0, 12), 'f5', 'updown'), f5dn = T.exerciseSeq(two.slice(0, 12), 'f5', 'down');
ok(shapeOk(f5up) && posOf(f5up).join() === '0,1,2,3,4,5,6,7', 'f5 up, C major C3 to G4: eight hand positions, C to the C above, each 1-2-3-4-5-4-3-2-1: ' + posOf(f5up).join());
ok(two.slice(0, 5).map(n => T.midiName(n.midi)).join(' ') === 'C3 D3 E3 F3 G3' && f5up.slice(0, 9).map(i => T.midiName(two[i].midi)).join(' ') === 'C3 D3 E3 F3 G3 F3 E3 D3 C3' &&
  f5up.slice(9, 18).map(i => T.midiName(two[i].midi)).join(' ') === 'D3 E3 F3 G3 A3 G3 F3 E3 D3', 'f5: the C position, then the whole hand one step up (D E F G A)');
ok(shapeOk(f5ud) && posOf(f5ud).join() === '0,1,2,3,4,5,6,7,6,5,4,3,2,1', 'f5 up and down: up all eight positions and back, the top position once, home (C) only at the start of each round: ' + posOf(f5ud).join());
ok(shapeOk(f5dn) && posOf(f5dn).join() === '7,6,5,4,3,2,1,0', 'f5 down: the positions from the top, each still 1-2-3-4-5-4-3-2-1');
[1, 2, 4].forEach(n => { const s = T.exerciseSeq(two.slice(0, n + 4), 'f5', 'up'); ok(shapeOk(s) && posOf(s).length === n, 'f5 over ' + (n + 4) + ' notes = ' + n + ' position' + (n > 1 ? 's' : '')); });
ok(T.exerciseSeq(two.slice(0, 4), 'f5', 'up').join() === '0,1,2,3', 'f5 on fewer than five notes is a plain run');
ok(T.exerciseSeq(two, 'scale', 'updown').length === 28 && T.exerciseSeq(two, 'g3', 'up').length === 39, 'the other patterns are as they were (scale 28, groups of 3 39 on two octaves)');

console.log(fails ? fails + ' FAIL of ' + checks : '  PASS ' + checks + ' up-and-down checks');
process.exit(fails ? 1 : 0);
