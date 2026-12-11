/* MODX Controller - shared helpers.
 * Everything lives on window.MC (one global) so each module file stays small.
 * Classic script (no ES modules) because ES modules do not load from file://.
 */
(function () {
  'use strict';

  var MC = (window.MC = window.MC || {});
  MC.VERSION = '0.1.0';

  // ---- URL flags (for testing without hardware) -------------------------
  // ?nomidi=1      pretend this browser has no Web MIDI (tests the friendly message)
  // ?autoconnect=1 press "Connect" automatically on load
  // ?full=1        open with "Show all controls" on
  var params = new URLSearchParams(window.location.search);
  MC.flags = {
    full: params.get('full') === '1',
    view: params.get('view') || 'home',   // ?view=sounds or ?view=monitor opens that screen
    nomidi: params.get('nomidi') === '1',
    autoconnect: params.get('autoconnect') === '1'
  };

  // ---- DOM helpers ------------------------------------------------------
  MC.$ = function (sel, root) { return (root || document).querySelector(sel); };
  MC.$$ = function (sel, root) { return Array.from((root || document).querySelectorAll(sel)); };
  MC.el = function (tag, attrs, text) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'dataset') Object.assign(e.dataset, attrs[k]);
      else e.setAttribute(k, attrs[k]);
    });
    if (text != null) e.textContent = text;
    return e;
  };

  // ---- localStorage (always wrapped: storage can be blocked or full) ----
  var PREFIX = 'modxc.';
  MC.store = {
    get: function (key, fallback) {
      try {
        var v = window.localStorage.getItem(PREFIX + key);
        return v == null ? fallback : JSON.parse(v);
      } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { window.localStorage.setItem(PREFIX + key, JSON.stringify(value)); return true; }
      catch (e) { return false; }
    }
  };

  // ---- Tiny event bus ---------------------------------------------------
  // Events: 'device-status', 'device-ports', 'midi-in', 'midi-out', 'mode-change', 'view-change'
  var handlers = {};
  MC.bus = {
    on: function (name, fn) { (handlers[name] = handlers[name] || []).push(fn); },
    emit: function (name, data) {
      (handlers[name] || []).forEach(function (fn) {
        try { fn(data); } catch (e) { MC.reportError(e, 'while handling ' + name); }
      });
    }
  };

  // ---- Access to the shared MIDI library (app/lib/midi-core.js) ---------
  MC.core = function () { return window.MODXCore || null; };

  function hex2(b) { return (b & 0xff).toString(16).toUpperCase().padStart(2, '0'); }

  MC.hex = function (bytes) {
    var c = MC.core();
    if (c && typeof c.toHex === 'function') {
      try { return c.toHex(bytes); } catch (e) { /* fall through */ }
    }
    return Array.from(bytes, hex2).join(' ');
  };

  // Yamaha naming: middle C (60) = C3. Used only if midi-core.js is missing.
  var NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  MC.noteName = function (n) {
    var c = MC.core();
    if (c && typeof c.noteName === 'function') {
      try { return c.noteName(n); } catch (e) { /* fall through */ }
    }
    return NOTE_NAMES[n % 12] + (Math.floor(n / 12) - 2);
  };

  // Message family, shared by Monitor filters and Bridge toggles.
  MC.kindOf = function (d) {
    var s = d[0];
    if (s === 0xF0) return 'sysex';
    if (s === 0xF8) return 'clock';
    if (s === 0xFA || s === 0xFB || s === 0xFC) return 'transport';
    if (s === 0xFE) return 'sense';
    if (s >= 0xF0) return 'system';
    var t = s & 0xF0;
    if (t === 0x80 || t === 0x90) return 'note';
    if (t === 0xB0) return (d[1] === 0 || d[1] === 32) ? 'bank' : 'cc';
    if (t === 0xC0) return 'pc';
    if (t === 0xE0) return 'bend';
    if (t === 0xA0 || t === 0xD0) return 'pressure';
    return 'other';
  };

  // Exact description from midi-core.js (shown in "Show all controls" mode).
  MC.describe = function (bytes) {
    var c = MC.core();
    if (c && typeof c.describeMidi === 'function') {
      try { return c.describeMidi(bytes); } catch (e) { /* fall through */ }
    }
    return MC.friendly(bytes);
  };

  // Beginner wording (shown in Simple mode). No jargon where we can avoid it.
  MC.friendly = function (bytes) {
    var d = bytes, ch = (d[0] & 0x0F) + 1;
    switch (MC.kindOf(d)) {
      case 'note':
        if ((d[0] & 0xF0) === 0x90 && d[2] > 0) return 'Key ' + MC.noteName(d[1]) + ' pressed (strength ' + d[2] + '), channel ' + ch;
        return 'Key ' + MC.noteName(d[1]) + ' released, channel ' + ch;
      case 'bank': return 'Choose sound bank, part ' + (d[1] === 0 ? '1' : '2') + ' of 2 (' + d[2] + '), channel ' + ch;
      case 'cc':
        if (d[1] === 1) return 'Mod wheel moved to ' + d[2] + ', channel ' + ch;
        if (d[1] === 7) return 'Volume set to ' + d[2] + ', channel ' + ch;
        if (d[1] === 11) return 'Expression pedal at ' + d[2] + ', channel ' + ch;
        if (d[1] === 64) return 'Sustain pedal ' + (d[2] >= 64 ? 'down' : 'up') + ', channel ' + ch;
        return 'Knob or pedal number ' + d[1] + ' moved to ' + d[2] + ', channel ' + ch;
      case 'pc': return 'Change to sound #' + (d[1] + 1) + ', channel ' + ch;
      case 'bend': return 'Pitch wheel moved, channel ' + ch;
      case 'pressure': return 'Key pressed harder (aftertouch), channel ' + ch;
      case 'sysex':
        if (d[1] === 0x7E && d[3] === 0x06 && d[4] === 0x01) return 'Asking "who are you?" (identity request)';
        if (d[1] === 0x7E && d[3] === 0x06 && d[4] === 0x02) return 'Answer: "I am a ' + (d[5] === 0x43 ? 'Yamaha' : 'MIDI') + ' instrument" (identity reply)';
        return 'Settings data message (SysEx), ' + d.length + ' bytes';
      case 'transport': return d[0] === 0xFA ? 'Start' : d[0] === 0xFB ? 'Continue' : 'Stop';
      default: return 'MIDI message';
    }
  };

  MC.timeText = function (date) {
    var d = date || new Date();
    return d.toTimeString().slice(0, 8) + '.' + String(d.getMilliseconds()).padStart(3, '0');
  };

  // ---- Clipboard (with a fallback for file:// edge cases) ---------------
  MC.copyText = function (text) {
    function fallback() {
      try {
        var ta = MC.el('textarea');
        ta.value = text;
        ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (e) { return false; }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, fallback);
    }
    return Promise.resolve(fallback());
  };

  // ---- Friendly error panel (instead of a silent crash) -----------------
  MC.errors = [];
  MC.reportError = function (err, context) {
    var msg = (err && (err.stack || err.message)) || String(err);
    var line = MC.timeText() + ' ' + (context ? '[' + context + '] ' : '') + msg;
    MC.errors.push(line);
    if (window.console) console.error(line);
    var panel = document.getElementById('error-panel');
    var pre = document.getElementById('error-text');
    if (panel && pre) {
      pre.textContent = MC.errors.slice(-10).join('\n\n');
      panel.hidden = false;
    }
  };
  window.addEventListener('error', function (e) {
    MC.reportError(e.error || e.message, 'page error');
  });
  window.addEventListener('unhandledrejection', function (e) {
    MC.reportError(e.reason, 'unfinished task');
  });
  (window.__earlyErrors || []).forEach(function (m) { MC.reportError(m, 'while loading'); });
})();
