# Beat Pad (Gear › Beat Pad)

The owner's Steam Controller as a beat pad: twelve pads in four banks, his own sounds, loops that
follow the tempo, a loop recorder. It is the **Beat Pad** page of the **Gear** section (page id
`beatpad`).

Since 3.0 it is a normal page of the one app. Until then it was the third tab of a second app,
soundLAB Gear (`gear.html`); that app is gone and `gear.html` only forwards an old link. See
"Since 3.0" at the end.

It also plays without the controller: touch, mouse, and the computer keys `1 Q A Z`, `W E S D`,
`4 R F V` (laid out like the pads). Space = play / stop, Enter = record, T = tap, `[` `]` = bank,
Esc = all sound off, Ctrl+Z = undo.

## What it needs

- **The controller:** the small Windows program *Controller Link* must be running on the same PC (it
  is built on the owner's PC and is not in this repo). The page talks to it through
  `js/controllerlink.js` (`App.controllerLink`, see the header of that file). Until Connect was pressed
  once the page shows one calm card, "Connect your Steam Controller". After that it connects by itself
  whenever the page is shown (`bp.linkWanted`), and never at boot.
- While the page is open, Steam lets go of the controller (`quiet(true)`); 3 s after the page is left
  Steam gets it back (`quiet(false)`). A hidden window (minimized, or covered by another window) keeps
  it since 2.8.11: the beat stops, the controller stays a beat pad. The link itself stays up.
  Controller Link counts quiet per page (12-29): any open page that wants it keeps Steam away.
- **Sound** comes out of the app's one audio device (`App.getAudio()`, master volume and the soft
  clipper apply). A browser keeps sound off until the page was clicked once, and a controller button
  does not count as a click: the page then says "Click or tap this page once to turn on sound.",
  keeps the first hit, drops the rest and never plays them late.

## The pads

```
 LT (1)   X (5)   Y (6)   RT (9)
 LB (2)                   RB (10)
 L4 (3)   A (7)   B (8)   R4 (11)
 L5 (4)                   R5 (12)
```

The numbers are the pad numbers of the shared contract (`ctl:pad {pad, on, vel, src}`). 13 to 18 are
the LUMI zones. A hit lights its pad in the pad's own color, as bright as the hit was hard, and the
controller buzzes on the side of the hand that played it.

| Mode (View + ...) | What a pad does |
|---|---|
| **Drums** (X) | One hit, at once. Hitting it again starts it again. A sound with Sync on is a loop here too. |
| **Notes** (Y) | The notes of the app key, low to high (bottom to top, left to right). Soft keys by default. |
| **Chords** (A) | The triads of the key (a 5 or 6 note scale uses its parent scale, `Theory.parentScale`). |
| **Clips** (B) | Every pad is a loop: it starts on the next bar, a second press stops it at the end of the bar. |

Banks A to D hold twelve sounds each (48 pads). In Notes and Chords the same four buttons are the
register (Low, Mid, High, Top). Bank A starts with a kit of twelve drum sounds made in the app (no
files); six more sit on the LUMI zones. Banks B to D start empty: "+ Drop a sound".

## The controller

| Control | Does | With View held |
|---|---|---|
| The twelve pads | play | X / Y / A / B = Drums / Notes / Chords / Clips, LB = undo |
| D-pad left / right | bank | scale |
| D-pad up | play / stop | key up a half step |
| D-pad down | record | key down a half step |
| Menu | tap tempo | note repeat on / off |
| View | tapped alone: all sound off (on its release) | (View is the shift) |
| Left stick | sideways: bend (2 or 12 half steps, Setup). Up: vibrato | |
| Right stick | sideways: wide bend (an octave). Up: vibrato | |
| Left trackpad | filter: sideways = cutoff, up = resonance | |
| Right trackpad | the room: up = reverb, sideways = echo, pressure = echo repeats | |
| Triggers | LT and RT are pads. How fast the trigger is pulled is how hard the hit is. While held, the pull is pressure: a held note swells, and with repeat on LT plays louder and RT plays faster the deeper it is pulled | |

The four dials on the right of the page show the sticks and the trackpads live. They, the button list
and the shift hints are only there while a controller is linked.

**Never the Steam or Quick Access ("...") button.** Steam always answers them (its menu, its
on-screen keyboard) and then takes the controller back as a mouse (seen in Steam's log on the owner's
PC, 2026-12-26). So the shift is View, and those two buttons have no job here.

## Your own sounds

- **Drop** a WAV, MP3 or M4A file on a pad (or tap an empty pad and pick a file). Several files at
  once fill the next free pads. Up to 80 MB and 10 minutes per file.
