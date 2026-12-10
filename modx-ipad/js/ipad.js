/* MODX Controller - iPad layer.
 * Loaded AFTER app.js. Changes nothing in the shared modules; it only:
 *   1. finds the MODX when the iPad names its ports differently from Windows
 *      ("MODX Port1" style instead of "MODX-1"), using the device module's own
 *      setOverride() so the normal connect code does the rest;
 *   2. rewrites the status words for the iPad (no FL Studio, no Windows);
 *   3. adds a small touch keyboard so a sound can be heard from the iPad;
 *   4. draws the hookup picture.
 * Port naming on iPad is UNVERIFIED until the first iPad test.
 */
(function () {
  'use strict';
  var MC = window.MC;
  if (!MC || !MC.device) return;

  // ---------- 1. iPad port names ----------
  var MODX_RE = /modx|montage/i;
  function portNumber(name) {
    var m = /(\d+)\s*\)?\s*$/.exec(name || '');
    return m ? parseInt(m[1], 10) : 1;
  }
  function modxPorts(kind) {
    return MC.device.listPorts(kind)
      .filter(function (p) { return p.state === 'connected' && MODX_RE.test(p.name || ''); })
      .sort(function (a, b) { return portNumber(a.name) - portNumber(b.name); });
  }
  var tried = {};
  function findOnIpad(s) {
    if (s.status !== 'notfound') return;
    var ins = modxPorts('input'), outs = modxPorts('output');
    if (!ins.length || !outs.length) return;
    var key = ins.map(function (p) { return p.name; }).join('|') + '>' + outs.map(function (p) { return p.name; }).join('|');
    if (tried[key]) return;
    tried[key] = true;
    var thru = ins.filter(function (p) { return portNumber(p.name) === 3; })[0];
    if (thru) MC.device.setOverride('thruIn', thru.name);
    MC.device.setOverride('controlOut', outs[0].name);
    MC.device.setOverride('controlIn', ins[0].name);
  }

  // ---------- 2. iPad words ----------
  var IPAD_TEXT = {
    idle: ['Not connected yet', 'Turn on the MODX, plug its USB cable into the iPad, then tap "Connect to my MODX".'],
    unsupported: ['This browser cannot talk to the MODX',
      'Safari and Chrome on iPad have no MIDI. Open this page in the free app "MIDIWeb Browser" instead (see the picture below).'],
    asking: ['Asking for permission', 'If a box asks to use MIDI devices, tap Allow.'],
    denied: ['MIDI permission was blocked', 'In MIDIWeb Browser, allow MIDI for this page, reload it, then tap Try again.'],
    notfound: ['MODX not found - check the USB cable and turn it on',
      'The MODX must be on and plugged into the iPad. The page notices by itself. You can also tap Try again.'],
    busy: ['Another app is using the MODX',
      'Close other music apps on the iPad (swipe them away), then tap Try again.'],
    noanswer: ['The MODX is plugged in but did not answer',
      'On the MODX, check that MIDI I/O is set to USB (see "Before you start" below). Then tap Try again.']
  };
  function iPadWords(s) {
    var t = IPAD_TEXT[s.status];
    if (t) {
      MC.$('#status-head').textContent = t[0];
      MC.$('#status-body').textContent = t[1];
    }
    ['#status-head', '#status-body', '#mode-line', '#mode-reason'].forEach(function (sel) {
      var el = MC.$(sel);
      if (el && /computer/.test(el.textContent)) el.textContent = el.textContent.replace(/the computer/g, 'the iPad').replace(/this computer/g, 'this iPad').replace(/computer/g, 'iPad');
    });
    var keys = MC.$('#ipad-keys');
    if (keys) keys.classList.toggle('is-off', !MC.device.isConnected());
  }

  // ---------- 3. touch keyboard ----------
  var NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var BLACK = { 1: 1, 3: 1, 6: 1, 8: 1, 10: 1 };
  var base = Math.min(84, Math.max(24, MC.store.get('ipadKeysBase', 60))); // Yamaha C3 = 60
  var held = {};

  function channel() {
    var sel = MC.$('#sound-channel');
    var c = sel ? parseInt(sel.value, 10) : 1;
    return (c >= 1 && c <= 16 ? c : 1) - 1;
  }
  function noteOn(n) {
    if (held[n] !== undefined) return;
    held[n] = channel();
    MC.device.send([0x90 | held[n], n, 100], { source: 'ipad-keys' });
  }
  function noteOff(n) {
    if (held[n] === undefined) return;
    MC.device.send([0x80 | held[n], n, 0], { source: 'ipad-keys' });
    delete held[n];
  }
  function allOff() { Object.keys(held).forEach(function (n) { noteOff(+n); }); }

  function octaveName(n) { return NAMES[n % 12] + (Math.floor(n / 12) - 2); } // Yamaha naming: 60 = C3

  function drawKeys() {
    var wrap = MC.$('#ipad-keybed');
    if (!wrap) return;
    allOff();
    wrap.textContent = '';
    var whites = 0;
    for (var n = base; n <= base + 24; n++) if (!BLACK[n % 12]) whites++;
    var w = 100 / whites, x = 0;
    for (var m = base; m <= base + 24; m++) {
      var black = !!BLACK[m % 12];
      var k = MC.el('button', { type: 'button', class: 'ik ' + (black ? 'ik-b' : 'ik-w'), 'data-note': String(m), 'aria-label': 'Play ' + octaveName(m) });
      if (black) { k.style.left = (x - w * 0.32) + '%'; k.style.width = (w * 0.64) + '%'; }
      else { k.style.left = x + '%'; k.style.width = w + '%'; x += w; if (m % 12 === 0) k.appendChild(MC.el('span', { class: 'ik-label' }, octaveName(m))); }
      wrap.appendChild(k);
    }
    MC.$('#ipad-oct-label').textContent = octaveName(base) + ' to ' + octaveName(base + 24);
  }

  function keyFrom(e) {
    var el = document.elementFromPoint(e.clientX, e.clientY);
    return el && el.closest ? el.closest('.ik') : null;
  }
  var pointers = {};
  function press(id, k) {
    var prev = pointers[id];
    if (prev === k) return;
    if (prev) { prev.classList.remove('down'); noteOff(+prev.dataset.note); }
    pointers[id] = k || null;
    if (k) { k.classList.add('down'); noteOn(+k.dataset.note); }
  }
  function release(id) { press(id, null); delete pointers[id]; }

  function buildKeys() {
    var host = MC.$('#ipad-keys');
    if (!host) return;
    var bed = MC.$('#ipad-keybed');
    bed.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (!MC.device.isConnected()) { MC.$('#ipad-keys-note').textContent = 'Connect to the MODX first (big blue button at the top).'; return; }
      MC.$('#ipad-keys-note').textContent = '';
      try { bed.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      press(e.pointerId, keyFrom(e));
    });
    bed.addEventListener('pointermove', function (e) { if (e.pointerId in pointers) press(e.pointerId, keyFrom(e)); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (t) {
      bed.addEventListener(t, function (e) { if (e.pointerId in pointers) release(e.pointerId); });
    });
    bed.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    MC.$('#ipad-oct-down').addEventListener('click', function () { if (base > 24) { base -= 12; MC.store.set('ipadKeysBase', base); drawKeys(); } });
    MC.$('#ipad-oct-up').addEventListener('click', function () { if (base < 84) { base += 12; MC.store.set('ipadKeysBase', base); drawKeys(); } });
    document.addEventListener('visibilitychange', function () { if (document.hidden) allOff(); });
    window.addEventListener('pagehide', allOff);
    MC.bus.on('view-change', function (name) { allOff(); document.body.classList.toggle('ipad-monitor', name === 'monitor'); });
    drawKeys();
  }

  MC.ipad = { findOnIpad: findOnIpad, allOff: allOff, held: function () { return Object.assign({}, held); } };

  // app.js starts on DOMContentLoaded; start after it so these words win.
  function start() {
    MC.bus.on('device-status', function (s) { findOnIpad(s); iPadWords(s); });
    buildKeys();
    var s = MC.device.getState();
    iPadWords(MC.device.supported() ? s : Object.assign(s, { status: 'unsupported' }));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
