# @glyphz/benchmarks

The tinybench performance suite for GlyphZ. Private, never published.

```bash
pnpm bench                                       # run every cell, print the report
pnpm --filter @glyphz/benchmarks bench:write     # also write RESULTS.md
pnpm --filter @glyphz/benchmarks bench --time=50 --warmup=10   # quick smoke run
```

Each density of `fixtures/scenes/night-ridge.json` gets three cells: `advance` (one simulation tick), `render`
(composition plus ANSI quadrant mapping) and `rasterize` (cells to pixels at 6 px per cell). Regenerate `RESULTS.md` on
quiet hardware; numbers from a shared CI runner are not worth committing.
