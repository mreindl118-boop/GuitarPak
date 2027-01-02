# The LUMI plays the synth

What a LUMI's keys do on a Yamaha MODX / MONTAGE or another synth: which notes go where, the bend, Scale Lock, moving the
LUMI over the keyboard, splits, the key lights of a split. `js/midihub.js` (`lumiMsg`, `lumiForward`, `lumiTurn`, `pressing`,
`lumiShift`, `SLMidiHub.split`), `js/lumitouch.js` and `js/lumipanel.js` (how a key feels), `js/modx.js` (what the MODX's own
keys play), `js/lumi-zones.js`. Who plays what at all, and
on which port the synth is, is docs/RIG.md. (Until 3.3 this was a part of docs/SYNTH-TAB.md, with the Synth page that is gone.)

**One switch, every page (3.0).** *The LUMI plays* = soundLAB | Synth | Both (`App.rig.keys()`, store `rig.keys`), in My gear
and on the MIDI page (`#mh-keys`). The LUMI reaches the synth only while a synth output is there and answering; if not, it
plays soundLAB, so it is never silent. soundLAB's own piano keeps quiet for a key that goes on to the synth.

**What goes out.** Note on and off, the hold pedal, a bend only while Key Bend is on, and what pressing a key does only when
that was picked ("What a key feels"). CC 74 (a MODX's cutoff) never reaches the synth. Its MPE channels are folded together. A LUMI message never takes Thru as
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

## What a key feels, and the owner's lines (3.5)

The owner, 2027-01-02: "i want the lumi key bend to be a variable amount and on a variable bend curve", "all kinds of stuff
like that?" A LUMI key feels three things: how hard it is **hit**, how hard it is **pressed** after that, and how far the
finger **slides** sideways on it. (It does not feel a finger going up or down the key, and how fast a key comes up is not
used.) Each has one line from "nothing" to "all of it" that he pulls: the LUMI tab beside the wave on the MODX Wave page
(`js/lumipanel.js`). The numbers are in `js/lumitouch.js`: `App.lumiTouch`, and pure (`SLLumiTouch`) for Node.

| | The line | What can be picked |
|---|---|---|
| Slide | how far the finger is on its way -> how far the pitch wheel is turned | how many half steps a full turn is: auto (as the sound says) or 1 to 12; Off = the app's one Key Bend |
| Press | how hard the key is pressed -> how much | off (at first), vibrato = CC 1, louder = CC 11, bend up, auto = aftertouch: what the sound itself does with it |
| Hit | the LUMI's velocity -> the velocity that plays | light, normal, heavy, or the line itself |

- **A line is four numbers.** `m` = where it is in the middle (0.5 = straight; `bias()` goes through that point whatever it
  is, so the middle handle is the curve), `x1` = how much of the way is enough for all of it (the end handle, left / right),
  `y1` = how much at most (up / down; Vibrato and Auto), `y0` = how much is there at the start (Hit, Louder). A slide has a
  dead start of 8 hundredths of its way: no finger is quite still, and without it every key is a little out of tune.
- **All the way is the finger's, not the protocol's.** A LUMI sends its bends as 48 half steps for a full one, and nobody
  slides four octaves: half a key to one key is what a finger does. So the way is half a key at first (`FIRST`), and it grows
  when three of the last five slides went further (`reacher`), never because of one. A double tap on the end handle measures
  anew. Until 3.5 one key of slide was one half step (times the key menu's Bend strength, which is the same amount now).
- **On soundLAB's own sound too.** The amount and both other lines work there as well: `js/midi.js` (`bendSemis`, the
  velocity of `midi:note`); auto = 2 half steps. Settings > Pitch bend is for other keyboards' wheels.
- **The finger is seen:** bus `lumi:feel` {g, x, y, note} moves the dot on the line. `lumi:shape` {g} = a line changed.
  Store `lumi.slide`, `lumi.press`, `lumi.hit`, `lumi.reach`. Nothing of this is ever sent to the LUMI.

## The bend (2.7.5; 3.4; 3.5)

A slid LUMI key turns the synth's pitch wheel (`lumiTurn()`): every Part the keys play gets the same number, as from the
wheel itself, and bends as far as its own Pitch Bend Range says, 2 half steps in most sounds. Scale Lock on, half steps count
instead, each Part in its own range (`bendValue`, `App.modx.bendRange(part)`: up, down, and whether it listens at all; another
synth = 2). A synth has one bend per Part, so the LUMI key that moved last speaks for all of them. A key that was let go bent
never leaves the synth bent: before the next key sounds, its bend goes (`lumiBendsFresh`).

**With an amount picked (3.5)** the Parts are told it, with MIDI's own message for it (registered parameter 0, "pitch bend
sensitivity": CC 101 0, 100 0, 6 n, 101 127, 100 127 on the Part's channel; a MODX Part takes 0 to 24), right before the first
bend and never while the line is pulled: `sizeParts()`. That is a setting of the sound in the synth's edit memory: the synth's
own wheel goes as far too, and STORE on the synth would keep it. So it goes back (`sizeHome()`), to the number the Part had
where soundLAB has read it, else to 2: when auto is picked, when Key Bend goes off, when the LUMI is unplugged, when another
output is picked and when soundLAB closes. Another sound has its own numbers, and is told anew. A Part that does not bend at
all (drums) is left so. Through the MODX Wave program soundLAB does not know the Parts' own numbers.

**Pressing** (`pressing()`): a MODX hears no pressure of single keys from outside, so the key pressed hardest speaks for all.
Vibrato and the Mod wheel on the screen: the higher one counts. Louder = a part of what the Expression wheel has. Both wheels
turn with the finger.
With Louder a key starts softer, set before it sounds; let go, it rings out as loud as it was, and three seconds later, or as
soon as another keyboard plays, all of the loudness is there again.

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

`lumitouch` (the lines, the LUMI tab, amounts, pressing, hitting), `lumiplays` (channels, the bend, Scale Lock, moves, what never goes out), `modxwheels` (the switch, the wheel, the narrow cable), `lumizones`, `rig` (every page, a MODX behind a
MIDI box, a synth that stops answering, two windows), `keybend`; the splits are in `lumiplays` and `livesets`.
