# Browser quality review - 2026-12-26

Local Windows review of quangthai.browser based on 70bacf7. The test host uses a temporary Pi Roam session, Chromium profile, local HTTP fixture and a scripted model. The installed plugin and personal browser profile are outside the test.

## Control and data handling

| Area | Findings and coverage |
| --- | --- |
| Session access | The server checks ownership, session access, effective sharing, conversation membership and the local project. The engine now accepts agent actions only from the tool definitions. The owner-only annotation command had been missing from the previous exclusion list. |
| Takeover | A second takeover during asynchronous Resume cleanup could inadvertently let agents back in. The engine now checks the latest owner gesture and captures the agent abort signal before waiting. The regression test overlaps both commands and checks that private diagnostics remain private. |
| Screenshots and inspection | Annotation URLs sent to chat use origin and path. Inspection skips script, style, hidden and editable subtrees when summarizing text. A screenshot still includes visible data. Review labels, selectors, paths and images before sending. |
| Persistence | Restore strips HTTP credentials, including when loading legacy tab files. Routes retain queries and fragments to preserve app state. History drops both. Profiles, site storage and bookmarks remain shared within a project. |
| Network and CSS | Request details are owner-only. Existing tests exercise masked authorization and body fields, expiry on Resume, stale DOM targets, CSS rollback and rejection of agent edits. Arbitrary log text can still contain sensitive data. |
| Files and recovery | Tests exercise project file boundaries, symlinks, existing downloads, profile isolation, Chromium shutdown during a session, missing servers and malformed tab storage. |

Takeover cannot undo JavaScript already running. Once the user resumes, the agent may see authenticated page content. See [security notes](../SECURITY.md).

## Rendering and interaction

The tab class owns its stream, timer, diagnostics, feedback and CSS target. Changing tabs stops the previous stream immediately. Late callbacks from a detached session cannot update its replacement. Identical images at the same scroll offset retain their revision. The pane skips redundant state updates when metadata and frame are unchanged. See [measurements](performance.md).

Review covered typography, spacing, keyboard and pointer behavior, and compatibility with the sibling theme. The address field reports combobox state. Left, Right, Home and End move tab focus and Enter activates the focused tab. Leaving the preview with Tab and pasting non-text no longer take control. A canceled drag releases the original button at the last pointer position.

## Visual verification

`test/verify.test.ts` runs a changing page in Chromium at two sizes. It checks the exact number and bounds of changed pixels, an ignored area, new and known problems, the first run's scroll position, and that viewport and scroll are restored. It also covers a page that never settles, a failed reload and refusal of agent calls. `test/visual-diff.test.ts` covers the measurements alone.

Four reviews covered typography, spacing, interaction and theme. They led to controls above tall pictures, changed areas that can be ignored from the keyboard, Escape leaving the marking before the dialog, errors beside the buttons, a frame that shows in dark themes, and result rows that fit 320 pixels.

A run measures the visible part of the page at one scroll position. Pictures from different Chromium versions or fonts are not comparable, and none are kept between sessions.

## Reproduction

Run these commands from the repository root with Chromium installed. For the image checks, keep pi-roam-theme beside this checkout.

```sh
npm run check
npm test
npm run test:page
npm run test:e2e
npm run shots -- --matrix --name stock22
npm run shots -- --matrix --name themed22 --theme ../pi-roam-theme
npm run shots -- --name final7 --theme ../pi-roam-theme
npm run benchmark
```

The matrix changes the pane width within a desktop host. It checks Console, Agent and Live CSS at 280, 320, 360, 420, 600 and 900 CSS pixels in light and dark modes. Both themes together cover 72 layouts. The checks measure horizontal overflow in the pane, status, sections, forms, tool picker, tool buttons and the Background input. The fixture uses a transparent background to exercise a longer color value. Server and page errors fail the run.

Screenshots go to the ignored shots directory. The broader walkthrough covers navigation, menus, diagnostics, screenshots, responsive preview, settings and fullscreen. These checks do not cover a physical touch device, a screen reader or a long-running production session.
