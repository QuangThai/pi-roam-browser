# Visual and accessibility baseline · round 29

Windows, 2026-12-28. Browser 6b7917e, sibling theme f8fc5ea. See [design reference](../DESIGN.md). No application changes. All filenames below are relative to the local ignored `shots/round29/` directory. The images show synthetic data. The fixture deliberately logs warnings and errors and serves a missing image. The white guest page retains its own colors in dark mode.

## Method and limits

Playwright, Chromium 161.0.8219.4, disposable SDK testServer and scripted provider. Adapted the repository's shots fixture locally, site port 47329, host 1360 × 820, panel inset 8 × 52. Excluded an early probe positioned under the host title bar. Use `theme-*.png` and `theme.jsonl` for the main sample. Dialog captures show the dialog alone. Panel widths refer to the underlying pane. The host still uses desktop media queries.

- 144 measured states, including repeated controls and scale probes. Light and dark, 760px high, widths 280, 320, 360, 390, 420, 480, 600, 768, 900 and 1200 for page, split and console. Additional samples at 280, 320 and 900 for settings, palette, groups, network, errors, agent, recorder, storage, performance and elements. Short split and console at 320px height. Empty search at 320px.
- Applied CSS zoom 0.8, 1.25, 1.5 and 2 to a 320 × 360 panel with the console open. These are scale probes. Normal captures at 1 use separate sizes. Native browser zoom, Windows DPI, real phone mount, forced colors, touch and screen reader behavior remain unverified.
- 62 axe runs scoped to the pane or open dialog at 320 and 900 where available. 52 runs flagged visible label mismatch, two missing listbox children and four scroll region focus. Counts overlap. 46 runs had incomplete checks across contrast or label matching. No automated contrast violation appeared in this sample. No WCAG conformance claim. Portals outside the pane and other host UI are excluded.
- The two follow-up probes `stock.jsonl` and `sibling.jsonl` used elementFromPoint at button centers across 10 widths and four heights. Both completed with zero SDK server/page errors. No console errors recorded by the main probe after instrumentation started. Host startup console output was outside its window.
- The 450ms sampling delay can capture a previous JPEG during resize. Verify frame convergence separately before pixel comparisons. Use identical viewport, theme, data, interaction and font settings. Runtime timings in Network are dynamic.

## UI-29-01 · P1 · Split View controls hidden · fixed in round 32, approved

Duplicate Trail planner, choose Split view with Auto and reduce the panel to 320 × 320. Expect Swap, Compare and Exit to be visible and reachable. The Active strip and page cover the controls. At heights 320 and 400 every tested width from 280 through 600 missed all three button centers in both themes. At 480 and 760 all sampled centers hit the buttons. At 320px height the seven affected widths differ from 768, 900 and 1200, which passed. This is a geometric hit test, not execution of each command.

In `split.module.css` the wrapping bar can shrink to zero while the stacked split reserves 300px below 641px. At 280 × 320, Exit occupies y=157–183 while Active starts at 132 in host coordinates. Preserve bar height and let a single scroll owner handle constrained space. Test the actual hit target and execute all three actions after resize. Evidence in `theme-short-split-320-light.png`, `theme-short-split-900-light.png`, `stock-hit-320.png` and both hit logs.

### Round 32 verification

The control bar keeps its intrinsic height and the three actions wrap together. Stacked previews can shrink to a combined minimum of 144px while keeping the guest viewports unchanged. Small panels show smaller previews. At 320 × 320 the outer overflow dropped from 96px to zero. The same ten widths and four heights produced 26/40 successful center hit tests before and 40/40 after on the sibling theme. The packaged journey clicks Swap twice, opens Compare, switches comparison modes, dismisses it and exits the split at 320 × 320. Local PNGs and measurements live under ignored `shots/round32/`.

## UI-29-02 · P2 · Network filters clipped · approved in round 30

Open Developer tools → Network with traffic. At 320px, Method, Status and Domain lose letters in Pi Roam Theme. At 280px even Type clips. Expect readable filter names and distinguishable selections. Each native select gets 68px of client width at 320px including padding and arrow space. The four equal flex items in `devtools.tsx` share a single non-wrapping row in `pane.module.css`. Outer scrollWidth stays within bounds. Reflow into two columns where needed. Check screenshots with defaults, a long host and selected status at 280, 320, 390 and 900. See `theme-network-280-dark.png`, `sibling-network-320-light.png` and `stock-network-320-light.png`.

