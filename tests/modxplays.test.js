// WHAT IS PLAYED, ON THE MODX WAVE PAGE (3.3; js/modxwave.js "what is played now", "how loud it comes in"). On the
// made-up MODX of tests/fake-modx.js. Checks: the chord of the keys that are down, written in the app's key, and how
// hard the last one was struck, in the place of the hint; one key = its note as the MODX counts octaves; no name = the
// notes; the hint comes back; the Parts that sound light up in the Room and over the keys (range, mute, LUMI octave);
// the on-screen keys; how loud the MODX comes in, "Too loud", "No sound"; nothing of it is sent to the MODX; and the
// faders with their names are on the first screenful of a low window.
const K = require('./modxwave-kit'); const { ok, open, ready, log, J, OUT, LUMI } = K, IN = 'MIDIIN2 (U6MIDI Pro)';

K.run(async b => {
  // the page's own view of it. Parts of the made-up MODX: 1 up to F#2 (54), 2 from G2 (55), 3 from C4 (72)
  const see = p => p.evaluate(() => {
    const e = s => document.getElementById('mw-' + s), pl = e('played'), lv = e('level'), on = s => [...document.querySelectorAll(s + '.plays')].map(x => x.dataset.part).join('');
    return { chord: pl.hidden ? '' : pl.children[0].textContent, hard: pl.hidden ? '' : pl.children[2].textContent, bar: pl.children[1].style.getPropertyValue('--mw-p'), gone: pl.classList.contains('gone'), hint: !e('say').hidden,
      orbs: on('.mw-orb'), bars: on('.mw-bar'), level: lv.hidden ? null : [...lv.querySelectorAll('i')].map(x => +x.style.getPropertyValue('--mw-p')), sign: lv.hidden ? '' : lv.children[2].textContent, says: lv.getAttribute('aria-label') };
  });
  const keys = (p, port, list) => p.evaluate(a => a[1].forEach(x => __in(a[0], x[1] ? [0x90, x[0], x[1]] : [0x80, x[0], 0])), [port, list]);
  const C = { viewport: { width: 1380, height: 900 } };

  await Promise.all([(async () => {
    const p = await open(b, { context: C, seed: { 'fb.root': 2, 'fb.scale': 'dorian' } }); await ready(p); await p.waitForTimeout(200); await log(p); let a, c, d;
    a = await see(p); ok(a.hint && a.chord === '' && a.orbs === '' && a.bars === '', 'nothing is played: the hint stands there, no Part is lit');
    await keys(p, IN, [[50, 74], [57, 82], [65, 90], [72, 98]]); a = await see(p);
    ok(a.chord === 'Dm7' && a.hard === '98' && a.bar === '0.772' && !a.hint && !a.gone, 'D A F C held on the MODX: Dm7, and the last key was struck with 98 of 127: ' + J([a.chord, a.hard, a.bar]));
    ok(a.orbs === '123' && a.bars === '123', 'the three Parts that sound are lit in the Room and over the keys');
    await keys(p, IN, [[72, 0], [50, 0]]); a = await see(p); await p.waitForTimeout(220); c = await see(p); ok(a.orbs === '2' && c.chord === 'A F' && c.orbs === '2' && c.bars === '2', 'two keys let go: what is left are two notes without a chord name, and Part 2 alone: ' + J([c.chord, c.orbs]));
    await keys(p, IN, [[50, 74], [72, 98]]); await keys(p, IN, [[57, 0], [72, 0], [65, 0], [50, 0]]); c = await see(p); await p.waitForTimeout(1700); d = await see(p);
    ok(c.gone && c.chord === 'Dm7' && c.orbs === '' && c.bars === '' && d.chord === '' && d.hint, 'all fingers off, one after the other: no Part is lit, the chord keeps its name for a moment (not that of the last finger), then the hint is back: ' + J([c, d]));
    // one key, in the key's own spelling; the same key twice (a MODX sends it once per Part) is one key
    a = []; for (const k of [[3, 'major'], [2, 'dorian'], [11, 'major']]) { await p.evaluate(k => { App.store.set('fb.root', k[0]); App.store.set('fb.scale', k[1]); }, k); await keys(p, IN, [[63, 60], [63, 60]]); a.push((await see(p)).chord); await keys(p, IN, [[63, 0]]); a.push((await see(p)).gone); await keys(p, IN, [[63, 0]]); a.push((await see(p)).gone); }
    ok(J(a) === J(['Eb3', false, true, 'D#3', false, true, 'D#3', false, true]), 'one key: the note as the MODX counts octaves (C3 = middle C), flats or sharps as the app’s key writes them; played by two Parts it is still one key: ' + J(a));
    await keys(p, IN, [[60, 50], [61, 50], [62, 50]]); a = await see(p); await keys(p, IN, [[60, 0], [61, 0], [62, 0]]); ok(a.chord === 'C C# D', 'three notes that are no chord: their names: ' + a.chord);
    // a Part that is muted or that the keys do not play does not light
    await p.evaluate(() => { __modx.do(__modx.turn(0x310000 | 1 << 8 | 24, 1)); return __wait(120); }); await keys(p, IN, [[76, 100]]); a = await see(p); await keys(p, IN, [[76, 0]]);
    await p.evaluate(() => { __modx.do(__modx.turn(0x310000 | 1 << 8 | 24, 0)); return __wait(120); }); await keys(p, IN, [[76, 100]]); c = await see(p); await keys(p, IN, [[76, 0]]);
    ok(a.orbs === '3' && a.bars === '3' && c.orbs === '23', 'a Part that is asleep does not light: ' + J([a.orbs, c.orbs]));
    // the LUMI, moved an octave down on the MODX: what it plays there
    await keys(p, LUMI, [[60, 64]]); a = await see(p); await keys(p, LUMI, [[60, 0]]); await p.evaluate(() => SLMidiHub.api.lumiShift(-1)); await keys(p, LUMI, [[60, 64]]); c = await see(p); await keys(p, LUMI, [[60, 0]]); await p.evaluate(() => SLMidiHub.api.lumiShift(0));
    ok(a.chord === 'C3' && a.orbs === '2' && c.chord === 'C2' && c.orbs === '1', 'the LUMI: the note it plays on the MODX, also moved by an octave: ' + J([a.chord, a.orbs, c.chord, c.orbs]));
    ok((await log(p)).every(x => /^31 01 18=/.test(x)), 'nothing of it changed a thing on the MODX');
    // a tap on a key of the page
    const k = await p.evaluate(() => { const r = document.querySelector('#mw-kbd').getBoundingClientRect(); document.querySelector('#mw-kbd').scrollIntoView({ block: 'center' }); const q = document.querySelector('#mw-kbd').getBoundingClientRect(); return { x: q.left + SLModxPaint.keyL(60) * q.width + 3, y: q.bottom - 5, w: r.width }; });
    await p.mouse.move(k.x, k.y); await p.mouse.down(); await p.waitForTimeout(60); a = await see(p); await p.mouse.up(); await p.waitForTimeout(40); c = await see(p);
    ok(a.chord === 'C3' && a.hard === '90' && a.bars === '2' && c.bars === '', 'a key pressed on the page shows itself the same way: ' + J([a.chord, a.hard, a.bars]));
    // away with a key down, and back: nothing is left over
    await keys(p, IN, [[60, 100]]); a = await p.evaluate(async () => { App.switchTo('quiz'); await __wait(60); App.switchTo('modxwave'); await __wait(200); return document.querySelectorAll('.plays').length + ':' + document.getElementById('mw-played').hidden; });
    ok(a === '0:true', 'left with a key down and came back: nothing is lit any more: ' + a); ok(!p.errs.length, 'no page error ' + p.errs.join(' | ')); await p.context().close();
  })(), (async () => {
    // how loud it comes in. The sound is handed to the page (SLModxWave.hear), as its listener does it 30 times a second
    const p = await open(b, { context: C }); await ready(p); await p.waitForTimeout(200); let a, c, d;
    a = await see(p); ok(a.level === null, 'without the MODX’s own sound there is no level to see');
    const play = (l, r, n) => p.evaluate(async q => { const N = 4096, L = new Float32Array(N), R = new Float32Array(N); for (let i = 0; i < N; i++) { const s = Math.sin(2 * Math.PI * i / 128); L[i] = s * q[0]; R[i] = s * q[1]; } for (let i = 0; i < q[2]; i++) { SLModxWave.hear(L, R, 44100, 1470); await __wait(20); } }, [l, r, n]);
    await play(0.5, 0.1, 6); a = await see(p);
    ok(Math.abs(a.level[0] - 0.9) < 0.01 && Math.abs(a.level[1] - 0.667) < 0.01 && a.sign === '' && a.says === 'How loud the MODX comes in', 'left at -6 dB and right at -20 dB of 60: ' + J(a.level));
    await play(0, 0, 24); c = await see(p); ok(c.level[0] < 0.55 && c.level[0] >= 0, 'let go: the bars fall: ' + J(c.level)); await play(0, 0, 50); c = await see(p); ok(c.level.join() === '0,0', 'down to nothing');
    await play(1, 0.6, 3); const t0 = await p.evaluate(() => performance.now()), since = () => p.evaluate(t => performance.now() - t, t0);
    a = await see(p); ok(a.sign === 'Too loud' && a.says === 'Too loud', 'a sound that clips: “Too loud” over the bars');
    // by the clock, not by a number of pieces: a slow machine takes longer for each
    while (await since() < 1000) await play(0.3, 0.3, 2); c = await see(p); const at = await since(); await p.waitForTimeout(Math.max(0, 2100 - at)); await play(0.3, 0.3, 4); d = await see(p);
    ok((c.sign === 'Too loud' || at > 1950) && d.sign === '' && d.level[0] > 0.7, 'it stays for two seconds, then the bars are back (looked after ' + Math.round(at) + ' ms)');
    await play(0, 0, 40); await p.evaluate(() => __wait(1500)); await keys(p, IN, [[60, 100]]); await p.evaluate(() => __wait(1600)); a = await see(p); await play(0.2, 0.2, 2); c = await see(p); await keys(p, IN, [[60, 0]]);
    ok(a.sign === 'No sound' && c.sign === '', 'a key held for a second and a half and nothing comes in: “No sound”; the first sound takes it away');
    await p.evaluate(() => SLMidiHub.api.wheel('expr', 0)); await play(0, 0, 40); await p.evaluate(() => __wait(1500)); await keys(p, IN, [[60, 100]]); await p.evaluate(() => __wait(1600)); a = await see(p); c = await p.evaluate(() => document.getElementById('mw-level').title); await play(0.2, 0.2, 2); await keys(p, IN, [[60, 0]]); await p.evaluate(() => SLMidiHub.api.wheelsHome());
    ok(a.sign === 'No sound' && /Expression/.test(c), 'silent because the Expression wheel is all the way down: it says that: ' + c);
    await p.evaluate(() => document.getElementById('mw-freeze').click()); await play(0.2, 0.2, 2); await p.evaluate(() => document.getElementById('mw-freeze').click()); ok(!p.errs.length, 'no page error ' + p.errs.join(' | ')); await p.context().close();
  })(), (async () => {
    // a low window: the faders and their names are on the first screenful, and nothing of the stage runs over
    const p = await open(b, { context: { viewport: { width: 1380, height: 900 }, reducedMotion: 'reduce' } }); await ready(p); await p.waitForTimeout(400); const l = [];
    for (const s of [[1920, 1000], [1536, 864], [1380, 900], [1364, 861], [1364, 880], [1364, 830], [1536, 790], [1364, 785], [1180, 820]]) {
      await p.setViewportSize({ width: s[0], height: s[1] }); await p.waitForTimeout(120);
      l.push(await p.evaluate(s => {
        const R = q => document.querySelector(q).getBoundingClientRect(), st = R('#mw-stage'), low = n => n.getBoundingClientRect().bottom, kids = [...document.querySelectorAll('#mw-stage > *, .mw-left > *, .mw-pics > :not([hidden])')];
        return { s: s.join('x'), names: Math.round(innerHeight - Math.max(...[...document.querySelectorAll('.mw-fader')].filter(x => x.getClientRects().length).map(x => low(x.lastChild)))), over: Math.round(Math.max(...kids.map(low)) - st.bottom + 14), wave: Math.round(R('#mw-wave').height), rail: Math.round(R('.mw-slide .mw-ftrack').height), wide: document.documentElement.scrollWidth - innerWidth };
      }, s));
    }
    ok(l.every(x => x.names >= 4 && x.wide <= 0), 'from 785 px on the faders’ names are in sight without scrolling: ' + J(l.map(x => x.s + ':' + x.names)));
    ok(l.every(x => x.over <= 1 && x.wave >= 110 && x.rail >= 96), 'and the stage still holds all it has: ' + J(l.map(x => [x.over, x.wave, x.rail].join('/')))); ok(!p.errs.length, 'no page error ' + p.errs.join(' | ')); await p.context().close();
  })()]);
});
