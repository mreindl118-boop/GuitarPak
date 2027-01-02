# The MODX Wave page (3.1; faders 3.2; the one page for the MODX's sound since 3.3; wheels 3.4; the LUMI tab 3.5)

Gear > MODX Wave (page id `modxwave`, prefix `mw-`). It shows the sound a Yamaha MODX / MONTAGE has right now as one
wave and one note, and shapes it by pulling them.

**Why:** the owner built a Windows program, MODX Wave, that does this beside soundLAB. On 2026-12-31 he wrote: "fix
soundlab so that this is the gold standard". So this page works and looks like that program. His plan: keep the older Synth
page until this one works on the real MODX, then take it out. It was tried there on 2027-01-01 (see the end), and since 3.3
the Synth page is gone: "In place of the Synth page" says where everything of it is.

## What is on it

| Part of the page | What it does |
|---|---|
| Head | The sound's name (a press opens Sounds), which way it goes (straight over MIDI, or through the app), Details, Undo (hold = everything), Compare (before / after), Read again, Freeze |
| One wave | Five dots: weight (Low), movement (Filter depth), brightness (Cutoff), edge (Resonance), shimmer (Variation). Up = more |
| How a note starts and ends | start (Attack), ring-out (Release), distance (Reverb). With the MODX's audio in this computer: the last 4 seconds as they sounded |
| What is played | Over the wave: the chord of the keys that are down and how hard the last one was struck; the Parts that sound light up in the Room and over the keys. Beside it how loud the MODX comes in, with "Too loud" and "No sound". See "What is played" |
| Pitch, Super Knob | Pitch in octaves or half steps; every Part moves by the same amount, so the distance between them stays |
| Synth waves | Ten plain waves for the Elements of a sampled Part, "Original" brings its own back, "Add" puts a synth sound into a free Part. Only straight over MIDI |
| Faders | EQ, Filter, Filter envelope, Envelope, Portamento, each group with a little picture of what it does. See "The faders" |
| Scenes | Eight, each with its own shape. Tap = go there. Hold = keep the present shape in it (only straight over MIDI) |
| Room | Every Part is a ball: nearer to you = louder, left / right = Pan, its ring = Reverb. Double tap = asleep (muted). Balls that would lie on each other stand side by side: how near one is always says how loud it is, left / right is then only nearly its Pan, and many of them get smaller |
| Build | Which keys play which Part, asleep / awake, add a sound, swap one, take one out |
| Sounds | All 2,227 factory sounds by kind and by name, My sounds (the User banks), "Back to" the last one |
| Inside | Three live pictures: made of, last 4 seconds, space. They need the MODX's audio |
| LUMI | How a LUMI key feels: Slide, Press and Hit as three lines to pull, and a dot where the finger is. Only there with a LUMI, and the one tab that works without a MODX. See docs/LUMI-ON-THE-SYNTH.md "What a key feels" |
| Keys | The 88 keys with a bar per Part, the LUMI's two octaves (drag its tag or use the arrows). A press plays the key |
| Wheels | Bend, Mod and Expression at the left of the keys, as on the MODX. See "The wheels" |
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
- **Where they stand:** from 1120 px one row under the wave and the Room, and the wave and the faders are as high as leaves
  room for both: in a window from about 785 px high (820 px when it is under 1280 px wide) the faders and their names are
  in sight without scrolling (3.3; the sum is `--mw-tall`, `--mw-rail` and `--mw-rest` in `css/modxwave.css`: a new row on this page comes out of it, suite
  `modxplays` measures it). Lower than that the page scrolls. Below 1120 px two rows, on a phone one group under the other. Below 900 px the Room is far away, so the faders have a line
  of their own with whose they are and a button for every Part.
- **Two switches of the MODX can make a fader silent**, and soundLAB neither reads nor changes them: the Performance's
  Portamento switch (30 40 3A) and the Master EQ's (30 45 14). Both are on in a new sound.

## The wheels (3.4)

The owner, 2027-01-02: "can we add lumi key pitch bend to apply to the mod x pitch wheel? add a pitch wheel and expression
wheel slider". They stand where the MODX has its own: at the left of the keys.

| Wheel | Sends | Let go |
|---|---|---|
| Bend | pitch bend, all the way up = the top of the MODX's own wheel: each Part bends as far as its own sound says (2 half steps in most) | springs back to the middle in a twentieth of a second |
| Mod | CC 1, 0 to 127. What it moves is the sound's business, often vibrato | stays |
| Expression | CC 11, rests at full | stays |