### Round 30 verification

The filter grid now uses two columns below 26rem and four otherwise. The sibling theme measured 70px before and 143px after for each facet at a 320px pane width. The additional row takes about 32px from the scrollable results area. Long host values can still exceed the native select width. The default labels were the issue under review.

The control height uses 1.75rem for filters, Pause and the three log actions. Their measured heights were 26, 24 and 20px respectively before, and 28px after. Retain the host UI, code and metadata typography and palette. Nonempty plain text logs have a named keyboard stop with the semantic focus ring. Network entries keep individual buttons. The 280px Console scrollable-region-focusable finding was absent in both after samples. The pre-existing responsive size label mismatch remains.

Run `npm run shots -- --controls --name controls --theme ../pi-roam-theme` or omit the theme for stock. The probe checks pane overflow, available label width including arrow allowance, and minimum log action height in light and dark at ten widths. Compare the ignored round30 before/after PNGs at 280 and 900px. The fixture route and message data are fixed. Network durations are measured live.

## AX-29-01 · P2 · Empty palette semantics · fixed in round 32, approved

Focus the page, press Ctrl+K and enter “Kiểm thử tiếng Việt ồ ễ”. The empty message renders correctly but `palette.tsx` keeps an expanded combobox pointing to a listbox containing only a paragraph. Axe reports aria-required-children in both modes and the stock probe. Collapse the popup semantics when empty, expose a status message and restore the option relationship when matches return. Test empty → match → Enter, Escape, composition and screen reader announcement. See `theme-empty-320-light.png`.

Round 32 renders an output instead of an empty listbox. Only Esc remains in the footer. The combobox drops its active option and controls reference while collapsed. The packaged test covers a miss, Enter, a matching query and Escape. The UI suite also tests an empty Alt+Q switcher.

## AX-32-01 · P2 · Group count omitted from the accessible name · fixed, approved

Create Trail review with two pages. The visible group name and count previously differed from the accessibility label because it contained only the action and group name. Axe reported label-content-name-mismatch in all four group samples. The button now announces the action, group and tab count. The decorative chevron is hidden from assistive technology. The E2E test checks the exact two-tab name before collapse.

## AX-29-02 · P2 · Responsive trigger label · approved in round 31

At 900px the visible size reads “896 × 688”. The button name is only “Responsive mode” in `viewport.tsx`, excluding the visible value. Keep the action name and include the displayed dimensions and visible zoom. Test accessible name after rotation, zoom and fit. See `theme-page-900-dark.png` and axe label-content-name-mismatch. Group toggles also triggered this rule with a count and chevron. Review the count and decorative symbol separately before changing group labels.

The responsive control now includes the current dimensions and any non-default percentage in its accessible name. The action prefix stays stable across fit, presets and rotation. Rotation is covered in the pane tests.

## UI-31-01 · P2 · Tab title truncation · approved in round 31

Open Trail planner and Saved routes in the same 320px pane. Before, each title received 82px but needed 83px and 87px. The icon gap and start padding consumed 18px before the title. At widths up to 365px the unpinned tabs now reserve 10px instead. Both titles fit at 320px with the same type and close control. Longer titles still use ellipsis, including these examples at 280px. Exercise the 320px check with `npm run shots -- --core --theme ../pi-roam-theme --name core`.

## AX-31-01 · P2 · Address focus · approved in round 31

Focus the page, press Ctrl+L and select a suggestion with ArrowDown. The sibling theme resets outlines on text inputs and locally changes the focus color to a subtle border. The original address field had no distinct keyboard ring. Resolve the host ring on the address form and apply it inside the input. Verify with the packaged Ctrl+L check and paired light and dark screenshots at 280, 320 and 900px. The ignored round31 captures use the same two fixture tabs and the same selected suggestion.

## UX-29-01 · P2 · Dialog focus · fixed in rounds 32 and 34, approved

From the page open Ctrl+K then Escape. Focus lands on the pane container with tabindex -1. More → Browser settings focuses Bookmarks on entry even though Settings is selected, then Escape returns to the pane. The library calls showModal with Bookmarks first. The fallback in `useKeptFocus` preserves shortcut scope when focus falls to body. Preserve that fallback but prefer the selected section and restore a connected opener or stable menu trigger. Test immediate keyboard use, nested Escape and an opener removed during navigation. See settings-320-light, settingsClosed and paletteClosed records in `theme.jsonl`.

