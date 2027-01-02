const { chromium } = require('playwright');
const env = require('./env');
const URL = env.URL;
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
async function open(browser, vp, seed, mobile, url) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: !!mobile, isMobile: !!mobile });
  await ctx.addInitScript((seed) => {
    localStorage.setItem('guitarlab.help.seen', 'true'); localStorage.setItem('guitarlab.help.done', 'true'); localStorage.setItem('guitarlab.qz.landed', 'true');
    for (const k in seed) localStorage.setItem('guitarlab.' + k, JSON.stringify(seed[k]));
  }, seed || {});
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() !== 'error') return; const u = (m.location() && m.location().url) || ''; if (/Failed to load resource/.test(m.text()) && !/127\.0\.0\.1/.test(u)) return; errs.push('console: ' + m.text()); });
  await page.goto(url || URL);
  await page.waitForFunction(() => window.App && App.active);
  await page.waitForTimeout(200);
  return { ctx, page, errs };
}
const tabs = sel => [...document.querySelectorAll(sel + ' .tabbar-btn')].map(b => b.textContent);
(async () => {
  const b = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });

  console.log('# desktop tab bar');
  let { ctx, page, errs } = await open(b, { width: 1280, height: 800 }, { 'app.tab': 'metronome' });
  ok(await page.evaluate(() => App.active) === 'quiz', 'a stored metronome tab falls back to Exercises: ' + await page.evaluate(() => App.active));
  const d1 = await page.evaluate(() => ({
    tabs: [...document.querySelectorAll('#tabbar .tabbar-btn')].map(b => b.textContent),
    topShown: getComputedStyle(document.getElementById('tabbar')).display !== 'none',
    botShown: getComputedStyle(document.getElementById('tabbar-m')).display !== 'none',
    active: (document.querySelector('#tabbar .tabbar-btn.active') || {}).textContent,
    noSelect: !document.getElementById('nav-select'),
    metTab: [...document.querySelectorAll('.tabbar-btn, .subtab')].some(x => /metronome/i.test(x.textContent)),
    kinds: [...document.querySelectorAll('#tabbar > *')].map(x => x.className.split(' ')[0]).filter((x, i, a) => a.indexOf(x) === i).join('|')
  }));
  ok(d1.tabs.join('|') === 'Practice|Guitar|Keys|Voice|Songs|Gear' && d1.active === 'Practice', 'six sections (3.0): ' + d1.tabs.join('|') + ' (active ' + d1.active + ')');
  ok(d1.kinds === 'tabbar-btn', 'Gear is a section like the others (3.0: no panel button apart from them; tests/gear): ' + d1.kinds);
  ok(d1.topShown && !d1.botShown && d1.noSelect && !d1.metTab, 'top tab bar on desktop, no drop-down, no metronome tab: ' + JSON.stringify(d1));
  const clickTab = async (label, sel) => { await page.click((sel || '#tabbar') + ' .tabbar-btn:has-text("' + label + '")'); await page.waitForTimeout(120); return page.evaluate(() => App.active); };
  ok(await clickTab('Keys') === 'piano', 'Keys tab opens the piano');
  ok((await page.evaluate(() => [...document.querySelectorAll('#subnav .subtab')].map(b => b.textContent).join('|'))) === 'Piano|Charts|Pads', 'Keys pills: Piano, Charts (2.0), Pads (2.5.2: no Synth page, it is the Keyboard sound picker on Piano; 2.5.3: no LUMI practice page; the MIDI Hub moved to the Synth tab)');
  await page.click('#subnav .subtab:has-text("Charts")'); await page.waitForTimeout(150);
  ok(await clickTab('Guitar') === 'fretboard', 'Guitar tab opens the neck');
  ok((await page.evaluate(() => [...document.querySelectorAll('#subnav .subtab')].map(b => b.textContent).join('|'))) === 'Neck|Chords|Tab|Notation|Tuner', 'Guitar pages: Neck | Chords | Tab | Notation | Tuner (3.0: Chords and the Tuner are guitar tools; Helix is under Gear)');
  ok(await clickTab('Keys') === 'chart', 'Keys remembers the last page (Charts)');
  await page.click('#tabbar .tabbar-btn:has-text("Guitar")'); await page.waitForTimeout(120);
  await page.click('#subnav .subtab:has-text("Tuner")'); await page.waitForTimeout(200);
  ok(await page.evaluate(() => App.active) === 'tuner', 'the Tuner is a page under Guitar');
  ok(await clickTab('Practice') === 'quiz', 'Practice opens Exercises');
  ok((await page.evaluate(() => [...document.querySelectorAll('#subnav .subtab')].map(b => b.textContent).join('|'))) === 'Today|Exercises|Woodshed|Circle', 'Practice pages: Today | Exercises | Woodshed | Circle (3.0: Today is first; a first launch still lands on Exercises)');
  ok(await clickTab('Voice') === 'vocal' && await page.evaluate(() => document.getElementById('subnav').hidden), 'Voice is one page, with no row of page buttons');
  ok(await clickTab('Songs') === 'songs' && (await page.evaluate(() => [...document.querySelectorAll('#subnav .subtab')].map(b => b.textContent).join('|'))) === 'Songs|Jam', 'Songs pages: Songs | Jam');
  await clickTab('Keys'); await page.evaluate(() => window.scrollTo(0, 600)); await page.waitForTimeout(150);
  await clickTab('Keys'); await page.waitForTimeout(700);
  ok(await page.evaluate(() => window.pageYOffset) < 5, 'tapping the open tab scrolls back to the top');

  console.log('# metronome sheet');
  const before = await page.evaluate(() => App.active);
  await page.click('#met-btn'); await page.waitForTimeout(250);
  const s1 = await page.evaluate(() => ({ open: !document.getElementById('sheet-metronome').hidden, sheet: App.sheet, active: App.active,
    exp: document.getElementById('met-btn').getAttribute('aria-expanded'), start: !!document.querySelector('#sheet-metronome #met-startstop'),
    focus: document.activeElement && document.activeElement.hasAttribute('data-sheet-close') }));
  ok(s1.open && s1.sheet === 'metronome' && s1.active === before && s1.exp === 'true' && s1.start, 'corner icon opens the metronome over the current page: ' + JSON.stringify(s1));
  ok(s1.focus, 'focus moves into the sheet');
  await page.keyboard.press('Space'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.getElementById('met-btn').classList.contains('on')), 'Space starts the click; the corner icon lights up');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  const s2 = await page.evaluate(() => ({ open: !document.getElementById('sheet-metronome').hidden, on: document.getElementById('met-btn').classList.contains('on'), active: App.active, focusBtn: document.activeElement && document.activeElement.id }));
  ok(!s2.open && s2.on && s2.active === before, 'Escape closes it, the click keeps running: ' + JSON.stringify(s2));
  await page.click('#met-btn'); await page.waitForTimeout(200);
  await page.mouse.click(15, 790); await page.waitForTimeout(150);
  ok(await page.evaluate(() => document.getElementById('sheet-metronome').hidden), 'a tap outside the card closes it');
  await page.click('#met-btn'); await page.waitForTimeout(200);
  await page.click('[data-sheet-close]'); await page.waitForTimeout(150);
  ok(await page.evaluate(() => document.getElementById('sheet-metronome').hidden), 'the X closes it');
  await page.click('#met-btn'); await page.waitForTimeout(200);
  await page.click('[data-sheet-help]'); await page.waitForTimeout(250);
  ok(await page.evaluate(() => !!document.getElementById('hp-ov') && /Metronome/.test(document.getElementById('hp-ov').textContent)), 'the sheet has its own help tour');
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  await page.evaluate(() => { const o = document.getElementById('hp-ov'); if (o) o.click(); }); await page.waitForTimeout(100);
  await page.evaluate(() => App.closeSheet());
  await page.evaluate(() => App.switchTo('metronome')); await page.waitForTimeout(150);
  ok(await page.evaluate(() => App.sheet === 'metronome' && !document.getElementById('sheet-metronome').hidden), 'switchTo("metronome") opens the sheet');
  await page.evaluate(() => App.switchTo('songs')); await page.waitForTimeout(150);
  ok(await page.evaluate(() => App.sheet === null && App.active === 'songs'), 'navigating elsewhere closes the sheet');
  await page.click('#ctx-btn'); await page.click('#cx-met'); await page.waitForTimeout(200);
  ok(await page.evaluate(() => !document.getElementById('met-btn').classList.contains('on')), 'stopping from the context bar clears the icon');

  console.log('# clef dropdown (key / scale / tempo)');
  const shown = () => page.evaluate(() => getComputedStyle(document.getElementById('ctxbar')).display !== 'none');
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  const cx0 = { open: await shown(), order: await page.evaluate(() => [...document.querySelectorAll('.tb-tools .icon-btn')].map(b => b.id).join(',')),
    label: await page.evaluate(() => document.getElementById('ctx-btn').getAttribute('aria-label')) };
  ok(!cx0.open && cx0.order === 'ctx-btn,rig-btn,met-btn,lights-btn,help-btn,settings-btn' && /A Minor Pentatonic · 120 BPM|· \d+ BPM/.test(cx0.label),
    'key / scale / tempo are tucked away behind the clef, beside the lights and metronome: ' + JSON.stringify(cx0));
  await page.click('#ctx-btn'); await page.waitForTimeout(150);
  const cx1 = { open: await shown(), exp: await page.evaluate(() => document.getElementById('ctx-btn').getAttribute('aria-expanded')) };
  await page.selectOption('#cx-scale', 'dorian'); await page.waitForTimeout(100);
  cx1.afterPick = await shown();
  cx1.label = await page.evaluate(() => document.getElementById('ctx-btn').title);
  await page.mouse.click(640, 600); await page.waitForTimeout(150);
  cx1.outside = await shown();
  await page.click('#ctx-btn'); await page.waitForTimeout(100); await page.click('#ctx-btn'); await page.waitForTimeout(100);
  cx1.toggle = await shown();
  await page.click('#ctx-btn'); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  cx1.esc = await shown();
  await page.click('#ctx-btn'); await page.evaluate(() => App.switchTo('chords')); await page.waitForTimeout(150);
  cx1.nav = await shown();
  await page.evaluate(() => App.switchTo('quiz')); await page.waitForTimeout(150);
  cx1.quizBtn = await page.evaluate(() => getComputedStyle(document.getElementById('ctx-btn')).display);
  await page.evaluate(() => App.switchTo('songs')); await page.waitForTimeout(150);
  ok(cx1.open && cx1.exp === 'true' && cx1.afterPick && /Dorian/.test(cx1.label), 'the clef opens it; picking a scale keeps it open and the button names it: ' + JSON.stringify(cx1));
  ok(!cx1.outside && !cx1.toggle && !cx1.esc && !cx1.nav, 'tucked away by a tap outside, the clef again, Esc, or changing page: ' + JSON.stringify(cx1));
  ok(cx1.quizBtn !== 'none', 'the shared clef remains available on Exercises');
  await page.evaluate(() => { const s = document.getElementById('cx-scale'); s.value = 'minorPent'; s.dispatchEvent(new Event('change')); });

  console.log('# scale menu');
  const sc = await page.evaluate(() => {
    const sel = document.getElementById('cx-scale');
    const groups = [...sel.querySelectorAll('optgroup')].map(g => g.label + ':' + g.children.length);
    sel.value = 'blues'; sel.dispatchEvent(new Event('change'));
    return { groups, n: sel.options.length, first: sel.options[0].value, stored: JSON.parse(localStorage.getItem('guitarlab.fb.scale')) };
  });
  ok(sc.groups.join(',') === 'Common:5,Minor family:2,Modes:5,Exotic:1' && sc.n === 13 && sc.first === 'major' && sc.stored === 'blues', 'scales grouped, all 13 kept, selection works: ' + JSON.stringify(sc));
  ok(errs.length === 0, 'no page errors (desktop)' + (errs.length ? '\n    ' + errs.join('\n    ') : ''));
  await ctx.close();

  console.log('# phone');
  ({ ctx, page, errs } = await open(b, { width: 390, height: 844 }, {}, true));
  const m1 = await page.evaluate(() => {
    const bar = document.getElementById('tabbar-m').getBoundingClientRect();
    const met = document.getElementById('met-btn').getBoundingClientRect(), corner = document.getElementById('settings-btn').getBoundingClientRect();
    const brand = document.querySelector('.brand').getBoundingClientRect();
    return { botShown: getComputedStyle(document.getElementById('tabbar-m')).display !== 'none', topShown: getComputedStyle(document.getElementById('tabbar')).display !== 'none',
      barBottom: Math.round(bar.bottom), vh: window.innerHeight, n: document.querySelectorAll('#tabbar-m .tabbar-btn').length,
      oneRow: Math.abs(met.top - brand.top) < 24 && Math.abs(corner.top - brand.top) < 24, cornerRight: Math.round(window.innerWidth - corner.right) };
  });
  ok(m1.botShown && !m1.topShown && m1.barBottom === m1.vh && m1.n === 6 && m1.oneRow, 'phone: six tabs fixed along the bottom in one row: ' + JSON.stringify(m1));
  ok(m1.oneRow && m1.cornerRight < 20, 'phone: logo and corner icons share one row (3.0: key, My gear, metronome, help, then Settings in the corner): ' + JSON.stringify(m1));
  await page.evaluate(() => App.switchTo('fretboard')); await page.waitForTimeout(150);
  await page.tap('#ctx-btn'); await page.waitForTimeout(200);
  const m3 = await page.evaluate(() => { const c = document.getElementById('ctxbar').getBoundingClientRect(); return { open: App.ctx(), l: Math.round(c.left), r: Math.round(innerWidth - c.right), over: document.documentElement.scrollWidth > innerWidth }; });
  await page.evaluate(() => history.back()); await page.waitForTimeout(250);
  m3.back = await page.evaluate(() => App.ctx());
  ok(m3.open && m3.l === 12 && m3.r === 12 && !m3.over && !m3.back, 'phone: the clef dropdown spans the screen; Back tucks it away: ' + JSON.stringify(m3));
  await page.evaluate(() => App.switchTo('quiz')); await page.waitForTimeout(150);
  await page.tap('#tabbar-m .tabbar-btn:has-text("Songs")'); await page.waitForTimeout(200);
  ok(await page.evaluate(() => App.active) === 'songs', 'phone: bottom tab navigates');
  const st = await page.evaluate(() => { const el = document.getElementById('subnav'), bad = []; let rows = 0;
    [...document.querySelectorAll('#tabbar-m .tabbar-btn')].forEach(t => { t.click(); [...el.querySelectorAll('.subtab')].map(x => x.dataset.page).forEach(pg => { App.switchTo(pg); const on = el.querySelector('.active'), r = on.getBoundingClientRect();
      rows = Math.max(rows, new Set([...el.children].map(x => Math.round(x.getBoundingClientRect().top))).size); if (r.left < 0 || r.right > innerWidth) bad.push(pg); }); });
    App.switchTo('songs'); return { rows, bad }; });
  ok(st.rows === 1 && !st.bad.length, 'phone: the pages of every section stay on one row, and the open page is in sight: ' + JSON.stringify(st));
  await page.tap('#met-btn'); await page.waitForTimeout(300);
  const m2 = await page.evaluate(() => { const c = document.querySelector('#sheet-metronome .sheet-card').getBoundingClientRect(); return { bottom: Math.round(c.bottom), vh: window.innerHeight, w: Math.round(c.width) }; });
  ok(m2.bottom === m2.vh && m2.w === 390, 'phone: metronome opens as a bottom sheet: ' + JSON.stringify(m2));
  const ov = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  ok(!ov, 'phone: no sideways scroll');
  ok(errs.length === 0, 'no page errors (phone)' + (errs.length ? '\n    ' + errs.join('\n    ') : ''));
  await ctx.close();

  console.log('# the Gear section (3.0: pages of this app; gear.html forwards here)');
  ({ ctx, page, errs } = await open(b, { width: 1280, height: 800 }, { 'app.lastTab.gear': 'piano' }, false, env.GEAR_URL));
  const g1 = await page.evaluate(() => ({ active: App.active, at: location.pathname.split('/').pop(), tabs: [...document.querySelectorAll('#tabbar .tabbar-btn')].map(b => b.textContent).join('|'),
    on: (document.querySelector('#tabbar .tabbar-btn.active') || {}).textContent,
    pills: [...document.querySelectorAll('#subnav .subtab')].map(b => b.textContent).join('|'), tag: (document.querySelector('.brand .tag') || {}).textContent, ver: App.version.split('.').slice(0, 2).join('.'),
    title: document.title, manifest: document.querySelector('link[rel=manifest]').getAttribute('href'),
    panels: [...document.querySelectorAll('main > .panel')].map(p => p.id.slice(6)).sort().join('|') }));
  ok(g1.active === 'modxwave' && g1.at === 'index.html' && g1.on === 'Gear' && g1.pills === 'MODX Wave|Live sets|Helix|Beat Pad|MIDI', 'an old Gear link opens soundLAB on Gear > MODX Wave (a stored page that is no Gear page is not used): ' + JSON.stringify(g1));
  ok(g1.tabs === 'Practice|Guitar|Keys|Voice|Songs|Gear' && g1.tag === g1.ver && /^soundLAB/.test(g1.title) && g1.manifest === 'manifest.webmanifest', 'it is soundLAB: its tabs, name and manifest: ' + JSON.stringify(g1));
  ok(g1.panels === 'beatpad|chart|chords|fretboard|helix|jam|liveset|midihub|modxwave|notation|pads|piano|practiceplan|quiz|settings|shed|songs|tab|theory|tuner|vocal', 'one panel per page of the app, plus Settings (21): ' + g1.panels);
  const sub = async label => { await page.click('#subnav .subtab:has-text("' + label + '")'); await page.waitForTimeout(150); return page.evaluate(() => App.active); };
  ok(await sub('Helix') === 'helix' && await sub('Beat Pad') === 'beatpad' && await sub('MIDI') === 'midihub' && await sub('Live sets') === 'liveset' && await sub('MODX Wave') === 'modxwave', 'Helix, Beat Pad, MIDI, Live sets and back to MODX Wave');
  ok(await page.evaluate(async () => { App.switchTo('songs'); await new Promise(r => setTimeout(r, 120)); return App.active === 'songs' && (document.querySelector('#tabbar .tabbar-btn.active') || {}).textContent === 'Songs'; }), 'a practice page asked for from a Gear page opens: one app');
  ok(errs.length === 0, 'no page errors (Gear)' + (errs.length ? '\n    ' + errs.join('\n    ') : ''));
  await ctx.close();
  await b.close();
  console.log(fails ? '\nFAILED: ' + fails : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
