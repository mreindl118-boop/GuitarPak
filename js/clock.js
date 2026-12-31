/* soundLAB CLOCK (3.0) - ONE tempo for the gear. App.clock (window.SLClock), loaded
 * right after js/rig.js.
 *
 * Why (the owner, 2026-12-31: "anything play pause stop record need to be mastered
 * under one key line top bar button. tempo too. all clocked and midid to helix and mod
 * x super knowb light"): soundLAB's tempo (met.bpm, the number in the key chip) is THE
 * tempo. This module sends it to the gear as MIDI clock, so a synth's arpeggios and its
 * tempo light, and a Helix's delays, run in soundLAB's time. Until 3.0 the only clock
 * was a button on the MIDI page with its own 5 ms timer; that button is a view of this
 * engine now (never a second ticker).
 *
 * WHAT IS SENT
 *   Timing clock (F8), 24 for every beat at met.bpm, all the time while a target is
 *   there and its switch is on. Start (FA) when something starts to play, Stop (FC)
 *   when the last thing stops, Continue (FB) after a pause: 'transport:master'
 *   {playing, recording, action} (the top bar's transport) and 'met:state' (the click
 *   alone). Start, Continue and Stop go to the synth only (the Helix manual names no job
 *   for them). Nothing else, ever.
 * WHO GETS IT (targets())
 *   the synth  the MIDI page's output, by the rig's rule for the LUMI's keys: it answered
 *              soundLAB's identity request, or it was picked by hand (and is not known to
 *              be switched off). Never a LUMI, never "same as key lights".
 *   the Helix  its own MIDI port (js/helix.js's allow-list, SLHelix.clock.send). Where
 *              the browser lists no MIDI port of the Helix itself, its MIDI IN can hang
 *              on a port of a MIDI box, and no name says which: the owner names it in My
 *              gear (rig.clock.helixOut, a port NAME; cablePorts() = the plain ports that
 *              can be it, never the synth's, never a LUMI), and ticks go there, nothing
 *              else ever. Where soundLAB reaches the Helix only through its one shared
 *              output (the phone and tablet apps), four taps of its Tap button after a
 *              tempo change, through the Helix page's own Arm gate (SLHelix.clock.taps).
 *              Helix Link alone cannot set the Helix's tempo: My gear says so.
 *   Only from the window that drives the gear (App.rig.owner), only after MIDI was
 *   connected, never inside the claude.ai viewer.
 * THE SWITCHES  store rig.clock {synth, helix, helixOut}, both switches ON until switched
 *   off; in the My gear sheet (js/rig.js draws them from status()), the MIDI page's Clock
 *   out button and the Helix page's "follow tempo changes" tick.
 * TIMING  ticks are handed to the port LOOK ms ahead with their own timestamps (Web
 *   MIDI keeps the time, a busy page does not make the tempo wobble), from a loop a
 *   Worker drives (page timers slow down in a covered window). A device that follows
 *   COUNTS the ticks to know where the beat is, so a stall (a long task, a sleeping
 *   computer) must not lose any inside a beat: whole beats that were missed are left
 *   out, the rest is made up at up to twice the pace (never a burst, never a tick dated
 *   back), then the clock is on its own times again. A tempo change moves the NEXT tick's
 *   distance: no burst, no gap. While the click runs, tick 0 of every beat sits on the
 *   click's beat (App.metronome.nearestBeat, mapped to performance time with the audio
 *   output's own timestamp), and a Start waits for that tick. The phone and tablet
 *   apps' MIDI bridges take no timestamps: there a tick is sent when it is due (5 ms
 *   loop), as the old button did.
 * A CLOCK THAT IS NOT OURS  (heard()) an input that delivers MIDI clock while soundLAB
 *   sends is compared with the ticks sent, two seconds at a time: another pace, a pace
 *   that wanders, or a distance to our ticks that drifts = a clock of its own (soundLAB's
 *   own ticks coming back keep their pace and their distance). From the input of a device
 *   soundLAB clocks, that means "it keeps its own tempo" (its row says so). From any
 *   other input it is a second clock on the cables: status().foreign, My gear warns.
 *   Our own ticks coming back on an input that is not the synth's own (back(),
 *   status().back): a device there passes them on (its MIDI Thru). Harmless here, but a
 *   MIDI box that hands that input on to the synth gives the synth every tick twice:
 *   My gear says so in one line. Arrival times are the browser's ('midi:raw' at).
 * THE SYNTH'S CLOCK STEPS BACK  soundLAB cannot see the cables. On the owner's rig
 *   the Helix's MIDI OUT goes into the same MIDI box that carries soundLAB's clock to the
 *   synth, and the box hands it on: a Helix that sends its own clock would give the synth
 *   two clocks, and two clocks make a tempo jump. So a clock that is not ours, on an input
 *   that is neither the synth's own, nor a LUMI's, nor a Helix's own port, puts the
 *   SYNTH's clock ON HOLD (held()): nothing goes to the synth while that clock runs and
 *   for RELEASE ms after its last tick; then soundLAB's takes over by itself. Two ways in:
 *   two such ticks within 300 ms arrive while nothing goes to the synth (the usual one:
 *   that clock ran before the synth was found, so the synth never gets a tick of ours;
 *   one stray tick is not a clock), or the look above finds a second clock while soundLAB
 *   sends (a Stop first, for a device that was started). Our own ticks coming back
 *   (back()) hold nothing. The Helix's clock is never held: nothing else reaches a
 *   Helix's tempo. status().held = that input's name; the synth's row in My gear says
 *   "On hold", the sheet's first line says why, the gear chip turns amber.
 *
 * Bus: 'clock' (status()) when what is sent, to whom, or a warning changes;
 * 'clock:out' {bytes, at, portId, port, kind} for every byte sent (the MIDI page's
 * Monitor and the Scope read it; it is NOT a 'midi:out': 48 a second would bury both).
 * Test hooks: step(t), test({now, look}), log(on) / sent.
 */