Round 32 fixes the palette and switcher portion of UX-29-01. On dismissal, a shortcut invoked from the preview returns focus to the current preview if present. The opening context survives repeated React effect setup. Round 34 focuses the initial library section. Canceling the restore warning keeps the library open, rechecks restore and focuses its checkbox. The packaged test verifies return to More browser actions when leaving Settings.

## Round 34 · Dialogs and visual tools

The ignored round34 probe uses the sibling theme, the Trail planner loopback fixture, a 1360 × 820 desktop host and 100% scale. It measures eleven states at ten widths under light and dark media. For native top-layer dialogs the width is a maximum on the dialog itself, following the existing editor test. Narrow samples cap height at 640px. Settings uses the pane width and annotation captures the pane. The guest screenshot remains 896 × 688. The probe checks scoped axe rules at 320 and 900. Physical phone behavior, operating system scale and screen readers are outside this run.

### UI-34-01 · P2 · Screenshot toolbar and editor wrapping · fixed, awaiting review

At 280px, Close screenshot wrapped to the left below Retake. At 320px the editor left Pan alone and the main action wrapped away from Cancel. The editor was responding to host width instead of dialog width. Dialog container queries now compact the header, arrange tools in three columns, keep the two footer actions together and give the canvas more room. Compare the capture, editor and discard images. The color tolerance slider and percentage also stay together when the comparison controls wrap. The editor reports “1 edit” for a single change.

### UX-34-01 · P1 · Editing while confirming discard · fixed, awaiting review

Draw a mark and choose Cancel. Previously Undo remained usable while confirmation was open, allowing the edit count and confirmation state to diverge. The editor now makes its toolbars inert while confirming or saving. Keep editing receives focus. Escape dismisses the confirmation and retains the edited image. The release journey checks focus and verifies the crop survives Escape.

### UX-34-02 · P2 · Enlarged responsive preview · fixed, awaiting review

At a 320px dialog width on desktop, three columns produced very small images. Escape from a zoomed image previously closed the entire dialog. The grid now responds to available content width. Narrow results stack and require vertical scrolling. Escape first returns to the grid, preserving the snapshots. The packed test checks the image count through zoom and dismissal.

### AX-34-01 · P2 · Verification results semantics · fixed, awaiting review

Verify a fixture that introduces a console error. A preformatted log was placed directly beside the term and count in a definition list group. Axe flagged definition-list in all four sampled result views. The log is now an additional definition for the same term. The fixture deliberately introduces overflow and a JavaScript error. Neither belongs to the host UI.

### UX-34-03 · P2 · Annotation input and composition · fixed, awaiting review

While composing a comment, Escape previously dismissed the draft even when the input method was still active. The handler now yields both Escape and Enter during composition. The pane test simulates both keys, verifies that the draft survives and then exercises the existing save and send flow.

## Checks requiring interpretation

- Short console logs triggered scrollable-region-focusable. In the follow-up at 320px, focusing the log programmatically and pressing End moved it from 0 to 104px with the theme, 113px stock. Sequential Tab access and other engines remain open. This evidence alone does not establish a keyboard trap.
- At 320 × 320 with groups, the Developer tools focus target starts at host y=409 below the visible pane bottom at y=372. Check focus visibility after shrinking and scrolling. The pane is vertically scrollable. See `theme-short-console-320-light.png`.
- Analyze, Copy and Send to Pi measured 20px high in the narrow network footer. Check actual hit area and spacing exceptions before assigning a target-size failure. The 13px native checkbox also has a larger enclosing label.
- The 14px palette, 12px helper text, 13px code and 24px Take over control match the compact host hierarchy. No blanket font reduction or palette swap is justified. Review technical contrast, Windows fallback fonts and disabled states on real displays.

## Round 33 · Developer tools

The local probe in ignored `shots/round33/` uses the Trail planner fixture with one synthetic storage key, a missing image and deliberate log messages. Each pass measures Console, Network, request details, Errors, Performance snapshot, Storage, Summary, Box model, Computed, DOM, Live CSS and Accessibility audit. Each state uses ten pane widths and both color schemes in a desktop host with the sibling theme. The screenshots are cropped to the actual panel or dialog. Host-level dialogs can extend beyond the underlying pane. The guest page's missing language attribute is intentional. Timings, waterfall lengths and response timestamps vary between runs.

### UI-33-01 · P2 · Box measurements offscreen · fixed, approved

