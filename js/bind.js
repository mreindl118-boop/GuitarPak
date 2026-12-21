/* soundLAB + soundLAB Gear: THE BIND (2.8.0, App.bind; docs/GEAR-PANEL.md, suite geardock).
 *
 * The owner: "Gear needs to be a panel extension of soundLAB, not a whole separate
 * app. I want it to work like a detachable thing where I can open and close each
 * from their own source, they bind together when both open and work together, and
 * then work together without structural overlap."
 *
 * Loaded by BOTH pages right after js/app.js. It answers one question for the rest
 * of the code: who else is open? index.html (role 'practice') and gear.html (role
 * 'gear') of the SAME site folder (the live site and the beta are two pairs) find
 * each other over a BroadcastChannel; a Web Lock held for the life of each document
 * tells the others the moment it is gone (closed, crashed, reloaded), with no
 * heartbeat. Messages {t, from, role, born, top, docked, float, visible, canClose,
 * fwd, busy, to?}: hello (fresh: a document that just started) -> here; state
 * (visible / fwd / busy changed); touch (the pointer or a key went down there); bye;
 * and the moves js/geardock.js makes: take (soundLAB to a Gear WINDOW: "close, you
 * are my panel now"; auto = nobody pressed anything), stuck (that window could not
 * close, or is playing and was not asked by hand), dockme (a Gear window's Dock button).
 *
 * WHAT BINDING MEANS HERE (the dock itself, the pop-out and the decisions are
 * js/geardock.js, in soundLAB only):
 *   - ONE GEAR. A Gear window that can close itself (one history entry, or opened
 *     by soundLAB) closes when a newer Gear starts, and when soundLAB takes it as
 *     its panel. A window that cannot (a browser tab with history) is left alone.
 *   - NEVER STOP THE MUSIC BY ITSELF. Moving Gear between a window and the panel
 *     starts it again (another document). A Gear that is BUSY (the Hub's Player
 *     plays, its MIDI clock runs, Go Live is on, or a module holds busy(tag, true))
 *     is never moved or closed by an automatic rule: the newer window closes
 *     instead, and soundLAB waits for a press (which asks once more first).
 *   - A KEY PLAYS ONE SOUND. Gear reports what it forwards to the synth (fwd:
 *     'lumi' = LUMI plays on a Synth page, 'all' = the Hub's Thru; '' with the
 *     Hub's "App voice" on) and soundLAB keeps its own keyboard sound quiet for
 *     exactly those notes (App.midi.muteFrom / mute, owner 'gear').
 *   - ONE HAND ON THE PEDAL. The remote (js/remote.js) fires in the document that
 *     was touched last (mine()), not in both.
 *   - Hear input (js/audioin.js) sounds in soundLAB only while it is open
 *     (owner()); a docked Gear does not follow Spotify by itself (App.docked).
 * API: App.bind {id, role, docked, off, list(role), owner(), mine(), leader(),
 * send(t, extra), on(t, fn), canClose(), busy(tag?, on?), leave()}; bus 'bind'
 * {practice, gear, owner} when the other app comes or goes. Off (App.bind.off) with window.SL_BIND
 * === false (suites that test the two apps apart), without BroadcastChannel, in
 * the claude.ai viewer and inside a foreign frame.
 */
