# Browser measurements on Windows

## Restoring twelve tabs and polling tab metadata

Run `$env:BENCH_RESTORE="1"` followed by `npm run benchmark` in PowerShell. Remove the environment variable to return to the original benchmark. This mode seeds twelve saved URLs on the local fixture, starts a fresh Chromium profile and times the first tabs response. It then loads the selected page, waits 750 ms and samples the Chrome processes below the test process with Python psutil. Each cycle uses a separate disposable profile.

The baseline used the engine at `9d30d57`. The updated engine creates only the selected page and reports the other eleven tabs as sleeping. The original and updated versions each made two HTTP requests in every cycle.

| Measurement | Original runs | Updated runs |
| --- | --- | --- |
| First tab list (ms) | 1102, 1103, 963 | 408, 377, 364 |
| Chrome working sets summed (MiB) | 1075, 1084, 1087 | 521, 525, 521 |
| Chrome processes | 19, 19, 20 | 9, 9, 8 |
| State response bytes excluding JPEG | 960, 960, 960 | 287, 287, 287 |

The last row averages 100 JSON responses after the initial full list. It excludes request bytes, the transport envelope and the image. The viewer echoes a version token when it has a list to reuse. An older viewer continues to receive the full list. Local state calls including JSON serialization remained below 0.01 ms on average in both configurations.

These short runs measure startup with dormant tabs. They do not establish a CPU improvement or predict memory usage once all tabs have been opened. Working sets count shared pages more than once. The first tab list can arrive before page content is ready.

## Initial baseline

Measured on 2026-12-26 against 5eebb49 and the tab-title cache on browser-workflow. These are local observations from short runs with a disposable Chromium profile. They are unsuitable as CI thresholds.

## Method

Use the local HTTP fixture from `test/fixture.ts` at 1280 x 800. Request engine state with the last received revision every 67 ms for 3.2 seconds per sample. Start on a static page, then animate its background between red and blue using a one-second alternating CSS animation. Open eight more local pages, observe the active static page, close those eight and wait 1.2 seconds. Repeat the eight-tab cycle once. Close the engine and check its Chrome descendants after one second.

The harness measured engine response time and base64 JPEG bytes before transport. The cadence was fixed for comparison. The real pane now reduces polling from 15 Hz to 4 Hz after 1.2 seconds without a fresh frame or interaction, unless Pi is active. That idle reduction is separate from the engine measurements below.

| Observation | Before | With title cache |
| --- | ---: | ---: |
| Mean state call, one static tab | 2.28 ms | 1.44 ms |
| Mean state call, nine tabs, first cycle | 8.52 ms | 1.20 ms |
| Mean state call, nine tabs, second cycle | 5.27 ms | 1.07 ms |
| Animated frames received per second | 14.4 | 14.4 |
| Animated JPEG payload | 120.6 kB/s | 120.6 kB/s |
| Chrome working sets summed, nine tabs | 1133 / 1135 MiB | 1112 / 1117 MiB |
| Chrome working sets after closing eight | 653 / 651 MiB | 673 / 734 MiB |
| Chrome descendants after shutdown | 0 | 0 |

CPU time for the Node harness and live Chrome descendants divided by sample duration was about 33% / 31% of one core on a static page and 138% / 148% during animation. Summed working sets include shared memory. The two cycles do not establish long-term memory behavior, and the samples show no clear CPU or RAM improvement.

A single click, fill and wheel action took about 41, 37 and 85 ms respectively to the next observed frame before the cache and 67, 65 and 73 ms with it. Frame sampling for these actions used a 10 ms delay. Only the wheel measurement also checked the scroll position. These are noisy engine observations and exclude Pi transport and UI painting.

The clearest improvement is cheaper status reads with multiple tabs. The engine refreshes titles on document load, on explicit tab queries and at most once a second during routine polling. Keep the existing JPEG quality and resolution until a representative web app and remote network are measured.

## Browser experience follow-up

On Windows, compared 2288b46 with browser-experience using the same fixed 67 ms polling loop and 3.2 second phases. Each nine-tab cycle used eight distinct paths alongside the original page. The new version recorded navigation history. The measurement excludes modal rendering and on-demand library reads.

