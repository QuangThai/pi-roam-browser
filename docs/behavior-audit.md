# Behavior and reliability baseline · round 29

Test evidence is local under `shots/round29/`. Use [coverage](e2e-coverage.md) for scenario boundaries. No product fixes in this round.

## REL-29-01 · P1 · Fit pane can retain an incorrectly sized frame · fixed in round 31, approved

Run `npm run test:release`. The first packed run passed initial fit at 1600 × 1000, then timed out at `test/e2e.ts:82` after changing the host to 1330 × 800. The 15s check requires natural image size to equal the stage. The second packed run passed without changing assertions. See `test-release.log` and `release2.log`.

A separate stock probe resized the panel from 900 to 320 and back to 900. After 15 seconds the status and stage both measured 896 × 688 while the decoded JPEG measured 316 × 243. A subsequent resize cycle recovered. The corresponding sibling probe matched all four observations. The same symptom is possible outside packaging. The failing release run did not record dimensions, so a shared root cause remains unproven.

Trace ResizeObserver in `screen.tsx`, pendingSize consumption in `use-browser.ts`, automatic resize in `engine.ts` and screencast delivery in `tab.ts`. The stream guard compares metadata dimensions. It does not establish the actual decoded JPEG size. Log requested and applied sizes, stream revision and JPEG dimensions on a common timeline before choosing a fix. Exercise alternating narrow/wide sizes with a static and an animated page. Require a matching fresh frame, a correctly targeted click and no takeover from resize alone. Never accept the old frame by loosening the check.

### Round 31 investigation

The ordinary host sweep matched all 14 observed sizes even before the fix. A separate local engine probe alternated widths 316 and 896 with heights 652 and 688 on a static fixture. It polled at roughly 25ms and recorded whether a JPEG matching the viewport appeared within 1.6s. Inspect the counters, not just the probe exit code. Before the change, 9 of 40 changes missed the deadline. An example JPEG was 316 × 230 for an 896 × 652 viewport. CDP metadata alone had allowed this payload through.

Retiring the previous screencast at resize removed the persistent misses in the next sample, but transient mismatches remained. Checking just the initial frame also proved insufficient. The new engine regression caught a width of 886 instead of 896. The final code checks the first 1024 base64 characters for JPEG dimensions on each frame, rejects known mismatches and reasserts the requested surface. It leaves unknown header formats to the viewer. The pane still starts a stream on demand. The cost of this bounded header check and repeated session setup during continuous dragging has not been benchmarked.

Three final local runs of 40 changes each recorded zero missed deadlines and zero incorrectly sized JPEG observations. See ignored `shots/round31/stress-before.log` and `repeat1.log` through `repeat3.log`. The engine regression also checks takeover state and a fixture click. The tab test injects mismatched encoded dimensions with matching metadata before and after a good frame. This addresses the reproduced geometry bug. The original timeout had no frame diagnostics, so its exact cause remains uncertain.

## REL-29-02 · P1 · Scroll state missed before workspace persistence · reproduced and fixed after round 39

Run the full backend suite. In `test/engine.test.ts:190`, two tabs are grouped and collapsed before the guest receives scrollTo(0,320). The test expects streamed y=320 before save. The original failure shows y=0, revision 19 and an available frame after 30s. It occurs before saving or restarting. It does not prove loss of persisted data. Three isolated runs passed. See `test.log` and `repro1.log` through `repro3.log`.

The live and last saved offsets in `tab.ts` are populated from screencast metadata. The timed-out run lacks a simultaneous DOM scrollY reading. The underlying cause remains unknown. Record DOM scrollY, frame offsets and stream IDs together, then test group collapse, sleep, restart and independent workspace copies under controlled load. Require both live and restored positions. A longer timeout alone would not address the discrepancy.

## REL-32-01 · P1 · Workspace saved before the first streamed frame · fixed, approved

Navigate the local fixture, request tabs without starting the screencast, scroll to 320px and immediately save a named workspace. The DOM returned 320 but the saved offset was undefined in `shots/round32/scroll-before.log`. Workspace creation relied on cached frame metadata. For the selected active page the server now reads the live offset at save time, checks that the selected tabs and URLs are still valid, and falls back to the cached offset if a read fails or takes more than one second. Sleeping pages stay asleep. Other tabs retain their recorded positions.

