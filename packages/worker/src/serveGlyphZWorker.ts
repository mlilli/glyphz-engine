/**
 * Runs a {@link GlyphZRuntime} inside a dedicated module worker.
 *
 * @remarks
 * A host writes a small worker module of its own, because behaviors and rendering strategies are
 * code and cannot be sent as messages:
 *
 * ```ts
 * // glyphz.worker.ts
 * serveGlyphZWorker(self, { behaviors: new GlyphZBehaviorRegistry(GLYPHZ_BUILT_IN_BEHAVIORS), strategies: [GLYPHZ_ANSI_STRATEGY] });
 * ```
 *
 * and passes `createWorker: () => new Worker(new URL('./glyphz.worker.ts', import.meta.url), { type: 'module' })`
 * to `mount()`. The bundler emits the worker as a same-origin file, so no blob URL or CSP change is
 * needed.
 *
 * @packageDocumentation
 */

import type { GlyphZBehaviorRegistry, GlyphZRenderingStrategy } from '@glyphz/core';

import type { GlyphZRuntimeMessage } from './protocol.js';

import { GLYPHZ_FRAME_INTERVAL_MS, GlyphZRuntime } from './GlyphZRuntime.js';

/** The parts of a dedicated worker's global scope the runtime uses. */
export interface GlyphZWorkerScope {
	addEventListener(type: 'message', listener: (event: { readonly data: unknown }) => void): void;
	readonly cancelAnimationFrame?: (handle: number) => void;
	clearTimeout(handle: ReturnType<typeof setTimeout>): void;
	readonly performance: { now(): number };
	postMessage(message: unknown): void;
	readonly requestAnimationFrame?: (callback: () => void) => number;
	setTimeout(callback: () => void, delayMs: number): ReturnType<typeof setTimeout>;
}

/** What the worker module registers. */
export interface GlyphZWorkerDefinitions {
	readonly behaviors?: GlyphZBehaviorRegistry;
	readonly strategies: readonly GlyphZRenderingStrategy[];
}

/**
 * Start answering protocol messages in this worker.
 *
 * @param scope - The worker's global scope (`self`)
 * @param definitions - The behaviors and strategies its scenes may use
 * @returns The runtime, for tests
 */
export function serveGlyphZWorker(scope: GlyphZWorkerScope, definitions: GlyphZWorkerDefinitions): GlyphZRuntime {
	const runtime = new GlyphZRuntime({
		behaviors: definitions.behaviors,
		executionPath: 'worker',
		now: () => scope.performance.now(),
		post: (message: GlyphZRuntimeMessage) => {
			scope.postMessage(message);
		},
		requestFrame: (callback) => {
			const { cancelAnimationFrame, requestAnimationFrame } = scope;

			if (requestAnimationFrame !== undefined && cancelAnimationFrame !== undefined) {
				const handle = requestAnimationFrame.call(scope, callback);

				return () => {
					cancelAnimationFrame.call(scope, handle);
				};
			}
			const handle = scope.setTimeout(callback, GLYPHZ_FRAME_INTERVAL_MS);

			return () => {
				scope.clearTimeout(handle);
			};
		},
		strategies: definitions.strategies,
	});

	scope.addEventListener('message', (event) => {
		void runtime.receive(event.data);
	});

	return runtime;
}
