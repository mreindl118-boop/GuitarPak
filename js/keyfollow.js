/* soundLAB (from Key Lights) - follow key changes inside a song: live by ear, and from memory (no DOM).
 *
 * How it works, in plain steps:
 *   1. While the song plays, the PC's sound comes from the helper (/api/audio) about once a second.
 *      (The helper keeps it in memory only, nothing is saved; see helper/listen.cs.)
 *   2. The key-change tracker (keytrack.js) hears it, together with where the song is.
 *   3. A change it hears moves the key (onKey) and is remembered for the song: the next time the
 *      song plays, the key moves right on time, before anything is heard.
 *   4. Going back in the song (before a change) goes back to the key of that part.
 *   5. A remembered change that the music does not confirm on a later play is forgotten again.
 *
 * A change is kept as "the notes moved by n semitones" (the tracker's sets, 0-11), not as a key
 * name, so a key picked by hand for the start of the song carries over to every later part.
 *
 * The host gives:
 *   ask(path) -> Promise(answer JSON)       '/api/audio?from=...' (same page, or soundLAB via Spotify Link)
 *   load(id) -> [{t, shift}] | null          the song's remembered changes
 *   save(id, list)                           ... and keeping them (list empty = forget)
 *   onKey(key, info)                         the key to show now; info {why: 'heard'|'remembered'|'back'|'forgot', t, from}
 *   onState(state)                           (optional) for the screen: listening, hearing, error, changes
 * and calls: song(id, startKey), now(answer of /api/now), hold(on), forget(), stop(), state().
 *
 * Browser: window.KLKeyFollow.  Node: module.exports.
 */
