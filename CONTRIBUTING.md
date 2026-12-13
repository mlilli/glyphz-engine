# Contributing

Thank you for your interest in **GlyphZ**. This is a solo-maintained project, and it runs on a simple model:

- **Issues are welcome from everyone**: bug reports, feature requests, and usage questions.
- **Pull requests are accepted from collaborators only.** That is a GitHub repository setting, so if you are not a
  collaborator the way in is an issue.
- **Every merge is my call.** I review each change personally, and nothing lands without that approval.

GlyphZ is licensed under [Apache 2.0](./LICENSE.md). Unless you state otherwise, anything you submit for inclusion is
offered under those same terms; see [`NOTICE.md`](./NOTICE.md).

## Issues

Blank issues are disabled; pick the template that fits.

- **Bug report**: include the package and version, where it runs (browser main thread, Web Worker, Node), a minimal
  reproduction (ideally a scene manifest), and expected vs. actual behavior.
- **Feature request**: describe the problem rather than the solution, and what you do today instead.
- **Security problem**: never a public issue. Follow [`SECURITY.md`](./SECURITY.md).

## Pull requests (collaborators)

1. **Agree on the approach first.** For anything beyond a typo or a clear bug with a tight reproduction, start from an
   issue. A green build is necessary but not sufficient: a change can be declined because it does not fit the
   architecture or the roadmap.
2. **Set up.** `corepack enable`, then `pnpm install`. Node comes from [`.nvmrc`](./.nvmrc) and pnpm from the
   `packageManager` field. The install also sets up the Git hooks.
3. **Run the gates CI runs** ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)):

   ```bash
   pnpm typecheck
   pnpm lint
   pnpm lint:markdown
   pnpm prettier:check
   pnpm cspell
   pnpm test:coverage
   pnpm build
   pnpm size
   ```

4. **Add a changeset** for any user-visible change to a published package: `pnpm changeset` (see
   [`.changeset/README.md`](./.changeset/README.md)).
5. **Open the PR against `main`** and fill in the template.

## Standards

CI or review holds every change to these. Most are enforced by the shared ESLint presets in
[`packages/eslint`](./packages/eslint/README.md) and the root configs.

- **Runtime tiers.** `@glyphz/schema` and `@glyphz/core` are isomorphic: no DOM, no canvas, no network, no timers, no
  clocks and no unseeded randomness. `@glyphz/worker` may use Canvas 2D and `OffscreenCanvas` but not the DOM.
  `@glyphz/browser` owns the main thread. A package never depends on a package in a higher tier (schema ← core ← worker
  ← browser). The lint presets, each package's TypeScript `lib`, and the tooling tests enforce this.
- **Determinism.** Given the same manifest, seed and tick-indexed inputs, core produces the same frames. Time reaches
  core only as whole ticks.
- **Strict TypeScript.** `strict` plus `noUncheckedIndexedAccess`, `noImplicitOverride` and no unused locals
  ([`tsconfig.base.json`](./tsconfig.base.json)); no `any`, no non-null assertions, `import type` for types.
- **Lint clean, zero warnings.** Every `eslint-disable` needs a `-- reason`; fixing the cause beats disabling the rule.
- **Small files.** At most 500 lines per source file and two classes per file. Split the file rather than disable the
  rule.
- **100% unit coverage.** Vitest thresholds are 100% for branches, functions, lines and statements. A genuinely
  untestable path gets a `/* v8 ignore */` with a reason, never a lowered threshold.
- **Bundle budgets.** Each entry point has a gzipped size budget in [`.size-limit.json`](./.size-limit.json); raising
  one needs a reason in the PR.
- **Formatting.** TypeScript and JavaScript are formatted by ESLint's stylistic rules (tabs, single quotes); Prettier
  formats Markdown, JSON and YAML.
- **Spelling.** American English, checked by cspell.
- **Docs.** TSDoc on every export. Package READMEs ship to npm, so they use absolute URLs.
- **Clean room.** Contribute only code and assets you have the right to license under Apache-2.0.

## Code of conduct

Participation here is covered by [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md), the Contributor Covenant 2.1, adopted
unmodified.
