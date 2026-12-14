/**
 * Checks the `rendering` section: presentation, mapping, palette reference, color matching, grid, dithering
 * and resolution evolution.
 *
 * @packageDocumentation
 */

import { GLYPHZ_MANIFEST_LIMITS } from '../limits.js';
import { GLYPHZ_COLOR_MATCHINGS, GLYPHZ_PRESENTATION_MAPPINGS, GLYPHZ_PRESENTATIONS, type GlyphZPresentation } from '../types.js';
import { ValueChecker } from './ValueChecker.js';

/** Validates one `rendering` section. */
export class RenderingChecker extends ValueChecker {
	/**
	 * Check a `rendering` section.
	 *
	 * @param value - The section
	 * @param path - Its JSON Pointer
	 * @param paletteIds - Declared palette keys, for the `palette` reference
	 */
	check(value: unknown, path: string, paletteIds: ReadonlySet<string>): void {
		if (!this.checkRecord(value, path)) {
			return;
		}
		this.checkKeys(value, path, { optional: ['colorMatching', 'dithering', 'mapping', 'palette', 'resolutionEvolution'], required: ['grid', 'presentation'] });
		const presentation = this.checkEnum(value['presentation'], `${path}/presentation`, GLYPHZ_PRESENTATIONS) ? value['presentation'] : undefined;

		if (value['mapping'] !== undefined && this.checkId(value['mapping'], `${path}/mapping`)) {
			this._checkMapping(value['mapping'], presentation, `${path}/mapping`);
		}
		if (value['palette'] !== undefined) {
			this.checkReference(value['palette'], `${path}/palette`, paletteIds, 'palettes');
		}
		this._checkColorMatching(value['colorMatching'], `${path}/colorMatching`);
		this._checkUnfiltered(value, path, presentation);
		const grid = value['grid'];
		let columns: number | undefined;

		if (this.checkRecord(grid, `${path}/grid`)) {
			this.checkKeys(grid, `${path}/grid`, { optional: ['adaptive'], required: ['columns'] });
			if (this.checkNumber(grid['columns'], `${path}/grid/columns`, { integer: true, maximum: GLYPHZ_MANIFEST_LIMITS.maxColumns, minimum: 1 })) {
				columns = grid['columns'];
			}
			if (grid['adaptive'] !== undefined) {
				this.checkBoolean(grid['adaptive'], `${path}/grid/adaptive`);
			}
		}
		if (value['resolutionEvolution'] !== undefined) {
			this._checkResolutionEvolution(value['resolutionEvolution'], `${path}/resolutionEvolution`, columns);
		}
		this._checkDithering(value['dithering'], `${path}/dithering`);
	}

	/**
	 * Check run-time rendering overrides from a host.
	 *
	 * @param value - The overrides
	 * @param path - Their JSON Pointer
	 */
	checkOverrides(value: unknown, path: string, scenePresentation?: GlyphZPresentation): void {
		if (!this.checkRecord(value, path)) {
			return;
		}
		this.checkKeys(value, path, { optional: ['colorMatching', 'columns', 'dithering', 'mapping', 'palette', 'presentation'], required: [] });
		this._checkColorMatching(value['colorMatching'], `${path}/colorMatching`);
		if (value['columns'] !== undefined) {
			this.checkNumber(value['columns'], `${path}/columns`, { integer: true, maximum: GLYPHZ_MANIFEST_LIMITS.maxColumns, minimum: 1 });
		}
		this._checkDithering(value['dithering'], `${path}/dithering`);

		let presentation = scenePresentation;

		if (value['presentation'] !== undefined) {
			presentation = this.checkEnum(value['presentation'], `${path}/presentation`, GLYPHZ_PRESENTATIONS) ? value['presentation'] : undefined;
		}
		if (value['mapping'] !== undefined && this.checkId(value['mapping'], `${path}/mapping`)) {
			this._checkMapping(value['mapping'], presentation, `${path}/mapping`);
		}
		const palette = value['palette'];

		if (palette !== undefined && this.checkArray(palette, `${path}/palette`, GLYPHZ_MANIFEST_LIMITS.maxPaletteColors)) {
			if (palette.length === 0) {
				this.issues.add(`${path}/palette`, 'RANGE', 'A palette needs at least one color.');
			}
			palette.forEach((color: unknown, index) => {
				this.checkColor(color, `${path}/palette/${String(index)}`);
			});
		}
		this._checkUnfiltered(value, path, presentation);
	}

	/** A mapping the presentation implements; unchecked when the presentation is unknown. */
	private _checkMapping(mapping: string, presentation: GlyphZPresentation | undefined, path: string): void {
		const mappings = presentation === undefined ? undefined : GLYPHZ_PRESENTATION_MAPPINGS[presentation];

		if (mappings !== undefined && !(mappings as readonly string[]).includes(mapping)) {
			this.issues.add(
				path,
				'UNSUPPORTED_CAPABILITY',
				`Presentation '${String(presentation)}' has no mapping '${mapping}'; it has ${mappings.map((entry) => `'${entry}'`).join(', ')}.`,
			);
		}
	}

