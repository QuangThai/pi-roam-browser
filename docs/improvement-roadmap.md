# Pi Roam Browser · v1.1 quality roadmap

Round 29 review snapshot, 2026-12-28. **REL-29-02 closed in the patched tree.** Rounds 29 through 39 were approved. See the [candidate report](release-readiness.md) for round 39 and the post-RC reliability verification.

## Baseline

- Windows checkout clean at 6b7917e on main, equal to the local origin/main reference. The configured tracking branch is upstream/main, 34 ahead and 1 behind at inspection. No fetch or branch changes. Sibling theme clean at f8fc5ea. No AGENTS.md found in the checkout. The supplied screenshot and approval requirements apply.
- Plugin quangthai.browser 1.0.0. Shell Node 24.11.1, npm 11.6.2, project wrapper Node 26.15.1. Project pins Pi Roam 1.11.0, Playwright 1.66.1 and axe-core 4.14.1. Disposable host uses the Windows SSH omission, test owner and scripted model. Port 8799 was listening. The running installation and identity were not queried.
- Read README, changelog, security and contribution notes, earlier quality audit, performance notes, release harness and sibling theme token mapping. The original README illustration predates this UI.

| Gate | Observed result | Interpretation |
| --- | --- | --- |
| npm run check | Exit 0 | TypeScript, Biome (119 files), plugin check with zero findings. SDK Windows limitations warning |
| npm test | 72/73, one timeout | REL-29-02 passed 3/3 isolated reruns |
| Backend with test concurrency 1 | 71 passed, 1 failed, 1 cancelled out of 73 | REL-29-02 passed. REL-29-03 and QA-29-02 each passed one isolated rerun |
| npm run test:page | 46/46 | UI test environment, separate from Chromium |
| npm run test:release | First 0/1, second 1/1 | REL-29-01. Clean installation and 88 files verified. Passing journey took 96.2s |
| Visual probes | One main and two follow-up runs completed | Review the measurements, including failures recorded inside successful probes |
| Engine benchmarks | Default and restore modes each passed their selected test | Each skips the other mode by design |

The verified archive has SHA-256 `2951eb2f70159d6c010b67b6f042821386a8eb90e0afa844ec4b1d9cf0295de6`, matching the pre-audit checksum. Logs and synthetic PNGs stay under ignored `shots/round29/`. The branch has no v1.1 release artifact.

## Priority and evidence

Five P1 and five P2 records. No confirmed P0 in the sample. P1 includes release reliability. An intermittent test does not establish data loss. No item below is closed by a passing retry.

| Priority | Record | Decision |
| --- | --- | --- |
| P1 | [UI-29-01](ui-ux-audit.md) | Restore access to the split controls in short panels |
| P1 | [REL-29-01](behavior-audit.md) | Trace mismatched frame size and validate click coordinates |
| P1 | [REL-29-02](behavior-audit.md) | Separate DOM scroll and stream state before testing restore |
| P1 | [REL-29-03](behavior-audit.md) | Prevent false stability on periodically changing pages |
| P1 | [QA-29-01](e2e-coverage.md) | Isolate the release journey and retain failure evidence |
| P2 | [UI-29-02](ui-ux-audit.md) | Reflow network filters without shrinking text |
| P2 | [AX-29-01](ui-ux-audit.md) | Make empty search results meaningful to assistive technology |
| P2 | [AX-29-02](ui-ux-audit.md) | Include visible size in the responsive button name |
| P2 | [UX-29-01](ui-ux-audit.md) | Preserve focus through palette and settings transitions |
| P2 | [QA-29-02](behavior-audit.md) | Time host startup separately from worker execution |

## Approval sequence

### Round 34 evidence

The final packaged run passed 1/1 in 70.0 seconds with the added diagnostics. The earlier timeout remains unexplained. The first and last verified archives have SHA-256 `16e6cb641cbf9776b4a5508fc3036054eb3905c29e60ea078db0dfa309e50598`. The test package is in ignored `shots/round34/packed/`. The original v1.0.0 archive and checksum were restored. No deployment.

The dialog and visual tools pass covered 220 measured states per version. Of 44 scoped axe samples, four reported definition-list violations before and zero after. The original annotation pane still measured two extra vertical pixels in both versions. UI tests passed 47/47, selected markup, verification, difference and workspace tests passed 16/16, and TypeScript, Biome and the SDK check passed. The full backend suite was not repeated in this round.

