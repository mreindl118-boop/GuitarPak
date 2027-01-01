/* soundLAB Gear - BEAT PAD (page 'beatpad', its own tab in Gear; prefix bp-, store bp.*)
 *
 * The owner's Steam Controller as a beat pad: 12 pads (LT LB L4 L5, X Y A B,
 * RT RB R4 R5) in four banks, laid out on the screen the way they sit under the
 * fingers. Sounds are a kit made in the app plus the owner's own files, dropped
 * on a pad. Every sound can follow the clock (Sync), has a beat start marker
 * and a loop length; loops start on the bar. Pad modes: Drums, Notes and Chords
 * in the app key, Clips. Record makes a quantized loop with takes and undo.
 *
 * This file is the PAGE: what is drawn, the gestures, and what each control of
 * the controller, the LUMI and the computer keyboard does. Everything that
 * sounds or is stored is js/beatpad-engine.js (SLBeatEngine); the stretching is
 * js/beatpad-dsp.js. Read docs/BEAT-PAD.md first.
 *
 * RULES THIS PAGE KEEPS
 * - NOTHING AT BOOT: init() builds the DOM only. The kit is made and the sounds
 *   are decoded when the tab is shown. The controller is connected only while
 *   this tab shows and only after Connect was pressed once (bp.linkWanted);
 *   from then on silently on show. On show quiet(true) (Steam lets go of the
 *   controller), 3 s after the tab is left quiet(false). A hidden window (minimized,
 *   covered) keeps it: the beat stops, the controller stays with the Beat Pad (2.8.11).
 * - ONLY WHAT IS THERE: no controller = one calm Connect card; the dials and the
 *   button list come with the controller, the LUMI zones with a LUMI input, the
 *   MIDI out rows with a MIDI output. Nothing is greyed out, it is not shown.
 * - THE LUMI IS READ ONLY HERE: its white keys are extra pads (zones). This page
 *   never sends it anything: no lights, no painter, and it is never offered as
 *   a MIDI output (engine lumiName()).
 * - ONE KEY, ONE TEMPO: the key is the app's (fb.root / fb.scale; the title is a
 *   door to the clef menu), the tempo is met.bpm (Tap writes it for everyone).
 * - Listeners that make sound are registered first (App.on(evt, fn, true)).
 *
 * Test hook: window.SLBeatPad.
 */
