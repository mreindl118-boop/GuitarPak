# The MODX Wave page (3.1)

Gear > MODX Wave (page id `modxwave`, prefix `mw-`). It shows the sound a Yamaha MODX / MONTAGE has right now as one
wave and one note, and shapes it by pulling them.

**Why:** the owner built a Windows program, MODX Wave, that does this beside soundLAB. On 2026-12-31 he wrote: "fix
soundlab so that this is the gold standard". So this page works and looks like that program, and it is meant to take the
place of the sound part of the Synth page. The Synth page stays until this one was tried on the real MODX.

## What is on it

| Part of the page | What it does |
|---|---|
| Head | The sound's name (a press opens Sounds), which way it goes (straight over MIDI, or through the app), Details, Undo (hold = everything), Compare (before / after), Read again, Freeze |
| One wave | Five dots: weight (Low), movement (Filter depth), brightness (Cutoff), edge (Resonance), shimmer (Variation). Up = more |
| How a note starts and ends | start (Attack), ring-out (Release), distance (Reverb). With the MODX's audio in this computer: the last 4 seconds as they sounded |
| Pitch, Super Knob | Pitch in octaves or half steps; every Part moves by the same amount, so the distance between them stays |
| Synth waves | Ten plain waves for the Elements of a sampled Part, "Original" brings its own back, "Add" puts a synth sound into a free Part. Only straight over MIDI |
| Scenes | Eight, each with its own shape. Tap = go there. Hold = keep the present shape in it (only straight over MIDI) |
| Room | Every Part is a ball: nearer to you = louder, left / right = Pan, its ring = Reverb. Double tap = asleep (muted) |
| Build | Which keys play which Part, asleep / awake, add a sound, swap one, take one out |
| Sounds | All 2,227 factory sounds by kind and by name, My sounds (the User banks), "Back to" the last one |
| Inside | Three live pictures: made of, last 4 seconds, space. They need the MODX's audio |
| Keys | The 88 keys with a bar per Part, the LUMI's two octaves (drag its tag or use the arrows). A press plays the key |
| Details | Every setting as a slider or switch, for the whole sound or one Part |

One Part alone: touch its ball, its bar or its chip. The page then takes that Part's colour.
Put back: right-click, a double tap, or Delete on a handle. Shift = fine. A mouse wheel turns only what was pressed before.

## Files

| File | What |
|---|---|
| `js/modx-wire.js` | `SLModxWire`, pure: the settings with their addresses, the only bytes that may go out (`allowed()`), `engine()` = reads and writes one setting at a time, `hands()` = pulls, Undo, Compare, Scenes, waves, `link()` = the app's side |
| `js/modx.js` | `App.modx`: picks the way and gives both the same face. Bus event `modx` |
| `js/modx-look.js` | `SLModxLook`, pure: the arithmetic of the pictures (one wave out of the sound, its overtones, what a setting does to it) |
| `js/modx-paint.js` | `SLModxPaint`: only paint |
| `js/modxwave.js`, `css/modxwave.css` | The page |
| `data/modx-performances.json` | The factory names (2,227) and, in `kinds`, their kinds |

The two pure files are ports of the program's own rules, which were tried on the real instrument. Keep them the same.

## Two ways to the instrument

**Straight over MIDI** (`App.modx.via === 'midi'`). Over the port `js/rig.js` knows as a MODX, only while the page is on
screen and only in the window that drives the gear.

- Reading: about 650 small questions, at most three on their way at once, so a LUMI key never waits longer than about
  10 ms behind them. Every few seconds it asks again whether it is still the same sound and Scene. A dump that another
  program asked for is left alone until it is over.
- Writing: the newest value of a setting only, 4 ms apart. Every change is read back 0.26 s later: "Checked on the
  MODX", or "The MODX kept its own value".
- Nothing can be moved while a sound is being read for the first time or while Compare shows "before".
- It never sends STORE, a System setting or an address that is not in the list. It never asks for a permission by itself.

**Through the MODX Wave program** (`via === 'link'`), when it answers on the same PC. See the next part.

`App.modx.state()` says why nothing is there: `connect`, `nosysex`, `unsupported`, `none`, `silent`, `other`, `looking`,
`reading`, `paused`. The page shows each as a sentence with a button.

