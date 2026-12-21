/* soundLAB: THE GEAR PANEL (2.8.0, App.gearDock; docs/GEAR-PANEL.md, suite geardock).
 *
 * The owner: "Gear needs to be a panel extension of soundLAB, not a whole separate
 * app. I want it to work like a detachable thing where I can open and close each
 * from their own source, they bind together when both open and work together, and
 * then work together without structural overlap."
 *
 * soundLAB only (index.html, after js/bind.js). soundLAB Gear is still its own page
 * (gear.html, its own icon); this file lets soundLAB HOLD it: a panel on the right
 * side of the window = an iframe of gear.html, which then knows it is docked
 * (App.docked in js/app.js: a slim header, no second key menu / Settings / metronome).
 *
 *   OPEN / CLOSE  the last button of soundLAB's tab bar ("Gear", .tabbar-gear; drawn
 *                 by app.js) and the panel's own X. Closing REMOVES the frame: Gear is
 *                 closed (its MIDI ports are free), not hidden.
 *   LAYOUT        window >= 1280 px: the panel sits BESIDE the page (html.gd-split:
 *                 the page keeps >= 900 px, its desktop layout; the divider drags,
 *                 double-click = default, store gear.dock.frac). Narrower: a drawer
 *                 over the page (gd-over); <= 700 px: the panel covers the page
 *                 (gd-full: a soundLAB tab or Back closes it, covering()).
 *                 soundLAB's top bar spans both halves and stays put while it is open.
 *   BIND          (js/bind.js tells who is open) a Gear WINDOW that starts while
 *                 soundLAB is on screen - or is found when soundLAB starts or comes
 *                 back on screen - closes itself and becomes this panel ('take'),
 *                 when the browser lets a window close itself (an app window from
 *                 its own icon, a pop-up). One it cannot close (a browser tab with
 *                 history) is left alone and the Gear button says so. Never by
 *                 itself on a phone (the panel would cover the page just opened),
 *                 and never a Gear that is busy (playing: bind.js "busy").
 *                 With the panel OPEN, a Gear window that starts closes itself (one
 *                 Gear); one that stays (it cannot close, or it is playing) makes the
 *                 panel give way (giveWay), unless the panel is the one playing: then
 *                 both stay and a line says so.
 *   POP OUT       the panel's arrow button: Gear leaves into its own window
 *                 (gear.html#float, never taken back by itself; opened with
 *                 noopener, so it runs in its own process, apart from soundLAB's
 *                 page); "Dock in soundLAB" in that window, or soundLAB's Gear
 *                 button, brings it back. 2.8.3: a FULL window, not a strip the
 *                 panel's size: where the last popped-out Gear was left and at its
 *                 size (gear.float.box, kept by that window: js/bind.js), else over
 *                 soundLAB's own window at its size (popBox).
 *   MOVING        Gear between a window and the panel starts it again (a new
 *                 document). So a press that would move a BUSY Gear asks once more
 *                 first (press again within 8 s), and no rule moves one by itself.
 * API App.gearDock {can(), state() {open, floating, mode}, open(page?), close(),
 * toggle(), popOut(), canPop(), covering(), layout(), frame()}; bus 'geardock'
 * {open, mode}. can() is false where there is no bind (App.bind.off), in the
 * claude.ai viewer and in the Android / iOS apps (their MIDI bridge serves one page).
 */
