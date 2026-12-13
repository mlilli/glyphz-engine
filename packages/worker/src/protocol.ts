/**
 * The host↔runtime control protocol.
 *
 * @remarks
 * A small typed message transport, the same in both directions whether the runtime lives in a
 * module worker or on the main thread. Every message is an envelope stamped with the protocol
 * version, a request id the reply echoes, and the host's generation: the runtime drops anything
 * from an older generation, so a reply can never land on a scene that replaced the one it was for.
 * Frames never cross the boundary: the runtime draws straight into its canvas.
 *
 * Errors cross as plain `{ code, message }` objects and are rebuilt into the matching
 * {@link GlyphZError} subclass with {@link reviveError}.
 *
 * @packageDocumentation
 */

import type { GlyphZInputs } from '@glyphz/core';

import {
	GlyphZAssetError,
	GlyphZCapabilityError,
	GlyphZError,
	type GlyphZErrorCode,
	GlyphZInputError,
	GlyphZManifestError,
	GlyphZRuntimeError,
	GlyphZWorkerError,
} from '@glyphz/schema';

import type { GlyphZProvidedImage } from './GlyphZAssetLoader.js';

/** The protocol version this build speaks. A host and runtime must agree exactly. */
export const GLYPHZ_PROTOCOL_VERSION = 1;

/** The canvas sizing a host asks for, in CSS pixels. */
export interface GlyphZViewport {
	/** Device pixels per CSS pixel; default 1. */
	readonly devicePixelRatio?: number;
	/** CSS pixels. */
	readonly height: number;
	/** CSS pixels. */
	readonly width: number;
}

/** Why the runtime is not animating. Reasons are independent: clearing one never clears another. */
export type GlyphZSuspensionReason = 'hidden' | 'offscreen' | 'user';

/** How the runtime's clock advances. */
export type GlyphZClockMode = 'manual' | 'realtime';

/** What the runtime is doing, as reported to the host. */
export type GlyphZLifecycleState = 'disposed' | 'error' | 'loading' | 'paused' | 'running' | 'still';

/** A plain, structured-cloneable error. */
export interface GlyphZErrorPayload {
	readonly code: GlyphZErrorCode;
	readonly message: string;
}

/** Measurements the host can ask for. */
export interface GlyphZDiagnostics {
	readonly cellSize: number;
	readonly columns: number;
	readonly executionPath: 'main-thread' | 'worker';
	/** `hashCellBuffer` (from `@glyphz/core`) of the last presented frame, or `''` before the first. */
	readonly frameHash: string;
	/** Milliseconds the last frame took to render and present. */
	readonly lastFrameMs: number;
	readonly presentedFrames: number;
	readonly rows: number;
	readonly state: GlyphZLifecycleState;
	readonly suspension: readonly GlyphZSuspensionReason[];
	readonly tick: number;
}

/** What INITIALIZE carries. `canvas` is transferred to a worker, or passed as-is on the main thread. */
export interface GlyphZInitializePayload {
	readonly canvas: OffscreenCanvas | { getContext(type: '2d'): unknown; height: number; width: number };
	/** `speed` scales scene time against wall time on the realtime clock: 0.8 issues 48 ticks a second. Default 1. */
	readonly clock: { readonly initialTick: number; readonly mode: GlyphZClockMode; readonly speed?: number };
	/** Every image asset the manifest declares, decoded by the host; bitmaps are transferred. */
	readonly images: Readonly<Record<string, GlyphZProvidedImage>>;
	readonly inputs: GlyphZInputs;
	readonly manifest: unknown;
	readonly reducedMotion: boolean;
	readonly seed: number;
	readonly suspension: readonly GlyphZSuspensionReason[];
	readonly viewport: GlyphZViewport;
}

/** Host → runtime messages, by type. */
export interface GlyphZHostMessages {
	ADVANCE: { readonly steps: number };
	DISPOSE: Record<string, never>;
	GET_DIAGNOSTICS: Record<string, never>;
	/** Protocol negotiation. `probe`, when given, is a throwaway canvas the runtime must draw on. */
	HELLO: { readonly probe?: OffscreenCanvas };
	HYDRATE_INPUTS: { readonly snapshot: GlyphZInputs };
	INITIALIZE: GlyphZInitializePayload;
	RENDER_STILL: Record<string, never>;
	RESIZE: { readonly viewport: GlyphZViewport };
	SET_INPUTS: { readonly patch: GlyphZInputs };
	SET_REDUCED_MOTION: { readonly enabled: boolean };
	SET_RENDERING: { readonly overrides: unknown };
	SET_SUSPENSION: { readonly reasons: readonly GlyphZSuspensionReason[] };
	UPDATE_SURFACE: { readonly content: unknown; readonly surfaceId: string };
}

