/**
 * The worker module the browser tests start. Its behavior is picked by the worker's `name`:
 *
 * - `normal` — a real runtime, as a host's worker module would be.
 * - `silent` — never answers.
 * - `mismatch`, `cannot-draw` — answer HELLO wrongly; crash on anything else.
 * - `crash-on-init` — answers HELLO, then throws on INITIALIZE.
 * - `crash-after-ready` — a real runtime that throws shortly after its first frame.
 * - `error-after-ready` — a real runtime that then reports an unsolicited RENDER_FAILED.
 * - `stale-state` — a real runtime that then sends a state change from an older generation.
 */

import { GlyphZBehaviorRegistry } from '@glyphz/core';
import { GLYPHZ_BUILT_IN_BEHAVIORS } from '@glyphz/core/behaviors';
import { GLYPHZ_ANSI_STRATEGY } from '@glyphz/core/renderers/ansi';
import { envelope, type GlyphZHostMessage, type GlyphZWorkerScope, serveGlyphZWorker } from '@glyphz/worker';

const scope = self as unknown as { readonly name: string } & GlyphZWorkerScope;
const mode = scope.name;
const AFTER_READY_MS = 50;

if (mode === 'mismatch' || mode === 'cannot-draw' || mode === 'crash-on-init') {
	scope.addEventListener('message', (event) => {
		const message = event.data as GlyphZHostMessage;

		if (message.type !== 'HELLO') {
			throw new Error(`The ${mode} test worker refuses ${message.type}.`);
		}
		scope.postMessage(envelope('HELLO_ACK', { canDraw: mode !== 'cannot-draw', protocolVersion: mode === 'mismatch' ? 2 : 1 }, message.requestId, message.generation));
	});
} else if (mode !== 'silent') {
	serveGlyphZWorker(scope, { behaviors: new GlyphZBehaviorRegistry(GLYPHZ_BUILT_IN_BEHAVIORS), strategies: [GLYPHZ_ANSI_STRATEGY] });
	scope.addEventListener('message', (event) => {
		const message = event.data as GlyphZHostMessage;

		if (message.type !== 'INITIALIZE') {
			return;
		}
		scope.setTimeout(() => {
			if (mode === 'crash-after-ready') {
				throw new Error('The test worker crashed after its first frame.');
			}
			if (mode === 'error-after-ready') {
				scope.postMessage(envelope('ERROR', { code: 'RENDER_FAILED', message: 'The test worker lost its context.' }, 0, message.generation));
			}
			if (mode === 'stale-state') {
				scope.postMessage(envelope('STATE_CHANGED', { state: 'paused' }, 0, message.generation - 1));
			}
		}, AFTER_READY_MS);
	});
}
