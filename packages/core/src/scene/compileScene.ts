/**
 * Turns a validated manifest into the runtime's plan, refusing anything it cannot honor.
 *
 * @remarks
 * A manifest may be valid yet ask for something this runtime or host does not provide: a
 * presentation mode with no strategy handed in, an unregistered behavior, a property no binding
 * can drive, an image that was not decoded. Each is an error here, at load, never a feature
 * silently skipped while the scene runs.
 *
 * @packageDocumentation
 */

import {
	GlyphZAssetError,
	type GlyphZBinding,
	GlyphZCapabilityError,
	type GlyphZHourOpacity,
	type GlyphZLayer,
	GlyphZManifestError,
	type GlyphZPalette as GlyphZPaletteDeclaration,
	type GlyphZRenderingOverrides,
	type GlyphZSceneManifest,
} from '@glyphz/schema';

import type { GlyphZInputScalar } from '../inputs/GlyphZInputSet.js';
import type { GlyphZImage, GlyphZRect } from '../pixels/GlyphZImage.js';
import type { GlyphZAnyBehavior, GlyphZBehaviorRegistry, GlyphZInputType } from '../registry/GlyphZBehaviorRegistry.js';
import type { GlyphZRenderingStrategy, GlyphZStrategySettings } from '../renderers/GlyphZRenderingStrategy.js';

import { GLYPHZ_ANSI16_COLORS, GlyphZPalette, parseColor } from '../color/GlyphZPalette.js';
import { GlyphZLighting } from '../lighting/GlyphZLight.js';
import { deriveStreamSeed, GlyphZRandom } from '../random/GlyphZRandom.js';
import { GlyphZSurfaceDisplay } from '../surfaces/GlyphZSurfaceDisplay.js';
import { sheetCells, type SpriteAnimation, spriteAnimation } from './spriteFrames.js';

/** Layer properties a binding can drive. */
export const GLYPHZ_BINDABLE_PROPERTIES: readonly string[] = Object.freeze(['emissiveIntensity', 'frame', 'offsetX', 'offsetY', 'opacity']);

/** A running behavior instance. */
export interface BehaviorInstance {
	readonly id: string;
	readonly behavior: GlyphZAnyBehavior;
	readonly input: (name: string) => GlyphZInputScalar | undefined;
	readonly random: GlyphZRandom;
	readonly state: unknown;
}

/** A decoded picture: a whole image, or a sprite sheet and its cells. */
export interface LayerPicture {
	/** The sheet's cells, for a sprite layer. */
	readonly cells?: readonly GlyphZRect[];
	readonly image: GlyphZImage;
}

/** Where a layer's pixels come from, resolved. */
export type LayerPixels =
	| { readonly animation: SpriteAnimation; readonly kind: 'sprite'; readonly picture: LayerPicture }
	| { readonly color: number; readonly kind: 'solid' }
	| { readonly display: GlyphZSurfaceDisplay; readonly kind: 'surface' }
	| { readonly instance: BehaviorInstance; readonly kind: 'procedural' }
	| { readonly kind: 'image'; readonly picture: LayerPicture };

/** A layer's emissive light, resolved. */
export interface LayerEmissive {
	readonly intensity: number;
	/** Whether the environment's `emissive` factor scales it. */
	readonly isScaled: boolean;
	readonly mask: LayerPicture;
}

/** How a layer responds to light, resolved. */
export interface LayerMaterial {
	readonly emissive?: LayerEmissive;
	readonly isLit: boolean;
	/** Opacity by hour of the day, when the layer fades with the time. */
	readonly opacityByHour?: readonly GlyphZHourOpacity[];
	readonly shadow?: LayerPicture;
}

/** A layer, resolved. */
export interface LayerPlan {
	readonly adjusters: readonly BehaviorInstance[];
	/** Binding ids by the property they drive. */
	readonly bindings: ReadonlyMap<string, string>;
	readonly layer: GlyphZLayer;
	readonly material: LayerMaterial;
	readonly pixels: LayerPixels;
}

