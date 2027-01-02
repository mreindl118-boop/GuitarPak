// THE LUMI SHOWS WHICH PART EACH KEY PLAYS (js/lumi-zones.js) on a stand-in MODX (tests/fake-modx.js: Warm Pad up to
// F#3 = MIDI 54, Soft Keys from G3 = 55, Glass Bells from C5 = 72) and a LUMI whose every byte is recorded (the note
// path; the painter: suite lumi-painter). Checks: a sound whose Parts lie side by side, a Part muted or moved on the
// MODX, one Part everywhere = the normal lights, the LUMI's own octaves and the "Move the LUMI" shift, a key split of
// the MIDI page wins, a split of another keyboard does not count, only on the three pages about the synth, only while
// the LUMI plays the synth and LUMI Display is on, and only ever the LUMI gets lights.
const { chromium } = require('playwright');
const path = require('path');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  await ctx.addInitScript({ path: path.join(__dirname, 'fake-modx.js') });
  await ctx.addInitScript(() => {
    const put = (k, v) => { if (localStorage.getItem('guitarlab.' + k) === null) localStorage.setItem('guitarlab.' + k, JSON.stringify(v)); };
    ['help.seen', 'help.done', 'qz.landed', 'midi.wanted', 'mw.landed'].forEach(k => put(k, true));
    put('lights.painter', false); put('rig.keys', 'synth'); put('app.lastTab.gear', 'midihub'); put('fb.root', 0); put('fb.scale', 'major'); put('help.level', 4);
    FakeModx.plug(FakeModx.create({}), { ports: ['MODX-1', 'LUMI Keys BLOCK'], out: 'MODX-1', in: 'MODX-1', lag: 1 });
    // what the LUMI's 24 keys show now, as the Part whose colour it is (0 = dark, ? = another colour)
    window.__lit = () => { const l = {}; (__by['LUMI Keys BLOCK'] || []).forEach(b => { if (b[0] === 0x90 && b[2]) l[b[1]] = b[2]; else if (b[0] === 0x80 || b[0] === 0x90) delete l[b[1]]; }); return l; };
    window.__keys = () => {
      const l = __lit(), r = App.midi.range(), v = ['#4d7dff', '#ff9a3c', '#34d0e0'].map(c => SLNotePalette.nearest(c)); let s = '';
      for (let n = r.lo; n <= r.hi; n++) s += !l[n] ? '.' : v.indexOf(l[n]) < 0 ? '?' : v.indexOf(l[n]) + 1; return s;
    };
    // the normal lights: every key of C major in its own colour
    window.__normal = () => { const l = __lit(), r = App.midi.range(); for (let n = r.lo; n <= r.hi; n++) { const on = [0, 2, 4, 5, 7, 9, 11].includes(n % 12); if (on ? l[n] !== SLNotePalette.nearest(App.colors.forPitch(n)) : !!l[n]) return false; } return SLLumiZones.lit === null; };
    window.__is = want => __till(() => __keys() === want, 4000); window.__plain = () => __till(() => __normal(), 4000);
    window.__tap = n => { __in('LUMI Keys BLOCK', [0x90, n, 90]); __in('LUMI Keys BLOCK', [0x80, n, 0]); };
  });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.GEAR_URL);
  await page.waitForFunction(() => window.App && App.midi && App.midi.ready && App.active === 'midihub' && App.rig.keysToSynth());
  const P = (part, n) => String(part).repeat(n);

  console.log('# a sound whose Parts lie side by side');
  let r = await page.evaluate(async P12 => {
    const o = { hub: await __is(P12), map: SLLumiZones.map() }, go = async (id, fn) => { App.switchTo(id); return fn(); };
    o.wave = await go('modxwave', () => __is(P12)); o.neck = await go('fretboard', __plain); o.live = await go('liveset', () => __is(P12)); o.keysPage = await go('piano', __plain); o.back = await go('midihub', () => __is(P12));
    return o;
  }, P(1, 7) + P(2, 17));
  ok(r.hub && r.map[54] === 1 && r.map[55] === 2, 'C3 to F#3 in Part 1’s colour, from G3 in Part 2’s, as the MODX says it (after ' + r.hub + ' ms)');
  ok(r.wave && r.live && r.back, 'the same on the MODX Wave page, the Live sets and the MIDI page');
  ok(r.neck && r.keysPage, 'on the Fretboard and the Piano page: the normal lights');

  console.log('# it follows the MODX and the LUMI');
  r = await page.evaluate(async ([low, moved, high]) => {
    const o = {}, K = (p, off) => 0x310000 | (p - 1) << 8 | off;
    __modx.do(__modx.turn(K(2, 30), 60)); o.moved = await __is(moved);                                    // Part 2 starts at C4 now: nothing plays G3 to B3
    __modx.do(__modx.turn(K(1, 24), 1)); o.muted = await __plain();                                       // Part 1 muted: one Part is left
    __modx.do(__modx.turn(K(1, 24), 0)); __modx.do(__modx.turn(K(2, 30), 55)); o.back = await __is(low);
    SLMidiHub.api.lumiShift(-1); o.shift = await __is(high); o.at = SLLumiZones.map(); SLMidiHub.api.lumiShift(0); o.unshift = await __is(low);
    __tap(84); o.range = App.midi.range().lo; o.up = await __plain(); __tap(50); o.range2 = App.midi.range().lo; o.down = await __is(low);
    return o;
  }, [P(1, 7) + P(2, 17), P(1, 7) + P('.', 5) + P(2, 12), P(1, 19) + P(2, 5)]);
  ok(r.moved, 'a key range changed on the MODX: the keys nothing plays go dark (after ' + r.moved + ' ms)');
  ok(r.muted && r.back, 'a Part muted there leaves one Part on every key: the normal lights; unmuted, the colours are back');
  ok(r.shift && r.at[66] === 1 && r.at[67] === 2 && r.unshift, 'the LUMI moved an octave down on the MODX: each key shows what it plays there');
  ok(r.range > 60 && r.up && r.range2 === 48 && r.down, 'its own octave buttons: from C5 up Soft Keys is the first Part of every key = the normal lights (' + [r.range, r.range2] + ')');

  console.log('# a key split of the MIDI page');
  r = await page.evaluate(async ([split, low, three]) => {
    const o = {}, set = s => SLMidiHub.split.set(s);
    set({ at: 60, parts: [2], port: 'LUMI', on: true }); o.split = await __is(split);
    set({ at: 52, at2: 60, parts: [3, 2], port: 'LUMI', on: true }); o.three = await __is(three);
    set({ at: 60, parts: [2], port: 'MODX', on: true }); o.other = await __is(low);
    set(null); o.off = await __is(low);
    return o;
  }, [P(2, 12) + P(1, 12), P(1, 7) + P(2, 17), P(3, 4) + P(2, 8) + P(1, 12)]);
  ok(r.split && r.three, 'below C4 Part 2, above it Part 1, whatever the sound’s own ranges are; three zones too');
  ok(r.other && r.off, 'a split of another keyboard, or none: the sound’s own ranges again');

  console.log('# only while the LUMI plays the synth, only to the LUMI');
  r = await page.evaluate(async low => {
    const o = {}; App.rig.keys('app'); o.app = await __plain(); App.rig.keys('both'); o.both = await __is(low); App.rig.keys('synth');
    App.midi.setDisplayEnabled(false); await __wait(200); o.dark = Object.keys(__lit()).length; App.midi.setDisplayEnabled(true); o.again = await __is(low);
    o.synth = (__by['MODX-1'] || []).filter(b => (b[0] & 0xF0) === 0x90 && b[2]).map(b => b[1]);
    return o;
  }, P(1, 7) + P(2, 17));
  ok(r.app && r.both, 'the LUMI plays soundLAB: the normal lights; Both or Synth: the Parts');
  ok(r.dark === 0 && r.again, 'LUMI Display off = no lights at all, on = the Parts again');
  ok([...new Set(r.synth)].sort().join() === '50,84', 'the MODX got the two keys that were played and never a light: ' + J(r.synth));
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await browser.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL (crash)', e); process.exit(1); });
