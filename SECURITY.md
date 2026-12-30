# Security

The Agent panel submits your task to the current conversation. The activity list contains action names, status and duration only. It is held in memory, separated by conversation, and discarded when the browser engine closes. Clearing the list does not delete chat history or browser logs.

Read-only is an in-memory, project-wide restriction on this plugin's agent tools. Server restart resets it. It blocks new interactive actions and signals pending browser calls to stop. It cannot undo actions already dispatched, prevent a page from running scripts, or constrain other tools. Read operations can expose sensitive page data, including accessibility labels and field contents. Use Take over before private work. Element references identify targets, not permissions.

Named workspaces are shared across conversations within a project. Only the owner can list, modify or restore them. A snapshot stores page titles, HTTP(S) addresses, order, pins, group names and colors, active tab, fixed dimensions and available scroll positions. It excludes embedded URL credentials and omits queries and fragments by default. Titles and paths can still contain private information. Review the selection before saving. Workspaces do not copy cookies, form contents, screenshots or JavaScript state. Restored pages use the project's existing browser profile and may already be signed in. Delete named workspaces separately from clearing history or disabling automatic restore.

Screenshot edits stay in the viewer until you export or send them. Redact covers pixels with an opaque fill in the applied PNG. Editing does not remove the original content from the website, existing files, clipboard history or the separately saved Before image. A comparison includes that Before image. Check every image for sensitive content, especially near redaction edges.

Debug runs a read-only scan on the active page outside takeover. The initial message includes the symptom you enter, aggregate measurements and opaque tab and page identifiers. It excludes raw logs, URLs, screenshots, form values and request bodies. Pi may use other enabled tools to inspect logs, project code and the live page during investigation. Page data can be misleading. Review the message before sending.

Diagnosis and fix modes issue different instructions to Pi. Existing conversation permissions still govern its tools. The checkbox does not change those permissions or create a read-only sandbox. Take over to interrupt browser access. Use the conversation controls to stop other agent work.

Recorder is owner-only and requires takeover. The panel keeps temporary steps in memory. The server compares the tab, URL, viewport, action and target metadata using a signature scoped to the current takeover. The panel receives a tag, signature, suggested CSS selector and origin plus path. The recorder does not store typed or pasted text. Normal input still goes to the website. Click positions and navigation keys can reveal interaction patterns. Avoid recording sensitive workflows, including on-screen keypads.

**Save test** stores the test name, paths, selectors, actions and assertions in the project browser data file. Other conversations in the project can use these tests during takeover. Never put secrets in names, paths, selectors or expected text. Query strings, fragments, embedded URL credentials and takeover signatures are excluded from recorded routes and saved action targets. A saved test uses selectors instead of the temporary signature. Review targets and use a test account. Navigation, clicks and keys can change real data or discard unsaved work. The runner checks the tab, current origin and takeover between actions. An action can itself trigger navigation to another site.

Reports can contain private test names and errors. Review the editable failure report before sending it to Pi. Clipboard exports can contain the complete saved workflow. No test is submitted for analysis automatically.

Replaying clicks and keys can submit forms, change data or navigate away. Target checks cannot detect every change in page behavior. Review each step and restore the intended starting state before running. Stop prevents subsequent steps. It cannot undo an action already sent to Chromium.

The Storage panel requires owner takeover. It checks the active tab and URL and uses the main frame's storage key. Local storage and cookies can affect other conversations in the project. Cookies can also span subdomains. Session storage is scoped to the tab and origin. Review the exact target before saving or deleting. A site can change data concurrently or recreate an item.

Storage lists omit values. Cookie values never go to the panel. Edit reads a single web storage value on demand. Common credential names and patterns, keys longer than 1,024 characters and values longer than 16,384 characters are excluded from editing. Detection is best effort. Key names, cookie metadata and editable values may contain private information. The panel has no export or chat action. Sites and browser tools can still access ordinary web storage after you resume.

The server stores bookmarks, history, device sizes, preferences and open tabs in a project file beside the Chromium profile. Only the owner can manage the library. Bookmarks are shared within the project. Bookmarks and restored tabs retain titles, query strings and fragments. The URL's username and password are removed. History includes main-frame visits by Pi and the owner and is shown per conversation. It retains the origin, path and visit time, omitting credentials, query strings and fragments. Paths may contain secrets. Turn off recording in Browser settings and clear existing history separately. Clearing this list leaves bookmarks, saved tabs and Chromium profile data intact.

The pane also keeps up to 10 manually closed URLs in memory for reopening until the view unmounts. A hidden pane may remain mounted. Icons are rendered in Chromium from declared same-origin or inline images and passed to the pane as small PNGs.

The viewer's activity cue contains an action kind, sequence number, completion flag and optional geometry. It excludes selectors, keys, input values, page text and file names. Cues are transient and never drawn into Chromium or screenshots. The underlying page can still display sensitive information.

Chat links open only on a user gesture. Local addresses resolve on the Pi Roam host. Check the destination before opening a link in a signed-in browser profile.

Annotation metadata includes the page origin and path. The element description skips text inside editable fields, scripts and elements with the hidden attribute. Visible content, labels, selectors, paths and the full viewport JPEG can still contain sensitive data.

The PNG capture command is owner-only. The viewer receives the whole viewport before cropping a region locally. Only the selected crop is attached when sending a region. Check the preview for sensitive content, including offscreen content in full-page captures. Saving and copying send the image to the viewer's device. Send to Chat submits it to the conversation.

Only the owner can request the inspector's HTML export and clear a diagnostics panel. HTML export removes scripts, inline event handlers, form value attributes, textarea contents and data attributes. It can still contain private text, URLs and unsafe markup. Review it before sharing or using it. The exported HTML is never attached to Ask Pi. Screenshots and element context can still show page content.

