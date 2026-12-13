import type { GlyphZBinding, GlyphZEasing } from '@glyphz/schema';

import { describe, expect, it } from 'vitest';

import { bindingTarget, ease, GlyphZBindingTrack } from './GlyphZBindingTrack.js';

const powerBinding = (durationMs: number, easing: GlyphZEasing = 'linear'): GlyphZBinding => ({
	id: 'power',
	mapping: { false: 0, true: 1 },
	source: 'cityPowered',
	target: { layer: 'city', property: 'opacity' },
	transition: { durationMs, easing, interrupt: 'continue-from-current' },
});

describe('ease', () => {
	it.each<GlyphZEasing>(['ease-in', 'ease-in-out', 'ease-out', 'linear'])('%s runs from 0 to 1', (easing) => {
		expect(ease(easing, 0)).toBe(0);
		expect(ease(easing, 1)).toBe(1);
	});

	it('shapes the middle of the curve', () => {
		expect(ease('linear', 0.25)).toBe(0.25);
		expect(ease('ease-in', 0.5)).toBe(0.125);
		expect(ease('ease-out', 0.5)).toBe(0.875);
		expect(ease('ease-in-out', 0.25)).toBe(0.0625);
		expect(ease('ease-in-out', 0.5)).toBe(0.5);
		expect(ease('ease-in-out', 0.75)).toBe(0.9375);
	});
});

describe('bindingTarget', () => {
	it('maps through the mapping, or passes numbers through', () => {
		expect(bindingTarget(powerBinding(0), true)).toBe(1);
		expect(bindingTarget(powerBinding(0), false)).toBe(0);
		expect(bindingTarget({ id: 'n', source: 'weather', target: { layer: 'l', property: 'opacity' } }, 0.4)).toBe(0.4);
	});

	it('maps a value missing from the mapping to 0', () => {
		expect(bindingTarget({ ...powerBinding(0), mapping: { true: 1 } }, false)).toBe(0);
	});
});

describe('GlyphZBindingTrack', () => {
	it('starts at its target with no transition', () => {
		const track = new GlyphZBindingTrack(powerBinding(1000), true);

		expect(track.valueAt(0)).toBe(1);
		expect(track.valueAt(1000)).toBe(1);
	});

	it('transitions over whole ticks from the tick a change lands on', () => {
		const track = new GlyphZBindingTrack(powerBinding(1000), false);

		track.start(true, 10);
		expect(track.valueAt(10)).toBe(0);
		expect(track.valueAt(25)).toBe(0.25);
		expect(track.valueAt(40)).toBe(0.5);
		expect(track.valueAt(70)).toBe(1);
		expect(track.valueAt(500)).toBe(1);
	});

	it('continues an interrupted transition from its current value', () => {
		const track = new GlyphZBindingTrack(powerBinding(1000), false);

		track.start(true, 0);
		expect(track.valueAt(30)).toBe(0.5);
		track.start(false, 30);
		expect(track.valueAt(30)).toBe(0.5);
		expect(track.valueAt(60)).toBe(0.25);
		expect(track.valueAt(90)).toBe(0);
	});

	it('applies eased progress', () => {
		const track = new GlyphZBindingTrack(powerBinding(1000, 'ease-in'), false);

		track.start(true, 0);
		expect(track.valueAt(30)).toBe(0.125);
	});

	it('jumps when the binding has no transition or a zero duration', () => {
		const instant = new GlyphZBindingTrack({ ...powerBinding(0), transition: undefined }, false);
		const zero = new GlyphZBindingTrack(powerBinding(0), false);

		instant.start(true, 5);
		zero.start(true, 5);
		expect(instant.valueAt(5)).toBe(1);
		expect(zero.valueAt(5)).toBe(1);
	});

	it('settles without a transition', () => {
		const track = new GlyphZBindingTrack(powerBinding(1000), false);

		track.start(true, 0);
		track.settle(false);
		expect(track.valueAt(1)).toBe(0);
	});
});
