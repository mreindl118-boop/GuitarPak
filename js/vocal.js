/* soundLAB VOICE page ('vocal', Train group pill "Voice", prefix vx-, store
 * vx.*) — part A of docs/VOCAL-TRAINER.md: SING & SEE.
 *
 * INPUT: the ONE shared live input (App.audioIn.hold('vocal') + tap) — the
 *   device picked in Settings. A UR24C arrives as one stereo input: LEFT =
 *   input 1 (guitar), RIGHT = input 2 (the Helix XLR = vocals). vx.ch picks
 *   'left' | 'right' | 'both' (default right) so the guitar is never scored as
 *   the voice; two little meters show which side moves. Nothing opens until
 *   Start listening is pressed (no permission prompt by itself); leaving the
 *   page, hiding the app or a foreign transport:claim stops everything.
 * PITCH (2.6): a ScriptProcessor (2048 in, stereo) feeds the chosen side to
 *   SLPitchDetector.candidates (NSDF, every 512-sample hop, 2048-sample
 *   window) and SLVoiceDSP.tracker (js/voice-dsp.js: pYIN-style fixed-lag
 *   Viterbi, 3 hops late, so octave slips and one-frame dropouts are smoothed
 *   out) -> frames {t (window centre), midi, clarity, rms, peak, tone}. TONE
 *   = SLVoiceDSP.tone on the frame's own 4096 samples (cepstral peak
 *   prominence = clear vs breathy, H1-H2 = soft / pressed, 2-4 kHz ring,
 *   brightness). The live line scrolls on #vx-graph (last 8 s) over the
 *   target bars and the KEY'S LANES (in-key rows shaded, the tonic in accent,
 *   labels as letters / degrees / Do-Re-Mi), green within the chosen
 *   tolerance (vx.tol 10 / 25 / 50 cents), yellow within twice it, red past.
 * READOUTS: the note (key-spelled), cents, a needle with the tolerance zone,
 *   "sing higher / lower" arrows (vx.hints), Hz + scale degree, the target
 *   during a take, tone chips (median of the last 0.8 s) and a strip of the
 *   last 8 notes you held (live) or of the take's notes (review).
 * KEY: the context bar's key, shown as a key-signature staff in the header
 *   (App.staffSVG from js/quiz.js) on a key-link door (data-keylink: the one
 *   key picker); bass clef for the Low / Mid octave, treble for High.
 * TARGETS (vx.mode): 'free' (the notes you held are found afterwards), 'hold'
 *   (one note, vx.note, 4 beats), 'scale' = WARM-UP (the button reads
 *   "Warm-up"; the stored id stays 'scale') and 'mine' = MY NOTES. Times are
 *   beats at met.bpm (clamped 50-140). Takes with targets start with a
 *   one-bar count-in; the reference notes play with you (vx.ref 'on') or only
 *   before you start ('first' = hear the first note in the count-in).
 * WARM-UPS (2.8.1, the owner: "warm-ups like interval ... preset ones would
 *   also be good"): WARMUPS (vx.wu) in degrees of the key from octave vx.oct:
 *   5-note scale 1-2-3-4-5-4-3-2-1 (the key's OWN steps, as before 2.8.1),
 *   arpeggio, interval ladder, octave + down, long tone, slide (only the
 *   landing notes are targets; the slide between is free). Every warm-up but
 *   the 5-note scale reads a 5/6-note key through Theory.parentScale. ROUNDS
 *   (vx.rounds 1/3/5/8, vx.dir up/down): round r = the pattern r half steps
 *   higher (lower), GAP_BEATS apart, the next round's first note sounding in
 *   the gap; only as many rounds as fit in one take (MAX_TAKE). Targets carry
 *   `round`; makeTargets() also returns rounds [{t, shift, midi}].
 * MY NOTES (2.8.1, "play and record piano notes on lumi or [the MODX] and it
 *   keeps it in tempo time ... being able to record my own"): Play it in =
 *   clicks at met.bpm (one bar to count in), then midi:note from any keyboard
 *   (never tone-in's silent notes, never a note Scale Lock blocked), snapped
 *   to 1/8 by quantize() (one note at a time: a chord keeps its top note, a
 *   note ends where the next one starts), kept in BEATS so a new tempo just
 *   works: vx.mine [{id, name, notes: [{b, l, m}], beats, bpm, at}] (cap
 *   MINE_MAX), vx.mineSel. It stops on Stop / Space, after a bar with nothing
 *   played, or at PIN_MAX beats; it is named in place (#vx-pin, no prompt
 *   dialogs). Rounds work on these too.
 * PER ROUND (2.8.1, "keeping that score card going actively giving me
 *   feedback"): the score card, live and after the take, lists each round's
 *   in tune % (a missed note counts as 0), marks the round you are on "now",
 *   says how high (low) you stayed in tune, and a round that stands out gets
 *   the tip ("Round 4 (C4) went flat ..."). The graph marks each round.
 * HEAR MYSELF (sidetone): the chosen side -> [live auto-tune] -> gain
 *   (vx.stGain) + a small generated room (vx.stVerb, only while > 0) -> volume
 *   -> soft clip, in an AudioContext OF ITS OWN since 2.8.6 (st: stOpen /
 *   stClose; its buffer grows by itself when the output runs late, vx.stLat per
 *   output) with the CRACKLE GUARD (AudioWorklet 'sl-sidetone', SLSidetone:
 *   the gaps Chrome fills with silence are played over). Read "Hear myself: a
 *   sound engine of its own" below before touching it. Always starts OFF on
 *   each visit. HEADPHONES ONLY: the first On for an output asks
 *   "Headphones on?" (#vx-hp, no confirm(): the artifact frame refuses it) and
 *   remembers the answer per output (vx.hp); a SQUEAL GUARD cuts it when the
 *   input clips on a pure tone for ~0.25 s. The page shows the delay soundLAB
 *   adds (input + base + output latency + the tuner's) and says the UR24C MIX
 *   knob is the zero-delay way.
 * AUTO-TUNE (js/voice-tune.js, one engine): notes = the key (vx.atScale 'key')
 *   or all 12, speed (vx.atSpeed ms), amount (vx.atAmt %), keep vibrato
 *   (vx.atVib). LIVE = the Auto-tune switch beside Hear myself (2.8.9: Off |
 *   Natural | Strong; it turns Hear myself on, never stored) puts the AudioWorklet
 *   'sl-voice-tune' (js/voice-tune-worklet.js) into Hear myself. TAKES =
 *   Play tuned / Save tuned WAV render the selected take (SLVoiceTune.render)
 *   and the graph draws the tuned line (dashed) over the sung one.
 * TAKES: Record = capture the chosen side as PCM (max 90 s) and its frames;
 *   Stop scores it with SLVocalAnalysis.score (js/vocal-analysis.js): in tune
 *   %, average off, landing time, steadiness, drift, vibrato, timing,
 *   loudness, dynamics, clipping, noise, clear vs breathy, one tip, grade.
 * THE SCORE IN PARTS (2.8.6, the owner: "consider sliding into home for the
 *   score overall ... more metric and complex scoring, sub sets of score"):
 *   the card shows the grade + one tip, then FIVE PARTS (c.subs, 0-100, each
 *   with a bar and a line of its numbers): Pitch, Sliding into home (how each
 *   note was reached: right on, a clean slide, overshot, searched, never
 *   settled, and how fast), Steady, Timing (a take with target notes), Tone;
 *   the grade is their weighted mix (SLVocalAnalysis.WEIGHTS). In tune and the
 *   offset are read once a note has landed (the slide in is its own part).
 *   Every other number is folded under "All the numbers" (moreOpen keeps it
 *   open across repaints). The per-note tiles (#vx-strip, "this isn't
 *   helpful ... way down the page") are folded in "Every note" at the very end.
 *   Up to 8 takes in memory (kept ones stay); play a take alone or with the
 *   target notes, keep (★), save WAV, delete. Scores (not audio) go to
 *   vx.hist (cap 200) for the later Progress part.
 * KEY CHANGES (2.6.3): the key can change while you sing (Follow Spotify's
 *   "Key changes too", a lesson, a pick). Each change while listening goes into
 *   keyLog (ctx time) and into the take (rec.keys, take time), so the graph
 *   shades each part in its own key with an accent line + the new key's name at
 *   the change, the note strip gets a "-> E major" divider, a take is scored and
 *   tuned in the key of each moment (SLVocalAnalysis opts.keys, SLVoiceTune
 *   plan opts.keys) and its lanes stay its own key after you change it. A change
 *   INSIDE the song Follow Spotify plays (songKey().part) shows the flag #vx-kc
 *   for 8 s ("Key change D major -> E major, up a whole step"); a change the
 *   app already knows for the song (App.nowPlaying.keyParts()) is counted down
 *   in the same flag from 30 s ahead. No new key picker: the key is the bar's.
 * LIVE SCORE (2.6.3): the score card fills in while you sing, every 0.5 s:
 *   your last 30 s while listening (stats, notes found as in Free), the take
 *   so far while recording (targets that started, cut at now), the take once
 *   it is done. With no target notes a note is MEASURED AGAINST THE KEY
 *   (vx.against 'key', default; 'any' = the nearest of all 12): a note off the
 *   key is counted against its nearest key note, named "off key" on the strip,
 *   and the readout says "Not in the key: go to B". Changing "In tune within"
 *   or "Measure against" scores the takes again (vx.hist keeps the first score).
 * Hook: window.SLVocal (state, frames, feed(frames) for tests, score, takes,
 *   targets(), stop(), keySig(), tuned(id), liveTune(), hp(yes), keyLog(),
 *   kc(), live(), 2.8.1: warmups, quantize(), pin(), mine(), rounds()). Suites tests/vocal-analysis.test.js (pure) and
 *   tests/vocal.test.js (page, Chromium fake audio device).
 */
