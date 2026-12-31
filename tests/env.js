// shared test settings: SL_URL (served app), CHROMIUM (browser binary), AAPT
// (build-tools aapt, optional — enables the APK checks in update.test.js)
const path = require('path'), fs = require('fs');
const ch = process.env.CHROMIUM || '/opt/pw-browsers/chromium';
module.exports = {
  ROOT: path.resolve(__dirname, '..'),
  URL: process.env.SL_URL || 'http://127.0.0.1:4573/index.html',
  // 3.0: the Gear pages (Synth, Helix, Beat Pad) are pages of the one app again. gear.html
  // (2.7.0-2.8.x: soundLAB Gear, a second page) only forwards to index.html, opened on the
  // Gear tab (the Synth page, or the Gear page an old window was left on): the suites that
  // test those pages start there, like an old link or shortcut does
  GEAR_URL: (process.env.SL_URL || 'http://127.0.0.1:4573/index.html').replace(/index\.html(\?.*)?$/, 'gear.html$1'),
  CHROMIUM: fs.existsSync(ch) ? ch : undefined,
  AAPT: process.env.AAPT || ''
};
