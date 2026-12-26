/* soundLAB DIAG (2.8.x stability pass): a quiet record of what went wrong.
 * Loaded FIRST on both pages (before js/theory.js), so it also sees errors
 * in the other scripts. No DOM, no sound, nothing shown.
 *
 * What it keeps, in localStorage 'guitarlab.diag.log' (newest last, at most
 * MAX entries, so Settings > Backup export carries it):
 *   error      an uncaught error (window 'error')
 *   rejection  an unhandled promise rejection
 *   bus        a bus listener that threw (js/app.js emit calls SLDiag.note)
 *   stall      the page did not answer for >= STALL ms (a long task, or a
 *              timer that came back late: a freeze the user sees)
 *   unclean    a window that was open the last time did not close the
 *              normal way (no pagehide): the browser or the PC crashed, the
 *              tab was killed, or it froze and was closed by force
 * Each entry: {t (ms), v (app version), app ('main' | 'gear' | 'gear-dock'),
 * page, kind, msg, src?, n (how many times in a row)}.
 *
 * The "open" table 'guitarlab.diag.open' = {sid: {t0, beat, v, app, page}}:
 * each document writes its own row every BEAT ms and removes it on pagehide.
 * At start a row whose beat is older than DEAD ms and that is not ours is
 * an unclean exit; it is logged once and removed.
 *
 * window.SLDiag = {note(kind, msg, src?), log(), clear(), page(fn), version(v)}.
 */
