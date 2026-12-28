import { describe, expect, it } from 'vitest';

import { GlyphZManifestError } from '../errors/GlyphZManifestError.js';
import { GLYPHZ_MANIFEST_LIMITS } from './limits.js';
import { GLYPHZ_PRESENTATION_MAPPINGS } from './types.js';
import { parseManifest, validateManifest, validateRenderingOverrides, validateSurfaceContent } from './validateManifest.js';

type Json = Record<string, unknown>;

const clone = <Value>(value: Value): Value => JSON.parse(JSON.stringify(value)) as Value;

/** The smallest valid manifest. */
const MINIMAL: Json = {
	id: 'minimal-scene',
	layers: [{ id: 'sky', source: { color: '#102030', type: 'solid' }, transform: { height: 1, width: 1, x: 0, y: 0 } }],
	metadata: { license: 'CC0-1.0', title: 'Minimal' },
	rendering: { grid: { columns: 80 }, presentation: 'ansi' },
	schemaVersion: 1,
	viewport: { aspectRatio: 2.4, coordinateSpace: 'normalized', fit: 'cover' },
};

/** A valid manifest that uses every version 1 section and optional field. */
const FULL: Json = {
	assets: { mountains: { height: 512, src: 'images/mountains.png', type: 'image', width: 1024 }, remote: { src: 'https://example.com/a.png', type: 'image' } },
	behaviors: [{ config: { coverage: 0.35, layers: [1, 'two', null, true, { deep: [] }] }, id: 'cloud-bank', type: 'glyphz.environment.cloud-field', version: 1 }],
	bindings: [
		{
			id: 'city-power',
			mapping: { false: 0, true: 1 },
			source: 'cityPowered',
			target: { layer: 'city', property: 'emissiveIntensity' },
			transition: { durationMs: 3000, easing: 'ease-in-out', interrupt: 'continue-from-current' },
		},
		{ id: 'snow', source: 'weatherIntensity', target: { layer: 'clouds', property: 'opacity' } },
		{ id: 'mood', mapping: { calm: 0, storm: 1 }, source: 'mood', target: { layer: 'clouds', property: 'opacity' } },
	],
	extensions: { 'example.studio': { selection: ['city'] } },
	id: 'full-scene',
	inputs: {
		cityPowered: { default: true, type: 'boolean' },
		label: { default: 'hello', type: 'string' },
		mood: { default: 'calm', enum: ['calm', 'storm'], type: 'string' },
		weatherIntensity: { default: 0, maximum: 1, minimum: 0, type: 'number' },
	},
	layers: [
		{ blend: 'normal', depth: 0, id: 'mountains', opacity: 1, renderGroup: 'backdrop', source: { asset: 'mountains', type: 'image' }, transform: { height: 1, width: 1, x: 0, y: 0 }, visible: true },
		{ id: 'city', source: { asset: 'remote', columns: 4, frameDurationMs: 120, frames: [0, 1, 7, 1], loop: false, rows: 2, type: 'sprite' }, transform: { height: 0.2, width: 0.3, x: -0.1, y: 1.2 } },
		{ behaviors: ['cloud-bank'], id: 'clouds', source: { behavior: 'cloud-bank', type: 'procedural' }, transform: { height: 0.4, width: 1, x: 0, y: 0 } },
	],
	metadata: { author: 'Example Author', description: 'Every section.', license: 'CC0-1.0', title: 'Full' },
	palettes: { 'graphite-cyan': { colors: ['#000000', '#00FFFF'] } },
	rendering: {
		dithering: { algorithm: 'bayer', intensity: 0.35 },
		grid: { adaptive: true, columns: 220 },
		mapping: 'quadrant',
		palette: 'graphite-cyan',
		presentation: 'ansi',
		resolutionEvolution: {
			durationMs: 4500,
			keyframes: [
				{ columns: 110, progress: 0 },
				{ columns: 140, progress: 0.25 },
				{ columns: 160, progress: 0.5 },
				{ columns: 190, progress: 0.75 },
				{ columns: 220, progress: 1 },
			],
		},
	},
	schemaVersion: 1,
	viewport: { anchor: { x: 0.72, y: 0.5 }, aspectRatio: 2.4, coordinateSpace: 'normalized', fit: 'cover' },
};

/** Apply `edit` to a copy of `base` and return the issues as `CODE path` strings. */
const issuesAfter = (edit: (manifest: Json) => void, base: Json = FULL): readonly string[] => {
	const manifest = clone(base);

	edit(manifest);
	const result = validateManifest(manifest);

	return result.ok ? [] : result.issues.map((issue) => `${issue.code} ${issue.path}`);
};

const issuesOf = (document: unknown): readonly string[] => {
	const result = validateManifest(document);

	return result.ok ? [] : result.issues.map((issue) => `${issue.code} ${issue.path}`);
};

const at = (manifest: Json, key: string): Json => manifest[key] as Json;
const first = (manifest: Json, key: string): Json => (manifest[key] as Json[])[0] as Json;

describe('validateManifest: valid documents', () => {
	it('accepts the minimal manifest and returns it unchanged', () => {
		const result = validateManifest(MINIMAL);

		expect(result).toEqual({ issues: [], manifest: MINIMAL, ok: true });
	});

	it('accepts a manifest using every version 1 section', () => {
		expect(issuesOf(FULL)).toEqual([]);
	});
});

describe('validateManifest: document and version', () => {
	it.each([[null], [[]], ['text']])('rejects a non-object document (%j)', (document: unknown) => {
		expect(issuesOf(document)).toEqual(['TYPE ']);
	});

	it('requires schemaVersion and stops', () => {
		expect(issuesAfter((m) => delete m['schemaVersion'])).toEqual(['REQUIRED /schemaVersion']);
	});

	it.each([[0, 'RANGE'], [1.5, 'TYPE'], ['1', 'TYPE']])('rejects schemaVersion %s', (version, code) => {
		expect(issuesAfter((m) => (m['schemaVersion'] = version))).toEqual([`${String(code)} /schemaVersion`]);
	});

	it('rejects a future schema version without reading the rest', () => {
		expect(issuesOf({ schemaVersion: 2, unexpected: true })).toEqual(['UNSUPPORTED_SCHEMA_VERSION /schemaVersion']);
	});

	it('reports missing required sections, unknown keys and reserved sections', () => {
		expect(issuesOf({ 'a/b~c': 1, presets: {}, schemaVersion: 1, timelines: [] })).toEqual([
			'REQUIRED /id',
			'REQUIRED /layers',
			'REQUIRED /metadata',
			'REQUIRED /rendering',
			'REQUIRED /viewport',
			'UNKNOWN_KEY /a~1b~0c',
			'UNSUPPORTED_CAPABILITY /presets',
			'UNSUPPORTED_CAPABILITY /timelines',
		]);
	});

	it.each(['metadata', 'viewport', 'rendering'])('reports a %s section that is not an object as TYPE', (section) => {
		expect(issuesAfter((m) => (m[section] = 'text'))).toEqual([`TYPE /${section}`]);
	});
});

