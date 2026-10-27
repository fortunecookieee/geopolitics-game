# DESIGN.md: GeoDominion

The single source of truth for how GeoDominion looks. Phase 8 follows it. If something here cannot be done, or a better idea appears, **propose the change and wait for a "go" before deviating.**

## 1. Direction

**Dark chrome war room.** A late-90s/Y2K strategy console: near-black panels, icy-blue and silver text, with orange and lime used as glow accents. Everything is **cut-corner**, **flat with glow only** on every game screen (no gloss, bevels, chrome gradients or blur). The one exception is the **light Y2K gloss zone** in section 9.7: landing, sign-in and victory/defeat screens only, which are bright and airy, and speaks in **terminal-dry** copy.

References (in `docs/design/`) are **mood only**: the green HUD console, the pink "CONNECTING" frame, the orange terminal screens, and the Y2K Futurism palette sheet. Do not copy logos, brand names, text or layouts from them.

Three rules above all:
1. One look everywhere. No rounded shapes (only the chrome blobs are round), no gloss, frosted glass or light backgrounds outside the Y2K gloss zone (9.7), no purple-blue gradients, no generic glass cards. Game screens stay dark, flat and readable.
2. Information first. The board, soldier counts, dice and event log must always be readable.
3. Colour never carries meaning alone (see section 4).

## 2. Colour tokens

Define as CSS variables in `globals.css` and map them into Tailwind v4 `@theme`. Never hard-code hex values in components.

| Token | Value | Use |
|---|---|---|
| `--bg` | `#070A0F` | page background |
| `--surface-1` | `#0D121A` | panels, cards |
| `--surface-2` | `#141B26` | raised panels, inputs |
| `--surface-3` | `#1C2533` | hover, selected rows |
| `--text` | `#E9F1FA` | main text |
| `--muted` | `#9FB0C4` | secondary text |
| `--faint` | `#6F8196` | **non-essential only** (timestamps, hints). Fails AA on surface-2/3, so never for anything needed to play |
| `--ice` | `#8FD3FF` | primary accent, links, focus |
| `--silver` | `#C7D0DB` | headings, secondary buttons |
| `--orange` | `#FF7A1A` | attack, warnings, key actions |
| `--lime` | `#B6F23A` | the human player, success, "your turn" |
| `--danger` | `#FF5A4D` | errors, destructive, losses |
| `--line` | `#2A3647` | decorative dividers only |
| `--line-strong` | `#4A5B73` | panel borders |
| `--control-border` | `#73869F` | borders of inputs and buttons (3:1 or better on every surface; `--line` is not enough for controls) |
| `--on-fill` | `#05080C` | text on any solid accent fill |

Contrast: `--text`, `--muted`, `--ice`, `--lime`, `--silver` and `--orange` all pass AA (4.5:1) on every surface. Body text must use `--text` or `--muted`.

**Glow** (the only depth effect): `box-shadow: 0 0 0 1px <colour>, 0 0 14px <colour at 35% opacity>`. Strong glow (24px) only for the active turn and the focus ring. No blur-heavy backdrops.

### Owner colours (ten players)

Each country's owner gets one fixed colour plus a **flag and the owner's initial**, so the board works for colour-blind players. The human is always lime.

| Slot | Colour |
|---|---|
| 1 (human) | lime `#B6F23A` |
| 2 | ice `#5CC8FF` |
| 3 | orange `#FF8A2A` |
| 4 | silver `#DDE6F0` |
| 5 | violet `#A98BFF` |
| 6 | pink `#FF6FD8` |
| 7 | teal `#2EE6C5` |
| 8 | yellow `#FFD84D` |
| 9 | coral `#FF5A5A` |
| 10 | blue `#4F86FF` |

All ten pass 4.5:1 on `--surface-1`. Defined once in `lib/ownerColors.ts`; a test checks there are ten, all distinct.

## 3. Typography

Loaded with `next/font/google` (all open-licence). **Check each exists in `next/font/google` before using it; if not, propose a substitute.**

