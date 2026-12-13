/**
 * `@glyphz/schema`: the GlyphZ scene manifest contract. Types, validation and time conversion,
 * isomorphic and dependency-free.
 *
 * @packageDocumentation
 */

export * from './errors/index.js';
export type { GlyphZValidationIssue, GlyphZValidationIssueCode } from './manifest/issues.js';
export { GLYPHZ_MANIFEST_LIMITS } from './manifest/limits.js';
export * from './manifest/types.js';
export { type GlyphZValidationResult, parseManifest, validateManifest, validateRenderingOverrides, validateSurfaceContent } from './manifest/validateManifest.js';
export { GLYPHZ_TICKS_PER_SECOND, toTicks } from './time/toTicks.js';
