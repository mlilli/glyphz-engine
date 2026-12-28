/**
 * Scene manifest, schema version 1.
 *
 * @remarks
 * A manifest is plain JSON: portable, independently validatable, and versioned separately from the
 * engine. Coordinates are normalized with a top-left origin. Layers draw in the order listed;
 * `depth` affects parallax, never order.
 *
 * Sections the specification reserves for later versions (`surfaces`, `timelines`,
 * `environment`, `presets`) are not part of version 1; the validator rejects them with
 * `UNSUPPORTED_CAPABILITY` rather than ignoring them.
 *
 * @packageDocumentation
 */

/** The manifest schema version this package reads and writes. */
export const GLYPHZ_SCHEMA_VERSION = 1;

/** Any JSON value. */
export type GlyphZJsonValue =
	| boolean
	| number
	| string
	| { readonly [key: string]: GlyphZJsonValue }
	| null
	| readonly GlyphZJsonValue[];

/** A JSON object. */
export type GlyphZJsonObject = Readonly<Record<string, GlyphZJsonValue>>;

/** The presentation modes. */
export type GlyphZPresentation = 'ansi' | 'ascii' | 'binary' | 'braille' | 'custom' | 'pixel' | 'unfiltered';

/** Every presentation mode, in specification order. */
export const GLYPHZ_PRESENTATIONS: readonly GlyphZPresentation[] = Object.freeze([
	'ansi',
	'ascii',
	'binary',
	'braille',
	'pixel',
	'custom',
	'unfiltered',
]);

/**
 * The mappings each presentation mode implements; the first is its default.
 *
 * @remarks
 * - `ansi` `quadrant`: 2×2 block masks in two palette colors.
 * - `ascii` `ramp`: a glyph per cell by brightness; `spatial`: the glyph whose shape best matches the cell.
 * - `binary` `bits`: zeros and ones where the scene is lit; `hex`: hexadecimal digits by brightness.
 * - `braille` `dots`: eight dots per cell on the palette's darkest color; `contrast`: the dots in one palette
 *   color over another, both taken from the cell.
 * - `pixel` `nearest`: one palette color per cell.
 * - `custom` `ramp` and `spatial`: as for `ascii`, over a glyph set the host provides.
 * - `unfiltered` `native`: the scene's own colors, one per cell, with no palette or dithering.
 */
export const GLYPHZ_PRESENTATION_MAPPINGS: Readonly<Record<GlyphZPresentation, readonly [string, ...string[]]>> = Object.freeze({
	ansi: Object.freeze(['quadrant'] as const),
	ascii: Object.freeze(['ramp', 'spatial'] as const),
	binary: Object.freeze(['bits', 'hex'] as const),
	braille: Object.freeze(['dots', 'contrast'] as const),
	custom: Object.freeze(['ramp', 'spatial'] as const),
	pixel: Object.freeze(['nearest'] as const),
	unfiltered: Object.freeze(['native'] as const),
});

/** Dithering algorithms. Ordered (Bayer) dithering comes first; error diffusion and blue noise follow. */
export type GlyphZDitheringAlgorithm = 'bayer' | 'none';

/**
 * How a palette color is chosen for each sample. `nearest` (the default) takes the closest color. `brightness` ranks
 * the palette from darkest to lightest and picks by the sample's brightness alone, spreading the scene's tones evenly
 * over every step, so a one-hue palette turns any scene monochrome.
 */
export type GlyphZColorMatching = 'brightness' | 'nearest';

/** Every color matching, in a stable order. */
export const GLYPHZ_COLOR_MATCHINGS: readonly GlyphZColorMatching[] = Object.freeze(['nearest', 'brightness']);

/** How the scene fills a viewport of a different aspect ratio. */
export type GlyphZFit = 'contain' | 'cover';

/** Layer blend modes. Advanced blends follow the vertical slice. */
export type GlyphZBlendMode = 'normal';

/** Easing curves for binding transitions. */
export type GlyphZEasing = 'ease-in-out' | 'ease-in' | 'ease-out' | 'linear';

/** What a transition does when its input changes again before it finishes. */
export type GlyphZInterruptPolicy = 'continue-from-current';

