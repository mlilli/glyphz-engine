/**
 * Composes a scene's layers into the sample buffer a rendering strategy reads.
 *
 * @remarks
 * Layers draw in manifest order over opaque black. A layer's rectangle is its normalized transform
 * plus any offsets from bindings and behaviors, rounded to whole samples. Bindings replace the
 * property they drive; behaviors then add their offsets and multiply opacity. Lit layers take the
 * environment's light; under neutral light they draw exactly as unlit ones. Emissive masks glow on
 * top of each layer. Layers showing a natively presented surface are left out and reported by
 * {@link LayerComposer.overlays} instead, for the presenter to draw sharp over the frame. Resized images are
 * kept per layer and size, so a static image is resampled once per density, not once per frame; a
 * surface is resampled again only when its content changes. A sprite keeps every frame it has shown at
 * the current size, unless all of them together would take too much memory; then it keeps the latest.
 *
 * @packageDocumentation
 */

import type { GlyphZDithering, GlyphZLayer, GlyphZScreenEffect } from '@glyphz/schema';

import type { GlyphZBindingTrack } from '../bindings/GlyphZBindingTrack.js';
import type { GlyphZSurfaceDisplay } from '../surfaces/GlyphZSurfaceDisplay.js';
import type { LayerPicture, LayerPlan, ScenePlan } from './compileScene.js';

import { addEmissive, blendLit } from '../lighting/blendLit.js';
import { GLYPHZ_NEUTRAL_LIGHT, type GlyphZLight, isNeutralLight } from '../lighting/GlyphZLight.js';
import { opacityAtHour } from '../lighting/hourKeys.js';
import { blendImage, blendSolid, createImage, type GlyphZImage, type GlyphZRect, GlyphZSampleBuffer, resampleImage } from '../pixels/GlyphZImage.js';
import { cellAt } from './spriteFrames.js';

/** The most resized pixels one sprite sheet may keep (16 MiB of RGBA); past it, only the latest frame is kept. */
const MAX_KEPT_SPRITE_PIXELS = 4 * 1024 * 1024;

/** A layer's evaluated placement and opacity at one tick. */
interface LayerState {
	readonly opacity: number;
	readonly rect: GlyphZRect;
}

/** A layer's opacity and normalized rectangle at one tick, before rounding to samples. */
interface LayerPlacement {
	readonly height: number;
	readonly opacity: number;
	readonly width: number;
	readonly x: number;
	readonly y: number;
}

/**
 * A natively presented surface for one frame: drawn over the rendered frame at the canvas's own
 * resolution. `rect` is normalized to the scene, like a layer transform.
 */
/** Dithering for a screen when the caller gives none. */
const NO_DITHERING: GlyphZDithering = { algorithm: 'none', intensity: 0 };

export interface GlyphZOverlay {
	/** The scene's dithering this frame, for a screen's `ditherLevels`. */
	readonly dithering?: GlyphZDithering;
	readonly image: GlyphZImage;
	/** The layer that shows the surface. */
	readonly layerId: string;
	readonly opacity: number;
	/** Perspective corners within `rect` (top-left, top-right, bottom-right, bottom-left), when set. */
	readonly quad?: GlyphZLayer['quad'];
	readonly rect: { readonly height: number; readonly width: number; readonly x: number; readonly y: number };
	/** Picture-tube effects, when the surface declares any. */
	readonly screen?: GlyphZScreenEffect;
	/** The surface's content version; it changes whenever the image does. */
	readonly version: number;
}

/** Whether a layer shows a natively presented surface, which the composer leaves to the presenter. */
function isNative(plan: LayerPlan): plan is { readonly pixels: { readonly display: GlyphZSurfaceDisplay; readonly kind: 'surface' } } & LayerPlan {
	return plan.pixels.kind === 'surface' && plan.pixels.display.isNative;
}

/** Composes layers; one per scene. */
export class LayerComposer {
	private _samples: GlyphZSampleBuffer | undefined;

	/** Per layer, picture or sheet cell: the resized image or reusable canvas, and its size. */
	private readonly _images = new Map<object, { readonly image: GlyphZImage; readonly key: string }>();

