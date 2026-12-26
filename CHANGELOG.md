# Changelog

## [Unreleased]

### Changed

- This fork is `quangthai.browser`, so its tools, settings and browser profiles are separate from the original's.
- The pane has one toolbar and a status line. Tabs take a row only when there are two or more.
- The page's size, presets and zoom open from the dimensions in the status line.
- Console, errors and network update live. Reading them, or the address, no longer takes over from Pi.
- A page that fails to load says why in a sentence and keeps its address.

### Added

- Send console messages, errors or requests to Pi, comment on the whole view, open the page in your own browser and show it full screen.
- `npm run deploy` copies the plugin into your Pi Roam and applies it.
- `npm run check` and the tests run on Windows without Developer Mode and with an older Node.

## [0.1.1]

### Added

- Install from npm with `npm:pi-roam-browser` or pin a release with `npm:pi-roam-browser@0.1.1`. Existing Git installs continue to work.

## [0.1.0]

### Added

- A Chromium pane that fits the available space, with fixed desktop, tablet, mobile and custom viewports.
- Conversation tabs, project profiles and project-wide human takeover.
- Element and region comments with screenshot attachments and DOM context.
- Agent browser tools, page JavaScript evaluation, diagnostics and working-folder file transfers.
