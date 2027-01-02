# The rig: one wiring for the keyboards and the gear (3.0)

`js/rig.js` = `App.rig` (also `window.SLRig`), loaded right after `js/midi.js`. On screen it is
**My gear**: the cable button in the top bar (`#rig-btn`, sheet `rig`).

The owner, 2026-12-31: "theres some sort of block between soundlab and soundlab gear where i lose
control of the mod via lumi keys", "iron out all the double tap overload midi mess mixed wires ...
first", "all things should feel seamless and linked not a tangle of wires".

Until 3.0 five questions were each answered in another place, by another rule. Now one module
answers them, for every page:

| Question | Before 3.0 | Now |
|---|---|---|
| Who drives the gear? | Every open window did | One window at a time: `App.rig.owner` |
| What does the LUMI play? | The synth, on three pages only | `App.rig.keys()`: soundLAB, Synth or Both, on every page |
| When is soundLAB's own piano quiet? | Three pages each held a mute | `App.rig.quiet(port)`, asked by `js/midi.js` |
| Which port is the synth? | A port NAMED like a synth | It is asked; the answer is kept by port name |
| Is the synth on? | Not known | It is asked again while keys are played |

```
                        soundLAB (the one window that drives)
                 ┌───────────────────────────────────────────────────────┐
 LUMI keys ────▶ │ js/midi.js ─▶ every page: grading, pictures (always)   │
 other keys ───▶ │     │                                                  │
 synth's keys ─▶ │     ├─▶ soundLAB's own piano   unless rig.quiet(port)  │
                 │     │                                                  │
                 │     └─▶ js/midihub.js                                  │
                 │           LUMI ──▶ every keyboard Part  (rig.keys)     │ ──▶ synth output
                 │           other keys ──▶ Thru + Rules                  │     ("Synth plays through")
                 │           synth's own keys ──▶ not sent back           │
                 │                                                        │
 LUMI lights ◀── │ keybed engine + painter: a LUMI only, the owner only   │
                 └───────────────────────────────────────────────────────┘
```

## The roles

| Role | How soundLAB knows it | What it gets from soundLAB |
|---|---|---|
| **LUMI** (keys and lights) | Its port name says LUMI | Key lights. Never the identity question, never music |
| **Synth** | The MIDI page's output (`outInfo()`): picked by hand, or found by itself | The LUMI's keys, Thru, what the MODX Wave, Live sets and MIDI pages send, the identity question |
| **The synth's own keys** | The input its answer came in on (`rig.found[out].in`) | Nothing. soundLAB stays quiet for them and Thru does not send them back |
| **Another keyboard** | Any other input | Thru passes it on, when Thru is on |
| **Helix** | Its port name, or Helix Link | Only what the Helix page sends (its own allow-list). Never asked here |
| **Controller** | Controller Link is linked | Nothing from here: the row only shows it |
| **Never touched** | Windows' Wavetable synth, virtual and loop ports | Nothing |

## One window drives the gear

Web Lock `soundlab-rig`. `App.rig.owner` is `null` (not known yet), `true` or `false`.

- At load the window asks for the lock only if it is free. If another window holds it, this one
  stands back and waits in line.
- **The window that is used takes it**: a tap or a key in a window that is not driving steals the
  lock (at most every 1.5 s). `App.rig.take()` does the same; My gear shows a banner and a
  **Use this window** button.
- A window that is not the owner sends no lights, passes no keys on and keeps its piano quiet for
  MIDI keys (the other window sounds them). It still reads the keys: pictures and grading work.
- Losing the lock calls `App.midi.handover(reason)`: every sounding note is let go, the lights go
  dark and the LUMI's light program ends. The new owner repaints the lights (700 ms later after a
  steal, so the other window can let go first) and looks for the synth.
- No Web Locks in the browser, the claude.ai viewer, or no answer within 1.5 s: the window drives.
- The live 2.8.11 does not know this lock. A 2.8.11 window and a 3.0 window open together both
  drive until the live site is 3.0 too.

## What the LUMI plays: one switch

