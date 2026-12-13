<!--
Pull requests are accepted from collaborators only (a GitHub repository setting). See CONTRIBUTING.md; if you are
not a collaborator, open an issue first.

CI already enforces typecheck, lint, Markdown lint, Prettier, cspell, 100% unit coverage, the build and the bundle-size
budgets. The checklist below covers only what CI cannot see.
-->

# What changed, and why

## How it was verified

<!-- Name the commands you ran and what they said. -->

---

## Things CI cannot check

- [ ] **If this touched a `pnpm-workspace.yaml` override**, the range still carries an upper major bound and the
      lockfile was re-resolved.
- [ ] **If this changed a published entry point**, its `.size-limit.json` budget and `publishConfig.exports` entry were
      updated with it.
- [ ] **If this changed the manifest schema**, the fixtures in `fixtures/manifests/` cover the new rule, and a change to
      an existing field comes with a migration.
- [ ] **If this is a user-visible change to a published package**, it carries a changeset (`pnpm changeset`).
- [ ] **If this added a guard**, it was run against a deliberately broken tree and observed to fail.

## Breaking changes

<!-- Delete if none. Otherwise: what breaks, and what a consumer has to change. -->
