/**
 * Sine and cosine of an angle in degrees, from arithmetic alone.
 *
 * @remarks
 * `Math.sin` and `Math.cos` may differ in the last bit between JavaScript engines, which could
 * change a quantized cell from one browser to the next. These use only addition, multiplication
 * and division, which IEEE 754 rounds the same way everywhere: the angle is reduced exactly to
 * within 45° of a quarter turn, then Taylor series to the 13th and 14th power give an error below
 * 1e-13.
 *
 * @packageDocumentation
 */

const RADIANS_PER_DEGREE = Math.PI / 180;

/**
 * Sine of a small angle by its Taylor series.
 *
 * @param x - Radians, within ±π/4
 * @returns sin x
 */
function sinSmall(x: number): number {
	const square = x * x;
	let term = x;
	let sum = x;

	for (let power = 3; power <= 13; power += 2) {
		term *= -square / ((power - 1) * power);
		sum += term;
	}

	return sum;
}

/**
 * Cosine of a small angle by its Taylor series.
 *
 * @param x - Radians, within ±π/4
 * @returns cos x
 */
function cosSmall(x: number): number {
	const square = x * x;
	let term = 1;
	let sum = 1;

	for (let power = 2; power <= 14; power += 2) {
		term *= -square / ((power - 1) * power);
		sum += term;
	}

	return sum;
}

/**
 * Sine and cosine of an angle in degrees, identical on every JavaScript engine.
 *
 * @param degrees - Any finite angle
 * @returns Its sine and cosine
 */
export function sinCosDegrees(degrees: number): { readonly cos: number; readonly sin: number } {
	const quarter = Math.round(degrees / 90);
	const x = (degrees - quarter * 90) * RADIANS_PER_DEGREE;
	const sin = sinSmall(x);
	const cos = cosSmall(x);

	switch (((quarter % 4) + 4) % 4) {
		case 0: {
			return { cos, sin };
		}
		case 1: {
			return { cos: -sin, sin: cos };
		}
		case 2: {
			return { cos: -cos, sin: -sin };
		}
		default: {
			return { cos: sin, sin: -cos };
		}
	}
}
