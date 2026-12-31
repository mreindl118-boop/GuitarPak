// Keys page scale fingering (js/piano.js) vs the textbook fingerings of all
// 12 major keys, both hands, ascending. Pure Node — no browser needed.
const fs = require('fs'), env = require('./env');
const src = fs.readFileSync(env.ROOT + '/js/piano.js', 'utf8');
const Theory = { mod12: n => ((n % 12) + 12) % 12 };
let hand = 'right';
eval(src.slice(src.indexOf('  var BLACK_PC'), src.indexOf('  function fingerFor(')) +
  src.slice(src.indexOf('  function fingerGeneric('), src.indexOf('\n  }\n', src.indexOf('  function fingerGeneric(')) + 4));
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const STD = { C: ['12312345', '54321321'], G: ['12312345', '54321321'], D: ['12312345', '54321321'], A: ['12312345', '54321321'],
  E: ['12312345', '54321321'], B: ['12312345', '43214321'], 'F#': ['23412312', '43213214'], Db: ['23123412', '32143213'],
  Ab: ['34123123', '32143213'], Eb: ['31234123', '32143213'], Bb: ['41231234', '32143213'], F: ['12341234', '54321321'] };
let fails = 0;
const ok = (c, m) => { if (c) console.log('  PASS', m); else { fails++; console.log('  FAIL', m); } };
for (let r = 0; r < 12; r++) {
  const path = [0, 2, 4, 5, 7, 9, 11, 12].map(s => ({ midi: 60 + r + s }));
  hand = 'right'; const rh = fingering(path).join('');
  hand = 'left'; const lh = fingering(path).join('');
  ok(rh === STD[NAMES[r]][0] && lh === STD[NAMES[r]][1], NAMES[r] + ' major RH ' + rh + ' LH ' + lh);
}
// 2.5.7 "Both": the page asks for each hand BY NAME (fingering(path, 'left')), whatever the switch
// says; asked about no hand, Both answers for its right hand (the runner's path is the right hand's)
let named = 0;
for (let r = 0; r < 12; r++) {
  const path = [0, 2, 4, 5, 7, 9, 11, 12].map(s => ({ midi: 60 + r + s })), std = STD[NAMES[r]];
  for (const h of ['both', 'left', 'right']) {
    hand = h;
    if (fingering(path, 'right').join('') !== std[0] || fingering(path, 'left').join('') !== std[1]) named++;
  }
  hand = 'both';
  if (fingering(path).join('') !== std[0]) named++;
}
ok(named === 0, 'all 12 major keys: each hand asked by name gets its textbook fingering with the switch on Both, L hand or R hand; Both alone answers for the right hand (' + named + ' wrong)');
hand = 'both';
const penta = [0, 3, 5, 7, 10, 12].map(s => ({ midi: 57 + s }));
ok(fingering(penta, 'left').join('') === fingering(penta, 'right').slice().reverse().join('') && fingering(penta).join('') === fingering(penta, 'right').join(''),
  'a five-note scale: the left hand is the right hand mirrored, also by name: L ' + fingering(penta, 'left').join('') + ' R ' + fingering(penta, 'right').join(''));
// two octaves keep cycling the same groups (C major: 123 1234 123 1234 5)
hand = 'right';
const two = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24].map(s => ({ midi: 60 + s }));
ok(fingering(two).join('') === '123123412312345', 'C major RH, 2 octaves: ' + fingering(two).join(''));
hand = 'left';
ok(fingering(two).join('') === '543213214321321', 'C major LH, 2 octaves: ' + fingering(two).join(''));
// the thumb never lands on a black key in any 7-note scale/mode the app offers
const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10, 12], harm: [0, 2, 3, 5, 7, 8, 11, 12], mel: [0, 2, 3, 5, 7, 9, 11, 12], dorian: [0, 2, 3, 5, 7, 9, 10, 12] };
const BLACK = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
let thumbs = 0;
for (const k in SCALES) for (let r = 0; r < 12; r++) for (const h of ['right', 'left']) {
  hand = h;
  const path = SCALES[k].map(s => ({ midi: 60 + r + s })), f = fingering(path);
  f.forEach((x, i) => { if (x === 1 && BLACK[(r + SCALES[k][i]) % 12]) thumbs++; });
}
ok(thumbs === 0, 'no thumb on a black key in minor / harmonic / melodic / dorian, any root, either hand (' + thumbs + ')');
// the five-finger exercise: five keys next to each other are ONE hand position, a finger per key
// (right hand 1-2-3-4-5 from the bottom, left hand 5-4-3-2-1), in every position of the walk up
// the C major scale and in any other key; the thumb never crosses
const walk = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19].map(s => ({ midi: 48 + s }));
let five = 0, fiveSeen = [];
for (let p = 0; p + 5 <= walk.length; p++) {
  const pos = walk.slice(p, p + 5);
  hand = 'right'; const r = fingering(pos).join('');
  hand = 'left'; const l = fingering(pos).join('');
  hand = 'both'; const named = fingering(pos, 'right').join('') + '/' + fingering(pos, 'left').join('') + '/' + fingering(pos).join('');
  fiveSeen.push(r + '|' + l);
  if (r !== '12345' || l !== '54321' || named !== '12345/54321/12345') five++;
}
ok(five === 0 && fiveSeen.length === 8, 'five keys under one hand, all 8 positions from C up to the next C: right hand 12345, left hand 54321, also asked by name (' + five + ' wrong)');
let fiveAny = 0;
for (let r = 0; r < 12; r++) for (const steps of [[0, 2, 4, 5, 7], [0, 2, 3, 5, 7], [0, 1, 3, 5, 6]]) {
  const pos = steps.map(x => ({ midi: 60 + r + x }));
  if (fingering(pos, 'right').join('') !== '12345' || fingering(pos, 'left').join('') !== '54321') fiveAny++;
  if ([0, 1, 2, 3, 4].some(i => fingerGeneric(i, 5, 'right') !== i + 1 || fingerGeneric(i, 5, 'left') !== 5 - i)) fiveAny++;
}
ok(fiveAny === 0, 'the same in every key and with black keys under the hand (' + fiveAny + ' wrong)');
hand = 'right';
ok(fingering([0, 3, 5, 7, 10, 12].map(s => ({ midi: 57 + s }))).join('') === '123125' && fingering([0, 2, 4, 5, 7, 9, 11, 12].map(s => ({ midi: 60 + s }))).join('') === '12312345',
  'six notes (a pentatonic octave) and eight notes (a scale) keep their own fingering');
console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS');
process.exit(fails ? 1 : 0);