(function () {
  'use strict';

  var E = window.SLBeatEngine;
  var root = null, $ = {}, visible = false;
  var link = { linked: false, conn: 'none', reason: null };
  var shift = false, eaten = {}, viewDown = false, viewUsed = false;
  var sel = null;                 // the pad last touched (the editor's pad)
  var gest = {};                  // pointerId -> the gesture on a pad
  var keysDown = {};              // key code -> pad it holds
  var lumiDown = {};              // LUMI note -> pad it holds
  var zoneLo = 48;                // the C the LUMI's 24 keys start on (learned from what it plays)
  var hasLumi = false;
  var raf = 0, dirty = { pads: true, bar: true, loop: true, side: true };
  var dial = { ls: { x: 0, y: 0, on: false }, rs: { x: 0, y: 0, on: false }, lp: { x: 0, y: 0, p: 0, on: false }, rp: { x: 0, y: 0, p: 0, on: false } };
  var dialDirty = true;
  var sheet = null;               // 'ed' | 'setup'
  var ed = { bank: 0, pad: 0, v0: 0, v1: 1, drag: null, gid: 0, onsets: null, pts: {}, pinch: null };
  var filePad = null, quietT = null, fileDrag = 0, lockedShown = false;

  var MODE_LABEL = { drums: 'Drums', notes: 'Notes', chords: 'Chords', clips: 'Clips' };
  // the loop editor's snap (= the recorder's quantize, Setup's same setting)
  var SNAPS = ['8', '16', '32'], SNAP_NAME = { '4': '1/4', '8': '1/8', '8t': '1/8T', '16': '1/16', '16t': '1/16T', '32': '1/32' };
  var MODE_ORDER = { drums: 0, clips: 1, notes: 2, chords: 3 };
  var MODE_HINT = {
    drums: 'Hits play at once. A loop joins on the next bar.',
    notes: 'The notes of the key, low to high.',
    chords: 'The chords of the key.',
    clips: 'Every pad is a loop. It starts on the bar, press again to stop.'
  };
  var MODE_BY_PAD = { 5: 'drums', 6: 'notes', 7: 'chords', 8: 'clips' };   // View + X / Y / A / B
  // THE SHIFT IS VIEW (held). Not Quick Access: Steam always answers the Quick Access and Steam
  // buttons (its menu, its on-screen keyboard) and then takes the controller back from the blank
  // layout (seen on the owner's PC 2026-12-26). View tapped alone = all sound off, on its release.
  var UNDO_PAD = 2;                                                          // View + LB = undo
  var MODE_CAP = { drums: 'X', notes: 'Y', chords: 'A', clips: 'B' };
  var REG_NAME = ['Low', 'Mid', 'High', 'Top'];
  var RATE_LABEL = { '4': '1/4', '8': '1/8', '8t': '1/8T', '16': '1/16', '16t': '1/16T', '32': '1/32' };
  var UNDO_LABEL = { take: 'the last take', clear: 'the cleared loop', length: 'the loop length', load: 'the new sound', remove: 'the removed sound',
    swap: 'the swap', kit: 'the kit reset', edit: 'the last change', 'beat start': 'the beat start', 'loop end': 'the loop end',
    sync: 'the Sync switch', bars: 'the loop length', volume: 'the volume', pitch: 'the pitch' };
  // computer keys, laid out like the pads: 1 Q A Z | W E / S D | 4 R F V
  var KEY_PAD = { Digit1: 1, KeyQ: 2, KeyA: 3, KeyZ: 4, KeyW: 5, KeyE: 6, KeyS: 7, KeyD: 8, Digit4: 9, KeyR: 10, KeyF: 11, KeyV: 12 };
  var WHITE = { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6 };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(name, size) { return App.icon(name, size || 18); }
  function tog(el, cls, on) { if (el && el.classList.contains(cls) !== !!on) el.classList.toggle(cls, !!on); }
  function txt(el, s) { if (el && el.textContent !== s) el.textContent = s; }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function live() { return visible && !document.hidden && App.active === 'beatpad'; }
  function ctl() { return App.controllerLink || null; }
  function toast(msg, ms) { if (App.toast) App.toast(msg, ms); }
  function mark(what) { if (what) dirty[what] = true; else dirty.pads = dirty.bar = dirty.loop = dirty.side = true; }
  // a LUMI keyboard, by its port name (the app's own rule for a LUMI)
  function isLumi(name) { return /lumi/i.test(name || '') && !/modx|montage|helix|stadium|seaboard|lightpad|virtual|loopback|loopmidi|thru|through/i.test(name || ''); }

  // ======================================================================
  // BUILD (DOM only)
  // ======================================================================

  function padHtml(pad) {
    var face = pad >= 5 && pad <= 8, tag = pad <= 12 ? E.PAD_NAMES[pad] : 'Zone ' + (pad - 12);
    return '<div class="bp-pad' + (face ? ' bp-face' : '') + (pad > 12 ? ' bp-zone' : '') + '" data-pad="' + pad + '" role="button" tabindex="0">' +
      '<i class="bp-pad-flash"></i>' +
      (face ? '<span class="bp-pad-big" aria-hidden="true">' + tag + '</span>' : '') +
      '<span class="bp-pad-top"><span class="bp-pad-tag">' + tag + '</span>' +
        '<span class="bp-pad-badge" aria-hidden="true">' + ic('repeat', 13) + '</span>' +
        '<button type="button" class="bp-pad-more" data-more tabindex="-1" aria-label="Edit the sound on ' + tag + '">' + ic('more', 18) + '</button></span>' +
      '<span class="bp-pad-empty" aria-hidden="true">' + ic('plus', 20) + '<em>Drop a sound</em></span>' +
      '<span class="bp-pad-txt"><b class="bp-pad-name"></b><span class="bp-pad-sub"></span></span>' +
      '<i class="bp-pad-prog"></i>' +
    '</div>';
  }
  function dialHtml(id, name) {
    return '<div class="bp-dial" data-dial="' + id + '"><div class="bp-dial-face"><i class="bp-dial-dot"></i></div>' +
      '<div class="bp-dial-txt"><b>' + name + '</b><span class="bp-dial-what"></span><em class="bp-dial-val"></em></div></div>';
  }
  function cheat(keys, what) {
    return '<li><span class="bp-caps">' + keys.map(function (k) { return '<kbd>' + k + '</kbd>'; }).join('') + '</span><span>' + what + '</span></li>';
  }

  function build() {
    var p, h = '<div class="bp" id="bp-root" data-mode="drums">';
    h += '<header class="bp-hero">' +
      '<div class="bp-hero-title"><span class="bp-eyebrow" id="bp-eyebrow"></span><h1 class="bp-h1">Beat Pad</h1></div>' +
      '<div class="bp-hero-clock">' +
        '<button type="button" class="bp-keydoor key-link" data-keylink id="bp-key" title="Change the key"></button>' +
        '<button type="button" class="bp-tap" id="bp-tap" title="Tap the tempo"><b id="bp-bpm">120</b><span>BPM · Tap</span></button>' +
      '</div></header>';
    h += '<div class="bp-bar">' +
      '<div class="bp-modes" role="tablist" aria-label="What the pads play">' +
        E.MODES.map(function (m) {
          return '<button type="button" class="bp-mode" role="tab" data-mode="' + m + '" title="' + MODE_HINT[m] + '"><span>' + MODE_LABEL[m] + '</span><kbd class="bp-cap">' + MODE_CAP[m] + '</kbd></button>';
        }).join('') + '</div>' +
      '<div class="bp-transport">' +
        '<button type="button" class="bp-tbtn bp-play" id="bp-play" aria-pressed="false">' + ic('play', 18) + '<span>Play</span></button>' +
        '<button type="button" class="bp-tbtn bp-rec" id="bp-rec" aria-pressed="false">' + ic('record', 18) + '<span>Record</span></button>' +
        '<button type="button" class="bp-tbtn bp-rep" id="bp-rep" aria-pressed="false" title="Note repeat: a held pad plays again and again in time">' + ic('repeat', 18) + '<span>Repeat</span><b id="bp-rep-rate">1/16</b></button>' +
        '<button type="button" class="bp-tbtn bp-undo" id="bp-undo" disabled>' + ic('undo', 18) + '<span>Undo</span></button>' +
        '<button type="button" class="bp-tbtn bp-setup" id="bp-setup" aria-label="Setup">' + ic('sliders', 18) + '<span>Setup</span></button>' +
      '</div></div>';
    h += '<div class="bp-locked" id="bp-locked" role="status" hidden>Click or tap this page once to turn on sound.</div>';
    h += '<div class="bp-body">';
    h += '<section class="bp-stage" id="bp-stage" aria-label="Pads">' +
      '<div class="bp-stage-head"><div class="bp-banks" role="tablist" aria-label="Bank">' +
        E.BANKS.map(function (b, i) { return '<button type="button" class="bp-bank" role="tab" data-bank="' + i + '">' + b + '</button>'; }).join('') +
        '</div><span class="bp-bankhint" id="bp-bankhint"></span></div>' +
      '<div class="bp-gridwrap" id="bp-gridwrap"><div class="bp-grid" id="bp-grid">';
    for (p = 1; p <= 12; p++) h += padHtml(p);
    h += '</div><div class="bp-count" id="bp-count" aria-hidden="true"></div>' +
      '<div class="bp-dropnote" id="bp-dropnote" aria-hidden="true">' + ic('upload', 22) + '<span>Drop it on a pad</span></div></div>';
    h += '<div class="bp-zones" id="bp-zones" hidden><div class="bp-zones-head"><span class="bp-eyebrow">LUMI keys</span>' +
      '<div class="bp-chips" id="bp-lumiseg" role="group" aria-label="What the LUMI keys play here" hidden><button type="button" class="bp-chip" data-lumi="pads">Pads</button><button type="button" class="bp-chip" data-lumi="synth">Synth</button></div></div>' +
      '<div class="bp-zonerow" id="bp-zonerow"></div></div>';
    h += '<div class="bp-loop" id="bp-loop"><div class="bp-loop-head"><span class="bp-eyebrow">Loop</span>' +
      '<div class="bp-chips" id="bp-patbars" role="group" aria-label="Loop length">' +
        [1, 2, 4].map(function (n) { return '<button type="button" class="bp-chip" data-patbars="' + n + '">' + n + (n === 1 ? ' bar' : ' bars') + '</button>'; }).join('') + '</div>' +
      '<div class="bp-chips" id="bp-snap" role="group" aria-label="Snap to">' +
        SNAPS.map(function (q) { return '<button type="button" class="bp-chip" data-snap="' + q + '" title="Hits and edits land on ' + SNAP_NAME[q] + ' notes">' + SNAP_NAME[q] + '</button>'; }).join('') + '</div>' +
      '<button type="button" class="bp-chip bp-chip-quiet" id="bp-clear">' + ic('trash', 15) + '<span>Clear</span></button></div>' +
      '<div class="bp-roll" id="bp-roll"><div class="bp-roll-ruler" id="bp-ruler" aria-hidden="true"></div>' +
        '<div class="bp-roll-lanes" id="bp-lanes"></div><i class="bp-roll-head" id="bp-playhead" aria-hidden="true"></i></div>' +
      '<p class="bp-roll-hint" id="bp-rollhint"></p></div>';
    h += '<p class="bp-tipline" id="bp-tipline">Drop a WAV, MP3 or M4A file on a pad. Hold a pad to edit its sound, drag it onto another pad to swap, swipe the pads sideways for the next bank.</p>';
    h += '</section>';
    h += '<aside class="bp-side" id="bp-side">' +
      '<section class="bp-card bp-connect" id="bp-connect">' +
        '<div class="bp-connect-art" aria-hidden="true">' + ic('gamepad', 34) + '</div>' +
        '<h2 class="bp-h2">Connect your Steam Controller</h2>' +
        '<p class="bp-p" id="bp-connect-text">Twelve pads under your fingers, the triggers for dynamics, the sticks for bends, the trackpads for the filter and the room.</p>' +
        '<button type="button" class="bp-btn bp-btn-primary" id="bp-connect-btn">Connect</button>' +
        '<p class="bp-hint" id="bp-connect-hint">Controller Link must be running on this PC.</p>' +
      '</section>' +
      '<section class="bp-card bp-ctl" id="bp-ctl" hidden>' +
        '<header class="bp-ctl-head"><i class="bp-livedot" aria-hidden="true"></i><b>Steam Controller</b><span id="bp-ctl-conn"></span></header>' +
        '<div class="bp-dials" id="bp-dials">' + dialHtml('ls', 'Left stick') + dialHtml('rs', 'Right stick') + dialHtml('lp', 'Left pad') + dialHtml('rp', 'Right pad') + '</div>' +
        '<ul class="bp-cheat" id="bp-cheat">' +
          cheat(['D-pad &#9664; &#9654;'], 'Bank') + cheat(['D-pad &#9650;'], 'Play / stop') + cheat(['D-pad &#9660;'], 'Record') +
          cheat(['Menu'], 'Tap tempo') + cheat(['View'], 'Tap: stop all sound') +
          '<li class="bp-cheat-sep"><span class="bp-caps"><kbd>View</kbd></span><span>hold it, then:</span></li>' +
          cheat(['X', 'Y', 'A', 'B'], 'Drums, Notes, Chords, Clips') + cheat(['D-pad &#9650; &#9660;'], 'Key up / down') +
          cheat(['D-pad &#9664; &#9654;'], 'Scale') + cheat(['Menu'], 'Repeat on / off') + cheat(['LB'], 'Undo') +
          '<li class="bp-cheat-sep"><span>Leave the Steam and Quick Access buttons alone while you play: Steam takes the controller back for them.</span></li>' +
        '</ul>' +
      '</section>' +
    '</aside>';
    h += '</div></div>';

    // the sound editor (a bottom sheet)
    h += '<div class="bp-sheet" id="bp-ed" hidden><div class="bp-sheet-back" data-close></div>' +
      '<div class="bp-sheet-card" role="dialog" aria-labelledby="bp-ed-title" tabindex="-1">' +
      '<div class="bp-grab" aria-hidden="true"></div>' +
      '<header class="bp-sheet-head"><div class="bp-sheet-titles"><span class="bp-ed-where" id="bp-ed-where"></span><h2 class="bp-sheet-title" id="bp-ed-title"></h2></div>' +
        '<button type="button" class="bp-iconbtn" id="bp-ed-play" aria-label="Play from the beat start">' + ic('play', 20) + '</button>' +
        '<button type="button" class="bp-btn" data-close>Done</button></header>' +
      '<div class="bp-wave" id="bp-wave"><canvas id="bp-wave-c"></canvas>' +
        '<div class="bp-mark bp-mark-start" id="bp-m-start" role="slider" tabindex="0" aria-label="Beat start"><span>Beat 1</span></div>' +
        '<div class="bp-mark bp-mark-end" id="bp-m-end" role="slider" tabindex="0" aria-label="End"><span>End</span></div>' +
        '<div class="bp-wave-tools"><button type="button" class="bp-chip" id="bp-ed-auto" title="Put the beat start on the first hit">' + ic('wand', 15) + '<span>Auto</span></button>' +
          '<button type="button" class="bp-iconbtn bp-iconbtn-sm" id="bp-ed-zout" aria-label="Zoom out">' + ic('zoomout', 16) + '</button>' +
          '<button type="button" class="bp-iconbtn bp-iconbtn-sm" id="bp-ed-zin" aria-label="Zoom in">' + ic('zoomin', 16) + '</button></div>' +
      '</div>' +
      '<p class="bp-ed-info" id="bp-ed-info"></p>' +
      '<div class="bp-rows">' +
        '<div class="bp-row"><div class="bp-row-txt"><b>Sync</b><span>Follows the tempo. The pitch stays.</span></div>' +
          '<button type="button" class="bp-switch" id="bp-ed-sync" role="switch" aria-checked="false" aria-label="Sync"><i></i></button></div>' +
        '<div class="bp-row" id="bp-ed-barsrow"><div class="bp-row-txt"><b>Loop length</b><span id="bp-ed-barsnote"></span></div>' +
          '<div class="bp-chips" id="bp-ed-bars">' + [1, 2, 4, 8].map(function (n) { return '<button type="button" class="bp-chip" data-bars="' + n + '">' + n + '</button>'; }).join('') + '</div></div>' +
        '<div class="bp-row"><div class="bp-row-txt"><b>Volume</b><span id="bp-ed-volnote"></span></div>' +
          '<input type="range" class="bp-range" id="bp-ed-vol" min="0" max="150" step="1" aria-label="Volume"></div>' +
        '<div class="bp-row"><div class="bp-row-txt"><b>Pitch</b><span id="bp-ed-pitchnote"></span></div>' +
          '<input type="range" class="bp-range" id="bp-ed-pitch" min="-12" max="12" step="1" aria-label="Pitch in half steps"></div>' +
      '</div>' +
      '<div class="bp-sheet-foot"><button type="button" class="bp-btn" id="bp-ed-replace">' + ic('upload', 16) + '<span>Another sound</span></button>' +
        '<button type="button" class="bp-btn bp-btn-danger" id="bp-ed-remove">' + ic('trash', 16) + '<span>Remove</span></button></div>' +
      '</div></div>';

    // setup (a bottom sheet of chips and switches)
    h += '<div class="bp-sheet" id="bp-setupsheet" hidden><div class="bp-sheet-back" data-close></div>' +
      '<div class="bp-sheet-card" role="dialog" aria-labelledby="bp-su-title" tabindex="-1">' +
      '<div class="bp-grab" aria-hidden="true"></div>' +
      '<header class="bp-sheet-head"><div class="bp-sheet-titles"><h2 class="bp-sheet-title" id="bp-su-title">Setup</h2></div><button type="button" class="bp-btn" data-close>Done</button></header>' +
      '<div class="bp-rows" id="bp-su-rows"></div></div></div>';

    h += '<input type="file" id="bp-file" accept="audio/*,.wav,.mp3,.m4a,.aac,.ogg,.flac,.aif,.aiff" multiple hidden>';
    h += '<div class="bp-ghost" id="bp-ghost" hidden></div>';
    root.innerHTML = h;

    ['root', 'eyebrow', 'key', 'tap', 'bpm', 'play', 'rec', 'rep', 'rep-rate', 'undo', 'setup', 'locked', 'stage', 'bankhint', 'gridwrap', 'grid', 'count', 'dropnote',
      'zones', 'lumiseg', 'zonerow', 'loop', 'patbars', 'snap', 'clear', 'roll', 'ruler', 'lanes', 'playhead', 'rollhint', 'tipline', 'side', 'connect', 'connect-text', 'connect-btn', 'connect-hint', 'ctl', 'ctl-conn', 'dials',
      'ed', 'ed-where', 'ed-title', 'ed-play', 'wave', 'wave-c', 'm-start', 'm-end', 'ed-auto', 'ed-zout', 'ed-zin', 'ed-info', 'ed-sync', 'ed-barsrow', 'ed-barsnote', 'ed-bars',
      'ed-vol', 'ed-volnote', 'ed-pitch', 'ed-pitchnote', 'ed-replace', 'ed-remove', 'setupsheet', 'su-rows', 'file', 'ghost'
    ].forEach(function (id) { $[id] = document.getElementById('bp-' + id); });
    $.pads = {};
    Array.prototype.forEach.call(root.querySelectorAll('#bp-grid .bp-pad'), function (el) { $.pads[+el.dataset.pad] = el; });
  }

  // ======================================================================
  // PAINT (in place: the same nodes, only text / classes / custom properties)
  // ======================================================================

  function keyName() {
    var r = parseInt(App.store.get('fb.root', 9), 10), s = App.store.get('fb.scale', 'minorPent');
    try { return Theory.keyShort(r, s); } catch (e) { return ''; }
  }
  function paintPad(el, pad) {
    var i = E.padInfo(pad), empty = i.kind === 'empty', pitched = i.kind === 'note' || i.kind === 'chord';
    tog(el, 'empty', empty);
    tog(el, 'pitched', pitched);
    tog(el, 'loop', !!i.loop);
    tog(el, 'queued', i.state === 'queued');
    tog(el, 'playing', i.state === 'playing');
    tog(el, 'stopping', i.state === 'stopping');
    tog(el, 'blocked', !!i.blocked);
    tog(el, 'missing', !!i.missing);
    tog(el, 'busy', !!(i.loading || i.rendering));
    tog(el, 'sel', sel === pad && !empty && !pitched);
    var name = empty ? '' : i.missing ? 'Sound missing' : i.loading ? 'Loading…' : i.label;
    txt(el.querySelector('.bp-pad-name'), name);
    txt(el.querySelector('.bp-pad-sub'), empty ? '' : i.sub || '');
    var col = empty ? 'var(--sl-ink-faint)' : i.color;
    if (el.__col !== col) { el.__col = col; el.style.setProperty('--bp-c', col); }
    var tag = pad <= 12 ? E.PAD_NAMES[pad] : 'LUMI zone ' + (pad - 12);
    var label = tag + ': ' + (empty ? 'empty. Drop a sound here' : name + (i.sub ? ', ' + i.sub : ''));
    if (el.getAttribute('aria-label') !== label) el.setAttribute('aria-label', label);
    if (i.state === 'playing') el.style.setProperty('--bp-pos', (i.pos * 100).toFixed(1) + '%');
  }
  // ONE KEY, ONE SOUND: on this page the LUMI's keys are pads, not the synth's too (js/rig.js taken()). The switch beside
  // "LUMI keys" gives them back to the synth; it is there only while the LUMI plays the synth on the other pages. While
  // soundLAB is out of sight the pads do not listen (live()), so the keys play the synth then: never a silent LUMI.
  function synthKeys() { return App.rig.keysToSynth(); }
  function lumiPads() { return E.model.set.lumi !== 'synth' || !synthKeys(); }
  function setLumi(v) {
    Object.keys(lumiDown).forEach(function (n) { var p = lumiDown[n]; delete lumiDown[n]; if ($.pads[p]) $.pads[p].classList.remove('down'); E.release(p); });
    E.setSetting('lumi', v); mark('pads'); kick();
  }
  function zoneCount() { return hasLumi && lumiPads() ? E.model.set.zones : 0; }
  function paintPads() {
    var p, n = zoneCount();
    for (p = 1; p <= 12; p++) paintPad($.pads[p], p);
    // the LUMI zones: there only with a LUMI
    var choice = hasLumi && synthKeys();
    if ($.zones.hidden !== !hasLumi) $.zones.hidden = !hasLumi;
    if ($.zonerow.hidden !== !n) $.zonerow.hidden = !n;
    if ($.lumiseg.hidden !== !choice) $.lumiseg.hidden = !choice;
    Array.prototype.forEach.call($.lumiseg.children, function (b) { var on = b.dataset.lumi === E.model.set.lumi; tog(b, 'on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    if (n) {
      if ($.zonerow.children.length !== n) {
        var h = '';
        for (p = 13; p < 13 + n; p++) h += padHtml(p);
        $.zonerow.innerHTML = h;
        for (p = 13; p <= 18; p++) delete $.pads[p];
        Array.prototype.forEach.call($.zonerow.children, function (el) { $.pads[+el.dataset.pad] = el; });
      }
      for (p = 13; p < 13 + n; p++) paintPad($.pads[p], p);
    }
  }
  function paintBar() {
    var M = E.model, st = E.state(), bank = E.curBank(), pitched = M.mode === 'notes' || M.mode === 'chords';
    if ($.root.dataset.mode !== M.mode) $.root.dataset.mode = M.mode;
    Array.prototype.forEach.call(root.querySelectorAll('.bp-mode'), function (b) {
      var on = b.dataset.mode === M.mode;
      tog(b, 'on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    Array.prototype.forEach.call(root.querySelectorAll('.bp-bank'), function (b) {
      var on = +b.dataset.bank === bank;
      tog(b, 'on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var count = 0, k;
    for (k in M.slots) if (+k.split(':')[0] === bank && +k.split(':')[1] <= 12) count++;
    txt($.bankhint, pitched ? REG_NAME[bank] + ' register' : count ? count + (count === 1 ? ' sound' : ' sounds') : 'Empty. Drop your sounds here.');
    txt($.eyebrow, MODE_LABEL[M.mode] + ' · ' + (pitched ? REG_NAME[bank].toLowerCase() : 'bank ' + E.BANKS[bank]));
    txt($.key, keyName());
    txt($.bpm, String(st.bpm));
    tog($.play, 'on', st.running);
    $.play.setAttribute('aria-pressed', st.running ? 'true' : 'false');
    var pl = st.running ? 'Stop' : 'Play';
    if ($.play.__l !== pl) { $.play.__l = pl; $.play.innerHTML = ic(st.running ? 'stop' : 'play', 18) + '<span>' + pl + '</span>'; }
    tog($.rec, 'on', st.recording && !st.counting);
    tog($.rec, 'counting', st.counting);
    $.rec.setAttribute('aria-pressed', st.recording ? 'true' : 'false');
    txt($.rec.querySelector('span'), st.counting ? 'Count ' + Math.max(1, st.count) : st.recording ? 'Recording' : 'Record');
    tog($.rep, 'on', st.repeat);
    $.rep.setAttribute('aria-pressed', st.repeat ? 'true' : 'false');
    txt($['rep-rate'], RATE_LABEL[M.set.rep] || '1/16');
    if ($.undo.disabled !== !st.canUndo) $.undo.disabled = !st.canUndo;
    $.undo.title = st.canUndo ? 'Undo ' + (UNDO_LABEL[st.undoLabel] || 'the last change') : 'Nothing to undo';
    tog($.root, 'bp-linked', link.linked && link.conn !== 'none');
    tog($.root, 'bp-shift', shift);
    tog($.root, 'bp-running', st.running);
    tog($.root, 'bp-recording', st.recording && !st.counting);
    tog($.root, 'bp-pitched', pitched);
  }
  // THE LOOP EDITOR (the owner: "clean up the beat recording interface ... visuals on beats, holds
  // ... more like FL Studio and Logic"). A roll: one LANE per pad that is in the loop (+ the pad last
  // played, ready to draw in), the bars and beats as a grid, every hit a block as long as it was held,
  // its velocity in how solid it is, and the playhead. Gestures (pointer events, one undo step each):
  // tap an empty place = a hit there (drag on = longer), tap a hit = gone, drag a hit = move it, drag
  // its right edge = its length. Everything snaps to the Snap chips (= Setup's quantize).
  function laneKey(mode, bank, pad) { return mode + ':' + bank + ':' + pad; }
  function lanesNow() {
    var M = E.model, L = E.state().patBeats, seen = {}, out = [];
    function add(mode, bank, pad) {
      var k = laneKey(mode, bank, pad);
      if (seen[k]) return;
      var info = E.padInfo(pad, mode, bank);
      seen[k] = 1;
      out.push({ key: k, mode: mode, bank: bank, pad: pad, info: info });
    }
    M.pat.events.forEach(function (e) { if (e.b < L) add(e.mode, e.bank, e.pad); });
    if (sel && sel <= 12) { var i = E.padInfo(sel); if (i.kind !== 'empty' && !(i.loop && i.kind === 'sample')) add(M.mode, E.curBank(), sel); }
    // drums by pad; notes and chords high to low, as on a piano roll
    function top(l) { var m = l.info.midi; return m && m.length ? -Math.max.apply(null, m) : 0; }
    out.sort(function (x, y) { return (MODE_ORDER[x.mode] - MODE_ORDER[y.mode]) || (top(x) - top(y)) || (x.bank - y.bank) || (x.pad - y.pad); });
    return out;
  }
  function laneName(l) {
    var n = l.info.label || (l.info.kind === 'empty' ? 'Empty pad' : '');
    var where = l.pad <= 12 ? E.PAD_NAMES[l.pad] : 'LUMI ' + (l.pad - 12);
    var pitched = l.mode === 'notes' || l.mode === 'chords';
    return { name: n || where, sub: where + (pitched ? '' : ' · ' + E.BANKS[l.bank]) };
  }
  var roll = { sig: '', lanes: [], L: 0, drag: false };
  function paintLoop() {
    if (roll.drag) { dirty.loop = true; return; }   // a hit under the finger: paint again when it is let go
    var M = E.model, st = E.state(), L = st.patBeats, bpb = st.bpb, i;
    Array.prototype.forEach.call($.patbars.children, function (b) { tog(b, 'on', +b.dataset.patbars === M.pat.bars); });
    Array.prototype.forEach.call($.snap.children, function (b) { tog(b, 'on', b.dataset.snap === M.set.quant); });
    var lanes = lanesNow();
    roll.lanes = lanes; roll.L = L;
    $.roll.style.setProperty('--bp-beats', L);
    $.roll.style.setProperty('--bp-bpb', bpb);
    // the ruler: bar numbers, beat ticks
    var rsig = L + '/' + bpb;
    if ($.ruler.__sig !== rsig) {
      $.ruler.__sig = rsig;
      var rh = '<span class="bp-roll-corner"></span><span class="bp-ruler-track">';
      for (i = 0; i < L; i++) rh += '<i class="' + (i % bpb === 0 ? 'bar' : 'beat') + '" style="left:' + (i * 100 / L) + '%">' + (i % bpb === 0 ? (i / bpb + 1) : '') + '</i>';
      $.ruler.innerHTML = rh + '</span>';
    }
    // the lanes: rebuilt only when the rows change; the blocks every paint (a few hundred at most)
    var sig = lanes.map(function (l) { return l.key + '=' + l.info.label + l.info.color; }).join('|');
    if (roll.sig !== sig) {
      roll.sig = sig;
      $.lanes.innerHTML = lanes.map(function (l) {
        var nm = laneName(l);
        return '<div class="bp-lane" data-lane="' + l.key + '" style="--bp-c:' + (l.info.color || 'var(--sl-accent)') + '">' +
          '<div class="bp-lane-name"><i class="bp-lane-dot"></i><span class="bp-lane-label">' + esc(nm.name) + '</span><span class="bp-lane-sub">' + esc(nm.sub) + '</span></div>' +
          '<div class="bp-lane-track" data-lane="' + l.key + '"></div></div>';
      }).join('');
    }
    var tracks = {};
    Array.prototype.forEach.call($.lanes.querySelectorAll('.bp-lane-track'), function (t) { tracks[t.dataset.lane] = t; t.__html = ''; });
    M.pat.events.forEach(function (e, idx) {
      if (e.b >= L) return;
      var t = tracks[laneKey(e.mode, e.bank, e.pad)];
      if (!t) return;
      var w = Math.min(e.len, L - e.b);
      t.__html += '<b class="bp-note" data-ev="' + idx + '" title="' + (Math.floor(e.b / bpb) + 1) + '.' + (Math.floor(e.b % bpb) + 1) + ' · velocity ' + e.vel + '" style="left:' + (e.b * 100 / L) + '%;width:' + (w * 100 / L) + '%;--bp-v:' + (e.vel / 127).toFixed(2) + '"><i class="bp-note-end"></i></b>';
    });
    Object.keys(tracks).forEach(function (k) { if (tracks[k].__last !== tracks[k].__html) { tracks[k].__last = tracks[k].__html; tracks[k].innerHTML = tracks[k].__html; } });
    var has = M.pat.events.length > 0;
    if ($.clear.disabled !== !has) $.clear.disabled = !has;
    $.roll.hidden = !lanes.length;
    txt($.rollhint, !lanes.length ? 'Press Record (D-pad down, or Enter) and play: every hit lands here on the beat grid, as long as you held it.'
      : has ? 'Tap a hit to take it out, drag it to move it, drag its right edge to make it longer. Tap an empty spot in a row to add one.'
      : 'Tap the row to draw hits for ' + laneName(lanes[0]).name + ', or press Record and play.');
  }
  function paintSide() {
    var L = ctl(), st = L && L.state ? L.state() : null, ready = link.linked && link.conn !== 'none';
    $.connect.hidden = ready;
    $.ctl.hidden = !ready;
    if (!ready) {
      var wanted = App.store.get('bp.linkWanted', false) === true;
      var running = link.linked && link.conn === 'none';
      // one calm card: what to do, and one line of where things stand
      txt($['connect-btn'], wanted ? 'Look again' : 'Connect');
      $['connect-btn'].hidden = running;
      var hint = 'Controller Link must be running on this PC.';
      if (running) hint = 'Controller Link is running. Switch your controller on.';
      else if (wanted && st && st.text && st.reason && st.reason !== 'off') hint = st.text;
      txt($['connect-hint'], hint);
    } else txt($['ctl-conn'], link.conn === 'usb' ? 'USB cable' : 'Wireless');
    tog($.side, 'bp-side-quiet', !ready);
    var lumi = lumiPresent();
    if (lumi !== hasLumi) { hasLumi = lumi; mark('pads'); }
    dialDirty = true;
  }
  function lumiPresent() {
    try { return !!(App.midi && App.midi.ready && (App.midi.inputs || []).some(function (p) { return isLumi(p.name); })); } catch (e) { return false; }
  }
  var DIAL = {
    ls: function (d) { var s = d.x * E.model.set.bend; return ['Bend', d.on || s ? (s >= 0 ? '+' : '') + s.toFixed(1) + ' st' : 'rest']; },
    rs: function (d) { var v = Math.max(0, d.y); return [v > 0.02 && Math.abs(d.x) < 0.02 ? 'Vibrato' : 'Wide bend', Math.abs(d.x) > 0.02 ? (d.x >= 0 ? '+' : '') + (d.x * 12).toFixed(1) + ' st' : v > 0.02 ? Math.round(v * 100) + ' %' : 'rest']; },
    lp: function (d) { return ['Filter', d.on ? Math.round(80 * Math.pow(250, E.expr().cutoff)) + ' Hz' : 'open']; },
    rp: function (d) { var x = E.expr(); return ['Room · echo', d.on ? Math.round(x.rev * 100) + ' · ' + Math.round(x.dly * 100) + ' %' : 'dry']; }
  };
  function paintDials() {
    if ($.ctl.hidden) return;
    Array.prototype.forEach.call($.dials.children, function (el) {
      var id = el.dataset.dial, d = dial[id], t = DIAL[id](d);
      el.querySelector('.bp-dial-dot').style.transform = 'translate(' + (d.x * 50).toFixed(1) + '%, ' + (-d.y * 50).toFixed(1) + '%)';
      tog(el, 'on', !!d.on || Math.abs(d.x) > 0.02 || Math.abs(d.y) > 0.02);
      el.style.setProperty('--bp-p', (d.p || 0).toFixed(2));
      txt(el.querySelector('.bp-dial-what'), t[0]);
      txt(el.querySelector('.bp-dial-val'), t[1]);
    });
  }
  function frame() {
    raf = 0;
    if (!visible) return;
    if (dirty.pads) { dirty.pads = false; paintPads(); }
    if (dirty.bar) { dirty.bar = false; paintBar(); }
    if (dirty.loop) { dirty.loop = false; paintLoop(); }
    if (dirty.side) { dirty.side = false; paintSide(); }
    if (dialDirty) { dialDirty = false; paintDials(); }
    var st = E.state(), on = st.running && !st.counting;
    if ($.playhead.__on !== on) { $.playhead.__on = on; tog($.playhead, 'on', on); }
    if (on) $.playhead.style.setProperty('--bp-pos', st.pos.toFixed(4));
    if (st.running) {
      // loops: where each one is in its round, and queued / stopping states as they change
      for (var p in $.pads) {
        var el = $.pads[p];
        if (el.classList.contains('loop') || el.classList.contains('queued')) paintPad(el, +p);
      }
      if (st.counting !== frame.counting) { frame.counting = st.counting; dirty.bar = true; }
    }
    if (sheet === 'ed' && ed.playing) paintPlayhead();
    // keep going only while something moves by itself: the beat, a loop, the editor's playhead
    if (st.running || (sheet === 'ed' && ed.playing) || dirty.pads || dirty.bar || dirty.loop || dirty.side || dialDirty) raf = requestAnimationFrame(frame);
  }
  function kick() { if (visible && !raf) raf = requestAnimationFrame(frame); }

  // a pad lights up: on a hit, in its own color, as bright as the hit was hard. A hit of the loop is
  // known a moment before it sounds; one that was taken back by then (Stop, the pad let go) stays dark.
  function flash(pad, vel, when, entry) {
    var el = $.pads[pad];
    if (!el) return;
    var c = E.audio(), ms = c ? (when - c.currentTime) * 1000 : 0;
    function go() {
      if (entry && entry.cancelled) return;
      var f = el.firstChild, top = 0.35 + 0.6 * clamp(vel / 127, 0, 1);
      if (f && f.animate) f.animate([{ opacity: top }, { opacity: 0 }], { duration: 300, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
    }
    if (ms > 12) setTimeout(go, ms); else go();
  }

  // ======================================================================
  // PADS: touch, mouse, drag, swipe, file drop
  // ======================================================================

  function padAt(x, y) {
    var el = document.elementFromPoint(x, y);
    el = el && el.closest ? el.closest('.bp-pad') : null;
    return el && root.contains(el) ? +el.dataset.pad : 0;
  }
  function sampleMode() { var m = E.model.mode; return m === 'drums' || m === 'clips'; }
  function pointerVel(e) {
    var p = e.pressure;
    return e.pointerType !== 'mouse' && p > 0 && p < 1 && p !== 0.5 ? clamp(Math.round(40 + p * 87), 1, 127) : 100;
  }
  function select(pad) { if (sel !== pad) { sel = pad; mark('pads'); mark('loop'); kick(); } }

  function onPadDown(e) {
    if (e.button != null && e.button > 0) return;
    var more = e.target.closest('[data-more]'), el = e.target.closest('.bp-pad');
    if (more) return; // its own click
    if (!el) { startSwipe(e); return; }
    var pad = +el.dataset.pad, info = E.padInfo(pad);
    e.preventDefault();
    try { el.setPointerCapture(e.pointerId); } catch (x) { /* a synthetic event */ }
    var g = gest[e.pointerId] = { pad: pad, el: el, x0: e.clientX, y0: e.clientY, t0: performance.now(), kind: info.kind, empty: info.kind === 'empty', pressed: false };
    if (!g.empty) {
      select(pad);
      g.pressed = !!E.press(pad, pointerVel(e), 'touch');
      el.classList.add('down');
      if (info.kind === 'sample') g.longT = setTimeout(function () {
        if (g.moved || g.done) return;
        g.long = true;                       // held still: the sound's editor
        endPress(g, info.loop);
        openEditor(E.curBank(), pad);
      }, 480);
    }
  }
  function startSwipe(e) { gest[e.pointerId] = { pad: 0, x0: e.clientX, y0: e.clientY, t0: performance.now(), empty: true, bare: true }; }
  function endPress(g, cancel) {
    if (!g.pressed) return;
    g.pressed = false;
    if (g.el) g.el.classList.remove('down');
    if (cancel) E.cancelPress(g.pad); else E.release(g.pad);
  }
  function onPadMove(e) {
    var g = gest[e.pointerId];
    if (!g || g.done) return;
    var dx = e.clientX - g.x0, dy = e.clientY - g.y0, dist = Math.sqrt(dx * dx + dy * dy), dt = performance.now() - g.t0;
    if (!g.moved && dist > 12 && !g.long) {
      g.moved = true;
      clearTimeout(g.longT);
      if ((dt < 240 || g.bare || g.empty) && Math.abs(dx) > Math.abs(dy) * 1.3) g.swipe = true;   // quick and sideways: the next bank
      else if (!g.empty && g.kind === 'sample' && sampleMode()) startDrag(g);                        // slow: carry the sound to another pad
    }
    if (g.swipe && !g.swiped && Math.abs(dx) > 56) {
      g.swiped = true;
      endPress(g, true);
      bankStep(dx < 0 ? 1 : -1, false);
    }
    if (g.drag) moveDrag(g, e);
  }
  function onPadUp(e) {
    var g = gest[e.pointerId];
    if (!g) return;
    delete gest[e.pointerId];
    g.done = true;
    clearTimeout(g.longT);
    if (g.drag) endDrag(g, e);
    endPress(g, false);
    if (g.empty && !g.bare && !g.moved && e.type === 'pointerup') {
      if (sampleMode()) pickFile(g.pad);
    }
  }
  function startDrag(g) {
    g.drag = true;
    endPress(g, true);
    g.el.classList.add('dragsrc');
    $.root.classList.add('bp-dragging');
    var info = E.padInfo(g.pad);
    $.ghost.textContent = info.label;
    $.ghost.style.setProperty('--bp-c', info.color);
    $.ghost.hidden = false;
  }
  function moveDrag(g, e) {
    $.ghost.style.transform = 'translate(' + (e.clientX + 14) + 'px, ' + (e.clientY + 14) + 'px)';
    var over = padAt(e.clientX, e.clientY);
    if (over === g.pad) over = 0;
    if (g.over !== over) {
      if (g.over && $.pads[g.over]) $.pads[g.over].classList.remove('droptarget');
      if (over && $.pads[over]) $.pads[over].classList.add('droptarget');
      g.over = over;
    }
  }
  function endDrag(g, e) {
    $.ghost.hidden = true;
    g.el.classList.remove('dragsrc');
    $.root.classList.remove('bp-dragging');
    if (g.over && $.pads[g.over]) $.pads[g.over].classList.remove('droptarget');
    var to = e.type === 'pointerup' ? padAt(e.clientX, e.clientY) : 0;
    if (to && to !== g.pad && E.swapSlots(E.curBank(), g.pad, to)) {
      select(to);
      toast('Swapped ' + padTag(g.pad) + ' and ' + padTag(to) + '.');
    }
  }
  function padTag(pad) { return pad <= 12 ? E.PAD_NAMES[pad] : 'zone ' + (pad - 12); }

  function bankStep(d, wrap) {
    if (!E.bankStep(d, wrap)) return false;
    var cls = d > 0 ? 'bp-slide-l' : 'bp-slide-r';   // the pads slide in from the side the bank came from
    $.grid.classList.remove('bp-slide-l', 'bp-slide-r');
    void $.grid.offsetWidth; // restart the slide
    $.grid.classList.add(cls);
    rumble('both', 34, 0.45);
    return true;
  }

  // ---- files: dropped from the computer, or picked after a tap on an empty pad ----

  function hasFiles(e) {
    var t = e.dataTransfer && e.dataTransfer.types;
    return !!t && Array.prototype.indexOf.call(t, 'Files') !== -1;
  }
  function clearDropMarks() {
    fileDrag = 0;
    $.root.classList.remove('bp-filedrag');
    Array.prototype.forEach.call(root.querySelectorAll('.bp-pad.drop'), function (el) { el.classList.remove('drop'); });
  }
  function onDragOver(e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    $.root.classList.add('bp-filedrag');
    var el = e.target.closest ? e.target.closest('.bp-pad') : null;
    Array.prototype.forEach.call(root.querySelectorAll('.bp-pad.drop'), function (x) { if (x !== el) x.classList.remove('drop'); });
    if (el) el.classList.add('drop');
  }
  function onDrop(e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    var el = e.target.closest ? e.target.closest('.bp-pad') : null, files = e.dataTransfer.files;
    clearDropMarks();
    loadFiles(files, el ? +el.dataset.pad : 0);
  }
  function freePads(bank, from) {
    var out = [], n = 12 + zoneCount(), p;
    for (p = 1; p <= n; p++) if (p !== from && !E.model.slots[bank + ':' + p]) out.push(p);
    return out;
  }
  function loadFiles(list, pad) {
    var files = Array.prototype.slice.call(list || []).filter(function (f) { return f && f.size > 0; });
    if (!files.length) return Promise.resolve([]);
    if (!sampleMode()) { E.setMode('drums'); toast('Sounds live on the Drums and Clips pads.'); }
    var bank = E.curBank(), free = freePads(bank, pad), targets = [];
    if (pad) targets.push(pad);
    while (targets.length < files.length && free.length) targets.push(free.shift());
    if (!targets.length) { toast('This bank is full. Drop the sound on the pad it should replace.'); return Promise.resolve([]); }
    var left = files.length - targets.length;
    return Promise.all(targets.map(function (p, i) {
      var el = $.pads[p];
      if (el) { el.classList.add('busy'); txt(el.querySelector('.bp-pad-name'), 'Loading…'); el.classList.remove('empty'); }
      return E.assignFile(bank, p, files[i]).then(function (slot) {
        select(p);
        return { pad: p, slot: slot };
      }, function (err) {
        toast((err && err.message) || 'soundLAB cannot read that file.', 5000);
        return null;
      }).then(function (r) { mark('pads'); kick(); return r; });
    })).then(function (res) {
      var ok = res.filter(Boolean);
      if (ok.length === 1) {
        var s = ok[0].slot;
        toast('"' + s.name + '" is on ' + padTag(ok[0].pad) + (s.sync ? '. It follows the tempo as a ' + s.bars + '-bar loop.' : '.'), 3500);
      } else if (ok.length > 1) toast(ok.length + ' sounds loaded.' + (left > 0 ? ' ' + left + ' did not fit in this bank.' : ''), 3500);
      return ok;
    });
  }
  function pickFile(pad) {
    filePad = pad;
    try { $.file.value = ''; $.file.click(); } catch (e) { /* no picker here */ }
  }

  // ======================================================================
  // THE SOUND EDITOR (bottom sheet): waveform, beat start, end, sync, length
  // ======================================================================

  var sheetFocus = null;          // what had the focus before a sheet opened: it gets it back
  function openSheet(name) {
    closeSheet();
    sheet = name;
    var el = name === 'ed' ? $.ed : $.setupsheet, card = el.querySelector('.bp-sheet-card');
    sheetFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    el.hidden = false;
    card.setAttribute('aria-modal', 'true');
    void el.offsetWidth;
    el.classList.add('open');
    document.documentElement.classList.add('bp-sheet-open');
    try { card.focus({ preventScroll: true }); } catch (e) { /* an old engine */ }
    App.emit('sheet', { name: 'bp-' + name, open: true });   // the shell's key chip waits while a sheet is up
  }
  function closeSheet() {
    if (!sheet) return false;
    var el = sheet === 'ed' ? $.ed : $.setupsheet, back = sheetFocus;
    if (sheet === 'ed') { E.stopAudition(ed.bank, ed.pad); ed.playing = null; }
    sheet = null; sheetFocus = null;
    el.classList.remove('open');
    el.querySelector('.bp-sheet-card').removeAttribute('aria-modal');
    el.hidden = true;
    document.documentElement.classList.remove('bp-sheet-open');
    if (back && document.contains(back) && visible) { try { back.focus({ preventScroll: true }); } catch (e) { /* gone */ } }
    App.emit('sheet', { name: 'bp-' + (el === $.ed ? 'ed' : 'setup'), open: false });
    return true;
  }
  function openEditor(bank, pad) {
    var w = E.wave(bank, pad);
    if (!w) { toast('That sound is still loading.'); return false; }
    ed.bank = bank; ed.pad = pad; ed.v0 = 0; ed.v1 = w.dur; ed.onsets = null; ed.drag = null; ed.pts = {}; ed.pinch = null;
    openSheet('ed');
    paintEditor();
    // the hits of the sound, for the marker to snap to (not for a very long file)
    if (w.dur <= 150) setTimeout(function () {
      if (sheet !== 'ed' || ed.bank !== bank || ed.pad !== pad) return;
      var x = E.wave(bank, pad);
      if (!x) return;
      try { ed.onsets = SLBeatDSP.onsets(SLBeatDSP.mixMono(x.chans), x.sr).map(function (s) { return s / x.sr; }); } catch (e) { ed.onsets = null; }
    }, 60);
    return true;
  }
  function edX(t) { return (t - ed.v0) / (ed.v1 - ed.v0) * $.wave.clientWidth; }
  function edT(clientX) {
    var r = $.wave.getBoundingClientRect();
    return ed.v0 + clamp((clientX - r.left) / Math.max(1, r.width), 0, 1) * (ed.v1 - ed.v0);
  }
  function fmtS(s) { return s < 10 ? s.toFixed(3) + ' s' : s.toFixed(2) + ' s'; }
  function paintEditor() {
    if (sheet !== 'ed') return;
    var w = E.wave(ed.bank, ed.pad);
    if (!w) { closeSheet(); return; }
    var s = w.slot, info = E.padInfo(ed.pad, E.model.mode === 'clips' ? 'clips' : 'drums', ed.bank), st = E.state();
    $.ed.style.setProperty('--bp-c', info.color || 'var(--sl-accent)');
    txt($['ed-where'], 'Bank ' + E.BANKS[ed.bank] + ' · ' + padTag(ed.pad));
    txt($['ed-title'], s.name);
    $['ed-sync'].setAttribute('aria-checked', s.sync ? 'true' : 'false');
    $['ed-barsrow'].hidden = !s.sync && E.model.mode !== 'clips';
    Array.prototype.forEach.call($['ed-bars'].children, function (b) { tog(b, 'on', +b.dataset.bars === s.bars); });
    var own = s.bars * st.bpb * 60 / w.region.dur;
    txt($['ed-barsnote'], s.sync ? 'Bars. Its own tempo is ' + own.toFixed(1) + ', it plays at ' + st.bpm + '.' : 'Bars until it starts again.');
    if (document.activeElement !== $['ed-vol']) $['ed-vol'].value = String(Math.round(s.vol * 100));
    txt($['ed-volnote'], Math.round(s.vol * 100) + ' %');
    if (document.activeElement !== $['ed-pitch']) $['ed-pitch'].value = String(s.pitch);
    txt($['ed-pitchnote'], s.pitch === 0 ? 'As recorded' : (s.pitch > 0 ? '+' : '') + s.pitch + (Math.abs(s.pitch) === 1 ? ' half step' : ' half steps'));
    txt($['ed-info'], 'Beat start at ' + fmtS(w.region.s0) + (s.auto ? ' (on the first hit)' : '') + ' · plays ' + fmtS(w.region.dur) + ' of ' + fmtS(w.dur));
    tog($['ed-auto'], 'on', !!s.auto);
    var x0 = edX(w.region.s0), x1 = edX(w.region.s1), W = $.wave.clientWidth;
    $['m-start'].style.transform = 'translateX(' + x0.toFixed(1) + 'px)';
    $['m-end'].style.transform = 'translateX(' + x1.toFixed(1) + 'px)';
    tog($['m-start'], 'off', x0 < -1 || x0 > W + 1);
    tog($['m-end'], 'off', x1 < -1 || x1 > W + 1);
    $['m-start'].setAttribute('aria-valuetext', fmtS(w.region.s0));
    $['m-end'].setAttribute('aria-valuetext', fmtS(w.region.s1));
    drawWave(w, st);
  }
  function drawWave(w, st) {
    var cv = $['wave-c'], dpr = Math.min(2, window.devicePixelRatio || 1), W = $.wave.clientWidth, H = $.wave.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    var g = cv.getContext('2d'), cs = getComputedStyle($.ed);
    var col = (cs.getPropertyValue('--bp-c') || '').trim() || '#888', faint = (cs.getPropertyValue('--sl-ink-faint') || '').trim() || '#666', ink = (cs.getPropertyValue('--sl-ink') || '').trim() || '#fff';
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    var s0 = w.region.s0, s1 = w.region.s1, xa = edX(s0), xb = edX(s1), mid = H / 2, amp = H / 2 - 8;
    g.globalAlpha = 0.1; g.fillStyle = col; g.fillRect(xa, 0, xb - xa, H);
    // the beats of the loop, so the marker can be put where the one is
    var slot = w.slot;
    if (slot.sync || E.model.mode === 'clips') {
      var beats = slot.bars * st.bpb, b;
      for (b = 1; b < beats; b++) {
        var bx = edX(s0 + (s1 - s0) * b / beats);
        g.globalAlpha = b % st.bpb === 0 ? 0.55 : 0.2; g.fillStyle = ink;
        g.fillRect(Math.round(bx), 0, 1, H);
      }
    }
    var span = ed.v1 - ed.v0, spp = span * w.sr / W, pk = w.peaks, n = w.chans[0].length, x;
    for (x = 0; x < W; x++) {
      var a = Math.floor((ed.v0 + span * x / W) * w.sr), bEnd = Math.floor((ed.v0 + span * (x + 1) / W) * w.sr), lo = 1, hi = -1, i, c;
      if (a < 0) a = 0;
      if (bEnd > n) bEnd = n;
      if (bEnd <= a) bEnd = Math.min(n, a + 1);
      if (spp >= pk.block * 2) {
        var p0 = Math.floor(a / pk.block), p1 = Math.min(pk.min.length, Math.ceil(bEnd / pk.block));
        for (i = p0; i < p1; i++) { if (pk.min[i] < lo) lo = pk.min[i]; if (pk.max[i] > hi) hi = pk.max[i]; }
      } else {
        for (c = 0; c < w.chans.length; c++) { var d = w.chans[c]; for (i = a; i < bEnd; i++) { var v = d[i]; if (v < lo) lo = v; if (v > hi) hi = v; } }
      }
      if (lo > hi) continue;
      var t = ed.v0 + span * (x + 0.5) / W, inside = t >= s0 && t <= s1;
      g.globalAlpha = inside ? 0.95 : 0.5; g.fillStyle = inside ? col : faint;
      var y0 = mid - hi * amp, y1 = mid - lo * amp;
      g.fillRect(x, y0, 1, Math.max(1, y1 - y0));
    }
    g.globalAlpha = 1;
  }
  function paintPlayhead() {
    var p = ed.playing, c = E.audio();
    if (!p || !c) return;
    var t = p.from + (c.currentTime - p.at) * p.speed, w = E.wave(ed.bank, ed.pad);
    if (!w || t > w.region.s1) { ed.playing = null; $.wave.style.setProperty('--bp-ph', '-10px'); return; }
    $.wave.style.setProperty('--bp-ph', edX(t).toFixed(1) + 'px');
  }
  function edAudition() {
    var w = E.wave(ed.bank, ed.pad), c = E.audio();
    if (!w || !c) return;
    E.audition(ed.bank, ed.pad);
    var st = E.state(), speed = w.slot.sync ? w.region.dur / (w.slot.bars * st.bpb * 60 / st.bpm) : Math.pow(2, w.slot.pitch / 12);
    ed.playing = { at: c.currentTime, from: w.region.s0, speed: speed };
    kick();
  }
  function edSnap(t) {
    if (!ed.onsets || !ed.onsets.length) return t;
    var px = (ed.v1 - ed.v0) / Math.max(1, $.wave.clientWidth), best = t, bd = 9 * px;
    ed.onsets.forEach(function (o) { var d = Math.abs(o - t); if (d < bd) { bd = d; best = o; } });
    return best;
  }
  function edZoom(f, at) {
    var w = E.wave(ed.bank, ed.pad);
    if (!w) return;
    var span = clamp((ed.v1 - ed.v0) * f, Math.min(w.dur, 0.02), w.dur), centre = at == null ? (w.region.s0 >= ed.v0 && w.region.s0 <= ed.v1 ? w.region.s0 : (ed.v0 + ed.v1) / 2) : at;
    var k = (centre - ed.v0) / (ed.v1 - ed.v0);
    ed.v0 = clamp(centre - span * k, 0, w.dur - span);
    ed.v1 = ed.v0 + span;
    paintEditor();
  }
  function onMarkDown(which, e) {
    e.preventDefault(); e.stopPropagation();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ }
    var w = E.wave(ed.bank, ed.pad);
    ed.drag = { which: which, id: e.pointerId, gid: 'm' + (++ed.gid), grab: w ? edT(e.clientX) - (which === 'start' ? w.region.s0 : w.region.s1) : 0 };
    e.currentTarget.classList.add('drag');
  }
  function onMarkMove(e) {
    var d = ed.drag;
    if (!d || d.id !== e.pointerId) return;
    var t = edT(e.clientX) - d.grab;
    if (d.which === 'start') E.editSlot(ed.bank, ed.pad, { start: edSnap(t), label: 'beat start' }, d.gid);
    else E.editSlot(ed.bank, ed.pad, { end: t, label: 'loop end' }, d.gid);
    d.moved = true;
    paintEditor();
  }
  function onMarkUp(e) {
    var d = ed.drag;
    if (!d || d.id !== e.pointerId) return;
    ed.drag = null;
    $['m-start'].classList.remove('drag'); $['m-end'].classList.remove('drag');
    if (d.moved && d.which === 'start') edAudition(); // hear where the beat starts now
  }
  function onMarkKey(which, e) {
    var step = (e.shiftKey ? 0.01 : 0.001) * (e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0), w = E.wave(ed.bank, ed.pad);
    if (!step || !w) return;
    e.preventDefault(); e.stopPropagation();
    if (which === 'start') E.editSlot(ed.bank, ed.pad, { start: w.region.s0 + step, label: 'beat start' }, 'k' + which);
    else E.editSlot(ed.bank, ed.pad, { end: w.region.s1 + step, label: 'loop end' }, 'k' + which);
    paintEditor();
  }
  // the waveform itself: drag = move the view, two fingers = zoom, a tap = play
  function onWaveDown(e) {
    if (e.target.closest('.bp-mark') || e.target.closest('.bp-wave-tools')) return;
    e.preventDefault();
    try { $.wave.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ }
    ed.pts[e.pointerId] = { x: e.clientX, x0: e.clientX, t0: performance.now() };
    var ids = Object.keys(ed.pts);
    if (ids.length === 2) {
      var a = ed.pts[ids[0]], b = ed.pts[ids[1]];
      ed.pinch = { d: Math.max(20, Math.abs(a.x - b.x)), span: ed.v1 - ed.v0, mid: edT((a.x + b.x) / 2) };
    }
  }
  function onWaveMove(e) {
    var p = ed.pts[e.pointerId];
    if (!p) return;
    var ids = Object.keys(ed.pts), w = E.wave(ed.bank, ed.pad);
    if (!w) return;
    var dx = e.clientX - p.x;
    p.x = e.clientX;
    if (ids.length >= 2 && ed.pinch) {
      var a = ed.pts[ids[0]], b = ed.pts[ids[1]], d = Math.max(20, Math.abs(a.x - b.x));
      var span = clamp(ed.pinch.span * ed.pinch.d / d, Math.min(w.dur, 0.02), w.dur), r = $.wave.getBoundingClientRect();
      var k = clamp(((a.x + b.x) / 2 - r.left) / Math.max(1, r.width), 0, 1);
      ed.v0 = clamp(ed.pinch.mid - span * k, 0, w.dur - span); ed.v1 = ed.v0 + span;
      paintEditor();
    } else if (Math.abs(e.clientX - p.x0) > 5) {
      p.moved = true;
      var span2 = ed.v1 - ed.v0, shift2 = -dx / Math.max(1, $.wave.clientWidth) * span2;
      ed.v0 = clamp(ed.v0 + shift2, 0, w.dur - span2); ed.v1 = ed.v0 + span2;
      paintEditor();
    }
  }
  function onWaveUp(e) {
    var p = ed.pts[e.pointerId];
    if (!p) return;
    delete ed.pts[e.pointerId];
    ed.pinch = null;
    if (!p.moved && e.type === 'pointerup' && performance.now() - p.t0 < 400 && !Object.keys(ed.pts).length) edAudition();
  }

  // ======================================================================
  // SETUP (bottom sheet): chips and switches, only for what is there
  // ======================================================================

  function chips(name, list, cur) {
    return '<div class="bp-chips" role="group">' + list.map(function (o) {
      return '<button type="button" class="bp-chip' + (String(o[0]) === String(cur) ? ' on' : '') + '" data-su="' + name + '" data-v="' + esc(o[0]) + '">' + esc(o[1]) + '</button>';
    }).join('') + '</div>';
  }
  function row(title, note, control, id) {
    return '<div class="bp-row"' + (id ? ' id="' + id + '"' : '') + '><div class="bp-row-txt"><b>' + title + '</b>' + (note ? '<span>' + note + '</span>' : '') + '</div>' + control + '</div>';
  }
  function sw(name, on, label) {
    return '<button type="button" class="bp-switch" role="switch" data-su="' + name + '" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="' + esc(label) + '"><i></i></button>';
  }
  function paintSetup() {
    if (sheet !== 'setup') return;
    var M = E.model, S = M.set, h = '';
    h += row('Record snaps to', 'Where a recorded hit lands.', chips('quant', [['8', '1/8'], ['16', '1/16'], ['16t', '1/16T'], ['32', '1/32']], S.quant));
    h += row('Repeat speed', 'A held pad plays again this often.', chips('rep', E.RATES.map(function (r) { return [r, RATE_LABEL[r]]; }), S.rep));
    h += row('Loops start on', 'When a loop pad is pressed while the beat runs.', chips('launch', [['bar', 'The next bar'], ['beat', 'The next beat']], S.launch));
    h += row('Click while recording', 'The count-in always clicks.', sw('click', S.click, 'Click while recording'));
    var voices = (window.DAW && DAW.SYNTH_PRESETS || []).map(function (p) { return [p.id, p.name]; });
    if (voices.length) h += row('Sound of Notes and Chords', '', chips('voice', voices, S.voice));
    // with Scale Lock on a bent note lands on scale notes only (the engine: voiceBend): say so here, where the bend is set
    h += row('Left stick bends', 'Half steps at the full push.' + (App.scaleLock && App.scaleLock.on ? ' Scale Lock is on: a bent note glides to the next note of the scale.' : ''),
      chips('bend', [[2, '2'], [12, '12']], S.bend), 'bp-su-bend');
    if (hasLumi) h += row('LUMI zones', 'The white keys, in this many groups. Black keys do nothing.', chips('zones', [[4, '4'], [5, '5'], [6, '6']], S.zones), 'bp-su-zones');
    var ports = E.midiPorts();
    if (ports.length) {
      h += row('Send to a MIDI output', 'Off: the pads play in soundLAB only.', chips('midiout', [['', 'Off']].concat(ports.map(function (p) { return [p.id, p.name]; })), M.midi.out), 'bp-su-midi');
      if (M.midi.out) {
        h += row('Send notes and chords', '', sw('midinotes', M.midi.notes, 'Send notes and chords'));
        h += row('Send drum hits', 'Channel 10. Scale Lock filters these too.', sw('mididrums', M.midi.drums, 'Send drum hits'));
        h += row('Keep the sound in soundLAB too', 'Off: what goes out on the cable is silent here.', sw('midiboth', M.midi.both, 'Keep the sound in soundLAB too'));
      }
    } else if (App.midi && App.midi.supported && !App.midi.ready) {
      h += row('MIDI gear', 'A LUMI adds zones, a synth can play the notes.', '<button type="button" class="bp-btn" data-su="midi-on">Connect MIDI</button>', 'bp-su-midion');
    }
    if (link.linked) {
      h += row('Rumble', 'A tick in the grips on every hit.', sw('rumble', S.rumble, 'Rumble'));
      h += row('Controller', (ctl() && ctl().state && ctl().state().text) || 'Linked.', '<button type="button" class="bp-btn" data-su="unlink">Disconnect</button>');
    }
    h += row('Bank A', 'Put the app’s own kit back on its pads.', '<button type="button" class="bp-btn" data-su="kit">Reset the kit</button>');
    $['su-rows'].innerHTML = h;
  }
  function onSetupClick(e) {
    var b = e.target.closest('[data-su]');
    if (!b) return;
    var name = b.dataset.su, v = b.dataset.v, M = E.model;
    if (name === 'quant' || name === 'rep' || name === 'launch' || name === 'voice') E.setSetting(name, v);
    else if (name === 'bend' || name === 'zones') E.setSetting(name, +v);
    else if (name === 'click' || name === 'rumble') E.setSetting(name, b.getAttribute('aria-checked') !== 'true');
    else if (name === 'midiout') E.setMidiOut(v);
    else if (name === 'midinotes') E.setMidiOpt('notes', !M.midi.notes);
    else if (name === 'mididrums') E.setMidiOpt('drums', !M.midi.drums);
    else if (name === 'midiboth') E.setMidiOpt('both', !M.midi.both);
    else if (name === 'midi-on') { try { App.midi.enable().then(function () { mark(); kick(); paintSetup(); }, function () { toast('The browser did not allow MIDI.'); }); } catch (x) { /* no MIDI */ } }
    else if (name === 'unlink') { unlink(); }
    else if (name === 'kit') { E.resetKit(); toast('The kit is back on bank A. Undo brings your pads back.', 3500); }
    paintSetup();
  }

  // ======================================================================
  // THE CONTROLLER
  // ======================================================================

  function rumble(side, ms, amp) {
    var L = ctl();
    if (!L || !link.linked || !E.model.set.rumble) return;
    try { L.rumble(side, ms, amp); } catch (e) { /* the link went away */ }
  }
  function rumbleHit(pad, vel) {
    var L = ctl();
    if (!L || !link.linked || !E.model.set.rumble) return;
    var side = pad <= 4 ? 'l' : 'r';
    try { if (L.hit) L.hit(vel, side); else L.rumble(side, Math.round(10 + 20 * vel / 127), 0.15 + 0.65 * vel / 127); } catch (e) { /* the link went away */ }
  }
  function connect(user) {
    var L = ctl();
    if (!L) { toast('The controller part of soundLAB did not load. Reload the page.'); return false; }
    App.store.set('bp.linkWanted', true);
    clearTimeout(quietT);
    try { L.connect(user ? true : undefined); L.quiet(true); } catch (e) { /* shown by the link's own state */ }
    readLink();
    return true;
  }
  function unlink() {
    var L = ctl();
    App.store.set('bp.linkWanted', false);
    try { if (L) L.disconnect(); } catch (e) { /* already off */ }
    readLink();
  }
  function readLink() {
    var L = ctl(), st = null;
    try { st = L && L.state ? L.state() : null; } catch (e) { st = null; }
    link = { linked: !!(st && st.linked), conn: (st && st.conn) || 'none', reason: st ? st.reason : null };
    if (!link.linked) { shift = false; viewDown = viewUsed = false; resetDials(); }
    mark('side'); mark('bar'); kick();
  }
  function resetDials() {
    dial.ls = { x: 0, y: 0, on: false }; dial.rs = { x: 0, y: 0, on: false };
    dial.lp = { x: 0, y: 0, p: 0, on: false }; dial.rp = { x: 0, y: 0, p: 0, on: false };
    E.expr({ bend: 0, wide: 0, vib: 0, cutoff: 1, res: 0, rev: 0, dly: 0, fb: 0 });
    dialDirty = true;
  }
  // Steam gets the controller back 3 s after this tab is left (not when the window is only hidden)
  function quietSoon() {
    clearTimeout(quietT);
    quietT = setTimeout(function () {
      var L = ctl();
      if (L && !(visible && App.active === 'beatpad')) { try { L.quiet(false); } catch (e) { /* off already */ } }
    }, 3000);
  }
  function setMode(m, how) {
    if (!E.setMode(m)) return;
    rumble('both', 26, 0.4);
    if (how) toast(MODE_LABEL[m] + '. ' + MODE_HINT[m], 2600);
  }
  function doUndo() {
    var label = E.undo();
    toast(label ? 'Undid ' + (UNDO_LABEL[label] || 'the last change') + '.' : 'Nothing to undo.');
    if (label) rumble('both', 22, 0.35);
    if (sheet === 'ed') paintEditor();
  }
  // the browser keeps sound off until the page was clicked once (a controller
  // button does not count for it): say so, once, when a hit stayed silent
  function soundLocked() {
    if (lockedShown) return;
    lockedShown = true;
    $.locked.hidden = false;
  }
  function checkSound() {
    if (lockedShown || E.state().audio) return;
    setTimeout(function () { if (visible && !E.state().audio) soundLocked(); }, 500);
  }

  App.on('ctl:link', function () { readLink(); });
  App.on('ctl:pad', function (d) {
    if (!d || !live()) return;
    var pad = d.pad | 0;
    if (!(pad >= 1 && pad <= 12)) return;
    if (!d.on) {
      if (eaten[pad]) { delete eaten[pad]; return; }
      if ($.pads[pad]) $.pads[pad].classList.remove('down');
      E.release(pad);
      return;
    }
    if (shift) viewUsed = true;
    if (shift && MODE_BY_PAD[pad]) { eaten[pad] = true; setMode(MODE_BY_PAD[pad], true); return; }
    if (shift && pad === UNDO_PAD) { eaten[pad] = true; doUndo(); return; }
    var p = E.press(pad, d.vel || 100, d.src === 'trigger' ? 'trigger' : 'button');
    if ($.pads[pad]) $.pads[pad].classList.add('down');
    if (p && p.kind !== 'empty') { select(pad); rumbleHit(pad, d.vel || 100); }
    checkSound();
  }, true);
  App.on('ctl:press', function (d) { if (d && live()) E.pressure(d.pad | 0, +d.amt || 0); }, true);
  App.on('ctl:btn', function (d) {
    if (!d || !live()) return;
    if (d.name === 'view') {
      // held = the shift; tapped alone (nothing else used while it was down) = all sound off
      if (d.on) { viewDown = true; viewUsed = false; shift = true; mark('bar'); kick(); return; }
      var tapped = viewDown && !viewUsed;
      viewDown = false; shift = false; mark('bar'); kick();
      if (tapped) { E.panic(); rumble('both', 60, 0.5); }
      return;
    }
    if (d.name === 'qa') return;   // Steam's own button: it opens Steam's menu, so the tab gives it no job
    if (!d.on) return;
    if (shift) viewUsed = true;
    if (d.name === 'dleft' || d.name === 'dright') {
      var dir = d.name === 'dright' ? 1 : -1;
      if (shift) { E.scaleStep(dir); toast(keyName()); } else bankStep(dir, true);
    } else if (d.name === 'dup') {
      if (shift) { E.keyStep(1); toast(keyName()); } else { E.toggle(); checkSound(); }
    } else if (d.name === 'ddown') {
      if (shift) { E.keyStep(-1); toast(keyName()); } else { E.record(); checkSound(); }
    } else if (d.name === 'menu') {
      if (shift) { E.setRepeat(!E.model.set.repOn); toast('Repeat ' + (E.model.set.repOn ? 'on, ' + RATE_LABEL[E.model.set.rep] : 'off') + '.'); }
      else { E.tap(); rumble('both', 16, 0.35); }
    }
  }, true);
  App.on('ctl:stick', function (d) {
    if (!d || !live()) return;
    var s = d.side === 'r' ? dial.rs : dial.ls;
    s.x = d.touch === false ? 0 : clamp(+d.x || 0, -1, 1); s.y = d.touch === false ? 0 : clamp(+d.y || 0, -1, 1); s.on = !!d.touch;
    // left: the bend of the range in Setup. Right: a wide bend. Either one up: vibrato.
    E.expr(d.side === 'r' ? { wide: s.x, vib: Math.max(0, dial.ls.y, dial.rs.y) } : { bend: s.x, vib: Math.max(0, dial.ls.y, dial.rs.y) });
    dialDirty = true; kick();
  }, true);
  App.on('ctl:touchpad', function (d) {
    if (!d || !live()) return;
    var s = d.side === 'r' ? dial.rp : dial.lp, on = !!d.touch;
    s.x = on ? clamp(+d.x || 0, -1, 1) : 0; s.y = on ? clamp(+d.y || 0, -1, 1) : 0; s.p = on ? clamp(+d.p || 0, 0, 1) : 0; s.on = on;
    if (d.side === 'r') E.expr(on ? { dly: (s.x + 1) / 2, rev: (s.y + 1) / 2, fb: s.p } : { dly: 0, rev: 0, fb: 0 });   // the room and the echo, while the thumb is on it
    else E.expr(on ? { cutoff: 0.12 + 0.88 * (s.x + 1) / 2, res: clamp((s.y + 1) / 2 * 0.8 + s.p * 0.2, 0, 1) } : { cutoff: 1, res: 0 }); // the filter
    dialDirty = true; kick();
  }, true);

  // ======================================================================
  // THE LUMI: white keys = zones (read only; nothing is ever sent to it)
  // ======================================================================

  function zoneOf(midi) {
    while (midi < zoneLo) zoneLo -= 12;
    while (midi > zoneLo + 23) zoneLo += 12;
    var rel = midi - zoneLo, w = WHITE[rel % 12];
    if (w == null) return -1; // a black key
    return Math.floor((w + 7 * Math.floor(rel / 12)) * E.model.set.zones / 14);
  }
  App.on('midi:note', function (d) {
    if (!d || d.silent || !isLumi(d.port)) return;
    if (!d.on) {
      var held = lumiDown[d.midi];
      if (held) { delete lumiDown[d.midi]; if ($.pads[held]) $.pads[held].classList.remove('down'); E.release(held); }
      return;
    }
    if (!live()) return;
    if (!hasLumi) { hasLumi = true; mark('pads'); kick(); }
    if (!lumiPads()) return;
    var z = zoneOf(d.midi);
    if (z < 0) return;
    var pad = 13 + z;
    lumiDown[d.midi] = pad;
    E.press(pad, d.vel || 100, 'lumi');
    if ($.pads[pad]) $.pads[pad].classList.add('down');
  }, true);
  App.on('midi:state', function () { if (visible) { mark('side'); mark('pads'); kick(); if (sheet === 'setup') paintSetup(); } });
  App.on('rig', function () { if (visible) { mark('pads'); kick(); } });

  // ======================================================================
  // ENGINE EVENTS -> the screen
  // ======================================================================

  App.on('bp:hit', function (d) {
    if (!visible || !d) return;
    var M = E.model, view = M.mode, same = d.mode === view || ((d.mode === 'drums' || d.mode === 'clips') && (view === 'drums' || view === 'clips'));
    if (same && d.bank === E.curBank()) flash(d.pad, d.vel, d.when, d.note);
    if (d.src === 'repeat') { var h = E.held[d.pad]; if (h && (h.src === 'button' || h.src === 'trigger')) rumbleHit(d.pad, Math.min(70, d.vel)); }
    if (d.kind === 'clip' || d.src === 'clip') { mark('pads'); kick(); }
    // a hit played while Record is on went into the loop: the strip shows it on the next frame
    if ((d.src === 'live' || d.src === 'repeat') && E.state().recording) { mark('loop'); kick(); }
  });
  App.on('bp:up', function (d) { if (d && $.pads && $.pads[d.pad] && !Object.keys(gest).some(function (k) { return gest[k].pad === d.pad && gest[k].pressed; })) $.pads[d.pad].classList.remove('down'); });
  App.on('bp:model', function (d) {
    if (!visible) return;
    mark(); kick();
    if (sheet === 'ed') { if (d && (d.what === 'slot' || d.what === 'undo' || d.what === 'kit') && !E.wave(ed.bank, ed.pad)) closeSheet(); else paintEditor(); }
    if (sheet === 'setup' && d && d.what !== 'edit') paintSetup();
  });
  App.on('bp:state', function () { if (visible) { mark('bar'); mark('loop'); mark('pads'); kick(); } });
  App.on('bp:render', function () { if (visible) { mark('pads'); kick(); if (sheet === 'ed') paintEditor(); } });
  App.on('bp:count', function (d) {
    if (!visible || !d) return;
    var c = E.audio(), ms = c ? Math.max(0, (d.when - c.currentTime) * 1000) : 0;
    setTimeout(function () {
      if (!visible) return;
      $.count.textContent = String(d.n);
      if ($.count.animate) $.count.animate([{ opacity: 0.9, transform: 'translate(-50%, -50%) scale(1)' }, { opacity: 0, transform: 'translate(-50%, -50%) scale(1.5)' }], { duration: 420, easing: 'ease-out' });
      rumble('both', d.n === 1 ? 44 : 24, d.n === 1 ? 0.8 : 0.5);
      mark('bar'); kick();
    }, ms);
  });
  App.on('tempo', function () { if (visible) { mark('bar'); kick(); if (sheet === 'ed') setTimeout(paintEditor, 0); } });

  // ======================================================================
  // WIRE (once, in init)
  // ======================================================================

  function wire() {
    $.stage.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.bp-gridwrap, .bp-zonerow')) onPadDown(e);
    });
    window.addEventListener('pointermove', onPadMove);
    window.addEventListener('pointerup', onPadUp);
    window.addEventListener('pointercancel', onPadUp);
    $.stage.addEventListener('click', function (e) {
      var more = e.target.closest('[data-more]');
      if (!more) return;
      var pad = +more.closest('.bp-pad').dataset.pad;
      select(pad);
      openEditor(E.curBank(), pad);
    });
    $.stage.addEventListener('contextmenu', function (e) { if (e.target.closest('.bp-pad')) e.preventDefault(); });
    // a pad that is clicked or tapped does not take the focus: Space stays Play / Stop and
    // Enter stays Record. (Tab still reaches the pads; a pad with the focus plays on Enter / Space.)
    $.stage.addEventListener('mousedown', function (e) { if (e.target.closest('.bp-pad') && !e.target.closest('[data-more]')) e.preventDefault(); });
    $.stage.addEventListener('keydown', function (e) {
      // a pad that has the focus: Enter or Space plays it
      var el = e.target.closest ? e.target.closest('.bp-pad') : null;
      if (!el || e.target !== el || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault(); e.stopPropagation();
      if (e.repeat) return;
      var pad = +el.dataset.pad;
      if (E.padInfo(pad).kind === 'empty') { if (sampleMode()) pickFile(pad); return; }
      select(pad); E.press(pad, 100, 'key');
      setTimeout(function () { E.release(pad); }, 140);
    });

    // files from the computer
    root.addEventListener('dragenter', function (e) { if (hasFiles(e)) { fileDrag++; e.preventDefault(); } });
    root.addEventListener('dragover', onDragOver);
    root.addEventListener('dragleave', function (e) { if (hasFiles(e) && --fileDrag <= 0) clearDropMarks(); });
    root.addEventListener('drop', onDrop);
    // a file dropped beside the pads must not make the browser open it instead of the app
    document.addEventListener('dragover', function (e) { if (visible && App.active === 'beatpad' && hasFiles(e)) e.preventDefault(); });
    document.addEventListener('drop', function (e) { if (visible && App.active === 'beatpad' && hasFiles(e) && !e.defaultPrevented) { e.preventDefault(); clearDropMarks(); } });
    $.file.addEventListener('change', function () {
      var files = $.file.files, pad = filePad;
      filePad = null;
      if (files && files.length) loadFiles(files, pad || 0);
    });

    // the bar
    root.querySelector('.bp-modes').addEventListener('click', function (e) {
      var b = e.target.closest('.bp-mode');
      if (b) { setMode(b.dataset.mode); b.blur(); }
    });
    root.querySelector('.bp-banks').addEventListener('click', function (e) {
      var b = e.target.closest('.bp-bank');
      if (!b) return;
      var d = +b.dataset.bank - E.curBank();
      if (d) bankStep(d, false);
      b.blur();
    });
    $.play.addEventListener('click', function () { E.toggle(); $.play.blur(); });
    $.rec.addEventListener('click', function () { E.record(); $.rec.blur(); });
    $.rep.addEventListener('click', function () { E.setRepeat(!E.model.set.repOn); $.rep.blur(); });
    $.undo.addEventListener('click', function () { doUndo(); $.undo.blur(); });
    $.setup.addEventListener('click', function () { openSheet('setup'); paintSetup(); });
    $.tap.addEventListener('click', function () { E.tap(); $.tap.blur(); });
    $.clear.addEventListener('click', function () { if (E.clearPattern()) toast('Loop cleared. Undo brings it back.'); $.clear.blur(); });
    // ---- the loop editor's gestures (see paintLoop) ----
    $.snap.addEventListener('click', function (e) { var b = e.target.closest('[data-snap]'); if (b) { E.setSetting('quant', b.dataset.snap); b.blur(); mark('loop'); kick(); } });
    var rg = null;
    function rollAt(track, x) { var r = track.getBoundingClientRect(); return clamp((x - r.left) / Math.max(1, r.width), 0, 1) * roll.L; }
    function snapG() { return E.GRID[E.model.set.quant] || 0.25; }
    function place(el, b, len) { el.style.left = (b * 100 / roll.L) + '%'; el.style.width = (Math.min(len, roll.L - b) * 100 / roll.L) + '%'; }
    function sameSpot(x, y) { return x !== y && x.pad === y.pad && x.bank === y.bank && x.mode === y.mode && Math.abs(x.b - y.b) < 1e-6; }
    $.lanes.addEventListener('pointerdown', function (e) {
      if (e.button > 0 || rg) return;
      var track = e.target.closest('.bp-lane-track');
      if (!track) return;
      var lane = null;
      roll.lanes.forEach(function (l) { if (l.key === track.dataset.lane) lane = l; });
      if (!lane) return;
      e.preventDefault();
      try { track.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ }
      var g = snapG(), b = rollAt(track, e.clientX), note = e.target.closest('.bp-note');
      if (note) {
        var ev = E.model.pat.events[+note.dataset.ev];
        if (!ev) return;
        var r = note.getBoundingClientRect(), edge = e.clientX > r.right - Math.max(6, Math.min(14, r.width / 3));
        roll.drag = true;
        rg = { kind: edge ? 'len' : 'move', id: e.pointerId, track: track, el: note, ev: ev, b0: b, x0: e.clientX, nb: ev.b, nl: ev.len, moved: false };
        note.classList.add('drag');
      } else {
        var at = Math.min(roll.L - g, Math.floor(b / g + 1e-9) * g);
        var gh = document.createElement('b');
        gh.className = 'bp-note bp-note-new'; gh.style.setProperty('--bp-v', '0.79');
        track.appendChild(gh); place(gh, at, g);
        roll.drag = true;
        rg = { kind: 'draw', id: e.pointerId, track: track, el: gh, lane: lane, nb: at, nl: g, x0: e.clientX, moved: false };
      }
    });
    $.lanes.addEventListener('pointermove', function (e) {
      if (!rg || e.pointerId !== rg.id) return;
      if (Math.abs(e.clientX - rg.x0) > 4) rg.moved = true;
      if (!rg.moved) return;
      var g = snapG(), b = rollAt(rg.track, e.clientX);
      if (rg.kind === 'move') {
        rg.nb = clamp(Math.round((rg.ev.b + b - rg.b0) / g) * g, 0, roll.L - g);
        place(rg.el, rg.nb, rg.ev.len);
      } else if (rg.kind === 'len') {
        rg.nl = clamp(Math.round((rg.ev.b + rg.ev.len + b - rg.b0) / g) * g - rg.ev.b, g, roll.L - rg.ev.b);
        place(rg.el, rg.ev.b, rg.nl);
      } else {
        rg.nl = clamp(Math.ceil(b / g - 1e-9) * g - rg.nb, g, roll.L - rg.nb);
        place(rg.el, rg.nb, rg.nl);
      }
    });
    function rollEnd(e, cancel) {
      if (!rg || (e && e.pointerId !== rg.id)) return;
      var g0 = rg; rg = null; roll.drag = false;
      g0.el.classList.remove('drag');
      if (cancel) { mark('loop'); kick(); return; }
      if (g0.kind === 'draw') {
        var l = g0.lane;
        E.editPattern('add a hit', function (evs) {
          for (var i = evs.length - 1; i >= 0; i--) if (sameSpot(evs[i], { pad: l.pad, bank: l.bank, mode: l.mode, b: g0.nb })) evs.splice(i, 1);
          evs.push({ b: g0.nb, pad: l.pad, bank: l.bank, mode: l.mode, vel: 100, len: g0.nl });
        });
      } else if (g0.kind === 'move' && !g0.moved) {
        E.editPattern('take a hit out', function (evs) { var i = evs.indexOf(g0.ev); if (i < 0) return false; evs.splice(i, 1); });
      } else if (g0.kind === 'move') {
        E.editPattern('move a hit', function (evs) {
          if (evs.indexOf(g0.ev) < 0 || Math.abs(g0.ev.b - g0.nb) < 1e-6) return false;
          g0.ev.b = g0.nb;
          for (var i = evs.length - 1; i >= 0; i--) if (sameSpot(evs[i], g0.ev)) evs.splice(i, 1);
        });
      } else {
        E.editPattern('a hit\u2019s length', function (evs) { if (evs.indexOf(g0.ev) < 0 || Math.abs(g0.ev.len - g0.nl) < 1e-6) return false; g0.ev.len = g0.nl; });
      }
      mark('loop'); kick();
    }
    $.lanes.addEventListener('pointerup', function (e) { rollEnd(e, false); });
    $.lanes.addEventListener('pointercancel', function (e) { rollEnd(e, true); });
    $.lumiseg.addEventListener('click', function (e) { var b = e.target.closest('[data-lumi]'); if (b) { setLumi(b.dataset.lumi); b.blur(); } });
    $.patbars.addEventListener('click', function (e) { var b = e.target.closest('[data-patbars]'); if (b) { E.setPatBars(+b.dataset.patbars); b.blur(); } });
    $['connect-btn'].addEventListener('click', function () { connect(true); });
    $.locked.addEventListener('pointerdown', function () { $.locked.hidden = true; });
    document.addEventListener('pointerdown', function () { if (lockedShown && !$.locked.hidden) setTimeout(function () { if (E.state().audio) $.locked.hidden = true; }, 300); }, true);

    // sheets
    [$.ed, $.setupsheet].forEach(function (el) {
      el.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) closeSheet(); });
      // Esc closes it from a slider too (the shell keeps keys typed into an input away from the page)
      el.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSheet(); } });
    });
    $['su-rows'].addEventListener('click', onSetupClick);
    $['ed-play'].addEventListener('click', edAudition);
    $['ed-sync'].addEventListener('click', function () {
      var w = E.wave(ed.bank, ed.pad);
      if (w) E.editSlot(ed.bank, ed.pad, { sync: !w.slot.sync, label: 'sync' });
    });
    $['ed-bars'].addEventListener('click', function (e) { var b = e.target.closest('[data-bars]'); if (b) E.editSlot(ed.bank, ed.pad, { bars: +b.dataset.bars, label: 'bars' }); });
    $['ed-vol'].addEventListener('input', function () { E.editSlot(ed.bank, ed.pad, { vol: +$['ed-vol'].value / 100, label: 'volume' }, 'vol' + ed.gid); });
    $['ed-vol'].addEventListener('change', function () { ed.gid++; });
    $['ed-pitch'].addEventListener('input', function () { E.editSlot(ed.bank, ed.pad, { pitch: +$['ed-pitch'].value, label: 'pitch' }, 'pit' + ed.gid); });
    $['ed-pitch'].addEventListener('change', function () { ed.gid++; edAudition(); });
    $['ed-auto'].addEventListener('click', function () { E.editSlot(ed.bank, ed.pad, { auto: true, label: 'beat start' }); edAudition(); });
    $['ed-zin'].addEventListener('click', function () { edZoom(0.5); });
    $['ed-zout'].addEventListener('click', function () { edZoom(2); });
    $['ed-replace'].addEventListener('click', function () { pickFile(ed.pad); });
    $['ed-remove'].addEventListener('click', function () {
      var bank = ed.bank, pad = ed.pad;
      closeSheet();
      if (E.removeSlot(bank, pad)) toast('Removed from ' + padTag(pad) + '. Undo brings it back.', 3500);
    });
    [['start', $['m-start']], ['end', $['m-end']]].forEach(function (m) {
      m[1].addEventListener('pointerdown', function (e) { onMarkDown(m[0], e); });
      m[1].addEventListener('pointermove', onMarkMove);
      m[1].addEventListener('pointerup', onMarkUp);
      m[1].addEventListener('pointercancel', onMarkUp);
      m[1].addEventListener('keydown', function (e) { onMarkKey(m[0], e); });
    });
    $.wave.addEventListener('pointerdown', onWaveDown);
    $.wave.addEventListener('pointermove', onWaveMove);
    $.wave.addEventListener('pointerup', onWaveUp);
    $.wave.addEventListener('pointercancel', onWaveUp);
    $.wave.addEventListener('wheel', function (e) { e.preventDefault(); edZoom(e.deltaY > 0 ? 1.25 : 0.8, edT(e.clientX)); }, { passive: false });
    window.addEventListener('resize', function () { if (sheet === 'ed') paintEditor(); });

    // computer keys held: released on key up, on blur
    document.addEventListener('keyup', function (e) {
      var pad = keysDown[e.code];
      if (!pad) return;
      delete keysDown[e.code];
      if ($.pads[pad]) $.pads[pad].classList.remove('down');
      E.release(pad);
    });
    window.addEventListener('blur', function () {
      Object.keys(keysDown).forEach(function (c) { E.release(keysDown[c]); });
      keysDown = {};
      Object.keys(gest).forEach(function (id) { var g = gest[id]; clearTimeout(g.longT); endPress(g, false); });
      gest = {};
    });
    document.addEventListener('visibilitychange', function () {
      if (!visible) return;
      // hidden (minimized, or covered by another window): the beat stops, but the controller is
      // NOT handed back to Steam. It stays a beat pad while this tab is open (2.8.11, the owner:
      // "it should hold the controls"); leaving the tab, closing Gear or Disconnect give it back.
      if (document.hidden) { E.stop('hidden'); }
      else {
        clearTimeout(quietT);
        var L = ctl();
        if (L && App.store.get('bp.linkWanted', false) === true) { try { L.quiet(true); } catch (e) { /* not linked */ } }
        mark(); kick();
      }
    });
  }

  // ======================================================================
  // THE MODULE
  // ======================================================================

  function init(el) {
    root = el;
    build();
    wire();
  }
  function onShow() {
    visible = true;
    clearTimeout(quietT);
    hasLumi = lumiPresent();
    E.show().then(function () { mark(); kick(); }, function () { mark(); kick(); });
    // the controller: only here, only after Connect was pressed once
    var L = ctl();
    if (L && App.store.get('bp.linkWanted', false) === true) { try { L.connect(); L.quiet(true); } catch (e) { /* its state says why */ } }
    readLink();
    mark(); kick();
  }
  function onHide() {
    visible = false;
    closeSheet();
    clearDropMarks();
    Object.keys(gest).forEach(function (id) { clearTimeout(gest[id].longT); });
    gest = {}; keysDown = {}; lumiDown = {}; shift = false; viewDown = viewUsed = false; eaten = {};
    E.hide();
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    Array.prototype.forEach.call(root.querySelectorAll('.bp-pad.down'), function (el) { el.classList.remove('down'); });
    quietSoon();
    // not linked: stop looking for the helper from the other Gear tabs (it looks again on the next show)
    var L = ctl(); if (L && L.state && !L.state().linked) { try { L.disconnect(); } catch (e) { /* fine */ } }
  }
  function onKey(e) {
    if (e.ctrlKey || e.metaKey) {
      if (!e.altKey && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) { e.preventDefault(); doUndo(); }
      return;
    }
    if (e.altKey) return;
    if (sheet) { if (e.key === 'Escape') { e.preventDefault(); closeSheet(); } return; }
    var t = e.target;
    if (t && t.closest && t.closest('button, [role="switch"], [role="slider"], a, .bp-pad') && (e.key === ' ' || e.key === 'Enter')) return; // that control's own key
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) E.toggle(); return; }
    if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) E.record(); return; }
    if (e.repeat) return;
    if (e.code === 'KeyT') { E.tap(); return; }
    if (e.code === 'BracketLeft') { bankStep(-1, false); return; }
    if (e.code === 'BracketRight') { bankStep(1, false); return; }
    if (e.key === 'Escape') { E.panic(); return; }
    var pad = KEY_PAD[e.code];
    if (!pad || keysDown[e.code]) return;
    e.preventDefault();
    if (E.padInfo(pad).kind === 'empty') return;
    keysDown[e.code] = pad;
    select(pad);
    E.press(pad, 100, 'key');
    if ($.pads[pad]) $.pads[pad].classList.add('down');
  }
  function onBack() { return closeSheet(); }
  function onRemote(action) {
    if (action === 'stop') { if (!E.state().running) return false; E.stop('remote'); return 'Stopped'; }
    if (action === 'next') { var on = E.toggle(); return on ? 'Play' : 'Stopped'; }
    return false;
  }

  // ---- the master transport (the top bar's Play / Stop / Record) ----
  // Play / Stop = the Play button (Space), Record = the Record button (Enter): the same engine calls.
  // Only while the tab shows: the beat never runs on a hidden Beat Pad.
  var transport = {
    label: 'Beat loop',
    state: function () { var st = E.state(); return { playing: !!st.running, paused: false, recording: !!st.recording }; },
    play: function () { if (!visible || E.state().running) return; E.start({}); checkSound(); },
    stop: function () { E.stop('master'); },
    record: function () { if (!visible) return; E.record(); checkSound(); },
    canRecord: function () { return visible; }
  };
  var tpSig = '--';
  App.on('bp:state', function () {
    var st = E.state(), sig = (st.running ? 'p' : '-') + (st.recording ? 'r' : '-');
    if (sig === tpSig) return;
    tpSig = sig;
    App.emit('transport:changed', { page: 'beatpad' });
  });

  App.register('beatpad', { init: init, ownsKeys: function (port) { return live() && isLumi(port) && lumiPads(); }, onShow: onShow, onHide: onHide, onKey: onKey, onBack: onBack, onRemote: onRemote, transport: transport });

  window.SLBeatPad = {
    engine: E,
    state: function () { return { visible: visible, link: link, shift: shift, sheet: sheet, sel: sel, hasLumi: hasLumi, editor: { bank: ed.bank, pad: ed.pad, v0: ed.v0, v1: ed.v1 } }; },
    loadFiles: loadFiles,
    openEditor: openEditor,
    closeSheet: closeSheet,
    openSetup: function () { openSheet('setup'); paintSetup(); },
    connect: connect, unlink: unlink,
    zoneOf: zoneOf,
    isLumi: isLumi,
    paint: function () { mark(); if (visible) { paintPads(); paintBar(); paintLoop(); paintSide(); paintDials(); dirty.pads = dirty.bar = dirty.loop = dirty.side = false; if (sheet === 'ed') paintEditor(); if (sheet === 'setup') paintSetup(); } }
  };
  if (window.App) App.beatPad = window.SLBeatPad;
})();
