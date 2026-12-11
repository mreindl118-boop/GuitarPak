/* lumi-blocks.js - exact key colours on a ROLI LUMI Keys.
 * (shared with Key Lights: Music-Studio/Key-Lights/app/lib/lumi-blocks.js; the light program's
 * source + rebuild recipe live there in lumi/. soundLAB drives it from js/midi.js, docs/LUMI-PAINTER.md.)
 *
 * The LUMI's own program does not take a colour for each key from a note message, so this
 * talks to it the way ROLI's own apps do ("BLOCKS host"): ask which keyboard is there, put it
 * in API mode, send a small temporary light program (lumi/painter.littlefoot), then write one
 * colour per MIDI note into the program's shared memory. The LUMI goes back to its own
 * program and lights by itself when stop() is called or when the pings stop (5 seconds).
 * Nothing is saved on the LUMI: this never sends "save program as default", a factory reset,
 * a firmware packet, a name or a setting.
 *
 * Use:  var s = SLLumiBlocks.create({ send: fn(bytes), now: fn, onState: fn(state, reason, info) });
 *       s.start(); s.run();           // or call s.tick() about every 20 ms yourself
 *       input.onmidimessage -> s.handle(event.data)
 *       s.setNote(60, SLLumiBlocks.led(0xffab47, 0.8, s.info().gamma)); ... s.stop();
 *
 * The protocol parts (packet layout, bit packing, checksums, memory sync) are ported from
 * ROLI's roli_blocks_basics (protocol/roli_BitPackingUtilities.h, roli_BlocksProtocolDefinitions.h,
 * roli_HostPacketBuilder.h, roli_HostPacketDecoder.h, littlefoot/roli_LittleFootRemoteHeap.h,
 * topology/internal/roli_ConnectedDeviceGroup.cpp), modified: JavaScript, one keyboard, own
 * session logic. Original notice:
 *
 *   Copyright (c) 2020 - ROLI Ltd
 *
 *   Permission to use, copy, modify, and/or distribute this software for any
 *   purpose with or without fee is hereby granted, provided that the above
 *   copyright notice and this permission notice appear in all copies.
 *
 *   THE SOFTWARE IS PROVIDED "AS IS" AND ROLI LTD DISCLAIMS ALL WARRANTIES WITH
 *   REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
 *   AND FITNESS. IN NO EVENT SHALL ROLI LTD BE LIABLE FOR ANY SPECIAL, DIRECT,
 *   INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
 *   LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE
 *   OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
 *   PERFORMANCE OF THIS SOFTWARE.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SLLumiBlocks = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var HEADER = [0xF0, 0x00, 0x21, 0x10, 0x77];
  var MEM = 7200;          // program + heap bytes of a LUMI Keys
  var PACKET = 200;        // the largest packet ROLI's host builds
  var UNKNOWN = 0x100;     // "we do not know what the LUMI holds in this byte"
  var CMD = { begin: 0, topology: 1, end: 2, ping: 3 };   // 5 = save program as default: never sent
  var ASK = 0x534C4951, INFO0 = 0x534C4930, INFO1 = 0x534C4931, OCTAVE = 0x534C4F43;
  var HEAP = { buttons: 0, touch: 3, table: 8, size: 392 };

  // lumi/painter.littlefoot, compiled with ROLI's own compiler (see lumi/README.md)
  var PROGRAM = fromHex(
    '2e43460208000300c00236f22a00648c43008d6f5f0069b624010bea5d01397bd401ebfb' +
    '0102d05919020d300d0c0d0407c2250d0807c2252022200d0507c2252006000d0407c225' +
    '1d01000b1d02000c1d00000b0c07a3810d021d000005000a060d0407c2251a00101c0100' +
    '2433038100101d0100042a00110f434f4c5307d2ce0d033e1a01111c02002433039b0011' +
    '1d02000b120b243207a381042a001a020b1a04140d18243603e5000b1a05120b2435130e' +
    '800024363003cb000d180d08140d0322200d0822401a050b150f000000ff180829070bc2' +
    '120c201a02140c201a0401a3000f000000ff0d180b40291a030c0b120ffcffffff243403' +
    '0201150107010f000000ff070bc20c0c120d05243603180115011d010f000000ff070bc2' +
    '090605000b0d0407c2251a00120c2432110ffcffffff243430034401100c240d0407f6f8' +
    '120d022432110d05243630035a01100c200d0407f6f8080501110f51494c53243203d201' +
    '0d0507c2250eff002a0d2107c2250eff002a0d082d290d2407c2250eff002a0d102d290d' +
    '1407c2250eff002a0d182d291c00001c02000d082d291c01000eff002a0d102d290d0807' +
    'c2250eff002a0d182d290f30494c5307d2ce0d0207c22507bc980f31494c5307d2ce0503' +
    '0a02042a0014201a0010073e8a1a01100e00020d0416222042110e60020d041622204215' +
    '111307623b09020503120e00020d041422203f0e60020d041522203f07d8bb0503130e00' +
    '020d041422203f0e60020d041522203f07bf190e60020d041322203f0e00020d04142220' +
    '3f078fa60503');

  function fromHex(h) {
    var out = new Uint8Array(h.length / 2), i;
    for (i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16);
    return out;
  }

  function checksum(b, from, to) {
    var c = (to - from) & 0xFF, i;
    for (i = from; i < to; i++) c = (c + c * 2 + b[i]) & 0xFF;
    return c & 0x7F;
  }

  // The checksum inside a compiled program (the LUMI runs a program only when it matches).
  function programChecksum(p) {
    var size = p[2] | (p[3] << 8), n = size & 0xFFFF, i;
    for (i = 2; i < size; i++) n = (n + n * 2 + p[i]) & 0xFFFF;
    return n;
  }

  // ---- bits packed into 7-bit bytes, lowest bit first
  function Writer(index) { this.b = HEADER.concat([index & 0x3F]); this.cur = 0; this.n = 0; }
  Writer.prototype.has = function (bits) { return (this.b.length + 2) * 7 + this.n + bits <= PACKET * 7; };
  Writer.prototype.put = function (value, bits) {
    for (var i = 0; i < bits; i++) {
      this.cur |= ((value >>> i) & 1) << this.n;
      if (++this.n === 7) { this.b.push(this.cur); this.cur = 0; this.n = 0; }
    }
    return this;
  };
  Writer.prototype.mark = function () { return [this.b.length, this.cur, this.n]; };
  Writer.prototype.back = function (m) { this.b.length = m[0]; this.cur = m[1]; this.n = m[2]; return false; };
  Writer.prototype.end = function () {
    if (this.n) { this.b.push(this.cur); this.cur = 0; this.n = 0; }
    this.b.push(checksum(this.b, 6, this.b.length));
    this.b.push(0xF7);
    return this.b;
  };

  function Reader(b, from, to) { this.b = b; this.from = from; this.p = 0; this.bits = (to - from) * 7; }
  Reader.prototype.left = function () { return this.bits - this.p; };
  Reader.prototype.skip = function (n) { this.p += n; };
  Reader.prototype.get = function (n) {
    var v = 0, i;
    for (i = 0; i < n; i++, this.p++) {
      if ((this.b[this.from + ((this.p / 7) | 0)] >> (this.p % 7)) & 1) v = (v | (1 << i)) >>> 0;
    }
    return v;
  };

  // ---- packets for the LUMI
  function command(index, cmd) { return new Writer(index).put(0x01, 7).put(cmd, 9).end(); }
  function programEvent(index, a, b, c) { return new Writer(index).put(0x03, 7).put(a, 32).put(b, 32).put(c, 32).end(); }

  function putSkip(w, n) {
    var m = w.mark();
    while (n > 255) { if (!w.has(14)) return w.back(m); w.put(3, 3).put(255, 8); n -= 255; }
    if (n > 15) { if (!w.has(14)) return w.back(m); w.put(3, 3).put(n, 8); }
    else if (n > 0) { if (!w.has(10)) return w.back(m); w.put(2, 3).put(n, 4); }
    return true;
  }
  function putSequence(w, data, at, n) {
    if (!w.has(6 + n * 9)) return false;
    w.put(4, 3);
    for (var i = 0; i < n; i++) w.put(data[at + i], 8).put(i < n - 1 ? 1 : 0, 1);
    return true;
  }
  function putFill(w, value, last, n) {
    var m = w.mark();
    while (n > 255) { if (!w.has(22)) return w.back(m); w.put(7, 3).put(255, 8).put(value, 8); n -= 255; }
    if (n === 1) { if (!w.has(15)) return w.back(m); w.put(4, 3).put(value, 8).put(0, 1); }
    else if (n > 15) { if (!w.has(22)) return w.back(m); w.put(7, 3).put(n, 8).put(value, 8); }
    else if (value === last) { if (!w.has(10)) return w.back(m); w.put(6, 3).put(n, 4); }
    else { if (!w.has(18)) return w.back(m); w.put(5, 3).put(n, 4).put(value, 8); }
    return true;
  }

  // One "shared memory change" packet that moves the LUMI's memory from `current` towards `target`.
  // Returns null when there is nothing to change; `more` says another packet has to follow.
  function change(index, packetIndex, current, target) {
    var runs = [], out = [], i = 0, j, v, r, p, k;
    while (i < MEM) {                                     // runs of "leave alone" and of "set to one value"
      j = i + 1;
      if (current[i] === target[i]) { while (j < MEM && current[j] === target[j]) j++; runs.push({ at: i, len: j - i, skip: true }); }
      else { v = target[i]; while (j < MEM && current[j] !== target[j] && target[j] === v) j++; runs.push({ at: i, len: j - i, skip: false, mixed: false }); }
      i = j;
    }
    for (i = 0; i < runs.length; i++) {                   // single bytes side by side travel as one sequence (under 32 bytes)
      r = runs[i]; p = out[out.length - 1];
      if (p && !p.skip && !r.skip && (p.mixed || p.len === 1) && r.len === 1 && p.len + 1 < 32) { p.len++; p.mixed = true; }
      else out.push(r);
    }
    while (out.length && out[out.length - 1].skip) out.pop();
    if (!out.length) return null;

    var w = new Writer(index).put(0x02, 7).put(packetIndex, 16);
    var result = new Uint16Array(current), last = 0, more = false, ok;
    for (i = 0; i < out.length; i++) {
      r = out[i];
      ok = r.skip ? putSkip(w, r.len) : r.mixed ? putSequence(w, target, r.at, r.len) : putFill(w, target[r.at], last, r.len);
      if (!ok) { more = true; break; }
      if (!r.skip) { for (k = r.at; k < r.at + r.len; k++) result[k] = target[k]; last = target[r.at + r.len - 1]; }
    }
    w.put(more ? 0 : 1, 3);
    return { index: packetIndex, bytes: w.end(), result: result, more: more, time: -1e12 };
  }

  // ---- packets from the LUMI
  function text(r) { var n = r.get(7), s = '', c; while (n-- > 0 && r.left() >= 7) { c = r.get(7); if (c) s += String.fromCharCode(c); } return s; }   // the LUMI pads its version text with NULs: dropped
  function one(type, r, m) {
    var i, k, count, links, devices, serial;
    switch (type) {
      case 0x01: case 0x04:                                // which keyboards are there
        if (r.left() < 23 || r.get(8) > 1) return false;
        count = r.get(7); links = r.get(8);
        if (r.left() < count * 125 + links * 24) return false;
        devices = [];
        for (i = 0; i < count; i++) {
          serial = '';
          for (k = 0; k < 16; k++) serial += String.fromCharCode(r.get(7));
          devices.push({ serial: serial, index: r.get(7), battery: r.get(5), charging: r.get(1) });
        }
        r.skip(links * 24);
        m.push({ t: 'topology', first: type === 0x01, devices: devices, end: count < 6 && links < 24 });
        return true;
      case 0x05: if (r.left() < 8) return false; r.skip(8); m.push({ t: 'topologyEnd' }); return true;
      case 0x06: if (r.left() < 14) return false; i = r.get(7); m.push({ t: 'version', index: i, text: text(r) }); return true;
      case 0x07: if (r.left() < 14) return false; i = r.get(7); m.push({ t: 'name', index: i, text: text(r) }); return true;
      case 0x02: if (r.left() < 10) return false; m.push({ t: 'ack', counter: r.get(10) }); return true;
      case 0x03: if (r.left() < 39) return false; r.skip(39); return true;
      case 0x10: case 0x11: case 0x12: if (r.left() < 42) return false; r.skip(42); return true;      // touches: not needed here
      case 0x13: case 0x14: case 0x15: if (r.left() < 66) return false; r.skip(66); return true;
      case 0x20: case 0x21: if (r.left() < 17) return false; r.skip(5); m.push({ t: 'button', id: r.get(12), down: type === 0x20 }); return true;
      case 0x28: if (r.left() < 96) return false; m.push({ t: 'event', a: r.get(32) | 0, b: r.get(32) | 0, c: r.get(32) | 0 }); return true;
      case 0x18:                                           // a setting changed: skipped
        if (r.left() < 4) return false;
        k = r.get(4);
        if (k === 0 && r.left() >= 40) { r.skip(40); return true; }
        if (k === 4 && r.left() >= 104) { r.skip(104); return true; }
        return k === 7 || k === 9;
      default: return false;                               // a log line or something newer: nothing after it can be read
    }
  }
  // A SysEx from the LUMI -> { index, messages } or null when it is not a valid BLOCKS packet.
  function decode(d) {
    var n = d.length, i, type;
    if (n < 9 || d[n - 1] !== 0xF7 || !(d[5] & 0x40)) return null;
    for (i = 0; i < 5; i++) if (d[i] !== HEADER[i]) return null;
    if (checksum(d, 6, n - 2) !== d[n - 2]) return null;
    var r = new Reader(d, 6, n - 2), out = { index: d[5] & 0x3F, messages: [] };
    if (r.left() < 32) return out;
    r.skip(32);                                            // the LUMI's clock
    while (r.left() >= 7) { type = r.get(7); if (!type || !one(type, r, out.messages)) break; }
    return out;
  }

  // ---- what the LUMI's memory holds, kept in step with ACKs (roli_LittleFootRemoteHeap.h)
  function Heap(io) {
    this.io = io; this.target = new Uint8Array(MEM); this.device = new Uint16Array(MEM);
    this.lastAck = 0; this.reset();
  }
  Heap.prototype.reset = function () {
    for (var i = 0; i < MEM; i++) this.device[i] = UNKNOWN;
    this.sent = []; this.dirty = true; this.lost = false;
  };
  Heap.prototype.set = function (at, value) { if (at < MEM && this.target[at] !== value) { this.target[at] = value; this.dirty = true; } };
  Heap.prototype.synced = function () { return !this.dirty && !this.sent.length; };
  Heap.prototype.flush = function (force) {
    var s = this.sent, now = this.io.now(), i, k, m, flying;
    if ((this.dirty && !s.length) || force) {
      for (i = 0; i < 30; i++) {
        m = change(this.io.index(), ((s.length ? s[s.length - 1].index : this.lastAck) + 1) & 1023,
          s.length ? s[s.length - 1].result : this.device, this.target);
        if (!m) break;
        s.push(m);
        if (!m.more) break;
      }
      if (!s.length) this.dirty = false;
    }
    for (i = 0; i < s.length; i++) {                       // send in order; wait 250 ms before sending one again
      m = s[i];
      if (m.time >= now - 250) break;
      m.time = now; this.io.send(m.bytes);
      for (flying = 0, k = 0; k < s.length; k++) if (s[k].time > -1e11) flying += s[k].bytes.length;
      if (flying > 200) break;
    }
  };
  Heap.prototype.ack = function (counter) {
    var s = this.sent, i;
    if (counter === this.lastAck) return;
    this.lastAck = counter;
    for (i = s.length - 1; i >= 0; i--) {
      if (s[i].index === counter) { this.device = s[i].result; s.splice(0, i + 1); this.flush(false); return; }
    }
    this.lost = true;                                      // the LUMI counts differently: its memory is not what we think
  };

  // Screen colour 0xRRGGBB -> the value for the LUMI's LEDs. brightness is 0..1.
  // LEDs are linear: when the LUMI does not correct for that itself (deviceGamma false),
  // a screen colour needs the 2.2 curve or it looks washed out and the hue drifts.
  function led(color, brightness, deviceGamma) {
    function ch(v) {
      v = Math.max(0, Math.min(1, v * brightness / 255));
      if (!deviceGamma) v = Math.pow(v, 2.2);
      return Math.round(v * 255);
    }
    return (ch((color >> 16) & 255) << 16) | (ch((color >> 8) & 255) << 8) | ch(color & 255);
  }

  // ---- one LUMI
  function create(opts) {
    var send = opts.send, clock = opts.now || function () { return Date.now(); };
    var onState = opts.onState || function () {}, onEvent = opts.onEvent || function () {};
    var state = 'off', reason = '', info = {};
    var mem = new Uint8Array(HEAP.size);     // what the heap should hold: button colour, touch flag, 128 note colours
    var dev = null, pending = [], api = false, loaded = false, ready = false, tries = 0, timer = null;
    var tReq = 0, nReq = 0, tTry = 0, nTry = 0, tAck = 0, tPing = 0, tAsk = 0, nAsk = 0, tLoad = 0;
    var counts = { packets: 0, bytes: 0, loads: 0, restarts: 0 };
    var heap = new Heap({ index: function () { return dev ? dev.index : 0; }, send: out, now: clock });

    function out(bytes) { counts.packets++; counts.bytes += bytes.length; send(bytes); }
    function go(s, why) {
      why = why || '';
      if (state === s && reason === why) return;
      state = s; reason = why; onState(state, reason, info);
    }
    function halt() { if (timer) { timer(); timer = null; } }
    function fail(why) {
      if (dev && api) out(command(dev.index, CMD.end));    // hand the LUMI back to its own program
      halt(); api = false; loaded = false; ready = false; dev = null;
      go('failed', why);
    }
    function askTopology() { nReq++; tReq = clock(); out(command(0, CMD.topology)); }
    function begin(why) {
      dev = null; pending = []; api = false; loaded = false; ready = false; nReq = 0; nTry = 0;
      heap.reset(); go('looking', why); askTopology();
    }
    function start() { tries = 0; info = {}; begin(''); }
    function again(why) {                                  // the LUMI went quiet or restarted: connect and load once more
      counts.restarts++;
      if (++tries > 4) return fail(why);
      begin(why);
    }
    function stop() {
      if (dev && (api || state === 'connecting')) out(command(dev.index, CMD.end));
      halt(); api = false; loaded = false; ready = false; dev = null;
      go('off');
    }

    function load() {
      var t = heap.target, i;
      for (i = 0; i < MEM; i++) t[i] = 0;
      t.set(PROGRAM, 0); t.set(mem, PROGRAM.length);
      heap.dirty = true; loaded = false; ready = false; tLoad = tPing = clock(); counts.loads++;
      heap.flush(true);
    }

    function tick() {
      var now = clock();
      if (state === 'off' || state === 'failed') return;
      if (!dev) {
        if (now - tReq < 1000) return;
        if (nReq >= 4) return fail('no-answer');
        return askTopology();
      }
      if (!api) {
        if (now - tTry < 200) return;
        if (nTry >= 25) return fail('no-api');
        nTry++; tTry = now;
        out(command(dev.index, CMD.end)); out(command(dev.index, CMD.begin));
        return;
      }
      if (heap.lost) return again('out-of-step');
      if (now - tAck > 6000) return again('silent');
      heap.flush(false);
      if (now - tPing >= 400) { tPing = now; out(command(dev.index, CMD.ping)); }
      if (!loaded) {
        if (heap.synced()) { loaded = true; nAsk = 0; tAsk = -1e12; go('checking'); }
        else if (now - tLoad > 8000) return again('load-timeout');
      }
      if (loaded && !ready && now - tAsk >= 400) {
        if (nAsk >= 5) { info.confirmed = false; ready = true; tries = 0; go('ready', 'unconfirmed'); }
        else { nAsk++; tAsk = now; out(programEvent(dev.index, ASK, 0, 0)); }
      }
    }

    function topology() {
      var list = pending, pick = null, i;
      pending = [];
      for (i = 0; i < list.length && !pick; i++) if (/^LKB/.test(list[i].serial)) pick = list[i];
      pick = pick || list[0];
      if (!pick || (dev && dev.serial === pick.serial && dev.index === pick.index)) return;
      dev = pick; api = false; loaded = false; ready = false; nTry = 0; tTry = -1e12; heap.reset();
      info.model = pick.serial.slice(0, 3); info.index = pick.index; info.devices = list.length;
      go('connecting');
    }
    function ack(counter) {
      tAck = clock();
      if (api) return heap.ack(counter);
      api = true; heap.reset(); heap.lastAck = counter;    // in API mode now: send the program and the colours
      go('loading'); load();
    }
    function sbyte(v) { return (v << 24) >> 24; }
    function event(m) {
      if (m.a === INFO0) {
        info.program = m.b & 0xFF; info.touch = (m.b >> 8) & 0xFF;
        info.octave = sbyte(m.b >> 16); info.octaveShift = sbyte(m.b >> 24); info.transpose = sbyte(m.c);
        info.gamma = (m.c >> 8) & 0xFF; info.brightness = (m.c >> 16) & 0xFF; info.mode = (m.c >> 24) & 0xFF;
        info.base = 48 + 12 * (info.octave + info.octaveShift) + info.transpose;
        info.confirmed = true;
        if (loaded && !ready) {
          if (info.program < 2) return fail('old-firmware');   // the key-handler call is missing (firmware before 1.3.0)
          ready = true; tries = 0; go('ready');
          onEvent('octave', info.base);
        }
      } else if (m.a === INFO1) {
        info.firmware = m.b; info.mpe = m.c; onState(state, reason, info);
      } else if (m.a === OCTAVE) {
        info.octave = m.b; info.base = m.c; onEvent('octave', m.c);
      }
    }
    // Feed every message from the LUMI's input here. True = it was a BLOCKS packet (not a played note).
    function handle(bytes) {
      var p = decode(bytes), i, m;
      if (!p) return false;
      if (state === 'off' || state === 'failed') return true;
      for (i = 0; i < p.messages.length; i++) {
        m = p.messages[i];
        if (m.t === 'topology') { if (m.first) pending = []; pending = pending.concat(m.devices); if (m.end) topology(); }
        else if (m.t === 'topologyEnd') topology();
        else if (!dev || p.index !== dev.index) continue;
        else if (m.t === 'ack') ack(m.counter);
        else if (m.t === 'event') event(m);
        else if (m.t === 'version') info.version = m.text;
      }
      return true;
    }

    function put(at, v) { v &= 0xFF; if (mem[at] === v) return; mem[at] = v; if (api) heap.set(PROGRAM.length + at, v); }
    function rgb(at, c) { put(at, c); put(at + 1, c >> 8); put(at + 2, c >> 16); }

    // A timer that keeps going when the window is covered (page timers get slowed down, worker timers do not).
    function run(ms) {
      halt(); ms = ms || 20;
      try {
        var w = new Worker(URL.createObjectURL(new Blob(['setInterval(function(){postMessage(1)},' + ms + ');'], { type: 'application/javascript' })));
        w.onmessage = tick; timer = function () { w.terminate(); };
      } catch (e) { var id = setInterval(tick, ms); timer = function () { clearInterval(id); }; }
    }

    return {
      start: start, stop: stop, tick: tick, run: run, handle: handle,
      drop: function () { halt(); api = false; loaded = false; ready = false; dev = null; state = 'off'; reason = ''; },   // the port is gone: just stop
      setNote: function (note, color) { if (note >= 0 && note < 128) rgb(HEAP.table + note * 3, color); },   // 0xRRGGBB, 0 = dark
      setButtons: function (color) { rgb(HEAP.buttons, color); },
      setTouch: function (byProgram) { put(HEAP.touch, byProgram ? 1 : 0); },
      state: function () { return state; }, reason: function () { return reason; }, info: function () { return info; },
      ready: function () { return ready; }, counts: function () { return counts; }
    };
  }

  return {
    create: create, led: led, decode: decode, checksum: checksum, programChecksum: programChecksum,
    command: command, programEvent: programEvent, change: change, Writer: Writer, Reader: Reader,
    PROGRAM: PROGRAM, HEAP: HEAP, MEM: MEM, CMD: CMD, HEADER: HEADER
  };
});
