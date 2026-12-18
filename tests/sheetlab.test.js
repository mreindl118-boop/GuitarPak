// SHEET MUSIC in "Open a score" (js/sheetlab.js + js/songs.js, 2.6): a PNG / PDF of printed music ->
// MIDI on the device, then the same routes as a MIDI file, and My library (sg.lib) keeps it.
// Headless Chromium against the served app. jsDelivr (opencv.js, onnxruntime-web, pdf.js) is routed to
// local npm packages on NODE_PATH (or SL_PKG_DIRS); every other outside host is refused; the models
// come from the repo's models/omr. Without those packages the suite prints SKIP and passes.
//   consent   nothing of the reader is fetched before Download; the button names the size
//   read      tests/fixtures/omr/sheetlab-menuetto.png: 4 bars, 23 notes (= the Node engine's result,
//             tests/fixtures/omr/sheetlab-menuetto.json); .mid parses with 23 notes; .musicxml
//   library   Keep in my library -> a score entry with an id; after a reload its chip opens it again
//             and Open as tab works; the merge of Charts on GitHub carries sg.lib by id
//   pdf       sheetlab-menuetto.pdf (cover page + the music): no second download, 23 notes
//   stop      Stop mid-read says Stopped; the next read works
//   phone     360 px: the card does not scroll sideways
'use strict';
const fs = require('fs');
const path = require('path');
const env = require('./env');
const FIX = path.join(env.ROOT, 'tests', 'fixtures', 'omr');
const REF = JSON.parse(fs.readFileSync(path.join(FIX, 'sheetlab-menuetto.json'), 'utf8'));

let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } return !!c; }
function pkgDir(name, version) {
  const dirs = [].concat((process.env.SL_PKG_DIRS || '').split(path.delimiter), (process.env.NODE_PATH || '').split(path.delimiter)).filter(Boolean);
  for (const d of dirs) {
    const p = path.join(d, name);
    try { const pj = JSON.parse(fs.readFileSync(path.join(p, 'package.json'), 'utf8')); if (!version || pj.version === version) return p; } catch (e) { /* next */ }
  }
  return null;
}
function smfNotes(b) { // note-ons in a Standard MIDI File (throws if malformed)
  if (b.toString('ascii', 0, 4) !== 'MThd') throw new Error('no MThd');
  let p = 8 + b.readUInt32BE(4), notes = 0;
  const ntrks = b.readUInt16BE(10);
  for (let t = 0; t < ntrks; t++) {
    if (b.toString('ascii', p, p + 4) !== 'MTrk') throw new Error('no MTrk');
    const end = p + 8 + b.readUInt32BE(p + 4);
    let i = p + 8, st = 0;
    const vlq = () => { let v = 0, c; do { c = b[i++]; v = (v << 7) | (c & 127); } while (c & 128); return v; };
    while (i < end) {
      vlq();
      let s = b[i]; if (s & 0x80) { i++; st = s; } else s = st;
      if (s === 0xff) { i++; const len = vlq(); i += len; } else if (s === 0xf0 || s === 0xf7) { i += vlq(); }
      else { const hi = s & 0xf0; if (hi === 0x90 && b[i + 1] > 0) notes++; i += hi === 0xc0 || hi === 0xd0 ? 1 : 2; }
    }
    p = end;
  }
  return notes;
}

