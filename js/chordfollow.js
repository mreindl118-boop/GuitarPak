/* soundLAB - ACTIVE CHORDS: the chord of the moment in the song Spotify plays, live by ear and
 * from memory (no DOM).
 *
 * How it works, in plain steps:
 *   1. While the song plays, the PC's sound comes from Spotify Link (/api/audio) four times a
 *      second (the helper keeps it in memory only; nothing is saved).
 *   2. The chord tracker (chordtrack.js) hears the chord of the moment, about 0.2 s after it
 *      starts. That is shown at once and remembered for the song, at the moment it started.
 *   3. The next time the song plays, the remembered chords show right on time, and the next
 *      chord is known ahead. What the music says on this play corrects the memory.
 *
 * The host gives:
 *   ask(path) -> Promise(answer JSON)      '/api/audio?from=...' (Spotify Link 1.4)
 *   load(id) -> [[t10, 'root:q'], ...]      the song's remembered chords (t10 = tenths of a second)
 *   save(id, list)
 *   onChord(now, next, info)               now / next = {root, q} | null; info {why, t, nextT, pos}
 *   onState(state)                         (optional)
 *   every(ms, fn) -> stop()                (optional) a steady timer (soundLAB: a Worker)
 * and calls: song(id, key), key(key), now(answer of /api/now), enable(on), forget(), state(), stop().
 *
 * Browser: window.KLChordFollow.  Node: module.exports.
 */
