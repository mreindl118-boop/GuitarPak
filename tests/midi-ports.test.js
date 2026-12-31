// The MIDI service's ports and outputs (js/midi.js): which input is heard, what
// one chosen output gets and what it never gets (Scale Lock, the cleanup of
// held notes, LUMI Display off). Node VM + EventTarget ports only: these checks
// never request browser permissions or use hardware.
const fs = require('fs'), path = require('path'), vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, '../js/midi.js'), 'utf8');
const theorySource = fs.readFileSync(path.join(__dirname, '../js/theory.js'), 'utf8');
let checks = 0;
function ok(value, message) { if (!value) throw new Error(message); checks++; console.log('  PASS', message); }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

class MidiPort extends EventTarget {
  constructor(id, name) {
    super(); this.id = id; this.name = name; this.state = 'connected';
    this.onmidimessage = null; this.sent = []; this.fail = false;
  }
  receive(bytes) {
    const event = new Event('midimessage');
    Object.defineProperty(event, 'data', { value: new Uint8Array(bytes) });
    if (typeof this.onmidimessage === 'function') this.onmidimessage(event);
    this.dispatchEvent(event);
  }
  send(bytes) { if (this.fail) throw new Error('port unavailable'); this.sent.push(Array.from(bytes)); }
}

function harness(options = {}) {
  const values = Object.assign({ 'lights.on': false, 'lights.v1': true, 'midi.allIn.v1': true }, options.seed);
  const events = [], bus = {}, posts = [], requests = [], timers = new Set();
  const input1 = new MidiPort('in1', 'Yamaha MODX'), input2 = new MidiPort('in2', 'LUMI Keys BLOCK');
  const output1 = new MidiPort('out1', 'Yamaha MODX'), output2 = new MidiPort('out2', 'LUMI Keys BLOCK');
  const gone = new MidiPort('gone', 'Disconnected'); gone.state = 'disconnected';
  const access = { inputs: new Map([['in1', input1], ['in2', input2], ['gone', gone]]),
    outputs: new Map([['out1', output1], ['out2', output2], ['gone', gone]]), sysexEnabled: !options.fallback };
  let helpLevel = 4;
  const App = {
    store: { get: (key, def) => values[key] === undefined ? def : values[key], set: (key, value) => { values[key] = value; } },
    on: (name, fn) => { (bus[name] || (bus[name] = [])).push(fn); },
    emit: (name, data) => { events.push({ name, data }); for (const fn of bus[name] || []) fn(data); },
    help: { level: () => helpLevel }, colors: {
      forNote: n => window.SLNotePalette.sample(n, values['fb.root'] || 0, 'interval', ['#ffab47','#e8d44d','#7ad97a','#4cc9b0','#6ea8fe','#b48ef0','#ff85b3'], []).color
    },
    scaleLock: { on: false, allows: () => true,
      contains: n => [0, 2, 4, 5, 7, 9, 11].includes(((n - (values['fb.root'] || 0)) % 12 + 12) % 12) }
  };
  const navigator = options.unsupported ? {} : { requestMIDIAccess: request => {
    requests.push(request);
    return options.fallback && request && request.sysex ? Promise.reject(new Error('SysEx declined')) : Promise.resolve(access);
  } };
  const window = {};
  if (options.native) window.SoundLabMidi = { post: text => posts.push(JSON.parse(text)) };
  const sandbox = { App, window, navigator, console,
    setTimeout: (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; },
    clearTimeout: t => { clearTimeout(t); timers.delete(t); },
    setInterval: (fn, ms) => { const t = setInterval(fn, ms); timers.add(t); return t; },
    clearInterval: t => { clearInterval(t); timers.delete(t); }
  };
  vm.createContext(sandbox); vm.runInContext(theorySource, sandbox);
  sandbox.Theory = window.Theory; vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/note-palette.js'), 'utf8'), sandbox); vm.runInContext(source, sandbox);
  return { midi: App.midi, App, window, values, events, posts, requests, access, input1, input2, output1, output2, gone,
    setHelp: n => { helpLevel = n; App.emit('help:level', n); },
    close: () => { for (const t of timers) { clearTimeout(t); clearInterval(t); } timers.clear(); } };
}

