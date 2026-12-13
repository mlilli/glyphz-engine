# Security Policy

## Supported versions

Security fixes land on the **latest released version** of each `@glyphz/*` package only, with no back-porting to older
versions: pin a version you have reviewed, and upgrade to pick up fixes. While the major version is 0, a minor release
may also contain breaking changes; the changelog says what to change.

## Reporting a vulnerability

**Please do not open a public GitHub issue for security problems.** Public disclosure before a fix is available puts
every consumer at risk.

Report privately through **GitHub Security Advisories**: the "Report a vulnerability" button under this repository's
**Security** tab, or directly at <https://github.com/mlilli/glyphz-engine/security/advisories/new>.

Please include the affected package and version (or commit), the runtime (browser main thread, Web Worker, Node), a
minimal reproduction or proof of concept, and the impact you believe it has. A scene manifest that triggers the problem
is the most useful reproduction.

## What to expect

This is a solo-maintained project, so there is no guaranteed response time, but security reports come first. You can
expect an acknowledgment, a good-faith assessment of severity, a fix once the problem is confirmed, and credit in the
advisory if you would like it (or anonymity if you prefer).

## Scope

In scope: the `@glyphz/*` packages in this repository, which is the code a consumer ships. Scene manifests are treated
as untrusted input, so a manifest that makes validation or rendering execute code, read memory it should not, or consume
unbounded resources is in scope.

## Dependency policy

- **Release-age quarantine.** pnpm installs no version younger than 7 days (`minimumReleaseAge` in
  [`pnpm-workspace.yaml`](./pnpm-workspace.yaml)), and Dependabot waits the same 7 days before proposing one. To let a
  security fix through sooner, exempt that one exact version under `minimumReleaseAgeExclude`, with the advisory ID in a
  comment, and delete the entry once the version is older than the quarantine.
- **Overrides** carry an upper major bound and must match something in the lockfile.
- **Install scripts** run only for dependencies listed under `allowBuilds`.
- **Weekly audit.** [`.github/workflows/audit.yml`](./.github/workflows/audit.yml) runs `pnpm audit` every week.

### Accepted advisories

`pnpm audit` passes only when every advisory against a resolved version is fixed or listed under
`auditConfig.ignoreGhsas` in [`pnpm-workspace.yaml`](./pnpm-workspace.yaml), next to the reason it is accepted. Every
accepted advisory is in development tooling and none reaches a published package:

- **GHSA-238p-pmpm-9mq7** (katex, low): reached through the Markdown linter, which never renders math.
- **GHSA-g3hv-75wg-m249** and **GHSA-c859-jr93-m5j4** (minimatch, moderate): reached through typedoc, which uses neither
  affected feature and cannot move to the patched major yet.