(function () {
  'use strict';
  var App = window.App; if (!App || App.appId !== 'practice') return;
  var bind = App.bind || null;
  var SPLIT_MIN = 1280, PAGE_MIN = 900, DOCK_MIN = 380, DOCK_MAX = 1100, FULL_MAX = 700, OVER_W = 480;
  var GEAR_TAB = 'app.lastTab.gear'; // js/app.js SPACES.gear.tabKey: the page Gear starts on
  var STUCK = 'soundLAB Gear is open in its own window. Close that window to use it here.';
  var TIP = 'soundLAB Gear is docked here now. Its arrow button pops it out into its own window.';
  var ASK_OPEN = 'soundLAB Gear is playing in its own window. Bringing it here starts it again, so the playing stops. Press Gear once more to go ahead.';
  var ASK_POP = 'Popping out starts Gear again in the new window, so what is playing stops. Press the arrow once more to go ahead.';
  var SURE_MS = 8000; // a second press within this long moves a Gear that is playing
  var FLOAT_BOX = 'gear.float.box', FLOAT_WANT = 'gear.float.want', POP_MIN = { w: 480, h: 560 }, CASCADE = 32; // popOut(): where and how big
  var root = document.documentElement;
  var dock = null, frame = null, grip = null, shield = null, wait = null;
  var isOpen = false, mode = '', width = 0, taking = null, built = false;
  var popAt = 0, popT = 0, sure = { open: 0, pop: 0 };
  var sb = null, sbIn = null, sbClassic = null;

  var ss = {
    get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  };
  var said = '';
  function say(msg, ms) { said = msg; if (App.toast) App.toast(msg, ms || 6000); }
  // take a line back that is no longer true (only while it is the one showing): the question a
  // second press answered, and whatever the panel said last when it then opens or closes
  // ("docked here now" after a pop-out, "close that window" once Gear is here)
  function unsay(msg) { var t = document.getElementById('app-toast'); if (msg && t && !t.hidden && t.textContent === msg) t.hidden = true; }
  function unsayLast() { unsay(said); said = ''; }
  function reduced() { try { return !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }

  function can() {
    if (!bind || bind.off || window.SL_ARTIFACT) return false;
    var m = App.midi;
    // the Android app and the iOS wrapper speak MIDI through a bridge that serves the main page only
    if (m && m.platform && m.platform !== 'web') return false;
    return true;
  }
  // Gear WINDOWS (not this panel): [{id, canClose, float, visible, ...}]
  function floating() { return bind ? bind.list('gear').filter(function (p) { return p.top; }) : []; }
  function state() { return { open: isOpen, floating: !isOpen && floating().length > 0, mode: isOpen ? mode : '' }; }
  function covering() { return isOpen && mode === 'full'; }
  function canPop() {
    if (!isOpen || mode === 'full') return false;
    try { return !!window.matchMedia && window.matchMedia('(pointer: fine)').matches; } catch (e) { return false; }
  }
  function gearWin() { try { return frame && frame.contentWindow && frame.contentWindow.App ? frame.contentWindow : null; } catch (e) { return null; } }
  // room for the panel without covering the page whole? (not a phone: mode 'full')
  function roomy() { return (window.innerWidth || root.clientWidth || 0) > FULL_MAX; }
  // is the docked Gear in the middle of something? ('' or a word, bind.js busy)
  function dockedBusy() { var gw = gearWin(); try { return gw && gw.App.bind && gw.App.bind.busy ? gw.App.bind.busy() || '' : ''; } catch (e) { return ''; } }

  // ---- layout ----
  function defaultW(W) { return Math.round(Math.min(Math.max(440, W * 0.4), DOCK_MAX, W - PAGE_MIN)); }
  function splitW(W) {
    var f = +App.store.get('gear.dock.frac', 0) || 0;
    var w = f > 0.05 && f < 0.95 ? Math.round(W * f) : defaultW(W);
    return Math.max(DOCK_MIN, Math.min(W - PAGE_MIN, w));
  }
  function layout() {
    if (!built) return;
    var W = window.innerWidth || root.clientWidth || 0, m, w;
    if (W >= SPLIT_MIN) { m = 'split'; w = splitW(W); }
    else if (W > FULL_MAX) { m = 'over'; w = Math.min(OVER_W, W - 56); }
    else { m = 'full'; w = W; }
    mode = m; width = w;
    root.classList.toggle('gd-open', isOpen);
    root.classList.toggle('gd-split', isOpen && m === 'split');
    root.classList.toggle('gd-over', isOpen && m === 'over');
    root.classList.toggle('gd-full', isOpen && m === 'full');
    root.style.setProperty('--gd-w', (isOpen ? w : 0) + 'px');
    // under soundLAB's one top bar, above its bottom tab bar (phones)
    var tb = document.querySelector('.topbar'), bm = document.getElementById('tabbar-m'), top = 0, bot = 0;
    if (tb) top = Math.max(0, Math.round(tb.getBoundingClientRect().height));
    try { if (bm && getComputedStyle(bm).display !== 'none') bot = Math.round(bm.getBoundingClientRect().height); } catch (e) { bot = 0; }
    root.style.setProperty('--gd-top', top + 'px');
    root.style.setProperty('--gd-bot', bot + 'px');
    if (grip) {
      grip.hidden = m !== 'split';
      grip.setAttribute('aria-valuemin', String(DOCK_MIN));
      grip.setAttribute('aria-valuemax', String(Math.max(DOCK_MIN, W - PAGE_MIN)));
      grip.setAttribute('aria-valuenow', String(w));
    }
    // the panel's own pop-out button follows what is possible at this size
    var gw = gearWin();
    try { var pb = gw && gw.document.getElementById('gd-pop'); if (pb) pb.hidden = !canPop(); } catch (e) { /* the frame is loading */ }
    sbSync();
  }
  function setW(w, keep) {
    var W = window.innerWidth || 0;
    w = Math.max(DOCK_MIN, Math.min(W - PAGE_MIN, Math.round(w)));
    if (keep) App.store.set('gear.dock.frac', Math.round(w / W * 10000) / 10000);
    width = w;
    root.style.setProperty('--gd-w', w + 'px');
    if (grip) grip.setAttribute('aria-valuenow', String(w));
  }

  // ---- the page's scrollbar, at the divider ----
  // The window's own scrollbar sits at the window's right edge: beyond the Gear
  // panel, where it would read as Gear's. Beside the page (gd-split) it is hidden
  // (html.gd-sb-on) and a slim stand-in between the page and the panel scrolls
  // the page instead: a real scroller as tall as the page, in step with the
  // window both ways (the page itself still scrolls the window, as every module
  // expects). Only where scrollbars take room (not overlay ones, not --hide-scrollbars).
  function classic() {
    if (sbClassic != null) return sbClassic;
    var d = document.createElement('div');
    d.style.cssText = 'position:absolute;top:-999px;left:-999px;width:60px;height:60px;overflow:scroll;visibility:hidden';
    document.body.appendChild(d);
    sbClassic = d.offsetWidth - d.clientWidth > 0;
    document.body.removeChild(d);
    return sbClassic;
  }
  function sbSync() {
    if (!sb) return;
    var on = isOpen && mode === 'split' && classic();
    root.classList.toggle('gd-sb-on', on);
    sb.hidden = !on;
    if (!on) return;
    var vh = window.innerHeight || 0, ph = sb.clientHeight || 0;
    var docH = Math.max(root.scrollHeight || 0, document.body ? document.body.scrollHeight : 0);
    sb.classList.toggle('idle', docH <= vh + 1);
    sbIn.style.height = Math.max(ph, docH - vh + ph) + 'px';
    var y = window.pageYOffset || 0;
    if (Math.abs(sb.scrollTop - y) > 1) sb.scrollTop = y;
  }

  function build() {
    if (built) return;
    built = true;
    dock = document.createElement('aside');
    dock.id = 'gd-dock'; dock.className = 'gd-dock'; dock.hidden = true;
    dock.setAttribute('aria-label', 'soundLAB Gear');
    grip = document.createElement('div');
    grip.className = 'gd-grip'; grip.tabIndex = 0;
    grip.setAttribute('role', 'separator'); grip.setAttribute('aria-orientation', 'vertical');
    grip.setAttribute('aria-label', 'Resize the Gear panel'); grip.title = 'Drag to resize. Double-click for the standard size.';
    wait = document.createElement('div');
    wait.className = 'gd-wait'; wait.innerHTML = '<span class="gd-wait-tag">Gear</span><span>Opening soundLAB Gear…</span>';
    shield = document.createElement('div');
    shield.className = 'gd-shield'; shield.hidden = true;
    dock.appendChild(grip); dock.appendChild(wait); dock.appendChild(shield);
    document.body.appendChild(dock);
    sb = document.createElement('div');
    sb.className = 'gd-sb'; sb.hidden = true; sb.setAttribute('aria-hidden', 'true'); sb.tabIndex = -1;
    sbIn = document.createElement('div');
    sb.appendChild(sbIn);
    document.body.appendChild(sb);
    sb.addEventListener('scroll', function () {
      var y = sb.scrollTop;
      if (!sb.hidden && Math.abs((window.pageYOffset || 0) - y) > 1) window.scrollTo(0, y);
    }, { passive: true });
    window.addEventListener('scroll', function () {
      if (sb.hidden) return;
      var y = window.pageYOffset || 0;
      if (Math.abs(sb.scrollTop - y) > 1) sb.scrollTop = y;
    }, { passive: true });

    // the divider: drag (the shield keeps the pointer out of the frame), arrows, double-click
    var drag = null, raf = 0, lastX = 0;
    function move() { raf = 0; if (drag) setW((window.innerWidth || 0) - lastX - drag.off, false); }
    grip.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      drag = { id: e.pointerId, off: (window.innerWidth || 0) - e.clientX - width };
      lastX = e.clientX;
      shield.hidden = false; root.classList.add('gd-drag');
      try { grip.setPointerCapture(e.pointerId); } catch (x) { /* synthetic events */ }
      e.preventDefault();
    });
    grip.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      lastX = e.clientX;
      if (!raf) raf = requestAnimationFrame(move);
    });
    function drop(e) {
      if (!drag || (e && e.pointerId != null && e.pointerId !== drag.id)) return;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (e && e.type === 'pointerup') setW((window.innerWidth || 0) - e.clientX - drag.off, true);
      else setW(width, true);
      drag = null;
      shield.hidden = true; root.classList.remove('gd-drag');
    }
    grip.addEventListener('pointerup', drop);
    grip.addEventListener('pointercancel', drop);
    grip.addEventListener('lostpointercapture', function () { if (drag) drop(null); });
    grip.addEventListener('dblclick', function () { App.store.set('gear.dock.frac', 0); layout(); });
    grip.addEventListener('keydown', function (e) {
      var W = window.innerWidth || 0, w = null;
      if (e.key === 'ArrowLeft') w = width + 24; else if (e.key === 'ArrowRight') w = width - 24;
      else if (e.key === 'Home') w = W - PAGE_MIN; else if (e.key === 'End') w = DOCK_MIN;
      if (w == null) return;
      e.preventDefault(); setW(w, true);
    });

    window.addEventListener('resize', layout);
    // the bar's height changes with the page (its row of page buttons comes and goes)
    var tb = document.querySelector('.topbar'), bm = document.getElementById('tabbar-m');
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function () { if (isOpen) layout(); });
      if (tb) ro.observe(tb);
      if (bm) ro.observe(bm);
      // the page grew or shrank (another page, a card opened): the stand-in scrollbar follows
      new ResizeObserver(function () { if (isOpen) sbSync(); }).observe(document.body);
    }
  }

  // ---- open / close ----
  function paint() { if (App.paintNav) App.paintNav(); }
  function announce() { if (App.emit) App.emit('geardock', { open: isOpen, mode: isOpen ? mode : '' }); }
  function openNow() {
    if (!can()) return false;
    build();
    if (frame) return true;
    unsayLast();
    var f = document.createElement('iframe');
    f.id = 'gd-frame'; f.className = 'gd-frame'; f.title = 'soundLAB Gear';
    // a frame gets MIDI (the synth, the Helix), the input meter and full screen only when it is allowed to
    f.setAttribute('allow', 'midi; microphone; autoplay; fullscreen; clipboard-write; screen-wake-lock');
    wait.hidden = false;
    f.addEventListener('load', function () { if (frame === f) { wait.hidden = true; f.classList.add('ready'); layout(); } });
    f.src = App.appUrl('gear');
    dock.insertBefore(f, shield);
    frame = f; isOpen = true;
    ss.set('sl.gd.open', '1');
    dock.hidden = false;
    layout();
    dock.classList.remove('in');
    if (reduced()) dock.classList.add('in');
    else requestAnimationFrame(function () { requestAnimationFrame(function () { if (isOpen) dock.classList.add('in'); }); });
    setTimeout(function () { if (isOpen) dock.classList.add('in'); }, 120); // a hidden window draws no frames
    paint(); announce();
    return true;
  }
  function go(page) {
    var gw = gearWin();
    try { if (gw && page) gw.App.switchTo(page); } catch (e) { /* the frame is loading: it starts on the stored page */ }
  }
  // Gear here, at that page (a Gear page asked for in soundLAB, "Play on synth", the Gear button)
  function open(page) {
    if (!can()) return false;
    if (page) App.store.set(GEAR_TAB, page);
    if (isOpen) { go(page); return true; }
    var fl = floating();
    if (fl.length) {
      if (fl.some(function (p) { return !p.canClose; })) { say(STUCK); return false; } // a window that cannot close itself stays the one Gear
      // bringing it here starts Gear again: with something playing there, a second press says go
      if (fl.some(function (p) { return !!p.busy; }) && Date.now() - sure.open > SURE_MS) {
        sure.open = Date.now();
        say(ASK_OPEN, SURE_MS);
        return false;
      }
      sure.open = 0; unsay(ASK_OPEN); // pressed once more: the question is answered
      pull(fl.filter(function (p) { return !p.busy; })[0] || fl[0], true);
      return true;
    }
    return openNow();
  }
  function close() {
    if (!isOpen) return;
    var gw = gearWin();
    try { if (gw && gw.App.bind) gw.App.bind.leave(); } catch (e) { /* the frame never loaded */ }
    isOpen = false;
    popAt = 0; clearTimeout(popT);
    unsayLast();
    ss.set('sl.gd.open', null);
    var f = frame; frame = null;
    if (f && f.parentNode) f.parentNode.removeChild(f);
    dock.classList.remove('in');
    dock.hidden = true;
    layout();
    paint(); announce();
  }
  function toggle() { if (isOpen) close(); else open(); }

  // ---- pop out: Gear leaves into its own window ----
  // The window is opened with noopener: it gets its own process (its timers and its
  // drawing never share a thread with soundLAB's page) and tells nothing back to
  // window.open. So the panel stays until the new window's first hello (consider());
  // no hello within 5 s = the browser blocked it, and nothing was lost.
  // 2.8.3: the window it opens is a FULL window (the owner: "a full window size capable
  // pop out, not a sidebar"). Until 2.8.2 it opened at the panel's place and size, so it
  // looked like the sidebar with a title bar on it. Now: where the last popped-out Gear
  // window was left, at its size (gear.float.box: js/bind.js keeps it while such a window
  // is open), else over soundLAB's own window, CASCADE px in from its corner and that much
  // smaller, the way a new window cascades: soundLAB's corner stays in sight (a window
  // covered completely counts as hidden on Windows, and soundLAB stops its metronome and
  // runners when hidden). It is an ordinary window: the system's buttons resize it,
  // maximize it, and the browser keeps it on a screen.
  // THE BOX = the WINDOW: its corner (screenX / screenY) and its outer size (outerWidth /
  // outerHeight), the units window.moveTo / resizeTo use. window.open's width / height mean
  // the page's size in the spec, but Chromium sizes the window from them its own way per
  // kind of window (measured 2026-12-21 on Linux: an app's pop-up asked 1200 x 700 got a
  // 1200 x 700 WINDOW, a tab's pop-up a 1200 x 734 one with a 643 px page). So the box is
  // also left in gear.float.want, and the new window moves and resizes itself to it once if
  // it came out another size (js/bind.js): no window grows or shrinks pop out after pop out.
  function popBox() {
    var b = App.store.get(FLOAT_BOX, null);
    if (!sane(b)) b = { x: (window.screenX || 0) + CASCADE, y: (window.screenY || 0) + CASCADE, w: (window.outerWidth || window.innerWidth || 0) - CASCADE, h: (window.outerHeight || window.innerHeight || 0) - CASCADE };
    return { x: Math.round(b.x), y: Math.round(b.y), w: Math.max(POP_MIN.w, Math.round(b.w)), h: Math.max(POP_MIN.h, Math.round(b.h)) };
  }
  function sane(b) {
    var n = function (v) { return typeof v === 'number' && isFinite(v); };
    // a minimized window's corner reads -32000 on Windows: never open one there
    return !!b && n(b.x) && n(b.y) && n(b.w) && n(b.h) && b.x > -20000 && b.y > -20000 && b.w >= 200 && b.h >= 200;
  }
  function popOut() {
    if (!isOpen) return false;
    if (dockedBusy() && Date.now() - sure.pop > SURE_MS) {
      sure.pop = Date.now();
      say(ASK_POP, SURE_MS);
      return false;
    }
    sure.pop = 0; unsay(ASK_POP);
    var b = popBox();
    App.store.set(FLOAT_WANT, { x: b.x, y: b.y, w: b.w, h: b.h, t: Date.now() });
    try { window.open(App.appUrl('gear') + '#float', '_blank', 'popup=yes,noopener,width=' + b.w + ',height=' + b.h + ',left=' + b.x + ',top=' + b.y); } catch (e) { /* blocked: the timer below says so */ }
    popAt = Date.now();
    clearTimeout(popT);
    popT = setTimeout(function () { if (isOpen && popAt) say('The browser blocked the new window. Allow pop-ups for soundLAB, then press the arrow again.', 8000); }, 5000);
    return true;
  }

  // ---- a Gear window becomes this panel ----
  function pull(p, loud) {
    if (taking || !p) return;
    if (!p.canClose) { if (loud) say(STUCK); return; }
    taking = { id: p.id, loud: !!loud, t: setTimeout(function () { var k = taking; taking = null; if (k && k.loud) say(STUCK); paint(); }, 3000) };
    bind.send('take', { to: p.id, auto: !loud });
  }
  function taken(ok) {
    var k = taking; if (!k) return;
    clearTimeout(k.t); taking = null;
    if (!ok) { if (k.loud) say(STUCK); paint(); return; }
    if (!openNow()) return;
    // the Gear window that held the keyboard is gone: this window takes over, where the browser allows
    try { window.focus(); } catch (e) { /* the browser decides */ }
    if (!k.loud) {
      // Gear was started from its own icon and landed here: say so the first few times
      var n = +App.store.get('gear.dock.told', 0) || 0;
      if (n < 3) { App.store.set('gear.dock.told', n + 1); say(TIP, 7000); }
    }
  }
  // both open = bound. A Gear WINDOW soundLAB learns of (it just started, or soundLAB did):
  //   the panel is open already -> one Gear: the window closes if it can and is idle, else the
  //                                panel does (the window popOut() just opened: the panel goes);
  //   the panel is closed       -> a window that may close itself moves in. Never one that was
  //                                popped out or is busy, never while soundLAB is out of sight,
  //                                never on a phone, never while another Gear window has to stay.
  function consider(p) {
    if (!p || p.role !== 'gear' || !p.top || !can()) return;
    if (isOpen) {
      if (p.float && popAt && Date.now() - popAt < 30000) { popAt = 0; clearTimeout(popT); close(); return; } // the pop-out arrived
      if (p.canClose && !p.busy) bind.send('take', { to: p.id, auto: true });
      else giveWay(p);
      return;
    }
    if (p.float || p.busy || !p.canClose || taking || document.hidden || !roomy() || !bind.leader()) return;
    if (floating().some(function (q) { return q.id !== p.id && (q.busy || !q.canClose); })) return;
    pull(p, false);
  }
  // One Gear, and that WINDOW stays (it is playing, or the browser will not let it close): the
  // panel gives way. Unless the panel is the one playing: then both stay (never stop the music
  // by itself) and a line says so, once per window.
  var both = {};
  function giveWay(p) {
    if (!isOpen || !p) return;
    if (dockedBusy()) {
      if (!both[p.id]) { both[p.id] = 1; say('soundLAB Gear is open in its own window too. The panel here is playing, so it stays. Close one of the two when you can.', 8000); }
      return;
    }
    close();
    say(p.busy ? 'soundLAB Gear is playing in its own window, so the panel here closed.' : 'soundLAB Gear opened in its own window, so the panel here closed.');
  }
  // soundLAB comes back on screen (restored, its tab picked) while a Gear window is open
  function onShow() {
    if (document.hidden || isOpen || taking || !can()) return;
    var fl = floating();
    if (fl.length) consider(fl.filter(function (p) { return p.canClose && !p.float && !p.busy; })[0]);
  }

  App.gearDock = {
    can: can, state: state, open: open, close: close, toggle: toggle, popOut: popOut, canPop: canPop, covering: covering, layout: layout,
    frame: function () { return frame; },
    _t: function () { return { open: isOpen, mode: mode, width: width, taking: taking ? taking.id : null, floating: floating().map(function (p) { return p.id; }) }; }
  };
  if (!bind || bind.off) return;

  bind.on('new', function (p) { consider(p); });
  bind.on('gone', function (p) { if (p) delete both[p.id]; if (taking && p && taking.id === p.id) taken(true); });
  bind.on('stuck', function (m, p) {
    if (taking && m && taking.id === m.from) { taken(false); return; }
    // the panel asked a window to close (one Gear) and it stays: it started playing meanwhile
    if (isOpen && p && p.role === 'gear' && p.top) giveWay(p);
  });
  bind.on('dockme', function (m, p) {
    if (!bind.leader() || !can()) return;
    try { window.focus(); } catch (e) { /* the browser decides */ }
    if (isOpen) return;
    pull(p, true);
  });
  // the Gear button shows whether Gear is here, out in its own window, or closed
  if (App.on) App.on('bind', function () { paint(); });
  // (a moment later: the other windows' own "on screen" news decides who answers, leader())
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(onShow, 200); });

  function start() {
    // a reload keeps the panel (this tab's session); a fresh soundLAB starts without it.
    // Gear windows that answered before this point get the same look as later ones (one Gear).
    if (ss.get('sl.gd.open') !== '1' || !can()) return;
    openNow();
    floating().forEach(function (p) { if (isOpen) consider(p); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
