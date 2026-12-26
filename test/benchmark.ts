import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fixture } from "./fixture.ts";

// Optional local benchmark. Python psutil samples only this test's process tree.
function sample() {
	return JSON.parse(
		execFileSync(
			"python",
			[
				"-c",
				`import psutil,json
p=psutil.Process(${process.pid})
children=[]
for x in p.children(recursive=True):
 try:
  if 'chrome' in x.name().lower():
   children.append((x.memory_info().rss,x.cpu_times().user+x.cpu_times().system))
 except psutil.NoSuchProcess: pass
print(json.dumps(dict(count=len(children),rss=round(sum(x[0] for x in children)/1048576),cpu=sum(x[1] for x in children)+p.cpu_times().user+p.cpu_times().system,free=psutil.virtual_memory().available//1048576)))`,
			],
			{ encoding: "utf8" },
		),
	) as { count: number; rss: number; cpu: number; free: number };
}

test("Local Chromium profile", async (t) => {
	for (const n of [1, 5, 10, 20]) {
		const { state, run, url, evaluate, engine } = await fixture(t);
		let count = 0;
		console.log("tabs mode chrome_processes chrome_MiB CPU_pct state_ms frames_per_s base64_kB_per_s");
		async function measure(mode: string, interval: number) {
			const first = sample();
			const start = performance.now();
			let frames = 0,
				bytes = 0,
				ms = 0,
				polls = 0,
				since = 0;
			while (performance.now() - start < 3200) {
				const now = performance.now();
				const s = await state(since);
				ms += performance.now() - now;
				since = s.revision;
				if (s.frame) {
					frames++;
					bytes += s.frame.length;
				}
				if (mode === "agent") await run({ action: "mouse", event: "move", x: 20 + polls, y: 20 });
				polls++;
				await delay(Math.max(0, interval - performance.now() + now));
			}
			const elapsed = (performance.now() - start) / 1000;
			const end = sample();
			console.log(
				count,
				mode,
				end.count,
				end.rss,
				Math.round((100 * (end.cpu - first.cpu)) / elapsed),
				(ms / polls).toFixed(2),
				(frames / elapsed).toFixed(1),
				Math.round(bytes / elapsed / 1000),
			);
		}
		while (count < n) {
			if (sample().free < 750) throw new Error("Low free memory, stopping the local benchmark");
			await run({ action: "new", url: `${url}${count}` });
			count++;
		}
		await delay(450);
		await measure("idle", 250);
		await evaluate(
			"document.styleSheets[0].insertRule('@keyframes pulse {from {background:red} to {background:blue}}');document.body.style.animation='pulse 1s linear infinite alternate'",
		);
		await measure("animation", 67);
		await evaluate("document.body.style.animation='none'");
		await measure("agent", 67);
		if (n === 1) {
			console.log("command dispatch_ms next_frame_ms");
			for (const c of [
				{ action: "mouse", event: "click", x: 20, y: 20 },
				{ action: "fill", selector: "#text", text: "sample" },
				{ action: "scroll", dx: 0, dy: 200 },
			] as const) {
				await delay(250);
				const s = await state();
				const start = performance.now();
				await run(c);
				const done = performance.now();
				let got = false;
				while (performance.now() - start < 2000) {
					const next = await state(s.revision);
					if (next.frame && (c.action !== "scroll" || next.scroll?.y === 200)) {
						got = true;
						break;
					}
					await delay(10);
				}
				console.log(c.action, Math.round(done - start), got ? Math.round(performance.now() - start) : "no frame");
			}
		}
		const before = sample().rss;
		await engine.sleepIdleTabs(Date.now() + 301_000);
		await delay(1000);
		const sleeping = (await state()).tabs.filter((tab) => tab.sleeping).length;
		const after = sample().rss;
		console.log(
			"memory",
			n,
			"tabs",
			sleeping,
			"sleeping",
			before,
			"->",
			after,
			"MiB",
			((1 - after / before) * 100).toFixed(1),
			"% saved",
		);
		await engine.close();
	}
	await delay(1000);
	console.log("after shutdown", sample());
});
