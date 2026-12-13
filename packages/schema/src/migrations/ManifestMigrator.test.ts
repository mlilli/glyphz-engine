import { describe, expect, it } from 'vitest';

import { defaultManifestMigrator, GlyphZManifestMigrator } from './index.js';

const VERSION_ONE = {
	id: 'scene',
	layers: [],
	metadata: { license: 'CC0-1.0', title: 'Scene' },
	rendering: { grid: { columns: 80 }, presentation: 'ascii' },
	schemaVersion: 1,
	viewport: { aspectRatio: 1, coordinateSpace: 'normalized', fit: 'contain' },
};

describe('GlyphZManifestMigrator', () => {
	it('passes a current-version manifest straight to validation', () => {
		expect(defaultManifestMigrator.migrate(VERSION_ONE)).toBe(VERSION_ONE);
	});

	it.each([[null], [[1]], [{ schemaVersion: '1' }], [{ schemaVersion: 2 }]])('lets validation report unreadable input %j', (document) => {
		expect(() => defaultManifestMigrator.migrate(document)).toThrow(expect.objectContaining({ name: 'GlyphZManifestError' }));
	});

	it('runs steps in order on copies, stamps each version, and validates the result', () => {
		const seen: unknown[] = [];
		const migrator = new GlyphZManifestMigrator({ targetVersion: 3, validate: (document) => document as never })
			.register(1, (document) => {
				seen.push(document);

				return { ...document, stepOne: true };
			})
			.register(2, ({ stepOne, ...rest }) => ({ ...rest, seen: stepOne }));
		const input = Object.freeze({ schemaVersion: 1, title: 'old' });

		expect(migrator.migrate(input)).toEqual({ schemaVersion: 3, seen: true, title: 'old' });
		expect(seen).toEqual([input]);
		expect(seen[0]).not.toBe(input);
	});

	it('validates the migrated document with the current schema by default', () => {
		const migrator = new GlyphZManifestMigrator({ targetVersion: 2 }).register(1, (document) => ({ ...document }));

		expect(() => migrator.migrate(VERSION_ONE)).toThrow(expect.objectContaining({ code: 'UNSUPPORTED_SCHEMA_VERSION' }));
	});

	it('sends version 0 and below to validation', () => {
		expect(() => defaultManifestMigrator.migrate({ ...VERSION_ONE, schemaVersion: 0 })).toThrow(expect.objectContaining({ code: 'INVALID_MANIFEST' }));
	});

	it('reports a missing step', () => {
		expect(() => new GlyphZManifestMigrator({ targetVersion: 3 }).migrate({ schemaVersion: 1 })).toThrow(/No migration from schema version 1 to 2/u);
	});

	it('refuses to register a step twice', () => {
		const migrator = new GlyphZManifestMigrator({ targetVersion: 2 }).register(1, (document) => ({ ...document }));

		expect(() => migrator.register(1, (document) => ({ ...document }))).toThrow(expect.objectContaining({ code: 'INVALID_MANIFEST' }));
	});
});
