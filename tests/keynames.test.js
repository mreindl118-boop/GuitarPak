// HOW A KEY IS NAMED (3.0.1, js/theory.js flatKey / keyNames): one rule for every page. The owner
// saw "Gb minor" for a song: a minor key was spelled like the MAJOR key on the same note. A key
// takes sharps or flats from its key signature (F# minor = A major's), and its own black keys
// take the letter of their place in the scale (D harmonic minor: Bb and C#). Pure Node.
const fs = require('fs'), path = require('path'), vm = require('vm');
global.window = global;
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../js/theory.js'), 'utf8'));
const T = global.Theory, SK = require('../js/songkey.js');
const errs = [], ok = (c, m) => { console.log((c ? '  PASS  ' : '  FAIL  ') + m); if (!c) errs.push(m); };

ok(T.keyShort(6, 'aeolian') === 'F# minor' && T.keyShort(6, 'major') === 'Gb major', 'the note six half steps up is F# as a minor key and Gb as a major key: ' + T.keyShort(6, 'aeolian') + ', ' + T.keyShort(6, 'major'));
const minors = []; for (let r = 0; r < 12; r++) minors.push(T.keyShort(r, 'aeolian').replace(' minor', ''));
ok(minors.join(' ') === 'C C# D Eb E F F# G G# A Bb B', 'the twelve minor keys: ' + minors.join(' '));
const majors = []; for (let r = 0; r < 12; r++) majors.push(T.keyShort(r, 'major').replace(' major', ''));
ok(majors.join(' ') === 'C Db D Eb E F Gb G Ab A Bb B', 'the twelve major keys, as before: ' + majors.join(' '));
ok(T.keyShort(6, 'minorPent') === 'F# minor pent' && T.keyShort(1, 'blues') === 'C# blues' && T.keyShort(10, 'minorPent') === 'Bb minor pent', 'pentatonic and blues scales go with the key around them');

const n = (r, id) => T.scaleInfo(r, id).names.join(' ');
ok(n(0, 'aeolian') === 'C D Eb F G Ab Bb' && n(7, 'aeolian') === 'G A Bb C D Eb F', 'C minor and G minor have flats (they showed D#, G#, A#): ' + n(0, 'aeolian') + ' | ' + n(7, 'aeolian'));
ok(n(2, 'harmonicMinor') === 'D E F G A Bb C#' && n(9, 'phrygDom') === 'A Bb C# D E F G' && n(7, 'melodicMinor') === 'G A Bb C D E F#', 'a raised step keeps its letter: ' + n(2, 'harmonicMinor') + ' | ' + n(9, 'phrygDom') + ' | ' + n(7, 'melodicMinor'));
ok(n(9, 'blues') === 'A C D Eb E G' && n(4, 'blues') === 'E G A Bb B D', 'the blues note is a flat five: ' + n(9, 'blues') + ' | ' + n(4, 'blues'));
ok(n(11, 'lydian').startsWith('B C# D#'), 'B is never spelled with flats: ' + n(11, 'lydian'));
ok(T.diatonic(6, 'aeolian', false).map(c => c.name).join(' ') === 'F#m G#° A Bm C#m D E', 'the chords of F# minor: ' + T.diatonic(6, 'aeolian', false).map(c => c.name).join(' '));
ok(T.diatonic(0, 'aeolian', false).map(c => c.name).join(' ') === 'Cm D° Eb Fm Gm Ab Bb', 'the chords of C minor: ' + T.diatonic(0, 'aeolian', false).map(c => c.name).join(' '));

// every seven-note scale on every root: seven letters, unless only a Cb / Fb / E# / B# could do it
const bad = [];
T.SCALE_ORDER.forEach(id => {
  const S = T.SCALES[id].steps; if (S.length !== 7) return;
  for (let r = 0; r < 12; r++) {
    const names = T.scaleInfo(r, id).names, at = 'CDEFGAB'.indexOf(names[0][0]);
    names.forEach((x, i) => { const L = 'CDEFGAB'[(at + i) % 7]; if (x.length === 2 && x[0] !== L) bad.push(names[0] + ' ' + id + ': ' + x + ' in the place of ' + L); });
  }
});
ok(bad.length === 0, 'every black key of a seven-note scale takes the letter of its place' + (bad.length ? ', not: ' + bad.slice(0, 4).join('; ') : ''));

// one rule: the Spotify key reader and the app write the same name for the same key
const M = { major: 'major', minor: 'aeolian', dorian: 'dorian', phrygian: 'phrygian', lydian: 'lydian', mixolydian: 'mixolydian' }, off = [];
Object.keys(M).forEach(m => { for (let pc = 0; pc < 12; pc++) { const a = SK.keyName({ pc, mode: m }).split(' ')[0], b = T.pcName(pc, T.keyNames(pc, M[m])); if (a !== b) off.push(a + ' / ' + b + ' ' + m); } });
ok(off.length === 0, 'the song key and the key chip write the same name for all 72 keys' + (off.length ? ' (not: ' + off.join(', ') + ')' : ''));

ok(T.pcName(3, true) === 'Eb' && T.pcName(3, false) === 'D#' && T.midiName(61, T.keyNames(2, 'harmonicMinor')) === 'C#4' && T.chordName(10, 'maj', T.keyNames(2, 'harmonicMinor')) === 'Bb', 'pcName, midiName and chordName take the key\'s names or a plain flat yes / no');
ok(T.keyNames(5, 'no such scale').join(' ') === T.keyNames(5, 'major').join(' ') && T.keyNames(-6, 'aeolian')[6] === 'F#', 'an unknown scale reads as major, any whole number is a root');
console.log(errs.length ? '\n' + errs.length + ' FAILED' : '\nall passed');
process.exit(errs.length ? 1 : 0);