/** A point in normalized scene coordinates. */
export interface GlyphZPoint {
	readonly x: number;
	readonly y: number;
}

/** Descriptive metadata. `license` is the scene's own license, not the engine's. */
export interface GlyphZMetadata {
	readonly author?: string;
	readonly description?: string;
	readonly license: string;
	readonly title: string;
}

/** The scene's coordinate frame. */
export interface GlyphZViewport {
	/** Point of the scene kept in view when cropping, each axis 0–1. */
	readonly anchor?: GlyphZPoint;
	/** Authored width divided by height. */
	readonly aspectRatio: number;
	readonly coordinateSpace: 'normalized';
	readonly fit: GlyphZFit;
}

/** The character grid. */
export interface GlyphZGrid {
	/** Whether the host may lower the column count to hold frame rate. */
	readonly adaptive?: boolean;
	/** Columns at full quality. */
	readonly columns: number;
}

/** One stage of a resolution evolution. */
export interface GlyphZResolutionKeyframe {
	/** Columns from this point until the next keyframe. */
	readonly columns: number;
	/** Where the stage starts, as a fraction of the duration, 0–1. */
	readonly progress: number;
}

/**
 * A stepped change of grid density over the first moments of a scene, from a coarse but crisp
 * first frame to the full grid. Each keyframe's density holds until the next; there is no blur or
 * interpolation between them. It runs once, from tick 0, and is skipped under reduced motion.
 */
export interface GlyphZResolutionEvolution {
	/** Length in milliseconds; converted to whole ticks. */
	readonly durationMs: number;
	/** Stages in order: the first at progress 0, the last at progress 1 with the grid's columns. */
	readonly keyframes: readonly GlyphZResolutionKeyframe[];
}

/** Dithering settings. */
export interface GlyphZDithering {
	readonly algorithm: GlyphZDitheringAlgorithm;
	/** Strength, 0–1. */
	readonly intensity: number;
}

/** The default presentation for the scene. */
export interface GlyphZRendering {
	/** How palette colors are chosen. Default `nearest`. Ignored by `unfiltered`. */
	readonly colorMatching?: GlyphZColorMatching;
	readonly dithering?: GlyphZDithering;
	readonly grid: GlyphZGrid;
	/** Character mapping within the presentation mode, for example `quadrant`. */
	readonly mapping?: string;
	/** Key of an entry in `palettes`. */
	readonly palette?: string;
	readonly presentation: GlyphZPresentation;
	/** A stepped startup from coarse to full density. */
	readonly resolutionEvolution?: GlyphZResolutionEvolution;
}

/**
 * Rendering changes a host applies at run time with `setRendering`, for tuning. Each call replaces
 * the previous overrides; an empty object returns to the manifest's own settings.
 */
export interface GlyphZRenderingOverrides {
	/** How palette colors are chosen, replacing the manifest's. Not `brightness` with `unfiltered`. */
	readonly colorMatching?: GlyphZColorMatching;
	/** Grid columns, replacing the manifest's; also ends any resolution evolution. */
	readonly columns?: number;
	readonly dithering?: GlyphZDithering;
	/** One of the presentation's mappings; default its first, or the manifest's when the presentation is unchanged. */
	readonly mapping?: string;
	/** `#rrggbb` colors replacing the manifest's palette, 1 to 256 of them. Not with `unfiltered`. */
	readonly palette?: readonly string[];
	/** A presentation mode replacing the manifest's; the host must have provided its strategy. */
	readonly presentation?: GlyphZPresentation;
}

/** A layer drawn from an image asset. */
export interface GlyphZImageSource {
	/** Key of an entry in `assets`. */
	readonly asset: string;
	readonly type: 'image';
}

/**
 * A layer drawn from a sprite sheet: an image cut into equal cells, shown one at a time. Each cell
 * fills the layer's rectangle. The layer's emissive and shadow masks are sheets with the same grid,
 * so light follows the frame.
 *
 * Bind the layer's `frame` property to choose the frame from an input instead of the clock; with a
 * transition, a door swings open and shut.
 */
