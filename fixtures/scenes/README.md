# Scene fixtures

Synthetic scenes for the rendering tests. Each is a valid manifest that uses only built-in behaviors.

- `ansi16-bars.json`: sixteen solid bars in the default ANSI 16 palette, so every cell must come back as an exact
  palette color.
- `night-ridge.json`: gradient sky, starfield, drifting haze and a city band bound to the `cityPowered` input, over a
  custom palette with Bayer dithering.

`tests/integration/sceneFixtures.test.ts` renders each one at 80, 120 and 220 columns along a fixed input log and
compares the logical frame hashes with `golden/<scene>.json`. A change to rendering output must update those files on
purpose (`pnpm vitest run --project integration -u`) and say why in the commit. All fixtures are CC0-1.0 test data.