describe('validateManifest: ids and strings', () => {
	it.each([
		['Bad_Id', 'FORMAT /id'],
		['a'.repeat(65), 'FORMAT /id'],
		['', 'FORMAT /id'],
		[7, 'TYPE /id'],
		['x'.repeat(GLYPHZ_MANIFEST_LIMITS.maxStringLength + 1), 'LIMIT /id'],
	])('rejects id %j', (id, issue) => {
		expect(issuesAfter((m) => (m['id'] = id))).toEqual([issue]);
	});

	it('checks metadata fields', () => {
		expect(issuesAfter((m) => (m['metadata'] = { author: 3, description: '', extra: 1, title: 'T' }))).toEqual([
			'REQUIRED /metadata/license',
			'UNKNOWN_KEY /metadata/extra',
			'TYPE /metadata/license',
			'TYPE /metadata/author',
			'FORMAT /metadata/description',
		]);
	});
});

describe('validateManifest: viewport', () => {
	it('checks aspect ratio, enums and anchor', () => {
		expect(issuesAfter((m) => (m['viewport'] = { anchor: { x: 2, y: -1 }, aspectRatio: 0, coordinateSpace: 'pixels', fit: 'stretch' }))).toEqual([
			'RANGE /viewport/aspectRatio',
			'UNKNOWN_VALUE /viewport/coordinateSpace',
			'UNKNOWN_VALUE /viewport/fit',
			'RANGE /viewport/anchor/x',
			'RANGE /viewport/anchor/y',
		]);
	});

	it('rejects an anchor that is not an object, and an aspect ratio above the maximum', () => {
		expect(issuesAfter((m) => Object.assign(at(m, 'viewport'), { anchor: [0, 0], aspectRatio: 17 }))).toEqual([
			'RANGE /viewport/aspectRatio',
			'TYPE /viewport/anchor',
		]);
	});

	it.each([Number.NaN, Number.POSITIVE_INFINITY])('rejects a non-finite aspect ratio (%s)', (value) => {
		expect(issuesAfter((m) => (at(m, 'viewport')['aspectRatio'] = value), MINIMAL)).toEqual(['TYPE /viewport/aspectRatio']);
	});
});

describe('validateManifest: assets', () => {
	it.each([
		['javascript:alert(1)', 'FORMAT'],
		['http://example.com/a.png', 'FORMAT'],
		['data:image/png;base64,AAAA', 'FORMAT'],
		[42, 'TYPE'],
	])('rejects asset source %j', (src, code) => {
		expect(issuesAfter((m) => (at(at(m, 'assets'), 'mountains')['src'] = src))).toEqual([`${String(code)} /assets/mountains/src`]);
	});

	it('checks asset shape, type and dimensions', () => {
		expect(
			issuesAfter((m) => (m['assets'] = { broken: 'nope', mountains: { height: 0, src: 'a.png', type: 'video', width: 1.5 }, remote: { src: 'b.png', type: 'image' } })),
		).toEqual(['TYPE /assets/broken', 'UNKNOWN_VALUE /assets/mountains/type', 'TYPE /assets/mountains/width', 'RANGE /assets/mountains/height']);
	});

	it('rejects bad keys, including prototype keys, and stops', () => {
		expect(issuesAfter((m) => (m['assets'] = JSON.parse('{"__proto__": {}, "Bad Key": {}}') as Json), MINIMAL)).toEqual([
			'FORMAT /assets/__proto__',
			'FORMAT /assets/Bad Key',
		]);
	});

	it('rejects a non-object section and too many entries', () => {
		expect(issuesAfter((m) => (m['assets'] = []), MINIMAL)).toEqual(['TYPE /assets']);
		const many = Object.fromEntries(Array.from({ length: GLYPHZ_MANIFEST_LIMITS.maxAssets + 1 }, (_, index) => [`a${String(index)}`, { src: 'a.png', type: 'image' }]));

		expect(issuesAfter((m) => (m['assets'] = many), MINIMAL)).toEqual(['LIMIT /assets']);
	});
});

describe('validateManifest: palettes', () => {
	it('checks palette entries and colors', () => {
		expect(issuesAfter((m) => (m['palettes'] = { a: 'x', b: { colors: 'x' }, c: { colors: [] }, d: { colors: ['#12345', 7] }, e: { colors: Array(257).fill('#000000') } }), MINIMAL)).toEqual([
			'TYPE /palettes/a',
			'TYPE /palettes/b/colors',
			'RANGE /palettes/c/colors',
			'FORMAT /palettes/d/colors/0',
			'TYPE /palettes/d/colors/1',
			'LIMIT /palettes/e/colors',
		]);
	});

	it('requires rendering.palette to name a declared palette', () => {
		expect(issuesAfter((m) => (at(m, 'rendering')['palette'] = 'missing'))).toEqual(['UNKNOWN_REFERENCE /rendering/palette']);
	});
});

describe('validateManifest: inputs', () => {
	it('checks declarations by type', () => {
		expect(
			issuesAfter(
				(m) =>
					(m['inputs'] = {
						flag: { default: 'yes', type: 'boolean' },
						kind: { type: 'date' },
						notObject: 1,
						range: { default: 5, maximum: 1, minimum: 0, type: 'number' },
					}),
				MINIMAL,
			),
		).toEqual(['TYPE /inputs/flag/default', 'UNKNOWN_VALUE /inputs/kind/type', 'TYPE /inputs/notObject', 'RANGE /inputs/range/default']);
	});

	it('checks numeric bounds', () => {
		expect(
			issuesAfter(
				(m) =>
					(m['inputs'] = {
						a: { default: 0, maximum: 'x', minimum: 'y', type: 'number' },
						b: { default: 0, maximum: 0, minimum: 1, type: 'number' },
						c: { default: -1, minimum: 0, type: 'number' },
						d: { default: 2, type: 'number' },
						e: { default: 2, maximum: 1, type: 'number' },
					}),
				MINIMAL,
			),
		).toEqual(['TYPE /inputs/a/minimum', 'TYPE /inputs/a/maximum', 'RANGE /inputs/b/minimum', 'RANGE /inputs/c/default', 'RANGE /inputs/e/default']);
	});

	it('describes the violated range in the message', () => {
		const result = validateManifest({ ...MINIMAL, inputs: { a: { default: 2, maximum: 1, type: 'number' }, b: { default: -1, maximum: 1, minimum: 0, type: 'number' } } });

		expect(result.ok ? [] : result.issues.map((issue) => issue.message)).toEqual(['2 is outside the allowed range (≤ 1).', '-1 is outside the allowed range (≥ 0, ≤ 1).']);
	});

	it('checks string inputs and their enums', () => {
		expect(
			issuesAfter(
				(m) =>
					(m['inputs'] = {
						a: { default: '', type: 'string' },
						b: { default: 'x', enum: 'x', type: 'string' },
						c: { default: 'x', enum: [], type: 'string' },
						d: { default: 'x', enum: ['x', 3], type: 'string' },
						e: { default: 'z', enum: ['x', 'y'], type: 'string' },
						f: { default: 4, enum: ['x'], type: 'string' },
					}),
				MINIMAL,
			),
		).toEqual([
			'FORMAT /inputs/a/default',
			'TYPE /inputs/b/enum',
			'RANGE /inputs/c/enum',
			'TYPE /inputs/d/enum/1',
			'UNKNOWN_VALUE /inputs/e/default',
			'TYPE /inputs/f/default',
		]);
	});

	it('rejects input names that are not identifiers', () => {
		expect(issuesAfter((m) => (m['inputs'] = { 'city-powered': { default: true, type: 'boolean' } }), MINIMAL)).toEqual(['FORMAT /inputs/city-powered']);
	});
});

