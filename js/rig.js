/* soundLAB RIG (3.0) - the ONE wiring between the keyboards and the gear.
 * App.rig, loaded right after js/midi.js; the "My gear" sheet (the cable icon
 * in the top bar, sheet 'rig', prefix rig-).
 *
 * Why (the owner, 2026-12-31: "theres some sort of block between soundlab and
 * soundlab gear where i lose control of the mod via lumi keys", "iron out all
 * the double tap overload midi mess mixed wires ... first", "all things should
 * feel seamless and linked not a tangle of wires"). Until 3.0 each of these was
 * decided in another place, by another rule:
 *   - the LUMI reached the synth only on three pages (js/midihub.js);
 *   - the synth was known by its USB port NAME only: through a MIDI box (his
 *     MODX is on "MIDIOUT3 (U6MIDI Pro)", its answers on "MIDIIN2 (U6MIDI
 *     Pro)") nothing knew it was a MODX: one channel instead of every keyboard
 *     Part, no MODX view, its own keys doubled by soundLAB's piano;
 *   - key lights went to whatever output was selected (a synth played them);
 *   - three pages muted soundLAB's piano by themselves, two windows both drove
 *     the gear.
 * Now ONE module answers, for every page:
 *
 *   WHO DRIVES THE GEAR  one window at a time (Web Lock 'soundlab-rig'). The
 *       window that is used takes it (a tap or key in a window that is not
 *       driving); the other one sends no lights, passes no keys on and keeps
 *       its piano quiet for MIDI keys. owner / take().
 *   WHAT THE LUMI PLAYS  keys() 'app' | 'synth' | 'both' (store rig.keys; the
 *       old midihub.lumiPlays / midihub.hear give the first value). 'synth' =
 *       the LUMI plays the synth on EVERY page and soundLAB stays quiet for
 *       it; only while a synth output is there that soundLAB may trust
 *       (keysToSynth()), else the LUMI plays soundLAB: never a silent LUMI.
 *   WHICH KEYS soundLAB SOUNDS  quiet(portName): midi.js asks before it lets
 *       its own piano sound for a MIDI key.
 *   ONE KEY, ONE SOUND  taken(portName): the page on screen plays this
 *       keyboard's keys itself (the drum pads; the Beat Pad's LUMI keys):
 *       no piano, and a LUMI's keys do not go on to the synth there. A page
 *       says so with ownsKeys (js/app.js, module contract).
 *   WHICH PORT IS WHAT  the synth is asked for its name (a Universal Identity
 *       Request in both of its forms, F0 7E 00 06 01 F7 and F0 7E 7F 06 01 F7:
 *       a MODX answers the first one only, see REQS; to the Hub's output, and
 *       to every plain output only while none was picked by hand, or on Find
 *       my gear). Never while a whole sound is on its way (busy()): the synth
 *       would answer too late, and the answer would count for another port.
 *       The output
 *       it was sent to and the input the answer came in on are a PAIR, kept
 *       by port name (store rig.found). found(out), synthIn(inName),
 *       synthOut(), ownKeys(inName, outName), deaf(outName).
 *   IS THE SYNTH ON  a synth that has answered once is asked again while the
 *       LUMI is played (at most every 15 s; any message from its own input
 *       counts as an answer too). Two questions without an answer (one, when
 *       it has not answered since soundLAB opened) = it is off: off(out).
 *       The LUMI then plays soundLAB until it answers again (asked every 20 s
 *       while keys are played, and when My gear opens). alive(out).
 *
 * Never asked: a LUMI / ROLI port, a Helix / Line 6 port (the Helix page has
 * its own allow-list), Windows' Wavetable synth, virtual and loop ports.
 * Bus: 'rig' (status()) on every change. Nothing is sent before MIDI was
 * connected by the user, and nothing but the identity request is ever sent
 * from here.
 */
