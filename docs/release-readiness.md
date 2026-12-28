# Pi Roam Browser 1.1.0 · Stable release gate

2026-12-28 · **Passed for the local Windows archive.** No deployment or publication. This record supersedes the RC decision below.

- Verified `dist/pi-roam-browser-1.1.0.tgz`, 88 files, 172119 bytes. SHA-256 `a6818cf5730a17b1e606b8ceeeeb8b9be4e54f71ce4971099633cd1f3c687121`. The v1.0.0 and RC.1 archives retain their original hashes.
- TypeScript, Biome (122 files) and plugin check passed. Backend 83/83, UI 51/51. The packaged release passed 17/17 in 347.9s after clean runtime installation with the sibling theme and strict PNG comparison. Windows SDK limitations still apply. Linux results below cover the earlier candidate only.
- REL-29-02 passed again on an independent extraction of this exact package. Holding three ACKs returned a matching DOM and stream offset of 320 in all four combinations of 320 and 900px with light and dark guest pages. Logs and synthetic frames are under ignored `shots/stable/`.
- QA-39-01 recurred during two source reference runs, first at 900px and then at 320px. Comparing the second run to independent samples showed differences of 28 pixels in narrow Light and 30 in desktop Dark at rounded edges. The original failed return captures were not retained so the precise rendering trigger remains uncertain. The test now waits for a paint opportunity after switching media. All 36 diagnostic captures agreed within their respective groups. A fresh source run and the installed archive matched all four groups exactly. No pixel tolerance, retry or timeout change.
- The archive was built from the uncommitted working tree based on 6b7917e. Verify again if the package changes. Historical RC evidence follows.

## Historical 1.1.0-rc.1 review

2026-12-28 · Candidate for local evaluation. **Round 39 hold lifted for the patched tree only.** See the post-RC verification below. The [roadmap](improvement-roadmap.md) requires an explanation and recovery coverage for each P1. No new confirmed P0 in this sample.

## Decision and scope

- REL-29-02 (P1) was open at the original RC review. A grouped tab once reported a zero offset after scrolling to 320px. The original run did not capture the DOM position. Round 39 added DOM and stream evidence to the regression test. Twenty switch cycles and one restart matched on Windows. A successful run cannot distinguish a lost scroll from a stale frame in the historical failure. Before stable release, reproduce under load with both positions, explain the failure and demonstrate recovery in a regression test.
- QA-29-02 (P2) remains under observation. The worker completed this time. Separate milestones now identify where a later startup or shutdown stall occurs. Backend files run serially to limit simultaneous Chromium instances. No timeout was increased.
- See the [behavior audit](behavior-audit.md) for the corrected resize and motion cases. The [performance baseline](performance-baseline.md) excludes a post-change 50-live-tab result. No new speed claim is made here.
- Version metadata and the installed-version test now agree across the package, lockfile, manifest and plugin. The visible version label changes. The round introduces no redesign. Preserve the previous local visual references by keeping new comparisons under their version.

## Verification environment

The candidate is built from the working tree based on 6b7917e, including uncommitted rounds 29–39. The sibling theme was at 9d9be66. Its theme stylesheet matched the earlier f8fc5ea baseline. Project Node 26.15.1, SDK 1.11.0 and Playwright 1.66.1 used disposable hosts, isolated profiles, synthetic pages and the test model. No live host restart, deployment, publication or Git operations changing history.

| Gate | Result |
| --- | --- |
| Windows checks | TypeScript, Biome and plugin validation passed. The SDK warns about limited Windows support. |
| Windows backend | 82/82, serial, 167.9s |
| Windows UI | 51/51, 36.7s |
| Ubuntu 24.04.4 on WSL2 | Checks passed on copied source. 51/51 UI, 27/27 selected backend plus 5/5 Chromium backend, 3/3 disposable source E2E (navigation, split, stock theme). |

The first Linux harness copy omitted the Biome config. Restoring the repository config and supplying missing runtime libraries in a temporary directory enabled the Linux checks. This was a source subset, with no Linux archive certification. No macOS, physical touch, native screen reader, full OS DPI matrix, live AI or production upgrade and rollback exercise. Scoped axe samples cannot certify WCAG compliance.

## Visual reference investigation

QA-39-01 (P2, reference variability). The initial packaged run passed 16/17. Comparing sibling Settings at 900px in Dark mode found 30 different edge pixels in the rounded controls. The candidate should reproduce the reference exactly. Compared with the approved previous version, the failure image differed only within the version text. The first candidate source reference also differed at the corners. The rendering trigger is unknown.

Two fresh source sessions produced 18/18 matching dark desktop samples, byte-identical to the package failure image. All 54 other samples reproduced their original candidate references. Preserve the initial outlier in ignored `shots/round39/initial-reference-900-dark.png`. Use the independently captured cold source image as the candidate reference. No mask, tolerance, skipped assertion or automatic retry was added. Keep investigating if the edge variance returns. See [E2E instructions](e2e-coverage.md) and local logs under `shots/round39/` including release.log, probe-raster.log and cold-raster.log.

## Archive

The second full Windows package run passed 17/17 in 284.6s with the sibling theme and pixel comparison enabled. It includes independent scenarios and the original journey. The local archive `dist/pi-roam-browser-1.1.0-rc.1.tgz` contains 88 files. SHA-256 `ef53bb714bb6844fb3fdb02491ac6bea1bd03d65522dfd5884765f44380a5670` matches its checksum file. The v1.0.0 archive still matches its pre-audit SHA-256. Rebuilding from a later tree requires a new verification.

An independent verification checked that same digest, extracted the archive again and installed locked production dependencies. The [paired visual review](ui-ux-audit.md) completed on this installation. Recovery, split and sibling theme with strict comparison passed again (3/3, 61.3s). The final Windows check reported 122 files and no findings. This repeat does not close REL-29-02.

## Post-RC verification · 2026-12-28

REL-29-02 is closed for the [reproduced missing scroll frame](behavior-audit.md). The original RC in dist retains the bug. The patched test archive under ignored shots/rel29/packed/ still uses 1.1.0-rc.1 and has SHA-256 `e7675b327eb8772673ada3d5a81c36169edee85c749a22766308e66ab45a81ea`. Keep the artifacts distinct. A stable version must be built and verified separately.

Windows checks passed, backend 83/83, UI 51/51, installed package 17/17 in 404.1s with sibling visual comparison. Three more runs of the backpressure and grouped restoration tests passed 6/6 with three ACKs held each time. The two independently extracted builds used the same synthetic page, collapsed group, scroll command and 1.8s observation after releasing three ACKs. DOM y=320 in every case. Original JPEGs and offsets remained at zero in 4/4 cases. The patched package returned the second section and y=320 in 4/4 (320×320 and 900×320, light and dark). See shots/rel29/before.log, after.log and paired JPEGs. The Linux results above predate the fix. No production installation or stable release.