	/** An optional color matching: one of {@link GLYPHZ_COLOR_MATCHINGS}. */
	private _checkColorMatching(colorMatching: unknown, path: string): void {
		if (colorMatching !== undefined) {
			this.checkEnum(colorMatching, path, GLYPHZ_COLOR_MATCHINGS);
		}
	}

	/** `unfiltered` shows the scene's own colors, so a palette, dithering or brightness matching cannot apply to it. */
	private _checkUnfiltered(value: Readonly<Record<string, unknown>>, path: string, presentation: GlyphZPresentation | undefined): void {
		if (presentation !== 'unfiltered') {
			return;
		}
		if (value['palette'] !== undefined) {
			this.issues.add(`${path}/palette`, 'UNSUPPORTED_CAPABILITY', "Presentation 'unfiltered' shows the scene's own colors; it takes no palette.");
		}
		if (value['colorMatching'] === 'brightness') {
			this.issues.add(`${path}/colorMatching`, 'UNSUPPORTED_CAPABILITY', "Presentation 'unfiltered' shows the scene's own colors; it takes no color matching.");
		}
		const dithering = value['dithering'];

		if (typeof dithering === 'object' && dithering !== null && (dithering as Record<string, unknown>)['algorithm'] !== 'none') {
			this.issues.add(`${path}/dithering`, 'UNSUPPORTED_CAPABILITY', "Presentation 'unfiltered' shows the scene's own colors; it takes no dithering.");
		}
	}

	/** An optional dithering block: an algorithm and an intensity from 0 to 1. */
	private _checkDithering(dithering: unknown, path: string): void {
		if (dithering !== undefined && this.checkRecord(dithering, path)) {
			this.checkKeys(dithering, path, { required: ['algorithm', 'intensity'] });
			this.checkEnum(dithering['algorithm'], `${path}/algorithm`, ['bayer', 'none']);
			this.checkNumber(dithering['intensity'], `${path}/intensity`, { maximum: 1, minimum: 0 });
		}
	}

	/**
	 * A resolution evolution: a positive duration and keyframes that start at progress 0, rise
	 * strictly, and end at progress 1 on the grid's own column count.
	 */
	private _checkResolutionEvolution(value: unknown, path: string, gridColumns: number | undefined): void {
		if (!this.checkRecord(value, path)) {
			return;
		}
		// A missing required key is reported once, as REQUIRED, and not checked further.
		this.checkKeys(value, path, { required: ['durationMs', 'keyframes'] });
		if (Object.hasOwn(value, 'durationMs')) {
			this.checkNumber(value['durationMs'], `${path}/durationMs`, { exclusiveMinimum: true, integer: true, maximum: GLYPHZ_MANIFEST_LIMITS.maxTransitionMs, minimum: 0 });
		}
		const keyframes = value['keyframes'];

		if (!Object.hasOwn(value, 'keyframes') || !this.checkArray(keyframes, `${path}/keyframes`, GLYPHZ_MANIFEST_LIMITS.maxResolutionKeyframes)) {
			return;
		}
		if (keyframes.length < 2) {
			this.issues.add(`${path}/keyframes`, 'RANGE', 'A resolution evolution needs at least two keyframes.');

			return;
		}
		let previous = -1;

		keyframes.forEach((keyframe, index) => {
			const keyframePath = `${path}/keyframes/${String(index)}`;

			if (!this.checkRecord(keyframe, keyframePath)) {
				return;
			}
			this.checkKeys(keyframe, keyframePath, { required: ['columns', 'progress'] });
			if (Object.hasOwn(keyframe, 'columns')) {
				this.checkNumber(keyframe['columns'], `${keyframePath}/columns`, { integer: true, maximum: GLYPHZ_MANIFEST_LIMITS.maxColumns, minimum: 1 });
			}
			if (!Object.hasOwn(keyframe, 'progress') || !this.checkNumber(keyframe['progress'], `${keyframePath}/progress`, { maximum: 1, minimum: 0 })) {
				return;
			}
			const progress = keyframe['progress'];
			const isLast = index === keyframes.length - 1;

			if (index === 0 && progress !== 0) {
				this.issues.add(`${keyframePath}/progress`, 'RANGE', 'The first keyframe starts at progress 0.');
			} else if (index > 0 && progress <= previous) {
				this.issues.add(`${keyframePath}/progress`, 'RANGE', `Keyframe progress must rise; ${String(progress)} follows ${String(previous)}.`);
			}
			if (isLast && progress !== 1) {
				this.issues.add(`${keyframePath}/progress`, 'RANGE', 'The last keyframe ends at progress 1.');
			}
			if (isLast && gridColumns !== undefined && keyframe['columns'] !== gridColumns) {
				this.issues.add(`${keyframePath}/columns`, 'RANGE', `The last keyframe must reach the grid's ${String(gridColumns)} columns.`);
			}
			previous = progress;
		});
	}
}
