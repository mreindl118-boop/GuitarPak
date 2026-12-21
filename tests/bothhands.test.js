// Piano: the R hand | L hand | Both switch (soundLAB 2.5.7). "Both" = the two
// hands together, the left hand one octave below the right:
//   - the switch has three choices and remembers Both
//   - the practice window is both octaves, each with its own hand's finger
//     numbers; the key the octaves share shows one number, or L and R when the
//     two hands use different fingers there
//   - Play sounds, presses, rings and lights every note in both octaves
//   - Guide waits for both keys, in any order; a wrong key is still wrong
//   - R hand and L hand work as before
//   - a LUMI's octave buttons do not change the hand while Both is on, and a
//     key the LUMI (24 keys) does not have is taken on its lit stand-in, but
//     only when it is played on the LUMI
// No hardware: the Web MIDI ports are simulated.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;

async function open(browser, store, midi) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(([store, midi]) => {
    window.__wait = ms => new Promise(r => setTimeout(r, ms));
    if (!sessionStorage.getItem('__seeded')) {
      sessionStorage.setItem('__seeded', '1');
      const seed = Object.assign({ 'help.seen': true, 'help.done': true, 'qz.landed': true, 'fb.root': 0, 'fb.scale': 'major', 'fb.mode': 1,
        'met.bpm': 240, 'pn.pr.rate': 4, 'pn.pr.click': false, 'kl.dbltap': false }, store);
      Object.keys(seed).forEach(k => localStorage.setItem('guitarlab.' + k, JSON.stringify(seed[k])));
      localStorage.setItem('guitarlab.lights.painter', 'false'); // the note-message path (a silent stand-in LUMI would wait 1.5 s since 2.8.2; the painter: tests/lumi-painter)
    }
    if (!midi) return;
    window.__sent = [];
    class Port extends EventTarget {
      constructor(id, name) { super(); this.id = id; this.name = name; this.state = 'connected'; this.onmidimessage = null; }
      send(bytes) { __sent.push({ id: this.id, bytes: Array.from(bytes) }); }
      receive(bytes) {
        const e = new Event('midimessage'); Object.defineProperty(e, 'data', { value: new Uint8Array(bytes) });
        if (this.onmidimessage) this.onmidimessage(e);
        this.dispatchEvent(e);
      }
    }
    window.__synth = new Port('synth-in', 'Stage piano');
    window.__lumiIn = new Port('lumi-in', 'LUMI Keys BLOCK');
    window.__lumiOut = new Port('lumi-out', 'LUMI Keys BLOCK');
    const access = { inputs: new Map([['synth-in', __synth], ['lumi-in', __lumiIn]]), outputs: new Map([['lumi-out', __lumiOut]]), sysexEnabled: true };
    navigator.requestMIDIAccess = () => Promise.resolve(access);
    window.__key = (port, n) => { port.receive([0x90, n, 100]); port.receive([0x80, n, 0]); };
  }, [store || {}, !!midi]);
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.keys && App.keysLessons && App.active);
  await page.evaluate(async () => {
    App.switchTo('piano'); await __wait(200);
    App.help.set(4);
    // every key the runner is told to light, and every note the page is asked to sound
    window.__guide = { now: [], next: [] }; window.__guides = [];
    const guide = App.midi.guide;
    App.midi.guide = function (now, next) {
      const list = v => v == null || v === -1 ? [] : (Array.isArray(v) ? v.slice() : [v]);
      __guide = { now: list(now), next: list(next) }; __guides.push(__guide);
      return guide.apply(this, arguments);
    };
    window.__sounded = [];
    const allows = App.scaleLock.allows;
    App.scaleLock.allows = function (m) { __sounded.push(m); return allows.apply(this, arguments); };
    window.__seg = () => Array.from(document.querySelectorAll('#pn-handseg button')).map(b => b.textContent.trim() + (b.classList.contains('active') ? '*' : '')).join('|');
    window.__pick = async h => { document.querySelector('#pn-handseg [data-pnhand="' + h + '"]').click(); await __wait(60); };
    window.__fing = () => Array.from(document.querySelectorAll('#pn-svg .pn-fing, #pn-svg .pn-fingb'))
      .map(t => ({ x: +t.getAttribute('x'), y: +t.getAttribute('y'), t: t.textContent, h: t.getAttribute('data-hand') || '' }))
      .sort((a, b) => a.x - b.x || b.y - a.y);
    window.__status = () => document.getElementById('pn-status').textContent;
    window.__ring = id => { const r = document.getElementById(id); if (!r) return null;
      if (r.getAttribute('opacity') === '0' || r.style.display === 'none') return 'hidden';
      const g = Array.from(document.querySelectorAll('#pn-svg .pn-dotg')).find(d => d.getAttribute('data-cx') === r.getAttribute('cx') && d.getAttribute('data-cy') === r.getAttribute('cy'));
      return g ? +g.getAttribute('data-midi') : 'nowhere'; };
    window.__tap = midi => document.querySelector('#pn-svg .pn-key[data-midi="' + midi + '"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    window.__note = (midi, port) => { App.emit('midi:note', { on: true, midi, vel: 100, chan: 0, silent: true, port }); App.emit('midi:note', { on: false, midi, vel: 0, chan: 0, silent: true, port }); };
    window.__hit = midi => { const k = document.querySelector('#pn-svg .pn-key[data-midi="' + midi + '"]'); return k.classList.contains('pn-hit-ok') ? 'ok' : (k.classList.contains('pn-hit-bad') ? 'bad' : ''); };
    window.__guideOn = on => { const c = document.getElementById('pn-guide'); if (c.classList.contains('active') !== on) c.click(); };
    // key, scale and mode the way a person sets them: the three lists in the key menu
    window.__music = async (root, scale, mode) => {
      const set = (id, v) => { const el = document.getElementById(id); if (String(el.value) !== String(v)) { el.value = String(v); el.dispatchEvent(new Event('change', { bubbles: true })); } };
      set('cx-root', root); set('cx-scale', scale); set('cx-mode', mode || 1);
      await __wait(80);
    };
  });
  return { ctx, page, errs };
}

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  let { ctx, page, errs } = await open(browser, { 'pn.pr.sound': true });

  console.log('# the switch: R hand | L hand | Both');
  const sw = await page.evaluate(async () => {
    const o = { first: __seg(), hand0: App.keys.hand() };
    await __pick('both');
    o.both = __seg(); o.hand = App.keys.hand(); o.stored = localStorage.getItem('guitarlab.pn.hand');
    o.title = document.getElementById('pn-handseg').title;
    return o;
  });
  ok(sw.first === 'R hand*|L hand|Both' && sw.hand0 === 'right', 'the switch reads R hand | L hand | Both and starts on R hand: ' + J([sw.first, sw.hand0]));
  ok(sw.both === 'R hand|L hand|Both*' && sw.hand === 'both' && sw.stored === '"both"', 'a tap on Both selects it and it is remembered: ' + J([sw.both, sw.hand, sw.stored]));
  ok(/Both = the two hands together/.test(sw.title), 'the switch says what Both means: ' + sw.title.slice(-70));

  console.log('# Both: two octaves, each with its own hand\'s finger numbers');
  const win = await page.evaluate(async () => {
    const o = {};
    const dot = m => { const d = document.querySelector('#pn-svg .pn-sdot[data-midi="' + m + '"]'); return d ? (d.getAttribute('opacity') || '1') : null; };
    const keysX = m => { const k = document.querySelector('#pn-svg .pn-key[data-midi="' + m + '"]'); return +k.getAttribute('x') + (+k.getAttribute('width')) / 2; };
    const at = m => __fing().filter(f => Math.abs(f.x - keysX(m)) < 0.6).map(f => f.t + (f.h ? '/' + f.h : ''));
    const row = ms => ms.map(m => at(m).join('+')).join(' ');
    const C = [0, 2, 4, 5, 7, 9, 11, 12];
    o.path = App.keys.path().map(n => n.midi);
    o.api = [App.keys.fingering(App.keys.path(), 'left').join(''), App.keys.fingering(App.keys.path(), 'right').join(''), App.keys.fingering(App.keys.path()).join('')];
    o.left = row(C.slice(0, 7).map(s => 36 + s)); o.shared = at(48); o.right = row(C.slice(1).map(s => 48 + s));
    o.count = __fing().length;
    o.dots = [dot(36), dot(47), dot(48), dot(60), dot(62), dot(72)];
    // B flat major (B flat 2 to B flat 4): the shared key, B flat 3, is black and the hands use different fingers on it
    await __music(10, 'major', 1);
    o.bbPath = App.keys.path().map(n => n.midi)[0];
    o.bbShared = at(58); o.bbCount = __fing().length;
    o.bbY = __fing().filter(f => Math.abs(f.x - keysX(58)) < 0.6).map(f => f.y);
    // D dorian in the key of C: the window starts on D (the mode's first note)
    await __music(0, 'major', 2);
    o.dorian = [App.keys.path().map(n => n.midi)[0], dot(36), dot(38), dot(62), dot(64)];
    // a five-note scale has no mode window: both octaves still get numbers
    await __music(9, 'minorPent', 1);
    o.pent = [App.keys.path().map(n => n.midi).join(), __fing().map(f => f.t).join('')];
    await __music(0, 'major', 1);
    // the two single hands, as before
    await __pick('right'); o.r = [__fing().map(f => f.t).join(''), __fing().some(f => f.h), dot(36), dot(48), dot(60)];
    await __pick('left'); o.l = [__fing().map(f => f.t).join(''), dot(36), dot(48), dot(60)];
    await __pick('both');
    return o;
  });
  ok(win.path.join() === '48,50,52,53,55,57,59,60' && win.api.join() === '54321321,12312345,12312345',
    'the runner path is the right hand\'s octave and each hand has its fingering: ' + J([win.path, win.api]));
  ok(win.left === '5/left 4/left 3/left 2/left 1/left 3/left 2/left' && win.right === '2/right 3/right 1/right 2/right 3/right 4/right 5/right',
    'C major: left hand 5 4 3 2 1 3 2 on C2 to B2, right hand 2 3 1 2 3 4 5 on D3 to C4: ' + J([win.left, win.right]));
  ok(win.shared.join() === '1/both' && win.count === 15, 'the key both octaves share (C3) shows one 1 for both thumbs: ' + J([win.shared, win.count]));
  ok(win.dots.join() === '1,1,1,1,0.6,0.6', 'both octaves are drawn at full color, the keys above them faded: ' + J(win.dots));
  ok(win.bbPath === 58 && win.bbShared.join('+') === 'L3/left+R4/right' && win.bbCount === 16 && win.bbY[0] - win.bbY[1] === 13,
    'B flat major: the shared black key (B flat 3) says L3 and R4, one above the other: ' + J([win.bbPath, win.bbShared, win.bbCount, win.bbY]));
  ok(win.dorian.join() === '50,0.6,1,1,0.6', 'a mode moves both octaves (D dorian: D2 to D4): ' + J(win.dorian));
  ok(win.pent[0] === '57,60,62,64,67,69' && win.pent[1].length === 11, 'a five-note scale: both octaves get finger numbers (11 keys): ' + J(win.pent));
  ok(win.r[0] === '12312345' && win.r[1] === false && win.r.slice(2).join() === '0.6,1,1', 'R hand is as before: one octave from C3, its numbers, the lower octave faded: ' + J(win.r));
  ok(win.l[0] === '54321321' && win.l.slice(1).join() === '1,1,0.6', 'L hand is as before: one octave from C2: ' + J(win.l));

  console.log('# Both: Play sounds, presses, rings and lights both octaves');
  const run = await page.evaluate(async () => {
    const o = {};
    __guideOn(false);
    __sounded.length = 0; __guides.length = 0;
    document.getElementById('pn-play').click();
    const t0 = Date.now(); let seen = null;
    while (Date.now() - t0 < 3000 && !seen) {
      await __wait(15);
      const down = Array.from(document.querySelectorAll('#pn-svg .pn-key.pn-down')).map(k => +k.getAttribute('data-midi')).sort((a, b) => a - b);
      if (down.length === 2 && typeof __ring('pn-now') === 'number') seen = { down, now: __ring('pn-now'), now2: __ring('pn-now2'), nxt: __ring('pn-nxt'), nxt2: __ring('pn-nxt2'), finger: document.getElementById('pn-finger').textContent, guide: JSON.parse(JSON.stringify(__guide)) };
    }
    await __wait(250);
    document.getElementById('pn-play').click(); await __wait(80);
    o.seen = seen; o.sounded = __sounded.slice(0, 16); o.total = __sounded.length;
    o.pairs = __guides.filter(g => g.now.length).map(g => g.now.join('+')).slice(0, 4);
    o.after = [__guide.now.length, /Play/.test(document.getElementById('pn-play').textContent)];
    document.getElementById('pn-reset').click(); await __wait(40);
    o.reset = [__ring('pn-now'), __ring('pn-now2'), document.getElementById('pn-finger').style.display];
    return o;
  });
  const s = run.seen;
  ok(s && s.down[1] - s.down[0] === 12 && s.now === s.down[1] && s.now2 === s.down[0], 'a sounding note presses and rings its key in both octaves: ' + J(s && [s.down, s.now, s.now2]));
  ok(s && typeof s.nxt === 'number' && s.nxt2 === s.nxt - 12, 'the next note is ringed in both octaves too: ' + J(s && [s.nxt, s.nxt2]));
  ok(s && /^L[1-5] R[1-5]$/.test(s.finger), 'the finger readout names both hands: ' + (s && s.finger));
  ok(s && s.guide.now.length === 2 && s.guide.now[1] - s.guide.now[0] === 12 && s.guide.next.length === 2, 'the key lights get both keys, now and next: ' + J(s && s.guide));
  ok(run.total >= 8 && run.total % 2 === 0 && run.sounded.join() === '36,48,38,50,40,52,41,53,43,55,45,57,47,59,48,60'.split(',').slice(0, run.sounded.length).join(),
    'every note sounds in both octaves, left then right: ' + J(run.sounded));
  ok(run.pairs[0] === '36+48', 'the run starts on C2 + C3: ' + J(run.pairs));
  ok(run.after[0] === 0 && run.after[1] === true, 'Pause clears the lights: ' + J(run.after));
  ok(run.reset.join() === 'hidden,hidden,none', 'Reset hides both rings and the finger readout: ' + J(run.reset));

  console.log('# Both: Guide waits for both hands');
  const gd = await page.evaluate(async () => {
    const o = {};
    __guideOn(true);
    document.getElementById('pn-play').click(); await __wait(60);
    o.start = [__status(), __guide.now.join('+'), __guide.next.join('+'), __ring('pn-now'), __ring('pn-now2')];
    __note(48); await __wait(30);
    o.one = [__status(), __guide.now.join('+'), __hit(48)];
    __note(48); await __wait(30);
    o.again = [__status(), __hit(48)];
    __note(50); await __wait(30);
    o.wrong = [__status(), __hit(50), __guide.now.join('+')];
    __note(24); await __wait(30);
    o.octave = __status();
    __tap(36); await __wait(30);
    o.two = [__status(), __guide.now.join('+'), __guide.next.join('+')];
    // the other order: left hand first
    __note(38); await __wait(30); o.leftFirst = __status();
    __note(50); await __wait(30); o.three = [__status(), __guide.now.join('+')];
    document.getElementById('pn-play').click(); await __wait(40);
    document.getElementById('pn-reset').click(); await __wait(40);
    // R hand: one key moves on, as before
    await __pick('right');
    document.getElementById('pn-play').click(); await __wait(60);
    o.rStart = [__status(), __guide.now.join('+'), __ring('pn-now'), __ring('pn-now2')];
    __note(36); await __wait(30); o.rWrong = __status();
    __note(48); await __wait(30); o.rNext = [__status(), __guide.now.join('+')];
    document.getElementById('pn-play').click(); await __wait(40);
    document.getElementById('pn-reset').click(); await __wait(40);
    __guideOn(false);
    await __pick('both');
    return o;
  });
  ok(gd.start[0] === 'play C2 + C3 · fingers L5 R1 · 1 / 8' && gd.start[1] === '36+48' && gd.start[2] === '38+50' && gd.start[3] === 48 && gd.start[4] === 36,
    'Guide names both keys and both fingers, and lights and rings both: ' + J(gd.start));
  ok(gd.one[0] === 'Left hand too: play C2' && gd.one[1] === '36+48' && gd.one[2] === 'ok', 'the right hand alone does not move on: ' + J(gd.one));
  ok(gd.again[0] === 'Left hand too: play C2' && gd.again[1] !== 'bad', 'the same key struck again is not a mistake: ' + J(gd.again));
  ok(gd.wrong[0] === 'Wrong note · play C2' && gd.wrong[1] === 'bad' && gd.wrong[2] === '36+48', 'a wrong key is flagged and nothing moves: ' + J(gd.wrong));
  ok(gd.octave === 'Wrong octave · play C2', 'the right note in a wrong octave says so: ' + gd.octave);
  ok(gd.two[0] === 'play D2 + D3 · fingers L4 R2 · 2 / 8' && gd.two[1] === '38+50' && gd.two[2] === '40+52', 'the left hand\'s key (a tap on the screen) completes the note: ' + J(gd.two));
  ok(gd.leftFirst === 'Right hand too: play D3' && /^play E2 \+ E3 · fingers L3 R3 · 3 \/ 8$/.test(gd.three[0]) && gd.three[1] === '40+52', 'left hand first works the same: ' + J([gd.leftFirst, gd.three]));
  ok(gd.rStart[0] === 'play C3 · finger 1 · 1 / 8' && gd.rStart[1] === '48' && gd.rStart[2] === 48 && (gd.rStart[3] === null || gd.rStart[3] === 'hidden'), 'R hand: Guide asks for one key, one ring (no second ring on the page, or a hidden one): ' + J(gd.rStart));
  ok(gd.rWrong === 'Wrong octave · play C3' && gd.rNext[0] === 'play D3 · finger 2 · 2 / 8' && gd.rNext[1] === '50', 'R hand: the one key moves on, the left hand\'s octave is wrong: ' + J([gd.rWrong, gd.rNext]));

  console.log('# Both stays the choice: reload, and what else moves the hand');
  const keep = await page.evaluate(async () => {
    const o = {};
    // a LUMI's octave buttons (the range moved by playing) pick L or R, but not while Both is on
    const move = lo => App.emit('midi:range', { lo, hi: lo + 23, keys: 24, lumi: true, prev: lo === 36 ? 48 : 36 });
    move(36); await __wait(40); o.bothDown = App.keys.hand();
    move(48); await __wait(40); o.bothUp = App.keys.hand();
    await __pick('right'); move(36); await __wait(40); o.rDown = [App.keys.hand(), __seg()];
    move(48); await __wait(40); o.lUp = App.keys.hand();
    // another page (a scale lesson) sets one hand: the switch follows
    App.keys.setHand('both'); await __wait(40); o.api = [App.keys.hand(), __seg()];
    App.keys.setHand('left'); await __wait(40); o.apiLeft = __seg();
    App.keys.setHand('nosuchhand'); await __wait(40); o.apiBad = App.keys.hand();
    App.keys.setHand('both'); await __wait(40);
    return o;
  });
  ok(keep.bothDown === 'both' && keep.bothUp === 'both', 'the LUMI\'s octave buttons leave Both alone: ' + J([keep.bothDown, keep.bothUp]));
  ok(keep.rDown[0] === 'left' && keep.rDown[1] === 'R hand|L hand*|Both' && keep.lUp === 'right', 'with R hand or L hand they still switch hands: ' + J([keep.rDown, keep.lUp]));
  ok(keep.api.join() === 'both,R hand|L hand|Both*' && keep.apiLeft === 'R hand|L hand*|Both' && keep.apiBad === 'right', 'App.keys.setHand takes both, left and right (anything else is right): ' + J([keep.api, keep.apiLeft, keep.apiBad]));
  await page.reload();
  await page.waitForFunction(() => window.App && App.keys && App.active);
  const back = await page.evaluate(async () => { App.switchTo('piano'); await __wait(200);
    return [Array.from(document.querySelectorAll('#pn-handseg button')).map(b => b.textContent.trim() + (b.classList.contains('active') ? '*' : '')).join('|'), App.keys.hand(), App.keys.path().map(n => n.midi)[0]]; });
  ok(back.join() === 'R hand|L hand|Both*,both,48', 'after a reload the switch is on Both again: ' + J(back));
  ok(errs.length === 0, 'no page error' + (errs.length ? '\n    ' + errs.join('\n    ') : ''));
  await ctx.close();

  console.log('# Both on a LUMI (24 keys): the lit stand-in key counts when it is played on the LUMI');
  ({ ctx, page, errs } = await open(browser, { 'pn.hand': 'both', 'pn.pr.guide': true, 'pn.pr.sound': false, 'midi.rangeLo': 36 }, true));
  const lumi = await page.evaluate(async () => {
    const o = {};
    await App.midi.enable(); await __wait(150);
    App.midi.setDisplayEnabled(true); await __wait(100);
    const lit = () => { const on = {}; __sent.filter(e => e.id === 'lumi-out').forEach(e => { const b = e.bytes, t = b[0] & 0xf0;
      if (t === 0x90 && b[2]) on[b[1]] = 1; if (t === 0x80 || (t === 0x90 && !b[2])) delete on[b[1]]; });
      const r = App.midi.range(); return Object.keys(on).map(Number).filter(k => k >= r.lo && k <= r.hi).sort((a, b) => a - b); };
    o.range = App.midi.range();
    App.switchTo('piano'); await __wait(150);
    document.getElementById('pn-play').click(); await __wait(120);
    o.start = [__status(), __guide.now.join('+'), lit().filter(k => k === 36 || k === 48).join('+')];
    // seven notes on the LUMI, each hand on its own key
    for (const st of [0, 2, 4, 5, 7, 9, 11]) { __key(__lumiIn, 36 + st); __key(__lumiIn, 48 + st); await __wait(25); }
    o.top = [__status(), __guide.now.join('+'), __guide.now.map(App.midi.fold).join('+')];
    o.hand = App.keys.hand(); // playing low keys moved nothing: Both stays
    // the right hand's top C (C4) is not on a LUMI that starts at C2: it is lit on C3, and C3 on the LUMI is both hands' key
    __key(__synth, 48); await __wait(25);
    o.synthOne = __status();
    document.getElementById('pn-reset').click(); await __wait(40);
    document.getElementById('pn-play').click(); await __wait(80);
    for (const st of [0, 2, 4, 5, 7, 9, 11]) { __key(__lumiIn, 36 + st); __key(__lumiIn, 48 + st); await __wait(25); }
    __key(__lumiIn, 48); await __wait(40);
    o.lumiOne = [__status(), __guide.now.join('+')];
    document.getElementById('pn-play').click(); await __wait(40);
    return o;
  });
  ok(lumi.range.lumi === true && lumi.range.lo === 36 && lumi.range.hi === 59, 'the lit keyboard is a LUMI from C2 to B3: ' + J(lumi.range));
  ok(lumi.start[0] === 'play C2 + C3 · fingers L5 R1 · 1 / 8' && lumi.start[1] === '36+48' && lumi.start[2] === '36+48', 'Guide starts on C2 + C3 and the LUMI lights both: ' + J(lumi.start));
  ok(lumi.top[0] === 'play C3 + C4 · fingers L1 R5 · 8 / 8' && lumi.top[1] === '48+60' && lumi.top[2] === '48+48' && lumi.hand === 'both',
    'seven notes played with two hands on the LUMI reach the top: C3 + C4, which the LUMI shows on C3 alone: ' + J([lumi.top, lumi.hand]));
  ok(lumi.synthOne === 'Right hand too: play C4', 'on another keyboard C3 is only the left hand: the right hand plays the real C4: ' + lumi.synthOne);
  ok(lumi.lumiOne[0] === 'play C2 + C3 · fingers L5 R1 · 1 / 8' && lumi.lumiOne[1] === '36+48', 'on the LUMI its one lit C3 is both hands\' key, and the scale starts again: ' + J(lumi.lumiOne));
  ok(errs.length === 0, 'no page error (LUMI)' + (errs.length ? '\n    ' + errs.join('\n    ') : ''));
  await ctx.close();

  await browser.close();
  console.log(fails ? '\nFAILED: ' + fails : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
