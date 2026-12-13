/**
 * `@glyphz/worker`: the worker-safe runtime. One {@link GlyphZRuntime} drives a scene from protocol
 * messages, in a dedicated module worker ({@link serveGlyphZWorker}) or on the main thread.
 *
 * @remarks
 * Also exports the protocol types and helpers the browser host uses, the font-free quadrant
 * rasterizer and the Canvas 2D presenter.
 *
 * @packageDocumentation
 */

export {
	GLYPHZ_MAX_IMAGE_PIXELS,
	GLYPHZ_MAX_SCENE_IMAGE_PIXELS,
	type GlyphZBitmapReader,
	type GlyphZProvidedImage,
	readBitmap,
	resolveImages,
} from './GlyphZAssetLoader.js';
export { type GlyphZCanvasContext, GlyphZCanvasPresenter } from './GlyphZCanvasPresenter.js';
export { GLYPHZ_FRAME_INTERVAL_MS, GLYPHZ_MAX_CANVAS_SIDE, GLYPHZ_MAX_CLOCK_SPEED, GlyphZRuntime, type GlyphZRuntimeEnvironment } from './GlyphZRuntime.js';
export {
	envelope,
	GLYPHZ_PROTOCOL_VERSION,
	type GlyphZClockMode,
	type GlyphZDiagnostics,
	type GlyphZEnvelope,
	type GlyphZErrorPayload,
	type GlyphZHostMessage,
	type GlyphZHostMessages,
	type GlyphZInitializePayload,
	type GlyphZLifecycleState,
	type GlyphZRuntimeMessage,
	type GlyphZRuntimeMessages,
	type GlyphZSuspensionReason,
	type GlyphZViewport,
	isHostMessage,
	reviveError,
	serializeError,
} from './protocol.js';
export { drawOverlays, type GlyphZOverlayCache } from './drawOverlays.js';
export { rasterizeCells, rasterSize } from './rasterizeCells.js';
export { type GlyphZWorkerDefinitions, type GlyphZWorkerScope, serveGlyphZWorker } from './serveGlyphZWorker.js';
