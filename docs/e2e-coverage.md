# Browser test coverage

## Desktop profile checks

Set `PI_BROWSER_DESKTOP_TEST=1` on a trusted, interactive machine with Google Chrome installed to run the engine login tests against both real channels. The desktop tests briefly open windows with temporary profiles and use only the local fixture. The default backend run substitutes headless Chromium for the desktop launches while exercising the same owner checks and profile lifecycle. For focused UI validation set `PI_BROWSER_SCENARIOS=authentication` and run `npm run test:e2e`. Unset both variables afterwards. These cases do not verify third-party login or CAPTCHA acceptance.

## Round 38 · Independent release scenarios

Run `npm run test:e2e` from the checkout or `npm run test:release` to stage and test the complete archive. Each case owns a loopback fixture, a disposable Pi Roam home, a scripted provider, a private test project and Chromium. Cases run serially. The complete release also runs the original connected journey. No case needs state produced by a previous case. The per-case Node timeout remains 120s.

| Selector | Independently verified behavior |
| --- | --- |
| authentication | Confirm manual login, dismiss with Escape, cancel engine selection and check the current engine. Desktop mode also switches to installed Chrome and verifies the private sign-in screen. |
| navigation | Click a guest link, go back and forward, check the address and fixture requests |
| tabs | Create, pin, unpin, middle-click to close, reopen with Alt+Shift+T |
| recovery | Bookmark a page, restart the disposable host, sign in again as its owner, inspect the restored URL and bookmark |
| palette | Empty search and Enter, fuzzy search, dismissal and preview focus |
| groups | Create, collapse and expand a Unicode group of two tabs |
| split | Swap the rendered rows without changing the input target, activate the reference, then exit |
| workspaces | Save a selection, inspect and reopen it alongside the original |
| devtools | Network details and response headers, then Console |
| visual | Capture a screenshot, verify its decoded preview and stage a comment |
| ai | Prove a scripted browser action has no fixture side effect during takeover and succeeds after Resume |
| recorder | Record a wheel event, confirm replay, remove the last step and check replay is disabled |
| accessibility | Keyboard return, axe on the plugin pane and a separate guest language finding |
| responsive | Ten widths from 280 to 1200px at 380 and 760px height, both themes, including JPEG fit |
| theme | Preserve an unsaved checkbox across theme switches, check layout and compare settings screenshots |
| errors | Disconnect the fixture, verify the visible error, restore service and reload the same address |
| installation | Fail a staged replacement, verify a sentinel installation survived, retry, verify bytes and load the result on disposable Pi, save and reopen a device |
| journey | Original connected assertions across features, including AI feedback, image tools and three-device workflow |

The installer scenario exercises local staging with a synthetic prior tree. It does not apply to a real installation or migrate a historical production profile. The switch migration and installer unit tests cover disabled tool settings and interrupted copy.

### Selection and reference images

```powershell
$env:PI_BROWSER_SCENARIOS = "split,recorder"
try { npm run test:e2e } finally { Remove-Item Env:PI_BROWSER_SCENARIOS }
```

Select exact names, separated by commas. Unknown names fail. The release script rejects a selector. For a local visual reference run on the same Windows machine, use a trusted sibling theme or omit the theme variable for stock Pi.

```powershell
$env:PI_BROWSER_SCENARIOS = "theme"
$env:PI_BROWSER_THEME_ROOT = (Resolve-Path ../pi-roam-theme).Path
try {
    $env:PI_BROWSER_VISUAL = "record"
    npm run test:e2e
    if ($LASTEXITCODE -ne 0) { throw "Reference capture failed" }
    $env:PI_BROWSER_VISUAL = "compare"
    npm run test:e2e
} finally {
    Remove-Item Env:PI_BROWSER_SCENARIOS, Env:PI_BROWSER_THEME_ROOT, Env:PI_BROWSER_VISUAL
}
```

