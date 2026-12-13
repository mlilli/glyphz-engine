# AGENTS.md — glyphz-engine

Guidance for coding agents working in this repository. Read [`CONTRIBUTING.md`](./CONTRIBUTING.md) first: its Standards
section applies to every change. `CLAUDE.md` points here; keep guidance in this file only.

## Layout

| Path                 | Contents                                                                             |
| -------------------- | ------------------------------------------------------------------------------------ |
| `packages/schema`    | Manifest types, validator, migrations, `toTicks`, error classes. Isomorphic tier.    |
| `packages/core`      | Simulation and rendering mathematics. Isomorphic tier. Re-exports the error classes. |
| `packages/worker`    | Worker-safe runtime. Worker tier.                                                    |
| `packages/browser`   | Main-thread host. Browser tier.                                                      |
| `packages/eslint`    | Lint presets for the tiers. Private.                                                 |
| `fixtures/manifests` | Valid, invalid and future-version manifests, checked by `tests/integration`          |
| `tests/tooling`      | Repository guards (see below)                                                        |
| `tests/integration`  | Cross-package tests run against the fixtures                                         |

## Commands

```bash
pnpm install              # also installs the Git hooks
pnpm typecheck            # packages, scripts and tooling tests
pnpm lint                 # zero warnings
pnpm test                 # all Vitest projects
pnpm test:coverage        # 100% thresholds; what pre-push runs
pnpm build                # tsc --build into each package's dist
pnpm size                 # gzip budgets in .size-limit.json (needs a build)
pnpm lint:markdown && pnpm prettier:check && pnpm cspell
```

## Rules that are easy to break

- **Tiers.** Dependencies point `schema ← core ← worker ← browser`. A new import that points up the chain fails
  `tests/tooling/tierDirection.test.ts`. Each package's `tsconfig.json` `lib` and its ESLint tier preset reject globals
  the tier must not touch.
- **No clocks or randomness in schema or core.** `Date.now`, `new Date()`, `performance.now` and `Math.random` are lint
  errors there. Time arrives as integer ticks; randomness comes from seeded streams.
- **Nothing registers at import.** Every package is `sideEffects: false`, and
  `tests/tooling/sideEffectFreeImports.test.ts` imports each entry to prove it.
- **Manifests are untrusted.** The validator rejects unknown keys, bounds sizes (`GLYPHZ_MANIFEST_LIMITS`), and refuses
  prototype keys. Never accept a manifest field you then ignore: reject it with `UNSUPPORTED_CAPABILITY` until it is
  implemented.
- **Error codes are stable.** Add codes; never change one's meaning. New error classes pin their names with
  `defineErrorName`.
- **Public voice.** No assistant, tool or vendor names in source, docs, package files or commit messages; only this file
  and `CLAUDE.md` are exempt (`tests/tooling/publicVoice.test.ts`).
- **Clean room.** No code, fonts or artwork copied from other projects.
- **Commits.** Small, logical commits with plain messages. Nothing is pushed or published without the maintainer's
  go-ahead.
