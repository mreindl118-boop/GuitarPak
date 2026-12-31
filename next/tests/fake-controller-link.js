// A fake Controller Link for the browser suites: the small Windows helper that reads the Steam
// Controller and serves it on ws://127.0.0.1:4596 (protocol: the head of js/controllerlink.js).
// This one is a tiny RFC 6455 WebSocket server on a free port of 127.0.0.1 (node:http + crypto,
// no package needed). It says hello, checks the Origin like the helper does (403 for a site that is
// not soundLAB or localhost), keeps everything the page sent (rumble / quiet / ping) and pushes
// scripted state frames. Used by suite controllerlink; the Beat Pad suite can use it the same way.
//
//   const link = require('./fake-controller-link');
//   const h = link.make({ conn: 'usb' });       // opts: conn 'usb' | 'wireless' | 'none', hello: false (never says
//                                                // hello), pong: true (answers ping), refuse: origin => true (403),
//                                                // onMessage(m, clientId, send(o)) = answers of another program
//                                                // (tests/fake-modxwave.js), onGone(clientId) = that page left
//   await h.start();                             // h.port, h.url  (start(port) = that port again, after a stop())
//   // point the page at it BEFORE it loads (honoured on pages served from localhost only):
//   //   localStorage.setItem('guitarlab.bp.linkUrl', JSON.stringify(h.url))
//   // or afterwards, on any page:  App.controllerLink.url = h.url
//   h.state({ b: ['A'], lt: 0.5, ts: 1000 });    // one state frame to every page (see frame()); b = bit names or a number
//   h.burst([frame, frame, ...]);                // many frames in ONE write (objects for frame(), or whole messages)
//   h.setConn('wireless');                       // {"t":"conn","conn":"wireless"}
//   h.send({ t: '...' }); h.raw('text');         // any message; any text
//   h.binary({ t: '...' });                      // a message as a binary frame (a helper that got the frame type wrong)
//   h.got('rumble')                              // what the page sent, by type (none = all): [{m, at, n, client}]
//   h.clear();                                   // forget what the page sent so far
//   await h.wait(() => h.got('quiet').length, 2000);   // poll until true (or the time is up): true | false
//   h.opened, h.clients, h.origins, h.refused, h.lastClose {id, clean, at}
//   await h.stop();                              // the helper quits: every socket dropped (stop({clean: true}) = with a close frame)
// Frame times are whatever the suite passes as ts: use fixed numbers, never the time of day.
const http = require('http'), crypto = require('crypto');
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

// the bits of "b", written from the interface note (measured 2026-12-18), not copied from the page
const BITS = { A: 0, B: 1, X: 2, Y: 3, QA: 4, R3: 5, VIEW: 6, R4: 7, R5: 8, RB: 9, DDOWN: 10, DRIGHT: 11, DLEFT: 12, DUP: 13, MENU: 14, L3: 15, STEAM: 16, L4: 17, L5: 18, LB: 19,
  RSTICK_TOUCH: 20, RPAD_TOUCH: 21, RPAD_CLICK: 22, RT_FULL: 23, LSTICK_TOUCH: 24, LPAD_TOUCH: 25, LPAD_CLICK: 26, LT_FULL: 27 };
// pad number -> the button's bit name (1 and 9 are the triggers)
const PADS = { 2: 'LB', 3: 'L4', 4: 'L5', 5: 'X', 6: 'Y', 7: 'A', 8: 'B', 10: 'RB', 11: 'R4', 12: 'R5' };
const FULL = 32767;
function mask(names) { return (Array.isArray(names) ? names : [names]).reduce((b, n) => { if (!(n in BITS)) throw new Error('no such bit: ' + n); return b | (1 << BITS[n]); }, 0) >>> 0; }
// a whole state frame. b = a number or a list of bit names; lt / rt = 0..1 of the pull (a number
// above 1 is taken as raw); everything else raw, 0 when left out; ts = the helper's clock in ms.
function frame(o) {
  o = o || {};
  const trig = v => v == null ? 0 : v <= 1 ? Math.round(v * FULL) : v;
  return { t: 'state', b: typeof o.b === 'number' ? o.b : mask(o.b || []), lt: trig(o.lt), rt: trig(o.rt), lx: o.lx || 0, ly: o.ly || 0, rx: o.rx || 0, ry: o.ry || 0,
    lpx: o.lpx || 0, lpy: o.lpy || 0, rpx: o.rpx || 0, rpy: o.rpy || 0, lpp: o.lpp || 0, rpp: o.rpp || 0, ts: o.ts || 0 };
}

// the Origins the real helper accepts
const ORIGINS = [/^https:\/\/mreindl118-boop\.github\.io$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];

function encode(text, opcode) {
  const body = Buffer.from(text, 'utf8'), n = body.length;
  const head = n < 126 ? Buffer.from([0x80 | (opcode || 1), n]) : n < 65536 ? Buffer.from([0x80 | (opcode || 1), 126, n >> 8, n & 255]) : null;
  if (!head) throw new Error('frame too long for the fake');
  return Buffer.concat([head, body]);
}

