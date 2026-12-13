# Manifest fixtures

- `valid/`: manifests that must validate with no issues.
- `invalid/<issue-code>.json`: each produces exactly one validation issue, whose code is the file name in upper snake
  case (`unknown-key.json` → `UNKNOWN_KEY`).
- `future/`: manifests from a newer schema version, which must fail with `UNSUPPORTED_SCHEMA_VERSION`.

`tests/integration/manifestFixtures.test.ts` checks every file here. All fixtures are CC0-1.0 test data.
