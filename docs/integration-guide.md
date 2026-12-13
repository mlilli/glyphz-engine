# Adding a GlyphZ scene to a page

A practical path from an empty page to a running scene, with the details that matter in production. The package READMEs
cover each API in full; this guide covers how the pieces fit on a real site.

## 1. Install

```sh
pnpm add @glyphz/schema @glyphz/core @glyphz/worker @glyphz/browser
```

The engine has no third-party runtime dependencies.

## 2. Register what the scene uses, once

Behaviors and rendering strategies are passed in, so a bundle carries only what the scene needs. Put the registration in
one module and import it from both the page and the worker, so the two threads always agree:

```ts
// glyphz-definitions.ts
import { GlyphZBehaviorRegistry } from '@glyphz/core';
import { GLYPHZ_BUILT_IN_BEHAVIORS } from '@glyphz/core/behaviors';
import { GLYPHZ_ANSI_STRATEGY } from '@glyphz/core/renderers/ansi';

export const createDefinitions = () => ({
  behaviors: new GlyphZBehaviorRegistry(GLYPHZ_BUILT_IN_BEHAVIORS),
  strategies: [GLYPHZ_ANSI_STRATEGY],
});
```

```ts
// glyphz.worker.ts
import { serveGlyphZWorker } from '@glyphz/worker';
import { createDefinitions } from './glyphz-definitions.js';

serveGlyphZWorker(self, createDefinitions());
```

## 3. Keep your fallback, then mount

Render your page's normal content first: a still image, an illustration or nothing at all. GlyphZ never removes or hides
host content, so the fallback stays visible until the scene's first frame is ready:

```ts
import { mount } from '@glyphz/browser';
import { createDefinitions } from './glyphz-definitions.js';

const handle = mount(canvas, {
  definitions: createDefinitions(),
  execution: { createWorker: () => new Worker(new URL('./glyphz.worker.ts', import.meta.url), { type: 'module' }) },
  manifest: new URL('/scenes/my-scene.json', location.href),
  seed: 1982, // required: any integer from 0 to 4294967295; the same seed always gives the same frames
});

handle.ready.then(
  () => fallback.classList.add('is-hidden'),
  () => fallback.classList.remove('is-hidden'),
);
```

Show the fallback again if `state` becomes `error`. The seed is required, and fixing it is what makes the scene
repeatable: pick any constant, or vary it on purpose. Mount after the page has settled (for example on
`requestIdleCallback`) so the scene never competes with your content for the first paint.

## 4. Size the canvas with CSS

Give the canvas a box and fit the picture to it with `object-fit` and `object-position`, matching the manifest's
`viewport.fit` and `anchor`. Reserve the box's size in CSS before the scene loads, so nothing on the page moves when it
appears. `mount()` follows the box's size and the device pixel ratio by itself.

## 5. Serve small assets

The renderer samples artwork at the grid's resolution: a 220-column ANSI scene reads about 440 pixels across. Serve
scene images at roughly twice the widest grid you use, not at print size, and let your build hash their URLs (pass the
hashed URLs through `mount()`'s `assets` option). Turn off your bundler's inlining of small files (Vite's
`build.assetsInlineLimit: 0`): an inlined `data:` URL is not the page's origin, so GlyphZ refuses it.

## 6. Accessibility

- Mark the canvas decorative (`aria-hidden="true"`) and keep the meaning in your page's text.
- Offer a visible pause control wired to `pause()` and `resume()`.
- Reduced motion is followed automatically: under `prefers-reduced-motion` the scene shows a still frame.
- Check text contrast over every lighting state the scene can show.

## 7. Security headers

No `unsafe-eval`, no `blob:` workers and no third-party origins are needed. See
[Compatibility](./compatibility.md#content-security-policy).

## 8. Navigation

Call `handle.dispose()` when the page or component goes away, including on client-side navigation. It terminates the
worker and is safe to call more than once.