| Measurement | 2288b46 | Browser experience |
| --- | ---: | ---: |
| Static page, mean state call | 0.82 ms | 0.56 ms |
| Nine tabs, mean state call in each cycle | 0.88 / 0.58 ms | 0.92 / 1.61 ms |
| Static CPU, percent of one core | 28 | 23 |
| Animated CPU, percent of one core | 125 | 121 |
| Animated frames per second | 14.4 | 14.4 |
| Animated base64 JPEG payload | 188.2 kB/s | 188.2 kB/s |
| Nine tabs, summed Chrome working sets | 1104 / 1107 MiB | 1122 / 1100 MiB |
| After closing eight tabs | 627 / 631 MiB | 761 / 616 MiB |
| Chrome descendants after engine shutdown | 0 | 0 |

The second nine-tab cycle had slower reads and the first cleanup sample retained two extra processes after 1.2 seconds. The second cleanup returned to nine processes. These samples show similar streaming throughput and no retained Chrome processes at shutdown. More repetitions are needed to quantify CPU or memory changes and long-session stability.


## Phase 7 - Windows, 2026-12-26

Run `npm run benchmark` with Chromium installed and Python with psutil available as `python`. It starts a disposable browser on the local fixture, checks available memory before opening each new tab and stops below 750 MiB free. The browser stays open as the tab count grows. Each sample lasts about 3.2 seconds. Only the selected tab animates or receives mouse moves from the agent command path. The idle polling interval is 250 ms and active polling uses 67 ms. The first poll includes a full frame.

CPU is Node plus live Chrome descendants as a percentage of one logical core. Processes exiting during the interval can skew this estimate. Summed Chrome working sets include shared pages. State times are means at the engine boundary. Payload is base64 JPEG before transport. The agent sample excludes model inference.

| Tabs | Mode | Chrome processes | MiB | CPU % | State ms | Frames/s | kB/s |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | idle | 8 | 548 | 24 | 7.35 | 0.3 | 4 |
| 1 | animation | 8 | 550 | 91 | 0.44 | 14.2 | 189 |
| 1 | agent | 8 | 549 | 5 | 0.29 | 0.9 | 12 |
| 5 | idle | 12 | 875 | 1 | 1.05 | 0.3 | 4 |
| 5 | animation | 12 | 870 | 98 | 0.37 | 14.2 | 185 |
| 5 | agent | 12 | 822 | 5 | 0.30 | 0.6 | 8 |
| 10 | idle | 17 | 1179 | 18 | 3.36 | 0.3 | 4 |
| 10 | animation | 17 | 1175 | 49 | 0.37 | 14.2 | 187 |
| 10 | agent | 17 | 1138 | 7 | 0.59 | 0.9 | 12 |
| 20 | idle | 27 | 1815 | 4 | 1.70 | 0.3 | 4 |
| 20 | animation | 27 | 1779 | 105 | 0.72 | 14.2 | 186 |
| 20 | agent | 27 | 1778 | 7 | 0.61 | 0.6 | 8 |

Single-tab dispatch and time to the next observed frame were 10 / 44 ms for click, 44 / 116 ms for fill and 2 / 32 ms for scroll. These are single observations using a 10 ms polling loop. They do not measure the time until the UI paints. Scroll additionally checks the reported offset. One second after shutdown there were zero Chrome descendants.

An earlier run before the stream changes had 1,802 MiB at 20 idle tabs, 14.2 animated frames/s and 187 kB/s at one tab. The first run after the changes had 1,812 MiB at 20 idle tabs and 14.2 frames/s at 186 kB/s. Single-tab animation CPU varied from 28% to 121% across those runs. This sample supports similar frame throughput, with no demonstrated overall CPU or RAM improvement. A longer repeated run with representative project pages would be needed to assess memory growth or tail latency.

## Phase 9 - Memory Saver on Windows, 2026-12-26

Each row uses a fresh disposable profile with the same local fixture and polling phases as Phase 7. After the agent phase the benchmark samples Chrome working sets, advances the idle check by 301 seconds, then samples again one second after the sweep. This exercises the production eligibility checks without waiting five minutes. The browser keeps one selected tab in each profile.

| Tabs | Sleeping | Before (MiB) | After (MiB) | Reduction |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0 | 561 | 559 | No tabs released |
| 5 | 4 | 802 | 579 | 27.8% |
| 10 | 9 | 1109 | 597 | 46.2% |
| 20 | 19 | 1740 | 620 | 64.4% |

The 20-tab run exceeded the 25% target. This is a short test of simple local pages. Summed working sets count shared pages more than once, and a workload with many pinned tabs or edited forms will release fewer pages. After shutdown the process tree contained zero Chrome descendants.

The stream delays acknowledgements by 50 ms during interaction and 200 ms after 1.5 seconds without commands. With 20 tabs the animation sample delivered 8.4 frames/s at 109 kB/s. The lower frame rate can make passive animations look less smooth.
