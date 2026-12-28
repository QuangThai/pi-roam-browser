# Performance baseline · round 29

Windows, 6b7917e, Node 26.15.1, Chromium 161.0.8219.4, disposable profiles. Raw results under ignored `shots/round29/bench.log` and `restore.log`. See [existing methodology](performance.md). No optimization or before/after claim.

## Engine polling and memory

One local run of `npm run benchmark`. Each size starts a new profile. Phases last about 3.2 seconds with 250ms idle and 67ms active polling. CPU includes the harness and living Chrome children as a percentage of one logical core. Working sets include shared pages. Payload measures base64 before transport. State times are means, not paint latency.

| Tabs | Idle state ms | Idle CPU % | Animation state ms | Animation CPU % | Frames/s | kB/s | Agent state ms |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1.03 | 19 | 0.29 | 60 | 9.6 | 125 | 0.33 |
| 5 | 1.63 | 26 | 0.37 | 76 | 8.3 | 108 | 0.30 |
| 10 | 2.10 | 25 | 0.59 | 81 | 8.0 | 105 | 0.53 |
| 20 | 3.49 | 32 | 1.44 | 76 | 10.1 | 132 | 1.37 |
| 50 | 6.99 | 35 | 2.41 | 92 | 8.7 | 114 | 1.55 |

| Tabs | Sleeping | Before sweep MiB | After sweep MiB |
| ---: | ---: | ---: | ---: |
| 1 | 0 | 570 | 569 |
| 5 | 4 | 824 | 591 |
| 10 | 9 | 1108 | 592 |
| 20 | 19 | 1719 | 616 |
| 50 | 49 | 3654 | 699 |

The 50-tab row is a separate run of an ignored local copy of the same benchmark with only the tab-count list, import paths and free-memory stop threshold changed. The threshold was raised from 750 to 1200 MiB. The run started with 5702 MiB available and finished with zero Chrome descendants. See `fifty.log`.

The sweep advances the idle check by 301 seconds and samples one second later. Zero Chrome descendants remained in this harness after shutdown. This does not rule out memory growth over time.

Single observations for dispatch / next observed frame in ms were click 5 / 46, fill 52 / 155 and scroll 13 / 47. Only scroll additionally checked the offset. These exclude host rendering.

## Twelve saved tabs

With BENCH_RESTORE=1 and the same benchmark command, first tab list times were 553, 622 and 579ms. Chrome working sets were 517, 519 and 512 MiB. Each cycle made two fixture requests. The 100 polls per cycle averaged 287 bytes of metadata excluding the JPEG. The list can arrive before the first usable frame.

## Supplemental local probe

The ignored `latency.ts` used the same engine fixture. Navigation through the first state with a JPEG took 1546ms once, including engine startup. Alternating two local tabs took 37, 43, 29, 43 and 38ms to observe the selected tab ID and a frame. Capturing a viewport PNG took 63, 48, 49, 53 and 46ms. These times exclude presentation in the host and image decoding. The two pages use identical markup, so this does not verify frame identity by pixels. Computing delta and difference on synthetic 1280 × 800 buffers with 64,000 changed pixels took 22, 18, 21, 14 and 14ms. See `latency.log`.

## Limits

This machine had variable load and intermittent frame timeouts. Do not turn single runs into thresholds. Round 37 needs repeated startup-to-paint and input-to-paint distributions, React commit counts, large network payloads, sustained console activity, palette search, long-lived sessions, representative pages and full transport bytes. Benchmark changes against the same source fixtures and matching visual states.

## Round 37 · Windows measurements

### PERF-37-01 · P2 · Frame updates rerendered unchanged tabs · fixed

Open Trail planner and Saved routes in the disposable Pi host. Keep Trail planner active at 900px. Reload with a CSS background animation. Count PageTab function calls in the temporary plugin copy and image src mutations below the pane for three 3.2-second windows. The counter is reset for each window after confirming it ran on mount. It counts component calls, including any development renders. It does not count commits, paints or distinct guest frames. See ignored `shots/round37/render.ts.txt`, before.jsonl, after.jsonl and final.jsonl.