| Role | Font | Use |
|---|---|---|
| Display | **Michroma** (wide Y2K, one weight) | page titles, big numbers, buttons' labels at large size. Short text only, uppercase |
| Data / terminal | **IBM Plex Mono** | soldier counts, dice, event log, labels, empty states |
| Body | **IBM Plex Sans** | paragraphs, forms, commentary |

Type scale (rem; mobile → desktop where it differs):

| Step | Size | Font | Use |
|---|---|---|---|
| `display` | 2.25 → 3.5 | Display | landing and victory title |
| `h1` | 1.75 → 2.25 | Display | page title |
| `h2` | 1.25 → 1.5 | Display | panel title |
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

- Panels: `--surface-1` fill, 1px `--line-strong` border, `cut-md`, optional small corner ticks in `--ice`. Flat, no gradients, no inner bevel.
- Never rely on colour alone: owner = colour + flag + initial; success/error = colour + icon + word.

## 5. Components

### Country card (the main board element)
- Layout: flag (left, 32×22 real flag image, not emoji), country name (h3 Mono, uppercase, truncated with title), soldier count (`num-lg`, right), owner tag (initial + owner colour swatch) under the name.
- Border and glow take the owner's colour. Fill stays `--surface-1`.
- States:

| State | Look |
|---|---|
| default | owner-colour 1px border, no glow |
| hover / focus | glow in owner colour; focus also shows 2px `--ice` outline offset 2px |
| selectable (valid target now) | dashed border; name stays readable |
| selected (attacker) | orange glow, "FROM" tag |
| target (defender) | danger glow, "TARGET" tag |
| eliminated owner / lost this turn | muted fill, strikethrough flag tag "LOST", no glow |
| disabled (cannot act) | 50% opacity, `cursor: not-allowed`, reason in a tooltip and `aria-disabled` |

- A soldier count change animates a short count-up/flash (200ms); with `prefers-reduced-motion` it just changes.
- The whole card is a real `<button>` when interactive. Visitors (not the owner) get a non-interactive `<div>` with no play controls at all.

### Buttons
All `cut-sm`, Mono uppercase, letter-spacing 0.06em, min height 44px (touch target).

| Variant | Fill | Border | Text |
|---|---|---|---|
| Primary | `--ice` | none | `--on-fill` |
| Attack | `--orange` | none | `--on-fill` |
| Secondary | transparent | 1px `--control-border` | `--silver` |
| Danger | transparent | 1px `--danger` | `--danger` |
| Ghost | transparent | none | `--ice` |

States: hover = glow in the button's colour (never a colour shift to a lower-contrast tone); active = glow off, 1px translate; **focus-visible = 2px `--ice` outline, offset 2px, always visible**; disabled = 40% opacity, no glow, `aria-disabled`; loading = label becomes `WORKING…` with a stepping block spinner, button stays the same width and blocks double-clicks.

### Inputs and forms
`--surface-2` fill, 1px `--control-border`, `cut-sm`, labels above in h3 style, errors below in `--danger` with an icon and a plain sentence. Focus = `--ice` border + glow.

### Event feed and commentary
- Feed is a mono log: `[R3·T2] SOUTH AFRICA → NIGERIA`, one line per event, newest at the bottom, auto-scroll that stops if the user scrolls up.
- NPC decisions show their reason in `--muted` under the line, **always visible, even in fast-forward**.
- Commentary is Sans in a `--surface-2` block with an `AI` or `TEMPLATE` tag in `micro` (so it is honest about the source).

### Battle arena, dice, conquest, victory
- Dice: square cut-corner faces, Mono numerals, attacker in orange, defender in ice. Pairs line up by position. The winner of each pair glows, a tie shows `=`. Roll animation 600ms; skipped under reduced motion and in fast-forward.
- Conquest: a one-line banner `COUNTRY CAPTURED`, owner colour flash on the card, 900ms.
- Victory/defeat: full-screen frame with the Gradient ASCII background (below).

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

## 6. Motion, ASCII and backgrounds

