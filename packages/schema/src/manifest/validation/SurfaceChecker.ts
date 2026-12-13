/**
 * Checks the `surfaces` section and surface content, the latter both in manifests (`initial`) and
 * from hosts at run time.
 *
 * @packageDocumentation
 */

import { GLYPHZ_MANIFEST_LIMITS } from '../limits.js';
import { ID_PATTERN, type JsonRecord, pointerToken, ValueChecker } from './ValueChecker.js';

/** Validates surface declarations and content. */
export class SurfaceChecker extends ValueChecker {
	/** Keys of surfaces with `presentation: 'native'`, filled by {@link SurfaceChecker.checkSurfaces}. */
	readonly nativeIds = new Set<string>();

	/**
	 * Check surface content: text lines, or an image asset the manifest declares.
	 *
	 * @param value - The content
	 * @param path - Its JSON Pointer
	 * @param assetIds - Declared asset keys
	 */
	checkContent(value: unknown, path: string, assetIds: ReadonlySet<string>): void {
		if (!this.checkRecord(value, path) || !this.checkEnum(value['type'], `${path}/type`, ['image-asset', 'text'])) {
			return;
		}
		if (value['type'] === 'image-asset') {
			this.checkKeys(value, path, { required: ['assetId', 'type'] });
			this.checkReference(value['assetId'], `${path}/assetId`, assetIds, 'assets');

			return;
		}
		this.checkKeys(value, path, { optional: ['cursor'], required: ['lines', 'type'] });
		if (value['cursor'] !== undefined) {
			this.checkBoolean(value['cursor'], `${path}/cursor`);
		}
		const lines = value['lines'];

		if (Object.hasOwn(value, 'lines') && this.checkArray(lines, `${path}/lines`, GLYPHZ_MANIFEST_LIMITS.maxSurfaceLines)) {
			lines.forEach((line: unknown, index) => {
				if (typeof line !== 'string' || line !== '') {
					this.checkString(line, `${path}/lines/${String(index)}`);
				}
			});
		}
	}

	/**
	 * Check a `surfaces` section.
	 *
	 * @param value - The section, or `undefined` when absent
	 * @param path - Its JSON Pointer
	 * @param assetIds - Declared asset keys, for `image-asset` content
	 * @returns The declared surface keys
	 */
	checkSurfaces(value: unknown, path: string, assetIds: ReadonlySet<string>): ReadonlySet<string> {
		const ids = new Set<string>();

		if (value === undefined || !this.checkKeyedSection(value, path, GLYPHZ_MANIFEST_LIMITS.maxSurfaces, ID_PATTERN)) {
			return ids;
		}
		for (const [key, surface] of Object.entries(value)) {
			const surfacePath = `${path}/${pointerToken(key)}`;

			ids.add(key);
			if (!this.checkRecord(surface, surfacePath)) {
				continue;
			}
			this.checkKeys(surface, surfacePath, { optional: ['cellWidth', 'initial', 'presentation', 'scanlines', 'screen'], required: ['colors', 'height', 'type', 'width'] });
			this.checkEnum(surface['type'], `${surfacePath}/type`, ['bitmap-text']);
			if (surface['presentation'] !== undefined) {
				this.checkEnum(surface['presentation'], `${surfacePath}/presentation`, ['cells', 'native']);
			}
			if (surface['presentation'] === 'native') {
				this.nativeIds.add(key);
			}
			this._checkSize(surface, surfacePath);
			if (surface['screen'] !== undefined) {
				this._checkScreen(surface['screen'], `${surfacePath}/screen`, surface['presentation'] === 'native');
			}
			const colors = surface['colors'];

			if (Object.hasOwn(surface, 'colors') && this.checkRecord(colors, `${surfacePath}/colors`)) {
				this.checkKeys(colors, `${surfacePath}/colors`, { required: ['background', 'foreground'] });
				for (const role of ['background', 'foreground'] as const) {
					if (Object.hasOwn(colors, role)) {
						this.checkColor(colors[role], `${surfacePath}/colors/${role}`);
					}
				}
			}
			if (surface['scanlines'] !== undefined) {
				this.checkNumber(surface['scanlines'], `${surfacePath}/scanlines`, { maximum: 1, minimum: 0 });
			}
			if (surface['initial'] !== undefined) {
				this.checkContent(surface['initial'], `${surfacePath}/initial`, assetIds);
			}
		}

		return ids;
	}

	/** The cell width, and sides that are whole cells: 6 or 8 pixels wide, always 8 tall. */
	private _checkSize(surface: JsonRecord, path: string): void {
		let cellWidth = 8;

		if (surface['cellWidth'] !== undefined && this.checkNumber(surface['cellWidth'], `${path}/cellWidth`, { integer: true, maximum: 8, minimum: 6 })) {
			if (surface['cellWidth'] === 7) {
				this.issues.add(`${path}/cellWidth`, 'RANGE', 'Text cells are 6 or 8 pixels wide.');
			} else {
				cellWidth = surface['cellWidth'];
			}
		}
		for (const [side, cell] of [
			['width', cellWidth],
			['height', 8],
		] as const) {
			if (Object.hasOwn(surface, side) && this.checkNumber(surface[side], `${path}/${side}`, { integer: true, maximum: GLYPHZ_MANIFEST_LIMITS.maxSurfaceSide, minimum: 8 }) && surface[side] % cell !== 0) {
				this.issues.add(`${path}/${side}`, 'RANGE', `Surface sides are whole ${String(cell)}-pixel character cells; ${String(surface[side])} is not a multiple of ${String(cell)}.`);
			}
		}
	}

	/** Picture-tube effects: numbers in range, and only on a natively presented surface. */
	private _checkScreen(value: unknown, path: string, isNative: boolean): void {
		if (!this.checkRecord(value, path)) {
			return;
		}
		if (!isNative) {
			this.issues.add(path, 'UNSUPPORTED_CAPABILITY', "Screen effects need the surface's presentation to be 'native'.");
		}
		this.checkKeys(value, path, { optional: ['cornerRadius', 'curvature', 'ditherLevels', 'glare', 'scanlines', 'vignette'], required: [] });
		for (const effect of ['curvature', 'glare', 'scanlines', 'vignette'] as const) {
			if (value[effect] !== undefined) {
				this.checkNumber(value[effect], `${path}/${effect}`, { maximum: 1, minimum: 0 });
			}
		}
		if (value['cornerRadius'] !== undefined) {
			this.checkNumber(value['cornerRadius'], `${path}/cornerRadius`, { maximum: 0.5, minimum: 0 });
		}
		if (value['ditherLevels'] !== undefined) {
			this.checkNumber(value['ditherLevels'], `${path}/ditherLevels`, { integer: true, maximum: 32, minimum: 2 });
		}
	}
}
