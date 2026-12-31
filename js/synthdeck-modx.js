/* soundLAB SYNTH DECK — MODX VIEW (2.3, docs/SYNTH-DECK-MODX.md)
 * More on the Deck's Perform face, blended into the same page (no new tab):
 *   - the Now card shows the REAL Performance name, tempo, Parts, effects
 *     (read from the MODX's edit buffer, MODX Controller's proven 0E 25 00 read)
 *   - SOUND: live waveform, spectrum, L/R meters with peak hold + clip, and
 *     readouts (level, loudest note, bass/mid/treble, stereo width) from the
 *     synth's audio on the shared Sound input (App.audioIn; never routed to the
 *     speakers, so it cannot echo)
 *   - PLAYING: held notes + chord, velocity, the Parts each key plays, mod
 *     wheel, pitch bend, last controller, incoming MIDI clock tempo
 *   - KEYBOARD MAP: each Part's key range over 88 keys; played keys light in
 *     their Part's colour. TAP A PART'S BAR (2.7, the owner: "clicking these
 *     bars should do something to help control them?") = it opens in place:
 *     its two ends become white handles to drag (the Part's lowest and highest
 *     key = Note Limit Low / High), and a row under it holds Mute, Keys (step
 *     each end by a key), Octave and Volume. Same edits, read-back checks and
 *     Ctrl+Z steps as the Parts card; tap the bar again, Done or Esc closes.
 *   - PARTS: one strip per Part (sound name, engine, range) with Volume, Pan,
 *     Mute and Shape (Cutoff, Resonance, Attack, Release, Reverb, Variation),
 *     plus Performance volume + tempo; each edit is read back from the MODX
 *     ("Checked"); Undo puts every value back. Nothing is ever stored.
 *   - Scenes: which Parts sound in each Scene, and the current one
 *   - THE LUMI SHOWS THE ZONES: on the Synth pages (Deck, Live set, Hub), when
 *     the keyboard is split - the Hub's key split or a Performance whose Parts
 *     cover different keys - each LUMI key lights in its Part's colour (the
 *     keyboard map's), through the keybed engine (App.midi.claim + light)
 * Code reuse: window.MODXLib (js/modx-lib.js = the MODX Controller library).
 * Sends ONLY through App.synthDeck.perform.sysex (its allow-list + the deck
 * funnel). The one thing it sends without a tap is the read-only edit-buffer
 * dump request, when the Deck opens on a MODX output and after a program
 * change - it changes nothing on the synth.
 *   - WHICH PARTS THE LUMI PLAYS (2.7): keyParts() = the Parts the MODX's own
 *     keys play (Keyboard Control on, Parts 1-8); js/midihub.js sends a LUMI's
 *     notes to each of their channels (the MODX's Multi mode gives Part N
 *     channel N only). Not read yet, or a program change since: 'all' and a
 *     read starts, from any Synth page.
 *   - A LUMI'S BEND (2.7.5): bendRange(part) = that Part's own Pitch Bend Range
 *     from the read; js/midihub.js sends a LUMI's bend to each Part in its range.
 *   - MOVE THE LUMI (2.8.3): the orange LUMI band on the Keyboard map is a slider
 *     (drag, its arrows, the arrow keys): whole octaves, through SLMidiHub.api.lumiShift.
 * Hook: window.SLDeckModx {mount, state, read, keyParts, bendRange, feedAudio(test)}.
 */
