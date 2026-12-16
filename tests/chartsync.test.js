// CHARTS ON GITHUB (js/chartsync.js): pure three-way merge checks, then two "devices" (two
// browser contexts) against a fake GitHub contents API (page.route on api.github.com): nothing is
// sent without a key; the first sync writes the file; the second device gets the charts, song
// chords and fingerings; a change and a delete travel back; a race (409) syncs again; a wrong key
// is named; the key never goes into Export settings.
const { chromium } = require('playwright');
const env = require('./env');
const S = require('../js/chartsync.js');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }

// ---------------------------------------------------------------- the merge
(function () {
  const A = { id: 'a', title: 'A', cards: [] }, B = { id: 'b', title: 'B', cards: [] }, A2 = { id: 'a', title: 'A edited', cards: [] };
  const base0 = S.prints({ chordmap: { s1: { u: 1, l: [[0, '0:maj']] } }, charts: [A, B], fing: {} });
  let m = S.merge({ chordmap: {}, charts: [], fing: {} }, { chordmap: { s1: { u: 1, l: [] } }, charts: [A], fing: {} }, {});
  ok(m.charts.length === 1 && m.chordmap.s1, 'first sync: everything there comes here');
  m = S.merge({ chordmap: { s1: { u: 1, l: [[0, '0:maj']] } }, charts: [A2, B], fing: {} }, { chordmap: { s1: { u: 1, l: [[0, '0:maj']] } }, charts: [A, B], fing: {} }, base0);
  ok(m.charts[0].title === 'A edited', 'changed here only: here wins');
  m = S.merge({ chordmap: { s1: { u: 1, l: [[0, '0:maj']] } }, charts: [A, B], fing: {} }, { chordmap: { s1: { u: 1, l: [[0, '0:maj']] } }, charts: [A2, B], fing: {} }, base0);
  ok(m.charts[0].title === 'A edited', 'changed there only: there wins');
  m = S.merge({ chordmap: { s1: { u: 1, l: [[0, '0:maj']] } }, charts: [B], fing: {} }, { chordmap: { s1: { u: 1, l: [[0, '0:maj']] } }, charts: [A, B], fing: {} }, base0);
  ok(m.charts.length === 1 && m.charts[0].id === 'b', 'deleted here, untouched there: stays deleted');
  m = S.merge({ chordmap: { s1: { u: 1, l: [[0, '0:maj']] } }, charts: [A2, B], fing: {} }, { chordmap: { s1: { u: 1, l: [[0, '0:maj']] } }, charts: [B], fing: {} }, base0);
  ok(m.charts.some(c => c.title === 'A edited'), 'deleted there but edited here: the edit is kept');
  m = S.merge({ chordmap: { s1: { u: 5, l: [[0, '2:maj']] } }, charts: [], fing: {} }, { chordmap: { s1: { u: 9, l: [[0, '4:min']] } }, charts: [], fing: {} }, base0);
  ok(m.chordmap.s1.u === 9, 'song chords changed on both: the newer wins');
})();

// ---------------------------------------------------------------- a fake GitHub
function fakeGitHub() {
  const g = { file: null, sha: null, n: 0, puts: 0, gets: 0, race: 0, token: 'good-key' };
  g.handler = async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Accept, Content-Type, X-GitHub-Api-Version', 'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS' };
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (o, s) => route.fulfill({ status: s || 200, headers: Object.assign({ 'Content-Type': 'application/json' }, cors), body: JSON.stringify(o) });
    if ((req.headers().authorization || '') !== 'Bearer ' + g.token) return json({ message: 'Bad credentials' }, 401);
    const p = url.pathname;
    if (p === '/repos/me/charts') return json({ full_name: 'me/charts', private: true });
    if (p === '/repos/me/charts/contents/soundlab-charts.json') {
      if (method === 'GET') { g.gets++; return g.file ? json({ sha: g.sha, encoding: 'base64', content: Buffer.from(g.file).toString('base64') }) : json({ message: 'Not Found' }, 404); }
      if (method === 'PUT') {
        g.puts++;
        const b = JSON.parse(req.postData());
        if (g.race > 0) { g.race--; g.file = JSON.stringify({ v: 1, chordmap: {}, charts: [{ id: 'raced', title: 'Raced in', cards: [] }], fing: {} }); g.sha = 's' + (++g.n); return json({ message: 'sha mismatch' }, 409); }
        if ((b.sha || null) !== g.sha) return json({ message: 'sha mismatch' }, 409);
        g.file = Buffer.from(b.content, 'base64').toString('utf8'); g.sha = 's' + (++g.n);
        return json({ content: { sha: g.sha } }, g.n === 1 ? 201 : 200);
      }
    }
    return json({ message: 'Not Found' }, 404);
  };
  return g;
}
async function device(b, g) {
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 } });
  await ctx.addInitScript(() => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); localStorage.setItem('guitarlab.help.seen', 'true'); localStorage.setItem('guitarlab.help.done', 'true'); localStorage.setItem('guitarlab.qz.landed', 'true'); });
  await ctx.route('https://api.github.com/**', g.handler);
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.chartSync && App.active);
  return { ctx, page, errs };
}
const until = async (page, fn, arg, ms) => { try { await page.waitForFunction(fn, arg, { timeout: ms || 8000 }); return true; } catch (e) { return false; } };