- **Gradient ASCII (React Bits)**: **landing page and victory/defeat screen only.** Never behind the board, forms or the log. Its colours and props on the landing page are the owner's own light-sky set (section 9.7); text on top always sits on a light panel so AA never depends on it.
- It must **pause when the tab/page is hidden** (Next.js keeps hidden pages alive) and be **static (single frame)** under `prefers-reduced-motion`.
- All other motion: 150–250ms for hovers, 600ms dice, 900ms conquest. Everything respects `prefers-reduced-motion` (animations replaced by instant state changes).
- No auto-playing sound.

## 7. Accessibility and mobile

- Text contrast 4.5:1, UI borders and focus rings 3:1.
- Every interactive element is keyboard-reachable with a visible focus ring; targets at least 44px.
- Flags have `alt` text (country name); dice have text values; colour is never the only signal.
- Layout is mobile-first and checked at 360px: the board becomes a single scrolling column of country cards, the event feed becomes a collapsible bottom panel, and action buttons sit in a sticky bar at the bottom. No horizontal page scroll.
- Desktop: board (about 2/3) beside the event feed and commentary (about 1/3).

## 8. Open questions (ask before building, do not guess)

1. If Michroma, IBM Plex Mono or IBM Plex Sans are not available in `next/font/google`, which substitute?
2. Flag source: which licence-safe flag set will be used (and the credit line for the README)?
3. Anything in the Gradient ASCII component that cannot honour pause-when-hidden or reduced motion.

## 9. Signature details (approved by the owner 2026-10-27)

These are what make the app look like *this* game and not a dark template. Mood comes from `docs/design/` (01 green HUD, 02 pink CONNECTING frame, 03 orange terminal, 04 Y2K palette); no copying of logos, text or layouts. All of them follow the existing rules: cut corners, AA contrast, 360px width, reduced motion, pause when hidden. Each is built **once** as a reusable class or component, with a test where it can be tested.

"Pause when hidden" means: a small client hook sets `data-page-hidden` on `<html>` on `visibilitychange`, and every CSS animation below uses `animation-play-state: paused` under that attribute.

**Where they go.** Game screens use 9.1, 9.2, 9.4, 9.5, 9.6 and 9.8 in small doses, and 9.3 for titles. The light Y2K gloss zone (9.7: landing, sign-in, victory/defeat) uses 9.2 (as light glass), 9.4, 9.8 and 9.9 plus its own gloss; scanlines (9.1), the blinking cursor (9.6) and terminal choices (9.5) are **not used in the gloss zone** (they made the landing look like a hacker console, owner feedback 2026-10-27). **Reference for the zone:** `docs/design/04-y2k-palette.jpeg` and the owner's bright, airy Y2K landing page (2026-10-27: pale-to-sky gradient, clouds, large glossy glass bubbles with a fine dither texture, dark navy headline, glossy blue button; mood only, copy no text, layout, logos or imagery).

