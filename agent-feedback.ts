import type { Page } from "playwright";
import { agentLocator } from "./agent-targets.ts";
import type { AgentActivity, Command, Point, Region, Reply } from "./protocol.ts";

function kindOf(command: Command): AgentActivity["kind"] | undefined {
	switch (command.action) {
		case "mouse":
			return command.event === "down" ? "press" : command.event === "up" ? "release" : command.event;
		case "new":
		case "navigate":
		case "back":
		case "forward":
		case "reload":
			return "navigate";
		case "fill":
		case "type":
			return "type";
		case "key":
			return "key";
		case "screenshot":
			return "capture";
		case "click":
		case "scroll":
		case "inspect":
		case "read":
		case "upload":
		case "download":
		case "evaluate":
			return command.action;
		default:
			return undefined;
	}
}

// Only geometry leaves the page. Never read a field's value or the accessible name.
async function box(page: Page, command: Command, point?: Point, signal?: AbortSignal) {
	if ("selector" in command || command.action === "type" || command.action === "key")
		return agentLocator(page, "selector" in command ? command.selector : ":focus", signal).boundingBox({
			timeout: 350,
		});
	if (point && command.action !== "scroll")
		return page.evaluate(({ x, y }) => {
			const el = document.elementFromPoint(x, y);
			if (!el || el === document.body || el === document.documentElement) return;
			const r = el.getBoundingClientRect();
			return { x: r.x, y: r.y, width: r.width, height: r.height };
		}, point);
}

let serial = 0;

/** One ephemeral cue per tab. A slow lookup must never move a later action's pointer. */
export class AgentFeedback {
	private cue?: AgentActivity;
	private expires = 0;
	current() {
		return Date.now() < this.expires ? this.cue : undefined;
	}
	clear() {
		this.cue = undefined;
	}
	clearTarget() {
		if (this.cue) this.cue = { id: this.cue.id, kind: this.cue.kind, done: this.cue.done };
	}
	async perform(page: Page, command: Command, execute: () => Promise<Reply>, signal?: AbortSignal) {
		const kind = kindOf(command);
		if (!kind) return execute();
		const point =
			"x" in command && command.x !== undefined && command.y !== undefined
				? { x: command.x, y: command.y }
				: undefined;
		const cue: AgentActivity = { id: ++serial, kind, done: false, point };
		this.cue = cue;
		this.expires = Infinity;
		// Start the lookup alongside Playwright. Feedback must never delay or fail an action.
		void box(page, command, point, signal)
			.then((rect) => {
				if (!rect || this.cue !== cue) return;
				const { x, y, width, height } = rect;
				if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return;
				const region: Region = { x, y, width, height };
				cue.region = region;
				if (!point && (kind === "click" || kind === "download"))
					cue.point = { x: x + width / 2, y: y + height / 2 };
			})
			.catch(() => {});
		try {
			const reply = await execute();
			if (this.cue?.id === cue.id) {
				this.cue.done = true;
				this.expires = Date.now() + 1500;
			}
			return reply;
		} catch (error) {
			if (this.cue?.id === cue.id) this.clear();
			throw error;
		}
	}
}
