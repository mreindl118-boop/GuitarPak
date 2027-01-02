// THE MODX WAVE PAGE (3.1; js/modxwave.js, js/modx-paint.js; docs/MODX-WAVE.md) on a made-up MODX (tests/fake-modx.js:
// it behaves like the owner's, behind the same MIDI box) with a real mouse and real keys. Its side (Build, Sounds,
// Inside), Details, what is missing, phones and tablets: suite modxwave-side.
// Checks: the Gear section opens here first; the sound is read, with its progress; every handle on the wave and on the
// note moves its setting on every Part that sounds and nothing else; one pull = one Undo; put back by right-click, a
// double tap and Delete; Compare; one Part alone; the Room; Pitch in octaves; the Super Knob; Scenes (tap, hold = keep);
// the plain synth waves; which keys play what; the keyboard can be played; the LUMI's place.
const { run, ok, open, ready, val, vals, mid, drag, text, log, g, J, OUT, LUMI } = require('./modxwave-kit');

run(async b => {

  console.log('# the page opens and reads the sound');
  let p = await open(b, { seed: { 'app.tab': 'piano' } });
  await p.waitForFunction(() => window.App && App.active === 'piano');
  await p.click('#tabbar [data-group="ggear"], #tabbar .tabbar-btn:last-child');
  const first = await p.evaluate(async () => ({ page: App.active, pills: Array.from(document.querySelectorAll('#subnav .subtab')).map(e => e.textContent.trim()), h1: document.querySelectorAll('#panel-modxwave h1').length }));
  ok(first.page === 'modxwave' && first.pills[0] === 'MODX Wave' && first.pills.includes('Synth') && first.h1 === 1, 'Gear opens on MODX Wave the first time, and the older Synth page is still beside it (' + first.pills.join(' | ') + ')');
  const cov = await p.evaluate(async () => { const seen = new Set(), w = []; while (App.modx.state() !== 'ready' && w.length < 900) { const c = document.getElementById('mw-cover'), h = c.querySelector('h2'), i = c.querySelector('.mw-load i'); if (!c.hidden && h) { seen.add(h.textContent); if (/Reading/.test(h.textContent)) w.push(parseFloat(i.style.width) || 0); } await __wait(20); } return { seen: [...seen], w }; });
  ok(cov.seen.includes('Reading the sound') && cov.w.length > 3 && Math.max(...cov.w) <= 100 && cov.w[cov.w.length - 1] > 50, 'while it reads, the page says so with a bar that fills (' + cov.seen.join(', ') + '; last ' + cov.w[cov.w.length - 1] + ' %)');
  ok(await ready(p) > 0, 'the sound is read'); await p.waitForTimeout(80);
  const head = await p.evaluate(() => ({ name: document.getElementById('mw-sound').textContent, way: document.getElementById('mw-way').textContent, cover: document.getElementById('mw-cover').hidden, who: document.getElementById('mw-who').textContent, orbs: document.querySelectorAll('.mw-orb').length, bars: Array.from(document.querySelectorAll('.mw-barname')).map(e => e.textContent), undo: document.getElementById('mw-undo').disabled }));
  ok(head.name === 'Test Sound' && head.way === 'straight over MIDI' && head.cover && head.who === 'The whole sound' && head.orbs === 3 && head.undo, 'its name, the way it came, three Parts in the Room, nothing to undo yet');
  ok(/Warm Pad/.test(head.bars[0]) && /Glass Bells/.test(head.bars[2]), 'the bars over the keys carry the Parts’ names');
  await log(p);

  console.log('# the wave');
  let word = await drag(p, g('cutoff'), 0, -60, { held: () => p.evaluate(() => ({ w: document.querySelector('.mw-w0').textContent, say: document.getElementById('mw-say').textContent, st: document.getElementById('mw-status').textContent, g: !!SLModxWave.stage.ghost })) });
  let v = await vals(p, 'cutoff');
  ok(v[0] === v[1] && v[1] === v[2] && Math.abs(v[0] - 64 - 60 * 127 / 170) <= 1, 'brightness pulled up 60 px: Cutoff +45 on every Part that sounds (' + v + ')');
  ok(word.w === 'brighter' && word.g && /before your pull/.test(word.say) && /^Cutoff \+45/.test(word.st), 'while it is held: “brighter”, the dashed line, the value in the foot (' + word.st + ')');
  let l = await log(p);
  ok(l.length >= 6 && l.every(s => /^31 0[012] 50=/.test(s)), 'only Cutoff of the three Parts went out (' + l.length + ' changes)');
  await p.click('#mw-undo'); await p.waitForTimeout(120);
  ok(J(await vals(p, 'cutoff')) === '[64,64,64]' && await p.evaluate(() => document.getElementById('mw-undo').disabled), 'one pull = one Undo');
  const box = await mid(p, '#mw-wave');
  await drag(p, { x: box.x - box.w / 2 + 16 + 0.44 * (box.w - 32), y: box.y + 40 }, 0, 34);
  v = await vals(p, 'filterDepth'); ok(v[0] === 64 - 25 && v[1] === v[0], 'the picture can be grabbed anywhere: the nearest handle comes along (movement ' + v[0] + ')');
  for (const [id, lo] of [['low', 32], ['resonance', 0], ['variation', 0]]) { const was = await vals(p, id); await drag(p, g(id), 0, 30); const is = await vals(p, id); ok(is.every((x, i) => x < was[i] && x >= lo) && was[0] - is[0] === was[1] - is[1], id + ' has a handle too (' + was[0] + ' to ' + is[0] + ')'); }
  await drag(p, g('cutoff'), 0, -300); v = await vals(p, 'cutoff');
  await drag(p, g('cutoff'), 0, 20); const back = await vals(p, 'cutoff');
  ok(v[0] === 127 && back[0] < 127 && back[0] >= 110, 'past the end it stops at 63, and turning round answers at once (' + (v[0] - 64) + ', then ' + (back[0] - 64) + ')');
  const c0 = await mid(p, g('cutoff')); await p.mouse.click(c0.x, c0.y, { button: 'right' }); await p.waitForTimeout(80);
  ok((await vals(p, 'cutoff')).every(x => x === 64), 'right-click puts a handle back');
  await drag(p, g('cutoff'), 0, -30); const c1 = await mid(p, g('cutoff')); await p.mouse.dblclick(c1.x, c1.y); await p.waitForTimeout(80);
  ok((await vals(p, 'cutoff')).every(x => x === 64), 'so does a double tap');
  await p.focus(g('cutoff')); await p.keyboard.press('ArrowUp'); await p.keyboard.press('Shift+ArrowUp'); await p.waitForTimeout(60); v = await vals(p, 'cutoff');
  await p.keyboard.press('Delete'); await p.waitForTimeout(60);
  ok(v[0] === 73 && (await vals(p, 'cutoff'))[0] === 64, 'the arrow keys turn it (+1, with Shift +8) and Delete puts it back');
  await p.keyboard.down('Shift'); await drag(p, g('cutoff'), 0, -50); await p.keyboard.up('Shift'); v = await vals(p, 'cutoff');
  ok(v[0] - 64 >= 6 && v[0] - 64 <= 8, 'Shift = fine: a fifth of the way (' + (v[0] - 64) + ')');
  await log(p); await p.mouse.move(box.x, box.y); await p.mouse.wheel(0, -100); await p.waitForTimeout(60);
  ok((await log(p)).length === 0, 'a wheel over a picture scrolls the page and moves nothing');

  console.log('# Compare, Undo everything, Ctrl+Z');
  const now0 = await vals(p, 'filterDepth'); await p.click('#mw-compare'); await p.waitForTimeout(120);
  const cmp = await p.evaluate(() => ({ on: document.getElementById('mw-compare').getAttribute('aria-pressed'), say: document.getElementById('mw-say').textContent }));
  ok((await vals(p, 'filterDepth'))[0] === 64 && cmp.on === 'true' && /before your changes/.test(cmp.say), 'Compare plays the sound before the changes, and says so');
  await log(p); await drag(p, g('cutoff'), 0, -40); const still = await log(p); ok(still.length === 0, 'and holds still meanwhile' + (still.length ? ': ' + still.slice(0, 3) : ''));
  await p.click('#mw-compare'); await p.waitForTimeout(120); ok(J(await vals(p, 'filterDepth')) === J(now0), 'a second press brings the changes back');
  await p.focus('#mw-undo'); await p.keyboard.press('Control+z'); await p.waitForTimeout(80); ok((await vals(p, 'cutoff'))[0] === 64, 'Ctrl+Z takes one step back');
  const u = await mid(p, '#mw-undo'); await p.mouse.move(u.x, u.y); await p.mouse.down(); await p.waitForTimeout(820); await p.mouse.up(); await p.waitForTimeout(150);
  ok(J([await vals(p, 'filterDepth'), await vals(p, 'low'), await vals(p, 'resonance')]) === J([[64, 64, 64], [64, 64, 64], [64, 64, 64]]) && await p.evaluate(() => !App.modx.undo), 'Undo held down takes everything back');

  console.log('# the note');
  const nb = await mid(p, '#mw-note'), wide = nb.w - 36;
  await drag(p, g('attack'), wide * 0.06, 0); v = await vals(p, 'attack'); ok(v[0] === v[2] && Math.abs(v[0] - 64 - 32) <= 2, 'start pulled right: a slower Attack (' + (v[0] - 64) + ')');
  await drag(p, g('release'), -wide * 0.05, 0); v = await vals(p, 'release'); ok(v[0] < 64 - 20 && v[0] === v[1], 'ring-out pulled left: a shorter Release (' + (v[0] - 64) + ')');
  const rv = await vals(p, 'reverb'); await drag(p, g('reverb'), wide * 0.03, 0); v = await vals(p, 'reverb'); ok(v.every((x, i) => x > rv[i]) && v[0] - rv[0] === v[1] - rv[1], 'distance pulled right: more Reverb on every Part (' + rv + ' to ' + v + ')');

  console.log('# one Part alone, and the Room');
  await p.evaluate(() => { App.modx.undoAll(); }); await p.waitForTimeout(500);
  const orb = n => '.mw-orb[data-part="' + n + '"]', whole0 = await p.evaluate(() => getComputedStyle(document.getElementById('mw')).getPropertyValue('--mw-c'));
  await p.click(orb(2)); await p.waitForTimeout(60);
  const one = await p.evaluate(() => ({ who: document.getElementById('mw-who').textContent, c: getComputedStyle(document.getElementById('mw')).getPropertyValue('--mw-c'), hint: document.getElementById('mw-hint').textContent, sel: document.querySelector('.mw-orb.sel').dataset.part }));
  ok(one.who === 'Soft Keys' && one.c !== whole0 && one.sel === '2' && /empty space/.test(one.hint), 'a touched Part is the one that is shaped, and the page takes its colour');
  await drag(p, g('cutoff'), 0, -60); ok(J(await vals(p, 'cutoff')) === '[64,109,64]', 'now only its Cutoff moves');
  await p.waitForTimeout(400); const v0 = [await val(p, 'volume', 2), await val(p, 'pan', 2)]; await drag(p, orb(2), 40, 50, { rest: 700 }); const v1 = [await val(p, 'volume', 2), await val(p, 'pan', 2)];
  ok(v1[0] > v0[0] && v1[1] > v0[1] && await val(p, 'volume', 1) === 90, 'dragged nearer and to the right: louder, more to the right (' + v0 + ' to ' + v1 + ')');
  const pos = await p.evaluate(() => { const o = document.querySelector('.mw-orb[data-part="2"]').getBoundingClientRect(), h = document.querySelector('.mw-halo[data-part="2"]').getBoundingClientRect(); return { x: h.left + h.width / 2, y: h.top + 1, orb: o.width }; });
  const r0 = await val(p, 'reverb', 2); await drag(p, pos, 0, -30); const r1 = await val(p, 'reverb', 2); ok(r1 - r0 >= 35 && r1 - r0 <= 48, 'its ring pulled out: more reverb (' + r0 + ' to ' + r1 + ')');
  await p.waitForTimeout(600); const o2 = await mid(p, orb(2)); await p.mouse.dblclick(o2.x, o2.y); await p.waitForTimeout(120);
  ok(await p.evaluate(() => __modx.val(0x310118)) === 1 && await text(p, orb(2)) === 'zz', 'a double tap puts a Part to sleep');
  await p.waitForTimeout(400); await p.mouse.dblclick(o2.x, o2.y); await p.waitForTimeout(120); ok(await p.evaluate(() => __modx.val(0x310118)) === 0, 'and wakes it');
  await p.evaluate(() => App.modx.put('volume', 2, 80)); await p.focus(orb(2)); const kv = await val(p, 'volume', 2); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(60); ok(await val(p, 'volume', 2) === kv + 1, 'the arrow keys move an orb');
  const rm = await mid(p, '#mw-room'); await p.mouse.click(rm.x - rm.w / 2 + 12, rm.y - rm.h / 2 + 12); await p.waitForTimeout(60); ok(await text(p, '#mw-who') === 'The whole sound', 'a tap on empty space: the whole sound again');

  console.log('# Pitch and the Super Knob');
  const tr = await mid(p, '#mw-ptrack');
  await drag(p, '#mw-pknob', 0, -tr.h / 4); ok(J(await vals(p, 'pitch')) === '[76,76,76]' && await text(p, '#mw-pknob') === '+12', 'Pitch goes in octaves, all Parts together');
  await p.waitForTimeout(400); await drag(p, '#mw-pknob', 0, -tr.h); ok(J(await vals(p, 'pitch')) === '[88,88,88]', 'and stops at two octaves');
  await p.waitForTimeout(400); await p.mouse.click(tr.x - 24, tr.y + tr.h / 4); await p.waitForTimeout(80); ok(J(await vals(p, 'pitch')) === '[52,52,52]', 'a tap on a rung jumps there');
  await p.waitForTimeout(400); await p.click('#mw-oct'); await drag(p, '#mw-pknob', 0, -tr.h / 48 * 5); v = await vals(p, 'pitch'); ok(v[0] === 57 && await text(p, '#mw-oct') === 'Half steps', 'or in half steps (' + (v[0] - 64) + ')');
  await p.click('#mw-oct'); await p.focus('#mw-pknob'); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(60); ok((await vals(p, 'pitch'))[0] === 69, 'an arrow key is one octave then');
  await log(p); await drag(p, '#mw-super', 0, -40); const sk = await p.evaluate(() => __modx.val(0x304B00)); l = await log(p);
  ok(sk === 96 && l.every(s => /^SUPER|^30 4B 00/.test(s)) && await text(p, '#mw-super b') === '96', 'the Super Knob: 40 px up = 32 more (' + sk + ')');
  await p.focus('#mw-super'); await p.keyboard.press('Delete'); await p.waitForTimeout(60); ok(await p.evaluate(() => __modx.val(0x304B00)) === 64, 'and back');

  console.log('# Scenes');
  await log(p); await p.click('.mw-scene[data-scene="3"]'); await p.waitForTimeout(60);
  ok((await log(p)).filter(s => /SCENE/.test(s)).join() === 'SCENE 3', 'a tap goes to a Scene, once'); await p.evaluate(() => __till(() => App.modx.fresh(), 6000));
  ok(await p.evaluate(() => document.querySelector('.mw-scene.here').dataset.scene) === '3', 'and its tile lights');
  await drag(p, g('cutoff'), 0, -30); await log(p); const s5 = await mid(p, '.mw-scene[data-scene="5"]'); await p.mouse.move(s5.x, s5.y); await p.mouse.down(); await p.waitForTimeout(300); const bar = await p.evaluate(() => document.querySelector('.mw-scene[data-scene="5"]').classList.contains('hold')); await p.waitForTimeout(700); await p.mouse.up(); await p.waitForTimeout(700); l = await log(p);
  ok(bar && l.length > 10 && !l.some(s => /^SCENE/.test(s)) && l.some(s => /^36 /.test(s)), 'held down it keeps the present shape in that Scene and does not go there (' + l.length + ' values)');
  ok(await p.evaluate(() => App.modx.sceneValue(5, 'cutoff') !== null && Math.round(App.modx.sceneValue(5, 'cutoff')) === Math.round(App.modx.value('cutoff', 0))), 'its tile now shows that shape');

  console.log('# the plain synth waves');
  await p.evaluate(() => __till(() => document.querySelectorAll('.mw-raw').length > 9, 9000)); const raws = await p.evaluate(() => Array.from(document.querySelectorAll('.mw-raw')).map(e => e.textContent));
  ok(raws.length === 11 && raws[0] === 'Original' && raws[5] === 'Saw' && raws[10] === 'Add', 'ten waves and “Add” (' + raws.join(' ') + ')');
  await log(p); await p.click('.mw-raw[data-raw="5"]'); await p.waitForTimeout(120); l = await log(p);
  ok(l.some(s => /^41 00 03=2125/.test(s)) && l.every(s => /^41 /.test(s)) && await text(p, '#mw-who') === 'Warm Pad', 'Saw goes into Part 1 as its wave, and Part 1 is the one that is shaped');
  ok(await p.evaluate(() => document.querySelector('.mw-raw.on').dataset.raw) === '5' && /Its new wave/.test(await text(p, '#mw-say')), 'the page draws the new wave before a note is played');
  await p.click('.mw-raw[data-raw="0"]'); await p.waitForTimeout(120); ok(await p.evaluate(() => __modx.val(0x410003)) !== 2125, 'Original brings the old one back');
  await p.click('.mw-chip[data-part="3"]'); ok(await p.evaluate(() => __till(() => /no wave to swap/.test(document.getElementById('mw-syn').textContent), 9000)) > 0, 'an FM Part says that it has none'); await p.evaluate(() => SLModxWave.pick(0));

  console.log('# the keys');
  await p.evaluate(() => document.getElementById('mw-keys').scrollIntoView({ block: 'end' })); await p.waitForTimeout(80);      // below the faders
  const key = n => p.evaluate(n => { const r = document.getElementById('mw-kbd').getBoundingClientRect(), P = SLModxPaint; return { x: r.left + (P.keyL(n) + P.keyR(n)) / 2 * r.width, y: r.top + (P.black(n) ? 0.25 : 0.8) * r.height }; }, n);
  await p.evaluate(o => { __by[o].length = 0; }, OUT); const k60 = await key(60); await p.mouse.move(k60.x, k60.y); await p.mouse.down(); await p.waitForTimeout(40);
  const notes = () => p.evaluate(o => __by[o].filter(b => (b[0] & 0xE0) === 0x80).map(b => (b[2] && (b[0] & 0xF0) === 0x90 ? '+' : '-') + b[1] + '@' + ((b[0] & 15) + 1)), OUT);
  let n1 = await notes(); const k62 = await key(62); await p.mouse.move(k62.x, k62.y); await p.mouse.up(); await p.waitForTimeout(40); let n2 = await notes();
  ok(J(n1) === J(['+60@1', '+60@2', '+60@3']) || J(n1) === J(['+60@1', '+60@2']), 'a key pressed with the mouse plays on every keyboard Part (' + n1 + ')');
  ok(n2.filter(s => s[0] === '+').length === n2.filter(s => s[0] === '-').length && n2.some(s => /^\+62/.test(s)), 'a slide plays the next key, and every note is let go (' + n2.join(' ') + ')');
  await log(p); const end = '.mw-bar[data-part="1"] .mw-end[data-end="toNote"]'; const step1 = await p.evaluate(() => document.getElementById('mw-kbd').clientWidth / 52 * 7 / 12);
  await drag(p, end, 6 * step1 + 1, 0); ok(await val(p, 'toNote', 1) === 60 && await text(p, '#mw-who') === 'Warm Pad', 'the end of a Part’s bar pulled: it plays six keys more (to ' + await val(p, 'toNote', 1) + ')');
  await p.waitForTimeout(400); await drag(p, end, 2000, 0); ok(await val(p, 'toNote', 1) === 127, 'at the end of the keyboard it means every key above too');
  await p.waitForTimeout(400); await drag(p, end, -3000, 0); ok(await val(p, 'toNote', 1) >= await val(p, 'fromNote', 1), 'an end never passes the other one');
  await p.focus(end); await p.keyboard.press('Delete'); await p.waitForTimeout(60); ok(await val(p, 'toNote', 1) === 54, 'Delete puts it back');
  await p.evaluate(() => { App.modx.undoAll(); SLModxWave.pick(0); });
  await p.waitForTimeout(500);
  const lum = await p.evaluate(async n => { const q = document.getElementById('mw-pill'), was = q.children[1].textContent, a = document.getElementById('mw-lumi').getBoundingClientRect().left; q.children[2].click(); await __wait(60); __by['MIDIOUT3 (U6MIDI Pro)'].length = 0; __in(n, [0x90, 60, 90]); await __wait(40); __in(n, [0x80, 60, 0]); await __wait(40); return { hid: q.hidden, was, is: q.children[1].textContent, moved: document.getElementById('mw-lumi').getBoundingClientRect().left - a, to: __by['MIDIOUT3 (U6MIDI Pro)'].filter(b => (b[0] & 0xF0) === 0x90 && b[2]).map(b => b[1]) }; }, LUMI);
  ok(!lum.hid && /C2 to B3/.test(lum.was) && /C3 to B4/.test(lum.is) && lum.moved > 100 && lum.to[0] === 72, 'the LUMI’s two octaves are shown on the keys; its arrow moves them, and its keys play there (' + lum.is + ')');
  await p.evaluate(() => { SLMidiHub.api.lumiShift(0); });
  const pl = await mid(p, '#mw-pill b'), wk = await p.evaluate(() => document.getElementById('mw-kbd').clientWidth / 52 * 7); await drag(p, pl, -wk * 1.1, 0); ok(await p.evaluate(() => SLMidiHub.api.lumiShift()) === -1, 'or it is dragged by its name'); await p.evaluate(() => { SLMidiHub.api.lumiShift(0); });
  ok(p.errs.length === 0, 'no errors on the page' + (p.errs.length ? ': ' + p.errs.slice(0, 3).join(' | ') : ''));
});
