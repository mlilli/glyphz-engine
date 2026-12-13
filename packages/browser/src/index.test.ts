import { describe, expect, it } from 'vitest';

import * as browser from './index.js';

describe('@glyphz/browser', () => {
	it('exports mount and its default probe timeout, and nothing else at run time', () => {
		expect(Object.keys(browser).sort()).toEqual(['GLYPHZ_DEFAULT_PROBE_TIMEOUT_MS', 'mount']);
		expect(browser.GLYPHZ_DEFAULT_PROBE_TIMEOUT_MS).toBe(3000);
	});
});