| Sample | Before calls | Intermediate calls | Final calls | Before / final src changes |
| --- | ---: | ---: | ---: | ---: |
| 1 | 170 | 176 | 0 | 24 / 28 |
| 2 | 172 | 176 | 0 | 16 / 22 |
| 3 | 176 | 170 | 0 | 21 / 18 |

The strip received the complete state on each frame. Memoizing the strip and its handlers alone still allowed pending notifications to replace the command function in Connected. Its dependencies now track the held browser, conversation and SDK dispatcher. The strip receives the active ID and version-reused tab list, and carries source indices through collapsed groups. Keyboard activation, tab metadata replacement, group actions and closing remain covered by UI and packaged tests. Ordinary address captures matched byte-for-byte at all six captured width/theme combinations. No total CPU or FPS improvement is inferred.

### Engine-only control measurements

The following engine benchmark excludes React. No engine code changed in round 37. One run per side, with independent Chromium profiles, 3.2-second phases, synthetic pages and the same memory guard on both sides. The 50-tab phase requires at least 4450 MiB available initially and all tab creation stops below 1200 MiB. The first run had 4614 MiB before that phase. The second had 3927 MiB and two isolated attempts had 3518 and 2972 MiB. The missing measurement is intentionally blank. Both completed matrix runs reported zero remaining Chrome descendants.

| Tabs | Idle state ms before / after | Animation CPU % before / after | Frames/s before / after | Base64 kB/s before / after | Working set MiB before sweep, before / after | After sweep MiB, before / after |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1.40 / 1.20 | 77 / 87 | 10.3 / 9.9 | 135 / 129 | 582 / 572 | 579 / 568 |
| 5 | 1.23 / 3.22 | 43 / 96 | 10.8 / 9.6 | 141 / 125 | 822 / 800 | 601 / 584 |
| 10 | 3.87 / 1.42 | 89 / 48 | 10.3 / 8.7 | 134 / 113 | 1138 / 1130 | 616 / 617 |
| 20 | 1.96 / 2.38 | 67 / 67 | 10.0 / 8.6 | 131 / 112 | 1738 / 1762 | 626 / 646 |
| 50 | 7.43 / — | 76 / — | 8.1 / — | 106 / — | 3658 / — | 700 / — |

Single click, fill and scroll dispatch / next observed frame times were 5/31, 37/125, 15/47 ms before and 7/61, 58/147, 20/62 ms after. Animation frame rates were lower on the second run at all comparable counts. CPU and memory varied with system load. These engine-only observations cannot establish a UI regression or speedup. Raw logs are bench-before.log and bench-after.log in the same ignored directory.

### Supplementary observations on the final build

- First usable JPEG in engine state took 1363ms once. Five tab switch observations were 46, 39, 57, 43 and 31ms. PNG capture took 70, 50, 50, 47 and 31ms. Five 1280 × 800 pixel comparisons took 18, 23, 12, 11 and 13ms, each with 64,000 changed pixels.
- Three restores of twelve saved tabs returned the list in 646, 542 and 536ms with 511, 521 and 527 MiB in Chrome processes. All made two fixture requests and averaged 287 metadata bytes per poll excluding frames.
- Ten synthetic palette input events on two tabs, measured through two animation frame callbacks, took 15–70ms with a median of 19.5ms. This includes frame scheduling. It does not include physical key latency.
- On a local 5000-row page, 2000 console events and a read took 129ms. The last 100 remained. A 1,048,588-byte JSON response yielded a 362-character detail record with a size notice instead of copying its body.
- No long-session heap trend, complete wire traffic, native screen-reader behavior or end-to-end paint latency was measured. See restore.log, latency.log, palette.jsonl and large.log.
