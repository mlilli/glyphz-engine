/**
 * Walks a version 1 manifest section by section. Declarations (assets, palettes, inputs, behaviors)
 * are read before the sections that reference them, so references resolve regardless of key order.
 *
 * @packageDocumentation
 */

import { GLYPHZ_MANIFEST_LIMITS } from '../limits.js';
import { GLYPHZ_SCHEMA_VERSION } from '../types.js';
import { EnvironmentChecker } from './EnvironmentChecker.js';
import { RenderingChecker } from './RenderingChecker.js';
import { SpriteChecker } from './SpriteChecker.js';
import { SurfaceChecker } from './SurfaceChecker.js';
import {
	describeValue,
	ID_PATTERN,
	INPUT_NAME_PATTERN,
	isRecord,
	type JsonRecord,
	NAMESPACED_PATTERN,
	pointerToken,
	ValueChecker,
} from './ValueChecker.js';

/** Sections reserved by the specification for later schema versions. */
const RESERVED_SECTIONS: readonly string[] = ['presets', 'timelines'];
const URL_SCHEME_PATTERN = /^[A-Za-z][A-Za-z0-9+.-]*:/u;

/**
 * What a binding's `mapping` must cover for a source input: every value of a boolean or string
 * enum, nothing for a number (it passes through), and a free-form string cannot be bound at all.
 */
const expectedMappingKeys = (source: JsonRecord): 'passthrough' | 'unbindable' | readonly string[] => {
	if (source['type'] === 'number') {
		return 'passthrough';
	}
	if (source['type'] === 'boolean') {
		return ['false', 'true'];
	}
	const allowed = source['enum'];

	return Array.isArray(allowed) ? allowed.filter((entry: unknown): entry is string => typeof entry === 'string') : 'unbindable';
};

/** Walks one manifest and reports every issue to the collector. */
export class ManifestWalker extends ValueChecker {
	private readonly _assetIds = new Set<string>();
	private readonly _behaviorIds = new Set<string>();
	private _hasEnvironment = false;
	private readonly _inputs = new Map<string, JsonRecord>();
	private readonly _layerIds = new Set<string>();
	private _nativeSurfaceIds: ReadonlySet<string> = new Set();
	private readonly _paletteIds = new Set<string>();

	private _surfaceIds: ReadonlySet<string> = new Set();

	walk(document: unknown): void {
		if (!isRecord(document)) {
			this.issues.add('', 'TYPE', `A manifest must be a JSON object, not ${describeValue(document)}.`);

			return;
		}
		if (!this._checkSchemaVersion(document)) {
			return;
		}
		// A missing required section is reported once, as REQUIRED, and not checked further.
		this.checkKeys(document, '', {
			optional: ['assets', 'behaviors', 'bindings', 'environment', 'extensions', 'inputs', 'palettes', 'surfaces'],
			required: ['id', 'layers', 'metadata', 'rendering', 'schemaVersion', 'viewport'],
			reserved: RESERVED_SECTIONS,
		});
		if (Object.hasOwn(document, 'id')) {
			this.checkId(document['id'], '/id');
		}
		if (Object.hasOwn(document, 'metadata')) {
			this._checkMetadata(document['metadata'], '/metadata');
		}
		if (Object.hasOwn(document, 'viewport')) {
			this._checkViewport(document['viewport'], '/viewport');
		}
		// Declarations first, so references to them resolve regardless of key order.
		this._checkAssets(document['assets'], '/assets');
		this._checkPalettes(document['palettes'], '/palettes');
		this._checkInputs(document['inputs'], '/inputs');
		this._checkBehaviors(document['behaviors'], '/behaviors');
		const surfaces = new SurfaceChecker(this.issues);

		this._surfaceIds = surfaces.checkSurfaces(document['surfaces'], '/surfaces', this._assetIds);
		this._nativeSurfaceIds = surfaces.nativeIds;
		new EnvironmentChecker(this.issues).checkEnvironment(document['environment'], '/environment', this._inputs);
		this._hasEnvironment = document['environment'] !== undefined;
		if (Object.hasOwn(document, 'rendering')) {
			new RenderingChecker(this.issues).check(document['rendering'], '/rendering', this._paletteIds);
		}
		if (Object.hasOwn(document, 'layers')) {
			this._checkLayers(document['layers'], '/layers');
		}
		this._checkBindings(document['bindings'], '/bindings');
		this._checkExtensions(document['extensions'], '/extensions');
	}

	// ── Structure helpers ──────────────────────────────────────────────────────

