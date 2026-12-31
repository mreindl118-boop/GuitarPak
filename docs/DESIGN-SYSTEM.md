# soundLAB design system — 3.0 "console"

The look since 3.0.0 (2026-12-31). The owner asked for a relaunch "with a new look too so i know
its happened", and for names that are "more legible and simple".

In one line: **a cool graphite ground, tube amber as the one accent, flat surfaces with quiet
hairlines, titles in plain case.** No gradient chrome, no second accent color.

The source of truth is the code: `css/style.css` (the shell and the 1.x pages, tokens `--bg`,
`--card`, ...) and `css/tokens.css` (the `--sl-*` layer every component since 2.0 uses). Since 3.0
both layers hold the same grounds, inks and fonts. `css/tokens.css` loads first.

## What changed from 2.x

| | 2.x "E · Stage" | 3.0 "console" |
|---|---|---|
| Ground | warm near-black `#131114` / `#0f0d10` | cool graphite `#0d1014` |
| Titles | Bebas Neue, capitals only | Barlow Condensed, plain case |
| Labels, tabs, chips | many in capitals | plain case |
| Open section in the tab bar | an outlined amber box | bright words, an amber line under them |
| Open page in the pill strip | amber | a filled chip in plain ink |
| Card title | capitals with an amber dot | 24 px plain case, no dot |
| An element with `hidden` | could stay on screen | is never on screen |
| Accent | tube amber `#ffab47` | the same |

## Principles (chosen 2026-11-09, still the rule)

1. **One thing on screen.** A page shows the next step and a Start button. Everything else is
   behind "Something else" or a sheet. Dashboards of cards were rejected as "too busy and too
   plain".
2. **The instrument is the hero.** Keyboard for keys, neck for guitar or bass, pads for drums, lit
   exactly as the LUMI (or the on-screen neck) will be: degree colors, filled key = play this now.
3. **The key is always there.** The key chip (key and tempo) is the first tool in the top bar on
   every page and opens the one key menu.
4. **Plain words.** Labels say what happens ("only scale notes sound"), not what the setting is
   called. 3.0 added: plain case too.
5. **Four instruments, one kit.** Guitar, bass, keys and drums get the same components.
6. **Amber is for one thing per view**: the action to take, or where you are. Never decoration.
7. **Show a control only when it does something.** Hidden, not greyed.

## Tokens

Both themes; the light theme is a token swap (`:root[data-theme="light"]`).

### Grounds and ink

| Role | `css/style.css` | `css/tokens.css` | Dark | Light |
|---|---|---|---|---|
| Page ground | `--bg` | `--sl-bg` | `#0d1014` | `#f2f4f7` |
| Raised ground (top bar, panels) | `--panel` | `--sl-bg-raised` | `#12161b` | `#eaedf1` |
| Card | `--card` | `--sl-surface` | `#171b22` | `#ffffff` |
| Card on a card, filled control | `--card2` | `--sl-surface-2` | `#20262f` | `#eef1f5` |
| Sunken track (segments, sliders) | `--inset` | | `#0a0c10` | `#e2e6ec` |
| Hairline | `--line` | `--sl-line-strong` | `#252b35` / `#2b323d` | `#d6dbe3` |
| Control border | `--ctl-border` | | `#3a4350` | `#b8c0cb` |
| Text | `--text` | `--sl-ink` | `#eef1f5` | `#1b1f27` |
| Quiet text | `--muted` | `--sl-ink-muted` | `#98a1ae` | `#5d6673` |
| Form label | `--label` | | `#c0c7d2` | `#4c5461` |
| Decoration only | | `--sl-ink-faint` | `#667080` | `#9aa2ad` |

`--sl-line` is a soft hairline (`rgba(255,255,255,.08)` in dark). `--bar-bg` is the ground, a
little see-through, for the top bar and the phone tab bar.

### Accent and status

