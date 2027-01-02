# The MODX Wave page (3.1, faders since 3.2)

Gear > MODX Wave (page id `modxwave`, prefix `mw-`). It shows the sound a Yamaha MODX / MONTAGE has right now as one
wave and one note, and shapes it by pulling them.

**Why:** the owner built a Windows program, MODX Wave, that does this beside soundLAB. On 2026-12-31 he wrote: "fix
soundlab so that this is the gold standard". So this page works and looks like that program, and it is meant to take the
place of the sound part of the Synth page. It was tried on the real MODX on 2027-01-01 (see the end). What the Synth page
does beyond it moves over step by step, each step with the owner's yes.

## What is on it

| Part of the page | What it does |
|---|---|
| Head | The sound's name (a press opens Sounds), which way it goes (straight over MIDI, or through the app), Details, Undo (hold = everything), Compare (before / after), Read again, Freeze |
| One wave | Five dots: weight (Low), movement (Filter depth), brightness (Cutoff), edge (Resonance), shimmer (Variation). Up = more |
| How a note starts and ends | start (Attack), ring-out (Release), distance (Reverb). With the MODX's audio in this computer: the last 4 seconds as they sounded |
| Pitch, Super Knob | Pitch in octaves or half steps; every Part moves by the same amount, so the distance between them stays |
| Synth waves | Ten plain waves for the Elements of a sampled Part, "Original" brings its own back, "Add" puts a synth sound into a free Part. Only straight over MIDI |
| Faders | EQ, Filter, Filter envelope, Envelope, Portamento, each group with a little picture of what it does. See "The faders" |
| Scenes | Eight, each with its own shape. Tap = go there. Hold = keep the present shape in it (only straight over MIDI) |
| Room | Every Part is a ball: nearer to you = louder, left / right = Pan, its ring = Reverb. Double tap = asleep (muted). Balls that would lie on each other stand side by side: how near one is always says how loud it is, left / right is then only nearly its Pan, and many of them get smaller |
| Build | Which keys play which Part, asleep / awake, add a sound, swap one, take one out |
| Sounds | All 2,227 factory sounds by kind and by name, My sounds (the User banks), "Back to" the last one |
| Inside | Three live pictures: made of, last 4 seconds, space. They need the MODX's audio |
| Keys | The 88 keys with a bar per Part, the LUMI's two octaves (drag its tag or use the arrows). A press plays the key |
| Details | Every setting as a slider or switch, for the whole sound or one Part |

One Part alone: touch its ball, its bar or its chip. The page then takes that Part's colour.
Put back: right-click, a double tap, or Delete on a handle. Shift = fine. A mouse wheel turns only what was pressed before.

What the hand just did is one sentence: in the foot, and beside the sound's name while the foot is out of sight (`low`). A
green tick behind it = the MODX has it. "The MODX kept its own value" takes its place and is never followed by a tick.
A frame around a handle shows only for who uses the keys (`byhand` = the last thing was a mouse or a finger).

## The faders

The owner, 2027-01-01: "eq faders add them to the app", "envelope portamento and filter faders". He asked for what stands on
the front of a synthesizer, so they look and work like that, and they are always in sight: no extra page, no switch.

| Group | The whole sound | One Part picked |
|---|---|---|
| EQ | Master EQ: Low, Low mid, Mid, High mid, High (12 dB up and down) | Part EQ: Low, Mid, High (its own, 32 steps up and down) |
| Filter | Cutoff, Resonance of every Part that sounds | that Part's |
| Filter envelope | Depth, Attack, Decay, Sustain, Release | that Part's |
| Envelope | Attack, Decay, Sustain, Release | that Part's |
| Portamento | its switch and its time, one fader for both | that Part's |

- **No settings of their own.** A fader, the dot on the wave and the line in Details are the same setting (`X.value`,
  `X.grab`). One moves, the others follow, and a fader and its dot light up together. `FADERS` in `js/modxwave.js` is the
  list; the groups with a Part's and a whole sound's row have both in the page and show one.
- **A pull is relative:** every Part moves by the same amount, so what is different between them stays. A click on the line
  beside the knob goes there, in the same way. One pull or click = one Undo.
- **Portamento:** all the way down = off (the switch `glide`; the time stays as it is), above that = on with that time
  (`glideTime`, 1-127). Both go in one pull, so one Undo takes both back. In the MODX Wave program this is Glide.
- **A finger takes a fader only by its knob** (a little bigger than it looks). Beside it the page scrolls: the faders are
  high, and a page that cannot be scrolled there is a trap. A mouse takes it anywhere.
- **The pictures** (`SLModxPaint.mini`) show more or less, not Hertz or seconds, like the note beside the wave.
- **Where they stand:** from 1120 px one row under the wave and the Room, and the wave is as high as leaves room for them;
  below that two rows, on a phone one group under the other. Below 900 px the Room is far away, so the faders have a line
  of their own with whose they are and a button for every Part.
- **Two switches of the MODX can make a fader silent**, and soundLAB neither reads nor changes them: the Performance's
  Portamento switch (30 40 3A) and the Master EQ's (30 45 14). Both are on in a new sound.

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
- Writing: the newest value of a setting only, 4 ms apart. Every change is read back 0.26 s later, before any other
  question that waits: "Checked on the MODX" once all of them came through, or "The MODX kept its own value".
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
| `modxfaders` | The faders with a mouse, the keys, a finger and through the program; that no ball and no word lies on another, in five sizes of window. `node tests/modxfaders.test.js mouse` (or `finger`, `roomy`, `app`) runs one part |

The last four share `tests/modxwave-kit.js`. `SL_SLOW=4 node tests/modxlink.test.js` runs one on a processor four times
slower: what only works on a fast machine shows there.

`tests/real-modx.js` is no suite: it is the check on the owner's studio PC, with his yes. It opens the published beta in a
Chrome of its own (an empty profile, deleted at the end), pulls Cutoff a little with a real mouse, uses Compare and Undo,
and compares every value: through the program, then straight over MIDI, then read again from the MODX. It plays no note,
loads no sound, picks no Scene, stores nothing. It is one file without anything to install (`node real-modx.js --out
<folder> --pause <midi-pause.txt>`); `node tests/real-modx.js --fake` runs it against the stand-ins.

## Tried on the real MODX

2027-01-01, `tests/real-modx.js` on the owner's PC (3.1.1, MODX8+ behind the MIDI box), 15 of 16: the page finds the MODX
Wave program in time, takes the sound from it and keeps the promise with MIDI connected (nothing sent in 5 seconds); alone
it finds the MODX, reads the sound, and a pull at Cutoff, its check, Compare and Undo work, every value as before. The one
that failed was not the page: another device on the same MIDI box switched the MODX to its first sound in the middle (a
Helix sends Program Change 0 when it is switched on, and unsaved edits are lost with it: switch it on first).

Not tried yet: a pull through the program, a pull with a switch in it (Portamento), and the two silent switches named under
"The faders". Scenes, loading a sound and "Back to" are the owner's to try: they can overwrite what was not stored.
