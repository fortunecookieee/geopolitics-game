# DESIGN.md: GeoDominion

The single source of truth for how GeoDominion looks. Phase 8 follows it. If something here cannot be done, or a better idea appears, **propose the change and wait for a "go" before deviating.**

## 1. Direction

**Dark chrome war room.** A late-90s/Y2K strategy console: near-black panels, icy-blue and silver text, with orange and lime used as glow accents. Everything is **cut-corner**, **flat with glow only** on every game screen (no gloss, bevels, chrome gradients or blur). The one exception is the **Y2K gloss zone** in section 9.7: landing, sign-in and victory/defeat screens only, and speaks in **terminal-dry** copy.

References (in `docs/design/`) are **mood only**: the green HUD console, the pink "CONNECTING" frame, the orange terminal screens, and the Y2K Futurism palette sheet. Do not copy logos, brand names, text or layouts from them.

Three rules above all:
1. One look everywhere. No rounded shapes (only the chrome blobs are round), no gloss or frosted glass outside the Y2K gloss zone (9.7), no purple-blue gradients, no generic glass cards. Game screens stay dark, flat and readable.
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

- **Gradient ASCII (React Bits)**: **landing page and victory/defeat screen only.** Never behind the board, forms or the log. Colours from `--ice`, `--silver` and a little `--lime`, on `--bg`, at low contrast so text on top still passes AA.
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

**Where they go.** Game screens use 9.1, 9.2, 9.4, 9.5, 9.6 and 9.8 in small doses, and 9.3 for titles. The Y2K gloss zone (9.7: landing, sign-in, victory/defeat) uses 9.2, 9.3, 9.4, 9.8 and 9.9 plus its own gloss; scanlines (9.1), the blinking cursor (9.6) and terminal choices (9.5) are **not used in the gloss zone** (they made the landing look like a hacker console, owner feedback 2026-10-27). **Reference for the zone:** `docs/design/04-y2k-palette.jpeg` (mood only).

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

### 9.7 Y2K gloss zone (landing, sign-in, victory/defeat only)
**Where:** the landing page, `/login`, `/signup`, and the victory/defeat screens. **Never** on the board, controls, event log, forms inside a game, My games, or New game (those stay dark, flat and readable). A design-rules test fails if any `y2k-*` class or the chrome components appear outside those screens.

**Mood (from reference 04):** cool-toned icy blue, silver, glossy white, black; chrome blobs; translucent glass; sleek wide lettering; orange and lime only as small bright accents. The base stays the dark page `--bg` (lit with icy radial glows), not a white page, so text contrast is never at risk.

**Zone tokens** (add to `:root`, used only by `y2k-*` classes; contrast checked in the token test):

| Token | Value | Use |
|---|---|---|
| `--y2k-white` | `#F2F9FF` | glossy highlights, top of chrome gradients |
| `--y2k-ice` | `#BFE4FF` | chrome mid-tone, glass edge light |
| `--y2k-silver` | `#DCE3EC` | chrome light-silver |
| `--y2k-steel` | `#8FA3BA` | chrome shadow band, glass edge dark |
| `--y2k-glass` | `rgb(20 27 38 / 0.55)` | frosted panel fill (dark-tinted so text stays AA) |

**Chrome blob cluster (hero).** One large cluster of 3 to 5 merged chrome blobs/orbs, 280px wide on mobile up to about 520px on desktop, built in inline SVG or CSS (radial and linear gradients using only the tokens above plus `--ice`/`--silver`; specular highlight ellipses, a dark steel band, a rim light, a soft reflection underneath). **No WebGL, no images.** `aria-hidden`, decorative, never behind text. Optional slow float (8s, 6px) with the motion rules: pauses when hidden, removed under reduced motion. Small satellite orbs (24 to 48px) may sit around it. No other chrome object on the page (no small orb in a panel).

**Frosted glass panels.** `.y2k-glass`: `--y2k-glass` fill, `backdrop-filter: blur(14px) saturate(1.2)` (with a solid `--surface-1` fallback under `@supports not (backdrop-filter: blur(1px))`), a 1px icy edge (`--y2k-white` at 35% on top and left fading to `--y2k-steel` at 25%), an inner top sheen (white at 8% to 0 over the top 40%), and the **cut-md corners and HUD label tag (9.2) are kept**. Blur is allowed only here, at most 16px, and never behind body text longer than a paragraph.

**Chrome title.** The `display` title uses a vertical gradient clipped to the text (`--y2k-white` to `--ice` to `--y2k-silver` to `--y2k-steel`, in that order), Michroma uppercase, keeping **one word in solid lime or orange** with its glow. Fallback colour `--silver` if `background-clip: text` is missing. Every gradient stop must pass 4.5:1 on `--bg` (tested); a soft ice text-shadow replaces the old hacker glow.

**Glossy buttons.** `.y2k-button` (primary actions only: hero "Log in", "Sign up", form submits on sign-in screens): vertical `--y2k-white` to `--ice` to `--y2k-steel`-tinted fill, a white sheen band over the top 45%, 1px `--y2k-white` top edge, soft ice glow on hover, text `--on-fill` (AA tested). Focus ring unchanged (2px `--ice`, offset 2px). Min height 44px, `cut-sm`. On the orange block the button stays dark with light text (9.9).

**Backdrop.** The Gradient ASCII backdrop in this zone is **quiet and ice-blue**: colours only icy blues and silver (no lime), `characters` limited to punctuation (`. : · + -`, no digits or letters), `density` about 0.25, `glyphOpacity` about 0.12, `gradientOpacity` about 0.2 so it reads as a faint glow with sparse marks. Landing and victory only (sign-in has no ASCII, just the icy radial glow). Pause when hidden, one still frame under reduced motion, flat fallback without WebGL2.

**Accessibility.** Text on glass uses `--text` or `--muted` (4.5:1 on the glass fill composited over the brightest part of the backdrop, tested with the fill at its lightest). Glass edges and button borders 3:1. Everything works at 360px, no horizontal scroll, and without `backdrop-filter`.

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
- Design-rules test additions: no `border-radius` (blobs are SVG, not CSS radius), `y2k-*` classes and chrome components only on landing, sign-in and victory, scanline class only on panel and header (and never inside the gloss zone), no cursor on the landing page.
