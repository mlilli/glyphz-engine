/**
 * The version 1 manifest validator.
 *
 * @remarks
 * Hand-written, with no runtime code generation, so it runs under a strict Content Security Policy
 * and in a worker. It never throws on bad input: it walks the whole document and returns every
 * issue it finds, each with a JSON Pointer path. {@link parseManifest} is the throwing wrapper.
 *
 * Validation is safe for untrusted input: unknown keys are rejected, sizes are bounded by
 * {@link GLYPHZ_MANIFEST_LIMITS}, and record keys that could reach `Object.prototype`
 * (`__proto__`, `constructor`, `prototype`) are refused.
 *
 * @packageDocumentation
 */

import type { GlyphZValidationIssue } from './issues.js';
import type { GlyphZPresentation, GlyphZSceneManifest } from './types.js';

import { GlyphZManifestError } from '../errors/GlyphZManifestError.js';
import { ManifestWalker } from './validation/ManifestWalker.js';
import { RenderingChecker } from './validation/RenderingChecker.js';
import { SurfaceChecker } from './validation/SurfaceChecker.js';
import { IssueCollector } from './validation/ValueChecker.js';

/** The result of {@link validateManifest}. */
export type GlyphZValidationResult =
	| { readonly issues: readonly []; readonly manifest: GlyphZSceneManifest; readonly ok: true }
	| { readonly issues: readonly [GlyphZValidationIssue, ...GlyphZValidationIssue[]]; readonly ok: false };

/**
 * Validate a version 1 scene manifest without throwing.
 *
 * @param document - Parsed JSON from any source, trusted or not
 * @returns `{ ok: true, manifest }`, or `{ ok: false, issues }` listing every problem found
 */
export function validateManifest(document: unknown): GlyphZValidationResult {
	const issues = new IssueCollector();

	new ManifestWalker(issues).walk(document);
	const [firstIssue, ...otherIssues] = issues.issues;

	if (firstIssue === undefined) {
		return { issues: [], manifest: document as GlyphZSceneManifest, ok: true };
	}
	const nonEmpty: readonly [GlyphZValidationIssue, ...GlyphZValidationIssue[]] = [firstIssue, ...otherIssues];

	return { issues: Object.freeze(nonEmpty), ok: false };
}

/**
 * Validate surface content a host sends at run time, against the manifest it is for.
 *
 * @param content - The content, from any source
 * @param manifest - The validated manifest, for its asset keys
 * @returns Every problem found; empty when the content is valid
 */
export function validateSurfaceContent(content: unknown, manifest: GlyphZSceneManifest): readonly GlyphZValidationIssue[] {
	const issues = new IssueCollector();

	new SurfaceChecker(issues).checkContent(content, '', new Set(Object.keys(manifest.assets ?? {})));

	return Object.freeze(issues.issues);
}

/**
 * Validate run-time rendering overrides, for `setRendering`.
 *
 * @param overrides - The overrides, from a host
 * @param scenePresentation - The scene manifest's presentation, which a mapping or palette applies to when the
 *   overrides do not change it; without it, a mapping is checked only against a presentation the overrides name
 * @returns Every problem found; empty when they are valid
 */
export function validateRenderingOverrides(overrides: unknown, scenePresentation?: GlyphZPresentation): readonly GlyphZValidationIssue[] {
	const issues = new IssueCollector();

	new RenderingChecker(issues).checkOverrides(overrides, '', scenePresentation);

	return Object.freeze(issues.issues);
}

/**
 * Validate a version 1 scene manifest and return it typed, or throw.
 *
 * @param document - Parsed JSON from any source, trusted or not
 * @returns The same document, typed as a manifest
 * @throws {@link GlyphZManifestError} `UNSUPPORTED_SCHEMA_VERSION` for a newer schema version,
 *   otherwise `INVALID_MANIFEST`; `issues` lists every problem
 */
export function parseManifest(document: unknown): GlyphZSceneManifest {
	const result = validateManifest(document);

	if (result.ok) {
		return result.manifest;
	}
	const [first] = result.issues;
	const summary = `${String(result.issues.length)} problem(s); first at '${first.path}': ${first.message}`;

	if (result.issues.some((issue) => issue.code === 'UNSUPPORTED_SCHEMA_VERSION')) {
		throw new GlyphZManifestError('UNSUPPORTED_SCHEMA_VERSION', `Unsupported manifest schema version: ${summary}`, result.issues);
	}
	throw new GlyphZManifestError('INVALID_MANIFEST', `Invalid manifest: ${summary}`, result.issues);
}
