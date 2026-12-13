# @glyphz/worker

The worker-safe runtime of GlyphZ. It runs in a dedicated module worker or on the main thread and touches no DOM.

It provides:

- `serveGlyphZWorker(self, { behaviors, strategies })`, the whole body of a host's worker module. It answers the GlyphZ
  protocol and schedules frames with the worker's `requestAnimationFrame`, or timers where it has none.
- `GlyphZRuntime`, which `serveGlyphZWorker` and the main-thread fallback both run, so the two paths produce the same
  logical frames. It initializes a scene, applies input patches at tick boundaries, resizes, pauses for independent
  reasons, shows stills under reduced motion, runs a manual clock, and reports diagnostics with a frame hash. It
  presents at most 30 frames a second, and drops messages from an older generation.
- The protocol: versioned envelopes with a request id and a generation, and error payloads revived into `GlyphZError`
  classes on the host.
- Image limits: the runtime never fetches. The host passes decoded images, each at most 4096 × 4096 pixels and twice
  that for a whole scene.

And it draws cell buffers:

- `rasterizeCells(buffer, cellSize, image)` fills an `ImageData`-shaped image, each cell a `cellSize`-pixel square
  showing its glyph from the buffer's glyph set, with no font and no gaps. ANSI quadrants stay hard-edged; letters,
  Braille dots and halftones blend each pixel by how much of it the glyph covers.
- `GlyphZCanvasPresenter` sizes a canvas to the grid and draws each frame through `createImageData` and `putImageData`,
  reusing one image while the size holds. It accepts an `OffscreenCanvas` or `HTMLCanvasElement` 2D context.

Hosts normally use `mount()` from `@glyphz/browser` rather than this package directly.

## License

Apache-2.0. See <https://github.com/mlilli/glyphz-engine/blob/main/LICENSE.md> and the bundled `NOTICE.md`.
