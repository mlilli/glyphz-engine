---
'@glyphz/browser': patch
---

Scenes start sooner: `mount` now fetches and decodes all of a scene's images at once instead of one after another, and
starts the worker while they download instead of after.
