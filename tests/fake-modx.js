/* A MADE-UP MODX for the suites (3.1). Pure: require() in Node, or addInitScript in a page (window.FakeModx).
 * It behaves like the measured one (MODX8+, 12-31): it answers "who are you?" only in the F0 7E 00 form, answers a
 * question about ONE setting (F0 43 30 7F 1C 07 a a a F7) with that setting, takes changes, Scenes (CC 92), the
 * Super Knob (CC 95) and bank + program, and says nothing about a change that came in over MIDI.
 *   const m = FakeModx.create({ names: ['CFX + FM EP', ...] });
 *   m.take(bytes) -> [answers]                what it sends back (the caller adds the delay)
 *   m.val(key), m.put(key, v)                 look inside / change it silently
 *   m.pick(no) / m.turn(key, v) / m.scene(n)  something done on the MODX itself -> the bytes it sends out
 *   m.log                                     every change it took: ['31 00 50=54', 'LOAD 1896 into 4', 'SCENE 3', ...]
 * opts.deaf = true: it answers nothing. opts.keeps = [keys]: it does not take changes there. opts.fm = [Parts from 0]
 * whose waves do not answer (FM, drums). opts.single = true: a sound for one Part is ignored (I/O Mode Single).
 */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.FakeModx = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var IDENTITY = [0xF0, 0x7E, 0x7F, 0x06, 0x02, 0x43, 0x00, 0x41, 0x6A, 0x06, 0x00, 0x00, 0x00, 0x7F, 0xF7];
  var BIAS64 = { 37: 1, 45: 1, 70: 1, 71: 1, 72: 1, 73: 1, 74: 1, 75: 1, 76: 1, 77: 1, 78: 1, 80: 1, 81: 1, 85: 1, 89: 1, 93: 1 };
  function hex(n) { return ('0' + n.toString(16).toUpperCase()).slice(-2); }
  function addr(k) { return hex(k >> 16) + ' ' + hex((k >> 8) & 127) + ' ' + hex(k & 127); }

  function create(o) {
    o = o || {};
    var mem = new Map(), log = [], bank = {}, M = { log: log, name: '', no: 0, opts: o };
    var parts = o.parts || [
      { name: 'Warm Pad', vol: 90, pan: 40, rev: 40, lo: 0, hi: 54 },
      { name: 'Soft Keys', vol: 102, pan: 64, rev: 20, lo: 55, hi: 127 },
      { name: 'Glass Bells', vol: 70, pan: 90, rev: 60, lo: 72, hi: 127 }];
    function chars(key, s, len) { for (var i = 0; i < len; i++) mem.set(key + i, i < s.length ? s.charCodeAt(i) : 32); }
    function nameOf(no) { return (o.names && o.names[no - 1]) || (no >= 100000 ? 'My Sound ' + ((no - 100000) % 128 + 1) : 'Sound ' + no); }
    function setPart(p, d) {
      chars(0x310000 | p << 8, d.name, 20);
      mem.set(0x310000 | p << 8 | 22, 1); mem.set(0x310000 | p << 8 | 23, d.keys === 0 ? 0 : 1); mem.set(0x310000 | p << 8 | 24, d.mute ? 1 : 0);
      mem.set(0x310000 | p << 8 | 30, d.lo || 0); mem.set(0x310000 | p << 8 | 31, d.hi === undefined ? 127 : d.hi);
      mem.set(0x310000 | p << 8 | 36, d.vol === undefined ? 100 : d.vol); mem.set(0x310000 | p << 8 | 37, d.pan === undefined ? 64 : d.pan);
      mem.set(0x310000 | p << 8 | 41, d.rev === undefined ? 30 : d.rev);
      mem.set(0x310000 | p << 8 | 32, 64 + (d.bend === undefined ? 2 : d.bend)); mem.set(0x310000 | p << 8 | 33, 64 - (d.bend === undefined ? 2 : d.bend)); mem.set(0x310000 | p << 8 | 64, 127);
    }
    function fill(no, name) {
      mem.clear(); M.no = no; M.name = name; chars(0x304000, name, 20); mem.set(0x304C00, 0); mem.set(0x304B00, 64);
      ['Brightness', 'Drive', '', 'Echo'].forEach(function (n, i) { chars(0x305000 + i * 16, n, 16); });
      (no ? parts.slice(0, 1 + no % 3).map(function (d, i) { return { name: d.name + ' ' + no, vol: d.vol, pan: d.pan, rev: d.rev, lo: 0, hi: 127 }; }) : parts).forEach(function (d, i) { setPart(i, d); });
    }
    function value(k) {
      if (mem.has(k)) return mem.get(k);
      var b = k >> 16, off = k & 0xFF, am = (k >> 8) & 0x70, p = (k >> 8) & 15;
      if (b === 0x41) {                                    // two Elements that sound, one that only clicks at key-off
        if ((o.fm || [2]).indexOf(p) >= 0) return -1;
        var e = (k >> 12) & 7; return off === 0 ? (e < 3 ? 1 : 0) : off === 1 ? 0 : off === 12 ? (e === 2 ? 2 : 0) : 20 + e;
      }
      if (b === 0x36) return off === 0 ? 0 : ((k >> 12) & 15) === 2 ? 20 + off * 8 : 64;
      if (b === 0x30) {
        if (k >= 0x304000 && k < 0x304014) return 32;
        if ((k & 0xFFFF80) === 0x304C00) return (k & 0x7F) === 0x28 || (k & 0x7F) === 0x29 ? 1 : 0;
        if (k >= 0x305000 && k < 0x305080) return 32;
        if (k >= 0x304500 && k <= 0x304510) return 64;
        if (k === 0x304703 || k === 0x304800) return 0;
        return 64;
      }
      if (b === 0x37) return 32;
      if (b !== 0x31) return 0;
      if (am) return 0;
      if (off < 20) return 32;
      if (off === 22 || off === 23 || off === 24) return 0;
      if (off === 49 || off === 116) return 0;
      if (off === 54) return 1;
      return BIAS64[off] ? 64 : 50;
    }
    function answer(k) {
      var v = value(k); if (v < 0) return null;
      var h = [0xF0, 0x43, 0x10, 0x7F, 0x1C, 0x07, k >> 16, (k >> 8) & 127, k & 127];
      return (k >> 16) === 0x41 && (k & 0xFF) === 3 ? h.concat([v >> 7, v & 127, 0xF7]) : h.concat([v, 0xF7]);
    }
    function load(no, name) { log.push('LOAD ' + no); fill(no, name || nameOf(no)); }

    M.take = function (b) {
      var st = b[0] & 0xF0, ch = b[0] & 15, k;
      if (b[0] < 0xF0) {
        if (st === 0xB0 && b[1] === 0) (bank[ch] = bank[ch] || {}).msb = b[2];
        else if (st === 0xB0 && b[1] === 32) (bank[ch] = bank[ch] || {}).lsb = b[2];
        // registered parameter 0, pitch bend sensitivity (Data List: 0 to 24 half steps): the Part of that channel bends that far
        else if (st === 0xB0 && (b[1] === 101 || b[1] === 100)) (bank[ch] = bank[ch] || {})['r' + b[1]] = b[2];
        else if (st === 0xB0 && b[1] === 6) {
          k = bank[ch] || {}; if (k.r101 === 0 && k.r100 === 0 && b[2] <= 24) { mem.set(0x310000 | ch << 8 | 32, 64 + b[2]); mem.set(0x310000 | ch << 8 | 33, 64 - b[2]); log.push('BEND ' + (ch + 1) + '=' + b[2]); }
        }
        else if (b[0] === 0xB0 && b[1] === 95) { mem.set(0x304B00, b[2]); log.push('SUPER ' + b[2]); }
        else if (b[0] === 0xB0 && b[1] === 92) { mem.set(0x304C00, b[2] >> 4); log.push('SCENE ' + ((b[2] >> 4) + 1)); if (o.onScene) o.onScene(M, b[2] >> 4); }
        else if (st === 0xC0) {
          var q = bank[ch] || {}, at = (q.lsb || 0) * 128 + b[1], no = (q.lsb || 0) >= 32 ? 100000 + at : at + 1;
          if (q.msb === 0x40 && ch === 0) load(no);
          else if (q.msb === 0x3F) { log.push('LOAD ' + no + ' into ' + (ch + 1)); if (!o.single) { var was = value(0x310000 | ch << 8 | 22); setPart(ch, { name: nameOf(no) }); mem.set(0x310000 | ch << 8 | 22, was > 0 ? 1 : 0); mem.set(0x310000 | ch << 8 | 23, 0); } }
        }
        return [];
      }
      if (o.deaf || b[0] !== 0xF0) return [];
      if (b.length === 6 && b[1] === 0x7E && b[3] === 6 && b[4] === 1) { M.asked = (M.asked || 0) + 1; return b[2] === 0 ? [IDENTITY.slice()] : []; }
      if (b[1] !== 0x43 || b[4] !== 0x1C || b[5] !== 0x07) return [];
      k = b[6] << 16 | b[7] << 8 | b[8];
      if ((b[2] & 0xF0) === 0x30) { M.questions = (M.questions || 0) + 1; var a = answer(k); return a ? [a] : []; }
      if ((b[2] & 0xF0) === 0x10) {
        var v = b.length === 12 ? b[9] << 7 | b[10] : b[9];
        log.push(addr(k) + '=' + v);
        if (!(o.keeps && o.keeps.indexOf(k) >= 0)) mem.set(k, v);
        return [];
      }
      if ((b[2] & 0xF0) === 0x20) M.dumps = (M.dumps || 0) + 1;       // a whole-sound dump: this one never sends it
      return [];
    };
    M.val = value; M.put = function (k, v) { mem.set(k, v); };
    M.pick = function (no) { load(no); log.pop(); var at = no >= 100000 ? no - 100000 : no - 1; return [[0xB0, 0, 0x40], [0xB0, 32, at >> 7], [0xC0, at & 127]]; };
    M.turn = function (k, v) { mem.set(k, v); return [answer(k)]; };
    M.scene = function (n) { mem.set(0x304C00, n - 1); return [[0xB0, 92, (n - 1) * 16]]; };
    fill(0, o.name || 'Made Up One');
    return M;
  }
  /* In a page (an init script, before the app loads): the owner's ports with this MODX behind the MIDI box, a LUMI, a
   * Helix, and the MODX's USB ports, listed and dead. o.lag = ms until an answer (default 2); o.ports = other names
   * instead (an iPad: ['MODX Port1', ...], the same in both directions; o.out and o.in name the MODX's). It leaves:
   *   window.__modx = M (its log, val, put, ...), M.do(bytes list) = what the MODX itself sends out,
   *   window.__by[port name] = every message a port was sent, window.__in(port name, bytes) = a message from a port.
   */
  function plug(M, o) {
    o = o || {}; window.__rawIdentity = true; window.__modx = M; window.__by = {};
    var out = o.out || 'MIDIOUT3 (U6MIDI Pro)', inn = o.in || 'MIDIIN2 (U6MIDI Pro)', I = {};
    var ins = (o.ports || ['U6MIDI Pro', 'MIDIIN2 (U6MIDI Pro)', 'MIDIIN3 (U6MIDI Pro)', 'MODX-1', 'Helix Stadium MIDI', 'ROLI LUMI Keys BLOCK']).filter(function (n) { return !(o.without || []).some(function (w) { return n.indexOf(w) >= 0; }); }).map(function (n, i) { return (I[n] = { id: 'input-' + i, name: n, state: 'connected', onmidimessage: null }); });
    function say(b, ms) { setTimeout(function () { var p = I[inn]; if (!M.off && p && p.onmidimessage) p.onmidimessage({ data: new Uint8Array(b) }); }, ms || 0); }
    M.do = function (list) { list.forEach(function (b, i) { say(b, i); }); };
    var outs = (o.ports || ['Microsoft GS Wavetable Synth', 'U6MIDI Pro', 'MIDIOUT2 (U6MIDI Pro)', 'MIDIOUT3 (U6MIDI Pro)', 'MODX-1', 'Helix Stadium MIDI', 'ROLI LUMI Keys BLOCK']).filter(function (n) { return !(o.without || []).some(function (w) { return n.indexOf(w) >= 0; }); }).map(function (n, i) {
      return { id: 'output-' + i, name: n, state: 'connected', send: function (b) { var a = Array.from(b); (window.__by[n] = window.__by[n] || []).push(a); if (n === out && !M.off) M.take(a).forEach(function (r) { say(r, o.lag === undefined ? 2 : o.lag); }); } };
    });
    var access = window.__access = { inputs: new Map(ins.map(function (p) { return [p.id, p]; })), outputs: new Map(outs.map(function (p) { return [p.id, p]; })), sysexEnabled: true, onstatechange: null };
    navigator.requestMIDIAccess = function () { return o.refuse ? Promise.reject(new DOMException('no', 'NotAllowedError')) : Promise.resolve(access); };
    window.__in = function (n, b) { var p = I[n]; if (p && p.onmidimessage) p.onmidimessage({ data: new Uint8Array(b) }); };
    window.__wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    window.__till = function (fn, ms) { var t = performance.now(); return new Promise(function (r) { (function look() { var v = null; try { v = fn(); } catch (e) { v = null; } if (v) r(Math.round(performance.now() - t) || 1); else if (performance.now() - t > ms) r(0); else setTimeout(look, 20); })(); }); };
    return M;
  }
  return { create: create, plug: plug, IDENTITY: IDENTITY };
});
