/* GuitarLab music-theory core. Exposed as window.Theory. No dependencies, no DOM.
 *
 * API summary (everything a module may rely on):
 *   Theory.FLAT_KEYS                        Set of pitch classes conventionally spelled flat (as MAJOR keys)
 *   Theory.keyNames(rootPc, scaleId)        the 12 note names as that KEY writes them; hand it to pcName /
 *                                           midiName / chordName / scaleInfo in place of preferFlat
 *   Theory.flatKey(rootPc, scaleId)         is that key a flat key? (F# minor no, C minor yes)
 *   Theory.parentMajor(rootPc, scaleId)     the major key with the same key signature (F# minor -> 9, A)
 *   Theory.SCALES                           { id: { name, steps:[semitones from root] } }
 *   Theory.SCALE_ORDER                      array of scale ids in display order
 *   Theory.SCALE_GROUPS                     [{label, ids}] — grouped for pickers
 *   Theory.TUNINGS                          { id: { name, midi:[6] low-string-first } }
 *   Theory.TUNING_ORDER                     array of tuning ids
 *   Theory.QUALITIES                        { id: { name, intervals, symbol } }
 *   Theory.QUALITY_ORDER                    chord qualities worth showing in a picker
 *   Theory.OPEN_CHORDS                      the 15 open chords of the one-minute change drill, by name
 *   Theory.PROGRESSIONS                     preset progressions (see below)
 *   Theory.pcName(pc, preferFlat)           pitch-class -> display name
 *   Theory.midiName(midi, preferFlat)       e.g. 64 -> 'E4'
 *   Theory.noteFreq(midi, a4=440)           midi -> Hz
 *   Theory.freqToNote(freq, a4=440)         -> { midi, midiFloat, pc, name, octave, cents } or null
 *   Theory.scaleInfo(rootPc, scaleId, preferFlat)
 *       -> { pcs:[..], names:[..], intervals:[..names..], pcSet:Set, pcToStep:Map(pc->stepIndex) }
 *   Theory.diatonic(rootPc, scaleId, sevenths)  (7-note scales only)
 *       -> [ { deg:1..7, rootPc, quality, roman, name } ]
 *   Theory.resolveProgression(preset, keyPc)    -> [ { rootPc, quality, roman, name } ] (one per bar/step)
 *   Theory.chordShapes(rootPc, quality)     -> [ { frets:[6] (-1 mute, 0 open, else absolute fret),
 *                                                 baseFret, label } ]  (curated shapes)
 *   Theory.chordVoicings(rootPc, quality)   -> same shape objects, but every playable
 *                                              voicing across the neck (curated + generated)
 *   Theory.chordVoicing(frets, tuningMidi?) -> midi numbers for sounding strings (low first)
 *   Theory.chordName(rootPc, quality, preferFlat)
 *   Theory.chordOf(midis, names)            the chord these notes make: 'Dm7', 'C/E', '' = no name for it
 *   Theory.fretMidi(stringIdx, fret, tuningId='standard')   stringIdx 0 = low E
 */
