# Changelog

## [Unreleased]

- Choose bundled Chromium or installed Google Chrome with separate project profiles, and sign in through a dedicated window on the Pi host. Browser tools stay paused until the owner resumes.

## [1.1.0]

Includes the improvements listed under 1.1.0-rc.1 and the following fix.

- Recover a stalled browser preview when Chromium omits the last scroll frame during a burst of paints. A watched tab checks the settled page position and obtains a fresh image if the frame is stale.

## [1.1.0-rc.1]

### Reliability and verification

- Verify the installed package with independently runnable browser scenarios, including disposable restart, installer rollback, keyboard and theme checks. Retain the connected browser journey and save scoped failure diagnostics.
- Keep the tab strip out of frame-only updates. Return focus to the preview when canceling address edits opened there. Distinguish the current tab, tool and selected suggestion in forced colors, and respect reduced motion for the browser control ring.
- Publish library, workspace and workflow edits only after a successful file replacement. Announce save errors and keep device drafts available for retry. Capture active scroll positions at clean shutdown, synchronize tab snapshots after title reads and require three matching screenshots before reporting visual stability.
- Recover from a transient screencast attachment failure when switching test viewports during navigation. Persistent errors and closed pages still surface.

### Interface and accessibility

- Keep multi-tab results when switching Agent views and allow keyboard scrolling in Activity, Checks and Debug. Give tasks more space in narrow panes. Protect unsaved start URLs, lock the test editor during saves and clear stale replay messages when editing steps.
- Keep screenshot tools and confirmation actions together in narrow dialogs. Escape returns from enlarged previews and cancels pending settings confirmations first. Preserve annotation drafts during IME composition and improve keyboard focus and verification result semantics.
- Fit box measurements and inspector controls into narrow panes. Improve keyboard access to properties and performance results, enlarge compact actions and keep diagnostic reads scoped to the selected tab.
- Keep Split view actions reachable in short panes. Announce tab group counts and empty search results, restore preview focus on dismissal and read the selected page's scroll offset when saving a workspace.
- Refresh the Chromium stream when the viewport changes and reject incorrectly scaled JPEGs. Show a clearer focus ring in the address bar, fit more of each tab title in narrow panes and announce viewport dimensions and zoom with the responsive control.
- Keep Network filter names readable in narrow panes. Align log controls and enlarge the Analyze, Copy and Send to Pi targets. Use Tab to reach nonempty Console and Errors logs and scroll them with the keyboard.

## [1.0.0]

- Show the plugin version in browser settings. Confirm disabling project-wide session restore and keep the previous settings and saved sessions if writing fails.
- Verify the packed fork in a disposable Pi Roam with a clean runtime install and generate a SHA-256 checksum.
- Stage local upgrades before replacing an installed plugin. Restore the previous files if Pi cannot apply the upgrade.

### Added

- Audit the active page with axe-core, filter findings by impact, inspect affected elements and compare failing rules after a change. Preview a summary before sharing it with Pi.

- Check up to eight loaded tabs in one pass from Agent → Checks. Recheck the same URLs or ask Pi to analyze the results with the new read-only `checks` tool.

- Organize tabs into named, colored groups. Collapse groups, find their tabs by name and save a selection to a workspace. Session restore keeps groups and recorded scroll positions.

- View two live tabs together in adjustable rows or columns. Switch the active page, swap positions and compare frozen frames with a difference overlay, slider or side-by-side view.

- Open the browser command palette with Ctrl+K and switch recent tabs with Alt+Q. Search saved pages and workspaces, run pane commands and prepare tasks for Pi. Both shortcuts follow Pi's keyboard settings.

### Changed

- Keep tab titles visible beside a sleep indicator. Arrange developer tools in rows that fit the pane, distinguish the active tool with theme colors and give CSS color values more space in narrow panes.

- Restore Chromium pages on demand for background tabs after restart. Reuse unchanged tab lists across frame updates, including tab icons, and resend the list when metadata changes.

- Give Pi a browser task from the Agent panel, review recent tool outcomes and restrict browser tools to read-only across a project. Read can now wait for a selector or return temporary element references for click and fill.

- Save selected tabs as named project workspaces, search and update saved groups, and restore them alongside the current tabs with background pages loaded on demand.

- Edit frozen screenshots with arrows, boxes, freehand strokes, highlights, text, numbered markers, solid redactions and cropping. Zoom, pan, undo or redo before applying the edits to the PNG.

