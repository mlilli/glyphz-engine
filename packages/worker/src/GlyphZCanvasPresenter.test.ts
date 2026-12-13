import { createImage, GlyphZCellBuffer } from '@glyphz/core';
import { describe, expect, it } from 'vitest';

import { type GlyphZCanvasContext, GlyphZCanvasPresenter } from './GlyphZCanvasPresenter.js';

/** A Canvas 2D context stand-in that records what the presenter does. */
class FakeContext implements GlyphZCanvasContext {
	readonly canvas = { height: 150, width: 300 };

	readonly created: string[] = [];

	readonly put: ImageData[] = [];

	createImageData(width: number, height: number): ImageData {
		this.created.push(`${String(width)}×${String(height)}`);

		return createImage(width, height) as ImageData;
	}

	putImageData(imageData: ImageData, dx: number, dy: number): void {
		expect([dx, dy]).toEqual([0, 0]);
		this.put.push(imageData);
	}
}

describe('GlyphZCanvasPresenter', () => {
	it('sizes the canvas to the grid and draws the frame', () => {
		const context = new FakeContext();
		const buffer = new GlyphZCellBuffer(3, 2);

		buffer.backgroundColors.fill(0xff_00_00);
		new GlyphZCanvasPresenter(context).present(buffer, 4);
		expect(context.canvas).toEqual({ height: 8, width: 12 });
		expect(context.created).toEqual(['12×8']);
		expect([...(context.put[0] as ImageData).data.slice(0, 4)]).toEqual([255, 0, 0, 255]);
	});

	it('draws native surfaces over the cells', () => {
		const context = new FakeContext();
		const screen = createImage(1, 1);

		screen.data.set([0, 200, 255, 255]);
		new GlyphZCanvasPresenter(context).present(new GlyphZCellBuffer(3, 2), 4, [{ image: screen, layerId: 'crt', opacity: 1, rect: { height: 0.5, width: 0.5, x: 0.5, y: 0.5 }, version: 1 }]);
		const data = (context.put[0] as ImageData).data;

		expect([...data.slice(0, 4)]).toEqual([0, 0, 0, 255]);
		expect([...data.slice((7 * 12 + 11) * 4, (7 * 12 + 11) * 4 + 4)]).toEqual([0, 200, 255, 255]);
	});

	it('reuses its image while the size holds and reallocates when it changes', () => {
		const context = new FakeContext();
		const presenter = new GlyphZCanvasPresenter(context);

		presenter.present(new GlyphZCellBuffer(3, 2), 4);
		presenter.present(new GlyphZCellBuffer(3, 2), 4);
		expect(context.put[1]).toBe(context.put[0]);
		presenter.present(new GlyphZCellBuffer(3, 2), 5);
		presenter.present(new GlyphZCellBuffer(3, 3), 5);
		expect(context.created).toEqual(['12×8', '15×10', '15×15']);
		expect(context.canvas).toEqual({ height: 15, width: 15 });
	});

	it('leaves an already-correct canvas size alone', () => {
		const context = new FakeContext();
		let writes = 0;
		const canvas = { height: 8, width: 12 };

		Object.defineProperty(context, 'canvas', {
			value: {
				get height(): number {
					return canvas.height;
				},
				set height(value: number) {
					writes += 1;
					canvas.height = value;
				},
				get width(): number {
					return canvas.width;
				},
				set width(value: number) {
					writes += 1;
					canvas.width = value;
				},
			},
		});
		new GlyphZCanvasPresenter(context).present(new GlyphZCellBuffer(3, 2), 4);
		expect(writes).toBe(0);
	});

	it('rejects a bad cell size before touching the canvas', () => {
		const context = new FakeContext();

		expect(() => new GlyphZCanvasPresenter(context).present(new GlyphZCellBuffer(1, 1), 1)).toThrow(RangeError);
		expect(context.put).toEqual([]);
	});
});
