/* THE MASTER TRANSPORT (3.0): App.transport / window.SLTransport.
 *
 * Matt: "anything play pause stop record need to be mastered under one key line
 * top bar button." ONE Play / Stop / Record control in the top bar, joined to the
 * key chip, for whatever the app plays. A page keeps its own buttons; this one
 * presses the same thing, and both show the same state.
 *
 * A PAGE HANDS OVER ITS TRANSPORT as a property of the object it gives
 * App.register (read with App.moduleOf(page).transport):
 *
 *   transport: {
 *     label: 'Scale run' | function () -> string,   what Play starts here, in plain words
 *     state: function () -> { playing, paused, recording },
 *     play: function () {},      start or resume: what the page's own Play button does
 *     pause: function () {},     optional; absent = the master stops instead of pausing
 *     stop: function () {},      stop, back to the start
 *     record: function () {},    optional; toggles recording like the page's own Record button
 *     canRecord: function () -> bool,   optional (default: record exists)
 *     canPause: function () -> bool,    optional (default: pause exists); false while what plays
 *                                       cannot pause (a Keys lesson run on the Piano page)
 *     canPlay: function () -> bool      optional (default true); false = nothing to play here
 *                                       right now (Chords with no progression): the click is
 *                                       the target instead
 *   }
 *
 * and says "my state changed" with App.emit('transport:changed', { page: id }).
 * Pages that share one player hand over the SAME object (Neck, Tab, Notation).
 *
 * THE TARGET (what Play, Pause and Record act on):
 *   1. a page transport that plays or records: the page on screen first, then another page;
 *   2. else the transport of the page on screen (idle or paused), when it can play;
 *   3. else the metronome.
 * The click alone is never the target on a page with a transport of its own: there Play starts
 * the page's player (a runner joins the running click), and Stop stops the click with the rest.
 *
 * API   state() -> { playing, paused, recording, owner, target, label, canPause, canRecord }
 *         playing    anything plays, the click included
 *         paused     nothing plays or records and a page transport is paused
 *         owner      who plays or records now (the page on screen first), 'met' when only the
 *                    click runs, else the page whose player is paused, else null
 *         target     who Play acts on: a page id | 'met'
 *       play()   start or resume the target
 *       pause()  pause the target (stop it when it cannot pause)
 *       toggle() play <-> pause
 *       stop()   STOP EVERYTHING: every page transport that plays, records or is paused, the
 *                metronome, then 'transport:claim' { owner: 'master' } (every older transport
 *                stops itself on a foreign claim)
 *       record() toggle recording on the target (when it can record)
 *       of(page) that page's transport object ('met' = the metronome's), or null
 *
 * BUS   'transport:master' { playing, paused, recording, owner, action } whenever playing, paused
 *       or recording changes, whoever caused it (this control, a page's own button, a pedal, a
 *       transport that ended). action = 'play' | 'pause' | 'stop' | 'record'; owner = who plays
 *       now, or who just stopped. One event per change: a Stop that ends three things is one
 *       'stop'. A new owner alone (the click runs, then a runner joins it) sends nothing.
 *
 * THE CONTROL  #tp in .tb-tools, right before the key chip #ctx-btn: #tp-play (Play; Pause while
 *       the target plays; Stop when it cannot pause), #tp-stop (Stop everything), #tp-rec (hidden
 *       unless the target can record). Up to 700 px: #tp-play alone (Stop everything while
 *       anything plays) and #tp-rec; no #tp-stop.
 *
 * No store keys. No sound of its own. Nothing here starts anything by itself.
 */