- Run saved tests across up to four Chromium viewport sizes. Filter results by size, optionally fail on horizontal overflow and restore the original viewport after the run.

- Save Recorder workflows per project, edit CSS targets, add assertions and run selected tests with automatic waits. Review failures with Pi or copy a Playwright test. The test library and editor share a responsive dialog.

- Start a Pi debugging session from Developer tools. Scan for script errors, failed requests, broken images and horizontal overflow. Review the request, optionally ask Pi to fix project code and compare follow-up scans with the original measurements.

- Record up to 100 actions on a browser tab during takeover. Review, reorder or remove steps, replay with target checks and pause for manual input. Copy a JSON summary without typed text.

- Manage site data in Developer tools during takeover. Search local and session storage, edit ordinary values, inspect cookie attributes and confirm individual deletions.

- Take a performance snapshot or record five seconds of frame counts, frame gaps and long tasks in Developer tools. Copy the numeric profile or review it with Pi.

- Filter Network by method, status, host and resource type. Compare request timings in a waterfall, search structured payloads and responses, copy masked JSON or a cURL template, and review timings before asking Pi to analyze slow or failed requests.

- Inspect the CSS box model, filter computed styles, copy individual declarations and review DOM ancestry and accessibility attributes in Elements.

- Release inactive background pages after five minutes and reload them on selection. Preserve fixed sizes and try to restore scroll position. Slow down screencast acknowledgements during passive viewing.

- Verify a change at up to four sizes against an earlier run: changed pixels, horizontal overflow, new console errors and new failed requests. Send the result to Pi for analysis.
- Compare screenshots pixel by pixel with a highlight, a slider, an adjustable color tolerance and ignored areas.

- Review filtered logs and request details before asking Pi for analysis. Limit header and body previews and mask common credential fields.
- Compare screenshots and check multiple viewport snapshots side by side with horizontal overflow measurements.
- Align browser typography, secondary text contrast, padding, spacing and keyboard focus with Pi Roam theme tokens.

- Preview CSS from Elements, reset individual fields or the selection, and copy changed declarations. Apply via Pi sends the requested style changes and element context to the conversation.

- Pin tabs, save project bookmarks and search or clear conversation history. Existing tab files are read on first use.
- Choose a default viewport, zoom, history recording and tab restoration per project. Save named custom sizes or try the additional phone, tablet and laptop presets.

- Inspect element dimensions, colours and layout in the pane. Copy the selector, computed CSS or filtered HTML, or ask Pi about the selection.
- Search, filter, pause, clear and copy tab diagnostics. Send only matching entries to Pi.

- Open local development URLs from chat links, code and tool output in a new Browser tab.
- Preview a viewport, full document or selected region before copying, downloading or sending a PNG with a message.

- Follow Pi's latest action in the status line and see its pointer, target and clicks on the live preview. Take over dismisses the overlay.

- Drag tabs to reorder, middle-click to close, and use the tab menu to duplicate or close groups. Alt+Shift+T reopens a closed URL.
- The address bar suggests open tabs, dev servers and recent addresses. The pane shows available page icons.
- A still page polls at 4 Hz after 1.2 seconds, returning to 15 Hz on activity. Page titles refresh independently of the frame rate.

- Ctrl+click (Cmd+click on Mac) a localhost URL in Terminals to open it in a new Browser tab.
- This fork is `quangthai.browser`, so its tools, settings and browser profiles are separate from the original's.
- The pane has one toolbar and a status line. Tabs take a row only when there are two or more.
- The page's size, presets and zoom open from the dimensions in the status line.
- Console, errors and network update live. Reading them, or the address, no longer takes over from Pi.
- A page that fails to load says why in a sentence and keeps its address.

### Added

- Right click an element to ask Pi about it, have it fixed, comment on it or inspect it. Pi gets the browser back when the question is sent. Hold Shift for the page's own right click.
- Keyboard shortcuts for the address, reloading, going back and forward, and tabs. They work inside the pane and can be changed in Pi's keyboard shortcuts.
- Tabs reopen after Chromium closes or Pi Roam restarts, with their fixed sizes. Close a tab to have it stay closed.
- Hard reload, in the **•••** menu and for agents (`reload` with `hard`), fetches everything again instead of using the cache.
- An empty tab lists the development servers running on the device, by title and port.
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