	/** Returns `false` when the version makes the rest of the document unreadable. */
	private _checkAssets(value: unknown, path: string): void {
		if (value === undefined || !this.checkKeyedSection(value, path, GLYPHZ_MANIFEST_LIMITS.maxAssets, ID_PATTERN)) {
			return;
		}
		for (const [key, asset] of Object.entries(value)) {
			const assetPath = `${path}/${pointerToken(key)}`;

			this._assetIds.add(key);
			if (!this.checkRecord(asset, assetPath)) {
				continue;
			}
			this.checkKeys(asset, assetPath, { optional: ['height', 'width'], required: ['src', 'type'] });
			this.checkEnum(asset['type'], `${assetPath}/type`, ['image']);
			this._checkAssetSource(asset['src'], `${assetPath}/src`);
			for (const dimension of ['width', 'height'] as const) {
				if (asset[dimension] !== undefined) {
					this.checkNumber(asset[dimension], `${assetPath}/${dimension}`, { integer: true, maximum: 16_384, minimum: 1 });
				}
			}
		}
	}

	private _checkMetadata(value: unknown, path: string): void {
		if (!this.checkRecord(value, path)) {
			return;
		}
		this.checkKeys(value, path, { optional: ['author', 'description'], required: ['license', 'title'] });
		this.checkString(value['title'], `${path}/title`);
		this.checkString(value['license'], `${path}/license`);
		this.checkOptionalString(value['author'], `${path}/author`);
		this.checkOptionalString(value['description'], `${path}/description`);
	}

	private _checkPoint(value: unknown, path: string, bounds: { readonly maximum?: number; readonly minimum?: number }): void {
		if (!this.checkRecord(value, path)) {
			return;
		}
		this.checkKeys(value, path, { required: ['x', 'y'] });
		this.checkNumber(value['x'], `${path}/x`, bounds);
		this.checkNumber(value['y'], `${path}/y`, bounds);
	}

	private _checkSchemaVersion(document: JsonRecord): boolean {
		const version = document['schemaVersion'];

		if (version === undefined) {
			this.issues.add('/schemaVersion', 'REQUIRED', "'schemaVersion' is required.");

			return false;
		}
		if (!this.checkNumber(version, '/schemaVersion', { integer: true, minimum: 1 })) {
			return false;
		}
		if (version > GLYPHZ_SCHEMA_VERSION) {
			this.issues.add(
				'/schemaVersion',
				'UNSUPPORTED_SCHEMA_VERSION',
				`Schema version ${String(version)} is newer than this package supports (${String(GLYPHZ_SCHEMA_VERSION)}). Upgrade @glyphz/schema.`,
			);

			return false;
		}

		return true;
	}

	private _checkViewport(value: unknown, path: string): void {
		if (!this.checkRecord(value, path)) {
			return;
		}
		this.checkKeys(value, path, { optional: ['anchor'], required: ['aspectRatio', 'coordinateSpace', 'fit'] });
		this.checkNumber(value['aspectRatio'], `${path}/aspectRatio`, { exclusiveMinimum: true, maximum: 16, minimum: 0 });
		this.checkEnum(value['coordinateSpace'], `${path}/coordinateSpace`, ['normalized']);
		this.checkEnum(value['fit'], `${path}/fit`, ['contain', 'cover']);
		if (value['anchor'] !== undefined) {
			this._checkPoint(value['anchor'], `${path}/anchor`, { maximum: 1, minimum: 0 });
		}
	}

	/** Relative paths and `https:` URLs only; the host resolves and restricts origins. */
	private _checkAssetSource(value: unknown, path: string): void {
		if (!this.checkString(value, path)) {
			return;
		}
		if (URL_SCHEME_PATTERN.test(value) && !value.startsWith('https://')) {
			this.issues.add(path, 'FORMAT', 'Asset sources must be relative paths or https: URLs.');
		}
	}

	private _checkBehaviors(value: unknown, path: string): void {
		if (value === undefined || !this.checkArray(value, path, GLYPHZ_MANIFEST_LIMITS.maxBehaviors)) {
			return;
		}
		value.forEach((behavior: unknown, index) => {
			const behaviorPath = `${path}/${String(index)}`;

			if (!this.checkRecord(behavior, behaviorPath)) {
				return;
			}
			this.checkKeys(behavior, behaviorPath, { optional: ['config'], required: ['id', 'type', 'version'] });
			this.checkUniqueId(behavior['id'], `${behaviorPath}/id`, this._behaviorIds);
			if (this.checkString(behavior['type'], `${behaviorPath}/type`) && !NAMESPACED_PATTERN.test(behavior['type'])) {
				this.issues.add(`${behaviorPath}/type`, 'FORMAT', `'${behavior['type']}' must be a namespaced type such as 'glyphz.motion.linear'.`);
			}
			this.checkNumber(behavior['version'], `${behaviorPath}/version`, { integer: true, minimum: 1 });
			if (behavior['config'] !== undefined && this.checkRecord(behavior['config'], `${behaviorPath}/config`)) {
				this.checkJsonValue(behavior['config'], `${behaviorPath}/config`, 1);
			}
		});
	}

