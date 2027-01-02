/* soundLAB: MY VOICE PLAYS (3.6; App.voicePlay / window.SLVoicePlay; prefix vp-, store vx.vp*; docs/VOICE-PLAYS.md; suites
 * voicenotes (the listener, pure Node) and voiceplay (this page)). The owner, 2027-01-02: "I want to add the features from
 * vochlea ... to soundLAB and local connectivity with FL studio". Hum or sing, and notes come out, in the app's key: the
 * tune itself (Notes), or the chord of the key on every note you hum (Chords: SLVoiceNotes.chord, a left and a right hand).
 *
 * NOT a page and not a second listener: a row of the Voice page, under the microphone it uses. js/vocal.js owns the input
 * and the picture; it hands this file the chosen side of the input (plug / unplug) and draws the notes played (blocks).
 * The listening itself runs on the audio thread: js/voice-notes-worklet.js, with the code of js/voice-notes.js.
 *
 * WHERE THE NOTES GO ("On"), one place at a time:
 *   app    soundLAB: 'midi:note' on the bus like any keyboard, so the Keys page's own sound plays them, and every page that
 *          takes notes takes these too (Exercises are answered, Play it in is sung in). voice: true marks them; of a chord,
 *          part says 'root' (sung = the note as sung) or 'chord' (the rest: no page counts those as played by you).
 *   synth  the synth of the MIDI page (SLMidiHub.api.playKey / voiceBend / voiceLoud): every Part its own keys play, like a
 *          LUMI on it. The bus gets the same notes with mute: true: pages show them, the piano keeps quiet.
 *   fl     FL Studio on the same PC. A browser page cannot be a MIDI port, so the notes go into a LOOP PORT (loopMIDI, or
 *          Windows' own loopback): a cable inside the computer that FL Studio lists as a MIDI input. App.midi.isLoop knows
 *          one by its name, and js/midi.js drops what comes back out of it. Channel 1.
 * IT KEEPS PLAYING behind other windows and on other pages (FL Studio is in front, the sound is changed on MODX Wave): the
 * page's own "stop when hidden" does not apply while it is on, and a small mark in the top bar says so there. It is off at
 * every start of soundLAB, like Hear myself.
 * HEADPHONES: through loudspeakers the microphone hears the notes again. Asked once per place, like Hear myself. */
