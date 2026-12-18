// GEAR (2.6.2, the owner's "like studio used to be"): one app, two spaces.
// Practice = Learn, Guitar, Keys, Play, Train; Gear = the Synth tab and
// Helix. The tab bar's last button crosses over and back from the same spot;
// a page of the other space (a link, Back, a stored tab) crosses by itself.
const { chromium } = require('playwright');
const env = require('./env');
const URL = env.URL;
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;
async function open(browser, opts, seed) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((seed) => {
    if (sessionStorage.getItem('seeded')) return; // a reload keeps what the app wrote
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('guitarlab.help.seen', 'true'); localStorage.setItem('guitarlab.help.done', 'true'); localStorage.setItem('guitarlab.qz.landed', 'true');
    for (const k in seed) localStorage.setItem('guitarlab.' + k, JSON.stringify(seed[k]));
  }, seed || {});
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() !== 'error') return; const u = (m.location() && m.location().url) || ''; if (/Failed to load resource/.test(m.text()) && !/127\.0\.0\.1/.test(u)) return; errs.push('console: ' + m.text()); });
  await page.goto(URL);
  await page.waitForFunction(() => window.App && App.active);
  await page.waitForTimeout(200);
  return { ctx, page, errs };
}
// what the bar shows now (the visible one: top on wide screens, bottom on phones)
const bar = () => {
  const vis = el => el && getComputedStyle(el).display !== 'none';
  const tb = vis(document.getElementById('tabbar')) ? document.getElementById('tabbar') : document.getElementById('tabbar-m');
  const btns = [...tb.querySelectorAll('.tabbar-btn')];
  const sw = tb.querySelector('.tabbar-space');
  return {
    bar: tb.id, active: App.active, space: App.space,
    tabs: btns.map(b => b.textContent.trim()).join('|'),
    on: (tb.querySelector('.tabbar-btn.active') || {}).textContent || '',
    pills: document.getElementById('subnav').hidden ? '' : [...document.querySelectorAll('#subnav .subtab')].map(b => b.textContent.trim()).join('|'),
    sw: sw ? { to: sw.dataset.space, label: sw.getAttribute('aria-label'), last: btns[btns.length - 1] === sw } : null,
    shown: (document.querySelector('main > .panel.active') || {}).id || ''
  };
};
const tap = async (page, label) => {
  await page.evaluate((label) => {
    const vis = el => el && getComputedStyle(el).display !== 'none';
    const tb = vis(document.getElementById('tabbar')) ? document.getElementById('tabbar') : document.getElementById('tabbar-m');
    const b = [...tb.querySelectorAll('.tabbar-btn')].find(x => x.textContent.trim() === label);
    if (b) b.click(); else throw new Error('no tab ' + label);
  }, label);
  await page.waitForTimeout(150);
  return page.evaluate(bar);
};

