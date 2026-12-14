/**
 * The scene runtime: deterministic simulation and rendering of one manifest.
 *
 * @remarks
 * Time moves only through {@link GlyphZScene.advance}, in whole ticks; the runtime never reads a
 * clock. Input patches are checked when they arrive and take effect at the next tick boundary, so
 * what a patch does depends only on the tick it lands on. Given the same manifest, seed, images,
 * strategies and tick-indexed patches, every run produces the same cells at every tick.
 *
 * Under reduced motion, input changes apply at once with no transition, so a host that shows a
 * still re-renders without advancing time.
 *
 * Cells are square, so a grid of `columns` has `round(columns / aspectRatio)` rows. A manifest with
 * a `resolutionEvolution` starts coarse and steps up to the full grid; {@link GlyphZScene.columnsAt}
 * says which density a tick should show.
 *
 * A manifest with an `environment` lights its layers by the hour of the day, from a fixed hour, a
 * cycle of scene time or a host input; {@link GlyphZScene.timeOfDayAt} says which hour a tick shows.
 * Under reduced motion a cycle holds its start hour.
 *
 * @packageDocumentation
 */

import {
	type GlyphZColorMatching,
	GlyphZInputError,
	type GlyphZPresentation,
	type GlyphZRenderingOverrides,
	type GlyphZSceneManifest,
	type GlyphZSurfaceContent,
	parseManifest,
	toTicks,
	validateRenderingOverrides,
	validateSurfaceContent,
} from '@glyphz/schema';

import type { GlyphZImage, GlyphZSampleBuffer } from '../pixels/GlyphZImage.js';
import type { GlyphZRenderingStrategy, GlyphZStrategySettings } from '../renderers/GlyphZRenderingStrategy.js';

import { GlyphZBindingTrack } from '../bindings/GlyphZBindingTrack.js';
import { GlyphZCellBuffer } from '../cells/GlyphZCellBuffer.js';
import { formatColor } from '../color/GlyphZPalette.js';
import { type GlyphZInputs, type GlyphZInputScalar, GlyphZInputSet } from '../inputs/GlyphZInputSet.js';
import { GLYPHZ_NEUTRAL_LIGHT, hourAt } from '../lighting/GlyphZLight.js';
import { assertSeed } from '../random/GlyphZRandom.js';
import { GlyphZBehaviorRegistry } from '../registry/GlyphZBehaviorRegistry.js';
import { compileScene, resolveRendering, type ScenePlan } from './compileScene.js';
import { type GlyphZOverlay, LayerComposer } from './LayerComposer.js';

/** What a scene needs from its host. */
export interface GlyphZSceneOptions {
	/** Behaviors the manifest may name. Default: none. */
	readonly behaviors?: GlyphZBehaviorRegistry;
	/** Decoded images by manifest asset key, for image layers. */
	readonly images?: Readonly<Record<string, GlyphZImage>>;
	/** Initial input values; undeclared inputs keep their defaults. */
	readonly inputs?: GlyphZInputs;
	/** Start with reduced motion. Default `false`. */
	readonly reducedMotion?: boolean;
	/** The scene seed, an integer from 0 to 4294967295. */
	readonly seed: number;
	/** Rendering strategies; one must implement the manifest's presentation. */
	readonly strategies: readonly GlyphZRenderingStrategy[];
	/** Reject patches that name undeclared inputs (`true`, the default) or ignore those entries. */
	readonly strictInputs?: boolean;
}

/** A running scene. */
export class GlyphZScene {
	/** The validated manifest. */
	readonly manifest: GlyphZSceneManifest;

	private readonly _composer: LayerComposer;

	private readonly _inputs: GlyphZInputSet;

	private _isReducedMotion: boolean;

	/** Set once reduced motion skips the resolution evolution, so it never replays. */
	private _isEvolutionSkipped: boolean;

	private _overrides: GlyphZRenderingOverrides = {};

	private readonly _pending = new Map<string, GlyphZInputScalar>();

	private readonly _plan: ScenePlan;

	/** The strategy and settings in effect: the manifest's, with any rendering overrides. */
	private _rendering: Pick<ScenePlan, 'settings' | 'strategy'>;

