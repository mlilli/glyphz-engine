# @glyphz/browser

## 0.1.4

### Patch Changes

- Updated dependencies [9adde7f]
  - @glyphz/schema@0.3.0
  - @glyphz/core@0.4.0
  - @glyphz/worker@0.1.3

## 0.1.3

### Patch Changes

- Updated dependencies [97a5889]
  - @glyphz/core@0.3.0
  - @glyphz/worker@0.1.2

## 0.1.2

### Patch Changes

- 15b5b97: Scenes start sooner: `mount` now fetches and decodes all of a scene's images at once instead of one after
  another, and starts the worker while they download instead of after.

## 0.1.1

### Patch Changes

- Updated dependencies [bc7e86d]
  - @glyphz/schema@0.2.0
  - @glyphz/core@0.2.0
  - @glyphz/worker@0.1.1

## 0.1.0

### Minor Changes

- ac13823: Initial release.

  GlyphZ renders deterministic, animated character-cell scenes to a canvas from a versioned scene manifest: ANSI
  quadrant blocks, ASCII, binary, Braille, pixel art, custom glyph sets and unfiltered color. Scenes run in a module
  worker on a transferred `OffscreenCanvas` where the browser allows it, and on the main thread otherwise.

  - `@glyphz/schema`: the manifest types, a strict validator that reports every problem with its path, and migrations.
  - `@glyphz/core`: seeded simulation, layers, lighting by time of day, input bindings, dynamic surfaces, built-in
    behaviors and seven rendering strategies, each on its own subpath.
  - `@glyphz/worker`: the runtime and message protocol for the worker or the main thread.
  - `@glyphz/browser`: `mount()`, with worker probing, fallback, sizing, pause, reduced motion and disposal.

### Patch Changes

- Updated dependencies [ac13823]
  - @glyphz/core@0.1.0
  - @glyphz/schema@0.1.0
  - @glyphz/worker@0.1.0