describe('validateManifest: behaviors', () => {
	it('checks behavior instances', () => {
		expect(
			issuesAfter(
				(m) =>
					(m['behaviors'] = [
						'x',
						{ id: 'a', type: 'NotNamespaced', version: 0 },
						{ config: [], id: 'a', type: 4, version: 1 },
						{ config: { bad: undefined, list: [() => 1], n: Number.NaN }, id: 'c', type: 'glyphz.motion.linear', version: 1 },
					]),
				MINIMAL,
			),
		).toEqual([
			'TYPE /behaviors/0',
			'FORMAT /behaviors/1/type',
			'RANGE /behaviors/1/version',
			'DUPLICATE_ID /behaviors/2/id',
			'TYPE /behaviors/2/type',
			'TYPE /behaviors/2/config',
			'TYPE /behaviors/3/config/bad',
			'TYPE /behaviors/3/config/list/0',
			'TYPE /behaviors/3/config/n',
		]);
	});

	it('limits nesting depth and string length in free-form config, and refuses prototype keys', () => {
		let deep: unknown = 1;

		for (let level = 0; level < GLYPHZ_MANIFEST_LIMITS.maxJsonDepth + 1; level += 1) {
			deep = [deep];
		}
		const config = JSON.parse(`{"__proto__": 1, "deep": ${JSON.stringify(deep)}, "long": "${'x'.repeat(GLYPHZ_MANIFEST_LIMITS.maxStringLength + 1)}"}`) as Json;

		expect(issuesAfter((m) => (m['behaviors'] = [{ config, id: 'a', type: 'glyphz.motion.linear', version: 1 }]), MINIMAL)).toEqual([
			'FORMAT /behaviors/0/config/__proto__',
			`LIMIT /behaviors/0/config/deep${'/0'.repeat(GLYPHZ_MANIFEST_LIMITS.maxJsonDepth - 1)}`,
			'LIMIT /behaviors/0/config/long',
		]);
	});

	it('rejects a non-array section and too many entries', () => {
		expect(issuesAfter((m) => (m['behaviors'] = {}), MINIMAL)).toEqual(['TYPE /behaviors']);
		expect(issuesAfter((m) => (m['behaviors'] = Array.from({ length: GLYPHZ_MANIFEST_LIMITS.maxBehaviors + 1 }, () => 'x')), MINIMAL)).toEqual(['LIMIT /behaviors']);
	});
});

describe('validateManifest: rendering', () => {
	it('checks presentation, mapping, grid and dithering', () => {
		expect(
			issuesAfter(
				(m) => (m['rendering'] = { dithering: { algorithm: 'floyd', intensity: 2 }, grid: { adaptive: 'yes', columns: 0 }, mapping: 'Quadrant', presentation: 'vector' }),
				MINIMAL,
			),
		).toEqual([
			'UNKNOWN_VALUE /rendering/presentation',
			'FORMAT /rendering/mapping',
			'RANGE /rendering/grid/columns',
			'TYPE /rendering/grid/adaptive',
			'UNKNOWN_VALUE /rendering/dithering/algorithm',
			'RANGE /rendering/dithering/intensity',
		]);
	});

	it('rejects non-object grid and dithering, and too many columns', () => {
		expect(issuesAfter((m) => (m['rendering'] = { dithering: 1, grid: 1, presentation: 'ascii' }), MINIMAL)).toEqual(['TYPE /rendering/grid', 'TYPE /rendering/dithering']);
		expect(issuesAfter((m) => (at(m, 'rendering')['grid'] = { columns: GLYPHZ_MANIFEST_LIMITS.maxColumns + 1 }), MINIMAL)).toEqual(['RANGE /rendering/grid/columns']);
	});

	it('accepts every presentation with each of its mappings', () => {
		for (const [presentation, mappings] of Object.entries(GLYPHZ_PRESENTATION_MAPPINGS)) {
			for (const mapping of mappings) {
				expect(issuesAfter((m) => (m['rendering'] = { grid: { columns: 80 }, mapping, presentation }), MINIMAL)).toEqual([]);
			}
		}
	});

	it('rejects a mapping from another presentation, and a palette or dithering for unfiltered', () => {
		expect(issuesAfter((m) => (m['rendering'] = { grid: { columns: 80 }, mapping: 'quadrant', presentation: 'ascii' }), MINIMAL)).toEqual([
			'UNSUPPORTED_CAPABILITY /rendering/mapping',
		]);
		expect(
			issuesAfter((m) => {
				m['rendering'] = { dithering: { algorithm: 'bayer', intensity: 0.3 }, grid: { columns: 80 }, palette: 'ti', presentation: 'unfiltered' };
				m['palettes'] = { ti: { colors: ['#000000'] } };
			}, MINIMAL),
		).toEqual(['UNSUPPORTED_CAPABILITY /rendering/palette', 'UNSUPPORTED_CAPABILITY /rendering/dithering']);
	});
});

describe('validateManifest: color matching', () => {
	it('accepts nearest and brightness, and rejects anything else', () => {
		expect(issuesAfter((m) => (at(m, 'rendering')['colorMatching'] = 'brightness'), MINIMAL)).toEqual([]);
		expect(issuesAfter((m) => (at(m, 'rendering')['colorMatching'] = 'nearest'), MINIMAL)).toEqual([]);
		expect(issuesAfter((m) => (at(m, 'rendering')['colorMatching'] = 'luminance'), MINIMAL)).toEqual(['UNKNOWN_VALUE /rendering/colorMatching']);
		expect(issuesAfter((m) => (at(m, 'rendering')['colorMatching'] = 1), MINIMAL)).toEqual(['UNKNOWN_VALUE /rendering/colorMatching']);
	});

	it('refuses brightness matching for unfiltered, which has no palette', () => {
		expect(issuesAfter((m) => (m['rendering'] = { colorMatching: 'brightness', grid: { columns: 80 }, presentation: 'unfiltered' }), MINIMAL)).toEqual([
			'UNSUPPORTED_CAPABILITY /rendering/colorMatching',
		]);
		expect(issuesAfter((m) => (m['rendering'] = { colorMatching: 'nearest', grid: { columns: 80 }, presentation: 'unfiltered' }), MINIMAL)).toEqual([]);
	});
});

