// WEB MIDI FOR THE iPAD APP. WebKit has no Web MIDI; this file, put into the page before any
// of soundLAB's own scripts, gives it a standard navigator.requestMIDIAccess on top of CoreMIDI
// (Sources/MIDIBridge.swift). soundLAB then runs the SAME code as in Chrome: every port by its
// own id, the LUMI painter, the synth found by asking, the MIDI clock. That is why the page is
// NOT told to use its older one-output bridge (js/midi.js iosMidi wants a handler named "midi";
// this one is named "coremidi").
//   page -> app   coremidi.postMessage({cmd:'start'} | {cmd:'send', id, data:[bytes], delay: ms}
//                 | {cmd:'clear', id} | {cmd:'bluetooth'})
//   app -> page   __slMIDI.ports({inputs:[{id, name, maker}], outputs:[...]})
//                 __slMIDI.data(id, [bytes], ageMs)
// Suite: tests/ios-webmidi.test.js.
(function () {
  'use strict';
  var h = window.webkit && window.webkit.messageHandlers;
  if (!h || !h.coremidi || window.__slMIDI) return;
  function post(m) { h.coremidi.postMessage(m); }

  // ---- a stream of bytes -> whole messages. CoreMIDI hands over packets: several messages in
  // one, or a long SysEx in pieces. Web MIDI promises one whole message per event.
  function need(s) { return s < 0xC0 || (s >= 0xE0 && s < 0xF0) || s === 0xF2 ? 2 : s < 0xE0 || s === 0xF1 || s === 0xF3 ? 1 : 0; }
  function assembler(out) {
    var syx = null, msg = null, want = 0, running = 0;
    return function (bytes) {
      for (var i = 0; i < bytes.length; i++) {
        var b = bytes[i];
        if (b >= 0xF8) { out([b]); continue; }              // clock and friends: even inside a SysEx
        if (b === 0xF7) { if (syx) { syx.push(b); out(syx); } syx = msg = null; continue; }
        if (b >= 0x80) {
          syx = msg = null; running = b < 0xF0 ? b : 0;
          if (b === 0xF0) { syx = [b]; continue; }
          want = need(b);
          if (!want) out([b]); else msg = [b];
          continue;
        }
        if (syx) { syx.push(b); continue; }
        if (!msg) { if (!running) continue; msg = [running]; want = need(running); }
        msg.push(b);
        if (msg.length > want) { out(msg); msg = null; }
      }
    };
  }

  function target(o) {                                      // EventTarget + on<type>
    var ls = {};
    o.addEventListener = function (t, f) { if (f) { (ls[t] = ls[t] || []).indexOf(f) < 0 && ls[t].push(f); } };
    o.removeEventListener = function (t, f) { ls[t] = (ls[t] || []).filter(function (x) { return x !== f; }); };
    o.dispatchEvent = function (e) {
      var all = (ls[e.type] || []).slice();
      if (typeof o['on' + e.type] === 'function') all.unshift(o['on' + e.type]);
      all.forEach(function (f) { try { (f.handleEvent || f).call(f.handleEvent ? f : o, e); } catch (x) { setTimeout(function () { throw x; }); } });
      return true;
    };
    return o;
  }

  var access = null, waiting = [], inputs = new Map(), outputs = new Map(), started = false;
  function port(kind, p) {
    var o = target({ id: String(p.id), name: p.name || 'MIDI device', manufacturer: p.maker || '', version: '',
      type: kind, state: 'connected', connection: 'open', onstatechange: null });
    o.open = o.close = function () { return Promise.resolve(o); };
    if (kind === 'input') {
      o.onmidimessage = null;
      o.__at = 0;
      o.__feed = assembler(function (m) { o.dispatchEvent({ type: 'midimessage', data: new Uint8Array(m), timeStamp: o.__at, target: o, currentTarget: o }); });
    } else {
      o.send = function (data, at) {
        var b = Array.from(data);
        if (!b.length || b[0] < 0x80) throw new TypeError('not a MIDI message');
        for (var i = 0; i < b.length; i++) if (!(b[i] >= 0 && b[i] <= 255)) throw new TypeError('not a byte');
        if (o.state !== 'connected') throw new DOMException('This port is not connected.', 'InvalidStateError');
        post({ cmd: 'send', id: o.id, data: b, delay: at > 0 ? Math.max(0, at - performance.now()) : 0 });
      };
      o.clear = function () { post({ cmd: 'clear', id: o.id }); };
    }
    return o;
  }
  // a port that is still there keeps its object (and its listener); one that left says so
  function sync(kind, map, list) {
    var changed = [], seen = {};
    (list || []).forEach(function (p) {
      var id = String(p.id), old = map.get(id);
      seen[id] = true;
      if (old && old.name === (p.name || 'MIDI device')) return;
      if (old) { old.state = 'disconnected'; old.connection = 'closed'; }
      var o = port(kind, p); map.set(id, o); changed.push(o);
    });
    Array.from(map.keys()).forEach(function (id) {
      if (seen[id]) return;
      var o = map.get(id); o.state = 'disconnected'; o.connection = 'closed'; map.delete(id); changed.push(o);
    });
    return changed;
  }

  window.__slMIDI = {
    ports: function (p) {
      var first = !access, changed = sync('input', inputs, p.inputs).concat(sync('output', outputs, p.outputs));
      if (first) {
        access = target({ inputs: inputs, outputs: outputs, sysexEnabled: true, onstatechange: null });
        waiting.splice(0).forEach(function (r) { r(access); });
        return;
      }
      changed.forEach(function (o) {
        o.dispatchEvent({ type: 'statechange', port: o, target: o });
        access.dispatchEvent({ type: 'statechange', port: o, target: access });
      });
    },
    data: function (id, bytes, age) {
      var o = inputs.get(String(id));
      if (!o) return;
      o.__at = performance.now() - (age > 0 ? age : 0);
      o.__feed(bytes);
    }
  };
  Object.defineProperty(navigator, 'requestMIDIAccess', {
    configurable: true, writable: true,
    value: function () {
      if (access) return Promise.resolve(access);
      return new Promise(function (r) { waiting.push(r); if (!started) { started = true; post({ cmd: 'start' }); } });
    }
  });

  // what the page may ask of the app around it
  window.SoundLabShell = { platform: 'ipad', bluetooth: function () { post({ cmd: 'bluetooth' }); } };
  window.GuitarLabHost = {
    setKeepScreenOn: function (on) { if (h.wake) h.wake.postMessage(!!on); },
    canPickFiles: function () { return true; }
  };
})();