The new workspaces test checks the stored coordinates and scrollY after reopening. This fixes a specific snapshot race. REL-29-02 remains separate because its failure happened during live polling before save. Automatic session save behavior has not changed.

## REL-29-03 · P1 · Visual verification classified motion as stable · reproduced pattern fixed in round 36

Run the backend with test concurrency 1. The moving fixture in `test/verify.test.ts:127` returned stable=true instead of false. See `serial.log`. The original baseline and one focused run in `moving.log` passed. The failed assertion is about classification, not the 12s time budget. The page updates a width every 20ms and repeats after 50 steps. In `responsive-shots.ts:116` two identical consecutive PNGs suffice for stillness. Repeated phases or a stalled renderer can yield equal samples. The run lacks timestamps to distinguish them. Record capture times and a fixture frame counter. Test a deterministic A/A/B sequence and a truly still page before revising the stability window. Keep the existing deadline and viewport restoration checks.

## QA-29-02 · P2 · Disposable host readiness · open

During the serial run the 120s worker test was cancelled. The last reported wait was This device in `test/worker.test.ts`, before the scripted browser workflow. The initial run and isolated rerun passed. See `serial.log` and `worker.log`. During this suite a separate machine sample showed 918 MiB available and 98.1% CPU utilization. No causal link was measured. Instrument host start, device registration, scripted task and teardown separately. Run in isolation and after the browser suite, checking that the worker returns its JPEG and no child processes remain. Do not treat an infrastructure timeout as a successful plugin test.

## Existing safeguards and review boundaries

### REL-33-01 · P1 · Diagnostics could read a different tab · fixed, approved

Open a page, retain its ID, switch tabs, then deliver the first tab's pending diagnostics command. Before the fix the backend read the current tab even when the caller supplied the old ID. The failing regression is recorded in ignored `shots/round33/stale-before.log`. The UI already discarded late results after unmount, but its request carried no target ID. This left a window before the viewer learned about a switch. No cross-project access was observed.

The viewer now supplies the original tab ID and the server rejects stale targets before returning logs or network summaries. Existing clients and agent diagnostics without a target retain their previous current-tab semantics. The engine test covers Console, Network and Errors, plus a valid request after switching. The pane test checks the ID emitted by the UI. Switching documents in the same tab is a distinct case and this check does not identify document revisions.

- Access tests exercise owner and sharing checks. Engine tests exercise project profile separation, conversation ownership, interrupted takeover, private diagnostics, stale selection, read-only restrictions, upload boundaries and masked request details. Named workspaces and bookmarks are intentionally shared within a project. Read-only is in memory. These are targeted regressions, not a complete security assessment.
- The installer rollback test uses an isolated fixture. No live upgrade, Pi restart or deployment was attempted. No sandbox flags or permissions were changed.
- React Doctor reported 44/100 across 103 files, 76 signals including one security flag. In `installer.ts` the resolved pinned Playwright CLI runs with a fixed argument list. The scanner did not establish untrusted input to that call. In `capture.tsx` the comparison object URL has a scheduled revoke. The premium static audit reported seven native selects, seven possible actionless buttons and seven forms. Some hits belong to fixtures or composed controls. Neither count is a defect total.
- The viewer already skips identical snapshots, excludes frame strings from the metadata signature and serializes input. Remaining tests should cover failed in-flight measurements, rapid tab changes with split and annotation, delayed dialog replies, command cancellation, recorder tab changes and repeated actions while pending. No performance change is inferred from static analysis.

## Round 35 · Agent and automation

All reproductions used the synthetic Trail planner on loopback or controlled UI stand-ins. Evidence files live under ignored `shots/round35/`.

