import { describe, expect, it } from 'vitest';

import { samples, testSettings } from '../../../test-support/strategies.js';
import { GlyphZCellBuffer } from '../../cells/GlyphZCellBuffer.js';
import { GLYPHZ_UNFILTERED_STRATEGY } from './index.js';

describe('GLYPHZ_UNFILTERED_STRATEGY', () => {
	it("fills each cell with the scene's own mean color, ignoring the palette", () => {
		expect(GLYPHZ_UNFILTERED_STRATEGY).toMatchObject({ mappings: ['native'], presentation: 'unfiltered' });
		const cells = new GlyphZCellBuffer(1, 1);

		GLYPHZ_UNFILTERED_STRATEGY.render(
			samples(2, 2, (x, y) => (x + y === 0 ? 0x12_34_57 : 0x12_34_56)),
			testSettings('native'),
			cells,
		);
		expect([cells.glyphIndices[0], cells.backgroundColors[0], cells.foregroundColors[0]]).toEqual([0, 0x12_34_56, 0x12_34_56]);
		expect(() => GLYPHZ_UNFILTERED_STRATEGY.render(samples(1, 2, () => 0), testSettings('native'), cells)).toThrow('renderUnfiltered');
	});
});
