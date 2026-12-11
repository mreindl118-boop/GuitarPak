// A pretend LUMI Keys for tests (ported from Key Lights' tests/fake-lumi.js): the keyboard's side
// of the BLOCKS protocol, as far as ROLI's own host code shows it. It keeps the 7200 bytes of
// program + heap, counts packets like the real one and answers the painter's questions the way
// the light program (Key-Lights lumi/painter.littlefoot) does. Runs in Node (require) and inside a
// test page (window.FakeLumi, injected before the app loads; js/lumi-blocks.js is read lazily).
(function (root) {
'use strict';
let BB = null;
const B = new Proxy({}, { get: (t, k) => (BB || (BB = (root && root.SLLumiBlocks) || require('../js/lumi-blocks.js')))[k] });

function FakeLumi(o) {
  o = o || {};
  this.now = o.now; this.index = o.index === undefined ? 19 : o.index;
  this.serial = o.serial || 'LKBTEST000000001';
  this.keepCounter = !!o.keepCounter; this.counter = o.counter || 0;
  this.oldFirmware = !!o.oldFirmware; this.mute = !!o.mute; this.drop = o.drop || (() => false);
  this.cfg = { 2: 1, 4: 0, 5: 0, 8: 0, 20: 0, 33: o.gamma ? 1 : 0, 36: 80 };
  this.memory = new Uint8Array(7200); this.api = false; this.lastPing = 0;
  this.queue = []; this.forbidden = []; this.seen = []; this.apiStarts = 0; this.biggest = 0;
}
FakeLumi.prototype.reply = function (build) {
  const w = new B.Writer(this.index); w.b[5] |= 0x40; w.put(this.now() >>> 0, 32); build(w);
  this.queue.push(Uint8Array.from(w.end()));
};
FakeLumi.prototype.ack = function () { this.reply(w => w.put(0x02, 7).put(this.counter, 10)); };
FakeLumi.prototype.programSize = function () { return this.memory[2] | (this.memory[3] << 8); };
FakeLumi.prototype.running = function () {
  const size = this.programSize();
  return size > 10 && size < 7200 && B.programChecksum(this.memory) === (this.memory[0] | (this.memory[1] << 8));
};
FakeLumi.prototype.factory = function () { this.api = false; this.memory.fill(0); };
FakeLumi.prototype.base = function () { return 48 + 12 * (this.cfg[4] + this.cfg[8]) + this.cfg[5]; };
// What the painter would show on the 24 keys right now (0xRRGGBB each), or null when it is not running.
FakeLumi.prototype.keys = function () {
  if (!this.running()) return null;
  const h = this.programSize() + B.HEAP.table, out = [];
  for (let i = 0; i < 24; i++) {
    const n = this.base() + i;
    out.push(n < 0 || n > 127 ? 0 : this.memory[h + n * 3] | (this.memory[h + n * 3 + 1] << 8) | (this.memory[h + n * 3 + 2] << 16));
  }
  return out;
};
FakeLumi.prototype.buttons = function () { const h = this.programSize(); return this.memory[h] | (this.memory[h + 1] << 8) | (this.memory[h + 2] << 16); };
FakeLumi.prototype.pressOctave = function (by) {
  this.cfg[4] += by;
  if (this.running()) this.reply(w => w.put(0x28, 7).put(0x534C4F43, 32).put(this.cfg[4] >>> 0, 32).put(this.base() >>> 0, 32));
};
FakeLumi.prototype.tick = function () {                    // 5 seconds without a ping: back to the saved program
  if (this.api && this.now() - this.lastPing > 5000) this.factory();
};
FakeLumi.prototype.receive = function (d) {
  const n = d.length;
  this.biggest = Math.max(this.biggest, n);
  if (this.mute || n < 9 || d[0] !== 0xF0 || d[1] !== 0 || d[2] !== 0x21 || d[3] !== 0x10 || d[4] !== 0x77 || d[n - 1] !== 0xF7) return;
  if ((d[5] & 0x40) || B.checksum(d, 6, n - 2) !== d[n - 2]) { this.forbidden.push('bad packet'); return; }
  const to = d[5], r = new B.Reader(d, 6, n - 2);
  while (r.left() >= 7) {
    const type = r.get(7);
    if (!type) break;
    if (type === 0x01) this.command(to, r.get(9));
    else if (type === 0x02) { this.data(to, r); break; }
    else if (type === 0x03) { const a = r.get(32) | 0; r.skip(64); if (to === this.index) this.asked(a); }
    else { this.forbidden.push('message type ' + type); break; }
  }
};
FakeLumi.prototype.command = function (to, cmd) {
  this.seen.push('cmd' + cmd);
  if (cmd > 3) { this.forbidden.push('command ' + cmd); return; }
  if (cmd === 1) {                                         // who is there?
    if (to !== 0 && to !== this.index) return;
    this.reply(w => {
      w.put(0x01, 7).put(1, 8).put(1, 7).put(0, 8);
      for (let i = 0; i < 16; i++) w.put(this.serial.charCodeAt(i), 7);
      w.put(this.index, 7).put(31, 5).put(1, 1);
      w.put(0x06, 7).put(this.index, 7).put(5, 7); for (const c of '1.4.2') w.put(c.charCodeAt(0), 7);
    });
    return;
  }
  if (to !== this.index) return;                           // everything else must be addressed by the index it reported
  if (cmd === 0) { this.api = true; this.apiStarts++; if (!this.keepCounter) this.counter = 0; this.lastPing = this.now(); this.ack(); }
  else if (cmd === 2) { if (this.api) this.factory(); }
  else if (cmd === 3) { if (this.api) { this.lastPing = this.now(); this.ack(); } }
};
FakeLumi.prototype.data = function (to, r) {
  if (!this.api || to !== this.index) return;
  const index = r.get(16);
  if (this.drop(index)) return;                            // lost on the way
  if (index === ((this.counter + 1) & 1023)) {
    let p = 0, last = 0, n, v, more;
    for (;;) {
      const c = r.get(3);
      if (c < 2) break;
      if (c === 2) p += r.get(4);
      else if (c === 3) p += r.get(8);
      else if (c === 4) { do { last = r.get(8); this.memory[p++] = last; more = r.get(1); } while (more); }
      else { n = r.get(c === 7 ? 8 : 4); if (c !== 6) last = r.get(8); v = last; while (n-- > 0) this.memory[p++] = v; }
    }
    this.counter = index;
  }
  this.ack();
};
FakeLumi.prototype.asked = function (a) {                  // the painter's answer to "what is running?"
  if (a !== 0x534C4951 || !this.running()) return;
  const c = this.cfg, touch = this.memory[this.programSize() + B.HEAP.touch];
  this.reply(w => w.put(0x28, 7).put(0x534C4930, 32)
    .put(((this.oldFirmware ? 1 : 2) | (touch << 8) | ((c[4] & 255) << 16) | ((c[8] & 255) << 24)) >>> 0, 32)
    .put(((c[5] & 255) | ((c[33] & 255) << 8) | ((c[36] & 255) << 16) | ((c[20] & 255) << 24)) >>> 0, 32));
  this.reply(w => w.put(0x28, 7).put(0x534C4931, 32).put(0x010402, 32).put(c[2], 32));
};
if (typeof module !== 'undefined' && module.exports) module.exports = FakeLumi; else root.FakeLumi = FakeLumi;
})(typeof window !== 'undefined' ? window : globalThis);
