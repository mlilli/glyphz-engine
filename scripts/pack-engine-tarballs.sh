#!/usr/bin/env bash
#
# pack-engine-tarballs.sh — build and pack the publishable @glyphz packages, then check each tarball.
#
#     bash scripts/pack-engine-tarballs.sh
#
# Writes `tmp/engine-tarballs/*.tgz` (gitignored). The sibling scene and example repositories install
# the engine FROM these tarballs (their `pnpm-workspace.yaml` overrides point at this directory), so
# run this before every install there that should see engine changes. A tarball is the only artifact
# that shows what npm would serve: only `pnpm pack` applies the `publishConfig` overrides.
#
# Packing the same commit twice gives byte-identical tarballs, so a consumer's lockfile integrity
# hashes stay valid for as long as it pins the same engine commit.
#
# What it checks, per tarball, by reading the PACKED manifest:
#
#   1. `exports` points at `dist`, not `./src/*.ts`   (the publishConfig override applied)
#   2. no `private` field, and `publishConfig` keeps only `access` and `provenance`
#   3. no test files, source maps or tsconfig files
#   4. `LICENSE.md` and `NOTICE.md` are present
#   5. every `@glyphz/*` dependency is a caret range
#
# `@glyphz/eslint` is the exception: it is private (its publication is deferred), ships its presets
# as plain JavaScript with no build, and gets no NOTICE copy, so only checks 3 and 5 and the LICENSE
# part of 4 apply to it. Consumers use it to lint with the engine's own rules.
#
set -uo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1

OUT='tmp/engine-tarballs'
ENGINE_PACKAGES=(schema core worker browser eslint)

if ! command -v pnpm >/dev/null 2>&1; then
	printf '✗ pnpm not found. Run `corepack enable` to get the version package.json pins.\n'
	exit 1
fi

filters=()
for name in "${ENGINE_PACKAGES[@]}"; do
	filters+=(--filter "@glyphz/$name")
done

if ! build_log="$(pnpm exec turbo run build "${filters[@]}" 2>&1)"; then
	printf '%s\n✗ the build failed.\n' "$build_log"
	exit 1
fi

if ! node scripts/sync-licenses.mjs >/dev/null; then
	printf '✗ could not copy LICENSE.md and NOTICE.md into the packages.\n'
	exit 1
fi

rm -rf "$OUT"
mkdir -p "$OUT"

failures=0
for name in "${ENGINE_PACKAGES[@]}"; do
	if ! (cd "packages/$name" && pnpm pack --pack-destination "../../$OUT" >/dev/null); then
		printf '✗ @glyphz/%s: pnpm pack failed.\n' "$name"
		failures=$((failures + 1))
		continue
	fi
done

for tarball in "$OUT"/*.tgz; do
	if ! node - "$tarball" <<'NODE'; then
const { execFileSync } = require('node:child_process');
const tarball = process.argv[2];
const list = execFileSync('tar', ['-tzf', tarball], { encoding: 'utf8' }).split('\n').filter(Boolean);
const manifest = JSON.parse(execFileSync('tar', ['-xzOf', tarball, 'package/package.json'], { encoding: 'utf8' }));
const problems = [];
const isTooling = manifest.name === '@glyphz/eslint';
const exportsText = JSON.stringify(manifest.exports ?? {});
if (!isTooling) {
	if (exportsText.includes('./src/') || !exportsText.includes('./dist/')) problems.push('exports do not point at dist');
	if ('private' in manifest) problems.push('"private" survived packing');
	const leftover = Object.keys(manifest.publishConfig ?? {}).filter((key) => key !== 'access' && key !== 'provenance');
	if (leftover.length > 0) problems.push(`publishConfig keeps ${leftover.join(', ')}`);
	if (!list.includes('package/NOTICE.md')) problems.push('missing package/NOTICE.md');
}
if (!list.includes('package/LICENSE.md')) problems.push('missing package/LICENSE.md');
for (const entry of list) {
	if (/\.test\.|\.map$|tsconfig|\.turbo\//u.test(entry)) problems.push(`unexpected file ${entry}`);
}
for (const [name, range] of Object.entries({ ...manifest.dependencies, ...manifest.peerDependencies })) {
	if (name.startsWith('@glyphz/') && !/^\^\d+\.\d+\.\d+$/u.test(range)) problems.push(`${name} is "${range}", not a caret range`);
}
if (problems.length > 0) {
	console.error(`✗ ${manifest.name}:\n  ${problems.join('\n  ')}`);
	process.exit(1);
}
console.log(`✓ ${manifest.name}@${manifest.version} (${list.length} files)`);
NODE
		failures=$((failures + 1))
	fi
done

if [ "$failures" -gt 0 ]; then
	printf '✗ %d package(s) failed.\n' "$failures"
	exit 1
fi

printf '✓ packed into %s\n' "$OUT"