	private _checkBindings(value: unknown, path: string): void {
		if (value === undefined || !this.checkArray(value, path, GLYPHZ_MANIFEST_LIMITS.maxBindings)) {
			return;
		}
		const bindingIds = new Set<string>();

		value.forEach((binding: unknown, index) => {
			const bindingPath = `${path}/${String(index)}`;

			if (!this.checkRecord(binding, bindingPath)) {
				return;
			}
			this.checkKeys(binding, bindingPath, { optional: ['mapping', 'transition'], required: ['id', 'source', 'target'] });
			this.checkUniqueId(binding['id'], `${bindingPath}/id`, bindingIds);
			this.checkReference(binding['source'], `${bindingPath}/source`, new Set(this._inputs.keys()), 'inputs');
			const target = binding['target'];

			if (this.checkRecord(target, `${bindingPath}/target`)) {
				this.checkKeys(target, `${bindingPath}/target`, { required: ['layer', 'property'] });
				this.checkReference(target['layer'], `${bindingPath}/target/layer`, this._layerIds, 'layers');
				if (this.checkString(target['property'], `${bindingPath}/target/property`) && !INPUT_NAME_PATTERN.test(target['property'])) {
					this.issues.add(`${bindingPath}/target/property`, 'FORMAT', `'${target['property']}' is not a property name.`);
				}
			}
			this._checkBindingMapping(binding, bindingPath);
			if (binding['transition'] !== undefined) {
				this._checkTransition(binding['transition'], `${bindingPath}/transition`);
			}
		});
	}

	private _checkInputs(value: unknown, path: string): void {
		if (value === undefined || !this.checkKeyedSection(value, path, GLYPHZ_MANIFEST_LIMITS.maxInputs, INPUT_NAME_PATTERN)) {
			return;
		}
		for (const [name, declaration] of Object.entries(value)) {
			const inputPath = `${path}/${pointerToken(name)}`;

			if (!this.checkRecord(declaration, inputPath)) {
				continue;
			}
			if (!this.checkEnum(declaration['type'], `${inputPath}/type`, ['boolean', 'number', 'string'])) {
				continue;
			}
			this._inputs.set(name, declaration);
			switch (declaration['type']) {
				case 'boolean': {
					this.checkKeys(declaration, inputPath, { required: ['default', 'type'] });
					this.checkBoolean(declaration['default'], `${inputPath}/default`);
					break;
				}
				case 'number': {
					this._checkNumberInput(declaration, inputPath);
					break;
				}
				case 'string': {
					this._checkStringInput(declaration, inputPath);
					break;
				}
			}
		}
	}

	private _checkLayer(layer: unknown, path: string): void {
		if (!this.checkRecord(layer, path)) {
			return;
		}
		this.checkKeys(layer, path, {
			optional: ['behaviors', 'blend', 'depth', 'material', 'opacity', 'quad', 'renderGroup', 'visible'],
			required: ['id', 'source', 'transform'],
		});
		if (layer['material'] !== undefined) {
			new EnvironmentChecker(this.issues).checkMaterial(layer['material'], `${path}/material`, this._assetIds, this._hasEnvironment);
		}
		this.checkUniqueId(layer['id'], `${path}/id`, this._layerIds);
		this._checkLayerSource(layer['source'], `${path}/source`);
		const transform = layer['transform'];

		if (this.checkRecord(transform, `${path}/transform`)) {
			this.checkKeys(transform, `${path}/transform`, { required: ['height', 'width', 'x', 'y'] });
			this.checkNumber(transform['x'], `${path}/transform/x`);
			this.checkNumber(transform['y'], `${path}/transform/y`);
			this.checkNumber(transform['width'], `${path}/transform/width`, { exclusiveMinimum: true, minimum: 0 });
			this.checkNumber(transform['height'], `${path}/transform/height`, { exclusiveMinimum: true, minimum: 0 });
		}
		if (layer['opacity'] !== undefined) {
			this.checkNumber(layer['opacity'], `${path}/opacity`, { maximum: 1, minimum: 0 });
		}
		if (layer['quad'] !== undefined) {
			this._checkQuad(layer, `${path}/quad`);
		}
		if (layer['visible'] !== undefined) {
			this.checkBoolean(layer['visible'], `${path}/visible`);
		}
		if (layer['depth'] !== undefined) {
			this.checkNumber(layer['depth'], `${path}/depth`, { minimum: 0 });
		}
		if (layer['blend'] !== undefined) {
			this.checkEnum(layer['blend'], `${path}/blend`, ['normal']);
		}
		if (layer['renderGroup'] !== undefined) {
			this.checkId(layer['renderGroup'], `${path}/renderGroup`);
		}
		const behaviors = layer['behaviors'];

		if (behaviors !== undefined && this.checkArray(behaviors, `${path}/behaviors`, GLYPHZ_MANIFEST_LIMITS.maxBehaviors)) {
			behaviors.forEach((behaviorId: unknown, index) => {
				this.checkReference(behaviorId, `${path}/behaviors/${String(index)}`, this._behaviorIds, 'behaviors');
			});
		}
	}