Record only on first setup. It refuses to overwrite existing PNGs. Review them under ignored `shots/regression/stock/<version>` or `shots/regression/sibling/<version>`. For subsequent runs use compare directly. To compare installed bytes use the same theme and compare variables without a selector and run `npm run test:release`. Default runs always check a light/dark/light round trip, including an exact return to the first light image. Cross-run comparisons require local references. Keep Chromium, platform, fonts and theme fixed. Inspect mismatched actual PNGs before replacing any baseline.

### Diagnostics

Every case checks host page errors, console errors and HTTP 5xx responses alongside SDK server and reported page errors. Expected guest network failures and synthetic guest console messages belong to the remote browser and are verified separately. On an exception, inspect the test log and the printed `shots/failures/<case>-*` folder. The JSON log records the failure, source location where available, focus, pane size and decoded frame dimensions. Screenshots are limited to the plugin pane and open dialog when available. A startup failure can have only a log. No sign-in storage or authenticated network trace is exported.

## Historical baseline · round 29

Windows baseline at 6b7917e. The release script packs 88 files, verifies their bytes, installs runtime dependencies from the checkout lock in a temporary directory and passes that path to the test host. Only one `it` in `test/e2e.ts` owns the entire journey. The table inventories assertions in source. Reaching a later step depends on every previous step. See [run results](improvement-roadmap.md) before interpreting coverage.

| Scenario | Existing evidence | Independent check still needed |
| --- | --- | --- |
| Navigation | E2E fixture, resize, address, reload. Engine hard reload cache test | Back/forward through failed navigation, retry after resize |
| Tab lifecycle | E2E switching, pane tests for pin, duplicate, close, reopen and canceled pointer | Drag outside strip, rapid switches under delayed frames |
| Session recovery | Engine restart, malformed file, sleep, group tests | Restart a disposable host and verify scroll against the DOM |
| Palette | E2E and pane search, recents, keyboard | Empty results, IME, Escape focus and host shortcuts |
| Groups | E2E editor, collapse and engine persistence | Persist folded Unicode group across sleep and restore |
| Split | E2E reference and frozen comparison, pane swap | Hit-test short panels, zoom, annotation and tools together |
| Workspaces | E2E save/open, backend isolation and failure | Restore a grouped selection twice, preserve existing edits |
| Developer tools | E2E network detail, inspector, CSS, performance, storage, debug | Large logs, delayed replies after tab switches, keyboard scroll |
| Visual tools | E2E comments, screenshot edits, preview, verification, simulated clipboard | Crop after zoom and resize, cancel with unsaved edits |
| AI | Scripted code mode, takeover, resume, checks. Backend read-only | Race task submission with permission changes |
| Recorder | E2E recorder and suite, UI tests for Stop and manual input | Switch tab mid-recording, confirm recovery and replay target |
| Accessibility | E2E audits the guest page. Round 29 scoped axe at host level | Check plugin name, role, focus order, high contrast and live messages |
| Responsive | E2E two host sizes and presets, local panel measurements | Native host zoom, touch, phone mount and short heights |
| Theme | Local sibling plugin with light/dark media | Stock and sibling on the same fixture, switch with overlays open |
| Error recovery | Engine crash, reload failure, write failure, pane error URL | Retry from visible error after service returns |
| Upgrade | Release staging, installer rollback unit test, disabled settings preserved | Upgrade a prior disposable installation, fail apply and reopen |

Terminal coverage simulates markup. Chat links use the fixture transcript. No production shell, external AI, personal sign-in or real deployment is part of these runs.

## QA-29-01 · P1 · release diagnostics · addressed in round 38

Run `npm run test:release`. A timeout at the second fit check stops the remaining workflows. The output gives one failure and no frame dimensions, screenshot or trace. The single test checks server and page errors at the end only. A later success cannot explain the original state. Split by the rows above, retain a small connected smoke test and run serially on Windows. Collect sanitized failure artifacts and console/page/server errors in teardown. Verify by inducing a fixture failure in one case, checking its artifacts, and running the next case independently against the same packed source. Keep all existing behavioral assertions.

