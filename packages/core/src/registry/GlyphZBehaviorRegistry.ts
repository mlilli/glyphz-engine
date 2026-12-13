/**
 * Behaviors: trusted, registered code that a manifest can only name.
 *
 * @remarks
 * A manifest never carries code. It names a behavior type and version, and the host registers the
 * implementation before loading the scene. Nothing registers itself on import.
 *
 * A behavior's state changes only in `initialize` and `update`, the only places it may draw random
 * numbers, and `update` runs once per tick whether or not a frame is drawn. `evaluate` and `draw`
 * read state and must not change it. So skipped frames, a slower frame rate or a different
 * execution path never change what the scene does.
 *
 * A behavior may read input values, but only those it declares with `reads`; the scene checks that
 * each is declared in the manifest with the right type before the scene starts. Inputs take effect
 * at tick boundaries, so what a behavior reads depends only on the tick.
 *
 * @packageDocumentation
 */

import { type GlyphZJsonObject, GlyphZManifestError } from '@glyphz/schema';

import type { GlyphZInputScalar } from '../inputs/GlyphZInputSet.js';
import type { GlyphZImage } from '../pixels/GlyphZImage.js';
import type { GlyphZRandom } from '../random/GlyphZRandom.js';

/** What a behavior gets when its instance is created. */
export interface GlyphZBehaviorContext {
	/** The instance's stable id from the manifest. */
	readonly id: string;
	/** The current value of an input the behavior declared with `reads`; `undefined` for any other name. */
	readonly input: (name: string) => GlyphZInputScalar | undefined;
	/** The instance's own random stream, derived from the scene seed and `id`. */
	readonly random: GlyphZRandom;
}

/** What a behavior gets each tick. */
export interface GlyphZTickContext extends GlyphZBehaviorContext {
	/**
	 * Whether an input changed at this tick's boundary through `setInputs`. Initial values, replaced
	 * snapshots and changes applied at once under reduced motion never count, so a one-shot cue keyed
	 * to a change is not replayed when a scene is restored.
	 */
	readonly changed: (name: string) => boolean;
	/** The tick being simulated: 0 for the first. */
	readonly tick: number;
}

/** What a behavior gets when the scene is drawn. */
export interface GlyphZFrameContext {
	/** The tick the frame shows. */
	readonly tick: number;
}

/** Changes a behavior makes to the layers it is attached to. */
export interface GlyphZLayerAdjustment {
	/** Added to the layer's horizontal position, in scene widths. */
	readonly offsetX?: number;
	/** Added to the layer's vertical position, in scene heights. */
	readonly offsetY?: number;
	/** Multiplies the layer's opacity. */
	readonly opacity?: number;
}

/**
 * A behavior implementation.
 *
 * @typeParam Configuration - The checked form of the instance's `config`
 * @typeParam State - The instance's state
 */
export interface GlyphZBehavior<Configuration, State> {
	/** Namespaced type, for example `glyphz.motion.drift`. */
	readonly type: string;
	/** The version this implementation provides. */
	readonly version: number;
	/**
	 * Check an instance's `config` and return its checked form.
	 *
	 * @throws RangeError describing the first problem; the scene reports it as an invalid manifest
	 */
	configure(config: GlyphZJsonObject | undefined): Configuration;
	/** Draw a procedural layer's pixels into a transparent image the layer's size. Reads `state`; never changes it. */
	draw?(state: State, target: GlyphZImage, context: GlyphZFrameContext): void;
	/** Adjust the layers this instance is attached to. Reads `state`; never changes it. */
	evaluate?(state: State, context: GlyphZFrameContext): GlyphZLayerAdjustment;
	/** Create the instance's initial state. */
	initialize(configuration: Configuration, context: GlyphZBehaviorContext): State;
	/**
	 * The inputs this instance reads, by name, with the type each must be declared with.
	 *
	 * @param configuration - The checked config
	 */
	reads?(configuration: Configuration): Readonly<Record<string, GlyphZInputType>>;
	/** Advance the state by one tick. */
	update?(state: State, context: GlyphZTickContext): void;
}

/** The type an input is declared with. */
export type GlyphZInputType = 'boolean' | 'number' | 'string';

/** A behavior of any configuration and state. */
export type GlyphZAnyBehavior = GlyphZBehavior<unknown, unknown>;

/** The behaviors a host makes available to its scenes. */
export class GlyphZBehaviorRegistry {
	private readonly _behaviors = new Map<string, GlyphZAnyBehavior>();

	/**
	 * @param behaviors - Behaviors to register now
	 */
	constructor(behaviors: Iterable<GlyphZAnyBehavior> = []) {
		for (const behavior of behaviors) {
			this.register(behavior);
		}
	}

	/**
	 * Whether a type and version are registered.
	 *
	 * @param type - The behavior type
	 * @param version - The version
	 * @returns `true` when registered
	 */
	has(type: string, version: number): boolean {
		return this._behaviors.has(`${type}@${String(version)}`);
	}

	/**
	 * Register a behavior.
	 *
	 * @param behavior - The implementation
	 * @returns This registry, for chaining
	 * @throws Error when the same type and version is already registered
	 */
	register(behavior: GlyphZAnyBehavior): this {
		const key = `${behavior.type}@${String(behavior.version)}`;

		if (this._behaviors.has(key)) {
			throw new Error(`GlyphZBehaviorRegistry: '${key}' is already registered.`);
		}
		this._behaviors.set(key, behavior);

		return this;
	}

	/**
	 * Find the implementation for a type and version.
	 *
	 * @param type - The behavior type
	 * @param version - The version
	 * @returns The implementation
	 * @throws GlyphZManifestError `UNKNOWN_BEHAVIOR` when it is not registered
	 */
	resolve(type: string, version: number): GlyphZAnyBehavior {
		const behavior = this._behaviors.get(`${type}@${String(version)}`);

		if (behavior === undefined) {
			throw new GlyphZManifestError('UNKNOWN_BEHAVIOR', `No behavior '${type}' version ${String(version)} is registered.`);
		}

		return behavior;
	}
}