Inspect the sample main element and open Box model. At 280–480px the 25em minimum width and nested layers push content dimensions and the right edge outside the visible area. Below 32rem a table now shows content dimensions and top, right, bottom and left values for padding, border and margin. Both renderings use the same calculation. Above that threshold the diagram remains. The packed test compares the content dimensions between views and checks for horizontal overflow at 280px. The pane test checks side order, padding and border-box arithmetic.

### AX-33-01 · P2 · Scrollable results and selector name · fixed, approved

At 320px the Summary, Box model and Performance results had no keyboard focus target inside their scrolling areas. The selector button was named only Copy selector although its face showed the selected element. Named focusable regions and semantic focus outlines now support keyboard scrolling. Computed retains its individual copy buttons. The selector name includes the visible element. The UI and packed tests check the accessible names, focus and copy behavior.

### UI-33-02 · P2 · Inspector and compact actions · fixed, approved

At 320px DOM occupied a separate row. Computed shared the filter row with that button. Below 28rem all four inspector choices now share a grid and the filter spans the next row. Before, several copy, storage and audit controls measured 20px high. The revised layout applies the pane's compact control token and a minimum for declaration buttons. A single storage item now reads “1 item”. Compare the paired Summary, Computed, Storage, Performance, Live CSS and audit captures. The storage UI test checks singular count text.

## Round 35 · Agent and automation

| ID / severity | Reproduction and evidence | Expected, cause and fix | Regression and status |
| --- | --- | --- | --- |
| UX-35-01 P2 | Agent → Review page at 320 × 760. The 45% height limit left about two lines visible. Checks wrapped its actions to opposite ends. See before-panel-task and before-panel-checks. | Keep the editor and actions readable. Below 27rem allow up to 60% of the pane, capped at 28rem. Use the compact control minimum, a separate hint row and trailing actions. | final.jsonl, same fixture across ten widths. At 320 the task panel grew from 342 to 425px. The sample fits. At 280 its textarea has 6px of internal scroll. Fixed. |
| UX-35-02 P1 | Navigate by keyboard through Activity and Debug with more rows than fit. axe reported scrollable-region-focusable in six samples. | Provide named, focusable scroll regions with visible focus, including multi-tab results. | Before 6/40 scoped samples flagged, after 0/40. Packaged Debug scroll and Activity assertions. Fixed. |

Each side covers ten states at 280, 320, 360, 390, 420, 480, 600, 768, 900 and 1200 CSS px in both themes. Pane width or dialog maximum width was constrained in a 1360 × 820 disposable host, with a 760px pane, 100% zoom and default scale. Dialogs retain their own maximum. Each state has screenshots at 280/320/900 and axe samples at 320/900. Compare before and verify (empty recorder) with final (Agent and Debug) and after (remaining states). The logical fixture matches across runs. Timings vary. The missing image and console errors deliberately exercise the Review outcome. No external model, screen reader, alternate DPI or full WCAG certification.

## Round 36 · Device save recovery

**UX-36-01 · P2 · Fixed.** Enter Trail phone, 411 × 844, in Devices. Force the first temporary write to fail. The library used the same blue informational output for success and failure. A failed write should be announced as an error and preserve the entered values. The failure now uses a wrapping alert with the semantic negative text color. Success remains a status output. Reopening the dialog no longer presents the failed edit as a saved device (REL-36-01). Retrying successfully adds one device. The UI test verifies the alert, retained draft and recovery.

The disposable fixture modifies only its temporary copy of the store to fail the first matching write. The gallery compares matching before and final images in ignored `shots/round36/`. The four states are failed save, reopen, retry and the active Trail planner tab after six switch pairs. Each side uses the sibling theme at 100% zoom, a 1360 × 820 host, 760px pane height and ten widths from 280 through 1200px. The library retains its own width cap. Desktop and narrow images are original Chromium captures. The two-pixel vertical difference on the full pane predates this change.

**UX-36-02 · P1 · Fixed in the focused probe.** Open Settings from More browser actions, wait for Restore open tabs and immediately press Escape. The first packaged run failed the existing focus assertion. A native dialog can restore focus to the exiting menu item before it disappears. The dismissal path now routes menu focus to the persistent trigger. The test reads the active element at detachment. Across 20 attempts in both themes at 280, 320 and 900px, correct immediate focus rose from 4 to 20. See focusbefore.jsonl and focusafter.jsonl. Screenshots taken after the measurement can already show the delayed correction. Other launch contexts retain the previous restoration path.