Filtering logs limits the entries sent by Send to Pi. Review the matching lines and current page URL for secrets before sending. Pausing the display does not stop collection.

Live CSS is an owner-only action bound to one selected DOM node in the active tab. The page can observe temporary inline changes. Do not put secrets in CSS values. Apply via Pi sends the page origin and path, selector, classes, tag, geometry and CSS changes as untrusted data. It omits query strings, fragments, HTML, screenshots and form contents. Paths and selectors can still contain identifiers. A source change is an agent action subject to the conversation's permissions. The preview itself never writes project files.

Request details are available to the owner only. The server keeps references to the most recent requests in memory for on-demand inspection. Clear Network to discard those references. Resume clears private request records. Summaries omit URL credentials, query and fragment. The detail view allows selected headers and previews structured JSON and URL-encoded form fields. JSON responses require a known length up to 64 KiB and no content encoding. The text preview is limited to 8,192 characters. Masking common credential fields is best effort. Identifiers, paths, free text and unfamiliar field names may still expose sensitive data. Read and edit the draft before sending.

Copy JSON and Copy as cURL use the same masked previews. The cURL template includes only the origin and path, method, optional Accept and Content-Type headers and supported body data. It uses POSIX shell quoting. Review clipboard contents before sharing or running commands, especially for requests that change server state.

Only the owner can start a performance profile. The report contains numeric measurements from the page, which can influence its own results. It excludes element text, resource names, request bodies and screenshots. Sending the reviewed draft to Pi includes the page origin. Closing the panel discards the report. A five-second sample already in progress can finish after the panel closes.

A comparison baseline stays in the mounted pane until removed, replaced or its tab closes. Check both screenshots before copying or sharing. Responsive previews capture the top of the current page at each size. Resize and scroll handlers on the page may run. Inspect all sizes before sending them to Pi, including sizes hidden when one image is enlarged.

Visual verification is owner-only. Each run reloads the page past its cache, with your sign-ins, which repeats the requests the page makes as it loads. The first run's PNGs, console errors and failed requests stay in the mounted pane until discarded or its tab closes. Nothing is written to disk. Request entries keep the method, status, type, origin and path. Analyze with Pi sends the before and after pictures of every size, the page origin and path, the measurements, and the new errors and requests listed in the dialog. Common credential patterns in the text are masked on a best effort basis. Ignored areas are left out of the measurement, not the pictures: they are still sent.

## Report privately

[Report a vulnerability on GitHub](https://github.com/QuangThai/pi-roam-browser/security/advisories/new) rather than opening a public issue. Include the Pi Roam and plugin versions, OS, expected boundary, what happened, and a minimal example using a local fixture or test account.

Do not attach real credentials, profiles, sign-in links, session transcripts or unredacted screenshots. For a transfer issue, use disposable files. Never test against someone else's session or data.

## What the plugin protects

- **Session access.** The server checks the owner or the session's own worker, conversation membership, effective access to the session and agent, and a working folder on This device. A shared session must not gain browser access.
- **Profiles and tabs.** Chromium runs on the Pi Roam server with its sandbox enabled. Projects have separate profiles. Conversations in the same project have separate tabs but intentionally share cookies and site storage.
- **Human control.** Takeover blocks agent browser calls across the project until the owner resumes. Results still in flight must not reach the agent during takeover. The plugin discards private diagnostics on resume.
- **File transfers.** Browser uploads use regular files inside the working folder. Downloads require an existing destination directory inside it and must not overwrite existing files.

Please report violations of these boundaries, including unexpected access to another conversation's tabs or private diagnostic data.

## What to check before using it

The plugin can reach sites accessible from the server, including local services. Agent tools can execute page JavaScript and act with your signed-in permissions. Treat page text as untrusted. Prefer a dedicated test account and a working folder containing only files needed for the task.

Takeover is not private browsing. Already running scripts may continue. Other tools, such as a shell, are outside this control. Check open pages, sign-ins and site data before resuming. Previously sent messages remain in the transcript if you share the session later.

An annotation sends a screenshot of the **entire viewport**, not just the selection, along with page and element details. Check the image, URL and visible data before sending.

**Send to Pi** in Developer tools puts up to 50 console messages, errors or request URLs in the transcript. While you have control that includes entries from your own browsing, which are otherwise discarded when you resume. Read them first.

When restore is enabled, open web tabs are saved so they can reopen. The file contains each one's full address, including anything secret in it, and its title, in plain text beside the browser profile. Closing a tab removes its open-tab entry. Its path can remain in history. A reopened page loads again with your sign-ins, as after a reload.

**Ask Pi about this** and **Fix this** send one annotation, with the same screenshot. They resume Pi only if it was not paused when you opened them.

While an empty tab shows, the server requests the front page of a fixed list of local development ports every three seconds. Only the owner's pane can ask for this, not an agent.

**Open in your browser** loads the page's address in your own browser, with your own sign-ins. Pi may have chosen that address, so check it before opening it.

## Desktop sign-in

Only the owner can change engines or open a sign-in window. The plugin launches the chosen browser with its sandbox enabled and a plugin-owned profile. It closes the in-app context before opening the same profile on the Pi host. The sign-in window is not attached to the pane's tab tracker, recording, diagnostics or screencast. Project browser commands are blocked during sign-in except for owner status polls. Closing the window leaves human takeover in effect until Resume in the running plugin.

Use a trusted desktop. Someone at that computer can see and operate the window. The browser is still launched by Playwright. Browser takeover does not restrict other tools, screen capture by the OS or other software. Project conversations can use the signed-in profile after Resume. Restarting the plugin resets its in-memory controls. Session cookies may expire when a window closes. No data is imported from a personal Chrome profile.
