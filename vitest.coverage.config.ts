/**
 * vitest.coverage.config.ts
 * Location: repository root
 *
 * The coverage exclusions, kept in their own module. Only files with no runtime code of their own
 * are excluded; `types.ts` modules are measured because some hold runtime constants.
 */

export const COVERAGE_EXCLUDE: readonly string[] = [
	'**/*.d.ts',
	'**/*.test.ts',
	'**/dist/**',
	'node_modules/**',
];
