/**
 * eslint.config.js
 * Location: packages/eslint
 *
 * This tooling package lints itself with the `base` preset through a relative import, so it never
 * resolves its own package name.
 */
import base from './src/config/base.js';

export default base;
