# OSS Radar

Open-source repository radar with SPDX license policy, adoption shortlists, SBOM exports, and local Git workflows.

This workspace ships two build lanes from one React 19 frontend:

- **Afrihost web app**: Express API plus static `dist/` bundle.
- **Installable desktop app**: Tauri v2 shell with native preferences and `git clone`.

## Install

```bash
bun install
```

## Web and Afrihost shared hosting

Development:

```bash
bun run dev
```

Production bundle for Afrihost:

```bash
bun run build:afrihost
```

This produces:

- `dist/` for the frontend.
- `server.js` for the Express API and static file server.

Run the production server:

```bash
PORT=3000 bun run start:prod
```

Keep `server.ts` and the server-side environment variables for the web deployment. The desktop build does not depend on the Express server.

Required server-side values are documented in `.env.example`. Keep tokens in the hosting secret store, never in the repository.

## Installable desktop app

Development:

```bash
bun run tauri:dev
```

Build Linux installers:

```bash
bun run tauri:build
```

Artifacts:

- `src-tauri/target/release/bundle/deb/OSS Radar_0.1.0_amd64.deb`
- `src-tauri/target/release/bundle/appimage/OSS Radar_0.1.0_amd64.AppImage`

The desktop app uses `dist-desktop/` so the Afrihost `dist/` output remains independent.

## Preferences

Open the gear icon in the top bar. Preferences include:

- Clone directory, with a native folder picker in the desktop build.
- HTTPS or SSH clone protocol.
- Preferred command tool (`git` or `gh`) for generated commands.
- Default fork organization or namespace.
- Confirmation before each native clone.
- Offline mode, enabled by default on desktop.
- Optional cloud enrichment for the web build.

Preferences are stored in the Tauri application config directory as `preferences.json`. Tokens remain in React memory only and are never written to preferences.

## Native clone safety

The desktop clone command is implemented in Rust:

- Repository slugs are validated as `owner/name`.
- Only `github.com`, `gitlab.com`, `bitbucket.org`, and `codeberg.org` are accepted.
- Git runs without a shell.
- The destination must resolve inside the configured clone directory.
- Existing destinations are refused.
- Clone timeout is 300 seconds.
- SSH uses `BatchMode=yes` and does not prompt for credentials.

The web build keeps copy-command behavior and does not execute Git.

## Verification

```bash
bun run lint
bun run test
bun run test:legacy
cd src-tauri && cargo test
```

## Documentation registration

The repository publishes a `docs.manifest.json` and declares it in `pc.toml` under `[documentation]`. Register it with Docuverse from the Docuverse workspace:

```bash
pc docs:register --manifest ../oss/docs.manifest.json
```

The manifest points Docuverse at the README, privacy and legal notices, and the pc_sitemap Architecture IR.

## Grafana

The sovereign dashboard is `deploy/sovereign_infra/grafana/dashboards/PyCentric Platform/oss_radar.json`. It covers HTTP requests, upstream platform latency, rate-limit blocks, webhook outcomes, policy audits, SBOM exports, shortlist decisions, and advisory lookups.

## Notes

- The desktop build is offline-first. The curated catalog, policy editor, shortlist, SBOM exports, preferences, and native clone work without the Express server.
- Web-only integrations such as live GitHub search, Sovereign AI Gateway policy audit, optional live Sovereign Maps enrichment, and webhooks remain available in the Afrihost web deployment. The Global Hub Map itself resolves fully offline from the sovereign gazetteer.
- No telemetry is enabled by default.
