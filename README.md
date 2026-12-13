# GlyphZ Engine

GlyphZ is a deterministic, framework-independent TypeScript engine for animated character-cell scenes: ANSI quadrant and
block art, ASCII, Braille, pixel art and custom glyph sets, rendered to a canvas from a serializable scene manifest.
Scenes run in a Web Worker on a transferred `OffscreenCanvas` where the browser supports it, and on the main thread
where it does not.

## Packages

| Package                                           | Runs in               | Contents                                                                                                                          |
| ------------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| [`@glyphz/schema`](./packages/schema/README.md)   | Anywhere              | Scene manifest types, a strict validator for untrusted manifests, migrations, millisecond-to-tick conversion, and the error model |
| [`@glyphz/core`](./packages/core/README.md)       | Anywhere              | Deterministic simulation and rendering mathematics; re-exports the error model                                                    |
| [`@glyphz/worker`](./packages/worker/README.md)   | Worker or main thread | The worker-safe runtime: Canvas 2D rasterization and scheduling                                                                   |
| [`@glyphz/browser`](./packages/browser/README.md) | Main thread           | The host: `mount()`, canvas lifecycle, capability probing and fallback                                                            |
| [`@glyphz/eslint`](./packages/eslint/README.md)   | Development           | The lint presets that enforce the runtime tiers (internal)                                                                        |

Dependencies point one way only: `schema ← core ← worker ← browser`. Nothing in a lower tier imports a higher one.

## Install

```bash
pnpm add @glyphz/schema @glyphz/core @glyphz/worker @glyphz/browser
```

## Mount a scene

```ts
import { GlyphZBehaviorRegistry } from '@glyphz/core';
import { GLYPHZ_BUILT_IN_BEHAVIORS } from '@glyphz/core/behaviors';
import { GLYPHZ_ANSI_STRATEGY } from '@glyphz/core/renderers/ansi';
import { mount } from '@glyphz/browser';

const handle = mount(canvas, {
  definitions: { behaviors: new GlyphZBehaviorRegistry(GLYPHZ_BUILT_IN_BEHAVIORS), strategies: [GLYPHZ_ANSI_STRATEGY] },
  execution: { createWorker: () => new Worker(new URL('./glyphz.worker.ts', import.meta.url), { type: 'module' }) },
  manifest: new URL('/scenes/my-scene.json', location.href),
  seed: 1982,
});

await handle.ready; // the first frame is on the canvas
```

The worker module registers the same behaviors and strategies with `serveGlyphZWorker` from `@glyphz/worker`. The
[integration guide](./docs/integration-guide.md) walks through a production setup: fallbacks, sizing, asset URLs,
accessibility, security headers and navigation. [Compatibility](./docs/compatibility.md) lists what each browser needs
and what has been verified.

## Validate a manifest

```ts
import { parseManifest, validateManifest } from '@glyphz/schema';

const result = validateManifest(JSON.parse(text));

if (!result.ok) {
  for (const issue of result.issues) console.warn(issue.path, issue.code, issue.message);
}

// Or throw a GlyphZManifestError listing every issue:
const manifest = parseManifest(JSON.parse(text));
```

## Develop

```bash
corepack enable
pnpm install
pnpm test:coverage
```

Node comes from [`.nvmrc`](./.nvmrc) and pnpm from the `packageManager` field. [`CONTRIBUTING.md`](./CONTRIBUTING.md)
lists every gate CI runs and the standards behind them.

## License

[Apache-2.0](./LICENSE.md). See [`NOTICE.md`](./NOTICE.md) for the trademark and contribution terms.
