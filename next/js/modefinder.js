/* soundLAB - MODE FINDER (2.4.4): the song's real home note and mode, from its chords (no DOM).
 *
 * Spotify (and the song database) only ever say "major" or "minor". Lots of songs are
 * really modal: a song called D major can live on A, with D major's notes - that is
 * A Mixolydian. A song called B minor that keeps playing E major is B Dorian.
 *
 * How it works, in plain steps:
 *   1. The chords of the song come from the chord listener (chordfollow.js), with when each
 *      one started. Remembered chords count too, so a song played before is known at once.
 *   2. Every note of the key's seven gets a "home" score: how long the music sits on its
 *      chord, how often other chords resolve to it (V-I, IV-I, bVII-I), and whether the
 *      song starts there.
 *   3. Spotify's own home note gets a head start. Another note wins only when the chords
 *      clearly say so. One changed note counts too: lots of bVII in a major key =
 *      Mixolydian on the same home, lots of major IV in a minor key = Dorian. Only
 *      INSTEAD of the plain note: a song that plays A G D E uses G and G# alike, that is
 *      A major with a borrowed chord.
 *   4. THE LOOK-ALIKE (3.0.1): A major and F# minor have the same seven notes, and the two
 *      checks behind the key Spotify's song got (the song database, our own listening
 *      check) both know major from minor. A mode they could never name (Mixolydian,
 *      Dorian ...) is one thing; the look-alike they could have named and did not. So it
 *      needs a much bigger lead AND chords that really come home to it, and when both
 *      checks agreed on the home note (opts.both) the chords alone never overrule them.
 *      Why: a song in A major (both checks) was turned into F# minor while it played.
 *
 * find(base, chords, opts) -> { key: {pc, mode}, base, changed: bool, confidence: 'clear'|'leaning'|'base'|'none',
 *                               why, scores: [{pc, mode, score}], seconds, changes }
 *   base:   {pc, mode}  the key Spotify / the song database gave (major or minor)
 *   chords: [[t10, 'root:q'], ...]  (chordfollow.js list; t10 = tenths of a second)
 *   opts:   { end: song length in s (optional), both: the song database and the listening
 *             check named the same key (optional) }
 *
 * Browser: window.SLModeFinder.  Node: module.exports.
 */
