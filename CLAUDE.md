# soundLAB — agent guide

Guitar + keys practice PWA (vanilla HTML/CSS/JS, no build step) + Android
WebView wrapper. GitHub: https://github.com/mreindl118-boop/GuitarPak
Branded **soundLAB** (formerly GuitarLab) since v0.43.0 — the rename is
user-facing ONLY: storage keys stay 'guitarlab.*', the APK ships as
soundLAB-alpha.apk (a GuitarLab-alpha.apk copy keeps old links alive), and
internal ids/comments are untouched. ANDROID (v0.70.2): the app is now
com.mreindl.soundlab signed with soundlab.keystore (new key) — the old
com.mreindl.guitarlab (old key) is retired; users installed the new app and
deleted the old one. The wordmark is a
custom SVG letterform set (stems = piano black keys: flat top, rounded
bottom): inline in index.html's header (theme-aware via currentColor +
--accent), standalone in icons/logo.svg, app icon icons/icon.svg (three
black keys on amber) rendered to icons/icon-192/512.png.

## soundLAB 2.0 (branch `v2`) — read first

3.6.0 (BETA ONLY, 2027-01-02; sw CACHE v73; numbers by merge order): MY VOICE PLAYS (the owner: "I want to add the features
from vochlea", "to soundLAB and local connectivity with FL studio?"). Hum or sing on the Voice page and a sound plays the
tune, or the chord of the key on each note, in the app's key: row "My voice plays" Nothing | Notes | Chords, "On" soundLAB |
MODX | FL Studio, fold "How it plays"
(js/voiceplay.js = App.voicePlay, prefix vp-, store vx.vp*; mounted by js/vocal.js, which owns the input). js/voice-notes.js
(SLVoiceNotes, pure) = the ONE place that decides which note is meant: `ear` (190 looks a second) + `notes`; `care` 0 fast ..
1 clean; it runs on the audio thread (js/voice-notes-worklet.js). Its constants were set against a made-up singer
(tests/voice-kit.js, 24 voices): change one = run suite voicenotes AND the numbers in docs/VOICE-PLAYS.md again. A SUNG NOTE
IS A 'midi:note' with voice: true (mute: true when something else plays it): a page that takes keys off a keyboard by their
PLACE (pads, an answer by key, the LUMI's octave) leaves voice ones out. OF A HUMMED CHORD
only the lowest note is the player's (part 'root', sung = as hummed); the others say part 'chord': whoever counts what was
played skips those. FL STUDIO = A LOOP PORT (loopMIDI, Windows' own
loopback): App.midi.isLoop(name); what soundLAB sends into one comes back and is dropped once (wentRound / cameRound in
js/midi.js); js/rig.js never asks one who it is. IT PLAYS ON behind other windows and on other pages (App.audioIn.behind;
mark #vp-chip in the top bar), off at every start. Another player of the synth's notes names itself: SLMidiHub.api.playKey(n,
vel, who). No recording of a person goes into this repo. Suites voicenotes (pure Node), voiceplay. docs/VOICE-PLAYS.md.
3.5.0 (BETA ONLY, 2027-01-02; sw CACHE v72; numbers by merge order): HOW A LUMI KEY FEELS (the owner: "i want the lumi key
bend to be a variable amount and on a variable bend curve", "all kinds of stuff like that?"). Three lines to pull, Slide |
Press | Hit, in the LUMI tab beside the wave (js/lumipanel.js, prefix lt-, mounted by js/modxwave.js; only there with a LUMI;
SLModxWave.touch(g) opens it: the small line beside "Bend on", "Curve" in the key menu's Bend strength). js/lumitouch.js =
App.lumiTouch, the ONE place that says what a finger on a LUMI key means (pure SLLumiTouch for Node): turnOf(port, channel) =
where the pitch wheel would stand, -1..1; hit(v) = the velocity that plays; press(v) 0..1 and its job (off | vibrato | louder |
bend | own). ALL OF A SLIDE = A FULL TURN OF THE WHEEL: how far a finger goes is the finger's (`reach`, half a key at first,
learned from three of the last five slides), never the protocol's 48 half steps; half steps = the sound's own, or the picked
amount (lumi.slide.n, 1-12). midi.bendRange is for OTHER keyboards' wheels now. AN AMOUNT IS TOLD TO THE PARTS (registered
parameter 0, js/midihub.js "HOW FAR": sizeParts / sizeHome): right before the first bend, and every Part gets its own number
back; it is a setting in the synth's edit memory, so a new way for the LUMI to stop playing a synth calls sizeHome(). Pressing:
one value per Part, the hardest key speaks (pressing(), it turns the Mod / Expression wheels: ctlOut() = the hand and the finger
together). Nothing of it is ever sent to a LUMI. Suite lumitouch. docs/LUMI-ON-THE-SYNTH.md "What a key feels", "The bend".
3.4.0 (BETA ONLY, 2027-01-02; sw CACHE v71; numbers by merge order): WHEELS BESIDE THE KEYS OF THE MODX WAVE PAGE (the
owner: "can we add lumi key pitch bend to apply to the mod x pitch wheel? add a pitch wheel and expression wheel slider").
Bend, Mod (CC 1), Expression (CC 11) = #mw-wheels, WHEELS in js/modxwave.js, SLModxPaint.wheel; the wiring = js/midihub.js
"THE WHEELS": SLMidiHub.api.wheel(id, at, now) / wheels() / wheelsHome(), bus 'midihub:wheel'. PLAYED, NOT SET: no Undo,
straight over MIDI also while the MODX Wave program is linked, to every Part the keys play; the same number to each Part
(the MODX's own wheel does that), Scale Lock on = from scale note to scale note. They FOLLOW the MODX's own wheels and
pedal (ownWheel(), nothing goes back), a LUMI key that is slid, the MIDI page's sliders. Mod and Expression GO BACK TO REST
when the page, the sound or the output changes: never leave a synth quiet because of a wheel nobody sees. Each has its own
finger (`holds`, beside the page's one `drag`). "Bend on" in the LUMI's tag (.mw-pbend) = the app's ONE Key Bend, switched
on once by that page (marker mw.bend), never a second switch. A CABLE IS NARROW: what only moves goes through paced() (at
most once in 10 to 20 ms, always the newest value, the last one always arrives; a waiting bend goes before the next note),
bent = what each channel has: nothing twice. Send a stream of anything to the synth that way. Suite modxwheels.
docs/MODX-WAVE.md "The wheels", docs/LUMI-ON-THE-SYNTH.md "The bend".
3.3.0 (BETA ONLY, 2027-01-02; sw CACHE v70; numbers by merge order): ONE PAGE FOR THE MODX'S SOUND, THE OLD SYNTH PAGE IS
OUT (the owner's plan: keep the old sound page until the new one works on the real MODX, "then take it out"; it worked
there on 2027-01-01, twice). GONE: page 'deck' (an old link lands on 'modxwave', MOVED.deck), js/synthtab.js (SLSynthTab),
js/synthdeck-modx.js (SLDeckModx), js/modx-lib.js (MODXLib), docs/SYNTH-DECK-MODX.md, suites synthtab + synthdeck-modx.
WHAT THE ENTRIES BELOW SAY ABOUT THOSE FILES, "the Deck", "the Synth page" and #dx-* IS HISTORY; docs/MODX-WAVE.md "In
place of the Synth page" says where each thing is now (#sdk-undobar: on MIDI and Live sets only). Gear = MODX Wave | Live sets | Helix | Beat Pad
| MIDI. js/synthdeck.js STAYS: it is the MIDI page's view "Controls" (knobs, buttons, saved sounds, scope, map) for any
synth. WHO DOES ITS JOBS: App.modx.keyParts / spans / partsOf / bendRange = which Parts a key plays (the LUMI's channels
and bend in js/midihub.js, the key colors of a split in js/lumi-zones.js = SLLumiZones): js/modx.js asks the MODX for just
that, a third of a second, on every page (eng.peek; the 10 s dump is gone: ask for values, never for a dump). js/connect.js
(SLConnect) = what is missing between soundLAB and the synth, as a box (Live sets) or a state (MODX Wave). LIVE SETS: the
sound that is on now goes on a slot with one tap (soundNow(), App.modx.soundNow() = the MODX's own answer; docs/LIVE-SETS.md).
Pedal: Scenes on MODX Wave, programs on MIDI > Controls (App.synthDeck.remote). WHAT IS PLAYED, on MODX Wave, in the place
of the hint over the wave (key() / paintPlayed() / paintParts() / paintLevel()): the chord (Theory.chordOf(midis, names),
the ONE chord finder, Chord charts use it too), how hard, the Parts that sound glow in the Room and over the keys, how loud
the MODX comes in with "Too loud" / "No sound"; the looks at the sound keep the frame loop awake, never the bars. LOW
WINDOWS: the faders with their names are in sight from 785 px high (1280 px wide; 820 px from 1120 wide), sums --mw-tall /
--mw-rail / --mw-rest. Suites
modxplays, livesets, lumizones (new), modxwave*, lumiplays, rig. docs/LUMI-ON-THE-SYNTH.md took over docs/SYNTH-TAB.md.
3.2.0 (BETA ONLY, 2027-01-01; sw CACHE v69; numbers by merge order): FADERS ON THE MODX WAVE PAGE (the owner: "eq faders
add them to the app", "envelope portamento and filter faders"). js/modxwave.js FADERS = five groups, always in sight under
the wave and the Room: EQ (the master's five bands; one Part picked = its own three), Filter, Filter envelope, Envelope,
Portamento. THEY HAVE NO SETTINGS OF THEIR OWN: fader, dot on the wave and line in Details are one setting (X.value /
X.grab) and light up together. Portamento = ONE fader for glide + glideTime (SLIDE: 0 = off, its time stays), both in one
pull. A finger takes only the knob, beside it the page scrolls; a mouse takes a fader anywhere. Little pictures =
SLModxPaint.mini. WHAT THE HAND DID = one sentence in the foot AND beside the sound's name while the foot is out of sight
(#mw-told, class low), a tick (class sure) when the MODX has it; `byhand` = no focus frame for a mouse or finger.
"Checked on the MODX" comes once, when EVERY change came through, never after "kept its own value", and a read-back goes
before all other questions (js/modx-wire.js settled() / idle()). THE ROOM: spread() puts balls side by side instead of on
each other (near = loudness always, left / right then only nearly Pan), names take the best of 14 places. The wave's height
(--mw-tall) leaves room for the faders from 1120 px: a new row on this page comes out of that sum. Suite modxfaders.
docs/MODX-WAVE.md "The faders".
3.1.1 (BETA ONLY, 2026-12-31; sw CACHE v68; numbers by merge order): ONE KEY, ONE SOUND (the owner: "iron out all
the double tap overload midi mess mixed wires"). A LUMI key on the Beat Pad hit its pad AND played the synth (or
soundLAB's piano). `ownsKeys` in App.register (true | fn(port name)) = the page on screen plays that keyboard's keys
itself; App.rig.taken(port) asks it: no piano (js/piano.js), a LUMI's keys do not go on to the synth (js/midihub.js;
a key still down there is let go). Pads = every keyboard; Beat Pad = the LUMI, while in sight and its switch #bp-lumiseg
"LUMI keys: Pads | Synth" (bp.set.lumi, shown only while App.rig.keysToSynth()) is on Pads. A new page of pads sets
ownsKeys; never a second way. WHAT THE SYNTH'S ANSWER CHANGES IS SAID EVERYWHERE: the answer comes half a second after
MIDI, so a page that names the output, or says there is none, repaints on 'rig' too, not only on 'midi:state' (Live
sets kept "No synth output", the MIDI page "-> MODX-1"); js/midihub.js init() takes in a MODX that answered before the
page was built. SLConnect.autoConnect() returns a promise (done = the browser has answered): the MODX Wave page says
"MIDI is blocked" at once. ON-SCREEN TEXTS SAY TODAY'S NAMES: never "the Hub", "the Deck" (the MIDI page's first view
is "Controls"). Suites rig, modxreal (block says), midihub, modxwave-side.
3.1.0 (BETA ONLY, 2026-12-31; sw CACHE v67; numbers by merge order): THE MODX WAVE PAGE (the owner, about his own
Windows program MODX Wave: "fix soundlab so that this is the gold standard"). Read docs/MODX-WAVE.md before touching
js/modx-wire.js, js/modx.js, js/modx-look.js, js/modx-paint.js, js/modxwave.js or css/modxwave.css. Page 'modxwave' =
the FIRST pill of the Gear section, prefix mw-, on App.modx. TWO WAYS TO THE INSTRUMENT, ONE FACE: 'link' = the MODX Wave
program on the same PC (ws://127.0.0.1:4597; it lets in the published site only; it keeps the one Undo list) and 'midi' =
soundLAB itself (one setting at a time, every change read back). THE PROMISE: while linked (App.modx.yielding())
soundLAB asks the MODX NOTHING and changes nothing itself: js/rig.js does not even send its question
(App.rig.told); the Live sets and MIDI pages take the promise back
(hello yield false) while they are open. A new module that sends the synth anything but notes and the clock asks
App.modx.yielding() first. ONLY VALUES: allowed() in js/modx-wire.js is the one list of what may go out; never STORE,
never a System setting, never raw bytes past it. js/modx-wire.js and js/modx-look.js are ports of that program's own
rules (tried on the real instrument): keep them the same. Also: the on-screen keys of the
page play every keyboard Part (SLMidiHub.api.playKey); App.audioIn.listen(tag, name, ask) / ear / unlisten = an input
only to look at, never to the speakers; data/modx-performances.json has all 2,227 factory names + `kinds`;
.sl-stage = dark in both themes; the top bar takes ONE ROW from 1024 px
(tabs without icons, 901-1290 px); up to 640 px the strip of a section's pages (#subnav) stays ONE ROW that slides
(Gear has five; paintSubnav brings the open one into sight; a second row pushed the Beat Pad's last pads off a phone).
Suites
modxwire + modxlook (pure Node), modxwave, modxwave-side, modxlink (helpers tests/modxwave-kit.js; stand-ins
tests/fake-modx.js = the MODX, tests/fake-modxwave.js = the program).
3.0.1 (BETA ONLY, 2026-12-31; sw CACHE v66; numbers by merge order): THE MODX IS FOUND + THE LOOK-ALIKE KEY
(the owner: "the gear side is still broken after the 3.0 rebuild"; a song in A major shown as "Gb minor").
(1) js/rig.js asked "who are you?" only as F0 7E 7F 06 01 F7; HIS MODX8+ NEVER ANSWERS THAT, it answers only
F0 7E 00 06 01 F7 (measured 12-31: 3 of 3 in 9 ms). So 3.0.0 never knew the synth: LUMI into the dead USB port
"MODX-1", its own keys doubled, soundLAB's tempo on hold (his MODX sends its own clock all the time). Now both
forms (REQS), and: a dump on the wire (busy(): 453 pieces, 10.5 s on 5-pin MIDI) = answers come ~1.4 s late,
the look waits and asks again; a NEW pair needs two answers (another program's answer arrives here too); one
MODX on two cables = the one it speaks on now (movedTo(); the MIDI page's outInfo() gives moved, the pick
stays saved); an unknown input that speaks, or LUMI keys while no synth is known = one more look. The MODX view
(js/synthdeck-modx.js read()) reads once, on the port that answers, and shows "Reading the MODX… NN %"
(READ_PIECES 450). A STAND-IN MUST BE AS DEAF AS THE REAL ONE: tests/env.js, rig, clock answer only the 00
form; suite modxreal = the measured MODX. (2) js/modefinder.js: the LOOK-ALIKE (A major <-> F# minor, the same
seven notes) needs LOOK_LEAD .10 more, LOOK_HOME of the arrivals and LOOK_SEC 45 s, and never wins when the
database AND the listening check both named the key (opts.both, nowplaying bothSay()); one-note modes only when
the changed note is used INSTEAD of the plain one (A G D E stays A major). (3) NAMES OF KEYS: ONE RULE,
Theory.keyNames(root, scale) = the 12 note names as that key writes them (F# minor, C minor with Eb Ab Bb, D
harmonic minor with Bb AND C#, A blues with Eb); hand it to pcName / midiName / chordName / scaleInfo where a
preferFlat went. FLAT_KEYS alone is for a root without a scale (MAJOR keys only: it made "Gb minor"). The key
menu's root list renames itself for the scale beside it. Suites keynames (pure Node), modes, modxreal.
3.0.0 (BETA ONLY, 2026-12-31; sw CACHE v65; numbers by merge order): ONE APP, ONE WIRING, A NEW LOOK (the
owner: "theres some sort of block between soundlab and soundlab gear where i lose control of the mod via lumi
keys", "we need this to be a seamless app", "iron out all the double tap overload midi mess mixed wires ...
first", "all things should feel seamless and linked not a tangle of wires", "rename anything you need to make
this app more legible and simple ... relaunch it with a new look too so i know its happened. 3.0"). Read
docs/RIG.md before touching js/rig.js, the MIDI page's output, Thru or who sounds a key, and
docs/DESIGN-SYSTEM.md before a new control or color. WHAT THE ENTRIES BELOW SAY ABOUT "soundLAB Gear" AS A
SECOND APP IS HISTORY (2.6.2 to 2.8.11: the Gear space, gear.html's own shell, the side panel, the pop-out
window, js/bind.js, js/geardock.js, js/gear-inbox.js, App.appId / openApp / docked, window.SL_APP,
NO_LUMI_OUT, App.midi.mute / muteFrom, the Hub's "App voice" and "LUMI plays" boxes): that code is gone. What
each feature DOES still holds; WHERE it runs and WHO sounds a key is this entry.
STAGE 1, ONE DOCUMENT: the Gear pages are normal pages of index.html. js/app.js: PAGES = one flat list of 20
(HOME = PAGES[0] 'quiz', the last page in app.tab), GROUPS = six sections named for what is in them: Practice
(gtheory: practiceplan "Today", quiz, shed, theory) | Guitar (ginst: fretboard, chords, tab, notation, tuner) | Keys
(gkeys: piano, chart, pads) | Voice (gvoice: vocal) | Songs (gplay: songs, jam) | Gear (ggear: deck, liveset,
helix, beatpad, midihub = the pills Synth | Live sets | Helix | Beat Pad | MIDI). Learn / Play / Train were
three words for practice; gprac, gsynth, ghelix and gbeat are gone (a section still remembers its page in
app.gtab.<gid>). PAGE IDS DID NOT CHANGE: App.switchTo(id) and every bus link work as before. OLDER TEXT,
READ IT SO: Learn > Exercises / Plan / Circle and Train > Woodshed = Practice > ...; Learn > Chords and Train >
Tuner = Guitar > ...; Train > Voice = Voice; Play > Songs / Jam = Songs > ...; Synth > Deck / Live / Hub =
Gear > MODX Wave / Live sets / MIDI ("the Hub" = the MIDI page, "the Deck" = the Synth page, out in 3.3); the Helix tab and
the Beat Pad tab = Gear > Helix / Beat Pad. index.html
loads the Gear modules after js/pads.js (midihub, connect, synthlive, synthdeck-maps, synthdeck-scope,
synthdeck, helix, controllerlink, beatpad-dsp, beatpad-engine, beatpad) and
css/beatpad.css. gear.html = a FORWARDER with no app code: it reads guitarlab.app.lastTab.gear (deck | liveset
| midihub | helix | beatpad, else deck), writes guitarlab.app.tab and location.replace()s to index.html; it
stays in sw.js ASSETS so an old shortcut or link still lands. DELETED (suite gear checks that they stay off
the disk): js/bind.js, js/geardock.js, js/gear-inbox.js, gear.webmanifest, icons/gear.svg + gear-192.png +
gear-512.png + gear.ico, docs/GEAR-PANEL.md (in its place: docs/RIG.md "What replaced the Gear panel"; never
add a file of that name while the suite checks it), tests/geardock.test.js. WHAT REPLACED WHAT:
App.openApp('gear', page) / App.appUrl -> App.switchTo(page); App.appId, App.docked, App.space / setSpace,
window.SL_APP, window.SL_BIND, html.sl-docked, .tabbar-gear, the GEAR badge (.tag-gear) -> nothing, it is one
app (a module never asks where it runs); App.bind.owner() / mine() / leader() -> App.rig.owner (stage 2);
App.bind.busy(tag, on) -> nothing (no rule moves or closes a page any more; a new module with a transport
makes no such call); Songs' "Play on synth" -> SLMidiHub.player.loadFile(name, buf) / loadScore(score) +
show() in THIS window, with a toast (no BroadcastChannel 'soundlab-gear'); Hear input's yield to the other
window, the pedal's "where the hand was last", the docked key menu and 2.8.10's range follow by storage event
-> removed, not needed. Two WINDOWS of soundLAB still share the one store by storage events: key / scale /
mode, tempo and time signature (source 'other-app'), theme, accent, volume, Scale Lock, Help level, note
colors, Key Bend + its strength, the keyboard input. NEW: App.moduleOf(page) = a page's module or null (for
the master transport). js/help.js welcome() is ONE first-run tour again: the six sections + My gear. NEVER
AGAIN: a second document, iframe or window for a part of the app; a module that checks which app it is in.
Suites: gear, nav, trim rewritten; geardock deleted; assets, beatpad, context-global, diag, flow, helix,
lumi-painter, midihub, oneopen, prompts, quiz, synthtab, vocal brought to one app; env.GEAR_URL is still
gear.html ON PURPOSE (those suites start like an old shortcut and must land in the one app).
STAGE 2, ONE WIRING = js/rig.js (App.rig = window.SLRig, loaded right after js/midi.js; sheet 'rig' "My
gear" behind the cable button #rig-btn; store rig.keys, rig.found; bus 'rig' = status() on every change).
WHAT WAS WRONG: the LUMI reached the synth only on three pages; the synth was known by its USB port NAME
only, so a MODX behind a MIDI box (out "MIDIOUT3 (U6MIDI Pro)", its answers on "MIDIIN2 (U6MIDI Pro)") got
one channel instead of every keyboard Part, no MODX view, and its own keys doubled by soundLAB's piano; key
lights went to whatever output was selected (a synth played them as notes); three pages muted soundLAB's
piano by themselves; two windows both drove the gear. NOW ONE MODULE ANSWERS, FOR EVERY PAGE:
(1) WHO DRIVES: one window at a time, Web Lock 'soundlab-rig' (App.rig.owner null | true | false; take() =
steal). The window that is USED takes it (a pointerdown / keydown in a window that is not driving, at most
every 1.5 s); a window that is not the owner sends no lights (lightOutputRoute() null), passes no keys on
and keeps its piano quiet for MIDI keys; losing the lock = App.midi.handover(reason) (flush, lights dark,
painter stopped). No Web Locks, the claude.ai viewer, or no answer in 1.5 s = owner. The live 2.8.11 does not
know the lock: a 2.8.11 window and a 3.0 window open together both drive.
(2) WHAT THE LUMI PLAYS: App.rig.keys() 'app' | 'synth' | 'both' (rig.keys; the first value comes from the
old midihub.lumiPlays / midihub.hear). ONE setting in three places: My gear ("The LUMI plays": soundLAB |
Synth | Both), the MIDI page's #mh-keys (the same three), and SLMidiHub.api.lumiPlays for code. Synth / Both
= the LUMI plays the synth ON EVERY PAGE, but only while keysToSynth() (owner, a Hub output that is there,
trusted and not a LUMI); else it plays soundLAB: NEVER A SILENT LUMI. 2.7.0 / 2.7.5 / 2.8.3 (every keyboard
Part's channel, the bend in each Part's own range, the band's octave shift) are unchanged; LUMI_PAGES is gone.
(3) WHICH KEYS soundLAB SOUNDS: js/midi.js mutedFrom(port) = voice Never || (voice Auto && selfSounding(port))
|| App.rig.quiet(port). quiet(): not the owner -> true; a LUMI -> only while keys() is 'synth' and
keysToSynth(); another keyboard -> only while Thru really forwards it to a trusted output and keys() is not
'both'. selfSounding() is also true for the input a synth ANSWERED on (rig.synthIn). GONE: App.midi.mute(owner,
on), muteFrom, the Hub's #mh-hear "App voice" and #mh-lumiplays, and the three per-page mutes (Hub, Synth
tab, Live sets). Never add a per-page mute: ask App.rig.
(4) WHICH PORT IS WHAT: the synth is ASKED (Universal Identity Request, both forms since 3.0.1: no sound; 380 ms
per port; only the owner, only Web MIDI with SysEx, only after the user connected MIDI). Asked by itself: the
Hub's output when it was picked by hand, else every output not in SKIP_RE (never a LUMI / ROLI, a Helix /
Line 6, Windows' Wavetable, a virtual or loop port); "Find my gear" asks them all. The output asked and the
input that answered are a PAIR kept BY PORT NAME in rig.found[out] {in, label, kind, maker, t} (cap 16).
kind 'modx' only for Yamaha family 00 41 (MONTAGE / MODX / MODX+ by member byte, label e.g. "MODX8+"), else
'device'. found(out), synthIn(in), synthOut() (of several: one answering now first, port 1 of one instrument,
else the newest), ownKeys(in, out), plainPort(name).
(5) IS THE SYNTH ON: alive(out) / off(out) / deaf(out), this session only. It is asked again while the LUMI
is played (nudge() per LUMI note-on, at most every 15 s; My gear opening and the window coming back ask too;
any message from the paired input counts as an answer). Answered here before: off after 2 misses; never
answered here: after 1. Off = the chip turns amber ("<label> not answering"), the LUMI plays soundLAB, and it
is asked every 20 s while keys are played until it is back. App.rig.settled() = no automatic look pending or
running.
THE MIDI PAGE'S OUTPUT (js/midihub.js outInfo() {id, name, shared, none, picked, trusted, missing}): a port
picked by hand is saved with its NAME (midihub.outName) and found again by name when Chrome renumbers; picked
but not connected = a synth that answered, else NO output and "<name> (not connected)": NEVER ANOTHER
DEVICE. Nothing picked ("Find it for me") = rig.synthOut(), else a port NAMED like a synth (port 1 first;
never a LUMI or the Wavetable), else none. The Device profile goes to Yamaha ONCE and quietly (autoProfile(),
no toast) for a MODX / MONTAGE by name or by answer; a MODX is known by
rig.found(out).kind 'modx'. THRU: a LUMI message NEVER takes Thru (lumiMsg only); the synth's own keys are
not sent back to it (ownKeys) unless "Its own keys too" (#mh-loop, midihub.loop; channel messages only).
LIGHTS (js/midi.js): only the owner lights; key lights go to a LUMI, found by its name (unless midi.lumi is
false); another LED keyboard only after Lights On for THAT keyboard (lights.other = its name) and never the
Hub's output. LIVE NOTES: a note that came through Thru or from the LUMI is 'live' (bindMusicalOutput(id,
live), flushMusicalOutputs(reason, lumiOnly, keepLive)): a window that loses focus or a page change no longer
cuts a held key (pagehide, All notes off and a changed Hub output still do); onstatechange acts only when a
port came, went or changed (inventoryPrint: a port's open / close used to cut every sounding note) and
announces ONE 'midi:state' per change (announceOnce). THE LOWEST-KEY DOUBLE-TAP (remote.dbl) is switched off
ONCE (marker remote.dbl3): while on, that key is reserved and silent on every page that declares remoteKey
(most pages), which read as a dead key (the owner chose "Just play (shortcut off)" on 2026-12-18); Settings or
App.remote.setDoubleTap(on) turn it on again. MY GEAR (rig.js paint()): "Connect my gear" (#rig-connect, one
press = App.midi.enable(), the one MIDI question), rows LUMI / Synth / Helix / Controller, "Synth plays
through" (#rig-out), "The LUMI plays", the HUSH LINES (.rig-hush, data-rigfix lock | voice | dbl: Scale Lock
on, "soundLAB plays my keys" on Never, the double-tap; each says it can keep a key silent and has its own
Turn off), "Find my gear" (#rig-find), "All notes off" (#rig-panic), "Sound in and out", and a banner +
"Use this window" (#rig-take) while another window drives. It is rebuilt only when its HTML changes and
keeps the focus. Chip #rig-btn: .rig-off | .rig-warn | .rig-ok (a dot) + words (.rig-words) from 1400 px.
NEVER AGAIN: a LUMI through raw Thru; the synth guessed as "any other port"; another device standing in for
a lost port id; note-ons as "lights" to anything but a LUMI or a keyboard the user turned lights on for; a
mute held by a page; a second requestMIDIAccess. TESTS: suite rig (stand-in ports named like the
owner's: a LUMI, a U6MIDI Pro box with a MODX8+ behind MIDIOUT3 / MIDIIN2, a silent "MODX-1", the Wavetable,
a Helix). tests/env.js gives EVERY suite an identity answer: a stand-in output NAMED MODX / MONTAGE answers
as a MODX8+ on the input of the same name (noIdentity: true on the output = it stays silent;
window.__rawIdentity = true = off; the question never reaches a stand-in's recorder); a suite that reads
'midi:out' or the Monitor awaits App.rig.settled() first. All of this ran on stand-ins: docs/RIG.md "Still to
try on the real rig" is the list for the first session with the real LUMI and MODX.
STAGE 3, THE LOOK ("console": a cool graphite ground, tube amber the ONE accent, flat surfaces, hairlines).
(a) HIDDEN MEANS HIDDEN: css/style.css `[hidden] { display: none !important; }`. An element with the hidden
attribute stayed on screen wherever a class gave it a display of its own (.row, .mh-chk, label.field: the
MIDI page's Connect button after connecting, "Its own keys too", the Player's Change key row, the Synth
page's Add bank and "+ lane" forms, a stray dot on Songs). Suite gear sweeps every
page, the three sheets, the MIDI page's views and the key menu for a hidden element still on screen: never
work around `hidden` with a class, never drop the rule. (b) TOKENS, both layers together: css/style.css
:root dark --bg #0d1014, --panel #12161b, --card #171b22, --card2 #20262f, --inset #0a0c10, --line #252b35,
--text #eef1f5, --muted #98a1ae, --label #c0c7d2, --accent #ffab47 (unchanged); light --bg #f2f4f7, --card
#ffffff, --text #1b1f27, --accent #d97e0f. css/tokens.css dark --sl-bg #0d1014, --sl-bg-raised #12161b,
--sl-surface #171b22, --sl-surface-2 #20262f, --sl-ink #eef1f5, --sl-ink-muted #98a1ae, --sl-accent #ffab47;
light --sl-bg #f2f4f7, --sl-surface #ffffff, --sl-ink #1b1f27, --sl-accent #c96f0a, --sl-accent-text
#8a4a00. The theme-color meta and manifest.webmanifest follow (#0d1014; light #f2f4f7). (c) TYPE: titles are
Barlow Condensed in PLAIN CASE (--font-display, --font-condensed, --sl-font-display). Bebas Neue (caps only)
is not loaded any more: no @font-face, not in sw.js ASSETS; fonts/bebasneue-400.ttf stays on disk for
docs/design/home-mockup.html. THE CASING RULE: plain case everywhere (titles, labels, tabs, buttons, chips);
caps only for a small kicker or a badge. Left in caps on purpose: .brand (the wordmark), .np-state,
.bp-eyebrow / .bp-pad-tag / .bp-ed-where / .bp-mark span, .hx-cat, .hxd-route, .kl-badge, .ps-eyebrow,
.ps-len small / .ps-m small, .pp-kicker, .qz-eyebrow, .qz-nstart, the MODX view's small labels (.dx-lab,
.dx-sllab, .dx-ax, .dx-clip). (d) CHROME: the tab bar's open section = bright words + a 2.5 px amber line
under them (it was an outlined amber box); phone bottom bar = the open section's icon on --accent-soft; the
sub-page strip's open page = a filled chip in plain ink (--card2 + an inset --ctl-border: amber is the
section's line above); .card h2 = 24 px / 600 plain case, no amber dot; label.field / .ctl-label 13 px /
500 plain case; the tag by the wordmark reads 3.0. TOP-BAR TOOLS, in this order: the transport #tp joined to the key chip (#ctx-btn), My
gear (#rig-btn), metronome (#met-btn), Lights & help (#lights-btn; hidden at <= 640 px: it opens from My
gear there), page help (#help-btn), Settings (#settings-btn). (e) NAMES: page labels in app.js SPACE_LABELS /
SUB_LABELS (Synth, Live sets, MIDI, Circle of fifths, Today, Chord charts); Settings' MIDI keyboard
card points to My gear (#set-open-rig "Open My gear"); TOURS.rig (js/help.js) opens from the (?) in the
sheet head (data-sheet-help, as on the other two sheets). A new control: plain case, --sl-* tokens only
(suite tokens), amber for ONE thing per view.
STAGE 4, ONE TRANSPORT (the owner, 12-31: "anything play pause stop record need to be mastered under one key
line top bar button. tempo too."). js/transport.js = App.transport / SLTransport {state, play, pause, toggle,
stop, record, of(page), refresh}. A PAGE HANDS ITS TRANSPORT OVER as `transport` in the object it gives
App.register (read with App.moduleOf(page).transport; App.moduleNames() lists the modules): {label (string |
fn: what Play starts here, plain words), state() -> {playing, paused, recording}, play(), stop(), pause()?
(none = the master stops instead), record()? (toggles, like the page's own Record), canRecord()?, canPause()?,
canPlay()?} and says "my state changed" with App.emit('transport:changed', {page}). Each member does EXACTLY
what the page's own button does. TARGET RULE: what plays or records (the page on screen first) -> else the page
on screen when it is paused or can play -> else the metronome ('met'). stop() = EVERYTHING: every page
transport that plays, records or is paused, the metronome, then 'transport:claim' {owner: 'master'} (every
transport stops on a foreign claim). Bus 'transport:master' {playing, paused, recording, owner, action play |
pause | stop | record} once per change (the clock reads it); 'page' {name, from} at the end of App.switchTo.
THE CONTROL: #tp (role group "Play, stop and record") = #tp-play (data-tp play | pause | stop | all), #tp-stop
("Stop everything"), #tp-rec (hidden unless the target can record), joined to the key chip #ctx-btn as ONE
capsule (it re-docks itself right before the chip: #ps-chip and #ac-chip are inserted before it). Labels name
the thing ("Play: Scale run", "Pause: Jam band", "Record: Voice take"). Up to 700 px: Play alone (it is Stop
everything while anything plays) + Record, no Stop. WHO HANDS ONE OVER: fretboard = tab = notation (the one
runner), piano (the scale run; a Keys lesson run while one is on, App.keysLessons.endRun()), jam, chords
(canPlay false with no chords), songs (the bar-loop player, with pause; the tutorial's loop:
App.songTutor.loopTarget(), bus 'sgt:target'), chart (Play all; record = Play it in), vocal (record = Record;
play = the take shown, else the notes to sing), beatpad (play / stop / record through its engine), midihub (a
getter: null unless the Player has a file; pause), shed (the run; a guided performance =
PerformancePlayer.transport, pause + resume), theory (Circle practice). play() does nothing while its page is
off screen (the Circle has no such guard). No transport (quiz, pads, tuner, ...) = the metronome. The key
menu's #cx-met, #met-btn and the full-screen dock are unchanged. A new page with something to play hands
over a `transport` and emits 'transport:changed': NEVER a second top-bar control, never a page-only Stop
that the master cannot reach. Suites transport (uses Pads as the page without a player), transport-pages.
STAGE 4, ONE CLOCK (same message: "all clocked and midid to helix and mod x super knowb light"). js/clock.js =
App.clock / SLClock: MIDI timing clock (F8, 24 per beat) at met.bpm = soundLAB's tempo is THE tempo. WHO GETS
IT: the synth (the MIDI page's output when the rig trusts it: it answered the identity request or was picked
by hand) and a Helix with a MIDI path: its own allow-listed MIDI port (SLHelix.clock.send, WITHOUT the Arm
gate: the switch is the yes for tempo only), or the plain port named in My gear "Its MIDI IN is plugged into"
(rig.clock.helixOut, a port NAME; ticks only), or, in the phone / tablet apps' one shared output, four taps
of Tap through the Arm gate. Helix Link alone cannot set the tempo: My gear says so. NEVER a LUMI, never from
a window that does not drive the gear (App.rig.owner), never before MIDI is connected. Start (FA) / Continue
(FB after a pause) / Stop (FC) follow 'transport:master' and 'met:state' (the click alone counts), to the
synth only. TIMING: handed over 60 ms ahead with Web MIDI timestamps (App.midi.sendClock(portId, [byte], at):
only F8 / FA / FB / FC, never to a LUMI, no 'midi:out') from a 15 ms Worker tick (the page's own timer until
the Worker's first); tick 0 sits on the click's beat while it runs; a tempo change moves the NEXT tick (no
burst, no gap); after a stall whole missed beats are left out and the rest is made up at no more than double
pace, never dated back. Store rig.clock {synth, helix, helixOut} (a missing switch reads ON: the owner asked
for it in words); hx.followTempo has no reader or writer now (not deleted). Bus 'clock' (the status), 'clock:out'
{bytes, at, portId, port, kind} (the Monitor and the Scope read it), 'helix:midi' {mode midi | taps | none};
'midi:raw' carries `at`. UI: My gear's block "Send soundLAB's tempo to" (.rig-tempo, .rig-trow,
.rig-sw[data-rigclock synth | helix], #rig-helixout), one line per device saying what really happens, hints
with the device's own menu path, the TWO-CLOCKS warning (.rig-clash, #rig-btn.rig-warn) when an input that is
not soundLAB's own delivers a clock. The MIDI page's #mh-clock and the Helix page's #hx-follow are views of
the same switches (the Hub's own ticker is gone; Thru passes no clock bytes on while the clock sends).
VERIFIED in the manuals (MODX6/7/8 reference manual; Helix Stadium manual): MODX [UTILITY] > Tempo Settings >
MIDI Sync = MIDI, Knob Flash, Clock Out; Helix Global Settings > Tempo/Click > Receive MIDI Clock (Auto / Off),
its TAP LED flashes blue when synced. NOT verified: the MODX+ screens, and that the Super Knob's flash follows
an external clock (forum posts only); nothing was tried on the real gear. On the owner's MIDI box IN 3 (the
Helix's MIDI OUT) goes on to OUT 3 (the MODX): a Helix that sends its own clock or has MIDI THRU on would give
the MODX every tick twice. SO THE SYNTH'S CLOCK STEPS BACK: a clock that is not soundLAB's, on a PLAIN input
(plainIn: not a LUMI, not a Helix's own port, not the input the synth answers on, not the synth's own port
name), puts the SYNTH's clock ON HOLD: targets() leaves the synth out while held() (hold {name, last};
RELEASE 3000 ms after that clock's last tick), then soundLAB's takes over by itself. Two ways in (holdFor):
two such ticks within 300 ms while nothing of ours goes to the synth (that clock ran first: the synth never
gets a tick of ours; one stray tick is no clock), or the look that finds a second clock while soundLAB sends
(watch(): a Stop first when the synth was started, no second Stop later). NOT held for: soundLAB's own ticks
coming back (back()), the synth's own input ("keeps its own" row), a LUMI. The Helix's clock is never held.
While held: status().held / App.clock.held() = that input's name, the synth's row "On hold: <input> sends a
clock of its own." (the switch stays on), My gear's first line (.rig-clash) says why and where to switch it
off, #rig-btn.rig-warn "My gear: soundLAB's tempo waits (...)", #mh-clock "Clock out: on hold · another clock
runs", why('synth') says it. LIMIT: soundLAB cannot see the cables: a keyboard whose clock never reaches the
synth holds the synth's clock too (its row names that input: switch that clock off there). NEVER send the
synth soundLAB's clock on top of one that already runs. tests/env.js: a stand-in output swallows timed clock bytes unless
window.__rawClock. Never a second clock ticker; never clock bytes through App.midi.send. Suite clock.
STAGE 4, PRACTICE > TODAY (the owner, 12-31: "streamline learning tools ... skills and specifics as separate
things ... technique and song are separate"). Page 'practiceplan' is labelled Today and is the FIRST page of
Practice (gtheory pages = practiceplan, quiz, shed, theory; HOME stays 'quiz'). ONE session, TWO LANES
(#ps-lanes, .ps-lane[data-lane tech | song], side by side from 900 px): TECHNIQUE (skills, per instrument;
Keys = Five-finger exercise -> Keys lesson 'five-r', Scale, Chord shapes -> App.exercises.open('shapes',
'piano'), Theory, Improvise) and SONGS (the specifics: the song picker #ps-song = App.songList + the songs the
notes name; the method strip; blocks slow / loop the hard 4 bars / together, opened with App.songList.open).
Setup card: Instrument, How long?, What? = Technique | Songs | Both ([data-ps-kind], ps.kind tech | song |
both; Both = about 45 % / 55 %). The engine is the practice session's as before: ps.run, the top-bar chip
#ps-chip, the alarm, the check-in #ps-check, ps.log 90 days, block uids. Two folds: TEACHER'S NOTES
(#pp-notesd: a text box, Paste (clipboard html when there is one), the doc link as a bookmark that is never
fetched, Clear + Undo; saved at once: pp.notes {text, parsed, at}, pp.link; ON THIS DEVICE ONLY, never synced)
and RANDOM IDEAS (#pp-prompts, the random prompts with their old ids). A note sits under the block of its
skill ("Teacher"; red in the doc = "This week") and under the picked song (chords as chips). New store keys
ps.kind, ps.song, pp.notes, pp.link, pp.notes3 (the one-time read of the old active student's notes), pp.open.
NO READER, NO WRITER, NEVER DELETED (the live app still uses them): pp.students + pp.active (read once),
pp.sessions, pp.history, pp.gaps, pp.running, ps.open. GONE FROM THE PAGE: the students, the measured
"Today's <instrument> session" list + Refresh progress, Last seven days, "What soundLAB can't do yet" + Export
gaps, Review / Accept, the file import, the Learn instrument strip on this page; a Keys block is a built-in
block done by the check-in like every other. App.practicePlan = {teacher, notes, setNotes(text, html?),
clearNotes, link, setLink, validLink, paste}; App.practiceSession gained setKind, setSong, remote(action);
bus 'practiceplan:notes' {at}. onRemote: next = start the next open block (the check-in when the time is up),
back = open the running block's tool again, stop = pause. PRIVACY RULE (the repo is public): no teacher's
name, no real lesson notes or song notes in code, tests, docs or commit messages; notes come in by paste and
stay in localStorage; tests use made-up sheets. Suites practiceplan, practicesession, remote-plan, prompts.
docs/PRACTICE-PLAN.md, docs/PRACTICE-SESSION.md.
STAGE 4, THE NOTES READER + THE ONE SONG LIST. js/teachernotes.js = SLTeacherNotes (UMD: page + Node, no DOM
needed, no network, no store): parse({html, text}) -> {technique: [{skill five | scale | chords | theory |
improv | other, text, red, href?}], method: [text], songs: [{name, red, notes: [{text, chords: [names], href?}]}],
rest: [text]}. It reads what Google Docs puts on the clipboard (nested lists, inline styles, sibling lists
with margins), Markdown / indented text and flat lines; a red text color (#980000-like) = this week; a
"practice strategy" list = method; containers (band pieces, repertoire, ...) are not songs, their children
are; loose chord lines belong to the song above. Caps 512 KB html / 128 KB text; never throws. js/songlist.js =
App.songList / SLSongList: all() -> [{id 's:<name>', name, src chart | saved | library | notes | spotify, has
{chart, saved, lib}, red, now, artist}] = ONE entry per song across cc.charts, sgt.songs, sg.lib,
pp.notes.parsed.songs and the Spotify song now (normalized names; a notes name of two or more words inside a
longer name matches it); match(name); notesFor(id); open(id) -> 'chart' | 'songs' | null (its chart through the
new App.chordChart.open(id), else the saved song, else the library item). No UI, no store, no event.
tests/teachernotes-fixtures.js = a MADE-UP sheet for both suites. Suites teachernotes (pure Node), songlist.
STAGE 4, THE KEYS DRILLS (what a piano teacher's technique list asks for and the app did not have). FIVE-FINGER
EXERCISE = Keys scale lessons 'five-r' / 'five-l', first in "Start here" (27 lessons; a new player still
starts on 'c-r'): pattern 'f5' (Theory.exerciseSeq), one position = 1-2-3-4-5-4-3-2-1 with the last note held
to the bar line, and THE HAND MOVES UP ONE WHITE KEY per time through: 1x = C; 2x = C, D, home; 4x = C D E F,
home; infinite = all eight positions and back. fivePlan() -> R.five; App.keys.handPos([5 midi] | null) draws
the five keys under the hand, fingers 1 to 5 with no thumb crossing (fingerGeneric: a five-note path). No
both-hands lesson: the lesson engine judges one hand. CHORD SHAPES = Exercises unit 'shapes' (topic Chords,
piano, answered by PLAYING): levels White-key chords root position / First inversion / Second inversion / All
three shapes on C Dm Em F G Am; GEN.shape: the LOWEST key played decides the shape, any octave (the older "any
inversion" levels grade as before); items 'sh:<chord>.<0|1|2>'; the keys light through lumiTargets ->
App.midi.guide. It is a SIDE UNIT (side: true): drawn at the end of the Chords section, numbered after the 59
course nodes, open from the start, no jump test, so no stored level or node number moves. NEVER insert a unit
into the middle of COURSE (level ids and node numbers are positional): append, or make it a side unit.
App.exercises = {open(unitId, mode?) -> true | false, units() -> [{id, name, topic, modes}]} = the public
door into Exercises (Today uses it). Suites fivefinger, chordshapes (+ exercise-seq, fingering).
2.8.11 (BETA ONLY, 2026-12-29; sw CACHE v64; numbers by merge order): THE BEAT PAD KEEPS THE CONTROLLER
WHILE ITS WINDOW IS HIDDEN (the owner, 12-29: "how we doing on the no controls when beat pad soundlab is the
highlighted app"). Controller Link's log of 12-26 showed the page itself sending quiet off 2-7 s after it
connected: quietSoon() ran on visibilitychange (Chrome calls a minimized OR fully covered window hidden), so
Steam took the controller back. js/beatpad.js: hidden = the beat stops (E.stop('hidden')) but quiet stays on;
quiet(false) only 3 s after the TAB is left (onHide), on pagehide (controllerlink.js) or Disconnect. Controller
Link on the PC (not in this repo) now counts quiet PER SOCKET since 12-29 (any page that wants quiet keeps
Steam away; a closed socket = its flag off, Steam back 3 s after the last one unless a page asks again), so a
reloading or closing Gear page no longer cancels another page's quiet. Suite beatpad (the hidden-app check).
2.8.10 (BETA ONLY, 2026-12-29; sw CACHE v63): THE LUMI BAND KEEPS UP (the owner, on the Deck's LUMI
band: "this aint working"). Two faults: (1) Gear has no painter (2.7.6), so the LUMI's octave buttons moved
the band only once a note fell outside the old window; js/midi.js now follows soundLAB's midi.rangeLo by
storage event, in Gear only (setWindow(at, true)). (2) js/midihub.js onRaw took a LUMI key's release for the
echo of the key an octave below (band moved, octaves played): the MODX note hung and the key then stayed
dead; a LUMI message is never an echo. Suites lumiplays, geardock.
2.8.7 (BETA ONLY, 2026-12-23; sw CACHE v60; numbers by merge order): THE CIRCLE'S EAR QUIZ IS AN
EXERCISES LEVEL (the owner's card "Move the Circle page's ear quiz into Exercises?" -> "Yes, move it": two
quizzes did one job, and only Exercises scores and saves). Exercises > Scales > Scale degrees > Ear level 3
"In your key" = js/quiz.js GEN.degreeKey, APPENDED (level ids are positional: passed levels keep their
place): the app key (fb.root + fb.scale, any scale = 5 to 7 answers), its root then one note (E3-D#4, the
Exercises sound), answers 1..n as squares in the degree colors (choice.color = App.colors.forPitch -> .qz-deg;
right = filled with its color, a wrong pick dashed), items 'dk:<semitones>', the key in the prompt is a key
door (q.keyDoor, data-keylink), a key change re-asks an open question (keyMoved, after every fb:set
listener), 'colors' repaints. js/theorytab.js = the circle, circle practice and the key guide; its tour names
the new place. Suite earkey.
2.8.6 (BETA ONLY, 2026-12-21; sw CACHE v59; numbers by merge order): THE VOICE SCORE IN PARTS + HEAR
MYSELF WITHOUT CRACKLE (the owner: "score should consider sliding into home ... more metric and complex
scoring. sub sets of score", "why the mic is crackling with what my sidetone hears. smooth that out", and
of the big note tiles "isnt helpful ... way down the page"). js/vocal-analysis.js: every note = a WAY IN
(landing = a 0.04 s line within +-50 c held 0.1 s; kinds direct / slide / over / hunt / none; slideScore 1
by 0.15 s, 0 by 1.2 s) and a HOME (in tune, offset, wobble, drift are read on the home frames only), falls
(60 c down in the last 0.2 s); card.subs {pitch, slide, steady, timing, tone} (WEIGHTS 35/20/15/15/15), the
tip names the weakest sub under 80. The score card = grade + tip + five part bars (.vx-subs), "All the
numbers" (#vx-mored, a fold that stays open on a rescore); the note strip is the "Every note" fold at the
END of the score column (#vx-everyd). HEAR MYSELF has its OWN AudioContext (st; js/vocal.js stOpen /
stClose) at the input track's rate: latencyHint 'interactive' -> 0.03 -> 0.06 when playbackStats counts
ST_HITS underruns within ST_WIN s (vx.stLat per output; ST_CALM s without one stores a step down), the
master's volume + soft clip (App.softClipCurve), Room only while > 0, and THE CRACKLE GUARD: AudioWorklet
'sl-sidetone' (js/sidetone-dsp.js SLSidetone.smoother + js/sidetone-worklet.js) plays a loop of whole voice
periods over the blocks of EXACT zeros Chrome's mic FIFO plays when it runs dry (periodAt autocorrelation;
the page's pitch narrows it), LOOK 128 samples late; the input node is made again after ST_RESET 600 s at
a quiet moment (every gap leaves a block of delay in that FIFO). #vx-lat says what it does. Chromium's fake
mic is a 0/1 square beep with zeros between: the guard reads it as gaps and clipping, so suite vocal mutes
it (SLVocal.stTest.mute()). Suites vocal-analysis, sidetone (pure Node), vocal. docs/VOCAL-TRAINER.md "2.8.6".
2.8.5 (BETA ONLY, 2026-12-21; sw CACHE v58; numbers by merge order): KARAOKE ON THE VOICE PAGE (the owner:
"take in Spotify lyrics and try to assign charts from them (like how Ultimate Guitar has charts?) ... a
karaoke option maybe with notes"). Train > Voice's Sing to + "Spotify song" (vx.mode 'song', no targets =
scored like Free) shows js/karaoke.js (App.karaoke / SLKaraoke, store kar.*) in #vx-kar: the followed
song's words from LRCLIB (free, timed; never Spotify's own / Ultimate Guitar: no API, no scraping), moving
with chordList().pos, Active chords' chords over the words, and a melody kept from his own take
(take.song {id, pos0}). Read docs/VOCAL-TRAINER.md "2.8.5". Suite karaoke.
2.8.4 (2026-12-21; sw CACHE v57; numbers by merge order; the owner said beta + live): THE POPPED-OUT GEAR IS A FULL
WINDOW (the owner: "the gear panel works as intended but i need it to be a full window size capable
as pop out not a sidebar"). js/geardock.js popOut() opened gear.html#float at the panel's place and
size, so it read as the sidebar with a title bar. Now popBox(): where the last popped-out Gear window
was left, at its size (App.store gear.float.box), else soundLAB's own window 32 px in and 32 px
smaller (CASCADE: soundLAB's corner stays in sight, because Windows counts a window covered
COMPLETELY as hidden and soundLAB stops its metronome and runners when hidden); at least 480 x 560.
THE BOX IS THE WINDOW: {x, y, w, h} = screenX / screenY / outerWidth / outerHeight (moveTo /
resizeTo units). Chromium reads window.open's width / height its own way per kind of window, so
popOut() also leaves gear.float.want {x, y, w, h, t} and js/bind.js (FLOAT && TOP) fits the new
window to it ONCE (resizeTo + moveTo) when it came out another size; then it keeps its box every
1.5 s while on screen and 300 ms after a resize, only after two equal reads 400 ms apart, never on
pagehide (a closing window reads its page's box: kept, it shrank every next window). Still
popup=yes,noopener. docs/GEAR-PANEL.md "The popped-out window is a full window". Suite geardock
(3.0: the pop-out, that doc and that suite are gone, see 3.0.0 at the top);
real windows: popout-full.js in the owner's project files (gear-app/tools). Never give a real-window
browser --window-size / --window-position: Chromium applies them to window.open's pop-ups too.
2.8.3 (2026-12-21; sw CACHE v56; the owner said beta + live): MOVE THE LUMI ON THE MODX
(the owner, on the orange LUMI band of the Deck's Keyboard map: "give me key controls here to
move it around. snap to Cs"). js/synthdeck-modx.js: #dx-lumiband is a role=slider (drag =
onBandDown/Move/Up, whole octaves under the pointer; arrow keys / PageUp / PageDown one octave,
Home / End the ends; onBandKey runs first in onMapKey) and #dx-lumipill under it = ◀ name ▶
(data-lumimove, greyed at the ends, kept inside the card). js/midihub.js: lumiForward sends
every LUMI note lumiShift() octaves away (midihub.lumiOct, clamped by lumiShiftRoom() so
App.midi.range() + the shift stays in 0-127; bus 'midihub:lumishift'; HUB_API.lumiShift(oct?) /
lumiShiftRoom); lumiNote[key] = the note a key went out as, so its release follows it after a
move; CC 64 and bends are not moved. The map lights a LUMI key where it sounds (lumiAt). The
LUMI's own octave buttons still move range(); soundLAB never sets them (2.7.6: Gear sends a
LUMI nothing). Suite lumiplays (arrows, notes, a held key, keys, drag). (3.3: the band lies over the keys of
the MODX Wave page, #mw-lumi; docs/LUMI-ON-THE-SYNTH.md "Moving the band".)
2.8.2 (2026-12-21; sw CACHE v55): NO WHITE FLASH WHEN soundLAB OPENS (the owner: "still getting my white
flashing lights when soundlab opens", "fix the damn lights ASAP"). The note path lit the whole every-octave
layout with note-ons the moment MIDI connected, ~0.1-1 s before the BLOCKS painter answered and wiped it; the
owner's LUMI shows a note-on white (velocity picks no color there). js/midi.js painterHolds(): for the first
PAINTER_HOLD 1500 ms of a painter that has not answered, paint() and light() send NOTHING (light() keeps the
key in lit for the painter); a LUMI still quiet after that gets note messages as before, and painterFail
always paints (paint(true)). Suites lumi-painter (nothing lit while it looks, note-ons after 1.5 s);
lumidisplay, colors and display-master seed lights.painter false (they test the note path on a silent
stand-in LUMI). Never light a LUMI with note-ons while the painter is still connecting.
2.8.1 (BETA ONLY, 2026-12-19; sw CACHE v54; numbers by merge order): WARM-UPS, ROUNDS AND MY
NOTES ON THE VOICE PAGE (the owner: "play and record piano notes on lumi or [MODX] and it keeps
it in tempo time and do a vocal recording to test accuracy and or do warm-ups ... preset ones
... my own", "keeping that score card going"). Train > Voice's Sing to = Warm-up | My notes |
Hold a note | Free (vx.mode 'scale' IS Warm-up; vx.wu = WARMUPS id, patterns in scale DEGREES of
the app key), Rounds vx.rounds 1|3|5|8 + Go vx.dir (each round a half step up / down, GAP_BEATS
2, fitRounds keeps a take <= 90 s), My notes vx.mine = played in on any keyboard after 4 clicks
(midi:note; not tone-in's silent notes, not Scale-Lock-blocked ones), quantize() to half beats,
stored in BEATS. The live score card lists each round (roundsOf / withRounds / roundTip / reach),
a take in rounds is tuned per round, the graph names rounds (shorter when short of room) and
follows a long take. label.field is inline-flex and beats [hidden]: .vx-modes > label.field
[hidden] hides the Sing to fields (Start octave and Note always showed before). Read the js/vocal.js
block in Layout ("2.8.1") and docs/VOCAL-TRAINER.md "2.8.1". Suite vocal.
2.8.0 (BETA ONLY, 2026-12-19; sw CACHE v53; numbers by merge order): soundLAB GEAR IS soundLAB's PANEL
(the owner: "Gear needs to be a panel extension of soundLAB, not a whole separate app ... a detachable
thing where I can open and close each from their own source, they bind together when both open ... and
work together without structural overlap"). (3.0: THE PANEL IS GONE. Gear is one section of the one app;
docs/GEAR-PANEL.md, js/bind.js and js/geardock.js are deleted: 3.0.0 at the top, docs/RIG.md "What replaced
the Gear panel". The rest of this entry is history.) Read docs/GEAR-PANEL.md before touching js/bind.js,
js/geardock.js, App.docked or gear.html's header. In short: gear.html stays its own page with its own
icon (2.7.3), and soundLAB can HOLD it: the last button of soundLAB's tab bar (.tabbar-gear "Gear",
not a section tab) opens an iframe of gear.html under the ONE top bar (js/geardock.js, App.gearDock):
beside the page from 1280 px (divider, gear.dock.frac), a 480 px drawer below that, over the page on a
phone. Closing removes the frame. Docked (App.docked, html.sl-docked) Gear has a slim header only; the
key menu, Settings and the sheets it asks for are soundLAB's. js/bind.js (App.bind, both pages: a
BroadcastChannel + one Web Lock per document) tells who is open: a Gear WINDOW that starts while
soundLAB is on screen (or is found when soundLAB starts or comes back on screen) closes itself and
becomes the panel, when the browser lets it close (one history entry: an app window from its icon, a
pop-up; so a fresh Gear window on a computer has NO Back guard); the panel's arrow pops Gear out
(gear.html#float, noopener = its own process), "Dock in soundLAB" or the Gear button puts it back.
NEVER STOP THE MUSIC BY ITSELF: moving Gear starts it again, so a BUSY Gear (Hub Player playing, MIDI
clock, Go Live, or a module's App.bind.busy(tag, true)) is never moved or closed by a rule, and a press
that would move one asks once more first. A new Gear module with a transport calls App.bind.busy.
NOTHING DOUBLED when both are open: one sound per key (SLMidiHub.api.forwarding() ->
App.midi.muteFrom / mute, owner 'gear'), the pedal fires where the hand was last (App.bind.mine()),
Hear input sounds in soundLAB only, a docked Gear does not follow Spotify by itself, and theme, accent,
volume, Scale Lock, Help level, note colors, Key Bend and the keyboard input sync by storage events.
In soundLAB App.openApp('gear', page) and App.switchTo(<a Gear page>) open the panel (MOVED rows
dock: true); "Play on synth" too. Blur rails (Helix disarm, held-note flush) are NOT changed: a click
in the other half blurs this one. Off with window.SL_BIND === false (suite gear), in the claude.ai
viewer and in the Android / iOS apps. Suites geardock (new), oneopen, nav, gear. The Beat Pad (2.7.9, below) is the panel's third tab:
in soundLAB App.switchTo('beatpad') opens the panel there, and the slim docked header stays one row
with three tabs (a fourth needs a look at the 380 px panel: docs/GEAR-PANEL.md).
2.8.9 (BETA ONLY, 2026-12-27; sw CACHE v62; numbers by merge order): AUTO-TUNE IS ONE TAP BESIDE HEAR
MYSELF (the owner: "add an auto tune feature to my mixer (key signature based) for my mic inputs", then
moved from his desktop Mixer widget into soundLAB). Voice page: #vx-atlive = Off | Natural | Strong in the
Hear myself row (it was On / Off inside the Auto-tune fold, and needed Hear myself On first). js/vocal.js
setTune(v): AT_PRESETS writes the same vx.atSpeed / atAmt / atVib the sliders do (atStyle() = the switch
shows what the sliders say), turns Hear myself on (tuneHear: its Off then turns it off again) after the
headphones question (tuneAsk); setHear(false) takes it along; tuneOn is never stored (vx.atLive has no
reader). #vx-lat names the key and says MIX knob to DAW (the UR24C's plain voice would double it). LIVE
DELAY: SLVoiceTune.shifter(sr, {live: true}) keeps the read head 0-1.25 voice periods behind (3-5 ms on
average at 150 Hz, was ~17) and goes back to the front in quiet moments; render() is unchanged. Suites
voice-dsp, vocal.
2.8.8 (BETA ONLY, 2026-12-26; sw CACHE v61; numbers by merge order): THE BEAT PAD HOLDS THE CONTROLLER +
A LOOP EDITOR (the owner: "when controller link is running and soundlab gear beatpad is maximized it
should hold the controls", "clean up the sound beat recording interface ... visuals on beats holds ...
more like FL studio and logic"). WHY IT LET GO (Steam's own log on his PC): the Quick Access ("...") and
Steam buttons always open Steam's menu / on-screen keyboard, and Steam then goes back to its desktop
mouse layout. The tab used Quick Access as its shift. js/beatpad.js: THE SHIFT IS VIEW (held); View
tapped alone (nothing else pressed while down: viewDown / viewUsed) = all sound off on its RELEASE;
View + LB (UNDO_PAD 2) = undo; 'qa' has no job. Never give the Steam or Quick Access button a job again.
(Controller Link on the PC, not in this repo, re-sends steam://forceinputappid after those buttons and
every 20 s, and its desktop shortcut starts it through Steam: Steam only hands the controller to the
blank layout for a program it started.) THE LOOP EDITOR (paintLoop, replaces the step strip #bp-steps):
#bp-roll = ruler (bar numbers) + one .bp-lane per (mode, bank, pad) in the loop, plus the pad played
last (sel) ready to draw in; drums by pad, notes / chords high to low; each event a .bp-note (left = b,
width = len, --bp-v = vel); #bp-playhead (--bp-pos, red while recording). Pointer gestures on a track
(roll.drag stops repaints under the finger): press on empty = a hit on the grid line, drag = longer;
tap a hit = out; drag it = move; drag its right edge (.bp-note-end) = length. Each gesture = ONE
E.editPattern(label, fn) (js/beatpad-engine.js: snapshot -> undo step, cleans b / len / vel, save,
bp:model). #bp-snap chips 1/8 1/16 1/32 = bp.set.quant (the recorder's quantize). Suite beatpad
("the loop editor" block; View as shift).
2.7.9 (BETA ONLY, 2026-12-19; sw CACHE v52; numbers by merge order): THE BEAT PAD, the third tab of
soundLAB Gear (the owner: "fold this into sound lab Gear", "new Tab"). His Steam Controller as
a beat pad: 12 pads x 4 banks, his own sounds dropped on pads, every sound with Clock Sync
(follows met.bpm, the pitch stays) and a Beat start marker, loops that start on the bar, a
quantized loop recorder with takes and undo, note repeat, the pad modes Drums / Notes /
Chords / Clips, the sticks and trackpads as bend, vibrato, filter and room, a LUMI's white
keys as extra pads (READ ONLY: this tab never sends a LUMI anything). Page 'beatpad' =
js/beatpad.js + js/beatpad-engine.js + js/beatpad-dsp.js + css/beatpad.css; the controller
reaches the page through js/controllerlink.js (App.controllerLink: a WebSocket to the small
Windows program "Controller Link" on the same PC). NOTHING CONNECTS AT BOOT (the Helix /
Spotify Link rule): the controller only while this tab shows and only after Connect was
pressed once (bp.linkWanted). A SAMPLER IS BACK, but it is not the Studio's: it is the Beat
Pad's own, in Gear only, with its own IndexedDB 'soundlab-beatpad' ('guitarlab-daw' is still
never opened), and of window.DAW it uses only createSynth. Read the js/beatpad.js block in
Layout and docs/BEAT-PAD.md before touching it. In the same change: App.metronome.sync(at,
beat), transport owner 'beatpad', and js/daw/synth.js starts every voice silent, has
cancelScheduled() and a pitchBend() that takes a function per voice (see its Layout entry:
it is the shared synth of Piano and the Woodshed too). The sticks' bend follows 2.7.5: with
Scale Lock on a bent note glides to the next scale note. Suites beatpad, controllerlink.
2.7.8 (BETA ONLY, 2026-12-19; sw CACHE v51; numbers by merge order): AN UNDO BUTTON ON THE SYNTH PAGES (the owner:
"add a back / undo ctrl z button to the soundlab gear controller and make it undo a previous history
of changes (single expression changes undone not individual unit changes)"). js/synthdeck.js
mountUndoBar() / paintUndoBar(): #sdk-undobar (fixed bottom right; above the phone tab bar at
<= 900 px) with Undo (amber, names the step, count badge) + Redo, shown only while a Synth page is
active (MutationObserver on panel-deck / -liveset / -midihub), greyed when empty. It walks the SAME
history as Ctrl+Z (undoStep): one step = one gesture (a drag, or a run on one control within
JOIN_MS 900 ms). remember / forget / undoStep / init repaint it. Icons undo / redo (Lucide undo-2 /
redo-2) in app.js ICONS. Never a second history. Suite synthundo.
2.7.7 (BETA ONLY, 2026-12-19; sw CACHE v50): THE CHORD LISTENER PICKS THE TUNING SIDE BY THE KEY
(the owner's Everybody Wants to Rule the World intro read "D# Gm G#" for D F#m G). js/chordtrack.js
learns the recording's tuning as it plays (atan2 of the peaks' cent offsets, -0.5..0.5); a record
tuned near half way between two notes could land on either side = every chord one note too high or
low. Now the estimate is UNWRAPPED (never jumps a half step) and checkSide() (every 8 slices, |tuning|
>= .3, a key set) moves it a whole step when the other reading puts >= .1 more of the sound (kAcc,
all slices so far) on the key's 7 notes, rotating the buckets with it; the FIRST chord waits 16 slices
(~0.7 s, dated back) so the side is settled. Suite chordtrack (pure Node: +-45 / 48 / 52 cents).
2.7.6 (BETA ONLY, 2026-12-19; sw CACHE v49): ONLY soundLAB LIGHTS THE LUMI (the owner:
"make sure lumi keys are only lit by soundlab main source. gear doesnt need it and they appear to
be conflicting. flashing white resetting"). Two windows each ran the keybed engine + the BLOCKS
painter on the same LUMI. js/midi.js NO_LUMI_OUT (window.SL_APP === 'gear'): lightOutputRoute()
= null (no paint, no painter, no light/dark, no Synth zone colors), rawOutput() refuses any
knownLumi port (no music, no cleanup, no endAPIMode), painterSend() refuses, setDisplayEnabled()
is a no-op (the shared lights.displayEnabled stays the main app's). js/app.js hides #cx-led in
Gear. Gear still READS the LUMI (LUMI plays, Key Bend, range from played notes; the painter's
octave-button event does not exist there). Never let Gear send to a LUMI again. Suites gear,
lumi-painter.
2.7.5 (BETA ONLY, 2026-12-19; sw CACHE v48; numbers by merge order): THE LUMI'S BEND REACHES
THE MODX + SCALE LOCK GLIDES BENDS (the owner: "key bend needs to work in the synth control
from lumi", "scale lock needs to not interfere with pitch bend, it just needs to make it skip
the notes that would be out of scale and let the bend glide to the next available note in
scale"). js/midihub.js lumiBend(): the LUMI's bend = the half steps soundLAB hears
(App.midi.bendRange x the Bend strength slider) sent to EVERY Part in that Part's own range
(partBend = SLDeckModx.bendRange(part) from the Deck's read: Part 0x20 / 0x21 Pitch Bend
Range Upper / Lower, 0x40 bit 6 Receive Pitch Bend, via js/modx-lib.js readPerformance
bendUp / bendDown / receiveBend; no read or another synth = +/-2), bendValue() clamps at the
edge. Raw LUMI bytes bent a +/-2 MODX Part 1/24 of a half step: never send a LUMI's bend
bytes to a synth unscaled again. One bend per Part: the key that bent last wins (lumiBends
{v, note}); a new key's press first drops the bends of keys no longer down (lumiBendsFresh,
App.midi.heldNotes), so a slid key let go never leaves the synth bent. js/midi.js SCALE GLIDE: bendSemis() = as played (Scale Lock
no longer zeroes it); heldNote(port, chan) (rawHeld, raw notes before rules, kept in
ingressMessage) is the note a bend works on; scaleBend(base, semis, lim?, prev?) = Scale Lock
off: semis; on: round to the half step, an out-of-scale note goes on to the next scale note
the same way, never past lim (then the farthest scale note in reach, maybe 0), and a 0.15
half-step hold band around prev; glide(key, from, to, step) = ONE time-based slide (50 ms per
half step, 10 ms ticks; to null stops; stopGlides(prefix)); prepareMusical still drops bends
under Scale Lock unless sent inside App.midi.onScale(fn) (the Hub's placed bends). Users: the
app's own sound (bendIn -> midi:bend; piano.js bendChan and DAW.guardPitched no longer zero
bends), the LUMI painter's bend colors, the Hub's LUMI path and Thru under Scale Lock
(thruBend). Key Bend off, flushHub and a scale boundary stop every 'hub:' glide (stopBends).
The key menu's note: "Key Bend with Scale Lock: a bend skips the notes outside the scale and
glides to the next scale note." Suites lumiplays (Part ranges, strength, a released bent key,
glide, pentatonic out of reach, hold band, Key Bend off mid-glide), keybend (Thru + the app's own sound under
Scale Lock), sound-lock. docs/LUMI-ON-THE-SYNTH.md "The bend" + "Scale Lock".
2.7.4 (BETA ONLY, 2026-12-19; sw CACHE v47): FOLLOW SPOTIFY IN soundLAB GEAR (the owner: "make sure
spotify key detection and such makes it into the new gear app"). gear.html loads the key-menu modules
index.html loads (keyfinder, keytrack, keyfollow, chordtrack, chordfollow, modefinder, activechords,
songkey, nowplaying, in that order), so its clef menu has #cx-np (Follow Spotify, key changes, Active
chords, real home note) beside LUMI Display / Scale Lock / Key Bend. Both windows follow on their own
(np.* is one store); nowplaying's fb:set listener ignores source 'other-app' (the other window's key,
one storage event per field) for hand-change holds and automatic thumbs-down: only the window where the
hand change happened judges it. help.js welcome(): one tour per app (App.appId). Suites gear, modes.
2.7.3 (BETA ONLY, 2026-12-19; sw CACHE v46; numbers by merge order): soundLAB GEAR IS ITS
OWN APP (Matt: "a partition for soundlab gear as a separate app with a unique icon, take it
out of the main app"; this replaces 2.6.2's Gear space). gear.html = soundLAB Gear: sets
window.SL_APP = 'gear' before js/app.js and loads only the shell services + the Synth tab
(deck, liveset, midihub) and Helix; gear.webmanifest (id gear.html), icons/gear.svg ->
gear-192/512.png + gear.ico (an amber knob arc around soundLAB's three key stems), a solid
GEAR badge by the wordmark (.tag-gear, shown at every width). index.html = soundLAB: no Gear
panels, scripts or button. js/app.js: APP_ID; ALL_PAGES filtered by GEAR_PAGES into PAGES;
HOME deck | quiz; TAB_KEY per app (app.tab | app.lastTab.gear); no crossing button (setSpace
= openApp); App.appId / appUrl(id) / openApp(id, page?) (window.open, named window); MOVED rows
with stay:true for the other app's pages (toast, the window stays; home at boot). Same origin:
ONE store; a 'storage' listener re-emits fb.root/scale/mode, met.bpm, met.sig changed in the
other window (fb:set / tempo / sig, source 'other-app'); without a fretboard module (Gear) app.js
keeps fb:set keys in the store itself. js/score-files.js (SLScoreFiles) = the MIDI / MusicXML /
.mxl readers + MIDI writers, moved out of midihub.js unchanged (midihub keeps thin wrappers);
Songs reads MusicXML with it. Songs' "Play on synth" hands the file to Gear over
BroadcastChannel 'soundlab-gear' (js/gear-inbox.js, gear.html only: hello/here, file -> got |
error, ready after boot) and opens Gear (openApp 'midihub') when nobody answers in 400 ms.
Gear suites load env.GEAR_URL; suite `gear` rewritten for the two apps; nav, trim,
context-global, oneopen (two windows), keybend, lumi-painter, remote-runners split by app.
2.7.2 (BETA ONLY, 2026-12-19; sw CACHE v45): TAP A PART'S BAR ON THE KEYBOARD MAP (the
owner: "clicking these bars should do something to help control them?"). js/synthdeck-modx.js
paintMap: each lane's bar is a button (data-bar; S.mapSel = the open one, others .dim); the
open lane gets two handles (.dx-grip data-grip lo|hi, role slider; siblings of the bar, never
inside the button) and laneEdit() right under it (#dx-ledit: Mute, Keys steppers data-lekey,
Octave data-oct, Volume = the Parts card's slider twin, check line). Drag: onGripDown/Move/Up
(pointer capture; noteAtX = the key EDGE nearest the pointer, minus the grab offset; past the
88 keys = 0 / 127), the bar + cover follow at once, queueEdit sends at most every 40 ms, one
Ctrl+Z step per drag. Fields noteLow / noteHigh (Part 0x1E / 0x1F) go through the same doEdit
/ checkEdit / undo as the Parts card (setField keeps noteLowName / noteHighName). Esc, Done,
the bar again or a new Performance close it. Suite synthdeck-modx (20 checks).
2.7.1 (BETA ONLY, 2026-12-19; sw CACHE v44): KEYS > CHARTS LIGHTS STEADY + SONG CHARTS BY PART
(the owner: "this screen makes the lumi spazz out", "chart page linked to the song charting ... pull up
the songs saved in terms of parts and what things are needed for that song chordwise"). js/chordchart.js
lightLumi sends App.midi.guide(now, []) ONLY when the keys change (lastLit): no blinking "next" layer on
this page (the guide's 320 ms blink repainted the LUMI 3x a second). A chart with `song` is drawn by part
(partsOf: cards' {part, times}, or an older chart's "Verse ×3 · i" text): .cc-song head (chart.key, Chords
you need chips data-ccgo, chart.order) + .cc-parth per part. songtutor chartFor writes card.part/times,
chart.order/key; "Open in Charts" (data-sgt chart -> openChart() in js/songtutor.js) and Charts' #cc-tosong
(App.songTutor.load + switchTo songs). Suites chordchart, songtutor.
2.7.0 (BETA ONLY, 2026-12-19; sw CACHE v43): THE LUMI PLAYS EVERY KEYBOARD PART (the
owner: "it registers and shows I'm in the right zones and reads inputs but no sound from
mod"). 2.6.6 sent LUMI notes on channel 1 only, believing the MODX's Multi mode plays every
Keyboard Control Part from it. WRONG: over USB in Multi mode (the MODX's default, and the
owner's) Part N hears only channel N, Keyboard Control or not (Yamaha's Bad Mister:
"each KBD CTRL will receive MIDI In on the Channel corresponding to its Part Number"; only
the MODX's own keys and its USB TO DEVICE port play them all), so channel 1 = Part 1 alone,
muted in his ERY-BUDDY. js/midihub.js lumiForward(): each LUMI message goes to the channel
of every Part SLDeckModx.keyParts() names (Keyboard Control on, Parts 1-8, from the Deck's
MODX read; the MODX filters by range, Note Shift, mute and Scene); a MODX not read yet or
after a program change = 'all' (channels 1-8) while a read starts from ANY Synth page;
another synth, or a key split on the Hub = channel 1 as before. lumiSent remembers the
channels of each key / pedal down: its release (also after leaving the page) goes there.
Never assume one channel plays a MODX's layers again. Suite lumiplays.
2.6.9 (BETA ONLY, 2026-12-18; sw CACHE v42): THE SONG CHART HAS FEWER PARTS + LOOP SPEED
(the owner: "still a massive amount of parts even by the end of the song", "slow down playback
loops and they need to match the song better"). js/songtutor.js analyze(list, {end, key, bpm,
names}) puts the heard chords on a BAR GRID: slot = half a bar (from bpm, App.nowPlaying.
chordList().bpm = songBpm; a saved song file keeps `bpm`), phase = best offset, then BLOCKS of 3-8
chords (4 preferred; 8 only with fewer parts, same fit, no more leftovers) clustered by slot
distance (JOIN .34, a once-heard block joins at .625, at most MAX_SECTIONS 5); a DP re-cut lets a
half block (a short link) or a start / end leftover re-align the bars after it. A block that is
the same half twice is that half (times x2; order.times vs order.n = phrases). Part chords carry
{o, d} on the grid, parts {len}; locate() is by TIME (phrase t + chord o, modulo len). Loop this
part plays d at the song tempo, re-strikes every bar, / sgt.speed (1 | .75 | .5; the Loop speed
seg in the card's tools). Guitar / Bass boxes draw the neck's inlay dots (.sgt-inlay, 3 5 7 9, two
at 12; white 22 %) behind the fingers. Suite songtutor (a noisy 4-part song: <= 5 parts, ~4.1; the old way ~7).
2.6.8 (BETA ONLY, 2026-12-18; sw CACHE v41): THE HELIX PLAY SCREEN LOOKS LIKE
THE HELIX (Matt: "not labeled well or dynamic ... idk what i can see without
staring at the Helix"). js/helix.js view 'deck' draws the pedal's own screen
from the edit buffer: top bar (slot, name, snapshot camera in its LED color,
BPM), lanes 1A/1B/2A/2B (14 places per lane: 0 input, 1-12 columns, 13 output;
lane B = slots 14-27; an empty lane hides), tiles in the Helix category colors
(HX_CAT), the value strip = 8 settings of the selected block (camera = the
param's snap flag), and the 12 footswitches (fsModel): labels + colors from
pm__ preset.floorboard.stomp.a|b.N.label/.color, switches from cg__.entt srcs
(ctxt 1 = Stomp A, 2 = Stomp B, locl = 24 + FS) -> ctrl (trig = source id,
tid_) -> trgs (eID_ = the block's id__, enty 2 on/off | 3 value with min_/max_).
Without a preset source, Matt's global Combo layout: FS2-5 snapshots 1-4, FS1/7
preset down/up, FS6 MODE, FS12 TAP. Presses go through gate() (setEnabled /
userParam). Any other /set|add|move... stream message re-reads the edit buffer.
Suite helix-deck (42 checks).
2.6.7 (BETA ONLY, 2026-12-18; sw CACHE v40): AMBER TEXT HAS ITS OWN TOKEN
(old PR #106's contrast fixes, redone on today's tokens): --sl-accent is the
FILL, --sl-accent-text is amber as text or an icon on a card, --sl-accent-ink
is the text ON an amber fill. The Voice page drew a kept take's star in
--sl-accent-ink on a card (black on a dark card, white on a white one): it
showed nothing (the 60-79 score too, until 2.6.3 drew it in --sl-accent). The
light theme re-inks --sl-accent-ink (dark, as in dark), --sl-accent-text,
--sl-ok, --sl-warn and --sl-bad so text and the Follow Spotify badges keep
4.5:1. Suite `tokens` (pure Node).
2.6.6 (BETA ONLY, 2026-12-18; sw CACHE v39; ONE release with Ctrl+Z below): THE LUMI
PLAYS THE SYNTH (the owner: "make the synth tab treat the LUMI keys as a controller
for the MODX and the octave buttons slide me up and down the keys there with an
indicator on the keyboard section"). js/midihub.js onRaw: while a Synth page shows
(LUMI_PAGES deck, liveset, midihub) a message from a LUMI-named input goes to the
Hub's output by lumiMsg() ONLY (never twice with Thru): note on/off (since 2.7.0 on the
channel of every Part with Keyboard Control on, see 2.7.0: one channel does NOT play the
MODX's layers; MPE member channels fold into them), CC 64, pitch bend only while Key Bend
is on; slide (CC 74 = the MODX's cutoff), channel / poly pressure and every other
message never go. forward() = the old Thru send (Rules incl. a key split, rulePort,
the pedal copy), shared by both paths. A LUMI key still sounding on the synth is
released from any page (lumiHolds). Store midihub.lumiPlays (default ON);
HUB_API.lumiPlays(on?) and 'midihub:lumiplays' {on}; switches: #dx-lumibtn "LUMI
plays: On/Off" in the Deck's Keyboard map head (shown while a LUMI is among
App.midi.inputsHeard) and the Hub's #mh-lumiplays box beside Thru. The band
#dx-lumiband over the map = App.midi.range() (24 keys, only when range().lumi),
named in MODX names ("LUMI C2–B3"), slides on 'midi:range' (the painter's octave
event at once; without the painter the first note outside moves it). The LUMI's own
octave buttons transpose what it sends; the app never sets them. Suite lumiplays.
2.6.6, the same release: CTRL+Z ON THE SYNTH CONTROLS (the
owner: "give me ctrl Z in the synth controls"). ONE history for the Gear > Synth
pages (Deck, Live, Hub) in js/synthdeck.js: App.synthDeck.undo (= .perform.undo)
{remember(key, label, change | [changes]), forget(why, idPrefix?), undo, redo,
size, steps}. Ctrl+Z / Cmd+Z undo, Ctrl+Shift+Z / Ctrl+Y redo (capture-phase
keydown, only while a Synth page shows; never in a text box, a sheet, a help
tour, a dialog or MIDI Learn). A change = {id, from, to, set(v) -> sent?,
text(v, redo)}: set() SENDS the old value through the same funnel, and a refused
send (no output, a LUMI) keeps the step. A drag or a quick run on one control
(900 ms, or while a pointer is down) is one step; Reset knobs and a pad stroke
are one step each. Recorded: Hub knobs (turn) + CCs sliders + Reset knobs, Deck
knob pages, Buttons/chips (toggle, radio incl. Scenes), the MODX view's Sound
and Parts edits (doEdit; S.sent = the last value sent per Part + field), pads,
Mute, Note Shift. Any Program Change sent or received, load(), or a new
Performance name in the MODX read clears it ("Nothing to undo since the sound
changed"); the MODX view's "Undo my changes" clears only its own 'modx:' steps.
The Hub's onKey ignores Ctrl / Cmd / Alt (KeyZ there is octave down). New
controls that change the synth call remember(); never a second history. Suite
synthundo.
2.6.5 (BETA ONLY, 2026-12-18; sw CACHE v38): HELIX PLAY FACE + HELIX LINK OVER USB
(Matt: "simple yet comprehensive control", in the Gear section's Helix tab). js/helix.js
view 'deck' (button Play, first; prefix hxd-, one-time marker hx.play1 opens it):
route pill (status.route usb|network), preset name + Prev/Next (CC9 12/13 over
MIDI, else the list neighbour over the Link), 8 named snapshots, the chain as
stomp tiles (Matt's LED colors; HX_CAT since 2.6.8), main knobs per category in plain
words (MAIN, PLAIN, deckFmt = the pedal's units), Undo + Ctrl+Z (one step per
drag, userParam/noteUndo; the Blocks view records too), Tap, Tuner, Save. All
writes reuse gate()/writeParam/setEnabled. tools/helix-bridge.js 0.2.0: no
address = mDNS on EVERY interface, USB link-local 169.254.x first, Wi-Fi next,
re-check for USB every 15 s; WebSocket ORIGIN allow-list (github.io pages,
localhost, file://; --any-origin). tools/Start Helix Link.cmd = Matt's launcher
(Desktop\Music\Helix\Helix Link with a portable node\). Pedal fw 1.4.2; USB not
yet seen by Windows on 12-18 (Wi-Fi works). Suite helix-deck.
2.6.3 (BETA ONLY, 2026-12-18; sw CACHE v36; numbers by merge order):
KEY CHANGES ON THE VOICE PAGE + A LIVE SCORE, at the owner's ask ("key changes
need to be shown in the vocal trainer", "the trainer stats should update live",
"based on the key set", "make key changes not a default"). Train > Voice: the
graph, strip, score and tuning follow the key of each moment (keyLog, take.keys),
a flag #vx-kc names a change inside the Spotify song and counts in to a known one
(App.nowPlaying.keyParts / songKey().part), the score card is live (last 30 s or
the take so far), no target = measured against the key (vx.against). np.keys
(Key changes too) is OFF by default now. docs/VOCAL-TRAINER.md "2.6.3".
2.6.2 (BETA ONLY, 2026-12-18; sw CACHE v35; REPLACED by 2.7.0's separate app): GEAR IS A SECOND SPACE OF THE SAME
APP (the owner: "build sound lab gear as a separate tab of soundlab? like studio
used to be"; this replaces the November two-app plan, PRs #101 / #102: there is
no gear.html). js/app.js SPACES: Practice = Learn | Guitar | Keys | Play | Train,
Gear = Synth (Deck, Live, Hub) | Helix (its own tab now, no longer a Guitar
pill). GROUPS stay one flat array; a group's `space` (none = practice) says where
it shows. The tab bar's LAST button (.tabbar-space, data-space) crosses over and
back from the same spot: setSpace(sp) opens the last page shown there
(app.lastTab.<space>; the first time, Gear opens the Synth tab's remembered
page) and switchTo crosses by itself for a page of the other space (a link,
Back, a stored tab: a reload on a Live set stays in Gear). One window, one
clock, key, MIDI service and top bar. A crossing slides the page and the tab bar
in from that space's side (html.space-in-r / -l, 260 ms; reduced motion: none;
main clips sideways overflow while it runs, so a phone never scrolls sideways).
A remembered Guitar pill 'helix' says once "Helix is in Gear now". The Studio's
keys (app.space, app.tabStudio), #space-btn, #wipe and <html data-space> are
NOT used and stay dead. Suite `gear`.
2.6.1 (BETA ONLY, 2026-12-18; sw CACHE v34): SHEET MUSIC + MY LIBRARY, brought back from
PR #90 at the owner's wish, inside Play > Songs' Open a score card (no new pages). Read
js/sheetlab.js in Layout and docs/SHEETLAB.md before touching js/omr, sg.lib or chartsync.
2.6.0 (BETA ONLY, 2026-12-18; sw CACHE v33):
THE VOICE PAGE LISTENS BETTER AND TUNES, at the owner's ask ("mic input tone
detection and note pitch detection ... note feedback options, note readouts, key
signature, sidetone (headphones only), autotune ... locked to the key"). All of it
is on Train > Voice, no new page. Read the js/vocal.js block in Layout ("2.6.0")
and docs/VOCAL-TRAINER.md before touching pitch, tone or tuning. Suites voice-dsp,
vocal, vocal-analysis.
2.5.9 (BETA ONLY, 2026-12-18; sw CACHE v32): UP-AND-DOWN RUNS TURN ON A WHOLE
GROUP (the owner's bug report of 2026-11-22; PR #114 into main was never merged):
Theory.exerciseSeq 'updown' drops a WHOLE unit (one note, a group of k, an
interval pair) at each end of the mirrored descent, never a single note, so the
top plays once and the way down starts on a complete group. The runners' rest at
the top (pr.turn in js/fretboard.js, pp.turn in js/piano.js) is the length of
the ascent. Suite `exercise-seq` (pure Node, every scale, mode and pattern).
2.5.7 (BETA ONLY, 2026-12-16; sw CACHE v30): "BOTH" ON THE PIANO HAND SWITCH,
at the owner's wish ("or both"): #pn-handseg reads R hand | L hand | Both
(pn.hand 'right' | 'left' | 'both'). Both = the two hands together, the left
hand one octave below the right. It is the SAME switch and the same runner, not
a new section. Read the js/piano.js block in Layout ("BOTH HANDS") before
touching the hand, the practice window, the rings or Guide. Suite `bothhands`.
2.5.4 (BETA ONLY, 2026-12-16; sw CACHE v27): THE "SUPER SAW" SYNTH SOUND IS
GONE from `v2` at the owner's wish ("kill the super saw sound with fire") and
does not come back. The Keyboard sound picker on Piano has Grand piano, Warm
pad, Soft keys and Round bass. A saved Super saw (pn.voice 'saw') plays the
grand piano, and the Learn page's "Synth keyboard" opens Piano with Soft keys.
A synth sound is picked by its id, DAW.synthPreset(id), never by its place in
DAW.SYNTH_PRESETS (the Woodshed and the guided performance player ask for
'keys'). Suite `trim`, block 2.5.4.
2.5.3 (BETA ONLY, 2026-12-15, PR #142 into v2; sw CACHE v26): THE LUMI PRACTICE
PAGE UNDER KEYS IS GONE from `v2`, with js/lumi-practice.js,
js/practice-router.js and css/lumi-practice.css. Key lights on every page work
as before; the one shared thing that page held, the picker for the LUMI display
output, is handled in js/midi.js (pinnedDisplayId). Its two drills are Exercises
levels that light the keys through App.midi.guide: "Find the note on the keys"
and "Play the chord, any inversion". Read "The trim" below, step A2c.
2.5.2 (BETA ONLY, 2026-12-15, PR #140 into v2; sw CACHE v25): THE SYNTH PAGE
UNDER KEYS IS GONE from `v2` (the Synth TAB with Deck, Live and Hub is not
touched). It was the Piano keyboard with a synth sound: the "Keyboard sound"
picker on Piano (#pn-voice, labelled Voice before) does that job and
App.keys.setVoice(id) sets it for other pages. Read "The trim" below, step A2b.
2.5.1 (BETA ONLY, 2026-12-15, PR #139 into v2; sw CACHE v24): THE TRAINER PAGE
IS GONE from `v2`. One-minute chord changes is the third card of Chords
(js/chords.js, the Trainer's store keys) and the random practice prompts are
the second card of Learn > Plan (js/practiceplan.js; the owner chose to keep
them); the session log and the interval ear trainer are cut (twins: the
practice session on Learn > Plan, Exercises > Intervals > Ear). Read "The trim"
below, step A2a.
2.5.0 (BETA ONLY, 2026-12-14, PR #137 into v2; sw CACHE v23): THE STUDIO IS
GONE from `v2` - the Studio space (Timeline, Editor, Song, Ideas), the loop/song
sequencer, the sampler and the plug-in API - together with a dead-code pass.
Read "The trim" below before touching pages in js/app.js, js/daw/ or
js/pads.js. `main` (live) keeps the Studio until the owner says go live.
2.0.0 WENT LIVE (2026-11-11): `main` = v2 at that point (1.4.1 + scale dots,
Keys > Charts, the controller remote), served at /GuitarPak/.
2.1.0 WENT LIVE (2026-11-19, Matt's yes): PRs #107 weak-spot map (Exercises),
#108 MIDI guitar (js/midiguitar.js, inside the MIDI keyboard card) and #109
voice trainer part A (Train > Voice, js/vocal*.js) merged into v2, then v2 ->
main; sw CACHE v6.
2.3.0 WENT LIVE (2026-12-11, Matt's "yes merge publish"; PR #120 into v2, #121 v2
-> main; sw CACHE v13): Follow Spotify in the key dropdown + exact LUMI colors on
every page (see js/nowplaying.js, js/lumi-blocks.js). 2.3.2 (beta): key changes
inside a song (js/keytrack.js + js/keyfollow.js, docs/SPOTIFY.md). 2.3.1 WENT LIVE
(2026-12-11, PR #123 into v2, #124 v2 -> main; sw CACHE v14): Synth Deck boxes
keep one size.
2.2.0 (2026-11-21, Matt's "push it to 2.2"): PR #112 the FLOW PASS (see Cross-
module conventions) into v2, then v2 -> main; sw CACHE v7. Work continues on
branch `v2`, published to the BETA address
https://mreindl118-boop.github.io/GuitarPak/next/ by
`.github/workflows/pages-next.yml` (full suite first; replaces only `next/` on
gh-pages; `pages.yml` carries `next/` over on live deploys); a later live release
= a PR v2 -> main. Plan: `docs/ROADMAP-2.0.md` (decisions + phases; Phase A and
later not started at the flip; what each instrument has and the Phase C tasks:
`docs/INSTRUMENT-MATRIX.md`). Look: `docs/DESIGN-SYSTEM.md` ("E · Stage"),
tokens in `css/tokens.css` (every new 2.0 component uses only `--sl-*`). Work =
one phase per draft PR into `v2`; the owner merges. Beta + live share
`localStorage` (same `guitarlab.*` keys, so progress carries over; prefix
`soundlab2.*` comes in Phase A). Service-worker caches are named by scope
(`sl2-live-*` / `sl2-next-*`, sw.js) so live and beta never clear each other's.
The Studio/DAW, sampler and plug-in API are cut on `v2` (2.5.0). Gear control
(the Synth tab + Helix) is soundLAB Gear, its own page (gear.html) since 2.7.0
(the owner's choice, after 2.6.2's Gear space) and, since 2.8.0, soundLAB's
detachable side panel (docs/GEAR-PANEL.md). 3.0 (the owner: "Yes, one window"): Gear is
one section of the one app again; no second page, no panel; gear.html only forwards
(3.0.0 at the top).

## Layout

```
index.html        tab shell; loads theory → app → modules → App.boot()
gear.html         3.0: a FORWARDER with no app code (2.7.0 to 2.8.11 it was soundLAB Gear's own
                  shell, and 2.8.0's panel ran it in an iframe): reads
                  guitarlab.app.lastTab.gear (deck | liveset | midihub | helix | beatpad, else
                  deck), writes guitarlab.app.tab, location.replace('index.html' + search).
                  It stays in sw.js ASSETS so an old shortcut or link still lands.
                  gear.webmanifest and the Gear icons are deleted. The Gear pages are pages
                  of index.html (3.0.0 at the top).
js/diag.js        QUIET CRASH RECORD (stability pass 2026-12-21; SLDiag; loaded FIRST,
                  before theory.js; no DOM; 3.0: one page, a row's app is always 'main'):
                  localStorage guitarlab.diag.log
                  (<= 60, repeats counted in n) of error / rejection / bus (app.js emit) /
                  stall (long task >= 2 s) / unclean (a window's row in guitarlab.diag.open
                  stopped beating > 75 s with no pagehide = browser/PC crash, kill or a
                  forced close; logged with its last page, version, memory). Backup export
                  carries it. ONE WEB MIDI ACCESS PER PAGE: App.midi.webAccess() = the one
                  requestMIDIAccess (enable() and js/helix.js share it). Why: Chrome on the
                  owner's PC crashed 12-09 + 12-20 in its own MIDI service ("Detected
                  dangling raw_ptr", MidiServiceThread / IO thread). Never add a second
                  requestMIDIAccess. Suite diag.
                  (3.0: js/bind.js = App.bind, js/geardock.js = App.gearDock and
                  js/gear-inbox.js, the bind and the Gear panel of 2.8.0, are DELETED. Who
                  drives the gear is js/rig.js, below.)
css/style.css     design system (3.0 "console": #0d1014 graphite ground, #ffab47 amber the ONE
                  accent, flat cards, hairlines; titles = Barlow Condensed in plain case,
                  body = Barlow, both from fonts/; `[hidden] { display: none !important; }`.
                  Until 3.0 it was "stage gear": #131114 ground, Bebas Neue caps for
                  titles). docs/DESIGN-SYSTEM.md
css/tokens.css    the --sl-* token layer for 2.0+ components (suite tokens); since 3.0 its
                  grounds, inks and fonts are the same values as style.css's :root
js/theory.js      pure music-theory engine (scales, tunings, chords, diatonic
                  harmony, progressions) — no DOM. chordOf(midis, names) (3.3) = the
                  ONE chord finder: 'Dm7', 'C/E', '' = no name for these notes
js/app.js         shell: module registry, tab switching, shared AudioContext +
                  App.pluck, App.store (localStorage 'guitarlab.*'), App.on/emit
                  event bus, APP_VERSION + auto-update checker
js/midi.js        MIDI service (App.midi: in/out ports, note/bend/pressure
                  events on the bus). Backends: Web MIDI, or the NATIVE
                  bridge protocol (window.__glMIDI.onports/onmidi/onstatus +
                  post({cmd: init|send|setOutput|bluetooth})) spoken by the
                  iOS CoreMIDI bridge AND (v0.75.0) the Android APK's
                  MidiBridge (window.SoundLabMidi.post(JSON)); App.midi.
                  platform 'web'|'ios'|'android'. Pitch bend is OFF by
                  default (midi.bendOn; Settings Pitch bend Off/±2/±12/±48):
                  dispatch drops 0xE0 unless on; setBendOn(false) emits
                  midi:bend semis 0 on all 16 channels. 2.4.5 KEY BEND chip
                  #cx-bend in the key menu's toggles (beside LUMI Display /
                  Scale Lock) = setBendOn; 'midi:bendon' {on, range} repaints
                  it + Settings; the Hub's Thru drops 0xE0 while off and
                  re-centres channels it bent (suite keybend). 2.5.5: midi.bendRange (1-48; default 48 = a LUMI's
                  own +/-48; a stored 2 moved to 48 once, marker midi.bend48.v1); since 3.5
                  for other keyboards only, a LUMI's bend = js/lumitouch.js; key menu #cx-bendamt
                  slider = how far a full slide goes (0 = auto, 1-12 half steps) + Curve,
                  shown only while on; App.midi.bendColor(midi, semis) = gradient from the
                  pitch's App.colors to the next; held+bent keys take it on the Keys page
                  (.pn-bent) and on the LUMI painter (pressed keys keep their channel,
                  painterBend per channel; unbent = white as before). 2.7.5 SCALE GLIDE: under
                  Scale Lock a bend glides to scale notes instead of being dropped (see 2.7.5 at
                  the top: heldNote / scaleBend / glide / onScale). A failed painter retries by
                  itself 3 s / 10 s / 30 s later (painterAutoRetry; not for old-firmware). + THE KEYBED (v0.74.0):
                  ONE lighting engine for every page. Legacy layout follows
                  App.help (>=3 scale, 1-2 tonic, 0 dark); explicit LUMI Display
                  ON shows the selected scale at every Help level and gives
                  active practice targets priority. OFF releases owned notes.
                  The archived default LittleFoot program
                  uses colourLookup[velocity] inside its 24-key window
                  (0 off, 1-126 hue sweep, 127 white). js/note-palette.js owns
                  this shared profile: App.colors maps screen and LED pitch
                  identity together, including chromatic natural-anchor blends.
                  Target/correct/wrong states retain pitch hue; labels, icons
                  and outlines communicate feedback. Physical program/RGB
                  behavior remains unverified. Other LED keyboards retain
                  their note-on brightness behavior.
                  Layers: guide(now, next) (Keys runner/Guide/lessons, chord
                  player; now at help>=2, next blinks at >=3), reveal(pcs, ms)
                  (Exercises answers, help>=2), hideLayout(owner, on) (quiz
                  run), claim/release(owner) (Pads owns the keys). paint()
                  composes + diffs note-ons. RANGE: learned from played notes
                  (a LUMI's octave buttons), midi.rangeLo, 'midi:range'; all
                  lights fold() into it. LUMI auto-detected by port name
                  (midi.lumi null|true|false); lights.on default on for a
                  LUMI, off for other outputs (a synth would play note-ons).
                  3.0: KEY LIGHTS GO ONLY TO A LUMI, found by its name
                  (configuredLumiRoute; not when midi.lumi is false); another
                  LED keyboard only after Lights On for THAT keyboard
                  (lights.other = its port name, otherLedRoute; never the MIDI
                  page's output); and only the window that drives the gear
                  lights (lightOutputRoute() is null unless App.rig.owner).
                  Exact LUMI colors: js/lumi-blocks.js below (the old benob
                  SysEx is removed). Loaded right after app.js.
                  v0.78.0 RAW TAP for the MIDI Hub: 'midi:raw' {bytes} for
                  EVERY incoming message (channel, SysEx, realtime; both
                  backends) before dispatch, 'midi:out' {bytes} after every
                  successful send, App.midi.send(bytes) (any bytes to the
                  output) and App.midi.setInputFilter(fn) — ONE fn(bytes) ->
                  bytes|null run before dispatch (null drops it); the Hub
                  installs its rules there when midihub.rulesIn is on.
                  1.4.1 PORTS BY NAME: Chrome on Windows ids are positional
                  (output-N) and reorder when another app (FL Studio) frees
                  a device. midi.outputName / lights.outputName are saved
                  with the ids; a restore re-finds the port by name
                  (webOutputByName) and a LUMI's second port (MIDIOUT2 (...))
                  is skipped for lights (secondPort); explicit setOutput
                  choices are kept. Suite tests/portnames.test.js.
                  1.4.0 VOICE MODE: midi.appSound 'auto' (default) | true |
                  false; Auto mutes only notes FROM a self-sounding synth
                  port (SELF_SOUND_RE: MODX/MONTAGE/Nord/...;
                  App.midi.selfSounding), so LUMI + MODX on All keyboards
                  need no switch; a stored false moved to 'auto' once
                  (midi.voiceAuto marker). App.midi.voice / setVoice,
                  'midi:voice' event; appSound/setAppSound kept.
                  v0.78.1 APP SOUND: midi:note carries mute:true when
                  midi.appSound is false (Settings > MIDI keyboard switch,
                  App.midi.setAppSound) or any App.midi.mute(owner, on) is
                  held (the Hub holds 'midihub' while open unless midihub.
                  hear) - only piano.js's voice honours it; pads, lessons,
                  quiz, range learning and lights still react (unlike
                  tone-in's silent:true). A synth that sounds itself is
                  never doubled.
                  3.0: App.midi.mute / muteFrom and midihub.hear are GONE.
                  mutedFrom(port) = voice Never || (voice Auto &&
                  selfSounding(port)) || App.rig.quiet(port) (js/rig.js):
                  soundLAB keeps quiet only for keys that really go on to a
                  synth that is there. Also 3.0: LIVE notes (bindMusicalOutput
                  (id, live), flushMusicalOutputs(reason, lumiOnly, keepLive):
                  a held key passed on to the synth survives a window blur
                  and a page change), App.midi.handover(reason) (this window
                  stops driving: flush, lights dark, painter stopped),
                  repaint(), ONE 'midi:state' per port change (announceOnce;
                  a port's open / close is no change: inventoryPrint).
                  v0.79.0 lights.display remains the legacy Guide focus style
                  (App.midi.display / setDisplay, 'lights:display'): target-only
                  versus scale-alongside-target, with steady current and
                  blinking next notes. Both retain mapped pitch colors,
                  including out-of-scale chromatic intervals. The sole master
                  is lights.displayEnabled (setDisplayEnabled), in the clef
                  dropdown; its explicit ON prioritizes guides/reveals at any
                  Help level. The old lesson/Lights sheet chips are Guide
                  focus, not another illumination master. See NOTE-PALETTE.md
                  under docs/ for the protocol limits.
                  v0.80.0: every practice page lights keys ONLY through
                  App.midi.guide - Songs (plGuide: the sounding step + the
                  next, cleared on pause/hide) and the Woodshed (lightsUpdate
                  calls guide only when its now/next targets change, so the
                  blink keeps time; Wait mode lights the first note at Go).
                  Nothing calls App.midi.light/dark for practice any more.
                  2.4.3 NOTE-ON LUMI = EVERY OCTAVE: paint() uses wanted(isLumi())
                  so a LUMI lit by note messages (no SysEx / painter failed)
                  gets the layout on all 128 notes - its own program shows the
                  ones inside its octave window, so it lights before a key is
                  played (the 2-octave guess from rangeLo left it dark until a
                  touch). Suites read the window via __lit (filtered to range());
                  tests/lumi-fallback.test.js covers it.
js/rig.js         THE ONE WIRING (3.0; App.rig = window.SLRig; loaded right after
                  js/midi.js; sheet 'rig' "My gear" behind the cable button
                  #rig-btn, prefix rig-; docs/RIG.md; suite rig). For every page:
                  WHO DRIVES THE GEAR (Web Lock 'soundlab-rig': owner null | true
                  | false, take(); the window that is used takes it), WHAT THE
                  LUMI PLAYS (keys() 'app' | 'synth' | 'both', store rig.keys;
                  keysToSynth()), WHICH KEYS soundLAB KEEPS QUIET FOR
                  (quiet(port), asked by midi.js mutedFrom), WHICH PORT IS WHAT
                  (the identity request, both forms, 3.0.1; the output asked +
                  the input that answered = a pair kept by port NAME in
                  rig.found; found / synthIn / synthOut / movedTo / ownKeys / plainPort;
                  probe(opts) = Find my gear; identity(bytes)), IS THE SYNTH ON
                  (alive / off / deaf, nudge(force), refresh, settled(),
                  tune({win, stale, retry, again}) for suites), status() + bus
                  'rig' on every change, open(). It sends NOTHING but the
                  identity request, and nothing before the user connected
                  MIDI. The sheet: Connect my gear, rows LUMI / Synth / Helix /
                  Controller, Synth plays through (#rig-out), The LUMI plays,
                  the hush lines (what can keep a key silent, each with its
                  Turn off), Find my gear, All notes off, Use this window.
                  Read 3.0.0 at the top and docs/RIG.md before changing it.
js/transport.js   THE MASTER TRANSPORT (3.0; App.transport): the one Play / Stop /
                  Record control #tp beside the key chip, the target rule, Stop
                  everything, bus 'transport:master'. A page hands its player
                  over as `transport` in its App.register object. Read 3.0.0
                  "ONE TRANSPORT" at the top. Loaded right after metronome.js.
js/clock.js       THE ONE CLOCK (3.0; App.clock): MIDI clock at met.bpm to the
                  synth and to a Helix with a MIDI path, Start / Stop with the
                  transport, the switches in My gear (rig.clock). Read 3.0.0
                  "ONE CLOCK" at the top. Loaded right after rig.js.
js/teachernotes.js TEACHER'S NOTES READER (3.0; SLTeacherNotes.parse, pure): a
                  pasted lesson sheet -> technique notes by skill, the practice
                  method, songs with their notes and chords.
js/songlist.js    THE ONE SONG LIST (3.0; App.songList): charts, saved songs, the
                  library, the songs the notes name and the Spotify song as one
                  list; open(id) opens the best tool. Both feed Practice > Today
                  and are loaded right before practicesession.js.
js/midiguitar.js  MIDI GUITAR (2.0 beta / v2, docs/MIDI-GUITAR.md): a guitar
                  with one MIDI channel per string (the Rock Band 3 Squier via
                  the UR24C's MIDI IN). FOUND BY ITSELF from one strum (mg.port
                  by NAME, mg.auto false = None picked by hand); string order
                  auto from the outer strings (mg.set auto|pluck); UI is a
                  sub-section #set-guitar INSIDE the MIDI keyboard card (Fix
                  strings = one pluck -> mg.layout hi1|lo1 + mg.oct; ring
                  mg.ring s). Owner rule: features blend in, no partitions. Emits 'guitar:note' {string 1-6 (1 = high
                  E), fret, ...}; App.midiGuitar.held lights ONE fretboard ring
                  (data-gs/data-f). midi.js guitarSrc: channels 1-6 of that
                  port are mono (re-strum without Note Off retriggers) and
                  auto-release after mg.ring. Suite tests/midiguitar.test.js.
                  Loaded right after midi.js.
js/lumi-blocks.js EXACT LUMI COLORS (2.3, docs/LUMI-PAINTER.md): Key Lights' BLOCKS
                  session (ROLI ISC). midi.js drives ONE painter when the lights
                  output is a LUMI on Web MIDI + SysEx: temp program, per-key
                  RGB = App.colors, host brightness + 2.2 curve, changed keys
                  only, octave buttons -> 'midi:range', held keys white. Note-ons
                  until it answers; failed/unconfirmed -> endAPIMode + note-ons
                  (App.midi.retryPainter). Lights Off / Display off / output
                  change / pagehide -> endAPIMode; LED off = dark. Never sends
                  save/reset/firmware/settings; benob SysEx removed. App.midi.
                  painter + 'lights:painter'; lights.painter false = off. Hooks:
                  Jam chord (guide), Pads tints, a split on the synth (js/lumi-zones.js).
                  Velocity does NOT pick colors on Matt's LUMI (fw 1.3.9, verified
                  2026-12-10); never go back to velocity colors for a LUMI.
                  Suite lumi-painter.
js/nowplaying.js  FOLLOW SPOTIFY (2.3, docs/SPOTIFY.md; App.nowPlaying /
                  SLNowPlaying, prefix np-, store np.*): NOT a page - section
                  #cx-np at the foot of THE key dropdown (travels with
                  App.fullDock). np.on (default off; no localhost call until on)
                  -> Spotify Link = Key Lights' helper http://localhost:4590
                  (1.3.0+: CORS for the github.io origin; X-KL: 1, client sl-*):
                  /api/now every 1.5 s (Worker ticker), /api/fetch for catalogs,
                  /api/control, /api/bye. Key ONLY via fb.root/scale/mode +
                  fb:set {source 'spotify'}; SLSongKey.appScale keeps the scale
                  family; hand change = stop for that song (Follow again chip);
                  html.kl-running holds it. np.over per-song picks, np.songs
                  cache, np.tempo -> met.bpm. html.np-follow = live dot on
                  #ctx-btn/#fs-key. Windows desktop Chrome only. js/songkey.js
                  (SLSongKey) + js/keyfinder.js (KLKeyFinder). Suite nowplaying.
                  KEY CHANGES TOO (2.3.2; np.keys default OFF since 2.6.3 at the
                  owner's ask; keyParts() + songKey().part feed the Voice page's
                  flag and count-in): np.keys switch; js/keyfollow.js
                  (KLKeyFollow) feeds js/keytrack.js (KLKeyTrack) from Spotify
                  Link 1.4's /api/audio (ping listen:true; older = named, never
                  asked); songKey() = the part's key (s.live) else the start;
                  np.changes per song {t, shift}; a hand change holds it. Suite
                  keychange. Both files are Key Lights copies: change them there.
                  KEYS LESSONS (2.3.2, docs/SPOTIFY.md): a Keys
                  lesson sends 'kl:run' {on} (on BEFORE its fb:set) - its key is
                  not a hand change (st.lesson {follow, scale}) and the end goes
                  back to the song key in the old scale family. API songKey(),
                  following(); bus 'np:key' {song, key, name} (key null = none).
                  Suite songlessons.
                  ACTIVE CHORDS (2.4): np.chords switch (off by default);
                  js/chordtrack.js (KLChordTrack) + js/chordfollow.js
                  (KLChordFollow, /api/audio every 200 ms, np.chordmap per song,
                  on time on replays) -> js/activechords.js (App.activeChords:
                  html.chord-live/cp-<pc> CSS, #ac-chip by the key chip,
                  App.midi.chord(pcs) = keybed layer: chord bright, key 30 %).
                  Suite activechords; docs/SPOTIFY.md "Active chords".
                  SONG TUTORIAL (2.5.6): js/songtutor.js (App.songTutor, prefix sgt-,
                  store sgt.inst) = the FIRST CARD of Play > Songs (#sgt-card, mounted by
                  songs.js init; not a page, no second listener): reads
                  App.nowPlaying.chordList() (the chord follower's list / np.chordmap),
                  SLSongTutor.analyze -> parts (loops of 2-8 chords back to back
                  first, then runs that come back, Intro / Ending / Short link for
                  one-offs), song order, roman places from songKey(); Keys / Guitar
                  (Theory.chordShapes[0]) / Bass pictures in App.colors.forPitch;
                  now / next boxes from App.activeChords.state().t; Loop this part
                  (transport owner 'songs-tutor', App.keys.play / App.pluck at the
                  song's chord lengths, App.midi.guide); song chart -> cc.charts.
                  Spotify Link has no seek, so a part cannot jump the song. Suite
                  songtutor (tests/fake-link.js = the fake Spotify Link).
                  FINGERS (Matt: automatic, default on, editable): sgt.showf (default
                  true) shows numbers on every picture; autoFingers = keys 1-3-5,
                  guitar/bass by fret then string (barre = 1 on the lowest fret); a
                  tap on a number cycles it, kept per song in sgt.fing {song:{inst:
                  {code:[..]}}}; Reset my fingers; the song chart carries them.
                  TIDY + SONG FILES + VOICE (2.6.4, Matt 2026-12-18): analyze folds near
                  parts (fold/near: 1 chord swapped/added/dropped, or the same loop rotated),
                  drops 1-2 chord one-off links, names sections (sections(): first repeated =
                  Verse, most played other = Chorus, always-before-Chorus = Pre-chorus, late
                  1-2 time part = Bridge; own names sgt.names win via a <select> on the part).
                  Pictures x1.6 (BIG). "Save this song" tick (sgt.keep) at the top: track()
                  every 2 s on any page reads chordList().pos (nowplaying 2.6.4 adds pos +
                  playing); a full play of a ticked song -> commit(): vote() into the ONE
                  file sgt.songs[id] (per-second votes, winners = list, match % vs the file)
                  + chartFor() = ONE cc.charts entry {id 'song-<hash>', song: id} (chordchart
                  clean() keeps `song`, picker optgroups My charts / Saved songs). tidy() (on
                  mount + every save): doubles, old 'sgt*' part charts of a saved song and an
                  untouched starter chart go; own charts first, songs A-Z. No Save as chart
                  button any more. Saved songs <select> loads a file on the card. Voice
                  inst: chord tones to sing, Sing = SLVocal.listen(fn) (vocal.js: the SAME
                  input + pitch engine, no second one), graded vs App.activeChords; best per
                  song sgt.vbest. chartsync syncs songs/keep/names too.
                  CHARTS ON GITHUB (2.5.6): js/chartsync.js (App.chartSync), UI in
                  Settings > Backup (#set-sync): the owner's private repo + a
                  fine-grained token (localStorage soundlab.gh.token, OUTSIDE
                  guitarlab.* so Backup export never holds it). One file
                  soundlab-charts.json {chordmap, charts, fing} = np.chordmap,
                  cc.charts, sgt.fing; three-way merge per item (base prints in
                  soundlab.gh.base), PUT retried once on 409/422; sync 8 s after a
                  change, every 3 min while shown, on show/hide; 'charts:synced'
                  repaints Charts. Suite chartsync (fake api.github.com).
                  REAL HOME NOTE (2.4.4): np.modes switch (default ON);
                  js/modefinder.js (SLModeFinder.find(base, chordList)) scores
                  each of the key's 6 modal roots (+ Mixolydian of a major key /
                  Dorian of a minor key = one note outside) from the chord list
                  (dwell 0.65, resolutions 0.2, first chord), Spotify's root has a
                  head start; a new answer must hold 3 looks (~6 s). nowplaying
                  realKey() = the mode (A Mixolydian for "D major") -> fb:set,
                  np:key, songKey() {.., spotify}; songKey() internal stays
                  Spotify's key (key changes, chord tracker). Hand pick ('you')
                  or a hand change = off. The chord listener runs for modes even
                  with Active chords off (onChord gated). SongKey MODES gained
                  lydian 'l' + phrygian 'p'. Suite modes. 3.0.1: the look-alike
                  (relative major / minor) needs real proof (3.0.1 at the top).
                  RIGHT OR WRONG (2.5.8): thumbs beside the key (.np-vote,
                  data-npvote up|down; same thumb again = take back), np.votes
                  per song (cap 200; a 'down' keeps shown/spotify/confidence/
                  mode scores; a later chooseKey writes .right). 5 unsent downs
                  = #np-report "Send for a fix" -> window.open GitHub issues/new
                  ?labels=key-feedback (title + body = reportText), marks .sent.
                  AUTOMATIC: chooseKey of another key (auto 'pick') or a hand
                  change while following (new root, or another 7-note mode;
                  auto 'hand'; not a lesson, not pent/blues of the same key)
                  = a down by itself; a thumbs up undoes it.
                  A weekly Claude check reads key-feedback issues. Suite modes.
js/tonein.js      1/4"/audio-in TONE-IN: pitch-detects the selected audio
                  input (audio.inId; toggle audio.tonein in Settings) and
                  emits midi:note {silent:true} — instrument pages show the
                  visuals (rings/presses/guide) but never re-sound; pauses on
                  'shed' (its own mic) — loaded right after midi.js
js/audioin.js     SOUND INPUT (App.audioIn): the ONE shared live-input service.
                  Opens audio.inId RAW (no echo cancel / noise suppression /
                  AGC, channelCount ideal 2, deviceId exact). HEAR INPUT
                  (audio.monitor, default off): source -> ONE GainNode
                  (audio.inGain 0-200 %) -> App.getAudio().destination (master
                  volume + soft clipper apply), never connected when off — how
                  a MODX/MONTAGE on USB audio ("Line (MODX)") plays through.
                  AnalyserNode tap after the gain = level() {peak, rms, clip}.
                  The stream is open only while needed: Hear input, or
                  hold(tag)/release(tag) (the Settings meter); tab switches
                  never close it; app hidden KEEPS Hear input sounding (a mixer
                  passthrough) but releases anything not heard. HOLDS
                  (state.held + why + msg, nothing routed, device released when
                  no meter holds it): 'mic' = a mic-like or loopback label
                  (isMic: MIC_RE incl. Mikrofon/Micrófono/Stereo Mix, minus
                  INSTR_RE interfaces like "Microphone (USB Audio CODEC)") that
                  is not a chosen input the user pressed On for; 'fell' = the
                  chosen input is missing — Hear input WAITS for it, the system
                  default stands in only for a meter or after On is pressed
                  again (ack); 'perm' = launch restore without a granted
                  permission (permissions.query; 'denied' or a declined prompt
                  switches audio.monitor off). A busy device (NotReadable) is an
                  error, never a fallback. devicechange: unplug closes + says
                  so, the chosen id newly listed re-opens, the mic check re-runs
                  (a new OS default). A suspended context = state.paused + the
                  #snd-hint "tap to start". audio.inLabel = the chosen input's
                  name for "is not connected" notes. Bus 'audioin:state',
                  'audioin:device' {id} (tone-in re-opens on it; tone-in opens
                  audio.inId EXACT and retries on devicechange / track end).
                  No getUserMedia or a frame without the microphone permission
                  policy = supported false, a message, never a throw. Settings
                  card "Sound input & output": Input/Output selects once device
                  names are readable (else List devices; the first Hear input
                  On only asks + lists), Hear input seg (aria-pressed, .held),
                  gain, meter (opens the device only while Hear input / tone-in
                  / a picked input is in use, else a Test input button), MODX/
                  MONTAGE hint + auto-pick only while no input was ever chosen
                  (audio.inPicked); a missing chosen input/output is kept, and
                  audio.outId is re-applied (setSinkId) when it is listed again.
                  Suite tests/audioin.test.js (Chromium fake media device).
                  Loaded right after tonein.js.
js/karaoke.js     KARAOKE (2.8.5, Train > Voice, Sing to: Spotify song; App.karaoke): see
                  2.8.5 at the top and docs/VOCAL-TRAINER.md "2.8.5". Loaded right before vocal.js.
js/vocal.js       VOICE TRAINER (page 'vocal'; 3.0: its own section "Voice", a Train
                  pill before; prefix vx-,
                  store vx.*; docs/VOCAL-TRAINER.md): part A Sing & see - shared
                  input via App.audioIn.hold/tap('vocal'), side pick L/R/Both
                  (UR24C in 2 = Right), ScriptProcessor -> SLPitchDetector frames,
                  live pitch line over targets (5-note scale / hold / free),
                  takes (PCM, WAV, play with notes), Hear myself sidetone (Off on
                  every visit, delay readout). js/vocal-analysis.js = pure score
                  (SLVocalAnalysis.score). FITS IN: takes = 'voice' sessions in
                  App.practiceProgress; scale/hold targets light via App.midi.guide;
                  Plan 'sing' lines -> page vocal (shared). Hook window.SLVocal. Suites vocal-
                  analysis, vocal, vocal-sung (WAV as fake capture), voice-dsp.
                  2.6.0 LISTENS + TUNES (docs/VOCAL-TRAINER.md "2.6.0"): frames =
                  SLPitchDetector.candidates -> SLVoiceDSP.tracker (js/voice-dsp.js,
                  pYIN-style fixed-lag Viterbi) + SLVoiceDSP.tone (CPP clear/breathy,
                  H1-H2, 2-4 kHz ring, centroid); readouts (needle, arrows, degree,
                  note strip, tone chips), feedback options vx.tol/names/hints, the
                  key signature = App.staffSVG (js/quiz.js's engraver) on a
                  data-keylink door, key lanes on the graph. Hear myself asks
                  "Headphones on?" once per output (vx.hp) + a squeal guard.
                  AUTO-TUNE = js/voice-tune.js (SLVoiceTune: snap/planner/plan/
                  shifter/render; ONE engine for takes and live) + AudioWorklet
                  js/voice-tune-worklet.js (addModule pitch-detector, voice-dsp,
                  voice-tune, then itself: their UMD roots take globalThis when
                  registerProcessor exists). vx.atScale/atSpeed/atAmt/atVib/atLive.
                  2.6.3 KEY CHANGES + LIVE SCORE: keyMoved -> noteKey(src) logs a
                  move while listening (keyLog, ctx time) and into the take (rec.keys
                  -> take.keys, take time); keySegs() shades each part of the graph in
                  its key + an accent line at the change; the strip's {kc} divider; a
                  take is scored (scoreTake: SLVocalAnalysis opts.keys = maskOf per
                  part) and tuned (takeTuneOpts: SLVoiceTune.plan opts.keys) in its own
                  key(s). #vx-kc (paintKc, a 500 ms timer while shown): an in-song
                  change (songKey().part heard/remembered, same song, source spotify)
                  for 8 s, else the count-in from App.nowPlaying.keyParts() <= 30 s.
                  cardView(): the take shown, else LIVE (liveScore every 0.5 s from
                  readout: stats = last 30 s, or rec so far with started targets cut
                  at now). vx.against 'key' | 'any' (refNote = SLVocalAnalysis.keyNote);
                  vx.tol / vx.against changes rescore() the takes.
                  2.8.1 WARM-UPS + ROUNDS + MY NOTES (docs/VOCAL-TRAINER.md "2.8.1"):
                  exercise(m) builds the pattern (WARMUPS in degrees: degSemis; 'five'
                  walks the key's own steps, the rest Theory.parentScale; 'mine' =
                  vx.mine {b, l, m} in beats); makeTargets(m) lays the rounds out
                  (targets.rounds [{t, shift, midi}], each target .round); schedule()
                  sounds each later round's first note in the gap. Play it in = pin
                  {phase count|play|done|rename, t0, beat, raw, result}: startPin /
                  pinTick (25 ms clicks + auto stop) / pinNote (App.on midi:note) /
                  endPin -> quantize(raw, beat, t0, end) / savePin; Record refuses while
                  a pin is open; a foreign transport:claim or leaving cancels it. A take
                  keeps rounds + ex/exName; scoreTake and liveScore -> withRounds(c, tl,
                  plan, now, k0) = c.rounds (roundsOf: in-tune % x sung/notes, offset),
                  roundNow, roundTip, reach; roundsHtml() under the stats. takeTuneOpts
                  gives a take in rounds one key per round. draw(): round lines + names
                  (no overlap), a follow window when the take is longer than the plot's
                  span ((w - 44) / 40 s, 6-16 s), target bars clipped to the plot.
                  Hooks warmups, quantize, rounds(c), mine(), pin(), recInfo(),
                  takeTune(id), pinStart / pinStop / pinKey(on, midi, beats).
                  2.8.6 THE SCORE IN PARTS + HEAR MYSELF'S OWN ENGINE (docs/VOCAL-
                  TRAINER.md "2.8.6"): cardHtmlOf = grade + tip, subsHtml (SUB_NAMES,
                  subBand, subDetail), the "All the numbers" fold (moreOpen kept over
                  repaints), roundsHtml; the strip #vx-strip lives in #vx-everyd at the
                  end of .vx-score (els.everyN). roundsOf weighs by homeFrames. Hear
                  myself: st = {ctx, src, node (the guard), tune, side, verb, out, pre,
                  clip, ...}; stOpen / stSource / stSide / stSink (setSinkId
                  audio.outId) / stLevels / stClose / stWatch (1 s: playbackStats
                  underruns -> stHit -> stGrow; ST_RESET -> stReset at ST_QUIET) /
                  stPeriod(f) (push() tells the guard the voice's period) / stWords ->
                  paintLat. routeTune puts the live auto-tune between st.node and
                  st.side. Hooks hearMyself() (state of the engine, null when off),
                  stTest {mute, hits, age, quiet, clip, tick, heard}.
js/voiceplay.js   MY VOICE PLAYS (3.6; App.voicePlay, prefix vp-): the row on the Voice page, the three places a sung note goes
                  to (OUT), the mark in the top bar. js/voice-notes.js (SLVoiceNotes, pure) hears the notes,
                  js/voice-notes-worklet.js runs it on the audio thread. All: 3.6.0 at the top + docs/VOICE-PLAYS.md.
js/sidetone-dsp.js HEAR MYSELF'S CRACKLE GUARD (2.8.6; SLSidetone, UMD: Node, page, worklet;
                  no DOM, no App): smoother({sr, side, hide}) -> {LOOK, push(L, R|null,
                  out), side(v), period(p), stats(), reset()}. A gap = >= ZMIN exact zeros
                  on every channel; it is filled LOOK (128) samples late with a loop of
                  whole periods (periodAt: normalized autocorrelation, W 256; the page's
                  period narrows the search), XF crossfades, a fade after 30 ms; stats()
                  counts a gap only at its end, when it is <= 30 ms and the voice before it
                  was above -60 dBFS (digital silence is no gap). Block sizes do not
                  change the output. Suite sidetone (pure Node).
js/sidetone-worklet.js the AudioWorklet 'sl-sidetone' (loaded after js/sidetone-dsp.js with
                  addModule): processorOptions {side}; port messages {side}, {period};
                  posts stats() twice a second.
js/remote.js      CONTROLLER REMOTE (App.remote, 2.0 beta / v2; docs/CONTROLLER-
                  REMOTE.md): practice moves on from the instrument. Actions
                  next / back / stop, each bound in Settings › Hands-free
                  control (#set-remote-card, rows rendered by remote.js
                  mount) to a learned MIDI CC press / Program Change / note
                  (port name kept, any channel; an unconnected learned port =
                  any port; 'latching' = every change) and/or a learned key;
                  remote.pt = page-turner keys (PageDown/Right/Down = next,
                  PageUp/Left/Up = back; capture phase, preventDefault, never
                  while typing); remote.dbl = double-tap the lowest key
                  (range().lo; only the LUMI's when one is connected) = next,
                  on pages whose module declares remoteKey (that key is then
                  reserved: claimed, silent, never graded; 3.0: switched OFF
                  once, marker remote.dbl3, because a reserved key is a dead
                  key; Settings or App.remote.setDoubleTap(on) turn it on
                  again, and My gear names it while it is on). Bound MIDI is
                  CLAIMED by midi.js setInputClaim BEFORE 'midi:raw' (no Thru,
                  no grading, no dispatch; 'midi:remote' instead; a release of
                  a note the app already got is never claimed). Fires through
                  App.remoteAction (app.js): help tour -> clef/sheets fold ->
                  Settings = a 'works' test -> the page's onRemote -> else an
                  App.toast 'Nothing to move on here'. #remote-hud confirms.
                  Store remote.map / remote.pt / remote.dbl; bus 'remote',
                  'remote:map'. Loaded right after midi.js. Suites
                  tests/remote.test.js (core) + tests/remote-<area>.test.js.
                  ANSWER BY KEY (quiz.js keyAnswerable): a choice question with
                  no playable answer takes a WHITE key per choice (<= 7: C-B
                  any octave; more: white keys up from range().lo's C), badge
                  .kb on each choice while a keyboard is in; the right key
                  after a miss moves on; remoteKey is false there.
js/metronome.js   ┐ feature modules; each registers (metronome = the corner
                  │  sheet, not a page — see OVERLAY SHEETS)
js/fretboard.js   │ App.register(name, {init, onShow, onHide, onKey})
js/chords.js      │ DOM ids/CSS prefixed met-/fb-/ch-/jam-/tun-
                  │ (chords: chord-explorer neck + theory panel + progression
                  │  player; the neck follows the sounding chord live; card 3
                  │  #ch-cc-card = ONE-MINUTE CHORD CHANGES since 2.5.1: two of
                  │  15 open chords, 60 s, +1 by button / Space / the remote's
                  │  NEXT (STOP = Reset), best per pair; store keys are the old
                  │  Trainer's tr.ccA / tr.ccB / tr.best.<A-B>; a run owns Space
                  │  (the progression player gets it back after) and is
                  │  cancelled by Reset or leaving the page; no remoteKey here.
                  │  Suite tests/chordchanges.test.js)
                  │ (fretboard.js also registers the 'tab' and 'notation'
                  │  PAGES — thin panels over the same state + runner; the
                  │  runner keeps playing across the fb/tab/notation trio,
                  │  pauses on leaving it)
js/piano.js       │ (piano: keyboard twin of the fretboard — degree-colored
                  │  keys, shared fb.colors palette, sampled piano voice,
                  │  follows fb:set/fb:scale + jam:chord; HELP LEVEL
                  │  pn.assist 4 Full/3 Colors/2 Target/1 Tonic/0 None gates
                  │  colors, labels, fingers, now/next rings + LEDs; pressed
                  │  keys flash data-dc (their degree color) at every level;
                  │  key-aware fingering cycleFingers/fingering, 1-2 octaves;
                  │  BOTH HANDS (2.5.7): `hand` is 'right' | 'left' | 'both'
                  │  (handOf() cleans a stored or passed value). The runner's
                  │  path stays the RIGHT hand's octave; the left hand's notes
                  │  are that path minus 12: pair(midi) -> [left, right] with
                  │  Both, the bare midi otherwise, keysOf() reads either. So
                  │  ppTick sounds, ppDraw presses, ppRing rings (#pn-now /
                  │  #pn-nxt = right or only hand, #pn-now2 / #pn-nxt2 = left)
                  │  and App.midi.guide lights BOTH keys. modeWindow / handBase
                  │  / practicePath / fingering / fingerFor take an optional
                  │  hand ('left' | 'right'; none = the chosen one, Both = its
                  │  right); shownWindow = the two octaves drawn at full color.
                  │  Finger numbers: each octave its own hand's (data-hand);
                  │  the key both octaves share shows one number when the two
                  │  fingers are the same, else L<n> R<n>. Guide (pp.want /
                  │  pp.got) waits for both keys in any order; a key struck
                  │  again is no mistake; played ON A LUMI (midi:note port), a
                  │  key the LUMI does not have counts on its lit stand-in
                  │  (lumiKey = App.midi.fold). A LUMI's octave buttons do not
                  │  switch hands while Both is on. Scale lessons still set one
                  │  hand (App.keys.setHand left / right). tests/fingering
                  │  evals a slice of this file: fingering() and
                  │  fingerGeneric() may use only `hand`, their parameters,
                  │  Theory, cycleFingers and BLACK_PC. Suite bothhands;
                  │  App.keys = the API keylessons.js drives; SOUND (2.5.2):
                  │  #pn-voice "Keyboard sound" = Grand piano or a
                  │  DAW.SYNTH_PRESETS id (pn.voice; pn.synthPreset = the last
                  │  synth sound; "Sound" alone is the runner's checkbox),
                  │  applyVoice the one setter, App.keys.setVoice(id) / voice()
                  │  for other modules; there is no Synth page any more)
js/keylessons.js  │ SCALE LESSONS on the Keys page (mounted into #pn-lessons
                  │  by piano.js init): LESSONS (25, tiers start/build/
                  │  stretch) x STEPS (10 speed levels, quarters@60 ->
                  │  16ths@72). A run: fb:set the lesson key, setHand, one
                  │  bar count-in, exerciseSeq updown x reps + tonic; click
                  │  on a 25ms lookahead timer; judge() matches midi:note /
                  │  note:input by pitch class within accept() of the beat,
                  │  minus outputLatency and ws.cal (Woodshed calibration);
                  │  WIN 35/70/120 ms. Score = acc x (0.6 + 0.4 timing);
                  │  85 levels up, 70 passes; App.xp.finishLevel counts it.
                  │  Focus mode html.kl-running folds the page controls.
                  │  INFINITE (v0.76.0, kl.reps 0 = the ∞ seg): targets are
                  │  generated on the fly (genTarget, click per beat), the
                  │  pattern loops until End run / 8 s idle; a streak counts
                  │  clean notes ('off'/miss/wrong break it); kl.speedup
                  │  adds +4 bpm per clean loop (max +60); best streak per
                  │  level in kl.prog[id].inf[step] (runs get inf + bpm).
                  │  DOUBLE-TAP CONTROL (v0.79.0, kl.dbltap default on; OFF by
                  │  default since 2.3.2, old values reset once via kl.dbltap2,
                  │  and a start needs 1.5 s with no other key first. It is NOT
                  │  remote.dbl, the remote's lowest-key double-tap, which 3.0
                  │  switched off once: see 3.0 at the top):
                  │  two strikes of the CONTROL KEY (App.midi.range().lo,
                  │  a LUMI's leftmost key) within 350 ms start the lesson
                  │  from list/done, and stop a run unless the 2nd strike
                  │  was a right note (R.wrong / R.lastHit unchanged-or-
                  │  wrong check, so turnarounds never stop); demo runs
                  │  stop on any double-tap; pointerup x2 on empty card
                  │  space does the same. Chips kl-disp / kl-dbltap.
                  │  Suite tests/lumidisplay.test.js.
                  │  SONG KEY (2.3.2): while Follow Spotify has a song, a
                  │  first tab 'song' = SONG patterns (song-r/-l, songp-r
                  │  pentatonic, song2-r, song3-r) in App.nowPlaying.songKey();
                  │  kl.sel = the pattern, progress per key 'song-r@4m',
                  │  'np:key' moves the selection when the list shows (a hand
                  │  pick stays until the next song key), kl.selCourse = the
                  │  course lesson when there is no song; emits 'kl:run' {on}.
                  │  Stores kl.prog/kl.sel/kl.tier/kl.reps; wake tag kl-run
                  │  (ledger area Keys); stops on transport:claim, page
                  │  hide, app hide; summary() feeds Exercises Progress.
js/chordchart.js  │ CHORD CHART MAKER (2.0, page 'chart', Keys pill "Charts",
                  │  prefix cc-, store cc.charts / cc.active / cc.lumi): Matt's
                  │  paper chord sheets in the app - rows of 2-3 octave keyboards,
                  │  tap = dot (App.colors.forPitch = LUMI colors), finger tool
                  │  1-5, Add fingers (teacher rules: 135 / 125 / 1245 / 1235,
                  │  L hand mirrored), chord names found from the dots (slash
                  │  chords), Chord or Line (bass line, in placed order), Undo,
                  │  Play it in (midi:note drops dots), Light the LUMI (App.midi.
                  │  guide now + next), Play all (1 bar per keyboard at met.bpm,
                  │  transport:claim 'chart'), Save file (.chart.json v1, clean()
                  │  on open), Save MIDI, Practice with LUMI (-> Woodshed
                  │  importMidi/addScore), Print (chart only). Hook window.SLChart,
                  │  suite tests/chordchart.test.js, docs/CHORD-CHARTS.md.
                  │  KEYS PAGE DOTS (2.0): pn.look 'dots' (default: one colored
                  │  .pn-sdot per scale key, tonic ringed, keys stay ivory) |
                  │  'keys' (the old whole-key paint); seg #pn-look.
js/songs.js       │ (songs: user-imported ASCII tab / MIDI parsed on-device,
                  │  bar-loop player at shared tempo, key detect → fb:set)
                  │  1.3 ONE OPEN: the "Open a score" card above Add a song
                  │  takes .mid/.midi/.musicxml/.xml/.mxl/.txt and routes it:
                  │  Play on synth (SLMidiHub.player.loadFile/loadScore + show),
                  │  Practice (window.Woodshed.importMidi + addScore -> shed),
                  │  Open as tab (App.songs.fromMidi/load, text -> the paste
                  │  box). Suite tests/oneopen.test.js.
js/sheetlab.js    │ SHEET MUSIC (2.6, docs/SHEETLAB.md; App.sheetLab {kindOf, blocked,
                  │  check, download, read, stop, busy}): NOT a page - Songs' Open a
                  │  score takes .pdf / image/* (several pictures = pages) and routes
                  │  the MIDI like a MIDI file (+ .mid / .musicxml, Keep in my library).
                  │  Drives js/omr/worker.js (homr port, AGPL-3.0 = the repo's LICENSE);
                  │  asks before the one-time ~107 MB reader download (models/omr,
                  │  runtime + pdf.js from jsDelivr, verified, own soundlab-omr-*
                  │  caches; sw.js never precaches js/omr and skips models/omr).
                  │  MY LIBRARY = sg.lib on Songs (tabs + kept scores {id, kind
                  │  'score', mid b64, from}); synced by js/chartsync.js field
                  │  'songs' (private repo). PR #90's Scan / Library pages, public
                  │  library branch and Python tools were NOT brought back.
                  │  Suites sheetlab, omr-np/-vocab/-xml/-runtime/-midi/-e2e.
js/jam.js         │ (jam: auto-band — genre presets write an intro/A/B/ending
                  │  song of DEGREE tokens that re-harmonize live against the
                  │  context-bar key; section editor, energy/swing, per-
                  │  instrument mixer, palette/MIDI vamp override, Finish →
                  │  ending; store jam2.*, old jam.track migrates once; the
                  │  sample/voice layer is the only carried-over code;
                  │  v0.56.0: drum KITS via DAW.createDrums (Studio/808/909/
                  │  Lo-fi), comp banks incl piano2/epiano/organ, prebuilt
                  │  BANDS chips = kit+bass+comp combos, samples preload on
                  │  page show)
js/tuner.js       │
js/theorytab.js   │ (theory: circle of fifths + key guide; its ear quiz is Exercises >
                  │  Scale degrees > In your key since 2.8.7)
js/settings.js    ┘ (settings: app-level prefs — theme dark/light/auto; MIDI
                     ports + bend; lighting moved to Lights & help)
                     3.0: the MIDI keyboard card points to My gear (#set-open-rig
                     "Open My gear" = App.switchTo('rig')): what is connected
                     and what plays what is answered there.
                     1.4.0 GEAR CARDS (rebuilt, not patched): MIDI keyboard =
                     Connect -> "Found:" chips per device (what soundLAB does
                     with it) -> Keyboard / Key lights selects -> "soundLAB
                     plays my keys" Auto/Always/Never (#set-midi-voice ->
                     App.midi.voice/setVoice) -> details for Windows Bluetooth
                     (#set-midi-btnote) and More MIDI options (pitch bend,
                     Lights & help). Sound input & output = Find my gear ->
                     Input/Output -> ONE "Use the input to" seg #set-ain-mon
                     (data-mon off/on=Hear it/notes=Show notes/both) writing
                     audio.monitor + audio.tonein; level slider only while
                     heard; meter only while an input is in use; no Test
                     button, no tone-in checkbox. AUTO-PICK while Input is
                     System default: Steinberg/UR > other interfaces > Helix
                     > MODX (GEAR list); choosing System default by hand pins
                     it (audio.inDefault); the old audio.inPicked no longer
                     blocks it. Windows "Default"/"Communications" duplicates
                     are not listed.
js/lights.js      LIGHTS & HELP control center (sheet 'lights', header
                  #lights-btn): Help level + key lights (on/off, LUMI colors,
                  brightness, keyboard type, status/range, test) — the same
                  settings every page reads.
js/quiz.js        EXERCISES ('quiz', the practice HOME since v0.69.0): Musicca-
                  style course — COURSE topic > unit > mode (treble/bass/staff,
                  piano, neck, ear, theory) > levels of 10 questions, 8 = pass,
                  9/10 = more stars. Generators (GEN.*) work on SPELLED notes
                  {L, acc, oct} so intervals/chords/scales/key signatures are
                  written correctly (never double accidentals on the staff).
                  Answers: tap, 1-9, or PLAY — midi:note (MIDI or tone-in
                  silent:true) and on-screen keys/neck feed inputNote. Staff
                  engraved with fonts/slmusic.woff2 (SLMusic = a Bravura subset,
                  renamed per its OFL Reserved Font Name; fonts/OFL-Bravura.txt).
                  Views: home / topic (collapsible unit cards, repaintUnit
                  re-renders ONE card) / run (a fixed shell — #qz-runshell —
                  whose question area #qz-q is swapped with a fade; one footer
                  action #qz-act: Show answer -> Next) / done. onShow claims
                  the transport (silences the metronome, Jam, a Keys lesson
                  run and chart playback).
                  Stores qz.prog / qz.items (weak items picked more) /
                  qz.sound / qz.landed (one-time landing) / qz.home (home tab).
                  GAME LAYER (v0.71.0, Duolingo-style): home = stats strip
                  (streak, goal ring, level, Continue) + tabs Path / Topics /
                  Progress. PATH = NODES (one per unit x mode, course order);
                  a node opens when the previous one has a passed level, or
                  by a JUMP TEST (its level 1, 9/10 -> xp.jump; a failed jump
                  saves nothing); currentNode skips jumped-over nodes. Node
                  card = levels + 60-SECOND SPRINT (highest passed level,
                  auto-advance, never writes qz.prog; record per node) +
                  ENDLESS STREAK (v0.76.0: the sprint path with
                  cur.sprint.endless — no clock, ends on the first miss or
                  End run, record in xp.sprint['end:'+nodeId]).
                  ANSWER CLOCK (v0.77.0, qz.clock 0/8/5/3, default 5):
                  per-question countdown for Endless + drills only (levels,
                  jumps, sprints untimed); clockExtra +3 s ear/play, +5 s
                  set; ear clocks start after playQ; endless takes 0.1 s
                  off per right answer (floor base/2); time out = a miss
                  ('Time’s up'); covered() = app hidden / another page /
                  a sheet / a help tour: nothing starts or ticks, and
                  resumeQ() gives a fresh clock (+ the unplayed ear sound)
                  on return — app.js emits 'sheet' {name, open}, help.js
                  'tour' {open}; timed endless records 'end:'+node+'@'+secs
                  (recKey parses).
                  Progress = tiles, week strip, goal picker, SVG charts built
                  at container width (XP/day + goal line, minutes/day, weekly
                  answer speed; hover tips + table views) and topic speed
                  table. Results show XP/time/per-answer + streak/goal/speed
                  notes (speed note ignores sub-300ms test taps). v0.72.0:
                  node cards open with the unit's LEARN lesson; wrong picks
                  say "You chose X"; DRILL THESE re-asks only the missed
                  q.item keys (cur.drill, 5-10 questions, never writes
                  qz.prog); applyFor(unit) links lessons to the Fretboard
                  (fb:practice with the scale), Chords or the Circle.
                  window.SLQuiz = test hook (levels, gen, start, pick, q,
                  view, cur, nodes, node(i), current, sprint, endless,
                  clock, finishSprint, tab, theory).
                  2.1 WEAK-SPOT MAP (v2, docs/ROADMAP-2.0.md sibling plan
                  Music-Studio/soundlab/2.1-CONCEPT.md): qz.items entries are
                  [right, asked, avgMs?, day?] (avgMs = running average of
                  RIGHT answers, recordItem). wsSpots(kind) adds items up per
                  spot - guitar/bass: fret 0-12 x string (gn + gf items), keys:
                  12 pitch classes (kn + kf) - score = accuracy x (0.6 + 0.4 x
                  speed; <= 2 s full, >= 6 s none), bands strong/good/shaky/
                  weak/none. Progress tab card #qz-wscard + small map on note-
                  level results; tap a spot (data-qzspot) = startLevel(base,
                  {drill: items, spot: true}) -> GEN.spot asks exactly those
                  items (forced params fs/ff/fpc on neckName/neckFind/keyName/
                  keyFind). Keys: 'Light them on the LUMI' = App.midi.reveal.
                  ONE FLOW, NOT A NEW SECTION (Matt: features must gel, no
                  partitioning): normal note levels already lean on it -
                  keyName/keyFind/neckName/neckFind pick by pickW (missed AND
                  slow items, s[2] > 2 s, come up more).
                  Hook SLQuiz.weakSpots; suite tests/weakspots.test.js.
js/learn-instruments.js Shared explicit Learn category (piano/synth/guitar/bass/
                  drums/voice/other), instrument-appropriate course modes and
                  actual lesson/practice entry points. Selection is not credit.
                  Historical qz.prog stays Legacy/unassigned; new completion is
                  scoped by instrument. Loaded immediately after app.js.
js/xp.js          Compatible SLXP/App.xp question-stat facade over the ONE
                  canonical App.practiceProgress instrument XP ledger. Explicit
                  beginSession/answer/finish hooks snapshot instrument and ID;
                  bounded observed engagement is recorded once. Knowledge
                  questions never fabricate musical note/timing counters.
                  xp.* history is read-only Legacy/unassigned. No passive wake
                  ledger, per-answer bonus balance, history seeding or new
                  ws.xp balance. Pending failures support retry/export.
                  Consult docs/LEARN-INSTRUMENTS.md and PRACTICE-PROGRESS.md.
js/practiceplan.js PRACTICE PLAN ('practiceplan', pill "Plan" of the Practice section
                  (3.0; the Learn group before),
                  v0.81.0, prefix pp-; built by null, see docs/PRACTICE-PLAN.md):
                  teacher notes (paste / .txt / .md / Google Docs JSON export;
                  the Doc link is only a bookmark, nothing is fetched) ->
                  RULES table -> timed blocks that launch existing modules
                  (Keys lessons via App.keysLessons.open, Fretboard via
                  fb:practice, Chords/Jam/Woodshed/Exercises/Tuner via
                  switchTo + shared key/tempo). Completion is MEASURED: a new
                  instrument-scoped lesson/course records or explicit canonical
                  practice sessions. Global legacy XP/history cannot complete
                  another instrument's block. Unmatched lines -> pp.gaps
                  (module-gap metric, exportable). Stores pp.students /
                  pp.active / pp.sessions (90 days) / pp.history / pp.running
                  / pp.gaps. App.practicePlan test hook. Suite
                  tests/practiceplan.test.js.
                  RANDOM PRACTICE PROMPTS (2.5.1, from the Trainer page): the
                  second card, #pp-prompts (ids pp-pr-*): Random key / mode /
                  chord / challenge (six kinds), the five before it under
                  Previous. Session-only, nothing stored, no block, no pedal
                  action. Go = fb:practice {root, scale?, bpm?}. Suite
                  tests/prompts.test.js (Math.random fed from a queue).
js/practicesession.js PRACTICE SESSION (v2 beta, prefix ps-, store ps.*; docs/
                  PRACTICE-SESSION.md): NOT a page - the first card of Learn >
                  Plan (#ps-card, mounted by practiceplan.js), a countdown chip
                  #ps-chip in the top bar while a block runs, and the check-in
                  dialog #ps-check. Pick Guitar/Keys/Bass/Voice (one or more) +
                  minutes; the time splits evenly into parts, ONE instrument
                  after the other; Voice is the only add-on ("Sing with
                  <instrument>" = a sing-and-play part). Blocks open their tool
                  already set up (Learn category, fb:set / tempo / fb:practice,
                  switchTo) with a one-line App.toast hint. Keys blocks = the
                  accepted teacher plan's piano items via App.practicePlan.
                  launch (measured completion kept). Alarm repeats until the
                  check-in is touched (ps.sound). Nothing starts at boot; a
                  reload brings a running block back paused. ps.log[day] 90
                  days. Hook App.practiceSession / SLSession; suite
                  tests/practicesession.test.js. Loaded right before
                  practiceplan.js.
js/help.js        (?) button + guided page tours (TOURS per page id, spotlight
                  ring + card overlay, first-run welcome; help.seen/help.done)
js/helix.js       HELIX STADIUM page ('helix'; 3.0: the Helix pill of the Gear section; the Helix
                  tab of Gear since 2.6.2, a Guitar pill before; 0.82.0; prefix hx-, store hx.*; built in — it began as a
                  plug-in, before 2.0 removed the plug-in API).
                  NOTHING CONNECTS AT BOOT: init builds the
                  DOM only; Web MIDI on show only once midi.wanted is set
                  (the Hub's rule: no permission prompt by itself); the bridge only
                  after Connect bridge was pressed once (hx.bridgeAuto,
                  default off) and retries only while visible. Read / write /
                  control a Line 6 Helix
                  Stadium (XL). MIDI (its own Web MIDI port when the browser
                  lists one, else App.midi.send; the manual's CC map: CC32+PC
                  presets, CC69 snapshots, CC38-45 knobs, CC9 buttons, looper
                  52-62, song 10/46-51/63, Matrix mixer 11-29/+23/+46/+69 on
                  the layer's channel) + BRIDGE = tools/helix-bridge.js (Node,
                  zero deps: the pedal's editor protocol over the LAN, NOT USB
                  — ZMTP 3 / OSC / msgpack on 2002 RPC, 2001 change stream,
                  2003 telemetry — relayed as JSON on ws://127.0.0.1:4575;
                  model/param names from tools/helix-defs.json, MIT from
                  helixgen-core). Views Rig / Blocks (edit buffer: live
                  /ParamValueSet + /BlockEnableSet, echoes from 2001) /
                  Presets (containers -1 -2 -5, /LoadPresetWithCID after a
                  confirm) / Looper & Song / Mixer / Monitor. Verified live on
                  a Stadium XL fw 1.1.0. Built WITH null (Codex): SAFETY =
                  output starts disarmed, Arm = 90 s window renewed per
                  command, page exit / app hide / window blur / port or
                  channel change / bridge drop / failed send disarm (hx.safe
                  false = always armed); PORT ALLOW-LIST (Helix|Stadium, never
                  MODX/MONTAGE/LUMI/ROLI/virtual/loopMIDI/thru; App.midi's
                  shared output only when IT is the Helix); FAVORITES hx.favs
                  (CC32+PC+snapshot, byte preview, ★ fills from the bridge's
                  numbering); OBSERVED panel. Docs
                  docs/HELIX-STADIUM.md, suite tests/helix.test.js (fake MIDI
                  ports + fake bridge, incl. port isolation), hook
                  window.SLHelix.
js/midihub.js     MIDI HUB page ('midihub'; 3.0: the "MIDI" pill of the Gear section, and "the
                  MIDI page" in the app's own words; v0.78.0;
                  prefix mh-): read / write / reshape plain MIDI for ANY
                  device on App.midi's ports — device-AGNOSTIC by design,
                  PROFILES (generic default / yamaha MODX-MONTAGE / roland)
                  only add CC names, bank hints, SysEx builders and notes.
                  Views (seg, midihub.view): Play (2-octave keys touch +
                  QWERTY via onKey/keyup, velocity, bend/mod/pressure, bank
                  MSB/LSB + program), Controls (CC slider list midihub.ccs,
                  switch CCs, FA/FB/FC + MIDI clock at met.bpm, 5 ms ticker
                  with stall guard), Rules (midihub.rules: match type/ch/
                  number range -> block / convert / set ch / set number /
                  add / value %; applyRules(bytes) -> [bytes]; always on
                  Thru (midihub.thru: 'midi:raw' -> rules -> App.midi.send,
                  never 0xFE), optionally on what the app hears (rulesIn ->
                  App.midi.setInputFilter) and on the Hub's own controls
                  (rulesApp); Learn = next incoming message fills a match),
                  SysEx (identity request + reply decode, profile builders:
                  Yamaha F0 43 1n 7F 1C mm addr(3) data F7 / 2n bulk,
                  Roland DT1/RQ1 with checksum; raw hex; last received),
                  Monitor ('midi:raw' + 'midi:out' rows, rAF-batched, 800
                  cap, clock/active-sensing filters, export), Learn (cheat
                  sheet + profile notes, export/import/reset). Keys played
                  here emit note:input {src:'midihub'}. Warns when
                  key lights are on for a non-LUMI output (a synth would
                  play the "lights"; 3.0: that warning never shows, lights no
                  longer go there). Panic = 123/120/64/bend on 16 chans.
                  window.SLMidiHub = test hook (decode, applyRules,
                  PROFILES, parseHex, hex, rules). Suite tests/midihub.test.js.
                  v0.80.0 SYNTH CONTROL: the Hub sends through its OWN output
                  (midihub.outId: a port id | 'shared' = the key-light
                  output | unset = auto: a synth-named port, port 1 first,
                  never LUMI / Microsoft GS Wavetable; 3.0: outInfo() - the
                  port's NAME is saved too (midihub.outName) and wins over a
                  renumbered id; auto = a synth that ANSWERED
                  (App.rig.synthOut()) before a synth-named port; a picked
                  port that is gone = NO output, never another device; the
                  select reads Find it for me | ports | Same as key lights)
                  via App.midi.sendTo
                  (portId, bytes) - Web MIDI only; native = send(). The
                  header's 'Synth out' select sets it. New first view
                  'control' (default): Part 1-16 buttons (= midihub.ch),
                  big SVG knobs (drag / wheel ONLY when focused - a page scroll
                  over a knob never turns it (v0.81.1) / arrows / dblclick = start
                  value) for BASE_KNOBS + profile.knobs {hero, extra}
                  (Yamaha: Super Knob 95 + Assign 1-8 = CC 17-24), values
                  per Part in midihub.kv; program Prev/Next (bank
                  midihub.msb/lsb), Send all, Reset knobs. TWO-WAY: onRaw
                  moves a knob / the program number when the synth sends
                  that CC / Program Change on the selected Part.
                  v1.3.0 KEY SPLITS + PORT MATCH: a rule can match the source
                  port (m.port substring; Thru carries the port through
                  applyRules); SLMidiHub.split {get,set,enable,text,rules}
                  makes rules tagged split ("notes below C4 on the LUMI ->
                  Part 2", only note on/off, the hold pedal copied to every
                  zone's Part); the Rules view has a Split row; Thru never
                  forwards to a LUMI-named output; views renamed Deck / Keys
                  / CCs (ids unchanged). The MIDI Hub is the 'Hub' pill of
                  the SYNTH group (app.js GROUPS gsynth: deck, liveset,
                  midihub; in the Gear space since 2.6.2), no longer under Keys
                  (3.0: the MIDI pill of the Gear section, ggear).
                  2.6.6 LUMI PLAYS THE SYNTH on those pages (every keyboard
                  Part's channel since 2.7.0, see 2.6.6 + 2.7.0 at the top;
                  suite lumiplays). 2.7.5: its bend in each Part's own range
                  and Scale Lock's glide (see 2.7.5 at the top).
                  3.0: THE LUMI PLAYS THE SYNTH ON EVERY PAGE, by App.rig.keys()
                  (#mh-keys here = the same switch as My gear's; #mh-lumiplays
                  and #mh-hear "App voice" are gone); a LUMI message never
                  takes Thru; Thru does not send the synth's own keys back to
                  it unless #mh-loop "Its own keys too" (midihub.loop);
                  forwards(name), flushHub(reason, keepLive); the Device
                  profile goes to Yamaha once, quietly, for a MODX / MONTAGE
                  (autoProfile). New HUB_API: outInfo, thruOn, forwards,
                  pickOut, flush, panic, setProfile(k, quiet).
                  v1.1.0 PLAYER view ('player', after Control): opens .mid/
                  .midi (own reader: tempo map, running status; program/
                  other CC/SysEx dropped + reported), MusicXML (.musicxml/
                  .xml: parts -> channels skipping 10, chords, ties, rests,
                  backup/forward, tempo marks; grace/unpitched/repeats
                  reported) and .mxl (zip, stored or deflate-raw via
                  DecompressionStream). Plays through App.midi.
                  bindMusicalOutput(hubOutId()) - notes + CC64 only - so
                  Pause/Stop/Panic/onHide/pagehide/flushMusicalOutputs
                  release everything; 8 ms ticker. midihub.plTempo (%),
                  plVel (cap), plRoute 'file' | 'part', plLoop, plTrans
                  (-12..12), plShift {on, fr, fs, tr, ts} = KEY SHIFTER by
                  scale degree over ten 7-note Theory scales (shiftMap; the
                  source key is guessed by detectSongKey on load); changing
                  either while playing pauses/resumes so every Note Off
                  matches its Note On. SLMidiHub.player {loadFile(name,
                  ArrayBuffer), loadScore(score = the 1.1 reviewed practice
                  score {bpm, len, notes:[{t, d, m, rest, partId, v}]}),
                  show, play, pause, stop, seek, shiftNote, key, openAsTab,
                  toMidiBytes, state}; SLMidiHub.scoreToMidi(score) = format-1
                  MIDI (tempo track + one track per part). OPEN AS TAB:
                  songToMidi (format 0 at the song's own tempo, notes
                  shifted as set) -> App.songs.fromMidi -> load -> the Songs
                  page (js/songs.js: App.songs {fromMidi, load, current}
                  + an Export tab button). Suite
                  tests/midihub-player.test.js; tests/review-to-synth.test.js
                  (on feat/review-to-synth) drives Score review -> all three.
js/synthdeck.js   SYNTH DECK (v1.2.0): the MIDI Hub's Control view as a real
                  control surface for the synth on the cable (built around the
                  owner's MODX8+, device-agnostic by design). Mounted by
                  midihub.js render() into #mh-deck (Now bar + sub-tabs) and
                  #mh-deck2 (panels) with HUB_API (= SLMidiHub.api); App.
                  synthDeck / window.SLSynthDeck; init is idempotent (render()
                  re-runs on Import / Reset Hub). Sub-tabs: Knobs (the Hub card
                  + knob PAGES via api.wireKnobs handlers), Buttons (toggle /
                  momentary / radio / trigger from the MAP; held momentaries
                  drained on blur / hide / Part change / midi:beforeoutput),
                  Sounds (library midihub.decklib cap 200: save/edit/star/
                  search/duplicate/two-step delete/export/import; LOAD =
                  Bank MSB, LSB, PC back to back, settle (deck.settleMs 250),
                  then paced values; recallPlan(id) feeds the byte preview and
                  the tests; bank browser with MSB 63 'Into this Part' /
                  64 'Whole performance' and the MODX factory names from
                  data/modx-performances.json (fetched once, after the page is
                  up: whatever shows a program name repaints when it arrives, and
                  Live sets waits for it before it names a sound; suite livesets
                  "the factory names arrive late"); Read name from synth = Yamaha
                  bulk request 0E 25 00, name block 30 40 00), Scope
                  (js/synthdeck-scope.js, window.SLSynthScope: canvas note
                  roll per channel + CC lanes + clock from incoming F8 / the
                  Hub clock / met.bpm; feed()/frame()/state() test hooks, rAF
                  only while the tab is visible), Map (every control's kind /
                  channel scope / number or SysEx address / on-off / conf
                  badge; MIDI Learn + Learn 2 moves; Reset map). Maps are
                  DATA in js/synthdeck-maps.js (generic / yamaha / roland;
                  conf verified | documented | unverified | learned per entry;
                  num null never sends) from docs/MODX-MIDI-REFERENCE.md.
                  ONE tx funnel: api.send (Rules-on-app-controls, ledger,
                  echo suppression) after refusing a LUMI-named resolved
                  output; nothing sends on load/show/tab/Part/profile/Import/
                  Reset/Learn/save; UI state moves only for bytes actually
                  sent. Stores midihub.deck (settings + per-profile map
                  overrides) / decklib / deckvals / names; Hub Export covers
                  them, Reset Hub keeps decklib + names. hubKnobs(profile)
                  lets the map redefine the Hub card's own knobs (null =
                  built-ins). Docs docs/SYNTH-DECK.md; suites synthdeck +
                  synthdeck-scope. UNDO (2.6.6): the one Ctrl+Z history of
                  the Synth pages lives here (see 2.6.6 at the top; suite
                  synthundo).
js/modx-wire.js   THE MODX'S SOUND, LIVE (3.1; SLModxWire, pure): settings, allow-list, engine() / hands() / link().
js/modx.js        App.modx: straight over MIDI or through the MODX Wave program, one face; bus 'modx'.
js/modx-look.js   SLModxLook (pure): one wave out of a sound, its overtones, the picture that glides.
js/modx-paint.js  SLModxPaint: only paint, and the colours of Parts and settings; wheel() (3.4), mini() = the little picture over a group
                  of faders (3.2).
js/modxwave.js    THE MODX WAVE PAGE (Gear, prefix mw-; css/modxwave.css; hook SLModxWave). All five: 3.1.0 at the top
                  + docs/MODX-WAVE.md.
js/lumitouch.js   App.lumiTouch / SLLumiTouch (3.5): what a finger on a LUMI key means: the lines of Slide, Press and Hit as
                  numbers, nothing is sent here. Loaded right after js/midi.js, which hands it every message of a LUMI (feel).
js/lumipanel.js   SLLumiPanel (3.5): those lines to pull, in the LUMI tab of MODX Wave. Both: 3.5.0 at the top. Suite lumitouch.
js/lumi-zones.js  SLLumiZones (3.3): a LUMI's keys light in the Parts' colours while they play different Parts (the
                  MIDI page's key split, or a MODX sound whose Parts lie side by side), on MODX Wave, Live sets and MIDI;
                  through App.midi.claim 'zones' + light. Suite lumizones. docs/LUMI-ON-THE-SYNTH.md.
js/connect.js     SLConnect (1.3.1, its own file since 3.3): state() {k: unsupported | off | busy | denied | noout |
                  lumi | ok, out}, autoConnect() (no question where MIDI was allowed before; a promise), connect(),
                  paint(el) = the box with its one step. Suites synthconnect, synthconn, ipad-synth.
data/             app data files: modx-performances.json (2,227 MODX factory
                  Performance names by LSB/PC, parsed from a public Cakewalk
                  .ins list; MSB 63 and 64 share the layout). In sw ASSETS,
                  the artifact build and the APK asset copy.
js/synthlive.js   page 'liveset' (docs/LIVE-SETS.md; SLSynthLive): Live sets in pages of 16. A slot = the sound that is on
                  now (one tap, soundNow(), 3.3), a saved sound (MIDI > Controls), or a slot of the MODX's own Live Set
                  (MSB 62). Next / Prev, foot switch CC synthtab.fsCC, a LUMI's octave buttons (option), GO LIVE (bars
                  fold away, keep-awake, Lock = press and hold, Panic), PROFILES (whole setups; export / import JSON).
                  Slots go through morph() (same nodes, only attributes and text change): a MODX's MIDI clock, ~36 a
                  second, once rebuilt them under a finger and ate taps. Suite livesets.
js/pads.js        drum pads page ('pads', Keys group pill "Pads"; prefix pd-).
                  PLAY-ONLY since 2.0 Phase A, until Phase C rebuilds it as
                  rhythm practice: Record, Play loop, Click, Clear and the
                  drum-track picker went with the Studio sequencer. 8 velocity
                  pads on the default kit (drumKit() = DAW.createDrums(ctx)
                  -> ctx.destination, built on the first hit: the Woodshed's
                  wiring); touch + ZXCV/ASDF + MIDI while the page is open
                  (pads.mode 'roli' = WHITE-KEY layout C..B->7 lanes +
                  black=crash, any octave, from pads.base | 'gm' drum map;
                  tone-in notes never drum), Remap (pads.map); the page
                  claims the keybed (App.midi.claim 'pads'), a LUMI lights
                  the 8 mapped keys and flashes them on every hit (pads.leds).
                  Stores pads.mode / base / leds / map ONLY: never st.*,
                  pads.track or app.click.
js/controllerlink.js CONTROLLER LINK (loaded by index.html since 3.0, by gear.html before;
                  App.controllerLink, hook
                  window.SLControllerLink; suite controllerlink with
                  tests/fake-controller-link.js): the page side of the owner's Steam
                  Controller. A service: no DOM, no sound, no store. A WebSocket to
                  the Windows helper "Controller Link" on ws://127.0.0.1:4596 (built
                  on the owner's PC, NOT in this repo); parseState() is the one place
                  that knows the helper's field names, BIT the one table of button
                  bits. NOTHING AT BOOT: connect() only when the Beat Pad asks. Bus:
                  'ctl:link' {linked, conn usb|wireless|none, reason}, 'ctl:pad' {pad
                  1-12, on, vel, src button|trigger} (1 LT 2 LB 3 L4 4 L5 5 X 6 Y 7 A
                  8 B 9 RT 10 RB 11 R4 12 R5), 'ctl:press' {pad 1|9, amt} (a held
                  trigger's pull), 'ctl:stick' / 'ctl:touchpad' {side, x, y, (p,)
                  touch, click}, 'ctl:btn' {name dup|ddown|dleft|dright|menu|view|qa,
                  on}. API connect(by) / disconnect() / state() / quiet(on) (Steam lets
                  go of the controller) / rumble(side, ms, amp) / hit(vel, side) /
                  tune. Read the file's own header (protocol, Chrome's local network
                  question, reconnect rules) before changing it.
js/beatpad.js     BEAT PAD (page 'beatpad'; 3.0: the Beat Pad pill of the Gear section in
                  index.html; until 3.0 Gear only, its own tab gbeat with the icon
                  'pads'; prefix bp-, store bp.*; docs/BEAT-PAD.md; hook
                  window.SLBeatPad / App.beatPad). THE PAGE: what is drawn, the
                  gestures, and what every control does. Pads 1-12 laid out like the
                  controller (LT LB L4 L5 | X Y A B | RT RB R4 R5), 13-18 = LUMI zones;
                  banks A-D; modes Drums / Notes / Chords / Clips (Quick Access + X /
                  Y / A / B). POINTER GESTURES on a pad (no HTML5 dnd for pads): tap =
                  play + select, hold 480 ms or the "..." = the editor sheet (#bp-ed:
                  waveform, Beat 1 marker, End handle, Sync, loop length 1/2/4/8,
                  volume, pitch, Another sound, Remove), drag onto a pad = swap, a
                  sideways swipe over the grid = bank (the press it began with is taken
                  back, E.cancelPress). FILES: dragover/drop of real files on a pad,
                  or the hidden file input (WAV / MP3 / M4A). CONTROLLER: 'ctl:*'
                  listeners (D-pad left/right bank, up play/stop, down record, Menu
                  tap tempo, View tapped = all sound off; View held (the shift, 2.8.8): modes, key +/-1,
                  scale, Menu = note repeat, LB = undo; Steam / Quick Access: no job; left stick bend, right stick
                  wide bend, either up = vibrato; left pad filter, right pad reverb /
                  echo) + rumble on every hit (hit(vel, side): the hand that played
                  it), bank change and count-in ticks. COMPUTER KEYS 1QAZ WESD 4RFV,
                  Space play, Enter record, T tap, [ ] bank, Esc all off, Ctrl+Z undo.
                  RULES: nothing at boot (init builds DOM only; kit + sounds when
                  shown); controller only while shown and after Connect once
                  (bp.linkWanted; quiet(true) on show, quiet(false) 3 s after the tab
                  is left, NOT when the window is only hidden (2.8.11); the link is NOT
                  closed on hide); ONLY WHAT IS
                  THERE (no controller = one Connect card #bp-connect, the dials +
                  button list #bp-ctl come with the link, the zones row with a LUMI
                  input, MIDI rows with a MIDI output: hidden, never greyed); THE LUMI
                  IS READ ONLY HERE (midi:note from a LUMI-named port -> zones; white
                  keys only, 4 / 5 / 6 zones, any octave; nothing is ever sent to it, and
                  it is never offered as an output); key = fb.* (title = data-keylink
                  door), tempo = met.bpm (never a second store); sound listeners are
                  registered first. PAINT IS DEFERRED: mark(what) + kick() -> one rAF
                  frame() (pads / bar / loop / side / dials), rAF only while something
                  moves; a test awaits the next frame before reading classes or text.
                  Its two sheets emit 'sheet' {name 'bp-ed' | 'bp-setup', open}.
                  A browser that keeps sound locked (no click on the page yet; a
                  controller button is no click): #bp-locked says so, the first hit
                  is kept, later ones are dropped, nothing plays late. onRemote: next
                  = play / stop, stop = stop. Help tour TOURS.beatpad. app.js: page in
                  PAGES (3.0; ALL_PAGES + GEAR_PAGES before), ICONS pads / undo / trash /
                  repeat / gamepad / more / upload / zoomin / zoomout / wand (lucide-static).
                  Suite tests/beatpad.test.js (env.GEAR_URL = gear.html, which forwards
                  into the one app since 3.0; App.emit('ctl:pad', ...)
                  with a stand-in App.controllerLink; an AnalyserNode on the master
                  output measures what really sounds; a wrapped AudioContext plays the
                  locked browser; ends with the real controllerlink.js fed frames).
js/beatpad-engine.js BEAT PAD ENGINE (window.SLBeatEngine = App.beatEngine; no DOM): the
                  model (bp.mode / bank / reg / slots / pat / set / midi), the kit (18
                  drum sounds rendered once in an OfflineAudioContext, no files; bank
                  A + the six zone sounds), the owner's files in IndexedDB
                  'soundlab-beatpad' store 'samples' (NEVER 'guitarlab-daw'; 80 MB /
                  10 min per file; bp.slots says what sits where), voices, CLOCK SYNC
                  (a Sync sound is stretched to met.bpm by SLBeatDSP.stretchAsync in a
                  Worker and rendered again 280 ms after the tempo settles; until then
                  the old render plays at a corrected rate; own tempo = app tempo =
                  the file as it is), the TRANSPORT (its own beat clock on the
                  AudioContext clock, 25 ms tick, the loop handed on 110 ms ahead,
                  repeats 60 ms; transport:claim 'beatpad'; count-in + click =
                  App.metronome, kept in step with sync(at, beat)), the recorder
                  (quantize 1/8-1/32, overdub, one undo step per take, loop 1/2/4
                  bars), loops (start on the next bar or beat, each round its own
                  voice on the clock, stop at the end of the bar), note repeat, the
                  undo stack (30), expression (bend / vibrato / filter / reverb /
                  echo), MIDI out (App.midi.bindMusicalOutput; never a port
                  lumiName() matches; notes ch 1, drums ch 10 only when asked).
                  Notes / Chords = DAW.createSynth (bp.set.voice, 'keys' by default)
                  behind Scale Lock; drums are outside the lock. HITS HANDED ON AHEAD
                  CAN BE TAKEN BACK: every hit has a log entry (E.log; cancelled =
                  true = it never sounded: not sent to MIDI, the pad stays dark).
                  Stop / View kill what has not started (killVoice: a fade would let
                  the first milliseconds through, the level is set at the start);
                  a pad let go takes its next repeat back (takeBack: voice, synth
                  note, MIDI, and the recorded event, with what it had replaced put
                  back); ONE VOICE PER PAD in fireSlot: a hand hit < FLAM (35 ms)
                  before the pad's own loop hit replaces it, further apart both sound
                  and the later one takes over in its time, a choke group cuts only
                  what sounds by then, a repeat on the loop's own hit stands in for it
                  (forLoop: letting go does not remove the loop's hit). Synth voice
                  channels: each pad its own (ch = pad), the loop's notes PAT_CH 31,
                  so a release or a take-back never hits the same pitch from another
                  source. THE BEND UNDER SCALE LOCK (the app's 2.7.5 rule, js/midi.js
                  SCALE GLIDE): lock off = the stick as played; lock on = every
                  sounding synth note gets ITS OWN bend, from its own pitch to the
                  scale note that bend reaches (voiceBend -> App.midi.scaleBend, aims
                  kept per 'channel:pitch'), and glides there (BEND_GLIDE 90 ms): a
                  chord pushed up moves note by note and stays in the scale. Samples
                  (drums, one-shots) bend as played, lock or no lock. On the cable
                  there is ONE bend for channel 1 (a +/-2 synth): under the lock it
                  works on the note pad played last and still held (bendBase), stays
                  inside +/-2, glides with App.midi.glide('bp:bend') and is sent
                  inside App.midi.onScale (the output guard drops any other bend
                  while the lock is on); a note played by hand takes it over before
                  its note-on. Bus: bp:model, bp:state, bp:hit {pad, bank, mode, vel, when,
                  src live|pattern|repeat|clip, note}, bp:up, bp:count, bp:render,
                  bp:undo. Saves are debounced and flushed on pagehide / hidden.
js/beatpad-dsp.js BEAT PAD DSP (SLBeatDSP; pure: a <script>, its own Worker, or
                  require() in Node): stretch (WSOLA with transient lock: every hit
                  onsets() finds is copied 1:1 to its new place, only the sound
                  between hits is stretched), onsets, firstOnset (the automatic Beat
                  start), peaks (waveform overview), guessBars(seconds, bpm) (is this
                  a loop of 1/2/4/8 bars at 62-190 BPM?), mixMono, stretchAsync.
css/beatpad.css   the Beat Pad's styles: only --sl-* tokens (suite tokens), dark stage
                  look, pad colors from the kit family / the sound / App.colors.
js/daw/engine.js  SOUND LIBRARY: DRUM KIT (2.0 Phase A slimmed the 1.x studio
                  engine to this; the sampler + its IndexedDB, FX slots, WAV
                  export, the loop engine, song mode and DAW.engine are gone
                  and live on main). DAW.DRUM_LANES (8 lanes: kick, snare,
                  clap, hat, open hat, low tom, hi tom, crash) and
                  DAW.createDrums(ctx, params?) = the synthesized 808/909 kit
                  ported from OpenStudio (no params = default kit): output
                  (GainNode), noteOn(lane, vel, time), allNotesOff, update,
                  dispose. For Jam (its kits), the Woodshed and Pads. Needs
                  only its ctx: no App, no store, no bus. The path and the
                  global window.DAW stay until Phase C.
js/daw/synth.js   SOUND LIBRARY: SYNTH VOICES. MPE poly synth ported from the
                  OpenStudio DAW repo (Sampler-DAW src/audio/synth.ts): 2 osc
                  + noise + filter/amp envelopes, unison, glide, LFO, per-
                  channel bend/pressure/timbre. window.DAW.createSynth/
                  defaultSynth/SYNTH_PRESETS (Warm pad 'pad', Soft keys
                  'keys', Round bass 'bass'; 2.5.4 took Super saw 'saw' out
                  for good)/synthPreset(id) (a sound by its id, null when
                  there is none: never pick by place in the list; the
                  Woodshed and the guided performance player ask for 'keys',
                  so that one stays) + DAW.guardPitched (createSynth
                  returns its instrument behind Scale Lock). The synth voice
                  of Piano (pn.voice), the Woodshed, the guided
                  performance player and the Beat Pad's Notes / Chords.
                  A VOICE STARTS SILENT (amp.gain.value = 0 until its own envelope
                  begins): a note scheduled a little ahead and then released or
                  killed BEFORE its start lost that envelope and sounded from a
                  gain node's own level 1, louder than a played note (measured:
                  peak 0.55 against 0.16). cancelScheduled(time, pitch?, channel?)
                  takes back the voices that have not started by `time` (a player
                  that hands notes on ahead: Stop, a key let go); it returns how
                  many. noteOff() still ends the FIRST unreleased voice of that
                  pitch + channel: two sources that play the same pitch need two
                  channels (the Beat Pad: one per pad, one for its loop).
                  pitchBend(semis, channel, glide?): semis may be a function
                  (pitch, channel) -> half steps, so every voice gets its own bend,
                  and glide = about the seconds a voice takes to get there (the Beat
                  Pad under Scale Lock); a number and no glide = as before.
samples/          MIT FluidR3 instrument MP3s (see samples/CREDITS.md)
android/          APK project — build.ps1 (no Gradle: javac→d8→aapt→zipalign→
                  apksigner); keystore is gitignored, do NOT commit it.
                  MainActivity (src/com/mreindl/soundlab/) loads the LIVE
                  site (LIVE_URL) and falls back to the bundled assets offline;
                  the JS bridge GuitarLabHost = setKeepScreenOn + shellVersion;
                  MidiBridge.java (v0.75.0) = window.SoundLabMidi: Android
                  MidiManager (USB + any system MIDI device) + Bluetooth LE
                  MIDI scan/connect (BLUETOOTH_SCAN/CONNECT; location <= 11),
                  last BLE device reconnects at launch. Same protocol as iOS.
                  Settings › MIDI shows the bridge's midi:status text too
                  (tests/btmidi.test.js fakes the bridge). WINDOWS BLUETOOTH
                  MIDI: Chromium's default Windows MIDI (WinMM) lists no BLE
                  ports; --enable-features=MidiManagerWinrt (chrome://flags
                  use-winrt-midi-api; WebView2 via WEBVIEW2_ADDITIONAL_BROWSER_
                  ARGUMENTS) does. releases/soundLAB-windows.bat shortcuts pass
                  it; Settings › MIDI shows a hint until a Bluetooth port is
                  listed. A BLE keyboard stays connected only while an app
                  holds its port (a LUMI searches again when soundLAB closes).
                  build.ps1 (PC) and build.sh (Linux/cloud: ANDROID_JAR,
                  BUILD_TOOLS, KEYSTORE, D8_JAR — build-tools-34 d8 crashes on
                  JDK 21, use r8 8.7.x from Google Maven) both write
                  releases/soundLAB-alpha.apk (+ GuitarLab copy) and set
                  version.json "version". The signing key soundlab.keystore
                  (passwordless PKCS12, SHA-256 5A:10:EC:B5:...:17:1A) is
                  NEVER in this repo; see APK NOTE below for where it lives.
ios/              WKWebView wrapper (XcodeGen project.yml + Swift; needs a Mac
                  to build — the PWA is the primary iPad install)
releases/         built signed APK (committed; raw URL = download link)
tools/helix-bridge.js  Helix Stadium bridge for the Helix page, js/helix.js (run
                  `node tools/helix-bridge.js [host]`; finds p35x1.local / mDNS)
tools/helix-defs.json  Stadium model + parameter id table the bridge serves
tools/artifact_build.py  stages the multi-file claude.ai artifact (see below)
version.json      auto-update feed (source of truth for latest version)
```

## The trim: Studio removed (2.5.0, December 2026) — state on `v2`

Step A1 of the roadmap's Phase A, redone on the December code (the November
pull requests #99 to #106 were never merged). State per step:
`docs/ROADMAP-2.0.md` "Phase A status". The November plan for all the steps is
NOT on `v2`: branch `claude/verify-project-files-4bchk6-v2`,
`docs/plans/phase-a/` (read it for the reasoning, re-check every line it
names). A cut the owner can see or hear needs his yes first and is a normal
versioned beta release (`APP_VERSION`, `version.json` web + notes, sw `CACHE`).
Before asking, list every control the cut removes: load the two builds side by
side and compare every page (2.5.0 also took Play loop / Record off Pads, and
the first card to the owner left that out). Today's look, no new components.

A1 (Studio space, sequencer/arranger, sampler, plug-in API removed):

- ONE PAGE SET (js/app.js): `PAGES` = the one flat page list, `HOME =
  PAGES[0]` ('quiz'), `GROUPS` = a plain array of the tab groups, the last
  page is stored in `app.tab` (`TAB_KEY`). Gone: the Studio space (2.6.2 brought
  SPACES, App.space and App.setSpace back for Gear, with new store keys; 3.0
  took them out again: one flat page set, as this bullet says), the
  `space` event, #space-btn, #wipe, <html data-space>,
  #cx-rec, the pages 'arrange' / 'tracks' / 'song' / 'ideas', js/studio.js,
  js/arrange.js. SPACE_LABELS keeps its name (page labels).
- MOVED + resolvePage(name) (js/app.js; the first step of App.switchTo and of
  the boot start tab): an id that is not a page of this app (an old link, a
  stored tab) goes to `MOVED[id].to`, else HOME, and `MOVED[id].say` is shown
  with App.toast — never a blank panel, never saved as the last tab. A page
  that leaves the app gets its MOVED row in the same commit (the four Studio
  ids are in).
- A PAGE IS THREE THINGS changed in ONE commit: its id in PAGES (+ GROUPS),
  its `<section class="panel" id="panel-…">` and its `<script>` tag in
  index.html (boot writes `Module "<id>" failed to load` into a panel that
  has no module). A deleted file leaves sw.js ASSETS in the same commit:
  install is cache.addAll, one missing file fails the whole install.
- SOUND LIBRARY: window.DAW is only js/daw/synth.js (createSynth,
  defaultSynth, SYNTH_PRESETS, guardPitched) + js/daw/engine.js (DRUM_LANES,
  createDrums), for Piano, Jam, the Woodshed, the guided performance player
  and Pads. No DAW.engine, sampler, FX, WAV export, loop or song mode.
  (The Beat Pad tab of Gear has a sampler and a loop recorder of its own in
  js/beatpad-engine.js, with its own database 'soundlab-beatpad'. It is not
  window.DAW and not the Studio coming back: it reads and writes none of the
  Studio's data.)
- PADS IS PLAY-ONLY until Phase C rebuilds it as rhythm practice: eight pads
  by touch, Z X C V / A S D F and MIDI, both MIDI maps, Remap, key lights. No
  Record, Play loop, Click, Clear or drum-track picker (see js/pads.js above).
  The Woodshed lost "+ From Studio track" and the run-into-Ideas capture;
  `Woodshed.importTrack` stays (tests/remote-shed.test.js).
- #cx-met drives ONLY the metronome (`met:toggle`); transport owners are met,
  jam, keys, quiz, chart.
- REMOVED-FEATURE DATA IS NEVER WRITTEN OR DELETED (the live app shares the
  origin and still uses it until the trim goes live): st.*, ideas.list,
  song.name, sd.*, plugins.list,
  app.space, app.tabStudio, app.click, pads.track have no reader and no
  writer; the IndexedDB 'guitarlab-daw' is never opened. Settings › Backup
  import skips those keys (`DEAD` in js/settings.js), writes string values
  only and says how many it skipped; the export is unchanged.
- NO PLUG-IN API: js/plugins.js, plugins/, PLUGINS.md and the Settings card
  are gone, nothing runs stored code. `App.addPage(id, label, sp, mod)` stays
  as an INTERNAL test hook (tests/remote.test.js; `sp` is ignored).
- sw.js: the fetch handler looks ONLY in its own cache (`caches.open(CACHE)`
  then `match(req, {ignoreSearch: true})`), never the global `caches.match`:
  another cache on the same origin can hold older copies of the same URLs
  (read from the code, not measured). `CACHE` numbers only have to rise: a
  change takes the next one after whatever `v2` holds when it is merged.
- Suites added to the one list in tests/run.sh: `trim` (browser: what is gone
  stays gone, stored Studio data is byte-identical after a visit to every
  page, a stale stored space/tab boots to Exercises and App.switchTo('arrange')
  lands there with the toast, the kept sounds play, the Backup skip) and
  `assets` (pure Node: index.html scripts + stylesheets <-> disk <-> sw.js
  ASSETS).
- NEVER DELETE BY PREFIX: `st-` classes are also the "Connect your synth"
  box's and Live sets' (js/connect.js, js/synthlive.js); "Studio" in Jam is a drum kit id
  (jam2.kit = 'studio'); `addPage` in js/synthdeck.js is the Deck's own.

A2a (2.5.1: the Trainer page removed; the first of A2's three folds, each one
its own yes from the owner):

- WHY IT IS NOT THE NOVEMBER FOLD: the November plan moved three Trainer cards
  into a "Free practice" section on Plan. Since then the practice session card
  (js/practicesession.js, 2.3.0) times practice and logs it, and its Friday
  guitar block "One-minute changes" already opened Chords. So the tool with no
  twin moved to the page that block opens, and the owner kept one more: the
  random prompts (asked "remove the Trainer?", he answered "yes, but keep the
  random prompts"). They are ONE card on Plan, not a section.
- GONE: page 'trainer', js/trainer.js, its panel, pill, help tour and the ids
  tr-sess-*, tr-pr-*, tr-ear-*, tr-cc-*. Train = Woodshed | Voice | Tuner.
  `MOVED.trainer` sends an old link to Chords and says where things went (a
  MOVED row may carry `ms`, the toast time); goGroup says it once when a tab
  group remembered a member that left.
- KEPT ON CHORDS: card 3 (see js/chords.js above). A practice-session block
  may name `at` (a selector): launch() scrolls that part of the page into view
  instead of the top (the Friday block uses '#ch-cc-card').
- KEPT ON PLAN: the random prompts, card 2 (see js/practiceplan.js above), the
  same four buttons and the same six challenges. The 15 open chords are ONE
  list now, Theory.OPEN_CHORDS (the Chords card and the "Switch between"
  challenge read it). The Plan tour (js/help.js) names the card.
- DATA: tr.ccA, tr.ccB and tr.best.* are read and written by the Chords card
  (old best scores carry over). tr.sessions, tr.earBest and tr.earHarm have no
  reader and no writer and are in the Backup skip (`DEAD`); nothing is deleted.
- The Chords page has an onRemote now (only the run: NEXT = +1, STOP = Reset)
  and no remoteKey: the page listens to the keys, so the lowest key is never
  reserved there (on the Trainer a double-tap could count a change).
- Suites: `chordchanges` and `prompts` (new, in tests/run.sh), `trim` (A2a
  checks), `remote-runners` (the pedal on the chord-changes card), `nav`.

A2b (2.5.2: the Synth page under Keys removed; the second of A2's folds):

- WHAT IT WAS: page 'synth', registered by js/piano.js (v0.68.0). It BORROWED
  the Keys page's DOM (children re-parented on show and hide), hid the scale
  lessons card and forced pn.voice to the last synth preset, and left it
  there, so Piano sounded like the synth afterwards too. One keyboard, two
  buttons.
- GONE: the page id, #panel-synth, the Synth button under Keys (Keys was Piano |
  Charts | Pads | LUMI then), the re-parenting and '#panel-synth #pn-lessons'.
  `MOVED.synth` sends an old link to Piano and says where the sound is picked.
  The Synth TAB (group gsynth: deck, liveset, midihub) is another thing and is
  not touched. (3.0: those pages are pills of the Gear section, ggear.)
- ONE SOUND SETTING: #pn-voice on Piano, labelled "Keyboard sound" (it was
  "Voice"; not just "Sound": the runner strip on the same card has a Sound
  checkbox, #pn-sound, the November plan missed that):
  Grand piano + DAW.SYNTH_PRESETS. applyVoice(id) in js/piano.js is the one
  setter (pn.voice; pn.synthPreset = the last synth sound). Other modules call
  App.keys.setVoice(id) (false for an id that is no sound) and read
  App.keys.voice(). Never add a second sound picker or a page that forces one.
- LEARN: the Synth instrument's "Synth keyboard" entry (js/learn-instruments.js,
  entry.voice 'synth') opens Piano with pn.synthPreset (Soft keys when there
  is none, or when that sound left the app) and, like "Keys scale lessons",
  emits 'learn:lesson' first, so a scale lesson started there is credited to
  Synth. The Learn CATEGORY 'synth' (IDS, credit, progress, plan) is not the
  page: it stays as it is.
- WHAT THE OWNER SEES BESIDES THE BUTTON: with a synth sound the scale lessons
  card is on the page (the Synth page hid it), so the lessons, their lowest-key
  double-tap and the remote's NEXT work there as on Piano; the Piano help tour
  has a Keyboard sound step.
- DATA: pn.voice and pn.synthPreset are read and written as before; nothing is
  deleted. A stored last page or Keys member 'synth' lands on Piano.
- Suites: `trim` (A2b checks), `nav`, `smoke`, `context-global`; `remote-keys`
  lost its Synth page block with the page.

A2c (2.5.3: the LUMI practice page under Keys removed; the third of A2's folds):

- WHAT IT WAS: page 'lumipractice' (js/lumi-practice.js, recovered in October
  from b8ccb55), "follow the lit target" for single notes and major / minor
  triads inside the app key. It opened in "Simulated - no device I/O" (on-screen
  answer pads); a real keyboard needed its Hardware mode with the page's own
  pickers for answer input, display output and sound output, a Test and an Arm
  step, and for the synth sound route (js/practice-router.js) a manual Local
  Control OFF. It lit the LUMI through its own lease on the output, not through
  the keybed engine every other page uses. It stored nothing of its own, BUT its
  "LUMI display OUTPUT" select was the one caller of App.midi.setDisplayOutput:
  it wrote the SHARED display output (lights.outputId) that every page's key
  lights use, and its "None" saved '' = no key lights on any page, with that
  select as the only way back.
- THE OWNER'S NOVEMBER DECISION (2.0 concept, 2026-11-09): "Merge it - one
  lighting engine everywhere; the pill goes." The November plan's collapsed
  section on Piano (D15) was not built: Exercises already has both drills on
  the shared engine. js/quiz.js syncLumi() hands lumiTargets(q) to
  App.midi.guide while a question is open - "Find the note on the keys"
  (GEN.keyFind) lights the key, "Play the chord, any inversion" (GEN.chord,
  task 'play') lights every key of the chord - and App.midi.reveal shows the
  answer after. The Keys scale lessons light now / next as before.
- GONE: the page id, #panel-lumipractice, the LUMI button under Keys (Keys =
  Piano | Charts | Pads), the three files, App.practiceRouter and the
  'practice:route' event, window.SLLumiPractice, the Hub's "pause Thru while
  the practice route runs" check, "LUMI practice" in the Settings hands-free
  list. `MOVED.lumipractice` sends an old link to Piano and says where the
  drills are.
- WHAT IS LOST (named on the owner's card): the wait-until-correct flow with no score
  (Exercises grades each answer), targets limited to the app key and graded in
  the exact octave (Exercises takes any octave and any inversion), and the
  "play the MODX while the LUMI shows the target, sound through the app" route
  (the Hub's Thru with Scale Lock is the app's one way to pass notes on).
- THE DISPLAY OUTPUT WITHOUT THE PAGE (js/midi.js): lights.outputId is set only
  by LUMI Display ON (it pins the LUMI that is the selected output) and is
  followed by port name after that. A stored '' reads as not set
  (pinnedDisplayId(); the value is never rewritten just for that, the live app
  still reads it its way): the lights follow the output picked in Settings ›
  MIDI keyboard › Key lights, and LUMI Display is the one on/off. The "no LUMI
  set up" reason shown under the LUMI Display switch names that Settings place
  (it named Keys > LUMI). Known limit: with two LUMIs connected at once nothing
  in the app chooses between them any more.
- NOT TOUCHED: the LUMI Display and Scale Lock switches in the key menu, the
  rest of the keybed engine, the painter (js/lumi-blocks.js), Follow Spotify,
  the Keys lessons' Song key tab.
- TAKEN OUT AFTER THE CUT (the dead-code pass of December 2026, no version
  bump, nothing an owner can see): in js/midi.js App.midi.subscribeInput,
  sendToOutput, explicitPortsSupported, leaseKeybedOutput (the lease, its
  frames, painter.frame) and setDisplayOutput; App.remote.owns. ONE way to
  light keys is left: the keybed engine (guide / reveal / chord / claim + light).
  ONE way to reach a chosen port: App.midi.sendTo(id, bytes) and
  bindMusicalOutput(id). Suites give the app its stand-in LUMI the way a person
  does: the LUMI is the selected output and LUMI Display ON pins it
  (setDisplayEnabled). Still in place without an app user:
  App.nowPlaying.following().
- DOCS: docs/LUMI-PRACTICE.md and docs/PRACTICE-ROUTER.md went with the files.
- Suites: `lumi-practice` and `practice-router` are deleted with their files
  (82 suites in tests/run.sh then; 128 since 3.6); `trim` (A2c checks, incl. the two Exercises
  levels handing their keys to App.midi.guide); `display-master` drives a
  shared-engine lesson target instead of the page and covers the saved empty
  display output and the reason text; `remote-plan` is the
  Practice plan only; `songlessons` lost its LUMI practice step; `nav`,
  `context-global`.

## Cross-module conventions

- FLOW PASS (v2, tests/flow.test.js): the clef #ctx-btn is the KEY CHIP - it
  shows the key + tempo (Theory.keyShort, #ctx-key / #ctx-tempo) on every page
  and opens the context bar. A page's key title is a DOOR to the same picker:
  give it `data-keylink` + class key-link (app.js delegates the click to
  setCtx(true)); never add a per-page key select. The bar's #cx-go row ("Use
  <key> on" Neck/Keys/Chords/Jam band/Circle/Voice) switches page, same key.
  Theory.parentScale(id) is the ONE rule for pages that need chords from a 5/6
  note scale (minor third -> aeolian, else major): Chords and Jam use it.
  Chords plays at met.bpm ('tempo' source 'ch'; ch.bpm is retired); boot seeds
  met.bpm 120 so every page starts on one tempo. Not changed: a Keys scale
  lesson still moves the app key to the lesson's key and leaves it there -
  except while Follow Spotify follows a song (2.3.2): then the app goes back to
  the song's key after it.

- FULL SCREEN + ONE METRONOME (2.3, tests/fullscreen.test.js): the Neck's
  (#fb-max) and the Keys' (#pn-max, new) full-screen views call
  App.fullDock.enter(host)/exit(host) (app.js): a key chip (#fs-key: key +
  tempo, opens THE clef dropdown, which is MOVED into the host while full
  screen lasts) and THE metronome button (#fs-met, met:toggle). Never build a
  second key or tempo picker for a full-screen view. A practice runner's
  Click is the app metronome: metronome.js App.metronome {running, start(at),
  stop, nearestBeat(t), link(o), sync(at, beat)}; sync puts the running click's
  beat number `beat` at audio time `at` (the Beat Pad's count-in and click stay
  on its own beat clock); link() gives begin/lock/own/end/toggle -
  Play starts the click on the first note (or joins a running one), notes on
  a beat snap to its grid, Pause stops a click Play started, and the click
  switched on/off anywhere during a run ticks/unticks Click. The runner's own
  tick only sounds when the click cannot start (Jam owns the beat).

- ONE KEYBOARD, ONE SOUND PICKER (2.5.2; it was BACK TO BASICS v0.68.0, a
  'synth' page that borrowed the Keys page's DOM): the synth sounds are the
  Keyboard sound picker on Piano (#pn-voice, App.keys.setVoice). See "The
  trim", A2b.
- SECTION TAB BAR (v0.70.0; app.js GROUPS + populateNav): the main nav is a
  tab bar of GROUPS (icon + label), not a drop-down. 3.0: SIX SECTIONS, ONE
  APP, NO SPACES: Practice (quiz=Exercises HOME/practiceplan/shed/theory),
  Guitar (fretboard/chords/tab/notation/tuner), Keys (piano/chart/pads), Voice
  (vocal), Songs (songs/jam), Gear (modxwave/liveset/helix/beatpad/midihub). No
  Gear button: .tabbar-gear and .tabbar-sep are gone. The open section = bright
  words + an amber line under them; the open page in the pill strip = a filled
  chip in plain ink. What follows is the history up to 2.8. PRACTICE space: Learn
  (quiz=Exercises HOME/chords/theory/practiceplan), Guitar (fretboard/tab/
  notation; 2.6.2: Helix went to Gear), Keys (piano/chart/pads; 2.5.2: the
  Synth page left it, 2.5.3: the LUMI practice page), Play (songs/jam), Train
  (shed/vocal/tuner; 1.3: the Practice tab became Train; 2.5.1: the Trainer
  page left it). GEAR space (2.6.2; its own app since 2.7.3): SYNTH (1.3:
  deck/liveset/midihub), Helix (helix), Beat Pad (beatpad). Each app shows
  only its own tabs (2.7.3). 2.8.0: soundLAB's tab bar ends with the Gear
  button (.tabbar-gear, after .tabbar-sep): it opens the Gear panel and is
  NOT a .tabbar-btn (see 2.8.0 at the top).
  Rendered twice: #tabbar inside the top bar (> 900px) and #tabbar-m fixed
  along the bottom (<= 900px) — #tabbar-m sits OUTSIDE <header> because the
  header's backdrop-filter / auto-hide transform would trap a fixed child.
  Tapping the open tab scrolls to top. Members show as the pill strip
  (#subnav, .subtab); single-page groups hide it; each group remembers its
  last member (app.gtab.<gid>). NAVIGATION ONLY — page ids unchanged, so
  App.switchTo(pageId) and every bus cross-link still work.
  App.addPage(id, label, sp, mod) = an INTERNAL test hook (tests/remote.test.js
  builds its test page with it; `sp` is ignored): the page gets its own
  gpl-<id> group (icon 'plus') in the Practice space.
- HELP LEVEL (v0.74.0; app.js App.help {NAMES, level, set}, store
  help.level, falls back to v0.73 pn.assist; 'help:level' event): the one
  practice difficulty — Keys page colors/labels/rings, scale lessons,
  Exercises answer lights, the keybed. Set on the Keys page or in Lights &
  help; never add a per-page copy.
- OVERLAY SHEETS (v0.70.0; app.js SHEETS/openSheet/closeSheet; v0.74.0 adds
  'lights' = Lights & help; 3.0 adds 'rig' = My gear, js/rig.js, behind the
  cable button #rig-btn): the METRONOME
  is not a page — #met-btn (top-right corner) opens #sheet-metronome OVER the
  current page (App.active unchanged, so runners keep going); X, backdrop,
  Esc or the icon close it; Tab is trapped inside; the click keeps running
  after closing and #met-btn shows .on / pulses .tick. App.switchTo
  ('metronome') opens the sheet; switching to any page closes it; keys go to
  the sheet's module while open (App.sheet). PANEL_ORDER appends
  ['metronome', 'settings'] so both still init. Bottom sheet on phones.
- QUIET CHROME (v0.69.1): the whole .topbar (nav + context bar + pill strip)
  auto-hides while the window scrolls DOWN and returns on any scroll up / at
  the top (app.js wireAutoHideBar; .bar-hidden; App.showBar() forces it back
  — help tours call it). There is no NO_CTX list any more (1.0): the context
  bar belongs to every page, Exercises and Settings included (paintChrome only
  clears the old html.noctx class). Show a control only when it does something
  (e.g. Keys: +Bass/Strum only with Triads/7ths, arp rate/dir/oct/Hold only
  with Arp on — paintPerf toggles `hidden`, scoped `#pn-perf [hidden]`).
- BACK (v0.72.0; app.js wireBack/backStep): Android Back (MainActivity
  goBack) and browser Back walk back through the app: help tour, sheet,
  settings, module.onBack() (return true when handled — quiz: run -> path,
  node card, tab), the page stack (cleared on reaching the home page),
  the home page (HOME). One {sl:'top'} history guard is re-pushed after each
  handled Back; at the very start it stays down, #back-hint says the next
  Back leaves, and any pointerdown re-arms it. Pages with sub-views should
  implement onBack.
- Context bar (index.html #ctxbar, wired in app.js): the single home for key/
  scale/mode/BPM/time signature. Since v0.78.0 it is a DROPDOWN behind the
  treble-clef header button #ctx-btn (Tabler icon, beside lights + metronome;
  3.0: it is the FIRST of the top-bar tools, in this order: key chip, My gear,
  metronome, Lights & help, page help, Settings):
  html.ctx-open shows it; a tap outside, the clef again, Esc, Back, a page
  switch or the bar auto-hiding tuck it away (app.js setCtx/closeCtx,
  App.ctx(on)); the button's title/aria-label names the key + BPM; the clef
  is on every page and only disabled while a sheet, a help tour or a modal
  dialog is open (contextBlocked / syncContextAvailability). Its
  two toggles (v0.82.0): LED SCALE (#cx-led -> App.midi.setLedMode; midi.js
  ledMode() lights.led 'auto' = lights.on + Help level, 'scale' = the keybed
  always shows the selected scale (Display aid off, guides white on top),
  'off' = dark incl. a LUMI (night mode, no lumiNative); the Lights & help
  sheet's On/Off resets to 'auto') and SCALE LOCK (#cx-lock -> App.scaleLock
  {on, active, set, allows(midi), contains(midi)}, store scale.lock,
  'scale:lock' event): GLOBAL since 1.0 — no page pauses it (there is no
  LOCK_FREE list; active === on). Out-of-scale note-ONs never sound: midi.js
  dispatch marks them blocked + mute:true (midi:note still fires, so graders
  and visuals see the raw note); musical MIDI output, the Hub's thru, the Keys
  page touch/QWERTY, fretboard taps, Jam and the synth voices
  (DAW.guardPitched) drop them (note-offs always pass); the Hub checks it
  AFTER its rules; drums, clicks and recorded/live audio are outside it; a
  key or scale change while it is on, or switching it, emits 'scale:boundary'
  (sounding voices stop); html.scale-locked dims the unplayable on-screen
  keys. The bar reads the
  shared stores (fb.root/fb.scale/fb.mode, met.bpm, met.sig) and pushes changes
  over the bus; pages must NOT grow their own duplicate selects for these.
  Also hosts #cx-met (the metronome's start/stop).
- Settings is an OVERLAY page outside PAGES: opened by #settings-btn (gear,
  header, on every page), toggles back to the previous tab, never in the
  nav. App-level prefs live there: theme, accent (App.setAccent —
  inline --accent vars, amber default), master volume (App.setVolume — a
  master GainNode shadows ctx.destination so every module obeys), keep-awake
  (app.keepAwake gates App.wake).
- LATENCY RULES (v0.69.0): the master chain is masterGain -> 0.5 pre-gain ->
  WaveShaper soft clipper (oversample 'none' = zero delay) -> speakers; do NOT
  put a DynamicsCompressor on the master path (fixed ~6ms lookahead). Sample
  lead-in/peak analysis (App.sampleLead/sampleNorm) runs at DECODE time, never
  on the first hit. wireAudioWarmup starts the device on the first pointer/key
  gesture and shows #snd-hint if MIDI plays into a locked context. Bus
  listeners that make SOUND register with App.on(evt, fn, true) — the third
  arg puts them first, ahead of visual listeners. App.keys.play(midi, when,
  dur, gain) = the Keys page's sampled piano for other modules (quiz).
- onRemote(action, info) + remoteKey (2.0 beta / v2, js/remote.js): a page with
  something to start / advance / retry / stop implements onRemote ('next' |
  'back' | 'stop'; info.via cc|pc|note|key|dbltap|test) and returns false
  (nothing here), true or a short HUD label; it must act exactly like the
  on-screen button and never prompt, change ports, or arm hardware.
  remoteKey (true / fn) only where losing the lowest key costs nothing.
- App.toast(msg, ms?) (2.0 beta / v2, with the remote; main 1.3.1-1.4.1 only
  call it behind if (App.toast)): the ONE app-wide status toast (#app-toast,
  role=status) for a tap that did nothing visible elsewhere — use it instead of
  a toast element inside a page that may be hidden (the Hub's #mh-toast only
  shows on the Hub page; the Synth Deck routes its refusals here off it).
- New bus events: `note:input` {on, midi, vel, src, dur?} — user played a note
  on an on-screen instrument (piano QWERTY/touch emit it; the Keys lessons,
  the Woodshed and the fretboard listen alongside midi:note).
- TRANSPORT EXCLUSIVITY (v0.65.0): `transport:claim` {owner: 'met'|'jam'|
  'keys'|'quiz'|'chart'|'songs-tutor'|'beatpad'} — every transport emits it before starting and stops
  itself on any foreign claim (each listener compares only its own owner
  name); #cx-met drives the metronome (`met:toggle`) and pulses on met:beat.
  Jam is 4/4-hardcoded (noted in Settings).
- Event bus: `App.on/emit`. New: `sig` {sig, source} (time signature changed —
  metronome and the bar mirror each other), `met:toggle` (request start/stop
  from anywhere), `met:state` {running}, `met:beat` {beat} (context-bar
  transport button + pulse). Events: `tempo` {bpm, source} (met.bpm is the ONE
  shared tempo — always guard against echo via `source`), `jam:chord`,
  `jam:stopped`, `fb:practice` {root?, scale?, bpm?} (Chords "Practice it", the Circle, Exercises, a practice block,
  a random prompt on Plan — fretboard applies it, switches tabs, starts the runner), `fb:scale`
  {root, scale} (fretboard scale changed — chords page follows 7-note scales),
  `fb:set` {source, root?, scale?, mode?, pattern?, dir?} (Tab page pushes
  linked practice state; fretboard applies without switching tabs). The
  exercise engine (path/sequence math) lives in theory.js as
  Theory.exercisePath / Theory.exerciseSeq / Theory.pickDirs (pick strokes:
  alt | eco | down | up), shared by fretboard and tab.
- Drag interactions are POINTER-EVENT based (no HTML5 dnd): jam
  palette->section + chord reorder (ghost chip, click suppressed after a real
  drag). Synthetic-event friendly: every setPointerCapture is try/caught;
  hit-testing via elementFromPoint.
- Audio schedulers (metronome/practice/jam): 25 ms setInterval + lookahead on
  the AudioContext clock, with a catch-up guard (`if nextT < currentTime →
  jump forward`) so stalls never schedule past-dated (silent) notes. Keep this
  pattern for any new scheduled audio.
- Metronome and Jam keep playing across in-app tab switches; `visibilitychange`
  (app hidden) stops them. Practice runner pauses on tab leave.
- Fretboard is drawn in horizontal-neck coordinates and rotated 90° cw as one
  SVG group (nut at top, low E left). Practice-runner paths dedupe identical
  pitches at string crossings.
- VISUAL SYSTEM (v0.78.0): icons = Lucide (ISC, icons/LUCIDE-LICENSE.txt)
  in app.js ICONS — add new ones from lucide-static, never hand-draw (the
  one exception, the clef, is Tabler: MIT, icons/TABLER-LICENSE.txt).
  Tokens: --accent-soft / --accent-line (tints) and --accent-ink (accent as
  TEXT, deepened in light) — never hardcode rgba(255,171,71,…). The 2.0
  tokens name it the other way round: --sl-accent-text = amber as text,
  --sl-accent-ink = text ON amber (suite tokens). --h-ctl =
  the one toolbar control height; --warn; light theme re-inks the status
  colors. Casing (3.0): PLAIN CASE everywhere - titles (Barlow Condensed, no
  Bebas any more), labels, tabs, buttons, chips; capitals only for a small
  kicker or a badge (the ones left on purpose are listed in 3.0.0 at the top).
  Until 3.0: uppercase for Bebas headings and small field labels (label.field,
  .cx-field, .ctl-label). An element with the `hidden` attribute is never on
  screen (3.0: `[hidden] { display: none !important; }`, suite gear sweeps it).
  details.tips = the quiet disclosure for long page hints. SVG text inside a
  rotated group (vertical neck, portrait keyboard) is counter-rotated.
- Note colors: one bright color per scale degree (DEG_COLORS in fretboard.js);
  user-customizable in the fretboard settings (stored as fb.colors, DEG_DEFAULTS
  restores). Light/dark theme: data-theme attr on <html>, app.theme in storage.

## Dev loop

- Serve: launch config "guitarlab" (`python -m http.server 4573`). No Node on
  this machine; Python 3.12 is on PATH.
- TESTS (tests/, v0.72.0): headless Playwright suites — `tests/run.sh`
  (all) or `tests/run.sh game quiz` — serves the repo on 4573 itself
  (3.0: the online run has THREE MACHINES, SL_PART 1 | 2 | 3 of SL_PARTS=3 =
  every third suite of the list, ~11 min instead of ~30; SL_LIST=1 prints the
  names; suite pages-deploy checks that no suite is left out. A SLOW MACHINE
  IS A CASE: soundLAB asks the synth "who are you?" 500 ms after MIDI is
  there, so the question can fall into any check: 'midi:out' says kind 'ask'
  for it, and to look for such faults run the suites on a copy with that 500
  in js/rig.js set to ~1700)
  (tests/serve.py). Needs Node + playwright + Chromium (cloud: NODE_PATH=
  /opt/node22/lib/node_modules, Chromium at /opt/pw-browsers; env.js reads
  SL_URL / CHROMIUM / AAPT). Suites: fingering (pure Node), lights (a fake
  LUMI via a stubbed requestMIDIAccess), keys, practice,
  game, quiz, nav, smoke, taps, update, midihub (a fake synth port: raw tap,
  rules on Thru / input filter, profiles + SysEx builders, clock), audioin
  (fake media device), btmidi (a fake Android MidiBridge), trim (what left
  the app in 2.5.0 stays gone, older saved data untouched), assets (pure Node:
  index.html scripts <-> disk <-> sw.js ASSETS), bothhands (the Piano hand
  switch's Both), gear (3.0: the one app - six sections, gear.html forwards,
  nothing of the second app left, the "hidden means hidden" sweep), rig (3.0:
  the one wiring on a stand-in copy of the owner's ports), beatpad (the Beat Pad
  page: pads, banks, modes, clock sync, the recorder, what is taken back, the
  LUMI never sent to) and controllerlink (the Steam Controller service against
  a fake helper). Run them
  before every release and add a suite or checks for new features.
  3.0, MIDI STAND-INS: tests/env.js adds an init script to every context: a
  stand-in output NAMED MODX or MONTAGE answers the identity request (only the
  F0 7E 00 form, like the real one: 3.0.1) as a
  MODX8+ on the input of the same name (noIdentity: true on the output = it
  stays silent; window.__rawIdentity = true switches the helper off, suite rig
  does). The question itself is not handed to the stand-in's recorder. A suite
  that reads 'midi:out' or the MIDI page's Monitor awaits App.rig.settled()
  first. env.GEAR_URL is gear.html on purpose: it must forward into the one app.
  A TEST MUST PASS AT ANY TIME OF DAY: the suites run on every pull request
  and again before the beta site is rebuilt, whenever a merge happens. A
  simulated clock starts at a fixed time of day (noon UTC of today), never at
  Date.now(): suite practice stepped eight minutes on from the real time and
  failed the beta deploy of 2026-12-15 at 23:56 UTC (five engaged minutes
  fell on two days).
  `SL_LOG_DIR` keeps concurrent baseline/feature test logs separate. The
  quiz-correction suite covers fresh corrections after a miss and held-note
  identity across input ports and layered channels.
  PC (2026-10-19): Node 24 IS on this machine now; install playwright into a
  scratch folder (`npm i playwright@1.49.1 && npx playwright install chromium`)
  and run suites with NODE_PATH=<that>/node_modules SL_URL=http://127.0.0.1:4573/index.html
  against the preview server (tests/run.sh expects python3 + a free 4573).
- UPDATES WAIT (2.4.2, tests/sw-update.test.js): sw.js never skipWaiting()s by
  itself any more (only on the 'skip-waiting' message from app.js
  applyWebUpdate = the banner's Restart now / Update now, or once when the
  PREFIX+'waits' marker cache is missing = moving off a pre-2.4.2 worker). The
  open app shows "update ready" instead of reloading mid-practice (which looked
  like a crash). Never put skipWaiting back in install or reload on every
  controllerchange. 2.4.3 THE BAR WAITS FOR THE DOWNLOAD: version.json (raw
  main) changes at merge time, minutes before the Pages deploy (or never, when
  it fails), so a bar offered from it alone reloaded the same files in a loop.
  checkForUpdate -> offerWebUpdate: with a service worker it only calls
  reg.update() (retry 3 min, doubling to 60) and the 'ready' bar comes when a
  worker is waiting; 'Update now' (plain reload) only without a worker. Suites
  update + sw-update ("the feed says a newer version, but the site does not
  have it yet").
- The service worker is cache-first: after editing, bump `CACHE` in sw.js and,
  in the preview, unregister SW + clear caches + reload twice — otherwise you
  WILL verify stale files (this has bitten repeatedly).
- Headless preview quirks: page reports hidden → rAF never fires (shim with
  setTimeout when testing animations) and `preview_click` may not deliver
  events — drive the DOM with `preview_eval` + `.click()`.

## Release checklist (separate web and APK channels)

For a web/PWA-only release, update `APP_VERSION`, `version.json.web`/`notes`,
and the service-worker assets/cache, then complete the review and full CI gate.
Keep the APK feed channel, native manifest and binaries unchanged unless a new
wrapper is actually built. The current candidate is web 1.0.0 with the existing
APK channel 0.75.0; candidate metadata is not evidence of publication. See
`docs/RELEASE-1.0.0-CHECKLIST.md` and `docs/CI-DEPLOYMENT.md`.

When rebuilding a native wrapper, also complete the native release checklist:

1. `APP_VERSION` in js/app.js, and the tag by the wordmark in index.html (its first two
   numbers; suite nav compares them)
2. `version.json`: bump `web` + `notes` (drives the web / PWA / Android-app
   update banner). NEVER bump `version` by hand: it is the APK channel = the
   versionName of releases/soundLAB-alpha.apk, and android\build.ps1 sets it
   after a successful build. Running it ahead of the real APK made Android
   users download the same old APK in a loop (fixed v0.70.1; app.js
   checkForUpdate reads `web` for web builds, `version` vs
   GuitarLabHost.shellVersion() inside the Android app).
3. `android/AndroidManifest.xml` versionCode (+1) and versionName
4. `sw.js`: bump the number in `CACHE`; add any new files to ASSETS (and take
   deleted files out)
5. Build APK: `android\build.ps1` (outputs to releases/; sets JAVA_HOME itself;
   toolchain lives in C:\Users\mrein\AndroidBuildTools)

Publish only within current authorization and after the applicable gates pass.
Use normal reviewed commits and ordinary pushes. The Pages workflow requires
the full reusable test job, checks out its exact passing SHA and appends a
deployment commit without rewriting gh-pages history. Artifact publication
below is a separate destination and requires its own authorization.

## claude.ai Artifact (the app, hosted in claude.ai)

URL: https://claude.ai/artifact/R2c52cb7YA8xur86NNqpHs (owner's account; private
until shared from its Share menu). Multi-file: the page plus every js/css/
font/icon/sample file at its real path. Build + publish from any session:

1. `python3 tools/artifact_build.py <scratchpad>/artifact` — stages the page
   (viewer-adapted: no doctype/head/body tags, title "soundLAB", no service
   worker or manifest, `window.SL_ARTIFACT=true` turns off the GitHub update
   checker) and prints the asset list.
2. Artifact tool publish with `url` = the URL above, `file_path` =
   `<staged>/index.html`, `root` = `<staged>`, `files` = ONLY the assets that
   changed (the artifact keeps the rest; samples never need resending).
   A session that didn't create it must `action: "read"` the URL first.

Inside the viewer: mic (tuner, tone-in, Woodshed audio), Web MIDI, file
downloads (backup export), offline/service worker and confirm()
dialogs are refused by the frame — everything else runs. The old single-file build
(`tools/bundle.py`) was removed in the December 2026 streamlining pass.

## Cloud / mobile sessions (claude.ai/code, PC off)

APK NOTE (2026-10-12, v0.70.2; v0.75.0 = the MIDI bridge APK, also built
in the cloud the same way): re-keyed at the owner's request. The app is
now com.mreindl.soundlab, signed with a NEW key (soundlab.keystore,
cert SHA-256 5A:10:EC:B5:D5:CE:F1:42:...:D0:FD:17:1A), built in the cloud
with android/build.sh. Because the app loads the live site, web releases
need NO new APK — only changes to MainActivity/manifest do. To build one,
the session needs the KEY: it lives in the owner's PRIVATE claude.ai artifact
https://claude.ai/artifact/VWL2AAhC1JQe6XXBPnNLKr ("soundLAB Signing Key"),
published file soundlab.keystore.b64 (base64 of the passwordless PKCS12) —
fetch it with the Artifact tool (action read, path soundlab.keystore.b64),
base64 -d into the scratchpad, pass it as KEYSTORE to android/build.sh.
Never copy it into this public repo, never share that artifact. Plus the SDK
pieces: dl.google.com platform-34 + build-tools 34, and r8 8.7.x.

All web work is possible (js/css/html, sw.js, version.json, README), and so
is republishing the claude.ai artifact (see that section). NOT possible:
building/signing the APK (the keystore and Android toolchain exist only on
the owner's PC). For a release from the cloud: do checklist steps 1–4 only, note
in the commit that releases/GuitarLab-alpha.apk is stale until the next PC
session runs android\build.ps1, and open a pull request instead of pushing
to main so the owner can review from their phone.

## Gotchas

- The cloud integration on `codex/soundlab-lumi-consolidation-20261023` is a
  web 1.0.0 release candidate. Publication is conditional on completed features,
  independent review and software gates. A normal review-branch push may run
  hosted CI after the local feature freeze; main/tag/release/deployment wait
  for the agreed gates and reporting of unresolved conditions. No force push,
  hardware, credential, billing or unrelated-repository change is authorized.
  Preserve APK channel/binaries and all source branches. Read the release
  checklist, branch audit, coverage and validation notes under `docs/` before
  extending the shared Scale Lock, instructional MIDI or performance player.

- PowerShell 5.1: no `&&`; embedded double quotes split native args (use
  single quotes in commit messages).
- APK: mic + update checks need the WebView flags already set in
  MainActivity.java; fetch() fails on file:// — use XHR for local assets.
- Same signature = in-place APK update. Losing soundlab.keystore (the
  current key; guitarlab.keystore signed the retired com.mreindl.guitarlab)
  means users must reinstall — keep it safe, never commit it.
