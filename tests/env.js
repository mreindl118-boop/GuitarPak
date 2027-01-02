// shared test settings: SL_URL (served app), CHROMIUM (browser binary), AAPT
// (build-tools aapt, optional — enables the APK checks in update.test.js)
const path = require('path'), fs = require('fs');
const ch = process.env.CHROMIUM || '/opt/pw-browsers/chromium';
// A REAL MODX ANSWERS "WHO ARE YOU?" (3.0, js/rig.js): soundLAB asks the plain MIDI outputs
// for the synth's name (the Universal Identity Request, F0 7E 00 06 01 F7 and
// F0 7E 7F 06 01 F7, about half a second after MIDI is connected) and trusts a port with
// the LUMI's keys only while it answers. THE STAND-IN ANSWERS ONLY THE FIRST FORM, because
// the real one does (measured on the owner's MODX8+, 2026-12-31): 3.0.0 asked the second
// form alone, these stand-ins answered it, every suite passed, and on the real rig the
// synth was never found. A stand-in must never be kinder than the instrument.
// The suites' stand-in ports were written before that: they only record what they
// are sent, and the suites count those bytes. So every browser context made through
// Playwright here gets this first init script:
//   - an output NAMED MODX or MONTAGE answers the question as a MODX8+ on the input of the
//     same name, like the instrument does (`noIdentity: true` on the output = it stays
//     silent, a MODX that is switched off);
//   - the question itself (both forms) is not handed to any stand-in's own recorder, and
//     neither are the questions about ONE setting (F0 43 30 7F 1C 07 a a a F7: since 3.3
//     soundLAB asks what the MODX's keys play as soon as a LUMI is there). They change
//     nothing on the synth, and the suites count what does.
// A suite that tests the questions (rig, modxwave, every one on tests/fake-modx.js) sets
// window.__rawIdentity = true in its own init script: then nothing is answered or hidden
// here and its own ports do the talking.
// What the app shows of the question (the Hub's Monitor row, 'midi:out') is the app's own:
// a suite that reads those waits for `App.rig.settled()` first.
// soundLAB's CLOCK (3.0, js/clock.js) is the same kind of thing: its tempo goes to the
// synth and to a Helix's own port as MIDI clock by itself, 24 ticks a beat, each byte with
// its own time (the second argument of send; nothing else in the app sends with a time).
// The stand-ins count what they are sent, so a TIMED realtime byte is not handed to them.
// Suite clock sets window.__rawClock = true and reads every tick.
function modxAnswers() {
  var inner = navigator.requestMIDIAccess ? navigator.requestMIDIAccess.bind(navigator) : undefined;
  var REPLY = [0xF0, 0x7E, 0x00, 0x06, 0x02, 0x43, 0x00, 0x41, 0x6A, 0x06, 0x00, 0x00, 0x00, 0x7F, 0xF7];
  function teach(access) {
    function wrap(out) {
      if (!out || out.__answers || typeof out.send !== 'function') return;
      out.__answers = true;
      var send = out.send;
      out.send = function (b) {
        if (!window.__rawClock && b && b.length === 1 && b[0] >= 0xF8 && arguments.length > 1 && arguments[1] > 0) return undefined;
        if (!window.__rawIdentity && b && b.length === 6 && b[0] === 0xF0 && b[1] === 0x7E && b[3] === 0x06 && b[4] === 0x01) {
          var inp = null;
          if (b[2] === 0x00 && !out.noIdentity && /modx|montage/i.test(out.name || '')) access.inputs.forEach(function (i) { if (!inp && i.name === out.name) inp = i; });
          if (inp) setTimeout(function () { if (inp.onmidimessage) inp.onmidimessage({ data: new Uint8Array(REPLY) }); }, 1);
          return undefined;
        }
        if (!window.__rawIdentity && b && b.length === 10 && b[0] === 0xF0 && b[1] === 0x43 && (b[2] & 0xF0) === 0x30 && b[4] === 0x1C) return undefined;
        return send.apply(this, arguments);
      };
    }
    if (access && access.outputs && typeof access.outputs.forEach === 'function') {
      access.outputs.forEach(wrap);
      if (access.outputs instanceof Map && !access.outputs.__answers) {      // a port a suite plugs in later
        var set = access.outputs.set;
        access.outputs.__answers = true;
        access.outputs.set = function (k, v) { wrap(v); return set.call(this, k, v); };
      }
    }
    return access;
  }
  function wrapped() { return Promise.resolve(inner.apply(navigator, arguments)).then(teach); }
  try {
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      configurable: true,
      get: function () { return inner ? wrapped : undefined; },
      set: function (fn) { inner = fn; }
    });
  } catch (e) { /* a browser that will not have it: the suites' own fakes still work */ }
}
try {
  const { chromium } = require('playwright');
  if (!chromium.__slPatched) {
    chromium.__slPatched = true;
    const launch = chromium.launch.bind(chromium);
    chromium.launch = async function (opts) {
      const browser = await launch(opts);
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async function (o) {
        const c = await newContext(o);
        await c.addInitScript(modxAnswers);
        return c;
      };
      browser.newPage = async function (o) { const c = await browser.newContext(o); return c.newPage(); };
      return browser;
    };
  }
} catch (e) { /* the pure Node suites run without Playwright */ }

module.exports = {
  ROOT: path.resolve(__dirname, '..'),
  URL: process.env.SL_URL || 'http://127.0.0.1:4573/index.html',
  // 3.0: the Gear pages (MODX Wave, Live sets, Helix, Beat Pad, MIDI) are pages of the one app
  // again. gear.html (2.7.0-2.8.x: soundLAB Gear, a second page) only forwards to index.html,
  // opened on the Gear tab (MODX Wave, or the Gear page an old window was left on, store
  // app.lastTab.gear): the suites that test those pages start there, like an old link does
  GEAR_URL: (process.env.SL_URL || 'http://127.0.0.1:4573/index.html').replace(/index\.html(\?.*)?$/, 'gear.html$1'),
  CHROMIUM: fs.existsSync(ch) ? ch : undefined,
  AAPT: process.env.AAPT || ''
};
