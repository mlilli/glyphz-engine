import { describe, expect, it, vi } from 'vitest';

import { workerChannel } from './channels.js';

/** An event target standing in for a Worker, to drive its error events directly. */
const fakeWorker = (): { posted: unknown[] } & Worker => {
	const posted: unknown[] = [];

	return Object.assign(new EventTarget(), {
		posted,
		postMessage: (message: unknown) => {
			posted.push(message);
		},
		terminate: vi.fn(),
	}) as unknown as { posted: unknown[] } & Worker;
};

describe('workerChannel', () => {
	it.each([
		['an uncaught error', new ErrorEvent('error', { cancelable: true, message: 'boom' }), 'boom'],
		['an unreadable message', new MessageEvent('messageerror', { cancelable: true }), 'could not be deserialized'],
	])('reports %s as a worker failure and suppresses the default', (_label, event, detail) => {
		const worker = fakeWorker();
		const failure = vi.fn();

		workerChannel(worker, { failure, message: vi.fn() });
		worker.dispatchEvent(event);
		expect(event.defaultPrevented).toBe(true);
		expect(failure).toHaveBeenCalledWith(expect.objectContaining({ code: 'WORKER_INITIALIZATION_FAILED', message: expect.stringContaining(detail) as string }));
	});

	it('stops listening and terminates on close', () => {
		const worker = fakeWorker();
		const { terminate } = worker as unknown as { terminate: ReturnType<typeof vi.fn> };
		const message = vi.fn();
		const channel = workerChannel(worker, { failure: vi.fn(), message });

		channel.post({ generation: 0, payload: {}, protocolVersion: 1, requestId: 1, type: 'GET_DIAGNOSTICS' });
		expect(worker.posted).toHaveLength(1);
		worker.dispatchEvent(new MessageEvent('message', { data: { type: 'ACK' } }));
		channel.close();
		worker.dispatchEvent(new MessageEvent('message', { data: { type: 'ACK' } }));
		expect(message).toHaveBeenCalledOnce();
		expect(terminate).toHaveBeenCalledOnce();
	});
});
