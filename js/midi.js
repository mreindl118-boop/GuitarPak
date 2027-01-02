/* GuitarLab MIDI service — MIDI in/out for USB/Bluetooth keyboards
 * (ROLI LUMI, Launchkey, any class-compliant controller).
 *
 * Two backends behind one App.midi surface:
 *   - Web MIDI API (Chrome/Edge desktop + Android)
 *   - the iOS wrapper's CoreMIDI bridge (window.webkit.messageHandlers.midi
 *     + window.__glMIDI callbacks) — Bluetooth MIDI on iPad included, with a
 *     native pairing sheet via App.midi.bluetooth()
 *
 * Loaded right after app.js so every module can use it. Broadcasts on the bus:
 *   'midi:state'    {supported, ready, inputName, outputName}
 *   'midi:note'     {on, midi, vel, chan, portId, mute, blocked} note on/off; raw grading remains available
 *   'midi:bend'     {chan, semis}              pitch bend in semitones
 *   'midi:pressure' {chan, val}                channel pressure 0-127
 *   'midi:raw'      {bytes, portId, port, at}  every incoming message, untouched (at = when
 *                                              the browser received it, 0 = not known)
 *                                              (except one the controller remote claims:
 *   'midi:remote'   {bytes, portId, port}       then only this — js/remote.js)
 *   'midi:out'      {bytes, portId, kind}      successful music, LED or cleanup writes, and 'ask' (js/rig.js)
 *
 * MPE-style per-note expression works out of the box because bend/pressure
 * are reported per channel and consumers apply them to the notes held on
 * that channel (ROLI sends each key on its own channel).
 *
 * Output: THE KEYBED engine (below) decides what the keyboard's own lights
 * show — the scale by the app-wide Help level, plus guide / reveal layers —
 * with note messages (most LED keyboards light incoming notes, velocity as
 * brightness). A ROLI LUMI gets EXACT per-key colors from the BLOCKS painter
 * (js/lumi-blocks.js, docs/LUMI-PAINTER.md): a small temporary light program
 * draws the screen's colors; nothing is ever saved or set on the LUMI. Note
 * messages stay the fallback. Controls live in Lights & help (js/lights.js).
 *
 * Connecting is opt-in (Settings / Lights & help). Where neither backend
 * exists (iOS Safari PWA, the Android APK's WebView), the UI says so.
 */
