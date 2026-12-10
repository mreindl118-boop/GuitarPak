/* MODX Controller - Module 1: Device
 * Connects with Web MIDI, picks the MODX ports, says hello (identity request),
 * watches plug/unplug, and guesses Build Mode vs Gig Mode.
 *
 * Public API (window.MC.device):
 *   connect()            ask for MIDI access and bind the MODX ports
 *   send(bytes, opts)    send to the MODX control port (MODX-1 OUT). opts.quiet = do not log in Monitor
 *   isConnected()        true when the control output is open
 *   getState()           snapshot for the UI
 *   listPorts(kind)      'input' | 'output' -> [{id,name,state,connection}]
 *   setOverride(role, name)  role: 'controlIn' | 'controlOut' | 'thruIn'; name '' = automatic
 *   STATUS               list of status codes (text lives in app.js)
 *
 * Emits: 'device-status' (state), 'device-ports' (state), 'midi-in' {role, portName, data, time}
 */
(function () {
  'use strict';
  var MC = window.MC;

  // Port names exactly as Windows reports them (seen on Matt's PC, 2026-12-09).
  var PORT_NAMES = { control: 'MODX-1', thru: 'MODX-3' };

  // Universal Identity Request, device number 0. Verified on Matt's MODX8+ 2026-12-09:
  // sent F0 7E 00 06 01 F7, reply F0 7E 7F 06 02 43 00 41 6A 06 00 00 00 7F F7.
  var IDENTITY_REQUEST = [0xF0, 0x7E, 0x00, 0x06, 0x01, 0xF7];
  var HELLO_TIMEOUT_MS = 2000;

  MC.device = { STATUS: ['idle', 'unsupported', 'asking', 'denied', 'notfound', 'busy', 'checking', 'connected', 'noanswer', 'error'] };

  var state = {
    status: 'idle',
    detail: '',
    access: null,
    ports: { controlIn: null, controlOut: null, thruIn: null },
    thruBusy: false,
    overrides: MC.store.get('portOverrides', {}),
    identity: null,          // { bytes, versionText, familyText }
    mode: 'unknown',         // 'build-confirmed' | 'build-likely' | 'gig-likely' | 'unknown'
    modeReason: '',
    lastThruActivity: 0
  };

  var connecting = false;
  var helloTimer = null;
  var portSignature = '';
  var stateChangeTimer = null;

  function setStatus(code, detail) {
    state.status = code;
    state.detail = detail || '';
    MC.bus.emit('device-status', getState());
  }

  function setMode(mode, reason) {
    if (state.mode === mode && state.modeReason === reason) return;
    state.mode = mode;
    state.modeReason = reason;
    MC.bus.emit('device-status', getState());
  }

  function getState() {
    function info(p) { return p ? { id: p.id, name: p.name, state: p.state, connection: p.connection } : null; }
    return {
      status: state.status,
      detail: state.detail,
      hasAccess: !!state.access,
      ports: { controlIn: info(state.ports.controlIn), controlOut: info(state.ports.controlOut), thruIn: info(state.ports.thruIn) },
      thruBusy: state.thruBusy,
      overrides: Object.assign({}, state.overrides),
      identity: state.identity,
      mode: state.mode,
      modeReason: state.modeReason,
      lastThruActivity: state.lastThruActivity
    };
  }

  function midiSupported() {
    return !MC.flags.nomidi && typeof navigator.requestMIDIAccess === 'function';
  }

  function rawPorts(kind) {
    if (!state.access) return [];
    var map = kind === 'input' ? state.access.inputs : state.access.outputs;
    return Array.from(map.values());
  }

  function listPorts(kind) {
    return rawPorts(kind).map(function (p) { return { id: p.id, name: p.name, state: p.state, connection: p.connection }; });
  }

  // Exact name first (Windows shows "MODX-1"), then a looser match in case a driver adds a prefix.
  function findByName(list, name) {
    var live = list.filter(function (p) { return p.state === 'connected'; });
    return live.find(function (p) { return p.name === name; }) ||
      live.find(function (p) { return (p.name || '').trim().toLowerCase() === name.toLowerCase(); }) ||
      live.find(function (p) { return (p.name || '').toLowerCase().indexOf(name.toLowerCase()) !== -1; }) ||
      null;
  }

  function pick(list, role, defaultName) {
    var wanted = state.overrides[role];
    if (wanted) {
      var p = list.find(function (x) { return x.name === wanted && x.state === 'connected'; });
      if (p) return p;
    }
    return findByName(list, defaultName);
  }

  function openPort(port) {
    // Windows MIDI ports are often single-client: open() fails if another app holds the port.
    return Promise.resolve()
      .then(function () { return port.open(); })
      .then(function () { return port.connection === 'open'; }, function () { return false; });
  }

  function roleOf(port) {
    if (port === state.ports.controlIn) return 'control';
    if (port === state.ports.thruIn) return 'thru';
    return 'other';
  }

  function isRealtime(d) { return d.length === 1 && d[0] >= 0xF8; }

  function isIdentityReply(d) {
    return d.length >= 15 && d[0] === 0xF0 && d[1] === 0x7E && d[3] === 0x06 && d[4] === 0x02;
  }

  function onIdentity(d) {
    var h = function (b) { return b.toString(16).toUpperCase().padStart(2, '0'); };
    // Layout (MIDI standard): F0 7E dev 06 02 <maker 43=Yamaha> <family 2> <member 2> <version 4> F7
    var version = Array.from(d.slice(10, 14), h).join('-');
    state.identity = {
      bytes: MC.hex(d),
      isYamaha: d[5] === 0x43,
      familyText: Array.from(d.slice(6, 10), h).join(' '),
      versionText: version
    };
    if (helloTimer) { clearTimeout(helloTimer); helloTimer = null; }
    if (state.mode !== 'build-confirmed') {
      setMode('build-likely', 'The MODX answered the computer over USB, so it is most likely set to talk to the computer.');
    }
    setStatus('connected');
  }

  function onMessage(e) {
    var port = e.currentTarget || e.target;
    var role = roleOf(port);
    var d = e.data;
    if (role === 'control' && isIdentityReply(d)) onIdentity(d);
    if (role === 'thru' && !isRealtime(d)) {
      state.lastThruActivity = Date.now();
      // The MIDI jack only passes through to the computer when the MODX is in USB mode.
      setMode('build-confirmed', 'Messages from the MIDI jack (your Helix) are arriving at the computer through the MODX.');
    }
    MC.bus.emit('midi-in', { role: role, portName: port.name, data: d, time: e.timeStamp });
  }

  function sayHello() {
    state.identity = null;
    if (helloTimer) clearTimeout(helloTimer);
    var r = send(IDENTITY_REQUEST);
    if (!r.ok) return;
    helloTimer = setTimeout(function () {
      helloTimer = null;
      if (state.identity) return;
      if (state.mode !== 'build-confirmed') {
        setMode('gig-likely', 'The MODX ports are there but the MODX did not answer. It may be set to listen to its MIDI jack (Gig Mode).');
      }
      setStatus('noanswer');
    }, HELLO_TIMEOUT_MS);
  }

  function signature() {
    return rawPorts('input').concat(rawPorts('output'))
      .map(function (p) { return p.type + ':' + p.name + ':' + p.state; }).sort().join('|');
  }

  function bindPorts() {
    var ins = rawPorts('input'), outs = rawPorts('output');
    var next = {
      controlIn: pick(ins, 'controlIn', PORT_NAMES.control),
      controlOut: pick(outs, 'controlOut', PORT_NAMES.control),
      thruIn: pick(ins, 'thruIn', PORT_NAMES.thru)
    };
    // Release inputs we no longer use.
    ['controlIn', 'thruIn'].forEach(function (role) {
      var old = state.ports[role];
      if (old && old !== next.controlIn && old !== next.thruIn) {
        old.onmidimessage = null;
        try { old.close(); } catch (e) { /* ignore */ }
      }
    });
    state.ports = next;
    portSignature = signature();
    MC.bus.emit('device-ports', getState());

    if (!next.controlIn || !next.controlOut) {
      setMode('unknown', '');
      setStatus('notfound');
      return Promise.resolve();
    }
    return Promise.all([
      openPort(next.controlIn),
      openPort(next.controlOut),
      next.thruIn ? openPort(next.thruIn) : Promise.resolve(true)
    ]).then(function (ok) {
      MC.bus.emit('device-ports', getState());
      if (!ok[0] || !ok[1]) { setStatus('busy'); return; }
      state.thruBusy = !!next.thruIn && !ok[2];
      next.controlIn.onmidimessage = onMessage;
      if (next.thruIn && ok[2]) next.thruIn.onmidimessage = onMessage;
      setStatus('checking');
      sayHello();
    });
  }

  function onStateChange() {
    // statechange also fires when we open ports; only react when a port is plugged/unplugged.
    clearTimeout(stateChangeTimer);
    stateChangeTimer = setTimeout(function () {
      var sig = signature();
      if (sig === portSignature) return;
      bindPorts().catch(function (e) { MC.reportError(e, 'reconnecting'); });
    }, 300);
  }

  function connect() {
    if (connecting) return Promise.resolve();
    if (!midiSupported()) { setStatus('unsupported'); return Promise.resolve(); }
    connecting = true;
    var getAccess = state.access ? Promise.resolve(state.access) : (function () {
      setStatus('asking');
      return navigator.requestMIDIAccess({ sysex: true });
    })();
    return getAccess.then(function (access) {
      state.access = access;
      access.onstatechange = onStateChange;
      MC.store.set('connectedBefore', true);
      return bindPorts();
    }, function (e) {
      var name = e && e.name;
      if (name === 'SecurityError' || name === 'NotAllowedError') setStatus('denied');
      else setStatus('error', (e && e.message) || String(e));
    }).catch(function (e) {
      setStatus('error', (e && e.message) || String(e));
    }).then(function () { connecting = false; });
  }

  function isIdentityRequest(b) {
    return b.length === IDENTITY_REQUEST.length && IDENTITY_REQUEST.every(function (x, i) { return b[i] === x; });
  }

  // v0.1 safety gate: the only SysEx we ever send is the identity request or a
  // request that midi-core.js says is a safe read-only request. No writes yet.
  function sysexAllowed(bytes) {
    if (isIdentityRequest(bytes)) return true;
    var core = MC.core();
    try { return !!(core && typeof core.isAllowedSafeRequest === 'function' && core.isAllowedSafeRequest(bytes)); }
    catch (e) { return false; }
  }

  function send(bytes, opts) {
    opts = opts || {};
    var out = state.ports.controlOut;
    if (!state.access || !out) return { ok: false, reason: 'not-connected' };
    if (bytes[0] === 0xF0 && !sysexAllowed(bytes)) return { ok: false, reason: 'blocked-sysex' };
    try {
      out.send(bytes);
    } catch (e) {
      setStatus('busy', (e && e.message) || '');
      return { ok: false, reason: 'send-failed', error: e };
    }
    if (!opts.quiet) MC.bus.emit('midi-out', { portName: out.name, data: Uint8Array.from(bytes), time: performance.now(), source: opts.source || '' });
    return { ok: true };
  }

  function setOverride(role, name) {
    if (name) state.overrides[role] = name; else delete state.overrides[role];
    MC.store.set('portOverrides', state.overrides);
    if (state.access) bindPorts().catch(function (e) { MC.reportError(e, 'changing ports'); });
  }

  Object.assign(MC.device, {
    connect: connect,
    send: send,
    sayHello: function () { if (isConnected()) sayHello(); },
    isConnected: isConnected,
    getState: getState,
    listPorts: listPorts,
    setOverride: setOverride,
    supported: midiSupported,
    PORT_NAMES: PORT_NAMES
  });

  function isConnected() {
    var o = state.ports.controlOut;
    return !!(state.access && o && o.state === 'connected' && ['checking', 'connected', 'noanswer'].indexOf(state.status) !== -1);
  }
})();
