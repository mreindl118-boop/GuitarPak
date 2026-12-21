# soundLAB Gear as soundLAB's panel (2.8.0)

The owner, 2026-12-19: "Gear needs to be a panel extension of soundLAB, not a whole
separate app. I want it to work like a detachable thing where I can open and close
each from their own source, they bind together when both open and work together, and
then work together without structural overlap."

What that became:

| His words | In the app |
|---|---|
| a panel extension of soundLAB | The last button of soundLAB's tab bar, **Gear**, opens soundLAB Gear inside the soundLAB window, on the right, under the one top bar. |
| detachable | The panel's arrow button pops Gear out into its own window. "Dock in soundLAB" in that window, or soundLAB's Gear button, puts it back. |
| open and close each from their own source | soundLAB has its icon, Gear has its icon (gear.html, since 2.7.3). Each opens alone. Closing the panel does not close soundLAB; closing soundLAB's window does not stop a Gear window. |
| they bind together when both open | Gear started from its icon while soundLAB is on screen (or the other way round) closes its window and becomes soundLAB's panel. |
| without structural overlap | Bound, there is one top bar, one key menu, one Settings, one metronome, one sound per key, one pedal target, one Hear input, one Follow Spotify. |

Files: `js/bind.js` (both pages), `js/geardock.js` (soundLAB only), the docked parts of
`js/app.js`, the 2.8.0 block of `css/style.css`. Suite `geardock`.

## The two documents

soundLAB Gear is still its own page, `gear.html` (`window.SL_APP = 'gear'`), with its own
manifest and icon. The panel is an **iframe of gear.html** inside `index.html`. Nothing of
Gear's code runs in soundLAB's document: closed, the panel costs nothing, and closing it
REMOVES the frame (Gear is closed, its MIDI ports are free), it is not hidden.

`App.docked` (js/app.js) is true in a gear.html whose parent is soundLAB. gear.html sets
`html.sl-docked` in a head script, before the first paint. Docked, Gear has:

- a slim header: the GEAR badge, its tabs, Help, pop out (`#gd-pop`), close (`#gd-close`),
  and its page buttons under it. The header is ONE row at every panel width, for two Gear
  tabs or more (css/style.css, the `html.sl-docked` block): the badge and the buttons keep
  their size and the tabs share what is left. A narrower panel first shows the tabs that
  are not open by their icon alone (two tabs: from 470 px down; three or more: from 540),
  then tightens the row (430), and before anything would wrap, the tab strip scrolls
  sideways. A tab keeps its name as `title` and `aria-label` (populateNav). Three tabs fit
  the narrowest panel (380 px) with a few pixels to spare; a fourth needs a new look at it;