(async () => {
  const b = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });

  console.log('# desktop: Practice, then over to Gear and back');
  let { ctx, page, errs } = await open(b, { viewport: { width: 1280, height: 800 } });
  let s = await page.evaluate(bar);
  ok(s.space === 'practice' && s.active === 'quiz' && s.tabs === 'Learn|Guitar|Keys|Play|Train|Gear' && s.on === 'Learn', 'Practice: five tabs, then Gear: ' + J(s));
  ok(s.sw && s.sw.to === 'gear' && s.sw.last && /Synth tab and Helix/.test(s.sw.label), 'the last button crosses to Gear and says what is there: ' + J(s.sw));
  s = await tap(page, 'Guitar');
  ok(s.active === 'fretboard' && s.pills === 'Neck|Tab|Notation', 'Guitar: Neck | Tab | Notation, no Helix: ' + J(s));
  await tap(page, 'Learn');
  // the crossing slides in from the right; the class is gone after the slide
  const cross = await page.evaluate(async () => {
    const sw = document.querySelector('#tabbar .tabbar-space'); sw.click();
    const html = document.documentElement, p = document.querySelector('main > .panel.active');
    const o = { cls: html.classList.contains('space-in-r'), anim: getComputedStyle(p).animationName, tabAnim: getComputedStyle(document.getElementById('tabbar')).animationName };
    await new Promise(r => setTimeout(r, 600));
    o.after = html.classList.contains('space-in-r') || html.classList.contains('space-in-l');
    return o;
  });
  s = await page.evaluate(bar);
  ok(s.space === 'gear' && s.active === 'deck' && s.shown === 'panel-deck' && s.tabs === 'Synth|Helix|Practice' && s.on === 'Synth' && s.pills === 'Deck|Live|Hub',
    'Gear: the Synth tab (Deck | Live | Hub) and Helix, the Deck first: ' + J(s));
  ok(s.sw && s.sw.to === 'practice' && s.sw.last, 'the same spot goes back to Practice: ' + J(s.sw));
  ok(cross.cls && cross.anim === 'space-in-r' && cross.tabAnim === 'space-in-r' && !cross.after, 'the page and the tab bar slide in from the right, then the slide is over: ' + J(cross));
  s = await tap(page, 'Helix');
  ok(s.active === 'helix' && s.shown === 'panel-helix' && s.on === 'Helix' && s.pills === '', 'Helix is its own tab in Gear (one page, no pills): ' + J(s));
  s = await tap(page, 'Practice');
  const back = await page.evaluate(() => document.documentElement.classList.contains('space-in-l'));
  ok(s.space === 'practice' && s.active === 'quiz' && s.on === 'Learn' && back, 'Practice brings back the last practice page, sliding in from the left: ' + J(s));
  s = await tap(page, 'Gear');
  ok(s.space === 'gear' && s.active === 'helix', 'Gear brings back the last gear page (Helix): ' + J(s));
  await tap(page, 'Practice');
  await tap(page, 'Keys');

  console.log('# a page of the other space crosses by itself');
  await page.evaluate(() => App.switchTo('midihub')); await page.waitForTimeout(150);
  s = await page.evaluate(bar);
  ok(s.space === 'gear' && s.active === 'midihub' && s.on === 'Synth' && s.pills === 'Deck|Live|Hub', 'App.switchTo(the Hub) from Keys lands in Gear on the Synth tab: ' + J(s));
  await page.evaluate(() => { App.ctx(true); }); await page.waitForTimeout(120);
  const go = await page.evaluate(() => !!document.querySelector('#cx-go [data-cxgo="fretboard"]'));
  if (go) { await page.click('#cx-go [data-cxgo="fretboard"]'); await page.waitForTimeout(200); }
  s = await page.evaluate(bar);
  ok(go && s.space === 'practice' && s.active === 'fretboard' && s.on === 'Guitar', '"Use <key> on Neck" in the key menu goes back over to Practice: ' + J(s));

  console.log('# Back walks across the spaces');
  await page.evaluate(() => App.switchTo('quiz')); await page.waitForTimeout(100);
  await tap(page, 'Gear'); await tap(page, 'Synth');
  await page.evaluate(() => App.switchTo('liveset')); await page.waitForTimeout(150);
  await page.evaluate(() => history.back()); await page.waitForTimeout(300);
  const b1 = await page.evaluate(bar);
  await page.evaluate(() => history.back()); await page.waitForTimeout(300);
  const b2 = await page.evaluate(bar);
  ok(b1.active !== 'liveset' && b1.space === 'gear', 'Back from Live goes to the gear page before it, still in Gear: ' + J([b1.active, b1.space]));
  await page.evaluate(() => history.back()); await page.waitForTimeout(300);
  const b3 = await page.evaluate(bar);
  ok([b2, b3].some(x => x.space === 'practice' && x.active === 'quiz' && x.tabs === 'Learn|Guitar|Keys|Play|Train|Gear'), 'Back keeps going, over to Practice and home: ' + J([b2.active, b2.space, b3.active, b3.space]));

  console.log('# Settings over a gear page');
  await page.evaluate(() => App.switchTo('deck')); await page.waitForTimeout(150);
  await page.click('#settings-btn'); await page.waitForTimeout(200);
  const st1 = await page.evaluate(bar);
  ok(st1.active === 'settings' && st1.space === 'gear' && st1.tabs === 'Synth|Helix|Practice' && st1.on === '', 'Settings opens over Gear; the Gear tabs stay, none is current: ' + J(st1));
  await page.click('#settings-btn'); await page.waitForTimeout(200);
  const st2 = await page.evaluate(bar);
  ok(st2.active === 'deck' && st2.space === 'gear' && st2.on === 'Synth', 'closing Settings goes back to the Deck in Gear: ' + J(st2));
  await page.click('#settings-btn'); await page.waitForTimeout(200);
  const st3 = await tap(page, 'Practice');
  ok(st3.active !== 'settings' && st3.space === 'practice' && st3.shown === 'panel-' + st3.active, 'the crossing button works from Settings too: ' + J(st3));

  console.log('# stored: the last page per space, nothing of the Studio');
  const keys = await page.evaluate(() => ({ g: localStorage.getItem('guitarlab.app.lastTab.gear'), p: localStorage.getItem('guitarlab.app.lastTab.practice'),
    space: localStorage.getItem('guitarlab.app.space'), studio: localStorage.getItem('guitarlab.app.tabStudio'), tab: localStorage.getItem('guitarlab.app.tab') }));
  ok(keys.g === '"deck"' && /^"(quiz|fretboard|piano|chords|theory|practiceplan)"$/.test(keys.p) && keys.space === null && keys.studio === null,
    'app.lastTab.gear / .practice hold a page of their space; the Studio keys app.space / app.tabStudio are never written: ' + J(keys));
  await page.evaluate(() => App.setSpace('studio')); await page.waitForTimeout(100);
  ok(await page.evaluate(() => App.space) === 'practice', 'there is no Studio space: setSpace("studio") does nothing');

  console.log('# a reload on a Live set stays on stage');
  await page.evaluate(() => App.switchTo('liveset')); await page.waitForTimeout(200);
  await page.reload(); await page.waitForFunction(() => window.App && App.active); await page.waitForTimeout(150);
  const r1 = await page.evaluate(bar);
  const slid = await page.evaluate(() => document.documentElement.classList.contains('space-in-r') || document.documentElement.classList.contains('space-in-l'));
  ok(r1.active === 'liveset' && r1.space === 'gear' && r1.tabs === 'Synth|Helix|Practice' && r1.on === 'Synth' && !slid, 'the app opens again on Live, in Gear, without a slide: ' + J(r1));
  ok(errs.length === 0, 'no page errors (desktop)' + (errs.length ? '\n    ' + errs.join('\n    ') : ''));
  await ctx.close();

  console.log('# coming from 2.5.9: Helix remembered under Guitar, a Synth page remembered');
  ({ ctx, page, errs } = await open(b, { viewport: { width: 1280, height: 800 } }, { 'app.tab': 'piano', 'app.gtab.ginst': 'helix', 'app.gtab.gsynth': 'liveset' }));
  s = await tap(page, 'Guitar');
  const said = await page.evaluate(() => { const t = document.getElementById('app-toast'); return t && !t.hidden ? t.textContent : ''; });
  ok(s.active === 'fretboard' && s.space === 'practice' && /Helix is in Gear now/.test(said), 'Guitar opens the Neck and says where Helix went: ' + J([s.active, said]));
  s = await tap(page, 'Gear');
  ok(s.active === 'liveset' && s.space === 'gear', 'the first Gear tap opens the Synth page used last (Live): ' + J(s));
  ok(errs.length === 0, 'no page errors (2.5.9 profile)' + (errs.length ? '\n    ' + errs.join('\n    ') : ''));
  await ctx.close();

  console.log('# phones');
  for (const w of [390, 360]) {
    ({ ctx, page, errs } = await open(b, { viewport: { width: w, height: 800 }, isMobile: true, hasTouch: true }));
    const fit = () => page.evaluate(() => {
      const tb = document.getElementById('tabbar-m'), r = tb.getBoundingClientRect();
      const btns = [...tb.querySelectorAll('.tabbar-btn')];
      const tops = btns.map(x => Math.round(x.getBoundingClientRect().top));
      return { n: btns.length, oneRow: tops.every(t => t === tops[0]), bottom: Math.round(r.bottom) === innerHeight,
        clipped: btns.filter(x => { const sp = x.querySelector('span'); return sp && sp.scrollWidth > sp.clientWidth + 1; }).map(x => x.textContent),
        over: document.documentElement.scrollWidth > innerWidth, minW: Math.round(Math.min.apply(null, btns.map(x => x.getBoundingClientRect().width))) };
    });
    const p1 = await fit();
    ok(p1.n === 6 && p1.oneRow && p1.bottom && p1.clipped.length === 0 && !p1.over && p1.minW >= 44, w + ' px Practice: six buttons along the bottom in one row, no label cut: ' + J(p1));
    // the page width is read every few ms while the slide runs (it used to stick out 20 px)
    await page.evaluate(() => { window.__wide = { max: 0, n: 0 }; window.__wideT = setInterval(() => { __wide.max = Math.max(__wide.max, document.documentElement.scrollWidth); __wide.n++; }, 8); });
    await page.tap('#tabbar-m .tabbar-space'); await page.waitForTimeout(400);
    const wide = await page.evaluate(() => { clearInterval(window.__wideT); return window.__wide; });
    ok(wide.n > 5 && wide.max <= w, w + ' px: the slide never makes the page scroll sideways: ' + J(wide));
    const p2 = await fit(); s = await page.evaluate(bar);
    ok(p2.n === 3 && p2.oneRow && p2.clipped.length === 0 && !p2.over && s.space === 'gear' && s.tabs === 'Synth|Helix|Practice', w + ' px Gear: Synth, Helix, Practice: ' + J([p2, s.tabs]));
    await page.tap('#tabbar-m .tabbar-space'); await page.waitForTimeout(400);
    s = await page.evaluate(bar);
    ok(s.space === 'practice' && s.active === 'quiz', w + ' px: the same spot goes back: ' + J([s.space, s.active]));
    ok(errs.length === 0, 'no page errors (' + w + ' px)' + (errs.length ? '\n    ' + errs.join('\n    ') : ''));
    await ctx.close();
  }

  console.log('# reduced motion: no slide');
  ({ ctx, page, errs } = await open(b, { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }));
  const rm = await page.evaluate(() => { document.querySelector('#tabbar .tabbar-space').click(); return getComputedStyle(document.querySelector('main > .panel.active')).animationName; });
  ok(rm === 'none' && await page.evaluate(() => App.space) === 'gear', 'with reduced motion the crossing does not slide: ' + rm);
  await ctx.close();

  await b.close();
  console.log(fails ? '\nFAILED: ' + fails : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
