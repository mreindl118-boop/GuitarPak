// One Open (js/songs.js, 1.3 / primer C2): one "Open a score" on the Play tab that
// takes a MIDI file, a MusicXML score or a text tab and routes it to Play on
// synth (the MIDI Hub Player), Practice (the Woodshed's own handle) or Open as
// tab (the Songs page). A fake MODX records what the synth gets.
// 3.0: the Player is a page of this app again (Gear > MIDI), so Play on synth opens
// it right here with the file: one window, no hand-over between documents.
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
  ok(await page.evaluate(() => !!window.SLMidiHub && !!SLMidiHub.player && !!document.getElementById('panel-midihub')), 'soundLAB has the MIDI player itself (3.0: one app)');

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
  const m2 = await page.evaluate(async () => {
    const t0 = document.getElementById('app-toast'); if (t0) { t0.hidden = true; t0.textContent = ''; }
    document.getElementById('sg-opensynth').click(); await __wait(500);
    const st = SLMidiHub.player.state, t = document.getElementById('app-toast'); // (the toast is made on its first use)
    return { active: App.active, view: App.store.get('midihub.view'), title: st.title, dur: st.duration, msg: document.getElementById('sg-openmsg').textContent,
      toast: t && !t.hidden ? t.textContent : '', section: (document.querySelector('#tabbar .tabbar-btn.active') || {}).textContent.trim(), frames: document.querySelectorAll('iframe').length };
  });
  ok(m2.active === 'midihub' && m2.view === 'player' && m2.title === 'Four' && m2.dur > 0 && m2.section === 'Gear', 'Play on synth opens the MIDI player (Gear) with it, in this window: ' + JSON.stringify([m2.active, m2.view, m2.title, m2.section]));
  ok(/Ready on the synth: Four/.test(m2.msg) && /From Songs: Four\. Press Play\./.test(m2.toast), 'it says so on Songs and on the page it opened: ' + JSON.stringify([m2.msg, m2.toast]));
  ok(m2.frames === 0 && ctx.pages().length === 1, 'no second document and no second window: ' + JSON.stringify([m2.frames, ctx.pages().length]));
  // nothing was sent yet; Play sends the four notes to the synth
  const m2b = await page.evaluate(async () => {
    const notes = () => __sent.filter(b => (b[0] & 0xf0) === 0x90 && b[2] > 0).map(b => b[1]);
    const o = { before: notes().length };
    SLMidiHub.player.play();
    for (let i = 0; i < 60 && notes().length < 4; i++) await __wait(100);
    o.played = notes().join(',');
    SLMidiHub.player.stop(); await __wait(150);
    const on = {}; __sent.forEach(b => { const t = b[0] & 0xf0; if (t === 0x90 && b[2] > 0) on[b[1]] = 1; else if (t === 0x80 || (t === 0x90 && b[2] === 0)) delete on[b[1]]; });
    o.hanging = Object.keys(on).length;
    return o;
  });
  ok(m2b.before === 0 && m2b.played === '60,62,64,65' && m2b.hanging === 0, 'nothing plays until Play; then the synth gets C4 D4 E4 F4, each one released: ' + JSON.stringify(m2b));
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
  const t1 = await page.evaluate(async () => { document.getElementById('sg-opentab').click(); await __wait(200); const c = App.songs.current; const o = { steps: c && c.steps.length, name: c && c.name }; document.getElementById('sg-opensynth').click(); await __wait(500); o.player = SLMidiHub.player.state.title; o.active = App.active; return o; });
  ok(t1.steps > 0 && t1.active === 'midihub' && t1.player === 'riff', 'a text tab parses as tab and can play on the synth as a score: ' + JSON.stringify(t1));

  console.log('# Back from the player goes back to Songs');
  const bk = await page.evaluate(async () => { history.back(); await __wait(400); return App.active; });
  ok(bk === 'songs', 'Back returns to the Songs page the file came from: ' + bk);
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close(); await browser.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL (crash)', e); process.exit(1); });