(function () {
  'use strict';

  var S = App.store;
  var PPQ = 24;        // MIDI timing clocks per beat
  var LOOK = 60;       // ms of ticks handed to the port ahead of time (Web MIDI)
  var LOOP = 15;       // ms between two looks
  var SETTLE = 600;    // ms a tempo must stand before the Helix gets its taps
  var GRID_WAIT = 300; // ms a Start waits for the click's first beat to be known
  var RELEASE = 3000;  // ms after another clock's last tick before the synth gets ours again
  function M() { return App.midi; }
  function R() { return App.rig || null; }
  function H() { return window.SLMidiHub && SLMidiHub.api ? SLMidiHub.api : null; }
  function X() { return window.SLHelix && SLHelix.clock ? SLHelix.clock : null; }
  var nowFn = null;
  function now() { return nowFn ? nowFn() : performance.now(); }
  function isLumi(n) { return /lumi/i.test(n || '') && !/modx|montage|helix|stadium|seaboard|lightpad|virtual|loopback|loopmidi|thru|through/i.test(n || ''); }
  function isHelix(n) { return /helix|stadium/i.test(n || ''); }
  function bridged() { var m = M(); return !!(m && m.platform && m.platform !== 'web'); }   // the phone and tablet apps
  function bpm() { var b = parseFloat(S.get('met.bpm', 120)); return b >= 20 && b <= 300 ? b : 120; }

  // ---------------------------------------------------------------- the switches
  function sw() {
    var o = S.get('rig.clock', null);
    o = o && typeof o === 'object' ? o : {};
    return { synth: o.synth !== false, helix: o.helix !== false, helixOut: typeof o.helixOut === 'string' ? o.helixOut : '' };
  }
  function save(o) {
    var v = { synth: o.synth, helix: o.helix };
    if (o.helixOut) v.helixOut = o.helixOut;
    S.set('rig.clock', v);
  }
  function setSw(kind, on) {
    if (kind !== 'synth' && kind !== 'helix') return sw();
    var o = sw();
    on = !!on;
    if (o[kind] === on) return o;
    // a device that was started is told to stop before its clock goes away
    if (!on && kind === 'synth' && run.began) { transport(0xFC, now()); run.began = false; }
    o[kind] = on;
    save(o);
    refresh();
    if (on && kind === 'helix') tapsSoon(50);
    return o;
  }

  // ---------------------------------------------------------------- who gets it
  function synthTarget() {
    var m = M(), h = H();
    if (!m || !m.ready || !h || !h.outInfo) return null;
    var o = h.outInfo();
    if (o.none || !o.trusted || isLumi(o.name)) return null;
    // "same as key lights" is the lights' port. The phone and tablet apps have one route only
    // (a Helix on it gets taps, below)
    if (o.shared) return bridged() && !isHelix(o.name) ? { kind: 'synth', id: null, name: o.name || '' } : null;
    return { kind: 'synth', id: o.id, name: o.name || '' };
  }
  // A HELIX ON A PLAIN MIDI CABLE: the outputs that can be it (a port of a MIDI box that
  // names no device; never the Synth out, never a LUMI, never a program's own port)
  var SOFT_RE = /virtual|loopback|loopmidi|loopbe|\biac\b|thru|through|wavetable|microsoft|midi mapper/i;
  function cablePorts() {
    var m = M(), r = R(), h = H(), list = [];
    if (!m || !m.ready || bridged()) return list;
    var syn = h && h.outInfo ? h.outInfo().name || '' : '';
    (m.outputs || []).forEach(function (p) {
      var n = p.name || '';
      if (!n || n === syn || isLumi(n) || isHelix(n) || SOFT_RE.test(n) || (r && r.plainPort && !r.plainPort(n))) return;
      if (!list.some(function (q) { return q.name === n; })) list.push({ id: p.id, name: n });
    });
    return list;
  }
  function cable() {
    var want = sw().helixOut, list, i;
    if (!want) return null;
    list = cablePorts();
    for (i = 0; i < list.length; i++) if (list[i].name === want) return list[i];
    return null;
  }
  function setHelixOut(name) {
    name = name == null ? '' : String(name);
    var o = sw();
    if (name && !cablePorts().some(function (q) { return q.name === name; })) return false;
    if (o.helixOut !== name) { o.helixOut = name; save(o); refresh(); }
    return true;
  }
  function helixTarget() {
    var x = X(), mode = x ? x.mode() : 'none', c;
    if (mode !== 'none') return { kind: 'helix', mode: mode, name: x.name() || 'Helix' };
    c = cable();
    return c ? { kind: 'helix', mode: 'cable', id: c.id, name: c.name } : null;
  }
  function owns() { var r = R(), m = M(); return !!(m && m.ready && r && r.owner === true && !window.SL_ARTIFACT); }
  // the ports that get ticks right now (looked up again every 250 ms and after every change)
  var cache = null, cacheAt = 0;
  // ANOTHER CLOCK ON THE CABLES (the header's "steps back"): its input, and when its last tick came
  var hold = { name: '', last: -1e12 };
  var cand = { name: '', t: -1e12 };   // the last tick on a plain input while nothing went to the synth
  var synName = '', ownIn = '';   // the synth's output and the input it answers on, as of the last look
  function held(t) { t = t == null ? now() : t; return t - hold.last <= RELEASE && t >= hold.last - 50; }
  function targets() {
    if (cache) return cache;
    var list = [], s = sw(), t, r = R(), st, tn = now();
    t = synthTarget();
    synName = t ? t.name : '';
    st = r && r.status ? r.status() : null;
    ownIn = (st && st.synth && st.synth['in']) || '';
    if (owns()) {
      if (s.synth && t && !held(tn)) list.push(t);
      if (s.helix && (t = helixTarget()) && t.mode !== 'taps') list.push(t);
    }
    cache = list; cacheAt = tn;
    return list;
  }
  function has(kind) { return targets().some(function (t) { return t.kind === kind; }); }
  // why nothing goes to the synth right now, in plain words ('' = it does)
  function why(kind) {
    var m = M(), r = R(), h = H(), o;
    if (window.SL_ARTIFACT) return 'MIDI gear does not work inside claude.ai.';
    if (!m || !m.ready) return 'Connect your gear first (My gear).';
    if (r && r.owner === false) return 'Another soundLAB window drives the gear.';
    if (kind === 'helix') return helixTarget() ? '' : 'The Helix’s tempo needs a MIDI cable: USB, or MIDI IN.';
    o = h && h.outInfo ? h.outInfo() : null;
    if (!o || o.none) return 'No synth found yet. The clock starts by itself when one answers.';
    if (isLumi(o.name)) return 'A LUMI gets its lights only, never a clock.';
    if (o.shared && !bridged()) return 'Synth out is the key lights’ port. Pick the synth’s own port for the clock.';
    if (!o.trusted) return 'Nothing answered on ' + o.name + '. Pick the synth’s port by hand to send it the clock anyway.';
    if (held()) return hold.name + ' sends a clock of its own. soundLAB’s waits until that one stops.';
    return '';
  }

  // ---------------------------------------------------------------- sending
  var sentAt = [], sentN = 0, sentLog = null;   // (sentLog: a suite's record, off in the app)
  function out(t, byte, at) {
    var ok = false;
    if (t.kind === 'helix' && byte !== 0xF8) return false;   // a Helix gets ticks, nothing else
    if (t.kind === 'helix' && t.mode !== 'cable') { var x = X(); ok = !!(x && x.send([byte], at)); }
    else { var m = M(); ok = !!(m && m.sendClock && m.sendClock(t.id, [byte], at)); }
    if (ok) App.emit('clock:out', { bytes: [byte], at: at, portId: t.id == null ? null : t.id, port: t.name, kind: t.kind });
    if (sentLog) sentLog.push({ b: byte, at: at, to: t.kind, ok: ok });
    return ok;
  }
  function tick(at) {
    var list = targets(), i;
    for (i = 0; i < list.length; i++) out(list[i], 0xF8, at);
    sentAt.push(at); sentN++;
    if (sentAt.length > 48) sentAt.shift();
  }
  // Start / Continue / Stop: the synth only
  function transport(byte, at) {
    var list = targets(), ok = false, i;
    for (i = 0; i < list.length; i++) if (list[i].kind === 'synth' && out(list[i], byte, at)) ok = true;
    return ok;
  }

  // ---------------------------------------------------------------- the click's grid
  // the performance time (ms) of the click's beat nearest to performance time t; null
  // while the click is not running or its first beat is not laid out yet
  function clickBeat(t) {
    var met = App.metronome, ctx, ts, ct, pt, b;
    if (nowFn || !met || !met.running || !met.running() || !App.getAudio) return null;   // (a suite's own time has no audio clock)
    try { ctx = App.getAudio(); } catch (e) { return null; }
    if (!ctx) return null;
    ts = ctx.getOutputTimestamp ? ctx.getOutputTimestamp() : null;
    if (ts && ts.performanceTime > 0 && ts.contextTime > 0) { ct = ts.contextTime; pt = ts.performanceTime; }   // what leaves the speakers now
    else { ct = ctx.currentTime; pt = performance.now() + ((ctx.outputLatency || ctx.baseLatency || 0) * 1000); }
    b = met.nearestBeat(ct + (t - pt) / 1000);
    return b == null ? null : pt + (b - ct) * 1000;
  }
  // keep tick 0 on the click's beat: number the ticks by the click, and close the distance
  // a little at a time (never a jump: no burst, no gap). True while the grid is known.
  function lock(p) {
    var B = clickBeat(run.next);
    if (B == null) return false;
    var d = (run.next - B) / p, k = Math.round(d), e = (d - k) * p;
    run.n = ((k % PPQ) + PPQ) % PPQ;
    if (Math.abs(e) > 1.5) { run.next -= Math.max(-p / 4, Math.min(p / 4, e * 0.6)); epoch++; }
    return true;
  }

  // ---------------------------------------------------------------- the loop
  var run = { on: false, next: 0, n: 0, last: -1e12, began: false, pend: null, pendAt: 0, go: false, chk: 0 };
  var epoch = 0;     // counts the moments our own ticks changed their place (heard() starts over)
  var stop = null;   // ends the Worker timer
  function step(t) {
    t = typeof t === 'number' ? t : now();
    if (cache && (t - cacheAt > 250 || t < cacheAt)) cache = null;
    var list = targets();
    if (!list.length) {
      if (run.on) { run.on = false; run.began = false; run.pend = null; run.go = false; sentAt.length = 0; emit(); }
      if (!nowFn) stopLoop();   // (refresh() starts it again: every change that brings a target comes as an event)
      said(t);
      return 0;
    }
    var p = 60000 / bpm() / PPQ, look = bridged() ? 0 : LOOK, sent = 0, grid, at;
    if (!run.on) { run.on = true; run.next = t + 1; run.n = 0; run.last = -1e12; run.chk = t; epoch++; emit(); }
    // behind (a long task, a sleeping computer): the beats that were missed whole are left
    // out, so the tick numbers stay where they were; the loop below makes up the rest
    if (run.next < t - 1.5 * p) {
      var beats = Math.floor((t - run.next) / (p * PPQ));
      if (beats > 0) run.next += beats * PPQ * p;
      epoch++;
    }
    grid = lock(p);
    // a Start goes out with tick 0: the click's beat when there is one, else the next tick
    if (run.pend && !run.go) {
      var real = !nowFn && App.metronome && App.metronome.running && App.metronome.running();
      if (grid) run.go = true;
      else if (!real || t - run.pendAt > GRID_WAIT) { run.n = 0; run.go = true; }
    }
    while (run.next <= t + look) {
      // never dated back, and never closer to the last tick than half a step (a clock that
      // is behind catches up at twice the pace at most)
      at = Math.max(run.next, t, run.last + p / 2);
      if (at > t + look) break;
      if (run.pend && run.go && run.n === 0) {
        if (transport(run.pend === 'continue' ? 0xFB : 0xFA, Math.max(t, at - 1))) run.began = true;
        run.pend = null; run.go = false;
      }
      tick(at); run.last = at;
      run.n = (run.n + 1) % PPQ; run.next += p; sent++;
    }
    if (t - run.chk > 1000 || t < run.chk) { run.chk = t; watch(t); }
    said(t);
    return sent;
  }
  // the hold started or ended: My gear's row changes its words
  var heldSaid = false;
  function said(t) { var h = held(t); if (h !== heldSaid) { heldSaid = h; cache = null; emit(); } }
  function startLoop() {
    if (stop || nowFn) return;
    var ms = bridged() ? 5 : LOOP, w = null, url = null;
    // the page's own timer drives the loop until the Worker's first tick: a Worker can take
    // its time to start on a busy computer (a suite once saw the clock "on" with no tick for
    // most of a second), and one that never starts leaves this timer in charge
    var id = setInterval(function () { step(); }, ms);
    try {
      url = URL.createObjectURL(new Blob(['var t=setInterval(function(){postMessage(1)},' + ms + ');onmessage=function(){clearInterval(t);close()}'], { type: 'application/javascript' }));
      w = new Worker(url);
      w.onmessage = function () { if (id != null) { clearInterval(id); id = null; } step(); };
    } catch (e) { w = null; }
    stop = function () {
      if (id != null) { clearInterval(id); id = null; }
      if (w) { try { w.postMessage(0); w.terminate(); } catch (e) { /* gone */ } }
      if (url) URL.revokeObjectURL(url);
    };
  }
  function stopLoop() { if (stop) { stop(); stop = null; } }
  // something about the gear or the switches changed: look again, start or end the loop
  function refresh() {
    cache = null;
    if (targets().length) startLoop();
    step();
    emit();
  }

  // ---------------------------------------------------------------- start and stop
  var master = false, click = false, lastStop = 'stop';
  function moved(was, action) {
    var is = master || click;
    if (is && !was) { run.pend = lastStop === 'pause' ? 'continue' : 'start'; run.pendAt = now(); run.go = false; if (run.on && !nowFn) step(); }
    else if (!is && was) {
      lastStop = action === 'pause' ? 'pause' : 'stop';
      run.pend = null; run.go = false;
      if (run.began) { transport(0xFC, now()); run.began = false; }
    }
    if (is !== was) emit();
  }
  App.on('transport:master', function (d) {
    d = d || {};
    var was = master || click;
    master = !!(d.playing || d.recording);
    if (!master && d.action === 'stop') lastStop = 'stop';   // paused, then stopped: the next play starts from the top
    moved(was, d.action);
  });
  App.on('met:state', function (d) {
    var was = master || click;
    click = !!(d && d.running);
    moved(was, click ? 'play' : 'stop');
  });

  // ---------------------------------------------------------------- the Helix by taps
  var tapT = 0;
  function tapsSoon(ms) {
    clearTimeout(tapT);
    var x0 = X();
    if (x0 && x0.stop) x0.stop();   // taps of the tempo before are not finished at the new one
    tapT = setTimeout(function () {
      tapT = 0;
      var x = X();
      if (!x || !owns() || !sw().helix || x.mode() !== 'taps') return;
      x.taps(bpm());
    }, ms == null ? SETTLE : ms);
  }
  var tempoT = 0;
  App.on('tempo', function () {
    tapsSoon();
    clearTimeout(tempoT);
    tempoT = setTimeout(emit, 250);   // the number in My gear
  });

  // ---------------------------------------------------------------- a clock that is not ours
  var ext = Object.create(null), lastHeard = '';
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  // an input whose clock can be another device's tempo on its way to the synth
  function plainIn(name) { return !!name && !isLumi(name) && !isHelix(name) && name !== ownIn && name !== synName; }
  // the synth's clock goes on hold (or stays there): `name` delivers a clock that is not ours
  function holdFor(name, t) {
    var was = held(t);
    if (!was && run.began && has('synth')) { transport(0xFC, t); run.began = false; }   // a device that was started is told to stop first
    hold.name = name; hold.last = t;
    if (!was) { cache = null; if (nowFn) emit(); else setTimeout(refresh, 0); }
  }
  App.on('midi:raw', function (d) {
    var b = d && d.bytes;
    if (!b || b[0] !== 0xF8) return;
    var name = d.port || '';
    if (!name || isLumi(name)) return;
    // while nothing of ours goes to the synth, a tick on a plain input is another clock for sure,
    // unless it is our own clock for the Helix coming back (the look below knows after two rounds)
    // (one tick is not a clock: a second one from the same input within 300 ms makes it one)
    if (plainIn(name) && !(run.on && has('synth')) && !(run.on && ext[name] && ext[name].echo)) {
      var tn = now();
      if (held(tn) || (cand.name === name && tn - cand.t <= 300 && tn >= cand.t)) holdFor(name, tn);
      cand.name = name; cand.t = tn;
    }
    if (!run.on) return;
    var t = now(), p = 60000 / bpm() / PPQ, e = ext[name];
    // (when the browser received it, where it says so: a busy page hands messages on late and in bunches)
    if (!nowFn && d.at > 0 && d.at <= t + 5 && d.at > t - 1000) t = d.at;
    if (!e || t - e.last > 1000 || t < e.last - 50) e = ext[name] = { last: t, w0: t, s0: sentN, n: 0, offs: [], prev: null, acc: 0, ep: epoch, bad: 0, own: false, ok: 0, echo: false };   // a new run
    e.last = t; e.n++;
    // its distance to the nearest tick of ours
    var best = null, i, dl;
    for (i = sentAt.length - 1; i >= 0; i--) { dl = t - sentAt[i]; if (best == null || Math.abs(dl) < Math.abs(best)) best = dl; }
    if (best != null && e.offs.length < 512) e.offs.push(best);
    if (t - e.w0 < Math.max(2000, 96 * p) || e.offs.length < 8) return;
    // one look: its pace against ours, how steady it is, and where it sits between our ticks
    var mine = sentN - e.s0, med = median(e.offs), mad = 0, bad;
    for (i = 0; i < e.offs.length; i++) mad += Math.abs(e.offs[i] - med);
    mad /= e.offs.length;
    bad = Math.abs(e.n - mine) > Math.max(6, 0.06 * mine) || mad > p / 5;
    if (e.ep !== epoch) { e.acc = 0; e.prev = null; e.ep = epoch; }   // our own ticks moved in between: no verdict on the drift
    else if (e.prev != null) {
      var st = med - e.prev;
      st -= Math.round(st / p) * p;
      e.acc += st;
      if (Math.abs(e.acc) > p / 3) bad = true;
    }
    e.prev = med;
    e.bad = bad ? e.bad + 1 : 0;
    e.own = e.bad >= 2;
    e.ok = bad ? 0 : e.ok + 1;
    e.echo = e.ok >= 2;        // our own ticks: a device passes them on
    e.w0 = t; e.s0 = sentN; e.n = 0; e.offs.length = 0;
    watch(t);
  });
  // the inputs that deliver a clock of their own right now
  function heard(t) {
    t = t == null ? now() : t;
    var list = [];
    if (run.on) for (var k in ext) if (ext[k].own && t - ext[k].last < 2000 && t >= ext[k].last - 50) list.push(k);
    return list.sort();
  }
  // the inputs our own clock comes back on (a device with MIDI Thru on, a box that loops)
  function back(t) {
    t = t == null ? now() : t;
    var list = [];
    if (run.on) for (var k in ext) if (ext[k].echo && t - ext[k].last < 2000 && t >= ext[k].last - 50) list.push(k);
    return list.sort();
  }
  function watch(t) {
    // a second clock found while soundLAB sends to the synth: step back (the header's rule)
    if (run.on && has('synth')) { var got = heard(t).filter(plainIn); if (got.length) holdFor(got[0], t == null ? now() : t); }
    var f = heard(t).join('|') + '#' + back(t).join('|');
    if (f !== lastHeard) { lastHeard = f; emit(); }
  }
  // which device an input belongs to: 'synth' (the input the synth answers on), 'helix', ''
  function whose(inName, st, syn) {
    if (syn && (inName === syn.name || (st && st.synth && st.synth['in'] === inName))) return 'synth';
    if (isHelix(inName)) return 'helix';
    return '';
  }

  // ---------------------------------------------------------------- what My gear shows
  function status() {
    var s = sw(), r = R(), st = r && r.status ? r.status() : null, own = owns(), b = Math.round(bpm());
    var rows = [], m = M(), ready = !!(m && m.ready), syn = ready ? synthTarget() : null, hx = helixTarget(), x = X();
    var got = heard(), keeps = { synth: false, helix: false }, others = [];
    got.forEach(function (n) { var w = whose(n, st, syn); if (w && s[w]) keeps[w] = true; else others.push(n); });
    var waits = false;
    if (syn) {
      var label = (st && st.synth && st.synth.label) || 'Synth', on = s.synth && own && run.on && has('synth');
      waits = s.synth && own && !on && held();   // another clock is on the cables: ours is on hold
      rows.push({ kind: 'synth', label: label, on: s.synth, sending: on, keeps: on && keeps.synth, held: waits,
        say: !s.synth ? 'Off' : !own ? 'The other soundLAB window sends it.'
          : waits ? 'On hold: ' + hold.name + ' sends a clock of its own.'
          : on && keeps.synth ? 'Gets soundLAB’s tempo (' + b + '), but keeps its own.' : 'Gets soundLAB’s tempo: ' + b });
    }
    // a Helix without a MIDI port of its own: the port its MIDI IN is plugged into can be named
    // (for someone who has a Helix: Helix Link is on, was used before, or a port was named)
    var linked = !!(st && st.helix && st.helix.link), pick = null;
    if (ready && own && !bridged() && (!hx || hx.mode === 'cable') && (linked || s.helixOut || S.get('hx.bridgeAuto', false) === true)) {
      pick = { want: s.helixOut, options: cablePorts().map(function (q) { return q.name; }) };
    }
    if (hx) {
      var hon = s.helix && own && hx.mode !== 'taps' && run.on && has('helix');
      rows.push({ kind: 'helix', label: 'Helix', on: s.helix, mode: hx.mode, sending: hon, keeps: hon && keeps.helix, pick: pick,
        say: !s.helix ? 'Off' : !own ? 'The other soundLAB window sends it.'
          : hx.mode === 'taps' ? (x && x.armed() ? 'Tempo by taps: four taps after every tempo change.' : 'Tempo by taps, while its output is armed on the Helix page.')
          : hon && keeps.helix ? 'Gets soundLAB’s tempo (' + b + '), but keeps its own.' : 'Gets soundLAB’s tempo: ' + b });
    } else if (pick || linked) {
      // there, but nothing soundLAB sends reaches its tempo yet
      var gone = s.helixOut && pick ? ((m.outputs || []).some(function (q) { return (q.name || '') === s.helixOut; }) ? s.helixOut + ' is the synth’s port now.' : s.helixOut + ' is not connected.') : '';
      rows.push({ kind: 'helix', label: 'Helix', on: false, mode: 'none', fixed: true, sending: false, keeps: false, pick: pick,
        say: gone || 'Its tempo needs a MIDI cable (USB, or MIDI IN). Helix Link cannot set it.' });
    }
    var hints = [];
    rows.forEach(function (row) {
      if (!row.on || row.fixed || row.held) return;
      if (row.kind === 'synth' && /modx|montage/i.test(row.label + ' ' + ((syn && syn.name) || ''))) hints.push('To make the MODX follow: UTILITY > Tempo Settings > MIDI Sync = MIDI. Knob Flash on the same screen switches the Super Knob’s light on or off.');
      else if (row.kind === 'synth' && row.keeps) hints.push('To make it follow, set its tempo sync to external MIDI clock on the device.');
      if (row.kind === 'helix' && (row.mode === 'midi' || row.mode === 'cable')) hints.push('The Helix follows by itself unless Receive MIDI Clock is Off (Global Settings > Tempo/Click). Its TAP light flashes blue while it follows.');
    });
    // our own clock coming back on an input that is not the synth's own: harmless here, but a
    // MIDI box that passes that input on to the synth gives the synth every tick twice
    var echo = rows.some(function (row) { return row.sending; }) ? back().filter(function (n) { return whose(n, st, syn) !== 'synth'; }) : [];
    if (echo.length) hints.push('soundLAB’s clock comes back in on ' + echo.join(' and ') + ': the device plugged in there passes it on. If your synth runs at double speed, switch MIDI Thru and clock sending off on that device.');
    return { on: run.on, bpm: b, owner: own, playing: master || click, rows: rows, hints: hints,
      held: waits ? hold.name : '', foreign: others, back: echo,
      fix: others.length || waits ? 'On a Helix that is Send MIDI Clock (Global Settings > Tempo/Click). On a MODX it is Clock Out (UTILITY > Tempo Settings).' : '' };
  }
  var lastSaid = '';
  function emit() {
    var st = status(), key = JSON.stringify(st);
    if (key === lastSaid) return;
    lastSaid = key;
    App.emit('clock', st);
  }

  ['rig', 'midi:state', 'midihub:out', 'helix:midi'].forEach(function (ev) { App.on(ev, function () { setTimeout(refresh, 0); }); });
  // THE FIRST LOOK, AND A SLOW ONE EVERY 2 s WHILE NOTHING IS SENT. The events above are not
  // enough by themselves: js/midi.js reconnects 50 ms after ITS OWN file ran, and on a slow
  // start that is before this file is read, so 'midi:state' and the rig's 'rig' had no
  // listener here yet and nothing else follows them (a suite under load: gear connected,
  // every condition true, no tick until the next event). The slow look costs a few property
  // reads and also catches any change that comes without an event.
  setTimeout(refresh, 0);
  // (it is also what ends a hold when nothing else is sent: the loop is stopped then)
  setInterval(function () { if (nowFn || run.on) return; cache = null; if (targets().length) refresh(); else said(); }, 2000);
  // a tab that goes away with a device still running stops it
  window.addEventListener('pagehide', function () { if (run.began) { transport(0xFC, now()); run.began = false; } stopLoop(); });
  window.addEventListener('pageshow', function (e) { if (e && e.persisted) refresh(); });

  App.clock = {
    get on() { return run.on; },
    status: status,
    // the switches: set('synth' | 'helix', on); want(kind)
    set: setSw,
    want: function (kind) { return kind === 'synth' || kind === 'helix' ? sw()[kind] : false; },
    // the plain port the Helix's MIDI IN is plugged into: helixOut() reads its name, helixOut(name | '') sets it
    // (false when that port cannot be it); cablePorts() = the names that can
    helixOut: function (name) { return name === undefined ? sw().helixOut : setHelixOut(name); },
    cablePorts: function () { return cablePorts().map(function (q) { return q.name; }); },
    // ticks go to this kind of device right now
    sending: function (kind) { return run.on && (kind ? has(kind) : true); },
    why: why,
    targets: function () { cache = null; return targets().map(function (t) { return { kind: t.kind, name: t.name, mode: t.mode || 'midi' }; }); },
    // the inputs that bring a second clock onto the cables (not a clocked device's own input)
    foreign: function () { return status().foreign; },
    // the input whose clock keeps the synth's clock on hold right now ('' = none)
    held: function () { return status().held; },
    refresh: refresh,
    // test hooks: one look at time t (ms); test({now: fn | null, look: ms}); log(true) keeps a record
    step: step,
    test: function (o) {
      o = o || {};
      if ('now' in o) {
        stopLoop();
        nowFn = typeof o.now === 'function' ? o.now : null;
        run.on = false; run.began = false; run.pend = null; run.go = false; sentAt.length = 0; sentN = 0; ext = Object.create(null); lastHeard = ''; cache = null;
        hold.name = ''; hold.last = -1e12; heldSaid = false; cand.name = ''; cand.t = -1e12;
        if (!nowFn) refresh();
      }
      if (o.look != null) LOOK = o.look;
      return { look: LOOK, loop: LOOP, ppq: PPQ, release: RELEASE };
    },
    log: function (on) { sentLog = on ? [] : null; return sentLog; },
    get sent() { return sentLog; }
  };
  window.SLClock = App.clock;
})();
