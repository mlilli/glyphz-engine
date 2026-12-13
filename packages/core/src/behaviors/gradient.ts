/**
 * `glyphz.procedural.gradient`: a linear two-color gradient for procedural layers.
 *
 * @remarks
 * Config: `from` and `to` (`#rrggbb`, default black and white) and `direction` (`vertical`, the
 * default, runs top to bottom; `horizontal` runs left to right). Stateless.
 *
 * @packageDocumentation
 */

import type { GlyphZBehavior } from '../registry/GlyphZBehaviorRegistry.js';

import { checkKeys, readColor, readOption } from './config.js';

/** The gradient's checked config. */
export interface GradientConfiguration {
	readonly direction: 'horizontal' | 'vertical';
	/** Packed start color. */
	readonly from: number;
	/** Packed end color. */
	readonly to: number;
}

/** The gradient behavior. */
export const GLYPHZ_GRADIENT = Object.freeze<GlyphZBehavior<GradientConfiguration, GradientConfiguration>>({
	configure(config): GradientConfiguration {
		const value = checkKeys(config, ['direction', 'from', 'to']);

		return {
			direction: readOption(value, 'direction', ['vertical', 'horizontal']),
			from: readColor(value, 'from', '#000000'),
			to: readColor(value, 'to', '#ffffff'),
		};
	},
	draw(state, target): void {
		const isVertical = state.direction === 'vertical';
		const steps = Math.max((isVertical ? target.height : target.width) - 1, 1);

		for (let row = 0; row < target.height; row += 1) {
			for (let column = 0; column < target.width; column += 1) {
				const progress = (isVertical ? row : column) / steps;
				const offset = (row * target.width + column) * 4;

				for (let channel = 0; channel < 3; channel += 1) {
					const shift = 16 - channel * 8;
					const start = (state.from >>> shift) & 0xff;
					const end = (state.to >>> shift) & 0xff;

					target.data[offset + channel] = Math.round(start + (end - start) * progress);
				}
				target.data[offset + 3] = 255;
			}
		}
	},
	initialize(configuration): GradientConfiguration {
		return configuration;
	},
	type: 'glyphz.procedural.gradient',
	version: 1,
});