(function () {
  'use strict';
  var A = window.App, NAME = 'My voice', CHAN = 96;     // (a channel no keyboard has: a bend of the voice bends its own notes only)
  var host = null, el = {}, root = null, chip = null;
  var on = 'off', g = null, node = null, opening = false, fail = '';
  var held = {}, blocks = [], level = null, homeT = 0, hand = null, handT = 0;      // held: the note as it came -> {at: the place, l: what sounds for it}

  function get(k, d) { return A.store.get('vx.vp' + k, d); }
  function put(k, v) { A.store.set('vx.vp' + k, v); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function hub() { return window.SLMidiHub && SLMidiHub.api ? SLMidiHub.api : null; }
  function locked() { return !!(A.scaleLock && A.scaleLock.on); }

  // ---------------------------------------------------------------- what the owner picked
  // FL Studio runs on a computer: a phone and a tablet have no such cable
  function pc() { var n = navigator; return !!(A.midi && A.midi.supported && A.midi.platform === 'web') && !/Android|iPad|iPhone|iPod/.test(n.userAgent || '') && !(n.platform === 'MacIntel' && n.maxTouchPoints > 1); }
  function gear() { return !!(A.midi && A.midi.supported && hub()); }
  function to() { var v = get('To', 'app'); return (v === 'synth' && gear()) || (v === 'fl' && pc()) ? v : 'app'; }
  function oct() { var v = Math.round(+get('Oct', 0)); return v >= -2 && v <= 2 ? v : 0; }
  function care() { var v = +get('Care', 50); return v >= 0 && v <= 100 ? v : 50; }
  function bends() { return get('Bend', 'off') === 'on'; }
  function swells() { return get('Loud', 'off') === 'on'; }
  function all12() { return get('Notes', 'key') === 'all' && !locked(); }
  function chords() { return on === 'chords'; }
  function four() { return get('Four', 'off') === 'on'; }
  // a chord needs a scale of seven notes: a pentatonic borrows them from the key it sits in
  function seven() { var k = host.key(), s = Theory.SCALES[Theory.parentScale(k.scale)].steps, m = []; for (var i = 0; i < 12; i++) m.push(s.indexOf((i - k.root + 12) % 12) >= 0); return m; }
  // (chords: always of the key, a passing note must not become a chord so soon, and a hand on the keys has no vibrato)
  function setting() {
    var m = host.keyMask(), s;
    if (chords()) { s = seven(); return { mask: m.map(function (x, i) { return x && s[i]; }), care: 0.4 + 0.006 * care(), shift: 0, bends: false }; }
    return { mask: all12() ? null : m, care: care() / 100, shift: oct(), bends: bends() };
  }

  // ---------------------------------------------------------------- the places
  // a loop port: the one named for the job first. Of a pair, "(A)" and "(B)", what goes into one comes out of the other
  function loops() { var m = A.midi; return m && m.ready && m.isLoop ? m.outputs.filter(function (p) { return m.isLoop(p.name); }) : []; }
  function cable() { var l = loops(), by = function (re) { return l.filter(function (p) { return re.test(p.name); })[0]; }; return by(/soundlab/i) || by(/fl ?studio/i) || by(/\(A\)/) || l[0] || null; }
  function comesOut(name) { return String(name).replace(/\(A\)/, '(B)'); }
  function intoCable(bytes) { var m = A.midi, c = cable(), f = c && m.bindMusicalOutput(c.id, true); return !!f && f(bytes); }
  function synth() {
    var h = hub(), o = h ? h.outInfo() : { none: true, name: '' }, f = A.rig && A.rig.found && o.name ? A.rig.found(o.name) : null;
    return { ok: !o.none && o.trusted && !/lumi/i.test(o.name) && !(A.rig && A.rig.owner === false), name: f && f.label ? f.label : o.name || 'synth', modx: !!(f && f.kind === 'modx') || /modx|montage/i.test(o.name || '') };
  }
  var OUT = {
    app: { note: function () { return true; },
      bend: function (s) { A.emit('midi:bend', { chan: CHAN, semis: s }); },
      // (the piano plays as struck at 83 and can swell over it, a synth sound has all it has at 127)
      loud: function (v) { var top = A.keys && A.keys.voice() === 'piano' ? 115 : 127; A.emit('midi:pressure', { chan: CHAN, val: v == null ? (top === 127 ? 127 : 83) : Math.round(20 + (top - 20) * v) }); } },
    synth: { note: function (n, v) { var h = hub(); return !!h && h.playKey(n, v, 'voice'); },
      bend: function (s) { var h = hub(); if (h) h.voiceBend(s); },
      loud: function (v) { var h = hub(); if (h) h.voiceLoud(v == null ? null : 0.3 + 0.7 * v); } },
    fl: { note: function (n, v) { return intoCable([v ? 0x90 : 0x80, n, v]); },
      bend: function (s) { var v = Math.max(0, Math.min(16383, Math.round(8192 + s / 2 * 8191))); A.midi.onScale(function () { intoCable([0xE0, v & 127, v >> 7]); }); },   // (2 half steps: how far FL Studio's sounds bend unless told)
      loud: function (v) { intoCable([0xB0, 11, v == null ? 127 : Math.round(38 + 89 * v)]); } }
  };

  // ---------------------------------------------------------------- what the voice does
  function now() { return g ? g.ctx.currentTime : 0; }
  function tell(n, v, place, more) { var d = { on: v > 0, midi: n, vel: v, chan: CHAN, port: NAME, portId: 'voice', voice: true, mute: place !== 'app' }; if (more) Object.keys(more).forEach(function (k) { d[k] = more[k]; }); A.emit('midi:note', d); }
  function part(n, i) { return chords() ? i ? { part: 'chord' } : { part: 'root', sung: n } : null; }
  // what a note of the voice plays: itself, or the chord on it (a hand that rested three seconds starts anew)
  function notesOf(n, t) {
    var c, up = 12 * oct(); if (!chords()) return [n];
    c = SLVoiceNotes.chord(n, seven(), four(), t - handT < 3 ? hand : null); if (!c) return [n];
    hand = c.hand; return [c.low + up].concat(c.hand.map(function (x) { return x + up; }));
  }
  function play(n, v, t) {
    var at = to(), l, k = host.key(), name = '';
    if (chords()) Object.keys(held).forEach(function (x) { letGo(+x, t); }); else if (held[n]) letGo(n, t);
    l = notesOf(n, t).filter(function (x) { return x >= 0 && x < 128 && (!locked() || A.scaleLock.allows(x)) && OUT[at].note(x, v); }); if (!l.length) return;
    if (chords()) { name = Theory.chordOf(l, Theory.keyNames(k.root, k.scale)); if (at === 'app') v = Math.max(24, Math.round(v / Math.pow(l.length, 0.55))); }      // (soundLAB's sounds: a chord shares its strength, as on the Piano page)
    held[n] = { at: at, l: l }; l.forEach(function (x, i) { tell(x, v, at, part(n, i)); });
    blocks.push({ t: t, end: null, n: n, midi: chords() ? n : n - 12 * oct(), name: name }); if (blocks.length > 400) blocks.shift();
    clearTimeout(homeT); homeT = 0; light();
  }
  function letGo(n, t) {
    var h = held[n], i; if (!h) return; delete held[n]; handT = t;
    h.l.forEach(function (x, i) { OUT[h.at].note(x, 0); tell(x, 0, h.at, part(n, i)); });
    for (i = blocks.length - 1; i >= 0; i--) if (blocks[i].n === n && blocks[i].end === null) { blocks[i].end = t; break; }
    // a voice that stopped quietly leaves nothing quiet behind: a moment after the last note all of the sound is there again
    if (level !== null && !homeT) homeT = setTimeout(loudHome, 1500);
    light();
  }
  function loudHome() { clearTimeout(homeT); homeT = 0; if (level === null) return; level = null; OUT[to()].loud(null); }
  function hear(ev) {
    ev.forEach(function (e) {
      var t = e.t || now();
      if ('on' in e) play(e.on, e.vel, t); else if ('off' in e) letGo(e.off, t);
      else if ('bend' in e) OUT[to()].bend(e.bend);
      else if ('level' in e && swells()) { level = e.level; OUT[to()].loud(level); }
    });
  }
  // the key of the note you sing lights on the LUMI, on the Voice page only (every other page lights its own), and never over
  // the notes of a take
  var shown = '';
  function light() {
    if (A.active !== 'vocal' || host.guiding() || !A.midi || !A.midi.guide) return;
    var l = sounding(), k = l.join(); if (k === shown) return; shown = k; A.midi.guide(l, []);
  }
  function sounding() { var l = []; Object.keys(held).forEach(function (n) { held[n].l.forEach(function (x) { if (l.indexOf(x) < 0) l.push(x); }); }); return l; }
  function dark() { if (shown) { shown = ''; if (!host.guiding()) A.midi.guide([], []); } }
  function silence() { Object.keys(held).forEach(function (n) { letGo(+n, now()); }); if (bends()) OUT[to()].bend(0); loudHome(); dark(); }
  // everything stopped sounding (another key with Scale Lock on, All notes off): the note being sung starts anew
  function again() { if (on === 'off') return; silence(); if (node) { try { node.port.postMessage({ stop: true }); } catch (e) { /* gone */ } } }

  // ---------------------------------------------------------------- the listener on the audio thread
  function modules(c) {
    if (!c.__slVoiceNotes) {
      c.__slVoiceNotes = !c.audioWorklet || typeof AudioWorkletNode === 'undefined' ? Promise.reject(new Error('this browser has no AudioWorklet'))
        : ['js/pitch-detector.js', 'js/voice-dsp.js', 'js/voice-notes.js', 'js/voice-notes-worklet.js'].reduce(function (p, u) { return p.then(function () { return c.audioWorklet.addModule(u); }); }, Promise.resolve());
      c.__slVoiceNotes.catch(function () { /* said by listen() */ });
    }
    return c.__slVoiceNotes;
  }
  function listen() {
    var x = g; if (!x || node || opening || on === 'off') return;
    opening = true;
    modules(x.ctx).then(function () {
      opening = false;
      if (g !== x || node || on === 'off') { if (g && g !== x) listen(); return; }
      node = new AudioWorkletNode(x.ctx, 'sl-voice-notes', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit', processorOptions: setting() });
      node.port.onmessage = function (e) { if (e.data && e.data.ev && on !== 'off') hear(e.data.ev); };
      x.chan.connect(node); node.connect(x.sink);       // (the sink is silent: it only keeps the thread at work)
      fail = ''; paint();
    }, function (err) { opening = false; fail = 'This browser cannot do it (' + (err && err.message || err) + ').'; off(); });
  }
  function deaf() {
    if (!node) return; var n = node; node = null;
    try { n.port.onmessage = null; n.disconnect(); } catch (e) { /* gone */ }
    try { if (g) g.chan.disconnect(n); } catch (e) { /* gone */ }
  }
  function update() { if (node) { try { node.port.postMessage({ set: setting() }); } catch (e) { /* gone */ } } }

  // ---------------------------------------------------------------- on and off
  function place() { return to() === 'app' ? '' : 'plays'; }        // the headphones answer: the app's own output has its own, as for Hear myself
  function off() { silence(); on = 'off'; deaf(); blocks = []; A.audioIn.behind('vocal', false); host.paint(); host.left(); }
  function turn(v) {
    if (v === on) return;
    if (v === 'off') { off(); return; }
    if (on !== 'off') { again(); on = v; hand = null; update(); host.paint(); return; }      // (Notes to Chords, or back)
    if (!host.hpOk(place())) { host.askHp(v); return; }
    on = v; fail = ''; hand = null;
    if (A.keys && A.keys.warm) A.keys.warm();
    A.audioIn.behind('vocal', true);
    host.start().then(function () { if (on === 'off' || host.opening()) return; if (!host.listening()) off(); else { listen(); paint(); } });
    host.paint();
  }
  function setTo(v) {
    if (v === to()) return;
    silence(); put('To', v);
    if (v !== 'app' && window.SLConnect) SLConnect.autoConnect();
    if (on !== 'off' && !host.hpOk(place())) { var was = on; off(); host.askHp(was); return; }
    host.paint();
  }

  // ---------------------------------------------------------------- the row
  function label(id, text, inner, tip) { return '<label class="field" id="vp-' + id + 'f"' + (tip ? ' title="' + tip + '"' : '') + '>' + text + inner + '</label>'; }
  function markup() {
    var seg = host.seg;
    return '<div class="row tight vp-main">' +
        label('on', 'My voice plays', seg('vp-on', [['off', 'Nothing'], ['notes', 'Notes'], ['chords', 'Chords']])) +
        label('to', 'On', seg('vp-to', [['app', 'soundLAB'], ['synth', 'MODX'], ['fl', 'FL Studio']])) +
      '</div>' +
      '<div class="vp-under"><div class="vp-say" id="vp-say" role="status"></div>' +
      '<details class="tips vp-more" id="vp-mored"><summary>How it plays</summary><div class="row tight">' +
        label('oct', 'Octave', seg('vp-oct', [['-2', '−2'], ['-1', '−1'], ['0', '0'], ['1', '+1'], ['2', '+2']]), 'The notes sound this many octaves away from your voice') +
        '<div class="field vp-care" id="vp-caref" title="Fast: every note at once, also one you only pass. Clean: a note counts when your voice stands on it"><span id="vp-carel">Notes come</span><span class="vp-sl"><span>Fast</span><input type="range" id="vp-care" min="0" max="100" step="5" aria-labelledby="vp-carel"><span>Clean</span></span></div>' +
        label('four', 'Chords', seg('vp-four', [['off', 'Triads'], ['on', '7ths']])) +
        label('notes', 'Notes', seg('vp-notes', [['key', 'Of the key'], ['all', 'All 12']])) +
        label('bend', 'Slides and vibrato', seg('vp-bend', [['off', 'Off'], ['on', 'Bend the notes']])) +
        label('loud', 'Singing louder', seg('vp-loud', [['off', 'Off'], ['on', 'Plays louder']])) +
      '</div></details></div>' +
      '<div id="vp-connw" hidden><div class="card st-conn" id="vp-conn"></div></div>' +
      '<div class="vp-box" id="vp-fl" hidden></div>';
  }
  function mount(box, api) {
    root = box; host = api; box.innerHTML = markup();
    ['on', 'to', 'tof', 'oct', 'care', 'say', 'conn', 'connw', 'fl', 'mored', 'four', 'fourf', 'notes', 'notesf', 'bend', 'bendf', 'loud'].forEach(function (k) { el[k] = box.querySelector('#vp-' + k); });
    var pick = function (s, fn) { s.addEventListener('click', function (e) { var b = e.target.closest('button[data-v]'); if (b) { fn(b.getAttribute('data-v')); paint(); } }); };
    pick(el.on, turn); pick(el.to, setTo);
    pick(el.oct, function (v) { silence(); put('Oct', +v); update(); });
    pick(el.four, function (v) { put('Four', v); });
    pick(el.notes, function (v) { put('Notes', v); update(); });
    pick(el.bend, function (v) { OUT[to()].bend(0); put('Bend', v); update(); });
    pick(el.loud, function (v) { put('Loud', v); if (v === 'off') loudHome(); });
    el.care.addEventListener('input', function () { put('Care', +el.care.value); update(); });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-vp]'); if (!b) return;
      if (b.dataset.vp === 'sound') A.switchTo('piano'); else if (b.dataset.vp === 'rig') A.switchTo('rig'); else if (b.dataset.vp === 'midi') { SLConnect.connect().then(paint); paint(); }
    });
    var move = function () { update(); if (host) paint(); };
    ['fb:set', 'fb:scale', 'scale:lock'].forEach(function (e) { A.on(e, function () { setTimeout(move, 0); }); });      // (after the Voice page has taken the new key in)
    ['scale:boundary', 'performance:cleanup'].forEach(function (e) { A.on(e, again); });
    ['midi:state', 'rig'].forEach(function (e) { A.on(e, paint); });
    A.on('page', chipPaint);
    chipMake();
  }
  function voiceName() { var v = A.keys && A.keys.voice ? A.keys.voice() : 'piano', p = v !== 'piano' && window.DAW && DAW.synthPreset ? DAW.synthPreset(v) : null; return p ? p.name.toLowerCase() : 'grand piano'; }
  // one line: what happens when you sing, or the one thing that is missing
  function say() {
    var t = to(), s, c, ch = chords(), key = all12() && !ch ? '' : (ch ? ', in ' : ' in ') + esc(host.keyName()), hum = ch ? 'Hum one note: ' : 'Hum or sing: ', it = ch ? ' plays the whole chord' : ' plays it';
    if (fail) return esc(fail);
    if (on === 'off') return '';
    if (t === 'app') return hum + 'the <button type="button" class="vp-door" data-vp="sound" title="Pick another sound on the Piano page">' + esc(voiceName()) + '</button>' + it + key + '.';
    if (t === 'synth') { s = synth(); return s.ok ? hum + 'the ' + esc(s.name) + it + key + '.' : window.SLConnect && SLConnect.state().k === 'ok' ? 'The ' + esc(s.name) + ' does not answer. <button type="button" class="vp-door" data-vp="rig">My gear</button>' : ''; }
    c = cable(); return c ? hum + 'FL Studio gets the ' + (ch ? 'whole chord' : 'notes') + key + ', from its MIDI input <b>' + esc(comesOut(c.name)) + '</b>.' : '';
  }
  function flBox() {
    var m = A.midi;
    var k = m.ready ? '' : window.SLConnect ? SLConnect.state().k : 'off', press = function (t) { return ' <button type="button" class="btn sm primary" data-vp="midi">' + t + '</button>'; };
    if (k === 'busy') return '<b>Waiting for the browser.</b> Allow MIDI devices in its question by the address bar.';
    if (k === 'denied') return '<b>MIDI is blocked for this site.</b> Open the site settings from the icon left of the address, allow MIDI devices, then try again.' + press('Try again');
    if (k) return '<b>FL Studio hears soundLAB over MIDI.</b>' + press('Connect MIDI');
    return '<b>One small free program links soundLAB and FL Studio:</b><ol>' +
      '<li>Get <a href="https://www.tobias-erichsen.de/software/loopmidi.html" target="_blank" rel="noopener">loopMIDI</a>, start it and press <b>+</b>.</li>' +
      '<li>In FL Studio: Options &gt; MIDI settings. Under Input pick <b>loopMIDI Port</b> and press <b>Enable</b>.</li></ol>';
  }
  function html(e, h) { if (e.getAttribute('data-h') !== h) { e.setAttribute('data-h', h); e.innerHTML = h; } }
  function paint() {
    if (!root) return;
    if (on !== 'off' && !host.listening() && !host.opening()) { on = 'off'; A.audioIn.behind('vocal', false); }      // (the input did not open)
    var t = to(), act = on !== 'off', s = synth(), b = el.to.querySelector('[data-v="synth"]'), word = s.modx || s.name === 'synth' ? 'MODX' : 'Synth';
    host.setSeg(el.on, on); host.setSeg(el.to, t); host.setSeg(el.oct, String(oct())); host.setSeg(el.four, four() ? 'on' : 'off'); host.setSeg(el.notes, all12() ? 'all' : 'key'); host.setSeg(el.bend, bends() ? 'on' : 'off'); host.setSeg(el.loud, swells() ? 'on' : 'off');
    if (+el.care.value !== care()) el.care.value = care();
    if (b.textContent !== word) b.textContent = word;
    b.hidden = !gear(); el.to.querySelector('[data-v="fl"]').hidden = !pc();
    el.tof.hidden = !act || (!gear() && !pc()); el.mored.hidden = !act; el.fourf.hidden = !chords(); el.notesf.hidden = el.bendf.hidden = chords();
    html(el.say, say()); el.say.hidden = !el.say.innerHTML;
    el.connw.hidden = !(act && t === 'synth' && window.SLConnect); if (!el.connw.hidden) SLConnect.paint(el.conn);      // (what is missing between soundLAB and the synth, with its one step)
    el.fl.hidden = !(act && t === 'fl' && !cable()); if (!el.fl.hidden) html(el.fl, flBox());
    chipPaint();
  }

  // ---------------------------------------------------------------- the mark in the top bar, on every other page
  function chipMake() {
    var tools = document.querySelector('.tb-tools'), ctx = document.getElementById('ctx-btn'); if (!tools || !ctx || chip) return;
    chip = document.createElement('button'); chip.type = 'button'; chip.id = 'vp-chip'; chip.className = 'btn sm'; chip.hidden = true;
    chip.innerHTML = A.icon('mic', 16) + '<span>Voice plays</span>';
    chip.addEventListener('click', function () { A.switchTo('vocal'); });
    tools.insertBefore(chip, ctx);
  }
  function chipPaint() {
    if (!chip) return; var t = to(), where = t === 'app' ? 'soundLAB' : t === 'synth' ? synth().name : 'FL Studio';
    chip.hidden = on === 'off' || A.active === 'vocal';
    chip.title = 'Your voice plays ' + where + '. Tap to change or stop it'; chip.setAttribute('aria-label', chip.title);
  }

  A.injectCSS('voiceplay',
    '.vp{margin-bottom:var(--sl-space-3)}' +
    '.vp-under{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 18px;margin-top:var(--sl-space-2)}.vp-say{flex:1 1 300px;font-size:14px;line-height:1.45;color:var(--sl-ink-muted)}.vp-say b{color:var(--sl-ink);font-weight:600}' +
    '.vp-door{font:inherit;font-weight:600;color:var(--sl-accent-text);background:none;border:0;padding:2px 0;cursor:pointer;text-decoration:underline;text-underline-offset:3px;text-decoration-thickness:1px}' +
    '.vp-care{display:inline-flex;flex-direction:column;gap:5px;font-size:13px;font-weight:500;color:var(--label)}.vp-sl{display:flex;align-items:center;gap:8px;min-height:36px}.vp-sl input{width:130px}' +
    '.vp-box,.vp .st-conn{margin:var(--sl-space-2) 0 0}.vp-box{padding:12px 14px;border:1px solid var(--sl-accent-line);border-radius:var(--sl-radius-sm);background:var(--sl-accent-soft);font-size:14px;line-height:1.5}.vp-box ol{margin:6px 0 0;padding-left:20px}.vp-box a{color:var(--sl-accent-text);font-weight:600}' +
    '.vp-more{margin:0}.vp-more[open]{flex:1 1 100%}' +
    '#vp-chip{display:inline-flex;align-items:center;gap:6px;border-color:var(--sl-accent-line);color:var(--sl-accent-text);font-weight:600;white-space:nowrap}' +
    '@media (max-width:1100px){#vp-chip span{display:none}}');

  A.voicePlay = window.SLVoicePlay = {
    mount: mount, paint: paint, turn: turn, dark: dark,
    // js/vocal.js: the input opened (its graph {ctx, chan, sink}), or is closing
    plug: function (x) { g = x; listen(); },
    unplug: function () { silence(); deaf(); g = null; },
    stopped: function () { if (on !== 'off') { on = 'off'; A.audioIn.behind('vocal', false); } blocks = []; chipPaint(); },
    get on() { return on !== 'off'; },
    get what() { return on; },
    get to() { return to(); },
    // the notes played, as sung (the picture on the Voice page): [{t, end (null: sounding), midi, n, name (of its chord)}]
    // in the input's time
    blocks: function () { return blocks; },
    get held() { return Object.keys(held).map(Number); },
    get sounding() { return sounding(); },
    hear: hear      // suites: events in place of a voice
  };
})();