| ID / severity | Reproduction and observed outcome | Expected, cause and fix | Evidence and regression | Status |
| --- | --- | --- | --- | --- |
| B-35-01 P1 | Run a recorded wheel and visibility check across phone, tablet and desktop repeatedly. The suite vanished on the second traced run during desktop Step 1. | Keep the runner mounted during navigation. A CDP attach failure escaped Tab.watch into the state poll, which removed the pane. Discard superseded stream errors and give one subsequent poll a chance to attach for this specific error on an open page. | trace.jsonl records Page.startScreencast reporting “Not attached to an active page”. test/tab.test.ts checks detach, reuse, repeated failures, closed pages and unrelated errors. fixed.jsonl has 20 successful runs. | Fixed for reproduced race. The untraced round 34 timeout cannot be attributed conclusively. |
| B-35-02 P1 | Edit only Start URL on a blank test and close. The draft vanished. Edits during a delayed save could also be replaced by the saved copy. | Compare against the starting URL for each new draft. Use the existing discard prompt and make the editor inert while awaiting a save. | verify.jsonl kept=false, after.jsonl kept=true. UI test rejects a deferred save and checks the draft. Packaged journey exercises Escape and Cancel. | Fixed |
| B-35-03 P2 | Run checks for two tabs, visit Activity, then return. The selection reset to one and results disappeared. | Preserve Checks within the same Agent panel by hiding its content between modes. Retain the tab and URL staleness checks. | verify.jsonl and final.jsonl back values. E2E revisits the results after Activity. | Fixed within one mounted panel |
| B-35-04 P1 | Hold agentControl unresolved across two poll ticks. New requests invalidated each earlier answer, potentially leaving Send disabled. | Allow only one background read at a time. Explicit changes still supersede reads. | test/pane.test.tsx holds the request across ticks, resolves read-only and verifies the task survives a failed send. | Fixed |
| B-35-05 P2 | Replay and remove the final step. The empty recorder still claimed playback was complete. | Editing steps invalidates the previous result. Clear the notice on reorder and removal. | verify-panel-empty and after-panel-empty images. Recorder regression removes a manual step after replay. | Fixed |

## Round 36 · Persistence, frame state and recovery

| ID / priority | How to reproduce and what went wrong | Expected behavior, cause and fix | Evidence and regression | Status |
| --- | --- | --- | --- | --- |
| REL-36-01 P1 | Block the temporary store file, try saving a device, then reopen Devices. The failed entry appeared. Failed bookmarks and history deletions also survived in memory. | Failed changes must stay out of subsequent reads and snapshots. The old code mutated shared state before rename and used a shared write flag. Queue edits and snapshots in order, stage the next data separately, and publish it and its signature after replacement. Retain concurrent visits. | Local red.log and settings-reopened screenshots. Library tests block the temporary path, queue six failures, then restart after a successful retry. Another test retries an identical snapshot and interleaves device saves. | Fixed |
| REL-36-02 P1 | Navigate, scroll to 320 before requesting a frame, close cleanly and start another engine over the fixture. The restored offset was zero. | Recover the active position even when frame metadata is missing. Read live offsets in parallel before closing, with the existing one-second limit per page. Skip temporary test and verification sizes and fall back to recorded positions. | red.log shows 0 instead of 320. The engine test reopens the session and reads scrollY. | Fixed for clean shutdown. This is distinct from REL-29-02. |
| REL-36-03 P1 | Hold a tab title read, complete a switch, then release the read. The pending tabs reply identified the former active tab. | Collect tab IDs, order, active page and frame synchronously after asynchronous title and stream reads. | race.log records mismatched IDs. The engine test gates the title promise and requires the newly selected ID. | Fixed |
| REL-29-03 P1 | Hold each visible state for two PNG samples while the page continues changing. The first pair incorrectly ended verification. | Require three consecutive identical samples with different spacing between them. Keep the existing observation budget and restoration logic. | red.log shows true instead of false. The controlled repeated-frame test uses Chromium and the original continuous motion test remains in place. | Fixed for reproduced pattern. A finite sampling window cannot prove the absence of later movement. |

Logs and screenshots are under ignored `shots/round36/`. The original live frame timeout REL-29-02 had no paired DOM trace. A successful grouped restart test does not establish its original cause. Abrupt termination can still lose the latest unsaved offset.

## Round 38 · Release harness