| Token | Use | Dark | Light |
|---|---|---|---|
| `--accent` / `--sl-accent` | a FILL: the primary button, the line under the open section | `#ffab47` | `#d97e0f` / `#c96f0a` |
| `--accent-ink` / `--sl-accent-text` | amber as TEXT or an icon on a card | `#ffab47` | deepened / `#8a4a00` |
| `--sl-accent-ink` | text ON an amber fill | `#1a1206` | `#1a1206` |
| `--accent-soft`, `--accent-line`, `--accent-glow` | tints mixed from the accent | | |
| `--sl-ok` / `--sl-warn` / `--sl-bad` / `--sl-info` | status | `#6fd58f` `#ffb36b` `#ff7a7a` `#6ea8fe` | `#13612f` `#804a08` `#a12828` `#2f68c8` |

Mind the two names: in `style.css` `--accent-ink` is amber as text; in `tokens.css`
`--sl-accent-ink` is the text on amber and `--sl-accent-text` is amber as text. Never hardcode an
amber `rgba(...)`: Settings › Accent sets `--accent` and the tints follow. `tests/tokens.test.js`
checks the contrast in both themes.

Scale-degree colors `--sl-deg-1` … `--sl-deg-7` and the note colors (`App.colors`) did not change.

### Type

| Token | Face | Use |
|---|---|---|
| `--font-display`, `--font-condensed`, `--sl-font-display`, `--sl-font-cond` | Barlow Condensed 600 / 700 | titles, chord names, big numbers |
| `--font-body`, `--sl-font-body` | Barlow 400 / 500 | everything else |

Sizes: `--sl-text-xs` 12, `sm` 14, `md` 16, `lg` 20, `xl` 26; `--sl-display-sm` 34, `md` 56,
`lg` `clamp(44px, 7.8vw, 100px)`. The fonts are in `fonts/` (`barlow-*.woff2`,
`barlowcond-*.woff2`). Bebas Neue is not loaded any more; its file stays for the 2.0 mockup.

### Space, shape, controls, motion

`--sl-space-1..8` = 4, 8, 12, 16, 24, 32, 48, 72 px. `--sl-gutter` 16 px. Radii `--sl-radius-sm`
8, `md` 12, `lg` 20, `pill`; a card in `style.css` is `--radius` 14 px. `--sl-control-h` 44 px (48
on touch), `--sl-tap-min` 44 px; the top bar's small tools are `--h-ctl` 34 px (38 on touch).
`--sl-dur-fast` 120 ms, `--sl-dur` 200 ms, both 0 under reduced motion.

## Casing

**Plain case everywhere**: titles, labels, tabs, buttons, chips. Write "Live sets", "Find my
gear", "Synth plays through".

Capitals are only for a small kicker above a title or a badge (`--sl-eyebrow-ls` 0.12em). The ones
in the app on purpose: the wordmark, the Follow Spotify state badge, the Beat Pad's four kickers,
the Helix category and route labels, the lesson badge, the practice session's and the plan's
kickers, the Exercises eyebrow and "Start" flag, and the small axis labels of the MODX view.

## The chrome

