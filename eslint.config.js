/**
 * eslint.config.js
 * Location: repository root
 *
 * Lints the root-level files (configs, `scripts/`, `tests/tooling/`). Each package lints itself with
 * its own tier preset, so `packages/**` and `benchmarks/**` are ignored here.
 */
import { includeIgnoreFile } from '@eslint/config-helpers';
import { base } from '@glyphz/eslint/config';
import { globalIgnores } from 'eslint/config';
import { fileURLToPath } from 'node:url';

const gitignorePath = fileURLToPath(new URL('./.gitignore', import.meta.url));

export default [
	includeIgnoreFile(gitignorePath),
	globalIgnores(['packages/**', 'benchmarks/**', 'docs/**', 'fixtures/**']),
	...base,
];
