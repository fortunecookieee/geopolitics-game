# DESIGN.md: GeoDominion

The single source of truth for how GeoDominion looks. Phase 8 follows it. If something here cannot be done, or a better idea appears, **propose the change and wait for a "go" before deviating.**

## 1. Direction

**Dark 90s cyber war room** (owner decision 2026-10-27, final: it replaces the "chrome war room", the dark Y2K gloss and the light sky versions). A matrix-style strategy console: near-black, **phosphor-green** interface, orange for attacks and warnings, grey for structure, **scanlines**, glow, wireframe and radar, monospace type, **boxed `>` terminal choices**, segmented bars and a blinking block cursor. Everything is **cut-corner** and **flat with glow only**, and speaks in **terminal-dry** copy.

**The four-colour rule (owner decision 2026-10-27).** The interface uses four colours only: **black** backgrounds with **grey** for structure (borders, secondary text, secondary buttons, the defender's dice, the focus ring and text selection); **green** (phosphor) for the player and everything interactive (links, primary buttons, selected choices, active borders, success); and **orange** for attacks, warnings, the system voice (NPC decisions, system messages) and **the main call to action** (one per screen at most). On the landing page **amber is the page's voice** (owner, 2026-10-27, after the 03 terminal-orange reference in `docs/design/`): the eyebrow, the titles, the step titles, the panel labels and the label tags, with near-white body copy; there is no orange button or panel. **There is no blue anywhere in the interface** (azure survives only as one of the ten owner colours). Two **functional exceptions**: **danger red** (`--danger`) for errors and losses only, and **gold** (`--gold`) for the human player and the winner's row only. There are **no other exceptions**: no amber, no lime, no other accent (owner decision 2026-10-27; a test checks that no amber or lime token exists). On the landing page bright phosphor green is for small accents only (label tags, the cursor, the focus glow, active borders, one highlighted word), about a third of its coloured elements at most, and amber is the landing page's voice (headings, tags and labels, never buttons or panels). A design test enforces all of this.

**One look on every screen.** There is no light zone and no gloss zone: no bubbles, clouds, chrome, glass, sky gradients or glossy buttons anywhere, including landing, sign-in and victory/defeat.

References (in `docs/design/`) are **mood only**: 01 the green HUD console, 02 the cut-corner frame with the segmented progress bar, 03 the orange terminal screens with boxed choices. (04, the Y2K sheet, is no longer a reference.) Do not copy logos, brand names, text or layouts from them.

Three rules above all:
1. One look everywhere. No rounded shapes, no blur or frosted glass, no purple-blue gradients, no generic glass cards, and no gloss except the owner's metal surfaces (9.13): dark graphite with a bevelled edge and a faint sheen.
2. Information first. The board, soldier counts, dice and event log must always be readable.
3. Colour never carries meaning alone (see section 4).

## 2. Colour tokens

Define as CSS variables in `globals.css` and map them into Tailwind v4 `@theme`. Never hard-code hex values in components.

| Token | Value | Use |
|---|---|---|
| `--bg` | `#070707` | page background (neutral black) |
| `--surface-1` | `#0D0E0E` | panels, cards |
| `--surface-2` | `#151716` | raised panels, inputs |
| `--surface-3` | `#1D201F` | hover, selected rows |
| `--text` | `#D6D6D0` | main text: a warm, slightly dim off-white (owner, 2026-10-27; the earlier `#E8EAE9` was too stark). It is the one colour allowed a little warmth: its tint is 6 levels where every other grey is held to 3. 13.8:1 on black, 11.25:1 on the lightest surface, 9.6:1 against the brightest the CSS metal can get (43/255), 5.4:1 against the brightest the campaign card can get (81/255) |
| `--muted` | `#A8ABA9` | secondary text |
| `--faint` | `#777A78` | **non-essential only** (timestamps, hints). Fails AA on surface-2/3, so never for anything needed to play |
| `--grey` | `#C5C8C6` | structure: headings, secondary buttons, the **focus ring**, text selection, the defender's dice |
| `--phosphor` | `#1BAC3D` | the player and everything interactive: primary buttons, links, selected choices, active borders, focus glow of green controls, success |

**The interface green was calmed on 2026-10-27** (owner: the old `#0BD937` was too bright and neon). `#1BAC3D` is the same terminal-green family, deeper and less saturated; it is **13.1 away from the old green**, **10.8 from the nearest owner colour** (olive; the nearest interface colour is the dither green, 15.5), **5.5:1 or better as text on every surface** (6.7:1 on black), and the black `--on-fill` text on a green button (SIGN UP) is **6.8:1**. The neon hover glow is softer to match (about 13px at 28% on hover, 14px at 32% on press and focus, a 16px pulse at 30%; text glows 32% to 42%). **The radar and the dither colours are not touched**: the radar keeps its original bright `#0BD937` (a hex in `RadarScope.tsx`, pinned by a test, no longer the `--phosphor` token), and the dither keeps `--dither-wave`.
| `--orange` | `#C86019` | attacks, warnings, the system voice and the main call to action (a muted amber, owner's value 2026-10-27). **Orange text only on `--bg` and `--surface-1`** (4.9:1 and 4.7:1); on surface-2 and surface-3 it is 4.41:1 and 4.02:1, so there orange is for fills, borders and icons with a label in `--text`. (The nearest orange that passes AA text on all four surfaces would be `#CE6B20`, if ever wanted.) |
| `--gold` | `#F0D947` | **functional exception:** the human player and the winner's row only |
| `--danger` | `#FF5A4D` | **functional exception:** errors and losses only |
| `--line` | `#2D2F2E` | decorative dividers only |
| `--line-strong` | `#696B69` | panel borders (3:1 or better on all four surfaces) |
| `--control-border` | `#7C7F7D` | borders of inputs and buttons (3:1 or better on every surface) |
| `--on-fill` | `#050505` | text on any solid accent fill |
| `--dither-wave` | `#9CAE86` | **a shade of the green family used only for the background dither's waves**: never for text, borders or buttons, and not a new accent colour. It is the owner's olive `#8FB655` nudged toward grey (same lightness, less colour), because `#8FB655` was only 3.4 from the olive owner colour `#98B224`; at `#9CAE86` it is 10.04 from the nearest owner colour, and the colour-rule test includes it |

There are **no ice-blue and no silver tokens** (both removed; `--grey` replaces them). The surfaces and every grey are neutral: at most 3 levels of colour tint (max minus min channel), enforced by a test.

Contrast (computed, worst case across the four surfaces): `--text` 11.25:1, `--muted` 7.1:1, `--grey` 9.7:1, `--phosphor` 5.5:1, `--orange` 4.0:1 (4.9:1 on `--bg`; see its row for where it may carry text), `--danger` 5.3:1 and `--gold` 11.5:1; `--control-border` 4.1:1 and `--line-strong` 3.06:1 (both 3:1 or better); `--on-fill` is 10.7:1 on phosphor, 5.0:1 on orange, 14.3:1 on gold, 6.6:1 on danger and 12.1:1 on grey. `--faint` is 4.6:1 on `--bg`, 4.46:1 on surface-1 and fails AA on surface-2 (4.15) and surface-3 (3.78) (hence non-essential only).

**Glow** (the only depth effect): `filter: drop-shadow(0 0 1px <colour>) drop-shadow(0 0 14px <colour at 35%>)`. Strong glow (24px) only for the active turn and the focus ring. Phosphor text glow (titles only): `text-shadow: 0 0 12px rgb(27 172 61 / 0.32)`.

### Owner colours (ten players)

Each country's owner gets one fixed colour **plus a flag and the owner's initial**, so the board works for colour-blind players. **The human is always gold** (`--gold`).

The set is checked against the interface colours (OKLab distance, 100 = very different; below about 10 looks similar): **at least 10 from each other and from phosphor, orange, danger, text, grey, muted and the control border.** The owner set uses no interface hue: no orange-red, no white, no pure green. The human is gold, so green always means the system or an interactive control and gold always means you.

| Slot | Colour | Name |
|---|---|---|
| 1 (human) | `#F0D947` | gold |
| 2 | `#DF6DF8` | magenta |
| 3 | `#00F9DB` | aqua |
| 4 | `#19AFFE` | azure (the only blue in the app) |
| 5 | `#A39ADF` | lavender |
| 6 | `#F3A3BB` | rose |
| 7 | `#E7B375` | sand |
| 8 | `#98B224` | olive |
| 9 | `#FF33A0` | hot pink |
| 10 | `#AE8C3E` | bronze (nudged from `#B2843E`, which was only 8.5 from the new orange) |

All ten pass 4.5:1 on `--surface-1` (5.7:1 or better). The closest owner pair is **11.4** apart (rose and sand); the closest an owner gets to an interface colour is **10.4** (lavender to `--muted`, sand to `--grey`), then 10.7 (rose to `--grey`). Defined once in `lib/ownerColors.ts`; a test checks there are ten, all distinct, at least 10 apart from each other and from every interface colour, and that slot 1 is `--gold`.

## 3. Typography

Loaded with `next/font/google` (all open-licence). **Check each exists in `next/font/google` before using it; if not, propose a substitute.**

| Role | Font | Use |
|---|---|---|
| Display | **VT323** (owner's pick, 2026-10-27; CRT terminal, one weight, `next/font/google` confirmed) | page titles, logo, big numbers. Short text only, uppercase. VT323 is thin below about 28px, so it is only used at display, h1 and h2 sizes (the scale below is about 1.5x the old one) |
| Data / terminal | **IBM Plex Mono** | soldier counts, dice, event log, labels, empty states |
| Body | **IBM Plex Sans** | paragraphs, forms, commentary |

Type scale (rem; mobile → desktop where it differs):

| Step | Size | Font | Use |
|---|---|---|---|
| `display` | 3.4 → 5.25 | Display | landing and victory title |
| `h1` | 2.6 → 3.4 | Display | page title |
| `h2` | 1.9 → 2.25 | Display | panel title |
| `h3` | 1.0 | Mono, uppercase, letter-spacing 0.08em | section label |
| `body` | 1.0 | Sans | default (never below 16px on inputs) |
| `small` | 0.875 | Sans/Mono | captions, log lines |
| `micro` | 0.75 | Mono | tags, only for non-essential text |
| `num-lg` | 2.0 | Mono, tabular-nums | soldier count on a country card |

Line height: 1.5 for body, 1.15 for display. Always `tabular-nums` on numbers so counts do not jiggle.

## 4. Spacing, shape and layout

- **Spacing scale (px):** 4, 8, 12, 16, 24, 32, 48, 64. Nothing else.
- **Page gutter:** 16px on mobile, 24px tablet, 32px desktop. Max content width 1280px.
- **No border-radius anywhere.** Shape comes from corner cuts:

| Cut | Size | Use |
|---|---|---|
| `cut-sm` | 6px | buttons, inputs, tags |
| `cut-md` | 12px | cards, panels |
| `cut-lg` | 20px | modals, big frames |

Implemented as a CSS utility using `clip-path: polygon(...)` that cuts the **top-right and bottom-left** corners only. A cut-corner element draws its 1px border with a second inset layer (or a pseudo-element), since `clip-path` clips plain borders. Build this once as `.cut-sm/.cut-md/.cut-lg` and reuse it.

- Panels: `--surface-1` fill, 1px `--line-strong` border, `cut-md`, optional small corner ticks in `--phosphor`. Flat, no gradients, no inner bevel.
- Never rely on colour alone: owner = colour + flag + initial; success/error = colour + icon + word.

## 5. Components

### Country card (the main board element)
- Layout: flag (left, 32×22 real flag image, not emoji), country name (h3 Mono, uppercase, truncated with title), soldier count (`num-lg`, right), owner tag (initial + owner colour swatch) under the name.
- Border and glow take the owner's colour. Fill stays `--surface-1`.
- States:

| State | Look |
|---|---|
| default | owner-colour 1px border, no glow |
| hover / focus | glow in owner colour; focus also shows 2px `--grey` outline offset 2px |
| selectable (valid target now) | dashed border; name stays readable |
| selected (attacker) | orange glow, "FROM" tag |
| target (defender) | orange glow, "TARGET" tag |
| eliminated owner / lost this turn | muted fill, strikethrough flag tag "LOST", no glow |
| disabled (cannot act) | 50% opacity, `cursor: not-allowed`, reason in a tooltip and `aria-disabled` |

- A soldier count change animates a short count-up/flash (200ms); with `prefers-reduced-motion` it just changes.
- The whole card is a real `<button>` when interactive. Visitors (not the owner) get a non-interactive `<div>` with no play controls at all.

### Buttons
All `cut-sm`, Mono uppercase, letter-spacing 0.06em, min height 44px (touch target).

| Variant | Fill | Border | Text |
|---|---|---|---|
| Primary | `--phosphor` | none | `--on-fill` |
| Attack | `--orange` | none | `--on-fill` |
| Secondary | transparent | 1px `--control-border` | `--grey` |
| Danger | transparent | 1px `--danger` | `--danger` |
| Ghost | transparent | none | `--phosphor` |

**Neon hover (owner request 2026-10-27).** In the button's own colour (`--glow`):
- **Hover** (mouse): the edge brightens to the full colour, and the glow **spreads** (drop-shadow 0 to 28px over 180ms). Once, at the start, a **quick soft edge flicker** (one dip of at most 15% brightness over 320ms). Then a **gentle pulse** (the outer glow swells 15% and settles, 2.4s cycle) while the pointer stays. Nothing flickers or pulses faster than that, never more than 3 changes a second.
- **Touch screens** have no hover: the same glow appears on **press** (`:active`), spreading the same way and fading out over 250ms after release. No sticky hover glow after a tap (`@media (hover: hover)` guards the hover version).
- **Keyboard focus** (`focus-visible`) gets the glow too, and **always keeps the visible 2px `--grey` outline, offset 2px**; the glow never replaces the ring.
- **Reduced motion:** no spread, flicker or pulse. The bright edge and a static glow appear instantly.
- Text colour never changes on hover (so contrast is untouched); the filled variants keep `--on-fill`.

Other states: active (mouse) = glow stays, 1px translate; disabled = 40% opacity, no glow, `aria-disabled`; loading = label becomes `WORKING…` with a stepping block spinner, button stays the same width and blocks double-clicks.

### Inputs and forms
`--surface-2` fill, 1px `--control-border`, `cut-sm`, labels above in h3 style, errors below in `--danger` with an icon and a plain sentence. Focus = `--grey` border + glow.

### Event feed and commentary
- Feed is a mono log: `[R3·T2] SOUTH AFRICA → NIGERIA`, one line per event, newest at the bottom, auto-scroll that stops if the user scrolls up.
- NPC decisions show their reason in `--muted` under the line, **always visible, even in fast-forward**.
- Commentary is Sans in a `--surface-2` block with an `AI` or `TEMPLATE` tag in `micro` (so it is honest about the source).

### Battle arena, dice, conquest, victory
- Dice: square cut-corner faces, Mono numerals, attacker in orange, defender in grey. Pairs line up by position. The winner of each pair glows, a tie shows `=`. Roll animation 600ms; skipped under reduced motion and in fast-forward.
- Conquest: a one-line banner `COUNTRY CAPTURED`, owner colour flash on the card, 900ms.
- Victory/defeat: full-screen frame with the Dither background (below).

### Empty, loading and error states (terminal-dry)
Mono, `--muted`, a blinking block cursor (static under reduced motion), inside a `cut-md` panel with one action button. Short, flat, no jokes, no apologies.

| Where | Copy | Action |
|---|---|---|
| No games | `NO ACTIVE CAMPAIGNS. START ONE.` | Start a game |
| Game not found | `ERROR 404: CAMPAIGN NOT FOUND.` | Back to games |
| Not your game | `ACCESS DENIED. VIEW ONLY.` | Back |
| Not signed in | `AUTHENTICATION REQUIRED.` | Log in |
| No events yet | `NO EVENTS LOGGED.` | none |
| Commentary missing | `COMMENTARY OFFLINE. LOG CONTINUES.` | none |
| Network failure | `CONNECTION LOST. RETRYING.` | Retry now |
| Server fault | `SYSTEM FAULT. NOTHING WAS CHANGED.` (only if true) | Retry |
| Loading | `LOADING…` with block spinner; skeletons use flat `--surface-2` bars | none |

Errors never show raw messages, tokens or stack traces.

## 6. Motion and backgrounds

- **Heavy WebGL (Dither, Radar and the ReflectiveCard, all React Bits): landing page and victory/defeat screen only.** Never behind the board, forms, sign-in or the log. **At most one heavy animation runs at a time**, by priority: **the radar beats the background**, so while any part of the radar is on screen the background **slows to 15 frames a second and keeps moving** (it does not freeze: on a large screen the radar is in view from the first moment, and a frozen background only moved under the mouse; owner, 2026-10-27), and speeds up again when the radar leaves (`src/components/useCanvasTurn.ts`; on-screen is decided by the browser's enter/leave signal, never by stale area readings). The metal card is not a continuous WebGL animation: its WebGL only draws while the visitor tilts it, and its drifting shine is cheap CSS. Both **pause when the tab/page is hidden or off screen** (Next.js keeps hidden pages alive) and show **one still frame** under `prefers-reduced-motion`. Without WebGL2 they draw nothing and the dark page shows.
- The Dither backdrop props are the owner's own (section 9.7); text on top always sits on a panel so AA never depends on it.
- All other motion: 150–250ms for hovers, 600ms dice, 900ms conquest. Everything respects `prefers-reduced-motion` (animations replaced by instant state changes). Nothing flashes more than 3 times a second.
- **Game sounds (8.12)** are in 9.23. **Sound on the boot screen is a short 8-bit jingle plus an entry tone** (owner decision 2026-10-27, jingle added 2026-10-28): attempted **once per session**, **never looping**, and **always controlled by the SOUND ON/OFF toggle in the header** (saved in localStorage, default ON meaning "if the browser allows"; OFF means sound is never even attempted). Browsers block audio until the visitor has interacted with the page, and Chrome warns in the console if an audio engine is merely created before that, so nothing is created until the browser reports an interaction; a blocked boot stays silent, and the first press or key while the boot screen is open unlocks it (9.11). Web Audio API only (no files, no packages), master gain at most 0.15, every call wrapped so nothing throws or logs. See 9.11.

## 7. Accessibility and mobile

- Text contrast 4.5:1, UI borders and focus rings 3:1.
- Every interactive element is keyboard-reachable with a visible focus ring; targets at least 44px.
- Flags have `alt` text (country name); dice have text values; colour is never the only signal.
- Layout is mobile-first and checked at 360px: the board becomes a single scrolling column of country cards, the event feed becomes a collapsible bottom panel, and action buttons sit in a sticky bar at the bottom. No horizontal page scroll.
- Desktop: board (about 2/3) beside the event feed and commentary (about 1/3).

## 8. Open questions (ask before building, do not guess)

1. If Michroma, IBM Plex Mono or IBM Plex Sans are not available in `next/font/google`, which substitute?
2. Flag source: which licence-safe flag set will be used (and the credit line for the README)?
3. Anything in the Dither or Radar component that cannot honour pause-when-hidden or reduced motion.

## 9. Signature details (final direction, owner 2026-10-27)

What makes the app look like *this* game: a 90s cyber war room. Mood comes from `docs/design/` (01 green HUD, 02 cut-corner frame with segmented bar, 03 orange terminal with boxed choices); no copying of logos, text or layouts. All follow the rules: cut corners, AA contrast, 360px width, reduced motion, pause when hidden. Each is built **once** as a reusable class or component, with a test where it can be tested.

"Pause when hidden" means: a small client hook sets `data-page-hidden` on `<html>` on `visibilitychange`, and every CSS animation uses `animation-play-state: paused` under that attribute.

**Where they go: everywhere it makes sense**, on every screen (there is no zone with different rules). Scanlines, HUD frames, boxed `>` choices, segmented bars and the cursor are the default furniture of the app. Heavy WebGL stays on landing and victory only (section 6).

### 9.1 Scanline overlay (everywhere)
- A `::after` layer on `.hud-panel`, the header and the landing hero (not on inputs, the dice faces or the log text itself).
- `repeating-linear-gradient(to bottom, transparent 0 2px, rgb(27 172 61 / 0.035) 2px 3px)`: 3px pitch, opacity at most 0.04, `pointer-events: none`. No movement. Removed under `prefers-reduced-motion` (off, not static).
- Must not lower any text contrast below AA (checked in the token test with the overlay composited).

### 9.2 HUD frame
- `.hud-panel`: `--surface-1`, 1px `--line-strong`, `cut-md`, four corner ticks (10px, 1px `--phosphor`; the two cut corners get a diagonal tick that follows the cut), and a small **boxed label tag** on the top border (`--bg` fill, 1px `--phosphor` border, `cut-sm`, `micro` Mono uppercase), e.g. `[ 01 ] SITREP`. The tag names the panel for screen readers.
- Optional **status line** at the bottom: Mono `micro`, e.g. `SYS · ONLINE`, always a dot or shape plus a word, never colour alone, and only real state (no fake "online").
- Component: `<HudPanel label status>`.

### 9.3 Glowing display text
- Titles (`display`, `h1`, `h2`) in the display font, uppercase, `--text` with the phosphor text glow, **one word in `--phosphor` or `--orange`** with a stronger glow. Static. Short titles so they fit 360px.

### 9.4 Segmented progress bar
- `<SegmentedBar value max segments={12}>`: a bordered `cut-sm` trough with square segments (gap 2px) filled in `--phosphor` (`--orange` while an attack is in progress), empty ones `--surface-3`. Used for loading (indeterminate: a 3-segment block steps across, fixed half bar under reduced motion) and for round and turn progress. `role="progressbar"` with values and a visible text value (`40%` or `TURN 4/10`), like reference 02.

### 9.5 Boxed terminal choices
- `<TerminalChoice>`: full-width bordered option (`cut-sm`, 1px `--control-border`, `--phosphor` border for the primary choice, `--surface-2` fill), Mono uppercase, leading `>` marker in `--phosphor`, 44px minimum. Hover and focus: neon glow as in section 5 and `>` becomes `█` with no layout shift. Used on the landing, in menus (account menu, difficulty, filters) and wherever the player chooses between a few options, like reference 03.

### 9.6 Blinking block cursor
- `<Cursor>`: a `█` in `--phosphor` after the last terminal line of a panel, on empty, loading and error messages and on the landing tagline. `steps(1)` blink, about 1.06s. **Static and visible under reduced motion**, paused when hidden, `aria-hidden`. At most one blinking cursor on screen at a time.

### 9.7 Heavy WebGL (landing and victory/defeat only)
**Dither background behind the whole landing page** (React Bits Dither, JavaScript + CSS variant; owner, 2026-10-27; it replaced the hero-only background). See 9.8 for the layer itself. Props: the owner's (`ditherMode="bayer"`, `colorNum={4}`, `pixelSize={2}` on desktop and `3` on phones, `waveSpeed={0.05}`, `waveFrequency={3}`, `waveAmplitude={0.3}`, `mouseEffect="erase"` with `mouseRadius={0.3}` for a fine pointer only, `scale={0.75}`), colours `waveColor` = `--dither-wave` and `backgroundColor` = `--bg`. **Vendored edits to `Dither.tsx`** (also in the README): a typed props interface; no `loseContext()` on cleanup; **`maxFps`**, an optional frame-rate cap (frames in between are skipped); **`onFailure`**, a silent signal when there is no WebGL2 context, a shader fails or the context is lost.
**Radar scope** (React Bits Radar, already installed): in a dark `.hud-panel` with the tag `SCAN · 10 NATIONS`; colour `--phosphor`, sweep or pulse mode, `mouseInteraction` on, one contact per nation.
**The radar always shows something (2026-10-27, after it stayed black on iPhone Safari).** When the WebGL radar cannot draw (no WebGL2 context, a shader Safari will not compile or link, a half-float render target the GPU cannot use, or a lost context), the vendor file reports it silently (`onFailure`, added by us; no console output) and the page shows a **static SVG radar** instead: rings, crosshair, ticks and one sweep line in `--line-strong`, `--muted` and `--phosphor`. With motion allowed its sweep turns gently in CSS (6s a turn, transform only, paused off screen and when hidden); under reduced motion it is still, and the WebGL radar is not started at all. A broken half-float target first falls back to 8-bit targets (no bloom) before giving up. The box is square from its width with a minimum height (never zero on a phone), the pixel ratio is capped at 1.5 on phones, and the WebGL2 check runs once per page and releases its throwaway context (iOS allows only a few live contexts).
**Rules:** one animating canvas at a time (the arbiter: the radar beats the background), both pause when hidden or off screen, one still frame under reduced motion, a pixel-ratio cap of 1.5 on phone width, flat fallback without WebGL2. The vendor files never call `loseContext()` on cleanup (it broke React dev mode).

### 9.8 Page background (2026-10-27, replaces the static dither below the hero)
- **One Dither canvas behind the whole landing page** (`BackgroundDither`): `position: fixed`, viewport-sized, below everything (`-z-20`), `aria-hidden`, `pointer-events: none` (the erase effect listens on window). It replaced the hero-only background; the hero keeps its headline, copy, BRIEFING panel and scanlines (its vignette was removed, see below), and the background shows through it.
- **The fade down the page** (`PageFade`): one continuous CSS gradient (`--bg` mixed with transparency) on an absolutely positioned, page-length overlay inside `<main>` that scrolls with the content: clear at the top, about 30% dark one screen down, about 62% three screens down, never solid, so the dither stays visible to the footer. No scroll listeners. **There is no hero vignette and no hero edge**: the old vignette faded to black at the hero's bottom while the page carried on below it, which made a visible seam; one gradient from the top of the page has no seam.
- **Strength:** `--bg-strength` (opacity of the whole layer) is **0.9** (the owner found 0.35 too dark; the earlier hero-only version was full strength). **No text sits directly on the background**: every block on the landing page is an opaque metal surface (9.13) or the metal campaign card, and the header and footer are solid, so no text ever meets the brightest wave pixel. (The semi-transparent dark plates that did this job were removed on 2026-10-27.)
- **Limits:** pixel ratio 1 on phones and 1.5 on desktop; at most 30 frames a second on phones (`maxFps`); it stops when the tab is hidden; while the radar is on screen (the radar has priority) it slows to 15 frames a second instead of stopping, and speeds up when the radar leaves; reduced motion = one still frame, no intro, no mouse effect; no erase effect on touch screens.
- **Never plain:** if WebGL2 cannot be created, a shader fails or the context is lost, the page shows a static CSS dither instead (`bg-dither-fallback`: a 4x4 Bayer SVG tile of 2px pixels in `--dither-wave`, repeated, `image-rendering: pixelated`, at `--bg-strength`). Silent: no console output.
- **Safari-safe:** no mix-blend-mode, no backdrop-filter, no large filters. One WebGL context for the background, released with the canvas.
- **Removed:** the static dither bands below the hero (`PageDither`, `--dither-strength`) and, earlier, the topographic contour background. There is no film-grain layer.

### 9.8b Colour balance, calls to action and the header
- **Amber is the landing page's voice (owner, 2026-10-27; the 03 terminal-orange reference in `docs/design/`: glowing orange text with boxed green choices):** the eyebrow line, the briefing labels, the label tags (they light up on hover, `tag-glow`) and the footer's tag and column headings are `--orange` (`#C86019`, kept as chosen; 4.6:1 or better on every plate). **The eyebrow and labels are amber; the titles (hero, campaign, section, step titles) and all body copy are the warm off-white `--text`, with `WORLD.` and `WORKS` in green.** **Orange text only goes on `--bg` or `--surface-1` (and on black label chips), never on the metal and never directly on the background.** On the landing page the eyebrow and the briefing labels are amber on black chips (9.13); the footer is plain black, so its amber headings sit directly on it (4.9:1). **Bright green is for the interactive things and small accents:** the boxed `> HOW IT WORKS` choice, buttons, links, the cursor, the radar, the focus glow, and the one highlighted word in each title. A test keeps bright green to about a third of the landing page's coloured elements (it is 29% of green and orange together now). No orange button and no orange panel.
- **One call to action.** The header has Log in and Sign up, so the hero keeps only `> HOW IT WORKS` (it scrolls to that section). The metal campaign card (9.9) has **no button for a visitor** (owner, 2026-10-27: the orange START A CAMPAIGN button was removed); visitors sign up from the header's SIGN UP. For a signed-in user it shows the one orange call to action, **"> START A CAMPAIGN"**, a link to `/new-game` (task 8.3).
- **The header (owner, 2026-10-27), on every page:** sticky at the top, black bar, at least **56px tall on desktop** (one row) and on phones **two rows** (GEODOMINION and SOUND on top, LOG IN and SIGN UP side by side below; one row does not fit at 360px). Text: **14px** mono, uppercase, 0.08em letter-spacing, normal weight, **warm off-white** (`--text`, 13.8:1 on the bar). Every link and button has a **44x44px** click area, with **16px** between items. **GEODOMINION** (24px, the display font) on the left is the link home ("GeoDominion, home"); on the landing page it scrolls to the top. On the right: **SOUND: ON / SOUND: OFF** (a text button with `aria-pressed`), **LOG IN** (a grey outlined box so it looks clickable) and **SIGN UP** (a green box with black text); or, signed in, the name and LOG OUT at the same size. **There is no HOW IT WORKS link in the header** (removed 2026-10-27; the hero's `> HOW IT WORKS` choice and the footer's link remain). With it gone, the phone MENU panel would have held only SOUND, so it was removed and SOUND sits in the top row; a menu returns when My games and New game exist (8.3, 8.4). Hover and keyboard focus show a **green underline** plus the neon hover, and keep the grey 2px focus ring; the **current page** has the green underline and `aria-current="page"`. The header's height is `--header-h`, used as scroll padding (and `scroll-margin` on the HOW IT WORKS section) so a section scrolled to is not hidden under it.

### 9.9 The campaign card (REMOVED 2026-11-04, see 9.28; landing page only; it replaced the orange block on 2026-10-27)
- **There is no orange block any more.** The "Start a campaign" block **is** a React Bits **ReflectiveCard** (JavaScript + CSS variant), at exactly the place and size the orange block had: the full content-column width, the same spacing above and below, a desktop minimum height equal to the old block; on phones it fills the column and grows only as its content needs.
- **Content:** a boxed tag "MISSION 01 · CAMPAIGN · OPEN" (amber on its own black chip), the title "START A CAMPAIGN", the copy and "10 NATIONS · 1 WINNER", **sitting directly on the metal: no plate, panel or scrim over the card** (owner, 2026-10-27). It has **no button for a visitor** (the orange START A CAMPAIGN button was removed; SIGN UP is in the header); signed in, the orange "> START A CAMPAIGN" link to `/new-game` sits on the right (stacked on phones). Only the warm off-white goes on the card: muted, green and amber text would fail there.
- **Card settings:** dark graphite metal, turned down from the owner's example (2026-10-27): `theme="dark"`, `grayscale` 1 (the default), `tint="#8a8a8a"` (a neutral grey), `metalness={1}`, `roughness={0.3}`, `blurStrength={6}`, **`shine={0.3}` (was 1) and `glare={0.2}` (was 0.5)**, `webcam={false}`, no video, so the camera is never requested. **Worst-case brightness, from the shader's own constants** (`ReflectiveCard.tsx`, the dark branch: `dark = 0.005 + tint x (scene x 0.05 + highlight x 0.36)`, with scene at most 0.85, the softbox at most 1.62 and the interior glare at most about 1.43 x glare): the brightest the card surface can get under text is **81/255** (L 0.082), so the warm off-white keeps **5.4:1** (muted would be 3.4, green 2.7, amber 1.9: they never sit there). The old settings (white tint, shine 1, glare 0.5) reach 233/255, which is why the card used to need a dark plate. Tests recompute it. Our other changes: **no rounded corners** (`radius={0}` and the `cut-lg` shape via `.campaign-card`); `width="100%"`, `height="auto"`; **tilt 4 degrees on desktop** (owner agreed) and 12 on phones. **No icon package**: the vendor's two icons became text glyphs and `@hugeicons` is not installed. The vendor file logs nothing and never calls `loseContext()`.
- **Motion:** a **slow shine drifts across it, about 6 seconds a pass** (one faint `--grey` band about a third of the card wide, CSS transform only, under the text), plus the **hover tilt and glare** that follow the mouse and a **short tilt while a finger presses** on a touch screen. The shine pauses when the card is off screen or the tab is hidden; under reduced motion there is no shine, no tilt and no intro, just one still frame. Its WebGL only draws while it is being moved, stops when hidden or off screen, and caps its pixel ratio at 1.5 on phones.

### 9.11 Boot screen and sound (landing page only)
- **What:** on the **first landing-page visit of each session** (`sessionStorage`, with an in-memory fallback so a blocked store means once per page load), a full-screen terminal overlay types `> INITIALISING GEODOMINION`, `> LOADING 10 NATIONS` with a segmented bar filling, and `> LINK ESTABLISHED` with the cursor, then **fades out by itself into the landing page. No click is needed.** The whole thing, typing, a short hold and the fade, is **under 3 seconds**. **Esc** or the visible **Skip** button ends it at once. A click or tap on the screen no longer ends it (2026-10-28): it only unlocks the sound.
- **Sound (2026-10-28):** a retro 8-bit **jingle**, about 2.5 seconds, played once and never looping, from square and triangle oscillators through the existing Web Audio engine, the SOUND toggle and the 0.15 gain cap (`playBootJingle` in `src/lib/sound.ts`): a short rising four-note arpeggio as the screen opens, a soft triangle blip as each line starts to type, a stepped rising chirp, one tick per segment, that follows the loading bar, and then the rising **entry tone** (`playEntryTone`) as the screen ends. On load it tries to play. If the browser blocks audio it stays silent with no error or warning (no audio engine is even created before the browser allows it), and a **one-time unlock** (`armSoundUnlock`) waits for the first pointer press or key press (not Esc) while the boot screen is open; that resumes the audio and plays the jingle from where the boot has got to (only the notes still to come). Skip and Esc end the screen at once, cut whatever is left of the jingle and play the entry tone; nothing plays after the screen has ended. OFF means the audio engine is never created or touched, and the unlock is not even armed. Under reduced motion there is no screen and no jingle (the entry tone alone still follows the toggle).
- **Reduced motion:** no overlay at all (no typing, no bar, no fade); the landing page shows straight away, and the entry tone still follows the toggle.
- **The boot gate (no flash, 2026-10-28):** the overlay is a React component, so on its own it appeared about a second after the page had already painted (the landing page flashed, then the boot screen). A tiny script in the document head (`src/lib/bootGate.ts`, `BOOT_SCRIPT`, wrapped in try/catch, `suppressHydrationWarning` on `<html>` only) runs before the first paint and sets `data-boot="pending"` on `<html>` only on `/`, on the first visit of the session, with motion allowed. While it is set, CSS (`globals.css`) covers the page with `--bg` black and hides the landing content (`visibility: hidden`), so the first paint already looks like the boot screen's background. The boot screen takes over from the same state: it sets `leaving` while it fades (the page shows through) and clears the attribute when it is gone, or at once on a repeat visit, under reduced motion, or if it unmounts. The dither background and the radar stay on their static fallback until it is cleared. **Safety net:** both CSS rules lift themselves after 5 seconds by an animation, so a page whose script partner never mounts is never stuck hidden. The server HTML never contains the attribute or the overlay, so search engines and no-script visitors get the full page.
- **Accessibility and robustness:** while open it is a real modal dialog (`role="dialog"`, `aria-modal`, a screen-reader title), focus goes to Skip, Esc works, and the full-screen overlay covers the page. It changes nothing outside its own markup (no `inert`, no `overflow` on the header, main, footer or body; that once left a page unscrollable and caused a hydration warning), and it only ever runs on the landing page (`/`). It is added **only after the page has loaded** (never in the server HTML), so it cannot hide the page from search engines or block a slow page: the page is already rendered underneath.
- **The toggle:** `localStorage` key `geodominion:sound` ("on" or "off"; no saved value means ON-if-allowed), shown as **SOUND ON/OFF** in the header on every page ("SND" on phones). Turning it on resumes audio and plays one short blip. This is the base for task 8.12.
- **Technology:** Web Audio API only (`src/lib/sound.ts`): no sound files, no packages (React Bits has no sound system). Master gain 0.12, never above 0.15.

### 9.12 Footer (every page, 2026-10-27)
- **Built from our own HUD pieces** (`src/components/footer/SiteFooter.tsx`): no packages, no icon libraries, nothing from third-party footer templates (footer-19 was inspected and declined: violet colours, rounded shapes, a blur-in animation, four npm packages, a fake newsletter form and placeholder social links).
- **Look (changed 2026-10-28, see 9.16):** one **glass panel** (no solid black strip, no full-width line) with comfortable padding, the page background continuing behind and below it; an amber **"[ SYS ] FOOTER"** tag on its top edge, amber column headings straight on the glass (4.6:1 over the brightest dither), cut corners (tags), no border-radius, the monospace font, warm off-white text at 14px, no new colours, no heavy animation (only the blinking cursor, still under reduced motion). Links reuse the header's link style: 44px click areas, neon hover, the grey 2px focus ring.
- **Layout:** four columns on desktop, two on tablets, one on 360px phones (no horizontal scroll), then a bottom bar.
  1. **GEODOMINION**, "TEN NATIONS. ONE WORLD." and "A single-player geopolitics strategy game against nine AI rivals."
  2. **QUICK LINKS:** HOW IT WORKS (`/#how-it-works`), LOG IN, SIGN UP; signed in, "MY ACCOUNT: <name>" (there is no account page yet, so no link to one) and LOG OUT.
  3. **RESOURCES:** only pages that exist are links. RULES, MY GAMES, REPLAY and LEADERBOARD do not exist yet: grey text with a small "SOON" tag, `aria-disabled`, no `href`. Each becomes a link when its page is built (`RESOURCES` in the footer; noted in TASKS.md).
  4. **CONNECT:** "[ LINKEDIN ]" to the owner's LinkedIn profile, opening in a new tab (`target="_blank"`, `rel="noopener noreferrer"`), named "Daneen Fortune on LinkedIn (opens in a new tab)". No GitHub link (the repository is private), no globe, no fake links. Its icon is the in-house pixel "operator badge" (below), never the LinkedIn logo.
- **No tech stack section** (removed by the owner, 2026-10-27, with its "RULES ENFORCED SERVER-SIDE…" line).
- **Bottom bar:** "© <year> GEODOMINION" (the year computed in the browser, since the page is prerendered), "COMMENTARY BY GEMINI (AI-GENERATED)", "FLAGS: FLAG-ICONS (MIT) · EFFECTS: REACT BITS" (both linked to their real sites), BACK TO TOP, the typed signature "> BUILT BY DANEEN FORTUNE · UCT INF4001 · 2026" with the blinking cursor, and a grey **build tag** "BUILD a1b2c3d · 27 OCT 2026": the first 7 characters of Vercel's `VERCEL_GIT_COMMIT_SHA` and the build date, set at build time in `next.config.ts` (only those two values; nothing else from the environment). Without the hash (local development) it says "BUILD LOCAL"; it is never made up.
- **Placement:** in the shared layout (`src/app/layout.tsx`) as a normal block after the page content, so it never covers anything; the page's `contentinfo` landmark. **To turn it off on a screen** (for example the game board), add that screen's path prefix to `FOOTER_HIDDEN_ON` in `SiteFooter.tsx` (e.g. `"/games/"`).
- **Pixel icons are drawn in-house:** small inline SVGs of square pixels on a grid (12x12 for the operator badge), defined from a string array so the pixels can be edited (`src/components/PixelBadgeIcon.tsx`), `shape-rendering="crispEdges"`, drawn in `currentColor` (near-white, green with the neon glow on hover), `aria-hidden="true"` and `focusable="false"` beside a text label. 20px on desktop, 24px on phones. **No icon packages or icon fonts**, and no brand logos.

### 9.13 Metal surfaces (landing page, 2026-10-27)
- **What:** the landing page's blocks have a dark brushed-graphite look that matches the campaign card's metal. **The campaign card** is the real WebGL ReflectiveCard (9.9). **Every other block** is a **CSS-only look-alike**, one shared component and class: `MetalPanel` (`src/components/hud/MetalPanel.tsx`) and HudPanel's opt-in `metal` prop (`metal-panel`, `metal-sheen`, `metal-glare` in `globals.css`). It is used by: the hero text panel, the BRIEFING panel, the section title, the three step cards, and the radar frame. **The footer stays plain black** (owner, 2026-10-27: it briefly had four metal columns, which were removed). HudPanel is **flat by default**: game screens decide later.
- **Surface:** a gradient from `--surface-2` to `--surface-1` plus a fine `repeating-linear-gradient` grain (1.5% white), a polished bevelled edge (a gradient border ring from `--grey` and `--line-strong`, and a 1px inset highlight and shadow), a **slow sheen** drifting across (a 3% white band, a transform, **8 seconds**, offset per panel with `--i`), and a **glare** (5% white) that follows the pointer through `--mx` and `--my` (written on the glare layer by the panel's own `MetalLayers`: a pointermove or press listener on the panel, at most one write per frame, **no loop**: pointermove on a mouse, press on touch). Cut corners, the corner notches, the label tags and the hover glow are kept. No WebGL, no canvas, no `mix-blend-mode`, no `backdrop-filter`, no JavaScript animation loop.
- **Reduced motion:** no sheen, no glare, a still surface. **Pause:** the sheen pauses when its panel is off screen (the panel's own IntersectionObserver sets `data-offscreen` through React state) and when the tab is hidden (the global rule).
- **Hydration safety (2026-10-27):** the panels change their own attributes only after they have hydrated. An earlier global script (`MetalGlare`, mounted in the layout) set `data-offscreen` on server-rendered panels before React had hydrated them, and React reported a hydration mismatch; it was removed. Rule for the whole app: **never change server-rendered markup from code outside the component that rendered it**; a test hydrates real server HTML and fails on any hydration error.
- **Readability (computed, not guessed):** the brightest the CSS metal can get is the base at its lightest (`--surface-2`) with the grain, sheen and glare all at peak and stacked: **43/255** (L 0.025). Against that: warm off-white **9.6:1**, muted **6.0:1**, green **4.7:1**. **Amber text would be 3.4:1, so amber never sits on the metal**: amber labels (the hero eyebrow and the briefing labels) are small **black label chips** (`LabelChip`, amber on black 4.9:1) like the panel tags. Tests recompute all of this from the CSS values and from the shader's constants.
- **WebGL contexts on the landing page: 3 in total** (the Dither background, the radar and the campaign card). The CSS panels add none, and the one-time WebGL check (`hasWebGL2`) uses a throwaway context that is released at once. One heavy animation at a time is unchanged: the radar has priority over the background; the card draws only while moved; the CSS sheens are cheap transforms.

### 9.14 New-game screen (`/new-game`, task 8.3, 2026-10-28)
- **Access:** signed-in only (`useRequireUser`): signed out goes to `/login?next=%2Fnew-game` and comes back. While the session is checked it shows the segmented loading bar.
- **Layout:** the h1 "NEW CAMPAIGN", then metal HUD panels with orange label tags: `[ 01 ] CHOOSE YOUR NATION` (search, continent row, count, list), `[ 02 ] BRIEFING` (preview), `[ 03 ] DIFFICULTY`, then `> START CAMPAIGN` (the orange attack button). Two columns from 1024px, one column on phones. No new colours, packages or WebGL.
- **Country list:** a `listbox` of `option` rows, A to Z, from `GET /api/countries` (public static data; the page cannot import data code, so it asks the API). Each row: flag from `public/flags/<code>.svg` (a 3-letter box if the file fails), name, continent, population, starting soldiers. Rows are at least 44px tall; the list scrolls inside its own box. Keyboard: Tab enters once (one tab stop), arrows move, Home/End jump, Enter or Space chooses.
- **Filters:** a search box (name contains) plus a wrapping row of boxed `>` continent choices (ALL plus the continents really in the data), combined. A terse count under them ("234 NATIONS"). The chosen country always stays in the list, marked OUTSIDE FILTER when the filter would hide it; the count is matches only. The continent row wraps, so the page never scrolls sideways at 360px.
- **Starting soldiers** are never worked out in the screen: they are the `soldierValue` the server sends (`soldierValueFromPopulation`). The nine rivals, the seats and the first player are drawn on the server.
- **Difficulty:** easy, normal (default), hard as boxed choices with one line each. It only changes how well the AI rivals play.
- **Start:** disabled until a nation is chosen. Pressing locks the whole form (also against a second press), shows `> CONNECTING...` with the segmented bar, then goes to `/games/{id}`. Errors are fixed terse red copy in an `aria-live="assertive"` region (signed out, no connection, too many campaigns, unknown nation, server fault); raw server text is never shown, and the form unlocks to try again.
- `/games/[id]` is now the real game board (9.17).

### 9.15 Page layout: the main area grows (2026-10-28)
- The page body is a column at least one screen tall (`min-h-dvh`), and every `<main>` is `flex-1`, so the footer always sits at the bottom and a tall screen never shows a gap under short content.
- **Short pages centre their content** (log in, sign up, the placeholder result page): `CenteredMain` centres the form in the main area from 768px up with at least 32px above and below; on phones it top-aligns with normal padding so the on-screen keyboard never hides the submit button. The landing page does not use it.
- **/new-game:** from 768px the nation list grows with the screen (`clamp(360px, 100dvh - 26rem, 720px)`) and scrolls inside its own box; on phones it is a normal block of at most 60dvh. From 1024px the right column (briefing, difficulty, start) stays at the top while the page scrolls; on phones the start button sits in a bar stuck to the bottom of the screen, with safe-area padding.
- Nothing may be wider than a 360px phone (no `w-screen`, no fixed wide boxes); grid children use `min-w-0`.

### 9.16 Glass panels: the footer and the floating header (2026-10-28; the header is a full-width bar since 2026-11-04, see 9.29)
- **Recipe (`glass` in globals.css):** a translucent `--surface-1` (`--glass-alpha`, 97% ), `backdrop-filter: blur(10px)` with the `-webkit-` prefix and a solid `--surface-1` fallback in `@supports not (backdrop-filter)`, a 1px grey border at 38%, an inner top highlight, a soft shadow.
- **Contrast:** `tests/glass.test.ts` recomputes it against the brightest possible background pixel (a full `--dither-wave` pixel at `--bg-strength` over `--bg`, ignoring the page fade, which only darkens): text 12.8:1, muted 8.1:1, phosphor 6.3:1, **lowest: orange (the footer's headings) 4.6:1**.
- **Header:** a floating, sticky glass box: 12px in from the screen edges on phones, 16px on desktop (and centred, 1280px wide, on very wide screens). **Blur: 4px on phones** (a lighter blur keeps scrolling smooth; the box is already almost opaque) and 10px from 768px up. Same links, account strip, SOUND toggle and focus rules as before. `--header-h` (scroll padding and the sticky offset for the `/new-game` column) is now 140px on phones and 96px from 768px: the box plus the gaps, so `#how-it-works` is not hidden under it.
- **Footer:** a single glass panel inset from the screen edges. The black band is gone: the page fade (`PageFade`) is positioned against `<body>` so it runs under the footer and ends in no line, and the fixed dither continues to the bottom of the page.

### 9.17 Game board, `/games/[id]` (task 8.5, stages 1 to 3, 2026-10-28)
- **The server is the referee.** The board only displays what the server sent (the game view and the events, whose payloads carry the soldier counts after each step) and, in later stages, sends intentions. It never rolls, counts a loss or decides an owner. Playback copies the numbers an event reports into the display (`applyEvent`); when it ends or is skipped, the board shows exactly the server's state. Reduced motion = instant.
- **Layout:** header (round, `SPECTATING` tag when the person is not the owner, whose turn, a ten-segment turn bar in owner colours), then on desktop three columns (COMMAND, the country cards and the PLAYERS strip on the left; the GLOBE, BATTLE and COMMENTARY in the middle; the EVENT FEED on the right; metal panels, orange tags; see 9.27). On phones: one column (theatre, feed, players), with the feed and players as collapsed sections with 44px summaries. No new colours, no blue, no WebGL.
- **Owners are never colour alone:** the owner colour square, the initial and the name ("YOU" for the human, whose card edge is gold). Soldiers always use the shared `soldiersText` helper (1 SOLDIER, 2 SOLDIERS).
- **Loading and following:** one load of the game and the whole event history (no replay of old turns). The owner is found by looking for the game in their own games list; everyone else, and signed-out visitors, spectate (no action buttons). If it is an NPC's turn, the owner's board calls `advance`; the returned events are played back at 1X, 2X or 4X (900ms per event at 1X), SKIP jumps to the end.
- **Bounded loops** (stop when the page closes or the tab is hidden, never two at once): `advance` at most 30 calls per run of NPC turns, stopping on any error, then a RESUME button; commentary is re-read from `GET /events` at most 4 times (delays 1.5, 3, 6, 12 seconds), then `> COMMENTARY UNAVAILABLE` and the board carries on. A 409 stale refusal reloads the state silently with a short line and never retries.
- **Errors** are fixed terse lines (danger red, `aria-live`), never raw server text.
- **Stage 2, the human's actions (owner only, on their own turn, after any playback has ended):** COMMAND offers only what the state allows (it reads the flags the server sent; the server still checks every move). Round 1 has no reinforcement step. From round 2 the allowance must be placed first: Attack and End turn are disabled with `> PLACE N REINFORCEMENTS FIRST`. Attack needs one of my countries with 2 or more soldiers and a country I do not own; transfer needs two countries, and is `LOCKED DURING AN ATTACK`; one attack per turn. Countries are picked on the theatre cards (they become buttons: Tab, Enter; the ones that cannot be chosen are disabled). Soldier counts are − / + steppers with 44px buttons. Every request carries the revision; the buttons are disabled while one is in flight (a second press sends nothing); a 409 stale revision or a 422 refusal reloads the state silently with a fixed line and is never retried.
- **BATTLE:** attacker against defender, the soldiers before > after the last roll, the dice as tiles in the server's pair order with ATK / DEF / TIE, the losses line and a result line. All numbers are read from the events; the board adds nothing up. `> CONTINUE ATTACK` rolls once per click (never a loop); `> STOP ATTACK` ends the turn (it says so). A conquest asks for the extra soldiers to move in (0 to the attacker's soldiers minus 1) and sends `> CONFIRM CONQUEST`.
- **After the human's move:** their own events show at once; the rivals' turns that come back in the same answer are played through the feed (1X / 2X / 4X / SKIP), and the bounded `advance` loop carries on if `moreNpcTurns` is set. When the game ends the result line and the link to the placeholder victory page appear and the commands go.
- **Phone order:** header, whose turn, THEATRE, BATTLE, COMMAND as the compact bottom bar (see the phone board layout below), then the collapsed EVENT FEED and PLAYERS.
- **Stage 3:** (1) COMMENTARY panel (`[ 05 ]`, with an `AI` tag) shows the newest commentary text the server attached to any event, marked AI-WRITTEN or LOG; `> COMMENTARY LOADING...` while the bounded re-reads run, `> COMMENTARY UNAVAILABLE` only when they are over and there is no commentary at all, `> NO COMMENTARY YET.` before any. (2) The first line of COMMAND is always a hint, `> NEXT: ...` (place reinforcements, pick your attacker, pick a target, roll the dice, roll again or stop, choose extra soldiers, transfer or end turn), or `> WAITING FOR RIVALS...`, `> SPECTATING.`, `> GAME OVER.`. (3) BATTLE: the button is `> ROLL DICE`, `> STOP ATTACK` warns that it ends the turn; the panel is labelled LIVE or LAST BATTLE, and on the human's turn with no attack active a rival's old battle is replaced by `> NO ATTACK IN PROGRESS.`; each side reads `BEFORE > AFTER` as `7 SOLDIERS > 6 SOLDIERS` (shared helper); a chosen card has a lighter fill, a coloured edge, a `▶ FROM · SELECTED` / `TARGET` / `TO` / `PLACE HERE` tag and `aria-pressed`. (4) Phone order: theatre, battle, the sticky command bar, then collapsed commentary, feed and players. (5) `/games/[id]/victory` (the placeholder at the time, replaced by 9.19) showed WIN or LOSS, the result line, the final standings from the real state (most countries, then most soldiers) and links to start a new campaign and back to the board. (6) No empty space on tall screens: the page is a flex column, the grid grows and its last row stretches, panels fill their cells and the feed grows with the screen height.
- **Phone board layout (below 1024px; checked at 360, 390 and 430px wide; 2026-10-28):**
  - **Header** on `/games/*`: one row, at most 64px (wordmark, SOUND, and one small account control: LOG IN, or LOG OUT with the name kept for screen readers; SIGN UP returns from 768px). Then "ROUND n" and "> YOUR TURN" as one small mono line, then the turn bar.
  - **Command bar:** `position: fixed` at the bottom, full width, opaque, safe-area padding. Idle it is at most about 150px (never more than 25% of the screen): the `> NEXT:` hint on one line (cut with an ellipsis; the full text is in its `title`), the reasons something is unavailable as ONE short grouped line (for example `> ATTACK / END TURN: PLACE 3 REINFORCEMENTS FIRST`), then `> ATTACK`, `> TRANSFER` and `> END` in one row of three 44px buttons. When an action needs input (a country to pick, reinforcements, soldiers to move, a roll) the same bar grows into a sheet of at most 40dvh that scrolls inside itself; the country cards above it stay visible and tappable; Cancel closes attack and transfer back to the compact bar. ROLL DICE and STOP ATTACK are in COMMAND on every screen size (once; since 9.25 they are no longer in the BATTLE panel).
  - **Nothing is hidden by the bar:** the bar's measured height (a ResizeObserver) is published as `--command-bar-h` on `<html>` while the bar is fixed, and `body` has that much bottom padding, so the last card, the panels and the footer scroll fully above it.
  - **Theatre cards:** a two-column grid, 8px padding, three short lines (flag and nation; owner initial, colour and name; soldiers), at least 44px and about 84px tall (the 96px minimum is for 1024px and up). The selected state keeps its lighter fill, coloured edge and `▶ ... · SELECTED` tag.
  - **Order:** theatre, battle, the bar, then the collapsed commentary, feed and players. No horizontal scroll (grid children `min-w-0`, nothing viewport-wide).
- `/games/[id]/victory` is now the real result screen (9.19). Stages 2 and 3 added the human's actions, the BATTLE and COMMENTARY panels and the phone action bar.

### 9.18 My games, `/games` (task 8.4, 2026-10-28)
- Signed-in only (signed out goes to log in and comes back). The header shows a `MY GAMES` link before the name and LOG OUT; the footer's MY GAMES is a real link; the board has `> MY GAMES` beside `> NEW CAMPAIGN`.
- One metal HUD panel `[ 01 ] CAMPAIGNS`: a status line `N OF 10 CAMPAIGNS IN PROGRESS` (always the whole list, it only updates from a load with no search) and a `> NEW CAMPAIGN` choice; then, once there is at least one game, the search box (answered by the server after a 300ms pause), the ALL / IN PROGRESS / FINISHED boxed choices (applied in the browser, since FINISHED is two statuses) and `SORT: NEWEST FIRST` / `OLDEST FIRST` (answered by the server).
- Each row: flag, nation, `DIFFICULTY · ROUND n · LAST PLAYED`, a boxed status tag (IN PROGRESS phosphor, WON gold edge via `--owner-1`, LOST grey) and a `> RESUME` or `> VIEW RESULT` choice. Rows wrap on phones; nothing scrolls sideways.
- **Abandoned (Phase 10):** an in-progress game with no move for 30 days shows the tag `ABANDONED` (same tag style, no new colour), is left out of the `N OF 10` count and out of the server's 10-game limit, and can still be resumed (a move makes it active again). The server works this out when the list is read; nothing is stored.
- States: loading bar, error with `> RETRY`, empty `> NO CAMPAIGNS YET. START ONE.` (a link to `/new-game`), and `> NO CAMPAIGNS MATCH.` when a search or filter leaves nothing.

### 9.19 Victory and defeat screen, `/games/[id]/victory` (task 8.11, 2026-10-28)
- Reads the public game and its events and decides nothing. A game that is not finished shows `> THIS CAMPAIGN IS NOT FINISHED YET.` and a `> VIEW BOARD` link. Loading bar, a fixed error line with `> RETRY` (server failure) and `> MY GAMES`.
- Headline `WIN` (warm off-white, green glow) or `LOSS` (danger red, which is allowed for losses), the result line, and ONE calm animated element beside it: a WIN has the radar (`RadarScope`, the same component as the landing page, so it pauses off screen, shows the SVG fallback when WebGL2 is missing as on iPhones, and is one still frame under reduced motion); a LOSS shows the same radar as a still SVG frame. Never two animations.
- `[ 01 ] FINAL STANDINGS`: a real `<table>` as a high-score list: `#`, flag + nation (the player's own starting country, from the `game_created` event) with the owner's name and tags underneath, `COUNTRIES` (`OUT` when none), `SOLDIERS`. The winner's row has a gold left edge and a faint gold wash via `var(--owner-1)` and a `WINNER` tag; the human's row has a `YOU` tag, so nothing relies on colour alone.
- `[ 02 ] HOW IT ENDED` (only when the server wrote the end-of-game summary on the `game_over` event). Then `> NEW CAMPAIGN` (primary), `> MY GAMES`, `> VIEW BOARD`.

### 9.20 Statistics panel (bonus feature 1, 2026-10-28)
- `[ 03 ] STATISTICS` (metal HUD panel) under the standings on the victory screen, which is where My games' `> VIEW RESULT` leads. It shows four small figures (ROUNDS PLAYED, BATTLE ROUNDS, YOUR ATTACKS WON / LOST, YOUR DICE LUCK), one segmented bar of your dice pairs won (the text beside it names the 15-in-36 chance), a BY NATION list (flag, nation, `ATTACKS n WON · n LOST · CONQUESTS n · SOLDIERS LOST n · DICE wins/pairs (luck)`, in standings order) and YOUR COUNTRIES HELD, ROUND BY ROUND: one segmented bar per round (one segment per country; at most 16 rounds, evenly sampled, first and last always shown). No chart package, no canvas, no new colour. An empty log says `> NO STATISTICS: THE EVENT LOG IS EMPTY.`

### 9.21 Spectator LIVE tag and NPC profile tags (2026-10-28; no new style)
- A spectator's board shows `LIVE` (or `PAUSED` when the tab is hidden or the server is failing) in the same orange boxed chip as `SPECTATING`. The owner and a finished game have no such chip.
- Each rival has a small grey boxed tag (`AGGRESSIVE`, `BALANCED` or `DEFENSIVE`) beside its name in PLAYERS and under its nation in the victory standings; the human has none. Both reuse the existing chip styles.

### 9.22 Resign (task 8.13, 2026-10-28; reuses existing styles only)
- `> RESIGN` is a quiet underlined grey mono link at the bottom of the board (under `> NEW CAMPAIGN` / `> MY GAMES`, never in the phone command bar) and under in-progress rows in My games. One tap opens the line `> RESIGN THIS CAMPAIGN? THIS CANNOT BE UNDONE.` with two boxed choices, `> CANCEL` (focused) and `> CONFIRM RESIGN`; nothing is sent before the second. While a conquest waits to be settled the link is replaced by `> SETTLE THE CONQUEST BEFORE RESIGNING.`
- A resigned game shows `RESIGNED` in place of LOST (My games status chip), `> CAMPAIGN RESIGNED. YOUR NATION STOOD DOWN.` on the board, and a `RESIGNED` headline in the loss style on the victory screen, with no WINNER row.

### 9.23 Game sounds (task 8.12, 2026-10-28)
- **What:** short Web Audio tones and noise bursts, defined in one map in `src/lib/sfx.ts` (event name to synth, each commented): your turn starts (two rising notes), you attack (falling zap), every dice roll (a rattle of four noise bursts, then one tick per pair: high for a pair you won, lower for one you lost, all one sound), you conquer (rising arpeggio), a country of yours is conquered (three falling notes), you win (fanfare), you lose (slow falling notes), a soft click on a Button, ButtonLink or boxed `>` choice (not disabled, not on the boot screen), and a quiet single tick for each rival event during playback. Your own placing and transfers are silent.
- **Rivals:** one tick per event at 1X, every second one at 2X, none at 4X and none for SKIP (only the ending still sounds). A spectator hears only these ticks. Events against you (a roll, a conquest) sound at every speed.
- **Rules:** the SOUND toggle is the only control and its saved choice persists; OFF means the audio engine is never created or touched. Nothing plays before the browser reports an interaction, and a blocked or missing engine is silent with no throw and no console message. Master gain at most 0.15 and every note at most 1 of it. No sound loops, none is longer than about a second. **At most 4 sounds in any one second in total**, and rivals' ticks use at most 2 of them. Reduced motion does not change sound (its playback is skipped, so your own events still sound, the rivals' ticks do not).
- **No visual change.** The click listener is a component that draws nothing.

### 9.24 Logo and icon (2026-10-29)
- The source logo is `public/logo.png` (charcoal #191919 square, glowing wireframe globe, GEO above and DOMINION below). The hero logo and boot screen do not use it yet.
- **Favicon** is the globe only (text is unreadable at 16px): `src/app/icon.svg` (dark #191919 rounded tile, outline, two meridians, two latitude lines, flat strokes, no filters), `src/app/icon.png` (32px) and `src/app/apple-icon.png` (180px, square tile). Next.js adds the link tags itself; the old default `favicon.ico` was removed.
- **Logo greens** (kept inside `GlobeMark.tsx`, not `:root` tokens): outline #43A185, meridians #219791, latitudes #CCDEBD. A test checks each is at least 10 OKLab distance from the owner olive #98B224.
- **Nav mark**: `GlobeMark` (28px) sits left of the GEODOMINION wordmark inside the same single link ("GeoDominion, home", tap target at least 44px). The server renders the still SVG; after mount a 2D canvas turns the meridians once every 20 seconds, at about 30fps, paused off screen and in a hidden tab, and not started at all under reduced motion. If the canvas fails, the SVG stays.

### 9.25 Game screen usability pass, `/games/[id]` (2026-11-04; no new colours, fonts or packages)
Rules, the API, the landing page and the palette are unchanged. Everything below is display: the pure helpers are in `src/lib/gameGuide.ts`, they read the game view and the events the server sent and decide nothing.
- **"What now?" line** (`WhatNow`, `data-testid="what-now"`): one plain sentence directly under the header and turn bar, above the board, with a small orange `WHAT NOW?` tag and a phosphor left edge. It is `whatNow()` and is derived from the same state the buttons use, so it changes on every phase change and every choice: `Reinforce: place 3 soldiers. Pick one of your countries.`, `Pick one of your countries to attack from (it needs 2 or more soldiers).`, `Pick a target for Germany.`, `Press Start attack: ...`, `Roll the dice.`, `Roll again, or end the attack. Ending it ends your turn.`, `Move soldiers into the conquered country, then confirm.`, `Waiting for rivals... Egypt is playing.`, `Spectating. ...`, `Game over.` The older `> NEXT:` hint stays as the first line of COMMAND **on phones only** (it is the one line always visible in the phone bar); from 1024px up it is hidden (`lg:hidden`) because the what-now line says the same thing (9.27).
- **Turn steps** (`PhaseTracker`): `Reinforce > Attack > Move`. The current step is lit (`▶`, brighter text, phosphor underline, `aria-current="step"`); the others are dim (50% opacity). Reinforce while the allowance is unplaced; Attack while choosing, starting or fighting; Move after the attack, while choosing a transfer, and when moving soldiers into a conquered country. Nothing is lit while rivals play, when spectating or when the game is over. Dimness is never the only signal: the lit step also has the marker and the underline.
- **Legal moves:** while the person is choosing, a valid card is lit (phosphor edge for "from" choices, orange for targets and destinations) and says in words what choosing it does (`▷ ATTACK FROM`, `▷ TARGET`, `▷ TAKE FROM`, `▷ MOVE TO`, `▷ PLACE HERE`); every card that is not a valid choice is dimmed to 40% (the whole card, edge included) and its button is disabled (`cursor-not-allowed`). Valid cards are the only ones with `cursor-pointer`. When nothing is being chosen the cards are plain boxes, not buttons. A chosen card keeps its `▶ ... · SELECTED` tag, so a chosen card shows no extra role tag.
- **One primary action, in a fixed place:** straight under the hint (and the reasons line) in COMMAND, always the same slot (`data-testid="primary-action"`), always full width and `min-h-12`: `Attack` (idle), `Start attack`, `Transfer N`, `Place N`, `Roll dice`, `Confirm conquest`, or `End turn` when no attack is possible. Everything else is a smaller secondary button below it (`lg:min-h-9`, still 44px on phones): `Transfer`, `End turn`, `Stop attack` (with `> STOPPING ENDS YOUR TURN.`), `Cancel`. The steppers sit under the primary button. The idle phone bar is the hint, the reasons line, the primary button and one row of two secondaries.
- **Plain-English event log:** the EVENT FEED reads like `Daneen took Montserrat from Gabon.`, `Ada placed 2 soldiers in Germany.`, `Egypt lost 1, Japan lost 0.`, `Ada ended their turn.`; newest on top as before. Player names are drawn in their owner colours (`var(--owner-N)`, semibold) and are still text, so colour is never the only signal. The previous owner in a conquest is found by walking the events (`previousOwners`); the NPC reason, the dice chips and the commentary under each line are unchanged. The commentary panel keeps the older uppercase one-line style.
- **Battle result:** the dice pairs (attacker die, defender die, in the server's pair order, no sorting) each carry a winner edge (phosphor attacker, orange defender, grey tie) and the ATK / DEF / TIE word. Each side shows `Lost 1 soldier` or `Lost none` for the last roll, in addition to the `> LOSSES: ATK x, DEF y.` line. A new roll pops its dice in once (`.battle-pop` in globals.css, **320ms**, opacity and a 4px rise); it is re-keyed by the roll's event number so the same roll never replays, and it is removed under `prefers-reduced-motion`.
- **Rival strip** (`PlayersPanel`, the `[ 01 ] Players` section): in the left column under the country cards on desktop (see 9.27), a two-column collapsed section last on phones. Each card: owner colour (thick left edge and the badge), the player's own flag, `n COUNTRIES · n SOLDIERS`, the personality badge (AGGRESSIVE / BALANCED / DEFENSIVE), and `Last move` (`Took Chile`, `Attacked Peru`, `Attack on Peru failed`, `Moved 3 soldiers`, `Reinforced Peru`, `Skipped`, `No move yet`; the most meaningful thing on that player's latest turn, from the events shown so far). The game's difficulty is named once in the caption (`Rivals play on HARD`). A player with no countries is greyed (50% opacity, greyscale) and reads `OUT` / `Eliminated`. The player whose turn it is has a lighter fill and `aria-current`.
- **Desktop grid:** superseded by 9.27 (three columns).
- **First-game hint** (`HowToPlay`): a bordered three-line how-to-play with a `Got it` button, for the owner only, once per browser: the flag `geodominion:how-to-play:v1` is kept in `localStorage`, and every read and write is inside `try/catch` (blocked storage means the hint shows again next visit and dismissing still hides it for now). Spectators never see it.

### 9.26 Game globe, `/games/[id]` (2026-11-04; no new package)
A decorative-but-informative globe in the middle of the board. The country cards stay the control: the globe only shows, it never takes a click and is `aria-hidden` (the what-now line, the feed and the caption under it say everything in words).
- **Drawing:** Canvas 2D with our own orthographic projection (`src/lib/globe/math.ts`), **no WebGL**. A dark sphere, a graticule every 30 degrees and faint land outlines, in the logo greens (`outline #43A185`, `meridian #219791`, `latitude #CCDEBD`, kept equal to GlobeMark by a test). The sphere is `#0c1513` fading to `#050808`.
- **Markers, not shapes:** many game countries are tiny (Nauru, Sint Maarten, American Samoa), so each of the ten is a marker at its coordinates: a round flag disc (8 units) with a 2-unit ring in the **owner's colour** and the soldier count beside it (off-white with a dark halo). Markers on the far side are not drawn and fade out over the edge. A conquest flips the ring colour because the markers are built from what the board shows.
- **Where the data comes from:** coordinates are the `latlng` of the `world-countries` 5.1.0 dataset (mledoze/countries, ODbL), the same package that already built `data/country-reference.json`; the outlines are that package's per-country border files, simplified (Douglas-Peucker, 0.45 degree) and rounded to 0.1 degree. `npm run build-globe-data` (`scripts/build-globe-data.mts`) writes `src/lib/globe/coords.json` (all 250 codes, 4 KB) and `src/lib/globe/land.json` (294 rings, 42 KB, loaded on demand only when the canvas starts). **No package was added**: no d3-geo and no topojson, because the projection is a few lines and the data was already installed. Kosovo has no outline in the dataset, so it is only a marker.
- **When it turns:** (1) the person picks an attack **target** (attack mode, target chosen); (2) the person's attack is in progress; (3) a rival attacks the person (once per attack, not per roll) or conquers one of their countries. A spectator turns for every attack. The logic is `globeFocus()` in `src/lib/globe/focus.ts` (pure; picked target > attack in progress > newest event). It turns to the target in **1.3 seconds** (ease-in-out cubic, shortest way round, latitude held to +-60 degrees), then draws an arc from the attacker (700ms, a great circle lifted above the surface) and pulses a ring on the target for **4 seconds** (one expanding, fading ring a second) that then holds as a steady ring while the attack is the subject. The attacker gets a **weaker ring** (thin, 45% bright, no glow, no pulse). A conquest flashes the new owner's colour once (1.2s). When the subject ends it fades out in 0.4s. A caption under the globe says it in words (`> FRANCE ATTACKS BRAZIL`).
- **Idle:** it drifts slowly (3 degrees a second) **only** while nothing is being shown, the tab is visible and the panel is on screen (`IntersectionObserver` and `visibilitychange`). **One heavy animation at a time:** one animation loop; while it is turning, fading or pulsing there is no drift; idle it paints at about 30 frames a second, moving at every frame. On phones the globe is a collapsed section below the cards (a closed section is off screen, so it costs nothing until opened).
- **Reduced motion:** no loop, no drift, no spin. It jumps to the target and shows a **still, thicker ring** plus the attacker's weaker one and the full arc, and repaints only when something changes.
- **Server markup first, canvas second:** the component renders a still SVG (sphere, graticule, the markers with flag, ring and count) that depends only on its props, so the server and the browser agree (no hydration mismatch). After mount the canvas starts on the same starting view (turned to the person's own country); it replaces the SVG only after the outlines have loaded (or failed), by changing opacity inside the component. If `getContext` returns nothing or throws, the SVG simply stays: a still globe.
- **Colour rule (unchanged):** the attack ring and arc use the neon green **`#39ff14`**, which passes the 10 OKLab distance from every owner colour with room to spare (closest: aqua `#00f9db` at **18.9**, then gold at 19.7 and olive at 21.3; for comparison the interface green `#1bac3d` is only 10.8 from olive). So the existing interface green with a thicker ring was not needed and `tests/designTokens.test.ts` is untouched. `#39ff14` is used only inside the globe's canvas (`src/lib/globe/colors.ts`, a plain module, because components may not hold hex colours); a test keeps it 10 or more from all ten owner colours.
- **Layout:** desktop, the globe is the first panel in the middle column (max 28rem square), then BATTLE and COMMENTARY (see 9.27).

### 9.27 Game screen visual polish, `/games/[id]` (2026-11-04; presentation only: no rules, API, palette or package changes)
- **Turn-order track** (`TurnTrack`, replaces the row of coloured slivers): a small `TURN ORDER` caption, then one badge per player in turn order. Each badge is a small cut-corner frame (`cut-sm`, 4px cut) holding that player's own flag (the initial if the flag is unknown). **The current player** is lit (phosphor edge, 6px padding, a 40px flag instead of 28px, `aria-current`); **an eliminated player** (no countries in what the board shows) is dimmed to 40% with a grey **strike** line across the badge; **the person** is marked `YOU` under the badge. The owner colour is only a 6px dot in the badge's corner. Every state is also spoken: a hidden line reads "Brazil, eliminated" / "Egypt, playing now". Nobody is lit once the game is over.
- **Calmer colour:** an owner is shown as a small square **owner dot** (8px), a **neutral chip** with the initial (`surface-3` fill, normal text colour, no owner fill) and the name; the coloured letter chips are gone. On cards the owner colour is a thin edge (the human's gold edge on the country cards; a 2px left edge on the rival cards, was 4px) or that dot, nothing more. The owner colours and the colour-rule test are unchanged. The feed still colours the player names in its sentences (9.25).
- **Flags** have one treatment everywhere (`Flag`): a small cut-corner frame (`cut-sm`, 4px cut, `line-strong` edge, `surface-3` fill) around the image with a gentle grade, `contrast 1.06`, `saturate 0.88`, `brightness 0.95`. A test caps the grade (contrast 1 to 1.1, saturation 0.8 to 1, brightness 0.9 to 1) and bans hue rotation, greyscale, sepia, blur and transparency, so a flag never becomes unrecognisable. A `className` sets the size (the track uses 28 and 40px wide).
- **Desktop layout (1024px and up): three columns.** Left: COMMAND, the country cards (`THEATRE`, one card wide below 1280px, two from 1280px) and the PLAYERS rival strip. Middle: the GLOBE, then BATTLE, then COMMENTARY. Right: the EVENT FEED with the speed controls. Columns are 18rem / flexible / 18rem, and 24rem / flexible / 20rem from 1280px; each column is its own stack and its last panel grows to the bottom, so the columns end together. The three column wrappers are `display: contents` below 1024px, so the phone order is exactly as before (theatre, globe, battle, the bar, commentary, feed, players).
- **One hint:** the `> NEXT:` line is for the phone bar only (`lg:hidden`). On desktop the WHAT NOW? line above the board is the only place that says what to do.
- **Game over:** a bordered box with a big `GAME OVER` heading, one short summary line (the result line, for example `> VICTORY. ALL TEN NATIONS CONQUERED IN 7 ROUNDS.`) and **one** large `View result` button (the only link to the result). All the panels below it are **dimmed** to 50% (still readable and scrollable, nothing hidden), so the result is the one thing to act on.

### 9.10 Checks that apply to all of the above
- Reduced motion: scanlines off, cursor static, progress bar fixed, no neon spread, flicker or pulse, canvases a single still frame.
- Pause when hidden: cursor, neon pulse, progress stepping, Dither, Radar.
- No new colours: only tokens in section 2.
- Design-rules tests: no `border-radius`; no sky, cloud, glass, chrome or `y2k-*` token or class anywhere; WebGL components only on landing and victory; at most one animating canvas; both pause when hidden; the neon rules above (focus ring kept, press glow on touch, no flicker faster than 3 per second).

### 9.28 Landing hero (2026-11-04; superseded in part by 9.30)
- **Layout (presentation only):** left, the text on a metal panel (still opaque, so contrast never depends on the dither): a near-white eyebrow chip, the headline "Ten nations. One world.", a two-line tagline and two buttons. Right, a large glowing globe. Under both, a row of three small framed boxes. The `[ 00 ] Briefing` box and the campaign card (`StartBlock`, `CampaignCard`) are gone; `How it works` is unchanged below.
- **Buttons:** the primary "> Start a campaign" is the hero's only orange (`variant="attack"`); it goes to `/new-game` when signed in and to `/signup` otherwise. The outlined "How it works" (`variant="secondary"`) scrolls to `#how-it-works`. The eyebrow chip (`LabelChip`) is near-white now, so no other orange is on the hero (the "How it works" step tags keep theirs).
- **Globe (`HeroGlobe`, `src/lib/globe/hero.ts`) [replaced by the pixel globe in 9.31]:** same maths as the game globe (`project`, `visibleRuns`, the graticule and the land outlines) at hero size, in the logo greens, with a soft CSS halo (`hero-globe-glow`). A flat 2D canvas, no WebGL: one turn every 90 s, about 30 frames a second, paused when off screen or the tab is hidden, one still frame under reduced motion. The server renders a still SVG that depends on nothing, so there is no hydration mismatch; if the canvas cannot be used the SVG stays. The picture is decorative (`aria-hidden`).
- **Three boxes (`HeroStrip`):** "10 nations · 9 rivals · hold all ten"; four display-only chips (Reinforce, Attack, Transfer, Conquer: list items, not buttons); a rival line ("Your borders look weak.") with an "Aggressive rival" tag. Cut corners, thin `--line-strong` frames, opaque surface, near-white text, no colour blocks.

### 9.29 The header bar (2026-11-04)
- One clean bar across the whole page (`header-bar`, since the same day solid: `--surface-1` fully opaque, no blur, a thin bottom border and a shadow below, so content never shows through it while scrolling and there is no backdrop blur to repaint), sticky at `top-0`, with no floating box and no side margins. The row inside uses the same centred 1280px container and side padding (`px-4 md:px-6 lg:px-8`) as every page's content, so the logo lines up with the content's left edge and the account strip with its right edge.
- Logo (the one "GeoDominion, home" link) on the left; SOUND and the account strip (Log in / Sign up, or the name, My games and Log out) on the right; 44px targets; phones keep their two rows (one row on the game board). Same on every page. `--header-h` is now 120px on phones and 72px from 768px (the bar's height plus a gap), used as scroll padding.

### 9.30 Landing hero, version 2 (2026-11-04; supersedes the hero layout in 9.28)
- **No boxes around the hero text.** The headline, tagline and buttons sit straight on the dither. A soft dark patch on the left (`hero-shade`, in `globals.css`: an ellipse of `--bg` at 65% fading to 55% and then to nothing, transparent before it reaches the section's top and bottom edges, so there is no seam) keeps near-white text readable. A test computes the worst case: the brightest dither pixel (`--dither-wave` at `--bg-strength`) under the shade at the right edge of the tagline keeps `--text` above 4.5:1 (about 6:1). Only near-white text sits straight on the dither; the "Awaiting orders" line is near-white too. `--bg-strength` stays 0.9 (a frozen token); the shade is the dimming.
- **Headline (about 75px on desktop):** "Ten nations." / "One world." in near-white and "One winner." in green. **Tagline:** "Choose your nation, build your military strength and compete against nine rivals in a battle for global domination. Every country has a population." and, bold on its own line, "Every decision has consequences."
- **Buttons:** the primary is `StartButton`, the React Bits SpecularButton (vendored in `src/components/vendor/`, see its README) as a real link: orange body (`--fill-action` at 95%), dark label (`--on-action`) in the mono font, a light-orange edge that follows the cursor, a modest glow, `idleIntensity` 0.35 so touch screens still show a lit edge. It is still the one orange action (signed in `/new-game`, otherwise `/signup`). If WebGL2 is missing or fails it becomes a solid orange body with a thin light-orange edge; under reduced motion the light is one still frame. The outlined "How it works" is unchanged apart from a 72% dark fill so it stays readable on the dither.
- **Under the hero:** two framed boxes, "10 nations · 9 rivals · hold all ten" and "Every turn" with the four display-only chips. The rival-quote box is gone.
- **Footer:** the Rules, Replay and Leaderboard SOON placeholders are gone. Resources is "How it works" (the landing section) and "My games".

### 9.31 Pixel hero globe and solid nav (2026-11-04)
- **Globe:** a dot-matrix picture in the interface green (`--phosphor`, `PIXEL_GREEN` in `src/lib/globe/colors.ts`, a test keeps them equal; not teal). A fixed grid of 44 chunky square dots across the disc (no smooth circles or gradients). Each dot runs the game globe's projection backwards (`unproject`) and looks up whether its spot is land in a 360x180 mask built once from the land outlines (`buildLandMask`: rings unwrapped across the date line and closed along the pole, filled on a hidden canvas). Land is bright, ocean dim; dots shrink toward the edge so the disc reads as round. Slow rotation (one turn per 90 s, about 30 frames a second), paused off screen and in a hidden tab, one still frame under reduced motion, a flat 2D canvas only. The server renders a still SVG of the same dim grid (nothing depends on effects, so no hydration mismatch); the canvas fades in after the land outlines load. The nav's `GlobeMark` (the logo) is unchanged.
- **Nav:** the header is a solid dark bar (`header-bar`: opaque `--surface-1`, thin bottom border), aligned to the content width, with no blur.