	private readonly _plan: ScenePlan;

	private readonly _tracks: ReadonlyMap<string, GlyphZBindingTrack>;

	/**
	 * @param plan - The compiled scene
	 * @param tracks - Binding tracks by binding id
	 */
	constructor(plan: ScenePlan, tracks: ReadonlyMap<string, GlyphZBindingTrack>) {
		this._plan = plan;
		this._tracks = tracks;
	}

	/**
	 * Compose every layer at a tick.
	 *
	 * @param width - Samples per row
	 * @param height - Rows of samples
	 * @param tick - The tick to show
	 * @param light - The environment's light at that tick
	 * @param hour - The hour of the day at that tick, for layers with opacity by hour
	 * @returns The sample buffer, reused while the size is unchanged
	 */
	compose(width: number, height: number, tick: number, light: GlyphZLight = GLYPHZ_NEUTRAL_LIGHT, hour = 0): GlyphZSampleBuffer {
		if (this._samples?.width !== width || this._samples.height !== height) {
			this._samples = new GlyphZSampleBuffer(width, height);
		}
		const samples = this._samples;
		const isNeutral = isNeutralLight(light);

		samples.fill(0);
		for (const plan of this._plan.layers) {
			if (isNative(plan)) {
				continue;
			}
			const state = this._evaluate(plan, width, height, tick, hour);

			if (state === undefined) {
				continue;
			}
			const { material } = plan;
			const cell = plan.pixels.kind === 'sprite' ? cellAt(plan.pixels.animation, tick, this._bound(plan, 'frame', tick)) : 0;
			const source = this._sourceFor(plan, state.rect, tick, cell);

			if (material.isLit && !isNeutral) {
				const shadow = material.shadow === undefined ? undefined : this._picture(material.shadow, state.rect, cell);

				blendLit(samples, state.rect, source, state.opacity, shadow === undefined ? { light } : { light, shadow });
			} else if (typeof source === 'number') {
				blendSolid(samples, state.rect, source, state.opacity);
			} else {
				blendImage(samples, state.rect, source, state.opacity);
			}
			if (material.emissive !== undefined) {
				const { emissive } = material;
				const intensity = this._bound(plan, 'emissiveIntensity', tick) ?? emissive.intensity;
				const strength = intensity * (emissive.isScaled ? light.emissive : 1) * state.opacity;

				addEmissive(samples, state.rect, this._picture(emissive.mask, state.rect, cell), strength);
			}
		}

		return samples;
	}

	/**
	 * The natively presented surfaces at a tick, in layer order, skipping any that are hidden.
	 *
	 * @param tick - The tick to show
	 * @param hour - The hour of the day at that tick, for layers with opacity by hour
	 * @param dithering - The scene's dithering this frame, passed on to screens that dither
	 * @returns One overlay per visible native-surface layer
	 */
	overlays(tick: number, hour = 0, dithering: GlyphZDithering = NO_DITHERING): GlyphZOverlay[] {
		const overlays: GlyphZOverlay[] = [];

		for (const plan of this._plan.layers) {
			if (!isNative(plan)) {
				continue;
			}
			const placement = this._place(plan, tick, hour);

			if (placement !== undefined && placement.opacity > 0) {
				const { display } = plan.pixels;
				const { opacity, ...rect } = placement;

				const { quad } = plan.layer;
				const hasScreen = Object.keys(display.screen).length > 0;

				overlays.push({
					image: display.image,
					layerId: plan.layer.id,
					opacity,
					rect,
					version: display.version,
					...(quad === undefined ? {} : { quad }),
					...(hasScreen ? { dithering, screen: display.screen } : {}),
				});
			}
		}

		return overlays;
	}

	private _bound(plan: LayerPlan, property: string, tick: number): number | undefined {
		const bindingId = plan.bindings.get(property);

		return bindingId === undefined ? undefined : (this._tracks.get(bindingId) as GlyphZBindingTrack).valueAt(tick);
	}

	private _canvasFor(plan: LayerPlan, width: number, height: number): GlyphZImage {
		const key = `${String(width)}×${String(height)}`;
		const cached = this._images.get(plan);

		if (cached?.key === key) {
			cached.image.data.fill(0);

			return cached.image;
		}
		const image = createImage(width, height);

		this._images.set(plan, { image, key });

		return image;
	}

