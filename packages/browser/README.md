# @glyphz/browser

The GlyphZ browser host. `mount()` starts a scene on a canvas, in a module worker when it can and on the main thread
otherwise, and returns a handle to control it.

## Example

```ts
import { GlyphZBehaviorRegistry } from '@glyphz/core';
import { GLYPHZ_BUILT_IN_BEHAVIORS } from '@glyphz/core/behaviors';
import { GLYPHZ_ANSI_STRATEGY } from '@glyphz/core/renderers/ansi';
import { mount } from '@glyphz/browser';

const handle = mount(canvas, {
  definitions: { behaviors: new GlyphZBehaviorRegistry(GLYPHZ_BUILT_IN_BEHAVIORS), strategies: [GLYPHZ_ANSI_STRATEGY] },
  execution: { createWorker: () => new Worker(new URL('./glyphz.worker.ts', import.meta.url), { type: 'module' }) },
  manifest: new URL('/scenes/night-ridge.json', location.href),
  seed: 1982,
});

await handle.ready; // the first frame is on the canvas
await handle.setInputs({ cityPowered: true });
```

The worker module is the host's own, so it is same-origin and needs no `blob:` worker source:

```ts
// glyphz.worker.ts
import { serveGlyphZWorker } from '@glyphz/worker';
// …the same registry and strategies as above
serveGlyphZWorker(self, { behaviors, strategies });
```

## Execution and fallback

1. **Worker.** With `createWorker`, the host probes the worker: it must answer on the same protocol version and draw on
   a throwaway transferred canvas. Then the canvas is transferred and the worker draws every frame. No frame crosses the
   thread boundary.
2. **Main thread.** If the worker is unavailable, silent past `probeTimeoutMs`, or the canvas cannot be transferred, the
   same runtime runs on the main thread. A transferred canvas can never be drawn on from the main thread again, so after
   a worker fails mid-run the scene recovers only when the host passes `replaceCanvas`, once.
3. **Host fallback.** GlyphZ never removes or hides host content. Keep your fallback visible until `ready` resolves, and
   show it again when `state` becomes `error`.

`execution.mode` can force `worker` or `main-thread`; the default is `auto`.

## Sizing

The canvas always keeps the scene's aspect ratio. Size its box however the page needs, and fit the picture to it with
CSS, matching the manifest's `viewport.fit` and `anchor`; for a scene with `fit: 'cover'` anchored at
`{ x: 0.71, y: 0.5 }`:

```css
canvas {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 71% 50%;
}
```

`mount()` watches the canvas's size and device pixel ratio and redraws at the resolution the fit needs.

## Lifecycle

`state` is `loading`, `running`, `paused`, `still`, `error` or `disposed`.

- **Paused** while the tab is hidden, the canvas is scrolled out of view, or after `pause()`. These reasons are
  independent: `resume()` clears only the user's pause.
- **Still** under reduced motion. It follows `prefers-reduced-motion` until `setReducedMotion()` or
  `accessibility.reducedMotion` sets it. Inputs still update the still frame.
- **Manual clock** (`clock: { mode: 'manual' }`) for tests and authoring: the scene advances only through `advance()`.

`dispose()` is idempotent, safe during start-up, and terminates the worker.

## Assets

Image `src` values resolve against the manifest's URL, or the document for a manifest passed as an object. `assets`
overrides them by id (for example, with hashed build URLs). Every manifest and image must be on the page's origin; the
host decodes images and transfers them, so the worker never fetches.

## Clock

The realtime clock runs at wall-clock speed unless `clock.speed` says otherwise: `{ clock: { speed: 0.8 } }` gives 48
scene ticks a second, so a 120 s scene-time day lasts 150 s. Durations in the manifest stay in scene time. The manual
clock (`{ clock: { mode: 'manual' } }`) moves only through `advance`.

## Surfaces

A manifest may declare small displays in `surfaces`, such as a CRT screen, and show them on layers. `updateSurface`
replaces what one shows, with text lines or an image asset, and the next frame presents it:

```ts
await handle.updateSurface('crt-screen', { lines: ['10 PRINT "HELLO"', '20 GOTO 10', 'RUN'], type: 'text' });
```

## Changing the rendering

`setRendering` changes the presentation, grid width, mapping, palette, color matching or dithering of the running scene,
among the strategies the host registered. Overrides the engine cannot apply (a mapping the presentation lacks, a palette
for `unfiltered`) are rejected with an `INVALID_INPUT` error naming the first bad field:

```ts
await handle.setRendering({ columns: 160, presentation: 'braille' });

// Monochrome amber phosphor: every tone mapped onto a black-to-amber ramp by brightness.
await handle.setRendering({
  colorMatching: 'brightness',
  palette: ['#080300', '#3a1f04', '#7a4508', '#c27410', '#f0a52e', '#ffe9b8'],
});
```

## Showing another scene

A handle shows one scene for its lifetime. To show another, `dispose()` the handle and `mount()` again on a fresh
canvas.

## License

Apache-2.0. See <https://github.com/mlilli/glyphz-engine/blob/main/LICENSE.md> and the bundled `NOTICE.md`.