(function () {
  'use strict';
  var CT = (typeof window !== 'undefined' && window.KLChordTrack) || (typeof require === 'function' ? require('./chordtrack.js') : null);
  var KFW = (typeof window !== 'undefined' && window.KLKeyFollow) || (typeof require === 'function' ? require('./keyfollow.js') : null);

  var ASK_MS = 200;          // how often the sound is asked for
  var MAX_POINTS = 900;      // remembered chord changes per song
  var SAME = 1.0;            // s: a heard change this close to a remembered one (same chord) keeps the remembered time
  var DOUBT = 1.2;           // s: a remembered change the music does not show after this long is dropped
  var LEAD = 0.05;           // s: remembered chords show this much early (the eye is slower than the ear)

  function clean(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length && out.length < MAX_POINTS; i++) {
      var p = list[i];
      if (!Array.isArray(p) || !(p[0] >= 0) || !CT.parse(p[1])) continue;
      out.push([Math.round(p[0]), String(p[1])]);
    }
    out.sort(function (a, b) { return a[0] - b[0]; });
    // two points at the same tenth: the later one wins; a point repeating the chord before it goes
    var res = [];
    for (i = 0; i < out.length; i++) {
      if (res.length && res[res.length - 1][0] === out[i][0]) res.pop();
      if (res.length && res[res.length - 1][1] === out[i][1]) continue;
      res.push(out[i]);
    }
    return res;
  }

  function create(host) {
    var tr = CT.create(host.track);
    var song = null, list = [], on = true, np = null, from = -1, asking = 0, gen = 0, timer = null;
    var nowMs = host.clock || function () { return Date.now(); };
    var liveFrom = null;        // song position where this unbroken stretch of hearing began
    var liveAt = null;          // position of the last heard change
    var heardMs = 0, lastError = '', dirty = false, lastSig = '', lastShown = null, savedMs = 0, fresh = {};   // fresh: points first heard on this play
    var stats = { heard: 0, kept: 0, dropped: 0, asks: 0 };

    function idx(p) {           // the last remembered point at or before position p (s), -1 = none
      var t10 = p * 10, lo = 0, hi = list.length - 1, r = -1;
      while (lo <= hi) { var m = (lo + hi) >> 1; if (list[m][0] <= t10 + 1e-6) { r = m; lo = m + 1; } else hi = m - 1; }
      return r;
    }
    function pos() { return KFW.positionAt(np, nowMs()); }
    function playing() { return !!(np && np.ok && np.status === 'Playing'); }

    // what to show at position p: the remembered chord (on time, a touch early), else what is heard
    function at(p) {
      var heard = tr.state().chord;
      if (p === null) return { now: heard, next: null, why: heard ? 'heard' : 'none', t: null, nextT: null };
      var i = idx(p + LEAD), now = i >= 0 ? CT.parse(list[i][1]) : null, nx = i + 1 < list.length ? list[i + 1] : null;
      var why = now ? (fresh[list[i][0]] ? 'heard' : 'remembered') : 'none';
      // Heard live and the memory disagrees for this stretch: the ear wins (memory is fixed by heard())
      if (heard && liveAt !== null && (!now || !CT.same(now, heard)) && (i < 0 || list[i][0] / 10 <= liveAt + 0.1)) { now = heard; why = 'heard'; }
      if (!now && heard) { now = heard; why = 'heard'; }
      return { now: now, next: nx ? CT.parse(nx[1]) : null, why: why, t: i >= 0 ? list[i][0] / 10 : null, nextT: nx ? nx[0] / 10 : null };
    }

    function show(force) {
      if (!host.onChord) return;
      var p = playing() || (np && np.ok) ? pos() : null, r = at(p);
      var sig = CT.code(r.now) + '|' + CT.code(r.next) + '|' + r.why;
      if (!force && sig === lastSig) return;
      lastSig = sig; lastShown = r;
      host.onChord(r.now, r.next, { why: r.why, t: r.t, nextT: r.nextT, pos: p });
    }

    // the tracker heard a change to ev.chord that began at song position ev.t
    function heard(ev) {
      if (!song) return;
      var t = ev.t, code = CT.code(ev.chord), t10 = Math.round(t * 10), i;
      // remembered changes since the last heard one, up to now, that the music did not show: gone
      var lo = liveAt === null ? (liveFrom === null ? t - 1 : liveFrom) : liveAt + 0.1;   // past the last heard point (times keep tenths)
      var keep = -1;
      for (i = list.length - 1; i >= 0; i--) {
        var pt = list[i][0] / 10;
        if (pt < lo || pt > t + SAME) continue;
        if (keep < 0 && list[i][1] === code && Math.abs(pt - t) <= SAME) { keep = i; continue; }
        if (pt <= t + 0.05) { list.splice(i, 1); if (keep > i) keep--; stats.dropped++; }
      }
      var keptT = keep >= 0 ? list[keep][0] / 10 : t;
      if (keep >= 0) stats.kept++;
      else { list.push([t10, code]); fresh[t10] = true; stats.heard++; }
      list = clean(list);
      liveAt = keptT;
      dirty = true;
      show();
    }

    // memory says a chord changed here, but the ear still hears the chord before it: drop it
    function doubt(p) {
      var h = tr.state();
      if (!h.chord || liveAt === null || p === null) return;
      for (var i = idx(p); i >= 0; i--) {
        var pt = list[i][0] / 10;
        if (pt <= liveAt + 0.1) break;
        if (p - pt < DOUBT) continue;
        if (list[i][1] !== CT.code(h.chord)) { list.splice(i, 1); stats.dropped++; dirty = true; }
      }
    }

    function flush() { if (dirty && song) { dirty = false; savedMs = nowMs(); host.save(song, list.slice()); } }

    function listen() {
      if (!on || !song || asking) return;
      if (!playing()) { from = -1; return; }
      asking++; stats.asks++;
      var mine = gen;
      host.ask('/api/audio?from=' + (from < 0 ? -1 : from)).then(function (a) {
        asking--;
        if (mine !== gen) return;
        if (!a || !a.ok) { lastError = (a && a.error) || 'no sound'; report(); return; }
        lastError = a.error || '';
        if (a.gap || from < 0) { tr.restart(); liveFrom = null; liveAt = null; }
        from = typeof a.to === 'number' ? a.to : -1;
        var n = (a.to || 0) - (a.from || 0);
        if (n > 0 && a.rate > 0 && playing()) {
          var end = KFW.positionAt(np, a.t);
          if (end !== null) {
            if (liveFrom === null) liveFrom = Math.max(0, end - n / a.rate);
            heardMs = nowMs();
            var st0 = tr.state().pos, jumped = st0 === null || Math.abs(st0 + n / a.rate - end) > 1.5;
            if (jumped) { liveFrom = Math.max(0, end - n / a.rate); liveAt = null; fresh = {}; }   // a new play (or a jump): what is remembered so far counts as remembered
            var evs = tr.feed(KFW.decode(a.b64), a.rate, end);
            for (var i = 0; i < evs.length; i++) heard(evs[i]);
            doubt(end);
          }
        }
        show(); report();
      }, function () { asking--; lastError = 'Spotify Link did not answer'; report(); });
    }

    function step() { if (!song || !on) return; show(); listen(); if (dirty && nowMs() - savedMs > 4000) flush(); }
    function run() {
      if (timer || !on || !song) return;
      timer = host.every ? host.every(ASK_MS, step) : (function () { var id = setInterval(step, ASK_MS); return function () { clearInterval(id); }; })();
    }
    function halt() { if (timer) { timer(); timer = null; } flush(); }
    function report() { if (host.onState) host.onState(state()); }

    // ---- what the host calls
    function setSong(id, key) {
      if (!id) { if (song) { halt(); song = null; list = []; gen++; tr.restart(); from = -1; liveFrom = liveAt = null; lastSig = ''; if (host.onChord) host.onChord(null, null, { why: 'none' }); } report(); return; }
      if (id !== song) {
        halt(); song = id; gen++; fresh = {}; list = clean(host.load(id)); tr.restart(); from = -1; liveFrom = liveAt = null; lastSig = '';
      }
      if (key) tr.setKey(key);
      run(); show(true); report();
    }
    function setKey(key) { tr.setKey(key); }
    function now(answer, id) {
      np = answer;
      if (!answer || !answer.ok || answer.status !== 'Playing') { from = -1; flush(); }
      if (!song || (id !== undefined && id !== song)) return;
      show();
    }
    function enable(v) {
      on = !!v;
      if (!on) { halt(); from = -1; tr.restart(); liveFrom = liveAt = null; lastSig = ''; if (host.onChord) host.onChord(null, null, { why: 'off' }); }
      else run();
      report();
    }
    function forget() { if (!song) return; list = []; fresh = {}; host.save(song, []); liveAt = null; lastSig = ''; show(true); report(); }
    function state() {
      return {
        on: on, song: song, points: list.length, listening: !!(on && song && playing()),
        hearing: !!(heardMs && nowMs() - heardMs < 3000), error: lastError,
        heard: tr.state().chord, shown: lastShown ? { now: CT.code(lastShown.now), next: CT.code(lastShown.next), why: lastShown.why } : null,
        liveFrom: liveFrom, liveAt: liveAt, stats: stats
      };
    }
    function stop() { on = false; halt(); gen++; tr.restart(); from = -1; report(); }

    return { song: setSong, key: setKey, now: now, enable: enable, forget: forget, state: state, stop: stop,
      at: at, list: function () { return list.slice(); }, _tracker: tr, _heard: heard, _step: step };
  }

  var api = { create: create, clean: clean, ASK_MS: ASK_MS };
  if (typeof window !== 'undefined') window.KLChordFollow = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