## The link

The program listens on `ws://127.0.0.1:4597` and lets in only pages from the published site. Its rules (version 1) belong
to it; this is what soundLAB does with them.

- **When it connects:** when the page opens; at the start of soundLAB only on a computer where it answered before
  (`mw.link`). Only on Windows and only from the published address. Not there: tried again every 5 s while the page is on
  screen (30 s otherwise), and the page works straight over MIDI meanwhile. The page gives it 0.9 s to answer first, and
  4 s when it is there but its hello is still on the way (a busy computer).
- **The promise:** `{"t":"hello","v":1,"app":"soundLAB","yield":true}` means that soundLAB asks the MODX nothing and
  changes nothing itself. `js/rig.js` then does not even ask "who are you?": it takes the program's word
  (`App.rig.told`). Notes and the tempo clock stay direct. The LUMI plays the Parts the program says the keys play.
- **The Synth, Live sets and MIDI pages** still talk to the MODX themselves. Opening one says hello again with
  `yield: false`; coming back gives the promise again and has the sound read once more (`again`).
- **A pull:** `grab` (a number, a Part or 0 = every Part that is awake, one to three settings), `pull` (how far from the
  start, about 60 a second at most, the last one always), `drop`. One pull is one Undo step, in the program's own list.
- **Its list of settings is used**, with its limits. One this soundLAB does not know is shown under Details > More.
- **`ask`:** a load that would lose something. Its words are shown on the sound itself, and only a second tap within
  8 seconds sends `sure`. Never by itself.
- **It closes:** soundLAB waits about 3 seconds (the program may still hold the MODX), then reads the sound itself.
  **It comes back:** it takes over, unless changes made here are still open. Then a line with "Let it take over" shows.
- **Not in version 1**, so hidden while linked: synth waves, keeping a Scene, taking a Part out, the shapes of the other
  Scenes, the names of the eight knobs.

## The MODX's own sound

Only looked at, never sent to the speakers: `App.audioIn.listen(tag, /modx|montage/i, ask)` in `js/audioin.js` opens the
input whose name is the MODX's. Without a granted permission the page shows "Show the real sound". No such input (an iPad,
the USB cable in another computer): the wave is drawn from the settings, and everything can be moved just the same.

## On an iPad or a phone

Safari and Chrome on iPad have no MIDI, so the page says so. A browser app with Web MIDI works, with the MODX on a USB
camera adapter. From 900 px wide the pictures can be grabbed anywhere; below that only the dots take a finger, so that
the page can still be scrolled.

## Store

`mw.landed` (the Gear section opened here once), `mw.link` (the program answered on this computer), `mw.octaves`,
`mw.own` (names of sounds in the User banks, learned when they were loaded).

## Suites

| Suite | What |
|---|---|
| `modxwire` | The rules in Node, against `tests/fake-modx.js` (a made-up MODX that answers like the measured one) |
| `modxlook` | The arithmetic, in Node |
| `modxwave` | The stage with a real mouse and keys |
| `modxwave-side` | Build, Sounds, Inside, Details, what is missing, phones and tablets with a real finger |
| `modxlink` | Through the program, against `tests/fake-modxwave.js` |

The last three share `tests/modxwave-kit.js`. `SL_SLOW=4 node tests/modxlink.test.js` runs one on a processor four times
slower: what only works on a fast machine shows there.

`tests/real-modx.js` is no suite: it is the check on the owner's studio PC, with his yes. It opens the published beta in a
Chrome of its own (an empty profile, deleted at the end), pulls Cutoff a little with a real mouse, uses Compare and Undo,
and compares every value: through the program, then straight over MIDI, then read again from the MODX. It plays no note,
loads no sound, picks no Scene, stores nothing. It is one file without anything to install (`node real-modx.js --out
<folder> --pause <midi-pause.txt>`); `node tests/real-modx.js --fake` runs it against the stand-ins.

## Still to try on the real MODX

Nothing here was tried on the real one when 3.1.0 was written. First: open the page (the sound's name and Parts are
right), one pull and Undo, a Scene, a sound from the list and "Back to", then the same with the MODX Wave program open.
The program itself never had a real page linked to it either.