- **They are played, not set.** Nothing in the sound changes, there is nothing for Undo, and through the MODX Wave program
  they go straight over MIDI like the notes do (the promise of "The link" is about questions and settings).
- **To the Parts the keys play**, each on its own channel (docs/LUMI-ON-THE-SYNTH.md "Which channels").
- **They follow.** The MODX's own wheels and pedal turn them, and so does a LUMI key that is slid (Bend), a slider of the MIDI
  page or a saved sound (Mod, Expression). Nothing the MODX says goes back to it.
- **A sliding LUMI key bends the MODX** while *Bend on* beside the LUMI's arrows is lit. That is the app's one Key Bend (the
  key menu has it too, with its strength), switched on once by this page (`mw.bend`), because it was asked for; after that it
  stays as it was left. The small line next to it opens the LUMI tab: how far, along which curve, and what pressing does.
- **Nothing is left behind.** Mod and Expression go back to rest on the MODX when the page is left, when another sound comes
  and when another output is picked: a MODX that stays quiet because of a wheel nobody can see looks broken. What the MODX's
  own wheels said is never touched.
- **Each has a finger of its own** (`holds`, beside the page's one `drag`): one hand bends what the other plays. 64 px up =
  all the way for Bend, 128 px for the other two, Shift = fine. Double tap, right-click or Delete = rest. The arrow keys bend
  while they are down. The mouse wheel turns Mod and Expression only after they were pressed. Another window in front = Bend
  lets go.
- **Scale Lock on:** Bend goes from scale note to scale note, like the LUMI's bend, seen from the key pressed last.
- On a phone they stand in a row under the keys, with room at their right for a thumb that scrolls the page.

The wiring is in `js/midihub.js` ("THE WHEELS": `SLMidiHub.api.wheel(id, at, now)`, `wheels()`, `wheelsHome()`, bus
`midihub:wheel`), the picture is `SLModxPaint.wheel`.

## What is played (3.3)

The one thing the older Synth page told and this one did not: what the hands are doing. It has no box of its own. It stands
where the hint stood, in the line over the wave, and the hint comes back 1.5 seconds after the last key.

- **The chord** of all keys that are down, on the MODX, on the LUMI (where it plays them, moved octaves included) or on the
  page itself: `Theory.chordOf()`, the lowest note tried as the root first, written as the app's key writes its notes (Bb in
  F major). One key = its note as the MODX counts octaves (middle C = C3). No chord name = the notes. Fingers never leave a
  chord together, so a name changes at once when a key comes, and 0.15 s later when one goes.
- **How hard:** the bar and the number (1 to 127) are the last key's velocity.
- **The Parts that sound** glow: their ball in the Room and their bar over the keys. That is the key range, asleep or awake,
  and the moved notes of every Part (`App.modx.spans`, `partsOf`), straight and through the program alike. What the MODX's
  arpeggio plays is not in it: soundLAB sees only keys.
- **How loud it comes in**, left and right, only where the MODX's own sound is in this computer (next to "Live"): the peaks
  of `SLModxLook.look`, 60 dB. **Too loud** stands over it for 2 seconds after a sample at the very top: it distorts,
  turn the MODX's volume or the input down. **No sound** = a key has been down for 1.5 seconds and nothing came in.

## In place of the Synth page (3.3)