describe('validateManifest: layers', () => {
	it('checks layer fields', () => {
		expect(
			issuesAfter(
				(m) =>
					(m['layers'] = [
						7,
						{ behaviors: ['nope', 3], blend: 'screen', depth: -1, id: 'a', material: 'chrome', opacity: 2, renderGroup: 'Group', source: { color: 'red', type: 'solid' }, transform: { height: 0, width: -1, x: 'a', y: Number.NaN }, visible: 'no' },
						{ behaviors: 'x', id: 'a', source: 5, transform: 5 },
					]),
				MINIMAL,
			),
		).toEqual([
			'TYPE /layers/0',
			'TYPE /layers/1/material',
			'FORMAT /layers/1/source/color',
			'TYPE /layers/1/transform/x',
			'TYPE /layers/1/transform/y',
			'RANGE /layers/1/transform/width',
			'RANGE /layers/1/transform/height',
			'RANGE /layers/1/opacity',
			'TYPE /layers/1/visible',
			'RANGE /layers/1/depth',
			'UNKNOWN_VALUE /layers/1/blend',
			'FORMAT /layers/1/renderGroup',
			'UNKNOWN_REFERENCE /layers/1/behaviors/0',
			'TYPE /layers/1/behaviors/1',
			'DUPLICATE_ID /layers/2/id',
			'TYPE /layers/2/source',
			'TYPE /layers/2/transform',
			'TYPE /layers/2/behaviors',
		]);
	});

	it('rejects a malformed layer id', () => {
		expect(issuesAfter((m) => (first(m, 'layers')['id'] = 'Sky Layer'), MINIMAL)).toEqual(['FORMAT /layers/0/id']);
	});

	it('checks layer sources', () => {
		const transform = { height: 1, width: 1, x: 0, y: 0 };

		expect(
			issuesAfter(
				(m) =>
					(m['layers'] = [
						{ id: 'a', source: { surface: 'crt', type: 'surface' }, transform },
						{ id: 'b', source: { type: 'video' }, transform },
						{ id: 'c', source: { asset: 'missing', type: 'image' }, transform },
						{ id: 'd', source: { behavior: 'missing', extra: 1, type: 'procedural' }, transform },
					]),
				MINIMAL,
			),
		).toEqual([
			'UNKNOWN_REFERENCE /layers/0/source/surface',
			'UNKNOWN_VALUE /layers/1/source/type',
			'UNKNOWN_REFERENCE /layers/2/source/asset',
			'UNKNOWN_KEY /layers/3/source/extra',
			'UNKNOWN_REFERENCE /layers/3/source/behavior',
		]);
	});

	it('rejects a non-array section and too many layers', () => {
		expect(issuesAfter((m) => (m['layers'] = {}), MINIMAL)).toEqual(['TYPE /layers']);
		expect(issuesAfter((m) => (m['layers'] = Array.from({ length: GLYPHZ_MANIFEST_LIMITS.maxLayers + 1 }, () => first(MINIMAL, 'layers'))), MINIMAL)).toEqual(['LIMIT /layers']);
	});
});

describe('validateManifest: bindings', () => {
	it('checks binding fields and references', () => {
		expect(
			issuesAfter((m) => {
				m['bindings'] = [
					'x',
					{ id: 'a', source: 'missing', target: { layer: 'missing', property: 'bad-name' } },
					{ id: 'a', mapping: [], source: 'cityPowered', target: 5, transition: { durationMs: 1.5, easing: 'bounce', interrupt: 'restart' } },
					{ id: 'b', source: 'weatherIntensity', target: { layer: 'city', property: 4 }, transition: 'fast' },
				];
			}),
		).toEqual([
			'TYPE /bindings/0',
			'UNKNOWN_REFERENCE /bindings/1/source',
			'UNKNOWN_REFERENCE /bindings/1/target/layer',
			'FORMAT /bindings/1/target/property',
			'DUPLICATE_ID /bindings/2/id',
			'TYPE /bindings/2/target',
			'TYPE /bindings/2/mapping',
			'TYPE /bindings/2/transition/durationMs',
			'UNKNOWN_VALUE /bindings/2/transition/easing',
			'UNKNOWN_VALUE /bindings/2/transition/interrupt',
			'TYPE /bindings/3/target/property',
			'TYPE /bindings/3/transition',
		]);
	});

	it('checks mappings against the source input', () => {
		const target = { layer: 'city', property: 'opacity' };

		expect(
			issuesAfter((m) => {
				m['bindings'] = [
					{ id: 'a', source: 'cityPowered', target },
					{ id: 'b', mapping: { maybe: 1, true: 'x' }, source: 'cityPowered', target },
					{ id: 'c', mapping: { calm: 0 }, source: 'weatherIntensity', target },
					{ id: 'd', mapping: { x: 1 }, source: 'label', target },
					{ id: 'e', mapping: { calm: 0 }, source: 'mood', target },
					{ id: 'f', source: 7, target },
				];
			}),
		).toEqual([
			'REQUIRED /bindings/0/mapping',
			'TYPE /bindings/1/mapping/true',
			'UNKNOWN_KEY /bindings/1/mapping/maybe',
			'REQUIRED /bindings/1/mapping/false',
			'UNKNOWN_KEY /bindings/2/mapping',
			'UNKNOWN_VALUE /bindings/3/source',
			'REQUIRED /bindings/4/mapping/storm',
			'TYPE /bindings/5/source',
		]);
	});

	it('treats a string input with a malformed enum as unbindable', () => {
		expect(
			issuesAfter((m) => {
				at(m, 'inputs')['mood'] = { default: 'calm', enum: 'calm', type: 'string' };
			}),
		).toEqual(['TYPE /inputs/mood/enum', 'UNKNOWN_VALUE /bindings/2/source']);
	});

	it('rejects a transition longer than the limit, and a non-array section', () => {
		expect(issuesAfter((m) => ((first(m, 'bindings')['transition'] as Json)['durationMs'] = GLYPHZ_MANIFEST_LIMITS.maxTransitionMs + 1))).toEqual([
			'RANGE /bindings/0/transition/durationMs',
		]);
		expect(issuesAfter((m) => (m['bindings'] = {}))).toEqual(['TYPE /bindings']);
	});
});

describe('validateManifest: extensions', () => {
	it('requires namespaced keys and JSON values', () => {
		expect(issuesAfter((m) => (m['extensions'] = { plain: 1 }), MINIMAL)).toEqual(['FORMAT /extensions/plain']);
		expect(issuesAfter((m) => (m['extensions'] = { 'example.tool': { n: Number.POSITIVE_INFINITY } }), MINIMAL)).toEqual(['TYPE /extensions/example.tool/n']);
	});
});

describe('parseManifest', () => {
	it('returns a valid manifest', () => {
		expect(parseManifest(MINIMAL)).toBe(MINIMAL);
	});

	it('throws INVALID_MANIFEST with every issue', () => {
		expect(() => parseManifest({ schemaVersion: 1 })).toThrow(
			expect.objectContaining({ code: 'INVALID_MANIFEST', message: expect.stringContaining("first at '/id'") as unknown }),
		);
		try {
			parseManifest({ schemaVersion: 1 });
		} catch (error) {
			expect(error).toBeInstanceOf(GlyphZManifestError);
			expect((error as GlyphZManifestError).issues).toHaveLength(5);
		}
	});

	it('throws UNSUPPORTED_SCHEMA_VERSION for a future version', () => {
		expect(() => parseManifest({ schemaVersion: 9 })).toThrow(expect.objectContaining({ code: 'UNSUPPORTED_SCHEMA_VERSION' }));
	});
});