The first packaged journey passed. After adding narrow layout assertions, another run timed out waiting for the three-device workflow total. The page had already completed the visual-tool steps. The failure did not capture which device was pending or failing. The test now logs the synthetic suite state on a missed total without changing the 30s limit or the assertion. Track this in round 35.

### Round 33 evidence

The developer tools pass addressed UI-33-01, UI-33-02, AX-33-01 and REL-33-01. The final serial backend suite passed 76/76 and the UI suite passed 47/47. Both packaged journeys passed 1/1. The second included the final footer spacing adjustment. TypeScript, Biome and plugin check passed. Across 240 measured states, 12 inner horizontal overflows before became zero in the final capture. Of 48 scoped axe samples, 22 had violations before and none after. See ignored `shots/round33/before.jsonl` and `final.jsonl`. The tested archive under `shots/round33/packed/` has SHA-256 `1d42b6442221a074a81f18ea5a1b398bb0c65791409dc42f60db754d66c9c6b1`. The v1.0.0 archive and checksum were restored. No deployment.

### Round 32 evidence

Both packed journeys passed 1/1, including the final build after the focus correction. The final test archive in ignored `shots/round32/packed/` has SHA-256 `aa74b35c7b8935b0d906cbb2c036574293fd3bc57dc07598a2673f35af517e2f`. The original v1.0.0 archive and checksum were restored. No deployment.

Split controls remained reachable at the centers of Swap, Compare and Exit in all 40 sampled sizes. The palette and tab group fixes removed the two reported axe rule violations from the sampled states. The empty quick switcher regression initially caught an incorrect focus return on repeated React effect setup. The corrected suite passed 47/47. The serial backend suite passed 75/75, including the new immediate workspace scroll regression. TypeScript, Biome and plugin checks passed. See [workspace behavior](behavior-audit.md) for the limits of the scroll fix. The original live polling failure and Settings focus investigation remain open.

### Round 31 evidence

The browser core updates address AX-29-02, UI-31-01, AX-31-01 and the reproduced REL-29-01 resize mismatch. The first serial backend run passed 72 of 74. It caught a scaled frame after the initial guard and the known REL-29-03 motion classification failure. After broadening frame validation, the final serial run passed 74/74. Motion detection remains unchanged and intermittent. UI passed 46/46. Both packaged runs passed one journey each, including the final build after the focus and frame refinements. TypeScript, Biome and plugin check passed. The core sweep covered 40 states. Twelve paired visual states had no axe violations after the UI changes. This is scoped evidence only.

The final test package in ignored `shots/round31/packed/` has SHA-256 `576fc745043e971419941031801d9bc766b5efbb7469d238985ab2ae0058774b`. The original dist archive and checksum were restored. No version change or deployment.

### Round 30 evidence

The log control updates passed TypeScript, Biome and plugin check, 46 UI tests, three network unit tests and 80 Chromium layout checks (two tools × ten widths × light/dark × two themes). The full backend suite was not repeated in this UI round. The first packaged journey was cancelled at 120s under high load without a step trace. The second completed in 105s with the original timeout. Keep QA-29-01 open. The tested archive under ignored `shots/round30/packed/` has SHA-256 `8658f3cafdb1aa194082576b8a8d4d2df23ac093b55faf3d6393312ce449fa3b`. The original v1.0.0 archive was restored in dist. No deployment.

| Round | Focus and acceptance evidence |
| --- | --- |
| 30 | Compare [existing tokens](../DESIGN.md) with computed values. Keep readable sizes. Verify control padding, focus, contrast and smaller targets with paired images |
| 31 | Browser toolbar, address, status and shortcuts. Add frame-size diagnostics and test stable fit before pointer input |
| 32 | Split, groups, palette and workspaces. Require real button hits, empty search semantics and preserved state |
| 33 | Network filter reflow and keyboard access to logs. Exercise inspector, CSS, storage and performance in constrained panels |
| 34 | Dialog entry and return focus, nested Escape, screenshot edits, comparison and responsive recovery |
| 35 | Agent read-only and takeover, pending tasks, recorder switching, replay and workflow interruption |
| 36 | Reproduce and resolve outstanding frame, scroll and persistence failures with deterministic regression tests |
| 37 | Manual accessibility checks and repeated measurements against the [performance baseline](performance-baseline.md) |
| 38 | Complete the [16 scenario groups](e2e-coverage.md), package runs and repeatable visual comparisons |
| 39 | Recheck on supported platforms, verify release bytes and rollback, update release notes and present the final gallery |

