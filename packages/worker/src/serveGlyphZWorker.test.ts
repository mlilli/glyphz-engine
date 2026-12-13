import { GLYPHZ_ANSI_STRATEGY } from '@glyphz/core/renderers/ansi';
import { describe, expect, it } from 'vitest';

import { GLYPHZ_FRAME_INTERVAL_MS } from './GlyphZRuntime.js';
import { envelope } from './protocol.js';
import { type GlyphZWorkerScope, serveGlyphZWorker } from './serveGlyphZWorker.js';

const MANIFEST = {
	id: 'served',
	layers: [{ id: 'sky', source: { color: '#000080', type: 'solid' }, transform: { height: 1, width: 1, x: 0, y: 0 } }],
	metadata: { license: 'CC0-1.0', title: 'Served' },
	rendering: { grid: { columns: 4 }, presentation: 'ansi' },
	schemaVersion: 1,
	viewport: { aspectRatio: 2, coordinateSpace: 'normalized', fit: 'cover' },
};

/** A worker scope stand-in. */
class FakeScope implements GlyphZWorkerScope {
	readonly calls: string[] = [];

	listener: ((event: { readonly data: unknown }) => void) | undefined;

	readonly performance = { now: (): number => 5 };

	readonly posted: unknown[] = [];

	addEventListener(type: 'message', listener: (event: { readonly data: unknown }) => void): void {
		expect(type).toBe('message');
		this.listener = listener;
	}

	clearTimeout(handle: ReturnType<typeof setTimeout>): void {
		this.calls.push(`clearTimeout ${String(handle)}`);
	}

	postMessage(message: unknown): void {
		this.posted.push(message);
	}

	setTimeout(_callback: () => void, delayMs: number): ReturnType<typeof setTimeout> {
		this.calls.push(`setTimeout ${String(delayMs)}`);

		return 7;
	}
}

const canvas = {
	getContext: () => ({
		canvas: { height: 0, width: 0 },
		createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4), height, width }),
		putImageData: (): undefined => undefined,
	}),
	height: 0,
	width: 0,
};

const start = async (scope: FakeScope): Promise<void> => {
	const runtime = serveGlyphZWorker(scope, { strategies: [GLYPHZ_ANSI_STRATEGY] });

	scope.listener?.({
		data: envelope(
			'INITIALIZE',
			{
				canvas,
				clock: { initialTick: 0, mode: 'realtime' },
				images: {},
				inputs: {},
				manifest: MANIFEST,
				reducedMotion: false,
				seed: 1,
				suspension: [],
				viewport: { height: 20, width: 40 },
			},
			1,
			1,
		),
	});
	await runtime.receive(undefined);
	scope.listener?.({ data: envelope('SET_SUSPENSION', { reasons: ['user'] }, 2, 1) });
	await runtime.receive(undefined);
};

describe('serveGlyphZWorker', () => {
	it('answers messages through postMessage and schedules frames with timers when there is no rAF', async () => {
		const scope = new FakeScope();

		await start(scope);
		expect(scope.posted.map((message) => (message as { type: string }).type)).toEqual(['STATE_CHANGED', 'READY', 'STATE_CHANGED', 'ACK']);
		expect(scope.calls).toEqual([`setTimeout ${String(GLYPHZ_FRAME_INTERVAL_MS)}`, 'clearTimeout 7']);
	});

	it('uses requestAnimationFrame when the worker has it', async () => {
		const scope = new FakeScope();
		const calls: string[] = [];

		Object.assign(scope, {
			cancelAnimationFrame(this: unknown, handle: number) {
				expect(this).toBe(scope);
				calls.push(`cancel ${String(handle)}`);
			},
			requestAnimationFrame(this: unknown) {
				expect(this).toBe(scope);
				calls.push('request');

				return 3;
			},
		});
		await start(scope);
		expect(calls).toEqual(['request', 'cancel 3']);
		expect(scope.calls).toEqual([]);
	});
});
