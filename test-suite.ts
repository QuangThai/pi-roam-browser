import type { RecordedTarget, RecorderInput, Workflow, WorkflowStep } from "./protocol.ts";
import type { Run } from "./use-browser.ts";

export type Capture = { input?: RecorderInput; target?: RecordedTarget };
export function fromRecording(url: string, steps: Capture[]): Workflow {
	const page = new URL(url);
	const start = steps.find((s) => s.target?.route)?.target?.route ?? page.origin + page.pathname;
	return {
		name: "",
		start,
		steps: steps.map(({ input, target }): WorkflowStep => {
			if (!input || !target?.route) return { kind: "manual" };
			const url = target.route;
			if (input.kind === "scroll") return { ...input, url };
			if (!target.selector || target.selector.length > 512) return { kind: "manual" };
			const selector = target.selector;
			return input.kind === "click"
				? { kind: "click", selector, url, tag: target.tag }
				: { ...input, url, selector };
		}),
	};
}
export type TestResult = {
	name: string;
	passed: boolean;
	step: number;
	duration: number;
	reason?: string;
	kind?: string;
};

export async function runTests(
	tests: Workflow[],
	tab: string,
	run: Run,
	signal: AbortSignal,
	progress: (name: string, step: number) => void,
	manual: () => Promise<void>,
	report: (result: TestResult) => void,
) {
	for (const test of tests) {
		const started = performance.now();
		let number = 0;
		let reason: string | undefined;
		try {
			for (const step of [undefined, ...test.steps]) {
				signal.throwIfAborted();
				progress(test.name, number);
				if (step?.kind === "manual") await manual();
				else {
					const deadline = performance.now() + 5000;
					for (;;) {
						signal.throwIfAborted();
						const reply = await run({ action: "testStep", tab, start: test.start, step });
						if (!reply.waiting) break;
						if (performance.now() >= deadline) throw new Error(reply.waiting);
						await new Promise((resolve) => setTimeout(resolve, 180));
					}
					if (step && ["click", "key", "scroll"].includes(step.kind))
						await new Promise((resolve) => setTimeout(resolve, 150));
				}
				number++;
			}
		} catch (error) {
			if (signal.aborted) return;
			reason = String(error).split("\n")[0].slice(0, 256);
		}
		if (signal.aborted) return;
		report({
			name: test.name,
			passed: !reason,
			step: reason ? number : test.steps.length,
			kind: reason ? (test.steps[number - 1]?.kind ?? "navigation") : undefined,
			duration: Math.round(performance.now() - started),
			reason,
		});
	}
}

export function playwrightSource(test: Workflow) {
	const q = (s: string) => JSON.stringify(s);
	const lines = [
		`import { test, expect } from 'playwright/test';`,
		"",
		`test(${q(test.name)}, async ({ page }) => {`,
		"  test.setTimeout(600000);",
		"  page.setDefaultTimeout(5000);",
		`  await page.goto(${q(test.start)}, { waitUntil: 'domcontentloaded', timeout: 15000 });`,
	];
	for (const step of test.steps) {
		const url = "url" in step ? step.url : step.kind === "url" ? step.value : undefined;
		if (url) lines.push(`  await expect(page).toHaveURL(u => u.origin + u.pathname === ${q(url)});`);
		const loc = "selector" in step ? `page.locator(${q(`css=${step.selector}`)})` : "";
		switch (step.kind) {
			case "click":
				lines.push(
					`  expect(await ${loc}.evaluate(el => el.localName)).toBe(${q(step.tag)});`,
					`  await ${loc}.click();`,
				);
				break;
			case "key":
				lines.push(`  await expect(${loc}).toBeFocused();`, `  await page.keyboard.press(${q(step.key)});`);
				break;
			case "scroll":
				lines.push(
					`  await page.mouse.move(${step.x}, ${step.y});`,
					`  await page.mouse.wheel(${step.dx}, ${step.dy});`,
				);
				break;
			case "manual":
				lines.push("  await page.pause(); // Complete the manual step in headed mode.");
				break;
			case "visible":
				lines.push(`  await expect(${loc}).toBeVisible();`);
				break;
			case "hidden":
				lines.push(`  await expect(${loc}).toBeHidden();`);
				break;
			case "exists":
				lines.push(`  await expect(${loc}).toHaveCount(1);`);
				break;
			case "text":
				lines.push(
					`  await expect(${loc}).toBeVisible();`,
					`  await expect(${loc}).toContainText(${q(step.value)});`,
				);
				break;
		}
	}
	return [...lines, "});", ""].join("\n");
}