(async () => {
  // the merge (pure): sg.lib travels by id like the Keys charts
  const S = require('../js/chartsync.js');
  const a = { id: 'sg-a', name: 'A', kind: 'score', mid: 'TVRoZA==' }, b2 = { id: 'sg-b', name: 'B', steps: [], bars: 1 };
  const m1 = S.merge({ songs: [a] }, { songs: [b2] }, {});
  ok(m1.songs.length === 2 && m1.songs[0].id === 'sg-a' && m1.songs[1].id === 'sg-b', 'Charts on GitHub merges My library from both sides');
  const m2 = S.merge({ songs: [b2] }, { songs: [a, b2] }, S.prints({ songs: [a, b2] }));
  ok(m2.songs.length === 1 && m2.songs[0].id === 'sg-b', 'an entry deleted on this device stays deleted');

  const need = [['onnxruntime-web', '1.31.1'], ['@techstark/opencv-js', '5.0.0-release.1'], ['pdfjs-dist', '4.10.38']];
  const missing = need.filter(([n, v]) => !pkgDir(n, v));
  if (missing.length) {
    console.log('  SKIP the browser part: npm i onnxruntime-web@1.31.1 @techstark/opencv-js@5.0.0-release.1 pdfjs-dist@4.10.38 (on NODE_PATH)');
    console.log(fails ? 'FAILED' : 'OK'); process.exit(fails ? 1 : 0);
  }

  const { chromium } = require('playwright');
  const origin = new URL(env.URL).origin;
  const reqs = [], strays = [], pkgs = {};
  const browser = await chromium.launch({ executablePath: env.CHROMIUM });
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.route((url) => url.origin !== origin, async (route) => {
    const u = route.request().url();
    const m = /^https:\/\/cdn\.jsdelivr\.net\/npm\/((?:@[^/]+\/)?[^@/]+)@([^/]+)\/(.+)$/.exec(u);
    if (!m) { if (!/version\.json|api\.github\.com/.test(u)) strays.push(u); return route.abort(); }
    reqs.push(u);
    const key = m[1] + '@' + m[2];
    if (!(key in pkgs)) pkgs[key] = pkgDir(m[1], m[2]);
    const file = pkgs[key] && path.join(pkgs[key], m[3]);
    if (!file || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'not here' });
    const type = /\.wasm$/.test(file) ? 'application/wasm' : /\.m?js$/.test(file) ? 'text/javascript' : 'application/octet-stream';
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': type }, body: fs.readFileSync(file) });
  });
  await ctx.route((url) => url.origin === origin && /\/models\/omr\//.test(url.pathname), (route) => { reqs.push(route.request().url()); return route.continue(); });
  await ctx.addInitScript(() => {
    ['help.seen', 'help.done', 'qz.landed'].forEach((k) => localStorage.setItem('guitarlab.' + k, 'true'));
    localStorage.setItem('guitarlab.met.bpm', '96');
    window.SL_OMR_POOL = 1;
  });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const until = async (fn, ms, what) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await page.waitForTimeout(250); } ok(false, 'timed out: ' + what); return false; };
  const msg = () => page.$eval('#sg-openmsg', (e) => e.textContent);
  const shown = (id) => page.$eval('#' + id, (e) => !e.hidden && !e.closest('[hidden]'));

  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.sheetLab && document.getElementById('sg-openfile'));
  await page.evaluate(() => App.switchTo('songs'));
  ok(reqs.length === 0, 'nothing of the reader is fetched at start or on the Songs page');
  ok(await page.$eval('#sg-openfile', (e) => /\.pdf/.test(e.accept) && /image\/\*/.test(e.accept) && e.multiple), 'Choose a file takes PDFs and pictures (several pictures = pages)');

  // consent
  await page.setInputFiles('#sg-openfile', path.join(FIX, 'sheetlab-menuetto.png'));
  await until(async () => shown('sg-scanget'), 15000, 'the Download button');
  const label = await page.$eval('#sg-scanget', (e) => e.textContent);
  ok(/Download the reader \(\d+ MB, once\)/.test(label) && /one-time download/.test(await msg()), 'the first sheet music asks first: ' + label);
  ok(!reqs.some((u) => /jsdelivr|models\/omr\/.*part/.test(u)), 'no model or runtime file before Download');

  // read
  const t0 = Date.now();
  await page.click('#sg-scanget');
  await until(async () => shown('sg-scanstop'), 5000, 'Stop while downloading');
  await until(async () => shown('sg-opendest'), 600000, 'the read result');
  const said = await msg();
  ok(new RegExp(REF.summary.totalMeasures + ' bars, ' + REF.summary.totalNotes + ' notes').test(said), 'the menuetto reads like the Node engine (' + ((Date.now() - t0) / 1000).toFixed(0) + ' s): ' + said);
  ok(await shown('sg-openmid') && await shown('sg-openxml') && await shown('sg-opensynth') && await shown('sg-openpractice') && await shown('sg-opentab'), 'the same three routes, plus .mid and .musicxml');
  ok(!(await shown('sg-scanrow')), 'the progress row is gone');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#sg-openmid')]);
  const midBuf = fs.readFileSync(await dl.path());
  let n = -1; try { n = smfNotes(midBuf); } catch (e) { /* bad */ }
  ok(n === REF.summary.totalNotes && /\.mid$/.test(dl.suggestedFilename()), 'the .mid parses with ' + n + ' notes: ' + dl.suggestedFilename());
  const [dx] = await Promise.all([page.waitForEvent('download'), page.click('#sg-openxml')]);
  ok(/<score-partwise/.test(fs.readFileSync(await dx.path(), 'utf8')) && /\.musicxml$/.test(dx.suggestedFilename()), 'the .musicxml is a score: ' + dx.suggestedFilename());

  // library
  await page.click('#sg-openkeep');
  const lib = await page.evaluate(() => App.store.get('sg.lib', []));
  ok(lib.length === 1 && lib[0].kind === 'score' && lib[0].from === 'sheet' && /^sg-/.test(lib[0].id) && lib[0].mid.length > 20, 'Keep in my library saves the score with an id');
  ok(/sheet music/.test(await page.$eval('#sg-lib', (e) => e.textContent)), 'My library lists it as sheet music');
  await page.click('#sg-openkeep');
  ok(/Already in My library/.test(await msg()) && (await page.evaluate(() => App.store.get('sg.lib', []).length)) === 1, 'a second tap does not save it twice');
  await page.reload();
  await page.waitForFunction(() => window.App && App.sheetLab && document.getElementById('sg-lib'));
  await page.evaluate(() => App.switchTo('songs'));
  await page.click('#sg-lib [data-sgload="0"]');
  ok(/from My library/.test(await msg()) && await shown('sg-opendest') && !(await shown('sg-openmid')), 'after a reload its chip opens it in Open a score again');
  await page.click('#sg-opentab');
  const song = await page.evaluate(() => { const c = App.songs.current; return c ? { name: c.name, steps: c.steps.length } : null; });
  ok(song && song.steps > 0, 'Open as tab works from the library: ' + JSON.stringify(song));
  await page.evaluate(() => { const l = App.store.get('sg.lib', []); delete l[0].id; App.store.set('sg.lib', l); });
  await page.reload();
  await page.waitForFunction(() => window.App && App.sheetLab);
  ok(await page.evaluate(() => /^sg-old-/.test(App.store.get('sg.lib', [])[0].id)), 'an entry saved before ids gets one at start (so the sync keeps it)');

  // pdf: the reader is on the device now
  await page.evaluate(() => App.switchTo('songs'));
  const before = reqs.filter((u) => /models\/omr\/.*part/.test(u)).length;
  await page.setInputFiles('#sg-openfile', path.join(FIX, 'sheetlab-menuetto.pdf'));
  await until(async () => shown('sg-opendest'), 600000, 'the PDF result');
  ok(new RegExp(REF.summary.totalNotes + ' notes').test(await msg()) && !(await page.$eval('#sg-scanget', (e) => !e.hidden)), 'a PDF reads with no second download: ' + await msg());
  ok(reqs.filter((u) => /models\/omr\/.*part/.test(u)).length === before, 'the models came from the device');

  // stop
  await page.setInputFiles('#sg-openfile', path.join(FIX, 'sheetlab-menuetto.png'));
  await until(async () => shown('sg-scanstop'), 15000, 'Stop');
  await page.waitForTimeout(800);
  await page.click('#sg-scanstop');
  await until(async () => /Stopped/.test(await msg()), 10000, 'Stopped');
  ok(!(await shown('sg-scanrow')) && !(await page.evaluate(() => App.sheetLab.busy())), 'Stop ends the read and clears the row');
  await page.setInputFiles('#sg-openfile', path.join(FIX, 'sheetlab-menuetto.png'));
  await until(async () => shown('sg-opendest'), 600000, 'a read after Stop');
  ok(/23 notes/.test(await msg()), 'the next read works after Stop');

  // phone
  await page.setViewportSize({ width: 360, height: 780 });
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll at 360 px');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  ok(strays.length === 0, 'nothing else left the machine' + (strays.length ? ': ' + strays.slice(0, 3).join(', ') : ''));
  await browser.close();
  console.log(fails ? 'FAILED' : 'OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('  FAIL', e && e.stack || e); process.exit(1); });