/** Runtime → host messages, by type. */
export interface GlyphZRuntimeMessages {
	/** The request was applied. */
	ACK: Record<string, never>;
	DIAGNOSTICS: GlyphZDiagnostics;
	DISPOSED: Record<string, never>;
	ERROR: GlyphZErrorPayload;
	HELLO_ACK: { readonly canDraw: boolean; readonly protocolVersion: number };
	/** The first complete frame is on the canvas. */
	READY: Record<string, never>;
	/** Unsolicited: the lifecycle state changed. `requestId` is 0. */
	STATE_CHANGED: { readonly state: GlyphZLifecycleState };
}

/** One message on the wire. */
export interface GlyphZEnvelope<Type extends string, Payload> {
	readonly generation: number;
	readonly payload: Payload;
	readonly protocolVersion: typeof GLYPHZ_PROTOCOL_VERSION;
	readonly requestId: number;
	readonly type: Type;
}

/** Any host → runtime message. */
export type GlyphZHostMessage = {
	[Type in keyof GlyphZHostMessages]: GlyphZEnvelope<Type, GlyphZHostMessages[Type]>;
}[keyof GlyphZHostMessages];

/** Any runtime → host message. */
export type GlyphZRuntimeMessage = {
	[Type in keyof GlyphZRuntimeMessages]: GlyphZEnvelope<Type, GlyphZRuntimeMessages[Type]>;
}[keyof GlyphZRuntimeMessages];

const HOST_TYPES: ReadonlySet<string> = new Set<keyof GlyphZHostMessages>([
	'ADVANCE',
	'DISPOSE',
	'GET_DIAGNOSTICS',
	'HELLO',
	'HYDRATE_INPUTS',
	'INITIALIZE',
	'RENDER_STILL',
	'RESIZE',
	'SET_INPUTS',
	'SET_REDUCED_MOTION',
	'SET_RENDERING',
	'SET_SUSPENSION',
	'UPDATE_SURFACE',
]);

/**
 * Build an envelope.
 *
 * @param type - The message type
 * @param payload - Its payload
 * @param requestId - The request this is, or answers
 * @param generation - The host generation it belongs to
 * @returns The envelope
 */
export function envelope<Type extends string, Payload>(type: Type, payload: Payload, requestId: number, generation: number): GlyphZEnvelope<Type, Payload> {
	return { generation, payload, protocolVersion: GLYPHZ_PROTOCOL_VERSION, requestId, type };
}

/**
 * Whether a received value is a host message this build understands.
 *
 * @param value - Whatever arrived
 * @returns `true` for a well-formed envelope of a known host type, at any protocol version
 */
export function isHostMessage(value: unknown): value is GlyphZHostMessage {
	if (typeof value !== 'object' || value === null) {
		return false;
	}
	const candidate = value as Partial<Record<'generation' | 'payload' | 'protocolVersion' | 'requestId' | 'type', unknown>>;

	return (
		typeof candidate.type === 'string' &&
		HOST_TYPES.has(candidate.type) &&
		Number.isInteger(candidate.requestId) &&
		Number.isInteger(candidate.generation) &&
		typeof candidate.protocolVersion === 'number' &&
		typeof candidate.payload === 'object' &&
		candidate.payload !== null
	);
}

/**
 * Turn any thrown value into a plain error payload.
 *
 * @param error - The thrown value
 * @param fallback - The code for a value that is not a {@link GlyphZError}
 * @returns A structured-cloneable payload
 */
export function serializeError(error: unknown, fallback: GlyphZErrorCode): GlyphZErrorPayload {
	if (error instanceof GlyphZError) {
		return { code: error.code, message: error.message };
	}

	return { code: fallback, message: error instanceof Error ? error.message : String(error) };
}

/**
 * Rebuild a payload into the matching error class.
 *
 * @param payload - The plain error
 * @returns A {@link GlyphZError} subclass instance with the same code and message
 */
export function reviveError(payload: GlyphZErrorPayload): GlyphZError {
	const { code, message } = payload;

	switch (code) {
		case 'ASSET_LOAD_FAILED': {
			return new GlyphZAssetError(code, message);
		}
		case 'CANVAS_TRANSFER_FAILED':
		case 'WORKER_INITIALIZATION_FAILED':
		case 'WORKER_PROTOCOL_MISMATCH': {
			return new GlyphZWorkerError(code, message);
		}
		case 'INVALID_INPUT': {
			return new GlyphZInputError(code, message);
		}
		case 'INVALID_MANIFEST':
		case 'UNKNOWN_BEHAVIOR':
		case 'UNSUPPORTED_SCHEMA_VERSION': {
			return new GlyphZManifestError(code, message);
		}
		case 'RENDER_FAILED':
		case 'RUNTIME_DISPOSED': {
			return new GlyphZRuntimeError(code, message);
		}
		case 'UNSUPPORTED_CAPABILITY': {
			return new GlyphZCapabilityError(code, message);
		}
	}
}
