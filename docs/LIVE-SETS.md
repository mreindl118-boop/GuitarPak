# Live sets (Gear > Live sets)

Page id `liveset`, `js/synthlive.js`, hook `SLSynthLive`. Named sets of sounds in pages of 16 (4 x 4), like the MODX's own
Live Sets, for a gig: one tap = one sound. Until 3.3 the Synth page (`deck`) showed the active page of a set too; that page
is gone (docs/MODX-WAVE.md "In place of the Synth page"), and this is the one place for sets.

## What goes on a slot

*Edit slots*, or an empty slot, opens the picker. Nothing else to prepare:

| Choice | What it keeps |
|---|---|
| **The sound that is on now** | One tap. On a MODX soundLAB has read: that very sound (bank and program, in any bank, also a User one) and the Scene it is on. Another synth: the program soundLAB has it on. With it the app's key and scale and the key split of the MIDI page (`soundNow()`; `App.modx.soundNow()` is the MODX's own answer) |
| **A saved sound** | One of the sounds kept on the MIDI page (Controls > Sounds), with everything that was saved with it: knob values, buttons, Scene, key, split |
| **A slot of the MODX's own Live Set** | Page + slot: Bank MSB 62 / LSB page / Program slot |

A slot shows its name, bank and program, Scene, key and split. What the hands changed on the MODX Wave page is **not** in it:
a slot calls the sound up as it is stored in the synth (STORE on the MODX keeps a change).

Loading goes through the MIDI page's one door (`App.synthDeck.perform.load`): bank and program, a moment to settle (250 ms),
then what was saved on top of it, then soundLAB's own key and the split. A tap that could not go out says why and the slot is
not marked.

## On stage

- **Next / Prev** step through the filled slots, over the pages and round the end. So does a **foot switch** (*Learn* once:
  the next CC that arrives; then every press steps, 150 ms apart at least), the pedal or page turner of Settings >
  Hands-free control (docs/CONTROLLER-REMOTE.md), and, as an option, a LUMI's octave buttons.
- **Go live**: the top bar, tabs and footer fold away, the screen stays on, NOW and NEXT stand there big, the grid, *Prev* /
  *Next*, **Panic** (all notes off + pedal up on all 16 channels), **Lock** (every slot has to be held for 0.4 s). *Exit* or
  Back brings everything back.
- **Profiles**: a whole setup = the saved sounds and their names, the sets, the foot switch, the options. *New*, *Duplicate*,
  *Rename*, *Delete*, *Export* (a `soundlab-profile-<name>.json` file), *Import*. Changing it saves the present one first.

What a stage needs (docs/UI-LOGIC-SWEEP-1.3.md §5): nothing sent by accident, one tap = one sound and a new tap cancels the
one before, Next from the floor, Panic in reach, the screen stays on, ports come back without a reload, it works offline,
readable from a metre away.

## No synth: the connect box

`js/connect.js` (`SLConnect`) says what is missing between soundLAB and the synth, with the one step that fixes it. This page
shows it as a box and its slots fade; the MODX Wave page asks for the same state and shows its own cover.

| State | What it says | What it offers |
|---|---|---|
| No Web MIDI | This browser can't reach MIDI devices; on an iPad it names two browser apps that can | nothing to press |
| Not connected yet | Connect your synth | **Connect** (the browser's one question) |
| Waiting | Allow MIDI devices in the browser's question | nothing |
| Blocked | MIDI is blocked for this site: allow it in the site settings | **Try again** |
| No output | Plug the synth in; or choose where to send | a list of the outputs, when there are some |
| The LUMI as output | The LUMI never gets a synth's messages | a list of the outputs |

Where MIDI was allowed before, it connects by itself, without a question. A tap on a faded slot shakes the box. What is
plugged in and what plays what is **My gear** (the cable button in the top bar, docs/RIG.md).

On the **Android and iOS** apps there is ONE output for everything: picking the synth here moves it, and switches the key lights
off when they would paint something that is not a LUMI (lights are notes, a synth would play them).

## Store

`synthtab.live` (the sets, which one, which page, which slot), `synthtab.fsCC`, `synthtab.octStep`, `synthtab.profiles`,
`synthtab.profile`. The name `synthtab` is from 1.3, when Deck, Live and Hub were one tab; it stays, so that nobody's sets
are lost. `synthtab.mode`, `explain`, `row` and `fav` belonged to the Synth page: no page shows them any more and nothing
deletes them. A profile still carries the last three, for a soundLAB from before 3.3 on the same computer.

## Suites

`livesets` (the sound that is on now on a slot, loading, saved sounds, the MODX's own slots, steps, the foot switch, Go live
and Lock, profiles, a phone and a tablet; nothing ever goes to a LUMI), `synthconnect`, `synthconn` and `ipad-synth` (the
connect box, what it says when something can't go out).
