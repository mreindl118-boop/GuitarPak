// LIVE SETS (js/synthlive.js, page 'liveset'; docs/LIVE-SETS.md) against the stand-in MODX of tests/fake-modx.js and a
// LUMI (every byte recorded per port). Checks: THE SOUND YOU HEAR NOW goes on a slot with one tap (the MODX says its
// name and Scene itself, questions only; with the app's key and the key split; the same one twice is one saved sound;
// an own sound soundLAB never loaded, a MODX that does not say, no synth, another synth), loading it again (bank and
// program, then the Scene, then the key and the split), a saved sound and a MODX Live Set slot, pages, Next / Prev, the
// foot switch, the LUMI's octave buttons, Go live, Lock, Panic, profiles, the key split of the MIDI page, an iPad and a
// phone, factory names that arrive late. Nothing ever reaches the LUMI but its own lights.
const { chromium } = require('playwright');
const path = require('path');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;

// o: {seed, view: viewport, prep(ctx), name, scene, hush, ports, off}
async function open(browser, o) {
  o = o || {};
  const ctx = await browser.newContext({ viewport: o.view || { width: 1200, height: 900 }, hasTouch: !!(o.view && o.view.width < 800) });
  if (o.prep) await o.prep(ctx);
  await ctx.addInitScript({ path: path.join(__dirname, 'fake-modx.js') });
  await ctx.addInitScript(o => {
    const put = (k, v) => { if (localStorage.getItem('guitarlab.' + k) === null) localStorage.setItem('guitarlab.' + k, JSON.stringify(v)); };
    ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => put(k, true));
    for (const k in (o.seed || {})) put(k, o.seed[k]);
    put('lights.on', false); put('app.lastTab.gear', 'liveset'); put('fb.root', 2); put('fb.scale', 'dorian');
    const M = FakeModx.create({ name: o.name || 'CFX + FM EP' }); M.put(0x304C00, (o.scene || 3) - 1);
    const ports = o.ports || ['MODX-1', 'LUMI Keys BLOCK'];
    FakeModx.plug(M, { ports, out: 'MODX-1', in: 'MODX-1', lag: 1 }); M.off = !!o.off;
    if (o.hush) { const was = M.take; M.take = b => (b[0] === 0xF0 && b[1] === 0x43 ? [] : was(b)); }        // it says who it is, not what its sound is
    window.__q = s => document.querySelector(s); window.__qa = s => Array.from(document.querySelectorAll(s));
    const to = n => window.__by[n] = window.__by[n] || [];
    window.__clear = () => Object.keys(window.__by).forEach(k => { window.__by[k].length = 0; });
    // what a port was told to do: no questions, no tempo clock, none of the pedal-offs that clean up
    window.__got = n => to(n || 'MODX-1').filter(b => b[0] < 0xF0 ? !((b[0] & 0xF0) === 0xB0 && b[1] === 64 && b[2] === 0) : b[0] === 0xF0 && b[1] === 0x43 && (b[2] & 0xF0) === 0x10).map(b => b.join(' '));
    window.__lumi = () => __got('LUMI Keys BLOCK').length;
    window.__toast = () => { const t = document.getElementById('app-toast'); return t && !t.hidden ? t.textContent : ''; };
    window.__now = () => { const b = __q('#st-lvpick [data-pick="now"]'); return b ? { name: b.querySelector('b').textContent, sub: b.querySelector('span').textContent, off: b.disabled } : null; };
    window.__asked = () => __till(() => { const n = __now(); return n && !/Asking/.test(n.sub); }, 6000);
    window.__slot = i => { const b = __q('#panel-liveset [data-slot="' + i + '"]'); return b.querySelector('.st-lvname2').textContent + ' / ' + b.querySelector('.st-lvsub').textContent + (b.classList.contains('active') ? ' *' : ''); };
    window.__pt = (el, type) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0 }));
    window.prompt = () => 'Sunday service'; window.confirm = () => true;
  }, { seed: o.seed, name: o.name, scene: o.scene, hush: o.hush, ports: o.ports, off: o.off });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.GEAR_URL);
  await page.waitForFunction(() => window.App && App.midi && App.midi.ready && App.active === 'liveset');
  await page.evaluate(() => App.rig.settled());
  return { ctx, page, errs };
}
const SET = { sets: [{ id: 's1', name: 'Gig', pages: [Array(16).fill(null)] }], active: 's1', page: 0, slot: null };

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  let { ctx, page, errs } = await open(browser);

  console.log('# the sound you hear goes on a slot with one tap');
  const a = await page.evaluate(async () => {
    const o = { card: (__q('.st-lvempty') || {}).textContent };
    __q('#st-lvnew').click(); await __wait(50);
    o.set = SLSynthLive.active() && SLSynthLive.active().name; o.slots = __qa('#panel-liveset .st-lvslot').length;
    __clear(); __q('#panel-liveset [data-slot="0"]').click(); await __wait(5);
    o.asking = __now(); o.took = await __asked(); o.now = __now(); o.sent = __got().length;
    __q('#st-lvpick [data-pick="now"]').click(); await __wait(40);
    o.slot = __slot(0); o.toast = __toast(); o.sent2 = __got().length; o.picker = __q('#st-lvpick').hidden;
    const it = App.synthDeck.presets()[0]; o.item = it && { n: App.synthDeck.presets().length, prog: it.prog, parts: it.parts, snap: it.snap };
    return o;
  });
  ok(/the sound you hear goes on it, with its Scene and your key/.test(a.card || '') && a.set === 'Sunday service' && a.slots === 16, 'the empty page says what it is for; a new set is 16 empty slots: ' + a.set);
  ok(a.asking && a.asking.off && /Asking the synth/.test(a.asking.sub) && a.took > 0 && a.now.name === 'CFX + FM EP' && /^The sound you hear now · Scene 3 · D dor/.test(a.now.sub) && !a.now.off, 'a tap on an empty slot: the first row names the sound the MODX has now, its Scene and the key (' + a.took + ' ms): ' + J(a.now));
  ok(a.sent === 0 && a.sent2 === 0, 'the MODX was asked, nothing on it was changed');
  ok(/^CFX \+ FM EP \/ Scene 3 · D dor.* \*$/.test(a.slot) && a.picker && a.toast === 'CFX + FM EP is on slot 1', 'one more tap and it is on the slot, as the one that is on: ' + J([a.slot, a.toast]));
  ok(a.item && a.item.n === 1 && J(a.item.prog) === J({ msb: 64, lsb: 0, pc: 1, ch: 0 }) && a.item.parts['0'].ctl.scene === 32 && a.item.snap.app.root === 2 && a.item.snap.app.scale === 'dorian' && a.item.snap.split.off === true, 'kept: the whole sound (bank 64), Scene 3, D dorian, no key split: ' + J(a.item));

  const b = await page.evaluate(async () => {
    const o = {}, put = async i => { __q('#panel-liveset [data-slot="' + i + '"]').click(); await __asked(); __q('#st-lvpick [data-pick="now"]').click(); await __wait(40); };
    await put(1); o.twin = [App.synthDeck.presets().length, SLSynthLive.page()[0].preset === SLSynthLive.page()[1].preset];
    // another Scene is picked ON THE MODX, and a split is set: that is another sound for a slot
    __modx.do(__modx.scene(5)); SLMidiHub.split.set({ at: 60, parts: [2], port: 'LUMI' }); App.emit('fb:set', { source: 't', root: 7, scale: 'major', mode: 0 }); await __wait(80);
    await put(2); o.other = [App.synthDeck.presets().length, __slot(2)];
    SLMidiHub.split.set(null);
    return o;
  });
  ok(b.twin[0] === 1 && b.twin[1], 'the same sound again on another slot is the same saved sound, not a second copy');
  ok(b.other[0] === 2 && /^CFX \+ FM EP \/ Scene 5 · G major · split \*$/.test(b.other[1]), 'the same sound in another Scene and key, with a split, is one of its own: ' + b.other[1]);

  console.log('# loading a slot: the program first, then the Scene, then the key');
  const c = await page.evaluate(async () => {
    const o = {};
    __q('#st-lvedit').click(); await __wait(40); o.done = __q('#st-lvedit').getAttribute('aria-pressed');
    __clear(); __q('#panel-liveset [data-slot="0"]').click(); await __wait(20); o.first = __got().join('|'); o.root0 = App.store.get('fb.root');
    await __wait(900); o.bytes = __got().join('|'); o.key = [App.store.get('fb.root'), App.store.get('fb.scale')]; o.split = SLMidiHub.split.get(); o.log = __modx.log.slice(-2);
    __q('#panel-liveset [data-slot="2"]').click(); await __wait(900); o.split2 = SLMidiHub.split.get() && SLMidiHub.split.get().at; o.key2 = [App.store.get('fb.root'), App.store.get('fb.scale')]; o.slot2 = __slot(2);
    SLMidiHub.split.set(null); o.lumi = __lumi();
    return o;
  });
  ok(c.done === 'false' && c.first === '176 0 64|176 32 0|192 0' && c.root0 === 7, 'a tap sends bank and program at once: ' + c.first);
  ok(c.bytes === '176 0 64|176 32 0|192 0|176 92 32' && J(c.log) === J(['LOAD 1', 'SCENE 3']) && J(c.key) === J([2, 'dorian']) && c.split === null, 'the MODX gets a moment to load, then Scene 3; the app is in D dorian again, and the split is off: ' + J([c.bytes, c.key]));
  ok(c.split2 === 60 && J(c.key2) === J([7, 'major']) && /\*$/.test(c.slot2), 'the other one brings its split and G major back');
  ok(c.lumi === 0, 'nothing reached the LUMI');

  console.log('# a saved sound, a MODX Live Set slot, pages, Next and Prev');
  const d = await page.evaluate(async () => {
    const o = {}, step = async dir => { SLSynthLive.step(dir); await __wait(700); return SLSynthLive.pageIndex() + ',' + SLSynthLive.slot(); };
    __q('#st-lvedit').click(); await __wait(30);
    __q('#panel-liveset [data-slot="2"]').click(); await __wait(30); __q('#st-lvpick [data-pick="clear"]').click(); await __wait(30);
    __q('#panel-liveset [data-slot="1"]').click(); await __wait(30);
    __q('#st-lvmpage').value = '1'; __q('#st-lvmslot').value = '2'; __q('#st-lvpick [data-pick="modx"]').click(); await __wait(30);
    __q('#st-lvpadd').click(); await __wait(30);
    const it = App.synthDeck.presets()[1]; __q('#panel-liveset [data-slot="0"]').click(); await __wait(30);
    o.list = __qa('#st-lvpick [data-pick="preset"]').map(x => x.textContent); __q('#st-lvpick [data-pick="preset"][data-id="' + it.id + '"]').click(); await __wait(30);
    __q('#st-lvedit').click(); await __wait(30);
    o.pages = SLSynthLive.active().pages.map(p => p.map(s => SLSynthLive.slotName(s)).filter(Boolean).join('+')); __q('#st-lvpprev').click(); await __wait(30);
    __clear(); __q('#panel-liveset [data-slot="1"]').click(); await __wait(60); o.modx = __got().join('|'); o.slot = SLSynthLive.slot();
    o.steps = [await step(1), await step(1), await step(-1)];
    // the foot switch: learn CC 86 from the MODX, then a press steps (its release does not)
    const at = () => SLSynthLive.pageIndex() + ',' + SLSynthLive.slot();
    __q('#st-lvfs').click(); await __wait(20); __in('MODX-1', [0xB0, 86, 127]); await __wait(40); o.fs = App.store.get('synthtab.fsCC'); o.fsAt = [at()];
    __in('MODX-1', [0xB0, 86, 127]); await __wait(700); o.fsAt.push(at()); __in('MODX-1', [0xB0, 86, 0]); await __wait(60); o.fsAt.push(at());
    // the LUMI's octave buttons, when they are asked to step the set
    App.emit('midi:range', { lumi: true, prev: 48, lo: 60 }); await __wait(200); o.oct = [at()];
    __q('#st-lvoct').click(); await __wait(30); App.emit('midi:range', { lumi: true, prev: 48, lo: 60 }); await __wait(700); o.oct.push(at()); App.emit('midi:range', { lumi: true, prev: 60, lo: 48 }); await __wait(700); o.oct.push(at());
    __q('#st-lvoct').click(); await __wait(30); o.lumi = __lumi();
    return o;
  });
  ok(d.list.length === 2 && /CFX \+ FM EP/.test(d.list[0]) && J(d.pages) === J(['CFX + FM EP+Live Set 1-2', 'CFX + FM EP']), 'Edit slots: a saved sound from the list, a MODX Live Set slot, a second page, a slot cleared: ' + J(d.pages));
  ok(d.modx === '176 0 62|176 32 0|192 1' && d.slot === 1, 'a MODX Live Set slot sends MSB 62 / LSB page / PC slot: ' + d.modx);
  ok(J(d.steps) === J(['1,0', '0,0', '1,0']), 'Next / Prev step through the filled slots across pages and wrap: ' + J(d.steps));
  ok(d.fs === 86 && d.fsAt[1] !== d.fsAt[0] && d.fsAt[2] === d.fsAt[1], 'Learn takes the foot switch, a press steps once, its release does nothing: ' + J(d.fsAt));
  ok(d.oct[0] === d.fsAt[2] && d.oct[1] !== d.oct[0] && d.oct[2] === d.oct[0] && d.lumi === 0, 'the LUMI octave buttons step only when that is ticked, up = next, down = previous: ' + J(d.oct));

  console.log('# Go live, Lock, Panic');
  const e = await page.evaluate(async () => {
    const o = {}, html = document.documentElement, bar = () => getComputedStyle(__q('.topbar')).display;
    __q('#st-lvgo').click(); await __wait(60);
    o.live = [html.classList.contains('st-live'), bar(), getComputedStyle(__q('#tabbar-m')).display, __q('#st-lvnowname').textContent, (__q('.st-lvnext') || {}).textContent];
    while (SLSynthLive.pageIndex()) { __q('#st-lvpprev').click(); await __wait(30); }
    __q('#st-lvlock').click(); await __wait(20); __clear();
    const sl = __q('#panel-liveset [data-slot="1"]'); sl.click(); await __wait(60); o.tap = __got().length;
    __pt(sl, 'pointerdown'); await __wait(500); __pt(sl, 'pointerup'); await __wait(60); o.hold = __got().join('|');
    __clear(); __q('#st-lvpanic').click(); await __wait(40);
    const raw = __by['MODX-1'].map(b => b.join(' ')), n = re => raw.filter(x => re.test(x)).length; o.panic = [n(/^(17[6-9]|18\d|19[01]) 123 0$/), n(/^(17[6-9]|18\d|19[01]) 64 0$/)];
    __q('#st-lvexit').click(); await __wait(40); o.exit = [html.classList.contains('st-live'), bar()]; o.lumi = __lumi();
    return o;
  });
  ok(e.live[0] && e.live[1] === 'none' && e.live[2] === 'none' && e.live[3] === 'CFX + FM EP' && /NEXT/.test(e.live[4] || ''), 'Go live hides the top bar and the tabs, names the slot you are on and the next one: ' + J(e.live));
  ok(e.tap === 0 && e.hold === '176 0 62|176 32 0|192 1', 'locked: a tap does nothing, a 400 ms hold loads the slot');
  ok(e.panic[0] === 16 && e.panic[1] === 16, 'Panic = all notes off and sustain off on all 16 channels: ' + J(e.panic));
  ok(!e.exit[0] && e.exit[1] !== 'none' && e.lumi === 0, 'Exit brings the bars back; the LUMI never got a byte');

  console.log('# profiles: whole setups, switched without a send');
  const f = await page.evaluate(async () => {
    const o = {}, me = () => SLSynthLive.profile() && SLSynthLive.profile().name, is = () => [me(), App.synthDeck.presets().length, SLSynthLive.data().sets.length];
    const pick = async id => { const s = __q('#st-lvprofile'); s.value = id; s.dispatchEvent(new Event('change', { bubbles: true })); await __wait(80); };
    window.prompt = () => 'Church'; __clear(); __q('#st-lvpnew').click(); await __wait(80);
    o.fresh = is(); o.names = SLSynthLive.profiles().map(x => x.name); o.sent = __got().length;
    const first = SLSynthLive.profiles()[0]; await pick(first.id); o.back = is().concat(SLSynthLive.active().name);
    const x = SLSynthLive.exportProfile(); o.file = x && [x.soundlab, x.profile.data.deck.lib.items.length];
    x.profile.id = 'pf-imported'; x.profile.name = 'From file'; SLSynthLive.importProfile(JSON.parse(JSON.stringify(x))); o.imported = is();
    await pick(first.id);
    return o;
  });
  ok(J(f.names) === J(['My setup', 'Church']) && J(f.fresh) === J(['Church', 0, 0]) && f.sent === 0, 'New makes an empty profile (the setup you had becomes "My setup"), nothing is sent: ' + J(f.names));
  ok(J(f.back) === J(['My setup', 2, 1, 'Sunday service']), 'switching back brings the sounds and the Live set back: ' + J(f.back));
  ok(J(f.file) === J(['synthtab-profile', 2]) && J(f.imported) === J(['From file', 2, 1]), 'Export is the whole profile; Import brings it back as a new one: ' + J(f.imported));
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();

  console.log('# when the sound you hear is not known');
  // an own sound: the MODX says its name, not where it is stored. Loaded once from soundLAB it is known
  ({ ctx, page, errs } = await open(browser, { name: 'My Own Thing', seed: { 'synthtab.live': SET } }));
  const g = await page.evaluate(async () => {
    const o = {}; __q('#panel-liveset [data-slot="0"]').click(); await __asked(); o.own = __now(); __q('#st-lvpick [data-pick="now"]').click(); await __wait(30); o.still = SLSynthLive.page()[0];
    __q('#st-lvpick [data-pick="close"]').click(); App.store.set('mw.own', { 104101: 'My Own Thing' });
    __q('#panel-liveset [data-slot="0"]').click(); await __asked(); o.known = __now(); __q('#st-lvpick [data-pick="now"]').click(); await __wait(40); o.prog = App.synthDeck.presets()[0].prog;
    return o;
  });
  ok(g.own.name === 'My Own Thing' && g.own.off && /Your own sound\. Load it once under Gear › MODX Wave › Sounds › Yours/.test(g.own.sub) && g.still === null, 'an own sound soundLAB never loaded: the row says what to do and puts nothing on the slot: ' + g.own.sub);
  ok(!g.known.off && J(g.prog) === J({ msb: 64, lsb: 32, pc: 6, ch: 0 }), 'loaded once from MODX Wave it is known: bank 64/32, program 6: ' + J(g.prog));
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : '')); await ctx.close();
  for (const w of [
    { o: { hush: true }, say: /The MODX did not say which one it is/, what: 'a MODX that does not say: the row says so, nothing to tap' },
    { o: { ports: ['LUMI Keys BLOCK'] }, say: /Connect your synth first/, what: 'no synth at all: connect it first' }]) {
    ({ ctx, page, errs } = await open(browser, Object.assign({ seed: { 'synthtab.live': SET } }, w.o)));
    const h = await page.evaluate(async () => { __q('#panel-liveset [data-slot="0"]').click(); await __asked(); return __now(); });
    ok(h && h.off && w.say.test(h.sub), w.what + ': ' + J(h));
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : '')); await ctx.close();
  }
  // another synth cannot say it: the program soundLAB has it on
  ({ ctx, page, errs } = await open(browser, { off: true, ports: ['JUNO-DS', 'LUMI Keys BLOCK'], seed: { 'synthtab.live': SET, 'midihub.profile': 'generic', 'midihub.outId': 'output-0', 'midihub.outName': 'JUNO-DS' } }));
  const k = await page.evaluate(async () => {
    const o = {}; App.synthDeck.perform.program(0, 0, 12); await __wait(40);
    __q('#panel-liveset [data-slot="0"]').click(); await __asked(); o.now = __now(); __q('#st-lvpick [data-pick="now"]').click(); await __wait(40);
    __clear(); __q('#panel-liveset [data-slot="1"]').click(); await __wait(30); __q('#st-lvpick [data-pick="close"]').click(); __q('#st-lvedit').click(); await __wait(30); __q('#panel-liveset [data-slot="0"]').click(); await __wait(500); o.sent = __got('JUNO-DS').join('|'); o.slot = __slot(0); return o;
  });
  ok(!k.now.off && /^The sound you hear now · D dor/.test(k.now.sub) && k.sent === '176 0 0|176 32 0|192 11' && /Program 12/.test(k.slot), 'another synth: the program it is on goes on the slot and loads again: ' + J([k.now, k.sent]));
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : '')); await ctx.close();

  console.log('# the key split (MIDI page, Rules): LUMI keys below the point play another Part');
  ({ ctx, page, errs } = await open(browser));
  const s = await page.evaluate(async () => {
    const o = {}, play = async (n, ...b) => { __clear(); for (const x of b) { __in(n, x); await __wait(12); } await __wait(40); return __by['MODX-1'].filter(b => b[0] < 0xF0).map(b => b.join(' ')).join('|'); };
    App.switchTo('midihub'); SLMidiHub.api.view('rules'); await __wait(150);
    __q('#mh-splitat').value = '60'; __q('#mh-splitpart').value = '2'; __q('#mh-splitset').click(); await __wait(60);
    o.spec = SLMidiHub.split.get(); o.info = __q('#mh-splitinfo').textContent; o.rules = SLMidiHub.split.rules().map(r => r.name + ' [' + r.m.port + ']');
    o.low = await play('LUMI Keys BLOCK', [0x90, 48, 100], [0x80, 48, 0]); o.high = await play('LUMI Keys BLOCK', [0x90, 72, 100], [0x80, 72, 0]);
    o.pedal = await play('LUMI Keys BLOCK', [0xB0, 64, 127], [0xB0, 64, 0]);
    App.store.set('midihub.thru', true); o.own = await play('MODX-1', [0x90, 48, 100], [0x80, 48, 0]); App.store.set('midihub.thru', false);
    __q('#mh-splitoff').click(); await __wait(50); o.off = SLMidiHub.split.get(); o.whole = await play('LUMI Keys BLOCK', [0x90, 48, 100], [0x80, 48, 0]); o.parts = App.modx.keyParts(); o.lumi = __lumi();
    return o;
  });
  ok(s.spec && s.spec.at === 60 && s.spec.parts[0] === 2 && /LUMI/.test(s.spec.port) && /Split: C-1–B3 → Part 2 \[LUMI\]/.test(s.rules[0]) && s.info.length > 3, 'Two zones makes one split rule for the LUMI: ' + s.rules[0] + ' / ' + s.info);
  ok(s.low === '145 48 100|129 48 0' && s.high === '144 72 100|128 72 0', 'C3 goes to Part 2, C5 to Part 1: ' + J([s.low, s.high]));
  ok(s.pedal === '176 64 127|177 64 127|176 64 0|177 64 0', 'the hold pedal goes to both Parts, and comes up on both: ' + s.pedal);
  ok(s.own === '', 'the MODX’s own C3 is not sent back to it');
  ok((s.off === null || s.off.on === false) && s.whole === s.parts.map(p => (143 + p) + ' 48 100').concat(s.parts.map(p => (127 + p) + ' 48 0')).join('|') && s.lumi === 0, 'Split off: the keys play every keyboard Part again: ' + J([s.parts, s.whole]));
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : '')); await ctx.close();

  console.log('# an iPad and a phone');
  const FULL = { sets: [{ id: 's1', name: 'Gig', pages: [[{ modx: { lsb: 0, pc: 3 } }, { modx: { lsb: 1, pc: 16 } }].concat(Array(14).fill(null))] }], active: 's1', page: 0, slot: 0 };
  for (const v of [{ width: 768, height: 1024 }, { width: 375, height: 812 }]) {
    ({ ctx, page, errs } = await open(browser, { view: v, seed: { 'synthtab.live': FULL } }));
    const r = await page.evaluate(async () => {
      const look = () => { const vis = __qa('#panel-liveset button, #panel-liveset select, #panel-liveset .btn').filter(b => b.getClientRects().length); return { wide: document.documentElement.scrollWidth - innerWidth, small: vis.filter(b => b.getBoundingClientRect().height < 40).map(b => (b.textContent || b.className).trim().slice(0, 14) + ':' + Math.round(b.getBoundingClientRect().height)) }; };
      await __wait(200); const o = { page: look(), cols: getComputedStyle(__q('#st-lvgrid')).gridTemplateColumns.split(' ').length, tabs: __qa('#tabbar-m .tabbar-btn').length };
      __q('#panel-liveset [data-slot="3"]').click(); await __asked(); o.pick = look(); o.now = __q('#st-lvpick [data-pick="now"]').getBoundingClientRect().height; __q('#st-lvpick [data-pick="close"]').click();
      __q('#st-lvgo').click(); await __wait(60); o.live = look(); __q('#st-lvexit').click(); return o;
    });
    ok(['page', 'pick', 'live'].every(x => r[x].wide <= 0 && !r[x].small.length) && r.cols === 4 && r.tabs === 6 && r.now >= 44, v.width + ' px: no sideways scroll, every target 40 px or more on the page, in the picker and live; four columns: ' + J(r));
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : '')); await ctx.close();
  }

  // The factory names file comes after the page is up. Whatever shows a program's name must repaint when it arrives: on a
  // loaded machine (the beta deploy of 2026-12-19) a name stayed "Program 1 · Bank 63/0" for good. Here the file is held
  // back until every repaint of the start is over, then let go.
  console.log('# the factory names arrive late');
  let letGo; const held = new Promise(r => { letGo = r; });
  ({ ctx, page, errs } = await open(browser, { seed: { 'synthtab.live': SET, 'midihub.profile': 'yamaha' }, prep: c => c.route('**/data/modx-performances.json', async r => { await held; await r.continue(); }) }));
  const l1 = await page.evaluate(async () => { App.switchTo('midihub'); SLMidiHub.api.view('control'); await __wait(900); return __q('#sdk-nowname').textContent; });
  const l2 = await page.evaluate(() => { App.switchTo('liveset'); __q('#panel-liveset [data-slot="0"]').click(); return __now(); });
  letGo();
  const l3 = await page.evaluate(async () => { await __asked(); const n = __now(); __q('#st-lvpick [data-pick="close"]').click(); await __till(() => /CFX/.test(__q('#sdk-nowname').textContent), 8000); return [n, __q('#sdk-nowname').textContent]; });
  ok(/^Program 1/.test(l1) && /CFX \+ FM EP/.test(l3[1]), 'the MIDI page names the program when the file is there, with nothing else to repaint it: ' + J([l1, l3[1]]));
  ok(/Asking/.test(l2.sub) && !l3[0].off && l3[0].name === 'CFX + FM EP', 'a slot waits for the list before it says what the sound is: ' + J(l3[0]));
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close(); await browser.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL (crash)', e); process.exit(1); });
