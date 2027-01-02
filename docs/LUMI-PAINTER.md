# LUMI painter: exact key colors on every page

A LUMI Keys' own program does not take a key's color from a note message: a
note-on lights the key "as though pressed", in the LUMI's own colors (seen on
Matt's LUMI, fw 1.3.9). So soundLAB talks to the LUMI the way ROLI's apps do
and paints every key in the exact RGB the screen shows. The painter was
proven in Key Lights 1.2.0, where Matt confirmed "Yes, the colors match".

- `js/lumi-blocks.js` (window.SLLumiBlocks): the BLOCKS host session, shared
  with Key Lights (`Music-Studio/Key-Lights/app/lib/lumi-blocks.js`; the light
  program's source and rebuild recipe live there in `lumi/`). It is ported
  from ROLI's roli_blocks_basics and keeps ROLI's ISC notice.
- `js/midi.js` (the keybed, "EXACT LUMI COLORS" section): drives one session
  for the lights output and paints it from the same composed state as
  before (layout + guides + reveals, or a claiming page's keys).

## How it works

1. Topology request: which keyboard is there (its index, 19 on the fake,
   58 on Matt's LUMI).
2. `endAPIMode` + `beginAPIMode` until the LUMI acknowledges.
3. Upload the 582-byte LittleFoot program, then one color per MIDI note into
   its shared memory (128 x BGR at heap 8..391; octave buttons at 0..2).
4. Ask the program `SLIQ`; it answers `SLI0`/`SLI1` (octave, brightness,
   gamma, firmware). Ping every 400 ms.
5. Only changed keys are written. The program keeps the LUMI's own
   touch-to-MIDI (`setUseDefaultKeyHandler(true, false)`), so the keys play
   as always, and it reports octave-button presses.

Nothing is saved on the LUMI. The painter never sends "save program as
default", a factory reset, firmware, a name or a setting. The LUMI goes back to
its own saved program when the pings stop (5 s) or at once on `endAPIMode`.
The old benob settings SysEx (dev-id 0x37: night mode, scale mode, root/scale
color slots, brightness) is gone. Its night-mode item writes a stored mode
on the LUMI.

## Colors

`App.colors` values are already quantized to the LUMI table
(`js/note-palette.js`), so the keybed's palette index maps back to the exact
screen RGB (`SLNotePalette.table[index]`). The host applies the brightness
(Lights & help, default 80 %) and a 2.2 curve, unless the LUMI reports that it
corrects gamma itself. That is the look Matt approved. Keys held on the LUMI
light white, since the program leaves pressed feedback to the host.

## When it runs, and the fallbacks

| Situation | What the LUMI does |
|---|---|
| Lights output is a LUMI (by port name, or Keyboard = LUMI), Web MIDI with SysEx | painter: exact colors |
| 3.0: this window does not drive the gear (another soundLAB window does) | nothing: no lights, no painter, from this window |
| Until the LUMI answers BLOCKS | note-on lights, the old way |
| No answer (`failed:no-answer`), refused API (`no-api`), firmware before 1.3.0 (`old-firmware`), program silent (`ready:unconfirmed` = `no-reply`), connection lost 4 times | hand back (`endAPIMode`), note-on lights again; not retried for that port until "Try exact colors again" (Lights & help) or an unplug |
| No SysEx permission, iOS / Android bridges | note-on lights (the Lights & help sheet explains SysEx) |
| Another LED keyboard | note-on brightness as before, never any SysEx. 3.0: only after Lights On for that keyboard (`lights.other`), and never the synth output |
| Lights & help Off, or LUMI Display off (clef menu) | hand back: the LUMI's own program ("leave the keyboard's lights alone") |
| LED scale `off` (legacy value) | painter keeps running and paints dark (night mode without a stored setting); pressed keys still flash |
| Output changes, the port goes away, the page closes (`pagehide`) | `endAPIMode` (or forget it when the port is gone) |

One host at a time: another soundLAB window, Key Lights or ROLI Dashboard
driving the same LUMI fights over its program (the session restarts a few
times, then falls back to note messages).

3.0: two soundLAB windows no longer fight. One window drives the gear
(`App.rig.owner`, `docs/RIG.md`) and only that one lights the LUMI. When
another window takes over, this one hands back first
(`App.midi.handover`: lights dark, `endAPIMode`) and the new one paints
0.7 s later. The LUMI is found by its port name for the lights, whatever
output is selected for music; a synth or a MIDI box never gets "lights".
Key Lights and ROLI Dashboard are still other hosts.

Octave buttons: the program's report moves the keybed window at once
(`midi.rangeLo`, `midi:range` with `prev` for a press), so pages switch hands
or the Live set steps without waiting for a played note. The first report
after connecting only syncs the window.

## What each page shows

All of this goes through the one keybed API (`guide`, `reveal`, `hideLayout`,
`claim` + `light`). No page sends MIDI to the LUMI itself.

| Page | LUMI |
|---|---|
| Any page without its own lights | the selected key's scale by Help level (Full/Colors scale, Target/Tonic home keys, None dark) |
| Neck runner, Tab, Notation, Keys runner, scale lessons | the note to play now + the next one blinking (`guide`) |
| Chords | the chord on screen, in its tones' colors (`guide`) |
| Jam | the band's sounding chord, every octave the keyboard has (`guide`, new); handed on when leaving, back on return, cleared on Stop |
| Theory / Circle | a tapped key changes the app key: its scale |
| Songs, Woodshed, Charts, Voice | their now/next targets (`guide`) |
| Exercises | layout hidden during a question, answers revealed (`hideLayout`, `reveal`); weak spots "Light them on the LUMI" |
| Pads | only its 8 pad keys on a dark LUMI (`claim` + `light`) |
| MODX Wave, Live sets, MIDI | with a key split (the MIDI page's split, or a MODX sound whose Parts lie side by side): each key in its Part's color on the MODX Wave page (`claim` + `light`, js/lumi-zones.js); no split: the scale |

## API

- `App.midi.painter`: `{state: 'none'|'starting'|'on'|'failed', why, line, exact, output}`;
  bus event `lights:painter` on every change.
- `App.midi.retryPainter()`: clear a remembered failure and try again.
- Store `lights.painter` false = never use the painter (troubleshooting).
- BLOCKS answers from the LUMI are consumed before `midi:raw`: the Hub
  monitor and graders never see them. The painter's own packets skip
  `midi:out`.

## Tests

`tests/lumi-painter.test.js` drives the real app against `tests/fake-lumi.js`
(the keyboard's side of the protocol, ported from Key Lights). It covers start,
color equality with `App.colors`, guides, Chords, Jam, page switches, pressed
keys, brightness, octave buttons, Pads, Synth zones, LED off, lights
off / Display off / pagehide hand-back, no-answer and old-firmware fallbacks,
no SysEx permission, a non-LUMI keyboard, and no forbidden or settings
traffic. `lights` and `colors` keep testing the note path (`lights` with
`lights.painter` false).

## Still to check on a real LUMI

- The keys still play normally while the program runs (touch, velocity, MPE).
- Octave buttons move both the sound and the lit window together.
- Pressed-white feedback feels right, and colors at brightness 80 match the
  screen on the Keys, Chords and Jam pages.
- Lights & help Off / LUMI Display off return the LUMI to its own program,
  and closing soundLAB does too.
- Split zones with the MODX (MODX Wave, Live sets, MIDI).
- Windows Bluetooth (WinRT MIDI): SysEx reaches the LUMI.