(function (root) {
  'use strict';
  var KEY = 'guitarlab.diag.log', OPEN = 'guitarlab.diag.open';
  var MAX = 60, BEAT = 20000, DEAD = 75000, STALL = 2000, SAME = 5000;
  var ls = null;
  try { ls = root.localStorage; ls.getItem(KEY); } catch (e) { ls = null; }
  var sid = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  var version = '', pageFn = function () { return ''; };
  var docked = false;
  try { docked = root.self !== root.top; } catch (e) { docked = true; }
  function app() { return root.SL_APP === 'gear' ? (docked ? 'gear-dock' : 'gear') : 'main'; }
  function read(k, d) { if (!ls) return d; try { var v = JSON.parse(ls.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function write(k, v) { if (!ls) return; try { ls.setItem(k, JSON.stringify(v)); } catch (e) { /* full or blocked: keep going */ } }
  function page() { try { return String(pageFn() || ''); } catch (e) { return ''; } }
  function clip(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; }

  var last = null; // the newest entry we wrote, for counting repeats
  function note(kind, msg, src) {
    var now = Date.now(), m = clip(msg, 300), s = src ? clip(src, 160) : '';
    var log = read(KEY, []);
    if (!Array.isArray(log)) log = [];
    var top = log[log.length - 1];
    if (top && top.kind === kind && top.msg === m && top.src === (s || undefined) && now - top.t < SAME * (top.n || 1)) {
      top.n = (top.n || 1) + 1; top.t = now;
    } else {
      var e = { t: now, v: version, app: app(), page: page(), kind: kind, msg: m };
      if (s) e.src = s;
      log.push(e);
      if (log.length > MAX) log = log.slice(log.length - MAX);
    }
    last = log[log.length - 1];
    write(KEY, log);
    return last;
  }

  function where(f, l, c) { return f ? String(f).replace(/^.*\/(GuitarPak\/)?/, '') + ':' + (l || 0) + (c ? ':' + c : '') : ''; }
  root.addEventListener('error', function (e) {
    if (!e) return;
    // a resource that failed to load (img, script) has no message: name it
    if (!e.message && e.target && e.target !== root) { var t = e.target; note('error', 'failed to load ' + (t.tagName || '').toLowerCase(), t.src || t.href || ''); return; }
    var stack = e.error && e.error.stack ? String(e.error.stack).split('\n').slice(1, 3).join(' | ') : '';
    note('error', e.message || 'error', where(e.filename, e.lineno, e.colno) + (stack ? ' | ' + stack.trim() : ''));
  }, true);
  root.addEventListener('unhandledrejection', function (e) {
    var r = e && e.reason;
    var msg = r && (r.name ? r.name + ': ' : '') + (r && r.message ? r.message : String(r));
    var stack = r && r.stack ? String(r.stack).split('\n').slice(1, 3).join(' | ').trim() : '';
    note('rejection', msg || 'rejected', stack);
  });

  // ---- freezes: long tasks where the browser reports them, else a late timer ----
  var observed = false;
  try {
    if (root.PerformanceObserver && PerformanceObserver.supportedEntryTypes && PerformanceObserver.supportedEntryTypes.indexOf('longtask') !== -1) {
      new PerformanceObserver(function (list) {
        list.getEntries().forEach(function (en) { if (en.duration >= STALL) note('stall', 'page busy ' + Math.round(en.duration) + ' ms'); });
      }).observe({ type: 'longtask', buffered: true });
      observed = true;
    }
  } catch (e) { observed = false; }
  var tick = Date.now();
  setInterval(function () {
    var now = Date.now(), gap = now - tick - 1000; tick = now;
    // a hidden page's timers are slowed by the browser on purpose: not a freeze
    if (!observed && gap >= STALL && !(root.document && root.document.hidden)) note('stall', 'timer late ' + gap + ' ms');
  }, 1000);

  // ---- open windows: who closed the normal way ----
  function beat() {
    var open = read(OPEN, {});
    if (!open || typeof open !== 'object' || Array.isArray(open)) open = {};
    var mem = '';
    try { if (root.performance && performance.memory) mem = Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB'; } catch (e) { mem = ''; }
    var mine = open[sid] || { t0: Date.now() };
    mine.beat = Date.now(); mine.v = version; mine.app = app(); mine.page = page(); if (mem) mine.mem = mem;
    open[sid] = mine;
    write(OPEN, open);
  }
  function sweep() {
    var open = read(OPEN, {}), now = Date.now(), changed = false;
    if (!open || typeof open !== 'object' || Array.isArray(open)) { write(OPEN, {}); return; }
    Object.keys(open).forEach(function (k) {
      var o = open[k];
      if (k === sid || !o || now - (o.beat || 0) < DEAD) return;
      var mins = Math.round(((o.beat || now) - (o.t0 || o.beat || now)) / 60000);
      var e = note('unclean', 'last ' + (o.app || '?') + ' window did not close normally (open ' + mins + ' min' + (o.mem ? ', ' + o.mem : '') + ')', 'last seen ' + new Date(o.beat || 0).toISOString() + ' on ' + (o.page || '?') + ' v' + (o.v || '?'));
      if (e) { e.page = o.page || ''; e.v = o.v || ''; e.app = o.app || ''; e.t = o.beat || e.t; var log = read(KEY, []); log[log.length - 1] = e; write(KEY, log); }
      delete open[k]; changed = true;
    });
    if (changed) write(OPEN, open);
  }
  function bye() {
    var open = read(OPEN, {});
    if (open && open[sid]) { delete open[sid]; write(OPEN, open); }
  }
  // pagehide = a normal close, reload or navigation; a back/forward cache
  // restore (pageshow persisted) opens the row again
  root.addEventListener('pagehide', bye);
  root.addEventListener('pageshow', function (e) { if (e && e.persisted) beat(); });
  // run after the other scripts set the version and page names
  setTimeout(function () { sweep(); beat(); }, 3000);
  setInterval(beat, BEAT);

  root.SLDiag = {
    note: note,
    log: function () { return read(KEY, []); },
    clear: function () { write(KEY, []); },
    page: function (fn) { if (typeof fn === 'function') pageFn = fn; },
    version: function (v) { version = String(v || ''); },
    _t: { sid: sid, sweep: sweep, beat: beat, bye: bye, KEY: KEY, OPEN: OPEN }
  };
})(typeof window !== 'undefined' ? window : this);