/** The runtime's plan for a scene. */
export interface ScenePlan {
	readonly instances: readonly BehaviorInstance[];
	readonly layers: readonly LayerPlan[];
	/** The environment's lighting, when the manifest has an `environment`. */
	readonly lighting: GlyphZLighting | undefined;
	readonly settings: GlyphZStrategySettings;
	readonly strategy: GlyphZRenderingStrategy;
	/** Surface displays by surface key. */
	readonly surfaces: ReadonlyMap<string, GlyphZSurfaceDisplay>;
}

/** What a scene needs from its host. */
export interface CompileOptions {
	readonly behaviors: GlyphZBehaviorRegistry;
	readonly images: Readonly<Record<string, GlyphZImage>>;
	/** Reads current input values; behaviors see only the inputs they declare. */
	readonly input: (name: string) => GlyphZInputScalar | undefined;
	readonly seed: number;
	readonly strategies: readonly GlyphZRenderingStrategy[];
}

/** Rendering without dithering. */
const GLYPHZ_NO_DITHERING = Object.freeze({ algorithm: 'none', intensity: 0 } as const);

/**
 * Pick the strategy and settings for the manifest's rendering section, with any run-time overrides.
 *
 * @remarks
 * An override presentation takes its own default mapping unless the overrides name one; the
 * manifest's mapping carries over only while the presentation is the manifest's. `unfiltered`
 * always renders without dithering. Color matching carries over from the manifest unless the
 * overrides name one. Overrides must already be valid (`validateRenderingOverrides`).
 *
 * @param manifest - The manifest
 * @param strategies - Strategies the host provided
 * @param overrides - Run-time rendering overrides; default none
 * @returns The strategy and its settings
 * @throws GlyphZCapabilityError `UNSUPPORTED_CAPABILITY` when no strategy implements the presentation or its mapping
 */
export function resolveRendering(
	manifest: GlyphZSceneManifest,
	strategies: readonly GlyphZRenderingStrategy[],
	overrides: GlyphZRenderingOverrides = {},
): Pick<ScenePlan, 'settings' | 'strategy'> {
	const { rendering } = manifest;
	const presentation = overrides.presentation ?? rendering.presentation;
	const strategy = strategies.find((candidate) => candidate.presentation === presentation);

	if (strategy === undefined) {
		throw new GlyphZCapabilityError('UNSUPPORTED_CAPABILITY', `No rendering strategy for presentation '${presentation}' was provided.`);
	}
	const mapping = overrides.mapping ?? (presentation === rendering.presentation ? rendering.mapping : undefined) ?? strategy.mappings[0];

	if (!strategy.mappings.includes(mapping)) {
		throw new GlyphZCapabilityError('UNSUPPORTED_CAPABILITY', `Presentation '${presentation}' has no mapping '${mapping}'.`);
	}
	// The validator guarantees a named palette exists.
	const colors =
		overrides.palette ??
		(rendering.palette === undefined ? GLYPHZ_ANSI16_COLORS : ((manifest.palettes as Record<string, GlyphZPaletteDeclaration>)[rendering.palette] as GlyphZPaletteDeclaration).colors);
	const dithering = presentation === 'unfiltered' ? GLYPHZ_NO_DITHERING : (overrides.dithering ?? rendering.dithering ?? GLYPHZ_NO_DITHERING);

	return {
		settings: { dithering, mapping, palette: new GlyphZPalette(colors, overrides.colorMatching ?? rendering.colorMatching ?? 'nearest') },
		strategy,
	};
}

/**
 * Create every behavior instance, in manifest order.
 *
 * @param manifest - The manifest
 * @param options - Registry and seed
 * @returns Instances by id
 */
/**
 * Check the inputs a behavior instance reads are declared with the types it needs.
 *
 * @param manifest - The manifest
 * @param id - The instance id
 * @param index - The instance's index in `behaviors`
 * @param reads - Input names and the types the instance needs
 * @returns The names it may read
 * @throws GlyphZManifestError `INVALID_MANIFEST` for an undeclared input or a type mismatch
 */
