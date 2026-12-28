# @glyphz/core

The deterministic heart of GlyphZ: simulation and rendering mathematics with no DOM, canvas, clocks or unseeded
randomness, so the same manifest, seed and inputs always produce the same frames.

## Entry points

| Import                              | Contents                                                                                                                                                                                                                                 |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@glyphz/core`                      | `GlyphZScene`, lighting, the fixed-step tick accumulator, seeded random streams, the behavior registry, inputs and bindings, palettes, Bayer dithering, cell and sample buffers, and the error model (re-exported from `@glyphz/schema`) |
| `@glyphz/core/renderers/ansi`       | `GLYPHZ_ANSI_STRATEGY`: ANSI quadrant cells (16 two-color masks per cell) over any palette                                                                                                                                               |
| `@glyphz/core/renderers/ascii`      | `GLYPHZ_ASCII_STRATEGY`: printable ASCII from an 8 × 8 font, by brightness ramp or by shape matching                                                                                                                                     |
| `@glyphz/core/renderers/binary`     | `GLYPHZ_BINARY_STRATEGY`: `0` and `1` digits, or hexadecimal digits by brightness                                                                                                                                                        |
| `@glyphz/core/renderers/braille`    | `GLYPHZ_BRAILLE_STRATEGY`: 2 × 4 Braille dot cells, lit dots or a split at the cell’s contrast                                                                                                                                           |
| `@glyphz/core/renderers/pixel`      | `GLYPHZ_PIXEL_STRATEGY`: one solid cell per sample in the nearest palette color                                                                                                                                                          |
| `@glyphz/core/renderers/custom`     | `GLYPHZ_CUSTOM_STRATEGY` (halftone glyphs) and `createGlyphZCustomStrategy()` for any glyph set                                                                                                                                          |
| `@glyphz/core/renderers/unfiltered` | `GLYPHZ_UNFILTERED_STRATEGY`: the scene’s own colors, one solid cell per sample, no palette                                                                                                                                              |
| `@glyphz/core/behaviors`            | The built-in behaviors: `glyphz.procedural.gradient`, `glyphz.procedural.starfield`, `glyphz.light.beam`, `glyphz.particles.code-bits`, `glyphz.particles.signal-rings`, `glyphz.particles.snow` and `glyphz.motion.drift`               |

Rendering strategies and behaviors are passed in, so a bundle carries only the ones a host uses. A scene can switch
between the strategies it was given at run time with `GlyphZScene.setRendering()`.

## Example

```ts
import { GlyphZBehaviorRegistry, GlyphZScene } from '@glyphz/core';
import { GLYPHZ_BUILT_IN_BEHAVIORS } from '@glyphz/core/behaviors';
import { GLYPHZ_ANSI_STRATEGY } from '@glyphz/core/renderers/ansi';

const scene = new GlyphZScene(manifest, {
  behaviors: new GlyphZBehaviorRegistry(GLYPHZ_BUILT_IN_BEHAVIORS),
  seed: 1982,
  strategies: [GLYPHZ_ANSI_STRATEGY],
});
const cells = scene.createCellBuffer(120);

scene.setInputs({ cityPowered: false }); // applied at the next tick
scene.advance(1); // one 60 Hz tick
scene.render(cells); // glyph indices plus foreground and background colors per cell
```

## Lighting

A manifest's `environment` gives the hour of the day (a fixed hour, a cycle of scene time, or a host input) and light
keyframes by hour: ambient light, directional light and a factor for emissive light. Values interpolate between
keyframes, across midnight too. A layer's `material` says whether it is lit (all but surface layers, by default), which
mask glows (`emissive`) and which mask blocks directional light (`shadow`). `emissiveIntensity` is bindable, so an input
such as `cityPowered` can fade lights on and off. A material's `opacityByHour` fades a layer with the hour, by the same
interpolation, so day and night versions of one painting can blend over it. Under reduced motion a cycle holds its start
hour.

## Sprites

A `sprite` layer plays a sheet: one image cut into equal cells by `columns` and `rows`. `frames` lists the cells to play
in order (every cell once, by default), `frameDurationMs` sets the pace and `loop: false` holds the last frame. The
frame follows from the tick, so every browser shows the same one at the same moment. Without a duration the sprite holds
its first frame.

```json
{ "type": "sprite", "asset": "gull", "columns": 4, "frames": [0, 1, 2, 3, 2, 1], "frameDurationMs": 120 }
```

Bind the layer's `frame` property to choose the frame from an input instead: a position in the playing order, rounded
and kept in range. With a transition, a door swings open and shut through the frames between. An emissive or shadow mask
on a sprite layer is a sheet with the same grid, so light follows the frame. A sheet that does not divide evenly into
its grid is refused before the scene starts.

## Behaviors and inputs

A behavior may read inputs it declares with `reads`, each with the type it needs; the scene refuses a manifest whose
inputs don't match before it starts. In `update`, `changed(name)` says whether an input changed at that tick's boundary
through `setInputs`. Initial values, `replaceInputs` snapshots and changes applied at once under reduced motion never
count, so a one-shot cue such as a counter input (`signalPulseSequence: 17`) is not replayed when a scene is restored.
`glyphz.particles.signal-rings` uses both: a boolean input runs steady rings and each change to a number input sends a
burst. `glyphz.particles.snow` reads a 0–1 intensity that sets how many flakes show and how strong its haze is; flakes
take up a change when they start again at the top, so snow thickens by falling.

`glyphz.light.beam` draws a lighthouse's turning beam in a procedural layer. Its `config` places the lamp (`originX`,
`originY`) and sets the beam's `length`, `spread`, `glow`, `color` and `periodMs`, the time for a full turn. The angle
follows from the tick, so every browser shows the beam in the same place at the same moment.

## Determinism contract

- Time is whole 60 Hz ticks. `GlyphZTickAccumulator` turns wall-clock time into ticks and caps catch-up at 15 per call.
- Input changes are checked as a whole when set and take effect at the next tick boundary; `replaceInputs` hydrates a
  snapshot with no transitions. Under reduced motion changes apply at once and running transitions finish.
- Random numbers come only from `GlyphZRandom` (Mulberry32 over a 32-bit state). Each behavior instance gets its own
  stream, seeded by FNV-1a over the scene seed's four little-endian bytes followed by the instance id's UTF-8 bytes. The
  generator, the hash and the stream derivation are frozen: changing any of them changes every scene, so it needs a new
  major version.
- Rendering never feeds back into state: behaviors change state only in `initialize` and `update`, and `draw` and
  `evaluate` get no random stream.
- Color matching uses the "redmean" weighted RGB distance, in arithmetic only, and ties go to the lower palette index.
  With `colorMatching: 'brightness'`, colors are ranked by BT.601 luma (ties keep palette order) and each sample takes
  the step at its own luma, so a one-hue palette renders any scene monochrome.
- Light directions use `sinCosDegrees`, built from addition, multiplication and division, not `Math.sin` and `Math.cos`,
  which may differ in the last bit between engines.

## License

Apache-2.0. See <https://github.com/mlilli/glyphz-engine/blob/main/LICENSE.md> and the bundled `NOTICE.md`.