- no wordmark, key chip, Settings, Lights, metronome button, context bar, bottom tab bar
  or footer, no Back guard (its entries would land in soundLAB's history), no update
  banner and no welcome tour of its own;
- `App.switchTo('settings' | a sheet)` and `App.ctx(true)` open **soundLAB's** (host()).

Same origin, so the two share one store. What soundLAB's one bar sets reaches the other
document by `storage` events: key, scale, mode, tempo, time signature (2.7.3), and since
2.8.0 the theme, accent, master volume, Scale Lock, the Help level, the note colors
(js/app.js), Key Bend and its strength, and the keyboard input picked in Settings
(js/midi.js).

Same origin also means the docked Gear shares soundLAB's **main thread**. A popped-out
Gear window is opened with `noopener`: its own process.

## Layout (js/geardock.js `layout()`)

| Window width | Mode | What it looks like |
|---|---|---|
| >= 1280 px | `gd-split` | The panel sits beside the page. The page keeps >= 900 px (its desktop layout), the panel >= 380 px. Default width min(max(440, 40 % of the window), 1100, window - 900). The divider drags (pointer, arrow keys, Home / End; double-click = default); the share is stored in `gear.dock.frac`. |
| 701 to 1279 px | `gd-over` | A 480 px drawer over the page. |
| <= 700 px | `gd-full` | The panel covers the page. A soundLAB tab, a page switch or Back closes it (`covering()`). No pop-out. |

soundLAB's top bar spans both halves and does not auto-hide while the panel is open. In
`gd-split` the window's own scrollbar would sit beyond the panel and read as Gear's, so it
is hidden and a slim stand-in (`.gd-sb`) at the divider scrolls the page (only where
scrollbars take room). Things fixed to the window (toasts, hints, the remote HUD) keep to
the page's half. A full-screen neck or keyboard takes the page's half. Print hides the dock.

The Gear button (`.tabbar-gear`, drawn by js/app.js `gearHandle()`): `.on` = the panel is
open, `.out` = Gear is in its own window. It is repainted IN PLACE (`App.paintNav`), the
tab bars are never rebuilt for it.

## The bind (js/bind.js, `App.bind`)

Each document of the same site folder (live and beta are two pairs) joins a
BroadcastChannel `'soundlab-bind:' + folder` and holds one Web Lock for its whole life. A
peer that waits for that lock learns the moment the document is gone (closed, crashed,
reloaded) without a heartbeat. Without Web Locks (plain http): a `state` every 20 s, and a
peer silent for 90 s is dropped.

Messages `{t, from, role, born, top, docked, float, lk, visible, canClose, fwd, busy, to?}`:

| t | Meaning |
|---|---|
| `hello` (`fresh`) / `here` | A document started / the answer. |
| `state` | `visible`, `fwd` or `busy` changed. |
| `touch` | The pointer or a key went down there. |
| `bye` | It is leaving. |
| `take` (`to`, `auto`) | soundLAB to a Gear window: close, you are my panel now. `auto` = nobody pressed anything. |
| `stuck` | That window could not close, or is playing and was not asked by hand. |
| `dockme` | A Gear window's "Dock in soundLAB" button. |

Off (`App.bind.off`): `window.SL_BIND === false` (suites that test the apps apart), no
BroadcastChannel, the claude.ai viewer, a foreign frame. The panel also stays off in the
Android / iOS apps (their MIDI bridge serves the main page only): `App.gearDock.can()`.

### Which Gear window may close itself

The web's rule: a window a script opened, or a window whose session history holds one
document. An app window from its own icon and a pop-up have one entry. A browser tab that
navigated to gear.html has more and may not close. So on a computer a fresh Gear window
puts NO Back guard into history (`noBackGuard()` in js/app.js); phones keep the guard, so a
Gear tab on a phone is never closable. An iPhone / iPad Home Screen app never closes
(`navigator.standalone`). A window the browser refused to close once is never asked again.

### The rules

| Situation | What happens |
|---|---|
| Gear starts from its icon, soundLAB is on screen, the window is wider than 700 px | The Gear window says "Opening inside your soundLAB window…" and closes; the panel opens (the first three times with a line that says how to pop it out). |
| soundLAB starts, or comes back on screen, and finds an idle Gear window | The same. |
| soundLAB is out of sight (minimized, another tab) | Gear stays a window until soundLAB is back on screen. |
| A phone | Never by itself (the panel would cover the page just opened). |
| Gear was popped out (`gear.html#float`, kept in sessionStorage `sl.float`) | It stays a window until someone docks it. |
| A Gear tab that cannot close itself | It is left alone. soundLAB's Gear button shows it as "out" and says: close that window to use Gear here. |
| A second Gear window starts | One Gear: the older closes if it can and is idle. |
| The panel is open and a Gear window starts | The window closes (one Gear). If it cannot close, or it is playing, the panel gives way (`giveWay`), unless the panel is the one playing: then both stay and a line says so. |
| Pop out | `window.open(gear.html#float, '_blank', 'popup=yes,noopener,…')` as a FULL window (2.8.3, see below). The panel closes when the new window's first hello arrives; no hello in 5 s = the browser blocked it, and nothing was lost. |
| soundLAB reloads | The panel comes back (sessionStorage `sl.gd.open`). A fresh soundLAB starts without it. |

With two soundLAB windows, one answers a Gear window: a visible one, then the oldest
(`leader()`).

### Never stop the music by itself

Moving Gear between a window and the panel starts it again: it is another document. So a
Gear that is **busy** is never moved or closed by a rule. Busy (`App.bind.busy()`) = the
Hub's Player plays (`'playing'`), its MIDI clock runs (`'clock'`), Go Live is on
(`'live'`), or a module holds it: `App.bind.busy(tag, true)` (the Beat Pad's transport).

- A busy Gear window answers an automatic `take` with `stuck`.
- A Gear window that just started and finds an older Gear window playing closes itself,
  with a card that says why.
- A press that would move a busy Gear asks once more first (press again within 8 s):
  soundLAB's Gear button, the panel's pop-out arrow, the window's Dock button.
- Closing is always the user's own press: the panel's X, the Gear button, a window's X.

A new Gear module with a transport calls `App.bind.busy(tag, on)`; guard it with
`if (App.bind && App.bind.busy)`.

## Nothing doubled when both are open

| Thing | One of it, how |
|---|---|
| Top bar, key menu, Settings, sheets | soundLAB's (docked Gear routes to `window.parent.App`). |
| Sound per key | Gear reports what its Hub forwards to the synth (`SLMidiHub.api.forwarding()`: `'lumi'` = LUMI plays on a Synth page, `'all'` = Thru, `''` with "App voice" on). soundLAB keeps its own keyboard sound quiet for exactly those notes: `App.midi.muteFrom('gear', /lumi/i)` / `App.midi.mute('gear', true)`. |
| The pedal (js/remote.js) | It fires in the document that was touched last (`App.bind.mine()`; soundLAB until Gear is touched). |
| Hear input (js/audioin.js) | Sounds in soundLAB only while soundLAB is open (`owner()`); Gear's meters go on. |
| Follow Spotify (js/nowplaying.js) | A docked Gear does not follow by itself; the key arrives through the store. |
| LUMI lights | Gear never sends to a LUMI (2.7.6). |

## API

- `App.bind {id, role, docked, off, base, float, list(role), owner(), mine(), leader(),
  canClose(), send(t, extra), on(t, fn), busy(tag?, on?), leave()}`; bus `'bind'`
  `{practice, gear, owner}` when the picture changes. `on()` also has `'new'` (a peer
  appeared) and `'gone'`.
- `App.gearDock {can(), state() {open, floating, mode}, open(page?), close(), toggle(),
  popOut(), canPop(), covering(), layout(), frame()}`; bus `'geardock'` `{open, mode}`.
- In soundLAB, `App.openApp('gear', page)` and `App.switchTo(<a Gear page>)` open the panel
  at that page (MOVED rows with `dock: true`). Songs' "Play on synth" does the same.
- Test hooks: `App.bind._t()`, `App.gearDock._t()`, `window.SL_BIND_CLOSE_MS` (how long a
  taken window shows its line; 380 ms), `window.SL_BIND = false`.

## The popped-out window is a full window (2.8.3)

The owner, after using the panel: "the gear panel works as intended but I need it to be a full
window size capable as pop out, not a sidebar". Until 2.8.2 the arrow opened `gear.html#float` at
the panel's place and size: a strip over soundLAB's right side that read as the sidebar with a
title bar on it. Now `popBox()` (js/geardock.js) asks for:

1. where the last popped-out Gear window was left, at its size: `gear.float.box` in the shared
   store, kept by that window (js/bind.js, `FLOAT && TOP`);
2. else soundLAB's own window, 32 px in from its corner and 32 px smaller (`CASCADE`), the way a
   new window cascades. soundLAB's corner stays in sight on purpose: on Windows, Chrome counts a
   window that another one covers COMPLETELY as hidden, and soundLAB stops what it stops when
   hidden (the metronome, Jam, a Keys lesson, a Voice take). A window he moves over it himself
   is his own doing.

At least 480 x 560. The window is still `popup=yes,noopener`: the system's own buttons resize,
maximize and move it, and the browser keeps a window that would land off every screen on one.

THE BOX IS THE WINDOW: `{x, y, w, h}` = its corner and its OUTER size (`screenX`, `screenY`,
`outerWidth`, `outerHeight`), the units `window.moveTo` / `resizeTo` use. window.open's `width` /
`height` mean the page's size in the spec, but Chromium makes the window from them its own way per
kind of window (measured 2026-12-21 with real windows on Linux: a pop-up of an app window asked
1200 x 700 got a 1200 x 700 WINDOW, a pop-up of a browser tab a 1200 x 734 window with a 643 px
page). So `popOut()` also leaves the box it asked for in `gear.float.want` `{x, y, w, h, t}`, and
the new window, if it came out another size or place, resizes and moves itself to that box ONCE
(js/bind.js; `want` is cleared at once and is too old after 20 s, so a reload never moves it).
Without that, a window would shrink or grow by its frame on every pop out.

KEEPING THE BOX: every 1.5 s while the window is on screen (moving a window fires no event) and
300 ms after a resize; never while it is hidden or minimized (a minimized corner reads -32000 on
Windows), never on `pagehide`, and only when a second read 400 ms later says the same: a closing
window reads its page's box for a moment (measured: 56 px lower and 56 px shorter), and a box kept
then made every next window smaller. A box no window can have (a corner at -20000 or beyond, or
smaller than 200 px) is not used: soundLAB's window, cascaded, instead.

Real windows are checked by `popout-full.js` (the owner's project files,
Music-Studio/soundlab/gear-app/tools/, beside realapp.js): an app window and a browser tab, pop
out, resize, dock and pop out four times over. NEVER start that browser with `--window-size` or
`--window-position`: Chromium gives those to EVERY window it opens, window.open's pop-ups too.

## Left as it was, on purpose

A click in the other half blurs this one. Everything that acts on blur still does: the
Helix page disarms its output, held notes are flushed, the performance player pauses, the
Deck drains held momentary buttons. Those are safety and stuck-note rails, and two windows
side by side behaved the same before. If the Helix Arm dropping on a click in soundLAB's
half gets in the owner's way, that is a question for him, not a silent change.

## Tests

Suite `geardock` (tests/geardock.test.js). Notes for whoever extends it:

- A window "started from its icon" is a tab the BROWSER opens at the address: CDP
  `Target.createTarget({url, browserContextId})` (helper `icon()`). It has one history
  entry and may close itself. A `page.goto()` page has two or three and may not: that is
  the "browser tab with history".
- That stand-in was checked against REAL app windows (2026-12-19: the full Chromium with a
  screen, `chrome --app=<address>` started twice on one profile, so the second start is
  handed to the running browser, as two desktop icons do). A Gear app window has one
  history entry, closes itself about half a second after it opens and shows in soundLAB's
  panel, whichever of the two starts first; pop out and "Dock in soundLAB" work between
  real windows; a browser tab opened from outside at Gear's address (one history entry)
  moves in the same way. soundLAB's own window has two entries (its Back guard) and never
  closes itself.
- Chromium is started without `--hide-scrollbars`, for the stand-in scrollbar.
- A noopener pop-up's first blank document throws on storage access: init scripts guard it.
- Wait for what must happen (`waitForFunction`, the window's close event); a fixed pause is
  only for what must NOT happen.
- Suites that test the two apps apart set `window.SL_BIND = false` (suite `gear`).
- The header checks ("ONE row") add a stand-in third tab to the docked tab bar by hand:
  `App.addPage` makes a soundLAB tab, never a Gear one. No check counts the Gear tabs, so a
  new Gear tab (the Beat Pad) does not break this suite.