describe('resolution evolution', () => {
	const withEvolution = (evolution: unknown, columns = 220): Json => ({ ...clone(MINIMAL), rendering: { grid: { columns }, presentation: 'ansi', resolutionEvolution: evolution } });
	const evolutionIssues = (evolution: unknown, columns?: number): readonly (readonly [string, string])[] => {
		const result = validateManifest(withEvolution(evolution, columns));

		return result.ok ? [] : result.issues.map((issue) => [issue.path.replace('/rendering/resolutionEvolution', ''), issue.code] as const);
	};
	const steps = (...pairs: readonly (readonly [number, number])[]): unknown[] => pairs.map(([progress, columns]) => ({ columns, progress }));

	it('accepts stepped keyframes that end on the grid', () => {
		expect(evolutionIssues({ durationMs: 4500, keyframes: steps([0, 110], [0.5, 160], [1, 220]) })).toEqual([]);
	});

	it.each([
		['not an object', 'fast', [['', 'TYPE']]],
		['missing keyframes', { durationMs: 10 }, [['/keyframes', 'REQUIRED']]],
		['a missing duration', { keyframes: [{ columns: 110 }, { columns: 220, progress: 1 }] }, [['/durationMs', 'REQUIRED'], ['/keyframes/0/progress', 'REQUIRED']]],
		['missing columns', { durationMs: 10, keyframes: [{ progress: 0 }, { columns: 220, progress: 1 }] }, [['/keyframes/0/columns', 'REQUIRED']]],
		['a zero duration', { durationMs: 0, keyframes: steps([0, 110], [1, 220]) }, [['/durationMs', 'RANGE']]],
		['a fractional duration', { durationMs: 1.5, keyframes: steps([0, 110], [1, 220]) }, [['/durationMs', 'TYPE']]],
		['keyframes that are not an array', { durationMs: 10, keyframes: {} }, [['/keyframes', 'TYPE']]],
		['one keyframe', { durationMs: 10, keyframes: steps([0, 220]) }, [['/keyframes', 'RANGE']]],
		['too many keyframes', { durationMs: 10, keyframes: Array.from({ length: GLYPHZ_MANIFEST_LIMITS.maxResolutionKeyframes + 1 }, (_, index) => ({ columns: 220, progress: index / 20 })) }, [['/keyframes', 'LIMIT']]],
		['a keyframe that is not an object', { durationMs: 10, keyframes: [3, { columns: 220, progress: 1 }] }, [['/keyframes/0', 'TYPE']]],
		['a start after 0', { durationMs: 10, keyframes: steps([0.1, 110], [1, 220]) }, [['/keyframes/0/progress', 'RANGE']]],
		['progress that does not rise', { durationMs: 10, keyframes: steps([0, 110], [0.5, 140], [0.5, 160], [1, 220]) }, [['/keyframes/2/progress', 'RANGE']]],
		['an end before 1', { durationMs: 10, keyframes: steps([0, 110], [0.9, 220]) }, [['/keyframes/1/progress', 'RANGE']]],
		['an end off the grid', { durationMs: 10, keyframes: steps([0, 110], [1, 200]) }, [['/keyframes/1/columns', 'RANGE']]],
		['progress out of range', { durationMs: 10, keyframes: steps([0, 110], [1.5, 220]) }, [['/keyframes/1/progress', 'RANGE']]],
		['bad columns', { durationMs: 10, keyframes: [{ columns: 0.5, progress: 0 }, { columns: 220, extra: 1, progress: 1 }] }, [['/keyframes/0/columns', 'TYPE'], ['/keyframes/1/extra', 'UNKNOWN_KEY']]],
	])('rejects %s', (_label, evolution, expected) => {
		expect(evolutionIssues(evolution)).toEqual(expected);
	});

	it('skips the end-column check when the grid itself is invalid', () => {
		expect(evolutionIssues({ durationMs: 10, keyframes: steps([0, 110], [1, 220]) }, 0)).toEqual([['/rendering/grid/columns', 'RANGE']]);
	});
});

