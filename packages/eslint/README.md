# @glyphz/eslint

The ESLint flat-config presets used inside the GlyphZ repository: `base` (style and correctness rules) and the three
runtime tiers, `isomorphic`, `workerSafe` and `browser`, which forbid the globals each tier must not touch. Internal to
this repository; not published.

```js
// packages/core/eslint.config.js
import { isomorphic } from '@glyphz/eslint/config';

export default isomorphic;
```

## License

Apache-2.0. See <https://github.com/mlilli/glyphz-engine/blob/main/LICENSE.md> and the bundled `NOTICE.md`.