	/** Four corners within the layer, on a layer that shows a natively presented surface. */
	private _checkLayers(value: unknown, path: string): void {
		if (!this.checkArray(value, path, GLYPHZ_MANIFEST_LIMITS.maxLayers)) {
			return;
		}
		value.forEach((layer: unknown, index) => {
			this._checkLayer(layer, `${path}/${String(index)}`);
		});
	}

	private _checkLayerSource(value: unknown, path: string): void {
		if (!this.checkRecord(value, path)) {
			return;
		}
		if (!this.checkEnum(value['type'], `${path}/type`, ['image', 'procedural', 'solid', 'sprite', 'surface'])) {
			return;
		}
		switch (value['type']) {
			case 'image': {
				this.checkKeys(value, path, { required: ['asset', 'type'] });
				this.checkReference(value['asset'], `${path}/asset`, this._assetIds, 'assets');
				break;
			}
			case 'procedural': {
				this.checkKeys(value, path, { required: ['behavior', 'type'] });
				this.checkReference(value['behavior'], `${path}/behavior`, this._behaviorIds, 'behaviors');
				break;
			}
			case 'solid': {
				this.checkKeys(value, path, { required: ['color', 'type'] });
				this.checkColor(value['color'], `${path}/color`);
				break;
			}
			case 'sprite': {
				new SpriteChecker(this.issues).checkSource(value, path, this._assetIds);
				break;
			}
			case 'surface': {
				this.checkKeys(value, path, { required: ['surface', 'type'] });
				this.checkReference(value['surface'], `${path}/surface`, this._surfaceIds, 'surfaces');
				break;
			}
		}
	}

	private _checkNumberInput(declaration: JsonRecord, path: string): void {
		this.checkKeys(declaration, path, { optional: ['maximum', 'minimum'], required: ['default', 'type'] });
		const { maximum, minimum } = declaration;
		const isMinimumValid = minimum === undefined || this.checkNumber(minimum, `${path}/minimum`);
		const isMaximumValid = maximum === undefined || this.checkNumber(maximum, `${path}/maximum`);

		if (!isMinimumValid || !isMaximumValid) {
			return;
		}
		const bounds = { maximum: maximum, minimum: minimum };

		if (bounds.minimum !== undefined && bounds.maximum !== undefined && bounds.minimum > bounds.maximum) {
			this.issues.add(`${path}/minimum`, 'RANGE', "'minimum' is greater than 'maximum'.");

			return;
		}
		this.checkNumber(declaration['default'], `${path}/default`, bounds);
	}

	private _checkPalettes(value: unknown, path: string): void {
		if (value === undefined || !this.checkKeyedSection(value, path, GLYPHZ_MANIFEST_LIMITS.maxPalettes, ID_PATTERN)) {
			return;
		}
		for (const [key, palette] of Object.entries(value)) {
			const palettePath = `${path}/${pointerToken(key)}`;

			this._paletteIds.add(key);
			if (!this.checkRecord(palette, palettePath)) {
				continue;
			}
			this.checkKeys(palette, palettePath, { required: ['colors'] });
			const colors = palette['colors'];

			if (!this.checkArray(colors, `${palettePath}/colors`, GLYPHZ_MANIFEST_LIMITS.maxPaletteColors)) {
				continue;
			}
			if (colors.length === 0) {
				this.issues.add(`${palettePath}/colors`, 'RANGE', 'A palette needs at least one color.');
			}
			colors.forEach((color: unknown, index) => {
				this.checkColor(color, `${palettePath}/colors/${String(index)}`);
			});
		}
	}

