/**
 * Checks the `environment` section and layer `material`s: how the scene is lit.
 *
 * @packageDocumentation
 */

import { GLYPHZ_MANIFEST_LIMITS } from '../limits.js';
import { type JsonRecord, ValueChecker } from './ValueChecker.js';

const HOUR = { exclusiveMaximum: true, maximum: 24, minimum: 0 } as const;

/** Validates lighting declarations. */
export class EnvironmentChecker extends ValueChecker {
	/**
	 * Check an `environment` section.
	 *
	 * @param value - The section, or `undefined` when absent
	 * @param path - Its JSON Pointer
	 * @param inputs - Declared inputs by name, for an input-driven time of day
	 */
	checkEnvironment(value: unknown, path: string, inputs: ReadonlyMap<string, JsonRecord>): void {
		if (value === undefined || !this.checkRecord(value, path)) {
			return;
		}
		this.checkKeys(value, path, { required: ['lighting', 'timeOfDay'] });
		if (Object.hasOwn(value, 'timeOfDay')) {
			this._checkTimeOfDay(value['timeOfDay'], `${path}/timeOfDay`, inputs);
		}
		if (Object.hasOwn(value, 'lighting')) {
			this._checkLighting(value['lighting'], `${path}/lighting`);
		}
	}

	/**
	 * Check a layer's `material`.
	 *
	 * @param value - The material
	 * @param path - Its JSON Pointer
	 * @param assetIds - Declared asset keys, for masks
	 * @param hasEnvironment - Whether the manifest has an `environment`, which `opacityByHour` needs
	 */
	checkMaterial(value: unknown, path: string, assetIds: ReadonlySet<string>, hasEnvironment: boolean): void {
		if (!this.checkRecord(value, path)) {
			return;
		}
		this.checkKeys(value, path, { optional: ['emissive', 'lit', 'opacityByHour', 'shadow'], required: [] });
		if (value['opacityByHour'] !== undefined) {
			this._checkOpacityByHour(value['opacityByHour'], `${path}/opacityByHour`, hasEnvironment);
		}
		if (value['lit'] !== undefined) {
			this.checkBoolean(value['lit'], `${path}/lit`);
		}
		if (value['shadow'] !== undefined) {
			this.checkReference(value['shadow'], `${path}/shadow`, assetIds, 'assets');
		}
		const emissive = value['emissive'];

		if (emissive === undefined || !this.checkRecord(emissive, `${path}/emissive`)) {
			return;
		}
		this.checkKeys(emissive, `${path}/emissive`, { optional: ['intensity', 'scaling'], required: ['mask'] });
		if (Object.hasOwn(emissive, 'mask')) {
			this.checkReference(emissive['mask'], `${path}/emissive/mask`, assetIds, 'assets');
		}
		if (emissive['intensity'] !== undefined) {
			this.checkNumber(emissive['intensity'], `${path}/emissive/intensity`, { maximum: 4, minimum: 0 });
		}
		if (emissive['scaling'] !== undefined) {
			this.checkEnum(emissive['scaling'], `${path}/emissive/scaling`, ['environment', 'none']);
		}
	}

	private _checkHourInput(value: unknown, path: string, inputs: ReadonlyMap<string, JsonRecord>): void {
		this.checkReference(value, path, new Set(inputs.keys()), 'inputs');
		const declaration = typeof value === 'string' ? inputs.get(value) : undefined;

		if (declaration === undefined) {
			return;
		}
		const { maximum, minimum } = declaration;
		const isHourRange = declaration['type'] === 'number' && typeof minimum === 'number' && typeof maximum === 'number' && minimum >= 0 && maximum <= 24;

		if (!isHourRange) {
			this.issues.add(path, 'TYPE', `Input '${value as string}' must be a number input with a minimum of at least 0 and a maximum of at most 24.`);
		}
	}

	private _checkLightColor(value: unknown, path: string, maximum: number, keys: readonly string[]): value is JsonRecord {
		if (!this.checkRecord(value, path)) {
			return false;
		}
		this.checkKeys(value, path, { required: keys });
		if (Object.hasOwn(value, 'color')) {
			this.checkColor(value['color'], `${path}/color`);
		}
		if (Object.hasOwn(value, 'intensity')) {
			this.checkNumber(value['intensity'], `${path}/intensity`, { maximum, minimum: 0 });
		}

		return true;
	}

