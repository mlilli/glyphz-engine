/** Type declarations for the `@glyphz/eslint/config` barrel. */

import type { Linter } from 'eslint';

export declare const base: Linter.Config[];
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
