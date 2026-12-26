import type { Page } from "playwright";
import type { Reply, Workflow, WorkflowStep } from "./protocol.ts";

function route(url: string) {
	const parsed = new URL(url);
	return parsed.origin + parsed.pathname;
}
export function validateTest(start: string, steps: WorkflowStep[], origin: string) {
	if (!/^https?:\/\//.test(start) || start !== route(start) || new URL(start).origin !== origin)
		throw new Error("Open the starting site first. Use an HTTP(S) address without credentials, query or fragment.");
	for (const step of steps) {
		const url = "url" in step ? step.url : step.kind === "url" ? step.value : undefined;
		if (url !== undefined && (route(url) !== url || new URL(url).origin !== origin))
			throw new Error("Keep all steps on the starting origin.");
		if ("selector" in step && (!step.selector.trim() || step.selector.includes(">>")))
			throw new Error("Use a single CSS selector.");
	}
}

export function validateWorkflow(workflow: Workflow, origin: string) {
	if (!workflow.name.trim() || workflow.steps.length < 1 || workflow.steps.length > 100)
		throw new Error("Name the test and include 1–100 steps.");
	validateTest(workflow.start, workflow.steps, origin);
}

// Probe once per call. The panel controls retries and can stop between probes.
export async function testStep(
	page: Page,
	start: string,
	step: WorkflowStep | undefined,
	check: () => void,
): Promise<Reply> {
	const origin = new URL(page.url()).origin;
	validateTest(start, step ? [step] : [], origin);
	check();
	if (!step) {
		await page.goto(start, { waitUntil: "domcontentloaded", timeout: 15000 });
		check();
		if (new URL(page.url()).origin !== origin) throw new Error("Redirected outside the starting site.");
		return {};
	}
	if (step.kind === "manual") throw new Error("Manual input required.");
	const url = page.url();
	if (step.kind === "url") return route(url) === step.value ? {} : { waiting: "URL did not match" };
	if ("url" in step && route(url) !== step.url) return { waiting: "Expected page did not load" };
	if (step.kind === "scroll") {
		await page.mouse.move(step.x, step.y);
		check();
		if (page.url() !== url) throw new Error("Page changed during scroll.");
		await page.mouse.wheel(step.dx, step.dy);
		return {};
	}
	const result = await page.evaluate((step) => {
		let matches: NodeListOf<Element>;
		try {
			matches = document.querySelectorAll(step.selector);
		} catch {
			return { error: "Invalid CSS selector" };
		}
		if (matches.length > 1) return { error: "Ambiguous selector. Choose a unique element." };
		const el = matches[0];
		if (!el) return step.kind === "hidden" ? {} : { waiting: "Element not found" };
		if (step.kind === "exists") return {};
		const rect = el.getBoundingClientRect();
		const visible = rect.width > 0 && rect.height > 0 && getComputedStyle(el).visibility === "visible";
		if (step.kind === "hidden") return visible ? { waiting: "Element is still visible" } : {};
		if (!visible) return { waiting: "Element is not visible" };
		if (step.kind === "text")
			return (el.textContent ?? "").includes(step.value) ? {} : { waiting: "Expected text not found" };
		if (step.kind === "key") return document.activeElement === el ? {} : { waiting: "Focus changed" };
		if (step.kind !== "click") return {};
		if (el.localName !== step.tag || el.closest("iframe,object,embed,input[type=file]"))
			return { error: "Target changed or unsupported" };
		if (el.matches(":disabled,[aria-disabled=true]")) return { waiting: "Element is disabled" };
		if (rect.bottom > innerHeight || rect.top < 0 || rect.left < 0 || rect.right > innerWidth)
			el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
		const box = el.getBoundingClientRect();
		const x = (Math.max(0, box.left) + Math.min(innerWidth, box.right)) / 2;
		const y = (Math.max(0, box.top) + Math.min(innerHeight, box.bottom)) / 2;
		if (!el.contains(document.elementFromPoint(x, y))) return { waiting: "Element is covered" };
		return { point: { x, y } };
	}, step);
	check();
	if (page.url() !== url) return { waiting: "Page changed during check" };
	if (result.error) throw new Error(result.error);
	if (result.waiting) return { waiting: result.waiting };
	if (step.kind === "key") await page.keyboard.press(step.key);
	if (result.point) await page.mouse.click(result.point.x, result.point.y);
	return {};
}
