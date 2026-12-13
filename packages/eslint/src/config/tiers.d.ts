/** Type declarations for `tiers.js`, so the TypeScript tests import it with real types. */

import type { Linter } from 'eslint';

export declare const DOM_GLOBALS: readonly string[];
export declare const WORKER_FORBIDDEN_GLOBALS: readonly string[];
export declare const ISOMORPHIC_FORBIDDEN_GLOBALS: readonly string[];
export declare const NONDETERMINISTIC_PROPERTIES: readonly { readonly message: string; readonly object: string; readonly property: string }[];
export declare const isomorphicBoundaryRules: Linter.RulesRecord;
export declare const workerSafeBoundaryRules: Linter.RulesRecord;
export declare const isomorphic: Linter.Config[];
export declare const workerSafe: Linter.Config[];
export declare const browser: Linter.Config[];
