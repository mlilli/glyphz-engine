#!/usr/bin/env bash
#
# verify-tarball-imports.sh — install the packed engine tarballs and import every published subpath.
#
#     bash scripts/pack-engine-tarballs.sh
#     bash scripts/verify-tarball-imports.sh            # scratch directory defaults to a fresh temp dir
#     SCRATCH=~/somewhere bash scripts/verify-tarball-imports.sh
#
# ── What this proves that nothing else does ──────────────────────────────────
#
# `pack-engine-tarballs.sh` reads manifests and walks the relative-import graph inside each tarball.
# Both checks are static. Neither can tell that a published entry point actually evaluates: a bad
# `exports` condition, an ESM/CJS mismatch, an `exports` entry pointing at `./src/index.ts` (which npm
# installs happily and Node cannot load), or a top-level statement that throws under Node all survive
# every static check and fail here.
#
# The engine has no third-party runtime dependencies, so the install needs nothing from the registry.
#
set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)" || exit 1
TARBALLS="$REPO/tmp/engine-tarballs"
SCRATCH="${SCRATCH:-$(mktemp -d "${TMPDIR:-/tmp}/glyphz-tarball-check.XXXXXX")}"

# Refuse to put the scratch app inside the repository: its install tree is churn nobody wants.
case "$(cd "$(dirname "$SCRATCH")" 2>/dev/null && pwd)/$(basename "$SCRATCH")" in
	"$REPO"/*)
		printf '✗ SCRATCH (%s) is inside the repository. Pick a path outside it.\n' "$SCRATCH"
		exit 1
		;;
esac

if ! command -v npm >/dev/null 2>&1; then
	printf '✗ npm not found.\n'
	exit 1
fi

if [ ! -d "$TARBALLS" ] || [ -z "$(find "$TARBALLS" -name '*.tgz' -print -quit 2>/dev/null)" ]; then
	printf '✗ no tarballs in %s\n  Run `bash scripts/pack-engine-tarballs.sh` first.\n' "$TARBALLS"
	exit 1
fi

# Every subpath a consumer could import, read from the PACKED manifests: what a consumer gets, not the
# workspace manifests, which could list a subpath that never shipped. Private packages are skipped.
SUBPATHS="$(
	for tarball in "$TARBALLS"/*.tgz; do
		tar xzOf "$tarball" package/package.json | node -e '
			let raw = "";

			process.stdin.on("data", (chunk) => { raw += chunk; });
			process.stdin.on("end", () => {
				const manifest = JSON.parse(raw);

				if (manifest.private === true) {
					return;
				}
				for (const subpath of Object.keys(manifest.exports ?? {})) {
					process.stdout.write(`${manifest.name}${subpath === "." ? "" : subpath.slice(1)}\n`);
				}
			});
		'
	done | sort
)"

# The publishable tarballs: a private package (the lint presets) is never installed by a consumer.
PUBLIC_TARBALLS=()
for tarball in "$TARBALLS"/*.tgz; do
	if [ "$(tar xzOf "$tarball" package/package.json | node -e 'let r="";process.stdin.on("data",(c)=>{r+=c;});process.stdin.on("end",()=>{process.stdout.write(String(JSON.parse(r).private===true));});')" = false ]; then
		PUBLIC_TARBALLS+=("$tarball")
	fi
done

printf '→ %s importable subpaths in %s publishable tarballs\n' "$(printf '%s\n' "$SUBPATHS" | grep -c .)" "${#PUBLIC_TARBALLS[@]}"

rm -rf "$SCRATCH"
mkdir -p "$SCRATCH"
cd "$SCRATCH" || exit 1
printf '{\n  "name": "glyphz-tarball-check",\n  "private": true,\n  "type": "module",\n  "version": "0.0.0"\n}\n' >package.json

if ! install_log="$(npm install --no-audit --no-fund --offline "${PUBLIC_TARBALLS[@]}" 2>&1)"; then
	printf '✗ npm install failed. Full output:\n\n%s\n' "$install_log"
	exit 1
fi

FAILED=0

while IFS= read -r subpath; do
	[ -n "$subpath" ] || continue
	if error="$(node --input-type=module -e "await import('$subpath');" 2>&1)"; then
		printf '  ✓ %s\n' "$subpath"
	else
		printf '  ✗ %s\n' "$subpath"
		printf '%s\n' "$error" | sed 's/^/        /' | head -6
		FAILED=$((FAILED + 1))
	fi
done <<<"$SUBPATHS"

if [ "$FAILED" -gt 0 ]; then
	printf '✗ %s subpath(s) do not load from a real install. The install tree is left at %s.\n' "$FAILED" "$SCRATCH"
	exit 1
fi

rm -rf "$SCRATCH"
printf '✓ every published subpath loads from a real npm install.\n'