	private _evaluate(plan: LayerPlan, width: number, height: number, tick: number, hour: number): LayerState | undefined {
		const placement = this._place(plan, tick, hour);

		if (placement === undefined) {
			return undefined;
		}
		const { opacity } = placement;
		// Position and size round separately, so a moving layer keeps a constant size.
		const left = Math.round(placement.x * width);
		const top = Math.round(placement.y * height);
		const rect: GlyphZRect = {
			bottom: top + Math.round(placement.height * height),
			left,
			right: left + Math.round(placement.width * width),
			top,
		};

		if (opacity === 0 || rect.right <= rect.left || rect.bottom <= rect.top) {
			return undefined;
		}

		return { opacity, rect };
	}

	/** Opacity and normalized rectangle from the transform, bindings, behaviors and hour; `undefined` when hidden. */
	private _place(plan: LayerPlan, tick: number, hour: number): LayerPlacement | undefined {
		const { layer } = plan;

		if (layer.visible === false) {
			return undefined;
		}
		let opacity = this._bound(plan, 'opacity', tick) ?? layer.opacity ?? 1;
		let offsetX = this._bound(plan, 'offsetX', tick) ?? 0;
		let offsetY = this._bound(plan, 'offsetY', tick) ?? 0;

		for (const instance of plan.adjusters) {
			const adjustment = instance.behavior.evaluate?.(instance.state, { tick }) ?? {};

			opacity *= adjustment.opacity ?? 1;
			offsetX += adjustment.offsetX ?? 0;
			offsetY += adjustment.offsetY ?? 0;
		}
		if (plan.material.opacityByHour !== undefined) {
			opacity *= opacityAtHour(plan.material.opacityByHour, hour);
		}
		const { transform } = layer;

		return { height: transform.height, opacity: Math.min(Math.max(opacity, 0), 1), width: transform.width, x: transform.x + offsetX, y: transform.y + offsetY };
	}

	/** A layer's picture resized to its rectangle: the whole image, or one cell of a sheet. */
	private _picture(picture: LayerPicture, rect: GlyphZRect, cell: number): GlyphZImage {
		const { cells, image } = picture;

		if (cells === undefined) {
			return this._resized(picture, image, rect);
		}
		const region = cells[cell] as GlyphZRect;
		const pixels = cells.length * (rect.right - rect.left) * (rect.bottom - rect.top);

		return this._resized(pixels > MAX_KEPT_SPRITE_PIXELS ? picture : region, image, rect, cell, region);
	}

	/** A source image, or a region of it, resized to a rectangle; cached per owner until the size or the version changes. */
	private _resized(owner: object, source: GlyphZImage, rect: GlyphZRect, version = 0, region?: GlyphZRect): GlyphZImage {
		const key = `${String(rect.right - rect.left)}×${String(rect.bottom - rect.top)}#${String(version)}`;
		const cached = this._images.get(owner);

		if (cached?.key === key) {
			return cached.image;
		}
		const image = resampleImage(source, rect.right - rect.left, rect.bottom - rect.top, region);

		this._images.set(owner, { image, key });

		return image;
	}

	/** The layer's pixels for this frame: an image the size of its rectangle, or a solid color. */
	private _sourceFor(plan: LayerPlan, rect: GlyphZRect, tick: number, cell: number): GlyphZImage | number {
		switch (plan.pixels.kind) {
			case 'image':
			case 'sprite': {
				return this._picture(plan.pixels.picture, rect, cell);
			}
			case 'procedural': {
				const image = this._canvasFor(plan, rect.right - rect.left, rect.bottom - rect.top);
				const { instance } = plan.pixels;

				// The compiler rejects a procedural layer whose behavior cannot draw.
				instance.behavior.draw?.(instance.state, image, { tick });

				return image;
			}
			case 'solid': {
				return plan.pixels.color;
			}
			case 'surface': {
				const { display } = plan.pixels;

				return this._resized(plan, display.image, rect, display.version);
			}
		}
	}
}
