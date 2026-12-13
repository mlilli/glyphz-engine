/**
 * `@glyphz/browser`: the main-thread host. {@link mount} starts a scene on a canvas, in a module
 * worker when possible and on the main thread otherwise, and returns a handle to control it.
 *
 * @packageDocumentation
 */

export { GLYPHZ_DEFAULT_PROBE_TIMEOUT_MS, type GlyphZExecutionMode, type GlyphZHandle, type GlyphZMountOptions, mount } from './mount.js';
export type { GlyphZDiagnostics, GlyphZLifecycleState, GlyphZSuspensionReason, GlyphZViewport, GlyphZWorkerDefinitions } from '@glyphz/worker';
