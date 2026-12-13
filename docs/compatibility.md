# Compatibility

What GlyphZ needs from its environment, and what has actually been verified. "Verified" means a test or a person ran it;
anything else is stated as a requirement, not a claim.

## Runtimes

| Environment                                   | Status                                                                                                                                                                |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chromium (Playwright) and Google Chrome       | **Verified automatically.** The browser tests run every push in real Chromium: worker and main-thread paths, frame hashes compared across both                        |
| WebKit (Playwright), the engine behind Safari | **Verified automatically.** The same browser tests run every push in Playwright's WebKit build. Safari on macOS was also checked by hand on mikelilli.com, 2026-12-12 |
| Firefox (Playwright)                          | **Verified automatically.** The same browser tests run every push in Playwright's Firefox build. Firefox on macOS was also checked by hand, 2026-12-12                |
| Mobile Safari, Chrome for Android             | **Not yet verified on devices.** Layouts were checked at phone widths in desktop browsers only                                                                        |
| Node.js (version in `.nvmrc`)                 | **Verified automatically.** Every published entry point imports from the packed tarballs; `@glyphz/schema` and `@glyphz/core` run their full test suites under Node   |

## What the browser host uses

`@glyphz/browser` needs ES modules, `fetch`, `createImageBitmap`, `ResizeObserver`, `IntersectionObserver`,
`matchMedia`, `requestAnimationFrame` and a 2D canvas context. The worker path additionally needs module workers,
`OffscreenCanvas` and `HTMLCanvasElement.transferControlToOffscreen()`; where any of these is missing, or the worker
does not answer its probe, the same runtime runs on the main thread instead (see the `@glyphz/browser` README).

The published JavaScript targets the newest ECMAScript syntax and is not transpiled. A host that supports older browsers
compiles it with its own bundler.

## Content Security Policy

GlyphZ needs no `unsafe-eval`, no `unsafe-inline` script and no `blob:` workers. The worker is the host's own module on
its own origin, and every manifest and image must be same-origin, so a policy of `default-src 'self'` (or
`script-src 'self'` and `worker-src 'self'`) is enough. `img-src` and `connect-src` must allow the origin the scene's
assets are served from.

## Not yet covered

- Mobile Safari and Chrome for Android on real devices.
- Timing results in [`benchmarks/RESULTS.md`](../benchmarks/RESULTS.md) come from one development machine; they show
  relative cost between modes, not performance guarantees.