`App.rig.keys()` = `'app'` | `'synth'` | `'both'`, stored in `rig.keys`. The first value comes from
the old settings (`midihub.lumiPlays` false = `'app'`, `midihub.hear` true = `'both'`, else
`'synth'`). It is one setting in two places: My gear (**The LUMI plays**: soundLAB | Synth |
Both) and the MIDI page (`#mh-keys`, the same three choices). What those keys do on the synth
(channels, bend, Scale Lock, octaves, splits): docs/LUMI-ON-THE-SYNTH.md.

| `keys()` | The LUMI's key sounds | soundLAB's piano for it |
|---|---|---|
| `app` | in soundLAB | plays |
| `synth` | on the synth, on every page (the two drum pages: below) | quiet |
| `both` | on the synth and in soundLAB | plays |

`'synth'` and `'both'` reach the synth only while `App.rig.keysToSynth()` is true: this window
drives, the MIDI page has an output, that output is trusted (below) and it is not a LUMI. If not,
the LUMI plays soundLAB. **A LUMI is never silent.**

**One key, one sound (3.1.1).** On a page of drum pads a key is a pad and nothing else. In 3.0 and
3.1.0 a LUMI key on the Beat Pad hit its pad **and** played the synth (or soundLAB's piano). Now the
page says so itself, with `ownsKeys` in the object it gives `App.register` (`true`, or a function of
the port name), and `App.rig.taken(port)` asks the page on screen: taken = no piano
(`js/piano.js`) and a LUMI's keys do not go on to the synth (`js/midihub.js`). A key that is still
down on the synth when the page changes is let go there. Two pages own keys: Pads (every keyboard)
and the Beat Pad (the LUMI only, while the page is in sight and its switch "LUMI keys: Pads | Synth"
is on Pads, `docs/BEAT-PAD.md`). `taken()` changes nothing for Thru: another keyboard with Thru on
still goes where Thru sends it.

How the keys go on is unchanged from 2.7: every keyboard Part's channel (2.7.0), the bend in each
Part's own range (2.7.5), the band's octave shift (2.8.3). Since 3.0 a LUMI message never takes the
raw Thru path: its MPE channels would land on sixteen Parts.

## Who sounds a key

`js/midi.js` marks a note `mute: true` (soundLAB's own piano stays quiet; lights, pictures and
grading still react) when

```
mutedFrom(port) = "soundLAB plays my keys" is Never
               || ("soundLAB plays my keys" is Auto && selfSounding(port))
               || App.rig.quiet(port)
```

| The key comes from | `quiet(port)` is true when |
|---|---|
| any port, in a window that does not drive | always (the other window sounds it) |
| a LUMI | `keys()` is `'synth'` and `keysToSynth()` |
| another keyboard | Thru really forwards it to a trusted output, and `keys()` is not `'both'` |

`selfSounding(port)` is true for a port named like a synth that makes its own sound, and since
3.0 for the input a synth answered on (`rig.synthIn`). So a MODX behind a MIDI box is not doubled
by soundLAB's piano.

`App.midi.mute(owner, on)`, `muteFrom`, the MIDI page's "App voice" box and the per-page mutes of
the MIDI page, the old Synth page and Live sets are gone. **Never add a mute that a page holds.**

## How the synth is found

It is asked for its name: a Universal Identity Request. It makes no sound. **It is sent in both of
its forms, `F0 7E 00 06 01 F7` and `F0 7E 7F 06 01 F7`** (3.0.1). A MODX answers only the first one:
measured on the owner's MODX8+ on 2026-12-31, 3 of 3 inside 9 ms, and 0 of 3 for the second, the
general "every device" form. 3.0.0 sent only that one, so it never knew his synth: the LUMI could play
into the dead USB port, the synth's own keys were doubled and soundLAB's tempo stayed on hold. Other
makers answer the second form.

- Only the window that drives asks, only on Web MIDI with SysEx allowed, and only after the user
  connected MIDI.
- **Asked by itself**: the MIDI page's output when it was picked by hand; else every output that
  is not on the never-asked list. **Find my gear** asks them all.
- **Never asked** (`SKIP_RE`): a LUMI or ROLI port, a Helix or Line 6 port, Windows' Wavetable
  synth, virtual, loop and thru ports.
- Each port gets 380 ms for its answer, then the next one is asked.
- **While a whole sound is on its way** (a Yamaha bulk dump, soundLAB's own or another program's) the
  synth answers late: about 1.4 s on the real one. `busy()` is true then: the look waits until 400 ms
  after the last piece (at most 25 s), and a question a dump ran into is asked again and is no miss.
- **A new pair needs two answers.** Another program on the same synth asks it too, and its answer
  reaches every window: one answer that came at the right moment by chance never ties a port to it.
- **One instrument, two cables.** A MODX has a setting for which of them it uses (MIDI jacks or USB),
  and the other one is dead. `synthOut()` takes the cable it speaks on now, and `movedTo(name)` says
  where a picked port's instrument went: the MIDI page's output follows it (the pick is kept, My gear
  says "it answers here now, not on <port>") and goes back when it does. It takes about 3 s.
- A synth that is switched on later is found when it first speaks, on any page: a message from an
  input nobody knows starts one more look, and LUMI keys do too while no synth is known.
- The output that was asked and the input the answer came in on are a **pair**, kept **by port
  name** in `rig.found[outputName] = {in, label, kind, maker, t}` (at most 16; one input belongs
  to one output). Example: out `MIDIOUT3 (U6MIDI Pro)`, in `MIDIIN2 (U6MIDI Pro)`, label `MODX8+`.
- `kind` is `'modx'` only for a Yamaha answer of family `00 41` (MONTAGE, MODX, MODX+; the member
  byte names the model). Any other answer is `'device'`: it is shown, and is not used as the synth
  by itself.
- Of several synths that answered, `synthOut()` takes one that answers now before one that is off;
  of the ports of one instrument its port 1; else the newest answer.

API: `found(out)`, `synthIn(in)`, `synthOut()`, `movedTo(out)`, `ownKeys(in, out)`,
`plainPort(name)`, `identity(bytes)`, `probe({all, loud, only})`, `looking()`, `busy()`.

## Is the synth on

Kept for this session only: `alive(out)`, `off(out)` (known, not answering now), `deaf(out)`
(asked, never answered, never known).

- A port that was never asked is not doubted.
- A synth that has answered since soundLAB opened is **off after two questions without an
  answer** (one late answer must not move the LUMI off the synth in the middle of a song). A port
  that has not answered in this session is off after one.
- Any message from the synth's own input counts as an answer.
- It is asked again while the LUMI is played (`nudge()` on a LUMI note-on, at most every 15 s),
  when My gear opens and when the window comes back on screen.
- Off: the chip turns amber and says "<name> not answering", the LUMI plays soundLAB, and the
  synth is asked every 20 s while keys are played. When it answers, the LUMI plays it again.
- `App.rig.settled()` resolves when no automatic look is waiting or running.

## The MIDI page's output

`outInfo()` in `js/midihub.js` returns `{id, name, shared, none, picked, trusted, missing}`. The
select is **Synth plays through** in My gear and **Synth out** on the MIDI page.

| Setting | Output |
|---|---|
| A port picked by hand | That port. Its NAME is saved too (`midihub.outName`) and wins when the browser renumbers the ports |
| Picked, but not connected now | A synth that answered, if there is one. Else **no output**, shown as "<name> (not connected)". Never another device |
| **Find it for me** (nothing picked) | A synth that answered (`rig.synthOut()`); else a port named like a synth, port 1 first, never a LUMI or the Wavetable; else none |
| **Same as key lights** | The app's selected output |

`trusted` says whether a keyboard's keys may be passed on to it by itself: a port picked by hand
is trusted unless soundLAB knows the synth and it is off; a port found by itself is trusted while
it answers. The Device profile goes to Yamaha once, without a message, for a MODX or MONTAGE (by
name or by answer), while a Device was never chosen by hand.

## What is sent, where, and when

| What | Where | When |
|---|---|---|
| Nothing | anywhere | Before the user connected MIDI (My gear's **Connect my gear**, or any Connect button) |
| The identity request | outputs, as above | 0.5 s after the set of ports or the output changed (once per set); Find my gear; a LUMI note-on, My gear opening, the window coming back (one port, rate limited) |
| The LUMI's notes, hold pedal and (with Key Bend on) bend | the synth output, every keyboard Part's channel | While `keysToSynth()`. A key still held there is always released |
| Another keyboard's messages | the synth output, through the Rules | Thru on. Never to a LUMI-named output |
| The synth's own keys | back to the synth | Only with **Its own keys too** (`midihub.loop`: its Local Control is off), and then channel messages only |
| Key lights | a LUMI found by its name | Only from the window that drives. Another LED keyboard only after Lights On for that keyboard (`lights.other`), never the synth output |

`js/rig.js` itself sends nothing but the identity request.

## Held keys

A note that came through Thru or from the LUMI is a live note
(`App.midi.bindMusicalOutput(id, live)`). A window that loses focus, an app that goes to the
background and a page change no longer cut it (`flushMusicalOutputs(reason, lumiOnly, keepLive)`).
What still lets every note go: closing the page, **All notes off**, a changed output, Thru switched
off, a Rules or channel change, a scale or Scale Lock change, and a window that stops driving.

A port that only opens or closes is not a change any more (`inventoryPrint`): it used to cut every
sounding note. One `midi:state` goes out per real change (`announceOnce`).

## The lowest-key double-tap

While `remote.dbl` is on, the lowest key is reserved on every page that allows it (a module's
`remoteKey`: most pages): that key makes no sound, is no answer and does not reach the synth. It
read as a dead key. 3.0 switches it off once (marker `remote.dbl3`). Settings › Hands-free
control or `App.remote.setDoubleTap(true)` turn it on again; My gear then names it.

## My gear, the sheet

- Not connected: **Connect my gear** (one press, the one MIDI question of the browser).
- Rows: LUMI (lights state, a Lights button), Synth (name, port, where its own keys come in, "not
  answering"), Helix (Helix Link or a MIDI port), Controller (only when linked).
- **Synth plays through** and **The LUMI plays**.
- Lines that say what can keep a key silent, each with its own Turn off: Scale Lock on, "soundLAB
  plays my keys" on Never, the lowest-key double-tap.
- **Find my gear**, **All notes off**, **Sound in and out** (opens Settings).
- While another window drives: a banner and **Use this window**.

The sheet is rebuilt only when it would read differently and keeps the focus, so nothing moves
under a finger. The chip shows a dot (grey: not connected or nothing found; green: gear found;
amber: another window drives, the synth is not answering, or the LUMI is set to a synth it cannot
reach) and, from 1400 px, a few words ("LUMI plays MODX8+").

`App.rig.status()` is what the sheet and the chip show; the bus event `rig` carries it on every
change. `App.rig.open()` opens the sheet.

## What replaced the Gear panel

From 2.7.0 to 2.8.11 the gear pages were a second page (`gear.html`, "soundLAB Gear"), from 2.8.0
also a side panel inside soundLAB (an iframe) and a pop-out window. `docs/GEAR-PANEL.md` described
that. 3.0 removed all of it:

| 2.8 | 3.0 |
|---|---|
| `gear.html`, its own shell, manifest and icon | The Gear section of the one app: Synth, Live sets, Helix, Beat Pad, MIDI. `gear.html` only forwards an old link |
| The panel (iframe), the divider, the pop-out window (`js/geardock.js`) | Gone. A gear page is a page |
| `js/bind.js`: who else is open, which window closes itself, `busy()` | Gone. Nothing is moved or closed by a rule |
| `App.bind.owner()` / `mine()`: which half sounds a key, which half the pedal fires in | `App.rig.owner`: one window drives the gear |
| `App.midi.mute('gear')`, the Synth pages' mutes | `App.rig.quiet(port)` |
| `App.openApp('gear', page)` | `App.switchTo(page)` |
| "Play on synth" handed the file over a BroadcastChannel (`js/gear-inbox.js`) | It opens the MIDI page's Player in this window |
| Gear never sent a LUMI anything (2.7.6) | One window lights the LUMI: the one that drives |

Suite `gear` checks that the deleted files stay off the disk, `docs/GEAR-PANEL.md` among them.

## Tests and stand-ins

- Suite `rig` (`tests/rig.test.js`): a stand-in rig named like the owner's ports - a LUMI, a
  U6MIDI Pro box (three ins, three outs) with a MODX8+ behind `MIDIOUT3` that answers on `MIDIIN2`,
  a silent USB port `MODX-1`, Windows' Wavetable synth and a Helix. It covers who is asked, the
  pair by name, the switch and its twins, every page, the synth's own keys, Thru, held keys, a
  synth that stops answering and comes back, a port that leaves, two windows, and what happens
  before Connect.
- `tests/env.js` adds a helper to every browser context: a stand-in **output named MODX or
  MONTAGE answers the identity request as a MODX8+ on the input of the same name**. Like the real
  one it answers only the `F0 7E 00 ...` form: a stand-in that answers any form hides the fault
  3.0.0 had.
  `noIdentity: true` on the output keeps it silent; `window.__rawIdentity = true` switches the
  helper off (suite `rig` builds its own answers). The question is not handed to the stand-in's
  recorder, so byte counts in older suites did not change.
- Suite `modxreal` (`tests/modxreal.test.js`, 3.0.1): a MODX8+ that behaves as measured on the real
  one (the one form it answers, its own clock and Active Sensing all the time, 453 pieces of a whole
  sound in 10.5 s, late answers meanwhile, one dead cable). `node tests/modxreal.test.js <block>`
  runs one of its blocks: `found`, `picked`, `read`, `others`, `later`.
- A suite that reads `midi:out` or the MIDI page's Monitor waits for `App.rig.settled()` first.
- `App.rig.tune({win, stale, retry, again})` shortens the timings for a suite.

## Still to try on the real rig

Everything above ran on stand-in ports. Measured on the real MODX8+ (2026-12-31, questions only):
the form it answers, its answer (`43 00 41 6A 06 00`: member byte 6A = MODX8+, as in the vendored
library), the time it takes, and that it sends its own clock all the time (Clock Out was on). The
rest was not confirmed on the real LUMI and MODX when 3.0.1 was written:

1. The app itself finds it through the MIDI box. Its MIDI I/O setting must match the cable (MIDI
   for MIDI cables, USB for the USB cable).
2. The switch from one cable to the other while soundLAB is open.
3. The first look with a MIDI box: every plain output with nothing behind it costs 380 ms.
4. A LUMI key plays every keyboard Part from every page, and soundLAB is quiet for it.
5. The MODX's own keys: no second piano note from soundLAB, nothing sent back.
6. A held key survives a click into another window and a page change.
7. The MODX switched off while the box stays plugged in: "not answering" after two questions,
   the LUMI plays soundLAB, and it comes back by itself when the MODX is on again.
8. Two real windows (the installed app and a browser tab): the one that is used takes the gear;
   the LUMI's lights go dark and come back without a white flash.
9. The live 2.8.11 and the beta 3.0 open together: both drive, as written above.
10. A phone or tablet with the native MIDI bridge: no identity request is possible there, so the
    output is the app's selected one. Not tried.

## Rules

- A LUMI message never takes raw Thru.
- The synth is never guessed as "any other port", and another device never stands in for a port
  that is gone.
- Note-ons are never sent as "lights" to anything but a LUMI, or a keyboard the user turned
  lights on for.
- No page holds a mute. Ask `App.rig`.
- One `requestMIDIAccess` per page (`App.midi.webAccess()`).
- A new sender of music to the synth goes through the MIDI page's output (`SLMidiHub.api`), so the
  LUMI guard, the Rules and the note ledger hold.
- Never bring back `docs/GEAR-PANEL.md`, a second document, or an iframe for a part of the app.