	private readonly _strategies: readonly GlyphZRenderingStrategy[];

	private _tick = 0;

	private readonly _tracks = new Map<string, GlyphZBindingTrack>();

	/**
	 * Validate a manifest and start the scene at tick 0.
	 *
	 * @param manifest - A manifest document, validated here
	 * @param options - Seed, strategies, behaviors, images and initial inputs
	 * @throws GlyphZManifestError for an invalid manifest or an unregistered behavior
	 * @throws GlyphZCapabilityError for a presentation, mapping, source or binding this runtime cannot provide
	 * @throws GlyphZAssetError for an image layer whose image was not provided
	 * @throws GlyphZInputError for invalid initial inputs
	 * @throws RangeError for a seed outside the unsigned 32-bit range
	 */
	constructor(manifest: unknown, options: GlyphZSceneOptions) {
		const seed = assertSeed(options.seed, 'The scene seed');

		this.manifest = parseManifest(manifest);
		this._isReducedMotion = options.reducedMotion ?? false;
		this._isEvolutionSkipped = this._isReducedMotion;
		this._inputs = new GlyphZInputSet(this.manifest.inputs, options.strictInputs ?? true);
		this._inputs.commit(this._inputs.check(options.inputs ?? {}));
		this._plan = compileScene(this.manifest, {
			behaviors: options.behaviors ?? new GlyphZBehaviorRegistry(),
			images: options.images ?? {},
			input: (name) => this._inputs.valueOf(name),
			seed,
			strategies: options.strategies,
		});
		this._strategies = options.strategies;
		this._rendering = { settings: this._plan.settings, strategy: this._plan.strategy };
		for (const binding of this.manifest.bindings ?? []) {
			this._tracks.set(binding.id, new GlyphZBindingTrack(binding, this._inputs.valueOf(binding.source) as GlyphZInputScalar));
		}
		this._composer = new LayerComposer(this._plan, this._tracks);
	}

	/** Whether reduced motion is on. */
	get reducedMotion(): boolean {
		return this._isReducedMotion;
	}

	/** The current tick: how many ticks have been simulated. */
	get tick(): number {
		return this._tick;
	}

	/**
	 * Simulate whole ticks. Pending input changes take effect at the first tick boundary.
	 *
	 * @param steps - Ticks to simulate, a non-negative integer
	 * @throws RangeError for a negative or fractional count
	 */
	advance(steps: number): void {
		if (!Number.isInteger(steps) || steps < 0) {
			throw new RangeError(`GlyphZScene.advance: steps must be a non-negative integer, got ${String(steps)}.`);
		}
		for (let step = 0; step < steps; step += 1) {
			const changes = this._applyPending(false);
			const changed = (name: string): boolean => changes.has(name);

			for (const instance of this._plan.instances) {
				instance.behavior.update?.(instance.state, { changed, id: instance.id, input: instance.input, random: instance.random, tick: this._tick });
			}
			this._tick += 1;
		}
	}

	/**
	 * The grid density a tick should show: the resolution-evolution stage it falls in, or the full
	 * grid once the evolution is over, or without one. Reduced motion skips the evolution for good:
	 * lifting it later does not replay the coarse stages.
	 *
	 * @param tick - The tick; default the current one
	 * @returns Columns for that tick
	 */
	columnsAt(tick = this._tick): number {
		if (this._overrides.columns !== undefined) {
			return this._overrides.columns;
		}
		const { grid, resolutionEvolution } = this.manifest.rendering;
		const duration = resolutionEvolution === undefined ? 0 : toTicks(resolutionEvolution.durationMs);

		if (resolutionEvolution === undefined || this._isEvolutionSkipped || tick >= duration) {
			return grid.columns;
		}
		const progress = tick / duration;
		let columns = grid.columns;

		for (const keyframe of resolutionEvolution.keyframes) {
			if (keyframe.progress > progress) {
				break;
			}
			columns = keyframe.columns;
		}

		return columns;
	}

