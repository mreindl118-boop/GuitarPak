/* soundLAB (from Key Lights) - follow the key of a song WHILE it plays (pure maths, no DOM, no sound device).
 *
 * How it works, in plain steps:
 *   1. The sound arrives in small pieces. It is cut into the same overlapping
 *      slices the key finder uses. Each slice becomes twelve "note buckets".
 *   2. About once a second the last 12 seconds of music are compared with the
 *      twelve possible sets of seven notes (a major key and its relative minor
 *      share one set).
 *   3. The part of the song heard so far has a "home" set. When another set
 *      explains the last seconds clearly better, and keeps doing so, that is a
 *      key change.
 *   4. The moment the music really changed is then looked up in the last
 *      45 seconds, so the next play can move the lights right on time.
 *
 * It is careful on purpose: a borrowed chord, a short bridge or a noisy drum
 * break must not move the lights. It only speaks up for a change that lasts.
 *
 * Sets are numbered 0-11 by the major key with those notes (0 = C major / A minor).
 * Which home note goes with a new set is the caller's choice: see follow().
 *
 * Browser: window.KLKeyTrack.  Node: module.exports.
 */
(function () {
  'use strict';
  var KF = (typeof window !== 'undefined' && window.KLKeyFinder) || (typeof require === 'function' ? require('./keyfinder.js') : null);

  var N = 8192, HOP = 2048;                 // the key finder's slice and step
  var MAJOR = [0, 2, 4, 5, 7, 9, 11];
  var PARENT = { major: 0, minor: 3, mixolydian: 5, dorian: 10, lydian: 7, phrygian: 8 };
  var DEFAULTS = {
    window: 12,        // seconds of music the "now" view looks at
    fill: 0.6,         // share of that window that must really have been heard
    settle: 20,        // seconds of a part that must be heard before a change away from it can count
    lead: 0.12,        // how much better the new set must explain the music ...
    hold: 8,           // ... and for how many seconds in a row
    strongLead: 0.3,   // a very clear change (the sets share few notes) ...
    strongHold: 4,     // ... counts sooner
    nearLead: 0.16,    // sets one note apart (a fifth away) need more ...
    nearHold: 12,      // ... for longer: borrowed chords look like this
    minScore: 0.45,    // the new set must explain the music well, not merely better
    homeMargin: 0.04,  // the part so far must really prefer its home over the new set
    rehome: 0.06,      // the part so far clearly prefers another home: correct it quietly
    grace: 2,          // seconds a candidate may stop leading without starting over
    fresh: 5,          // the last seconds must still agree when a change is called
    lookback: 45,      // seconds searched for the moment of the change
    jump: 2            // a gap this big between the clock and the sound = a seek
  };

  function mod12(n) { return ((n % 12) + 12) % 12; }
  // the set of a key: 0-11, named by the major key with the same notes
  function setOf(key) { return mod12(key.pc + (PARENT[key.mode] || 0)); }
  // Home note after a change. shift = how far the SET moved, in semitones.
  // Major to the minor on the same home note (and back) keeps the home note;
  // everything else moves the whole key by the shift and keeps its mode.
  function follow(prev, shift) {
    shift = mod12(shift);
    if (!shift) return { pc: prev.pc, mode: prev.mode };
    if (prev.mode === 'major' && shift === 3) return { pc: prev.pc, mode: 'minor' };
    if (prev.mode === 'minor' && shift === 9) return { pc: prev.pc, mode: 'major' };
    return { pc: mod12(prev.pc + shift), mode: prev.mode };
  }

  // Twelve note buckets of ONE slice: the key finder's own recipe (chromaOf with its
  // standard settings), kept per slice so any stretch of the song can be added up fast.
  // peaks: Float32Array [f0, a0, f1, a1, ...]; out: 12 numbers.
  var frameTmp = new Float64Array(12);
  function bucketsOf(peaks, tuning, out) {
    var j, sum = 0;
    for (j = 0; j < 12; j++) frameTmp[j] = 0;
    for (j = 0; j < peaks.length; j += 2) {
      var f = peaks[j];
      if (f < 55) continue;
      var p = 69 + 12 * Math.log(f / 440) / Math.LN2 - tuning, near = Math.round(p), d = p - near;
      var w = Math.cos(Math.PI * d); w *= w;
      var oct = Math.log(f / 330) / Math.LN2;
      frameTmp[mod12(near)] += peaks[j + 1] * Math.exp(-0.5 * (oct / 1.7) * (oct / 1.7)) * w;
    }
    for (j = 0; j < 12; j++) { var v = frameTmp[j] - 0.1 * frameTmp[(j + 5) % 12]; out[j] = v > 0 ? v : 0; }
    for (j = 0; j < 12; j++) sum += out[j];
    if (sum <= 0) return false;
    var gain = Math.sqrt(sum) / sum;
    for (j = 0; j < 12; j++) out[j] *= gain;
    return true;
  }

  // how well each of the twelve sets explains twelve buckets (best of its major and minor key)
  function setScores(vec) {
    var r = KF.rankKeys(vec), s = [], i;
    for (i = 0; i < 12; i++) s.push(-2);
    for (i = 0; i < r.length; i++) {
      var set = r[i].mode === 'minor' ? (r[i].pc + 3) % 12 : r[i].pc;
      if (r[i].score > s[set]) s[set] = r[i].score;
    }
    return s;
  }
  function inSet(set) { var m = []; for (var i = 0; i < 12; i++) m.push(0); for (var k = 0; k < 7; k++) m[(set + MAJOR[k]) % 12] = 1; return m; }

  function create(options) {
    var o = {}, key;
    for (key in DEFAULTS) o[key] = options && typeof options[key] === 'number' ? options[key] : DEFAULTS[key];

    var sr = 0, pend = new Float32Array(N), fill = 0, endPos = null;
    var frames = [], cum = new Float64Array(12 * 1025), sx = 0, sy = 0, tuneUsed = 0;
    var seg = { start: null, idx: 0, sure: false }, home = null, cand = null, lastEval = -1e9, last = null;
    var runs = 0, rehomed = 0, blocked = 0, log = [];

    function restart() {
      fill = 0; endPos = null; frames = []; sx = sy = 0; tuneUsed = 0;
      seg = { start: null, idx: 0, sure: false }; home = null; cand = null; lastEval = -1e9; last = null; log = []; runs++;
    }
    function tuning() { return (sx === 0 && sy === 0) ? 0 : Math.atan2(sy, sx) / (2 * Math.PI); }
    function span(a, b) { var v = []; for (var k = 0; k < 12; k++) v.push(cum[b * 12 + k] - cum[a * 12 + k]); return v; }
    function addUp(i) { for (var k = 0; k < 12; k++) cum[(i + 1) * 12 + k] = cum[i * 12 + k] + frames[i].v[k]; }
    function addFrame(peaks, t) {
      var pk = new Float32Array(peaks.length * 2), i;
      for (i = 0; i < peaks.length; i++) {
        pk[2 * i] = peaks[i].f; pk[2 * i + 1] = peaks[i].a;
        var p = 12 * Math.log(peaks[i].f / 440) / Math.LN2, d = p - Math.round(p);
        sx += peaks[i].a * Math.cos(2 * Math.PI * d); sy += peaks[i].a * Math.sin(2 * Math.PI * d);
      }
      var fr = { t: t, pk: pk, v: new Float32Array(12) };
      bucketsOf(pk, tuneUsed, fr.v);
      frames.push(fr);
      if ((frames.length + 1) * 12 > cum.length) { var big = new Float64Array(cum.length * 2); big.set(cum); cum = big; }
      addUp(frames.length - 1);
      if (seg.start === null) seg.start = t;
    }
    // The recording's tuning is measured as the song goes. When the measure moves, every slice is
    // sorted into its buckets again. Right at a quarter tone the note NAMES can flip by one
    // semitone: then the home set is renamed with them, so no key change is made up.
    function retune() {
      var raw = tuning() - tuneUsed, turns = Math.round(raw), diff = raw - turns;
      if (Math.abs(diff) < 0.04) return;               // also when only the NAME of the same pitch grid moved: keep the one in use
      tuneUsed = tuning();
      for (var i = 0; i < frames.length; i++) { bucketsOf(frames[i].pk, tuneUsed, frames[i].v); addUp(i); }
      if (turns) { if (home !== null) home = mod12(home - turns); if (cand) cand.set = mod12(cand.set - turns); }
    }
    // the slice where the music moved from set `from` to set `to`: the low point of the running
    // "new notes minus old notes" sum over the last seconds
    function changePoint(from, to, t) {
      var a = inSet(from), b = inSet(to), n = frames.length, lo = n, i, k;
      while (lo > seg.idx && frames[lo - 1].t >= t - o.lookback) lo--;
      var sum = 0, low = Infinity, at = lo;
      for (i = lo; i < n; i++) {
        if (sum < low) { low = sum; at = i; }
        var v = frames[i].v, e = 0;
        for (k = 0; k < 12; k++) e += (b[k] - a[k]) * v[k];
        sum += e;
      }
      return at;
    }

    function evaluate(out) {
      var n = frames.length, t = frames[n - 1].t, hop = HOP / sr, i;
      retune();
      var a = n; while (a > seg.idx && frames[a - 1].t > t - o.window) a--;
      var segSec = (n - seg.idx) * hop;
      if (home === null) {                                   // a new part: first hear enough of it
        if (segSec < o.settle) { last = { t: t, home: null, best: null, lead: 0 }; return; }
        var s0 = setScores(span(seg.idx, n)), b0 = 0;
        for (i = 1; i < 12; i++) if (s0[i] > s0[b0]) b0 = i;
        home = b0;
      }
      if ((n - a) * hop < o.window * o.fill) { last = { t: t, home: home, best: null, lead: 0 }; return; }
      var sR = setScores(span(a, n)), c = -1;
      for (i = 0; i < 12; i++) if (i !== home && (c < 0 || sR[i] > sR[c])) c = i;
      var lead = sR[c] - sR[home], step = mod12(c - home), near = step === 5 || step === 7;
      // the part so far (without the last seconds; at least its first `settle` seconds)
      var hEnd = Math.min(n, Math.max(a, seg.idx + Math.round(o.settle / hop)));
      var sL = hEnd > seg.idx ? setScores(span(seg.idx, hEnd)) : null;
      last = { t: t, home: home, best: lead > 0 ? c : home, lead: lead, score: sR[c], cand: c };

      // A candidate starts when the other set leads clearly. It stays alive while it keeps leading
      // (short dips allowed) and counts as a key change when the lead held up on average.
      var need = near ? o.nearLead : o.lead;
      if (cand && cand.set === c && lead > 0) { cand.last = t; cand.sum += lead; cand.n++; }
      else if (cand && t - cand.last > o.grace) cand = null;
      if (!cand && lead >= need && sR[c] >= o.minScore) cand = { set: c, since: t, last: t, sum: lead, n: 1, strong: null };
      if (cand && cand.set === c) {
        if (lead >= o.strongLead && !near) { if (cand.strong === null) cand.strong = t; } else cand.strong = null;
        var fast = cand.strong !== null && t - cand.strong >= o.strongHold;
        var steady = t - cand.since >= (near ? o.nearHold : o.hold) && cand.sum / cand.n >= need && lead >= need / 2;
        if ((fast || steady) && sR[c] >= o.minScore && t - seg.start >= o.settle) {
          // Is it still true right now? A short trip to another key that is already over must not count.
          var f = n; while (f > a && frames[f - 1].t > t - o.fresh) f--;
          var sF = setScores(span(f, n));
          if (sF[c] - sF[home] > 0) {
            if (seg.sure || (sL && sL[home] - sL[c] >= o.homeMargin)) {
              var at = changePoint(home, c, t), t0 = at > seg.idx ? frames[at].t - 0.5 * hop : frames[at].t;
              out.push({ type: 'change', t: Math.round(t0 * 10) / 10, at: Math.round(t * 10) / 10, from: home, to: c, shift: step,
                lead: Math.round(lead * 100) / 100, fast: fast, near: near });
              log.push([Math.round(t), home, c, Math.round(lead * 100), 'C']);
              seg = { start: t0, idx: at, sure: true }; home = c; cand = null;
              return;
            }
            // This part never clearly preferred its home over that set: the home was misjudged, not the key changed.
            blocked++;
            if (sL && sL[c] - sL[home] >= o.rehome) { home = c; cand = null; rehomed++; }
          }
        }
      }

      // the part so far clearly sits in another set than assumed: correct the home quietly
      if (!cand && !seg.sure && sL && segSec >= o.settle + o.window) {
        var bL = 0; for (i = 1; i < 12; i++) if (sL[i] > sL[bL]) bL = i;
        if (bL !== home && sL[bL] - sL[home] >= o.rehome) { home = bL; rehomed++; }
      }
      log.push([Math.round(t), home, c, Math.round(lead * 100), cand ? 'c' : '']);
      if (log.length > 240) log.splice(0, log.length - 240);
    }

    // samples: Float32Array (mono, -1..1) that follow the last call's samples without a gap.
    // rate: their sample rate (about 11-12 kHz works best). end: the song position, in seconds,
    // of the LAST sample. Returns the key changes found: [{type:'change', t, at, from, to, shift, ...}]
    function feed(samples, rate, end) {
      var out = [];
      if (!samples || !samples.length || !(rate > 0) || !(end >= 0)) return out;
      if (sr && rate !== sr) restart();
      sr = rate;
      var guess = endPos === null ? null : endPos + samples.length / sr;
      if (guess !== null && Math.abs(end - guess) > o.jump) { restart(); guess = null; }
      endPos = guess === null ? end : guess + 0.1 * (end - guess);   // the sample count is the clock; the caller's clock only steers it
      var used = 0, len = samples.length;
      while (used < len) {
        var take = Math.min(N - fill, len - used);
        pend.set(samples.subarray(used, used + take), fill); fill += take; used += take;
        if (fill < N) break;
        var fe = endPos - (len - used) / sr;                 // song position of the slice's last sample
        var got = KF.peaksOf(pend, sr);
        if (got.length) {
          addFrame(got[0].peaks, fe - N / (2 * sr));
          if (frames[frames.length - 1].t - lastEval >= 1) { lastEval = frames[frames.length - 1].t; evaluate(out); }
        }
        pend.copyWithin(0, HOP); fill = N - HOP;
      }
      return out;
    }

    // The caller moved the key itself at this song position (a remembered change, or a pick by
    // hand): what was heard before no longer says anything about the part that starts here.
    function mark(pos) {
      var i = frames.length;
      while (i > 0 && frames[i - 1].t >= pos) i--;
      seg = { start: frames.length ? pos : null, idx: i, sure: false }; home = null; cand = null;
    }

    function state() {
      return {
        pos: frames.length ? frames[frames.length - 1].t : null, heard: sr ? Math.round(frames.length * HOP / sr) : 0, frames: frames.length,
        home: home, cand: cand ? { set: cand.set, since: cand.since } : null, lead: last ? Math.round(last.lead * 100) / 100 : 0,
        best: last ? last.best : null, segStart: seg.start, tuningCents: Math.round(tuneUsed * 100), runs: runs, rehomed: rehomed, blocked: blocked, rate: sr
      };
    }
    // last evaluations, compact, for checking from outside: "time:home>other+lead" (lead in hundredths)
    function trace(count) {
      return log.slice(-(count || 40)).map(function (e) { return e[0] + ':' + e[1] + '>' + e[2] + (e[3] < 0 ? '' : '+') + e[3] + e[4]; }).join(' ');
    }
    return { feed: feed, mark: mark, restart: restart, state: state, trace: trace, options: o, _frames: function () { return frames; }, _span: span };
  }

  var api = { create: create, follow: follow, setOf: setOf, setScores: setScores, bucketsOf: bucketsOf, DEFAULTS: DEFAULTS, N: N, HOP: HOP };
  if (typeof window !== 'undefined') window.KLKeyTrack = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
