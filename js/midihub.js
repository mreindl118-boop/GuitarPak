/* soundLAB MIDI Hub — read, write and reshape everything on the MIDI cable.
 * Registers 'midihub' (Keys group, pill "MIDI"). Prefix mh-.
 *
 * Device-AGNOSTIC: it speaks plain MIDI to whatever is on App.midi's ports —
 * a hardware synth (Yamaha MODX, a Roland, a Korg…), a controller, a LUMI, a
 * DAW's virtual port. A device PROFILE (midihub.profile) only adds names and
 * SysEx templates on top; "Generic" is the default and works with anything.
 *
 * Views (one page, a seg switcher):
 *   Play      on-screen keys (touch / QWERTY), velocity, bend, mod, pressure,
 *             bank + program select — everything goes OUT on the Hub channel
 *   Controls  CC sliders (add any number), switch CCs, realtime transport +
 *             MIDI clock at the app's ONE shared tempo (met.bpm)
 *   Rules     "when <message> do <change>": remap number/channel, transpose,
 *             scale values, convert types, block. Applied to THRU (in → out),
 *             optionally to what soundLAB itself hears (App.midi.
 *             setInputFilter) and to the Hub's own controls. Learn fills a
 *             rule from the next incoming message.
 *   SysEx     identity request, profile-driven parameter change / bulk
 *             request builders, raw hex send, last received dump
 *   Monitor   every byte in ('midi:raw') and out ('midi:out'), decoded
 *   Learn     cheat sheet + the selected profile's own notes
 *
 * Ports come from the shared MIDI service (Settings / Lights & help pick
 * them too); the Hub adds quick pickers of its own. Sends go through
 * App.midi.send — the keybed lights share the same output, so a synth output
 * should keep key lights OFF (the Hub warns when they're on). Stores
 * midihub.* (ch, oct, vel, thru, rulesIn, rulesApp, profile, dev, model,
 * ccs, rules, hex, view, naming). Notes played here also emit note:input
 * {src: 'midihub'}, like the app's other on-screen keys.
 */