function checkReads(manifest: GlyphZSceneManifest, id: string, index: number, reads: Readonly<Record<string, GlyphZInputType>>): ReadonlySet<string> {
	for (const [name, type] of Object.entries(reads)) {
		const declared = manifest.inputs?.[name]?.type;

		if (declared !== type) {
			const message = declared === undefined ? `reads input '${name}', which is not declared` : `reads input '${name}' as ${type}, but it is declared ${declared}`;

			throw new GlyphZManifestError('INVALID_MANIFEST', `Invalid manifest: behavior '${id}' ${message}.`, [
				{ code: declared === undefined ? 'UNKNOWN_REFERENCE' : 'TYPE', message, path: `/behaviors/${String(index)}/config` },
			]);
		}
	}

	return new Set(Object.keys(reads));
}

function createInstances(manifest: GlyphZSceneManifest, options: CompileOptions): ReadonlyMap<string, BehaviorInstance> {
	const instances = new Map<string, BehaviorInstance>();

	(manifest.behaviors ?? []).forEach((entry, index) => {
		const behavior = options.behaviors.resolve(entry.type, entry.version);
		let configuration: unknown;

		try {
			configuration = behavior.configure(entry.config);
		} catch (error) {
			const path = `/behaviors/${String(index)}/config`;
			const message = error instanceof Error ? error.message : String(error);

			throw new GlyphZManifestError('INVALID_MANIFEST', `Invalid manifest: behavior '${entry.id}': ${message}`, [{ code: 'FORMAT', message, path }], {
				cause: error,
			});
		}
		const reads = checkReads(manifest, entry.id, index, behavior.reads?.(configuration) ?? {});
		const input = (name: string): GlyphZInputScalar | undefined => (reads.has(name) ? options.input(name) : undefined);
		const random = new GlyphZRandom(deriveStreamSeed(options.seed, entry.id));
		const state = behavior.initialize(configuration, { id: entry.id, input, random });

		instances.set(entry.id, { behavior, id: entry.id, input, random, state });
	});

	return instances;
}

/**
 * A decoded picture a layer names, cut into cells when the layer is a sprite.
 *
 * @param layer - The layer
 * @param asset - The asset key
 * @param images - Decoded images by asset key
 * @param role - What the asset is to the layer, for errors
 * @returns The picture
 * @throws GlyphZAssetError `ASSET_LOAD_FAILED` when it was not provided or does not fit the sprite's grid
 */
function layerPicture(layer: GlyphZLayer, asset: string, images: Readonly<Record<string, GlyphZImage>>, role: 'asset' | 'mask asset'): LayerPicture {
	const image = images[asset];

	if (image === undefined) {
		throw new GlyphZAssetError('ASSET_LOAD_FAILED', `Layer '${layer.id}': no decoded image was provided for ${role} '${asset}'.`);
	}

	return layer.source.type === 'sprite' ? { cells: sheetCells(image, layer.source, `Layer '${layer.id}': ${role} '${asset}'`), image } : { image };
}

/**
 * Resolve a layer's pixel source.
 *
 * @param layer - The layer
 * @param instances - Behavior instances by id
 * @param images - Decoded images by asset key
 * @param surfaces - Surface displays by surface key
 * @returns The resolved source
 */
function resolvePixels(
	layer: GlyphZLayer,
	instances: ReadonlyMap<string, BehaviorInstance>,
	images: Readonly<Record<string, GlyphZImage>>,
	surfaces: ReadonlyMap<string, GlyphZSurfaceDisplay>,
): LayerPixels {
	const { source } = layer;

	switch (source.type) {
		case 'image': {
			return { kind: 'image', picture: layerPicture(layer, source.asset, images, 'asset') };
		}
		case 'procedural': {
			const instance = instances.get(source.behavior) as BehaviorInstance;

			if (instance.behavior.draw === undefined) {
				throw new GlyphZCapabilityError('UNSUPPORTED_CAPABILITY', `Layer '${layer.id}': behavior '${source.behavior}' cannot draw a procedural layer.`);
			}

			return { instance, kind: 'procedural' };
		}
		case 'solid': {
			return { color: parseColor(source.color), kind: 'solid' };
		}
		case 'sprite': {
			return { animation: spriteAnimation(source), kind: 'sprite', picture: layerPicture(layer, source.asset, images, 'asset') };
		}
		case 'surface': {
			// The validator guarantees the surface is declared.
			return { display: surfaces.get(source.surface) as GlyphZSurfaceDisplay, kind: 'surface' };
		}
	}
}