(function () {
  'use strict';
  var KT = (typeof window !== 'undefined' && window.KLKeyTrack) || (typeof require === 'function' ? require('./keytrack.js') : null);

  var MAX_CHANGES = 12;        // per song
  var SAME_CHANGE = 10;        // seconds: a change heard this close to a remembered one is the same change
  var CONFIRM = 26;            // seconds after a remembered change before the music may disprove it
  var MAX_ASK = 1;             // answers in flight

  function mod12(n) { return ((n % 12) + 12) % 12; }
  function same(a, b) { return !!a && !!b && a.pc === b.pc && a.mode === b.mode; }
  function copyKey(k) { return k ? { pc: k.pc, mode: k.mode } : null; }

  // The song position (seconds) at the PC time ms, from a /api/now answer. Windows keeps the
  // position of its last update (posMs) and the time of it (posAt); while playing, time moves on.
  function positionAt(np, ms) {
    if (!np || !np.ok) return null;
    var playing = np.status === 'Playing', dur = np.durationSec > 0 ? np.durationSec : Infinity, p;
    var at = Number(np.posAt), pm = Number(np.posMs);
    if (at > 0 && pm >= 0 && Math.abs(ms - at) < 6 * 3600 * 1000) p = pm / 1000 + (playing ? Math.max(0, ms - at) / 1000 : 0);
    else if (typeof np.positionSec === 'number') p = np.positionSec + (playing && np.now > 0 ? Math.max(0, ms - np.now) / 1000 : 0);
    else return null;
    return Math.max(0, Math.min(dur, p));
  }

  // base64 of 16-bit little-endian numbers -> -1..1
  function decode(b64) {
    var bin = typeof atob === 'function' ? atob(b64 || '') : Buffer.from(b64 || '', 'base64').toString('binary');
    var n = bin.length >> 1, out = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
      if (v >= 32768) v -= 65536;
      out[i] = v / 32768;
    }
    return out;
  }

  function clean(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length && out.length < MAX_CHANGES; i++) {
      var c = list[i];
      if (!c || !(c.t >= 0) || !(c.shift >= 1 && c.shift <= 11) || Math.round(c.shift) !== c.shift) continue;
      out.push({ t: Math.round(c.t * 10) / 10, shift: c.shift });
    }
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  }

  function create(host) {
    var tr = KT.create(host.track);
    var song = null, start = null, list = [], cur = null, curSince = 0, held = false, on = true;
    var np = null, from = -1, asking = 0, nowMs = host.clock || function () { return Date.now(); };
    var heardMs = 0, lastAnswer = null, lastError = '', pending = null, gen = 0;
    var stats = { heard: 0, remembered: 0, forgot: 0, asks: 0 };

    // the key of the part at song position p, from the start key and the remembered changes
    function keyAt(p) {
      var k = start, since = 0, idx = -1;
      for (var i = 0; i < list.length; i++) {
        if (list[i].t > p + 0.05) break;
        k = KT.follow(k, list[i].shift); since = list[i].t; idx = i;
      }
      return { key: k, since: since, idx: idx };
    }

    function tell(key, info) {
      var was = cur;
      cur = copyKey(key); curSince = info.t;
      if (host.onKey) host.onKey(copyKey(key), { why: info.why, t: info.t, from: copyKey(was) });
    }

    function report() {
      if (!host.onState) return;
      host.onState(state());
    }

    // follow the remembered changes to where the song is now
    function apply() {
      if (!song || !start || held) return;
      var p = positionAt(np, nowMs());
      if (p === null) return;
      var r = keyAt(p);
      if (same(r.key, cur)) return;
      var back = !!cur && r.since < curSince;
      tr.mark(r.since);
      // a remembered change waits for the music to confirm it (confirm())
      pending = (!back && r.idx >= 0) ? { idx: r.idx, t: list[r.idx].t, prev: keyAt(list[r.idx].t - 0.1).key } : null;
      tell(r.key, { why: back ? 'back' : 'remembered', t: r.since });
      if (!back) stats.remembered++;
    }

    // A remembered change: once the tracker has settled on the part after it, its notes must be the
    // new key's. If they are the old key's again, that change was a mistake: forget it.
    function confirm() {
      if (!pending || held) return;
      var st = tr.state();
      if (st.home === null || st.segStart === null || st.pos === null) return;
      if (st.pos - pending.t < CONFIRM) return;
      if (Math.abs(st.segStart - pending.t) > 1) { pending = null; return; }   // it started over (a jump): no verdict
      var c = list[pending.idx];
      if (!c || c.t !== pending.t) { pending = null; return; }
      var newSet = KT.setOf(keyAt(c.t).key), oldSet = KT.setOf(pending.prev);
      if (st.home === oldSet && st.home !== newSet) {
        list.splice(pending.idx, 1);
        host.save(song, list.slice());
        stats.forgot++;
        pending = null;
        var r = keyAt(st.pos);
        tell(r.key, { why: 'forgot', t: c.t });
      } else pending = null;      // confirmed (or a third key: the tracker reports that as a change itself)
    }

    // the tracker heard a change at song position ev.t to the notes of set ev.to
    function heard(ev) {
      if (!song || !start || held || ev.type !== 'change') return;
      var before = keyAt(ev.t - 0.05), shift = mod12(ev.to - KT.setOf(before.key));
      // Remembered changes close to this one describe the same moment: the new hearing wins.
      for (var i = list.length - 1; i >= 0; i--) if (Math.abs(list[i].t - ev.t) < SAME_CHANGE) list.splice(i, 1);
      before = keyAt(ev.t - 0.05);
      shift = mod12(ev.to - KT.setOf(before.key));
      if (shift) {
        list.push({ t: ev.t, shift: shift });
        list = clean(list);
      }
      host.save(song, list.slice());
      pending = null;
      var p = positionAt(np, nowMs()), r = keyAt(p === null ? ev.t : Math.max(p, ev.t));
      if (!same(r.key, cur)) { tell(r.key, { why: 'heard', t: ev.t }); stats.heard++; }
    }

    function listen() {
      if (!on || held || !song || !start || asking >= MAX_ASK) return;
      if (!np || !np.ok || np.status !== 'Playing') { from = -1; return; }
      asking++; stats.asks++;
      var mine = gen;
      host.ask('/api/audio?from=' + (from < 0 ? -1 : from)).then(function (a) {
        asking--;
        if (mine !== gen) return;                    // another song by now
        lastAnswer = a;
        if (!a || !a.ok) { lastError = (a && a.error) || 'no sound'; report(); return; }
        lastError = a.error || '';
        if (a.gap) tr.restart();                       // missed some sound: start listening afresh
        from = typeof a.to === 'number' ? a.to : -1;
        var n = (a.to || 0) - (a.from || 0);
        if (n > 0 && a.rate > 0 && np && np.status === 'Playing') {
          var end = positionAt(np, a.t);
          if (end !== null) {
            heardMs = nowMs();
            var evs = tr.feed(decode(a.b64), a.rate, end);
            for (var i = 0; i < evs.length; i++) heard(evs[i]);
            confirm();
          }
        }
        report();
      }, function (e) {
        asking--;
        lastError = 'Spotify Link did not answer';
        report();
      });
    }

    // ---- what the host calls
    // song(id, key): the song on screen and ITS key at the start (found, or picked by hand). The host
    // shows that key itself; onKey may then move on to a later part's key right away.
    // song(null) = no song (or its key is not known yet): nothing is followed.
    function setSong(id, key) {
      if (!id || !key) { if (song !== null) { song = null; start = null; cur = null; gen++; tr.restart(); from = -1; } report(); return; }
      if (id !== song) {
        song = id; gen++; list = clean(host.load(id)); tr.restart(); from = -1; pending = null; held = false;
        start = null;
      }
      if (!same(start, key)) {
        start = copyKey(key); cur = copyKey(key); curSince = 0; pending = null;
        apply();
      }
      report();
    }
    // now(answer, id): every /api/now answer; id = the song it is about (as given to song())
    function now(answer, id) {
      np = answer;
      if (!answer || !answer.ok || answer.status !== 'Playing') from = -1;
      if (!song || (id !== undefined && id !== song)) return;
      apply();
      listen();
    }
    // hold(true): the key was changed by hand, stop moving it for this song; hold(false): follow again
    function hold(v) {
      v = !!v;
      if (v === held) return;
      held = v;
      if (!held) { tr.restart(); from = -1; cur = copyKey(start); curSince = 0; pending = null; apply(); }
      report();
    }
    function enable(v) { on = !!v; if (!on) { from = -1; tr.restart(); } report(); }
    function forget() {
      if (!song) return;
      list = []; host.save(song, []); pending = null;
      var r = keyAt(0);
      if (!same(r.key, cur)) tell(r.key, { why: 'forgot', t: 0 });
      tr.restart(); report();
    }
    function state() {
      var t = tr.state();
      return {
        on: on, held: held, song: song, key: copyKey(cur), start: copyKey(start), changes: list.slice(), since: curSince,
        listening: !!(on && !held && song && np && np.status === 'Playing'),
        hearing: !!(heardMs && nowMs() - heardMs < 3000), error: lastError,
        heardSec: t.heard, trackerHome: t.home, device: lastAnswer && lastAnswer.device || '', stats: stats
      };
    }
    function stop() { on = false; gen++; tr.restart(); from = -1; report(); }

    return { song: setSong, now: now, hold: hold, enable: enable, forget: forget, state: state, stop: stop,
      _tracker: tr, _heard: heard, _keyAt: keyAt };
  }

  var api = { create: create, positionAt: positionAt, decode: decode, clean: clean };
  if (typeof window !== 'undefined') window.KLKeyFollow = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