(function () {
  'use strict';
  if (!window.App) return;

  var MET = 'met';
  var els = {}, last = null, quiet = 0, soonT = null, tickT = null;
  var mq = window.matchMedia ? window.matchMedia('(max-width: 700px)') : null;   // no Stop button of its own

  // ---------------------------------------------------------------- the metronome as a transport
  function metRunning() { var m = App.metronome; return !!(m && m.running && m.running()); }
  var metT = {
    label: 'Metronome',
    state: function () { return { playing: metRunning(), paused: false, recording: false }; },
    // 'met:toggle' is what the key menu's button sends: it also takes the beat from the Jam band
    play: function () { if (!metRunning()) App.emit('met:toggle', {}); },
    stop: function () { if (metRunning() && App.metronome.stop) App.metronome.stop(); }
  };

  // ---------------------------------------------------------------- reading the pages
  function of(page) {
    if (page === MET) return metT;
    var m = page && App.moduleOf ? App.moduleOf(page) : null, t = m && m.transport;
    return t && typeof t.state === 'function' && typeof t.play === 'function' && typeof t.stop === 'function' ? t : null;
  }
  function stateOf(t) {
    var s = null;
    try { s = t.state(); } catch (e) { console.error('transport.state', e); }
    s = s || {};
    return { playing: !!s.playing, paused: !s.playing && !!s.paused, recording: !!s.recording };
  }
  function ask(t, name, dflt) {
    if (typeof t[name] !== 'function') return dflt;
    try { return !!t[name](); } catch (e) { console.error('transport.' + name, e); return false; }
  }
  function canPause(t) { return typeof t.pause === 'function' && ask(t, 'canPause', true); }
  function canRecord(t) { return typeof t.record === 'function' && ask(t, 'canRecord', true); }
  function canPlay(t) { return ask(t, 'canPlay', true); }
  function labelOf(t) {
    var l = t.label;
    try { if (typeof l === 'function') l = l(); } catch (e) { l = ''; }
    return String(l || 'This page');
  }

  // every page transport once (pages that share a player hand over one object), the page on screen first
  function all() {
    var names = App.moduleNames ? App.moduleNames() : [], act = App.active, out = [], seen = [];
    if (act) names = [act].concat(names);
    names.forEach(function (n) {
      var t = of(n);
      if (!t || seen.indexOf(t) !== -1) return;
      seen.push(t);
      out.push({ page: n, t: t, s: stateOf(t) });
    });
    return out;
  }

  function read() {
    var list = all(), act = App.active, metOn = metRunning();
    var live = list.filter(function (x) { return x.s.playing || x.s.recording; });
    var here = list.length && list[0].page === act ? list[0] : null;
    var target = live[0] || (here && (here.s.paused || canPlay(here.t)) ? here : null) || { page: MET, t: metT, s: stateOf(metT) };
    var playing = metOn || live.some(function (x) { return x.s.playing; });
    var recording = live.some(function (x) { return x.s.recording; });
    var held = list.filter(function (x) { return x.s.paused; });
    return {
      playing: playing,
      paused: !playing && !recording && held.length > 0,
      recording: recording,
      owner: live.length ? live[0].page : metOn ? MET : held.length ? held[0].page : null,
      target: target.page,
      label: labelOf(target.t),
      canPause: canPause(target.t),
      canRecord: canRecord(target.t),
      x: target, list: list
    };
  }

  function state() {
    var s = read();
    return { playing: s.playing, paused: s.paused, recording: s.recording, owner: s.owner, target: s.target,
      label: s.label, canPause: s.canPause, canRecord: s.canRecord };
  }

  // ---------------------------------------------------------------- the control
  function compact() { return !!(mq && mq.matches); }

  function name(b, text) {
    if (b.title !== text) { b.title = text; b.setAttribute('aria-label', text); }
  }
  function paint(s) {
    if (!els.tp) return;
    var busy = s.playing || s.recording;
    // what the first button does now: a phone has no Stop button, so there it is Stop while anything plays
    var mode = compact() ? (busy ? 'all' : 'play') : s.x.s.playing ? (s.canPause ? 'pause' : 'stop') : 'play';
    if (els.play.getAttribute('data-tp') !== mode) {
      els.play.setAttribute('data-tp', mode);
      els.play.innerHTML = App.icon(mode === 'play' ? 'play' : mode === 'pause' ? 'pause' : 'stop', 16);
    }
    name(els.play, mode === 'play' ? 'Play: ' + s.label : mode === 'pause' ? 'Pause: ' + s.label : mode === 'stop' ? 'Stop: ' + s.label : 'Stop everything');
    els.play.classList.toggle('on', mode !== 'play');
    els.tp.classList.toggle('live', busy || s.paused);   // Stop has something to stop
    els.tp.setAttribute('data-owner', s.owner || '');
    els.tp.setAttribute('data-target', s.target);
    if (els.rec.hidden !== !s.canRecord) els.rec.hidden = !s.canRecord;
    if (els.tp.parentNode) els.tp.parentNode.classList.toggle('tp-rec', !!s.canRecord);   // the tools keep Record's place free
    name(els.rec, (s.recording ? 'Stop recording: ' : 'Record: ') + s.label);
    els.rec.setAttribute('aria-pressed', String(s.canRecord && s.recording));
    if (!s.playing) els.tp.classList.remove('tick');
  }

  // paint, and tell the bus when playing / paused / recording changed
  function refresh() {
    var s = read();
    paint(s);
    if (quiet) return s;
    var now = { playing: s.playing, paused: s.paused, recording: s.recording, owner: s.owner };
    if (last && (now.playing !== last.playing || now.paused !== last.paused || now.recording !== last.recording)) {
      var action;
      if (now.playing !== last.playing) action = now.playing ? (now.recording && !last.recording ? 'record' : 'play') : now.paused ? 'pause' : 'stop';
      else if (now.recording !== last.recording) action = now.recording || now.playing ? 'record' : 'stop';
      else action = now.paused ? 'pause' : 'stop';
      var was = last;
      last = now;
      App.emit('transport:master', { playing: now.playing, paused: now.paused, recording: now.recording, owner: now.owner || was.owner || null, action: action });
    } else last = now;
    return s;
  }
  // after the code that is running now: a transport sends its claim BEFORE it sets its own flag,
  // and a page's own button changes its state in a later listener of the same click
  function soon() {
    if (soonT) return;
    soonT = setTimeout(function () { soonT = null; refresh(); }, 0);
  }

  // one event per press: the pages repaint us while they start and stop, the bus hears the end result
  function run(fn) {
    quiet++;
    try { fn(read()); } catch (e) { console.error('transport', e); }
    quiet--;
    if (!quiet) refresh();
  }

  function play() { run(function (s) { if (!s.x.s.playing) s.x.t.play(); }); }
  function pause() {
    run(function (s) {
      if (!s.x.s.playing) return;
      if (s.canPause) s.x.t.pause(); else s.x.t.stop();
    });
  }
  function toggle() { if (read().x.s.playing) pause(); else play(); }
  function stop() {
    run(function (s) {
      s.list.forEach(function (x) {
        if (!(x.s.playing || x.s.recording || x.s.paused)) return;
        try { x.t.stop(); } catch (e) { console.error('transport.stop ' + x.page, e); }
      });
      metT.stop();
      App.emit('transport:claim', { owner: 'master' }); // every older transport stops itself on a foreign claim
    });
  }
  function record() { run(function (s) { if (s.canRecord) s.x.t.record(); }); }

  // ---------------------------------------------------------------- wiring
  var CSS =
    // one capsule with the key chip: [ play stop rec | clef key · tempo ]. Its height and border are the
    // top bar's own (--h-ctl, --ctl-border), so the two halves are one piece; the rest is tokens.
    '.tb-tools{--tp-w:34px}' +
    '.tp{display:inline-flex;align-items:stretch;flex:none;box-sizing:border-box;height:var(--h-ctl);margin-right:-6px;' +
      'border:1px solid var(--ctl-border);border-right:0;border-radius:var(--sl-radius-sm) 0 0 var(--sl-radius-sm);' +
      'background:var(--sl-surface-2);transition:border-color var(--sl-dur-fast) var(--sl-ease)}' +
    '#tp + #ctx-btn.ctx-chip{border-radius:0 var(--sl-radius-sm) var(--sl-radius-sm) 0}' +
    '.tp-btn{display:inline-flex;align-items:center;justify-content:center;flex:none;width:var(--tp-w);min-width:0;margin:0;padding:0;' +
      'border:0;border-radius:0;background:transparent;color:var(--sl-ink);font:inherit;cursor:pointer;' +
      '-webkit-tap-highlight-color:transparent;transition:background var(--sl-dur-fast) var(--sl-ease),color var(--sl-dur-fast) var(--sl-ease)}' +
    '.tp-btn:first-child{border-radius:calc(var(--sl-radius-sm) - 1px) 0 0 calc(var(--sl-radius-sm) - 1px)}' +
    '.tp-btn .ic{width:16px;height:16px;pointer-events:none}' +
    '#tp-stop{color:var(--sl-ink-muted)}' +
    '.tp.live #tp-stop{color:var(--sl-ink)}' +
    '#tp-rec{color:var(--sl-bad)}' +
    '@media (hover:hover){.tp-btn:hover{background:var(--sl-accent-soft)}}' +
    '#tp-play.on{background:var(--sl-accent);color:var(--sl-accent-ink);outline-color:var(--sl-accent-ink)}' +
    '#tp-rec[aria-pressed="true"]{background:var(--sl-bad);color:var(--sl-bg);outline-color:var(--sl-bg)}' +
    // the keyboard's focus ring stays inside its own button
    '.tp-btn:focus-visible{outline-offset:-2px}' +
    '.tp-btn:active .ic{transform:translateY(1px)}' +
    // the soft pulse on the beat: the outline of the whole capsule
    '.tp.tick,.tp.tick + #ctx-btn.ctx-chip{border-color:var(--sl-accent-line)}' +
    // touch: wider buttons, and a press a little above or below the capsule still lands on them
    '@media (pointer:coarse){.tb-tools{--tp-w:40px}.tp-btn{position:relative}.tp-btn::after{content:"";position:absolute;inset:-4px 0}}' +
    // Record comes and goes with the page: its place is kept free, so the top bar never changes
    // rows when it does (the tools drop to a second row when the window is too narrow for them)
    '@media (min-width:701px){.tb-tools:not(.tp-rec){padding-left:var(--tp-w)}}' +
    // UP TO 700 px: Play alone (it is Stop while anything plays) where the clef stood, and Record
    // when the page can record
    '@media (max-width:700px){' +
      '#tp-stop{display:none}' +
      '#tp + #ctx-btn.ctx-chip{padding-left:8px}' +
      '#tp + #ctx-btn.ctx-chip > .ic{display:none}' +
    '}' +
    // A PHONE: the row never wraps. The corner buttons keep their size and a long key name gives way first.
    '@media (max-width:640px){' +
      '.tb-tools{--tp-w:30px;flex:1 1 0;min-width:0;justify-content:flex-end}' +
      '.tb-tools > *{flex-shrink:0}' +
      '.tp{margin-right:-2px}' +
      '.tp-btn:first-child::after{left:-6px}' +
      '#tp + #ctx-btn.ctx-chip{flex:0 1 auto;min-width:0;padding:0 15px 0 6px}' +
      '#tp + #ctx-btn.ctx-chip .ctx-key{min-width:0;max-width:none}' +
      '#tp + #ctx-btn.ctx-chip .ctx-caret{right:4px}' +
      // a practice block's countdown or the sounding chord in the row too: it may wrap, as it always did
      '.tb-tools:has(> #ps-chip:not([hidden])){flex:0 1 auto}' +
      'html.chord-live .tb-tools{flex:0 1 auto}' +
    '}' +
    // the narrowest phones: the wordmark gives the key name a little room
    '@media (max-width:400px){.topbar{column-gap:8px}.wordmark{height:19px}}' +
    '@media (prefers-reduced-motion:reduce){.tp,.tp-btn{transition:none}}';

  // ONE PIECE WITH THE KEY CHIP: other modules put their own chips "before the key chip" when they
  // start (a practice block's countdown, the chord that sounds). #tp goes back beside the chip then.
  function dock() {
    var chip = document.getElementById('ctx-btn');
    if (!els.tp || !chip || !chip.parentNode) return;
    if (els.tp.parentNode !== chip.parentNode || els.tp.nextElementSibling !== chip) chip.parentNode.insertBefore(els.tp, chip);
  }

  function wire() {
    els.tp = document.getElementById('tp');
    els.play = document.getElementById('tp-play');
    els.stop = document.getElementById('tp-stop');
    els.rec = document.getElementById('tp-rec');
    if (!els.tp || !els.play || !els.stop || !els.rec) { els = {}; return; }
    App.injectCSS('transport', CSS);
    dock();
    if (window.MutationObserver && els.tp.parentNode) new MutationObserver(dock).observe(els.tp.parentNode, { childList: true });
    els.stop.innerHTML = App.icon('stop', 16);
    els.rec.innerHTML = App.icon('record', 16);
    // blur after a press: Space and the page's own keys keep going to the page
    els.play.addEventListener('click', function () {
      if (compact()) { var s = read(); if (s.playing || s.recording) stop(); else play(); } else toggle();
      this.blur();
    });
    els.stop.addEventListener('click', function () { stop(); this.blur(); });
    els.rec.addEventListener('click', function () { record(); this.blur(); });
  }

  wire();
  App.on('transport:changed', refresh);
  App.on('met:state', refresh);
  App.on('page', refresh);
  App.on('sheet', refresh);
  App.on('transport:claim', soon);
  App.on('jam:stopped', soon);
  App.on('remote', soon);
  // the soft pulse of the capsule while the click runs
  App.on('met:beat', function () {
    if (!els.tp) return;
    els.tp.classList.add('tick');
    if (tickT) clearTimeout(tickT);
    tickT = setTimeout(function () { tickT = null; if (els.tp) els.tp.classList.remove('tick'); }, 110);
  });
  // a safety net for a page that changed its state without saying so: after any press or key, and
  // once a second while something plays or is paused
  ['click', 'change', 'keydown'].forEach(function (ev) { document.addEventListener(ev, soon, true); });
  setInterval(function () {
    if (last && (last.playing || last.paused || last.recording) && !document.hidden) refresh();
  }, 1000);
  if (mq) {
    var onMq = function () { refresh(); };
    if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq);
  }
  refresh();

  App.transport = window.SLTransport = {
    state: state, play: play, pause: pause, toggle: toggle, stop: stop, record: record, of: of,
    refresh: function () { refresh(); }
  };
})();