```
┌─────────────────────────────────────────────────────────────────────────────────────────┐
│ soundLAB 3.0   Practice  Guitar  Keys  Voice  Songs  Gear        [key] ⌁ ♩ ☼ ? ⚙      │
│                ────────                                                                  │
│  Exercises   Plan   Woodshed   Circle                                                    │
└─────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Six sections**: Practice, Guitar, Keys, Voice, Songs, Gear. Icon and word, 15 px / 600,
  quiet until open. The open one has bright words and a 2.5 px amber line under them. On a phone
  the bar is along the bottom and the open section's icon sits on an amber tint.
- **Pill strip** under it: the pages of the open section, 14 px / 600. The open page is a filled
  chip in plain ink. A section with one page shows no strip.
- **Tools**, right, in this order: the key chip, My gear (a cable with a status dot), the
  metronome, Lights & help, help for this page, Settings. They are quiet borderless squares of one
  size. At 640 px and below Lights & help leaves the bar and opens from My gear.
- **My gear's dot**: grey = nothing connected, green = gear found, amber = something needs a look.
  From 1400 px a few words sit beside it ("LUMI plays MODX8+").
- **Sheets** (metronome, Lights & help, My gear) open over the page; a bottom sheet on phones.
  Title 25 px / 600, a help button and a close button in the head.
- The top bar hides while the page scrolls down and comes back on any scroll up.

## Components (as built in `css/style.css`)

| Component | Look |
|---|---|
| Card | `--card` on the ground, 1 px `--line`, radius 14 px, padding 20 / 22 px |
| Card title (`.card h2`) | Barlow Condensed 24 px / 600, plain case, no dot |
| Card sub-title (`.card h3`) | 13.5 px / 600 in `--label` |
| Button (`.btn`) | `--card2`, 1 px `--ctl-border`, radius 11 px, 15 px / 600 |
| Primary button | amber fill, dark text. One per view |
| Segments (`.seg`) | a sunken track; the chosen one is raised, its words in amber |
| Chip (`.chip`) | a pill; on = an amber tint and outline, not only an outline |
| Field label (`label.field`, `.ctl-label`) | 13 px / 500 in `--label`, plain case |
| Long hints | `details.tips`, folded |

New components use only `--sl-*` tokens. `tests/tokens.test.js` (pure Node) checks four things:
the contrast of the token pairs in both themes, that every `var(--sl-…)` in `css/`, `js/` and
`index.html` names a token that exists, that amber text uses `--sl-accent-text`, and that
`css/tokens.css` is the first stylesheet. Icons are Lucide, listed in `ICONS` in `js/app.js`; the
clef is Tabler.

## Hidden means hidden

`[hidden] { display: none !important; }` is in `css/style.css`. Before 3.0 any class with a
display of its own (`.row`, `label.field`, ...) beat the attribute, and parts meant to be folded
away stayed on the page. To hide a thing, set `hidden`. Do not add a class to fight the rule; the
one place that shows a hidden element on purpose says so in its own rule (`js/synthtab.js`, the
Synth page borrowing the MIDI page's Control view). Suite `gear` sweeps every page, sheet and
menu for a hidden element that is still on screen.

## Layout

- Phone first: 16 px gutters, no sideways scroll, the tab bar along the bottom at 900 px and
  below. Six sections fit one row on a phone.
- Tablet and PC: the hero spans the width; type scales with `clamp()`.
- A headline never wraps past two lines; the hero is never cropped.

## Accessibility

- Contrast AA for all text in both themes (the tokens are chosen for it).
- A visible focus ring (`--sl-focus`) on every control; a full keyboard path.
- A label for every control; status by words and icon, not by color alone.
- `prefers-reduced-motion` is respected.

## The dark stage (3.1)

`.sl-stage` (css/tokens.css) is a piece of the app that stays dark in the light theme too, like the instrument it shows:
it sets the dark values of the `--sl-*` tokens for everything inside it. The MODX Wave page is one. `--sl-modx`
(#00d2be) is the MODX's own colour there: the whole sound. A Part has its own colour (`SLModxPaint.PARTS`), and so has
every setting on the wave (`SLModxPaint.TINT`): the same ones as in the MODX Wave program, so that both can stand side by
side.

On a tablet on its side (901 to 1290 px) the section tabs are words without icons, so that the top bar takes one row.
On a phone (up to 640 px) the pages of a section stay on one row too: a longer strip slides sideways, and the open page is
brought into sight.

## The 2.0 reference picture

`docs/design/home-e-stage.png` and its source `docs/design/home-mockup.html` (`?theme=e`;
`?theme=f` is the runner-up) show the 2.0 "E · Stage" home that the principles came from: a warm
ground and Bebas capitals. They are history, not the 3.0 look. To render the mockup again:

```
node -e "const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();
const c=await b.newContext({viewport:{width:1280,height:800},deviceScaleFactor:2});const p=await c.newPage();
await p.goto('file://'+process.cwd()+'/docs/design/home-mockup.html?theme=e');await p.evaluate(()=>document.fonts.ready);
await p.screenshot({path:'docs/design/home-e-stage.png'});await b.close();})()"
```

The Phase B component list of the 2.0 plan (buttons, chips, switch, stepper, key bar, header,
footer line, card, row, sheet, toast, empty states, instrument heroes) still stands; build each
from the tokens above.
