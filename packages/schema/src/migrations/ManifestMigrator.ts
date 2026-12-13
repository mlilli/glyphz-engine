/**
 * The manifest migration chain.
 *
 * @remarks
 * Each step is a pure function from version `n` to version `n + 1`. The migrator runs the steps in
 * order, never mutates its input, refuses documents from a future version, and validates the
 * result, so a migration that produces an invalid manifest fails loudly instead of passing it on.
 * Schema version 1 is the first version, so the default migrator has no steps yet.
 *
 * @packageDocumentation
 */

import { GlyphZManifestError } from '../errors/GlyphZManifestError.js';
import { GLYPHZ_SCHEMA_VERSION, type GlyphZSceneManifest } from '../manifest/types.js';
import { parseManifest } from '../manifest/validateManifest.js';

/** One migration step: a pure function from a version `n` document to a version `n + 1` document. */
export type GlyphZMigrationStep = (document: Readonly<Record<string, unknown>>) => Record<string, unknown>;

/** Options for {@link GlyphZManifestMigrator}. */
export interface GlyphZManifestMigratorOptions {
	/** The version the migrator produces. Defaults to the current schema version. */
	readonly targetVersion?: number;
	/** Validates the final document. Defaults to {@link parseManifest}. */
	readonly validate?: (document: unknown) => GlyphZSceneManifest;
}

/** Runs registered migration steps up to a target schema version. */
export class GlyphZManifestMigrator {
	private readonly _steps = new Map<number, GlyphZMigrationStep>();
	private readonly _targetVersion: number;
	private readonly _validate: (document: unknown) => GlyphZSceneManifest;

	constructor(options: GlyphZManifestMigratorOptions = {}) {
		this._targetVersion = options.targetVersion ?? GLYPHZ_SCHEMA_VERSION;
		this._validate = options.validate ?? parseManifest;
	}

	/**
	 * Register the step that upgrades `fromVersion` to `fromVersion + 1`.
	 *
	 * @throws `GlyphZManifestError` `INVALID_MANIFEST` if a step for that version is already registered
	 */
	register(fromVersion: number, step: GlyphZMigrationStep): this {
		if (this._steps.has(fromVersion)) {
			throw new GlyphZManifestError('INVALID_MANIFEST', `A migration from schema version ${String(fromVersion)} is already registered.`);
		}
		this._steps.set(fromVersion, step);

		return this;
	}

	/**
	 * Upgrade a document to the target version and validate it.
	 *
	 * @param document - Parsed JSON; never modified
	 * @returns A validated manifest at the target version
	 * @throws `GlyphZManifestError` `UNSUPPORTED_SCHEMA_VERSION` for a future version or a
	 *   missing step; `INVALID_MANIFEST` when the document or a step's output is invalid
	 */
	migrate(document: unknown): GlyphZSceneManifest {
		if (typeof document !== 'object' || document === null || Array.isArray(document)) {
			return this._validate(document);
		}
		const record = document as Readonly<Record<string, unknown>>;
		const version = record['schemaVersion'];

		if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || version >= this._targetVersion) {
			// Missing, malformed, current or future versions: validation reports the exact problem.
			return this._validate(document);
		}
		let working: Readonly<Record<string, unknown>> = record;

		for (let from = version; from < this._targetVersion; from += 1) {
			const step = this._steps.get(from);

			if (step === undefined) {
				throw new GlyphZManifestError(
					'UNSUPPORTED_SCHEMA_VERSION',
					`No migration from schema version ${String(from)} to ${String(from + 1)} is registered.`,
				);
			}
			working = { ...step(JSON.parse(JSON.stringify(working)) as Record<string, unknown>), schemaVersion: from + 1 };
		}

		return this._validate(working);
	}
}

/** The migrator for the current schema version, with every published step registered. */
export const defaultManifestMigrator = new GlyphZManifestMigrator();