describe('surfaces', () => {
	const CRT = { colors: { background: '#000000', foreground: '#00ccff' }, height: 192, initial: { lines: ['READY'], type: 'text' }, scanlines: 0.3, type: 'bitmap-text', width: 256 };
	const withSurfaces = (surfaces: unknown): Json => ({
		...clone(MINIMAL),
		assets: { bars: { src: 'bars.png', type: 'image' } },
		layers: [{ id: 'screen', source: { surface: 'crt', type: 'surface' }, transform: { height: 0.2, width: 0.2, x: 0.7, y: 0.4 } }],
		surfaces,
	});

	const withQuad = (surface: Record<string, unknown>, quad: unknown, source: unknown = { surface: 'crt', type: 'surface' }): Json => ({
		...withSurfaces({ crt: surface }),
		layers: [{ id: 'screen', quad, source, transform: { height: 0.2, width: 0.2, x: 0.7, y: 0.4 } }],
	});
	const CORNERS = [
		{ x: 0, y: 0.05 },
		{ x: 1, y: 0 },
		{ x: 0.98, y: 1 },
		{ x: 0.02, y: 0.97 },
	];
	const NATIVE = { ...CRT, presentation: 'native' };

	it('accepts screen effects, narrow cells and a quad on a native surface', () => {
		const screen = { cornerRadius: 0.1, curvature: 0.3, ditherLevels: 8, glare: 0.2, scanlines: 0.5, vignette: 0.4 };

		expect(issuesOf(withQuad({ ...NATIVE, cellWidth: 6, screen, width: 252 }, CORNERS))).toEqual([]);
		expect(issuesOf(withSurfaces({ crt: { ...NATIVE, screen: {} } }))).toEqual([]);
	});

	it.each([
		['screen effects without native presentation', withSurfaces({ crt: { ...CRT, screen: { curvature: 0.2 } } }), ['UNSUPPORTED_CAPABILITY /surfaces/crt/screen']],
		['screen effects out of range', withSurfaces({ crt: { ...NATIVE, screen: { cornerRadius: 0.6, curvature: 2, ditherLevels: 1, glare: -1, scanlines: 3, vignette: 9 } } }), [
			'RANGE /surfaces/crt/screen/curvature',
			'RANGE /surfaces/crt/screen/glare',
			'RANGE /surfaces/crt/screen/scanlines',
			'RANGE /surfaces/crt/screen/vignette',
			'RANGE /surfaces/crt/screen/cornerRadius',
			'RANGE /surfaces/crt/screen/ditherLevels',
		]],
		['screen effects that are not an object, or unknown', withSurfaces({ crt: { ...NATIVE, screen: 3 } }), ['TYPE /surfaces/crt/screen']],
		['an unknown screen effect', withSurfaces({ crt: { ...NATIVE, screen: { wobble: 1 } } }), ['UNKNOWN_KEY /surfaces/crt/screen/wobble']],
		['a 7-pixel cell', withSurfaces({ crt: { ...CRT, cellWidth: 7 } }), ['RANGE /surfaces/crt/cellWidth']],
		['a cell width out of range', withSurfaces({ crt: { ...CRT, cellWidth: 4 } }), ['RANGE /surfaces/crt/cellWidth']],
		['a width that is not whole 6-pixel cells', withSurfaces({ crt: { ...CRT, cellWidth: 6, width: 256 } }), ['RANGE /surfaces/crt/width']],
		['a quad on a cell-presented surface', withQuad(CRT, CORNERS), ['UNSUPPORTED_CAPABILITY /layers/0/quad']],
		['a quad on a layer that is not a surface', withQuad(NATIVE, CORNERS, { color: '#000000', type: 'solid' }), ['UNSUPPORTED_CAPABILITY /layers/0/quad']],
		['a quad on a layer whose source is not an object', withQuad(NATIVE, CORNERS, 'crt'), ['TYPE /layers/0/source', 'UNSUPPORTED_CAPABILITY /layers/0/quad']],
		['a quad with three corners', withQuad(NATIVE, CORNERS.slice(0, 3)), ['RANGE /layers/0/quad']],
		['a quad with too many corners', withQuad(NATIVE, [...CORNERS, { x: 0, y: 0 }]), ['LIMIT /layers/0/quad']],
		['a quad corner outside the layer', withQuad(NATIVE, [{ x: 1.5, y: 0 }, ...CORNERS.slice(1)]), ['RANGE /layers/0/quad/0/x']],
		['a quad that is not a list', withQuad(NATIVE, 'square'), ['TYPE /layers/0/quad']],
	])('rejects %s', (_label, manifest, expected) => {
		expect(issuesOf(manifest)).toEqual(expected);
	});

	it('accepts native presentation and a text cursor', () => {
		expect(issuesOf(withSurfaces({ crt: { ...CRT, initial: { cursor: true, lines: ['READY'], type: 'text' }, presentation: 'native' } }))).toEqual([]);
		expect(issuesOf(withSurfaces({ crt: { ...CRT, presentation: 'cells' } }))).toEqual([]);
	});

	it('accepts a surface and layers that show it', () => {
		expect(issuesOf(withSurfaces({ crt: CRT }))).toEqual([]);
		expect(issuesOf(withSurfaces({ crt: { ...CRT, initial: { assetId: 'bars', type: 'image-asset' }, scanlines: undefined } }))).toEqual([]);
	});

	it.each([
		['a side that is not a multiple of 8', { ...CRT, width: 250 }, ['RANGE /surfaces/crt/width']],
		['a side that is too large', { ...CRT, height: 2048 }, ['RANGE /surfaces/crt/height']],
		['an unknown type', { ...CRT, type: 'video' }, ['UNKNOWN_VALUE /surfaces/crt/type']],
		['a bad color', { ...CRT, colors: { background: 'black', foreground: '#00ccff' } }, ['FORMAT /surfaces/crt/colors/background']],
		['colors that are not an object', { ...CRT, colors: 3 }, ['TYPE /surfaces/crt/colors']],
		['a missing color', { ...CRT, colors: { foreground: '#00ccff' } }, ['REQUIRED /surfaces/crt/colors/background']],
		['scanlines out of range', { ...CRT, scanlines: 2 }, ['RANGE /surfaces/crt/scanlines']],
		['missing sides', { colors: CRT.colors, type: 'bitmap-text' }, ['REQUIRED /surfaces/crt/height', 'REQUIRED /surfaces/crt/width']],
		['an unknown asset', { ...CRT, initial: { assetId: 'nope', type: 'image-asset' } }, ['UNKNOWN_REFERENCE /surfaces/crt/initial/assetId']],
		['content of an unknown type', { ...CRT, initial: { type: 'video' } }, ['UNKNOWN_VALUE /surfaces/crt/initial/type']],
		['text lines that are not strings', { ...CRT, initial: { lines: ['ok', '', 3], type: 'text' } }, ['TYPE /surfaces/crt/initial/lines/2']],
		['text without lines', { ...CRT, initial: { type: 'text' } }, ['REQUIRED /surfaces/crt/initial/lines']],
		['an unknown presentation', { ...CRT, presentation: 'overlay' }, ['UNKNOWN_VALUE /surfaces/crt/presentation']],
		['a cursor that is not a boolean', { ...CRT, initial: { cursor: 'yes', lines: [], type: 'text' } }, ['TYPE /surfaces/crt/initial/cursor']],
	])('rejects %s', (_label, surface, expected) => {
		expect(issuesOf(withSurfaces({ crt: surface }))).toEqual(expected);
	});

	it('rejects a surface that is not an object, a bad key and too many surfaces', () => {
		// A malformed key rejects the whole section, so nothing in it can be referenced.
		expect(issuesOf(withSurfaces({ 'Bad Key': CRT, crt: CRT }))).toEqual(['FORMAT /surfaces/Bad Key', 'UNKNOWN_REFERENCE /layers/0/source/surface']);
		expect(issuesOf(withSurfaces({ crt: CRT, other: 1 }))).toEqual(['TYPE /surfaces/other']);
		const many = Object.fromEntries(Array.from({ length: GLYPHZ_MANIFEST_LIMITS.maxSurfaces + 1 }, (_, index) => [`s${String(index)}`, CRT]));

		expect(issuesOf(withSurfaces({ ...many, crt: CRT }))).toContain('LIMIT /surfaces');
	});

	it('validates content a host sends at run time', () => {
		const manifest = parseManifest(withSurfaces({ crt: CRT }));

		expect(validateSurfaceContent({ lines: ['10 PRINT "HELLO"', '20 GOTO 10'], type: 'text' }, manifest)).toEqual([]);
		expect(validateSurfaceContent({ assetId: 'bars', type: 'image-asset' }, manifest)).toEqual([]);
		expect(validateSurfaceContent({ assetId: 'bars', type: 'image-asset' }, parseManifest(MINIMAL)).map((issue) => issue.path)).toEqual(['/assetId']);
		expect(validateSurfaceContent({ lines: Array.from({ length: GLYPHZ_MANIFEST_LIMITS.maxSurfaceLines + 1 }, () => 'x'), type: 'text' }, manifest).map((issue) => issue.code)).toEqual(['LIMIT']);
		expect(validateSurfaceContent(null, manifest).map((issue) => issue.code)).toEqual(['TYPE']);
	});
});