window.Theory = (function () {
  'use strict';

  var SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  var FLAT_KEYS = new Set([1, 3, 5, 6, 8, 10]); // Db Eb F Gb Ab Bb
  var INTERVAL_NAMES = ['R', 'b2', '2', 'b3', '3', '4', 'b5', '5', 'b6', '6', 'b7', '7'];

  var SCALES = {
    major:         { name: 'Major (Ionian)',            steps: [0, 2, 4, 5, 7, 9, 11] },
    dorian:        { name: 'Dorian',                    steps: [0, 2, 3, 5, 7, 9, 10] },
    phrygian:      { name: 'Phrygian',                  steps: [0, 1, 3, 5, 7, 8, 10] },
    lydian:        { name: 'Lydian',                    steps: [0, 2, 4, 6, 7, 9, 11] },
    mixolydian:    { name: 'Mixolydian',                steps: [0, 2, 4, 5, 7, 9, 10] },
    aeolian:       { name: 'Natural Minor (Aeolian)',   steps: [0, 2, 3, 5, 7, 8, 10] },
    locrian:       { name: 'Locrian',                   steps: [0, 1, 3, 5, 6, 8, 10] },
    majorPent:     { name: 'Major Pentatonic',          steps: [0, 2, 4, 7, 9] },
    minorPent:     { name: 'Minor Pentatonic',          steps: [0, 3, 5, 7, 10] },
    blues:         { name: 'Blues (minor)',             steps: [0, 3, 5, 6, 7, 10] },
    harmonicMinor: { name: 'Harmonic Minor',            steps: [0, 2, 3, 5, 7, 8, 11] },
    melodicMinor:  { name: 'Melodic Minor',             steps: [0, 2, 3, 5, 7, 9, 11] },
    phrygDom:      { name: 'Phrygian Dominant',         steps: [0, 1, 4, 5, 7, 8, 10] }
  };
  var SCALE_ORDER = ['major', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'aeolian', 'locrian',
    'majorPent', 'minorPent', 'blues', 'harmonicMinor', 'melodicMinor', 'phrygDom'];
  // how pickers present the scales: the everyday ones first, then families
  var SCALE_GROUPS = [
    { label: 'Common', ids: ['major', 'aeolian', 'majorPent', 'minorPent', 'blues'] },
    { label: 'Minor family', ids: ['harmonicMinor', 'melodicMinor'] },
    { label: 'Modes', ids: ['dorian', 'phrygian', 'lydian', 'mixolydian', 'locrian'] },
    { label: 'Exotic', ids: ['phrygDom'] }
  ];

  // CHORD KEY of a scale: chord pages need seven notes to build chords from.
  // A 7-note scale is its own; a pentatonic / blues scale borrows the major or
  // natural minor it sits inside (minor third -> minor, else major). One rule
  // for Chords, Jam and anything else that harmonizes the shared key.
  function parentScale(id) {
    var s = SCALES[id];
    if (!s) return 'major';
    if (s.steps.length === 7) return id;
    return s.steps.indexOf(4) === -1 && s.steps.indexOf(3) !== -1 ? 'aeolian' : 'major';
  }
  // short names for tight spots (the key chip in the top bar)
  var SCALE_SHORT = {
    major: 'major', aeolian: 'minor', majorPent: 'major pent', minorPent: 'minor pent',
    blues: 'blues', harmonicMinor: 'harm. minor', melodicMinor: 'mel. minor', phrygDom: 'phryg. dom'
  };
  // FLATS OR SHARPS (3.0.1, the ONE rule for naming a key): a key is spelled like the major key
  // with the same key signature. F# minor goes with A major, C# minor with E: sharps. C minor
  // goes with Eb, G minor with Bb: flats. FLAT_KEYS alone knows major keys only: it called
  // F# minor "Gb minor" and gave C minor a D#. Harmonic / melodic minor sign like the natural
  // minor, phrygian dominant like the minor it comes from, a pentatonic or blues scale like the
  // key around it. B is never a flat key. A root without a scale (a chord root) keeps FLAT_KEYS.
  var TO_MAJOR = { major: 0, dorian: 10, phrygian: 8, lydian: 7, mixolydian: 5, aeolian: 3, locrian: 1, harmonicMinor: 3, melodicMinor: 3, phrygDom: 8 };
  function parentMajor(root, id) { return mod12(mod12(root) + (TO_MAJOR[parentScale(id)] || 0)); }
  function flatKey(root, id) { return mod12(root) !== 11 && FLAT_KEYS.has(parentMajor(root, id)); }
  // ... and the black keys of the scale itself take the letter of their place in it: D harmonic
  // minor has Bb AND C#, A blues has Eb. (Cb, E# and friends stay B, F ...: a learner's app.)
  var namesOf = {};
  function keyNames(root, id) {
    var r = mod12(root), key = r + ':' + id;
    if (namesOf[key]) return namesOf[key];
    var out = (flatKey(r, id) ? FLAT : SHARP).slice(), sc = SCALES[parentScale(id)];
    var at = 'CDEFGAB'.indexOf(out[r].charAt(0)), own = SCALES[id] ? SCALES[id].steps : [];
    function letter(step, place) {
      var pc = mod12(r + step), li = (at + place) % 7, up = mod12(pc - [0, 2, 4, 5, 7, 9, 11][li]);
      if (SHARP[pc].length === 2 && (up === 1 || up === 11)) out[pc] = 'CDEFGAB'.charAt(li) + (up === 1 ? '#' : 'b');
    }
    sc.steps.forEach(letter);
    if (own.length === 6 && own.indexOf(6) !== -1) letter(6, 4);   // the blues' flat five
    namesOf[key] = out;
    return out;
  }
  function keyShort(root, id) {
    var pc = mod12(root), sc = SCALES[id];
    return pcName(pc, keyNames(pc, id)) + ' ' + (SCALE_SHORT[id] || (sc ? sc.name.replace(/\s*\(.*\)$/, '').toLowerCase() : ''));
  }

  var TUNINGS = {
    standard: { name: 'Standard (E A D G B E)',   midi: [40, 45, 50, 55, 59, 64] },
    dropD:    { name: 'Drop D (D A D G B E)',     midi: [38, 45, 50, 55, 59, 64] },
    halfDown: { name: 'Half-step down (Eb std)',  midi: [39, 44, 49, 54, 58, 63] },
    dadgad:   { name: 'DADGAD',                   midi: [38, 45, 50, 55, 57, 62] },
    openG:    { name: 'Open G (D G D G B D)',     midi: [38, 43, 50, 55, 59, 62] }
  };
  var TUNING_ORDER = ['standard', 'dropD', 'halfDown', 'dadgad', 'openG'];

  var QUALITIES = {
    maj:     { name: 'Major',           intervals: [0, 4, 7],      symbol: '' },
    min:     { name: 'Minor',           intervals: [0, 3, 7],      symbol: 'm' },
    dim:     { name: 'Diminished',      intervals: [0, 3, 6],      symbol: '°' },
    aug:     { name: 'Augmented',       intervals: [0, 4, 8],      symbol: '+' },
    sus2:    { name: 'Sus2',            intervals: [0, 2, 7],      symbol: 'sus2' },
    sus4:    { name: 'Sus4',            intervals: [0, 5, 7],      symbol: 'sus4' },
    '7':     { name: 'Dominant 7',      intervals: [0, 4, 7, 10],  symbol: '7' },
    maj7:    { name: 'Major 7',         intervals: [0, 4, 7, 11],  symbol: 'maj7' },
    m7:      { name: 'Minor 7',         intervals: [0, 3, 7, 10],  symbol: 'm7' },
    m7b5:    { name: 'Half-diminished', intervals: [0, 3, 6, 10],  symbol: 'm7♭5' },
    dim7:    { name: 'Diminished 7',    intervals: [0, 3, 6, 9],   symbol: '°7' },
    mMaj7:   { name: 'Minor-major 7',   intervals: [0, 3, 7, 11],  symbol: 'm(maj7)' },
    augMaj7: { name: 'Aug-major 7',     intervals: [0, 4, 8, 11],  symbol: '+maj7' }
  };
  var QUALITY_ORDER = ['maj', 'min', '7', 'maj7', 'm7', 'sus2', 'sus4', 'dim', 'm7b5', 'dim7', 'aug'];
  // the open chords of the classic one-minute change drill (Chords card 3; a
  // random challenge on Learn > Plan names two of them)
  var OPEN_CHORDS = ['C', 'A', 'G', 'E', 'D', 'F', 'Am', 'Em', 'Dm', 'B7', 'A7', 'D7', 'E7', 'G7', 'C7'];

  // ------- open chord shapes, keyed 'pc:quality'. Frets low-E-first, -1 = muted. -------
  var OPEN_SHAPES = {
    '0:maj':  [-1, 3, 2, 0, 1, 0],   // C
    '0:7':    [-1, 3, 2, 3, 1, 0],   // C7
    '0:maj7': [-1, 3, 2, 0, 0, 0],   // Cmaj7
    '9:maj':  [-1, 0, 2, 2, 2, 0],   // A
    '9:min':  [-1, 0, 2, 2, 1, 0],   // Am
    '9:7':    [-1, 0, 2, 0, 2, 0],   // A7
    '9:m7':   [-1, 0, 2, 0, 1, 0],   // Am7
    '9:maj7': [-1, 0, 2, 1, 2, 0],   // Amaj7
    '9:sus2': [-1, 0, 2, 2, 0, 0],   // Asus2
    '9:sus4': [-1, 0, 2, 2, 3, 0],   // Asus4
    '7:maj':  [3, 2, 0, 0, 0, 3],    // G
    '7:7':    [3, 2, 0, 0, 0, 1],    // G7
    '4:maj':  [0, 2, 2, 1, 0, 0],    // E
    '4:min':  [0, 2, 2, 0, 0, 0],    // Em
    '4:7':    [0, 2, 0, 1, 0, 0],    // E7
    '4:m7':   [0, 2, 0, 0, 0, 0],    // Em7
    '4:sus4': [0, 2, 2, 2, 0, 0],    // Esus4
    '2:maj':  [-1, -1, 0, 2, 3, 2],  // D
    '2:min':  [-1, -1, 0, 2, 3, 1],  // Dm
    '2:7':    [-1, -1, 0, 2, 1, 2],  // D7
    '2:m7':   [-1, -1, 0, 2, 1, 1],  // Dm7
    '2:maj7': [-1, -1, 0, 2, 2, 2],  // Dmaj7
    '2:sus2': [-1, -1, 0, 2, 3, 0],  // Dsus2
    '2:sus4': [-1, -1, 0, 2, 3, 3],  // Dsus4
    '11:7':   [-1, 2, 1, 2, 0, 2],   // B7
    '5:maj7': [-1, -1, 3, 2, 1, 0]   // Fmaj7
  };

  // Movable (barre) shape templates. offsets relative to the root fret; rootString indexes
  // the string carrying the root (0 = low E). Open-string pitch classes: E A D G B E.
  var MOVABLE = [
    { quality: 'maj',  rootString: 0, offsets: [0, 2, 2, 1, 0, 0],    label: 'E-shape barre' },
    { quality: 'maj',  rootString: 1, offsets: [-1, 0, 2, 2, 2, 0],   label: 'A-shape barre' },
    { quality: 'min',  rootString: 0, offsets: [0, 2, 2, 0, 0, 0],    label: 'Em-shape barre' },
    { quality: 'min',  rootString: 1, offsets: [-1, 0, 2, 2, 1, 0],   label: 'Am-shape barre' },
    { quality: '7',    rootString: 0, offsets: [0, 2, 0, 1, 0, 0],    label: 'E7-shape barre' },
    { quality: '7',    rootString: 1, offsets: [-1, 0, 2, 0, 2, 0],   label: 'A7-shape barre' },
    { quality: 'm7',   rootString: 0, offsets: [0, 2, 0, 0, 0, 0],    label: 'Em7-shape barre' },
    { quality: 'm7',   rootString: 1, offsets: [-1, 0, 2, 0, 1, 0],   label: 'Am7-shape barre' },
    { quality: 'maj7', rootString: 1, offsets: [-1, 0, 2, 1, 2, 0],   label: 'Amaj7-shape barre' },
    { quality: 'sus2', rootString: 1, offsets: [-1, 0, 2, 2, 0, 0],   label: 'Asus2 shape' },
    { quality: 'sus4', rootString: 0, offsets: [0, 2, 2, 2, 0, 0],    label: 'Esus4 shape' },
    { quality: 'sus4', rootString: 1, offsets: [-1, 0, 2, 2, 3, 0],   label: 'Asus4 shape' },
    { quality: 'dim',  rootString: 1, offsets: [-1, 0, 1, 2, 1, -1],  label: 'dim shape' },
    { quality: 'm7b5', rootString: 1, offsets: [-1, 0, 1, 0, 1, -1],  label: 'm7♭5 shape' },
    { quality: 'dim7', rootString: 2, offsets: [-1, -1, 0, 1, 0, 1],  label: 'dim7 shape' },
    { quality: 'aug',  rootString: 0, offsets: [0, 3, 2, 1, 1, 0],    label: 'aug shape' }
  ];
  var OPEN_STRING_PCS = [4, 9, 2, 7, 11, 4];

  // ------- preset progressions -------
  // steps: { deg: 1-based scale degree, quality: optional override (else diatonic) }
  var PROGRESSIONS = [
    { id: 'axis',    name: 'I – V – vi – IV  (Axis of Awesome)', scale: 'major', sevenths: false,
      steps: [{ deg: 1 }, { deg: 5 }, { deg: 6 }, { deg: 4 }] },
    { id: 'pop',     name: 'vi – IV – I – V  (pop / punk)', scale: 'major', sevenths: false,
      steps: [{ deg: 6 }, { deg: 4 }, { deg: 1 }, { deg: 5 }] },
    { id: 'fifties', name: 'I – vi – IV – V  (50s doo-wop)', scale: 'major', sevenths: false,
      steps: [{ deg: 1 }, { deg: 6 }, { deg: 4 }, { deg: 5 }] },
    { id: 'canon',   name: 'I – V – vi – iii – IV – I – IV – V  (Canon)', scale: 'major', sevenths: false,
      steps: [{ deg: 1 }, { deg: 5 }, { deg: 6 }, { deg: 3 }, { deg: 4 }, { deg: 1 }, { deg: 4 }, { deg: 5 }] },
    { id: 'jazz251', name: 'ii – V – I  (jazz, 7th chords)', scale: 'major', sevenths: true,
      steps: [{ deg: 2 }, { deg: 5 }, { deg: 1 }, { deg: 1 }] },
    { id: 'blues12', name: '12-Bar Blues (all dominant 7)', scale: 'major', sevenths: true,
      steps: [{ deg: 1, quality: '7' }, { deg: 1, quality: '7' }, { deg: 1, quality: '7' }, { deg: 1, quality: '7' },
              { deg: 4, quality: '7' }, { deg: 4, quality: '7' }, { deg: 1, quality: '7' }, { deg: 1, quality: '7' },
              { deg: 5, quality: '7' }, { deg: 4, quality: '7' }, { deg: 1, quality: '7' }, { deg: 5, quality: '7' }] },
    { id: 'andalusian', name: 'i – bVII – bVI – V  (Andalusian)', scale: 'aeolian', sevenths: false,
      steps: [{ deg: 1 }, { deg: 7 }, { deg: 6 }, { deg: 5, quality: 'maj' }] },
    { id: 'epicMinor', name: 'i – bVI – bIII – bVII  (epic minor)', scale: 'aeolian', sevenths: false,
      steps: [{ deg: 1 }, { deg: 6 }, { deg: 3 }, { deg: 7 }] },
    { id: 'minor251', name: 'iiø – V7 – i  (minor jazz)', scale: 'aeolian', sevenths: true,
      steps: [{ deg: 2 }, { deg: 5, quality: '7' }, { deg: 1 }, { deg: 1 }] }
  ];

  // ------- helpers -------

  function mod12(n) { return ((n % 12) + 12) % 12; }

  function pcName(pc, preferFlat) {
    pc = mod12(pc);
    return Array.isArray(preferFlat) ? preferFlat[pc] : preferFlat ? FLAT[pc] : SHARP[pc];
  }

  function midiName(midi, preferFlat) {
    var pc = mod12(midi);
    var octave = Math.floor(midi / 12) - 1;
    return pcName(pc, preferFlat) + octave;
  }

  function noteFreq(midi, a4) {
    a4 = a4 || 440;
    return a4 * Math.pow(2, (midi - 69) / 12);
  }

  function freqToNote(freq, a4) {
    a4 = a4 || 440;
    if (!freq || freq <= 0 || !isFinite(freq)) return null;
    var midiFloat = 69 + 12 * Math.log2(freq / a4);
    var midi = Math.round(midiFloat);
    if (midi < 0 || midi > 127) return null;
    var cents = (midiFloat - midi) * 100;
    var pc = mod12(midi);
    return {
      midi: midi,
      midiFloat: midiFloat,
      pc: pc,
      name: SHARP[pc],
      octave: Math.floor(midi / 12) - 1,
      cents: cents
    };
  }

  function scaleInfo(rootPc, scaleId, preferFlat) {
    var scale = SCALES[scaleId];
    if (!scale) return null;
    if (preferFlat === undefined) preferFlat = keyNames(rootPc, scaleId);
    var pcs = scale.steps.map(function (s) { return mod12(rootPc + s); });
    var pcToStep = new Map();
    scale.steps.forEach(function (s, i) { pcToStep.set(mod12(rootPc + s), i); });
    return {
      pcs: pcs,
      names: pcs.map(function (pc) { return pcName(pc, preferFlat); }),
      intervals: scale.steps.map(function (s) { return INTERVAL_NAMES[s]; }),
      pcSet: new Set(pcs),
      pcToStep: pcToStep,
      steps: scale.steps.slice()
    };
  }

  var ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  var MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];

  function matchQuality(pattern) {
    var key = pattern.join(',');
    for (var id in QUALITIES) {
      if (QUALITIES[id].intervals.join(',') === key) return id;
    }
    return null;
  }

  function romanFor(degIdx, scaleSteps, quality) {
    var acc = '';
    var diff = mod12(scaleSteps[degIdx] - MAJOR_STEPS[degIdx]);
    if (diff === 11) acc = '♭';
    else if (diff === 1) acc = '♯';
    var q = QUALITIES[quality] || QUALITIES.maj;
    var minorish = /^(min|m7|dim|dim7|m7b5|mMaj7)$/.test(quality);
    var numeral = minorish ? ROMAN[degIdx].toLowerCase() : ROMAN[degIdx];
    var suffix = '';
    if (quality === 'dim') suffix = '°';
    else if (quality === 'aug') suffix = '+';
    else if (quality === 'm7b5') suffix = 'ø7';
    else if (quality === 'dim7') suffix = '°7';
    else if (quality === '7') suffix = '7';
    else if (quality === 'maj7') suffix = 'maj7';
    else if (quality === 'm7') suffix = '7';
    else if (quality === 'mMaj7') suffix = '(maj7)';
    else if (quality === 'augMaj7') suffix = '+maj7';
    return acc + numeral + suffix;
  }

  // Diatonic chords of any 7-note scale (returns [] for pentatonic/blues).
  function diatonic(rootPc, scaleId, sevenths) {
    var scale = SCALES[scaleId];
    if (!scale || scale.steps.length !== 7) return [];
    var preferFlat = keyNames(rootPc, scaleId);
    var S = scale.steps;
    var out = [];
    for (var i = 0; i < 7; i++) {
      var t1 = mod12(S[(i + 2) % 7] - S[i]);
      var t2 = mod12(S[(i + 4) % 7] - S[i]);
      var pattern = [0, t1, t2];
      if (sevenths) pattern.push(mod12(S[(i + 6) % 7] - S[i]));
      var quality = matchQuality(pattern);
      if (!quality && sevenths) quality = matchQuality([0, t1, t2]); // fall back to triad
      if (!quality) quality = 'maj';
      var chordRoot = mod12(rootPc + S[i]);
      out.push({
        deg: i + 1,
        rootPc: chordRoot,
        quality: quality,
        roman: romanFor(i, S, quality),
        name: pcName(chordRoot, preferFlat) + QUALITIES[quality].symbol
      });
    }
    return out;
  }

  // Resolve a PROGRESSIONS preset in a key -> one chord object per step.
  function resolveProgression(preset, keyPc) {
    var scale = SCALES[preset.scale];
    var dia = diatonic(keyPc, preset.scale, !!preset.sevenths);
    var preferFlat = keyNames(keyPc, preset.scale);
    return preset.steps.map(function (st) {
      var base = dia[st.deg - 1];
      var quality = st.quality || (base ? base.quality : 'maj');
      var rootPc = mod12(keyPc + scale.steps[st.deg - 1]);
      return {
        rootPc: rootPc,
        quality: quality,
        roman: romanFor(st.deg - 1, scale.steps, quality),
        name: pcName(rootPc, preferFlat) + QUALITIES[quality].symbol
      };
    });
  }

  function chordShapes(rootPc, quality) {
    rootPc = mod12(rootPc);
    var out = [];
    var open = OPEN_SHAPES[rootPc + ':' + quality];
    if (open) out.push(makeShape(open.slice(), 'Open'));
    for (var i = 0; i < MOVABLE.length; i++) {
      var t = MOVABLE[i];
      if (t.quality !== quality) continue;
      var rootFret = mod12(rootPc - OPEN_STRING_PCS[t.rootString]);
      if (rootFret === 0) rootFret = 12;
      var frets = t.offsets.map(function (o) { return o < 0 ? -1 : o + rootFret; });
      if (open && frets.join(',') === open.join(',')) continue;
      out.push(makeShape(frets, t.label));
    }
    out.sort(function (a, b) { return minPositive(a.frets) - minPositive(b.frets); });
    return out;
  }

  function minPositive(frets) {
    var m = 99;
    for (var i = 0; i < frets.length; i++) if (frets[i] > 0 && frets[i] < m) m = frets[i];
    return m === 99 ? 0 : m;
  }

  // Every playable fingering of a chord across the whole neck: the curated
  // shapes first (Open / E-shape barre / ...), then a generated sweep — for
  // each 4-fret window the search keeps fingerings whose sounded strings are
  // contiguous (mutes only at the edges), keep the root in the bass, cover
  // the chord's essential tones (the 5th may drop from 7th chords), and use
  // at most four distinct fretted frets (a hand). Best voicing per window,
  // deduped, sorted low to high.
  function chordVoicings(rootPc, quality) {
    rootPc = mod12(rootPc);
    var q = QUALITIES[quality] || QUALITIES.maj;
    var pcs = q.intervals.map(function (iv) { return mod12(rootPc + iv); });
    var pcSet = new Set(pcs);
    var required = new Set(pcs);
    if (q.intervals.length >= 4 && q.intervals.indexOf(7) !== -1) {
      required.delete(mod12(rootPc + 7)); // 7th chords survive without the 5th
    }
    var tun = TUNINGS.standard.midi;
    var out = chordShapes(rootPc, quality).slice();
    var seen = new Set(out.map(function (sh) { return sh.frets.join(','); }));
    var labels = {};
    out.forEach(function (sh) { labels[sh.label] = true; });

    function score(frets) {
      var i, first = -1, last = -1, n = 0;
      for (i = 0; i < 6; i++) {
        if (frets[i] >= 0) { if (first === -1) first = i; last = i; n++; }
      }
      if (n < 4) return -1;
      for (i = first; i <= last; i++) if (frets[i] < 0) return -1; // no inner mutes
      if (mod12(tun[first] + frets[first]) !== rootPc) return -1;  // root in the bass
      var have = new Set(), fretted = new Set(), sum = 0;
      for (i = first; i <= last; i++) {
        have.add(mod12(tun[i] + frets[i]));
        if (frets[i] > 0) { fretted.add(frets[i]); sum += frets[i]; }
      }
      var ok = true;
      required.forEach(function (pc) { if (!have.has(pc)) ok = false; });
      if (!ok || fretted.size > 4) return -1;
      // more strings beats fewer; a complete chord (5th included) beats a
      // shell; lower positions win ties
      return n * 100 + (have.size >= Math.min(pcs.length, 4) ? 50 : 0) - sum * 0.5;
    }

    for (var base = 1; base <= 11; base++) {
      var cands = [], s, f;
      for (s = 0; s < 6; s++) {
        var c = [-1];
        if (base <= 2 && pcSet.has(mod12(tun[s]))) c.push(0);
        for (f = base; f < base + 4; f++) {
          if (pcSet.has(mod12(tun[s] + f))) c.push(f);
        }
        cands.push(c);
      }
      var best = null, bestScore = 0;
      var frets = [-1, -1, -1, -1, -1, -1];
      (function dfs(si) {
        if (si === 6) {
          var sc = score(frets);
          if (sc > bestScore) { bestScore = sc; best = frets.slice(); }
          return;
        }
        for (var k = 0; k < cands[si].length; k++) {
          frets[si] = cands[si][k];
          dfs(si + 1);
        }
        frets[si] = -1;
      })(0);
      if (!best) continue;
      var key = best.join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      var label = 'Fret ' + (minPositive(best) || 1);
      while (labels[label]) label += ' ·';
      labels[label] = true;
      out.push(makeShape(best, label));
    }
    out.sort(function (a, b) { return minPositive(a.frets) - minPositive(b.frets); });
    return out;
  }

  function makeShape(frets, label) {
    var pos = frets.filter(function (f) { return f > 0; });
    var maxF = pos.length ? Math.max.apply(null, pos) : 0;
    var baseFret = maxF <= 5 ? 1 : Math.min.apply(null, pos);
    return { frets: frets, baseFret: baseFret, label: label };
  }

  function chordVoicing(frets, tuningMidi) {
    tuningMidi = tuningMidi || TUNINGS.standard.midi;
    var out = [];
    for (var i = 0; i < frets.length; i++) {
      if (frets[i] >= 0) out.push(tuningMidi[i] + frets[i]);
    }
    return out;
  }

  function chordName(rootPc, quality, preferFlat) {
    return pcName(rootPc, preferFlat) + (QUALITIES[quality] ? QUALITIES[quality].symbol : '');
  }

  // The chord a handful of notes make, in any octave; one note = its name, '' = no name for it. The lowest note is
  // tried as the root first: C E G A is C6, the same with A below it Am7. names = what pcName takes (keyNames(...)).
  var MORE_CHORDS = { '0,7': '5', '0,2,4,7': 'add2', '0,2,3,7': 'm(add2)', '0,4,7,9': '6', '0,3,7,9': 'm6', '0,5,7,10': '7sus4' };
  function chordOf(midis, names) {
    var up = function (a, b) { return a - b; }, pcs = [], i, iv, id, sym;
    midis.slice().sort(up).forEach(function (m) { if (pcs.indexOf(mod12(m)) < 0) pcs.push(mod12(m)); });
    if (pcs.length < 2) return pcs.length ? pcName(pcs[0], names) : '';
    for (i = 0; i < pcs.length; i++) {
      iv = pcs.map(function (p) { return mod12(p - pcs[i]); }).sort(up); id = matchQuality(iv);
      sym = id ? QUALITIES[id].symbol : MORE_CHORDS[iv.join(',')];
      if (sym !== undefined) return pcName(pcs[i], names) + sym + (i ? '/' + pcName(pcs[0], names) : '');
    }
    return '';
  }

  function fretMidi(stringIdx, fret, tuningId) {
    var t = TUNINGS[tuningId || 'standard'];
    return t.midi[stringIdx] + fret;
  }

  // ---------------- practice exercises (pure geometry, shared by the ----
  // ---------------- Fretboard runner and the Tab page) ------------------

  // The playable positions for an exercise: scale tones inside a 5-fret
  // window. 7-note scales anchor the window at the `mode`-th degree on the
  // low string (walking up the neck from the lowest root); pentatonics use
  // box N when pentBox > 0; everything else anchors at the lowest root.
  // Returns [{ s, f, midi }] sorted by pitch, one position per pitch.
  function exercisePath(opts) {
    var scale = SCALES[opts.scaleId];
    var tun = TUNINGS[opts.tuningId];
    if (!scale || !tun) return [];
    var info = scaleInfo(opts.rootPc, opts.scaleId);
    var steps = scale.steps;
    var maxFret = opts.maxFret || 24;
    var t0 = tun.midi[0], rootFret = 0, f;
    for (f = 0; f < 12; f++) {
      if (mod12(t0 + f) === mod12(opts.rootPc)) { rootFret = f; break; }
    }
    // single-string pattern: every scale tone along ONE string — the WHOLE
    // neck by default (a sliding scale up the string, never mode-locked);
    // opts.fretWindow [lo, hi] optionally constrains it (the "mode box" lock)
    if (typeof opts.singleString === 'number' && opts.singleString >= 0 && opts.singleString <= 5) {
      var lo = 0, hi = maxFret;
      if (opts.fretWindow && opts.fretWindow.length === 2) {
        lo = Math.max(0, opts.fretWindow[0]);
        hi = Math.min(maxFret, opts.fretWindow[1]);
      }
      var sp = [];
      for (var sf = lo; sf <= hi; sf++) {
        var sm = tun.midi[opts.singleString] + sf;
        if (info.pcSet.has(mod12(sm))) sp.push({ s: opts.singleString, f: sf, midi: sm });
      }
      return sp;
    }
    var win;
    if (steps.length === 5 && opts.pentBox > 0) {
      var anchors = [rootFret];
      f = rootFret + 1;
      while (anchors.length < 5 && f < rootFret + 13) {
        if (info.pcSet.has(mod12(t0 + f))) anchors.push(f);
        f++;
      }
      var a = anchors[Math.min(opts.pentBox, anchors.length) - 1];
      if (a + 4 > maxFret && a - 12 >= 0) a -= 12;
      win = [a, a + 4];
    } else if (steps.length === 7) {
      var k = opts.mode || 1;
      var a2 = rootFret + steps[(k - 1) % steps.length];
      if (a2 + 4 > maxFret && a2 - 12 >= 0) a2 -= 12;
      win = [a2, a2 + 4];
    } else {
      if (rootFret + 4 > maxFret) rootFret = Math.max(0, rootFret - 12);
      win = [rootFret, rootFret + 4];
    }
    var mask = (typeof opts.stringMask === 'number' && opts.stringMask > 0) ? opts.stringMask : 63;
    var path = [];
    for (var s = 0; s < 6; s++) {
      if (!(mask & (1 << s))) continue; // string toggled off
      for (var fr = Math.max(0, win[0]); fr <= Math.min(maxFret, win[1]); fr++) {
        var midi = tun.midi[s] + fr;
        if (info.pcSet.has(mod12(midi))) path.push({ s: s, f: fr, midi: midi });
      }
    }
    path.sort(function (a, b) { return a.midi - b.midi || a.s - b.s; });
    // the full box plays: ascending runs go low root (the box anchor) through
    // the high root and on to the mode's final note at the top of the window —
    // usually past the high root; descending runs start from that top note
    return path.filter(function (n, i) { return i === 0 || n.midi !== path[i - 1].midi; });
  }

  // Index sequence for a pattern: the pattern builds the ascending run
  // (straight scale, sliding groups g3-g7, or interval pairs i2-i16), the
  // direction plays it up, down (exact reverse), or up-then-down (the top
  // plays once, then the mirrored pattern walks back down).
  // pattern tokens: 'scale' | 'gN' (groups 3-7) | 'iN' / 'iNmM' (intervals
  // 2nd-16th; M = enabled-strings bitmask, applied in exercisePath) |
  // 'ssK' (single-string, K handled by exercisePath - plain run here) |
  // 'f5' (the five-finger exercise: five notes next to each other, up and
  // back, 1-2-3-4-5-4-3-2-1, then the same from the next note of the path:
  // one HAND POSITION per unit of 9, one position per path note that has
  // four notes above it)
  var FIVE_SHAPE = [0, 1, 2, 3, 4, 3, 2, 1, 0];
  function exerciseSeq(path, pattern, dir) {
    var n = path.length;
    var up = [], i, j, k;
    if (!n) return up;
    var g = /^g([3-7])$/.exec(pattern);
    var iv = /^i([0-9]+)(?:m[0-9]+)?$/.exec(pattern); // mask handled by exercisePath
    var five = pattern === 'f5' && n >= 5;
    if (five) {
      for (i = 0; i + 5 <= n; i++) for (j = 0; j < FIVE_SHAPE.length; j++) up.push(i + FIVE_SHAPE[j]);
    } else if (g) {
      k = parseInt(g[1], 10);
      if (n < k) { for (i = 0; i < n; i++) up.push(i); }
      else { for (i = 0; i + k <= n; i++) for (j = 0; j < k; j++) up.push(i + j); }
    } else if (iv) {
      k = parseInt(iv[1], 10) - 1;
      if (n > k) { for (i = 0; i + k < n; i++) { up.push(i); up.push(i + k); } }
      if (!up.length) { for (i = 0; i < n; i++) up.push(i); } // interval wider than the path
    } else { // 'scale' and 'ssK'
      for (i = 0; i < n; i++) up.push(i);
    }
    if (dir === 'down') return up.slice().reverse();
    if (dir === 'updown') {
      // the descent mirrors the ascent unit by unit (one note, a group of
      // k, or an interval pair). Drop its first unit (it would repeat the
      // top) and its last one (the loop's next ascent starts there) — a
      // WHOLE unit, never one note, so the top note plays once and the way
      // down starts on a complete group/pair (dropping single notes cut the
      // first group short: "... C D E | D C | D C B ...")
      var unit = 1;
      if (five) unit = FIVE_SHAPE.length; // a whole hand position (it reads the same both ways)
      else if (g && n >= k) unit = k;
      else if (iv && n > k) unit = 2;
      var down = up.slice().reverse();
      return up.concat(down.length > 2 * unit ? down.slice(unit, down.length - unit) : []);
    }
    return up;
  }

  // Pick strokes for an exercise sequence, one 'd'/'u' per step.
  // mode: 'alt' (strict alternation), 'down' / 'up' (all one way),
  // 'eco' (economy/sweep: crossing to a higher-pitched string continues as a
  // downstroke and to a lower one as an upstroke, alternating on one string).
  function pickDirs(path, seq, mode) {
    var out = [], last = 'u', prev = null, i, node, d;
    for (i = 0; i < seq.length; i++) {
      node = path[seq[i]];
      if (mode === 'down') d = 'd';
      else if (mode === 'up') d = 'u';
      else if (mode === 'eco' && prev && node && node.s !== prev.s) d = node.s > prev.s ? 'd' : 'u';
      else d = last === 'd' ? 'u' : 'd';
      out.push(d);
      last = d;
      if (node) prev = node;
    }
    return out;
  }

  return {
    FLAT_KEYS: FLAT_KEYS,
    SCALES: SCALES,
    SCALE_ORDER: SCALE_ORDER,
    SCALE_GROUPS: SCALE_GROUPS,
    TUNINGS: TUNINGS,
    TUNING_ORDER: TUNING_ORDER,
    QUALITIES: QUALITIES,
    QUALITY_ORDER: QUALITY_ORDER,
    OPEN_CHORDS: OPEN_CHORDS,
    PROGRESSIONS: PROGRESSIONS,
    mod12: mod12,
    pcName: pcName,
    midiName: midiName,
    noteFreq: noteFreq,
    freqToNote: freqToNote,
    scaleInfo: scaleInfo,
    parentScale: parentScale,
    parentMajor: parentMajor,
    flatKey: flatKey,
    keyNames: keyNames,
    keyShort: keyShort,
    diatonic: diatonic,
    resolveProgression: resolveProgression,
    chordShapes: chordShapes,
    chordVoicings: chordVoicings,
    chordVoicing: chordVoicing,
    chordName: chordName,
    chordOf: chordOf,
    fretMidi: fretMidi,
    exercisePath: exercisePath,
    exerciseSeq: exerciseSeq,
    pickDirs: pickDirs
  };
})();