## Round 35 · Agent and workflow regressions

- Run `npm run test:release` for the installed package. The workflow assertion waits up to 30 seconds for a terminal state, requires Test results and all three passes with no failures or pending rows, then inspects the individual device and copied report. The same journey covers cancellation of an unsaved Start URL edit, keyboard scrolling of Debug, and returning from Activity to Checks. A failed or stopped suite now fails immediately at completion.
- Run `npm run shots -- --theme ../pi-roam-theme --checks --name agent` for Task, selection and results. The fixture checks the textarea bounds against the editor and measures horizontal overflow at all ten widths in both themes.
- The additional disposable host trace under ignored `shots/round35/stress.ts.txt` observed a detached page during the desktop scroll step. After B-35-01, 20 consecutive runs each returned three passes, zero failures and zero remaining, between 907 and 2570 ms per set. These are repeat runs in one session, not independent installations. The first timeout in round 34 lacked a trace.
- A separate 480px-high host probe confirmed that takeover disables task submission and checks, and that changing tabs while recording resets the recorder to idle and zero steps. Focus reached Task at all widths. The panel had 13px vertical travel at 280/320 and 5px at 480/600, with zero horizontal overflow. No mobile OS or assistive technology was attached.
- The first UI run cancelled one new test because it waited for exactly one mount-time read. The corrected test waits for setup, records the actual call count, then drives two ticks while the read is pending and requires no additional reads. The packaged app uses the scripted test provider only.

## Round 36 · Failure and recovery

The disposable visual probe throws before the temporary write once, waits for the error and reopens Devices. The final probe requires an alert and rejects the presence of the failed device after reopening. It then saves successfully and switches tabs six times in each direction. This fault injection is separate from the untouched release artifact.

The first UI run reached Node's HTTP FormData constructor, which rejects an HTML form, and the new test timed out. The fixture now uses the form's DOM implementation for this test and restores the original constructor afterwards. The Chromium probe needed no such substitution. The full UI rerun passed 50/50.

A grouped-tab probe alternated 600px and 320px offsets 20 times and captured DOM scrollY, stream ID, revision and reported frame offset. All matched, and the session reopened at 320px. The earlier live timeout REL-29-02 remains unconfirmed. Logs are in ignored `shots/round36/scroll.log`.

## Round 37 · Keyboard, forced colors and motion

The packed journey uses Ctrl+L and Escape from the preview, checks immediate focus restoration, then enables forced colors and reduced motion. It checks the current tab underline, disabled control-ring transition and selected address suggestion outline. Media preferences are restored in a finally block. The UI suite verifies that IME cancellation does not exit the address field, that Escape does not trigger takeover and that a switch updates aria-current without moving keyboard focus. The packaged run passed in 75.3 seconds including runner overhead. Independent scenario extraction remains scheduled for round 38.

### Round 38 · Verification notes

The first packaged run returned 16/17. The theme comparison detected four changed pixels in the 540 × 300 light dialog at pane width 900. They were at x=376 and 377 on the top and bottom borders. Those columns coincide with the right edge of the guest view behind the translucent border. The actual blue pixels were consistent with the transient agent ring. The host deliberately keeps that ring visible for 1.5 seconds after agent activity. The capture now waits for idle control and a decoded JPEG matching its stage after resizing. A focused rerun and the second packaged theme run passed against the untouched reference images. The comparison still requires exact PNG bytes. Installation and the original connected journey ran successfully even after the first visual failure.

The invalid selector probe and attempted filtered release both failed as intended. The old connected journey still checks the original assertions. The initial fit, fixture startup, server and page assertions now live in the shared fixture. The reload test subscribes to the local review request before pressing the shortcut instead of polling a counter.
