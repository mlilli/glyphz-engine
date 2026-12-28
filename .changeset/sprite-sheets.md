---
'@glyphz/schema': minor
'@glyphz/core': minor
---

Sprite layers now work. A `sprite` source names a sheet, cuts it into equal cells with `columns` and `rows`, and plays
the cells in `frames` at `frameDurationMs` each, looping unless `loop` is `false`. The layer's `frame` property can be
bound to an input, so a door can open and close through its frames. Emissive and shadow masks on a sprite layer are
sheets with the same grid and follow the frame. Before this, a scene with a sprite layer was refused.

`resampleImage` takes an optional region of the source, and `GLYPHZ_MANIFEST_LIMITS` gains `maxSpriteFrames` and
`maxSpriteSheetSide`.
