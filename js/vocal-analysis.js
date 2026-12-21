/* soundLAB vocal analysis (window.SLVocalAnalysis) — pure functions that turn
 * a take's pitch frames into the Voice page's score card. No DOM, no audio:
 * runs in Node for tests. Frames come from js/vocal.js every hop:
 *   { t (s from take start), midi (float, NaN = no pitch), clarity (NSDF peak
 *     0..1), rms (0..1), peak (0..1, max |sample| in the hop) }
 * Targets (optional): [{ t, d, midi }] in the same time base. Without targets
 * the take is split into the notes you actually held (segment()).
 * score() returns plain numbers + one tip; nothing here guesses beyond what
 * the frames show (a metric with too little data is null, never invented).
 * opts.tol = the "in tune" window in cents (the Voice page's Strict 10 /
 * Normal 25 / Easy 50; default IN_TUNE). Frames may carry `tone` (one frame
 * of SLVoiceDSP.tone: cpp, h1h2, ring, centroid); the card's `tone` is their
 * median over the sung frames (SLVoiceDSP.summary) with plain words.
 * THE KEY (2.6.3): with no targets, opts.keys = [{t, mask}] (12 booleans by
 * pitch class, in time order; the first one holds from the start) measures
 * each note you held against the nearest note OF THE KEY at that time, not the
 * nearest of all 12: a C sung in D major is 100 cents off its key note. A key
 * change inside the take moves to the new key's notes. No keys = all 12.
 * SLIDING INTO HOME + SUB-SCORES (2.8.x, the owner: "score should consider
 * sliding into home for the score overall ... more metric and complex
 * scoring, sub sets of score"): each note has a WAY IN (from = cents where the
 * voice came in, landing = s until it settled inside LAND, turns = changes of
 * direction bigger than SWING on the way, overshoot = cents past the note,
 * slide = 'direct' | 'slide' | 'over' | 'hunt' | 'none') and a HOME (the part
 * after the landing). In tune, average off, wobble and drift read the home
 * part only: a slide that lands is not a pitch fault (listeners judge a note
 * by its steady centre; Larrouy-Maestri & Pfordresher). The way in has its
 * own score (slideScore: a landing within SLIDE_FAST is full marks, a smooth
 * slide by SLIDE_OK still 85+, slower, searching or overshooting costs, never
 * landing is 0). A note whose voice stops while the pitch drops FALL+ cents in
 * its last 0.2 s is a fall-off (fall). card.subs = {pitch, slide, steady,
 * timing, tone} (0-100, null = no data: timing only with a beat), card.slides
 * (counts of each way in), card.falls, card.held (share of each target's
 * length sung), card.spread (timing consistency); the grade is the WEIGHTS mix
 * of the subs there are, times the share of target notes sung. tip() speaks for
 * the weakest sub-score under 80, after input problems.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SLVocalAnalysis = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var IN_TUNE = 25;      // cents either side that count as "in tune"
  var LAND = 50;         // cents: "landed" once inside this for LAND_HOLD s
  var LAND_HOLD = 0.1;
  var CLARITY_MIN = 0.8; // NSDF clarity below this = not a sung pitch
  // sliding into home: the way into a note
  var SLIDE_FAST = 0.15; // s: landed this fast = full marks
  var SLIDE_OK = 0.3;    // s: a smooth slide that lands by now still scores 85+
  var SLIDE_SLOW = 0.6;  // s: slower than this scores 30 or less
  var SWING = 25;        // cents: a turn of direction bigger than this on the way in = searching
  var OVERSHOOT = 35;    // cents past the note before settling = an overshoot
  var FALL = 60;         // cents: the pitch dropping this much as the voice stops = a fall-off
  // the grade: how much each sub-score counts (the ones a take has)
  var WEIGHTS = { pitch: 35, slide: 20, steady: 15, timing: 15, tone: 15 };
  var SUBS = ['pitch', 'slide', 'steady', 'timing', 'tone'];

  function mod12(n) { return ((n % 12) + 12) % 12; }
  // the key at time t: the last {t, mask} at or before it (the first one holds from the start)
  function maskAt(keys, t) {
    if (!keys || !keys.length) return null;
    var m = keys[0].mask;
    for (var i = 1; i < keys.length; i++) { if (keys[i].t <= t) m = keys[i].mask; else break; }
    return m;
  }
  // the nearest note of the key (all 12 when there is no key)
  function keyNote(midi, mask) {
    if (!mask || !isFinite(midi)) return Math.round(midi);
    var best = Math.round(midi), bd = Infinity;
    for (var n = Math.floor(midi) - 6; n <= Math.ceil(midi) + 6; n++) {
      if (!mask[mod12(n)]) continue;
      var d = Math.abs(midi - n);
      if (d < bd - 1e-9) { bd = d; best = n; }
    }
    return best;
  }
  function cleanKeys(keys) {
    if (!Array.isArray(keys)) return null;
    var out = keys.filter(function (k) { return k && isFinite(k.t) && Array.isArray(k.mask) && k.mask.length === 12 && k.mask.some(Boolean); })
      .map(function (k) { return { t: +k.t, mask: k.mask.map(Boolean) }; });
    out.sort(function (a, b) { return a.t - b.t; });
    return out.length ? out : null;
  }

  function db(x) { return x > 0 ? 20 * Math.log(x) / Math.LN10 : -120; }
  function mean(a) { if (!a.length) return NaN; var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s / a.length; }
  function std(a) {
    if (a.length < 2) return NaN;
    var m = mean(a), s = 0;
    for (var i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m);
    return Math.sqrt(s / (a.length - 1));
  }
  function median(a) {
    if (!a.length) return NaN;
    var b = a.slice().sort(function (x, y) { return x - y; }), h = b.length >> 1;
    return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2;
  }
  function pct(a, p) {
    if (!a.length) return NaN;
    var b = a.slice().sort(function (x, y) { return x - y; });
    return b[Math.min(b.length - 1, Math.max(0, Math.round(p * (b.length - 1))))];
  }
  function voiced(f, gate) {
    return f && isFinite(f.midi) && f.clarity >= CLARITY_MIN && f.rms >= gate;
  }
  // centred moving average over `w` seconds (smooths vibrato away)
  function smooth(ts, xs, w) {
    var out = new Array(xs.length), j0 = 0, j1 = 0, s = 0;
    for (var i = 0; i < xs.length; i++) {
      while (j1 < xs.length && ts[j1] <= ts[i] + w / 2) { s += xs[j1]; j1++; }
      while (ts[j0] < ts[i] - w / 2) { s -= xs[j0]; j0++; }
      out[i] = s / (j1 - j0);
    }
    return out;
  }
  // least-squares slope (units per second)
  function slope(ts, xs) {
    if (xs.length < 3) return NaN;
    var mt = mean(ts), mx = mean(xs), n = 0, d = 0;
    for (var i = 0; i < xs.length; i++) { n += (ts[i] - mt) * (xs[i] - mx); d += (ts[i] - mt) * (ts[i] - mt); }
    return d ? n / d : NaN;
  }

  // the noise gate: twice the quiet floor, but never closer than 20 dB under
  // the loud part (a take that is all singing has no quiet floor to read)
  function gateFor(frames) {
    var r = frames.map(function (f) { return f.rms || 0; }).filter(function (x) { return x > 0; });
    if (!r.length) return 0.004;
    return Math.max(0.004, Math.min(pct(r, 0.1) * 2, pct(r, 0.95) / 10));
  }

  // Notes you actually held, when there were no targets: runs of voiced
  // frames that stay within half a semitone of their running median. Each is
  // measured against the nearest note of the key at its start (keys), else
  // the nearest of all 12.
  function segment(frames, gate, keys) {
    if (gate == null) gate = gateFor(frames);
    keys = cleanKeys(keys);
    var notes = [], cur = null, gapT = 0;
    function close() {
      if (cur && cur.frames.length >= 4 && cur.frames[cur.frames.length - 1].t - cur.frames[0].t >= 0.08) {
        var m = median(cur.frames.map(function (f) { return f.midi; }));
        var t0 = cur.frames[0].t, t1 = cur.frames[cur.frames.length - 1].t;
        var mask = maskAt(keys, t0), kn = keyNote(m, mask);
        notes.push({ t: t0, d: Math.max(0.05, t1 - t0), midi: kn, found: true, sungMidi: Math.round(m), inKey: kn === Math.round(m) });
      }
      cur = null;
    }
    for (var i = 0; i < frames.length; i++) {
      var f = frames[i];
      if (!voiced(f, gate)) {
        if (cur && f.t - gapT > 0.12) close();
        continue;
      }
      gapT = f.t;
      if (cur) {
        var m = median(cur.frames.slice(-8).map(function (x) { return x.midi; }));
        if (Math.abs(f.midi - m) > 0.6) close();
      }
      if (!cur) cur = { frames: [] };
      cur.frames.push(f);
    }
    close();
    return notes;
  }

  // one target note against the frames inside it
  function noteStats(target, frames, gate, lag, tol) {
    tol = tol > 0 ? tol : IN_TUNE;
    var t0 = target.t + lag, t1 = target.t + target.d + lag;
    var inside = frames.filter(function (f) { return f.t >= t0 && f.t < t1; });
    var v = inside.filter(function (f) { return voiced(f, gate); });
    var res = { midi: target.midi, t: target.t, d: target.d, frames: v.length, sung: v.length >= 3 && v[v.length - 1].t - v[0].t >= Math.min(0.12, target.d / 3) };
    if (target.sungMidi != null) { res.sungMidi = target.sungMidi; res.inKey = target.inKey; }
    if (!res.sung) return res;
    // octave-tolerant: a note sung an octave off is judged in its own octave
    // only when it is a whole octave away (a man singing a C5 target as C4)
    var med = median(v.map(function (f) { return f.midi; }));
    var oct = Math.round((med - target.midi) / 12) * 12;
    res.octave = oct;
    var ts = v.map(function (f) { return f.t; });
    var cents = v.map(function (f) { return (f.midi - target.midi - oct) * 100; });
    res.onset = ts[0] - target.t - lag; // s after the target started
    res.held = Math.min(1, (ts[ts.length - 1] - ts[0]) / Math.max(0.05, target.d)); // share of the note's length sung
    // landing: the first time the line stays inside LAND for LAND_HOLD (light =
    // frame noise smoothed away); a vibrato wider than LAND lands on the line with
    // the vibrato averaged down, held twice as long
    var light = smooth(ts, cents, 0.04);
    var land = landAt(ts, light, LAND_HOLD);
    if (land == null) land = landAt(ts, smooth(ts, cents, 0.12), LAND_HOLD * 2);
    res.landed = land != null;
    res.landing = land != null ? ts[land] - ts[0] : null;
    // a fall-off at the end is judged on its own (card.falls), not as wobble or drift
    res.fall = fallOff(ts, cents, land, frames, gate);
    var endAt = cents.length;
    if (res.fall) { while (endAt > land + 5 && ts[endAt - 1] >= ts[ts.length - 1] - 0.2) endAt--; }
    // the home part: from the landing on (all of it when the voice never settled)
    var after = land != null ? cents.slice(land, endAt) : cents, at = land != null ? ts.slice(land, endAt) : ts;
    // in tune = the centre of the pitch (vibrato smoothed out) within tol c, read
    // at home (smoothed inside the home part, so the slide never leaks in)
    var centre = smooth(ts, cents, 0.22), sm = smooth(at, after, 0.22);
    res.inTune = sm.filter(function (c) { return Math.abs(c) <= tol; }).length / sm.length;
    res.inTuneAll = centre.filter(function (c) { return Math.abs(c) <= tol; }).length / centre.length;
    res.homeFrames = sm.length;
    res.offset = mean(after);
    res.absOff = mean(after.map(Math.abs));
    // steadiness = wobble of the vibrato-free line; vibrato = what's left
    res.wobble = std(sm);
    var resid = after.map(function (c, k) { return c - sm[k]; });
    var dur = at.length ? at[at.length - 1] - at[0] : 0;
    res.heldSec = dur;
    res.drift = dur >= 0.8 ? slope(at, sm) : null;
    var cross = 0;
    for (var k = 1; k < resid.length; k++) if ((resid[k - 1] < 0) !== (resid[k] < 0)) cross++;
    var rate = dur > 0.4 ? cross / 2 / dur : 0, ext = std(resid) * Math.SQRT2;
    res.vibrato = dur >= 0.6 && rate >= 4 && rate <= 8.5 && ext >= 15 ? { rate: rate, width: ext } : null;
    wayIn(res, ts, cents, light, land, res.vibrato);
    res.slideScore = slideScore(res);
    return res;
  }
  // the first index from which `line` stays inside LAND for `hold` s (or to the end, for half that)
  function landAt(ts, line, hold) {
    for (var i = 0; i < line.length; i++) {
      if (Math.abs(line[i]) > LAND) continue;
      var j = i;
      while (j < line.length && Math.abs(line[j]) <= LAND) j++;
      if (ts[j - 1] - ts[i] >= hold || j === line.length && ts[j - 1] - ts[i] >= hold / 2) return i;
      i = j - 1;
    }
    return null;
  }
  // the way into a note: where the voice came in, the turns on the way (up to 0.1 s
  // after landing), how far past the note it went. With a vibrato on the note the
  // turns stop at the landing and the overshoot is what goes past the vibrato's own width
  function wayIn(res, ts, cents, lc, land, vib) {
    var n = cents.length;
    res.from = median(cents.slice(0, Math.min(3, n)));
    var stop = n - 1;
    if (land != null) { stop = land; while (!vib && stop + 1 < n && ts[stop + 1] - ts[land] <= 0.1) stop++; }
    // turns: a zigzag with a SWING threshold
    var turns = 0, dir = 0, ext = lc[0];
    for (var i = 1; i <= stop; i++) {
      var x = lc[i];
      if (!dir) { if (Math.abs(x - lc[0]) > SWING) { dir = x > lc[0] ? 1 : -1; ext = x; } }
      else if (dir > 0) { if (x > ext) ext = x; else if (ext - x > SWING) { turns++; dir = -1; ext = x; } }
      else if (x < ext) ext = x;
      else if (x - ext > SWING) { turns++; dir = 1; ext = x; }
    }
    res.turns = turns;
    // overshoot: past the note on the far side from where the voice came in
    var side = res.from < -LAND ? 1 : res.from > LAND ? -1 : 0, over = 0;
    if (side) {
      for (var k = 0; k <= stop; k++) over = Math.max(over, side * lc[k]);
      // with a vibrato: only what goes past the vibrato's own width just after landing
      if (vib && land != null) for (var q = land; q < n && ts[q] - ts[land] <= 0.1; q++) over = Math.max(over, side * lc[q] - vib.width);
    }
    over = Math.max(0, over);
    res.overshoot = over;
    res.slide = land == null ? 'none'
      : turns >= 2 ? 'hunt'
      : over > OVERSHOOT ? 'over'
      : Math.abs(res.from) <= LAND && res.landing <= 0.06 ? 'direct' : 'slide';
  }
  // the note ends with the voice stopping while the pitch drops: a fall-off (cents), else 0
  function fallOff(ts, cents, land, frames, gate) {
    var n = ts.length, end = ts[n - 1];
    if (land == null || end - ts[land] < 0.3) return 0;
    // the voice must stop: nothing voiced within 0.1 s after the note's last sung frame
    var lo0 = 0, hi0 = frames.length;
    while (lo0 < hi0) { var mid = (lo0 + hi0) >> 1; if (frames[mid].t <= end) lo0 = mid + 1; else hi0 = mid; }
    for (var i = lo0; i < frames.length && frames[i].t <= end + 0.1; i++) if (frames[i].t > end && voiced(frames[i], gate)) return 0;
    var body = [], tail = [];
    for (var k = land; k < n; k++) (ts[k] >= end - 0.2 ? tail : body).push(cents[k]);
    if (body.length < 5 || tail.length < 3) return 0;
    var lo = Math.min.apply(null, smooth(ts.slice(n - tail.length), tail, 0.04));
    var drop = median(body) - lo;
    return drop >= FALL ? drop : 0;
  }
  // 0..1: how well a sung note slid into home (null = not sung: counted as missed instead)
  function slideScore(n) {
    if (!n || !n.sung) return null;
    if (!n.landed) return 0;
    var t = n.landing, s;
    if (t <= SLIDE_FAST) s = 1;
    else if (t <= SLIDE_OK) s = 1 - 0.15 * (t - SLIDE_FAST) / (SLIDE_OK - SLIDE_FAST);
    else if (t <= SLIDE_SLOW) s = 0.85 - 0.55 * (t - SLIDE_OK) / (SLIDE_SLOW - SLIDE_OK);
    else s = 0.3 * Math.max(0, 1 - (t - SLIDE_SLOW) / 0.6);
    if (n.overshoot > OVERSHOOT) s *= Math.max(0.6, 1 - (n.overshoot - OVERSHOOT) / 150);
    if (n.turns >= 2) s *= Math.max(0.55, 1 - 0.15 * (n.turns - 1));
    return s;
  }

  /* score(frames, targets?, opts?) -> card
   *   opts.lag   s to shift targets by (output + input latency), default 0
   *   opts.timed true when targets came with a beat (timing is scored)
   */
  function score(frames, targets, opts) {
    opts = opts || {};
    frames = (frames || []).filter(function (f) { return f && isFinite(f.t); }).sort(function (a, b) { return a.t - b.t; });
    var gate = gateFor(frames), lag = +opts.lag || 0, tol = +opts.tol > 0 ? +opts.tol : IN_TUNE;
    var free = !targets || !targets.length;
    var keys = free ? cleanKeys(opts.keys) : null;
    var notes = free ? segment(frames, gate, keys) : targets;
    var stats = notes.map(function (n) { return noteStats(n, frames, gate, free ? 0 : lag, tol); });
    var sung = stats.filter(function (s) { return s.sung; });
    var v = frames.filter(function (f) { return voiced(f, gate); });
    // noise = the gaps that are clearly quieter than the singing (10 dB+)
    var sungRms = median(v.map(function (f) { return f.rms; }));
    var quiet = frames.filter(function (f) { return !voiced(f, gate) && f.rms > 0 && (!isFinite(sungRms) || f.rms < sungRms / 3); });
    var w = function (key, list) { // mean of a per-note stat, weighted by the frames it was read from (the home part)
      var tot = 0, n = 0;
      (list || sung).forEach(function (s) {
        var fw = s.homeFrames != null ? s.homeFrames : s.frames;
        if (s[key] != null && isFinite(s[key]) && fw) { tot += s[key] * fw; n += fw; }
      });
      return n ? tot / n : null;
    };
    // sharp / flat is read from the notes on the key: a note off the key is a
    // wrong note (counted by offKey and in tune %), not a sharp or flat one
    var onKey = keys ? sung.filter(function (s) { return s.inKey !== false; }) : sung;
    var vib = sung.filter(function (s) { return s.vibrato; });
    var landings = sung.filter(function (s) { return s.landing != null; }).map(function (s) { return s.landing; });
    var drifts = sung.filter(function (s) { return s.drift != null && isFinite(s.drift); }).map(function (s) { return s.drift; });
    var loud = v.map(function (f) { return db(f.rms); });
    var card = {
      free: free,
      notes: notes.length,
      sungNotes: sung.length,
      missed: free ? 0 : stats.length - sung.length,
      voicedSec: v.length && frames.length > 1 ? v.length * ((frames[frames.length - 1].t - frames[0].t) / (frames.length - 1)) : 0,
      inTune: w('inTune'),
      offset: w('offset', onKey),
      absOff: w('absOff', onKey),
      landing: landings.length ? median(landings) : null,
      wobble: w('wobble'),
      drift: drifts.length ? median(drifts) : null,
      vibrato: vib.length ? { rate: mean(vib.map(function (s) { return s.vibrato.rate; })), width: mean(vib.map(function (s) { return s.vibrato.width; })), notes: vib.length } : null,
      timing: (!free && opts.timed && sung.length) ? median(sung.map(function (s) { return s.onset; })) : null,
      loudness: loud.length ? mean(loud) : null,
      dynamics: loud.length > 5 ? pct(loud, 0.9) - pct(loud, 0.1) : null,
      clipped: frames.filter(function (f) { return f.peak >= 0.985; }).length,
      noise: quiet.length >= 10 ? db(pct(quiet.map(function (f) { return f.rms; }), 0.25)) : null, // the quieter gaps, not breaths
      clarity: v.length ? mean(v.map(function (f) { return f.clarity; })) : null,
      tol: tol,
      key: !!keys,
      offKey: free ? notes.filter(function (n) { return n.inKey === false; }).length : 0,
      perNote: stats
    };
    var DSP = typeof SLVoiceDSP !== 'undefined' ? SLVoiceDSP : (typeof require === 'function' ? tryRequire() : null);
    card.tone = DSP ? DSP.summary(v.map(function (f) { return f.tone; })) : null;
    card.toneWords = card.tone && DSP ? DSP.words(card.tone) : null;
    card.snr = card.loudness != null && card.noise != null ? card.loudness - card.noise : null;
    // sliding into home: how the sung notes got there
    var landed = sung.filter(function (s) { return s.landed; });
    var moved = landed.filter(function (s) { return s.slide !== 'direct'; });
    card.slides = {
      landed: landed.length, of: sung.length,
      direct: count(sung, 'direct'), slide: count(sung, 'slide'), over: count(sung, 'over'), hunt: count(sung, 'hunt'), none: count(sung, 'none'),
      from: moved.length ? median(moved.map(function (s) { return Math.abs(s.from); })) : null,
      time: moved.length ? median(moved.map(function (s) { return s.landing; })) : null
    };
    card.falls = sung.filter(function (s) { return s.fall >= FALL; }).length;
    // with targets: the share of each note's length that was sung (a missed note = 0)
    card.held = free || !stats.length ? null : mean(stats.map(function (s) { return s.sung ? s.held : 0; }));
    // timing consistency: how much the entries spread (median distance from their median)
    var ons = (!free && opts.timed) ? sung.map(function (s) { return s.onset; }) : [];
    card.spread = ons.length >= 3 ? median(ons.map(function (o) { return Math.abs(o - card.timing); })) : null;
    card.subs = subScores(card, sung);
    card.grade = grade(card);
    card.tip = tip(card);
    return card;
  }
  function count(list, kind) { return list.filter(function (s) { return s.slide === kind; }).length; }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  // 1 at `good`, 0 at `bad`, straight between (either direction)
  function lin(v, good, bad) { return clamp01((v - bad) / (good - bad)); }
  function wmean(parts) {
    var t = 0, w = 0;
    parts.forEach(function (p) { if (p[0] != null && isFinite(p[0])) { t += p[0] * p[1]; w += p[1]; } });
    return w ? t / w : null;
  }
  /* the sub-scores, 0-100 (null = the take has nothing to judge it by):
   *   pitch  = the home part of each note in tune (70) + how centred it sits (30: 5 c off = all, 35 c = none)
   *   slide  = sliding into home: each sung note's way in (slideScore)
   *   steady = wobble on the held part (55), drift on long notes (20), ends that fall off (25)
   *   timing = only with a beat: coming in on time (65) + holding each note its length (35)
   *   tone   = clear vs breathy (x2), closure, ring (good 1, ok .7, bad .35) */
  function subScores(c, sung) {
    var s = { pitch: null, slide: null, steady: null, timing: null, tone: null };
    if (c.inTune != null) s.pitch = 0.7 * c.inTune + 0.3 * (c.absOff == null ? 1 : lin(c.absOff, 5, 35));
    var sl = sung.map(function (n) { return n.slideScore; }).filter(function (x) { return x != null; });
    if (sl.length) s.slide = mean(sl);
    if (c.wobble != null) {
      s.steady = wmean([[lin(c.wobble, 6, 30), 0.55], [c.drift == null ? null : lin(Math.abs(c.drift), 5, 40), 0.2],
        [c.sungNotes ? 1 - c.falls / c.sungNotes : null, 0.25]]);
    }
    if (c.timing != null) {
      var on = mean(sung.map(function (n) { return lin(Math.max(0, n.onset), 0.05, 0.35); }));
      s.timing = wmean([[on, 0.65], [c.held, 0.35]]);
    }
    var w = c.toneWords, B = { good: 1, ok: 0.7, bad: 0.35 };
    if (w && (w.clearBand || w.closureBand || w.ringBand)) {
      s.tone = wmean([[w.clearBand ? B[w.clearBand] : null, 2], [w.closureBand ? B[w.closureBand] : null, 1], [w.ringBand ? B[w.ringBand] : null, 1]]);
    } else if (c.clarity != null) s.tone = c.clarity >= 0.93 ? 1 : c.clarity >= 0.86 ? 0.7 : 0.35;
    SUBS.forEach(function (k) { if (s[k] != null) s[k] = Math.round(100 * clamp01(s[k])); });
    return s;
  }

  // 0-100: the sub-scores mixed by WEIGHTS (only the ones the take has); a missed note costs
  function grade(c) {
    var s = c.subs || {}, t = 0, w = 0;
    if (s.pitch == null) return null;
    SUBS.forEach(function (k) { if (s[k] != null) { t += s[k] * WEIGHTS[k]; w += WEIGHTS[k]; } });
    var g = t / w;
    if (c.notes && !c.free) g *= c.sungNotes / c.notes;
    return Math.round(Math.max(0, Math.min(100, g)));
  }

  function clarityWord(c) {
    if (c == null) return '';
    return c >= 0.93 ? 'Clear' : c >= 0.86 ? 'A little airy' : 'Breathy';
  }

  function tryRequire() { try { return require('./voice-dsp.js'); } catch (e) { return null; } }

  // ONE plain next step, most urgent first: the input, missed or off-key
  // notes, then the weakest sub-score under 80 speaks
  function tip(c) {
    if (!c.voicedSec || c.voicedSec < 0.3) return 'No singing heard. Check the input side (Left or Right) and that the meter moves when you sing.';
    if (c.clipped > 3) return 'Your input is too loud and clipping. Turn the gain down a little on the UR24C (input 2).';
    if (c.snr != null && c.snr < 18) return 'There is a lot of noise under your voice. Sing closer to the mic or raise the gain a little.';
    if (c.missed && c.missed >= Math.max(1, c.notes / 3)) return 'Some notes were not sung. Take a breath before the pattern starts and sing every note.';
    if (c.key && c.offKey && c.offKey >= Math.max(2, c.notes / 4)) return 'Some notes were outside the key. Hear the key\'s home note first, and land on the notes of the key.';
    var s = c.subs || {}, weak = null;
    SUBS.forEach(function (k) { if (s[k] != null && s[k] < 80 && (weak == null || s[k] < s[weak])) weak = k; });
    var t = weak ? TIPS[weak](c) : '';
    if (t) return t;
    if (c.grade != null && c.grade >= 85) {
      var sl = c.slides;
      return sl && sl.slide + sl.over >= 2 && s.slide >= 85 ? 'Great take. Your slides land right on the note: keep them. Try a higher pattern next.'
        : 'Great take. Try a higher pattern or a faster tempo next.';
    }
    return 'Good work. Sing it once more and listen back for the notes that turned yellow or red.';
  }
  var TIPS = {
    pitch: function (c) {
      if (c.offset != null && c.offset > 15) return 'You run a little sharp. Relax your throat and do not push. Think of landing on top of the note gently.';
      if (c.offset != null && c.offset < -15) return 'You run a little flat. Use more breath support and think of the note as slightly higher.';
      return 'Aim for the middle of each note. Hum it first, then sing it on the same pitch.';
    },
    slide: function (c) {
      var sl = c.slides || {};
      if (sl.none && sl.none >= Math.max(1, sl.of / 4)) return 'Some notes never settled. Slide in if you like, but stop the slide on the note and stay there.';
      if (sl.hunt + sl.over >= Math.max(1, sl.landed / 3)) return 'You search for some notes (past them, then back). Hear the note in your head first, then slide straight in and stop on it.';
      if (sl.time != null && sl.time > SLIDE_OK) return 'Your slides land late (' + Math.round(sl.time * 1000) + ' ms). Slide in quicker: be on the note within a quarter second.';
      return '';
    },
    steady: function (c) {
      if (c.falls && c.falls >= Math.max(1, c.sungNotes / 4)) return 'You drop off the ends of notes. Keep the pitch up until the sound stops.';
      if (c.wobble != null && c.wobble > 15) return 'Held notes wobble. Keep the air steady, like a slow even stream.';
      if (c.drift != null && Math.abs(c.drift) > 20) return 'Long notes ' + (c.drift > 0 ? 'creep sharp' : 'sag flat') + ' as you hold them. Keep the support going to the end of the note.';
      return 'Hold each note still once you land on it. Keep the air steady to the end.';
    },
    timing: function (c) {
      if (c.timing != null && c.timing > 0.12) return 'You come in late. Breathe on the beat before, then start right on the beat.';
      if (c.held != null && c.held < 0.75) return 'Hold each note for its full length before moving on.';
      return 'Come in right on the beat: breathe on the beat before.';
    },
    tone: function (c) {
      if (c.toneWords && c.toneWords.tip) return c.toneWords.tip;
      if (c.clarity != null && c.clarity < 0.86) return 'The tone is breathy. Close the gap a little: a gentle "ng" hum, then open to the vowel.';
      return '';
    }
  };

  return { score: score, segment: segment, gateFor: gateFor, clarityWord: clarityWord, keyNote: keyNote, maskAt: maskAt, IN_TUNE: IN_TUNE,
    WEIGHTS: WEIGHTS, SUBS: SUBS, slideScore: slideScore,
    _t: { smooth: smooth, slope: slope, median: median, noteStats: noteStats, subScores: subScores } };
});