(function () {
  'use strict';
  var App = window.App; if (!App) return;
  var ROLE = App.appId === 'gear' ? 'gear' : 'practice', OTHER = ROLE === 'gear' ? 'practice' : 'gear';
  var DOCKED = !!App.docked, TOP = false, BASE = '/';
  try { TOP = window.top === window; } catch (e) { TOP = false; }
  try { BASE = new URL('.', location.href).pathname; } catch (e) { BASE = '/'; }
  var OFF = window.SL_BIND === false || typeof BroadcastChannel === 'undefined' || !!window.SL_ARTIFACT || (!TOP && !DOCKED);
  var BORN = Date.now(), ID = ROLE.charAt(0) + BORN.toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  var LOCKS = !OFF && navigator.locks && typeof navigator.locks.request === 'function' ? navigator.locks : null;
  var FIELDS = ['role', 'born', 'top', 'docked', 'float', 'lk', 'visible', 'canClose', 'fwd', 'busy'];
  var chan = null, peers = {}, subs = {}, lastTouch = null, fwdNow = '', busyStr = '', holds = {}, leaving = false, refused = false, snapKey = '';
  var CLOSE_MS = typeof window.SL_BIND_CLOSE_MS === 'number' ? window.SL_BIND_CLOSE_MS : 380; // how long a taken Gear window says where it went

  var ss = {
    get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  };
  // a Gear window soundLAB popped out (gear.html#float) stays its own window until it
  // is docked again; a window opened by script may always close itself
  var FLOAT = false, BYSCRIPT = false;
  if (!OFF && ROLE === 'gear' && TOP) {
    if (/(^|[#&])float\b/.test(location.hash)) {
      ss.set('sl.float', '1');
      try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) { /* a sandboxed frame */ }
    }
    FLOAT = ss.get('sl.float') === '1';
    try { if (window.opener) ss.set('sl.byscript', '1'); } catch (e) { /* cross-origin opener */ }
    BYSCRIPT = ss.get('sl.byscript') === '1';
  }
  // may this Gear window close itself? The web's rule: a window a script opened, or one
  // with a single history entry (an app window from its icon, a pop-up). Never an iPhone /
  // iPad Home Screen app (close() does nothing there), never again once a browser refused.
  function canClose() { try { return ROLE === 'gear' && TOP && !refused && navigator.standalone !== true && (BYSCRIPT || history.length <= 1); } catch (e) { return false; } }
  function lockName(role, id) { return 'soundlab:' + BASE + ':' + role + ':' + id; }

  function me(extra) {
    var o = { from: ID, role: ROLE, born: BORN, top: TOP, docked: DOCKED, float: FLOAT, lk: !!LOCKS, visible: !document.hidden, canClose: canClose(), fwd: fwdNow, busy: busyStr }, k;
    if (extra) for (k in extra) o[k] = extra[k];
    return o;
  }
  function send(t, extra) {
    if (!chan) return false;
    var m = me(extra); m.t = t;
    try { chan.postMessage(m); return true; } catch (e) { return false; }
  }
  function on(t, fn) { (subs[t] = subs[t] || []).push(fn); }
  function fire(t, a, b) { (subs[t] || []).slice().forEach(function (fn) { try { fn(a, b); } catch (e) { console.error('bind:' + t, e); } }); }
  function list(role) { return Object.keys(peers).map(function (k) { return peers[k]; }).filter(function (p) { return !role || p.role === role; }); }

  // ---- what the rest of the app asks ----
  // the shared jobs (Hear input) belong to soundLAB while it is open
  function owner() { return ROLE === 'practice' || !list('practice').length; }
  // the remote fires where the hand was last (soundLAB until Gear is touched)
  function mine() {
    if (!list(OTHER).length) return true;
    if (lastTouch === ID) return true;
    if (lastTouch == null || !peers[lastTouch]) return ROLE === 'practice';
    return false;
  }
  // with two soundLAB windows open, one of them answers a Gear window: a visible one, then the oldest
  function leader() {
    var vis = !document.hidden;
    return !list(ROLE).some(function (p) { return (p.visible && !vis) || (p.visible === vis && (p.born < BORN || (p.born === BORN && p.id < ID))); });
  }

  function changed() {
    applyFwd();
    paintDockIn();
    var snap = { practice: list('practice').length + (ROLE === 'practice' ? 1 : 0), gear: list('gear').length + (ROLE === 'gear' ? 1 : 0), owner: owner() };
    var key = JSON.stringify([snap, list().map(function (p) { return [p.id, p.visible, p.top, p.canClose, p.float, p.fwd, p.busy]; })]);
    if (key === snapKey) return;
    snapKey = key;
    if (App.emit) App.emit('bind', snap);
  }
  function drop(id) {
    var p = peers[id]; if (!p) return;
    delete peers[id];
    if (lastTouch === id) lastTouch = null;
    fire('gone', p);
    changed();
  }
  function note(m) {
    var p = peers[m.from], isNew = !p;
    if (isNew) p = peers[m.from] = { id: m.from };
    FIELDS.forEach(function (k) { if (k in m) p[k] = m[k]; });
    p.seen = Date.now();
    if (isNew && LOCKS && p.lk) {
      // its lock comes free only when that document is gone: closed, crashed or reloaded
      LOCKS.request(lockName(p.role, p.id), { mode: 'shared' }, function () { }).then(function () { drop(p.id); }, function () { });
    }
    return isNew;
  }
  function onMsg(e) {
    var m = e && e.data;
    if (!m || typeof m !== 'object' || !m.t || !m.from || m.from === ID || leaving) return;
    if (m.t === 'bye') { drop(m.from); return; }
    var isNew = note(m), p = peers[m.from];
    if (m.to && m.to !== ID) { if (isNew) fire('new', p, m); changed(); return; } // for another window: only who is there
    if (m.t === 'hello') send('here', { to: m.from });
    if (m.t === 'touch') lastTouch = m.from;
    if (isNew) fire('new', p, m);
    fire(m.t, m, p);
    changed();
  }

  // ---- a key plays one sound (soundLAB's side) ----
  function applyFwd() {
    var midi = App.midi;
    if (ROLE !== 'practice' || !midi || !midi.muteFrom) return;
    var f = '';
    list('gear').forEach(function (p) { if (p.fwd === 'all') f = 'all'; else if (p.fwd === 'lumi' && !f) f = 'lumi'; });
    midi.mute('gear', f === 'all');
    midi.muteFrom('gear', f === 'lumi' ? /lumi/i : null);
  }
  // ... and Gear's side: what it sends on to the synth right now (the Hub knows)
  // BUSY = Gear is in the middle of something a restart would cut off. '' or a word:
  // a module's own hold (App.bind.busy(tag, true): the Beat Pad's transport), the
  // Hub's Player or MIDI clock ('playing' | 'clock'), the Live page's Go Live ('live').
  function busyNow() {
    var k, b = '';
    for (k in holds) if (holds[k]) return k;
    if (ROLE !== 'gear') return '';
    try { var api = window.SLMidiHub && window.SLMidiHub.api; b = api && api.busy ? api.busy() || '' : ''; } catch (e) { b = ''; }
    try { if (!b && window.SLSynthLive && window.SLSynthLive.live) b = 'live'; } catch (e) { /* the Live page is not loaded */ }
    return b;
  }
  function stateCheck() {
    var api = window.SLMidiHub && window.SLMidiHub.api, f = '', b = busyNow();
    try { f = api && api.forwarding ? api.forwarding() || '' : ''; } catch (e) { f = ''; }
    if (f === fwdNow && b === busyStr) return;
    fwdNow = f; busyStr = b;
    send('state');
  }
  function busy(tag, on) {
    if (tag != null && arguments.length > 1) { holds[String(tag)] = !!on; if (chan) stateCheck(); else busyStr = busyNow(); }
    return busyNow();
  }

  // ---- Gear in its own window: leave when it becomes soundLAB's panel ----
  // A word in the window first (a window that just vanishes looks like a crash),
  // then it closes. Until then it is a peer like any other.
  var closing = false;
  function closeSelf(why) {
    if (leaving || closing) return;
    closing = true;
    var card = document.createElement('div');
    card.className = 'gd-moving'; card.setAttribute('role', 'status');
    card.innerHTML = '<b>Gear</b><span>' + (why === 'newer' ? 'soundLAB Gear opened again in a newer window. This one is closing…' :
      why === 'busy' ? 'soundLAB Gear is already open in another window, and it is playing. This window is closing…' : 'Opening inside your soundLAB window…') + '</span>';
    if (document.body) document.body.appendChild(card);
    setTimeout(function () {
      send('bye');
      leaving = true;
      try { window.close(); } catch (e) { /* not ours to close */ }
      // still here: the browser refused (a tab with history). Carry on as a window,
      // and never offer to close again (soundLAB would ask in a loop).
      setTimeout(function () {
        leaving = false; closing = false; refused = true;
        if (card.parentNode) card.parentNode.removeChild(card);
        send('stuck'); send('hello');
      }, 700);
    }, why === 'busy' ? CLOSE_MS * 6 : CLOSE_MS); // the longer line needs the longer look
  }
  // the Dock button of a Gear window (shown while a soundLAB window is on screen)
  var dockIn = null, sure = 0;
  function paintDockIn() {
    if (ROLE !== 'gear' || !TOP || OFF) return;
    var tools = document.getElementById('tabs');
    if (!tools) return;
    var show = canClose() && list('practice').some(function (p) { return p.visible; });
    if (!dockIn) {
      if (!show) return;
      dockIn = document.createElement('button');
      dockIn.type = 'button'; dockIn.id = 'gd-dockin'; dockIn.className = 'btn sm gd-dockin';
      dockIn.title = 'Put soundLAB Gear back into the soundLAB window, as its side panel';
      dockIn.innerHTML = App.icon('dockin', 18) + '<span>Dock in soundLAB</span>';
      dockIn.addEventListener('click', function () {
        dockIn.blur();
        // docking starts Gear again inside soundLAB: with something playing, a second press says go
        if (busyNow() && Date.now() - sure > 8000) { sure = Date.now(); if (App.toast) App.toast('Docking starts Gear again, so what is playing stops. Press Dock in soundLAB once more to go ahead.', 8000); return; }
        sure = 0; send('dockme');
      });
      tools.insertBefore(dockIn, tools.firstChild);
    }
    dockIn.hidden = !show;
  }
  // the docked panel's own two buttons: pop out, close (soundLAB's dock does both)
  function hostDock() { try { return window.parent.App.gearDock || null; } catch (e) { return null; } }
  function mountDocked() {
    var tools = document.getElementById('tabs'), hd = hostDock();
    if (!tools || !hd || document.getElementById('gd-close')) return;
    function tool(id, ic, label, fn) {
      var b = document.createElement('button');
      b.type = 'button'; b.id = id; b.className = 'btn sm icon-btn gd-tool'; b.title = label; b.setAttribute('aria-label', label);
      b.innerHTML = App.icon(ic, 18);
      b.addEventListener('click', function () { b.blur(); fn(); });
      tools.appendChild(b);
      return b;
    }
    var pop = tool('gd-pop', 'popout', 'Pop soundLAB Gear out into its own window', function () { var d = hostDock(); if (d) d.popOut(); });
    pop.hidden = !(hd.canPop && hd.canPop());
    tool('gd-close', 'close', 'Close the Gear panel', function () { var d = hostDock(); if (d) d.close(); });
    // which half has the keyboard: the panel's header lights up while it is this one
    function focus(on) { document.documentElement.classList.toggle('gd-focus', on); }
    window.addEventListener('focus', function () { focus(true); });
    window.addEventListener('blur', function () { focus(false); });
    focus(document.hasFocus());
  }

  // the dock closes this panel: let go the way a closing window does (held notes,
  // the Hub's output), since nobody promises a removed frame its pagehide
  function leave() {
    if (leaving) return;
    send('bye');
    leaving = true;
    try { window.dispatchEvent(new Event('pagehide')); } catch (e) { /* old engines */ }
  }

  App.bind = {
    id: ID, role: ROLE, docked: DOCKED, off: OFF, base: BASE,
    get float() { return FLOAT; },
    list: list, owner: owner, mine: mine, leader: leader, canClose: canClose,
    send: send, on: on, leave: leave, busy: busy,
    // test hook: the peers this document knows
    _t: function () { return { id: ID, peers: list().map(function (p) { var o = {}, k; for (k in p) o[k] = p[k]; return o; }), lastTouch: lastTouch, fwd: fwdNow, busy: busyStr, locks: !!LOCKS }; }
  };
  if (OFF) return;

  chan = new BroadcastChannel('soundlab-bind:' + BASE);
  chan.onmessage = onMsg;

  if (ROLE === 'gear') {
    // soundLAB takes this window as its panel, or a newer Gear started: one Gear only
    // (never by itself while this one is busy: only a press, m.auto false, moves a playing Gear)
    on('take', function (m) {
      if (m.to !== ID) return;
      if (canClose() && !(m.auto && busyNow())) closeSelf('panel'); else send('stuck');
    });
    on('hello', function (m, p) { if (p.role === 'gear' && m.fresh && TOP && canClose() && !busyNow() && (p.born > BORN || (p.born === BORN && p.id > ID))) closeSelf(p.docked ? 'panel' : 'newer'); });
    // ... and this one, just started, finds an older Gear WINDOW that is playing: that one stays
    on('here', function (m, p) { if (p.role === 'gear' && p.top && p.busy && TOP && canClose() && !busyNow() && p.born <= BORN && Date.now() - BORN < 6000) closeSelf('busy'); });
    setInterval(stateCheck, 400);
    // 2.8.4: a popped-out Gear window keeps where it is and how big it is (gear.float.box:
    // its corner and its OUTER size, the units of moveTo / resizeTo), so the next pop out
    // opens a full window there (js/geardock.js popBox). Read every 1.5 s while it is on
    // screen (moving a window fires no event) and after a resize; never while hidden or
    // minimized (a minimized corner reads -32000). A new box is kept only when a second
    // read 400 ms later says the same: a window that is closing reads its page's box for a
    // moment (measured: 56 px lower and shorter), and a box kept then shrank the next one.
    // So nothing is read on pagehide either.
    // The pop out that opened it left the box it asked for in gear.float.want: a browser
    // that made the window another size (window.open's width / height are read its own way
    // per kind of window) gets it moved and resized to that box, once, by the window itself.
    if (FLOAT && TOP && App.store) {
      var boxNow = '', boxSeen = '', boxT = 0;
      var boxOf = function () { return { x: window.screenX, y: window.screenY, w: window.outerWidth, h: window.outerHeight }; };
      var keepBox = function () {
        if (document.hidden) { boxSeen = ''; return; }
        var b = boxOf();
        if (!(b.w >= 200 && b.h >= 200 && b.x > -20000 && b.y > -20000)) { boxSeen = ''; return; }
        var k = b.x + ',' + b.y + ',' + b.w + ',' + b.h;
        if (k === boxNow) { boxSeen = k; return; }
        if (k !== boxSeen) { boxSeen = k; clearTimeout(boxT); boxT = setTimeout(keepBox, 400); return; }
        boxNow = k; App.store.set('gear.float.box', b);
      };
      var want = App.store.get('gear.float.want', null), fitting = false;
      var num = function (v) { return typeof v === 'number' && isFinite(v); };
      if (want && num(want.t) && Math.abs(Date.now() - want.t) < 20000 && num(want.x) && num(want.y) && num(want.w) && num(want.h)) {
        App.store.set('gear.float.want', null);                // used once: a reload stays where it is
        var got = boxOf();
        if (Math.abs(got.w - want.w) > 2 || Math.abs(got.h - want.h) > 2 || Math.abs(got.x - want.x) > 2 || Math.abs(got.y - want.y) > 2) {
          fitting = true;
          try { window.resizeTo(want.w, want.h); window.moveTo(want.x, want.y); } catch (e) { /* the browser decides */ }
        }
      }
      setInterval(keepBox, 1500);
      window.addEventListener('resize', function () { boxSeen = ''; clearTimeout(boxT); boxT = setTimeout(keepBox, 300); });
      if (!fitting) keepBox();                                   // a fitted window is kept once it got there
    }
  }

  function touched() { if (lastTouch === ID) return; lastTouch = ID; send('touch'); }
  document.addEventListener('pointerdown', touched, true);
  document.addEventListener('keydown', touched, true);
  document.addEventListener('visibilitychange', function () { send('state'); changed(); });
  window.addEventListener('pagehide', function () { if (!leaving) send('bye'); });

  function hello() { send('hello', { fresh: true }); }
  if (LOCKS) {
    var said = false, say = function () { if (!said) { said = true; hello(); } };
    // held until this document is gone; the hello goes out once it is held, so a
    // peer that then waits for the lock really waits for this document's end
    try { LOCKS.request(lockName(ROLE, ID), function () { say(); return new Promise(function () { }); }).catch(say); } catch (e) { say(); }
    setTimeout(say, 1500);
  } else {
    hello();
    // no Web Locks here (a plain http address): a peer that says nothing for 90 s is gone
    setInterval(function () {
      send('state');
      var now = Date.now();
      list().forEach(function (p) { if (!p.lk && now - (p.seen || now) > 90000) drop(p.id); });
    }, 20000);
  }

  function ready() {
    if (DOCKED) mountDocked();
    paintDockIn(); changed();
    // popped out of soundLAB: say once or twice how it goes back
    if (FLOAT && TOP && App.toast && App.store) {
      var n = +App.store.get('gear.dock.toldout', 0) || 0;
      if (n < 2) { App.store.set('gear.dock.toldout', n + 1); setTimeout(function () { App.toast('soundLAB Gear is in its own window now. The amber button at the top puts it back into soundLAB.', 7000); }, 900); }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
