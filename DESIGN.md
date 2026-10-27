# DESIGN.md: GeoDominion

The single source of truth for how GeoDominion looks. Phase 8 follows it. If something here cannot be done, or a better idea appears, **propose the change and wait for a "go" before deviating.**

## 1. Direction

**Dark chrome war room.** A late-90s/Y2K strategy console: near-black panels, icy-blue and silver text, with orange and lime used as glow accents. Everything is **cut-corner**, **flat with glow only** (no gloss, bevels or chrome gradients), and speaks in **terminal-dry** copy.

References (in `docs/design/`) are **mood only**: the green HUD console, the pink "CONNECTING" frame, the orange terminal screens, and the Y2K Futurism palette sheet. Do not copy logos, brand names, text or layouts from them.

Three rules above all:
1. One look everywhere. No rounded shapes, no gloss, no purple-blue gradients, no generic glass cards.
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
