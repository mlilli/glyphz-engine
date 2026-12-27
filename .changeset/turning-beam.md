---
'@glyphz/core': minor
---

Add a built-in behavior, `glyphz.light.beam`: a lighthouse's turning beam, seen from the side. It reaches out to one
side, shortens and flares as it swings past the viewer, reaches out to the other side, and dims while it points away.
Its `config` sets the lamp's place, the beam's color, length and spread, the lamp's glow, and the time for a full turn.
It is in `GLYPHZ_BUILT_IN_BEHAVIORS` and exported as `GLYPHZ_BEAM`. A host that registers its own behavior named
`glyphz.light.beam` at version 1 alongside the built-ins must rename or remove it.