describe('environment and materials', () => {
	const DAY = { ambient: { color: '#ffffff', intensity: 1 }, directional: { angle: 135, color: '#ffeedd', intensity: 0.6 }, emissive: 0, hour: 12 };
	const NIGHT = { ambient: { color: '#334455', intensity: 0.4 }, hour: 21 };
	const withEnvironment = (environment: unknown, extra: Record<string, unknown> = {}): Json => ({
		...clone(MINIMAL),
		assets: { glow: { src: 'glow.png', type: 'image' } },
		environment,
		inputs: { label: { default: 'a', type: 'string' }, open: { default: 0, type: 'number' }, worldHour: { default: 19, maximum: 23, minimum: 0, type: 'number' } },
		...extra,
	});
	const lit = (lighting: unknown): Json => withEnvironment({ lighting, timeOfDay: { hour: 19, type: 'fixed' } });

	it('accepts each kind of time of day', () => {
		expect(issuesOf(lit([DAY, NIGHT]))).toEqual([]);
		expect(issuesOf(withEnvironment({ lighting: [NIGHT], timeOfDay: { dayLengthMs: 120_000, startHour: 19, type: 'cycle' } }))).toEqual([]);
		expect(issuesOf(withEnvironment({ lighting: [NIGHT], timeOfDay: { input: 'worldHour', type: 'input' } }))).toEqual([]);
	});

	it.each([
		['a section that is not an object', 'dusk', ['TYPE /environment']],
		['missing parts', {}, ['REQUIRED /environment/lighting', 'REQUIRED /environment/timeOfDay']],
		['an unknown kind of time', { lighting: [NIGHT], timeOfDay: { type: 'sundial' } }, ['UNKNOWN_VALUE /environment/timeOfDay/type']],
		['an hour of 24', { lighting: [NIGHT], timeOfDay: { hour: 24, type: 'fixed' } }, ['RANGE /environment/timeOfDay/hour']],
		['a fixed time without an hour', { lighting: [NIGHT], timeOfDay: { type: 'fixed' } }, ['REQUIRED /environment/timeOfDay/hour']],
		['a cycle that is too short', { lighting: [NIGHT], timeOfDay: { dayLengthMs: 500, startHour: -1, type: 'cycle' } }, ['RANGE /environment/timeOfDay/dayLengthMs', 'RANGE /environment/timeOfDay/startHour']],
		['a cycle with nothing set', { lighting: [NIGHT], timeOfDay: { type: 'cycle' } }, ['REQUIRED /environment/timeOfDay/dayLengthMs', 'REQUIRED /environment/timeOfDay/startHour']],
		['an undeclared input', { lighting: [NIGHT], timeOfDay: { input: 'clock', type: 'input' } }, ['UNKNOWN_REFERENCE /environment/timeOfDay/input']],
		['an input that is not an hour', { lighting: [NIGHT], timeOfDay: { input: 'open', type: 'input' } }, ['TYPE /environment/timeOfDay/input']],
		['a string input', { lighting: [NIGHT], timeOfDay: { input: 'label', type: 'input' } }, ['TYPE /environment/timeOfDay/input']],
		['an input time without an input', { lighting: [NIGHT], timeOfDay: { type: 'input' } }, ['REQUIRED /environment/timeOfDay/input']],
		['an input that is not a name', { lighting: [NIGHT], timeOfDay: { input: 7, type: 'input' } }, ['TYPE /environment/timeOfDay/input']],
	])('rejects %s', (_label, environment, expected) => {
		expect(issuesOf(withEnvironment(environment))).toEqual(expected);
	});

	it.each([
		['no keyframes', [], ['RANGE /environment/lighting']],
		['lighting that is not an array', {}, ['TYPE /environment/lighting']],
		['hours that do not rise', [NIGHT, DAY], ['RANGE /environment/lighting/1/hour']],
		['a keyframe that is not an object', [3], ['TYPE /environment/lighting/0']],
		['a keyframe without parts', [{}], ['REQUIRED /environment/lighting/0/ambient', 'REQUIRED /environment/lighting/0/hour']],
		['bright ambient light', [{ ...NIGHT, ambient: { color: '#fff', intensity: 3 } }], ['FORMAT /environment/lighting/0/ambient/color', 'RANGE /environment/lighting/0/ambient/intensity']],
		['ambient light that is not an object', [{ ...NIGHT, ambient: 1 }], ['TYPE /environment/lighting/0/ambient']],
		['ambient light without parts', [{ ...NIGHT, ambient: {} }], ['REQUIRED /environment/lighting/0/ambient/color', 'REQUIRED /environment/lighting/0/ambient/intensity']],
		['a full turn of directional light', [{ ...DAY, directional: { ...DAY.directional, angle: 360, intensity: 2 } }], ['RANGE /environment/lighting/0/directional/intensity', 'RANGE /environment/lighting/0/directional/angle']],
		['directional light without an angle', [{ ...DAY, directional: { color: '#ffffff', intensity: 1 } }], ['REQUIRED /environment/lighting/0/directional/angle']],
		['an emissive factor above 1', [{ ...NIGHT, emissive: 1.5 }], ['RANGE /environment/lighting/0/emissive']],
	])('rejects lighting with %s', (_label, lighting, expected) => {
		expect(issuesOf(lit(lighting))).toEqual(expected);
	});

	it('rejects more keyframes than the limit', () => {
		const many = Array.from({ length: GLYPHZ_MANIFEST_LIMITS.maxLightKeyframes + 1 }, (_, hour) => ({ ...NIGHT, hour: hour / 2 }));

		expect(issuesOf(lit(many))).toEqual(['LIMIT /environment/lighting']);
	});

	const withMaterial = (material: unknown): Json =>
		withEnvironment(undefined, { layers: [{ id: 'city', material, source: { color: '#000000', type: 'solid' }, transform: { height: 1, width: 1, x: 0, y: 0 } }] });

	it('accepts a material with every part', () => {
		expect(issuesOf(withMaterial({ emissive: { intensity: 2, mask: 'glow', scaling: 'none' }, lit: false, shadow: 'glow' }))).toEqual([]);
		expect(issuesOf(withMaterial({}))).toEqual([]);
	});

	const hourly = (opacityByHour: unknown, environment: unknown = { lighting: [NIGHT], timeOfDay: { hour: 19, type: 'fixed' } }): Json =>
		withEnvironment(environment ?? undefined, { layers: [{ id: 'day', material: { opacityByHour }, source: { color: '#000000', type: 'solid' }, transform: { height: 1, width: 1, x: 0, y: 0 } }] });

	it('accepts opacity by hour', () => {
		expect(issuesOf(hourly([{ hour: 6, opacity: 0 }, { hour: 12, opacity: 1 }, { hour: 18.5, opacity: 0 }]))).toEqual([]);
		expect(issuesOf(hourly([{ hour: 0, opacity: 0.5 }]))).toEqual([]);
	});

	it.each([
		['no environment', [{ hour: 12, opacity: 1 }], null, ['REQUIRED /layers/0/material/opacityByHour']],
		['no entries', [], { lighting: [NIGHT], timeOfDay: { hour: 19, type: 'fixed' } }, ['RANGE /layers/0/material/opacityByHour']],
		['a value that is not an array', { 12: 1 }, { lighting: [NIGHT], timeOfDay: { hour: 19, type: 'fixed' } }, ['TYPE /layers/0/material/opacityByHour']],
		['hours that do not rise', [{ hour: 12, opacity: 1 }, { hour: 12, opacity: 0 }], { lighting: [NIGHT], timeOfDay: { hour: 19, type: 'fixed' } }, ['RANGE /layers/0/material/opacityByHour/1/hour']],
		['an entry that is not an object', [1], { lighting: [NIGHT], timeOfDay: { hour: 19, type: 'fixed' } }, ['TYPE /layers/0/material/opacityByHour/0']],
		['an entry without parts', [{}], { lighting: [NIGHT], timeOfDay: { hour: 19, type: 'fixed' } }, ['REQUIRED /layers/0/material/opacityByHour/0/hour', 'REQUIRED /layers/0/material/opacityByHour/0/opacity']],
		['out-of-range values', [{ hour: 24, opacity: 2 }, { hour: 3, opacity: -1 }], { lighting: [NIGHT], timeOfDay: { hour: 19, type: 'fixed' } }, ['RANGE /layers/0/material/opacityByHour/0/hour', 'RANGE /layers/0/material/opacityByHour/0/opacity', 'RANGE /layers/0/material/opacityByHour/1/opacity']],
	])('rejects opacity by hour with %s', (_label, opacityByHour, environment, expected) => {
		expect(issuesOf(hourly(opacityByHour, environment))).toEqual(expected);
	});

	it('rejects more opacity entries than the limit', () => {
		const many = Array.from({ length: GLYPHZ_MANIFEST_LIMITS.maxLightKeyframes + 1 }, (_, index) => ({ hour: index / 2, opacity: 1 }));

		expect(issuesOf(hourly(many))).toEqual(['LIMIT /layers/0/material/opacityByHour']);
	});

	it.each([
		['a bad lit flag and an unknown shadow', { lit: 'yes', shadow: 'nope' }, ['TYPE /layers/0/material/lit', 'UNKNOWN_REFERENCE /layers/0/material/shadow']],
		['an unknown key', { glossy: true }, ['UNKNOWN_KEY /layers/0/material/glossy']],
		['emissive light that is not an object', { emissive: 'bright' }, ['TYPE /layers/0/material/emissive']],
		['emissive light without a mask', { emissive: {} }, ['REQUIRED /layers/0/material/emissive/mask']],
		['bad emissive settings', { emissive: { intensity: 5, mask: 'nope', scaling: 'day' } }, ['UNKNOWN_REFERENCE /layers/0/material/emissive/mask', 'RANGE /layers/0/material/emissive/intensity', 'UNKNOWN_VALUE /layers/0/material/emissive/scaling']],
	])('rejects a material with %s', (_label, material, expected) => {
		expect(issuesOf(withMaterial(material))).toEqual(expected);
	});

	it('describes an exclusive maximum in its message', () => {
		const result = validateManifest(withEnvironment({ lighting: [NIGHT], timeOfDay: { hour: 24, type: 'fixed' } }));

		expect(result.ok ? '' : result.issues[0].message).toBe('24 is outside the allowed range (≥ 0, < 24).');
	});
});