export interface GlyphZSpriteSource {
	/** Key of an entry in `assets`: the sheet. Its size must divide evenly into the grid. */
	readonly asset: string;
	/** Cells across the sheet, 1–256. Default 1. */
	readonly columns?: number;
	/** How long each frame shows, in whole milliseconds, rounded up to whole ticks. Default: hold the first frame. */
	readonly frameDurationMs?: number;
	/**
	 * Cells to play, in order, counted from 0 at the top left, along each row and then down. Repeat a
	 * cell to hold it longer. Default: every cell once.
	 */
	readonly frames?: readonly number[];
	/** Whether to start again after the last frame (the default) or hold it. */
	readonly loop?: boolean;
	/** Cells down the sheet, 1–256. Default 1. */
	readonly rows?: number;
	readonly type: 'sprite';
}

/** A layer generated by a behavior. */
export interface GlyphZProceduralSource {
	/** `id` of an entry in `behaviors`. */
	readonly behavior: string;
	readonly type: 'procedural';
}

/** A layer filled with one color. */
export interface GlyphZSolidSource {
	/** `#rrggbb`. */
	readonly color: string;
	readonly type: 'solid';
}

/** A layer that shows a dynamic surface, such as a CRT screen. */
export interface GlyphZSurfaceSource {
	/** Key of an entry in `surfaces`. */
	readonly surface: string;
	readonly type: 'surface';
}

/** Where a layer's pixels come from. */
export type GlyphZLayerSource = GlyphZImageSource | GlyphZProceduralSource | GlyphZSolidSource | GlyphZSpriteSource | GlyphZSurfaceSource;

/** What a surface shows. The host replaces it at run time with `updateSurface`. */
export type GlyphZSurfaceContent =
	/** An image asset, drawn to fill the surface. */
	| { readonly assetId: string; readonly type: 'image-asset' }
	/**
	 * Lines of text in the surface's colors, one 8 × 8 pixel cell per character. When there are more
	 * lines than fit, the last ones show, as on a terminal; long lines are cut at the right edge.
	 * `cursor` draws a solid block after the last character, as a terminal's cursor; a host blinks it
	 * by sending the same lines with `cursor` on and off.
	 */
	| { readonly cursor?: boolean; readonly lines: readonly string[]; readonly type: 'text' };

/**
 * How a surface reaches the screen. `cells` (the default) composes it with the other layers and
 * renders it through the scene's strategy, like any image. `native` draws it over the finished
 * frame at the canvas's own resolution, so small text stays sharp; its layers still set where it
 * goes and how opaque it is.
 */
export type GlyphZSurfacePresentation = 'cells' | 'native';

/**
 * How a natively presented surface looks on its glass, for a picture-tube screen. Every effect is
 * off by default.
 */
export interface GlyphZScreenEffect {
	/** Rounded glass corners, as a fraction of the shorter side, 0–0.5. */
	readonly cornerRadius?: number;
	/** How much the picture bulges toward the viewer, 0–1, as on a convex tube. */
	readonly curvature?: number;
	/**
	 * Color levels per channel, 2–32, for ordered dithering in the surface's own pixels. The strength
	 * follows the scene's `rendering.dithering` (and live overrides); off when that is `none`.
	 */
	readonly ditherLevels?: number;
	/** A soft reflection on the glass, 0–1. */
	readonly glare?: number;
	/** Dark gaps between the surface's pixel rows (and fainter between columns), 0–1. */
	readonly scanlines?: number;
	/** Darkening toward the glass edges, 0–1. */
	readonly vignette?: number;
}

/**
 * A small display with its own resolution and colors, such as a CRT screen in a painted room. Layers
 * show it through a `surface` source, scaled to their rectangle.
 */
export interface GlyphZSurface {
	/** Text cell width in pixels: 8 (default), or 6 for narrow 1980s text. Cells are 8 pixels tall. */
	readonly cellWidth?: 6 | 8;
	readonly colors: {
		/** `#rrggbb` behind text. */
		readonly background: string;
		/** `#rrggbb` text. */
		readonly foreground: string;
	};
	/** Height in pixels, a multiple of 8. */
	readonly height: number;
	/** Content before the host sends any. Default: blank. */
	readonly initial?: GlyphZSurfaceContent;
	/** Default `cells`. */
	readonly presentation?: GlyphZSurfacePresentation;
	/** How much every other pixel row darkens, 0–1, for a CRT look. Default 0. */
	readonly scanlines?: number;
	/** Picture-tube effects, for `presentation: 'native'` only. */
	readonly screen?: GlyphZScreenEffect;
	readonly type: 'bitmap-text';
	/** Width in pixels, a multiple of the cell width. */
	readonly width: number;
}