(function () {
  'use strict';

  var S = App.store;
  function M() { return App.midi; }
  function H() { return window.SLMidiHub && SLMidiHub.api ? SLMidiHub.api : null; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function isLumi(n) { return /lumi/i.test(n || '') && !/modx|montage|helix|stadium|seaboard|lightpad|virtual|loopback|loopmidi|thru|through/i.test(n || ''); }
  // ports that are never asked who they are
  var SKIP_RE = /lumi|roli|seaboard|lightpad|helix|stadium|line\s?6|wavetable|microsoft|virtual|loopback|loopmidi|loopbe|\biac\b|thru|through/i;
  function skip(n) { var m = M(); return SKIP_RE.test(n) || !!(m && m.isLoop && m.isLoop(n)); }      // (a loop port, whatever its name: FL Studio's cable)
  // a port name that says what the device is (anything else is "a plain port": a MIDI box, a cable)
  var NAMED_RE = /modx|montage|motif|yamaha|roland|korg|nord|kronos|nautilus|fantom|juno|jupiter|moog|sequential|prophet|arturia|novation|launchkey|waldorf|elektron|kawai|casio|kurzweil|synth|piano|lumi|roli|helix|stadium|wavetable|microsoft/i;

  var shownOut = '';           // the output the last 'rig' named
  function emit() { var st = status(); shownOut = st.synth.out; App.emit('rig', st); paintChip(); if (sheetOpen) paint(); }

  // ---------------------------------------------------------------- one window drives the gear
  var LOCK = 'soundlab-rig';
  var owner = null;            // null = not known yet (asked at load), true, false
  var gen = 0, waitCtl = null, stolen = false, takeAt = 0;
  function setOwner(on) {
    on = !!on;
    if (owner === on) return;
    var m = M();
    if (owner === true && !on && m && m.handover) { try { m.handover('Another soundLAB window took the gear.'); } catch (e) { /* ok */ } }
    owner = on;
    emit();
    if (on && m && m.repaint) {
      // after a take-over the other window first lets go of the LUMI (its light program ends)
      if (stolen) { stolen = false; setTimeout(function () { try { m.repaint(); } catch (e) { /* ok */ } autoProbe(); }, 700); }
      else { try { m.repaint(); } catch (e) { /* ok */ } autoProbe(); }
    }
  }
  function ask(opts) {
    var L = navigator.locks, my = ++gen;
    if (waitCtl) { try { waitCtl.abort(); } catch (e) { /* ok */ } waitCtl = null; }
    if (!L || !L.request) { setOwner(true); return; }
    if (!opts.steal && !opts.ifAvailable && window.AbortController) { waitCtl = new AbortController(); opts.signal = waitCtl.signal; }
    try {
      L.request(LOCK, opts, function (lock) {
        if (my !== gen) return undefined;                 // an older ask: let it go at once
        if (!lock) { setOwner(false); ask({}); return undefined; }   // another window has it: wait in line
        waitCtl = null;
        setOwner(true);
        return new Promise(function () { /* held until this page goes away, or another window takes it */ });
      }).then(null, function (err) {
        if (my !== gen) return;
        // a held lock that another window takes ends with an AbortError; anything else is
        // the browser refusing the lock: carry on alone
        if (owner === true && err && err.name === 'AbortError') { setOwner(false); ask({}); }
        else if (owner !== true) setOwner(true);
      });
    } catch (e) { if (owner !== true) setOwner(true); }
  }
  function take() {
    if (owner === true) return true;
    stolen = true; takeAt = Date.now();
    ask({ steal: true });
    return false;
  }
  // the window you use is the one that drives the gear
  function used() { if (owner === false && !document.hidden && Date.now() - takeAt > 1500) take(); }
  document.addEventListener('pointerdown', used, true);
  document.addEventListener('keydown', used, true);
  if (window.SL_ARTIFACT) owner = true;
  else {
    ask({ ifAvailable: true });
    // no answer yet (a slow start, or a browser that never answers the lock): carry on. A
    // late answer still counts: "another window has it" makes this one stand back
    setTimeout(function () { if (owner === null) setOwner(true); }, 1500);
  }

  // ---------------------------------------------------------------- what the LUMI plays
  function keys() {
    var v = S.get('rig.keys', null);
    if (v === 'app' || v === 'synth' || v === 'both') return v;
    if (S.get('midihub.lumiPlays', true) === false) return 'app';
    return S.get('midihub.hear', false) === true ? 'both' : 'synth';
  }
  function setKeys(v) {
    v = v === 'app' || v === 'both' ? v : 'synth';
    var was = keys();
    if (v === was && S.get('rig.keys', null) === v) return v;
    var h = H();
    // keys still sounding on the synth are let go when it stops getting them
    if (v === 'app' && was !== 'app' && h && h.flush) h.flush('The LUMI plays soundLAB now');
    S.set('rig.keys', v);
    S.set('midihub.lumiPlays', v !== 'app');             // the setting older versions read
    App.emit('midihub:lumiplays', { on: v !== 'app' });
    emit();
    return v;
  }
  function outInfo() { var h = H(); return h && h.outInfo ? h.outInfo() : { id: null, name: '', none: true, trusted: false, picked: false, shared: false }; }
  // the LUMI's keys go to the synth right now
  function keysToSynth() {
    if (owner !== true || keys() === 'app') return false;
    var o = outInfo();
    return !o.none && !!o.trusted && !isLumi(o.name);
  }
  // the page on screen plays this keyboard's keys itself: they are no piano keys, and not the synth's (ONE KEY, ONE SOUND)
  function taken(name) {
    var m = App.moduleOf ? App.moduleOf(App.active) : null, own = m && m.ownsKeys;
    if (typeof own !== 'function') return !!own;
    try { return !!own(name || ''); } catch (e) { return false; }
  }
  // soundLAB's own sound stays quiet for a MIDI key from this port
  function quiet(name) {
    if (owner === false) return true;                    // the other window sounds it
    if (isLumi(name)) return keys() === 'synth' && keysToSynth();
    var h = H();
    if (keys() === 'both' || !h || !h.forwards || !h.forwards(name)) return false;
    return !!outInfo().trusted;                          // Thru passes this keyboard on to a synth that is there
  }

  // ---------------------------------------------------------------- which port is what
  var MAKERS = { 0x43: 'Yamaha', 0x41: 'Roland', 0x42: 'Korg', 0x40: 'Kawai', 0x44: 'Casio', 0x47: 'Akai', 0x04: 'Moog', 0x01: 'Sequential', 0x33: 'Nord', 0x07: 'Kurzweil', 0x3E: 'Waldorf' };
  var MAKERS3 = { '0,32,41': 'Novation', '0,32,107': 'Arturia', '0,1,12': 'Line 6', '0,33,16': 'ROLI', '0,32,50': 'Behringer', '0,32,60': 'Elektron' };
  // Yamaha family 00 41 = MONTAGE / MODX (docs/MODX-MIDI-REFERENCE.md); the member byte names the model
  var YAMAHA_41 = { 0x4E: 'MONTAGE 6', 0x4F: 'MONTAGE 7', 0x50: 'MONTAGE 8', 0x56: 'MODX6', 0x57: 'MODX7', 0x58: 'MODX8', 0x68: 'MODX6+', 0x69: 'MODX7+', 0x6A: 'MODX8+' };
  function identity(b) {
    if (!b || b.length < 10 || b[0] !== 0xF0 || b[1] !== 0x7E || b[3] !== 0x06 || b[4] !== 0x02) return null;
    var ext = b[5] === 0, i = ext ? 8 : 6;
    var maker = ext ? MAKERS3[[b[5], b[6], b[7]].join(',')] : MAKERS[b[5]];
    var o = { maker: maker || '', kind: 'device', label: maker ? maker + ' device' : 'MIDI device' };
    if (!ext && b[5] === 0x43 && b[i] === 0x00 && b[i + 1] === 0x41) { o.kind = 'modx'; o.label = YAMAHA_41[b[i + 2]] || 'MODX / MONTAGE'; }
    return o;
  }
  var foundRaw, foundObj = {}, inOf = Object.create(null);
  function foundAll() {
    var raw = null, f = null;
    try { raw = localStorage.getItem('guitarlab.rig.found'); } catch (e) { raw = null; }
    if (raw === foundRaw) return foundObj;
    foundRaw = raw;
    try { f = raw ? JSON.parse(raw) : null; } catch (e2) { f = null; }
    foundObj = f && typeof f === 'object' && !Array.isArray(f) ? f : {};
    inOf = Object.create(null);                          // input name -> the output it is paired with
    for (var k in foundObj) if (foundObj[k] && foundObj[k].in) inOf[foundObj[k].in] = k;
    return foundObj;
  }
  foundAll();
  function found(outName) { var r = outName ? foundAll()[outName] : null; return r && typeof r === 'object' ? r : null; }
  function learn(outName, inName, id) {
    var all = JSON.parse(JSON.stringify(foundAll())), prev = all[outName];
    // one input = one device: an older pair of this input with another output goes
    Object.keys(all).forEach(function (k) { if (k !== outName && all[k] && all[k].in === inName) delete all[k]; });
    all[outName] = { in: inName, label: id.label, kind: id.kind, maker: id.maker, t: Date.now() };
    var names = Object.keys(all);
    if (names.length > 16) names.sort(function (a, b) { return (all[a].t || 0) - (all[b].t || 0); }).slice(0, names.length - 16).forEach(function (k) { delete all[k]; });
    S.set('rig.found', all);
    return !prev || prev.in !== inName || prev.label !== id.label || prev.kind !== id.kind;
  }
  function outputs() { var m = M(); return m && m.ready ? m.outputs : []; }
  // this input is a synth's own keys (it makes its own sound)
  function synthIn(inName) {
    if (!inName) return false;
    var all = foundAll();
    for (var k in all) if (all[k] && all[k].in === inName && all[k].kind === 'modx') return true;
    return false;
  }
  // A connected output that answered as a synth. Of several: one that answers NOW before one
  // that is switched off; of the ports of ONE instrument (a MODX on USB shows three, named
  // alike but for the number) its port 1, the one that plays; of its two cables (a MODX uses
  // its USB port OR its MIDI jacks, UTILITY > Settings > MIDI I/O) the one it speaks on now
  // (it says something four times a second); else the newest answer.
  var PORT1_RE = /(-|port\s*)1\b|\s1$/i, SPEAKS = 3000;
  function okAt(name) { return live[name] ? live[name].ok : 0; }
  function family(name) { return String(name || '').replace(/\d+/g, '#'); }
  function better(p, r, q, s) {
    var a = !off(p.name), b = !off(q.name);
    if (a !== b) return a;
    if (r.label === s.label) {
      if (family(p.name) !== family(q.name)) { if (Math.abs(okAt(p.name) - okAt(q.name)) > SPEAKS) return okAt(p.name) > okAt(q.name); }
      else {
        var one = PORT1_RE.test(p.name), two = PORT1_RE.test(q.name);
        if (one !== two) return one;
      }
    }
    return (r.t || 0) > (s.t || 0);
  }
  function synthOut() {
    var all = foundAll(), best = null;
    outputs().forEach(function (p) {
      var r = all[p.name];
      if (r && r.kind === 'modx' && (!best || better(p, r, best, all[best.name]))) best = p;
    });
    return best ? { id: best.id, name: best.name } : null;
  }
  // The instrument on this output answers on ANOTHER one now: the port that was picked by hand
  // is there and dead, because the MODX was set to its other cable. soundLAB follows it.
  function isModxPort(name) { var r = found(name); return r ? r.kind === 'modx' : /modx|montage/i.test(name || ''); }
  function movedTo(outName) {
    if (!outName || !isModxPort(outName)) return null;
    var s = synthOut();
    if (!s || s.name === outName || !okAt(s.name) || !alive(s.name)) return null;
    return !alive(outName) || okAt(s.name) - okAt(outName) > SPEAKS ? s : null;
  }
  // inName is the keyboard of the very instrument outName plays
  function ownKeys(inName, outName) {
    if (!inName || !outName) return false;
    var r = found(outName);
    if (r && r.in === inName) return true;
    var m = M();
    return inName === outName && !!(m && m.selfSounding && m.selfSounding(inName));
  }
  function plainPort(name) { return !!name && !NAMED_RE.test(name); }

  // THE QUESTION, IN BOTH OF ITS FORMS (3.0.1). A MODX answers only the first: device number
  // 0, the form in its own Data List. Measured on the owner's MODX8+ (2026-12-31): 3 of 3
  // within 9 ms; the second, the general "every device" form that 3.0.0 asked alone: 0 of
  // 3. So 3.0.0 never knew his synth: the LUMI could go to the MODX's dead USB port, his
  // own keys were doubled, soundLAB's tempo stayed on hold. Other makers answer the second.
  var REQS = [[0xF0, 0x7E, 0x00, 0x06, 0x01, 0xF7], [0xF0, 0x7E, 0x7F, 0x06, 0x01, 0xF7]], WIN = 380, GAP = 40;
  var STALE = 15000, RETRY = 20000, AGAIN = 2000;
  var probing = null, lastKey = '', probeT = 0, nudges = 0, allAt = -1e9;
  // A WHOLE SOUND ON ITS WAY (a Yamaha bulk dump: soundLAB's own read, or one another program
  // asked for; about 10 s on a MIDI cable). In the middle of one the MODX answered after
  // 1.4 s (measured), long after WIN: such an answer would count as a miss, or worse, for
  // the port that is asked next. So a look waits until the dump is over.
  var QUIET = 400, BUSY_MAX = 25000, LATE = 700, bulkT = -1e9, lateT = 0, lateN = 0, woke = Object.create(null);
  function isBulk(b) { return b.length > 8 && b[1] === 0x43 && (b[2] & 0xF0) === 0 && b[3] === 0x7F; }
  function busy() { return now() - bulkT < QUIET; }
  // IS IT ON (this session only): output name -> {ask: when it was last asked, ok: when it
  // last answered (or its own input was heard), miss: questions since without an answer}
  var live = Object.create(null);
  function lv(name) { return live[name] || (live[name] = { ask: 0, ok: 0, miss: 0, open: false }); }
  function now() { return performance.now(); }
  // never asked = no reason to doubt. It answered since soundLAB opened: two misses in a
  // row say it is off (one late answer must not move the LUMI off the synth mid-song).
  // It never answered here: the one miss says so.
  function alive(outName) {
    var s = outName ? live[outName] : null;
    if (!s) return true;
    return s.ok ? s.miss < 2 : s.miss < 1;
  }
  // a device soundLAB knows, not answering now (switched off, unplugged behind a MIDI box)
  function off(outName) { return !!found(outName) && !alive(outName); }
  // asked and never answered, and never known: not a synth soundLAB can trust by itself
  function deaf(outName) { return !found(outName) && !alive(outName); }
  function heard(outName) {
    var s = lv(outName), was = alive(outName);
    s.ok = now(); s.miss = 0; s.open = false;
    return !was;
  }
  function canProbe() { var m = M(); return !!(owner === true && m && m.ready && m.platform === 'web' && m.sysexOk && !window.SL_ARTIFACT); }
  function probe(opts) {
    opts = opts || {};
    if (!canProbe()) return Promise.resolve(false);
    // one look at a time; Find my gear pressed during a small look in the background gets its full look after it
    if (probing) {
      if (opts.all && !probing.all) return probing.promise.then(function () { return probe(opts); });
      if (opts.loud && !probing.loud) { probing.loud = true; emit(); }
      return probing.promise;
    }
    var info = outInfo(), list = outputs().filter(function (p) { return !skip(p.name || ''); });
    var mine = function (p) { return !info.none && !info.shared && String(p.id) === String(info.id); }, rest = [];
    list.sort(function (a, b) { return (mine(b) ? 1 : 0) - (mine(a) ? 1 : 0); });
    var one = opts.only ? function (p) { return p.name === opts.only; } : !opts.all && info.picked && !info.none && !info.shared ? mine : null;
    // Picked by hand: only that one is asked. If it is a MODX's and stays silent, the others
    // are asked after it: the MODX may answer on its other cable (movedTo).
    if (one) {
      rest = list.filter(function (p) { return !one(p); }); list = list.filter(one);
      if (opts.only || !list.length || !isModxPort(list[0].name)) rest = [];
    }
    if (!list.length) return Promise.resolve(false);
    var run = probing = { list: list, i: -1, cur: null, timer: 0, changed: false, seen: {}, resolve: null, promise: null, all: !!opts.all, loud: !!opts.loud, dirty: false, redo: false, wait: 0, rest: rest, sure: {}, twice: false };
    run.promise = new Promise(function (res) { run.resolve = res; });
    if (run.loud) emit();                                  // "Looking…": only a look the user asked for shows
    step(run);
    return run.promise;
  }
  function step(run) {
    clearTimeout(run.timer);
    if (probing !== run) return;
    if (busy() && run.i + 1 < run.list.length) {            // (never for ever: a port that streams all the time is asked anyway)
      if (!run.wait) run.wait = now();
      if (now() - run.wait < BUSY_MAX) { run.timer = setTimeout(function () { step(run); }, 120); return; }
    }
    var p = run.list[++run.i];
    if (!p && run.rest.length && !alive(run.list[0].name)) { run.list = run.rest; run.rest = []; run.i = 0; p = run.list[0]; }
    if (!p) {
      probing = null;
      // a look in the background that found nothing new repaints nothing (no page is rebuilt under a finger)
      if (run.changed) changed(); else if (run.loud || run.dirty) emit();
      run.resolve(run.changed);
      return;
    }
    run.cur = { name: p.name, id: p.id };
    run.redo = false; run.sure = {}; run.twice = false;
    askPort(run);
  }
  function askPort(run) {
    var p = run.cur, s = lv(p.name), sent = false;
    s.ask = now(); s.open = true;
    REQS.forEach(function (q) { try { if (M().sendTo(p.id, q, 'ask')) sent = true; } catch (e) { /* the port refused it */ } });
    // no answer in time (or the port refused the question): one miss
    clearTimeout(run.timer);
    run.timer = setTimeout(function () {
      s.open = false; run.cur = null;
      // a whole sound started to come in right after the question: that is no miss, ask this port again after it
      if (run.redo && now() - run.wait < BUSY_MAX) { run.i--; step(run); return; }
      var was = alive(p.name);
      s.miss++;
      if (was !== alive(p.name)) run.dirty = true;         // it counts as off from now: the pages say so
      step(run);
    }, sent ? WIN : 0);
  }
  // one more look at every output in a moment (at most four per set of ports)
  function soon() { if (!lateT && !probeT && lateN < 4 && canProbe() && !left()) { lateN++; lateT = setTimeout(function () { lateT = 0; probe({ all: true }); }, LATE); } }
  App.on('midi:raw', function (d) {
    var run = probing, b = d && d.bytes, inName = (d && d.port) || '';
    if (b && b[0] === 0xF0 && isBulk(b)) { bulkT = now(); if (run && run.cur && !run.redo) { run.redo = true; if (!run.wait) run.wait = bulkT; } }
    // anything from a synth's own input says it is on
    var pair = inName ? inOf[inName] : null;
    if (pair && (!live[pair] || live[pair].miss || now() - live[pair].ok > 1000) && (heard(pair) || outInfo().name !== shownOut)) emit();
    // something speaks on an input nobody knows, and no look is on (the synth was switched on
    // after soundLAB; or it answered too late, it was busy): ask once more who is there
    if (!run && !pair && inName && !probeT && !woke[inName] && !skip(inName) && canProbe()) { woke[inName] = true; soon(); }
    if (!b || b[0] !== 0xF0 || !run || !run.cur) return;
    var id = identity(b);
    if (!id || isLumi(inName) || run.seen[inName]) return;   // (a device answers once: the first output asked keeps it)
    // A NEW pair counts only when it answers TWICE (the second question goes out at once, about
    // 10 ms): other programs on the computer talk to the synth too, and an answer meant for
    // one of them, heard here while another port was asked, would tie the synth to that port.
    var rec = found(run.cur.name);
    if (!(rec && rec.in === inName) && !run.sure[inName]) {
      run.sure[inName] = true;
      if (!run.twice) { run.twice = true; askPort(run); }
      return;
    }
    run.seen[inName] = run.cur.name;
    if (learn(run.cur.name, inName, id)) run.changed = true;
    if (heard(run.cur.name)) run.changed = true;
    run.cur = null;
    clearTimeout(run.timer);
    run.timer = setTimeout(function () { step(run); }, GAP);
  });
  // (a MODX / MONTAGE that answered and a Device never chosen: the Hub takes its profile on 'rig')
  function changed() {
    emit();
    var m = M();
    if (m && m.repaint) { try { m.repaint(); } catch (e) { /* ok */ } }
  }
  // by itself: once per set of ports (and per Hub output), a moment after MIDI is there
  // THE MODX WAVE APP HAS THE MODX (js/modx.js, 3.1): while soundLAB is linked to it, it asks the MODX and tells
  // whether it answers; soundLAB asks nothing by itself (Find my gear still does). Only a MODX that was never found
  // on this computer is looked for once: the LUMI's keys need its port.
  function left() { var x = App.modx; return !!(x && x.yielding && x.yielding() && synthOut()); }
  function told(on) {
    var o = outInfo(), s = synthOut(), name = !o.none && isModxPort(o.name) ? o.name : s ? s.name : '';
    if (!name) return;
    if (on) { if (heard(name)) emit(); return; }
    var was = alive(name), v = lv(name);
    v.miss = Math.max(v.miss, 2);
    if (was) emit();
  }
  function autoProbe() {
    clearTimeout(probeT);
    probeT = setTimeout(function () {
      probeT = 0;
      if (!canProbe() || left()) return;
      var key = outputs().map(function (p) { return p.name; }).join('|') + '>' + outInfo().name;
      if (key === lastKey) return;
      lastKey = key; nudges = lateN = 0; allAt = now();
      probe();
    }, 500);
  }
  App.on('midi:state', function () { autoProbe(); emit(); });
  // it is still being found out which port the synth is on (js/modx.js reads the MODX after that)
  function looking() { return !!(probeT || lateT || probing); }
  // resolves once the look that starts by itself is over (suites wait for it before they count bytes)
  function settled() {
    return new Promise(function (res) {
      (function wait() { if (looking()) setTimeout(wait, 25); else res(status()); })();
    });
  }
  // Called for every LUMI key (js/midihub.js), when My gear opens and when the window comes
  // back: is the synth on the Hub's output (still) there? One short question at the most,
  // never while another is open.
  function nudge(force) {
    if (probing || !canProbe() || left()) return;
    var o = outInfo();
    if (o.none) {                                          // nothing found yet: all of them again, now and then
      if (now() - allAt > (force ? 5000 : RETRY) && (force || ++nudges <= 5)) { allAt = now(); probe(); }
      return;
    }
    if (o.shared || isLumi(o.name)) return;
    var name = o.name, s = live[name], t = now(), rec = found(name);
    if (!s) { probe({ only: name }); return; }             // never asked (it came after the first look)
    if (s.open) return;
    if (!alive(name)) {                                    // off, or never known: is it there now?
      if (t - s.ask < (force ? AGAIN : RETRY)) return;
      if (!rec && !force && ++nudges > 5) return;          // a port that never answers is not asked for ever
      probe({ only: name });
    }
    else if (rec && (s.miss ? t - s.ask > AGAIN : t - Math.max(s.ok, s.ask) > (force ? AGAIN : STALE))) probe({ only: name });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) nudge(); });
  window.addEventListener('storage', function (e) {
    if (!e.key || /^guitarlab\.(rig\.|midihub\.(outId|outName|thru|loop|lumiPlays)$)/.test(e.key)) emit();
  });

  // ---------------------------------------------------------------- what is connected (the sheet, the chip)
  function firstName(list, test) { for (var i = 0; i < list.length; i++) if (test(list[i].name || '')) return list[i].name || ''; return ''; }
  function helixState() {
    var hx = window.SLHelix, o = { link: false, route: '', midi: '' };
    try {
      if (hx && hx.bridge && hx.bridge.open) { o.link = true; o.route = hx.bridge.status && hx.bridge.status.route === 'usb' ? 'USB cable' : hx.bridge.status ? 'Wi-Fi' : ''; }
      if (hx && hx.midi && hx.midi.mode === 'web' && hx.midi.out) o.midi = hx.midi.out.name || 'MIDI';
      else if (hx && hx.clock && hx.clock.mode() === 'midi') o.midi = hx.clock.name() || 'MIDI';   // its MIDI port is listed (the Helix page was not opened yet)
    } catch (e) { /* the Helix page is not there */ }
    return o;
  }
  function status() {
    var m = M(), ready = !!(m && m.ready), o = outInfo(), rec = o.name ? found(o.name) : null;
    var st = {
      supported: !!(m && m.supported), ready: ready, owner: owner !== false, probing: !!(probing && probing.loud),   // (only a look the user asked for shows)
      keys: keys(), toSynth: keysToSynth(),
      lumi: { name: ready ? firstName(m.inputs, isLumi) || firstName(m.outputs, isLumi) : '', lights: '' },
      synth: { out: o.name || '', none: !!o.none, picked: !!o.picked, shared: !!o.shared, trusted: !!o.trusted, missing: o.missing || '',
        off: !o.none && off(o.name), deaf: !o.none && !o.picked && deaf(o.name), moved: o.moved || '',
        label: rec ? rec.label : (o.name && !plainPort(o.name) ? o.name : ''), 'in': rec ? rec.in : '', modx: !!(rec && rec.kind === 'modx') || /modx|montage/i.test(o.name || '') },
      helix: helixState(),
      controller: !!(App.controllerLink && App.controllerLink.state && App.controllerLink.state().linked)
    };
    if (ready && st.lumi.name) {
      var ds = m.displayState, p = m.painter;
      st.lumi.lights = !ds || !ds.connected ? 'none' : !m.lightsOn ? 'off' : p && p.state === 'on' ? 'exact' : 'on';
    }
    return st;
  }

  // ---------------------------------------------------------------- the chip in the top bar
  function paintChip() {
    var b = document.getElementById('rig-btn');
    if (!b) return;
    var st = status();
    var wants = st.keys !== 'app' && !!st.lumi.name && !st.synth.none && !st.toSynth;   // the LUMI is set to play a synth that does not answer
    var clash = st.ready && App.clock && App.clock.foreign ? App.clock.foreign() : [];   // a second clock on the cables (js/clock.js)
    var waits = st.ready && App.clock && App.clock.held ? App.clock.held() : '';         // ... that the synth's clock stepped back for
    var cls = !st.ready ? 'rig-off' : (!st.owner || st.synth.off || wants || clash.length || waits) ? 'rig-warn' : (st.lumi.name || !st.synth.none) ? 'rig-ok' : 'rig-off';
    b.classList.remove('rig-off', 'rig-warn', 'rig-ok');
    b.classList.add(cls);
    var say = !st.supported ? 'My gear: this browser cannot reach MIDI gear'
      : !st.ready ? 'My gear: not connected'
      : !st.owner ? 'My gear: another soundLAB window is driving it'
      : st.synth.off ? 'My gear: ' + (st.synth.label || 'the synth') + ' is not answering'
      : waits ? 'My gear: soundLAB’s tempo waits (' + waits + ' sends its own clock)'
      : clash.length ? 'My gear: two clocks at once (' + clash[0] + ' sends its own)'
      : 'My gear: ' + ([st.lumi.name ? 'LUMI' : '', st.synth.none ? '' : (st.synth.label || 'synth')].filter(Boolean).join(' + ') || 'nothing found yet');
    b.title = say; b.setAttribute('aria-label', say);
    // the words beside the cable (wide screens only, css): where the keys go, in three words
    var words = !st.supported ? '' : !st.ready ? 'Connect gear' : !st.owner ? 'In another window'
      : st.synth.off ? (st.synth.label || 'Synth') + ' not answering'
      : st.lumi.name ? 'LUMI plays ' + (!st.toSynth ? 'soundLAB' : st.keys === 'both' ? 'both' : (st.synth.label || 'the synth'))
      : st.synth.none ? 'No gear found' : (st.synth.label || 'Synth');
    var w = b.querySelector('.rig-words');
    if (!w) { w = document.createElement('span'); w.className = 'rig-words'; b.appendChild(w); }   // (app.js sets the icon as the button's HTML at boot)
    if (w.textContent !== words) w.textContent = words;
  }

  // ---------------------------------------------------------------- the "My gear" sheet
  var root = null, sheetOpen = false, note = '', lastHtml = null;
  // The sheet is rebuilt only when it would read differently (a look in the background, a
  // key played: nothing moves under the finger), and the focused control stays focused.
  function setHtml(h) {
    if (h === lastHtml) return;
    var a = document.activeElement, key = null;
    if (a && root.contains(a)) key = a.id ? '#' + a.id : a.dataset.rigkeys ? '[data-rigkeys="' + a.dataset.rigkeys + '"]' : a.dataset.riggo ? '[data-riggo="' + a.dataset.riggo + '"]' : a.dataset.rigclock ? '[data-rigclock="' + a.dataset.rigclock + '"]' : null;
    root.innerHTML = lastHtml = h;
    var n = key ? root.querySelector(key) : null;
    if (n && n.focus) { try { n.focus({ preventScroll: true }); } catch (e) { /* ok */ } }
  }
  function row(cls, name, text, extra) {
    return '<div class="rig-row ' + cls + '"><i class="rig-led" aria-hidden="true"></i><div class="rig-what"><b>' + name + '</b><span>' + text + '</span></div>' + (extra || '') + '</div>';
  }
  function outSelect(st) {
    var m = M(), id = S.get('midihub.outId', null), info = outInfo(), h = '';
    h += '<option value="auto"' + (id == null ? ' selected' : '') + '>Find it for me</option>';
    m.outputs.forEach(function (p) {
      if (isLumi(p.name)) return;
      var rec = found(p.name), on = id != null && id !== 'shared' && !info.none && String(info.id) === String(p.id);
      h += '<option value="' + esc(p.id) + '"' + (on ? ' selected' : '') + '>' + esc(rec ? rec.label + ' (' + p.name + ')' : p.name) + '</option>';
    });
    if (st.synth.missing) h += '<option value="" selected disabled>' + esc(st.synth.missing) + ' (not connected)</option>';
    if (id === 'shared') h += '<option value="shared" selected>Same as key lights</option>';
    return '<label class="rig-field">Synth plays through<select id="rig-out">' + h + '</select></label>';
  }
  // a Helix whose MIDI IN hangs on a port of a MIDI box: no name says which port, so it is asked
  function cableSelect(pick) {
    var h = '<option value=""' + (pick.want ? '' : ' selected') + '>Nothing</option>';
    pick.options.forEach(function (n) { h += '<option value="' + esc(n) + '"' + (n === pick.want ? ' selected' : '') + '>' + esc(n) + '</option>'; });
    if (pick.want && pick.options.indexOf(pick.want) < 0) h += '<option value="' + esc(pick.want) + '" selected>' + esc(pick.want) + ' (not there)</option>';
    return '<label class="rig-field rig-tfield">Its MIDI IN is plugged into<select id="rig-helixout">' + h + '</select></label>';
  }
  function paint() {
    if (!root) return;
    var st = status(), m = M(), h = '';
    if (window.SL_ARTIFACT) { setHtml('<p class="rig-say">MIDI gear does not work inside claude.ai. Open soundLAB in Chrome to use yours.</p>'); return; }
    if (!st.supported) { setHtml('<p class="rig-say">This browser cannot reach MIDI gear. Chrome or Edge on a computer can.</p>'); return; }
    if (!st.ready) {
      setHtml('<p class="rig-say">One button connects everything: your LUMI, your synth and any other MIDI keyboard.</p>' +
        '<div class="rig-acts"><button type="button" class="btn primary" id="rig-connect">Connect my gear</button></div>' +
        (note ? '<p class="rig-note" role="status">' + esc(note) + '</p>' : ''));
      return;
    }
    if (!st.owner) {
      h += '<div class="rig-other" role="status"><b>Another soundLAB window is driving your gear.</b><span>This window sends no lights and passes no keys on.</span>' +
        '<button type="button" class="btn sm primary" id="rig-take">Use this window</button></div>';
    }
    // a second clock on the cables (js/clock.js hears it): said first, it makes every tempo jump
    var tp = App.clock && App.clock.status ? App.clock.status() : null;
    if (tp && tp.held) {
      // (the synth's clock stepped back for it: js/clock.js "steps back")
      h += '<div class="rig-clash" role="status"><p><b>' + esc(tp.held) + ' sends its own clock.</b> soundLAB’s tempo for the synth waits, so the two do not fight. Switch that clock off and soundLAB’s takes over by itself.</p>' +
        (tp.fix ? '<p>' + esc(tp.fix) + '</p>' : '') + '</div>';
    } else if (tp && tp.foreign.length) {
      h += '<div class="rig-clash" role="status">' + tp.foreign.map(function (n) {
        return '<p><b>' + esc(n) + ' sends its own clock too.</b> Two clocks make the tempo jump: switch one off.</p>';
      }).join('') + (tp.fix ? '<p>' + esc(tp.fix) + '</p>' : '') + '</div>';
    }
    // LUMI
    var lightsTxt = { exact: 'lights in exact colors', on: 'lights on', off: 'lights off', none: 'no light output', '': '' }[st.lumi.lights];
    var lightsBtn = '<button type="button" class="btn sm" data-riggo="lights">Lights</button>';
    h += st.lumi.name ? row('ok', 'LUMI', esc(st.lumi.name) + (lightsTxt ? ' · ' + lightsTxt : ''), lightsBtn) : row('', 'LUMI', 'Not found. Plug it in: it shows up here by itself.', lightsBtn);
    // synth
    var sy = st.synth, stxt;
    if (sy.none) stxt = sy.missing ? esc(sy.missing) + ' is not connected.' : 'Not found yet. Switch it on, then press Find my gear.';
    else stxt = (sy.label && sy.label !== sy.out ? '<b class="rig-name">' + esc(sy.label) + '</b> on ' : '') + esc(sy.out) +
      (sy.off ? ' · <b class="rig-bad">not answering</b>. Is it switched on?' : sy.deaf ? ' · nothing answered there' : sy['in'] ? ' · its own keys come in on ' + esc(sy['in']) : '') +
      (sy.moved ? ' · it answers here now, not on ' + esc(sy.moved) : '');
    h += row(sy.none || sy.off || sy.deaf ? '' : 'ok', 'Synth', stxt);
    h += '<div class="rig-sub">' + outSelect(st) + '</div>';
    // what the LUMI plays
    var k = st.keys, why = '';
    if (k !== 'app' && !st.toSynth) why = !st.owner ? 'Another window is driving the gear.'
      : sy.none ? 'No synth found, so the LUMI plays soundLAB for now.'
      : sy.off ? esc(sy.label || 'The synth') + ' is not answering, so the LUMI plays soundLAB until it is back.'
      : !sy.trusted ? 'Nothing answered on ' + esc(sy.out) + ', so the LUMI plays soundLAB. If your synth is there, pick it under “Synth plays through”.' : '';
    h += '<div class="rig-keys"><span class="rig-lab">The LUMI plays</span><div class="seg" role="group" aria-label="The LUMI plays">' +
      [['app', 'soundLAB'], ['synth', 'Synth'], ['both', 'Both']].map(function (o) {
        return '<button type="button" data-rigkeys="' + o[0] + '" class="' + (k === o[0] ? 'active' : '') + '" aria-pressed="' + (k === o[0]) + '">' + o[1] + '</button>';
      }).join('') + '</div></div>' +
      '<p class="rig-hint">' + (why || { app: 'Your LUMI plays soundLAB’s own sound. Nothing goes to the synth.',
        synth: 'Your LUMI plays the synth on every page, and soundLAB stays quiet for its keys. Only on the two drum pages, Pads and Beat Pad, they are pads.',
        both: 'Your LUMI plays the synth and soundLAB’s own sound together.' }[k]) + '</p>';
    // WHAT CAN KEEP A KEY SILENT, said where the gear is (a line only while it applies). Each of
    // them lives somewhere else (the key menu, Settings): a key that makes no sound looked like
    // a broken wire, and this sheet is where one looks for the wire.
    var hush = [], ck = document.getElementById('ctx-key'), keyName = (ck && ck.textContent) || 'the scale';
    if (App.scaleLock && App.scaleLock.on) hush.push(['lock', 'Scale Lock is on: keys outside ' + esc(keyName) + ' make no sound.', 'Turn off']);
    if (m.voice === 'off' && !(st.toSynth && k === 'synth')) hush.push(['voice', 'soundLAB’s own sound for MIDI keys is switched off (Settings: “soundLAB plays my keys” is on Never).', 'Turn on']);
    if (S.get('remote.dbl', false) === true) hush.push(['dbl', 'The lowest key is a button: tapped twice it presses Next, and on practice pages it plays no note.', 'Turn off']);
    if (hush.length) h += '<div class="rig-hush" role="note">' + hush.map(function (x) {
      return '<p><span>' + x[1] + '</span><button type="button" class="btn sm" data-rigfix="' + x[0] + '">' + x[2] + '</button></p>';
    }).join('') + '</div>';
    // Helix + controller: only what is there
    var hx = st.helix;
    if (hx.link || hx.midi) h += row('ok', 'Helix', (hx.link ? 'Helix Link' + (hx.route ? ' (' + hx.route + ')' : '') : '') + (hx.link && hx.midi ? ' · ' : '') + (hx.midi ? 'MIDI: ' + esc(hx.midi) : ''), '<button type="button" class="btn sm" data-riggo="helix">Open</button>');
    else h += row('', 'Helix', 'Not connected.', '<button type="button" class="btn sm" data-riggo="helix">Open</button>');
    if (st.controller) h += row('ok', 'Controller', 'Steam Controller linked.', '<button type="button" class="btn sm" data-riggo="beatpad">Open</button>');
    h += '<div class="rig-acts"><button type="button" class="btn sm" id="rig-find"' + (st.probing ? ' disabled' : '') + '>' + (st.probing ? 'Looking…' : 'Find my gear') + '</button>' +
      '<button type="button" class="btn sm danger" id="rig-panic" title="Stops every note on the synth">All notes off</button>' +
      '<button type="button" class="btn sm" data-riggo="settings">Sound in and out</button></div>' +
      (note ? '<p class="rig-note" role="status">' + esc(note) + '</p>' : '');
    // TEMPO (js/clock.js, the one clock): soundLAB's tempo goes to the gear that is there.
    // One switch per device; a device that is not there has no row. Below the buttons: what
    // was in reach before (All notes off) stays where it was.
    if (tp && tp.rows.length) {
      h += '<div class="rig-tempo"><span class="rig-lab">Send soundLAB’s tempo to</span>' +
        tp.rows.map(function (r) {
          return '<div class="rig-trow' + (r.sending ? ' on' : '') + '"><div class="rig-what"><b>' + esc(r.label) + '</b><span>' + esc(r.say) + '</span></div>' +
            (r.fixed ? '' : '<button type="button" class="rig-sw" role="switch" aria-checked="' + (r.on ? 'true' : 'false') + '" data-rigclock="' + r.kind + '" aria-label="Send soundLAB’s tempo to ' + esc(r.label) + '"><i></i></button>') +
            (r.pick ? cableSelect(r.pick) : '') + '</div>';
        }).join('') +
        tp.hints.map(function (t) { return '<p class="rig-hint">' + esc(t) + '</p>'; }).join('') +
        '</div>';
    }
    setHtml(h);
  }
  function say(t) { note = t || ''; paint(); }
  function onClick(e) {
    var t = e.target, m = M(), h = H(), b;
    if (t.closest('#rig-connect')) {
      say('Asking the browser…');
      m.enable().then(function () { say(''); }, function () { say('The browser did not allow MIDI. Press the button again and choose Allow.'); });
      return;
    }
    if (t.closest('#rig-take')) { take(); say('This window drives your gear now.'); return; }
    if (t.closest('#rig-find')) {
      say('');
      probe({ all: true, loud: true }).then(function () {
        var st = status();
        say(!M().sysexOk ? 'The browser did not allow SysEx, so soundLAB cannot ask the synth for its name. Pick it under “Synth plays through”.'
          : st.synth.none ? 'No synth answered. Is it switched on and plugged in?' : 'Found: ' + (st.synth.label || st.synth.out) + '.');
      });
      return;
    }
    if (t.closest('#rig-panic')) { if (h && h.panic) h.panic(); else if (m.flushMusicalOutputs) m.flushMusicalOutputs('All notes off'); say('All notes off.'); return; }
    if ((b = t.closest('[data-rigkeys]'))) { note = ''; setKeys(b.dataset.rigkeys); return; }
    if ((b = t.closest('[data-rigclock]'))) { note = ''; if (App.clock) App.clock.set(b.dataset.rigclock, b.getAttribute('aria-checked') !== 'true'); paint(); return; }
    if ((b = t.closest('[data-riggo]'))) { App.switchTo(b.dataset.riggo); return; }
    if ((b = t.closest('[data-rigfix]'))) {
      var fix = b.dataset.rigfix;
      if (fix === 'lock' && App.scaleLock) { App.scaleLock.set(false); say('Scale Lock is off: every key sounds.'); }
      else if (fix === 'voice') { m.setVoice('auto'); say('soundLAB plays your keys again.'); }
      else if (fix === 'dbl' && App.remote && App.remote.setDoubleTap) { App.remote.setDoubleTap(false); say('The lowest key is a normal key again.'); }
      return;
    }
  }
  function onChange(e) {
    var t = e.target, h = H();
    if (t.id === 'rig-out' && h && h.pickOut) { note = ''; h.pickOut(t.value); lastKey = ''; autoProbe(); emit(); }
    if (t.id === 'rig-helixout' && App.clock && App.clock.helixOut) { App.clock.helixOut(t.value); paint(); }
  }

  App.register('rig', {
    init: function (el) {
      root = el;
      root.addEventListener('click', onClick);
      root.addEventListener('change', onChange);
      paintChip();
      setTimeout(paintChip, 0);   // after app.js has put the icon into the button
    },
    onShow: function () { sheetOpen = true; note = ''; paint(); nudge(true); },
    onHide: function () { sheetOpen = false; }
  });
  ['lights:master', 'lights:painter', 'midihub:lumiplays', 'ctl:link', 'scale:lock', 'midi:voice', 'remote:map', 'fb:set', 'clock'].forEach(function (ev) {
    App.on(ev, function () { paintChip(); if (sheetOpen) setTimeout(paint, 0); });   // (after the key chip has its new name)
  });

  App.rig = {
    get owner() { return owner; },
    take: take,
    keys: function (v) { return v === undefined ? keys() : setKeys(v); },
    keysToSynth: keysToSynth,
    quiet: quiet,
    taken: taken,
    found: found,
    synthIn: synthIn,
    synthOut: synthOut,
    ownKeys: ownKeys,
    movedTo: movedTo,
    plainPort: plainPort,
    deaf: deaf,
    alive: alive,
    off: off,
    probe: probe,
    nudge: nudge,
    refresh: emit,
    told: told,
    looking: looking,
    busy: busy,
    settled: settled,
    // test hook: shorter waits (ms)
    tune: function (o) { o = o || {}; if (o.win != null) WIN = o.win; if (o.stale != null) STALE = o.stale; if (o.retry != null) RETRY = o.retry; if (o.again != null) AGAIN = o.again; return { win: WIN, stale: STALE, retry: RETRY, again: AGAIN }; },
    identity: identity,
    status: status,
    open: function () { App.switchTo('rig'); }
  };
  window.SLRig = App.rig;
})();