(function () {
  'use strict';

  // native backends speak one protocol: the iOS wrapper's CoreMIDI bridge
  // and the Android APK's MidiBridge (USB + Bluetooth LE MIDI)
  // Only soundLAB's OWN iOS wrapper counts: it injects window.GuitarLabHost at
  // document start. A Web MIDI browser app on iPad (MIDIWeb Browser...) is also a
  // WKWebView and may register its own messageHandlers.midi; there the page must
  // use the app's navigator.requestMIDIAccess, never this bridge (2026-12-10).
  var iosMidi = !!(window.GuitarLabHost && window.webkit && window.webkit.messageHandlers &&
                   window.webkit.messageHandlers.midi && window.webkit.messageHandlers.wake);
  var androidMidi = !!(window.SoundLabMidi && window.SoundLabMidi.post);
  var native = iosMidi || androidMidi;

  var access = null;                    // Web MIDI backend
  var input = null, output = null;
  // ALL KEYBOARDS (midi.inputId 'all', the default): every connected input
  // plays the app at once (a MODX for playing + a LUMI as the lit display);
  // the key LIGHTS still go to the one output. inputs[] = the ports heard.
  var ALL = 'all', allIn = false, inputs = [];
  var srcId = null;                     // exact input port, independent of display name
  var srcName = '';                     // input port of the message being dispatched
  // v0.79: hear every keyboard by default — once, older single-input choices
  // (usually just "the first port") become All keyboards; a single input can
  // still be picked in Settings / the MIDI Hub
  if (!App.store.get('midi.allIn.v1', false)) {
    App.store.set('midi.inputId', ALL);
    App.store.set('midi.allIn.v1', true);
  }
  var nativeReady = false;              // CoreMIDI bridge backend
  var nativePorts = { inputs: [], outputs: [] };
  var nativeInId = null, nativeOutId = null;
  var held = {};                        // midi -> vel (currently held notes)
  // bend range = half steps a full-scale bend message of a keyboard reaches (Settings: Pitch
  // bend). NOT for a LUMI (3.5): what its bend means is js/lumitouch.js's, where the finger
  // is on its way through the owner's own line, times the half steps of a full turn.
  // (The old default of 2 made a LUMI's bend 1/24 as big: it sends them at +/-48.)
  // (up to 576 before 3.5 = the LUMI's Bend strength, now lumi.slide: what is stored stays as it is, here it reads as 48)
  function bendClamp(r) { r = Math.round(+r); return r >= 1 && r <= 48 ? r : 48; }
  var bendRange = bendClamp(App.store.get('midi.bendRange', 48));
  if (!App.store.get('midi.bend48.v1', false)) {
    if (bendRange === 2) { bendRange = 48; App.store.set('midi.bendRange', 48); }
    App.store.set('midi.bend48.v1', true);
  }
  var chanBend = {};                    // channel -> semitones the last bend reached
  // the half steps a key is bent by, as played (Scale Lock: scaleBend below); id, name = the port it came from
  function touchOf(name) { return App.lumiTouch && knownLumi(name) ? App.lumiTouch : null; }
  function bendSemis(d, id, name) {
    var t = touchOf(name);
    return t ? t.turnOf(id, d[0] & 15) * t.half() : ((((d[2] << 7) | d[1]) - 8192) / 8192) * bendRange;
  }
  // pitch bend is OFF unless switched on in Settings (midi.bendOn): a LUMI's
  // key-wiggle bends every note out of tune while you practice
  function bendOn() { return App.store.get('midi.bendOn', false) === true; }

  // ---- SCALE GLIDE (2.7.5, the owner: "scale lock needs to not interfere with pitch
  // bend, it just needs to make it skip the notes that would be out of scale and let the
  // bend glide to the next available note in scale"). Until 2.7.4 Scale Lock threw every
  // bend away. Now a bend under Scale Lock lands on scale notes only: scaleBend() takes
  // the half step the bend reaches and, when that note is not in the scale, goes on to
  // the next scale note the same way (C major, from C: a half step up = D); glide()
  // slides the sound there (GLIDE_MS per half step) instead of jumping. Scale Lock off =
  // the bend as played. Used by soundLAB's own sound (midi:bend), the LUMI's bend colors
  // and the MIDI Hub's synth (js/midihub.js: the LUMI on the synth, Thru). The note
  // a bend works on = the key held on that port + channel (heldNote: a LUMI gives each key
  // its own channel; on one channel, the key pressed last).
  var GLIDE_MS = 50, GLIDE_TICK = 10, glides = {}, rawHeld = {}, chanAim = {};
  function heldKey(id, chan) { return String(id) + '|' + chan; }
  function noteHeld(id, m) {                       // every key as played, before any rule
    var t = m[0] & 0xf0;
    if (t !== 0x80 && t !== 0x90) return;
    var k = heldKey(id, m[0] & 15), list = rawHeld[k] || [], i = list.indexOf(m[1]);
    if (i >= 0) list.splice(i, 1);
    if (t === 0x90 && m[2] > 0) list.push(m[1]);
    if (list.length) rawHeld[k] = list; else delete rawHeld[k];
  }
  function heldNote(id, chan) { var l = rawHeld[heldKey(id, chan)]; return l ? l[l.length - 1] : null; }
  function heldNotes(id, chan) { return (rawHeld[heldKey(id, chan)] || []).slice(); }
  // lim = how far the synth can bend {up, down} (half steps, down <= 0): a scale note
  // past it is out of reach, so the bend stops on the farthest scale note it can reach.
  // prev = where this bend rests now: a bend held near the line between two notes stays
  // (0.15 of a half step), so a key held half bent never warbles between them
  function scaleBend(base, semis, lim, prev) {
    if (!lockEnabled()) return semis;
    var to = scaleStep(base, semis, lim);
    if (prev != null && to !== prev && scaleStep(base, semis + (prev > to ? 0.15 : -0.15), lim) === prev) return prev;
    return to;
  }
  function scaleStep(base, semis, lim) {
    var r = Math.round(semis);
    if (base == null || !r || !App.scaleLock.contains) return 0;
    var dir = r > 0 ? 1 : -1, to = null;
    for (var i = r, k = 0; k < 12 && to === null; i += dir, k++) if (App.scaleLock.contains(base + i)) to = i;
    if (to === null) return 0;
    if (lim) {
      var edge = dir > 0 ? Math.max(0, Math.floor(lim.up)) : Math.min(0, Math.ceil(lim.down));
      if (dir * to > dir * edge) for (to = edge; to !== 0 && !App.scaleLock.contains(base + to); to -= dir) { /* back toward the key */ }
    }
    return to;
  }
  // glide(key, from, to, step): moves one value from `from` (or from where this key's
  // glide is now) to `to`, calling step(v) every GLIDE_TICK ms and with `to` last.
  // A new `to` for a running glide turns it there; to null stops it where it is.
  function glide(key, from, to, step) {
    var g = glides[key];
    if (to == null) { if (g) { clearTimeout(g.t); delete glides[key]; } return; }
    if (g) { g.to = to; g.step = step; return; }
    if (from === to) return;
    g = glides[key] = { v: from, to: to, step: step, at: performance.now(), t: 0 };
    (function tick() {
      g.t = setTimeout(function () {
        if (glides[key] !== g) return;
        var now = performance.now(), max = (now - g.at) / GLIDE_MS, d = g.to - g.v;
        g.at = now;
        g.v = Math.abs(d) <= max ? g.to : g.v + (d > 0 ? max : -max);
        if (g.v === g.to) delete glides[key];
        try { g.step(g.v); } catch (e) { console.error('glide', e); }
        if (glides[key] === g) tick();
      }, GLIDE_TICK);
    })();
  }
  function stopGlides(prefix) { Object.keys(glides).forEach(function (k) { if (k.indexOf(prefix) === 0) glide(k, 0, null); }); }
  // soundLAB's own sound and the keys on screen: the bend as played, or under Scale
  // Lock glided to the scale note it reaches
  function bendIn(chan, semis) {
    if (!lockEnabled()) {
      glide('in' + chan, 0, null); delete chanAim[chan];
      chanBend[chan] = semis; App.emit('midi:bend', { chan: chan, semis: semis });
      return;
    }
    var to = chanAim[chan] = scaleBend(heldNote(srcId, chan), semis, null, chanAim[chan]);
    glide('in' + chan, chanBend[chan] || 0, to, function (v) {
      chanBend[chan] = v; App.emit('midi:bend', { chan: chan, semis: v });
    });
  }
  function inTune(chan) { glide('in' + chan, 0, null); delete chanAim[chan]; chanBend[chan] = 0; App.emit('midi:bend', { chan: chan, semis: 0 }); }
  // a sender whose bends scaleBend + glide placed (the MIDI Hub) sends them inside
  // onScale(fn): Scale Lock's output guard (prepareMusical) lets those bends out
  var placedBends = 0;
  function onScale(fn) { placedBends++; try { return fn(); } finally { placedBends--; } }

  function post(msg) {
    try {
      if (iosMidi) window.webkit.messageHandlers.midi.postMessage(msg);
      else if (androidMidi) window.SoundLabMidi.post(JSON.stringify(msg));
      return true;
    } catch (e) { return false; }
  }

  function supported() { return native || (typeof navigator !== 'undefined' && !!navigator.requestMIDIAccess); }
  function ready() { return native ? nativeReady : !!access; }

  function portName(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name;
    return null;
  }

  // ONE 'midi:state' per change of what is plugged in: the input and the output are
  // picked back to back, and a listener that saw the half-way state (new input, old
  // output) lit a LUMI found by name, then lit it again for the output (twice the
  // messages on every reconnect).
  var announceHold = 0, announceDue = false;
  function announceOnce(fn) {
    announceHold++;
    try { fn(); }
    finally {
      announceHold--;
      if (!announceHold && announceDue) { announceDue = false; announce(); }
    }
  }
  function announce() {
    if (announceHold) { announceDue = true; return; }
    App.emit('midi:state', {
      supported: supported(),
      ready: ready(),
      inputName: inputLabel(),
      outputName: native ? portName(nativePorts.outputs, nativeOutId)
                         : (output ? (output.name || 'output') : null)
    });
  }

  function inputLabel() {
    if (native) return nativeInId === ALL ? 'All keyboards' : portName(nativePorts.inputs, nativeInId);
    if (allIn) return inputs.length ? 'All keyboards (' + inputs.map(function (p) { return p.name || 'input'; }).join(', ') + ')' : null;
    return input ? (input.name || 'input') : null;
  }

  function listPorts(map) {
    if (native) return nativePorts[map].slice();
    var out = [];
    if (access) access[map].forEach(function (p) { if (p.state !== 'disconnected') out.push({ id: p.id, name: p.name || p.id }); });
    return out;
  }

  // APP SOUND (v0.78.1): a hardware synth makes its own sound, so soundLAB
  // must not double it. midi.appSound false (Settings), or any mute owner
  // (the MIDI Hub page while open), tags midi:note with mute:true - the
  // visuals, pads, lessons and the keybed still react, only the Keys page
  // voice stays quiet. Distinct from tone-in's silent:true (not a keyboard).
  // v1.4.0 VOICE MODE: midi.appSound 'auto' (the default) | true | false.
  // Auto keeps soundLAB quiet only for notes that come FROM a keyboard that
  // makes its own sound (a MODX, a Nord...) and plays everything else (a
  // LUMI), so a LUMI + MODX rig on All keyboards needs no switch at all.
  // A stored false from the old checkbox (the only way to stop a MODX
  // doubling) moves to auto once; Never stays available.
  var SELF_SOUND_RE = /MODX|MONTAGE|MOXF|MOTIF|Nord|Kronos|Nautilus|Fantom|Juno|Jupiter|Clavinova|Digital Piano|\bCP\s?(?:73|88)\b|Kurzweil|Prophet/i;
  // ... or the input soundLAB found to be a synth's own keys (js/rig.js: the synth answered
  // the identity request on that port; a MODX behind a MIDI box has no name of its own)
  function rig() { return App.rig || null; }
  function selfSounding(name) { var r = rig(); return SELF_SOUND_RE.test(name || '') || !!(r && r.synthIn && r.synthIn(name || '')); }
  if (App.store.get('midi.voiceAuto', false) !== true) {
    if (App.store.get('midi.appSound', 'auto') === false) App.store.set('midi.appSound', 'auto');
    App.store.set('midi.voiceAuto', true);
  }
  function voiceMode() {
    var v = App.store.get('midi.appSound', 'auto');
    return v === false ? 'off' : v === true ? 'on' : 'auto';
  }
  function muted() { return voiceMode() === 'off'; }
  // 3.0: js/rig.js is the ONE rule for "who sounds this key" (a LUMI that plays the synth,
  // a keyboard Thru passes on, a window that is not driving the gear): rig.quiet(port).
  // No page mutes anything by itself (until 2.8 three of them did).
  function rigQuiet(name) { var r = rig(); return !!(r && r.quiet && r.quiet(name || '')); }
  function mutedFrom(name) { return muted() || (voiceMode() === 'auto' && selfSounding(name)) || rigQuiet(name); }

  // one complete channel message -> app events
  function dispatch(d) {
    if (!d || d.length < 2) return;
    var st = d[0] & 0xf0, chan = d[0] & 0x0f, mute = mutedFrom(srcName), touch = touchOf(srcName);
    if (st === 0x90 && d[2] > 0) {
      var blocked = !!(App.scaleLock && App.scaleLock.on && !App.scaleLock.contains(d[1])), vel = touch ? touch.hit(d[2]) : d[2];
      // a LUMI's new key starts in tune: a slid or pressed key may have come up without a word about its bend
      if (touch && bendOn() && chanBend[chan]) { if (!touch.turnOf(srcId, chan)) inTune(chan); else if (touch.pressBends()) bendIn(chan, bendSemis(d, srcId, srcName)); }
      held[d[1]] = vel;
      App.emit('midi:note', { on: true, midi: d[1], vel: vel, chan: chan, port: srcName, portId: srcId, mute: mute || blocked, blocked: blocked });
    } else if (st === 0x80 || (st === 0x90 && d[2] === 0)) {
      delete held[d[1]];
      App.emit('midi:note', { on: false, midi: d[1], vel: 0, chan: chan, port: srcName, portId: srcId, mute: mute });
    } else if (st === 0xe0) {
      if (bendOn()) bendIn(chan, bendSemis(d, srcId, srcName));
    } else if (st === 0xd0 || st === 0xa0) { // (poly aftertouch -> pressure for that channel)
      App.emit('midi:pressure', { chan: chan, val: st === 0xd0 ? d[1] : d[2] });
      if (touch && bendOn() && touch.pressBends()) bendIn(chan, bendSemis(d, srcId, srcName));
    }
  }

  // RAW TAP + INPUT FILTER (the MIDI Hub page, js/midihub.js): every incoming
  // message — channel, SysEx and realtime alike — is broadcast as 'midi:raw'
  // {bytes} before anything else happens, and a registered input filter
  // (App.midi.setInputFilter) may rewrite or drop a channel message before
  // the app hears it (the Hub's rules: transpose, remap, block…).
  var inputFilter = null;

  // when the browser's MIDI service received the message in hand (performance time; 0 = not
  // known). 'midi:raw' carries it as `at`: js/clock.js compares a clock that comes in with
  // its own ticks, and the moment a busy page gets round to the message says little.
  var srcAt = 0;
  function onMsg(e, port) {
    port = port || input;
    if (!e || !e.data || !port || webPort('inputs', port.id) !== port || inputs.indexOf(port) === -1) return;
    var previousId = srcId, previousName = srcName, previousAt = srcAt;
    srcName = port.name || ''; srcId = port.id; srcAt = e.timeStamp > 0 ? e.timeStamp : 0;
    try {
      splitAndDispatch(e.data, port);
    } finally { srcName = previousName; srcId = previousId; srcAt = previousAt; }
  }

  // Both backends can pack or fragment messages, including realtime bytes
  // BETWEEN a note and its velocity. Decoder state belongs to the exact
  // input source, never the last selected port or another keyboard's status.
  var MSG_LEN = { 0x80: 3, 0x90: 3, 0xa0: 3, 0xb0: 3, 0xc0: 2, 0xd0: 2, 0xe0: 3 };
  var ingressStates = new Map(), MAX_INGRESS_SYSEX = 65536;
  function ingressSelection() { return native ? nativeInId : (allIn ? ALL : input ? input.id : null); }
  function ingressPort(id) {
    if (!native) return webPort('inputs', id);
    for (var i = 0; i < nativePorts.inputs.length; i++) if (nativePorts.inputs[i].id === id) return nativePorts.inputs[i];
    return id === 0 ? nativePorts.inputs : null; // legacy native aggregate source
  }
  function withIngressSource(state, fn) {
    var oldId = srcId, oldName = srcName;
    srcId = state.id; srcName = state.name;
    try { return fn(); } finally { srcId = oldId; srcName = oldName; }
  }
  function dispatchIngress(state, message) { return withIngressSource(state, function () { dispatch(message); }); }
  function rebuildIngressHeld() {
    held = {};
    ingressStates.forEach(function (state) { Object.keys(state.notes).forEach(function (key) { var n = state.notes[key]; held[n.midi] = n.vel; }); });
  }
  function releaseIngress(state) {
    state.disposed = true;
    Object.keys(rawHeld).forEach(function (k) { if (k.indexOf(String(state.id) + '|') === 0) delete rawHeld[k]; });
    var notes = state.notes; state.notes = {};
    // These are app releases, not new physical/raw input or MIDI-output sends.
    // Keep the original source/channel even if another device now has its ID.
    Object.keys(notes).forEach(function (key) { var n = notes[key]; dispatchIngress(state, [0x80 | n.chan, n.midi, 0]); });
    rebuildIngressHeld();
  }
  function pruneIngress() {
    var selected = ingressSelection();
    ingressStates.forEach(function (state, key) {
      var current = ingressPort(state.id), selectedHere = selected === ALL || selected === state.id || native && state.id === 0;
      if (!selectedHere || state.selection !== selected || current !== state.port || (current && !Array.isArray(current) && (current.name || '') !== state.name)) {
        ingressStates.delete(key); releaseIngress(state);
      }
    });
  }
  App.on('midi:state', pruneIngress);
  function validIngressChannel(message) {
    return message && message[0] >= 0x80 && message[0] < 0xf0 && message.length === MSG_LEN[message[0] & 0xf0] &&
      Array.prototype.every.call(message, function (b, i) { return Number.isInteger(b) && b >= 0 && b <= (i ? 127 : 239); });
  }
  // INPUT CLAIM (the controller remote, js/remote.js): ONE fn(bytes, {portId,
  // port}) -> true = this channel message is a remote gesture (a learned pedal
  // or button, the reserved double-tap key) and goes NOWHERE else: no
  // 'midi:raw' (Thru, Woodshed grading, the MODX), no filter, no dispatch.
  // The release of a note the app already received is never claimed.
  var inputClaim = null, claimAllPorts = null;
  // REMOTE ON EVERY PORT: with ONE keyboard chosen as the input, a pedal or
  // button on another port (the synth's foot switch while the LUMI is the
  // input) still reaches the claim — and nothing else of that port does.
  // Only while the remote has something bound (claimAllPorts()).
  var claimRun = {}; // running status per unchosen port (a pedal's release often omits it)
  function claimOnly(bytes, id, name) {
    if (!inputClaim) return;
    var data = Array.prototype.slice.call(bytes), i = 0, sysex = false;
    while (i < data.length) {
      var b0 = data[i];
      if (b0 >= 0xf8) { i++; continue; } // realtime may sit anywhere
      if (b0 === 0xf0) { sysex = true; claimRun[id] = 0; i++; continue; }
      if (b0 === 0xf7) { sysex = false; i++; continue; }
      if (sysex) { i++; continue; }
      var st = b0 >= 0x80 ? b0 : claimRun[id], len = st >= 0x80 && st < 0xf0 ? MSG_LEN[st & 0xf0] : 0;
      if (b0 >= 0x80) { claimRun[id] = b0 < 0xf0 ? b0 : 0; i++; }
      if (!len) { if (b0 < 0x80) i++; continue; } // stray data, system common
      var msg = [st];
      while (msg.length < len && i < data.length) { if (data[i] >= 0xf8) { i++; continue; } if (data[i] >= 0x80) break; msg.push(data[i++]); }
      if (msg.length < len) continue;
      if (msg.slice(1).some(function (b) { return b > 127; })) continue;
      var claimed = false;
      try { claimed = inputClaim(msg.slice(), { portId: id, port: name }) === true; } catch (e) { claimed = false; }
      if (claimed) App.emit('midi:remote', { bytes: msg, portId: id, port: name });
    }
  }
  function wantClaimPorts() { try { return !!(inputClaim && claimAllPorts && claimAllPorts()); } catch (e) { return false; } }
  function attachClaimPorts() {
    if (native || !access || allIn) return;
    var want = wantClaimPorts();
    access.inputs.forEach(function (p) {
      if (inputs.indexOf(p) !== -1) return;
      try { p.onmidimessage = want && p.state !== 'disconnected' ? function (e) { if (e && e.data) claimOnly(e.data, p.id, p.name || ''); } : null; } catch (e) {}
    });
  }
  function claimedByRemote(state, message) {
    if (!inputClaim || message[0] < 0x80 || message[0] >= 0xf0) return false;
    var t = message[0] & 0xf0;
    if ((t === 0x80 || (t === 0x90 && message[2] === 0)) && state.notes['note:' + (message[0] & 15) + ':' + message[1]]) return false;
    try { return inputClaim(message.slice(), { portId: state.id, port: state.name }) === true; } catch (e) { return false; }
  }
  // STRING-PER-CHANNEL GUITAR (2.0 beta, js/midiguitar.js): a MIDI guitar
  // such as the Rock Band 3 Squier sends each string on its own channel
  // (1-6) and sends Note Off only when the fretting changes - a re-strum
  // of the same fret is a second Note On with no Off between. On the port
  // chosen as the guitar (store mg.port = port name, '' = none), channels
  // 1-6 are MONO: a new Note On first lets go of the note that string was
  // holding (so quizzes and graders hear every strum), and a note that is
  // still held after mg.ring seconds (default 3, 0 = never) lets go by
  // itself, the way a plucked string stops ringing.
  function guitarSrc(name, chan) {
    var want = App.store.get('mg.port', '');
    return !!want && chan <= 5 && String(name || '') === String(want);
  }
  function guitarRingMs() {
    var r = Number(App.store.get('mg.ring', 3));
    return isFinite(r) && r > 0 ? Math.min(r, 30) * 1000 : 0;
  }
  function guitarLetGo(state, rawChan) {
    var prefix = 'note:' + rawChan + ':', any = false;
    Object.keys(state.notes).forEach(function (key) {
      if (key.indexOf(prefix) !== 0) return;
      var n = state.notes[key]; delete state.notes[key]; any = true;
      if (state.ring && state.ring[key]) { clearTimeout(state.ring[key]); delete state.ring[key]; }
      dispatchIngress(state, [0x80 | n.chan, n.midi, 0]);
    });
    return any;
  }
  function guitarRing(state, rawKey) {
    var ms = guitarRingMs(), entry = state.notes[rawKey];
    if (!ms || !entry || typeof setTimeout !== 'function') return;
    if (!state.ring) state.ring = {};
    if (state.ring[rawKey]) clearTimeout(state.ring[rawKey]);
    state.ring[rawKey] = setTimeout(function () {
      if (state.ring) delete state.ring[rawKey];
      if (state.disposed || state.notes[rawKey] !== entry) return;
      delete state.notes[rawKey];
      dispatchIngress(state, [0x80 | entry.chan, entry.midi, 0]); rebuildIngressHeld();
    }, ms);
  }
  function ingressMessage(state, message) {
    withIngressSource(state, function () {
      if (message[0] === 0xf0 && painterTakes(state.name, message)) return;   // the LUMI answering the light painter
      if (round.length && isLoop(state.name) && cameRound(message)) return;    // soundLAB's own, back from a loop port
      if (claimedByRemote(state, message)) { App.emit('midi:remote', { bytes: message.slice(), portId: state.id, port: state.name }); return; }
      // Complete logical frames retain the pre-rule pitches/channels. One tap
      // per frame lets Hub learn/Thru and performance grading share raw input.
      noteHeld(state.id, message);
      if (message[0] < 0xf0 && touchOf(state.name)) App.lumiTouch.feel(state.id, message);   // what the finger does on a LUMI's key, before anybody asks
      App.emit('midi:raw', { bytes: message.slice(), portId: state.id, port: state.name, at: srcAt });
      if (state.disposed || message[0] >= 0xf0) return;
      var filtered = message.slice();
      if (inputFilter) { try { filtered = inputFilter(filtered) || null; } catch (e) { filtered = message.slice(); } }
      if (state.disposed) return;
      var rawType = message[0] & 0xf0;
      var rawKey = (rawType === 0x80 || rawType === 0x90 ? 'note' : rawType) + ':' + (message[0] & 15) + ':' + message[1], paired = state.notes[rawKey];
      var rawOff = rawType === 0x80 || rawType === 0x90 && message[2] === 0;
      if (rawOff && paired) {
        // A changed input rule cannot strand an already delivered note.
        filtered = [0x80 | paired.chan, paired.midi, 0]; delete state.notes[rawKey];
      }
      if (rawOff && state.ring && state.ring[rawKey]) { clearTimeout(state.ring[rawKey]); delete state.ring[rawKey]; }
      // a guitar's string already let go (ring time): its late Note Off is not news
      if (rawOff && !paired && guitarSrc(state.name, message[0] & 15)) return;
      if (!validIngressChannel(filtered)) return;
      filtered = Array.prototype.slice.call(filtered);
      var type = filtered[0] & 0xf0;
      var guitar = rawType === 0x90 && guitarSrc(state.name, message[0] & 15);
      if (type === 0x90 && filtered[2] > 0) {
        if (guitar) guitarLetGo(state, message[0] & 15);
        else if (paired && (paired.chan !== (filtered[0] & 15) || paired.midi !== filtered[1])) dispatchIngress(state, [0x80 | paired.chan, paired.midi, 0]);
        state.notes[rawKey] = { chan: filtered[0] & 15, midi: filtered[1], vel: filtered[2] };
        if (guitar) { dispatchIngress(state, filtered); rebuildIngressHeld(); guitarRing(state, rawKey); return; }
      } else if (type === 0x80 || type === 0x90 && filtered[2] === 0) {
        if (paired && (paired.chan !== (filtered[0] & 15) || paired.midi !== filtered[1])) dispatchIngress(state, [0x80 | paired.chan, paired.midi, 0]);
        delete state.notes[rawKey];
      }
      dispatchIngress(state, filtered); rebuildIngressHeld();
    });
  }
  function splitAndDispatch(bytes, port) {
    var id = srcId, identity = port || ingressPort(id);
    if (!bytes || !identity) return;
    var key = (native ? 'native:' : 'web:') + typeof id + ':' + String(id), state = ingressStates.get(key), selected = ingressSelection();
    if (state && (state.port !== identity || state.name !== srcName || state.selection !== selected)) {
      ingressStates.delete(key); releaseIngress(state); state = null;
    }
    if (!state) {
      state = { id: id, name: srcName, port: identity, selection: selected, status: 0, running: 0, data: [], sysex: null, overflow: false, notes: {} };
      ingressStates.set(key, state);
    }
    for (var i = 0; i < bytes.length && !state.disposed; i++) {
      var b = bytes[i];
      if (!Number.isInteger(b) || b < 0 || b > 255) { state.status = state.running = 0; state.data = []; state.sysex = null; state.overflow = false; continue; }
      if (b >= 0xf8) { ingressMessage(state, [b]); continue; }
      if (state.sysex || state.overflow) {
        if (b === 0xf7) {
          if (state.sysex) { state.sysex.push(b); ingressMessage(state, state.sysex); }
          state.sysex = null; state.overflow = false; continue;
        }
        if (b < 0x80) {
          if (state.sysex && state.sysex.length < MAX_INGRESS_SYSEX) state.sysex.push(b);
          else { state.sysex = null; state.overflow = true; }
          continue;
        }
        state.sysex = null; state.overflow = false; // malformed SysEx: resync at a new status
      }
      if (b >= 0x80) {
        state.data = []; state.status = b;
        if (b < 0xf0) state.running = b;
        else {
          state.running = 0;
          if (b === 0xf0) { state.sysex = [b]; state.status = 0; continue; }
          if (b !== 0xf1 && b !== 0xf2 && b !== 0xf3) { ingressMessage(state, [b]); state.status = 0; }
        }
        continue;
      }
      if (!state.status) state.status = state.running;
      if (!state.status) continue;
      var length = state.status < 0xf0 ? MSG_LEN[state.status & 0xf0] : ({ 0xf1: 2, 0xf2: 3, 0xf3: 2 })[state.status];
      if (!length) { state.status = state.running = 0; state.data = []; continue; }
      state.data.push(b);
      if (state.data.length === length - 1) {
        var message = [state.status].concat(state.data); state.data = [];
        state.status = state.status < 0xf0 ? state.running : 0;
        ingressMessage(state, message);
      }
    }
  }

  // ---- Web MIDI backend ----

  // one connected Web MIDI port by its exact id (never the native bridge's)
  function webPort(kind, id) {
    if (native || !access || typeof id !== 'string' || !id) return null;
    var found = null;
    access[kind].forEach(function (p) { if (p.id === id && p.state !== 'disconnected') found = p; });
    return found;
  }
  var inputObjectIds = new WeakMap(), nextInputObjectId = 1;
  function inputFingerprint(id) {
    var all = id == null || id === 'all', wanted = all ? 'all' : String(id);
    if (native) {
      // The native bridge exposes IDs/names, not underlying object identity.
      return 'native:' + wanted + ':' + JSON.stringify(nativePorts.inputs.filter(function (p) { return all || String(p.id) === wanted; }).map(function (p) { return [String(p.id), p.name || '']; }).sort());
    }
    var parts = [];
    if (access) access.inputs.forEach(function (p) {
      if (p.state === 'disconnected' || (!all && String(p.id) !== wanted)) return;
      if (!inputObjectIds.has(p)) inputObjectIds.set(p, nextInputObjectId++);
      parts.push([String(p.id), inputObjectIds.get(p), p.name || '']);
    });
    parts.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
    return 'web:' + wanted + ':' + JSON.stringify(parts);
  }

  // 1.4.1 PORTS BY NAME: Chrome on Windows numbers ports by position
  // ("output-1", "output-2"...), and the order changes when another app
  // (FL Studio) lets go of a device or a new one appears. A saved id is
  // therefore checked against the saved port NAME and re-found by name.
  // A LUMI has two ports; its first one (no "MIDIOUT2"/"2" mark) takes
  // the light commands.
  function secondPort(name) { return /MIDI(?:IN|OUT)\s*\d|\(\s*\d\s*\)|\s\d$|port\s*2/i.test(name || ''); }
  function webOutputByName(name, test) {
    var best = null;
    if (access) access.outputs.forEach(function (p) {
      if (p.state === 'disconnected') return;
      var ok = name ? (p.name || '') === name : test(p.name || '');
      if (ok && (!best || (secondPort(best.name) && !secondPort(p.name)))) best = p;
    });
    return best;
  }
  function knownLumi(name) { return /lumi/i.test(name || '') && !/modx|montage|helix|stadium|seaboard|lightpad|virtual|loopback|loopmidi|thru|through/i.test(name || ''); }
  // A LOOP PORT (3.6: loopMIDI, Windows' own loopback, the Mac's IAC bus) is a cable inside the computer, to another program:
  // FL Studio hears there what soundLAB sends it (js/voiceplay.js). What goes in also comes back on its input (or on its
  // twin's, "(A)" and "(B)"), and that is no keyboard: a message soundLAB has just sent into one is dropped once when one
  // brings it back. Anything else a loop port brings is another program playing soundLAB, and welcome.
  // ("FL STUDIO FIRE" is a real controller by Akai.)
  var LOOP_RE = /loop ?midi|loop ?back|loop ?be|\biac\b|virtual (midi|port|cable)|fl ?studio(?! ?fire)|soundlab/i, round = [];
  function isLoop(name) { return LOOP_RE.test(name || '') && !/synth/i.test(name || ''); }
  function wentRound(bytes) { var at = performance.now(); round = round.filter(function (r) { return at - r.at < 300; }); round.push({ k: bytes.join(','), at: at }); }
  function cameRound(bytes) {
    var k = bytes.join(','), at = performance.now();
    for (var i = 0; i < round.length; i++) if (round[i].k === k && at - round[i].at < 300) { round.splice(i, 1); return true; }
    return false;
  }
  // The saved LUMI display output (lights.outputId). '' was the LUMI practice
  // page's "None - display output OFF" choice; that page was its only picker and
  // left in 2.5.3, so '' counts as not set: the lights follow the output picked
  // in Settings again, and LUMI Display is the one on/off. The stored value is
  // never rewritten for that (the live app still reads it its way).
  function pinnedDisplayId() { var id = App.store.get('lights.outputId', null); return id === '' ? null : id; }
  function configuredLumiRoute() {
    var id = pinnedDisplayId();
    if (id != null) {
      if (native) {
        var nr = selectedOutputRoute();
        return nr && String(nr.id) === String(id) && knownLumi(nr.name) ? nr : null;
      }
      var p = webPort('outputs', id);
      var savedName = App.store.get('lights.outputName', '');
      if (id !== '' && (!p || !knownLumi(p.name) || (savedName && (p.name || '') !== savedName))) {
        // the saved spot now holds another port: find the LUMI by name
        var q = (savedName && webOutputByName(savedName)) || webOutputByName('', knownLumi);
        if (q && knownLumi(q.name)) {
          p = q;
          App.store.set('lights.outputId', String(q.id));
          App.store.set('lights.outputName', q.name || '');
        }
      } else if (p && knownLumi(p.name) && !savedName) App.store.set('lights.outputName', p.name || '');
      return p && knownLumi(p.name) ? { port: p, id: p.id, name: p.name || '', native: false } : null;
    }
    var route = selectedOutputRoute();
    if (route && knownLumi(route.name)) return route;
    // 3.0: the LUMI is found by its name, whatever output is selected (Keyboard: Other = never)
    if (!native && App.store.get('midi.lumi', null) !== false) {
      var any = webOutputByName('', knownLumi);
      if (any) return { port: any, id: any.id, name: any.name || '', native: false };
    }
    return null;
  }
  // 3.0 LIGHTS GO TO A LUMI. Until then, with no LUMI pinned, they went to whatever
  // output was selected: a synth or a MIDI box there got the "lights" as note-ons and
  // PLAYED them. Now: the LUMI (pinned, selected or found by name); another LED keyboard
  // only when its lights were switched on FOR THAT KEYBOARD (lights.other = its port
  // name, written by the Lights sheet's On) and it is not the MIDI page's output; and
  // only in the window that drives the gear (js/rig.js).
  function rigOwner() { var r = rig(); return !r || r.owner === true; }
  function otherLedRoute() {
    var route = selectedOutputRoute(), want = App.store.get('lights.other', '');
    if (!route || knownLumi(route.name) || !want || want !== route.name) return null;
    var hub = window.SLMidiHub && SLMidiHub.api, info = hub && hub.outInfo ? hub.outInfo() : null;
    if (info && !info.none && info.name === route.name) return null;     // the synth output never gets lights
    return route;
  }
  function lightOutputRoute() {
    if (!rigOwner()) return null;
    if (pinnedDisplayId() != null) return configuredLumiRoute();
    return configuredLumiRoute() || otherLedRoute();
  }
  function hasLightOutput() { return !!lightOutputRoute(); }
  function displayEnabled() {
    var pref = App.store.get('lights.displayEnabled', null);
    if (pref === true || pref === false) return pref;
    var lm = App.store.get('lights.led', 'auto');
    if (lm === 'off') return false;
    if (lm === 'scale') return true;
    var old = App.store.get('lights.on', null);
    return old === true || old === false ? old : !!configuredLumiRoute();
  }
  function displayState() {
    var route = configuredLumiRoute(), saved = pinnedDisplayId();
    var configured = saved != null && saved !== '' || !!route, enabled = displayEnabled();
    return { enabled: enabled, configured: configured, connected: !!route,
      outputId: saved != null ? saved : route ? route.id : '', name: route ? route.name : '',
      reason: !configured ? 'No LUMI found for the lights. Plug it in and press Connect in My gear (the cable icon at the top).' :
        !route ? 'The configured LUMI display is disconnected or unavailable; no fallback is used.' :
        !enabled ? 'LUMI Display is off.' : 'LUMI Display is on: ' + route.name + '.' };
  }
  function setDisplayEnabled(on) {
    var current = configuredLumiRoute();
    if (on !== false && current && pinnedDisplayId() == null) App.store.set('lights.outputId', String(current.id));
    App.store.set('lights.displayEnabled', on !== false);
    if (on === false) {
      allDark();
      flushMusicalOutputs('LUMI Display switched off.', true);
      paint(true);   // a running painter hands the LUMI back to its own program (endAPIMode); nothing is set on it
    } else repaintAll(true);
    App.emit('lights:master', displayState());
    App.emit('lights:display-enabled', displayState());
    return displayState();
  }
  function listen(p) { p.onmidimessage = function (e) { onMsg(e, p); }; }
  function pickWebInput(id) {
    inputs.forEach(function (p) { try { p.onmidimessage = null; } catch (e) {} });
    if (input) { try { input.onmidimessage = null; } catch (e) {} }
    input = null;
    inputs = [];
    allIn = id == null || id === ALL;
    if (allIn) {
      if (access) access.inputs.forEach(function (p) { if (p.state !== 'disconnected') inputs.push(p); });
      inputs.forEach(listen);
      input = inputs[0] || null;
      App.store.set('midi.inputId', ALL);
      announce();
      return;
    }
    if (access && id) access.inputs.forEach(function (p) { if (p.id === id) input = p; });
    if (!input && access) access.inputs.forEach(function (p) { if (!input) input = p; });
    if (input) {
      inputs = [input];
      listen(input);
      App.store.set('midi.inputId', input.id);
    }
    attachClaimPorts();
    announce();
  }

  function pickWebOutput(id, explicit) {
    var nextOutput = null;
    var savedOutName = App.store.get('midi.outputName', '');
    if (access && id) access.outputs.forEach(function (port) {
      if (port.id === id && port.state !== 'disconnected') nextOutput = port;
    });
    // the saved spot now holds another port (Windows renumbers): re-find
    // the chosen output by its name; a LUMI's first port is preferred
    if (!explicit && access && id && savedOutName && (!nextOutput || (nextOutput.name || '') !== savedOutName)) {
      nextOutput = webOutputByName(savedOutName) || nextOutput;
    }
    if (!explicit && nextOutput && /lumi/i.test(nextOutput.name || '') && secondPort(nextOutput.name)) {
      nextOutput = webOutputByName('', function (n) { return /lumi/i.test(n) && !secondPort(n); }) || nextOutput;
    }
    // nothing chosen yet: prefer an LED keyboard (a LUMI) for the lights
    if (!nextOutput && access && !id) access.outputs.forEach(function (port) {
      if (!nextOutput && port.state !== 'disconnected' && /lumi/i.test(port.name || '')) nextOutput = port;
    });
    if (!nextOutput && access && !id) access.outputs.forEach(function (port) {
      if (!nextOutput && port.state !== 'disconnected') nextOutput = port;
    });
    if (nextOutput !== output) {
      App.emit('midi:beforeoutput', { outputId: output ? output.id : null });
      flushMusicalOutputs('Selected output changed.');
      allDark();
      resetOutputLights();
    }
    output = nextOutput;
    if (output) { App.store.set('midi.outputId', output.id); App.store.set('midi.outputName', output.name || ''); }
    announce();
  }

  // ---- native (CoreMIDI bridge) backend ----

  window.__glMIDI = {
    onports: function (p) {
      if (!p) return;
      flushMusicalOutputs('Native MIDI inventory changed.');
      nativePorts.inputs = (p.inputs || []).map(function (x) { return { id: x.id, name: x.name }; });
      nativePorts.outputs = (p.outputs || []).map(function (x) { return { id: x.id, name: x.name }; });
      // restore / default picks
      var storedIn = App.store.get('midi.inputId', null);
      nativeInId = storedIn == null || storedIn === ALL ? ALL
        : portName(nativePorts.inputs, storedIn) !== null ? storedIn
        : (nativePorts.inputs.length ? nativePorts.inputs[0].id : null);
      var storedOut = App.store.get('midi.outputId', null);
      var nextOutputId = portName(nativePorts.outputs, storedOut) !== null ? storedOut
        : (storedOut == null && nativePorts.outputs.length ? nativePorts.outputs[0].id : null);
      if (nextOutputId !== nativeOutId) {
        App.emit('midi:beforeoutput', { outputId: nativeOutId });
        allDark();
        resetOutputLights();
      }
      nativeOutId = nextOutputId;
      if (nativeOutId !== null) post({ cmd: 'setOutput', id: nativeOutId });
      announce();
    },
    onmidi: function (inputPortId, bytes) {
      if (!nativeReady || !bytes) return;
      if (nativeInId !== null && nativeInId !== ALL && inputPortId !== 0 && inputPortId !== nativeInId) {
        if (wantClaimPorts()) claimOnly(bytes, inputPortId, portName(nativePorts.inputs, inputPortId) || ''); // the remote hears every port
        return;
      }
      srcName = portName(nativePorts.inputs, inputPortId) || '';
      srcId = inputPortId;
      try { splitAndDispatch(bytes); } finally { srcId = null; srcName = ''; }
    },
    // Bluetooth progress from the Android bridge ("Looking…", "Connected: LUMI")
    onstatus: function (text) { App.emit('midi:status', { text: String(text || '') }); }
  };

  function enable() {
    if (native) {
      nativeReady = true;
      post({ cmd: 'init' });
      announce();
      return Promise.resolve();
    }
    if (!supported()) { announce(); return Promise.reject(new Error('no Web MIDI')); }
    if (access) { announce(); return Promise.resolve(access); }
    if (enabling) return enabling;
    enabling = requestAccess().then(function (a) {
      enabling = null;
      access = a;
      // Chrome also fires this when a port is only OPENED or closed (the first note to
      // an output opens it): that is no change of what is plugged in, and it used to cut
      // every sounding note. Only a port that came, went or changed counts.
      var inventory = inventoryPrint();
      a.onstatechange = function () {
        var now = inventoryPrint();
        if (now === inventory) return;
        inventory = now;
        flushMusicalOutputs('MIDI inventory changed.');
        announceOnce(function () {
          pickWebInput(App.store.get('midi.inputId', null));
          pickWebOutput(App.store.get('midi.outputId', null));
        });
      };
      announceOnce(function () {
        pickWebInput(App.store.get('midi.inputId', null));
        pickWebOutput(App.store.get('midi.outputId', null));
      });
      return a;
    }, function (e) { enabling = null; throw e; });
    return enabling;
  }
  var portObjectIds = new WeakMap(), nextPortObjectId = 1;
  function inventoryPrint() {
    var parts = [];
    if (access) ['inputs', 'outputs'].forEach(function (kind) {
      access[kind].forEach(function (p) {
        if (!portObjectIds.has(p)) portObjectIds.set(p, nextPortObjectId++);
        parts.push(kind[0] + '|' + p.id + '|' + portObjectIds.get(p) + '|' + (p.name || '') + '|' + (p.state || ''));
      });
    });
    return parts.sort().join('\n');
  }
  // ONE Web MIDI access per document (stability pass 2.8.x): Chrome on Windows
  // has crashed in its own MIDI service ("dangling raw_ptr", MidiServiceThread)
  // while a page held several accesses and opened / closed ports. midi.js and
  // the Helix page share this one; a second requestMIDIAccess is never made.
  var enabling = null, accessReq = null;
  function requestAccess() {
    if (!accessReq) {
      // sysex first (LUMI sync needs it); plain fallback if the user declines
      accessReq = navigator.requestMIDIAccess({ sysex: true }).catch(function () {
        return navigator.requestMIDIAccess();
      });
      accessReq.catch(function () { accessReq = null; }); // refused: a later press may ask again
    }
    return accessReq;
  }

  function setInput(id) {
    flushMusicalOutputs('Selected input changed.');
    if (native) {
      nativeInId = id === ALL || id == null ? ALL : (typeof id === 'string' ? parseInt(id, 10) : id);
      if (typeof nativeInId === 'number' && isNaN(nativeInId)) nativeInId = ALL;
      App.store.set('midi.inputId', nativeInId);
      announce();
      return;
    }
    pickWebInput(id);
  }

  function setOutput(id) {
    flushMusicalOutputs('Selected output changed.');
    if (native) {
      var requestedOutputId = typeof id === 'string' ? parseInt(id, 10) : id;
      if (isNaN(requestedOutputId)) requestedOutputId = null;
      var nextOutputId = portName(nativePorts.outputs, requestedOutputId) !== null ? requestedOutputId : null;
      if (nextOutputId !== nativeOutId) {
        App.emit('midi:beforeoutput', { outputId: nativeOutId });
        allDark();
        resetOutputLights();
      }
      nativeOutId = nextOutputId;
      App.store.set('midi.outputId', requestedOutputId);
      if (nativeOutId !== null) post({ cmd: 'setOutput', id: nativeOutId });
      announce();
      return;
    }
    pickWebOutput(id, true);
  }

  function hasOutput() {
    return native ? nativeOutId !== null : !!(output && output.state !== 'disconnected');
  }

  // Public output is musical; internal keybed writes alone carry the
  // private LED exemption. Every emitted musical note-on shares the same gate,
  // including raw packets, native output, transformed Hub notes and MPE.
  var musicalOutputs = [];
  function parseOutput(bytes) {
    var messages = [], i = 0, status = 0;
    while (i < bytes.length) {
      var b = bytes[i];
      if (b >= 0xf8) { messages.push([b]); i++; continue; }
      if (b === 0xf0) {
        var sx = [bytes[i++]];
        while (i < bytes.length && bytes[i] !== 0xf7) {
          if (bytes[i] >= 0x80 && bytes[i] < 0xf8) return null;
          sx.push(bytes[i++]);
        }
        if (i === bytes.length) return null;
        sx.push(bytes[i++]); messages.push(sx); status = 0; continue;
      }
      if (b >= 0x80) { status = b; i++; }
      if (!status) return null;
      var len = status < 0xf0 ? MSG_LEN[status & 0xf0] : ({ 0xf1: 2, 0xf2: 3, 0xf3: 2, 0xf6: 1, 0xf7: 1 })[status];
      if (!len) return null;
      var msg = [status];
      while (msg.length < len && i < bytes.length) {
        if (bytes[i] >= 0xf8) { messages.push([bytes[i++]]); continue; }
        if (bytes[i] >= 0x80) return null;
        msg.push(bytes[i++]);
      }
      if (msg.length !== len) return null;
      messages.push(msg);
      if (status >= 0xf0) status = 0;
    }
    return messages;
  }
  function lockEnabled() { return !!(App.scaleLock && App.scaleLock.on); }
  function prepareMusical(bytes) {
    if (!bytes || !bytes.length) return null;
    var copy = Array.prototype.slice.call(bytes);
    if (copy.some(function (n) { return !Number.isInteger(n) || n < 0 || n > 255; })) return null;
    var messages = parseOutput(copy);
    if (!messages) return lockEnabled() ? null : { bytes: copy, messages: [] };
    var allowed = [], dropped = false;
    messages.forEach(function (b) {
      var type = b[0] & 0xf0;
      // a bend under Scale Lock leaves only placed on the scale by its sender (onScale)
      if (lockEnabled() && ((type === 0x90 && b[2] > 0 && !App.scaleLock.contains(b[1])) || (type === 0xe0 && (b[1] !== 0 || b[2] !== 64) && !placedBends))) dropped = true;
      else allowed.push(b);
    });
    if (!allowed.length) return null;
    return { bytes: dropped ? [].concat.apply([], allowed) : copy, messages: allowed };
  }
  function selectedOutputRoute() {
    if (!hasOutput()) return null;
    return native ? { native: true, id: nativeOutId, name: portName(nativePorts.outputs, nativeOutId), port: null }
      : { native: false, id: output.id, name: output.name || '', port: output };
  }
  function originalOutput(route) {
    return route.native ? nativeOutId === route.id && portName(nativePorts.outputs, route.id) === route.name
      : webPort('outputs', route.id) === route.port && (route.port.name || '') === route.name;
  }
  // LIVE notes (3.0) = keys held on a real keyboard that soundLAB passes on to a synth
  // (the LUMI plays the synth, Thru). Their release comes from the keyboard itself,
  // whether this window has the focus or not, so the focus / hidden rails leave them
  // (flushMusicalOutputs keepLive); everything else stops as before.
  function rememberMusical(route, messages, live) {
    var entry = null;
    musicalOutputs.forEach(function (e) { if (e.native === route.native && e.id === route.id && e.port === route.port && e.name === route.name) entry = e; });
    messages.forEach(function (b) {
      var type = b[0] & 0xf0, channel = b[0] & 15, key = channel + ':' + b[1];
      if (type !== 0x90 && type !== 0x80 && type !== 0xe0 && !(type === 0xb0 && b[1] === 64)) return;
      if (!entry) { entry = { native: route.native, id: route.id, name: route.name, port: route.port, notes: {}, used: {}, bends: {}, live: {} }; musicalOutputs.push(entry); }
      if (type === 0x90 && b[2] > 0) {
        if (!entry.notes[key]) entry.notes[key] = { channel: channel, note: b[1], count: 0, live: 0 };
        entry.notes[key].count++; entry.used[channel] = true;
        if (live) { entry.notes[key].live++; entry.live[channel] = true; }
      } else if (type === 0x80 || (type === 0x90 && b[2] === 0)) {
        if (entry.notes[key]) { if (live && entry.notes[key].live > 0) entry.notes[key].live--; if (--entry.notes[key].count <= 0) delete entry.notes[key]; }
      } else if (type === 0xe0) {
        if (b[1] === 0 && b[2] === 64) delete entry.bends[channel]; else entry.bends[channel] = true;
        if (live) entry.live[channel] = true;
      } else { entry.used[channel] = true; if (live) entry.live[channel] = true; }
    });
  }
  function rawOutput(route, bytes, kind) {
    if (!route || !originalOutput(route)) return false;
    if (route.native) { if (!post({ cmd: 'send', data: bytes })) return false; }
    else { var loop = isLoop(route.name); if (loop) wentRound(bytes); try { route.port.send(bytes); } catch (e) { if (loop) cameRound(bytes); return false; } }
    App.emit('midi:out', { bytes: bytes, portId: route.id, port: route.name || '', kind: kind });
    return true;
  }
  function writeOutput(route, bytes, kind, live) {
    if (!route) return false;
    // A generic keyboard's incoming "light" notes can be real synth sound.
    // Only an identified LUMI display gets the non-musical note exemption.
    var display = kind === 'led' && knownLumi(route.name);
    if (knownLumi(route.name) && !displayEnabled()) {
      var offPacket = parseOutput(Array.prototype.slice.call(bytes || []));
      if (!offPacket) return false;
      var offOnly = offPacket.filter(function (b) { return !((b[0] & 0xf0) === 0x90 && b[2] > 0); });
      if (!offOnly.length) return false;
      if (offOnly.length !== offPacket.length) bytes = [].concat.apply([], offOnly);
    }
    var effectiveKind = display ? 'led' : kind === 'ask' ? 'ask' : 'music';
    var prepared = display ? { bytes: Array.prototype.slice.call(bytes || []), messages: [] } : prepareMusical(bytes);
    if (!prepared || !prepared.bytes.length || !rawOutput(route, prepared.bytes, effectiveKind)) return false;
    if (!display) rememberMusical(route, prepared.messages, live === true);
    return true;
  }
  // keepLive true = the focus / hidden rails: keys held on a real keyboard keep sounding
  // (a channel a live key used keeps its pedal and its bend too)
  function flushMusicalOutputs(reason, lumiOnly, keepLive) {
    var ok = true;
    musicalOutputs.forEach(function (entry) {
      if (lumiOnly === true && !knownLumi(entry.name)) return;
      var liveCh = keepLive === true ? entry.live || {} : {};
      Object.keys(entry.notes).forEach(function (key) {
        var n = entry.notes[key], sent = true;
        if (keepLive === true && n.live > 0) return;
        for (var i = 0; i < n.count; i++) if (!rawOutput(entry, [0x80 | n.channel, n.note, 0], 'music-cleanup')) sent = false;
        if (sent) delete entry.notes[key]; else ok = false;
      });
      Object.keys(entry.bends).forEach(function (channel) {
        if (liveCh[channel]) return;
        if (rawOutput(entry, [0xe0 | +channel, 0, 64], 'music-cleanup')) delete entry.bends[channel]; else ok = false;
      });
      Object.keys(entry.used).forEach(function (channel) {
        if (liveCh[channel]) return;
        if (rawOutput(entry, [0xb0 | +channel, 64, 0], 'music-cleanup')) delete entry.used[channel]; else ok = false;
      });
      if (keepLive !== true) entry.live = {};
    });
    musicalOutputs = musicalOutputs.filter(function (e) { return Object.keys(e.notes).length || Object.keys(e.used).length || Object.keys(e.bends).length; });
    App.emit('midi:cleanup', { reason: reason || 'Musical routes stopped.', ok: ok });
    return ok;
  }
  function sendBytes(bytes, kind) { return writeOutput(kind === 'led' ? lightOutputRoute() : selectedOutputRoute(), bytes, kind || 'music'); }
  // The Hub's own output: one chosen port by id; no id (or the native bridge) =
  // the selected output. kind 'ask' = soundLAB's own "who are you?" (js/rig.js): 'midi:out'
  // says so, and what counts or draws the MUSIC sent to the synth (the Scope) leaves it out.
  function sendTo(id, bytes, kind) {
    kind = kind === 'ask' ? 'ask' : 'music';
    if (id == null || id === '' || native) return sendBytes(bytes, kind);
    var port = null;
    if (access) access.outputs.forEach(function (p) { if (String(p.id) === String(id) && p.state !== 'disconnected') port = p; });
    return !!port && writeOutput({ port: port, id: port.id, name: port.name || '', native: false }, bytes, kind);
  }
  // soundLAB's CLOCK (3.0, js/clock.js is its one caller): ONE MIDI timing byte (F8 clock,
  // FA start, FB continue, FC stop) to one chosen port, at the time `at` (performance
  // time in ms: Web MIDI keeps it; 0 = now). Never to a LUMI. It is not a 'midi:out' (24
  // a beat would bury the MIDI page's Monitor): the clock tells its own 'clock:out'.
  function sendClock(id, bytes, at) {
    var b = bytes && bytes.length === 1 ? bytes[0] : -1;
    if (b !== 0xF8 && b !== 0xFA && b !== 0xFB && b !== 0xFC) return false;
    if (native) {
      var r = selectedOutputRoute();
      return !!(r && !knownLumi(r.name) && post({ cmd: 'send', data: [b] }));
    }
    var port = id == null || id === '' ? null : webPort('outputs', String(id));
    if (!port || knownLumi(port.name)) return false;
    try { if (at > 0) port.send([b], at); else port.send([b]); return true; } catch (e) { return false; }
  }

  // live true = this sender passes a real keyboard's keys on (see LIVE notes above)
  function bindMusicalOutput(id, live) {
    var route = null;
    if (id == null || id === '' || native) route = selectedOutputRoute();
    else {
      var port = webPort('outputs', String(id));
      if (port) route = { port: port, id: port.id, name: port.name || '', native: false };
    }
    if (!route) return null;
    return function (bytes) { return writeOutput(route, bytes, 'music', live === true); };
  }

  // ---- LED output (generic: devices light incoming notes) ----

  var lit = {};

  function resetOutputLights() {
    lit = {};
  }

  function light(midi, vel) {
    if (!hasLightOutput()) return;
    midi = Math.max(0, Math.min(127, Math.round(midi)));
    var v = Math.max(1, Math.min(127, Math.round(vel == null ? 100 : vel)));
    if (painterOwns()) { lit[midi] = v; painterRender(); return; }
    if (painterHolds()) { lit[midi] = v; return; }        // 2.8.2: the painter is still looking: kept for it (or for the note path after), nothing sent
    if (sendBytes([0x90, midi, v], 'led')) lit[midi] = v;
  }

  function dark(midi) {
    if (!hasLightOutput()) return;
    midi = Math.max(0, Math.min(127, Math.round(midi)));
    if (painterOwns()) { delete lit[midi]; painterRender(); return; }
    if (sendBytes([0x80, midi, 0], 'led')) delete lit[midi];
  }

  function allDark() {
    if (painterOwns()) { lit = {}; painterRender(); return; }
    Object.keys(lit).forEach(function (m) { dark(Number(m)); });
  }

  function sysexOk() { return native ? true : !!(access && access.sysexEnabled); }
  function brightness() { var b = parseInt(App.store.get('lights.bright', 80), 10); return b >= 5 && b <= 100 ? b : 80; }

  // ---- EXACT LUMI COLORS: the BLOCKS painter (js/lumi-blocks.js) ----
  // A LUMI's own program does NOT take a key's color from a note message
  // (verified on a LUMI Keys fw 1.3.9: a note-on lights the key "as though
  // pressed", in the LUMI's own colors). So soundLAB talks to it the way
  // ROLI's apps do: ask which keyboard is there (its topology index), put it in
  // API mode, load a small TEMPORARY light program and write one color per MIDI
  // note into the program's memory, pinging every 400 ms. The LUMI goes back
  // to its own saved program by itself when the pings stop (5 s) or at once on
  // stopPainter() (endAPIMode). NOTHING is saved or set on the LUMI: no "save
  // program as default", factory reset, firmware, name or setting writes. The
  // program keeps the LUMI's own touch-to-MIDI (setUseDefaultKeyHandler), so
  // the keys play as always; its octave buttons report the 24-key window.
  //   - Colors = the screen's: App.colors values are already the LUMI table
  //     colors (js/note-palette.js), so the keybed's palette index maps back to
  //     the exact screen RGB; the host applies brightness + a 2.2 curve unless
  //     the LUMI corrects gamma itself (the look approved on real hardware).
  //   - Note messages keep lighting until the LUMI ANSWERS (it speaks BLOCKS);
  //     from then on the colors wait in the session until the program runs.
  //     A LUMI that never answers, refuses, or whose program stays silent
  //     (failed:* / ready:unconfirmed) is handed back and lit the old way.
  //   - Lights & help Off / LUMI Display off hand the LUMI back to its own
  //     program; LED scale 'off' keeps the program and paints it dark.
  // Store lights.painter false = never use it (troubleshooting).
  var LB = window.SLLumiBlocks || null;
  var painter = { sess: null, state: 'none', why: '', answered: false, route: null, failedFor: '', unlisten: null,
    painted: [], pressed: {}, octSynced: false, line: '' };
  function routeKey(route) { return route ? (route.native ? 'n:' : 'w:') + route.id + '|' + (route.name || '') : ''; }
  function painterFits(route) {
    if (!LB || native || !route || route.native || !sysexOk() || App.store.get('lights.painter', true) === false) return false;
    if (secondPort(route.name)) return false;
    return (knownLumi(route.name) || App.store.get('midi.lumi', null) === true) && isLumi();
  }
  // what the painter shows now - the same thing the note path would:
  //   'paint'   the keybed (layout + guides + reveals) or a claiming page's
  //             own keys (Pads) on a dark background
  //   'dark'    LED scale 'off' (night mode): a dark LUMI; keys pressed on it still flash
  //   'release' Lights & help Off / LUMI Display off: the LUMI goes back to its own
  //             program (endAPIMode) - "leave the keyboard's lights alone"
  function painterMode() {
    if (claimedBy ? displayEnabled() : lightsOn()) return 'paint';
    return ledMode() === 'off' && App.store.get('lights.displayEnabled', null) !== false ? 'dark' : 'release';
  }
  function painterOwns() { return !!(painter.sess && painter.answered); }
  // 2.8.2: the first PAINTER_HOLD ms of a painter that has not answered yet light
  // nothing (see painterPaint); a LUMI that stays quiet longer gets note messages as before
  var PAINTER_HOLD = 1500, painterHoldT = null;
  function painterHolds() {
    if (!painter.sess || painter.answered) return false;
    var left = PAINTER_HOLD - (painterNow() - painter.t0);
    if (left <= 0) return false;
    if (!painterHoldT) painterHoldT = setTimeout(function () { painterHoldT = null; if (!painterOwns()) paint(true); }, left + 5);
    return true;
  }
  function painterNow() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }
  function painterSend(route, bytes) {
    if (!route || route.native || !originalOutput(route)) return false;
    try { route.port.send(bytes); return true; } catch (e) { return false; }   // no 'midi:out': the painter's pings are not music
  }
  // the LUMI's own input port (its BLOCKS answers arrive there)
  function lumiInputFor(route) {
    var best = null;
    if (native || !access || !route) return null;
    access.inputs.forEach(function (p) {
      if (p.state === 'disconnected') return;
      var n = p.name || '';
      if (n === route.name) best = p;
      else if (!best && knownLumi(n) && !secondPort(n)) best = p;
    });
    return best;
  }
  // A heard input feeds the painter through the ingress (ingressMessage); a
  // LUMI that is not one of the chosen inputs gets a listener of its own.
  function listenPainterInput(route) {
    unlistenPainterInput();
    var p = lumiInputFor(route), sess = painter.sess;
    if (!p || !p.addEventListener || !sess) return;
    function onPacket(e) {
      if (painter.sess !== sess || !e || !e.data || inputs.indexOf(p) !== -1) return;   // a heard input: the ingress has it
      var b = Array.prototype.slice.call(e.data);
      if (b[0] === 0xf0) sess.handle(b); else painterPressed(b);
    }
    try { p.addEventListener('midimessage', onPacket); } catch (e) { return; }
    try { var o = p.open && p.open(); if (o && o.catch) o.catch(function () {}); } catch (e) { /* opened by the listener */ }
    painter.unlisten = function () { try { p.removeEventListener('midimessage', onPacket); } catch (e) {} };
  }
  function unlistenPainterInput() { if (painter.unlisten) { painter.unlisten(); painter.unlisten = null; } }
  function blocksReply(b) {
    return b && b.length > 8 && b[0] === 0xf0 && b[1] === 0x00 && b[2] === 0x21 && b[3] === 0x10 && b[4] === 0x77 && (b[5] & 0x40) === 0x40;
  }
  // ingress: a BLOCKS answer from the LUMI goes to the painter, never to the
  // raw tap (the Hub monitor, graders) - it is not something played
  function painterTakes(name, message) {
    if (!painter.sess || !blocksReply(message) || !(knownLumi(name) || (painter.route && name === painter.route.name))) return false;
    painter.sess.handle(message);
    return true;
  }
  function painterLine(s) {
    var i = s.info(), c = s.counts();
    return s.state() + (s.reason() ? ':' + s.reason() : '') + ' model=' + i.model + ' idx=' + i.index + ' ver=' + i.version +
      ' fw=' + (i.firmware === undefined ? '?' : i.firmware.toString(16)) + ' prog=' + i.program + ' oct=' + i.octave + ' base=' + i.base +
      ' gamma=' + i.gamma + ' bright=' + i.brightness + ' mode=' + i.mode + ' mpe=' + i.mpe +
      ' loads=' + c.loads + ' restarts=' + c.restarts + ' packets=' + c.packets;
  }
  function painterStatus() {
    return { state: painter.state, why: painter.why, line: painter.sess ? painterLine(painter.sess) : painter.line,
      exact: painter.state === 'on', output: painter.route ? painter.route.name : '' };
  }
  function painterEmit() { App.emit('lights:painter', painterStatus()); }
  function startPainter(route) {
    stopPainter(true);
    var sess = null;
    painter.state = 'starting'; painter.why = ''; painter.answered = false; painter.route = route; painter.t0 = painterNow();
    painter.painted = []; painter.pressed = {}; painter.octSynced = false; painter.line = '';
    sess = LB.create({
      now: painterNow,
      send: function (bytes) { if (painter.sess === sess) painterSend(route, bytes); },
      onState: function (st, why) {
        if (painter.sess !== sess || st === 'off') return;
        painter.line = painterLine(sess);
        if (st === 'connecting' || st === 'loading' || st === 'checking') {
          if (!painter.answered) {                       // it speaks BLOCKS: no more note messages, the colors wait in the session
            Object.keys(lit).forEach(function (m) { sendBytes([0x80, Number(m), 0], 'led'); });
            painter.answered = true; painter.painted = [];
            if (!claimedBy) lit = {};                    // a claiming page's own keys (Pads, Synth zones) carry over
            paint(true);
          }
          painter.state = 'starting';
        } else if (st === 'ready' && why === 'unconfirmed') painterFail('no-reply', true);   // the program never answered: it may not run
        else if (st === 'ready') { painter.state = 'on'; painter.why = ''; painterRetries = 0; painterRender(true); }
        else if (st === 'failed') painterFail(why || 'failed', false);
        else painter.state = 'starting';
        painterEmit();
      },
      onEvent: function (kind, value) {
        if (painter.sess !== sess || kind !== 'octave') return;
        var first = !painter.octSynced; painter.octSynced = true;
        setWindow(value, !first);                        // the first report syncs the window; later ones are octave-button presses
      }
    });
    painter.sess = sess;
    listenPainterInput(route);
    sess.start(); sess.run(20);
    painterEmit();
  }
  // hand the LUMI back (tell = endAPIMode now; false = the port is gone, just forget it).
  // What was lit through the painter is not lit on the LUMI any more: forget it,
  // except a claiming page's own keys (Pads, Synth zones), which go back to note
  // messages ('keep' = the caller repaints them, 'close' = the page is closing)
  function stopPainter(tell, after) {
    var s = painter.sess, had = !!s, answered = painter.answered;
    if (s) { try { if (tell !== false) s.stop(); else s.drop(); } catch (e) { /* port gone */ } }   // stop() sends endAPIMode through the live session
    painter.sess = null; unlistenPainterInput();
    painter.state = 'none'; painter.why = ''; painter.answered = false; painter.painted = []; painter.pressed = {};
    if (answered) {
      if (!claimedBy || after === 'close') lit = {};
      else if (after !== 'keep') Object.keys(lit).forEach(function (m) { if (!sendBytes([0x90, Number(m), lit[m]], 'led')) delete lit[m]; });
    }
    if (had) painterEmit();
  }
  // 2.5.5: a LUMI that did not take the light program the first time (busy
  // waking up, another app let go a moment later) usually takes it on a second
  // try (Matt's LUMI did, by hand): try again by itself 3 s, 10 s and 30 s later
  // for the same port; it counts again after a run that worked or a new port.
  var PAINTER_RETRY = [3000, 10000, 30000], painterRetries = 0, painterRetryT = null;
  function painterAutoRetry(key) {
    if (painterRetryT) { clearTimeout(painterRetryT); painterRetryT = null; }
    if (painterRetries >= PAINTER_RETRY.length) return;
    painterRetryT = setTimeout(function () {
      painterRetryT = null;
      if (painter.state !== 'failed' || painter.failedFor !== key) return;
      painterRetries++;
      painter.failedFor = ''; painter.state = 'none'; repaintAll(true);
    }, PAINTER_RETRY[painterRetries]);
  }
  function painterFail(why, tell) {
    var answered = painter.answered, route = painter.route;
    stopPainter(tell, 'keep');
    painter.state = 'failed'; painter.why = why; painter.failedFor = routeKey(route);
    painterEmit();
    if (why !== 'old-firmware') painterAutoRetry(painter.failedFor);   // an old firmware will not take it on a second try either
    paint(true);                                         // the old way: note messages (2.8.2: also when it never answered, since nothing was lit while it looked)
  }
  // the colors on the LUMI right now: what the keybed shows (lit), with keys
  // held on the LUMI itself shown white (its own program does that; the light
  // program leaves it to the host)
  function painterRender(force) {
    var s = painter.sess;
    if (!s || !painter.answered) return;
    var dim = painterMode() !== 'paint';
    var src = dim ? {} : lit;
    var bright = brightness() / 100, g = !!s.info().gamma, m, c, out;
    for (m = 0; m < 128; m++) {
      c = painter.pressed[m] ? pressedColor(m) : src[m] ? LUMI_TABLE[src[m]] || 0 : 0;
      out = c ? LB.led(c, bright * (!painter.pressed[m] && dimKeys[m] ? DIM : 1), g) : 0;
      if (force === true || painter.painted[m] !== out) { s.setNote(m, out); painter.painted[m] = out; }
    }
    out = dim ? 0 : LB.led(0x808080, bright, g);        // octave buttons: soft grey while they can move
    if (force === true || painter.painted[128] !== out) { s.setButtons(out); painter.painted[128] = out; }
  }
  // true = the painter handles the lights (it owns them, or the lights are off and
  // it was told to go dark); false = note messages (no painter, still looking, or failed)
  function painterPaint(force) {
    var route = lightOutputRoute(), fits = painterFits(route), mode;
    if (painter.sess && (!fits || routeKey(route) !== routeKey(painter.route) || route.port !== painter.route.port)) stopPainter(!!(painter.route && originalOutput(painter.route)));
    if (!route || (painter.failedFor && painter.failedFor !== routeKey(route))) painter.failedFor = '';   // unplugged / another port: try again next time
    if (!fits) return false;
    mode = painterMode();
    if (mode === 'release') { if (painter.sess) stopPainter(true); return false; }   // the LUMI's own program again
    if (!painter.sess && painter.failedFor !== routeKey(route)) startPainter(route);
    // 2.8.2: still looking = send NOTHING. The note path's every-octave layout went out
    // ~0.1-1 s before the LUMI answered and was wiped the moment it did: on the owner's
    // LUMI (its own program lights a note white, whatever the velocity) the whole keybed
    // flashed white each time soundLAB opened. Note messages come only once the painter
    // has failed (painterFail paints them).
    if (!painterOwns()) return painterHolds();
    if (mode === 'dark') lit = {};
    else if (!claimedBy) lit = wanted(true);
    painterRender(force);
    return true;
  }
  // the keyboard's 24-key window moved (a LUMI octave button, reported by the
  // light program): fold the lights into it like a played note would
  function setWindow(lo, pressed) {
    lo = Math.round(lo);
    if (!(lo >= 0 && lo <= 127)) return;
    lo = Math.max(0, Math.min(108, lo));
    if (lo === rangeLo) return;
    var prev = rangeLo;
    rangeLo = lo;
    App.store.set('midi.rangeLo', rangeLo);
    var ev = range();
    if (pressed) ev.prev = prev;                         // an octave-button press (pages switch hands, Live set steps)
    App.emit('midi:range', ev);
    paint();
  }
  // keys held on the LUMI light white while the painter runs (raw input = the physical key)
  // KEY BEND on the LUMI: a held key that is bent shows the color of the pitch
  // it sounds now - a gradient from its own note's color to the next note's
  // (white while it is not bent, as before)
  function hexInt(h) { return parseInt(String(h || '#ffffff').slice(1), 16) || 0; }
  function bendColor(midi, semis) {
    var lo = Math.floor(semis), f = semis - lo;
    var a = hexInt(App.colors.forPitch(midi + lo)), b = hexInt(App.colors.forPitch(midi + lo + 1));
    function ch(sh) { return Math.round(((a >> sh) & 255) * (1 - f) + ((b >> sh) & 255) * f) << sh; }
    var c = ch(16) | ch(8) | ch(0);
    return '#' + ('00000' + c.toString(16)).slice(-6);
  }
  var painterBend = {};                 // LUMI channel -> semitones (only while Key Bend is on)
  function pressedColor(m) {
    var s = bendOn() ? painterBend[painter.pressed[m] - 1] || 0 : 0;
    return Math.abs(s) < 0.05 ? 0xffffff : hexInt(bendColor(m, s));
  }
  function painterPressed(b, portId) {
    if (!painterOwns() || !b || b.length < 2) return;
    var t = b[0] & 0xf0, n = b[1];
    // Scale Lock on: the color of the scale note the bend glides to (scaleBend)
    if (t === 0xe0 || ((t === 0xa0 || t === 0xd0) && App.lumiTouch && App.lumiTouch.pressBends())) {
      painterBend[b[0] & 15] = bendOn() ? scaleBend(heldNote(portId, b[0] & 15), bendSemis(b, portId, 'LUMI'), null, painterBend[b[0] & 15]) : 0; painterRender(); return;
    }
    if (t === 0x90 && b[2] > 0) painter.pressed[n] = (b[0] & 15) + 1;
    else if (t === 0x80 || t === 0x90) delete painter.pressed[n];
    else return;
    painterRender();
  }
  App.on('midi:raw', function (d) { if (d && d.bytes && knownLumi(d.port)) painterPressed(d.bytes, d.portId); });
  window.addEventListener && window.addEventListener('pagehide', function () { stopPainter(true, 'close'); });

  // ---- THE KEYBED: one lighting engine for every page ----
  // What the keyboard's own lights show follows the app-wide HELP LEVEL
  // (App.help — the same knob that sets what the on-screen keys show):
  //   Full / Colors  the scale in color — on a LUMI every key in its own
  //                  color, exactly like the screen (the painter's per-key
  //                  RGB; note-on palette colors as the fallback); other LED
  //                  keyboards get the in-scale keys lit, the root brightest
  //   Target / Tonic only the home keys glow
  //   None           dark: play from memory
  // On top, pages add a GUIDE (guide(now, next): the key to play now, the
  // next one blinking — Keys runner, Guide mode, scale lessons, the chord
  // player) and REVEALS (reveal(pcs, ms): Exercises shows the answer after
  // you play). hideLayout(owner, on) darkens the layout while it would give
  // answers away (an Exercises question); claim(owner) hands the whole keybed
  // to one page (Pads paints its own 8 keys). Everything folds into the
  // RANGE the keyboard is playing — learned from the notes you play, so a
  // LUMI's octave buttons are followed (range(), 'midi:range').
  // Settings: lights.on (false = leave the keyboard's lights alone: a LUMI
  // goes back to its own program), lights.bright, midi.lumi (null = detect a
  // LUMI by its port name). A LUMI shows it all in exact colors through the
  // painter (above); note-on lighting is the fallback and what other LED
  // controllers get (they light silently); a sound module on the output would
  // play the notes, so lights stay off until a keyboard output is chosen.

  var LIGHT_LO = 24, LIGHT_HI = 108;

  // The archived LUMI default program colors EACH KEY by note velocity.
  // Physical firmware/program behavior is not verified here. That program lights an incoming note in colourLookup[velocity] (0 off,
  // 1-126 a hue sweep red > yellow > green > cyan > blue > violet, 127 white),
  // only within its current 24-key octave window. So the app's degree colors
  // go to the keybed one key at a time, matched to the nearest table color.
  var LUMI_TABLE = window.SLNotePalette.table;
  function lumiVel(hex) {
    var value = window.SLNotePalette.nearest(hex);
    return value == null ? window.SLNotePalette.nearest('#ffab47') : value;
  }
  // the LUMI velocity (= color) of a note's screen color (App.colors: by
  // degree, or by note); step 0 = the root color in interval mode
  function noteVel(pc, step) { return lumiVel(App.colors.forNote(pc, step)); }
  // the LUMI velocity (= color) for a key in the current scale, 0 = not in it
  // (in note mode too: the layout is still the scale, only its colors change)
  function lumiKeyVel(m) {
    var root = App.store.get('fb.root', 9), rootPc = Theory.mod12(typeof root === 'number' ? root : 9);
    var info = Theory.scaleInfo(rootPc, App.store.get('fb.scale', 'minorPent'));
    var pc = Theory.mod12(m), step = info.pcToStep.get(pc);
    return step === undefined ? 0 : noteVel(pc, step);
  }
  // Legacy guide-color style (v0.79.0 'LUMI Display', lights.display): while a lesson /
  // runner / guide is showing what to play, the keybed shows ONLY that -
  // the note to play now steady in ITS color, the next one blinking in its
  // color (App.colors: Interval = scale degree, Note = pitch class) - and
  // the scale layout steps aside so the keys read as "play this". With no
  // guide the normal layout is back. Off keeps the legacy layout alongside
  // the target; both styles retain mapped pitch identity.
  function displayOn() { return App.store.get('lights.display', true) !== false; }
  function guideColorVel(n) {
    var root = App.store.get('fb.root', 9), rootPc = Theory.mod12(typeof root === 'number' ? root : 9);
    var info = Theory.scaleInfo(rootPc, App.store.get('fb.scale', 'minorPent'));
    var pc = Theory.mod12(n), step = info.pcToStep.get(pc);
    var col = App.colors.forNote(pc, step === undefined ? undefined : step) || App.colors.forNote(rootPc, 0);
    return lumiVel(col);
  }
  var guideNow = [], guideNext = [], blinkOn = false, blinkT = null;
  var revealSet = [], revealT = null, hidden = {}, claimedBy = null;
  // ACTIVE CHORDS (2.4, js/activechords.js): the chord of the moment in the Spotify song.
  // While set, the keybed shows the KEY dim and the chord's notes bright in their colors
  // (a chord note from outside the key too). dimKeys = the keys wanted() lit dim this time.
  var chordSet = [], dimKeys = {}, DIM = 0.3;     // dim = 30 % of the brightness (before the LUMI gamma curve; not yet seen on the real LUMI)

  // on by default for a LUMI (its lights never sound); other outputs stay
  // opt-in — a sound module there would PLAY note-on lights (old midi.lights)
  function lightsOn() {
    if (isLumi() && !displayEnabled()) return false;
    if (isLumi() && App.store.get('lights.displayEnabled', null) === true) return true;
    var lm = ledMode();
    if (lm === 'scale') return true;
    if (lm === 'off') return false;
    var v = App.store.get('lights.on', null);
    if (v === true || v === false) return v;
    return isLumi() || App.store.get('midi.lights', 'off') !== 'off';
  }
  // v0.74: the old opt-in "LUMI sync" checkbox becomes auto-detect
  if (!App.store.get('lights.v1', false)) {
    if (App.store.get('midi.lumi', null) === false) App.store.set('midi.lumi', null);
    App.store.set('lights.v1', true);
  }
  function helpLvl() { return App.help ? App.help.level() : 4; }
  // LED SCALE (v0.82.0, the clef dropdown's toggle): 'scale' = the keybed
  // always shows the selected scale (whatever the Help level or Display
  // aid; current targets retain their mapped pitch color), 'off' = dark, 'auto' =
  // lights.on + the Help level (the Lights & help sheet sets auto)
  function ledMode() { var v = App.store.get('lights.led', 'auto'); return v === 'scale' || v === 'off' ? v : 'auto'; }
  function outName() {
    return native ? (portName(nativePorts.outputs, nativeOutId) || '') : (output ? (output.name || '') : '');
  }
  function isLumi() {
    if (pinnedDisplayId() != null) return !!configuredLumiRoute();
    var m = App.store.get('midi.lumi', null);
    if (m === true || m === false) return m;
    if (/lumi/i.test(outName()) || configuredLumiRoute()) return true;
    if (native ? nativeInId === ALL : allIn) return false; // many inputs: the output decides
    return /lumi/i.test(native ? (portName(nativePorts.inputs, nativeInId) || '') : (input ? input.name || '' : ''));
  }

  // ---- the playing range (a LUMI = 24 keys; its octave buttons move it) ----
  function rangeSize() { return isLumi() ? 24 : 61; }
  var rangeLo = parseInt(App.store.get('midi.rangeLo', 48), 10);
  if (!(rangeLo >= 0 && rangeLo <= 108)) rangeLo = 48;
  function range() { return { lo: rangeLo, hi: rangeLo + rangeSize() - 1, keys: rangeSize(), lumi: isLumi() }; }
  function learnRange(midi) {
    var r = range(), lo = rangeLo;
    if (midi < r.lo) lo -= 12 * Math.ceil((r.lo - midi) / 12);
    else if (midi > r.hi) lo += 12 * Math.ceil((midi - r.hi) / 12);
    if (lo === rangeLo) return;
    var prev = rangeLo;
    rangeLo = Math.max(0, Math.min(108, lo));
    App.store.set('midi.rangeLo', rangeLo);
    var ev = range();
    ev.prev = prev; // set only when PLAYING moved it (a LUMI octave button)
    App.emit('midi:range', ev);
    paint();
  }
  function fold(m) { // the same note, moved by octaves onto keys the keyboard has
    var r = range();
    if (r.keys < 12) return m;
    while (m < r.lo) m += 12;
    while (m > r.hi) m -= 12;
    return m;
  }
  function list(v) { return v == null || v === -1 ? [] : (Array.isArray(v) ? v : [v]); }

  function degVel(midi) {
    var root = App.store.get('fb.root', 9);
    var rootPc = Theory.mod12(typeof root === 'number' ? root : 9);
    var info = Theory.scaleInfo(rootPc, App.store.get('fb.scale', 'minorPent'));
    if (info.pcToStep.get(Theory.mod12(midi)) === undefined) return 0; // out of scale
    var semi = Theory.mod12(midi - rootPc);
    if (semi === 0) return 127;                          // the root, brightest
    return (semi === 3 || semi === 4 || semi === 7)      // 3rd (either) + 5th:
      ? 100 : 72;                                        // chord tones, any scale
  }

  // which layout the keybed shows right now: 'scale' | 'tonic' | 'none'
  function layoutKind() {
    if (claimedBy) return 'none';
    for (var k in hidden) if (hidden[k]) return 'none';
    if (ledMode() === 'scale' || (isLumi() && App.store.get('lights.displayEnabled', null) === true)) return 'scale';
    var h = helpLvl();
    return h >= 3 ? 'scale' : h >= 1 ? 'tonic' : 'none';
  }

  // the note-on lights wanted now: layout + reveals + guide. A LUMI gets
  // COLORS (velocity = palette index): every scale key in its degree color,
  // the note to play white, answers green. Other keyboards get brightness.
  // full = every key the LUMI's light program can show (it reads the colors of
  // whatever 24 keys its octave buttons pick, so an octave press is instant);
  // guides still fold into the playing window
  function wanted(full) {
    var want = {}, kind = layoutKind(), r = range(), lumi = isLumi();
    var lo = full ? 0 : Math.max(LIGHT_LO, r.lo), hi = full ? 127 : Math.min(LIGHT_HI, r.hi), m, v;
    var explicit = lumi && App.store.get('lights.displayEnabled', null) === true;
    var h0 = explicit ? 4 : helpLvl(), guiding = (explicit || (ledMode() !== 'scale' && displayOn())) && h0 >= 2 && (list(guideNow).length > 0 || (h0 >= 3 && list(guideNext).length > 0));
    if (guiding) kind = 'none'; // Display: only the notes to play
    var root = App.store.get('fb.root', 9), rootPc = Theory.mod12(typeof root === 'number' ? root : 9);
    if (kind === 'scale') {
      for (m = lo; m <= hi; m++) { v = lumi ? lumiKeyVel(m) : degVel(m); if (v) want[m] = v; }
    } else if (kind === 'tonic') {
      for (m = lo; m <= hi; m++) if (Theory.mod12(m) === rootPc) want[m] = lumi ? noteVel(rootPc, 0) : 70;
    }
    dimKeys = {};
    if (chordSet.length && !guiding && !claimedBy) {
      // the key dim (every page, whatever the Help level: Active chords was switched on by hand)
      for (m = lo; m <= hi; m++) {
        if (chordSet.indexOf(Theory.mod12(m)) !== -1) { want[m] = lumi ? guideColorVel(m) : 127; continue; }
        v = lumi ? lumiKeyVel(m) : (degVel(m) ? 18 : 0);
        // note-on colors cannot dim a LUMI (velocity = color): there only the chord shows
        if (v && (!lumi || (full && painterOwns()))) { want[m] = v; dimKeys[m] = true; } else delete want[m];
      }
    }
    revealSet.forEach(function (pc) { for (var x = lo; x <= hi; x++) if (Theory.mod12(x) === pc) want[x] = lumi ? guideColorVel(x) : 127; });
    var h = explicit ? 4 : helpLvl();
    if (h >= 2) list(guideNow).forEach(function (n) { want[fold(n)] = lumi ? guideColorVel(n) : 127; });
    if (h >= 3) list(guideNext).forEach(function (n) {
      var f = fold(n);
      if (list(guideNow).some(function (x) { return fold(x) === f; })) return; // it's also the note to play now
      if (!blinkOn) delete want[f];                          // the next note blinks
      else want[f] = lumi ? guideColorVel(f) : 45; // off-scale: root color / its note color
    });
    return want;
  }

  // compose + diff: only changed keys are sent
  function paint(force) {
    if (painter.sess && !hasLightOutput()) stopPainter(!!(painter.route && originalOutput(painter.route)));   // the LUMI's output went away
    if (!hasLightOutput()) return;
    if (painterPaint(force)) return;                       // a LUMI in exact colors (the BLOCKS painter)
    if (claimedBy) {
      if (force === true) Object.keys(lit).forEach(function (note) { light(Number(note), lit[note]); });
      return;
    }
    if (!lightsOn()) { allDark(); return; }               // off: nothing lit (no setting is ever sent to a LUMI)
    // a LUMI lit by note messages gets every octave (2.4.2): its own program
    // shows them inside whatever window its octave buttons picked, so it lights
    // at once instead of waiting for a played key to correct the range guess
    var want = wanted(isLumi()), m;
    for (m in lit) if (!want[m]) dark(Number(m));
    for (m in want) if (force === true || lit[m] !== want[m]) light(Number(m), want[m]);
  }

  function setGuide(now, next) {
    guideNow = list(now);
    guideNext = list(next);
    if (blinkT) { clearInterval(blinkT); blinkT = null; }
    blinkOn = true;
    if (guideNext.length) blinkT = setInterval(function () { blinkOn = !blinkOn; paint(); }, 320);
    paint();
  }

  App.on('note:input', function () { /* on-screen notes: the screen shows them */ });
  // the range follows the LIT keyboard's octave buttons: when a LUMI is one of
  // several inputs, only its own notes move the window (a MODX played in its
  // low octaves must not drag the LUMI display or switch hands)
  function lumiInputs() {
    var names = native ? nativePorts.inputs.map(function (p) { return p.name || ''; })
      : inputs.map(function (p) { return p.name || ''; });
    return names.some(function (n) { return /lumi/i.test(n); });
  }
  App.on('midi:note', function (d) {
    if (!d || !d.on || d.silent || d.voice) return;      // (a voice is no keyboard: js/voiceplay.js)
    if (d.port && lumiInputs() && !/lumi/i.test(d.port)) return;
    learnRange(d.midi);
  });

  // follow the app's key/scale/colors/help live
  function repaintAll(force) { paint(force === true); }
  App.on('fb:set', repaintAll);
  App.on('fb:scale', repaintAll);
  App.on('midi:state', repaintAll);
  App.on('help:level', function () { paint(); });
  // Interval | Note + palette edits (App.colors): repaint the keybed
  App.on('colors', function () { repaintAll(); });

  var musicalBoundary = [App.store.get('fb.root', 9), App.store.get('fb.scale', 'minorPent'), lockEnabled()];
  function boundaryCleanup() {
    var next = [App.store.get('fb.root', 9), App.store.get('fb.scale', 'minorPent'), lockEnabled()];
    if (JSON.stringify(next) !== JSON.stringify(musicalBoundary) && (next[2] || musicalBoundary[2])) flushMusicalOutputs('Selected scale or lock changed.');
    musicalBoundary = next;
  }
  ['fb:set', 'fb:scale', 'scale:lock', 'scale:boundary'].forEach(function (event) { App.on(event, boundaryCleanup); });
  // (3.0) the window losing the focus no longer cuts keys held on a real keyboard: soundLAB
  // passes the LUMI on to the synth while you look at another program
  window.addEventListener && window.addEventListener('blur', function () { flushMusicalOutputs('Window lost focus.', false, true); });
  window.addEventListener && window.addEventListener('pagehide', function () { flushMusicalOutputs('Page hidden.'); });

  // auto-reconnect: once MIDI was enabled and the permission granted, later
  // sessions (and app updates) reconnect silently — the LUMI is just there
  if (App.store.get('midi.wanted', false) === true) {
    setTimeout(function () { enable().catch(function () { /* prompt needed again */ }); }, 50);
  }

  function bendSwitched(on) {
    // switching off lets go of any bend still applied (or gliding), on every channel
    if (!on) { stopGlides('in'); chanBend = {}; chanAim = {}; painterBend = {}; for (var c = 0; c < 16; c++) App.emit('midi:bend', { chan: c, semis: 0 }); painterRender(); }
    // the top-bar Key Bend chip, Settings and the MIDI Hub repaint / let go on this
    App.emit('midi:bendon', { on: on, range: bendRange });
  }
  // A second window of soundLAB shares the store: Key Bend and its strength changed
  // there (a storage event) apply here too
  window.addEventListener && window.addEventListener('storage', function (e) {
    if (!e || e.newValue == null) return;
    if (e.key === 'guitarlab.midi.bendOn') bendSwitched(bendOn());
    else if (e.key === 'guitarlab.midi.bendRange') { bendRange = bendClamp(App.store.get('midi.bendRange', 48)); App.emit('midi:bendon', { on: bendOn(), range: bendRange }); }
    // ... and the keyboard to listen to (a port this window does not have falls back as at
    // start, and the two settle on one value)
    else if (e.key === 'guitarlab.midi.inputId' && !native && access) {
      var want = App.store.get('midi.inputId', null);
      if (want == null) want = ALL;
      if (want !== (allIn ? ALL : (input ? input.id : null))) setInput(want);
    }
  });

  App.midi = {
    get supported() { return supported(); },
    get native() { return native; },
    get ready() { return ready(); },
    get inputs() { return listPorts('inputs'); },
    get outputs() { return listPorts('outputs'); },
    get inputId() { return native ? nativeInId : (allIn ? ALL : (input ? input.id : null)); },
    get inputsHeard() { return native ? [] : inputs.map(function (p) { return { id: p.id, name: p.name || p.id }; }); },
    get outputId() { return native ? nativeOutId : (output ? output.id : null); },
    get hasOutput() { return hasOutput(); },
    get held() { return Object.keys(held).map(Number); },
    get bendRange() { return bendRange; },
    bendColor: bendColor,
    // SCALE GLIDE (2.7.5, see bendIn): the note a bend works on (heldNotes = every key
    // down on that port + channel), the half steps it reaches on the scale, the shared
    // glide, and the send that lets placed bends out
    heldNote: heldNote,
    heldNotes: heldNotes,
    scaleBend: scaleBend,
    glide: glide,
    stopGlides: stopGlides,
    onScale: onScale,
    get bendOn() { return bendOn(); },
    setBendOn: function (on) {
      App.store.set('midi.bendOn', !!on);
      bendSwitched(!!on);
    },
    setBendRange: function (r) {
      bendRange = bendClamp(r);
      App.store.set('midi.bendRange', bendRange);
      App.emit('midi:bendon', { on: bendOn(), range: bendRange });
    },
    enable: function () { App.store.set('midi.wanted', true); return enable(); },
    // the document's one Web MIDI access, for a page that reads its own ports (Helix); no ports picked
    webAccess: function () { return supported() && !native ? requestAccess() : Promise.reject(new Error('no Web MIDI')); },
    // raw access for the MIDI Hub page: send any bytes to the output (channel
    // messages, SysEx, realtime) and install ONE input filter fn(bytes) ->
    // bytes | null that runs before dispatch (null drops the message)
    send: function (bytes) { return sendBytes(bytes); },
    sendTo: sendTo, // (portId, bytes): one chosen output, not the light output
    isLoop: isLoop, // (name): a cable inside the computer, to another program
    sendClock: sendClock, // (portId, [F8|FA|FB|FC], at): js/clock.js only
    inputFingerprint: inputFingerprint,
    get displayEnabled() { return displayEnabled(); },
    get displayState() { return displayState(); },
    setDisplayEnabled: setDisplayEnabled,
    flushMusicalOutputs: flushMusicalOutputs,
    bindMusicalOutput: bindMusicalOutput,
    // js/rig.js, while this window still drives the gear: let go of every note, the lights and the LUMI's light program
    handover: function (reason) {
      flushMusicalOutputs(reason || 'Another window drives the gear.');
      allDark();
      if (painter.sess) stopPainter(!!(painter.route && originalOutput(painter.route)));
    },
    // app sound for MIDI notes: the Settings switch (who sounds a key by itself: js/rig.js)
    get appSound() { return voiceMode() !== 'off'; },
    setAppSound: function (on) { App.store.set('midi.appSound', on !== false); },
    get voice() { return voiceMode(); },
    setVoice: function (m) { App.store.set('midi.appSound', m === 'off' ? false : m === 'on' ? true : 'auto'); App.emit('midi:voice', { mode: voiceMode() }); },
    selfSounding: selfSounding,
    mutedFrom: mutedFrom,
    get muted() { return muted(); },
    setInputFilter: function (fn) { inputFilter = typeof fn === 'function' ? fn : null; },
    get inputFilter() { return inputFilter; },
    // the controller remote's claim (js/remote.js): runs before 'midi:raw'
    // opts.allPorts() true = also hear the ports that are not the chosen input (for the claim only)
    setInputClaim: function (fn, opts) { inputClaim = typeof fn === 'function' ? fn : null; claimAllPorts = opts && typeof opts.allPorts === 'function' ? opts.allPorts : null; attachClaimPorts(); },
    refreshClaim: function () { attachClaimPorts(); },
    setInput: setInput,
    setOutput: setOutput,
    bluetooth: function () { if (native) post({ cmd: 'bluetooth' }); },
    light: light,
    dark: dark,
    // the keybed engine (see THE KEYBED above)
    guide: setGuide,
    // ACTIVE CHORDS: the chord's pitch classes ([] = none); see chordSet above
    chord: function (pcs) {
      var next = list(pcs).map(function (n) { return Theory.mod12(n); }).sort(function (a, b) { return a - b; });
      if (next.join() === chordSet.join()) return;
      chordSet = next; paint();
    },
    get chordPcs() { return chordSet.slice(); },
    reveal: function (pcs, ms) {
      clearTimeout(revealT);
      revealSet = (helpLvl() >= 2 || (isLumi() && App.store.get('lights.displayEnabled', null) === true)) ? list(pcs).map(function (n) { return Theory.mod12(n); }) : [];
      paint();
      if (revealSet.length) revealT = setTimeout(function () { revealSet = []; paint(); }, ms || 1500);
    },
    hideLayout: function (owner, on) { hidden[owner] = !!on; paint(); },
    claim: function (owner) { if (claimedBy !== owner) { allDark(); claimedBy = owner; } },   // the page paints its own keys (light/dark): a dark LUMI until it does
    lumiColor: function (hex) { return '#' + ('00000' + LUMI_TABLE[lumiVel(hex)].toString(16)).slice(-6); }, // mapped default-program RGB; physical color remains unverified
    get platform() { return iosMidi ? 'ios' : androidMidi ? 'android' : 'web'; },
    release: function (owner) { if (claimedBy === owner) { allDark(); claimedBy = null; repaintAll(); } },
    repaint: function () { repaintAll(true); },
    range: range,
    learnRange: learnRange, // the remote: a claimed LUMI strike outside the window moves it, as a played one would
    fold: fold,
    get lumi() { return isLumi(); },
    get outputName() { return outName(); },
    get lightsOn() { return lightsOn(); },
    // LUMI Display (lessons light only the keys to play, in their colors)
    get display() { return displayOn(); },
    setDisplay: function (on) { App.store.set('lights.display', on !== false); App.emit('lights:display', { on: on !== false }); paint(); },
    setLightsOn: function (on) {
      App.store.set('lights.led', 'auto'); // the sheet's On/Off: back to the Help level
      App.store.set('lights.on', !!on);
      // lights for a keyboard that is not a LUMI are switched on for THAT keyboard (see otherLedRoute)
      var sel = selectedOutputRoute();
      if (on && sel && !knownLumi(sel.name) && !configuredLumiRoute()) App.store.set('lights.other', sel.name || '');
      else if (!on && sel && App.store.get('lights.other', '') === sel.name) { allDark(); App.store.set('lights.other', ''); }
      if (!on) allDark();   // a LUMI then goes back to its own program (repaint hands it back)
      repaintAll();
    },
    // LED scale (the clef dropdown): 'scale' | 'off' | 'auto'
    get ledMode() { return ledMode(); },
    setLedMode: function (m) {
      App.store.set('lights.led', m === 'scale' || m === 'off' ? m : 'auto');
      if (m === 'off') allDark();
      repaintAll();
      App.emit('lights:led', { mode: ledMode() });
    },
    test: function () { // a C major arpeggio across the range, then back to normal
      if (!hasLightOutput() || (isLumi() && !displayEnabled())) return false;
      var r = range(), base = r.lo - Theory.mod12(r.lo) + 12 * Math.floor((r.keys - 12) / 24);
      [0, 4, 7, 12].forEach(function (o, i) {
        setTimeout(function () { light(fold(base + o), 127); }, i * 180);
        setTimeout(function () { dark(fold(base + o)); if (i === 3) repaintAll(); }, i * 180 + 600);
      });
      return true;
    },
    // colors/scale need SysEx: the browser permission can be silently
    // declined, which made LUMI sync fail with no visible error
    get sysexOk() { return sysexOk(); },
    // the BLOCKS painter (exact LUMI colors): {state none|starting|on|failed, why, line, exact, output}
    get painter() { return painterStatus(); },
    retryPainter: function () { painterRetries = 0; painter.failedFor = ''; if (painter.state === 'failed') painter.state = 'none'; repaintAll(true); return painterStatus(); }
  };
})();
