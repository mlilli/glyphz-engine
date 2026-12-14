---
'@glyphz/schema': minor
'@glyphz/core': minor
---

Add brightness color matching. Set `rendering.colorMatching: 'brightness'` in a manifest, or pass `colorMatching` to
`setRendering`, and each sample takes the palette color at its own brightness instead of the nearest color: the palette
is ranked from darkest to lightest and the scene's tones spread over every step. With a one-hue palette, such as a
phosphor ramp from black to amber, any scene renders monochrome, and a host can switch the hue live by changing the
palette. The default, `nearest`, is unchanged, so existing scenes render exactly as before.
