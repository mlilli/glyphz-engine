import type { GlyphZViewport } from '@glyphz/worker';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { GlyphZPageSignals } from './GlyphZPageSignals.js';

/** A controllable `prefers-reduced-motion` query. */
const fakeMedia = (matches: boolean): MediaQueryList & { set(value: boolean): void } => {
	const target = new EventTarget();
	const media = Object.assign(target, {
		matches,
		set: (value: boolean) => {
			media.matches = value;
			target.dispatchEvent(new Event('change'));
		},
	});

	return media as unknown as MediaQueryList & { set(value: boolean): void };
};

const handlers = () => ({ resize: vi.fn<(viewport: GlyphZViewport) => void>(), update: vi.fn<() => void>() });

const canvas = (): HTMLCanvasElement => {
	const element = document.createElement('canvas');

	element.style.cssText = 'display:block;width:200px;height:100px';
	document.body.append(element);

	return element;
};

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	document.body.replaceChildren();
});

describe('GlyphZPageSignals', () => {
	it('follows prefers-reduced-motion until set explicitly', () => {
		const media = fakeMedia(false);
		const spy = handlers();

		vi.stubGlobal('matchMedia', () => media);
		const signals = new GlyphZPageSignals(canvas(), spy, undefined);

		expect(signals.reducedMotion).toBe(false);
		media.set(true);
		expect(signals.reducedMotion).toBe(true);
		expect(spy.update).toHaveBeenCalledOnce();
		signals.setReducedMotion(false);
		media.set(true);
		expect(signals.reducedMotion).toBe(false);
		expect(spy.update).toHaveBeenCalledTimes(2);
		signals.dispose();
		media.set(false);
		expect(spy.update).toHaveBeenCalledTimes(2);
	});

	it('reports the tab being hidden', () => {
		const spy = handlers();
		const signals = new GlyphZPageSignals(canvas(), spy, false);

		vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
		document.dispatchEvent(new Event('visibilitychange'));
		expect(spy.update).toHaveBeenCalledOnce();
		expect(signals.suspension).toEqual(['hidden']);
		signals.setUserPaused(true);
		signals.setUserPaused(true);
		expect(signals.suspension).toEqual(['hidden', 'user']);
		expect(spy.update).toHaveBeenCalledTimes(2);
		signals.dispose();
		document.dispatchEvent(new Event('visibilitychange'));
		expect(spy.update).toHaveBeenCalledTimes(2);
	});

	it('reports size changes and follows a replacement canvas', async () => {
		const spy = handlers();
		const first = canvas();
		const signals = new GlyphZPageSignals(first, spy, false);

		await vi.waitFor(() => {
			expect(spy.resize).toHaveBeenCalled();
		});
		const second = canvas();

		second.style.width = '300px';
		signals.retarget(second);
		spy.resize.mockClear();
		first.style.width = '50px';
		second.style.width = '320px';
		await vi.waitFor(() => {
			expect(spy.resize).toHaveBeenLastCalledWith(expect.objectContaining({ width: 320 }));
		});
		expect(signals.viewport).toMatchObject({ devicePixelRatio, height: 100, width: 320 });
		signals.dispose();
	});

	it('works without matchMedia, IntersectionObserver or ResizeObserver', () => {
		vi.stubGlobal('matchMedia', undefined);
		vi.stubGlobal('IntersectionObserver', undefined);
		vi.stubGlobal('ResizeObserver', undefined);
		const signals = new GlyphZPageSignals(canvas(), handlers(), undefined);

		expect(signals.reducedMotion).toBe(false);
		expect(signals.suspension).toEqual([]);
		signals.retarget(canvas());
		signals.dispose();
	});
});
