import { GlyphZManifestError } from '@glyphz/schema';
import { describe, expect, it } from 'vitest';

import { type GlyphZAnyBehavior, GlyphZBehaviorRegistry } from './GlyphZBehaviorRegistry.js';

const behavior = (type: string, version: number): GlyphZAnyBehavior => ({
	configure: () => undefined,
	initialize: () => undefined,
	type,
	version,
});

describe('GlyphZBehaviorRegistry', () => {
	it('registers and resolves by type and version', () => {
		const first = behavior('test.alpha', 1);
		const second = behavior('test.alpha', 2);
		const registry = new GlyphZBehaviorRegistry([first]).register(second);

		expect(registry.resolve('test.alpha', 1)).toBe(first);
		expect(registry.resolve('test.alpha', 2)).toBe(second);
		expect(registry.has('test.alpha', 2)).toBe(true);
		expect(registry.has('test.alpha', 3)).toBe(false);
		expect(new GlyphZBehaviorRegistry().has('test.alpha', 1)).toBe(false);
	});

	it('refuses a duplicate registration', () => {
		const registry = new GlyphZBehaviorRegistry([behavior('test.alpha', 1)]);

		expect(() => registry.register(behavior('test.alpha', 1))).toThrow("'test.alpha@1' is already registered");
	});

	it('reports an unregistered behavior as UNKNOWN_BEHAVIOR', () => {
		const resolve = (): unknown => new GlyphZBehaviorRegistry().resolve('test.missing', 4);

		expect(resolve).toThrow(GlyphZManifestError);
		expect(resolve).toThrow("No behavior 'test.missing' version 4 is registered.");
		try {
			resolve();
		} catch (error) {
			expect((error as GlyphZManifestError).code).toBe('UNKNOWN_BEHAVIOR');
		}
	});
});