	/**
	 * The hour of the day a tick shows.
	 *
	 * @param tick - The tick; default the current one
	 * @returns 0 up to, not including, 24, or `undefined` when the manifest has no `environment`
	 */
	timeOfDayAt(tick = this._tick): number | undefined {
		const { environment } = this.manifest;

		if (environment === undefined) {
			return undefined;
		}
		const { timeOfDay } = environment;

		return hourAt(timeOfDay, tick, timeOfDay.type === 'input' ? this._inputs.valueOf(timeOfDay.input) : undefined, this._isReducedMotion);
	}

	/**
	 * Change rendering settings at run time, for tuning. Replaces any earlier overrides; an empty
	 * object returns to the manifest's settings. Columns take effect in the next cell buffer
	 * ({@link GlyphZScene.columnsAt}); presentation, mapping, palette and dithering from the next
	 * rendered frame. The same scene can switch between every presentation the host provided a
	 * strategy for.
	 *
	 * @param overrides - Columns, presentation, mapping, palette and dithering
	 * @throws GlyphZInputError for invalid overrides, such as a mapping the presentation lacks; nothing changes
	 * @throws GlyphZCapabilityError when no strategy was provided for the presentation; nothing changes
	 */
	setRendering(overrides: unknown): void {
		const [issue] = validateRenderingOverrides(overrides, this.manifest.rendering.presentation);

		if (issue !== undefined) {
			throw new GlyphZInputError('INVALID_INPUT', `Rendering overrides: invalid value at '${issue.path}': ${issue.message}`);
		}
		const valid = overrides as GlyphZRenderingOverrides;

		this._rendering = resolveRendering(this.manifest, this._strategies, valid);
		this._overrides = valid;
	}

	/**
	 * The presentation, mapping, palette, color matching and dithering in effect: the manifest's, with any overrides.
	 *
	 * @returns The settings each rendered frame uses
	 */
	renderingSettings(): {
		readonly colorMatching: GlyphZColorMatching;
		readonly dithering: GlyphZStrategySettings['dithering'];
		readonly mapping: string;
		readonly palette: readonly string[];
		readonly presentation: GlyphZPresentation;
	} {
		const { settings, strategy } = this._rendering;

		return {
			colorMatching: settings.palette.matching,
			dithering: settings.dithering,
			mapping: settings.mapping,
			palette: Array.from(settings.palette.colors, formatColor),
			presentation: strategy.presentation,
		};
	}

	/**
	 * Replace what a surface shows. It takes effect at once, from the next rendered frame.
	 *
	 * @param surfaceId - Key of an entry in the manifest's `surfaces`
	 * @param content - Text lines or an image asset, from any source; validated here
	 * @throws GlyphZInputError for an undeclared surface or invalid content
	 * @throws GlyphZAssetError for an image asset that was not provided
	 */
	updateSurface(surfaceId: string, content: unknown): void {
		const display = this._plan.surfaces.get(surfaceId);

		if (display === undefined) {
			throw new GlyphZInputError('INVALID_INPUT', `The manifest declares no surface '${surfaceId}'.`);
		}
		const [issue] = validateSurfaceContent(content, this.manifest);

		if (issue !== undefined) {
			throw new GlyphZInputError('INVALID_INPUT', `Surface '${surfaceId}': invalid content at '${issue.path}': ${issue.message}`);
		}
		display.show(content as GlyphZSurfaceContent);
	}

	/**
	 * A cell buffer for this scene at a given density.
	 *
	 * @param columns - Grid width; default {@link GlyphZScene.columnsAt} the current tick
	 * @returns A new buffer, `columns` by {@link GlyphZScene.rowsFor} `columns`
	 */
	createCellBuffer(columns = this.columnsAt()): GlyphZCellBuffer {
		return new GlyphZCellBuffer(columns, this.rowsFor(columns));
	}

	/**
	 * The current input values.
	 *
	 * @returns Every declared input, pending changes excluded
	 */
	inputs(): Readonly<Record<string, GlyphZInputScalar>> {
		return this._inputs.snapshot();
	}

