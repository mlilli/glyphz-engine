/**
 * The stable, machine-readable error codes. A code never changes meaning once released; messages
 * may be reworded freely.
 *
 * @packageDocumentation
 */

/** A manifest that cannot be loaded: malformed, from a future schema version, or naming an unknown behavior. */
export type GlyphZManifestErrorCode = 'INVALID_MANIFEST' | 'UNKNOWN_BEHAVIOR' | 'UNSUPPORTED_SCHEMA_VERSION';

/** A feature this build does not implement. Raised instead of silently ignoring the request. */
export type GlyphZCapabilityErrorCode = 'UNSUPPORTED_CAPABILITY';

/** An input value or patch that violates the scene's declared inputs. */
export type GlyphZInputErrorCode = 'INVALID_INPUT';

/** A scene resource that could not be fetched or decoded. */
export type GlyphZAssetErrorCode = 'ASSET_LOAD_FAILED';

/** A failure starting or talking to the worker runtime. */
export type GlyphZWorkerErrorCode = 'CANVAS_TRANSFER_FAILED' | 'WORKER_INITIALIZATION_FAILED' | 'WORKER_PROTOCOL_MISMATCH';

/** A failure while the runtime is running, or a call on a disposed runtime. */
export type GlyphZRuntimeErrorCode = 'RENDER_FAILED' | 'RUNTIME_DISPOSED';

/** Every GlyphZ error code. */
export type GlyphZErrorCode =
	| GlyphZAssetErrorCode
	| GlyphZCapabilityErrorCode
	| GlyphZInputErrorCode
	| GlyphZManifestErrorCode
	| GlyphZRuntimeErrorCode
	| GlyphZWorkerErrorCode;
