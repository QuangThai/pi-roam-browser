# Pi Roam Browser

> A fork of [rolandkakonyi/pi-roam-browser](https://github.com/rolandkakonyi/pi-roam-browser) by Roland Kákonyi, with the same browser engine and a redesigned pane. It installs as `quangthai.browser`, with its own profiles and tool names. Don't run it together with the original.

Open a real Chromium tab beside your Pi Roam conversation. Ask Pi to try a workflow, take control when you need to, then point to the exact element you want changed.

![In Pi Roam, a reviewer pins a comment to the Explore button, sends it to Pi, and sees the button change to View route.](docs/demo.gif)

*The demo uses a local example page and a scripted agent. This picture and the one below show the original pane.*

## Version 1.1.0

Version 1.1.0 improves keyboard focus, narrow panes, tab switching, recovery after a failed save and multi-size testing. See the [changelog](CHANGELOG.md) and [verification guide](docs/e2e-coverage.md). The version shown in **More → Browser settings** identifies the running build. The main branch can differ from the packaged release.

## Browser engine and manual sign-in

In **More ? Browser settings**, select **Chromium** (default) or **Google Chrome**, then confirm **Switch browser**. Install Chrome on the computer running Pi before selecting it. The initial setup still needs the bundled Chromium. The choice is saved for this project. Each engine keeps a different plugin-owned profile. Switching back reuses the original profile. Bookmarks and tab addresses belong to the project, not to an engine.

To sign in, choose **Sign in manually ? Open sign-in window**. A blank window opens on the computer running Pi, which needs an interactive desktop. Type the site address in that window and verify the origin before entering credentials. Close all its windows to return to the pane. The browser tools stay paused until you choose **Resume**. Only persistent site data is expected to survive this handoff. Some providers restrict automated browsers or require a fresh login.

Save work first. Both actions reload tabs and can discard unsent forms and page history. Close tabs in other conversations in this project first. Enable **Restore open tabs** or close open pages before starting. A missing Chrome installation leaves the existing browser intact. If Chrome becomes unavailable later, use **Use Chromium** in the pane.

## Install

In **Plugins → Add plugin**, paste the following source, review it and install:

```text
git:github.com/QuangThai/pi-roam-browser@main
```

Open an owner-only session with a working folder on **This device**, then choose **+ → Browser**. Select **Install Chromium** if prompted. The plugin downloads Playwright's matching Chromium build on the Pi Roam server. It doesn't use your personal Chrome profile.

- **Requirements:** Pi Roam 1.10 or later in the 1.x series, network access for installation, and a host that supports sandboxed Chromium. For Linux setup, see [Contributing](CONTRIBUTING.md#run-locally).
- **Windows:** Pi Roam installs from Git through links, which Windows refuses without Developer Mode. Clone the repository instead, then run `npm ci --ignore-scripts` and `npm run deploy`. Run the deploy again to update.
- **Updates:** Install only sources you trust: plugin code runs on the server.

Turning off **Restore open tabs** in Browser settings requires confirmation when saving. It clears automatic session records for all conversations in the project and leaves open tabs and named workspaces intact.

## Try it

In Browser settings, Escape cancels the confirmation to disable restore before closing the library. In Responsive preview, Escape returns from an enlarged image to the size list. In the screenshot editor, Escape asks before discarding edits and a second Escape keeps editing.

> Open http://localhost:3000, try signing up with a test account, and check the console for errors.

Pi's browser tools open the pane without moving focus out of chat. You can also enter an HTTP(S) URL yourself. `localhost` means the machine running Pi Roam.

- **Get around.** Tabs appear once there are two. The **•••** menu opens the page in your own browser or fills the screen with it.
- **Open localhost from chat.** Click a local HTTP(S) link in the main transcript to open a Browser tab. Shift+click keeps normal browser handling. For a plain address like `localhost:5173` in code or tool output, hover and choose **Open in Browser**, or Ctrl+click (Cmd+click on Mac). Plain addresses must appear together in one text node. Links to Pi Roam's own origin stay in Pi. This uses the Pi Roam 1.11 transcript markup.
- **Capture a screenshot.** Choose **More > Take screenshot**. Preview the viewport, switch to **Full page** for the document, or choose **Region** and drag on a frozen viewport image. Use **Copy**, **Save PNG**, or add a message and **Send to Chat**. Copy requires clipboard access in a secure context. Capture pauses Pi's browser tools until you press **Resume**. The PNG is limited to 24 million pixels, 32,768 pixels per side and 8 MiB. Nested scrolling areas and unloaded content may not appear in full-page captures.
- **Edit a screenshot.** Choose **Edit screenshot** in single view. Drag an arrow, box, pen stroke, highlight, solid redaction or crop. Click to place a text label or numbered marker. Choose a color and stroke size, zoom up to 200% and use **Pan** to move around. Undo with Ctrl/Cmd+Z and redo with Ctrl/Cmd+Shift+Z. You can make up to 100 edits before applying.
- **Export edits.** **Apply edits** flattens the visible result into the PNG for Copy, Save PNG and Send to Chat. Undo history ends when you apply. Cancel and discard to return to the previous image. Use **Redact** to cover sensitive pixels. Highlights are translucent. Check any saved Before image separately before sharing a comparison.
- **Open a terminal URL.** Ctrl+click (Cmd+click on Mac) an HTTP(S) link to `localhost`, `127.0.0.1` or `[::1]` in the session's Terminals pane. Bare addresses such as `localhost:5173` also work. Browser opens a new tab in the session's main conversation. The address is relative to the Pi Roam server, even if the terminal runs elsewhere. This integration relies on Pi Roam 1.11's terminal markup.
- **Watch Pi work.** A labelled pointer, target outline and click pulse show Pi's most recent browser action. The status line also reports typing, scrolling and navigation. Take over clears the cues. The pointer uses the tool coordinates or the centre of a selector's visible box. Targets are best effort and disappear when the page scrolls, resizes or navigates. Rapid actions can replace one another between frames. Scripts show as a single evaluation. Reduced motion disables the animation.
- **Manage tabs.** Drag one tab onto another to reorder them. Middle-click to close a tab. Right-click for Duplicate tab (opens its URL), Close other tabs, or Close tabs to the right. The tab strip appears with multiple tabs or a pin. Choose Pin tab from the tab menu or More. Pinned tabs stay on the left and survive group closes. Drag within the pinned or unpinned group. Declared same-origin and inline icons appear when available.
- **Reopen a closed page.** Use Alt+Shift+T or More > Reopen closed tab. The pane remembers up to ten web URLs closed with its controls while it stays mounted. Ctrl+Shift+T remains Pi's New terminal shortcut.
- **Find a page.** Focus the address bar and type to filter open tabs, local servers and recent addresses. Use the arrow keys and Enter to select a suggestion, or Escape to cancel. Press Enter without selecting to visit what you typed. Suggestions also include project bookmarks and recent addresses for the active conversation.
- **Bookmarks and history.** Open More > Bookmarks and history to save the current page, search or remove entries, and reopen a page in a new tab. Projects keep up to 200 bookmarks and 300 recent addresses across conversations. History omits credentials, queries and fragments. Clear history applies to the selected conversation, including entries hidden by the search.
- **Save a workspace.** Choose **More → Workspaces → Save tabs**. Name the group, select up to 50 web tabs and review the addresses. Enable **Keep query strings and fragments** only when needed for routes or filters. Each project can hold 30 workspaces with a combined limit of one million JSON characters. Turning off automatic tab restore leaves named workspaces intact.
- **Resume a workspace.** Search by name, page title or address, then choose **Review → Open workspace**. Opening takes control from Pi and adds new tabs alongside your current tabs, including duplicates. Pins stay at the front. Only the saved active tab loads immediately, or the first selected tab if the active one was excluded. Fixed viewports are restored and scroll positions are used when available. Use **Update** to replace a saved group with a new selection. Renaming or deleting a saved group leaves open tabs alone.
- **Group tabs.** Choose More → New tab group or search for it with `Ctrl+K`. Name the group, choose a color and select tabs. Each tab belongs to at most one group. Click the group name to collapse it. Active and pinned tabs stay visible. Use the group's ••• menu to rename it, change membership or ungroup without closing tabs. Search by group name in the command palette or tab switcher to find hidden tabs.
- **Save a group.** In Workspaces → Save tabs, select a group to include its web tabs. Check the names, addresses and selection before saving. Reopening a workspace creates independent copies of its groups.
- **Session restore.** The browser remembers group membership, colors, collapsed groups and the last observed scroll position when available. On clean shutdown it also checks each active page for a newer offset, with a one-second limit. Pages that load content later may restore at a different position. Only the selected tab gets a Chromium page immediately. Other saved tabs, including pinned ones, start asleep and load when selected. A crescent moon marks a sleeping tab. Hover over it to see its status and address. A pin still protects an opened tab from idle sleep.
- **Memory Saver.** Every 30 seconds the browser checks for background web tabs idle for at least five minutes. A tab marked **Sleeping** reloads on selection with its fixed viewport or Fit pane setting. The browser tries to restore the scroll position after the document loads. Pin a tab before leaving it to keep a dashboard, running job or in-memory draft alive. The check skips active and pinned tabs, conversations with commands in progress, documents with input or change events, detected form edits, editable content and playing media. It checks child frames too. Custom app state, back/forward history and session storage can be lost. The separate 30-minute project timeout still applies.
- **Browser settings.** Use More > Browser settings to choose a default size for new tabs and the zoom for Fit pane. Recording history and restoring web tabs are enabled by default. Turning off history stops new records. Clear existing entries separately. Turning off restore removes saved tab lists across the project, including pins. Existing open pages remain until closed.
- **Find a command or page.** Press `Ctrl+K` inside the pane or choose More → Command palette. Search commands, other tabs, bookmarks, history and workspaces together. Try `hr` for Hard reload. Recent and frequent commands move to the top while the pane stays open. Select a workspace to review it before opening tabs.
- **Switch tabs.** Press `Alt+Q` to see other tabs in order of recent use. In either list, type to filter, use ↑ and ↓ to move, Enter to choose and Esc to dismiss.
- **Empty results.** If no command or tab matches, Enter leaves the list open. Clear the query to see results again or press Esc to return to the pane.
- **View two tabs together.** Open at least two tabs, then choose More → Split view or search for `Split view` with `Ctrl+K`. Pick a reference tab from the list. Both pages keep their viewport sizes. Auto stacks them in a narrow pane. Choose Rows or Columns to override it, adjust the divider with the range control, or use Swap to exchange positions.
- **Work on either page.** Click the reference preview or focus it and press Enter to make it active. Only the active page receives input. A sleeping tab loads when activated. Exit returns to one view and keeps both tabs open.
- **Compare two views.** Compare freezes the current visible frames in display order. The left or top page is Before. Use Highlight, Slider or Side by side, adjust color tolerance or mark regions to ignore. For a closer comparison, match viewport sizes and scroll positions first. Press Esc to return to the live pages.
- **Ask Pi.** Search for Analyze errors, Inspect layout or Review page to prepare an editable task. Choose Debug with Pi to open the debug panel.
- **Use the keyboard.** With the focus in the pane, `Ctrl+L` goes to the address, `Ctrl+R` reloads, `Ctrl+Shift+R` reloads without the cache, `Alt+←` and `Alt+→` go back and forward, and `Alt+T` and `Alt+W` open and close a tab. On a Mac, use `Cmd` for `Ctrl`, and `Cmd+[` and `Cmd+]` to go back and forward. Everywhere else the keys stay Pi's and your browser's. Change these bindings in Pi's keyboard shortcuts.
- **Take control.** Click **Take over**, change the address or interact with the page. Reading the address or the console leaves Pi at work. Pi's browser tools pause across the project until you click **Resume**. Closing the pane or sending a batch of comments does not resume control.
- **Ask about an element.** Right-click it and choose **Ask Pi about this** or **Fix this**. Pi pauses while you write and, if it had the browser before, gets it back when you send or cancel. Hold Shift to right-click in the page itself.
- **Open a local server.** An empty tab lists the web servers found on the usual development ports of the machine running Pi Roam. For another port, type its address.
- **Give feedback.** Select **Annotate**, click an element or drag over a region, and save a comment. Edit or remove numbered comments before **Send to Pi**. Send drafts before closing the pane or switching conversations.
- **Inspect an element.** Right-click and choose **Inspect**, or open **Developer tools > Elements** and click the page. The outline marks the selection. Click the element name to copy its selector. **Copy CSS** exports selected computed properties. **Copy HTML** exports a filtered snapshot (up to 65,536 characters). **Ask Pi** opens a question with a screenshot and element context. Reselect after layout changes.
- **Check layout and accessibility attributes.** In **Elements**, open **Box model** for margins, borders, padding and content dimensions in CSS pixels. **Computed** filters common properties by name or value. Click a value to copy one declaration. **DOM** shows up to eight levels of ancestry and selected explicit attributes such as role, ARIA labels and tab index. These are snapshots, not a computed accessibility tree. Ask Pi keeps its existing element context.
- **Preview CSS.** Right-click a page element, choose **Inspect**, then **Edit CSS**. Change the background and text colours, font size and weight, line height, padding, margin, gap or corner radius. Use Up and Down on a single numeric value, Shift for larger steps, and Escape to restore a field. Reset removes all preview changes. Copy CSS copies just the edited declarations with their selector. The preview uses temporary inline overrides inside Chromium.
- **Apply via Pi** sends a request to the conversation to update project source. It includes the page origin and path, element selector, tag, classes, dimensions and before/after CSS. Review the resulting source changes in your project. Sending keeps browser control with you. Done discards the inline preview, and Resume returns the browser to Pi. If the page replaces the selected node or changes its inline style, reselect it or reload.
- **Compare two captures.** In More > Take screenshot, choose **Keep as before**. Close the preview, make a change in the same tab and take another screenshot. **Compare** displays both. Copy, Save PNG and Send comparison produce a labelled, scaled image. The pane keeps one baseline in memory. Replacing it, discarding it or closing its tab releases it.
- **Measure visual changes.** Compare highlights changed pixels, or shows both captures under a slider or side by side. It reports the share of changed pixels, up to 12 megapixels. Raise the color tolerance to drop faint differences. Choose **Ignore area** and drag over content that changes on its own, or pick one of the changed areas. Ignored areas are left out of the percentage.
- **Verify changes.** More > Verify changes captures up to four sizes before a change. After the change, choose **Verify changes** to repeat the same steps. Each run reloads the page without its cache, waits for it to settle, returns to the first run's scroll position and restores your viewport afterwards. Reloading discards unsent form input. The results show changed pixels, horizontal overflow, and console errors and failed requests the first run did not have. Choose a size to see the difference. Verification requires three consecutive identical pictures at two different intervals. A page that never settles is captured anyway and marked. **Analyze with Pi** sends the pictures and the listed results. The before pictures stay in the pane until you discard them or close the tab. Only the visible part of the page is captured at each size.
- **Check responsive layouts.** More > Responsive preview lets you choose two to four presets or saved sizes up to 4 megapixels each. Run preview briefly resizes the active page in sequence, then restores the original viewport and scroll position. Click a snapshot to enlarge it. The overflow number measures the document width beyond the viewport. Analyze with Pi sends a labelled image of all selected sizes and their overflow measurements. Press Resume to return browser control.
- **Debug with Pi.** Open **Developer tools → Debug**. If Pi is paused, choose **Resume** first. The initial scan counts console and runtime errors, HTTP 4xx and 5xx responses, transport failures, broken images and horizontal overflow. Choose **Debug with Pi**, describe the symptom and expand **Review message** to see what will be sent. **Start diagnosis** requests an investigation and proposed fix. To request project edits and tests, explicitly select **Allow Pi to edit project files and test the fix**, then **Fix and verify**.
- **Verify a change.** Follow Pi's work in chat. The browser tool `debug` returns a tab ID and opaque page ID. Passing both on subsequent calls checks that the active tab and full URL still match. The panel refreshes when Pi scans. Use **Recheck** to measure manually or **New baseline** to compare against the latest complete scan. Comparisons require the same viewport. The counts describe symptoms and can overlap. They do not establish a root cause or prove a fix.
- **Read the results.** Error and request counts accumulate from the start of a main-frame navigation, independently of the rolling log panels. Clearing a log leaves these counts intact. Broken images and overflow reflect the current main document. After takeover, history is partial until a new navigation outside takeover. Reload only when safe. A reload can discard unsaved changes.
- **Record actions.** Choose **Take over → Developer tools → Recorder → Record**. Interact with the streamed page, then choose **Stop**. Record up to 100 steps on one tab. Left clicks, wheel scrolling, Tab, Shift+Tab, Enter, Escape and arrow keys can replay. Typing, pastes, drags and other key commands become manual steps. Toolbar actions, address changes and context menus are outside the recording.
- **Review and replay.** Use the arrows to reorder steps, × to remove a step or **Append** to keep recording. Restore the initial page, viewport and scroll position yourself. Choose **Replay**, review the steps and select **Run steps**. For manual steps, perform the action on the page and choose **Continue**. Stop cancels remaining steps. Changed pages or targets can interrupt playback. Replay uses short fixed delays, so slow pages may need another attempt.
- **Keep a summary.** **Copy JSON** copies the action list for reference. It omits typed text, site addresses and replay signatures. Leaving the panel, changing tabs or resuming Pi discards the temporary recording. Save a test before leaving to run it later.

### Accessibility audit

Open a web page and choose **More → Accessibility audit** or search for it with `Ctrl+K`. The browser runs axe-core locally against the current main document. It checks automated WCAG A and AA rules through 2.2. Embedded frames are excluded. A clean result still needs manual keyboard, screen reader and interaction testing.

**Violations**, **Manual review** and **Passed** count rules. Filter by impact and expand a rule for its WCAG references and up to five example targets with repair guidance. **Recheck** compares failing rule IDs with the previous run. A rule can leave the failing list because it became inapplicable or needs manual review.

**Copy summary** copies rule information and counts. **Review with Pi** previews the request before you send it. The summary omits page URLs, selectors and page markup. The full details remain in the local dialog.

### Browser agent

Open **Developer tools → Agent**. Choose **Review page**, **Check layout** or **Trace errors**, or write your own task. Edit the request before pressing **Send task**. Pi responds in the current conversation. **Activity** shows the latest 30 calls in this conversation with duration and outcome. **Clear activity** clears this list only. Within the same Agent panel, switching to Task or Activity keeps the current Checks results. Use Tab to reach the report and arrow keys to scroll it.

Choose **Agent → Checks** and select up to eight loaded web tabs. **Run checks** reads errors, failed requests (including HTTP 4xx and 5xx responses), broken images and horizontal overflow without switching tabs. Sleeping tabs stay asleep. **Review** means a check found an issue. **Incomplete** means the page is loading or some events were private during takeover. Counts can overlap. A pass covers only these four checks.

**Recheck** checks the same tabs and URLs. If a target changed, use **Change tabs** to start again. **Analyze with Pi** sends measured results and opaque IDs to chat, excluding titles, URLs and page text. Pi can call the read-only `checks` tool with `targets` containing a `tab` ID and an optional previous `pageId`. The original check works without sending a message.

Turn on **Read-only** to limit the project's browser agent tools to tabs, read, inspect, screenshot, diagnostics, debug and checks. This affects all conversations in the project until you turn it off or the plugin server restarts. Use **Take over** to pause all browser tool calls. These controls do not restrict other tools available to Pi.

When programming with the browser tools, use `read({refs:true})` to request an accessibility snapshot with temporary element references. Copy the full `pi-ref:…` value from a reference into the selector argument of click or fill. Get fresh references after navigation, takeover or another reference snapshot. A read can also wait for a selector, for example `read({waitFor:"#results",state:"visible",timeout:5000})`. Supported states are visible, hidden, attached and detached. The wait defaults to five seconds and accepts 100–15,000 ms.

### Regression tests

1. Choose **Take over → Developer tools → Recorder → Test suite** on the site under test. The editor starts with the completed recording, if any. Use **+ New** for a test with only assertions. On narrow screens, **Tests** switches between the editor and the project library.
2. Name the test and review its start URL, selectors and steps. Clicks use CSS selectors with a preference for test attributes, IDs and names. Structural fallback selectors can break after a redesign. Replace fragile selectors with unique ones. Add assertions for **Visible**, **Hidden** (including absent), **Exists**, **Contains text** or **URL**. Reorder steps to put checks next to the corresponding actions.
3. Choose **Save test**. The project holds up to 30 workflows of 100 steps each, subject to a combined limit of one million JSON characters. Select tests, choose **Run selected** and confirm **Run tests**. Each test opens its start page in the active tab. Tests run in library order and share site data. Keep the suite on one origin. URL checks use origin and path only.
4. The runner waits up to five seconds for each condition. Ambiguous selectors fail immediately. For manual input, complete the action on the page and choose **Continue**. **Stop** cancels subsequent steps. A failed test reports its first failing step, reason and duration, then the suite continues with the next test.
5. **Copy report** exports JSON. **Analyze failures** opens an editable failure report for Pi. **Copy Playwright** copies a saved test as TypeScript using `playwright/test`. Save the code in a Playwright project as a `.spec.ts` file. Run manual steps in headed mode. The exported test uses its own browser context and may require sign-in.

### Test multiple viewport sizes

In **Recorder → Test suite**, choose saved tests and click **Run selected**. Leave all sizes unselected to use the current viewport. Choose **Phone + tablet + desktop** for a quick comparison or select up to four distinct sizes, including saved devices up to four megapixels each. Each size represents Chromium CSS pixels. Device names describe dimensions only. User agent, touch input and browser engine stay unchanged.

Check the total run count before confirming. Tests run sequentially in the same tab and repeat their actions for every size, sharing cookies and site state. The original viewport is restored after completion or Stop. The page remains at the last test's destination. Scroll coordinates may need adjustment on smaller layouts.

For selected sizes, successful workflows also measure horizontal overflow at the end. Enable **Fail on horizontal overflow** to turn that warning into a failure. Select a size in the results to filter rows and select it again to see all runs. **Copy report** and **Analyze failures** include the size for each run across the entire suite.

### Site data and diagnostics

- **Read small-pane measurements.** In Elements → Box model, narrow panes show the content dimensions and each layer's top, right, bottom and left values in a table. Wider panes retain the diagram. Tab into measurements, Summary, DOM or Performance results to scroll them with the keyboard.
- **Read logs with the keyboard.** In **Developer tools > Console** or **Errors**, press Tab past the filters and Clear entries to focus a populated log. Use the arrow keys, Page Up, Page Down, Home or End to scroll. Network requests have individual buttons.
- **Manage site data.** Choose **Take over**, then **Developer tools > Storage**. **Local** shows localStorage for the current origin. **Session** shows sessionStorage for the current tab and origin. Filter by key, refresh the list or page through 50 results at a time. Choose **Add key** to create a string or **Edit** to load and change an ordinary value. Protected and oversized values stay hidden. Changes save immediately without reloading. Some sites only read stored values on their next load.
- **Inspect cookies.** Choose **Cookies** to see names, domains, paths, expiration and security flags for the current URL. Search by name, domain or path. Values stay hidden. **Delete** asks for confirmation and can sign you out. Partitioned cookies are read-only. Use **Resume** when finished.
- **Profile the current page.** Open **Developer tools > Performance** and choose **Snapshot** for first byte, first and largest contentful paint, layout shift, DOM readiness, load time, element count, estimated JS heap and resource totals. The page stays open. Paint and layout measurements reflect the main document's available entries so far. Resource counts come from Chromium's timing buffer, which can fill up or be cleared. Transfer sizes can omit cached and cross-origin data.
- **Measure an interaction.** Choose **Record 5s**, then scroll or interact without navigating. Each bar counts animation frame callbacks in one second. The largest gap includes the sample edges. Blocking time sums the part of each long task beyond 50 ms within the sample. This is a short local measurement. Background throttling and the host machine can affect it. **Copy JSON** copies the measurements. **Analyze with Pi** opens an editable draft. **Clear profile** removes the result from the panel.
- **Trace requests.** Open **Developer tools > Network**. Combine method, status, domain (including port), resource type and text filters. The waterfall uses a shared time scale across matching requests. Blue shows time to first byte and green shows download time. A ≥ duration covers only the time measured so far. Open a row to see available DNS, connection, wait and download times. Time to first byte and total include earlier phases.
- **Inspect JSON.** Expand a branch or search for keys and values. **Copy JSON** copies the entire masked preview, including branches outside the current search. The viewer accepts structured requests and uncompressed JSON responses with a known size up to 64 KiB. Larger previews may be shortened.
- **Copy as cURL** creates a POSIX shell template for supported requests. It omits query parameters, cookies and authorization headers and uses the masked body. Review the destination and payload before running it. A replay can change server data.
- **Analyze diagnostics.** Choose **Analyze** in Console, Network or Errors to review and edit up to 50 filtered entries before asking Pi for likely causes and verification steps. Network analysis includes available timings in milliseconds. Click a network request for selected headers, JSON or form payload and a limited JSON response. Choose **Review for Pi** to inspect exactly which diagnostic text you are sharing. Only **Send for analysis** submits this draft.
- **Review logs.** Search Console, Network or Errors. Filter warnings, errors, failed requests or Fetch / XHR. **Pause** freezes the displayed list while collection continues. **Go live** refreshes it. **Clear entries** clears the entire current panel for this tab, including entries outside the filter. **Copy** copies all matches. **Send to Pi** sends the latest 50 matches with the page URL. Network summaries omit credentials, queries, fragments and bodies.
- **Transfer files.** Choose **File transfer** in the **•••** menu. Enter a Playwright selector and a project-relative path. Upload a regular file or save a download to a new file in an existing directory inside the working folder.

### Test a responsive layout

Drag the divider to change the page's actual viewport. Click the dimensions in the status line for mobile, tablet, desktop, custom sizes, rotation or zoom. Choose Manage devices to save up to 12 named sizes per project, between 100 and 4096 CSS pixels on each axis. Saving the same name updates it. The phone, tablet and computer presets change dimensions only. They do not emulate a device operating system, user agent, touch or pixel density. A fixed viewport scales to fit the pane. Choose **Fit pane** to return to automatic sizing. Resizing pauses while you annotate.

<img src="docs/browser.png" width="800" alt="The Mobile preset shows a 390 by 844 CSS pixel viewport beside the agent's layout review.">

## Before you sign in

**Use test accounts.** Conversations have separate tabs but share a project's sign-ins and site storage. The conversation picker switches between the main agent and its subagents. A session without a project has its own profile. After 30 minutes without interaction Chromium closes. With restore enabled, its web tabs reopen at the next action, or with **Reopen** in the empty pane, and after Pi Roam restarts. Each loads again once you look at it, without its back/forward history or unsent forms. The last recorded scroll position is restored when available. Restored tab URLs omit HTTP usernames and passwords but keep queries and fragments, which may contain sensitive data. Tab addresses and site data stay in `quangthai.browser/` under Pi's data directory.

**Check the whole screen before sending.** Each comment includes a full viewport JPEG, the web origin and path, coordinates and available DOM and style details. Previously sent messages can be seen if you share the session later.

Takeover pauses browser tools, not scripts already running or other tools such as the shell. Read the [security boundaries and private reporting instructions](SECURITY.md) before using authenticated sites.

## Agent tools

Pi Roam exposes `quangthai__browser__tools` through code mode. Use **Browser tools** in Settings to switch individual tools off. `evaluate` executes arbitrary JavaScript expressions, including promises, in the active page. It can read or change authenticated site data. Disabling it does not prevent other interactions with signed-in sites.

```js
await tools.quangthai__browser__tools__navigate({ url: 'http://localhost:3000' });
text(await tools.quangthai__browser__tools__read({}));
text(await tools.quangthai__browser__tools__diagnostics({ panel: 'errors' }));
image(await tools.quangthai__browser__tools__screenshot({}));
```

## Contribute

See [Contributing](CONTRIBUTING.md) for setup and tests. [Report a bug or suggest a feature](https://github.com/QuangThai/pi-roam-browser/issues/new). Report security concerns [privately](https://github.com/QuangThai/pi-roam-browser/security/advisories/new).

## License

<img src="docs/icon.svg" width="32" align="left" alt="">

[MIT](LICENSE). Pi Roam Browser is an independent plugin for Pi Roam.
