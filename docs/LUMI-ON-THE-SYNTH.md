# The LUMI plays the synth

What a LUMI's keys do on a Yamaha MODX / MONTAGE or another synth: which notes go where, the bend, Scale Lock, moving the
LUMI over the keyboard, splits, the key lights of a split. `js/midihub.js` (`lumiMsg`, `lumiForward`, `lumiBend`,
`lumiShift`, `SLMidiHub.split`), `js/modx.js` (what the MODX's own keys play), `js/lumi-zones.js`. Who plays what at all, and
on which port the synth is, is docs/RIG.md. (Until 3.3 this was a part of docs/SYNTH-TAB.md, with the Synth page that is gone.)

**One switch, every page (3.0).** *The LUMI plays* = soundLAB | Synth | Both (`App.rig.keys()`, store `rig.keys`), in My gear
and on the MIDI page (`#mh-keys`). The LUMI reaches the synth only while a synth output is there and answering; if not, it
plays soundLAB, so it is never silent. soundLAB's own piano keeps quiet for a key that goes on to the synth.

**What goes out.** Note on and off, the hold pedal, and a bend only while Key Bend is on. Its slide (CC 74, a MODX's cutoff)
and its press (aftertouch) never reach the synth. Its MPE channels are folded together. A LUMI message never takes Thru as
well, so nothing sounds twice; the MIDI page's Rules and a key split still apply. A key that is down is let go on the same
channels, also after the page, the sound or the switch changed (`lumiSent`).

## Which channels (2.7.0)

A MODX in Multi mode (its default) plays Part N from channel N only, Keyboard Control or not: only its own keys and its USB TO
DEVICE port play several Parts at once (Yamaha's Bad Mister on yamahasynth.com). Until 2.7 the LUMI sent channel 1, and was
silent on a sound whose Part 1 sleeps. Now every message goes to the channel of each Part the MODX's own keys play
(`App.modx.keyParts()`: Keyboard Control on, Parts 1 to 8), and the MODX filters by each Part's key range, Note Shift, mute and
Scene, as it does for its own keys. Another synth, or a key split (its Rules route the zones): channel 1.

**How it knows them (3.3).** `js/modx.js` asks the MODX for exactly what the keys need (which Parts play, from which key to
which, awake or asleep, moved by how many notes, how far they bend): a third of a second, on any page, after the synth was
found and after the sound changed there. Until then the notes go to channels 1 to 8. The whole sound (650 questions) is read
only while the MODX Wave page is on screen. Through the MODX Wave program soundLAB asks nothing: the program says the same
things (docs/MODX-WAVE.md "The link").

## The bend (2.7.5)

A LUMI means its bend as 48 half steps up or down (`App.midi.bendRange`, times the key menu's Bend strength). A MODX Part
plays the same bytes as its own Pitch Bend Range, 2 in most sounds: one key of slide was 1/24 of a half step there, nothing to
hear. So `lumiBend()` works out the half steps soundLAB hears and sends each Part its own value (`bendValue`) for its own
range (`App.modx.bendRange(part)`: up, down, and whether it listens at all; another synth = 2). Beyond a Part's range the
bend stops at its edge. A synth has one bend per Part, so the LUMI key that moved last speaks for all of them. A key that was
let go bent never leaves the synth bent: before the next key sounds, its bend goes (`lumiBendsFresh`).

**Its switch (3.4)** is the app's Key Bend: in the key menu, and as *Bend on* beside the LUMI's arrows on the MODX Wave page,
where the Bend wheel turns with the finger (docs/MODX-WAVE.md "The wheels"). That page switches it on once.

**A cable is narrow (3.4).** A 5-pin MIDI cable carries about a thousand messages a second, and the owner's MODX hangs on one.
A finger that slides on a LUMI key sends up to a hundred bends in that time, each goes to every Part the keys play, and the
notes behind them came late. So what only moves (`paced()`: a bend, a wheel) leaves at most once in 10 ms (20 ms with eight
Parts), always with its newest value, and the last one always goes out. A bend that waits goes before the next note, never
after it. A value a Part already has is not sent again (`bent`), and a Part the keys no longer play goes back in tune.

## Scale Lock (2.7.5)

The owner: "scale lock needs to not interfere with pitch bend, it just needs to make it skip the notes that would be out of
scale and let the bend glide to the next available note in scale". So a bend under Scale Lock lands only on notes of the scale
(`App.midi.scaleBend`): the half step it reaches, or, when that note is outside the scale, the next one in it the same way,
never one the Parts cannot reach. `App.midi.glide` slides there, 50 ms per half step, and a key held on the line between two
notes stays put (0.15 of a half step), so it never warbles. The same engine bends soundLAB's own sound, the LUMI's bend
colors and what Thru passes on.

## Moving the LUMI over the keyboard (2.8.3)

The bright frame over the keys of the MODX Wave page is the LUMI: drag it, tap the arrows beside its name, or use the arrow
keys (Home / End = as far as it goes). Whole octaves, so it always starts on a C. soundLAB never presses the LUMI's own octave
buttons (it sends a LUMI nothing but its lights): it moves the notes it sends on. `SLMidiHub.api.lumiShift(oct?)`,
`lumiShiftRoom()`, store `midihub.lumiOct`, bus `midihub:lumishift`. A key that is down keeps the note it went out as, so a
move never strands it. The LUMI's own octave buttons move the frame at once when the key lights run through its own program
(`midi:range`), otherwise with the first key outside the old window.

## Key splits (Gear > MIDI > Rules)

"Notes below C4 on the LUMI play Part 2": Rules tagged `split` that match the LUMI's port, with a second point for a middle
zone. Only note on and off change their channel; the hold pedal is copied to every zone's Part; the MODX's own keys are not
touched. `SLMidiHub.split {get, set, enable, text, rules}`; the Split row has the points, the Parts, *Two zones*, *Learn:
play the split key* and *Split off*. A saved sound and a slot of a Live set keep the split and bring it back
(docs/LIVE-SETS.md). On the MODX switch Keyboard Control off for the split Parts, or its own keys play them too.

## The LUMI shows the split (`js/lumi-zones.js`)

While the LUMI plays the synth and its keys do not all play the same Part, each key lights in the colour of its Part, the one
it has on the MODX Wave page; a key no Part plays stays dark. That is so with a key split and with a sound whose Parts lie
side by side, on the pages MODX Wave, Live sets and MIDI. One Part everywhere is no split: the scale's own colors. It goes
through the one keybed engine (`App.midi.claim` + `light`) and only to a LUMI: lights are notes, and a synth would play them.

## Suites

`lumiplays` (channels, the bend, Scale Lock, moves, what never goes out), `modxwheels` (the switch, the wheel, the narrow cable), `lumizones`, `rig` (every page, a MODX behind a
MIDI box, a synth that stops answering, two windows), `keybend`; the splits are in `lumiplays` and `livesets`.
