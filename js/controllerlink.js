/* soundLAB Gear - CONTROLLER LINK (App.controllerLink; suite tests/controllerlink.test.js).
 *
 * The page side of the Steam Controller (Valve's 2026 one: two trackpads with
 * pressure, two triggers, two sticks that feel a thumb, A B X Y, D-pad, LB RB,
 * the back buttons L4 L5 R4 R5, View, Menu, Quick Access, rumble). A small
 * Windows program on the same PC, "Controller Link", reads the controller and
 * serves it on a WebSocket. This file turns what it sends into bus events for
 * the Beat Pad tab. It is a service, not a page: no DOM, no sound, no store of
 * its own.
 *
 * NOTHING CONNECTS AT BOOT. The socket opens only on connect() (the Beat Pad tab
 * asks). While it is wanted and the page is visible, a lost or missing helper is
 * looked for again after 1 s, 2 s, 5 s, then every 10 s (and at once when the
 * window gets the focus back: the helper was probably just started in another
 * one); a hidden page stops looking and starts again when it is shown.
 * disconnect() hands the controller back to Steam first (quiet off), then closes.
 *
 * MIXED CONTENT: the live site is https and the helper is plain ws://. Chrome and
 * Edge allow that for 127.0.0.1 because a loopback address is a "potentially
 * trustworthy" origin (the same rule that lets the Helix bridge and Spotify Link
 * work). Keep the literal 127.0.0.1 in the address. Safari refuses it, and the
 * helper is a Windows program anyway: this is for Chrome on the studio PC.
 * LOCAL NETWORK ACCESS: a page from the internet may reach this PC only with the
 * user's yes. Chrome asks once per site (the same permission Follow Spotify
 * needs, so where that works nothing is asked). Measured in Chromium 158 from an
 * https page on the live origin (suite controllerlink, "the live site"):
 *   allowed: it links.
 *   not allowed, the helper running: Chrome connects, then stops the socket
 *     (ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS): reason 'denied'. A Chromium
 *     that blocks without asking leaves its answer open: then the reason is
 *     'no-helper' with a text that names both (the page cannot tell a block from
 *     a missing helper).
 *   nothing listening: a plain refused connection, whatever the permission.
 * While Chrome's question is open the socket waits, and after 3 s the reason is
 * 'asking'. Not sooner: Windows is said to take about 2 s to refuse a port nobody
 * listens on, and a shorter wait would call a missing helper a question. A
 * question closed without an answer is asked again by the next look. (The
 * question itself was never seen: a headless browser shows none.)
 *
 * ---- THE PROTOCOL (ws://127.0.0.1:4596, JSON text frames; spec: the Beat Pad
 * interface note) ----
 * The helper accepts the Origins https://mreindl118-boop.github.io,
 * http://localhost:* and http://127.0.0.1:*.
 * Helper -> page:
 *   {"t":"hello","v":1,"conn":"usb"|"wireless"|"none"}    once, on connect
 *   {"t":"conn","conn":"usb"|"wireless"|"none"}           the controller came or went
 *   {"t":"state","b":<bits>,"lt","rt":0..32767,"lx","ly","rx","ry":-32768..32767,
 *    "lpx","lpy","rpx","rpy":-32766..32766 (0,0 = centre or no touch),
 *    "lpp","rpp":0..32767 (trackpad pressure; the click is near 9000),"ts":<ms>}
 *                                                         about 250 a second, only on change
 * (A socket that opens and says nothing is kept and listened to: reason 'no-hello'
 * after 4 s, and its first "hello", "conn" or "state" links it all the same.)
 * Page -> helper:
 *   {"t":"rumble","side":"l"|"r"|"both","ms":<int>,"amp":0..1}
 *   {"t":"quiet","on":true|false}   on = Steam stops using the controller as mouse and keys
 *   {"t":"ping"}                    every 5 s while the socket is open (no answer needed)
 * (What the helper should do for a page it cannot see: count "quiet" per socket,
 * so Steam stays away while ANY connected page asked for it, and take a socket
 * that closes as quiet off and rumble off for that page. Two Gear windows can be
 * open at once, and a page can go without saying goodbye.)
 * Bits of "b" (measured 2026-12-18): A 0, B 1, X 2, Y 3, Quick Access 4, R3 5
 * (not verified), View 6, R4 7, R5 8, RB 9, D-pad down 10, right 11, left 12,
 * up 13, Menu 14, L3 15 (not verified), Steam 16, L4 17, L5 18, LB 19; flags:
 * right stick touched 20, right pad touched 21, right pad click 22, RT full 23,
 * left stick touched 24, left pad touched 25, left pad click 26, LT full 27.
 * parseState() is THE ONE PLACE that knows the helper's field names, and BIT is
 * the one table of bits: when the PC side renames something, change it there.
 *
 * ---- WHAT THE PAGE GETS (App.on) ----
 *   'ctl:link'     {linked, conn, reason}      on every change of the link or the controller
 *   'ctl:pad'      {pad 1-12, on, vel 1-127, src 'button'|'trigger', ts}
 *                  pads: 1 LT, 2 LB, 3 L4, 4 L5, 5 X, 6 Y, 7 A, 8 B, 9 RT, 10 RB, 11 R4, 12 R5
 *   'ctl:press'    {pad 1|9, amt 0-1, ts}      how far a held trigger is pulled
 *   'ctl:stick'    {side 'l'|'r', x, y (-1..1), touch, click, ts}
 *   'ctl:touchpad' {side 'l'|'r', x, y (-1..1), p 0-1, touch, click, ts}
 *   'ctl:btn'      {name 'dup'|'ddown'|'dleft'|'dright'|'menu'|'view'|'qa', on, ts}
 * ts is the helper's clock in ms (the frame's "ts"): use it for timing between hits.
 * An "off" pad event carries the velocity of its hit. Steam, the stick clicks and
 * the pad clicks send no 'ctl:btn' (the clicks are the click field above).
 * x grows to the right. y grows UPWARD if the helper passes the controller's own
 * numbers on (not verified on the real one): tune.stickUp / tune.padUp = -1 turns
 * a stick / a trackpad over. A trackpad nobody touches says what the helper says
 * (0, 0 and no pressure by the spec) with touch false: look at touch.
 *
 * ---- WHAT THE TAB CALLS (App.controllerLink) ----
 *   connect()        open the link and keep it open. connect(true) = the user
 *                    pressed Connect just now: if it fails, one toast says why.
 *   disconnect()     quiet off, close, stop looking
 *   state()          {linked, conn, last, lastPad, lastAt, wanted, reason, text,
 *                    quiet, v, url, retryIn, clock, frame}: last = the name of
 *                    the last control pressed ('A', 'LT', 'D-pad up', ...; null
 *                    before the first), text = one sentence for a status line,
 *                    reason = why it is not linked, frame = the controller as it
 *                    stands now, clock = the helper's clock against the page's
 *   quiet(on)        Steam lets go of the controller. Never sent by itself: the
 *                    tab asks. Asked twice = sent once; what the tab asked for is
 *                    said again when the helper or the controller comes back.
 *   rumble(side, ms, amp)   side 'l' | 'r' | 'both'; clamped; at most one message
 *                    per side every 15 ms (what comes faster is merged)
 *   hit(vel, side)   a small tick for a pad hit, stronger for a harder one
 *   btnVel (100), pads {1: 'LT', ...}, tune (the numbers below), url
 *
 * BUTTON PADS: velocity = App.controllerLink.btnVel (100), or 40..127 from how
 * hard a trackpad is pressed while the button goes down (a trackpad with a thumb
 * on it; the harder of the two).
 * TRIGGER PADS: a pull past 6 % is a hit; back under 4 % ends it. The velocity is
 * the pull's SPEED: the time from 6 % to 60 % on the helper's clock (8 ms or less
 * = 127), mixed with how deep the pull got. A hit waits at most 8 ms of that clock
 * to be measured (tune.trigWindowMs; 0 = judged from the first frame past 6 %); a
 * pull that reaches 60 % sooner sounds at once. So "ts" must be a fine clock,
 * stamped when the controller is read (in C#: Stopwatch, not the tick count that
 * steps every 16 ms: with that one the same 40 ms pull reads anywhere from 36 to
 * 97). The hook's log() says so when frames share a ts, or when ts is not in ms.
 * STICKS: inside 8000 of 32767 a stick is at rest, and it only counts while a
 * thumb is on it (a stick let go bounces). Each axis has its own dead zone, so
 * pushing up does not bend sideways.
 * THINNING: the moving controls (sticks, pads, trigger pressure) say at most one
 * value per 16 ms of the helper's clock, and the last one always arrives. An edge
 * (a button, a hit, a release, a touch, a click, a stick back at rest) is never
 * held back and never lost.
 * When the helper or the controller goes away, everything held is released (pad
 * and button "off" events, pressure 0, sticks and pads at rest): no stuck notes.
 * The first frame after linking is read against a controller at rest.
 *
 * Test settings: window.SL_CTL_CONFIG {url, backoff [ms], helloMs, pingMs, askMs, clockMs}. The
 * address can also be set with App.controllerLink.url (this PC only) or, on a
 * page served from localhost, the stored key bp.linkUrl. Test hook:
 * window.SLControllerLink.
 */