describe('validateRenderingOverrides', () => {
	const issues = (value: unknown): string[] => validateRenderingOverrides(value).map((issue) => `${issue.code} ${issue.path}`);

	it('accepts columns, dithering and nothing at all', () => {
		expect(issues({})).toEqual([]);
		expect(issues({ columns: 120, dithering: { algorithm: 'bayer', intensity: 0.5 } })).toEqual([]);
	});

	it('rejects bad columns, bad dithering, unknown keys and non-objects', () => {
		expect(issues({ columns: 0 })).toEqual(['RANGE /columns']);
		expect(issues({ columns: 1.5 })).toEqual(['TYPE /columns']);
		expect(issues({ columns: GLYPHZ_MANIFEST_LIMITS.maxColumns + 1 })).toEqual(['RANGE /columns']);
		expect(issues({ dithering: { algorithm: 'floyd', intensity: 2 } })).toEqual(['UNKNOWN_VALUE /dithering/algorithm', 'RANGE /dithering/intensity']);
		expect(issues({ shimmer: true })).toEqual(['UNKNOWN_KEY /shimmer']);
		expect(issues(3)).toEqual(['TYPE ']);
	});

	it('accepts a presentation with one of its mappings and a palette', () => {
		expect(issues({ mapping: 'spatial', palette: ['#000000', '#ffffff'], presentation: 'ascii' })).toEqual([]);
		expect(issues({ dithering: { algorithm: 'none', intensity: 0 }, presentation: 'unfiltered' })).toEqual([]);
	});

	it("rejects a mapping the presentation does not have, checking against the scene's presentation when unchanged", () => {
		expect(issues({ mapping: 'quadrant', presentation: 'braille' })).toEqual(['UNSUPPORTED_CAPABILITY /mapping']);
		expect(validateRenderingOverrides({ mapping: 'hex' }, 'ansi').map((issue) => issue.code)).toEqual(['UNSUPPORTED_CAPABILITY']);
		expect(validateRenderingOverrides({ mapping: 'hex' }, 'binary')).toEqual([]);
		expect(validateRenderingOverrides({ mapping: 'hex' })).toEqual([]);
		expect(validateRenderingOverrides({ mapping: 'hex', presentation: 'paint' }, 'binary').map((issue) => `${issue.code} ${issue.path}`)).toEqual([
			'UNKNOWN_VALUE /presentation',
		]);
	});

	it('accepts a color matching, and refuses a bad one or brightness for unfiltered', () => {
		expect(issues({ colorMatching: 'brightness', palette: ['#000000', '#c27410', '#ffe9b8'] })).toEqual([]);
		expect(issues({ colorMatching: 'nearest' })).toEqual([]);
		expect(issues({ colorMatching: 'sepia' })).toEqual(['UNKNOWN_VALUE /colorMatching']);
		expect(issues({ colorMatching: 'brightness', presentation: 'unfiltered' })).toEqual(['UNSUPPORTED_CAPABILITY /colorMatching']);
	});

	it('rejects bad palettes, and a palette or dithering for unfiltered', () => {
		expect(issues({ palette: [] })).toEqual(['RANGE /palette']);
		expect(issues({ palette: ['red'] })).toEqual(['FORMAT /palette/0']);
		expect(issues({ palette: 'x' })).toEqual(['TYPE /palette']);
		expect(issues({ palette: ['#000000'], presentation: 'unfiltered' })).toEqual(['UNSUPPORTED_CAPABILITY /palette']);
		expect(issues({ dithering: { algorithm: 'bayer', intensity: 0.2 }, presentation: 'unfiltered' })).toEqual(['UNSUPPORTED_CAPABILITY /dithering']);
		expect(validateRenderingOverrides({ palette: ['#000000'] }, 'unfiltered').map((issue) => issue.path)).toEqual(['/palette']);
	});
});

describe('validateManifest: sprite sources', () => {
	const issuesOfSprite = (fields: Json): readonly string[] =>
		issuesAfter((m) => ((m['layers'] as Json[])[1] = { ...((m['layers'] as Json[])[1] as Json), source: { asset: 'remote', type: 'sprite', ...fields } }));
	const base = '/layers/1/source';

	it('needs only an asset', () => {
		expect(issuesOfSprite({})).toEqual([]);
	});

	it.each<[Json, readonly string[]]>([
		[{ asset: 'missing' }, [`UNKNOWN_REFERENCE ${base}/asset`]],
		[{ speed: 2 }, [`UNKNOWN_KEY ${base}/speed`]],
		[{ columns: 0 }, [`RANGE ${base}/columns`]],
		[{ rows: 257 }, [`RANGE ${base}/rows`]],
		[{ rows: 1.5 }, [`TYPE ${base}/rows`]],
		[{ frameDurationMs: 0 }, [`RANGE ${base}/frameDurationMs`]],
		[{ loop: 'yes' }, [`TYPE ${base}/loop`]],
		[{ frames: [] }, [`RANGE ${base}/frames`]],
		[{ frames: 3 }, [`TYPE ${base}/frames`]],
		[{ columns: 2, frames: [0, 2], rows: 1 }, [`RANGE ${base}/frames/1`]],
		[{ frames: [1] }, [`RANGE ${base}/frames/0`]],
		[{ frames: Array.from({ length: GLYPHZ_MANIFEST_LIMITS.maxSpriteFrames + 1 }, () => 0) }, [`LIMIT ${base}/frames`]],
	])('checks %j', (fields, expected) => {
		expect(issuesOfSprite(fields)).toEqual(expected);
	});

	it('does not judge frames against a grid that is itself wrong', () => {
		expect(issuesOfSprite({ columns: 0, frames: [9, -1] })).toEqual([`RANGE ${base}/columns`, `RANGE ${base}/frames/1`]);
		expect(issuesOfSprite({ frames: [9], rows: 0 })).toEqual([`RANGE ${base}/rows`]);
	});
});
