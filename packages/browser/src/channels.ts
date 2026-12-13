/**
 * The two ways the host talks to a runtime: through a module worker, or to one on the main thread.
 *
 * @remarks
 * Both carry the same protocol messages. The main-thread channel delivers replies in a microtask, so
 * the host sees the same asynchronous ordering on both paths.
 *
 * @packageDocumentation
 */

import { GlyphZWorkerError } from '@glyphz/schema';
import { type GlyphZHostMessage, GlyphZRuntime, type GlyphZRuntimeMessage, type GlyphZWorkerDefinitions } from '@glyphz/worker';

/** Where replies and failures go. */
export interface GlyphZChannelListener {
	/** The channel broke: the worker threw, or a message could not be read. */
	failure(error: GlyphZWorkerError): void;
	message(message: GlyphZRuntimeMessage): void;
}

/** A connection to one runtime. */
export interface GlyphZChannel {
	/** Release the connection. A worker is terminated. */
	close(): void;
	readonly executionPath: 'main-thread' | 'worker';
	post(message: GlyphZHostMessage, transfer?: readonly Transferable[]): void;
}

/**
 * Talk to a runtime in a module worker.
 *
 * @param worker - A worker whose module called `serveGlyphZWorker`
 * @param listener - Receives replies and failures
 * @returns The channel
 */
export function workerChannel(worker: Worker, listener: GlyphZChannelListener): GlyphZChannel {
	const onMessage = (event: MessageEvent<unknown>): void => {
		listener.message(event.data as GlyphZRuntimeMessage);
	};
	const onError = (event: ErrorEvent | MessageEvent): void => {
		event.preventDefault();
		const detail = event instanceof ErrorEvent ? event.message : 'a message could not be deserialized';

		listener.failure(new GlyphZWorkerError('WORKER_INITIALIZATION_FAILED', `The GlyphZ worker failed: ${detail}.`));
	};

	worker.addEventListener('message', onMessage);
	worker.addEventListener('error', onError);
	worker.addEventListener('messageerror', onError);

	return {
		close: () => {
			worker.removeEventListener('message', onMessage);
			worker.removeEventListener('error', onError);
			worker.removeEventListener('messageerror', onError);
			worker.terminate();
		},
		executionPath: 'worker',
		post: (message, transfer = []) => {
			worker.postMessage(message, [...transfer]);
		},
	};
}

/**
 * Run a runtime on the main thread.
 *
 * @param definitions - The behaviors and strategies its scenes may use
 * @param listener - Receives replies
 * @returns The channel
 */
export function mainThreadChannel(definitions: GlyphZWorkerDefinitions, listener: GlyphZChannelListener): GlyphZChannel {
	const runtime = new GlyphZRuntime({
		behaviors: definitions.behaviors,
		executionPath: 'main-thread',
		now: () => performance.now(),
		post: (message) => {
			queueMicrotask(() => {
				listener.message(message);
			});
		},
		requestFrame: (callback) => {
			const handle = requestAnimationFrame(callback);

			return () => {
				cancelAnimationFrame(handle);
			};
		},
		strategies: definitions.strategies,
	});

	return {
		close: () => undefined,
		executionPath: 'main-thread',
		post: (message) => {
			void runtime.receive(message);
		},
	};
}