	/**
	 * Draw the scene at the current tick.
	 *
	 * @param target - The buffer to fill; its rows must be {@link GlyphZScene.rowsFor} its columns
	 * @returns `target`
	 * @throws RangeError when the buffer's rows do not match its columns
	 */
	render(target: GlyphZCellBuffer): GlyphZCellBuffer {
		const rows = this.rowsFor(target.columns);

		if (target.rows !== rows) {
			throw new RangeError(`GlyphZScene.render: a ${String(target.columns)}-column grid of this scene has ${String(rows)} rows, got ${String(target.rows)}.`);
		}
		const { settings, strategy } = this._rendering;
		const { samplesPerCell } = strategy;
		const hour = this.timeOfDayAt();
		const light = hour === undefined ? GLYPHZ_NEUTRAL_LIGHT : (this._plan.lighting as NonNullable<ScenePlan['lighting']>).lightAt(hour);
		const samples: GlyphZSampleBuffer = this._composer.compose(target.columns * samplesPerCell.x, rows * samplesPerCell.y, this._tick, light, hour);

		strategy.render(samples, settings, target);
		target.glyphs = strategy.glyphs;

		return target;
	}

	/**
	 * The natively presented surfaces at the current tick, for the presenter to draw sharp over the
	 * rendered frame (see `presentation: 'native'` on a surface). Empty when the scene has none.
	 *
	 * @returns One overlay per visible layer showing a native surface, in layer order
	 */
	overlays(): GlyphZOverlay[] {
		return this._composer.overlays(this._tick, this.timeOfDayAt() ?? 0, this._rendering.settings.dithering);
	}

	/**
	 * Replace every input value at once, with no transitions: the scene looks as if it had always
	 * had these values. Inputs absent from the snapshot return to their defaults; pending changes
	 * are dropped.
	 *
	 * @param snapshot - Input values by name
	 * @throws GlyphZInputError when any entry is invalid; nothing changes
	 */
	replaceInputs(snapshot: GlyphZInputs): void {
		const values = this._inputs.resolveSnapshot(snapshot);

		this._pending.clear();
		this._inputs.commit(values);
		for (const track of this._tracks.values()) {
			track.settle(values.get(track.binding.source) as GlyphZInputScalar);
		}
	}

	/**
	 * Rows in a grid of this scene with the given number of columns.
	 *
	 * @param columns - Grid width
	 * @returns `max(1, round(columns / aspectRatio))`
	 */
	rowsFor(columns: number): number {
		return Math.max(1, Math.round(columns / this.manifest.viewport.aspectRatio));
	}

	/**
	 * Change input values. The whole patch is checked now; values take effect at the next tick
	 * boundary, or at once under reduced motion.
	 *
	 * @param patch - Input values by name; unchanged values do nothing
	 * @throws GlyphZInputError when any entry is invalid; nothing changes
	 */
	setInputs(patch: GlyphZInputs): void {
		for (const [name, value] of this._inputs.check(patch)) {
			this._pending.set(name, value);
		}
		if (this._isReducedMotion) {
			this._applyPending(true);
		}
	}

	/**
	 * Turn reduced motion on or off. Turning it on finishes every transition and applies pending
	 * changes at once.
	 *
	 * @param isEnabled - Whether reduced motion is on
	 */
	setReducedMotion(isEnabled: boolean): void {
		this._isReducedMotion = isEnabled;
		if (isEnabled) {
			this._isEvolutionSkipped = true;
			this._applyPending(true);
			for (const track of this._tracks.values()) {
				track.settle(this._inputs.valueOf(track.binding.source) as GlyphZInputScalar);
			}
		}
	}

	private _applyPending(isImmediate: boolean): ReadonlyMap<string, GlyphZInputScalar> {
		const changes = new Map<string, GlyphZInputScalar>();

		for (const [name, value] of this._pending) {
			if (this._inputs.valueOf(name) !== value) {
				changes.set(name, value);
			}
		}
		this._pending.clear();
		this._inputs.commit(changes);
		for (const track of this._tracks.values()) {
			const value = changes.get(track.binding.source);

			if (value === undefined) {
				continue;
			}
			if (isImmediate) {
				track.settle(value);
			} else {
				track.start(value, this._tick);
			}
		}

		return changes;
	}
}