function make(opts) {
  opts = opts || {};
  const h = { port: 0, url: '', conn: opts.conn || 'usb', hello: opts.hello !== false, pong: !!opts.pong, clients: [], msgs: [], origins: [], refused: [], opened: 0, closed: 0, server: null };

  function onText(c, text) {
    let m; try { m = JSON.parse(text); } catch (e) { h.msgs.push({ bad: text, at: performance.now(), n: h.msgs.length }); return; }
    h.msgs.push({ m, at: performance.now(), n: h.msgs.length, client: c.id });
    if (m && m.t === 'ping' && h.pong) c.sock.write(encode(JSON.stringify({ t: 'pong' })));
    if (opts.onMessage) opts.onMessage(m, c.id, o => { if (h.clients.indexOf(c) >= 0) c.sock.write(encode(JSON.stringify(o))); });
  }
  // client -> server frames are masked; text may come in pieces
  function onData(c, chunk) {
    c.buf = Buffer.concat([c.buf, chunk]);
    for (;;) {
      if (c.buf.length < 2) return;
      const b0 = c.buf[0], b1 = c.buf[1], op = b0 & 15, fin = !!(b0 & 0x80), masked = !!(b1 & 0x80);
      let len = b1 & 127, at = 2;
      if (len === 126) { if (c.buf.length < 4) return; len = c.buf.readUInt16BE(2); at = 4; }
      else if (len === 127) { if (c.buf.length < 10) return; len = Number(c.buf.readBigUInt64BE(2)); at = 10; }
      const need = at + (masked ? 4 : 0) + len;
      if (c.buf.length < need) return;
      const key = masked ? c.buf.subarray(at, at + 4) : null, body = Buffer.from(c.buf.subarray(at + (masked ? 4 : 0), need));
      if (key) for (let i = 0; i < body.length; i++) body[i] ^= key[i & 3];
      c.buf = c.buf.subarray(need);
      if (op === 8) { c.closeSeen = true; try { c.sock.write(Buffer.from([0x88, 0])); c.sock.end(); } catch (e) { /* gone */ } return; }
      if (op === 9) { c.sock.write(Buffer.concat([Buffer.from([0x8A, body.length]), body])); continue; }
      if (op === 10) continue;
      c.parts.push(body);
      if (fin) { const text = Buffer.concat(c.parts).toString('utf8'); c.parts = []; onText(c, text); }
    }
  }
  function onUpgrade(req, sock) {
    const origin = req.headers.origin || '', key = req.headers['sec-websocket-key'];
    if (!key || !ORIGINS.some(re => re.test(origin)) || (opts.refuse && opts.refuse(origin))) {
      h.refused.push(origin);
      sock.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
    sock.setNoDelay(true);
    sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
    const c = { id: ++h.opened, sock, buf: Buffer.alloc(0), parts: [], origin, closeSeen: false };
    h.clients.push(c); h.origins.push(origin);
    sock.on('data', d => { try { onData(c, d); } catch (e) { h.msgs.push({ bad: String(e), at: performance.now(), n: h.msgs.length }); } });
    sock.on('error', () => {});
    sock.on('close', () => { h.clients = h.clients.filter(x => x !== c); h.closed++; h.lastClose = { id: c.id, clean: c.closeSeen, at: performance.now() }; if (opts.onGone) opts.onGone(c.id); });
    if (h.hello) c.sock.write(encode(JSON.stringify({ t: 'hello', v: 1, conn: h.conn })));
  }

  h.start = port => new Promise((resolve, reject) => {
    const s = http.createServer((req, res) => { res.writeHead(426, { 'Content-Type': 'text/plain' }); res.end('Controller Link (fake): WebSocket only'); });
    s.on('upgrade', onUpgrade);
    s.once('error', reject);
    s.listen(port || 0, '127.0.0.1', () => { h.server = s; h.port = s.address().port; h.url = 'ws://127.0.0.1:' + h.port; resolve(h.port); });
  });
  // the helper quits: sockets dropped without a goodbye (clean: true = with a close frame), port freed
  h.stop = o => new Promise(resolve => {
    const s = h.server; h.server = null;
    h.clients.slice().forEach(c => { try { if (o && o.clean) c.sock.end(Buffer.from([0x88, 0])); else c.sock.destroy(); } catch (e) { /* gone */ } });
    if (!s) return resolve();
    s.close(() => resolve());
    if (s.closeAllConnections) s.closeAllConnections();
  });
  h.send = o => { const f = encode(JSON.stringify(o)); h.clients.forEach(c => c.sock.write(f)); return h.clients.length; };
  h.raw = text => { const f = encode(text); h.clients.forEach(c => c.sock.write(f)); };
  h.binary = o => { const f = encode(JSON.stringify(o.t ? o : frame(o)), 2); h.clients.forEach(c => c.sock.write(f)); };   // the same JSON in a BINARY frame
  h.state = o => h.send(frame(o));
  h.burst = list => { const f = Buffer.concat(list.map(o => encode(JSON.stringify(o.t ? o : frame(o))))); h.clients.forEach(c => c.sock.write(f)); };
  h.setConn = conn => { h.conn = conn; return h.send({ t: 'conn', conn }); };
  h.got = type => h.msgs.filter(e => e.m && (!type || e.m.t === type));
  h.clear = () => { h.msgs = []; };
  h.wait = async (pred, ms) => { const end = performance.now() + (ms || 3000); while (performance.now() < end) { if (pred()) return true; await new Promise(r => setTimeout(r, 10)); } return !!pred(); };
  return h;
}

module.exports = { make, frame, mask, BITS, PADS, ORIGINS, FULL };