- **Drag a pad onto another pad** to swap them. **Swipe** the grid sideways for the next bank.
- **Hold a pad** (or the "..." on the pad last touched) for its editor, a sheet from the bottom:
  the waveform with the **Beat 1** marker and the **End** handle to drag (pinch or the buttons zoom),
  **Auto** (back to the first hit), **Sync**, **Loop length** 1 / 2 / 4 / 8 bars, volume, pitch,
  *Another sound*, *Remove*. Every change is one Undo step.
- The files live in the browser's IndexedDB database **`soundlab-beatpad`** (store `samples`, the bytes
  by id). The Studio's old database `guitarlab-daw` is never opened. What sits on which pad is in the
  store (`bp.slots`); Settings > Backup carries that, not the sound files themselves.

### Clock sync and the beat start

Every sound has both.

- **Beat start**: where the sound's first beat is. It is found by itself (the first hit in the file,
  `SLBeatDSP.firstOnset`) and can be dragged. A pad always plays from there.
- **Sync on**: the sound follows the app tempo and its pitch stays. Its own tempo comes from its length
  and the loop length in bars (guessed on load, `SLBeatDSP.guessBars`; the chips correct it). The
  stretch (`SLBeatDSP.stretch`, overlap-add with the hits kept sharp) runs in a Worker and is done
  again 280 ms after the tempo stops moving; until it is ready the last version plays at a slightly
  changed speed, so a loop is never out of time. A loop whose own tempo is the app tempo plays as it
  is, untouched.
- Each round of a loop is its own sound started on the audio clock, so rounds do not drift. A loop cut
  in the middle of a wave gets a 0.8 ms fade in and a 4 ms fade out per round: no clicks.

## The loop recorder

- **Record** (D-pad down): one bar of count-in on the app's own metronome, then every hit goes into
  the loop on the nearest grid line (1/8, 1/16, 1/16 triplets or 1/32, Setup). The loop is 1, 2 or 4
  bars. Record again while it plays = overdub, with no count-in.
