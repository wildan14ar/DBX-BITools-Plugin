# Contributing to BITools

Thanks for helping improve BITools. Bug reports, docs fixes, chart improvements, and MCP tools are all welcome.

## Before you start

- Search existing issues before opening a new one.
- For bugs, include DBX version, plugin version, connection type, and steps to reproduce.
- Do not commit secrets, `.dbx-dev/`, `dist/`, `ui/`, or `engine/target/`.

## Development setup

```bash
bun install
bun test
bun run typecheck
npx @dbx-app/plugin-cli dev --path . --port 5190
```

Open `http://127.0.0.1:5190` exactly. The dev host is Host API 1.0.0, so query/storage features only work in real DBX 0.6+.

After changing Rust code, rebuild the sidecar with:

```bash
npx @dbx-app/plugin-cli package .
```

## Conventions

- Keep React components in `src/components/`, shared state in `src/hooks/`, and pure logic in `src/lib/` or `src/dashboard.ts`.
- Keep Rust modules split by concern under `engine/src/core/` and `engine/src/tools/`.
- Styling uses Tailwind classes and DBX design tokens; avoid hardcoded theme colors.
- Do not imply official DBX affiliation or reuse DBX logos; see the Ethics section in the README.
- Keep dependency license notices in `THIRD_PARTY_NOTICES.md` up to date when adding packages.
- After changing a `src/lib/diagram*.ts` file or the version of Mermaid, run `bun run build:checker`. It makes the script with which the engine checks diagrams; commit the result.
- Add tests for non-trivial model or backup changes.
- Update `README.md` and `docs/index.html` when something people see changes. Pictures go in `docs/images/` and must not show real company data.
- Update `manifest.json` when behavior changes. The store takes the release notes from the text of the GitHub release, so keep `releaseNotes` out of `.dbx-store.json`.

## Pull requests

1. Fork and create a focused branch, e.g. `fix/pivot-sort` or `feat/mcp-tool`.
2. Run `bun test`, `bun run typecheck`, and `bun run build`.
3. Describe what changed, how you tested it, and any DBX version requirements.
4. Open the PR against `master`.

By contributing, you agree that your contribution is licensed under Apache-2.0. See [LICENSE](LICENSE).
