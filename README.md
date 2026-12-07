# Obsidian Practice Coach

A local study coach for one learner. When two different exercises show the same misunderstanding, it prepares one practice question linked to an authored source. The learner predicts, sees the explanation, tries a transfer question and decides whether to export the result.

## Local run

Use the Node 24 version in [`.node-version`](.node-version) and install Gitleaks for the full check.

```sh
npm ci --ignore-scripts
npm run build
export COACH_WRITE_TOKEN="$(openssl rand -hex 32)"
export COACH_READ_TOKEN="$(openssl rand -hex 32)"
npm start
```

Open `http://127.0.0.1:4310/` in the browser. Enter the local `COACH_WRITE_TOKEN` on the page to open a browser session. On macOS, `printf '%s' "$COACH_WRITE_TOKEN" | pbcopy` copies it locally without printing it. Set the same write credential in the CLI client shell. Set the separate `COACH_READ_TOKEN` for MCP reads. Keep both values local and outside tracked files. Optional settings `COACH_PORT`, `COACH_DB` and `COACH_OUTPUT` select the listener, SQLite file and output directory. Set `COACH_BASE_URL` on local clients if you change the listener.

```sh
npm run cli -- replay fixtures/attempts.json
npm run cli -- status
npm run --silent mcp
```

The MCP server exposes one read-only status tool over stdio. To continue a browser or CLI rehearsal from a clean state, point the server at a fresh local SQLite file and a fresh writable folder. The normal local run uses bundled synthetic Markdown and deterministic drafting. No credentials are needed for a model provider.

## Verify

```sh
npm run ci:local
```

This runs type checking, lint, import boundaries, tests, build, wiki links and redacted source scanning. The [CI template](.github/workflows/ci.yml) also specifies commit-range scanning for a repository on GitHub. See the [project workflow](docs/project/WORKFLOW.md) and [wiki](docs/wiki/index.md) for the current implementation evidence and design decisions.