	private _checkLighting(value: unknown, path: string): void {
		if (!this.checkArray(value, path, GLYPHZ_MANIFEST_LIMITS.maxLightKeyframes)) {
			return;
		}
		if (value.length === 0) {
			this.issues.add(path, 'RANGE', 'Lighting needs at least one keyframe.');

			return;
		}
		let previous: number | undefined;

		value.forEach((keyframe: unknown, index) => {
			const keyframePath = `${path}/${String(index)}`;

			if (!this.checkRecord(keyframe, keyframePath)) {
				return;
			}
			this.checkKeys(keyframe, keyframePath, { optional: ['directional', 'emissive'], required: ['ambient', 'hour'] });
			previous = this._checkRisingHour(keyframe, keyframePath, previous);
			if (Object.hasOwn(keyframe, 'ambient')) {
				this._checkLightColor(keyframe['ambient'], `${keyframePath}/ambient`, 2, ['color', 'intensity']);
			}
			const directional = keyframe['directional'];

			if (directional !== undefined && this._checkLightColor(directional, `${keyframePath}/directional`, 1, ['angle', 'color', 'intensity']) && Object.hasOwn(directional, 'angle')) {
				this.checkNumber(directional['angle'], `${keyframePath}/directional/angle`, { exclusiveMaximum: true, maximum: 360, minimum: 0 });
			}
			if (keyframe['emissive'] !== undefined) {
				this.checkNumber(keyframe['emissive'], `${keyframePath}/emissive`, { maximum: 1, minimum: 0 });
			}
		});
	}

	private _checkOpacityByHour(value: unknown, path: string, hasEnvironment: boolean): void {
		if (!this.checkArray(value, path, GLYPHZ_MANIFEST_LIMITS.maxLightKeyframes)) {
			return;
		}
		if (!hasEnvironment) {
			this.issues.add(path, 'REQUIRED', 'Opacity by hour needs an environment to give the hour.');
		}
		if (value.length === 0) {
			this.issues.add(path, 'RANGE', 'Opacity by hour needs at least one entry.');

			return;
		}
		let previous: number | undefined;

		value.forEach((entry: unknown, index) => {
			const entryPath = `${path}/${String(index)}`;

			if (!this.checkRecord(entry, entryPath)) {
				return;
			}
			this.checkKeys(entry, entryPath, { required: ['hour', 'opacity'] });
			previous = this._checkRisingHour(entry, entryPath, previous);
			if (Object.hasOwn(entry, 'opacity')) {
				this.checkNumber(entry['opacity'], `${entryPath}/opacity`, { maximum: 1, minimum: 0 });
			}
		});
	}

	/** Checks an entry's `hour` and that it rises past the previous one; returns the hour to compare the next entry with. */
	private _checkRisingHour(entry: JsonRecord, path: string, previous: number | undefined): number | undefined {
		if (!Object.hasOwn(entry, 'hour') || !this.checkNumber(entry['hour'], `${path}/hour`, HOUR)) {
			return previous;
		}
		if (previous !== undefined && entry['hour'] <= previous) {
			this.issues.add(`${path}/hour`, 'RANGE', `Hours must rise strictly; ${String(entry['hour'])} follows ${String(previous)}.`);
		}

		return entry['hour'];
	}

	private _checkTimeOfDay(value: unknown, path: string, inputs: ReadonlyMap<string, JsonRecord>): void {
		if (!this.checkRecord(value, path) || !this.checkEnum(value['type'], `${path}/type`, ['cycle', 'fixed', 'input'])) {
			return;
		}
		switch (value['type']) {
			case 'cycle': {
				this.checkKeys(value, path, { required: ['dayLengthMs', 'startHour', 'type'] });
				if (Object.hasOwn(value, 'dayLengthMs')) {
					this.checkNumber(value['dayLengthMs'], `${path}/dayLengthMs`, { integer: true, maximum: GLYPHZ_MANIFEST_LIMITS.maxDayLengthMs, minimum: 1000 });
				}
				if (Object.hasOwn(value, 'startHour')) {
					this.checkNumber(value['startHour'], `${path}/startHour`, HOUR);
				}
				break;
			}
			case 'fixed': {
				this.checkKeys(value, path, { required: ['hour', 'type'] });
				if (Object.hasOwn(value, 'hour')) {
					this.checkNumber(value['hour'], `${path}/hour`, HOUR);
				}
				break;
			}
			case 'input': {
				this.checkKeys(value, path, { required: ['input', 'type'] });
				if (Object.hasOwn(value, 'input')) {
					this._checkHourInput(value['input'], `${path}/input`, inputs);
				}
				break;
			}
		}
	}
}