(function () {
  'use strict';

  var HOP = 512, BUF = 2048, TONE_N = 4096, MAX_TAKE = 90, MAX_TAKES = 8, LIVE_SEC = 8;
  var NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  var A = function () { return window.SLVocalAnalysis; };

  var root = null, els = {};
  var g = null;          // live graph {ctx, src, up, split, chan, proc, sink, side, verb, wet}
  var listening = false, starting = false;
  var ring = null, ringN = 0, sinceHop = 0; // pitch window on the chosen side
  var live = [];         // recent frames for the live line (t = ctx time)
  var meter = { l: 0, r: 0, at: 0 };
  var rec = null;        // {t0 (ctx time), chunks:[], n, frames:[], targets, mode}
  var takes = [], sel = null, card = null;
  var pattern = null;    // scheduled reference {stopAt, nodes:[]}
  var play = null;       // {src, t0, take, nodes, withNotes, tuned}
  var hearing = null;    // Hear the notes while they sound: {nodes:[], timer}
  var raf = 0, visible = false;
  var lastFrame = null;
  var guideTimer = 0, guideKey = '';
  var showTake = false;  // the graph shows the selected take (after a take / a pick) until you record or tap it
  var tracker = null;    // SLVoiceDSP.tracker: decides each frame a few hops late
  var pool = [], poolI = 0; // copies of the tone window for frames the tracker still holds
  var toneLive = [];     // recent tone frames (live chips)
  var strip = [], noteNow = null, stripKey = ''; // live note readouts
  var toneAt = 0, toneHtml = '';
  var squeal = 0;        // blocks in a row that look like feedback while Hear myself is on
  var tuneOn = false;    // Auto-tune is on (what Hear myself plays is tuned)
  var tuneHear = false;  // Auto-tune turned Hear myself on, so its Off turns it off again
  var tuneAsk = '';      // the Auto-tune choice waiting for the headphones answer
  var playAsk = '';      // what the voice shall play, waiting for the same answer (js/voiceplay.js)
  var hpAsk = false, outName = '', tuneInfo = null, tuneFail = '';
  var STATS_SEC = 30, KC_SHOW = 8000, KC_AHEAD = 30;
  var stats = [];        // frames of the last STATS_SEC s (the live score card)
  var liveCard = null, liveAt = 0, cardHtml = '';
  var moreOpen = false;  // "All the numbers" open (the card is repainted twice a second)
  var keyLog = [];       // the key while listening: [{t (ctx time), root, scale}], the first holds from the start
  var keyCur = null;     // the key last seen {root, scale, song}
  var kcFlag = null;     // a key change inside the song {at (ms), from, to}
  var kcHtml = '', kcTimer = 0;
  // 2.8.1 warm-ups: degrees (8 = the octave), `at` = beat of each note (default
  // one per beat), `len` = beats (default 1), `own` = the key's own steps
  var WARMUPS = [
    { id: 'five', name: '5-note scale', deg: [1, 2, 3, 4, 5, 4, 3, 2, 1], own: true },
    { id: 'arp', name: 'Arpeggio', deg: [1, 3, 5, 8, 5, 3, 1] },
    { id: 'ladder', name: 'Interval ladder', deg: [1, 2, 1, 1, 3, 1, 1, 4, 1, 1, 5, 1, 1, 6, 1, 1, 7, 1, 1, 8, 1],
      at: [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14, 16, 17, 18, 20, 21, 22, 24, 25, 26], end: 28 },
    { id: 'octave', name: 'Octave + down', deg: [1, 8, 7, 6, 5, 4, 3, 2, 1] },
    { id: 'long', name: 'Long tone', deg: [1], len: [8] },
    { id: 'slide', name: 'Slide (lip trill or siren)', deg: [1, 5, 1], at: [0, 2, 4] }
  ];
  var ROUNDS = [1, 3, 5, 8], GAP_BEATS = 2, PIN_GRID = 0.5, PIN_MAX = 32, MINE_MAX = 40;
  var pin = null;        // Play it in: {phase count|play|done|rename, ...}
  var pinHtml = '', patHtml = '', delArm = 0;
  var DEG = ['1', '♭2', '2', '♭3', '3', '4', '♯4', '5', '♭6', '6', '♭7', '7'];
  var SOL = ['Do', 'Ra', 'Re', 'Me', 'Mi', 'Fa', 'Fi', 'Sol', 'Le', 'La', 'Te', 'Ti'];

  function store(k, d) { return App.store.get('vx.' + k, d); }
  function put(k, v) { App.store.set('vx.' + k, v); forget(); }
  // the graph and readouts repaint every frame: the key and the feedback
  // settings are read once per quarter second (or right after a change)
  var memo = {}, memoAt = 0;
  function cached(k, fn) {
    var now = Date.now();
    if (now - memoAt > 250) { memo = {}; memoAt = now; }
    if (!(k in memo)) memo[k] = fn();
    return memo[k];
  }
  function forget() { memo = {}; }
  function chSide() { var v = store('ch', 'right'); return v === 'left' || v === 'both' ? v : 'right'; }
  function mode() { var v = store('mode', 'scale'); return v === 'free' || v === 'hold' || v === 'mine' || (v === 'song' && App.karaoke) ? v : 'scale'; }
  function warmup() { var id = store('wu', 'five'); for (var i = 0; i < WARMUPS.length; i++) if (WARMUPS[i].id === id) return WARMUPS[i]; return WARMUPS[0]; }
  function roundsN() { var v = parseInt(store('rounds', 1), 10); return ROUNDS.indexOf(v) >= 0 ? v : 1; }
  function dirSign() { return store('dir', 'up') === 'down' ? -1 : 1; }
  function mineList() {
    var l = store('mine', []);
    return Array.isArray(l) ? l.filter(function (x) { return x && x.id && Array.isArray(x.notes) && x.notes.length; }) : [];
  }
  function mineSel() {
    var l = mineList(), id = store('mineSel', '');
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return l.length ? l[l.length - 1] : null;
  }
  function oct() { var v = parseInt(store('oct', 3), 10); return v >= 2 && v <= 5 ? v : 3; }
  function holdNote() { var v = parseInt(store('note', 57), 10); return v >= 36 && v <= 84 ? v : 57; }
  function bpm() { var v = parseInt(App.store.get('met.bpm', 90), 10) || 90; return Math.max(50, Math.min(140, v)); }
  function mod12(n) { return ((n % 12) + 12) % 12; }
  // note names spelled for the context bar's key (flats in a flat key)
  function pretty(s) { return String(s).replace(/^([A-G])#/, '$1♯').replace(/^([A-G])b/, '$1♭'); }
  // k = {root, scale}: spelled / counted in that key (a take's, a part's), else the bar's key
  function letter(m, k) {
    m = Math.round(m);
    var flat = k ? sigFor(k.root, k.scale) < 0 : keySig() < 0;
    return Theory.pcName ? pretty(Theory.pcName(mod12(m), flat)) : NAMES[mod12(m)];
  }
  function name(m, k) { m = Math.round(m); return letter(m, k) + (Math.floor(m / 12) - 1); }
  // a note as the readouts show it: letters (A3), degrees (5) or Do-Re-Mi
  function label(m, k) {
    m = Math.round(m);
    var v = naming(), d = mod12(m - (k ? k.root : keyRoot()));
    return v === 'degree' ? DEG[d] : v === 'solfege' ? SOL[d] : name(m, k);
  }
  function tol() { return cached('tol', function () { var v = parseInt(store('tol', 25), 10); return v === 10 || v === 50 ? v : 25; }); }
  function naming() { return cached('names', function () { var v = store('names', 'note'); return v === 'degree' || v === 'solfege' ? v : 'note'; }); }
  function hints() { return cached('hints', function () { return store('hints', 'on') !== 'off'; }); }
  // with no target notes: in tune = near a note OF THE KEY ('key', default) or near any note ('any')
  function against() { return cached('against', function () { return store('against', 'key') === 'any' ? 'any' : 'key'; }); }
  // ---------- the key (the context bar's; never a picker of our own) ----------
  function keyRoot() { return cached('root', function () { var r = App.store.get('fb.root', 9); return typeof r === 'number' && r >= 0 && r < 12 ? r : 9; }); }
  function keyScale() { return cached('scale', function () { var sc = App.store.get('fb.scale', 'minorPent'); return Theory.SCALES[sc] ? sc : 'major'; }); }   // nothing stored = the app's default key, A minor pentatonic
  function stepsOf(id) { return (Theory.SCALES[id] || Theory.SCALES.major || { steps: [0, 2, 4, 5, 7, 9, 11] }).steps; }
  function keySteps() { return stepsOf(keyScale()); }
  function inKey(m) { return keySteps().indexOf(mod12(Math.round(m) - keyRoot())) >= 0; }
  // the key's notes as 12 booleans by pitch class (the scoring and the tuner's mask)
  function maskOf(r, id) {
    var m = [false, false, false, false, false, false, false, false, false, false, false, false];
    stepsOf(id).forEach(function (s) { m[mod12(r + s)] = true; });
    return m;
  }
  function keyMask() { return cached('mask', function () { return maskOf(keyRoot(), keyScale()); }); }
  // the note a sung pitch is measured against when there is no target
  function refNote(midi, mask) { return against() === 'key' && mask && A() && A().keyNote ? A().keyNote(midi, mask) : Math.round(midi); }
  // the key signature: + sharps / - flats of the key's parent major
  function keySig() { return cached('sig', function () { return sigFor(keyRoot(), keyScale()); }); }
  function sigFor(r, id) {
    var maj = Theory.parentMajor(r, id);
    var N = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: Theory.FLAT_KEYS && Theory.FLAT_KEYS.has(6) ? -6 : 6, 5: -1, 10: -2, 3: -3, 8: -4, 1: -5 };
    return N[maj];
  }
  function keyName() { return Theory.keyShort ? pretty(Theory.keyShort(keyRoot(), keyScale())) : ''; }
  function nameOf(k) { return k && Theory.keyShort ? pretty(Theory.keyShort(k.root, k.scale)) : ''; }
  // how a key change moves, in singer's words ('' when it is not a plain move)
  function stepWords(a, b) {
    if (!a || !b) return '';
    var ma = maskOf(a.root, a.scale).join(), mb = maskOf(b.root, b.scale).join();
    if (a.root === b.root) return a.scale === b.scale ? '' : 'same home note';
    if (ma === mb) return 'same notes, new home note';
    if (a.scale !== b.scale) return '';
    var d = mod12(b.root - a.root); if (d > 6) d -= 12;
    var n = Math.abs(d);
    return (d > 0 ? 'up ' : 'down ') + (n === 1 ? 'a half step' : n === 2 ? 'a whole step' : n + ' half steps');
  }
  function clock(sec) { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + ('0' + sec % 60).slice(-2); }
  function sigText(n) { return n === 0 ? 'no sharps or flats' : Math.abs(n) + (n > 0 ? ' ♯' : ' ♭'); }
  function keyStaff() {
    if (typeof App.staffSVG !== 'function') return '';
    try { return App.staffSVG({ clef: oct() >= 4 ? 'treble' : 'bass', ks: keySig(), cols: [], minW: 8, tight: true }); } catch (e) { return ''; }
  }
  // ---------- auto-tune settings (shared by the live tuner and the takes) ----------
  function atSpeed() { var v = parseInt(store('atSpeed', 40), 10); return isFinite(v) ? Math.max(0, Math.min(400, v)) : 40; }
  function atAmt() { var v = parseInt(store('atAmt', 100), 10); return isFinite(v) ? Math.max(0, Math.min(100, v)) : 100; }
  function atScale() { return store('atScale', 'key') === 'chrom' ? 'chrom' : 'key'; }
  function atVib() { return store('atVib', 'on') !== 'off'; }
  // the Auto-tune switch beside Hear myself (2.8.9): Off | Natural | Strong. A choice
  // writes the same speed / amount / vibrato the sliders do, so the switch shows what the
  // sliders say. Like Hear myself it is Off on every visit (never stored).
  var AT_PRESETS = { natural: { atSpeed: 120, atAmt: 100, atVib: 'on' }, strong: { atSpeed: 10, atAmt: 100, atVib: 'off' } };
  function atLive() { return tuneOn; }
  function atStyle() { return atSpeed() > 60 ? 'natural' : 'strong'; }
  function tuneOpts() {
    var T = window.SLVoiceTune;
    return { mask: T ? T.allowed(keyRoot(), atScale() === 'key' ? keySteps() : null) : null, speed: atSpeed(), amount: atAmt() / 100, keepVibrato: atVib() };
  }
  // a take is tuned to the key(s) it was sung in (a key change inside it: each part its own key)
  function takeTuneOpts(tk) {
    var o = tuneOpts(), T = window.SLVoiceTune;
    if (T && tk && tk.rounds && tk.rounds.length > 1 && tk.keys && tk.keys.length && atScale() === 'key') {
      var k0 = tk.keys[0], gap = GAP_BEATS * (tk.beat || 0.5) / 2;
      o.keys = tk.rounds.map(function (r, i) { return { t: i ? r.t - gap : 0, mask: T.allowed(mod12(k0.root + r.shift), stepsOf(k0.scale)) }; });
      o.mask = o.keys[0].mask;
      return o;
    }
    if (T && tk && tk.keys && tk.keys.length && atScale() === 'key') {
      o.keys = tk.keys.map(function (k) { return { t: k.t, mask: T.allowed(k.root, stepsOf(k.scale)) }; });
      o.mask = o.keys[0].mask;
    }
    return o;
  }
  function speedWord(ms) { return ms <= 5 ? 'robot' : ms <= 60 ? 'tight' : ms <= 160 ? 'natural' : 'gentle'; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function ctx() { return App.getAudio(); }

  // ---------- targets ----------
  function scaleMidis() {
    var r = App.store.get('fb.root', 9), sc = App.store.get('fb.scale', 'minorPent');
    r = typeof r === 'number' && r >= 0 && r < 12 ? r : 9;
    var steps = (Theory.SCALES[sc] || Theory.SCALES.major || { steps: [0, 2, 4, 5, 7] }).steps;
    var base = 12 * (oct() + 1) + r, up = [];
    for (var i = 0; i < 5; i++) up.push(base + (i < steps.length ? steps[i] : 12 + steps[i - steps.length]));
    return up.concat(up.slice(0, 4).reverse());
  }
  // degree d (1-based, 8 = the octave) in half steps above the root
  function degSemis(d, steps) { var i = d - 1, n = steps.length; return 12 * Math.floor(i / n) + steps[((i % n) + n) % n]; }
  // ONE round of a warm-up or of My notes: notes in beats {b, l, midi} + its length in beats
  function exercise(m) {
    if (m === 'mine') {
      var ex = mineSel();
      if (!ex) return { notes: [], beats: 0 };
      return { notes: ex.notes.map(function (n) { return { b: n.b, l: n.l, midi: n.m }; }), beats: ex.beats, name: ex.name };
    }
    // the key read fresh from the store (as scaleMidis does), never the 250 ms memo
    var r = App.store.get('fb.root', 9), sc = App.store.get('fb.scale', 'minorPent');
    r = typeof r === 'number' && r >= 0 && r < 12 ? r : 9;
    if (!Theory.SCALES[sc]) sc = 'major';
    var w = warmup(), base = 12 * (oct() + 1) + r;
    var steps = w.own ? stepsOf(sc) : stepsOf(Theory.parentScale ? Theory.parentScale(sc) : sc);
    var notes = w.deg.map(function (d, i) { return { b: w.at ? w.at[i] : i, l: w.len ? w.len[i] : 1, midi: base + degSemis(d, steps) }; });
    var last = notes[notes.length - 1];
    return { notes: notes, beats: w.end || last.b + last.l, name: w.name };
  }
  // rounds that fit in one take (MAX_TAKE), at least one
  function fitRounds(want, beats, beat, lead) {
    var room = MAX_TAKE - 1.5 - lead - beats * beat;
    return Math.max(1, Math.min(want, 1 + Math.floor(room / ((beats + GAP_BEATS) * beat))));
  }
  // targets in seconds from the take's start: one bar count-in, then notes
  function makeTargets(m) {
    var beat = 60 / bpm(), lead = 4 * beat, out = [], rounds = [];
    if (m === 'hold') out.push({ t: lead, d: 4 * beat, midi: holdNote() });
    else if (m === 'scale' || m === 'mine') {
      var ex = exercise(m), n = ex.notes.length ? fitRounds(roundsN(), ex.beats, beat, lead) : 0, sg = dirSign();
      for (var r = 0; r < n; r++) {
        var at = lead + r * (ex.beats + GAP_BEATS) * beat, sh = r * sg;
        rounds.push({ t: at, shift: sh, midi: ex.notes[0].midi + sh });
        ex.notes.forEach(function (x) { out.push({ t: at + x.b * beat, d: x.l * beat * (x.l >= 2 ? 0.96 : 0.92), midi: x.midi + sh, round: r }); });
      }
    }
    return { list: out, lead: out.length || m === 'hold' ? lead : 0, beat: beat, rounds: rounds, want: m === 'scale' || m === 'mine' ? roundsN() : 1,
      end: out.length ? out[out.length - 1].t + out[out.length - 1].d + 0.6 : 0 };
  }
  // the round trip a take is judged with (its lag): the reference notes and clicks
  // come out of the app's shared context late, and the voice comes in late
  function latency() { return outDelay(ctx()) + inDelay(); }
  // what Hear myself adds (the line under it): its own context's buffers (the shared
  // one's before it opens), the input's, and the crackle guard's one block of look-ahead
  function sideDelay() {
    var c = st ? st.ctx : ctx();
    return outDelay(c) + inDelay() + (st && st.smooth ? 128 / (c.sampleRate || 48000) : 0);
  }
  function outDelay(c) { return (c.baseLatency || 0) + (c.outputLatency || 0); }
  function inDelay() {
    try {
      var tr = g && g.track, set = tr && tr.getSettings && tr.getSettings();
      if (set && set.latency) return set.latency;
    } catch (e) { /* no number */ }
    return 0;
  }

  // ---------- sound out: reference notes + count-in ----------
  // `when` is a time on the audio clock. Gives back something with stop(), so Stop can take a
  // note back (one still waiting, or one that sounds), or null (Scale Lock kept it silent).
  function tone(midi, when, dur, gain) {
    if (App.keys && App.keys.ready && App.keys.ready()) {
      try {
        // the shared piano counts from NOW (App.keys.play(midi, secondsFromNow, ...)): handed the
        // clock time, it played every note late by the age of the audio clock
        var v = App.keys.play(midi, Math.max(0, when - ctx().currentTime), dur, gain || 0.7);
        return v && v.src ? { stop: function () { hush(v); } } : null;
      } catch (e) { /* fall back */ }
    }
    var c = ctx(), o = c.createOscillator(), a = c.createGain();
    o.type = 'triangle';
    o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    a.gain.setValueAtTime(0, when);
    a.gain.linearRampToValueAtTime(0.25 * (gain || 0.7), when + 0.02);
    a.gain.setTargetAtTime(0, when + Math.max(0.05, dur - 0.08), 0.05);
    o.connect(a); a.connect(c.destination);
    o.start(when); o.stop(when + dur + 0.3);
    return o;
  }
  // take a piano note back: one that waits never sounds, one that sounds fades in 30 ms
  function hush(v) {
    try {
      var now = ctx().currentTime, p = v.gain.gain;
      if (v.at != null && v.at <= now) {
        var lvl = p.value;
        p.cancelScheduledValues(now); p.setValueAtTime(lvl, now); p.linearRampToValueAtTime(0, now + 0.03);
        v.src.stop(now + 0.04);
      } else { p.cancelScheduledValues(0); p.value = 0; v.src.stop(0); }
    } catch (e) { /* ended */ }
  }
  function click(when, accent) {
    var c = ctx(), o = c.createOscillator(), a = c.createGain();
    o.frequency.value = accent ? 1600 : 1100;
    a.gain.setValueAtTime(0.0001, when);
    a.gain.exponentialRampToValueAtTime(0.3, when + 0.002);
    a.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
    o.connect(a); a.connect(c.destination);
    o.start(when); o.stop(when + 0.08);
    return o;
  }
  // schedule count-in + reference notes from ctx time t0
  function schedule(t0, tg, withNotes) {
    var nodes = [], ref = store('ref', 'on');
    for (var b = 0; b < 4 && tg.lead; b++) nodes.push(click(t0 + b * tg.beat, b === 0));
    if (tg.list.length && (ref === 'first' || !withNotes)) {
      // hear the first note during the count-in
      nodes.push(tone(tg.list[0].midi, t0 + tg.beat * 0.0 + 0.01, tg.beat * 1.8, 0.6));
    }
    if (withNotes) tg.list.forEach(function (n) { nodes.push(tone(n.midi, t0 + n.t, n.d, 0.55)); });
    // rounds: the next round's first note sounds in the gap before it
    (tg.rounds || []).forEach(function (r, i) { if (i) nodes.push(tone(r.midi, t0 + r.t - GAP_BEATS * tg.beat, tg.beat * 1.6, 0.6)); });
    return nodes.filter(Boolean);
  }
  function cancel(nodes) { (nodes || []).forEach(function (o) { try { o.stop(); } catch (e) { /* done */ } }); }

  // ---------- input graph ----------
  function reverbIR(c) {
    var len = Math.floor(c.sampleRate * 1.1), b = c.createBuffer(2, len, c.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = b.getChannelData(ch), seed = ch + 7;
      for (var i = 0; i < len; i++) {
        seed = (seed * 16807) % 2147483647;
        d[i] = (seed / 2147483647 * 2 - 1) * Math.pow(1 - i / len, 3);
      }
    }
    return b;
  }
  function build(tapped) {
    teardown();
    var c = tapped.context, src = tapped.source;
    var x = { ctx: c, src: src, track: null };
    try { x.track = App.audioIn._t().stream.getAudioTracks()[0]; } catch (e) { /* no track handle */ }
    // force stereo: a mono device is heard on both sides
    x.up = c.createGain();
    x.up.channelCount = 2; x.up.channelCountMode = 'explicit'; x.up.channelInterpretation = 'speakers';
    src.connect(x.up);
    x.split = c.createChannelSplitter(2);
    x.up.connect(x.split);
    x.chan = c.createGain();        // the chosen side, mono
    x.chan.channelCount = 1; x.chan.channelCountMode = 'explicit';
    routeSide(x);
    // analysis + recording tap (zero-gain sink keeps it running; never audible)
    x.proc = c.createScriptProcessor(BUF, 2, 1);
    x.proc.onaudioprocess = onBlock;
    x.up.connect(x.proc);
    x.sink = c.createGain(); x.sink.gain.value = 0;
    x.proc.connect(x.sink); x.sink.connect(c.destination);
    // Hear myself is NOT in this context: it has its own (stOpen, 2.8.6)
    x.sideOn = false;
    g = x;
    ring = new Float32Array(TONE_N); ringN = 0; sinceHop = 0;
    tracker = window.SLVoiceDSP ? window.SLVoiceDSP.tracker({ gate: 0.004 }) : null;
    pool = []; poolI = 0; toneLive = []; noteNow = null;
    applySidetone();
    if (App.voicePlay) App.voicePlay.plug(x);      // my voice plays (js/voiceplay.js): the same side of the same input
  }
  function routeSide(x) {
    x = x || g;
    if (!x) return;
    try { x.split.disconnect(); } catch (e) { /* none yet */ }
    var s = chSide();
    x.chan.gain.value = s === 'both' ? 0.5 : 1;
    if (s !== 'right') x.split.connect(x.chan, 0);
    if (s !== 'left') x.split.connect(x.chan, 1);
  }
  function teardown() {
    stClose();
    if (!g) return;
    if (App.voicePlay) App.voicePlay.unplug();
    try { g.proc.onaudioprocess = null; } catch (e) { /* gone */ }
    ['proc', 'sink', 'chan', 'split', 'up'].forEach(function (k) { try { if (g[k]) g[k].disconnect(); } catch (e) { /* ok */ } });
    try { g.src.disconnect(g.up); } catch (e) { /* ok */ }
    g = null;
  }
  function sidetoneWanted() { return !!(els.stOn && els.stOn.classList.contains('active')); }
  // g.sideOn = Hear myself is wanted and running (the squeal guard and the hooks read it);
  // the sound itself is st, an AudioContext of its own
  function applySidetone() {
    if (!g) return;
    var on = sidetoneWanted() && listening;
    if (on && !g.sideOn) { g.sideOn = true; stOpen(); }
    else if (!on && g.sideOn) { g.sideOn = false; stClose(); }
    stLevels();
    routeTune();
  }

  // ---------- Hear myself: a sound engine of its own (2.8.6) ----------
  // The owner (2026-12-21): "why the mic is crackling with what my sidetone hears.
  // smooth that out". Read on his PC: the voice comes in on the UR24C at 44.1 kHz,
  // three USB hubs deep, while Windows plays on a monitor over HDMI at 48 kHz (two
  // clocks when the app's output is not the UR24C), and Hear myself rode on the
  // app's shared context, the smallest buffer the PC allows (latencyHint 0.005,
  // kept small for the keys) with a 1.1 s reverb. Fixes:
  // 1. ITS OWN AudioContext (st.ctx), opened with Hear myself On and closed with
  //    Off, at the input's own sample rate (Chrome does not resample the voice on
  //    the way in). Its buffer is ST_LAT[vx.stLat[output]]: 'interactive' (the
  //    browser's usual, ~10 ms) first; ST_HITS output underruns (playbackStats,
  //    Chrome 146+) within ST_WIN s make it one step bigger at once (stGrow, the
  //    engine is made again), and ST_CALM s without one store a step smaller for
  //    the next start. Volume (app.vol) -> 0.5 -> the app's soft clip curve, as
  //    the master does; the reverb (Room) runs only while Room > 0.
  // 2. THE CRACKLE GUARD: Chrome hands the voice from the input clock to the
  //    output clock through a small FIFO with no cushion; when it runs dry it
  //    plays a block of EXACT ZEROS (a click; many = crackle). The AudioWorklet
  //    'sl-sidetone' (js/sidetone-dsp.js + js/sidetone-worklet.js, SLSidetone)
  //    looks one render block ahead and plays a short loop of the voice over
  //    each gap; the page tells it the voice's period (stPeriod) so the loop is
  //    in tune. Every gap adds a block of delay in that FIFO, so after ST_RESET s
  //    the input node is made again at a quiet moment (ST_QUIET s): it starts
  //    with an empty FIFO. Without AudioWorklet the side goes straight through.
  // 3. #vx-lat says what it does ("Crackle guard: ...") and when the input
  //    itself clips (the UR24C's gain knob), the other crackle.
  var ST_LAT = ['interactive', 0.03, 0.06];
  var ST_WIN = 15, ST_HITS = 3, ST_CALM = 180, ST_RESET = 600, ST_QUIET = 1.5, ST_GRACE = 3000;
  var st = null;         // {ctx, stream, track, src, node, tune, side, verb, wet, out, pre, clip, lvl, ...}
  var stNote = null;     // {grew: level, at (ms)}: the buffer was made bigger
  function sideLevel() { return Math.max(0, Math.min(150, parseInt(store('stGain', 80), 10) || 0)) / 100; }
  function roomLevel() { return Math.max(0, Math.min(60, parseInt(store('stVerb', 15), 10) || 0)) / 100; }
  function volLevel() { var v = parseInt(App.store.get('app.vol', 100), 10); return (v >= 0 && v <= 100 ? v : 100) / 100; }
  function stLatLevel() {
    var m = store('stLat', {}), v = m && typeof m === 'object' ? parseInt(m[outKey()], 10) : 0;
    return v >= 0 && v < ST_LAT.length ? v : 0;
  }
  function stSaveLevel(v) {
    var m = store('stLat', {});
    if (!m || typeof m !== 'object') m = {};
    if (v > 0) m[outKey()] = v; else delete m[outKey()];
    put('stLat', m);
  }
  function stOpen() {
    if (st) return;
    var AC = window.AudioContext || window.webkitAudioContext, tin = null;
    try { tin = App.audioIn._t(); } catch (e) { /* no input service */ }
    var stream = tin && tin.stream, tr = stream && stream.getAudioTracks ? stream.getAudioTracks()[0] : null;
    if (!AC || !tr) { stFail('Hear myself could not start: the input is not open.'); return; }
    var lvl = stLatLevel(), rate = 0, c = null;
    try { rate = (tr.getSettings() || {}).sampleRate || 0; } catch (e) { /* no number */ }
    var o = { latencyHint: ST_LAT[lvl] };
    if (rate >= 8000 && rate <= 192000) o.sampleRate = rate;
    try { c = new AC(o); } catch (e) { try { c = new AC({ latencyHint: ST_LAT[lvl] }); } catch (e2) { c = null; } }
    if (!c) { stFail('Hear myself could not start a sound engine in this browser.'); return; }
    var now = performance.now();
    var s = st = { ctx: c, stream: stream, track: tr, lvl: lvl, t0: now, grace: now + ST_GRACE, resetAt: now,
      hits: [], lastHit: -Infinity, holes: 0, holesSeen: 0, gaps: [], under: 0, drops: 0, resets: 0,
      peak: 0, clipAt: 0, quietSince: 0, per: NaN, perAt: 0, vol: volLevel(), outId: null };
    // the end of the chain first: level -> volume -> soft clip -> speakers
    s.side = c.createGain(); s.side.gain.value = 0;
    s.out = c.createGain(); s.out.gain.value = s.vol;
    s.pre = c.createGain(); s.pre.gain.value = 0.5;
    s.clip = c.createWaveShaper();
    if (App.softClipCurve) s.clip.curve = App.softClipCurve(); else s.pre.gain.value = 1;
    s.clip.oversample = 'none';
    s.side.connect(s.out); s.out.connect(s.pre); s.pre.connect(s.clip); s.clip.connect(c.destination);
    stSink(s);
    try { if (c.state !== 'running') c.resume(); } catch (e) { /* waits for a tap */ }
    var mods = c.audioWorklet && typeof AudioWorkletNode !== 'undefined'
      ? c.audioWorklet.addModule('js/sidetone-dsp.js').then(function () { return c.audioWorklet.addModule('js/sidetone-worklet.js'); })
      : Promise.reject(new Error('no AudioWorklet'));
    mods.then(function () { return true; }, function () { return false; }).then(function (smooth) {
      if (st !== s) return;
      stSource(s, smooth);
      routeTune();
      stLevels();
      if (visible) paint();
    });
    s.timer = setInterval(stWatch, 1000);
  }
  // the input node (made again by stReset) and, once, the node after it
  function stSource(s, smooth) {
    var c = s.ctx;
    try { s.src = c.createMediaStreamSource(s.stream); } catch (e) { stFail('Hear myself could not open the input (' + (e && e.message || e) + ').'); return; }
    if (!s.node) {
      if (smooth) {
        try {
          s.node = new AudioWorkletNode(c, 'sl-sidetone', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
            channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers', processorOptions: { side: chSide() } });
          s.node.port.onmessage = function (e) { stHeard(s, e.data); };
        } catch (e) { s.node = null; smooth = false; }
      }
      if (!s.node) {
        // no AudioWorklet: the chosen side straight through, no crackle guard
        s.up = c.createGain(); s.up.channelCount = 2; s.up.channelCountMode = 'explicit'; s.up.channelInterpretation = 'speakers';
        s.split = c.createChannelSplitter(2); s.up.connect(s.split);
        s.node = c.createGain(); s.node.channelCount = 1; s.node.channelCountMode = 'explicit';
        stSide(s);
      }
      s.node.connect(s.side);
      s.smooth = smooth;
    }
    s.src.connect(s.smooth ? s.node : s.up);
  }
  function stSide(s) {
    s = s || st;
    if (!s || !s.node) return;
    if (s.smooth) { try { s.node.port.postMessage({ side: chSide() }); } catch (e) { /* gone */ } return; }
    try { s.split.disconnect(); } catch (e) { /* none yet */ }
    var v = chSide();
    s.node.gain.value = v === 'both' ? 0.5 : 1;
    if (v !== 'right') s.split.connect(s.node, 0);
    if (v !== 'left') s.split.connect(s.node, 1);
  }
  function stSink(s) {
    var id = App.store.get('audio.outId', '') || '';
    s.outId = id;
    var c = s.ctx;
    if (typeof c.setSinkId !== 'function' || (c.sinkId || '') === id) return;
    try { c.setSinkId(id).catch(function () { /* the system default stays */ }); } catch (e) { /* refused */ }
  }
  function stLevels() {
    var s = st;
    if (!s || !s.side) return;
    var t = s.ctx.currentTime, wet = roomLevel();
    try { s.side.gain.setTargetAtTime(s.node && g && g.sideOn ? sideLevel() : 0, t, 0.03); } catch (e) { /* closed */ }
    if (wet > 0) {
      if (s.verbOff) { clearTimeout(s.verbOff); s.verbOff = 0; }
      if (!s.verb) {
        s.verb = s.ctx.createConvolver();
        try { s.verb.buffer = reverbIR(s.ctx); } catch (e) { /* no room */ }
        s.wet = s.ctx.createGain(); s.wet.gain.value = 0;
        s.side.connect(s.verb); s.verb.connect(s.wet); s.wet.connect(s.out);
      }
      try { s.wet.gain.setTargetAtTime(wet, t, 0.05); } catch (e) { /* closed */ }
    } else if (s.verb && !s.verbOff) {
      // Room 0: fade the room out, then take it out of the chain (it costs the most)
      try { s.wet.gain.setTargetAtTime(0, t, 0.05); } catch (e) { /* closed */ }
      s.verbOff = setTimeout(function () {
        s.verbOff = 0;
        if (roomLevel() > 0 || !s.verb) return;
        try { s.side.disconnect(s.verb); } catch (e) { /* ok */ }
        try { s.verb.disconnect(); s.wet.disconnect(); } catch (e) { /* ok */ }
        s.verb = s.wet = null;
      }, 500);
    }
  }
  function stClose() {
    var s = st;
    if (!s) return;
    st = null;
    clearInterval(s.timer);
    if (s.verbOff) clearTimeout(s.verbOff);
    tuneInfo = null;
    try { s.side.gain.setTargetAtTime(0, s.ctx.currentTime, 0.01); } catch (e) { /* closed */ }
    setTimeout(function () {
      try { if (s.node && s.node.port) s.node.port.onmessage = null; } catch (e) { /* ok */ }
      ['src', 'up', 'split', 'node', 'tune', 'side', 'verb', 'wet', 'out', 'pre', 'clip'].forEach(function (k) { try { if (s[k]) s[k].disconnect(); } catch (e) { /* ok */ } });
      try { s.ctx.close(); } catch (e) { /* closed */ }
    }, 60);
  }
  function stFail(msg) {
    if (g) g.sideOn = false;
    stClose();
    if (els.stSeg) setSeg(els.stSeg, 'off');
    tuneOn = tuneHear = false;
    status(msg, true);
    if (visible) paint();
  }
  // the worklet's report, twice a second: {holes (all so far), hideSec, peak (since the last), blocks}
  function stHeard(s, d) {
    if (st !== s || !d) return;
    var now = performance.now(), n = (d.holes || 0) - s.holesSeen;
    s.holesSeen = d.holes || 0;
    if (n > 0 && now >= s.grace) { s.holes += n; s.gaps.push({ at: now, n: n }); }
    var pk = d.peak || 0;
    if (pk > s.peak) s.peak = pk;
    if (pk >= 0.99) s.clipAt = now;
    if (pk > 0.02) s.quietSince = 0; else if (!s.quietSince) s.quietSince = now;
  }
  // the voice's period in the sidetone context's samples, at most ten times a second
  function stPeriod(f) {
    var s = st;
    if (!s || !s.smooth || !s.node || f.t - s.perAt < 0.1) return;
    var p = isFinite(f.midi) && f.clarity >= 0.6 ? s.ctx.sampleRate / (440 * Math.pow(2, (f.midi - 69) / 12)) : NaN;
    if (isNaN(p) ? isNaN(s.per) : Math.abs(p - s.per) < 0.5) return;
    s.per = p; s.perAt = f.t;
    try { s.node.port.postMessage({ period: isFinite(p) ? p : null }); } catch (e) { /* gone */ }
  }
  function stHit(s, n, now) { for (var i = 0; i < n; i++) s.hits.push(now); s.lastHit = now; }
  // once a second: the output's underruns, the input's dropped frames, volume and output changes,
  // a bigger buffer, a smaller one next time, a fresh input node at a quiet moment
  function stWatch() {
    var s = st;
    if (!s) return;
    var now = performance.now(), ps = null, ts = null;
    try { ps = s.ctx.playbackStats; } catch (e) { /* older browser */ }
    if (ps && isFinite(ps.underrunEvents)) {
      var du = s.ueSeen == null ? 0 : ps.underrunEvents - s.ueSeen;
      s.ueSeen = ps.underrunEvents;
      if (du > 0 && now >= s.grace) { s.under += du; stHit(s, du, now); }
    }
    try { ts = s.track.stats; } catch (e) { /* older browser */ }
    if (ts && isFinite(ts.totalFrames) && isFinite(ts.deliveredFrames)) {
      var lost = ts.totalFrames - ts.deliveredFrames, dd = s.dropSeen == null ? 0 : lost - s.dropSeen;
      s.dropSeen = lost;
      if (dd > 0 && now >= s.grace) s.drops += dd;
    }
    var v = volLevel();
    if (v !== s.vol) { s.vol = v; try { s.out.gain.setTargetAtTime(v, s.ctx.currentTime, 0.02); } catch (e) { /* closed */ } }
    if ((App.store.get('audio.outId', '') || '') !== s.outId) stSink(s);
    if (s.ctx.state === 'suspended') { try { s.ctx.resume(); } catch (e) { /* waits for a tap */ } }
    s.hits = s.hits.filter(function (h) { return now - h < ST_WIN * 1000; });
    s.gaps = s.gaps.filter(function (x) { return now - x.at < 60000; });
    if (s.hits.length >= ST_HITS && s.lvl < ST_LAT.length - 1) { stGrow(s); return; }
    if (s.lvl > 0 && !s.calmSaved && now - Math.max(s.t0, s.lastHit) >= ST_CALM * 1000) { s.calmSaved = true; stSaveLevel(s.lvl - 1); }
    if (s.src && s.quietSince && now - s.quietSince >= ST_QUIET * 1000 && now - s.resetAt >= ST_RESET * 1000) stReset(s, now);
    if (visible) paintLat();
  }
  function stGrow(s) {
    var next = Math.min(ST_LAT.length - 1, s.lvl + 1);
    stSaveLevel(next);
    stNote = { grew: next, at: Date.now() };
    stClose();
    if (g && g.sideOn && listening) { stOpen(); stLevels(); }
    if (visible) paint();
  }
  function stReset(s, now) {
    try { s.src.disconnect(); } catch (e) { /* ok */ }
    s.src = null; s.resetAt = now; s.grace = now + ST_GRACE; s.resets++;
    stSource(s, s.smooth);
  }
  function stWords(s) {
    var now = performance.now(), side = chSide(), knob = side === 'left' ? 'input 1 ' : side === 'right' ? 'input 2 ' : '';
    if (s.clipAt && now - s.clipAt < 4000) return '<b>Your input is clipping</b> (that crackles too): turn the UR24C ' + knob + 'gain knob down a little.';
    var n = 0, w = [];
    s.gaps.forEach(function (x) { n += x.n; });
    if (s.smooth) w.push('<span class="vx-guard">Crackle guard: ' + (n ? 'smoothed ' + n + ' gap' + (n === 1 ? '' : 's') + ' in the last minute.' : 'on.') + '</span>');
    if (stNote && Date.now() - stNote.at < 120000) w.push('Your PC fell behind, so the buffer is bigger now.');
    if (s.lvl >= ST_LAT.length - 1 && s.hits.length) w.push('Still crackling? Plug headphones into the UR24C and use its <b>MIX</b> knob.');
    return w.join(' ');
  }
  function paintLat() {
    if (!els.lat) return;
    if (!listening) { els.lat.innerHTML = 'Start listening first. Use headphones.'; return; }
    var lat = Math.round(sideDelay() * 1000), tuned = !!(st && st.tune), ain = App.audioIn && App.audioIn.state;
    if (tuned && tuneInfo && isFinite(tuneInfo.latency)) lat += Math.round(tuneInfo.latency * 1000);
    var h = tuneOn && tuneFail ? '<b>' + esc(tuneFail) + '</b> ' : '';
    // tuned: the plain voice from the UR24C (or any other monitor) would double it
    if (tuned) h += '<b class="vx-tuned">Tuned to ' + esc(atScale() === 'key' ? keyName() : 'the nearest note') + '.</b> Hear two voices? Turn the UR24C <b>MIX</b> knob all the way to <b>DAW</b>. ';
    h += 'Hear myself adds about <b>' + lat + ' ms</b> of delay' + (tuned ? ' with auto-tune' : '') + (lat > 20 ? ' (you may hear an echo)' : '') +
      (tuned ? '.' : '. For zero delay, use the UR24C <b>MIX</b> knob instead.');
    if (st && g && g.sideOn) { var w = stWords(st); if (w) h += ' ' + w; }
    if (ain && ain.mic) h += ' <b>Headphones only:</b> this input is a microphone, speakers will squeal.';
    if (els.lat.innerHTML !== h) els.lat.innerHTML = h;
  }

  // ---------- headphones only + squeal guard ----------
  var SPEAKER_RE = /speaker|monitor|display|hdmi|\btv\b|realtek|samsung|built-?in|internal|laptop/i;
  function outKey() { var id = App.store.get('audio.outId', ''); return id ? String(id) : 'default'; }
  // where = a sound that comes out somewhere else ('plays': the synth, FL Studio); none = the app's own output
  function hpOk(where) { var h = store('hp', {}); return !!(h && typeof h === 'object' && h[where || outKey()]); }
  function findOutName() {
    var md = navigator.mediaDevices;
    if (!md || !md.enumerateDevices) return;
    md.enumerateDevices().then(function (list) {
      var id = outKey(), hit = null;
      list.forEach(function (d) { if (d.kind === 'audiooutput' && (d.deviceId === id || (id === 'default' && d.deviceId === 'default'))) hit = d; });
      outName = hit && hit.label ? hit.label.replace(/^Default - /, '') : '';
      if (hpAsk) paint();
    }, function () { /* no list */ });
  }
  // Hear myself on / off. Off takes Auto-tune with it: nothing plays that could be tuned
  function setHear(on) {
    setSeg(els.stSeg, on ? 'on' : 'off');
    if (!on) tuneOn = tuneHear = false;
    if (on && !listening) start().then(function () { if (listening) applySidetone(); else if (!starting) { setHear(false); paint(); } }); else applySidetone();
  }
  function setTune(v) {
    var p = AT_PRESETS[v], hearing = sidetoneWanted();
    if (!p) {
      tuneOn = false;
      if (tuneHear) setHear(false); else routeTune();
      return;
    }
    if (!hearing && !hpOk()) { tuneAsk = v; askHeadphones(); return; }
    Object.keys(p).forEach(function (k) { put(k, p[k]); });
    tuneSettingsChanged();
    tuneOn = true;
    if (hearing) routeTune(); else { tuneHear = true; setHear(true); }
  }
  function askHeadphones() { hpAsk = true; findOutName(); paint(); }
  function answerHeadphones(yes) {
    var want = tuneAsk, plays = playAsk;
    hpAsk = false; tuneAsk = ''; playAsk = '';
    if (yes) {
      var h = store('hp', {}), at = plays && App.voicePlay.to;
      if (!h || typeof h !== 'object') h = {};
      if (plays && at !== 'app') h.plays = true; else h[outKey()] = outName || true;
      put('hp', h);
      if (plays) App.voicePlay.turn(plays); else if (want) setTune(want); else setHear(true);
    }
    paint();
  }
  // feedback through speakers = a pure tone that climbs into clipping
  function guardSqueal(mono) {
    if (!g || !g.sideOn) { squeal = 0; return; }
    var pk = 0;
    for (var i = 0; i < mono.length; i++) { var a = Math.abs(mono[i]); if (a > pk) pk = a; }
    var pure = lastFrame && lastFrame.clarity >= 0.95;
    squeal = pk >= 0.97 && pure ? squeal + 1 : Math.max(0, squeal - 1);
    if (squeal >= 6) {
      squeal = 0;
      setHear(false);
      status('Hear myself stopped: it started to squeal. Use headphones, or turn the input gain down.', true);
      paint();
    }
  }

  // ---------- live auto-tune (Hear myself only) ----------
  function tuneModule(c) {
    if (c.__slVoiceTune) return c.__slVoiceTune;
    if (!c.audioWorklet || typeof AudioWorkletNode === 'undefined') {
      c.__slVoiceTune = Promise.reject(new Error('this browser has no AudioWorklet'));
    } else {
      c.__slVoiceTune = ['js/pitch-detector.js', 'js/voice-dsp.js', 'js/voice-tune.js', 'js/voice-tune-worklet.js'].reduce(function (p, u) {
        return p.then(function () { return c.audioWorklet.addModule(u); });
      }, Promise.resolve());
    }
    c.__slVoiceTune.catch(function () { /* reported by routeTune */ });
    return c.__slVoiceTune;
  }
  // the tuner sits between Hear myself's input node and its level, in Hear myself's own context
  function routeTune() {
    var s = st;
    if (!s || !s.node) return;
    var want = atLive() && !!(g && g.sideOn);
    if (want && !s.tune && !s.tuneOpening) {
      s.tuneOpening = true;
      tuneModule(s.ctx).then(function () {
        s.tuneOpening = false;
        if (st !== s || s.tune || !(atLive() && g && g.sideOn)) return;
        var n = new AudioWorkletNode(s.ctx, 'sl-voice-tune', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
          channelCount: 1, channelCountMode: 'explicit', processorOptions: tuneOpts() });
        n.port.onmessage = function (e) { tuneInfo = e.data || null; };
        try { s.node.disconnect(s.side); } catch (e) { /* ok */ }
        s.node.connect(n); n.connect(s.side);
        s.tune = n; tuneFail = '';
        paint();
      }, function (err) {
        s.tuneOpening = false;
        tuneFail = 'Live auto-tune could not start here (' + (err && err.message || err) + '). Tuning takes still works.';
        paint();
      });
    } else if (!want && s.tune) {
      try { s.node.disconnect(s.tune); } catch (e) { /* ok */ }
      try { s.tune.disconnect(); } catch (e) { /* ok */ }
      s.node.connect(s.side);
      s.tune = null; tuneInfo = null;
    }
  }
  function liveTuneUpdate() {
    if (st && st.tune) { try { st.tune.port.postMessage({ set: tuneOpts() }); } catch (e) { /* gone */ } }
  }
  function tuneSettingsChanged() {
    liveTuneUpdate();
    takes.forEach(function (t) { t.tuned = null; });
  }

  function onBlock(e) {
    var ib = e.inputBuffer, L = ib.getChannelData(0), R = ib.numberOfChannels > 1 ? ib.getChannelData(1) : L;
    var s = chSide(), n = L.length, i, pl = 0, pr = 0;
    for (i = 0; i < n; i++) { var a = Math.abs(L[i]), b = Math.abs(R[i]); if (a > pl) pl = a; if (b > pr) pr = b; }
    meter.l = Math.max(pl, meter.l * 0.85); meter.r = Math.max(pr, meter.r * 0.85);
    var mono = new Float32Array(n);
    for (i = 0; i < n; i++) mono[i] = s === 'left' ? L[i] : s === 'right' ? R[i] : (L[i] + R[i]) / 2;
    var endT = ctx().currentTime, startT = endT - n / ib.sampleRate;
    guardSqueal(mono);
    if (rec) {
      if (rec.t0 == null) rec.t0 = startT;
      rec.chunks.push(mono); rec.n += n;
      if (rec.n / ib.sampleRate > MAX_TAKE) setTimeout(function () { stopRec(); }, 0);
    }
    // nobody looks (the voice plays behind another page or window, js/voiceplay.js): the picture rests
    if ((!visible || document.hidden) && !rec && !subs.length) { ringN = 0; return; }
    // hops through the ring
    for (var off = 0; off < n; off += HOP) {
      var len = Math.min(HOP, n - off);
      ring.copyWithin(0, len);
      ring.set(mono.subarray(off, off + len), TONE_N - len);
      ringN = Math.min(TONE_N, ringN + len);
      if (ringN < BUF) continue;
      frame(ring, ib.sampleRate, startT + (off + len) / ib.sampleRate);
    }
  }
  // one hop: the newest BUF samples go to the pitch candidates, the tracker
  // decides a frame a few hops later, and the tone is read from THAT frame's
  // own TONE_N samples (kept in a small pool until then)
  function frame(buf, sr, t) {
    var rms = 0, peak = 0;
    for (var i = TONE_N - HOP; i < TONE_N; i++) { var v = buf[i]; rms += v * v; if (Math.abs(v) > peak) peak = Math.abs(v); }
    rms = Math.sqrt(rms / HOP);
    var P = window.SLPitchDetector, win = buf.subarray(TONE_N - BUF);
    var opts = { minFrequency: 65, maxFrequency: 1100, noiseFloor: 0.004, referenceA4: 440 };
    var tc = t - BUF / 2 / sr; // the window's centre
    if (!tracker || !P || !P.candidates) {
      var d = P ? P.detect(win, sr, opts) : null;
      push({ t: tc, midi: d && !d.ambiguous ? d.midiFloat : NaN, clarity: d ? d.clarity : 0, rms: rms, peak: peak, tone: null });
      return;
    }
    var c = P.candidates(win, sr, opts);
    if (!pool.length) for (var k = 0; k < 6; k++) pool.push(new Float32Array(TONE_N));
    var copy = pool[poolI]; poolI = (poolI + 1) % pool.length;
    copy.set(buf);
    var done = tracker.push({ t: tc, rms: rms, peak: peak, cands: c ? c.list : [], buf: copy, sr: sr });
    if (done) finish(done);
  }
  function finish(f) {
    var tn = null, D = window.SLVoiceDSP;
    if (D && isFinite(f.midi) && f.buf) {
      var x = D.tone(f.buf, f.sr, 440 * Math.pow(2, (f.midi - 69) / 12));
      if (x) tn = { cpp: x.cpp, h1h2: x.h1h2, ring: x.ring, centroid: x.centroid };
    }
    push({ t: f.t, midi: f.midi, clarity: f.clarity, rms: f.rms, peak: f.peak, tone: tn });
  }
  function flushTracker() { if (tracker) tracker.flush().forEach(finish); }
  // OTHER LISTENERS (2.6.x, the song tutorial's Voice view): the SAME input + pitch engine, no
  // second one. SLVocal.listen(fn) starts listening (as Start listening does) and hands every
  // frame {t, midi, clarity, rms, peak, tone} to fn; the function it returns stops that, and the
  // input closes when nobody listens any more (the Voice page open keeps it as it was).
  var subs = [];
  function listen(fn) {
    if (typeof fn !== 'function') return function () {};
    subs.push(fn);
    var p = start();
    var off = function () {
      var i = subs.indexOf(fn); if (i < 0) return;
      subs.splice(i, 1);
      if (!subs.length && !visible && !(App.voicePlay && App.voicePlay.on)) stop();
    };
    off.ready = p;
    return off;
  }
  function push(f) {
    for (var si = 0; si < subs.length; si++) { try { subs[si](f); } catch (e) { /* a listener's own trouble */ } }
    lastFrame = f;
    stPeriod(f);
    live.push(f);
    var cut = f.t - LIVE_SEC - 1;
    while (live.length && live[0].t < cut) live.shift();
    if (f.tone) { toneLive.push(f); while (toneLive.length && toneLive[0].t < f.t - 0.8) toneLive.shift(); }
    stats.push(f);
    while (stats.length && stats[0].t < f.t - STATS_SEC) stats.shift();
    liveNote(f);
    if (App.karaoke) App.karaoke.frame(f);
    if (rec && rec.t0 != null && f.t >= rec.t0 - BUF / (rec.sr || 48000)) {
      rec.frames.push({ t: f.t - rec.t0, midi: f.midi, clarity: f.clarity, rms: f.rms, peak: f.peak, tone: f.tone || null });
    }
  }
  // the note strip: each note held for 150 ms or more, with its cents
  function liveNote(f) {
    var ok = isFinite(f.midi) && f.clarity >= 0.8 && f.rms > 0.004;
    if (ok && noteNow && Math.abs(f.midi - noteNow.ref) <= 0.6) { noteNow.ms.push(f.midi); noteNow.t1 = f.t; return; }
    closeNote();
    if (ok) noteNow = { ref: Math.round(f.midi), ms: [f.midi], t0: f.t, t1: f.t };
  }
  // k = the key the note was sung in (a key change closes the note in the old key)
  function closeNote(k) {
    if (noteNow && noteNow.t1 - noteNow.t0 >= 0.15) {
      var a = noteNow.ms.slice().sort(function (x, y) { return x - y; }), med = a[a.length >> 1], r = Math.round(med);
      k = k || { root: keyRoot(), scale: keyScale() };
      var ref = refNote(med, maskOf(k.root, k.scale));
      strip.push({ midi: r, ref: ref, cents: Math.round((med - ref) * 100), d: noteNow.t1 - noteNow.t0, k: { root: k.root, scale: k.scale } });
      if (strip.length > 8) strip.shift();
    }
    noteNow = null;
  }

  // ---------- listening ----------
  function start() {
    if (listening || starting) return Promise.resolve();
    if (!App.audioIn || !App.audioIn.supported) { status('Audio input is not available in this browser.', true); return Promise.resolve(); }
    starting = true;
    status('Opening the input…');
    try { ctx().resume(); } catch (e) { /* locked until a tap */ }
    return Promise.resolve(App.audioIn.hold('vocal')).then(function () {
      starting = false;
      var t = App.audioIn.tap('vocal');
      if (!t) {
        var s = App.audioIn.state;
        App.audioIn.release('vocal');
        status(s.error || s.msg || 'The input did not open. Pick it in Settings > Sound input.', true);
        paint();
        return;
      }
      build(t);
      listening = true;
      keyLog = [{ t: 0, root: keyRoot(), scale: keyScale() }];
      stats = []; liveCard = null; liveAt = 0;
      try { App.wake.acquire('vx-listen'); } catch (e) { /* no wake */ }
      status('');
      paint();
      loop();
    }, function (err) {
      starting = false;
      status('The input did not open: ' + (err && err.message || err), true);
      paint();
    });
  }
  function stop() {
    stopRec(true);
    stopPlay();
    stopPattern();
    stopHear();
    teardown();
    if (listening || starting) { try { App.audioIn.release('vocal'); } catch (e) { /* ok */ } }
    listening = false; starting = false;
    try { App.wake.release('vx-listen'); } catch (e) { /* ok */ }
    if (els.stOn) setSeg(els.stSeg, 'off');
    tuneOn = tuneHear = false; tuneAsk = ''; playAsk = '';
    live = []; toneLive = []; noteNow = null; hpAsk = false; tracker = null;
    stats = []; liveCard = null; keyLog = [];
    if (App.voicePlay) App.voicePlay.stopped();
    paint();
  }
  // the page is left, or the window goes behind another one: the input closes, except while the voice plays (js/voiceplay.js):
  // then only what this page itself does stops
  function leave() {
    if (App.voicePlay) App.voicePlay.dark();
    if (!(App.voicePlay && App.voicePlay.on)) { stop(); return; }
    stopRec(true); stopPlay(); stopPattern(); stopHear();
    if (sidetoneWanted()) setHear(false);
    paint();
  }

  // ---------- recording ----------
  function startRec() {
    if (rec) return;
    stopPlay();
    showTake = false;
    if (pin) { status('Save or cancel your played-in notes first.', true); paint(); return; }
    if (mode() === 'mine' && !mineSel()) { status('Play your notes in first: press Play it in.', true); paint(); return; }
    var go = function () {
      if (!listening) return;
      var m = mode(), tg = makeTargets(m);
      App.emit('transport:claim', { owner: 'vocal' });
      var c = ctx(), t0 = c.currentTime + 0.12;
      rec = { t0: null, plannedT0: t0, chunks: [], n: 0, frames: [], targets: tg, mode: m, ex: m === 'scale' ? warmup().id : m === 'mine' ? (mineSel() || {}).id : null,
        exName: m === 'scale' ? warmup().name : m === 'mine' ? (mineSel() || {}).name : null, sr: c.sampleRate, at: Date.now(),
        keys: [{ t: 0, root: keyRoot(), scale: keyScale() }], song: m === 'song' && App.karaoke ? App.karaoke.mark() : null };
      liveCard = null; liveAt = 0;
      // the take's clock starts at the first captured block; targets are
      // shifted by how far the plan sits after it (set on the first block)
      rec.offset = null;
      if (tg.list.length) {
        pattern = { nodes: schedule(t0, tg, store('ref', 'on') === 'on') };
        pattern.timer = setTimeout(function () { if (rec) rec.finished = true; stopRec(); }, (tg.end + 0.3) * 1000 + 150);
        startGuide(t0, tg.list);
      }
      paint();
    };
    if (!listening) start().then(go); else go();
  }
  function stopPattern() {
    stopGuide();
    if (!pattern) return;
    cancel(pattern.nodes);
    clearTimeout(pattern.timer);
    pattern = null;
  }
  function stopRec(discard) {
    if (!rec) return;
    if (!discard) flushTracker();
    var r = rec;
    rec = null;
    stopPattern();
    if (discard || !r.n) { paint(); return; }
    var pcm = new Float32Array(r.n), o = 0;
    r.chunks.forEach(function (c) { pcm.set(c, o); o += c.length; });
    r.frames.sort(byTime);   // in time order (they always are from the input; a test may feed some)
    // targets in the take's own clock (t = 0 = first captured sample)
    var shift = r.plannedT0 - (r.t0 == null ? r.plannedT0 : r.t0);
    var tl = r.targets.list.map(function (n) { var o = { t: n.t + shift, d: n.d, midi: n.midi }; if (n.round != null) o.round = n.round; return o; });
    var take = { id: 'tk' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at: r.at, mode: r.mode, ex: r.ex, exName: r.exName, sr: r.sr, pcm: pcm,
      frames: r.frames, targets: tl, beat: r.targets.beat, kept: false, keys: r.keys, lag: latency(),
      rounds: (r.targets.rounds || []).map(function (x) { return { t: x.t + shift, shift: x.shift, midi: x.midi }; }) };
    // karaoke: where in the song the take's t = 0 is (js/karaoke.js keeps a take as the melody)
    if (r.song) take.song = { id: r.song.id, pos0: r.song.pos + ((r.t0 == null ? r.plannedT0 : r.t0) - r.song.ctxAt) };
    take.card = scoreTake(take);
    take.done = !!r.finished || !tl.length;
    addTake(take);
    recordProgress(take);
    showTake = true;
    paint();
  }
  function addTake(take) {
    takes.unshift(take);
    // drop the oldest unkept beyond the cap
    while (takes.length > MAX_TAKES) {
      var idx = -1;
      for (var i = takes.length - 1; i >= 0; i--) if (!takes[i].kept) { idx = i; break; }
      if (idx < 0) break;
      takes.splice(idx, 1);
    }
    sel = take.id;
    card = take.card;
    var h = store('hist', []);
    if (!Array.isArray(h)) h = [];
    var c = take.card;
    h.push({ at: take.at, mode: take.mode, ex: take.ex || undefined, rounds: take.rounds && take.rounds.length > 1 ? take.rounds.length : undefined,
      grade: c.grade, inTune: c.inTune, offset: c.offset, landing: c.landing, wobble: c.wobble, notes: c.notes,
      subs: c.subs || undefined, falls: c.falls || undefined });
    if (h.length > 200) h = h.slice(-200);
    put('hist', h);
  }
  function takeById(id) { for (var i = 0; i < takes.length; i++) if (takes[i].id === id) return takes[i]; return null; }
  // ---------- scoring: takes + the live card ----------
  function byTime(a, b) { return a.t - b.t; }
  // the key timeline as the scorer reads it (null = measure against any note)
  function keysFor(list) {
    if (against() !== 'key' || !list || !list.length) return null;
    return list.map(function (k) { return { t: k.t, mask: maskOf(k.root, k.scale) }; });
  }
  function scoreTake(tk) {
    var tl = tk.targets;
    var c = A().score(tk.frames, tl, { lag: tk.lag != null ? tk.lag : latency(), timed: tl.length > 1, tol: tol(), keys: tl.length ? null : keysFor(tk.keys) });
    return withRounds(c, tl, tk.rounds || [], null, tk.keys && tk.keys[0]);
  }
  // ---------- rounds (2.8.1) ----------
  // each round's notes from the card (perNote lines up with the targets scored)
  function roundsOf(c, tl, plan) {
    if (!c || !c.perNote || !tl || !tl.length || tl[0].round == null) return [];
    var by = [];
    c.perNote.forEach(function (s, i) {
      var tg = tl[i];
      if (!tg || tg.round == null) return;
      var R = by[tg.round] || (by[tg.round] = { r: tg.round, midi: tg.midi, top: tg.midi, bot: tg.midi, notes: 0, sung: 0, w: 0, fr: 0, ow: 0, of: 0 });
      R.notes++; R.top = Math.max(R.top, tg.midi); R.bot = Math.min(R.bot, tg.midi);
      if (!s.sung) return;
      R.sung++;
      // in tune and the offset are read once the note landed (2.8.6): weigh them by those frames
      var fw = s.homeFrames != null ? s.homeFrames : s.frames;
      if (s.inTune != null && isFinite(s.inTune)) { R.w += s.inTune * fw; R.fr += fw; }
      if (s.offset != null && isFinite(s.offset)) { R.ow += s.offset * fw; R.of += fw; }
    });
    return by.filter(Boolean).map(function (R) {
      var it = R.fr ? R.w / R.fr : null;
      return { r: R.r, midi: R.midi, top: R.top, bot: R.bot, notes: R.notes, sung: R.sung, shift: plan && plan[R.r] ? plan[R.r].shift || 0 : 0,
        pct: R.sung ? (it == null ? 0 : it) * R.sung / R.notes : 0, offset: R.of ? R.ow / R.of : null };
    });
  }
  function withRounds(c, tl, plan, now, k0) {
    if (!c) return c;
    c.rounds = roundsOf(c, tl, plan);
    c.roundsPlanned = plan ? plan.length : 0;
    c.roundNow = now;
    c.roundKey = k0 ? { root: k0.root, scale: k0.scale } : null;
    var t = roundTip(c);
    if (t) c.tip = t;
    return c;
  }
  // a round that stands out names itself in the tip (not over an input problem)
  function roundTip(c) {
    var rs = (c.rounds || []).filter(function (r) { return r.r !== c.roundNow && r.notes; });
    if (rs.length < 2 || !c.voicedSec || c.voicedSec < 0.3 || c.clipped > 3 || (c.snr != null && c.snr < 18)) return null;
    var best = rs[0], worst = rs[0];
    rs.forEach(function (r) { if (r.pct > best.pct) best = r; if (r.pct <= worst.pct) worst = r; });
    if (best.pct - worst.pct < 0.15) return null;
    var nm = 'Round ' + (worst.r + 1) + ' (' + rname(c, worst) + ')';
    if (worst.sung < worst.notes / 2) return nm + ' was mostly not sung. Take a breath in the gap, then come in on its first note.';
    if (worst.offset != null && worst.offset < -15) return nm + ' went flat. Take a breath before it and think of the notes a little higher.';
    if (worst.offset != null && worst.offset > 15) return nm + ' went sharp. Relax your throat there and do not push.';
    return nm + ' was the hardest one. Sing that round again, slower, before going on.';
  }
  // a note of round r, spelled in that round's own key (a half step up from A major = B♭ major)
  function rname(c, r, m) {
    var k = c.roundKey;
    return name(m == null ? r.midi : m, k ? { root: mod12(k.root + (r.shift || 0)), scale: k.scale } : null);
  }
  // how far the rounds that went well reach: up to the top note, or down to the bottom note
  function reach(c) {
    var good = (c.rounds || []).filter(function (r) { return r.r !== c.roundNow && r.pct >= 0.7; });
    if (!good.length || (c.rounds || []).length < 2) return '';
    var down = (c.rounds[1] && c.rounds[1].midi < c.rounds[0].midi), pick = good[0];
    good.forEach(function (r) { if (down ? r.bot < pick.bot : r.top > pick.top) pick = r; });
    return 'In tune (70%+) ' + (down ? 'down to ' : 'up to ') + rname(c, pick, down ? pick.bot : pick.top) + '.';
  }
  function roundsHtml(c) {
    var rs = c.rounds || [], planned = c.roundsPlanned || 0;
    if (planned < 2 && rs.length < 2) return '';
    var html = rs.map(function (r) {
      var now = r.r === c.roundNow, p = Math.round(r.pct * 100), b = r.pct >= 0.8 ? 'good' : r.pct >= 0.6 ? 'ok' : 'bad';
      return '<div class="vx-rd' + (now ? ' now' : ' ' + b) + '" data-round="' + r.r + '"><span class="vx-rdn">' + (r.r + 1) + ' · ' + esc(rname(c, r)) + '</span>' +
        '<span class="vx-rdt"><i style="width:' + (now ? 0 : Math.max(2, p)) + '%"></i></span><b>' + (now ? 'now' : p + '%') + '</b></div>';
    }).join('');
    if (c.roundNow != null && !rs.some(function (r) { return r.r === c.roundNow; })) {
      html += '<div class="vx-rd now" data-round="' + c.roundNow + '"><span class="vx-rdn">' + (c.roundNow + 1) + '</span><span class="vx-rdt"><i></i></span><b>now</b></div>';
    }
    var rc = reach(c);
    return '<div class="vx-rounds"><span class="vx-sl">Rounds' + (planned > 1 ? ' · ' + planned : '') + '</span>' + html +
      (rc ? '<p class="vx-reach">' + esc(rc) + '</p>' : '') + '</div>';
  }
  // the settings changed: every take is scored again (vx.hist keeps the first score)
  function rescore() {
    takes.forEach(function (t) { t.card = scoreTake(t); });
    var tk = takeById(sel); card = tk ? tk.card : null;
    liveAt = 0; cardHtml = '';
  }
  // the key of a take at time t
  function keyOfTake(tk, t) {
    var ks = tk && tk.keys, k = ks && ks[0];
    if (!k) return null;
    for (var i = 1; i < ks.length; i++) { if (ks[i].t <= t) k = ks[i]; else break; }
    return { root: k.root, scale: k.scale };
  }
  // the card while you sing: the take so far (recording) or your last STATS_SEC s
  function liveScore() {
    var An = A();
    if (!An) return null;
    if (rec) {
      if (rec.t0 == null) return null;
      var now = ctx().currentTime - rec.t0, sh = rec.plannedT0 - rec.t0, lag = latency();
      // the targets that started, cut at now (the note sounding now counts what you sang of it)
      var tl = [];
      rec.targets.list.forEach(function (n) {
        var t = n.t + sh, d = Math.min(n.d, now - lag - t);
        if (d >= 0.25) { var o = { t: t, d: d, midi: n.midi }; if (n.round != null) o.round = n.round; tl.push(o); }
      });
      if (rec.targets.list.length && !tl.length) return null;   // the count-in
      var rn = null, rs = rec.targets.rounds || [];
      for (var i = 0; i < rs.length; i++) if (now - lag >= rs[i].t + sh - GAP_BEATS * rec.targets.beat) rn = i;
      return withRounds(An.score(rec.frames.slice().sort(byTime), tl, { lag: lag, timed: tl.length > 1, tol: tol(), keys: tl.length ? null : keysFor(rec.keys) }),
        tl, rs, rs.length > 1 ? rn : null, rec.keys && rec.keys[0]);
    }
    if (!stats.length) return null;
    var base = Infinity;
    stats.forEach(function (f) { if (f.t < base) base = f.t; });
    var fr = stats.map(function (f) { return { t: f.t - base, midi: f.midi, clarity: f.clarity, rms: f.rms, peak: f.peak, tone: f.tone || null }; }).sort(byTime);
    var ks = keyLog.map(function (k) { return { t: k.t - base, root: k.root, scale: k.scale }; });
    return An.score(fr, [], { tol: tol(), keys: keysFor(ks.length ? ks : [{ t: 0, root: keyRoot(), scale: keyScale() }]) });
  }
  // what the score card shows: the take you are looking at, else live while you sing
  function reviewing() { return !rec && (play || ((showTake || !listening) && sel)) ? (play ? play.take : takeById(sel)) : null; }
  function cardView() {
    var rv = reviewing();
    if (rv) return { c: rv.card, head: 'Your take' };
    if (rec) return { c: liveCard, head: 'Live: this take so far', live: true };
    if (listening) return { c: liveCard, head: 'Live: last ' + STATS_SEC + ' seconds', live: true };
    return { c: card, head: 'Your take' };
  }


  // ---------- My notes: Play it in (2.8.1) ----------
  // the click is heard this late: a note played with it lands this late too
  function outLag() { var c = ctx(); return (c.baseLatency || 0) + (c.outputLatency || 0); }
  // raw notes {on, off (s, null = still held), m} -> one round in beats:
  // snapped to PIN_GRID, one note at a time (the same start keeps the top
  // note, a note ends where the next one starts), whole empty beats before
  // the first note dropped, the length rounded up to whole bars
  function quantize(raw, beat, t0, endAt) {
    var G = PIN_GRID, out = [];
    (raw || []).forEach(function (n) {
      if (!n || !isFinite(n.on) || !isFinite(n.m)) return;
      var b = (n.on - t0) / beat, e = ((n.off != null && isFinite(n.off) ? n.off : endAt) - t0) / beat;
      var qb = Math.max(0, Math.round(b / G) * G), qe = Math.round(e / G) * G;
      out.push({ b: qb, l: Math.max(G, qe - qb), m: Math.round(n.m) });
    });
    out.sort(function (x, y) { return x.b - y.b || y.m - x.m; });
    var mono = [];
    out.forEach(function (n) { if (!mono.length || mono[mono.length - 1].b !== n.b) mono.push(n); });
    if (!mono.length) return { notes: [], beats: 0 };
    for (var i = 0; i + 1 < mono.length; i++) mono[i].l = Math.min(mono[i].l, mono[i + 1].b - mono[i].b);
    var lead = Math.floor(mono[0].b);
    mono.forEach(function (n) { n.b -= lead; });
    var last = mono[mono.length - 1];
    return { notes: mono, beats: Math.max(4, Math.ceil((last.b + last.l) / 4 - 1e-9) * 4) };
  }
  function startPin() {
    if (rec) return;
    cancelPin(); stopPlay();
    App.emit('transport:claim', { owner: 'vocal' });
    var c = ctx();
    try { c.resume(); } catch (e) { /* ok */ }
    var beat = 60 / bpm(), at = c.currentTime + 0.15;
    pin = { phase: 'count', t0: at + 4 * beat, beat: beat, notes: [], held: {}, nextClick: at, n: 0, last: null, result: null, name: '' };
    pin.timer = setInterval(pinTick, 25);
    status('');
    paint();
  }
  function pinTick() {
    if (!pin || !pin.timer) return;
    var real = ctx().currentTime;
    if (pin.nextClick < real - 0.05) { var k = Math.ceil((real - pin.nextClick) / pin.beat); pin.nextClick += k * pin.beat; pin.n += k; } // a stall: never click in the past
    while (pin.nextClick < real + 0.1) { click(pin.nextClick, pin.n % 4 === 0); pin.nextClick += pin.beat; pin.n++; }
    var now = real - outLag();
    if (pin.phase === 'count' && now >= pin.t0) { pin.phase = 'play'; paintPin(); }
    if (pin.phase !== 'play') return;
    var beats = (now - pin.t0) / pin.beat, held = Object.keys(pin.held).length;
    if (!pin.notes.length && beats > 8) endPin('none');
    else if (pin.notes.length && !held && pin.last != null && (now - pin.last) / pin.beat > 4) endPin();
    else if (beats >= PIN_MAX) endPin();
  }
  // a key on the LUMI / MODX / any keyboard while playing in
  function pinNote(d) {
    if (!pin || (pin.phase !== 'count' && pin.phase !== 'play') || !d || d.silent || d.part === 'chord' || typeof d.midi !== 'number') return;
    var now = ctx().currentTime - outLag();
    if (d.on) {
      if (d.blocked) return;                                   // Scale Lock kept it silent: not in the exercise either
      if (now < pin.t0 - PIN_GRID * pin.beat / 2) return;      // still counting in
      pin.held[d.midi] = pin.notes.length;
      pin.notes.push({ on: now, off: null, m: d.sung == null ? d.midi : d.sung });      // (a hummed chord: the note as it was hummed)
      pin.last = now;
    } else {
      var i = pin.held[d.midi];
      if (i == null) return;
      delete pin.held[d.midi];
      pin.notes[i].off = now;
      pin.last = now;
    }
    paintPin();
  }
  function endPin(why) {
    if (!pin || (pin.phase !== 'count' && pin.phase !== 'play')) return;
    clearInterval(pin.timer); pin.timer = 0;
    var r = quantize(pin.notes, pin.beat, pin.t0, ctx().currentTime - outLag());
    if (!r.notes.length) {
      pin = null;
      status(why === 'none' ? 'Nothing played. Press Play it in, wait for the 4 clicks, then play your notes.' : 'Nothing played in.', true);
      paint();
      return;
    }
    pin.result = r; pin.phase = 'done'; pin.name = 'My notes ' + (mineList().length + 1);
    paint();
    try { var inp = els.pin.querySelector('#vx-pinname'); if (inp) inp.focus({ preventScroll: true }); } catch (e) { /* ok */ }
  }
  function cancelPin() {
    if (!pin) return;
    if (pin.timer) clearInterval(pin.timer);
    pin = null;
  }
  function savePin() {
    if (!pin || (pin.phase !== 'done' && pin.phase !== 'rename')) return;
    var inp = els.pin.querySelector('#vx-pinname'), nm = String(inp ? inp.value : '').replace(/\s+/g, ' ').trim().slice(0, 40);
    var list = mineList();
    if (pin.phase === 'rename') {
      list.forEach(function (x) { if (x.id === pin.id && nm) x.name = nm; });
      put('mine', list);
    } else {
      var ex = { id: 'ex' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: nm || pin.name, notes: pin.result.notes, beats: pin.result.beats, bpm: bpm(), at: Date.now() };
      list.push(ex);
      if (list.length > MINE_MAX) list = list.slice(-MINE_MAX);
      put('mine', list); put('mineSel', ex.id); put('mode', 'mine');
    }
    pin = null;
  }

  // ---------- fits the rest of the app ----------
  // LUMI / key lights: the sounding target + the next one, through the ONE
  // keybed guide every practice page uses (cleared when the take ends)
  function startGuide(t0, list) {
    stopGuide();
    if (!App.midi || typeof App.midi.guide !== 'function') return;
    guideTimer = setInterval(function () {
      var now = ctx().currentTime - t0, i = -1, j = -1;
      for (var k = 0; k < list.length; k++) {
        if (now >= list[k].t - 0.05 && now < list[k].t + list[k].d) { i = k; break; }
        if (list[k].t > now) { j = k; break; }
      }
      var cur = i >= 0 ? [list[i].midi] : [], nx = list[i >= 0 ? i + 1 : j];
      var next = nx && (!cur.length || nx.midi !== cur[0]) ? [nx.midi] : [];
      var key = cur.join() + '|' + next.join();
      if (key !== guideKey) { guideKey = key; try { App.midi.guide(cur, next); } catch (e) { /* no keybed */ } }
    }, 25);
  }
  function stopGuide() {
    if (guideTimer) { clearInterval(guideTimer); guideTimer = 0; }
    if (guideKey) { guideKey = ''; try { App.midi.guide([], []); } catch (e) { /* ok */ } }
  }
  // Voice takes count like any other practice: singing time (only the time
  // you actually sang) goes to the voice ledger, so the streak, daily goal and
  // a Practice Plan "sing" block all see it. Notes in tune = matched.
  function recordProgress(take) {
    var P = App.practiceProgress, c = take.card;
    if (!P || !c || !c.voicedSec || c.voicedSec < 1) return;
    var end = Date.now(), dur = take.pcm.length / take.sr, start = Math.round(end - dur * 1000);
    var secs = Math.min(c.voicedSec, dur);
    var good = c.perNote.filter(function (n) { return n.sung && n.inTune >= 0.5; }).length;
    var day = P.dayKey ? P.dayKey(start) : new Date(start).toISOString().slice(0, 10);
    var expected = c.free ? c.notes : take.targets.length;
    try {
      var r = P.recordSession({ id: 'vx-' + take.id, instrument: 'voice', startedAt: start, endedAt: end, engagedSeconds: secs,
        segments: [{ date: day, startedAt: start, endedAt: end, engagedSeconds: secs }], mode: 'voice',
        status: take.done ? 'complete' : 'stopped', expected: expected, matched: Math.min(good, expected), missed: c.free ? 0 : c.missed });
      if (r && r.ok) App.emit('practiceprogress:changed', { instrument: 'voice' });
    } catch (e) { /* progress is best effort; the take is kept */ }
  }

  // ---------- playback ----------
  // the selected take, tuned with today's auto-tune settings (cached until they change)
  function tunedOf(tk) {
    var T = window.SLVoiceTune;
    if (!tk || !T) return null;
    var o = takeTuneOpts(tk), key = JSON.stringify(o);
    if (tk.tuned && tk.tuned.key === key) return tk.tuned;
    var r = T.render(tk.pcm, tk.sr, tk.frames, o);
    tk.tuned = { key: key, pcm: r.pcm, plan: r.plan };
    return tk.tuned;
  }
  function playTake(id, withNotes, tuned) {
    var tk = takeById(id);
    if (!tk) return;
    var pcm = tuned ? tunedOf(tk).pcm : tk.pcm;
    stopPlay();
    if (rec) stopRec();
    App.emit('transport:claim', { owner: 'vocal' });
    var c = ctx();
    try { c.resume(); } catch (e) { /* ok */ }
    var b = c.createBuffer(1, pcm.length, tk.sr);
    b.getChannelData(0).set(pcm);
    var s = c.createBufferSource(), a = c.createGain();
    s.buffer = b; a.gain.value = 1;
    s.connect(a); a.connect(c.destination);
    var t0 = c.currentTime + 0.05, nodes = [];
    s.start(t0);
    if (withNotes) tk.targets.forEach(function (n) { var o = tone(n.midi, t0 + n.t, n.d, 0.45); if (o) nodes.push(o); });
    play = { src: s, t0: t0, take: tk, nodes: nodes, dur: b.duration, tuned: !!tuned, withNotes: !!withNotes };
    s.onended = function () { if (play && play.src === s) { play = null; paint(); } };
    sel = id; card = tk.card; showTake = true;
    paint();
    loop();
  }
  function stopPlay() {
    if (!play) return;
    try { play.src.stop(); } catch (e) { /* ended */ }
    cancel(play.nodes);
    play = null;
  }
  // Hear the notes (the button, H, and the top bar's Play when there is no take): one round
  // of the pattern. Tracked, so Stop, another transport or leaving the page ends it.
  function hearNotes() {
    if (pinLive()) return;
    if (mode() === 'song') { status('Spotify song: the song is the guide. Play it in Spotify and sing along.'); return; }
    var tg = makeTargets(mode() === 'free' ? 'hold' : mode()), t0 = ctx().currentTime + 0.05;
    if (!tg.list.length) { status('Play your notes in first: press Play it in.', true); return; }
    try { ctx().resume(); } catch (e) { /* ok */ }
    App.emit('transport:claim', { owner: 'vocal' });
    stopHear();
    // one round: hear the pattern (Record sings every round)
    var h = { nodes: [], timer: 0 }, end = 0;
    tg.list.forEach(function (n) {
      if (n.round) return;
      var o = tone(n.midi, t0 + n.t - tg.lead, n.d, 0.6);
      if (o) h.nodes.push(o);
      end = Math.max(end, n.t - tg.lead + n.d);
    });
    h.timer = setTimeout(function () { if (hearing === h) { hearing = null; tpNote(); } }, (end + 0.35) * 1000);
    hearing = h;
    tpNote();
  }
  function stopHear() {
    if (!hearing) return;
    clearTimeout(hearing.timer);
    cancel(hearing.nodes);
    hearing = null;
    tpNote();
  }
  function pinLive() { return !!(pin && (pin.phase === 'count' || pin.phase === 'play')); }

  // ---------- WAV ----------
  function wav(tk, pcm) {
    pcm = pcm || tk.pcm;
    var n = pcm.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    function w(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, tk.sr, true); v.setUint32(28, tk.sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, 'data'); v.setUint32(40, n * 2, true);
    for (var i = 0; i < n; i++) { var s = Math.max(-1, Math.min(1, pcm[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
    return new Blob([buf], { type: 'audio/wav' });
  }
  function saveWav(id, tuned) {
    var tk = takeById(id);
    if (!tk) return;
    var a = document.createElement('a'), d = new Date(tk.at);
    a.href = URL.createObjectURL(wav(tk, tuned ? tunedOf(tk).pcm : null));
    a.download = 'soundLAB voice ' + d.toISOString().slice(0, 16).replace('T', ' ').replace(':', '-') + (tuned ? ' tuned' : '') + '.wav';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }

  // ---------- drawing ----------
  function css(v, d) { try { return getComputedStyle(document.documentElement).getPropertyValue(v).trim() || d; } catch (e) { return d; } }
  function bandOf(c) { var a = Math.abs(c), t = tol(); return a <= t ? 'good' : a <= 2 * t ? 'ok' : 'bad'; }
  function colorFor(c) { var b = bandOf(c); return b === 'good' ? css('--sl-ok', '#5fd38d') : b === 'ok' ? css('--warn', '#f3c349') : css('--sl-bad', '#ff6b6b'); }
  function nearestTarget(list, t) {
    for (var i = 0; i < list.length; i++) if (t >= list[i].t && t < list[i].t + list[i].d + 0.05) return list[i];
    return null;
  }
  // the key's parts on the graph, in graph time: [{a, b, change, root, scale, mask}], at least one.
  // A take keeps its own key(s); live = the key log; else the bar's key.
  function keySegs(review, t0, t1, tnow) {
    var list = null, out = [];
    if (review) list = review.keys && review.keys.length ? review.keys : null;
    else if (rec && rec.t0 != null) list = rec.keys;
    else if (listening && keyLog.length) list = keyLog.map(function (k) { return { t: k.t - tnow + LIVE_SEC, root: k.root, scale: k.scale }; });
    if (!list || !list.length) list = [{ t: t0, root: keyRoot(), scale: keyScale() }];
    for (var i = 0; i < list.length; i++) {
      var a = i ? list[i].t : -Infinity, b = i + 1 < list.length ? list[i + 1].t : Infinity;
      if (b <= t0 || a >= t1) continue;
      out.push({ a: Math.max(t0, a), b: Math.min(t1, b), change: i > 0 && a > t0, root: list[i].root, scale: list[i].scale, mask: maskOf(list[i].root, list[i].scale) });
    }
    if (!out.length) { var L = list[list.length - 1]; out.push({ a: t0, b: t1, change: false, root: L.root, scale: L.scale, mask: maskOf(L.root, L.scale) }); }
    return out;
  }
  function segAt(segs, t) { var s = segs[0]; for (var i = 1; i < segs.length; i++) { if (segs[i].a <= t) s = segs[i]; else break; } return s; }
  function draw() {
    var cv = els.graph;
    if (!cv) return;
    var w = cv.clientWidth || 600, h = cv.clientHeight || 260, dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    var x2 = cv.getContext('2d');
    x2.setTransform(dpr, 0, 0, dpr, 0, 0);
    x2.clearRect(0, 0, w, h);
    // what to show: the selected take (review / playback) or the live line
    var review = reviewing();
    var frames, tlist, t0, t1, now = null, tnow = 0, marks = [], mk0 = null;
    if (review) {
      frames = review.frames; tlist = review.targets; marks = review.rounds || []; mk0 = review.keys && review.keys[0];
      t0 = 0; t1 = Math.max(1, review.pcm.length / review.sr);
      if (play) now = ctx().currentTime - play.t0;
    } else if (rec && rec.t0 != null) {
      frames = rec.frames;
      var sh = rec.plannedT0 - rec.t0;
      tlist = rec.targets.list.map(function (n) { return { t: n.t + sh, d: n.d, midi: n.midi }; });
      now = ctx().currentTime - rec.t0;
      t1 = Math.max(LIVE_SEC, now + 0.5); t0 = t1 - LIVE_SEC;
      if (tlist.length) { t0 = Math.max(0, Math.min(t0, tlist[0].t - 0.5)); t1 = Math.max(t1, tlist[tlist.length - 1].t + tlist[tlist.length - 1].d + 0.5); }
      // a long take (rounds, a long warm-up): the graph follows you, 40 % back and 60 %
      // ahead, about 40 px a second (a phone shows 6 s, a wide window up to 16 s)
      var span = Math.max(6, Math.min(16, (w - 44) / 40));
      if (tlist.length && t1 - t0 > span + 2) { t0 = Math.max(0, now - span * 0.4); t1 = t0 + span; }
      marks = (rec.targets.rounds || []).map(function (r) { return { t: r.t + sh, midi: r.midi, shift: r.shift }; });
      mk0 = rec.keys && rec.keys[0];
    } else {
      tnow = listening ? ctx().currentTime : 0;
      frames = live.map(function (f) { return { t: f.t - tnow + LIVE_SEC, midi: f.midi, clarity: f.clarity, rms: f.rms }; });
      tlist = mode() === 'hold' ? [{ t: 0, d: LIVE_SEC, midi: holdNote() }] : [];
      t0 = 0; t1 = LIVE_SEC;
    }
    var gate = A() ? A().gateFor(frames) : 0.004;
    var sung = frames.filter(function (f) { return isFinite(f.midi) && f.clarity >= 0.8 && f.rms >= gate; });
    // pitch window
    var ms = tlist.map(function (n) { return n.midi; }).concat(sung.map(function (f) { return f.midi; }));
    var lo, hi;
    if (ms.length) { lo = Math.min.apply(null, ms); hi = Math.max.apply(null, ms); }
    else { var ex0 = mode() === 'scale' || mode() === 'mine' ? exercise(mode()).notes : []; lo = ex0.length ? ex0[0].midi : holdNote(); hi = lo + 7; }
    lo = Math.floor(lo) - 3; hi = Math.ceil(hi) + 3;
    if (hi - lo < 10) { var mid = (hi + lo) / 2; lo = Math.floor(mid - 5); hi = lo + 10; }
    var padL = 38;
    var X = function (t) { return padL + (t - t0) / (t1 - t0) * (w - padL - 6); };
    var Y = function (m) { return h - 6 - (m - lo) / (hi - lo) * (h - 12); };
    // the key's lanes: in-key rows shaded, the tonic in the accent, each part
    // of the graph in its own key; labels (the key at the right edge) as the
    // readouts name notes (letters / degrees / Do-Re-Mi)
    x2.font = '11px ' + css('--sl-font-body', 'sans-serif');
    x2.textBaseline = 'middle';
    var laneH = (h - 12) / (hi - lo), lastLab = -99, line = css('--sl-line', 'rgba(255,255,255,.08)'), m;
    var segs = keySegs(review, t0, t1, tnow), lastSeg = segs[segs.length - 1];
    segs.forEach(function (sg) {
      var xa = sg.a <= t0 ? padL : X(sg.a), xb = sg.b >= t1 ? w : X(sg.b);
      for (var mm = lo; mm <= hi; mm++) {
        var ik = sg.mask[mod12(mm)], tonic = mod12(mm - sg.root) === 0;
        if (ik) {
          x2.fillStyle = tonic ? css('--sl-accent-soft', 'rgba(255,171,71,.18)') : line;
          x2.globalAlpha = tonic ? 0.55 : 0.5;
          x2.fillRect(xa, Y(mm) - laneH / 2, xb - xa, laneH);
        }
        x2.strokeStyle = line;
        x2.globalAlpha = tonic ? 0.9 : ik ? 0.45 : 0.15;
        x2.beginPath(); x2.moveTo(xa, Y(mm)); x2.lineTo(xb, Y(mm)); x2.stroke();
        x2.globalAlpha = 1;
      }
    });
    for (m = lo; m <= hi; m++) {
      if (lastSeg.mask[mod12(m)] && Math.abs(Y(m) - lastLab) >= 12) {
        x2.fillStyle = mod12(m - lastSeg.root) === 0 ? css('--sl-accent', '#ffab47') : css('--sl-ink-muted', '#999');
        x2.fillText(label(m, lastSeg), 2, Y(m));
        lastLab = Y(m);
      }
    }
    // a key change: an accent line where it happened + the new key's name
    segs.forEach(function (sg) {
      if (!sg.change) return;
      var x = X(sg.a);
      x2.save();
      x2.strokeStyle = css('--sl-accent', '#ffab47'); x2.lineWidth = 2; x2.setLineDash([5, 4]);
      x2.beginPath(); x2.moveTo(x, 0); x2.lineTo(x, h); x2.stroke();
      x2.setLineDash([]);
      x2.font = '600 12px ' + css('--sl-font-body', 'sans-serif');
      var txt = '→ ' + nameOf(sg), tw = x2.measureText(txt).width;
      var tx = x + 6 + tw > w - 4 ? x - 6 - tw : x + 6;
      x2.fillStyle = css('--sl-bg-raised', '#1c1a1f'); x2.globalAlpha = 0.85;
      x2.fillRect(tx - 3, 3, tw + 6, 18);
      x2.globalAlpha = 1; x2.fillStyle = css('--sl-accent', '#ffab47'); x2.textBaseline = 'middle';
      x2.fillText(txt, tx, 12);
      x2.restore();
    });
    // rounds (2.8.1): a dashed line before each round after the first + its name,
    // as long as the room up to the next round allows ("Round 3 · B3", "3 · B3", "3",
    // or none): two names never cover each other
    if (marks.length > 1) {
      x2.save();
      x2.font = '600 12px ' + css('--sl-font-body', 'sans-serif'); x2.textBaseline = 'middle';
      var mx = marks.map(function (r, i) { var gx = i ? r.t - 0.3 : r.t; return gx < t0 - 1 || gx > t1 ? null : X(Math.max(t0, gx)); });
      var labEnd = -1;
      marks.forEach(function (r, i) {
        var x = mx[i];
        if (x == null) return;
        if (i) {
          x2.strokeStyle = css('--sl-ink-muted', '#999'); x2.lineWidth = 1.5; x2.setLineDash([4, 4]);
          x2.beginPath(); x2.moveTo(x, 0); x2.lineTo(x, h); x2.stroke(); x2.setLineDash([]);
        }
        var nx = w - 2;
        for (var j = i + 1; j < mx.length; j++) if (mx[j] != null) { nx = mx[j]; break; }
        var nm = name(r.midi, mk0 ? { root: mod12(mk0.root + (r.shift || 0)), scale: mk0.scale } : null);
        var opts = ['Round ' + (i + 1) + ' · ' + nm, (i + 1) + ' · ' + nm, String(i + 1)], tx = Math.max(x + 3, labEnd + 3), txt = null, tw = 0;
        for (var k = 0; k < opts.length && !txt; k++) { tw = x2.measureText(opts[k]).width; if (tx + tw + 6 <= nx - 3) txt = opts[k]; }
        if (!txt) return;
        x2.fillStyle = css('--sl-bg-raised', '#1c1a1f'); x2.globalAlpha = 0.85;
        x2.fillRect(tx, h - 24, tw + 6, 18);
        x2.globalAlpha = 1; x2.fillStyle = css('--sl-ink', '#f4efe8');
        x2.fillText(txt, tx + 3, h - 15);
        labEnd = tx + tw + 6;
      });
      x2.restore();
    }
    // target bars, inside the plot (a graph that follows you cuts them at its left edge,
    // never over the note names)
    var bh = Math.max(6, (h - 12) / (hi - lo) * 0.8);
    x2.save();
    x2.beginPath(); x2.rect(padL, 0, w - padL, h); x2.clip();
    x2.fillStyle = css('--sl-accent-soft', 'rgba(255,171,71,.18)');
    x2.strokeStyle = css('--sl-accent-line', 'rgba(255,171,71,.5)');
    tlist.forEach(function (n) {
      if (n.t + n.d < t0 - 0.2 || n.t > t1) return;
      var xa = X(n.t), xb = X(n.t + n.d), y = Y(n.midi) - bh / 2;
      x2.beginPath();
      if (x2.roundRect) x2.roundRect(xa, y, Math.max(3, xb - xa), bh, 4); else x2.rect(xa, y, Math.max(3, xb - xa), bh);
      x2.fill(); x2.stroke();
    });
    x2.restore();
    // the notes your voice plays (js/voiceplay.js): blocks in the notes' own colors, as sung
    if (!review && App.voicePlay && App.voicePlay.on) {
      var nowC = ctx().currentTime, off = rec && rec.t0 != null ? -rec.t0 : LIVE_SEC - nowC;
      x2.save();
      x2.beginPath(); x2.rect(padL, 0, w - padL, h); x2.clip();
      x2.font = '600 12px ' + css('--sl-font-body', 'sans-serif'); x2.textBaseline = 'middle';
      App.voicePlay.blocks().forEach(function (b) {
        var a = b.t + off, z = (b.end === null ? nowC : b.end) + off; if (z < t0 || a > t1 || b.midi < lo - 1 || b.midi > hi + 1) return;
        var xa = X(a), wb = Math.max(4, X(z) - xa), y = Y(b.midi), bb = Math.max(14, Math.min(24, laneH * 1.1)), nm = b.name ? pretty(b.name) : label(b.midi, segAt(segs, a));
        x2.fillStyle = App.colors ? App.colors.forPitch(b.midi) : css('--sl-accent', '#ffab47'); x2.globalAlpha = b.end === null ? 0.95 : 0.7;
        x2.beginPath(); if (x2.roundRect) x2.roundRect(xa, y - bb / 2, wb, bb, 5); else x2.rect(xa, y - bb / 2, wb, bb); x2.fill();
        if (x2.measureText(nm).width <= wb) { x2.globalAlpha = 1; x2.fillStyle = css('--sl-ink', '#f4efe8'); x2.fillText(nm, xa + 1, y - bb / 2 - 9); }      // (over the block: the sung line runs through it)
      });
      x2.restore();
    }
    // the sung line, colored by how far from the target (or nearest note);
    // dimmed while the tuned line is drawn over it
    var tn = review && review.tuned && review.tuned.key === JSON.stringify(takeTuneOpts(review)) ? review.tuned.plan : null;
    if (tn && tn.length !== review.frames.length) tn = null;
    x2.lineWidth = 3; x2.lineCap = 'round';
    x2.globalAlpha = tn ? 0.45 : 1;
    var prev = null;
    sung.forEach(function (f) {
      if (f.t < t0 || f.t > t1) { prev = null; return; }
      var tg = nearestTarget(tlist, f.t);
      var ref = tg ? tg.midi + Math.round((f.midi - tg.midi) / 12) * 12 : refNote(f.midi, segAt(segs, f.t).mask);
      var cents = (f.midi - ref) * 100;
      if (prev && f.t - prev.t < 0.08) {
        x2.strokeStyle = colorFor(cents);
        x2.beginPath(); x2.moveTo(X(prev.t), Y(prev.midi)); x2.lineTo(X(f.t), Y(f.midi)); x2.stroke();
      }
      prev = f;
    });
    x2.globalAlpha = 1;
    // the tuned line (auto-tune), dashed, over the sung one
    if (tn) {
      x2.save();
      x2.setLineDash([6, 4]); x2.lineWidth = 2.5; x2.strokeStyle = css('--sl-ink', '#f4efe8');
      var pv = null;
      review.frames.forEach(function (f, i) {
        var ok = isFinite(f.midi) && f.clarity >= 0.8 && f.rms >= gate && f.t >= t0 && f.t <= t1;
        var y = ok ? f.midi + tn[i].corr : NaN;
        if (ok && pv && f.t - pv.t < 0.08) { x2.beginPath(); x2.moveTo(X(pv.t), Y(pv.y)); x2.lineTo(X(f.t), Y(y)); x2.stroke(); }
        pv = ok ? { t: f.t, y: y } : null;
      });
      x2.restore();
    }
    // playhead
    if (now != null && now >= t0 && now <= t1) {
      x2.strokeStyle = css('--sl-accent', '#ffab47'); x2.lineWidth = 1.5;
      x2.beginPath(); x2.moveTo(X(now), 0); x2.lineTo(X(now), h); x2.stroke();
    }
    if (review && listening && !play) {
      x2.fillStyle = css('--sl-ink-muted', '#999'); x2.textAlign = 'right';
      x2.fillText('Your take. Tap to go back to live.', w - 8, h - 12);
      x2.textAlign = 'left';
    }
    if (!frames.length && !tlist.length) {
      x2.fillStyle = css('--sl-ink-muted', '#999'); x2.textAlign = 'center';
      x2.fillText(listening ? 'Sing a note…' : 'Press Start listening, then sing', w / 2, h / 2);
      x2.textAlign = 'left';
    }
  }
  // the target sounding now during a take (octave-tolerant reference)
  function targetNow() {
    if (!rec || rec.t0 == null || !rec.targets.list.length) return null;
    var sh = rec.plannedT0 - rec.t0, t = ctx().currentTime - rec.t0 - 0.1;
    for (var i = 0; i < rec.targets.list.length; i++) {
      var n = rec.targets.list[i];
      if (t >= n.t + sh - 0.05 && t < n.t + sh + n.d) return n;
    }
    return null;
  }
  function readout() {
    if (!els.note) return;
    var f = lastFrame, ok = listening && f && isFinite(f.midi) && f.clarity >= 0.8 && f.rms > 0.004 && ctx().currentTime - f.t < 0.4;
    var tg = targetNow();
    els.target.textContent = tg ? 'Target ' + label(tg.midi) + (naming() === 'note' ? '' : ' (' + name(tg.midi) + ')') : '';
    if (!ok) {
      els.note.textContent = '—'; els.cents.textContent = listening ? 'listening' : ''; els.note.style.color = '';
      els.hint.textContent = ''; els.hint.className = 'vx-hint'; els.sub.textContent = '';
      els.needle.style.setProperty('--x', '50%'); els.needle.classList.add('idle');
    } else {
      var ref = tg ? tg.midi + Math.round((f.midi - tg.midi) / 12) * 12 : refNote(f.midi, keyMask());
      var c = Math.round((f.midi - ref) * 100), sungN = Math.round(f.midi), off = !tg && ref !== sungN;
      els.note.textContent = label(sungN);
      els.note.style.color = colorFor(c);
      els.cents.textContent = (c > 0 ? '+' : '') + c + ' ¢' + (tg ? ' from the target' : off ? ' from ' + label(ref) : '');
      var b = bandOf(c);
      if (hints() && off) { els.hint.textContent = (c < 0 ? '▲ ' : '▼ ') + 'Not in the key: go to ' + label(ref); els.hint.className = 'vx-hint bad'; }
      else if (hints() && b !== 'good' && Math.abs(c) > tol()) { els.hint.textContent = c < 0 ? '▲ Sing a little higher' : '▼ Sing a little lower'; els.hint.className = 'vx-hint ' + b; }
      else if (hints() && b === 'good') { els.hint.textContent = '✓ In tune'; els.hint.className = 'vx-hint good'; }
      else { els.hint.textContent = ''; els.hint.className = 'vx-hint'; }
      var hz = 440 * Math.pow(2, (f.midi - 69) / 12);
      els.sub.textContent = Math.round(hz * 10) / 10 + ' Hz · ' + (naming() === 'note' ? 'degree ' + DEG[mod12(sungN - keyRoot())] : name(sungN)) + (inKey(sungN) ? '' : ' · not in the key');
      els.needle.style.setProperty('--x', (50 + Math.max(-50, Math.min(50, c))) + '%');
      els.needle.classList.remove('idle');
    }
    els.needle.style.setProperty('--tol', tol() * 2 + '%');
    // tone chips, 4 times a second, from the last 0.8 s
    var now = Date.now(), D = window.SLVoiceDSP;
    if (now - toneAt > 250 && D) {
      toneAt = now;
      var recent = listening && lastFrame && toneLive.length >= 4 && lastFrame.t - toneLive[toneLive.length - 1].t < 0.5;
      var w = recent ? D.words(D.summary(toneLive.map(function (x) { return x.tone; }))) : null;
      var html = w ? [[w.clear, w.clearBand], [w.closure, w.closureBand], [w.ring, w.ringBand], [w.bright, '']].filter(function (p) { return p[0]; })
        .map(function (p) { return '<span class="vx-chip ' + p[1] + '">' + esc(p[0]) + '</span>'; }).join('') : '<span class="vx-chip idle">Tone shows while you sing</span>';
      if (html !== toneHtml) { toneHtml = html; els.tone.innerHTML = html; }
    }
    // the note strip: live notes, or the take's notes while reviewing one
    var review = reviewing();
    var list = review && review.card ? takeStrip(review) : strip;
    var key = (review ? review.id + ':' + review.card.notes : 'live') + naming() + tol() + against() + list.map(function (n) { return n.kc ? '>' + n.name : n.midi + ':' + n.cents + (n.off ? 'o' : ''); }).join(',');
    if (key !== stripKey) {
      stripKey = key;
      els.strip.innerHTML = list.length ? list.map(function (n) {
        if (n.kc) return '<span class="vx-n kc">→ ' + esc(n.name) + '</span>';
        var off = n.off || (n.ref != null && n.ref !== n.midi);
        return '<span class="vx-n ' + (n.miss || off ? 'bad' : bandOf(n.cents)) + '"><b>' + esc(label(n.midi, n.k)) + '</b>' +
          (n.miss ? 'missed' : off ? 'off key' : (n.cents > 0 ? '+' : '') + n.cents + ' ¢') + '</span>';
      }).join('') : '<span class="muted small">' + (review ? 'No notes in this take.' : 'Notes you hold show here.') + '</span>';
      var nn = list.filter(function (n) { return !n.kc; }).length;
      els.everyN.textContent = nn ? '· ' + (review ? plural(nn, 'note', 'notes') + ' in this take' : 'your last ' + plural(nn, 'note', 'notes')) : '';
    }
    // the score card: live while you sing, twice a second
    if (cardView().live && Date.now() - liveAt > 500) { liveAt = Date.now(); liveCard = liveScore(); paintCard(); }
    var pct = function (p) { return Math.min(100, Math.round(Math.sqrt(p) * 100)); };
    els.ml.style.width = pct(meter.l) + '%'; els.mr.style.width = pct(meter.r) + '%';
    els.ml.classList.toggle('clip', meter.l > 0.98); els.mr.classList.toggle('clip', meter.r > 0.98);
    meter.l *= 0.92; meter.r *= 0.92;
  }
  // a take's notes for the strip, with a divider where its key changed
  function takeStrip(tk) {
    var out = [], lastK = '';
    tk.card.perNote.forEach(function (n) {
      var k = keyOfTake(tk, n.t), kid = k ? k.root + k.scale : '';
      if (lastK && kid !== lastK) out.push({ kc: true, name: nameOf(k) });
      lastK = kid;
      var off = n.inKey === false;
      out.push({ midi: off ? n.sungMidi : n.midi, cents: n.sung && !off && n.offset != null && isFinite(n.offset) ? Math.round(n.offset) : null, miss: !n.sung, off: off, k: k });
    });
    return out;
  }
  function loop() {
    if (raf) return;
    var step = function () {
      raf = 0;
      if (!visible) return;
      draw(); readout();
      if (listening || play) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  // ---------- UI ----------
  function setSeg(seg, val) {
    if (!seg) return;
    Array.prototype.forEach.call(seg.querySelectorAll('button'), function (b) {
      var on = b.getAttribute('data-v') === String(val);
      b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function seg(id, opts) {
    return '<div class="seg" id="' + id + '">' + opts.map(function (o) { return '<button type="button" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>';
  }
  function noteOptions() {
    var s = '';
    for (var m = 40; m <= 79; m++) s += '<option value="' + m + '">' + name(m) + '</option>';
    return s;
  }
  function markup() {
    return '' +
      '<div class="vx-wrap">' +
      '<div class="card vx-sing">' +
        '<div class="vx-head"><h2>Voice</h2>' +
          '<button type="button" class="key-link vx-key" id="vx-key" data-keylink title="Change the key (the same key as every page)">' +
            '<span class="vx-staff" id="vx-staff" aria-hidden="true"></span><span class="vx-keyt"><b id="vx-keyname"></b><span class="muted small" id="vx-sig"></span></span>' +
          '</button>' +
        '</div>' +
        '<div class="vx-kc" id="vx-kc" role="status" aria-live="polite" hidden></div>' +
        '<div class="row tight vx-inrow">' +
          '<button type="button" class="btn primary" id="vx-listen">' + App.icon('mic', 15) + ' <span>Start listening</span></button>' +
          '<div class="vx-meters" title="Which side moves when you sing?">' +
            '<div class="vx-m"><span>L</span><i><b id="vx-ml"></b></i></div>' +
            '<div class="vx-m"><span>R</span><i><b id="vx-mr"></b></i></div>' +
          '</div>' +
          '<label class="field">My voice is on' + seg('vx-ch', [['left', 'Left (in 1)'], ['right', 'Right (in 2)'], ['both', 'Both']]) + '</label>' +
        '</div>' +
        '<div class="muted small" id="vx-status" role="status"></div>' +
        (App.voicePlay ? '<div class="vp" id="vx-vp"></div>' : '') +
        '<div class="row tight vx-modes">' +
          '<label class="field">Sing to' + seg('vx-mode', [['scale', 'Warm-up'], ['mine', 'My notes'], ['hold', 'Hold a note'], ['free', 'Free']].concat(App.karaoke ? [['song', 'Spotify song']] : [])) + '</label>' +
          '<label class="field" id="vx-wuf">Warm-up<select id="vx-wu">' + WARMUPS.map(function (w) { return '<option value="' + w.id + '">' + esc(w.name) + '</option>'; }).join('') + '</select></label>' +
          '<label class="field" id="vx-minef">Exercise<select id="vx-mine"></select></label>' +
          '<label class="field" id="vx-octf">Start octave' + seg('vx-oct', [['2', 'Low'], ['3', 'Mid'], ['4', 'High']]) + '</label>' +
          '<label class="field" id="vx-notef">Note<select id="vx-note">' + noteOptions() + '</select></label>' +
          '<label class="field" id="vx-roundsf" title="Each round starts a half step higher (or lower)">Rounds' + seg('vx-rounds', ROUNDS.map(function (n) { return [String(n), String(n)]; })) + '</label>' +
          '<label class="field" id="vx-dirf">Go' + seg('vx-dir', [['up', 'Up'], ['down', 'Down']]) + '</label>' +
          '<label class="field" id="vx-reff">Guide notes' + seg('vx-ref', [['on', 'Play along'], ['first', 'First note only']]) + '</label>' +
        '</div>' +
        '<div class="vx-pat" id="vx-pat" hidden></div>' +
        '<div class="vx-pin" id="vx-pin" role="status" aria-live="polite" hidden></div>' +
        '<div class="vx-kar" id="vx-kar" hidden></div>' +
        '<div class="vx-stage">' +
          '<div class="vx-read">' +
            '<div class="vx-target muted small" id="vx-target"></div>' +
            '<div class="vx-note" id="vx-note-now">—</div>' +
            '<div class="vx-cents muted" id="vx-cents"></div>' +
            '<div class="vx-needle idle" id="vx-needle" aria-hidden="true"><i></i><b></b></div>' +
            '<div class="vx-hint" id="vx-hint" role="status"></div>' +
            '<div class="vx-sub muted small" id="vx-sub"></div>' +
            '<div class="vx-tone" id="vx-tone" title="Your tone: clear or breathy, soft or pressed, ring, and color"></div>' +
          '</div>' +
          '<canvas id="vx-graph" class="vx-graph" aria-label="Pitch line: your voice over the target notes and the key"></canvas>' +
        '</div>' +
        '<details class="tips vx-fb" id="vx-fbd"><summary>Feedback options</summary>' +
          '<div class="row tight">' +
            '<label class="field">In tune within' + seg('vx-tol', [['10', '±10 ¢ strict'], ['25', '±25 ¢'], ['50', '±50 ¢ easy']]) + '</label>' +
            '<label class="field" title="With no target notes: a note counts as in tune near a note of the key, or near any note">Measure against' + seg('vx-against', [['key', 'The key'], ['any', 'Any note']]) + '</label>' +
            '<label class="field">Show notes as' + seg('vx-names', [['note', 'Letters'], ['degree', 'Degrees'], ['solfege', 'Do Re Mi']]) + '</label>' +
            '<label class="field">Higher / lower arrows' + seg('vx-hints', [['on', 'On'], ['off', 'Off']]) + '</label>' +
          '</div>' +
        '</details>' +
        '<div class="row tight vx-tr">' +
          '<button type="button" class="btn" id="vx-hear">' + App.icon('ear', 15) + ' Hear the notes</button>' +
          '<button type="button" class="btn primary vx-rec" id="vx-rec">' + App.icon('record', 15) + ' <span>Record</span></button>' +
          '<button type="button" class="btn" id="vx-play" disabled>' + App.icon('play', 14) + ' Play take</button>' +
          '<button type="button" class="btn" id="vx-playn" disabled>' + App.icon('play', 14) + ' Play with notes</button>' +
        '</div>' +
        '<div class="vx-side">' +
          '<div class="row tight">' +
            '<label class="field">Hear myself' + seg('vx-st', [['off', 'Off'], ['on', 'On']]) + '</label>' +
            '<label class="field" title="Your voice in Hear myself, pulled to the notes of the key">Auto-tune' + seg('vx-atlive', [['off', 'Off'], ['natural', 'Natural'], ['strong', 'Strong']]) + '</label>' +
            '<label class="field">Level <input type="range" id="vx-stgain" min="0" max="150" step="5"></label>' +
            '<label class="field">Room <input type="range" id="vx-stverb" min="0" max="60" step="5"></label>' +
          '</div>' +
          '<div class="vx-hp" id="vx-hp" hidden role="alertdialog" aria-labelledby="vx-hpq">' +
            '<p id="vx-hpq"></p>' +
            '<div class="row tight"><button type="button" class="btn primary" data-hp="yes">' + App.icon('check', 14) + ' Yes, I have headphones on</button>' +
            '<button type="button" class="btn" data-hp="no">Not now</button></div>' +
          '</div>' +
          '<div class="muted small" id="vx-lat"></div>' +
        '</div>' +
        '<details class="tips vx-at" id="vx-atd"><summary>Auto-tune settings <span class="muted small" id="vx-atsum"></span></summary>' +
          '<div class="row tight">' +
            '<label class="field">Tune to' + seg('vx-atscale', [['key', 'The key'], ['chrom', 'All 12 notes']]) + '</label>' +
            '<label class="field">Speed <span class="muted" id="vx-atspeedv"></span><input type="range" id="vx-atspeed" min="0" max="400" step="5"></label>' +
            '<label class="field">Amount <span class="muted" id="vx-atamtv"></span><input type="range" id="vx-atamt" min="0" max="100" step="5"></label>' +
            '<label class="field">Keep vibrato' + seg('vx-atvib', [['on', 'On'], ['off', 'Off']]) + '</label>' +
          '</div>' +
          '<div class="row tight">' +
            '<button type="button" class="btn" id="vx-playt" disabled>' + App.icon('play', 14) + ' <span>Play take tuned</span></button>' +
            '<button type="button" class="btn" id="vx-savet" disabled>Save tuned WAV</button>' +
          '</div>' +
          '<div class="muted small" id="vx-atnote"></div>' +
        '</details>' +
        '<details class="tips"><summary>How to set up</summary>' +
          '<ol class="vx-steps">' +
            '<li>Plug the mic into the Helix, Helix XLR out into <b>UR24C input 2</b>. A plain USB or laptop mic works too: pick <b>Both</b>.</li>' +
            '<li>Pick the UR24C (or the mic) in <a href="#" id="vx-settings">Settings &gt; Sound input</a>.</li>' +
            '<li>Put on headphones. Press <b>Start listening</b> and sing: the <b>R</b> meter should move.</li>' +
            '<li>To hear yourself with no delay, turn the UR24C <b>MIX</b> knob toward INPUT. Or use Hear myself here (a little delay).</li>' +
            '<li>To hear yourself <b>auto-tuned</b> to the key, press <b>Natural</b> or <b>Strong</b> and turn the <b>MIX</b> knob all the way to DAW, so you hear one voice.</li>' +
            '<li>Press <b>Record</b>, sing after the 4 clicks, and read your score.</li>' +
          '</ol>' +
          'Keys: Space = record / stop, H = hear the notes, P = play the take.' +
        '</details>' +
      '</div>' +
      '<div class="card vx-score">' +
        '<h2 class="vx-cardh" id="vx-cardh">Your take</h2>' +
        '<div id="vx-card"></div>' +
        '<h3>Takes</h3>' +
        '<div id="vx-takes" class="vx-takes"></div>' +
        // every note as a tile (2.8.6: the owner, "this isn't helpful ... make it available
        // maybe way down the page"): folded, at the end of the page
        '<details class="tips vx-every" id="vx-everyd"><summary>Every note <span class="muted small" id="vx-everyn"></span></summary>' +
          '<div class="vx-strip" id="vx-strip" aria-label="Every note"></div>' +
        '</details>' +
      '</div>' +
      '</div>';
  }
  function status(msg, bad) { if (els.status) { els.status.textContent = msg || ''; els.status.classList.toggle('error', !!bad); } }
  function fmt(v, d, unit) { return v == null || !isFinite(v) ? '—' : (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)) + (unit || ''); }
  function signed(v) { return v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + Math.round(v) + ' ¢'; }
  function row(label, value, help, cls) {
    return '<div class="vx-stat' + (cls ? ' ' + cls : '') + '"><span class="vx-sl">' + label + '</span><b>' + value + '</b><span class="vx-sh muted small">' + help + '</span></div>';
  }
  function band(v, good, okv, lowerBetter) {
    if (v == null || !isFinite(v)) return '';
    var x = lowerBetter ? v : -v, gg = lowerBetter ? good : -good, oo = lowerBetter ? okv : -okv;
    return x <= gg ? 'good' : x <= oo ? 'ok' : 'bad';
  }
  function paintCard() {
    var el = els.card;
    if (!el) return;
    var view = cardView(), c = view.c, html;
    if (els.cardH.textContent !== view.head) els.cardH.textContent = view.head;
    els.cardH.classList.toggle('live', !!view.live);
    if (!c || (view.live && c.inTune == null)) {
      html = view.live ? '<p class="muted">Sing: your score fills in here as you go' + (rec ? ', for this take.' : ', from your last ' + STATS_SEC + ' seconds.') + '</p>'
        : '<p class="muted">Sing and your score shows here as you go. Record a take to keep one: how in tune you were, how fast you land on notes, how steady you hold them, and one tip.</p>';
    } else html = cardHtmlOf(c);
    if (html !== cardHtml) { cardHtml = html; el.innerHTML = html; }
  }
  // the score card: the grade + one tip, then the five parts of the score
  // (sub-scores, each with its own numbers), then everything else folded away
  function cardHtmlOf(c) {
    var An = A();
    return '' +
      '<div class="vx-top"><div class="vx-grade" data-band="' + (c.grade == null ? '' : c.grade >= 80 ? 'good' : c.grade >= 60 ? 'ok' : 'bad') + '">' + (c.grade == null ? '—' : c.grade) + '</div>' +
      '<p class="vx-tip" id="vx-tip">' + esc(c.tip) + '</p></div>' +
      subsHtml(c) +
      '<details class="tips vx-more" id="vx-mored"' + (moreOpen ? ' open' : '') + '><summary>All the numbers</summary><div class="vx-stats">' + statsHtml(c, An) + '</div></details>' +
      roundsHtml(c);
  }
  var SUB_NAMES = { pitch: 'Pitch', slide: 'Sliding into home', steady: 'Steady', timing: 'Timing', tone: 'Tone' };
  function subBand(v) { return v == null ? '' : v >= 80 ? 'good' : v >= 60 ? 'ok' : 'bad'; }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  // one short line of numbers under each part of the score
  function subDetail(k, c) {
    var p = [], sl = c.slides || {};
    if (k === 'pitch') {
      if (c.inTune != null) p.push(Math.round(c.inTune * 100) + '% in tune');
      if (c.offset != null && isFinite(c.offset)) p.push(Math.abs(c.offset) < 5 ? 'centred' : Math.round(Math.abs(c.offset)) + ' ¢ ' + (c.offset > 0 ? 'sharp' : 'flat'));
      if (c.free && c.key && c.offKey) p.push(plural(c.offKey, 'note', 'notes') + ' off the key');
      if (!c.free && c.notes) p.push(c.sungNotes + ' of ' + c.notes + ' notes');
    } else if (k === 'slide') {
      if (sl.time != null) p.push('lands in ' + Math.round(sl.time * 1000) + ' ms');
      if (sl.slide) p.push(plural(sl.slide, 'clean slide', 'clean slides'));
      if (sl.direct) p.push(sl.direct + ' right on');
      if (sl.over) p.push(sl.over + ' overshot');
      if (sl.hunt) p.push(sl.hunt + ' searched');
      if (sl.none) p.push(sl.none + ' never settled');
    } else if (k === 'steady') {
      if (c.wobble != null) p.push('wobble ±' + Math.round(c.wobble) + ' ¢');
      p.push(c.vibrato ? 'vibrato ' + fmt(c.vibrato.rate, 1, '/s') : 'straight tone');
      if (c.drift != null && Math.abs(c.drift) >= 10) p.push('drifts ' + (c.drift > 0 ? 'sharp' : 'flat'));
      if (c.falls) p.push(plural(c.falls, 'dropped end', 'dropped ends'));
    } else if (k === 'timing') {
      if (c.timing != null) p.push(Math.abs(c.timing) < 0.05 ? 'on the beat' : Math.round(Math.abs(c.timing) * 1000) + ' ms ' + (c.timing > 0 ? 'late' : 'early'));
      if (c.held != null) p.push('held ' + Math.round(c.held * 100) + '% of each note');
    } else if (k === 'tone') {
      var w = c.toneWords;
      if (w) [w.clear, w.closure, w.ring, w.bright].forEach(function (x) { if (x) p.push(x); });
      else if (A() && c.clarity != null) p.push(A().clarityWord(c.clarity));
    }
    return p.join(' · ');
  }
  function subsHtml(c) {
    var s = c.subs || {}, rows = '';
    (A() && A().SUBS || ['pitch', 'slide', 'steady', 'timing', 'tone']).forEach(function (k) {
      var v = s[k];
      if (v == null) return;
      rows += '<div class="vx-subrow ' + subBand(v) + '" data-sub="' + k + '">' +
        '<span class="vx-subn">' + SUB_NAMES[k] + '</span><span class="vx-subbar"><i style="width:' + Math.max(2, v) + '%"></i></span><b>' + v + '</b>' +
        '<span class="vx-subd">' + esc(subDetail(k, c)) + '</span></div>';
    });
    var inp = [];
    if (c.loudness != null) inp.push('level ' + fmt(c.loudness, 0, ' dB'));
    inp.push(c.clipped ? plural(c.clipped, 'clipped spot', 'clipped spots') : 'no clipping');
    if (c.snr != null) inp.push('noise ' + Math.round(c.snr) + ' dB under you');
    return rows ? '<div class="vx-subs">' + rows + '</div><p class="vx-input muted small">Input: ' + esc(inp.join(' · ')) + '</p>' : '';
  }
  function statsHtml(c, An) {
    var v = c.vibrato;
    return row('In tune', c.inTune == null ? '—' : Math.round(c.inTune * 100) + '%', 'time within ' + (c.tol || 25) + ' ¢' + (c.key ? ' of a note in the key' : '') + ', once landed', band(c.inTune, 0.8, 0.6, false)) +
      row('Average off', signed(c.offset), c.offset == null ? '' : c.offset > 5 ? 'sharp' : c.offset < -5 ? 'flat' : 'centred', band(Math.abs(c.offset || 0), 10, 20, true)) +
      row('Landing', c.landing == null ? '—' : Math.round(c.landing * 1000) + ' ms', 'to settle on each note', band(c.landing, 0.15, 0.3, true)) +
      row('Slid in from', c.slides && c.slides.from != null ? Math.round(c.slides.from) + ' ¢' : '—', 'how far away the slides started', '') +
      row('Steadiness', c.wobble == null ? '—' : '±' + Math.round(c.wobble) + ' ¢', 'wobble on held notes', band(c.wobble, 8, 15, true)) +
      row('Drift', c.drift == null ? '—' : (c.drift > 0 ? '+' : '') + Math.round(c.drift) + ' ¢/s', 'long notes going sharp or flat', band(Math.abs(c.drift || 0), 10, 20, true)) +
      row('Vibrato', v ? fmt(v.rate, 1, ' /s') + ', ±' + Math.round(v.width) + ' ¢' : 'none', v ? 'speed and width' : 'straight tone', '') +
      row('Dropped ends', c.falls ? String(c.falls) : 'none', 'notes that fall off as you stop', c.falls ? 'ok' : 'good') +
      (c.timing != null ? row('Timing', (c.timing > 0 ? '+' : '') + Math.round(c.timing * 1000) + ' ms', c.timing > 0.05 ? 'late' : c.timing < -0.05 ? 'early' : 'on the beat', band(Math.abs(c.timing), 0.08, 0.15, true)) : '') +
      (c.spread != null ? row('Timing spread', '±' + Math.round(c.spread * 1000) + ' ms', 'how even your entries are', band(c.spread, 0.04, 0.09, true)) : '') +
      (c.held != null ? row('Held', Math.round(c.held * 100) + '%', 'of each note\'s length', band(c.held, 0.85, 0.65, false)) : '') +
      row('Notes', c.free ? c.notes + ' found' : c.sungNotes + ' of ' + c.notes, c.free && c.key ? (c.offKey ? c.offKey + ' off the key' : 'all in the key') : c.missed ? c.missed + ' missed' : 'all sung', c.missed || c.offKey ? 'bad' : '') +
      row('Loudness', fmt(c.loudness, 0, ' dB'), c.dynamics == null ? '' : 'spread ' + Math.round(c.dynamics) + ' dB', '') +
      row('Clipping', c.clipped ? c.clipped + ' spots' : 'none', c.clipped ? 'turn the gain down' : 'level is safe', c.clipped > 3 ? 'bad' : 'good') +
      row('Noise', c.snr == null ? '—' : Math.round(c.snr) + ' dB under you', 'hum / hiss below your voice', band(c.snr, 30, 18, false)) +
      toneRows(c, An);
  }
  // ---------- key changes: the flag + the count-in ----------
  // the next key change of the song Follow Spotify plays, when the app knows it
  function nextChange() {
    var np = App.nowPlaying, kp = null;
    try { kp = np && typeof np.keyParts === 'function' ? np.keyParts() : null; } catch (e) { kp = null; }
    if (!kp || !kp.playing || kp.pos == null || !kp.parts) return null;
    for (var i = 1; i < kp.parts.length; i++) if (kp.parts[i].t > kp.pos + 0.2) return { sec: kp.parts[i].t - kp.pos, to: kp.parts[i] };
    return null;
  }
  function paintKc() {
    if (!els.kc) return;
    var html = '', cls = '', words;
    if (kcFlag && Date.now() - kcFlag.at < KC_SHOW) {
      words = stepWords(kcFlag.from, kcFlag.to);
      html = '<b>Key change</b> <span>' + esc(nameOf(kcFlag.from)) + ' → <b>' + esc(nameOf(kcFlag.to)) + '</b></span>' + (words ? ' <span class="vx-kcw">' + esc(words) + '</span>' : '');
      cls = 'now';
    } else {
      if (kcFlag) kcFlag = null;
      var nx = nextChange();
      if (nx && nx.sec <= KC_AHEAD) {
        var secs = Math.max(1, Math.ceil(nx.sec));
        words = stepWords({ root: keyRoot(), scale: keyScale() }, nx.to);
        html = '<b>Key change in ' + (secs <= 5 ? secs : clock(secs)) + '</b> <span>→ <b>' + esc(nameOf(nx.to)) + '</b></span>' + (words ? ' <span class="vx-kcw">' + esc(words) + '</span>' : '');
        cls = secs <= 5 ? 'soon' : 'next';
      }
    }
    if (html !== kcHtml) { kcHtml = html; els.kc.innerHTML = html; }
    els.kc.hidden = !html;
    els.kc.className = 'vx-kc' + (cls ? ' ' + cls : '');
  }
  // the key moved (the bar, a lesson, Follow Spotify): keep it for the graph,
  // the take and the score; say it when the song itself changed key
  function noteKey(src) {
    var k = { root: keyRoot(), scale: keyScale() }, np = App.nowPlaying, sk = null;
    try { sk = np && typeof np.songKey === 'function' ? np.songKey() : null; } catch (e) { sk = null; }
    var song = sk ? sk.song : null, was = keyCur;
    keyCur = { root: k.root, scale: k.scale, song: song };
    if (!was || (was.root === k.root && was.scale === k.scale)) return false;
    if (listening && g) {
      keyLog.push({ t: ctx().currentTime, root: k.root, scale: k.scale });
      var cut = ctx().currentTime - STATS_SEC - LIVE_SEC - 30;
      while (keyLog.length > 1 && keyLog[1].t <= cut) keyLog.shift();
      closeNote({ root: was.root, scale: was.scale });
      strip.push({ kc: true, name: nameOf(k) });
      if (strip.length > 8) strip.shift();
    }
    if (rec) {
      if (rec.t0 == null) rec.keys = [{ t: 0, root: k.root, scale: k.scale }];
      else rec.keys.push({ t: Math.max(0, ctx().currentTime - rec.t0), root: k.root, scale: k.scale });
    }
    // (heard or remembered: a jump back in the song is no key change of the music)
    var pt = sk && sk.part;
    kcFlag = src === 'spotify' && song && was.song === song && pt && (pt.why === 'heard' || pt.why === 'remembered') ? { at: Date.now(), from: { root: was.root, scale: was.scale }, to: k } : null;
    liveAt = 0;
    return true;
  }
  // tone rows: the cepstral reading when the take has one, else the old clarity
  function toneRows(c, An) {
    var w = c.toneWords, t = c.tone;
    if (!w || !t) return row('Tone', An ? An.clarityWord(c.clarity) || '—' : '—', 'clear vs breathy', band(c.clarity, 0.93, 0.86, false));
    var r = row('Tone', w.clear || '—', 'clear vs breathy (' + Math.round(t.cpp) + ' dB)', w.clearBand);
    if (w.closure) r += row('Closure', w.closure, 'soft, balanced or pressed', w.closureBand);
    if (w.ring) r += row('Ring', w.ring, 'the buzz that carries (2-4 kHz)', w.ringBand);
    if (w.bright) r += row('Color', w.bright, 'dark, warm or bright', '');
    return r;
  }
  function paintTakes() {
    var el = els.takes;
    if (!el) return;
    if (!takes.length) { el.innerHTML = '<p class="muted small">No takes yet. They stay here until you leave soundLAB; press ★ to keep one, or save it as a WAV.</p>'; return; }
    el.innerHTML = takes.map(function (t, i) {
      var d = new Date(t.at), nr = t.rounds && t.rounds.length > 1 ? ' · ' + t.rounds.length + ' rounds' : '';
      var lbl = t.mode === 'scale' || t.mode === 'mine' ? (t.exName || (t.mode === 'scale' ? 'Warm-up' : 'My notes')) + nr
        : { hold: 'Hold ' + (t.targets[0] ? name(t.targets[0].midi) : ''), free: 'Free', song: 'Spotify song' }[t.mode];
      return '<div class="vx-take' + (t.id === sel ? ' sel' : '') + '" data-id="' + t.id + '">' +
        '<button type="button" class="vx-tsel" data-act="sel">' +
          '<b>' + (t.card.grade == null ? '—' : t.card.grade) + '</b>' +
          '<span>Take ' + (takes.length - i) + ' · ' + esc(lbl) + '<br><span class="muted small">' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ' · ' + (t.pcm.length / t.sr).toFixed(1) + ' s</span></span>' +
        '</button>' +
        '<button type="button" class="btn sm" data-act="play" title="Play">' + App.icon('play', 13) + '</button>' +
        '<button type="button" class="btn sm' + (t.kept ? ' on' : '') + '" data-act="keep" aria-pressed="' + t.kept + '" title="Keep">' + App.icon('star', 13) + '</button>' +
        '<button type="button" class="btn sm" data-act="wav" title="Save WAV">WAV</button>' +
        '<button type="button" class="btn sm danger" data-act="del" title="Delete">' + App.icon('close', 13) + '</button>' +
        '</div>';
    }).join('');
  }
  function bars(beats) { var b = beats / 4; return b === 1 ? '1 bar' : (Math.round(b * 10) / 10) + ' bars'; }
  // notes as chips, in the app's note colors (the LUMI's), named as the readouts name them
  function chipsHtml(midis) {
    return midis.map(function (m) {
      var col = null;
      try { col = App.colors && App.colors.forPitch ? App.colors.forPitch(m) : null; } catch (e) { /* no colors */ }
      return '<span class="vx-pc"' + (col ? ' style="--c:' + col + '"' : '') + '>' + esc(label(m)) + '</span>';
    }).join('');
  }
  // the warm-up / My notes pattern under the Sing to row
  function paintPat() {
    var m = mode(), html = '';
    if (m === 'scale' || m === 'mine') {
      var ex = exercise(m), tg = makeTargets(m), n = tg.rounds.length, want = roundsN();
      if (ex.notes.length) {
        var words = ex.notes.length + (ex.notes.length === 1 ? ' note' : ' notes') + (m === 'mine' ? ' in ' + bars(ex.beats) : '') +
          (n > 1 ? ' · ' + n + ' rounds, each a half step ' + (dirSign() < 0 ? 'lower' : 'higher') : ' · 1 round') +
          (n < want ? ' (' + n + ' fit in one take at ' + bpm() + ' BPM)' : '');
        html = '<div class="vx-pcs">' + chipsHtml(ex.notes.map(function (x) { return x.midi; })) + '</div><p class="muted small vx-patw">' + esc(words) + '</p>';
      } else {
        html = '<p class="muted small vx-patw">Nothing played in yet. Press <b>Play it in</b>, wait for the 4 clicks, then play your notes on the LUMI or MODX.</p>';
      }
      if (m === 'mine') {
        var armed = Date.now() - delArm < 4000;
        html += '<div class="row tight vx-minebtns"><button type="button" class="btn' + (ex.notes.length ? '' : ' primary') + '" data-mine="play">' + App.icon('keys', 14) + ' Play it in</button>' +
          (ex.notes.length ? '<button type="button" class="btn sm" data-mine="rename">Rename</button>' +
          '<button type="button" class="btn sm danger" data-mine="del">' + App.icon('trash', 13) + ' ' + (armed ? 'Delete? Tap again' : 'Delete') + '</button>' : '') + '</div>';
      }
    }
    if (html !== patHtml) { patHtml = html; els.pat.innerHTML = html; }
    els.pat.hidden = !html;
  }
  // Play it in: count-in, the notes as they come, then name + save
  function paintPin() {
    var html = '', p = pin;
    if (p && (p.phase === 'count' || p.phase === 'play')) {
      var raw = p.notes.map(function (x) { return x.m; });
      html = '<p class="vx-pinst"><b>' + (p.phase === 'count' ? 'Get ready: 4 clicks, then play.' : 'Play your notes on the LUMI or MODX.') + '</b> ' +
        '<span class="muted small">' + (raw.length ? raw.length + ' so far. It stops by itself after a bar with nothing played.' : 'Tempo ' + bpm() + ' BPM. The clicks keep going while you play.') + '</span></p>' +
        (raw.length ? '<div class="vx-pcs">' + chipsHtml(raw) + '</div>' : '') +
        '<div class="row tight"><button type="button" class="btn primary" data-pin="stop">' + App.icon('stop', 14) + ' Stop</button></div>';
    } else if (p && (p.phase === 'done' || p.phase === 'rename')) {
      var r = p.phase === 'done' ? p.result : null;
      html = (r ? '<p class="vx-pinst"><b>Got ' + r.notes.length + (r.notes.length === 1 ? ' note' : ' notes') + ' in ' + bars(r.beats) + '</b>, snapped to the beat.</p>' +
          '<div class="vx-pcs">' + chipsHtml(r.notes.map(function (x) { return x.m; })) + '</div>' : '<p class="vx-pinst"><b>Rename</b></p>') +
        '<div class="row tight"><label class="field">Name<input type="text" id="vx-pinname" maxlength="40" value="' + esc(p.name) + '"></label>' +
        '<button type="button" class="btn primary" data-pin="save">' + App.icon('check', 14) + ' Save</button>' +
        (r ? '<button type="button" class="btn" data-pin="again">' + App.icon('restart', 14) + ' Again</button>' : '') +
        '<button type="button" class="btn" data-pin="cancel">Cancel</button></div>';
    }
    if (html !== pinHtml) { pinHtml = html; els.pin.innerHTML = html; }
    els.pin.hidden = !html;
  }
  function paint() {
    if (!root) return;
    els.listen.querySelector('span').textContent = listening ? 'Stop listening' : starting ? 'Opening…' : 'Start listening';
    els.listen.classList.toggle('primary', !listening);
    els.rec.querySelector('span').textContent = rec ? 'Stop' : 'Record';
    els.rec.classList.toggle('live', !!rec);
    els.rec.setAttribute('aria-pressed', rec ? 'true' : 'false');
    var has = !!takeById(sel);
    els.play.disabled = !has; els.playn.disabled = !has || !(takeById(sel).targets.length);
    var plain = play && !play.withNotes && !play.tuned;
    els.play.innerHTML = App.icon(plain ? 'stop' : 'play', 14) + (plain ? ' Stop' : ' Play take');
    els.playt.disabled = !has || !window.SLVoiceTune; els.savet.disabled = els.playt.disabled;
    els.playt.innerHTML = App.icon(play && play.tuned ? 'stop' : 'play', 14) + ' <span>' + (play && play.tuned ? 'Stop' : 'Play take tuned') + '</span>';
    // the key (header door + staff)
    var sig = keySig();
    els.keyName.textContent = keyName();
    els.sig.textContent = sigText(sig);
    var staff = keyStaff();
    if (els.staff.getAttribute('data-k') !== staff) { els.staff.innerHTML = staff; els.staff.setAttribute('data-k', staff); }
    // feedback options
    setSeg(els.tolSeg, String(tol()));
    setSeg(els.againstSeg, against());
    setSeg(els.namesSeg, naming());
    setSeg(els.hintsSeg, hints() ? 'on' : 'off');
    // auto-tune
    setSeg(els.atScaleSeg, atScale());
    setSeg(els.atVibSeg, atVib() ? 'on' : 'off');
    setSeg(els.atLiveSeg, atLive() ? atStyle() : 'off');
    els.atSpeed.value = atSpeed(); els.atAmt.value = atAmt();
    els.atSpeedV.textContent = atSpeed() + ' ms, ' + speedWord(atSpeed());
    els.atAmtV.textContent = atAmt() + '%';
    els.atSum.textContent = '· ' + (atScale() === 'key' ? keyName() : 'all 12 notes') + ', ' + speedWord(atSpeed()) + (atLive() ? ', live' : '');
    var sideOn = !!(g && g.sideOn);
    els.atNote.textContent = tuneFail || (atLive() ? (sideOn && st && st.tune ? 'Live: what you hear in Hear myself is tuned to ' + (atScale() === 'key' ? keyName() : 'the nearest note') + '.' : 'Starting the live tuner…') : 'Tune a take: record, then press Play take tuned. The dashed line on the graph is the tuned pitch.');
    // headphones question
    els.hp.hidden = !hpAsk;
    var hpAt = playAsk ? els.vp : els.side;       // under the switch that asked
    if (hpAt && hpAt.nextElementSibling !== els.hp) hpAt.parentNode.insertBefore(els.hp, hpAt.nextSibling);
    if (hpAsk && playAsk) els.hpq.innerHTML = '<b>Headphones on?</b> Through speakers your microphone hears the notes too, and plays them again.';
    else if (hpAsk) {
      var nm = outName || 'your sound output';
      els.hpq.innerHTML = '<b>Headphones on?</b> Hear myself plays your voice out of <b>' + esc(nm) + '</b>. ' +
        (SPEAKER_RE.test(outName) ? 'That looks like <b>speakers</b>: with a mic they will squeal. ' : 'Through speakers a mic will squeal. ') +
        'Put on headphones (or pick them as Output in Settings) first.';
    }
    setSeg(els.chSeg, chSide());
    setSeg(els.modeSeg, mode());
    setSeg(els.octSeg, String(oct()));
    setSeg(els.refSeg, store('ref', 'on'));
    var spell = keySig() < 0 ? 'b' : '#';
    if (els.noteSel.getAttribute('data-sp') !== spell) { els.noteSel.innerHTML = noteOptions(); els.noteSel.setAttribute('data-sp', spell); }
    els.noteSel.value = String(holdNote());
    var md = mode(), mine = mineList(), ex = mineSel();
    els.wuF.hidden = md !== 'scale';
    els.mineF.hidden = md !== 'mine' || !mine.length;
    els.octF.hidden = md !== 'scale';
    els.noteF.hidden = md !== 'hold';
    els.roundsF.hidden = els.dirF.hidden = !(md === 'scale' || md === 'mine');
    setSeg(els.roundsSeg, String(roundsN()));
    setSeg(els.dirSeg, dirSign() < 0 ? 'down' : 'up');
    if (els.wu.value !== warmup().id) els.wu.value = warmup().id;
    var mk = mine.map(function (x) { return x.id + ':' + x.name; }).join('|');
    if (els.mine.getAttribute('data-k') !== mk) {
      els.mine.innerHTML = mine.map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.name) + '</option>'; }).join('');
      els.mine.setAttribute('data-k', mk);
    }
    if (ex && els.mine.value !== ex.id) els.mine.value = ex.id;
    els.rec.disabled = !!pin;
    // 2.8.5 karaoke (js/karaoke.js): the song's words + chords while Sing to = Spotify song
    if (App.voicePlay) App.voicePlay.paint();
    if (els.kar) { els.kar.hidden = md !== 'song'; if (App.karaoke) { App.karaoke.mount(els.kar); App.karaoke.paint(); } }
    els.refF.hidden = md === 'song';
    paintPat(); paintPin();
    els.stGain.value = store('stGain', 80);
    els.stVerb.value = store('stVerb', 15);
    paintLat();
    paintKc();
    paintCard();
    paintTakes();
    draw(); readout();
    tpNote();
  }

  function wire() {
    els.listen.addEventListener('click', function () { if (listening) stop(); else start(); });
    els.rec.addEventListener('click', function () { if (rec) stopRec(); else startRec(); });
    els.hear.addEventListener('click', hearNotes);
    els.play.addEventListener('click', function () { if (play) { stopPlay(); paint(); } else playTake(sel, false); });
    els.playn.addEventListener('click', function () { playTake(sel, true); });
    function segClick(seg, fn) {
      seg.addEventListener('click', function (e) { var b = e.target.closest('button[data-v]'); if (b) { fn(b.getAttribute('data-v')); paint(); } });
    }
    segClick(els.chSeg, function (v) { put('ch', v); routeSide(); stSide(); });
    segClick(els.modeSeg, function (v) { if (!rec) put('mode', v); });
    segClick(els.octSeg, function (v) { put('oct', parseInt(v, 10)); });
    segClick(els.roundsSeg, function (v) { if (!rec) put('rounds', parseInt(v, 10)); });
    segClick(els.dirSeg, function (v) { if (!rec) put('dir', v); });
    els.wu.addEventListener('change', function () { if (!rec) put('wu', els.wu.value); paint(); });
    els.mine.addEventListener('change', function () { if (!rec) put('mineSel', els.mine.value); paint(); });
    els.pat.addEventListener('click', function (e) {
      var b = e.target.closest('[data-mine]');
      if (!b || rec) return;
      var act = b.getAttribute('data-mine'), ex = mineSel();
      if (act === 'play') { startPin(); return; }
      if (act === 'rename' && ex) { cancelPin(); pin = { phase: 'rename', id: ex.id, name: ex.name }; }
      else if (act === 'del' && ex) {
        if (Date.now() - delArm < 4000) { delArm = 0; put('mine', mineList().filter(function (x) { return x.id !== ex.id; })); status('Deleted "' + ex.name + '".'); }
        else { delArm = Date.now(); setTimeout(function () { if (visible) paint(); }, 4100); }
      }
      paint();
      if (pin && pin.phase === 'rename') { try { els.pin.querySelector('#vx-pinname').select(); } catch (er) { /* ok */ } }
    });
    els.pin.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pin]');
      if (!b) return;
      var act = b.getAttribute('data-pin');
      if (act === 'stop') { endPin(); return; }
      if (act === 'save') savePin();
      else if (act === 'again') { startPin(); return; }
      else if (act === 'cancel') cancelPin();
      paint();
    });
    els.pin.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target && e.target.id === 'vx-pinname') { e.preventDefault(); savePin(); paint(); }
      else if (e.key === 'Escape') { cancelPin(); paint(); }
    });
    segClick(els.refSeg, function (v) { put('ref', v); });
    els.noteSel.addEventListener('change', function () { put('note', parseInt(els.noteSel.value, 10)); paint(); });
    segClick(els.stSeg, function (v) {
      tuneAsk = '';
      if (v === 'on' && !hpOk()) { setSeg(els.stSeg, 'off'); askHeadphones(); return; }
      hpAsk = false; tuneHear = false;
      setHear(v === 'on');
    });
    els.hp.addEventListener('click', function (e) { var b = e.target.closest('[data-hp]'); if (b) answerHeadphones(b.getAttribute('data-hp') === 'yes'); });
    segClick(els.tolSeg, function (v) { put('tol', parseInt(v, 10)); stripKey = ''; rescore(); });
    segClick(els.againstSeg, function (v) { put('against', v); stripKey = ''; rescore(); });
    segClick(els.namesSeg, function (v) { put('names', v); stripKey = ''; });
    segClick(els.hintsSeg, function (v) { put('hints', v); });
    segClick(els.atScaleSeg, function (v) { put('atScale', v); tuneSettingsChanged(); });
    segClick(els.atVibSeg, function (v) { put('atVib', v); tuneSettingsChanged(); });
    segClick(els.atLiveSeg, function (v) { hpAsk = false; tuneAsk = ''; setTune(v); });
    els.atSpeed.addEventListener('input', function () { put('atSpeed', parseInt(els.atSpeed.value, 10)); tuneSettingsChanged(); paint(); });
    els.atAmt.addEventListener('input', function () { put('atAmt', parseInt(els.atAmt.value, 10)); tuneSettingsChanged(); paint(); });
    els.playt.addEventListener('click', function () {
      if (play && play.tuned) { stopPlay(); paint(); return; }
      var tk = takeById(sel);
      if (!tk) return;
      showTake = true;
      playTake(sel, false, true);
    });
    els.savet.addEventListener('click', function () { if (takeById(sel)) { saveWav(sel, true); paint(); } });
    els.stGain.addEventListener('input', function () { put('stGain', parseInt(els.stGain.value, 10)); applySidetone(); });
    els.stVerb.addEventListener('input', function () { put('stVerb', parseInt(els.stVerb.value, 10)); applySidetone(); });
    els.graph.addEventListener('click', function () { if (showTake && !play) { showTake = false; paint(); } });
    els.settings.addEventListener('click', function (e) { e.preventDefault(); App.switchTo('settings'); });
    els.takes.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'), row = e.target.closest('.vx-take');
      if (!b || !row) return;
      var id = row.getAttribute('data-id'), tk = takeById(id), act = b.getAttribute('data-act');
      if (!tk) return;
      if (act === 'sel') { sel = id; card = tk.card; showTake = true; }
      else if (act === 'play') playTake(id, false);
      else if (act === 'keep') tk.kept = !tk.kept;
      else if (act === 'wav') saveWav(id);
      else if (act === 'del') {
        takes = takes.filter(function (t) { return t.id !== id; });
        if (sel === id) { sel = takes[0] ? takes[0].id : null; card = takes[0] ? takes[0].card : null; }
        if (play && play.take === tk) stopPlay();
      }
      paint();
    });
  }

  function init(el) {
    root = el;
    el.innerHTML = markup();
    var q = function (id) { return el.querySelector('#' + id); };
    els = {
      listen: q('vx-listen'), status: q('vx-status'), ml: q('vx-ml'), mr: q('vx-mr'), chSeg: q('vx-ch'),
      modeSeg: q('vx-mode'), octSeg: q('vx-oct'), octF: q('vx-octf'), noteF: q('vx-notef'), noteSel: q('vx-note'), refSeg: q('vx-ref'),
      wuF: q('vx-wuf'), wu: q('vx-wu'), mineF: q('vx-minef'), mine: q('vx-mine'), roundsF: q('vx-roundsf'), roundsSeg: q('vx-rounds'),
      dirF: q('vx-dirf'), dirSeg: q('vx-dir'), pat: q('vx-pat'), pin: q('vx-pin'), kar: q('vx-kar'), refF: q('vx-reff'),
      note: q('vx-note-now'), cents: q('vx-cents'), graph: q('vx-graph'),
      target: q('vx-target'), needle: q('vx-needle'), hint: q('vx-hint'), sub: q('vx-sub'), tone: q('vx-tone'), strip: q('vx-strip'), everyN: q('vx-everyn'),
      keyName: q('vx-keyname'), sig: q('vx-sig'), staff: q('vx-staff'),
      tolSeg: q('vx-tol'), namesSeg: q('vx-names'), hintsSeg: q('vx-hints'), againstSeg: q('vx-against'), kc: q('vx-kc'), cardH: q('vx-cardh'),
      hp: q('vx-hp'), hpq: q('vx-hpq'), vp: q('vx-vp'), side: el.querySelector('.vx-side'),
      atScaleSeg: q('vx-atscale'), atVibSeg: q('vx-atvib'), atLiveSeg: q('vx-atlive'), atSpeed: q('vx-atspeed'), atAmt: q('vx-atamt'),
      atSpeedV: q('vx-atspeedv'), atAmtV: q('vx-atamtv'), atSum: q('vx-atsum'), atNote: q('vx-atnote'), playt: q('vx-playt'), savet: q('vx-savet'),
      hear: q('vx-hear'), rec: q('vx-rec'), play: q('vx-play'), playn: q('vx-playn'),
      stSeg: q('vx-st'), stOn: null, stGain: q('vx-stgain'), stVerb: q('vx-stverb'), lat: q('vx-lat'),
      settings: q('vx-settings'), card: q('vx-card'), takes: q('vx-takes')
    };
    els.stOn = els.stSeg.querySelector('[data-v="on"]');
    setSeg(els.stSeg, 'off');
    wire();
    // 'toggle' does not bubble: catch it on the way down
    els.card.addEventListener('toggle', function (e) { if (e.target && e.target.id === 'vx-mored') moreOpen = e.target.open; }, true);
    App.on('transport:claim', function (d) { if (d && d.owner !== 'vocal') { stopRec(); stopPlay(); stopPattern(); stopHear(); if (pin && pin.phase !== 'done' && pin.phase !== 'rename') cancelPin(); paint(); } });
    App.on('midi:note', pinNote);   // Play it in (does nothing unless a play-in runs)
    App.on('audioin:state', function () {
      if (!listening) return;
      var t = App.audioIn.tap('vocal');
      if (!t) { stop(); status('The input closed. Press Start listening again.', true); return; }
      if (!g || t.source !== g.src) { build(t); paint(); }
    });
    // the key moved (context bar, a lesson, Follow Spotify): log it, repaint, retune
    // live (a take keeps its own key). One look per tick: fb:set and the
    // fb:scale it can set off are one move; the source is the one that named it.
    var keySrc = null, keyTimer = 0;
    var keyMoved = function (d) {
      if (d && d.source) keySrc = d.source;
      if (keyTimer) return;
      keyTimer = setTimeout(function () {
        var src = keySrc; keyTimer = 0; keySrc = null;
        forget(); noteKey(src); liveTuneUpdate(); stripKey = '';
        if (visible) paint();
      }, 0);
    };
    keyCur = { root: keyRoot(), scale: keyScale(), song: null };
    App.on('fb:scale', keyMoved);
    App.on('fb:set', keyMoved);
    document.addEventListener('visibilitychange', function () { if (document.hidden && (listening || play)) leave(); });
    if (App.voicePlay) App.voicePlay.mount(els.vp, { seg: seg, setSeg: setSeg, paint: paint, keyMask: keyMask, keyName: keyName, key: function () { return { root: keyRoot(), scale: keyScale() }; }, hpOk: hpOk,
      askHp: function (v) { playAsk = v; askHeadphones(); }, start: start, listening: function () { return listening; }, opening: function () { return starting; },
      guiding: function () { return !!guideTimer; }, left: function () { if (!visible && !subs.length) stop(); } });
    paint();
  }
  function onShow() {
    visible = true; paint(); loop();
    if (!kcTimer) kcTimer = setInterval(paintKc, 500);   // the key-change count-in
  }
  function onHide() {
    visible = false; leave();
    if (pin && pin.phase !== 'done' && pin.phase !== 'rename') cancelPin();
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (kcTimer) { clearInterval(kcTimer); kcTimer = 0; }
  }
  function onKey(e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target && e.target.tagName;
    if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA') return;
    if (pin && (pin.phase === 'count' || pin.phase === 'play')) {
      if (e.key === ' ' || e.code === 'Space' || e.key === 'Escape') { e.preventDefault(); if (e.key === 'Escape') { cancelPin(); paint(); } else endPin(); }
      return;
    }
    if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); if (!pin) els.rec.click(); }
    else if (e.key === 'h' || e.key === 'H') els.hear.click();
    else if (e.key === 'p' || e.key === 'P') { if (!els.play.disabled) els.play.click(); }
  }
  // controller remote: NEXT = record / stop (exactly the Record button), STOP = stop
  function onRemote(action) {
    if (action === 'next' && pin && (pin.phase === 'count' || pin.phase === 'play')) { endPin(); return 'Notes in'; }
    if (action === 'next') { if (pin) return false; els.rec.click(); return rec ? 'Recording' : 'Take scored'; }
    if (action === 'stop') { if (!rec && !play && !hearing) return false; stopRec(); stopPlay(); stopHear(); paint(); return 'Stopped'; }
    return false;
  }

  // ---------- the master transport (the top bar's Play / Stop / Record) ----------
  // Play = Play take when a take is picked, else Hear the notes. Record = the Record button
  // (or "notes in" while Play it in runs). Stop = everything that sounds, a take is scored.
  function tpState() {
    return { playing: !!play || !!hearing, paused: false, recording: !!rec || pinLive() };
  }
  function tpLabel() { return takeById(sel) ? 'Your take' : mode() === 'song' ? 'Voice take' : 'The notes to sing'; }
  var tpSig = '';
  function tpNote() {
    if (!root) return;
    var s = tpState(), sig = (s.playing ? 'p' : '-') + (s.recording ? 'r' : '-') + (visible ? 'v' : '-') + tpLabel();
    if (sig === tpSig) return;
    tpSig = sig;
    App.emit('transport:changed', { page: 'vocal' });
  }
  var transport = {
    label: tpLabel,
    state: tpState,
    play: function () {
      if (!visible || play || hearing || rec || pinLive()) return;   // a take being sung is never cut by Play
      if (takeById(sel)) { playTake(sel, false); return; }
      hearNotes();
      // nothing to hear (a Spotify song, or My notes not played in yet): the page's own line says
      // why, and that line can be far from the top bar
      if (!hearing && App.toast) App.toast(mode() === 'song' ? 'Nothing to play yet: record a take first' : 'Play your notes in first');
    },
    stop: function () {
      stopRec(); stopPlay(); stopPattern(); stopHear();
      if (pinLive()) endPin();
      paint();
    },
    record: function () {
      if (!visible) return;
      if (pinLive()) endPin();            // as Space does while notes are played in
      else if (rec) stopRec();
      else startRec();                    // its own rules: count-in, the headphones question, "save your notes first"
    },
    canRecord: function () { return visible && !!(App.audioIn && App.audioIn.supported); }
  };

  App.register('vocal', { init: init, onShow: onShow, onHide: onHide, onKey: onKey, onRemote: onRemote, transport: transport });

  window.SLVocal = {
    get listening() { return listening; },
    get recording() { return !!rec; },
    get hearing() { return !!hearing; },
    get takes() { return takes; },
    get card() { return card; },
    selected: function () { return takeById(sel); },
    get graph() { return g; },
    targets: function (m) { return makeTargets(m || mode()); },
    scale: scaleMidis,
    latency: latency,
    sideDelay: sideDelay,
    start: start, stop: stop, listen: listen, record: startRec, stopRec: function () { stopRec(); }, play: playTake,
    // test hook: push frames as if they came from the input (t = ctx time)
    feed: function (frames) { frames.forEach(push); },
    wav: function (id) { var t = takeById(id || sel); return t ? wav(t) : null; },
    draw: draw,
    sidetone: function () { return !!(g && g.sideOn); },
    keySig: function () { forget(); return keySig(); },
    label: function (m) { forget(); return label(m); },
    strip: function () { return strip.slice(); },
    tuned: function (id) { return tunedOf(takeById(id || sel)); },
    tuneOpts: tuneOpts,
    liveTune: function () { return { on: !!(st && st.tune), info: tuneInfo, fail: tuneFail }; },
    // 2.8.6 Hear myself's own engine + crackle guard (tests): what runs, and ways to make trouble
    hearMyself: function () {
      var s = st;
      return s ? { ready: !!s.node, smooth: !!s.smooth, rate: s.ctx.sampleRate, appRate: ctx().sampleRate, hint: ST_LAT[s.lvl], level: s.lvl, state: s.ctx.state,
        holes: s.holes, seen: s.holesSeen, under: s.under, drops: s.drops, resets: s.resets, room: !!s.verb, sink: s.outId, vol: s.vol, tune: !!s.tune, ctx: s.ctx,
        stored: store('stLat', {}), words: stWords(s) } : null;
    },
    stTest: {
      // the worklet's own reports stop (the fake input's square-wave beeps clip and hold zeros)
      mute: function () { if (st && st.node && st.node.port) st.node.port.onmessage = null; if (st) st.clipAt = 0; },
      hits: function (n) { if (st) stHit(st, n || ST_HITS, performance.now()); },
      // as if `sec` seconds went by: what the browser counted until now is the past (read afresh)
      age: function (sec) { if (st) { st.t0 -= sec * 1000; st.resetAt -= sec * 1000; st.grace -= sec * 1000; st.lastHit -= sec * 1000; if (st.quietSince) st.quietSince -= sec * 1000; st.ueSeen = st.dropSeen = null; } },
      quiet: function (sec) { if (st) st.quietSince = performance.now() - sec * 1000; },
      clip: function () { if (st) st.clipAt = performance.now(); },
      tick: function () { stWatch(); },
      heard: function (d) { if (st) stHeard(st, d); }
    },
    hp: function (yes) { answerHeadphones(yes !== false); },
    // test hooks: repaint the readouts now; run the squeal guard on a block
    paintNow: function () { toneAt = 0; stripKey = ''; readout(); },
    guard: function (block) { guardSqueal(block); },
    // 2.6.3: the key log, the key-change flag (painted now) and the live score (scored now)
    keyLog: function () { return keyLog.map(function (k) { return { t: k.t, root: k.root, scale: k.scale }; }); },
    kc: function () { paintKc(); return { hidden: els.kc.hidden, text: els.kc.textContent, cls: els.kc.className }; },
    live: function () { liveCard = liveScore(); liveAt = Date.now(); paintCard(); return liveCard; },
    view: function () { var v = cardView(); return { head: v.head, live: !!v.live, card: v.c }; },
    // 2.8.1: warm-ups, rounds, My notes (Play it in)
    warmups: WARMUPS.map(function (w) { return { id: w.id, name: w.name, deg: w.deg.slice() }; }),
    quantize: quantize,
    rounds: function (c) { return (c || card || {}).rounds || []; },
    mine: function () { return mineList(); },
    pin: function () { return pin ? { phase: pin.phase, notes: pin.notes.map(function (n) { return n.m; }), result: pin.result, name: pin.name, t0: pin.t0, beat: pin.beat } : null; },
    recInfo: function () { return rec ? { plannedT0: rec.plannedT0, t0: rec.t0, targets: rec.targets } : null; },
    takeTune: function (id) { return takeTuneOpts(takeById(id || sel)); },
    pinStart: function () { startPin(); },
    pinStop: function () { endPin(); },
    // test hook: a key as the play-in hears it, `beats` after the count-in (no waiting for the clock)
    pinKey: function (on, midi, beats) { if (!pin) return; var t = pin.t0 + beats * pin.beat; if (on) { pin.held[midi] = pin.notes.length; pin.notes.push({ on: t, off: null, m: midi }); } else { var i = pin.held[midi]; if (i != null) { delete pin.held[midi]; pin.notes[i].off = t; } } pin.last = t; if (pin.phase === 'count') pin.phase = 'play'; paintPin(); }
  };
})();
