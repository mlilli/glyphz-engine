/**
 * eslint.config.js
 * Location: benchmarks
 *
 * Node-only tooling: the harness uses `node:` builtins, `process` and `console`, which the base
 * preset permits. It is never bundled or published.
 */
import { base } from '@glyphz/eslint/config';

export default base;