| It was on the Synth page | It is now |
|---|---|
| The two touch pads (Attack x Release, Cutoff x Resonance), Show the sound, loudness, loudest note, bass / middle / treble, width | This page: the wave, the note, the faders, Inside |
| Scenes 1 to 8, the Super Knob, the Assign knobs | This page (the eight knobs: Details > This sound's own knobs) |
| Chord, velocity, which Part plays, the level and Clip | This page: "What is played" |
| Parts (volume, pan, mute, tone, reverb, variation), the keyboard map with the LUMI's band | This page: Room, faders, Details, Build, the keys |
| The volume of the whole Performance, Undo my changes | This page: Details > Main volume, Undo |
| Tempo | The top bar: soundLAB's tempo, which the MODX follows by MIDI clock (docs/RIG.md) |
| "LUMI plays" | My gear, and the MIDI page |
| Save preset, the slots of the active Live set, Go live | Live sets: the sound that is on now goes on a slot with one tap. Saved sounds: MIDI > Controls > Sounds |
| The strips (Tone, Effects, Assign, Expression), the buttons (Arpeggiator, Motion Sequencer, Assign switches, Sustain), Previous / Next program | MIDI > Controls: knobs, buttons, program steps, for any synth |
| Split | MIDI > Rules |
| Mod wheel, pitch bend | This page: "The wheels" (3.4) |
| Last control, MIDI clock | MIDI > Monitor, and Controls > Scope |
| Explain | Gone: the words under the controls. Every control of this page says what it did in one sentence |

Who had the Synth page open last, or an older link to it, lands here (`MOVED.deck` in `js/app.js`).

## Files

| File | What |
|---|---|
| `js/modx-wire.js` | `SLModxWire`, pure: the settings with their addresses, the only bytes that may go out (`allowed()`), `engine()` = reads and writes one setting at a time, `hands()` = pulls, Undo, Compare, Scenes, waves, `link()` = the app's side |
| `js/modx.js` | `App.modx`: picks the way and gives both the same face. Bus event `modx` |
| `js/modx-look.js` | `SLModxLook`, pure: the arithmetic of the pictures (one wave out of the sound, its overtones, what a setting does to it) |
| `js/modx-paint.js` | `SLModxPaint`: only paint |
| `js/modxwave.js`, `css/modxwave.css` | The page |
| `js/lumitouch.js`, `js/lumipanel.js` | How a LUMI key feels: the numbers, and the lines of the LUMI tab |
| `js/lumi-zones.js` | The LUMI's keys in the Parts' colours while they play different Parts (docs/LUMI-ON-THE-SYNTH.md) |
| `data/modx-performances.json` | The factory names (2,227) and, in `kinds`, their kinds |

The two pure files are ports of the program's own rules, which were tried on the real instrument. Keep them the same.

## Two ways to the instrument

**Straight over MIDI** (`App.modx.via === 'midi'`). Over the port `js/rig.js` knows as a MODX, only while the page is on
screen and only in the window that drives the gear. On every other page only the little the LUMI's keys need, a third of a
second, after the synth was found and after its sound changed (`eng.peek`, docs/LUMI-ON-THE-SYNTH.md "Which channels").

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
- **The Live sets and MIDI pages** still talk to the MODX themselves. Opening one says hello again with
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

`mw.link` (the program answered on this computer), `mw.octaves` (Pitch in octaves or half steps),
`mw.own` (names of sounds in the User banks, learned when they were loaded), `mw.bend` (this page has switched Key Bend on
once; the switch itself is `midi.bendOn`).

## Suites

| Suite | What |
|---|---|
| `modxwire` | The rules in Node, against `tests/fake-modx.js` (a made-up MODX that answers like the measured one) |
| `modxlook` | The arithmetic, in Node |
| `modxwave` | The stage with a real mouse and keys |
| `modxwave-side` | Build, Sounds, Inside, Details, what is missing, phones and tablets with a real finger |
| `modxlink` | Through the program, against `tests/fake-modxwave.js` |
| `modxfaders` | The faders with a mouse, the keys, a finger and through the program; that no ball and no word lies on another, in five sizes of window. `node tests/modxfaders.test.js mouse` (or `finger`, `roomy`, `app`) runs one part |
| `modxplays` | What is played and how loud it comes in, and that the faders are in sight in nine sizes of window |
| `modxwheels` | The wheels: with a mouse, two fingers and the arrow keys, the MODX's own wheels, a LUMI key that is slid, Scale Lock, how much goes through the cable, a phone |
| `lumizones`, `lumiplays` | The LUMI on the MODX: colours, channels, bend |

Those with a page share `tests/modxwave-kit.js`. `SL_SLOW=4 node tests/modxlink.test.js` runs one on a processor four times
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

The same evening with the faders (3.2.0), 42 of 42: pulls on the wave and on the Cutoff, Resonance, EQ Mid and Portamento
faders arrive through the program (the first value after 3 to 47 ms) and straight over MIDI (read back after 0.4 s); Compare
and Undo put everything back, 199 of 199 values the same after it; the MODX's own Portamento and Master EQ switches are on.

Not tried yet: what is new in 3.3, and the wheels (3.4). Scenes, loading a sound and "Back to" are the owner's to try: they can overwrite what was
not stored.
