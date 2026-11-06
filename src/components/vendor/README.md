# Vendored React Bits components

These come from [React Bits](https://reactbits.dev) (open source, https://github.com/DavidHDev/react-bits) in the JavaScript + CSS
variant. They are kept close to what was published and are not type-checked or linted (`// @ts-nocheck`, ignored in `eslint.config.mjs`);
each has a typed props interface at the top instead. Our older vendor file (`Dither`) sits in `src/components/`
and lists their edits in their own header comments.

Rules for every file here: no `loseContext()` call in the cleanup (React dev mode runs effects twice on the same canvas), reduced motion
means one still frame, the animation pauses while the component is off screen, and the server markup never depends on effects (anything
that needs the browser runs after mount).

## SpecularButton (`SpecularButton.tsx`, `SpecularButton.css`)

Our edits:

1. A typed props interface (`SpecularButtonProps`).
2. No `loseContext()` in the cleanup.
3. `onFailure(reason)` (`'context' | 'shader' | 'lost'`), called once and silently when WebGL2 is missing (iPhone Safari), the shader does
   not compile or link, or the context is lost. The button then gets `data-fallback` and looks finished without WebGL: a solid body
   (`fallbackFill`, default the tint) and a thin light edge (`fallbackEdge`, default the line colour); the canvas is hidden. The flag is set
   after mount, so the server markup and the first client render are identical.
4. Reduced motion: the light is drawn once at rest; the pointer does not steer it, the press pulse and the CSS press squash are off.
5. `as`: render as another element or component (we pass a router `Link`), so the button can be a real link. `aria-disabled` replaces
   `disabled` on a non-button.
6. `lineColor`, `baseColor` accept `var(--token)` and `color-mix(...)`: a canvas cannot read them, so the browser works the colour out on
   a throwaway element first. No hex colours are needed in our components.
7. CSS: no `backdrop-filter` (it repaints every frame and we use no blur); the press transition is 200 ms ease-out. The delivered stylesheet ended in the middle of the label rule, so the closing brace is added; `text-decoration: none` (links); the
   `data-fallback` and reduced-motion rules at the end.

## PixelCard (`PixelCard.tsx`, `PixelCard.css`)

Our edits:

1. A typed props interface (`PixelCardProps`).
2. `noFocus` is on by default: the card is not a tab stop (no `tabindex`) and keyboard focus does not trigger the effect. Pass `noFocus={false}` to get the old behaviour.
3. Reduced motion: the pixels are drawn once as a still frame (the card is switched on at mount and stays on), no intro, no twinkle, no pointer spotlight or click pulse, and no animation loop.
4. Colours may be `var(--token)` or `color-mix(...)`: the browser works them out on a throwaway element after mount (a canvas cannot read them). The colour list is split on commas that are not inside brackets, so `color-mix(...)` survives a comma-separated string.
5. The component never reads the browser while rendering (the glow colour is worked out inside the effect), so the server markup and the first client render are identical.
6. Guards for browsers without `ResizeObserver` or `IntersectionObserver`; a `getContext` that throws falls back to no canvas.
7. No `loseContext()` (there was none; it is a 2D canvas). It pauses off screen as delivered.
8. The CSS is as delivered except the edge transition (200 ms ease-out); our card look (dark panel colour, cut corners, thin edge) is `src/components/landing/StepCard.css`.

## Grainient (`Grainient.tsx`, `Grainient.css`)

React Bits "Grainient" (https://reactbits.dev). Our edits:

1. A typed props interface (`GrainientProps`).
2. No `loseContext()` in the cleanup (React dev mode runs the effect twice on the same canvas).
3. `onFailure(reason)` (`'context' | 'shader' | 'lost'`): the delivered component simply returned when WebGL2 was missing or a shader failed to compile or link. Now it says so, once and silently, and a lost context is handled too. `getContext` is wrapped in try/catch.
4. `onReady()`, called after the first successful draw. The canvas now starts transparent (`opacity: 0` in the stylesheet) and is shown only then, so whatever sits underneath (our static CSS dither) stays visible until the first frame and for good if it never draws.
5. `maxFps` (a frame-rate cap) and `pauseWhile()` (return true to skip drawing for now, for example while the page scrolls; the loop keeps running). Not in the original.
6. Guards for browsers without `ResizeObserver` or `IntersectionObserver`; the pointer listeners are only added when `interactive` or `clickSwirl` is on.
7. Reduced motion is as delivered: one frame, no loop. It still pauses off screen and in a hidden tab.


## ReflectiveCard (`ReflectiveCard.tsx`, `ReflectiveCard.css`)

React Bits "ReflectiveCard" (https://reactbits.dev). The CSS is the earlier copy of the same component from git history (commit 7ed5444). Our edits:

1. A typed props interface (`ReflectiveCardProps`).
2. The two `@hugeicons` icons are replaced by small inline SVGs of our own (a check badge and a plain square tile). The icon packages are not installed.
3. The webcam and the video source are removed completely: no `getUserMedia`, no `<video>`, no camera permission is ever asked for. With no source the reflected scene is the built-in "room" (the shader's capture amount stays 0), so the capture and blur passes and their textures were removed too; the plate shader is as delivered.
4. `onFailure(reason)` (`'context' | 'shader' | 'lost'`), called silently when WebGL2 is missing, a shader does not compile or link, or the context is lost. The card gets `data-fallback` (set after mount) and the CSS shows a plain dark card; the content (real DOM passed as children) is unaffected.
5. Shader errors are logged in development only (`process.env.NODE_ENV`).
6. `dispose()` is as delivered, and there is no `loseContext()` call. The card pauses off screen (`IntersectionObserver`) and in a hidden tab (`visibilitychange`) and honours reduced motion (no tilt, no entrance), as delivered. Guards for browsers without `ResizeObserver` or `IntersectionObserver`; `getContext` is wrapped in try/catch.
7. CSS: `will-change: transform` is removed (the site keeps no promoted layers); the `__media` rule (for the hidden video elements) is removed; `[data-fallback]` rules are added at the end.
