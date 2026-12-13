# @glyphz/schema

The GlyphZ scene manifest contract: TypeScript types for schema version 1, a strict validator that reports every problem
with a JSON Pointer path, a migration chain for future versions, `toTicks()` for converting authored milliseconds to 60
Hz simulation ticks, and the GlyphZ error classes. Isomorphic, with no dependencies.

```ts
import { parseManifest, toTicks } from '@glyphz/schema';

const manifest = parseManifest(untrustedJson); // throws GlyphZManifestError with `issues`
toTicks(3000); // 180
```

Subpath `@glyphz/schema/migrations` exports `GlyphZManifestMigrator`.

## License

Apache-2.0. See <https://github.com/mlilli/glyphz-engine/blob/main/LICENSE.md> and the bundled `NOTICE.md`.