| ID / severity | Reproduction and evidence | Expected behavior and root cause | Change, regression and status |
| --- | --- | --- | --- |
| QA-29-01 P1 | A timeout early in the former single test prevented every later assertion. See the original fit failure and the new isolated pilot logs. | Continue with a clean fixture after a failed case. The previous test reused one project and scripted reply queue. | Independent test registrations isolate projects, profiles, fixtures and reply queues. Keep the original integrated assertions. The pilot recovery failure was followed by a successful disconnected-server test. Failure evidence is under ignored shots/failures. |
| QA-38-01 P1 | On the first restart probe, the Browser tab never appeared. See pilot.log and recovery-7EPWBo. | Reopen the same test session. The SDK discards disposable sign-ins on restart and the original route predates the open browser pane. | Preserve the open route, restart only the fixture, sign in as its existing owner and check both the current address and stored bookmark. Passed on the next independent run. |
| QA-38-02 P2 | Swap moved the split panes but the address stayed on /review. The probe timed out waiting for a tab change. See split-Gc0gyG/pane.png. | Swap reverses layout, while Activate changes the input target. The original test conflated the two. | Verify geometric order before and after Swap, assert the address stays put, then activate the reference and check its address. The second focused test passed. |
| QA-38-03 P2 | The installation test waited for the device name as an exact standalone text node. The rendered name includes dimensions. The dialog was outside the pane screenshot. | Match the actual named device and its deletion control. Capture the modal separately when it extends beyond the pane. | The installation scenario now checks both accessible buttons after reopening and the failure collector saves the open dialog as a separate PNG. |

The first check after failed pilots identified two generated diagnostic files that Biome treated as source JSON. They now use the .json.log suffix and remain valid JSON. No lint rule was disabled.

## Round 39 · Historical reliability risks

**REL-29-02 was open at round 39.** The release test now checks the DOM offset as well as the streamed offset and captures the DOM position immediately after scroll and on timeout. In the extra Windows probe, two grouped tabs switched back and forth twenty times. Each new stream started at zero. The probe scrolled the page to 320px, compared DOM scrollY with the reported frame and checked the position after reopening. All 20 matched and the restored position was 320px. The first probe mixed human tab selection and an agent command. Takeover correctly blocked it. The corrected probe uses a single actor for both actions. See ignored `shots/round39/scroll.log`. The original timeout has no DOM sample. These runs do not establish its cause.

**QA-29-02 remains a historical readiness risk.** The worker test now emits host, device, task and shutdown milestones. On Windows the full serial run reached the host in 2692ms, the device in 2694ms, the verified task in 5439ms and shutdown in 5778ms. The test timeout remains 120 seconds. Backend test files now run serially by default to avoid competing Chromium profiles.

## Post-RC investigation · REL-29-02

On Windows, switch back into a collapsed group, watch a tall static page at y=0 and alternate its background for a short burst of animation frames. Scroll to 320 on the last paint. Compare the DOM, per-session CDP offsets and the browser state while continuing to watch. The old implementation stalled at zero in 2/12 natural bursts despite two DOM reads of 320. In a controlled run, defer the screencast ACKs during the burst and release all three after the page settles. Both trials stayed at zero for 30,036 and 30,037ms even after release. The original stream delivered no frame at 320. See ignored shots/rel29/base.log and red.log. These probes report observations, so inspect their values separately from their process exit status.

**Cause.** Under backpressure Chromium can omit the last scroll paint. A static page then supplies no further frame. The old watcher trusted the last delivered offset indefinitely while state polls kept the same session alive. Group collapse and persistence were incidental. This reproduces the observed failure and explains it without inferring a lost save. The original round 29 log cannot establish the exact order of its CDP events.

**Recovery.** A watched stream schedules one position check after an interaction or overlapping unacknowledged frames. Further paints defer the check until 350ms of quiet. The next watcher uses the existing bounded live read without awaiting it in the polling path. A different frame or a new pending check invalidates the result. On mismatch, clear the old target and retire the stream. A subsequent poll starts a fresh screencast. The replacement image supplies its own coordinates. No fabricated frame metadata, extra screenshot, permanent polling timer or change to the 30s test deadline.

**Regression coverage.** The initial fix recovered in 12/12 natural bursts and 2/2 delayed-ACK trials (green.log). The real Chromium test in test/engine.test.ts holds ACKs during a paint burst, requires a fresh revision and image with y=320 and verifies DOM scrollY. The grouped test also checks the saved position and restored workspace copy. test/tab.test.ts covers an in-flight check completing after detachment, identical JPEGs, a mismatch requiring a fresh session and idle polls after recovery. Existing sleep and clean restart tests cover their own restoration paths.
