/**
 * Shared filesystem helpers for the tooling guards.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Absolute path of the repository root. */
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/** Directories the walkers never enter: dependencies, build output, caches and VCS metadata. */
export const SKIPPED_DIRECTORIES: ReadonlySet<string> = new Set([
	'.cache',
	'.git',
	'.pnpm-store',
	'.turbo',
	'coverage',
	'dist',
	'node_modules',
	'test-results',
	'tmp',
]);

const BINARY_EXTENSIONS: ReadonlySet<string> = new Set(['.gif', '.ico', '.jpeg', '.jpg', '.otf', '.pdf', '.png', '.tgz', '.ttf', '.webp', '.woff', '.woff2', '.zip']);

/** Whether a path names a binary file that text scans should skip. */
export function isBinaryPath(path: string): boolean {
	return BINARY_EXTENSIONS.has(extname(path).toLowerCase());
}

/** Every file under `directory`, relative to the repository root, skipping {@link SKIPPED_DIRECTORIES}. */
export function walkRepoFiles(directory: string = REPO_ROOT): readonly string[] {
	const files: string[] = [];

	for (const entry of readdirSync(directory, { withFileTypes: true })) {
		const entryPath = join(directory, entry.name);

		if (entry.isDirectory()) {
			if (!SKIPPED_DIRECTORIES.has(entry.name)) {
				files.push(...walkRepoFiles(entryPath));
			}
		} else if (entry.isFile()) {
			files.push(relative(REPO_ROOT, entryPath));
		}
	}

	return files;
}

/** Read a repository file as UTF-8. */
export function readRepoFile(path: string): string {
	return readFileSync(resolve(REPO_ROOT, path), 'utf8');
}

/** The subset of `package.json` the guards read. */
export interface PackageManifest {
	readonly author?: string;
	readonly bugs?: { readonly url?: string };
	readonly dependencies?: Readonly<Record<string, string>>;
	readonly devDependencies?: Readonly<Record<string, string>>;
	readonly exports?: Readonly<Record<string, unknown>>;
	readonly files?: readonly string[];
	readonly homepage?: string;
	readonly keywords?: readonly string[];
	readonly license?: string;
	readonly name?: string;
	readonly peerDependencies?: Readonly<Record<string, string>>;
	readonly private?: boolean;
	readonly publishConfig?: { readonly access?: string; readonly exports?: Readonly<Record<string, unknown>> };
	readonly repository?: { readonly directory?: string; readonly type?: string; readonly url?: string };
	readonly sideEffects?: boolean;
}

/** Directory names under `packages/` that hold a `package.json`, sorted. */
export function packageDirectories(): readonly string[] {
	return readdirSync(resolve(REPO_ROOT, 'packages'))
		.filter((name) => existsSync(resolve(REPO_ROOT, 'packages', name, 'package.json')))
		.sort();
}

/** The parsed `package.json` of `packages/<name>`. */
export function manifestOf(name: string): PackageManifest {
	return JSON.parse(readRepoFile(`packages/${name}/package.json`)) as PackageManifest;
}

/** The string targets inside an `exports` value (a string or a conditions object). */
export function exportTargets(value: unknown): readonly string[] {
	if (typeof value === 'string') {
		return [value];
	}
	if (value !== null && typeof value === 'object') {
		return Object.values(value).filter((entry): entry is string => typeof entry === 'string');
	}

	return [];
}

/** Every non-test TypeScript source file under `directory`, as absolute paths. */
export function sourceFiles(directory: string): readonly string[] {
	if (!existsSync(directory)) {
		return [];
	}

	return readdirSync(directory, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') && !entry.name.endsWith('.d.ts'))
		.map((entry) => join(entry.parentPath, entry.name))
		.sort();
}

/**
 * The GlyphZ runtime tiers, lowest first. A package may depend only on packages of a lower rank.
 * `@glyphz/eslint` is development tooling and may only be a dev dependency.
 */
export const TIER_ORDER: readonly string[] = ['schema', 'core', 'worker', 'browser'];

/** Packages published to npm. `eslint` stays private for now. */
export const PUBLISHED_PACKAGES: readonly string[] = ['browser', 'core', 'schema', 'worker'];