	private _checkQuad(layer: JsonRecord, path: string): void {
		const source = layer['source'];
		const surface = typeof source === 'object' && source !== null && !Array.isArray(source) ? (source as JsonRecord)['surface'] : undefined;

		if (typeof surface !== 'string' || !this._nativeSurfaceIds.has(surface)) {
			this.issues.add(path, 'UNSUPPORTED_CAPABILITY', "A quad needs a layer that shows a surface with presentation 'native'.");
		}
		const quad = layer['quad'];

		if (!this.checkArray(quad, path, 4)) {
			return;
		}
		if (quad.length !== 4) {
			this.issues.add(path, 'RANGE', `A quad has exactly 4 corners, got ${String(quad.length)}.`);

			return;
		}
		quad.forEach((corner: unknown, index) => {
			this._checkPoint(corner, `${path}/${String(index)}`, { maximum: 1, minimum: 0 });
		});
	}



	private _checkStringInput(declaration: JsonRecord, path: string): void {
		this.checkKeys(declaration, path, { optional: ['enum'], required: ['default', 'type'] });
		const allowed = declaration['enum'];

		if (allowed === undefined) {
			this.checkString(declaration['default'], `${path}/default`);

			return;
		}
		if (!this.checkArray(allowed, `${path}/enum`, GLYPHZ_MANIFEST_LIMITS.maxInputs)) {
			return;
		}
		if (allowed.length === 0) {
			this.issues.add(`${path}/enum`, 'RANGE', "'enum' needs at least one value.");

			return;
		}
		const values = allowed.filter((entry: unknown, index): entry is string => this.checkString(entry, `${path}/enum/${String(index)}`));

		if (values.length === allowed.length && this.checkString(declaration['default'], `${path}/default`) && !values.includes(declaration['default'])) {
			this.issues.add(`${path}/default`, 'UNKNOWN_VALUE', "'default' is not one of the 'enum' values.");
		}
	}

	/** Booleans need both `true` and `false`; string enums need every value; numbers pass through. */
	private _checkBindingMapping(binding: JsonRecord, path: string): void {
		const mapping = binding['mapping'];
		const source = typeof binding['source'] === 'string' ? this._inputs.get(binding['source']) : undefined;

		if (mapping !== undefined && this.checkRecord(mapping, `${path}/mapping`)) {
			for (const [key, target] of Object.entries(mapping)) {
				this.checkNumber(target, `${path}/mapping/${pointerToken(key)}`);
			}
		}
		if (source === undefined) {
			return;
		}
		const expected = expectedMappingKeys(source);

		if (expected === 'passthrough') {
			if (mapping !== undefined) {
				this.issues.add(`${path}/mapping`, 'UNKNOWN_KEY', "A 'number' input passes through unchanged and takes no 'mapping'.");
			}

			return;
		}
		if (expected === 'unbindable') {
			this.issues.add(`${path}/source`, 'UNKNOWN_VALUE', "A 'string' input can be bound only when it declares an 'enum'.");

			return;
		}
		if (!isRecord(mapping)) {
			if (mapping === undefined) {
				this.issues.add(`${path}/mapping`, 'REQUIRED', `A '${String(source['type'])}' input needs a 'mapping'.`);
			}

			return;
		}
		for (const key of Object.keys(mapping)) {
			if (!expected.includes(key)) {
				this.issues.add(`${path}/mapping/${pointerToken(key)}`, 'UNKNOWN_KEY', `'${key}' is not a value of the source input.`);
			}
		}
		for (const key of expected) {
			if (!Object.hasOwn(mapping, key)) {
				this.issues.add(`${path}/mapping/${pointerToken(key)}`, 'REQUIRED', `The mapping must cover '${key}'.`);
			}
		}
	}

	private _checkExtensions(value: unknown, path: string): void {
		if (value === undefined || !this.checkKeyedSection(value, path, Number.MAX_SAFE_INTEGER, NAMESPACED_PATTERN)) {
			return;
		}
		this.checkJsonValue(value, path, 0);
	}

	private _checkTransition(value: unknown, path: string): void {
		if (!this.checkRecord(value, path)) {
			return;
		}
		this.checkKeys(value, path, { required: ['durationMs', 'easing', 'interrupt'] });
		this.checkNumber(value['durationMs'], `${path}/durationMs`, { integer: true, maximum: GLYPHZ_MANIFEST_LIMITS.maxTransitionMs, minimum: 0 });
		this.checkEnum(value['easing'], `${path}/easing`, ['ease-in', 'ease-in-out', 'ease-out', 'linear']);
		this.checkEnum(value['interrupt'], `${path}/interrupt`, ['continue-from-current']);
	}
}