### 9.1 Scanline overlay
- A `::after` layer on `.hud-panel` and the site header only (never the whole page, the board, inputs or the log text area).
- `repeating-linear-gradient(to bottom, transparent 0 2px, rgb(143 211 255 / 0.035) 2px 3px)`: 3px pitch, opacity at most 0.04, `pointer-events: none`, `mix-blend-mode` normal.
- No movement. `@media (prefers-reduced-motion: reduce)` removes it completely (owner's rule: off, not static).
- Must not lower any text contrast below AA (checked in the token test with the overlay colour composited).

### 9.2 HUD frame
- `.hud-panel`: `--surface-1`, 1px `--line-strong`, `cut-md`, plus four **corner ticks** (10px L-shapes, 1px `--ice`), drawn with pseudo-elements or background layers; the cut corners get a tick that follows the diagonal.
- **Label tag** sitting on the top border, left offset 16px: `--bg` fill, 1px `--ice` border, `cut-sm`, `micro` Mono uppercase `--ice` text, e.g. `[ 01 ] SITREP`. The tag is a real heading or `aria-label` for the panel, not decoration only.
- **Status line** in the bottom edge or header strip: Mono `micro`, `--muted`, e.g. `SYS · ONLINE`, `LINK · LIVE`, `LINK · LOST`. A status is always **word + dot**, never colour alone (dot: lime for OK, orange for working, danger for fault, each with its word). The text states real state (e.g. spectator link live) or is omitted; no fake "online" text on screens that have no connection to report.
- Component: `<HudPanel label status>`.

### 9.3 Glowing display text
- Titles (`display`, `h1`, `h2`) in Michroma uppercase, colour `--text`, with `text-shadow: 0 0 12px rgb(143 211 255 / 0.45)` (ice-blue, soft). No glow on body text, buttons or anything under `h2`-size.
- **One word per title** in `--orange` or `--lime` (lime = player/success, orange = action/conflict), wrapped in `<span class="hl-orange">`. The glow on that word uses its own colour at 0.45.
- Static. Titles stay short (a few words) so the wide font fits at 360px; `display` wraps by word, never overflows.

### 9.4 Segmented progress bar
- `<SegmentedBar value max segments={12}>`: a bordered `cut-sm` trough with square segments (gap 2px), filled in `--ice` (turn/round progress may use `--lime` for the human, `--orange` while an attack is in progress), empty ones `--surface-3`.
- Used for loading (indeterminate: a 3-segment block steps across, 120ms per step, replaced by a fixed half-filled bar under reduced motion) and for **round and turn progress** (e.g. 4 of 10 players have moved this round).
- Accessible: `role="progressbar"` with `aria-valuenow/min/max` (or `aria-busy` text `LOADING…` when indeterminate) and a visible text value beside it (`40%` or `TURN 4/10`), like the `0% / 100%` labels in reference 02.

### 9.5 Boxed terminal choices
- `<TerminalChoice>` list: each option is a full-width `<button>` or `<a>`, `cut-sm`, 1px `--control-border` (`--lime` border for the primary choice), `--surface-2` fill, Mono uppercase, a leading `>` marker in `--lime` followed by the label, 44px minimum height.
- Hover/focus: border becomes `--ice` with glow, `>` becomes `_`-style filled block `█` (same width, no layout shift); focus-visible keeps the 2px `--ice` outline. Selected (menus) = filled `--ice` border plus the word `SELECTED`.
- Used on the landing (`> START A CAMPAIGN`, `> WATCH A GAME`, `> LOG IN`) and for menus (account menu, difficulty choice in 8.3, filters in 8.4). Whole list is a real list/menu with arrow-key support where it is a menu.

### 9.6 Blinking block cursor
- `<Cursor>`: a `█` (or an inline-block `0.6em × 1em` `--lime` rectangle) after the last terminal line of a panel, empty/loading/error messages and the landing tagline.
- `steps(1)` blink, 1.06s cycle. **Static and visible under reduced motion.** Paused when hidden. `aria-hidden`, never read out.
- At most one blinking cursor on screen at a time.

### 9.7 Light Y2K gloss zone (landing, sign-in, victory/defeat only)
**Where:** the landing page, `/login`, `/signup`, and the victory/defeat screens. **Never** on the board, controls, event log, My games or New game: those stay dark, flat and readable. The zone is **LIGHT and airy** (owner decision 2026-10-27; it replaces the earlier dark-glass version). A design-rules test fails if any `y2k-*` class, light-zone token or bubble component appears outside those screens. The header stays the dark game header on every page.

**Mood:** bright, airy, optimistic. A pale-to-sky-blue gradient, soft clouds, large glossy translucent glass bubbles with a fine dither texture, a dark navy headline, a glossy blue button with a bright highlight. Cut corners stay on panels and buttons; only bubbles are round. One lime or orange accent per screen area, kept small.

**Light-zone tokens** (in `:root`, used only by `y2k-*` classes; the old dark `--y2k-*` tokens are removed):

| Token | Value | Use |
|---|---|---|
| `--sky-1` | `#EAF4FF` | pale end of the sky gradient, section backgrounds |
| `--sky-2` | `#BFE0FF` | middle of the sky |
| `--sky-3` | `#84B6EE` | deepest sky (top of the hero) |
| `--cloud` | `#F6F9FF` | clouds, glass highlights, text on blue buttons |
| `--navy` | `#0B1F4B` | headline and body text in the zone |
| `--navy-soft` | `#2A3F6E` | secondary text in the zone |
| `--glass-light` | `rgb(255 255 255 / 0.5)` | frosted panel fill |
| `--glass-edge` | `rgb(255 255 255 / 0.9)` | bright glass edge and highlights |
| `--glass-shade` | `#8FB4E0` | the shaded edge of glass |
| `--btn-blue-top` | `#1C63D6` | glossy button, top (the first pick `#2272E6` gave the label only 4.31:1, so it was darkened) |
| `--btn-blue-bottom` | `#123F9E` | glossy button, bottom |
| `--navy-mid` | `#1B3F8F` | middle of the headline gradient |
| `--navy-sheen` | `#2A55B0` | the drifting band in the headline (still 4.5:1 on the glass panel) |

The sky gradient is `linear-gradient(180deg, --sky-3 0%, --sky-2 45%, --sky-1 100%)`.

**Contrast tests (required).** `--navy` and `--navy-soft` must pass 4.5:1 on **every background they sit on**: `--sky-1`, `--sky-2`, `--sky-3`, `--cloud`, `--glass-light` composited over `--sky-3` and over the darkest Gradient ASCII colour (`#84a5db`), and `--navy` on the lime and orange blocks. `--cloud` text passes 4.5:1 on both button stops. Lime and orange do **not** pass as text on light backgrounds, so the accent word is a solid lime (or orange) **marker block with navy text** (cut corners), never lime or orange text.

**Gradient ASCII backdrop (hero, landing and victory only).** Props exactly as the owner chose: `colors=["#84a5db","#f6f8ff","#a5d8ff","#94a3b8"]`, `shape="horizon"`, `characters=" =+xX0S8#@"`, `cellSize=18`, `density=0.8`, `glyphOpacity=0.85`, `glow=0.2`, `depthOfField=0`, `flicker=0.2`, `softness=0.5`, `scale=1`, `flow=0.5`, `speed=1`, `gradientOpacity=0.9`, `grain=0.08`, `variation=0`, `mouseInteraction`, `scrambleRadius=0.1`, `clickEffect="wave"`, `intro`, `lightMode={false}`. The sky gradient sits behind the canvas. **Do not lower its brightness.** If a prop does not work, or the glyphs are not visible on the light hero, say so and propose a fix before changing anything. All text over it sits on a soft light panel (`y2k-glass`) or a text-safe area, so AA never depends on the backdrop. Pause when hidden or off screen, one still frame under reduced motion, flat sky gradient without WebGL2. The six WebGL rules in "Canvas budget" below apply.

**Glass bubbles (replace the chrome cluster).** Several large translucent bubbles (6 to 8 on desktop, 4 on phones; 80px to 360px), inline SVG or CSS, **no WebGL, no images**. Each has a radial tint (`--sky-1` to `--sky-2`), a bright `--glass-edge` rim, a curved top highlight, a soft lower reflection, and a **fine dither texture** (a tiny 3px dot pattern at about 15% opacity, SVG pattern or CSS). Motion: slow drift and bob (CSS transform, 14s to 28s, different phases) plus **soft parallax** (a bubble moves up to 24px with scroll and pointer). All of it uses `transform` only, stops under reduced motion, and pauses when the page is hidden or the hero is off screen. Bubbles never sit behind long text. Bubbles have no `backdrop-filter` (phone cost); only panels do.

**Clouds.** Two or three soft white cloud shapes (stacked radial gradients, no images) along the bottom edge of the hero, static.

**Frosted glass panels.** `.y2k-glass`: `--glass-light` fill, `backdrop-filter: blur(14px) saturate(1.2)` (solid `--cloud` at 85% fallback under `@supports not`), a 1px `--glass-edge` to `--glass-shade` gradient edge, a faint top sheen, **cut corners and HUD label tags kept** (tag: `--cloud` fill, navy text, navy 1px border). Navy text only.

**Headline.** Michroma uppercase, **navy with a chrome gradient** (vertical `--navy` to `--navy-mid` and back), one word on a lime or orange marker block with navy text. A **gentle white sheen drifts across the title** (a soft highlight band, 9s loop, low contrast, **nothing flashes**); it stops under reduced motion and when hidden. Every gradient stop passes 4.5:1 on `--sky-3`, the darkest thing it sits on.

**Glossy blue buttons.** `.y2k-button`: `--btn-blue-top` to `--btn-blue-bottom`, a bright highlight (a hard-edged white band at 45% over the **top 28% only**, so it never sits under the label, plus a 1px `--glass-edge` top line), text `--cloud`, cut corners (`cut-sm`), 44px minimum. **Hover shimmer:** a soft light band slides across once (600ms), removed under reduced motion. Focus ring: 2px `--navy` with 2px `--cloud` gap so it is visible on light backgrounds (3:1). The orange "Start a campaign" block and its dark button are unchanged (9.9).

**Radar scope ("How it works" only).** A dark cut-corner panel, deliberately the one dark object on the light page, holding the React Bits **Radar**: `color` `--ice` (or lime), `mode` sweep or pulse, `mouseInteraction` on, HUD label tag `SCAN · 10 NATIONS`. Installed with the shadcn command like Gradient ASCII (no new npm package: the registry lists no dependencies). It pauses when the page is hidden or the panel is off screen, shows **one still frame** under reduced motion (re-mounted if that setting changes), and falls back to a flat dark panel without WebGL2. The vendor file gets the same fix as Gradient ASCII (no `loseContext()` in cleanup, which broke React dev mode).

**Canvas budget.** At most **one WebGL canvas is visibly animating at a time**: a small arbiter lets the one with the most area on screen run and holds the other on a still frame (both components get a `paused` input). No flashing anywhere: nothing changes brightness more than gently, and nothing loops faster than 1 Hz.

**Phone performance.** Everything above is checked at 360px. Phone limits: 4 bubbles, no blur on bubbles, parallax on scroll only (no pointer), at most one running canvas, and a canvas pixel-ratio cap (`dpr` 1.5) if the frame rate on a phone is poor. Any such cap is proposed to the owner first, since the ASCII props are the owner's.

### 9.8 Topography contour texture (decided: contour lines, not a grid)
- A fixed `body::before` behind everything: one tiled inline SVG of contour lines, 1px strokes in `--line` at about 3% to 6% visible. No grid.
- Low contrast: panels have solid fills, and body text on `--bg` plus the texture stays AA. No animation, no parallax, `pointer-events: none`, `z-index: -1`.
- **Hidden on the landing hero** (the Gradient ASCII backdrop replaces it there), so the two never stack.

### 9.9 Bold colour blocks (landing page only, kept)
- At least one **large solid block** of `--orange` or `--lime`: a full-width banner strip, a big call-to-action panel, or a section background. The "Start a campaign" action lives on it. Everything else in the app keeps accents small.
- Text on the block uses `--on-fill` (`#05080C`): about 8:1 on orange and 15:1 on lime, both above AA; large text still uses the same colour. Buttons placed on the block use an `--on-fill` fill with `--lime`/`--orange` label, or a bordered `--on-fill` outline, so they never become orange-on-orange. The block is `cut-lg`, with a visible focus ring in `--on-fill` + `--ice` offset so focus still shows 3:1.
- The block stays inside the page gutters at 360px (single column, button full width, text wraps), no horizontal scroll. A token test checks `--on-fill` against both fills.

### 9.10 Checks that apply to all of the above
- Reduced motion: scanlines off, cursor static, progress bar fixed, nothing animated.
- Pause when hidden: cursor, progress stepping, Gradient ASCII.
- No new colours: only tokens in section 2.
- Design-rules test additions: no `border-radius` (blobs are SVG, not CSS radius), `y2k-*` classes, light-zone tokens and bubble components only on landing, sign-in and victory, at most one animating WebGL canvas, the Radar and Gradient ASCII pausing when hidden, scanline class only on panel and header (and never inside the gloss zone), no cursor on the landing page.