(function () {
  'use strict';
  var App = window.App;
  if (!App || App.controllerLink) return;

  var CFG = window.SL_CTL_CONFIG || {};
  var DEFAULT_URL = 'ws://127.0.0.1:4596';
  var LOOPBACK = /^ws:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?(\/[\w\-.\/]*)?$/i;  // the helper is on this PC, nowhere else
  var BACKOFF = Array.isArray(CFG.backoff) && CFG.backoff.length ? CFG.backoff.map(Number) : [1000, 2000, 5000, 10000];
  var HELLO_MS = CFG.helloMs > 0 ? +CFG.helloMs : 4000;   // a socket that opens and says nothing for this long: reason 'no-hello'
  var PING_MS = CFG.pingMs > 0 ? +CFG.pingMs : 5000;
  var ASK_MS = CFG.askMs > 0 ? +CFG.askMs : 3000;         // a socket still connecting after this: Chrome is asking the user (longer than Windows needs to refuse a port nobody listens on)
  var CLOCK_MS = CFG.clockMs > 0 ? +CFG.clockMs : 3000;   // the helper's clock is compared with the page's over this long

  // ---- the controller's bits, pads and names ----------------------------------------------
  var BIT = { A: 0, B: 1, X: 2, Y: 3, QA: 4, R3: 5, VIEW: 6, R4: 7, R5: 8, RB: 9, DDOWN: 10, DRIGHT: 11, DLEFT: 12, DUP: 13, MENU: 14, L3: 15, STEAM: 16, L4: 17, L5: 18, LB: 19,
    RSTICK_TOUCH: 20, RPAD_TOUCH: 21, RPAD_CLICK: 22, RT_FULL: 23, LSTICK_TOUCH: 24, LPAD_TOUCH: 25, LPAD_CLICK: 26, LT_FULL: 27 };
  // pad number -> its button (pads 1 and 9 are the triggers, see the trigger part)
  var PAD_BTN = [[2, 'LB'], [3, 'L4'], [4, 'L5'], [5, 'X'], [6, 'Y'], [7, 'A'], [8, 'B'], [10, 'RB'], [11, 'R4'], [12, 'R5']];
  var PAD_NAME = { 1: 'LT', 2: 'LB', 3: 'L4', 4: 'L5', 5: 'X', 6: 'Y', 7: 'A', 8: 'B', 9: 'RT', 10: 'RB', 11: 'R4', 12: 'R5' };
  // the buttons that are not pads: 'ctl:btn' name -> bit, label
  var BTN = [['qa', 'QA', 'Quick Access'], ['view', 'VIEW', 'View'], ['menu', 'MENU', 'Menu'], ['dup', 'DUP', 'D-pad up'], ['ddown', 'DDOWN', 'D-pad down'], ['dleft', 'DLEFT', 'D-pad left'], ['dright', 'DRIGHT', 'D-pad right']];
  // pressed, but no event of their own: only named in state().last
  var OTHER = [['STEAM', 'Steam'], ['L3', 'Left stick click'], ['R3', 'Right stick click'], ['LPAD_CLICK', 'Left pad click'], ['RPAD_CLICK', 'Right pad click']];

  // ---- the numbers to turn when the real controller says otherwise (App.controllerLink.tune) ----
  var DEFAULTS = {
    full: 32767,        // triggers, sticks and trackpad pressure: full scale
    padFull: 32766,     // trackpad x / y: full scale
    stickDead: 8000,    // a stick inside this is at rest (it reads up to ~500 there and bounces to ~7700 when let go)
    stickUp: 1,         // -1 when pushing a stick UP reads negative
    padUp: 1,           // -1 when the top of a trackpad reads negative
    trigOn: 0.06,       // a trigger pulled past this is a hit
    trigOff: 0.04,      // back under this ends it
    trigTop: 0.60,      // the speed is the time from trigOn to here
    trigFastMs: 8,      // that fast or faster = velocity 127
    trigSlowMs: 160,    // that slow or slower = the softest hit
    trigWindowMs: 8,    // the longest a hit waits to be measured (0 = judged from the first frame past trigOn)
    trigBack: 0.02,     // a pull that comes back this far before trigTop is over: judge it now
    trigSpeedMix: 0.7,  // how much of the velocity is speed; the rest is how deep the pull got
    trigVelMin: 8,      // the softest trigger hit
    tsMs: 1,            // what one count of the helper's "ts" is, in ms (1 = it counts ms, as the spec says)
    sampleMs: 4,        // how often the helper reads the controller (~250 a second)
    restGapMs: 12,      // no frame for longer than this = the controller was at rest before this one
    pressFrom: 0,       // trackpad pressure (0..1) up to here does not count as pressed (raise it if a resting thumb makes hits soft)
    pressLo: 40,        // a pad button hit with a trackpad pressed: the velocity at the lightest press...
    pressHi: 127,       // ...and at the hardest
    thinMs: 16,         // a moving control says at most one value in this time (~60 a second)
    rumbleGapMs: 15,    // at most one rumble message per side in this time
    rumbleMaxMs: 2000   // the longest single rumble
  };
  var TUNE = {}, k0;
  for (k0 in DEFAULTS) TUNE[k0] = DEFAULTS[k0];

  function now() { return performance.now(); }                       // the page's clock (ms); never the time of day
  function unit(v) { return v > 0 ? (v < 1 ? v : 1) : 0; }           // 0..1 (NaN -> 0)
  function has(b, bit) { return ((b >>> bit) & 1) === 1; }
  function vel127(v) { v = Math.round(v); return v >= 1 ? (v > 127 ? 127 : v) : 1; }
  function hidden() { return document.hidden === true || document.visibilityState === 'hidden'; }

  // ---- the helper's state frame -> one clean frame ----------------------------------------
  // THE ONE PLACE that knows the helper's field names. A renamed field is one line here: change
  // the FIRST name in its f('…', '…'). A field the helper leaves out keeps its last value.
  var ZERO = { b: 0, lt: 0, rt: 0, lx: 0, ly: 0, rx: 0, ry: 0, lpx: 0, lpy: 0, rpx: 0, rpy: 0, lpp: 0, rpp: 0 };
  function parseState(m, prev) {
    if (!m || typeof m !== 'object') return null;
    var was = (prev && prev.raw) || ZERO;
    function f(theirs, ours) { var v = m[theirs]; return typeof v === 'number' && isFinite(v) ? v : was[ours]; }
    var raw = {
      b: f('b', 'b'),                                                  // buttons and touch flags, one bit each (BIT)
      lt: f('lt', 'lt'), rt: f('rt', 'rt'),                            // triggers 0..32767
      lx: f('lx', 'lx'), ly: f('ly', 'ly'), rx: f('rx', 'rx'), ry: f('ry', 'ry'),               // sticks -32768..32767
      lpx: f('lpx', 'lpx'), lpy: f('lpy', 'lpy'), rpx: f('rpx', 'rpx'), rpy: f('rpy', 'rpy'),   // trackpads, 0,0 = centre or no touch
      lpp: f('lpp', 'lpp'), rpp: f('rpp', 'rpp')                       // trackpad pressure 0..32767
    };
    var ts = typeof m.ts === 'number' && isFinite(m.ts) ? m.ts * TUNE.tsMs : now();   // the helper's clock in ms; without it, ours
    var b = raw.b >>> 0;
    return {
      ts: ts, b: b, raw: raw,
      lt: unit(raw.lt / TUNE.full), rt: unit(raw.rt / TUNE.full),
      ls: stick(raw.lx, raw.ly, has(b, BIT.LSTICK_TOUCH), has(b, BIT.L3)),
      rs: stick(raw.rx, raw.ry, has(b, BIT.RSTICK_TOUCH), has(b, BIT.R3)),
      lp: tpad(raw.lpx, raw.lpy, raw.lpp, has(b, BIT.LPAD_TOUCH), has(b, BIT.LPAD_CLICK)),
      rp: tpad(raw.rpx, raw.rpy, raw.rpp, has(b, BIT.RPAD_TOUCH), has(b, BIT.RPAD_CLICK))
    };
  }
  // one stick axis: nothing inside the dead zone, then 0..1 from its edge to full (no jump at the edge)
  function axis(v) {
    var a = v < 0 ? -v : v, d = TUNE.stickDead;
    if (!(a > d)) return 0;
    a = (a - d) / (TUNE.full - d);
    return (v < 0 ? -1 : 1) * (a > 1 ? 1 : a);
  }
  // a stick counts only while a thumb is on it: let go, it bounces past the dead zone
  function stick(x, y, touch, click) { return { x: touch ? axis(x) : 0, y: touch ? axis(y * TUNE.stickUp) : 0, touch: touch, click: click }; }
  function span(v, full) { v = v / full; return (v > 1 ? 1 : v < -1 ? -1 : v) + 0; }
  function tpad(x, y, p, touch, click) { return { x: span(x, TUNE.padFull), y: span(y * TUNE.padUp, TUNE.padFull), p: unit(p / TUNE.full), touch: touch, click: click }; }
  function neutral() { return parseState({ ts: 0 }, null); }

  // ---- state ------------------------------------------------------------------------------
  var wanted = false;          // connect() was asked and disconnect() was not
  var sock = null, sockOpen = false;
  var linkBy = null;           // what the link stands on: 'ws' (the helper said hello on the socket) | 'sim' (the test hook) | null
  var linked = false, conn = 'none', reason = null, helloV = null;
  var tries = 0, retryT = null, retryMs = null, helloT = null, pingT = null, askT = null, failSeq = 0;
  var toastArmed = false;      // the user pressed Connect: the first failure after it may say so, once
  var quietWant = false;       // what the tab asked for
  var quietSent = null;        // what this helper was last told (null = nothing yet)
  var cur = neutral();         // the last frame
  var padOn = {}, padVel = {}, padSrc = {}, btnOn = {};
  var last = null;             // the last control pressed, for "is it hearing me"
  var sentLog = [], notes = [];

  function note(what) { notes.push([Math.round(now()), what]); if (notes.length > 200) notes.splice(0, 50); }

  // ---- thinning: at most one value per thinMs for a moving control, the last one always arrives ----
  function newThin(evt, rest) { return { evt: evt, rest: rest, sent: rest, lastTs: null, pend: null, pendTs: 0, timer: null }; }
  function same(a, b) { for (var k in b) if (k !== 'ts' && a[k] !== b[k]) return false; return true; }
  function copy(o) { var c = {}, k; for (k in o) c[k] = o[k]; return c; }   // listeners get their own: what they do to it stays theirs
  function thinClear(th) { th.pend = null; if (th.timer) { clearTimeout(th.timer); th.timer = null; } }
  function thinPush(th, ts, p, edge) {
    if (same(th.sent, p)) { thinClear(th); return; }                  // back at what was last said: nothing is waiting
    if (edge || th.lastTs === null || !(ts - th.lastTs < TUNE.thinMs) || ts < th.lastTs) {
      thinClear(th); th.lastTs = ts; th.sent = p;
      App.emit(th.evt, copy(p));
      return;
    }
    th.pend = p; th.pendTs = ts;                                      // too soon: it waits, and only the newest waits
    if (!th.timer) th.timer = setTimeout(function () { th.timer = null; thinFlush(th); }, Math.max(1, TUNE.thinMs - (ts - th.lastTs)));
  }
  function thinFlush(th) {
    var p = th.pend;
    if (!p) return;
    th.pend = null; th.lastTs = Math.max(th.pendTs, th.lastTs + TUNE.thinMs); th.sent = p;
    App.emit(th.evt, copy(p));
  }
  function thinReset(th) { thinClear(th); th.sent = th.rest; th.lastTs = null; }

  var thin = {
    ls: newThin('ctl:stick', { side: 'l', x: 0, y: 0, touch: false, click: false }),
    rs: newThin('ctl:stick', { side: 'r', x: 0, y: 0, touch: false, click: false }),
    lp: newThin('ctl:touchpad', { side: 'l', x: 0, y: 0, p: 0, touch: false, click: false }),
    rp: newThin('ctl:touchpad', { side: 'r', x: 0, y: 0, p: 0, touch: false, click: false }),
    p1: newThin('ctl:press', { pad: 1, amt: 0 }),
    p9: newThin('ctl:press', { pad: 9, amt: 0 })
  };

  // ---- pads and buttons ---------------------------------------------------------------------
  function pressed(label, pad) { last = { name: label, pad: pad || null, at: now() }; }
  function padEdge(pad, on, vel, src, ts) {
    if (!!padOn[pad] === on) return;
    padOn[pad] = on;
    if (on) { padVel[pad] = vel; padSrc[pad] = src; pressed(PAD_NAME[pad], pad); }
    App.emit('ctl:pad', { pad: pad, on: on, vel: padVel[pad] || vel, src: padSrc[pad] || src, ts: ts });
  }
  function btnEdge(name, on, label, ts) {
    if (!!btnOn[name] === on) return;
    btnOn[name] = on;
    if (on) pressed(label, null);
    App.emit('ctl:btn', { name: name, on: on, ts: ts });
  }
  // a pad button's velocity: the set one, or from how hard a trackpad is pressed right now.
  // Only a trackpad with a thumb on it counts: a sensor that reads a little at rest must not make every hit soft.
  function padPress(s) { return s.touch || s.click ? s.p : 0; }
  function buttonVel(f) {
    var p = Math.max(padPress(f.lp), padPress(f.rp)), from = unit(TUNE.pressFrom), v;
    if (p > from) return vel127(TUNE.pressLo + (TUNE.pressHi - TUNE.pressLo) * (from < 1 ? (p - from) / (1 - from) : 1));
    v = +api.btnVel;
    return vel127(v >= 0 ? v : 100);
  }

  // ---- trigger pads: a hit past trigOn, how hard from how fast, off under trigOff -------------
  function newTrig(pad, th) { return { pad: pad, thin: th, phase: 0, v: 0, t: null, tOn: 0, peak: 0, vel: 0, timer: null }; }   // phase 0 at rest | 1 being measured | 2 held
  var trig = { l: newTrig(1, thin.p1), r: newTrig(9, thin.p9) };
  function trigFeed(tr, v, ts) {
    var pv = tr.v, pt = tr.t, dt, t0;
    tr.v = v; tr.t = ts;
    if (tr.phase === 2) {
      if (v < TUNE.trigOff) trigRelease(tr, ts);
      else thinPush(tr.thin, ts, { pad: tr.pad, amt: v, ts: ts }, false);
      return;
    }
    // how long the move from the frame before took. Frames only come on a change, so after a rest
    // the frame before is old: the move then began within one reading of the helper.
    dt = pt === null ? TUNE.sampleMs : ts - pt;
    if (!(dt >= 0)) dt = 0;
    if (dt > TUNE.restGapMs) dt = TUNE.sampleMs;
    t0 = ts - dt;
    if (tr.phase === 0) {
      if (v < TUNE.trigOn) return;
      tr.phase = 1; tr.peak = v;
      tr.tOn = v > pv && pv < TUNE.trigOn ? t0 + (TUNE.trigOn - pv) / (v - pv) * dt : ts;   // when it passed the hit line
    } else if (v > tr.peak) tr.peak = v;
    if (v >= TUNE.trigTop) {                                             // reached the top: the time is measured
      trigHit(tr, ts, (v > pv && pv < TUNE.trigTop ? t0 + (TUNE.trigTop - pv) / (v - pv) * dt : ts) - tr.tOn);
      return;
    }
    // over already, coming back, or measured long enough: judge it from how far it got in that time.
    // A hidden page does not wait: its timers are slowed down by the browser.
    if (v < TUNE.trigOff || v <= tr.peak - TUNE.trigBack || !(ts - tr.tOn < TUNE.trigWindowMs) || hidden()) { trigHit(tr, ts, trigGuess(tr, ts)); return; }
    // still rising. If the trigger now stops (no more frames), the hit must not wait for the next one
    if (!tr.timer) {
      tr.timer = setTimeout(function () {
        tr.timer = null;
        if (tr.phase === 1) trigHit(tr, tr.t, trigGuess(tr, Math.max(tr.t, tr.tOn + TUNE.trigWindowMs)));
      }, Math.max(0, TUNE.trigWindowMs - (ts - tr.tOn)) + TUNE.sampleMs + 2);
    }
  }
  // the time trigOn -> trigTop would take at the pace seen so far
  function trigGuess(tr, t) {
    var d = tr.peak - TUNE.trigOn;
    return d > 0 ? (TUNE.trigTop - TUNE.trigOn) * Math.max(0, t - tr.tOn) / d : TUNE.trigSlowMs;
  }
  function trigHit(tr, ts, ms) {
    var fast = Math.max(0.01, TUNE.trigFastMs), slow = Math.max(fast * 1.01, TUNE.trigSlowMs), s, d;
    if (tr.timer) { clearTimeout(tr.timer); tr.timer = null; }
    if (!(ms >= 0)) ms = slow;
    s = ms <= fast ? 1 : ms >= slow ? 0 : 1 - Math.log(ms / fast) / Math.log(slow / fast);   // half the time = the same step up
    d = unit((tr.peak - TUNE.trigOn) / (TUNE.trigTop - TUNE.trigOn));
    tr.vel = vel127(TUNE.trigVelMin + (127 - TUNE.trigVelMin) * (TUNE.trigSpeedMix * s + (1 - TUNE.trigSpeedMix) * d));
    tr.phase = 2;
    padEdge(tr.pad, true, tr.vel, 'trigger', ts);
    if (tr.v < TUNE.trigOff) trigRelease(tr, ts);                       // a tap that was over before it was measured: on, then off
    else thinPush(tr.thin, ts, { pad: tr.pad, amt: tr.v, ts: ts }, false);
  }
  function trigRelease(tr, ts) {
    tr.phase = 0;
    padEdge(tr.pad, false, tr.vel, 'trigger', ts);
    thinPush(tr.thin, ts, { pad: tr.pad, amt: 0, ts: ts }, true);
  }
  function trigReset(tr) { if (tr.timer) { clearTimeout(tr.timer); tr.timer = null; } tr.phase = 0; tr.v = 0; tr.t = null; tr.peak = 0; }

  // ---- one frame -> bus events ----------------------------------------------------------------
  function stickFeed(th, side, s, ts) {
    var w = th.sent;
    thinPush(th, ts, { side: side, x: s.x, y: s.y, touch: s.touch, click: s.click, ts: ts },
      s.touch !== w.touch || s.click !== w.click || (s.x === 0 && s.y === 0 && (w.x !== 0 || w.y !== 0)));   // back at rest is an edge: a bend snaps home at once
  }
  function tpadFeed(th, side, s, ts) {
    var w = th.sent;
    thinPush(th, ts, { side: side, x: s.x, y: s.y, p: s.p, touch: s.touch, click: s.click, ts: ts }, s.touch !== w.touch || s.click !== w.click);
  }
  // The helper's clock against the page's, once per link: velocity and thinning lean on "ts" counting ms.
  // Only measured and reported (state().clock = helper ms per page ms, about 1 when all is well; the
  // hook's log says so when it is not): tune.tsMs is the number to turn.
  var CLOCK_N = 400;           // frames looked at for a clock that stands still between readings
  var clk = { ts0: null, at0: 0, rate: null, n: 0, same: 0, prev: null };
  function clockReset() { clk.ts0 = null; clk.rate = null; clk.n = 0; clk.same = 0; clk.prev = null; }
  function clockCheck(ts) {
    var at;
    // two readings must not carry the same ts: a clock that steps every 10-16 ms (Windows' tick count)
    // cannot time a pull that takes 10 ms. The helper needs a fine one (in C#: Stopwatch).
    if (clk.n < CLOCK_N) {
      if (ts === clk.prev) clk.same++;
      clk.prev = ts;
      if (++clk.n === CLOCK_N && clk.same >= CLOCK_N / 4) note('the helper clock is coarse: ' + clk.same + ' of ' + CLOCK_N + ' frames carry the ts of the frame before (a trigger hit is timed in ms)');
    }
    if (clk.rate !== null) return;
    at = now();
    if (clk.ts0 === null) { clk.ts0 = ts; clk.at0 = at; return; }
    if (at - clk.at0 < CLOCK_MS) return;
    clk.rate = Math.round((ts - clk.ts0) / (at - clk.at0) * 1000) / 1000;
    if (!(clk.rate > 0.5 && clk.rate < 2)) note('the helper clock does not count ms: ' + clk.rate + ' per ms of the page (tune.tsMs)');
  }
  var epoch = 0;               // releaseAll() raises it
  function feed(f) {
    var b = f.b, ch = (b ^ cur.b) >>> 0, ts = f.ts, e0 = epoch, i, e, vel;
    // Every step below can run a listener, and a listener may let go of everything (disconnect() from a
    // button): the rest of this frame is then dropped, so nothing is pressed again after the release.
    function gone() { return epoch !== e0; }
    cur = f;
    if (clk.rate === null || clk.n < CLOCK_N) clockCheck(ts);
    if (ch) {
      // the other buttons going DOWN come first: Quick Access is the tab's shift, and a shift
      // pressed in the same frame as a pad must land before it
      for (i = 0; i < BTN.length && !gone(); i++) { e = BTN[i]; if (has(ch, BIT[e[1]]) && has(b, BIT[e[1]])) btnEdge(e[0], true, e[2], ts); }
      if (gone()) return;
      for (i = 0; i < OTHER.length; i++) { e = OTHER[i]; if (has(ch, BIT[e[0]]) && has(b, BIT[e[0]])) pressed(e[1], null); }
      vel = buttonVel(f);
      for (i = 0; i < PAD_BTN.length && !gone(); i++) { e = PAD_BTN[i]; if (has(ch, BIT[e[1]])) padEdge(e[0], has(b, BIT[e[1]]), vel, 'button', ts); }
    }
    if (gone()) return;
    trigFeed(trig.l, f.lt, ts);
    if (gone()) return;
    trigFeed(trig.r, f.rt, ts);
    if (ch) for (i = 0; i < BTN.length && !gone(); i++) { e = BTN[i]; if (has(ch, BIT[e[1]]) && !has(b, BIT[e[1]])) btnEdge(e[0], false, e[2], ts); }   // ...and going UP come last
    if (gone()) return;
    stickFeed(thin.ls, 'l', f.ls, ts);
    if (gone()) return;
    stickFeed(thin.rs, 'r', f.rs, ts);
    if (gone()) return;
    tpadFeed(thin.lp, 'l', f.lp, ts);
    if (gone()) return;
    tpadFeed(thin.rp, 'r', f.rp, ts);
  }
  // the helper or the controller went away: let go of everything, so no note hangs
  function releaseAll() {
    var ts = cur.ts, n = neutral(), i, p;
    epoch++;
    trigReset(trig.l); trigReset(trig.r);
    for (p = 1; p <= 12; p++) if (padOn[p]) padEdge(p, false, padVel[p], padSrc[p], ts);
    thinPush(thin.p1, ts, { pad: 1, amt: 0, ts: ts }, true);
    thinPush(thin.p9, ts, { pad: 9, amt: 0, ts: ts }, true);
    for (i = 0; i < BTN.length; i++) btnEdge(BTN[i][0], false, BTN[i][2], ts);
    stickFeed(thin.ls, 'l', n.ls, ts); stickFeed(thin.rs, 'r', n.rs, ts);
    tpadFeed(thin.lp, 'l', n.lp, ts); tpadFeed(thin.rp, 'r', n.rp, ts);
    for (i in thin) thinReset(thin[i]);
    n.ts = ts; cur = n;
  }

  // ---- the link ---------------------------------------------------------------------------------
  var urlSet = null;
  function onLocalhost() { var h = location.hostname; return h === 'localhost' || h === '127.0.0.1' || h === '[::1]'; }
  function url() {
    var s;
    if (urlSet) return urlSet;
    if (typeof CFG.url === 'string' && LOOPBACK.test(CFG.url)) return CFG.url;
    // a stored address is for the test and preview servers only: the live site always uses the real port
    if (onLocalhost()) { s = App.store.get('bp.linkUrl', ''); if (typeof s === 'string' && LOOPBACK.test(s)) return s; }
    return DEFAULT_URL;
  }
  function setLink(l, c, r) {
    if (!l) c = 'none';
    if (l === linked && c === conn && r === reason) return;
    linked = l; conn = c; reason = r;
    note(l ? 'linked, controller ' + c : 'not linked: ' + r);
    App.emit('ctl:link', { linked: l, conn: c, reason: r });
  }
  function send(o, at) {
    var ok = false;
    if (sock && sockOpen) { try { sock.send(JSON.stringify(o)); ok = true; } catch (e) { ok = false; } }
    else if (linkBy === 'sim') ok = true;                             // the test hook's link has no socket: the message is only kept
    if (ok) { sentLog.push({ at: at == null ? now() : at, m: o }); if (sentLog.length > 400) sentLog.splice(0, 100); }
    return ok;
  }
  // Chrome asks the user once before a site may reach this PC ("Local network access"; the loopback part of
  // it has its own name since Chrome 145). 'granted' | 'denied' | 'prompt', or null where Chrome has no such rule.
  function chromeSays() {
    var p = navigator.permissions, names = ['loopback-network', 'local-network-access'], i = 0;
    if (!p || !p.query) return Promise.resolve(null);
    function next() {
      var q;
      if (i >= names.length) return Promise.resolve(null);
      try { q = p.query({ name: names[i++] }); } catch (e) { return next(); }
      return q.then(function (st) { return st && st.state ? st.state : next(); }, next);
    }
    return next();
  }
  var chromeSt = null;         // Chrome's last answer (chromeSays)
  var asked = false;           // this try waited long enough, with the question open, to be Chrome asking
  // a try that failed while Chrome's question has no answer yet, from a page that is not on this PC: it may be
  // Chrome that stopped it and not a missing helper (the page cannot tell the two apart)
  function unsure() { return reason === 'no-helper' && chromeSt === 'prompt' && !onLocalhost(); }
  var SAY = {
    'no-helper': 'Controller Link is not running on this PC. Start it, and soundLAB connects by itself.',
    'denied': 'Chrome blocked soundLAB from Controller Link. Click the icon at the left end of the address bar, set Local network access to Allow, then reload.',
    'no-hello': 'Something answers on the Controller Link port but does not say hello. If it is another program, close it and start Controller Link.',
    'blocked': 'This browser cannot reach Controller Link. Use Chrome on the PC the controller is connected to.'
  };
  function say() {
    if (!App.toast || !SAY[reason]) return;
    App.toast(unsure() ? 'Controller Link is not running on this PC, or Chrome has not been allowed to reach it yet. Start Controller Link; if Chrome asks, click Allow.' : SAY[reason], 7000);
  }
  // an attempt that did not get to hello. One toast at most, and only when the user pressed Connect.
  function fail(why) {
    var armed = toastArmed, n = ++failSeq, was = asked;
    toastArmed = false;
    if (why !== 'no-helper') { setLink(false, 'none', why); if (armed) say(); return; }
    // not there, or not allowed? Chrome's answer comes first, so one event says which (no flicker)
    chromeSays().then(function (st) {
      if (n !== failSeq || linked || !wanted) return;
      chromeSt = st;
      // Chrome's question was closed without an answer: the next look asks again, so the page keeps
      // saying that Chrome asks (and a pressed Connect keeps its one toast for what comes after)
      if (was && st === 'prompt' && reason === 'asking') { toastArmed = armed; return; }
      setLink(false, 'none', st === 'denied' ? 'denied' : 'no-helper');
      if (armed) say();
    });
  }
  function clearRetry() { if (retryT) { clearTimeout(retryT); retryT = null; } retryMs = null; }
  function retry() {
    if (!wanted || sock || retryT || linkBy === 'sim' || hidden()) return;   // a hidden page does not look for the helper
    retryMs = BACKOFF[Math.min(tries, BACKOFF.length - 1)]; tries++;
    note('next try in ' + retryMs + ' ms');
    retryT = setTimeout(function () { retryT = null; retryMs = null; open(); }, retryMs);
  }
  function stopSockTimers() {
    if (helloT) { clearTimeout(helloT); helloT = null; }
    if (askT) { clearTimeout(askT); askT = null; }
    if (pingT) { clearInterval(pingT); pingT = null; }
    if (rb.timer) { clearTimeout(rb.timer); rb.timer = null; }
    rb.l.pend = rb.r.pend = null;
  }
  // let go of a socket without hearing from it again. Closing one that is still connecting
  // writes a warning to the console, so that one closes itself when (if) it opens.
  function drop(ws) {
    ws.onmessage = ws.onerror = ws.onclose = null;
    if (ws.readyState === 0) ws.onopen = function () { try { ws.close(); } catch (e) { /* gone */ } };
    else { ws.onopen = null; try { ws.close(); } catch (e) { /* gone */ } }
  }
  function open() {
    var ws;
    if (!wanted || sock || linkBy === 'sim') return;
    try { ws = new WebSocket(url()); }
    catch (e) { note('no socket: ' + (e && e.name)); fail('blocked'); return; }   // a browser that refuses ws:// here: trying again will not help
    sock = ws; sockOpen = false; asked = false;
    try { ws.binaryType = 'arraybuffer'; } catch (e) { /* text frames are what the helper sends anyway */ }
    note('trying ' + url());
    if (!linked && (reason === null || reason === 'off')) setLink(false, 'none', 'connecting');
    // Chrome connects first and asks after: a socket that is still connecting after a while (longer than
    // any refusal takes), from a page that is not itself on this PC, with Chrome's permission not answered
    // yet, has reached the helper and waits for the user's answer.
    if (askT) clearTimeout(askT);
    askT = setTimeout(function () {
      askT = null;
      if (sock !== ws || sockOpen || onLocalhost()) return;
      chromeSays().then(function (st) { chromeSt = st; if (st === 'prompt' && sock === ws && !sockOpen && !linked) { asked = true; setLink(false, 'none', 'asking'); } });
    }, ASK_MS);
    ws.onopen = function () {
      if (sock !== ws) return;
      sockOpen = true; note('socket open');
      if (askT) { clearTimeout(askT); askT = null; }
      // Nothing said after a while: say so, but keep listening. Whatever answers there holds the port (the
      // helper could not start beside it), and a helper that greets late, or only speaks when the
      // controller moves, is linked by its first message.
      helloT = setTimeout(function () { helloT = null; if (sock === ws && linkBy !== 'ws') fail('no-hello'); }, HELLO_MS);
      pingT = setInterval(function () { send({ t: 'ping' }); }, PING_MS);
    };
    ws.onmessage = function (ev) { if (sock === ws) onData(ev.data); };
    ws.onerror = function () { /* the close event follows and says the same; nothing goes to the console from here */ };
    ws.onclose = function () { var was = sockOpen; if (sock !== ws) return; sock = null; sockOpen = false; closed(was); };
  }
  // the socket is gone (the helper quit, was never there, or never said hello)
  function closed(wasOpen) {
    var had = linkBy === 'ws';
    stopSockTimers();
    quietSent = null;
    if (had) { linkBy = null; note('helper gone'); releaseAll(); setLink(false, 'none', 'lost'); }
    else if (linkBy !== 'sim') fail(wasOpen ? 'no-hello' : 'no-helper');
    retry();
  }
  function up(sim, c) {
    var first = !linked, was = conn;
    if (first) {
      linkBy = sim ? 'sim' : 'ws'; tries = 0; toastArmed = false; failSeq++;
      if (helloT) { clearTimeout(helloT); helloT = null; }
      releaseAll();                                                   // a controller at rest is where every link starts
      clockReset();
    } else if (c === 'none' && was !== 'none') releaseAll();          // the controller went away: nothing stays held
    // Steam is asked again whenever the helper or the controller is new: Windows shows a controller that
    // reconnects (cable <-> wireless) as a new one, and Steam puts that one back on its mouse layout.
    // Only what the tab asked for is repeated; nothing is asked that the tab did not ask. A 'ctl:link'
    // listener that calls quiet(true) itself has then said it already: it goes out once, not twice.
    if (first || (c !== 'none' && c !== was)) quietSent = null;
    setLink(true, c, null);
    if (quietWant) syncQuiet();
  }
  function onData(data) {
    var m;
    // JSON in a text frame, as the spec says; a helper that sends the same JSON in binary frames is read all the same
    if (typeof data !== 'string') { try { data = new TextDecoder('utf-8').decode(data); } catch (e) { return; } }
    try { m = JSON.parse(data); } catch (e) { return; }
    onMessage(m, false);
  }
  // THE ONE PLACE that knows the helper's message names ("t") and its words for the connection.
  var odd = 0;                 // unknown things the helper said, kept in the hook's log() (the first few)
  function onMessage(m, sim) {
    var f, c;
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello' || m.t === 'conn') {
      if (m.t === 'hello') {
        helloV = typeof m.v === 'number' ? m.v : null;
        if (helloV !== 1 && odd++ < 8) note('the helper speaks protocol ' + JSON.stringify(m.v) + ' (this page was written for 1)');
      }
      c = m.conn === 'usb' || m.conn === 'wireless' || m.conn === 'bluetooth' ? m.conn : 'none'; // the helper also says 'bluetooth'
      if (c === 'none' && m.conn !== 'none' && odd++ < 8) note('the helper said conn ' + JSON.stringify(m.conn) + ': read as none');
      up(sim, c);
    } else if (m.t === 'state') {
      if (!linked) up(sim, 'none');                                   // a helper that skipped its hello still counts
      f = parseState(m, cur);
      if (f) feed(f);
    } else if (m.t !== 'pong' && m.t !== 'quiet' && odd++ < 8) note('the helper said something else: ' + JSON.stringify(m).slice(0, 120));
    // anything else (an answer to ping, a newer helper's extras) is ignored
  }

  // connect(true) or connect({user: true}) = the user pressed Connect just now: if the helper cannot
  // be reached, one toast says so. A plain connect() (the tab opening by itself) never toasts.
  function connect(by) {
    wanted = true;
    if ((by === true || (by && by.user)) && !linked) {
      if (sock && sockOpen && reason === 'no-hello') say();           // known already, and that socket is kept: say it now
      else toastArmed = true;
    }
    if (sock || linkBy === 'sim') return state();
    clearRetry(); tries = 0;
    open();
    return state();
  }
  function disconnect() {
    var ws = sock;
    wanted = false; toastArmed = false; failSeq++;
    clearRetry();
    if (sockOpen || linkBy === 'sim') send({ t: 'quiet', on: false });   // Steam gets the controller back first
    quietWant = false; quietSent = null;
    if (ws) { sock = null; sockOpen = false; drop(ws); note('closed'); }  // what was sent goes out before the close
    stopSockTimers();
    linkBy = null; helloV = null;
    releaseAll();
    setLink(false, 'none', 'off');
    return state();
  }

  // ---- quiet: Steam stops using the controller as mouse and keys --------------------------------
  function syncQuiet() {
    if (!linked || quietSent === quietWant) return false;
    if (!send({ t: 'quiet', on: quietWant })) return false;
    quietSent = quietWant; note('quiet ' + quietWant);
    return true;
  }
  // asked twice, sent once. Asked before the link is up, it is sent when the helper says hello.
  function quiet(on) { quietWant = !!on; return syncQuiet(); }

  // ---- rumble: clamped, and at most one message per side every rumbleGapMs -----------------------
  var rb = { l: { last: -1e9, pend: null }, r: { last: -1e9, pend: null }, timer: null };
  function rumbleAdd(s, q) {
    var p = s.pend;
    // what waits takes the stronger and the longer of the two; a stop (0) replaces, and is replaced by, anything
    s.pend = !p || !q.ms || !p.ms ? q : { ms: Math.max(p.ms, q.ms), amp: Math.max(p.amp, q.amp) };
  }
  function rumbleFlush() {
    var t = now(), wait = Infinity, out = {}, s, q, left;
    if (rb.timer) { clearTimeout(rb.timer); rb.timer = null; }
    if (!linked) { rb.l.pend = rb.r.pend = null; return; }
    for (s in { l: 1, r: 1 }) {
      q = rb[s];
      if (!q.pend) continue;
      left = TUNE.rumbleGapMs - (t - q.last);
      if (left <= 0) { out[s] = q.pend; q.pend = null; q.last = t; } else if (left < wait) wait = left;
    }
    if (out.l && out.r && out.l.ms === out.r.ms && out.l.amp === out.r.amp) send({ t: 'rumble', side: 'both', ms: out.l.ms, amp: out.l.amp }, t);
    else {
      if (out.l) send({ t: 'rumble', side: 'l', ms: out.l.ms, amp: out.l.amp }, t);
      if (out.r) send({ t: 'rumble', side: 'r', ms: out.r.ms, amp: out.r.amp }, t);
    }
    if (wait < Infinity) rb.timer = setTimeout(rumbleFlush, Math.ceil(wait));
  }
  // side 'l' | 'r' | 'both', ms 0..rumbleMaxMs, amp 0..1 (0 of either = stop that side). false = not linked, nothing sent
  function rumble(side, ms, amp) {
    var q;
    side = side === 'l' || side === 'left' ? 'l' : side === 'r' || side === 'right' ? 'r' : 'both';
    ms = ms == null ? 30 : Math.round(Math.max(0, Math.min(TUNE.rumbleMaxMs, +ms || 0)));
    amp = amp == null ? 0.5 : Math.round(unit(+amp) * 1000) / 1000;
    if (!linked) return false;
    q = ms && amp ? { ms: ms, amp: amp } : { ms: 0, amp: 0 };
    if (side !== 'r') rumbleAdd(rb.l, q);
    if (side !== 'l') rumbleAdd(rb.r, q);
    rumbleFlush();
    return true;
  }
  // a small tick for a pad hit: harder hit, stronger and a little longer
  function hit(vel, side) {
    var v = unit((vel == null ? 100 : +vel) / 127);
    return v > 0 ? rumble(side, Math.round(10 + 20 * v), 0.15 + 0.65 * v) : false;
  }

  // ---- what the tab reads ---------------------------------------------------------------------
  function text() {
    if (linked) return conn === 'usb' ? 'Controller linked by USB cable' : conn === 'wireless' ? 'Controller linked, wireless' : conn === 'bluetooth' ? 'Controller linked by Bluetooth' : 'Controller Link is running. The controller is off or not connected.';
    return reason === 'connecting' ? 'Looking for Controller Link…' : reason === 'lost' ? 'Controller Link stopped. Looking for it again…' :
      reason === 'asking' ? 'Chrome is asking near the top of the window: click Allow. After that it does not ask again.' :
      reason === 'no-helper' ? (unsure() ? 'Controller Link is not running on this PC, or Chrome has not been allowed to reach it yet.' : 'Controller Link is not running on this PC.') : reason === 'denied' ? 'Chrome blocked soundLAB from Controller Link (Local network access).' :
      reason === 'no-hello' ? 'Something answers on the Controller Link port but does not say hello.' : reason === 'blocked' ? 'This browser cannot reach Controller Link.' : 'Controller Link is off.';
  }
  // linked: the helper said hello. conn: how the controller reaches the PC ('none' = helper running, controller off).
  // last: the name of the last control pressed ('A', 'LT', 'D-pad up', ...), null before the first; lastPad: its pad
  // number (null for a control that is no pad); lastAt: when, on the page's clock (performance.now()).
  // reason (when not linked): null never asked | 'connecting' | 'asking' | 'no-helper' | 'denied' | 'no-hello' | 'lost' | 'blocked' | 'off'.
  // frame: the controller as it stands now (parseState's frame: lt, rt, ls, rs, lp, rp, b, ts). Read it, never change it.
  // clock: the helper's clock against the page's (about 1; null until frames 3 s apart were seen).
  function state() {
    return { linked: linked, conn: conn, last: last ? last.name : null, lastPad: last ? last.pad : null, lastAt: last ? last.at : null,
      wanted: wanted, reason: reason, text: text(), quiet: quietWant, v: helloV, url: url(), retryIn: retryMs, clock: clk.rate, frame: cur };
  }

  // ---- the page comes and goes ----------------------------------------------------------------
  function shown() {
    if (hidden()) { clearRetry(); return; }                           // hidden: stop looking (a link that is up stays up)
    if (wanted && !sock && !retryT && linkBy !== 'sim') { tries = 0; open(); }
  }
  document.addEventListener('visibilitychange', shown);
  // back in this window (the usual way: Controller Link was just started in another one): look now
  // instead of waiting out the step. Only while a look is waiting; a link that is up is left alone.
  window.addEventListener('focus', function () { if (wanted && !sock && retryT && linkBy !== 'sim' && !hidden()) { clearRetry(); open(); } });
  window.addEventListener('pageshow', function (e) { if (e && e.persisted) { shown(); syncQuiet(); } });   // back from the back/forward cache
  // the page is leaving: Steam gets the controller back (the helper should also do this when the socket closes)
  window.addEventListener('pagehide', function () { if (sockOpen && quietSent === true) { send({ t: 'quiet', on: false }); quietSent = null; } });

  var api = {
    connect: connect,
    disconnect: disconnect,
    state: state,
    rumble: rumble,
    hit: hit,
    quiet: quiet,
    btnVel: 100,                 // the velocity of a pad button (1-127)
    pads: PAD_NAME,              // pad number -> the control that plays it ('LT', 'LB', ...)
    tune: TUNE,
    get url() { return url(); },
    set url(u) { urlSet = typeof u === 'string' && LOOPBACK.test(u) ? u : null; }   // this PC only; anything else = the default
  };
  App.controllerLink = api;

  // ---- test hook ----------------------------------------------------------------------------------
  // simulate(msg) feeds one helper message (an object or its JSON) as if it had arrived. With no socket
  // open, a simulated hello stands in for the helper: the link is up, connect() opens nothing, and
  // rumble() / quiet() are only kept in sent(). reset() = as after boot (the address set by hand stays).
  window.SLControllerLink = {
    parseState: function (m, prev) { return parseState(m, prev || null); },
    simulate: function (m) { onMessage(typeof m === 'string' ? JSON.parse(m) : m, true); },
    reset: function () {
      var k, ws = sock;
      wanted = false; toastArmed = false; failSeq++; tries = 0;
      clearRetry();
      if (ws) { sock = null; sockOpen = false; drop(ws); }
      stopSockTimers();
      rb.l.last = rb.r.last = -1e9;
      linkBy = null; helloV = null; quietWant = false; quietSent = null;
      chromeSt = null; asked = false; odd = 0; clockReset();
      releaseAll();
      cur = neutral(); last = null;
      for (k in DEFAULTS) TUNE[k] = DEFAULTS[k];
      api.btnVel = 100;
      sentLog.length = 0;
      setLink(false, 'none', null);
    },
    sent: function () { return sentLog.map(function (e) { return { at: e.at, m: e.m }; }); },
    log: function () { return notes.slice(); },
    state: state,
    BIT: BIT, PADS: PAD_NAME, BACKOFF: BACKOFF.slice(), DEFAULT_URL: DEFAULT_URL, DEFAULTS: DEFAULTS
  };
})();
