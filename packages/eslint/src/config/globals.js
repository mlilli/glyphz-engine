/**
 * globals.js
 * Location: packages/eslint/src/config
 *
 * Shared `languageOptions.globals` bundles for the GlyphZ flat-config presets. The `lo*` prefix is
 * short for "languageOptions".
 */

import globals from 'globals';

export const loEcmaGlobals = {
	...globals.es2022,
};

export const loNodeGlobals = {
	...loEcmaGlobals,
	...globals.node,
	// Needed only because `no-undef` stays enabled for non-TS files.
	NodeJS: 'readonly',
};

export const loWorkerGlobals = {
	...loEcmaGlobals,
	...globals.worker,
};

export const loBrowserGlobals = {
	...loEcmaGlobals,
	...globals.browser,
};

export const loTestGlobals = {
	...loNodeGlobals,
	...globals.browser,
};
