// The trim (soundLAB 2.5.0 to 2.5.4, December 2026): what left the app is gone,
// what stays still works, and the data older versions saved on the same origin
// is never touched. A later cut or fold adds its checks to this file.
//
// 2.5.4 = the "Super saw" synth sound is out (the owner asked for it):
//   - the Keyboard sound picker on Piano lists the grand piano and three synth
//     sounds; no sound is called Super saw
//   - a saved Super saw plays the grand piano (the saved value is rewritten
//     only by the next pick); Learn > Synth > "Synth keyboard" opens Piano
//     with Soft keys
//   - no code picks a synth sound by its place in the list: the Woodshed and
//     the guided performance player ask for Soft keys by its id
//
// A2c = the LUMI practice page under Keys is out (2.5.3), with its own port
// pickers, its simulated keyboard and the synth sound route (js/lumi-practice.js,
// js/practice-router.js). Its two drills are Exercises levels that light the
// keys through the one shared lighting engine:
//   - no LUMI panel, script, style sheet or button under Keys; an old link
//     lands on Piano and says where the drills are, a remembered Keys member
//     says it once
//   - "Find the note on the keys" and "Play the chord" in Exercises hand their
//     target keys to App.midi.guide while the question is open
//   - the LUMI Display and Scale Lock switches in the key menu stay
//
// A2b = the Synth page under Keys is out (2.5.2). It was the Piano keyboard
// with a synth sound, so the Keyboard sound picker on Piano (labelled Voice
// before) does its job:
//   - no Synth panel and no Synth button under Keys (the Synth TAB with Deck,
//     Live and Hub stays); an old link lands on Piano and says where the sound
//     is picked, a remembered Keys member says it once
//   - a pick stores the sound and the last synth sound; App.keys.setVoice sets
//     it for other pages; a MIDI key plays the picked sound
//   - Learn > Synth > "Synth keyboard" opens Piano with the last synth sound,
//     with the scale lessons in view (the Synth page hid them)
//
// A2a = the Trainer page is out (2.5.1). One-minute chord changes is a card on
// Chords with the Trainer's saved pair and best scores, the random prompts are
// a fold on Practice > Today (3.0; suite prompts); the session log and the interval ear trainer
// are gone:
//   - no Trainer panel, pill, tour or control; an old link lands on Chords and
//     says where things went, a remembered Train member says it once
//   - the Trainer's session log and ear-trainer keys are never written
//
// A1 = the Studio space, the loop/song sequencer, the sampler and its
// database, and the plug-in API are out:
//   - the panels are exactly the page list plus Settings; no Studio tab or pill
//   - the removed controls and globals are gone, the sound library is kept
//   - a stored 1.x plug-in is never run; the sampler database is never opened
//   - stored Studio / plug-in / workspace keys are byte-identical after every
//     page was visited and the kept sounds were played (the live 1.x app on
//     this origin still owns them)
//   - a stale workspace or page id lands on Exercises, never on a blank page
//   - Backup import skips the keys of removed features and says so
// No hardware: no MIDI device, no microphone. Sound runs into a muted context.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;

// ---- what this app is (A2 and A3b edit these lists) ----
// the page list of js/app.js (PAGES), in its order; Settings is an overlay page
// (3.0: the gear pages are pages of this app again: tests/nav + tests/gear; 3.1: the MODX Wave page came before them;
// 3.3: the Synth page 'deck' went, what only it had is on MODX Wave, Live sets and MIDI)
const PAGES = ['quiz', 'practiceplan', 'fretboard', 'tab', 'notation', 'helix', 'chords', 'piano', 'chart', 'pads',
  'modxwave', 'liveset', 'midihub', 'beatpad', 'songs', 'jam', 'shed', 'vocal', 'tuner', 'theory'];
// pages that left the app: App.switchTo(id) goes where MOVED in js/app.js says (home when it names no page) and says why
const STUDIO = { say: /Studio is no longer part of soundLAB\./, to: 'quiz' };
const MOVED = { arrange: STUDIO, tracks: STUDIO, song: STUDIO, ideas: STUDIO,
  trainer: { say: /Trainer page is gone\. Chord changes are on Guitar › Chords, random ideas on Practice › Today, ear tests in Exercises\./, to: 'chords' },
  synth: { say: /Synth page is gone\..*pick a synth under Keyboard sound/, to: 'piano' },
  deck: { say: /Synth page is part of MODX Wave now.*Knobs and saved sounds are under Gear › MIDI\./, to: 'modxwave' },
  lumipractice: { say: /LUMI practice page is gone\..*drills are in Practice › Exercises\..*Key lights work on every page/, to: 'piano' } };
// a tab or pill with one of these names would be a way into a removed page ("Songs" is not "Song")
const GONE_LABELS = /^(studio|sketch|timeline|editor|song|ideas|trainer|lumi)$/i;
// controls that went with the Studio, the capture, the sequencer and the plug-in API, (2.5.1) the Trainer's four cards and (2.5.3) the LUMI practice page
const GONE_IDS = ['space-btn', 'cx-rec', 'cx-rec-msg', 'wipe', 'set-click', 'set-retro', 'set-voice', 'set-plugin-file',
  'ws-track', 'pd-play', 'pd-rec', 'pd-click', 'pd-clear', 'pd-recinfo', 'pd-track', 'pd-mk',
  'tr-sess-start', 'tr-sess-label', 'tr-sess-list', 'tr-pr-key', 'tr-pr-chal', 'tr-pr-go', 'tr-ear-play', 'tr-ear-grid', 'tr-cc-start', 'tr-cc-count',
  'lp-mode', 'lp-flow', 'lp-kind', 'lp-low', 'lp-channel', 'lp-start', 'lp-stop', 'lp-check', 'lp-next', 'lp-answers', 'lp-input', 'lp-output', 'lp-sound-output', 'lp-arm', 'lp-test'];
// help tours of removed pages (js/help.js)
const GONE_TOURS = ['song', 'arrange', 'tracks', 'ideas', 'trainer', 'deck'];
// keys of removed features: no 2.0 code writes or deletes them (same pattern as the Backup skip in js/settings.js)
const DEAD = '^guitarlab\\.(st\\.|sd\\.|ideas\\.|song\\.|plugins\\.|app\\.space$|app\\.tabStudio$|app\\.click$|pads\\.track$|tr\\.sessions$|tr\\.earBest$|tr\\.earHarm$)';

// what a 1.x profile holds. Raw strings, oddly spaced on purpose: a read-and-
// write-back of the JSON would change the bytes and show up below.
const PLUGIN_CODE = 'window.__pluginRan = (window.__pluginRan || 0) + 1;';
const OLD = {
  'st.tracks': '[ {"id":"t1","name":"Drums","kind":"drums","steps":[[1,0,0,0],[0,0,1,0]],"mix":{"vol":80,"mute":false,"solo":false}} ]',
  'st.bars': '2',
  'st.armed': '"t1"',
  'ideas.list': '[ {"id":"i1","name":"Idea 1","key":"A minor","bpm":120,"notes":[{"m":60,"t":0,"d":0.5}]} ]',
  'song.name': '"My song"',
  'sd.retroSecs': '30',
  'sd.playVoice': '"keys"',
  'plugins.list': '[ ' + J({ id: 'pold', name: 'old-plugin', code: PLUGIN_CODE, on: true, error: '' }) + ' ]',
  'app.space': '"studio"',
  'app.tabStudio': '"arrange"',
  'app.click': 'true',
  'pads.track': '"t1"',
  'tr.sessions': '[ {"dateISO":"2026-11-02T18:00:00.000Z","minutes":12,"label":"barre chords"} ]',
  'tr.earBest': '7',
  'tr.earHarm': 'true'
};
// what the Trainer saved for the one tool that stays: the pair and its best score
const KEPT = { 'tr.ccA': '"Am"', 'tr.ccB': '"F"', 'tr.best.Am-F': '31' };