/**
 * Resolve how a layer responds to light.
 *
 * @param layer - The layer
 * @param images - Decoded images by asset key
 * @returns Its material
 */
function resolveMaterial(layer: GlyphZLayer, images: Readonly<Record<string, GlyphZImage>>): LayerMaterial {
	const { material } = layer;
	const isLit = material?.lit ?? layer.source.type !== 'surface';
	const emissive = material?.emissive;

	return {
		...(emissive === undefined
			? {}
			: { emissive: { intensity: emissive.intensity ?? 1, isScaled: emissive.scaling !== 'none', mask: layerPicture(layer, emissive.mask, images, 'mask asset') } }),
		isLit,
		...(material?.opacityByHour === undefined ? {} : { opacityByHour: material.opacityByHour }),
		...(material?.shadow === undefined ? {} : { shadow: layerPicture(layer, material.shadow, images, 'mask asset') }),
	};
}

/**
 * Group bindings by layer and check each drives a property this runtime supports, once.
 *
 * @param bindings - The manifest's bindings
 * @returns Per layer, binding ids by property
 */
function groupBindings(bindings: readonly GlyphZBinding[]): ReadonlyMap<string, Map<string, string>> {
	const byLayer = new Map<string, Map<string, string>>();

	for (const binding of bindings) {
		const { layer, property } = binding.target;

		if (!GLYPHZ_BINDABLE_PROPERTIES.includes(property)) {
			throw new GlyphZCapabilityError(
				'UNSUPPORTED_CAPABILITY',
				`Binding '${binding.id}': layer property '${property}' cannot be bound; supported: ${GLYPHZ_BINDABLE_PROPERTIES.join(', ')}.`,
			);
		}
		const properties = byLayer.get(layer) ?? new Map<string, string>();
		const existing = properties.get(property);

		if (existing !== undefined) {
			throw new GlyphZManifestError('INVALID_MANIFEST', `Invalid manifest: bindings '${existing}' and '${binding.id}' both drive '${layer}.${property}'.`);
		}
		properties.set(property, binding.id);
		byLayer.set(layer, properties);
	}

	return byLayer;
}

/**
 * Compile a validated manifest.
 *
 * @param manifest - A manifest that passed `parseManifest`
 * @param options - What the host provides
 * @returns The plan
 * @throws GlyphZCapabilityError, GlyphZManifestError or GlyphZAssetError for anything that cannot be honored
 */
export function compileScene(manifest: GlyphZSceneManifest, options: CompileOptions): ScenePlan {
	const rendering = resolveRendering(manifest, options.strategies);
	const instances = createInstances(manifest, options);
	const bindings = groupBindings(manifest.bindings ?? []);
	const surfaces = new Map(Object.entries(manifest.surfaces ?? {}).map(([id, declaration]) => [id, new GlyphZSurfaceDisplay(declaration, options.images)]));
	const layers = manifest.layers.map((layer): LayerPlan => {
		const plan: LayerPlan = {
			adjusters: (layer.behaviors ?? []).map((id) => instances.get(id) as BehaviorInstance),
			bindings: bindings.get(layer.id) ?? new Map(),
			layer,
			material: resolveMaterial(layer, options.images),
			pixels: resolvePixels(layer, instances, options.images, surfaces),
		};
		const emissiveBinding = plan.bindings.get('emissiveIntensity');

		if (emissiveBinding !== undefined && plan.material.emissive === undefined) {
			throw new GlyphZManifestError('INVALID_MANIFEST', `Invalid manifest: binding '${emissiveBinding}' drives 'emissiveIntensity' of layer '${layer.id}', which has no emissive material.`);
		}
		const frameBinding = plan.bindings.get('frame');

		if (frameBinding !== undefined && plan.pixels.kind !== 'sprite') {
			throw new GlyphZManifestError('INVALID_MANIFEST', `Invalid manifest: binding '${frameBinding}' drives 'frame' of layer '${layer.id}', which is not a sprite.`);
		}

		return plan;
	});
	const lighting = manifest.environment === undefined ? undefined : new GlyphZLighting(manifest.environment.lighting);

	return { ...rendering, instances: [...instances.values()], layers, lighting, surfaces };
}