(function () {
  'use strict';

  // Measured on the owner's MODX8+ over a MIDI cable (2026-12-31): the first piece of a read
  // after 99 ms, 453 pieces (31.6 KB) in 10.5 s, never more than 57 ms between two. So a
  // port that sends nothing for FIRST_MS is not the MODX's (its unused USB port kept a read
  // waiting 30 s before 3.0.1).
  var READ_TIMEOUT_MS = 30000, FIRST_MS = 4000, READ_IDLE_MS = 1600, READ_PIECES = 450, CHECK_MS = 1200, SEND_EVERY_MS = 40;
  var KB_LO = 21, KB_HI = 108, SCENE_CC = 92;
  var NN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var WHITE = [1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1];
  var SHAPE = [
    ['cutoff', 'Cutoff', -64, 63, 'Brighter or darker (filter)'],
    ['resonance', 'Resonance', -64, 63, 'Peak at the cutoff: more = squelchier'],
    ['attack', 'Attack', -64, 63, 'How fast the sound starts'],
    ['release', 'Release', -64, 63, 'How long it rings after you let go'],
    ['reverbSend', 'Reverb', 0, 127, 'How much goes to the reverb'],
    ['variationSend', 'Variation', 0, 127, 'How much goes to the Variation effect']
  ];
  var CC_NAMES = { 1: 'Mod wheel', 7: 'Volume', 10: 'Pan', 11: 'Expression', 64: 'Sustain', 71: 'Resonance', 72: 'Release', 73: 'Attack', 74: 'Cutoff', 91: 'Reverb', 93: 'Chorus', 95: 'Super Knob', 92: 'Scene' };
  var CHORDS = [
    [[0, 4, 7], ''], [[0, 3, 7], 'm'], [[0, 3, 6], 'dim'], [[0, 4, 8], 'aug'], [[0, 2, 7], 'sus2'], [[0, 5, 7], 'sus4'],
    [[0, 4, 7, 10], '7'], [[0, 4, 7, 11], 'maj7'], [[0, 3, 7, 10], 'm7'], [[0, 3, 6, 10], 'm7b5'], [[0, 3, 6, 9], 'dim7'],
    [[0, 4, 7, 9], '6'], [[0, 3, 7, 9], 'm6'], [[0, 2, 4, 7], 'add9'], [[0, 3, 7, 11], 'm(maj7)'], [[0, 5, 7, 10], '7sus4'],
    [[0, 7], '5'], [[0, 4], ' (3rd)'], [[0, 3], 'm (3rd)']
  ];

  var S = {
    perf: null, readAt: 0, readFail: '', reading: false, scene: 0, original: {}, checks: {}, sent: {},
    target: 0, held: {}, vel: 0, lastNote: null, bend: 0, mod: 0, lastCC: null, clock: [], clockBpm: 0,
    mapSel: 0                                            // the Part whose bar is open on the Keyboard map (0 = none)
  };
  var collector = null, pending = {}, ctl = {}, autoT = 0, root = null, els = {}, dragging = false, gripDrag = null;
  var snd = { on: false, nodes: null, raf: 0, peak: [-100, -100], hold: [-100, -100], holdT: [0, 0], clipT: 0, msg: '', fake: null, last: null };


  var CSS =
    '.st-face{--dx-p1:#4d7dff;--dx-p2:#ff9a3c;--dx-p3:#34d0e0;--dx-p4:#ff4d4d;--dx-p5:#4cd964;--dx-p6:#b36bff;--dx-p7:#ffd23f;--dx-p8:#ff6fb5}' +
    '.dx-info[hidden],.dx-card[hidden],.dx-scenes[hidden]{display:none}' +
    '.dx-tags{display:flex;flex-wrap:wrap;gap:6px;align-items:center}' +
    '.dx-tag{display:inline-flex;gap:4px;align-items:baseline;padding:4px 10px;border-radius:var(--sl-radius-pill);background:var(--sl-surface-2);border:1px solid var(--sl-line);font-size:12px;color:var(--sl-ink-muted)}' +
    '.dx-tag b{color:var(--sl-ink);font-weight:600}.dx-tag.ok{color:var(--sl-ok)}.dx-tag.warn{color:var(--sl-warn)}.dx-tag.bad{color:var(--sl-bad);max-width:100%;white-space:normal}' +
    '.dx-tags .btn.dx-read{margin-left:auto;min-height:44px}' +
    '.dx-wrap{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:var(--sl-space-3)}' +
    '.dx-wrap>.dx-modx{grid-column:1/-1}' +
    '@media (max-width:899px){.dx-wrap{grid-template-columns:minmax(0,1fr)}}' +
    '.dx-card{padding:14px 16px;display:grid;gap:10px;align-content:start;background:var(--sl-surface);border:1px solid var(--sl-line);border-radius:var(--sl-radius-lg)}' +
    '.dx-head{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}.dx-head .btn.sm{margin-left:auto;min-height:44px}' +
    '.dx-card h3.dx-h{margin:0;font:600 25px/1.05 var(--sl-font-display);letter-spacing:.005em;text-transform:none;color:var(--sl-ink)}' +
    '.dx-sub{font-size:12px;color:var(--sl-ink-muted)}.dx-note{font-size:12px;color:var(--sl-ink-muted);margin:0}' +
    '.dx-lab,.dx-sllab{font:600 12px/1.2 var(--sl-font-body);color:var(--sl-ink-muted)}' +
    '.dx-go.active,.dx-lumibtn.active{background:var(--sl-accent-soft);border-color:var(--sl-accent-line);color:var(--sl-accent-text)}' +
    '.dx-scope{display:grid;grid-template-columns:1fr 1fr;gap:8px}' +
    '.dx-scope canvas{display:block;width:100%;height:150px;border-radius:var(--sl-radius-md);background:var(--sl-bg-raised);border:1px solid var(--sl-line);' +
      'background-image:linear-gradient(var(--sl-line) 1px,transparent 1px),linear-gradient(90deg,var(--sl-line) 1px,transparent 1px);background-size:100% 25%,12.5% 100%}' +
    '.dx-sound:not(.live) .dx-scope canvas{opacity:.55}' +
    '.dx-coach{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;align-items:baseline;padding:10px 14px;border-radius:var(--sl-radius-md);background:var(--sl-accent-soft);border:1px solid var(--sl-accent-line);transition:background .2s}' +
    '.dx-coach b{font:600 18px/1.1 var(--sl-font-cond);color:var(--sl-accent-text)}.dx-coach .dx-who{font-size:12px;color:var(--sl-ink-muted);justify-self:end}' +
    '.dx-coach b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}.dx-coach p{grid-column:1/-1;grid-row:2;margin:0;font-size:15px;line-height:1.4;color:var(--sl-ink)}.dx-coach p.dx-ghost{visibility:hidden;pointer-events:none;user-select:none}.dx-coach em{font-style:normal;font-weight:600;color:var(--sl-accent-text)}' +
    '.dx-hint{grid-column:1/-1;font-size:12px;line-height:1.3;color:var(--sl-ink-muted)}.dx-wide{grid-column:1/-1;margin:0}' +
    '.dx-pad{position:relative;touch-action:none;cursor:crosshair;border-radius:var(--sl-radius-md)}.dx-pad:focus-visible{outline:2px solid var(--sl-accent);outline-offset:2px}' +
    '.dx-pad .dx-dot{position:absolute;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;border:2px solid var(--sl-ink);box-shadow:0 0 0 6px rgba(0,0,0,.25),0 0 18px var(--sl-accent);pointer-events:none;transition:transform .12s}' +
    '.dx-pad.touching .dx-dot{transform:scale(1.35)}.dx-pad.off{cursor:default}.dx-pad.off .dx-dot{display:none}' +
    '.dx-ax{position:absolute;font:600 12px/1 var(--sl-font-body);color:var(--sl-ink);pointer-events:none;padding:3px 6px;border-radius:6px;background:color-mix(in srgb,var(--sl-surface) 80%,transparent)}' +
    '.dx-ax.x{right:6px;bottom:6px}.dx-ax.y{left:6px;top:6px}' +
    '.dx-targets{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.dx-tgt{min-width:44px;min-height:44px;padding:0 12px;border-radius:var(--sl-radius-pill);border:1px solid var(--sl-line-strong);background:var(--sl-surface-2);color:var(--sl-ink);font:600 13px/1 var(--sl-font-body);border-left:4px solid var(--pc,var(--sl-line-strong))}' +
    '.dx-tgt.active{background:var(--sl-accent-soft);border-color:var(--sl-accent-line);color:var(--sl-accent-text)}' +
    '.dx-scope canvas{height:190px}' +
    '.dx-meters{display:grid;grid-template-columns:1fr auto;gap:4px 10px;align-items:center}' +
    '.dx-mrow{grid-column:1;display:grid;grid-template-columns:14px 1fr 44px;gap:8px;align-items:center;font-size:12px;color:var(--sl-ink-muted)}' +
    '.dx-mbar{position:relative;height:8px;border-radius:var(--sl-radius-pill);background:var(--sl-surface-2);overflow:hidden}' +
    '.dx-mbar b{position:absolute;left:0;top:0;bottom:0;width:0;border-radius:inherit;background:linear-gradient(90deg,var(--sl-ok),var(--sl-ok) 70%,var(--sl-warn) 90%,var(--sl-bad))}' +
    '.dx-mbar u{position:absolute;top:0;bottom:0;width:2px;left:0;background:var(--sl-ink)}' +
    '.dx-mrow em{font-style:normal;font-variant-numeric:tabular-nums;text-align:right;color:var(--sl-ink)}' +
    '.dx-clip{grid-column:2;grid-row:1/3;padding:6px 10px;border-radius:var(--sl-radius-sm);border:1px solid var(--sl-line);font:600 12px/1 var(--sl-font-body);color:var(--sl-ink-muted)}' +
    '.dx-clip.on{background:var(--sl-bad);border-color:var(--sl-bad);color:#fff}' +
    '.dx-stats,.dx-playgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}' +
    '@media (min-width:1100px){.dx-stats{grid-template-columns:repeat(4,minmax(0,1fr))}}' +
    '.dx-stats>.dx-note{grid-column:1/-1}' +
    '.dx-tile{display:grid;gap:3px;padding:8px 10px;border-radius:var(--sl-radius-sm);background:var(--sl-surface-2);border-left:3px solid var(--sl-line-strong);min-width:0}' +
    '.dx-tile.big,.dx-tile.wide{grid-column:1/-1}.dx-tile.big{border-left-color:var(--sl-accent)}' +
    '.dx-tv{font:600 20px/1.1 var(--sl-font-cond);color:var(--sl-ink);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:1.1em}.dx-tile.big .dx-tv{font-size:34px}' +
    '.dx-tv small{font-size:12px;color:var(--sl-ink-muted);font-weight:500}.dx-ts{font-size:12px;line-height:1.4;min-height:1.4em;color:var(--sl-ink-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dx-tile.wide .dx-tv{display:flex;gap:4px;align-items:center}' +
    '.dx-vbar,.dx-bbar,.dx-bands{position:relative;display:flex;height:6px;border-radius:var(--sl-radius-pill);background:var(--sl-bg-raised);overflow:hidden;margin-top:2px}' +
    '.dx-vbar b{display:block;height:100%;background:var(--sl-accent)}.dx-bbar b{position:absolute;top:0;bottom:0;background:var(--sl-info)}' +
    '.dx-bbar:after{content:"";position:absolute;left:50%;top:0;bottom:0;width:1px;background:var(--sl-ink-faint)}' +
    '.dx-bands b:nth-child(1){background:var(--sl-deg-1)}.dx-bands b:nth-child(2){background:var(--sl-accent)}.dx-bands b:nth-child(3){background:var(--sl-deg-5)}' +
    '.dx-pchip{display:inline-block;flex:0 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin:2px 0 0;padding:2px 8px;border-radius:var(--sl-radius-pill);font:600 13px/1.4 var(--sl-font-body);background:var(--sl-bg-raised);border-left:4px solid var(--pc)}' +
    '.dx-sndin{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.dx-sndin select{min-height:44px;max-width:280px}' +
    '.dx-map{display:grid;gap:4px}.dx-lanes{display:grid;gap:3px}' +
    '.dx-lane{position:relative;height:20px}.dx-lane i{position:absolute;top:0;bottom:0;border-radius:6px;opacity:.9;overflow:hidden}' +
    '.dx-lane.muted i{opacity:.25}' +
    '.dx-lane i{cursor:pointer;transition:opacity var(--sl-dur-fast) var(--sl-ease),box-shadow var(--sl-dur-fast) var(--sl-ease)}' +
    '.dx-lane i:hover{opacity:1;box-shadow:0 0 0 2px rgba(255,255,255,.5)}.dx-lane.muted i:hover{opacity:.5}' +
    '.dx-lane i:focus-visible{outline:2px solid var(--sl-accent-text);outline-offset:2px}' +
    '.dx-lane.dim i{opacity:.45}.dx-lane.dim.muted i{opacity:.18}' +
    '.dx-lane.sel{height:30px}.dx-lane.sel i{opacity:1;box-shadow:0 0 0 2px #fff}.dx-lane.sel.muted i{opacity:.6}' +
    '.dx-lane.sel span{padding:0 22px;font-size:13px;line-height:30px}' +
    '.dx-grip{position:absolute;top:-5px;bottom:-5px;width:16px;border-radius:5px;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.55);cursor:ew-resize;touch-action:none;z-index:1}' +
        '.dx-grip:before{content:"";position:absolute;top:-10px;bottom:-10px;left:-14px;right:-14px}' +
    '.dx-grip:after{content:"";position:absolute;left:5px;right:5px;top:9px;bottom:9px;border-left:2px solid #0f0d10;border-right:2px solid #0f0d10;opacity:.55}' +
    '.dx-grip:focus-visible{outline:2px solid var(--sl-accent-text);outline-offset:2px}.dx-grip.drag{background:var(--sl-accent)}' +
    '.dx-ledit{display:grid;gap:10px;margin:10px 0 8px;padding:12px 14px;border-radius:var(--sl-radius-md);background:var(--sl-surface-2);border:1px solid var(--sl-line);border-left:4px solid var(--pc)}' +
    '.dx-ledit .dx-ptop .btn.sm{min-height:44px}' +
    '.dx-lerow{display:grid;grid-template-columns:auto auto minmax(180px,1fr);gap:10px 28px;align-items:center}' +
    '@media (max-width:820px){.dx-lerow{grid-template-columns:1fr}}' +
    '.dx-lekeys{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.dx-lekeys .btn.sm{min-width:44px;min-height:44px;padding:0}' +
    '.dx-lekeys b,.dx-octv{min-width:50px;text-align:center;font:600 22px/1 var(--sl-font-cond);font-variant-numeric:tabular-nums;color:var(--sl-ink)}' +
    '.dx-lekeys em{font-style:normal;font-size:13px;color:var(--sl-ink-muted)}' +
    '.dx-lane span{display:block;padding:0 6px;font:600 12px/20px var(--sl-font-body);color:#0f0d10;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.dx-kbd{display:block;width:100%;height:78px}' +
    '.dx-kwrap{position:relative;margin-bottom:30px}' +
    '.dx-kwrap.lumi{margin-bottom:62px}' +
    '.dx-lumiband{position:absolute;top:-4px;bottom:-4px;border:3px solid var(--sl-accent);border-radius:var(--sl-radius-sm);background:var(--sl-accent-soft);cursor:grab;touch-action:none;transition:left .26s var(--sl-ease),width .26s var(--sl-ease)}' +
    '.dx-lumiband.drag{cursor:grabbing}.dx-lumiband:focus-visible{outline:3px solid var(--sl-ink);outline-offset:3px}' +
    '.dx-lumiband[hidden],.dx-lumipill[hidden]{display:none}' +
    '.dx-lumipill{position:absolute;top:100%;margin-top:8px;display:flex;align-items:center;gap:6px;transform:translateX(-50%);transition:left .26s var(--sl-ease)}' +
    '.dx-lumipill b{padding:3px 12px;border-radius:var(--sl-radius-pill);background:var(--sl-accent);color:#0f0d10;font:600 13px/1.4 var(--sl-font-body);white-space:nowrap}' +
    '.dx-lumipill .btn.sm{min-width:44px;min-height:44px;padding:0}' +
    '@media (prefers-reduced-motion:reduce){.dx-lumiband,.dx-lumipill{transition:none}}' +
    '.dx-kw{fill:var(--sl-key-white);stroke:#0f0d10;stroke-width:1}.dx-kb{fill:var(--sl-key-black);stroke:#0f0d10;stroke-width:.6}' +
    '.dx-kw.off{fill:#8f8a84}.dx-kb.off{fill:#3c363e}.dx-kbd rect.lit{stroke:var(--sl-ink);stroke-width:1.5}' +
    '.dx-kl{font:600 7px var(--sl-font-body);fill:#5b5560;text-anchor:middle;pointer-events:none}' +
    '.dx-perfrow{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:14px;align-items:end;padding-bottom:10px;border-bottom:1px solid var(--sl-line)}' +
    '.dx-tempo,.dx-oct{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.dx-tempo b{min-width:40px;text-align:center;font:600 22px/1 var(--sl-font-cond)}.dx-tempo .btn.sm,.dx-oct .btn.sm{min-width:44px;min-height:44px}' +
    '.dx-parts{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px;align-items:start}' +
    '.dx-part{position:relative;display:grid;gap:8px;padding:10px 12px 8px;border-radius:var(--sl-radius-md);background:var(--sl-surface-2);border:1px solid var(--sl-line);border-top:4px solid var(--pc)}' +
    '.dx-part.muted{opacity:.6}' +
    '.dx-ptop{display:flex;gap:8px;align-items:center}.dx-ptop .btn.sm{min-height:40px;padding:0 12px}' +
    '.dx-pnum{flex:0 0 28px;height:28px;border-radius:50%;display:grid;place-items:center;font:600 14px/1 var(--sl-font-body);background:var(--pc);color:#0f0d10}' +
    '.dx-pname{flex:1;min-width:0;display:grid}.dx-pname b{font:600 17px/1.15 var(--sl-font-cond);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dx-pname span{font-size:12px;color:var(--sl-ink-muted)}' +
    '.dx-mute.active{background:var(--sl-bad);border-color:var(--sl-bad);color:#fff}.dx-shape.active{background:var(--sl-accent-soft);border-color:var(--sl-accent-line);color:var(--sl-accent-text)}' +
    '.dx-prow{display:grid;grid-template-columns:1fr 1fr;gap:6px 12px}.dx-pshape{padding-top:6px;border-top:1px dashed var(--sl-line)}' +
    '.dx-sl{display:grid;grid-template-columns:1fr auto;gap:2px 8px;align-items:center}.dx-sl input{grid-column:1/-1;width:100%;margin:0;accent-color:var(--pc,var(--sl-accent));height:26px}' +
    '.dx-slv{grid-row:1;grid-column:2;font:600 13px/1 var(--sl-font-body);font-variant-numeric:tabular-nums;color:var(--sl-ink)}' +
    '.dx-check{font-size:12px;color:var(--sl-ink-muted);min-height:15px}.dx-check.ok{color:var(--sl-ok)}.dx-check.bad{color:var(--sl-bad)}.dx-check.busy{color:var(--sl-warn)}' +
    '.dx-scenes{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:6px}.dx-scenecard .st-scenelab{display:none}.dx-scenecard .st-scene{min-height:52px;font-size:18px}' +
    '.dx-scene{display:flex;gap:3px;justify-content:center;padding:4px 0;border-radius:6px;min-height:14px}.dx-scene.active{background:var(--sl-accent-soft)}' +
    '.dx-scene i{width:7px;height:7px;border-radius:50%}';

  function L() { return window.MODXLib || null; }
  function P() { var d = App.synthDeck; return d && d.perform && d.perform.ready() ? d.perform : null; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function outName() { var p = P(); return p ? (p.now().out || '') : ''; }
  // 3.0: a MODX / MONTAGE is known by what it ANSWERS (js/rig.js asks the Hub's output for
  // its name), not only by its USB port name: the owner's sits behind a MIDI box, on
  // "MIDIOUT3 (U6MIDI Pro)". No answer known: a plain port picked by hand counts while
  // the Hub's Device says Yamaha MODX / MONTAGE.
  function isModx() {
    var n = outName(), yam = App.store.get('midihub.profile', '') === 'yamaha';
    if (/modx|montage/i.test(n)) return true;
    if (!n) return yam && !!S.perf;
    var r = App.rig, rec = r && r.found ? r.found(n) : null;
    if (rec) return rec.kind === 'modx';
    var hub = window.SLMidiHub && SLMidiHub.api, info = hub && hub.outInfo ? hub.outInfo() : null;
    return yam && !!(r && r.plainPort && r.plainPort(n)) && !!(info && info.picked && !info.shared);
  }
  function mName(n) { return NN[n % 12] + (Math.floor(n / 12) - 2); } // the MODX's own names: middle C = C3
  function partColor(p) { return 'var(--dx-p' + (((p - 1) % 8) + 1) + ')'; }
  var PART_HEX = ['#4d7dff', '#ff9a3c', '#34d0e0', '#ff4d4d', '#4cd964', '#b36bff', '#ffd23f', '#ff6fb5'];   // = the --dx-p1..8 colours
  function hex(a) { return Array.prototype.map.call(a, function (b) { return (b < 16 ? '0' : '') + b.toString(16).toUpperCase(); }).join(' '); }
  function db(v) { return v > 1e-5 ? 20 * Math.log10(v) : -100; }
  function onPage() { return App.active === 'deck' && !document.hidden; }

  // ------------------------------------------------------------------ reading the MODX
  var waitRig = false, lastPieces = 0;
  function read() {
    var lib = L(), p = P(), rig = App.rig;
    if (S.reading || !lib || !p || !isModx()) return false;
    if (App.modx && App.modx.yielding()) return false;       // the MODX Wave app reads the MODX (js/modx.js)
    if (!App.midi || !App.midi.sysexOk) { S.readFail = 'The browser did not allow SysEx — press Connect again and allow it'; paintNow(); return false; }
    // it is still being found out which port the MODX is on (js/rig.js, about a second): read there, once that is known
    if (rig && rig.looking && rig.looking()) {
      if (!waitRig) { waitRig = true; rig.settled().then(function () { waitRig = false; if (!S.perf || S.stale || onPage()) read(); }); }
      return true;
    }
    S.reading = true; S.readFail = ''; paintNow();
    var tries = 0, moves = 0, waits = 0, SILENT = 'The MODX did not answer. Is it on? On the MODX, UTILITY › Settings › MIDI I/O must match its cable: USB for the USB cable, MIDI for MIDI cables.';
    (function once() {
      tries++;
      var c = collector = { got: [], started: false, idle: 0, timer: 0, out: outName() };
      c.finish = function (got, why) {
        clearTimeout(c.idle); clearTimeout(c.timer);
        if (collector === c) collector = null;
        var perf = null;
        if (got) { try { perf = lib.readPerformance(got); } catch (e) { console.error('MODX read', e); perf = null; } }
        // the MODX turned out to be on another port: read it there at once (or another device
        // was picked: there is nothing to read there)
        if (!perf && why === 'moved') {
          if (moves < 3 && isModx()) { moves++; tries = 0; once(); }
          else { S.reading = false; paintAll(); }
          return;
        }
        if (!perf && tries < 2 && why !== 'refused') { setTimeout(once, 400); return; }
        S.reading = false;
        if (perf) {
          // another Performance: the old edits (and the Ctrl+Z steps) belonged to the old sound
          if (S.perf && S.perf.name !== perf.name) { undoForget('the sound changed'); S.mapSel = 0; }
          if (!S.perf || S.perf.name !== perf.name) { S.original = {}; S.checks = {}; }
          if (S.mapSel && !perf.parts.some(function (q) { return q.part === S.mapSel; })) S.mapSel = 0;
          S.sent = {};                                   // what the MODX says now is the truth
          S.perf = perf; S.readAt = Date.now(); S.readFail = ''; S.stale = false;
          if (perf.sceneSelect) S.scene = perf.sceneSelect;
          App.emit('deck:modx', { name: perf.name, parts: perf.parts.length });
        } else S.readFail = why === 'refused' ? 'Not sent (check the synth output at the top)' : (why || 'The MODX did not answer');
        paintAll();
      };
      if (!p.sysex(lib.EDIT_BUFFER_REQUEST)) { c.finish(null, 'refused'); return; }
      var silent = function () { c.finish(null, SILENT); };
      (function first() {
        c.timer = setTimeout(function () {
          if (rig && rig.busy && rig.busy() && waits < 8) { waits++; first(); return; }    // another program's read goes first
          silent();
        }, FIRST_MS);
      })();
      c.begun = function () { clearTimeout(c.timer); c.timer = setTimeout(silent, READ_TIMEOUT_MS); };
    })();
    return true;
  }
  // the output changed while a read waits for its first answer (the MODX was found on another port)
  function readElsewhere() { var c = collector; if (c && !c.started && c.out !== outName()) c.finish(null, 'moved'); }
  // how far the read is, in percent (the last read's size, or a usual one)
  function readPct() { var c = collector; return c && c.started ? Math.min(99, Math.round(100 * c.got.length / (lastPieces || READ_PIECES))) : 0; }
  function paintRead() {
    var el = root && root.querySelector('#dx-readpct'); if (!el) return;
    var t = readPct() + ' %'; if (el.textContent !== t) el.textContent = t;
  }
  function collect(d) {
    var c = collector, a = L().bulkAddress(d);
    if (!a) return;
    if (a[0] === 0x0E && a[1] === 0x25 && a[2] === 0x00) { c.got = []; if (!c.started) { c.started = true; c.begun(); } }
    if (!c.started) return;
    c.got.push(Uint8Array.from(d));
    paintRead();
    clearTimeout(c.idle);
    c.idle = setTimeout(function () { c.finish(null, 'The MODX stopped answering in the middle'); }, READ_IDLE_MS);
    if (a[0] === 0x0F && a[1] === 0x25 && a[2] === 0x00) { lastPieces = c.got.length; c.finish(c.got, ''); }
  }
  // the Parts the MODX's own keys play: Keyboard Control on (only Parts 1-8 can have it).
  // The LUMI plays them too (js/midihub.js lumiChannels). null = not a MODX; 'all' = a
  // MODX not read yet, or a program change since (channels 1-8 until this read lands).
  var keyReadAt = 0;
  function keyParts() {
    if (!isModx()) return null;
    if ((!S.perf || S.stale) && !S.reading && Date.now() - keyReadAt > 4000) { keyReadAt = Date.now(); read(); }
    if (!S.perf || S.stale) return 'all';
    return S.perf.parts.filter(function (p) { return p.part <= 8 && p.kbdCtrl; }).map(function (p) { return p.part; });
  }
  // a Part's own pitch bend range {up, down (half steps, down <= 0), on = Receive Pitch
  // Bend}, from the read: js/midihub.js sizes a LUMI's bend to it (2.7.5). null = not a
  // MODX, not read yet, or a program change since (the Hub then takes the MODX's +/-2)
  function bendRange(part) {
    if (!isModx() || !S.perf || S.stale) return null;
    var p = S.perf.parts.filter(function (q) { return q.part === part; })[0];
    if (!p || p.bendUp == null || p.bendDown == null) return null;
    return { up: p.bendUp, down: p.bendDown, on: p.receiveBend !== false };
  }
  function autoRead(ms) {
    clearTimeout(autoT);
    autoT = setTimeout(function () {
      if (dragging || gripDrag || S.reading) { autoRead(1500); return; }
      if (App.active === 'deck') read();
    }, ms);
  }
  function isParamChange(d) { return d.length >= 11 && d[0] === 0xF0 && d[1] === 0x43 && (d[2] & 0xF0) === 0x10 && d[3] === 0x7F && d[4] === 0x1C && d[5] === 0x07; }
  function ask(t) {
    var key = hex(t.address), p = P();
    return new Promise(function (resolve) {
      if (pending[key]) { clearTimeout(pending[key].timer); pending[key].resolve(null); }
      var w = pending[key] = { resolve: resolve, timer: setTimeout(function () { delete pending[key]; resolve(null); }, CHECK_MS) };
      if (!p || !p.sysex(t.readback)) { clearTimeout(w.timer); delete pending[key]; resolve(null); }
    });
  }

  // ------------------------------------------------------------------ incoming MIDI
  function onRaw(d) {
    var b = d && d.bytes; if (!b || !b.length) return;
    var s = b[0], t = s & 0xF0;
    if (s === 0xF8) { clockTick(); return; }
    if (s >= 0xF8) return;
    if (s === 0xF0) {
      var lib = L(); if (!lib) return;
      if (collector && lib.isBulkMessage(b)) { collect(b); return; }
      if (isParamChange(b)) {
        var key = hex([b[6], b[7], b[8]]), w = pending[key];
        if (w) { clearTimeout(w.timer); delete pending[key]; w.resolve(Array.prototype.slice.call(b, 9, b.length - 1)); }
        if (b[6] === 0x30 && b[7] === 0x4C && b[8] === 0x00 && b.length === 11) { S.scene = b[9] + 1; paintScenes(); }
      }
      return;
    }
    if (App.active !== 'deck') return;
    if (t === 0x90 || t === 0x80) { var on = t === 0x90 && b[2] > 0; noteIn(lumiAt(d, b[1], on), on ? b[2] : 0); return; }
    if (t === 0xB0) {
      if (b[1] === SCENE_CC && (s & 15) === 0) { S.scene = Math.min(8, Math.floor(b[2] / 16) + 1); paintScenes(); }
      if (b[1] === 1) S.mod = b[2];
      if (b[1] !== 0 && b[1] !== 32) S.lastCC = { cc: b[1], v: b[2], ch: (s & 15) + 1, t: Date.now() };
      paintPlay(); return;
    }
    if (t === 0xE0) { S.bend = ((b[2] << 7) | b[1]) - 8192; paintPlay(); return; }
    if (t === 0xC0) { S.stale = true; autoRead(900); }
  }
  function onOut(d) {
    var b = d && d.bytes; if (!b || !b.length || d.kind === 'led') return;
    var t = b[0] & 0xF0;
    if (t === 0xC0) { S.stale = true; autoRead(1300); }
    else if (t === 0xB0 && b[1] === SCENE_CC && (b[0] & 15) === 0) { S.scene = Math.min(8, Math.floor(b[2] / 16) + 1); paintScenes(); }
  }
  // a LUMI key lights where it plays on the MODX (the band's octave, 2.8.3); its release
  // finds the key it lit, even when the band moved while it was down
  var lumiLit = {};
  function lumiAt(d, n, on) {
    if (!/lumi/i.test((d && d.port) || '') || lumiPlays() !== true) return n;
    var k = String(d.portId) + '|' + n;
    if (on) return (lumiLit[k] = n + 12 * lumiOct());
    if (k in lumiLit) { var m = lumiLit[k]; delete lumiLit[k]; return m; }
    return n + 12 * lumiOct();
  }
  function noteIn(n, vel) {
    if (vel) { S.held[n] = vel; S.vel = vel; S.lastNote = n; } else delete S.held[n];
    keyLight(n, !!vel);
    paintPlay();
  }
  function clockTick() {
    var now = performance.now(), c = S.clock;
    c.push(now); if (c.length > 49) c.shift();
    if (c.length > 24 && now - c[0] < 6000) { var bpm = 60000 / ((now - c[0]) / (c.length - 1) * 24); S.clockBpm = Math.round(bpm * 10) / 10; }
  }

  // ------------------------------------------------------------------ chord + which Parts
  function chordOf(notes) {
    if (!notes.length) return '';
    var pcs = []; notes.forEach(function (n) { var pc = n % 12; if (pcs.indexOf(pc) < 0) pcs.push(pc); });
    if (pcs.length === 1) return NN[pcs[0]];
    var bass = Math.min.apply(null, notes) % 12;
    for (var i = 0; i < CHORDS.length; i++) {
      var tpl = CHORDS[i][0]; if (tpl.length !== pcs.length) continue;
      for (var r = 0; r < pcs.length; r++) {
        var rt = pcs[r], okk = tpl.every(function (iv) { return pcs.indexOf((rt + iv) % 12) >= 0; });
        if (okk) return NN[rt] + CHORDS[i][1] + (bass !== rt ? '/' + NN[bass] : '');
      }
    }
    return '';
  }
  function partsFor(n) {
    if (!S.perf) return [];
    return S.perf.parts.filter(function (p) { return !p.mute && p.partSwitch !== false && n >= p.noteLow && n <= p.noteHigh; });
  }

  // ------------------------------------------------------------------ edits
  function partOf(n) { return S.perf && S.perf.parts.filter(function (p) { return p.part === n; })[0]; }
  // fromPad = the touch pad's step key (one stroke = one Ctrl+Z step for every Part it moved)
  function queueEdit(part, field, value, final, fromPad) {
    var key = part + '.' + field, c = ctl[key] || (ctl[key] = { timer: 0, last: 0, value: null, sent: null, check: 0 });
    c.value = value; c.pad = !!fromPad; c.step = fromPad || null;
    function go() { c.timer = 0; c.last = Date.now(); if (c.value !== c.sent) { c.sent = c.value; doEdit(part, field, c.value); } }
    if (!c.timer) { var w = Math.max(0, SEND_EVERY_MS - (Date.now() - c.last)); if (w === 0) go(); else c.timer = setTimeout(go, w); }
    if (final) { clearTimeout(c.check); c.check = setTimeout(function () { checkEdit(part, field); }, 260); }
  }
  // the screen's copy of one value; a key limit keeps its MODX name in step
  var MAPF = { mute: 1, noteShift: 1, noteLow: 1, noteHigh: 1 };   // fields the Keyboard map draws
  function setField(obj, field, v) {
    obj[field] = field === 'mute' ? !!v : v;
    if (field === 'noteLow' || field === 'noteHigh') obj[field + 'Name'] = mName(v);
  }
  function tweak(part, field, v) { var lib = L(); return part === 0 ? lib.commonTweak(field, v) : lib.partTweak(part, field, field === 'mute' ? (v ? 1 : 0) : v); }
  function doEdit(part, field, value) {
    var lib = L(), p = P(), obj = part === 0 ? S.perf : partOf(part);
    if (!lib || !p || !obj) return;
    var t; try { t = tweak(part, field, value); } catch (e) { setCheck(part, 'bad', e.message); return; }
    var okey = part + '.' + field;
    if (!(okey in S.original)) S.original[okey] = obj[field];
    // the value on the synth before this send: the last one sent (a slider or the pad
    // writes obj ahead of a throttled send), else what the MODX read says
    var was = okey in S.sent ? S.sent[okey] : obj[field];
    var lastC = ctl[okey] && ctl[okey].coachV != null ? ctl[okey].coachV : obj[field]; if (ctl[okey]) ctl[okey].coachV = value;
    if ((value !== lastC || field === 'mute') && !(ctl[okey] && ctl[okey].pad)) coach(part, field, value, lastC);
    if (!p.sysex(t.message)) { setCheck(part, 'bad', 'Not sent'); return; }
    setField(obj, field, value);
    S.sent[okey] = obj[field];
    undoRemember(part, field, was, obj[field], ctl[okey] && ctl[okey].step);
    setCheck(part, 'busy', 'Sending…');
    if (MAPF[field]) { if (!gripDrag) paintMap(); paintParts(); }
    paintUndo();
  }
  // ---- Ctrl+Z (the history is js/synthdeck.js's, App.synthDeck.undo) ----
  var FIELD = { volume: 'Volume', pan: 'Pan', mute: 'Mute', noteShift: 'Octave', tempo: 'Tempo', noteLow: 'Lowest key', noteHigh: 'Highest key' };
  SHAPE.forEach(function (x) { FIELD[x[0]] = x[1]; });
  function U() { return App.synthDeck && App.synthDeck.undo; }
  function undoForget(why, prefix) { var u = U(); if (u) u.forget(why, prefix); }
  function fieldText(part, field, v, redo) {
    var who = part === 0 ? (field === 'volume' ? 'Performance volume' : FIELD[field] || field) : 'Part ' + part + ' ' + (FIELD[field] || field);
    if (field === 'mute') return 'Part ' + part + (v ? ' muted' : ' unmuted');
    var shown = field === 'pan' ? (v === 0 ? 'center' : v < 0 ? 'L' + (-v) : 'R' + v) : field === 'noteShift' ? (v > 0 ? '+' : '') + v + ' semitones' : field === 'noteLow' || field === 'noteHigh' ? mName(v) : String(v);
    return who + (redo ? ' to ' : ' back to ') + shown;
  }
  function undoRemember(part, field, was, now, padKey) {
    var u = U(); if (!u || was === now) return;
    var step = { id: 'modx:' + part + '.' + field, from: was, to: now, set: function (v) { return applyEdit(part, field, v); }, text: function (v, redo) { return fieldText(part, field, v, redo); } };
    if (field === 'mute') { u.remember(step.id, fieldText(part, field, now, true), [step]); return; } // each Mute tap is its own step
    u.remember(padKey || step.id, padKey ? padLabel(padKey) : FIELD[field] || field, step);
  }
  function padLabel(key) { var b = key.split(':'), f = PADS[b[2]] || []; return (FIELD[f[0]] || '') + ' and ' + (FIELD[f[1]] || '') + (b[3] === 'all' ? ' on all Parts' : ' on Part ' + b[3]); }
  // one value back on the MODX (undo / redo); true = sent. Keeps "Undo my changes" honest:
  // a value back where the MODX had it is no change any more
  function applyEdit(part, field, v) {
    var lib = L(), p = P(), obj = part === 0 ? S.perf : partOf(part);
    if (!lib || !p || !obj) return false;
    var t; try { t = tweak(part, field, v); } catch (e) { return false; }
    if (!p.sysex(t.message)) { setCheck(part, 'bad', 'Not sent'); return false; }
    var okey = part + '.' + field;
    if (!(okey in S.original)) S.original[okey] = obj[field];
    setField(obj, field, v); S.sent[okey] = obj[field];
    if (ctl[okey]) { ctl[okey].sent = obj[field]; ctl[okey].coachV = obj[field]; }
    if (S.original[okey] === obj[field]) delete S.original[okey];
    setCheck(part, 'busy', 'Sending…');
    var c = ctl[okey] || (ctl[okey] = { timer: 0, last: 0, value: null, sent: obj[field], check: 0 });
    clearTimeout(c.check); c.check = setTimeout(function () { checkEdit(part, field); }, 260);
    if (MAPF[field]) paintMap();
    paintParts(); paintPads();
    return true;
  }
  function checkEdit(part, field) {
    var obj = part === 0 ? S.perf : partOf(part); if (!obj) return;
    var t; try { t = tweak(part, field, obj[field]); } catch (e) { return; }
    ask(t).then(function (data) {
      if (!data) { setCheck(part, 'bad', 'The MODX did not confirm'); return; }
      var same = data.length === t.data.length && data.every(function (x, i) { return x === t.data[i]; });
      setCheck(part, same ? 'ok' : 'bad', same ? 'Checked on the MODX' : 'The MODX has a different value');
    });
  }
  function setCheck(part, kind, text) {
    S.checks[part] = { kind: kind, text: text };
    if (!root) return;
    Array.prototype.forEach.call(root.querySelectorAll('[data-dxcheck="' + part + '"]'), function (el) { el.className = 'dx-check ' + kind; el.textContent = text; });
  }
  function undoAll() {
    var back = S.original, keys = Object.keys(back); if (!keys.length) return;
    keys.forEach(function (k) {
      var bits = k.split('.'), part = +bits[0], field = bits[1], obj = part === 0 ? S.perf : partOf(part);
      if (!obj) return;
      try { var t = tweak(part, field, back[k]); if (P().sysex(t.message)) { setField(obj, field, back[k]); S.sent[k] = obj[field]; } } catch (e) { /* skip */ }
    });
    S.original = {}; S.checks = {};
    undoForget('', 'modx:');                             // its Ctrl+Z steps are put back too
    paintAll();
    if (App.toast) App.toast('Put back the values the MODX had');
  }

  // ------------------------------------------------------------------ markup
  function mount(face) {
    root = face; els = {};
    if (App.injectCSS) App.injectCSS('deckmodx', CSS);
    var now = face.querySelector('#st-now'), scenes = face.querySelector('#st-scenes');
    if (!now) return;
    var info = document.createElement('div');
    info.className = 'dx-info'; info.id = 'dx-info';
    now.insertBefore(info, now.querySelector('.st-nowacts'));
    var wrap = document.createElement('div');
    wrap.className = 'dx-wrap'; wrap.id = 'dx-wrap';
    wrap.innerHTML =
      '<div class="card dx-card dx-sound" id="dx-sound">' +
        '<div class="dx-head"><h3 class="dx-h">Sound</h3><span class="dx-sub" id="dx-sndsub"></span>' +
          '<button type="button" class="btn sm dx-go" id="dx-sndgo" aria-pressed="false">Show the sound</button></div>' +
        '<div class="dx-coach" id="dx-coach" role="status" aria-live="polite"></div>' +
        '<div class="dx-scope">' +
          '<div class="dx-pad" data-pad="wave" role="slider" tabindex="0" aria-label="Touch pad: left-right = Attack, up-down = Release"><canvas id="dx-wave" aria-hidden="true"></canvas><i class="dx-dot"></i><span class="dx-ax x">Attack →</span><span class="dx-ax y">Release ↑</span></div>' +
          '<div class="dx-pad" data-pad="spec" role="slider" tabindex="0" aria-label="Touch pad: left-right = Cutoff, up-down = Resonance"><canvas id="dx-spec" aria-hidden="true"></canvas><i class="dx-dot"></i><span class="dx-ax x">Cutoff →</span><span class="dx-ax y">Resonance ↑</span></div>' +
        '</div>' +
        '<div class="dx-targets" id="dx-targets"></div>' +
        '<div class="dx-meters" id="dx-meters">' + ['L', 'R'].map(function (c, i) { return '<div class="dx-mrow"><span>' + c + '</span><i class="dx-mbar"><b data-m="' + i + '"></b><u data-h="' + i + '"></u></i><em data-mv="' + i + '">–</em></div>'; }).join('') +
          '<span class="dx-clip" id="dx-clip">Clip</span></div>' +
        '<div class="dx-stats" id="dx-sndstats"></div>' +
        '<div class="dx-sndin"><label class="dx-lab" for="dx-input">Sound input</label><select id="dx-input"><option value="">System default</option></select><span class="dx-note" id="dx-sndmsg"></span></div>' +
      '</div>' +
      '<div class="card dx-card dx-play" id="dx-play">' +
        '<div class="dx-head"><h3 class="dx-h">Playing</h3><span class="dx-sub">What the MODX sends, live</span></div>' +
        '<div class="dx-playgrid" id="dx-playgrid"></div>' +
      '</div>' +
      '<div class="card dx-card dx-modx" id="dx-mapcard">' +
        '<div class="dx-head"><h3 class="dx-h">Keyboard map</h3><span class="dx-sub">Each Part’s keys · MODX names (middle C = C3)</span>' +
          '<button type="button" class="btn sm dx-lumibtn" id="dx-lumibtn" aria-pressed="false" hidden title="Your LUMI’s keys play the MODX, like its own keys. Its octave buttons slide them up and down.">LUMI plays: Off</button></div>' +
        '<div class="dx-map" id="dx-map"></div>' +
      '</div>' +
      '<div class="card dx-card dx-modx" id="dx-partscard">' +
        '<div class="dx-head"><h3 class="dx-h">Parts</h3><span class="dx-sub" id="dx-partsub"></span>' +
          '<button type="button" class="btn sm" id="dx-undo" hidden>Undo my changes</button></div>' +
        '<div class="dx-perfrow" id="dx-perfrow"></div>' +
        '<div class="dx-parts" id="dx-parts"></div>' +
        '<p class="dx-note">Changes go to the MODX at once and are checked. Nothing is saved on the MODX: press STORE on the MODX to keep them.</p>' +
      '</div>';
    now.parentNode.insertBefore(wrap, now.nextSibling);
    if (scenes) {
      // Scenes move up under the Now card, in a card of their own, with the
      // Parts that sound in each one underneath (same buttons, same handlers)
      var card = document.createElement('div'); card.className = 'card dx-card dx-scenecard'; card.id = 'dx-scenecard';
      card.innerHTML = '<div class="dx-head"><h3 class="dx-h">Scenes</h3><span class="dx-sub">Tap to switch the MODX’s Scene · dots = Parts that play</span></div>';
      var lab = scenes.nextElementSibling && scenes.nextElementSibling.classList.contains('st-scenelab') ? scenes.nextElementSibling : null;
      var capEl = lab && lab.nextElementSibling && lab.nextElementSibling.classList.contains('st-cap') ? lab.nextElementSibling : null;
      card.appendChild(scenes); if (lab) card.appendChild(lab);
      var sd = document.createElement('div'); sd.className = 'dx-scenes'; sd.id = 'dx-scenes';
      card.appendChild(sd); if (capEl) card.appendChild(capEl);
      now.parentNode.insertBefore(card, wrap);
    }
    wrap.addEventListener('click', onClick);
    info.addEventListener('click', onClick);
    wrap.addEventListener('input', onInput);
    wrap.addEventListener('change', onChange);
    wrap.addEventListener('pointerdown', function (e) { if (e.target.type === 'range') dragging = true; });
    wrap.addEventListener('pointerdown', onGripDown);
    wrap.addEventListener('pointermove', onGripMove);
    wrap.addEventListener('pointerup', onGripUp);
    wrap.addEventListener('pointercancel', onGripUp);
    wrap.addEventListener('keydown', onMapKey);
    wrap.addEventListener('pointerdown', onBandDown);
    wrap.addEventListener('pointermove', onBandMove);
    wrap.addEventListener('pointerup', onBandUp);
    wrap.addEventListener('pointercancel', onBandUp);
    wrap.addEventListener('pointerdown', onPadDown);
    wrap.addEventListener('pointermove', onPadMove);
    wrap.addEventListener('pointerup', onPadUp);
    wrap.addEventListener('pointercancel', onPadUp);
    wrap.addEventListener('keydown', onPadKey);
    document.addEventListener('pointerup', function () { dragging = false; }, { once: false, passive: true });
    buildMap();
    paintAll();
    fillInputs(false);
    if (snd.on) startLoop();
  }

  function paintAll() { paintNow(); paintMap(); paintParts(); paintScenes(); paintPlay(); paintSnd(); paintPads(); paintCoach(); }

  function paintNow() {
    var info = root && root.querySelector('#dx-info'); if (!info) return;
    var modx = isModx(), perf = S.perf, h = [];
    if (!modx && !perf) { info.innerHTML = ''; info.hidden = true; toggleModx(false); return; }
    info.hidden = false; toggleModx(!!perf);
    if (perf) {
      var nm = root.querySelector('#st-nowname'); if (nm) { nm.textContent = perf.name || '(no name)'; nm.title = 'The Performance on the MODX'; }
      if (perf.tempo != null) h.push('<span class="dx-tag"><b>' + esc(perf.tempo) + '</b> BPM</span>');
      h.push('<span class="dx-tag"><b>' + perf.parts.length + '</b> ' + (perf.parts.length === 1 ? 'Part' : 'Parts') + '</span>');
      if (perf.reverb) h.push('<span class="dx-tag">Reverb <b>' + esc(perf.reverb) + '</b></span>');
      if (perf.variation) h.push('<span class="dx-tag">Variation <b>' + esc(perf.variation) + '</b></span>');
      if (perf.masterEffect) h.push('<span class="dx-tag">Master <b>' + esc(perf.masterEffect) + '</b></span>');
    }
    var st = S.reading ? '<span class="dx-tag warn" title="A whole sound takes about 10 seconds over a MIDI cable">Reading the MODX… <b id="dx-readpct">' + readPct() + ' %</b></span>' :
      S.readFail ? '<span class="dx-tag bad" title="' + esc(S.readFail) + '">Could not read: ' + esc(S.readFail) + '</span>' :
      perf ? '<span class="dx-tag ok">Read ' + ago(S.readAt) + '</span>' : '';
    info.innerHTML = '<div class="dx-tags">' + h.join('') + st +
      '<button type="button" class="btn sm dx-read" id="dx-read"' + (S.reading ? ' disabled' : '') + '>' + (perf ? 'Read again' : 'Read the MODX') + '</button></div>';
  }
  function ago(t) { var s = Math.round((Date.now() - t) / 1000); return s < 5 ? 'just now' : s < 60 ? s + ' s ago' : Math.round(s / 60) + ' min ago'; }
  function toggleModx(on) { (root ? Array.prototype.slice.call(root.querySelectorAll('.dx-modx,#dx-scenes')) : []).forEach(function (el) { el.hidden = !on; }); }

  // keyboard map (SVG built once per mount; lanes + lights repainted)
  var WW = 14, BW = 9, KH = 64;
  function wIdx(n) { var c = 0; for (var k = KB_LO; k < n; k++) if (WHITE[k % 12]) c++; return c; }
  function kx(n) { return WHITE[n % 12] ? wIdx(n) * WW : wIdx(n) * WW - BW / 2; }
  function buildMap() {
    var box = root.querySelector('#dx-map'); if (!box) return;
    var whites = wIdx(KB_HI + 1), w = whites * WW, keys = '', blacks = '';
    for (var n = KB_LO; n <= KB_HI; n++) {
      if (WHITE[n % 12]) keys += '<rect class="dx-kw" data-n="' + n + '" x="' + kx(n) + '" y="0" width="' + WW + '" height="' + KH + '" rx="2"/>' + (n % 12 === 0 ? '<text class="dx-kl" x="' + (kx(n) + WW / 2) + '" y="' + (KH - 6) + '">' + mName(n) + '</text>' : '');
      else blacks += '<rect class="dx-kb" data-n="' + n + '" x="' + kx(n) + '" y="0" width="' + BW + '" height="' + (KH * 0.62) + '" rx="1.5"/>';
    }
    box.innerHTML = '<div class="dx-lanes" id="dx-lanes"></div><div class="dx-kwrap"><svg class="dx-kbd" viewBox="0 0 ' + w + ' ' + KH + '" preserveAspectRatio="none" role="img" aria-label="Keyboard, 88 keys">' + keys + blacks + '</svg>' +
      '<div class="dx-lumiband" id="dx-lumiband" role="slider" tabindex="0" aria-orientation="horizontal" title="Drag to move the LUMI’s keys an octave at a time (arrow keys too)" hidden></div>' +
      '<div class="dx-lumipill" id="dx-lumipill" hidden><button type="button" class="btn sm" data-lumimove="-1" aria-label="Move the LUMI down an octave" title="Down an octave">◀</button><b></b>' +
      '<button type="button" class="btn sm" data-lumimove="1" aria-label="Move the LUMI up an octave" title="Up an octave">▶</button></div></div>';
    els.mapW = w;
  }
  // a Part's bar in % of the map: x0 = the left edge of its lowest key, x1 = the right edge of its highest
  // (a range past the 88 keys stops at the end key)
  function laneX(p, w) {
    var lo = Math.max(KB_LO, Math.min(KB_HI, p.noteLow)), hi = Math.min(KB_HI, Math.max(KB_LO, p.noteHigh));
    var x0 = kx(lo) / w * 100, x1 = (kx(hi) + (WHITE[hi % 12] ? WW : BW)) / w * 100;
    return { x0: x0, x1: Math.max(x0 + 1.5, x1) };
  }
  function laneGeom(p, w) { var g = laneX(p, w); return 'left:' + g.x0.toFixed(2) + '%;width:' + (g.x1 - g.x0).toFixed(2) + '%'; }
  function gripLeft(g, end) { return 'left:calc(' + (end === 'lo' ? g.x0 : g.x1).toFixed(2) + '% - 8px)'; }
  function paintMap() {
    var lanes = root && root.querySelector('#dx-lanes'); if (!lanes) return;
    var perf = S.perf, w = els.mapW || 1, sel = perf && partOf(S.mapSel) ? S.mapSel : 0, fk = focusKey();
    S.mapSel = sel;
    lanes.innerHTML = perf ? perf.parts.map(function (p) {
      var on = sel === p.part;
      return '<div class="dx-lane' + (p.mute ? ' muted' : '') + (on ? ' sel' : sel ? ' dim' : '') + '">' +
        '<i data-bar="' + p.part + '" role="button" tabindex="0" aria-expanded="' + on + '" aria-label="' + esc('Part ' + p.part + ', ' + p.name + ', keys ' + mName(p.noteLow) + ' to ' + mName(p.noteHigh) + (p.mute ? ', muted' : '') + '. ' + (on ? 'Close it' : 'Change it')) + '" title="' + (on ? 'Tap to close' : 'Tap to change this Part') + '" style="' + laneGeom(p, w) + ';background:' + partColor(p.part) + '">' +
          '<span>' + p.part + ' · ' + esc(p.name) + (p.noteShift ? ' (' + (p.noteShift > 0 ? '+' : '') + p.noteShift + ')' : '') + '</span></i>' +
        (on ? grip(p, 'lo', w) + grip(p, 'hi', w) : '') + '</div>' + (on ? laneEdit(p) : '');
    }).join('') : '';
    paintCover();
    if (fk) { var f = root.querySelector('#dx-mapcard ' + fk); if (f) f.focus(); }
    Object.keys(S.held).forEach(function (k) { keyLight(+k, true); });
    paintZones();                                        // Part ranges / mutes changed: the LUMI follows
    paintLumi();
  }
  // keys no unmuted Part plays go grey; `over` = a Part's range while its handle is dragged
  function paintCover(over) {
    var perf = S.perf; if (!root) return;
    Array.prototype.forEach.call(root.querySelectorAll('.dx-kbd rect'), function (r) {
      var n = +r.getAttribute('data-n'), covered = !perf || perf.parts.some(function (p) {
        var lo = over && over.part === p.part ? over.noteLow : p.noteLow, hi = over && over.part === p.part ? over.noteHigh : p.noteHigh;
        return !p.mute && n >= lo && n <= hi;
      });
      r.classList.toggle('off', !covered);
    });
  }
  // ---- THE OPEN BAR (2.7): handles on its ends + its row of controls ----
  function grip(p, end, w) {
    var v = end === 'lo' ? p.noteLow : p.noteHigh;
    return '<b class="dx-grip ' + end + '" data-grip="' + end + '" style="' + gripLeft(laneX(p, w), end) + '" role="slider" tabindex="0" aria-orientation="horizontal" aria-label="' + (end === 'lo' ? 'Lowest' : 'Highest') + ' key of Part ' + p.part + '" aria-valuemin="0" aria-valuemax="127" aria-valuenow="' + v + '" aria-valuetext="' + mName(v) + '"></b>';
  }
  function octText(sh) { sh = sh || 0; return sh % 12 ? (sh > 0 ? '+' : '−') + Math.abs(sh) + ' st' : sh ? (sh > 0 ? '+' : '−') + Math.abs(sh / 12) : '0'; }
  function stepBtn(end, d) { return '<button type="button" class="btn sm" data-lekey="' + end + '" data-d="' + d + '" aria-label="' + (end === 'lo' ? 'Lowest' : 'Highest') + ' key ' + (d < 0 ? 'down' : 'up') + ' one key">' + (d < 0 ? '◀' : '▶') + '</button>'; }
  function laneEdit(p) {
    var ch = S.checks[p.part] || {};
    return '<div class="dx-ledit" id="dx-ledit" role="group" aria-label="Part ' + p.part + '" style="--pc:' + partColor(p.part) + '">' +
      '<div class="dx-ptop"><span class="dx-pnum">' + p.part + '</span><div class="dx-pname"><b>' + esc(p.name) + '</b><span>' + esc(p.engine || '') + (p.engine ? ' · ' : '') + 'drag the white ends of its bar to change its keys</span></div>' +
        '<button type="button" class="btn sm dx-mute' + (p.mute ? ' active' : '') + '" data-mute="' + p.part + '" aria-pressed="' + p.mute + '">' + (p.mute ? 'Muted' : 'Mute') + '</button>' +
        '<button type="button" class="btn sm" data-ledone="1">Done</button></div>' +
      '<div class="dx-lerow">' +
        '<div class="dx-lekeys"><span class="dx-sllab">Keys</span>' + stepBtn('lo', -1) + '<b data-lev="lo">' + mName(p.noteLow) + '</b>' + stepBtn('lo', 1) +
          '<em>to</em>' + stepBtn('hi', -1) + '<b data-lev="hi">' + mName(p.noteHigh) + '</b>' + stepBtn('hi', 1) + '</div>' +
        '<div class="dx-oct"><span class="dx-sllab">Octave</span><button type="button" class="btn sm" data-oct="' + p.part + '" data-d="-12" aria-label="One octave down">−</button><b class="dx-octv">' + octText(p.noteShift) + '</b><button type="button" class="btn sm" data-oct="' + p.part + '" data-d="12" aria-label="One octave up">+</button></div>' +
        slider(p.part, 'volume', p.volume, 0, 127, 'Volume') +
      '</div>' +
      '<span class="dx-check ' + (ch.kind || '') + '" data-dxcheck="' + p.part + '">' + esc(ch.text || '') + '</span>' +
    '</div>';
  }
  // the focused control of the open bar, to find it again after a repaint
  function focusKey() {
    var a = document.activeElement, card = root && root.querySelector('#dx-mapcard');
    if (!a || !card || !card.contains(a) || !a.dataset) return null;
    var ks = ['grip', 'lekey', 'oct', 'mute', 'bar', 'ledone'];
    for (var i = 0; i < ks.length; i++) if (a.dataset[ks[i]] != null) return '[data-' + ks[i] + '="' + a.dataset[ks[i]] + '"]' + (a.dataset.d ? '[data-d="' + a.dataset.d + '"]' : '');
    return null;
  }
  function openBar(n) {
    S.mapSel = n; paintMap();
    if (!n && S.lastBar) { var b = root.querySelector('[data-bar="' + S.lastBar + '"]'); if (b) b.focus(); }
    if (n) S.lastBar = n;
  }
  // a key limit as it will be: one still waiting for its 40 ms turn counts (a held arrow key or fast taps)
  function limitNow(p, end) {
    var f = end === 'lo' ? 'noteLow' : 'noteHigh', c = ctl[p.part + '.' + f];
    return c && c.timer && c.value != null ? c.value : p[f];
  }
  // a key limit: lowest never above highest; 0-127 (C-2 to G8)
  function setLimit(p, end, v, final) {
    var f = end === 'lo' ? 'noteLow' : 'noteHigh';
    v = end === 'lo' ? Math.max(0, Math.min(limitNow(p, 'hi'), v)) : Math.max(limitNow(p, 'lo'), Math.min(127, v));
    if (v === limitNow(p, end)) { if (final) paintMap(); return; }
    queueEdit(p.part, f, v, final);
  }
  // where a handle lands: the key edge nearest the pointer (the left edge of a lowest key, the
  // right edge of a highest), so it moves one key at a time, black keys included. Pulled past
  // the end of the 88 keys = the MODX's very bottom (C-2) or top (G8).
  function noteAtX(clientX, end) {
    var svg = root.querySelector('.dx-kbd'), r = svg.getBoundingClientRect(), w = els.mapW || 1;
    if (clientX < r.left - 6) return end === 'lo' ? 0 : KB_LO;
    if (clientX > r.right + 6) return end === 'hi' ? 127 : KB_HI;
    var x = (clientX - r.left) / r.width * w, best = KB_LO, bd = Infinity;
    for (var n = KB_LO; n <= KB_HI; n++) {
      var dd = Math.abs(x - (end === 'lo' ? kx(n) : kx(n) + (WHITE[n % 12] ? WW : BW)));
      if (dd < bd) { bd = dd; best = n; }
    }
    return best;
  }
  function onGripDown(e) {
    var g = e.target.closest && e.target.closest('[data-grip]'), p = g && partOf(S.mapSel);
    if (!p) return;
    e.preventDefault(); e.stopPropagation();
    var gr = g.getBoundingClientRect();                  // where in the handle it was taken: no jump on the first move
    gripDrag = { part: p.part, end: g.dataset.grip, id: e.pointerId, v: g.dataset.grip === 'lo' ? p.noteLow : p.noteHigh, el: g, off: e.clientX - (gr.left + gr.width / 2) };
    try { g.setPointerCapture(e.pointerId); } catch (x) { /* synthetic events */ }
    g.classList.add('drag');
  }
  function onGripMove(e) {
    var d = gripDrag; if (!d || e.pointerId !== d.id) return;
    var p = partOf(d.part); if (!p) return;
    var v = noteAtX(e.clientX - (d.off || 0), d.end);
    v = d.end === 'lo' ? Math.min(v, p.noteHigh) : Math.max(v, p.noteLow);
    if (v === d.v) return;
    d.v = v;
    // the bar follows at once; the MODX gets it at most every 40 ms (queueEdit)
    var q = { part: p.part, noteLow: d.end === 'lo' ? v : p.noteLow, noteHigh: d.end === 'hi' ? v : p.noteHigh };
    var g = laneX(q, els.mapW || 1), bar = root.querySelector('[data-bar="' + p.part + '"]');
    if (bar) bar.setAttribute('style', laneGeom(q, els.mapW || 1) + ';background:' + partColor(p.part));
    ['lo', 'hi'].forEach(function (end) { var h = root.querySelector('#dx-lanes [data-grip="' + end + '"]'); if (h) h.setAttribute('style', gripLeft(g, end)); });
    var lab = root.querySelector('[data-lev="' + d.end + '"]'); if (lab) lab.textContent = mName(v);
    d.el.setAttribute('aria-valuenow', v); d.el.setAttribute('aria-valuetext', mName(v));
    paintCover(q);
    queueEdit(p.part, d.end === 'lo' ? 'noteLow' : 'noteHigh', v, false);
  }
  function onGripUp(e) {
    var d = gripDrag; if (!d || e.pointerId !== d.id) return;
    gripDrag = null;
    try { d.el.releasePointerCapture(e.pointerId); } catch (x) { /* synthetic events */ }
    queueEdit(d.part, d.end === 'lo' ? 'noteLow' : 'noteHigh', d.v, true);
    paintMap();
  }
  function onMapKey(e) {
    var t = e.target, b, p = partOf(S.mapSel);
    if (!t.closest || !t.closest('#dx-mapcard')) return;
    if (onBandKey(e)) return;
    if ((b = t.closest('[data-grip]')) && p) {
      var end = b.dataset.grip, cur = limitNow(p, end);
      var d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -12, PageUp: 12, Home: -cur, End: 127 - cur }[e.key];
      if (d) { e.preventDefault(); e.stopPropagation(); setLimit(p, end, cur + d, true); return; }
    }
    if ((b = t.closest('[data-bar]')) && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); openBar(S.mapSel === +b.dataset.bar ? 0 : +b.dataset.bar); return; }
    if (e.key === 'Escape' && S.mapSel) { e.preventDefault(); e.stopPropagation(); openBar(0); }
  }
  // LUMI PLAYS THE MODX (2.6.6; the sending is the MIDI Hub's, js/midihub.js): the switch
  // in this card's head, shown while a LUMI is one of the inputs, and the band over the
  // keys = where the LUMI's two octaves play on the MODX (App.midi.range(): its octave
  // buttons move it; it slides along on 'midi:range').
  // MOVE IT (2.8.3, the owner: "give me key controls here to move it around. snap to Cs"):
  // the band is a slider. Drag it, tap the arrows beside its name, or use the arrow keys
  // on it (Home / End = as far as it goes): it moves the LUMI's notes on the MODX a whole
  // octave at a time, so it always starts on a C. The Hub does the moving
  // (SLMidiHub.api.lumiShift, midihub.lumiOct): soundLAB never presses the LUMI's own
  // octave buttons (Gear sends a LUMI nothing, 2.7.6), so the band = range() + that shift.
  function lumiHeard() { var m = App.midi; return !!(m && m.ready && (m.inputsHeard || []).some(function (p) { return /lumi/i.test(p.name || ''); })); }
  function lumiPlays(on) { var a = window.SLMidiHub && SLMidiHub.api; return a && a.lumiPlays ? a.lumiPlays(on) : false; }
  function hubApi() { return window.SLMidiHub && SLMidiHub.api; }
  function lumiOct() { var a = hubApi(); return a && a.lumiShift ? a.lumiShift() : 0; }
  function lumiRoom() { var a = hubApi(); return a && a.lumiShiftRoom ? a.lumiShiftRoom() : { min: 0, max: 0 }; }
  function moveLumi(oct) { var a = hubApi(); if (a && a.lumiShift) a.lumiShift(oct); }
  function paintLumi() {
    if (!root) return;
    var btn = root.querySelector('#dx-lumibtn'), band = root.querySelector('#dx-lumiband'), pill = root.querySelector('#dx-lumipill'), heard = lumiHeard(), on = heard && lumiPlays() === true;
    if (btn) { btn.hidden = !heard; btn.classList.toggle('active', on); btn.setAttribute('aria-pressed', String(on)); btn.textContent = 'LUMI plays: ' + (on ? 'On' : 'Off'); }
    if (!band) return;
    var r = App.midi && App.midi.range ? App.midi.range() : null, w = els.mapW || 1, oct = lumiOct(), room = lumiRoom();
    var from = r ? r.lo + 12 * oct : 0, to = r ? r.hi + 12 * oct : -1;
    var lo = Math.max(KB_LO, from), hi = Math.min(KB_HI, to);
    band.hidden = !(on && r && r.lumi && hi >= lo);
    if (pill) pill.hidden = band.hidden;
    band.parentNode.classList.toggle('lumi', !band.hidden);
    if (band.hidden) return;
    var x0 = kx(lo) / w * 100, x1 = (kx(hi) + (WHITE[hi % 12] ? WW : BW)) / w * 100, text = mName(from) + ' to ' + mName(to);
    band.style.left = x0.toFixed(2) + '%'; band.style.width = (x1 - x0).toFixed(2) + '%';
    band.setAttribute('aria-label', 'Your LUMI plays ' + text + ' on the MODX. Arrow keys move it an octave');
    band.setAttribute('aria-valuemin', room.min); band.setAttribute('aria-valuemax', room.max); band.setAttribute('aria-valuenow', oct);
    band.setAttribute('aria-valuetext', text);
    if (!pill) return;
    pill.querySelector('b').textContent = 'LUMI ' + mName(from) + '–' + mName(to);
    pill.querySelector('[data-lumimove="-1"]').disabled = oct <= room.min;
    pill.querySelector('[data-lumimove="1"]').disabled = oct >= room.max;
    // the name and its arrows sit under the band, kept inside the card at the ends
    var mid = (x0 + x1) / 2, pw = pill.offsetWidth, ww = band.parentNode.offsetWidth || 1, half = pw / 2 / ww * 100;
    if (pw && pw < ww) mid = Math.max(half, Math.min(100 - half, mid));
    pill.style.left = mid.toFixed(2) + '%';
  }
  // drag the band: it moves by whole octaves, so it snaps from C to C under the pointer
  var bandDrag = null;
  function octPx() { var svg = root.querySelector('.dx-kbd'); return svg ? svg.getBoundingClientRect().width * 7 * WW / (els.mapW || 1) : 0; }
  function onBandDown(e) {
    var band = e.target.closest && e.target.closest('#dx-lumiband'); if (!band || (e.button != null && e.button > 0)) return;
    e.preventDefault();
    try { band.focus({ preventScroll: true }); } catch (x) { band.focus(); }
    bandDrag = { id: e.pointerId, x: e.clientX, oct: lumiOct(), px: octPx(), el: band };
    try { band.setPointerCapture(e.pointerId); } catch (x) { /* synthetic events */ }
    band.classList.add('drag');
  }
  function onBandMove(e) {
    var d = bandDrag; if (!d || e.pointerId !== d.id || !d.px) return;
    var want = d.oct + Math.round((e.clientX - d.x) / d.px);
    if (want !== lumiOct()) moveLumi(want);
  }
  function onBandUp(e) {
    var d = bandDrag; if (!d || e.pointerId !== d.id) return;
    bandDrag = null;
    try { d.el.releasePointerCapture(e.pointerId); } catch (x) { /* synthetic events */ }
    d.el.classList.remove('drag');
  }
  function onBandKey(e) {
    if (!e.target.closest || !e.target.closest('#dx-lumiband')) return false;
    var room = lumiRoom(), cur = lumiOct();
    var to = { ArrowLeft: cur - 1, ArrowDown: cur - 1, PageDown: cur - 1, ArrowRight: cur + 1, ArrowUp: cur + 1, PageUp: cur + 1, Home: room.min, End: room.max }[e.key];
    if (to == null) return false;
    e.preventDefault(); e.stopPropagation(); moveLumi(to); return true;
  }
  function keyLight(n, on) {
    var r = root && root.querySelector('.dx-kbd rect[data-n="' + n + '"]'); if (!r) return;
    var ps = partsFor(n);
    r.classList.toggle('lit', on);
    r.style.fill = on ? (ps.length ? partColor(ps[0].part) : 'var(--sl-accent)') : '';
  }

  // parts
  function slider(part, field, v, lo, hi, label, title, hint) {
    var shown = field === 'pan' ? (v === 0 ? 'C' : v < 0 ? 'L' + (-v) : 'R' + v) : (lo < 0 && v > 0 ? '+' + v : String(v));
    return '<label class="dx-sl" title="' + esc(title || '') + '"><span class="dx-sllab">' + label + '</span><input type="range" min="' + lo + '" max="' + hi + '" value="' + v + '" data-part="' + part + '" data-field="' + field + '"' + (lo < 0 ? ' class="mid"' : '') + ' aria-label="' + esc(label) + '"><b class="dx-slv">' + shown + '</b></label>';
  }
  function paintParts() {
    var box = root && root.querySelector('#dx-parts'); if (!box) return;
    var perf = S.perf; if (!perf) { box.innerHTML = ''; return; }
    if (dragging) return;
    root.querySelector('#dx-partsub').textContent = perf.parts.length + ' playing in this Performance';
    root.querySelector('#dx-perfrow').innerHTML =
      slider(0, 'volume', perf.volume == null ? 127 : perf.volume, 0, 127, 'Performance volume', 'The whole sound') +
      '<div class="dx-tempo"><span class="dx-sllab">Tempo</span><button type="button" class="btn sm" data-tempo="-1" aria-label="Slower">−</button><b>' + esc(perf.tempo) + '</b><button type="button" class="btn sm" data-tempo="1" aria-label="Faster">+</button><span class="dx-check ' + ((S.checks[0] || {}).kind || '') + '" data-dxcheck="0">' + esc((S.checks[0] || {}).text || '') + '</span></div>';
    var open = S.openPart;
    box.innerHTML = perf.parts.map(function (p) {
      var ch = S.checks[p.part] || {};
      return '<div class="dx-part' + (p.mute ? ' muted' : '') + '" style="--pc:' + partColor(p.part) + '">' +
        '<div class="dx-ptop"><span class="dx-pnum">' + p.part + '</span><div class="dx-pname"><b>' + esc(p.name) + '</b><span>' + esc(p.engine || '') + ' · ' + esc(p.noteLowName) + '–' + esc(p.noteHighName) + (p.noteShift ? ' · ' + (p.noteShift > 0 ? '+' : '') + p.noteShift + ' semitones' : '') + '</span></div>' +
          '<button type="button" class="btn sm dx-mute' + (p.mute ? ' active' : '') + '" data-mute="' + p.part + '" aria-pressed="' + p.mute + '">' + (p.mute ? 'Muted' : 'Mute') + '</button>' +
          '<button type="button" class="btn sm dx-shape' + (open === p.part ? ' active' : '') + '" data-shape="' + p.part + '" aria-expanded="' + (open === p.part) + '">Shape</button></div>' +
        '<div class="dx-prow">' + slider(p.part, 'volume', p.volume, 0, 127, 'Volume') + slider(p.part, 'pan', p.pan, -63, 63, 'Pan') + '</div>' +
        (open === p.part ? '<div class="dx-prow dx-pshape">' + '<p class="dx-hint dx-wide">0 = the sound as it was made. Minus = less, plus = more.</p>' + SHAPE.map(function (s) { return slider(p.part, s[0], p[s[0]] == null ? 0 : p[s[0]], s[2], s[3], s[1], s[4], true); }).join('') +
          '<div class="dx-oct"><span class="dx-sllab">Octave</span><button type="button" class="btn sm" data-oct="' + p.part + '" data-d="-12">−12</button><button type="button" class="btn sm" data-oct="' + p.part + '" data-d="12">+12</button></div></div>' : '') +
        '<span class="dx-check ' + (ch.kind || '') + '" data-dxcheck="' + p.part + '">' + esc(ch.text || '') + '</span>' +
      '</div>';
    }).join('');
    paintUndo();
  }
  function paintUndo() { var u = root && root.querySelector('#dx-undo'); if (u) u.hidden = !Object.keys(S.original).length; }

  // scenes: which Parts sound in each
  function paintScenes() {
    var box = root && root.querySelector('#dx-scenes'); if (!box) return;
    var perf = S.perf; if (!perf) { box.innerHTML = ''; return; }
    var h = '';
    for (var n = 1; n <= 8; n++) {
      var sc = (perf.scenes || []).filter(function (x) { return x.scene === n; })[0];
      var parts = sc && sc.mixing ? sc.parts.filter(function (p) { return !p.mute; }).map(function (p) { return p.part; }) : perf.parts.filter(function (p) { return !p.mute; }).map(function (p) { return p.part; });
      h += '<div class="dx-scene' + (S.scene === n ? ' active' : '') + '" title="Scene ' + n + ': Parts ' + parts.join(', ') + '">' + parts.map(function (p) { return '<i style="background:' + partColor(p) + '"></i>'; }).join('') + '</div>';
    }
    box.innerHTML = h;
  }

  // live playing data
  function paintPlay() {
    var g = root && root.querySelector('#dx-playgrid'); if (!g) return;
    var notes = Object.keys(S.held).map(Number).sort(function (a, b) { return a - b; });
    var chord = chordOf(notes), last = S.lastNote, ps = last != null ? partsFor(last) : [];
    var cc = S.lastCC, ccName = cc ? (CC_NAMES[cc.cc] || (P() && P().ccName ? P().ccName(cc.cc) : '') || 'CC ' + cc.cc) : '';
    var bendPct = S.bend / 8192 * 50;
    g.innerHTML =
      tile('Chord', chord || (notes.length ? '—' : 'Play a chord'), notes.map(mName).join(' '), 'big') +
      tile('Velocity', S.vel ? String(S.vel) : '–', '<i class="dx-vbar"><b style="width:' + (S.vel / 127 * 100).toFixed(0) + '%"></b></i>') +
      tile('Plays on', ps.length ? ps.map(function (p) { return '<span class="dx-pchip" style="--pc:' + partColor(p.part) + '" title="' + p.part + ' ' + esc(p.name) + '">' + p.part + ' ' + esc(p.name) + '</span>'; }).join('') : (last != null ? (S.perf ? 'No Part covers ' + mName(last) : mName(last)) : '–'), '', 'wide') +
      tile('Mod wheel', String(S.mod), '<i class="dx-vbar"><b style="width:' + (S.mod / 127 * 100).toFixed(0) + '%"></b></i>') +
      tile('Pitch bend', S.bend ? (S.bend > 0 ? '+' : '') + Math.round(S.bend / 81.92) + ' %' : '0', '<i class="dx-bbar"><b style="left:' + (bendPct < 0 ? 50 + bendPct : 50) + '%;width:' + Math.abs(bendPct) + '%"></b></i>') +
      tile('Last control', cc ? cc.v + '' : '–', cc ? esc(ccName) + ' · ch ' + cc.ch : 'Move a knob on the MODX') +
      tile('MIDI clock', S.clockBpm && performance.now() - (S.clock[S.clock.length - 1] || 0) < 1500 ? S.clockBpm.toFixed(1) : '–', S.clockBpm ? 'BPM from the MODX' : 'Turn on MIDI clock out to see it');
  }
  function tile(label, val, sub, cls) { return '<div class="dx-tile ' + (cls || '') + '"><span class="dx-lab">' + label + '</span><b class="dx-tv">' + val + '</b>' + '<span class="dx-ts">' + (sub || '') + '</span>' + '</div>'; }

  // ------------------------------------------------------------------ the sound picture
  function sndStart() {
    var ai = App.audioIn;
    if (!ai || !ai.supported) { snd.msg = 'This browser cannot open a sound input.'; paintSnd(); return; }
    snd.on = true; snd.msg = 'Opening the sound input…'; paintSnd();
    ai.hold('deck').then(function () {
      if (!snd.on) return;
      var tp = ai.tap('deck');
      if (!tp) { var st = ai.state; snd.msg = st.msg || st.error || 'No sound input is open. Pick the MODX (or your interface) below.'; paintSnd(); return; }
      wire(tp);
      fillInputs(true);
    }, function (e) { snd.msg = (e && e.message) || 'The sound input did not open.'; paintSnd(); });
  }
  function wire(tp) {
    unwire();
    var ctx = tp.context, split = ctx.createChannelSplitter(2), aL = ctx.createAnalyser(), aR = ctx.createAnalyser(), aM = ctx.createAnalyser();
    aL.fftSize = aR.fftSize = 2048; aM.fftSize = 8192; aM.smoothingTimeConstant = 0.75;
    tp.source.connect(split); split.connect(aL, 0); split.connect(aR, 1); tp.source.connect(aM);
    snd.nodes = { src: tp.source, split: split, aL: aL, aR: aR, aM: aM, sr: ctx.sampleRate, bufL: new Float32Array(2048), bufR: new Float32Array(2048), fq: new Float32Array(aM.frequencyBinCount) };
    snd.msg = ''; paintSnd(); startLoop();
  }
  function unwire() {
    var n = snd.nodes; snd.nodes = null; if (!n) return;
    try { n.src.disconnect(n.split); } catch (e) { /* gone */ }
    try { n.src.disconnect(n.aM); } catch (e) { /* gone */ }
    try { n.split.disconnect(); } catch (e) { /* gone */ }
  }
  function sndStop() {
    snd.on = false; unwire(); cancelAnimationFrame(snd.raf); snd.raf = 0;
    if (App.audioIn) App.audioIn.release('deck');
    snd.msg = ''; paintSnd();
  }
  function startLoop() { if (snd.raf) return; var f = function () { snd.raf = 0; if (!snd.on || !onPage()) return; frame(); snd.raf = requestAnimationFrame(f); }; snd.raf = requestAnimationFrame(f); }
  function fillInputs(ask) {
    var sel = root && root.querySelector('#dx-input'); if (!sel || !App.audioIn) return;
    App.audioIn.devices(ask).then(function (list) {
      var cur = App.store.get('audio.inId', '');
      sel.innerHTML = '<option value="">System default</option>' + (list || []).filter(function (d) { return d.kind === 'audioinput' && d.deviceId && !/^(default|communications)$/.test(d.deviceId); }).map(function (d) {
        return '<option value="' + esc(d.deviceId) + '"' + (d.deviceId === cur ? ' selected' : '') + '>' + esc(d.label || 'Input') + '</option>';
      }).join('');
    }, function () { /* keep the default */ });
  }
  function paintSnd() {
    var b = root && root.querySelector('#dx-sndgo'); if (!b) return;
    b.textContent = snd.on ? 'Stop' : 'Show the sound'; b.setAttribute('aria-pressed', String(snd.on)); b.classList.toggle('active', snd.on);
    var st = App.audioIn ? App.audioIn.state : {};
    root.querySelector('#dx-sndsub').textContent = snd.on && snd.nodes ? (st.label || 'Sound input') + ' · picture only, never to the speakers' : 'The synth’s audio, as a picture';
    root.querySelector('#dx-sndmsg').textContent = snd.msg;
    root.querySelector('#dx-sound').classList.toggle('live', !!(snd.on && snd.nodes));
  }
  function fit(cv) {
    var r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1, w = Math.max(10, Math.round(r.width * d)), h = Math.max(10, Math.round(r.height * d));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    return { c: cv.getContext('2d'), w: w, h: h, d: d };
  }
  function css(name) { return getComputedStyle(root).getPropertyValue(name).trim() || '#ffab47'; }
  // one frame: read the analysers (or a test feed), draw, update readouts
  function frame() {
    var n = snd.nodes, L0, R0, F, sr;
    if (snd.fake) { L0 = snd.fake.L; R0 = snd.fake.R; F = snd.fake.F; sr = snd.fake.sr; }
    else if (n) { n.aL.getFloatTimeDomainData(n.bufL); n.aR.getFloatTimeDomainData(n.bufR); n.aM.getFloatFrequencyData(n.fq); L0 = n.bufL; R0 = n.bufR; F = n.fq; sr = n.sr; }
    else return;
    var cw = root.querySelector('#dx-wave'), cs = root.querySelector('#dx-spec'); if (!cw || !cs) return;
    var acc = css('--sl-accent'), info = css('--sl-info'), line = 'rgba(255,255,255,.08)';
    // waveform: trigger on a rising zero crossing, ~25 ms window
    var W = fit(cw), c = W.c, span = Math.min(L0.length - 1, Math.round(sr * 0.025)), start = 0;
    for (var i = 1; i < L0.length - span; i++) if (L0[i - 1] < 0 && L0[i] >= 0) { start = i; break; }
    c.clearRect(0, 0, W.w, W.h);
    c.strokeStyle = line; c.lineWidth = 1; c.beginPath(); c.moveTo(0, W.h / 2); c.lineTo(W.w, W.h / 2); c.stroke();
    [[R0, info, 0.55], [L0, acc, 1]].forEach(function (z) {
      c.strokeStyle = z[1]; c.globalAlpha = z[2]; c.lineWidth = 1.6 * W.d; c.beginPath();
      for (var k = 0; k <= span; k++) { var x = k / span * W.w, y = (1 - (z[0][start + k] || 0)) * W.h / 2; if (k) c.lineTo(x, y); else c.moveTo(x, y); }
      c.stroke();
    });
    c.globalAlpha = 1;
    // spectrum: 30 Hz - 16 kHz on a log scale
    var S2 = fit(cs), s = S2.c, lo = 30, hi = 16000, span2 = Math.log(hi / lo), binHz = sr / 2 / F.length;
    s.clearRect(0, 0, S2.w, S2.h);
    s.fillStyle = 'rgba(255,255,255,.03)'; s.fillRect(0, 0, Math.log(250 / lo) / span2 * S2.w, S2.h);
    s.strokeStyle = line; s.lineWidth = 1;
    [100, 1000, 10000].forEach(function (f) { var x = Math.log(f / lo) / span2 * S2.w; s.beginPath(); s.moveTo(x, 0); s.lineTo(x, S2.h); s.stroke(); });
    s.fillStyle = css('--sl-ink-faint'); s.font = (10 * S2.d) + 'px sans-serif';
    [[100, '100'], [1000, '1k'], [10000, '10k']].forEach(function (t) { s.fillText(t[1], Math.log(t[0] / lo) / span2 * S2.w + 3 * S2.d, S2.h - 4 * S2.d); });
    var g = s.createLinearGradient(0, 0, 0, S2.h); g.addColorStop(0, acc); g.addColorStop(1, /^#[0-9a-f]{6}$/i.test(acc) ? 'rgba(' + parseInt(acc.slice(1, 3), 16) + ',' + parseInt(acc.slice(3, 5), 16) + ',' + parseInt(acc.slice(5, 7), 16) + ',0.05)' : 'rgba(255,171,71,0.05)');
    s.beginPath(); s.moveTo(0, S2.h);
    var best = -200, bestF = 0, bands = [0, 0, 0], cnt = [0, 0, 0];
    for (var px = 0; px <= S2.w; px += 2) {
      var f = lo * Math.exp(px / S2.w * span2), bin = Math.min(F.length - 1, Math.round(f / binHz)), v = F[bin];
      var y2 = S2.h - Math.max(0, Math.min(1, (v + 100) / 90)) * S2.h;
      s.lineTo(px, y2);
    }
    s.lineTo(S2.w, S2.h); s.closePath(); s.fillStyle = g; s.fill();
    for (var bi = 1; bi < F.length; bi++) {
      var hz = bi * binHz; if (hz < lo || hz > hi) continue;
      var e = Math.pow(10, F[bi] / 10), band = hz < 250 ? 0 : hz < 2000 ? 1 : 2;
      bands[band] += e; cnt[band]++;
      if (F[bi] > best) { best = F[bi]; bestF = hz; }
    }
    // levels
    var pk = [0, 0], rms = [0, 0], corr = 0, eL = 0, eR = 0;
    for (var j = 0; j < L0.length; j++) {
      var a = L0[j], b2 = R0[j]; pk[0] = Math.max(pk[0], Math.abs(a)); pk[1] = Math.max(pk[1], Math.abs(b2));
      rms[0] += a * a; rms[1] += b2 * b2; corr += a * b2; eL += a * a; eR += b2 * b2;
    }
    rms = rms.map(function (x) { return Math.sqrt(x / L0.length); });
    var now = performance.now();
    [0, 1].forEach(function (ch) {
      var d = db(pk[ch]);
      snd.peak[ch] = Math.max(d, snd.peak[ch] - 1.2);
      if (d >= snd.hold[ch] || now - snd.holdT[ch] > 1500) { snd.hold[ch] = d; snd.holdT[ch] = now; }
      var pos = function (x) { return Math.max(0, Math.min(100, (x + 60) / 60 * 100)); };
      var bar = root.querySelector('[data-m="' + ch + '"]'), hold = root.querySelector('[data-h="' + ch + '"]'), mv = root.querySelector('[data-mv="' + ch + '"]');
      if (bar) { bar.style.width = pos(snd.peak[ch]).toFixed(1) + '%'; bar.classList.toggle('hot', snd.peak[ch] > -6); }
      if (hold) hold.style.left = pos(snd.hold[ch]).toFixed(1) + '%';
      if (mv) mv.textContent = snd.hold[ch] <= -99 ? '–' : snd.hold[ch].toFixed(1);
      if (pk[ch] >= 0.995) snd.clipT = now;
    });
    var clip = root.querySelector('#dx-clip'); if (clip) clip.classList.toggle('on', now - snd.clipT < 2000);
    var loud = Math.max(rms[0], rms[1]), quiet = db(loud) < -60;
    var width = eL > 1e-9 && eR > 1e-9 ? 1 - corr / Math.sqrt(eL * eR) : 0;
    var tot = bands[0] + bands[1] + bands[2] || 1, note = '';
    if (!quiet && bestF > 0) { var m = Math.round(69 + 12 * Math.log2(bestF / 440)), cents = Math.round((69 + 12 * Math.log2(bestF / 440) - m) * 100); note = mName(m) + ' <small>' + (cents >= 0 ? '+' : '') + cents + '¢ · ' + Math.round(bestF) + ' Hz</small>'; }
    snd.last = { peakL: db(pk[0]), peakR: db(pk[1]), rms: db(loud), bestF: bestF, width: width, bands: bands.map(function (x) { return x / tot; }), quiet: quiet };
    if (now - (snd.statT || 0) > 150) {
      snd.statT = now;
      var stats = root.querySelector('#dx-sndstats');
      if (stats) stats.innerHTML = quiet ? tile('Loudness', '–', 'No sound coming in') + tile('Loudest note', '–', 'Play the MODX') + tile('Bass · mid · treble', '–', '<i class="dx-bands"></i>') + tile('Stereo width', '–', 'or check the input below') :
        tile('Loudness', db(loud).toFixed(1) + ' <small>dB</small>', 'average level') +
        tile('Loudest note', note || '–', 'strongest pitch in the sound') +
        tile('Bass · mid · treble', snd.last.bands.map(function (x) { return Math.round(x * 100); }).join(' · ') + ' <small>%</small>',
          '<i class="dx-bands"><b style="flex:' + bands[0] + '"></b><b style="flex:' + bands[1] + '"></b><b style="flex:' + bands[2] + '"></b></i>') +
        tile('Stereo width', width < 0.02 ? 'Mono' : Math.round(Math.min(1, width) * 100) + ' <small>%</small>', 'how different L and R are');
    }
  }

  // ------------------------------------------------------------------ the coach
  // One plain sentence about what the last move does to the sound, and where
  // to see it - so the page teaches while you play.
  var LESSON = {
    cutoff: ['Brighter. More of the high sound gets through, so the right side of the spectrum rises.', 'Darker and more muffled. The high sound is cut, so the right side of the spectrum drops.'],
    resonance: ['A sharp peak at the cutoff: the sound gets nasal and “squelchy”. Look for the spike in the spectrum. Try it while you move Cutoff.', 'Smoother. The peak at the cutoff goes away.'],
    attack: ['Slower start: each note fades in, like strings swelling. Play a note to hear it.', 'Faster start: each note hits right away, punchy.'],
    release: ['Longer tail: notes keep ringing after you let go.', 'Shorter tail: notes stop as soon as you let go.'],
    volume: ['Louder. Watch the L and R bars grow.', 'Quieter. Watch the L and R bars shrink.'],
    pan: ['Moves to the right speaker.', 'Moves to the left speaker.'],
    reverbSend: ['More reverb: it sounds like a bigger room.', 'Less reverb: drier and closer.'],
    variationSend: ['More of the Variation effect (the second effect, named at the top).', 'Less of the Variation effect.'],
    noteShift: ['One octave higher.', 'One octave lower.'],
    tempo: ['Faster: arpeggios and motion follow the new tempo.', 'Slower: arpeggios and motion follow the new tempo.'],
    mute: ['Muted: this Part is silent now. Its bar on the keyboard map goes dim.', 'On again: this Part plays.']
  };
  var NAMES = { cutoff: 'Cutoff', resonance: 'Resonance', attack: 'Attack', release: 'Release', volume: 'Volume', pan: 'Pan', reverbSend: 'Reverb', variationSend: 'Variation', noteShift: 'Octave', tempo: 'Tempo', mute: 'Mute' };
  var coachMsg = null;
  function coach(part, field, v, before) {
    var L2 = LESSON[field]; if (!L2) return;
    var up = field === 'mute' ? !!v : v >= (before == null ? 0 : before);
    var who = part === 0 ? 'Whole sound' : (S.target === 0 && pad ? 'All Parts' : 'Part ' + part);
    coachMsg = { what: NAMES[field] + (field === 'mute' ? '' : ' ' + (up ? 'up' : 'down')), who: who, text: L2[up ? 0 : 1] };
    paintCoach();
  }
  // The box never changes size: an invisible copy of the LONGEST message sits in
  // the same grid cell, so the box is always as tall as that one and the pads
  // below never move while a finger is on them (Matt 2026-12-11).
  var COACH_START = ['1. Press <em>Show the sound</em>. 2. Hold a chord on the MODX. 3. Drag the dot on the right picture: left and right = Cutoff, up and down = Resonance.',
    'Press <em>Show the sound</em> and play the MODX: the left picture is the wave, the right picture shows low to high sounds.'];
  var coachGhost = null;
  function longestCoach() {
    if (coachGhost) return coachGhost;
    var all = COACH_START.map(function (t) { return t.replace(/<[^>]+>/g, ''); });
    Object.keys(LESSON).forEach(function (k) { all = all.concat(LESSON[k]); });
    Object.keys(PADS).forEach(function (pk) { var a = LESSON[PADS[pk][0]], b = LESSON[PADS[pk][1]];
      a.forEach(function (x) { b.forEach(function (y) { all.push(x + ' ' + y); }); }); });
    coachGhost = all.reduce(function (m, t) { return t.length > m.length ? t : m; }, '');
    return coachGhost;
  }
  function paintCoach() {
    var el = root && root.querySelector('#dx-coach'); if (!el) return;
    var ghost = '<p class="dx-ghost" aria-hidden="true">' + esc(longestCoach()) + '</p>';
    if (coachMsg) { el.innerHTML = '<b>' + esc(coachMsg.what) + '</b><span class="dx-who">' + esc(coachMsg.who) + '</span><p>' + esc(coachMsg.text) + '</p>' + ghost; el.classList.add('said'); return; }
    el.classList.remove('said');
    el.innerHTML = (S.perf ? '<b>Try this</b><p>' + COACH_START[0] + '</p>' : '<b>Start here</b><p>' + COACH_START[1] + '</p>') + ghost;
  }

  // ------------------------------------------------------------------ touch pads
  // Drag a point on the waveform (Attack x, Release y) or the spectrum (Cutoff
  // x, Resonance y): the values go to the chosen Part(s) at once, the Shape
  // sliders follow, and the picture shows the MODX's sound changing.
  var PADS = { wave: ['attack', 'release'], spec: ['cutoff', 'resonance'] };
  var pad = null;
  function targets() { if (!S.perf) return []; return S.target ? S.perf.parts.filter(function (p) { return p.part === S.target; }) : S.perf.parts.filter(function (p) { return !p.mute; }); }
  function padVal(field) { var t = targets(); if (!t.length) return 0; return Math.round(t.reduce(function (a, p) { return a + (p[field] || 0); }, 0) / t.length); }
  function paintPads() {
    if (!root) return;
    var tg = root.querySelector('#dx-targets'), perf = S.perf;
    if (tg) tg.innerHTML = perf ? '<span class="dx-lab">Touch changes</span>' +
      '<button type="button" class="dx-tgt' + (!S.target ? ' active' : '') + '" data-target="0" aria-pressed="' + !S.target + '">All Parts</button>' +
      perf.parts.map(function (p) { var on = S.target === p.part; return '<button type="button" class="dx-tgt' + (on ? ' active' : '') + '" data-target="' + p.part + '" aria-pressed="' + on + '" style="--pc:' + partColor(p.part) + '" title="' + esc(p.name) + '">' + p.part + '</button>'; }).join('') : '';
    Array.prototype.forEach.call(root.querySelectorAll('.dx-pad'), function (el) {
      var f = PADS[el.dataset.pad], x = padVal(f[0]), y = padVal(f[1]), dot = el.querySelector('.dx-dot');
      el.classList.toggle('off', !perf);
      el.setAttribute('aria-valuetext', f[0] + ' ' + x + ', ' + f[1] + ' ' + y);
      dot.style.left = ((x + 64) / 127 * 100).toFixed(1) + '%'; dot.style.top = (100 - (y + 64) / 127 * 100).toFixed(1) + '%';
      dot.style.background = S.target ? partColor(S.target) : 'var(--sl-accent)';
    });
  }
  function syncSlider(part, field, v) {
    var r = root && root.querySelector('input[data-part="' + part + '"][data-field="' + field + '"]'); if (!r) return;
    r.value = v; var lab = r.parentNode.querySelector('.dx-slv'); if (lab) lab.textContent = v > 0 ? '+' + v : String(v);
  }
  function padSet(el, e, final) {
    var r = el.getBoundingClientRect(), f = PADS[el.dataset.pad];
    var x = Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 127 - 64), y = Math.round(Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height)) * 127 - 64);
    padApply(f, x, y, final);
  }
  function padApply(f, x, y, final) {
    var x0 = padVal(f[0]), y0 = padVal(f[1]), parts = [];
    if (x !== x0 || y !== y0) {
      // one stroke = one message: keep both axes' latest direction while the finger is on the pad
      var dirs = coachMsg && coachMsg.pad === f[0] && Date.now() - coachMsg.t < 1500 ? coachMsg.dirs : {};
      if (x !== x0) dirs[f[0]] = x > x0;
      if (y !== y0) dirs[f[1]] = y > y0;
      f.forEach(function (k) { if (k in dirs) parts.push([k, dirs[k]]); });
      coachMsg = { pad: f[0], t: Date.now(), dirs: dirs, what: parts.map(function (q) { return NAMES[q[0]] + ' ' + (q[1] ? 'up' : 'down'); }).join(' · '), who: S.target ? 'Part ' + S.target : 'All Parts',
        text: parts.map(function (q) { return LESSON[q[0]][q[1] ? 0 : 1]; }).join(' ') };
      paintCoach();
    }
    var stepKey = 'modx:pad:' + (f[0] === 'attack' ? 'wave' : 'spec') + ':' + (S.target || 'all');
    targets().forEach(function (p) {
      queueEdit(p.part, f[0], x, final, stepKey); queueEdit(p.part, f[1], y, final, stepKey);
      p[f[0]] = x; p[f[1]] = y; syncSlider(p.part, f[0], x); syncSlider(p.part, f[1], y);
    });
    paintPads();
  }
  function onPadDown(e) {
    var el = e.target.closest && e.target.closest('.dx-pad'); if (!el || !S.perf) return;
    e.preventDefault(); pad = el; dragging = true;
    try { el.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ }
    el.classList.add('touching'); padSet(el, e, false);
  }
  function onPadMove(e) { if (pad) padSet(pad, e, false); }
  function onPadUp(e) { if (!pad) return; var el = pad; pad = null; dragging = false; el.classList.remove('touching'); padSet(el, e, true); }
  function onPadKey(e) {
    var el = e.target.closest && e.target.closest('.dx-pad'); if (!el || !S.perf) return;
    var d = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, 4], ArrowDown: [0, -4] }[e.key]; if (!d) return;
    e.preventDefault(); var f = PADS[el.dataset.pad];
    padApply(f, Math.max(-64, Math.min(63, padVal(f[0]) + d[0])), Math.max(-64, Math.min(63, padVal(f[1]) + d[1])), true);
  }

  // ------------------------------------------------------------------ events
  function onClick(e) {
    var t = e.target, b;
    if (t.closest('#dx-read')) { read(); return; }
    if (t.closest('#dx-sndgo')) { if (snd.on) sndStop(); else sndStart(); return; }
    if (t.closest('#dx-undo')) { undoAll(); return; }
    if (t.closest('#dx-lumibtn')) { lumiPlays(!lumiPlays()); paintLumi(); return; }
    if ((b = t.closest('[data-lumimove]'))) { moveLumi(lumiOct() + +b.dataset.lumimove); return; }
    if (t.closest('[data-grip]')) return;
    if ((b = t.closest('[data-bar]'))) { openBar(S.mapSel === +b.dataset.bar ? 0 : +b.dataset.bar); return; }
    if (t.closest('[data-ledone]')) { openBar(0); return; }
    if ((b = t.closest('[data-lekey]'))) { var pk = partOf(S.mapSel); if (pk) setLimit(pk, b.dataset.lekey, limitNow(pk, b.dataset.lekey) + +b.dataset.d, true); return; }
    if ((b = t.closest('[data-target]'))) { S.target = +b.dataset.target; paintPads(); return; }
    if ((b = t.closest('[data-mute]'))) { var p = partOf(+b.dataset.mute); if (p) { doEdit(p.part, 'mute', !p.mute); setTimeout(function () { checkEdit(p.part, 'mute'); }, 260); paintParts(); } return; }
    if ((b = t.closest('[data-shape]'))) { var n = +b.dataset.shape; S.openPart = S.openPart === n ? 0 : n; paintParts(); return; }
    if ((b = t.closest('[data-oct]'))) { var q = partOf(+b.dataset.oct); if (q) { var v = Math.max(-24, Math.min(24, q.noteShift + +b.dataset.d)); doEdit(q.part, 'noteShift', v); setTimeout(function () { checkEdit(q.part, 'noteShift'); }, 260); paintParts(); } return; }
    if ((b = t.closest('[data-tempo]')) && S.perf) { var tv = Math.max(5, Math.min(300, (S.perf.tempo || 120) + +b.dataset.tempo)); doEdit(0, 'tempo', tv); setTimeout(function () { checkEdit(0, 'tempo'); }, 260); paintParts(); }
  }
  function onInput(e) {
    var r = e.target; if (r.type !== 'range' || !r.dataset.field) return;
    var v = +r.value, f = r.dataset.field, lab = r.parentNode.querySelector('.dx-slv');
    if (lab) lab.textContent = f === 'pan' ? (v === 0 ? 'C' : v < 0 ? 'L' + (-v) : 'R' + v) : (+r.min < 0 && v > 0 ? '+' + v : String(v));
    queueEdit(+r.dataset.part, f, v, false);
    var pp = partOf(+r.dataset.part); if (pp) { pp[f] = v; paintPads(); }
    Array.prototype.forEach.call(root.querySelectorAll('input[type=range][data-part="' + r.dataset.part + '"][data-field="' + f + '"]'), function (o) {
      if (o === r) return; o.value = v; var l2 = o.parentNode.querySelector('.dx-slv'); if (l2 && lab) l2.textContent = lab.textContent;
    });
  }
  function onChange(e) {
    var r = e.target;
    if (r.id === 'dx-input') { App.audioIn.setDevice(r.value).then(function () { if (snd.on) { sndStop(); sndStart(); } }); return; }
    if (r.type === 'range' && r.dataset.field) { dragging = false; queueEdit(+r.dataset.part, r.dataset.field, +r.value, true); }
  }

  // ------------------------------------------------------------------ the LUMI shows the zones
  // On the Synth pages, when the keyboard is SPLIT - the Hub's key split (what
  // soundLAB routes, SLMidiHub.split) or a read Performance whose Parts cover
  // different keys - each key of the LUMI lights in the colour of the Part it
  // plays (the keyboard map's colours; keys no Part plays stay dark). Through
  // the one keybed engine (App.midi.claim + light, the API Pads uses: exact
  // colours by the LUMI painter, note colours otherwise), for a LUMI only (any
  // other keyboard output could be a synth that would play them). One Part
  // everywhere = no split: the app's normal lights.
  var ZONE_PAGES = { deck: 1, liveset: 1, midihub: 1, modxwave: 1 }, zones = { owned: false, lit: {} };
  // which Parts note n plays: from this page's own read, on the MODX Wave page (3.1) from what App.modx knows
  function zoneParts(n) {
    var X = App.modx; if (App.active !== 'modxwave') return partsFor(n);
    return !X || !X.fresh() ? [] : X.parts().filter(function (p) { var a = X.get('fromNote', p.p), b = X.get('toNote', p.p); return !p.mute && X.get('keyboard', p.p) !== 0 && a !== null && n >= a && n <= b; }).map(function (p) { return { part: p.p }; });
  }
  function zoneMap() {
    var hub = window.SLMidiHub && SLMidiHub.api, up = hub && hub.lumiShift ? 12 * hub.lumiShift() : 0;   // the band was moved (2.8.3): a key plays what it plays there
    var known = App.active === 'modxwave' ? !!(App.modx && App.modx.fresh()) : !!S.perf;
    var r = App.midi.range(), hs = window.SLMidiHub && SLMidiHub.split ? SLMidiHub.split.get() : null, out = {}, seen = {}, n, part, ps;
    if (hs && (hs.on === false || (hs.port && !/lumi/i.test(hs.port)))) hs = null;   // off, or a split for another keyboard
    for (n = r.lo; n <= r.hi; n++) {
      if (hs && n < hs.at) part = hs.parts[0];
      else if (hs && hs.at2 && n < hs.at2) part = hs.parts[1];
      else { ps = zoneParts(n + up); part = ps.length ? ps[0].part : known ? 0 : hs ? 1 : 0; }   // above a Hub split: the LUMI's own channel (Part 1)
      if (part) { out[n] = part; seen[part] = 1; }
    }
    return Object.keys(seen).length > 1 ? out : null;
  }
  function paintZones(show) {
    var m = App.midi, want = null, n, v;
    if (!m || !m.claim || !m.light || !window.SLNotePalette) return;
    var ds = m.displayState;                             // the light output itself is a LUMI (never a synth)
    if (show !== false && ZONE_PAGES[App.active] && m.lumi && m.hasOutput && ds && ds.connected) want = zoneMap();
    if (!want) {
      if (zones.owned) { zones.owned = false; zones.lit = {}; m.release('zones'); }
      return;
    }
    if (!zones.owned) { m.claim('zones'); zones.owned = true; zones.lit = {}; }
    for (n in zones.lit) if (!want[n]) { m.dark(+n); delete zones.lit[n]; }
    for (n in want) {
      v = SLNotePalette.nearest(PART_HEX[(want[n] - 1) % 8]);
      if (zones.lit[n] !== v) { m.light(+n, v); zones.lit[n] = v; }
    }
  }
  function relightZones() { zones.lit = {}; paintZones(); }

  // ------------------------------------------------------------------ wiring
  App.on('midihub:split', function () { paintZones(); });
  App.on('midi:range', function () { paintZones(); paintLumi(); });
  App.on('midihub:lumishift', function () { paintZones(); paintLumi(); });
  App.on('midihub:lumiplays', function () { paintLumi(); });
  // the rig learned what the output is (or the output changed): the MODX view follows
  App.on('rig', function () { readElsewhere(); if (!root) return; paintLumi(); if (App.active === 'deck') { paintNow(); if (!S.perf && !S.reading && isModx()) autoRead(600); } });
  ['lights:master', 'lights:painter'].forEach(function (ev) { App.on(ev, function () { if (zones.owned) relightZones(); }); });
  App.on('midi:raw', onRaw);
  App.on('midi:out', onOut);
  // the MODX Wave page (or its app) changed the sound: what was read here is old, it is read again when this page shows
  App.on('modx', function (n) { if (App.active === 'modxwave' && (n.head || n.vals)) paintZones(); if (S.perf && (n.moved || (n.head && App.modx.sound && App.modx.sound !== S.perf.name))) S.stale = true; });
  App.on('audioin:state', function () { if (snd.on && !snd.nodes && App.audioIn.tap('deck')) wire(App.audioIn.tap('deck')); paintSnd(); });
  App.on('midi:state', function () { paintZones(); paintLumi(); if (App.active === 'deck') { paintNow(); if (!S.perf && isModx()) autoRead(600); } });
  document.addEventListener('visibilitychange', function () { if (document.hidden && snd.on) sndStop(); });

  window.SLDeckModx = {
    mount: mount,
    show: function () { paintAll(); paintZones(); if ((!S.perf || S.stale) && isModx()) autoRead(S.perf ? 60 : 500); if (snd.on) startLoop(); },   // (an old read: again at once, before anything is changed on it)
    hide: function () { if (snd.on) sndStop(); S.held = {}; clearTimeout(autoT); paintZones(false); },
    // the LUMI's zone lights (Live set + Hub call these from their onShow / onHide)
    zones: function (show) { paintZones(show); return zones.owned ? JSON.parse(JSON.stringify(zones.lit)) : null; },
    read: read,
    keyParts: keyParts,
    bendRange: bendRange,
    name: function () { return S.perf && !S.stale && isModx() ? (S.perf.name || null) : null; },
    undo: undoAll,
    state: function () { return { coach: coachMsg, target: S.target, perf: S.perf, reading: S.reading, readFail: S.readFail, scene: S.scene, held: Object.keys(S.held).map(Number), chord: chordOf(Object.keys(S.held).map(Number)), clockBpm: S.clockBpm, original: Object.keys(S.original), checks: S.checks, snd: { on: snd.on, wired: !!snd.nodes, last: snd.last, msg: snd.msg }, modx: isModx() }; },
    chordOf: chordOf,
    // test hook: draw one frame from given samples (L, R Float32Array; F = dB per bin)
    feedAudio: function (fake) { snd.fake = fake; snd.on = true; paintSnd(); frame(); return snd.last; }
  };
})();