/** A layer's placement in normalized coordinates. Positions may lie outside 0–1 for overscan. */
export interface GlyphZTransform {
	readonly height: number;
	readonly width: number;
	readonly x: number;
	readonly y: number;
}

/** A layer's emissive light: a mask whose colored pixels glow, unaffected by ambient light. */
export interface GlyphZEmissive {
	/** Key of an image asset the size of the layer's art (for a sprite, a sheet with its grid); its color times its alpha is the light. */
	readonly mask: string;
	/** Brightness multiplier, 0–4. Default 1. Bindable as `emissiveIntensity`. */
	readonly intensity?: number;
	/**
	 * `environment` (the default) scales the light by the environment's `emissive` factor, so it
	 * fades in at dusk; `none` keeps it at full strength, as for a screen or an indicator lamp.
	 */
	readonly scaling?: 'environment' | 'none';
}

/** A layer's opacity at one hour of the day. */
export interface GlyphZHourOpacity {
	/** 0 up to, not including, 24. Entries rise strictly. */
	readonly hour: number;
	/** 0–1. */
	readonly opacity: number;
}

/** How a layer responds to the environment's light. */
export interface GlyphZMaterial {
	readonly emissive?: GlyphZEmissive;
	/**
	 * Whether ambient and directional light tint and darken the layer. Default `true`, except for
	 * surface layers, which give off their own light.
	 */
	readonly lit?: boolean;
	/**
	 * Opacity by hour of the day, interpolated like lighting keyframes, across midnight too; it
	 * multiplies the layer's other opacity. Fades between versions of the same art, such as a day
	 * and a night painting. Needs an `environment`.
	 */
	readonly opacityByHour?: readonly GlyphZHourOpacity[];
	/** Key of an image asset the size of the layer's art (for a sprite, a sheet with its grid); its alpha blocks directional light. */
	readonly shadow?: string;
}

/** One entry in the ordered scene graph. */
export interface GlyphZLayer {
	/** `id`s of entries in `behaviors` attached to this layer, in tick order. */
	readonly behaviors?: readonly string[];
	readonly blend?: GlyphZBlendMode;
	/** Parallax depth, 0 or more. */
	readonly id: string;
	readonly depth?: number;
	/** 0–1. */
	readonly material?: GlyphZMaterial;
	readonly opacity?: number;
	/**
	 * Corners of a natively presented surface within the layer's rectangle, each axis 0–1, in the
	 * order top-left, top-right, bottom-right, bottom-left: the surface is drawn in perspective onto
	 * them, as on a screen seen at an angle. Only for layers showing a native surface.
	 */
	readonly quad?: readonly [GlyphZPoint, GlyphZPoint, GlyphZPoint, GlyphZPoint];
	/** Layers in the same group may be composed together. */
	readonly renderGroup?: string;
	readonly source: GlyphZLayerSource;
	readonly transform: GlyphZTransform;
	readonly visible?: boolean;
}

/** An image resource. `src` is relative to the manifest, or an `https:` URL; the host resolves it. */
export interface GlyphZAsset {
	readonly height?: number;
	readonly src: string;
	readonly type: 'image';
	readonly width?: number;
}

/** A named indexed palette. */
export interface GlyphZPalette {
	/** `#rrggbb` colors. */
	readonly colors: readonly string[];
}

/** A boolean input. */
export interface GlyphZBooleanInput {
	readonly default: boolean;
	readonly type: 'boolean';
}

/** A numeric input with optional inclusive bounds. */
export interface GlyphZNumberInput {
	readonly default: number;
	readonly maximum?: number;
	readonly minimum?: number;
	readonly type: 'number';
}

/** A string input, optionally limited to listed values. */
export interface GlyphZStringInput {
	readonly default: string;
	readonly enum?: readonly string[];
	readonly type: 'string';
}