Add focused regressions with each fix. Preserve original assertions. Each round requires its own checks, visual review for visible changes, limitations and approval. Hold release if any P1 still lacks an explanation or recovery test.

### Round 35 evidence

Windows, disposable Pi Roam, Chromium and the sibling theme. See [behavior findings](behavior-audit.md), [visual evidence](ui-ux-audit.md) and [coverage](e2e-coverage.md). UI passed 49/49. The agent, suite, tab and worker backends passed 10/10 serially. The full backend suite was not repeated. The verified 88-file package passed 1/1 in 91.6 seconds including runner overhead. Its responsive workflow completed in 1448 ms. SHA-256 `c154375f4106494ba66aa281fbec96804662f5033508df0806fab1929490ad47`. The trial package is in ignored `shots/round35/packed`. The original archive and checksum were restored. Nothing was deployed. Approved.

### Round 36 evidence

The complete serial backend run passed 82/82, including shutdown scroll recovery, queued failure and retry, switching tabs during title collection, and repeated moving frames. The UI suite passed 50/50 after correcting the DOM fixture. TypeScript, Biome and the SDK check passed. The first packaged test failed immediate Settings focus restoration. After correcting dismissal, the unchanged focus assertion passed and the installed 88-file tarball completed 1/1 in 78.5 seconds including runner overhead. SHA-256 `532bdefc7b521deb9556d868e5d797578480aa60392975ac96bdb40ac82ac930`. Trial archive retained under ignored `shots/round36/packed/`. Original archive and checksum restored. No deployment.

The disposable matrix measured 80 states on each side. All 16 scoped axe checks per side returned zero violations. The additional Escape probe reached the correct trigger immediately in 20/20 attempts after the fix. The live offset timeout REL-29-02 remains open despite matching all 20 measured samples and the restart check. See the [behavior log](behavior-audit.md) and [visual review](ui-ux-audit.md). Hold for approval before round 39.

### Round 37 evidence

Approved. The [accessibility review](ui-ux-audit.md) covers forced colors, reduced motion, keyboard focus and scoped axe samples. The [measurements](performance-baseline.md) distinguish the measured drop in PageTab calls from unrelated variation in the engine-only benchmark. A post-change run with 50 live tabs was skipped for available memory. The earlier live scroll timeout remains open.

TypeScript, Biome and SDK checks passed, along with 51/51 UI tests, 11/11 selected backend tests and 1/1 installed release E2E. The 88-file archive under ignored `shots/round37/packed/` has SHA-256 `81545f63892830c81e27cdc35c701c70203bd21e5f2158e11697bf6a9624dc86`. The original release archive and checksum were restored. No deployment.

### Round 38 evidence

Approved. See [independent scenarios and commands](e2e-coverage.md), [failure investigation](behavior-audit.md) and [visual comparison](ui-ux-audit.md). The first packaged run returned 16/17. The second returned 17/17 in 248.5 seconds, including the original journey. Sibling-theme comparisons used the same four untouched local reference images. The trial 88-file package in ignored `shots/round38/packed/` has SHA-256 `f9b38b8b4ff5c0ae960fb81832470a5bfb08e56da23a56aa3a142f763853789a`. The original v1.0.0 package and checksum were restored.

A separate run re-extracted that exact archive, installed locked runtime dependencies and induced one console error in a disposable fixture. The controlled failure saved two images and a JSON log. The following split, theme and installation tests passed in the same run. This intentional negative control is separate from release results. UI passed 51/51 and selected backend tests passed 10/10. No real deployment, user host restart or version change. The historical live scroll timeout remains open.

### Round 39 evidence

Approved. The original candidate was held for REL-29-02. The [release report](release-readiness.md) records the candidate checksum, 16/17 first run, reference investigation, 17/17 second run, 3/3 independent package repeat and WSL scope. See [visual parity](ui-ux-audit.md) for the 18 matched screenshot pairs. No production changes.

### Post-RC reliability

REL-29-02 closed for the reproduced dropped final paint. See [controlled reproduction](behavior-audit.md) and [package verification](release-readiness.md). The corrected working tree is ready for stable packaging review. The archived original RC does not contain this fix.
