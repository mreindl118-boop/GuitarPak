// shared test settings: SL_URL (served app), CHROMIUM (browser binary), AAPT
// (build-tools aapt, optional — enables the APK checks in update.test.js)
const path = require('path'), fs = require('fs');
const ch = process.env.CHROMIUM || '/opt/pw-browsers/chromium';
module.exports = {
  ROOT: path.resolve(__dirname, '..'),
  URL: process.env.SL_URL || 'http://127.0.0.1:4573/index.html',
  // 2.7.0: soundLAB Gear (the Synth tab + Helix) is its own page next to it
  GEAR_URL: (process.env.SL_URL || 'http://127.0.0.1:4573/index.html').replace(/index\.html(\?.*)?$/, 'gear.html$1'),
  CHROMIUM: fs.existsSync(ch) ? ch : undefined,
  AAPT: process.env.AAPT || ''
};
