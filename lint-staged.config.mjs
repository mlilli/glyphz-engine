/**
 * lint-staged.config.mjs
 *
 * Runs on the files staged for a commit (from `.husky/pre-commit`). Markdown runs markdownlint
 * then Prettier sequentially, so the two never write the same file at once.
 */

/**
 * Shell-quote a path list for a verbatim command string.
 *
 * @param {readonly string[]} files - Staged file paths
 * @returns {string} The quoted, space-separated list
 */
const quote = (files) => files.map((file) => JSON.stringify(file)).join(' ');

/** @type {import('lint-staged').Configuration} */
const lintStaged = {
	'**/*.{cjs,js,json,mjs,md,ts,yml,yaml}':
		'cspell lint --cache --cache-location .cache/cspell/.cspellcache --no-must-find-files --no-progress',
	'**/*.{cjs,js,mjs,ts}': 'eslint --color --no-error-on-unmatched-pattern --no-warn-ignored --fix --max-warnings=0 --no-cache',
	'**/*.{json,yml,yaml}': 'prettier --write --ignore-path ./.prettierignore --ignore-unknown',
	'**/*.md': (files) => [
		`markdownlint-cli2 --fix ${quote(files)}`,
		`prettier --write --ignore-path ./.prettierignore --ignore-unknown ${quote(files)}`,
	],
};

export default lintStaged;
