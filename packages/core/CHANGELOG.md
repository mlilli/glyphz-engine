# @glyphz/core

## 0.4.0

### Minor Changes

- 9adde7f: Sprite layers now work. A `sprite` source names a sheet, cuts it into equal cells with `columns` and `rows`,
  and plays the cells in `frames` at `frameDurationMs` each, looping unless `loop` is `false`. The layer's `frame`
  property can be bound to an input, so a door can open and close through its frames. Emissive and shadow masks on a
  sprite layer are sheets with the same grid and follow the frame. Before this, a scene with a sprite layer was refused.

  `resampleImage` takes an optional region of the source, and `GLYPHZ_MANIFEST_LIMITS` gains `maxSpriteFrames` and
  `maxSpriteSheetSide`.

### Patch Changes

- Updated dependencies [9adde7f]
  - @glyphz/schema@0.3.0

## 0.3.0

### Minor Changes

- 97a5889: Add a built-in behavior, `glyphz.light.beam`: a lighthouse's turning beam, seen from the side. It reaches out
  to one side, shortens and flares as it swings past the viewer, reaches out to the other side, and dims while it points
  away. Its `config` sets the lamp's place, the beam's color, length and spread, the lamp's glow, and the time for a
  full turn. It is in `GLYPHZ_BUILT_IN_BEHAVIORS` and exported as `GLYPHZ_BEAM`. A host that registers its own behavior
  named `glyphz.light.beam` at version 1 alongside the built-ins must rename or remove it.

## 0.2.0

### Minor Changes

- bc7e86d: Add brightness color matching. Set `rendering.colorMatching: 'brightness'` in a manifest, or pass
  `colorMatching` to `setRendering`, and each sample takes the palette color at its own brightness instead of the
  nearest color: the palette is ranked from darkest to lightest and the scene's tones spread over every step. With a
  one-hue palette, such as a phosphor ramp from black to amber, any scene renders monochrome, and a host can switch the
  hue live by changing the palette. The default, `nearest`, is unchanged, so existing scenes render exactly as before.

### Patch Changes

- Updated dependencies [bc7e86d]
  - @glyphz/schema@0.2.0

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
  - @glyphz/schema@0.1.0