/** A declared input the host can set. */
export type GlyphZInputDeclaration = GlyphZBooleanInput | GlyphZNumberInput | GlyphZStringInput;

/** How a binding animates between values. */
export interface GlyphZTransition {
	/** Converted to whole 60 Hz ticks with `toTicks`. */
	readonly durationMs: number;
	readonly easing: GlyphZEasing;
	readonly interrupt: GlyphZInterruptPolicy;
}

/** The layer property a binding drives. */
export interface GlyphZBindingTarget {
	/** `id` of a layer. */
	readonly layer: string;
	readonly property: string;
}

/** A finite declarative mapping from an input to a layer property. Not a programming language. */
export interface GlyphZBinding {
	readonly id: string;
	/**
	 * Input value (as its JSON text: `"true"`, `"false"`, or a string enum value) to target value.
	 * Omitted for numeric inputs, which pass through unchanged.
	 */
	readonly mapping?: Readonly<Record<string, number>>;
	/** Name of an entry in `inputs`. */
	readonly source: string;
	readonly target: GlyphZBindingTarget;
	readonly transition?: GlyphZTransition;
}

/** An instance of a registered behavior. The behavior's code is registered by the host, never loaded from here. */
export interface GlyphZBehaviorInstance {
	readonly id: string;
	readonly config?: GlyphZJsonObject;
	/** Namespaced behavior type, for example `glyphz.environment.cloud-field`. */
	readonly type: string;
	readonly version: number;
}

/** A color and how strongly it applies. */
export interface GlyphZLightColor {
	readonly color: string;
	/** 0–2 for ambient light, 0–1 for directional light. */
	readonly intensity: number;
}

/** Light from one direction, approximated across each lit layer as a ramp toward the light. */
export interface GlyphZDirectionalLight extends GlyphZLightColor {
	/** Where the light comes from, in degrees clockwise from straight above: 90 is from the right. */
	readonly angle: number;
}

/** The light at one hour of the day. Between keyframes every value is interpolated, around midnight too. */
export interface GlyphZLightKeyframe {
	/** Light every lit layer receives; its color multiplies the layer's. */
	readonly ambient: GlyphZLightColor;
	readonly directional?: GlyphZDirectionalLight;
	/** Factor, 0–1, for emissive light that follows the environment. Default 1. */
	readonly emissive?: number;
	/** 0 up to, not including, 24. Keyframes rise strictly. */
	readonly hour: number;
}

/** Where the hour of the day comes from. */
export type GlyphZTimeOfDay =
	/** A day of `dayLengthMs` of scene time, starting at `startHour`; reduced motion holds `startHour`. */
	| { readonly dayLengthMs: number; readonly startHour: number; readonly type: 'cycle' }
	/** One hour, always. */
	| { readonly hour: number; readonly type: 'fixed' }
	/** A host input: a number input whose `minimum` is at least 0 and `maximum` at most 24. */
	| { readonly input: string; readonly type: 'input' };

/** Time of day and the light it brings. */
export interface GlyphZEnvironment {
	readonly lighting: readonly GlyphZLightKeyframe[];
	readonly timeOfDay: GlyphZTimeOfDay;
}

/** A complete version 1 scene manifest. */
export interface GlyphZSceneManifest {
	readonly assets?: Readonly<Record<string, GlyphZAsset>>;
	readonly behaviors?: readonly GlyphZBehaviorInstance[];
	readonly bindings?: readonly GlyphZBinding[];
	/** Time of day and lighting. Without it, every layer shows its own colors. */
	readonly environment?: GlyphZEnvironment;
	/** Namespaced data for tools (`vendor.name` keys). The runtime never reads it. */
	readonly id: string;
	readonly extensions?: GlyphZJsonObject;
	readonly inputs?: Readonly<Record<string, GlyphZInputDeclaration>>;
	readonly layers: readonly GlyphZLayer[];
	readonly metadata: GlyphZMetadata;
	readonly palettes?: Readonly<Record<string, GlyphZPalette>>;
	readonly rendering: GlyphZRendering;
	readonly schemaVersion: typeof GLYPHZ_SCHEMA_VERSION;
	readonly surfaces?: Readonly<Record<string, GlyphZSurface>>;
	readonly viewport: GlyphZViewport;
}
