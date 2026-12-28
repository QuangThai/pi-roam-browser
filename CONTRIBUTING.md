# Contributing to Pi Roam Browser

Use [Issues](https://github.com/QuangThai/pi-roam-browser/issues) for bugs and proposals. For a security concern, [report privately](SECURITY.md). Discuss broad changes to profile sharing, agent permissions or takeover before implementing them.

## Run locally

Use Node.js 26.15.1 or later and npm. Clone your fork and run these commands from its root:

```sh
npm ci --ignore-scripts
npm exec -- playwright install chromium --no-shell
npm run check
npm test
npm run test:page
npm run test:e2e
```

On Linux, use `npm exec -- playwright install --with-deps chromium --no-shell` if system libraries are missing. If Chromium reports **No usable sandbox**, check [Chromium's guidance on user namespaces](https://chromium.googlesource.com/chromium/src/+/main/docs/security/apparmor-userns-restrictions.md). Keep sandboxing enabled.

The tests use disposable profiles, loopback sites and a scripted model. They do not need a personal browser session or model credentials. The end-to-end suite launches Pi Roam, a browser for its UI and a second browser for the streamed page.

## Verify a release

Each E2E case starts its own disposable Pi Roam and Chromium. Run cases serially. In PowerShell, use the exact names in [the coverage guide](docs/e2e-coverage.md) to run a subset and clear the selector afterwards.

```powershell
$env:PI_BROWSER_SCENARIOS = "recovery,split"
try { npm run test:e2e } finally { Remove-Item Env:PI_BROWSER_SCENARIOS }
```

On failure, inspect the printed path under `shots/failures`. Keep artifacts local. A complete release run rejects a scenario selector and refuses to update visual baselines.

Keep the version in `package.json`, `package-lock.json`, `plugin.json`, `plugin.ts` and the changelog in sync. Run `npm run check`, `npm test`, `npm run test:page` and `npm run test:release`. The release command needs tar. It checks the archive contents, installs locked runtime dependencies in a temporary directory and runs the browser E2E suite against the extracted plugin. A successful run writes the tested source archive and its SHA-256 checksum to `dist/`. The archive excludes local profiles, screenshots, development tools and dependencies.

This fork keeps npm publishing disabled. Install from the Git source as described in the README. The upstream npm package belongs to the original project.

Local deployment stages files beside the plugins directory. If applying an update fails, the installer restores the previous files. Check Pi's status before retrying. If rollback itself fails, the error identifies the recovery directory.

## Where to make changes

- `pane.tsx` puts the pane together from `navigation.tsx` (tabs, toolbar), `viewport.tsx` (size, zoom), `devtools.tsx`, `comments.tsx`, `files.tsx` and `start.tsx` (empty states).
- `screen.tsx` and `use-browser.ts`: pointer coordinates, frame polling and takeover.
- `visual-diff.ts` (the measurements, without a DOM), `pixels.ts` (decoding and painting) and `comparison.tsx` (the view): comparing two pictures.
- `responsive-shots.ts` and `verification.tsx`: a verification run and its dialog.
- `shortcuts.ts`: the pane's commands and their default keys.
- `dev-servers.ts`: the local ports an empty tab looks at.
- `test/shots.ts`: `npm run shots` pictures the pane, light and dark, into `shots/`. Add `-- --theme <folder>` to load a theme plugin.
- `access.ts` and `server.ts`: caller authorization and the server-side entry point.
- `engine.ts` and `browser-page.ts`: profile lifetime, tab isolation, takeover and Playwright actions.
- `saved-tabs.ts`: the file the open tabs are kept in.
- `protocol.ts`, `contract.ts` and `worker.ts`: command schemas and agent tools.

Keep pull requests focused. Describe the behavior someone can reproduce, cover it with a regression test when practical, and include the checks you ran. Use synthetic data for screenshots and remove local paths, private URLs and sign-in information. Changes to user-facing behavior belong in the README and the unreleased section of the changelog.
