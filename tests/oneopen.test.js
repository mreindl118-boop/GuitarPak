// One Open (js/songs.js, 1.3 / primer C2): one "Open a score" on the Play tab that
// takes a MIDI file, a MusicXML score or a text tab and routes it to Play on
// synth (the MIDI Hub Player), Practice (the Woodshed's own handle) or Open as
// tab (the Songs page). A fake MODX records what the synth gets.
// 2.7.0: the Hub Player is in soundLAB Gear (gear.html), another document: Play on
// synth hands the file over (BroadcastChannel), and opens Gear when it is closed.
// 2.8.0: a closed Gear opens as soundLAB's own Gear panel (js/geardock.js); without
// the panel (the bind switched off) it opens in its own window as before.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM });
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  await ctx.addInitScript(() => {
    ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    localStorage.setItem('guitarlab.lights.on', 'false');
    localStorage.setItem('guitarlab.midihub.profile', JSON.stringify('yamaha'));
    window.__sent = [];
    const out = { id: 'modx1', name: 'MODX-1', state: 'connected', send: b => window.__sent.push(Array.from(b)) };
    const inp = { id: 'mi', name: 'MODX-1', state: 'connected', onmidimessage: null };
    navigator.requestMIDIAccess = () => Promise.resolve({ inputs: new Map([['mi', inp]]), outputs: new Map([['modx1', out]]), sysexEnabled: true, onstatechange: null });
    window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
  });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.midi && App.midi.ready && App.midi.hasOutput && window.SLScoreFiles && App.songs && window.Woodshed);
  ok(await page.evaluate(() => !window.SLMidiHub && !document.getElementById('panel-midihub')), 'soundLAB has no MIDI Hub of its own (it is in soundLAB Gear)');
  let gp = await ctx.newPage();
  gp.on('pageerror', e => errs.push('gear: ' + e.message));
  await gp.goto(env.GEAR_URL);
  await gp.waitForFunction(() => window.App && App.midi && App.midi.ready && window.SLMidiHub && App.active === 'deck');

  // a tiny MIDI file made by the Player's own writer (C4 D4 E4 F4 at 120)
  const midi = await page.evaluate(() => Array.from(SLScoreFiles.scoreToMidi({ title: 'Four', bpm: 120, len: 4, notes: [60, 62, 64, 65].map((m, i) => ({ t: i, d: 1, m, partId: 'p1', v: 100 })) })));
  const xml = '<?xml version="1.0"?><score-partwise><work><work-title>Line</work-title></work><part-list><score-part id="P1"/></part-list><part id="P1"><measure><attributes><divisions>1</divisions></attributes><direction><sound tempo="120"/></direction>' +
    ['C', 'D', 'E', 'F'].map(s => '<note><pitch><step>' + s + '</step><octave>4</octave></pitch><duration>1</duration></note>').join('') + '</measure></part></score-partwise>';
  const tab = 'e|-----0-1-|\nB|-1-3-----|\nG|---------|\nD|---------|\nA|---------|\nE|---------|\n';

  console.log('# the card and the three destinations');
  await page.evaluate(() => App.switchTo('songs'));
  const card = await page.evaluate(() => ({ open: !!document.getElementById('sg-open'), destHidden: document.getElementById('sg-opendest').hidden, msg: document.getElementById('sg-openmsg').textContent, add: !!document.getElementById('sg-file') }));
  ok(card.open && card.destHidden && /Nothing open/.test(card.msg) && card.add, 'Open a score sits above Add a song; the destinations wait for a file');

  await page.setInputFiles('#sg-openfile', { name: 'four.mid', mimeType: 'audio/midi', buffer: Buffer.from(midi) });
  await page.waitForFunction(() => !document.getElementById('sg-opendest').hidden);
  const m1 = await page.evaluate(async () => { const o = { msg: document.getElementById('sg-openmsg').textContent }; document.getElementById('sg-opentab').click(); await __wait(200); o.active = App.active; o.song = App.songs.current && { name: App.songs.current.name, notes: App.songs.current.steps.reduce((n, s) => n + s.notes.length, 0), from: App.songs.current.from }; return o; });
  ok(/four\.mid · MIDI/.test(m1.msg) && m1.active === 'songs' && m1.song && m1.song.name === 'four' && m1.song.notes === 4 && m1.song.from === 'One Open', 'a MIDI file opens as tab on this page: ' + JSON.stringify(m1.song));
  await page.evaluate(() => document.getElementById('sg-opensynth').click());
  await page.waitForFunction(() => /soundLAB Gear: Four/.test(document.getElementById('sg-openmsg').textContent));
  const m2 = await gp.evaluate(() => { const st = SLMidiHub.player.state; return { active: App.active, view: App.store.get('midihub.view'), title: st.title, dur: st.duration }; });
  ok(m2.active === 'midihub' && m2.view === 'player' && m2.title === 'Four' && m2.dur > 0, 'Play on synth hands it to the open soundLAB Gear: its Hub Player has it: ' + m2.title);
  ok(await page.evaluate(() => App.active === 'songs'), 'soundLAB stays on Songs');
  const m3 = await page.evaluate(async () => { App.switchTo('songs'); await __wait(100); const before = Woodshed.lib ? null : null; document.getElementById('sg-openpractice').click(); await __wait(400); return { active: App.active, msg: document.getElementById('sg-openmsg').textContent }; });
  ok(m3.active === 'shed' && /In the Woodshed: four\.mid/.test(m3.msg), 'Practice files it in the Woodshed and opens it: ' + m3.msg);

  console.log('# MusicXML and a text tab');
  await page.evaluate(() => App.switchTo('songs'));
  await page.setInputFiles('#sg-openfile', { name: 'line.musicxml', mimeType: 'application/xml', buffer: Buffer.from(xml) });
  await page.waitForFunction(() => /MusicXML/.test(document.getElementById('sg-openmsg').textContent));
  const x1 = await page.evaluate(async () => { document.getElementById('sg-opentab').click(); await __wait(500); const c = App.songs.current; return { name: c && c.name, midis: c ? c.steps.map(s => s.notes.map(n => n.midi).join('+')).filter(Boolean).join(',') : '' }; });
  ok(x1.name === 'line' && x1.midis === '60,62,64,65', 'a MusicXML score goes through the shared reader (js/score-files.js) and opens as tab: ' + x1.midis);
  await page.setInputFiles('#sg-openfile', { name: 'riff.txt', mimeType: 'text/plain', buffer: Buffer.from(tab) });
  await page.waitForFunction(() => /text tab/.test(document.getElementById('sg-openmsg').textContent));
  await gp.close(); // Gear closed: Play on synth opens it, as this window's Gear panel (2.8.0)
  const t1 = await page.evaluate(async () => { document.getElementById('sg-opentab').click(); await __wait(200); const c = App.songs.current; return { steps: c && c.steps.length, name: c && c.name }; });
  await page.waitForFunction(() => !App.bind.list('gear').length, null, { timeout: 5000 });
  await page.evaluate(() => document.getElementById('sg-opensynth').click());
  await page.waitForFunction(() => { const f = document.getElementById('gd-frame'), w = f && f.contentWindow; return !!(w && w.SLMidiHub && w.SLMidiHub.player.state.title === 'riff'); }, null, { timeout: 15000 });
  await page.waitForFunction(() => /the Gear panel/.test(document.getElementById('sg-openmsg').textContent), null, { timeout: 5000 });
  Object.assign(t1, await page.evaluate(() => { const w = document.getElementById('gd-frame').contentWindow; return { url: w.location.pathname, active: w.App.active, panel: App.gearDock.state().open, here: App.active, windows: App.bind.list('gear').length }; }));
  ok(t1.steps > 0 && /gear\.html/.test(t1.url) && t1.active === 'midihub' && t1.panel && t1.here === 'songs' && t1.windows === 1 && ctx.pages().length === 1,
    'a text tab parses as tab, and Play on synth opens the Gear panel (Gear was closed) with it as a score, in the same window: ' + JSON.stringify(t1));

  console.log('# without the panel (the two apps not bound): Gear opens in its own window');
  const ctx2 = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  await ctx2.addInitScript(() => {
    ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    localStorage.setItem('guitarlab.lights.on', 'false');
    window.SL_BIND = false;
    const out = { id: 'modx1', name: 'MODX-1', state: 'connected', send() {} };
    const inp = { id: 'mi', name: 'MODX-1', state: 'connected', onmidimessage: null };
    navigator.requestMIDIAccess = () => Promise.resolve({ inputs: new Map([['mi', inp]]), outputs: new Map([['modx1', out]]), sysexEnabled: true, onstatechange: null });
  });
  const p2 = await ctx2.newPage();
  p2.on('pageerror', e => errs.push('unbound: ' + e.message));
  await p2.goto(env.URL);
  await p2.waitForFunction(() => window.App && App.midi && App.midi.ready && App.songs);
  await p2.evaluate(() => App.switchTo('songs'));
  await p2.setInputFiles('#sg-openfile', { name: 'riff.txt', mimeType: 'text/plain', buffer: Buffer.from(tab) });
  await p2.waitForFunction(() => /text tab/.test(document.getElementById('sg-openmsg').textContent));
  const [pop] = await Promise.all([ctx2.waitForEvent('page'), p2.evaluate(() => document.getElementById('sg-opensynth').click())]);
  pop.on('pageerror', e => errs.push('gear: ' + e.message));
  await pop.waitForFunction(() => window.SLMidiHub && SLMidiHub.player.state.title === 'riff', null, { timeout: 15000 });
  const u = { url: pop.url(), active: await pop.evaluate(() => App.active), panel: await p2.evaluate(() => !!document.getElementById('gd-dock') || !!document.querySelector('.tabbar-gear')) };
  ok(/gear\.html/.test(u.url) && u.active === 'midihub' && !u.panel, 'Play on synth opens soundLAB Gear in its own window with the score, and there is no Gear button or panel: ' + JSON.stringify(u));
  await ctx2.close();
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close(); await browser.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL (crash)', e); process.exit(1); });