- Each take is **one Undo step** (View + LB). Clear empties the loop (Undo brings it back).
- A held note is as long as it was held. Loops (Clips) are started, not recorded.
- **Note repeat** (View + Menu): a held pad plays again in time, 1/4 to 1/32 with triplets.
- **The loop editor** under the pads (2.8.8, like FL Studio's piano roll and Logic): one row per pad in
  the loop (and the pad played last, to draw in), drums by pad, notes and chords high to low; bar numbers
  and beat lines; every hit a block as long as it was held, as solid as it was hard; a playhead (red
  while recording). Tap an empty spot = a hit (drag on = longer), tap a hit = out, drag it = move, drag
  its right edge = length. Every change snaps to the Snap chips (1/8, 1/16, 1/32 = the recorder's
  quantize) and is one Undo step (E.editPattern).

## What is taken back

The loop and note repeat hand their hits to the sound device a little **ahead** of time (110 ms and
60 ms), which is what keeps them in time. So a hit can be on its way and not sound yet. The rules:

- **Stop** (and View) means now: what is on its way never sounds and is not sent to a MIDI output.
- **A pad let go** before its next repeat sounds: that repeat is taken back, and it is not kept in the
  loop when Record is on.
- **One voice per pad.** A hit takes over from the hit before it. A pad played by hand less than 35 ms
  before its own hit in the loop is that hit played a little early: one sounds, not two. Further apart,
  both sound. A closed hat cuts an open hat only once that open hat sounds.
- A repeat that falls on the loop's own hit stands in for it, so letting go does not remove the
  loop's hit.

A taken-back hit has `cancelled: true` on its entry in `SLBeatEngine.log`; the pad does not light.

## A LUMI: extra pads, read only

When a LUMI plays into the app, its **white keys** become 4, 5 or 6 zones (Setup), left to right, black
keys do nothing. They show as a row under the pads. The Beat Pad **never sends the LUMI anything**:
no lights, no notes, and it is not offered as a MIDI output (`lumiName()` in the engine). The app's
own key lights are a separate thing and are not touched.

**One key, one sound (3.1.1).** The LUMI's keys are pads here and nothing else: no piano, and not the
synth too (`ownsKeys` in `App.register`, asked by `App.rig.taken`, `docs/RIG.md`). Where the LUMI
plays the synth on the other pages (My gear: Synth or Both, and the synth is there), a small switch
beside "LUMI keys" chooses: **Pads** (the start) or **Synth** (the keys play the synth as on every
page, and the extra pads are away). Store `bp.set.lumi` `'pads'` | `'synth'`. While soundLAB is out of
sight the pads do not listen, so the LUMI plays the synth then.

## MIDI out (optional)

Setup lists the MIDI outputs once MIDI is connected. Off until one is picked. Then notes and chords go
out (channel 1, the left stick as pitch bend); drum hits only with "Send drum hits" (channel 10,
General MIDI numbers; off by default); "Keep the sound in soundLAB too" plays both. Scale Lock applies
to every note on the cable, as everywhere in the app. Sends go through
`App.midi.bindMusicalOutput(id)`.

The cable has **one bend** for all its notes, sent for a synth's usual range of 2 half steps each
way (a wider bend stops at the edge). With Scale Lock on it works on the note pad played last and
still held: it lands on the scale note that bend reaches inside those 2 half steps and glides there
(`App.midi.scaleBend`, `glide`, sent inside `onScale`), and a note with no scale note in reach is not
bent. A note played by hand takes the bend over before it sounds. So with several notes held and the
lock on, the app's own sound keeps every note in the scale; a synth on the cable follows the last
one played.

## Fits in

- **Tempo** = `met.bpm`, the app's one tempo. Tap writes it for everyone.
- **Key** = `fb.root` / `fb.scale`. The key title on the page opens the clef menu (`data-keylink`).
- **Scale Lock** holds for Notes and Chords (a locked-out note stays silent), not for drum sounds.
  One exception follows from the app's rule for MIDI: a drum hit sent to a MIDI output is a note on
  the cable, so with Scale Lock on, the drum notes outside the scale are not sent.
- **A bend under Scale Lock** follows the app's rule (2.7.5, "let the bend glide to the next
  available note in scale"): with the lock on, a bent note never rests outside the scale. Every
  sounding note gets its own bend, from its own pitch to the scale note that bend reaches, and
  glides there, so a chord pushed up moves note by note (in A minor pentatonic, A C E pushed one
  half step becomes C D G). Lock off: the stick as played. Drum hits and one-shots are not notes:
  they bend as played either way. Setup says so beside "Left stick bends" while the lock is on.
- **Transport owner** `beatpad`: Play stops the metronome's run, Jam and the others, and a foreign
  `transport:claim` stops the Beat Pad. The count-in click is `App.metronome` (`sync(at, beat)` lines
  its beat up with the Beat Pad's).
- The pedal (Settings > Hands-free control): Next = play / stop, Stop = stop.

## For whoever changes it

- `js/beatpad.js` = the page (`SLBeatPad`), `js/beatpad-engine.js` = sound, storage, transport
  (`SLBeatEngine`, no DOM), `js/beatpad-dsp.js` = stretch, first hit, waveform peaks (`SLBeatDSP`, pure),
  `css/beatpad.css` (only `--sl-*` tokens).
- **Nothing at boot**: no audio, no database, no controller, no MIDI prompt until the page is shown.
- Store keys: `bp.mode`, `bp.bank`, `bp.reg`, `bp.slots`, `bp.pat`, `bp.set`, `bp.midi`,
  `bp.linkWanted`.
- Suite `tests/beatpad.test.js` drives the page with `App.emit('ctl:pad', ...)` and a stand-in
  `App.controllerLink`, measures what really sounds with an analyser on the master output, and ends
  with the real `js/controllerlink.js` fed helper frames. `tests/controllerlink.test.js` is the link's
  own suite.

## Since 3.0

- The page is loaded by `index.html` with the rest of the app. **Nothing at boot** still holds and
  suite `beatpad` checks it in the one app: no sound database and no call to Controller Link until
  the page was opened.
- **My gear** (the cable button in the top bar) shows a Controller row while Controller Link is
  linked. It only shows it; connecting stays on this page.
- The LUMI is still read only here: this page never sends it anything. Key lights come from the
  app's one lighting engine, as on every page.
- In 3.0.0 to 3.1.0 a white LUMI key hit its zone pad and played the synth at once. Since 3.1.1 it
  is one or the other: see "One key, one sound" above.
- `App.bind.busy('beatpad', ...)` is gone with the Gear panel: nothing moves or closes a page.
- The suite still starts from `gear.html` (`env.GEAR_URL`), which forwards into the app.

## Not built yet

- Recording from what the PC plays, slicing a loop over the pads, MIDI clock in.
- A loop made to be seamless gets a very short dip at each round (the fades above). A crossfade over
  the join is the next step if that is heard.
- Tried by hand on the real controller: nothing yet. The pull-speed curve, the stick dead zone and
  which way is "up" on the trackpads are set in `js/controllerlink.js` (`tune`).