// raw = { key: exact stored string }; json = { key: value } (stored as JSON, like App.store)
async function newPage(browser, raw, json) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(([raw, json]) => {
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    if (!sessionStorage.getItem('__seeded')) { // once: a reload must not put back what the app removed
      sessionStorage.setItem('__seeded', '1');
      for (const k in raw) localStorage.setItem('guitarlab.' + k, raw[k]);
      for (const k in json) localStorage.setItem('guitarlab.' + k, JSON.stringify(json[k]));
    }
    // every later write to localStorage: [what, key, value (kept for app.tab only)]
    window.__writes = [];
    const set = Storage.prototype.setItem, remove = Storage.prototype.removeItem, clear = Storage.prototype.clear;
    Storage.prototype.setItem = function (k, v) { if (this === window.localStorage) window.__writes.push(['set', String(k), String(k) === 'guitarlab.app.tab' ? String(v) : '']); return set.apply(this, arguments); };
    Storage.prototype.removeItem = function (k) { if (this === window.localStorage) window.__writes.push(['remove', String(k), '']); return remove.apply(this, arguments); };
    Storage.prototype.clear = function () { if (this === window.localStorage) window.__writes.push(['clear', '*', '']); return clear.apply(this, arguments); };
    // every database the page opens or deletes
    window.__idb = [];
    if (window.IDBFactory) {
      const open = IDBFactory.prototype.open, del = IDBFactory.prototype.deleteDatabase;
      IDBFactory.prototype.open = function (name) { window.__idb.push('open ' + name); return open.apply(this, arguments); };
      IDBFactory.prototype.deleteDatabase = function (name) { window.__idb.push('delete ' + name); return del.apply(this, arguments); };
    }
    window.__wait = ms => new Promise(r => setTimeout(r, ms));
    // a panel the user can see: it is the active one, it is laid out and it has content
    window.__seen = id => { const p = document.getElementById('panel-' + id); if (!p) return false; const r = p.getBoundingClientRect();
      return p.classList.contains('active') && getComputedStyle(p).display !== 'none' && r.height > 0 && p.children.length > 0; };
    window.__shown = () => Array.from(document.querySelectorAll('main > .panel.active')).map(p => p.id.slice(6)).join(',');
    window.__toast = () => { const t = document.getElementById('app-toast'); return t && !t.hidden ? t.textContent : ''; };
  }, [raw || {}, json || {}]);
  const page = await ctx.newPage(), errs = [], logs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() !== 'error') return; const u = (m.location() && m.location().url) || ''; if (/Failed to load resource/.test(m.text()) && !/127\.0\.0\.1/.test(u)) return; logs.push(m.text() + (u ? ' @' + u : '')); });
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.active);
  await page.waitForTimeout(250);
  return { ctx, page, errs, logs };
}
const lines = a => a.length ? '\n    ' + a.join('\n    ') : '';

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });

  // ---------------------------------------------------------------- A1
  console.log('# A1 boot on a 1.x profile: Studio data, a stored plug-in, the Studio workspace left open');
  let { ctx, page, errs, logs } = await newPage(browser, Object.assign({}, OLD, KEPT));
  const boot = await page.evaluate(() => ({
    active: App.active, shown: __shown(), seen: __seen('quiz'),
    panels: Array.from(document.querySelectorAll('main > .panel[id^="panel-"]')).map(el => el.id.slice(6)).sort(),
    broken: Array.from(document.querySelectorAll('.panel .error')).map(e => e.textContent).filter(t => /failed to load|crashed during init/.test(t)),
    space: document.documentElement.hasAttribute('data-space')
  }));
  ok(boot.active === 'quiz' && boot.shown === 'quiz' && boot.seen,
    'stale workspace (app.space = studio, app.tabStudio = arrange): the app boots to Exercises with a visible panel: ' + J([boot.active, boot.shown, boot.seen]));
  const want = PAGES.concat('settings').sort();
  ok(boot.panels.join('|') === want.join('|'), 'the panels are exactly the page list plus Settings (' + want.length + ')' +
    (boot.panels.join('|') === want.join('|') ? '' : '\n    extra: ' + J(boot.panels.filter(p => !want.includes(p))) + '\n    missing: ' + J(want.filter(p => !boot.panels.includes(p)))));
  ok(boot.broken.length === 0, 'every panel has its module: no "failed to load" or "crashed" notice' + lines(boot.broken));
  ok(!boot.space, 'no workspace marker (data-space) on <html>');

  console.log('# A1 gone from the window, kept as a sound library');
  const win = await page.evaluate((tours) => {
    const D = window.DAW || {};
    return {
      tours: tours.filter(id => window.Help && Help.TOURS && Help.TOURS[id]),
      gone: { SoundLab: typeof window.SoundLab, 'DAW.engine': typeof D.engine, 'DAW.createSampler': typeof D.createSampler, 'DAW.samples': typeof D.samples,
        'DAW.buildFx': typeof D.buildFx, 'DAW.fxPlugins': typeof D.fxPlugins },
      // 3.0: one app, no spaces at all (2.6.2 had a Gear space, 2.7.0 a Gear app); a Studio space never comes back
      space: typeof App.space, studio: typeof App.setSpace,
      kept: { 'DAW.createSynth': typeof D.createSynth, 'DAW.guardPitched': typeof D.guardPitched, 'DAW.createDrums': typeof D.createDrums,
        'DAW.SYNTH_PRESETS': Array.isArray(D.SYNTH_PRESETS) && D.SYNTH_PRESETS.length > 0 ? 'list' : typeof D.SYNTH_PRESETS,
        'DAW.DRUM_LANES': Array.isArray(D.DRUM_LANES) && D.DRUM_LANES.length === 8 ? 'list' : typeof D.DRUM_LANES, 'App.addPage': typeof App.addPage },
      daw: Object.keys(D).sort().join(' ')
    };
  }, GONE_TOURS);
  const stillThere = Object.keys(win.gone).filter(k => win.gone[k] !== 'undefined');
  ok(stillThere.length === 0, 'gone from the window: ' + Object.keys(win.gone).join(', ') + (stillThere.length ? '\n    still there: ' + stillThere.join(', ') : ''));
  ok(win.space === 'undefined' && win.studio === 'undefined', 'no workspaces: a stored app.space = studio is not read, and there is no App.space or App.setSpace: ' + J([win.space, win.studio]));
  ok(win.tours.length === 0, 'no help tour is left for a removed page (' + GONE_TOURS.join(', ') + ')' + lines(win.tours));
  const keptWant = { 'DAW.createSynth': 'function', 'DAW.guardPitched': 'function', 'DAW.createDrums': 'function', 'DAW.SYNTH_PRESETS': 'list', 'DAW.DRUM_LANES': 'list', 'App.addPage': 'function' };
  const lostKept = Object.keys(keptWant).filter(k => win.kept[k] !== keptWant[k]);
  ok(lostKept.length === 0, 'kept: the synth, its presets, the pitch guard, the drum kit and its eight lanes, App.addPage (window.DAW = ' + win.daw + ')' +
    (lostKept.length ? '\n    wrong: ' + J(lostKept.map(k => k + ' is ' + win.kept[k])) : ''));

  // from here on, count what the kept sound library is asked to play (page:what)
  await page.evaluate(() => {
    window.__sound = { synths: 0, synthNotes: 0, drums: [] };
    const mkSynth = DAW.createSynth, mkDrums = DAW.createDrums;
    DAW.createSynth = function () { const s = mkSynth.apply(this, arguments); __sound.synths++;
      const on = s.noteOn; s.noteOn = function () { __sound.synthNotes++; return on.apply(this, arguments); }; return s; };
    DAW.createDrums = function () { const k = mkDrums.apply(this, arguments);
      const on = k.noteOn; k.noteOn = function (lane) { __sound.drums.push(App.active + ':' + lane); return on.apply(this, arguments); }; return k; };
  });

  console.log('# A1 every page opens; no way into a removed page');
  const tour = await page.evaluate(async (ids) => {
    const seen = [], labels = {};
    const read = () => document.querySelectorAll('.tabbar-btn, .subtab').forEach(b => { const t = (b.textContent || '').trim(); if (t) labels[t] = 1; });
    read();
    for (const id of ids) { App.switchTo(id); await __wait(200); read(); seen.push({ id, active: App.active, shown: __shown(), seen: __seen(id) }); }
    return { seen, labels: Object.keys(labels) };
  }, PAGES.concat('settings'));
  const lost = tour.seen.filter(x => x.active !== x.id || x.shown !== x.id || !x.seen);
  ok(lost.length === 0, 'visited ' + tour.seen.length + ' pages, each one the active page with its own panel visible' + (lost.length ? '\n    not shown: ' + J(lost) : ''));
  const badLabels = tour.labels.filter(t => GONE_LABELS.test(t));
  ok(tour.labels.includes('Practice') && badLabels.length === 0, 'no tab or pill reads Studio, Sketch, Timeline, Editor, Song, Ideas, Trainer or LUMI (' + tour.labels.length + ' labels seen)' +
    (badLabels.length ? '\n    found: ' + badLabels.join(', ') : ''));
  const gone = await page.evaluate((ids) => ({
    found: ids.filter(id => document.getElementById(id)),
    cards: Array.from(document.querySelectorAll('#panel-settings h2, #panel-settings h3')).map(h => h.textContent.trim()).filter(t => /^(studio|plug-?ins?)$/i.test(t)),
    pads: document.querySelectorAll('#pd-grid .pd-pad').length, remap: ['pd-remap', 'pd-mapreset', 'pd-maphint'].every(id => document.getElementById(id))
  }), GONE_IDS);
  ok(gone.found.length === 0, 'gone from the page after every page was opened: #' + GONE_IDS.join(', #') + (gone.found.length ? '\n    still there: #' + gone.found.join(', #') : ''));
  ok(gone.cards.length === 0, 'Settings has no Studio card and no Plugins card' + lines(gone.cards));
  ok(gone.pads === 8 && gone.remap, 'Pads is play-only: eight pads and Remap stay: ' + J([gone.pads, gone.remap]));

  console.log('# A2a the Trainer page is gone; one-minute chord changes is on Chords with the old pair and best score, the random prompts are on Practice > Today');
  const a2 = await page.evaluate(async () => {
    const q = id => document.getElementById(id), o = {};
    App.switchTo('shed'); await __wait(200);
    o.pills = Array.from(document.querySelectorAll('#subnav .subtab')).map(b => b.textContent.trim()).join('|');
    o.script = !!document.querySelector('script[src*="trainer.js"]');
    App.switchTo('chords'); await __wait(200);
    o.cards = Array.from(document.querySelectorAll('#panel-chords .card > h2')).map(h => h.textContent.trim());
    o.pair = [q('ch-cc-a') && q('ch-cc-a').value, q('ch-cc-b') && q('ch-cc-b').value];
    o.best = q('ch-cc-best') ? q('ch-cc-best').textContent : null;
    o.rest = [q('ch-cc-clock') && q('ch-cc-clock').textContent, q('ch-cc-count') && q('ch-cc-count').disabled, q('ch-cc-start') && !q('ch-cc-start').disabled];
    App.switchTo('practiceplan'); await __wait(200);
    o.prompts = Array.from(document.querySelectorAll('#panel-practiceplan #pp-prompts .row .btn')).map(b => b.textContent.trim()).join('|');
    App.switchTo('quiz'); await __wait(150);
    return o;
  });
  ok(a2.pills === 'Today|Exercises|Woodshed|Circle' && !a2.script, 'the Woodshed\'s section is Today | Exercises | Woodshed | Circle (no Trainer) and js/trainer.js is not loaded: ' + J([a2.pills, a2.script]));
  ok(a2.cards.join('|') === 'Chord explorer|Progression player|One-minute chord changes', 'Chords has three cards, the third is One-minute chord changes: ' + J(a2.cards));
  ok(a2.pair.join() === 'Am,F' && a2.best === 'Best: 31', 'the card opens on the pair the Trainer saved (Am, F) with its best score: ' + J([a2.pair, a2.best]));
  ok(a2.rest[0] === '60' && a2.rest[1] === true && a2.rest[2] === true, 'at rest: 60 on the clock, the +1 button locked, Start open: ' + J(a2.rest));
  ok(a2.prompts === 'Random key|Random mode|Random chord|Random challenge', 'Today has the random prompts with their four buttons: ' + J(a2.prompts));

  console.log('# A1 the kept sounds work with no engine');
  const snd = await page.evaluate(async () => {
    const o = {};
    // Piano: pick a synth in the Keyboard sound picker, play a key
    App.switchTo('piano'); await __wait(200);
    const sel = document.getElementById('pn-voice');
    const preset = sel && Array.from(sel.options).map(x => x.value).find(v => v !== 'piano');
    o.presets = sel ? sel.options.length : 0;
    if (preset) { sel.value = preset; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    o.voice = sel ? sel.value : null; o.preset = preset || null;
    const key = document.querySelector('#pn-svg .pn-key[data-midi="60"]') || document.querySelector('#pn-svg .pn-key[data-midi]');
    if (key) key.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    await __wait(120);
    o.key = !!key; o.synths = __sound.synths; o.synthNotes = __sound.synthNotes;
    if (sel) { sel.value = 'piano'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    // Jam: start, let the first bar be scheduled, stop
    App.switchTo('jam'); await __wait(250);
    const play = document.getElementById('jam-play'), fin = document.getElementById('jam-finish');
    o.jam = !!play && !!fin;
    if (o.jam) {
      play.click();
      const t0 = Date.now();
      while (Date.now() - t0 < 3000 && !__sound.drums.some(d => d.indexOf('jam:') === 0)) await __wait(25);
      o.jamRuns = !fin.disabled; o.jamDrums = __sound.drums.filter(d => d.indexOf('jam:') === 0).length;
      play.click(); await __wait(100);
      o.jamStopped = fin.disabled;
    }
    // Pads: one hit by touch
    App.switchTo('pads'); await __wait(200);
    const pad = document.querySelector('#pd-grid .pd-pad[data-lane="0"]');
    if (pad) pad.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    o.pad = !!pad; o.padFlash = !!pad && pad.classList.contains('pd-hit'); o.padDrums = __sound.drums.filter(d => d === 'pads:0').length;
    await __wait(150);
    // the drum kit by itself: every lane, straight into the output
    try {
      const ctx = App.getAudio(), kit = DAW.createDrums(ctx);
      kit.output.connect(ctx.destination);
      for (let lane = 0; lane < DAW.DRUM_LANES.length; lane++) kit.noteOn(lane, 0.8, ctx.currentTime);
      kit.allNotesOff(); kit.dispose();
      o.kit = 'ok';
    } catch (e) { o.kit = String(e && e.message || e); }
    App.switchTo('quiz'); await __wait(150);
    return o;
  });
  ok(snd.presets > 1 && snd.preset && snd.voice === snd.preset, 'Piano: the Keyboard sound picker lists the synth sounds and takes one: ' + J([snd.presets, snd.preset, snd.voice]));
  ok(snd.key && snd.synths >= 1 && snd.synthNotes >= 1, 'Piano: a key played with a synth sound goes through DAW.createSynth: ' + J([snd.key, snd.synths, snd.synthNotes]));
  ok(snd.jam && snd.jamRuns && snd.jamDrums >= 1, 'Jam starts and its drum kit plays through DAW.createDrums: ' + J([snd.jam, snd.jamRuns, snd.jamDrums]));
  ok(snd.jamStopped, 'Jam stops again');
  ok(snd.pad && snd.padFlash && snd.padDrums === 1, 'Pads: a hit flashes the pad and plays its own drum kit: ' + J([snd.pad, snd.padFlash, snd.padDrums]));
  ok(snd.kit === 'ok', 'DAW.createDrums(ctx).noteOn(...) plays all eight lanes: ' + snd.kit);

  console.log('# A2b the Synth page is gone; the Keyboard sound picker on Piano has its sounds');
  const a2b = await page.evaluate(async () => {
    const q = id => document.getElementById(id), o = {};
    const read = k => { try { return JSON.parse(localStorage.getItem('guitarlab.' + k)); } catch (e) { return 'unreadable'; } };
    const lessons = () => { const c = q('pn-lessons'); return !!c && getComputedStyle(c).display !== 'none' && c.getBoundingClientRect().height > 0; };
    const key = async midi => { const n = __sound.synthNotes; App.emit('midi:note', { on: true, midi, vel: 100, chan: 0 }); await __wait(60);
      App.emit('midi:note', { on: false, midi, vel: 0, chan: 0 }); return __sound.synthNotes - n; };
    App.switchTo('piano'); await __wait(200);
    o.pills = Array.from(document.querySelectorAll('#subnav .subtab')).map(b => b.textContent.trim()).join('|');
    o.tabs = Array.from(document.querySelectorAll('#tabbar .tabbar-btn')).map(b => b.textContent.trim()).join('|');
    o.panel = !!q('panel-synth');
    const sel = q('pn-voice'), field = sel && sel.closest('label');
    o.label = field ? Array.from(field.childNodes).filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join('') : null;
    o.options = sel ? Array.from(sel.options).map(x => x.textContent.trim()) : [];
    o.sounds = Array.from(document.querySelectorAll('#panel-piano label')).filter(l => Array.from(l.childNodes).filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join('') === o.label).length;
    o.lessons = lessons();
    if (!sel || !App.keys || !App.keys.setVoice) return o;
    o.api = true;
    // a pick by hand: the sound is stored, and so is the last synth sound
    sel.value = 'pad'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    o.pick = [read('pn.voice'), read('pn.synthPreset'), App.keys.voice()];
    // another page sets it through App.keys.setVoice; a sound that does not exist changes nothing
    o.set = App.keys.setVoice('keys'); o.afterSet = [sel.value, read('pn.voice'), read('pn.synthPreset'), App.keys.voice()];
    o.bad = App.keys.setVoice('nosuchsound'); o.afterBad = [sel.value, read('pn.voice'), read('pn.synthPreset'), App.keys.voice()];
    o.synthKey = await key(60);
    // back to the grand piano: the last synth sound stays remembered
    o.grand = App.keys.setVoice('piano'); o.afterGrand = [sel.value, read('pn.voice'), read('pn.synthPreset'), App.keys.voice()];
    o.grandKey = await key(62);
    // Learn: the Synth instrument's "Synth keyboard" opens Piano with the last synth sound
    const before = App.learnInstruments.get();
    const learn = async () => {
      App.switchTo('quiz'); await __wait(150);
      App.learnInstruments.set('synth'); await __wait(80);
      const b = Array.from(document.querySelectorAll('#learn-instrument-links button')).find(x => /Synth keyboard/.test(x.textContent));
      if (!b) return null;
      b.click(); await __wait(250);
      return [App.active, __shown(), __seen('piano'), sel.value, read('pn.voice'), lessons(), ((q('pn-lessons').textContent || '').match(/Credit: (\w+)/) || [])[1]];
    };
    o.learn = await learn();
    o.learnKey = await key(64);
    // a remembered sound that is no longer in the list: Soft keys
    App.keys.setVoice('piano'); App.store.set('pn.synthPreset', 'nosuchsound');
    o.learnGone = await learn();
    // leave it as it was found: the grand piano, the Learn category
    App.keys.setVoice('piano'); App.learnInstruments.set(before); await __wait(80);
    o.creditAfter = ((q('pn-lessons').textContent || '').match(/Credit: (\w+)/) || [])[1];
    return o;
  });
  ok(a2b.pills === 'Piano|Charts|Pads' && !a2b.panel, 'Keys is Piano | Charts | Pads and there is no Synth panel: ' + J([a2b.pills, a2b.panel]));
  ok(a2b.tabs === 'Practice|Guitar|Keys|Voice|Songs|Gear', 'no Synth tab among the sections (the synth controls are Gear > Synth, another thing): ' + J(a2b.tabs));
  ok(a2b.label === 'Keyboard sound' && a2b.options.join('|') === 'Grand piano|Warm pad|Soft keys|Round bass',
    'the picker on Piano is called Keyboard sound and lists the grand piano and the three synth sounds: ' + J([a2b.label, a2b.options]));
  ok(a2b.sounds === 1, 'it is the only control on the page labelled with that name (the runner keeps its own Sound checkbox): ' + a2b.sounds);
  ok(a2b.lessons, 'the scale lessons card is on the Piano page');
  ok(a2b.api === true, 'App.keys.setVoice and App.keys.voice are there for other pages');
  if (a2b.api) {
    ok(a2b.pick.join() === 'pad,pad,pad', 'a pick in the Keyboard sound picker stores the sound and the last synth sound: ' + J(a2b.pick));
    ok(a2b.set === true && a2b.afterSet.join() === 'keys,keys,keys,keys', 'App.keys.setVoice("keys") sets the sound and moves the picker: ' + J([a2b.set, a2b.afterSet]));
    ok(a2b.bad === false && a2b.afterBad.join() === 'keys,keys,keys,keys', 'App.keys.setVoice of a sound that does not exist says false and changes nothing: ' + J([a2b.bad, a2b.afterBad]));
    ok(a2b.synthKey >= 1, 'a MIDI key with a synth sound plays the synth: ' + a2b.synthKey + ' synth note');
    ok(a2b.grand === true && a2b.afterGrand.join() === 'piano,piano,keys,piano', 'back to Grand piano: the last synth sound stays remembered: ' + J([a2b.grand, a2b.afterGrand]));
    ok(a2b.grandKey === 0, 'a MIDI key with Grand piano plays no synth note: ' + a2b.grandKey);
    ok(a2b.learn && a2b.learn.join() === 'piano,piano,true,keys,keys,true,synth',
      'Learn > Synth > "Synth keyboard" opens Piano with the last synth sound, the lessons in view and counted for Synth: ' + J(a2b.learn));
    ok(a2b.learnKey >= 1, 'and a key played there sounds the synth: ' + a2b.learnKey + ' synth note');
    ok(a2b.learnGone && a2b.learnGone.join() === 'piano,piano,true,keys,keys,true,synth', 'a remembered sound that is no longer in the list opens Piano with Soft keys: ' + J(a2b.learnGone));
    ok(a2b.creditAfter === 'piano', 'back on the old Learn category, the lessons count for Piano again: ' + a2b.creditAfter);
  }

  console.log('# A2c the LUMI practice page is gone; its two drills are Exercises levels that light the keys');
  const a2c = await page.evaluate(async () => {
    const q = id => document.getElementById(id), o = {};
    App.switchTo('piano'); await __wait(200);
    o.pills = Array.from(document.querySelectorAll('#subnav .subtab')).map(b => b.textContent.trim()).join('|');
    o.left = { panel: !!q('panel-lumipractice'), page: !!document.querySelector('script[src*="lumi-practice.js"]'),
      route: !!document.querySelector('script[src*="practice-router.js"]'), css: !!document.querySelector('link[href*="lumi-practice.css"]'),
      hook: typeof window.SLLumiPractice, router: typeof App.practiceRouter };
    // the two switches the page pointed at live in the key menu, on every page
    o.switches = [!!q('cx-led'), !!q('cx-lock')];
    App.switchTo('settings'); await __wait(200);
    const rc = q('set-remote-card');
    o.remoteText = rc ? /LUMI practice/.test(rc.textContent) : null;
    // the same two drills in Exercises: the level is found by what it asks, not by its id
    if (!window.SLQuiz || !App.midi || !App.midi.guide) return o;
    const ids = SLQuiz.levels({ all: true });
    const find = test => ids.find(id => { for (let i = 0; i < 4; i++) { const g = SLQuiz.gen(id); if (g && test(g)) return true; } return false; });
    const note = find(g => g.kind === 'single' && g.board === 'keys' && g.pc != null && /^kf:/.test(g.item || ''));
    const chord = find(g => g.kind === 'set' && g.board === 'keys' && /^Play /.test(g.prompt || '') && /^ch:/.test(g.item || ''));
    o.levels = [note || null, chord || null];
    const guide = App.midi.guide; let calls = [];
    App.midi.guide = function (now) { calls.push(Array.isArray(now) ? now.slice() : now); return guide.apply(this, arguments); };
    const lit = async lid => {
      App.switchTo('quiz'); await __wait(150);
      calls = []; SLQuiz.start(lid); await __wait(250);
      const g = SLQuiz.q, want = !g ? [] : g.kind === 'set' ? Object.keys(g.pcs || {}).map(Number) : [g.pc];
      const last = calls.filter(c => Array.isArray(c) && c.length).pop() || [];
      const got = last.map(n => ((n % 12) + 12) % 12);
      const r = { view: SLQuiz.view, prompt: g && g.prompt, want: want.slice().sort((a, b) => a - b).join(), got: got.slice().sort((a, b) => a - b).join(),
        real: last.every(n => Number.isInteger(n) && n >= 0 && n <= 127) };
      SLQuiz.stop(); await __wait(120);
      return r;
    };
    o.note = note ? await lit(note) : null;
    o.chord = chord ? await lit(chord) : null;
    App.midi.guide = guide;
    App.switchTo('quiz'); await __wait(150);
    return o;
  });
  ok(a2c.pills === 'Piano|Charts|Pads', 'Keys is Piano | Charts | Pads: ' + a2c.pills);
  const stillLumi = Object.keys(a2c.left).filter(k => a2c.left[k] !== false && a2c.left[k] !== 'undefined');
  ok(stillLumi.length === 0, 'no LUMI practice panel, script, synth-route script, style sheet, SLLumiPractice or App.practiceRouter' + (stillLumi.length ? '\n    still there: ' + J(stillLumi) : ''));
  ok(a2c.switches.join() === 'true,true', 'the LUMI Display and Scale Lock switches are still in the key menu: ' + J(a2c.switches));
  ok(a2c.remoteText === false, 'Settings › Hands-free control no longer lists LUMI practice: ' + J(a2c.remoteText));
  ok(a2c.levels && a2c.levels[0] && a2c.levels[1], 'Exercises has a "find the note on the keys" level and a "play the chord" level: ' + J(a2c.levels));
  if (a2c.note) ok(a2c.note.view === 'run' && a2c.note.want !== '' && a2c.note.got === a2c.note.want && a2c.note.real,
    'Exercises "' + a2c.note.prompt + '": the key to find goes to the shared key lights while the question is open: ' + J([a2c.note.want, a2c.note.got]));
  if (a2c.chord) ok(a2c.chord.view === 'run' && a2c.chord.want.split(',').length >= 3 && a2c.chord.got === a2c.chord.want && a2c.chord.real,
    'Exercises "' + a2c.chord.prompt + '": every key of the chord goes to the shared key lights while the question is open: ' + J([a2c.chord.want, a2c.chord.got]));

  console.log('# A1 a removed page id never leaves a blank screen');
  const moved = await page.evaluate(async ([ids, to]) => {
    const out = [];
    for (const id of ids) {
      App.switchTo(to[id] === 'piano' ? 'theory' : 'piano'); await __wait(120); // never start on the page it lands on
      const t = document.getElementById('app-toast'); if (t) { t.hidden = true; t.textContent = ''; }
      App.switchTo(id); await __wait(120);
      let stored; try { stored = JSON.parse(localStorage.getItem('guitarlab.app.tab')); } catch (e) { stored = 'unreadable'; }
      out.push({ id, active: App.active, shown: __shown(), seen: __seen(to[id] || 'quiz'), toast: __toast(), stored });
    }
    return out;
  }, [Object.keys(MOVED).concat('nosuchpage'), Object.fromEntries(Object.keys(MOVED).map(id => [id, MOVED[id].to]))]);
  for (const m of moved) {
    const mv = MOVED[m.id], to = mv ? mv.to : 'quiz';
    ok(m.active === to && m.shown === to && m.seen, 'App.switchTo("' + m.id + '") lands on ' + to + ' with a visible panel: ' + J([m.active, m.shown, m.seen]));
    if (mv) ok(mv.say.test(m.toast), 'App.switchTo("' + m.id + '") says where the page went: "' + m.toast + '"');
    ok(m.stored === to, 'App.switchTo("' + m.id + '") is not stored as the last page (app.tab = ' + J(m.stored) + ')');
  }

  console.log('# A1 the 1.x data on this origin is untouched');
  const data = await page.evaluate(([keys, dead]) => {
    const re = new RegExp(dead), now = {};
    keys.forEach(k => { now[k] = localStorage.getItem('guitarlab.' + k); });
    return { now, ran: window.__pluginRan,
      writes: __writes.filter(w => w[0] === 'clear' || re.test(w[1])).map(w => w[0] + ' ' + w[1]),
      tabs: __writes.filter(w => w[1] === 'guitarlab.app.tab').map(w => w[2]),
      all: __writes.length, idb: __idb.slice() };
  }, [Object.keys(OLD), DEAD]);
  ok(data.ran === undefined, 'a stored 1.x plug-in is never run (its code would set a global): ' + J(data.ran));
  const daw = data.idb.filter(x => /guitarlab-daw/.test(x));
  ok(daw.length === 0, 'the sampler database guitarlab-daw is never opened or deleted (databases touched: ' + (data.idb.join(', ') || 'none') + ')');
  const changed = Object.keys(OLD).filter(k => data.now[k] !== OLD[k]);
  const keptNow = await page.evaluate(keys => keys.map(k => localStorage.getItem('guitarlab.' + k)), Object.keys(KEPT));
  ok(keptNow.join('|') === Object.values(KEPT).join('|'), 'the chord-change pair and best score the Trainer saved are as they were: ' + J(keptNow));
  ok(changed.length === 0, 'stored ' + Object.keys(OLD).join(', ') + ' are byte-identical after every page, the sounds and a pad hit' +
    (changed.length ? '\n    changed: ' + J(changed.map(k => k + ' = ' + data.now[k])) : ''));
  ok(data.all > 0 && data.writes.length === 0, 'no write, removal or clear of a removed-feature key (' + data.all + ' other writes seen)' + lines(data.writes));
  const pageOf = v => { try { return JSON.parse(v); } catch (e) { return v; } };
  const badTabs = data.tabs.filter(v => !PAGES.includes(pageOf(v)));
  ok(data.tabs.length > 0 && badTabs.length === 0, 'app.tab only ever held a page of this app (' + data.tabs.length + ' writes)' + lines(badTabs));
  ok(errs.length === 0, 'no uncaught page error on a 1.x profile' + lines(errs));
  ok(logs.length === 0, 'no console error on a 1.x profile (a module that fails in init / onShow prints here)' + lines(logs));
  await ctx.close();

  console.log('# A1 a stored last page that is no longer a page');
  ({ ctx, page, errs, logs } = await newPage(browser, {}, { 'app.tab': 'arrange' }));
  const stale = await page.evaluate(() => {
    let stored; try { stored = JSON.parse(localStorage.getItem('guitarlab.app.tab')); } catch (e) { stored = 'unreadable'; }
    return { active: App.active, shown: __shown(), seen: __seen('quiz'), stored };
  });
  ok(stale.active === 'quiz' && stale.shown === 'quiz' && stale.seen, 'app.tab = arrange boots to Exercises with a visible panel: ' + J([stale.active, stale.shown, stale.seen]));
  ok(stale.stored === 'quiz', 'and the stored last page is a real page again: ' + J(stale.stored));
  ok(errs.length === 0 && logs.length === 0, 'no page or console error (stale last page)' + lines(errs.concat(logs)));
  await ctx.close();

  console.log('# A2a a stored last page or a remembered section member that was the Trainer');
  // (3.0: the Train tab is gone; its Woodshed is under Practice, group gtheory)
  ({ ctx, page, errs, logs } = await newPage(browser, {}, { 'app.tab': 'trainer', 'app.gtab.gtheory': 'trainer' }));
  const stale2 = await page.evaluate(async () => {
    const read = k => { try { return JSON.parse(localStorage.getItem('guitarlab.' + k)); } catch (e) { return 'unreadable'; } };
    const o = { boot: [App.active, __shown(), __seen('chords')], bootToast: __toast(), bootTab: read('app.tab') };
    const t = document.getElementById('app-toast'); if (t) { t.hidden = true; t.textContent = ''; }
    const train = document.querySelector('#tabbar .tabbar-btn[data-group="gtheory"]');
    if (train) train.click();
    await __wait(200);
    o.train = [App.active, __shown(), __seen('practiceplan')]; o.trainToast = __toast(); o.member = read('app.gtab.gtheory');
    if (t) { t.hidden = true; t.textContent = ''; }
    App.switchTo('piano'); await __wait(150);
    const again = document.querySelector('#tabbar .tabbar-btn[data-group="gtheory"]');
    if (again) again.click();
    await __wait(200);
    o.again = [App.active, __toast()];
    return o;
  });
  ok(stale2.boot.join() === 'chords,chords,true' && MOVED.trainer.say.test(stale2.bootToast) && stale2.bootTab === 'chords',
    'app.tab = trainer boots to Chords, says where the Trainer went, and stores a real page: ' + J([stale2.boot, stale2.bootToast, stale2.bootTab]));
  ok(stale2.train.join() === 'practiceplan,practiceplan,true' && MOVED.trainer.say.test(stale2.trainToast) && stale2.member === 'practiceplan',
    'the Practice tab remembered the Trainer: it opens the section\'s first page (Today since 3.0), says it once, and remembers that page: ' + J([stale2.train, stale2.trainToast, stale2.member]));
  ok(stale2.again[0] === 'practiceplan' && stale2.again[1] === '', 'the next tap on Practice says nothing: ' + J(stale2.again));
  ok(errs.length === 0 && logs.length === 0, 'no page or console error (stale Trainer ids)' + lines(errs.concat(logs)));
  await ctx.close();

  console.log('# A2b a stored last page or a remembered Keys member that was the Synth page');
  ({ ctx, page, errs, logs } = await newPage(browser, {}, { 'app.tab': 'synth', 'app.gtab.gkeys': 'synth', 'pn.voice': 'pad', 'pn.synthPreset': 'pad' }));
  const stale3 = await page.evaluate(async () => {
    const read = k => { try { return JSON.parse(localStorage.getItem('guitarlab.' + k)); } catch (e) { return 'unreadable'; } };
    const sel = document.getElementById('pn-voice');
    return { boot: [App.active, __shown(), __seen('piano')], toast: __toast(), tab: read('app.tab'), member: read('app.gtab.gkeys'),
      sound: [sel && sel.value, read('pn.voice'), read('pn.synthPreset')] };
  });
  ok(stale3.boot.join() === 'piano,piano,true' && MOVED.synth.say.test(stale3.toast) && stale3.tab === 'piano' && stale3.member === 'piano',
    'app.tab = synth boots to Piano, says where the synth sounds are, and stores real pages: ' + J([stale3.boot, stale3.toast, stale3.tab, stale3.member]));
  ok(stale3.sound.join() === 'pad,pad,pad', 'and Piano still has the synth sound the Synth page left on (Warm pad): ' + J(stale3.sound));
  ok(errs.length === 0 && logs.length === 0, 'no page or console error (stale Synth page as the last page)' + lines(errs.concat(logs)));
  await ctx.close();
  ({ ctx, page, errs, logs } = await newPage(browser, {}, { 'app.gtab.gkeys': 'synth' }));
  const stale4 = await page.evaluate(async () => {
    const read = k => { try { return JSON.parse(localStorage.getItem('guitarlab.' + k)); } catch (e) { return 'unreadable'; } };
    const o = { boot: [App.active, __toast()] };
    const tap = async () => { const b = document.querySelector('#tabbar .tabbar-btn[data-group="gkeys"]'); if (b) b.click(); await __wait(200); };
    await tap();
    o.keys = [App.active, __shown(), __seen('piano')]; o.toast = __toast(); o.member = read('app.gtab.gkeys');
    const t = document.getElementById('app-toast'); if (t) { t.hidden = true; t.textContent = ''; }
    App.switchTo('quiz'); await __wait(150);
    await tap();
    o.again = [App.active, __toast()];
    return o;
  });
  ok(stale4.boot.join() === 'quiz,', 'a remembered Keys member alone changes nothing at boot (Exercises, no note): ' + J(stale4.boot));
  ok(stale4.keys.join() === 'piano,piano,true' && MOVED.synth.say.test(stale4.toast) && stale4.member === 'piano',
    'the Keys tab remembered the Synth page: it opens Piano, says it once, and remembers Piano: ' + J([stale4.keys, stale4.toast, stale4.member]));
  ok(stale4.again[0] === 'piano' && stale4.again[1] === '', 'the next tap on Keys says nothing: ' + J(stale4.again));
  ok(errs.length === 0 && logs.length === 0, 'no page or console error (stale Synth member)' + lines(errs.concat(logs)));
  await ctx.close();

  console.log('# 2.5.4 the Super saw sound is gone; a saved Super saw plays the grand piano');
  {
    const fs = require('fs'), path = require('path'), jsDir = path.join(__dirname, '..', 'js'), byPlace = [];
    (function walk(dir) {
      fs.readdirSync(dir, { withFileTypes: true }).forEach(e => {
        const f = path.join(dir, e.name);
        if (e.isDirectory()) walk(f);
        else if (/\.js$/.test(e.name) && /SYNTH_PRESETS\s*\[\s*\d/.test(fs.readFileSync(f, 'utf8'))) byPlace.push(path.relative(jsDir, f));
      });
    })(jsDir);
    ok(byPlace.length === 0, 'no app file picks a synth sound by its place in the list (SYNTH_PRESETS[n])' + lines(byPlace));
  }
  ({ ctx, page, errs, logs } = await newPage(browser, {}, { 'pn.voice': 'saw', 'pn.synthPreset': 'saw' }));
  const saw = await page.evaluate(async () => {
    const q = id => document.getElementById(id), o = {};
    const read = k => { try { return JSON.parse(localStorage.getItem('guitarlab.' + k)); } catch (e) { return 'unreadable'; } };
    const made = []; let notes = 0;
    const mk = DAW.createSynth;
    DAW.createSynth = function (ctx, params) { const s = mk.apply(this, arguments); made.push(params);
      const on = s.noteOn; s.noteOn = function () { notes++; return on.apply(this, arguments); }; return s; };
    const key = async midi => { App.emit('midi:note', { on: true, midi, vel: 100, chan: 0 }); await __wait(60); App.emit('midi:note', { on: false, midi, vel: 0, chan: 0 }); };
    const soft = DAW.synthPreset && DAW.synthPreset('keys');
    o.list = DAW.SYNTH_PRESETS.map(p => p.id + ':' + p.name).join('|');
    o.byId = [DAW.synthPreset('saw'), soft && soft.name, DAW.synthPreset('nosuchsound')];
    // Piano: the saved sound was Super saw
    App.switchTo('piano'); await __wait(200);
    const sel = q('pn-voice');
    o.options = Array.from(sel.options).map(x => x.textContent.trim()).join('|');
    o.boot = [sel.value, App.keys.voice(), read('pn.voice'), read('pn.synthPreset')];
    await key(60);
    o.bootKey = [made.length, notes];
    o.setSaw = App.keys.setVoice('saw'); o.afterSaw = [sel.value, App.keys.voice(), read('pn.voice')];
    // Learn > Synth > "Synth keyboard": the remembered synth sound was Super saw
    const before = App.learnInstruments.get();
    App.switchTo('quiz'); await __wait(150);
    App.learnInstruments.set('synth'); await __wait(80);
    const b = Array.from(document.querySelectorAll('#learn-instrument-links button')).find(x => /Synth keyboard/.test(x.textContent));
    if (b) { b.click(); await __wait(250); }
    o.learn = [App.active, sel.value, App.keys.voice(), read('pn.voice'), read('pn.synthPreset')];
    await key(62);
    o.learnKey = [made.length, notes, made[0] === soft.params];
    App.keys.setVoice('piano'); App.learnInstruments.set(before); await __wait(80);
    // the Woodshed's own voice (a right note in Wait mode sounds it)
    Woodshed.addScore(Woodshed.importTrack({ name: 'Trim sound', notes: [60, 62, 64].map((m, i) => ({ m, t: i, d: 0.9, v: 96 })) }));
    App.switchTo('shed'); await __wait(200);
    const row = Array.from(document.querySelectorAll('#ws-lib [data-wsid]')).find(r => r.querySelector('b').textContent === 'Trim sound');
    let n0 = made.length, k0 = notes;
    if (row) { row.querySelector('[data-wsplay="wait"]').click(); await __wait(200); await key(60); }
    o.shed = [!!row, made.length - n0, notes - k0, made[made.length - 1] === soft.params];
    const back = q('ws-back') || q('ws-tolib'); if (back) back.click(); await __wait(80);
    // the guided performance player's voice (a virtual key sounds it while the run goes on: two notes, the first one played)
    n0 = made.length; k0 = notes; window.__t = 0;
    Woodshed.performanceStart({ title: 'Trim two notes', bpm: 120, len: 2, notes: [{ m: 48, t: 0, d: 1, v: 90 }, { m: 50, t: 1, d: 1, v: 90 }] }, 'wait', { clock: () => window.__t });
    const c = q('pf-countin'); if (c) { c.value = '0'; c.dispatchEvent(new Event('change', { bubbles: true })); }
    const go = q('pf-start'); if (go) go.click(); await __wait(80);
    PerformancePlayer.note({ midi: 48, on: true, velocity: 100, source: 'test' }); PerformancePlayer.note({ midi: 48, on: false, source: 'test' });
    o.perf = [!!go, made.length - n0, notes - k0, made[made.length - 1] === soft.params];
    PerformancePlayer.stop(); App.switchTo('quiz'); await __wait(150);
    return o;
  });
  ok(saw.list === 'pad:Warm pad|keys:Soft keys|bass:Round bass' && saw.byId[0] === null && saw.byId[1] === 'Soft keys' && saw.byId[2] === null,
    'the synth sounds are Warm pad, Soft keys and Round bass, found by id (DAW.synthPreset): ' + J([saw.list, saw.byId]));
  ok(saw.options === 'Grand piano|Warm pad|Soft keys|Round bass', 'the Keyboard sound picker has no Super saw: ' + saw.options);
  ok(saw.boot.join() === 'piano,piano,saw,saw', 'a saved Super saw opens Piano on Grand piano, and the saved values are not rewritten: ' + J(saw.boot));
  ok(saw.bootKey.join() === '0,0', 'a key played then makes no synth and no synth note: ' + J(saw.bootKey));
  ok(saw.setSaw === false && saw.afterSaw.join() === 'piano,piano,saw', 'App.keys.setVoice("saw") says false and changes nothing: ' + J([saw.setSaw, saw.afterSaw]));
  ok(saw.learn.join() === 'piano,keys,keys,keys,keys', 'Learn > Synth > "Synth keyboard" opens Piano with Soft keys when the remembered sound was Super saw: ' + J(saw.learn));
  ok(saw.learnKey[0] === 1 && saw.learnKey[1] >= 1 && saw.learnKey[2] === true, 'and a key there plays the Soft keys synth: ' + J(saw.learnKey));
  ok(saw.shed[0] && saw.shed[1] === 1 && saw.shed[2] >= 1 && saw.shed[3] === true, 'the Woodshed sounds a right note with its own voice, Soft keys: ' + J(saw.shed));
  ok(saw.perf[0] && saw.perf[1] === 1 && saw.perf[2] >= 1 && saw.perf[3] === true, 'the guided performance player sounds a virtual key with Soft keys: ' + J(saw.perf));
  ok(errs.length === 0 && logs.length === 0, 'no page or console error (saved Super saw)' + lines(errs.concat(logs)));
  await ctx.close();

  console.log('# A2c a stored last page or a remembered Keys member that was the LUMI practice page');
  ({ ctx, page, errs, logs } = await newPage(browser, {}, { 'app.tab': 'lumipractice', 'app.gtab.gkeys': 'lumipractice' }));
  const stale5 = await page.evaluate(() => {
    const read = k => { try { return JSON.parse(localStorage.getItem('guitarlab.' + k)); } catch (e) { return 'unreadable'; } };
    return { boot: [App.active, __shown(), __seen('piano')], toast: __toast(), tab: read('app.tab'), member: read('app.gtab.gkeys') };
  });
  ok(stale5.boot.join() === 'piano,piano,true' && MOVED.lumipractice.say.test(stale5.toast) && stale5.tab === 'piano' && stale5.member === 'piano',
    'app.tab = lumipractice boots to Piano, says where the drills are, and stores real pages: ' + J([stale5.boot, stale5.toast, stale5.tab, stale5.member]));
  ok(errs.length === 0 && logs.length === 0, 'no page or console error (stale LUMI practice page as the last page)' + lines(errs.concat(logs)));
  await ctx.close();
  ({ ctx, page, errs, logs } = await newPage(browser, {}, { 'app.gtab.gkeys': 'lumipractice' }));
  const stale6 = await page.evaluate(async () => {
    const read = k => { try { return JSON.parse(localStorage.getItem('guitarlab.' + k)); } catch (e) { return 'unreadable'; } };
    const o = { boot: [App.active, __toast()] };
    const tap = async () => { const b = document.querySelector('#tabbar .tabbar-btn[data-group="gkeys"]'); if (b) b.click(); await __wait(200); };
    await tap();
    o.keys = [App.active, __shown(), __seen('piano')]; o.toast = __toast(); o.member = read('app.gtab.gkeys');
    const t = document.getElementById('app-toast'); if (t) { t.hidden = true; t.textContent = ''; }
    App.switchTo('quiz'); await __wait(150);
    await tap();
    o.again = [App.active, __toast()];
    return o;
  });
  ok(stale6.boot.join() === 'quiz,', 'a remembered Keys member alone changes nothing at boot (Exercises, no note): ' + J(stale6.boot));
  ok(stale6.keys.join() === 'piano,piano,true' && MOVED.lumipractice.say.test(stale6.toast) && stale6.member === 'piano',
    'the Keys tab remembered the LUMI practice page: it opens Piano, says it once, and remembers Piano: ' + J([stale6.keys, stale6.toast, stale6.member]));
  ok(stale6.again[0] === 'piano' && stale6.again[1] === '', 'the next tap on Keys says nothing: ' + J(stale6.again));
  ok(errs.length === 0 && logs.length === 0, 'no page or console error (stale LUMI practice member)' + lines(errs.concat(logs)));
  await ctx.close();

  console.log('# A1 Backup import skips removed features');
  ({ ctx, page, errs, logs } = await newPage(browser));
  const file = J({ app: 'soundLAB', keys: {
    'guitarlab.fb.root': '7',
    'guitarlab.plugins.list': J([{ id: 'pnew', name: 'from-a-backup', code: PLUGIN_CODE, on: true, error: '' }]),
    'guitarlab.tr.sessions': J([{ dateISO: '2026-11-02T18:00:00.000Z', minutes: 12, label: 'from a backup' }]),
    'guitarlab.tr.best.C-G': '44'
  } });
  await page.evaluate(async () => { App.switchTo('settings'); await __wait(200); });
  const hasInput = await page.evaluate(() => !!document.getElementById('set-backup-in') && !!document.getElementById('set-backup-msg'));
  ok(hasInput, 'Settings › Backup has its Import control');
  if (hasInput) {
    const before = await page.evaluate(() => ({ root: localStorage.getItem('guitarlab.fb.root'), plugins: localStorage.getItem('guitarlab.plugins.list'), best: localStorage.getItem('guitarlab.tr.best.C-G') }));
    const reloaded = page.waitForEvent('load', { timeout: 8000 }).then(() => true, () => false);
    await page.setInputFiles('#set-backup-in', { name: 'soundlab-settings.json', mimeType: 'application/json', buffer: Buffer.from(file) });
    // read at once: the page reloads about a second after it reports
    const imp = await page.evaluate(async () => {
      const msg = document.getElementById('set-backup-msg'), t0 = Date.now();
      while (!msg.textContent && Date.now() - t0 < 5000) await __wait(20);
      return { msg: msg.textContent, root: localStorage.getItem('guitarlab.fb.root'), plugins: localStorage.getItem('guitarlab.plugins.list'),
        sessions: localStorage.getItem('guitarlab.tr.sessions'), best: localStorage.getItem('guitarlab.tr.best.C-G'),
        wrote: __writes.filter(w => /^guitarlab\.(plugins\.|tr\.sessions$)/.test(w[1])).length };
    });
    ok(before.root !== '7' && imp.root === '7', 'Backup import: guitarlab.fb.root is restored (' + J(before.root) + ' -> ' + J(imp.root) + ')');
    ok(before.plugins === null && imp.plugins === null && imp.sessions === null && imp.wrote === 0, 'Backup import: guitarlab.plugins.list and the Trainer\'s session log are not written: ' + J([imp.plugins, imp.sessions, imp.wrote]));
    ok(before.best === null && imp.best === '44', 'Backup import: a chord-change best score is restored (the card on Chords reads it): ' + J([before.best, imp.best]));
    ok(/\b2 settings restored\b/.test(imp.msg) && /\b2 from removed features skipped\b/.test(imp.msg), 'Backup import: the message names two restored and two skipped items: "' + imp.msg + '"');
    ok(await reloaded, 'Backup import: the page reloads with the restored settings');
    await page.waitForFunction(() => window.App && App.active);
    await page.waitForTimeout(250);
    const after = await page.evaluate(() => ({ root: App.store.get('fb.root', null), plugins: localStorage.getItem('guitarlab.plugins.list'), ran: window.__pluginRan }));
    ok(after.root === 7 && after.plugins === null && after.ran === undefined, 'after the reload: the key is G, no plug-in list, no plug-in code ran: ' + J(after));
  }
  ok(errs.length === 0 && logs.length === 0, 'no page or console error (Backup import)' + lines(errs.concat(logs)));
  await ctx.close();

  await browser.close();
  console.log(fails ? '\nFAILED: ' + fails : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
