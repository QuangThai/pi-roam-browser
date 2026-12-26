# Browser measurements on Windows

Measured on 2026-12-26 against 5eebb49 and the tab-title cache on browser-workflow. These are local observations from short runs with a disposable Chromium profile. They are unsuitable as CI thresholds.

## Method

Use the local HTTP fixture from `test/engine.test.ts` at 1280 x 800. Request engine state with the last received revision every 67 ms for 3.2 seconds per sample. Start on a static page, then animate its background between red and blue using a one-second alternating CSS animation. Open eight more local pages, observe the active static page, close those eight and wait 1.2 seconds. Repeat the eight-tab cycle once. Close the engine and check its Chrome descendants after one second.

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