// LUMI Display switched on by hand, as the switch in the key menu does it: it
// pins the LUMI that is the selected output as the display (lights.outputId).
function configureDisplay(h) {
  h.midi.setDisplayEnabled(true);
}

(async function () {
  const contexts = [];
  function create(options) { const h = harness(options); contexts.push(h); return h; }
  try {
    console.log('# Web MIDI without SysEx, the chosen input and input fingerprints');
    const unavailable = create({ unsupported: true });
    ok(!unavailable.midi.send([0xf8]) && !unavailable.midi.sendTo('out1', [0xf8]) && unavailable.midi.bindMusicalOutput('out1') === null &&
      unavailable.midi.bindMusicalOutput() === null && unavailable.output1.sent.length + unavailable.output2.sent.length === 0,
      'without Web MIDI nothing is sent and no output can be bound');
    const h = create({ fallback: true, seed: { 'midi.inputId': 'in1', 'midi.outputId': 'out1' } });
    ok(!h.midi.sendTo('out1', [0xf8]) && h.midi.bindMusicalOutput('out1') === null && h.output1.sent.length === 0,
      'no port can be reached before MIDI is switched on');
    await h.midi.enable();
    ok(h.requests.length === 2 && h.requests[0].sysex === true && h.requests[1] === undefined && !h.midi.sysexOk,
      'declined SysEx still permits ordinary Web MIDI');
    const mainHandler = h.input1.onmidimessage, selections = [h.midi.inputId, h.midi.outputId];
    h.events.length = 0; h.input2.receive([0x91, 61, 90]);
    ok(!h.events.some(e => ['midi:note', 'note:input', 'midi:raw'].includes(e.name)),
      'a keyboard that is not the chosen input cannot feed shared note or Thru events');
    ok(mainHandler === h.input1.onmidimessage && same(selections, [h.midi.inputId, h.midi.outputId]),
      'a message on another port leaves the shared handler and the selected ports intact');
    h.input1.receive([0x91, 60, 90]);
    ok(h.events.some(e => e.name === 'midi:note' && e.data.on && e.data.midi === 60 && e.data.portId === 'in1') && h.events.some(e => e.name === 'midi:raw'),
      'the chosen input is heard: its note and its raw message reach the app');
    h.midi.setInput('in2'); h.midi.setInputFilter(bytes => { bytes[1] = 72; return bytes; });
    h.events.length = 0; h.input2.receive([0x92, 62, 70]);
    ok(h.events.find(e => e.name === 'midi:note').data.midi === 72,
      'the shared input filter rewrites a note of the chosen input before the app hears it');
    const identityBefore = h.midi.inputFingerprint('in2'), allIdentityBefore = h.midi.inputFingerprint('all');
    h.access.onstatechange();
    ok(h.midi.inputFingerprint('in2') === identityBefore && h.midi.inputFingerprint('all') === allIdentityBefore, 'output-only inventory notifications preserve input object fingerprints');
    h.access.inputs.set('in2', new MidiPort('in2', 'Replacement LUMI'));
    ok(h.midi.inputFingerprint('in2') !== identityBefore && h.midi.inputFingerprint('all') !== allIdentityBefore, 'same-ID input object replacement changes exact and All-input fingerprints');

    console.log('# existing all-keyboard, scale-lock and app-sound behavior');
    const all = create(); await all.midi.enable();
    ok(all.midi.inputId === 'all' && all.midi.inputsHeard.length === 2, 'all connected keyboards remain the default shared input');
    all.midi.setAppSound(false); all.events.length = 0;
    all.input1.receive([0x91, 60, 100]); all.input2.receive([0x92, 64, 90]);
    const notes = all.events.filter(e => e.name === 'midi:note' && e.data.on).map(e => e.data);
    ok(notes.length === 2 && notes.every(d => d.mute === true) && notes.map(d => d.port).join('|') === 'Yamaha MODX|LUMI Keys BLOCK',
      'both shared inputs retain source names and app-sound mute tags');
    ok(notes.map(d => d.portId).join('|') === 'in1|in2', 'shared notes identify each exact input ID alongside its display name');
    all.App.scaleLock.on = true; all.events.length = 0; all.input1.receive([0x90, 61, 100]);
    const blockedInput = all.events.find(e => e.name === 'midi:note' && e.data.on);
    ok(blockedInput && blockedInput.data.midi === 61 && blockedInput.data.blocked === true && blockedInput.data.mute === true,
      'shared graders see the exact forbidden note while blocked/mute tags suppress its sound');
    ok(all.events.find(e => e.name === 'midi:raw').data.portId === 'in1', 'raw shared input reports its exact source ID');

    console.log('# one chosen output: an id never falls back to another port');
    h.output2.name = 'Other synth'; // this exercises musical routing, not the separately gated display
    h.events.length = 0; h.output1.sent.length = h.output2.sent.length = 0;
    const saved = [h.values['midi.inputId'], h.values['midi.outputId']];
    ok(h.midi.sendTo('out2', new Uint8Array([0x90, 60, 80])) && h.output1.sent.length === 0 && same(h.output2.sent, [[0x90, 60, 80]]),
      'a send to a port id reaches only that output');
    ok(same(saved, [h.values['midi.inputId'], h.values['midi.outputId']]) && h.events.length === 1 && h.events[0].name === 'midi:out' && h.events[0].data.portId === 'out2',
      'a successful send to a port id emits the monitor event without persistence or note events');
    const count = h.output1.sent.length + h.output2.sent.length;
    ok(!h.midi.sendTo('missing', [0x90, 60, 80]) && !h.midi.sendTo('gone', [0xf8]) && h.output1.sent.length + h.output2.sent.length === count,
      'missing and disconnected output ids never fall back');
    h.output2.fail = true;
    ok(!h.midi.sendTo('out2', [0xf8]) && h.events.length === 1, 'a failed send does not emit a successful monitor event');
    h.output2.fail = false;
    ok(h.midi.sendTo('', [0xf8]) && h.midi.sendTo(null, [0xfa]) && same(h.output1.sent, [[0xf8], [0xfa]]) && h.output2.sent.length === 1,
      'no id means the selected output, as the Hub with no output of its own expects');
    const n = create({ native: true }); await n.midi.enable();
    n.window.__glMIDI.onports({ inputs: [{ id: 1, name: 'MODX' }], outputs: [{ id: 2, name: 'LUMI' }] });
    const before = n.posts.length;
    ok(n.midi.send([0xf8]) && n.posts.length === before + 1, 'the native selected-output service remains available');
    ok(n.midi.sendTo(2, [0xfa]) && n.posts.length === before + 2 && same(n.posts[n.posts.length - 1], { cmd: 'send', data: [0xfa] }),
      'the native bridge has one output: a send to an id goes through the selected one');

    console.log('# bound musical callbacks pin controllers and cleanup to the original route');
    const bound = create({ seed: { 'fb.root': 0, 'midi.outputId': 'out1' } }); bound.output2.name = 'Second synth'; await bound.midi.enable();
    const boundSend = bound.midi.bindMusicalOutput();
    ok(typeof boundSend === 'function' && boundSend([0xb4, 1, 90]), 'binding without an ID captures the current selected synth output');
    bound.output1.sent.length = bound.output2.sent.length = 0; bound.midi.setOutput('out2');
    ok(boundSend([0xb4, 1, 0]) && same(bound.output1.sent, [[0xb4, 1, 0]]) && bound.output2.sent.length === 0,
      'a later selected-output switch does not redirect a bound controller cleanup callback');
    const boundReplacement = new MidiPort('out1', bound.output1.name); bound.access.outputs.set('out1', boundReplacement);
    ok(!boundSend([0xb4, 1, 0]) && boundReplacement.sent.length === 0,
      'a bound callback rejects same-ID same-name replacement rather than sending old controller cleanup there');
    const boundExact = bound.midi.bindMusicalOutput('out2'); bound.output2.name = 'Renamed synth';
    ok(!boundExact([0xb4, 1, 0]) && bound.midi.bindMusicalOutput('missing') === null,
      'bound exact routes reject renamed objects and missing IDs without fallback');
    bound.output2.name = 'Second synth'; const gatedBound = bound.midi.bindMusicalOutput('out2'); bound.App.scaleLock.on = true;
    ok(!gatedBound([0x90, 61, 100]) && gatedBound([0x90, 60, 100]), 'bound musical callbacks obey the same scale lock as every public output');
    bound.output2.sent.length = 0; bound.midi.flushMusicalOutputs('bound-cleanup');
    ok(bound.output2.sent.some(b => same(b, [0x80, 60, 0])), 'bound notes participate in exact-output musical cleanup');

    console.log('# every public musical output obeys scale lock while note releases remain free');
    const gate = create({ seed: { 'fb.root': 0, 'fb.scale': 'major', 'midi.outputId': 'out1' } });
    await gate.midi.enable(); gate.App.scaleLock.on = true;
    const gateBound = gate.midi.bindMusicalOutput('out1'); gate.events.length = 0;
    const senders = [
      ['send', b => gate.midi.send(b)], ['sendTo', b => gate.midi.sendTo('out1', b)], ['a bound output', b => gateBound(b)]
    ];
    for (const [name, send] of senders) {
      gate.output1.sent.length = 0; gate.events.length = 0;
      ok(send([0x93, 61, 100]) === false && gate.output1.sent.length === 0 && !gate.events.some(e => e.name === 'midi:out'),
        name + ' blocks an out-of-scale NoteOn without a successful output event');
      ok(send([0x93, 60, 100]) && send([0x83, 60, 0]) && send([0x83, 61, 0]) && send([0x93, 61, 0]),
        name + ' permits in-scale MPE notes and all NoteOff/velocity-zero releases');
      ok(!send([0xe3, 0, 80]) && send([0xe3, 0, 64]), name + ' blocks non-center pitch bend under scale lock while allowing bend reset');
    }
    ok(gate.midi.send([0xb3, 64, 127]) && gate.midi.send([0xb3, 64, 0]), 'scale lock leaves sustain control available on the original channel');
    gate.output1.sent.length = 0; gate.events.length = 0;
    ok(gate.midi.send([0x90, 60, 100, 0x91, 61, 100]) && gate.midi.send([0x90, 60, 100, 61, 100]) &&
      same(gate.output1.sent, [[0x90, 60, 100], [0x90, 60, 100]]) && gate.events.filter(e => e.name === 'midi:out').every(e => same(e.data.bytes, [0x90, 60, 100])),
      'packed and running-status packets keep allowed notes while removing every forbidden pitch');
    gate.midi.flushMusicalOutputs('test-gate-cleanup');
    const bends = create({ seed: { 'midi.outputId': 'out1' } }); bends.output2.name = 'Second synth'; await bends.midi.enable();
    ok(bends.midi.send([0xe5, 0, 96]) && bends.midi.sendTo('out2', [0xe7, 0, 32]), 'unlocked pitch bends may reach separate exact synth outputs without held notes');
    bends.output1.sent.length = bends.output2.sent.length = 0; bends.midi.flushMusicalOutputs('bend-only');
    ok(same(bends.output1.sent, [[0xe5, 0, 64]]) && same(bends.output2.sent, [[0xe7, 0, 64]]),
      'bend-only musical cleanup centers the original channel on each exact output');

    console.log('# key lights on a LUMI are not music: no scale lock, no cleanup ledger');
    const visual = create({ seed: { 'fb.root': 0, 'fb.scale': 'major', 'midi.outputId': 'out2' } });
    await visual.midi.enable(); configureDisplay(visual); visual.App.scaleLock.on = true;
    ok(visual.values['lights.outputId'] === 'out2' && visual.output2.sent.some(b => b[0] === 0x90 && b[2] > 0),
      'LUMI Display On pins the selected LUMI as the display and lights the scale');
    visual.output2.sent.length = 0; visual.midi.flushMusicalOutputs('visual-only');
    ok(visual.output2.sent.length === 0, 'the musical ledger does not mistake key-light notes for audible notes');
    visual.midi.light(61, 80); visual.midi.dark(61);
    ok(same(visual.output2.sent, [[0x90, 61, 80], [0x80, 61, 0]]), 'private shared-keybed lighting bypasses the musical gate and still clears its note');
    // 3.0: lights go to a LUMI only. Another LED keyboard gets them only after its lights were
    // switched on for THAT keyboard (lights.other = its port name); a selected synth never does
    // ('midi.lumi' false = "my keyboard is not a LUMI": no LUMI is looked for by name either)
    const noLights = create({ seed: { 'fb.root': 0, 'fb.scale': 'major', 'midi.outputId': 'out1', 'lights.on': true, 'midi.lumi': false } });
    await noLights.midi.enable(); noLights.events.length = 0;
    noLights.midi.light(60, 80);
    ok(noLights.output1.sent.length === 0 && noLights.output2.sent.length === 0 && !noLights.events.some(e => e.name === 'midi:out'),
      'a selected output that is not a LUMI gets no light notes by itself (a synth would play them)');
    const byName = create({ seed: { 'fb.root': 0, 'fb.scale': 'major', 'midi.outputId': 'out1', 'lights.on': true } });
    await byName.midi.enable(); byName.output1.sent.length = byName.output2.sent.length = 0;
    byName.midi.light(61, 80);
    ok(byName.output1.sent.length === 0 && same(byName.output2.sent, [[0x90, 61, 80]]),
      'with a LUMI connected the lights go to it by its name, whatever output is selected');
    const synthVisual = create({ seed: { 'fb.root': 0, 'fb.scale': 'major', 'midi.outputId': 'out1', 'midi.lumi': false, 'lights.other': 'Yamaha MODX' } });
    await synthVisual.midi.enable(); synthVisual.App.scaleLock.on = true; synthVisual.events.length = 0;
    synthVisual.midi.light(61, 80);
    ok(synthVisual.output1.sent.length === 0 && !synthVisual.events.some(e => e.name === 'midi:out'),
      'generic lighting aimed at a sounding synth cannot bypass the scale lock');
    synthVisual.midi.light(60, 80); synthVisual.output1.sent.length = 0; synthVisual.midi.flushMusicalOutputs('synth-visual-cleanup');
    ok(synthVisual.output1.sent.some(b => same(b, [0x80, 60, 0])) && synthVisual.output1.sent.some(b => same(b, [0xb0, 64, 0])),
      'an allowed generic-light note on a synth belongs to the musical cleanup ledger');
    const mixedVisual = create({ seed: { 'fb.root': 0, 'midi.outputId': 'out1' } }); mixedVisual.output1.name = 'LUMI MODX';
    await mixedVisual.midi.enable(); mixedVisual.App.scaleLock.on = true; mixedVisual.output1.sent.length = 0;
    mixedVisual.midi.light(61, 80);
    ok(mixedVisual.output1.sent.length === 0, 'a mixed LUMI/synth device name does not qualify for the private visual exemption');

    console.log('# context and route changes release exact musical notes and sustain');
    for (const event of ['fb:set', 'fb:scale', 'scale:lock']) {
      const change = create({ seed: { 'fb.root': 0, 'fb.scale': 'major', 'midi.outputId': 'out1' } }); await change.midi.enable();
      change.output2.name = 'Second synth';
      change.App.scaleLock.on = true;
      change.midi.send([0x91, 60, 100]); change.midi.send([0xb1, 64, 127]); change.midi.sendTo('out2', [0x95, 67, 100]);
      change.output1.sent.length = change.output2.sent.length = 0;
      change.values['fb.root'] = 2; if (event === 'scale:lock') change.App.scaleLock.on = true;
      change.App.emit(event, { root: 2, scale: 'major', on: true });
      ok(change.output1.sent.some(b => same(b, [0x81, 60, 0])) && change.output1.sent.some(b => same(b, [0xb1, 64, 0])) &&
        change.output2.sent.some(b => same(b, [0x85, 67, 0])) && change.output2.sent.some(b => same(b, [0xb5, 64, 0])),
        event + ' flushes every used exact output and original MPE channel');
      ok(change.midi.send([0x81, 60, 0]) && change.midi.send([0x91, 60, 0]), event + ' still permits later physical releases after the ledger flush');
    }
    const toggled = create({ seed: { 'fb.root': 0, 'fb.scale': 'major', 'midi.outputId': 'out1' } }); await toggled.midi.enable();
    toggled.midi.send([0x96, 61, 100]); toggled.output1.sent.length = 0;
    toggled.values['fb.root'] = 2; toggled.App.emit('fb:set', { root: 2, scale: 'major' });
    ok(toggled.output1.sent.length === 0, 'ordinary key changes keep musical output sounding while scale lock remains off');
    toggled.App.scaleLock.on = true; toggled.App.emit('scale:lock', { on: true });
    ok(toggled.output1.sent.some(b => same(b, [0x86, 61, 0])) && toggled.output1.sent.some(b => same(b, [0xb6, 64, 0])),
      'enabling scale lock releases a previously sounding chromatic note and its original-channel sustain');
    const toggledCount = toggled.output1.sent.length; toggled.App.emit('fb:set', { root: 2, scale: 'major' }); toggled.App.emit('scale:lock', { on: true });
    ok(toggled.output1.sent.length === toggledCount, 'duplicate notifications for the same lock/key boundary do not repeat musical cleanup');
    const ledger = create({ seed: { 'midi.outputId': 'out1' } }); ledger.output2.name = 'Second synth'; await ledger.midi.enable();
    const unusedOutput = new MidiPort('unused', 'Unused synth'); ledger.access.outputs.set('unused', unusedOutput);
    ledger.midi.send([0x93, 60, 100]); ledger.midi.send([0xb3, 64, 127]); ledger.midi.sendTo('out2', [0x97, 64, 90]);
    ledger.output1.sent.length = ledger.output2.sent.length = 0; ledger.midi.flushMusicalOutputs('explicit');
    ok(ledger.output1.sent.some(b => same(b, [0x83, 60, 0])) && ledger.output1.sent.some(b => same(b, [0xb3, 64, 0])) &&
      ledger.output2.sent.some(b => same(b, [0x87, 64, 0])) && ledger.output2.sent.some(b => same(b, [0xb7, 64, 0])) && unusedOutput.sent.length === 0,
      'explicit flush releases tracked notes and sustain only on previously used outputs/channels');
    ok([...ledger.output1.sent, ...ledger.output2.sent].every(b => b[0] < 0xf0 && ((b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0xb0 && b[1] === 64 && b[2] === 0))),
      'musical flush sends no panic, program, SysEx, unrelated notes or unrelated controllers');
    const once = ledger.output1.sent.length + ledger.output2.sent.length; ledger.midi.flushMusicalOutputs('again');
    ok(ledger.output1.sent.length + ledger.output2.sent.length === once, 'a completed musical flush is idempotent');
    ledger.midi.send([0x92, 62, 100]); ledger.output1.sent.length = ledger.output2.sent.length = 0;
    ledger.midi.setOutput('out2');
    ok(ledger.output1.sent.some(b => same(b, [0x82, 62, 0])) && !ledger.output2.sent.some(b => b[0] < 0xf0),
      'selected output changes release the previous route before adopting the next output');
    ledger.midi.sendTo('out1', [0x94, 64, 100]); const ledgerReplacement = new MidiPort('out1', ledger.output1.name);
    ledger.access.outputs.set('out1', ledgerReplacement); ledger.midi.flushMusicalOutputs('replacement');
    ok(ledgerReplacement.sent.length === 0, 'musical cleanup never transfers old held notes to a same-ID same-name replacement');

    console.log('# native musical flush uses the original selected bridge route');
    const nativeGate = create({ native: true, seed: { 'fb.root': 0 } }); await nativeGate.midi.enable();
    nativeGate.window.__glMIDI.onports({ inputs: [{ id: 1, name: 'MODX' }], outputs: [{ id: 2, name: 'MODX' }, { id: 3, name: 'Other synth' }] });
    nativeGate.App.scaleLock.on = true; nativeGate.posts.length = 0;
    ok(nativeGate.midi.send([0x91, 61, 100]) === false && nativeGate.posts.length === 0, 'native selected-output NoteOn obeys the same central scale gate');
    nativeGate.midi.send([0x92, 60, 100]); nativeGate.midi.send([0xb2, 64, 127]); nativeGate.posts.length = 0;
    nativeGate.midi.setOutput(3);
    const switchedAt = nativeGate.posts.findIndex(p => p.cmd === 'setOutput' && p.id === 3);
    ok(switchedAt >= 0 && nativeGate.posts.slice(0, switchedAt).some(p => p.cmd === 'send' && same(p.data, [0x82, 60, 0])) &&
      nativeGate.posts.slice(0, switchedAt).some(p => p.cmd === 'send' && same(p.data, [0xb2, 64, 0])),
      'native route switch sends tracked note and sustain release before selecting a new device ID');
    nativeGate.posts.length = 0; nativeGate.App.scaleLock.on = false; nativeGate.midi.light(60, 80);
    ok(nativeGate.posts.length === 0, 'native: an output that is not a LUMI gets no lights until they are switched on for that keyboard');
    nativeGate.App.scaleLock.on = true; nativeGate.values['lights.other'] = 'Other synth';     // what the Lights sheet's On stores
    nativeGate.midi.light(61, 80);
    ok(nativeGate.posts.length === 0, 'native generic synth lighting also obeys the central scale lock');
    nativeGate.midi.light(60, 80); nativeGate.posts.length = 0; nativeGate.midi.flushMusicalOutputs('native-generic-light');
    ok(nativeGate.posts.some(p => p.cmd === 'send' && same(p.data, [0x80, 60, 0])),
      'native generic synth lighting participates in musical note cleanup');

    console.log('# persistent master LUMI Display owns all visual output independently of sound');
    const master = create({ seed: { 'lights.on': true, 'fb.root': 0, 'fb.scale': 'major', 'midi.outputId': 'out2' } });
    await master.midi.enable(); configureDisplay(master);
    const enabledState = master.midi.displayState;
    ok(master.midi.displayEnabled === true && enabledState.enabled && enabledState.configured && enabledState.connected && enabledState.outputId === 'out2',
      'master display status identifies the explicitly configured connected LUMI');
    const otherLumi = new MidiPort('other-lumi', 'Other LUMI Keys BLOCK'); master.access.outputs.set('other-lumi', otherLumi);
    master.access.onstatechange(); master.midi.repaint(); master.midi.guide(60, null); master.midi.guide(null, null);
    ok(otherLumi.sent.length === 0 && master.midi.displayState.outputId === 'out2',
      'a second known LUMI gets no key lights while another one is the configured display');
    master.setHelp(0); master.output2.sent.length = 0; master.midi.repaint();
    ok(master.output2.sent.some(b => b[0] === 0x90), 'explicit display On keeps the base scale visible at every Help level');
    function replayLights(messages) { const lit = {}; messages.forEach(b => { if ((b[0] & 0xf0) === 0x90 && b[2] > 0) lit[b[1]] = b[2]; else if ((b[0] & 0xf0) === 0x80 || ((b[0] & 0xf0) === 0x90 && b[2] === 0)) delete lit[b[1]]; }); return lit; }
    master.midi.setDisplay(false); master.midi.guide(62, 64);
    const helpZeroGuide = Object.keys(replayLights(master.output2.sent)).map(Number).sort((a, b) => a - b);
    ok(same(helpZeroGuide, [62, 64]), 'explicit master On shows only now/next targets at Help0 even with guide-color style Off');
    master.midi.setDisplayEnabled(false); master.output2.sent.length = 0; master.midi.setDisplayEnabled(true);
    const resumedGuide = Object.keys(replayLights(master.output2.sent)).map(Number).sort((a, b) => a - b);
    ok(same(resumedGuide, [62, 64]), 'master Off then On resumes the stored current guide without restoring the full scale');
    master.midi.guide(60, null);
    const sound = master.midi.bindMusicalOutput('out1');
    ok(typeof sound === 'function' && sound([0x92, 64, 100]) && same(Object.keys(replayLights(master.output2.sent)).map(Number), [60]),
      'the key lights and a bound synth route hold separate exact outputs');
    master.output1.sent.length = master.output2.sent.length = 0; master.midi.setDisplayEnabled(false);
    ok(master.midi.displayEnabled === false && master.values['lights.displayEnabled'] === false && master.midi.displayState.enabled === false &&
      master.output2.sent.some(b => same(b, [0x80, 60, 0])) && master.output1.sent.length === 0,
      'master Off persists, releases display notes, and leaves the sound route untouched');
    master.output2.sent.length = 0;
    master.midi.repaint(); master.midi.guide(62, 64); master.midi.light(61, 80); master.App.emit('colors');
    ok(!master.output2.sent.some(b => (b[0] & 0xf0) === 0x90 && b[2] > 0),
      'master Off blocks every later LUMI NoteOn from guides, repaint and pad-style light calls');
    ok(!master.midi.sendTo('out2', [0x90, 60, 80]) && !master.output2.sent.some(b => (b[0] & 0xf0) === 0x90 && b[2] > 0),
      'public musical labels cannot bypass master Off to send a known-LUMI NoteOn');
    ok(sound([0x92, 65, 90]) && master.output1.sent.some(b => same(b, [0x92, 65, 90])),
      'the bound synth route keeps sending sound while LUMI Display is Off');
    sound([0x82, 64, 0]); sound([0x82, 65, 0]);
    master.midi.guide(null, null);
    const noDevice = create({ unsupported: true });
    noDevice.midi.setDisplayEnabled(true);
    const absent = noDevice.midi.displayState;
    ok(!absent.connected && !absent.configured && typeof absent.reason === 'string' && absent.reason.length > 0 && noDevice.requests.length === 0 && noDevice.output1.sent.length === 0 && noDevice.output2.sent.length === 0,
      'enabling without a configured connected device reports the reason and never requests MIDI permission or sends');
    const legacyDisplay = create({ seed: { 'lights.on': true, 'fb.root': 0, 'fb.scale': 'major', 'midi.outputId': 'out2' } });
    await legacyDisplay.midi.enable(); legacyDisplay.setHelp(0); legacyDisplay.output2.sent.length = 0; legacyDisplay.midi.repaint();
    ok(legacyDisplay.midi.displayEnabled && legacyDisplay.values['lights.displayEnabled'] === undefined && !legacyDisplay.output2.sent.some(b => (b[0] & 0xf0) === 0x90 && b[2] > 0),
      'without an explicit master preference the legacy display keeps its Help-level behavior');
    console.log('ALL PASS (' + checks + ' checks)');
  } finally { contexts.forEach(h => h.close()); }
})().catch(error => { console.error('FAIL', error.stack); process.exitCode = 1; });