(async () => {
  const b = await chromium.launch({ executablePath: env.CHROMIUM });
  const g = fakeGitHub();
  const d1 = await device(b, g);
  let p = d1.page;
  await p.evaluate(() => { App.store.set('cc.charts', [{ v: 1, id: 'c1', title: 'Song – Part A', lo: 48, oct: 2, cards: [{ id: 'k1', name: 'Gm', hand: 'R', kind: 'chord', text: 'i', notes: [{ m: 55, f: 1 }] }] }]);
    App.store.set('np.chordmap', { 'band|song': { u: 5, l: [[0, '7:min'], [24, '3:maj']] } }); App.store.set('sgt.fing', { 'band|song': { guitar: { '7:min': [1, 3, 4, 2, 1, 1] } } }); });
  await p.waitForTimeout(1200);
  ok(g.gets === 0 && g.puts === 0, 'no key: nothing is sent to GitHub');
  // Settings > Backup: the part is there
  await p.click('#settings-btn');
  ok(await until(p, () => document.getElementById('set-sync-key') && /Not set up/.test(document.getElementById('set-sync-msg').textContent)), 'Settings > Backup: Charts on GitHub, not set up yet');
  await p.fill('#set-sync-repo', 'me/charts'); await p.fill('#set-sync-key', 'good-key'); await p.click('#set-sync-go');
  ok(await until(p, () => /Synced/.test(document.getElementById('set-sync-msg').textContent)), 'Save + sync: synced ' + await p.evaluate(() => document.getElementById('set-sync-msg').textContent));
  const f1 = JSON.parse(g.file || '{}');
  ok(f1.charts && f1.charts[0].id === 'c1' && f1.chordmap['band|song'] && f1.fing['band|song'], 'the file on GitHub has charts, song chords and fingerings');
  ok(await p.evaluate(() => document.getElementById('set-sync-key').value === '' && localStorage.getItem('soundlab.gh.token') === 'good-key'), 'the key is kept in this browser, the box is emptied');
  const exp = await p.evaluate(() => { const out = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.indexOf('guitarlab.') === 0) out[k] = localStorage.getItem(k); } return JSON.stringify(out); });
  ok(exp.indexOf('good-key') === -1, 'the key is not among the guitarlab.* keys that Export settings writes');

  // device 2: paste the key, everything comes
  const d2 = await device(b, g);
  const p2 = d2.page;
  await p2.evaluate(() => { App.chartSync.setRepo('me/charts'); App.chartSync.setKey('good-key'); return App.chartSync.sync('test'); });
  const got = await p2.evaluate(() => ({ charts: (App.store.get('cc.charts') || []).map(c => c.id), map: Object.keys(App.store.get('np.chordmap') || {}), fing: App.store.get('sgt.fing') }));
  ok(got.charts.indexOf('c1') !== -1 && got.map.indexOf('band|song') !== -1 && got.fing['band|song'].guitar['7:min'][1] === 3, 'device 2 gets the chart, the song chords and the fingering ' + JSON.stringify(got.charts));
  ok(got.charts.length === 2, 'and keeps its own first chart too (merged, nothing lost): ' + got.charts.length);
  // device 2 edits the chart and deletes its own; the timer sends it (8 s quiet + 10 s check)
  await p2.evaluate(() => { const a = App.store.get('cc.charts').filter(c => c.id === 'c1'); a[0].title = 'Song – Part A (edited)'; App.store.set('cc.charts', a); });
  await p2.evaluate(() => App.chartSync.sync('test'));
  await p.evaluate(() => App.chartSync.sync('test'));
  const back = await p.evaluate(() => (App.store.get('cc.charts') || []).map(c => c.title));
  ok(back.length === 1 && back[0] === 'Song – Part A (edited)', 'the edit and the delete travel back to device 1: ' + JSON.stringify(back));
  // a race: the file changes between read and write -> syncs again once and keeps both
  g.race = 1;
  await p.evaluate(() => { const a = App.store.get('cc.charts'); a.push({ v: 1, id: 'c2', title: 'New here', lo: 48, oct: 2, cards: [] }); App.store.set('cc.charts', a); });
  await p.evaluate(() => App.chartSync.sync('test'));
  const race = JSON.parse(g.file).charts.map(c => c.id);
  ok(race.indexOf('c2') !== -1 && race.indexOf('raced') !== -1, 'a write that lost a race syncs again and keeps both sides ' + JSON.stringify(race));
  // Keys > Charts reads synced charts
  await p.evaluate(() => App.switchTo('chart')); await p.waitForTimeout(200);
  ok(await p.evaluate(() => typeof SLChart.chart().title === 'string'), 'Keys > Charts still opens');
  // a wrong key is named
  await p.evaluate(() => { App.chartSync.setKey('bad'); return App.chartSync.sync('test'); });
  ok(await p.evaluate(() => /did not take the key/.test(App.chartSync.state().msg)), 'a wrong key: ' + await p.evaluate(() => App.chartSync.state().msg));
  await p.evaluate(() => App.chartSync.forget());
  ok(await p.evaluate(() => !localStorage.getItem('soundlab.gh.token') && (App.store.get('cc.charts') || []).length > 0), 'Forget the key: the key goes, the charts stay');
  ok(d1.errs.length === 0 && d2.errs.length === 0, 'no page errors ' + d1.errs.concat(d2.errs).join(' | '));
  await d1.ctx.close(); await d2.ctx.close(); await b.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL crashed', e); process.exit(1); });
