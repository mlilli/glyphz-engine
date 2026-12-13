# Changesets

Each pull request that changes a published package adds a changeset (`pnpm changeset`) describing the change and its
semver bump. Merging to `main` collects pending changesets into a "Version Packages" pull request.
