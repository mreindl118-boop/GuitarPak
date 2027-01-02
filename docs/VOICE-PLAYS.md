# My voice plays

The owner, 2027-01-02: "I want to add the features from vochlea", "to soundLAB and local connectivity with FL studio?" You hum
or sing, and a sound plays the same tune, or a whole chord on every note you hum, in the key at the top: soundLAB's own sound,
the MODX, or a track in FL Studio.
Since 3.6. `js/voiceplay.js` (the row on the Voice page and where the notes go), `js/voice-notes.js` (hears the notes),
`js/voice-notes-worklet.js` (runs that on the audio thread). Suites `voicenotes` (pure Node) and `voiceplay` (the page).

## On the Voice page

It is a row under the microphone it uses, not a page and not a second listener: *My voice plays* = Nothing | Notes | Chords,
and beside it *On* = soundLAB | MODX | FL Studio. One line under it says what happens now ("Hum or sing: the grand piano plays it in
A major."), or the one thing that is missing, with its button. *How it plays* (a fold) holds what most people set once:

| | |
|---|---|
| Octave | -2 to +2: the notes sound that far from the voice (a low hum plays a lead up high) |
| Notes come, Fast to Clean | see "The one choice" below |
| Chords (with Chords) | Triads or 7ths |
| Notes (with Notes) | Of the key, or All 12. Scale Lock on = always of the key |
| Slides and vibrato (with Notes) | Off, or Bend the notes |
| Singing louder | Off, or Plays louder: the note swells with the voice |

The notes played stand in the picture as colored blocks with their names (or the chord's), behind the line of the voice. On the Voice page the
key of the note lights on the LUMI. In the top bar of every other page a mark "Voice plays" says it is on; a tap leads back.

It is off at every start of soundLAB, like *Hear myself*, and everything else is kept (`vx.vpTo`, `vx.vpOct`, `vx.vpCare`,
`vx.vpFour`, `vx.vpNotes`, `vx.vpBend`, `vx.vpLoud`). While it is on the microphone stays open on every page and behind other windows
(`App.audioIn.behind`): FL Studio is in front while you sing into it. Headphones: through loudspeakers the microphone hears the
notes again, so the page asks once per place.

## Chords

Hum one note and the chord of the key that stands on it sounds: in A major an A plays A, a B plays Bm, a C# plays C#m. It is
played the way a keyboard player has it (`SLVoiceNotes.chord`): the sung note low in the left hand (D2 to C#3), three notes in
the right hand around middle C, each time as near as they can be to where the hand was. A hand that rested three seconds
starts anew. 7ths: the right hand has the 3rd, 5th and 7th. A scale of five notes borrows its chords from the key it sits in
(`Theory.parentScale`); with Scale Lock on, only the scale's own notes of them sound. The next note takes the old chord away
first. A chord on a note one only passes sounds wrong, so with Chords the listener waits a little longer (`care` from 0.4 up),
and slides and vibrato do nothing.

On the bus the lowest note says `part: 'root'` and `sung` (the note as it was hummed), the others `part: 'chord'`. Who counts
what somebody played (Exercises, Keys lessons, Woodshed, *Play it in*) leaves the others out, and the Piano page's own Triads
do not build chords on them.

## Where the notes go

**soundLAB.** `midi:note` on the bus, as from a keyboard (`voice: true`, port "My voice", channel 96): the Keys page's sound
plays them (Keyboard sound on Piano), exercises are answered, *Play it in* is sung in. Three pages leave a voice out: drum
pads, the choices of an exercise that are picked by a key, and the LUMI's octave (`learnRange`).

**The synth.** `SLMidiHub.api.playKey(note, velocity, 'voice')`: every Part its own keys play, as for a LUMI
(docs/LUMI-ON-THE-SYNTH.md). Slides go as a bend in each Part's own range (`voiceBend`), loudness as Expression on top of what
the hand and a pressed key do (`voiceLoud`); a second and a half after the last note all of it is there again. The bus gets the
same notes with `mute: true`. What is missing between soundLAB and the synth is SLConnect's box, as on Live sets. Only notes,
bends and Expression are sent: this changes no sound, also while the MODX Wave program is linked.

**FL Studio.** A page in a browser cannot be a MIDI port that other programs see. It needs a cable inside the computer, a
*loop port*: loopMIDI (free, by Tobias Erichsen), or the loopback of Windows' own new MIDI service. What soundLAB sends into it,
FL Studio has as a MIDI input (Options > MIDI settings > Input > Enable), like any keyboard. No loop port there: the page
shows those two steps. `App.midi.isLoop(name)` knows one by its name. Of several, one named soundLAB or FL Studio is taken, then
the "(A)" of a pair (it comes out at "(B)"), then the first. Channel 1, bend over 2 half steps (what FL Studio's sounds do
unless told), loudness as CC 11.

*A loop port also brings everything back.* js/midi.js remembers what it put into one and drops it once when it returns within
0.3 s (`wentRound`, `cameRound`), so nothing plays twice and nothing goes round. What another program sends into it is welcome.
js/rig.js never asks a loop port who it is. (On a phone or a tablet the choice is not shown: there is no such program.)

## How it hears a note

Two parts, both in js/voice-notes.js, both without a page: `ear` (sound to looks) and `notes` (looks to notes).

**ear** looks 190 times a second. The Voice page's own listener waits for a tenth of a second of sound to be sure of a pitch; a
player cannot wait. The same pitch finder (js/pitch-detector.js) gets the option `near`: each candidate is compared over the
newest period or two only. The same tracker (js/voice-dsp.js) decides one look late instead of three.

*Holes.* When the browser's microphone buffer runs dry it plays a few thousandths of a second of exact zeros and then goes on
where it was (the owner's PC crackled that way, docs/VOCAL-TRAINER.md "2.8.6"). Nothing of the voice is lost, so `ear` takes
such a run of zeros out (up to 60 ms; longer is silence). Left in, every hole of 10 ms struck the note once more.

**notes** decides which note is meant and when it starts:

- It *starts* when the voice has a tone that stands still and does not swell any more, or has been there long enough.
- It *changes* when the voice has left the note (past half way to the next note of the key, and a bit) and stands still again.
  The notes a slide runs through stay silent, and a vibrato stays one note.
- It is *struck again* when the voice dips and comes back: "da da da" is three notes. Back means risen out of the dip: the "m" before the
  next note hums on for a moment at the old pitch, and that is no second note.
- It *ends* with the tone, or 20 dB under how loud it was sung: that is the room ringing on, or the piano out of a loudspeaker.

**How firmly** it is struck follows the voice against how loud this voice usually is at this microphone (`usual`, learned while
it sings), so nobody sets a level. A note is decided while the voice still swells, so the strength is a good guess, not a
measurement: loud and soft phrases come out clearly apart, single notes less so.

**The one choice** is *Fast* or *Clean* (`care`, 0 to 1). Singers slide into notes and swing around them: a player that believes
every moment stutters, one that waits for certainty comes late. Measured with the made-up singer of the suites, 24 voices, 526
notes of random tunes in random keys:

| | half of the notes within | 9 of 10 within | missed | too many |
|---|---|---|---|---|
| Fast (0) | 53 ms | 100 ms | 1.0 % | about 75 |
| 25 | 65 ms | 113 ms | 1.1 % | about 20 |
| 50, the start | 71 ms | 120 ms | 1.5 % | about 10 |
| 75 | 83 ms | 137 ms | 2.7 % | about 5 |
| Clean (100) | 97 ms | 151 ms | 4.8 % | about 8 |

To that comes the way in and out of the computer. Most of it is the voice itself: a sung "na" needs 30 to 50 ms to have a pitch.

## Not in it

Drums by beatboxing (one more word in *My voice plays*) and a mouth shape as a knob are the next steps of the same idea. One
voice at a time: a chord sung by two people is one note.

## Testing it

`tests/voice-kit.js` is a singer made of numbers (glottis, vowels, consonants, vibrato, slides, a room, a loudspeaker playing
the notes back). No recording of a person is in this repo. The page suite sings through Chromium's fake microphone: a guitar hums on
the left side, the singer stands on the right, and a stand-in MODX, a LUMI and a loop port write down what reaches them.

Not tried yet: a real voice at the owner's microphone, the real MODX, FL Studio through a real loop port.