(function () {
  'use strict';
  // the seven modes of one set of notes: how far the home note sits above the major key's
  // home note, and the quality of the home chord
  var MODES = [
    { off: 0, mode: 'major', q: 'maj' },
    { off: 2, mode: 'dorian', q: 'min' },
    { off: 4, mode: 'phrygian', q: 'min' },
    { off: 5, mode: 'lydian', q: 'maj' },
    { off: 7, mode: 'mixolydian', q: 'maj' },
    { off: 9, mode: 'minor', q: 'min' }
  ];
  var PARENT = { major: 0, minor: 3, mixolydian: 5, dorian: 10, lydian: 7, phrygian: 8 };
  var WORD = { major: 'major', minor: 'minor', mixolydian: 'Mixolydian', dorian: 'Dorian', lydian: 'Lydian', phrygian: 'Phrygian' };
  var RARE = { lydian: 0.05, phrygian: 0.05 };   // rare modes need this much more
  var HEAD = 0.06;          // Spotify's home note's head start
  var MIN_SEC = 20;         // seconds of chords needed before any call
  var MIN_CHANGES = 6;      // chord changes needed
  var CLEAR = 0.10;         // a lead this big (over Spotify's key and the next idea) = clear
  var MIN_LEAD = 0.03;      // a near-tie keeps Spotify's key
  var LOOK_LEAD = 0.10;     // the look-alike (A major <-> F# minor) needs this much more ...
  var LOOK_HOME = 0.12;     // ... and this share of all the arrivals must land on it ...
  var LOOK_SEC = 45;        // ... after this many seconds of chords
  var ONE_NOTE = 0.14;      // share of the time on the changed note's chord that makes it a mode
  var LAST_MAX = 4;         // s: the last chord counts this long at most

  function mod12(n) { return ((Math.round(n) % 12) + 12) % 12; }
  function parse(s) { var m = /^(\d{1,2}):(maj|min|dim)$/.exec(String(s || '')); return m && +m[1] < 12 ? { root: +m[1], q: m[2] } : null; }
  function parentOf(k) { return mod12(k.pc + (PARENT[k.mode] || 0)); }

  // the chord list as stretches: [{root, q, sec}]
  function stretches(chords, end) {
    var out = [];
    if (!Array.isArray(chords)) return out;
    var pts = chords.filter(function (p) { return Array.isArray(p) && p[0] >= 0 && parse(p[1]); })
      .map(function (p) { return { t: p[0] / 10, c: parse(p[1]) }; })
      .sort(function (a, b) { return a.t - b.t; });
    for (var i = 0; i < pts.length; i++) {
      var to = i + 1 < pts.length ? pts[i + 1].t : Math.min(pts[i].t + LAST_MAX, end > pts[i].t ? end : pts[i].t + LAST_MAX);
      var sec = Math.max(0, Math.min(to - pts[i].t, 30));   // a long hole (a skipped part) counts 30 s at most
      if (sec <= 0) continue;
      var c = pts[i].c, prev = out[out.length - 1];
      if (prev && prev.root === c.root && prev.q === c.q) prev.sec += sec;
      else out.push({ root: c.root, q: c.q, sec: sec });
    }
    return out;
  }

  function find(base, chords, opts) {
    opts = opts || {};
    var res = { key: base || null, base: base || null, changed: false, confidence: 'none', why: '', scores: [], seconds: 0, changes: 0 };
    if (!base || !(base.pc >= 0) || !PARENT.hasOwnProperty(base.mode)) return res;
    var list = stretches(chords, opts.end || 0);
    var total = 0, i;
    for (i = 0; i < list.length; i++) total += list[i].sec;
    res.seconds = Math.round(total);
    res.changes = Math.max(0, list.length - 1);
    if (total < MIN_SEC || res.changes < MIN_CHANGES) { res.why = 'Listening to the chords for the home note.'; return res; }

    function share(root, q) { var s = 0; for (var j = 0; j < list.length; j++) if (list[j].root === root && list[j].q === q) s += list[j].sec; return s / total; }
    // resolutions INTO each chord, weighted by how strongly the move says "home"
    var arrive = {}, arriveAll = 0;
    for (i = 1; i < list.length; i++) {
      var a = list[i - 1], b = list[i], d = mod12(a.root - b.root);
      // V-I says home the most (a minor v much less), IV-I and bVII-I (into a major chord) a little
      var w = d === 7 ? (a.q === 'maj' ? 1 : 0.35) : d === 5 ? 0.4 : d === 10 && b.q === 'maj' ? 0.5 : 0;
      if (!w) continue;
      var id = b.root + ':' + b.q;
      arrive[id] = (arrive[id] || 0) + w * Math.min(1, b.sec / 2);   // landing and staying counts more than passing through
      arriveAll += w;
    }
    var first = list[0];

    var set = parentOf(base), basePc = mod12(base.pc);
    var cands = MODES.map(function (m) { return { pc: mod12(set + m.off), mode: m.mode, q: m.q }; });
    // one note changed, same home: Mixolydian of a major key (its bVII, against the chords with
    // the plain 7th: V and iii), Dorian of a minor key (its major IV, against bVI and iv)
    if (base.mode === 'major') cands.push({ pc: basePc, mode: 'mixolydian', q: 'maj', oneNote: share(mod12(basePc + 10), 'maj'), plain: share(mod12(basePc + 7), 'maj') + share(mod12(basePc + 4), 'min') });
    if (base.mode === 'minor') cands.push({ pc: basePc, mode: 'dorian', q: 'min', oneNote: share(mod12(basePc + 5), 'maj'), plain: share(mod12(basePc + 8), 'maj') + share(mod12(basePc + 5), 'min') });

    cands.forEach(function (c) {
      var id = c.pc + ':' + c.q;
      var s = 0.65 * share(c.pc, c.q) + 0.2 * (arriveAll ? (arrive[id] || 0) / arriveAll : 0);
      if (first.root === c.pc && first.q === c.q) s += 0.05;   // (not the last chord: the list stops wherever the listening stopped)
      if (c.pc === basePc && c.mode === base.mode) s += HEAD;
      c.score = s;
    });
    var baseC = cands.filter(function (c) { return c.pc === basePc && c.mode === base.mode; })[0];
    // the one-note modes take the base key's home score when their changed chord is used a lot
    cands.forEach(function (c) { if (c.oneNote != null) c.score = c.oneNote >= ONE_NOTE && c.oneNote > c.plain * 1.2 ? baseC.score + c.oneNote * 0.5 : 0; });

    var ranked = cands.slice().sort(function (x, y) { return y.score - x.score; });
    res.scores = ranked.map(function (c) { return { pc: c.pc, mode: c.mode, score: Math.round(c.score * 1000) / 1000 }; });
    var top = ranked[0];
    var isBase = top === baseC;
    var look = (base.mode === 'major' && top.mode === 'minor') || (base.mode === 'minor' && top.mode === 'major');
    var lead = isBase ? top.score - ranked[1].score : top.score - baseC.score - (RARE[top.mode] || 0) - (look ? LOOK_LEAD : 0);
    var came = arriveAll ? (arrive[top.pc + ':' + top.q] || 0) / arriveAll : 0;
    if (look && (opts.both || total < LOOK_SEC || came < LOOK_HOME)) lead = -1;
    if (isBase || lead < MIN_LEAD) {
      res.confidence = 'base';
      res.why = isBase ? 'The chords agree: ' + name(baseC) + ' is home.'
        : look && opts.both ? 'Both checks say ' + name(baseC) + ', and the chords use its notes.'
        : 'The chords do not clearly say otherwise: ' + name(baseC) + ' stays home.';
      return res;
    }
    res.key = { pc: top.pc, mode: top.mode };
    res.changed = true;
    var second = ranked[1] === baseC ? lead : Math.min(lead, top.score - ranked[1].score);
    res.confidence = second >= CLEAR ? 'clear' : 'leaning';
    res.why = top.oneNote != null
      ? 'The song leans on one note outside ' + name(base) + ', so it is ' + name(top) + '.'
      : 'The chords keep coming home to ' + noteName(top) + ', so it is ' + name(top) + ': ' + name(base) + '\'s notes with ' + noteName(top) + ' as home.';
    return res;
  }

  // names for the why line (soundLAB spells them through Theory when it is there)
  var SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  function noteName(k) {
    var SK = typeof window !== 'undefined' && window.SLSongKey;
    if (SK && SK.keyName) return SK.keyName({ pc: k.pc, mode: k.mode }).split(' ')[0];
    return ([1, 3, 5, 6, 8, 10].indexOf(parentOf(k)) >= 0 ? FLAT : SHARP)[k.pc];
  }
  function name(k) {
    var SK = typeof window !== 'undefined' && window.SLSongKey;
    if (SK && SK.keyName) return SK.keyName({ pc: k.pc, mode: k.mode });
    return noteName(k) + ' ' + WORD[k.mode];
  }

  var api = { find: find, stretches: stretches, parentOf: parentOf, MIN_SEC: MIN_SEC, MIN_CHANGES: MIN_CHANGES, LOOK_SEC: LOOK_SEC };
  if (typeof window !== 'undefined') window.SLModeFinder = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
