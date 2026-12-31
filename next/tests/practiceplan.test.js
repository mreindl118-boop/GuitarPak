// Practice > Today (js/practiceplan.js): the page around the session. Its place
// and name, what left the page with 3.0, the Teacher's notes fold (typed, the
// Paste button, a paste by hand, Clear and Undo, the doc link as a bookmark,
// nothing fetched), the one-time read of the old plan's link and notes with the
// old data left byte-identical, the Random ideas fold, and keyboard and phone
// use. The notes parser is another module: the page is tested without it first,
// then with a stand-in. Every note here is made up.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }

const OLD = ['pp.students', 'pp.active', 'pp.sessions', 'pp.history', 'pp.gaps', 'pp.running'];
// the page's clock starts at NOON of today and runs on from there (kept over a
// reload), so a run near midnight never crosses into the next day
function noonClock() {
  const Real = Date; let off = +sessionStorage.getItem('__pp_off');
  if (!off) { const noon = new Real(); noon.setHours(12, 0, 0, 0); off = (noon.getTime() - Real.now()) || 1; sessionStorage.setItem('__pp_off', String(off)); }
  function Fixed(...a) { if (!new.target) return new Real(Real.now() + off).toString(); return Reflect.construct(Real, a.length ? a : [Real.now() + off], new.target); }
  Fixed.prototype = Real.prototype; Fixed.now = () => Real.now() + off; Fixed.UTC = Real.UTC; Fixed.parse = Real.parse;
  window.Date = Fixed;
}
async function open(browser, viewport, seed) {
  const ctx = await browser.newContext({ viewport: viewport || { width: 1200, height: 900 }, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(noonClock);
  await ctx.addInitScript((seed) => {
    if (sessionStorage.getItem('__pp_seeded')) return;
    sessionStorage.setItem('__pp_seeded', '1');
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    for (const k in seed) localStorage.setItem('guitarlab.' + k, seed[k]);
  }, seed || {});
  const page = await ctx.newPage(), errs = [], reqs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('request', r => reqs.push(r.url()));
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.practicePlan && App.practiceSession && App.active);
  return { ctx, page, errs, reqs };
}
const raw = (page, keys) => page.evaluate(keys => keys.map(k => localStorage.getItem('guitarlab.' + k)), keys);
const notes = page => page.evaluate(() => App.store.get('pp.notes', null));
// a made-up lesson page: one red line = this week
const HTML = '<meta charset="utf-8"><h2>Technique</h2><ul><li>Five finger: wrist level</li><li><span style="color:#ff0000">Scale: two octaves, slow</span></li></ul><h2>Songs</h2><p>Paper Boats</p><ul><li>Bridge: Am F C G</li></ul><script>window.__pwned = 1</script><img src="https://docs.google.com/x.png">';
const RED = /color:\s*(#ff0000|rgb\(255,\s*0,\s*0\))/i; // a browser may hand the color back as rgb()
const TEXT = 'Technique\nFive finger: wrist level\nScale: two octaves, slow\nSongs\nPaper Boats\nBridge: Am F C G';
// the stand-in parser: says what it was given, and answers with more than the page may keep
function standIn() {
  window.__parsed = [];
  window.SLTeacherNotes = { parse: function (inp) {
    __parsed.push({ text: inp.text, html: inp.html || '' });
    var red = /color:\s*(#ff0000|rgb\(255,\s*0,\s*0\))/i.test(inp.html || '');
    return { technique: [{ skill: 'five', text: 'Wrist level', red: false, href: 'https://example.org/wrist' }, { skill: 'scale', text: 'Two octaves, slow', red: red, href: 'javascript:alert(1)' }, { skill: 'juggling', text: 'x'.repeat(900), red: 0 }, { skill: 'theory', text: '   ' }, null],
      method: ['Slow first', 'Four bars at a time', '', 7], songs: [{ name: 'Paper Boats', red: red, notes: [{ text: 'Bridge', chords: ['Am', 'F', 'C', 'G'], href: 'https://example.org/bridge' }, 'Count the rests', { text: '' }, { text: 'Odd link', href: 'https://example.org/"><img src=x onerror=alert(2)>' }] }, { name: '', notes: [] }], rest: 'not a list', extra: '<img src=x onerror=alert(1)>' };
  } };
}

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  let { ctx, page, errs, reqs } = await open(browser);
  const hasParser = await page.evaluate(() => !!window.SLTeacherNotes);

  console.log('# Today is the first page of Practice');
  await page.evaluate(() => App.switchTo('practiceplan'));
  let nav = await page.evaluate(() => {
    const q = s => document.querySelector(s), kids = [...q('#panel-practiceplan .pp-wrap').children].map(c => c.id || c.className);
    return { pills: [...document.querySelectorAll('#subnav .subtab')].map(b => b.textContent.trim()).join('|'), on: (q('#subnav .subtab.active') || {}).textContent, first: (q('#subnav .subtab') || { dataset: {} }).dataset.page,
      kicker: q('.pp-kicker').textContent, h1: q('#panel-practiceplan h1').textContent, count: q('#pp-count').textContent, kids: kids.join(), home: App.store.get('app.tab', null),
      folds: [q('#pp-notesd').open, q('#pp-prompts').open].join(), h2: [...document.querySelectorAll('#panel-practiceplan .pp-fold h2')].map(h => h.textContent).join('|') };
  });
  ok(nav.pills === 'Today|Exercises|Woodshed|Circle' && nav.first === 'practiceplan' && /Today/.test(nav.on || ''), 'the Practice section reads ' + nav.pills + ', and Today is open');
  ok(nav.kicker === 'Practice' && nav.h1 === 'Today' && /^0 of \d+ done$/.test(nav.count), 'the head: ' + nav.kicker + ' / ' + nav.h1 + ' / ' + nav.count);
  ok(nav.kids === 'pp-top,ps-card,ps-lanes,pp-notesd,pp-prompts', 'the page top to bottom: head, setup, lanes, Teacher’s notes, Random ideas (' + nav.kids + ')');
  ok(nav.folds === 'false,false' && nav.h2 === 'Teacher’s notes|Random ideas', 'the two folds start closed: ' + nav.h2);

  console.log('# what left the page');
  let gone = await page.evaluate(() => {
    const ids = ['pp-student', 'pp-name', 'pp-add', 'pp-today', 'pp-refresh', 'pp-week', 'pp-gaps', 'pp-export', 'pp-review', 'pp-accept', 'pp-preview', 'pp-instrument', 'pp-file', 'pp-help', 'pp-preserved'];
    const panel = document.getElementById('panel-practiceplan'), strip = document.getElementById('learn-instruments'), o = {};
    o.left = ids.filter(id => document.getElementById(id)).join();
    o.open = panel.querySelectorAll('[data-pp-open]').length;
    o.words = ['Student', 'Review', 'Accept', 'Lights & help', 'can’t do yet', 'Last seven days'].filter(w => panel.textContent.indexOf(w) >= 0).join();
    o.strip = !!(strip && strip.offsetParent);
    o.api = ['rules', 'preview', 'accept', 'state', 'refresh', 'launch'].filter(k => k in App.practicePlan).join();
    App.switchTo('quiz'); o.stripQuiz = !!(document.getElementById('learn-instruments') && document.getElementById('learn-instruments').offsetParent); App.switchTo('practiceplan');
    return o;
  });
  ok(gone.left === '' && gone.open === 0, 'the student row, the second block list, the week grid, the gap list, Review / Accept and the file import are gone' + (gone.left ? ': still ' + gone.left : ''));
  ok(gone.words === '', 'and so are their words' + (gone.words ? ': still ' + gone.words : ''));
  ok(!gone.strip && gone.stripQuiz, 'the Learn instrument strip is not on this page (it stays on Exercises)');
  ok(gone.api === '', 'App.practicePlan has no plan mapping any more' + (gone.api ? ': still ' + gone.api : ''));

  console.log('# Teacher’s notes: typed in, saved at once');
  await page.click('#pp-notesd > summary');
  await page.waitForFunction(() => (App.store.get('pp.open', null) || {}).notes === true);
  let f1 = await page.evaluate(() => ({ open: document.getElementById('pp-notesd').open, kept: App.store.get('pp.open', null), sub: document.getElementById('pp-notes-sub').textContent, clear: document.getElementById('pp-clear').hidden, doc: document.getElementById('pp-doc').hidden }));
  ok(f1.open && f1.kept && f1.kept.notes === true, 'the fold opens and stays open next time');
  ok(f1.sub === 'Paste your lesson notes here' && f1.clear && f1.doc, 'empty: no Clear and no doc button yet');
  await page.fill('#pp-notes', 'Warm up with the blue book\nThen the slow song');
  await page.waitForFunction(() => (App.store.get('pp.notes', null) || {}).text);
  let t1 = await page.evaluate(() => ({ n: App.store.get('pp.notes', null), found: document.getElementById('pp-found').textContent, sub: document.getElementById('pp-notes-sub').textContent, clear: document.getElementById('pp-clear').hidden, t: App.practicePlan.teacher(), teach: document.querySelectorAll('.ps-teach').length, status: document.getElementById('pp-status').textContent }));
  ok(t1.n.text === 'Warm up with the blue book\nThen the slow song' && t1.n.at > 0 && !t1.clear && t1.status === 'Saved.', 'typing saves by itself, with no Review or Accept step');
  if (!hasParser) {
    ok(t1.n.parsed === null && t1.found === 'Saved 2 lines.' && t1.sub === '2 lines saved', 'without the notes reader the text is kept as it is: ' + t1.found);
    ok(JSON.stringify(t1.t) === '{"technique":[],"method":[],"songs":[],"rest":[]}' && t1.teach === 0, 'and the lanes stay as they are');
  }

  console.log('# with the notes reader: Paste');
  await page.evaluate(standIn);
  await page.evaluate(async ([html, text]) => { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]); }, [HTML, TEXT]);
  await page.click('#pp-paste');
  await page.waitForFunction(() => document.getElementById('pp-status').textContent === 'Pasted and saved.');
  let p1 = await page.evaluate(() => ({ got: __parsed[__parsed.length - 1], n: App.store.get('pp.notes', null), box: document.getElementById('pp-notes').value, found: document.getElementById('pp-found').textContent, sub: document.getElementById('pp-notes-sub').textContent,
    list: document.getElementById('pp-foundlist').textContent, heads: [...document.querySelectorAll('#pp-foundlist h3')].map(h => h.textContent).join('|'), week: document.querySelectorAll('#pp-foundlist .pp-week').length, status: document.getElementById('pp-status').textContent, pwned: window.__pwned || 0, imgs: document.querySelectorAll('#panel-practiceplan img').length,
    links: [...document.querySelectorAll('#pp-foundlist a')].map(a => a.getAttribute('href') + ' ' + a.target + ' ' + a.rel).join('|') }));
  ok(RED.test(p1.got.html) && p1.got.text.replace(/\r/g, '') === TEXT, 'Paste hands the reader the text and the page’s own markup (red text = this week)');
  ok(p1.box.replace(/\r/g, '') === TEXT && p1.n.text.replace(/\r/g, '') === TEXT && !('html' in p1.n) && p1.status === 'Pasted and saved.', 'the box shows the text; only the text is kept');
  ok(p1.found === 'Found 3 technique notes and 1 song. 2 for this week.' && p1.sub === '3 technique notes · 1 song', 'one result line: ' + p1.found);
  ok(p1.heads === 'Technique|How to practice|Songs' && p1.week === 2 && /Five-finger.*Wrist level/.test(p1.list) && /Paper Boats.*3 notes/.test(p1.list), 'and a short list of what was found');
  ok(p1.links === 'https://example.org/wrist _blank noopener noreferrer', 'a note’s web link is a plain link that opens in a new tab: ' + p1.links);
  let c1 = p1.n.parsed;
  ok(c1.technique.map(t => t.skill).join() === 'five,scale,other' && c1.technique[2].text.length === 400 && c1.technique[2].red === false, 'what the reader gave is cut to shape: an unknown skill is Other, long text is cut, empty notes go');
  ok(c1.method.join('|') === 'Slow first|Four bars at a time|7' && c1.songs.length === 1 && c1.songs[0].notes.map(n => n.text + (n.chords ? ':' + n.chords.join(' ') : '')).join('|') === 'Bridge:Am F C G|Count the rests|Odd link' && Array.isArray(c1.rest) && c1.rest.length === 0 && !('extra' in c1), 'songs, chords and the method list too');
  ok(c1.technique[0].href === 'https://example.org/wrist' && !('href' in c1.technique[1]) && c1.songs[0].notes[0].href === 'https://example.org/bridge' && !('href' in c1.songs[0].notes[2]),
    'a line keeps its web link only when it is a plain http(s) address: ' + JSON.stringify([c1.technique[0].href, c1.technique[1].href, c1.songs[0].notes[2].href]));
  ok(p1.pwned === 0 && p1.imgs === 0, 'the pasted markup is read, never put on the page or run');
  let s1 = await page.evaluate(() => { App.practiceSession.setPicks(['keys']); App.practiceSession.setLength(45); return { teach: [...document.querySelectorAll('.ps-teach')].map(t => t.textContent).join('|'), songs: [...document.querySelectorAll('#ps-song option')].map(o => o.textContent).filter(t => /Paper Boats/.test(t)).join('|'), chips: [...document.querySelectorAll('.ps-method span')].map(c => c.textContent).join('|') }; });
  ok(s1.teach === 'Teacher Wrist level|This week Two octaves, slow' && s1.songs === 'Paper Boats · this week' && s1.chips === 'Slow first|Four bars at a time|7', 'the session shows them: ' + s1.teach + ' / ' + s1.songs);
  let s2 = await page.evaluate(() => {
    const o = [...document.querySelectorAll('#ps-song option')].filter(x => /Paper Boats/.test(x.textContent))[0];
    App.practiceSession.setSong(o.value);
    const r = { notes: [...document.querySelectorAll('.ps-snotes li')].map(l => l.firstChild.textContent).join('|'), links: [...document.querySelectorAll('.ps-snotes a')].map(a => a.getAttribute('href') + ' ' + a.target + ' ' + a.rel).join('|'), imgs: document.querySelectorAll('#ps-lanes img').length };
    App.practiceSession.setSong('');
    return r;
  });
  ok(s2.notes === 'Bridge|Count the rests|Odd link' && s2.links === 'https://example.org/bridge _blank noopener noreferrer' && s2.imgs === 0, 'the picked song shows its notes, with the one good link: ' + s2.notes + ' / ' + s2.links);

  console.log('# a paste into the box by hand keeps the markup too');
  let hand = await page.evaluate(([html]) => {
    const box = document.getElementById('pp-notes'), o = {};
    function paste(h, t) { const dt = new DataTransfer(); if (h) dt.setData('text/html', h); dt.setData('text/plain', t); const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }); box.dispatchEvent(e); return e.defaultPrevented; }
    box.focus(); box.select(); __parsed.length = 0;
    o.whole = paste(html.replace('wrist level', 'curved fingers'), 'Five finger: curved fingers\nScale: two octaves, slow');
    o.got = __parsed.length ? __parsed[__parsed.length - 1] : null; o.box = box.value; o.kept = App.store.get('pp.notes').text;
    box.setSelectionRange(3, 3); __parsed.length = 0;
    o.middle = paste(html, 'more'); o.midParsed = __parsed.length;
    return o;
  }, [HTML]);
  ok(hand.whole === true && hand.got && RED.test(hand.got.html) && hand.box === 'Five finger: curved fingers\nScale: two octaves, slow' && hand.kept === hand.box, 'replacing everything in the box: the markup goes to the reader, the text into the box');
  ok(hand.middle === false && hand.midParsed === 0, 'a paste into the middle of the text is a plain paste');

  console.log('# Clear, Undo, and a size limit');
  await page.click('#pp-clear');
  let cl = await page.evaluate(() => ({ n: App.store.get('pp.notes'), box: document.getElementById('pp-notes').value, undo: document.getElementById('pp-undo').hidden, clear: document.getElementById('pp-clear').hidden, teach: document.querySelectorAll('.ps-teach').length, found: document.getElementById('pp-found').hidden, status: document.getElementById('pp-status').textContent }));
  ok(cl.n.text === '' && cl.n.parsed === null && cl.box === '' && cl.clear && cl.teach === 0 && cl.found && cl.status === 'Notes cleared.', 'Clear empties the notes, here and beside the blocks');
  ok(!cl.undo, 'and offers Undo');
  await page.click('#pp-undo');
  let un = await page.evaluate(() => ({ n: App.store.get('pp.notes'), box: document.getElementById('pp-notes').value, undo: document.getElementById('pp-undo').hidden, teach: document.querySelectorAll('.ps-teach').length }));
  ok(un.n.text === hand.box && un.n.parsed && un.n.parsed.technique.length === 3 && un.box === hand.box && un.undo && un.teach === 2, 'Undo brings them back as they were');
  let big = await page.evaluate(() => ({ ok: App.practicePlan.setNotes('x'.repeat(128 * 1024 + 1), ''), text: App.store.get('pp.notes').text.length, status: document.getElementById('pp-status').textContent }));
  ok(big.ok === false && big.text === hand.box.length && /too long/.test(big.status), 'notes over 128 KB are refused and the saved ones stay: ' + big.status);

  console.log('# the doc link is a bookmark');
  await page.fill('#pp-link', 'https://docs.google.com/document/d/Made_Up-123/edit?usp=sharing#heading=h.x');
  await page.dispatchEvent('#pp-link', 'change');
  let l1 = await page.evaluate(() => { const a = document.getElementById('pp-doc'); return { kept: App.store.get('pp.link'), hidden: a.hidden, href: a.getAttribute('href'), target: a.target, rel: a.rel, api: App.practicePlan.link() }; });
  ok(l1.kept === 'https://docs.google.com/document/d/Made_Up-123/edit' && l1.api === l1.kept, 'a Google Doc link is kept without its query: ' + l1.kept);
  ok(!l1.hidden && l1.href === l1.kept && l1.target === '_blank' && /noopener/.test(l1.rel) && /noreferrer/.test(l1.rel), 'Open the doc opens it in a new tab');
  let bad = [];
  for (const v of ['http://docs.google.com/document/d/abc/edit', 'https://example.com/document/d/abc', 'javascript:alert(1)', 'https://docs.google.com/spreadsheets/d/abc']) {
    await page.fill('#pp-link', v); await page.dispatchEvent('#pp-link', 'change');
    bad.push(await page.evaluate(() => App.store.get('pp.link') + ' ' + /docs\.google\.com\/document/.test(document.getElementById('pp-status').textContent)));
  }
  ok(bad.every(b => b === l1.kept + ' true'), 'any other address is refused with a plain message, and the saved link stays');
  await page.evaluate(() => { App.practicePlan.setLink(''); });
  ok(await page.evaluate(() => App.store.get('pp.link') === '' && document.getElementById('pp-doc').hidden), 'an empty link takes the bookmark away');
  ok(!reqs.some(u => /google\.|gstatic|example\.com/.test(u)), 'nothing was fetched from the doc or anywhere else outside the app (' + reqs.filter(u => !/127\.0\.0\.1|localhost/.test(u)).length + ' outside requests)');
  ok(!(await page.evaluate(keys => keys.some(k => localStorage.getItem('guitarlab.' + k) !== null), OLD)), 'a profile that never had the old plan gets none of its data written');

  console.log('# the notes survive a reload, with the fold as it was left');
  await page.reload();
  await page.waitForFunction(() => window.App && App.practicePlan && App.active);
  await page.evaluate(() => App.switchTo('practiceplan'));
  let rl = await page.evaluate(() => ({ open: document.getElementById('pp-notesd').open, ideas: document.getElementById('pp-prompts').open, box: document.getElementById('pp-notes').value, found: document.getElementById('pp-found').textContent, teach: document.querySelectorAll('.ps-teach').length }));
  ok(rl.open && !rl.ideas && rl.box === hand.box && /^Found 3 technique notes and 1 song/.test(rl.found) && rl.teach === 2, 'still there, still sorted: ' + rl.found);

  console.log('# Random ideas');
  await page.click('#pp-prompts > summary');
  await page.waitForFunction(() => (App.store.get('pp.open', null) || {}).ideas === true);
  let ri = await page.evaluate(() => ({ open: document.getElementById('pp-prompts').open, kept: App.store.get('pp.open').ideas, btns: [...document.querySelectorAll('#pp-prompts .row .btn')].filter(b => b.offsetParent).map(b => b.textContent).join('|'), cur: document.getElementById('pp-pr-cur').textContent }));
  ok(ri.open && ri.kept === true && ri.btns === 'Random key|Random mode|Random chord|Random challenge' && /Press a button/.test(ri.cur), 'the fold holds the four prompt buttons: ' + ri.btns);
  await page.click('#pp-pr-key');
  ok(/^Key of /.test(await page.textContent('#pp-pr-cur')), 'and they still deal a prompt');

  console.log('# the help tour points at what is there');
  let tour = await page.evaluate(() => Help.TOURS.practiceplan.map(st => (st.sel || '-') + ':' + (!st.sel || !!document.querySelector(st.sel))).join());
  ok(tour === '-:true,#ps-card:true,#ps-lanes:true,#pp-notesd:true,#pp-prompts:true', 'every step of the tour finds its part of the page: ' + tour);

  console.log('# the old plan’s link and notes are read once; its data is never changed');
  await ctx.close();
  const seed = {
    'pp.students': JSON.stringify([{ id: 'self', name: 'My practice', docUrl: '', instrument: 'piano', plan: { id: 'starter-piano', source: '', items: [] } }, { id: 'student-a1', name: 'Sam', docUrl: 'https://docs.google.com/document/d/Old_Doc-9/edit', instrument: 'piano', plan: { id: 'plan-x', source: 'C major scale, 5 min\nThe slow song, 5 min', items: [{ id: 'i1', title: 'C major', done: false }], gaps: [] } }]),
    'pp.active': JSON.stringify('student-a1'), 'pp.sessions': JSON.stringify({ '2026-11-02': { items: { i1: { done: true } } } }), 'pp.history': JSON.stringify([{ day: '2026-11-02', minutes: 12 }]),
    'pp.gaps': JSON.stringify([{ id: 'g1', source: 'Sight-read the melody', reason: 'No module' }]), 'pp.running': JSON.stringify({ item: 'i1', at: 1 })
  };
  ({ ctx, page, errs, reqs } = await open(browser, null, seed));
  const before = await raw(page, OLD);
  await page.evaluate(() => App.switchTo('practiceplan'));
  let mg = await page.evaluate(() => ({ link: App.store.get('pp.link'), n: App.store.get('pp.notes'), mark: App.store.get('pp.notes3'), box: document.getElementById('pp-notes').value, doc: document.getElementById('pp-doc').getAttribute('href') }));
  ok(mg.link === 'https://docs.google.com/document/d/Old_Doc-9/edit' && mg.doc === mg.link, 'the active student’s doc link is the bookmark now');
  ok(mg.n && mg.n.text === 'C major scale, 5 min\nThe slow song, 5 min' && mg.box === mg.n.text && mg.mark === true, 'and that student’s notes are in the box');
  // use the page: start a block, check in, clear the notes and the link
  await page.evaluate(() => { App.practiceSession.setPicks(['keys']); App.practiceSession.start('keys.scale'); App.practiceSession.finish(false); });
  await page.click('[data-ps-focus="3"]'); await page.click('[data-ps-fit="right"]'); await page.click('#ps-later');
  await page.evaluate(() => { App.switchTo('practiceplan'); App.practicePlan.clearNotes(); App.practicePlan.setLink(''); App.switchTo('quiz'); App.switchTo('practiceplan'); });
  await page.reload();
  await page.waitForFunction(() => window.App && App.practicePlan && App.active);
  await page.evaluate(() => App.switchTo('practiceplan'));
  const after = await raw(page, OLD);
  ok(JSON.stringify(after) === JSON.stringify(before) && before.every(v => v !== null), 'the old plan’s six stores are byte for byte what they were');
  let m2 = await page.evaluate(() => ({ link: App.store.get('pp.link'), n: App.store.get('pp.notes'), done: (App.practiceSession.state().log.blocks['keys.scale'] || {}).done }));
  ok(m2.link === '' && m2.n.text === '' && m2.done === true, 'read once: cleared notes and link stay cleared after a reload');

  console.log('# keyboard and phone');
  await page.evaluate(() => { document.getElementById('pp-notesd').open = false; document.querySelector('#pp-notesd > summary').focus(); });
  await page.keyboard.press('Enter');
  ok(await page.evaluate(() => document.getElementById('pp-notesd').open), 'a fold opens from the keyboard');
  await ctx.close();
  ({ ctx, page, errs, reqs } = await open(browser, { width: 390, height: 800 }, { 'pp.open': JSON.stringify({ notes: true, ideas: true }) }));
  await page.evaluate(standIn);
  await page.evaluate(() => { App.switchTo('practiceplan'); App.practicePlan.setNotes('made-up notes', ''); App.practicePlan.setLink('https://docs.google.com/document/d/Made_Up-123/edit'); });
  let ph = await page.evaluate(() => {
    const vis = b => b.offsetParent && b.getBoundingClientRect().width > 0, panel = document.getElementById('panel-practiceplan');
    return { over: document.documentElement.scrollWidth > window.innerWidth + 1, open: [document.getElementById('pp-notesd').open, document.getElementById('pp-prompts').open].join(),
      tap: Math.min(...[...panel.querySelectorAll('.pp-fold button, .pp-fold a.btn, .pp-fold summary, .pp-fold input')].filter(vis).map(b => Math.round(b.getBoundingClientRect().height))),
      wide: Math.max(...[...panel.querySelectorAll('.pp-fold textarea, .pp-fold input, .pp-foundlist, .pp-fold .btn')].filter(vis).map(b => b.getBoundingClientRect().right)), w: window.innerWidth };
  });
  ok(ph.open === 'true,true' && !ph.over && ph.wide <= ph.w, 'both folds open on a phone with no sideways scroll');
  ok(ph.tap >= 44, 'every control in them is finger-sized (' + ph.tap + 'px)');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('Error', e); process.exit(1); });
