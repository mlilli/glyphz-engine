/**
 * Checks a layer's `sprite` source: the sheet's grid, the frames it plays and how fast.
 *
 * @packageDocumentation
 */

import { GLYPHZ_MANIFEST_LIMITS } from '../limits.js';
import { type JsonRecord, ValueChecker } from './ValueChecker.js';

/** Validates sprite sources. */
export class SpriteChecker extends ValueChecker {
	/**
	 * Check a sprite source.
	 *
	 * @param source - The source, already known to be a record of type `sprite`
	 * @param path - Its JSON Pointer
	 * @param assetIds - Declared asset keys
	 */
	checkSource(source: JsonRecord, path: string, assetIds: ReadonlySet<string>): void {
		this.checkKeys(source, path, { optional: ['columns', 'frameDurationMs', 'frames', 'loop', 'rows'], required: ['asset', 'type'] });
		this.checkReference(source['asset'], `${path}/asset`, assetIds, 'assets');
		const columns = this._checkSide(source['columns'], `${path}/columns`);
		const rows = this._checkSide(source['rows'], `${path}/rows`);

		if (source['frameDurationMs'] !== undefined) {
			this.checkNumber(source['frameDurationMs'], `${path}/frameDurationMs`, { integer: true, maximum: GLYPHZ_MANIFEST_LIMITS.maxTransitionMs, minimum: 1 });
		}
		if (source['loop'] !== undefined) {
			this.checkBoolean(source['loop'], `${path}/loop`);
		}
		if (source['frames'] !== undefined) {
			this._checkFrames(source['frames'], `${path}/frames`, columns === undefined || rows === undefined ? undefined : columns * rows);
		}
	}

	/** Cells to play: whole numbers inside the sheet, when its grid is itself valid. */
	private _checkFrames(frames: unknown, path: string, cells: number | undefined): void {
		if (!this.checkArray(frames, path, GLYPHZ_MANIFEST_LIMITS.maxSpriteFrames)) {
			return;
		}
		if (frames.length === 0) {
			this.issues.add(path, 'RANGE', 'A sprite needs at least one frame.');
		}
		frames.forEach((frame: unknown, index) => {
			this.checkNumber(frame, `${path}/${String(index)}`, { integer: true, minimum: 0, ...(cells === undefined ? {} : { maximum: cells - 1 }) });
		});
	}

	/** Cells along one side of the sheet: 1 when absent, `undefined` when invalid. */
	private _checkSide(value: unknown, path: string): number | undefined {
		if (value === undefined) {
			return 1;
		}

		return this.checkNumber(value, path, { integer: true, maximum: GLYPHZ_MANIFEST_LIMITS.maxSpriteSheetSide, minimum: 1 }) ? value : undefined;
	}
}
