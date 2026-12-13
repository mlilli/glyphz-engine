/**
 * index.js
 * Location: packages/eslint/src/config
 *
 * Barrel for the `@glyphz/eslint/config` subpath export.
 *
 * @example
 *   // packages/core/eslint.config.js
 *   import { isomorphic } from '@glyphz/eslint/config';
 *   export default isomorphic;
 */

export { base } from './base.js';
export {
	browser,
	DOM_GLOBALS,
	isomorphic,
	ISOMORPHIC_FORBIDDEN_GLOBALS,
	isomorphicBoundaryRules,
	NONDETERMINISTIC_PROPERTIES,
	WORKER_FORBIDDEN_GLOBALS,
	workerSafe,
	workerSafeBoundaryRules,
} from './tiers.js';