## Round 37 · Keyboard and display preferences

| ID / priority | Reproduction and actual behavior | Expected, cause and fix | Evidence and status |
| --- | --- | --- | --- |
| AX-37-01 P1 | With forced colors active, move focus from Trail planner to Saved routes using ArrowRight, select a URL with ArrowDown, or open Console. System colors replace the selection fills. The current tab, selected suggestion and current tool lost their distinct indicators. | Keep selection distinct from focus. Underline the current tab and active tool and outline the selected suggestion in the system Highlight color. Do not override the system palette. | Compare hc-tab, hc-address and hc-console. Packaged test inspects the current label and selected option. Fixed. |
| AX-37-02 P1 | Focus the preview, press Ctrl+L, then Escape. The address field blurred into the host document or pane. | Return to the originating preview, scoped to this pane. Keep the pane as a fallback if the preview is unavailable. Do not submit, take over or forward Escape. Preserve IME composition. | The original probe never reached the preview in five zoom trials. The settled final probe reached it at all five levels and in all 20 width/theme combinations. UI tests check control and IME. Fixed for an available preview. |
| AX-37-03 P2 | Emulate reduced motion. The control ring still transitioned over 160ms because only the loader and pointer had overrides. | Remove the transition under reduced motion. | Computed duration changed from 0.16s to 0s at five CSS zoom levels. Packaged test checks the duration. Fixed. |

Disposable host at 1360 × 820. Each side covers seven states, ten pane widths from 280 to 1200px and both themes. The 140 width/theme samples per side had no horizontal overflow on the measured containers. A pre-existing two-pixel vertical difference remained in takeover states. Each side had 28 scoped axe samples at 320 and 900px with no reported violations. The scope excludes host UI. Forced colors were emulated in Chromium on Windows. CSS zoom at 80%, 100%, 125%, 150% and 200% is not OS DPI testing. The immediate post-resize probe at 200% fell back to the pane once. The final keyboard probe waits for the actual frame to match the stage before focusing. No screen reader was attached.

Approximate contrast ratios sampled from the most distinct repeated text pixels on the 320px address captures were 5.60 / 7.70 for selected text, 6.25 / 8.13 for the section label and 15.99 / 14.47 for the address (light / dark). These spot checks do not establish WCAG conformance. All six ordinary address PNGs at 280, 320 and 900px had matching before/after hashes. Timing-dependent guest frames varied in other states. Local evidence is under ignored `shots/round37/`.

## Round 38 · Visual regression evidence

No production UI edit. The local before probe used the approved round 37 checkout. The after probe used the verified archive and freshly installed dependencies. Both used the sibling theme, the same loopback port and Trail planner fixture, 1360 × 820 host, 760px pane, 100% zoom, ten pane widths and two themes. Each side measured 60 states and ran 12 scoped axe checks. No horizontal overflow or axe violation was recorded. The existing two-pixel vertical difference persisted in the full takeover pane.

At 280, 320 and 900px, 16 of 18 PNG pairs were pixel-identical. The 320px light address pair captured a waiting frame versus a loaded guest page. The 280px light Settings pair differed in five pixels at the bottom-right rounded corner. The review gallery uses Settings and the command palette, excluding the unmatched guest state. The separate automated 320/900px theme check requires byte-identical PNGs on all four references. The initial four-pixel border mismatch, fix and rerun are documented in [E2E coverage](e2e-coverage.md).

## Round 39 · Installed candidate parity

Before uses the approved round 38 working tree with the v1.0.0 label. After uses the extracted 1.1.0-rc.1 archive. The Windows disposable host, sample route, 1360×820 viewport, 760px panel height, 100% zoom, sibling theme and interactions were matched. The address suggestion, Settings and Command Palette states covered 280, 320, 360, 390, 420, 480, 600, 768, 900 and 1200px in Light and Dark. Each side produced 60 measurements with no observed horizontal overflow, out-of-bounds buttons or reported console errors and 12 scoped axe samples with zero violations.

The 18 screenshot pairs cover 280, 320 and 900px. Twelve address and palette pairs match pixel for pixel. In four Settings pairs at 280 and 900px only the version label changes. At 320px the longer prerelease label wraps in both themes. The dialog grows from 326 to 348px with Save settings still visible. No CSS change. See ignored `shots/round39/gallery.html` for original images from each review, including the standalone round 29 baseline. The gallery compares within each round. It is outside the package.