(function () {
  'use strict';

  var root = null, els = {};
  var held = {}, sustain = false, learning = null;
  var monQ = [], monRaf = 0, monPaused = false, monCount = 0, t0 = 0;
  var sw = {}; // switch CC states
  // Incoming identities retain the notes actually sent after Rules. Releases
  // never re-run edited transpose/channel rules or release a blocked source.
  var sentSources = Object.create(null), sentTargets = Object.create(null);
  var hubSending = false, hubEchoes = [];
  var hubScaleState = null;

  var NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var CC_NAMES = {
    0: 'Bank MSB', 1: 'Mod Wheel', 2: 'Breath', 4: 'Foot', 5: 'Porta Time', 6: 'Data MSB', 7: 'Volume', 8: 'Balance', 10: 'Pan', 11: 'Expression',
    32: 'Bank LSB', 38: 'Data LSB', 64: 'Sustain', 65: 'Portamento', 66: 'Sostenuto', 67: 'Soft', 68: 'Legato', 71: 'Resonance', 72: 'Release', 73: 'Attack', 74: 'Cutoff',
    75: 'Decay', 76: 'Vib Rate', 77: 'Vib Depth', 78: 'Vib Delay', 84: 'Porta Ctrl', 91: 'Reverb', 93: 'Chorus', 96: 'Data +', 97: 'Data −',
    98: 'NRPN LSB', 99: 'NRPN MSB', 100: 'RPN LSB', 101: 'RPN MSB', 120: 'All Sound Off', 121: 'Reset Ctrls', 122: 'Local Ctrl', 123: 'All Notes Off',
    124: 'Omni Off', 125: 'Omni On', 126: 'Mono', 127: 'Poly'
  };
  var DEFAULT_CCS = [
    { cc: 1, name: 'Mod Wheel' }, { cc: 7, name: 'Volume' }, { cc: 10, name: 'Pan' }, { cc: 11, name: 'Expression' },
    { cc: 74, name: 'Cutoff' }, { cc: 71, name: 'Resonance' }, { cc: 73, name: 'Attack' }, { cc: 72, name: 'Release' },
    { cc: 91, name: 'Reverb' }, { cc: 93, name: 'Chorus' }, { cc: 5, name: 'Porta Time' }, { cc: 2, name: 'Breath' }
  ];
  var SWITCHES = [{ cc: 64, name: 'Sustain' }, { cc: 65, name: 'Portamento' }, { cc: 66, name: 'Sostenuto' }, { cc: 67, name: 'Soft' }, { cc: 68, name: 'Legato' }];
  var KB_KEYS = { KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16 };

  // ---- device profiles: names + SysEx templates layered over plain MIDI ----
  function yamahaHdr(sub, o) { return [0xF0, 0x43, (sub << 4) | (o.dev & 15), 0x7F, 0x1C].concat(o.model); }
  function rolandSum(body) { var s = 0; for (var i = 0; i < body.length; i++) s += body[i]; return (128 - (s % 128)) % 128; }
  var PROFILES = {
    generic: {
      name: 'Generic (any MIDI device)',
      cc: {}, bankMsb: 0,
      bankHint: 'Bank Select MSB (CC0) + LSB (CC32), then Program Change. Your device’s manual lists its bank numbers; many ignore banks entirely.',
      sysex: null,
      notes: [
        'Any class-compliant USB or Bluetooth MIDI device works here: pick its port above. On Windows only one program can hold a MIDI port at a time, so close your DAW if a port is missing.',
        'If the same device is both In and Out and plays its own keys (Local Control on), Thru will double every note. Turn Local Control off on the device, or leave Thru off.',
        'Deep parameters are usually SysEx. The SysEx view can send any bytes: copy the message format from the device’s MIDI implementation chart.'
      ]
    },
    yamaha: {
      name: 'Yamaha MODX / MONTAGE',
      cc: { 95: 'Super Knob', 17: 'Assign 1', 18: 'Assign 2', 19: 'Assign 3', 20: 'Assign 4', 21: 'Assign 5', 22: 'Assign 6', 23: 'Assign 7', 24: 'Assign 8' },
      extraCcs: [{ cc: 95, name: 'Super Knob' }, { cc: 17, name: 'Assign 1' }, { cc: 18, name: 'Assign 2' }, { cc: 19, name: 'Assign 3' }, { cc: 20, name: 'Assign 4' }],
      knobs: { hero: { cc: 95, name: 'Super Knob', def: 0 }, extraTitle: 'Assign knobs',
        extra: [17, 18, 19, 20, 21, 22, 23, 24].map(function (n, i) { return { cc: n, name: 'Assign ' + (i + 1), def: 64 }; }) },
      bankMsb: 63,
      bankHint: 'MSB 63 loads ONE Performance\u2019s Part 1 into the Part on this channel (a sound per Part); MSB 64 loads the whole Performance (all Parts; send on channel 1). LSB 0\u201317 = Preset pages of 128, 32\u201336 = User, 40+ = Library; Program 1\u2013128. MSB 62 = Live Set slots.',
      sysex: {
        model: [0x07], devMax: 15, addrLen: 3,
        paramChange: function (o) { return yamahaHdr(1, o).concat(o.addr, o.data, [0xF7]); },
        bulkRequest: function (o) { return yamahaHdr(2, o).concat(o.addr, [0xF7]); },
        paramHint: 'F0 43 1n 7F 1C mm aH aM aL dd… F7 — n = device number, mm = model ID (07 = MONTAGE/MODX family). Addresses and data ranges: the "MIDI Data Format" chapter of the MODX+ / MONTAGE Data List PDF.',
        bulkHint: 'F0 43 2n 7F 1C mm aH aM aL F7 — the reply is a SysEx bulk dump (shows in the monitor and under Last received).'
      },
      notes: [
        'On the synth: UTILITY → Settings → MIDI I/O → MIDI IN/OUT = USB. Install the Yamaha Steinberg USB Driver on the PC. Pick the port named MODX-1 (or MONTAGE-1): Port 1 is the tone generator.',
        'A Performance has up to 16 Parts. In MIDI I/O mode Multi, Part 1 = channel 1, Part 2 = channel 2 …; in Single mode everything is on one channel.',
        'Super Knob sends and receives CC 95 by default; the Assignable Knobs use CC 17–24 (both changeable under MIDI I/O → Control Number).',
        'With Thru and “Its own keys too” on, the synth’s own keys come back to it and sound twice: switch its Local Control off then (UTILITY → Settings → MIDI I/O).',
        'MIDI Sync = MIDI makes the arpeggiator and motion sequencer follow soundLAB’s tempo (switched on in My gear).'
      ]
    },
    roland: {
      name: 'Roland (DT1 / RQ1)',
      cc: {}, bankMsb: 0,
      bankHint: 'Roland synths select tones with Bank MSB + LSB + Program; the pairs are listed per bank in the MIDI implementation.',
      sysex: {
        model: [0x00, 0x00, 0x00, 0x0A], devMax: 31, addrLen: 4, hasSize: true,
        paramChange: function (o) { var body = o.addr.concat(o.data); return [0xF0, 0x41, o.dev & 0x7F].concat(o.model, [0x12], body, [rolandSum(body), 0xF7]); },
        bulkRequest: function (o) { var body = o.addr.concat(o.size); return [0xF0, 0x41, o.dev & 0x7F].concat(o.model, [0x11], body, [rolandSum(body), 0xF7]); },
        paramHint: 'F0 41 dev model… 12 a1 a2 a3 a4 dd… ck F7 (DT1) — dev = device ID (usually 10 = 16), model = the device’s model ID bytes, ck = Roland checksum (computed for you).',
        bulkHint: 'F0 41 dev model… 11 a1 a2 a3 a4 s1 s2 s3 s4 ck F7 (RQ1) — asks for size bytes starting at the address.'
      },
      notes: [
        'Set the model ID to your instrument’s (from its MIDI implementation PDF); the default is only a placeholder.',
        'Device ID defaults to 17 (10 hex) on most Roland gear.'
      ]
    }
  };

  // ---- state (persisted under midihub.*) ----
  // a stored null (Reset Hub writes null) counts as absent: the fallback wins,
  // so the view / bank / program never come back as null after a reset
  function g(k, d) { var v = App.store.get('midihub.' + k, d); return v === null ? d : v; }
  function set(k, v) {
    if (k === 'outId') { wheelsHome(); sizeHome(); }
    if (['rules', 'rulesApp', 'ch', 'outId', 'profile'].indexOf(k) >= 0 || (k === 'thru' && !v)) flushHub('MIDI Hub routing/rules changed');
    // 3.0: the output is remembered by its NAME too (Windows renumbers the ids)
    if (k === 'outId') App.store.set('midihub.outName', v == null || v === 'shared' ? '' : portName(v));
    if (k === 'kv') { kvCache = v && typeof v === 'object' ? v : null; if (kvTimer) { clearTimeout(kvTimer); kvTimer = 0; } }
    App.store.set('midihub.' + k, v);
  }
  function profile() { return PROFILES[g('profile', 'generic')] || PROFILES.generic; }
  function ch() { var c = parseInt(g('ch', 0), 10); return (c >= 0 && c < 16) ? c : 0; }
  function octave() { var o = parseInt(g('oct', 4), 10); return (o >= -1 && o <= 8) ? o : 4; }
  function velocity() { var v = parseInt(g('vel', 100), 10); return (v >= 1 && v <= 127) ? v : 100; }
  function ccs() { var l = g('ccs', null); return Object.prototype.toString.call(l) === '[object Array]' ? l : null; }
  function rules() { var l = g('rules', null); return Object.prototype.toString.call(l) === '[object Array]' ? l : []; }
  function rulesList() { var l = g('rules', null); if (Object.prototype.toString.call(l) !== '[object Array]') { l = []; set('rules', l); } return l; }

  // ---- helpers ----
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function hex(b) { var o = []; for (var i = 0; i < b.length; i++) o.push(('0' + (b[i] & 0xFF).toString(16).toUpperCase()).slice(-2)); return o.join(' '); }
  function parseHex(s) {
    var parts = String(s || '').replace(/0x/gi, '').replace(/[,;]/g, ' ').trim().split(/\s+/), out = [];
    for (var i = 0; i < parts.length; i++) {
      if (!parts[i]) continue;
      if (!/^[0-9a-f]{1,2}$/i.test(parts[i])) throw new Error('bad byte "' + parts[i] + '"');
      out.push(parseInt(parts[i], 16));
    }
    return out;
  }
  function noteName(n) { var o = Math.floor(n / 12) - 1 - (g('naming', 0) ? 1 : 0); return NOTE_NAMES[((n % 12) + 12) % 12] + o; }
  function ccName(n) { var p = profile(); return p.cc[n] || CC_NAMES[n] || ''; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var quietProfile = false;   // the Device profile chosen by soundLAB itself says nothing
  function toast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg; els.toast.hidden = false;
    clearTimeout(els.toast._t); els.toast._t = setTimeout(function () { els.toast.hidden = true; }, 2200);
  }

  // ---- decode (for the monitor, rules and learn) ----
  function decode(b) {
    var st = b[0];
    if (st === 0xF0) {
      var extra = '';
      if (b[1] === 0x7E && b[3] === 0x06 && b[4] === 0x02) extra = ' Identity Reply';
      else if (b[1] === 0x43) extra = ' Yamaha'; else if (b[1] === 0x41) extra = ' Roland'; else if (b[1] === 0x42) extra = ' Korg';
      return { kind: 'sysex', text: 'SysEx' + extra + ' (' + b.length + ' bytes)' };
    }
    if (st >= 0xF1) {
      var n = { 0xF1: 'MTC Quarter', 0xF2: 'Song Position', 0xF3: 'Song Select', 0xF6: 'Tune Request', 0xF8: 'Clock', 0xFA: 'Start', 0xFB: 'Continue', 0xFC: 'Stop', 0xFE: 'Active Sensing', 0xFF: 'Reset' }[st] || ('System ' + hex([st]));
      return { kind: st === 0xF8 ? 'clock' : st === 0xFE ? 'as' : 'sys', text: n + (b.length > 1 ? ' ' + hex(b.slice(1)) : '') };
    }
    var t = st >> 4, c = st & 15, d1 = b[1] || 0, d2 = b[2] || 0;
    switch (t) {
      case 8: return { kind: 'note', ch: c, num: d1, val: d2, on: false, text: 'Note Off ' + noteName(d1) + ' (' + d1 + ') vel ' + d2 };
      case 9: return d2 === 0 ? { kind: 'note', ch: c, num: d1, val: 0, on: false, text: 'Note Off ' + noteName(d1) + ' (' + d1 + ') vel 0' }
                              : { kind: 'note', ch: c, num: d1, val: d2, on: true, text: 'Note On ' + noteName(d1) + ' (' + d1 + ') vel ' + d2 };
      case 10: return { kind: 'pat', ch: c, num: d1, val: d2, text: 'Poly Pressure ' + noteName(d1) + ' ' + d2 };
      case 11: return { kind: 'cc', ch: c, num: d1, val: d2, text: 'CC ' + d1 + (ccName(d1) ? ' ' + ccName(d1) : '') + ' = ' + d2 };
      case 12: return { kind: 'pc', ch: c, num: d1, val: d1, text: 'Program ' + (d1 + 1) + ' (0-based ' + d1 + ')' };
      case 13: return { kind: 'at', ch: c, num: 0, val: d1, text: 'Channel Pressure ' + d1 };
      case 14: var v = (d1 | (d2 << 7)) - 8192; return { kind: 'pb', ch: c, num: 0, val: v, text: 'Pitch Bend ' + (v > 0 ? '+' : '') + v };
    }
    return { kind: 'other', text: hex(b) };
  }

  // ---- sending ----
  function midi() { return App.midi; }
  function hasOut() { var m = midi(); return !!(m && m.ready && !outInfo().none); }
  function sourceKey(bytes, origin, portId) {
    var type = bytes[0] & 0xF0;
    return JSON.stringify([origin || 'app', portId == null ? '' : String(portId), type === 0x80 ? 0x90 : type, bytes[0] & 15, bytes[1]]);
  }
  function releaseSource(key, releaseVelocity) {
    var list = sentSources[key];
    if (!list) return false;
    delete sentSources[key];
    var ok = false;
    list.forEach(function (target) {
      if (target.key) {
        if (--sentTargets[target.key] > 0) return;
        delete sentTargets[target.key];
      }
      var off = target.off.slice();
      if (target.key && Number.isInteger(releaseVelocity) && releaseVelocity >= 0 && releaseVelocity <= 127) off[2] = releaseVelocity;
      var released = sendOut(off, target.sender);
      if (!released) toast('Original mapped MIDI output unavailable; release delivery could not be confirmed.');
      ok = released || ok;
    });
    return ok;
  }
  // keepLive (3.0) = the focus / hidden / page-left rails: keys held on a real keyboard
  // that the Hub passes on (the LUMI, Thru) keep sounding, their release still comes
  function isLive(key) { try { return JSON.parse(key)[0] === 'thru'; } catch (e) { return false; } }
  function flushHub(reason, keepLive) {
    var m = midi();
    if (keepLive === true && m && typeof m.flushMusicalOutputs === 'function') {
      Object.keys(sentSources).forEach(function (key) {
        if (isLive(key)) return;
        sentSources[key].forEach(function (target) {
          if (!target.key) { sendOut(target.off, target.sender); return; }
          if (sentTargets[target.key] && --sentTargets[target.key] <= 0) delete sentTargets[target.key];
        });
        delete sentSources[key];
      });
      m.flushMusicalOutputs(reason, false, true);
      return;
    }
    stopBends(); pressHome(); downKeys = [];
    if (m && typeof m.flushMusicalOutputs === 'function') {
      // Note→CC rules also have a paired zero release. The shared musical
      // ledger knows sustain, while this mapping retains any other CC target.
      Object.keys(sentSources).forEach(function (key) { sentSources[key].forEach(function (target) {
        if (!target.key && !sendOut(target.off, target.sender)) toast('Original mapped MIDI output unavailable; controller release could not be confirmed.');
      }); });
      m.flushMusicalOutputs(reason);
    }
    else Object.keys(sentSources).forEach(function (key) { releaseSource(key); });
    sentSources = Object.create(null); sentTargets = Object.create(null); lumiSent = Object.create(null); lumiNote = Object.create(null);
  }
  function scaleBoundary() {
    var next = [App.store.get('fb.root', 9), App.store.get('fb.scale', 'minorPent'), !!(App.scaleLock && App.scaleLock.on)];
    if (hubScaleState && JSON.stringify(next) !== JSON.stringify(hubScaleState) && (next[2] || hubScaleState[2])) flushHub('Scale or lock changed');
    hubScaleState = next;
  }
  function send(bytes, origin, portId) {
    // Raw editor streams may contain multiple/running-status messages. The
    // shared MIDI service parses and owns their musical ledger; interpreting
    // only the first message here would lose later note releases or hide a
    // disallowed Note On behind an allowed clock/configuration prefix.
    if (origin === 'raw' && midi() && typeof midi().flushMusicalOutputs === 'function') return hasOut() && sendOut(bytes);
    var type = bytes[0] & 0xF0, source = sourceKey(bytes, origin, portId);
    var off = type === 0x80 || (type === 0x90 && bytes[2] === 0);
    if (off && Object.prototype.hasOwnProperty.call(sentSources, source)) return releaseSource(source, bytes[2]);
    // The same physical source/channel/pitch is held until release. This also
    // prevents reflected Note Ons from repeatedly re-triggering the output.
    if (type === 0x90 && bytes[2] > 0 && sentSources[source]) return true;
    if (type === 0xB0 && bytes[2] === 0 && sentSources[source]) return releaseSource(source);
    var msgs = [bytes];
    if ((origin === 'thru') || (origin !== 'raw' && g('rulesApp', false))) msgs = applyRules(bytes);
    var generatesNote = msgs.some(function (b) { return (b[0] & 0xF0) === 0x90 && b[2] > 0; });
    // Every musical origin, including on-screen keys and raw hex Note Ons,
    // obeys the scale AFTER Rules. Protocol/configuration messages keep working.
    if (App.scaleLock) msgs = msgs.filter(function (m) { return !((m[0] & 0xF0) === 0x90 && m[2] > 0 && !App.scaleLock.allows(m[1])); });
    if ((type === 0x90 && bytes[2] > 0) || generatesNote) {
      if (!sentSources[source]) sentSources[source] = [];
    }
    var ok = false;
    for (var i = 0; i < msgs.length; i++) {
      if (!hasOut()) continue;
      var b = msgs[i], isOn = (b[0] & 0xF0) === 0x90 && b[2] > 0;
      var sender = midi().bindMusicalOutput ? midi().bindMusicalOutput(hubOutId(), origin === 'thru') : null;
      if (isOn) {
        var targetKey = JSON.stringify([hubOutId(), b[0] & 15, b[1]]);
        if (!sentSources[source]) sentSources[source] = [];
        // A rule can collapse independent inputs onto one output note. Only
        // its final source release may stop that shared sounding note.
        if (sentSources[source].some(function (t) { return t.key === targetKey; })) continue;
        var existing = sentTargets[targetKey] || 0;
        if (existing || sendOut(b, sender)) {
          sentTargets[targetKey] = existing + 1;
          sentSources[source].push({ key: targetKey, off: [0x80 | (b[0] & 15), b[1], 0], sender: sender });
          ok = true;
        }
      } else if ((b[0] & 0xF0) !== 0x80 && !((b[0] & 0xF0) === 0x90 && b[2] === 0)) {
        var didSend = sendOut(b, sender); ok = didSend || ok;
        if (didSend && !wheeling) wheelFollow(b);
        if (didSend && type === 0x90 && bytes[2] > 0 && (b[0] & 0xF0) === 0xB0) {
          sentSources[source].push({ off: [b[0], b[1], 0], sender: sender });
        }
      }
      // Unowned note-offs cannot release another input's mapped voice.
    }
    if (!hasOut() && origin !== 'thru') toast('No MIDI output — pick one above');
    return ok;
  }
  function sendCh(status, d1, d2) { var b = [(status << 4) | ch(), d1 & 127]; if (d2 !== undefined) b.push(d2 & 127); send(b); }
  function cc(n, v) { sendCh(11, n, v); }
  function noteOn(n, v) { sendCh(9, n, v); App.emit('note:input', { on: true, midi: n, vel: v, src: 'midihub' }); }
  function noteOff(n) { sendCh(8, n, 0); App.emit('note:input', { on: false, midi: n, vel: 0, src: 'midihub' }); }

  // ---- SYNTH OUT (v0.80.0): the Hub's own output, independent of the key-
  // light output, so a LUMI keeps the lights while a MODX gets the controls.
  // midihub.outId = a port id, 'shared' (the light output), or unset = auto:
  // a synth-named port (port 1 of a multi-port synth first), never a LUMI or
  // Windows' built-in GS Wavetable.
  // 3.0 (js/rig.js): WHICH PORT IS THE SYNTH. Until then the output was kept by its
  // port id alone, and a lost id fell back to "a port named like a synth, else ANY other
  // port": the owner's MODX sits behind a MIDI box ("MIDIOUT3 (U6MIDI Pro)") while a port
  // named MODX-1 that the MODX does not listen to is still listed. Now, in this order:
  //   the output picked by hand, found by id, then by NAME (midihub.outName);
  //   picked but not connected: a synth that answered soundLAB's identity request, else
  //     NO output (never another device by itself);
  //   nothing picked: a synth that answered, else a port NAMED like a synth, else none.
  // outInfo() = {id, name, shared, none, picked, trusted, missing}. trusted = soundLAB may
  // pass a keyboard's keys on to it by itself: picked by hand, or it answered as a synth,
  // or its name says synth and it was not asked in vain this session (rig.deaf).
  var SYNTH_RE = /modx|montage|motif|yamaha|roland|korg|nord|kronos|fantom|juno|jupiter|moog|sequential|prophet|arturia|novation|waldorf|elektron|kawai|casio|synth/i;
  var NOT_SYNTH_RE = /lumi|wavetable|microsoft/i;
  function rig() { return App.rig || null; }
  function autoOut() {
    var m = midi(); if (!m || !m.ready) return null;
    var r = rig(), s = r && r.synthOut ? r.synthOut() : null;
    if (s) return s;
    var named = m.outputs.filter(function (p) { return !NOT_SYNTH_RE.test(p.name || '') && SYNTH_RE.test(p.name || ''); });
    return named.filter(function (p) { return /(-|port\s*)1\b|\s1$/i.test(p.name || ''); })[0] || named[0] || null;
  }
  function outInfo() {
    var m = midi(), none = { id: null, name: '', shared: false, none: true, picked: false, trusted: false, missing: '' };
    if (!m || !m.ready) return none;
    var id = g('outId', null), name = g('outName', ''), r = rig(), list, p = null, i, s;
    // native bridges (Android / iOS) have ONE route: the service's selected
    // output. Resolving a port id here would only mislabel where bytes go
    // (the deck's LUMI guard and the Scope read this name), so say so.
    if ((m.platform && m.platform !== 'web') || id === 'shared') {
      var sel = m.outputName || '';
      return { id: null, name: sel, shared: true, none: !m.hasOutput, picked: true, trusted: !!m.hasOutput && !NOT_SYNTH_RE.test(sel), missing: '' };
    }
    list = m.outputs;
    if (id != null) {
      for (i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) p = list[i];
      if (p && name && (p.name || '') !== name) p = null;                 // that spot holds another device now
      if (!p && name) for (i = 0; i < list.length; i++) if ((list[i].name || '') === name) { p = list[i]; break; }
      // picked, but that instrument answers on its other cable now (a MODX uses its USB port OR its MIDI jacks)
      s = p && r && r.movedTo ? r.movedTo(p.name || '') : null;
      if (s) return { id: s.id, name: s.name || '', shared: false, none: false, picked: true, trusted: true, missing: '', moved: p.name || '' };
      // picked by hand = trusted, except a synth soundLAB knows that is not answering now (it is off)
      if (p) return { id: p.id, name: p.name || '', shared: false, none: false, picked: true, trusted: !(r && r.off && r.off(p.name || '')), missing: '' };
      s = r && r.synthOut ? r.synthOut() : null;
      if (s) return { id: s.id, name: s.name || '', shared: false, none: false, picked: false, trusted: !r.alive || r.alive(s.name || ''), missing: '' };
      none.missing = name || '';
      return none;
    }
    s = autoOut();
    if (!s) return none;
    // found by itself: only while it answers (a port that is only NAMED like a synth and never answered is not trusted with the LUMI's keys)
    return { id: s.id, name: s.name || '', shared: false, none: false, picked: false, trusted: !(r && r.alive) || r.alive(s.name || ''), missing: '' };
  }
  // The Device is chosen for you ONCE, while it was never chosen: a MODX / MONTAGE on the
  // output (its port name says so, or it answered soundLAB's identity request behind a
  // MIDI box) gets its own knob names, banks and Parts. Any choice made by hand stays.
  function autoProfile() {
    if (App.store.get('midihub.profile', null) != null || !els.profile) return;
    var info = outInfo(), r = rig(), rec = !info.none && r && r.found ? r.found(info.name) : null;
    if (info.none || info.shared) return;
    if (/modx|montage/i.test(info.name || '') || (rec && rec.kind === 'modx')) HUB_API.setProfile('yamaha', true);   // (true: no "Profile: ..." toast for a choice nobody made by hand)
  }
  function hubOutId() { return outInfo().id; }
  function portName(id) { var m = midi(); var p = m && m.ready && m.outputs.filter(function (x) { return String(x.id) === String(id); })[0]; return p ? p.name || '' : ''; }
  function hubOutName() { return outInfo().name; }
  // the stored id follows the port when Windows gave it a new one, and an older choice gets its name
  function syncOut() {
    var m = midi(), id = g('outId', null), name = g('outName', '');
    if (!m || !m.ready || id == null || id === 'shared' || (m.platform && m.platform !== 'web')) return;
    var info = outInfo();
    if (!info.picked || info.none || info.moved) return;                   // (what was picked stays saved)
    if (!name && info.name) App.store.set('midihub.outName', info.name);
    if (String(info.id) !== String(id)) App.store.set('midihub.outId', info.id);
  }
  // 'auto' = find it, 'shared' = the key-light output, else a port id
  function pickOut(v) {
    set('outId', v == null || v === '' || v === 'auto' ? null : v);
    if (els.outSel) paintPorts();
    App.emit('midihub:out', outInfo());
  }
  function sendOut(b, sender) {
    var m = midi(), info = outInfo(), id = info.id;
    if (info.none) return false;
    hubSending = true;
    hubEchoes.push({ key: b.join(','), until: performance.now() + (b[0] === 0xF8 ? 4 : 40) });
    if (hubEchoes.length > 256) hubEchoes.shift();
    try {
      if (typeof sender === 'function') return sender(b);
      if (arguments.length > 1 && m.bindMusicalOutput) return false;
      return id != null && m.sendTo ? m.sendTo(id, b) : m.send(b);
    }
    finally { hubSending = false; }
  }

  // ---- CONTROL view (v0.80.0): big knobs for the sound of one Part ----
  var BASE_KNOBS = [
    { cc: 74, name: 'Cutoff', def: 64 }, { cc: 71, name: 'Resonance', def: 64 },
    { cc: 73, name: 'Attack', def: 64 }, { cc: 72, name: 'Release', def: 64 },
    { cc: 91, name: 'Reverb', def: 40 }, { cc: 93, name: 'Chorus', def: 0 },
    { cc: 7, name: 'Volume', def: 100 }, { cc: 10, name: 'Pan', def: 64 }
  ];
  function knobSet() {
    var k = profile().knobs || {};
    // the Synth Deck (js/synthdeck.js) may redefine these from its editable
    // map; null = no map for this profile = exactly the built-in set
    var ov = App.synthDeck && App.synthDeck.hubKnobs ? App.synthDeck.hubKnobs(profileKey()) : null;
    if (ov) return { hero: ov.hero || null, main: ov.main && ov.main.length ? ov.main : BASE_KNOBS, extra: ov.extra || [], extraTitle: ov.extraTitle || k.extraTitle };
    return { hero: k.hero || null, main: BASE_KNOBS, extra: k.extra || [], extraTitle: k.extraTitle };
  }
  function profileKey() { var k = g('profile', 'generic'); return PROFILES[k] ? k : 'generic'; }
  function allKnobs() { var s = knobSet(); return (s.hero ? [s.hero] : []).concat(s.main, s.extra); }
  function knobDef(cc) { var k = allKnobs().filter(function (x) { return x.cc === cc; })[0]; return k ? k.def : 64; }
  // kv is cached and written at most once per 200 ms burst: a Super Knob
  // sweep or a Motion Sequencer echo arrives at 100+ messages a second and
  // used to re-serialise the whole object on every one. Flushed on hide.
  var kvCache = null, kvTimer = 0;
  function kvAll() { if (!kvCache) { var o = g('kv', null); kvCache = o && typeof o === 'object' ? o : {}; } return kvCache; }
  function kvGet(cc, c) { var a = kvAll()[String(c == null ? ch() : c)]; var v = a && a[cc]; return typeof v === 'number' ? v : null; }
  function kv(cc, c) { var v = kvGet(cc, c); return v == null ? knobDef(cc) : v; }
  function kvFlush() { if (kvTimer) { clearTimeout(kvTimer); kvTimer = 0; } if (kvCache) App.store.set('midihub.kv', kvCache); }
  function setKv(cc, v, c) {
    var a = kvAll(), k = String(c == null ? ch() : c); a[k] = a[k] || {}; a[k][cc] = v;
    if (!kvTimer) kvTimer = setTimeout(function () { kvTimer = 0; App.store.set('midihub.kv', kvCache); }, 200);
  }
  var ARC0 = -135, ARC1 = 135;
  function arcPath(v) {
    var a = (ARC0 + (ARC1 - ARC0) * v / 127) * Math.PI / 180, a0 = ARC0 * Math.PI / 180, r = 25;
    var x0 = 32 + r * Math.sin(a0), y0 = 32 - r * Math.cos(a0), x1 = 32 + r * Math.sin(a), y1 = 32 - r * Math.cos(a);
    var big = (a - a0) > Math.PI ? 1 : 0;
    return v <= 0 ? '' : 'M' + x0.toFixed(2) + ' ' + y0.toFixed(2) + ' A' + r + ' ' + r + ' 0 ' + big + ' 1 ' + x1.toFixed(2) + ' ' + y1.toFixed(2);
  }
  function knobHTML(k, hero) {
    var v = kv(k.cc), a = (ARC0 + (ARC1 - ARC0) * v / 127) * Math.PI / 180;
    return '<div class="mh-knob' + (hero ? ' hero' : '') + '" role="slider" tabindex="0" data-cc="' + k.cc + '" aria-label="' + esc(k.name) + '" aria-valuemin="0" aria-valuemax="127" aria-valuenow="' + v + '" title="' + esc(k.name) + ' \u00b7 CC ' + k.cc + ' \u2014 drag up/down or arrow keys (click it first to scroll it); double-tap resets">' +
      '<svg viewBox="0 0 64 64" aria-hidden="true"><path class="mh-ktrack" d="' + arcPath(127) + '"/><path class="mh-karc" d="' + arcPath(v) + '"/>' +
      '<line class="mh-kptr" x1="32" y1="32" x2="' + (32 + 17 * Math.sin(a)).toFixed(2) + '" y2="' + (32 - 17 * Math.cos(a)).toFixed(2) + '"/></svg>' +
      '<b class="mh-kv">' + v + '</b><span class="mh-kn">' + esc(k.name) + '</span><small class="muted">CC ' + k.cc + '</small></div>';
  }
  function paintKnobEl(el, v) {
    var a = (ARC0 + (ARC1 - ARC0) * v / 127) * Math.PI / 180;
    el.setAttribute('aria-valuenow', v);
    el.querySelector('.mh-karc').setAttribute('d', arcPath(v));
    var p = el.querySelector('.mh-kptr'); p.setAttribute('x2', (32 + 17 * Math.sin(a)).toFixed(2)); p.setAttribute('y2', (32 - 17 * Math.cos(a)).toFixed(2));
    el.querySelector('.mh-kv').textContent = v;
  }
  function paintKnob(cc) {
    if (!root) return;
    var v = kv(cc);
    // every knob showing this CC on the selected Part: the Hub card and the knob
    // pages (js/synthdeck.js) share kv; a knob of another kind (SysEx) is its own
    root.querySelectorAll('.mh-knob[data-cc="' + cc + '"]').forEach(function (el) { if (!el.dataset.kind || el.dataset.kind === 'cc') paintKnobEl(el, v); });
  }
  function turn(n, v, quiet) {
    v = clamp(Math.round(v), 0, 127);
    var was = kv(n);
    if (v === was) return;
    setKv(n, v);
    paintKnob(n);
    if (!quiet) { cc(n, v); remember(knobStep(ch(), n, was, v)); }
  }
  // ---- Ctrl+Z (the history lives in js/synthdeck.js, App.synthDeck.undo):
  // a knob step puts the value back on the Part it was turned on, which may
  // not be the one selected now; true = sent
  function turnOn(part, n, v) {
    v = clamp(Math.round(v), 0, 127);
    setKv(n, v, part);
    if (part === ch()) paintKnob(n);
    return send([0xB0 | part, n & 127, v]);
  }
  function knobName(n) { var k = allKnobs().filter(function (x) { return x.cc === n; })[0]; return (k && k.name) || ccName(n) || 'CC ' + n; }
  function knobStep(part, n, was, v) {
    var name = knobName(n);
    return { id: 'cc:' + part + ':' + n, from: was, to: v, set: function (x) { return turnOn(part, n, x); }, text: function (x, redo) { return name + (redo ? ' to ' : ' back to ') + x; } };
  }
  function remember(step, label, key) { var u = App.synthDeck && App.synthDeck.undo; if (u) u.remember(key || step.id, label || '', step); }
  function partLabel() { return profile() === PROFILES.yamaha ? 'Part' : 'Ch'; }
  function renderControl() {
    if (!els.knobs) return;
    var s = knobSet();
    var parts = '';
    for (var c = 0; c < 16; c++) parts += '<button type="button" data-part="' + c + '" class="' + (c === ch() ? 'active' : '') + '" aria-pressed="' + (c === ch()) + '">' + (c + 1) + '</button>';
    els.parts.innerHTML = '<span class="mh-plab">' + partLabel() + '</span>' + parts;
    els.hero.innerHTML = s.hero ? knobHTML(s.hero, true) : '';
    els.hero.hidden = !s.hero;
    els.knobs.innerHTML = s.main.map(function (k) { return knobHTML(k); }).join('');
    els.extra.innerHTML = s.extra.length ? '<h3>' + esc(s.extraTitle || 'More') + '</h3><div class="mh-knobs">' + s.extra.map(function (k) { return knobHTML(k); }).join('') + '</div>' : '';
    paintProg();
    paintCvOut();
    if (App.synthDeck && App.synthDeck.onPart) App.synthDeck.onPart();
  }
  function paintCvOut() {
    if (!els.cvout) return;
    var n = hubOutName();
    els.cvout.textContent = n ? partLabel() + ' ' + (ch() + 1) + ' \u2192 ' + n : 'No synth output yet \u2014 connect MIDI above';
    if (els.plout) paintPlayer(); // the Player names the same output and Part
  }
  function progNum() { return clamp(parseInt(g('prog', 1), 10) || 1, 1, 128); }
  function paintProg() {
    if (!els.cvpnum) return;
    els.cvpnum.textContent = progNum();
    els.cvbank.textContent = 'Bank ' + g('msb', profile().bankMsb) + '/' + g('lsb', 0);
  }
  function sendProgram(pg, msbIn, lsbIn) {
    if (msbIn != null) set('msb', clamp(parseInt(msbIn, 10) || 0, 0, 127));
    if (lsbIn != null) set('lsb', clamp(parseInt(lsbIn, 10) || 0, 0, 127));
    var msb = clamp(parseInt(g('msb', profile().bankMsb), 10) || 0, 0, 127), lsb = clamp(parseInt(g('lsb', 0), 10) || 0, 0, 127);
    pg = clamp(pg, 1, 128);
    set('msb', msb); set('lsb', lsb); set('prog', pg);
    cc(0, msb); cc(32, lsb); sendCh(12, pg - 1);
    if (els.prog) els.prog.value = pg;
    if (els.msb) els.msb.value = msb; if (els.lsb) els.lsb.value = lsb;
    paintProg();
    toast('Bank ' + msb + '/' + lsb + ' \u00b7 program ' + pg);
  }
  // h = optional {turn(c, v, el), def(c, el), val(c, el)} so another owner
  // (the Synth Deck's knob pages) can reuse the same gestures on its knobs
  function wireKnobs(box, h) {
    var drag = null;
    var T = function (c, v, el) { return h && h.turn ? h.turn(c, v, el) : turn(c, v); };
    var D = function (c, el) { return h && h.def ? h.def(c, el) : knobDef(c); };
    var V = function (c, el) { return h && h.val ? h.val(c, el) : kv(c); };
    box.addEventListener('pointerdown', function (e) {
      var k = e.target.closest && e.target.closest('.mh-knob'); if (!k) return;
      e.preventDefault();
      var c = +k.dataset.cc;
      drag = { cc: c, y: e.clientY, v: V(c, k), el: k };
      try { k.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ }
      k.focus();
    });
    box.addEventListener('pointermove', function (e) {
      if (!drag) return;
      T(drag.cc, drag.v + (drag.y - e.clientY) / (e.shiftKey ? 6 : 1.5), drag.el);
    });
    var end = function () { drag = null; };
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
    // the wheel turns only a knob that was clicked or tabbed to: a page scroll
    // passing over the knobs must never turn the synth down (Volume / Cutoff)
    box.addEventListener('wheel', function (e) {
      var k = e.target.closest && e.target.closest('.mh-knob'); if (!k || document.activeElement !== k) return;
      e.preventDefault();
      var c = +k.dataset.cc; T(c, V(c, k) + (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 1 : 4), k);
    }, { passive: false });
    box.addEventListener('keydown', function (e) {
      var k = e.target.closest && e.target.closest('.mh-knob'); if (!k) return;
      var c = +k.dataset.cc, v = V(c, k), n = null;
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') n = v + 1;
      else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') n = v - 1;
      else if (e.key === 'PageUp') n = v + 10; else if (e.key === 'PageDown') n = v - 10;
      else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = 127;
      if (n == null) return;
      e.preventDefault(); e.stopPropagation(); T(c, n, k);
    });
    box.addEventListener('dblclick', function (e) {
      var k = e.target.closest && e.target.closest('.mh-knob'); if (!k) return;
      var c = +k.dataset.cc; T(c, D(c, k), k);
    });
  }
  function pickPart(c) {
    releaseAll();
    set('ch', c);
    if (els.ch) els.ch.value = String(c);
    if (els.chlabel) els.chlabel.textContent = c + 1;
    renderCcs(); renderControl();
  }

  function panic() {
    if (PL.playing) plPause();
    releaseAll();
    wheelsHome();
    flushHub('MIDI Hub panic');
    for (var c = 0; c < 16; c++) {
      send([0xB0 | c, 123, 0], 'raw'); send([0xB0 | c, 120, 0], 'raw'); send([0xB0 | c, 64, 0], 'raw'); send([0xE0 | c, 0, 64], 'raw');
    }
    toast('Panic: all notes & sound off on 16 channels');
  }

  // ---- rules ----
  function newRule(o) {
    var r = { id: 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), on: true, name: '', m: { type: 'cc', ch: 0, lo: 0, hi: 127 }, a: { block: false, ch: 0, num: '', add: 0, scale: 100, to: 'same' } };
    if (o) { if (o.name) r.name = o.name; if (o.m) for (var k in o.m) r.m[k] = o.m[k]; if (o.a) for (var j in o.a) r.a[j] = o.a[j]; }
    return r;
  }
  var rulePort = ''; // the port a Thru message came from, while it is in the rules
  function matches(r, d) {
    var m = r.m;
    if (m.type !== 'any' && m.type !== d.kind && !(m.type === 'at' && d.kind === 'pat')) return false;
    if (m.ch && m.ch !== d.ch + 1) return false;
    if (m.port && String(d.port || '').toLowerCase().indexOf(String(m.port).toLowerCase()) < 0) return false; // 1.3: a rule for one keyboard only
    if (d.kind === 'note' || d.kind === 'cc' || d.kind === 'pc' || d.kind === 'pat') { if (d.num < m.lo || d.num > m.hi) return false; }
    return true;
  }
  function applyRules(bytes) {
    var list = rules();
    if (!list.length || bytes[0] >= 0xF0) return [bytes];
    var d = decode(bytes);
    if (['note', 'cc', 'pc', 'pb', 'at', 'pat'].indexOf(d.kind) === -1) return [bytes];
    var kind = d.kind, c = d.ch, num = d.num, val = d.val, on = d.on, touched = false;
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (!r.on || !matches(r, { kind: kind, ch: c, num: num, val: val, port: rulePort })) continue;
      var a = r.a;
      touched = true;
      if (a.block) return [];
      if (a.ch) c = a.ch - 1;
      if (a.to && a.to !== 'same' && a.to !== kind) {
        if (a.to === 'cc') { val = kind === 'note' ? (on ? val : 0) : kind === 'pb' ? clamp(Math.round((val + 8192) / 128), 0, 127) : val; kind = 'cc'; }
        else if (a.to === 'note') { on = val > 0; kind = 'note'; }
        else if (a.to === 'pc') { if (kind === 'cc' || kind === 'at') num = val; kind = 'pc'; }
      }
      if (a.num !== '' && a.num !== null && a.num !== undefined) num = parseInt(a.num, 10);
      if (a.add) num += parseInt(a.add, 10) || 0;
      if (a.scale !== undefined && a.scale !== '' && parseInt(a.scale, 10) !== 100) val = Math.round(val * (parseInt(a.scale, 10) || 0) / 100);
      num = clamp(num, 0, 127);
    }
    if (!touched) return [bytes];
    if (kind === 'pb') { val = clamp(val, -8192, 8191) + 8192; return [[0xE0 | c, val & 127, (val >> 7) & 127]]; }
    val = clamp(val, 0, 127);
    if (kind === 'note') return [[(on ? 0x90 : 0x80) | c, num, val]];
    if (kind === 'cc') return [[0xB0 | c, num, val]];
    if (kind === 'pc') return [[0xC0 | c, num]];
    if (kind === 'at') return [[0xD0 | c, val]];
    if (kind === 'pat') return [[0xA0 | c, num, val]];
    return [bytes];
  }
  function installFilter() {
    if (!midi() || !midi().setInputFilter) return;
    midi().setInputFilter(g('rulesIn', false) ? function (b) { var r = applyRules(b); return r.length ? r[0] : null; } : null);
  }

  // ---- incoming ----
  // channels Thru left bent, so switching Key Bend off can put them back in tune
  var thruBends = {};
  App.on('midi:bendon', function (e) {
    if (e && e.on) return;
    stopBends(); sizeHome();
    Object.keys(thruBends).forEach(function (c) { if (hasOut()) send([0xE0 | +c, 0, 64], 'raw'); });
    thruBends = {};
  });
  function onRaw(d) {
    var b = d && d.bytes; if (!b || !b.length) return;
    logMsg('in', b);
    // two-way: the synth's own knobs / program changes on this Part move the screen
    if ((b[0] & 0xF0) === 0xB0 && (b[0] & 15) === ch() && b.length > 2 && allKnobs().some(function (k) { return k.cc === b[1]; })) { setKv(b[1], b[2]); paintKnob(b[1]); }
    if ((b[0] & 0xF0) === 0xC0 && (b[0] & 15) === ch() && b.length > 1) { set('prog', b[1] + 1); if (els.prog) els.prog.value = b[1] + 1; paintProg(); }
    if ((b[0] & 0xF0) === 0xB0 && (b[0] & 15) === ch() && b.length > 2 && (b[1] === 0 || b[1] === 32)) { var bk = b[1] === 0 ? 'msb' : 'lsb'; set(bk, b[2]); if (els[bk]) els[bk].value = b[2]; paintProg(); }
    if (b[0] === 0xF0 && els.rx) {
      els.rx.value = hex(b); els.rxInfo.textContent = b.length + ' bytes';
      if (b[1] === 0x7E && b[3] === 0x06 && b[4] === 0x02 && els.idReply) els.idReply.textContent = identity(b);
    }
    if (learning) {
      var dd = decode(b);
      if (['note', 'cc', 'pc', 'pb', 'at', 'pat'].indexOf(dd.kind) !== -1) {
        learning.m.type = dd.kind === 'pat' ? 'at' : dd.kind; learning.m.ch = dd.ch + 1; learning.m.lo = learning.m.hi = dd.num;
        set('rules', rules().map(function (r) { return r.id === learning.id ? learning : r; }));
        learning = null; renderRules(); toast('Learned: ' + dd.text);
      }
    }
    var t = b[0] & 0xF0, source = sourceKey(b, 'thru', d.portId);
    if (b.length > 2 && t < 0xF0 && ownKeys(d)) ownWheel(b);
    var ownsRelease = (t === 0x80 || (t === 0x90 && b[2] === 0)) && Object.prototype.hasOwnProperty.call(sentSources, source);
    hubEchoes = hubEchoes.filter(function (x) { return x.until > performance.now(); });
    var echoIndex = hubEchoes.findIndex(function (x) { return x.key === b.join(','); });
    // (never a LUMI's own message: the Hub sends a LUMI nothing, so it has no echo. With the
    // band moved an octave, a key's release looked like the echo of the key an octave below
    // let go just before it, was dropped, and that key hung on the synth, then stayed dead)
    var reflected = !ownsRelease && t !== 0x90 && echoIndex >= 0 && !/lumi/i.test(d.port || '');
    if (reflected) hubEchoes.splice(echoIndex, 1);
    if (splitLearn && t === 0x90 && b[2] > 0) { splitLearn = false; if (els.splitat) els.splitat.value = String(b[1]); toast('Split key: ' + noteName(b[1]) + ' — tap Two zones'); }
    // Key Bend off (top bar / Settings): a LUMI's key wiggle never reaches the synth
    var bendBlocked = t === 0xE0 && !(App.midi && App.midi.bendOn);
    var free = !hubSending && !reflected && !bendBlocked && hasOut() && !/lumi/i.test(hubOutName() || '');
    // LUMI PLAYS THE SYNTH (below), on every page, by the one switch (js/rig.js: the LUMI
    // plays soundLAB | Synth | Both) and by that path only: never the raw Thru path (its MPE
    // channels would land on sixteen Parts). Thru never sends a synth's OWN keys back to it
    // (they played twice: once by the synth, once by the note that came back) unless
    // midihub.loop says the synth's Local Control is off.
    var lb = lumiMsg(d, b);
    if (lb !== null) {
      if (lb && t === 0x90 && b[2] > 0 && rig() && rig().nudge) rig().nudge();
      // (a page of drum pads plays the keys itself: js/rig.js taken(); what is still down on the synth is let go there)
      if (lb && free && ((lumiPlays() && !(rig() && rig().taken && rig().taken(d.port))) || lumiHolds(lb, d.portId))) lumiForward(lb, d);
    }
    else if (!free || !g('thru', false) || (ownKeys(d) && (!g('loop', false) || b[0] >= 0xF0))) { /* not passed on */ }
    else if (t === 0xE0 && App.scaleLock && App.scaleLock.on) thruBend(b, d);
    // ONE CLOCK (3.0, js/clock.js): while soundLAB sends its tempo to the synth, another
    // device's clock and its start / continue / stop are not passed on to it (two clocks on
    // one cable make the tempo jump; soundLAB's own ticks coming back would go round)
    else if ((b[0] === 0xF8 || b[0] === 0xFA || b[0] === 0xFB || b[0] === 0xFC) && clockOn()) { /* not passed on */ }
    else if (b[0] !== 0xFE) forward(b, d);
  }
  // this port is the keyboard of the very synth the Hub plays. Its keys go back to it only
  // with "Its own keys too" (midihub.loop: the synth's Local Control is off), and then only
  // channel messages: never its SysEx answers or its clock.
  function ownKeys(d) { var r = rig(); return !!(r && r.ownKeys && r.ownKeys((d && d.port) || '', hubOutName())); }
  function forwards(name) {
    if (g('thru', false) !== true) return false;
    var info = outInfo();
    if (info.none || /lumi/i.test(info.name || '')) return false;
    return g('loop', false) === true || !ownKeys({ port: name });
  }
  function forward(b, d) {
    var t = b[0] & 0xF0;
    if (t === 0xE0) { if (b[1] === 0 && b[2] === 64) delete thruBends[b[0] & 15]; else thruBends[b[0] & 15] = true; }
    rulePort = d.port || '';
    try {
      send(b, 'thru', d.portId);
      // a key split: the hold pedal reaches every zone's Part (CC 64 has no key to split on)
      var sp = splitSpec();
      if (sp && sp.on !== false && sp.sus !== false && t === 0xB0 && b[1] === 64 && (!sp.port || String(d.port || '').toLowerCase().indexOf(sp.port.toLowerCase()) >= 0)) {
        sp.parts.forEach(function (part) { if (part - 1 !== (b[0] & 15)) send([0xB0 | (part - 1), 64, b[2]], 'thru', d.portId); });
      }
    } finally { rulePort = ''; }
  }

  // ---- LUMI PLAYS THE SYNTH (2.6.6, the owner: "make the synth tab treat the LUMI
  // keys as a controller for the MODX"). A LUMI's keys play the synth on this Hub's output
  // like the synth's own keys. The LUMI's MPE channels fold into one. The hold pedal goes
  // too, a bend only while Key Bend is on, and pressing a key as the owner picked (3.5, off
  // at first); CC 74 (the MODX's cutoff) never. Rules (a key split) still apply. Its octave buttons
  // move the notes it sends; the bright frame on the MODX Wave page's keys shows where its
  // two octaves sit (js/modxwave.js).
  // WHICH CHANNELS (2.7, the owner: "it registers ... but no sound from mod"): 2.6.6 sent
  // channel 1 only, believing the MODX's Multi mode plays every Keyboard Control Part
  // from it. It does not: over USB in Multi mode (the MODX's default) Part N hears only
  // channel N, Keyboard Control or not (Yamaha's Bad Mister: "each KBD CTRL will receive
  // MIDI In on the Channel corresponding to its Part Number"; only the MODX's own keys
  // and its USB TO DEVICE port play them all). So channel 1 reached Part 1 alone, muted
  // in his Performance. Now each LUMI message goes to the channel of EVERY Part the
  // MODX's own keys play (App.modx.keyParts, js/modx.js) and the MODX filters by each
  // Part's key range, Note Shift, Mute and Scene, as for its keys. A MODX whose sound is
  // not known yet: channels 1-8 for the third of a second the reading takes. Another
  // synth, or a key split on the Hub (its Rules route the zones): channel 1 as before.
  // A key's release, a pedal-up and a held note go to the channels its press went to
  // (lumiSent). ----
  // 3.0: the switch and the "right now" are js/rig.js's (every page; only into an output
  // soundLAB may trust, else the LUMI plays soundLAB: never a silent LUMI)
  function lumiPlaysOn() { var r = rig(); return r && r.keys ? r.keys() !== 'app' : g('lumiPlays', true) !== false; }
  function lumiPlays() { var r = rig(); return r && r.keysToSynth ? r.keysToSynth() : lumiPlaysOn(); }
  // null = not a LUMI channel message; false = a LUMI message the synth never gets;
  // else the bytes to send (channel 1 here; lumiForward picks the channels)
  function lumiMsg(d, b) {
    var t = b[0] & 0xF0;
    if (t < 0x80 || t > 0xE0 || !/lumi/i.test((d && d.port) || '')) return null;
    if (t === 0x80 || t === 0x90 || t === 0xE0) return [t, b[1], b[2]];
    if (t === 0xB0 && b[1] === 64) return [0xB0, 64, b[2]];
    if (t === 0xA0 && pressTo() !== 'off') return [t, b[1], b[2]];
    if (t === 0xD0 && pressTo() !== 'off') return [t, App.midi.heldNote(d.portId, b[0] & 15), b[1]];   // (the key down on that channel)
    return false;
  }
  var lumiSent = Object.create(null);   // a LUMI key / the hold pedal down -> the channels it went to
  var lumiNote = Object.create(null);   // a LUMI key down -> the note it went out as (moved by lumiShift)
  function lumiKey(lb, portId) { return (portId == null ? '' : String(portId)) + '|' + ((lb[0] & 0xF0) === 0xB0 ? 'cc' : 'n') + lb[1]; }
  function lumiOff(lb) { var t = lb[0] & 0xF0; return t === 0x80 || (t === 0x90 && lb[2] === 0) || (t === 0xB0 && lb[2] === 0); }
  function lumiHolds(lb, portId) { return !!lb && lumiOff(lb) && !!lumiSent[lumiKey(lb, portId)]; }
  // the channels (0-15) a LUMI message goes to now (see WHICH CHANNELS above)
  function lumiChannels(d) {
    var sp = splitSpec(), port = String((d && d.port) || '').toLowerCase();
    if (sp && sp.on !== false && (!sp.port || port.indexOf(sp.port.toLowerCase()) >= 0)) return [0];
    var parts = App.modx ? App.modx.keyParts() : null;
    if (parts === 'all') return [0, 1, 2, 3, 4, 5, 6, 7];
    return parts && parts.length ? parts.map(function (n) { return n - 1; }) : [0];
  }
  function lumiForward(lb, d) {
    var t = lb[0] & 0xF0, key = lumiKey(lb, d.portId), chs, n = lb[1], v = lb[2];
    if (t === 0xE0) { lumiTurn(d); return; }
    if (t === 0xA0 || t === 0xD0) { lumiPress(key, v, d); return; }
    if (lumiOff(lb)) {
      chs = lumiSent[key] || [0]; delete lumiSent[key]; if (t !== 0xB0) pressing(key, 0);
      // a release goes to the note its press went out as, even after the band moved
      if (t !== 0xB0) { n = key in lumiNote ? lumiNote[key] : n + 12 * lumiShift(); delete lumiNote[key]; }
    }
    else {
      chs = lumiChannels(d);
      if (t === 0x90) {
        v = App.lumiTouch ? App.lumiTouch.hit(v) : v; pressing(key, 0, true);
        lumiBendsFresh(chs, d); unpace('bend', true);
        n = key in lumiNote ? lumiNote[key] : n + 12 * lumiShift();
        lumiNote[key] = n;
      }
      // a key pressed again before its release (or a pedal pressed twice) keeps every channel it is down on
      if (lumiSent[key]) chs = lumiSent[key].concat(chs.filter(function (c) { return lumiSent[key].indexOf(c) < 0; }));
      lumiSent[key] = chs.slice();
    }
    if (n < 0 || n > 127) return;
    if (t !== 0xB0) keyNow(n, t === 0x90 && v > 0);
    chs.forEach(function (c) { forward([t | c, n, v], d); });
  }
  // A key of the keyboard on the MODX Wave page (3.1), pressed with the mouse or a finger: it plays like one of the
  // synth's own keys, on every Part they play. vel 0 = let go. false = there is no synth to play it on.
  // who = another player that holds notes of its own (3.6: 'voice'): the same note of two players sounds until both let go.
  var tapped = Object.create(null);
  function playKey(n, vel, who) {
    var o = outInfo(), chs, k = (who || '') + n; if (vel && (o.none || !o.trusted || /lumi/i.test(o.name))) return false;
    chs = vel ? lumiChannels({ port: '' }) : tapped[k]; if (!chs) return false;
    if (vel) tapped[k] = chs; else delete tapped[k];
    keyNow(n, vel > 0); if (vel) pressOver();
    chs.forEach(function (c) { forward([(vel ? 0x90 : 0x80) | c, n, vel || 0], { port: '', portId: who }); });
    return true;
  }
  // MY VOICE ON THE SYNTH (3.6, js/voiceplay.js; its notes are playKey's). Its slides and vibrato are a bend in half steps,
  // in each Part's own range; 0 = back to where a LUMI key holds it. Its loudness is Expression, on top of the hand and a
  // pressed key; null = all of it again. false = there is no synth to play
  function voiceBend(s, now) {
    var chs = lumiChannels({ port: '' }), d = { port: '' }; if (!synthThere()) return false;
    if (s) bendParts(chs, s, d, now, 'voice'); else bendTo(chs, lumiBendWant(), d, true, 'voice');
    return true;
  }
  function voiceLoud(v) { v = v == null ? 1 : v; if (!synthThere() || v === sung) return; sung = v; ctlOut('expr', 'voice', v === 1); }
  // ---- MOVE THE LUMI (2.8.3, the owner: "give me key controls here to move it around.
  // snap to Cs"): the bright frame on the MODX Wave page's keys moves the LUMI's two octaves
  // on the synth by whole octaves (C to B, so it always starts on a C). soundLAB never presses
  // the LUMI's own octave buttons (it sends a LUMI nothing but its lights), so the Hub moves
  // the notes it plays on the synth: every LUMI note goes out lumiShift() octaves away (the hold
  // pedal and the bend as they are). midihub.lumiOct = the octaves asked for (kept);
  // lumiShift() = that, held so the LUMI's window now (App.midi.range(), which its own octave
  // buttons still move) stays inside the synth's notes 0-127. Bus 'midihub:lumishift'
  // {oct}; SLMidiHub.api.lumiShift(oct?) / lumiShiftRoom().
  function lumiShiftRoom() {
    var r = App.midi && App.midi.range ? App.midi.range() : { lo: 48, hi: 71 };
    return { min: -Math.floor(r.lo / 12), max: Math.floor((127 - r.hi) / 12) };
  }
  function lumiShift() {
    var o = parseInt(g('lumiOct', 0), 10), room = lumiShiftRoom();
    return Math.max(room.min, Math.min(room.max, isFinite(o) ? o : 0));
  }
  function setLumiShift(o) {
    var room = lumiShiftRoom(), was = lumiShift();
    o = Math.max(room.min, Math.min(room.max, Math.round(+o || 0)));
    set('lumiOct', o);
    if (o !== was) App.emit('midihub:lumishift', { oct: o });
    return o;
  }
  // ---- THE LUMI'S BEND ON THE SYNTH (2.7.5, the owner: "key bend needs to work in the
  // synth control from lumi"; 3.4: "lumi key pitch bend to apply to the mod x pitch wheel";
  // 3.5: "a variable amount and a variable bend curve"). A slid LUMI key turns the synth's
  // pitch wheel: js/lumitouch.js says where the wheel would stand for that key (-1 to 1, a
  // slide all the way = a full turn, through the owner's own line), and every Part gets the
  // same number, as from the wheel itself: each bends as far as its own sound says, or all
  // of them as far as the owner picked (HOW FAR, below). Scale Lock on: in half steps, only
  // onto scale notes, and it glides there (App.midi.scaleBend + glide, js/midi.js), never to
  // one the Parts cannot reach. The synth has one bend per Part: the LUMI key that moved last
  // speaks for all of them (its MPE channels fold).
  var FLAT = { x: 0, v: 0 };
  var lumiBends = new Map(), lumiAims = {}, lumiBendNow = 0, lumiWant = FLAT, thruNow = {}, thruAims = {};
  function locked() { return !!(App.scaleLock && App.scaleLock.on); }
  function partBend(c) { var r = App.modx && App.modx.bendRange(c + 1), s = sizedNow(c); return s ? { up: s.n, down: -s.n, on: !r || r.on !== false } : r || { up: 2, down: -2 }; }
  // how far every Part that hears bends can go (the scale glide stays inside it)
  function bendRoom(chs) {
    var up = 24, down = -48;
    chs.forEach(function (c) { var r = partBend(c); if (r.on === false) return; up = Math.min(up, r.up); down = Math.max(down, r.down); });
    return { up: up, down: down };
  }
  // half steps -> the 14-bit bend a synth with range r plays them at (clamped to it)
  function bendValue(s, r) {
    var v = s > 0 ? (r.up > 0 ? 8192 + s / r.up * 8191 : 8192) : s < 0 ? (r.down < 0 ? 8192 - s / r.down * 8192 : 8192) : 8192;
    return Math.max(0, Math.min(16383, Math.round(v)));
  }
  function bendParts(chs, s, d, now, from) {
    var room = bendRoom(chs);
    lumiBendNow = s;
    paced('bend', chs.length, function () { bendOut(chs, function (c) { return bendValue(s, partBend(c)); }, d); }, now);
    moved('bend', s > 0 ? s / (room.up || 1) : s < 0 ? -s / (room.down || -1) : 0, from || 'lumi', s);
  }
  // bent = the bend each channel has from here (none: in tune). Nothing is sent twice, and a Part that is no longer played
  // (another Scene, another sound) goes back in tune
  var bent = {};
  function bendOut(chs, of, d) {
    var out = function (c, v) { if ((bent[c] === undefined ? 8192 : bent[c]) === v) return; bent[c] = v; byWheel([0xE0 | c, v & 127, v >> 7], d); };
    App.midi.onScale(function () {
      chs.forEach(function (c) { out(c, of(c)); });
      Object.keys(bent).forEach(function (c) { if (bent[c] !== 8192 && chs.indexOf(+c) < 0) out(+c, 8192); });
    });
  }
  // A CABLE IS NARROW (3.4): a 5-pin MIDI cable carries about a thousand messages a second. One finger on a LUMI key sends
  // up to a hundred bends in that time, each goes to every Part the keys play, and the notes behind them came late. So what
  // only moves (a bend, a wheel) leaves at most once in 10 ms (20 with eight Parts), always with its newest value, and the
  // last one always goes out. now = at once, in place of what waits (before a note, or when the page goes away). In a
  // hidden window timers sleep: nothing waits there.
  var paces = {};
  function paced(key, parts, fn, now) {
    var p = paces[key] || (paces[key] = { at: -1e9, t: 0, fn: null }), wait = p.at + Math.max(10, parts * 2.5) - performance.now();
    var go = function () { var f = p.fn; p.t = 0; p.fn = null; p.at = performance.now(); if (f) f(); };
    p.fn = fn;
    if (now || wait <= 0 || document.hidden) { clearTimeout(p.t); go(); } else if (!p.t) p.t = setTimeout(go, wait);
  }
  // what waits: sent now, or never
  function unpace(key, send) { var p = paces[key], f = p && p.fn; if (!f) return; clearTimeout(p.t); p.t = 0; p.fn = null; if (send) { p.at = performance.now(); f(); } }
  function lumiTurn(d) {
    var m = App.midi, ch = d.bytes[0] & 15, src = String(d.portId) + '|' + ch, chs = lumiChannels(d), x = App.lumiTouch.turnOf(d.portId, ch), room, v, note = m.heldNote(d.portId, ch);
    sizeParts(chs); room = bendRoom(chs); v = halfSteps(x, room);
    if (locked()) v = lumiAims[src] = m.scaleBend(note, v, room, lumiAims[src]);
    lumiBends.delete(src);
    if (locked() ? v : x) lumiBends.set(src, { x: x, v: v, note: note });
    lumiWant = lumiBendWant();
    if (locked()) m.glide('hub:lumi', lumiBendNow, lumiWant.v, function (s) { bendParts(chs, s, d); });
    else { m.glide('hub:lumi', 0, null); bendTo(chs, lumiWant, d); }
  }
  function lumiBendWant() { var want = FLAT; lumiBends.forEach(function (b) { want = b; }); return want; }   // the key that moved last
  // x = where the wheel stands, v = the half steps that is: with Scale Lock on the half steps count, else the wheel
  function bendTo(chs, w, d, now, from) { if (locked()) bendParts(chs, w.v, d, now, from); else bendRaw(chs, w.x, w.v, now, d, from || 'lumi'); }
  // a new key starts in tune: a key let go no longer bends the synth (a LUMI need not
  // send its bend back to the middle when a slid key comes up, and its next key may
  // reuse that channel), so before the next key sounds that bend goes, at once (no
  // glide); a key still held keeps its own
  function lumiBendsFresh(chs, d) {
    if (!lumiBends.size) return;
    var m = App.midi;
    lumiBends.forEach(function (b, src) {
      var i = src.lastIndexOf('|');
      if (b.note == null || m.heldNotes(src.slice(0, i), +src.slice(i + 1)).indexOf(b.note) < 0) { lumiBends.delete(src); delete lumiAims[src]; }
    });
    var want = lumiBendWant();
    if (want.x === lumiWant.x && want.v === lumiWant.v) return;
    lumiWant = want; m.glide('hub:lumi', 0, null); bendTo(chs, want, d, true);
  }
  // ---- HOW FAR (3.5). A full turn of a pitch wheel is as far as each Part's own sound says, mostly 2 half steps. With an
  // amount picked (App.lumiTouch.n, 1 to 12) the Parts the keys play are told it right before the first bend, and again when
  // the sound or the amount changed or nothing was bent for half a minute: MIDI's own message for it (registered parameter
  // 0, "pitch bend sensitivity"; a MODX Part takes 0 to 24). It is a setting of the sound in the synth's edit memory, so the
  // synth's own wheel goes as far too, and STORE on the synth would keep it: it goes back, to the Part's own number where
  // soundLAB has read it and else to the usual 2, when "as the sound says" is picked again, when Key Bend goes off and when
  // soundLAB is closed. A Part whose sound does not bend at all (drums) stays so. It is a LUMI's setting: without one, and
  // with Key Bend off, nothing is told. (While the MODX Wave program is linked soundLAB does not know the Parts' own numbers.)
  var sized = {}, sizedFor = '', sizedAt = -1e9, sizeWait = 0;
  function soundNow() { return App.modx ? App.modx.sound : ''; }
  function sizedNow(c) { return sized[c] && sizedFor === soundNow() ? sized[c] : null; }
  function tellSize(c, n) { [[101, 0], [100, 0], [6, n], [101, 127], [100, 127]].forEach(function (x) { byWheel([0xB0 | c, x[0], x[1]], { port: '' }); }); }
  function sizeParts(chs) {
    var t = App.lumiTouch, n = t && App.midi.bendOn && t.here() ? t.n : null, at = performance.now(), old = at - sizedAt > 30000, x = App.modx;
    if (n === null) { sizeHome(); return; }
    if (sizedFor !== soundNow()) { sized = {}; sizedFor = soundNow(); }
    // (a sound soundLAB is just reading: a moment later its own numbers are known, and can go back)
    if (x && !x.yielding() && x.keyParts() === 'all') { if (!sizeWait) sizeWait = at; if (at - sizeWait < 3000) return; } else sizeWait = 0;
    sizedAt = at;
    chs.forEach(function (c) {
      var was = sized[c], r = x ? x.bendRange(c + 1) : null, mine = was && r && r.up === was.n && r.down === -was.n;
      if ((was && was.n === n && !old) || (r && !mine && ((!r.up && !r.down) || (!was && r.up === n && r.down === -n)))) return;
      sized[c] = { n: n, own: r && !mine ? r : was ? was.own : null };
      tellSize(c, n);
    });
  }
  function sizeHome() {
    var l = Object.keys(sized || {}), here = l.length && sizedFor === soundNow() && synthThere(); if (!l.length) return;
    if (here) l.forEach(function (c) {
      var o = sized[c].own; if (o && (o.up < 0 || o.up !== -o.down) && App.modx.bendBack(+c + 1, o)) return;
      tellSize(+c, o ? clamp(Math.abs(o.up), 0, 24) : 2);
    });
    sized = {}; sizedAt = -1e9;
  }
  // as far as the sound itself bends: the least and the most of the Parts the keys play, in half steps. null = not known
  function bendFar() {
    var x = App.modx, l = []; if (!x) return null;
    wheelChannels().forEach(function (c) { var s = sizedNow(c), r = s ? s.own : x.bendRange(c + 1), n = r && r.on !== false ? Math.max(Math.abs(r.up), Math.abs(r.down)) : 0; if (n) l.push(n); });
    return l.length ? [Math.min.apply(0, l), Math.max.apply(0, l)] : null;
  }
  // another sound (or the same one anew): its Parts have their own numbers again
  function soundGone() { sized = {}; }

  // Thru under Scale Lock: a bend is not thrown away any more; what it plays on the synth
  // (in that channel's range) lands on the scale and glides there. Lock off: as it came.
  function thruBend(b, d) {
    var m = App.midi, c = b[0] & 15, r = partBend(c), raw = ((b[2] << 7) | b[1]) - 8192;
    var semis = raw >= 0 ? raw / 8191 * r.up : -raw / 8192 * r.down;
    var to = thruAims[c] = m.scaleBend(m.heldNote(d.portId, c), semis, r, thruAims[c]);
    m.glide('hub:thru' + c, thruNow[c] || 0, to, function (v) {
      thruNow[c] = v;
      var x = bendValue(v, r);
      m.onScale(function () { forward([0xE0 | c, x & 127, x >> 7], d); });
    });
  }
  // Key Bend off, a flush, a new scale: no glide keeps bending after the synth was reset
  function stopBends() {
    var m = App.midi;
    if (m && m.stopGlides) m.stopGlides('hub:');
    if (lumiBends) lumiBends.clear();
    unpace('bend'); bent = {}; wheelAim = undefined;
    lumiAims = {}; lumiBendNow = 0; lumiWant = FLAT; thruNow = {}; thruAims = {};
    moved('bend', 0, 'flush', 0);
  }

  // ---- THE WHEELS (3.4, the owner: "add a pitch wheel and expression wheel slider"): Bend, Mod and Expression beside the keys
  // of the MODX Wave page (js/modxwave.js). They play like the synth's own wheels and its pedal: to every Part its keys play,
  // and the Bend wheel all the way up is as far as each Part's own sound bends. Scale Lock on: it goes from scale note to
  // scale note, as a LUMI's bend does. `at` = where a wheel stands: bend -1..1 (0 = in tune), mod and expr 0..1 (at rest
  // mod is down and expr is up). They follow the synth's own wheels and a LUMI's bend, and say so:
  // 'midihub:wheel' {id, at, semis (bend: half steps), from: 'screen' | 'lumi' | 'voice' | 'synth' | 'hub' | 'flush'}.
  // What was set on the screen goes back to rest when the page is left (wheelsHome): a MODX that stays quiet because of a
  // wheel nobody can see any more looks broken. hand = where a hand left Mod and Expression; a pressed LUMI key adds to it.
  var CTL = { mod: 1, expr: 11 }, REST = { bend: 0, mod: 0, expr: 1 };
  var wheelAt = { bend: { at: 0, semis: 0, from: '' }, mod: { at: 0, from: '' }, expr: { at: 1, from: '' } };
  var turned = { mod: {}, expr: {} };      // channel -> the value soundLAB left there
  var hand = { mod: 0, expr: 1 }, pressed = { mod: 0, expr: 1 }, sung = 1;      // (sung: how loud the voice is that plays)
  var wheelAim, wheelOut = '', downKeys = [], lastKey = null;
  function moved(id, at, from, semis) {
    var w = wheelAt && wheelAt[id]; at = clamp(at, -1, 1); semis = semis || 0;
    if (!w || w.at === at && (w.semis || 0) === semis) return;
    w.at = at; w.from = from; if (id === 'bend') w.semis = semis;
    App.emit('midihub:wheel', { id: id, at: at, semis: semis, from: from });
  }
  // the key a bend works on (Scale Lock): the one pressed last of those still down, else the last one played
  function keyNow(n, on) { var i = downKeys.indexOf(n); if (i >= 0) downKeys.splice(i, 1); if (on) { downKeys.push(n); lastKey = n; } }
  function wheelChannels() {
    var sp = splitSpec(), l;
    if (!sp || sp.on === false) return lumiChannels({ port: '' });
    l = [0]; sp.parts.forEach(function (p) { if (l.indexOf(p - 1) < 0) l.push(p - 1); }); return l;
  }
  function halfSteps(x, room) { return x > 0 ? x * room.up : x < 0 ? -x * room.down : 0; }
  // wheeling = these bytes are the wheels' (or a LUMI's bend): they have said themselves where they stand
  var wheeling = false;
  function byWheel(b, d) { wheeling = true; try { forward(b, d); } finally { wheeling = false; } }
  // what else moves the three on their way to the synth: a slider of the MIDI page, a saved sound, another keyboard (Thru)
  function wheelFollow(b) {
    var t = b[0] & 0xF0, c = b[0] & 15, v, id = t === 0xB0 ? (b[1] === CTL.mod ? 'mod' : b[1] === CTL.expr ? 'expr' : '') : '';
    if ((!id && t !== 0xE0) || wheelChannels().indexOf(c) < 0) return;
    if (id) { hand[id] = b[2] / 127; moved(id, hand[id], 'hub'); return; }
    v = ((b[2] << 7) | b[1]) - 8192; v /= v > 0 ? 8191 : 8192; moved('bend', v, 'hub', halfSteps(v, partBend(c)));
  }
  function synthThere() { var o = outInfo(); return !(o.none || !o.trusted || /lumi/i.test(o.name || '')); }
  // at null = let go: Bend springs back, Mod and Expression stay. now = at once. false = there is no synth to play
  function wheel(id, at, now) {
    if (!synthThere()) { if (id === 'bend') stopBends(); return false; }
    if (id === 'bend') { if (at == null) bendHome(now); else bendWheel(clamp(at, -1, 1)); return true; }
    if (at != null) { hand[id] = clamp(at, 0, 1); ctlOut(id, 'screen', now); }
    return true;
  }
  // Mod and Expression on their way out: what the hand set, and a pressed LUMI key on top of it (more Mod, or how much of
  // the Expression is there)
  function ctlOut(id, from, now) {
    var set = turned[id], at = id === 'mod' ? Math.max(hand.mod, pressed.mod) : hand.expr * pressed.expr * sung, v = Math.round(at * 127);
    wheelChannels().forEach(function (c) { if (!(c in set)) set[c] = -1; });
    paced(id, Object.keys(set).length, function () { Object.keys(set).forEach(function (c) { if (set[c] !== v) { set[c] = v; byWheel([0xB0 | +c, CTL[id], v], { port: '' }); } }); }, now);
    if (at === REST[id]) turned[id] = {};
    moved(id, at, from);
  }
  function bendWheel(x) {
    var m = App.midi, chs = wheelChannels(), room, s;
    sizeParts(chs); room = bendRoom(chs); s = halfSteps(x, room); m.glide('hub:wheel', 0, null);
    if (locked()) {
      wheelAim = m.scaleBend(downKeys.length ? downKeys[downKeys.length - 1] : lastKey, s, room, wheelAim);
      m.glide('hub:lumi', lumiBendNow, wheelAim, function (v) { bendParts(chs, v, { port: '' }, false, 'screen'); });
    } else { m.glide('hub:lumi', 0, null); bendRaw(chs, x, s); }
  }
  // the same number to every Part, as from the synth's own wheel: each bends as far as its own range says
  function bendRaw(chs, x, s, now, d, from) {
    var v = clamp(Math.round(8192 + x * (x > 0 ? 8191 : 8192)), 0, 16383);
    lumiBendNow = s;
    paced('bend', chs.length, function () { bendOut(chs, function () { return v; }, d || { port: '' }); }, now);
    moved('bend', x, from || 'screen', s);
  }
  // let go: back to the middle in a twentieth of a second, or to the bend a LUMI key still holds
  function bendHome(now) {
    var m = App.midi, chs = wheelChannels(), room = bendRoom(chs), x = wheelAt.bend.at, d = { port: '' };
    wheelAim = undefined; m.glide('hub:wheel', 0, null);
    if (now || !x) { m.glide('hub:lumi', 0, null); bendTo(chs, lumiBendWant(), d, true, 'screen'); }
    else if (locked()) m.glide('hub:lumi', lumiBendNow, lumiBendWant().v, function (v) { bendParts(chs, v, d, false, 'screen'); });
    else m.glide('hub:wheel', x, 0, function (v) { if (v) bendRaw(chs, v, halfSteps(v, room)); else bendTo(chs, lumiBendWant(), d, true, 'screen'); });
  }
  function wheelsHome() {
    if (wheelAt.bend.at && wheelAt.bend.from === 'screen') wheel('bend', null, true);
    hand = { mod: 0, expr: 1 }; pressed = { mod: 0, expr: 1 }; sung = 1;
    ['mod', 'expr'].forEach(function (id) {
      var set = turned[id], l = Object.keys(set), v = REST[id] * 127; if (!l.length) return;
      unpace(id); turned[id] = {};
      if (synthThere()) l.forEach(function (c) { if (set[c] !== v) byWheel([0xB0 | +c, CTL[id], v], { port: '' }); });
      moved(id, REST[id], 'screen');
    });
  }
  // what the synth's own wheels, its pedal and its keys do: the wheels on the screen follow, and nothing is sent back
  function ownWheel(b) {
    var t = b[0] & 0xF0, v, id;
    if (t === 0xE0) { v = ((b[2] << 7) | b[1]) - 8192; v /= v > 0 ? 8191 : 8192; moved('bend', v, 'synth', halfSteps(v, bendRoom(wheelChannels()))); }
    else if (t === 0xB0 && (id = b[1] === CTL.mod ? 'mod' : b[1] === CTL.expr ? 'expr' : '')) { unpace(id); turned[id] = {}; hand[id] = b[2] / 127; moved(id, hand[id], 'synth'); }
    else if (t === 0x90 || t === 0x80) { keyNow(b[1], t === 0x90 && b[2] > 0); if (t === 0x90 && b[2] > 0) pressOver(); }
    else if (t === 0xC0) soundGone();
  }

  // ---- PRESSING A LUMI KEY (3.5), after it is down: the owner picks what it does (js/lumitouch.js). vibrato = the Mod wheel
  // (what it does in most sounds), louder = Expression: a key starts softer and swells as it is pressed, bend = up, as far as
  // a slide (lumiTurn), own = aftertouch: what the sound itself does with it. A synth has one of each per Part, and a MODX hears
  // no pressure of single keys from outside: the key pressed hardest speaks for all. The wheels on the screen turn with it.
  var presses = new Map(), pressT = 0, afterAt = {};
  function pressTo() { return App.lumiTouch ? App.lumiTouch.get('press').to : 'off'; }
  function lumiDown() { for (var k in lumiSent) if (k.indexOf('|n') >= 0) return true; return false; }
  function lumiPress(key, v, d) {
    if (App.lumiTouch.pressBends()) { if (App.midi.bendOn) lumiTurn(d); return; }
    pressing(key, v);
  }
  // v = how hard the key is pressed now (0: let go); start = it goes down this moment
  function pressing(key, v, start) {
    var to = pressTo(), top = 0; if (to === 'off' || to === 'bend') return;
    if (v > 0) presses.set(key, v); else presses.delete(key);
    presses.forEach(function (x) { top = Math.max(top, x); }); clearTimeout(pressT);
    if (to === 'vibrato') pressSet('mod', App.lumiTouch.press(top));
    else if (to === 'own') afterTouch(Math.round(127 * App.lumiTouch.press(top)));
    // a key let go rings out as loud as it was; three seconds later, or as soon as another keyboard plays, all of it is there again
    else if (start || lumiDown()) pressSet('expr', App.lumiTouch.press(top), start); else pressT = setTimeout(pressOver, 3000);
  }
  function pressSet(id, v, now) { if (pressed[id] === v) return; pressed[id] = v; ctlOut(id, 'lumi', now); }
  function pressOver() { if (pressed.expr < 1 && !lumiDown()) pressSet('expr', 1, true); }
  function afterTouch(v, now) {
    wheelChannels().forEach(function (c) { if (!(c in afterAt)) afterAt[c] = 0; });
    paced('after', Object.keys(afterAt).length, function () { Object.keys(afterAt).forEach(function (c) { if (afterAt[c] !== v) { afterAt[c] = v; byWheel([0xD0 | +c, v], { port: '' }); } }); if (!v) afterAt = {}; }, now);
  }
  function pressHome() { if (!presses) return; presses.clear(); clearTimeout(pressT); if (synthThere()) { pressSet('mod', 0, true); pressSet('expr', 1, true); if (Object.keys(afterAt).length) afterTouch(0, true); } else pressed = { mod: 0, expr: 1 }; }
  function setLumiPlays(on) {
    on = !!on;
    if (on === lumiPlaysOn()) return on;
    var r = rig();
    if (r && r.keys) { r.keys(on ? 'synth' : 'app'); return on; }
    if (!on) flushHub('LUMI plays the synth: off');
    set('lumiPlays', on);
    App.emit('midihub:lumiplays', { on: on });
    return on;
  }

  // ---- KEY SPLIT (1.3, docs/SYNTH-TAB-PLAN.md): zones of one keyboard -> Parts, as Rules tagged split ----
  // spec {at, at2|null, parts:[lowPart, midPart], port, sus, on}: notes below `at` go to parts[0]
  // (a second point `at2` makes a middle zone -> parts[1]); notes at/above the top point stay as
  // played. Only note on/off is re-channeled; CC 64 is copied to the zone Parts (above).
  var splitLearn = false;
  function splitSpec() { var s = g('split', null); return s && typeof s.at === 'number' && Array.isArray(s.parts) ? s : null; }
  function splitRules() { return rules().filter(function (r) { return r.split; }); }
  function defaultSplitPort() { var m = midi(), ins = m && m.inputsHeard ? m.inputsHeard : []; return ins.some(function (p) { return /lumi/i.test(p.name || ''); }) ? 'LUMI' : ''; }
  function setSplit(spec) {
    var keep = rules().filter(function (r) { return !r.split; });
    if (spec && typeof spec.at === 'number') {
      var at = clamp(Math.round(spec.at), 1, 127), at2 = spec.at2 != null && spec.at2 > at ? clamp(Math.round(spec.at2), at + 1, 127) : null;
      var parts = [clamp(parseInt(spec.parts && spec.parts[0], 10) || 2, 1, 16), clamp(parseInt(spec.parts && spec.parts[1], 10) || 3, 1, 16)];
      var port = typeof spec.port === 'string' ? spec.port : defaultSplitPort(), on = spec.on !== false;
      var zones = at2 ? [{ lo: 0, hi: at - 1, ch: parts[0] }, { lo: at, hi: at2 - 1, ch: parts[1] }] : [{ lo: 0, hi: at - 1, ch: parts[0] }];
      zones.forEach(function (z) {
        var r = newRule({ name: 'Split: ' + noteName(z.lo) + '–' + noteName(z.hi) + ' → ' + partLabel() + ' ' + z.ch, m: { type: 'note', ch: 0, lo: z.lo, hi: z.hi, port: port }, a: { ch: z.ch } });
        r.split = true; r.on = on; keep.push(r);
      });
      set('split', { at: at, at2: at2, parts: at2 ? parts : [parts[0]], port: port, sus: spec.sus !== false, on: on });
    } else set('split', null);
    set('rules', keep);
    if (els.rules) { renderRules(); paintSplit(); }
    App.emit('midihub:split', { split: splitSpec() });
    return splitSpec();
  }
  function enableSplit(on) { var s = splitSpec(); if (!s) return null; s.on = !!on; return setSplit(s); }
  function splitText(s) { s = s || splitSpec(); if (!s) return 'No split'; return (s.on === false ? 'Split off: ' : 'Split: ') + 'below ' + noteName(s.at) + ' → ' + partLabel() + ' ' + s.parts[0] + (s.at2 ? ', ' + noteName(s.at) + '–' + noteName(s.at2 - 1) + ' → ' + partLabel() + ' ' + s.parts[1] : '') + (s.port ? ' (' + s.port + ' only)' : ''); }
  function paintSplit() { if (els.splitinfo) els.splitinfo.textContent = splitText(); if (els.splitoff) els.splitoff.hidden = !splitSpec(); }
  function identity(b) {
    var mf = { 0x43: 'Yamaha', 0x41: 'Roland', 0x42: 'Korg', 0x47: 'Akai', 0x00: 'extended id' }[b[5]] || ('mfr ' + hex([b[5]]));
    return mf + ' · family ' + hex(b.slice(6, 8)) + ' · model ' + hex(b.slice(8, 10)) + ' · version ' + hex(b.slice(10, 14)) + '  [' + hex(b) + ']';
  }

  // ---- monitor ----
  function logMsg(dir, b) {
    var d = decode(b);
    if (els.ledIn) {
      var led = dir === 'in' ? els.ledIn : els.ledOut, lab = dir === 'in' ? els.lastIn : els.lastOut;
      led.classList.add('lit'); clearTimeout(led._t); led._t = setTimeout(function () { led.classList.remove('lit'); }, 90);
      lab.textContent = (d.ch !== undefined ? 'ch' + (d.ch + 1) + ' ' : '') + d.text;
    }
    if (!els.mon || monPaused) return;
    if (d.kind === 'clock' && !els.monClock.checked) return;
    if (d.kind === 'as' && !els.monAS.checked) return;
    if (dir === 'in' && !els.monIn.checked) return;
    if (dir === 'out' && !els.monOut.checked) return;
    monQ.push({ dir: dir, b: b, d: d, t: performance.now() });
    if (!monRaf) monRaf = requestAnimationFrame(flushMon);
  }
  function flushMon() {
    monRaf = 0;
    if (!els.mon) { monQ = []; return; }
    var frag = document.createDocumentFragment(), showHex = g('hex', false);
    for (var i = 0; i < monQ.length; i++) {
      var q = monQ[i], r = document.createElement('div');
      r.className = 'mh-r ' + q.dir;
      var hx = (showHex || q.d.kind === 'sysex') ? hex(q.b.length > 24 ? q.b.slice(0, 24) : q.b) + (q.b.length > 24 ? ' …' : '') : '';
      r.innerHTML = '<span class="mh-t">' + ((q.t - t0) / 1000).toFixed(3) + '</span><span class="mh-dir">' + (q.dir === 'in' ? 'IN' : 'OUT') + '</span>' +
        '<span class="mh-t">' + (q.d.ch !== undefined ? 'ch' + (q.d.ch + 1) : '') + '</span><span>' + esc(q.d.text) + '</span><span class="mh-hex">' + hx + '</span>';
      frag.appendChild(r); monCount++;
    }
    monQ = [];
    var atBottom = els.mon.scrollTop + els.mon.clientHeight >= els.mon.scrollHeight - 30;
    els.mon.appendChild(frag);
    while (els.mon.children.length > 800) els.mon.removeChild(els.mon.firstChild);
    if (atBottom) els.mon.scrollTop = els.mon.scrollHeight;
    els.monCount.textContent = monCount + ' messages';
  }

  // ---- keyboard ----
  function base() { return (octave() + 1) * 12; }
  function buildKeyboard() {
    var kb = els.kb; if (!kb) return;
    kb.innerHTML = '';
    var b = base();
    els.octLabel.textContent = 'Octave ' + octave() + ' · ' + noteName(b) + '–' + noteName(b + 24);
    var whites = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24], blacks = [1, 3, 6, 8, 10, 13, 15, 18, 20, 22], ww = 100 / whites.length;
    whites.forEach(function (semi, i) {
      var k = document.createElement('div'); k.className = 'mh-wk'; k.style.left = (i * ww) + '%'; k.style.width = ww + '%';
      k.dataset.note = b + semi; k.textContent = noteName(b + semi); kb.appendChild(k);
    });
    blacks.forEach(function (semi) {
      var idx = 0; while (whites[idx] < semi) idx++;
      var k = document.createElement('div'); k.className = 'mh-bk'; k.style.left = (idx * ww - ww * 0.3) + '%'; k.style.width = (ww * 0.6) + '%';
      k.dataset.note = b + semi; kb.appendChild(k);
    });
    for (var n in held) { var el = keyEl(n); if (el) el.classList.add('on'); }
  }
  function keyEl(n) { return els.kb ? els.kb.querySelector('[data-note="' + n + '"]') : null; }
  function press(n) { if (held[n]) return; held[n] = 1; noteOn(n, velocity()); var el = keyEl(n); if (el) el.classList.add('on'); }
  function release(n) { if (!held[n]) return; delete held[n]; noteOff(n); var el = keyEl(n); if (el) el.classList.remove('on'); }
  function releaseAll() { for (var n in held) release(+n); }
  function shiftOct(d) { releaseAll(); set('oct', clamp(octave() + d, -1, 8)); buildKeyboard(); }
  function setSustain(v) { if (sustain === v) return; sustain = v; cc(64, v ? 127 : 0); els.sus.classList.toggle('active', v); }

  // ---- soundLAB's clock (3.0): ONE engine, js/clock.js (App.clock). Until 3.0 this page
  // had a 5 ms timer of its own behind this button. The button is a view of the switch
  // "Send soundLAB's tempo to: <the synth>" in My gear now (store rig.clock), never a
  // second ticker. Start / Continue / Stop beside it stay what they were: one byte by hand.
  function bpm() { var b = parseFloat(App.store.get('met.bpm', 120)); return (b >= 20 && b <= 300) ? b : 120; }
  function clockOn() { var c = App.clock; return !!(c && c.sending && c.sending('synth')); }
  function paintClock() {
    if (!els.clockBtn) return;
    var c = App.clock, want = !!(c && c.want && c.want('synth')), on = clockOn();
    var waits = want && !on && c.held ? c.held() : '';   // another device's clock runs: ours stepped back (js/clock.js)
    els.clockBtn.textContent = on ? 'Clock out: on · ' + Math.round(bpm()) + ' BPM' : waits ? 'Clock out: on hold · another clock runs' : want ? 'Clock out: on · waiting for the synth' : 'Clock out: off';
    els.clockBtn.classList.toggle('active', on);
    els.clockBtn.setAttribute('aria-pressed', want ? 'true' : 'false');
  }
  function toggleClock() {
    var c = App.clock; if (!c || !c.set) return;
    var want = !c.want('synth');
    c.set('synth', want);
    paintClock();
    if (want && !c.sending('synth')) toast(c.why('synth') || 'The clock starts once the synth is found.');
  }

  // (until 3.0 this page muted soundLAB's own piano while it was open. Who sounds a key
  // is one rule on every page now: App.rig.quiet, asked by js/midi.js)

  // ---- views ----
  function view(name) {
    set('view', name);
    root.querySelectorAll('.mh-view').forEach(function (v) { v.hidden = v.dataset.view !== name; });
    root.querySelectorAll('#mh-views button').forEach(function (b) { b.classList.toggle('active', b.dataset.view === name); });
    if (name === 'monitor' && els.mon) els.mon.scrollTop = els.mon.scrollHeight;
    if (name === 'sysex') updatePreviews();
  }

  function paintPorts() {
    var m = midi(), sup = m && m.supported, ready = sup && m.ready;
    els.connect.hidden = !!ready;
    els.ports.hidden = !ready;
    if (!sup) { els.status.textContent = 'MIDI is not available here — use Chrome or Edge (desktop or Android).'; els.status.className = 'mh-status bad'; return; }
    if (!ready) { els.status.textContent = 'Not connected: the browser will ask for permission (allow SysEx too).'; els.status.className = 'mh-status'; return; }
    var fill = function (sel, list, cur, all) {
      sel.innerHTML = all ? '<option value="all">All keyboards</option>' : '<option value="">— none —</option>';
      list.forEach(function (p) { var o = document.createElement('option'); o.value = p.id; o.textContent = p.name; sel.appendChild(o); });
      sel.value = cur == null ? (all ? 'all' : '') : String(cur);
    };
    fill(els.inSel, m.inputs, m.inputId, true);
    // Synth out: Find it for me (nothing picked) | a port | Same as key lights
    var info = outInfo(), stored = g('outId', null), r = rig();
    els.outSel.innerHTML = '<option value="auto">Find it for me</option>';
    m.outputs.forEach(function (p) {
      var o = document.createElement('option'), rec = r && r.found ? r.found(p.name) : null;
      o.value = p.id; o.textContent = rec ? rec.label + ' (' + p.name + ')' : p.name; els.outSel.appendChild(o);
    });
    var sh = document.createElement('option'); sh.value = 'shared'; sh.textContent = 'Same as key lights'; els.outSel.appendChild(sh);
    if (info.missing) { var mo = document.createElement('option'); mo.value = '__missing'; mo.disabled = true; mo.textContent = info.missing + ' (not connected)'; els.outSel.appendChild(mo); }
    els.outSel.value = stored === 'shared' ? 'shared' : stored == null ? 'auto' : info.missing ? '__missing' : info.none ? 'auto' : String(info.id);
    var inN = m.inputId === 'all' ? { name: 'All keyboards' } : m.inputs.filter(function (p) { return String(p.id) === String(m.inputId); })[0];
    var so = info.name, rec2 = so && r && r.found ? r.found(so) : null, ds = m.displayState, lightsTo = ds && ds.connected ? ds.name : '';
    var isOff = !info.none && r && r.off && r.off(so);
    els.status.textContent = (inN ? 'In: ' + inN.name : 'In: none') + ' · ' +
      (info.none ? (info.missing ? 'Synth out: ' + info.missing + ' is not connected' : 'Synth out: none') : 'Synth out: ' + (rec2 && rec2.label !== so ? rec2.label + ' on ' : '') + so + (isOff ? ' (not answering)' : '')) +
      (lightsTo && lightsTo !== so ? ' · Key lights: ' + lightsTo : '');
    els.status.className = 'mh-status ' + (inN || so ? 'ok' : 'bad');
    paintCvOut();
    els.lightsWarn.hidden = true;                          // 3.0: lights only ever go to a LUMI (js/midi.js)
    // "Its own keys too": only where the synth's own keyboard is one of the inputs and Thru is on
    var ownIn = !info.none && m.inputs.some(function (p) { return ownKeys({ port: p.name }); });
    if (els.looplab) els.looplab.hidden = !(ownIn && g('thru', false));
    if (els.keys) els.keys.value = r && r.keys ? r.keys() : (lumiPlaysOn() ? 'synth' : 'app');
    els.thruInfo.textContent = (g('thru', false) ? 'Thru on: In → Rules → Out. ' : '') +
      (r && r.keysToSynth && r.keysToSynth() ? 'The LUMI plays the synth' + (r.keys() === 'both' ? ' and soundLAB.' : '; soundLAB stays quiet for it.') : '');
  }

  function render() {
    var p = profile();
    var profOpts = ''; for (var k in PROFILES) profOpts += '<option value="' + k + '"' + (profile() === PROFILES[k] ? ' selected' : '') + '>' + PROFILES[k].name + '</option>';
    var chOpts = ''; for (var c = 0; c < 16; c++) chOpts += '<option value="' + c + '"' + (c === ch() ? ' selected' : '') + '>' + (c + 1) + '</option>';
    root.innerHTML =
      '<div class="card mh-top">' +
        '<h2>MIDI <span class="muted small">read · write · reshape — any MIDI device</span></h2>' +
        '<div class="row tight" id="mh-connect"><button type="button" class="btn sm primary" id="mh-enable">Connect MIDI</button></div>' +
        '<div class="row tight" id="mh-ports">' +
          '<label class="field">In<select id="mh-in"></select></label>' +
          '<label class="field" title="Where this page sends: your synth. The key lights keep their own output (Lights & help).">Synth out<select id="mh-out"></select></label>' +
          '<label class="field">Channel<select id="mh-ch">' + chOpts + '</select></label>' +
          '<label class="field">Device<select id="mh-profile">' + profOpts + '</select></label>' +
          '<label class="mh-chk" title="Pass everything from In to Out, through the Rules"><input type="checkbox" id="mh-thru"' + (g('thru', false) ? ' checked' : '') + '> Thru</label>' +
          '<label class="mh-chk" id="mh-looplab" hidden title="Also send the synth\u2019s own keys back to it, through the Rules. Only with Local Control off on the synth: with it on, every key plays twice."><input type="checkbox" id="mh-loop"' + (g('loop', false) ? ' checked' : '') + '> Its own keys too</label>' +
          '<label class="field" title="What your LUMI\u2019s keys play, on every page: soundLAB\u2019s own sound, the synth (every Part its own keys play), or both. The same switch as in My gear.">LUMI plays<select id="mh-keys"><option value="app">soundLAB</option><option value="synth">Synth</option><option value="both">Both</option></select></label>' +
          '<button type="button" class="btn sm danger" id="mh-panic" title="All notes off + all sound off on every channel">Panic</button>' +
        '</div>' +
        '<div class="row tight small" style="margin-top:8px"><span id="mh-status" class="mh-status"></span><span class="muted" id="mh-thruinfo"></span></div>' +
        '<div class="mh-warn small" id="mh-lightswarn" hidden>Key lights are ON and the output is not a LUMI — soundLAB will send note-ons to it as "lights" and a synth will play them. Turn lights off in Lights &amp; help.</div>' +
        '<div class="row tight small mh-act"><span><i class="mh-led in" id="mh-ledin"></i>In <span class="mh-mono" id="mh-lastin">—</span></span><span><i class="mh-led out" id="mh-ledout"></i>Out <span class="mh-mono" id="mh-lastout">—</span></span></div>' +
      '</div>' +
      '<div class="seg mh-seg" id="mh-views" role="group" aria-label="Views of this page">' +
        '<button type="button" data-view="control">Controls</button><button type="button" data-view="player">Player</button><button type="button" data-view="play">Keys</button><button type="button" data-view="controls">CCs</button><button type="button" data-view="rules">Rules</button>' +
        '<button type="button" data-view="sysex">SysEx</button><button type="button" data-view="monitor">Monitor</button><button type="button" data-view="learn">Learn</button>' +
      '</div>' +

      // CONTROL (v0.80.0)
      '<div class="mh-view" data-view="control" hidden>' +
        '<div id="mh-deck"></div>' + // Synth Deck: Now bar + sub-tabs (js/synthdeck.js)
        '<div class="card mh-cv">' +
          '<div class="mh-cv-head"><h2>Synth control</h2><span class="muted small" id="mh-cvout"></span></div>' +
          '<div class="mh-parts" id="mh-parts" role="group" aria-label="Part"></div>' +
          '<div class="mh-hero" id="mh-hero"></div>' +
          '<div class="mh-knobs" id="mh-knobs"></div>' +
          '<div id="mh-extra"></div>' +
          '<div class="mh-cv-prog"><button type="button" class="btn" id="mh-cvprev" aria-label="Previous program">' + App.icon('left', 16) + ' Prev</button>' +
            '<div class="mh-cv-pnum"><span class="muted small">Program</span><b id="mh-cvpnum"></b><span class="muted small" id="mh-cvbank"></span></div>' +
            '<button type="button" class="btn" id="mh-cvnext" aria-label="Next program">Next ' + App.icon('right', 16) + '</button></div>' +
          '<div class="row tight mh-cv-acts"><button type="button" class="btn sm" id="mh-cvsend" title="Send every knob on this Part to the synth">Send all</button>' +
            '<button type="button" class="btn sm" id="mh-cvreset" title="Every knob back to its start value, sent">Reset knobs</button></div>' +
          '<p class="muted small">Drag a knob up or down (Shift = fine), scroll on it, or use the arrow keys; double-tap puts it back. Turn a knob on the synth and the one here follows. Sounds, banks and programs live in Sounds above.</p>' +
        '</div>' +
        '<div id="mh-deck2"></div>' + // Synth Deck: the sub-tab panels
      '</div>' +

      // PLAYER: a MIDI or MusicXML file on the synth
      '<div class="mh-view" data-view="player" hidden>' +
        '<div class="card mh-pl">' +
          '<div class="mh-cv-head"><h2>Player</h2><span class="muted small" id="mh-plout"></span></div>' +
          '<p class="muted small">Open a MIDI file (.mid) or a MusicXML score (.musicxml, .xml or .mxl, as exported by MuseScore, Sibelius, Dorico or Finale) and play it on your synth. Only notes and the sustain pedal are sent, so your synth\u2019s sounds and settings stay as they are.</p>' +
          '<div class="row tight"><label class="btn sm primary">Open file<input type="file" id="mh-plfile" accept=".mid,.midi,.musicxml,.xml,.mxl" hidden></label><span class="small" id="mh-plinfo"></span></div>' +
          '<div class="mh-pltrans"><button type="button" class="btn primary" id="mh-plplay">Play</button><button type="button" class="btn" id="mh-plstop">Stop</button><span class="mh-mono" id="mh-pltime">0:00 / 0:00</span></div>' +
          '<input type="range" id="mh-plseek" min="0" max="1000" value="0" aria-label="Position in the song">' +
          '<div class="row tight mh-plopts">' +
            '<label class="field">Tempo<select id="mh-pltempo">' + [50, 75, 90, 100, 110, 125, 150].map(function (t) { return '<option value="' + t + '"' + (t === plTempo() ? ' selected' : '') + '>' + t + ' %</option>'; }).join('') + '</select></label>' +
            '<label class="field">Loudest note<span class="row tight"><input type="range" id="mh-plvel" min="20" max="127" value="' + plCap() + '" style="width:110px"><span class="mh-mono" id="mh-plvelv">' + plCap() + '</span></span></label>' +
            '<div class="seg mh-plroute" role="group" aria-label="Channels"><button type="button" data-plroute="file">Channels as in file</button><button type="button" data-plroute="part" id="mh-plpartlab">All on one Part</button></div>' +
            '<label class="mh-chk"><input type="checkbox" id="mh-plloop"' + (plLoop() ? ' checked' : '') + '> Loop</label>' +
            '<button type="button" class="btn sm" id="mh-pltab" disabled title="Show this as guitar tab on the Songs page, in the chosen key">Open as tab</button>' +
          '</div>' +
          '<div class="row tight mh-plkey">' +
            '<label class="field">Transpose<select id="mh-pltrans">' + (function () { var h = ''; for (var t = -12; t <= 12; t++) h += '<option value="' + t + '"' + (t === plTrans() ? ' selected' : '') + '>' + (t > 0 ? '+' + t : t) + (t === 0 ? ' (as written)' : ' semitone' + (Math.abs(t) === 1 ? '' : 's')) + '</option>'; return h; })() + '</select></label>' +
            '<label class="mh-chk"><input type="checkbox" id="mh-plshift"' + (plShift().on ? ' checked' : '') + '> Change key</label>' +
            '<span class="mh-plkeys row tight" id="mh-plkeys"' + (plShift().on ? '' : ' hidden') + '>' +
              '<label class="field">From<span class="row tight"><select id="mh-plfr"></select><select id="mh-plfs"></select></span></label>' +
              '<label class="field">To<span class="row tight"><select id="mh-pltr"></select><select id="mh-plts"></select></span></label>' +
            '</span>' +
          '</div>' +
          '<p class="muted small" id="mh-plkeyinfo"></p>' +
          '<p class="mh-warn small" id="mh-plwarn" hidden></p>' +
          '<details class="tips"><summary>Sheet music as a PDF?</summary><p class="muted small">A notation app turns a score into a file this player opens: if it came from MuseScore, open the original score there and choose <b>Export \u203a MIDI</b> or <b>MusicXML</b>. For a printed or PDF score, a free recognizer such as Audiveris reads it into MusicXML; check its result against the page before you rely on it. \u201cChannels as in file\u201d plays each part or track on its own channel (Part 1 = channel 1 on a MODX in Multi mode); \u201cAll on one Part\u201d sends everything to the Part picked in Control.</p></details>' +
        '</div>' +
      '</div>' +

      // PLAY
      '<div class="mh-view" data-view="play" hidden>' +
        '<div class="card"><h2>Keys</h2>' +
          '<div class="row tight" style="margin-bottom:8px">' +
            '<button type="button" class="btn sm" id="mh-octdn">Octave −</button><span class="chip" id="mh-octlabel"></span><button type="button" class="btn sm" id="mh-octup">Octave +</button>' +
            '<label class="field">Velocity <input type="range" id="mh-vel" min="1" max="127" value="' + velocity() + '" style="width:120px"> <span class="mh-mono" id="mh-velval">' + velocity() + '</span></label>' +
            '<button type="button" class="btn sm" id="mh-sus">Sustain (hold)</button>' +
            '<button type="button" class="btn sm" id="mh-alloff">All notes off</button>' +
          '</div>' +
          '<div class="mh-kb" id="mh-kb"></div>' +
          '<div class="muted small" style="margin-top:6px">Tap or drag the keys, or type: A–K white keys, W E T Y U black keys, Z / X octave, Space sustain. Everything goes out on channel <b id="mh-chlabel">' + (ch() + 1) + '</b>.</div>' +
        '</div>' +
        '<div class="card"><h2>Expression &amp; program</h2>' +
          '<div class="row" style="align-items:flex-start;gap:22px">' +
            '<div class="mh-vs"><div class="muted small">Pitch bend</div><input type="range" id="mh-pb" min="-8192" max="8191" value="0"><div class="mh-mono" id="mh-pbv">0</div></div>' +
            '<div class="mh-vs"><div class="muted small">Mod (CC1)</div><input type="range" id="mh-mod" min="0" max="127" value="0"><div class="mh-mono" id="mh-modv">0</div></div>' +
            '<div class="mh-vs"><div class="muted small">Pressure</div><input type="range" id="mh-at" min="0" max="127" value="0"><div class="mh-mono" id="mh-atv">0</div></div>' +
            '<div style="flex:1;min-width:240px"><h3>Bank &amp; program</h3>' +
              '<div class="row tight">' +
                '<label class="field">Bank MSB<input type="number" id="mh-msb" min="0" max="127" value="' + g('msb', p.bankMsb) + '"></label>' +
                '<label class="field">LSB<input type="number" id="mh-lsb" min="0" max="127" value="' + g('lsb', 0) + '"></label>' +
                '<label class="field">Program<input type="number" id="mh-prog" min="1" max="128" value="' + g('prog', 1) + '"></label>' +
                '<button type="button" class="btn sm primary" id="mh-sendprog">Send</button>' +
                '<button type="button" class="btn sm" id="mh-progprev">◀</button><button type="button" class="btn sm" id="mh-prognext">▶</button>' +
              '</div><div class="muted small" style="margin-top:6px" id="mh-bankhint">' + esc(p.bankHint) + '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      // CONTROLS
      '<div class="mh-view" data-view="controls" hidden>' +
        '<div class="card"><h2>Controllers (CC)</h2>' +
          '<div class="row tight" style="margin-bottom:10px">' +
            '<label class="field">Add CC<input type="number" id="mh-newcc" min="0" max="127" value="16"></label>' +
            '<input type="text" id="mh-newccname" placeholder="name (optional)" style="width:150px">' +
            '<button type="button" class="btn sm" id="mh-addcc">Add slider</button><button type="button" class="btn sm" id="mh-resetcc">Reset list</button>' +
            '<span class="muted small">Double-tap a slider to zero it. Hover one for the bytes it sends.</span>' +
          '</div>' +
          '<div class="mh-grid" id="mh-ccgrid"></div>' +
        '</div>' +
        '<div class="card"><h2>Switches</h2><div class="row tight" id="mh-switches"></div><div class="muted small">0 = off, 127 = on.</div></div>' +
        '<div class="card"><h2>Transport &amp; clock</h2>' +
          '<div class="row tight">' +
            '<button type="button" class="btn sm" id="mh-start">' + App.icon('play', 14) + ' Start</button><button type="button" class="btn sm" id="mh-cont">Continue</button><button type="button" class="btn sm" id="mh-stop">' + App.icon('stop', 14) + ' Stop</button>' +
            '<button type="button" class="btn sm" id="mh-clock"></button>' +
            '<span class="muted small">soundLAB’s tempo as MIDI clock (24 ticks per beat): arpeggios and sequencers on the device can follow it. The same switch as in My gear.</span>' +
          '</div>' +
        '</div>' +
      '</div>' +

      // RULES
      '<div class="mh-view" data-view="rules" hidden>' +
        '<div class="card"><h2>Rules — reshape messages</h2>' +
          '<p class="muted small" style="margin:0 0 8px">Checked top to bottom. Each matching rule changes the message; <b>Block</b> drops it. <b>Learn</b> fills the match from the next thing you play or turn on the device.</p>' +
          '<div class="row tight" style="margin-bottom:8px">' +
            '<label class="mh-chk"><input type="checkbox" id="mh-rulesin"' + (g('rulesIn', false) ? ' checked' : '') + '> Apply to what soundLAB hears (every page)</label>' +
            '<label class="mh-chk"><input type="checkbox" id="mh-rulesapp"' + (g('rulesApp', false) ? ' checked' : '') + '> Apply to this page’s own keys &amp; sliders</label>' +
            '<span class="muted small">Thru (In → Out) always goes through the rules.</span>' +
          '</div>' +
          '<div class="row tight">' +
            '<button type="button" class="btn sm primary" id="mh-addrule">+ Add rule</button>' +
            '<button type="button" class="btn sm" data-preset="remap">Example: CC 74 → CC 1</button>' +
            '<button type="button" class="btn sm" data-preset="transpose">Example: transpose +12</button>' +
            '<button type="button" class="btn sm" data-preset="chan">Example: force channel 2</button>' +
            '<button type="button" class="btn sm" data-preset="block">Example: block aftertouch</button>' +
          '</div>' +
          '<div class="row tight mh-splitrow"><b class="mh-w">Split</b>' +
            '<label class="field">keys below<select id="mh-splitat">' + (function () { var h = ''; for (var n = 36; n <= 84; n++) h += '<option value="' + n + '"' + (n === 60 ? ' selected' : '') + '>' + noteName(n) + '</option>'; return h; })() + '</select></label>' +
            '<label class="field">play Part<select id="mh-splitpart">' + (function () { var h = ''; for (var k = 1; k <= 16; k++) h += '<option value="' + k + '"' + (k === 2 ? ' selected' : '') + '>' + k + '</option>'; return h; })() + '</select></label>' +
            '<button type="button" class="btn sm primary" id="mh-splitset">Two zones</button>' +
            '<button type="button" class="btn sm" id="mh-splitlearn" title="The next key you play becomes the split point">Learn: play the split key</button>' +
            '<button type="button" class="btn sm" id="mh-splitoff" hidden>Split off</button>' +
            '<span class="muted small" id="mh-splitinfo"></span></div>' +
          '<p class="muted small" style="margin:6px 0 0">A split sends the keys below the point to another Part (its channel in Multi mode); the top zone stays as played. Only notes move; the hold pedal is copied to every zone. With a LUMI connected the split applies to the LUMI only.</p>' +
        '</div>' +
        '<div id="mh-rules"></div>' +
      '</div>' +

      // SYSEX
      '<div class="mh-view" data-view="sysex" hidden>' +
        '<div class="card"><h2>Device</h2><div class="row tight"><button type="button" class="btn sm" id="mh-idreq">Identity request</button><span class="mh-mono muted small" id="mh-idreply">no reply yet</span></div>' +
          '<div class="muted small" style="margin-top:6px">Asks “who are you?” in both forms, F0 7E 00 06 01 F7 (a MODX answers only this one) and F0 7E 7F 06 01 F7. The answer names the maker, model and firmware.</div></div>' +
        '<div class="card" id="mh-sxcard"></div>' +
        '<div class="card"><h2>Raw hex</h2><textarea id="mh-raw" placeholder="F0 … F7 or any MIDI bytes in hex (spaces optional)"></textarea>' +
          '<div class="row tight" style="margin-top:6px"><button type="button" class="btn sm primary" id="mh-rawsend">Send bytes</button><span class="mh-err small" id="mh-rawerr"></span></div></div>' +
        '<div class="card"><h2>Last received SysEx</h2><textarea id="mh-rx" readonly placeholder="nothing yet"></textarea>' +
          '<div class="row tight" style="margin-top:6px"><button type="button" class="btn sm" id="mh-rxcopy">Copy</button><button type="button" class="btn sm" id="mh-rxraw">Put in Raw hex</button><span class="muted small" id="mh-rxinfo"></span></div></div>' +
      '</div>' +

      // MONITOR
      '<div class="mh-view" data-view="monitor" hidden>' +
        '<div class="card"><h2>Monitor</h2>' +
          '<div class="row tight" style="margin-bottom:8px">' +
            '<label class="mh-chk"><input type="checkbox" id="mh-monin" checked> In</label><label class="mh-chk"><input type="checkbox" id="mh-monout" checked> Out</label>' +
            '<label class="mh-chk"><input type="checkbox" id="mh-monclock"> Clock</label><label class="mh-chk"><input type="checkbox" id="mh-monas"> Active sensing</label>' +
            '<label class="mh-chk"><input type="checkbox" id="mh-monhex"' + (g('hex', false) ? ' checked' : '') + '> Hex</label>' +
            '<label class="mh-chk"><input type="checkbox" id="mh-monpause"> Pause</label>' +
            '<button type="button" class="btn sm" id="mh-monclear">Clear</button><button type="button" class="btn sm" id="mh-monexport">Export log</button>' +
            '<span class="muted small" id="mh-moncount"></span>' +
          '</div><div class="mh-mon" id="mh-mon"></div>' +
        '</div>' +
      '</div>' +

      // LEARN
      '<div class="mh-view mh-learn" data-view="learn" hidden>' +
        '<div class="card"><h2>Quick start</h2><ol>' +
          '<li>Plug the device in over USB (or pair it over Bluetooth) and press <b>Connect MIDI</b> — allow the prompt, including SysEx.</li>' +
          '<li>Pick its port as <b>In</b> and <b>Out</b>. Many synths show one port per function; the one named after the device (often “-1” or “Port 1”) is the sound engine.</li>' +
          '<li>Open <b>Monitor</b>, play the device and turn its knobs: every message is decoded live. That is the fastest way to learn what anything sends.</li>' +
          '<li>Go to <b>Play</b> and send notes back. If nothing sounds, check the channel (the device listens on specific channels) and that Out is the right port.</li>' +
          '<li>Hearing two sounds per note? Your synth plays itself and soundLAB’s piano plays along. For the LUMI, set <b>The LUMI plays</b> to Synth in My gear (the cable button at the top). For another keyboard, set <b>soundLAB plays my keys</b> to Auto or Never in Settings \u203a MIDI keyboard.</li>' +
          '<li>Pick a <b>Device</b> profile for named knobs and ready-made SysEx builders; Generic works everywhere.</li>' +
        '</ol>' +
        '<h3>About this device</h3><ul id="mh-devnotes"></ul>' +
        '<h3>MIDI messages</h3><table class="mh-table">' +
          '<tr><th>Message</th><th>Bytes (hex)</th><th>Meaning</th></tr>' +
          '<tr><td>Note On</td><td class="mh-mono">9n nn vv</td><td>n = channel 0–F, nn = note (60 = middle C), vv = velocity 1–127; velocity 0 means note off</td></tr>' +
          '<tr><td>Note Off</td><td class="mh-mono">8n nn vv</td><td>release velocity vv</td></tr>' +
          '<tr><td>Control Change</td><td class="mh-mono">Bn cc vv</td><td>knobs, wheels, pedals, switches — cc = controller number</td></tr>' +
          '<tr><td>Program Change</td><td class="mh-mono">Cn pp</td><td>pp = program 0–127 (shown 1–128 on most gear)</td></tr>' +
          '<tr><td>Pitch Bend</td><td class="mh-mono">En ll hh</td><td>14-bit value, 2000h = centre</td></tr>' +
          '<tr><td>Channel / Poly Pressure</td><td class="mh-mono">Dn vv / An nn vv</td><td>aftertouch for the channel / per note</td></tr>' +
          '<tr><td>SysEx</td><td class="mh-mono">F0 … F7</td><td>maker-specific: deep parameters, dumps. Yamaha 43, Roland 41, Korg 42</td></tr>' +
          '<tr><td>Clock / Start / Stop</td><td class="mh-mono">F8 / FA / FC</td><td>24 clocks per quarter note</td></tr>' +
        '</table>' +
        '<h3>Useful controllers</h3><table class="mh-table">' +
          '<tr><th>CC</th><th>Name</th><th>CC</th><th>Name</th></tr>' +
          '<tr><td>0 / 32</td><td>Bank Select MSB / LSB</td><td>64</td><td>Sustain pedal (≥ 64 on)</td></tr>' +
          '<tr><td>1</td><td>Modulation wheel</td><td>71 / 74</td><td>Filter resonance / cutoff</td></tr>' +
          '<tr><td>7 / 11</td><td>Volume / Expression</td><td>72 / 73</td><td>Release / Attack</td></tr>' +
          '<tr><td>10</td><td>Pan</td><td>91 / 93</td><td>Reverb / Chorus send</td></tr>' +
          '<tr><td>120 / 123</td><td>All sound off / All notes off</td><td>121</td><td>Reset all controllers</td></tr>' +
        '</table>' +
        '<h3>Things to try</h3><ul>' +
          '<li>Rule <i>CC 74 → CC 1</i>: a knob on any controller drives the device’s mod destination.</li>' +
          '<li>Rule <i>Note, any channel → set channel 2, add 12</i>: layer a second part an octave up from one keyboard (Thru on).</li>' +
          '<li>Rule <i>Aftertouch → Block</i> with “Apply to what soundLAB hears” when a squishy keybed gets in the way of practice.</li>' +
          '<li>Monitor first, then build a rule with Learn from whatever the pedal or knob actually sends.</li>' +
        '</ul>' +
        '<div class="row tight" style="margin-top:10px"><label class="field">Note names<select id="mh-naming"><option value="0"' + (g('naming', 0) ? '' : ' selected') + '>General (C4 = 60)</option><option value="1"' + (g('naming', 0) ? ' selected' : '') + '>Yamaha (C3 = 60)</option></select></label>' +
          '<button type="button" class="btn sm" id="mh-export">Export setup</button><button type="button" class="btn sm" id="mh-import">Import</button><input type="file" id="mh-importfile" accept="application/json" hidden>' +
          '<button type="button" class="btn sm danger" id="mh-reset">Reset this page</button></div>' +
        '</div>' +
      '</div>' +
      '<div class="mh-toast" id="mh-toast" hidden></div>';

    var ids = ['connect', 'ports', 'in', 'out', 'ch', 'profile', 'thru', 'loop', 'looplab', 'keys', 'panic', 'status', 'thruinfo', 'lightswarn', 'ledin', 'ledout', 'lastin', 'lastout',
      'octdn', 'octup', 'octlabel', 'vel', 'velval', 'sus', 'alloff', 'kb', 'chlabel', 'pb', 'pbv', 'mod', 'modv', 'at', 'atv', 'msb', 'lsb', 'prog', 'sendprog', 'progprev', 'prognext', 'bankhint',
      'newcc', 'newccname', 'addcc', 'resetcc', 'ccgrid', 'switches', 'start', 'cont', 'stop', 'clock',
      'rulesin', 'rulesapp', 'addrule', 'rules', 'idreq', 'idreply', 'sxcard', 'raw', 'rawsend', 'rawerr', 'rx', 'rxcopy', 'rxraw', 'rxinfo',
      'monin', 'monout', 'monclock', 'monas', 'monhex', 'monpause', 'monclear', 'monexport', 'moncount', 'mon', 'devnotes', 'naming', 'export', 'import', 'importfile', 'reset', 'toast', 'enable',
      'cvout', 'parts', 'hero', 'knobs', 'extra', 'cvprev', 'cvnext', 'cvpnum', 'cvbank', 'cvsend', 'cvreset', 'deck', 'deck2',
      'plout', 'plfile', 'plinfo', 'plplay', 'plstop', 'pltime', 'plseek', 'pltempo', 'plvel', 'plvelv', 'plloop', 'plwarn', 'plpartlab',
      'pltrans', 'plshift', 'plkeys', 'plfr', 'plfs', 'pltr', 'plts', 'plkeyinfo', 'pltab'];
    ids.forEach(function (id) { els[id] = root.querySelector('#mh-' + id); });
    // friendlier aliases used above
    els.inSel = els['in']; els.outSel = els.out; els.ledIn = els.ledin; els.ledOut = els.ledout; els.lastIn = els.lastin; els.lastOut = els.lastout;
    els.lightsWarn = els.lightswarn; els.thruInfo = els.thruinfo; els.monIn = els.monin; els.monOut = els.monout; els.monClock = els.monclock; els.monAS = els.monas;
    els.monCount = els.moncount; els.clockBtn = els.clock; els.idReply = els.idreply; els.rxInfo = els.rxinfo; els.octLabel = els.octlabel;

    wire();
    wirePlayer();
    buildKeyboard(); renderCcs(); renderSwitches(); renderRules(); renderSysex(); renderNotes(); renderControl(); paintClock(); paintPorts(); paintPlayer();
    // the Synth Deck mounts into the Control view; render() re-runs on
    // Import / Reset Hub, so this remount is what keeps it alive
    if (App.synthDeck) { try { App.synthDeck.init(els.deck, els.deck2, HUB_API); } catch (e) { console.error('synth deck', e); } }
    view(g('view', 'control'));
  }

  function wire() {
    els.enable.addEventListener('click', function () {
      midi().enable().then(paintPorts).catch(function () { els.status.textContent = 'MIDI access was declined or failed.'; els.status.className = 'mh-status bad'; });
    });
    els.inSel.addEventListener('change', function () { midi().setInput(this.value); });
    els.outSel.addEventListener('change', function () { pickOut(this.value); toast('Synth out: ' + (hubOutName() || 'none')); });
    els.ch.addEventListener('change', function () { pickPart(parseInt(this.value, 10)); });
    // control view
    wireKnobs(root.querySelector('.mh-cv'));
    els.parts.addEventListener('click', function (e) { var b = e.target.closest('[data-part]'); if (b) pickPart(+b.dataset.part); });
    els.cvprev.addEventListener('click', function () { sendProgram(progNum() - 1); });
    els.cvnext.addEventListener('click', function () { sendProgram(progNum() + 1); });
    els.cvsend.addEventListener('click', function () { allKnobs().forEach(function (k) { cc(k.cc, kv(k.cc)); }); toast('Sent ' + allKnobs().length + ' knobs on ' + partLabel() + ' ' + (ch() + 1)); });
    els.cvreset.addEventListener('click', function () {
      var c = ch(), steps = allKnobs().map(function (k) { return knobStep(c, k.cc, kv(k.cc), k.def); });
      allKnobs().forEach(function (k) { setKv(k.cc, k.def); cc(k.cc, k.def); });
      remember(steps, 'Reset knobs', 'reset');
      renderControl();
    });
    els.profile.addEventListener('change', function () {
      set('profile', this.value); var p = profile();
      els.bankhint.textContent = p.bankHint; els.msb.value = p.bankMsb; set('msb', p.bankMsb);
      if (p.extraCcs) { var l = ccs() || DEFAULT_CCS.slice(); p.extraCcs.forEach(function (c) { if (!l.some(function (x) { return x.cc === c.cc; })) l.unshift({ cc: c.cc, name: c.name, val: 0 }); }); set('ccs', l); }
      renderCcs(); renderSysex(); renderNotes(); renderControl(); if (!quietProfile) toast('Profile: ' + p.name);
    });
    els.thru.addEventListener('change', function () { set('thru', this.checked); if (!this.checked) flushHub('Thru off'); paintPorts(); var r = rig(); if (r && r.refresh) r.refresh(); });
    els.loop.addEventListener('change', function () { set('loop', this.checked); flushHub('Thru changed'); paintPorts(); var r = rig(); if (r && r.refresh) r.refresh(); });
    els.keys.addEventListener('change', function () { var r = rig(); if (r && r.keys) r.keys(this.value); else setLumiPlays(this.value !== 'app'); paintPorts(); });
    els.panic.addEventListener('click', panic);

    // play
    els.octdn.addEventListener('click', function () { shiftOct(-1); });
    els.octup.addEventListener('click', function () { shiftOct(1); });
    els.vel.addEventListener('input', function () { set('vel', parseInt(this.value, 10)); els.velval.textContent = this.value; });
    els.sus.addEventListener('pointerdown', function () { setSustain(true); });
    els.sus.addEventListener('pointerup', function () { setSustain(false); });
    els.sus.addEventListener('pointerleave', function () { setSustain(false); });
    els.alloff.addEventListener('click', function () { releaseAll(); cc(123, 0); });
    var mouseNote = null, down = false;
    els.kb.addEventListener('pointerdown', function (e) { var n = e.target.dataset.note; if (!n) return; e.preventDefault(); down = true; mouseNote = +n; press(+n); });
    els.kb.addEventListener('pointermove', function (e) {
      if (!down) return; var el = document.elementFromPoint(e.clientX, e.clientY); var n = el && el.dataset && el.dataset.note ? +el.dataset.note : null;
      if (n !== mouseNote) { if (mouseNote !== null) release(mouseNote); mouseNote = n; if (n !== null) press(n); }
    });
    window.addEventListener('pointerup', function () { if (down) { down = false; if (mouseNote !== null) release(mouseNote); mouseNote = null; } });
    var slider = function (el, lab, fn, snap) {
      el.addEventListener('input', function () { lab.textContent = this.value; fn(parseInt(this.value, 10)); });
      if (snap !== undefined) el.addEventListener('pointerup', function () { el.value = snap; lab.textContent = snap; fn(snap); });
    };
    slider(els.pb, els.pbv, function (v) { var u = v + 8192; sendCh(14, u & 127, (u >> 7) & 127); }, 0);
    slider(els.mod, els.modv, function (v) { cc(1, v); });
    slider(els.at, els.atv, function (v) { sendCh(13, v); });
    var sendProg = function () {
      var msb = clamp(parseInt(els.msb.value, 10) || 0, 0, 127), lsb = clamp(parseInt(els.lsb.value, 10) || 0, 0, 127), pg = clamp(parseInt(els.prog.value, 10) || 1, 1, 128);
      set('msb', msb); set('lsb', lsb); set('prog', pg);
      cc(0, msb); cc(32, lsb); sendCh(12, pg - 1); paintProg(); toast('Bank ' + msb + '/' + lsb + ' · program ' + pg);
    };
    els.sendprog.addEventListener('click', sendProg);
    els.progprev.addEventListener('click', function () { els.prog.value = clamp((parseInt(els.prog.value, 10) || 1) - 1, 1, 128); sendProg(); });
    els.prognext.addEventListener('click', function () { els.prog.value = clamp((parseInt(els.prog.value, 10) || 1) + 1, 1, 128); sendProg(); });

    // controls
    els.addcc.addEventListener('click', function () {
      var n = clamp(parseInt(els.newcc.value, 10) || 0, 0, 127), l = ccs() || DEFAULT_CCS.map(function (c) { return { cc: c.cc, name: c.name, val: 0 }; });
      l.push({ cc: n, name: els.newccname.value || ccName(n) || ('CC ' + n), val: 0 }); els.newccname.value = ''; set('ccs', l); renderCcs();
    });
    els.resetcc.addEventListener('click', function () { set('ccs', null); renderCcs(); });
    els.start.addEventListener('click', function () { send([0xFA], 'raw'); });
    els.cont.addEventListener('click', function () { send([0xFB], 'raw'); });
    els.stop.addEventListener('click', function () { flushHub('MIDI Hub Stop'); send([0xFC], 'raw'); });
    els.clock.addEventListener('click', toggleClock);

    // rules
    els.rulesin.addEventListener('change', function () { set('rulesIn', this.checked); installFilter(); });
    els.rulesapp.addEventListener('change', function () { set('rulesApp', this.checked); });
    els.addrule.addEventListener('click', function () { var l = rulesList(); l.push(newRule()); set('rules', l); renderRules(); });
    ['splitat', 'splitpart', 'splitset', 'splitlearn', 'splitoff', 'splitinfo'].forEach(function (id) { els[id] = root.querySelector('#mh-' + id); });
    els.splitset.addEventListener('click', function () { var s = splitSpec() || {}; setSplit({ at: parseInt(els.splitat.value, 10), at2: null, parts: [parseInt(els.splitpart.value, 10)], port: s.port, sus: true, on: true }); toast(splitText()); });
    els.splitlearn.addEventListener('click', function () { splitLearn = !splitLearn; els.splitlearn.classList.toggle('active', splitLearn); if (splitLearn) toast('Play the key where the split starts'); });
    els.splitoff.addEventListener('click', function () { setSplit(null); toast('Split off'); });
    paintSplit();
    root.querySelectorAll('[data-preset]').forEach(function (b) {
      b.addEventListener('click', function () {
        var P = {
          remap: { name: 'CC 74 → CC 1', m: { type: 'cc', lo: 74, hi: 74 }, a: { num: 1 } },
          transpose: { name: 'Transpose +12', m: { type: 'note' }, a: { add: 12 } },
          chan: { name: 'Everything → channel 2', m: { type: 'any' }, a: { ch: 2 } },
          block: { name: 'Block aftertouch', m: { type: 'at' }, a: { block: true } }
        }[this.dataset.preset];
        var l = rulesList(); l.push(newRule(P)); set('rules', l); renderRules();
      });
    });

    // sysex
    els.idreq.addEventListener('click', function () { els.idReply.textContent = 'waiting…'; [0x00, 0x7F].forEach(function (dev) { send([0xF0, 0x7E, dev, 0x06, 0x01, 0xF7], 'raw'); }); });
    els.rawsend.addEventListener('click', function () {
      try {
        var b = parseHex(els.raw.value);
        if (!b.length) throw new Error('nothing to send');
        if (b[0] < 0x80) throw new Error('first byte must be a status byte (80–FF)');
        if (b[0] === 0xF0 && b[b.length - 1] !== 0xF7) throw new Error('SysEx must end with F7');
        els.rawerr.textContent = ''; send(b, 'raw'); toast('Sent ' + b.length + ' bytes');
      } catch (e) { els.rawerr.textContent = e.message; }
    });
    els.rxcopy.addEventListener('click', function () { if (navigator.clipboard) navigator.clipboard.writeText(els.rx.value); toast('Copied'); });
    els.rxraw.addEventListener('click', function () { els.raw.value = els.rx.value; });

    // monitor
    els.monhex.addEventListener('change', function () { set('hex', this.checked); });
    els.monpause.addEventListener('change', function () { monPaused = this.checked; });
    els.monclear.addEventListener('click', function () {
      // rows still waiting for the next frame go too (a Panic just before Clear)
      monQ = []; if (monRaf) { cancelAnimationFrame(monRaf); monRaf = 0; }
      els.mon.innerHTML = ''; monCount = 0; els.monCount.textContent = '';
    });
    els.monexport.addEventListener('click', function () {
      var txt = Array.prototype.map.call(els.mon.children, function (r) { return Array.prototype.map.call(r.children, function (c) { return c.textContent; }).join('\t'); }).join('\n');
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain' })); a.download = 'midi-log.txt'; a.click();
    });

    // learn / housekeeping
    els.naming.addEventListener('change', function () { set('naming', parseInt(this.value, 10)); buildKeyboard(); });
    els.export.addEventListener('click', function () {
      kvFlush();
      var o = {}; ['ch', 'oct', 'vel', 'thru', 'rulesIn', 'rulesApp', 'profile', 'dev', 'model', 'ccs', 'rules', 'hex', 'naming', 'msb', 'lsb', 'prog', 'outId', 'kv', 'deck', 'decklib', 'deckvals', 'names'].forEach(function (k) { o[k] = g(k, null); });
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(o, null, 1)], { type: 'application/json' })); a.download = 'soundlab-midi-hub.json'; a.click();
    });
    els['import'].addEventListener('click', function () { els.importfile.click(); });
    els.importfile.addEventListener('change', function () {
      var f = this.files[0]; if (!f) return;
      f.text().then(function (t) { var o = JSON.parse(t); for (var k in o) if (o[k] !== null) set(k, o[k]); render(); installFilter(); toast('Setup imported'); })
        .catch(function () { toast('That is not a setup file of the MIDI page'); });
    });
    els.reset.addEventListener('click', function () {
      // the sound library (decklib) and your program names survive a Hub
      // reset: the Deck's own two-step 'Delete all sounds' removes them
      ['ch', 'oct', 'vel', 'thru', 'rulesIn', 'rulesApp', 'profile', 'dev', 'model', 'ccs', 'rules', 'hex', 'naming', 'msb', 'lsb', 'prog', 'view', 'deck', 'deckvals'].forEach(function (k) { set(k, null); });
      render(); installFilter(); toast('The MIDI page is reset');   // (the clock is a My gear switch since 3.0: a Hub reset leaves it)
    });

    root.querySelector('#mh-views').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) view(b.dataset.view); });
  }

  function renderCcs() {
    var l = ccs() || DEFAULT_CCS.map(function (c) { return { cc: c.cc, name: c.name, val: 0 }; });
    els.ccgrid.innerHTML = '';
    l.forEach(function (c, i) {
      var el = document.createElement('div'); el.className = 'mh-ctl';
      el.title = 'Sends B' + ch().toString(16).toUpperCase() + ' ' + hex([c.cc]) + ' vv';
      el.innerHTML = '<div class="mh-ctl-top"><b>' + esc(c.name || ('CC ' + c.cc)) + '</b><span class="muted small">CC ' + c.cc + '</span><span class="mh-mono mh-val">' + (c.val || 0) + '</span><button type="button" class="btn sm" title="remove">' + App.icon('close', 12) + '</button></div>' +
        '<input type="range" min="0" max="127" value="' + (c.val || 0) + '">';
      var r = el.querySelector('input');
      r.addEventListener('input', function () { var was = c.val || 0; c.val = parseInt(r.value, 10); el.querySelector('.mh-val').textContent = c.val; cc(c.cc, c.val); set('ccs', l); remember(ccsStep(ch(), c.cc, c.name, was, c.val)); });
      r.addEventListener('dblclick', function () { r.value = 0; r.dispatchEvent(new Event('input')); });
      el.querySelector('button').addEventListener('click', function () { l.splice(i, 1); set('ccs', l); renderCcs(); });
      els.ccgrid.appendChild(el);
    });
  }
  // a CC slider step (Ctrl+Z): the slider list is one for every Part, the
  // message goes to the Part it was sent on
  function ccsStep(part, n, name, was, v) {
    var label = name || ccName(n) || 'CC ' + n;
    return { id: 'ccs:' + part + ':' + n, from: was, to: v, text: function (x, redo) { return label + (redo ? ' to ' : ' back to ') + x; },
      set: function (x) {
        var l = ccs() || DEFAULT_CCS.map(function (d) { return { cc: d.cc, name: d.name, val: 0 }; }), row = l.filter(function (d) { return d.cc === n; })[0];
        if (row) { row.val = x; set('ccs', l); if (els.ccgrid) renderCcs(); }
        return send([0xB0 | part, n & 127, clamp(x, 0, 127)]);
      } };
  }
  function renderSwitches() {
    els.switches.innerHTML = '';
    SWITCHES.forEach(function (s) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'btn sm' + (sw[s.cc] ? ' active' : ''); b.textContent = s.name + ' (CC' + s.cc + ')';
      b.addEventListener('click', function () { sw[s.cc] = !sw[s.cc]; b.classList.toggle('active', !!sw[s.cc]); cc(s.cc, sw[s.cc] ? 127 : 0); });
      els.switches.appendChild(b);
    });
  }

  function renderRules() {
    var list = rules(), host = els.rules; host.innerHTML = '';
    if (!list.length) { host.innerHTML = '<div class="card muted small">No rules yet. Add one, or load an example above.</div>'; return; }
    var chOpts = function (sel, any) { var h = '<option value="0">' + any + '</option>'; for (var k = 1; k <= 16; k++) h += '<option value="' + k + '"' + (sel === k ? ' selected' : '') + '>' + k + '</option>'; return h; };
    var TYPES = { any: 'Any', note: 'Note', cc: 'CC', pc: 'Program', pb: 'Pitch bend', at: 'Aftertouch' }, TO = { same: 'keep type', cc: '→ CC', note: '→ Note', pc: '→ Program' };
    list.forEach(function (r, i) {
      var el = document.createElement('div'); el.className = 'mh-rule card' + (r.on ? '' : ' off');
      var tOpts = '', toOpts = ''; for (var t in TYPES) tOpts += '<option value="' + t + '"' + (r.m.type === t ? ' selected' : '') + '>' + TYPES[t] + '</option>';
      for (var o in TO) toOpts += '<option value="' + o + '"' + (r.a.to === o ? ' selected' : '') + '>' + TO[o] + '</option>';
      el.innerHTML =
        '<div class="row tight"><label class="mh-chk"><input type="checkbox" data-k="on"' + (r.on ? ' checked' : '') + '> On</label>' +
          '<input type="text" data-k="name" placeholder="rule name" value="' + esc(r.name || '') + '" style="width:150px">' +
          '<button type="button" class="btn sm' + (learning === r || (learning && learning.id === r.id) ? ' active' : '') + '" data-act="learn">' + ((learning && learning.id === r.id) ? 'Listening… play something' : 'Learn') + '</button>' +
          '<span style="flex:1"></span><button type="button" class="btn sm" data-act="up"' + (i === 0 ? ' disabled' : '') + '>' + App.icon('up', 12) + '</button><button type="button" class="btn sm" data-act="down"' + (i === list.length - 1 ? ' disabled' : '') + '>' + App.icon('down', 12) + '</button><button type="button" class="btn sm" data-act="del">' + App.icon('close', 12) + '</button></div>' +
        '<div class="row tight"><b class="mh-w">When</b><label class="field">port<input type="text" data-k="m.port" placeholder="any" value="' + esc(r.m.port || '') + '" style="width:84px" title="Only messages from a port whose name contains this"></label><label class="field">type<select data-k="m.type">' + tOpts + '</select></label><label class="field">channel<select data-k="m.ch">' + chOpts(r.m.ch, 'any') + '</select></label>' +
          '<label class="field">number<input type="number" data-k="m.lo" min="0" max="127" value="' + r.m.lo + '"></label><label class="field">to<input type="number" data-k="m.hi" min="0" max="127" value="' + r.m.hi + '"></label></div>' +
        '<div class="row tight"><b class="mh-w">Do</b><label class="mh-chk"><input type="checkbox" data-k="a.block"' + (r.a.block ? ' checked' : '') + '> Block</label>' +
          '<label class="field">convert<select data-k="a.to">' + toOpts + '</select></label><label class="field">channel<select data-k="a.ch">' + chOpts(r.a.ch, 'keep') + '</select></label>' +
          '<label class="field">number<input type="number" data-k="a.num" min="0" max="127" placeholder="keep" value="' + (r.a.num === '' || r.a.num == null ? '' : r.a.num) + '"></label>' +
          '<label class="field">add<input type="number" data-k="a.add" min="-127" max="127" value="' + (r.a.add || 0) + '"></label>' +
          '<label class="field">value %<input type="number" data-k="a.scale" min="0" max="400" value="' + (r.a.scale == null ? 100 : r.a.scale) + '"></label></div>';
      el.addEventListener('change', function (ev) {
        var k = ev.target.dataset.k; if (!k) return;
        var v = ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value, path = k.split('.'), o = r;
        for (var j = 0; j < path.length - 1; j++) o = o[path[j]];
        var leaf = path[path.length - 1];
        if (leaf === 'num') o[leaf] = v === '' ? '' : parseInt(v, 10);
        else if (['ch', 'lo', 'hi', 'add', 'scale'].indexOf(leaf) !== -1) o[leaf] = parseInt(v, 10) || 0;
        else o[leaf] = v;
        if (r.m.lo > r.m.hi) r.m.hi = r.m.lo;
        set('rules', list); el.classList.toggle('off', !r.on);
      });
      el.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-act]'); if (!b) return;
        var act = b.dataset.act;
        if (act === 'del') list.splice(i, 1);
        else if (act === 'up') { var tmp = list[i - 1]; list[i - 1] = list[i]; list[i] = tmp; }
        else if (act === 'down') { var tm2 = list[i + 1]; list[i + 1] = list[i]; list[i] = tm2; }
        else if (act === 'learn') { learning = (learning && learning.id === r.id) ? null : r; if (learning && !(midi() && midi().ready)) toast('Connect MIDI and pick an In port first'); }
        set('rules', list); renderRules();
      });
      host.appendChild(el);
    });
  }

  // ---- SysEx builders (profile-driven) ----
  function renderSysex() {
    var p = profile(), sx = p.sysex, card = els.sxcard;
    if (!sx) {
      card.innerHTML = '<h2>Parameter change / bulk request</h2><div class="muted small">The Generic profile has no SysEx template — pick a device profile, or send any message from Raw hex below using the format in your device’s MIDI implementation chart.</div>';
      return;
    }
    var addrFields = function (pref) { var h = ''; for (var i = 0; i < sx.addrLen; i++) h += '<input type="text" class="mh-mono mh-hexin" id="mh-' + pref + 'a' + i + '" value="00" maxlength="2">'; return h; };
    card.innerHTML =
      '<h2>' + esc(p.name) + ' SysEx</h2>' +
      '<div class="row tight"><label class="field">Device no.<input type="number" id="mh-sxdev" min="0" max="' + sx.devMax + '" value="' + clamp(parseInt(g('dev', 0), 10) || 0, 0, sx.devMax) + '"></label>' +
        '<label class="field">Model ID (hex)<input type="text" class="mh-mono" id="mh-sxmodel" value="' + esc(g('model', hex(sx.model))) + '" style="width:120px"></label></div>' +
      '<h3>Parameter change</h3>' +
      '<div class="row tight"><label class="field">Address<span class="row tight">' + addrFields('pc') + '</span></label><label class="field">Data (hex)<input type="text" class="mh-mono" id="mh-pcd" value="00" style="width:130px"></label><button type="button" class="btn sm primary" id="mh-pcsend">Send</button></div>' +
      '<div class="mh-mono muted small" id="mh-pcprev" style="margin-top:6px"></div><div class="muted small">' + esc(sx.paramHint) + '</div>' +
      '<h3>Bulk / dump request</h3>' +
      '<div class="row tight"><label class="field">Address<span class="row tight">' + addrFields('bd') + '</span></label>' +
        (sx.hasSize ? '<label class="field">Size (hex)<input type="text" class="mh-mono" id="mh-bdsize" value="00 00 00 01" style="width:110px"></label>' : '') +
        '<button type="button" class="btn sm" id="mh-bdsend">Request</button></div>' +
      '<div class="mh-mono muted small" id="mh-bdprev" style="margin-top:6px"></div><div class="muted small">' + esc(sx.bulkHint) + '</div>';
    card.querySelector('#mh-sxdev').addEventListener('change', function () { set('dev', clamp(parseInt(this.value, 10) || 0, 0, sx.devMax)); updatePreviews(); });
    card.querySelector('#mh-sxmodel').addEventListener('change', function () { try { var m = parseHex(this.value); set('model', hex(m)); } catch (e) { } this.value = g('model', hex(sx.model)); updatePreviews(); });
    card.querySelectorAll('input').forEach(function (i) { i.addEventListener('input', updatePreviews); });
    card.querySelector('#mh-pcsend').addEventListener('click', function () { var b = sxBytes('pc'); if (!b) return toast('Invalid hex'); send(b, 'raw'); toast('Sent ' + b.length + ' bytes'); });
    card.querySelector('#mh-bdsend').addEventListener('click', function () { var b = sxBytes('bd'); if (!b) return toast('Invalid hex'); send(b, 'raw'); toast('Requested'); });
    updatePreviews();
  }
  function sxBytes(which) {
    var sx = profile().sysex; if (!sx) return null;
    try {
      var o = { dev: clamp(parseInt(g('dev', 0), 10) || 0, 0, sx.devMax), model: parseHex(g('model', hex(sx.model))), addr: [], data: [], size: [] };
      for (var i = 0; i < sx.addrLen; i++) { var a = parseHex(els.sxcard.querySelector('#mh-' + which + 'a' + i).value); if (a.length !== 1) return null; o.addr.push(a[0] & 0x7F); }
      if (which === 'pc') { o.data = parseHex(els.sxcard.querySelector('#mh-pcd').value); if (!o.data.length) return null; return sx.paramChange(o); }
      if (sx.hasSize) { o.size = parseHex(els.sxcard.querySelector('#mh-bdsize').value); if (o.size.length !== sx.addrLen) return null; }
      return sx.bulkRequest(o);
    } catch (e) { return null; }
  }
  function updatePreviews() {
    if (!els.sxcard || !profile().sysex) return;
    var p = sxBytes('pc'), b = sxBytes('bd'), pp = els.sxcard.querySelector('#mh-pcprev'), bp = els.sxcard.querySelector('#mh-bdprev');
    if (pp) pp.textContent = p ? 'Will send: ' + hex(p) : '(invalid hex)';
    if (bp) bp.textContent = b ? 'Will send: ' + hex(b) : '(invalid hex)';
  }
  function renderNotes() {
    els.devnotes.innerHTML = profile().notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('');
  }

  // ---- module ----
  // ---- PLAYER: a MIDI or MusicXML file -> the synth ----
  // Plays through the Hub's synth output with the MIDI service's tracked
  // musical writer (App.midi.bindMusicalOutput), so Panic, leaving the page,
  // a port change or App.midi.flushMusicalOutputs release every note and
  // the pedal. Sends ONLY Note On/Off and sustain (CC64): program, bank,
  // other controllers and SysEx in a file are dropped, so the synth's
  // sounds and settings are never changed. Readers are local; nothing is
  // uploaded. Recognition (PDF -> notes) is not done here.
  var PL = { song: null, sender: null, timer: 0, playing: false, pos: 0, startWall: 0, startPos: 0, idx: 0, held: {}, sus: {}, painted: 0 };
  function plTempo() { var t = parseInt(g('plTempo', 100), 10); return t >= 25 && t <= 200 ? t : 100; }
  function plCap() { var v = parseInt(g('plVel', 90), 10); return v >= 20 && v <= 127 ? v : 90; }
  function plRoute() { return g('plRoute', 'file') === 'part' ? 'part' : 'file'; }
  function plLoop() { return g('plLoop', false) === true; }
  function clock(s) { s = Math.max(0, s || 0); var m = Math.floor(s / 60), x = Math.floor(s % 60); return m + ':' + (x < 10 ? '0' : '') + x; }

  // the readers and writers live in js/score-files.js (2.7.0, shared with Songs)
  var SF = window.SLScoreFiles;
  function plLoadFile(name, buf) { return SF.load(name, buf); }
  function songToMidi(song) { return SF.songToMidi(song, shiftNote); }

  function plOpenAsTab() {
    if (!PL.song) { toast('Open a file first'); return false; }
    if (!App.songs) { toast('The Songs page is not available'); return false; }
    var song = App.songs.fromMidi(songToMidi(PL.song), PL.song.title);
    if (!song) { toast('Nothing in this file fits a guitar'); return false; }
    song.from = 'from the MIDI page’s Player' + (plShift().on || plTrans() ? ', in the chosen key' : '');
    App.songs.load(song); App.switchTo('songs');
    return true;
  }

  function plSet(song) {
    plStop();
    PL.song = song; PL.pos = 0; PL.idx = 0;
    var k = detectSongKey(song), sh = plShift();
    song.key = { root: k.root, scale: k.scale };
    set('plShift', { on: sh.on, fr: k.root, fs: k.scale, tr: sh.tr, ts: sh.ts }); shiftCache.key = '';
    paintPlayer();
    return { title: song.title, notes: song.notes, duration: song.duration, channels: song.channels.slice(), warnings: song.warnings.slice() };
  }

  function scoreToSong(score) { return SF.scoreToSong(score); }
  function scoreToMidi(score) { return SF.scoreToMidi(score); }

  // KEY SHIFTER: transpose by semitones, and/or move the piece into another
  // key and scale by scale degree (C major -> A minor turns every 3rd, 6th
  // and 7th into the minor ones; notes outside the source scale move with
  // the key). Store midihub.plTrans (-12..12) and midihub.plShift
  // {on, fr, fs, tr, ts} (roots 0-11, seven-note Theory scale ids). The
  // source key is guessed when a song loads. Changing either while playing
  // re-starts the sounding notes, so every Note Off matches its Note On.
  var SHIFT_SCALES = ['major', 'aeolian', 'dorian', 'mixolydian', 'phrygian', 'lydian', 'locrian', 'harmonicMinor', 'melodicMinor', 'phrygDom'];
  function plTrans() { var t = parseInt(g('plTrans', 0), 10); return t >= -12 && t <= 12 ? t : 0; }
  function plShift() {
    var o = g('plShift', null) || {}, sc = function (x, d) { return SHIFT_SCALES.indexOf(x) !== -1 ? x : d; }, rt = function (x, d) { x = parseInt(x, 10); return x >= 0 && x <= 11 ? x : d; };
    return { on: o.on === true, fr: rt(o.fr, 0), fs: sc(o.fs, 'major'), tr: rt(o.tr, 9), ts: sc(o.ts, 'aeolian') };
  }
  function keyName(root, scale) { return Theory.pcName(root, Theory.keyNames(root, scale)) + ' ' + (scale === 'aeolian' ? 'minor' : Theory.SCALES[scale].name.replace(/\s*\(.*\)$/, '').toLowerCase()); }
  // duration-weighted pitch classes against each major / natural minor key;
  // ties go to the key whose tonic sounds most
  function detectSongKey(song) {
    var w = new Array(12).fill(0), open = {};
    song.events.forEach(function (e) {
      var k = e.ch + '/' + e.n;
      if (e.k === 'on') open[k] = e.t;
      else if (e.k === 'off' && open[k] != null) { w[e.n % 12] += Math.max(0.05, e.t - open[k]); delete open[k]; }
    });
    var best = { score: -1, root: 0, scale: 'major' };
    ['major', 'aeolian'].forEach(function (scale) {
      for (var r = 0; r < 12; r++) {
        var info = Theory.scaleInfo(r, scale), sc = 0;
        for (var pc = 0; pc < 12; pc++) if (info.pcSet.has(pc)) sc += w[pc];
        sc += w[r] * 0.5 + w[(r + 7) % 12] * 0.2;
        if (sc > best.score + 1e-9) best = { score: sc, root: r, scale: scale };
      }
    });
    return best;
  }
  var shiftCache = { key: '', map: null };
  function shiftMap() {
    var sh = plShift(), t = plTrans(), key = JSON.stringify([sh, t]);
    if (shiftCache.key === key) return shiftCache.map;
    var map = new Array(128);
    var from = Theory.scaleInfo(sh.fr, sh.fs), to = Theory.scaleInfo(sh.tr, sh.ts);
    var rootMove = ((sh.tr - sh.fr + 18) % 12) - 6; // nearest way to the new key: -6..+5
    for (var n = 0; n < 128; n++) {
      var m = n;
      if (sh.on) {
        var pc = n % 12, step = from.pcToStep.get(pc);
        if (step === undefined) m = n + rootMove;
        else {
          var rel = (pc - sh.fr + 12) % 12, trel = (to.pcs[step] - sh.tr + 12) % 12;
          m = n - rel + rootMove + trel;
        }
      }
      m += t;
      while (m > 127) m -= 12;
      while (m < 0) m += 12;
      map[n] = m;
    }
    shiftCache = { key: key, map: map };
    return map;
  }
  function shiftNote(n) { return shiftMap()[n]; }
  function plReshift(apply) { var was = PL.playing; if (was) plPause(); apply(); shiftCache.key = ''; if (was) plPlay(); else paintPlayer(); }

  function plNow() { return PL.startPos + (performance.now() - PL.startWall) / 1000 * plTempo() / 100; }
  function plSend(bytes) { if (PL.sender) PL.sender(bytes); }
  function plEmit(e) {
    var c = plRoute() === 'part' ? ch() : e.ch, n = e.k === 'sus' ? 64 : shiftNote(e.n), key = c + '/' + n;
    if (e.k === 'on') {
      if (PL.held[key]) plSend([0x80 | c, n, 0]);
      PL.held[key] = [c, n];
      plSend([0x90 | c, n, Math.max(1, Math.min(127, Math.round(e.v * plCap() / PL.song.peak)))]);
    } else if (e.k === 'off') {
      if (!PL.held[key]) return;
      delete PL.held[key];
      plSend([0x80 | c, n, 0]);
    } else {
      PL.sus[c] = e.v >= 64;
      plSend([0xB0 | c, 64, e.v]);
    }
  }
  function plRelease() {
    Object.keys(PL.held).forEach(function (k) { var h = PL.held[k]; plSend([0x80 | h[0], h[1], 0]); });
    Object.keys(PL.sus).forEach(function (c) { if (PL.sus[c]) plSend([0xB0 | +c, 64, 0]); });
    PL.held = {}; PL.sus = {};
  }
  function plSeekIdx(pos) { var ev = PL.song.events, i = 0; while (i < ev.length && ev[i].t < pos - 1e-6) i++; return i; }
  function plTick() {
    if (!PL.playing || !PL.song) return;
    var now = plNow(), ev = PL.song.events;
    while (PL.idx < ev.length && ev[PL.idx].t <= now) plEmit(ev[PL.idx++]);
    PL.pos = Math.min(now, PL.song.duration);
    if (PL.idx >= ev.length) {
      if (plLoop()) { plRelease(); PL.pos = 0; PL.startPos = 0; PL.startWall = performance.now(); PL.idx = 0; }
      else { plStop(); toast('Finished: ' + PL.song.title); return; }
    }
    if (performance.now() - PL.painted > 120) paintPlayerTime();
  }
  function plPlay() {
    if (!PL.song) { toast('Open a MIDI or MusicXML file first'); return false; }
    if (PL.playing) return true;
    var m = midi();
    if (!hasOut()) { toast('No synth output — connect MIDI and pick one above'); return false; }
    PL.sender = m.bindMusicalOutput ? m.bindMusicalOutput(hubOutId()) : function (b) { return sendOut(b); };
    if (!PL.sender) { toast('The synth output is not available'); return false; }
    if (PL.pos >= PL.song.duration) PL.pos = 0;
    PL.idx = plSeekIdx(PL.pos);
    PL.playing = true; PL.startPos = PL.pos; PL.startWall = performance.now();
    clearInterval(PL.timer); PL.timer = setInterval(plTick, 8);
    plTick(); paintPlayer();
    return true;
  }
  function plPause(quiet) {
    if (!PL.playing) return;
    PL.pos = plNow(); PL.playing = false;
    clearInterval(PL.timer); PL.timer = 0;
    plRelease(); PL.sender = null;
    if (quiet !== true) paintPlayer();   // plStop paints once, at the start position
  }
  function plStop() {
    if (PL.playing) plPause(true);
    PL.pos = 0; PL.idx = 0; paintPlayer();
  }
  function plSeek(pos) {
    if (!PL.song) return;
    var was = PL.playing;
    if (was) plPause();
    PL.pos = Math.max(0, Math.min(PL.song.duration, pos)); PL.idx = plSeekIdx(PL.pos);
    if (was) plPlay(); else paintPlayer();
  }

  // THE MASTER TRANSPORT (the top bar's Play / Pause / Stop): the Player hands itself over
  // only while a file is open (the page's `transport` is null without one). The same
  // functions as the Player's own buttons; it plays only while this page shows, as before.
  var plSig = '';
  function plState() { return { playing: PL.playing, paused: !PL.playing && !!PL.song && PL.pos > 0, recording: false }; }
  function plNote() {
    var st = plState(), sig = !PL.song ? '' : (st.playing ? 'p' : st.paused ? 'h' : '-') + PL.song.title;
    if (sig === plSig) return;
    plSig = sig;
    App.emit('transport:changed', { page: 'midihub' });
  }
  var plTransport = {
    label: function () { return PL.song ? String(PL.song.title || 'MIDI file') : 'MIDI file'; },
    state: plState,
    play: function () { if (App.active === 'midihub') plPlay(); },
    pause: function () { plPause(); },
    stop: function () { plStop(); }
  };
  // the top bar's Stop stops everything: a playing or paused file goes back to its start
  App.on('transport:claim', function (d) { if (d && d.owner === 'master' && (PL.playing || PL.pos > 0)) plStop(); });

  function paintPlayerTime() {
    PL.painted = performance.now();
    if (!els.pltime || !PL.song) return;
    els.pltime.textContent = clock(PL.pos / (plTempo() / 100)) + ' / ' + clock(PL.song.duration / (plTempo() / 100));
    if (els.plseek && document.activeElement !== els.plseek) els.plseek.value = Math.round(1000 * PL.pos / (PL.song.duration || 1));
  }
  function paintPlayer() {
    plNote();
    if (!els.plinfo) return;
    var s = PL.song;
    els.plinfo.innerHTML = s ? '<b>' + esc(s.title) + '</b> <span class="muted">· ' + esc(s.source) + ' · ' + s.notes + (s.notes === 1 ? ' note · ' : ' notes · ') + clock(s.duration) +
      ' · channel' + (s.channels.length === 1 ? ' ' : 's ') + s.channels.join(', ') + '</span>' : '<span class="muted">No file open.</span>';
    els.plwarn.hidden = !(s && s.warnings.length);
    els.plwarn.innerHTML = s ? s.warnings.map(esc).join('<br>') : '';
    els.plplay.textContent = PL.playing ? 'Pause' : 'Play';
    els.plplay.classList.toggle('active', PL.playing);
    els.plplay.disabled = els.plstop.disabled = els.plseek.disabled = !s;
    els.pltab.disabled = !s || !App.songs;
    var n = hubOutName();
    els.plout.textContent = n ? '→ ' + n + (plRoute() === 'part' ? ' · ' + partLabel() + ' ' + (ch() + 1) : '') : 'No synth output yet — connect MIDI above';
    els.plpartlab.textContent = 'All on ' + partLabel() + ' ' + (ch() + 1);
    var sh = plShift(), t = plTrans();
    els.plshift.checked = sh.on; els.plkeys.hidden = !sh.on; els.pltrans.value = String(t);
    els.plfr.value = String(sh.fr); els.plfs.value = sh.fs; els.pltr.value = String(sh.tr); els.plts.value = sh.ts;
    [[els.plfr, sh.fs], [els.pltr, sh.ts]].forEach(function (x) { for (var i = 0; i < x[0].options.length; i++) x[0].options[i].textContent = Theory.pcName(i, Theory.keyNames(i, x[1])); });
    var parts = [];
    if (s && s.key) parts.push('Sounds like ' + keyName(s.key.root, s.key.scale) + '.');
    if (sh.on) parts.push('Playing ' + keyName(sh.fr, sh.fs) + ' as ' + keyName(sh.tr, sh.ts) + '.');
    if (t) parts.push('Transposed ' + (t > 0 ? 'up ' : 'down ') + Math.abs(t) + ' semitone' + (Math.abs(t) === 1 ? '' : 's') + '.');
    els.plkeyinfo.textContent = parts.join(' ');
    root.querySelectorAll('[data-plroute]').forEach(function (b) { var on = b.getAttribute('data-plroute') === plRoute(); b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
    paintPlayerTime();
  }
  function wirePlayer() {
    els.plfile.addEventListener('change', function () {
      var f = this.files && this.files[0]; this.value = '';
      if (!f) return;
      if (f.size > 8 * 1024 * 1024) { toast('That file is over 8 MB'); return; }
      f.arrayBuffer().then(function (buf) { return plLoadFile(f.name, buf); }).then(function (song) { plSet(song); toast('Ready: ' + song.title); })
        .catch(function (e) { toast(e && e.message || 'Could not read that file'); });
    });
    els.plplay.addEventListener('click', function () { if (PL.playing) plPause(); else plPlay(); });
    els.plstop.addEventListener('click', plStop);
    els.plseek.addEventListener('change', function () { if (PL.song) plSeek(PL.song.duration * this.value / 1000); });
    els.pltempo.addEventListener('change', function () {
      var was = PL.playing; if (was) { PL.pos = plNow(); PL.startPos = PL.pos; PL.startWall = performance.now(); }
      set('plTempo', parseInt(this.value, 10)); paintPlayerTime();
    });
    els.plvel.addEventListener('input', function () { set('plVel', parseInt(this.value, 10)); els.plvelv.textContent = this.value; });
    els.plloop.addEventListener('change', function () { set('plLoop', this.checked); });
    els.pltab.addEventListener('click', plOpenAsTab);
    var roots = ''; for (var r = 0; r < 12; r++) roots += '<option value="' + r + '">' + Theory.pcName(r, Theory.FLAT_KEYS.has(r)) + '</option>';
    var scales = SHIFT_SCALES.map(function (x) { return '<option value="' + x + '">' + esc(Theory.SCALES[x].name.replace(/\s*\(.*\)$/, '')) + '</option>'; }).join('');
    els.plfr.innerHTML = els.pltr.innerHTML = roots; els.plfs.innerHTML = els.plts.innerHTML = scales;
    els.pltrans.addEventListener('change', function () { var v = parseInt(this.value, 10); plReshift(function () { set('plTrans', v); }); });
    els.plshift.addEventListener('change', function () { var on = this.checked; plReshift(function () { var sh = plShift(); sh.on = on; set('plShift', sh); }); });
    [['plfr', 'fr', true], ['plfs', 'fs', false], ['pltr', 'tr', true], ['plts', 'ts', false]].forEach(function (x) {
      els[x[0]].addEventListener('change', function () { var v = x[2] ? parseInt(this.value, 10) : this.value; plReshift(function () { var sh = plShift(); sh[x[1]] = v; set('plShift', sh); }); });
    });
    root.querySelector('.mh-plroute').addEventListener('click', function (e) {
      var b = e.target.closest('[data-plroute]'); if (!b) return;
      var was = PL.playing; if (was) plPause();
      set('plRoute', b.getAttribute('data-plroute'));
      if (was) plPlay(); else paintPlayer();
    });
  }

  function init(el) {
    root = el;
    App.injectCSS('midihub',
      '.mh-top h2 .small{font-weight:400;margin-left:8px;letter-spacing:0}' +
      '.mh-status{font-size:12.5px}.mh-status.ok{color:var(--green)}.mh-status.bad{color:var(--red)}' +
      '.mh-warn{color:var(--red);margin-top:6px}' +
      '.mh-chk{display:inline-flex;gap:6px;align-items:center;font-size:12.5px;color:var(--muted)}' +
      '.mh-act{margin-top:6px;color:var(--muted)}.mh-act>span{display:inline-flex;align-items:center;gap:4px}' +
      '.mh-led{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--line);transition:background .08s}.mh-led.in.lit{background:var(--accent)}.mh-led.out.lit{background:var(--green)}' +
      '.mh-mono{font-family:ui-monospace,Consolas,Menlo,monospace;font-size:12px;color:var(--text)}' +
      '.mh-seg{margin:0 0 12px;flex-wrap:wrap}' +
      '.mh-kb{position:relative;height:150px;user-select:none;touch-action:none}' +
      '.mh-wk{position:absolute;top:0;bottom:0;background:#f4f1ea;border:1px solid #8a8378;border-radius:0 0 5px 5px;color:#5a5248;font-size:12px;display:flex;align-items:flex-end;justify-content:center;padding-bottom:4px;cursor:pointer}' +
      '.mh-bk{position:absolute;top:0;height:60%;background:#1b1719;border:1px solid #000;border-radius:0 0 4px 4px;z-index:2;cursor:pointer}' +
      '.mh-wk.on{background:var(--accent)}.mh-bk.on{background:var(--accent-dim)}' +
      '.mh-vs{text-align:center}.mh-vs input[type=range]{writing-mode:vertical-lr;direction:rtl;height:120px;width:30px}' +
      '.mh-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}' +
      '.mh-ctl{background:var(--card2);border:1px solid var(--line);border-radius:10px;padding:8px 10px}.mh-ctl-top{display:flex;gap:8px;align-items:center;font-size:12.5px}.mh-ctl-top b{flex:1}.mh-ctl input[type=range]{width:100%}' +
      '.mh-val{min-width:26px;text-align:right}' +
      '.mh-rule{padding:10px 14px;margin-bottom:8px}.mh-rule.off{opacity:.55}.mh-rule .row{margin-bottom:6px}.mh-rule .row:last-child{margin-bottom:0}.mh-w{width:44px}' +
      '.mh-rule input[type=number],.mh-sxcard input[type=number]{width:68px}' +
      '.mh-hexin{width:46px;padding-left:4px;padding-right:4px;text-align:center}' +
      '#mh-raw,#mh-rx{width:100%;min-height:64px;font-family:ui-monospace,Consolas,Menlo,monospace;font-size:12px;background:var(--card2);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:8px}' +
      '.mh-err{color:var(--red)}' +
      '.mh-mon{height:420px;overflow:auto;background:var(--card2);border:1px solid var(--line);border-radius:8px;font-family:ui-monospace,Consolas,Menlo,monospace;font-size:12px}' +
      '.mh-r{display:grid;grid-template-columns:64px 34px 34px 1fr 1fr;gap:8px;padding:2px 8px;border-bottom:1px solid var(--line-soft)}.mh-r.in .mh-dir{color:var(--accent-ink)}.mh-r.out .mh-dir{color:var(--sl-ok,var(--green))}.mh-t,.mh-hex{color:var(--muted)}' +
      '.mh-learn ol,.mh-learn ul{padding-left:20px;line-height:1.5}.mh-learn h3{margin-top:16px}' +
      '.mh-table{border-collapse:collapse;width:100%;font-size:13px}.mh-table td,.mh-table th{border:1px solid var(--line);padding:5px 8px;text-align:left;vertical-align:top}.mh-table th{background:var(--card2)}' +
      '.mh-toast{position:fixed;left:50%;bottom:76px;transform:translateX(-50%);background:var(--card);border:1px solid var(--accent);padding:8px 14px;border-radius:9px;z-index:50;font-size:13px}' +
      '.mh-cv-head{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}.mh-cv-head h2{margin:0}' +
      '.mh-parts{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:12px 0}.mh-plab{font-size:12.5px;color:var(--muted);font-weight:600;margin-right:4px}' +
      '.mh-parts button{min-width:40px;height:38px;border-radius:9px;border:1px solid var(--line);background:var(--card2);color:var(--text);font-weight:600;cursor:pointer}' +
      '.mh-parts button.active{background:var(--accent);color:#1c1206;border-color:var(--accent)}' +
      '.mh-hero{display:flex;justify-content:center;margin:4px 0 8px}' +
      '.mh-knobs{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:12px}' +
      '.mh-knob{display:grid;justify-items:center;gap:2px;padding:10px 6px 8px;border-radius:12px;background:var(--card2);border:1px solid var(--line);cursor:ns-resize;touch-action:none;user-select:none;outline:none}' +
      '.mh-knob:focus-visible{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent-glow)}' +
      '.mh-knob svg{width:72px;height:72px}.mh-knob.hero svg{width:132px;height:132px}.mh-knob.hero{padding:14px 28px 12px}' +
      '.mh-ktrack{fill:none;stroke:var(--line);stroke-width:6;stroke-linecap:round}.mh-karc{fill:none;stroke:var(--accent);stroke-width:6;stroke-linecap:round}' +
      '.mh-kptr{stroke:var(--text);stroke-width:4;stroke-linecap:round}' +
      '.mh-kv{font:400 26px/1 var(--font-display);font-variant-numeric:tabular-nums}.mh-knob.hero .mh-kv{font-size:40px}.mh-kn{font-size:13px;font-weight:600}.mh-knob small{font-size:12px}' +
      '.mh-cv h3{margin:16px 0 8px}' +
      '.mh-cv-prog{display:grid;grid-template-columns:1fr auto 1fr;gap:12px;align-items:center;margin-top:16px}.mh-cv-prog .btn{min-height:52px;font-size:16px}' +
      '.mh-cv-pnum{display:grid;justify-items:center;gap:2px;min-width:110px}.mh-cv-pnum b{font:400 44px/1 var(--font-display)}' +
      '.mh-cv-acts{justify-content:center;margin-top:12px}' +
      '.mh-pl .row{margin-top:10px}.mh-pltrans{display:flex;gap:10px;align-items:center;margin-top:12px}.mh-pltrans .btn{min-height:48px;min-width:96px;font-size:16px}' +
      '.mh-plkey{align-items:flex-end}.mh-plkeys{gap:10px}#mh-plseek{width:100%;margin-top:8px}.mh-plopts{align-items:flex-end}.mh-plroute{flex-wrap:wrap}.mh-pl details{margin-top:10px}' +
      '@media (max-width:700px){.mh-r{grid-template-columns:56px 30px 30px 1fr}.mh-hex{display:none}.mh-knobs{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.mh-knob svg{width:60px;height:60px}.mh-knob.hero svg{width:110px;height:110px}.mh-parts button{min-width:34px;height:36px}}'
    );
    t0 = performance.now();
    render();
    installFilter();
    App.on('midi:raw', onRaw);
    App.on('midihub:lumiplays', function () { paintPorts(); });
    App.on('rig', function () { autoProfile(); if (root && els.status) paintPorts(); });
    App.on('midi:out', function (d) { if (d && d.bytes) logMsg('out', d.bytes); });
    // soundLAB's clock tells its own bytes ('clock:out', not 'midi:out'): Start / Continue /
    // Stop always, the ticks only with the Monitor's Clock box (24 a beat bury the rest)
    App.on('clock:out', function (d) {
      if (!d || !d.bytes || d.kind !== 'synth') return;
      if (d.bytes[0] === 0xF8 && !(els.monClock && els.monClock.checked)) return;
      logMsg('out', d.bytes);
    });
    App.on('clock', paintClock);
    // only a change of the Hub's OWN output stops what sounds on it (until 3.0 every
    // 'midi:state', even a second Connect press, cut every held note)
    var outKey = '';
    App.on('midi:state', function () {
      syncOut();
      autoProfile();
      var info = outInfo(), key = info.none ? '' : String(info.id) + '|' + info.name;
      if (key !== outKey) { outKey = key; flushHub('MIDI Hub output changed'); }
      // another synth: its wheels are at rest (the same one back again after its cable was out: as they were left)
      if (!info.none && info.name !== wheelOut) { if (wheelOut) { turned = { mod: {}, expr: {} }; hand = { mod: 0, expr: 1 }; pressed = { mod: 0, expr: 1 }; sung = 1; afterAt = {}; soundGone(); moved('mod', 0, 'flush'); moved('expr', 1, 'flush'); } wheelOut = info.name; }
      if (App.lumiTouch && !App.lumiTouch.here()) sizeHome();      // (the amount is a LUMI's setting)
      paintPorts();
    });
    App.on('midi:beforeoutput', function () { if (outInfo().shared) { wheelsHome(); sizeHome(); flushHub('Selected MIDI output changing'); } });
    // the owner picked another line, amount or job for pressing: what was on its way by the old one goes back first
    App.on('lumi:shape', function (e) { if (e.g === 'press') pressHome(); else if (e.g === 'slide' && App.lumiTouch.n === null) sizeHome(); });
    App.on('midi:out', function (e) { if (e && e.bytes && (e.bytes[0] & 0xF0) === 0xC0 && (e.port || '') === hubOutName()) soundGone(); });
    App.on('rig', function () { if (rig() && rig().owner === false) sizeHome(); });
    scaleBoundary();
    ['scale:lock', 'scale:boundary', 'fb:set', 'fb:scale'].forEach(function (name) { App.on(name, scaleBoundary); });
    App.on('tempo', paintClock);
    App.on('lights', paintPorts);
    document.addEventListener('keyup', function (e) {
      if (App.active !== 'midihub') return;
      if (e.code in KB_KEYS) release(base() + KB_KEYS[e.code]);
      else if (e.code === 'Space') setSustain(false);
    });
    window.addEventListener('blur', function () { releaseAll(); flushHub('Window lost focus', true); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) { releaseAll(); flushHub('App hidden', true); kvFlush(); } });
    window.addEventListener('pagehide', function () { plPause(); releaseAll(); wheelsHome(); flushHub('Page closed'); sizeHome(); kvFlush(); });
    // MIDI can be there, and the synth can have answered, before this page is built (a slow start): take both in now,
    // no event comes again for them (the Device stayed on Generic, and the next port change cut what sounded)
    syncOut(); autoProfile();
    var was = outInfo(); outKey = was.none ? '' : String(was.id) + '|' + was.name;
  }

  // ---- the API the Synth Deck (js/synthdeck.js) drives; also SLMidiHub.api ----
  var HUB_API = {
    lumiPlays: function (on) { return on === undefined ? lumiPlaysOn() : setLumiPlays(on); },
    // 2.8.3: the octaves the LUMI's notes move on the synth, and how far they can
    lumiShift: function (oct) { return oct === undefined ? lumiShift() : setLumiShift(oct); },
    lumiShiftRoom: lumiShiftRoom,
    playKey: playKey,                 // 3.1: the keyboard on the MODX Wave page
    voiceBend: voiceBend, voiceLoud: voiceLoud,      // 3.6: my voice plays the synth
    wheel: wheel, wheels: function () { return wheelAt; }, wheelsHome: wheelsHome,      // 3.4: the wheels beside it
    bendFar: bendFar,                 // 3.5: as far as the sound itself bends
    // 3.0, for js/rig.js: the output and whether soundLAB may trust it, Thru, the profile, a
    // full stop of what the Hub passed on, the output picked from another place
    outInfo: outInfo,
    thruOn: function () { return g('thru', false) === true; },
    forwards: forwards,
    pickOut: pickOut,
    flush: function (reason) { flushHub(reason || 'Stopped'); },
    panic: panic,
    setProfile: function (k, quiet) { if (!PROFILES[k] || k === profileKey() || !els.profile) return false; els.profile.value = k; quietProfile = !!quiet; try { els.profile.dispatchEvent(new Event('change')); } finally { quietProfile = false; } return true; },
    busy: function () { return PL.playing ? 'playing' : clockOn() ? 'clock' : ''; },
    g: g, set: set, ch: ch, pickPart: pickPart, profile: profile, profileKey: profileKey, PROFILES: PROFILES, partLabel: partLabel,
    kv: kv, kvGet: kvGet, setKv: setKv, kvFlush: kvFlush, allKnobs: allKnobs, knobDef: knobDef, turn: turn, turnOn: turnOn, knobName: knobName, paintKnob: paintKnob, paintKnobEl: paintKnobEl,
    knobHTML: knobHTML, arcPath: arcPath, wireKnobs: wireKnobs, renderControl: renderControl,
    cc: cc, sendCh: sendCh, send: send, sendProgram: sendProgram, progNum: progNum, paintProg: paintProg,
    hubOutId: hubOutId, hubOutName: hubOutName, hasOut: hasOut, midi: midi, get sysexOk() { var m = midi(); return !!(m && m.sysexOk); },
    // Synth out from another page (js/connect.js): the same store the select writes
    setOut: function (id) { pickOut(id == null || id === '' ? 'shared' : id); },
    toast: toast, esc: esc, clamp: clamp, hex: hex, parseHex: parseHex, decode: decode, noteName: noteName, ccName: ccName, view: view,
    cv: function () { return root && root.querySelector('.mh-cv'); }, root: function () { return root; }, els: function () { return els; }
  };

  App.register('midihub', {
    init: init,
    onShow: function () { paintPorts(); paintClock(); if (midi() && midi().supported && !midi().ready && App.store.get('midi.wanted', false)) midi().enable().then(paintPorts).catch(function () { }); },
    onHide: function () { plPause(); if (App.synthDeck && App.synthDeck.stop) App.synthDeck.stop(); releaseAll(); if (sustain) setSustain(false); flushHub('MIDI Hub left', true); kvFlush(); },
    onBack: function () { return !!(App.synthDeck && App.synthDeck.onBack && App.synthDeck.onBack()); },
    onRemote: function (action) { return App.synthDeck && g('view', 'control') === 'control' ? App.synthDeck.remote(action) : false; },
    onKey: function (e) {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; // Ctrl+Z is undo (js/synthdeck.js), never octave down
      if (e.code in KB_KEYS) { press(base() + KB_KEYS[e.code]); e.preventDefault(); }
      else if (e.code === 'KeyZ') shiftOct(-1);
      else if (e.code === 'KeyX') shiftOct(1);
      else if (e.code === 'Space') { setSustain(true); e.preventDefault(); }
    }
  });

  // the Player's hand-over to the master transport: there only while a file is open
  (function () {
    var mod = App.moduleOf && App.moduleOf('midihub');
    if (mod) Object.defineProperty(mod, 'transport', { enumerable: true, configurable: true, get: function () { return PL.song ? plTransport : null; } });
  })();

  // test hook (Songs, the Synth Deck, Live sets and the LUMI's zone lights call it too)
  window.SLMidiHub = { decode: decode, applyRules: applyRules, PROFILES: PROFILES, parseHex: parseHex, hex: hex, get rules() { return rules(); },
    split: { get: splitSpec, set: setSplit, enable: enableSplit, text: splitText, rules: splitRules, defaultPort: defaultSplitPort }, get outId() { return hubOutId(); }, knob: function (cc) { return kv(cc); }, turn: turn,
    // the Player: load a file (name, ArrayBuffer) -> summary; play/pause/stop/seek(seconds)
    player: { loadFile: function (name, buf) { return plLoadFile(name, buf).then(plSet); }, play: plPlay, pause: plPause, stop: plStop, seek: plSeek,
      // a reviewed practice score {title, bpm, len, notes:[{t, d, m, rest, partId, v}]}
      loadScore: function (score) { return plSet(scoreToSong(score)); },
      // key shifter: shiftNote(midi) under the current settings; the guessed key of the open song
      shiftNote: function (n) { return shiftNote(n); }, openAsTab: plOpenAsTab, toMidiBytes: function () { return PL.song ? songToMidi(PL.song) : null; }, get key() { return PL.song && PL.song.key ? { root: PL.song.key.root, scale: PL.song.key.scale } : null; },
      // open the Player view showing it (Score review's "Play on synth")
      show: function () { App.switchTo('midihub'); view('player'); },
      get state() { return { playing: PL.playing, pos: PL.pos, title: PL.song && PL.song.title, held: Object.keys(PL.held).length, duration: PL.song ? PL.song.duration : 0 }; } },
    // the same reviewed score as a standard MIDI file (Uint8Array)
    scoreToMidi: scoreToMidi, api: HUB_API };
})();
